/* Cell renderer check in headless Chrome (real GPU when Chrome has one).
 *
 * Loads the real renderer (the window.drawRender object of ogario/ogario.v4.js and the helper
 * functions it calls) into one page and draws seeded scenes (cells with real jelly points from
 * developers/tests/bench-dense.js, skins, transparent skins, viruses, own and multibox cells, nick
 * and mass labels with Unicode) with the working copy's PixiJS renderer (window.PIXI injected; its
 * custom WebGL renderer is retired, #74 R). The default mode compares:
 *   - the scene cases (jelly on/off x labels on/off, transparency, zoom, hidden labels) with their
 *     PNG goldens (fixtures/glbatch/<case>.png: a 640 x 360 tile of the frame, frozen on 576998d9d
 *     where it equals the custom WebGL renderer's; --update-goldens writes them from the run);
 *   - (also with --pixi) Full Map hidden copies (16 connections after the real hide step) and Teams
 *     colours on PixiJS WebGL2 and the PixiJS canvas backend (the real Cell.draw, lib/cell-proto.js)
 *     with the scene's own list of bodies and their goldens (fixtures/glbatch/fullmap-hidden-*.png,
 *     teams-*.png; TEST-GOLDENS2);
 *   - the labels, the Dying Light virus picture, the teammate marks, chat bubble, merge timer, FB
 *     badge and effects, the selected ring and the cell contours with Canvas2D drawing them;
 *   - the label atlas (texels of every slot, a dense world, a full atlas), the virus colours, the
 *     Simplified cell colours and the skin layer uploads (against the WebGL upload of a reference
 *     version, --ref, default c677d1ba) on PixiJS.
 * The frame time of the renderer is measured by developers/tests/lib/bench-client.js.
 *
 * Usage:
 *   node developers/tests/glbatch.js              PixiJS against Canvas2D and the goldens (quick)
 *   node developers/tests/glbatch.js --update-goldens   the same, writing the goldens from this run first
 *   node developers/tests/glbatch.js --fx         only the PixiJS marks, FB badge / effects, merge timer, selected ring and cell
 *                                                 contours against Canvas2D (quick)
 *   node developers/tests/glbatch.js --labels     only the nick and mass of the PixiJS scene against Cell.draw's Canvas2D ones
 *                                                 (where their ink is; a few seconds; as --pixi --labels)
 *   node developers/tests/glbatch.js --dlvirus    only the Dying Light virus picture, PixiJS against Canvas2D (a few seconds;
 *                                                 as --dlvirus --pixi, with Dying Light off)
 *   node developers/tests/glbatch.js --pixi [FILE] PixiJS: the PixiJS cell bodies, grid, food and Expanding Land land against
 *                                                 the WebGL ones of a frozen reference (--ref, default PIXI_REF: the working
 *                                                 copy's WebGL shares code with PixiJS and is retired), the ordered mode, the
 *                                                 stand-in context and the gate scenes V1-2..V1-20 against Canvas2D
 *                                                 (FILE: the PixiJS bundle, default the vendored one)
 *   node developers/tests/glbatch.js --pixi --labels  only the nick and mass of the PixiJS scene against Cell.draw's Canvas2D ones
 *   node developers/tests/glbatch.js --pixi --jelly-mask-gate  opt-in vendored PixiJS 8.23.0 clipped jelly-skin parity gate
 *                                                 (repeated exact Canvas reference, WebGL2 resolution and gl.SAMPLES
 *                                                 per case, drawImage premultiplication calibration, edge and alpha
 *                                                 readbacks of mismatching rows)
 *   opt-in PixiJS cases (each flag runs only its own case; several flags run each of them):
 *     --pixi --video-modes        C91: video skins through mode and flag changes (FFA, Full Map and
 *                                 multibox, Party, Expanding Land, Teams, replay filters, Practice,
 *                                 video skins and all skins off and on, a missing player)
 *     --pixi --video-reconcile    C93: lib/mbplayers.js's reconciled multibox scene (six players, Full
 *                                 Map): the main copy drawn for a provisional unit's hidden own cell
 *                                 (_lmOwnProxy) shows the owner's video and gives checkVideos its slot
 *     --pixi --video-el           C94: video-skinned cells (circles, jelly) under Expanding Land's
 *                                 expansion and shrink, cover on and off, ordinary and ordered, against
 *                                 drawLegendWorldDeformedCanvasCell's Canvas2D picture; an identity map
 *                                 as the negative control; the reset and leaving Expanding Land
 *     --pixi --video-combined     C100: eight video cells with their nick and mass labels, food, the
 *                                 active multibox ring (P1, then P2) and a foreground layer: ordered =
 *                                 ordinary, labels from own textures = the atlas frame (each byte within
 *                                 1), every label centre within 1 px of Canvas2D's
 *     --pixi --freshness-controlled  a file video (MediaRecorder webm) under the real registry
 *                                 (lmVideoSkinRegistry) with requestVideoFrameCallback held while the
 *                                 decoder plays on: the PixiJS picture must follow the video under the
 *                                 same frame serial (needs the playback count freshness of eeed581ac)
 *     --pixi --font-face          PX-69..71: the font revision watcher (runtime-globals.js) with a local
 *                                 face loaded between frames, a failed load and no document.fonts; the
 *                                 labels against a renderer made after the load
 *     --pixi --standalone-labels  B4: labels from textures of their own, forced direct and staged, from
 *                                 cold entries, against the atlas frame
 *     --pixi --overlay-top        POSTR-RETIRE-B2: the overlay in the PixiJS top layer: the death
 *                                 cinematic in the join entrance's fade stays opaque over the faded
 *                                 cells (erase sprite), a present that throws draws it on #canvas in
 *                                 that frame, without PixiJS #canvas is faded under it
 *     --ref REF      git revision of the reference version (default c677d1ba = 3.608, the skin uploads;
 *                    --pixi: PIXI_REF), with
 *                    the old ogario/ogario.v4.js or the split LMexpress/engine
 *     --old FILE|DIR reference ogario.v4.js from a file, or the engine of a checkout, instead of git
 *     --out DIR      also write the differences to the goldens as JSON there
 *     --dump DIR     write both pictures of every case as PNG there
 *     --only TEXT    (needs --pixi) only the --pixi cases and groups whose name contains TEXT (case-sensitive
 *                    substring; also with --labels, --dlvirus and the opt-in flags); rejected with
 *                    --jelly-mask-gate, without TEXT, twice and as --only=TEXT; it implies --require-browser,
 *                    and no matching case fails ("glbatch selected cases/groups: N" is printed). The old
 *                    default-mode --dlvirus --only X is now --pixi --dlvirus --only X
 *     --present-fault render|inactive  (test-only, needs --pixi --only TEXT) the first PixiJS present of the
 *                    selected cases fails: its render throws, or PixiJS reads as inactive (no frame presented);
 *                    the presentation witness (presentFrame: the same owner and one more PixiJS frame on every
 *                    present) makes that case FAIL and the run exit 1
 *     --self-test    no Chrome, seconds: the selection and browser flags fail closed (child runs), the
 *                    presentation witness on fake renderers, the golden write gate on a stubbed page
 *                    (a temporary folder) and the dense capture of lib/bench-scene.js (bench-client.js)
 *     --require-browser  a missing or non-starting Chrome or a missing reference version exits 1
 *                    (without it and --only: skipped, exit 0). A selected count proves that a browser ran,
 *                    not GPU rendering or pixel success
 * Needs Node 22+ and Chrome (CHROME_PATH or the usual install places); without Chrome it only
 * prints that it was skipped (exit 0), unless --require-browser or --only asks for the browser. */
'use strict';
import cp = require('child_process');
import crypto = require('crypto');
import fs = require('fs');
import os = require('os');
import path = require('path');
import vm = require('vm');
import zlib = require('zlib');
import sourcePaths = require('./lib/source-paths');
import sourceAst = require('./lib/source-ast');
import bench = require('./bench-dense');
/* no live server, relay or other internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
import offline = require('./lib/offline');
import MB = require('./lib/mbplayers');
import cellProto = require('./lib/cell-proto');
import testHelpers = require('./lib/test-helpers');

const { readSource: _lmReadSource } = sourcePaths;
const { spawn, execFileSync } = cp;

interface RendererBundle {
    defaults: string;
    factory: string;
}
interface SceneCell {
    id: number;
    x: number;
    y: number;
    size: number;
    isVirus: boolean;
    maxPointRad: number;
    pts: number[];
    color?: string;
    nick?: string;
    own?: number | undefined;
    /* V1-10: ejected mass (no skin, shadow or name) */
    ejected?: boolean | undefined;
}
interface GlGrad {
    addColorStop(off: number, col: string): void;
}
interface GlCanvas2D {
    fillStyle: string | unknown;
    strokeStyle: string;
    lineWidth: number;
    lineCap: string;
    lineJoin?: string;
    globalAlpha: number;
    globalCompositeOperation: string;
    font: string;
    textAlign: string;
    textBaseline: string;
    filter: string;
    shadowColor: string;
    shadowBlur: number;
    shadowOffsetX: number;
    shadowOffsetY: number;
    _lmGhostFill?: (() => void) | undefined;
    _lmRemovedBand?: (x: number, y: number, r: number, col: string | null) => boolean;
    _lmRemovedContour?: (x: number, y: number, r: number, w: number, col: string) => boolean;
    _lmRemovedBody?: (x: number, y: number, r: number, col: string, flag: boolean, c?: GlPageCell) => boolean;
    _lmRemovedVideoDraw?: (c: GlPageCell, v: GlVideo, x: number, y: number, r: number, sx: number, sy: number) => boolean;
    _lmRemovedSkinDraw?: (c: GlPageCell, sk: GlCanvas | GlImg, x: number, y: number, r: number) => boolean;
    _lmRemovedPictureDraw?: (c: GlPageCell, img: GlCanvas, x: number, y: number, w: number, h: number, tag: string) => boolean;
    _lmRemovedVirusFill?: (c: GlPageCell) => boolean;
    _lmRemovedVirusStroke?: (c: GlPageCell) => void;
    _lmRemovedDone?: () => void;
    save(): void;
    restore(): void;
    beginPath(): void;
    closePath(): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void;
    clip(): void;
    setLineDash?(d: number[]): void;
    fill(): void;
    stroke(): void;
    fillRect(x: number, y: number, w: number, h: number): void;
    clearRect(x: number, y: number, w: number, h: number): void;
    fillText(t: string, x: number, y: number): void;
    drawImage(src: unknown, x: number, y: number, w?: number, h?: number): void;
    drawImage(src: unknown, sx: number, sy: number, sw: number, sh: number, dx?: number, dy?: number, dw?: number, dh?: number): void;
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
    translate(x: number, y: number): void;
    scale(x: number, y: number): void;
    createLinearGradient(x0: number, y0: number, x1: number, y1: number): GlGrad;
    createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): GlGrad;
    createPattern(img: unknown, rep: string): unknown;
    createImageData(w: number, h: number): { data: Uint8ClampedArray };
    getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray };
    putImageData(id: { data: Uint8ClampedArray }, x: number, y: number): void;
    getContextAttributes?: () => { willReadFrequently?: boolean };
}
interface GlMediaStream {
    getVideoTracks(): Array<{ requestFrame(): void }>;
    getTracks(): Array<{ stop(): void }>;
}
interface GlCanvas {
    width: number;
    height: number;
    /* the skin variant (app-skin-jobs.js _lmSkinVariantOf): the GPU upload decodes src's crop at depth */
    _lmVariant?: { purpose: string; src: GlImg; crop: number[] | null; depth: number; rev: number; sheet: boolean };
    /* the same picture and part as an older renderer (a reference version) reads them */
    _lmSrc?: GlImg | null;
    _lmSrcRect?: number[];
    _lmCircle?: boolean;
    _lmDrawn?: number;
    _lmCtx?: GlCanvas2D;
    getContext(kind: '2d', opts?: { willReadFrequently?: boolean }): GlCanvas2D;
    toDataURL(type: string): string;
    toBlob(cb: (b: Blob) => void, type: string): void;
    captureStream(fps: number): GlMediaStream;
    addEventListener(type: string, cb: (e: { preventDefault(): void }) => void, opts?: { once?: boolean }): void;
}
interface GlDiv {
    appendChild(el: GlCanvas): void;
    remove(): void;
}
interface GlImg {
    src: string;
    width?: number | undefined;
    height?: number;
    _lmBlob?: Blob;
    decode(): Promise<void>;
}
interface GlVideo {
    muted: boolean;
    playsInline: boolean;
    srcObject: GlMediaStream | null;
    videoWidth: number;
    videoHeight: number;
    currentTime: number;
    play(): Promise<void>;
    pause(): void;
    requestVideoFrameCallback(cb: () => void): void;
}
interface GlContext {
    [k: string]: unknown;
    BLEND: number;
    DEPTH_TEST: number;
    DITHER: number;
    LESS: number;
    LEQUAL: number;
    COLOR_BUFFER_BIT: number;
    DEPTH_BUFFER_BIT: number;
    TEXTURE_2D: number;
    TEXTURE_2D_ARRAY: number;
    TEXTURE0: number;
    READ_FRAMEBUFFER: number;
    COLOR_ATTACHMENT0: number;
    RGBA: number;
    UNSIGNED_BYTE: number;
    SRC_ALPHA: number;
    ONE_MINUS_SRC_ALPHA: number;
    ONE: number;
    CURRENT_PROGRAM: number;
    VERTEX_ARRAY_BINDING: number;
    DRAW_FRAMEBUFFER_BINDING: number;
    VIEWPORT: number;
    ACTIVE_TEXTURE: number;
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: number;
    RENDERER: number;
    viewport(x: number, y: number, w: number, h: number): void;
    clearColor(r: number, g: number, b: number, a: number): void;
    depthMask(f: boolean): void;
    clear(mask: number): void;
    enable(cap: number): void;
    disable(cap: number): void;
    isEnabled(cap: number): boolean;
    blendFunc: (s: number, d: number) => void;
    blendFuncSeparate(sRgb: number, dRgb: number, sA: number, dA: number): void;
    depthFunc(fn: number): void;
    useProgram(p: unknown): void;
    uniform1i(loc: unknown, v: number): void;
    uniform1f(loc: unknown, v: number): void;
    uniform2f(loc: unknown, x: number, y: number): void;
    createVertexArray(): unknown;
    bindVertexArray(vao: unknown): void;
    bindTexture(t: number, tex: unknown): void;
    texImage2D: (...args: unknown[]) => unknown;
    texSubImage3D: (...args: unknown[]) => unknown;
    createTexture(): unknown;
    createFramebuffer(): unknown;
    deleteFramebuffer(fb: unknown): void;
    deleteTexture(tex: unknown): void;
    bindFramebuffer(t: number, fb: unknown): void;
    framebufferTexture2D(t: number, a: number, tt: number, tex: unknown, lvl: number): void;
    framebufferTextureLayer(t: number, a: number, tex: unknown, lvl: number, layer: number): void;
    readPixels(x: number, y: number, w: number, h: number, f: number, t: number, d: Uint8Array): void;
    activeTexture(u: number): void;
    getParameter(p: number): unknown;
    getError(): number;
    getExtension(name: 'WEBGL_lose_context'): { loseContext(): void; restoreContext(): void };
    getExtension(name: 'WEBGL_debug_renderer_info'): { UNMASKED_RENDERER_WEBGL: number } | null;
}
interface AtlasSlot {
    page: number;
    x: number;
    y: number;
    shelf: { free: unknown[] };
}
interface TextEntry {
    w: number;
    h: number;
    bytes: number;
    tex?: unknown;
    slot?: AtlasSlot;
    atlas: { code: number[]; banks: unknown[] };
}
interface GlAtlas {
    h: number;
    w: number;
    tex: unknown;
    code: number[];
    banks: Array<{ tex: unknown; start: number }>;
    layers: number;
    alloc: { maxPages: number; pages: Array<{ top: number }> };
}
interface GlPixiState {
    gl?: GlContext | null;
    lost?: boolean;
    state: string;
    canvas?: GlCanvas;
    /* the backend asked for and the one PixiJS made (render-pixi-init.js) */
    kind?: string;
    backend?: string;
    err?: string;
    renderer: { gl: GlContext; resetState(): void; destroy(): void; texture: { managedTextures?: unknown[] }; render?: ((o?: unknown) => unknown) | undefined };
    rawGl?: boolean;
    /* the presented PixiJS frames: render-pixi-init.js _lmPixiPresent adds one only after renderer.render
     * (the witness of presentFrame; a true-but-inactive present leaves it) */
    frames?: number;
    ordFrames?: number;
    /* #233: the depth tested shadow and glow pass (render-pixi-cells.js _lmPixiShadowPass) */
    shPass?: { n: number; qn: number; links?: unknown[] | null } | null;
    gridRTFrames?: number;
    msaa?: boolean;
    ringPx: number;
    landN: number[];
    textSegs?: unknown[];
    ordSegs?: unknown[];
    ordSh?: unknown[];
    ringOne?: unknown[];
    slots?: Array<{ src?: { update: () => unknown; _wrappedUp?: boolean }; nativeBodyF?: number; sprite?: { visible?: boolean }; uw?: number; uh?: number; lastF?: number }>;
    frameN?: number;
    ink?: number;
    linkFail?: string;
    fxMiss?: number;
    fxMissWhy?: string;
    fxMissBy?: Record<string, number> | null;
    fx?: Array<{ pools: Record<string, unknown[]>; tgt: { segs: unknown[] }; groups: unknown[] }>;
    /* the live suffix route and its native publication (C2: on from _lmPixiBuild; a case with probe false turns both off) */
    liveJellyRasterProbe?: boolean;
    liveJellyNativeProbe?: boolean;
    /* B4: the labels the frame drew from their own textures (render-pixi-text.js) */
    textOwnN?: number;
}
interface GlPageCell {
    id?: number;
    x: number;
    y: number;
    size: number;
    targetSize?: number;
    startSize?: number;
    isVirus?: boolean;
    isFood?: boolean;
    isEjected?: boolean;
    invisible?: boolean;
    removed?: boolean;
    points?: Array<{ x: number; y: number }>;
    maxPointRad?: number;
    color: string;
    targetNick: string;
    nick?: string;
    skin?: string;
    alpha?: number;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
    spectator?: number;
    mass: number;
    oppColor?: string | null;
    _webglRendered?: boolean;
    _webglCellIdx?: number | undefined;
    _webglZ?: number | undefined;
    _jellyFrameId?: number;
    _lmJellyI?: number | undefined;
    _lmJp?: Float64Array;
    _lmJa?: unknown;
    _lmJn?: number;
    _lmMkOk?: number;
    _lmMgOk?: number;
    _lmFgOk?: number;
    _lmFgLab?: number | undefined;
    _lmPxSlotK?: number;
    _deathSlowMo?: boolean;
    massCanvas?: { txtCanvas: GlCanvas };
    isInView?(): boolean;
    lmChatLine?(): { message: string; time: number } | null;
    setDrawing?(): void;
    setDrawingScale?(): void;
    lmChatBubble?(ctx: GlCanvas2D): void;
    lmLabels?(): number;
    setNick?(n?: string): boolean;
    setMass?(s?: number): boolean;
    drawMerge?(ctx: GlCanvas2D): void;
    drawMass?(): void;
    lmFbBadge?(): GlCanvas | null;
    drawSpecialSkin?(ctx: GlCanvas2D, y: number, cb?: (name: string) => void): void;
    /* TEST-GOLDENS2: Cell.draw of the real prototype (lib/cell-proto.js) */
    draw?(ctx: GlCanvas2D, moved?: boolean): void;
    drawImageSpecialSkin?: unknown;
    lmDrawSpecialArrow?: unknown;
    lmPaintNormalSkinKey?(): string | null;
    lmVirusSpikePath?(p: GlCanvas2D, x: number, y: number, r: number, w: number): void;
    lmTeamNickHidden?(): boolean;
}
interface GlRenderer {
    _lmGlGen?: number;
    _lm3dPrep(P: GlPixiState, jelly: boolean): boolean;
    gl: GlContext | null;
    gridGl?: GlContext | null;
    ctx: GlCanvas2D | null;
    canvas?: GlCanvas;
    glCanvas: GlCanvas;
    overlayCanvas?: GlCanvas | null;
    overlayCtx?: GlCanvas2D | null;
    gridCanvas: GlCanvas;
    canvasWidth: number;
    canvasHeight: number;
    dpr?: number;
    scale: number;
    camX: number;
    camY: number;
    _skinHalf: boolean;
    _jellyFrameId?: number;
    _glSkinFrame?: number;
    _lmGlPass?: unknown;
    _lmTextBytes: number;
    _lmMassTex: Map<GlPageCell, TextEntry> | null;
    _lmMassBytes: number;
    _lmTextAtlas: GlAtlas | null;
    _lmTextAtlasOff?: boolean;
    _lmTextFrame?: number;
    _lmTextBatchOn?: boolean;
    _textCanvas: GlCanvas;
    _textCtx?: GlCanvas2D;
    _lmSkinPut?: unknown;
    _lmSkinReady?: unknown[];
    _lmSplitPred?: boolean;
    _lmPixi?: GlPixiState;
    _lmPxOrd?: boolean;
    _lmPxStrict?: boolean;
    _lmPxO?: { segN: number; slotN: number };
    _lmPixiRingRtAt?: number;
    _glSkinLayers: { owner: Array<{ keys: string[] } | undefined> } | null;
    _elMapPointA?: { x: number; y: number };
    _elMapPointB?: { x: number; y: number };
    _elMapScratch?: { x: number; y: number };
    _elMapDeform?: Record<string, unknown>;
    _elMapDebris?: unknown[];
    _spawnEffect?: Record<string, unknown>;
    _frameSeconds?: number;
    _testSceneFrame?: number;
    _testRawSkin?: GlCanvas;
    _testRawRevision?: number;
    _testSpecialFrame?: number;
    glSkinArray: unknown;
    glSkinArray2?: unknown;
    glSkinMap: Record<string, number | undefined>;
    glTextCache: Map<string, TextEntry>;
    glCellProgram: unknown;
    glTextProgram: unknown;
    glTextVAO: unknown;
    u_text_viewCenter: unknown;
    u_text_viewScale: unknown;
    u_text_tex: unknown;
    u_text_alpha: unknown;
    glJellyVertexData: Float32Array;
    glJellyStride: number;
    glJellyDrawStarts: number[];
    glJellyDrawCounts: number[];
    indicator?: GlCanvas;
    heartIndicator?: GlCanvas;
    smileIndicator?: GlCanvas;
    cellsColored: Record<string, GlCanvas>;
    __dl?: { sync(): void; draw(x: GlCanvas2D, cell: GlPageCell, r: number, jelly: boolean): void };
    initWebGL(): void;
    initGridWebGL(): void;
    _lmGlViewport(gl: GlContext, w: number, h: number): void;
    ensureLegendWorldMapMaterialWebGL(): boolean;
    clearWebGLGrid(): void;
    drawPixiLegendWorldMapMaterial(): boolean;
    drawPixiLegendWorldMapDebris(): boolean;
    /* the names the frozen reference (refSrc, before POSTR-RETIRE-A) has for the same draws */
    drawLegendWorldMapMaterialWebGL(): boolean;
    drawLegendWorldMapDebrisWebGL(): boolean;
    drawWebGLCellBatch(cells: GlPageCell[]): boolean;
    drawWebGLMultiboxRings(): void;
    drawWebGLTextPass?(gl: GlContext, cells: GlPageCell[]): void;
    drawPixiCellText(c: GlPageCell): void;
    _lmTextFrameBegin(): void;
    _lmRasterText(t: string, f: string, c: string, s: string, w: number): void;
    getOrCreateTextTexture(t: string, f: string, c: string, s: string, w: number): TextEntry | null;
    _lmTextRelease(e: TextEntry): void;
    _lmTextAtlasSlot: (a: GlAtlas, w: number, h: number, b: boolean) => AtlasSlot | null;
    _lmTextFlush(): void;
    _lmTextStageFlush?: () => void;
    _lmTextAdopt?: unknown;
    _lmTextAtlasGet?: () => GlAtlas;
    _lmPixiTextOwnPut?: (e: TextEntry, w: number, h: number, at: number[] | null, stage: unknown) => boolean;
    _lmMassTexture(c: { id: number }, t: string, f: string, col: string, s: string, w: number): TextEntry | null;
    uploadSkinTexture(url: string, node: GlCanvas | GlImg): number;
    _lmSkinGpuPut?: (cv: GlCanvas, layer: number, flag: boolean) => boolean;
    _lmGlMarked(c: GlPageCell): boolean;
    _lmGlMerged(c: GlPageCell): boolean;
    drawWebGLSelectedRing(): boolean;
    drawRing(x: GlCanvas2D, cx: number, cy: number, size: number, a: number, col: string): void;
    _lmGlFgDone(c: GlPageCell): boolean;
    _lmMbRingPut(c: GlPageCell, out: Float32Array, off: number, s: number): boolean;
    _lmPixiSetCanvas?(kind?: string): boolean;
    _lmPixiStart(): Promise<void>;
    _lmPixiResize(): void;
    _lmPixiFrameStart(): void;
    _lmPixiPresent(): boolean | void;
    /* (read by the present; --present-fault inactive swaps them for one present) */
    _lmPixiActive?: (() => boolean) | undefined;
    _lmFrameGL?: boolean | undefined;
    drawPixiCellScene(cells: GlPageCell[]): boolean;
    _lmSkinGl(): GlContext;
    /* the mip levels of a skin layer after a write of its base level (#141 item 5) */
    _lmSkinMips?: (layer: number) => void;
    /* a skin array sampled from its base level only; the mip levels made (1: none) */
    _lmRawGlArrayNoMips?: (gl: GlContext, tex: unknown) => void;
    glSkinMipLevels?: number;
    /* the mass text from the glyph atlas (#141 item 3); false: its own raster */
    _lmMassGlyphDraw?: (...args: unknown[]) => boolean;
    _lmPixiSlotOf(c: GlPageCell): GlCanvas2D | null;
    _lmCellPack(cells: GlPageCell[], data: unknown, max: number, noSkin: boolean): unknown;
    _lmJellyPack(cells: GlPageCell[]): unknown;
    preDrawCellsColors(col: string): void;
    _lmPixiSuffixBand(c: GlPageCell, st: GlCanvas2D, x: number, y: number, r: number, col: string): boolean;
    _lmPixiSuffixBarrier(c: GlPageCell): void;
    _lmPixiSuffixJelly(c: GlPageCell, st: GlCanvas2D, lw: number, col: string, contour: boolean, flag: boolean, rasterBacked?: boolean): boolean;
    /* V1-19: Cell.draw's raster-backed jelly route (a jelly body with a canvas skin while the live probe is on) */
    _lmPixiJellyRasterProbeEnabled(): boolean;
    _lmPixiConfirmJellyRasterBody(c: GlPageCell, st: GlCanvas2D): void;
    _lmPixiRasterTx(c: GlPageCell): unknown;
    _lmPixiSuffixJellySkinRaster(c: GlPageCell, st: GlCanvas2D, sk: GlCanvas, x: number, y: number, w: number, h: number, lw: number, col: string): unknown;
    _lmPixiRasterConfirm(ticket: unknown, ok: boolean): void;
    _lmPixiSuffixContour(c: GlPageCell, st: GlCanvas2D, x: number, y: number, r: number, lw: number, col: string, flag: boolean): boolean;
    _lmPixiSuffixBody(c: GlPageCell, st: GlCanvas2D, tex: GlCanvas, x: number, y: number, r: number, col: string, flag: boolean): boolean;
    _lmPixiSuffixSkin(c: GlPageCell, st: GlCanvas2D, sk: GlCanvas, x: number, y: number, w: number, h: number): boolean;
    _lmPixiSuffixRing(c: GlPageCell, st: GlCanvas2D, x: number, y: number, r: number, opts: Record<string, unknown>): boolean;
    _lmPixiSuffixLabel(c: GlPageCell, st: GlCanvas2D, k: string, pic: GlCanvas, x: number, y: number, w: number, h: number): boolean;
    _lmPixiSuffixFinish(c: GlPageCell): void;
    drawPixiFood(food: unknown[]): boolean;
    drawPixiGrid(): boolean;
    drawPixiGridShader(): boolean;
    drawPixiFoodList(food: unknown[]): boolean;
    drawPixiRingsBatch(recs: unknown[], a: number, col: string, alpha: number, s: number, lw: number, threat?: boolean): boolean;
    drawPixiDashedRingsBatch(recs: unknown[], a: number, col: string, alpha: number, s: number, lw: number): boolean;
    /* the frozen reference's names (refSrc, before POSTR-RETIRE-A) */
    drawWebGLGridShader(): boolean;
    drawFoodWebGL(food: unknown[]): boolean;
    drawWebGLRingsBatch(recs: unknown[], a: number, col: string, alpha: number, s: number, lw: number, threat?: boolean): boolean;
    drawWebGLDashedRingsBatch(recs: unknown[], a: number, col: string, alpha: number, s: number, lw: number): boolean;
    drawGrid(ctx: GlCanvas2D): void;
    drawCachedFood(ctx: GlCanvas2D, food: unknown[], s: number): void;
    _lmPixiCtxFor(layer: number): GlCanvas2D | null;
    _lmPixiFxClose(): void;
    _lmPixiScreen(): GlCanvas2D;
    drawSectors(ctx: GlCanvas2D, b: boolean, nx: number, ny: number, x0: number, y0: number, x1: number, y1: number, c1: string, c2: string, w: number, l: boolean): void;
    drawMapBorders(ctx: GlCanvas2D, b: boolean, x0: number, y0: number, x1: number, y1: number, c: string, w: number): void;
    drawSpawnEffect(ctx: GlCanvas2D): void;
    drawVirusesRange(ctx: GlCanvas2D, v: Array<{ x: number; y: number; size: number }>): void;
    _lmPixiArcText(fn: unknown, c: GlCanvas2D, s: string, x: number, y: number, r: number, a: number, st: boolean): void;
    drawTextAlongArc: (c: GlCanvas2D, s: string, x: number, y: number, r: number, a: number, st: boolean) => void;
    drawLmPings(ctx: GlCanvas2D): void;
    drawViewport(ctx: GlCanvas2D, l: string, x0: number, y0: number, x1: number, y1: number, c: string, w: number): void;
    drawSplitVectorGuide(ctx: GlCanvas2D, cells: unknown[]): void;
    _lmDrawGradBubble(ctx: GlCanvas2D, c: { x: number; y: number; size: number }, a: number, col: string, s: number): void;
    drawWaves(): void;
    _lmPixiBattleCtx(): GlCanvas2D;
    drawBattleArea(ctx: GlCanvas2D): void;
    _lmPixiBorderCtx(x0: number, y0: number, x1: number, y1: number, c: string, w: number): GlCanvas2D | null;
    _lmPixiRemovedCtx(cells: GlPageCell[]): GlCanvas2D | null;
    isLegendWorldMapDeformationVisible?: () => boolean;
    deformWorldPoint?: (x: number, y: number, out: { x: number; y: number }) => { x: number; y: number };
    drawTeammatesInd(ctx: GlCanvas2D, x: number, y: number, size: number, c: GlPageCell): void;
    drawFBTracking(ctx: GlCanvas2D, players: Array<{ x: number; y: number; size: number }>, x: number, y: number): void;
    drawBubbleCircles(ctx: GlCanvas2D, players: unknown[], scale: number, width: number, alpha: number, stroke: string): void;
    drawViewPorts(ctx: GlCanvas2D | null): void;
    _lmPixiWith(k: number, name: string, a?: unknown, b?: unknown): boolean;
    _lmFoodGpuOk(): boolean;
    _lmFoodUnder?: boolean;
    _lmGridGlClear?: boolean;
}
interface GlEnv {
    window: GlWindow;
    LM: {
        cells: GlPageCell[];
        playerCells: GlPageCell[];
        playerCellsMulti: GlPageCell[];
        play: boolean;
        showCustomSkins: boolean;
        gameMode: string;
        hideSmallBots: boolean;
        multiBoxPlayerExists: boolean;
        removedCells: GlPageCell[];
        sortCells: boolean;
        indexedCells: Record<number, GlPageCell>;
        selected?: number | undefined;
        _isReplay?: boolean;
        _lmConnState?: string;
        isLegendWorld?: boolean;
        serverType?: string;
        mapMinX?: number;
        mapMinY?: number;
        mapMaxX?: number;
        mapMaxY?: number;
        mapOffsetFixed?: boolean;
        cursorX?: number;
        cursorY?: number;
        _lmPings?: unknown[];
        Waves?: unknown[];
        battleRoyale?: Record<string, unknown>;
        srvViewMinX?: number;
        srvViewMinY?: number;
        srvViewMaxX?: number;
        srvViewMaxY?: number;
        showFood?: boolean;
    };
    application: {
        gameMode: string;
        customSkinsMap: Record<string, string>;
        customSkinsCache: Record<string, GlCanvas>;
        loadSkin(): void;
        _lmTouchSkin(): void;
        /* the skin URL's frame cache keys (app-skin-lookup.js _lmUrlKeys) */
        _lmUrlKeys(url: string): { c3: string; c: string };
        setAutoHideCellInfo(t: number): boolean;
        getCustomSkin(nick: string): string | null;
        customSkinKey(nick: string): string | null;
        setVirusColor(sz?: number): unknown;
        setVirusStrokeColor(sz?: number): unknown;
        playSound(): void;
        _lmSkinCacheKey?: (u: string) => string;
        getCachedSkin?: (c: Record<string, unknown>, k: string) => unknown;
        /* V1-19: the game's check that a jelly skin is its own finished skin (the native jelly skin publication) */
        _lmIsFinishedGameSkin?: (img: unknown) => boolean;
        selectedProfile?: number;
    };
    defaultSettings: Record<string, unknown>;
    defaultmapsettings: Record<string, unknown>;
    ogarcopythelb: { color: string };
    ogario: { viewScale: number };
}
interface GlWindow {
    ogario?: GlEnv['ogario'];
    /* --present-fault: the fault presentFrame makes once ('render' or 'inactive'; '' when used) */
    __glbPresentFault?: string | undefined;
    navigator: { deviceMemory: number };
    devicePixelRatio: number;
    legendmod?: GlEnv['LM'];
    application?: GlEnv['application'];
    multiboxPlayerEnabled?: number;
    fullSpectator?: boolean;
    clientProfiler?: unknown;
    PIXI?: unknown;
    LM_DPR?: number;
    legendmod5?: Record<string, unknown>;
    teammatenicks?: string[];
    _lmTeammateNickSet?: Set<string>;
    /* (TEST-GOLDENS2: the renderer the real Cell.draw calls) */
    drawRender?: GlRenderer;
    SpecialEffectPlayers?: Record<string, string> | undefined;
    replayGreyScale?: boolean;
    replaySepia?: boolean;
    replayHueRotate?: boolean;
    LMDyingLight?: { isEnabled(): boolean; virusTexture(): string };
    videoSkinPlayer?: Record<string, GlVideo>;
    /* V1-14: the page's video skin player hook (_lmPixiVideoLayer calls it) */
    checkVideos?: (url: string, nick: string, ring?: unknown) => void;
    /* V1-19, V1-20: the page's check that a special picture is the game's own asset (theme-presets);
     * with the live probe on, every test picture passes it */
    lmSpecialStaticReady?: (name: string, img: unknown) => boolean;
    _testRawImage?: GlImg;
    profiles?: Array<{ color: string }> | undefined;
    cimg2?: GlCanvas | undefined;
    cimg5?: GlCanvas | undefined;
    testAnimatCells?: boolean;
    __glbScale?: number;
    /* V1-9: Cell's virus outline methods of the source (cellMethods), for the removed virus */
    __glbVirusFns?: string | null;
    /* V1-18: cellLabels of the source (Cell's label methods), for the slot cell with a new chat line */
    __glbC2d?: string | null;
    __glbSkinned: Record<string, number>;
    /* V1-12: _getFallbackGradient of runtime-globals.js (pixiStackCompare's Canvas2D avatar) */
    __glbFallback?: (key: string | number) => GlCanvas;
    __glbDeathSkin?: GlCanvas;
    __glbBg?: GlCanvas;
    __glbFog?: GlCanvas;
    __glbBlob?: GlCanvas;
    __glbSpecialFactory: (win: GlWindow, R: GlRenderer, eff: Record<string, string>) => {
        drawSpecialSkin: NonNullable<GlPageCell['drawSpecialSkin']>;
        drawImageSpecialSkin: unknown;
        lmDrawSpecialArrow: unknown;
    };
}
interface MinimalWebSocket {
    onmessage: ((ev: { data: string }) => void) | null;
    onopen: (() => void) | null;
    send(data: string): void;
    close(): void;
}
declare const WebSocket: new (url: string) => MinimalWebSocket;
declare const Image: new () => GlImg;
/* the page's Path2D and the dash state of a Canvas2D context (pixiStrokeReplay) */
interface GlPath2D {
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    closePath(): void;
    arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void;
}
declare const Path2D: new () => GlPath2D;
type GlDashCtx = GlCanvas2D & { lineDashOffset: number; setLineDash(d: number[]): void; getLineDash(): number[]; stroke(p?: GlPath2D): void };
declare function requestAnimationFrame(cb: (t: number) => void): number;
interface GlDoc {
    body: { appendChild(el: GlDiv): void };
    createElement(tag: 'canvas'): GlCanvas;
    createElement(tag: 'div'): GlDiv;
    createElement(tag: 'video'): GlVideo;
}
interface GlSetupObj {
    R: GlRenderer;
    env: GlEnv;
    /* pxSetup: the working copy's PixiJS state and the element its canvas is in */
    P?: GlPixiState;
    host?: GlDiv;
}
interface GlCfg {
    scale: number;
    /* #233: the case's PixiJS frame drawn normal (not ordered): the shadows of the depth tested pass */
    normal?: boolean | undefined;
    dpr?: number | undefined;
    jelly?: boolean | undefined;
    camX?: number | undefined;
    camY?: number | undefined;
    settings?: Record<string, unknown> | undefined;
    map?: Record<string, unknown> | undefined;
    restore?: boolean | undefined;
    noAtlas?: boolean | undefined;
    textAlpha?: number | undefined;
    merge?: boolean | undefined;
    size?: number | undefined;
    skinAlpha?: number | undefined;
    labels?: boolean | undefined;
    fill?: boolean | undefined;
    alpha?: number | undefined;
    sizes?: number[] | undefined;
    nick?: string | undefined;
    virus?: boolean | undefined;
    pixi?: boolean | undefined;
    skins?: boolean | undefined;
    magenta?: boolean | undefined;
    dump?: boolean | undefined;
    kind?: string | undefined;
    cell?: Record<string, unknown> | undefined;
    mode?: string | undefined;
    /* TEST-GOLDENS2: the PixiJS backend of pxSetup ('canvas': the canvas backend) and the world points read */
    backend?: string | undefined;
    pts?: Array<[number, number]> | undefined;
    mates?: string[] | undefined;
    off?: boolean | undefined;
    rounds?: number | undefined;
    rings?: boolean | undefined;
    nofood?: boolean | undefined;
    ringRtAt?: number | undefined;
    layer?: number | undefined;
    litMin?: number | undefined;
    route?: boolean | undefined;
    imageFixture?: boolean | undefined;
    videoFixture?: string | null | undefined;
    videoRefresh?: boolean | undefined;
    strain?: number | undefined;
    debris?: boolean | undefined;
    cellAlpha?: number | undefined;
    band?: boolean | undefined;
    shadow?: boolean | undefined;
    contour?: boolean | undefined;
    skin?: string | undefined;
    ring?: boolean | undefined;
    foodColors?: string[] | undefined;
    overSrc?: string | undefined;
    overAfter?: boolean | undefined;
    food?: boolean | undefined;
    cells?: StackCell[] | undefined;
    bandsUnder?: boolean | undefined;
    removed?: boolean | undefined;
    replayFx?: string | undefined;
    chat?: boolean | undefined;
    /* V1-19: a special effect on the live suffix cell, its clock (seconds); probe: the special pictures
     * count as ready (true), the live suffix route off (false; C2 turns it on in _lmPixiBuild) */
    special?: string | undefined;
    sec?: number | undefined;
    probe?: boolean | undefined;
    /* V1-20: special effects on the Full Map cells */
    specials?: boolean | undefined;
    /* B4: labels in their own textures (labelAlign): 'direct', 'staged', null the atlas oracle */
    ownLabels?: string | null | undefined;
    /* #142: pixel-parity check for transparent mass labels */
    cellColor?: string | undefined;
    massPixelCheck?: boolean | undefined;
    keepMassGlyph?: boolean | undefined;
}
interface GlCompareStats {
    max: number;
    mean: number;
    differing: number;
    over8: number;
    litPixels: number;
    hashNew: number;
    maskPx?: number;
    okOld?: boolean;
    okNew?: boolean;
    glError?: number;
    pngOld?: string;
    pngNew?: string;
    case?: string;
}
interface CdpMsg {
    id?: number;
    method?: string;
    params?: { exceptionDetails?: { exception?: { description?: string }; text?: string } };
    error?: { message: string };
    result?: { result?: { value: unknown }; exceptionDetails?: { exception?: { description?: string }; text?: string } };
}
interface FxSpec {
    name: string;
    scale: number;
    dpr?: number | undefined;
    camX?: number | undefined;
    camY?: number | undefined;
    layer: number;
    litMin?: number | undefined;
    text?: boolean | undefined;
    route?: boolean | undefined;
    fallback?: boolean | undefined;
    videoFixture?: string | null | undefined;
    videoRefresh?: boolean | undefined;
    imageFixture?: boolean | undefined;
    map?: Record<string, unknown> | undefined;
    settings?: Record<string, unknown> | undefined;
    scene?: (ctx: GlCanvas2D, R: GlRenderer, LM: GlEnv['LM'], kind: string) => void;
    sceneSrc?: string;
}

declare const document: GlDoc;
declare const window: GlWindow;

const root = path.join(__dirname, '..', '..');
const args = process.argv.slice(2);
function opt(name: string, def: string): string;
function opt(name: string, def: null): string | null;
function opt(name: string, def: string | null): string | null {
    const i = args.indexOf(name);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
}
const FX = args.indexOf('--fx') >= 0;
const DLVIRUS = args.indexOf('--dlvirus') >= 0;
const LABELS = args.indexOf('--labels') >= 0;
const PIXI = args.indexOf('--pixi') >= 0;
/* --only TEXT: only the --pixi cases whose name has TEXT (case-sensitive substring); it implies
 * --require-browser. Pure values only: about a dozen tests require('./glbatch') under their own argv,
 * so nothing here exits or throws; main() checks the selection (glbFilterError) before any browser. */
const ONLY_AT = args.indexOf('--only');
const ONLY = ONLY_AT >= 0 ? (args[ONLY_AT + 1] ?? '') : null;
/* --require-browser: a missing or non-starting Chrome or a missing reference fails (exit 1) */
const REQUIRE_BROWSER = args.includes('--require-browser');
const STRICT = REQUIRE_BROWSER || ONLY_AT >= 0;
/* --present-fault render|inactive (test-only, with --pixi --only): the first witnessed present fails */
const PRESENT_FAULT_AT = args.indexOf('--present-fault');
const PRESENT_FAULT = PRESENT_FAULT_AT >= 0 ? (args[PRESENT_FAULT_AT + 1] ?? '') : null;
/* the reason the selection flags cannot run, or null */
function glbFilterError(): string | null {
    if (args.some((a) => a.startsWith('--only='))) return '--only=TEXT is not supported; use --only TEXT';
    if (PRESENT_FAULT !== null) {
        if (PRESENT_FAULT !== 'render' && PRESENT_FAULT !== 'inactive') return '--present-fault needs render or inactive';
        if (!PIXI || ONLY_AT < 0) return '--present-fault needs --pixi and --only TEXT';
    }
    if (ONLY_AT < 0) return null;
    if (args.lastIndexOf('--only') !== ONLY_AT) return 'duplicate --only';
    if (!ONLY || !ONLY.trim() || ONLY.startsWith('--')) return '--only requires non-empty TEXT';
    if (!PIXI) return '--only requires --pixi';
    if (args.includes('--jelly-mask-gate')) return '--only is not supported with --jelly-mask-gate';
    return null;
}
/* the cases and groups --only selected (each one when there is no --only) */
let selectedCases = 0;
function selectCase(name: string, alias?: string): boolean {
    if (ONLY && name.indexOf(ONLY) < 0 && !(alias && alias.indexOf(ONLY) >= 0)) return false;
    selectedCases++;
    return true;
}
/* --only matched nothing: a failure (a filtered run is a browser acceptance run) */
function noSelectedCases(): boolean {
    if (ONLY_AT >= 0 && selectedCases === 0) { console.log('FAIL glbatch: no cases matched --only ' + JSON.stringify(ONLY)); return true; }
    return false;
}

function findChrome(): string | undefined {
    if (process.env['CHROME_PATH']) return process.env['CHROME_PATH'];
    const cands: string[] = [];
    if (process.platform === 'win32') {
        for (const base of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env['LOCALAPPDATA'], 'C:/Program Files', 'C:/Program Files (x86)']) {
            if (base) cands.push(path.join(base, 'Google/Chrome/Application/chrome.exe'), path.join(base, 'Chromium/Application/chrome.exe'));
        }
    } else if (process.platform === 'darwin') {
        cands.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium');
    } else {
        const dirs = (process.env['PATH'] || '').split(path.delimiter).concat(['/usr/bin', '/usr/local/bin', '/snap/bin']);
        for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) for (const d of dirs) if (d) cands.push(path.join(d, n));
    }
    return cands.find((f) => { try { return fs.statSync(f).isFile(); } catch (_e) { return false; } });
}

/* ---- the renderer source, cut out of ogario.v4.js ---- */
function block(src: string, i: number): string {
    let d = 0;
    const j = src.indexOf('{', i);
    for (let k = j; k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
    }
    throw new Error('unbalanced block at ' + i);
}
function grabFn(src: string, name: string): string | null {
    const m = new RegExp('\\n {0,4}function ' + name + '\\(').exec(src);
    return m ? block(src, m.index + 1) : null;
}
/* The font revision's family helpers that lmLabelFamily and the canvas text call (runtime-globals.js:
 * lmFontFamiliesUse and the rest, with their declared-only Set); '' in a version without them */
function fontHelpers(src: string): string {
    const fns = ['lmFontFamilyName', 'lmFontFamiliesUse', 'lmFontUse'].map((n) => grabFn(src, n)).filter((f): f is string => !!f);
    return fns.length ? 'var _lmFontSeen;\n' + fns.join('\n') + '\n' : '';
}
function grabVar(src: string, name: string): string | null {
    const m = new RegExp('\\n {0,4}var ' + name + ' = [^\\n]*').exec(src);
    if (!m) return null;
    /* an object literal over several lines (var x = {): the whole literal */
    return /\{\s*$/.test(m[0]) ? block(src, m.index + 1) + ';' : m[0].slice(1);
}
/* Helper functions the renderer calls (missing ones are simply left out: an older version may
 * not have them). lmMassTexDue is replaced below so every mass label is drawn in the first frame
 * (the real rule spreads new mass textures over frames, which would make the comparison depend
 * on timing). */
const HELPERS = ['lmTextTexBudget', 'lmTextCacheEvict', 'lmMassDue', 'lmMassDisplayInterval', 'lmMassLag', 'lmMassPoolTrim',
    'lmSkinLayersNew', 'lmSkinLayerPick', 'lmSkinLayerTake', 'lmSkinLayerTouch', 'lmSkinUnpremulLut', 'lmSkinJobPick', 'lmSkinJobsRun', 'lmSkinSlack', 'lmClockMs', 'lmSkinLayersGrow', 'lmSkinArrayBudget',
    'lmMultiboxRingPlayer', '_lmMbOwnLive', 'lmMbUnitValid', 'lmMbAlive', 'lmMultiboxRingColor', 'lmMbSlotColor', 'lmMultiboxRing', 'lmUnitCellsInto',
    'lmJellyFanIndices', 'lmJellyBandIndices', 'lmTextAtlasNew', 'lmTextAtlasAlloc', 'lmTextAtlasFree', 'lmTextAtlasLayers', 'lmTextAtlasStep', 'lmTextAtlasMaxPages', 'lmTextAtlasBankCap', 'lmTextAtlasUnit',
    'lmSkinsShown', 'lmOwnColorPlaying', 'lmOwnBodyColor', 'lmBodyColorOverride', 'lmCellSkinFades', 'lmCellBodyTint', 'lmColorRgba', 'lmMbShadowOn', 'lmMbShadowColor', 'lmColorInt', 'lmDlSync', 'lmDlSkinCell', 'lmDlSkinKey', 'lmDlVirusKey', 'lmDlVirusDraw', 'lmWorldSkinKey', 'lmDlBackground', 'lmBgReady', 'lmBgAlpha',
    'pickPlayerCellBySize', 'lmLabelFamily', '_lmBorderColorNow', 'lmRenderBackendPref',
    'lmVirusMassMode', 'lmVirusTextShown', 'lmVirusMother', 'lmVirusLabel', 'lmVirusFill',
    /* the border glow reads its size through the settings' number parser (map-settings.js, d1dd14ad6a) */
    'lmSchemaNumber',
    /* V1-12: Cell.draw's gradient avatar of a cell without a colour (runtime-globals.js) */
    '_djb2Hash', '_getFallbackGradient'];
const VARS = ['LM_MB_RING_DEFAULT_COLORS', '_lmMbSlotCol', 'LM_MB_RING_MIN_SCREEN_PX', 'LM_MB_RING_SIZE', '_lmMbRingOut', '_lmColorIntCache', '_lmColorRgbaCache', '_lmCellTintCache', '_lmCellTintFor', '_lmDl', '_lmDlVirus', '_lmDlThr', 'LM_BG_FADE_MS', 'LM_BG_BACK_FADE_MS',
    'LM_VIRUS_SPLIT_MASS', 'LM_MOTHER_BASE_MASS',
    'lmPhysicsRules', '_fallbackGradientCache', '_FALLBACK_GRADIENT_MAX', '_FALLBACK_GRADIENT_SIZE', '_EAT_PULSE_MAGNITUDE', '_lmRenderBackend'];

function rendererFactory(src: string): RendererBundle {
    src = src.replace(/\r\n/g, '\n');
    const start = src.indexOf('    window.drawRender = {');
    if (start < 0) throw new Error('window.drawRender not found');
    /* the literal ends at the first line that is only "    }" (brace counting would trip over
     * braces in its strings and regular expressions) */
    const endM = /\n    \};?[ \t]*\n/.exec(src.slice(start));
    if (!endM) throw new Error('end of window.drawRender not found');
    const lit = src.slice(start + '    window.drawRender = '.length, start + endM.index + endM[0].indexOf('}') + 1);
    const parts: string[] = [];
    for (const n of HELPERS) { const f = grabFn(src, n); if (f) parts.push(f); }
    for (const n of VARS) { const v = grabVar(src, n); if (v) parts.push(v); }
    parts.push(fontHelpers(src));
    const settings = (name: string): string => block(src, src.indexOf('var ' + name + ' = {') + ('var ' + name + ' = ').length);
    return {
        defaults: '{ defaultSettings: ' + settings('defaultSettings') + ',\n defaultmapsettings: ' + settings('defaultmapsettings') + ' }',
        factory: 'function (env) {\n' +
            'var window = env.window, LM = env.LM, application = env.application, defaultSettings = env.defaultSettings,\n' +
            '  defaultmapsettings = env.defaultmapsettings, ogarcopythelb = env.ogarcopythelb, ogario = env.ogario;\n' +
            'function lmMultiboxIdMaster() { return null; }\n' +
            /* (C100: env.activeSlot, the player the keys move in a case that switches it; else P1) */
            'function lmMultiboxControlledPlayer() { return env.activeSlot || 1; }\n' +
            'function lmIsReplayConn(lm) { return !!(lm && (lm._lmConnState === "replay" || (typeof lm.ws === "string" && /^(?:wss?:\\/\\/)?imsolo\\.pro\\.replay(?:[:/?#]|$)/i.test(lm.ws)))); }\n' +
            'var _lmInTextBegin = false;\n' +
            parts.join('\n') + '\n' +
            'function lmMassTexDue(entry, text, style) { return entry && entry.txt === text && entry.style === style ? 0 : 1; }\n' +
            'if (typeof lmSkinUnpremulLut === \'function\') env.lmSkinUnpremulLut = lmSkinUnpremulLut;\n' +
            'var R = ' + lit + ';\n' +
            'return R;\n}'
    };
}

/* Cell methods (this.NAME = function blocks) cut out of the source, as a page factory (env) => (cell)
 * => cell giving a cell those methods; pre: code put before (helpers they call); null when one is
 * missing */
function cellMethods(src: string, names: string[], pre: string): string | null {
    src = src.replace(/\r\n/g, '\n');
    const parts = [pre];
    for (const n of names) {
        const m = new RegExp('\\n\\s*this\\.' + n + ' = function').exec(src);
        if (!m) return null;
        parts.push('cell.' + block(src, src.indexOf('this.' + n, m.index)).slice(5) + ';');
    }
    return 'function (env) {\n' +
        'var window = env.window, defaultSettings = env.defaultSettings, defaultmapsettings = env.defaultmapsettings, application = env.application,\n' +
        '  ogario = env.ogario, drawRender = { _drawSettings: null };\n' +
        parts[0] + '\nreturn function (cell) {\n' + parts.slice(1).join('\n') + '\nreturn cell;\n};\n}';
}
/* Cell.draw's Canvas2D nick and mass, cut out of the same source: irenderfromagario and the
 * cell methods that lay out and draw them (labelAlign in the page); null when one is missing */
function cellLabels(src: string): string | null {
    src = src.replace(/\r\n/g, '\n');
    const tr = grabFn(src, 'irenderfromagario');
    if (!tr) return null;
    /* the label font family with its fallbacks (absent in older versions) */
    const methods = ['setScale', 'setFontSize', 'setStrokeSize', 'setDrawing', 'setDrawingScale', 'layoutNick', 'drawNick', 'setNick', 'setMass', 'drawMass'];
    if (/\bthis\.lmTeamNickHidden\s*=\s*function/.test(src)) methods.push('lmTeamNickHidden');
    const virus = ['lmMassDisplayInterval', 'lmVirusMassMode', 'lmVirusTextShown', 'lmVirusMother', 'lmVirusLabel', 'lmVirusFill'].map(n => grabFn(src, n) || '')
        .concat(['LM_VIRUS_SPLIT_MASS', 'LM_MOTHER_BASE_MASS'].map(n => grabVar(src, n) || '')).join('\n');
    return cellMethods(src, methods, tr + '\n' + (grabFn(src, 'lmLabelFamily') || '') + '\n' + fontHelpers(src) + '\n' + virus);
}

function labelFontsAsNow(ref: RendererBundle, now: RendererBundle): RendererBundle {
    const at = now.factory.indexOf('\nfunction lmLabelFamily(');
    if (ref.factory.indexOf('lmLabelFamily(') >= 0 || at < 0) return ref;
    const nick = "var fontFamily = defaultSettings.namesFontFamily || 'Ubuntu';";
    if (ref.factory.indexOf(nick) < 0) {
        console.log('     reference label fonts left as they were (anchor not found: ' + nick + ')');
        return ref;
    }
    const s = ref.factory.replace(nick, () => 'var fontFamily = lmLabelFamily(defaultSettings.namesFontFamily);')
        .replace(/var massFontFamily =\s*defaultSettings\.massFontFamily \|\|\s*fontFamily;/, () => 'var massFontFamily = lmLabelFamily(defaultSettings.massFontFamily);')
        .replace('\nvar R = ', () => '\n' + block(now.factory, at + 1) + '\n' + fontHelpers(now.factory) + '\nvar R = ');
    return { defaults: ref.defaults, factory: s };
}

/* A reference version's nick and mass placed as the working copy places them (its baseline where
 * Cell.draw's Canvas2D has it, _lmLabelBase): the statements are cut out of the working copy and put
 * in place of the reference's ('middle' baseline, the nick at the cell centre, the mass box right
 * below 1.4 font sizes), so the pixel comparisons with the reference still check everything else to
 * the bit. The --labels checks compare the placement itself with Canvas2D. Unchanged when a
 * version has none of it (already placed so) or an anchor is missing (noted). Its nick and mass
 * font families get the working copy's fallbacks too (lmLabelFamily), so a label has the same
 * texture key in both (the atlas bank check finds each nick under its key). */
function labelsAsNow(ref: RendererBundle, now: RendererBundle): RendererBundle {
    ref = labelFontsAsNow(ref, now);
    const landed = landCullAsNow(ref.factory, now.factory);
    if (landed !== ref.factory) ref = { defaults: ref.defaults, factory: landed };
    if (ref.factory.indexOf('_lmLabelBase(') >= 0) return ref;
    const f = now.factory;
    const stmt = (start: string): string => { const i = f.indexOf(start); if (i < 0) throw new Error(start); return f.slice(i, f.indexOf(';', i) + 1); };
    const i = f.indexOf('_lmLabelBase(px) {');
    if (i < 0) return ref;
    const base = block(f, i);
    const nickPx = stmt('var nickPx = '), nickDy = stmt('var nickDy = '), massPx = stmt('var massPx = '), massOff = stmt('var massOffsetY =');
    /* the working copy's alphabetic baseline, written with the reference's context name (tctx) */
    if (f.indexOf(".textBaseline = 'alphabetic';") < 0) throw new Error("textBaseline = 'alphabetic'");
    const baseY = "tctx.textBaseline = 'alphabetic'; " + stmt('var baseY = ');
    let s = ref.factory;
    const swap = (from: string, to: string, all?: boolean): void => {
        if (s.indexOf(from) < 0) throw new Error(from);
        s = all ? s.split(from).join(to) : s.replace(from, () => to);
    };
    try {
        swap('\n        _lmRasterText(text, font,', '\n        ' + base + ',\n        _lmRasterText(text, font,');
        swap("tctx.textBaseline = 'middle';", baseY);
        swap('fullW / 2, fullH / 2)', 'fullW / 2, baseY)', true);
        swap('this.drawWebGLTextQuad(nickEntry, cell.x, cell.y, 0, nickWorldH, z);', nickPx + ' ' + nickDy + ' this.drawWebGLTextQuad(nickEntry, cell.x, cell.y, nickDy, nickWorldH, z);');
        const m = /var massOffsetY =[^;]*;/.exec(s);
        if (!m) throw new Error('var massOffsetY');
        s = s.slice(0, m.index) + nickPx + ' ' + massPx + ' ' + massOff + s.slice(m.index + m[0].length);
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        console.log('     reference labels left as they were (anchor not found: ' + msg + ')');
        return ref;
    }
    return { defaults: ref.defaults, factory: landCullAsNow(s, now.factory) };
}

/* #276 A2-GFX-09 grid: deformed grid/sector raw bounds in the working copy include _lmDeformCullPad();
 * align the frozen reference's viewMargin in the same test cases so pixiLandCompare compares equivalent geometry. */
function landCullAsNow(refFactory: string, nowFactory: string): string {
    if (!/var viewMargin =\s*300 \/\s*Math\.max\(\s*viewScale,\s*0\.001\s*\)\s*\+\s*this\._lmDeformCullPad\(\)/.test(nowFactory)) return refFactory;
    return refFactory.replace(/var viewMargin = 300 \/\s*Math\.max\(viewScale,\s*0\.001\);/,
        'var viewMargin = 300 / Math.max(viewScale, 0.001) + (this.isLegendWorldMapDeformationVisible && this.isLegendWorldMapDeformationVisible() ? 1000 : 0);');
}

/* --pixi: the frozen reference of the PixiJS pictures (V1-1). The working copy's own WebGL batch, gridGl
 * and land share their packers and shaders with PixiJS and lose their WebGL-only members when PixiJS
 * becomes the only renderer, so the PixiJS bodies, grid, food and land are compared with the WebGL
 * pictures of this fixed revision (the last one checked, which still has the WebGL renderer) instead. */
const PIXI_REF = 'ae53ecf83';

/* ---- the goldens of the default mode's scene cases ----
 * fixtures/glbatch/<case>.png: the tile GOLDEN_TILE (x, y, width, height in screen pixels, top-down) of
 * the 1920 x 1080 frame the working copy's PixiJS renderer draws, as readPixels gives it: premultiplied
 * RGBA (a pixel that is not opaque looks darker in an image viewer). --update-goldens writes them from
 * the frames of the run; do that only for a change meant to alter the pictures, on a machine where
 * --pixi passes. The committed ones were made on 576998d9d (Intel UHD, Chrome 158), where these frames
 * equal the custom WebGL renderer's (#74 R freezes them before that renderer is retired). */
const GOLDEN_DIR = path.join(__dirname, 'fixtures', 'glbatch');
const GOLDEN_TILE = [1180, 60, 640, 360];
const UPDATE_GOLDENS = args.indexOf('--update-goldens') >= 0;

function glbCrc32(buf: Buffer): number {
    let c = ~0;
    for (let i = 0; i < buf.length; i++) {
        c ^= buf[i];
        for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
}
function glbPngChunk(type: string, data: Buffer): Buffer {
    const head = Buffer.alloc(8), tail = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'latin1');
    tail.writeUInt32BE(glbCrc32(td), 0);
    return Buffer.concat([head, data, tail]);
}
/* the Paeth predictor of PNG filter 4 */
function glbPaeth(a: number, b: number, c: number): number {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
/* rgba (w * h * 4 bytes, top-down rows) as an 8-bit RGBA PNG; per row the filter with the smallest
 * sum of absolute byte values (the usual heuristic), deflate level 9 */
function pngEncode(w: number, h: number, rgba: Buffer): Buffer {
    const stride = w * 4, raw = Buffer.alloc((stride + 1) * h), cand = Buffer.alloc(stride);
    for (let y = 0; y < h; y++) {
        const row = y * stride, prev = y ? row - stride : -1;
        let best = -1, bestSum = Infinity;
        for (let f = 0; f <= 4; f++) {
            let sum = 0;
            for (let i = 0; i < stride; i++) {
                const x = rgba[row + i], a = i >= 4 ? rgba[row + i - 4] : 0, b = prev >= 0 ? rgba[prev + i] : 0, c = prev >= 0 && i >= 4 ? rgba[prev + i - 4] : 0;
                const v = (x - (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : glbPaeth(a, b, c))) & 255;
                cand[i] = v;
                sum += v < 128 ? v : 256 - v;
            }
            if (sum < bestSum) {
                bestSum = sum; best = f;
                raw[y * (stride + 1)] = f;
                cand.copy(raw, y * (stride + 1) + 1);
            }
        }
        if (best < 0) throw new Error('png row ' + y);
    }
    const ih = Buffer.alloc(13);
    ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), glbPngChunk('IHDR', ih), glbPngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), glbPngChunk('IEND', Buffer.alloc(0))]);
}
/* an 8-bit RGBA PNG, not interlaced (what pngEncode writes): its size and top-down rows */
function pngDecode(png: Buffer): { w: number; h: number; rgba: Buffer } {
    if (png.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Error('not a PNG');
    let at = 8, w = 0, h = 0;
    const idat: Buffer[] = [];
    while (at + 8 <= png.length) {
        const len = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8), data = png.subarray(at + 8, at + 8 + len);
        if (type === 'IHDR') {
            w = data.readUInt32BE(0); h = data.readUInt32BE(4);
            if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error('PNG is not 8-bit RGBA without interlace');
        } else if (type === 'IDAT') idat.push(data);
        else if (type === 'IEND') break;
        at += 12 + len;
    }
    const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * 4, out = Buffer.alloc(stride * h);
    if (raw.length !== (stride + 1) * h) throw new Error('PNG data size');
    for (let y = 0; y < h; y++) {
        const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, prev = y ? row - stride : -1;
        for (let i = 0; i < stride; i++) {
            const a = i >= 4 ? out[row + i - 4] : 0, b = prev >= 0 ? out[prev + i] : 0, c = prev >= 0 && i >= 4 ? out[prev + i - 4] : 0;
            out[row + i] = (raw[src + i] + (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? glbPaeth(a, b, c) : NaN)) & 255;
            if (f > 4) throw new Error('PNG filter ' + f);
        }
    }
    return { w: w, h: h, rgba: out };
}
/* two pictures of the same size, channel by channel */
function rgbaDiff(a: Buffer, b: Buffer): { max: number; mean: number; differing: number; over8: number } {
    /* (pictures of different lengths: every channel differs, so a truncated tile never passes) */
    if (a.length !== b.length) { const all = Math.max(a.length, b.length); return { max: 255, mean: 255, differing: all, over8: all }; }
    let max = 0, sum = 0, n = 0, big = 0;
    for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i]);
        if (d) { n++; sum += d; if (d > max) max = d; if (d > 8) big++; }
    }
    return { max: max, mean: sum / a.length, differing: n, over8: big };
}
/* A tile (GOLDEN_TILE) against its golden fixtures/glbatch/<golden>.png (dir: another folder, the
 * --self-test fixtures), through check; write: written from this tile first (--update-goldens). The
 * differences, or null without a readable golden. A case passes with a max channel difference of 8 or
 * fewer than 0.05 % of the channels over 8. */
function goldenAgainst(name: string, golden: string, got: Buffer, write: boolean, check: (name: string, ok: boolean) => void, dir: string = GOLDEN_DIR): ReturnType<typeof rgbaDiff> | null {
    const file = path.join(dir, golden + '.png'), rel = path.relative(root, file).replace(/\\/g, '/');
    if (write) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(file, pngEncode(GOLDEN_TILE[2], GOLDEN_TILE[3], got));
        console.log('     ' + name + ': golden written (' + rel + ')');
    }
    let want: Buffer | null = null, why = '';
    try { const g = pngDecode(fs.readFileSync(file)); if (g.w === GOLDEN_TILE[2] && g.h === GOLDEN_TILE[3]) want = g.rgba; else why = 'golden is ' + g.w + 'x' + g.h; }
    catch (e: unknown) { why = (e instanceof Error ? e.message : String(e)).split('\n')[0]; }
    if (!want) { check(name + ': golden ' + rel + ' readable (' + why + '; --update-goldens writes it)', false); return null; }
    const d = rgbaDiff(want, got), chans = GOLDEN_TILE[2] * GOLDEN_TILE[3] * 4;
    console.log('     ' + name + ': against the golden max diff ' + d.max + ', mean ' + d.mean.toFixed(5) + ', channels differing ' + d.differing + ' (' + (100 * d.differing / chans).toFixed(3) + '%), >8: ' + d.over8);
    /* the golden is this picture of the same renderer (only GPU rounding may differ) */
    check(name + ': same picture as the golden (max channel diff <= 8, < 0.05% channels over 8)', d.max <= 8 || d.over8 < chans * 0.0005);
    return d;
}

/* ---- TEST-GOLDENS2: Full Map hidden copies and Teams colours, on PixiJS WebGL2 and the PixiJS canvas
 * backend (glbatch default and --pixi). Each scene is laid out on a 4 x 3 grid in the golden tile (scale 1,
 * the world origin in the tile's middle) and comes with its own list of the bodies it must show: their
 * place, size and colour, checked at five points of each body before the frame is compared with (or,
 * with --update-goldens, written as) its golden fixtures/glbatch/<scene>-<backend>.png. ---- */
interface GoldenBody { what: string; x: number; y: number; r: number; rgb: number[] }
interface GoldenScene { name: string; golden: string; cfg: GlCfg; cells: Array<Record<string, unknown>>; bodies: GoldenBody[]; info: string; ok: boolean }
const GOLDEN_VIRUS = '#33cc66';
const goldenRgb = (s: string): number[] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
/* the grid square of the i-th thing (4 columns of 150, 3 rows of 115 world units) */
const goldenAt = (i: number): [number, number] => [-225 + (i % 4) * 150, -115 + Math.floor(i / 4) * 115];
/* labels, skins, glows and rings off: the bodies and their colours alone */
const GOLDEN_MAP = { noNames: true, showMass: false, customSkins: false, virusGlow: false, virColors: false, mbRingsP1: false, mbRingsP2: false, transparentCells: false, transparentViruses: false, showCellShadows: false, multiBoxShadow: false };
const GOLDEN_CFG = { scale: 1, camX: -(GOLDEN_TILE[0] + GOLDEN_TILE[2] / 2 - 960), camY: 540 - (GOLDEN_TILE[1] + GOLDEN_TILE[3] / 2), jelly: false };

/* Full Map with 16 connections (the main one and 15 tiles, lib/mbplayers.js) after the real hide step
 * (lmMbFrameHide): each player seen by up to 16 connections, one copy drawn, the others hidden
 * (invisible, _lmMbPosDup). Every copy keeps the server colour of its own connection (no look applied),
 * so a hidden copy drawn over its drawn twin shows. Every live copy goes to the page in LM.cells'
 * order (the draw order), its offset from its entity kept; radii scaled to at most 50. */
function fullMapGoldenScene(): GoldenScene {
    const s = MB.scene({ players: 1, fullMap: true, tileIds: [3, 4, 20, 21, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17] });
    MB.populate(s);
    s.step(4);
    const live = s.LM.cells.filter((c) => c && !c.removed && !c.isFood);
    const ents = s.ents.filter((e) => !e.gone && e.kind !== 'food' && live.some((c) => c._ent === e));
    const k = 50 / Math.max(...ents.map((e) => e.size)), cells: Array<Record<string, unknown>> = [], bodies: GoldenBody[] = [];
    let hidden = 0, showing = 0;
    for (const c of live) {
        const i = ents.indexOf(c._ent);
        if (i < 0 || i >= 12) continue;
        const e = c._ent, g = goldenAt(i), x = g[0] + (c.x - e.x) * k, y = g[1] + (c.y - e.y) * k, r = c.size * k;
        cells.push({ id: c.id, x: x, y: y, size: r, color: c.color, invisible: !!c.invisible, _lmMbPosDup: !!c._lmMbPosDup, isVirus: c.isVirus, isEjected: c.isEjected,
            isPlayerCell: c.isPlayerCell, isPlayerCellMulti: c.isPlayerCellMulti, spectator: c.spectator || 0, targetNick: c.isVirus ? '' : c.targetNick });
        if (!c.invisible) bodies.push({ what: e.kind + ' ' + e.key + ' (connection ' + c._lmSrc + ')', x: x, y: y, r: r, rgb: goldenRgb(c.isVirus ? GOLDEN_VIRUS : c.color) });
        else {
            hidden++;
            const shown = live.find((t) => t._ent === e && !t.invisible);
            if (shown && shown.color !== c.color && live.indexOf(c) > live.indexOf(shown)) showing++;
        }
    }
    const sockets = s.allSources().length, drawnOnce = s.audit().dup.length === 0;
    return { name: 'Full Map hidden copies (16 connections)', golden: 'fullmap-hidden', cells: cells, bodies: bodies,
        cfg: Object.assign({ map: GOLDEN_MAP, settings: { virusColor: GOLDEN_VIRUS, virusStrokeColor: GOLDEN_VIRUS } }, GOLDEN_CFG),
        info: sockets + ' connections, ' + ents.length + ' entities, ' + bodies.length + ' copies drawn, ' + hidden + ' hidden (' + showing + ' of them in another colour over their drawn copy)',
        ok: sockets === 16 && ents.length === 12 && bodies.length === 12 && drawnOnce && showing > 100 };
}
/* Teams: each cell drawn in its team's colour (the server's), with every setting on that would draw a
 * cell in another colour outside Teams: "My custom colour" (my cells and a multibox unit's own cell),
 * "Simplified cell colors" (another player's cell seen through the unit or a Full Map tile: the food
 * colour) and opponent colours (a band). The same scene in FFA must draw those other colours
 * (teamsGoldenScene(':ffa'): the Teams rules are what keep the team colours). */
const GOLDEN_RED = '#e53935', GOLDEN_BLUE = '#1e88e5', GOLDEN_GREEN = '#43a047', GOLDEN_FOOD = '#5000ff', GOLDEN_OWN = '#01d9cc';
const GOLDEN_TEAMS: Array<[string, number, Record<string, unknown>, string, string]> = [
    /* what, its size, the cell, its team colour, its FFA colour */
    ['my cell', 50, { isPlayerCell: true }, GOLDEN_RED, GOLDEN_OWN],
    ['my split piece', 30, { isPlayerCell: true }, GOLDEN_RED, GOLDEN_OWN],
    ['a multibox unit\'s own cell', 45, { isPlayerCell: true, isPlayerCellMulti: true, spectator: 2 }, GOLDEN_RED, GOLDEN_OWN],
    ['a teammate', 40, { targetNick: 'Mate' }, GOLDEN_RED, GOLDEN_RED],
    ['an opponent with an opponent colour', 48, { oppColor: '#ffff00' }, GOLDEN_BLUE, GOLDEN_BLUE],
    ['an opponent seen through the unit', 42, { spectator: 2 }, GOLDEN_BLUE, GOLDEN_FOOD],
    ['an opponent seen through a Full Map tile', 46, { spectator: 17 }, GOLDEN_GREEN, GOLDEN_FOOD],
    ['an opponent of the third team', 36, {}, GOLDEN_GREEN, GOLDEN_GREEN],
    ['ejected mass', 18, { isEjected: true }, GOLDEN_BLUE, GOLDEN_BLUE],
    ['a virus', 50, { isVirus: true }, GOLDEN_VIRUS, GOLDEN_VIRUS]
];
function teamsGoldenScene(mode: string): GoldenScene {
    const cells: Array<Record<string, unknown>> = [], bodies: GoldenBody[] = [];
    GOLDEN_TEAMS.forEach(([what, r, cell, team, ffa], i) => {
        const g = goldenAt(i);
        cells.push(Object.assign({ id: 100 + i, x: g[0], y: g[1], size: r, color: team }, cell));
        bodies.push({ what: what, x: g[0], y: g[1], r: r, rgb: goldenRgb(mode === ':teams' ? team : ffa) });
    });
    return { name: mode === ':teams' ? 'Teams colours' : 'the Teams scene in FFA', golden: 'teams', cells: cells, bodies: bodies, info: cells.length + ' cells', ok: true,
        cfg: Object.assign({ mode: mode, mates: ['Mate'], map: Object.assign({}, GOLDEN_MAP, { myCustomColor: true, oneColoredSpectator: true, oppColors: true, oppRings: false }),
            settings: { foodColor: GOLDEN_FOOD, virusColor: GOLDEN_VIRUS, virusStrokeColor: GOLDEN_VIRUS } }, GOLDEN_CFG) };
}
interface GoldenFrameRes { ok: boolean; backend: string; glError: number; tile: string; tileLit: number; pts: number[][]; colors: string[] }
/* cellGoldens' defaults: the --only selection, the three scenes, fixtures/glbatch, --update-goldens */
interface CellGoldenOpts { select?: (name: string) => boolean; scenes?: GoldenScene[]; goldenDir?: string; update?: boolean }
/* the scenes on both backends; evaluate runs a page expression (window.__glb, __glbNew, __glbProto,
 * __glbDefaults set); returns the failed checks. A golden is written (--update-goldens) only from a
 * fully valid tile: the scene as built, drawn by that backend with no GL error and lit, every body of
 * its list in place, no cell colour changed and the exact RGBA length of the tile. */
async function cellGoldens(evaluate: (expr: string) => Promise<GoldenFrameRes>, opts: CellGoldenOpts = {}): Promise<number> {
    let failed = 0;
    const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };
    const near = (a: number[] | undefined, b: number[]): boolean => !!a && b.every((v, i) => Math.abs(v - (a[i] ?? NaN)) <= 4);
    const sel = opts.select || selectCase, dir = opts.goldenDir || GOLDEN_DIR, update = opts.update === undefined ? UPDATE_GOLDENS : opts.update;
    for (const sc of opts.scenes || [fullMapGoldenScene(), teamsGoldenScene(':teams'), teamsGoldenScene(':ffa')]) {
        if (!sel(sc.name)) continue;
        check(sc.name + ': the scene (' + sc.info + ')', sc.ok);
        for (const backend of ['webgl', 'canvas']) {
            const nm = sc.name + ' on PixiJS ' + (backend === 'canvas' ? 'canvas backend' : 'WebGL2');
            /* five points of each body: the middle and 0.35 r each way */
            const pts: Array<[number, number]> = [];
            for (const b of sc.bodies) pts.push([b.x, b.y], [b.x + 0.35 * b.r, b.y], [b.x - 0.35 * b.r, b.y], [b.x, b.y + 0.35 * b.r], [b.x, b.y - 0.35 * b.r]);
            const cfg = Object.assign({}, sc.cfg, { backend: backend, pts: pts });
            let r: GoldenFrameRes;
            try { r = await evaluate('__glb.goldenFrame(__glbNew, __glbProto, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc.cells) + ', ' + JSON.stringify(GOLDEN_TILE) + ')'); }
            catch (e: unknown) { check(nm + ': drawn (' + (e instanceof Error ? e.message : String(e)).split('\n')[0] + ')', false); continue; }
            const drawn = r.ok && r.backend === backend && r.glError === 0 && r.tileLit > GOLDEN_TILE[2] * GOLDEN_TILE[3] * 0.05;
            check(nm + ': drawn by that backend (' + r.backend + '), no GL error, the tile is not empty', drawn);
            const wrong: string[] = [];
            sc.bodies.forEach((b, i) => {
                for (let k = 0; k < 5; k++) { const p = r.pts[i * 5 + k]; if (!near(p, b.rgb)) wrong.push(b.what + ' point ' + k + ': ' + (p ? p.join(',') : 'none') + ', want ' + b.rgb.join(',')); }
            });
            if (wrong.length) console.log('     ' + wrong.slice(0, 6).join('\n     '));
            const listed = wrong.length === 0;
            check(nm + ': every body of the scene\'s list in its colour at its place and size (' + sc.bodies.length + ' bodies, ' + wrong.length + ' points wrong)', listed);
            const colorsOK = r.colors.join() === sc.cells.map((c) => c['color']).join();
            check(nm + ': no cell\'s colour changed by the renderer', colorsOK);
            /* (the FFA run of the Teams scene has no golden: its body colours above are its check) */
            if (sc.cfg.mode !== ':ffa') {
                const got = Buffer.from(r.tile, 'base64'), tileOK = got.length === GOLDEN_TILE[2] * GOLDEN_TILE[3] * 4;
                check(nm + ': exact RGBA tile length (' + got.length + ' bytes)', tileOK);
                if (tileOK) goldenAgainst(nm, sc.golden + '-' + backend, got, update && sc.ok && drawn && listed && colorsOK, check, dir);
            }
        }
    }
    return failed;
}

/* A split engine (LMexpress/engine/ogario.v4.js loading LMexpress/engine/core/**) at a git revision:
 * its files written into a temporary root and put together as the working copy's are (source-paths) */
function readSplitCore(ref: string): string {
    const names = execFileSync('git', ['-C', root, 'ls-tree', '-r', '--name-only', ref, '--', 'LMexpress/engine/ogario.v4.js', 'LMexpress/engine/core'], { encoding: 'utf8' })
        .split('\n').filter((n) => n.endsWith('.js'));
    if (!names.length) throw new Error('no LMexpress/engine at ' + ref);
    const out = execFileSync('git', ['-C', root, 'cat-file', '--batch'], { input: names.map((n) => ref + ':' + n).join('\n') + '\n', maxBuffer: 256 * 1048576 });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-glbref-'));
    try {
        let at = 0;
        for (const n of names) {
            const nl = out.indexOf(10, at), size = +out.subarray(at, nl).toString().split(' ')[2];
            if (!(size >= 0)) throw new Error('git cat-file: ' + n);
            const p = path.join(tmp, n);
            fs.mkdirSync(path.dirname(p), { recursive: true });
            fs.writeFileSync(p, out.subarray(nl + 1, nl + 1 + size));
            at = nl + 1 + size + 1;
        }
        return _lmReadSource('ogario/ogario.v4.js', tmp);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/* the reference version: --old FILE (an ogario.v4.js monolith) or DIR (a checkout whose engine is put
 * together as the working copy's), else --ref REF (default: defRef), monolith or split engine */
function readOld(defRef: string): string {
    const file = opt('--old', null);
    if (file) return fs.statSync(file).isDirectory() ? _lmReadSource('ogario/ogario.v4.js', path.resolve(file)) : fs.readFileSync(file, 'utf8');
    const ref = opt('--ref', defRef);
    let split = false;
    try { split = !!execFileSync('git', ['-C', root, 'ls-tree', '--name-only', ref, '--', 'LMexpress/engine/core'], { encoding: 'utf8' }).trim(); } catch (_e) { split = false; }
    if (split) return readSplitCore(ref);
    return execFileSync('git', ['-C', root, 'show', ref + ':ogario/ogario.v4.js'], { encoding: 'utf8', maxBuffer: 64 * 1048576 });
}

/* ---- seeded scene: real jelly points from the physics harness ---- */
const NICKS = ['Legend', 'Ωmega', 'ΛΕΓΕΝΤ', '[TAG] Hero', '玩家一号', 'ñandú', '🔥fire🔥', 'Zed', 'agar.io', 'sk1n', 'Ματθαίος', 'x', '★Star★', 'Ünïcødé', ''];
const SKINNED: Record<string, number> = { 'Legend': 0, 'Ωmega': 1, '[TAG] Hero': 2, 'sk1n': 3, 'Zed': 1 };
const COLORS = ['#ff3b3b', '#33ff66', '#3388ff', '#ffcc00', '#cc33ff', '#00e5ff', '#ff8800', '#888888', '#ffffff', '#1a1a1a'];

async function buildScene(J: Awaited<ReturnType<typeof bench.loadJelly>>, nBodies: number, seed: number): Promise<SceneCell[]> {
    J.setRandomSeed(seed);
    const cells = bench.makeScene(J, nBodies, 0, seed);
    const scratch: ReturnType<typeof bench.makeScene> = [];
    for (let f = 0; f < 6; f++) { bench.stepWorld(J, cells); bench.runFrame(J, scratch, false); }
    const rng = bench.makeRng(seed + 1);
    const out: SceneCell[] = [];
    for (const c of cells) {
        if (!c.points || c.points.length < 3) continue;
        const pts = new Array<number>(c.points.length * 2);
        for (let i = 0; i < c.points.length; i++) { pts[2 * i] = c.points[i].x; pts[2 * i + 1] = c.points[i].y; }
        const o: SceneCell = { id: c.id, x: c.x, y: c.y, size: c.size, isVirus: !!c.isVirus, maxPointRad: c.maxPointRad || c.size, pts: pts };
        if (!c.isVirus) {
            o.color = COLORS[(rng() * COLORS.length) | 0];
            o.nick = NICKS[(rng() * NICKS.length) | 0];
            const r = rng();
            if (r < 0.06) o.own = 1; else if (r < 0.1) o.own = 2;
        }
        out.push(o);
    }
    /* small -> large, the order LM.cells is sorted in */
    out.sort((a, b) => a.size - b.size || a.id - b.id);
    return out;
}

/* ---- the page side (serialised into the page) ---- */
function pageLib() {
    var W = 1920, H = 1080;
    function skinCanvas(k: number): GlCanvas {
        var c = document.createElement('canvas');
        c.width = c.height = 512;
        var x = c.getContext('2d');
        x.clearRect(0, 0, 512, 512);
        var cols = [['#d33', '#fd3'], ['#36f', '#fff'], ['#2a5', '#000'], ['#a3f', '#3fa']][k];
        for (var i = 0; i < 8; i++) {
            x.fillStyle = cols[i & 1];
            x.beginPath();
            x.moveTo(256, 256);
            x.arc(256, 256, 256, i * Math.PI / 4, (i + 1) * Math.PI / 4);
            x.fill();
        }
        if (k === 1) x.clearRect(160, 160, 192, 192);
        if (k === 3) { x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, 512, 256); }
        return c;
    }
    function makeEnv(defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg): GlEnv {
        var ds = Object.assign({}, defaults.defaultSettings, cfg.settings || {});
        var dm = Object.assign({}, defaults.defaultmapsettings, { jellyPhisycs: !!cfg.jelly, customSkins: true, virusGlow: true,
            /* older versions: their ring settings set as the one fixed ring now (on the player you control) */
            mbRingsP1: true, mbRingsP2: true, mbRingsActiveOnly: true }, cfg.map || {});
        var Lm: GlEnv['LM'] = { cells: [], playerCells: [], playerCellsMulti: [], play: true, showCustomSkins: true, gameMode: ':ffa', hideSmallBots: false,
            multiBoxPlayerExists: true, removedCells: [], sortCells: false, indexedCells: {} };
        var application: GlEnv['application'] = { gameMode: ':ffa', customSkinsMap: {}, customSkinsCache: {}, loadSkin: function () { }, _lmTouchSkin: function () { },
            _lmUrlKeys: function (url: string) { return { c3: url + '_cached3', c: url + '_cached' }; },
            setAutoHideCellInfo: function (t: number) { return t <= 40 || (window.__glbScale || 0) < 0.5 && t < 550 && t < 25 / (window.__glbScale || 1); },
            getCustomSkin: function (nick: string) { return this.customSkinsMap[nick] || null; },
            /* stand-in for the shared lookup (application.customSkinKey): the name map only */
            customSkinKey: function (nick: string) { return (nick && this.customSkinsMap[nick]) || null; },
            setVirusColor: function () { return ds['virusColor']; }, setVirusStrokeColor: function () { return ds['virusStrokeColor']; },
            playSound: function () { } };
        var win: GlWindow = { navigator: { deviceMemory: 8 }, devicePixelRatio: 1, __glbSkinned: window.__glbSkinned, __glbSpecialFactory: window.__glbSpecialFactory };
        win.legendmod = Lm;
        win.application = application;
        win.multiboxPlayerEnabled = 0;
        win.fullSpectator = false;
        win.clientProfiler = null;
        const ogObj = { viewScale: cfg.scale };
        win.ogario = ogObj;
        return { window: win, LM: Lm, application: application, defaultSettings: ds, defaultmapsettings: dm,
            ogarcopythelb: { color: '#01d9cc' }, ogario: ogObj };
    }
    function makeCells(env: GlEnv, scene: SceneCell[]): GlPageCell[] {
        var Lm = env.LM, cells: GlPageCell[] = [];
        for (var i = 0; i < scene.length; i++) {
            var s = scene[i], pts: Array<{ x: number; y: number }> = [];
            for (var k = 0; k < s.pts.length; k += 2) pts.push({ x: s.pts[k], y: s.pts[k + 1] });
            var c: GlPageCell = { id: s.id, x: s.x, y: s.y, size: s.size, isVirus: s.isVirus, isFood: false, isEjected: !!s.ejected, invisible: false, removed: false,
                points: pts, maxPointRad: s.maxPointRad, color: s.color || '#33ff33', targetNick: s.nick || '', skin: '', alpha: 1,
                isPlayerCell: s.own === 1, isPlayerCellMulti: s.own === 2, spectator: s.own === 2 ? 1 : 0, mass: 0,
                isInView: function () { return true; },
                /* as Cell: no chat line (the screen cull of the Canvas2D pass, _lmCellOffScreen, asks it) */
                lmChatLine: function () { return null; },
                /* This synthetic scene has no teammate membership. */
                lmTeamNickHidden: function () { return false; } };
            cells.push(c);
            if (s.own === 1) Lm.playerCells.push(c);
            if (s.own === 2) Lm.playerCellsMulti.push(c);
        }
        Lm.cells = cells;
        return cells;
    }
    /* V1-19, V1-20: live cells with a special effect: SpecialEffectPlayers[nick] (the page global the
     * renderer reads, effects) and Cell's drawSpecialSkin of the source (__glbSpecialFactory), its
     * pictures made once through the dispatcher's own loader hook */
    function liveSpecials(win: GlWindow, R: GlRenderer, effects: Record<string, string>, cells: GlPageCell[], fx: string[]): void {
        var methods = window.__glbSpecialFactory(win, R, effects), wRec = win as unknown as Record<string, GlCanvas | undefined>;
        var stack: Array<[number, string]> = [];
        var probe = { globalAlpha: 1, filter: 'none', save: function () { stack.push([this.globalAlpha, this.filter]); }, restore: function () { var a = stack.pop()!; this.globalAlpha = a[0]; this.filter = a[1]; } };
        cells.forEach(function (c, i) {
            if (!c.targetNick) c.targetNick = 'Special' + i;
            effects[c.targetNick] = fx[i % fx.length]!;
            c.startSize = c.targetSize = c.size;
            c.lmPaintNormalSkinKey = function () { return null; };
            c.drawSpecialSkin = methods.drawSpecialSkin; c.drawImageSpecialSkin = methods.drawImageSpecialSkin; c.lmDrawSpecialArrow = methods.lmDrawSpecialArrow;
            c.drawSpecialSkin(probe as unknown as GlCanvas2D, c.size, function (name: string) {
                if (!name || wRec[name]) return;
                var img = document.createElement('canvas'); img.width = 144; img.height = 108;
                var g = img.getContext('2d'); g.fillStyle = 'rgba(245,120,25,.75)'; g.fillRect(4, 4, 136, 100);
                g.fillStyle = '#1530f0'; g.fillRect(0, 0, 70, 42); g.fillStyle = '#30ff90'; g.fillRect(80, 42, 58, 50);
                wRec[name] = img;
            });
        });
    }
    function setup(factorySrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg, scene: SceneCell[]): GlSetupObj {
        var env = makeEnv(defaults, cfg);
        window.__glbScale = cfg.scale;
        var R = ((0, eval)('(' + factorySrc + ')') as (e: GlEnv) => GlRenderer)(env);
        var canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        R.glCanvas = canvas;
        R.canvasWidth = W; R.canvasHeight = H;
        R.initWebGL();
        if (!R.gl) throw new Error('initWebGL failed');
        R.gl.viewport(0, 0, W, H);
        R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
        R._skinHalf = false;
        uploadSkins(R, env);
        makeCells(env, scene);
        return { R: R, env: env };
    }
    /* skins: put four test skins into texture-array layers and map nicks to them */
    function uploadSkins(R: GlRenderer, env: GlEnv): void {
        var gl = R.gl!, urls: string[] = [];
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.glSkinArray);
        for (var k = 0; k < 4; k++) {
            var url = 'https://skins.test/' + k + '.png';
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, 512, 512, 1, gl.RGBA, gl.UNSIGNED_BYTE, skinCanvas(k));
            R.glSkinMap[url] = k;
            env.application.customSkinsCache[url] = skinCanvas(k);
            urls.push(url);
        }
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        var skinned = window.__glbSkinned;
        Object.keys(skinned).forEach(function (n) { env.application.customSkinsMap[n] = urls[skinned[n]]; });
    }
    /* The working copy's PixiJS scene in place of the WebGL batch setup() makes (the default mode and
     * --fx: the custom WebGL renderer of the working copy is retired, #74 R): its own W x H canvas with
     * window.PIXI injected, cfg.dpr as its pixel ratio, the four test skins in the layers uploadSkins
     * gives them on WebGL (through the skin context of PixiJS, _lmSkinGl), the cells of the scene.
     * frame(), gpuPixels(), gpuGl() and gpuEnd() take what it returns as they take setup()'s. */
    async function pxSetup(factorySrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg, scene: SceneCell[]): Promise<GlSetupObj> {
        var env = makeEnv(defaults, cfg), dpr = cfg.dpr || 1;
        env.window.PIXI = window.PIXI;
        window.__glbScale = cfg.scale;
        var R = ((0, eval)('(' + factorySrc + ')') as (e: GlEnv) => GlRenderer)(env);
        var host = document.createElement('div');
        document.body.appendChild(host);
        var canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        host.appendChild(canvas);
        R.canvas = canvas;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr; R.dpr = dpr;
        R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
        R._skinHalf = false;
        /* (cfg.backend 'canvas': the PixiJS canvas backend, no GPU part and no skin array) */
        var cvb = cfg.backend === 'canvas';
        if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas(cvb ? 'canvas' : undefined)) { host.remove(); throw new Error('PixiJS: no _lmPixiSetCanvas'); }
        await R._lmPixiStart();
        var P = R._lmPixi;
        if (!P || P.state !== 'ready' || !(cvb || R.glSkinArray)) { host.remove(); throw new Error('PixiJS not ready: ' + (P ? P.state + ' ' + P.err : 'failed') + (cvb || R.glSkinArray ? '' : ', no skin array')); }
        R._lmPixiResize();
        if (cvb) {
            makeCells(env, scene);
            return { R: R, env: env, P: P, host: host };
        }
        var sg = R._lmSkinGl(), urls: string[] = [];
        sg.bindTexture(sg.TEXTURE_2D_ARRAY, R.glSkinArray);
        for (var k = 0; k < 4; k++) {
            var url = 'https://skins.test/' + k + '.png';
            sg.texSubImage3D(sg.TEXTURE_2D_ARRAY, 0, 0, 0, k, 512, 512, 1, sg.RGBA, sg.UNSIGNED_BYTE, skinCanvas(k));
            R.glSkinMap[url] = k;
            env.application.customSkinsCache[url] = skinCanvas(k);
            urls.push(url);
        }
        sg.bindTexture(sg.TEXTURE_2D_ARRAY, null);
        /* the layers' mip levels, as the renderer's own skin writes make them */
        for (k = 0; k < 4; k++) if (R._lmSkinMips) R._lmSkinMips(k);
        P.renderer.resetState();
        var skinned = window.__glbSkinned;
        Object.keys(skinned).forEach(function (n) { env.application.customSkinsMap[n] = urls[skinned[n]]; });
        makeCells(env, scene);
        return { R: R, env: env, P: P, host: host };
    }
    /* the context the frame is read from: PixiJS's (pxSetup) or the WebGL batch's (setup) */
    function gpuGl(o: GlSetupObj): GlContext {
        return o.P ? o.P.renderer.gl : o.R.gl!;
    }
    function gpuPixels(o: GlSetupObj): Uint8Array {
        var gl = gpuGl(o), buf = new Uint8Array(W * H * 4);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        return buf;
    }
    /* the renderer gone: PixiJS destroyed with its canvas, or the WebGL context lost */
    function gpuEnd(o: GlSetupObj): void {
        if (o.P) {
            try { o.P.renderer.destroy(); } catch (_e) { }
            if (o.host) o.host.remove();
        } else o.R.gl!.getExtension('WEBGL_lose_context').loseContext();
    }
    /* One present, witnessed: the same owner and exactly one more PixiJS frame (render-pixi-init.js
     * _lmPixiPresent adds to P.frames only after renderer.render; a true-but-inactive present leaves it).
     * It never retries the frame or the present, never throws, and gives false without P. --present-fault
     * (window.__glbPresentFault, once): 'render' makes PixiJS's render throw, 'inactive' makes PixiJS read
     * as inactive with no GPU frame prepared, for this one present. */
    function presentFrame(R: GlRenderer, P: GlPixiState | null | undefined): boolean {
        if (!P) return false;
        var before = P.frames || 0, shown = false, has = Object.prototype.hasOwnProperty;
        /* (a dropped PixiJS state may have no renderer left: the render fault waits for one that has) */
        var rd = P.renderer || null, fault = typeof window !== 'undefined' && window.__glbPresentFault || '';
        if (fault === 'render' && !rd) fault = '';
        var ownRender = !!rd && has.call(rd, 'render'), keepRender = rd ? rd.render : undefined;
        var ownActive = has.call(R, '_lmPixiActive'), keepActive = R._lmPixiActive, keepGL = R._lmFrameGL;
        try {
            if (fault) {
                window.__glbPresentFault = '';
                if (fault === 'render' && rd) rd.render = function () { throw new Error('glbatch --present-fault render'); };
                else if (fault === 'inactive') { R._lmPixiActive = function () { return false; }; R._lmFrameGL = false; }
            }
            shown = R._lmPixiPresent() !== false;
        } catch (_e) { shown = false; }
        finally {
            if (fault === 'render' && rd) { if (ownRender) rd.render = keepRender; else delete rd.render; }
            else if (fault === 'inactive') { if (ownActive) R._lmPixiActive = keepActive; else delete R._lmPixiActive; R._lmFrameGL = keepGL; }
        }
        return shown && R._lmPixi === P && (P.frames || 0) === before + 1;
    }
    /* One frame of a pxSetup: frame start, the cell scene (bodies, rings, labels and marks), then
     * over(c) on the stand-in context of the layer over the cells (as renderFrame draws there), the
     * present; false when the scene or the present failed or PixiJS was dropped (or no PixiJS). */
    function frame(o: GlSetupObj, over?: (c: GlCanvas2D) => void): boolean {
        var R = o.R, env = o.env;
        R._jellyFrameId = (R._jellyFrameId || 0) + 1;
        if (o.P) {
            R._lmPixiFrameStart();
            var okp = R.drawPixiCellScene(env.LM.cells) !== false;
            if (over) {
                var fc = R._lmPixiCtxFor(4);
                if (!fc) okp = false;
                else over(fc);
                R._lmPixiFxClose();
                if (o.P.rawGl) { o.P.renderer.resetState(); o.P.rawGl = false; }
            }
            return presentFrame(R, o.P) && okp;
        }
        return false;
    }
    /* One frame of a pxSetup on the PixiJS canvas backend, as renderFrame draws it there: the frame
     * start, every cell's real Cell.draw (cell-proto.js) on #canvas in the world transform, the present
     * (PixiJS shows #canvas through its bridge); false when the present failed or PixiJS was dropped. */
    function canvasFrame(o: GlSetupObj): boolean {
        var R = o.R, cells = o.env.LM.cells, s = R.scale;
        if (!R.canvas || !o.P) return false;
        var ctx = R.canvas.getContext('2d');
        R._jellyFrameId = (R._jellyFrameId || 0) + 1;
        R._lmPixiFrameStart();
        R.ctx = ctx;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.setTransform(s, 0, 0, s, W / 2 - R.camX * s, H / 2 - R.camY * s);
        for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            c._jellyFrameId = R._jellyFrameId;
            if (!c.removed && c.draw) c.draw(ctx, false);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        return presentFrame(R, o.P);
    }
    function pixels(R: GlRenderer): Uint8Array {
        var gl = R.gl!, buf = new Uint8Array(W * H * 4);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        return buf;
    }
    /* the frame as a PNG data URL (rows flipped: readPixels starts at the bottom) */
    function png(px: Uint8Array): string {
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), img = x.createImageData(W, H);
        for (var y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
        x.putImageData(img, 0, 0);
        return c.toDataURL('image/png');
    }
    /* mask (one byte per pixel, readPixels rows): pixels left out of the comparison */
    function diff(a: Uint8Array, b: Uint8Array, mask: Uint8Array | null): GlCompareStats {
        var max = 0, sum = 0, n = 0, big = 0, lit = 0, hash = 0;
        for (var i = 0; i < a.length; i++) {
            hash = (Math.imul(hash, 31) + b[i]) | 0;
            if (mask && mask[i >> 2]) continue;
            var d = Math.abs(a[i] - b[i]);
            if (d) { n++; sum += d; if (d > max) max = d; if (d > 8) big++; }
            if ((i & 3) === 3 && a[i]) lit++;
        }
        return { max: max, mean: sum / a.length, differing: n, over8: big, litPixels: lit, hashNew: hash };
    }
    /* Label atlas uploads of the working copy's PixiJS renderer (the atlas banks are texture arrays
     * PixiJS makes, _lmPixiTexArray): each label made through getOrCreateTextTexture must hold, in its
     * atlas slot, exactly the texels its own texture gets from the same raster (texImage2D, the
     * per-label path before the atlas), and no texSubImage3D may read a canvas (that read waits for
     * the GPU: tens of ms per label on integrated GPUs). */
    /* texture array and layer of atlas page p: in its bank (a.banks), or the one texture array of
     * versions before the banks */
    function atlasLayer(a: GlAtlas, p: number): [unknown, number] {
        if (!a.banks) return [a.tex, p];
        var b = a.banks[a.code[p] >> 12];
        return [b.tex, p - b.start];
    }
    async function atlasUploads(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }) {
        var o = await pxSetup(src, defaults, { scale: 0.35, jelly: true }, []), R = o.R, gl = gpuGl(o);
        /* PixiJS's own GL state cache after the raw GL reads here */
        var px = function (): void { if (o.P) o.P.renderer.resetState(); };
        var labels: Array<[string, string, string, string, number]> = [['Legend', '700 34px Ubuntu', '#ffffff', '#000000', 3], ['1.5k', '700 26px Ubuntu', '#ffffff', '#000000', 3], ['7', '700 12px Ubuntu', '#ffffff', '#000000', 2],
            ['ΛΕΓΕΝΤ ★', '700 40px Ubuntu', '#ffcc00', '#202020', 4], ['P123', '400 18px Arial', 'rgba(255,255,255,0.7)', '', 0],
            ['玩家🔥', '700 64px Ubuntu', '#33ff33', '#000', 5], ['half', '700 30px Ubuntu', 'rgba(200,100,50,0.5)', 'rgba(0,0,0,0.3)', 3]];
        var canvasReads = 0, t3 = gl.texSubImage3D;
        gl.texSubImage3D = function () { var s = arguments[arguments.length - 1] as { getContext?: unknown } | undefined; if (s && s.getContext) canvasReads++; return t3.apply(gl, arguments as unknown as unknown[]); };
        var res: {
            canvasReads: number; inAtlas: number; max: number; differing: number; labels: number;
            stagedOwn?: boolean; adoptFallback?: boolean; adopted?: boolean; adoptDiffering?: number; glError?: number;
        } = { canvasReads: 0, inAtlas: 0, max: 0, differing: 0, labels: labels.length };
        var fb = gl.createFramebuffer(), own = gl.createTexture();
        function read(attach: () => void, w: number, h: number): Uint8Array {
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
            attach();
            var b = new Uint8Array(w * h * 4);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            px();
            return b;
        }
        /* the texels of the label l as its own texture gets them from _textCanvas: read the
         * premultiplied GPU canvas with UNPACK_PREMULTIPLY_ALPHA_WEBGL and apply lmSkinUnpremulLut()
         * so it matches Chrome's exact CPU conversion used by _lmRawGlUnpremulToTex rather than
         * Chrome's +-1 GPU readback approximation on accelerated canvases */
        var atlasLut: Uint8Array | null = null;
        function ownTexels(l: [string, string, string, string, number], w: number, h: number): Uint8Array {
            R._lmRasterText(l[0], l[1], l[2], l[3], l[4]);
            if (!atlasLut && R._lmSkinPut && typeof (o.env as unknown as { lmSkinUnpremulLut?: () => Uint8Array }).lmSkinUnpremulLut === 'function') {
                atlasLut = (o.env as unknown as { lmSkinUnpremulLut: () => Uint8Array }).lmSkinUnpremulLut();
            }
            gl.bindTexture(gl.TEXTURE_2D, own);
            var wgl = gl as unknown as { pixelStorei: (p: unknown, v: boolean) => void };
            var useLut = !(R as unknown as { _lmUpPremul?: boolean })._lmUpPremul && !!atlasLut;
            var prevPre = !!gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
            if (useLut) wgl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, R._textCanvas);
            if (useLut) wgl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, prevPre);
            gl.bindTexture(gl.TEXTURE_2D, null);
            var out = read(function () { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, own, 0); }, w, h);
            if (useLut && atlasLut) {
                for (var p = 0; p < out.length; p += 4) {
                    var a = out[p + 3]!;
                    if (a < 255) {
                        var row = a * 256;
                        out[p] = atlasLut[row + out[p]!]!;
                        out[p + 1] = atlasLut[row + out[p + 1]!]!;
                        out[p + 2] = atlasLut[row + out[p + 2]!]!;
                    }
                }
            }
            return out;
        }
        function compare(got: Uint8Array, gw: number, x0: number, y0: number, want: Uint8Array, w: number, h: number): void {
            for (var y = 0; y < h; y++) for (var x = 0; x < w * 4; x++) {
                var d = Math.abs(got[((y0 + y) * gw + x0) * 4 + x] - want[y * w * 4 + x]);
                if (d) { res.differing++; if (d > res.max) res.max = d; }
            }
        }
        function inAtlas(e: TextEntry, l: [string, string, string, string, number]): void {
            res.inAtlas++;
            var a = R._lmTextAtlas!, sl = e.slot!;
            var got = read(function () { var at = atlasLayer(a, sl.page); gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, at[0], 0, at[1]); }, 2048, 1024);
            compare(got, 2048, sl.x, sl.y, ownTexels(l, e.w, e.h), e.w, e.h);
        }
        try {
            for (var i = 0; i < labels.length; i++) {
                var l = labels[i], e = R.getOrCreateTextTexture(l[0], l[1], l[2], l[3], l[4]);
                if (!e || !e.slot) continue;
                inAtlas(e, l);
            }
            /* the same labels made in the text pass: drawn on the staging canvas, uploaded together
             * (_lmTextStageFlush); one without a slot copied from there into its own texture */
            if (typeof R._lmTextStageFlush === 'function') {
                res.labels += labels.length;
                R.glTextCache.forEach(function (c) { R._lmTextRelease(c); });
                R.glTextCache.clear();
                R._lmTextBytes = 0;
                R._lmTextBatchOn = true;
                var staged = labels.map(function (sl) { return R.getOrCreateTextTexture(sl[0], sl[1], sl[2], sl[3], sl[4]); });
                var slotFn = R._lmTextAtlasSlot;
                R._lmTextAtlasSlot = function () { return null; };
                var lo = labels[0], ownE = R.getOrCreateTextTexture(lo[0], '700 35px Ubuntu', lo[2], lo[3], lo[4]);
                R._lmTextAtlasSlot = slotFn;
                R._lmTextFlush();
                R._lmTextBatchOn = false;
                for (i = 0; i < labels.length; i++) if (staged[i] && staged[i]!.slot) inAtlas(staged[i]!, labels[i]);
                res.stagedOwn = !!(ownE && ownE.tex && !ownE.slot);
                if (res.stagedOwn && ownE) {
                    var gotOwn = read(function () { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ownE!.tex, 0); }, ownE.w, ownE.h);
                    compare(gotOwn, ownE.w, 0, 0, ownTexels([lo[0], '700 35px Ubuntu', lo[2], lo[3], lo[4]], ownE.w, ownE.h), ownE.w, ownE.h);
                } else res.differing++;
            }
            /* the atlas full (no more pages): a new label keeps its own texture; once slots are
             * freed it is copied into the atlas (_lmTextAdopt) and must hold the same texels */
            if (typeof R._lmTextAdopt === 'function') {
                var at = R._lmTextAtlas!, fillers: string[] = [], late: { e: TextEntry; text: string } | null = null;
                var lf: [string, string, string, string, number] = ['L000000', '700 150px Ubuntu', '#ff8040', '#000000', 6];
                at.alloc.maxPages = at.alloc.pages.length;
                for (var k = 0; k < 400 && !late; k++) {
                    var fe = R.getOrCreateTextTexture('L' + (100000 + k), lf[1], lf[2], lf[3], lf[4]);
                    if (fe && fe.tex) late = { e: fe, text: 'L' + (100000 + k) };
                    else if (fe) fillers.push('L' + (100000 + k) + '|' + lf[1] + '|' + lf[2] + '|' + lf[3] + '|' + lf[4]);
                }
                res.adoptFallback = !!late;
                if (late) {
                    /* the first labels of that size give their slots back */
                    for (var q = 0; q < 6 && q < fillers.length; q++) {
                        var old = R.glTextCache.get(fillers[q])!;
                        R._lmTextRelease(old);
                        R._lmTextBytes -= old.bytes;
                        R.glTextCache.delete(fillers[q]);
                    }
                    var e2 = R.getOrCreateTextTexture(late.text, lf[1], lf[2], lf[3], lf[4]);
                    res.adopted = e2 === late.e && !!e2.slot && !e2.tex;
                    if (res.adopted && e2) {
                        var sl2 = e2.slot!;
                        var got2 = read(function () { var al = atlasLayer(at, sl2.page); gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, al[0], 0, al[1]); }, 2048, 1024);
                        R._lmRasterText(late.text, lf[1], lf[2], lf[3], lf[4]);
                        gl.bindTexture(gl.TEXTURE_2D, own);
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, R._textCanvas);
                        gl.bindTexture(gl.TEXTURE_2D, null);
                        var want2 = read(function () { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, own, 0); }, e2.w, e2.h);
                        res.adoptDiffering = 0;
                        for (var y2 = 0; y2 < e2.h; y2++) for (var x2 = 0; x2 < e2.w * 4; x2++) {
                            if (got2[((sl2.y + y2) * 2048 + sl2.x) * 4 + x2] !== want2[y2 * e2.w * 4 + x2]) res.adoptDiffering++;
                        }
                    }
                }
            }
        } finally { gl.texSubImage3D = t3; }
        res.canvasReads = canvasReads;
        res.glError = gl.getError();
        gl.deleteFramebuffer(fb); gl.deleteTexture(own);
        gpuEnd(o);
        return res;
    }
    /* A dense world's labels (the bench's 1500 big cells: about a thousand mass texts at the
     * fixed 100 px raster and hundreds of nicks in many sizes, 17 pages of texels) need more than the 16 pages the
     * atlas was held to: every label must still get a slot (no texture and draw call of its own),
     * within the page limit of the memory budget. capPages: the old limit, for comparison. PixiJS. */
    async function atlasCapacity(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, capPages: number) {
        var o = await pxSetup(src, defaults, { scale: 0.35, jelly: true }, []), R = o.R, gl = gpuGl(o);
        var res = { labels: 0, own: 0, pages: 0, layers: 0, maxPages: 0, texels: 0, glError: 0 };
        if (typeof R._lmTextAtlasGet !== 'function') { gpuEnd(o); return null; }
        R._lmTextFrame = 5;
        var a = R._lmTextAtlasGet();
        if (capPages) a.alloc.maxPages = Math.min(a.alloc.maxPages, capPages);
        var sizes = [16, 18, 20, 23, 26, 29, 33, 37, 41, 47, 53, 59, 67, 75, 84];
        for (var i = 0; i < 450; i++) {
            var e = R.getOrCreateTextTexture('Player ' + i, '700 ' + sizes[i % sizes.length] + 'px Ubuntu', '#ffffff', '#000000', Math.round(sizes[i % sizes.length] * 0.1));
            res.labels++;
            if (!e || !e.slot) res.own++;
            if (e) res.texels += e.w * e.h;
        }
        /* mass texts until the labels hold 17 pages of texels: more than 16 pages can take */
        for (var m = 0; m < 3000 && res.texels < 17 * a.w * a.h; m++) {
            var me = R._lmMassTexture({ id: m }, String(1000 + (m * 7) % 9000), '700 100px Ubuntu', '#ffffff', '#000000', 10);
            res.labels++;
            if (!me || !me.slot) res.own++;
            if (me) res.texels += me.w * me.h;
        }
        res.pages = R._lmTextAtlas!.alloc.pages.length;
        res.layers = R._lmTextAtlas!.layers;
        res.maxPages = R._lmTextAtlas!.alloc.maxPages;
        res.glError = gl.getError();
        gpuEnd(o);
        return res;
    }
    /* one virus in the middle of the screen with the theme's virus colours of cfg.settings: the
     * colour of its body (the working copy's PixiJS scene) */
    async function virusPixel(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
        var pts: number[] = [], n = 64, r = 120;
        for (var i = 0; i < n; i++) pts.push(Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r);
        var o = await pxSetup(src, defaults, cfg, [{ id: 1, x: 0, y: 0, size: r, isVirus: true, maxPointRad: r, pts: pts }]);
        frame(o);
        var ok = frame(o), gl = gpuGl(o), px = new Uint8Array(4);
        /* inside the body, away from the mass label in the middle */
        gl.readPixels(W / 2 + 60, H / 2 + 40, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        var err = gl.getError();
        gpuEnd(o);
        return { ok: ok, px: Array.prototype.slice.call(px) as number[], glError: err };
    }
    /* One cell's body colour on PixiJS: cfg.cell is laid over a plain cell (spectator, own,
     * virus, nick), cfg.mode is the game mode. The middle of the body, labels off. */
    async function cellPixel(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
        var pts: number[] = [], n = 64, r = 120;
        for (var i = 0; i < n; i++) pts.push(Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r);
        var o = await pxSetup(src, defaults, cfg, [{ id: 1, x: 0, y: 0, size: r, isVirus: false, maxPointRad: r, pts: pts, color: '#ff3b3b', nick: '' }]);
        var c = o.env.LM.cells[0];
        Object.assign(c, cfg.cell || {});
        if (c.isPlayerCellMulti) o.env.LM.playerCellsMulti.push(c);
        if (cfg.mode) o.env.LM.gameMode = o.env.application.gameMode = cfg.mode;
        if (cfg.mates) o.env.window._lmTeammateNickSet = new Set(cfg.mates);
        frame(o);
        var ok = frame(o), gl = gpuGl(o), px = new Uint8Array(4);
        gl.readPixels(W / 2 + 40, H / 2 + 30, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        var err = gl.getError();
        gpuEnd(o);
        return { ok: ok, px: Array.prototype.slice.call(px) as number[], glError: err, color: c.color };
    }
    /* The Dying Light virus picture: one virus (cfg.jelly: on its spiky jelly perimeter) drawn by
     * the PixiJS scene with the picture in a skin layer (found by the real _lmDlVirusLayer
     * through lmDlSync; pixiDlVirus), and on a 2D canvas the way Cell.draw does it (the body path filled in
     * the virus colour at the body alpha, then the real lmDlVirusDraw). The inside of the body,
     * away from the stroke, is compared (premultiplied, as the GL canvas holds it). The factory
     * must expose R.__dl = { sync: lmDlSync, draw: lmDlVirusDraw }. cfg.off: Dying Light off. */
    var DL_R = 120, DL_VT = 'https://dl.test/virus.webp';
    function dlScene(): SceneCell[] {
        var pts: number[] = [];
        /* alternating points a little further out, like movePoints for a virus */
        for (var i = 0; i < 96; i++) {
            var pr = DL_R + (i & 1 ? 0 : 5), an = i / 96 * 2 * Math.PI;
            pts.push(Math.cos(an) * pr, Math.sin(an) * pr);
        }
        return [{ id: 1, x: 0, y: 0, size: DL_R, isVirus: true, maxPointRad: DL_R + 5, pts: pts }];
    }
    /* the picture as cacheSkin leaves it (512 px cut to a circle; big colour fields, a hole and a
     * half-transparent band), in the skin cache and Dying Light of env */
    function dlPicture(env: GlEnv, cfg: GlCfg): GlCanvas {
        var tex = document.createElement('canvas');
        tex.width = tex.height = 512;
        var t = tex.getContext('2d');
        t.beginPath(); t.arc(256, 256, 256, 0, 2 * Math.PI); t.clip();
        var cols = ['#e03030', '#30c040', '#3060f0', '#f0d030'];
        for (var q = 0; q < 4; q++) { t.fillStyle = cols[q]; t.fillRect((q & 1) * 256, (q >> 1) * 256, 256, 256); }
        t.clearRect(200, 200, 112, 112);
        t.globalCompositeOperation = 'destination-out';
        t.fillStyle = 'rgba(0,0,0,0.5)';
        t.fillRect(0, 380, 512, 60);
        tex._lmCircle = true;
        var app = env.application;
        app.customSkinsCache[DL_VT] = tex;
        app._lmSkinCacheKey = function (u: string) { return u; };
        app.getCachedSkin = function (c: Record<string, unknown>, k: string) { return k ? c[k] || null : null; };
        env.window.application = app;
        env.window.LMDyingLight = { isEnabled: function () { return !cfg.off; }, virusTexture: function () { return DL_VT; } };
        return tex;
    }
    /* Cell.draw's picture of the virus on a 2D canvas (fade: the alpha of a removed cell's fade) and
     * the inside of the body of px (GL row order, premultiplied) against it */
    function dlCompare(R: GlRenderer, env: GlEnv, cfg: GlCfg, px: Uint8Array, fade: number) {
        var r = DL_R, c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), sc = cfg.scale, cell = (env.LM.cells[0] || env.LM.removedCells[0]), ds = env.defaultSettings, dm = env.defaultmapsettings;
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        x.beginPath();
        if (cfg.jelly && cell.points) {
            x.moveTo(cell.points[0].x, cell.points[0].y);
            for (var k = 1; k < cell.points.length; k++) x.lineTo(cell.points[k].x, cell.points[k].y);
        } else x.arc(cell.x, cell.y, r, 0, 2 * Math.PI, false);
        x.closePath();
        x.globalAlpha = fade * (dm['transparentViruses'] && (ds['virusAlpha'] as number) < 0.99 ? (ds['virusAlpha'] as number) : 1);
        x.fillStyle = ds['virusColor'];
        x.fill();
        R.__dl!.draw(x, cell, r, !!cfg.jelly);
        var ref = x.getImageData(0, 0, W, H).data;
        /* the plain body colour (premultiplied), to tell that the picture is there */
        var b = document.createElement('canvas').getContext('2d');
        b.fillStyle = ds['virusColor']; b.fillRect(0, 0, 1, 1);
        var bc = b.getImageData(0, 0, 1, 1).data, ba = Math.round(x.globalAlpha * 255);
        var res: { n: number; over8: number; max: number; sum: number; pictured: number; glPictured: number; mean: number; pngRef?: string } =
            { n: 0, over8: 0, max: 0, sum: 0, pictured: 0, glPictured: 0, mean: 0 };
        var cx = W / 2 - R.camX * sc, cy = H / 2 - R.camY * sc, lim = (r - 20) * sc;
        for (var yy = Math.floor(cy - lim); yy <= cy + lim; yy++) {
            for (var xx = Math.floor(cx - lim); xx <= cx + lim; xx++) {
                var dx = xx + 0.5 - cx, dy = yy + 0.5 - cy;
                if (dx * dx + dy * dy > lim * lim) continue;
                var ci = (yy * W + xx) * 4, gi = ((H - 1 - yy) * W + xx) * 4, a = ref[ci + 3], d = Math.abs(a - px[gi + 3]), pd = 0, gd = 0;
                for (var ch = 0; ch < 3; ch++) {
                    var pre = ref[ci + ch] * a / 255;
                    d = Math.max(d, Math.abs(pre - px[gi + ch]));
                    pd = Math.max(pd, Math.abs(pre - bc[ch] * ba / 255));
                    gd = Math.max(gd, Math.abs(px[gi + ch] - bc[ch] * ba / 255));
                }
                res.n++; res.sum += d;
                if (d > res.max) res.max = d;
                if (d > 8) res.over8++;
                if (pd > 24) res.pictured++;
                if (gd > 24) res.glPictured++;
            }
        }
        res.mean = res.sum / Math.max(1, res.n);
        if (cfg.dump) res.pngRef = c.toDataURL('image/png');
        return res;
    }
    /* V1-9 (--dlvirus --pixi): the same picture drawn by the working copy's PixiJS scene, a live virus
     * (drawPixiCellScene, the picture in a layer of its skin array) and a removed one fading out
     * (cfg.removed: on _lmPixiRemovedCtx, as Cell.draw draws a removed virus there, O3), against Canvas2D */
    async function pixiDlVirus(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
        var keep = window.__glbSkinned;
        window.__glbSkinned = {};
        var env = makeEnv(defaults, cfg);
        window.__glbSkinned = keep;
        env.window.PIXI = window.PIXI;
        var R = ((0, eval)('(' + src + ')') as (e: GlEnv) => GlRenderer)(env);
        var host = document.createElement('div');
        document.body.appendChild(host);
        var mainCanvas = document.createElement('canvas');
        mainCanvas.width = W; mainCanvas.height = H;
        host.appendChild(mainCanvas);
        R.canvas = mainCanvas;
        R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
        R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
        R._skinHalf = false; R.cellsColored = {};
        try {
            if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) return { why: 'no _lmPixiSetCanvas' };
            await R._lmPixiStart();
            var P = R._lmPixi;
            if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
            if (!R.glSkinArray) return { why: 'no PixiJS skin array' };
            var tex = dlPicture(env, cfg), sg = R._lmSkinGl();
            sg.bindTexture(sg.TEXTURE_2D_ARRAY, R.glSkinArray);
            sg.texSubImage3D(sg.TEXTURE_2D_ARRAY, 0, 0, 0, 4, 512, 512, 1, sg.RGBA, sg.UNSIGNED_BYTE, tex);
            sg.bindTexture(sg.TEXTURE_2D_ARRAY, null);
            /* its mip levels, as the renderer's own skin writes make them */
            if (R._lmSkinMips) R._lmSkinMips(4);
            P.renderer.resetState();
            R.glSkinMap[DL_VT] = 4;
            R.__dl!.sync();
            makeCells(env, dlScene());
            var fade = 1;
            if (cfg.removed) {
                fade = 0.6;
                var rc = env.LM.cells[0];
                rc.removed = true; rc.targetSize = rc.startSize = rc.size;
                /* a real Cell's virus outline methods (the removed painter admits spikes with them) */
                if (!window.__glbVirusFns) return { why: 'the virus outline methods could not be cut out of the source' };
                ((0, eval)('(' + window.__glbVirusFns + ')') as (e: GlEnv) => (cell: Record<string, unknown>) => unknown)(env)(Object.assign(rc, { pi2: 2 * Math.PI }) as unknown as Record<string, unknown>);
                env.LM.removedCells = [rc]; env.LM.cells = [];
            }
            var ok = false, why = '', presentOk = true;
            for (var k = 0; k < 2; k++) {
                R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                R._lmPixiFrameStart();
                if (!cfg.removed) ok = R.drawPixiCellScene(env.LM.cells);
                else {
                    var c = env.LM.removedCells[0], t = R._lmPixiRemovedCtx(env.LM.removedCells);
                    if (!t) { why = 'the removed Dying Light virus rejected by _lmPixiRemovedCtx (O3)'; ok = false; }
                    else {
                        t.save();
                        t.globalAlpha = fade * (env.defaultmapsettings['transparentViruses'] && (env.defaultSettings['virusAlpha'] as number) < 0.99 ? (env.defaultSettings['virusAlpha'] as number) : 1);
                        t.beginPath();
                        if (cfg.jelly && c.points) { t.moveTo(c.points[0].x, c.points[0].y); for (var q = 1; q < c.points.length; q++) t.lineTo(c.points[q].x, c.points[q].y); }
                        else t.arc(c.x, c.y, DL_R, 0, 2 * Math.PI, false);
                        t.closePath();
                        t.fillStyle = env.defaultSettings['virusColor'] as string;
                        ok = !!t._lmRemovedVirusFill!(c);
                        R.__dl!.draw(t, c, DL_R, !!cfg.jelly);
                        t.restore();
                        t._lmRemovedDone!();
                        if (!ok) why = 'the removed virus fill vetoed on PixiJS';
                    }
                    R._lmPixiFxClose();
                    if (P.rawGl) { P.renderer.resetState(); P.rawGl = false; }
                }
                if (!presentFrame(R, P)) presentOk = false;
            }
            var g2 = P.renderer.gl, px = new Uint8Array(W * H * 4);
            g2.readPixels(0, 0, W, H, g2.RGBA, g2.UNSIGNED_BYTE, px);
            var res: ReturnType<typeof dlCompare> & { ok?: boolean; why?: string; pixiGlError?: number; ink?: number; miss?: number; pngGl?: string; presentOk?: boolean } = dlCompare(R, env, cfg, px, fade);
            res.ok = ok; res.presentOk = presentOk; res.pixiGlError = g2.getError(); res.ink = P.ink || 0; res.miss = P.fxMiss || 0;
            if (why) res.why = why;
            if (cfg.dump) res.pngGl = png(px);
            try { P.renderer.destroy(); } catch (_e) { }
            return res;
        } finally { host.remove(); }
    }
    /* Skin layer uploads: the same skins go through uploadSkinTexture of the reference (its WebGL
     * renderer, a frozen git revision) and of the working copy (the skin arrays of its PixiJS
     * renderer, _lmSkinGl) (decoded off the main thread, cut to the circle, put into a layer from a
     * requestAnimationFrame job; the canvas path for nodes without an image behind them) and
     * every layer must hold the same texels in both. Skins: opaque, with soft transparency, an
     * odd-sized one (resized), a 2-frame sheet (_lmVariant.crop), one decoded from its Blob, a 256 px
     * cacheSkin canvas (graphics medium), an image without a canvas (no circle cut) and a canvas
     * without an image behind it. Also counts texSubImage3D / texImage2D calls that read a canvas
     * the browser keeps in CPU memory (that upload waits for the GPU: 20-70 ms per skin). */
    async function skinUploads(oldSrc: string, newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }) {
        function paint(w: number, h: number, kind: number): GlCanvas {
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            var x = c.getContext('2d');
            for (var i = 0; i < 12; i++) {
                x.fillStyle = 'hsl(' + (i * 37 + kind * 50) + ',80%,' + (35 + (i % 3) * 15) + '%)';
                x.fillRect((i % 4) * w / 4, ((i / 4) | 0) * h / 3, w / 4 + 1, h / 3 + 1);
            }
            x.strokeStyle = '#fff'; x.lineWidth = 7;
            x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke();
            x.font = '700 ' + Math.round(h / 4) + 'px Arial'; x.fillStyle = '#000'; x.fillText('LM' + kind, w / 5, h / 2);
            if (kind === 1 || kind === 4) {
                /* soft transparency: an alpha ramp and a hole */
                x.globalCompositeOperation = 'destination-out';
                var g = x.createLinearGradient(0, 0, w, 0);
                g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.9)');
                x.fillStyle = g; x.fillRect(0, 0, w, h);
                x.fillStyle = 'rgba(0,0,0,0.5)'; x.beginPath(); x.arc(w / 2, h / 2, h / 6, 0, 7); x.fill();
            }
            return c;
        }
        function load(c: GlCanvas): Promise<{ img: GlImg; blob: Blob }> {
            return new Promise<Blob>(function (done) { c.toBlob(done, 'image/png'); }).then(function (blob) {
                var im = new Image();
                im.src = URL.createObjectURL(blob);
                return im.decode().then(function () { return { img: im, blob: blob }; });
            });
        }
        function cutCanvas(im: GlImg, depth: number, rect?: number[]): GlCanvas {
            var c = document.createElement('canvas');
            c.width = c.height = depth;
            var x = c.getContext('2d');
            x.beginPath(); x.arc(depth / 2, depth / 2, depth / 2, 0, 2 * Math.PI, false); x.clip();
            if (rect) x.drawImage(im, rect[0], rect[1], rect[2], rect[3], 0, 0, depth, depth);
            else x.drawImage(im, 0, 0, depth, depth);
            c._lmCircle = true; c._lmSrc = im;
            if (rect) c._lmSrcRect = rect;
            c._lmVariant = { purpose: rect && rect[0] > 0 ? 'cell-second' : 'cell-first', src: im, crop: rect || null, depth: depth, rev: depth, sheet: !!rect };
            return c;
        }
        var specs: Array<[number, number, number, string]> = [[512, 512, 0, 'canvas'], [512, 512, 1, 'canvas'], [300, 220, 2, 'canvas'], [1024, 512, 3, 'sheet'], [512, 512, 4, 'blob'],
            [512, 512, 5, 'canvas256'], [400, 400, 6, 'image'], [512, 512, 7, 'plain']];
        var imgs: Array<{ img: GlImg; blob: Blob }> = [];
        for (var s = 0; s < specs.length; s++) imgs.push(await load(paint(specs[s][0], specs[s][1], specs[s][2])));
        function nodes(): Array<GlCanvas | GlImg | Promise<GlCanvas>> {
            return specs.map(function (sp, i) {
                var im = imgs[i].img;
                if (sp[3] === 'image') return im;
                if (sp[3] === 'plain') { var p = cutCanvas(im, 512); delete p._lmVariant; p._lmSrc = null; p._lmCircle = true; return p; }
                if (sp[3] === 'sheet') return cutCanvas(im, 512, [0, 0, sp[0] / 2, sp[1]]);
                if (sp[3] === 'blob') { var b = new Image(); b.src = im.src; b._lmBlob = imgs[i].blob; return b.decode().then(function () { return cutCanvas(b, 512); }); }
                return cutCanvas(im, sp[3] === 'canvas256' ? 256 : 512);
            });
        }
        async function run(src: string, pixi: boolean) {
            var o = pixi ? await pxSetup(src, defaults, { scale: 0.35, jelly: true }, []) : setup(src, defaults, { scale: 0.35, jelly: true }, []), R = o.R, gl = pixi ? R._lmSkinGl() : R.gl!;
            var st: { cpuReads: number; canvasReads3D: number; layers: number[]; glError: number; texels: Uint8Array[] } =
                { cpuReads: 0, canvasReads3D: 0, layers: [], glError: 0, texels: [] };
            var t3 = gl.texSubImage3D, t2 = gl.texImage2D;
            /* a canvas made with willReadFrequently (or one Chrome moved to the CPU) */
            var cpu = function (c: GlCanvas | undefined): boolean { try { return !!(c && typeof (c as { getContext?: unknown }).getContext === 'function' && c._lmCtx && c._lmCtx.getContextAttributes && c._lmCtx.getContextAttributes()!.willReadFrequently); } catch (_e) { return false; } };
            gl.texSubImage3D = function () { var c = arguments[arguments.length - 1] as GlCanvas | undefined; if (c && typeof (c as { getContext?: unknown }).getContext === 'function') st.canvasReads3D++; if (cpu(c)) st.cpuReads++; return t3.apply(gl, arguments as unknown as unknown[]); };
            gl.texImage2D = function () { var c = arguments[arguments.length - 1] as GlCanvas | undefined; if (cpu(c)) st.cpuReads++; return t2.apply(gl, arguments as unknown as unknown[]); };
            var ns = await Promise.all(nodes()), layers: number[] = [];
            for (var i = 0; i < ns.length; i++) {
                var url = 'https://skins.test/up' + i + '.png';
                R._glSkinFrame = (R._glSkinFrame || 0) + 3;
                R.uploadSkinTexture(url, ns[i]);
                for (var f = 0; f < 200 && !(R.glSkinMap[url]! >= 0) && R.glSkinMap[url] !== -1; f++) await new Promise<number>(function (d) { requestAnimationFrame(d); });
                layers.push(R.glSkinMap[url] ?? -1);
            }
            gl.texSubImage3D = t3; gl.texImage2D = t2;
            var fb = gl.createFramebuffer(), texels: Uint8Array[] = [];
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
            for (var l = 0; l < layers.length; l++) {
                var b = new Uint8Array(512 * 512 * 4);
                if (layers[l] >= 0) {
                    gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, R.glSkinArray, 0, layers[l]);
                    gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, b);
                }
                texels.push(b);
            }
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            gl.deleteFramebuffer(fb);
            st.layers = layers;
            st.glError = gl.getError();
            st.texels = texels;
            gpuEnd(o);
            return st;
        }
        var a = await run(oldSrc, false), b = await run(newSrc, true);
        var res = { skins: specs.length, uploadedOld: 0, uploadedNew: 0, differing: 0, max: 0, partial: 0, perSkin: [] as string[], cpuReadsOld: a.cpuReads, cpuReadsNew: b.cpuReads,
            canvasReads3DNew: b.canvasReads3D, glError: b.glError, sweep: null as Awaited<ReturnType<typeof gpuPutSweep>> | null };
        for (var k = 0; k < specs.length; k++) {
            if (a.layers[k] >= 0) res.uploadedOld++;
            if (b.layers[k] >= 0) res.uploadedNew++;
            var ta = a.texels[k], tb = b.texels[k], dn = 0, partial = 0;
            for (var q = 0; q < ta.length; q++) {
                var d = Math.abs(ta[q] - tb[q]);
                if (d) { dn++; if (d > res.max) res.max = d; }
                if ((q & 3) === 3 && ta[q] > 0 && ta[q] < 255) partial++;
            }
            res.differing += dn;
            res.partial += partial;
            res.perSkin.push(specs[k][3] + specs[k][2] + ':' + dn);
        }
        res.sweep = await gpuPutSweep(newSrc, defaults);
        return res;
    }
    /* Every premultiplied colour value at every alpha (a CPU canvas filled with putImageData)
     * through _lmSkinGpuPut must give the texels texSubImage3D from that canvas gives (the
     * browser's CPU conversion), and the GL state the frame relies on must be as before. On the
     * skin context of the working copy's PixiJS renderer (_lmSkinGl); the program the frame has
     * bound: none (PixiJS binds its own before it draws). */
    async function gpuPutSweep(src: string, defaults0: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }) {
        var o = await pxSetup(src, defaults0, { scale: 0.35, jelly: true }, []), R = o.R, gl = R._lmSkinGl(), prog = R.glCellProgram || null;
        var res: {
            available: boolean; differing: number; max: number; state: string[]; stateKept?: boolean; glError?: number;
            incomplete?: { result: boolean | string; stateKept: boolean; glError: number; realAgain?: boolean };
        } = { available: typeof R._lmSkinGpuPut === 'function' && !!R._lmSkinPut, differing: 0, max: 0, state: [] };
        if (!res.available) { gpuEnd(o); return res; }
        var cv = document.createElement('canvas');
        cv.width = cv.height = 512;
        var cx = cv.getContext('2d', { willReadFrequently: true }), id = cx.createImageData(512, 512);
        for (var y = 0; y < 512; y++) for (var x = 0; x < 512; x++) {
            /* quadrants: colour value x & 255 at alpha y & 255, with different channel orders */
            var u = x & 255, al = y & 255, q = (x >> 8) + 2 * (y >> 8), i = (y * 512 + x) * 4;
            id.data[i] = q & 1 ? 255 - u : u; id.data[i + 1] = q & 2 ? u : 255 - u; id.data[i + 2] = (u * 7 + q * 50) & 255; id.data[i + 3] = al;
        }
        cx.putImageData(id, 0, 0);
        /* the frame's state before the upload job */
        var vao = gl.createVertexArray();
        gl.useProgram(prog);
        gl.bindVertexArray(vao);
        gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
        gl.viewport(0, 0, W, H);
        gl.activeTexture(gl.TEXTURE0);
        var snap = function (): string {
            return [gl.getParameter(gl.CURRENT_PROGRAM) === prog, gl.getParameter(gl.VERTEX_ARRAY_BINDING) === vao, gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) === null,
                Array.from(gl.getParameter(gl.VIEWPORT) as Iterable<number>).join(), gl.isEnabled(gl.BLEND), gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.DITHER), gl.getParameter(gl.ACTIVE_TEXTURE),
                gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL)].join('|');
        };
        var before = snap();
        R._lmSkinGpuPut!(cv, 5, true);
        var after = snap();
        res.stateKept = before === after;
        res.state = [before, after];
        gl.bindVertexArray(null);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.glSkinArray);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 6, 512, 512, 1, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        var fb = gl.createFramebuffer(), got = new Uint8Array(512 * 512 * 4), want = new Uint8Array(512 * 512 * 4);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, R.glSkinArray, 0, 5);
        gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, got);
        gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, R.glSkinArray, 0, 6);
        gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, want);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        for (var k = 0; k < got.length; k++) {
            var d = Math.abs(got[k] - want[k]);
            if (d) { res.differing++; if (d > res.max) res.max = d; }
        }
        res.glError = gl.getError();
        /* a texture array that cannot be drawn into (no storage: incomplete attachment): false,
         * so the caller uploads from the canvas, and the frame's state as before */
        var realArr = R.glSkinArray, bad = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, bad);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        gl.useProgram(prog);
        gl.bindVertexArray(vao);
        gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
        gl.viewport(0, 0, W, H);
        gl.activeTexture(gl.TEXTURE0);
        var before2 = snap();
        R.glSkinArray = bad;
        var put2: boolean | string;
        try { put2 = R._lmSkinGpuPut!(cv, 0, true); } catch (e) { put2 = 'threw ' + e; }
        R.glSkinArray = realArr;
        res.incomplete = { result: put2, stateKept: snap() === before2, glError: gl.getError() };
        /* the real array again: drawn on the GPU (asked once per array) */
        var put3 = R._lmSkinGpuPut!(cv, 5, true);
        res.incomplete.realAgain = put3;
        gl.bindVertexArray(null);
        gpuEnd(o);
        return res;
    }
    /* The teammate indicator and chat bubble of a cell drawn by the label pass of the working copy's
     * PixiJS scene (_lmGlMarks, pxSetup): an earlier small cell under the indicator, a later big cell over part of it,
     * the bubble (alpha 0.5 of textAlpha) over the cell's own body. Compared pixel by pixel with
     * Canvas2D drawing the same images (drawImage, same world transform) over the frame without
     * marks, where no later cell covers them; where the later cell covers them the frame must be
     * the frame without marks. Pixels 3 px around the cover's edge are left out (antialiasing).
     * cfg: scale, dpr, jelly, textAlpha, noAtlas. */
    async function marksGpu(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
        function disc(id: number, x: number, y: number, r: number, nick: string): SceneCell {
            var pts: number[] = [], n = 96;
            for (var i = 0; i < n; i++) pts.push(x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r);
            return { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: pts, color: ['#3388ff', '#33ff66', '#cc33ff'][id % 3], nick: nick };
        }
        var scene = [disc(1, 30, -60, 45, 'under'), disc(2, 60, 80, 80, 'mate'), disc(3, 205, -55, 140, 'big')];
        var o = await pxSetup(src, defaults, { scale: cfg.scale, dpr: cfg.dpr, jelly: cfg.jelly, map: { noNames: true, showMass: false, teammatesInd: true, showChat: true } }, scene);
        var R = o.R, env = o.env, dpr = cfg.dpr || 1;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr;
        /* without the label atlas: the marks get textures of their own */
        if (cfg.noAtlas) R._lmTextAtlasOff = true;
        /* the indicator: opaque stripes, an alpha ramp and a hole (filtering and alpha of its edges) */
        var ind = document.createElement('canvas');
        ind.width = 90; ind.height = 50;
        var ix = ind.getContext('2d');
        for (var k = 0; k < 9; k++) { ix.fillStyle = k & 1 ? '#ffffff' : '#e03030'; ix.fillRect(k * 5, 0, 5, 50); }
        var g = ix.createLinearGradient(45, 0, 90, 0);
        g.addColorStop(0, 'rgba(20,40,220,1)'); g.addColorStop(1, 'rgba(20,40,220,0.1)');
        ix.fillStyle = g; ix.fillRect(45, 0, 45, 50);
        ix.clearRect(60, 15, 12, 12);
        R.indicator = ind;
        env.defaultSettings['indicators'] = 'normal';
        env.window.teammatenicks = ['mate'];
        env.window._lmTeammateNickSet = new Set(['mate']);
        /* the bubble raster and the cell side of drawChat (lmChatBubble draws it at 0.5 alpha) */
        var bub = document.createElement('canvas');
        bub.width = 120; bub.height = 36;
        var bx = bub.getContext('2d');
        bx.fillStyle = 'rgba(255,255,255,0.9)'; bx.fillRect(0, 0, 120, 36);
        bx.fillStyle = '#202020'; bx.fillRect(10, 10, 100, 6); bx.fillRect(10, 22, 70, 6);
        var mate = env.LM.cells[1], BR = [0, 110, 120, 36];
        var ce = { message: 'hi', time: 1 };
        mate.lmChatLine = function () { return ce; };
        mate.setDrawing = mate.setDrawingScale = function () { };
        mate.lmChatBubble = function (ctx: GlCanvas2D) { var a = ctx.globalAlpha; ctx.globalAlpha = a * 0.5; ctx.drawImage(bub, BR[0], BR[1], BR[2], BR[3]); ctx.globalAlpha = a; };
        /* the seconds merge timer (cfg.merge, _lmGlMerge): a text raster with stripes and an alpha
         * ramp over the earlier cell and the mate's own body, partly under the later big cell;
         * the cell side of drawMerge (its place comes from the Canvas2D nick layout) */
        var mg: GlCanvas | null = null, MB = [20, -30, 100, 50];
        if (cfg.merge) {
            mg = document.createElement('canvas');
            mg.width = 100; mg.height = 50;
            var mx = mg.getContext('2d');
            for (var q = 0; q < 10; q++) { mx.fillStyle = q & 1 ? '#000000' : '#ffffff'; mx.fillRect(q * 10, 0, 10, 50); }
            var mgr = mx.createLinearGradient(0, 0, 0, 50);
            mgr.addColorStop(0, 'rgba(255,200,0,1)'); mgr.addColorStop(1, 'rgba(255,200,0,0.15)');
            mx.fillStyle = mgr; mx.fillRect(0, 25, 100, 25);
            mate.lmLabels = function () { return 1; };
            mate.setNick = function () { return false; };
            mate.setMass = function () { return true; };
            mate.drawMerge = function (ctx: GlCanvas2D) { ctx.drawImage(mg, MB[0], MB[1], MB[2], MB[3]); };
        }
        if (cfg.textAlpha != null) env.defaultSettings['textAlpha'] = cfg.textAlpha;
        function shot(marks: boolean) {
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            mate._lmMkOk = marks ? R._glSkinFrame : 0;
            mate._lmMgOk = marks && mg ? R._glSkinFrame : 0;
            frame(o);
            var ok = frame(o);
            return { ok: ok, px: gpuPixels(o), marked: R._lmGlMarked(mate) && (!mg || R._lmGlMerged(mate)) };
        }
        var before = shot(false);
        var after = shot(true);
        /* Canvas2D: the marks drawn over the frame without them (rows flipped from readPixels) */
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), im = x.createImageData(W, H), a0 = before.px;
        for (var y = 0; y < H; y++) for (var i = 0; i < W; i++) {
            var s = ((H - 1 - y) * W + i) * 4, d = (y * W + i) * 4, al = a0[s + 3];
            im.data[d] = al ? Math.min(255, Math.round(a0[s] * 255 / al)) : 0;
            im.data[d + 1] = al ? Math.min(255, Math.round(a0[s + 1] * 255 / al)) : 0;
            im.data[d + 2] = al ? Math.min(255, Math.round(a0[s + 2] * 255 / al)) : 0;
            im.data[d + 3] = al;
        }
        x.putImageData(im, 0, 0);
        var sc = cfg.scale * dpr;
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        var ta = env.defaultSettings['textAlpha'] != null ? (env.defaultSettings['textAlpha'] as number) : 1;
        x.drawImage(ind, mate.x - 45, mate.y - mate.size - 90);
        /* the timer after the (hidden) labels, with the label alpha, before the bubble */
        x.globalAlpha = ta;
        if (mg) x.drawImage(mg, MB[0], MB[1], MB[2], MB[3]);
        x.globalAlpha = ta * 0.5;
        x.drawImage(bub, BR[0], BR[1], BR[2], BR[3]);
        x.setTransform(1, 0, 0, 1, 0, 0);
        var ref = x.getImageData(0, 0, W, H).data;
        /* screen boxes of the marks and the cover */
        var big = env.LM.cells[2];
        var bcx = W / 2 + (big.x - R.camX) * sc, bcy = H / 2 + (big.y - R.camY) * sc, br = big.size * sc;
        function box(wx: number, wy: number, ww: number, wh: number): [number, number, number, number] {
            return [W / 2 + (wx - R.camX) * sc, H / 2 + (wy - R.camY) * sc, W / 2 + (wx + ww - R.camX) * sc, H / 2 + (wy + wh - R.camY) * sc];
        }
        var boxes = [box(mate.x - 45, mate.y - mate.size - 90, 90, 50), box(BR[0], BR[1], BR[2], BR[3])];
        if (mg) boxes.push(box(MB[0], MB[1], MB[2], MB[3]));
        var res = { ok: before.ok && after.ok, marked: after.marked, shown: 0, covered: 0, coveredDiff: 0, shownMax: 0, shownSum: 0, over4: 0, outside: 0, glError: 0, shownMean: 0 };
        var p1 = after.px;
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var inBox = false;
            for (var b = 0; b < boxes.length; b++) { var bq = boxes[b]; if (xx + 0.5 > bq[0] && xx + 0.5 < bq[2] && yy + 0.5 > bq[1] && yy + 0.5 < bq[3]) inBox = true; }
            var gs = ((H - 1 - yy) * W + xx) * 4, rs = (yy * W + xx) * 4;
            if (!inBox) {
                /* nothing else changes */
                if (p1[gs] !== a0[gs] || p1[gs + 1] !== a0[gs + 1] || p1[gs + 2] !== a0[gs + 2] || p1[gs + 3] !== a0[gs + 3]) res.outside++;
                continue;
            }
            var dd = Math.sqrt((xx + 0.5 - bcx) * (xx + 0.5 - bcx) + (yy + 0.5 - bcy) * (yy + 0.5 - bcy));
            if (Math.abs(dd - br) < 3) continue;
            if (dd < br) {
                res.covered++;
                if (p1[gs] !== a0[gs] || p1[gs + 1] !== a0[gs + 1] || p1[gs + 2] !== a0[gs + 2] || p1[gs + 3] !== a0[gs + 3]) res.coveredDiff++;
                continue;
            }
            res.shown++;
            /* premultiplied, as the GL frame */
            var ra = ref[rs + 3], m = 0;
            for (var ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(p1[gs + ch] - Math.round(ref[rs + ch] * ra / 255)));
            m = Math.max(m, Math.abs(p1[gs + 3] - ra));
            res.shownSum += m;
            if (m > res.shownMax) res.shownMax = m;
            if (m > 4) res.over4++;
        }
        res.shownMean = res.shown ? res.shownSum / res.shown : 0;
        res.glError = gpuGl(o).getError();
        gpuEnd(o);
        return res;
    }
    /* The selected-cell ring of the working copy's PixiJS frame (drawRing on the stand-in context of
     * the layer over the cells, as drawRings draws it there; nothing through the #canvas bridge)
     * against Canvas2D drawRing over the same frame: last, over the selected cell and a later
     * bigger cell that covers part of it. Pixels within 1.5 px of the ring's edges (antialiasing)
     * are compared apart; nothing else may change. */
    async function ringGpu(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
        function disc(id: number, x: number, y: number, r: number): SceneCell {
            var pts: number[] = [], n = 128;
            for (var i = 0; i < n; i++) pts.push(x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r);
            return { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: pts, color: ['#3388ff', '#33ff66'][id % 2], nick: '' };
        }
        var r0 = cfg.size || 120;
        var o = await pxSetup(src, defaults, { scale: cfg.scale, dpr: cfg.dpr, jelly: cfg.jelly, map: { noNames: true, showMass: false } }, [disc(1, -40, 10, r0), disc(2, r0 + 20, 40, r0 * 1.25 + 10)]);
        var R = o.R, env = o.env, dpr = cfg.dpr || 1;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr;
        var sel = env.LM.cells.filter(function (c) { return c.id === 1; })[0];
        frame(o);
        frame(o);
        var a0 = gpuPixels(o);
        env.LM.indexedCells = { 1: sel };
        env.LM.selected = 1;
        /* PixiJS strokes it with drawRings on the stand-in context of the layer over the cells (its
         * painter drawRing), twice: the second frame is read */
        var drawn = false, ring = function (c: GlCanvas2D): void { R.drawRing(c, sel.x, sel.y, sel.size, 0.75, '#ffffff'); drawn = true; };
        frame(o, ring);
        var ok = frame(o, ring);
        var p1 = gpuPixels(o);
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), im = x.createImageData(W, H);
        for (var y = 0; y < H; y++) for (var i = 0; i < W; i++) {
            var s = ((H - 1 - y) * W + i) * 4, d = (y * W + i) * 4, al = a0[s + 3];
            im.data[d] = al ? Math.min(255, Math.round(a0[s] * 255 / al)) : 0;
            im.data[d + 1] = al ? Math.min(255, Math.round(a0[s + 1] * 255 / al)) : 0;
            im.data[d + 2] = al ? Math.min(255, Math.round(a0[s + 2] * 255 / al)) : 0;
            im.data[d + 3] = al;
        }
        x.putImageData(im, 0, 0);
        var sc = cfg.scale * dpr;
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        R.drawRing(x, sel.x, sel.y, sel.size, 0.75, '#ffffff');
        x.setTransform(1, 0, 0, 1, 0, 0);
        var ref = x.getImageData(0, 0, W, H).data;
        var cx = W / 2 + (sel.x - R.camX) * sc, cy = H / 2 + (sel.y - R.camY) * sc, ro = sel.size * sc, ri = Math.max(0, sel.size - 20) * sc;
        var res = { ok: ok, drawn: drawn, band: 0, bandOver2: 0, bandMax: 0, edge: 0, edgeMax: 0, edgeSum: 0, outside: 0, glError: 0, edgeMean: 0, ink: o.P!.ink || 0, miss: o.P!.fxMiss || 0 };
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var dd = Math.sqrt((xx + 0.5 - cx) * (xx + 0.5 - cx) + (yy + 0.5 - cy) * (yy + 0.5 - cy));
            var gs = ((H - 1 - yy) * W + xx) * 4, rs = (yy * W + xx) * 4;
            var ra = ref[rs + 3], m = 0;
            for (var ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(p1[gs + ch] - Math.round(ref[rs + ch] * ra / 255)));
            m = Math.max(m, Math.abs(p1[gs + 3] - ra));
            var edge = Math.abs(dd - ro) < 1.5 || (ri > 0 && Math.abs(dd - ri) < 1.5);
            if (edge) { res.edge++; res.edgeSum += m; if (m > res.edgeMax) res.edgeMax = m; continue; }
            if (dd < ro && dd > ri) { res.band++; if (m > res.bandMax) res.bandMax = m; if (m > 2) res.bandOver2++; continue; }
            /* away from the ring: the frame as before */
            if (p1[gs] !== a0[gs] || p1[gs + 1] !== a0[gs + 1] || p1[gs + 2] !== a0[gs + 2] || p1[gs + 3] !== a0[gs + 3]) res.outside++;
        }
        res.edgeMean = res.edge ? res.edgeSum / res.edge : 0;
        res.glError = gpuGl(o).getError();
        gpuEnd(o);
        return res;
    }
    /* The FB friend badge and a special effect of an own cell drawn by the label pass of the working
     * copy's PixiJS scene (_lmGlMarks 0, pxSetup), then its multibox ring over them (_lmGlRingOne; the ring pass leaves the
     * cell out): an earlier small cell under them, a later big cell over part of the effect.
     * Pixels compared with Canvas2D drawing the same two images (drawImage, same world transform)
     * over the frame without them; where the later cell covers them, and in the ring band (drawn
     * over them as in Canvas2D), the frame must be the frame without them. 3 px around the
     * cover's edge and 2 px around the ring band's edges are left out (antialiasing).
     * cfg: scale, dpr, jelly, skinAlpha (transparent skins). */
    async function fgGpu(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
        function disc(id: number, x: number, y: number, r: number, nick: string, own?: number): SceneCell {
            var pts: number[] = [], n = 96;
            for (var i = 0; i < n; i++) pts.push(x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r);
            return { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: pts, color: ['#3388ff', '#33ff66', '#cc33ff'][id % 3], nick: nick, own: own };
        }
        var scene = [disc(1, 40, -150, 45, 'under'), disc(2, 0, 0, 151, 'mate', 1), disc(3, -200, -230, 150, 'big')];
        var map: Record<string, unknown> = { noNames: true, showMass: false, FBTracking: true };
        if (cfg.skinAlpha) { map['transparentSkins'] = true; map['myTransparentSkin'] = true; }
        var o = await pxSetup(src, defaults, { scale: cfg.scale, dpr: cfg.dpr, jelly: cfg.jelly, map: map, settings: cfg.skinAlpha ? { skinsAlpha: cfg.skinAlpha } : {} }, scene);
        var R = o.R, env = o.env, dpr = cfg.dpr || 1;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr;
        /* the badge: stripes, an alpha ramp and a hole; the effect: a checker with a soft edge */
        var badge = document.createElement('canvas');
        badge.width = 64; badge.height = 64;
        var bx = badge.getContext('2d');
        for (var k = 0; k < 8; k++) { bx.fillStyle = k & 1 ? '#ffffff' : '#2060e0'; bx.fillRect(k * 8, 0, 8, 64); }
        var g = bx.createLinearGradient(0, 32, 0, 64);
        g.addColorStop(0, 'rgba(240,200,20,1)'); g.addColorStop(1, 'rgba(240,200,20,0.15)');
        bx.fillStyle = g; bx.fillRect(0, 32, 64, 32);
        bx.clearRect(24, 8, 14, 14);
        var hat = document.createElement('canvas');
        hat.width = 80; hat.height = 80;
        var hx = hat.getContext('2d');
        for (var a = 0; a < 8; a++) for (var b = 0; b < 8; b++) { hx.fillStyle = (a + b) & 1 ? 'rgba(200,30,30,0.9)' : 'rgba(30,30,30,1)'; hx.fillRect(a * 10, b * 10, 10, 10); }
        hx.clearRect(0, 0, 80, 6);
        var mate = env.LM.cells[1];
        /* the cell's badge and effect as cell.draw has them (lmFbBadge, drawSpecialSkin: a hat at
         * the place the real "Hat" uses) */
        mate.lmFbBadge = function () { return badge; };
        mate.drawSpecialSkin = function (ctx: GlCanvas2D, y: number) { ctx.drawImage(hat, this.x - 1 / 2 * y, this.y - 3 / 2 * y, y, y); };
        window.SpecialEffectPlayers = { mate: 'Hat' };
        function shot(on: boolean) {
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            mate._lmFgOk = on ? R._glSkinFrame : 0;
            frame(o);
            var ok = frame(o);
            return { ok: ok, px: gpuPixels(o), done: R._lmGlFgDone(mate) };
        }
        var before = shot(false);
        var after = shot(true);
        var ring = new Float32Array(9), hasRing = R._lmMbRingPut(mate, ring, 0, R.scale);
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), im = x.createImageData(W, H), a0 = before.px;
        for (var y = 0; y < H; y++) for (var i = 0; i < W; i++) {
            var s = ((H - 1 - y) * W + i) * 4, d = (y * W + i) * 4, al = a0[s + 3];
            im.data[d] = al ? Math.min(255, Math.round(a0[s] * 255 / al)) : 0;
            im.data[d + 1] = al ? Math.min(255, Math.round(a0[s + 1] * 255 / al)) : 0;
            im.data[d + 2] = al ? Math.min(255, Math.round(a0[s + 2] * 255 / al)) : 0;
            im.data[d + 3] = al;
        }
        x.putImageData(im, 0, 0);
        var sc = cfg.scale * dpr, y0 = mate.size;
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        x.globalAlpha = cfg.skinAlpha || 1;
        x.drawImage(badge, mate.x - 1 / 2 * y0, mate.y - y0, y0, y0);
        x.globalAlpha = 1;
        x.drawImage(hat, mate.x - 1 / 2 * y0, mate.y - 3 / 2 * y0, y0, y0);
        x.setTransform(1, 0, 0, 1, 0, 0);
        var ref = x.getImageData(0, 0, W, H).data;
        var big = env.LM.cells[2];
        var bcx = W / 2 + (big.x - R.camX) * sc, bcy = H / 2 + (big.y - R.camY) * sc, br = big.size * sc;
        var mcx = W / 2 + (mate.x - R.camX) * sc, mcy = H / 2 + (mate.y - R.camY) * sc, ro = ring[2] * sc, ri = ring[2] * ring[3] * sc;
        function box(wx: number, wy: number, ww: number, wh: number): [number, number, number, number] {
            return [W / 2 + (wx - R.camX) * sc, H / 2 + (wy - R.camY) * sc, W / 2 + (wx + ww - R.camX) * sc, H / 2 + (wy + wh - R.camY) * sc];
        }
        var boxes = [box(mate.x - y0 / 2, mate.y - y0, y0, y0), box(mate.x - y0 / 2, mate.y - 1.5 * y0, y0, y0)];
        var res = { ok: before.ok && after.ok, done: after.done, ring: hasRing, shown: 0, covered: 0, coveredDiff: 0, ringPx: 0, ringDiff: 0, shownMax: 0, shownSum: 0, over4: 0, outside: 0, glError: 0, shownMean: 0 };
        var p1 = after.px;
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var inBox = false;
            for (var q = 0; q < boxes.length; q++) { var bq = boxes[q]; if (xx + 0.5 > bq[0] && xx + 0.5 < bq[2] && yy + 0.5 > bq[1] && yy + 0.5 < bq[3]) inBox = true; }
            var gs = ((H - 1 - yy) * W + xx) * 4, rs = (yy * W + xx) * 4;
            var same = p1[gs] === a0[gs] && p1[gs + 1] === a0[gs + 1] && p1[gs + 2] === a0[gs + 2] && p1[gs + 3] === a0[gs + 3];
            if (!inBox) {
                if (!same) res.outside++;
                continue;
            }
            var dd = Math.sqrt((xx + 0.5 - bcx) * (xx + 0.5 - bcx) + (yy + 0.5 - bcy) * (yy + 0.5 - bcy));
            if (Math.abs(dd - br) < 3) continue;
            if (dd < br) {
                res.covered++;
                if (!same) res.coveredDiff++;
                continue;
            }
            var dm = Math.sqrt((xx + 0.5 - mcx) * (xx + 0.5 - mcx) + (yy + 0.5 - mcy) * (yy + 0.5 - mcy));
            if (hasRing && dm > ri - 2 && dm < ro + 2) {
                if (dm > ri + 2 && dm < ro - 2) {
                    res.ringPx++;
                    if (!same) res.ringDiff++;
                }
                continue;
            }
            res.shown++;
            var ra = ref[rs + 3], m = 0;
            for (var ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(p1[gs + ch] - Math.round(ref[rs + ch] * ra / 255)));
            m = Math.max(m, Math.abs(p1[gs + 3] - ra));
            res.shownSum += m;
            if (m > res.shownMax) res.shownMax = m;
            if (m > 4) res.over4++;
        }
        res.shownMean = res.shown ? res.shownSum / res.shown : 0;
        res.glError = gpuGl(o).getError();
        gpuEnd(o);
        window.SpecialEffectPlayers = undefined;
        return res;
    }
    /* Cell contours drawn by the working copy's PixiJS scene (pxSetup; u_contour / the ring in the
     * jelly fill stream of the shared cell shaders) against
     * Canvas2D doing what Cell.draw does: per cell in order, the body stroked 20 wide in its colour
     * (at cellsAlpha), then the skin clipped to the body (jelly: with its border stroke). Cells:
     * one without skin seen through the empty inside of a later big one, an opaque skin, a skin
     * with see-through parts. Pixels within 1.5 px of an edge are compared apart, skin texels
     * apart (texture filtering); cfg.labels: the earlier cell's nick must show through.
     * cfg.fill: contours off, the bodies filled (the jelly skin border clipped to the body, as
     * Cell.draw: nothing of it outside). */
    async function contoursGpu(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
        function disc(id: number, x: number, y: number, r: number, color: string, nick: string): SceneCell {
            var pts: number[] = [], n = 128;
            for (var i = 0; i < n; i++) pts.push(x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r);
            return { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: pts, color: color, nick: nick };
        }
        var scene = [disc(1, -260, -40, 70, '#3388ff', 'under'), disc(2, 230, 60, 110, '#ff8800', 'Legend'),
            disc(3, -40, 190, 130, '#cc33ff', 'sk1n'), disc(4, -200, 40, 260, '#33ff66', '')];
        var map = { noNames: !cfg.labels, showMass: false, cellContours: !cfg.fill };
        var settings: Record<string, unknown> = {};
        if (cfg.alpha) { map['noNames'] = !cfg.labels; (map as Record<string, unknown>)['transparentCells'] = true; settings['cellsAlpha'] = cfg.alpha; }
        var o = await pxSetup(src, defaults, { scale: cfg.scale, dpr: cfg.dpr, jelly: cfg.jelly, map: map, settings: settings }, scene);
        var R = o.R, env = o.env, dpr = cfg.dpr || 1;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr;
        frame(o);
        var ok = frame(o);
        var p1 = gpuPixels(o);
        var res = { ok: ok, strict: 0, strictMax: 0, over2: 0, skin: 0, skinSum: 0, skinOver24: 0, edge: 0, edgeSum: 0, edgeMax: 0,
            rim: 0, hollow: '', labelPx: 0, glError: 0, edgeMean: 0, skinMean: 0 };
        var sc = cfg.scale * dpr, cells = env.LM.cells, skins = window.__glbSkinned;
        if (cfg.labels) {
            /* the same frame without the nick: pixels inside the earlier cell must differ */
            env.defaultmapsettings['noNames'] = true;
            frame(o); frame(o);
            var p0 = gpuPixels(o), c1 = cells[0];
            for (var ly = 0; ly < H; ly++) for (var lx = 0; lx < W; lx++) {
                var wx = (lx + 0.5 - W / 2) / sc + R.camX, wy = (ly + 0.5 - H / 2) / sc + R.camY;
                if ((wx - c1.x) * (wx - c1.x) + (wy - c1.y) * (wy - c1.y) > 50 * 50) continue;
                var li = ((H - 1 - ly) * W + lx) * 4;
                if (p0[li] !== p1[li] || p0[li + 1] !== p1[li + 1] || p0[li + 2] !== p1[li + 2]) res.labelPx++;
            }
            res.glError = gpuGl(o).getError();
            gpuEnd(o);
            return res;
        }
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d');
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        /* [cell, radius]: edges; [cell, r0, r1]: left out (the jelly skin border with cellsAlpha,
         * see below) */
        var edges: Array<[GlPageCell, number]> = [], rims: Array<[GlPageCell, number, number]> = [];
        function drawPath(cl: GlPageCell): void {
            x.beginPath();
            if (cfg.jelly && cl.points) {
                x.moveTo(cl.points[0].x, cl.points[0].y);
                for (var k = 1; k < cl.points.length; k++) x.lineTo(cl.points[k].x, cl.points[k].y);
            } else x.arc(cl.x, cl.y, cl.size, 0, 2 * Math.PI, false);
            x.closePath();
        }
        for (var i = 0; i < cells.length; i++) {
            var cl = cells[i], sk = skins[cl.targetNick];
            x.globalAlpha = cfg.alpha || 1;
            drawPath(cl);
            if (cfg.fill) {
                x.fillStyle = cl.color;
                x.fill();
                edges.push([cl, cl.size]);
            } else {
                x.lineWidth = 20;
                x.strokeStyle = cl.color;
                x.stroke();
                edges.push([cl, cl.size - 10], [cl, cl.size + 10], [cl, cl.size]);
            }
            x.globalAlpha = 1;
            if (sk === undefined) continue;
            var img = skinCanvas(sk);
            x.save();
            drawPath(cl);
            x.clip();
            if (cfg.jelly) {
                var lw = Math.max(~~(cl.size / 50), 10), rr = cl.maxPointRad!;
                x.drawImage(img, cl.x - rr - lw, cl.y - rr - lw, 2 * rr + 2 * lw, 2 * rr + 2 * lw);
                x.lineWidth = lw;
                x.strokeStyle = cl.color;
                x.stroke();
                /* the border clipped to the body: GL draws only its inner half */
                edges.push([cl, cl.size - lw / 2]);
                /* with cellsAlpha: the GL bands pass draws the border after every body, so a
                 * later transparent ring hides it (also without contours) */
                if (cfg.alpha) rims.push([cl, cl.size - lw / 2, cl.size]);
            } else x.drawImage(img, cl.x - cl.size, cl.y - cl.size, 2 * cl.size, 2 * cl.size);
            x.restore();
        }
        x.setTransform(1, 0, 0, 1, 0, 0);
        var ref = x.getImageData(0, 0, W, H).data;
        function dist(cl: GlPageCell, px: number, py: number): number {
            var ex = W / 2 + (cl.x - R.camX) * sc, ey = H / 2 + (cl.y - R.camY) * sc;
            return Math.sqrt((px - ex) * (px - ex) + (py - ey) * (py - ey));
        }
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var gs = ((H - 1 - yy) * W + xx) * 4, rs = (yy * W + xx) * 4;
            var ra = ref[rs + 3], m = 0;
            for (var ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(p1[gs + ch] - Math.round(ref[rs + ch] * ra / 255)));
            m = Math.max(m, Math.abs(p1[gs + 3] - ra));
            var px = xx + 0.5, py = yy + 0.5, edge = false, inSkin = false, rim = false, e: number;
            for (e = 0; e < edges.length; e++) if (Math.abs(dist(edges[e][0], px, py) - edges[e][1] * sc) < 1.5) { edge = true; break; }
            if (edge) { res.edge++; res.edgeSum += m; if (m > res.edgeMax) res.edgeMax = m; continue; }
            for (e = 0; e < rims.length; e++) { var rd = dist(rims[e][0], px, py); if (rd > rims[e][1] * sc && rd < rims[e][2] * sc) rim = true; }
            if (rim) { res.rim++; continue; }
            /* inside the skin of the topmost cell that paints here */
            for (e = cells.length - 1; e >= 0; e--) {
                var dc = dist(cells[e], px, py), sz = cells[e].size * sc;
                if (cfg.fill ? dc < sz : dc < sz + 10 * sc && (dc > sz - 10 * sc || skins[cells[e].targetNick] !== undefined)) { inSkin = skins[cells[e].targetNick] !== undefined && dc < sz; break; }
            }
            /* translucent cells (alpha): a skin under the topmost cell shows through it, so its
             * texels are compared as skin texels (filtered from the skin's mip levels, #141 item 5) */
            if (!inSkin && cfg.alpha) for (e = 0; e < cells.length && !inSkin; e++) inSkin = skins[cells[e].targetNick] !== undefined && dist(cells[e], px, py) < cells[e].size * sc;
            if (inSkin) { res.skin++; res.skinSum += m; if (m > 24) res.skinOver24++; continue; }
            res.strict++;
            if (m > res.strictMax) res.strictMax = m;
            if (m > 2) res.over2++;
        }
        /* on the earlier cell's ring, inside the later big one: its own colour (seen through) */
        var h = cells[0], hx = Math.round(W / 2 + (h.x + h.size - R.camX) * sc), hy = Math.round(H / 2 + (h.y - R.camY) * sc), hs = ((H - 1 - hy) * W + hx) * 4;
        res.hollow = [p1[hs], p1[hs + 1], p1[hs + 2], p1[hs + 3]].join(',');
        res.edgeMean = res.edge ? res.edgeSum / res.edge : 0;
        res.skinMean = res.skin ? res.skinSum / res.skin : 0;
        res.glError = gpuGl(o).getError();
        gpuEnd(o);
        return res;
    }
    /* The nick and mass of the working copy's PixiJS scene (drawPixiCellScene, window.PIXI injected;
     * over black bodies, no red or blue ink of their own) against Cell.draw's Canvas2D nick and mass
     * (c2d: the working copy's irenderfromagario and cell methods, cellLabels() of the node part), one
     * cell per frame: nick red and mass blue (strokes darker), the ink centre (weighted by that
     * channel) of each in both pictures. A frame that falls back to Canvas2D must not move the labels.
     * cfg: scale, dpr, sizes (cell radii), map, settings, nick, virus; pixi must be true (the WebGL
     * text pass of the working copy is retired, #74 R). */
    /* B4: the atlas frames of the last labelAlign with ownLabels null, by size index */
    var ownOracle: Uint8Array[] = [];
    async function labelAlign(src: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg, c2d: string) {
        var dpr = cfg.dpr || 1, sc = cfg.scale * dpr;
        var lcfg: GlCfg = { scale: cfg.scale, jelly: false,
            map: Object.assign({ noNames: false, showMass: true, namesStroke: true, massStroke: true, shortMass: false }, cfg.pixi ? { virusGlow: false } : {}, cfg.map || {}),
            settings: Object.assign({ namesColor: '#ff0000', namesStrokeColor: '#800000', massColor: '#0000ff', massStrokeColor: '#000080', textAlpha: 1 },
                cfg.pixi ? { virusColor: '#000000', virusStrokeColor: '#000000', mVirusColor: '#000000', mVirusStrokeColor: '#000000' } : {}, cfg.settings || {}) };
        var R: GlRenderer, env: GlEnv, gl: GlContext, P: GlPixiState | null = null, host: GlDiv | null = null;
        var ownWay = { direct: 0, staged: 0 };
        if (!cfg.pixi) return { rows: [], glError: -1, why: 'labelAlign draws with PixiJS only (cfg.pixi)' };
        env = makeEnv(defaults, lcfg);
        env.window.PIXI = window.PIXI;
        window.__glbScale = cfg.scale;
        R = ((0, eval)('(' + src + ')') as (e: GlEnv) => GlRenderer)(env);
        host = document.createElement('div');
        document.body.appendChild(host);
        var mc = document.createElement('canvas');
        mc.width = W; mc.height = H;
        host.appendChild(mc);
        R.canvas = mc;
        /* the PixiJS screen W x H device pixels at this pixel ratio */
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr; R.dpr = dpr;
        R.scale = cfg.scale; R.camX = 0; R.camY = 0;
        R._skinHalf = false;
        if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) { host.remove(); return { rows: [], glError: -1, why: 'no _lmPixiSetCanvas' }; }
        await R._lmPixiStart();
        P = R._lmPixi || null;
        if (!P || P.state !== 'ready') { host.remove(); return { rows: [], glError: -1, why: 'PixiJS not ready' }; }
        R._lmPixiResize();
        gl = P.renderer.gl;
        /* B4 (--standalone-labels): each label in a texture of its own, from cold entries (this
         * renderer is new): direct (no atlas: _textCanvas uploaded) or staged (the atlas has no
         * slot: copied from its staging canvas on the GPU) */
        if (cfg.ownLabels === 'staged') R._lmTextAtlasSlot = function () { return null; };
        else if (cfg.ownLabels === 'direct') R._lmTextAtlasGet = function () { return null as unknown as GlAtlas; };
        /* which way each own texture was filled: from _textCanvas or from the stage */
        var ownPut = R._lmPixiTextOwnPut;
        if (cfg.ownLabels && ownPut) {
            R._lmPixiTextOwnPut = function (this: GlRenderer, e, w, h, at, stage) {
                ownWay[stage ? 'staged' : 'direct']++;
                return ownPut!.call(this, e, w, h, at, stage);
            };
        }
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr; R.dpr = dpr;
        env.application.setAutoHideCellInfo = function () { return false; };
        env.window.LM_DPR = dpr;
        env.window.legendmod5 = { mergeTimer: false };
        var make = ((0, eval)('(' + c2d + ')') as (e: GlEnv) => (cell: Record<string, unknown>) => {
            targetNick: string; size: number; setDrawing(): void; setDrawingScale(): void; setNick(n: string): boolean; drawNick(x: GlCanvas2D): void; setMass(s: number): boolean; drawMass(x: GlCanvas2D): void;
        })(env);
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var x = cv.getContext('2d');
        /* ink centre row and ink rows (weight over 64) of channel ch; gl: readPixels rows, premultiplied */
        function ink(px: Uint8Array | Uint8ClampedArray, isGl: boolean, ch: number) {
            var sw = 0, sy = 0, top = H, bot = -1;
            for (var yy = 0; yy < H; yy++) {
                var row = isGl ? (H - 1 - yy) * W * 4 : yy * W * 4;
                for (var xx = 0; xx < W; xx++) {
                    var i = row + xx * 4, wgt = isGl ? px[i + ch] : px[i + ch] * px[i + 3] / 255;
                    if (!wgt) continue;
                    sw += wgt; sy += wgt * (yy + 0.5);
                    if (wgt > 64) { if (yy < top) top = yy; if (yy > bot) bot = yy; }
                }
            }
            return sw ? { y: sy / sw, h: bot - top + 1, w: sw } : null;
        }
        var nick = cfg.virus ? '' : cfg.nick || 'Legend';
        var out: LabelAlignRes['rows'] = [];
        for (var k = 0; k < cfg.sizes!.length; k++) {
            var r = cfg.sizes![k];
            var cell: GlPageCell = { id: k + 1, x: 13, y: -7, size: r, isVirus: !!cfg.virus, isFood: false, isEjected: false, invisible: false, removed: false, points: [], maxPointRad: r,
                color: cfg.cellColor || '#000000', targetNick: nick, skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0,
                _webglRendered: true, _webglZ: 0.5, isInView: function () { return true; }, lmChatLine: function () { return null; }, lmTeamNickHidden: function () { return false; } };
            env.LM.cells = [cell];
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            var g: Uint8Array, ownN = 0, sceneOk = true, presentOk = true;
            ownWay.direct = ownWay.staged = 0;
            R._lmPixiFrameStart();
            sceneOk = R.drawPixiCellScene([cell]) !== false;
            /* (the labels drawn from their own textures; read before the next frame start resets it) */
            ownN = P.textOwnN || 0;
            presentOk = presentFrame(R, P);
            g = new Uint8Array(W * H * 4);
            gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, g);
            /* the constructor's virMassSize (cell-model.js) */
            var c = make({ x: cell.x, y: cell.y, size: r, isVirus: cell.isVirus, targetNick: nick, nick: nick, isPlayerCell: false, isPlayerCellMulti: false, margin: 0, virMassSize: 26 });
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.clearRect(0, 0, W, H);
            x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
            if (cfg.massPixelCheck) {
                x.fillStyle = cell.color;
                x.beginPath();
                x.arc(cell.x, cell.y, r, 0, 2 * Math.PI, false);
                x.fill();
            }
            c.setDrawing();
            c.setDrawingScale();
            var ta = cfg.massPixelCheck && env.defaultSettings['textAlpha'] != null ? (env.defaultSettings['textAlpha'] as number) : 1;
            x.globalAlpha = ta;
            if (!env.defaultmapsettings['noNames'] && c.setNick(c.targetNick)) c.drawNick(x);
            if (env.defaultmapsettings['showMass'] && c.setMass(c.size)) c.drawMass(x);
            x.globalAlpha = 1;
            x.setTransform(1, 0, 0, 1, 0, 0);
            var p = x.getImageData(0, 0, W, H).data;
            var gn = ink(g, true, 0), cn = ink(p, false, 0), gm = ink(g, true, 2), cm = ink(p, false, 2);
            /* B4: the atlas frame of this size kept (ownLabels null), a standalone one compared with it */
            var odiff: LabelAlignRes['rows'][number]['diff'] = null;
            if (cfg.ownLabels === null) ownOracle[k] = g;
            else if (cfg.ownLabels) {
                var old = ownOracle[k], omax = 0, ocount = 0, over1 = 0;
                if (old && old.length === g.length) {
                    for (var pi = 0; pi < g.length; pi++) {
                        var dlt = Math.abs(old[pi] - g[pi]);
                        if (dlt) ocount++;
                        if (dlt > omax) omax = dlt;
                        if (dlt > 1) over1++;
                    }
                    odiff = { max: omax, count: ocount, over1: over1 };
                }
            }
            var pixDiff: LabelAlignRes['rows'][number]['pixDiff'] = null;
            if (cfg.massPixelCheck) {
                var origMassGlyph = R._lmMassGlyphDraw;
                R._lmMassGlyphDraw = function () { return false; };
                R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                R._lmPixiFrameStart();
                R.drawPixiCellScene([cell]);
                presentFrame(R, P);
                var gw = new Uint8Array(W * H * 4);
                gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, gw);
                if (origMassGlyph) R._lmMassGlyphDraw = origMassGlyph;
                var pmax = 0, pover8 = 0, pover32 = 0, psum = 0;
                for (var pi2 = 0; pi2 < g.length; pi2 += 4) {
                    var dm = Math.max(Math.abs(g[pi2] - gw[pi2]), Math.abs(g[pi2 + 1] - gw[pi2 + 1]), Math.abs(g[pi2 + 2] - gw[pi2 + 2]), Math.abs(g[pi2 + 3] - gw[pi2 + 3]));
                    psum += dm;
                    if (dm > pmax) pmax = dm;
                    if (dm > 8) pover8++;
                    if (dm > 32) pover32++;
                }
                pixDiff = { max: pmax, over8: pover8, over32: pover32, mean: psum / (W * H) };
            }
            out.push({ size: r, ownN: ownN, ownWay: { direct: ownWay.direct, staged: ownWay.staged }, sceneOk: sceneOk, presentOk: presentOk, diff: odiff, pixDiff: pixDiff, font: Math.round(Math.max(r * 0.3, 26) * sc),
                nickGl: gn && +gn.y.toFixed(2), nick2d: cn && +cn.y.toFixed(2), nickDy: gn && cn ? +(gn.y - cn.y).toFixed(2) : null, nickH: [gn && gn.h, cn && cn.h],
                massGl: gm && +gm.y.toFixed(2), mass2d: cm && +cm.y.toFixed(2), massDy: gm && cm ? +(gm.y - cm.y).toFixed(2) : null, massH: [gm && gm.h, cm && cm.h] });
        }
        var res = { rows: out, glError: gl.getError() };
        try { P.renderer.destroy(); } catch (_e) { }
        host!.remove();
        return res;
    }
    return {
        /* the page helpers the opt-in video, label and font cases (VIDEO_PAGE) build their scenes with */
        _env: { makeEnv: makeEnv, makeCells: makeCells, W: W, H: H, presentFrame: presentFrame },
        labelAlign: labelAlign,
        contoursGpu: contoursGpu,
        ringGpu: ringGpu,
        marksGpu: marksGpu,
        fgGpu: fgGpu,
        atlasUploads: atlasUploads,
        atlasCapacity: atlasCapacity,
        virusPixel: virusPixel,
        cellPixel: cellPixel,
        pixiDlVirus: pixiDlVirus,
        skinUploads: skinUploads,
        /* --pixi (PixiJS): the cell bodies drawn by the WebGL batch of the frozen reference (refSrc,
         * PIXI_REF: V1-1) and by the working copy's PixiJS scene (render-pixi-*.js, window.PIXI
         * injected), with the same scene, skins, labels and rings: the pictures must match */
        pixiCompare: async function (refSrc: string, newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg, scene: SceneCell[]) {
            var keep = window.__glbSkinned;
            /* skins: the four test skins in both (WebGL: uploadSkins; PixiJS: the same layers below) */
            if (!cfg.skins) window.__glbSkinned = {};
            var a: GlSetupObj;
            try { a = setup(refSrc, defaults, cfg, scene); } finally { window.__glbSkinned = keep; }
            var drawGl = function (): boolean {
                var gl = a.R.gl!;
                a.R._jellyFrameId = (a.R._jellyFrameId || 0) + 1;
                gl.clearColor(0, 0, 0, 0);
                gl.depthMask(true);
                gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
                var ok = a.R.drawWebGLCellBatch(a.env.LM.cells);
                /* the multibox rings over the GPU bodies (renderFrame's order), then with labels on the
                 * nick / mass pass */
                if (ok) a.R.drawWebGLMultiboxRings();
                if (ok && cfg.labels) a.R.drawWebGLTextPass!(gl, a.env.LM.cells);
                return ok;
            };
            drawGl();
            var okGl = drawGl(), pxGl = pixels(a.R), glErr = a.R.gl!.getError();
            a.R.gl!.getExtension('WEBGL_lose_context').loseContext();
            /* the PixiJS side: its own renderer object, env and cells from the same scene */
            var env = makeEnv(defaults, cfg);
            env.window.PIXI = window.PIXI;
            var R = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(env);
            var host = document.createElement('div');
            document.body.appendChild(host);
            var mainCanvas = document.createElement('canvas');
            mainCanvas.width = W; mainCanvas.height = H;
            host.appendChild(mainCanvas);
            R.canvas = mainCanvas;
            R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
            R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
            R._skinHalf = false;
            if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) return { ok: false, why: 'no _lmPixiSetCanvas' };
            await R._lmPixiStart();
            var P = R._lmPixi;
            if (!P || P.state !== 'ready') return { ok: false, why: 'PixiJS not ready: ' + (P ? P.state + ' ' + P.err : 'failed (default renderer set up)') };
            if (cfg.skins) {
                if (!R.glSkinArray) return { ok: false, why: 'no PixiJS skin array' };
                var sg = R._lmSkinGl(), surls: string[] = [];
                sg.bindTexture(sg.TEXTURE_2D_ARRAY, R.glSkinArray);
                for (var sk = 0; sk < 4; sk++) {
                    var surl = 'https://skins.test/' + sk + '.png';
                    sg.texSubImage3D(sg.TEXTURE_2D_ARRAY, 0, 0, 0, sk, 512, 512, 1, sg.RGBA, sg.UNSIGNED_BYTE, skinCanvas(sk));
                    R.glSkinMap[surl] = sk;
                    env.application.customSkinsCache[surl] = skinCanvas(sk);
                    surls.push(surl);
                }
                sg.bindTexture(sg.TEXTURE_2D_ARRAY, null);
                /* like with like: the reference samples the skins from their base level only, so
                 * here too (the renderer's own fallback, _lmRawGlArrayNoMips); the mip levels (#141
                 * item 5) are checked against Canvas2D and the goldens of the default mode */
                if (R._lmRawGlArrayNoMips) { R._lmRawGlArrayNoMips(sg, R.glSkinArray); R.glSkinMipLevels = 1; }
                P.renderer.resetState();
                Object.keys(window.__glbSkinned).forEach(function (nk) { env.application.customSkinsMap[nk] = surls[window.__glbSkinned[nk]]; });
            }
            /* like with like: the reference draws each mass text as one raster, so here too; the
             * glyph atlas layout (#141 item 3) is checked by the label checks and the goldens (keepMassGlyph keeps it active) */
            if (!cfg.keepMassGlyph && R._lmMassGlyphDraw) R._lmMassGlyphDraw = function (): boolean { return false; };
            makeCells(env, scene);
            var presentOk = true;
            var drawPx = function (): boolean {
                R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                R._lmPixiFrameStart();
                var ok = R.drawPixiCellScene(env.LM.cells);
                if (!presentFrame(R, P)) presentOk = false;
                return ok;
            };
            drawPx();
            var okPx = drawPx(), gl2 = P.renderer.gl, pxPx = new Uint8Array(W * H * 4);
            gl2.readPixels(0, 0, W, H, gl2.RGBA, gl2.UNSIGNED_BYTE, pxPx);
            var res: GlCompareStats & { magGl?: number; magPixi?: number; okGl?: boolean; okPixi?: boolean; pixiGlError?: number; bodies?: number; pngGl?: string; pngPixi?: string; presentOk?: boolean } = diff(pxGl, pxPx, null);
            res.presentOk = presentOk;
            /* the pixels of a magenta multibox ring (a P2 colour set in the theme: lmMbSlotColor) */
            if (cfg.magenta) {
                var mag = function (p: Uint8Array): number { var n = 0; for (var q = 0; q < p.length; q += 4) if (p[q] > 180 && p[q + 1] < 80 && p[q + 2] > 180 && p[q + 3] > 128) n++; return n; };
                res.magGl = mag(pxGl);
                res.magPixi = mag(pxPx);
            }
            res.okGl = okGl; res.okPixi = okPx; res.glError = glErr; res.pixiGlError = gl2.getError();
            res.bodies = 0;
            env.LM.cells.forEach(function (c) { if (c._webglZ !== undefined) res.bodies!++; });
            if (cfg.dump) { res.pngGl = png(pxGl); res.pngPixi = png(pxPx); }
            try { P.renderer.destroy(); } catch (_e) { }
            host.remove();
            return res;
        },
        /* --pixi (P7): the ordered mode of the PixiJS scene (render-pixi-cells.js) against its normal
         * frame (kind depth: opaque cells, the same picture), against itself with one run per cell
         * (strict: the runs keep the cell order), and (shadow) its cell shadows against Canvas2D
         * shadows of the same discs */
        pixiOrdCompare: async function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg, scene: SceneCell[]) {
            var keep = window.__glbSkinned;
            window.__glbSkinned = {};
            var env = makeEnv(defaults, cfg);
            env.window.PIXI = window.PIXI;
            window.__glbScale = cfg.scale;
            var R = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(env);
            var host = document.createElement('div');
            document.body.appendChild(host);
            var mainCanvas = document.createElement('canvas');
            mainCanvas.width = W; mainCanvas.height = H;
            host.appendChild(mainCanvas);
            R.canvas = mainCanvas;
            R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
            R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
            R._skinHalf = false;
            try {
                if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) return { why: 'no _lmPixiSetCanvas' };
                await R._lmPixiStart();
                var P = R._lmPixi;
                if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
                if (cfg.kind === 'shadow') scene = scene.filter(function (s) { return !s.isVirus; });
                /* virus (V1-3, V1-4): the viruses alone, their cell shadow and glow */
                else if (cfg.kind === 'virus') scene = scene.filter(function (s) { return s.isVirus; });
                makeCells(env, scene);
                /* (the viruses' own outline methods, as the page's cells have them: Cell.draw's shadow
                 * along the outline, _lmPixiVirusShadowPic) */
                if (cfg.kind === 'virus') {
                    if (!window.__glbVirusFns) return { why: 'the virus outline methods could not be cut out of the source' };
                    var vfn = ((0, eval)('(' + window.__glbVirusFns + ')') as (e: GlEnv) => (cell: Record<string, unknown>) => unknown)(env);
                    env.LM.cells.forEach(function (vc) { vfn(Object.assign(vc, { pi2: 2 * Math.PI }) as unknown as Record<string, unknown>); });
                }
                var gl2 = P.renderer.gl, presentOk = true;
                var slotC: GlPageCell[] | null = null;
                var sx = function (c: GlPageCell): number { return Math.round(W / 2 + (c.x - R.camX) * cfg.scale); };
                var sy = function (c: GlPageCell): number { return Math.round(H / 2 - (c.y - R.camY) * cfg.scale); };
                var draw = async function (ord: boolean, strict: boolean): Promise<{ ok: boolean; px: Uint8Array; runs: number }> {
                    var px = new Uint8Array(W * H * 4), ok = false;
                    for (var k = 0; k < 2 || (!ord && cfg.normal && P!.shPass && P!.shPass.links && k < 40); k++) {
                        if (k >= 2) await new Promise<void>(function (doneWait) { setTimeout(doneWait, 10); });
                        R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                        R._lmPixiFrameStart();
                        R._lmPxOrd = ord;
                        R._lmPxStrict = strict;
                        /* (slot: two cells whose marks Cell.draw would draw over the cells: a canvas in their place) */
                        if (slotC) slotC.forEach(function (c) { c._lmFgLab = R._glSkinFrame; });
                        try { ok = R.drawPixiCellScene(env.LM.cells); } finally { R._lmPxOrd = false; R._lmPxStrict = false; }
                        if (slotC && ok) slotC.forEach(function (c) {
                            var x = R._lmPixiSlotOf(c);
                            if (!x) return;
                            x.fillStyle = '#ff0000';
                            x.beginPath();
                            x.arc(c.x, c.y, c.size * 0.5, 0, Math.PI * 2);
                            x.fill();
                        });
                        if (!presentFrame(R, P)) presentOk = false;
                    }
                    gl2.readPixels(0, 0, W, H, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
                    return { ok: ok, px: px, runs: R._lmPxO ? R._lmPxO.segN : 0 };
                };
                /* slot: the largest cell (nothing after it) and a cell whose centre a later cell covers */
                if (cfg.kind === 'slot') {
                    var cl = env.LM.cells, last = cl[cl.length - 1], hid: GlPageCell | null = null;
                    R.ctx = mainCanvas.getContext('2d');
                    R.ctx.setTransform(cfg.scale, 0, 0, cfg.scale, W / 2 - R.camX * cfg.scale, H / 2 - R.camY * cfg.scale);
                    for (var hi = 0; hi < cl.length - 1 && !hid; hi++) {
                        var hc = cl[hi];
                        if (hc.isVirus || hc.size < 60 || sx(hc) < 0 || sx(hc) >= W || sy(hc) < 0 || sy(hc) >= H) continue;
                        for (var hj = cl.length - 2; hj > hi; hj--) {
                            var cc = cl[hj];
                            if (!cc.isVirus && cc.size > hc.size && Math.hypot(cc.x - hc.x, cc.y - hc.y) < cc.size - hc.size * 0.6) { hid = hc; break; }
                        }
                    }
                    if (!hid) return { why: 'no covered cell in the scene' };
                    slotC = [hid, last];
                }
                /* replay: Cell.draw's grayscale(100%) of a replay */
                /* (V1-13: replayFx sepia / hue: Cell.draw's sepia(100%) / hue-rotate(90deg) of a replay) */
                if (cfg.kind === 'replay') {
                    env.LM._isReplay = true;
                    if (cfg.replayFx === 'sepia') env.window.replaySepia = true;
                    else if (cfg.replayFx === 'hue') env.window.replayHueRotate = true;
                    else env.window.replayGreyScale = true;
                }
                /* V1-18: the covered slot cell says something new this frame (its chat line not measured yet) */
                if (slotC && cfg.chat) {
                    /* a real cell never laid out (labelled by the GPU text pass until now): the label fields
                     * as Cell's constructor sets them (cell-entity.js) and Cell's label methods of the source */
                    if (!window.__glbC2d) return { why: 'irenderfromagario or a cell label method could not be cut out of the source' };
                    Object.assign(slotC[0], { nick: '', margin: 0, scale: 1, nickScale: 1, massScale: 1, virMassScale: 3, strokeScale: 1, fontSize: 26, nickSize: 26,
                        lastNickSize: 0, massSize: 26, virMassSize: 26, nickStrokeSize: 3, massStrokeSize: 3 });
                    ((0, eval)('(' + window.__glbC2d + ')') as (e: GlEnv) => (cell: Record<string, unknown>) => unknown)(env)(slotC[0] as unknown as Record<string, unknown>);
                    slotC[0].lmChatLine = function () { return { message: 'a new chat line, not measured yet', time: 1 }; };
                }
                var a: { ok: boolean; px: Uint8Array; runs: number }, b = await draw(!cfg.normal, false), mask: Uint8Array | null = null;
                if (slotC) {
                    var pxAt = function (px: Uint8Array, c: GlPageCell): number[] { var i = (sy(c) * W + sx(c)) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; };
                    var red = function (p: number[]): boolean { return p[0] > 200 && p[1] < 40 && p[2] < 40; };
                    var pl = pxAt(b.px, env.LM.cells[env.LM.cells.length - 1]), ph = pxAt(b.px, slotC[0]), ge = gl2.getError();
                    /* the slot boxes of the last frame (V1-18: none as large as the whole canvas) */
                    var sizes: number[][] = [], chatFull = false;
                    (P.slots || []).forEach(function (sl) {
                        if (!sl || sl.lastF !== R._glSkinFrame) return;
                        sizes.push([sl.uw || 0, sl.uh || 0]);
                        if ((sl.uw || 0) >= W && (sl.uh || 0) >= H) chatFull = true;
                    });
                    try { P.renderer.destroy(); } catch (_e) { }
                    return { slot: true, okB: b.ok, lastRed: red(pl), hidRed: red(ph), pl: pl, ph: ph, slots: R._lmPxO ? R._lmPxO.slotN : 0, ordFrames: P.ordFrames || 0, pixiGlError: ge, chatFull: chatFull, slotSizes: sizes, presentOk: presentOk };
                }
                if (cfg.kind === 'depth') a = await draw(false, false);
                else if (cfg.kind === 'strict') a = await draw(true, true);
                else if (cfg.kind === 'replay') {
                    env.LM._isReplay = false;
                    a = await draw(true, false);
                    if (cfg.replayFx) {
                        /* V1-13: the plain picture through Canvas2D's own filter (unpremultiplied, rows as on
                         * screen, drawn with ctx.filter, premultiplied back in readPixels' rows) */
                        var fc1 = document.createElement('canvas'), fc2 = document.createElement('canvas');
                        fc1.width = fc2.width = W; fc1.height = fc2.height = H;
                        var fx1 = fc1.getContext('2d'), fx2 = fc2.getContext('2d'), fid = fx1.createImageData(W, H);
                        for (var fy = 0; fy < H; fy++) for (var fxx = 0; fxx < W; fxx++) {
                            var fsi = ((H - 1 - fy) * W + fxx) * 4, fdi = (fy * W + fxx) * 4, fa = a.px[fsi + 3];
                            for (var fch = 0; fch < 3; fch++) fid.data[fdi + fch] = fa ? Math.round(a.px[fsi + fch] * 255 / fa) : 0;
                            fid.data[fdi + 3] = fa;
                        }
                        fx1.putImageData(fid, 0, 0);
                        fx2.filter = cfg.replayFx === 'sepia' ? 'sepia(100%)' : 'hue-rotate(90deg)';
                        fx2.drawImage(fc1, 0, 0);
                        var fod = fx2.getImageData(0, 0, W, H).data;
                        for (var gy2 = 0; gy2 < H; gy2++) for (var gx2 = 0; gx2 < W; gx2++) {
                            var gsi = (gy2 * W + gx2) * 4, gdi = ((H - 1 - gy2) * W + gx2) * 4, ga = fod[gsi + 3];
                            for (var gch = 0; gch < 3; gch++) a.px[gdi + gch] = Math.round(fod[gsi + gch] * ga / 255);
                            a.px[gdi + 3] = ga;
                        }
                    } else {
                        /* (premultiplied: the luminance of the premultiplied colour is the premultiplied grey) */
                        for (var gi = 0; gi < a.px.length; gi += 4) {
                            var gy = Math.round(0.2126 * a.px[gi] + 0.7152 * a.px[gi + 1] + 0.0722 * a.px[gi + 2]);
                            a.px[gi] = a.px[gi + 1] = a.px[gi + 2] = Math.min(gy, a.px[gi + 3]);
                        }
                    }
                    /* jelly: the polygons' edges are antialiased by the canvas's samples, and the filter's
                     * texture is drawn y up (its sample pattern mirrored): the pixels within 1 px of a
                     * perimeter are left out */
                    if (cfg.jelly) {
                        var jm = document.createElement('canvas');
                        jm.width = W; jm.height = H;
                        var jx = jm.getContext('2d'), js = cfg.scale;
                        jx.setTransform(js, 0, 0, js, W / 2 - R.camX * js, H / 2 - R.camY * js);
                        jx.lineWidth = 2 / js;
                        env.LM.cells.forEach(function (c) {
                            if (!c.points || c.points.length < 3) return;
                            jx.beginPath();
                            c.points.forEach(function (p, pi) { if (pi) jx.lineTo(p.x, p.y); else jx.moveTo(p.x, p.y); });
                            jx.closePath();
                            jx.stroke();
                        });
                        var jd = jx.getImageData(0, 0, W, H).data;
                        mask = new Uint8Array(W * H);
                        for (var jy = 0; jy < H; jy++) for (var jxx = 0; jxx < W; jxx++) mask[(H - 1 - jy) * W + jxx] = jd[(jy * W + jxx) * 4 + 3] ? 1 : 0;
                    }
                }
                else if (cfg.kind === 'virus') {
                    /* V1-3 / V1-4: the viruses as Cell.draw paints a virus without a jelly perimeter: the static
                     * 120-point body (lmStaticVirusBodyPath) filled with the cell shadow, then stroked (the spike
                     * outline of lmVirusSpikePath with virusSpikes) with the glow, which keeps the shadow's
                     * offsets; only what lies outside the bodies and their strokes is compared */
                    var vds = env.defaultSettings, vdm = env.defaultmapsettings, vs = cfg.scale;
                    var bodyPath = function (g: GlCanvas2D, c: GlPageCell): void {
                        g.moveTo(c.x, c.y + c.size + 3);
                        for (var bi = 1; bi < 120; bi++) {
                            var ba = bi * (Math.PI * 2 / 120), bd = c.size - 3 + ((bi & 1) ? 0 : 6);
                            g.lineTo(c.x + bd * Math.fround(Math.sin(ba)), c.y + bd * Math.fround(Math.cos(ba)));
                        }
                        g.lineTo(c.x, c.y + c.size + 3);
                        g.closePath();
                    };
                    var spikePath = function (g: GlCanvas2D, c: GlPageCell): void {
                        var zr = c.size - 2, sp = vds['virusSpikesSize'] as number, n = Math.max(3, ~~(zr * (vds['virusSpikesRatio'] as number)) || 0);
                        var G = Math.PI * 2 / n, rx = zr - sp, th = rx + sp, end = Math.PI * 2 + G;
                        for (var si2 = 0, sj = G / 2; si2 <= end; sj = (si2 = si2 + G) + G / 2) {
                            g.lineTo(~~(c.x + rx * Math.sin(si2)), ~~(c.y + rx * Math.cos(si2)));
                            g.lineTo(~~(c.x + th * Math.sin(sj)), ~~(c.y + th * Math.cos(sj)));
                        }
                    };
                    var vc = document.createElement('canvas');
                    vc.width = W; vc.height = H;
                    var vx = vc.getContext('2d');
                    vx.setTransform(vs, 0, 0, vs, W / 2 - R.camX * vs, H / 2 - R.camY * vs);
                    env.LM.cells.forEach(function (c) {
                        vx.save();
                        if (vdm['showCellShadows']) {
                            vx.shadowColor = vds['cellShadowColor'] as string; vx.shadowBlur = vds['cellShadowBlur'] as number;
                            vx.shadowOffsetX = vds['cellShadowOffsetX'] as number; vx.shadowOffsetY = vds['cellShadowOffsetY'] as number;
                        }
                        vx.lineJoin = 'miter';
                        vx.beginPath(); bodyPath(vx, c);
                        vx.fillStyle = vds['virusColor'] as string; vx.fill();
                        vx.lineWidth = vds['virusStrokeSize'] as number; vx.strokeStyle = vds['virusStrokeColor'] as string;
                        if (vdm['virusGlow']) { vx.shadowBlur = vds['virusGlowSize'] as number; vx.shadowColor = vds['virusGlowColor'] as string; }
                        if (vdm['virusSpikes']) { vx.beginPath(); spikePath(vx, c); }
                        vx.stroke();
                        vx.restore();
                    });
                    var vid = vx.getImageData(0, 0, W, H).data, vref = new Uint8Array(W * H * 4);
                    for (var vy = 0; vy < H; vy++) for (var vxx = 0; vxx < W; vxx++) {
                        var vsi = (vy * W + vxx) * 4, vdi = ((H - 1 - vy) * W + vxx) * 4, va = vid[vsi + 3];
                        vref[vdi] = Math.round(vid[vsi] * va / 255); vref[vdi + 1] = Math.round(vid[vsi + 1] * va / 255);
                        vref[vdi + 2] = Math.round(vid[vsi + 2] * va / 255); vref[vdi + 3] = va;
                    }
                    a = { ok: true, px: vref, runs: 0 };
                    /* the bodies and their strokes, 3 px wider (each renderer's own edges) left out */
                    var vm = document.createElement('canvas');
                    vm.width = W; vm.height = H;
                    var vmx = vm.getContext('2d');
                    vmx.setTransform(vs, 0, 0, vs, W / 2 - R.camX * vs, H / 2 - R.camY * vs);
                    vmx.lineJoin = 'miter';
                    vmx.lineWidth = (vds['virusStrokeSize'] as number) + 6 / vs;
                    env.LM.cells.forEach(function (c) {
                        vmx.beginPath(); bodyPath(vmx, c); vmx.fill(); vmx.stroke();
                        if (vdm['virusSpikes']) { vmx.beginPath(); spikePath(vmx, c); vmx.stroke(); }
                    });
                    var vmd = vmx.getImageData(0, 0, W, H).data;
                    mask = new Uint8Array(W * H);
                    for (var vmy = 0; vmy < H; vmy++) for (var vmxx = 0; vmxx < W; vmxx++) mask[(H - 1 - vmy) * W + vmxx] = vmd[(vmy * W + vmxx) * 4 + 3] ? 1 : 0;
                }
                else {
                    /* Canvas2D: each disc in the cell order with Cell.draw's shadow, premultiplied, rows as readPixels
                     * (cell contours: Cell.draw's stroke of lineWidth 20 instead of the fill, and its shadow) */
                    var c2 = document.createElement('canvas');
                    c2.width = W; c2.height = H;
                    var x = c2.getContext('2d'), ds = env.defaultSettings, s = cfg.scale, cont = !!env.defaultmapsettings['cellContours'];
                    var jellyPath = function (g: GlCanvas2D, c: GlPageCell): boolean {
                        var k = c._lmJellyI!, jv = R.glJellyVertexData, st = R.glJellyStride;
                        if (!cfg.jelly || !(k >= 0) || !c._webglRendered) return false;
                        var oo = R.glJellyDrawStarts[k] * st, nn = R.glJellyDrawCounts[k];
                        for (var q = 1; q <= nn; q++) { if (q > 1) g.lineTo(jv[oo + q * st], jv[oo + q * st + 1]); else g.moveTo(jv[oo + q * st], jv[oo + q * st + 1]); }
                        g.closePath();
                        return true;
                    };
                    x.setTransform(s, 0, 0, s, W / 2 - R.camX * s, H / 2 - R.camY * s);
                    env.LM.cells.forEach(function (c) {
                        x.save();
                        x.shadowColor = ds['cellShadowColor'] as string;
                        x.shadowBlur = ds['cellShadowBlur'] as number;
                        x.shadowOffsetX = ds['cellShadowOffsetX'] as number;
                        x.shadowOffsetY = ds['cellShadowOffsetY'] as number;
                        x.fillStyle = c.color;
                        x.beginPath();
                        /* jelly: the perimeter the jelly batch drew (_lmJellyPack; its outline itself is compared
                         * with WebGL's by the body cases), the shadow of that polygon */
                        if (!jellyPath(x, c)) x.arc(c.x, c.y, c.size, 0, Math.PI * 2);
                        if (cont) {
                            x.lineWidth = 20;
                            x.strokeStyle = c.color;
                            x.stroke();
                        } else x.fill();
                        x.restore();
                    });
                    var id = x.getImageData(0, 0, W, H).data, ref = new Uint8Array(W * H * 4);
                    for (var yy = 0; yy < H; yy++) {
                        for (var xx = 0; xx < W; xx++) {
                            var si = (yy * W + xx) * 4, di = ((H - 1 - yy) * W + xx) * 4, al = id[si + 3];
                            ref[di] = Math.round(id[si] * al / 255); ref[di + 1] = Math.round(id[si + 1] * al / 255);
                            ref[di + 2] = Math.round(id[si + 2] * al / 255); ref[di + 3] = al;
                        }
                    }
                    a = { ok: true, px: ref, runs: 0 };
                    /* only the shadows: the bodies themselves (and 3 px around their edge) left out (the GPU
                     * disc and the Canvas2D arc have their own edges; glbatch's body cases compare those) */
                    var mk = document.createElement('canvas');
                    mk.width = W; mk.height = H;
                    var mx = mk.getContext('2d');
                    mx.setTransform(s, 0, 0, s, W / 2 - R.camX * s, H / 2 - R.camY * s);
                    env.LM.cells.forEach(function (c) {
                        mx.beginPath();
                        /* contours: the ring widened by 3 px (its hollow inside compared); an own cell
                         * whole (its own colour and ring inside are the body cases' to compare) */
                        if (cont && (c.isPlayerCell || c.isPlayerCellMulti)) { mx.arc(c.x, c.y, c.size + 10 + 3 / s, 0, Math.PI * 2); mx.fill(); }
                        else if (cont) {
                            if (!jellyPath(mx, c)) mx.arc(c.x, c.y, c.size, 0, Math.PI * 2);
                            mx.lineWidth = 20 + 6 / s;
                            mx.stroke();
                        }
                        /* the jelly perimeter widened by 3 px */
                        else if (jellyPath(mx, c)) { mx.fill(); mx.lineWidth = 6 / s; mx.stroke(); }
                        else { mx.arc(c.x, c.y, c.size + 3 / s, 0, Math.PI * 2); mx.fill(); }
                    });
                    var md = mx.getImageData(0, 0, W, H).data;
                    mask = new Uint8Array(W * H);
                    for (var my = 0; my < H; my++) for (var mxx = 0; mxx < W; mxx++) mask[(H - 1 - my) * W + mxx] = md[(my * W + mxx) * 4 + 3] ? 1 : 0;
                }
                var res: GlCompareStats & { okA?: boolean; okB?: boolean; runsA?: number; runsB?: number; ordFrames?: number; shN?: number; pixiGlError?: number; pngGl?: string; pngPixi?: string; presentOk?: boolean } = diff(a.px, b.px, mask);
                res.presentOk = presentOk;
                var MAGENTA = [255, 0, 255, 255];
                res.okA = a.ok; res.okB = b.ok; res.runsA = a.runs; res.runsB = b.runs; res.ordFrames = P.ordFrames || 0;
                /* #233: the depth tested pass's discs and virus pictures of the last frame */
                res.shN = P.shPass ? P.shPass.n + P.shPass.qn : 0;
                res.pixiGlError = gl2.getError();
                /* (--dump: the pixels left out magenta in both pictures) */
                if (cfg.dump && mask) for (var mi = 0; mi < mask.length; mi++) if (mask[mi]) { a.px.set(MAGENTA, mi * 4); b.px.set(MAGENTA, mi * 4); }
                if (cfg.dump) { res.pngGl = png(a.px); res.pngPixi = png(b.px); }
                try { P.renderer.destroy(); } catch (_e) { }
                return res;
            } finally {
                window.__glbSkinned = keep;
                host.remove();
            }
        },
        /* --pixi (B26-B31): ordered live-cell suffix composition vs Canvas2D, wrapped between
         * an earlier ordered cell (bg1) and a later overlapping ordered cell (bg2) */
        pixiLiveSuffixCompare: async function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
            var dp = cfg.dpr || 1, pw = W * dp, ph = H * dp, s = cfg.scale || 1;
            var keep = window.__glbSkinned, fxKeep = window.SpecialEffectPlayers, fxMap: Record<string, string> = Object.create(null);
            window.__glbSkinned = {};
            /* V1-19: the live cell's special effect (the page global the renderer reads) */
            if (cfg.special) window.SpecialEffectPlayers = fxMap;
            var srKeep = window.lmSpecialStaticReady;
            if (cfg.probe) window.lmSpecialStaticReady = function () { return true; };
            try {
                var mkSkinCvs = function (circle: boolean): GlCanvas {
                    var c = document.createElement('canvas');
                    c.width = 128; c.height = 128;
                    if (circle) c._lmCircle = true;
                    c._lmDrawn = 1;
                    var gx = c.getContext('2d');
                    if (circle) {
                        gx.beginPath(); gx.arc(64, 64, 64, 0, Math.PI * 2); gx.closePath(); gx.clip();
                    }
                    gx.fillStyle = '#e06018'; gx.fillRect(0, 0, 128, 128);
                    gx.fillStyle = '#1850d8'; gx.fillRect(10, 12, 52, 48);
                    gx.fillStyle = '#28c878'; gx.beginPath(); gx.arc(88, 84, 30, 0, Math.PI * 2); gx.fill();
                    return c;
                };
                var mkLabelCvs = function (txt: string, w: number, h: number, color: string): GlCanvas {
                    var c = document.createElement('canvas');
                    c.width = w; c.height = h;
                    c._lmDrawn = 1;
                    var gx = c.getContext('2d');
                    gx.fillStyle = color;
                    gx.font = '700 18px Ubuntu, sans-serif';
                    gx.textAlign = 'center';
                    gx.textBaseline = 'middle';
                    gx.fillText(txt, w / 2, h / 2);
                    return c;
                };
                var circSkin = mkSkinCvs(true);
                var rawSkin = mkSkinCvs(false);
                var nickPic = mkLabelCvs('LiveNick', 96, 26, '#ffffff');
                var massPic = mkLabelCvs('1234', 72, 22, '#ffe066');
                var chatPic = mkLabelCvs('hello!', 84, 24, '#66e0ff');
                var mkPts = function (cx: number, cy: number, r: number, wave: boolean): Array<{ x: number; y: number }> {
                    var arr: Array<{ x: number; y: number }> = [];
                    for (var k = 0; k < 24; k++) {
                        var ang = (k / 24) * Math.PI * 2;
                        var rad = wave ? (82 + 12 * Math.cos(3 * ang)) : r;
                        arr.push({ x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad });
                    }
                    return arr;
                };
                var mkSceneCells = function (env: GlEnv): GlPageCell[] {
                    env.LM.cells = [
                        { id: 1, x: -70, y: -25, size: 115, isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, points: cfg.jelly ? mkPts(-70, -25, 115, false) : [], color: '#2266cc', targetNick: '', skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, isInView: function () { return true; }, lmChatLine: function () { return null; }, lmTeamNickHidden: function () { return false; } },
                        { id: 2, x: 0, y: 0, size: 95, isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, points: cfg.jelly ? mkPts(0, 0, 82, true) : [], color: '#ff5522', targetNick: '', skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, isInView: function () { return true; }, lmChatLine: function () { return null; }, lmTeamNickHidden: function () { return false; } },
                        { id: 3, x: 80, y: 12, size: 75, isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, points: cfg.jelly ? mkPts(80, 12, 75, false) : [], color: '#33aa55', targetNick: '', skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, isInView: function () { return true; }, lmChatLine: function () { return null; }, lmTeamNickHidden: function () { return false; } }
                    ];
                    return env.LM.cells;
                };
                var drawLive2d = function (ctx: GlCanvas2D, R: GlRenderer, live: GlPageCell): void {
                    var r = live.size;
                    ctx.save();
                    if (cfg.cellAlpha != null && cfg.cellAlpha !== 1) ctx.globalAlpha *= cfg.cellAlpha;
                    if (cfg.band) {
                        ctx.save();
                        ctx.globalAlpha *= 0.45;
                        ctx.beginPath(); ctx.arc(live.x, live.y, r + 10, 0, Math.PI * 2); ctx.fillStyle = '#cc2288'; ctx.fill();
                        ctx.restore();
                    }
                    if (cfg.shadow) {
                        ctx.shadowColor = 'rgba(0,0,0,0.5)';
                        ctx.shadowBlur = 20;
                        ctx.shadowOffsetX = 6;
                        ctx.shadowOffsetY = 8;
                    }
                    if (cfg.jelly && live.points) {
                        ctx.beginPath();
                        for (var ji = 0; ji < live.points.length; ji++) {
                            var pt = live.points[ji];
                            if (ji) ctx.lineTo(pt.x, pt.y); else ctx.moveTo(pt.x, pt.y);
                        }
                        ctx.closePath();
                        if (cfg.contour) {
                            ctx.lineWidth = 20; ctx.strokeStyle = live.color; ctx.stroke();
                        } else {
                            ctx.fillStyle = live.color; ctx.fill();
                        }
                        /* V1-19 (skin 'jelly'): Cell.draw's jelly skin, clipped to the perimeter, then its stroke */
                        if (cfg.skin === 'jelly') {
                            var jlw = Math.max(~~(r / 50), 10);
                            ctx.save(); ctx.clip();
                            ctx.drawImage(rawSkin, live.x - r - jlw, live.y - r - jlw, 2 * r + 2 * jlw, 2 * r + 2 * jlw);
                            ctx.lineWidth = jlw; ctx.strokeStyle = live.color; ctx.stroke();
                            ctx.restore();
                        }
                    } else if (cfg.contour) {
                        ctx.beginPath(); ctx.arc(live.x, live.y, r, 0, Math.PI * 2);
                        ctx.lineWidth = 20; ctx.strokeStyle = live.color; ctx.stroke();
                    } else {
                        if (!R.cellsColored[live.color]) R.preDrawCellsColors(live.color);
                        ctx.drawImage(R.cellsColored[live.color], live.x - r, live.y - r, 2 * r, 2 * r);
                    }
                    ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
                    if (cfg.skin === 'circle') {
                        ctx.drawImage(circSkin, live.x - r, live.y - r, 2 * r, 2 * r);
                    } else if (cfg.skin === 'clipped') {
                        ctx.save();
                        ctx.beginPath(); ctx.arc(live.x, live.y, r, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
                        ctx.drawImage(rawSkin, live.x - r, live.y - r, 2 * r, 2 * r);
                        ctx.restore();
                    }
                    if (cfg.ring) {
                        var mr = cfg.jelly ? 82 : r;
                        ctx.beginPath(); ctx.arc(live.x, live.y, mr - 3, 0, Math.PI * 2);
                        ctx.lineWidth = 6; ctx.strokeStyle = '#00ffaa'; ctx.stroke();
                    }
                    /* V1-19: Cell.draw's special effect over the body and skin */
                    if (cfg.special && live.drawSpecialSkin) live.drawSpecialSkin(ctx, live.size);
                    if (cfg.labels) {
                        ctx.drawImage(nickPic, -48, -14, 96, 26);
                        ctx.drawImage(massPic, -36, 18, 72, 22);
                        ctx.drawImage(chatPic, -42, -46, 84, 24);
                    }
                    ctx.restore();
                };
                // 1) Canvas2D reference
                var envC = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: !!cfg.contour, jellyPhisycs: !!cfg.jelly, transparentViruses: false }, cfg.map || {}) }));
                var Rc = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(envC);
                Rc.cellsColored = {};
                var cc = document.createElement('canvas'); cc.width = pw; cc.height = ph;
                var xc = cc.getContext('2d');
                xc.setTransform(s * dp, 0, 0, s * dp, pw / 2, ph / 2);
                var cCells = mkSceneCells(envC);
                if (cfg.special) { Rc._frameSeconds = cfg.sec == null ? 30 : cfg.sec; liveSpecials(envC.window, Rc, fxMap, [cCells[1]!], [cfg.special]); }
                var drawBg2d = function (bg: GlPageCell): void {
                    xc.beginPath();
                    if (cfg.jelly && bg.points && bg.points.length) {
                        for (var bi = 0; bi < bg.points.length; bi++) { var bp = bg.points[bi]; if (bi) xc.lineTo(bp.x, bp.y); else xc.moveTo(bp.x, bp.y); }
                        xc.closePath();
                    } else {
                        xc.arc(bg.x, bg.y, bg.size, 0, Math.PI * 2);
                    }
                    if (cfg.contour) { xc.lineWidth = 20; xc.strokeStyle = bg.color; xc.stroke(); }
                    else { xc.fillStyle = bg.color; xc.fill(); }
                };
                drawBg2d(cCells[0]);
                drawLive2d(xc, Rc, cCells[1]);
                drawBg2d(cCells[2]);
                var id2 = xc.getImageData(0, 0, pw, ph).data, pc = new Uint8Array(pw * ph * 4);
                for (var yy = 0; yy < ph; yy++) for (var xx = 0; xx < pw; xx++) {
                    var si = (yy * pw + xx) * 4, di = ((ph - 1 - yy) * pw + xx) * 4, a2 = id2[si + 3];
                    pc[di] = Math.round(id2[si] * a2 / 255); pc[di + 1] = Math.round(id2[si + 1] * a2 / 255); pc[di + 2] = Math.round(id2[si + 2] * a2 / 255); pc[di + 3] = a2;
                }
                // 2) PixiJS ordered live suffix scene
                var envP = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: !!cfg.contour, jellyPhisycs: !!cfg.jelly, transparentViruses: false }, cfg.map || {}) }));
                envP.window.PIXI = window.PIXI;
                envP.window.LM_DPR = dp;
                var Rb = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(envP);
                var host = document.createElement('div'); document.body.appendChild(host);
                var mainCanvas = document.createElement('canvas'); mainCanvas.width = pw; mainCanvas.height = ph; host.appendChild(mainCanvas);
                Rb.canvas = mainCanvas; Rb.canvasWidth = W; Rb.canvasHeight = H; Rb.dpr = dp;
                Rb.scale = s; Rb.camX = 0; Rb.camY = 0; Rb._skinHalf = false; Rb.cellsColored = {};
                if (!Rb._lmPixiSetCanvas || !Rb._lmPixiSetCanvas()) { host.remove(); return { why: 'no _lmPixiSetCanvas' }; }
                await Rb._lmPixiStart();
                var P = Rb._lmPixi;
                if (!P || P.state !== 'ready') { host.remove(); return { why: 'PixiJS not ready' }; }
                var pCells = mkSceneCells(envP), live = pCells[1];
                if (cfg.special) { Rb._frameSeconds = cfg.sec == null ? 30 : cfg.sec; liveSpecials(envP.window, Rb, fxMap, [live!], [cfg.special]); }
                /* C2: _lmPixiBuild turns the live suffix route on; probe false: off (V1-19's barrier case) */
                if (P.liveJellyRasterProbe !== true || P.liveJellyNativeProbe !== true) { host.remove(); return { why: 'the live suffix route is not on after _lmPixiBuild (C2)' }; }
                if (cfg.probe === false) P.liveJellyRasterProbe = P.liveJellyNativeProbe = false;
                /* (skin 'jelly': the test skin is the game's finished skin, as the cached skin of a player is) */
                if (cfg.skin === 'jelly') envP.application._lmIsFinishedGameSkin = function (img: unknown) { return img === rawSkin; };
                var origCellPack = Rb._lmCellPack, origJellyPack = Rb._lmJellyPack;
                Rb._lmCellPack = function (_cells: GlPageCell[], data: unknown, max: number, noSkin: boolean) {
                    var sub = [pCells[0], pCells[2]];
                    var r = origCellPack.call(this, sub, data, max, noSkin);
                    live._webglRendered = false; live._webglCellIdx = undefined; live._webglZ = undefined;
                    return r;
                };
                Rb._lmJellyPack = function (_cells: GlPageCell[]) {
                    Rb._jellyFrameId = (Rb._jellyFrameId || 0) + 1;
                    if (live.points && live.points.length >= 3) {
                        var jp = live._lmJp && live._lmJp.length >= live.points.length * 3 ? live._lmJp : new Float64Array(live.points.length * 3);
                        for (var pk = 0; pk < live.points.length; pk++) {
                            var pt = live.points[pk];
                            jp[pk * 3] = pt.x; jp[pk * 3 + 1] = pt.y; jp[pk * 3 + 2] = Math.hypot(pt.x - live.x, pt.y - live.y);
                        }
                        live._lmJp = jp; live._lmJa = live.points; live._lmJn = live.points.length; live._jellyFrameId = Rb._jellyFrameId;
                    }
                    live._webglRendered = false; live._webglCellIdx = undefined; live._webglZ = undefined; live._lmJellyI = undefined;
                    var jr = origJellyPack.call(this, [pCells[0], pCells[2]]);
                    live._webglRendered = false;
                    return jr;
                };
                var slotRef: NonNullable<GlPixiState['slots']>[number] | null = null, slotUploads = 0, okScene = false, presentOk = true;
                for (var framePass = 0; framePass < 2; framePass++) {
                    slotUploads = 0;
                    Rb._glSkinFrame = (Rb._glSkinFrame || 0) + 1;
                    Rb._lmPixiFrameStart();
                    Rb._lmPxOrd = true;
                    Rb.ctx = mainCanvas.getContext('2d');
                    Rb.ctx.setTransform(1, 0, 0, 1, 0, 0);
                    Rb.ctx.clearRect(0, 0, pw, ph);
                    Rb.ctx.setTransform(s * dp, 0, 0, s * dp, pw / 2, ph / 2);
                    live._lmFgLab = Rb._glSkinFrame;
                    okScene = false;
                    try { okScene = Rb.drawPixiCellScene(pCells); } finally { Rb._lmPxOrd = false; }
                    var st = (okScene ? Rb._lmPixiSlotOf(live) : null) as (GlCanvas2D & { _wrappedUpdate?: boolean }) | null;
                    if (st && !st._wrappedUpdate && P.slots && live._lmPxSlotK !== undefined && live._lmPxSlotK >= 0) {
                        slotRef = P.slots[live._lmPxSlotK];
                        if (slotRef && slotRef.src && !slotRef.src._wrappedUp) {
                            var origUp = slotRef.src.update.bind(slotRef.src);
                            slotRef.src.update = function () { slotUploads++; return origUp(); };
                            slotRef.src._wrappedUp = true;
                        }
                    }
                    if (st) {
                        st.save();
                        if (cfg.cellAlpha != null && cfg.cellAlpha !== 1) st.globalAlpha *= cfg.cellAlpha;
                        if (cfg.band) {
                            st.save(); st.globalAlpha *= 0.45;
                            if (!Rb._lmPixiSuffixBand(live, st, live.x, live.y, live.size + 10, '#cc2288')) {
                                st.beginPath(); st.arc(live.x, live.y, live.size + 10, 0, Math.PI * 2); st.fillStyle = '#cc2288'; st.fill();
                            }
                            st.restore();
                        }
                        if (cfg.shadow) {
                            st.shadowColor = 'rgba(0,0,0,0.5)'; st.shadowBlur = 20; st.shadowOffsetX = 6; st.shadowOffsetY = 8;
                        }
                        if (cfg.jelly && live.points) {
                            if (cfg.contour) {
                                st.lineWidth = 20; st.strokeStyle = live.color;
                                if (!Rb._lmPixiSuffixJelly(live, st, 20, live.color, true, true)) {
                                    Rb._lmPixiSuffixBarrier(live);
                                    st.beginPath();
                                    for (var j2 = 0; j2 < live.points.length; j2++) { var p2 = live.points[j2]; if (j2) st.lineTo(p2.x, p2.y); else st.moveTo(p2.x, p2.y); }
                                    st.closePath(); st.stroke();
                                }
                            } else if (cfg.skin === 'jelly') {
                                /* V1-19: Cell.draw's jelly body with a skin: while the live probe is on, the raster-backed
                                 * fill (confirmed after it is painted), then the skin clipped to the perimeter through
                                 * _lmPixiSuffixJellySkinRaster, so a later special effect can join the same transaction */
                                st.fillStyle = live.color;
                                st.beginPath();
                                for (var j4 = 0; j4 < live.points.length; j4++) { var p4 = live.points[j4]; if (j4) st.lineTo(p4.x, p4.y); else st.moveTo(p4.x, p4.y); }
                                st.closePath();
                                if (Rb._lmPixiJellyRasterProbeEnabled() && Rb._lmPixiSuffixJelly(live, st, 0, live.color, false, true, true)) {
                                    st.fill();
                                    Rb._lmPixiConfirmJellyRasterBody(live, st);
                                } else {
                                    Rb._lmPixiSuffixBarrier(live);
                                    st.fill();
                                }
                                var jr2 = live.size, jlw2 = Math.max(~~(jr2 / 50), 10), jsT: unknown = null;
                                if (Rb._lmPixiJellyRasterProbeEnabled() && Rb._lmPixiRasterTx(live)) {
                                    jsT = Rb._lmPixiSuffixJellySkinRaster(live, st, rawSkin, live.x - jr2 - jlw2, live.y - jr2 - jlw2, 2 * jr2 + 2 * jlw2, 2 * jr2 + 2 * jlw2, jlw2, live.color);
                                }
                                if (!jsT) Rb._lmPixiSuffixBarrier(live);
                                st.save();
                                try {
                                    st.clip();
                                    st.drawImage(rawSkin, live.x - jr2 - jlw2, live.y - jr2 - jlw2, 2 * jr2 + 2 * jlw2, 2 * jr2 + 2 * jlw2);
                                    st.globalCompositeOperation = 'source-over';
                                    st.lineWidth = jlw2; st.strokeStyle = live.color; st.stroke();
                                } finally {
                                    st.restore();
                                    if (jsT) Rb._lmPixiRasterConfirm(jsT, true);
                                }
                            } else {
                                st.fillStyle = live.color;
                                if (!Rb._lmPixiSuffixJelly(live, st, 0, live.color, false, true)) {
                                    Rb._lmPixiSuffixBarrier(live);
                                    st.beginPath();
                                    for (var j3 = 0; j3 < live.points.length; j3++) { var p3 = live.points[j3]; if (j3) st.lineTo(p3.x, p3.y); else st.moveTo(p3.x, p3.y); }
                                    st.closePath(); st.fill();
                                }
                            }
                        } else if (cfg.contour) {
                            st.lineWidth = 20; st.strokeStyle = live.color;
                            if (!Rb._lmPixiSuffixContour(live, st, live.x, live.y, live.size, 20, live.color, true)) {
                                Rb._lmPixiSuffixBarrier(live);
                                st.beginPath(); st.arc(live.x, live.y, live.size, 0, Math.PI * 2); st.stroke();
                            }
                        } else {
                            if (!Rb.cellsColored[live.color]) Rb.preDrawCellsColors(live.color);
                            var bodyTex = Rb.cellsColored[live.color];
                            if (!Rb._lmPixiSuffixBody(live, st, bodyTex, live.x, live.y, live.size, live.color, true)) {
                                Rb._lmPixiSuffixBarrier(live);
                                st.drawImage(bodyTex, live.x - live.size, live.y - live.size, live.size * 2, live.size * 2);
                            }
                        }
                        st.shadowBlur = 0; st.shadowColor = 'rgba(0,0,0,0)'; st.shadowOffsetX = 0; st.shadowOffsetY = 0;
                        if (cfg.skin === 'circle') {
                            if (!Rb._lmPixiSuffixSkin(live, st, circSkin, live.x - live.size, live.y - live.size, live.size * 2, live.size * 2)) {
                                Rb._lmPixiSuffixBarrier(live);
                                st.drawImage(circSkin, live.x - live.size, live.y - live.size, live.size * 2, live.size * 2);
                            }
                        } else if (cfg.skin === 'clipped') {
                            Rb._lmPixiSuffixBarrier(live);
                            st.save();
                            st.beginPath(); st.arc(live.x, live.y, live.size, 0, Math.PI * 2); st.closePath(); st.clip();
                            st.drawImage(rawSkin, live.x - live.size, live.y - live.size, live.size * 2, live.size * 2);
                            st.restore();
                        }
                        if (cfg.ring) {
                            var mr2 = cfg.jelly ? 82 : live.size;
                            if (!Rb._lmPixiSuffixRing(live, st, live.x, live.y, mr2, { player: 1, color: '#00ffaa', width: 6 })) {
                                Rb._lmPixiSuffixBarrier(live);
                                st.beginPath(); st.arc(live.x, live.y, mr2 - 3, 0, Math.PI * 2); st.lineWidth = 6; st.strokeStyle = '#00ffaa'; st.stroke();
                            }
                        }
                        /* V1-19: the special effect (drawImageSpecialSkin: _lmPixiSuffixPaintSpecial, else a barrier) */
                        if (cfg.special && live.drawSpecialSkin) live.drawSpecialSkin(st, live.size);
                        if (cfg.labels) {
                            if (!Rb._lmPixiSuffixLabel(live, st, 'nick', nickPic, -48, -14, 96, 26)) { Rb._lmPixiSuffixBarrier(live); st.drawImage(nickPic, -48, -14, 96, 26); }
                            if (!Rb._lmPixiSuffixLabel(live, st, 'mass', massPic, -36, 18, 72, 22)) { Rb._lmPixiSuffixBarrier(live); st.drawImage(massPic, -36, 18, 72, 22); }
                            if (!Rb._lmPixiSuffixLabel(live, st, 'chat', chatPic, -42, -46, 84, 24)) { Rb._lmPixiSuffixBarrier(live); st.drawImage(chatPic, -42, -46, 84, 24); }
                        }
                        Rb._lmPixiSuffixFinish(live);
                        st.restore();
                    }
                    if (!presentFrame(Rb, P)) presentOk = false;
                }
                var g2 = P.renderer.gl, pb = new Uint8Array(pw * ph * 4);
                g2.readPixels(0, 0, pw, ph, g2.RGBA, g2.UNSIGNED_BYTE, pb);
                var n = 0, bad32 = 0, max = 0, inkA = 0, inkB = 0, blk = 0, blkBad = 0;
                for (var q = 0; q < pb.length; q += 4) {
                    inkA += pc[q + 3]; inkB += pb[q + 3];
                    if (pb[q + 3] <= 16 && pc[q + 3] <= 16) continue;
                    n++;
                    var dv = Math.max(Math.abs(pb[q] - pc[q]), Math.abs(pb[q + 1] - pc[q + 1]), Math.abs(pb[q + 2] - pc[q + 2]), Math.abs(pb[q + 3] - pc[q + 3]));
                    if (dv > max) max = dv;
                    if (dv > 32) bad32++;
                }
                for (var by = 0; by + 4 <= ph; by += 4) for (var bx = 0; bx + 4 <= pw; bx += 4) {
                    var sa = [0, 0, 0, 0], sb = [0, 0, 0, 0];
                    for (var iy = 0; iy < 4; iy++) for (var ix4 = 0; ix4 < 4; ix4++) {
                        var o4 = ((by + iy) * pw + bx + ix4) * 4;
                        for (var ch = 0; ch < 4; ch++) { sa[ch] += pc[o4 + ch]; sb[ch] += pb[o4 + ch]; }
                    }
                    if (sa[3] <= 16 * 8 && sb[3] <= 16 * 8) continue;
                    blk++;
                    if (Math.max(Math.abs(sa[0] - sb[0]), Math.abs(sa[1] - sb[1]), Math.abs(sa[2] - sb[2]), Math.abs(sa[3] - sb[3])) > 16 * 24) blkBad++;
                }
                var out = {
                    ok: !!okScene,
                    nativeBodyMatch: !!(slotRef && slotRef.nativeBodyF === P.frameN),
                    placeholderVisible: !!(slotRef && slotRef.sprite && slotRef.sprite.visible),
                    slotUploads: slotUploads,
                    ink: P.ink || 0,
                    linkFail: P.linkFail || '',
                    pixiGlError: g2.getError(),
                    n: n, bad32: bad32, max: max,
                    inkRatio: inkA ? inkB / inkA : 0,
                    blocks: blk, blocksBad: blkBad, presentOk: presentOk
                };
                try { P.renderer.destroy(); } catch (_e) { }
                host.remove();
                return out;
            } finally {
                window.__glbSkinned = keep;
                if (cfg.special) window.SpecialEffectPlayers = fxKeep;
                if (cfg.probe) { if (srKeep) window.lmSpecialStaticReady = srKeep; else delete window.lmSpecialStaticReady; }
            }
        },
        /* --pixi (PX-B39): the deferred replay of a solid stroke (contour, ring, jelly contour) at a
         * barrier where a later Canvas2D painter left a dash on the context: the real
         * _lmPixiSuffixReplay on a real Canvas2D, every RGBA channel against the same stroke made
         * with a Path2D and no dash (antialiased edges included), and the caller's dash and offset
         * back afterwards. Needs no PixiJS context: the replay is the Canvas fallback */
        pixiStrokeReplay: function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }) {
            var env = makeEnv(defaults, { scale: 1 });
            var owner = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(env) as unknown as { _lmPixiSuffixReplay(tx: unknown): void };
            var rows: Array<{ kind: string; dpr: number; dash: number[]; diff: number; max: number; ink: number; restored: boolean; ok: boolean; err?: string }> = [];
            var make = function (): GlCanvas {
                var c = document.createElement('canvas');
                c.width = 384; c.height = 256;
                return c;
            };
            var points = [72.25, 50.5, 145.75, 39.25, 207.5, 71.75, 226.25, 131.5, 183.5, 189.25, 94.75, 171.5];
            var kinds = ['contour', 'ring', 'jelly'], dprs = [1, 1.5, 2], dashes = [[2, 3], [0, 7, 4, 3], []];
            for (var ki = 0; ki < kinds.length; ki++) {
                for (var di = 0; di < dprs.length; di++) {
                    for (var si = 0; si < dashes.length; si++) {
                        var kind = kinds[ki], dpr = dprs[di], dash = dashes[si];
                        var expected = make(), actual = make();
                        var ec = expected.getContext('2d') as GlDashCtx | null, ac = actual.getContext('2d') as GlDashCtx | null;
                        if (!ec || !ac) return { cases: 0, rows: rows, ok: false, why: 'no Canvas2D' };
                        var s = {
                            a: dpr * 0.75, b: 0, c: 0, d: dpr * 0.75, e: 0.25, f: 0.5,
                            globalAlpha: 0.73, shadowBlur: 0, shadowColor: 'transparent', shadowOffsetX: 0, shadowOffsetY: 0,
                            globalCompositeOperation: 'source-over', filter: 'none', lineWidth: 5.25,
                            lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, imageSmoothingEnabled: true, imageSmoothingQuality: 'low'
                        };
                        var op = {
                            kind: kind, state: s, x: 125.25, y: 100.75, r: 49.5, width: 5.25, color: 'rgba(25,193,240,.79)',
                            pts: new Float64Array(points), count: points.length / 2, isContour: kind === 'jelly'
                        };
                        /* the oracle: the same stroke, solid, made directly */
                        ec.setTransform(s.a, s.b, s.c, s.d, s.e, s.f);
                        ec.globalAlpha = s.globalAlpha;
                        ec.lineWidth = s.lineWidth;
                        ec.strokeStyle = op.color;
                        var p = new Path2D();
                        if (kind === 'jelly') {
                            p.moveTo(points[0], points[1]);
                            for (var k = 2; k < points.length; k += 2) p.lineTo(points[k], points[k + 1]);
                            p.closePath();
                        } else {
                            p.arc(op.x, op.y, kind === 'ring' ? op.r - op.width * 0.5 : op.r, 0, Math.PI * 2);
                        }
                        ec.stroke(p);
                        /* the replay at a later fallback barrier: a dash and its offset left on the context */
                        ac.setTransform(s.a, s.b, s.c, s.d, s.e, s.f);
                        ac.setLineDash(dash);
                        ac.lineDashOffset = 11;
                        var before = ac.getLineDash(), err = '';
                        try {
                            owner._lmPixiSuffixReplay({ S: { ctx: ac, sprite: {} }, ops: [op] });
                        } catch (e) {
                            err = String(e && (e as Error).message || e);
                        }
                        var a = ac.getImageData(0, 0, actual.width, actual.height).data;
                        var ed = ec.getImageData(0, 0, expected.width, expected.height).data;
                        var diff = 0, ink = 0, max = 0;
                        for (var q = 0; q < a.length; q++) {
                            var dq = Math.abs(a[q] - ed[q]);
                            if (dq) diff++;
                            if (dq > max) max = dq;
                            if ((q & 3) === 3 && ed[q]) ink++;
                        }
                        var restored = ac.lineDashOffset === 11 && JSON.stringify(ac.getLineDash()) === JSON.stringify(before);
                        var row: { kind: string; dpr: number; dash: number[]; diff: number; max: number; ink: number; restored: boolean; ok: boolean; err?: string } =
                            { kind: kind, dpr: dpr, dash: dash, diff: diff, max: max, ink: ink, restored: restored, ok: !err && diff === 0 && ink > 0 && restored };
                        if (err) row.err = err;
                        rows.push(row);
                    }
                }
            }
            return { cases: rows.length, rows: rows, ok: rows.length === 27 && rows.every(function (x) { return x.ok; }) };
        },
        /* --pixi (V1-14): a live cell with a video skin on the working copy's PixiJS scene. First the
         * video has no frame yet (pending: _lmPixiVideoLayer -1, videoIncomplete): the frames stay on
         * PixiJS (C3: the cell in a slot of its own, not the whole frame to Canvas2D). Then the video
         * has its frame (a canvas stream): the uploaded picture against Canvas2D (the bodies, the frame
         * stretched over its cell and clipped to it, as Cell.draw draws a video skin) */
        pixiVideoSkin: async function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg): Promise<PixiVideoRes> {
            var url = 'https://skins.test/live.webm', s = cfg.scale || 1;
            var fc = document.createElement('canvas');
            fc.width = 320; fc.height = 160;
            var fcx = fc.getContext('2d');
            fcx.fillStyle = '#d4a521'; fcx.fillRect(0, 0, 320, 160);
            fcx.fillStyle = '#1530f0'; fcx.fillRect(0, 0, 160, 64);
            fcx.fillStyle = '#30ff90'; fcx.fillRect(208, 48, 112, 112);
            var stream = fc.captureStream(0), video = document.createElement('video'), pending = document.createElement('video');
            video.muted = true; video.playsInline = true; video.srcObject = stream;
            var keepCv = window.checkVideos, keep = window.__glbSkinned;
            window.checkVideos = function () { };
            window.__glbSkinned = {};
            var host = document.createElement('div');
            document.body.appendChild(host);
            try {
                var play = video.play(); stream.getVideoTracks()[0].requestFrame();
                await Promise.race([play, new Promise<never>((_, reject) => setTimeout(() => reject(Error('local video frame timeout')), 4000))]);
                video.pause();
                var vcfg = Object.assign({}, cfg, { map: Object.assign({ showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: false, jellyPhisycs: false,
                    videoSkins: true, videoDestorted: false, customSkins: true }, cfg.map || {}) });
                var mkCells = function (env: GlEnv): GlPageCell[] {
                    return makeCells(env, [
                        { id: 1, x: -260, y: -40, size: 150, isVirus: false, maxPointRad: 150, pts: [], color: '#2266cc' },
                        { id: 2, x: 0, y: 0, size: 180, isVirus: false, maxPointRad: 180, pts: [], color: '#ff5522', nick: 'VideoNick' },
                        { id: 3, x: 250, y: 60, size: 120, isVirus: false, maxPointRad: 120, pts: [], color: '#33aa55' }]);
                };
                /* Canvas2D: premultiplied, rows as readPixels */
                var envC = makeEnv(defaults, vcfg), Rc = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(envC);
                Rc.cellsColored = {};
                var cc = document.createElement('canvas');
                cc.width = W; cc.height = H;
                var xc = cc.getContext('2d');
                xc.setTransform(s, 0, 0, s, W / 2, H / 2);
                mkCells(envC).forEach(function (c) {
                    if (!Rc.cellsColored[c.color]) Rc.preDrawCellsColors(c.color);
                    xc.drawImage(Rc.cellsColored[c.color], c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
                    if (!c.targetNick) return;
                    xc.save();
                    xc.beginPath(); xc.arc(c.x, c.y, c.size, 0, Math.PI * 2); xc.clip();
                    xc.drawImage(video, c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
                    xc.restore();
                });
                var id2 = xc.getImageData(0, 0, W, H).data, pc = new Uint8Array(W * H * 4);
                for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
                    var si = (yy * W + xx) * 4, di = ((H - 1 - yy) * W + xx) * 4, a2 = id2[si + 3];
                    pc[di] = Math.round(id2[si] * a2 / 255); pc[di + 1] = Math.round(id2[si + 1] * a2 / 255); pc[di + 2] = Math.round(id2[si + 2] * a2 / 255); pc[di + 3] = a2;
                }
                /* PixiJS: the video pending for three frames, then ready */
                var envP = makeEnv(defaults, vcfg);
                envP.window.PIXI = window.PIXI;
                envP.application.customSkinsMap['VideoNick'] = url;
                var players: Record<string, GlVideo> = {};
                players[url] = pending;
                envP.window.videoSkinPlayer = players;
                var Rb = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(envP);
                var mainCanvas = document.createElement('canvas');
                mainCanvas.width = W; mainCanvas.height = H;
                host.appendChild(mainCanvas);
                Rb.canvas = mainCanvas; Rb.canvasWidth = W; Rb.canvasHeight = H; Rb.dpr = 1;
                Rb.scale = s; Rb.camX = 0; Rb.camY = 0; Rb._skinHalf = false; Rb.cellsColored = {};
                if (!Rb._lmPixiSetCanvas!()) return { why: 'no PixiJS canvas' };
                await Rb._lmPixiStart();
                var P = Rb._lmPixi;
                if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
                /* the page's stack, as the renderer's setup and the PixiJS adoption leave it (the ordered
                 * retry of a pending video runs the scene gate again, which asks for them) */
                var ovl = document.createElement('canvas');
                ovl.width = W; ovl.height = H;
                host.appendChild(ovl);
                Rb.glCanvas = P.canvas!; Rb.overlayCanvas = ovl; Rb.overlayCtx = ovl.getContext('2d');
                /* renderFrame's main context with the world transform (an ordered frame's slots read it) */
                Rb.ctx = mainCanvas.getContext('2d');
                Rb.ctx.setTransform(s, 0, 0, s, W / 2, H / 2);
                var cells = mkCells(envP);
                var presentOk = true;
                var frame = function (): boolean {
                    Rb._glSkinFrame = (Rb._glSkinFrame || 0) + 1;
                    Rb._lmPixiFrameStart();
                    var ok = Rb.drawPixiCellScene(cells);
                    if (!presentFrame(Rb, P)) presentOk = false;
                    return ok;
                };
                var tick = function (): Promise<void> { return new Promise<void>(function (d) { setTimeout(d, 20); }); };
                var pendingOk = 0, readyOk = 0, lastOk = false, k: number;
                for (k = 0; k < 3; k++) { if (frame()) pendingOk++; await tick(); }
                players[url] = video;
                /* (the last frame read before the task ends: the drawing buffer is not preserved) */
                for (k = 0; k < 12; k++) { if (k) await tick(); lastOk = frame(); if (lastOk) readyOk++; }
                var g2 = P.renderer.gl, pb = new Uint8Array(W * H * 4);
                g2.readPixels(0, 0, W, H, g2.RGBA, g2.UNSIGNED_BYTE, pb);
                var n = 0, bad32 = 0, max = 0, inkA = 0, inkB = 0;
                for (var q = 0; q < pb.length; q += 4) {
                    inkA += pc[q + 3]; inkB += pb[q + 3];
                    if (pb[q + 3] <= 16 && pc[q + 3] <= 16) continue;
                    n++;
                    var dv = Math.max(Math.abs(pb[q] - pc[q]), Math.abs(pb[q + 1] - pc[q + 1]), Math.abs(pb[q + 2] - pc[q + 2]), Math.abs(pb[q + 3] - pc[q + 3]));
                    if (dv > max) max = dv;
                    if (dv > 32) bad32++;
                }
                var res: PixiVideoRes = { pendingOk: pendingOk, pendingFrames: 3, readyOk: readyOk, readyFrames: 12, lastOk: lastOk, n: n, bad32: bad32, max: max,
                    inkRatio: inkA ? inkB / inkA : 0, pixiGlError: g2.getError(), linkFail: P.linkFail || '', presentOk: presentOk };
                try { P.renderer.destroy(); } catch (_e) { }
                return res;
            } finally {
                stream.getTracks().forEach(function (t) { t.stop(); });
                video.srcObject = null;
                if (keepCv) window.checkVideos = keepCv; else delete window.checkVideos;
                window.__glbSkinned = keep;
                host.remove();
            }
        },
        /* --pixi (P9): Full Map on and off in rounds on the PixiJS
         * scene: on, 1500 new cells over the whole map (600 nicks and 300 skins never seen before, mass
         * texts changing) and 10000 food for 30 frames, every other round in the ordered mode (transparent
         * cells); off, the 30 own cells for 60 frames. After every round the live GL objects of PixiJS's
         * context (textures, buffers, vertex arrays, framebuffers, renderbuffers), the meshes and canvases
         * of the LM pools, the label atlas, the skin arrays and caches are counted */
        pixiFullMap: async function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
            var keep = window.__glbSkinned, fxKeep = window.SpecialEffectPlayers, fxMap: Record<string, string> = Object.create(null);
            /* V1-20 (cfg.specials): six special effects on 60 new cells a round, painted into their
             * slots in the ordered rounds; cfg.probe: the special pictures count as ready (the live suffix route is on from _lmPixiBuild, C2) */
            var FX = ['Gladiator;Hat', 'King;Mask', 'Hat;Smoke', 'Hero1;Heart', 'BabyBoss;Smoke', 'Splash;SantaHat'], fxCells: GlPageCell[] = [], specialN = 0;
            if (cfg.specials) window.SpecialEffectPlayers = fxMap;
            var srKeep = window.lmSpecialStaticReady;
            if (cfg.probe) window.lmSpecialStaticReady = function () { return true; };
            window.__glbSkinned = {};
            var env = makeEnv(defaults, cfg);
            env.window.PIXI = window.PIXI;
            var R = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(env);
            var host = document.createElement('div');
            document.body.appendChild(host);
            var mainCanvas = document.createElement('canvas');
            mainCanvas.width = W; mainCanvas.height = H;
            host.appendChild(mainCanvas);
            R.canvas = mainCanvas;
            R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
            R._skinHalf = false;
            try {
                if (!R._lmPixiSetCanvas!()) return { why: 'no PixiJS canvas' };
                await R._lmPixiStart();
                var P = R._lmPixi;
                if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
                /* C2: the live suffix route is on from _lmPixiBuild in every round */
                if (P.liveJellyRasterProbe !== true || P.liveJellyNativeProbe !== true) return { why: 'the live suffix route is not on after _lmPixiBuild (C2)' };
                if (cfg.specials) R._frameSeconds = 30;
                var g = P.renderer.gl, live: Record<string, Set<unknown>> = {};
                /* the live GL objects of the context: every create adds, every delete removes */
                ['Texture', 'Buffer', 'VertexArray', 'Framebuffer', 'Renderbuffer'].forEach(function (k) {
                    var set = live[k] = new Set<unknown>();
                    var cr = (g['create' + k] as () => unknown).bind(g);
                    var dl = (g['delete' + k] as (o: unknown) => void).bind(g);
                    g['create' + k] = function () { var o = cr(); if (o) set.add(o); return o; };
                    g['delete' + k] = function (o: unknown) { set.delete(o); return dl(o); };
                });
                var rnd = (function (a: number) { return function (): number { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })(12345);
                var pos: Array<[number, number, number]> = [], fpos: Array<[number, number]> = [];
                for (var i = 0; i < 1500; i++) pos.push([(rnd() * 2 - 1) * 6900, (rnd() * 2 - 1) * 6900, 40 + Math.pow(rnd(), 3) * 500]);
                for (i = 0; i < 10000; i++) fpos.push([(rnd() * 2 - 1) * 7000, (rnd() * 2 - 1) * 7000]);
                var COL = ['#ff4040', '#40a0ff', '#50dc78', '#ffc828', '#be5aff', '#ff8228'];
                var cell = function (id: number, x: number, y: number, size: number, nick: string): GlPageCell {
                    return { id: id, x: x, y: y, size: size, isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, points: [], color: COL[id % 6],
                        targetNick: nick, skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, isInView: function () { return true; }, lmChatLine: function () { return null; }, lmTeamNickHidden: function () { return false; } };
                };
                var own: GlPageCell[] = [];
                for (i = 0; i < 30; i++) own.push(cell(i + 1, (i % 6) * 150 - 400, Math.floor(i / 6) * 150 - 300, 60 + i * 3, 'own' + (i % 20)));
                var food = fpos.map(function (p, k) { return { id: 900000 + k, x: p[0], y: p[1], size: 10, isFood: true, color: COL[k % 6], invisible: false, removed: false }; });
                var presentOk = true;
                var framePass = function (cells: GlPageCell[], fm: boolean, ord: boolean): boolean {
                    R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                    R._lmPixiFrameStart();
                    R.scale = fm ? 0.13 : 0.35; R.camX = 0; R.camY = 0;
                    env.LM.cells = cells;
                    env.defaultmapsettings['transparentCells'] = !!ord;
                    env.defaultSettings['cellsAlpha'] = ord ? 0.6 : 1;
                    R._lmPxOrd = !!ord;
                    var ok: boolean;
                    /* (the slots are the ordered mode's: the cells marked only there; their boxes from the
                     * main canvas's transform, as renderFrame leaves it) */
                    if (ord && fxCells.length) {
                        R.ctx = mainCanvas.getContext('2d');
                        R.ctx.setTransform(R.scale, 0, 0, R.scale, W / 2, H / 2);
                        fxCells.forEach(function (c) { c._lmFgLab = R._glSkinFrame; });
                    }
                    try { ok = R.drawPixiCellScene(cells); } finally { R._lmPxOrd = false; }
                    /* V1-20: Cell.draw's special effect into each special cell's slot */
                    if (ok && ord) fxCells.forEach(function (c) {
                        var x = R._lmPixiSlotOf(c);
                        if (!x) return;
                        x.save();
                        try { c.drawSpecialSkin!(x, c.size); } finally { x.restore(); }
                        R._lmPixiSuffixFinish(c);
                        specialN++;
                    });
                    if (fm) R.drawPixiFood(food);
                    if (!presentFrame(R, P)) presentOk = false;
                    for (var c = 0; c < cells.length; c++) cells[c].mass++;
                    return ok;
                };
                var count = function () {
                    var n = function (a: unknown[] | undefined): number { return a ? a.length : 0; }, fxm = 0;
                    (P!.fx || []).forEach(function (L) { for (var k in L.pools) fxm += L.pools[k].length; fxm += L.tgt.segs.length + L.groups.length; });
                    var a = R._lmTextAtlas, ok = true, keys = 0;
                    for (var k in R.glSkinMap) { var l = R.glSkinMap[k]!; if (l < 0) continue; keys++; var o = R._glSkinLayers && R._glSkinLayers.owner[l]; if (!o || o.keys.indexOf(k) < 0) ok = false; }
                    return { tex: live['Texture'].size, buf: live['Buffer'].size, vao: live['VertexArray'].size, fb: live['Framebuffer'].size, rb: live['Renderbuffer'].size,
                        managed: P!.renderer.texture.managedTextures ? P!.renderer.texture.managedTextures.length : -1,
                        meshes: n(P!.textSegs) + n(P!.ordSegs) + n(P!.ordSh) + n(P!.ringOne) + fxm, slots: n(P!.slots), banks: a ? a.banks.length : 0, pages: a ? a.layers : 0,
                        nicks: R.glTextCache.size, mass: R._lmMassTex ? R._lmMassTex.size : 0, skinArrays: (R.glSkinArray ? 1 : 0) + (R.glSkinArray2 ? 1 : 0), skinKeys: keys, skinOk: ok,
                        /* the body runs of the last ordered frame (_lmPixiOrdEmit) */
                        runs: R._lmPxO ? R._lmPxO.segN : 0 };
                };
                var on: Array<ReturnType<typeof count>> = [], off: Array<ReturnType<typeof count>> = [], drawn = 0, frames = 0, nodes: GlCanvas[] = [];
                for (var r = 0; r < (cfg.rounds || 0); r++) {
                    var fm = own.slice();
                    for (i = 0; i < 1500; i++) {
                        var nk = 'r' + r + 'p' + (i % 600), url = 'https://skins.test/r' + r + 's' + (i % 300) + '.png';
                        fm.push(cell(100000 * (r + 1) + i, pos[i][0], pos[i][1], pos[i][2], nk));
                        if (!env.application.customSkinsCache[url]) {
                            var cv = nodes[i % 300] || (nodes[i % 300] = document.createElement('canvas'));
                            cv.width = cv.height = 64;
                            var x = cv.getContext('2d');
                            x.fillStyle = COL[(i + r) % 6]; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.fillRect(16, 16, 32, 32);
                            var copy = document.createElement('canvas');
                            copy.width = copy.height = 64;
                            copy.getContext('2d').drawImage(cv, 0, 0);
                            env.application.customSkinsCache[url] = copy;
                        }
                        env.application.customSkinsMap[nk] = url;
                    }
                    fxCells = cfg.specials ? fm.slice(30, 90) : [];
                    if (fxCells.length) liveSpecials(env.window, R, fxMap, fxCells, FX);
                    /* (a task between frames: the skin upload queue runs as in the page) */
                    for (var q = 0; q < 30; q++) { frames++; if (framePass(fm, true, r % 2 === 1)) drawn++; await new Promise<void>(function (d) { setTimeout(d, 0); }); }
                    on.push(count());
                    /* the skins of the round are forgotten by the page (new ones next round) */
                    env.application.customSkinsCache = {};
                    fxCells = [];
                    for (q = 0; q < 60; q++) { frames++; if (framePass(own, false, false)) drawn++; await new Promise<void>(function (d) { setTimeout(d, 0); }); }
                    off.push(count());
                }
                var ge = g.getError();
                try { P.renderer.destroy(); } catch (_e) { }
                return { on: on, off: off, drawn: drawn, frames: frames, ordFrames: P.ordFrames || 0, glError: ge, specialN: specialN, linkFail: P.linkFail || '', presentOk: presentOk };
            } finally {
                window.__glbSkinned = keep;
                if (cfg.specials) window.SpecialEffectPlayers = fxKeep;
                if (cfg.probe) { if (srKeep) window.lmSpecialStaticReady = srKeep; else delete window.lmSpecialStaticReady; }
                host.remove();
            }
        },
        /* --pixi: the grid and the food on gridGl of the frozen reference (refSrc: drawWebGLGridShader,
         * drawFoodWebGL) and on the working copy's PixiJS layers (drawPixiGrid, drawPixiFood), premultiplied
         * (cfg.foodColors: the food colours, default six hex colours) */
        pixiWorldCompare: async function (refSrc: string, newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
            var seed = 12345, rnd = function (): number { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
            var cols = cfg.foodColors || ['#ff3b3b', '#33ff66', '#3388ff', '#ffcc00', '#cc33ff', '#00e5ff'], food: Array<Record<string, unknown>> = [];
            for (var i = 0; i < 3000; i++) food.push({ id: i + 1, x: (rnd() - 0.5) * 6000, y: (rnd() - 0.5) * 3400, size: 10 + rnd() * 3, color: cols[i % cols.length], invisible: false, isFood: true });
            var mk = function (src: string) {
                var env = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: true, rainbowFood: true }, cfg.map || {}) }));
                env.window.PIXI = window.PIXI;
                env.LM.mapMinX = -7071; env.LM.mapMinY = -7071; env.LM.mapMaxX = 7071; env.LM.mapMaxY = 7071;
                var R = ((0, eval)('(' + src + ')') as (e: GlEnv) => GlRenderer)(env);
                var host = document.createElement('div');
                document.body.appendChild(host);
                var mainCanvas = document.createElement('canvas');
                mainCanvas.width = W; mainCanvas.height = H;
                host.appendChild(mainCanvas);
                R.canvas = mainCanvas;
                R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
                R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
                return { R: R, env: env, host: host };
            };
            var A = mk(refSrc), Ra = A.R;
            Ra.initGridWebGL();
            if (!Ra.gridGl || !Ra.ensureLegendWorldMapMaterialWebGL()) return { why: 'no gridGl / food program' };
            Ra.gridCanvas.width = W; Ra.gridCanvas.height = H;
            Ra._lmGlViewport(Ra.gridGl, W, H);
            var noGrid = !!(cfg.map && cfg.map['showGrid'] === false);
            /* rings: helper rings (solid, dashed, threat alpha) between the grid and the food, as drawHelpers */
            var ringRecs: Array<Record<string, unknown>> = [];
            for (var ri = 0; ri < 60; ri++) ringRecs.push({ x: (rnd() - 0.5) * 5000, y: (rnd() - 0.5) * 3000, size: 60 + rnd() * 300, threatLevel: ri % 3, motionConfidence: 0.5 });
            var rings = function (R: GlRenderer): boolean {
                if (!cfg.rings) return true;
                /* the working copy's names, else the frozen reference's (before POSTR-RETIRE-A) */
                var solid = R.drawPixiRingsBatch || R.drawWebGLRingsBatch, dashed = R.drawPixiDashedRingsBatch || R.drawWebGLDashedRingsBatch;
                return solid.call(R, ringRecs.slice(0, 30), 0, '#ff4040', 0.75, 1, 4) && dashed.call(R, ringRecs.slice(30), 0, '#40c0ff', 0.6, 1.5, 8) &&
                    solid.call(R, ringRecs, 10, '#ffffff', 0.4, 1, 6, true);
            };
            var okG = (noGrid || Ra.drawWebGLGridShader()) && rings(Ra), okF = !!cfg.nofood || Ra.drawFoodWebGL(food);
            var g = Ra.gridGl, pa = new Uint8Array(W * H * 4);
            g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, pa);
            /* (gridGl is premultiplied: the page composites what it holds) */
            var B = mk(newSrc), Rb = B.R;
            if (!Rb._lmPixiSetCanvas!()) return { why: 'no PixiJS canvas' };
            await Rb._lmPixiStart();
            var P = Rb._lmPixi;
            if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
            /* ringRtAt: the helper ring pixels (canvases) from which they go through the render texture */
            if (cfg.ringRtAt !== undefined) Rb._lmPixiRingRtAt = cfg.ringRtAt;
            /* two frames in a row, the second one read (it must look as the first: the sprite of
             * these layers once flipped back every other frame) */
            var okG2 = false, okF2 = false, presentOk = true;
            for (var fr = 0; fr < 2; fr++) {
                Rb._lmPixiFrameStart();
                okG2 = (noGrid || Rb.drawPixiGrid()) && rings(Rb);
                okF2 = !!cfg.nofood || Rb.drawPixiFood(food);
                if (!presentFrame(Rb, P)) presentOk = false;
            }
            var g2 = P.renderer.gl, pb = new Uint8Array(W * H * 4);
            g2.readPixels(0, 0, W, H, g2.RGBA, g2.UNSIGNED_BYTE, pb);
            /* the Canvas2D reference (drawGrid, drawCachedFood) in GL row order, premultiplied */
            var C = mk(newSrc), Rc = C.R, c2 = document.createElement('canvas');
            c2.width = W; c2.height = H;
            var x2 = c2.getContext('2d'), s2 = cfg.scale;
            x2.setTransform(s2, 0, 0, s2, W / 2 - Rc.camX * s2, H / 2 - Rc.camY * s2);
            if (!noGrid) Rc.drawGrid(x2);
            x2.setTransform(s2, 0, 0, s2, W / 2 - Rc.camX * s2, H / 2 - Rc.camY * s2);
            if (!cfg.nofood) Rc.drawCachedFood(x2, food, s2);
            var id2 = x2.getImageData(0, 0, W, H).data, pc = new Uint8Array(W * H * 4);
            for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
                var si = (yy * W + xx) * 4, di = ((H - 1 - yy) * W + xx) * 4, a2 = id2[si + 3];
                pc[di] = Math.round(id2[si] * a2 / 255); pc[di + 1] = Math.round(id2[si + 1] * a2 / 255); pc[di + 2] = Math.round(id2[si + 2] * a2 / 255); pc[di + 3] = a2;
            }
            C.host.remove();
            /* pixels with alpha > 32 in either picture, and how many of them differ by more than 8 */
            var cmp = function (u: Uint8Array, v: Uint8Array) {
                var n = 0, bad = 0, max = 0;
                for (var q = 0; q < u.length; q += 4) {
                    if (u[q + 3] <= 32 && v[q + 3] <= 32) continue;
                    n++;
                    var d = Math.max(Math.abs(u[q] - v[q]), Math.abs(u[q + 1] - v[q + 1]), Math.abs(u[q + 2] - v[q + 2]), Math.abs(u[q + 3] - v[q + 3]));
                    if (d > max) max = d;
                    if (d > 8) bad++;
                }
                return { n: n, bad: bad, max: max };
            };
            var c1 = cmp(pa, pb), cg = cmp(pa, pc), cp = cmp(pb, pc);
            var res: {
                ok: boolean; okParts: boolean[]; n: number; bad: number; max: number;
                gl2d: { n: number; bad: number; max: number }; pixi2d: { n: number; bad: number; max: number };
                glError: number; pixiGlError: number; rtFrames: number; msaa: boolean; ringViaRT: boolean; presentOk: boolean;
                pngGl?: string; pngPixi?: string;
            } = {
                ok: okG && okF && okG2 && okF2, okParts: [okG, okF, okG2, okF2], n: c1.n, bad: c1.bad, max: c1.max, gl2d: cg, pixi2d: cp, glError: g.getError(), pixiGlError: g2.getError(),
                rtFrames: P.gridRTFrames || 0, msaa: !!P.msaa, ringViaRT: P.ringPx > (Rb._lmPixiRingRtAt || 0) * W * H, presentOk: presentOk
            };
            if (cfg.dump) { res.pngGl = png(pa); res.pngPixi = png(pb); }
            try { P.renderer.destroy(); } catch (_e) { }
            g.getExtension('WEBGL_lose_context').loseContext();
            A.host.remove(); B.host.remove();
            return res;
        },
        /* --pixi (P5 / P8): what Canvas2D draws around the cells, drawn by the real drawing code once on a
         * Canvas2D canvas (the reference, as #canvas / the overlay show it) and once on the PixiJS
         * stand-in context of render-pixi-fx.js (scene: the source of a function (ctx, R, LM, kind)) */
        pixiFxCompare: async function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg, sceneSrc: string) {
            var dp = cfg.dpr || 1, pw = W * dp, ph = H * dp;
            var scene = (0, eval)('(' + sceneSrc + ')') as (ctx: GlCanvas2D, R: GlRenderer, LM: GlEnv['LM'], kind: string, app: GlEnv['application'], win: GlWindow) => void;
            var fixture: GlVideo | null = null, fixtureStream: GlMediaStream | null = null, fixturePaint: ((col: string) => void) | null = null, rawImage: GlImg | null = null;
            if (cfg.imageFixture) {
                var ic = document.createElement('canvas'); ic.width = 320; ic.height = 160;
                var ix = ic.getContext('2d'); ix.fillStyle = 'rgba(220,70,30,.8)'; ix.fillRect(0, 0, 320, 160); ix.fillStyle = '#1530f0'; ix.fillRect(0, 0, 150, 80);
                var ri = new Image(); ri.src = ic.toDataURL('image/png'); await ri.decode(); ri.width = 80; ri.height = 40; rawImage = ri;
            }
            if (cfg.videoFixture) {
                var fc = document.createElement('canvas');
                fc.width = cfg.videoFixture === 'portrait' ? 160 : 320; fc.height = cfg.videoFixture === 'portrait' ? 320 : 160;
                var fx = fc.getContext('2d');
                fixturePaint = function (col: string): void {
                    fx.fillStyle = col; fx.fillRect(0, 0, fc.width, fc.height);
                    fx.fillStyle = '#1530f0'; fx.fillRect(0, 0, fc.width * .5, fc.height * .4);
                    fx.fillStyle = '#30ff90'; fx.fillRect(fc.width * .65, fc.height * .3, fc.width * .35, fc.height * .7);
                };
                fixturePaint('#d4a521');
                fixtureStream = fc.captureStream(0); fixture = document.createElement('video'); fixture.muted = true; fixture.playsInline = true;
                fixture.srcObject = fixtureStream;
                var play = fixture.play(); fixtureStream.getVideoTracks()[0].requestFrame();
                await Promise.race([play, new Promise<never>((_, reject) => setTimeout(() => reject(Error('local video frame timeout')), 4000))]);
                fixture.pause();
            }
            try {
                var mk = function () {
                    var env = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: false }, cfg.map || {}) }));
                    env.window.PIXI = window.PIXI;
                    if (fixture) env.window.videoSkinPlayer = { 'fixture.webm': fixture };
                    if (rawImage) env.window._testRawImage = rawImage;
                    env.LM.mapMinX = -7071; env.LM.mapMinY = -7071; env.LM.mapMaxX = 7071; env.LM.mapMaxY = 7071; env.LM.mapOffsetFixed = true;
                    var R = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(env);
                    var host = document.createElement('div');
                    document.body.appendChild(host);
                    var mainCanvas = document.createElement('canvas');
                    mainCanvas.width = pw; mainCanvas.height = ph;
                    host.appendChild(mainCanvas);
                    R.canvas = mainCanvas;
                    R.canvasWidth = W; R.canvasHeight = H; R.dpr = dp; env.window.LM_DPR = dp;
                    R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
                    R._elMapPointA = { x: 0, y: 0 }; R._elMapPointB = { x: 0, y: 0 }; R._elMapScratch = { x: 0, y: 0 };
                    return { R: R, env: env, host: host };
                };
                /* the Canvas2D reference, premultiplied, in GL row order */
                var C = mk(), c2 = document.createElement('canvas');
                c2.width = pw; c2.height = ph;
                var x2 = c2.getContext('2d'), s2 = cfg.scale;
                C.R._textCanvas = document.createElement('canvas');
                C.R._textCtx = C.R._textCanvas.getContext('2d');
                x2.setTransform(s2 * dp, 0, 0, s2 * dp, pw / 2 - C.R.camX * s2 * dp, ph / 2 - C.R.camY * s2 * dp);
                C.R.ctx = x2;
                scene(x2, C.R, C.env.LM, '2d', C.env.application, C.env.window);
                C.R.ctx = null;
                var id2 = x2.getImageData(0, 0, pw, ph).data, pc = new Uint8Array(pw * ph * 4);
                for (var yy = 0; yy < ph; yy++) for (var xx = 0; xx < pw; xx++) {
                    var si = (yy * pw + xx) * 4, di = ((ph - 1 - yy) * pw + xx) * 4, a2 = id2[si + 3];
                    pc[di] = Math.round(id2[si] * a2 / 255); pc[di + 1] = Math.round(id2[si + 1] * a2 / 255); pc[di + 2] = Math.round(id2[si + 2] * a2 / 255); pc[di + 3] = a2;
                }
                C.host.remove();
                var B = mk(), Rb = B.R;
                if (!Rb._lmPixiSetCanvas!()) return { why: 'no PixiJS canvas' };
                await Rb._lmPixiStart();
                var P = Rb._lmPixi;
                if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
                /* PX-12D: what the stand-in leaves out, counted by reason */
                var missBy: Record<string, number> = P.fxMissBy = {}, presentOk = true;
                var draw = function (): boolean {
                    Rb._glSkinFrame = (Rb._glSkinFrame || 0) + 1;
                    Rb._lmPixiFrameStart();
                    var c = Rb._lmPixiCtxFor(cfg.layer || 1);
                    if (!c) return false;
                    var prevCtx = Rb.ctx;
                    Rb.ctx = cfg.route ? Rb.canvas!.getContext('2d') : c;
                    if (cfg.route && Rb.ctx) {
                        Rb.ctx.setTransform(1, 0, 0, 1, 0, 0); Rb.ctx.clearRect(0, 0, pw, ph);
                        Rb.ctx.setTransform(s2 * dp, 0, 0, s2 * dp, pw / 2 - Rb.camX * s2 * dp, ph / 2 - Rb.camY * s2 * dp);
                    }
                    try { scene(c, Rb, B.env.LM, 'pixi', B.env.application, B.env.window); } finally { Rb.ctx = prevCtx; }
                    Rb._lmPixiFxClose();
                    if (P!.rawGl) { P!.renderer.resetState(); P!.rawGl = false; }
                    if (!presentFrame(Rb, P)) presentOk = false;
                    return true;
                };
                /* Change a real decoded frame without changing the source identity.
                 * The second draw must upload the new frame, not reuse stale video pixels. */
                async function changeFixture(col: string): Promise<void> {
                    var old = fixture!.currentTime;
                    var ready = new Promise<void>(resolve => fixture!.requestVideoFrameCallback(resolve));
                    var playing = fixture!.play();
                    fixturePaint!(col); fixtureStream!.getVideoTracks()[0].requestFrame();
                    await Promise.race([Promise.all([playing, ready]), new Promise<never>((_, reject) => setTimeout(() => reject(Error('video refresh timeout')), 4000))]);
                    fixture!.pause();
                    if (fixture!.currentTime === old) throw Error('video frame did not advance');
                }
                if (cfg.videoRefresh) await changeFixture('#d020b0');
                /* twice: the label atlas uploads of the first frame are in place for the second
                 * (a scene that throws on the stand-in, as one rejected there, fails its case) */
                var ok = false;
                try {
                    draw();
                    if (cfg.videoRefresh) await changeFixture('#d4a521');
                    ok = draw();
                } catch (e: unknown) {
                    try { P.renderer.destroy(); } catch (_e) { }
                    B.host.remove();
                    return { why: 'the scene threw on PixiJS: ' + (e instanceof Error ? e.message : String(e)), presentOk: presentOk };
                }
                var g2 = P.renderer.gl, pb = new Uint8Array(pw * ph * 4);
                g2.readPixels(0, 0, pw, ph, g2.RGBA, g2.UNSIGNED_BYTE, pb);
                var n = 0, bad8 = 0, bad32 = 0, max = 0, sum = 0;
                var lit = cfg.litMin || 32;
                for (var q = 0; q < pb.length; q += 4) {
                    if (pb[q + 3] <= lit && pc[q + 3] <= lit) continue;
                    n++;
                    var d = Math.max(Math.abs(pb[q] - pc[q]), Math.abs(pb[q + 1] - pc[q + 1]), Math.abs(pb[q + 2] - pc[q + 2]), Math.abs(pb[q + 3] - pc[q + 3]));
                    if (d > max) max = d;
                    sum += d;
                    if (d > 8) bad8++;
                    if (d > 32) bad32++;
                }
                /* labels (atlas rasters, resampled as in the WebGL label pass, against glyphs Canvas2D
                 * draws at the transformed size): their ink, and the two pictures in 4 x 4 pixel blocks
                 * (block means): glyph edges average out, a label out of place does not */
                var ink = [0, 0], blk = 0, blkBad = 0;
                for (var q2 = 0; q2 < pb.length; q2 += 4) { ink[0] += pc[q2 + 3]; ink[1] += pb[q2 + 3]; }
                for (var by = 0; by + 4 <= ph; by += 4) for (var bx = 0; bx + 4 <= pw; bx += 4) {
                    var sa = [0, 0, 0, 0], sb = [0, 0, 0, 0];
                    for (var iy = 0; iy < 4; iy++) for (var ix4 = 0; ix4 < 4; ix4++) {
                        var o4 = ((by + iy) * pw + bx + ix4) * 4;
                        for (var ch = 0; ch < 4; ch++) { sa[ch] += pc[o4 + ch]; sb[ch] += pb[o4 + ch]; }
                    }
                    if (sa[3] <= 16 * 8 && sb[3] <= 16 * 8) continue;
                    blk++;
                    if (Math.max(Math.abs(sa[0] - sb[0]), Math.abs(sa[1] - sb[1]), Math.abs(sa[2] - sb[2]), Math.abs(sa[3] - sb[3])) > 16 * 24) blkBad++;
                }
                var res: {
                    ok: boolean; n: number; bad8: number; bad32: number; max: number; mean: number; inkRatio: number;
                    blocks: number; blocksBad: number; miss: number; missWhy: string; ink: number; linkFail: string; pixiGlError: number; presentOk: boolean;
                    pngGl?: string; pngPixi?: string;
                } = { ok: ok, n: n, bad8: bad8, bad32: bad32, max: max, mean: n ? sum / n : 0, inkRatio: ink[0] ? ink[1] / ink[0] : 0,
                    blocks: blk, blocksBad: blkBad, miss: P.fxMiss || 0, missWhy: Object.keys(missBy).map((k) => k + ' x' + missBy[k]).join(', ') || P.fxMissWhy || '', ink: P.ink || 0, linkFail: P.linkFail || '', pixiGlError: g2.getError(), presentOk: presentOk };
                if (cfg.dump && dp === 1) { res.pngGl = png(pc); res.pngPixi = png(pb); }
                try { P.renderer.destroy(); } catch (_e) { }
                B.host.remove();
                return res;
            } finally { if (fixtureStream) fixtureStream.getTracks().forEach(t => t.stop()); if (fixture) fixture.srcObject = null; }
        },
        pixiRemovedVirus3d: async function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }) {
            var dp = 1, pw = W, ph = H;
            var env = makeEnv(defaults, {
                scale: 1, jelly: false,
                map: {
                    graphics3d: true, virusSpikes: true, virusGlow: true, showCellShadows: true,
                    customSkins: false, vanillaSkins: false, ownVanillaSkin: false, showGrid: false,
                    showMass: false, oppColors: false, cellContours: false
                },
                settings: {
                    virusStrokeSize: 8, virusSpikesRatio: 0.46, virusSpikesSize: 8,
                    virusGlowSize: 14, virusGlowColor: '#00ff80',
                    cellShadowColor: 'rgba(0,0,0,0.6)', cellShadowBlur: 16,
                    cellShadowOffsetX: 16, cellShadowOffsetY: -10
                }
            });
            env.window.PIXI = window.PIXI;
            env.LM.mapMinX = -7071; env.LM.mapMinY = -7071; env.LM.mapMaxX = 7071; env.LM.mapMaxY = 7071; env.LM.mapOffsetFixed = true;
            var R = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(env);
            var host = document.createElement('div');
            document.body.appendChild(host);
            var mainCanvas = document.createElement('canvas');
            mainCanvas.width = pw; mainCanvas.height = ph;
            host.appendChild(mainCanvas);
            R.canvas = mainCanvas;
            R.canvasWidth = W; R.canvasHeight = H; R.dpr = dp; env.window.LM_DPR = dp;
            R.scale = 1; R.camX = 0; R.camY = 0;
            R._elMapPointA = { x: 0, y: 0 }; R._elMapPointB = { x: 0, y: 0 }; R._elMapScratch = { x: 0, y: 0 };
            if (!R._lmPixiSetCanvas!()) { host.remove(); return { why: 'no PixiJS canvas' }; }
            await R._lmPixiStart();
            var P = R._lmPixi;
            if (!P || P.state !== 'ready' || !P.gl) { host.remove(); return { why: 'PixiJS not ready' }; }
            var sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
            async function settle3dLinks(): Promise<boolean> {
                for (var f = 0; f < 300; f++) {
                    R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                    R._jellyFrameId = (R._jellyFrameId || 0) + 1;
                    R._lmPixiFrameStart();
                    R._lm3dPrep(P!, false);
                    (R as unknown as { _lmPixiRemovedVirusReady?: (p: GlPixiState) => unknown })._lmPixiRemovedVirusReady?.(P!);
                    R._lmPixiFxClose();
                    if (P!.rawGl) { P!.renderer.resetState(); P!.rawGl = false; }
                    presentFrame(R, P);
                    var lm3d = (P as unknown as { lm3d?: { gen: number; links: unknown; fail: boolean } }).lm3d;
                    var rv = (P as unknown as { removedVirus?: { gen: number; links: unknown; fail: boolean } }).removedVirus;
                    var g = R._lmGlGen || 0;
                    if (lm3d && !lm3d.fail && !lm3d.links && lm3d.gen === g &&
                        rv && !rv.fail && !rv.links && rv.gen === g) return true;
                    await sleep(10);
                }
                return false;
            }
            function mkV(size: number, startSize: number, targetSize = size) {
                return {
                    x: 0, y: 0, size: size, startSize: startSize, targetSize: targetSize,
                    removed: true, isVirus: true, virusColor: '#33ff33', virusStroke: '#2ca52c',
                    lmVirusSpikePath: function (p: GlCanvas2D, cx: number, cy: number, r: number, w: number) {
                        var count = Math.max(3, ~~(r * 0.46) || 0), step = Math.PI * 2 / count;
                        for (var i = 0, j = step / 2; i <= Math.PI * 2 + step; j = (i += step) + step / 2) {
                            p.lineTo(~~(cx + (r - w) * Math.sin(i)), ~~(cy + (r - w) * Math.cos(i)));
                            p.lineTo(~~(cx + r * Math.sin(j)), ~~(cy + r * Math.cos(j)));
                        }
                    }
                };
            }
            function drawVirusFrame(c: ReturnType<typeof mkV>, bodyAlpha: number, strokeAlpha: number, opts: {
                graphics3d?: boolean; virusGlow?: boolean; showCellShadows?: boolean; jelly?: boolean; replayGrey?: boolean;
            }) {
                env.defaultmapsettings['graphics3d'] = opts.graphics3d !== false;
                env.defaultmapsettings['virusGlow'] = !!opts.virusGlow;
                env.defaultmapsettings['showCellShadows'] = !!opts.showCellShadows;
                env.defaultmapsettings['jellyPhisycs'] = !!opts.jelly;
                env.LM._isReplay = !!opts.replayGrey;
                env.window.replayGreyScale = !!opts.replayGrey;
                var prevCtx = R.ctx;
                R.ctx = null;
                R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                R._jellyFrameId = (R._jellyFrameId || 0) + 1;
                R._lmPixiFrameStart();
                if (opts.graphics3d !== false) R._lm3dPrep(P!, !!opts.jelly);
                var t = R._lmPixiRemovedCtx([c as unknown as GlPageCell]);
                var look = t && (t as unknown as { _removedLooks?: Map<object, Record<string, unknown>> })._removedLooks?.get(c) || null;
                if (t) {
                    t.save();
                    if (opts.replayGrey) (t as unknown as { filter: string }).filter = 'grayscale(100%)';
                    t.globalAlpha = bodyAlpha;
                    if (opts.showCellShadows) {
                        t.shadowBlur = 16; t.shadowColor = 'rgba(0,0,0,0.6)';
                        t.shadowOffsetX = 16; t.shadowOffsetY = -10;
                    }
                    t.beginPath();
                    if (opts.jelly) {
                        for (var k = 0; k < 120; k++) {
                            var th = k * Math.PI * 2 / 120, dd = c.size + (k % 2 ? -3 : 3);
                            var jx = c.x + dd * Math.fround(Math.sin(th)), jy = c.y + dd * Math.fround(Math.cos(th));
                            if (k) t.lineTo(jx, jy); else t.moveTo(jx, jy);
                        }
                        t.closePath();
                    } else t.arc(c.x, c.y, c.size, 0, Math.PI * 2);
                    if (!opts.jelly) t.closePath();
                    t.fillStyle = c.virusColor; t.strokeStyle = c.virusStroke;
                    var fillOk = t._lmRemovedVirusFill!(c as unknown as GlPageCell);
                    t.globalAlpha = strokeAlpha; t.lineWidth = 8;
                    if (opts.virusGlow) { t.shadowBlur = 14; t.shadowColor = '#00ff80'; }
                    t.beginPath();
                    c.lmVirusSpikePath(t, c.x, c.y, c.size - 2, 8);
                    t._lmRemovedVirusStroke!(c as unknown as GlPageCell);
                    t.restore();
                    t._lmRemovedDone!();
                    R._lmPixiFxClose();
                    if (P!.rawGl) { P!.renderer.resetState(); P!.rawGl = false; }
                    var presOk = presentFrame(R, P);
                    R.ctx = prevCtx;
                    var gl = P!.renderer.gl;
                    var bx = Math.round(pw / 2 - 160), by = Math.round(ph / 2 - 160), bw = 320, bh = 320;
                    var pix = new Uint8Array(bw * bh * 4);
                    gl.readPixels(bx, by, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, pix);
                    var pxAt = (dx: number, dy: number): [number, number, number, number] => {
                        var ix = Math.round(160 + dx), iy = Math.round(160 - dy);
                        var o = (iy * bw + ix) * 4;
                        return [pix[o], pix[o + 1], pix[o + 2], pix[o + 3]];
                    };
                    return {
                        ok: fillOk && presOk, glErr: gl.getError(),
                        linkFail: P!.linkFail || '', miss: P!.fxMiss || 0, ink: P!.ink || 0,
                        volumetric: !!(look && look['virusVolumetric']),
                        strokeOnly: !!(look && !look['virusVolumetric'] && look['virusStroke']),
                        fillVisible: !!(look && look['virusVolumetric'] && (look['virusVolumetric'] as { fillMesh: { visible: boolean } }).fillMesh.visible),
                        strokeVisible: !!(look && look['virusVolumetric'] && (look['virusVolumetric'] as { strokeMesh: { visible: boolean } }).strokeMesh.visible),
                        tl: pxAt(-35, -35), br: pxAt(35, 35), ctr: pxAt(0, 0),
                        rimSpike: pxAt(97, 0), glowOuter: pxAt(108, 0),
                        shOffset: pxAt(113, -10), shOpposite: pxAt(-113, 10), outerEmpty: pxAt(80, 0)
                    };
                }
                R.ctx = prevCtx;
                return { ok: false, why: 'null removedCtx', state: P!.state, linkFail: P!.linkFail, ink: P!.ink, miss: P!.fxMiss, canvas: [pw, ph], gen: R._lmGlGen };
            }
            try {
                var linked1 = await settle3dLinks();
                var initState = P as unknown as Record<string, unknown>, initR = R as unknown as Record<string, unknown>;
                var initialReadiness = { fxOk: initState['fxOk'], text: initState['text'], lost: initState['lost'], why: initR['_lm3dWhy'], lm3dBad: initState['lm3dBad'], removedVirusBad: initState['removedVirusBad'], linkFail: initState['linkFail'], warm: !!initState['warm'], live: !!initState['lm3d'], removed: !!initState['removedVirus'] };
                var rLit = drawVirusFrame(mkV(100, 100), 0.75, 0.9, { graphics3d: true, virusGlow: true, showCellShadows: true });
                var lum = (p?: [number, number, number, number]): number => p ? (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / Math.max(1, p[3] / 255) : 0;
                var litOk = linked1 && !!rLit.ok && rLit.volumetric && rLit.fillVisible && rLit.strokeVisible &&
                    rLit.glErr === 0 && !rLit.linkFail && rLit.miss === 0 && rLit.ink === 0 &&
                    rLit.ctr![3] > 100 && lum(rLit.tl) > lum(rLit.br) + 12 && rLit.glowOuter![3] > 0;

                var rZero = drawVirusFrame(mkV(100, 100), 0, 0.9, { graphics3d: true, virusGlow: false, showCellShadows: true });
                var zeroShadowOk = !!rZero.ok && rZero.volumetric && !rZero.fillVisible && rZero.strokeVisible &&
                    rZero.glErr === 0 && rZero.miss === 0 && rZero.ink === 0 &&
                    rZero.ctr![3] === 0 && rZero.shOffset![3] > 0 && rZero.shOpposite![3] === 0;

                var rShrink = drawVirusFrame(mkV(50, 100, 0), 0.5, 0.7, { graphics3d: true, virusGlow: true, showCellShadows: false });
                var shrinkOk = !!rShrink.ok && rShrink.volumetric && rShrink.glErr === 0 && rShrink.miss === 0 && rShrink.ink === 0 &&
                    rShrink.ctr![3] > 0 && rShrink.outerEmpty![3] === 0;

                var rClassic = drawVirusFrame(mkV(100, 100), 0.6, 0.8, { graphics3d: false, virusGlow: false, showCellShadows: true });
                var rJelly = drawVirusFrame(mkV(100, 100), 0.6, 0.8, { graphics3d: true, virusGlow: false, showCellShadows: false, jelly: true });
                var rReplay = drawVirusFrame(mkV(100, 100), 0.6, 0.8, { graphics3d: true, virusGlow: false, showCellShadows: false, replayGrey: true });
                var fallbackOk = !!rClassic.ok && rClassic.strokeOnly && rClassic.glErr === 0 && rClassic.miss === 0 && rClassic.ink === 0 && rClassic.ctr![3] > 0 &&
                    !!rJelly.ok && rJelly.strokeOnly && rJelly.glErr === 0 && rJelly.miss === 0 &&
                    !!rReplay.ok && rReplay.strokeOnly && rReplay.glErr === 0 && rReplay.miss === 0;

                var oldGen = R._lmGlGen || 0;
                var loseExt = P.gl.getExtension('WEBGL_lose_context');
                loseExt.loseContext();
                await sleep(50);
                var lostOk = !!P.lost && !(R as unknown as { _lmPixiRemovedVirusEligible?: (p: GlPixiState) => boolean })._lmPixiRemovedVirusEligible?.(P);
                loseExt.restoreContext();
                for (var rw = 0; rw < 60 && P.lost; rw++) await sleep(20);
                var relinked = !P.lost && (R._lmGlGen || 0) > oldGen && await settle3dLinks();
                var rRestored = relinked ? drawVirusFrame(mkV(100, 100), 0.75, 0.9, { graphics3d: true, virusGlow: true, showCellShadows: true }) : null;
                var recoveryOk = lostOk && !!rRestored && !!rRestored.ok && rRestored.volumetric &&
                    rRestored.glErr === 0 && !rRestored.linkFail && rRestored.miss === 0 && rRestored.ink === 0 &&
                    rRestored.ctr![3] > 100 && lum(rRestored.tl) > lum(rRestored.br) + 12;

                return {
                    ok: litOk && zeroShadowOk && shrinkOk && fallbackOk && recoveryOk,
                    litOk, zeroShadowOk, shrinkOk, fallbackOk, recoveryOk, lostOk, relinked,
                    oldGen, newGen: R._lmGlGen || 0,
                    tlLum: Math.round(lum(rLit.tl)), brLum: Math.round(lum(rLit.br)), linked1, initialReadiness, rLit, rZero, rShrink, rClassic, rJelly, rReplay, rRestored
                };
            } finally {
                try { P.renderer.destroy(); } catch (_e) { }
                host.remove();
            }
        },
        /* --pixi (V1-2, V1-5, V1-7, V1-15, V1-16): overlays, food and cells over each other, the working
         * copy's PixiJS frame against Canvas2D in renderFrame's painter order (the map and help layers,
         * the food, the cells, then what Canvas2D draws over the cells). cfg.overSrc: the source of a
         * function (ctx, R, LM, kind, layer) that draws the overlays (PixiJS: on the stand-in of
         * cfg.layer); cfg.overAfter: Canvas2D draws them after the cells; cfg.food: the pellets through
         * drawFood's gate (gridGl cleared, nothing under the food, _lmFoodGpuOk: drawPixiFoodList, else
         * drawCachedFood on the bridge, as drawFood does); cfg.cells: plain bodies (StackCell; a colour that
         * is none: Cell.draw's gradient avatar, _getFallbackGradient of runtime-globals.js, window.__glbFallback;
         * an opponent colour: Cell.draw's band, 0.45 alpha, 10 wider, under its body). A second Canvas2D
         * picture in the wrong order (the overlays on the other side of the food or cells; cfg.bandsUnder:
         * every band under every body, D5, against each band right under its own body) tells where the
         * order shows: there PixiJS must be nearer the right one. */
        pixiStackCompare: async function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
            var over = cfg.overSrc ? (0, eval)('(' + cfg.overSrc + ')') as (ctx: GlCanvas2D, R: GlRenderer, LM: GlEnv['LM'], kind: string, layer: number) => void : null;
            var seed = 4242, rnd = function (): number { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
            var cols = cfg.foodColors || ['#ff3b3b', '#33ff66', '#3388ff', '#ffcc00', '#cc33ff', '#00e5ff'], food: Array<Record<string, unknown>> = [];
            if (cfg.food) for (var i = 0; i < 2500; i++) food.push({ id: i + 1, x: (rnd() - 0.5) * 6000, y: (rnd() - 0.5) * 3400, size: 10 + rnd() * 3, color: cols[i % cols.length], invisible: false, isFood: true });
            var keep = window.__glbSkinned, keepLm = window.legendmod;
            window.__glbSkinned = {};
            var mk = function () {
                var env = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: false, noNames: true, showMass: false, mbRingsP1: false, mbRingsP2: false, rainbowFood: true }, cfg.map || {}) }));
                env.window.PIXI = window.PIXI;
                env.LM.mapMinX = -7071; env.LM.mapMinY = -7071; env.LM.mapMaxX = 7071; env.LM.mapMaxY = 7071; env.LM.mapOffsetFixed = true;
                env.LM.showFood = true;
                var R = ((0, eval)('(' + newSrc + ')') as (e: GlEnv) => GlRenderer)(env);
                var host = document.createElement('div');
                document.body.appendChild(host);
                var mainCanvas = document.createElement('canvas');
                mainCanvas.width = W; mainCanvas.height = H;
                host.appendChild(mainCanvas);
                R.canvas = mainCanvas;
                R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
                R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
                R._skinHalf = false; R.cellsColored = {};
                R._elMapPointA = { x: 0, y: 0 }; R._elMapPointB = { x: 0, y: 0 }; R._elMapScratch = { x: 0, y: 0 };
                /* (a page global some overlays read, as the game's window.legendmod) */
                window.legendmod = env.LM;
                var sc: SceneCell[] = (cfg.cells || []).map(function (d, k): SceneCell { return { id: k + 1, x: d.x, y: d.y, size: d.r, isVirus: false, maxPointRad: d.r, pts: [], color: d.color, nick: d.nick || '' }; });
                makeCells(env, sc);
                /* (makeCells gives a cell without colour #33ff33: the stack keeps it as it is given) */
                env.LM.cells.forEach(function (c, k) { var d = cfg.cells![k]; c.color = d.color; if (d.opp) c.oppColor = d.opp; });
                return { R: R, env: env, host: host };
            };
            var s = cfg.scale, layer = cfg.layer || 1;
            var premul = function (c: GlCanvas): Uint8Array {
                var id = c.getContext('2d').getImageData(0, 0, W, H).data, o = new Uint8Array(W * H * 4);
                for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
                    var si = (yy * W + xx) * 4, di = ((H - 1 - yy) * W + xx) * 4, a2 = id[si + 3];
                    o[di] = Math.round(id[si] * a2 / 255); o[di + 1] = Math.round(id[si + 1] * a2 / 255); o[di + 2] = Math.round(id[si + 2] * a2 / 255); o[di + 3] = a2;
                }
                return o;
            };
            try {
                /* Canvas2D: right (renderFrame's order) and wrong (the overlays on the other side) */
                var ref2d = function (wrong: boolean): Uint8Array {
                    var C = mk(), Rc = C.R, c2 = document.createElement('canvas');
                    c2.width = W; c2.height = H;
                    var x2 = c2.getContext('2d');
                    var tf = function (): void { x2.setTransform(s, 0, 0, s, W / 2 - Rc.camX * s, H / 2 - Rc.camY * s); };
                    Rc.ctx = x2;
                    var doOver = function (): void { if (over) { tf(); x2.save(); over(x2, Rc, C.env.LM, '2d', layer); x2.restore(); } };
                    var doFood = function (): void { if (cfg.food) { tf(); Rc.drawCachedFood(x2, food, s); } };
                    /* Cell.draw's colour test: none, transparent, alpha 0 or no colour at all: the avatar */
                    var probe = document.createElement('canvas').getContext('2d');
                    var noColour = function (col: string): boolean {
                        var t = typeof col === 'string' ? col.trim() : '', l = t.toLowerCase().replace(/\s+/g, '');
                        if (!t || l === 'transparent' || /^rgba\([^)]*,0(?:\.0+)?\)$/.test(l)) return true;
                        probe.fillStyle = '#010203'; probe.fillStyle = t;
                        var a = probe.fillStyle;
                        probe.fillStyle = '#030201'; probe.fillStyle = t;
                        return a === '#010203' && probe.fillStyle === '#030201';
                    };
                    var band = function (c: GlPageCell): void {
                        if (!c.oppColor) return;
                        x2.save(); x2.globalAlpha *= 0.45;
                        x2.beginPath(); x2.arc(c.x, c.y, c.size + 10, 0, Math.PI * 2, false); x2.fillStyle = c.oppColor; x2.fill();
                        x2.restore();
                    };
                    var body = function (c: GlPageCell): void {
                        if (noColour(c.color)) {
                            x2.drawImage(window.__glbFallback!(c.targetNick || c.id || 'cell'), c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
                            return;
                        }
                        if (!Rc.cellsColored[c.color]) Rc.preDrawCellsColors(c.color);
                        x2.drawImage(Rc.cellsColored[c.color], c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
                    };
                    /* bands: each right under its own body as Cell.draw, or (bandsUnder, D5) all under all */
                    var doCells = function (): void {
                        tf();
                        var all = !!cfg.bandsUnder !== wrong;
                        if (all) C.env.LM.cells.forEach(band);
                        C.env.LM.cells.forEach(function (c) { if (!all) band(c); body(c); });
                    };
                    if (!cfg.overAfter) { if (!wrong) { doOver(); doFood(); } else { doFood(); doOver(); } doCells(); }
                    else { doFood(); if (!wrong) { doCells(); doOver(); } else { doOver(); doCells(); } }
                    var o = premul(c2);
                    C.host.remove();
                    return o;
                };
                var pc = ref2d(false), pw = over || cfg.bandsUnder ? ref2d(true) : null;
                /* PixiJS, as renderFrame: the grid pass, the map / help overlays, drawFood's gate, the cells */
                var B = mk(), Rb = B.R;
                if (!Rb._lmPixiSetCanvas!()) return { why: 'no PixiJS canvas' };
                await Rb._lmPixiStart();
                var P = Rb._lmPixi;
                if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
                var bridge = Rb.canvas!.getContext('2d');
                var gate = false, native = false, foodUnder = false, okCells = true, presentOk = true;
                var draw = function (): void {
                    Rb._glSkinFrame = (Rb._glSkinFrame || 0) + 1;
                    Rb._lmPixiFrameStart();
                    bridge.setTransform(1, 0, 0, 1, 0, 0); bridge.clearRect(0, 0, W, H);
                    bridge.setTransform(s, 0, 0, s, W / 2 - Rb.camX * s, H / 2 - Rb.camY * s);
                    Rb.ctx = bridge;
                    Rb.clearWebGLGrid();
                    if (over) {
                        var c = Rb._lmPixiCtxFor(layer);
                        if (!c) throw new Error('no stand-in context for layer ' + layer);
                        c.save(); over(c, Rb, B.env.LM, 'pixi', layer); c.restore();
                    }
                    if (cfg.food) {
                        foodUnder = !!Rb._lmFoodUnder;
                        gate = !!Rb._lmGridGlClear && !foodUnder && Rb._lmFoodGpuOk();
                        Rb._lmGridGlClear = Rb._lmFoodUnder = false;
                        native = gate && Rb.drawPixiFoodList(food);
                        if (!native) Rb.drawCachedFood(bridge, food, s);
                    }
                    if (B.env.LM.cells.length) okCells = Rb.drawPixiCellScene(B.env.LM.cells);
                    Rb._lmPixiFxClose();
                    if (P!.rawGl) { P!.renderer.resetState(); P!.rawGl = false; }
                    if (!presentFrame(Rb, P)) presentOk = false;
                };
                /* V1-12: the gradient avatars go up as skins do (uploadSkinTexture's job, the next animation
                 * frames; a body-only grey until then): the frames compared come after their layers */
                var avatarsUp = async function (): Promise<void> {
                    for (var f = 0; f < 200; f++) {
                        var m = Rb.glSkinMap || {}, pend = B.env.LM.cells.some(function (c) {
                            var cf = c as GlPageCell & { _gpuColorFb?: boolean; _colorBad?: boolean }, v = m['lm-avatar:' + String(c.targetNick || c.id || 'cell')];
                            return (cf._gpuColorFb || cf._colorBad) && !(v! >= 0) && v !== -1;
                        });
                        if (!pend) return;
                        await new Promise<number>(function (d) { requestAnimationFrame(d); });
                        draw();
                    }
                };
                try { draw(); await avatarsUp(); draw(); draw(); } catch (e: unknown) {
                    try { P.renderer.destroy(); } catch (_e) { }
                    B.host.remove();
                    return { why: 'the frame threw on PixiJS: ' + (e instanceof Error ? e.message : String(e)), presentOk: presentOk };
                }
                var g2 = P.renderer.gl, pb = new Uint8Array(W * H * 4);
                g2.readPixels(0, 0, W, H, g2.RGBA, g2.UNSIGNED_BYTE, pb);
                var lit = cfg.litMin || 32, n = 0, bad8 = 0, bad32 = 0, max = 0, ink = [0, 0], ordN = 0, ordOk = 0;
                var dist = function (u: Uint8Array, v: Uint8Array, q: number): number { return Math.max(Math.abs(u[q] - v[q]), Math.abs(u[q + 1] - v[q + 1]), Math.abs(u[q + 2] - v[q + 2]), Math.abs(u[q + 3] - v[q + 3])); };
                for (var q = 0; q < pb.length; q += 4) {
                    ink[0] += pc[q + 3]; ink[1] += pb[q + 3];
                    if (pw && dist(pc, pw, q) > 16) { ordN++; if (dist(pb, pc, q) < dist(pb, pw, q)) ordOk++; }
                    if (pb[q + 3] <= lit && pc[q + 3] <= lit) continue;
                    n++;
                    var d = dist(pb, pc, q);
                    if (d > max) max = d;
                    if (d > 8) bad8++;
                    if (d > 32) bad32++;
                }
                var res: PixiStackRes = {
                    ok: okCells, n: n, bad8: bad8, bad32: bad32, max: max, inkRatio: ink[0] ? ink[1] / ink[0] : 0, ordN: ordN, ordOk: ordOk,
                    foodGate: gate, foodNative: native, foodUnder: foodUnder, ink: P.ink || 0, miss: P.fxMiss || 0, pixiGlError: g2.getError(), presentOk: presentOk
                };
                if (cfg.dump) { res.pngGl = png(pc); res.pngPixi = png(pb); }
                try { P.renderer.destroy(); } catch (_e) { }
                B.host.remove();
                return res;
            } finally {
                window.__glbSkinned = keep;
                if (keepLm) window.legendmod = keepLm; else delete window.legendmod;
            }
        },
        /* --pixi (P6): the Expanding Land map material (deformed grid, sectors, border) and debris on
         * gridGl (ensureLegendWorldMapMaterialWebGL, _flushLegendWorldMapTriangleBatch) and on the
         * PixiJS land meshes: the same triangles, premultiplied as the page composites gridGl */
        pixiLandCompare: async function (refSrc: string, newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg) {
            var mk = function (src: string) {
                var env = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: true, showBgSectors: true, showMapBorders: true }, cfg.map || {}) }));
                env.window.PIXI = window.PIXI;
                var Lm = env.LM;
                Lm.isLegendWorld = true; Lm.serverType = 'expandingland';
                Lm.mapMinX = -7071; Lm.mapMinY = -7071; Lm.mapMaxX = 7071; Lm.mapMaxY = 7071; Lm.mapOffsetFixed = true;
                var R = ((0, eval)('(' + src + ')') as (e: GlEnv) => GlRenderer)(env);
                var host = document.createElement('div');
                document.body.appendChild(host);
                var mainCanvas = document.createElement('canvas');
                mainCanvas.width = W; mainCanvas.height = H;
                host.appendChild(mainCanvas);
                R.canvas = mainCanvas;
                R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
                R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
                R._elMapPointA = { x: 0, y: 0 }; R._elMapPointB = { x: 0, y: 0 }; R._elMapScratch = { x: 0, y: 0 };
                R._elMapDeform = { visible: true, centerX: 0, centerY: 0, halfW: 7071, halfH: 7071, strain: cfg.strain || 160, waveEnergy: 0.4, wavePhase: 1.3, direction: 1,
                    phase: 1, filteredVelocity: 0, strainVelocity: 0, targetStrain: 0, lastFrameTime: 0, lastMapSize: 14142 };
                if (cfg.debris) {
                    var seed = 777, rnd = function (): number { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
                    R._elMapDebris = [];
                    for (var i = 0; i < 160; i++) R._elMapDebris.push({ x: (rnd() - 0.5) * 9000, y: (rnd() - 0.5) * 9000, vx: (rnd() - 0.5) * 300, vy: (rnd() - 0.5) * 300, life: 0.5 + rnd() * 0.5, maxLife: 1, size: 4 + rnd() * 10, alpha: 0.8, born: Date.now(), color: '#ffcc66' });
                }
                return { R: R, env: env, host: host };
            };
            var A = mk(refSrc), Ra = A.R;
            Ra.initGridWebGL();
            if (!Ra.gridGl || !Ra.ensureLegendWorldMapMaterialWebGL()) return { why: 'no gridGl / land program' };
            Ra.gridCanvas.width = W; Ra.gridCanvas.height = H;
            Ra._lmGlViewport(Ra.gridGl, W, H);
            Ra.clearWebGLGrid();
            var okA = Ra.drawLegendWorldMapMaterialWebGL(), okAd = !cfg.debris || Ra.drawLegendWorldMapDebrisWebGL();
            var g = Ra.gridGl, pa = new Uint8Array(W * H * 4);
            g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, pa);
            /* (gridGl is premultiplied: the page composites what it holds) */
            var B = mk(newSrc), Rb = B.R;
            if (!Rb._lmPixiSetCanvas!()) return { why: 'no PixiJS canvas' };
            await Rb._lmPixiStart();
            var P = Rb._lmPixi;
            if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
            Rb._lmPixiFrameStart();
            Rb.clearWebGLGrid();
            var okB = Rb.drawPixiLegendWorldMapMaterial(), okBd = !cfg.debris || Rb.drawPixiLegendWorldMapDebris();
            var presentOk = presentFrame(Rb, P);
            var g2 = P.renderer.gl, pb = new Uint8Array(W * H * 4);
            g2.readPixels(0, 0, W, H, g2.RGBA, g2.UNSIGNED_BYTE, pb);
            var n = 0, bad = 0, max = 0;
            for (var q = 0; q < pa.length; q += 4) {
                if (pa[q + 3] <= 32 && pb[q + 3] <= 32) continue;
                n++;
                var d = Math.max(Math.abs(pa[q] - pb[q]), Math.abs(pa[q + 1] - pb[q + 1]), Math.abs(pa[q + 2] - pb[q + 2]), Math.abs(pa[q + 3] - pb[q + 3]));
                if (d > max) max = d;
                if (d > 8) bad++;
            }
            var res: { ok: boolean; okParts: boolean[]; n: number; bad: number; max: number; meshes: number[]; glError: number; pixiGlError: number; rtFrames: number; msaa: boolean; presentOk: boolean; pngGl?: string; pngPixi?: string } = {
                ok: okA && okAd && okB && okBd, okParts: [okA, okAd, okB, okBd], n: n, bad: bad, max: max, meshes: P.landN.slice(), glError: g.getError(), pixiGlError: g2.getError(),
                rtFrames: P.gridRTFrames || 0, msaa: !!P.msaa, presentOk: presentOk
            };
            if (cfg.dump) { res.pngGl = png(pa); res.pngPixi = png(pb); }
            try { P.renderer.destroy(); } catch (_e) { }
            g.getExtension('WEBGL_lose_context').loseContext();
            A.host.remove(); B.host.remove();
            return res;
        },
        /* for other page tests: setup the WebGL batch of a reference
         * version, pxSetup the working copy's PixiJS scene */
        setup: setup,
        pxSetup: pxSetup,
        frame: frame,
        pixels: pixels,
        gpuPixels: gpuPixels,
        gpuEnd: gpuEnd,
        /* the default mode: the working copy's PixiJS frame of a scene (pxSetup, two frames: textures
         * are made in the first, the second is the steady state), read back: the rows of the tile
         * (x, y, w, h: top-down screen pixels, premultiplied RGBA as readPixels gives them) as base64,
         * a hash of the whole frame, its lit pixels */
        pixiFrame: async function (newSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg, scene: SceneCell[], tile: number[]) {
            var o = await pxSetup(newSrc, defaults, cfg, scene), R = o.R;
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            frame(o);
            R._glSkinFrame++;
            var ok = frame(o), px = gpuPixels(o), err = gpuGl(o).getError();
            var r = diff(px, px, null), tx = tile[0], ty = tile[1], tw = tile[2], th = tile[3], bin = '', lit = 0;
            for (var y = 0; y < th; y++) {
                var row = (H - 1 - (ty + y)) * W * 4 + tx * 4;
                for (var i = 0; i < tw * 4; i++) {
                    bin += String.fromCharCode(px[row + i]);
                    if ((i & 3) === 3 && px[row + i]) lit++;
                }
            }
            var res = { ok: ok, glError: err, bodies: 0, hash: r.hashNew, lit: r.litPixels, tileLit: lit, tile: btoa(bin), png: cfg.dump ? png(px) : '' };
            o.env.LM.cells.forEach(function (c) { if (c._webglZ !== undefined) res.bodies++; });
            gpuEnd(o);
            return res;
        },
        /* TEST-GOLDENS2: a scene of whole cells (cells: the fields of each over a Cell of the real
         * prototype, protoSrc of lib/cell-proto.js; cfg.mode the game mode, the main player playing)
         * drawn as the game draws it on a PixiJS backend, two frames: cfg.backend 'webgl' PixiJS WebGL2
         * (the cell scene, drawPixiCellScene), 'canvas' the PixiJS canvas backend (every cell's
         * Cell.draw on #canvas, shown through the bridge). Read back from PixiJS's canvas: the rows of
         * the tile as base64 (top-down; WebGL2 premultiplied as readPixels gives them, the canvas
         * backend as getImageData gives them), the RGBA at each world point of cfg.pts. */
        goldenFrame: async function (newSrc: string, protoSrc: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: GlCfg, cells: Array<Record<string, unknown>>, tile: number[]) {
            var o = await pxSetup(newSrc, defaults, cfg, []), R = o.R, env = o.env, cvb = cfg.backend === 'canvas';
            try {
                env.LM.gameMode = env.application.gameMode = cfg.mode || ':ffa';
                if (cfg.mates) { env.window.teammatenicks = cfg.mates; env.window._lmTeammateNickSet = new Set(cfg.mates); }
                env.window.drawRender = R;
                var proto: object = (0, eval)(protoSrc)(Object.assign({ drawRender: R }, env));
                var list = cells.map(function (s): GlPageCell {
                    return Object.assign(Object.create(proto), { isFood: false, isEjected: false, isVirus: false, invisible: false, removed: false, alpha: 0, redrawed: 0,
                        _eatPulseTime: 0, targetNick: '', nick: '', skin: '', mass: 0, pi2: 2 * Math.PI, points: [], maxPointRad: s['size'],
                        isInView: function () { return true; }, lmChatLine: function () { return null; } }, s);
                });
                env.LM.cells = list;
                env.LM.playerCells = list.filter(function (c) { return c.isPlayerCell && !c.spectator; });
                env.LM.playerCellsMulti = list.filter(function (c) { return c.isPlayerCellMulti; });
                var ok = true;
                for (var f = 0; f < 2; f++) {
                    R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                    var shown = cvb ? canvasFrame(o) : frame(o);
                    ok = shown && ok;
                }
                var P = o.P, err = cvb ? 0 : gpuGl(o).getError();
                if (!P || !P.canvas) throw new Error('PixiJS gone');
                var px: ArrayLike<number> = cvb ? P.canvas.getContext('2d').getImageData(0, 0, W, H).data : gpuPixels(o);
                /* (readPixels starts at the bottom row) */
                var at = function (x: number, y: number): number { return ((cvb ? y : H - 1 - y) * W + x) * 4; };
                var bin = '', lit = 0, tx = tile[0], ty = tile[1], tw = tile[2], th = tile[3];
                for (var y = 0; y < th; y++) {
                    for (var i = 0, q = at(tx, ty + y); i < tw * 4; i++) {
                        bin += String.fromCharCode(px[q + i]);
                        if ((i & 3) === 3 && px[q + i]) lit++;
                    }
                }
                var s = R.scale, pts = (cfg.pts || []).map(function (p) {
                    var q = at(Math.round(W / 2 + (p[0] - R.camX) * s), Math.round(H / 2 + (p[1] - R.camY) * s));
                    return [px[q], px[q + 1], px[q + 2], px[q + 3]];
                });
                return { ok: ok, backend: P.backend || P.kind || '', glError: err, tile: btoa(bin), tileLit: lit, pts: pts, colors: list.map(function (c) { return c.color; }) };
            } finally {
                gpuEnd(o);
            }
        }
    };
}

interface LabelAlignRes {
    why?: string;
    glError: number;
    rows: Array<{ size: number; font: number; nickGl: number | null; nick2d: number | null; nickDy: number | null; nickH: Array<number | null>; massGl: number | null; mass2d: number | null; massDy: number | null; massH: Array<number | null>;
        /* B4 (--standalone-labels): own-texture labels drawn, scene and present results, the frame against the atlas one */
        ownN: number; ownWay: { direct: number; staged: number }; sceneOk: boolean; presentOk: boolean; diff: { max: number; count: number; over1: number } | null;
        pixDiff?: { max: number; over8: number; over32: number; mean: number } | null }>;
}
interface PixiCompareRes extends GlCompareStats {
    why?: string;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    magGl?: number;
    magPixi?: number;
    okGl?: boolean;
    okPixi?: boolean;
    pixiGlError?: number;
    bodies?: number;
    pngGl?: string;
    pngPixi?: string;
}
interface PixiFullMapCount {
    tex: number; buf: number; vao: number; fb: number; rb: number; managed: number;
    meshes: number; slots: number; banks: number; pages: number; skinArrays: number;
    skinKeys: number; skinOk: boolean; nicks: number; mass: number; runs: number;
}
/* __glb.pixiVideoSkin (V1-14) */
interface PixiVideoRes {
    why?: string;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    pendingOk?: number;
    pendingFrames?: number;
    readyOk?: number;
    readyFrames?: number;
    lastOk?: boolean;
    n?: number;
    bad32?: number;
    max?: number;
    inkRatio?: number;
    pixiGlError?: number;
    linkFail?: string;
}
interface PixiFullMapRes {
    why?: string;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    /* V1-20: special effects painted into slots, a link failure */
    specialN?: number;
    linkFail?: string;
    on: PixiFullMapCount[];
    off: PixiFullMapCount[];
    drawn: number;
    frames: number;
    ordFrames: number;
    glError: number;
}
interface PixiOrdRes {
    why?: string;
    shN?: number;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    slot?: boolean;
    chatFull?: boolean;
    slotSizes?: number[][];
    okB?: boolean;
    okA?: boolean;
    lastRed?: boolean;
    hidRed?: boolean;
    pl?: number[];
    ph?: number[];
    slots?: number;
    ordFrames?: number;
    pixiGlError?: number;
    runsA?: number;
    runsB?: number;
    max?: number;
    over8?: number;
    litPixels?: number;
    pngGl?: string;
    pngPixi?: string;
}
interface PixiLiveSuffixRes {
    why?: string;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    ok?: boolean;
    nativeBodyMatch?: boolean;
    placeholderVisible?: boolean;
    slotUploads?: number;
    ink?: number;
    linkFail?: string;
    pixiGlError?: number;
    n?: number;
    bad32?: number;
    max?: number;
    inkRatio?: number;
    blocks?: number;
    blocksBad?: number;
}
/* __glb.pixiStrokeReplay: one row per kind, DPR and dash left on the context */
interface PixiStrokeReplayRes {
    why?: string;
    ok: boolean;
    cases: number;
    rows: Array<{ kind: string; dpr: number; dash: number[]; diff: number; max: number; ink: number; restored: boolean; ok: boolean; err?: string }>;
}
interface PixiWorldRes {
    why?: string;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    ok?: boolean;
    okParts?: boolean[];
    n?: number;
    bad?: number;
    max?: number;
    gl2d?: { n: number; bad: number; max: number };
    pixi2d?: { n: number; bad: number; max: number };
    glError?: number;
    pixiGlError?: number;
    rtFrames?: number;
    msaa?: boolean;
    ringViaRT?: boolean;
    pngGl?: string;
    pngPixi?: string;
}
/* a body of __glb.pixiStackCompare: x, y, radius, colour (V1-12: also one that is no colour), nick,
 * opponent colour (V1-11) */
interface StackCell {
    x: number;
    y: number;
    r: number;
    color: string;
    nick?: string;
    opp?: string;
}
/* __glb.pixiStackCompare (V1-2, V1-5, V1-7, V1-11, V1-12, V1-15, V1-16) */
interface PixiStackRes {
    why?: string;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    ok?: boolean;
    n?: number;
    bad8?: number;
    bad32?: number;
    max?: number;
    inkRatio?: number;
    ordN?: number;
    ordOk?: number;
    foodGate?: boolean;
    foodNative?: boolean;
    foodUnder?: boolean;
    ink?: number;
    miss?: number;
    pixiGlError?: number;
    pngGl?: string;
    pngPixi?: string;
}
interface PixiFxRes {
    why?: string;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    ok?: boolean;
    n?: number;
    bad8?: number;
    bad32?: number;
    max?: number;
    mean?: number;
    inkRatio?: number;
    blocks?: number;
    blocksBad?: number;
    miss?: number;
    missWhy?: string;
    ink?: number;
    linkFail?: string;
    pixiGlError?: number;
    pngGl?: string;
    pngPixi?: string;
}
interface PixiLandRes {
    why?: string;
    /* every PixiJS present of the case witnessed (presentFrame) */
    presentOk?: boolean;
    ok?: boolean;
    okParts?: boolean[];
    n?: number;
    bad?: number;
    max?: number;
    meshes?: number[];
    glError?: number;
    pixiGlError?: number;
    rtFrames?: number;
    msaa?: boolean;
    pngGl?: string;
    pngPixi?: string;
}
interface DlVirusRes {
    ok: boolean; glError: number; n: number; over8: number; max: number; sum: number; pictured: number; glPictured: number; mean: number;
    pngGl?: string; pngRef?: string;
    presentOk?: boolean;
}
interface MarksGpuRes {
    ok: boolean; marked: boolean; glError: number; shown: number; shownMax: number; shownMean: number; over4: number; covered: number; coveredDiff: number; outside: number;
}
interface RingGpuRes {
    ok: boolean; drawn: boolean; glError: number; band: number; bandMax: number; bandOver2: number; edge: number; edgeMax: number; edgeMean: number; outside: number; ink: number; miss: number;
}
interface FgGpuRes {
    ok: boolean; done: boolean; ring: boolean; glError: number; shown: number; shownMax: number; shownMean: number; over4: number; covered: number; coveredDiff: number; ringPx: number; ringDiff: number; outside: number;
}
interface ContoursGpuRes {
    ok: boolean; glError: number; labelPx: number; strict: number; strictMax: number; over2: number; skin: number; skinMean: number; skinOver24: number; edge: number; edgeMax: number; edgeMean: number; rim: number; hollow: string;
}
interface AtlasUploadsRes {
    inAtlas: number; labels: number; differing: number; max: number; canvasReads: number; stagedOwn?: boolean; adoptFallback?: boolean; adopted?: boolean; adoptDiffering?: number; glError: number;
}
interface AtlasCapRes {
    labels: number; own: number; pages: number; layers: number; maxPages: number; texels: number; glError: number;
}
interface PixelRes { ok: boolean; px: number[]; glError: number; color?: string }
interface SkinUploadsRes {
    uploadedNew: number; uploadedOld: number; skins: number; differing: number; max: number; partial: number; perSkin: string[]; cpuReadsOld: number; cpuReadsNew: number; canvasReads3DNew: number; glError: number;
    sweep: { available: boolean; differing: number; max: number; stateKept: boolean; state: string[]; glError: number; incomplete?: { result: boolean | string; stateKept: boolean; glError: number; realAgain: boolean } };
}

/* ---- the opt-in Chrome cases of the #74 gate (release matrix rows for video, modes and labels) ----
 * A page library (window.__glbV) over pageLib's makeEnv / makeCells (__glb._env): canvas-stream video
 * sources, the working copy's PixiJS scene driven as renderFrame drives it (frame start, the scene
 * gate _lmPixiCanScene, drawPixiCellScene, renderFrame's abort, the present) and the cases. Each case
 * returns { checks: [{ name, ok, info }] }; main prints them. */
interface PageCheck { name: string; ok: boolean; info: string }
interface PageChecks { why?: string; checks?: PageCheck[] }
const VIDEO_PAGE = String.raw`
(function () {
    'use strict';
    var lib = window.__glb._env, W = lib.W, H = lib.H;
    function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function within(p, ms, what) {
        return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(Error(what + ' timeout')); }, ms); })]);
    }
    function css(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
    function near(a, b, tol) {
        if (!a || !b) return false;
        for (var i = 0; i < b.length; i++) if (Math.abs(a[i] - b[i]) > tol) return false;
        return true;
    }
    function Checks() {
        var list = [];
        return {
            list: list,
            add: function (name, ok, info) {
                list.push({ name: name, ok: !!ok, info: info === undefined ? '' : typeof info === 'string' ? info : JSON.stringify(info) });
                return !!ok;
            }
        };
    }
    /* the colour Canvas2D shows for c through a CSS filter (Cell.draw's replay filters) */
    function filtered(c, filter) {
        var cv = document.createElement('canvas');
        cv.width = cv.height = 1;
        var g = cv.getContext('2d', { willReadFrequently: true });
        g.filter = filter;
        g.fillStyle = css(c);
        g.fillRect(0, 0, 1, 1);
        var d = g.getImageData(0, 0, 1, 1).data;
        return [d[0], d[1], d[2]];
    }
    /* A decoded video source: a canvas stream (srcObject) painted in horizontal bands, cols[i] the
     * i-th band from the top. ref: the colours Canvas2D draws of its current frame (drawImage of the
     * video: what Cell.draw shows), at the middle of each band. */
    async function streamSource(w, h, cols, side) {
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var g = c.getContext('2d'), st = c.captureStream(0), v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.srcObject = st;
        var s = { video: v, w: w, h: h, cols: null, ref: null, frames: 0 };
        s.paint = async function (bands) {
            s.cols = bands;
            var bh = h / bands.length;
            for (var i = 0; i < bands.length; i++) {
                g.fillStyle = css(bands[i]);
                g.fillRect(0, Math.round(i * bh), w, Math.round((i + 1) * bh) - Math.round(i * bh));
            }
            /* side: the outer quarters in one colour (a cover crop of a 2:1 source leaves them out)
             * and a narrow upright stripe inside the centre square (a sideways move shows there too) */
            if (side) {
                g.fillStyle = css(side);
                g.fillRect(0, 0, w >> 2, h);
                g.fillRect(w - (w >> 2), 0, w >> 2, h);
                g.fillRect(Math.round(w * 0.375), 0, w >> 4, h);
            }
            var shown = new Promise(function (r) { v.requestVideoFrameCallback(function () { r(); }); });
            var playing = v.play();
            st.getVideoTracks()[0].requestFrame();
            await within(Promise.all([playing, shown]), 4000, 'video frame');
            v.pause();
            s.frames++;
            var rc = document.createElement('canvas');
            rc.width = w; rc.height = h;
            var rg = rc.getContext('2d', { willReadFrequently: true });
            rg.drawImage(v, 0, 0, w, h);
            s.ref = bands.map(function (_, i) {
                var d = rg.getImageData(w >> 1, Math.floor((i + 0.5) * bh), 1, 1).data;
                return [d[0], d[1], d[2]];
            });
        };
        s.stop = function () { st.getTracks().forEach(function (t) { t.stop(); }); v.srcObject = null; };
        await s.paint(cols);
        return s;
    }
    /* points of a jelly perimeter (n points, a slightly squashed circle) around (x, y) */
    function jellyPts(x, y, r, n, kx, ky) {
        var pts = [];
        for (var i = 0; i < n; i++) {
            var a = i * 2 * Math.PI / n, rr = r * (1 + 0.035 * Math.sin(3 * a));
            pts.push(x + rr * Math.cos(a) * (kx || 1), y + rr * Math.sin(a) * (ky || 1));
        }
        return pts;
    }
    function sceneCell(id, x, y, r, color, nick, jelly, extra) {
        var c = { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: jelly ? jellyPts(x, y, r, 64) : [], color: color, nick: nick || '' };
        if (jelly) c.maxPointRad = r * 1.04;
        return Object.assign(c, extra || {});
    }
    /* The working copy's PixiJS scene as renderFrame drives it: the frame start, the scene gate
     * (_lmPixiCanScene, which picks the ordered mode where a cell needs it), drawPixiCellScene, the
     * abort of renderFrame when it fails, the present. video uploads counted (_lmSkinGpuPut: a video
     * scene has no picture skins). */
    async function pixiWorld(newSrc, defaults, cfg) {
        var env = lib.makeEnv(defaults, cfg);
        env.window.PIXI = window.PIXI;
        window.__glbScale = cfg.scale;
        var players = {};
        env.window.videoSkinPlayer = players;
        var R = (0, eval)('(' + newSrc + ')')(env);
        var host = document.createElement('div');
        document.body.appendChild(host);
        var dpr = cfg.dpr || 1;
        var main = document.createElement('canvas');
        main.width = W; main.height = H;
        host.appendChild(main);
        R.canvas = main; R.canvasWidth = W / dpr; R.canvasHeight = H / dpr; R.dpr = dpr;
        R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
        R._skinHalf = false; R.cellsColored = {};
        var w = { env: env, R: R, P: null, players: players, puts: 0, host: host, seen: new Map() };
        /* the page's checkVideos (the video skin registry's draw: _lmPixiVideoLayer calls it with the
         * player slot of the cell, lmMultiboxRingPlayer); what it was told is kept in seen */
        var keepCv = window.checkVideos;
        window.checkVideos = cfg.checkVideos || function (url, nick, slot) { w.seen.set(url + '|' + nick + '|' + slot, [url, nick, slot]); };
        w.close = function () {
            try { if (w.P) w.P.renderer.destroy(); } catch (_e) { }
            host.remove();
            if (keepCv) window.checkVideos = keepCv; else delete window.checkVideos;
        };
        if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) { w.close(); throw Error('no PixiJS canvas'); }
        await R._lmPixiStart();
        var P = w.P = R._lmPixi;
        if (!P || P.state !== 'ready') { w.close(); throw Error('PixiJS not ready'); }
        if (dpr !== 1) R._lmPixiResize();
        var ovl = document.createElement('canvas');
        ovl.width = W; ovl.height = H;
        host.appendChild(ovl);
        R.glCanvas = P.canvas; R.overlayCanvas = ovl; R.overlayCtx = ovl.getContext('2d');
        R.ctx = main.getContext('2d');
        w.view = function () {
            var s = R.scale * dpr;
            R.ctx.setTransform(s, 0, 0, s, W / 2 - R.camX * s, H / 2 - R.camY * s);
        };
        w.view();
        var put0 = R._lmSkinGpuPut;
        R._lmSkinGpuPut = function () {
            var ok = put0.apply(this, arguments);
            if (ok) w.puts++;
            return ok;
        };
        /* (the error that made the renderer give PixiJS up, for the report) */
        var fail0 = R._lmPixiFail;
        R._lmPixiFail = function (e) {
            w.failStack = String(e && e.stack || e).split(String.fromCharCode(10)).slice(0, 4).join(' | ');
            return fail0.apply(this, arguments);
        };
        w.cells = function (list) { return lib.makeCells(env, list); };
        /* one frame; o.ord: the ordered mode forced after the gate; o.before / o.after(cells): what the
         * frame draws under / over the cells (the food, the stand-in layers) */
        w.frame = function (cells, o) {
            o = o || {};
            R._lmGlAge = (R._lmGlAge || 0) + 1;
            R._lmPixiFrameStart();
            if (o.before) o.before();
            var gate = false, ok = false, err = '';
            try {
                gate = !!R._lmPixiCanScene(cells);
                if (gate && o.ord) R._lmPxOrd = true;
                if (gate) ok = !!R.drawPixiCellScene(cells);
            } catch (e) { err = String(e && e.message || e); ok = false; }
            var ord = !!R._lmPxOrd;
            if (!ok) {
                R._lmPixiAbortCellScene(P);
                cells.forEach(function (c) { c._webglRendered = false; });
            }
            var f = R._glSkinFrame, native = 0, slots = 0;
            cells.forEach(function (c) { if (c._webglRendered) native++; if (c._lmFgLab === f) slots++; });
            if (ok && o.after) o.after(cells);
            var why = R._lmGlWhy, ownN = (P.textOwnN || 0) + (R._lmPxO && R._lmPxO.ownN || 0);
            var presented = lib.presentFrame(R, P);
            return { gate: gate, ok: ok, ord: ord, native: native, slots: slots, why: why, err: err, presented: presented, ownN: ownN };
        };
        w.read = function () {
            var gl = P.renderer.gl, px = new Uint8Array(W * H * 4);
            gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return px;
        };
        /* the readPixels pixel at a world point */
        w.at = function (px, wx, wy) {
            var s = R.scale * dpr, sx = Math.floor(W / 2 + (wx - R.camX) * s), sy = Math.floor(H / 2 + (wy - R.camY) * s);
            if (sx < 0 || sy < 0 || sx >= W || sy >= H) return null;
            var i = ((H - 1 - sy) * W + sx) * 4;
            return [px[i], px[i + 1], px[i + 2], px[i + 3]];
        };
        /* frames with a short wait between (the uploads run between frames), the last one read in
         * the same task (the drawing buffer is not kept) */
        w.settle = async function (cells, n, o) {
            for (var k = 0; k < (n || 6) - 1; k++) { w.frame(cells, o); await wait(20); }
            var r = w.frame(cells, o);
            if (!w.R._lmPixi || !P.renderer) throw Error('PixiJS was dropped (' + (w.failStack || P.err || P.linkFail || w.R._lmGlWhy) + ')');
            r.px = w.read();
            r.glError = P.renderer.gl.getError();
            return r;
        };
        return w;
    }
    /* six sources with two bands each, as V1 sources */
    var V1 = [[[255, 128, 0], [0, 64, 255]], [[0, 200, 80], [240, 240, 16]], [[200, 0, 200], [16, 200, 200]],
        [[250, 30, 30], [30, 30, 250]], [[128, 64, 0], [255, 255, 255]], [[20, 120, 60], [230, 90, 160]],
        [[90, 90, 90], [255, 200, 120]], [[160, 255, 160], [60, 0, 120]], [[255, 255, 0], [255, 0, 255]]];
    async function sources(n, w, h, cols) {
        var out = [];
        for (var i = 0; i < n; i++) out.push(await streamSource(w || 256, h || 128, (cols || V1)[i]));
        return out;
    }
    function stopAll(list) { list.forEach(function (s) { try { s.stop(); } catch (_e) { } }); }
    /* each video cell shows its source's two bands (upper and lower half of the cell) on the
     * readback px; each plain cell its colour; returns the cells that do not */
    function sampleCells(w, px, cells, look) {
        var bad = [];
        cells.forEach(function (c, i) {
            var want = look(c, i);
            if (!want) return;
            var top = w.at(px, c.x, c.y - c.size * 0.45), bot = w.at(px, c.x, c.y + c.size * 0.45);
            var tol = want.tol || 10;
            if (!near(top, want.top.concat([255]), tol) || !near(bot, want.bottom.concat([255]), tol)) bad.push({ cell: c.targetNick || c.id, top: top, bottom: bot, want: [want.top, want.bottom] });
        });
        return bad;
    }
    function hexRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }

    /* ---- C91 (--video-modes): mode and flag transitions with V1 video sources ---- */
    async function videoModes(newSrc, defaults, cfg) {
        var C = Checks(), jelly = !!cfg.jelly, srcs = await sources(6), w = null;
        try {
            w = await pixiWorld(newSrc, defaults, { scale: 0.5, jelly: jelly, map: { showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: false,
                virusGlow: false, videoSkins: true, videoDestorted: false, customSkins: true } });
            var env = w.env, LM = env.LM, app = env.application, ms = env.defaultmapsettings, win = env.window, R = w.R;
            var urls = srcs.map(function (_, i) { return 'https://skins.test/v' + i + '.webm'; });
            urls.forEach(function (u, i) { app.customSkinsMap['Vid' + i] = u; w.players[u] = srcs[i].video; });
            var spec = [];
            for (var i = 0; i < 6; i++) spec.push(sceneCell(i + 1, -900 + (i % 3) * 900, i < 3 ? -380 : 380, 170, '#405060', 'Vid' + i, jelly));
            spec.push(sceneCell(7, -1350, 0, 110, '#30d040', '', jelly), sceneCell(8, 1350, 0, 110, '#d03040', '', jelly));
            var live = function () {
                var cells = w.cells(spec);
                return cells;
            };
            var vidLook = function (filter) {
                return function (c) {
                    var m = /^Vid(\d)$/.exec(c.targetNick || '');
                    if (m) {
                        var ref = srcs[+m[1]].ref;
                        return filter ? { top: filtered(ref[0], filter), bottom: filtered(ref[1], filter), tol: 12 } : { top: ref[0], bottom: ref[1] };
                    }
                    var b = hexRgb(c.color);
                    if (filter) b = filtered(b, filter);
                    return { top: b, bottom: b, tol: filter ? 12 : 10 };
                };
            };
            var bodyLook = function (c) { var b = hexRgb(c.color); return { top: b, bottom: b }; };
            var step = async function (name, cells, look, o) {
                o = o || {};
                var p0 = w.puts, r;
                try { r = await w.settle(cells, o.frames || 8); } catch (e) { C.add(name, false, 'threw: ' + (e && e.stack || e)); throw e; }
                var bad = look ? sampleCells(w, r.px, cells, look) : [];
                var nativeWant = o.native === undefined ? cells.length : o.native;
                var ok = r.gate && r.ok && r.presented && r.glError === 0 && !r.err && r.native === nativeWant && !bad.length;
                var info = { gate: r.gate, ok: r.ok, ord: r.ord, native: r.native + '/' + cells.length, slots: r.slots, uploads: w.puts - p0, why: r.why, glError: r.glError, err: r.err, bad: bad.slice(0, 3) };
                if (o.uploads !== undefined) ok = ok && w.puts - p0 === o.uploads;
                if (o.uploadsMax !== undefined) ok = ok && w.puts - p0 <= o.uploadsMax;
                if (o.ord !== undefined) ok = ok && r.ord === o.ord;
                if (o.check) ok = o.check(r) && ok;
                C.add(name, ok, info);
                return r;
            };
            var cells = live();
            /* FFA: every source uploaded once, the bands of each */
            await step('FFA: six video cells and two plain ones native, each video cell shows its own source (Canvas2D colours), six uploads', cells, vidLook(null), { uploads: 6, frames: 10 });
            await step('FFA: a stable scene uploads nothing more', cells, vidLook(null), { uploads: 0 });
            /* Full Map and multibox: cells of other connections, own cells of P1 and P2 */
            cells[0].isPlayerCell = true; LM.playerCells = [cells[0]];
            cells[1].isPlayerCellMulti = true; cells[1].spectator = 1; LM.playerCellsMulti = [cells[1]];
            cells[2].spectator = 3; cells[3].spectator = 4; cells[6].spectator = 3;
            LM.multiBoxPlayerExists = true; win.multiboxPlayerEnabled = 0;
            await step('Full Map and multibox: own cells of P1 and P2, cells of two other connections; the same pictures, no upload', cells, vidLook(null), { uploads: 0 });
            LM.gameMode = app.gameMode = ':party';
            await step('Party: the same pictures, no upload', cells, vidLook(null), { uploads: 0 });
            LM.isLegendWorld = true; LM.serverType = 'expandingland';
            await step('Expanding Land server without an active deformation: the same pictures, no upload', cells, vidLook(null), { uploads: 0 });
            LM.isLegendWorld = false; LM.serverType = '';
            LM.gameMode = app.gameMode = ':teams';
            await step('Teams with the video URLs cached: no skins (Cell.draw), all eight bodies native in their colours, no upload (C91)', cells, bodyLook, { uploads: 0 });
            await step('Teams, idle frames: still no upload', cells, bodyLook, { uploads: 0, frames: 12 });
            LM.gameMode = app.gameMode = ':ffa';
            await step('FFA again: the video pictures back (at most one upload a source)', cells, vidLook(null), { uploadsMax: 6 });
            /* a replay: its connection state (renderFrame sets LM._isReplay from LM._lmConnState === 'replay', RP-HOST) */
            LM.ws = 'wss://imsolo.pro.replay/'; LM._lmConnState = 'replay'; LM._isReplay = true; win.replayGreyScale = true;
            await step('Replay grayscale: the ordered frame with the filter, Canvas2D grayscale(100%) of each picture', cells, vidLook('grayscale(100%)'), { uploads: 0, ord: true });
            win.replayGreyScale = false; win.replaySepia = true;
            await step('Replay sepia: Canvas2D sepia(100%) of each picture', cells, vidLook('sepia(100%)'), { uploads: 0, ord: true });
            win.replaySepia = false; LM._lmConnState = 'open'; LM._isReplay = false; LM.ws = 'wss://live.local/';
            await step('Replay ended: no filter left on the live cells', cells, vidLook(null), { uploads: 0 });
            /* Practice: the world is a two-cell snapshot without skins */
            LM.ws = 'lm-practice://local';
            var practice = w.cells([sceneCell(21, -300, 0, 140, '#2050f0', '', jelly), sceneCell(22, 300, 0, 120, '#f0a020', '', jelly)]);
            await step('Practice: a two-cell snapshot without skins, native, no upload', practice, bodyLook, { uploads: 0 });
            var empty = w.cells([]);
            await step('Empty snapshot: a PixiJS frame with nothing in it', empty, null, {
                uploads: 0, check: function (r) { var p = w.at(r.px, cells[0].x, cells[0].y); return !!p && p[3] === 0; }
            });
            LM.ws = 'wss://live.local/';
            cells = live();
            await step('Live again: the video pictures back', cells, vidLook(null), { uploadsMax: 6 });
            ms.videoSkins = false;
            await step('Video skins off: the video URLs are no skin, the bodies native in their colours, no upload (C91)', cells, bodyLook, { uploads: 0 });
            ms.videoSkins = true;
            await step('Video skins on: the pictures back', cells, vidLook(null), { uploadsMax: 6 });
            LM.showCustomSkins = false;
            await step('All skins off: the bodies in their colours, no upload', cells, bodyLook, { uploads: 0 });
            LM.showCustomSkins = true;
            await step('All skins on: the pictures back', cells, vidLook(null), { uploadsMax: 6 });
            /* a video skin that is on but has no player yet: that cell in its own slot (C3), the rest native */
            var gone = w.players[urls[0]];
            delete w.players[urls[0]];
            await step('A video skin without its player: the frame stays on PixiJS, that cell in its own slot (C3), the others native', cells, function (c) { return c.targetNick === 'Vid0' ? null : vidLook(null)(c); },
                { native: 7, uploads: 0, check: function (r) { return r.slots === 1 && r.ord; } });
            ms.videoSkins = false;
            await step('...video skins off with that player still missing: all eight bodies native', cells, bodyLook, { uploads: 0 });
            ms.videoSkins = true;
            w.players[urls[0]] = gone;
            await step('...player and video skins back: every picture, the source of that cell uploaded again', cells, vidLook(null), { uploadsMax: 6 });
            /* #142 NV-V1: zoomed > 512 px cell with <= 512 px video source stays on GPU array (slots === 0) */
            var prevScaleV = R.scale;
            R.scale = 2.0;
            var zoomedSmallVid = w.cells([sceneCell(31, 0, 0, 170, '#405060', 'Vid0', jelly)]);
            await step('Zoomed > 512 px cell with <= 512 px video source stays native on GPU array (no ordered slot)', zoomedSmallVid, vidLook(null), {
                native: 1, uploadsMax: 1, check: function (r) { return r.slots === 0 && !r.ord; }
            });
            R.scale = prevScaleV;
        } catch (e) {
            C.add('the case ran to its end', false, String(e && e.stack || e));
        } finally {
            if (w) w.close();
            stopAll(srcs);
        }
        return { checks: C.list };
    }

    /* ---- shared by C94 and C100: a Canvas2D picture of video cells and its comparison ---- */
    /* Cell.draw of a video-skinned cell, as V1-14 draws it: the body sprite, then the video clipped
     * to the circle, stretched over it or (cover, videoDestorted) its centre square. The centre and
     * radius it drew at (device pixels) are kept in marks: the comparison looks inside them. */
    function standIn(R, c, video, cover, marks) {
        return {
            x: c.x, y: c.y, size: c.size, targetX: c.x, targetY: c.y,
            draw: function (ctx) {
                if (!R.cellsColored[c.color]) R.preDrawCellsColors(c.color);
                ctx.drawImage(R.cellsColored[c.color], this.x - this.size, this.y - this.size, this.size * 2, this.size * 2);
                var m = ctx.getTransform();
                marks.push({ x: m.a * this.x + m.c * this.y + m.e, y: m.b * this.x + m.d * this.y + m.f, r: this.size * m.a });
                if (!video) return;
                ctx.save();
                ctx.beginPath(); ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2); ctx.clip();
                var vw = video.videoWidth, vh = video.videoHeight, sq = Math.min(vw, vh);
                if (cover) ctx.drawImage(video, (vw - sq) / 2, (vh - sq) / 2, sq, sq, this.x - this.size, this.y - this.size, this.size * 2, this.size * 2);
                else ctx.drawImage(video, this.x - this.size, this.y - this.size, this.size * 2, this.size * 2);
                ctx.restore();
            }
        };
    }
    /* the Canvas2D picture (premultiplied, rows as readPixels) of list [{ c, video }]; deformed:
     * each cell through drawLegendWorldDeformedCanvasCell (Expanding Land), else its own draw */
    function refPicture(R, list, cover, deformed) {
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var x = cv.getContext('2d', { willReadFrequently: true }), s = R.scale * (R.dpr || 1), marks = [];
        x.setTransform(s, 0, 0, s, W / 2 - R.camX * s, H / 2 - R.camY * s);
        list.forEach(function (e) {
            var cell = standIn(R, e.c, e.video, cover, marks);
            if (deformed) R.drawLegendWorldDeformedCanvasCell(cell, x, false);
            else cell.draw(x);
        });
        var d = x.getImageData(0, 0, W, H).data, px = new Uint8Array(W * H * 4);
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var si = (yy * W + xx) * 4, di = ((H - 1 - yy) * W + xx) * 4, a = d[si + 3];
            px[di] = Math.round(d[si] * a / 255); px[di + 1] = Math.round(d[si + 1] * a / 255); px[di + 2] = Math.round(d[si + 2] * a / 255); px[di + 3] = a;
        }
        return { px: px, marks: marks };
    }
    /* readPixels px against ref inside 0.85 of each drawn cell's radius: bad = a channel more than 32 off */
    function cmpInside(px, ref) {
        var n = 0, bad = 0, max = 0;
        ref.marks.forEach(function (m) {
            var rr = m.r * 0.85, x0 = Math.max(0, Math.floor(m.x - rr)), x1 = Math.min(W - 1, Math.ceil(m.x + rr)), y0 = Math.max(0, Math.floor(m.y - rr)), y1 = Math.min(H - 1, Math.ceil(m.y + rr));
            for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
                var dx = xx + 0.5 - m.x, dy = yy + 0.5 - m.y;
                if (dx * dx + dy * dy > rr * rr) continue;
                var i = ((H - 1 - yy) * W + xx) * 4, dv = 0;
                for (var k = 0; k < 4; k++) dv = Math.max(dv, Math.abs(px[i + k] - ref.px[i + k]));
                n++;
                if (dv > 32) bad++;
                if (dv > max) max = dv;
            }
        });
        return { n: n, bad: bad, frac: n ? +(bad / n).toFixed(4) : 1, max: max };
    }

    /* ---- C94 (--video-el): video-skinned cells under Expanding Land's deformation ---- */
    async function videoEl(newSrc, defaults, cfg) {
        var C = Checks(), jelly = !!cfg.jelly, w = null;
        var srcs = [];
        try {
            /* three sources, each with side quarters (cover crops them away) */
            var cols = [[[255, 128, 0], [0, 64, 255]], [[0, 200, 80], [240, 240, 16]], [[200, 0, 200], [16, 200, 200]]], sides = [[250, 250, 250], [20, 20, 20], [250, 40, 40]];
            for (var i = 0; i < 3; i++) srcs.push(await streamSource(256, 128, cols[i], sides[i]));
            w = await pixiWorld(newSrc, defaults, { scale: 0.5, camX: 5600, camY: 0, jelly: jelly, map: { showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: false,
                virusGlow: false, videoSkins: true, videoDestorted: false, customSkins: true, jellyPhisycs: jelly } });
            var env = w.env, LM = env.LM, app = env.application, ms = env.defaultmapsettings, R = w.R;
            LM.mapMinX = -7071; LM.mapMaxX = 7071; LM.mapMinY = -7071; LM.mapMaxY = 7071;
            /* (the border debris is gridGl's, not this case's) */
            R.updateLegendWorldMapDebris = function () { };
            R.spawnLegendWorldMapDebris = function () { };
            var urls = srcs.map(function (_, k) { return 'https://skins.test/el' + k + '.webm'; });
            urls.forEach(function (u, k) { app.customSkinsMap['El' + k] = u; w.players[u] = srcs[k].video; });
            /* near the right edge of the map, where the deformation is strongest */
            var spec = [sceneCell(1, 6400, -650, 170, '#405060', 'El0', jelly), sceneCell(2, 5700, 550, 170, '#405060', 'El1', jelly),
                sceneCell(3, 4900, -250, 170, '#405060', 'El2', jelly), sceneCell(4, 6900, 700, 110, '#30d040', '', jelly)];
            var cells = w.cells(spec);
            var list = spec.map(function (sp, k) { return { c: sp, video: k < 3 ? srcs[k].video : null }; });
            var moved = function () {
                return spec.map(function (sp) {
                    var p = R.getLegendWorldMapRenderPoint(sp.x, sp.y, {});
                    return +(Math.hypot(p.x - sp.x, p.y - sp.y) * R.scale).toFixed(2);
                });
            };
            var run = async function (name, o) {
                o = o || {};
                var r;
                try { r = await w.settle(cells, o.frames || 6, { ord: !!o.ord }); } catch (e) { C.add(name, false, 'threw: ' + (e && e.stack || e)); throw e; }
                var cover = !!ms.videoDestorted;
                var deformed = R.isLegendWorldMapDeformationVisible();
                var ref = refPicture(R, list, cover, true), flat = refPicture(R, list, cover, false);
                var got = cmpInside(r.px, ref), off = cmpInside(r.px, flat);
                var ok = r.gate && r.ok && r.presented && r.glError === 0 && !r.err && r.native === cells.length && got.frac <= 0.02;
                if (o.ord !== undefined) ok = ok && r.ord === !!o.ord;
                /* under the deformation the undeformed picture must not match (the comparison sees the move) */
                if (o.control) ok = ok && off.frac >= 0.08;
                if (o.check) ok = o.check(r, got, off) && ok;
                C.add(name, ok, { gate: r.gate, ok: r.ok, ord: r.ord, native: r.native + '/' + cells.length, deformed: deformed, movedPx: moved(), glError: r.glError, err: r.err,
                    againstDeformedCanvas2D: got, againstUndeformed: off });
                return { r: r, got: got, off: off };
            };
            var physics = function (ev, from) {
                R.onLegendWorldMapEvent(ev, 14142, ev === 1 ? 16000 : 12000, 0, 0);
                for (var k = 0; k <= 30; k++) R.updateLegendWorldMapDeformation(from + k * 50);
            };
            await run('Expanding Land server, no deformation: the pictures where Canvas2D has them', { check: function (_r, got, off) { return off.frac <= 0.02; } });
            LM.isLegendWorld = true; LM.serverType = 'expandingland';
            physics(1, 10000);
            var mv = moved();
            C.add('the expansion moves every cell by at least 6 px (the case can see it)', R.isLegendWorldMapDeformationVisible() && Math.min.apply(null, mv) >= 6, { movedPx: mv, strain: R._elMapDeform.strain });
            await run('expansion: the pictures where drawLegendWorldDeformedCanvasCell draws them, not where they were', { control: true });
            await run('expansion, ordered mode', { ord: true, control: true });
            ms.videoDestorted = true;
            await run('expansion, cover (videoDestorted): the centre square of each video', { control: true, check: function (r) {
                /* (and not the stretched video: the cover picture is the one that matches) */
                var st = cmpInside(r.px, refPicture(R, list, false, true));
                C.add('expansion, cover: the stretched Canvas2D picture does not match it', st.frac >= 0.08, st);
                return true;
            } });
            ms.videoDestorted = false;
            /* the identity map: the renderer takes the cell places from the map (getLegendWorldMapRenderPoint) */
            var realMap = R.getLegendWorldMapRenderPoint;
            var identity = function (x, y, out) { out = out || {}; out.x = x; out.y = y; out.localScale = 1; out.weight = 0; return out; };
            R.getLegendWorldMapRenderPoint = identity;
            await run('identity map: the deformation on, its map the identity: the pictures where they were', {
                check: function (_r, got, off) { return off.frac <= 0.02; } });
            /* the identity map's frame against the real deformation's Canvas2D picture: it must fail */
            var idFrame = await w.settle(cells, 4);
            R.getLegendWorldMapRenderPoint = realMap;
            var realRef = refPicture(R, list, false, true), idCmp = cmpInside(idFrame.px, realRef);
            C.add('identity map (negative control): its frame does not pass against the deformed Canvas2D picture', idCmp.frac >= 0.08, idCmp);
            await run('the real map back: the deformed places again', { control: true });
            physics(4, 20000);
            await run('shrink: the pictures where drawLegendWorldDeformedCanvasCell draws them', { control: true });
            await run('shrink, ordered mode', { ord: true, control: true });
            R.resetLegendWorldMapDeformation();
            await run('the deformation over (reset): the pictures back where they were', { check: function (_r, got, off) { return off.frac <= 0.02; } });
            physics(1, 30000);
            LM.isLegendWorld = false; LM.serverType = '';
            /* leaving Expanding Land with a deformation on: renderFrame's update resets it */
            R.updateLegendWorldMapDeformation(40000);
            await run('Expanding Land left during an expansion: no deformation, the pictures where they were', { check: function (_r, got, off) { return off.frac <= 0.02 && !R.isLegendWorldMapDeformationVisible(); } });
        } catch (e) {
            C.add('the case ran to its end', false, String(e && e.stack || e));
        } finally {
            if (w) w.close();
            stopAll(srcs);
        }
        return { checks: C.list };
    }

    /* ---- C100 (--video-combined): eight video cells with their real labels, food, the active
     * multibox ring and a foreground overlay in one scene ---- */
    async function videoCombined(newSrc, defaults, cfg) {
        var C = Checks(), srcs = [], w = null;
        var rnd = (function (a) { return function () { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })(4242);
        var FOOD = ['#ff3b3b', '#33ff66', '#3388ff', '#ffcc00', '#cc33ff', '#00e5ff'], food = [];
        /* the food in a strip under the cells (the ring annuli stay clear of it) */
        for (var f = 0; f < 400; f++) food.push({ id: 800000 + f, x: (rnd() - 0.5) * 3600, y: 860 + rnd() * 150, size: 10 + rnd() * 3, color: FOOD[f % 6], invisible: false, isFood: true, removed: false });
        var spec = [];
        for (var i = 0; i < 8; i++) spec.push(sceneCell(i + 1, -1500 + (i % 4) * 1000, i < 4 ? -500 : 500, 200, '#405060', 'Vid' + i, false, i === 0 ? { own: 1 } : i === 1 ? { own: 2 } : {}));
        var opts = function (ord, R) {
            return {
                ord: ord,
                before: function () { if (!R.drawPixiFood(food)) throw Error('drawPixiFood declined'); },
                /* the foreground: a stand-in layer over the cells (drawMiscRings' layer), across cell 3 */
                after: function () {
                    var c = R._lmPixiCtxFor(4);
                    if (!c) throw Error('no stand-in context for the foreground');
                    c.save(); c.globalAlpha = 0.5; c.fillStyle = '#ffffff'; c.fillRect(350, -660, 260, 160); c.restore();
                }
            };
        };
        /* P2: a live multibox unit (slot 2) that owns cell 2 (_lmMbOwnLive; lmMbUnitValid asks the
         * page's lmMbPlayers whether it is current) */
        var unit = { player: true, number: 1, slotId: 2, connectionGeneration: 7, _lmOwnsId: function (id) { return id === 2; } };
        var keepPlayers = window.lmMbPlayers;
        window.lmMbPlayers = { isCurrent: function (u) { return u === unit; } };
        var mk = async function (own) {
            var v = await pixiWorld(newSrc, defaults, { scale: 0.5, map: { showGrid: false, noNames: false, showMass: true, namesStroke: true, massStroke: true, shortMass: false,
                showCellShadows: false, cellContours: false, virusGlow: false, videoSkins: true, videoDestorted: false, customSkins: true,
                cellStrokePlayer: true, mbRingsP1: true, mbRingsP2: true, mbRingsActiveOnly: true } });
            var env = v.env;
            env.application.setAutoHideCellInfo = function () { return false; };
            env.window.LM_DPR = 1;
            env.window.legendmod5 = { mergeTimer: false };
            env.LM.multiBoxPlayerExists = true; env.window.multiboxPlayerEnabled = 0;
            srcs.forEach(function (s, k) { var u = 'https://skins.test/c' + k + '.webm'; env.application.customSkinsMap['Vid' + k] = u; v.players[u] = s.video; });
            if (own === 'direct') v.R._lmTextAtlasGet = function () { return null; };
            v.cellsNow = v.cells(spec);
            v.cellsNow[1]._lmOwner = unit; v.cellsNow[1]._lmGen = 7;
            return v;
        };
        var diff = function (a, b) {
            var max = 0, over1 = 0;
            for (var q = 0; q < a.length; q++) { var d = Math.abs(a[q] - b[q]); if (d > max) max = d; if (d > 1) over1++; }
            return { max: max, over1: over1 };
        };
        var base = function (r, cells) { return r.gate && r.ok && r.presented && r.glError === 0 && !r.err && r.native === cells.length; };
        var info = function (r, cells) { return { gate: r.gate, ok: r.ok, ord: r.ord, native: r.native + '/' + cells.length, slots: r.slots, ownN: r.ownN, glError: r.glError, err: r.err }; };
        /* the ring of a cell (inside its edge): pixels of the annulus 30 px in from its edge that
         * differ by more than 16 from the frame without multibox rings */
        var annulus = function (px, off, R, c) {
            var s = R.scale, cx = W / 2 + (c.x - R.camX) * s, cy = H / 2 + (c.y - R.camY) * s, r0 = c.size * s - 30, r1 = c.size * s + 2, n = 0;
            for (var yy = Math.floor(cy - r1); yy <= Math.ceil(cy + r1); yy++) for (var xx = Math.floor(cx - r1); xx <= Math.ceil(cx + r1); xx++) {
                var d = Math.hypot(xx + 0.5 - cx, yy + 0.5 - cy);
                if (d < r0 || d > r1 || xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
                var i = ((H - 1 - yy) * W + xx) * 4, dv = 0;
                for (var k = 0; k < 4; k++) dv = Math.max(dv, Math.abs(px[i + k] - off[i + k]));
                if (dv > 16) n++;
            }
            return n;
        };
        /* the Canvas2D labels of the cells (Cell's setNick / drawNick, setMass / drawMass of the
         * working copy) over the PixiJS frame without labels: the change against it, rows as readPixels */
        var c2dLabels = function (w0, bare, kind) {
            var make = (0, eval)('(' + window.__glbC2d + ')')(w0.env), R = w0.R, s = R.scale;
            var cv = document.createElement('canvas');
            cv.width = W; cv.height = H;
            var x = cv.getContext('2d', { willReadFrequently: true }), img = x.createImageData(W, H), d = img.data;
            for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
                var si = ((H - 1 - yy) * W + xx) * 4, di = (yy * W + xx) * 4, a = bare[si + 3];
                d[di + 3] = a;
                for (var k = 0; k < 3; k++) d[di + k] = a ? Math.min(255, Math.round(bare[si + k] * 255 / a)) : 0;
            }
            x.putImageData(img, 0, 0);
            x.setTransform(s, 0, 0, s, W / 2 - R.camX * s, H / 2 - R.camY * s);
            spec.forEach(function (sp) {
                var c = make({ x: sp.x, y: sp.y, size: sp.size, isVirus: false, targetNick: sp.nick, nick: sp.nick, isPlayerCell: sp.own === 1, isPlayerCellMulti: sp.own === 2, margin: 0, virMassSize: 26 });
                c.setDrawing(); c.setDrawingScale();
                if (kind === 'nick' && c.setNick(c.targetNick)) c.drawNick(x);
                if (kind === 'mass' && c.setMass(c.size)) c.drawMass(x);
            });
            x.setTransform(1, 0, 0, 1, 0, 0);
            var o = x.getImageData(0, 0, W, H).data, px = new Uint8Array(W * H * 4);
            for (yy = 0; yy < H; yy++) for (xx = 0; xx < W; xx++) {
                var s2 = (yy * W + xx) * 4, d2 = ((H - 1 - yy) * W + xx) * 4, a2 = o[s2 + 3];
                px[d2] = Math.round(o[s2] * a2 / 255); px[d2 + 1] = Math.round(o[s2 + 1] * a2 / 255); px[d2 + 2] = Math.round(o[s2 + 2] * a2 / 255); px[d2 + 3] = a2;
            }
            return px;
        };
        /* the centre of what a label changed inside each cell: the pixels whose largest channel
         * change is over 24, each counted once (a weight by the size of the change would depend
         * on the picture under the label) */
        var centres = function (px, bare, R) {
            var s = R.scale;
            return spec.map(function (sp) {
                var cx = W / 2 + (sp.x - R.camX) * s, cy = H / 2 + (sp.y - R.camY) * s, rr = sp.size * s * 0.95, sw = 0, sx = 0, sy = 0;
                for (var yy = Math.floor(cy - rr); yy <= Math.ceil(cy + rr); yy++) for (var xx = Math.floor(cx - rr); xx <= Math.ceil(cx + rr); xx++) {
                    var i = ((H - 1 - yy) * W + xx) * 4, wt = 0;
                    for (var k = 0; k < 3; k++) wt = Math.max(wt, Math.abs(px[i + k] - bare[i + k]));
                    if (wt <= 24) continue;
                    sw++; sx += xx + 0.5; sy += yy + 0.5;
                }
                return sw ? [+(sx / sw).toFixed(2), +(sy / sw).toFixed(2), sw] : null;
            });
        };
        try {
            srcs = await sources(8);
            w = await mk(null);
            var R = w.R, ms = w.env.defaultmapsettings, cells = w.cellsNow;
            var a0 = await w.settle(cells, 10, opts(false, R));
            C.add('ordinary frame: eight video cells native, food, labels, the ring and the foreground on PixiJS', base(a0, cells) && a0.ord === false, info(a0, cells));
            var a1 = await w.settle(cells, 4, opts(true, R));
            var od = diff(a0.px, a1.px);
            C.add('ordered frame = ordinary frame (every byte within 1)', base(a1, cells) && a1.ord === true && od.max <= 1, Object.assign(info(a1, cells), od));
            /* the active ring: P1 (env.activeSlot unset) has it, P2 and the other cells not */
            w.env.LM.multiBoxPlayerExists = false; ms.cellStrokePlayer = false;
            var noRings = (await w.settle(cells, 4, opts(false, R))).px;
            w.env.LM.multiBoxPlayerExists = true; ms.cellStrokePlayer = true;
            var ringP1 = annulus(a0.px, noRings, R, cells[0]), ringP2 = annulus(a0.px, noRings, R, cells[1]), ringNone = annulus(a0.px, noRings, R, cells[5]);
            C.add('legacy outline setting draws no ring around P1 or other cells', ringP1 <= 20 && ringP2 <= 20 && ringNone <= 20, { P1: ringP1, P2: ringP2, other: ringNone });
            w.env.activeSlot = 2;
            var a2 = await w.settle(cells, 4, opts(false, R));
            var r1b = annulus(a2.px, noRings, R, cells[0]), r2b = annulus(a2.px, noRings, R, cells[1]);
            C.add('P2 active: no own-cell outline even with legacy settings', base(a2, cells) && r2b <= 20 && r1b <= 20, { P1: r1b, P2: r2b });
            var a2o = await w.settle(cells, 4, opts(true, R));
            C.add('P2 active, ordered = ordinary', base(a2o, cells) && diff(a2.px, a2o.px).max <= 1, diff(a2.px, a2o.px));
            w.env.activeSlot = 1;
            /* the labels where Canvas2D has them: nick and mass each against the frame without labels */
            ms.noNames = true; ms.showMass = false;
            var bare = (await w.settle(cells, 4, opts(false, R))).px;
            ms.noNames = false;
            var nickF = (await w.settle(cells, 4, opts(false, R))).px;
            ms.noNames = true; ms.showMass = true;
            var massF = (await w.settle(cells, 4, opts(false, R))).px;
            ms.noNames = false;
            ['nick', 'mass'].forEach(function (kind) {
                var got = centres(kind === 'nick' ? nickF : massF, bare, R), want = centres(c2dLabels(w, bare, kind), bare, R), worst = 0, missing = 0, d = [];
                got.forEach(function (g, k) {
                    var c2 = want[k];
                    if (!g || !c2) { missing++; d.push(null); return; }
                    d.push([+(g[0] - c2[0]).toFixed(2), +(g[1] - c2[1]).toFixed(2)]);
                    worst = Math.max(worst, Math.abs(g[0] - c2[0]), Math.abs(g[1] - c2[1]));
                });
                C.add('every ' + kind + ' centre within 1 px of Canvas2D\'s (over the video pictures)', !missing && worst <= 1, { worst: +worst.toFixed(2), missing: missing, dxdy: d, pixi: got, canvas2d: want });
            });
            w.close(); w = null;
            /* the same scene with every label in a texture of its own (no atlas), from cold entries */
            w = await mk('direct');
            var R2 = w.R, cells2 = w.cellsNow;
            var b0 = await w.settle(cells2, 10, opts(false, R2));
            var sd = diff(a0.px, b0.px);
            C.add('standalone labels (no atlas) = the atlas frame (every byte within 1)', base(b0, cells2) && b0.ownN >= 16 && sd.max <= 1, Object.assign(info(b0, cells2), sd));
            var b1 = await w.settle(cells2, 4, opts(true, R2));
            var sd1 = diff(a0.px, b1.px);
            C.add('standalone labels, ordered = the atlas frame (every byte within 1)', base(b1, cells2) && b1.ord === true && sd1.max <= 1, Object.assign(info(b1, cells2), sd1));
        } catch (e) {
            C.add('the case ran to its end', false, String(e && e.stack || e));
        } finally {
            if (w) w.close();
            stopAll(srcs);
            if (keepPlayers) window.lmMbPlayers = keepPlayers; else delete window.lmMbPlayers;
        }
        return { checks: C.list };
    }

    /* ---- C93 (--video-reconcile): the reconciled multibox scene of lib/mbplayers.js (six
     * players, Full Map tiles, the real hide step) on PixiJS: a provisional unit's own cell is
     * hidden and the main copy drawn for it (_lmOwnProxy) shows the owner's video, not the one of
     * its own name ---- */
    async function videoReconcile(newSrc, defaults, sc) {
        var C = Checks(), srcs = [], w = null;
        var keepPlayers = window.lmMbPlayers;
        try {
            /* six owner sources (Prof1..Prof6) and a decoy for the main copy's own name */
            srcs = await sources(7);
            var urlOf = {}, colOf = {};
            sc.nicks.forEach(function (n, k) { urlOf[n] = 'https://skins.test/r' + k + '.webm'; colOf[n] = k; });
            w = await pixiWorld(newSrc, defaults, { scale: 0.5, map: { showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: false,
                virusGlow: false, videoSkins: true, videoDestorted: false, customSkins: true } });
            var env = w.env, LM = env.LM, app = env.application, R = w.R;
            sc.nicks.forEach(function (n) { app.customSkinsMap[n] = urlOf[n]; w.players[urlOf[n]] = srcs[colOf[n]].video; });
            /* the units as the scene left them (lmMbUnitValid asks the page's lmMbPlayers) */
            var units = {};
            sc.units.forEach(function (u) {
                var ids = u.ids.slice();
                units[u.number] = { player: true, number: u.number, slotId: u.slotId, connectionGeneration: u.gen, _lmOwnsId: function (id) { return ids.indexOf(id) >= 0; } };
            });
            window.lmMbPlayers = { isCurrent: function (u) { return !!u && units[u.number] === u; } };
            LM.multiBoxPlayerExists = true;
            var cells = w.cells(sc.cells.map(function (c) { return sceneCell(c.id, c.x, c.y, c.size, c.color, c.nick, false); }));
            LM.playerCells = []; LM.playerCellsMulti = [];
            sc.cells.forEach(function (s, k) {
                var c = cells[k];
                c.spectator = s.spectator; c.isPlayerCell = s.isPlayerCell; c.isPlayerCellMulti = s.isPlayerCellMulti; c.invisible = s.invisible; c._lmGen = s.gen;
                if (s.owner) c._lmOwner = units[s.owner];
                if (s.isPlayerCell && !s.spectator) LM.playerCells.push(c);
                if (s.isPlayerCellMulti) LM.playerCellsMulti.push(c);
            });
            sc.cells.forEach(function (s, k) { if (s.proxyOf >= 0) cells[k]._lmOwnProxy = cells[s.proxyOf]; });
            var shown = cells.filter(function (c) { return !c.invisible; });
            var proxy = cells[sc.proxy], owner = cells[sc.owner];
            var look = function (c) {
                var n = (c._lmOwnProxy || c).targetNick, s = srcs[colOf[n]];
                return s ? { top: s.ref[0], bottom: s.ref[1] } : null;
            };
            var run = async function (name, o) {
                w.seen.clear();
                var r = await w.settle(cells, o.frames || 8, { ord: !!o.ord });
                var bad = sampleCells(w, r.px, shown, o.look || look);
                var seen = Array.from(w.seen.values());
                var ok = r.gate && r.ok && r.presented && r.glError === 0 && !r.err && r.native === shown.length && !bad.length;
                if (o.check) ok = o.check(seen, r) && ok;
                C.add(name, ok, { gate: r.gate, ok: r.ok, ord: r.ord, native: r.native + '/' + shown.length, glError: r.glError, err: r.err, bad: bad.slice(0, 3),
                    seen: seen.filter(function (v) { return v[0] === urlOf[owner.targetNick] || v[0] === urlOf[proxy.targetNick]; }) });
            };
            var ownerUrl = urlOf[owner.targetNick], decoyUrl = urlOf[proxy.targetNick];
            C.add('the scene: the unit\'s own cell hidden, the main copy drawn with _lmOwnProxy = it, two names', owner.invisible && !proxy.invisible && proxy._lmOwnProxy === owner &&
                owner.targetNick !== proxy.targetNick && !!ownerUrl && !!decoyUrl, { owner: owner.targetNick, copy: proxy.targetNick });
            var viaOwner = function (seen) {
                return seen.some(function (v) { return v[0] === ownerUrl && v[2] === sc.slot; }) && !seen.some(function (v) { return v[0] === decoyUrl; });
            };
            await run('every drawn cell shows its player\'s video; the main copy the owner\'s (slot ' + sc.slot + ' to checkVideos), never its own name\'s', { check: viaOwner });
            await run('the same in the ordered mode', { ord: true, check: viaOwner });
            /* negative control: without the mark the main copy is the enemy of its own name */
            proxy._lmOwnProxy = null;
            await run('without _lmOwnProxy (negative control): the main copy shows its own name\'s video, slot 0', { look: function (c) {
                var s = srcs[colOf[c.targetNick]];
                return s ? { top: s.ref[0], bottom: s.ref[1] } : null;
            }, check: function (seen) { return seen.some(function (v) { return v[0] === decoyUrl && !v[2]; }) && !seen.some(function (v) { return v[0] === ownerUrl; }); } });
            proxy._lmOwnProxy = owner;
            await run('the mark back: the owner\'s video again', { check: viaOwner });
        } catch (e) {
            C.add('the case ran to its end', false, String(e && e.stack || e));
        } finally {
            if (w) w.close();
            stopAll(srcs);
            if (keepPlayers) window.lmMbPlayers = keepPlayers; else delete window.lmMbPlayers;
        }
        return { checks: C.list };
    }

    /* ---- --freshness-controlled: a file-backed video (a MediaRecorder webm blob, src not
     * srcObject) under the real registry (lmVideoSkinRegistry of video-skins.js: its frameClock
     * counts the decoded frames through requestVideoFrameCallback). The callback is then held
     * while the video plays on: the frame serial stays, the decoder advances (its playback
     * quality count grows), and the PixiJS layer must follow the picture, not keep the old one ---- */
    async function freshnessControlled(newSrc, defaults, registrySrc) {
        var C = Checks(), w = null, v = null, url = null, keepReg = window._lmVideoSkins;
        var COLS = [[230, 40, 40], [40, 200, 70], [40, 90, 230], [235, 200, 40]], SEG = 1200;
        try {
            /* the recording: four colours, SEG ms each, the canvas repainted at 30 fps (a frame each time) */
            var cv = document.createElement('canvas');
            cv.width = 256; cv.height = 128;
            var g = cv.getContext('2d'), st = cv.captureStream(30);
            var mime = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].filter(function (m) { return window.MediaRecorder && MediaRecorder.isTypeSupported(m); })[0];
            if (!mime) return { why: 'no MediaRecorder webm encoder in this Chrome' };
            var rec = new MediaRecorder(st, { mimeType: mime }), parts = [];
            rec.ondataavailable = function (e) { if (e.data && e.data.size) parts.push(e.data); };
            var t0 = performance.now(), k = 0;
            var paint = function () {
                var seg = Math.min(COLS.length - 1, Math.floor((performance.now() - t0) / SEG));
                g.fillStyle = css(COLS[seg]); g.fillRect(0, 0, 256, 128);
                g.fillStyle = (k++ & 1) ? '#000001' : '#010000'; g.fillRect(0, 0, 2, 2);
            };
            paint();
            rec.start(250);
            var iv = setInterval(paint, 33);
            await wait(SEG * COLS.length + 150);
            clearInterval(iv);
            var stopped = new Promise(function (r) { rec.onstop = r; });
            rec.stop();
            await within(stopped, 4000, 'recording');
            st.getTracks().forEach(function (t) { t.stop(); });
            url = URL.createObjectURL(new Blob(parts, { type: 'video/webm' }));
            v = document.createElement('video');
            v.muted = true; v.playsInline = true; v.loop = true; v.src = url;
            /* (in the page, as a shown element: its decoded frames are presented, which is what
             * requestVideoFrameCallback reports) */
            v.style.cssText = 'position:fixed;left:0;top:0;width:64px;height:32px';
            document.body.appendChild(v);
            await within(new Promise(function (r, j) { v.onloadeddata = r; v.onerror = function () { j(Error('the recording does not play')); }; }), 4000, 'loadeddata');
            /* the real registry, its element ours (createVideo), its timers off */
            var reg = (0, eval)('(' + registrySrc + ')')({
                now: function () { return Date.now(); }, createVideo: function () { return v; }, startTimer: function () { return 1; }, clearTimer: function () { },
                top5: function () { return []; }, cells: function () { return []; }, own: function () { return {}; },
                settings: function () { return { music2: false, proportional: false, level: 0 }; }, mixVol: function (x) { return x; }
            });
            window._lmVideoSkins = reg;
            var skinUrl = 'https://skins.test/fresh.webm';
            w = await pixiWorld(newSrc, defaults, { scale: 0.5, checkVideos: function () { }, map: { showGrid: false, noNames: true, showMass: false,
                showCellShadows: false, cellContours: false, virusGlow: false, videoSkins: true, videoDestorted: false, customSkins: true } });
            w.env.application.customSkinsMap.Fresh = skinUrl;
            w.players[skinUrl] = v;
            var cells = w.cells([sceneCell(1, 0, 0, 200, '#405060', 'Fresh', false)]);
            var colourNow = function () {
                var c2 = document.createElement('canvas');
                c2.width = 64; c2.height = 32;
                var x2 = c2.getContext('2d', { willReadFrequently: true });
                x2.drawImage(v, 0, 0, 64, 32);
                var d = x2.getImageData(32, 16, 1, 1).data;
                return [d[0], d[1], d[2]];
            };
            var quality = function () { var q = v.getVideoPlaybackQuality(); return q.totalVideoFrames - q.droppedVideoFrames; };
            /* frames until the picture is the video's current one (the same task reads both) */
            var follow = async function (ms) {
                var t = performance.now(), r = null, want = null, got = null;
                while (performance.now() - t < ms) {
                    r = await w.settle(cells, 2);
                    want = colourNow(); got = w.at(r.px, 0, -60);
                    if (near(got, want.concat([255]), 24)) return { ok: true, got: got, want: want, r: r };
                }
                return { ok: false, got: got, want: want, r: r };
            };
            /* 1: the registry takes the URL (its first draw; later draws would start a stopped video
             * again, so the case moves the video itself). requestVideoFrameCallback is held from the
             * start (callbacks kept, run only when the case presents a frame): its clock counts the
             * frames the case presents, none while the decoder plays on */
            reg.draw(skinUrl, 'Fresh', 0);
            v.pause(); v.loop = false;
            await within(new Promise(function (r) { v.addEventListener('seeked', r, { once: true }); v.currentTime = 0; }), 4000, 'seek');
            var held = [], hid = 0;
            v.requestVideoFrameCallback = function (cb) { held.push(cb); return ++hid; };
            v.cancelVideoFrameCallback = function () { };
            var present = function () { var cbs = held.splice(0); cbs.forEach(function (cb) { cb(performance.now(), { presentedFrames: 0 }); }); return cbs.length; };
            await w.settle(cells, 2);
            var clock = reg.state(skinUrl) && reg.state(skinUrl).frameClock, presented = present();
            var first = await follow(1500);
            C.add('the file video under the real registry: its clock counts a presented frame (frameClock), that picture on PixiJS', first.ok && !!clock && clock.presented && clock.serial > 0 && presented === 1 && !v.srcObject,
                { got: first.got, want: first.want, serial: clock && clock.serial, presented: clock && clock.presented, mime: mime });
            /* 2: the video played on to its next colour and stopped there, no frame presented to the
             * clock: the picture must follow (#74 freshness: the playback count moved) */
            var advance = async function () {
                var from = colourNow(), t = performance.now();
                await v.play().catch(function () { });
                while (near(colourNow(), from, 24) && performance.now() - t < 4000) await wait(10);
                v.pause();
                var f2 = await follow(1000);
                return { want: f2.want, got: f2.got, ok: f2.ok && !near(f2.want, from, 24), serial: clock.serial, quality: quality(), t: +v.currentTime.toFixed(2) };
            };
            var serial0 = clock.serial, q0 = quality(), seen = [];
            for (var round = 0; round < 3; round++) seen.push(await advance());
            C.add('requestVideoFrameCallback held: the serial stays while the decoder advances (playback count, time)',
                seen.every(function (s) { return s.serial === serial0; }) && seen[2].quality > q0 && seen[2].t > seen[0].t,
                { serial: [serial0].concat(seen.map(function (s) { return s.serial; })), quality: [q0].concat(seen.map(function (s) { return s.quality; })), t: seen.map(function (s) { return s.t; }), held: held.length });
            C.add('...and the PixiJS picture follows the video through its three colour changes under the same serial', seen.every(function (s) { return s.ok; }), seen);
            /* 3: the held callback run: the clock counts again, the picture still the current one */
            var released = present();
            delete v.requestVideoFrameCallback; delete v.cancelVideoFrameCallback;
            var last = await follow(1500);
            C.add('released: the clock counts again, the picture the current one', last.ok && released === 1 && clock.serial > serial0, { released: released, got: last.got, want: last.want, serial: clock.serial });
        } catch (e) {
            C.add('the case ran to its end', false, String(e && e.stack || e));
        } finally {
            if (w) w.close();
            if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); } catch (_e) { } }
            if (url) URL.revokeObjectURL(url);
            if (keepReg) window._lmVideoSkins = keepReg; else delete window._lmVideoSkins;
        }
        return { checks: C.list };
    }

    /* ---- --font-face (#74 PX-69..71): label rasters and the font revision (_lmFontRev, the
     * FontFaceSet loadingdone watcher of runtime-globals.js) on PixiJS: a local face loaded
     * between frames, a load that fails, and a page without document.fonts ---- */
    async function fontFace(newSrc, defaults, o) {
        var C = Checks(), worlds = [], urls = [];
        var watch = (0, eval)('(function (window) {\n' + o.watcher + '\n})');
        var ttf = Uint8Array.from(atob(o.ttf), function (ch) { return ch.charCodeAt(0); });
        var faceUrl = function (bytes, type) { var u = URL.createObjectURL(new Blob([bytes], { type: type })); urls.push(u); return u; };
        var event = function (name, ms) { return within(new Promise(function (r) { document.fonts.addEventListener(name, r, { once: true }); }), ms || 4000, name); };
        var mk = async function (fam, watcher) {
            var w = await pixiWorld(newSrc, defaults, { scale: 1, map: { showGrid: false, noNames: false, showMass: true, namesStroke: true, massStroke: true, shortMass: false,
                showCellShadows: false, cellContours: false, virusGlow: false, customSkins: false },
                settings: { namesColor: '#ff0000', namesStrokeColor: '#800000', massColor: '#0000ff', massStrokeColor: '#000080', textAlpha: 1, namesFontFamily: fam, massFontFamily: fam } });
            worlds.push(w);
            w.env.application.setAutoHideCellInfo = function () { return false; };
            w.env.window.LM_DPR = 1;
            w.env.window.legendmod5 = { mergeTimer: false };
            if (watcher) watch(w.env.window);
            w.cellsNow = w.cells([sceneCell(1, -260, 0, 170, '#000000', 'Legend Wq', false), sceneCell(2, 260, 40, 120, '#000000', 'agar fox', false)]);
            return w;
        };
        var shot = async function (w) {
            var r = await w.settle(w.cellsNow, 3);
            var ink = 0;
            for (var q = 0; q < r.px.length; q += 4) if (r.px[q] > 64 || r.px[q + 2] > 64) ink++;
            return { r: r, px: r.px, ink: ink, ok: r.gate && r.ok && r.presented && r.glError === 0 && !r.err && r.native === w.cellsNow.length };
        };
        var diff = function (a, b) {
            var max = 0, n = 0;
            for (var q = 0; q < a.length; q++) { var d = Math.abs(a[q] - b[q]); if (d > max) max = d; if (d > 1) n++; }
            return { max: max, over1: n };
        };
        var keepFonts = Object.getOwnPropertyDescriptor(document, 'fonts');
        try {
            /* 1: no watcher (the revision never moves): the face loaded between frames, the cached
             * labels keep the fallback font, while a renderer made after the load shows the face */
            var w1 = await mk('LmFaceA', false), a1 = await shot(w1);
            var fa = new FontFace('LmFaceA', 'url(' + faceUrl(ttf, 'font/ttf') + ')');
            document.fonts.add(fa);
            var done = event('loadingdone');
            await fa.load(); await done;
            var b1 = await shot(w1), c1 = await shot(await mk('LmFaceA', false));
            var stale = diff(a1.px, b1.px), face = diff(b1.px, c1.px);
            C.add('without the watcher (negative control): the labels cached before the load keep the fallback font, a renderer made after it shows the face',
                a1.ok && b1.ok && c1.ok && a1.ink > 200 && fa.status === 'loaded' && w1.env.window._lmFontRev === undefined && stale.max <= 1 && face.over1 > 200,
                { status: fa.status, rev: w1.env.window._lmFontRev, staleVsBefore: stale, staleVsFresh: face, ink: a1.ink });
            /* 2: the watcher on: the load between frames moves the revision, the next frame has the
             * face in every label (nick and mass), as a renderer made after the load */
            var w2 = await mk('LmFaceB', true), a2 = await shot(w2), rev0 = w2.env.window._lmFontRev || 0;
            var fb = new FontFace('LmFaceB', 'url(' + faceUrl(ttf, 'font/ttf') + ')');
            document.fonts.add(fb);
            done = event('loadingdone');
            await fb.load(); await done;
            var rev1 = w2.env.window._lmFontRev || 0, b2 = await shot(w2), c2 = await shot(await mk('LmFaceB', false));
            var moved = diff(a2.px, b2.px), same = diff(b2.px, c2.px);
            C.add('a local face loaded between frames: one more revision, the next frame\'s labels in the face (each byte within 1 of a renderer made after the load)',
                a2.ok && b2.ok && c2.ok && rev1 === rev0 + 1 && moved.over1 > 200 && same.max <= 1, { rev: [rev0, rev1], beforeVsAfter: moved, afterVsFresh: same });
            /* 3: a load that fails: loadingdone counted once (loadingerror is not), frames go on, labels as before */
            var bad = new FontFace('LmBadFace', 'url(' + faceUrl(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), 'font/ttf') + ')');
            document.fonts.add(bad);
            var err = event('loadingerror'), threw = false;
            await bad.load().catch(function () { threw = true; });
            await err.catch(function () { });
            await wait(50);
            var rev2 = w2.env.window._lmFontRev || 0, b3 = await shot(w2), kept = diff(b2.px, b3.px);
            C.add('a failed load: one revision (loadingdone; loadingerror not counted), the frames on PixiJS, the labels unchanged (each byte within 1)',
                threw && bad.status === 'error' && rev2 === rev1 + 1 && b3.ok && kept.max <= 1, { status: bad.status, rev: [rev1, rev2], vsBefore: kept });
            document.fonts.delete(bad);
            /* 4: no FontFaceSet (document.fonts shadowed by an own property): no watcher, revision 0,
             * the labels drawn */
            Object.defineProperty(document, 'fonts', { value: undefined, configurable: true });
            var w4 = await mk('LmFaceB', true), a4 = await shot(w4), rev4 = w4.env.window._lmFontRev, watch4 = w4.env.window._lmFontWatch;
            if (keepFonts) Object.defineProperty(document, 'fonts', keepFonts); else delete document.fonts;
            C.add('no FontFaceSet: no watcher, the revision stays unset, the labels drawn on PixiJS', a4.ok && a4.ink > 200 && rev4 === undefined && watch4 === undefined && !!document.fonts,
                { rev: rev4, watch: watch4 === undefined ? 'none' : 'set', ink: a4.ink });
        } catch (e) {
            C.add('the case ran to its end', false, String(e && e.stack || e));
        } finally {
            if (Object.getOwnPropertyDescriptor(document, 'fonts')) { if (keepFonts) Object.defineProperty(document, 'fonts', keepFonts); else delete document.fonts; }
            worlds.forEach(function (w) { w.close(); });
            urls.forEach(function (u) { URL.revokeObjectURL(u); });
        }
        return { checks: C.list };
    }
    /* --overlay-top (POSTR-RETIRE-B2): the overlay (a 2D canvas off the page) in the PixiJS top layer.
     * The death cinematic in the first 15% of the join entrance (_lmOvFade < 1): the layers under the
     * overlay faded by the erase sprite (each cell byte times the fade), the overlay opaque; a present
     * that throws: the overlay drawn on #canvas in that frame; without PixiJS: #canvas faded, the
     * overlay opaque on it */
    async function overlayTop(newSrc, defaults) {
        var C = Checks(), w = null;
        /* the overlay's red square, in its pixels (= the screen's: W x H, dpr 1) */
        var SQ = [60, 60, 120, 120];
        var at = function (px, sx, sy) { var i = ((H - 1 - sy) * W + sx) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; };
        try {
            w = await pixiWorld(newSrc, defaults, { scale: 1, map: { showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: false, virusGlow: false, customSkins: false } });
            var R = w.R, P = w.P, ov = R.overlayCanvas, ox = R.overlayCtx;
            R._lmOvRot = 0; R._lmOvScale = 1; R._lmOvX = W / 2; R._lmOvY = H / 2;
            var cells = w.cells([sceneCell(1, 0, 0, 200, '#20c040', '', false)]);
            var showOverlay = function (on) {
                ox.setTransform(1, 0, 0, 1, 0, 0);
                ox.clearRect(0, 0, ov.width, ov.height);
                if (on) { ox.fillStyle = '#ff0000'; ox.fillRect(SQ[0], SQ[1], SQ[2], SQ[3]); }
                ov.style.display = on ? 'block' : 'none';
            };
            /* 1: no fade, the overlay hidden: the cell as drawn */
            R._lmOvFade = 1; showOverlay(false);
            var r1 = await w.settle(cells, 4), cell1 = w.at(r1.px, 0, 0), sq1 = at(r1.px, SQ[0] + 10, SQ[1] + 10);
            /* 2: died 10% into the entrance: fade (0.1 / 0.15)^2, the overlay shown */
            var fade = (0.1 / 0.15) * (0.1 / 0.15);
            R._lmOvFade = fade; showOverlay(true);
            var r2 = await w.settle(cells, 4), cell2 = w.at(r2.px, 0, 0), sq2 = at(r2.px, SQ[0] + 10, SQ[1] + 10), empty2 = at(r2.px, W - 5, H - 5);
            var want = cell1.map(function (v) { return v * fade; });
            C.add('the entrance\'s fade with the death cinematic: the cell under the overlay times the fade (each premultiplied byte within 2), the overlay\'s square opaque red, empty canvas still empty',
                r1.presented && r2.presented && r1.glError === 0 && r2.glError === 0 && cell1[3] === 255 && near(cell2, want, 2) && sq2.join() === '255,0,0,255' && sq1[3] === 0 && empty2.join() === '0,0,0,0',
                { cell1: cell1, cell2: cell2, want: want.map(Math.round), sq1: sq1, sq2: sq2, empty2: empty2 });
            /* 3: the fade over: the cell as in 1, the square still opaque */
            R._lmOvFade = 1;
            var r3 = await w.settle(cells, 2), cell3 = w.at(r3.px, 0, 0), sq3 = at(r3.px, SQ[0] + 10, SQ[1] + 10);
            C.add('the fade over: the cell as without it, the overlay opaque', r3.presented && near(cell3, cell1, 1) && sq3.join() === '255,0,0,255', { cell3: cell3, sq3: sq3 });
            /* 4: a present that throws: renderFrame left the overlay to PixiJS (its last phase), the
             * present draws it on #canvas, which this frame shows */
            var mc = R.canvas.getContext('2d', { willReadFrequently: true });
            mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, W, H);
            var render0 = P.renderer.render, threw = 0;
            P.renderer.render = function () { threw++; throw Error('present boom (test)'); };
            var r4 = w.frame(cells, { before: function () { R._lmFrameOverlayOut(); } });
            /* (PixiJS let go: its renderer destroyed) */
            if (P.renderer) P.renderer.render = render0;
            var m4 = mc.getImageData(SQ[0] + 10, SQ[1] + 10, 1, 1).data, m4o = mc.getImageData(W - 5, H - 5, 1, 1).data;
            C.add('a present that throws: that frame\'s overlay drawn once on #canvas (shown: no filter), PixiJS let go',
                threw === 1 && !r4.presented && Array.prototype.join.call(m4) === '255,0,0,255' && m4o[3] === 0 && R.canvas.style.filter === '' && R._lmPixi !== P && !R._lmOvPend,
                { threw: threw, presented: r4.presented, m4: Array.from(m4), filter: R.canvas.style.filter });
            /* 5: without PixiJS, the death cinematic in the entrance's fade: #canvas times the fade, the
             * overlay opaque on it (renderFrame's last phase) */
            mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, W, H);
            mc.fillStyle = '#2040ff'; mc.fillRect(0, 0, W, H);
            R._lmOvFade = fade;
            R._lmFrameOverlayOut();
            var m5 = mc.getImageData(SQ[0] + 10, SQ[1] + 10, 1, 1).data, m5b = mc.getImageData(W - 5, H - 5, 1, 1).data;
            C.add('without PixiJS in the fade: #canvas times the fade (alpha ' + Math.round(255 * fade) + ' within 1, colour kept), the overlay\'s square opaque red over it',
                Array.prototype.join.call(m5) === '255,0,0,255' && Math.abs(m5b[3] - 255 * fade) <= 1 && near([m5b[0], m5b[1], m5b[2]], [32, 64, 255], 2),
                { m5: Array.from(m5), m5b: Array.from(m5b) });
        } catch (e) {
            C.add('the case ran to its end', false, String(e && e.stack || e));
        } finally {
            if (w) w.close();
        }
        return { checks: C.list };
    }

    return { wait: wait, within: within, Checks: Checks, filtered: filtered, streamSource: streamSource, sources: sources, stopAll: stopAll,
        pixiWorld: pixiWorld, sceneCell: sceneCell, jellyPts: jellyPts, sampleCells: sampleCells, hexRgb: hexRgb, near: near, css: css,
        videoModes: videoModes, videoEl: videoEl, videoCombined: videoCombined, videoReconcile: videoReconcile, freshnessControlled: freshnessControlled, fontFace: fontFace, overlayTop: overlayTop, refPicture: refPicture, cmpInside: cmpInside };
})()
`;

/* --self-test (no Chrome, seconds): the selection and browser flags fail closed before any browser or
 * profile (each case a child glbatch.js with a Chrome path that does not exist); a run without the
 * flags still skips with exit 0. Returns the failed checks. */
/* The skin texture arrays sized for the device (lmSkinArrayBudget, _lmGlSkinArrayMake and the
 * layers of render-pixi-skin-gpu.js), on the real renderer methods in Node with the GL calls
 * stubbed: the size per device class (navigator.deviceMemory, a phone, the Graphics quality, the
 * GPU's limits), the bytes allocated, the layers reused least recently drawn first under a small
 * budget (no stale layer shown, an evicted skin uploaded again), a context restore and a changed
 * Graphics quality making the array again at the same / the new size. */
interface SkinSrc { w: number; n: number; mips: number; destroyed: boolean; destroy(): void }
interface SkinArr { id: number; _lmPutOk?: boolean; _lmMipOk?: boolean; _lmSeen?: boolean; _lmSeen0?: boolean; _lmSeenN?: number; _lmSeenBy?: string }
/* a queued skin upload as the frame job sees it (render-pixi-skin-gpu.js _lmScheduleSkinUploads) */
interface SkinJobStub { video: boolean; seen: number; own?: boolean; name: string }
interface SkinGl { MAX_TEXTURE_SIZE: number; MAX_ARRAY_TEXTURE_LAYERS: number; getParameter(p: number): number; isContextLost(): boolean }
interface SkinR {
    _lmPixi: { skins: boolean; lost: boolean; gl: SkinGl; rawGl: boolean; renderer: { resetState(): void } } | null;
    _lmSkinPut: object | null;
    _lmSkinPutGl: SkinGl | null;
    _lmGlGen: number;
    _glSkinFrame: number;
    _lmGlAge: number;
    glSkinArray: SkinArr | null;
    glSkinArray2: SkinArr | null;
    glSkinTexSize: number;
    glSkinMaxLayers: number;
    glSkinMipLevels: number;
    glSkinMap: Record<string, number>;
    glSkinNodeMap: WeakMap<object, number>;
    _lmSkinSrc: (SkinSrc | null)[] | null;
    _lmPixiTexArray(w: number, h: number, n: number, mips?: number): { src: SkinSrc; tex: SkinArr | null };
    initWebGLSkinPut(): void;
    _lmRawGlArrayInit(): void;
    _lmRawGlArrayUnbind(): void;
    _lmRawGlLayerPut(gl: unknown, dst: SkinArr, z: number, size: number, src: object): void;
    _lmRawGlLayerMips(): boolean;
    _lmRawGlSkinDraw?: (() => boolean) | undefined;
    _lmPixiSkinsMake(): void;
    _lmPixiSkinsReset(): void;
    _lmGlSkinRelease(): void;
    _lmSkinPlanStale(): boolean;
    uploadSkinTexture(key: string, node: object, own?: boolean): number;
    _lmRawGlLayerTexels(gl: unknown, arr: SkinArr, level: number, z: number, x: number, y: number, n: number): Uint8Array | null;
    _lmRawGlArrayNoMips(gl: unknown, arr: SkinArr): void;
    _lmSkinVerify(gl: unknown, arr: SkinArr, layer: number, src: object, viaPut: boolean): boolean;
    _lmSkinGpuNo?: number;
    _lmSkinLayerUsed(layer: number): void;
    _lmGlFrameStart(now: number): void;
    _lmPixiTick(now: number): void;
    _lmSkinStale(job: { seen: number }): boolean;
    _lmRawGlFence(gl: unknown): object | null;
    _lmRawGlSyncDone(gl: unknown, sync: object): boolean;
    _lmRawGlSyncFree(gl: unknown, sync: object): void;
    _lmSkinQuiet?: { at: number } | null;
    _lmSkinPendVerify?: { sync: object } | null;
    _lmSkinQuietMs: number;
    _lmSkinQuietWait(q: { video?: boolean }[]): boolean;
    _lmSkinReady?: SkinJobStub[];
    _lmSkinRaf?: number;
    _lmSkinPurge(q: SkinJobStub[]): void;
    _lmUploadSkinJob(job: SkinJobStub, bmp: unknown): void;
    _lmUploadVideoJob(job: SkinJobStub): void;
    _lmScheduleSkinUploads(): void;
    countFps(): void;
    fpsShown(): number;
    fps: number;
    fpsAt: number | null;
    fpsLastRequest: number | null;
    renderedFrames: number;
}
function skinBudgetChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const NEW = rendererFactory(_lmReadSource('ogario/ogario.v4.js'));
    const defaults = (new Function('return ' + NEW.defaults) as () => { defaultSettings: object; defaultmapsettings: object })();
    const make = (new Function('return ' + NEW.factory) as () => (env: object) => unknown)();
    const win: { navigator: { deviceMemory?: number }; LM_IS_MOBILE: boolean; isMobile?: boolean } = { navigator: {}, LM_IS_MOBILE: false };
    const app = { depth: 512, _lmSkinDepthNow(): number { return this.depth; } };
    const caps = { tex: 16384, layers: 2048 };
    const gl: SkinGl = {
        MAX_TEXTURE_SIZE: 0x0D33, MAX_ARRAY_TEXTURE_LAYERS: 0x88FF,
        getParameter: (p) => p === 0x0D33 ? caps.tex : p === 0x88FF ? caps.layers : 0,
        isContextLost: () => false
    };
    const allocs: SkinSrc[] = [];
    /* layer z of array a: the node written into it last */
    const written = new Map<SkinArr, Map<number, object>>();
    let ids = 0;
    const R = make({ window: win, LM: {}, application: app, defaultSettings: defaults.defaultSettings, defaultmapsettings: defaults.defaultmapsettings, ogarcopythelb: {}, ogario: {} }) as SkinR;
    R._lmPixi = { skins: true, lost: false, gl: gl, rawGl: false, renderer: { resetState: () => undefined } };
    R._lmSkinPut = {};
    R._lmSkinPutGl = gl;
    R.initWebGLSkinPut = function (): void { R._lmSkinPut = {}; };
    R._lmPixiTexArray = (w, _h, n, mips) => {
        const src: SkinSrc = { w: w, n: n, mips: mips || 1, destroyed: false, destroy(): void { this.destroyed = true; } };
        allocs.push(src);
        return { src: src, tex: { id: ++ids } };
    };
    R._lmRawGlArrayInit = (): void => undefined;
    R._lmRawGlArrayUnbind = (): void => undefined;
    R._lmRawGlLayerMips = (): boolean => true;
    R._lmRawGlLayerPut = (_gl, dst, z, _size, src): void => {
        let m = written.get(dst);
        if (!m) written.set(dst, m = new Map());
        m.set(z, src);
    };
    const bytes = (s: SkinSrc): number => { let px = 0; for (let l = 0; l < s.mips; l++) px += Math.max(1, s.w >> l) ** 2; return px * s.n * 4; };
    const MB = (b: number): string => (b / 1048576).toFixed(1) + ' MB';
    const setup = (o: { gb?: number; mobile?: boolean; early?: boolean; depth?: number; tex?: number; layers?: number }): void => {
        if (o.gb === undefined) delete win.navigator.deviceMemory; else win.navigator.deviceMemory = o.gb;
        win.LM_IS_MOBILE = !!o.mobile;
        /* early: the boot's touch-only test (runtime-globals.js isMobile), before LMmobile.js ran */
        if (o.early) win.isMobile = true; else delete win.isMobile;
        app.depth = o.depth || 512;
        caps.tex = o.tex || 16384;
        caps.layers = o.layers || 2048;
    };
    const build = (o: Parameters<typeof setup>[0]): SkinSrc | undefined => {
        setup(o);
        if (R._lmSkinSrc) R._lmPixiSkinsReset();
        const n = allocs.length;
        R._lmPixiSkinsMake();
        return allocs.length === n + 1 ? allocs[n] : undefined;
    };
    /* [what, device, size, layers, mip levels, bytes] */
    const rows: Array<[string, Parameters<typeof setup>[0], number, number, number, number]> = [
        ['8 GB desktop, Graphics high (as before)', { gb: 8 }, 512, 128, 10, 178956800],
        ['desktop that does not tell its memory', {}, 512, 128, 10, 178956800],
        ['4 GB', { gb: 4 }, 512, 64, 10, 89478400],
        /* #268: a phone's arrays have no mip levels (the base level only) */
        ['phone that does not tell its memory', { mobile: true }, 512, 64, 1, 67108864],
        ['#214 phone that does not tell its memory, arrays made before LMmobile.js set LM_IS_MOBILE', { early: true }, 512, 64, 1, 67108864],
        ['2 GB phone', { gb: 2, mobile: true }, 256, 128, 1, 33554432],
        ['1 GB', { gb: 1 }, 256, 64, 9, 22369536],
        ['0.5 GB', { gb: 0.5 }, 256, 64, 9, 22369536],
        ['8 GB desktop, Graphics medium (as before)', { gb: 8, depth: 256 }, 512, 128, 10, 178956800],
        ['desktop that does not tell its memory, Graphics low (as before)', { depth: 128 }, 512, 128, 10, 178956800],
        ['8 GB desktop, Graphics very low (as before)', { gb: 8, depth: 64 }, 512, 128, 10, 178956800],
        ['4 GB, Graphics medium', { gb: 4, depth: 256 }, 256, 128, 9, 44739072],
        ['1 GB, Graphics medium', { gb: 1, depth: 256 }, 256, 64, 9, 22369536],
        ['4 GB, Graphics low', { gb: 4, depth: 128 }, 128, 128, 8, 11184640],
        ['2 GB, Graphics very low', { gb: 2, depth: 64 }, 128, 128, 8, 11184640],
        ['8 GB, a GPU of MAX_TEXTURE_SIZE 256', { gb: 8, tex: 256 }, 256, 128, 9, 44739072],
        ['8 GB, a GPU of 100 array layers', { gb: 8, layers: 100 }, 512, 100, 10, 139810000]
    ];
    for (const [what, dev, size, layers, mips, want] of rows) {
        const a = build(dev);
        const ok = !!a && a.w === size && a.n === layers && a.mips === mips && bytes(a) === want &&
            R.glSkinTexSize === size && R.glSkinMaxLayers === layers && R.glSkinMipLevels === mips;
        check('skin array budget, ' + what + ': one array of ' + size + ' px x ' + layers + ' layers, ' + mips + ' mip levels (' + MB(want) + ')',
            ok, a ? a.w + ' px x ' + a.n + ' layers, ' + a.mips + ' mip levels, ' + MB(bytes(a)) : 'no array made');
    }

    /* below 1 GB: 64 layers. Every layer drawn in this or the previous frame: the next skin stays
     * body-only (no layer taken, no second array); two frames later the least recently drawn layer
     * is reused, its old skin loses its keys and is uploaded again when drawn */
    const first = build({ gb: 1 });
    const nodes: object[] = [];
    const layerOf: number[] = [];
    R._lmGlAge = 10;
    for (let i = 0; i < 64; i++) { nodes.push({}); layerOf.push(R.uploadSkinTexture('s' + i, nodes[i]!)); }
    const extra = {};
    const full = R.uploadSkinTexture('s64', extra);
    /* every key maps to the layer its own node was written into last (no stale layer is drawn) */
    const fresh = (): string => {
        const bad: string[] = [];
        const all = nodes.concat([extra]);
        for (let i = 0; i < all.length; i++) {
            const l = R.glSkinMap['s' + i];
            if (l === undefined) { if (R.glSkinNodeMap.has(all[i]!)) bad.push('s' + i + ' node map only'); continue; }
            const m = R.glSkinArray ? written.get(R.glSkinArray) : undefined;
            if (!(l >= 0 && l < R.glSkinMaxLayers) || !m || m.get(l) !== all[i] || R.glSkinNodeMap.get(all[i]!) !== l) bad.push('s' + i + ' -> ' + l);
        }
        return bad.join(', ');
    };
    check('skin array budget, 64 layers: 64 skins take layers 0-63, the 65th (every layer drawn in two frames) stays body-only, no second array',
        !!first && new Set(layerOf).size === 64 && Math.min(...layerOf) === 0 && Math.max(...layerOf) === 63 && full === -1 &&
        R.glSkinMap['s64'] === undefined && R.glSkinArray2 === null && allocs[allocs.length - 1] === first && fresh() === '',
        'layers ' + layerOf.join(',') + '; 65th ' + full + '; ' + fresh());
    R._lmGlAge = 12;
    for (let i = 0; i < 32; i++) R._lmSkinLayerUsed(layerOf[i]!);
    const took = R.uploadSkinTexture('s64', extra);
    const lost = layerOf.indexOf(took);
    check('skin array budget, 64 layers, two frames on: the 65th skin takes a layer not drawn in this or the previous frame; the skin that had it loses its keys',
        took >= 0 && lost >= 32 && R.glSkinMap['s' + lost] === undefined && !R.glSkinNodeMap.has(nodes[lost]!) && R.glSkinMap['s64'] === took &&
        R.glSkinArray2 === null && fresh() === '', 'took ' + took + ' (skin s' + lost + '); ' + fresh());
    R._lmGlAge = 14;
    for (let i = 0; i < 32; i++) R._lmSkinLayerUsed(layerOf[i]!);
    R._lmSkinLayerUsed(took);
    const back = lost >= 0 ? R.uploadSkinTexture('s' + lost, nodes[lost]!) : -1;
    check('skin array budget, 64 layers: the evicted skin drawn again is uploaded again into a layer not drawn in two frames, every key on its own pixels',
        back >= 0 && back !== took && layerOf.slice(0, 32).indexOf(back) < 0 && R.glSkinMap['s' + lost] === back && fresh() === '',
        'back ' + back + '; ' + fresh());
    /* #253 A4-R02: the skin ages count rendered frames (_lmGlFrameStart), not scene-gate attempts.
     * Every frame here asks the gate twice (ordinary, then ordered, as _lmPixiCanScene does): a skin
     * job a draw asked for in a frame is still wanted 30 frames later and stale only after 60 */
    {
        const tick = R._lmPixiTick;
        R._lmPixiTick = (): void => undefined;
        const frame = (): void => { R._lmGlFrameStart(0); R._glSkinFrame = (R._glSkinFrame || 0) + 2; };
        frame();
        const job = { seen: R._lmGlAge };
        for (let i = 0; i < 30; i++) frame();
        const wanted30 = !R._lmSkinStale(job);
        for (let i = 0; i < 30; i++) frame();
        const wanted60 = !R._lmSkinStale(job);
        frame();
        const stale61 = R._lmSkinStale(job);
        R._lmPixiTick = tick;
        check('#253 A4-R02 frame age: with two scene-gate attempts per frame a skin job asked for in a frame is still wanted 30 and 60 frames later and stale after 61 (the attempt stamp made it stale after 31)',
            wanted30 && wanted60 && stale61, 'wanted after 30 ' + wanted30 + ', after 60 ' + wanted60 + ', stale after 61 ' + stale61 + ', age ' + R._lmGlAge + ', attempt ' + R._glSkinFrame);
    }

    /* a context restore (webglcontextrestored: _lmPixiSkinsReset, the next frame _lmPixiSkinsMake)
     * makes the array again at the same size, the old one destroyed, its layers empty */
    R._lmGlGen++;
    const before = R._lmSkinSrc && R._lmSkinSrc[0];
    R._lmPixiSkinsReset();
    const n0 = allocs.length;
    R._lmPixiSkinsMake();
    const again = allocs.length === n0 + 1 ? allocs[n0] : undefined;
    const up = R.uploadSkinTexture('s0', nodes[0]!);
    check('skin array budget, context restore: the array made again with the same budget (256 px x 64 layers), the old one destroyed, skins uploaded again from layer 0',
        !!before && before.destroyed && !!again && again.w === 256 && again.n === 64 && again.mips === 9 && R.glSkinMaxLayers === 64 && up === 0 && R.glSkinMap['s1'] === undefined,
        again ? again.w + ' px x ' + again.n : 'no array');

    /* the Graphics quality changed on the desktop class: never stale, the array kept (no release,
     * no upload again), as before */
    const desk = build({ gb: 8 });
    const deskStale: boolean[] = [];
    for (const d of [256, 128, 64, 512]) { app.depth = d; deskStale.push(R._lmSkinPlanStale()); }
    const deskKept = !!desk && R._lmSkinSrc !== null && R._lmSkinSrc[0] === desk && !desk.destroyed;
    const deskUnknown = build({});
    for (const d of [256, 128]) { app.depth = d; deskStale.push(R._lmSkinPlanStale()); }
    check('skin array budget, desktop class (8 GB, a desktop that does not tell), Graphics high -> medium -> low -> very low -> high: never stale, the array kept at 512 px x 128',
        deskStale.every((s) => !s) && deskKept && !!deskUnknown && !deskUnknown.destroyed && R._lmSkinSrc !== null && R._lmSkinSrc[0] === deskUnknown &&
        R.glSkinTexSize === 512 && R.glSkinMaxLayers === 128, deskStale.join());
    /* below 8 GB the Graphics quality changed: the frame start lets the array go and makes it at the new size */
    build({ gb: 4 });
    const stale0 = R._lmSkinPlanStale();
    app.depth = 256;
    const stale1 = R._lmSkinPlanStale();
    const old = R._lmSkinSrc && R._lmSkinSrc[0];
    R._lmGlSkinRelease();
    const n1 = allocs.length;
    R._lmPixiSkinsMake();
    const med = allocs.length === n1 + 1 ? allocs[n1] : undefined;
    const stale2 = R._lmSkinPlanStale();
    app.depth = 128;
    const stale3 = R._lmSkinPlanStale();
    check('skin array budget, 4 GB, Graphics high -> medium: the array is stale once, made again at 256 px x 128 layers (the old 512 x 64 destroyed); medium -> low stale again',
        !stale0 && stale1 && !!old && old.destroyed && old.w === 512 && old.n === 64 && !!med && med.w === 256 && med.n === 128 && !stale2 && stale3,
        [stale0, stale1, stale2, stale3].join() + (med ? ' ' + med.w + ' px x ' + med.n : ' no array'));

    /* #214: a phone that does not tell its memory, the arrays made while neither flag was set yet:
     * LM_IS_MOBILE set later (LMmobile.js) makes them stale once, Graphics quality unchanged; they
     * are made again at the phone size, and are not stale after */
    const lateDesk = build({});
    const lateStale0 = R._lmSkinPlanStale();
    win.LM_IS_MOBILE = true;
    const lateStale1 = R._lmSkinPlanStale();
    R._lmGlSkinRelease();
    const n2 = allocs.length;
    R._lmPixiSkinsMake();
    const latePhone = allocs.length === n2 + 1 ? allocs[n2] : undefined;
    const lateStale2 = R._lmSkinPlanStale();
    check('#214 skin array budget, LM_IS_MOBILE set after the arrays were made (memory not told, Graphics unchanged): stale once, made again at 512 px x 64 layers, then kept',
        !!lateDesk && lateDesk.w === 512 && lateDesk.n === 128 && !lateStale0 && lateStale1 && lateDesk.destroyed && !!latePhone && latePhone.w === 512 && latePhone.n === 64 && !lateStale2,
        [lateStale0, lateStale1, lateStale2].join() + (latePhone ? ' ' + latePhone.w + ' px x ' + latePhone.n : ' no array'));

    /* #214: the read-back check of the first skins of an array (_lmSkinVerify). texels: what the
     * GPU "holds" per mip level; a picture is a canvas stub of one colour */
    const pic = (a: number) => ({ getContext: () => ({ getImageData: (_x: number, _y: number, w: number, h: number) => {
        const d = new Uint8ClampedArray(w * h * 4);
        for (let i = 0; i < d.length; i += 4) { d[i] = 200; d[i + 1] = 40; d[i + 2] = 90; d[i + 3] = a; }
        return { data: d };
    } }) });
    const fill = (n: number, rgba: number[]) => { const d = new Uint8Array(n * n * 4); for (let i = 0; i < d.length; i++) d[i] = rgba[i % 4]!; return d; };
    let texels: (level: number) => Uint8Array | null = () => null;
    let reads = 0, noMips = 0;
    R._lmRawGlLayerTexels = (_gl, _arr, level, _z, _x, _y, n) => { reads++; const t = texels(level); return t && t.length === n * n * 4 ? t : t ? fill(n, Array.from(t.slice(0, 4))) : null; };
    R._lmRawGlArrayNoMips = (): void => { noMips++; };
    const good = [200, 40, 90, 255], blank = [0, 0, 0, 0];
    /* a transparent centre says nothing: nothing read back, the skin published */
    build({ gb: 8 });
    texels = () => fill(2, blank);
    reads = 0;
    const tLayer = R.uploadSkinTexture('t0', pic(0));
    check('#214 skin read-back: a picture without an opaque centre is not compared (nothing read back) and is published',
        tLayer >= 0 && reads === 0 && R.glSkinMap['t0'] === tLayer && !!R.glSkinArray && !R.glSkinArray._lmSeen, 'layer ' + tLayer + ', reads ' + reads);
    /* base level right, mip level 3 empty: the array is sampled without mip levels, the skin published */
    texels = (l) => fill(2, l === 0 ? good : blank);
    reads = 0; noMips = 0;
    const mLayer = R.uploadSkinTexture('t1', pic(255));
    const mArr = R.glSkinArray;
    check('#214 skin read-back: empty mip levels turn the array\'s mip levels off (base level only), the skin is published, the check is not asked again',
        mLayer >= 0 && reads === 2 && noMips === 1 && !!mArr && mArr._lmMipOk === false && !!mArr._lmSeen && R.glSkinMap['t1'] === mLayer &&
        R.uploadSkinTexture('t2', pic(255)) >= 0 && reads === 2, 'layer ' + mLayer + ', reads ' + reads + ', noMips ' + noMips);
    /* the GPU skin put leaves the layer empty, the upload from the canvas fills it: the put is turned off for the array */
    build({ gb: 8 });
    const pArr = R.glSkinArray!;
    let puts = 0;
    const realPut = R._lmRawGlLayerPut;
    R._lmRawGlLayerPut = (g, dst, z, size, src): void => { puts++; realPut(g, dst, z, size, src); };
    texels = () => fill(2, puts ? good : blank);
    const pOk = R._lmSkinVerify(gl, pArr, 0, pic(255), true);
    R._lmRawGlLayerPut = realPut;
    check('#214 skin read-back: a layer the GPU skin put left empty is uploaded again from its canvas, the put turned off for the array (_lmPutOk false), the skin kept',
        pOk && puts === 1 && pArr._lmPutOk === false && !!R.glSkinArray, 'ok ' + pOk + ', puts ' + puts + ', putOk ' + pArr._lmPutOk);
    /* the base level stays empty after the upload from the canvas too: the arrays go, none is made
     * again in this context (Canvas2D draws the skins), a new context makes them again */
    build({ gb: 8 });
    const dead = R._lmSkinSrc && R._lmSkinSrc[0];
    texels = () => fill(2, blank);
    const warn = console.warn;
    console.warn = (): void => undefined;
    let dLayer = -2, n3 = 0, n4 = 0, again2: SkinSrc | undefined;
    try {
        dLayer = R.uploadSkinTexture('t3', pic(255));
        n3 = allocs.length;
        R._lmPixiSkinsMake();
        n4 = allocs.length;
        R._lmGlGen++;
        R._lmPixiSkinsMake();
        again2 = allocs.length === n4 + 1 ? allocs[n4] : undefined;
    } finally { console.warn = warn; }
    check('#214 skin read-back: a skin array that keeps no pictures is let go (nothing published, no array made again in this context), a new context makes one',
        dLayer === -1 && !!dead && dead.destroyed && R.glSkinMap['t3'] === undefined && n4 === n3 && R._lmSkinGpuNo === R._lmGlGen - 1 && !!again2 && !!R.glSkinArray,
        'layer ' + dLayer + ', made again in the same context: ' + (n4 - n3) + ', after a new one: ' + !!again2);
    texels = () => null;
    /* the first skin array cannot be made (its allocation throws, the context not lost): the skins are
     * optional, so the frame start and the adoption go on without it (Canvas2D draws the skinned cells,
     * as above), it is not asked again in this context, a new context tries again; a throw while the
     * context is lost says nothing about the device (nothing kept off) */
    {
        R._lmPixiSkinsReset();
        const texArray = R._lmPixiTexArray, warn0 = console.warn;
        let tries = 0, threw = '';
        R._lmPixiTexArray = (): { src: SkinSrc; tex: SkinArr | null } => { tries++; throw new Error('texture array allocation failed'); };
        console.warn = (): void => undefined;
        try {
            try { R._lmPixiSkinsMake(); R._lmPixiSkinsMake(); } catch (e: unknown) { threw = e instanceof Error ? e.message : String(e); }
            const offGen = R._lmSkinGpuNo === R._lmGlGen && tries === 1 && !R.glSkinArray;
            R._lmGlGen++;
            R._lmPixiTexArray = texArray;
            const n5 = allocs.length;
            R._lmPixiSkinsMake();
            const again3 = allocs.length === n5 + 1 && !!R.glSkinArray;
            R._lmPixiSkinsReset();
            R._lmGlGen++;
            R._lmPixiTexArray = (): { src: SkinSrc; tex: SkinArr | null } => { tries++; throw new Error('context lost'); };
            const lost0 = gl.isContextLost;
            gl.isContextLost = () => true;
            let threwLost = '';
            try { R._lmPixiSkinsMake(); } catch (e: unknown) { threwLost = e instanceof Error ? e.message : String(e); } finally { gl.isContextLost = lost0; }
            const lostKept = threwLost === '' && R._lmSkinGpuNo !== R._lmGlGen;
            check('a first skin array that cannot be made: the frame goes on without it (no throw: three thrown frame starts let the whole PixiJS renderer go), not asked again in this context, made in a new one; a lost context keeps nothing off',
                threw === '' && offGen && again3 && lostKept, 'threw "' + threw + '", off in this context ' + offGen + ', made in a new one ' + again3 + ', lost: threw "' + threwLost + '", kept on ' + lostKept);
        } finally { R._lmPixiTexArray = texArray; console.warn = warn0; }
        R._lmPixiSkinsReset();
        R._lmGlGen++;
    }

    /* #214: while an array is not trusted, the static skin uploads of a frame wait for a fence of an
     * earlier frame (_lmSkinQuietWait), so the read-back does not wait for the frames the GPU is
     * behind with; bounded by _lmSkinQuietMs; videos, a trusted array, a lost context never wait */
    build({ gb: 8 });
    let fences = 0, freed = 0, signalled = false;
    R._lmRawGlFence = () => ({ id: ++fences });
    R._lmRawGlSyncDone = () => signalled;
    R._lmRawGlSyncFree = (): void => { freed++; };
    const stat = [{ video: false }], vid = [{ video: true }];
    const q1 = R._lmSkinQuietWait(stat), q2 = R._lmSkinQuietWait(stat);
    signalled = true;
    const q3 = R._lmSkinQuietWait(stat), q4 = R._lmSkinQuietWait(stat);
    const order = [q1, q2, q3, q4, fences, freed].join();
    const qv = R._lmSkinQuietWait(vid), afterVid = freed;
    signalled = false;
    const qd1 = R._lmSkinQuietWait(stat);
    if (R._lmSkinQuiet) R._lmSkinQuiet.at -= R._lmSkinQuietMs + 1;
    const qd2 = R._lmSkinQuietWait(stat);
    R._lmSkinQuietWait(stat);
    const genFences = fences;
    R._lmGlGen++;
    const qg = R._lmSkinQuietWait(stat), genNew = fences === genFences + 1;
    const lostGl = gl.isContextLost, freedLost = freed;
    gl.isContextLost = () => true;
    const ql = R._lmSkinQuietWait(stat), lostFreeSkipped = freed === freedLost && !R._lmSkinQuiet;
    gl.isContextLost = lostGl;
    R.glSkinArray!._lmSeen = true;
    const fTrusted = fences, qt = R._lmSkinQuietWait(stat);
    check('#214 skin uploads wait for a fence while the array is not trusted: asked, waited, used once signalled, asked again; videos, a trusted array and a lost context never wait; at most _lmSkinQuietMs',
        order === 'true,true,false,true,2,1' && !qv && afterVid === 2 && qd1 && !qd2 && qg && genNew && !ql && lostFreeSkipped && !qt && fences === fTrusted,
        'order ' + order + ', video ' + qv + '/' + afterVid + ', deadline ' + qd1 + '/' + qd2 + ', generation ' + qg + '/' + genNew + ', lost ' + ql + '/' + lostFreeSkipped + ', trusted ' + qt);

    /* DCE-25-A4: the skin-array owner releases its pending fence without another upload RAF. */
    build({ gb: 8 });
    signalled = false;
    const beforeRelease = freed;
    const queuedFence = R._lmSkinQuietWait(stat);
    R._lmGlSkinRelease();
    R._lmGlSkinRelease();
    check('DCE-25-A4 skin array release frees the pending verification fence exactly once, without another upload frame',
        queuedFence && freed === beforeRelease + 1 && !R._lmSkinQuiet && !R.glSkinArray && !R.glSkinArray2,
        'queued=' + queuedFence + ', freed=' + (freed - beforeRelease));

    /* #214 review MS-R02: a queue with static and video jobs while the static ones wait for a fence:
     * the video jobs run in the frame job (the real _lmScheduleSkinUploads tick, its real budget and
     * pick), the static ones only once the fence is signalled or its deadline passed */
    build({ gb: 8 });
    signalled = false;
    const ran: string[] = [];
    const msPurge = R._lmSkinPurge, msUp = R._lmUploadSkinJob, msUpVid = R._lmUploadVideoJob;
    R._lmSkinPurge = (): void => undefined;
    R._lmUploadSkinJob = (j): void => { ran.push(j.name); };
    R._lmUploadVideoJob = (j): void => { ran.push(j.name); };
    const g = globalThis as unknown as { requestAnimationFrame?: (cb: (t: number) => void) => number };
    const rafBefore = g.requestAnimationFrame;
    let raf: ((t: number) => void) | null = null, stampN = 0;
    g.requestAnimationFrame = (cb): number => { raf = cb; return 1; };
    const tick = (): void => { const cb = raf; raf = null; if (cb) cb(++stampN * 16); };
    const ticks: string[] = [];
    try {
        R._lmSkinRaf = 0;
        R._lmSkinReady = [{ video: false, seen: 0, name: 's1' }, { video: true, seen: 0, name: 'v1' }];
        R._lmScheduleSkinUploads();
        tick();
        ticks.push(ran.join('+'));
        R._lmSkinReady!.push({ video: true, seen: 0, name: 'v2' });
        tick();
        ticks.push(ran.join('+'));
        tick();
        ticks.push(ran.join('+'));
        signalled = true;
        tick();
        ticks.push(ran.join('+'));
    } finally {
        if (rafBefore) g.requestAnimationFrame = rafBefore; else delete g.requestAnimationFrame;
        R._lmSkinPurge = msPurge;
        R._lmUploadSkinJob = msUp;
        R._lmUploadVideoJob = msUpVid;
        R._lmSkinReady = [];
        R._lmSkinRaf = 0;
    }
    check('#214 a fence wait holds only the static uploads: the video jobs of a mixed queue still run (same frame job and budget), the static one once the fence is signalled',
        ticks.join(' | ') === 'v1 | v1+v2 | v1+v2 | v1+v2+s1' && !raf, ticks.join(' | '));

    /* #214 / live-perf: _lmUploadSkinJob defers _lmSkinVerify behind a post-upload fence on an untrusted array
     * so GPU draw/mipmap work never blocks the upload frame synchronously via gl.readPixels */
    {
        build({ gb: 8 });
        let pvFences = 0, pvFreed = 0, pvSignalled = false, pvReads = 0, pvUploaded = 0;
        const realTexels = R._lmRawGlLayerTexels, realSkinDraw = R._lmRawGlSkinDraw;
        const realFence = R._lmRawGlFence, realSyncDone = R._lmRawGlSyncDone, realSyncFree = R._lmRawGlSyncFree;
        R._lmRawGlSkinDraw = (): boolean => false;
        R._lmRawGlFence = () => ({ id: ++pvFences });
        R._lmRawGlSyncDone = () => pvSignalled;
        R._lmRawGlSyncFree = (): void => { pvFreed++; };
        R._lmRawGlLayerTexels = (_g, _a, level, _z, _x, _y, n) => {
            pvReads++;
            return fill(n, level === 0 ? good : good);
        };
        const pvNode1 = Object.assign(pic(255), { width: 512, height: 512 });
        const pvNode2 = Object.assign(pic(255), { width: 512, height: 512 });
        const j1 = { video: false, seen: 0, name: 'pv1', node: pvNode1, keys: ['pv1'], gen: R._lmGlGen, clip: false };
        const j2 = { video: false, seen: 0, name: 'pv2', node: pvNode2, keys: ['pv2'], gen: R._lmGlGen, clip: false };
        const realPurge = R._lmSkinPurge;
        R._lmSkinPurge = (): void => undefined;
        let rafPv: ((t: number) => void) | null = null;
        const gPv = globalThis as unknown as { requestAnimationFrame?: (cb: (t: number) => void) => number };
        const rafPvBefore = gPv.requestAnimationFrame;
        gPv.requestAnimationFrame = (cb): number => { rafPv = cb; return 1; };
        const realUploadJob = R._lmUploadSkinJob;
        try {
            R._lmSkinRaf = 0;
            /* Pre-fence signalled on frame 2 -> uploads j1 synchronously without blocking on readPixels */
            R.glSkinArray!._lmPutOk = false;
            R._lmSkinReady = [j1 as unknown as SkinJobStub, j2 as unknown as SkinJobStub];
            const realUploadInner = realUploadJob;
            R._lmUploadSkinJob = function (this: unknown, job: SkinJobStub, bmp: unknown): void { pvUploaded++; realUploadInner.call(this, job, bmp); };
            R._lmScheduleSkinUploads();
            pvSignalled = false;
            (rafPv as ((t: number) => void) | null)?.(16); // pre-fence created, held
            const holdPre = pvUploaded === 0 && pvFences === 1;
            pvSignalled = true;
            (rafPv as ((t: number) => void) | null)?.(32); // pre-fence signalled -> j1 uploads, queues post-upload verify fence, leaves j2 waiting!
            const afterUp = pvUploaded === 1 && pvReads === 0 && !!R._lmSkinPendVerify &&
                R.glSkinMap['pv1'] === undefined && R._lmSkinReady!.length === 1 && !!rafPv;
            pvSignalled = false;
            (rafPv as ((t: number) => void) | null)?.(48); // post-upload fence still unsignalled -> holds j2, schedules next RAF even while pending verify
            const waitPost = pvUploaded === 1 && pvReads === 0 && !!R._lmSkinPendVerify && !!rafPv;
            pvSignalled = true;
            (rafPv as ((t: number) => void) | null)?.(64); // post-upload fence signalled -> verifies j1, publishes pv1, marks _lmSeen, immediately uploads j2!
            const donePost = pvReads === 2 && !R._lmSkinPendVerify && !!R.glSkinArray!._lmSeen &&
                R.glSkinMap['pv1'] !== undefined && R.glSkinNodeMap.get(pvNode1) === R.glSkinMap['pv1'] &&
                pvUploaded === 2 && R.glSkinMap['pv2'] !== undefined && pvFreed >= 2;
            /* Also ensure _lmGlSkinRelease frees a pending post-upload verify fence cleanly */
            build({ gb: 8 });
            pvFences = 0; pvFreed = 0; pvSignalled = false;
            R.glSkinArray!._lmPutOk = false;
            R._lmRawGlFence = () => ({ id: ++pvFences });
            R._lmRawGlSyncDone = () => pvSignalled;
            R._lmRawGlSyncFree = (): void => { pvFreed++; };
            const pvNode3 = Object.assign(pic(255), { width: 512, height: 512 });
            R._lmUploadSkinJob({ video: false, seen: 0, name: 'pv3', node: pvNode3, keys: ['pv3'], gen: R._lmGlGen, clip: false } as unknown as SkinJobStub, null);
            const pendingBeforeRel = !!R._lmSkinPendVerify && pvFences === 1;
            R._lmGlSkinRelease();
            R._lmGlSkinRelease();
            const freedOnRel = pendingBeforeRel && !R._lmSkinPendVerify && pvFreed === 1;
            check('#214 / live-perf deferred post-upload verify: upload tick skips synchronous readPixels, holds static queue until fence signals, publishes both keys & completes queued skin, and releases fence cleanly on reset',
                holdPre && afterUp && waitPost && donePost && freedOnRel,
                JSON.stringify({ holdPre, afterUp, waitPost, donePost, freedOnRel, pvReads, pvUploaded, pvFreed, rem: R._lmSkinReady!.length }));
        } finally {
            R._lmRawGlLayerTexels = realTexels;
            R._lmRawGlSkinDraw = realSkinDraw;
            R._lmRawGlFence = realFence;
            R._lmRawGlSyncDone = realSyncDone;
            R._lmRawGlSyncFree = realSyncFree;
            R._lmSkinPurge = realPurge;
            R._lmUploadSkinJob = realUploadJob;
            R._lmSkinReady = [];
            R._lmSkinRaf = 0;
            if (rafPvBefore) gPv.requestAnimationFrame = rafPvBefore; else delete gPv.requestAnimationFrame;
        }
    }

    /* #214 review MS-R03: a level that cannot be read back (null: an incomplete read framebuffer) is no
     * pass: the next skin is asked; 8 skins without a readable or opaque centre leave the array
     * trusted but marked not verified ('unread'); unreadable mip levels behind a readable base level
     * turn the mip levels off; a lost context changes nothing */
    build({ gb: 8 });
    const uArr = R.glSkinArray!;
    texels = () => null;
    reads = 0; noMips = 0;
    const u1 = R._lmSkinVerify(gl, uArr, 0, pic(255), false);
    const afterOne = [!!uArr._lmSeen, !!uArr._lmSeen0, uArr._lmSeenBy || '', reads].join();
    for (let i = 1; i < 8; i++) R._lmSkinVerify(gl, uArr, i, pic(i % 2 ? 0 : 255), false);
    const afterCap = [!!uArr._lmSeen, !!uArr._lmSeen0, uArr._lmSeenBy || '', uArr._lmSeenN].join();
    build({ gb: 8 });
    const mArr2 = R.glSkinArray!;
    texels = (l) => l === 0 ? fill(2, good) : null;
    reads = 0; noMips = 0;
    const warn2 = console.warn;
    console.warn = (): void => undefined;
    let m1 = false;
    try { m1 = R._lmSkinVerify(gl, mArr2, 0, pic(255), false); } finally { console.warn = warn2; }
    const mipNull = [m1, !!mArr2._lmSeen, !!mArr2._lmSeen0, mArr2._lmSeenBy || '', mArr2._lmMipOk, noMips, reads].join();
    build({ gb: 8 });
    const lArr = R.glSkinArray!;
    noMips = 0;
    const lost2 = gl.isContextLost;
    gl.isContextLost = () => true;
    try { R._lmSkinVerify(gl, lArr, 0, pic(255), false); } finally { gl.isContextLost = lost2; }
    const lostMip = lArr._lmMipOk !== false && noMips === 0;
    texels = () => null;
    check('#214 skin read-back: an unreadable level is not a pass (the next skin is asked; after 8 the array is marked not verified), unreadable mip levels turn them off, a lost context changes nothing',
        u1 && afterOne === 'false,false,,1' && afterCap === 'true,false,unread,8' && mipNull === 'true,true,true,read,false,1,2' && lostMip,
        'one ' + afterOne + ', cap ' + afterCap + ', mip ' + mipNull + ', lost ' + lostMip);

    /* #268 (owner 2026-12-15: on his phone no skin showed with WebGL, every one with Canvas): a GPU whose mip
     * blits leave the levels empty. Sampling skins drawn small from those levels shows nothing. (1) a phone's
     * arrays have no mip levels, so nothing is sampled from them, also with the arrays made before LM_IS_MOBILE was
     * set (stale once, made again without them); (2) mip levels the read-back could not prove in 8 skins (no
     * opaque block to compare) are turned off, not trusted; (3) a phone whose layers could never be read back draws
     * its skins with Canvas2D (_lmSkinGpuNo) instead of trusting layers that may be empty; a desktop keeps them */
    const warn3 = console.warn;
    console.warn = (): void => undefined;
    try {
        const phone = build({ gb: 8, mobile: true });
        const phoneNoMips = !!phone && phone.mips === 1 && R.glSkinMipLevels === 1;
        const lateArr = build({ gb: 8 });
        win.LM_IS_MOBILE = true;
        const lateStale = !!lateArr && lateArr.mips === 10 && R._lmSkinPlanStale();
        R._lmGlSkinRelease();
        R._lmPixiSkinsMake();
        const lateMade = R.glSkinMipLevels === 1 && !R._lmSkinPlanStale();
        /* (2) a desktop: the base level reads back right, every mip level empty, the pictures have an opaque 2 x 2
         * centre but no opaque 16 x 16 block: the level-3 comparison never runs */
        build({ gb: 8 });
        const eArr = R.glSkinArray!;
        const centreOnly = { getContext: () => ({ getImageData: (_x: number, _y: number, w: number, h: number) => {
            const d = new Uint8ClampedArray(w * h * 4);
            for (let i = 0; i < d.length; i += 4) { d[i] = 200; d[i + 1] = 40; d[i + 2] = 90; d[i + 3] = w <= 2 ? 255 : 0; }
            return { data: d };
        } }) };
        texels = (l) => fill(2, l === 0 ? good : blank);
        noMips = 0;
        for (let i = 0; i < 8; i++) R._lmSkinVerify(gl, eArr, i, centreOnly, false);
        const unproven = [eArr._lmSeenBy || '', eArr._lmMipOk, noMips].join();
        /* (3) a phone whose layers cannot be read back at all (8 skins) */
        build({ gb: 8, mobile: true });
        const nArr = R.glSkinArray!;
        texels = () => null;
        const gen3 = R._lmGlGen;
        let lastOk = true;
        for (let i = 0; i < 8; i++) lastOk = R._lmSkinVerify(gl, nArr, i, pic(255), false);
        const phoneOff = !lastOk && R._lmSkinGpuNo === gen3;
        /* the same on a desktop: trusted as before (not verified), skins stay on the GPU */
        R._lmSkinGpuNo = -1;
        build({ gb: 8 });
        const dArr = R.glSkinArray!;
        let deskOk = false;
        for (let i = 0; i < 8; i++) deskOk = R._lmSkinVerify(gl, dArr, i, pic(255), false);
        const deskKept = deskOk && R._lmSkinGpuNo !== R._lmGlGen && dArr._lmSeenBy === 'unread';
        texels = () => null;
        check('#268 a GPU whose skin mip levels stay empty: a phone samples no mip levels (also arrays made before it was known a phone), unproven mip levels are turned off, a phone whose layers cannot be read back draws its skins with Canvas2D (a desktop keeps them)',
            phoneNoMips && lateStale && lateMade && unproven === 'unread,false,1' && phoneOff && deskKept,
            'phone ' + phoneNoMips + ', late ' + lateStale + '/' + lateMade + ', unproven ' + unproven + ', phone unreadable off ' + phoneOff + ', desktop kept ' + deskKept);
    } finally { console.warn = warn3; win.LM_IS_MOBILE = false; }
}

/* #214 review MS-R01: the phone stats line shows drawRender.fpsShown(): the renderer's own count
 * (countFps), 0 ("-- FPS") until a second is counted, after a resume reset of the count until a new
 * second is counted (also when no timer ran while the page was hidden), while the page is hidden,
 * when the count is older than 2 s and after the clock went back; then the new count (a capped one
 * too). On the real renderer methods (performance and document stubbed) */
function fpsShownChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const NEW = rendererFactory(_lmReadSource('ogario/ogario.v4.js'));
    const defaults = (new Function('return ' + NEW.defaults) as () => { defaultSettings: object; defaultmapsettings: object })();
    const make = (new Function('return ' + NEW.factory) as () => (env: object) => unknown)();
    const R = make({ window: {}, LM: {}, application: {}, defaultSettings: defaults.defaultSettings, defaultmapsettings: defaults.defaultmapsettings, ogarcopythelb: {}, ogario: {} }) as SkinR;
    const g = globalThis as unknown as Record<string, unknown>;
    const perf = Object.getOwnPropertyDescriptor(g, 'performance'), doc = Object.getOwnPropertyDescriptor(g, 'document');
    let t = 1000;
    const page = { hidden: false };
    Object.defineProperty(g, 'performance', { value: { now: (): number => t }, configurable: true, writable: true });
    Object.defineProperty(g, 'document', { value: page, configurable: true, writable: true });
    const seen: number[] = [];
    try {
        /* frames every ms for span ms, then what the stats line would show */
        const frames = (ms: number, span: number): number => { const end = t + span; while (t < end) { R.countFps(); t += ms; } return R.fpsShown(); };
        seen.push(R.fpsShown());
        seen.push(frames(1000 / 60, 500));
        seen.push(frames(1000 / 60, 700));
        /* hidden 400 ms, no timer ran meanwhile; the resume resets the count (render-2d-overlays.js) */
        page.hidden = true;
        seen.push(R.fpsShown());
        t += 400;
        page.hidden = false;
        R.fpsLastRequest = null;
        R.renderedFrames = 0;
        seen.push(frames(1000 / 30, 100));
        seen.push(frames(1000 / 30, 1000));
        /* no frame counted for over 2 s */
        t += 2100;
        seen.push(R.fpsShown());
        seen.push(frames(1000 / 30, 1100));
        /* the clock goes back: a new window, the old value not shown */
        t -= 5000;
        R.countFps();
        seen.push(R.fpsShown());
    } finally {
        if (perf) Object.defineProperty(g, 'performance', perf); else delete g['performance'];
        if (doc) Object.defineProperty(g, 'document', doc); else delete g['document'];
    }
    check('#214 phone stats FPS (fpsShown): "--" until counted, the count, "--" while hidden and after a resume until a new second is counted (no timer while hidden), the capped count, "--" when stale or the clock went back',
        seen.join() === '0,0,60,0,0,30,0,30,0', seen.join());
}

/* #142: a removed (fading) cell body over 128 physical pixels of radius is the analytical disc of
 * the stand-in context, as a smaller one: the real planner (_lmPixiRemovedCtx) and the real body
 * painter (_lmRemovedBody, _lmPixiInstallDraw) in Node, PixiJS stubbed. No cached Canvas2D disc
 * (preDrawCellsColors / cellsColored) is made and no texture reserved for it; one disc instance
 * per body; over 8192 physical pixels the list still keeps Canvas2D. */
interface RmCtx {
    L: { spriteN: number; virusGraphicN: number };
    shadowBlur: number; shadowOffsetX: number; shadowOffsetY: number;
    _removedLooks?: Map<object, object>;
}
interface RmR {
    _lmPixi: { canvas: { width: number; height: number }; frameN: number } | null;
    canvasWidth: number; canvasHeight: number; scale: number;
    cellsColored: Record<string, object>;
    _lmPixiIdentityCtx(n: number): RmCtx | null;
    _lmCellCullFrame(): null;
    _lmPixiFxSprite(ly: object, img: object): object | null;
    _lmMkClean(img: object): boolean;
    preDrawCellsColors(color: string): void;
    _lmPixiPublishRemovedEffectBudget(): void;
    _lmPixiRemovedCtx(list: object[]): RmCtx | null;
    _lmPixiInstallDraw(LP: Record<string, unknown>): void;
}
function removedBodyChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const NEW = rendererFactory(_lmReadSource('ogario/ogario.v4.js'));
    const defaults = (new Function('return ' + NEW.defaults) as () => { defaultSettings: object; defaultmapsettings: object })();
    const make = (new Function('return ' + NEW.factory) as () => (env: object) => unknown)();
    const ms = Object.assign({}, defaults.defaultmapsettings, { customSkins: false, vanillaSkins: false, ownVanillaSkin: false, showCellShadows: false,
        multiBoxShadow: false, cellContours: false, teammatesInd: false, oppColors: false, noColors: false, oneColoredSpectator: false });
    const LM = { play: false, playerCellsMulti: [], gameMode: ':ffa', showCustomSkins: false };
    const win = { legendmod: LM, navigator: {} };
    const R = make({ window: win, LM: LM, application: {}, defaultSettings: defaults.defaultSettings, defaultmapsettings: ms, ogarcopythelb: {}, ogario: {} }) as RmR;
    const discs: number[][] = [], placed: unknown[] = [], made: string[] = [], reserved: object[] = [];
    let ctx: RmCtx | null = null;
    R._lmPixi = { canvas: { width: 1600, height: 900 }, frameN: 1 };
    R.canvasWidth = 1600; R.canvasHeight = 900; R.scale = 1;
    R.cellsColored = {};
    R._lmPixiIdentityCtx = () => (ctx = { L: { spriteN: 0, virusGraphicN: 0 }, shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0 });
    R._lmCellCullFrame = () => null;
    R._lmPixiFxSprite = (_ly, img) => { reserved.push(img); return { src: img }; };
    R._lmMkClean = () => true;
    R.preDrawCellsColors = (color) => { made.push(color); R.cellsColored[color] = { width: 256, height: 256 }; };
    R._lmPixiPublishRemovedEffectBudget = () => undefined;
    /* the body painter of the stand-in prototype, on a context whose batch sinks are recorded */
    const LP: Record<string, unknown> = {};
    R._lmPixiInstallDraw(LP);
    const body = LP['_lmRemovedBody'] as (this: object, x: number, y: number, r: number, color: string, fb: boolean, cell?: object) => boolean;
    const cell = (r: number, color: string): object => ({ x: 0, y: 0, size: r, startSize: r, targetSize: 0, removed: true, nick: '', targetNick: 'Big', color: color });
    for (const r of [100, 600, 8000]) {
        discs.length = 0; placed.length = 0; made.length = 0; reserved.length = 0; R.cellsColored = {};
        const c = cell(r, '#ff3030');
        const planned = R._lmPixiRemovedCtx([c]);
        const looks = planned && planned._removedLooks;
        const painter = {
            _removedLooks: looks, _clip: null, globalCompositeOperation: 'source-over', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
            globalAlpha: 0.5, _removedShadow: null, _removedTint: null,
            _lmRemovedTintRgba: (v: number[]) => v, _lmRemovedTintOk: () => true, _lmRemovedTintSprite: () => undefined,
            _tx: (x: number) => x, _ty: (_x: number, y: number) => y, _k: () => 1, _close: () => undefined,
            _lmRemovedShadow: () => undefined,
            _disc: (x: number, y: number, rr: number, col: number[], a: number) => { discs.push([x, y, rr, a, col[0]!]); },
            _placeSprite: (...a: unknown[]) => { placed.push(a); }
        };
        const drawn = !!planned && body.call(painter, 0, 0, r, '#ff3030', false, c);
        const ok = !!planned && planned === ctx && drawn && made.length === 0 && reserved.length === 0 && placed.length === 0 &&
            Object.keys(R.cellsColored).length === 0 && !(looks && looks.has(c)) &&
            discs.length === 1 && discs[0]![2] === r && discs[0]![3] === 0.5 && discs[0]![4] === 1;
        check('removed fade body of ' + r + ' physical px radius: one analytical disc, no Canvas2D disc bitmap made, no texture reserved (#142)', ok,
            JSON.stringify({ planned: !!planned, drawn, made, reserved: reserved.length, placed: placed.length, look: !!(looks && looks.has(c)), discs }));
    }
    // Exercise the actual installed particle adapter, not a duplicate packing function.
    const particle = LP['_lmDeathParticle3d'] as (this: object, x: number, y: number, r: number, color: string, spawnFlash?: boolean) => boolean;
    const flags = R as unknown as Record<string, unknown>;
    const map = ms as Record<string, unknown>;
    const batch = { n: 0, data: new Float32Array(26) };
    const fx = { globalCompositeOperation: 'source-over', globalAlpha: 0.42, _clip: null, filter: 'none',
        shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, _lmRemovedK: () => 1, _tx: (x: number) => x + 3,
        _ty: (_x: number, y: number) => y - 2, _b: (kind: string) => { if (kind !== 'sdisc') throw Error(kind); return batch; }, _room: () => batch.data };
    const oldP = R._lmPixi;
    Object.assign(flags, { _jellyFrameId: 7, _lm3dDrawnF: 7, _lm3dFoodF: -1, _lmPixi: { ...oldP, gl: {}, state: 'ready' } });
    map['graphics3d'] = true;
    const ok3 = particle.call(fx, 20, 30, 12, '#ff3030');
    const packed = batch.n === 1 && batch.data[0] === 23 && batch.data[1] === 28 && batch.data[2] === 12 &&
        Math.abs(batch.data[6]! - 0.42) < 1e-6 && batch.data[10] === -4 && batch.data[12] === -1;
    const spawn = particle.call(fx, 20, 30, 12, '#ff3030', true) && batch.n === 2 &&
        batch.data[13] === 23 && batch.data[14] === 28 && batch.data[15] === 12 &&
        Math.abs(batch.data[19]! - 0.42) < 1e-6 && batch.data[23] === -6 && batch.data[25] === -1;
    const tiny = !particle.call(fx, 20, 30, 2, '#ff3030');
    // Reset before the next accepted frame; the test buffer holds two instances.
    batch.n = 0;
    flags['_lm3dDrawnF'] = 6;
    const stale = !particle.call(fx, 20, 30, 12, '#ff3030');
    flags['_lm3dFoodF'] = 7;
    const foodOnly = particle.call(fx, 20, 30, 12, '#ff3030');
    Object.assign(flags, { _lm3dFoodF: -1, _lm3dOnF: 9, _glSkinFrame: 9, _lm3dWhyF: 7, _lm3dWhy: '' });
    batch.n = 0;
    const emptyReady = particle.call(fx, 20, 30, 12, '#ff3030');
    flags['_lm3dWhy'] = 'aborted';
    const aborted = !particle.call(fx, 20, 30, 12, '#ff3030');
    map['graphics3d'] = false;
    const off = !particle.call(fx, 20, 30, 12, '#ff3030');
    R._lmPixi = oldP;
    check('#252 world death particles: one existing batch instance, position/radius/alpha preserved; fallback for small, stale, aborted and Classic frames; lit food or empty prepared scene valid',
        ok3 && packed && spawn && tiny && stale && foodOnly && emptyReady && aborted && off && batch.n === 1,
        JSON.stringify({ ok3, packed, spawn, tiny, stale, foodOnly, emptyReady, aborted, off, n: batch.n }));
    // Removed bodies execute before live-cell preparation: linked current-generation
    // material, original opacity and shadow order; no band or partial skin projection.
    const fadeCell = cell(60, '#ff3030'), fadeBatch = { n: 0, data: new Float32Array(13) }, calls: string[] = [];
    const fadeCtx = { ...fx, _k: () => 1, _removedTint: null as object | null, _removedLooks: new Map<object, object>(),
        _lmRemovedTintRgba: (v: number[]) => v, _lmRemovedShadow: () => { calls.push('shadow'); },
        _disc: () => { calls.push('disc'); }, _b: (kind: string) => { calls.push(kind); return fadeBatch; },
        _room: () => fadeBatch.data };
    const variant = { gen: 3, links: null as object[] | null, fail: false };
    Object.assign(flags, { _lmGlGen: 3, _lm3dWhy: '', _lmPixi: { ...oldP, gl: {}, state: 'ready', lm3d: variant } });
    map['graphics3d'] = true;
    const litFade = body.call(fadeCtx, 20, 30, 60, '#ff3030', false, fadeCell) && fadeBatch.n === 1 &&
        calls.join(',') === 'shadow,sdisc' && fadeBatch.data[0] === 23 && fadeBatch.data[1] === 28 && fadeBatch.data[2] === 60 &&
        Math.abs(fadeBatch.data[6]! - 0.42) < 1e-6 && fadeBatch.data[10] === -5 && fadeBatch.data[12] === -1;
    const flat = (c?: object): boolean => { calls.length = 0; return body.call(fadeCtx, 20, 30, 60, '#ff3030', false, c) &&
        calls.join(',') === 'shadow,disc' && fadeBatch.n === 1; };
    const band = flat();
    fadeCtx._removedLooks.set(fadeCell, { skinSprite: {} }); const skin = flat(fadeCell); fadeCtx._removedLooks.clear();
    fadeCtx._removedTint = {}; const tint = flat(fadeCell); fadeCtx._removedTint = null;
    variant.links = [{}]; const pending = flat(fadeCell); variant.links = null;
    variant.gen = 2; const generation = flat(fadeCell); variant.gen = 3;
    flags['_lm3dWhy'] = 'aborted'; const abortedFade = flat(fadeCell); flags['_lm3dWhy'] = '';
    map['graphics3d'] = false; const classicFade = flat(fadeCell);
    R._lmPixi = oldP;
    check('#252 circular removed body: one lit instance with original fade and shadow order; band, skin, tint, pending, stale-generation, aborted and Classic paths remain flat',
        litFade && band && skin && tint && pending && generation && abortedFade && classicFade,
        JSON.stringify({ litFade, band, skin, tint, pending, generation, abortedFade, classicFade }));
    {
        const c = { ...fadeCell, isVirus: true };
        const vlook = { virus: true, glow: { color: [0,1,0,1] } };
        const shape = { circ: [23,28,60,true], only: true, s: 0, e: 0, closed: true };
        const vctx = Object.assign(Object.create(LP), fadeCtx, {
            R, _removedLooks: new Map([[c,vlook]]), _subN: 1, _sub: [shape],
            fillStyle: '#00ff0080', strokeStyle: '#00aa00', lineWidth: 8,
            m: [1,0,0,1,3,-2], _removedShadow: null
        });
        let strokeCalls=0;
        vctx._lmRemovedContour=(x:number,y:number,r:number,w:number,col:string)=>{
            if(x===20&&y===30&&r===60&&w===8&&col==='#00aa00'&&vctx._removedShadow===vlook.glow)strokeCalls++;
            return true;
        };
        Object.assign(flags,{_lmPixi:{...oldP,gl:{},state:'ready',lm3d:variant},_lm3dWhy:''});
        map['graphics3d']=true;
        function fill(wantLit:boolean):boolean {
            calls.length=0;fadeBatch.n=0;
            return vctx._lmRemovedVirusFill(c)&&calls.join(',')===(wantLit?'shadow,sdisc':'shadow,disc')&&fadeBatch.n===(wantLit?1:0);
        }
        const lit=fill(true)&&fadeBatch.data[0]===23&&fadeBatch.data[1]===28&&fadeBatch.data[2]===60&&
            Math.abs(fadeBatch.data[6]!-0.42*128/255)<1e-6&&fadeBatch.data[10]===-5&&fadeBatch.data[12]===-1;
        calls.length=0;vctx._lmRemovedVirusStroke(c);
        const stroke=strokeCalls===1&&vctx._removedShadow===null&&calls.length===0&&fadeBatch.n===1;
        const oldSpikes=map['virusSpikes'];map['virusSpikes']=true;const spikeBody=fill(true);map['virusSpikes']=oldSpikes;
        vctx._removedTint={};const tint=fill(false);vctx._removedTint=null;
        variant.links=[{}];const pending=fill(false);variant.links=null;
        variant.gen=2;const gen=fill(false);variant.gen=3;
        flags['_lm3dWhy']='aborted';const aborted=fill(false);flags['_lm3dWhy']='';
        map['graphics3d']=false;const classic=fill(false);map['graphics3d']=true;
        shape.only=false;calls.length=0;fadeBatch.n=0;
        const poly=!vctx._lmRemovedVirusFill(c)&&calls.length===0&&fadeBatch.n===0;
        R._lmPixi=oldP;map['graphics3d']=false;
        check('#252 circular removed virus: exact fill alpha and transformed path, independent stroke/glow, spiked body, Classic/tint/shader/polygon fallback',
            lit&&stroke&&spikeBody&&tint&&pending&&gen&&aborted&&classic&&poly,
            JSON.stringify({lit,stroke,spikeBody,tint,pending,gen,aborted,classic,poly}));
    }
    {
        // End-to-end planner -> painter volumetric removed virus (L3D-R23/R24/R25/R26):
        // real planner look driven through real painter methods without artificial dual-look injection.
        const ds = { ...defaults.defaultSettings, cellShadowColor: '#00000059', cellShadowBlur: 18, cellShadowOffsetX: 13, cellShadowOffsetY: -7,
            virusStrokeSize: 8, virusSpikesRatio: 0.46, virusSpikesSize: 8, virusGlowSize: 14, virusGlowColor: '#00ff80' };
        const lm = { ...LM, _isReplay: false, showCustomSkins: false };
        const mp: Record<string, unknown> = { ...ms, graphics3d: true, virusSpikes: true, virusGlow: true, showCellShadows: true,
            jellyPhisycs: false, cellPhysicsMode: 'classic', showMass: false, oppColors: false };
        const resStats = { liveMesh: 0, liveShader: 0, liveGeom: 0, liveBuf: 0, liveVirusBuf: 0, progDestroyed: 0, shaderDestroyWithProgram: 0,
            fxQuadDestroyed: 0, fxDiscDestroyed: 0, doubleDestroyCalls: 0 };
        let throwOnShader = false;
        const fxQuadStub = { destroyed: false, destroy() { resStats.fxQuadDestroyed++; } };
        const fxDiscStub = { destroyed: false, destroy() { resStats.fxDiscDestroyed++; } };
        const mockPixi = {
            GlProgram: class { name: string; destroyed = false; constructor(o: { name: string }) { this.name = o.name; } destroy(): void { this.destroyed = true; resStats.progDestroyed++; } },
            UniformGroup: class {
                uniforms: Record<string, unknown>;
                buffer: { destroyed: boolean; destroy(): void };
                constructor(d: Record<string, { value: unknown }>) {
                    this.uniforms = {};
                    for (const k in d) this.uniforms[k] = d[k]!.value;
                    const virusOwned = 'u_pass' in d || 'u_virusStrokeWidth' in d;
                    resStats.liveBuf++;
                    if (virusOwned) resStats.liveVirusBuf++;
                    const buf = {
                        destroyed: false,
                        destroy() {
                            if (buf.destroyed) { resStats.doubleDestroyCalls++; return; }
                            buf.destroyed = true;
                            resStats.liveBuf--;
                            if (virusOwned) resStats.liveVirusBuf--;
                        }
                    };
                    this.buffer = buf;
                }
                update(): void {}
            },
            Geometry: class {
                _destroyed = false;
                buffers: unknown[] | null;
                constructor(o?: { attributes?: Record<string, { buffer?: unknown }> }) {
                    this.buffers = [];
                    if (o?.attributes) for (const k in o.attributes) this.buffers.push(o.attributes[k]!.buffer);
                    resStats.liveGeom++;
                }
                destroy(destroyBuffers = false): void {
                    if (this._destroyed || this.buffers === null) { resStats.doubleDestroyCalls++; throw new Error('double Geometry.destroy'); }
                    if (destroyBuffers) {
                        for (const b of this.buffers) (b as { destroy?: () => void })?.destroy?.();
                    }
                    this._destroyed = true;
                    this.buffers = null;
                    resStats.liveGeom--;
                }
            },
            Shader: class {
                _destroyed = false;
                glProgram: unknown;
                resources: Record<string, unknown> | null;
                constructor(o: { glProgram?: unknown; resources: Record<string, unknown> }) {
                    if (throwOnShader) throw new Error('injected shader creation failure');
                    this.glProgram = o.glProgram;
                    this.resources = o.resources;
                    resStats.liveShader++;
                }
                destroy(destroyProgram = false): void {
                    if (this._destroyed) { resStats.doubleDestroyCalls++; return; }
                    if (destroyProgram) resStats.shaderDestroyWithProgram++;
                    this._destroyed = true;
                    this.glProgram = null;
                    this.resources = null;
                    resStats.liveShader--;
                }
            },
            Mesh: class {
                visible = false; destroyed = false; label = ''; blendMode = ''; state: unknown;
                shader: unknown; geometry: unknown;
                constructor(o: { shader: unknown; geometry?: unknown }) {
                    this.shader = o.shader;
                    this.geometry = o.geometry;
                    resStats.liveMesh++;
                }
                destroy(opts?: unknown): void {
                    if (this.destroyed) { resStats.doubleDestroyCalls++; return; }
                    this.destroyed = true;
                    if (opts === true) {
                        (this.geometry as { destroy?: (b?: boolean) => void })?.destroy?.(true);
                        (this.shader as { destroy?: (b?: boolean) => void })?.destroy?.(true);
                    }
                    this.shader = null;
                    this.geometry = null;
                    resStats.liveMesh--;
                }
            },
            State: { for2d: () => ({}) },
            Rectangle: class { x = 0; y = 0; width = 1; height = 1; constructor(x = 0, y = 0, w = 1, h = 1) { this.x = x; this.y = y; this.width = w; this.height = h; } },
            Graphics: class { filterArea: unknown = null; filters: unknown = null; destroyed = false; clear() { return this; } moveTo() { return this; } lineTo() { return this; } closePath() { return this; } stroke() { return this; } fill() { return this; } destroy() { this.destroyed = true; } },
            AlphaFilter: class { alpha = 1; constructor(o: { alpha: number }) { this.alpha = o.alpha; } destroy() {} },
            Filter: class { resolution = 1; padding = 0; destroy() {} },
            defaultFilterVert: 'in vec2 aPosition; void main(){}'
        };
        const appStub = { customSkinsCache: {}, getCachedSkin: () => ({ width: 32, height: 32, naturalWidth: 32, naturalHeight: 32 }) };
        const testWin: Record<string, unknown> = { legendmod: lm, navigator: {}, application: appStub, PIXI: mockPixi };
        const vr = make({ window: testWin, LM: lm, application: appStub, defaultSettings: ds, defaultmapsettings: mp, ogarcopythelb: {}, ogario: {} }) as RmR & Record<string, unknown>;
        const added: Array<{ label?: string; kind?: string }> = [];
        const batches: Array<{ kind: string; n: number; data: Float32Array }> = [];
        const layerNodes = { _lmPxN: 0 };
        const fakeLy = { c: layerNodes, spriteN: 0, virusGraphicN: 0, pools: {}, used: {}, sprites: [], tiles: [], groups: [], groupN: 0, tileN: 0, tgt: { into: layerNodes, depth: false, segs: [], n: 0 }, textB: null, ctx: null as unknown, frame: 1, open: false };
        const CtxCtor = (vr['_lmPixiCtxClass'] as () => new (r: unknown, k: number) => RmCtx & Record<string, unknown>)();
        const liveCtx = new CtxCtor(vr, 3);
        liveCtx['L'] = fakeLy;
        const pState: Record<string, unknown> = {
            canvas: { width: 1600, height: 900 }, frameN: 1, gl: {}, state: 'ready', lost: false,
            fxQuad: fxQuadStub, fxDisc: fxDiscStub, fxMiss: 0,
            lm3d: { gen: 3, fail: false, links: null as object[] | null }, lm3dBad: undefined,
            removedVirus: null, removedVirusBad: undefined
        };
        vr._lmPixi = pState as unknown as RmR['_lmPixi'];
        vr['_lmGlGen'] = 3; vr['_lm3dWhy'] = ''; vr.canvasWidth = 1600; vr.canvasHeight = 900; vr.scale = 1;
        vr._lmCellCullFrame = () => null; vr._lmMkClean = () => true; vr._lmPixiPublishRemovedEffectBudget = () => undefined;
        vr['_lmPixiDiscImg'] = () => ({ width: 32, height: 32 });
        vr['_lmPixiFxView'] = () => undefined;
        vr['_lmPxAdd'] = (_layer: object, node: { label?: string; kind?: string }) => { added.push(node); };
        vr['_lmPixiFxBatch'] = (_ly: object, kind: string) => {
            const b = { kind, n: 0, data: new Float32Array(13 * 64), buf: { data: null as unknown, update: () => undefined }, geom: { instanceCount: 0 }, mesh: { label: 'batch-' + kind, visible: false, shader: { resources: {} } } };
            batches.push(b);
            return b;
        };
        vr['_lmVariantLink'] = (_gl: object, s: { gen: number; links: object[] | null; fail: boolean }) => {
            s.gen = 3; s.links = null; return true;
        };
        vr['_lmVariantReady'] = () => 0;
        vr['_lmVariantUnlink'] = () => undefined;
        vr._lmPixiIdentityCtx = () => {
            (liveCtx['_reset'] as () => void)();
            liveCtx['L'] = fakeLy;
            fakeLy.spriteN = 0; fakeLy.virusGraphicN = 0;
            return liveCtx;
        };
        const mkVir = (size: number, targetSize: number) => ({
            x: 20, y: 30, size, startSize: size, targetSize, removed: true, isVirus: true,
            virusColor: '#00ff0080', virusStroke: '#00aa00',
            lmVirusSpikePath(p: { lineTo(x: number, y: number): void }, cx: number, cy: number, r: number, w: number) {
                const count = Math.max(3, ~~(r * 0.46) || 0), step = Math.PI * 2 / count;
                for (let i = 0, j = step / 2; i <= Math.PI * 2 + step; j = (i += step) + step / 2) {
                    p.lineTo(~~(cx + (r - w) * Math.sin(i)), ~~(cy + (r - w) * Math.cos(i)));
                    p.lineTo(~~(cx + r * Math.sin(j)), ~~(cy + r * Math.cos(j)));
                }
            }
        });
        function paintVirus(ctx2: RmCtx & Record<string, unknown>, c: ReturnType<typeof mkVir>, bodyAlpha: number, strokeAlpha: number): void {
            (ctx2['save'] as () => void)();
            ctx2['fillStyle'] = c.virusColor; ctx2['strokeStyle'] = c.virusStroke;
            ctx2['lineWidth'] = ds.virusStrokeSize;
            if (mp['showCellShadows']) {
                ctx2['shadowColor'] = ds.cellShadowColor; ctx2['shadowBlur'] = ds.cellShadowBlur;
                ctx2['shadowOffsetX'] = ds.cellShadowOffsetX; ctx2['shadowOffsetY'] = ds.cellShadowOffsetY;
            }
            ctx2['globalAlpha'] = bodyAlpha;
            (ctx2['beginPath'] as () => void)();
            (ctx2['arc'] as (x: number, y: number, r: number, a0: number, a1: number) => void)(c.x, c.y, c.size, 0, Math.PI * 2);
            (ctx2['closePath'] as () => void)();
            (ctx2['_lmRemovedVirusFill'] as (cell: object) => boolean)(c);
            ctx2['globalAlpha'] = strokeAlpha;
            if (mp['virusGlow']) { ctx2['shadowBlur'] = ds.virusGlowSize; ctx2['shadowColor'] = ds.virusGlowColor; }
            if (mp['virusSpikes'] && !mp['jellyPhisycs'] && mp['cellPhysicsMode'] !== 'liquid') {
                (ctx2['beginPath'] as () => void)();
                c.lmVirusSpikePath(ctx2 as unknown as { lineTo(x: number, y: number): void }, c.x, c.y, c.size - 2, ds.virusSpikesSize);
            }
            (ctx2['_lmRemovedVirusStroke'] as (cell: object) => void)(c);
            (ctx2['restore'] as () => void)();
            (ctx2['_close'] as () => void)();
        }
        function resetFrame(): void {
            const nextFrame = ((pState['frameN'] as number) || 1) + 1;
            pState['frameN'] = nextFrame;
            fakeLy.frame = nextFrame;
            const rv = pState['removedVirus'] as { used: number; slots: Array<{ fillMesh: { visible: boolean }; strokeMesh: { visible: boolean } } | undefined> } | null;
            if (rv) {
                for (const s of rv.slots) if (s) { s.fillMesh.visible = false; s.strokeMesh.visible = false; }
                rv.used = 0;
            }
            added.length = 0; batches.length = 0; pState['fxMiss'] = 0;
        }

        // 1. Real planner -> real painter: shrinking spiked virus with virusGlow + cellShadow.
        const shrinkV = mkVir(60, 0);
        const p1 = vr._lmPixiRemovedCtx([shrinkV]) as (RmCtx & Record<string, unknown>) | null;
        const l1 = p1?._removedLooks?.get(shrinkV) as { virusVolumetric?: { fillMesh: { visible: boolean; destroyed: boolean }; strokeMesh: { visible: boolean; destroyed: boolean }; u: { uniforms: Record<string, Float32Array | number> } }; virusStroke?: object; polygonShadow?: object } | undefined;
        const rvOwner1 = pState['removedVirus'] as {
            used: number;
            prog: { destroyed?: boolean };
            pass0: { buffer: { destroyed?: boolean } };
            pass1: { buffer: { destroyed?: boolean } };
            slots: Array<{
                fillMesh: { visible: boolean; destroyed: boolean; destroy(opts?: unknown): void };
                strokeMesh: { visible: boolean; destroyed: boolean; destroy(opts?: unknown): void };
                fillSh?: { _destroyed?: boolean };
                strokeSh?: { _destroyed?: boolean };
                geom?: { _destroyed?: boolean };
                u: { buffer: { destroyed?: boolean }; uniforms: Record<string, Float32Array | number> };
            } | undefined>;
        } | null;
        paintVirus(p1!, shrinkV, 0.42 * 0.5, 0.42);
        const u1 = l1?.virusVolumetric?.u.uniforms;
        const sdisc1 = batches.filter(b => b.kind === 'sdisc');
        const volOk = !!p1 && !!l1?.virusVolumetric && !l1.virusStroke && !l1.polygonShadow && rvOwner1?.used === 1 &&
            added.some(n => n.label === 'lm-removed-virus-fill') && added.some(n => n.label === 'lm-removed-virus-stroke') &&
            !!l1.virusVolumetric.fillMesh.visible && !!l1.virusVolumetric.strokeMesh.visible &&
            sdisc1.length === 1 && sdisc1[0]!.n === 1 && sdisc1[0]!.data[7] === -19 &&
            Math.abs((u1!['u_fill'] as Float32Array)[3]! - 0.21 * 128 / 255) < 1e-6 &&
            Math.abs((u1!['u_stroke'] as Float32Array)[3]! - 0.42) < 1e-6 &&
            u1!['u_virusGlowEnabled'] === 1 && u1!['u_virusGlowSize'] === 14 &&
            Math.abs((u1!['u_glow'] as Float32Array)[3]! - 0.42 * 0.45) < 1e-6 &&
            (u1!['u_glowShift'] as Float32Array)[0] === 13 && (u1!['u_glowShift'] as Float32Array)[1] === -7 &&
            pState['fxMiss'] === 0;

        // 2. L3D-R26 ordinary stroke shadow (showCellShadows=true, virusGlow=false), including virusAlpha=0 at zoom 0.5, DPR 2.
        resetFrame();
        mp['virusGlow'] = false; vr.scale = 0.5; (pState['canvas'] as { width: number }).width = 3200;
        const p2 = vr._lmPixiRemovedCtx([shrinkV]) as (RmCtx & Record<string, unknown>) | null;
        const l2 = p2?._removedLooks?.get(shrinkV) as typeof l1;
        paintVirus(p2!, shrinkV, 0, 0.6);
        const u2 = l2?.virusVolumetric?.u.uniforms;
        const zeroBodyStrokeShadow = !!p2 && !!l2?.virusVolumetric && !l2.virusVolumetric.fillMesh.visible &&
            !!l2.virusVolumetric.strokeMesh.visible && batches.filter(b => b.kind === 'sdisc').length === 0 &&
            u2!['u_virusGlowEnabled'] === 2 && u2!['u_virusGlowSize'] === 18 &&
            Math.abs((u2!['u_glow'] as Float32Array)[3]! - 0.6 * 0x59 / 255) < 1e-6 &&
            (u2!['u_glowShift'] as Float32Array)[0] === 13 && (u2!['u_glowShift'] as Float32Array)[1] === -7 &&
            pState['fxMiss'] === 0;
        resetFrame();
        vr.scale = 2; (pState['canvas'] as { width: number }).width = 1600;
        const p2b = vr._lmPixiRemovedCtx([shrinkV]) as (RmCtx & Record<string, unknown>) | null;
        const l2b = p2b?._removedLooks?.get(shrinkV) as typeof l1;
        paintVirus(p2b!, shrinkV, 0.3, 0.8);
        const u2b = l2b?.virusVolumetric?.u.uniforms;
        const partialBodyStrokeShadow = !!p2b && !!l2b?.virusVolumetric?.fillMesh.visible && !!l2b.virusVolumetric.strokeMesh.visible &&
            u2b!['u_virusGlowEnabled'] === 2 && (u2b!['u_glowShift'] as Float32Array)[0] === 6.5 && (u2b!['u_glowShift'] as Float32Array)[1] === -3.5 &&
            pState['fxMiss'] === 0;
        resetFrame();
        vr.scale = 1; mp['showCellShadows'] = false; mp['virusGlow'] = true;
        const p2c = vr._lmPixiRemovedCtx([shrinkV]) as (RmCtx & Record<string, unknown>) | null;
        const l2c = p2c?._removedLooks?.get(shrinkV) as typeof l1;
        paintVirus(p2c!, shrinkV, 0.8, 0.8);
        const u2c = l2c?.virusVolumetric?.u.uniforms;
        const glowNoShadowShift = !!p2c && u2c!['u_virusGlowEnabled'] === 1 &&
            (u2c!['u_glowShift'] as Float32Array)[0] === 0 && (u2c!['u_glowShift'] as Float32Array)[1] === 0 && pState['fxMiss'] === 0;

        // 3. L3D-R23 / L3D-R24 real planner-driven fallbacks (never dual-injecting virusVolumetric + virusStroke).
        mp['showCellShadows'] = true;
        const regV = mkVir(60, 50);
        function checkRealFallback(setup: () => void, restore: () => void): boolean {
            resetFrame();
            setup();
            try {
                const pl = vr._lmPixiRemovedCtx([regV]) as (RmCtx & Record<string, unknown>) | null;
                if (!pl) return false;
                const lk = pl._removedLooks?.get(regV) as typeof l1 & { virusFill?: object };
                if (!lk || lk.virusVolumetric || !lk.virusStroke) return false;
                paintVirus(pl, regV, 0.5, 0.7);
                const noVol = !added.some(n => n.label === 'lm-removed-virus-fill' || n.label === 'lm-removed-virus-stroke');
                return noVol && pState['fxMiss'] === 0;
            } finally { restore(); }
        }
        const fbPending = checkRealFallback(
            () => { Object.assign(rvOwner1!, { links: [{}], polled: -1 }); },
            () => { Object.assign(rvOwner1!, { links: null, polled: -1 }); });
        const fbFailed = checkRealFallback(
            () => { pState['removedVirusBad'] = 3; },
            () => { pState['removedVirusBad'] = undefined; });
        const fbStale = checkRealFallback(
            () => { (pState['lm3d'] as { gen: number }).gen = 2; },
            () => { (pState['lm3d'] as { gen: number }).gen = 3; });
        const fbAborted = checkRealFallback(
            () => { vr['_lm3dWhy'] = 'aborted'; },
            () => { vr['_lm3dWhy'] = ''; });
        resetFrame(); vr['_lm3dWhy'] = 'aborted';
        const fbAbortedShrink = vr._lmPixiRemovedCtx([shrinkV]) === null && (pState['removedVirus'] as { used: number }).used === 0;
        vr['_lm3dWhy'] = '';
        const fbTint = checkRealFallback(
            () => { lm._isReplay = true; testWin['replayGreyScale'] = true; },
            () => { lm._isReplay = false; delete testWin['replayGreyScale']; });
        const makeDl = (new Function('return ' + NEW.factory.replace(/\bvar _lmDlVirus\s*=\s*null\b/, 'var _lmDlVirus = "dl_virus"')))() as (env: object) => unknown;
        const vrDl = makeDl({ window: testWin, LM: lm, application: appStub, defaultSettings: ds, defaultmapsettings: mp, ogarcopythelb: {}, ogario: {} }) as RmR & Record<string, unknown>;
        vrDl._lmPixi = pState as unknown as RmR['_lmPixi'];
        vrDl['_lmGlGen'] = 3; vrDl['_lm3dWhy'] = ''; vrDl.canvasWidth = 1600; vrDl.canvasHeight = 900; vrDl.scale = 1;
        vrDl._lmCellCullFrame = () => null; vrDl._lmMkClean = () => true; vrDl._lmPixiPublishRemovedEffectBudget = () => undefined;
        vrDl['_lmPixiDiscImg'] = () => ({ width: 32, height: 32 });
        vrDl['_lmPixiFxView'] = () => undefined;
        vrDl['_lmPxAdd'] = (_layer: object, node: { label?: string; kind?: string }) => { added.push(node); };
        vrDl['_lmPixiFxBatch'] = vr['_lmPixiFxBatch'];
        vrDl['_lmVariantLink'] = vr['_lmVariantLink'];
        vrDl['_lmVariantReady'] = () => 0;
        vrDl['_lmVariantUnlink'] = () => undefined;
        const dlCtx = new CtxCtor(vrDl, 3);
        dlCtx['L'] = fakeLy;
        vrDl._lmPixiIdentityCtx = () => {
            (dlCtx['_reset'] as () => void)();
            dlCtx['L'] = fakeLy;
            fakeLy.spriteN = 0; fakeLy.virusGraphicN = 0;
            return dlCtx;
        };
        resetFrame();
        const dlPlan = vrDl._lmPixiRemovedCtx([regV]) as (RmCtx & Record<string, unknown>) | null;
        const dlLook = dlPlan?._removedLooks?.get(regV) as (typeof l1 & { virusStroke?: object }) | undefined;
        if (dlPlan && dlLook) paintVirus(dlPlan, regV, 0.5, 0.7);
        const fbDl = !!dlPlan && !!dlLook && !dlLook.virusVolumetric && !!dlLook.virusStroke &&
            !added.some(n => n.label === 'lm-removed-virus-fill' || n.label === 'lm-removed-virus-stroke') && pState['fxMiss'] === 0;
        const fbJelly = checkRealFallback(
            () => { mp['jellyPhisycs'] = true; },
            () => { mp['jellyPhisycs'] = false; });
        const fbClassic = checkRealFallback(
            () => { mp['graphics3d'] = false; },
            () => { mp['graphics3d'] = true; });
        // Mid-pass invalid transform & destroyed slot recovery.
        resetFrame();
        const pMid = vr._lmPixiRemovedCtx([shrinkV]) as (RmCtx & Record<string, unknown>) | null;
        (pMid!['scale'] as (sx: number, sy: number) => void)(2, 1);
        paintVirus(pMid!, shrinkV, 0.5, 0.7);
        const badTransformDeclined = !added.some(n => n.label === 'lm-removed-virus-fill' || n.label === 'lm-removed-virus-stroke') &&
            batches.some(b => b.kind === 'sdisc' && b.n > 0) && pState['fxMiss'] === 1;
        // L3D-R27: ownership-aware destroyed-slot disposal (fill-only, stroke-only, both, repeated recovery, failed replacement).
        function isSlotDisposed(s: NonNullable<typeof rvOwner1>['slots'][number]): boolean {
            return !!s && s.fillMesh.destroyed && s.strokeMesh.destroyed &&
                !!s.fillSh?._destroyed && !!s.strokeSh?._destroyed && !!s.geom?._destroyed && !!s.u.buffer.destroyed;
        }
        const recoveryBase = {...resStats};
        function countsBounded(): boolean {
            return resStats.liveMesh === 2 && resStats.liveShader === 2 && resStats.liveGeom === 1 && resStats.liveVirusBuf === 3 && resStats.liveBuf === recoveryBase.liveBuf &&
                resStats.progDestroyed === 0 && resStats.shaderDestroyWithProgram === 0 &&
                resStats.fxQuadDestroyed === 0 && resStats.fxDiscDestroyed === 0 && resStats.doubleDestroyCalls === 0 &&
                !rvOwner1!.prog.destroyed && !rvOwner1!.pass0.buffer.destroyed && !rvOwner1!.pass1.buffer.destroyed;
        }
        resetFrame();
        const sFillOnly = rvOwner1!.slots[0]!;
        const sFillOnlyResources = {...sFillOnly};
        sFillOnly.fillMesh.destroy(false);
        const rFillRec = vr._lmPixiRemovedCtx([shrinkV])?._removedLooks?.get(shrinkV) as typeof l1;
        const fillOnlyOk = !!rFillRec?.virusVolumetric && rFillRec.virusVolumetric !== (sFillOnly as unknown) &&
            isSlotDisposed(sFillOnlyResources) && countsBounded();

        resetFrame();
        const sStrokeOnly = rvOwner1!.slots[0]!;
        const sStrokeOnlyResources = {...sStrokeOnly};
        sStrokeOnly.strokeMesh.destroy(false);
        const rStrokeRec = vr._lmPixiRemovedCtx([shrinkV])?._removedLooks?.get(shrinkV) as typeof l1;
        const strokeOnlyOk = !!rStrokeRec?.virusVolumetric && rStrokeRec.virusVolumetric !== (sStrokeOnly as unknown) &&
            isSlotDisposed(sStrokeOnlyResources) && countsBounded();

        resetFrame();
        const sBoth = rvOwner1!.slots[0]!;
        const sBothResources = {...sBoth};
        sBoth.fillMesh.destroy(false); sBoth.strokeMesh.destroy(false);
        const rBothRec = vr._lmPixiRemovedCtx([shrinkV])?._removedLooks?.get(shrinkV) as typeof l1;
        const bothOk = !!rBothRec?.virusVolumetric && rBothRec.virusVolumetric !== (sBoth as unknown) &&
            isSlotDisposed(sBothResources) && countsBounded();

        let cyclesOk = true;
        for (let cyc = 0; cyc < 10; cyc++) {
            resetFrame();
            const cur = rvOwner1!.slots[0]!;
            const curResources = {...cur};
            if (cyc % 3 === 0) cur.fillMesh.destroy(false);
            else if (cyc % 3 === 1) cur.strokeMesh.destroy(false);
            else { cur.fillMesh.destroy(false); cur.strokeMesh.destroy(false); }
            const rCyc = vr._lmPixiRemovedCtx([shrinkV])?._removedLooks?.get(shrinkV) as typeof l1;
            if (!rCyc?.virusVolumetric || !isSlotDisposed(curResources) || !countsBounded()) cyclesOk = false;
        }

        resetFrame();
        const sFailOld = rvOwner1!.slots[0]!;
        const sFailOldResources = {...sFailOld};
        sFailOld.fillMesh.destroy(false);
        throwOnShader = true;
        const failAllocRes = vr._lmPixiRemovedCtx([shrinkV]);
        throwOnShader = false;
        const failAllocCleared = failAllocRes === null && rvOwner1!.used === 0 && rvOwner1!.slots[0] === undefined &&
            isSlotDisposed(sFailOldResources) && resStats.liveMesh === 0 && resStats.liveShader === 0 &&
            resStats.liveGeom === 0 && resStats.liveVirusBuf === 2 && resStats.liveBuf === recoveryBase.liveBuf - 1 && resStats.doubleDestroyCalls === 0;
        resetFrame();
        const rAfterFail = vr._lmPixiRemovedCtx([shrinkV])?._removedLooks?.get(shrinkV) as typeof l1;
        const destroyedSlotReplaced = fillOnlyOk && strokeOnlyOk && bothOk && cyclesOk && failAllocCleared &&
            !!rAfterFail?.virusVolumetric && !rAfterFail.virusVolumetric.fillMesh.destroyed && countsBounded();

        // 4. Late reservation failure rollback: v1 reserves real slot 0, then cell 2 fails late inside try{}.
        resetFrame();
        const oldFxSprite = vr['_lmPixiFxSprite'];
        vr['_lmPixiFxSprite'] = () => null;
        const lateFailCell = { x: 120, y: 30, size: 60, startSize: 60, targetSize: 0, removed: true, nick: '', targetNick: 'Skinned', color: '#ff3030', lmPaintNormalSkinKey: () => 'fixture' };
        const oldCustomSkins = mp['customSkins']; mp['customSkins'] = true; lm.showCustomSkins = true;
        const lateRes = vr._lmPixiRemovedCtx([shrinkV, lateFailCell]);
        mp['customSkins'] = oldCustomSkins; lm.showCustomSkins = false; vr['_lmPixiFxSprite'] = oldFxSprite;
        const lateRollback = lateRes === null && rvOwner1!.used === 0 && !rvOwner1!.slots[0]!.fillMesh.visible && !rvOwner1!.slots[0]!.strokeMesh.visible;

        // 5. L3D-R25: 16-slot cap vs independent two-pass 4 MiB physical fragment-area cap.
        resetFrame();
        const seventeen = Array.from({ length: 17 }, (_, idx) => ({ ...regV, x: idx * 10 }));
        const capPlan = vr._lmPixiRemovedCtx(seventeen) as (RmCtx & Record<string, unknown>) | null;
        const capOk = !!capPlan && rvOwner1!.used === 16 &&
            !!(capPlan._removedLooks?.get(seventeen[15]!) as typeof l1)?.virusVolumetric &&
            !(capPlan._removedLooks?.get(seventeen[16]!) as typeof l1)?.virusVolumetric &&
            !!(capPlan._removedLooks?.get(seventeen[16]!) as typeof l1)?.virusStroke;
        resetFrame();
        const oldAreaSh = mp['showCellShadows'], oldAreaGl = mp['virusGlow'];
        mp['showCellShadows'] = false; mp['virusGlow'] = false;
        (pState['canvas'] as { width: number; height: number }).width = 3200;
        (pState['canvas'] as { width: number; height: number }).height = 1800;
        vr.scale = 1;
        const big1 = mkVir(240, 230), big2 = mkVir(240, 230), big3 = mkVir(240, 230);
        const areaPlan = vr._lmPixiRemovedCtx([big1, big2, big3]) as (RmCtx & Record<string, unknown>) | null;
        const areaCapOk = !!areaPlan && rvOwner1!.used === 2 &&
            !!(areaPlan._removedLooks?.get(big1) as typeof l1)?.virusVolumetric &&
            !!(areaPlan._removedLooks?.get(big2) as typeof l1)?.virusVolumetric &&
            !(areaPlan._removedLooks?.get(big3) as typeof l1)?.virusVolumetric &&
            !!(areaPlan._removedLooks?.get(big3) as typeof l1)?.virusStroke;
        mp['showCellShadows'] = oldAreaSh; mp['virusGlow'] = oldAreaGl;
        (pState['canvas'] as { width: number; height: number }).width = 1600;
        (pState['canvas'] as { width: number; height: number }).height = 900;
        const rvGlsl = (vr['_lmGlslRemovedVirus'] as () => { vs: string; fs: string })();
        const classicGlsl = (vr['_lmGlslCell'] as (s?: boolean) => { vs: string; fs: string })(false);
        const glslOk = rvGlsl.fs.includes('lm3dVirusSurface') && rvGlsl.fs.includes('virusStarRadius') &&
            rvGlsl.fs.includes('lmErf') && rvGlsl.fs.includes('lm3dShade') && rvGlsl.fs.includes('u_pass') && rvGlsl.vs.includes('u_glowShift') &&
            !classicGlsl.fs.includes('lm3dVirusSurface') && !classicGlsl.fs.includes('lm3dShade');

        check('#252 volumetric removed virus (R23-R26): real planner->painter, independent shadow/glow, full fallback matrix, late rollback, 16-slot & 2-pass area caps',
            volOk && zeroBodyStrokeShadow && partialBodyStrokeShadow && glowNoShadowShift &&
            fbPending && fbFailed && fbStale && fbAborted && fbAbortedShrink && fbTint && fbDl && fbJelly && fbClassic &&
            badTransformDeclined && destroyedSlotReplaced && lateRollback && capOk && areaCapOk && glslOk,
            JSON.stringify({ volOk, zeroBodyStrokeShadow, partialBodyStrokeShadow, glowNoShadowShift, fbPending, fbFailed, fbStale, fbAborted, fbAbortedShrink, fbTint, fbDl, fbJelly, fbClassic, badTransformDeclined, destroyedSlotReplaced, fillOnlyOk, strokeOnlyOk, bothOk, cyclesOk, failAllocCleared, resourceStats: resStats, recoveryBase, lateRollback, capOk, areaCapOk, glslOk }));
    }
    // Exercise both public removed-picture entry points with the real shared adapter.
    {
        const oldView = flags['_lmPixiFxView'], oldAdd = flags['_lmPxAdd'];
        const u = { u_center: new Float32Array(2), u_uvScale: new Float32Array(2), u_radius: 0, u_alpha: 0 };
        const src = { destroyed: false }, sp = { texture: { source: src } }, mask = {};
        const mesh = { destroyed: false, visible: false, shader: { resources: { u_pic: src } } };
        let updates = 0, added = 0, fallback = 0;
        const slot = { mesh, u: { uniforms: u, update: () => { updates++; } } };
        const c = { ...fadeCell, _lm3d: { fadeGen: 0 } }, raw = {}, video = {};
        const look = { node: raw, skinSprite: sp, skinMask: mask, video, videoSprite: sp, videoMask: mask, sphereSkin: slot };
        const ctx = Object.assign(Object.create(LP), fx, {
            R, L: { c: {} }, into: null, _removedTint: null, _removedLooks: new Map([[c, look]]),
            _close: () => undefined, _lmRemovedClippedSprite: () => { fallback++; return true; }
        });
        Object.assign(flags, { _lmPixi: { ...oldP, gl: {}, state: 'ready', removedSphere: { gen: 3, fail: false, links: null } },
            _lmPixiFxView: () => undefined, _lmPxAdd: (_layer: object, node: object) => { if (node === mesh) added++; } });
        map['graphics3d'] = true;
        const landscape = ctx._lmRemovedVideoDraw(c, video, 20, 30, 12, 2, 1) &&
            u.u_uvScale[0] === 0.5 && u.u_uvScale[1] === 1;
        const portrait = ctx._lmRemovedVideoDraw(c, video, 20, 30, 12, 1, 4) &&
            u.u_uvScale[0] === 1 && u.u_uvScale[1] === 0.25;
        const rawReset = ctx._lmRemovedSkinDraw(c, raw, 20, 30, 12) &&
            u.u_uvScale[0] === 1 && u.u_uvScale[1] === 1 &&
            u.u_center[0] === 23 && u.u_center[1] === 28 && u.u_radius === 12 &&
            Math.abs(u.u_alpha - 0.42) < 1e-6 && c._lm3d.fadeGen === 3;
        const sourceMismatch = ctx._lmRemovedSkinDraw(c, {}, 20, 30, 12) === false;
        const badCrop = ctx._lmRemovedVideoDraw(c, video, 20, 30, 12, Infinity, 1) && fallback === 1;
        mesh.shader.resources.u_pic = { destroyed: false };
        const replaced = ctx._lmRemovedVideoDraw(c, video, 20, 30, 12, 1, 1) && fallback === 2;
        mesh.shader.resources.u_pic = src;
        map['graphics3d'] = false;
        const classic = ctx._lmRemovedSkinDraw(c, raw, 20, 30, 12) && fallback === 3;
        R._lmPixi = oldP; flags['_lmPixiFxView'] = oldView; flags['_lmPxAdd'] = oldAdd;
        check('#252 raw/video spherical fade: cover in both axes, raw resets pooled crop, original alpha/position, source and Classic fallback',
            landscape && portrait && rawReset && sourceMismatch && badCrop && replaced && classic && updates === 3 && added === 3,
            JSON.stringify({ landscape, portrait, rawReset, sourceMismatch, badCrop, replaced, classic, updates, added, fallback }));
    }
    {
        // Use the real removed-list planner in all three physics modes, with
        // the GPU reservation isolated. The obsolete polygon must not be read.
        const pic={width:64,height:64,_lmCircle:true}, app={customSkinsCache:{},getCachedSkin:()=>pic};
        const w={legendmod:{...LM,showCustomSkins:true},navigator:{},application:app};
        const m={...ms,graphics3d:true,customSkins:true,FBTracking:false};
        const r=make({window:w,LM:w.legendmod,application:app,defaultSettings:defaults.defaultSettings,defaultmapsettings:m,ogarcopythelb:{},ogario:{}}) as RmR;
        const rf=r as unknown as Record<string,unknown>, mf=m as Record<string,unknown>;
        const sp={texture:{source:{}}}, slot={};
        let count=0;
        r._lmPixi={canvas:{width:1600,height:900},frameN:1};r.canvasWidth=1600;r.canvasHeight=900;r.scale=1;
        r._lmPixiIdentityCtx=()=>({L:{spriteN:0,virusGraphicN:0},shadowBlur:0,shadowOffsetX:0,shadowOffsetY:0});
        r._lmCellCullFrame=()=>null;r._lmMkClean=()=>true;r._lmPixiPublishRemovedEffectBudget=()=>undefined;
        rf['_lmPixiRemovedReserve']=()=>sp;rf['_lm3dRemovedTurn']=()=>({});
        rf['_lmPixiRemovedSphereReserve']=(_p:object,_c:object,s:object)=>{if(s!==sp)throw Error('wrong skin source');count++;return slot;};
        const c={...cell(60,'#ff3030'),lmPaintNormalSkinKey:()=> 'fixture'};
        Object.defineProperty(c,'points',{get(){throw Error('stale perimeter accessed');}});
        const modes=['classic','jelly','liquid'].map(mode=>{
            mf['jellyPhisycs']=mode==='jelly';mf['cellPhysicsMode']=mode==='liquid'?'liquid':'classic';
            const p=r._lmPixiRemovedCtx([c]),look=p?._removedLooks?.get(c) as {sphereSkin?:object}|undefined;
            return look?.sphereSkin===slot;
        });
        mf['cellContours']=true;
        const contour=r._lmPixiRemovedCtx([c])?._removedLooks?.get(c) as {sphereSkin?:object}|undefined;
        mf['cellContours']=false;mf['graphics3d']=false;
        const off=r._lmPixiRemovedCtx([c])?._removedLooks?.get(c) as {sphereSkin?:object}|undefined;
        check('#252 removed-list planner: Classic physics, Jelly and Liquid use the same circular spherical reservation; contours and 3D-off stay flat',modes.every(Boolean)&&!!contour&&!contour.sphereSkin&&!!off&&!off.sphereSkin&&count===3,JSON.stringify({modes,count,contour:!!contour,off:!!off}));
    }
    made.length = 0; reserved.length = 0;
    const huge = R._lmPixiRemovedCtx([cell(8300, '#00bbff')]);
    check('removed fade body over 8192 physical px radius: the list keeps Canvas2D (no native ink, no bitmap, no texture)',
        huge === null && made.length === 0 && reserved.length === 0, JSON.stringify({ huge: !!huge, made, reserved: reserved.length }));
}

/* The frame's motion time (render-frame.js _lmFrameClock, frame-step.js, cell-motion.js moveCell), the
 * real scripts in a Node context with a stub clock: evenly spaced requestAnimationFrame timestamps
 * whose callbacks start late by uneven amounts (main thread work before them) give even cell steps
 * and even camera steps (setView's _lmFrameF); the cells' time never goes backwards and is never past
 * the frame's Date.now(); without a usable timestamp (none, one already used, another clock's, a
 * stale one) the frame is timed by its start, as before (camera from renderStarted, cells from
 * Date.now()). renderFrame returns right after the world frame step (no 2D context). */
interface FcCell { x: number; y: number; size: number; startX: number; startY: number; startSize: number; targetX: number; targetY: number; targetSize: number; updateTime: number; time: number; removed: boolean; alpha?: number; moveCell(): void }
interface FcView { _lmRafTs: number; renderStarted: number; _lmFrameF: number; _lmViewT?: number; camX: number; camY: number; renderFrame(): void }
interface FcLm { time: number; _lmMoveT?: number; cells: FcCell[] }
/* #208 Accessory physics (cell-model.js lmAccessory*): on the real functions and the real
 * drawImageSpecialSkin in Node. Off (the setting): no state, the drawing of before (the same drawImage
 * and the same PixiJS suffix attempt). On, with any cell physics (Classic too): a stationary cell's accessories stay at
 * exactly 0, a steady pace with uneven packets and frames swings none; speeding up tilts a hat back and swings a hanging medal back, braking the other way, and
 * each settles to exactly 0, within its largest tilt; the same swing at 30, 60 and 144 frames per second;
 * a jump, a stall, a recycled id and a removed cell start at rest; a context that cannot turn a picture
 * draws it upright and keeps its slot; at most two slots, a slot not drawn for a frame let go; one state
 * per cell object, the cell's fields untouched; a preview changes nothing. */
function accessoryChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    interface AcSlot { n: string; a: number; w: number; f: number }
    interface AcState { id: number; f: number; tilt: boolean; s0: AcSlot; s1: AcSlot }
    interface AcSpec { max: number }
    interface AcCell {
        id: number; x: number; y: number; size: number; removed: boolean; targetX: number; targetY: number; targetSize: number; _lmAcc?: AcState;
        drawImageSpecialSkin?: (n: string, b: number, c: number, d: number, e: number, style: object, preview?: (...a: unknown[]) => void) => void;
    }
    interface AcSandbox {
        lmAccessoryAngle(cell: AcCell, name: string, style: object): number; lmAccessoryTilted(cell: AcCell): boolean;
        LM_ACCESSORY_SPECS: Record<string, AcSpec>; drawImageSpecialSkin: NonNullable<AcCell['drawImageSpecialSkin']>;
    }
    const file = path.join(root, 'LMexpress', 'engine', 'core', 'world', 'cell-model.js');
    const src = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const parts = ['lmAccessorySpecTable', 'lmAccessoryStep', 'lmAccessorySlotFree', 'lmAccessoryFrame', 'lmAccessoryAngle', 'lmAccessoryTilted', 'lmAccessoryPaint'].map((n) => {
        const f = grabFn(src, n);
        if (!f) throw new Error('cell-model.js: function ' + n + ' not found');
        return f;
    });
    const vars = ['LM_ACCESSORY_V_FULL', 'LM_ACCESSORY_REST', 'LM_ACCESSORY_BAND', 'LM_ACCESSORY_SPECS'].map((n) => {
        const v = grabVar(src, n);
        if (!v) throw new Error('cell-model.js: var ' + n + ' not found');
        return v;
    });
    const di = src.indexOf('this.drawImageSpecialSkin = function');
    if (di < 0) throw new Error('cell-model.js: drawImageSpecialSkin not found');
    const drawFn = block(src, src.indexOf('function', di));
    /* a 2D context that records what is drawn (instanceof CanvasRenderingContext2D) */
    class Ctx2D {
        log: string[] = [];
        save(): void { this.log.push('save'); }
        restore(): void { this.log.push('restore'); }
        translate(x: number, y: number): void { this.log.push('translate ' + x.toFixed(3) + ' ' + y.toFixed(3)); }
        rotate(a: number): void { this.log.push('rotate ' + a.toFixed(5)); }
        drawImage(_i: unknown, x: number, y: number, w: number, h: number): void { this.log.push('drawImage ' + [x, y, w, h].map((v) => v.toFixed(3)).join(' ')); }
    }
    const ms = { accessoryPhysics: false, jellyPhisycs: true, cellPhysicsMode: 'jelly' };
    const dr = { _jellyFrameId: 0, suffix: 0, barrier: 0, _lmPixiSuffixPaintSpecial: (): boolean => { dr.suffix++; return false; }, _lmPixiSuffixBarrier: (): void => { dr.barrier++; } };
    const LM = { _lmMoveT: 1e6, vnr: 0 };
    const img = { naturalWidth: 64, naturalHeight: 64, width: 64, height: 64 };
    const sb: Record<string, unknown> = {
        defaultmapsettings: ms, legendmod: LM, drawRender: dr, CanvasRenderingContext2D: Ctx2D, Math: Math, Number: Number, Object: Object, Date: Date,
        iconSpecialSkinEffectsChristmasHat: img, iconSpecialSkinEffectsVip: img,
        loadIconSpecialSkins: (): void => { throw new Error('unexpected asset load'); }
    };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(parts.join('\n') + '\n' + vars.join('\n') + '\nvar drawRender = window.drawRender;\nvar drawImageSpecialSkin = ' + drawFn + ';\n', sb, { filename: 'cell-model.js (accessory)' });
    const S = sb as unknown as AcSandbox;
    const HAT = 'iconSpecialSkinEffectsChristmasHat', MEDAL = 'iconSpecialSkinEffectsMetalOfHonor', CROWN = 'iconSpecialSkinEffectsCrown';
    const SWORD = 'iconSpecialSkinEffectsSword', GLASSES = 'iconSpecialSkinEffectsSunGlasses';
    const specs = S.LM_ACCESSORY_SPECS;
    const deg = (a: number): number => a * 180 / Math.PI;
    const mk = (id: number): AcCell => ({ id: id, x: 1000, y: 2000, size: 80, removed: false, targetX: 1000, targetY: 2000, targetSize: 80 });
    const ctx = new Ctx2D();
    /* one frame of fps at the cell's place: the frame step and the draw of its accessories */
    const frame = (fps: number, cell: AcCell, names: string[], style: object = ctx): number[] => {
        dr._jellyFrameId++;
        LM._lmMoveT += 1000 / fps;
        return names.map((n) => S.lmAccessoryAngle(cell, n, style));
    };
    check('#208 accessory table: the five first-phase accessories, a hat and the glasses tilt back, a hanging medal and the sword swing (levers)',
        Object.keys(specs).sort().join() === [CROWN, HAT, MEDAL, GLASSES, SWORD].sort().join() &&
        Math.abs(deg(specs[HAT].max) - 25) < 1e-9 && Math.abs(deg(specs[CROWN].max) - 8) < 1e-9 && Math.abs(deg(specs[SWORD].max) - 35) < 1e-9 &&
        Math.abs(deg(specs[MEDAL].max) - 40) < 1e-9 && Math.abs(deg(specs[GLASSES].max) - 2) < 1e-9, Object.keys(specs).join());
    /* off: no state, 0, the drawing and the suffix attempt of before */
    const c0 = mk(1);
    let offZero = true;
    for (let i = 0; i < 30; i++) { c0.x += 20 * (i & 3); if (frame(60, c0, [HAT, MEDAL]).some((a) => a !== 0)) offZero = false; }
    check('#208 off (setting off): angle 0 and no state made', offZero && c0._lmAcc === undefined, 'state ' + JSON.stringify(c0._lmAcc));
    /* on with Classic physics (owner 2026-12-13: always enabled): the hat swings as with Jelly or Liquid */
    ms.accessoryPhysics = true; ms.jellyPhisycs = false; ms.cellPhysicsMode = 'classic';
    const cc = mk(4);
    for (let i = 0; i < 5; i++) frame(60, cc, [HAT]);
    let classicSwing = false;
    for (let i = 0; i < 20; i++) { cc.x += 10; if (frame(60, cc, [HAT])[0] !== 0) classicSwing = true; }
    check('#208 on with Classic physics: speeding up swings the hat (no Jelly or Liquid needed)', classicSwing && !!cc._lmAcc, 'state ' + JSON.stringify(cc._lmAcc));
    ms.jellyPhisycs = true; ms.cellPhysicsMode = 'jelly';
    /* a picture that does not move (a badge): no state either */
    const cb = mk(2);
    for (let i = 0; i < 10; i++) { cb.x += 30; frame(60, cb, ['iconSpecialSkinEffectsVip']); }
    check('#208 a badge (Vip) never moves and makes no state', cb._lmAcc === undefined);
    /* stationary: exactly 0 */
    const cs = mk(3);
    let still = true;
    for (let i = 0; i < 200; i++) if (frame(60, cs, [HAT, MEDAL]).some((a) => a !== 0)) still = false;
    check('#208 a stationary cell: every accessory exactly 0 for 200 frames', still && !!cs._lmAcc && !cs._lmAcc.tilt);
    /* speed up to 600 units/s along +x, keep it, then brake */
    const run = (fps: number, name: string): { up: number; upPeak: number; settled: boolean; brake: number; brakePeak: number; end: number; bad: string } => {
        const c = mk(10 + fps);
        let up = 0, upPeak = 0, brake = 0, brakePeak = 0, settled = false, bad = '';
        const max = specs[name].max;
        for (let i = 0; i < 6; i++) frame(fps, c, [name]);
        for (let t = 0; t < 2; t += 1 / fps) {
            c.x += 600 / fps;
            const a = frame(fps, c, [name])[0];
            if (Math.abs(a) > max + 1e-12) bad = 'over the limit ' + a;
            if (Math.abs(a) > Math.abs(upPeak)) upPeak = a;
            if (t < 0.15 && a !== 0 && !up) up = Math.sign(a);
        }
        settled = c._lmAcc!.s0.a === 0 && c._lmAcc!.s1.a === 0;
        let end = 0;
        for (let t = 0; t < 2.5; t += 1 / fps) {
            const a = frame(fps, c, [name])[0];
            if (Math.abs(a) > max + 1e-12) bad = 'over the limit ' + a;
            if (Math.abs(a) > Math.abs(brakePeak)) brakePeak = a;
            if (t < 0.15 && a !== 0 && !brake) brake = Math.sign(a);
            end = a;
        }
        return { up: up, upPeak: upPeak, settled: settled, brake: brake, brakePeak: brakePeak, end: end, bad: bad };
    };
    const hat = run(60, HAT), medal = run(60, MEDAL), crown = run(60, CROWN), sword = run(60, SWORD), glasses = run(60, GLASSES);
    const show = (r: ReturnType<typeof run>): string => JSON.stringify({ up: r.up, upPeak: deg(r.upPeak).toFixed(2), settled: r.settled, brake: r.brake, brakePeak: deg(r.brakePeak).toFixed(2), end: r.end, bad: r.bad });
    check('#208 speeding up to +x: the hat tilts back (its top toward -x, angle < 0), braking swings it forward; settles to exactly 0 both times',
        hat.up === -1 && hat.brake === 1 && hat.settled && hat.end === 0 && !hat.bad && deg(Math.abs(hat.upPeak)) > 10, show(hat));
    check('#208 the hanging medal swings the other way (back under the cell: angle > 0), slower, within 40 degrees; settles to 0',
        medal.up === 1 && medal.brake === -1 && medal.settled && medal.end === 0 && !medal.bad && deg(Math.abs(medal.upPeak)) > 15, show(medal));
    check('#208 the crown: restrained (within 8 degrees), back on speeding up, settles to 0', crown.up === -1 && crown.settled && crown.end === 0 && !crown.bad && deg(Math.abs(crown.upPeak)) <= 8, show(crown));
    check('#208 the sword swings about its grip within 35 degrees and settles; the glasses within 2 degrees and settle',
        sword.up !== 0 && sword.settled && sword.end === 0 && !sword.bad && glasses.up === -1 && glasses.settled && glasses.end === 0 && !glasses.bad && deg(Math.abs(glasses.upPeak)) <= 2, show(sword) + ' ' + show(glasses));
    /* a steady pace glided as moveCell glides it (120 ms toward each packet's place) with packets 40 ms
     * apart give or take 10 ms and uneven frames: no visible swing (at most 1 degree, drawn upright in
     * at least 95 % of the frames) */
    let seed = 7;
    const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const steady: string[] = [];
    let steadyOk = true;
    for (const fps of [60, 144]) for (const name of [HAT, CROWN, SWORD, MEDAL]) {
        const c = mk(80 + fps), t0 = LM._lmMoveT;
        let t = 0, next = 0, sx = c.x, tx = c.x, from = 0, upright = 0, n = 0, worst = 0;
        for (let f = 0; f < fps * 6; f++) {
            t += (1 + (rnd() - 0.5) * 0.2) / fps;
            while (next <= t) {
                sx += (tx - sx) * Math.min(1, Math.max(0, (next - from) / 0.12));
                from = next;
                tx += 300 * 0.04;
                next += 0.04 + (rnd() - 0.5) * 0.02;
            }
            c.x = sx + (tx - sx) * Math.min(1, Math.max(0, (t - from) / 0.12));
            dr._jellyFrameId++;
            LM._lmMoveT = t0 + t * 1000;
            const a = S.lmAccessoryAngle(c, name, ctx);
            /* (after the start's swing has died out) */
            if (t < 2) continue;
            n++;
            if (a === 0) upright++;
            worst = Math.max(worst, Math.abs(deg(a)));
        }
        steady.push(name.replace('iconSpecialSkinEffects', '') + '@' + fps + ' ' + worst.toFixed(2) + ' deg, ' + (100 * upright / n).toFixed(1) + ' % upright');
        if (worst > 1 || upright < 0.95 * n) steadyOk = false;
    }
    check('#208 a steady pace with uneven packets and frames does not swing (' + steady.join('; ') + ')', steadyOk);
    /* the same swing at 30, 60 and 144 frames per second */
    const r30 = run(30, HAT), r144 = run(144, HAT);
    const pk = [r30.upPeak, hat.upPeak, r144.upPeak].map(deg);
    check('#208 frame rate: the hat\'s first swing within 2 degrees at 30, 60 and 144 frames per second (' + pk.map((v) => v.toFixed(2)).join(' / ') + ')',
        Math.max(...pk) - Math.min(...pk) < 2 && r30.settled && r144.settled && r30.end === 0 && r144.end === 0, show(r30) + ' ' + show(r144));
    /* a jump, a stall, a recycled id, a removed cell: at rest */
    const cj = mk(30);
    for (let i = 0; i < 6; i++) frame(60, cj, [HAT]);
    cj.x += 50000;
    const jump = frame(60, cj, [HAT])[0], jump2 = frame(60, cj, [HAT])[0];
    const cst = mk(31);
    for (let i = 0; i < 6; i++) frame(60, cst, [HAT]);
    for (let i = 0; i < 6; i++) { cst.x += 10; frame(60, cst, [HAT]); }
    LM._lmMoveT += 1000;
    cst.x += 3000;
    const stall = frame(60, cst, [HAT])[0];
    const cr = mk(32);
    for (let i = 0; i < 6; i++) frame(60, cr, [HAT]);
    for (let i = 0; i < 4; i++) { cr.x += 15; frame(60, cr, [HAT]); }
    const tiltedBefore = cr._lmAcc!.s0.a !== 0;
    cr.id = 33;
    const recycled = frame(60, cr, [HAT])[0];
    cr.removed = true;
    const removed = frame(60, cr, [HAT])[0];
    check('#208 a jump, a stall over 250 ms, a recycled id and a removed cell: drawn at rest, no swing from them',
        jump === 0 && jump2 === 0 && stall === 0 && tiltedBefore && recycled === 0 && removed === 0, [jump, jump2, stall, tiltedBefore, recycled, removed].join());
    /* #208 review: the team's map alignment (LM.vnr) mirrors every place, which is no motion: a stationary
     * cell near the axis (x 50 -> -50, under the jump limit) stays at rest; the real Cell.reset of the same
     * object under the same id (a new life) starts it at rest */
    const cv = mk(51);
    cv.x = 50;
    cv.y = 0;
    for (let i = 0; i < 8; i++) frame(60, cv, [HAT]);
    LM.vnr = 1;
    cv.x = -50;
    const rot = [frame(60, cv, [HAT])[0], frame(60, cv, [HAT])[0], frame(60, cv, [HAT])[0]];
    LM.vnr = 0;
    const resetSrc = cellMethods(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'cell-entity.js'), 'utf8'), ['reset'], '');
    if (!resetSrc) throw new Error('cell-entity.js: reset not found');
    const giveReset = vm.runInContext('(' + resetSrc + ')', sb) as (env: object) => (cell: AcCell) => AcCell & { reset(...a: unknown[]): AcCell };
    const ce = giveReset({ window: sb, defaultSettings: {}, defaultmapsettings: ms, application: {}, ogario: {} })(mk(52));
    for (let i = 0; i < 6; i++) frame(60, ce, [HAT]);
    for (let i = 0; i < 4; i++) { ce.x += 15; frame(60, ce, [HAT]); }
    const swung = ce._lmAcc!.s0.a !== 0, accObj = ce._lmAcc;
    ce.reset(52, ce.x, ce.y, 80, '#ffffff', false, false, true, false, false);
    const sameFrame = S.lmAccessoryAngle(ce, HAT, ctx);
    const afterReset = frame(60, ce, [HAT])[0];
    check('#208 a new map orientation (LM.vnr) swings nothing; Cell.reset under the same id starts the accessories at rest (same state object)',
        rot.every((v) => v === 0) && swung && sameFrame === 0 && afterReset === 0 && ce._lmAcc === accObj,
        JSON.stringify({ rot, swung, sameFrame, afterReset }));
    /* #208 review 7650843101 ACC-R02: a new orientation between two draws of the same frame (no frame between
     * them) is checked before the frame's state is reused: the second draw is at rest, a draw with the same
     * orientation reuses the frame's swing */
    const cq = mk(53);
    for (let i = 0; i < 6; i++) frame(60, cq, [HAT]);
    for (let i = 0; i < 4; i++) { cq.x += 15; frame(60, cq, [HAT]); }
    const cqSame = S.lmAccessoryAngle(cq, HAT, ctx);
    LM.vnr = 1;
    const cqRot = S.lmAccessoryAngle(cq, HAT, ctx);
    LM.vnr = 0;
    check('#208 review ACC-R02: a new map orientation within one frame draws the accessory at rest at once (the frame\'s state is reused only for the same life and orientation)',
        cqSame !== 0 && cqRot === 0, JSON.stringify({ cqSame, cqRot }));
    /* #208 review 7650843101 ACC-R01: in a Replay Studio playback (LMReplayStudio.core: epoch, P; the pause
     * flag) the springs run on the replay's time: a new speed (the cell's pace on screen jumps with it) swings
     * nothing, a short seek forward (a small jump of place, a new epoch) starts at rest, a pause holds the swing
     * exactly (also over a long wait) and the resume goes on from it; no playback driven: as without the Studio */
    const rpP = { driving: true, playing: true, speed: 1, dir: 1 };
    const rpCore = { epoch: 1, P: rpP };
    sb['LMReplayStudio'] = { isDriving: (): boolean => rpP.driving, core: rpCore };
    sb['_lmReplayPaused'] = false;
    const rpCell = mk(54);
    let rpPace = 10;
    const rpRun = (n: number): number[] => { const out: number[] = []; for (let i = 0; i < n; i++) { rpCell.x += rpPace * rpP.speed; out.push(frame(60, rpCell, [HAT])[0]!); } return out; };
    rpRun(40);
    rpP.speed = 4;
    const atFast = rpRun(30);
    rpP.speed = 0.25;
    const atSlow = rpRun(30);
    rpP.speed = 1;
    rpRun(20);
    rpCore.epoch++;
    rpCell.x += 40;
    const afterSeek = rpRun(30);
    rpPace = 0;
    rpRun(40);
    rpPace = 20;
    rpRun(6);
    const swingAt = rpCell._lmAcc!.s0.a;
    sb['_lmReplayPaused'] = true;
    rpP.playing = false;
    const paused = rpRun(20);
    LM._lmMoveT += 2000;
    paused.push(frame(60, rpCell, [HAT])[0]!);
    sb['_lmReplayPaused'] = false;
    rpP.playing = true;
    const resumed = rpRun(1)[0];
    const seekRest = (rpCore.epoch++, rpRun(1)[0]);
    const r01: Record<string, boolean> = {
        speedNoSwing: atFast.every((v) => v === 0) && atSlow.every((v) => v === 0),
        seekAtRest: afterSeek.every((v) => v === 0),
        swung: Math.abs(swingAt) >= 0.006,
        pauseHolds: paused.every((v) => v === swingAt),
        resumeFromHeld: resumed === swingAt,
        seekWhileSwinging: seekRest === 0
    };
    /* not driven (no replay, the Studio loaded): the same angles as without the Studio */
    const plain = (studio: unknown): number[] => {
        sb['LMReplayStudio'] = studio;
        const c = mk(55), out: number[] = [];
        for (let i = 0; i < 6; i++) frame(60, c, [HAT]);
        for (let i = 0; i < 30; i++) { c.x += i < 10 ? 15 : i < 20 ? 30 : 0; out.push(frame(60, c, [HAT])[0]!); }
        return out;
    };
    /* #208 review 7657320121 ACC-R07: reverse playback (each step back a rebuild: a new epoch) draws the rest pose;
     * a new direction or rate without a new epoch holds the swing for one frame and goes on settling (no kick); the same
     * time again changes nothing; a new epoch between two draws of one frame draws the second at rest; a pause
     * with no frame drawn starts at rest (a stall, documented); leaving the replay starts at rest */
    const r07: Record<string, number | boolean> = {};
    sb['_lmReplayPaused'] = false; rpP.playing = true; rpP.speed = 1; rpP.dir = 1;
    /* (a start from standing: the accessory swings) */
    const swingUp = (): void => { rpPace = 0; rpRun(30); rpPace = 20; rpRun(6); };
    swingUp();
    const backs: number[] = [];
    rpP.dir = -1;
    for (let i = 0; i < 12; i++) { rpCore.epoch++; rpCell.x -= 20; backs.push(frame(60, rpCell, [HAT])[0]!); }
    r07['reverseAtRest'] = backs.every((v) => v === 0);
    rpP.dir = 1; rpCore.epoch++;
    swingUp();
    const beforeTurn = rpCell._lmAcc!.s0.a;
    rpP.dir = -1;
    const atTurn = frame(60, rpCell, [HAT])[0]!;
    rpCell.x -= 20;
    const afterTurn = frame(60, rpCell, [HAT])[0]!;
    r07['directionHolds'] = beforeTurn !== 0 && atTurn === beforeTurn && Math.sign(afterTurn) === Math.sign(atTurn) && Math.abs(afterTurn) <= Math.abs(atTurn);
    rpP.dir = 1; swingUp();
    const beforeRate = rpCell._lmAcc!.s0.a;
    rpP.speed = 2;
    r07['rateHolds'] = beforeRate !== 0 && frame(60, rpCell, [HAT])[0] === beforeRate;
    rpP.speed = 1; swingUp();
    const held0 = rpCell._lmAcc!.s0.a;
    dr._jellyFrameId++;
    const sameTime = S.lmAccessoryAngle(rpCell, HAT, ctx);
    r07['repeatedTime'] = held0 !== 0 && sameTime === held0;
    swingUp();
    const inFrame = S.lmAccessoryAngle(rpCell, HAT, ctx);
    rpCore.epoch++;
    const inFrameNewEpoch = S.lmAccessoryAngle(rpCell, HAT, ctx);
    r07['epochWithinFrame'] = inFrame !== 0 && inFrameNewEpoch === 0;
    rpRun(10);
    sb['_lmReplayPaused'] = true; rpP.playing = false;
    rpRun(3);
    dr._jellyFrameId += 300; LM._lmMoveT += 5000;
    r07['pauseNoFramesRest'] = frame(60, rpCell, [HAT])[0] === 0;
    sb['_lmReplayPaused'] = false; rpP.playing = true;
    swingUp();
    r07['swingBeforeExit'] = rpCell._lmAcc!.s0.a !== 0;
    rpP.driving = false;
    r07['exitAtRest'] = frame(60, rpCell, [HAT])[0] === 0;
    check('#208 review ACC-R07: reverse playback (a rebuild per step back) draws the rest pose; a new direction or rate holds the swing one frame; the same time again changes nothing; a new epoch within a frame, a pause with no frame drawn and leaving the replay start at rest',
        Object.values(r07).every((v) => v === true), JSON.stringify(Object.assign({ backs: backs.slice(0, 4), beforeTurn, atTurn, afterTurn, beforeRate, held0, sameTime, inFrame, inFrameNewEpoch }, r07)));
    const noStudio = plain(undefined), notDriven = plain({ isDriving: (): boolean => false, core: rpCore });
    r01['notInReplaySame'] = noStudio.some((v) => v !== 0) && JSON.stringify(noStudio) === JSON.stringify(notDriven);
    delete sb['LMReplayStudio'];
    delete sb['_lmReplayPaused'];
    check('#208 review ACC-R01: Replay Studio speed changes swing nothing, a short seek forward starts at rest, a pause holds the swing exactly (also over a long wait) and resumes from it; outside a replay as before',
        Object.values(r01).every(Boolean), JSON.stringify(Object.assign({ swingAt, resumed, seekRest, fast: atFast.slice(0, 4), seek: afterSeek.slice(0, 4) }, r01)));
    /* a context that cannot turn a picture: upright, the slot kept (it swings again on a 2D canvas) */
    const cm = mk(40), mark = { drawImage: (): void => { } };
    for (let i = 0; i < 6; i++) frame(60, cm, [HAT]);
    let markZero = true;
    for (let i = 0; i < 4; i++) { cm.x += 15; if (frame(60, cm, [HAT], mark)[0] !== 0) markZero = false; }
    const slotKept = cm._lmAcc!.s0.n === HAT && cm._lmAcc!.s0.a !== 0 && cm._lmAcc!.tilt;
    const gate = S.lmAccessoryTilted(cm);
    check('#208 the PixiJS text pass context (no rotate): upright; the slot keeps swinging and the scene gate sees it turned', markZero && slotKept && gate, [markZero, slotKept, gate].join());
    /* at most two slots; one not drawn for a frame is let go; one state per cell object */
    const c2 = mk(50);
    for (let i = 0; i < 4; i++) frame(60, c2, [HAT, MEDAL]);
    const st = c2._lmAcc!, s0 = st.s0, s1 = st.s1;
    const third = frame(60, c2, [HAT, MEDAL, CROWN])[2];
    /* the next frame draws the crown alone: the two slots drawn in the frame before are kept for it,
     * the frame after lets them go and the crown takes one */
    const kept = frame(60, c2, [CROWN])[0] === 0 && st.s0.n === HAT && st.s1.n === MEDAL;
    frame(60, c2, [CROWN]);
    const freed = kept && st.s0.n === CROWN && st.s1.n === '';
    check('#208 bounded: two slots (a third accessory at rest), a slot not drawn for a frame is let go, the state and slots are the same objects every frame',
        third === 0 && freed && c2._lmAcc === st && st.s0 === s0 && st.s1 === s1, JSON.stringify(st));
    /* read only: the cell's own fields */
    const cro = mk(60), before = JSON.stringify({ id: cro.id, x: cro.x, y: cro.y, size: cro.size, tx: cro.targetX, ty: cro.targetY, ts: cro.targetSize });
    for (let i = 0; i < 20; i++) { cro.x += 12; frame(60, cro, [HAT]); cro.x -= 12; }
    check('#208 visual only: the cell\'s place, size and targets are what the caller left', JSON.stringify({ id: cro.id, x: cro.x, y: cro.y, size: cro.size, tx: cro.targetX, ty: cro.targetY, ts: cro.targetSize }) === before);
    /* the real drawImageSpecialSkin: off the drawing of before; on and turned the picture turned about its point */
    const drawAt = (cell: AcCell, style: object): void => S.drawImageSpecialSkin.call(cell, HAT, cell.x - 0.42 * 80, cell.y - 1.26 * 80, 0.9 * 80, 1.265 * 80, style);
    ms.accessoryPhysics = false;
    const co = mk(70);
    const off = new Ctx2D();
    dr.suffix = dr.barrier = 0;
    for (let i = 0; i < 6; i++) { dr._jellyFrameId++; LM._lmMoveT += 1000 / 60; co.x += 15; off.log.length = 0; drawAt(co, off); }
    const offLog = off.log.join('|'), offSuffix = dr.suffix;
    check('#208 off: drawImageSpecialSkin tries the PixiJS suffix and draws the one upright picture of before',
        offLog === 'drawImage ' + [co.x - 33.6, co.y - 100.8, 72, 101.2].map((v) => v.toFixed(3)).join(' ') && offSuffix === 6 && co._lmAcc === undefined, offLog + ' suffix ' + offSuffix);
    ms.accessoryPhysics = true;
    const cn = mk(71), on = new Ctx2D();
    for (let i = 0; i < 6; i++) { dr._jellyFrameId++; LM._lmMoveT += 1000 / 60; on.log.length = 0; drawAt(cn, on); }
    dr.suffix = dr.barrier = 0;
    for (let i = 0; i < 3; i++) { dr._jellyFrameId++; LM._lmMoveT += 1000 / 60; cn.x += 15; on.log.length = 0; drawAt(cn, on); }
    const a = cn._lmAcc!.s0.a, px = cn.x - 33.6 + 0.38 * 72, py = cn.y - 100.8 + 0.42 * 101.2;
    const want = ['save', 'translate ' + px.toFixed(3) + ' ' + py.toFixed(3), 'rotate ' + a.toFixed(5),
        'drawImage ' + [cn.x - 33.6 - px, cn.y - 100.8 - py, 72, 101.2].map((v) => v.toFixed(3)).join(' '), 'restore'].join('|');
    check('#208 on and turned: drawImageSpecialSkin skips the axis-aligned suffix (a barrier instead) and turns the picture about the hat\'s brim',
        a < 0 && on.log.join('|') === want && dr.suffix === 0 && dr.barrier === 3, on.log.join('|') + ' / want ' + want + ' suffix ' + dr.suffix + ' barrier ' + dr.barrier);
    /* a preview: the picture's name and size, nothing turned, the state untouched */
    const stateBefore = JSON.stringify(cn._lmAcc);
    let previewed = '';
    S.drawImageSpecialSkin.call(cn, HAT, 0, 0, 72, 101.2, on, (n: unknown, _i: unknown, w: unknown, h: unknown) => { previewed = n + ' ' + w + ' ' + h; });
    check('#208 a preview names the picture and changes no motion state', previewed === HAT + ' 72 101.2' && JSON.stringify(cn._lmAcc) === stateBefore, previewed);
    /* the motion reads no camera, zoom, cursor or screen value */
    const motionSrc = parts.join('\n');
    check('#208 the motion reads no camera, zoom, cursor or screen value (world place and frame time only)', !/camX|camY|\.scale\b|cursor|mouse|canvasWidth|viewX/.test(motionSrc));
}

/* #222 Legend 3D (the 3D Graphics setting): on the real renderer methods in Node (render-pixi-glsl.js,
 * render-pixi-cell-pack.js, render-pixi-label-atlas.js, render-pixi-text.js, render-pixi-cells.js).
 * The classic programs are byte for byte those of before (the OFF path); the sphere variants are
 * composed from them; a ball rolls by distance / radius about the ground axis across its move, back
 * on a reversal, not at all standing, on a radius change alone, across a jump, a frame gap, a
 * coordinate flip or with the camera and zoom; a recycled object starts upright; the quaternion stays
 * normalised. The mode is asked apart from what is drawn: no backend, linking, a failed link and an
 * ordered frame stay classic without touching the setting; the nick is printed on the ball only
 * where it fits. */
function legend3dChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    interface L3Roll { id: number; f: number; b: number; qx: number; qy: number; qz: number; qw: number; s: boolean; jr: number; jf: number; np: boolean; wk?: number;
        ax: number; ay: number; az: number; aw: number; px: number; py: number; pz: number }
    interface L3Cell { id: number; x: number; y: number; size: number; isVirus?: boolean; isEjected?: boolean; _eatPulseTime?: number; _lm3d?: L3Roll }
    interface L3Shader { id?: string; glProgram?: { vertex: string; fragment: string }; resources: Record<string, unknown> }
    interface L3Buf { data: Float32Array; ups: number[]; update(n: number): void }
    interface L3S { cell: L3Shader; cellOn: boolean; links: unknown[] | null; fail: boolean; gen: number }
    interface L3Run { shader: L3Shader }
    interface L3P {
        state: string; lost: boolean; gl: object | null; jelly: boolean; text: boolean; cellMax: number;
        cells: { shader: L3Shader }; cellU: object; cellOri: L3Buf; lm3d?: L3S | null; lm3dBad?: number | undefined;
        renderer: { shader: { _getProgramData(p: object): void } };
        ordSegs?: { body: L3Run }[]; ordJSegs?: { fill: L3Run }[];
    }
    interface L3State { want: boolean; on: boolean; why: string; frames: number; classic: number; ordered: number; attempts: number; food: boolean }
    interface L3R {
        _jellyFrameId: number; _glSkinFrame: number; _lmGlGen: number; _lmPixi: L3P | null; camX: number; camY: number; scale: number;
        _lmGlslCell(s?: boolean): { vs: string; fs: string };
        _lmGlslJelly(s?: boolean): { fillVs: string; fillFs: string; strokeVs: string; strokeFs: string };
        _lmGlslTextAtlas(b: number, s?: boolean): { vs: string; fs: string };
        _lm3dRemovedTurn(c: L3Cell): L3Roll | null;
        _lm3dRoll(c: L3Cell): L3Roll; _lm3dPrep(P: L3P, jelly: boolean): boolean; _lm3dFrame(P: L3P, jelly: boolean, ord: boolean, n: number): void;
        _lm3dPut(P: L3P): void; _lm3dCells(max: number): Float32Array;
        _lm3dPut4(o: Float32Array, k: number, c: L3Cell, lit: boolean, still: boolean): void;
        _lm3dJellyPut(o: Float32Array, v0: number, fill: number, v1: number, c: L3Cell, lit: boolean, still: boolean, d: Float32Array, stride: number, tr: number, contour?: Float64Array | null): void;
        _lm3dJellyVirusContour(c: L3Cell, points: Float64Array): Float64Array | null;
        _lm3dInherit(piece: L3Cell, parent: L3Cell): void; _lm3dFoodProg(P: object): object | null;
        _lmGlslFood(s?: boolean): { vs: string; fs: string };
        _lmGlslSoftDisc(): { vs: string; fs: string };
        _lmGlslGhostBlur(): { maskVs: string; maskFs: string; hVs: string; hFs: string; fVs: string; fFs: string };
        _lm3dNick(e: object, c: L3Cell, offY: number, h: number, z: number): boolean; lm3dState(): L3State;
        _lmGlsl3dVirus(): string; _lm3dShow(st: L3Roll): void; _lmPixiAbortCellScene(P: object): void;
        _lmPxOrdOn?: boolean; _lm3dFoodF?: number; _lm3dOnF?: number; _lm3dCO?: Float32Array; _lm3dNickN?: number; _lm3dNickData?: Float32Array; _lmTextAtlas?: object;
    }
    const LM = { _lmMoveT: 1000, _lmCoordRev: 0, play: false, playerCellsMulti: [] as unknown[], isLegendWorld: false, _connectSeq: 1 };
    const ms: Record<string, unknown> = { graphics3d: false, cellContours: false, cellPhysicsMode: 'classic', jellyPhisycs: false, gifSkins: true };
    let linkState = 0, starts = 0, adopted = 0;
    const dr = {
        _jellyFrameId: 1, _glSkinFrame: 1, _lmGlGen: 1, _lmPixi: null, camX: 0, camY: 0, scale: 1,
        _lmPixiActive: (): boolean => true, _lmRawGlLost: (): boolean => false, _lmRawGlLinkFree: (_gl: object, _job: { prog: unknown }): void => { },
        _lmRawGlLinkStart: (): object => { starts++; return { prog: { n: starts }, vs: {}, fs: {}, par: true }; },
        _lmRawGlLinkPoll: (): number => linkState,
        _lmRawGlAdoptProgram: (_gl: object, _prog: object, make: () => void): boolean => { make(); adopted++; return true; },
        getLegendWorldAttachedRenderPoint: (x: number, y: number): { x: number; y: number } => ({ x: x, y: y }), _elMapPointA: {},
        /* (the ordered runs' cell arena: render-pixi-init.js, not loaded here) */
        _lmPxArena: (): object => arena
    };
    const arena = { ext: undefined as unknown, geom: { added: [] as string[], addAttribute(n: string): void { this.added.push(n); } } };
    /* the PixiJS stand-ins: shader constructions counted (shaderPlan: the n-th construction throws) and destroys counted */
    let shadersMade = 0, progsMade = 0, groupsMade = 0;
    /* (L3D-R06: every program, shader and uniform group made is listed; progPlan / groupPlan: the n-th of those throws) */
    const shaderPlan: number[] = [], progPlan: number[] = [], groupPlan: number[] = [], destroyed: unknown[] = [];
    const progsAll: unknown[] = [], shadersAll: unknown[] = [], groupsAll: { buffer: object }[] = [];
    class Prog {
        vertex: string; fragment: string; destroyed = false;
        constructor(o: { vertex: string; fragment: string }) {
            progsMade++;
            if (progPlan.indexOf(progsMade) >= 0) throw new Error('no program');
            this.vertex = o.vertex; this.fragment = o.fragment; progsAll.push(this);
        }
        destroy(): void { this.destroyed = true; destroyed.push(this); }
    }
    class Shader {
        glProgram: Prog; resources: Record<string, unknown>; destroyed = false;
        constructor(o: { glProgram: Prog; resources: Record<string, unknown> }) {
            shadersMade++;
            if (shaderPlan.indexOf(shadersMade) >= 0) throw new Error('no shader');
            this.glProgram = o.glProgram; this.resources = o.resources; shadersAll.push(this);
        }
        destroy(): void { this.destroyed = true; destroyed.push(this); }
    }
    /* (as PixiJS: no destroy; a buffer stands for the one its UBO system may make) */
    class UniformGroup {
        uniforms: Record<string, unknown>; buffer: { destroy(): void };
        constructor(u: Record<string, { value: unknown }>) {
            groupsMade++;
            if (groupPlan.indexOf(groupsMade) >= 0) throw new Error('no group');
            this.uniforms = {}; for (const k in u) this.uniforms[k] = u[k]!.value;
            this.buffer = { destroy(): void { destroyed.push(this); } };
            groupsAll.push(this);
        }
        update(): void { }
    }
    const sb: Record<string, unknown> = {
        legendmod: LM, drawRender: dr, defaultmapsettings: ms, defaultSettings: { textAlpha: 1 }, _lmDlVirus: null, LM_DL_VIRUS_A: 0.55,
        lmSessionType: (): string => 'spectate', console: { warn: (): void => { } }, _EAT_PULSE_DURATION: 150, _EAT_PULSE_MAGNITUDE: 0.08,
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2)),
        PIXI: { Shader: Shader, GlProgram: Prog, UniformGroup: UniformGroup }
    };
    sb['window'] = sb;
    vm.createContext(sb);
    const srcs: Record<string, string> = {};
    for (const f of ['render-pixi-glsl.js', 'render-pixi-cell-pack.js', 'render-pixi-label-atlas.js', 'render-pixi-text.js', 'render-pixi-cells.js', 'render-pixi-land-pack.js']) {
        srcs[f] = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', f), 'utf8');
        vm.runInContext(srcs[f]!, sb, { filename: f });
    }
    const R = dr as unknown as L3R;
    /* the GLSL: classic unchanged (sha1 of the sources of master 1607f9a916; the classic body since e5d83d818,
     * the reviewed #275 Simple fill ring, #276 TEST-A2-01), the variants composed from it */
    const sha = (s: string): string => crypto.createHash('sha1').update(s).digest('hex');
    const C0 = R._lmGlslCell(), C3 = R._lmGlslCell(true), J0 = R._lmGlslJelly(), J3 = R._lmGlslJelly(true), T0 = R._lmGlslTextAtlas(8), T3 = R._lmGlslTextAtlas(8, true);
    const F0 = R._lmGlslFood(), F3 = R._lmGlslFood(true);
    const G = R._lmGlslGhostBlur();
    const SD = R._lmGlslSoftDisc();
    check('#252 removed-body material: separate explicit marker and the ordinary disc edge/alpha, no texture or particle fade',
        SD.fs.includes('v_blur == 0.0 && v_grad.z == -5.0 && v_gradA.y == -1.0') &&
        SD.fs.includes('clamp(radiusPx * (1.0 - length(unit)) + 0.4, 0.0, 1.0)') &&
        SD.fs.includes('if (cov <= 0.001) discard;') && SD.fs.includes('v_color.a * cov);'));
    check('#252 particle material: explicit reserved marker, original radial alpha stops and shared spherical light; other soft-disc paths unchanged',
        SD.fs.includes('v_blur == 0.0 && v_grad.z == -4.0 && v_gradA.y == -1.0') &&
        SD.fs.includes('v_color.a * clamp((1.0 - length(unit)) / 0.4, 0.0, 1.0)') &&
        SD.fs.includes('smoothstep(2.5, 5.0, v_r * u_px)') && SD.fs.includes('lm3dShade(v_color.rgb, lm3dNormal(unit))') &&
        SD.fs.includes('if (so && v_grad.z < -2.5)') && SD.fs.includes('bool rad = !so && v_grad.z < -1.5;'));
    check('#252 spawn flash material: explicit marker preserves radial gradient alpha and coverage, lights only RGB',
        SD.fs.includes('v_blur == 0.0 && v_grad.z == -6.0 && v_gradA.y == -1.0') &&
        SD.fs.includes('float a = v_color.a * fade * cov;') && SD.fs.includes('fragColor = vec4(lit * fade, a);'));
    check('#252 ghost material: same analytic sphere and alpha coverage as the food variant, independent union opacity and unchanged Gaussian halo',
        G.maskVs === F3.vs && G.maskFs.replace('out vec4 fragColor;\n uniform float u_lmGhostLit;', 'out vec4 fragColor;').replace('if (u_lmGhostLit > 0.5 && lm3dRadiusPx > 2.5)', 'if (lm3dRadiusPx > 2.5)') === F3.fs &&
        G.hFs.includes('lmBlur(u_mask, v_uv') && G.fFs.includes('material.rgb / m') && G.fFs.includes('float fa = m * u_body.a, sa = b * u_shadow.a;') &&
        G.fFs.includes('float a = fa + sa * (1.0 - fa);') && G.fFs.includes('u_shadow.rgb * sa * (1.0 - fa)'));
    check('#275 classic body GLSL: the Simple fill ring is a disc of the share packed below the virus sentinel (-2, a Dying Light virus below -3 - its layer), in the stroke colour at 0.45 of the body coverage, composed once; the 3D variant keeps it',
        /float lmFillE =\s*-v_skinLayer -\s*2\.0;\s*float lmFillR =\s*\(lmFillE < 0\.75 \? lmFillE : fract\(lmFillE\)\) \/\s*0\.49 \*\s*v_radius;/.test(C0.fs) &&
        /float lmFillA =\s*0\.45 \*[\s\S]*?bodyCoverage;\s*premultiplied =\s*strokeRgb \*\s*lmFillA \+/.test(C0.fs) &&
        C0.fs.split('float lmFillR =').length === 2 && C3.fs.split('float lmFillR =').length === 2);
    check('#222 3D GLSL: the classic body, jelly, label and food programs are byte for byte those of before (OFF draws the same programs)',
        sha(C0.vs + '\n' + C0.fs) === '8f07ec43e100631a42cf1f053f1878ceb9129ed4' &&
        sha(J0.fillVs + '\n' + J0.fillFs + '\n' + J0.strokeVs + '\n' + J0.strokeFs) === '3ecb847c0bc94bd097a7d10133f769c19eadb370' &&
        sha(T0.vs + '\n' + T0.fs) === '2029a6c11917c2ba26b8e3c1efcf5f70dbfc2563' && sha(F0.vs + '\n' + F0.fs) === '40f2a9bfc5ce50200d090829f071772949fdb53c');
    const cnt = (src: string, s: string): number => src.split(s).length - 1;
    check('#222 3D GLSL: each variant names the orientation once, defines the sphere functions once and lights the composed colour (body skin and contour skin, fill, nick); no classic source names them; the bands keep theirs',
        cnt(C3.vs, 'in vec4 a_orient;') === 1 && cnt(C3.fs, 'vec3 lm3dShade(') === 1 && cnt(C3.fs, 'lm3dShade(') === 5 && cnt(C3.fs, 'vec3 lm3dToMaterial(') === 1 &&
        cnt(J3.fillVs, 'in vec4 a_orient;') === 1 && cnt(J3.fillFs, 'lm3dShade(') === 3 && cnt(T3.vs, 'in vec4 a_orient;') === 1 && cnt(T3.fs, 'lm3dShade(') === 2 &&
        cnt(F3.fs, 'lm3dShade(') === 2 && F0.vs === F3.vs &&
        [C0.vs, C0.fs, J0.fillVs, J0.fillFs, T0.vs, T0.fs, F0.fs].every((s) => s.indexOf('lm3d') < 0 && s.indexOf('a_orient') < 0) &&
        J3.strokeVs === J0.strokeVs && J3.strokeFs === J0.strokeFs);
    /* stage 5 / #252: the virus (w 2) a spiked ball (body and picture on the spikes' normals, projected fill
     * coverage, stroke a third, no roll); the jelly fill's normal divided by its outline distance (v_shape, |w|); a
     * pellet eased from flat (2.5 device pixels) to lit (5) */
    check('#252 stage 5 GLSL: viruses (w 2) clip and light the volumetric fill (spike size and count, pixel radius), keep their stroke a third; Jelly follows its membrane; food eases into light at 2.5..5 px',
        C3.fs.includes('float lm3dH = u_virusSpikesEnabled > 0.5 ? max(u_virusSpikesSize, 0.0) / lm3dR : 0.0;') &&
        C3.fs.includes('float lm3dCount = floor(max(v_radius - 2.0, 0.0) * max(u_virusSpikesRatio, 0.001));') &&
        /if \(lm3dDetail > 0\.001\) \{\s*lm3dV = lm3dVirusSurface\(v_localWorld \/ lm3dR, lm3dH, lm3dCount,\s*lm3dPx, lm3dReach, bodyCoverage > 0\.0 && u_glowPass < 0\.5, lm3dEdge\);\s*bodyCoverage \*= lm3dV\.w;/.test(C3.fs) &&
        /if \(v_orient\.w > 1\.5\) \{\s*premultiplied = lm3dShade\(premultiplied \/ max\(outAlpha, 0\.00001\), lm3dV\.xyz\) \* outAlpha;\s*strokeRgb = mix\(strokeRgb, lm3dShade\(strokeRgb, lm3dN\), 0\.35\);/.test(C3.fs) &&
        /v_shape = abs\(a_orient\.w\);/.test(J3.fillVs) && /lm3dNormal\(\(v_uv \* 2\.0 - 1\.0\) \* max\(v_shape - 1\.0, 0\.0\)\)/.test(J3.fillFs) &&
        /float lm3dRadiusPx = abs\(v_rpx\);/.test(F3.fs) && /if \(lm3dRadiusPx > 2\.5\)/.test(F3.fs) &&
        /smoothstep\(2\.5, 5\.0, lm3dRadiusPx\)/.test(F3.fs) && /lm3dRgb = mix\(v_color\.rgb, lm3dShade\(v_color\.rgb, lm3dNormal\(v_unitPosition\)\), detail\)/.test(F3.fs));
    /* #252 (Agent 7): the jelly fan's centre-to-edge fraction, its texture and lighting normals apart; the bands unchanged */
    check('#252 jelly fan: 3D-only centre-to-edge interpolation, texture and lighting normals remain separate; classic geometry and bands unchanged',
        J3.fillVs.includes('v_membraneRho = a_orient.w < -0.5 ? clamp(-a_orient.w - 1.0, 0.0, 1.0) :') && J3.fillFs.includes('clamp(lm3dRho / lm3dLocalLen, 0.65, 1.5)') && !J3.fillFs.includes('dFdx(v_membraneRho)') &&
        J3.fillFs.includes('lm3dToMaterial(lm3dVir ? vec3(0.0) : v_orient.xyz, lm3dN)') && J3.fillFs.includes('lm3dLightN = normalize') &&
        !J0.fillVs.includes('v_membraneRho') && !J0.fillFs.includes('v_membraneRho') && J3.strokeVs === J0.strokeVs && J3.strokeFs === J0.strokeFs);
    /* #252 (Agent 2, Agent 5): the volumetric virus in both sphere variants only (bounded: 10 rings, detail from
     * 22 to 40 device pixels, at most 28 cones round the equator); the shared light (exponent 32, 0.12, curved
     * ambient, a partly material-coloured highlight) in every 3D program; no classic source names either */
    const vS = R._lmGlsl3dVirus();
    check('#252 3D-02 GLSL: the spiked virus surface is defined once in the body and jelly fill variants (a jelly virus by its negative w), bounded (10 rings, 22..40 px detail, 28 cones), projected fill coverage and independent hazard stroke/alpha; the shared light is the restrained material-aware one',
        cnt(C3.fs, 'vec4 lm3dVirusSurface(') === 1 && cnt(J3.fillFs, 'vec4 lm3dVirusSurface(') === 1 && cnt(T3.fs, 'lm3dVirus') === 0 && cnt(F3.fs, 'lm3dVirus') === 0 &&
        /for \(int i = 0; i < 10; \+\+i\)/.test(vS) && vS.includes('smoothstep(22.0, 40.0, px)') && vS.includes('min(28.0,') && !/gl_FragDepth|discard/.test(vS) &&
        J3.fillFs.includes('bool lm3dVir = v_orient.w < -0.5;') && /if \(lm3dVir\) \{[\s\S]*?lm3dVirusSurface\(/.test(J3.fillFs) &&
        C3.fs.includes('float lm3dPxW = 1.0 / max(fwidth(v_localWorld.x), 0.000001);') &&
        [C0.fs, J0.fillFs].every((s) => s.indexOf('lm3dVirus') < 0) &&
        [C3.fs, J3.fillFs, T3.fs, F3.fs].every((s) => s.includes('pow(max(dot(n, H), 0.0), 32.0) * 0.12') && s.includes('float ambient = 0.30 + 0.16 * facing * facing;') &&
            s.includes('spec * (0.25 + 0.75 * lin)') && s.includes('const vec3 L = vec3(-0.3815, -0.5220, -0.7629);')));
    check('#252: projected virus fill coverage is antialiased, combined as a union (not additive), bounded by the existing draw shape, with separate hazard stroke and transparent-depth handling',
        vS.includes('float lm3dVirusConeRim(') && vS.includes('float aa = 0.5 / max(px, 1.0);') &&
        vS.includes('edge = max(edge, lm3dVirusConeRim(ray, axis, root, width) - radial);') && vS.includes('mix(1.0, coverage, detail)') &&
        vS.includes('return vec4(baseNormal, 1.0);') && vS.includes('smoothstep(-aa, aa, edge)') &&
        vS.includes('edge = min(edge, 1.0 - radial);') && vS.includes('if (radial > 1.0 + reach)') &&
        C3.fs.indexOf('bodyCoverage *= lm3dV.w;') < C3.fs.indexOf('float bodyAlpha =') &&
        C3.fs.indexOf('bodyCoverage *= lm3dV.w;') < C3.fs.indexOf('bool glowOnly =') &&
        C3.fs.includes('float strokeAlpha =') && C3.fs.includes('strokeCoverage;') &&
        !J3.fillFs.includes('outA *= lm3dV.w;') &&
        J3.fillFs.indexOf('rgb = lm3dShade(rgb, lm3dV.xyz);') < J3.fillFs.lastIndexOf('discard;') &&
        J3.fillVs.includes('clamp(-a_orient.w - 1.0, 0.0, 1.0)') &&
        J3.strokeFs === J0.strokeFs && !C0.fs.includes('lm3dVirusConeRim') && !J0.fillFs.includes('lm3dVirusConeRim'));
    check('#252 regular virus: fill, stroke and shifted glow share projected exterior; low-detail Classic stroke/glow blend, shade-free shifted evaluation, independent opacity and no Jelly band change',
        C3.fs.includes('strokeCoverage = mix(strokeCoverage, projectedStroke, lm3dDetail);') &&
        C3.fs.includes('halfStroke + aa, abs(lm3dEdge) * lm3dR);') &&
        C3.fs.includes('float glowEdge = lm3dEdge;') &&
        /lm3dVirusSurface\(glowLocal \/ lm3dR, lm3dH, lm3dCount,\s*lm3dPx, lm3dReach, false, glowEdge\);/.test(C3.fs) &&
        C3.fs.includes('abs(glowEdge) * lm3dR);') &&
        C3.fs.includes('glowCoverage = mix(classicGlow, projectedGlow, lm3dDetail) * (1.0 - strokeCoverage);') &&
        C3.fs.indexOf('strokeCoverage = mix(strokeCoverage, projectedStroke, lm3dDetail);') < C3.fs.indexOf('bool glowOnly =') &&
        vS.includes('if (shade && !behind) lm3dVirusCone(') && J3.strokeFs === J0.strokeFs);
    /* #252 (Agent 5, ported onto the shared _lmPixiShadowDisc of #233 e0e8ade99): execute the real ordered
     * shadow writer without a GPU. The same packed stream and overlap bounds in both modes; only filled
     * 3D footprints change, and the GPU shadow pass reads the same disc */
    {
        const shadowAdd = (dr as unknown as { _lmPixiOrdAdd(c: object): void })._lmPixiOrdAdd;
        const disc = (dr as unknown as { _lmPixiShadowDisc: unknown })._lmPixiShadowDisc, sWrite = (dr as unknown as { _lmPixiShadowWrite: unknown })._lmPixiShadowWrite;
        const oldDs = sb['defaultSettings'];
        const oldCells = ms['transparentCells'], oldViruses = ms['transparentViruses'];
        sb['defaultSettings'] = { virusStrokeSize: 8, cellsAlpha: 0.6, virusAlpha: 0.5 };
        ms['transparentCells'] = ms['transparentViruses'] = true;
        const shadow = (on: number, vir = false, ring = false, visible = true, food = false) => {
            const d = new Float32Array(10); d.set([100, 200, 80]); d[7] = vir ? -2 : -1;
            const o = { jelly: false, ring, sh: visible, shOx: 4, shOy: -2, px: 2, shBlur: 12,
                shC: [0.2, 0.3, 0.4, 0.5], shD: new Float32Array(13), shN: 0, to: 0,
                tb: new Float64Array(4), bb: new Float64Array(4), tn: 0, bn: 0, tu: [], bu: [] };
            const hits: number[][] = [];
            let pictures = 0;
            const receiver = { _lmPixi: { cellData: d }, _lmPxO: o, _lmCellU: { virusExtraRadius: 10, contour: [0, 0] },
                _lm3dOnF: on, _glSkinFrame: 3, _lmPixiShadowDisc: disc, _lmPixiShadowWrite: sWrite,
                _lmPxBoxHit: (_b: object, _n: number, _u: object, ...rect: number[]) => { hits.push(rect); return false; },
                _lmPxBoxPut: (b: object) => b, _lmPixiVirusGlowShift: () => { },
                _lmPixiVirusShadowPic: () => { pictures++; return null; },
                _lmPixiOrdFlush: () => { throw new Error('unexpected flush'); } };
            shadowAdd.call(receiver, { _lmGpuI: 0, isVirus: vir, isFood: food });
            return { o, hits, pictures };
        };
        try {
            const classic = shadow(0), lit = shadow(3), stale = shadow(2), ring = shadow(3, false, true);
            const virus0 = shadow(0, true), virus3 = shadow(3, true), hidden = shadow(3, false, false, false);
            const food = shadow(3, false, false, true, true);
            const near = (x: number, y: number) => Math.abs(x - y) < 0.0001;
            const d = lit.o.shD, bounds = lit.hits[1]!;
            const extent = 80 * 0.87 + 1.5 * 12 / 2 + 2 / 2;
            check('#252 ordered 3D contact shadow: shared light, current frame only, same theme alpha/blur, displaced overlap bounds, no extra instance; a 3D virus casts the footprint, not the flat picture',
                classic.o.shN === 1 && lit.o.shN === 1 && near(d[0]!, 102 + 80 * 0.209825) && near(d[1]!, 199 + 80 * 0.2871) &&
                near(d[2]!, 80 * 0.87) && near(d[6]!, 0.3) && d[7] === -13 &&
                near(bounds[0]!, 102 + 80 * 0.209825 - extent) && near(bounds[3]!, 199 + 80 * 0.2871 + extent) &&
                classic.o.shD.join() === stale.o.shD.join() && near(classic.o.shD[0]!, 102) && near(classic.o.shD[2]!, 80) &&
                near(ring.o.shD[2]!, 90) && near(ring.o.shD[8]!, 70) && hidden.o.shN === 0 && food.o.shN === 0 &&
                virus0.pictures === 1 && virus3.pictures === 0 && virus3.o.shN === 1 && near(virus3.o.shD[6]!, 0.15),
                JSON.stringify({ classic: Array.from(classic.o.shD), lit: Array.from(d), bounds, virus: Array.from(virus3.o.shD) }));
        } finally {
            sb['defaultSettings'] = oldDs;
            if (oldCells === undefined) delete ms['transparentCells']; else ms['transparentCells'] = oldCells;
            if (oldViruses === undefined) delete ms['transparentViruses']; else ms['transparentViruses'] = oldViruses;
        }
        const cellsSrc = srcs['render-pixi-cells.js']!;
        check('#252 GPU shadow pass: a 3D frame draws virus footprints by the shared disc (no flat pictures; the glow pass draws the glow), the picture cache is still swept',
            /pics = O\.sh && !jelly && !g3;/.test(cellsSrc) && /if \(O\.sh && !jelly\)\s*this\._lmPixiVirusShadowSweep\(P, false\);/.test(cellsSrc));
    }
    /* the roll */
    const frame = (dtMs?: number): void => { dr._jellyFrameId++; LM._lmMoveT += dtMs === undefined ? 1000 / 60 : dtMs; };
    const mk = (id: number, size: number): L3Cell => ({ id: id, x: 0, y: 0, size: size });
    /* (#252: a life starts at its own seeded turn; the label and orientation checks below start from upright) */
    const upright = (c: L3Cell): void => { const s = c._lm3d!; s.ax = s.ay = s.az = 0; s.aw = 1; R._lm3dShow(s); };
    const ang = (c: L3Cell): number => 2 * Math.acos(Math.min(1, Math.abs(c._lm3d!.qw)));
    const q = (c: L3Cell): string => [c._lm3d!.qx, c._lm3d!.qy, c._lm3d!.qz, c._lm3d!.qw].join();
    const move = (c: L3Cell, n: number, dx: number, dy: number): void => { for (let i = 0; i < n; i++) { frame(); c.x += dx; c.y += dy; R._lm3dRoll(c); } };
    /* (the material point turned into the view: v + 2 q x (q x v + w v)) */
    const turn = (c: L3Cell, v: number[]): number[] => {
        const s = c._lm3d!, x = s.qx, y = s.qy, z = s.qz, w = s.qw;
        const t = [y * v[2]! - z * v[1]! + w * v[0]!, z * v[0]! - x * v[2]! + w * v[1]!, x * v[1]! - y * v[0]! + w * v[2]!];
        return [v[0]! + 2 * (y * t[2]! - z * t[1]!), v[1]! + 2 * (z * t[0]! - x * t[2]!), v[2]! + 2 * (x * t[1]! - y * t[0]!)];
    };
    {
        const c = mk(190001, 100) as L3Cell & { removed: boolean };
        const flags = R as unknown as Record<string, unknown>;
        const beforeDraw = flags['_lm3dDrawnF'], beforeShown = flags['_lm3dShownF'];
        frame(); R._lm3dRoll(c);
        move(c, 1, 10, 0);
        const shown = [c._lm3d!.px, c._lm3d!.py, c._lm3d!.pz].join();
        c.removed = true;
        flags['_lm3dDrawnF'] = dr._jellyFrameId;
        flags['_lm3dShownF'] = dr._jellyFrameId - 1;
        const unshown = R._lm3dRemovedTurn(c) === null;
        flags['_lm3dShownF'] = dr._jellyFrameId;
        const admitted = R._lm3dRemovedTurn(c) === c._lm3d;
        (c._lm3d as L3Roll & { fadeGen?: number }).fadeGen = dr._lmGlGen;
        frame(); c.x += 70; c.size = 50;
        const frozen = R._lm3dRemovedTurn(c);
        const unchanged = !!frozen && [frozen.px, frozen.py, frozen.pz].join() === shown;
        const g = dr._lmGlGen; dr._lmGlGen++;
        const contextRejected = R._lm3dRemovedTurn(c) === null; dr._lmGlGen = g;
        c.id++;
        const lifeRejected = R._lm3dRemovedTurn(c) === null;
        flags['_lm3dDrawnF'] = beforeDraw; flags['_lm3dShownF'] = beforeShown;
        check('#252 removed skin turn: only the last presented life, frozen through shrink; rejected after context or id change',
            unshown && admitted && unchanged && contextRejected && lifeRejected);
    }
    // A real live fan writes the same material quaternion as a circular body.
    // The removed painter must retain that turn, not reuse its obsolete polygon.
    {
        const flags = R as unknown as Record<string, unknown>, beforeDraw = flags['_lm3dDrawnF'], beforeShown = flags['_lm3dShownF'];
        const cases = ['jelly', 'liquid'].map((mode, i) => {
            ms['jellyPhisycs'] = mode === 'jelly'; ms['cellPhysicsMode'] = mode === 'liquid' ? 'liquid' : 'classic';
            const c = mk(190020 + i, 100) as L3Cell & { removed: boolean };
            const d = new Float32Array(5 * 11), o = new Float32Array(5 * 4);
            [[.5,.5],[.9,.5],[.5,.95],[.1,.5],[.5,.15]].forEach((v,j) => {d[j*11+2]=v[0]!; d[j*11+3]=v[1]!;});
            frame(); R._lm3dJellyPut(o,0,0,5,c,true,false,d,11,100);
            frame(); c.x+=10; R._lm3dJellyPut(o,0,0,5,c,true,false,d,11,100);
            const st=c._lm3d!, material=[...o.slice(0,3)];
            const matches=[st.px,st.py,st.pz].every((v,j)=>Math.abs(v-material[j]!)<1e-6);
            flags['_lm3dDrawnF']=flags['_lm3dShownF']=dr._jellyFrameId;
            c.removed=true;
            Object.defineProperty(c,'points',{get(){throw Error('stale perimeter accessed');}});
            const first=R._lm3dRemovedTurn(c)===st;
            (st as L3Roll & {fadeGen?:number}).fadeGen=dr._lmGlGen;
            frame(); c.size=40; c.x+=50;
            const held=R._lm3dRemovedTurn(c)===st && [st.px,st.py,st.pz].every((v,j)=>Math.abs(v-material[j]!)<1e-6);
            return matches&&first&&held;
        });
        ms['jellyPhisycs']=false; ms['cellPhysicsMode']='classic';
        flags['_lm3dDrawnF']=beforeDraw; flags['_lm3dShownF']=beforeShown;
        check('#252 Jelly/Liquid removed orientation: actual live fan turn is retained through circular shrink without stale points',cases.every(Boolean));
    }
    const c1 = mk(1, 100);
    R._lm3dRoll(c1);
    move(c1, 5, 10, 0);
    const top = turn(c1, [0, 0, -1]);
    check('#222 roll: 50 units at radius 100 turn the ball 0.5 rad about the ground axis across the move (0, -1, 0); its top goes the way the cell goes',
        Math.abs(ang(c1) - 0.5) < 1e-9 && Math.abs(c1._lm3d!.qy + Math.sin(0.25)) < 1e-12 && Math.abs(c1._lm3d!.qx) < 1e-12 && Math.abs(c1._lm3d!.qz) < 1e-12 &&
        Math.abs(top[0]! - Math.sin(0.5)) < 1e-9, q(c1) + ' top ' + top.join());
    const c1y = mk(21, 100);
    R._lm3dRoll(c1y);
    move(c1y, 5, 0, 10);
    const topY = turn(c1y, [0, 0, -1]);
    check('#222 roll: a move down the screen (y) turns about (1, 0, 0) and the top goes down', Math.abs(c1y._lm3d!.qx - Math.sin(0.25)) < 1e-12 && Math.abs(topY[1]! - Math.sin(0.5)) < 1e-9, q(c1y));
    const c2 = mk(2, 100);
    R._lm3dRoll(c2);
    move(c2, 32, 2 * Math.PI * 100 / 64, 0);
    const half = ang(c2);
    move(c2, 32, 2 * Math.PI * 100 / 64, 0);
    check('#222 roll: 2 pi r (628.3 units at radius 100) is one revolution: half of it turns pi, all of it back to the start',
        Math.abs(half - Math.PI) < 1e-9 && ang(c2) < 1e-6, half + ' / ' + q(c2));
    const c3 = mk(3, 100);
    R._lm3dRoll(c3);
    move(c3, 10, 10, 0);
    move(c3, 10, -10, 0);
    check('#222 roll: a reversal rolls back (100 out and 100 back: the start)', ang(c3) < 1e-9, q(c3));
    const c4 = mk(4, 100);
    R._lm3dRoll(c4);
    move(c4, 5, 10, 0);
    const still0 = q(c4);
    for (let i = 0; i < 20; i++) { frame(); dr.camX += 500; dr.camY -= 300; dr.scale = 0.3 + i * 0.1; R._lm3dRoll(c4); }
    check('#222 roll: a standing ball does not turn, also while the camera moves and zooms', q(c4) === still0, q(c4) + ' / ' + still0);
    check('#222 roll: it reads no camera, zoom, cursor or screen value (the drawn world place, radius and frame time only)',
        !/camX|camY|\.scale\b|cursor|mouse|canvasWidth|viewX/.test(String((R as unknown as Record<string, unknown>)['_lm3dRoll'])));
    const c5 = mk(5, 50);
    R._lm3dRoll(c5);
    move(c5, 5, 10, 0);
    check('#222 roll: a ball half the size turns twice as far for the same move (50 units at radius 50: 1 rad)', Math.abs(ang(c5) - 1) < 1e-9, String(ang(c5)));
    const c6 = mk(6, 100);
    R._lm3dRoll(c6);
    for (let i = 0; i < 10; i++) { frame(); c6.size += 10; R._lm3dRoll(c6); }
    const grown = ang(c6);
    frame(); c6.x += 30; c6.size = 100; R._lm3dRoll(c6);
    check('#222 roll: a radius change alone turns nothing; a move while it changes turns by the mean radius (30 units, 200 to 100: 0.2 rad)',
        grown === 0 && Math.abs(ang(c6) - 0.2) < 1e-9, grown + ' / ' + ang(c6));
    const c7 = mk(7, 100);
    R._lm3dRoll(c7);
    frame(); c7.x += 5000; R._lm3dRoll(c7);
    const jumped = ang(c7);
    move(c7, 1, 10, 0);
    check('#222 roll: a jump (over 10000 units/s: a teleport, a replay seek) turns nothing and the ball rolls on from its new place',
        jumped === 0 && Math.abs(ang(c7) - 0.1) < 1e-9, jumped + ' / ' + ang(c7));
    const c8 = mk(8, 100);
    R._lm3dRoll(c8);
    dr._jellyFrameId += 2; LM._lmMoveT += 33; c8.x += 10; R._lm3dRoll(c8);
    const gap = ang(c8);
    frame(); LM._lmCoordRev++; c8.x = -c8.x + 7; R._lm3dRoll(c8);
    const flip = ang(c8);
    frame(-5); c8.x += 10; R._lm3dRoll(c8);
    check('#222 roll: no turn across a frame the cell was not drawn in, a coordinate flip (Rotate Map) or time going back',
        gap === 0 && flip === 0 && ang(c8) === 0, [gap, flip, ang(c8)].join());
    const c9 = mk(9, 100);
    R._lm3dRoll(c9);
    move(c9, 3, 10, 0);
    frame(); c9.id = 99; c9.x += 10; R._lm3dRoll(c9);
    const recycled = q(c9);
    frame(); c9.x += 10; R._lm3dRoll(c9); R._lm3dRoll(c9);
    check('#222 roll: a recycled object (another id) starts upright, and a ball steps once per frame (asked twice, turned once)',
        recycled === '0,0,0,1' && Math.abs(ang(c9) - 0.1) < 1e-9, recycled + ' / ' + ang(c9));
    /* review L3D-R02: a long time between two drawn frames, a map flip by vnr, a Replay Studio epoch and
     * an object recycled within the frame it was already stepped in */
    const c13 = mk(31, 100);
    R._lm3dRoll(c13);
    frame(1000); c13.x += 50; R._lm3dRoll(c13);
    const stall = ang(c13);
    frame(300); c13.x += 10; R._lm3dRoll(c13);
    const stall2 = ang(c13);
    frame(); c13.x += 10; R._lm3dRoll(c13);
    const after = ang(c13);
    const lmv = LM as typeof LM & { vnr?: number };
    frame(); lmv.vnr = 2; c13.x += 10; R._lm3dRoll(c13);
    const vflip = ang(c13);
    frame(); (sb as { _lmReplayEpoch?: number })._lmReplayEpoch = 1; c13.x += 10; R._lm3dRoll(c13);
    const seek = ang(c13);
    frame(); c13.x += 10; R._lm3dRoll(c13);
    const goes = ang(c13);
    c13.id = 77; R._lm3dRoll(c13);
    const sameF = q(c13);
    check('#222 roll (L3D-R02): no turn across 1 s or 300 ms between drawn frames (a stall, a held replay frame), a Rotate Map vnr change or a Replay Studio start / seek / stop (which starts the roll again, L3D-R10); it rolls on after each; an object recycled in the frame it was stepped in starts upright at once',
        stall === 0 && stall2 === 0 && Math.abs(after - 0.1) < 1e-9 && Math.abs(vflip - 0.1) < 1e-9 && seek === 0 && Math.abs(goes - 0.1) < 1e-9 && sameF === '0,0,0,1',
        [stall, stall2, after, vflip, seek, goes, sameF].join());
    const replaySrc = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'replaystudio.js'), 'utf8');
    check('#222 roll (L3D-R02): Replay Studio tells every new played-world epoch (start, seek, stop, rebuild) to the renderer: no playEpoch++ outside nextEpoch',
        (replaySrc.match(/playEpoch\+\+/g) || []).length === 1 && (replaySrc.match(/nextEpoch\(\)/g) || []).length >= 5 && /window\._lmReplayEpoch = \(window\._lmReplayEpoch \|\| 0\) \+ 1/.test(replaySrc));
    const c10 = mk(10, 5);
    R._lm3dRoll(c10);
    move(c10, 1, 60, 0);
    check('#222 roll: a tiny fast ball turns at most 30 rad a second (60 units at radius 5 in a 60 Hz frame: 0.5 rad, not 12)', Math.abs(ang(c10) - 0.5) < 1e-9, String(ang(c10)));
    /* review L3D-R01: the same move at 30, 60 and 144 frames a second and at uneven intervals: the
     * same turn. Over 1 s, 900 units: radius 100 turns 9 rad (distance / radius), radius 10 (an
     * eject) 30 rad (the rate held), whatever the frame rate. Compared as the final quaternion */
    const qAt = (th: number): number[] => { let y = -Math.sin(th / 2), w = Math.cos(th / 2); if (w < 0) { y = -y; w = -w; } return [y, w]; };
    const run = (id: number, r: number, steps: number[]): L3Cell => {
        const c = mk(id, r);
        frame(); R._lm3dRoll(c);
        for (const ms2 of steps) { frame(ms2); c.x += 900 * ms2 / 1000; R._lm3dRoll(c); }
        return c;
    };
    const even = (hz: number): number[] => Array.from({ length: hz }, () => 1000 / hz);
    const uneven: number[] = [];
    for (let left = 1000; left > 1e-9;) { const st2 = Math.min(left, 4 + rnd0() * 36); uneven.push(st2); left -= st2; }
    function rnd0(): number { return ((uneven.length * 7919) % 97) / 97; }
    const fpsOk = (r: number, th: number): { ok: boolean; info: string } => {
        const want = qAt(th), got = [30, 60, 144].map((hz) => run(900 + hz + r, r, even(hz))).concat([run(990 + r, r, uneven)]);
        return { ok: got.every((c) => Math.abs(c._lm3d!.qy - want[0]!) < 1e-6 && Math.abs(c._lm3d!.qw - want[1]!) < 1e-6 && Math.abs(c._lm3d!.qx) < 1e-9), info: got.map(q).join(' | ') };
    };
    const big = fpsOk(100, 9), tiny = fpsOk(10, 30);
    check('#222 roll (L3D-R01): 900 units in 1 s turn a radius 100 ball 9 rad and a radius 10 eject 30 rad (the rate held) at 30, 60 and 144 Hz and at uneven frame intervals alike',
        big.ok && tiny.ok, big.info + ' || ' + tiny.info);
    // Real roll owner under Replay Studio's active transport, not a second implementation.
    {
        const P = { driving: true, playing: true, speed: 1, dir: 1, ff: null as object | null };
        sb['LMReplayStudio'] = { core: { P }, isDriving: () => P.driving };
        const rollAt = (speed: number): L3Cell => {
            P.speed = speed;
            const c = mk(49001, 10);
            frame(); R._lm3dRoll(c);
            for (let i = 0; i < 60; i++) { frame(1000 / (60 * speed)); c.x += 15; R._lm3dRoll(c); }
            return c;
        };
        const want = qAt(30), runs = [0.5, 1, 2, 4].map(rollAt);
        const speedOk = runs.every(c => Math.abs(c._lm3d!.qy - want[0]!) < 1e-8 && Math.abs(c._lm3d!.qw - want[1]!) < 1e-8);
        P.speed = 1;
        const c = mk(49002, 100);
        frame(); R._lm3dRoll(c);
        move(c, 1, 10, 0);
        const first = q(c);
        P.playing = false;
        move(c, 3, 10, 0); const paused = q(c) === first;
        P.playing = true;
        move(c, 1, 10, 0); const resume = q(c) === first;
        move(c, 1, 10, 0); const continued = Math.abs(ang(c) - 0.2) < 1e-9;
        const beforeRate = q(c); P.speed = 2;
        move(c, 1, 10, 0); const changed = q(c) === beforeRate;
        move(c, 1, 10, 0); const rateContinued = Math.abs(ang(c) - 0.3) < 1e-9;
        const beforeHold = q(c); P.ff = {};
        move(c, 2, 10, 0); const rebuilding = q(c) === beforeHold;
        P.ff = null; P.dir = -1;
        move(c, 2, -10, 0); const reverse = q(c) === beforeHold;
        P.dir = 1; sb['_lmReplayPaused'] = true;
        move(c, 2, 10, 0); const explicitPause = q(c) === beforeHold;
        delete sb['_lmReplayPaused']; delete sb['LMReplayStudio'];
        check('#252 replay rolling: rate-capped motion agrees at 0.5x, 1x, 2x and 4x; pause, rebuild, reverse and speed transitions reanchor without a false turn',
            speedOk && paused && resume && continued && changed && rateContinued && rebuilding && reverse && explicitPause,
            JSON.stringify({ speedOk, paused, resume, continued, changed, rateContinued, rebuilding, reverse, explicitPause, turns: runs.map(q) }));
    }
    let seed = 7;
    const rnd = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const c11 = mk(11, 100);
    R._lm3dRoll(c11);
    let worst = 0, neg = 0;
    for (let i = 0; i < 5000; i++) {
        frame(); c11.x += (rnd() - 0.5) * 40; c11.y += (rnd() - 0.5) * 40; c11.size = 20 + rnd() * 280; R._lm3dRoll(c11);
        const s = c11._lm3d!, l = Math.sqrt(s.qx * s.qx + s.qy * s.qy + s.qz * s.qz + s.qw * s.qw);
        worst = Math.max(worst, Math.abs(l - 1));
        if (s.qw < 0) neg++;
    }
    check('#222 roll: the quaternion stays normalised with w >= 0 over 5000 random steps', worst < 1e-12 && neg === 0, worst + ' ' + neg);
    /* #252 3D-01: each life starts at its own turn, from its id alone (no random number: the same id the same
     * turn, Multibox copies and replays agree); 4000 ids spread over the sphere (the turned front axis has a
     * mean near 0, about 5% of lives face within 25 degrees of the viewer); the ball shows its roll applied
     * after that turn; a split piece shows exactly its parent's turn; a recycled object takes its new id's turn */
    {
        const rot = (x: number, y: number, z: number, w: number, v: number[]): number[] => {
            const t = [y * v[2]! - z * v[1]! + w * v[0]!, z * v[0]! - x * v[2]! + w * v[1]!, x * v[1]! - y * v[0]! + w * v[2]!];
            return [v[0]! + 2 * (y * t[2]! - z * t[1]!), v[1]! + 2 * (z * t[0]! - x * t[2]!), v[2]! + 2 * (x * t[1]! - y * t[0]!)];
        };
        const shownW = (s: L3Roll): number => Math.sqrt(Math.max(0, 1 - s.px * s.px - s.py * s.py - s.pz * s.pz));
        const a1 = mk(5001, 100), a2 = mk(5001, 100), b1 = mk(5002, 100);
        R._lm3dRoll(a1); R._lm3dRoll(a2); R._lm3dRoll(b1);
        const sh = (c: L3Cell): string => [c._lm3d!.px, c._lm3d!.py, c._lm3d!.pz].join();
        const same = sh(a1) === sh(a2) && sh(a1) !== sh(b1) && q(a1) === '0,0,0,1';
        let mx = 0, my = 0, mz = 0, front = 0, unit = true;
        for (let i = 0; i < 4000; i++) {
            const c = mk(100000 + i * 7919, 50);
            R._lm3dRoll(c);
            const s = c._lm3d!;
            if (Math.abs(s.ax * s.ax + s.ay * s.ay + s.az * s.az + s.aw * s.aw - 1) > 1e-9 || s.aw < 0) unit = false;
            const v = rot(s.ax, s.ay, s.az, s.aw, [0, 0, -1]);
            mx += v[0]!; my += v[1]!; mz += v[2]!;
            if (v[2]! < -0.9) front++;
        }
        const spread = Math.abs(mx / 4000) < 0.05 && Math.abs(my / 4000) < 0.05 && Math.abs(mz / 4000) < 0.05 && front > 120 && front < 300;
        /* the shown turn: the roll after the start (v turned by a, then by q) */
        move(b1, 4, 10, 5);
        const s1 = b1._lm3d!, vv = [0.3, -0.5, 0.81];
        const want = rot(s1.qx, s1.qy, s1.qz, s1.qw, rot(s1.ax, s1.ay, s1.az, s1.aw, vv)), got = rot(s1.px, s1.py, s1.pz, shownW(s1), vv);
        const composed = want.every((x, i) => Math.abs(x - got[i]!) < 1e-9);
        ms['graphics3d'] = true;
        const kid2 = mk(5003, 50);
        R._lm3dInherit(kid2, b1);
        const kidSame = sh(kid2) === sh(b1);
        ms['graphics3d'] = false;
        const rc = mk(5004, 80);
        R._lm3dRoll(rc);
        frame(); rc.id = 5002; R._lm3dRoll(rc);
        const fresh = mk(5002, 80);
        R._lm3dRoll(fresh);
        const reseed = sh(rc) === sh(fresh) && q(rc) === '0,0,0,1';
        check('#252 3D-01 orientation: a life starts at a stable turn of its own id (same id alike, neighbours unrelated, no random draw), spread over the sphere, the roll shown after it, a split piece showing its parent\'s turn, a recycled object its new id\'s',
            same && unit && spread && composed && kidSame && reseed, JSON.stringify({ same, unit, m: [mx / 4000, my / 4000, mz / 4000], front, composed, kidSame, reseed }));
        /* L3D-R10 (the review's own fixture): id 123, radius 100; roll 100 units in 100 ms, then a Replay Studio seek
         * back to the start: the shown turn equals a fresh object's there; two objects with different played histories
         * (another path, another frame rate) show the same turn after the same seek */
        const sbe = sb as { _lmReplayEpoch?: number };
        const ep0 = sbe._lmReplayEpoch || 0;
        const r1 = mk(123, 100);
        R._lm3dRoll(r1);
        const start = sh(r1);
        for (let i = 0; i < 6; i++) { frame(100 / 6); r1.x += 100 / 6; R._lm3dRoll(r1); }
        const rolled = sh(r1) !== start;
        const r2 = mk(123, 100);
        R._lm3dRoll(r2);
        for (let i = 0; i < 3; i++) { frame(40); r2.y -= 30; r2.x += 7; R._lm3dRoll(r2); }
        frame(); sbe._lmReplayEpoch = ep0 + 1; r1.x = 0; r2.x = 0; r2.y = 0; R._lm3dRoll(r1); R._lm3dRoll(r2);
        const fresh123 = mk(123, 100);
        R._lm3dRoll(fresh123);
        const seekSame = sh(r1) === start && sh(r2) === start && sh(fresh123) === start;
        sbe._lmReplayEpoch = ep0;
        frame();
        check('#252 L3D-R10 replay seek: the shown turn at a seek point is the life\'s starting turn, whatever was played before (two histories, two frame rates) and the same as a fresh object\'s there',
            rolled && seekSame, JSON.stringify({ rolled, start, r1: sh(r1), r2: sh(r2), fresh: sh(fresh123) }));
        /* L3D-R11: the seed is the id within its server: the same id on another server is another life (another turn), the
         * copies of every connection to one server agree, and without a server address the seeds are those of before */
        const lmw = LM as typeof LM & { ws?: string };
        const oldWs = lmw.ws;
        const seedOf = (ws: string | undefined, id: number): string => {
            if (ws === undefined) delete lmw.ws; else lmw.ws = ws;
            const c = mk(id, 100);
            R._lm3dRoll(c);
            return sh(c);
        };
        const noWs = seedOf(undefined, 5001), srvA = seedOf('wss://a.example.invalid:443', 5001), srvA2 = seedOf('wss://a.example.invalid:443', 5001),
            srvB = seedOf('wss://b.example.invalid:443', 5001);
        if (oldWs === undefined) delete lmw.ws; else lmw.ws = oldWs;
        check('#252 L3D-R11 life identity: one id on one server is one turn (its Multibox / Full Map copies agree), on another server another; with no server address the seeds of before',
            noWs === sh(a1) && srvA === srvA2 && srvA !== srvB && srvA !== noWs, JSON.stringify({ noWs, srvA, srvB }));
        /* L3D-R14 (review 7715965008): a split piece takes its parent's turn only from a parent stepped in the current
         * replay epoch and world: the review's fixture (parent id 321 on server B moved 100 units in 100 ms, a seek before
         * the parent is stepped again, a piece 654 inherits) starts the piece at its own fresh turn, not the old one */
        {
            const lmw2 = LM as typeof LM & { ws?: string };
            const wsKeep = lmw2.ws;
            lmw2.ws = 'wss://b.example.invalid:443';
            ms['graphics3d'] = true;
            const ep1 = sbe._lmReplayEpoch || 0;
            const par = mk(321, 100);
            R._lm3dRoll(par);
            for (let i = 0; i < 6; i++) { frame(100 / 6); par.x += 100 / 6; R._lm3dRoll(par); }
            const parTurn = sh(par);
            frame(); sbe._lmReplayEpoch = ep1 + 1;
            const kid = mk(654, 100);
            R._lm3dInherit(kid, par);
            R._lm3dRoll(kid);
            const freshKid = mk(654, 100);
            R._lm3dRoll(freshKid);
            const staleRefused = sh(kid) !== parTurn && sh(kid) === sh(freshKid);
            /* the parent stepped in the new epoch first: the piece shows its (new) turn, as in live play */
            R._lm3dRoll(par);
            const kid2b = mk(655, 100);
            R._lm3dInherit(kid2b, par);
            const liveKept = sh(kid2b) === sh(par);
            /* L3D-R15: a retained object whose world changed (server A to B, same id and object, drawn every frame) starts
             * again at the new world's turn, as a fresh object there; copies of one world still agree */
            lmw2.ws = 'wss://a.example.invalid:443';
            frame();
            const kept = mk(777, 100);
            R._lm3dRoll(kept);
            frame(); kept.x += 10; R._lm3dRoll(kept);
            lmw2.ws = 'wss://b.example.invalid:443';
            frame(); R._lm3dRoll(kept);
            const freshB = mk(777, 100);
            R._lm3dRoll(freshB);
            const worldReset = sh(kept) === sh(freshB) && q(kept) === '0,0,0,1';
            const par2 = mk(888, 100);
            R._lm3dRoll(par2);
            lmw2.ws = 'wss://a.example.invalid:443';
            frame();
            const kid3 = mk(889, 100);
            R._lm3dInherit(kid3, par2);
            const worldInherit = kid3._lm3d === undefined;
            /* L3D-R16 (review 7720671818): a retained piece whose state is of an earlier replay epoch (drawn in epoch 1, kept
             * 5 more frames) is a new life at the next epoch: it takes the parent's turn stepped in that epoch exactly as a fresh
             * object of its id does; a piece of the current epoch born more than 2 frames ago keeps its own turn; the same
             * frame asked twice gives the same turn */
            lmw2.ws = 'wss://b.example.invalid:443';
            frame();
            const ep16 = sbe._lmReplayEpoch || 0;
            const oldKid = mk(1654, 100);
            R._lm3dRoll(oldKid);
            for (let i = 0; i < 5; i++) frame();
            sbe._lmReplayEpoch = ep16 + 1;
            frame();
            const par16 = mk(1321, 100);
            R._lm3dRoll(par16);
            frame(10); par16.x += 10; R._lm3dRoll(par16);
            const newKid = mk(1654, 100);
            R._lm3dInherit(oldKid, par16); R._lm3dInherit(newKid, par16);
            R._lm3dRoll(oldKid); R._lm3dRoll(newKid);
            const retainedNewLife = sh(oldKid) === sh(par16) && sh(newKid) === sh(par16);
            R._lm3dInherit(oldKid, par16); R._lm3dRoll(oldKid);
            const sameFrame = sh(oldKid) === sh(par16);
            for (let i = 0; i < 3; i++) frame();
            R._lm3dRoll(par16);
            const lateKid = mk(1655, 100);
            R._lm3dRoll(lateKid);
            const lateOwn = sh(lateKid);
            for (let i = 0; i < 3; i++) { frame(); R._lm3dRoll(lateKid); R._lm3dRoll(par16); }
            R._lm3dInherit(lateKid, par16);
            const currentAgeKept = sh(lateKid) === lateOwn && sh(lateKid) !== sh(par16);
            check('#252 L3D-R16 a retained piece of an earlier replay epoch is a new life at the inheritance: it takes the current parent\'s turn as a fresh object does (same frame asked twice alike); a current-epoch piece older than 2 frames keeps its own turn',
                retainedNewLife && sameFrame && currentAgeKept, JSON.stringify({ retainedNewLife, sameFrame, currentAgeKept, par: sh(par16), old: sh(oldKid), fresh: sh(newKid) }));
            ms['graphics3d'] = false;
            sbe._lmReplayEpoch = ep1;
            if (wsKeep === undefined) delete lmw2.ws; else lmw2.ws = wsKeep;
            frame();
            check('#252 L3D-R14/R15 a split piece inherits only a turn of the current replay epoch and world (after a seek it starts at its own turn; stepped in the new epoch first, the parent\'s turn as in live play); a retained object whose world changed starts again at that world\'s turn',
                staleRefused && liveKept && worldReset && worldInherit, JSON.stringify({ staleRefused, liveKept, worldReset, worldInherit, parTurn, kid: sh(kid), fresh: sh(freshKid) }));
        }
        const seedSrc = String((R as unknown as Record<string, unknown>)['_lm3dSeed']);
        check('#252 3D-01 orientation: the seed draws no random number and reads no frame count, camera or clock', !/Math\.random|_jellyFrameId|_glSkinFrame|camX|Date\.now|performance/.test(seedSrc));
    }
    /* the instance and vertex orientations */
    const o = new Float32Array(16), cv = mk(12, 100);
    cv.isVirus = true;
    R._lm3dPut4(o, 0, cv, false, false);
    const c12 = mk(13, 100);
    R._lm3dRoll(c12);
    upright(c12);
    move(c12, 1, 10, 0);
    R._lm3dPut4(o, 4, c12, true, true);
    R._lm3dPut4(o, 8, c12, true, false);
    const jv = new Float32Array(40);
    jv.fill(9);
    /* the fill's vertices (stride 11, uv at 2 and 3): the centre (4), one outline vertex on the skin radius (5), one 1.2 out (6) */
    const jd = new Float32Array(11 * 8);
    jd[4 * 11 + 2] = 0.5; jd[4 * 11 + 3] = 0.5; jd[5 * 11 + 2] = 1; jd[5 * 11 + 3] = 0.5; jd[6 * 11 + 2] = 0.5; jd[6 * 11 + 3] = 1.1;
    R._lm3dJellyPut(jv, 2, 4, 7, c12, true, false, jd, 11, 100);
    const near = (x: number, y: number): boolean => Math.abs(x - y) < 1e-5;
    check('#222 orientations: a virus is a lit dome (w 2) with no turn and no state; an animated skin carries its turn as any ball (L3D-R12: varied, not forced upright); a ball carries its turn; a jelly body\'s contour ring is unlit, its fill vertices carry the turn and 1 + 1 / s (s: the distance from the centre in skin radii; the centre the outline\'s mean)',
        cv._lm3d === undefined && o.slice(0, 4).join() === '0,0,0,2' && o.slice(4, 8).join() === o.slice(8, 12).join() && o[5]! < 0 && o[9]! < 0 && o[11] === 1 &&
        jv.slice(8, 16).join() === '0,0,0,0,0,0,0,0' && jv.slice(16, 19).join() === o.slice(8, 11).join() && jv.slice(24, 27).join() === o.slice(8, 11).join() &&
        near(jv[23]!, 2) && near(jv[27]!, 1 + 1 / 1.2) && near(jv[19]!, 1 + (1 + 1 / 1.2) / 2) &&
        jv[28] === 9 && jv[7] === 9, Array.from(o).join() + ' / ' + Array.from(jv).join());
    /* split inheritance (mergetimer.js rollInherit, one parent): a piece not drawn yet or born within 2 frames takes the
     * parent's turn, then rolls on its own from its place; an older piece keeps its own; off: nothing */
    const par = mk(41, 120);
    R._lm3dRoll(par);
    move(par, 6, 10, 5);
    const pq = q(par), kid = mk(42, 60);
    kid.x = par.x + 200; kid.y = par.y;
    ms['graphics3d'] = false;
    R._lm3dInherit(kid, par);
    const offNone = kid._lm3d === undefined;
    ms['graphics3d'] = true;
    R._lm3dInherit(kid, par);
    const took = q(kid) === pq && kid._lm3d!.f === -1;
    frame(); R._lm3dRoll(kid);
    const still1 = q(kid) === pq;
    frame(); kid.x += 30; R._lm3dRoll(kid);
    const rolls = q(kid) !== pq;
    const old = mk(43, 60);
    R._lm3dRoll(old);
    move(old, 4, 0, 0);
    const oq = q(old);
    R._lm3dInherit(old, par);
    ms['graphics3d'] = false;
    check('#222 split (stage 5): a new piece of a one-parent split takes its parent\'s turn, is placed without a turn on its first frame and then rolls on its own; a piece drawn for more than 2 frames keeps its own; with the setting off nothing is written',
        offNone && took && still1 && rolls && q(old) === oq, JSON.stringify({ offNone, took, still1, rolls, pq, kid: q(kid) }));
    const mtSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'mergetimer.js'), 'utf8');
    check('#222 split (stage 5): mergetimer.js gives the turn only for a confirmed split or pop whose group has one parent (no guess for several)',
        /if \(kind === 'split' \|\| kind === 'pop'\) \{\s*liquidSplit\(st, uf, i, P, F, kind === 'pop'\);\s*rollInherit\(st, uf, i, P, F\);\s*\}/.test(mtSrc) && /if \(one\)\s*return;/.test(mtSrc) && (mtSrc.match(/rollInherit\(/g) || []).length === 2);
    /* the mode: asked apart from what is drawn */
    check('#222 off: the state says off', !R.lm3dState().want && R.lm3dState().why === 'off');
    /* stage 8: the #196 / #201 experiments 3D Graphics replaces are gone (no Director switch, full-frame copy, tilt pass or aim unmap) */
    const retired = ['render-pixi-cells.js', 'render-pixi-cell-pack.js', 'render-pixi-gl.js', 'render-pixi-init.js'].map((f) => path.join(root, 'LMexpress', 'engine', 'core', 'render', f))
        .concat([path.join(root, 'LMexpress', 'engine', 'core', 'world', 'aim-controller.js'), path.join(root, 'LMexpress', 'modules', 'director.js')])
        .filter((f) => /lm25|_lmRawGlTilt|data-exp|expSphere|expTilt/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.basename(f));
    check('#222 stage 8: the Spherical Spectator and angled view experiments are retired (no lm25 state, tilt pass, aim unmap or Director switch left)', retired.length === 0, retired.join());
    const packSrc = srcs['render-pixi-cell-pack.js']!, sceneSrc = srcs['render-pixi-cells.js']!;
    const calls = packSrc.match(/[^\n]*\n[^\n]*this\._lm3d(Put4|JellyPut|Cells|Jelly)\([^\n]*/g) || [];
    const gated = calls.length === 4 && calls.every((l) => /(if \(_l3o?\)\s*\n\s*this\._lm3d(Put4|JellyPut)\(|var _l3o? = this\._lm3dOnF && this\._lm3dOnF === this\._glSkinFrame \? this\._lm3d(Cells|Jelly)\()/.test(l));
    check('#222 off: the packers write and allocate orientations only in a frame _lm3dPrep let draw 3D; the cell scene asks it only with the setting on',
        gated && /if \(defaultmapsettings\.graphics3d\)\s*this\._lm3dPrep\(/.test(sceneSrc) && /if \(this\._lm3dOnF\)\s*this\._lm3dFrame\(P, false, ord, n\)/.test(sceneSrc), calls.join(' | '));
    ms['graphics3d'] = true;
    const c0: L3Shader = { id: 'cell', resources: { lmPass: {}, u_skinArray: {}, u_skinArray2: {} } };
    const ups: number[] = [];
    const P: L3P = { state: 'ready', lost: false, gl: null, jelly: false, text: false, cellMax: 64, cells: { shader: c0 }, cellU: {},
        cellOri: { data: new Float32Array(4), ups: ups, update(n: number): void { ups.push(n); } }, renderer: { shader: { _getProgramData: (): void => { } } } };
    R._lmPixi = P;
    const p1 = R._lm3dPrep(P, false), w1 = R.lm3dState().why;
    P.gl = {};
    dr._glSkinFrame++;
    const p2 = R._lm3dPrep(P, false), w2 = R.lm3dState().why, made = !!P.lm3d && starts === 1;
    linkState = 1;
    dr._glSkinFrame++;
    const p3 = R._lm3dPrep(P, false), on3 = R._lm3dOnF === dr._glSkinFrame && adopted === 1;
    check('#222 on: no PixiJS WebGL2 context: classic (backend); its programs still linking: classic (preparing), no orientation written; linked: this frame draws 3D',
        !p1 && w1 === 'backend' && !p2 && w2 === 'preparing' && made && R._lm3dOnF === dr._glSkinFrame && p3 && on3 && ms['graphics3d'] === true,
        JSON.stringify({ p1, w1, p2, w2, made, p3, on3, starts, adopted }));
    {
        // The live fan's successful preparation starts the optional removed-skin
        // program too; its failure must never decline the live fan.
        const flags=R as unknown as Record<string,unknown>, p=P as unknown as Record<string,unknown>;
        const ss=P.lm3d! as unknown as Record<string,unknown>, oldJ=ss['jelly'];
        const oldReady=flags['_lmPixiRemovedSphereReady'], oldShown=sb['lmSkinsShown'];
        let calls=0;
        ss['jelly']={}; p['fxQuad']={}; p['fxDisc']={};
        sb['lmSkinsShown']=()=>true;
        flags['_lmPixiRemovedSphereReady']=()=>{calls++;return null;};
        const jellyReady=R._lm3dPrep(P,true)&&calls===1;
        ms['cellContours']=true;
        const contour=R._lm3dPrep(P,true)&&calls===1;
        ms['cellContours']=false;
        ss['jelly']=oldJ; delete p['fxQuad']; delete p['fxDisc'];
        flags['_lmPixiRemovedSphereReady']=oldReady; sb['lmSkinsShown']=oldShown;
        check('#252 live Jelly/Liquid warmup: optional removed material starts without blocking the live fan, contour mode excluded',jellyReady&&contour);
    }
    R._lm3dCells(P.cellMax);
    /* review L3D-R05: an ordered frame draws its bodies 3D too: the body mesh and the ordered body runs
     * take the variant, the runs' cell arena gets the orientation stream (once) */
    const S = P.lm3d!, runs = [{ body: { shader: c0 } }, { body: { shader: c0 } }];
    P.ordSegs = runs;
    R._lm3dFrame(P, false, true, 3);
    const ord = P.cells.shader === S.cell && runs.every((x) => x.body.shader === S.cell) && R.lm3dState().on && R.lm3dState().ordered === 1 &&
        arena.geom.added.join() === 'a_orient' && !!arena.ext;
    R._lm3dPut(P);
    const ordBack = P.cells.shader === c0 && runs.every((x) => x.body.shader === c0) && !(S as L3S & { cellOn: boolean }).cellOn;
    dr._glSkinFrame++;
    R._lm3dPrep(P, false);
    R._lm3dFrame(P, false, true, 3);
    R._lm3dPut(P);
    R._lm3dFrame(P, false, false, 3);
    const drawn = P.cells.shader === S.cell && P.cellOri.data === R._lm3dCO && R.lm3dState().on && R.lm3dState().frames === 3 && arena.geom.added.length === 1;
    R._lm3dPut(P);
    const back = P.cells.shader === c0;
    check('#222 on (L3D-R05): an ordered frame draws its bodies 3D as a normal frame does (the body mesh, every ordered body run, the runs\' arena with the orientations, added once); the next scene starts classic',
        ord && ordBack && drawn && back, JSON.stringify({ ord, ordBack, drawn, back, ups, added: arena.geom.added }));
    /* #252 L3D-I01: a scene given up after its 3D bodies were set up (a later failure of the scene or its
     * presentation: _lmPixiAbortCellScene) is not a frame drawn 3D; L3D-I02: the food pass is told apart */
    {
        frame(); dr._glSkinFrame++;
        R._lm3dPrep(P, false);
        R._lm3dFrame(P, false, false, 3);
        const s1 = R.lm3dState();
        R._lmPixiAbortCellScene(P);
        const s2 = R.lm3dState();
        R._lm3dPut(P);
        (R as unknown as { _lm3dFoodF?: number })._lm3dFoodF = dr._jellyFrameId;
        const food1 = R.lm3dState().food;
        frame();
        const food2 = R.lm3dState().food;
        check('#252 L3D-I01/I02: an aborted 3D scene is not counted as drawn (on false, why aborted, the frame moved from 3D to classic, the setting kept); food lit this frame is reported apart from the bodies',
            s1.on && !s2.on && s2.why === 'aborted' && s2.frames === s1.frames - 1 && s2.classic === s1.classic + 1 && ms['graphics3d'] === true && food1 && !food2,
            JSON.stringify({ s1, s2, food1, food2 }));
    }
    /* #252 L3D-R22: an ordered frame whose cells all went to raster slots packed no body: no ball was drawn */
    {
        frame(); dr._glSkinFrame++;
        R._lm3dPrep(P, false);
        const z0 = R.lm3dState();
        R._lm3dFrame(P, false, true, 0);
        const z1 = R.lm3dState();
        R._lm3dPut(P);
        check('#252 L3D-R22: an ordered frame with no packed body (every cell on a raster slot) is not counted as drawn 3D (on false, why idle, frames and ordered unchanged)',
            !z1.on && z1.why === 'idle' && z1.frames === z0.frames && z1.ordered === z0.ordered, JSON.stringify({ z0, z1 }));
    }
    /* the ordered runs' draw points the orientation stream at the run's first instance, for a program that reads it */
    const isb: Record<string, unknown> = { drawRender: {}, _lmMergeDescriptors: sb['_lmMergeDescriptors'] };
    isb['window'] = isb;
    vm.createContext(isb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-init.js'), 'utf8'), isb, { filename: 'render-pixi-init.js' });
    const IR = isb['drawRender'] as Record<string, (...a: unknown[]) => unknown>;
    const ptr: unknown[][] = [], bound: unknown[] = [], oriBuf = { id: 'ori' };
    const rr = { gl: { FLOAT: 5126, vertexAttribPointer: (...a: unknown[]): void => { ptr.push(a); } }, shader: { bind: (): void => { } },
        geometry: { bind: (): void => { }, draw: (): void => { } }, state: { set: (): void => { } }, buffer: { bind: (b: unknown): void => { bound.push(b); } } };
    const runA = { own: false, live: 10, stride: 10, buf: { data: new Float32Array(100) }, data: new Float32Array(100), inst: [], geom: {}, ext: { buf: oriBuf, name: 'a_orient', size: 4, stride: 16 } };
    const runThis = { _lmRawGlInstPointers: (): void => { } };
    IR['_lmPxRunDraw']!.call(runThis, rr, { A: runA, shader: { glProgram: { _attributeData: { a_orient: { location: 7 } } } }, base: 3, n: 4 });
    const p3d = JSON.stringify(ptr), oriBound = bound[bound.length - 1] === oriBuf;
    ptr.length = 0;
    IR['_lmPxRunDraw']!.call(runThis, rr, { A: runA, shader: { glProgram: { _attributeData: {} } }, base: 3, n: 4 });
    check('#222 on (L3D-R05): an ordered body run of the 3D program reads the orientations from its first instance (a_orient at 3 x 16 bytes); the classic program\'s run points nothing more',
        p3d === JSON.stringify([[7, 4, 5126, false, 16, 48]]) && oriBound && ptr.length === 0, p3d + ' ' + JSON.stringify(ptr));
    /* #252 L3D-R20: the real _lmPixiPresent and _lmPixiDrop (render-pixi-init.js) with lm3dState and _lm3dFoodUnshown
     * (render-pixi-cells.js): food the 3D food program drew this frame (stamp 41) stays food only when the stage is
     * shown; a whole-stage render that throws, an inactive backend or a drop take it back; a cell scene given up alone
     * (_lmPixiAbortCellScene) with the stage shown keeps it; a stamp of an earlier frame is left alone */
    {
        const r20 = (o: { throwRender?: boolean; active?: boolean; abortCells?: boolean; drop?: boolean; stamp?: number }): { shown: unknown; frames: number; food: boolean; fails: number; stamp: number | undefined } => {
            let fails = 0;
            const P20 = { frames: 0, frameN: 1, ink: true, bridge: { sprite: { visible: false } }, canvas: { style: { display: '' } },
                renderer: { render: (): void => { if (o.throwRender) throw new Error('stage render'); }, destroy: (): void => { } } };
            const T: Record<string, unknown> = {
                _lmPixi: P20, _lmFrameGL: true, _jellyFrameId: 41, _lm3dFoodF: o.stamp === undefined ? 41 : o.stamp,
                _lmPixiPollLost: (): boolean => false, _lmPixiActive: (): boolean => o.active !== false, _lmPxSettle: (): void => { },
                _lmPixiBackendOf: (): string => 'webgl', _lmPixiBridgeSync: (): void => { }, _lmPixiExtras: (): void => { },
                _lmPixiFail: (): void => { fails++; }, _lmPixiBridgeFree: (): void => { },
                _lm3dFoodUnshown: (R as unknown as Record<string, unknown>)['_lm3dFoodUnshown'],
                _lm3dDrop: (R as unknown as Record<string, unknown>)['_lm3dDrop'],
                _lm3dAbort: (R as unknown as Record<string, unknown>)['_lm3dAbort'],
                _lmPixiAbortCellScene: o.abortCells ? (R as unknown as Record<string, unknown>)['_lm3dAbort'] : undefined
            };
            if (o.abortCells) (T['_lmPixiAbortCellScene'] as (this: unknown) => void).call(T);
            const shown = o.drop ? (IR['_lmPixiDrop']!.call(T), null) : IR['_lmPixiPresent']!.call(T);
            const food = (R as unknown as { lm3dState(this: unknown): { food: boolean } }).lm3dState.call(T).food;
            return { shown, frames: P20.frames, food, fails, stamp: T['_lm3dFoodF'] as number | undefined };
        };
        const normal = r20({}), cellsOnly = r20({ abortCells: true }), thrown = r20({ throwRender: true }), inactive = r20({ active: false }), dropped = r20({ drop: true });
        const older = r20({ throwRender: true, stamp: 40 });
        check('#252 L3D-R20: lm3dState().food after the real presentation: shown (food true, one frame), a cell scene given up alone with the stage shown (food kept), the whole stage render throwing (not shown, food false, the failure chain told once), an inactive backend and a drop (food false); an earlier frame\'s stamp is not touched',
            normal.shown === true && normal.frames === 1 && normal.food && cellsOnly.shown === true && cellsOnly.food &&
            thrown.shown === false && thrown.frames === 0 && !thrown.food && thrown.fails === 1 && !inactive.food && inactive.shown === false && !dropped.food && older.stamp === 40,
            JSON.stringify({ normal, cellsOnly, thrown, inactive, dropped, older }));
    }
    /* #252 L3D-R21: the real _lmPixiPresent and _lmPixiDrop with lm3dState, _lm3dAbort and _lm3dDrop: frame 41's 3D
     * bodies (one ordered frame counted) were set up; a drop before the stage is presented takes the frame back as an
     * abort (once, also on a second teardown), a drop after a presented frame keeps it counted but reports nothing
     * drawn now; a stamp of an earlier frame, an inactive backend, a loss and a thrown render are left to their own owners */
    {
        type S21 = { on: boolean; why: string; frames: number; classic: number; ordered: number; food: boolean };
        const r21 = (o: { present?: boolean; throwRender?: boolean; active?: boolean; lost?: boolean; drawn?: number; shown?: number; drops?: number }): { shown: unknown; pf: number; fails: number; st: S21 } => {
            let fails = 0;
            const P21 = { frames: 0, frameN: 1, ink: true, bridge: { sprite: { visible: false } }, canvas: { style: { display: '' } },
                renderer: { render: (): void => { if (o.throwRender) throw new Error('stage render'); }, destroy: (): void => { } } };
            const T: Record<string, unknown> = {
                _lmPixi: P21, _lmFrameGL: true, _jellyFrameId: 41, _lm3dFoodF: 41, _lm3dDrawnF: o.drawn === undefined ? 41 : o.drawn,
                _lm3dDrawnOrd: true, _lm3dN: { on: 1, classic: 0, ordered: 1, made: 1 }, _lm3dWhy: '', _lm3dWhyF: 41,
                _lmPixiPollLost: (): boolean => !!o.lost, _lmPixiActive: (): boolean => o.active !== false, _lmPxSettle: (): void => { },
                _lmPixiBackendOf: (): string => 'webgl', _lmPixiBridgeSync: (): void => { }, _lmPixiExtras: (): void => { },
                _lmPixiFail: (): void => { fails++; }, _lmPixiBridgeFree: (): void => { },
                _lm3dFoodUnshown: (R as unknown as Record<string, unknown>)['_lm3dFoodUnshown'],
                _lm3dDrop: (R as unknown as Record<string, unknown>)['_lm3dDrop'],
                _lm3dAbort: (R as unknown as Record<string, unknown>)['_lm3dAbort'],
                _lmPixiAbortCellScene: (R as unknown as Record<string, unknown>)['_lm3dAbort']
            };
            if (o.shown !== undefined) T['_lm3dShownF'] = o.shown;
            const shown = o.present || o.throwRender || o.active === false || o.lost ? IR['_lmPixiPresent']!.call(T) : null;
            for (let d = 0; d < (o.drops === undefined ? 1 : o.drops); d++) {
                IR['_lmPixiDrop']!.call(T);
                /* (the 3D owner itself told twice: a repeated teardown changes nothing more) */
                if (d > 0 && typeof T['_lm3dDrop'] === 'function') (T['_lm3dDrop'] as (this: unknown) => void).call(T);
            }
            const st = (R as unknown as { lm3dState(this: unknown): S21 }).lm3dState.call(T);
            return { shown, pf: P21.frames, fails, st };
        };
        const taken = (x: { st: S21 }): boolean => !x.st.on && !x.st.food && x.st.frames === 0 && x.st.ordered === 0 && x.st.classic === 1 && x.st.why === 'aborted';
        const kept = (x: { st: S21 }): boolean => !x.st.on && !x.st.food && x.st.frames === 1 && x.st.ordered === 1 && x.st.classic === 0;
        const prepared = r21({}), presented = r21({ present: true }), olderStamp = r21({ drawn: 40 }), olderShown = r21({ shown: 40 });
        const thrown = r21({ throwRender: true }), inactive = r21({ active: false }), lost = r21({ lost: true }), twice = r21({ drops: 2 });
        check('#252 L3D-R21: a drop of a stage whose 3D bodies were set up but never presented takes them back once (on false, frames and ordered down, classic up, why aborted), also after a repeated teardown or with an older presented stamp; a presented frame dropped later stays counted (on false, why backend); an earlier frame\'s body stamp is not counted down; a thrown render, an inactive backend and a loss are taken back once by the abort and not again by the drop; the setting is kept',
            taken(prepared) && presented.shown === true && presented.pf === 1 && kept(presented) && presented.st.why === 'backend' &&
            kept(olderStamp) && taken(olderShown) && thrown.shown === false && thrown.fails === 1 && taken(thrown) &&
            inactive.shown === false && taken(inactive) && lost.shown === false && lost.fails === 0 && taken(lost) && taken(twice) && ms['graphics3d'] === true,
            JSON.stringify({ prepared, presented, olderStamp, olderShown, thrown, inactive, lost, twice }));
    }
    /* review L3D-R03: failures are kept for the context generation, passing states are asked again */
    const mkP = (): L3P => ({ ...P, lm3d: null, lm3dBad: undefined, cells: { shader: c0 }, cellOri: { data: new Float32Array(4), ups: [], update(): void { } }, ordSegs: [] });
    const P2 = mkP();
    R._lmPixi = P2;
    linkState = -1;
    frame(); dr._glSkinFrame++;
    const f1 = R._lm3dPrep(P2, false), fw = R.lm3dState().why, st0 = starts;
    for (let i = 0; i < 120; i++) { frame(); dr._glSkinFrame++; R._lm3dPrep(P2, false); }
    const failKept = starts === st0 && R.lm3dState().why === 'shader' && P2.cells.shader === c0 && ms['graphics3d'] === true;
    /* a restored context (a new generation, the same state): linked again, drawn 3D */
    dr._lmGlGen++;
    linkState = 1;
    frame(); dr._glSkinFrame++;
    const rec = R._lm3dPrep(P2, false), recLinks = starts === st0 + 1;
    check('#222 on (L3D-R03/R04): a program that does not link leaves this context classic (shader) for the rest of its generation (120 frames: no new link), the setting as chosen; a restored context (new generation, same state) links again and draws 3D',
        !f1 && fw === 'shader' && failKept && rec && recLinks, JSON.stringify({ f1, fw, failKept, rec, recLinks, starts, st0 }));
    const P3 = mkP();
    R._lmPixi = P3;
    const N0 = R.lm3dState().attempts, d0 = destroyed.length;
    shaderPlan.push(shadersMade + 1);
    let throws = 0;
    for (let i = 0; i < 120; i++) { frame(); dr._glSkinFrame++; if (!R._lm3dPrep(P3, false)) throws++; }
    const tried = R.lm3dState().attempts - N0;
    shaderPlan.length = 0;
    shaderPlan.push(shadersMade + 2);
    const P4 = { ...mkP(), text: true, textNone: {} } as L3P;
    R._lmPixi = P4;
    frame(); dr._glSkinFrame++;
    const partial = !R._lm3dPrep(P4, false) && P4.lm3d === null && destroyed.indexOf(P4.lm3d) < 0 && destroyed.length > d0;
    shaderPlan.length = 0;
    /* review L3D-R06: a failure at any step of the construction (each program, each shader, the nick's uniform group)
     * destroys everything made before it once (the programs too, the group's buffer) and nothing shared (the classic
     * jelly shader, the skin arrays, the atlas placeholder) */
    const j0 = { id: 'jelly', resources: { u_skinArray: {}, u_skinArray2: {} }, destroy(): void { destroyed.push(this); } };
    const r06: Record<string, boolean | string> = {};
    for (const [nm, plan, at] of [['body program', progPlan, 1], ['body shader', shaderPlan, 1], ['jelly program', progPlan, 2], ['jelly shader', shaderPlan, 2],
        ['food program', progPlan, 3], ['nick group', groupPlan, 1], ['nick program', progPlan, 4], ['nick shader', shaderPlan, 3]] as [string, number[], number][]) {
        const Pn = { ...mkP(), jelly: true, jellyFill: { mesh: { shader: j0 } }, jellyU: {}, foodProg: {}, text: true, textNone: {} } as L3P;
        R._lmPixi = Pn;
        const s0 = shadersAll.length, g0 = progsAll.length, u0 = groupsAll.length, e0 = destroyed.length;
        plan.push((plan === progPlan ? progsMade : plan === shaderPlan ? shadersMade : groupsMade) + at);
        frame(); dr._glSkinFrame++;
        const declined = !R._lm3dPrep(Pn, false) && Pn.lm3d === null;
        plan.length = 0;
        const owned = ([] as unknown[]).concat(shadersAll.slice(s0), progsAll.slice(g0), groupsAll.slice(u0).map((u) => u.buffer)), dd = destroyed.slice(e0);
        r06[nm] = declined && dd.length === owned.length && owned.every((o) => dd.filter((x) => x === o).length === 1) && dd.indexOf(j0) < 0 ||
            JSON.stringify({ declined, owned: owned.length, dd: dd.length });
    }
    check('#222 on (L3D-R06): a variant that fails at any construction step (body, jelly, food and nick programs, body, jelly and nick shaders, the nick\'s uniform group) destroys each program, shader and group buffer made before it exactly once and nothing shared',
        Object.keys(r06).length === 8 && Object.keys(r06).every((k) => r06[k] === true), JSON.stringify(r06));
    const startFail = dr._lmRawGlLinkStart;
    dr._lmRawGlLinkStart = (): object => null as unknown as object;
    const P5 = mkP(), lost = { v: true }, lostFn = dr._lmRawGlLost;
    dr._lmRawGlLost = (): boolean => lost.v;
    R._lmPixi = P5;
    frame(); dr._glSkinFrame++;
    const wLost = (R._lm3dPrep(P5, false), R.lm3dState().why), badLost = P5.lm3dBad;
    lost.v = false;
    const a5 = R.lm3dState().attempts;
    for (let i = 0; i < 120; i++) { frame(); dr._glSkinFrame++; R._lm3dPrep(P5, false); }
    const linkKept = R.lm3dState().why === 'shader' && P5.lm3dBad === dr._lmGlGen && R.lm3dState().attempts === a5 + 1;
    dr._lmRawGlLinkStart = startFail;
    dr._lmRawGlLost = lostFn;
    check('#222 on (L3D-R03): a variant PixiJS will not make is tried once a generation (120 frames: 1 try, classic), what was made of it is destroyed with its program; a lost context is passing (backend, kept for no generation); a link that cannot start is kept as a failure (1 try in 120 frames)',
        throws === 120 && tried === 1 && partial && wLost === 'backend' && badLost === undefined && linkKept, JSON.stringify({ throws, tried, partial, wLost, badLost, linkKept, d: destroyed.length - d0 }));
    /* review L3D-R04: the state's teardown (_lmPixiFreeOwnedDraws) destroys the variants and the classic
     * shaders they stand in for, the nick program, the orientation streams and the pending links, each once */
    const P6 = { ...mkP(), text: true, textNone: {} } as L3P;
    R._lmPixi = P6;
    const ug6 = groupsAll.length;
    linkState = 0;
    frame(); dr._glSkinFrame++;
    const P6x = P6 as L3P & { cellOri: L3Buf & { destroy?(): void; destroyed?: boolean }; jellyFill?: object; text?: boolean };
    R._lm3dPrep(P6, false);
    const S6 = P6.lm3d! as L3S & { links: { job: { prog: unknown } }[] | null; text?: unknown };
    const pend = ((S6.links || []) as { job: { prog: unknown } }[]).map((l) => l.job.prog), freed: unknown[] = [];
    const linkFree = dr._lmRawGlLinkFree;
    dr._lmRawGlLinkFree = (_gl: object, job: { prog: unknown }): void => { freed.push(job.prog); };
    let oriKills = 0, jOriKills = 0;
    P6x.cellOri.destroy = (): void => { oriKills++; };
    const jOri = { destroy: (): void => { jOriKills++; } };
    P6x.jellyFill = { mesh: { shader: null }, ori: jOri };
    const none = (): void => undefined;
    Object.assign(dr, { _lmPixiFreeOwnedDraws: IR['_lmPixiFreeOwnedDraws'], _lmGlSkinRelease: none, _lmPixiBridgeFree: none, _lmPixiCachesReset: none, _lmPixiInkOff: none, _lmPixiRemovedFiltersFree: none });
    const kd0 = destroyed.length;
    (dr as unknown as { _lmPixiFreeOwnedDraws(P: object): void })._lmPixiFreeOwnedDraws(P6);
    const killed = destroyed.slice(kd0);
    const teardown = P6.lm3d === null && P6x.cellOri === null && oriKills === 1 && jOriKills === 1 && freed.length === pend.length && pend.length === 2 &&
        killed.indexOf(S6.cell) >= 0 && killed.indexOf((S6.cell as L3Shader).glProgram) >= 0 && new Set(killed).size === killed.length &&
        groupsAll.length === ug6 + 1 && killed.indexOf(groupsAll[ug6]!.buffer) >= 0;
    dr._lmRawGlLinkFree = linkFree;
    check('#222 teardown (L3D-R04): the 3D variants, the classic shaders they stand in for and their programs are destroyed once each, the nick uniform group lets its buffer go (L3D-R06), the orientation streams once, the links still pending (the body and nick programs) let go, the state emptied',
        teardown, JSON.stringify({ lm3d: P6.lm3d, oriKills, jOriKills, freed: freed.length, pend: pend.length, killed: killed.length, uniq: new Set(killed).size }));
    R._lmPixi = P;
    /* the food program while the 3D programs draw only */
    const SF = P.lm3d as L3S & { food?: object | null }, fprog = { id: 'food3' };
    SF.food = fprog;
    SF.gen = dr._lmGlGen;
    ms['graphics3d'] = true;
    const fOn = R._lm3dFoodProg(P) === fprog;
    SF.links = [{}];
    const fLinking = R._lm3dFoodProg(P) === null;
    SF.links = null; SF.fail = true;
    const fFail = R._lm3dFoodProg(P) === null;
    SF.fail = false; ms['graphics3d'] = false;
    const fOff = R._lm3dFoodProg(P) === null;
    ms['graphics3d'] = true;
    const worldSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-world.js'), 'utf8');
    check('#222 food (stage 5): the food meshes and translucent runs take the 3D food program only while the 3D programs draw (on, linked, not failed); the classic shader is kept to go back to',
        fOn && fLinking && fFail && fOff && /Fd\.mesh\.shader = f3 \? Fd\.sh3 : Fd\.sh0;/.test(worldSrc) && /var shs = f3 && P\.foodSh3 \? P\.foodSh3 : P\.foodSh;/.test(worldSrc),
        JSON.stringify({ fOn, fLinking, fFail, fOff }));
    /* #252 L3D-R18: lm3dState().food says that some food list of the frame was drawn by the 3D food program. The real
     * drawPixiFood and _lmPixiFoodRuns of render-pixi-world.js: a translucent list Canvas2D draws instead (no AlphaFilter
     * here) leaves it false; an opaque list drawn sets it; a declined list after a drawn one does not take it back */
    {
        const wsb: Record<string, unknown> = { drawRender: {}, _lmMergeDescriptors: sb['_lmMergeDescriptors'] };
        wsb['window'] = wsb;
        vm.createContext(wsb);
        vm.runInContext(worldSrc, wsb, { filename: 'render-pixi-world.js' });
        class StubShader { constructor(public o: object) { } }
        wsb['PIXI'] = { Shader: StubShader };
        const W = wsb['drawRender'] as Record<string, unknown> & { drawPixiFood(l: unknown[]): boolean; _lm3dFoodF?: number };
        const Fd = { S: { n: 1, data: new Float32Array(7) }, mesh: { shader: { id: 'classic-food' }, visible: false }, geom: { instanceCount: 0 }, buf: { data: null, update: (): void => { } } };
        const FP = { food: [Fd], foodU: { uniforms: { u_viewCenter: [0, 0], u_viewScale: [0, 0], u_pad: 0, u_px: 0 }, update: (): void => { } }, canvas: { width: 1600 }, foodProg: { id: 'food2d' } };
        let tl = { tr: true, cols: [[1, 1, 1, 0.5]] };
        Object.assign(W, { _lmPixi: FP, scale: 1, camX: 0, camY: 0, canvasWidth: 1600, canvasHeight: 900, _lmFoodMain: true, _jellyFrameId: 41,
            _lmPixiActive: (): boolean => true, _lmFoodPrep: (): object => tl, _lmFoodFill: (): boolean => false, _lm3dFoodProg: (): object => fprog });
        const declined = W.drawPixiFood([1]);
        const stampDeclined = W._lm3dFoodF;
        tl = { tr: false, cols: [[1, 1, 1, 1]] };
        const drawn = W.drawPixiFood([1]);
        const stampDrawn = W._lm3dFoodF;
        tl = { tr: true, cols: [[1, 1, 1, 0.5]] };
        const declinedAfter = W.drawPixiFood([1]);
        const stampKept = W._lm3dFoodF;
        const f0 = dr._jellyFrameId;
        dr._jellyFrameId = 41;
        (R as unknown as { _lm3dFoodF?: number | undefined })._lm3dFoodF = stampDeclined;
        const stDeclined = R.lm3dState().food;
        (R as unknown as { _lm3dFoodF?: number | undefined })._lm3dFoodF = stampKept;
        const stKept = R.lm3dState().food;
        dr._jellyFrameId = f0;
        check('#252 L3D-R18: lm3dState().food is true only when a food list of the frame was drawn by the 3D food program: a translucent list Canvas2D draws instead (more than 32 colours or no AlphaFilter) does not count, an opaque list drawn does, a list declined after it does not take it back',
            declined === false && stampDeclined === undefined && stDeclined === false && drawn === true && stampDrawn === 41 && Fd.mesh.shader instanceof StubShader &&
            declinedAfter === false && stampKept === 41 && stKept === true,
            JSON.stringify({ declined, stampDeclined, stDeclined, drawn, stampDrawn, declinedAfter, stampKept, stKept }));
    }
    /* the nick printed on its ball */
    const atlas = { code: [5] };
    R._lmTextAtlas = atlas;
    const ent = (w: number, h: number, slot: boolean): object => ({ w: w, h: h, slot: slot ? { x: 3, y: 4, page: 0, freed: false } : null, atlas: atlas, premul: false });
    const nc = mk(14, 100);
    R._lm3dRoll(nc);
    upright(nc);
    move(nc, 1, 10, 0);
    R._lm3dNickN = 0;
    const n1 = R._lm3dNick(ent(100, 20, true), nc, 2, 30, 0.4);
    const d1 = Array.from(R._lm3dNickData!.slice(0, 15)).map((v) => Math.round(v * 1e6) / 1e6);
    const n2 = R._lm3dNick(ent(150, 20, true), nc, 2, 30, 0.4);
    const k2 = 86 / 112.5, d2 = R._lm3dNickData!.slice(15, 30);
    const n3 = R._lm3dNick(ent(400, 20, true), nc, 2, 30, 0.4), n4 = R._lm3dNick(ent(100, 20, false), nc, 2, 30, 0.4);
    frame();
    const n5 = R._lm3dNick(ent(100, 20, true), nc, 2, 30, 0.4);
    check('#222 nick: printed on the ball with its atlas texels and the ball\'s turn and radius; fitted onto the front (86% of the radius); a name that would print under half its size, one not in the atlas or a ball not rolled this frame stays upright',
        n1 && d1.slice(0, 11).join() === '10,0,75,15,2,0.4,3,4,100,20,5' && d1[14] === 100 && d1[12]! < 0 &&
        n2 && Math.abs(d2[2]! - 86) < 1e-4 && Math.abs(d2[3]! - 15 * k2) < 1e-4 && Math.abs(d2[4]! - 2 * k2) < 1e-4 &&
        !n3 && !n4 && !n5 && R._lm3dNickN === 2, JSON.stringify({ n1, d1, n2, n3, n4, n5, N: R._lm3dNickN }));
    /* review L3D-R07: the nick is printed on the drawn body. A jelly body (outline points in skin radii, skin radius 100):
     * the disc inside its outline (a diamond: 1 / sqrt 2 of the skin radius; the closing edge counts); a deep dent makes
     * a nick that no longer fits stand upright; a classic body pulsing (Expanding Land eat pulse) prints on the pulsed
     * radius; a nick near the fit limit does not flip every frame (printed again only from 0.56, kept down to 0.5) */
    const jelly = (c: L3Cell, pts: number[][], tr: number): void => {
        const dd = new Float32Array(11 * (pts.length + 1)), oo = new Float32Array(4 * (pts.length + 1));
        dd[2] = dd[3] = 0.5;
        pts.forEach((pt, i) => { dd[(i + 1) * 11 + 2] = 0.5 + pt[0]! / 2; dd[(i + 1) * 11 + 3] = 0.5 + pt[1]! / 2; });
        R._lm3dJellyPut(oo, 0, 0, pts.length + 1, c, true, false, dd, 11, tr);
    };
    const diamond = (k: number): number[][] => [[k, 0], [0, k], [-k, 0], [0, -k]];
    const nj = mk(15, 100);
    R._lm3dRoll(nj);
    upright(nj);
    move(nj, 1, 10, 0);
    jelly(nj, diamond(1), 100);
    R._lm3dNickN = 0;
    const jr = 100 / Math.SQRT2, kj = 0.86 * jr / 75;
    const j1 = R._lm3dNick(ent(100, 20, true), nj, 2, 30, 0.4), dj = R._lm3dNickData!.slice(0, 15);
    move(nj, 1, 10, 0);
    jelly(nj, diamond(0.4), 100);
    const j2 = R._lm3dNick(ent(100, 20, true), nj, 2, 30, 0.4);
    /* (the next frame drawn by the classic body mesh: the cell's own radius again) */
    move(nj, 1, 10, 0);
    const j3 = R._lm3dNick(ent(100, 20, true), nj, 2, 30, 0.4), dj3 = R._lm3dNickData!.slice(15, 30);
    const pc = mk(16, 100);
    R._lm3dRoll(pc);
    upright(pc);
    move(pc, 1, 10, 0);
    pc._eatPulseTime = Date.now();
    const pp1 = R._lm3dNick(ent(100, 20, true), pc, 2, 30, 0.4), dp = R._lm3dNickData!.slice(30, 45);
    pc._eatPulseTime = 0;
    /* hysteresis: a 216-wide nick fits at k 0.53 on a radius 100 ball */
    const hc = mk(17, 100);
    R._lm3dRoll(hc);
    upright(hc);
    move(hc, 1, 10, 0);
    const h1 = R._lm3dNick(ent(216, 20, true), hc, 2, 30, 0.4), h2 = R._lm3dNick(ent(100, 20, true), hc, 2, 30, 0.4), h3 = R._lm3dNick(ent(216, 20, true), hc, 2, 30, 0.4);
    const h4 = R._lm3dNick(ent(400, 20, true), hc, 2, 30, 0.4), h5 = R._lm3dNick(ent(216, 20, true), hc, 2, 30, 0.4);
    check('#222 nick (L3D-R07): printed on the drawn body: a jelly body\'s disc inside its outline (the radius and the fit), a deep dent stands a nick upright that no longer fits, a classic body frame its own radius, an eat pulse its pulsed radius; near the fit limit it does not flip every frame',
        j1 && Math.abs(dj[14]! - jr) < 1e-3 && Math.abs(dj[2]! - 75 * kj) < 1e-3 && Math.abs(dj[3]! - 15 * kj) < 1e-3 && nj._lm3d!.jf === nj._lm3d!.f - 1 &&
        !j2 && j3 && dj3[14] === 100 && pp1 && dp[14]! > 107 && dp[14]! <= 108 + 1e-6 &&
        !h1 && h2 && h3 && !h4 && !h5, JSON.stringify({ j1, r: dj[14], hw: dj[2], j2, j3, r3: dj3[14], pp1, rp: dp[14], h: [h1, h2, h3, h4, h5] }));
    /* #252 (Agent 7): a name cannot disappear on the material's back, turn upside down, or be emitted late above
     * another translucent cell: it falls through to the existing upright atlas route */
    {
        const rd = mk(252, 100);
        R._lm3dRoll(rd);
        const st = rd._lm3d!;
        const setQ = (x: number, y: number, z: number): void => { st.px = x; st.py = y; st.pz = z; st.s = false; st.np = false; };
        const testNick = (): boolean => R._lm3dNick(ent(100, 20, true), rd, 2, 30, 0.4);
        R._lm3dNickN = 0;
        setQ(0, 0, 0); const readable = testNick();
        setQ(0, 1, 0); const back = testNick();
        setQ(0, 0, 1); const upsideDown = testNick();
        setQ(0, Math.SQRT1_2, 0); const edge = testNick();
        setQ(0, 0, 0); R._lmPxOrdOn = true; const ordered = testNick(); R._lmPxOrdOn = false;
        const displaced = R._lm3dNick(ent(100, 20, true), rd, 200, 30, 0.4);
        check('#252 readable nickname admission: facing upright fits; back, upside down, grazing angle, ordered transparency and extreme offset keep the upright label',
            readable && !back && !upsideDown && !edge && !ordered && !displaced && R._lm3dNickN === 1,
            JSON.stringify({ readable, back, upsideDown, edge, ordered, displaced, queued: R._lm3dNickN }));
    }
    /* #252 3D-02: a jelly virus's fill carries -w and its spike height, count and pixel radius; no state */
    {
        const oldDs = sb['defaultSettings'], oldSp = ms['virusSpikes'];
        sb['defaultSettings'] = { textAlpha: 1, virusSpikesSize: 6, virusSpikesRatio: 0.46 };
        ms['virusSpikes'] = true;
        const vj = mk(7001, 100);
        vj.isVirus = true;
        const vo = new Float32Array(16), vd = new Float32Array(44);
        vd[2] = vd[3] = 0.5; vd[13] = 1; vd[14] = 0.5; vd[24] = 0.5; vd[25] = 1; vd[35] = 0; vd[36] = 0.5;
        R._lm3dJellyPut(vo, 0, 0, 4, vj, false, false, vd, 11, 100);
        const pxR = 100 * (dr.scale || 1);
        const okV = [0, 1, 2, 3].every((v) => vo[v * 4 + 3] === (v === 0 ? -1 : -2) && Math.abs(vo[v * 4]! - 0.06) < 1e-6 && vo[v * 4 + 1] === 45 && Math.abs(vo[v * 4 + 2]! - pxR) < 1e-3);
        ms['virusSpikes'] = false;
        R._lm3dJellyPut(vo, 0, 0, 4, vj, false, false, vd, 11, 100);
        const offV = vo[0] === 0 && vo[3] === -1 && vo[7] === -2;
        sb['defaultSettings'] = oldDs;
        if (oldSp === undefined) delete ms['virusSpikes']; else ms['virusSpikes'] = oldSp;
        check('#252 3D-02 jelly virus: its fill vertices carry -(1 + original membrane fraction) with the spike height in radii, the outline\'s spike count and the radius in device pixels; spikes off: height 0; no roll state',
            okV && offV && vj._lm3d === undefined, Array.from(vo).join());
        // Use the real perimeter/fill/band writers; all three render-only paths consume
        // the same sampled points, without mutating the world-owned perimeter.
        {
            const oldSettings = sb['defaultSettings'], oldSpikes = ms['virusSpikes'], oldScale = dr.scale;
            sb['defaultSettings'] = { textAlpha: 1, virusSpikesSize: 20, virusSpikesRatio: 0.46 };
            ms['virusSpikes'] = true;
            dr.scale = 1;
            const n = 96, raw = new Float64Array(n * 3);
            const vc = Object.assign(mk(7003, 100), { isVirus: true, points: Array.from({ length: n }, (_, i) => ({ i })) });
            for (let i = 0; i < n; i++) {
                const a = i * Math.PI * 2 / n;
                const r = 100 + 12 * Math.sin(3 * a) + (i % 2 ? -3 : 3);
                raw[3 * i] = vc.x + r * Math.cos(a); raw[3 * i + 1] = vc.y + r * Math.sin(a); raw[3 * i + 2] = r;
            }
            const original = raw.slice();
            const p = R._lm3dJellyVirusContour(vc, raw);
            const pooled = !!p && R._lm3dJellyVirusContour(vc, raw) === p;
            const shrunk = !!p && Array.from({ length: n }, (_, i) => p[3 * i + 2]!).some(r => r < 0.95);
            const geometry = !!p && Array.from({ length: n }, (_, i) => {
                const k = 3 * i, r = p[k + 2]!;
                return r >= 0.8 - 1e-10 && r <= 1 && Math.abs(p[k]! - vc.x - (raw[k]! - vc.x) * r) < 1e-10 &&
                    Math.abs(p[k + 1]! - vc.y - (raw[k + 1]! - vc.y) * r) < 1e-10;
            }).every(Boolean) && raw.every((v, i) => v === original[i]);
            const P = R as unknown as {
                glJellyVertexData: Float32Array; glJellyStrokeVertexData: Float32Array; glJellyStride: number; glJellyStrokeStride: number;
                _glJellyVertexCount: number; _glJellyStrokeVertexCount: number; _glJellyOffX: number; _glJellyOffY: number;
                _lmJellyWriteFill(c: L3Cell, p: Float64Array, tr: number, rgb: number[], a: number, layer: number, sa: number, z: number): number;
                writeWebGLJellyStrokeBand(c: L3Cell, p: Float64Array, inner: number, outer: number, r: number, g: number, b: number, ia: number, oa: number, z: number, toFill?: boolean, ready?: boolean, lit?: number): number;
            };
            let aligned = false, lighting = false, clamped = false;
            if (p) {
                P.glJellyVertexData = new Float32Array((n + 1) * 11); P.glJellyStrokeVertexData = new Float32Array(n * 6 * 7);
                P.glJellyStride = 11; P.glJellyStrokeStride = 7; P._glJellyVertexCount = P._glJellyStrokeVertexCount = 0;
                P._glJellyOffX = 0; P._glJellyOffY = 0;
                P._lmJellyWriteFill(vc, p, 120, [0.2, 0.8, 0.2], 0.3, -1, 0, 0.2);
                const o = new Float32Array((n + 1) * 4);
                R._lm3dJellyPut(o, 0, 0, n + 1, vc, false, false, P.glJellyVertexData, 11, 120, p);
                P._glJellyOffX = 5; P._glJellyOffY = 3;
                P.writeWebGLJellyStrokeBand(vc, p, 2, 10, 0, 0, 1, 0.45, 0, 0.21);
                P._glJellyOffX = 0; P._glJellyOffY = 0;
                P.writeWebGLJellyStrokeBand(vc, p, -2, 2, 1, 0, 0, 1, 1, 0.2, false, true, 0.35);
                const fd = P.glJellyVertexData, sd = P.glJellyStrokeVertexData;
                aligned = P._glJellyVertexCount === n + 1 && P._glJellyStrokeVertexCount === 4 * n &&
                    Array.from({ length: n }, (_, i) => {
                        const f = (i + 1) * 11, b = (2 * n + 2 * i) * 7, g = 2 * i * 7;
                        return Math.abs((sd[b]! + sd[b + 7]!) / 2 - fd[f]!) < 2e-5 &&
                            Math.abs((sd[b + 1]! + sd[b + 8]!) / 2 - fd[f + 1]!) < 2e-5 &&
                            Math.abs(sd[g]! - sd[b + 7]! - 5) < 2e-5 && Math.abs(sd[g + 1]! - sd[b + 8]! - 3) < 2e-5 &&
                            Math.abs(fd[f + 7]! - 0.3) < 1e-6 && sd[b + 5] === 1 && sd[g + 12] === 0;
                    }).every(Boolean);
                lighting = o[3] === -1 && Array.from({ length: n }, (_, i) =>
                    Math.abs(o[(i + 1) * 4 + 3]! + 1 + p[3 * i + 2]!) < 1e-6).every(Boolean);
                P.writeWebGLJellyStrokeBand(vc, p, -200, 2, 1, 0, 0, 1, 1, 0.2, false, true, 0.35);
                clamped = Array.from({ length: n }, (_, i) => {
                    const b = (4 * n + 2 * i) * 7;
                    return Math.abs(sd[b]! - vc.x) < 3e-5 && Math.abs(sd[b + 1]! - vc.y) < 3e-5;
                }).every(Boolean);
            }
            dr.scale = 0.2;
            const low = R._lm3dJellyVirusContour(vc, raw) === null;
            ms['virusSpikes'] = false; dr.scale = 1;
            const off = R._lm3dJellyVirusContour(vc, raw) === null;
            sb['defaultSettings'] = oldSettings; dr.scale = oldScale;
            if (oldSpikes === undefined) delete ms['virusSpikes']; else ms['virusSpikes'] = oldSpikes;
            check('#252 Jelly projection: actual deformed fan, stroke and shifted glow share one pooled sampled perimeter; original points, vivid alpha, low detail and spikes-off preserved; thick inner bands stop at centre',
                pooled && shrunk && geometry && aligned && lighting && clamped && low && off,
                JSON.stringify({ pooled, shrunk, geometry, aligned, lighting, clamped, low, off }));
        }
        const ej = mk(7002, 20), eo = new Float32Array(4);
        ej.isEjected = true;
        R._lm3dPut4(eo, 0, ej, true, false);
        check('#252 3D-03 ejected mass: a lit ball with no turn and no roll state (no art to roll)', eo.join() === '0,0,0,1' && ej._lm3d === undefined, eo.join());
    }
    ms['graphics3d'] = false;
}
/* #253 RES-09: an adoption resets the text caches once. _lmPixiAdopt runs _lmPixiCachesReset and then
 * _lmPixiBuild, whose label layer (_lmPixiTextBuild) is made in the same context generation with no
 * text resource made in between: it does not reset them a second time */
function textResetChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const made: string[] = [];
    class Px { constructor(public o?: unknown) { made.push('px'); } addChild(): void { } }
    const doc = { createElement: (): object => ({ getContext: (): object => ({}) }) };
    const tsb: Record<string, unknown> = {
        drawRender: {}, document: doc, WeakMap, Map, Float32Array,
        _lmMergeDescriptors: (t: object, s: object) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
        PIXI: { GlProgram: Px, Buffer: Px, BufferUsage: { VERTEX: 1 }, TextureSource: Px, RenderContainer: Px, Container: Px }
    };
    tsb['window'] = tsb;
    vm.createContext(tsb);
    for (const f of ['render-pixi-init.js', 'render-pixi-text.js']) vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', f), 'utf8'), tsb, { filename: f });
    const R = tsb['drawRender'] as Record<string, unknown> & { _lmPixiCachesReset(): void; _lmPixiTextBuild(P: object): void };
    let resets = 0;
    const P = { layers: { text: new Px() } };
    Object.assign(R, {
        _lmPixi: P, _lmPixiTextReset: (): void => { resets++; },
        _lmGlslTextAtlas: (): object => ({ vs: '', fs: '' }), _lmGlslTextOwn: (): object => ({ vs: '', fs: '' })
    });
    R._lmPixiCachesReset();
    R._lmPixiTextBuild(P);
    check('#253 RES-09 adoption: the text caches are reset once (the cache reset of the adoption), the label layer is built after it (text on, its pool made)',
        resets === 1 && (P as { text?: boolean }).text === true && made.length > 0, 'resets ' + resets);
}
function frameClockChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const clk = { perf: 0, wall: 0 };
    const LM = { cells: [] as FcCell[], playerCells: [], viewX: 100, viewY: 100, time: 0, updateMultiboxUnitPositions(): void { }, getCursorPosition(): void { }, sortCells(): void { }, compareCells(): void { } };
    const dr = { camX: 0, camY: 0, scale: 1, canvasWidth: 800, canvasHeight: 600, _lmRafTs: 0, _lmGlFrameStart(): void { }, _lmFrameHours(): void { }, _lmSkinSheetClock(): void { }, getMultiboxFrame: (): null => null, setScale(): void { } };
    const sb: Record<string, unknown> = {
        legendmod: LM, application: {}, drawRender: dr, defaultmapsettings: { animation: 1000 },
        _lmMergeDescriptors: (t: object, s: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
        performance: { now: (): number => clk.perf }, Date: { now: (): number => clk.wall },
        document: { getElementById: (): null => null }, lmMbFrameHide(): void { }, lmDlSync(): void { },
        ogarbasicassembly: function (): void { }
    };
    sb['window'] = sb;
    vm.createContext(sb);
    /* the coordinate converter (lmCoords): setView's World Spectate pan clamp (#253 ROOT-A09-04) */
    testHelpers.loadCoordSpaces(sb);
    for (const f of ['world/frame-step.js', 'world/cell-motion.js', 'render/render-frame.js']) {
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', f), 'utf8'), sb, { filename: f });
    }
    const V = dr as unknown as FcView, L = LM as unknown as FcLm;
    const Cell = sb['ogarbasicassembly'] as new () => FcCell;
    const cell = (x: number, at: number): FcCell => Object.assign(new Cell(), { x: x, y: 0, size: 50, startX: x, startY: 0, startSize: 50, targetX: x + 1200, targetY: 0, targetSize: 50, updateTime: at, time: at, removed: false });
    /* one frame: the refresh's timestamp ts, its callback started lag ms later; the wall clock is the
     * performance clock plus off, in whole ms as Date.now() gives it */
    const OFF = 1.7e12 + 0.4;
    const frame = (ts: number, lag: number, off?: number): void => {
        clk.perf = ts + lag;
        clk.wall = Math.floor(clk.perf + (off === undefined ? OFF : off));
        V._lmRafTs = ts;
        V.renderFrame();
    };
    const spread = (a: number[]): number => Math.max(...a) - Math.min(...a);
    const steps = (a: number[]): number[] => a.slice(1).map((v, i) => v - a[i]!);
    /* 60 Hz refreshes (16.667 ms apart) whose callbacks start 1.2 .. 12 ms late */
    const lags = [1.5, 9, 2.5, 12, 1.2, 7, 3, 10, 2, 8];
    const c = cell(0, Math.floor(1000 + OFF) - 5);
    L.cells = [c];
    const xs: number[] = [], moveTs: number[] = [], fs2: number[] = [], walls: number[] = [];
    let ahead = false;
    lags.forEach((lag, k) => {
        frame(1000 + k * 16.667, lag);
        xs.push(c.x); moveTs.push(L._lmMoveT!); walls.push(L.time); fs2.push(V._lmFrameF);
        if (!(L._lmMoveT! <= L.time)) ahead = true;
    });
    const xSteps = steps(xs), tSteps = steps(moveTs);
    check('frame clock: evenly spaced refreshes with uneven callback starts give even cell steps (spread ' + spread(xSteps).toFixed(4) + ' units, each ~20)',
        spread(xSteps) < 0.01 && Math.abs(xSteps[0]! - 20.0004) < 0.01, 'x ' + xs.map((v) => v.toFixed(3)).join(' '));
    check('frame clock: even camera steps (setView frame factor ' + fs2.slice(1).map((v) => v.toFixed(3)).join(' ') + ')',
        spread(fs2.slice(1)) < 1e-6 && Math.abs(fs2[1]! - 1) < 1e-6);
    check('frame clock: the cells\' time never goes backwards and is never past the frame\'s Date.now()',
        !ahead && tSteps.every((d) => d >= 0) && L.time === walls[walls.length - 1], 'steps ' + tSteps.join(' '));
    /* a callback right at its refresh with Date.now() 1 ms behind the kept offset (within its 2 ms): clamped to Date.now() */
    const ts10 = 1000 + 10 * 16.667, o = (dr as { _lmClockOff?: number })._lmClockOff!;
    clk.perf = ts10; clk.wall = Math.floor(ts10 + o) - 1; V._lmRafTs = ts10;
    V.renderFrame();
    check('frame clock: a mapped time past Date.now() is clamped to it', L._lmMoveT === L.time && L._lmMoveT > moveTs[moveTs.length - 1]!);
    /* the wall clock steps 50 ms forward (a clock correction): the offset is taken again, still not past it */
    const t0 = L._lmMoveT!;
    frame(1000 + 11 * 16.667, 2, OFF + 50);
    check('frame clock: after a wall clock step the offset is taken again (no step back, not past Date.now())', L._lmMoveT! > t0 && L._lmMoveT! <= L.time && L.time - L._lmMoveT! < 3);
    /* a packet handled after the refresh began (stamped later than the frame's time): its cell starts at its first place */
    const late = cell(500, 0);
    L.cells = [late];
    clk.perf = 1000 + 12 * 16.667 + 6; clk.wall = Math.floor(clk.perf + OFF + 50);
    late.updateTime = late.time = clk.wall;
    V._lmRafTs = 1000 + 12 * 16.667;
    V.renderFrame();
    check('frame clock: a packet stamped after the refresh began starts from its first place (delay clamped, no step back)', late.x === 500 && L._lmMoveT! < late.updateTime);
    /* no usable timestamp: the frame is timed by its start, as before */
    const fallback = (what: string, ts: number | null): void => {
        const fc = cell(0, 0);
        L.cells = [fc];
        clk.perf += 20; clk.wall = Math.floor(clk.perf + OFF + 50);
        fc.updateTime = fc.time = clk.wall - 300;
        if (ts !== null) V._lmRafTs = ts;
        const prevView = V._lmViewT!;
        V.renderFrame();
        const oldX = 1200 * Math.min(1, (L.time - fc.updateTime) / 1000);
        check('frame clock: ' + what + ': the cells move to Date.now() and the camera to the frame\'s start (as before)',
            L.time === clk.wall && fc.x === oldX && V._lmViewT === V.renderStarted && V.renderStarted === clk.perf &&
            Math.abs(V._lmFrameF - Math.min(100, clk.perf - prevView) / 16.667) < 1e-9, 'x ' + fc.x + ' want ' + oldX);
    };
    fallback('no timestamp (a direct render() call)', 0);
    frame(clk.perf + 10, 2, OFF + 50);
    fallback('the same timestamp again (renderFrame without a new refresh)', null);
    V._lmRafTs = clk.perf + 20 + 5;
    fallback('a timestamp later than the performance clock (another clock)', null);
    fallback('a timestamp more than 250 ms old', clk.perf + 20 - 300);
    /* #142: packets handled after the refresh began and before its callback (the packets that delay
     * the callback are), every second frame: each takes the start from where the last frame drew the
     * cell (as the packet handlers do) with a stamp later than the frame's time. The glide starts at
     * the last frame's time, so every frame takes the same step (with the stamp: a zero step in each
     * packet's frame and a short one after it) */
    const pc = cell(0, 0), OFF2 = OFF + 50, pt0 = clk.perf + 50, pxs: number[] = [];
    pc.targetX = 0;
    L.cells = [pc];
    for (let k = 0; k <= 12; k++) {
        const ts = pt0 + k * 16.667;
        if (k % 2 === 1) {
            clk.perf = ts + 2; clk.wall = Math.floor(clk.perf + OFF2);
            pc.startX = pc.x; pc.startY = pc.y; pc.startSize = pc.size;
            pc.targetX = pc.x + 400; pc.updateTime = pc.time = clk.wall;
        }
        frame(ts, 8, OFF2);
        pxs.push(pc.x);
    }
    const pSteps = steps(pxs);
    check('frame clock: a packet handled after the refresh began moves its cell in that frame too (even steps, no zero step)',
        pSteps.every((d) => Math.abs(d - 6.6668) < 0.01), 'steps ' + pSteps.map((v) => v.toFixed(3)).join(' '));
    suckRateChecks(check, sb, L, cell);
    /* #233 DLM-09: the frame after a stall of over 1 s (a hidden tab) snaps the camera onto this frame's target. It
     * snapped to the server's view (viewX), so World Spectate, whose mouse pan is added to it, jumped back to the
     * unpanned centre and glided ~2 s back to where the player had panned to. */
    const ws = LM as unknown as Record<string, unknown>;
    Object.assign(ws, { _isWorldSpectating: true, isLegendWorld: true, play: false, _worldSpecPanX: 3000, _worldSpecPanY: 0, clientX: 400, clientY: 300 });
    L.cells = [];
    dr.camX = 100; dr.camY = 100;
    const wsT = clk.perf + 50;
    frame(wsT, 2, OFF2);
    const glideX = dr.camX;
    frame(wsT + 2000, 2, OFF2);
    const snapX = dr.camX;
    frame(wsT + 2000 + 16.667, 2, OFF2);
    check('camera: the frame after a stall goes straight to its target, World Spectate\'s pan included (' + glideX.toFixed(1) + ' after a normal frame, ' +
        snapX.toFixed(1) + ' after the stall, target 3100)', glideX > 100 && glideX < 1000 && snapX === 3100 && dr.camX === 3100 && dr.camY === 100,
        'glide ' + glideX + ' snap ' + snapX + ' next ' + dr.camX);
    /* a tab return (render-2d-overlays _lmResumeCam: the cells snapped, _lmRenderAt reset, so no stall is seen) puts the
     * camera on viewX and asks the next frame to snap: that frame lands on the panned target too, the one after glides */
    const dw = dr as unknown as { _lmCamSnap?: boolean };
    dr.camX = 100;
    dw._lmCamSnap = true;
    frame(wsT + 2000 + 33.333, 2, OFF2);
    const resumeX = dr.camX, flagLeft = Reflect.get(dw, '_lmCamSnap') as boolean | undefined;
    ws['_worldSpecPanX'] = 0;
    frame(wsT + 2000 + 50, 2, OFF2);
    check('camera: a tab return\'s snap request lands the next frame on its target (World Spectate pan included) once; the frame after glides',
        resumeX === 3100 && flagLeft === false && dr.camX > 100 && dr.camX < 3100, 'resume ' + resumeX + ' flag ' + flagLeft + ' next ' + dr.camX);
    Object.assign(ws, { _isWorldSpectating: false, isLegendWorld: false, _worldSpecPanX: 0 });
}
/* #233 "Camera smoothness" (owner 2026-12-14: "make the camera slider"): the playing camera's glide on the real setView.
 * The setting multiplies the glide's time constant: 1 (the default) is bit-identical to the old 1 - (1/3)^f, 0 goes
 * straight to the target, 10 glides ten times as long; alike at 60/144/240 Hz. The stall snap, a jump over 1500, the
 * Multibox switch jump, the spectate glide and the replay's recorded camera keep their rules. */
function cameraSmoothnessChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const clk = { perf: 0 };
    const LM: Record<string, unknown> = { playerCells: [{}], viewX: 1000, viewY: 0, calculatePlayerMassAndPosition(): void { }, updateMultiboxUnitPositions(): void { } };
    const dr: Record<string, unknown> & { camX: number; camY: number; _lmViewT?: number | undefined; _lmCamUnit?: number | undefined; _lmRecCamX?: number | undefined; setView(at?: number, snap?: boolean): void } =
        { camX: 0, camY: 0, scale: 1, canvasWidth: 800, canvasHeight: 600, getMultiboxFrame: (): null => null, setScale(): void { }, setView(): void { } };
    const ms: Record<string, unknown> = { cameraSmoothLerp: true };
    const sb: Record<string, unknown> = {
        legendmod: LM, application: {}, drawRender: dr, defaultmapsettings: ms,
        _lmMergeDescriptors: (t: object, s: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s)),
        performance: { now: (): number => clk.perf }
    };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-frame.js'), 'utf8'), sb, { filename: 'render-frame.js' });
    /* frames every 1000 / hz ms for dur ms from the camera at 0 toward 1000; the setting s (undefined: not set) */
    const run = (s: unknown, hz: number, dur: number, cells = true): number => {
        ms['cameraSmoothness'] = s;
        LM['playerCells'] = cells ? [{}] : [];
        dr.camX = 0; dr.camY = 0; dr._lmViewT = 0; dr._lmCamUnit = 0;
        for (let k = 1; k * 1000 / hz <= dur + 1e-6; k++) dr.setView(k * 1000 / hz);
        return dr.camX;
    };
    /* the old glide, as the source had it before the setting */
    const old = (hz: number, dur: number): number => {
        let x = 0, prev = 0;
        for (let k = 1; k * 1000 / hz <= dur + 1e-6; k++) {
            const now = k * 1000 / hz, dt = Math.min(100, Math.max(0, now - prev));
            prev = now;
            x += (1000 - x) * (1 - Math.pow(1 / 3, dt / 16.667));
        }
        return x;
    };
    const END = 1000 / 12; /* 83.3 ms: a whole number of frames at 60, 144 and 240 Hz */
    const defOk = [60, 144, 240].every((hz) => run(1, hz, END) === old(hz, END) && run(undefined, hz, END) === old(hz, END));
    check('camera smoothness: the default (1, or not set) is bit-identical to the old glide at 60, 144 and 240 Hz (' + run(1, 60, END) + ')', defOk,
        [60, 144, 240].map((hz) => run(1, hz, END) + '/' + old(hz, END)).join(' '));
    const bad = ['x', -1, 11, NaN, null].every((v) => run(v, 60, END) === old(60, END));
    check('camera smoothness: a value off the schema range (text, -1, 11, NaN, null) glides as the default', bad);
    const inst = run(0, 60, 1000 / 60), inst144 = run(0, 144, 1000 / 144), one = run(1, 60, 1000 / 60), ten = run(10, 60, 1000 / 60);
    const tenWant = 1000 * (1 - Math.pow(1 / 3, (1000 / 60) / 16.667 / 10));
    check('camera smoothness: 0 lands on the target in one frame; 10 takes a tenth of the default\'s time-constant step (' + ten.toFixed(2) + ' vs ' + one.toFixed(2) + ')',
        inst === 1000 && inst144 === 1000 && Math.abs(ten - tenWant) < 1e-9 && ten < one && one < 1000, [inst, inst144, one, ten].join());
    const rates = [0.5, 3, 10].map((s) => [60, 144, 240].map((hz) => run(s, hz, END)));
    const rateOk = rates.every((r) => Math.max(...r) - Math.min(...r) < 1e-6);
    check('camera smoothness: alike at 60, 144 and 240 Hz at 0.5, 3 and 10 (spread < 1e-6 units)', rateOk, JSON.stringify(rates));
    /* the snaps and the other cameras */
    ms['cameraSmoothness'] = 10;
    LM['playerCells'] = [{}];
    dr.camX = 0; dr._lmViewT = 0; dr._lmCamUnit = 0;
    dr.setView(16.667, true);
    const stallSnap = dr.camX;
    dr.camX = 0; LM['viewX'] = 5000; dr.setView(33.334);
    const farJump = dr.camX;
    LM['viewX'] = 1000;
    dr.camX = 0; dr._lmCamUnit = 1; ms['cameraSmoothLerp'] = false; dr.setView(50);
    const mbJump = dr.camX;
    ms['cameraSmoothLerp'] = true;
    const spec10 = run(10, 60, 1000 / 60, false), spec1 = run(1, 60, 1000 / 60, false);
    sb['_lmEvReplayOn'] = true;
    dr._lmRecCamX = 0; dr['_lmRecCamY'] = 0;
    run(4, 60, END);
    const recSame = dr._lmRecCamX === dr.camX && dr.camX > 0 && dr.camX < 1000;
    sb['_lmEvReplayOn'] = false;
    check('camera smoothness 10: the stall/tab-return snap, a jump over 1500 and the Multibox switch jump ("Smooth multibox camera lerp" off) still land at once; the spectate glide is unchanged; the replay\'s recorded camera glides with the live one',
        stallSnap === 1000 && farJump === 5000 && mbJump === 1000 && spec10 === spec1 && spec1 > 0 && spec1 < 1000 && recSame,
        JSON.stringify({ stallSnap, farJump, mbJump, spec10, spec1, rec: dr._lmRecCamX, cam: dr.camX }));
}
/* #233 DLM-10: "Suck animation" (on by default) eases the size by min(1, t / 800) of its gap per 60 fps frame (t: since
 * the glide began). It took that step once per drawn frame, so the size closed its gap faster the higher the refresh
 * rate and a long frame took a short frame's step. Now each frame takes its share of a 60 fps frame: the same steps as
 * before at 60 fps, the same curve at 144 and 240 Hz and under uneven frames, and no step for a second move in a frame. */
function suckRateChecks(check: (name: string, ok: boolean, info?: string) => void, sb: Record<string, unknown>, L: FcLm,
    cell: (x: number, at: number) => FcCell): void {
    const dms = sb['defaultmapsettings'] as Record<string, unknown>, prevAnim = dms['animation'];
    dms['suckAnimation'] = true;
    dms['animation'] = 120;
    const T0 = 5e6, END = 1000 / 12; /* 83.3 ms: a frame time of all three rates */
    /* the frame times after the packet at T0 (offsets; the cell was drawn on the same rhythm before it) */
    const grid = (hz: number): number[] => { const o: number[] = []; for (let k = -12; k * 1000 / hz <= END + 1e-6; k++) o.push(k * 1000 / hz); return o; };
    /* uneven frames (8 .. 30 ms) that also end at END */
    const uneven = [-50, -25, -10, 0, 10, 40, 45.3333, 70.3333, END];
    /* the size at the last frame of a 100 -> 200 change; old: the step before (min(1, t / 800) once per frame) */
    const run = (offs: number[], old?: boolean, twice?: boolean): number => {
        const c = cell(0, T0 - 1000);
        c.size = c.startSize = c.targetSize = 100;
        c.targetX = c.startX = c.x = 0;
        let s = 100;
        for (const o of offs) {
            if (o > 0 && c.targetSize !== 200) { c.startSize = c.size; c.targetSize = 200; c.updateTime = c.time = T0; }
            if (old) { if (o > 0) s += (200 - s) * Math.min(1, o / 800); continue; }
            L.time = L._lmMoveT = T0 + o;
            c.moveCell();
            if (twice) c.moveCell();
        }
        return old ? s : c.size;
    };
    const hz60 = run(grid(60)), hz144 = run(grid(144)), hz240 = run(grid(240)), unev = run(uneven);
    const o60 = run(grid(60), true), o144 = run(grid(144), true), o240 = run(grid(240), true), oUnev = run(uneven, true);
    const spread = (a: number[]): number => Math.max(...a) - Math.min(...a);
    const sNew = spread([hz60, hz144, hz240, unev]), sOld = spread([o60, o144, o240, oUnev]);
    const info = 'new 60/144/240 Hz/uneven ' + [hz60, hz144, hz240, unev].map((v) => v.toFixed(3)).join(' ') +
        ', before ' + [o60, o144, o240, oUnev].map((v) => v.toFixed(3)).join(' ');
    check('suck animation: 60 fps takes the same steps as before (' + hz60.toFixed(4) + ' at 83 ms, before ' + o60.toFixed(4) + ')',
        Math.abs(hz60 - o60) < 1e-3, info);
    check('suck animation: about the same size at 60, 144, 240 Hz and uneven frames (83 ms into a 100-unit change: spread ' +
        sNew.toFixed(2) + ' units, before ' + sOld.toFixed(2) + ')', sNew < 1 && sOld > 5, info);
    check('suck animation: a second move in the same frame takes no second step', Math.abs(run(grid(60), false, true) - hz60) < 1e-9);
    dms['suckAnimation'] = false;
    dms['animation'] = prevAnim;
}

/* #142: the teams pie of a GPU frame is a PixiJS sprite of its own canvas over the overlay, not drawn on the
 * full-screen overlay, which was uploaded every Teams frame for it. The real _lmFrameTopOverlay, _lmPixiOverlay,
 * _lmPixiPie and _lmFrameOverlayOut (render-frame-layers.js) on fake PixiJS bridges and canvases. */
interface PieFake { x: number; y: number; width: number; height: number; visible: boolean }
interface PieBridge { canvas: object; src: { update(): void }; tex: object; sprite: PieFake; w: number; h: number; rev?: number | undefined }
interface PieCanvas { width: number; height: number; _lmDrawn: number; _failed: boolean }
interface PieR {
    canvasWidth: number; canvasHeight: number; pieChart: PieCanvas; _lmPiePx?: boolean; _lmOvPend?: boolean;
    overlayCanvas: { width: number; height: number; style: { display: string }; getContext(): object };
    ctx: object;
    _lmFrameTopOverlay(pieOnOverlay: boolean): void;
    _lmPixiOverlay(P: { layers: { top: object }; overlay?: PieBridge | null; pie?: PieBridge | null }): void;
    _lmPixiOverlayFree(P: object): void;
    _lmFrameOverlayOut(force?: boolean): void;
}
function pieSpriteChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const code = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-frame-layers.js'), 'utf8').replace(/\r\n/g, '\n'), 'render-frame-layers.js');
    const body = ['_lmFrameTopOverlay', '_lmPixiOverlay', '_lmPixiOverlayFade', '_lmPixiPie', '_lmPixiOverlayFree', '_lmFrameOverlayOut'].map((n) => code.symbol(n)).join(',\n');
    const run = (o: { active: boolean; death?: boolean }) => {
        const n = { make: 0, free: 0, pieUp: 0, ovSync: 0, ovDraw: 0, mainDraw: [] as number[][] };
        const ovCtx = { globalAlpha: 1, setTransform() { }, clearRect() { }, save() { }, restore() { }, drawImage(img: unknown) { if (img === R.pieChart) n.ovDraw++; } };
        const mainCtx = { canvas: { width: 1600, height: 900 }, globalAlpha: 1, globalCompositeOperation: '', fillStyle: '', save() { }, restore() { }, setTransform() { }, translate() { }, rotate() { }, scale() { }, fillRect() { },
            drawImage(img: unknown, ...a: number[]) { if (img === R.pieChart) n.mainDraw.push(a); } };
        const death = o.death ? { active: true, startTime: 1000, duration: 1000, targetX: 0, targetY: 0, pieces: [], particles: [] } : null;
        const make = new Function('window', 'Date', '_elDeathVisual', '_drawExpandingLandDeathSnapshotCell', '_getParticleBlob', '_lmPieX', 'return ({' + body + '});') as (...a: unknown[]) => PieR;
        const R: PieR = Object.assign(make({ innerWidth: 1600, innerHeight: 900 }, { now: () => 1500 }, death, () => undefined, () => 'blob', (x: number) => x), {
            canvasWidth: 1600, canvasHeight: 900, ctx: mainCtx,
            pieChart: { width: 200, height: 240, _lmDrawn: 1, _failed: false },
            overlayCanvas: { width: 1600, height: 900, style: { display: 'none' }, getContext: () => ovCtx },
            _lmFitOverlay() { }, _lmPixiActive: () => o.active,
            _lmPixiBridge(c: { width: number; height: number }): PieBridge {
                n.make++;
                const B: PieBridge = { canvas: c, src: { update() { if (c === R.pieChart) n.pieUp++; } }, tex: {}, sprite: { x: 0, y: 0, width: 0, height: 0, visible: true }, w: c.width, h: c.height };
                return B;
            },
            _lmPixiBridgeSync() { n.ovSync++; },
            _lmPixiBridgeFree(B: PieBridge | null) { if (B) n.free++; }
        });
        const kids: unknown[] = [];
        const top = { visible: false, rotation: 0, scale: { x: 1, set() { } }, pivot: { set() { } }, position: { set() { } }, children: kids,
            addChild(s: unknown) { kids.push(s); }, getChildIndex(s: unknown) { return kids.indexOf(s); },
            setChildIndex(s: unknown, i: number) { kids.splice(kids.indexOf(s), 1); kids.splice(i, 0, s); } };
        const P: { layers: { top: typeof top }; overlay?: PieBridge | null; pie?: PieBridge | null } = { layers: { top: top } };
        const frame = (): void => { R._lmFrameTopOverlay(true); R._lmFrameOverlayOut(); R._lmPixiOverlay(P); };
        return { R, P, n, top, frame };
    };
    /* five PixiJS Teams frames, a redraw of the pie, a new size */
    const a = run({ active: true });
    for (let i = 0; i < 5; i++) a.frame();
    const sp = a.P.pie && a.P.pie.sprite;
    check('Teams pie, 5 PixiJS frames: a sprite of the pie canvas over the overlay (made once, never uploaded again), at its overlay place; the overlay neither shown nor uploaded; the pie pending for a present that fails (#142)',
        a.n.make === 1 && a.n.pieUp === 0 && a.n.ovSync === 0 && a.n.ovDraw === 0 && a.R.overlayCanvas.style.display === 'none' && !a.P.overlay && a.top.visible &&
        !!sp && sp.visible && sp.x === 1390 && sp.y === 10 && sp.width === 200 && sp.height === 240 && a.R._lmOvPend === true,
        JSON.stringify({ n: a.n, display: a.R.overlayCanvas.style.display, sp, top: a.top.visible }));
    a.R.pieChart._lmDrawn = 2;
    a.frame(); a.frame();
    check('Teams pie redrawn by drawPieChart: its texture uploaded once', a.n.pieUp === 1 && a.n.make === 1, JSON.stringify(a.n));
    a.R.pieChart.width = 150;
    a.frame();
    check('Teams pie of a new size: its sprite made again (the old one let go) at the new place', a.n.make === 2 && a.n.free === 1 && !!a.P.pie && a.P.pie.sprite.x === 1440 && a.P.pie.sprite.width === 150, JSON.stringify(a.n));
    /* overlay marks in a later frame: the overlay sprite made after the pie's, the pie kept over it */
    a.R.overlayCanvas.style.display = 'block';
    a.R._lmPixiOverlay(a.P);
    const kids = a.top.children;
    check('Teams pie with overlay marks: the overlay uploaded, the pie sprite over it', a.n.ovSync === 1 && !!a.P.overlay && !!a.P.pie &&
        kids[kids.length - 1] === a.P.pie.sprite && kids.indexOf(a.P.overlay.sprite) === kids.length - 2, JSON.stringify(a.n));
    /* a present that fails: the pie drawn on #canvas with the overlay (_lmPixiOverlayMissed forces it) */
    a.R._lmFrameOverlayOut(true);
    const md = a.n.mainDraw[0];
    check('Teams pie, a PixiJS present that fails: drawn on #canvas at its place', a.n.mainDraw.length === 1 && !!md && md[0] === 1440 && md[1] === 10, JSON.stringify(a.n.mainDraw));
    a.R._lmPixiOverlayFree(a.P);
    check('Teams pie: let go with the overlay (_lmPixiOverlayFree)', a.n.free === 3 && a.P.pie === null && a.P.overlay === null, JSON.stringify(a.n));
    /* without PixiJS and while the death cinematic plays: on the overlay as before */
    const b = run({ active: false });
    b.R._lmFrameTopOverlay(true);
    check('Teams pie without PixiJS active: on the overlay as before, no sprite', b.n.ovDraw === 1 && b.R.overlayCanvas.style.display === 'block' && b.n.make === 0, JSON.stringify(b.n));
    const c = run({ active: true, death: true });
    c.frame();
    check('Teams pie while the death cinematic plays: on the overlay under it, no pie sprite', c.n.ovDraw === 1 && c.n.ovSync === 1 && !(c.P.pie && c.P.pie.sprite.visible) && !c.R._lmPiePx, JSON.stringify(c.n));
}

/* #225: the stage's programs are linked ahead of their first draw (render-pixi-init.js _lmPixiWarmStart /
 * _lmPixiWarmStep, through render-pixi-gl.js's link helpers) on a recording GL context and a stand-in of
 * PixiJS's program build: the first draws then link nothing at once; the work per frame is bounded; without
 * KHR_parallel_shader_compile one link at a time is asked only when it is old; a program drawn first, a failed
 * link and a lost context are let go */
function shaderWarmChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    interface WProg { _key: number; vertex: string; fragment: string }
    interface WGlProg { id: number; warm: boolean; done: boolean; ok: boolean; deleted: boolean; links: number; binds: string[] }
    interface WJobs { jobs: unknown[]; todo: unknown[] }
    interface WP {
        gl: object; renderer: { limits: { maxBatchableTextures: number }; shader: { _programDataHash: Record<string, unknown>; _getProgramData(p: WProg): unknown } };
        parts: { shader: { glProgram: WProg } }[]; fxProg: Record<string, WProg>; textProg: WProg; textOwnProg: WProg;
        foodProg: WProg; ringProg: WProg[]; landProg: WProg; lost: boolean; rawGl?: boolean;
        warm?: WJobs | null; warmDone?: { started: number; adopted: number; built: number; failed: number } | null;
    }
    let keys = 0;
    class GlProgram implements WProg { _key = ++keys; vertex: string; fragment: string; constructor(o: { vertex: string; fragment: string }) { this.vertex = o.vertex; this.fragment = o.fragment; } }
    /* (the batch program's vertex source is not GLSL ES 3.00, the stage's own programs' are) */
    const batchProg = new GlProgram({ vertex: 'batch-vs', fragment: 'batch-fs' });
    const ES3 = '#version 300 es\n';
    class DefaultBatcher { shader = { glProgram: batchProg }; destroyed = false; destroy(): void { this.destroyed = true; } }
    const isb: Record<string, unknown> = {
        drawRender: {}, defaultmapsettings: { graphics3d: false }, console: { warn: (): void => { } },
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2)),
        PIXI: { GlProgram: GlProgram, DefaultBatcher: DefaultBatcher }
    };
    isb['window'] = isb;
    vm.createContext(isb);
    for (const f of ['render-pixi-gl.js', 'render-pixi-init.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', f), 'utf8'), isb, { filename: f });
    const R = isb['drawRender'] as Record<string, unknown> & { _lmGlGen?: number };
    const call = (name: string, ...a: unknown[]): unknown => { const fn = R[name]; if (typeof fn !== 'function') throw new Error(name + ' is not in render-pixi-init.js / render-pixi-gl.js'); return (fn as (...b: unknown[]) => unknown).apply(R, a); };
    /* a context: programs made by createProgram, linked by the prototype's linkProgram; the status
     * questions counted (LINK_STATUS waits for a link; COMPLETION_STATUS_KHR does not) */
    const mk = (par: boolean): { gl: Record<string, unknown>; progs: WGlProg[]; n: { linkAsk: number; doneAsk: number; links: number; lost: boolean } } => {
        const progs: WGlProg[] = [], n = { linkAsk: 0, doneAsk: 0, links: 0, lost: false };
        const proto = {
            VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30, LINK_STATUS: 0x8B82, ACTIVE_ATTRIBUTES: 0x8B89,
            getExtension: (e: string): object | null => (par && e === 'KHR_parallel_shader_compile' ? {} : null),
            isContextLost: (): boolean => n.lost,
            createShader: (): object => ({}), createProgram: (): WGlProg => { const p = { id: progs.length, warm: false, done: false, ok: true, deleted: false, links: 0, binds: [] }; progs.push(p); return p; },
            shaderSource: (): void => { }, compileShader: (): void => { }, attachShader: (): void => { }, detachShader: (): void => { }, deleteShader: (): void => { },
            deleteProgram: (p: WGlProg): void => { p.deleted = true; },
            linkProgram: (p: WGlProg): void => { n.links++; p.links++; },
            getActiveAttrib: (_p: WGlProg, i: number): { name: string } => ({ name: ['aUV', 'gl_VertexID', 'aPosition', 'aColor'][i]! }),
            bindAttribLocation: (p: WGlProg, i: number, name: string): void => { p.binds[i] = name; },
            getProgramParameter: (p: WGlProg, q: number): boolean | number => {
                if (q === 0x91B1) { n.doneAsk++; return p.done; }
                if (q === 0x8B89) return 4;
                n.linkAsk++;
                return p.ok;
            },
            getProgramInfoLog: (): string => 'bad', getShaderInfoLog: (): string => ''
        };
        return { gl: Object.create(proto) as Record<string, unknown>, progs, n };
    };
    /* PixiJS's program build: a program not built yet is made, linked and asked at once (sync counts
     * the ones not handed over by the warm-up) */
    const mkP = (gl: Record<string, unknown>): WP & { sync: string[] } => {
        const prog = (v: string): WProg => new GlProgram({ vertex: ES3 + v + '-vs', fragment: v + '-fs' });
        const hash: Record<string, unknown> = {}, sync: string[] = [];
        const shared = prog('food');
        const P = {
            gl, lost: false, sync,
            renderer: { limits: { maxBatchableTextures: 16 }, shader: { _programDataHash: hash, _getProgramData(p: WProg): unknown {
                if (hash[p._key]) return hash[p._key];
                const g = (gl['createProgram'] as () => WGlProg)();
                if (!g.warm) { sync.push(p.vertex.replace(ES3, '')); (gl['linkProgram'] as (x: unknown) => void)(g); (gl['getProgramParameter'] as (x: unknown, q: number) => boolean)(g, 0x8B82); }
                return (hash[p._key] = { program: g });
            } } },
            parts: [{ shader: { glProgram: prog('grid') } }, { shader: { glProgram: shared } }, { shader: { glProgram: prog('cell') } }],
            foodProg: shared, ringProg: [prog('ring'), prog('ring-dashed')], textProg: prog('text'), textOwnProg: prog('text-own'),
            fxProg: { line: prog('line'), disc: prog('disc') }, landProg: prog('land')
        };
        return P;
    };
    const all = (P: WP): WProg[] => [batchProg, ...P.parts.map((p) => p.shader.glProgram), P.ringProg[0]!, P.ringProg[1]!, P.textProg, P.textOwnProg, P.fxProg['line']!, P.fxProg['disc']!, P.landProg];
    const draw = (P: WP): void => { for (const p of all(P)) P.renderer.shader._getProgramData(p); };
    R._lmGlGen = 1;
    /* 1. KHR_parallel_shader_compile: every link started at once, none waited for; handed over 4 a frame once linked */
    {
        const C = mk(true), P = mkP(C.gl);
        call('_lmPixiWarmStart', P);
        const started = C.n.links, jobs = P.warm ? P.warm.jobs.length : -1, asked0 = C.n.linkAsk;
        C.progs.forEach((p) => { p.warm = true; });
        call('_lmPixiWarmStep', P);
        const none = Object.keys(P.renderer.shader._programDataHash).length === 0 && C.n.linkAsk === 0;
        C.progs.forEach((p) => { p.done = true; });
        call('_lmPixiWarmStep', P);
        const relinkFrame = Object.keys(P.renderer.shader._programDataHash).length;
        call('_lmPixiWarmStep', P);
        const perFrame = Object.keys(P.renderer.shader._programDataHash).length;
        const bp = C.progs[0]!, mesh = C.progs.slice(1);
        for (let i = 0; i < 10 && P.warm; i++) call('_lmPixiWarmStep', P);
        draw(P);
        check('#225 shader warm-up: with KHR_parallel_shader_compile the stage\'s 11 programs (batch, meshes, food, rings, labels, fx, land; the shared food program once) start linking at the build without waiting, are handed to PixiJS at most 4 a frame once linked, and the first draws link nothing',
            started === 11 && jobs === 11 && asked0 === 0 && none && relinkFrame === 0 && perFrame === 4 && !P.warm && P.sync.length === 0 && !!P.warmDone && P.warmDone.adopted === 11 && !!P.rawGl,
            JSON.stringify({ started, jobs, asked0, none, relinkFrame, perFrame, sync: P.sync, done: P.warmDone }));
        /* PixiJS's build binds the attributes of a program whose vertex source is not GLSL ES 3.00 in name order
         * and links it again, a link the handover makes do nothing: the warm-up did both before (old source: the
         * batch program handed over with the attribute locations of its first link) */
        check('#225 shader warm-up: the batch program (vertex source not GLSL ES 3.00) has its attributes bound in name order (gl_ ones left out) and is linked again without waiting before PixiJS takes it; the GLSL ES 3.00 programs are linked once',
            bp.links === 2 && JSON.stringify(bp.binds) === JSON.stringify(['aColor', 'aPosition', 'aUV']) && mesh.every((p) => p.links === 1 && p.binds.length === 0),
            JSON.stringify({ batch: { links: bp.links, binds: bp.binds }, mesh: mesh.map((p) => p.links + ':' + p.binds.length) }));
    }
    /* 2. without the extension: one link at a time, asked only 8 frames after it started (no wait on a fresh link) */
    {
        const C = mk(false), P = mkP(C.gl);
        call('_lmPixiWarmStart', P);
        const started = C.n.links;
        C.progs.forEach((p) => { p.warm = true; });
        for (let i = 0; i < 7; i++) call('_lmPixiWarmStep', P);
        const early = C.n.linkAsk;
        call('_lmPixiWarmStep', P);
        const after8 = { asked: C.n.linkAsk, links: C.n.links, adopted: Object.keys(P.renderer.shader._programDataHash).length };
        for (let i = 0; i < 7; i++) call('_lmPixiWarmStep', P);
        const early2 = C.n.linkAsk;
        call('_lmPixiWarmStep', P);
        const after16 = { asked: C.n.linkAsk, links: C.n.links, adopted: Object.keys(P.renderer.shader._programDataHash).length };
        for (let i = 0; i < 200 && P.warm; i++) { C.progs.forEach((p) => { p.warm = true; }); call('_lmPixiWarmStep', P); }
        draw(P);
        check('#225 shader warm-up without KHR_parallel_shader_compile: one link at a time, its status asked only from the 8th frame after its start (the batch program\'s second link too), then the next started; all handed over, the first draws link nothing',
            started === 1 && early === 0 && after8.asked === 1 && after8.links === 2 && after8.adopted === 0 && early2 === 1 &&
            after16.asked === 2 && after16.links === 3 && after16.adopted === 1 && !P.warm && P.sync.length === 0,
            JSON.stringify({ started, early, after8, early2, after16, sync: P.sync, done: P.warmDone }));
    }
    /* 3. a program drawn before it is handed over (PixiJS's own build), a failed link: let go; the failed one is built by PixiJS's own link (its failure reported as before) */
    {
        const C = mk(true), P = mkP(C.gl);
        call('_lmPixiWarmStart', P);
        C.progs.forEach((p) => { p.warm = true; });
        const first = P.parts[0]!.shader.glProgram;
        const warmProgs = C.progs.slice();
        /* (PixiJS draws the grid before the warm-up handed it over: a program of its own) */
        C.progs.forEach((p) => { p.warm = false; });
        P.renderer.shader._getProgramData(first);
        warmProgs.forEach((p) => { p.warm = true; p.done = true; });
        warmProgs[warmProgs.length - 1]!.ok = false;
        for (let i = 0; i < 10 && P.warm; i++) call('_lmPixiWarmStep', P);
        const d = P.warmDone;
        draw(P);
        check('#225 shader warm-up: a program PixiJS built first is not handed over (its link deleted), a failed link is let go (deleted) and that program is built by PixiJS itself on its first draw',
            !!d && d.built === 1 && d.failed === 1 && d.adopted === 9 && warmProgs[1]!.deleted && warmProgs[warmProgs.length - 1]!.deleted &&
            JSON.stringify(P.sync) === JSON.stringify(['grid-vs', 'land-vs']),
            JSON.stringify({ d, sync: P.sync }));
    }
    /* 4. a lost context (or a new context generation) ends the warm-up without a GL call; the restore starts it again */
    {
        const C = mk(true), P = mkP(C.gl);
        call('_lmPixiWarmStart', P);
        C.n.lost = true;
        const asks = C.n.doneAsk + C.n.linkAsk;
        call('_lmPixiWarmStep', P);
        const lostEnd = !P.warm && C.n.doneAsk + C.n.linkAsk === asks && C.progs.every((p) => !p.deleted);
        C.n.lost = false;
        call('_lmPixiWarmStart', P);
        R._lmGlGen = 2;
        call('_lmPixiWarmStep', P);
        const genEnd = !P.warm;
        R._lmGlGen = 1;
        const src = String(R['_lmPixiBuild']) + String(R['_lmPixiFrameStart']) + String(R['_lmPixiLossWatch']) + String(R['_lmPixiFreeOwnedDraws']);
        const wired = /_lmPixiWarmStart\(P\)/.test(String(R['_lmPixiBuild'])) && /_lmPixiWarmStep\(P\)/.test(String(R['_lmPixiFrameStart'])) &&
            /_lmPixiWarmStart\(P\)/.test(String(R['_lmPixiLossWatch'])) && /_lmPixiWarmEnd\(P\)/.test(String(R['_lmPixiFreeOwnedDraws']));
        check('#225 shader warm-up: a lost context ends it with no GL call, a new context generation ends it; the build and a restore start it, every frame start steps it, the teardown lets it go',
            lostEnd && genEnd && wired, JSON.stringify({ lostEnd, genEnd, wired, len: src.length }));
    }
}

/* #225: the ordered mode's raster slots (render-pixi-cells.js _lmPixiSlotAdd) stay with their cells: cells of
 * very different sizes drawn in another order each frame keep their slot, so no slot canvas is made again; a
 * new cell takes a slot no cell had in the last frame (or a new one); no slot goes to two cells in a frame */
function slotAffinityChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    interface SCell { id: number; w: number; _lmPxSlotF?: number; _lmPxSlotK?: number }
    interface SSlot { cw: number; ch: number; ctx: object | null; src: object | null; sprite: { x: number; y: number; width: number; height: number; visible: boolean } | null; lastF?: number }
    const sb: Record<string, unknown> = { drawRender: {}, legendmod: {}, defaultmapsettings: {}, PIXI: {},
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2)) };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-cells.js'), 'utf8'), sb, { filename: 'render-pixi-cells.js' });
    const R = sb['drawRender'] as Record<string, unknown> & { _glSkinFrame: number; _lmPxO: Record<string, unknown>; _lmPixi: { slots: SSlot[] | null } };
    let resizes = 0;
    Object.assign(R, {
        _glSkinFrame: 10, canvasWidth: 1600,
        _lmPixi: { canvas: { width: 1600 }, slots: null, textPool: {}, slotBytes: 0 },
        _lmPxO: { slotN: 0, slotK: 0, t: {} },
        _lmPixiSlotBounds: (c: SCell, _P: unknown, _O: unknown, out: Float64Array): boolean => { out[0] = 0; out[1] = 0; out[2] = c.w; out[3] = c.w; return true; },
        _lmPixiRasterResize: (S: SSlot, _X: unknown, nw: number, nh: number): void => {
            resizes++; S.ctx = {}; S.src = {}; S.sprite = { x: 0, y: 0, width: 0, height: 0, visible: false }; S.cw = nw; S.ch = nh;
        },
        _lmPixiOrdFlush: (): void => { }, _lmPxAdd: (): void => { }
    });
    const add = R['_lmPixiSlotAdd'] as (c: SCell) => void;
    /* one ordered frame (_glSkinFrame steps by 2 between frames, as in the page); the slots it gave out, unique */
    const frame = (cells: SCell[]): boolean => {
        R._glSkinFrame += 2;
        R._lmPxO['slotN'] = 0; R._lmPxO['slotK'] = 0; R._lmPxO['slotK2'] = 0;
        for (const c of cells) add.call(R, c);
        const ks = cells.map((c) => c._lmPxSlotK);
        return new Set(ks).size === cells.length && cells.every((c) => c._lmPxSlotF === R._glSkinFrame);
    };
    const cells: SCell[] = [];
    for (let i = 0; i < 8; i++) cells.push({ id: i, w: i % 2 ? 600 : 60 });
    /* (a ninth cell in the first frame only: 9 cells in a frame so far) */
    let unique = frame(cells.concat([{ id: 50, w: 60 }]));
    const made = resizes;
    for (let n = 0; n < 6; n++) {
        const order = cells.slice();
        if (n % 2) order.reverse(); else order.push(order.shift()!);
        unique = frame(order) && unique;
    }
    const steady = resizes - made, keptK = cells.map((c) => c._lmPxSlotK).join();
    /* a new cell next to the 8: a slot no cell had in the last frame (the ninth cell's), the others keep theirs */
    const fresh: SCell = { id: 99, w: 60 };
    unique = frame([fresh].concat(cells)) && unique;
    const freshOk = fresh._lmPxSlotK === 8 && cells.map((c) => c._lmPxSlotK).join() === keptK;
    /* 9 other cells in the next frame (a new view, Full Map rounds of new cells): the slots of the last frame
     * are taken, none is added (never more slots than cells in a frame) */
    const others: SCell[] = [];
    for (let i = 0; i < 9; i++) others.push({ id: 200 + i, w: 120 });
    unique = frame(others) && unique;
    const total = (R._lmPixi.slots || []).length;
    /* then 12 other cells: the 9 slots taken, 3 new ones at the end (no hole in the slots) */
    const more: SCell[] = [];
    for (let i = 0; i < 12; i++) more.push({ id: 300 + i, w: 120 });
    unique = frame(more) && unique;
    const sl = R._lmPixi.slots || [], dense = sl.length === 12 && sl.every((x) => !!x);
    check('#225 ordered raster slots stay with their cells: 8 cells of 60 and 600 px in a new order each frame keep their slots (no slot made again after the first frame), a new cell takes a slot no cell had, a frame of other cells takes the slots there are (no more slots than cells, new ones at the end without a hole), no slot twice in a frame',
        made === 9 && steady === 0 && freshOk && total === 9 && dense && unique, JSON.stringify({ made, steady, keptK, fresh: fresh._lmPxSlotK, total, n: sl.length, holes: sl.length - sl.filter((x) => !!x).length, unique }));
}

/* #233 GPU effects: a normal PixiJS frame's cell shadows, virus shadow pictures and "Player 1 & 2" glow
 * (render-pixi-cells.js _lmPixiShadowPass) lie by depth where Canvas2D's order puts them: a shadow half a
 * depth step behind its own body (under it, over the cell before it), a glow over the body a quarter step
 * in front (under the next cell); the virus pictures hold the glow (the glow pass is not drawn); the
 * shared values equal the ordered runs' (_lmPixiShadowDisc). The gate keeps such frames normal
 * (render-scene-gate.js _gpuFx) and the jelly glow band moves by the shadow offsets (_lmJellyPack). */
function gpuEffectChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    interface GCell { x: number; y: number; size: number; isVirus?: boolean; isEjected?: boolean; isFood?: boolean; removed?: boolean; _webglRendered?: boolean; _lmGpuI?: number; _webglZ?: number }
    const ds = { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8, virusStrokeSize: 14, cellsAlpha: 1, virusAlpha: 1 };
    const ms = { showCellShadows: true, virusGlow: true, cellContours: false, jellyPhisycs: false, cellPhysicsMode: 'classic', multiBoxShadow: true };
    const own: GCell[] = [];
    const sb: Record<string, unknown> = {
        drawRender: {}, legendmod: {}, defaultmapsettings: ms, defaultSettings: ds, PIXI: {},
        lmMbShadowOn: (): boolean => true, lmMbShadowColor: (c: GCell): string | null => own.includes(c) ? 'rgba(255,0,0,1)' : null,
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2))
    };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-cells.js'), 'utf8'), sb, { filename: 'render-pixi-cells.js' });
    const R = sb['drawRender'] as Record<string, unknown>;
    const fn = (k: string): ((...a: unknown[]) => unknown) => {
        const f = R[k];
        if (typeof f !== 'function') throw new Error('render-pixi-cells.js has no ' + k);
        return (...a: unknown[]) => (f as (...b: unknown[]) => unknown).apply(R, a);
    };
    /* three cells in the batch, small to big: a cell, a virus, an own glowing cell with a skin (layer 0, alpha 0.8) */
    const cells: GCell[] = [{ x: 0, y: 0, size: 100 }, { x: 300, y: 0, size: 120, isVirus: true }, { x: 600, y: 0, size: 200 }];
    own.push(cells[2]!);
    const data = new Float32Array(30), zs = [0.9, 0.455, 0.01];
    cells.forEach((c, i) => {
        c._webglRendered = true; c._lmGpuI = i; c._webglZ = zs[i]!;
        data.set([c.x, c.y, c.size, 0, 0, 0, 1, c.isVirus ? -2 : (i === 2 ? 0 : -1), c.isVirus ? 0 : 0.8, zs[i]!], i * 10);
    });
    const quads: number[] = [];
    const S = { O: { px: 1, sh: false, ring: false, shC: null, shBlur: 0, shOx: 0, shOy: 0, jelly: false }, data: new Float32Array(14 * 4), buf: { data: null as unknown, update(): void { } },
        geom: { instanceCount: 0 }, mesh: { visible: false }, n: 0, vir: {}, quads: [], qn: 0, vProg: {}, ring: new Float32Array(9), vl: [],
        /* (DLM-R10: its programs linked in this context generation, _lmGlGen 0) */
        prog: {}, gen: 0, links: null, fail: false };
    S.buf.data = S.data;
    Object.assign(R, {
        scale: 1, canvasWidth: 1600, camX: 0, camY: 0, glJellyVertexData: new Float32Array(0), glJellyStride: 11,
        _lmPixi: { canvas: { width: 1600 }, cells: {}, fxDisc: {}, fxQuad: {}, layers: { cells: {} }, cellData: data, shPass: S },
        _lmShadowSeen: (): boolean => true,
        _lmPixiFxView: (): void => { },
        _lmPixiRgba: (s: string): number[] | null => { const m = /rgba\(([^)]*)\)/.exec(s); return m ? m[1]!.split(',').map((v, k) => k < 3 ? +v / 255 : +v) : null; },
        _lmPixiVirusShadowPic: (c: GCell, _P: unknown, O: { vb?: Float64Array }): object => { O.vb = new Float64Array([c.x - 200, c.y - 200, c.x + 200, c.y + 200, 0, 0, 0, 0]); return {}; },
        _lmPixiShadowQuad: (_P: unknown, _S: unknown, _e: unknown, _b: unknown, z: number): void => { quads.push(z); },
        _lmPixiVirusShadowSweep: (): void => { },
        _lmMbRingPut: (c: GCell, out: Float32Array): boolean => { out.set([c.x, c.y, c.size, 0.9, 1, 0, 0, 1, 0]); return true; },
        _lmLabelExt2D: (c: GCell): void => { R['_lmExtW'] = c.size * 0.6; R['_lmExtH'] = c.size * 0.3; }
    });
    const picGlow = fn('_lmPixiShadowPass')(cells, false) as boolean;
    const half = 0.445 / 2, D = S.data, inst: number[][] = [];
    for (let k = 0; k < S.n; k++) inst.push(Array.from(D.subarray(k * 14, k * 14 + 14)));
    const z = (v: number): number => Math.round(v * 1e6) / 1e6;
    /* the cell's shadow: the soft disc at the offsets, blur 20 (shadow only), half a step behind it */
    const sh = inst.find((d) => d[2] === 100 && d[7] === -21);
    const shOk = !!sh && sh[0] === 6 && sh[1] === 8 && z(sh[13]!) === z(0.9 + half) && Math.abs(sh[6]! - 0.5) < 1e-6;
    /* the own cell: no shadow of its own here (ms.showCellShadows casts one: yes, a disc too), its skin's glow
     * behind it, its ring's and labels' glow (box: gradient z -3) a quarter step in front, blur 40 */
    const g = inst.filter((d) => d[7] === -41);
    const skinG = g.find((d) => d[13]! > 0.01), ringG = g.find((d) => d[10] === 0 && d[8]! > 0 && d[13]! < 0.01), boxG = g.find((d) => d[10] === -3);
    const glowOk = g.length === 3 && !!skinG && z(skinG[13]!) === z(0.01 + half) && Math.abs(skinG[6]! - 0.8) < 1e-6 &&
        !!ringG && z(ringG[13]!) === z(0.01 - half / 2) && Math.abs(ringG[8]! - 180) < 1e-3 &&
        !!boxG && z(boxG[13]!) === z(0.01 - half / 2) && boxG[8] === 120 && boxG[9] === 60 && boxG[2] === 120;
    /* the virus: its picture behind it, the glow pass off (the picture holds the glow) */
    const virOk = quads.length === 1 && z(quads[0]!) === z(0.455 + half) && picGlow === true && !inst.some((d) => d[0] === 306);
    /* the shared values equal the ordered runs' formula (the virus: its fill and stroke) */
    const sv = new Float64Array(6);
    fn('_lmPixiShadowDisc')(S.O, -1, 0, 300, 0, 120, true, sv);
    const discOk = sv[0] === 306 && sv[1] === 8 && sv[2] === 127 && sv[3] === 0 && Math.abs(sv[4]! - (127 + 30 + 2)) < 1e-9;
    /* no shadow and no glow: nothing drawn */
    ms.showCellShadows = false; ms.multiBoxShadow = false;
    (sb as Record<string, unknown>)['lmMbShadowOn'] = (): boolean => false;
    S.n = 0;
    const none = fn('_lmPixiShadowPass')(cells, false) === false && S.n === 0;
    const gate = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-scene-gate.js'), 'utf8').replace(/\r\n/g, '\n');
    const pack = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-cell-pack.js'), 'utf8').replace(/\r\n/g, '\n');
    const gateOk = /var _gpuFx = !_ord && this\._lmPixiShadowReady\(_glShadows \|\| !!_glMbShadow\);/.test(gate) && /_glMbShadow && !_gpuFx && lmMbShadowColor\(cell\)/.test(gate) &&
        /if \(!_gpuFx && \(\(_glShadows && !cell\.isEjected && !_ord\) \|\| \(_glShadowVir && cell\.isVirus && !_ord\)\)\)/.test(gate);
    const packOk = /this\._lmPixiVirusGlowShift\(_jgShift, this\._lmJellyGlowPx\(\)\)/.test(pack) && /_jgMoved && cellsArray\.length > 1 \? z \+ 0\.445 \/ \(cellsArray\.length - 1\) : z/.test(pack);
    check('#233 GPU effects of a normal PixiJS frame: a cell shadow half a depth step behind its body at the shadow offsets, the "Player 1 & 2" glow of skin (behind), ring and labels (a quarter step in front), the virus picture at its depth with the glow pass off, the ordered runs\' disc values; nothing without the options; the gate keeps such frames normal, the jelly glow band moves',
        shOk && glowOk && virOk && discOk && none && gateOk && packOk,
        JSON.stringify({ shOk, glowOk, virOk, discOk, none, gateOk, packOk, n: inst.length, quads, sv: Array.from(sv) }));
}

/* DLM-R10: a stand-in for the links of the optional programs (render-pixi-gl.js _lmRawGlLinkStart / Poll /
 * Free / _lmRawGlAdoptProgram) and PixiJS's program build: every link ends as L.mode says ('ok', 'fail' or
 * 'pending'), lost: the context is lost; the counts of links started, let go and programs handed to PixiJS */
type FakeLinks = { mode: string; lost: boolean; started: number; freed: number; adopted: unknown[] };
function fakeLinks(): { L: FakeLinks; R: Record<string, unknown>; P: () => Record<string, unknown> } {
    const L: FakeLinks = { mode: 'ok', lost: false, started: 0, freed: 0, adopted: [] };
    type Job = { prog: object; vs: object | null; fs: object | null; par: boolean; sort: boolean };
    const R = {
        _lmGlGen: 1,
        _lmRawGlLost: (): boolean => L.lost,
        _lmRawGlLinkStart: (): Job | null => { if (L.lost) return null; L.started++; return { prog: {}, vs: {}, fs: {}, par: true, sort: false }; },
        _lmRawGlLinkPoll: (_gl: unknown, job: Job): number => {
            if (!job.vs) return 1;
            if (L.mode === 'pending' && !L.lost) return 0;
            job.vs = job.fs = null;
            return L.mode === 'ok' && !L.lost ? 1 : -1;
        },
        _lmRawGlLinkFree: (_gl: unknown, job: Job): void => { job.vs = job.fs = null; L.freed++; },
        _lmRawGlAdoptProgram: (_gl: unknown, _prog: unknown, make: () => void): boolean => { make(); return true; }
    };
    const P = (): Record<string, unknown> => ({ gl: {}, lost: false, renderer: { shader: { _getProgramData(gp: unknown): void { L.adopted.push(gp); } } } });
    return { L, R, P };
}

/* DLM-R07: the GPU effect pass (render-pixi-cells.js _lmPixiShadowMake) is built only when a frame needs it
 * (cell shadows that paint or the "Player 1 & 2" glow), never with both off; built once, whole or not at all:
 * a failed build destroys what it made, adds nothing to the stage and leaves no pass (the gate's earlier
 * rules, _lmPixiShadowOk false); a new PixiJS state (backend or context made again) builds its own */
function gpuEffectBuildChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const ms = { showCellShadows: false, virusGlow: false, cellContours: false, jellyPhisycs: false, cellPhysicsMode: 'classic' };
    const glowOn = { v: false };
    const n = { made: 0, destroyed: 0, failAt: '' };
    const obj = (kind: string): Record<string, unknown> => {
        if (n.failAt === kind) throw new Error('fake ' + kind + ' failure');
        n.made++;
        return { destroy(): void { n.destroyed++; } };
    };
    class Buffer { constructor() { Object.assign(this, obj('Buffer')); } }
    class Geometry { instanceCount = 1; constructor() { Object.assign(this, obj('Geometry')); } }
    class GlProgram { constructor() { Object.assign(this, obj('GlProgram')); } }
    class Shader { constructor() { Object.assign(this, obj('Shader')); } }
    class Mesh { visible = true; constructor() { Object.assign(this, obj('Mesh')); } }
    class Container { constructor() { Object.assign(this, obj('Container')); } }
    const PIXI = { Buffer, BufferUsage: { VERTEX: 32, COPY_DST: 8 }, Geometry, GlProgram, Shader, Mesh, Container, State: { for2d: (): object => ({}) } };
    const sb: Record<string, unknown> = {
        drawRender: {}, legendmod: {}, defaultmapsettings: ms, defaultSettings: {}, PIXI,
        lmMbShadowOn: (): boolean => glowOn.v, lmMbShadowColor: (): null => null,
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2))
    };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-cells.js'), 'utf8'), sb, { filename: 'render-pixi-cells.js' });
    const R = sb['drawRender'] as Record<string, unknown>;
    const call = (k: string, ...a: unknown[]): unknown => (R[k] as (...b: unknown[]) => unknown).apply(R, a);
    type FakeP = { canvas: { width: number }; cells: object; fxDisc: object; fxQuad: object; layers: { cells: { kids: unknown[]; addChild(c: unknown): void } }; parts: unknown[]; cellData: Float32Array; shPass?: unknown };
    /* (DLM-R10: its programs link at once here) */
    const FL = fakeLinks();
    const newP = (): FakeP => {
        const kids: unknown[] = [];
        return Object.assign(FL.P(), { canvas: { width: 1600 }, cells: {}, fxDisc: {}, fxQuad: {}, layers: { cells: { kids, addChild(c: unknown): void { kids.push(c); } } }, parts: [], cellData: new Float32Array(0) });
    };
    Object.assign(R, FL.R, {
        scale: 1, canvasWidth: 1600, glJellyVertexData: new Float32Array(0), glJellyStride: 11,
        _lmShadowSeen: (): boolean => true, _lmPixiFxView: (): void => { }, _lmPixiVirusShadowSweep: (): void => { },
        _lmPixiRgba: (): number[] => [0, 0, 0, 0.35],
        _lmGlslSoftDisc: () => ({ vs: 'in vec2 a_gradA;\n gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);', fs: 'void main() {}' })
    });
    const P = newP();
    R['_lmPixi'] = P;
    /* fresh, both effects off: the gate (need false) and a frame's pass build nothing */
    const offReady = call('_lmPixiShadowReady', call('_lmPixiShadowNeed')) === true;
    const offPass = call('_lmPixiShadowPass', [], false) === false;
    const freshOff = offReady && offPass && P.shPass === undefined && n.made === 0 && P.layers.cells.kids.length === 0 && P.parts.length === 0;
    /* the first frame with shadows on: built once at the gate, its mesh and virus container on the stage */
    ms.showCellShadows = true;
    const need1 = call('_lmPixiShadowNeed') === true;
    const onReady = call('_lmPixiShadowReady', true) === true;
    const made1 = n.made;
    const firstOn = need1 && onReady && !!P.shPass && made1 > 0 && P.layers.cells.kids.length === 2 && P.parts.length === 1;
    call('_lmPixiShadowPass', [], false);
    /* off and on again (shadows, then the glow alone): the same pass, nothing more built */
    ms.showCellShadows = false;
    const offAgain = call('_lmPixiShadowNeed') === false && call('_lmPixiShadowPass', [], false) === false;
    glowOn.v = true;
    const glowNeed = call('_lmPixiShadowNeed') === true && call('_lmPixiShadowReady', true) === true;
    const reuse = offAgain && glowNeed && n.made === made1 && n.destroyed === 0 && P.layers.cells.kids.length === 2 && P.parts.length === 1;
    /* a failed build (the virus container throws, after the buffer, geometry and mesh): all destroyed, nothing
     * on the stage, no pass (null), the gate's earlier rules from this frame on, never built again */
    const P2 = newP();
    R['_lmPixi'] = P2;
    n.failAt = 'Container'; n.made = 0; n.destroyed = 0;
    const failReady = call('_lmPixiShadowReady', true) === false;
    const failMade = n.made, failDestroyed = n.destroyed;
    const failOk = failReady && P2.shPass === null && P2.layers.cells.kids.length === 0 && P2.parts.length === 0 &&
        failMade > 0 && failDestroyed >= 3 && call('_lmPixiShadowOk') === false && call('_lmPixiShadowPass', [], false) === false;
    n.failAt = '';
    const noRetry = call('_lmPixiShadowReady', true) === false && n.made === failMade;
    /* a new PixiJS state (backend or context made again): its own pass on its first need */
    const P3 = newP();
    R['_lmPixi'] = P3;
    n.made = 0;
    const rebuilt = call('_lmPixiShadowReady', true) === true && !!P3.shPass && P3.layers.cells.kids.length === 2 && n.made > 0;
    check('DLM-R07 GPU effect pass built only when needed: fresh with shadows and glow off nothing is built (gate and pass), the first frame with an effect builds it once, off/on and the glow alone reuse it, a failed build is destroyed whole with nothing on the stage and no pass (earlier rules, no retry), a new PixiJS state builds its own',
        freshOff && firstOn && reuse && failOk && noRetry && rebuilt,
        JSON.stringify({ freshOff, firstOn, reuse, failOk, noRetry, rebuilt, made1, failMade, failDestroyed }));
}

/* #233 DLM-R08 / DLM-R09: the shadow pass build (_lmPixiShadowMake) is one attempt with its stage publication:
 * a throw at any constructor (buffer, geometry, either program, shader, mesh, container) or while joining the
 * stage (the mesh, the part list, the container) leaves no node on the stage, no part and no pass (null, no
 * new attempt), and destroys each object it made exactly once (programs and shaders too); the shared quad and
 * disc are not touched. A built pass's virus picture program, held by no shader while no picture quad was
 * made (glow only), is destroyed once by the PixiJS teardown (_lmPixiFreeOwnedDraws). Objects are counted by
 * identity. */
function shadowTxChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const ms = { showCellShadows: true, virusGlow: false, cellContours: false, jellyPhisycs: false, cellPhysicsMode: 'classic' };
    type Fake = { kind: string; destroyed: boolean; destroys: number; destroy(): void; parent?: unknown; shader?: unknown; geometry?: unknown; glProgram?: unknown };
    const all: Fake[] = [];
    const seen: Record<string, number> = {};
    let failAt = '';
    const make = (kind: string, o?: Record<string, unknown>): Fake => {
        seen[kind] = (seen[kind] || 0) + 1;
        if (failAt === kind + '#' + seen[kind]) throw new Error('fake ' + kind + ' failure');
        const f: Fake = { kind, destroyed: false, destroys: 0, destroy(): void { this.destroys++; this.destroyed = true; } };
        if (o && o['shader']) f.shader = o['shader'];
        if (o && o['geometry']) f.geometry = o['geometry'];
        if (o && o['glProgram']) f.glProgram = o['glProgram'];
        if (o && o['resources']) (f as Fake & { resources?: unknown }).resources = o['resources'];
        all.push(f);
        return f;
    };
    function Buffer(this: unknown): Fake { return make('Buffer'); }
    function Geometry(this: unknown): Fake { return Object.assign(make('Geometry'), { instanceCount: 1, buffers: [] }); }
    function GlProgram(this: unknown): Fake { return make('GlProgram'); }
    function Shader(this: unknown, o: Record<string, unknown>): Fake { return make('Shader', o); }
    function Mesh(this: unknown, o: Record<string, unknown>): Fake { return Object.assign(make('Mesh', o), { visible: true }); }
    /* (a container holds the virus picture quads, DLM-R10) */
    function Container(this: unknown): Fake {
        return Object.assign(make('Container'), { addChild(this: Fake, c: Fake): void { c.parent = this; }, removeChild(c: Fake): void { c.parent = null; } });
    }
    function UniformGroup(this: unknown): object { return { uniforms: { u_box: new Float32Array(4), u_z: 0 }, update(): void { } }; }
    const PIXI = { Buffer, BufferUsage: { VERTEX: 32, COPY_DST: 8 }, Geometry, GlProgram, Shader, Mesh, Container, UniformGroup, State: { for2d: (): object => ({}) } };
    const sb: Record<string, unknown> = {
        drawRender: {}, legendmod: {}, defaultmapsettings: ms, defaultSettings: {}, PIXI,
        lmMbShadowOn: (): boolean => false, lmMbShadowColor: (): null => null,
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2))
    };
    sb['window'] = sb;
    vm.createContext(sb);
    for (const file of ['render-pixi-cells.js', 'render-pixi-init.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', file), 'utf8'), sb, { filename: file });
    const R = sb['drawRender'] as Record<string, unknown>;
    const call = (k: string, ...a: unknown[]): unknown => (R[k] as (...b: unknown[]) => unknown).apply(R, a);
    const FL = fakeLinks();
    Object.assign(R, FL.R, {
        scale: 1, canvasWidth: 1600, _lmShadowSeen: (): boolean => true, _lmPixiRemovedFiltersFree: (): void => { },
        _lmGlslSoftDisc: () => ({ vs: 'in vec2 a_gradA;\n gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);', fs: 'void main() {}' })
    });
    type Layer = { kids: unknown[]; adds: number; addChild(c: Fake): void; removeChild(c: Fake): void };
    const newP = (): { P: Record<string, unknown>; layer: Layer; parts: unknown[]; quad: Fake; disc: Fake } => {
        const quad = make('SharedQuad'), disc = make('SharedDisc');
        const layer: Layer = {
            kids: [], adds: 0,
            addChild(c: Fake): void { this.adds++; if (failAt === 'addChild#' + this.adds) throw new Error('fake addChild failure'); this.kids.push(c); c.parent = this; },
            removeChild(c: Fake): void { const i = this.kids.indexOf(c); if (i >= 0) this.kids.splice(i, 1); c.parent = null; }
        };
        const parts: unknown[] = [];
        (parts as unknown as { push(...a: unknown[]): number }).push = function (this: unknown[], ...a: unknown[]): number {
            if (failAt === 'parts#1') throw new Error('fake parts failure');
            return Array.prototype.push.apply(this, a);
        };
        return { P: Object.assign(FL.P(), { canvas: { width: 1600 }, cells: {}, fxDisc: disc, fxQuad: quad, layers: { cells: layer, text: {}, bands: {} }, parts, cellData: new Float32Array(0) }), layer, parts, quad, disc };
    };
    const faults = ['Buffer#1', 'Geometry#1', 'GlProgram#1', 'Shader#1', 'Mesh#1', 'Container#1', 'GlProgram#2', 'addChild#1', 'parts#1', 'addChild#2'];
    const bad: string[] = [];
    for (const fault of faults) {
        all.length = 0; for (const k of Object.keys(seen)) delete seen[k];
        const T = newP();
        R['_lmPixi'] = T.P;
        failAt = fault;
        const ready = call('_lmPixiShadowReady', true);
        const own = all.filter((o) => o !== T.quad && o !== T.disc);
        const made = own.length;
        const clean = ready === false && T.P['shPass'] === null && T.layer.kids.length === 0 && T.parts.length === 0 &&
            own.every((o) => o.destroys === 1) && T.quad.destroys === 0 && T.disc.destroys === 0;
        failAt = '';
        const noRetry = call('_lmPixiShadowReady', true) === false && all.length === made + 2;
        if (!clean || !noRetry) bad.push(fault + ':' + JSON.stringify({ ready, sh: T.P['shPass'], kids: T.layer.kids.length, parts: T.parts.length, d: own.map((o) => o.kind + o.destroys).join(','), noRetry }));
    }
    /* a built pass with the glow only (no picture quad ever made), then the PixiJS teardown */
    all.length = 0; for (const k of Object.keys(seen)) delete seen[k];
    const T = newP();
    R['_lmPixi'] = T.P;
    const built = call('_lmPixiShadowReady', true) === true && !!T.P['shPass'] && T.layer.kids.length === 2 && T.parts.length === 1;
    const progs = all.filter((o) => o.kind === 'GlProgram');
    call('_lmPixiFreeOwnedDraws', T.P);
    const teardown = built && progs.length === 2 && progs.every((p) => p.destroys === 1) && T.quad.destroys <= 1;
    check('#233 DLM-R08/R09 shadow pass build is one attempt with its stage publication: a throw at each of ' + faults.length + ' steps (constructors, both programs, joining the stage) leaves no node, part or pass and destroys each object it made once (shared quad and disc untouched, no new attempt); a glow-only pass\'s picture program is destroyed once at teardown',
        bad.length === 0 && teardown, JSON.stringify({ bad, built, teardown, progs: progs.map((p) => p.destroys) }));

    /* DLM-R10: the pass is ready only once both its programs are linked in this context generation and handed
     * to PixiJS (which then never links them itself: no P.linkFail, no failure chain). Pending: the gate's
     * earlier rules, the pass drawn by nobody; failed: the pass retired for the generation (off the stage, each
     * object it made destroyed once, the shared quad and disc kept, the renderer's state untouched), no new
     * attempt in it; a new generation (a restored context) builds and links again; a linked pass relinks in
     * a new generation (pending meanwhile, the same pass); lost is passing; the virus picture program is
     * handed over before its first picture quad; the teardown lets go of links still pending */
    const fresh = (): ReturnType<typeof newP> => {
        all.length = 0; for (const k of Object.keys(seen)) delete seen[k];
        const T = newP();
        R['_lmPixi'] = T.P;
        return T;
    };
    FL.L.adopted.length = 0;
    const r10: Record<string, unknown> = {};
    /* pending, then linked */
    R['_lmGlGen'] = 1; FL.L.mode = 'pending'; FL.L.started = 0;
    const A = fresh();
    /* (the pass's draw asked only while pending: a pass drawn at once has nothing to draw with here) */
    const pend1 = call('_lmPixiShadowReady', true), pend2 = call('_lmPixiShadowReady', true), passPend = pend1 === false ? call('_lmPixiShadowPass', [], false) : 'drawn';
    const SA = A.P['shPass'] as { prog: unknown; vProg: unknown; links: unknown[] | null; gen: number; mesh: unknown };
    r10['pending'] = pend1 === false && pend2 === false && passPend === false && !!SA && A.layer.kids.length === 2 && FL.L.started === 2 &&
        FL.L.adopted.length === 0 && !A.P['linkFail'] && all.every((o) => o.destroys === 0);
    FL.L.mode = 'ok';
    const linkedOk = call('_lmPixiShadowReady', true) === true;
    r10['linked'] = linkedOk && A.P['shPass'] === SA && SA.links === null && SA.gen === 1 && FL.L.adopted.length === 2 &&
        FL.L.adopted[0] === SA.prog && FL.L.adopted[1] === SA.vProg && FL.L.started === 2;
    /* the first virus picture quad draws with the program already handed over */
    call('_lmPixiShadowQuad', A.P, SA, { src: {} }, new Float64Array(4), 0.5);
    const q0 = (SA as unknown as { quads: { mesh: { shader: { glProgram: unknown } } }[] }).quads[0];
    r10['firstPic'] = !!q0 && q0.mesh.shader.glProgram === SA.vProg && FL.L.adopted.indexOf(SA.vProg) >= 0;
    /* a restored context (a new generation): linked again, pending meanwhile, the same pass */
    R['_lmGlGen'] = 2; FL.L.mode = 'pending';
    const regenPend = call('_lmPixiShadowReady', true) === false && A.P['shPass'] === SA && FL.L.started === 4;
    FL.L.mode = 'ok';
    r10['regen'] = regenPend && call('_lmPixiShadowReady', true) === true && SA.gen === 2 && FL.L.adopted.length === 4 && all.every((o) => o.destroys === 0);
    /* lost while linking: passing (no retirement), linked again after */
    R['_lmGlGen'] = 3; FL.L.mode = 'pending';
    call('_lmPixiShadowReady', true);
    FL.L.lost = true;
    const lostReady = call('_lmPixiShadowReady', true);
    (A.P as Record<string, unknown>)['lost'] = false; FL.L.lost = false;
    R['_lmGlGen'] = 4; FL.L.mode = 'ok';
    r10['lost'] = lostReady === false && A.P['shPass'] === SA && call('_lmPixiShadowReady', true) === true && SA.gen === 4 && A.P['shBad'] === undefined;
    /* a link this GPU rejects: retired for the generation, no new attempt in it */
    R['_lmGlGen'] = 5; FL.L.mode = 'fail'; FL.L.started = 0;
    const B = fresh();
    const failReady = call('_lmPixiShadowReady', true);
    const ownB = all.filter((o) => o !== B.quad && o !== B.disc);
    const madeB = all.length;
    r10['fail'] = failReady === false && !('shPass' in B.P) && B.P['shBad'] === 5 && B.layer.kids.length === 0 && B.parts.length === 0 &&
        ownB.length === 7 && ownB.every((o) => o.destroys === 1) && B.quad.destroys === 0 && B.disc.destroys === 0 && !B.P['linkFail'] &&
        call('_lmPixiShadowOk') === true && call('_lmPixiShadowPass', [], false) === false;
    FL.L.mode = 'ok';
    r10['noRetry'] = call('_lmPixiShadowReady', true) === false && all.length === madeB && FL.L.started === 2;
    /* the next generation (context made again): built and linked again */
    R['_lmGlGen'] = 6;
    r10['nextGen'] = call('_lmPixiShadowReady', true) === true && !!B.P['shPass'] && B.layer.kids.length === 2 && FL.L.started === 4;
    /* the teardown lets go of links still pending */
    R['_lmGlGen'] = 7; FL.L.mode = 'pending';
    const C2 = fresh();
    call('_lmPixiShadowReady', true);
    const freed0 = FL.L.freed;
    call('_lmPixiFreeOwnedDraws', C2.P);
    r10['teardown'] = FL.L.freed === freed0 + 2;
    FL.L.mode = 'ok';
    const r10Ok = Object.keys(r10).length === 9 && Object.values(r10).every((v) => v === true);
    check('#233 DLM-R10 GPU effect pass ready only once both its programs are linked in this context generation: pending keeps the earlier rules, a rejected link retires the pass (each object once, renderer kept, no new attempt in the generation), a new generation links again, lost is passing, the virus picture program is handed over before its first quad, teardown lets pending links go',
        r10Ok, JSON.stringify(r10));
}

/* #233 DLM-R11 / DLM-R12: the real render-pixi-gl.js raw link helpers on a counting context, with the real
 * warm-up (render-pixi-init.js) and shadow pass owner (render-pixi-cells.js).
 * R12: a throw after the shaders and program were made (attachShader) deletes each of them once and starts
 * nothing (null); a status question that throws, or a false LINK_STATUS, is a failed link with each handle
 * deleted once (a later free deletes nothing more); through the shadow pass owner a throwing status question
 * retires the pass for the generation instead of escaping, the first link's job freed too.
 * R11: a restored context's warm-up never collects the shadow pass programs (they are in P.parts), only the
 * required ones; a retired pass's programs leave a warm-up already holding them (not started, a started link
 * let go once, never handed to PixiJS). */
function optionalLinkChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    type Handle = { id: number; kind: string; deleted: number };
    const G = { ids: 0, handles: [] as Handle[], throwAt: '', calls: {} as Record<string, number>, linkOk: true, par: true };
    const mk = (kind: string): Handle => { const h = { id: ++G.ids, kind, deleted: 0 }; G.handles.push(h); return h; };
    const hit = (name: string): void => { G.calls[name] = (G.calls[name] || 0) + 1; if (G.throwAt === name + '#' + G.calls[name]) throw new Error('fake ' + name); };
    class FakeGl {
        VERTEX_SHADER = 1; FRAGMENT_SHADER = 2; LINK_STATUS = 3; ACTIVE_ATTRIBUTES = 4;
        getExtension(): object | null { return G.par ? {} : null; }
        createShader(): Handle { return mk('shader'); }
        createProgram(): Handle { return mk('program'); }
        shaderSource(): void { hit('shaderSource'); }
        compileShader(): void { hit('compileShader'); }
        attachShader(): void { hit('attachShader'); }
        detachShader(): void { }
        linkProgram(): void { hit('linkProgram'); }
        isContextLost(): boolean { return false; }
        getProgramParameter(_p: Handle, k: number): unknown { hit('getProgramParameter'); return k === 3 ? G.linkOk : true; }
        getProgramInfoLog(): string { return ''; }
        getShaderInfoLog(): string { return ''; }
        deleteShader(h: Handle): void { h.deleted++; }
        deleteProgram(h: Handle): void { h.deleted++; }
    }
    const reset = (): void => { G.ids = 0; G.handles.length = 0; G.throwAt = ''; G.calls = {}; G.linkOk = true; G.par = true; };
    const each1 = (): boolean => G.handles.length > 0 && G.handles.every((h) => h.deleted === 1);
    let keyN = 0;
    class GlProgram { _key = ++keyN; vertex = 'v'; fragment = 'f'; destroyed = false; destroy(): void { this.destroyed = true; this.vertex = this.fragment = ''; } }
    const ms = { showCellShadows: true, virusGlow: false, cellContours: false, jellyPhisycs: false, cellPhysicsMode: 'classic', graphics3d: false };
    const dObj = (o?: Record<string, unknown>): Record<string, unknown> => Object.assign({ destroyed: false, destroy(this: { destroyed: boolean }): void { this.destroyed = true; } }, o || {});
    function Buffer(this: unknown): object { return dObj(); }
    function Geometry(this: unknown): object { return dObj({ instanceCount: 1, buffers: [] }); }
    function Shader(this: unknown, o: Record<string, unknown>): object { return dObj({ glProgram: o['glProgram'], resources: o['resources'] }); }
    function Mesh(this: unknown, o: Record<string, unknown>): object { return dObj({ shader: o['shader'], geometry: o['geometry'], visible: true }); }
    function Container(this: unknown): object { return dObj({ addChild(c: { parent?: unknown }): void { c.parent = this; }, removeChild(c: { parent?: unknown }): void { c.parent = null; } }); }
    function UniformGroup(this: unknown): object { return { uniforms: { u_box: new Float32Array(4), u_z: 0 }, update(): void { } }; }
    const PIXI = { Buffer, BufferUsage: { VERTEX: 32, COPY_DST: 8 }, Geometry, GlProgram, Shader, Mesh, Container, UniformGroup, State: { for2d: (): object => ({}) } };
    const sb: Record<string, unknown> = {
        drawRender: {}, legendmod: {}, defaultmapsettings: ms, defaultSettings: {}, PIXI, console: { warn(): void { }, log(): void { } },
        lmMbShadowOn: (): boolean => false, lmMbShadowColor: (): null => null,
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2))
    };
    sb['window'] = sb;
    vm.createContext(sb);
    for (const file of ['render-pixi-gl.js', 'render-pixi-cells.js', 'render-pixi-init.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', file), 'utf8'), sb, { filename: file });
    const R = sb['drawRender'] as Record<string, unknown>;
    const call = (k: string, ...a: unknown[]): unknown => (R[k] as (...b: unknown[]) => unknown).apply(R, a);
    const gl = new FakeGl();
    const r: Record<string, unknown> = {};
    type Job = { prog: Handle; vs: Handle | null; fs: Handle | null; gone?: boolean };
    /* R12: a throw at the first attach, after both shaders and the program were made */
    reset(); G.throwAt = 'attachShader#1';
    let started: unknown = 'threw';
    try { started = call('_lmRawGlLinkStart', gl, 'v', 'f'); } catch (e) { started = 'threw'; }
    r['startThrow'] = started === null && G.handles.length === 3 && each1();
    /* a status question that throws: failed, each handle deleted once, a later free deletes nothing more */
    reset();
    const j1 = call('_lmRawGlLinkStart', gl, 'v', 'f') as Job;
    G.throwAt = 'getProgramParameter#1';
    let p1: unknown = 'threw';
    try { p1 = call('_lmRawGlLinkPoll', gl, j1, true); } catch (e) { p1 = 'threw'; }
    call('_lmRawGlLinkFree', gl, j1);
    r['pollThrow'] = p1 === -1 && each1() && call('_lmRawGlLinkPoll', gl, j1, true) === -1;
    /* an ordinary rejected link: the program deleted once (no second delete by the free after it) */
    reset(); G.linkOk = false;
    const j2 = call('_lmRawGlLinkStart', gl, 'v', 'f') as Job;
    const p2 = call('_lmRawGlLinkPoll', gl, j2, true);
    call('_lmRawGlLinkFree', gl, j2);
    r['rejectOnce'] = p2 === -1 && each1();
    /* a good link: shaders let go, the program kept */
    reset();
    const j3 = call('_lmRawGlLinkStart', gl, '#version 300 es\nv', 'f') as Job;
    r['linked'] = call('_lmRawGlLinkPoll', gl, j3, true) === 1 && j3.prog.deleted === 0 && G.handles.filter((h) => h.kind === 'shader').every((h) => h.deleted === 1);
    /* through the shadow pass owner: the second program's status question throws */
    const parts: unknown[] = [];
    const layer = { kids: [] as unknown[], addChild(c: { parent?: unknown }): void { this.kids.push(c); c.parent = this; }, removeChild(c: { parent?: unknown }): void { const i = this.kids.indexOf(c); if (i >= 0) this.kids.splice(i, 1); c.parent = null; } };
    const newP = (): Record<string, unknown> => ({ gl, lost: false, canvas: { width: 1600 }, cells: {}, fxDisc: dObj(), fxQuad: dObj(), parts: parts.splice(0), cellData: new Float32Array(0),
        layers: { cells: layer, text: {}, bands: {} }, renderer: { shader: { _getProgramData(): void { } } } });
    Object.assign(R, {
        _lmGlGen: 2, scale: 1, canvasWidth: 1600, _lmShadowSeen: (): boolean => true, _lmPixiRemovedFiltersFree: (): void => { },
        _lmGlslSoftDisc: () => ({ vs: '#version 300 es\nin vec2 a_gradA;\n gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);', fs: 'void main() {}' })
    });
    reset();
    const P1 = newP();
    R['_lmPixi'] = P1;
    /* (#1/#2 the first program's completion and link status, #4 the second program's link status) */
    G.throwAt = 'getProgramParameter#4';
    let ready: unknown = 'threw';
    try { ready = call('_lmPixiShadowReady', true); } catch (e) { ready = 'threw'; }
    r['ownerThrow'] = ready === false && !('shPass' in P1) && P1['shBad'] === 2 && each1() && G.handles.length === 6;
    /* R11: a restored context's warm-up with a built pass in P.parts: only the required program is collected */
    reset();
    layer.kids.length = 0;
    const P2 = newP();
    R['_lmPixi'] = P2;
    G.linkOk = true; G.par = true;
    G.throwAt = 'getProgramParameter#99999';
    /* (pending: the pass stays, its programs in P.parts by their meshes) */
    G.calls = {};
    const S2 = (call('_lmPixiShadowMake', P2) || null) as { prog: GlProgram; vProg: GlProgram; mesh: unknown } | null;
    const req = new GlProgram();
    (P2['parts'] as unknown[]).push({ shader: { glProgram: req } });
    const coll = S2 ? (call('_lmPixiWarmProgs', P2) as GlProgram[]) : [];
    r['warmExcludes'] = !!S2 && (P2['parts'] as unknown[]).length >= 2 && coll.indexOf(req) >= 0 && coll.indexOf(S2.prog) < 0 && coll.indexOf(S2.vProg) < 0;
    /* a warm-up holding the pass's programs (one queued, one started): the retired pass's leave it */
    if (S2) {
        const started2 = call('_lmRawGlLinkStart', gl, 'v', 'f') as Job;
        const reqJob = call('_lmRawGlLinkStart', gl, 'v', 'f') as Job;
        P2['warm'] = { gen: 2, par: true, todo: [S2.prog, req], jobs: [{ gp: req, job: reqJob }, { gp: S2.vProg, job: started2 }], age: 0, started: 2, adopted: 0, built: 0, failed: 0 };
        call('_lmPixiShadowRetire', P2, 2);
        const W = P2['warm'] as { todo: unknown[]; jobs: { gp: unknown; job: Job }[] };
        r['warmDrop'] = W.todo.length === 1 && W.todo[0] === req && W.jobs.length === 1 && W.jobs[0]!.gp === req &&
            started2.gone === true && started2.prog.deleted === 1 && !reqJob.gone && reqJob.prog.deleted === 0;
    } else r['warmDrop'] = false;
    const ok = Object.keys(r).length === 7 && Object.values(r).every((v) => v === true);
    check('#233 DLM-R11/R12 optional program links: a throw after allocation starts nothing and deletes each handle once, a throwing status question or a rejected link deletes each handle once (no double free), the shadow owner retires on a throwing poll instead of escaping, the warm-up never collects the shadow programs and a retired pass\'s queued and started warm links leave it (started one freed once)',
        ok, JSON.stringify(r));
}

/* 2-frame skin sheets (owner 2026-12-15: "these skins that are 50% and 50% should interchange instead with
 * some effect", "every 1 minute"): the real render-pixi-cell-pack.js _lmSkinSheetClock and _lmSkinFrame.
 * Each frame shows 60 s; a switch fades the old frame out in 200 ms and the new one in over the next 200 ms
 * (only a sheet whose two frames are made; any other skin keeps its frame and fade 1); the second frame is
 * asked for 2 s before its switch; the whole picture of a sheet (no cell canvas, e.g. its job was dropped) is
 * never drawn, both halves at once, and its cell canvas is asked for; a square picture is drawn as before. */
function skinSheetChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const sb: Record<string, unknown> = {
        drawRender: {}, legendmod: {}, defaultmapsettings: { gifSkins: false }, defaultSettings: {}, application: {}, ogario: {},
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2))
    };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-cell-pack.js'), 'utf8'), sb, { filename: 'render-pixi-cell-pack.js' });
    const R = sb['drawRender'] as Record<string, unknown>;
    const call = (k: string, ...a: unknown[]): unknown => (R[k] as (...b: unknown[]) => unknown).apply(R, a);
    /* the clock: [second frame shown, fade (2 decimals), second frame wanted] at times of the 2-minute cycle */
    const at = (t: number): string => {
        call('_lmSkinSheetClock', 1765000000000 - (1765000000000 % 120000) + t);
        return (R['_skinHalf'] ? 2 : 1) + ':' + Math.round((R['_skinFade'] as number) * 100) / 100 + (R['_skinWant2'] ? '+' : '');
    };
    const times = [0, 100, 199, 200, 300, 400, 30000, 57999, 58000, 59999, 60000, 60100, 60200, 60300, 60400, 90000, 119999];
    const clock = times.map(at).join(' ');
    const wantClock = '2:1+ 2:0.5+ 2:0.01+ 1:0 1:0.5 1:1 1:1 1:1 1:1+ 1:1+ 1:1+ 1:0.5+ 2:0+ 2:0.5+ 2:1+ 2:1+ 2:1+';
    check('2-frame skin sheets: each frame 60 s, a 400 ms fade at each switch (old frame out, new frame in), the second frame asked for 2 s before its switch',
        clock === wantClock, clock + '\nwant ' + wantClock);
    /* the frame lookup with a fake cache: a sheet (both frames made), a square skin, a sheet whose canvas is missing, a square picture without canvas */
    interface Pic { width: number; height: number; naturalWidth?: number; naturalHeight?: number; _lmVariant?: { sheet: boolean; purpose: string } }
    const canvas = (sheet: boolean, purpose: string): Pic => ({ width: 64, height: 64, _lmVariant: { sheet, purpose } });
    const picture = (w: number, h: number): Pic => ({ width: w, height: h, naturalWidth: w, naturalHeight: h });
    const cache: Record<string, Pic> = {
        sheet: picture(1024, 512), sheet_cached: canvas(true, 'cell-first'), sheet_cached3: canvas(true, 'cell-second'),
        square: picture(512, 512), square_cached: canvas(false, 'cell-first'),
        bare: picture(1024, 512), plain: picture(512, 512)
    };
    const asked: string[] = [];
    const app = { _lmSkinFrameNeed: (u: string, n: Pic | null, second: boolean): void => { asked.push(u + (n && !n._lmVariant ? ':picture' : '') + (second ? ':2' : '')); } };
    const look = (t: number, u: string): string => {
        at(t);
        const key = call('_lmSkinFrame', u, cache, app, { c3: u + '_cached3', c: u + '_cached' }) as string;
        const node = R['_lmSkinFrameNode'] as Pic | null;
        const name = node === null ? 'none' : Object.keys(cache).find((k) => cache[k] === node) || '?';
        return key + '/' + name + '/' + Math.round((R['_lmSkinFrameFade'] as number) * 100) / 100;
    };
    const rows: Array<[number, string, string]> = [
        [30000, 'sheet', 'sheet/sheet_cached/1'], [60100, 'sheet', 'sheet/sheet_cached/0.5'], [60300, 'sheet', 'sheet_cached3/sheet_cached3/0.5'],
        [90000, 'sheet', 'sheet_cached3/sheet_cached3/1'], [100, 'sheet', 'sheet_cached3/sheet_cached3/0.5'], [300, 'sheet', 'sheet/sheet_cached/0.5'],
        [30000, 'square', 'square/square_cached/1'], [60100, 'square', 'square/square_cached/1'], [90000, 'square', 'square/square_cached/1'],
        [30000, 'bare', 'bare/none/1'], [90000, 'bare', 'bare/none/1'],
        [30000, 'plain', 'plain/plain/1'], [90000, 'plain', 'plain/plain/1']
    ];
    const got = rows.map((r) => look(r[0], r[1]));
    const bad = rows.filter((r, i) => got[i] !== r[2]).map((r, i) => r[1] + '@' + r[0] + ': ' + got[i] + ' want ' + r[2]);
    check('2-frame skin sheets: the sheet alternates its two frames with the fade; a square skin keeps its frame (fade 1, no second frame); a sheet picture without its cell canvas is not drawn whole; a square picture is drawn as before',
        bad.length === 0, bad.join('\n'));
    asked.length = 0;
    look(30000, 'bare');
    look(59000, 'square');
    delete cache['sheet_cached3'];
    look(59000, 'sheet');
    look(30000, 'sheet');
    check('2-frame skin sheets: the frame need is told the sheet picture without canvas (its canvas is asked), and a sheet without its second frame asks it 2 s before the switch, not earlier',
        asked.join() === 'bare:picture,square:2,sheet:2,sheet', asked.join());
}

/* #256 RP-01: the opponent bands and the label pass walk the bodies the pack accepted (_lmGpuListFor)
 * instead of the whole world: the same cells in the same order, the same band floats; a list of another
 * array, another frame or an aborted attempt is not used (the full walk); no band can exist this frame
 * (_lmOppBandOn false): the band pass reads no cell. Visits are counted with a Proxy over the world array. */
function gpuListChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const ms: Record<string, unknown> = { oppColors: true, oppRings: false, cellContours: false };
    const LMs: Record<string, unknown> = { play: true, playerCellsMulti: [], gameMode: ':ffa' };
    const sb: Record<string, unknown> = {
        drawRender: {}, legendmod: LMs, defaultmapsettings: ms, defaultSettings: {}, application: {}, ogario: {},
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2))
    };
    sb['window'] = sb;
    vm.createContext(sb);
    for (const f of ['render-pixi-cell-pack.js', 'render-pixi-cells.js', 'render-pixi-label-atlas.js', 'render-scene-gate.js'])
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', f), 'utf8'), sb, { filename: f });
    const R = sb['drawRender'] as Record<string, unknown>;
    const call = (k: string, ...a: unknown[]): unknown => (R[k] as (...b: unknown[]) => unknown).apply(R, a);
    type C = { id: number; x: number; y: number; size: number; _lmGpuR: number; oppColor: string | null; _webglRendered: boolean; isFood?: boolean };
    const world: C[] = [];
    for (let i = 0; i < 400; i++) world.push({ id: i, x: i * 7, y: -i * 3, size: 30 + i, _lmGpuR: 31 + i, oppColor: i % 3 ? '#ff0000' : null, _webglRendered: i % 9 === 4 || i % 13 === 0 });
    let reads = 0;
    const counted = new Proxy(world, { get(t, k, r): unknown { if (typeof k === 'string' && /^\d+$/.test(k)) reads++; return Reflect.get(t, k, r); } });
    const P = {
        bandData: new Float32Array(8), bandBuf: { data: null as unknown, update(): void { } }, bandGeom: { instanceCount: 0 },
        bandU: { uniforms: { u_viewCenter: new Float32Array(2), u_viewScale: new Float32Array(2) }, update(): void { } }, bands: { visible: false }
    };
    const labels: number[] = [];
    Object.assign(R, {
        _lmPixi: P, scale: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600, _glSkinFrame: 5,
        _lmGlColorInt: (): number => 0xff0000, _lmLabelsOnFg: (): boolean => false, _lmGlMarks: (): void => { }, _lmGlMerge: (): void => { },
        drawPixiCellText: (c: C): void => { labels.push(c.id); }
    });
    /* the pack's accepted bodies (as _lmCellPack writes them) */
    const pack = (): void => {
        const L = call('_lmGpuListOpen') as C[];
        let n = 0;
        for (const c of world) if (c._webglRendered) L[n++] = c;
        call('_lmGpuListClose', counted, n);
    };
    const run = (): { reads: number; ids: string; floats: string } => {
        reads = 0; labels.length = 0;
        call('_lmPixiBands', counted, false);
        call('_lmTextPassCells', counted);
        const nB = P.bandGeom.instanceCount;
        return { reads, ids: labels.join(','), floats: Array.from(P.bandData.subarray(0, nB * 8)).join(',') };
    };
    const full = run();
    pack();
    const listed = run();
    const accepted = world.filter((c) => c._webglRendered).length;
    const sameOut = full.ids === listed.ids && full.floats === listed.floats && full.ids.length > 0 && full.floats.length > 0;
    const fewer = full.reads === 2 * world.length && listed.reads === 0;
    /* another frame: the full walk again */
    R['_glSkinFrame'] = 6;
    const otherFrame = run();
    /* this frame's list, then an aborted attempt drops it */
    pack();
    call('_lmAbortCellBatch', counted);
    const aborted = run();
    /* (the abort reset every flag: as the pack sets them) */
    world.forEach((c, i) => { c._webglRendered = i % 9 === 4 || i % 13 === 0; });
    /* another array (an ordered run's one cell): its own walk */
    pack();
    reads = 0; labels.length = 0;
    call('_lmTextPassCells', [world[4]]);
    const one = labels.join(',');
    /* no band can exist (opponent colours off): the band pass reads no cell and draws none */
    ms['oppColors'] = false;
    R['_glSkinFrame'] = 7;
    reads = 0;
    call('_lmPixiBands', counted, false);
    const offReads = reads;
    const offBand = call('_lmOppBand', world[1]) === null;
    ms['oppColors'] = true;
    const onBand = call('_lmOppBand', world[1]) === '#ff0000';
    check('#256 RP-01 accepted-body list: bands and labels from the pack list equal the full walk (same ids, same band floats) with 0 instead of ' + full.reads + ' world reads; another frame, an aborted attempt and another array walk the array; opponent colours off: the band pass reads no cell',
        sameOut && fewer && otherFrame.reads === full.reads && aborted.reads === full.reads && one === '4' && offReads === 0 && offBand && onBand && accepted > 0,
        JSON.stringify({ full: full.reads, listed: listed.reads, other: otherFrame.reads, aborted: aborted.reads, one, offReads, offBand, onBand, sameOut }));
}

/* #256 RP-02, RP-05, RP-06 (#253 ROOT-A07) on the real render scripts (every render-*.js in one context):
 * the jelly writer writes the cells its count accepted (one walk of the world, not two), with the depth of
 * their place in the array, the same cells a full walk accepts; the deformation offset ends as the full
 * walk ended it; a cell a packer found off screen is not asked again by the Canvas2D cell pass of that
 * frame (same cells painted, same redrawed counts) but is asked again for a new box (camera moved); the
 * compaction resets only flags a frame set. Plain cells, a 1500-cell world, PixiJS stand-ins. */
function gpuPassChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const dir = path.join(root, 'LMexpress', 'engine', 'core', 'render');
    const ms: Record<string, unknown> = { cellContours: false, virusGlow: true, noNames: false, autoHideNames: false, oppColors: false };
    const ds: Record<string, unknown> = { virusStrokeSize: 14, virusGlowSize: 20, virusGlowColor: '#00ff00', virusStrokeColor: '#33ff33', namesScale: 1 };
    const LMs: Record<string, unknown> = { hideSmallBots: false, camMinX: -3000, camMinY: -3000, camMaxX: 3000, camMaxY: 3000, play: false, playerCellsMulti: [], cells: [], cursorX: 0, cursorY: 0 };
    const none = (): null => null;
    const sb: Record<string, unknown> = {
        drawRender: {}, legendmod: LMs, defaultmapsettings: ms, defaultSettings: ds, application: { gameMode: ':ffa', setAutoHideCellInfo: (): boolean => false },
        ogario: {}, PIXI: {}, SpecialEffectPlayers: {}, _lmDlVirus: null, lmSkinsShown: (): boolean => false, lmOwnColorPlaying: (): boolean => false,
        lmColorInt: (c: string): number => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); return m ? parseInt(m[1]!, 16) : -1; },
        lmBodyColorOverride: none, lmJellyFanIndices: none, lmJellyBandIndices: none, lmClockMs: (): number => Date.now(), setTimeout: (): number => 0, clearTimeout: (): void => { },
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2))
    };
    sb['window'] = sb;
    vm.createContext(sb);
    for (const f of fs.readdirSync(dir).filter((n) => /^render-.*\.js$/.test(n))) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), sb, { filename: f });
    /* the shared virus class and fill owner the packers call (lmVirusMother, lmVirusMassMode, lmVirusFill:
     * cell-labels.js, #275), loaded as it is; its label methods go onto an inert prototype (#276 TEST-A2-02) */
    sb['ogarbasicassembly'] = function (): void { };
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'cell-labels.js'), 'utf8'), sb, { filename: 'cell-labels.js' });
    /* the world owner's jelly view test, which the packer's _lmJellyInView asks (#253 RP-03) */
    const wsJ = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'world-state.js'), 'utf8').replace(/\r\n/g, '\n'), 'world-state.js').symbol('jellyInView');
    vm.runInContext('Object.assign(legendmod, {' + wsJ + '});', sb);
    const R = sb['drawRender'] as Record<string, unknown>;
    const call = (k: string, ...a: unknown[]): unknown => (R[k] as (...b: unknown[]) => unknown).apply(R, a);
    type P = { x: number; y: number; rl: number };
    type C = {
        id: number; x: number; y: number; size: number; points: P[]; color: string; isFood: boolean; isVirus: boolean; invisible: boolean; removed: boolean; _lmMbPosDup: boolean;
        isEjected: boolean; targetNick: string; nick: string; skin: null; redrawed: number; oppColor: string | null; _webglRendered: boolean; _webglZ?: number; _lmGlowFg: number; _lmOffAt: number; _cellsIdx: number;
        _lmNickW?: number; _lmNickT?: string; _lmNickR: number; _lmNickS: number; _lmNickQ: number; isInView(): boolean; lmChatLine(): string | null
    };
    const world = (seed: number): C[] => {
        let s = seed;
        const rnd = (): number => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
        const out: C[] = [];
        for (let i = 0; i < 1500; i++) {
            const size = 20 + Math.floor(rnd() * 300), x = (rnd() - 0.5) * 14000, y = (rnd() - 0.5) * 14000, n = 12 + Math.floor(rnd() * 20), k = rnd();
            const pts: P[] = [];
            for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2; pts.push({ x: x + Math.cos(a) * size, y: y + Math.sin(a) * size, rl: size }); }
            const c: C = {
                id: i + 1, x, y, size, points: pts, color: '#' + (0x100000 + Math.floor(rnd() * 0xefffff)).toString(16), isFood: k < 0.15, isVirus: k > 0.95,
                invisible: k > 0.15 && k < 0.17, removed: k > 0.17 && k < 0.19, _lmMbPosDup: k > 0.19 && k < 0.21, isEjected: k > 0.21 && k < 0.24,
                targetNick: k > 0.5 ? 'n' + i : '', nick: '', skin: null, redrawed: 0, _webglRendered: k > 0.4 && k < 0.6, _lmGlowFg: k > 0.24 && k < 0.26 ? 3 : 0, _lmOffAt: 0, _cellsIdx: i,
                oppColor: k > 0.6 ? '#ff0000' : null,
                _lmNickR: size, _lmNickS: 1, _lmNickQ: 1,
                isInView(): boolean { return this.x + this.size > -3000 && this.x - this.size < 3000 && this.y + this.size > -3000 && this.y - this.size < 3000; },
                lmChatLine(): string | null { return k > 0.98 ? 'hi' : null; }
            };
            if (k > 0.8) { c._lmNickW = 400; c._lmNickT = c.targetNick; }
            out.push(c);
        }
        out.sort((a, b) => a.size - b.size || a.id - b.id);
        out.forEach((c, i) => { c._cellsIdx = i; });
        return out;
    };
    const setFrame = (fid: number, camX: number): void => {
        Object.assign(R, { scale: 0.5, camX, camY: -50, canvasWidth: 1600, canvasHeight: 900, _glSkinFrame: fid, _jellyFrameId: fid, glSkinArray: null, _lmPixi: {}, _lmPxOrd: false,
            glJellyStride: 11, glJellyStrokeStride: 7, ctx: {}, _lmPxSlots: false });
    };
    const offOrig = R['_lmCellOffScreen'] as (...a: unknown[]) => boolean;
    let asks = 0;
    R['_lmCellOffScreen'] = function (this: unknown, ...a: unknown[]): boolean { asks++; return offOrig.apply(this, a); };
    const drawn: number[] = [];
    R['drawLegendWorldDeformedCanvasCell'] = (c: C): void => { drawn.push(c.id); };
    R['_lmLabelsOnFg'] = (): boolean => false;
    /* jelly: what a full walk accepts, by the module's own tests (count only; the writer's own glow test after) */
    setFrame(3, 100);
    const W = world(1);
    LMs['cells'] = W;
    const flagsSet = W.filter((c) => c._webglRendered && !c.removed).length;
    let flagWrites = 0;
    for (const c of W) {
        let v = c._webglRendered;
        Object.defineProperty(c, '_webglRendered', { configurable: true, enumerable: true, get: () => v, set: (n: boolean) => { flagWrites++; v = n; } });
    }
    call('_lmFrameCompact');
    const compactOk = flagWrites === flagsSet && W.every((c) => !c._webglRendered);
    for (const c of W) { const v = c._webglRendered; delete (c as Partial<C>)._webglRendered; c._webglRendered = v; }
    const cells = LMs['cells'] as C[];
    const st = call('_lmCellCullFrame') as Record<string, unknown>;
    const want: string[] = [];
    cells.forEach((c, i) => {
        if (c.invisible || c.removed || c.isFood || c._lmMbPosDup || c._lmGlowFg === 3) return;
        if (!(call('_lmJellyInView', c, 0) as boolean) || offOrig.call(R, c, st)) return;
        want.push(c.id + '@' + (0.9 - i / (cells.length - 1) * 0.89).toFixed(9));
    });
    let reads = 0;
    const counted = new Proxy(cells, { get(t, k, r): unknown { if (typeof k === 'string' && /^\d+$/.test(k)) reads++; return Reflect.get(t, k, r); } });
    asks = 0;
    const jn = call('_lmJellyPack', counted);
    const packAsks = asks;
    const got = cells.filter((c) => c._webglRendered).map((c) => c.id + '@' + (c._webglZ as number).toFixed(9));
    const packReads = reads;
    const jellyOk = jn === 1 && want.length > 20 && got.join() === want.join() && packReads === cells.length;
    /* PERF256-V02: the real pack's list feeds the bands and the label pass as the full walk does (same
     * label ids in order, same band floats), and a PixiJS teardown (_lmPixiDrop) keeps no cell of it */
    const PB = {
        bandData: new Float32Array(8), bandBuf: { data: null as unknown, update(): void { } }, bandGeom: { instanceCount: 0 },
        bandU: { uniforms: { u_viewCenter: new Float32Array(2), u_viewScale: new Float32Array(2) }, update(): void { } }, bands: { visible: false }
    };
    const labelIds: number[] = [];
    Object.assign(R, { _lmPixi: PB, _lmGlColorInt: (): number => 0xff0000, _lmGlMarks: (): void => { }, _lmGlMerge: (): void => { },
        drawPixiCellText: (c: C): void => { labelIds.push(c.id); } });
    Object.assign(LMs, { play: true, gameMode: ':ffa' });
    Object.assign(ms, { oppColors: true, oppRings: false });
    const consumers = (): string => {
        labelIds.length = 0;
        call('_lmPixiBands', counted, true);
        call('_lmTextPassCells', counted);
        return labelIds.join() + '#' + Array.from(PB.bandData.subarray(0, PB.bandGeom.instanceCount * 8)).join();
    };
    reads = 0;
    const viaList = consumers(), listReads = reads;
    const src0 = R['_lmGpuLSrc'];
    R['_lmGpuLSrc'] = null;
    reads = 0;
    const viaWalk = consumers(), walkReads = reads;
    R['_lmGpuLSrc'] = src0;
    const consumersOk = viaList === viaWalk && labelIds.length > 20 && PB.bandGeom.instanceCount > 5 && listReads === 0 && walkReads === 2 * cells.length;
    Object.assign(ms, { oppColors: false });
    LMs['play'] = false;
    R['_lmPixi'] = { state: 'on' };
    let dropThrew = '';
    try { call('_lmPixiDrop'); } catch (e: unknown) { dropThrew = e instanceof Error ? e.message : String(e); }
    const gl = R['_lmGpuL'] as unknown[] | undefined, jc = R['_lmJCandC'] as unknown[] | undefined;
    const teardownOk = !dropThrew && call('_lmGpuListFor', counted) === null && (!gl || gl.length === 0) && (!jc || jc.length === 0);
    /* #253 ROOT-RENDER-02: an aborted pack (a count, capacity or write failure: the frame goes to the fallback)
     * keeps no candidate of its count either; the reused arrays stay (emptied, not replaced) */
    {
        const abC = [{ _webglRendered: true }, { _webglRendered: true }], abJc: unknown[] = [abC[0], abC[1]], abJi = [0, 1];
        Object.assign(R, { _lmJCandC: abJc, _lmJCandI: abJi });
        const abRet = call('_lmAbortCellBatch', abC);
        check('#253 ROOT-RENDER-02: an aborted cell batch drops the jelly count\'s candidates (the reused arrays emptied) as well as the accepted-body list',
            abRet === -1 && R['_lmJCandC'] === abJc && abJc.length === 0 && R['_lmJCandI'] === abJi && abJi.length === 0 && call('_lmGpuListFor', counted) === null && abC.every((c) => !c._webglRendered),
            JSON.stringify({ abRet, c: abJc.length, i: abJi.length }));
    }
    /* #256 PERF256-R02: the real pack's candidates live only as long as the attempt that counted them: an
     * abort before the truncation (a missing perimeter) or after the count (capacity), a refused gate (a
     * sustained fallback), a failed scene and a Classic frame after Jelly empty the same arrays; Jelly again
     * rebuilds exactly the first frame's bodies into them */
    {
        const jcA = R['_lmJCandC'] as unknown[], jiA = R['_lmJCandI'] as number[];
        const reJelly = (fid: number): number => { setFrame(fid, 100); return call('_lmJellyPack', cells) as number; };
        const kept = (): boolean => R['_lmJCandC'] === jcA && R['_lmJCandI'] === jiA && jcA.length === 0 && jiA.length === 0;
        const bodies = (): string => cells.filter((c) => c._webglRendered).map((c) => c.id + '@' + (c._webglZ as number).toFixed(9)).join();
        const r0 = reJelly(10), n0 = jcA.length, first = bodies();
        const mid = jcA[Math.floor(n0 / 2)] as C, midPts = mid.points;
        mid.points = [];
        const rNoPts = reJelly(11);
        mid.points = midPts;
        const abortBeforeTrunc = rNoPts === -1 && kept();
        reJelly(12);
        const capOrig = R['ensureWebGLJellyCapacity'];
        R['ensureWebGLJellyCapacity'] = (): boolean => false;
        const rCap = reJelly(13);
        R['ensureWebGLJellyCapacity'] = capOrig;
        const abortAfterCount = rCap === -1 && kept();
        /* a sustained fallback: the gate refuses frame after frame (no ordered retry) */
        reJelly(14);
        const gateOrig = R['canUseWebGLScene'];
        R['canUseWebGLScene'] = (): boolean => false;
        Object.assign(R, { _lmPixi: {}, _lmGlWhy: -1 });
        let refusals = 0;
        for (let f = 0; f < 3; f++) if (call('_lmPixiCanScene', cells) === false) refusals++;
        R['canUseWebGLScene'] = gateOrig;
        const gl2 = R['_lmGpuL'] as unknown[] | undefined;
        const sustained = refusals === 3 && kept() && call('_lmGpuListFor', cells) === null && (!gl2 || gl2.length === 0);
        reJelly(15);
        call('_lmPixiAbortCellScene', {});
        const sceneAbort = kept();
        /* Jelly -> Classic -> Jelly: drawPixiCellScene with the physics off (the classic pack stubbed: 0 bodies) */
        reJelly(16);
        const nJ = jcA.length;
        const actOrig = R['_lmPixiActive'], packOrig = R['_lmCellPack'];
        let classicPacks = 0;
        Object.assign(R, { _lmPixi: { cells: {}, cellMax: 1 << 20, cellData: null }, _lmPixiActive: (): boolean => true,
            _lmCellPack: (): number => { classicPacks++; return 0; }, _lm3dOnF: 0 });
        sb['performance'] = { now: (): number => 0 };
        const classicRet = call('drawPixiCellScene', cells);
        Object.assign(R, { _lmPixiActive: actOrig, _lmCellPack: packOrig, _lmPixi: {} });
        const toClassic = classicRet === true && classicPacks === 1 && nJ > 20 && kept();
        const rBack = reJelly(17);
        const backOk = r0 === 1 && rBack === 1 && n0 > 20 && jcA.length === n0 && R['_lmJCandC'] === jcA && bodies() === first;
        check('#256 PERF256-R02: the jelly count\'s candidates are emptied (same arrays) on an abort before the truncation and after the count, a sustained gate fallback, a failed scene and a Classic frame after Jelly; Jelly again packs the same bodies',
            abortBeforeTrunc && abortAfterCount && sustained && sceneAbort && toClassic && backOk,
            JSON.stringify({ r0, n0, abortBeforeTrunc, abortAfterCount, refusals, sustained, sceneAbort, classicRet, classicPacks, nJ, toClassic, rBack, backOk }));
    }
    /* #276 A2-GFX-02: Virus mass display Simple fill ring in the jelly pack: each fed virus the pack accepts
     * gets one more band, a disc from its centre to the shared lmVirusFill radius in the stroke colour at 0.45
     * (Off, then Simple, then Off again: no band left over); an unfed one none */
    {
        const pack = (fid: number, mode: number): { r: number; bands: Map<number, number>; disc: Map<number, string> } => {
            ms['virMassType'] = mode;
            setFrame(fid, 100);
            const r = call('_lmJellyPack', cells) as number;
            const bands = new Map<number, number>(), disc = new Map<number, string>();
            const db = R['glJellyDrawBands'] as ArrayLike<number>, ss = R['glJellyDrawStrokeStarts'] as ArrayLike<number>;
            const sd = R['glJellyStrokeVertexData'] as Float32Array;
            for (const c of cells) {
                if (!c.isVirus || !c._webglRendered) continue;
                const k = (c as unknown as { _lmJellyI: number })._lmJellyI, n = c.points.length, b = db[k]!;
                bands.set(c.id, b);
                const o = (ss[k]! + (b - 1) * n * 2) * 7;
                disc.set(c.id, [Math.hypot(sd[o]! - c.x, sd[o + 1]! - c.y), Math.hypot(sd[o + 7]! - c.x, sd[o + 8]! - c.y), sd[o + 5]!, sd[o + 12]!].map((v) => v.toFixed(2)).join());
            }
            return { r, bands, disc };
        };
        const off = pack(20, 0), simple = pack(21, 3), back = pack(22, 0);
        delete ms['virMassType'];
        let fed = 0, unfed = 0, discOk = true;
        for (const [id, b] of simple.bands) {
            const c = cells.find((x) => x.id === id)!;
            const fr = (sb['lmVirusFill'] as (s: number, m: number, mo: boolean) => number)(c.size, ~~(c.size * c.size / 100), (c as unknown as { _lmMotherVirus?: boolean })._lmMotherVirus === true);
            if (fr > 0) {
                fed++;
                if (b !== off.bands.get(id)! + 1 || simple.disc.get(id) !== ['0.00', fr.toFixed(2), '0.45', '0.45'].join()) discOk = false;
            } else {
                unfed++;
                if (b !== off.bands.get(id)) discOk = false;
            }
        }
        check('#276 A2-GFX-02: the jelly pack draws the Simple fill ring of each fed virus (one band from its centre to the lmVirusFill radius at 0.45), none for an unfed one, and no band left over after Simple is turned off',
            off.r === 1 && simple.r === 1 && back.r === 1 && fed > 0 && discOk && [...back.bands].every(([id, b]) => off.bands.get(id) === b),
            JSON.stringify({ fed, unfed, discOk, off: off.r, simple: simple.r, back: back.r }));
    }
    /* #276 A2-GFX-04 (colour): inside the 201-220 hysteresis band the class stays, the colours follow the theme */
    {
        const vm1 = sb['lmVirusMother'] as (c: Record<string, unknown>, m: number) => boolean;
        const keep = { ...ds };
        Object.assign(ds, { virusColor: '#00ff00', virusStrokeColor: '#006600', mVirusColor: '#ff0000', mVirusStrokeColor: '#660000' });
        const nv: Record<string, unknown> = {}, mv: Record<string, unknown> = {}, first: Record<string, unknown> = {};
        const cls0 = [vm1(nv, 190), vm1(mv, 230)];
        Object.assign(ds, { virusColor: '#00aaff', virusStrokeColor: '#005577', mVirusColor: '#ff8800', mVirusStrokeColor: '#884400' });
        const cls1 = [vm1(nv, 210), vm1(mv, 210), vm1(first, 210)];
        const got = [nv['virusColor'], nv['virusStroke'], mv['virusColor'], mv['virusStroke'], first['virusColor']].join();
        for (const k of Object.keys(ds)) delete ds[k];
        Object.assign(ds, keep);
        check('#276 A2-GFX-04: a virus in the 201-220 band keeps its normal / mother class but takes a theme colour change at once (a first seen one is normal)',
            cls0.join() === 'false,true' && cls1.join() === 'false,true,false' && got === '#00aaff,#005577,#ff8800,#884400,#00aaff', got);
    }
    /* #276 A2-GFX-03: a Custom Map Logo alone (no scene, Custom Background hidden) lets a shown Dying Light scene go,
     * as the background layer does without the logo, so the scene is never drawn again later */
    {
        const bgs = R['_lmMapBg'] as Record<string, unknown>;
        const scene = { _src: 'scene', complete: true, naturalWidth: 4 };
        Object.assign(bgs, { cur: scene, dl: true, next: null, theme: null });
        const had = { dl: sb['_lmDl'], img: sb['Image'] };
        sb['_lmDl'] = false;
        sb['Image'] = function (this: Record<string, unknown>): void { this['complete'] = false; this['naturalWidth'] = 0; };
        Object.assign(ds, { customMapLogo: 'logo.png', customBackground: 'theme.png' });
        ms['showCustomMapBg'] = false;
        let threw = '';
        try { call('drawCustomBackgrounds', { globalAlpha: 1, save(): void { }, restore(): void { }, drawImage(): void { } }); } catch (e: unknown) { threw = e instanceof Error ? e.message : String(e); }
        const gone = !threw && bgs['dl'] === false && bgs['cur'] === null;
        delete ds['customMapLogo']; delete ds['customBackground']; delete ms['showCustomMapBg'];
        sb['_lmDl'] = had.dl; sb['Image'] = had.img;
        check('#276 A2-GFX-03: a logo-only background frame lets the retired Dying Light scene go (no old scene drawn when Custom Background comes back)', gone, threw || JSON.stringify({ dl: bgs['dl'], cur: !!bgs['cur'] }));
    }
    /* #276 A2-GFX-04 (clock), A2-GFX-05, A2-GFX-06: the frame start gives the PixiJS recovery the monotonic frame
     * time; unthrottled mass labels forget the last shown text; the Canvas Simple fill takes the visible stroke */
    {
        const rf = fs.readFileSync(path.join(dir, 'render-frame.js'), 'utf8');
        const la = fs.readFileSync(path.join(dir, 'render-pixi-label-atlas.js'), 'utf8');
        const cm = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'cell-model.js'), 'utf8');
        check('#276 A2-GFX-04 (clock): the frame start passes renderStarted (performance.now), not the wall clock, to the PixiJS loss wait and retry',
            /this\._lmGlFrameStart\(this\.renderStarted\)/.test(rf) && !/this\._lmGlFrameStart\(_now\)/.test(rf));
        check('#276 A2-GFX-05: mass update interval 0 drops the last shown text of the cell, so a positive interval again never rolls back to it',
            /if \(massMu > 0\) \{[\s\S]{0,900}?\}\s*else if \(this\._lmMassShown\) \{[\s\S]{0,300}?this\._lmMassShown\.delete\(cell\);/.test(la));
        check('#276 A2-GFX-06: the Canvas Simple fill ring is drawn in the virus\'s visible stroke colour (dynamic Virus Colors included), as the GPU shader',
            /var _lmVirStroke = style\.strokeStyle;/.test(cm) && /style\.fillStyle = _lmVirStroke;/.test(cm) && !/style\.fillStyle = this\.virusStroke \|\| defaultSettings\.virusStrokeColor;/.test(cm));
        const lp = fs.readFileSync(path.join(dir, 'render-pixi-land-pack.js'), 'utf8');
        check('#276 A2-GFX-08: the Expanding Land deformed border emits its glow only for a positive glow size (_lmBorderGlowBlur, size 0 is the plain border as with the glow off)',
            /var glowSize = defaultmapsettings\.borderGlow \? this\._lmBorderGlowBlur\(\) : 0;\s*if \(glowSize > 0\) \{\s*var glowRGBA =/.test(lp));
        const ws = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'world-state.js'), 'utf8');
        check('#264 round-liquid: liquidContour marks un-deformed non-virus cells with _lmLqRound so Canvas2D fallback skips 128-vertex clip/stroke on circular cached skins',
            /cell\._lmLqRound = !shaped && !cell\.isVirus \? drawRender\._jellyFrameId : 0;/.test(ws) &&
            /var _lmRoundLiquid =/.test(cm) && /_useDynamicJellyPath\s+&&\s+_lmRoundLiquid/.test(cm) &&
            /node\._lmCircle/.test(cm));
    }
    /* #264 label-atlas-perf: batched own-texture stage flushing, _lmMassTex LRU promotion on hit, and
     * _lmTextIdle preserving bank 0 during brief PixiJS menu/pause breaks */
    {
        const keepR: Record<string, unknown> = {};
        const rKeys = ['_lmTextAtlas', '_lmTextAtlasGet', '_lmTextAtlasSlot', '_lmTextAtlasDrop', '_lmTextGl', '_lmTextOk',
            '_lmPixi', '_lmTextBatchOn', '_lmTextBatchN', '_lmTextFlush', '_lmTextPassAt', '_lmTextFrame', '_lmTextBytes',
            '_lmMassTex', '_lmMassBytes', '_lmMassTouched', '_lmMassSpent', '_lmMassForced', '_lmMassBusy', '_lmMassLag',
            '_lmMassDrawn', '_lmMassShown', '_lmTextIdleTimer', '_lmTextIdleDraining', '_lmRawGlStageCopy', '_lmRawGlOwnPut',
            '_lmRawGlLost', '_lmRawGlAtlasFree', '_lmGlGen', 'glTextCache', '_textCanvas'];
        for (const k of rKeys) keepR[k] = R[k];
        const keepPixi = sb['PIXI'];
        try {
            let premulQueries = 0, copy2dCalls = 0, stageFlushes = 0, bankDrops = 0, freeCalls = 0;
            const fakeGl = {
                ACTIVE_TEXTURE: 0x84E0, TEXTURE0: 0x84C0, TEXTURE1: 0x84C1, TEXTURE_2D: 0x0DE1,
                TEXTURE_2D_ARRAY: 0x8C1A, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
                READ_FRAMEBUFFER: 0x8CA8, READ_FRAMEBUFFER_BINDING: 0x8CAA,
                COLOR_ATTACHMENT0: 0x8CE0, UNSIGNED_BYTE: 0x1401, RGBA: 0x1908,
                TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
                TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
                LINEAR: 0x2601, NEAREST: 0x2600, CLAMP_TO_EDGE: 0x812F,
                getParameter: (p: number): unknown => { if (p === 0x9241) premulQueries++; return p === 0x84E0 ? 0x84C0 : null; },
                activeTexture: (): void => { }, bindTexture: (): void => { }, bindFramebuffer: (): void => { },
                createTexture: (): Record<string, unknown> => ({}), createFramebuffer: (): Record<string, unknown> => ({}),
                texImage2D: (): void => { }, texSubImage2D: (): void => { },
                texParameteri: (): void => { }, framebufferTexture2D: (): void => { },
                copyTexSubImage2D: (): void => { copy2dCalls++; }, copyTexSubImage3D: (): void => { },
                isContextLost: (): boolean => false, deleteTexture: (): void => { }, deleteFramebuffer: (): void => { }
            };
            const stage = { canvas: { width: 1024, height: 512 }, ctx: {}, tex: null, fb: null, x: 0, y: 0, rowH: 0, w: 0, n: 0, list: [] as unknown[], cost: 0 };
            const atlas = { gl: fakeGl, banks: [{ tex: {}, start: 0, n: 1, idle: 0, sync: null, due: -1, src: { destroy(): void { } } }, { tex: {}, start: 1, n: 1, idle: 0, sync: null, due: -1, src: { destroy(): void { } } }], code: [0, 4096], layers: 2, w: 2048, h: 1024, alloc: { w: 2048, h: 1024, maxPages: 4, pages: [], freed: 0 }, reclaimFrame: -1, adoptFrame: -1, adoptN: 0, stage };
            let nextTexId = 1;
            sb['PIXI'] = { TextureSource: function (this: Record<string, unknown>): void { this['destroyed'] = false; this['destroy'] = (): void => { this['destroyed'] = true; }; } };
            R['_lmPixi'] = { text: true, lost: false, frameN: 1, renderer: { texture: { getGlSource: (): Record<string, unknown> => ({ texture: { id: nextTexId++ } }) } }, textOwnRetire: [] };
            R['_lmTextGl'] = (): unknown => fakeGl;
            R['_lmRawGlLost'] = (): boolean => false;
            R['_lmTextAtlas'] = atlas;
            R['_lmTextAtlasGet'] = (): unknown => atlas;
            R['_lmTextAtlasSlot'] = (): null => null;
            R['_lmGlGen'] = 1;
            R['_lmTextBatchOn'] = true;
            R['_lmTextBatchN'] = 0;
            const origStageCopy = keepR['_lmRawGlStageCopy'] as (gl: unknown, a: unknown, st: unknown, list: unknown[]) => void;
            R['_lmRawGlStageCopy'] = function (glArg: unknown, aArg: unknown, stArg: unknown, listArg: unknown[]): void {
                stageFlushes++;
                return origStageCopy.call(R, glArg, aArg, stArg, listArg);
            };
            const e1: Record<string, unknown> = {}, e2: Record<string, unknown> = {}, e3: Record<string, unknown> = {};
            stage.n = 3; stage.w = 90; stage.y = 0; stage.rowH = 20;
            const s1 = !!call('_lmTextStore', e1, 30, 20, [30, 20, 0, 0]);
            const s2 = !!call('_lmTextStore', e2, 30, 20, [30, 20, 30, 0]);
            const s3 = !!call('_lmTextStore', e3, 30, 20, [30, 20, 60, 0]);
            const flushesBefore = stageFlushes;
            call('_lmTextStageFlush');
            const batchOk = s1 && s2 && s3 && flushesBefore === 0 && stageFlushes === 1 && copy2dCalls === 3 && premulQueries === 0 && !!e1['tex'] && !!e2['tex'] && !!e3['tex'];
            // #291: a failed standalone copy invalidates only the exact queued
            // texture, not an entry already updated to a newer backing.
            const failedTex = e1['tex'], failedSrc = e1['pxSrc'] as Record<string, unknown>, newTex = e2['tex'];
            call('_lmTextStageQuarantine', atlas, [{ slot: null, ownTex: failedTex, ownEntry: e1 }, { slot: null, ownTex: {}, ownEntry: e2 }]);
            check('#291 failed standalone staging retires only the affected backing', e1['tex'] === null && failedSrc['destroyed'] === true && e2['tex'] === newTex);

            /* _lmMassTex LRU promotion on hit */
            const mPool = new Map<Record<string, unknown>, Record<string, unknown>>();
            const cA = { id: 1 }, cB = { id: 2 };
            const smKey = '';
            const fullStyle = '700 12px Ubuntu|#fff||0';
            mPool.set(cA, { tex: null, slot: { freed: false }, w: 10, h: 10, bytes: 400, txt: '100', style: fullStyle, at: 0, due: 1e12, frame: 0, _sm: { fill: '#fff', stroke: '', sw: 0, fontRev: 0, style: fullStyle } });
            mPool.set(cB, { tex: null, slot: { freed: false }, w: 10, h: 10, bytes: 400, txt: '200', style: fullStyle, at: 0, due: 1e12, frame: 0 });
            Object.assign(cA, { _lmMassStyle: { font: '700 12px Ubuntu', fill: '#fff', stroke: '', sw: 0, fontRev: 0, style: fullStyle } });
            R['_lmMassTex'] = mPool;
            R['_lmTextFrame'] = 2;
            call('_lmMassTexture', cA, '100', '700 12px Ubuntu', '#fff', '', 0);
            const lruOrder = [...mPool.keys()].map((x) => x['id']).join(',');

            /* _lmTextIdle keeps bank 0 while _lmTextOk() is true (10s), releases all when !_lmTextOk() (2s) */
            const origDrop = keepR['_lmTextAtlasDrop'] as (a: unknown) => void;
            R['_lmTextAtlasDrop'] = (a: unknown): void => { bankDrops++; origDrop.call(R, a); };
            R['_lmRawGlAtlasFree'] = (): void => { freeCalls++; };
            R['glTextCache'] = new Map();
            R['_lmMassTex'] = new Map();
            R['_lmTextAtlas'] = atlas;
            R['_lmTextOk'] = (): boolean => true;
            R['_lmTextPassAt'] = Date.now() - 15000;
            call('_lmTextIdle');
            if (R['_lmTextIdleTimer']) { clearTimeout(R['_lmTextIdleTimer'] as ReturnType<typeof setTimeout>); R['_lmTextIdleTimer'] = 0; }
            const keptBank0 = bankDrops === 1 && atlas.banks.length === 1 && R['_lmTextAtlas'] === atlas && freeCalls === 0;
            R['_lmTextOk'] = (): boolean => false;
            R['_lmTextPassAt'] = Date.now() - 3000;
            call('_lmTextIdle');
            if (R['_lmTextIdleTimer']) { clearTimeout(R['_lmTextIdleTimer'] as ReturnType<typeof setTimeout>); R['_lmTextIdleTimer'] = 0; }
            const freedWhenOff = bankDrops === 2 && atlas.banks.length === 0 && R['_lmTextAtlas'] === null && freeCalls === 1;
            void smKey;
            const keepSkinPut = R['_lmSkinPut'], keepSkinPutGl = R['_lmSkinPutGl'];
            const origRawStageCopy = keepR['_lmRawGlStageCopy'] as (gl: unknown, a: unknown, st: unknown, list: unknown[]) => void;
            let lutPremulTrue = 0, lutPremulFalse = 0, lutDraws = 0, fbStatusRet = 0x8CD5, lutFbFalse = 0;
            const makeLutGl = (): Record<string, unknown> => ({
                ACTIVE_TEXTURE: 0x84E0, TEXTURE0: 0x84C0, TEXTURE1: 0x84C1, TEXTURE2: 0x84C2, TEXTURE3: 0x84C3,
                TEXTURE_2D: 0x0DE1, TEXTURE_2D_ARRAY: 0x8C1A, TEXTURE_BINDING_2D: 0x8069, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
                READ_FRAMEBUFFER: 0x8CA8, DRAW_FRAMEBUFFER: 0x8CA9, DRAW_FRAMEBUFFER_BINDING: 0x8CA6, CURRENT_PROGRAM: 0x8B8D,
                VERTEX_ARRAY_BINDING: 0x85B5, VIEWPORT: 0x0BA2, BLEND: 0x0BE2, DEPTH_TEST: 0x0B71, SCISSOR_TEST: 0x0C11,
                CULL_FACE: 0x0B44, STENCIL_TEST: 0x0B90, DITHER: 0x0BD0, FRAMEBUFFER_COMPLETE: 0x8CD5, COLOR_ATTACHMENT0: 0x8CE0,
                UNSIGNED_BYTE: 0x1401, RGBA: 0x1908, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, NEAREST: 0x2600, TRIANGLES: 0x0004,
                getParameter: (p: number): unknown => p === 0x84E0 ? 0x84C0 : p === 0x0BA2 ? [0, 0, 100, 100] : null,
                pixelStorei: (p: number, v: unknown): void => {
                    if (p === 0x9241) {
                        if (v === true) lutPremulTrue++;
                        else if (fbStatusRet === 0x8CD5 && v === false && lutDraws === 0) lutPremulFalse++;
                        else if (fbStatusRet !== 0x8CD5 && v === false) lutFbFalse++;
                    }
                },
                isEnabled: (): boolean => false, enable: (): void => { }, disable: (): void => { },
                useProgram: (): void => { }, bindVertexArray: (): void => { }, viewport: (): void => { },
                drawArrays: (mode: number, _f: number, c: number): void => { if (mode === 0x0004 && c === 3) lutDraws++; },
                checkFramebufferStatus: (target: number): number => target === 0x8CA9 ? fbStatusRet : 0x8CD5,
                activeTexture: (): void => { }, bindTexture: (): void => { }, bindFramebuffer: (): void => { },
                createTexture: (): Record<string, unknown> => ({}), createFramebuffer: (): Record<string, unknown> => ({}),
                texImage2D: (): void => { }, texSubImage2D: (): void => { }, texParameteri: (): void => { }, framebufferTexture2D: (): void => { },
                copyTexSubImage2D: (): void => { }, copyTexSubImage3D: (): void => { }, isContextLost: (): boolean => false,
                deleteTexture: (): void => { }, deleteFramebuffer: (): void => { }
            });
            const lutGl = makeLutGl();
            R['_lmSkinPut'] = { prog: {}, vao: {}, lut: {} };
            R['_lmSkinPutGl'] = lutGl;
            const stGpu: Record<string, unknown> = { canvas: { width: 1024, height: 512 }, ctx: {}, tex: null, fb: null, x: 0, y: 0, rowH: 20, w: 64, n: 1, list: [], cost: 0 };
            origRawStageCopy.call(R, lutGl, { gl: lutGl, banks: [] }, stGpu, []);
            const stFbFail: Record<string, unknown> = { canvas: { width: 1024, height: 512 }, ctx: {}, tex: null, fb: null, x: 0, y: 0, rowH: 20, w: 64, n: 1, list: [], cost: 0 };
            fbStatusRet = 0;
            origRawStageCopy.call(R, lutGl, { gl: lutGl, banks: [] }, stFbFail, []);
            const badStageGl = { ...lutGl, checkFramebufferStatus: (): number => 0 };
            const incompleteStage: Record<string, unknown> = { canvas: { width: 1024, height: 512 }, ctx: {}, tex: null, fb: null, x: 0, y: 0, rowH: 20, w: 64, n: 1, list: [], cost: 0 };
            let incompleteRejected = false;
            try { origRawStageCopy.call(R, badStageGl, { gl: badStageGl, banks: [] }, incompleteStage, []); }
            catch (err) { incompleteRejected = String(err).includes('framebuffer incomplete'); }
            check('#291 incomplete staging framebuffer is rejected before upload/copy', incompleteRejected);
            // Direct (non-staged) atlas uploads redefine their scratch image.
            // WebGL can reject the copy without throwing, so an incomplete
            // framebuffer must retire the scratch handles before publishing a slot.
            const rawAtlasPut = R['_lmRawGlAtlasPut'] as (gl: unknown, a: unknown, bank: unknown, slot: unknown, w: number, h: number) => boolean;
            let directCopies = 0, directDeletes = 0, directComplete = false;
            const directGl = { ...makeLutGl(),
                checkFramebufferStatus: (): number => directComplete ? 0x8CD5 : 0,
                copyTexSubImage3D: (): void => { directCopies++; },
                deleteTexture: (): void => { directDeletes++; },
                deleteFramebuffer: (): void => { directDeletes++; } };
            const directAtlas: Record<string, unknown> = { gl: directGl, upTex: null, upFb: null };
            const directOwner = { _lmUpPremul: true, _textCanvas: { width: 30, height: 20 } };
            const directBank = { tex: {}, start: 0 }, directSlot = { x: 0, y: 0, page: 0 };
            const badDirect = rawAtlasPut.call(directOwner, directGl, directAtlas, directBank, directSlot, 30, 20);
            const directClean = directAtlas['upTex'] === null && directAtlas['upFb'] === null && directDeletes === 2;
            const noBadCopy = directCopies === 0;
            directComplete = true;
            const goodDirect = rawAtlasPut.call(directOwner, directGl, directAtlas, directBank, directSlot, 30, 20);
            check('#291 LM-05: incomplete direct atlas upload rejects the slot, cleans scratch handles, and retries on a complete framebuffer',
                !badDirect && directClean && noBadCopy && goodDirect && directCopies === 1,
                JSON.stringify({ badDirect, directClean, noBadCopy, goodDirect, directCopies }));
            R['_lmSkinPut'] = keepSkinPut;
            R['_lmSkinPutGl'] = keepSkinPutGl;
            const stageLutOk = lutPremulTrue >= 1 && lutPremulFalse === 0 && lutDraws === 1 && !!stGpu['preTex'] && stGpu['unpremulOk'] === true &&
                lutFbFalse >= 1 && stFbFail['unpremulOk'] === false && stFbFail['preTex'] === null;
            check('#264 label-atlas-perf: batched overflow ownTex stage copies once per flush, _lmMassTex promotes cache hits, and _lmTextIdle preserves bank 0 while active',
                batchOk && lruOrder === '2,1' && keptBank0 && freedWhenOff && stageLutOk,
                JSON.stringify({ batchOk, flushesBefore, stageFlushes, copy2dCalls, premulQueries, lruOrder, keptBank0, freedWhenOff, stageLutOk }));

            /* #291 LM-04: deferred standalone ownEntry quarantine/release on stage flush failure + LM-05 unpremul guards & mid-copy context loss */
            {
                const keepAtlasFree = sb['lmTextAtlasFree'];
                sb['lmTextAtlasFree'] = (_alloc: unknown, sl: { freed?: boolean }): void => { if (sl) sl.freed = true; };
                try {
                const ownCanvas = { width: 1024, height: 512 };
                const badStage = { canvas: ownCanvas, ctx: {}, tex: null as unknown, fb: null as unknown, x: 0, y: 0, rowH: 20, w: 64, n: 2, list: [] as unknown[], cost: 0 };
                const ownAtlas = { gl: fakeGl, banks: [{ tex: {}, start: 0, n: 1, idle: 0, sync: null, due: -1, src: { destroy(): void { } } }], code: [0, 4096], layers: 1, w: 2048, h: 1024, alloc: { w: 2048, h: 1024, maxPages: 4, pages: [[1, 1]], freed: 0 }, reclaimFrame: -1, adoptFrame: -1, adoptN: 0, stage: badStage };
                const ownCache = new Map<string, Record<string, unknown>>();
                const cachedOwn: Record<string, unknown> = { atlas: ownAtlas, bytes: 2400, slot: null };
                const extOwn: Record<string, unknown> = { atlas: ownAtlas, bytes: 0, slot: null };
                const badSlot = { page: 0, x: 0, y: 0, w: 30, h: 20, freed: false };
                ownCache.set('own', cachedOwn);
                R['glTextCache'] = ownCache;
                R['_lmMassTex'] = new Map();
                R['_lmTextBytes'] = 2400;
                R['_lmTextAtlas'] = ownAtlas;
                R['_lmTextAtlasGet'] = (): unknown => ownAtlas;
                R['_lmTextAtlasSlot'] = (): null => null;
                R['_lmRawGlStageCopy'] = (): void => { throw new Error('forced stage flush failure'); };
                call('_lmTextStore', cachedOwn, 30, 20, [30, 20, 0, 0]);
                call('_lmTextStore', extOwn, 20, 20, [20, 20, 30, 0]);
                badStage.list.push({ slot: badSlot, ownTex: null, ownEntry: null, x: 50, y: 0, w: 10, h: 10 });
                let flushThrew = false;
                try { call('_lmTextStageFlush'); } catch (_e) { flushThrew = true; }
                const freedImmediately = cachedOwn['tex'] === null && extOwn['tex'] === null && ownCache.has('own');
                call('_lmTextRecoverStage');
                const lm04Ok = flushThrew && freedImmediately && badSlot.freed && !ownCache.has('own') && R['_lmTextBytes'] === 0 &&
                    cachedOwn['tex'] === null && cachedOwn['pxSrc'] === null && extOwn['tex'] === null && extOwn['pxSrc'] === null;

                let lostFlag = false, maxTexVal = 512, curProgCalls = 0, throwOnRestoreProg = false, preAllocs = 0, readFbAfterFallback: unknown = null, copyDraws = 0;
                const tex1 = { id: 't1' }, tex2 = { id: 't2' }, fb1 = { id: 'fb1' }, fb2 = { id: 'fb2' }, t2Saved = { id: 't2s' }, t3Saved = { id: 't3s' };
                const activeBinds = new Map<number, unknown>([[0x84C2, t2Saved], [0x84C3, t3Saved]]);
                let activeUnit = 0x84C0;
                const gMock: Record<string, unknown> = {
                    ACTIVE_TEXTURE: 0x84E0, MAX_TEXTURE_SIZE: 0x0D33, TEXTURE0: 0x84C0, TEXTURE1: 0x84C1, TEXTURE2: 0x84C2, TEXTURE3: 0x84C3,
                    TEXTURE_2D: 0x0DE1, TEXTURE_2D_ARRAY: 0x8C1A, TEXTURE_BINDING_2D: 0x8069, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
                    READ_FRAMEBUFFER: 0x8CA8, DRAW_FRAMEBUFFER: 0x8CA9, DRAW_FRAMEBUFFER_BINDING: 0x8CA6, CURRENT_PROGRAM: 0x8B8D,
                    VERTEX_ARRAY_BINDING: 0x85B5, VIEWPORT: 0x0BA2, BLEND: 0x0BE2, DEPTH_TEST: 0x0B71, SCISSOR_TEST: 0x0C11,
                    CULL_FACE: 0x0B44, STENCIL_TEST: 0x0B90, DITHER: 0x0BD0, FRAMEBUFFER_COMPLETE: 0x8CD5, COLOR_ATTACHMENT0: 0x8CE0,
                    UNSIGNED_BYTE: 0x1401, RGBA: 0x1908, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, NEAREST: 0x2600, TRIANGLES: 0x0004,
                    isContextLost: (): boolean => lostFlag,
                    getParameter: (p: number): unknown => {
                        if (p === 0x0D33) return maxTexVal;
                        if (p === 0x84E0) return activeUnit;
                        if (p === 0x8069) return activeBinds.get(activeUnit) ?? null;
                        if (p === 0x0BA2) return [0, 0, 100, 100];
                        return null;
                    },
                    activeTexture: (u: number): void => { activeUnit = u; },
                    bindTexture: (_t: number, x: unknown): void => { activeBinds.set(activeUnit, x); },
                    bindFramebuffer: (tgt: number, fb: unknown): void => { if (tgt === 0x8CA8) readFbAfterFallback = fb; },
                    createTexture: (): Record<string, unknown> => ({ id: 'pre' }),
                    deleteTexture: (): void => { }, deleteFramebuffer: (): void => { },
                    texParameteri: (): void => { },
                    texImage2D: (_t: number, _l: number, _ifmt: number, a: unknown): void => { if (typeof a === 'number' && activeUnit === 0x84C2) preAllocs++; },
                    texSubImage2D: (): void => { },
                    framebufferTexture2D: (): void => { },
                    checkFramebufferStatus: (): number => fbStatusRet,
                    isEnabled: (): boolean => false, enable: (): void => { }, disable: (): void => { },
                    viewport: (): void => { },
                    useProgram: (p: unknown): void => { curProgCalls++; if (throwOnRestoreProg && p === null) throw new Error('restore fail'); },
                    bindVertexArray: (): void => { },
                    drawArrays: (): void => { copyDraws++; },
                    pixelStorei: (): void => { },
                    copyTexSubImage2D: (): void => { lostFlag = true; },
                    copyTexSubImage3D: (): void => { }
                };
                R['_lmSkinPut'] = { prog: { id: 'p' }, vao: { id: 'v' }, lut: { id: 'l' } };
                R['_lmSkinPutGl'] = gMock;
                const holder: Record<string, unknown> = {};
                const srcCv = { width: 512, height: 256 };
                const tooBig = call('_lmRawGlUnpremulToTex', gMock, holder, fb1, tex1, srcCv, 600, 64, 512, 256);
                const overMax = call('_lmRawGlUnpremulToTex', gMock, holder, fb1, tex1, srcCv, 513, 64, 0, 0);
                lostFlag = true;
                const whileLost = call('_lmRawGlUnpremulToTex', gMock, holder, fb1, tex1, srcCv, 64, 32, 256, 128);
                lostFlag = false;
                fbStatusRet = 0;
                const badFb1 = call('_lmRawGlUnpremulToTex', gMock, holder, fb1, tex1, srcCv, 64, 32, 256, 128);
                fbStatusRet = 0x8CD5;
                const goodFb2 = call('_lmRawGlUnpremulToTex', gMock, holder, fb2, tex2, srcCv, 64, 32, 256, 128);
                const resizeOk = call('_lmRawGlUnpremulToTex', gMock, holder, fb2, tex2, srcCv, 64, 32, 512, 256);
                throwOnRestoreProg = true;
                const restoreFail = call('_lmRawGlUnpremulToTex', gMock, holder, fb2, tex2, srcCv, 64, 32, 512, 256);
                throwOnRestoreProg = false;
                const restoreCleared = holder['preTex'] === null && holder['unpremulOk'] === undefined && activeBinds.get(0x84C2) === t2Saved && activeBinds.get(0x84C3) === t3Saved;
                fbStatusRet = 0;
                let midCopyThrew = false;
                const stLoss: Record<string, unknown> = { canvas: { width: 256, height: 128 }, tex: { id: 'stTex' }, fb: fb1, x: 0, y: 0, rowH: 20, w: 64, n: 1, list: [], cost: 0 };
                const lossEntry: Record<string, unknown> = { tex: tex2 };
                try { origRawStageCopy.call(R, gMock, { gl: gMock, banks: [] }, stLoss, [{ slot: null, ownTex: tex2, ownEntry: lossEntry, x: 0, y: 0, w: 20, h: 20 }]); } catch (_e) { midCopyThrew = true; }
                fbStatusRet = 0x8CD5;
                R['_lmSkinPut'] = keepSkinPut;
                R['_lmSkinPutGl'] = keepSkinPutGl;
                const lm05Ok = !tooBig && !overMax && !whileLost && !badFb1 && !!goodFb2 && !!resizeOk && preAllocs >= 2 &&
                    holder['preW'] === 0 && !restoreFail && restoreCleared && readFbAfterFallback === fb1 && midCopyThrew && curProgCalls > 0 && copyDraws >= 2;
                check('#291 LM-04/LM-05: deferred standalone ownEntry recovers on stage failure and _lmRawGlUnpremulToTex/_lmRawGlStageCopy reject invalid/lost/restore-failed uploads',
                    lm04Ok && lm05Ok, JSON.stringify({ lm04Ok, lm05Ok, flushThrew, freedImmediately, tooBig, overMax, whileLost, badFb1, goodFb2, resizeOk, preAllocs, restoreFail, restoreCleared, readFbAfterFallback, midCopyThrew }));
                } finally { sb['lmTextAtlasFree'] = keepAtlasFree; }
            }
        } finally {
            if (R['_lmTextIdleTimer']) clearTimeout(R['_lmTextIdleTimer'] as ReturnType<typeof setTimeout>);
            sb['PIXI'] = keepPixi;
            Object.assign(R, keepR);
        }
    }
    /* #276 A2-GFX-09: deformed GPU food: a pellet the deformation moves onto the screen is packed, one it moves
     * off the screen is not (the raw box padded by the shared _lmDeformCullPad, the moved point by the screen) */
    {
        const keys = ['isLegendWorldMapDeformationVisible', 'ensureLegendWorldMapMaterialWebGL', '_ensureLegendWorldMapFoodCapacity', 'getLegendWorldMapRenderPoint',
            'getLegendWorldLandMaterialAlpha', '_drawLegendWorldMapFoodInstances', '_elMapScratch', 'camX', 'camY', 'scale', 'canvasWidth', 'canvasHeight'];
        const had: Record<string, unknown> = {};
        for (const k of keys) had[k] = R[k];
        let packed: number[] = [];
        const buf = new Float32Array(64);
        Object.assign(R, {
            isLegendWorldMapDeformationVisible: (): boolean => true, ensureLegendWorldMapMaterialWebGL: (): boolean => true,
            _ensureLegendWorldMapFoodCapacity: (): Float32Array => buf, _elMapScratch: { x: 0, y: 0, localScale: 1 },
            getLegendWorldMapRenderPoint: (x: number, y: number, p: { x: number; y: number; localScale: number }): void => { p.x = x - 400; p.y = y; p.localScale = 1; },
            getLegendWorldLandMaterialAlpha: (): number => 1,
            _drawLegendWorldMapFoodInstances: (n: number): boolean => { packed = Array.from(buf.subarray(0, n * 7)).filter((_, i) => i % 7 === 0); return true; },
            camX: 19080, camY: 0, scale: 1, canvasWidth: 800, canvasHeight: 600
        });
        const food = [19300, 19800, 25000].map((x, i) => ({ id: i + 1, x, y: 0, size: 10, color: '#ff0000', invisible: false }));
        let threw = '';
        try { call('drawPixiLegendWorldMapFood', food); } catch (e: unknown) { threw = e instanceof Error ? e.message : String(e); }
        for (const k of keys) R[k] = had[k];
        /* #276 A2-GFX-09 grid: the deformed grid / sector bounds take the same deformation pad */
        check('#276 A2-GFX-09 grid: the deformed grid and sector raw bounds are widened by the shared _lmDeformCullPad',
            /var viewMargin =\s*300 \/\s*Math\.max\(\s*viewScale,\s*0\.001\s*\) \+\s*this\._lmDeformCullPad\(\);/.test(fs.readFileSync(path.join(dir, 'render-pixi-land-pack.js'), 'utf8')));
        /* #276 A2-GFX-06b: the helper ring batch keeps the colour's own alpha once, times the batch alpha */
        {
            const rk = ['scale', 'camX', 'camY', 'canvasWidth', 'canvasHeight'];
            const rh: Record<string, unknown> = {};
            for (const k of rk) rh[k] = R[k];
            Object.assign(R, { scale: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600 });
            const ringA = (css: string, dashed: boolean): string => {
                const d = new Float32Array(8);
                const n = call('_lmRingsPack', d, 1, [{ x: 0, y: 0, size: 50 }], 0, css, 0.7, 1, 4, false, dashed) as number;
                return n === 1 ? d[6]!.toFixed(4) : 'n=' + n;
            };
            const got = ['#ff0000', '#ff000080', '#f008', '#ff000000'].map((c) => ringA(c, false) + '/' + ringA(c, true)).join();
            for (const k of rk) R[k] = rh[k];
            const want = [0.7, 0.7 * 128 / 255, 0.7 * 136 / 255, 0].map((v) => v.toFixed(4) + '/' + v.toFixed(4)).join();
            check('#276 A2-GFX-06b: solid and dashed GPU helper rings keep the CSS colour alpha (#RRGGBBAA, #RGBA, transparent) times the batch alpha, as the Canvas fallback', got === want, got + ' want ' + want);
        }
        check('#276 A2-GFX-09: deformed GPU food packs a pellet moved onto the screen (raw 19800, shown 19400, screen edge 19480) and leaves out one moved off it',
            !threw && packed.join() === '18900,19400', threw || packed.join());
    }
    /* #253 A4-R04: the texture estimate counts the canvas bridges the renderer owns (#canvas's, an extra
     * 2D canvas, the overlay, its fade, the pie), a source two bridges share once, a freed bridge not at
     * all; it used to leave them out (two 3840 x 2160 bridges: total 0 instead of 63.28 MiB) */
    {
        const big = (): Record<string, unknown> => ({ pixelWidth: 3840, pixelHeight: 2160, destroyed: false });
        const main = big(), extra = big(), pie = { pixelWidth: 100, pixelHeight: 50, destroyed: false };
        const keep: Record<string, unknown> = {};
        for (const k of ['_lmTextAtlas', 'glTextCache', '_lmMassTex', '_lmSkinSrc']) { keep[k] = R[k]; R[k] = null; }
        R['_lmPixi'] = { renderer: {}, bridge: { src: main }, extras: new Map([[{}, { src: extra }]]), overlay: { src: main }, ovFade: { src: null }, pie: { src: pie } };
        const est = call('_lmPixiTexMemEstimate') as Record<string, number> | null;
        Object.assign(R, keep);
        const want = 2 * 3840 * 2160 * 4 + 100 * 50 * 4;
        check('#253 A4-R04: the texture estimate counts the owned canvas bridges, a shared source once (' + (est ? est['bridges'] : 'null') + ' of ' + want + ' bytes)',
            !!est && est['bridges'] === want && est['total'] === want, JSON.stringify(est));
    }
    Object.assign(R, { _lmPixi: {}, ctx: {} });
    /* the Canvas2D cell pass: the cells left out of the batch and not off screen, in order; the ones the
     * packer found off screen are not asked again */
    const wantDrawn = cells.filter((c) => !c.removed && (c._webglRendered || !offOrig.call(R, c, st))).map((c) => c.id);
    const culledByPack = cells.filter((c) => c._lmOffAt === st['gen']).length;
    const notGpu = cells.filter((c) => !c.removed && !c._webglRendered).length;
    asks = 0; drawn.length = 0;
    call('_lmFrameCells', true, false, R['ctx']);
    const passOk = drawn.join() === wantDrawn.join() && culledByPack > 20 && asks === notGpu - culledByPack;
    const passAsks = asks;
    /* the camera moved (a new box): every cell is asked again */
    R['camX'] = 140;
    asks = 0; drawn.length = 0;
    call('_lmFrameCells', true, false, R['ctx']);
    const regenOk = asks === notGpu;
    /* #253 RP-05: the same camera in the next frame is a new box too, so a cell object recycled between
     * two frames (cells are pooled; packets are applied between frames or in the frame step, before any
     * cull of the frame) never keeps an earlier frame's "off screen" answer */
    R['_jellyFrameId'] = (R['_jellyFrameId'] as number) + 1;
    asks = 0; drawn.length = 0;
    call('_lmFrameCells', true, false, R['ctx']);
    const nextFrameOk = asks === notGpu;
    check('#253 RP-05: the cull cache holds within one box only: the next frame with the same camera asks every left-out cell again (' + asks + ' of ' + notGpu + ')', nextFrameOk);
    check('#256 RP-02/05/06 render passes: the jelly writer takes the count\'s cells (' + packReads + ' world reads, one walk; the same ' + got.length + ' bodies and depths as a full walk); the Canvas2D cell pass asks ' + passAsks + ' of ' + notGpu + ' left-out cells (the ' + culledByPack + ' the packer found off screen kept), paints the same cells, asks all again for a new box; the compaction writes only the ' + flagsSet + ' flags a frame set; the real pack list gives the bands and labels of the full walk (0 instead of ' + walkReads + ' world reads) and a PixiJS teardown keeps none of its cells (PERF256-V02)',
        jellyOk && passOk && regenOk && compactOk && consumersOk && teardownOk,
        JSON.stringify({ consumersOk, listReads, walkReads, labels: labelIds.length, bands: PB.bandGeom.instanceCount, teardownOk, dropThrew, jn, reads, want: want.length, got: got.length, same: got.join() === want.join(), packAsks, culledByPack, notGpu, passAsks, drawnSame: drawn.length >= 0 && passOk, regenOk, flagWrites, flagsSet }));
}

/* #256 nick rasters during a zoom glide: the real _lmNickTexture over 121 even zoom steps 0.5 -> 2.0
 * (radius 200, DPR 1, name scale 1, the nick px bucket of drawPixiCellText), rasters counted at the
 * stand-in getOrCreateTextTexture. Gliding: a neighbouring bucket's raster is kept (never two steps),
 * settled: the exact size is made at once; a renamed nick or another colour is never kept. */
/* #270 VIS-04: "Hide teammates names" is team membership (cell-labels.js lmTeamNickHidden, the one rule of
 * the Canvas2D text, the PixiJS labels and the merge timer through lmLabels): a teammate's nick (on the team
 * list) hidden with or without a skin; an opponent's kept with a skin; own and unit cells and the setting off
 * keep theirs. It used to hide the nick of any cell with a custom skin. */
function teamNickChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const ms: Record<string, unknown> = { hideTeammatesNames: true, showMass: true };
    const Cell = function (): void { } as unknown as { prototype: object };
    const sb: Record<string, unknown> = {
        legendmod: {}, drawRender: {}, defaultmapsettings: ms, defaultSettings: {},
        application: { setAutoHideCellInfo: (): boolean => false, getCustomSkin: (): object => ({}) },
        ogarbasicassembly: Cell, _lmTeammateNickSet: new Set(['mate'])
    };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'cell-labels.js'), 'utf8'), sb, { filename: 'cell-labels.js' });
    type C = { lmLabels(y: number): number };
    const cell = (o: Record<string, unknown>): C => Object.assign(Object.create(Cell.prototype) as C,
        { size: 100, targetNick: '', skin: '', isPlayerCell: false, isPlayerCellMulti: false, isEjected: false, isVirus: false }, o);
    const nick = (c: C): boolean => !!(c.lmLabels(100) & 2);
    const rows: Array<[string, C, boolean]> = [
        ['teammate without a skin: hidden', cell({ targetNick: 'mate' }), false],
        ['teammate with a skin: hidden', cell({ targetNick: 'mate', skin: 'x' }), false],
        ['opponent with a skin: shown', cell({ targetNick: 'enemy', skin: 'x' }), true],
        ['opponent without a skin: shown', cell({ targetNick: 'enemy' }), true],
        ['own cell of a team nick: shown', cell({ targetNick: 'mate', isPlayerCell: true }), true],
        ['unit cell of a team nick: shown', cell({ targetNick: 'mate', isPlayerCellMulti: true }), true]
    ];
    const got = rows.map(([, c]) => nick(c));
    ms['hideTeammatesNames'] = false;
    const off = nick(rows[0]![1]);
    check('#270 VIS-04 Hide teammates names: ' + rows.map((r) => r[0]).join('; ') + '; setting off: shown',
        got.every((v, i) => v === rows[i]![2]) && off, got.join() + ' / off ' + off);
    const src = (f: string): string => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', f), 'utf8');
    const canvas = src('world/cell-model.js'), pixi = src('render/render-pixi-label-atlas.js');
    check('#270 VIS-04: the Canvas2D text and the PixiJS labels use that rule (lmTeamNickHidden), no skin test of their own',
        canvas.indexOf('this.lmTeamNickHidden()') >= 0 && pixi.indexOf('cell.lmTeamNickHidden()') >= 0 &&
        canvas.indexOf('hideTeammatesNames') < 0 && pixi.indexOf('hideTeammatesNames') < 0);
}
/* #292 CFG-03 / CFG-04 / CFG-05 / CFG-07: Label visibility/extents agree across hide settings & auto-hide,
 * and _lmSkinFades / _canBatch Classic alpha gating share the exact < 0.99 threshold. */
function cfgLabelAndAlphaChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
    const NEW = rendererFactory(src);
    const make = (new Function('return ' + NEW.factory) as () => (env: object) => unknown)();
    const ms: Record<string, unknown> = {
        noNames: false, optimizedNames: false, autoHideNames: false, autoHideMass: false,
        hideMyName: false, hideTeammatesNames: false, showMass: true, hideMyMass: false, hideEnemiesMass: false,
        virMassShots: false, virMassType: 2, jellyPhisycs: false, cellPhysicsMode: 'classic',
        transparentCells: false, transparentSkins: false, myTransparentSkin: false
    };
    const ds: Record<string, unknown> = { namesScale: 1, massScale: 3, virMassScale: 3, strokeScale: 1, cellsAlpha: 0.99, skinsAlpha: 0.99 };
    const dr = make({
        window: { _lmTeammateNickSet: new Set(['Mate']), document: undefined },
        LM: { play: true, gameMode: ':ffa', cells: [], indexedCells: {} },
        application: { autoHideCellInfo: (y: number, _x: unknown) => y < 40, setAutoHideCellInfo: (y: number, _x: unknown) => y < 40, customSkinsMap: {} },
        defaultSettings: ds,
        defaultmapsettings: ms,
        ogarcopythelb: {},
        ogario: { autoHideNames: false, autoHideMass: false, nomass: false, viewScale: 1 }
    }) as Record<string, unknown> & {
        _lmLabelExt(c: unknown): void;
        _lmLabelExt2D(c: unknown): void;
        _lmExtW: number;
        _lmExtH: number;
        _lmMassEm(): number;
        _lmNickEm(c: unknown): number;
        _lmSkinFades(c: unknown): boolean;
        canUseWebGLScene(cells: unknown[]): boolean;
        _lmPxOrd?: boolean;
        _lmPixi?: object;
        _lmPixiCan?(): number;
        _lmPixiTextReady?(): boolean;
        _lmPixiCanvasActive?(): boolean;
        glCanvas?: object;
        overlayCtx?: object;
        _lmGlWhy?: number;
        GLW: { ALPHA: number };
    };
    dr._lmMassEm = () => 0.65;
    dr._lmNickEm = (c: { targetNick?: string }) => (c.targetNick ? c.targetNick.length * 0.6 : 0);
    const extGpu = (c: unknown): [number, number] => { dr._lmLabelExt(c); return [dr._lmExtW, dr._lmExtH]; };
    const ext2d = (c: unknown): [number, number] => { dr._lmLabelExt2D(c); return [dr._lmExtW, dr._lmExtH]; };
    const ownCell = { size: 120, targetNick: 'Player', isPlayerCell: true, isVirus: false, isEjected: false, isFood: false, mass: 144 };
    const proxyOwn = { size: 120, targetNick: 'Unit2', isPlayerCell: false, _lmOwnProxy: { isPlayerCell: true }, isVirus: false, isEjected: false, isFood: false, mass: 144 };
    const mateCell = { size: 120, targetNick: 'Mate', isPlayerCell: false, isVirus: false, isEjected: false, isFood: false, mass: 144, lmTeamNickHidden: () => !!ms['hideTeammatesNames'] };
    const enemyCell = { size: 120, targetNick: 'Foe', isPlayerCell: false, isVirus: false, isEjected: false, isFood: false, mass: 144 };
    const virusCell = { size: 120, targetNick: '', isPlayerCell: false, isVirus: true, isEjected: false, isFood: false, mass: 144, virMassShots: false };
    /* CFG-03 exact case from issue #292: own cell radius 120, hideMyName + hideMyMass -> (0,0) in BOTH GPU & Canvas2D bounds */
    ms['hideMyName'] = true; ms['hideMyMass'] = true;
    const gOwn = extGpu(ownCell);
    const cOwn = ext2d(ownCell);
    const gProx = extGpu(proxyOwn);
    const cProx = ext2d(proxyOwn);
    /* CFG-04: hideEnemiesMass + hideTeammatesNames -> teammate has (0,0), enemy mass-off shows nick only; autoHide shrinks tiny cell to (0,0) */
    ms['hideTeammatesNames'] = true; ms['hideEnemiesMass'] = true;
    const gMate = extGpu(mateCell);
    const cMate = ext2d(mateCell);
    ms['autoHideNames'] = true; ms['autoHideMass'] = true;
    const tinyEnemy = { size: 30, targetNick: 'Foe', isPlayerCell: false, isVirus: false, isEjected: false, isFood: false, mass: 9 };
    const cTiny = ext2d(tinyEnemy);
    const gTiny = extGpu(tinyEnemy);
    /* Visible virus mass gives positive 2D and GPU extents; virMassShots=true modes 0/3 hides virus label -> (0,0) */
    const gVir = extGpu(virusCell);
    const cVir = ext2d(virusCell);
    ms['virMassShots'] = true; ms['virMassType'] = 0;
    const gVirOff = extGpu(virusCell);
    const cVirOff = ext2d(virusCell);
    /* Visible own label has positive bounds */
    ms['hideMyName'] = false; ms['hideMyMass'] = false; ms['autoHideNames'] = false; ms['autoHideMass'] = false;
    const gVis = extGpu(ownCell);
    const cVis = ext2d(ownCell);
    check('#292 CFG-03 / CFG-04: GPU & Canvas2D label extents return (0,0) for hidden labels and positive extents when visible (own, proxy, teammate, autoHide, virus)',
        gOwn[0] === 0 && gOwn[1] === 0 && cOwn[0] === 0 && cOwn[1] === 0 &&
        gProx[0] === 0 && gProx[1] === 0 && cProx[0] === 0 && cProx[1] === 0 &&
        gMate[0] === 0 && gMate[1] === 0 && cMate[0] === 0 && cMate[1] === 0 &&
        gTiny[0] === 0 && gTiny[1] === 0 && cTiny[0] === 0 && cTiny[1] === 0 &&
        gVir[0] > 0 && gVir[1] > 0 && cVir[0] > 0 && cVir[1] > 0 &&
        gVirOff[0] === 0 && gVirOff[1] === 0 && cVirOff[0] === 0 && cVirOff[1] === 0 &&
        gVis[0] > 0 && gVis[1] > 0 && cVis[0] > 0 && cVis[1] > 0 &&
        extGpu(enemyCell)[0] > 0,
        JSON.stringify({ gOwn, cOwn, gProx, cProx, gMate, cMate, cTiny, gTiny, gVir, cVir, gVirOff, cVirOff, gVis, cVis }));
    /* CFG-07: _lmSkinFades consistency at 0.50, 0.98, 0.99, 1.00 */
    const skinMatrix: Array<[number, boolean, boolean, boolean, boolean]> = [
        [0.50, true, false, false, true],
        [0.50, true, false, true, false],
        [0.50, false, true, true, true],
        [0.98, true, false, false, true],
        [0.99, true, true, false, false],
        [0.99, true, true, true, false],
        [1.00, true, true, false, false],
        [1.00, true, true, true, false]
    ];
    let skinOk = true;
    const skinLog: unknown[] = [];
    for (const [a, ts, mts, own, want] of skinMatrix) {
        ds['skinsAlpha'] = a; ms['transparentSkins'] = ts; ms['myTransparentSkin'] = mts;
        const got = dr._lmSkinFades(own ? ownCell : enemyCell);
        const gotProxy = own ? dr._lmSkinFades(proxyOwn) : got;
        if (got !== want || (own && gotProxy !== want)) skinOk = false;
        skinLog.push({ a, ts, mts, own, got, gotProxy, want });
    }
    check('#292 CFG-07: _lmSkinFades enforces < 0.99 and (own ? myTransparentSkin : transparentSkins) across 0.50, 0.98, 0.99, 1.00 (including _lmOwnProxy)',
        skinOk, JSON.stringify(skinLog));
    /* CFG-05 / CFG-07 scene gate threshold parity at 0.99 vs 0.98 for !_ord Classic */
    if (typeof dr.canUseWebGLScene === 'function') {
        dr._lmPixi = {}; dr._lmPxOrd = false; dr._lmPixiCanvasActive = () => false; dr._lmPixiCan = () => 0; dr._lmPixiTextReady = () => true;
        dr.glCanvas = {}; dr.overlayCtx = {};
        ms['jellyPhisycs'] = false; ms['cellPhysicsMode'] = 'classic';
        ms['transparentCells'] = true; ms['transparentSkins'] = true; ms['myTransparentSkin'] = true;
        ds['cellsAlpha'] = 0.99; ds['skinsAlpha'] = 0.99;
        dr._lmGlWhy = 0; dr.canUseWebGLScene([enemyCell]);
        const noFallbackAt99 = dr._lmGlWhy !== dr.GLW.ALPHA;
        ds['skinsAlpha'] = 0.98;
        dr._lmGlWhy = 0; dr.canUseWebGLScene([enemyCell]);
        const fallbackAt98 = dr._lmGlWhy === dr.GLW.ALPHA;
        check('#292 CFG-05 / CFG-07: !_ord Classic transparency gate aligns on < 0.99 (no gratuitous GLW.ALPHA fallback at 0.99; safe fallback at 0.98)',
            noFallbackAt99 && fallbackAt98, JSON.stringify({ noFallbackAt99, fallbackAt98 }));
    }
}
function mergePoolChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    let draws = 0, timerOn = true, secsRet: number | null = 28, setterCalls = 0;
    const Cell = function (): void { } as unknown as { prototype: object };
    const sb: Record<string, unknown> = {
        legendmod: {}, drawRender: { scale: 1, _lmGlAge: 1 }, defaultmapsettings: {},
        defaultSettings: { massColor: '#ffffff', massFontFamily: 'Ubuntu', massFontWeight: 700, massStrokeColor: '#000000' },
        application: {}, ogarbasicassembly: Cell, lmLabelFamily: (f: string): string => f,
        MergeTimerController: { secondsOn: (): boolean => timerOn, seconds: (): number | null => secsRet },
        document: {
            createElement: (): Record<string, unknown> => {
                const cv: Record<string, unknown> = { width: 0, height: 0 };
                cv['getContext'] = (): Record<string, unknown> => ({
                    font: '', lineWidth: 2, strokeStyle: '', fillStyle: '', globalAlpha: 1,
                    scale: (): void => { },
                    measureText: (t: unknown): { width: number } => ({ width: String(t).length * 8 }),
                    strokeText: (): void => { draws++; },
                    fillText: (): void => { draws++; }
                });
                return cv;
            }
        }
    };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'cell-labels.js'), 'utf8'), sb, { filename: 'cell-labels.js' });
    const drawnImgs: unknown[] = [];
    const mockCtx = { drawImage: (img: unknown): void => { drawnImgs.push(img); } };
    const cellProto = Cell.prototype as { drawMerge(ctx: unknown): void };
    const mkCell = (size: number, massSize: number): Record<string, unknown> => Object.assign(Object.create(cellProto), {
        size, massSize, scale: 1, margin: 4, x: 0, y: 0, isPlayerCell: true, isVirus: false,
        strokeMass: true, massStrokeSize: 2, redrawMerge: true,
        mergeCanvas: { setDrawing: (): void => { setterCalls++; }, setFontSize: (): void => { setterCalls++; }, setScale: (): void => { setterCalls++; }, setTxt: (): void => { setterCalls++; }, drawTxt: (): null => null }
    });
    const c1 = mkCell(100, 40) as unknown as { drawMerge(ctx: unknown): void };
    const c2 = mkCell(100, 40) as unknown as { drawMerge(ctx: unknown): void };
    c1.drawMerge(mockCtx);
    c2.drawMerge(mockCtx);
    const sharedOk = draws === 2 && drawnImgs.length === 2 && drawnImgs[0] === drawnImgs[1] && setterCalls === 0;
    secsRet = 1;
    c1.drawMerge(mockCtx);
    timerOn = false; secsRet = 20;
    c1.drawMerge(mockCtx);
    const earlyExitOk = drawnImgs.length === 2 && setterCalls === 0;
    check('#264 drawMerge: split cells share cached countdown raster canvas and exit early without mutating mergeCanvas',
        sharedOk && earlyExitOk, JSON.stringify({ draws, imgs: drawnImgs.length, same: drawnImgs[0] === drawnImgs[1], setterCalls, sharedOk, earlyExitOk }));
}
function nickHoldChecks(check: (name: string, ok: boolean, info?: string) => void): void {
    const sb: Record<string, unknown> = {
        drawRender: {}, legendmod: {}, defaultmapsettings: {}, defaultSettings: {}, application: {},
        lmLabelFamily: (f: string): string => f, lmClockMs: (): number => 0,
        _lmMergeDescriptors: (t: object, s2: object): object => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s2))
    };
    sb['window'] = sb;
    vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-shape-pack.js'), 'utf8'), sb, { filename: 'render-pixi-shape-pack.js' });
    const R = sb['drawRender'] as Record<string, unknown>;
    type E = { tex: object; slot: null; w: number; h: number };
    type M = { text: string | null; font: string | null; fill: string | null; stroke: string | null; sw: number; key: string; rev: number; px: number };
    const cache = new Map<string, E>();
    let made = 0;
    Object.assign(R, {
        glTextCache: cache,
        getOrCreateTextTexture(this: Record<string, unknown>, text: string, font: string, fill: string, stroke: string | null, sw: number, memo: M): E {
            const rev = (sb['_lmFontRev'] as number) || 0;
            const key = (this['_lmTextKey'] as (...a: unknown[]) => string).call(this, text, font, fill, stroke, sw, rev);
            memo.text = text; memo.font = font; memo.fill = fill; memo.stroke = stroke; memo.sw = sw; memo.rev = rev; memo.key = key;
            let e = cache.get(key);
            if (!e) { made++; e = { tex: {}, slot: null, w: 10, h: 10 }; cache.set(key, e); }
            return e;
        },
        _lmTextCached(key: string): E | undefined { return cache.get(key); }
    });
    /* swK: the caller's stroke factor (strokeScale, 0 with the names stroke off), as drawPixiCellText passes it */
    const nick = (memo: M, scale: number, text: string, fill: string, swK = 1): number => {
        const raw = Math.max(200 * 0.3, 26) * scale;
        const px = Math.max(6, Math.round(Math.pow(1.125, Math.round(Math.log(raw) / Math.log(1.125)))));
        const font = (R['_lmNickFont'] as (w: string, p: number, f: string) => string).call(R, 'bold', px, 'Ubuntu');
        (R['_lmNickTexture'] as (...a: unknown[]) => unknown).call(R, text, font, fill, '#000', swK ? ~~(px * 0.1 * swK) : 0, memo, px, 'bold', 'Ubuntu', swK);
        return px;
    };
    const sweep = (moving: boolean): { made: number; sizes: Set<number>; held: number; maxOff: number; lastOk: boolean } => {
        cache.clear(); made = 0;
        const memo: M = { text: null, font: null, fill: null, stroke: null, sw: 0, key: '', rev: 0, px: 0 };
        let held = 0, maxOff = 1;
        const sizes = new Set<number>();
        for (let i = 0; i <= 120; i++) {
            R['_lmNickSpent'] = 0; R['_lmNickHeld'] = 0; R['_lmZoomMoving'] = moving && i < 120;
            const px = nick(memo, 0.5 + 1.5 * i / 120, 'Opponent', '#fff');
            held += R['_lmNickHeld'] as number;
            sizes.add(memo.px);
            maxOff = Math.max(maxOff, memo.px / px, px / memo.px);
            if (i === 120) lastOk = memo.px === px;
        }
        return { made, sizes, held, maxOff, lastOk };
    };
    let lastOk = false;
    const still = sweep(false), glide = sweep(true);
    /* settled: the last frame (not moving) has the exact size */
    const lastExact = glide.lastOk && still.lastOk;
    /* a rename or colour change while gliding is made at once (never the old identity) */
    cache.clear(); made = 0;
    const memo2: M = { text: null, font: null, fill: null, stroke: null, sw: 0, key: '', rev: 0, px: 0 };
    R['_lmZoomMoving'] = true; R['_lmNickSpent'] = 0;
    nick(memo2, 1, 'Alpha', '#fff');
    nick(memo2, 1.13, 'Beta', '#fff');
    const renamed = memo2.text === 'Beta';
    nick(memo2, 1.27, 'Beta', '#f00');
    const recoloured = memo2.fill === '#f00';
    R['_lmZoomMoving'] = false;
    const px3 = nick(memo2, 1.27, 'Beta', '#f00');
    const settledExact = memo2.px === px3;
    /* PERF256-R01: a newer font revision or another stroke (off, or rescaled) is never held, gliding or
     * over budget; the stroke the policy gives the held size is (size-dependent rounding stays reusable) */
    const held = (setup: (m: M) => void, change: () => void, over: boolean): { kept: boolean; m: M } => {
        cache.clear(); sb['_lmFontRev'] = 0;
        const m: M = { text: null, font: null, fill: null, stroke: null, sw: 0, key: '', rev: 0, px: 0 };
        R['_lmZoomMoving'] = false; R['_lmNickSpent'] = 0;
        setup(m);
        const k0 = m.key;
        R['_lmZoomMoving'] = !over; R['_lmNickSpent'] = over ? 5 : 0;
        change();
        return { kept: m.key === k0, m };
    };
    let m4: M | null = null;
    const revMove = held((m) => { m4 = m; nick(m, 1, 'Gamma', '#fff'); }, () => { sb['_lmFontRev'] = 2; nick(m4!, 1.13, 'Gamma', '#fff'); }, false);
    const revOver = held((m) => { m4 = m; nick(m, 1, 'Gamma', '#fff'); }, () => { sb['_lmFontRev'] = 2; nick(m4!, 1.13, 'Gamma', '#fff'); }, true);
    /* (a large revision step: many fonts loaded since, #256 release evidence) */
    const revBig = held((m) => { m4 = m; nick(m, 1, 'Gamma', '#fff'); }, () => { sb['_lmFontRev'] = 1000000; nick(m4!, 1.13, 'Gamma', '#fff'); }, true);
    const strokeOff = held((m) => { m4 = m; nick(m, 1, 'Gamma', '#fff', 1); }, () => { nick(m4!, 1.13, 'Gamma', '#fff', 0); }, false);
    const strokeScaled = held((m) => { m4 = m; nick(m, 1, 'Gamma', '#fff', 1); }, () => { nick(m4!, 1.13, 'Gamma', '#fff', 2); }, true);
    const strokeSame = held((m) => { m4 = m; nick(m, 1, 'Gamma', '#fff', 1); }, () => { nick(m4!, 1.13, 'Gamma', '#fff', 1); }, false);
    sb['_lmFontRev'] = 0;
    const r01 = (x: { kept: boolean; m: M }, wantRev: number, wantSw: number | null): boolean => x.m.rev === wantRev && (wantSw === null || x.m.sw === wantSw);
    const revOk = r01(revMove, 2, null) && r01(revOver, 2, null) && r01(revBig, 1000000, null) && !revBig.kept;
    const strokeOk = strokeOff.m.sw === 0 && strokeScaled.m.sw !== ~~(strokeScaled.m.px * 0.1) && strokeSame.kept;
    check('#256 PERF256-R01 nick raster hold: a font that loaded since (revision 0 -> 2, and a large step 0 -> 1000000) is made at once while gliding and over budget; a stroke turned off or rescaled is made at once; the same stroke policy at a neighbouring size is kept',
        revOk && strokeOk, JSON.stringify({ revMove: revMove.m.rev, revOver: revOver.m.rev, revBig: revBig.m.rev, strokeOff: strokeOff.m.sw, strokeScaled: [strokeScaled.m.sw, strokeScaled.m.px], strokeSame: strokeSame.kept }));
    check('#256 nick rasters while the zoom glides: 121 steps 0.5 -> 2.0 make ' + glide.made + ' rasters instead of ' + still.made + ' (' + glide.held + ' frames kept a neighbouring size, at most ' + glide.maxOff.toFixed(3) + 'x off); settled the exact size at once; a renamed or recoloured nick is made at once',
        glide.made < still.made && glide.held > 0 && glide.maxOff < 1.2 && still.held === 0 && still.maxOff === 1 && lastExact && renamed && recoloured && settledExact,
        JSON.stringify({ still: still.made, glide: glide.made, held: glide.held, maxOff: glide.maxOff, renamed, recoloured, settledExact }));
}

async function selfTest(): Promise<number> {
    let failed = 0;
    const check = (name: string, ok: boolean, info?: string): void => {
        console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && info ? '\n     ' + info.trim().split('\n').join('\n     ') : ''));
        if (!ok) failed++;
    };
    try { skinBudgetChecks(check); } catch (e: unknown) { check('skin array budget checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { fpsShownChecks(check); } catch (e: unknown) { check('#214 phone stats FPS checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { removedBodyChecks(check); } catch (e: unknown) { check('removed fade body checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { pieSpriteChecks(check); } catch (e: unknown) { check('teams pie sprite checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { frameClockChecks(check); } catch (e: unknown) { check('frame clock checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { textResetChecks(check); } catch (e: unknown) { check('#253 RES-09 text reset checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { cameraSmoothnessChecks(check); } catch (e: unknown) { check('camera smoothness checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { accessoryChecks(check); } catch (e: unknown) { check('#208 accessory physics checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { legend3dChecks(check); } catch (e: unknown) { check('#222 Legend 3D checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { shaderWarmChecks(check); } catch (e: unknown) { check('#225 shader warm-up checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { slotAffinityChecks(check); } catch (e: unknown) { check('#225 raster slot checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { gpuEffectChecks(check); } catch (e: unknown) { check('#233 GPU effect checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { gpuEffectBuildChecks(check); } catch (e: unknown) { check('DLM-R07 GPU effect build checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { shadowTxChecks(check); } catch (e: unknown) { check('#233 DLM-R08/R09 shadow pass checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { optionalLinkChecks(check); } catch (e: unknown) { check('#233 DLM-R11/R12 optional link checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { gpuListChecks(check); } catch (e: unknown) { check('#256 RP-01 accepted-body list checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { gpuPassChecks(check); } catch (e: unknown) { check('#256 RP-02/05/06 render pass checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { nickHoldChecks(check); } catch (e: unknown) { check('#256 nick raster hold checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { skinSheetChecks(check); } catch (e: unknown) { check('2-frame skin sheet checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { teamNickChecks(check); } catch (e: unknown) { check('#270 VIS-04 team nick checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { cfgLabelAndAlphaChecks(check); } catch (e: unknown) { check('#292 CFG-03/04/05/07 checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    try { mergePoolChecks(check); } catch (e: unknown) { check('#264 drawMerge checks ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
    const tmp = os.tmpdir();
    const profiles = (): string[] => fs.readdirSync(tmp).filter((n) => n.startsWith('lm-glbatch-'));
    const before = new Set(profiles());
    const noChrome = path.join(tmp, 'lm-glbatch-selftest-no-chrome', 'chrome.exe');
    const run = (a: string[]): { status: number | null; out: string } => {
        const r = cp.spawnSync(process.execPath, [__filename, ...a], { env: { ...process.env, CHROME_PATH: noChrome }, encoding: 'utf8', timeout: 60000 });
        return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
    };
    const rows: Array<[string[], number, string]> = [
        [['--pixi', '--only', ''], 1, 'FAIL glbatch: --only requires non-empty TEXT'],
        [['--pixi', '--only'], 1, 'FAIL glbatch: --only requires non-empty TEXT'],
        [['--only', '--pixi'], 1, 'FAIL glbatch: --only requires non-empty TEXT'],
        [['--pixi', '--only', 'X', '--only', 'Y'], 1, 'FAIL glbatch: duplicate --only'],
        [['--only', 'X'], 1, 'FAIL glbatch: --only requires --pixi'],
        [['--dlvirus', '--only', 'X'], 1, 'FAIL glbatch: --only requires --pixi'],
        [['--pixi', '--jelly-mask-gate', '--only', 'X'], 1, 'FAIL glbatch: --only is not supported with --jelly-mask-gate'],
        [['--pixi', '--only=X'], 1, 'FAIL glbatch: --only=TEXT is not supported'],
        [['--pixi', '--require-browser'], 1, 'FAIL glbatch: Chrome not found'],
        [['--pixi', '--only', 'Teams colours'], 1, 'FAIL glbatch: Chrome not found'],
        [['--require-browser'], 1, 'FAIL glbatch: Chrome not found'],
        [['--pixi'], 0, 'glbatch: skipped (Chrome not found'],
        [[], 0, 'glbatch: skipped (Chrome not found']
    ];
    for (const [a, code, want] of rows) {
        const r = run(a);
        check('glbatch.js ' + JSON.stringify(a.join(' ')) + ': exit ' + code + ', "' + want + '"', r.status === code && r.out.indexOf(want) >= 0, 'exit ' + r.status + ': ' + r.out);
    }
    check('no lm-glbatch-* profile made by those runs', profiles().every((n) => before.has(n)));
    check('glbatch.js "--pixi --only X --present-fault": exit 1', (() => { const r = run(['--pixi', '--only', 'X', '--present-fault']); return r.status === 1 && r.out.indexOf('FAIL glbatch: --present-fault needs render or inactive') >= 0; })());
    check('glbatch.js "--pixi --present-fault render" (no --only): exit 1', (() => { const r = run(['--pixi', '--present-fault', 'render']); return r.status === 1 && r.out.indexOf('FAIL glbatch: --present-fault needs --pixi and --only TEXT') >= 0; })());
    /* the presentation witness (pageLib's presentFrame) on fake renderers shaped as render-pixi-init.js's
     * present: true without PixiJS or while PixiJS is inactive (no frame), false when the render throws,
     * one more P.frames after a rendered frame */
    interface FakeP { frames?: number; renderer: { render?: ((o?: unknown) => unknown) | undefined } | null }
    interface FakeR { _lmPixi?: FakeP | null | undefined; _lmFrameGL?: boolean | undefined; _lmPixiActive?: (() => boolean) | undefined; _lmPixiPresent(): boolean | void }
    interface Witness { present(R: FakeR, P: FakeP | null | undefined): boolean }
    const witness: Witness = { present: pageLib()._env.presentFrame };
    const fakeP = (): FakeP => ({ frames: 0, renderer: { render: () => undefined } });
    const fakeR = (P: FakeP | null, mode: string): FakeR => {
        const R: FakeR = {
            _lmPixi: P, _lmFrameGL: true, _lmPixiActive: () => mode !== 'inactive',
            _lmPixiPresent(): boolean {
                const p = R._lmPixi;
                if (!p) return true;
                if (mode === 'false') return false;
                if (mode === 'throw') throw new Error('present threw');
                if (!(R._lmPixiActive && R._lmPixiActive()) || !R._lmFrameGL) return true;
                try { if (!p.renderer) throw new Error('PixiJS destroyed'); if (p.renderer.render) p.renderer.render(); } catch (_e) { return false; }
                p.frames = (p.frames || 0) + 1;
                if (mode === 'swap') R._lmPixi = fakeP();
                return true;
            }
        };
        return R;
    };
    const pres = (mode: string): { ok: boolean; frames: number } => {
        const P = fakeP(), ok = witness.present(fakeR(P, mode), P);
        return { ok: ok, frames: P.frames || 0 };
    };
    const healthy = pres('healthy');
    check('presentFrame: a rendered present (one more PixiJS frame) is witnessed', healthy.ok && healthy.frames === 1);
    check('presentFrame: a true present of an inactive PixiJS (no frame) is not witnessed', !pres('inactive').ok);
    check('presentFrame: a present that returns false is not witnessed', !pres('false').ok);
    let threw = false, thrownOk = true;
    try { thrownOk = pres('throw').ok; } catch (_e) { threw = true; }
    check('presentFrame: a present that throws gives false and does not throw', !threw && !thrownOk);
    check('presentFrame: PixiJS replaced during the present (another owner) is not witnessed', !pres('swap').ok);
    check('presentFrame: without PixiJS state (P null) false', !witness.present(fakeR(null, 'healthy'), null));
    const gone: FakeP = { frames: 0, renderer: null };
    Object.assign(globalThis, { window: { __glbPresentFault: 'render' } });
    try {
        let goneThrew = false, goneOk = true;
        try { goneOk = witness.present(fakeR(gone, 'healthy'), gone); } catch (_e) { goneThrew = true; }
        check('presentFrame: a PixiJS state whose renderer is gone (a pending render fault) gives false and does not throw', !goneThrew && !goneOk);
    } finally { Reflect.deleteProperty(globalThis, 'window'); }
    /* --present-fault through the page global, once, the renderer as before afterwards */
    for (const fault of ['render', 'inactive']) {
        const win = { __glbPresentFault: fault };
        Object.assign(globalThis, { window: win });
        try {
            const P = fakeP(), R = fakeR(P, 'healthy'), render0 = P.renderer && P.renderer.render, active0 = R._lmPixiActive;
            const first = witness.present(R, P), second = witness.present(R, P);
            check('presentFrame --present-fault ' + fault + ': the first present fails, once; the next one is witnessed, the renderer as before',
                !first && second && win.__glbPresentFault === '' && P.frames === 1 && !!P.renderer && P.renderer.render === render0 && R._lmPixiActive === active0 && R._lmFrameGL === true);
        } finally { Reflect.deleteProperty(globalThis, 'window'); }
    }
    /* the golden write gate (cellGoldens with --update-goldens) on a stubbed page: the Teams scene only,
     * written into a temporary folder (never fixtures/glbatch). The valid control writes its two
     * goldens; a wrong backend, a GL error, an empty tile, a changed cell colour, a scene not as built
     * and a short tile each write none and fail (the short tile never reaches the PNG or the compare). */
    const team = teamsGoldenScene(':teams'), want = GOLDEN_TILE[2] * GOLDEN_TILE[3] * 4;
    const stub = (mut: string) => async (expr: string): Promise<GoldenFrameRes> => {
        const m = /"backend":"(\w+)"/.exec(expr), backend = m ? m[1] || '' : '';
        const tile = Buffer.alloc(mut === 'short' ? want - 4 : want, 0x80);
        const pts: number[][] = [];
        for (const b of team.bodies) for (let k = 0; k < 5; k++) pts.push(b.rgb.concat([255]));
        const colors = team.cells.map((c) => String(c['color']));
        if (mut === 'colour') colors[0] = '#000000';
        return { ok: true, backend: mut === 'backend' ? (backend === 'webgl' ? 'canvas' : 'webgl') : backend, glError: mut === 'glerror' ? 1 : 0,
            tile: tile.toString('base64'), tileLit: mut === 'unlit' ? 0 : GOLDEN_TILE[2] * GOLDEN_TILE[3], pts: pts, colors: colors };
    };
    for (const mut of ['control', 'backend', 'glerror', 'unlit', 'colour', 'scene', 'short']) {
        const dir = fs.mkdtempSync(path.join(tmp, 'lm-glbgold-')), lines: string[] = [], log0 = console.log;
        let nf = -1;
        console.log = (...a: unknown[]): void => { lines.push(a.map(String).join(' ')); };
        try {
            nf = await cellGoldens(stub(mut), { select: (n) => n === 'Teams colours', scenes: [Object.assign({}, team, { ok: mut !== 'scene' })], goldenDir: dir, update: true });
        } catch (e: unknown) { lines.push('threw ' + String(e)); } finally { console.log = log0; }
        const pngs = fs.readdirSync(dir).filter((n) => n.endsWith('.png')).sort();
        fs.rmSync(dir, { recursive: true, force: true });
        const compared = lines.some((l) => l.indexOf('against the golden') >= 0 || l.indexOf('golden written') >= 0);
        if (mut === 'control') check('cellGoldens --update-goldens, a valid tile: both goldens written and compared, nothing failed (' + pngs.join(', ') + ')', nf === 0 && pngs.join() === 'teams-canvas.png,teams-webgl.png', lines.join('\n'));
        else check('cellGoldens --update-goldens, ' + mut + ': no golden written, the case fails' + (mut === 'short' ? ', the tile never encoded or compared' : ''),
            nf > 0 && pngs.length === 0 && (mut !== 'short' || !compared), lines.join('\n'));
    }
    /* the dense capture of lib/bench-scene.js (bench-client.js --capture), its Node build, on fake renderers:
     * every frame presented by the same PixiJS, else it throws; every layer composited, else it throws */
    interface DenseLayer { id: string; tagName: string }
    interface DenseDr { _lmPixi: { frames: number; state?: string; lost?: boolean } | null; renderFrame(): void; _lmPixiPresent(): boolean; _lmPixiActive(): boolean }
    interface FakeSync { n: number }
    interface FakeFenceGl {
        SYNC_GPU_COMMANDS_COMPLETE: number; SYNC_STATUS: number; SIGNALED: number;
        fenceSync(c: number, f: number): FakeSync | null; flush(): void; getSyncParameter(s: FakeSync, p: number): unknown; deleteSync(s: FakeSync | null): void; isContextLost(): boolean;
    }
    interface FrameHookDr { _lmFrameDue?: (ts: number) => boolean }
    interface DenseApi {
        GPU_IN_FLIGHT?: number;
        denseFrames(dr: DenseDr, frames: number): number;
        drawLayers(x: { drawImage(e: DenseLayer, dx: number, dy: number, dw: number, dh: number): void }, layers: readonly DenseLayer[], W: number, H: number): void;
        holdFrames?: (dr: FrameHookDr, due?: () => boolean) => () => void;
        gpuPacer?: (getGl: () => FakeFenceGl | null, maxInFlight: number) => { due: () => boolean; drop: () => void };
        gpuCaughtUp?: (gl: FakeFenceGl | null, wait: (ms: number) => Promise<void>, clock: () => number, limitMs: number, pollMs: number) => Promise<number>;
    }
    const dense: DenseApi = require('./lib/bench-scene.js');
    const denseDr = (o: { pixi?: boolean; failAt?: number; dropAt?: number; inactive?: boolean; noFrame?: boolean }): DenseDr => {
        let f = 0;
        const dr: DenseDr = {
            _lmPixi: o.pixi === false ? null : o.inactive ? { frames: 7, state: 'ready', lost: true } : { frames: 7 },
            renderFrame(): void { f++; if (o.dropAt === f) dr._lmPixi = null; },
            _lmPixiPresent(): boolean { if (o.failAt === f) return false; if (dr._lmPixi && !o.noFrame) dr._lmPixi.frames++; return true; },
            _lmPixiActive: () => !o.inactive
        };
        return dr;
    };
    const random0 = Math.random;
    const denseRows: Array<[string, Parameters<typeof denseDr>[0], string | number]> = [
        ['every frame presented by PixiJS', {}, 4],
        ['no PixiJS (the Canvas2D painters)', { pixi: false }, 0],
        ['the present fails on frame 1', { failAt: 1 }, 'dense capture: Pixi presentation failed at frame 1'],
        ['the present fails on the last frame', { failAt: 4 }, 'dense capture: Pixi presentation failed at frame 4'],
        ['PixiJS dropped at frame 2', { dropAt: 2 }, 'dense capture: PixiJS renderer changed at frame 2'],
        ['PixiJS there but inactive (its state named)', { inactive: true }, 'dense capture: PixiJS present but inactive (state ready, lost true)'],
        ['a true present without a PixiJS frame', { noFrame: true }, 'dense capture: 0 of 4 frames presented by PixiJS']
    ];
    for (const [what, o, want] of denseRows) {
        let got: string | number;
        try { got = dense.denseFrames(denseDr(o), 4); } catch (e: unknown) { got = e instanceof Error ? e.message : String(e); }
        check('bench-scene denseFrames, ' + what + ': ' + (typeof want === 'number' ? want + ' PixiJS frames' : 'throws "' + want + '"') + ', Math.random untouched', got === want && Math.random === random0, 'got ' + got);
    }
    const drawn: string[] = [];
    let layerErr = '';
    dense.drawLayers({ drawImage: (e) => { drawn.push(e.id); } }, [{ id: 'bg', tagName: 'CANVAS' }, { id: 'canvas', tagName: 'CANVAS' }], 8, 8);
    try { dense.drawLayers({ drawImage: () => { throw new Error('tainted'); } }, [{ id: '', tagName: 'CANVAS' }], 8, 8); } catch (e: unknown) { layerErr = e instanceof Error ? e.message : String(e); }
    check('bench-scene drawLayers: every layer drawn; one that cannot be drawn throws (none left out)',
        drawn.join() === 'bg,canvas' && layerErr === 'dense capture: cannot composite layer CANVAS: Error: tainted', 'drawn ' + drawn.join() + '; ' + layerErr);
    /* GPU work in flight bounded (lib/bench-scene.js gpuPacer, holdFrames, gpuCaughtUp): unthrottled headless
     * frames have no GPU backpressure, and a GPU-bound crowd queued seconds of GPU work until a Windows GPU
     * timeout lost every WebGL context ("PixiJS present but inactive"). A fake WebGL2 context whose GPU
     * finishes the fences in order when told; it has no blocking call (clientWaitSync, finish, readPixels) */
    const fenceGl = (): { gl: FakeFenceGl; done(n: number): void; live(): number; calls: string[]; lose(): void } => {
        let made = 0, finished = 0, lost = false;
        const live = new Set<FakeSync>(), calls: string[] = [];
        const gl: FakeFenceGl = {
            SYNC_GPU_COMMANDS_COMPLETE: 0x9117, SYNC_STATUS: 0x9114, SIGNALED: 0x9119,
            fenceSync(): FakeSync | null { if (lost) return null; const s = { n: ++made }; live.add(s); calls.push('fence'); return s; },
            flush(): void { calls.push('flush'); },
            getSyncParameter(s: FakeSync, p: number): unknown { return p === 0x9114 && s.n <= finished ? 0x9119 : 0x9118; },
            deleteSync(s: FakeSync | null): void { if (s) live.delete(s); },
            isContextLost(): boolean { return lost; }
        };
        return { gl, done(n: number): void { finished = Math.max(finished, n); }, live: () => live.size, calls, lose(): void { lost = true; } };
    };
    const hasPacing = typeof dense.gpuPacer === 'function' && typeof dense.holdFrames === 'function' && typeof dense.gpuCaughtUp === 'function';
    check('bench-scene: GPU pacing for unthrottled frames (gpuPacer, holdFrames, gpuCaughtUp; GPU_IN_FLIGHT 6)', hasPacing && dense.GPU_IN_FLIGHT === 6, 'GPU_IN_FLIGHT ' + dense.GPU_IN_FLIGHT);
    if (hasPacing) {
        const F = fenceGl();
        let cur: FakeFenceGl | null = F.gl;
        const pc = dense.gpuPacer!(() => cur, 6);
        const first: boolean[] = [];
        for (let i = 0; i < 8; i++) first.push(pc.due());
        F.done(2);
        const after = [pc.due(), pc.due(), pc.due()];
        check('gpuPacer: 6 frames of an unfinished GPU drawn, the 7th and 8th held; two finished let two more through (at most 6 fenced at a time)',
            first.join() === 'true,true,true,true,true,true,false,false' && after.join() === 'true,true,false' && F.live() === 6, first.join() + ' / ' + after.join() + ', live ' + F.live());
        F.done(100);
        const caught = [pc.due(), F.live()];
        const G = fenceGl();
        cur = G.gl;
        const swapped = [pc.due(), F.live(), G.live()];
        G.lose();
        const lostDue = [pc.due(), pc.due(), G.live()];
        cur = null;
        const none = pc.due();
        check('gpuPacer: a caught-up GPU draws (finished fences deleted); a new context drops the old fences; a lost or missing context never holds a frame',
            caught.join() === 'true,1' && swapped.join() === 'true,0,1' && lostDue.join() === 'true,true,0' && none === true, caught.join() + ' / ' + swapped.join() + ' / ' + lostDue.join() + ' / ' + none);
        /* holdFrames over the page's own _lmFrameDue (the FPS limit decides first) and back */
        const fpsLimit = (_ts: number): boolean => fpsDue;
        let fpsDue = true, gate = true;
        const own: FrameHookDr = { _lmFrameDue: fpsLimit };
        const relHeld = dense.holdFrames!(own);
        const heldDue = own._lmFrameDue!(0);
        relHeld();
        const relGate = dense.holdFrames!(own, () => gate);
        const gated = [own._lmFrameDue!(0)];
        gate = false; gated.push(own._lmFrameDue!(0));
        gate = true; fpsDue = false; gated.push(own._lmFrameDue!(0));
        relGate();
        const proto: FrameHookDr = Object.create({ _lmFrameDue: fpsLimit }) as FrameHookDr;
        const relProto = dense.holdFrames!(proto);
        const protoHeld = Object.prototype.hasOwnProperty.call(proto, '_lmFrameDue');
        relProto();
        check('holdFrames: held skips every frame; a gate decides after the page FPS limit; let go restores its own hook or the inherited one',
            heldDue === false && gated.join() === 'true,false,false' && own._lmFrameDue === fpsLimit && protoHeld && !Object.prototype.hasOwnProperty.call(proto, '_lmFrameDue'),
            heldDue + ' / ' + gated.join() + ' / restored ' + (own._lmFrameDue === fpsLimit) + ' / proto ' + protoHeld);
        /* gpuCaughtUp: polls without blocking (a fake clock), resolves its ms, or throws at its limit; the fence always deleted */
        let clock = 0;
        const W = fenceGl();
        const tick = (ms: number): Promise<void> => { clock += ms; if (clock >= 60) W.done(1); return Promise.resolve(); };
        const ms = await dense.gpuCaughtUp!(W.gl, tick, () => clock, 1000, 20);
        const S = fenceGl();
        let stuckErr = '';
        clock = 0;
        try { await dense.gpuCaughtUp!(S.gl, (d) => { clock += d; return Promise.resolve(); }, () => clock, 100, 20); } catch (e: unknown) { stuckErr = e instanceof Error ? e.message : String(e); }
        const noGl = await dense.gpuCaughtUp!(null, () => Promise.resolve(), () => 0, 100, 20);
        check('gpuCaughtUp: 60 ms of queued work waited for by polling a fence (flushed, deleted); a GPU that never finishes throws at the limit; no context: -1',
            ms === 60 && W.calls.join() === 'fence,flush' && W.live() === 0 && stuckErr === 'dense capture: the GPU did not finish its queued work within 100 ms' && S.live() === 0 && noGl === -1,
            ms + ' ' + W.calls.join() + ' live ' + W.live() + ' / ' + stuckErr + ' live ' + S.live() + ' / ' + noGl);
    }
    return failed;
}

async function main(): Promise<void> {
    if (args.includes('--self-test')) {
        const nf = await selfTest();
        console.log(nf ? 'FAIL glbatch --self-test: ' + nf + ' check(s) failed' : 'glbatch --self-test ok');
        process.exitCode = nf ? 1 : 0;
        return;
    }
    /* a bad selection fails before any browser or profile */
    const fe = glbFilterError();
    if (fe) { console.log('FAIL glbatch: ' + fe); process.exitCode = 1; return; }
    /* (CHROME_PATH naming no file: not found) */
    const chrome = findChrome();
    if (!chrome || !fs.existsSync(chrome)) {
        if (STRICT) { console.log('FAIL glbatch: Chrome not found; set CHROME_PATH'); process.exitCode = 1; }
        else console.log('glbatch: skipped (Chrome not found; set CHROME_PATH)');
        return;
    }
    let oldText: string;
    try { oldText = readOld(PIXI ? PIXI_REF : 'c677d1ba'); } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        /* --pixi: without its frozen reference the gate has nothing to compare the bodies with */
        if (PIXI || REQUIRE_BROWSER) { console.log('FAIL glbatch' + (PIXI ? ' --pixi' : '') + ': reference version not available (' + msg.split('\n')[0] + '; --ref REF or --old FILE|DIR)'); process.exitCode = 1; return; }
        console.log('glbatch: skipped (reference version not available: ' + msg.split('\n')[0] + ')'); return;
    }
    const NEW = rendererFactory(_lmReadSource('ogario/ogario.v4.js'));
    const fxSource = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
    const fxMethods = ['drawSpecialSkin', 'drawImageSpecialSkin', 'lmDrawSpecialArrow'].map(n => {
        const i = fxSource.indexOf('this.' + n + ' = function');
        if (i < 0) throw Error('special method ' + n);
        return n + ':' + block(fxSource, fxSource.indexOf('function', i));
    }).join(',');
    const specialFactory = 'function(window,drawRender,SpecialEffectPlayers){function loadIconSpecialSkins(){throw Error("unexpected asset load");}return {' + fxMethods + '};}';
    const OLD = labelsAsNow(rendererFactory(oldText), NEW);
    /* the real Cell prototype the canvas backend's cells draw with (TEST-GOLDENS2) */
    const CELL = cellProto.sources(fxSource);
    /* (the reference's name in the --pixi results) */
    const refName = opt('--old', null) || opt('--ref', PIXI ? PIXI_REF : 'c677d1ba');

    const J = bench.loadJelly();
    await J.initWasm();
    J.setEngine('wasm');

    const port = 9300 + Math.floor(Math.random() * 500);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-glbatch-'));
    const guard = offline.guard('glbatch');
    const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run',
        '--no-default-browser-check', '--ignore-gpu-blocklist', '--window-size=1920,1080',
        ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] : []), ...guard.args, 'about:blank'], { stdio: 'ignore' });
    const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
    let ws: MinimalWebSocket | undefined;
    const done = (code: number): void => { if (ws) console.log(guard.summary()); try { if (ws) ws.close(); } catch (_e) { } proc.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_e) { } process.exit(code); }, 300); };
    try {
        let ver: unknown;
        for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch (_e) { await sleep(200); } }
        if (!ver) { console.log(STRICT ? 'FAIL glbatch: Chrome did not start' : 'glbatch: skipped (Chrome did not start)'); return done(STRICT ? 1 : 0); }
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
        await guard.install(send, { sessions: true });
        const evaluate = async <T>(expr: string): Promise<T> => {
            const m = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
            if (m.error) throw new Error(m.error.message);
            if (m.result?.exceptionDetails) throw new Error((m.result.exceptionDetails.exception && m.result.exceptionDetails.exception.description) || m.result.exceptionDetails.text);
            return m.result?.result?.value as T;
        };
        await send('Runtime.enable');
        await evaluate('window.__glbSkinned = ' + JSON.stringify(SKINNED) + '; window.__glb = (' + pageLib.toString() + ')(); ' +
            'window.__glbSpecialFactory = (' + specialFactory + '); window.__glbOld = ' + JSON.stringify(OLD.factory) + '; window.__glbNew = ' + JSON.stringify(NEW.factory) + '; ' +
            'window.__glbDefaults = ' + NEW.defaults + '; ' +
            /* (TEST-GOLDENS2: the real Cell prototype, and the page globals its draw reads) */
            'window.dyinglight1load = "no"; window.checkVideos = function () { }; ' + CELL.grad + 'window._getFallbackGradient = _getFallbackGradient; ' +
            'window.__glbProto = ' + JSON.stringify(CELL.proto) + '; true');
        /* --present-fault: the first witnessed present of the selected cases fails (presentFrame) */
        if (PRESENT_FAULT) await evaluate('window.__glbPresentFault = ' + JSON.stringify(PRESENT_FAULT) + '; true');
        /* a fault asked for but never made: the run proves nothing */
        const presentFaultLeft = async (): Promise<number> => {
            if (!PRESENT_FAULT || !(await evaluate<string>('window.__glbPresentFault || ""'))) return 0;
            console.log('FAIL glbatch --present-fault ' + PRESENT_FAULT + ': no selected case presented');
            return 1;
        };
        /* every PixiJS present of a case witnessed (presentFrame: the same owner, one more PixiJS frame) */
        const witnessed = (r: { presentOk?: boolean }, name: string): boolean => {
            if (r.presentOk === true) return true;
            console.log('     ' + name + ': a PixiJS present was not witnessed (presentOk ' + r.presentOk + ')');
            return false;
        };

        /* nick and mass where Cell.draw's Canvas2D puts them (c2d: cellLabels of the working copy): the
         * GPU text pass, or (pixi) the PixiJS scene's labels; returns the failed checks */
        const labelChecks = async (c2d: string, pixi: boolean): Promise<number> => {
            await evaluate('window.__glbC2d = ' + JSON.stringify(c2d) + '; true');
            let nf = 0;
            for (const lc of [{ scale: 0.35, dpr: 1, sizes: [100, 300, 800, 1500] }, { scale: 1, dpr: 1, sizes: [45, 120, 300, 600] }, { scale: 1, dpr: 2, sizes: [45, 120, 300] },
                { scale: 0.6, dpr: 3, sizes: [45, 120, 300] }, { scale: 2, dpr: 1, sizes: [45, 150, 300] }, { scale: 1, dpr: 1, sizes: [60, 250], map: { namesStroke: false, massStroke: false } },
                { scale: 1, dpr: 2, sizes: [60, 250], settings: { namesScale: 1.5, massScale: 4, strokeScale: 2 } }, { scale: 1, dpr: 1, sizes: [60, 250], settings: { namesFontFamily: 'Arial', massFontFamily: 'Arial' } },
                { scale: 1, dpr: 1, sizes: [60, 250], map: { noNames: true } }, { scale: 0.8, dpr: 1.25, sizes: [45, 140, 400] }, { scale: 0.7, dpr: 1.5, sizes: [45, 140, 400] },
                { scale: 1, dpr: 1, sizes: [60, 250], settings: { textAlpha: 0.7 } },
                { scale: 1, dpr: 1, sizes: [250, 400], map: { noNames: true, massStroke: true, shortMass: true }, settings: { massColor: '#ffffff', massStrokeColor: '#000000', strokeScale: 2, textAlpha: 0.7 }, cellColor: '#008000', massPixelCheck: true, maxDiff: 8, maxOver8: 0 },
                { scale: 1, dpr: 1, sizes: [250], map: { noNames: true, massStroke: true, shortMass: false }, settings: { massColor: '#ffffff', massStrokeColor: '#000000', strokeScale: 4, textAlpha: 0.7 }, cellColor: '#008000', massPixelCheck: true, maxDiff: 8, maxOver8: 0 },
                { scale: 1, dpr: 1, sizes: [250], map: { noNames: true, massStroke: false, shortMass: true }, settings: { massColor: '#ffffff', textAlpha: 0.7 }, cellColor: '#008000', massPixelCheck: true, maxDiff: 48, maxOver8: 256 },
                { scale: 1, dpr: 1, sizes: [100, 150], virus: true }, { scale: 0.5, dpr: 2, sizes: [100, 150], virus: true }] as Array<{
                scale: number; dpr: number; sizes: number[]; map?: Record<string, unknown>; settings?: Record<string, unknown>; virus?: boolean; cellColor?: string; massPixelCheck?: boolean; maxDiff?: number; maxOver8?: number;
            }>) {
                const la = await evaluate<LabelAlignRes>('__glb.labelAlign(__glbNew, __glbDefaults, ' + JSON.stringify(Object.assign({ pixi: pixi }, lc)) + ', __glbC2d)');
                const nm = (pixi ? 'PixiJS ' : '') + 'labels where Canvas2D has them ' + JSON.stringify(Object.assign({}, lc, { sizes: undefined, maxDiff: undefined, maxOver8: undefined }));
                if (la.why) { console.log('FAIL ' + nm + ': ' + la.why); nf++; continue; }
                let worst = 0, drawn = la.glError === 0 && la.rows.length === lc.sizes.length, pxMax = 0, pxOver8 = 0;
                if (la.rows.length !== lc.sizes.length) console.log('     ' + nm + ': ' + la.rows.length + ' rows for ' + lc.sizes.length + ' sizes');
                for (const r of la.rows) {
                    if (!r.sceneOk || !r.presentOk) { drawn = false; console.log('     ' + nm + ' size ' + r.size + ': scene ' + r.sceneOk + ', present witnessed ' + r.presentOk); }
                    if (r.pixDiff) { pxMax = Math.max(pxMax, r.pixDiff.max); pxOver8 = Math.max(pxOver8, r.pixDiff.over8); }
                    console.log('     ' + nm + ' size ' + r.size + ' (nick ' + r.font + ' px): nick ink centre GPU ' + r.nickGl + ' / Canvas2D ' + r.nick2d + ' (dy ' + r.nickDy + ', ink rows ' + r.nickH.join('/') +
                        '), mass GPU ' + r.massGl + ' / Canvas2D ' + r.mass2d + ' (dy ' + r.massDy + ', ink rows ' + r.massH.join('/') + ')' +
                        (r.pixDiff ? ', pixels max ' + r.pixDiff.max + ' >8: ' + r.pixDiff.over8 + ' >32: ' + r.pixDiff.over32 : ''));
                    if (!lc.virus && !(lc.map && lc.map['noNames'])) { if (r.nickDy == null) drawn = false; else worst = Math.max(worst, Math.abs(r.nickDy)); }
                    if (r.massDy == null) drawn = false; else worst = Math.max(worst, Math.abs(r.massDy));
                    if (lc.massPixelCheck && (!r.pixDiff || r.pixDiff.max > (lc.maxDiff ?? 8) || r.pixDiff.over8 > (lc.maxOver8 ?? 0))) drawn = false;
                }
                /* 1 px; when a world unit is more than a pixel, a world unit and a half pixel more:
                 * Canvas2D (layoutNick) cuts the nick box and its half to whole world units */
                const wu = lc.scale * lc.dpr, tol = wu > 1 ? +(wu + 0.5).toFixed(2) : 1;
                const okl = drawn && worst <= tol;
                if (!okl) nf++;
                console.log((okl ? 'ok   ' : 'FAIL ') + nm + ': drawn by both, nick and mass at most ' + tol + ' px above or below the Canvas2D ones (worst ' + worst.toFixed(2) + ' px' +
                    (lc.massPixelCheck ? ', mass pixels max ' + pxMax + ' >8: ' + pxOver8 : '') + ')');
            }
            return nf;
        };
        /* every mode draws with the working copy's PixiJS renderer (its custom WebGL renderer is retired,
         * #74 R): the PixiJS bundle (--pixi FILE, default the vendored one) */
        const pixiIdx = args.indexOf('--pixi');
        const pf = (pixiIdx >= 0 && args[pixiIdx + 1] && !args[pixiIdx + 1].startsWith('--')) ? args[pixiIdx + 1] :
            path.join(root, 'LMexpress', 'vendor', 'pixi-8.23.0.min.js');
        await evaluate(fs.readFileSync(pf, 'utf8') + '\n;typeof PIXI');
        /* the PixiJS labels where Cell.draw's Canvas2D has them (--pixi --labels: only these) */
        const pixiLabels = async (): Promise<number> => {
            const c2dp = cellLabels(_lmReadSource('ogario/ogario.v4.js'));
            if (c2dp) return labelChecks(c2dp, true);
            console.log('FAIL PixiJS label alignment: irenderfromagario or a cell label method could not be cut out of the source');
            return 1;
        };
        /* V1-9: the Dying Light virus picture on PixiJS against Canvas2D, live and removed (--dlvirus --pixi: only these) */
        const pixiDl = async (): Promise<number> => {
            const dlf = NEW.factory.replace(/return R;\n\}$/, 'R.__dl = { sync: lmDlSync, draw: lmDlVirusDraw }; return R;\n}');
            if (dlf === NEW.factory) { console.log('FAIL V1-9 Dying Light virus picture on PixiJS: lmDlSync / lmDlVirusDraw could not be exposed from the renderer factory'); return 1; }
            await evaluate('window.__glbNewDl = ' + JSON.stringify(dlf) + '; true');
            await evaluate('window.__glbVirusFns = ' + JSON.stringify(cellMethods(_lmReadSource('ogario/ogario.v4.js'), ['lmStaticVirusBodyPath', 'lmVirusSpikePath'], '')) + '; true');
            let nf = 0;
            for (const removed of [false, true]) {
                for (const jelly of [false, true]) {
                    for (const tr of [false, true]) {
                        const nm = 'V1-9 Dying Light virus picture on PixiJS, ' + (removed ? 'removed (fading out)' : 'live') + ', jelly ' + (jelly ? 'on' : 'off') + (tr ? ', transparent viruses 0.4' : '');
                        if (!selectCase(nm)) continue;
                        const dumpDir = opt('--dump', null);
                        const cfg = { scale: 1, jelly: jelly, removed: removed, dump: !!dumpDir, map: { virColors: false, virusGlow: false, showMass: false, showCellShadows: false, transparentViruses: tr }, settings: { virusAlpha: 0.4 } };
                        const v = await evaluate<DlVirusRes & { why?: string; pixiGlError?: number; ink?: number; miss?: number }>('__glb.pixiDlVirus(__glbNewDl, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                        if (v.pngGl && dumpDir) { for (const k of ['pngGl', 'pngRef'] as const) { fs.writeFileSync(path.join(dumpDir, 'pixidl-' + (removed ? 'r' : 'l') + (jelly ? 'j' : 'n') + (tr ? 't' : 'o') + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(v[k]!.split(',')[1], 'base64')); delete v[k]; } }
                        if (v.why) { console.log('FAIL ' + nm + ': ' + v.why); nf++; continue; }
                        console.log('     ' + nm + ': ' + v.n + ' px inside, pictured ' + v.pictured + ' (PixiJS ' + v.glPictured + '), differing > 8: ' + v.over8 + ', mean ' + v.mean.toFixed(2) + ', max ' + v.max.toFixed(0) + ', 2D calls on #canvas ' + v.ink + ', left out ' + v.miss);
                        const okv = v.ok && witnessed(v, nm) && v.pixiGlError === 0 && v.ink === 0 && v.miss === 0 && v.pictured > v.n * 0.5 && v.over8 <= v.n * 0.01 && v.mean <= 1.5;
                        if (!okv) nf++;
                        console.log((okv ? 'ok   ' : 'FAIL ') + nm + ': PixiJS draws it as Canvas2D (inside the body, over 1 % differing by more than 8 fails), nothing through the bridge');
                    }
                }
            }
            /* Dying Light off: the virus body is its colour only (nothing pictured in either) */
            if (selectCase('Dying Light off')) {
                const off = await evaluate<DlVirusRes & { why?: string; pixiGlError?: number }>('__glb.pixiDlVirus(__glbNewDl, __glbDefaults, ' + JSON.stringify({ scale: 1, jelly: false, off: true, map: { virColors: false, virusGlow: false, showMass: false, showCellShadows: false } }) + ')');
                const okOff = !off.why && off.ok && witnessed(off, 'Dying Light off on PixiJS') && off.pixiGlError === 0 && off.pictured === 0 && off.glPictured === 0 && off.over8 === 0;
                if (!okOff) nf++;
                console.log((okOff ? 'ok   ' : 'FAIL ') + 'Dying Light off on PixiJS: the virus body is its colour only in both (' + off.glPictured + ' px pictured on PixiJS' + (off.why ? ', ' + off.why : '') + ')');
            }
            return nf;
        };
        /* ---- --pixi [FILE] (PixiJS): the PixiJS cell bodies, grid, food and land against the WebGL ones of the
         * frozen reference (V1-1: --ref, default PIXI_REF), the rest against Canvas2D ---- */
        if (PIXI) {
            if (args.includes('--jelly-mask-gate')) {
                type MaskResult = {
                    caseName: string;
                    variant: string;
                    interior: number;
                    interiorBad: number;
                    exterior: number;
                    exteriorBad: number;
                    edge: number;
                    edgeBad: number;
                    totalBad: number;
                    max: number;
                    mean: number;
                    inkRef: number;
                    inkNative: number;
                    worst: [number, number, number];
                    /* the WebGL2 drawing buffer of the case: PixiJS resolution, its size and MSAA samples */
                    resolution: number;
                    bufferW: number;
                    bufferH: number;
                    samples: number;
                    antialias: boolean;
                    dpr: number;
                    /* the Canvas reference drawn twice is the same byte for byte */
                    refRepeatExact: boolean;
                    /* the worst bad pixels (edge first), both readbacks with their alpha */
                    bad: Array<{ x: number; y: number; region: string; delta: number; ref: number[]; native: number[] }>;
                };
                type CalibRow = { dpr: number; antialias: boolean; patches: number; max: number; mean: number; worst: { ref: number[]; native: number[]; alpha: number } | null };
                type GateReport = {
                    version: string;
                    adapter: string;
                    adapters: string[];
                    softwareOrUnknown: boolean;
                    rows: MaskResult[];
                    calib: CalibRow[];
                };
                const payload = String.raw`
(async function () {
    'use strict';
    const X = globalThis.PIXI;
    if (!X || X.VERSION !== '8.23.0') {
        throw Error('B39 expected the pinned PixiJS 8.23.0 vendor');
    }
    const W = 272, H = 248;
    const cases = [
        { name:'opaque-convex', dpr:1, scale:1, ox:0, oy:0, world:0, alpha:1, transparent:false, concave:false, aa:true },
        { name:'alpha-convex', dpr:1, scale:1, ox:.25, oy:.625, world:0, alpha:.48, transparent:true, concave:false, aa:true },
        { name:'alpha-concave', dpr:1, scale:.83, ox:.375, oy:.125, world:0, alpha:.63, transparent:true, concave:true, aa:true },
        { name:'fractional-world', dpr:1, scale:.677, ox:.31, oy:.73, world:98765.125, alpha:.52, transparent:true, concave:true, aa:true },
        { name:'dpr2', dpr:2, scale:.87, ox:.23, oy:.71, world:-86431.25, alpha:.55, transparent:true, concave:true, aa:true },
        { name:'dpr2-opaque', dpr:2, scale:1.04, ox:.5, oy:.25, world:0, alpha:1, transparent:false, concave:true, aa:true },
        { name:'no-msaa', dpr:1, scale:.92, ox:.37, oy:.19, world:0, alpha:.61, transparent:true, concave:true, aa:false }
    ];
    function surface(w,h) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const g = c.getContext('2d', {willReadFrequently:true});
        if (!g) throw Error('2D context unavailable');
        return { c, g };
    }
    function makeSkin(transparent) {
        const {c,g} = surface(96,96);
        g.fillStyle = transparent ? 'rgba(242,71,20,.62)' : '#f24714';
        g.fillRect(0,0,96,96);
        g.fillStyle = transparent ? 'rgba(21,190,245,.47)' : '#15bef5';
        g.fillRect(0,0,47,96);
        g.fillStyle = '#27db69';
        g.fillRect(49,4,43,38);
        if (transparent) {
            g.clearRect(18,19,17,28);
            g.clearRect(57,58,25,24);
        }
        g.fillStyle = 'rgba(245,245,30,.8)';
        g.beginPath(); g.arc(48,48,13,0,2*Math.PI); g.fill();
        return c;
    }
    function fixture(q) {
        const x = q.world + 17.125, y = -q.world + 33.375;
        const scale = q.scale;
        const tx = W/2 + q.ox - x*scale;
        const ty = H/2 + q.oy - y*scale;
        const pts = [], css = [];
        let maxR = 0;
        for (let i=0;i<24;i++) {
            const a = i * 2*Math.PI / 24;
            const r = q.concave
                ? (i%2 ? 63 : 92) + 2.5*Math.sin(3*a)
                : 81 + 3.25*Math.sin(3*a);
            const wx = x + r*Math.cos(a), wy = y + r*Math.sin(a);
            pts.push(wx,wy); css.push(wx*scale+tx,wy*scale+ty);
            maxR = Math.max(maxR,Math.hypot(wx-x,wy-y));
        }
        const lw = Math.max(Math.trunc(80/50),10), half = maxR+lw;
        return {x,y,pts,css,scale,tx,ty,lw,half};
    }
    function path(g,p) {
        g.beginPath(); g.moveTo(p[0],p[1]);
        for(let i=2;i<p.length;i+=2) g.lineTo(p[i],p[i+1]);
        g.closePath();
    }
    function reference(q,f,skin) {
        const {c,g} = surface(W*q.dpr,H*q.dpr);
        const s=q.dpr*f.scale;
        g.setTransform(s,0,0,s,q.dpr*f.tx,q.dpr*f.ty);
        g.globalAlpha=.72; g.fillStyle='#7554e5';
        path(g,f.pts); g.fill();
        g.globalAlpha=q.alpha; g.imageSmoothingEnabled=true;
        g.imageSmoothingQuality='low';
        g.save();
        try {
            g.clip();
            g.drawImage(skin,f.x-f.half,f.y-f.half,2*f.half,2*f.half);
            g.globalCompositeOperation='source-over';
            g.strokeStyle='#ff375f'; g.lineWidth=f.lw;
            g.lineCap='butt'; g.lineJoin='miter'; g.miterLimit=10;
            g.stroke();
        } finally { g.restore(); }
        g.setTransform(q.dpr,0,0,q.dpr,0,0);
        g.globalAlpha=1;
        g.fillStyle='#eeeedd'; g.fillRect(W/2-13,H/2-4,26,8);
        g.fillStyle='#06cf8d'; g.fillRect(5,7,9,7);
        return g.getImageData(0,0,c.width,c.height).data;
    }
    function poly(points) {
        return new X.Graphics().poly(points,true);
    }
    function build(renderer,q,f,skin,variant) {
        const stage = new X.Container(), resources = [];
        let tex = null;
        const own = n => { resources.push(n); return n; };
        try {
            const body = own(poly(f.css).fill({color:0x7554e5,alpha:.72}));
            stage.addChild(body);
            tex = X.Texture.from(skin);
            const sp = own(new X.Sprite(tex));
            sp.x = (f.x-f.half)*f.scale+f.tx;
            sp.y = (f.y-f.half)*f.scale+f.ty;
            sp.width = sp.height = 2*f.half*f.scale;
            sp.alpha = q.alpha;
            const outline = own(poly(f.css).stroke({
                width:f.lw*f.scale, color:0xff375f, alpha:q.alpha,
                alignment:.5, cap:'butt', join:'miter', miterLimit:10
            }));
            function addMasked(node,parent) {
                const m = own(poly(f.css).fill({color:0xffffff}));
                parent.addChild(m,node);
                node.mask = m;
            }
            if (variant==='group') {
                const group=own(new X.Container());
                group.addChild(sp,outline);
                addMasked(group,stage);
            } else if (variant==='per-op') {
                addMasked(sp,stage); addMasked(outline,stage);
            } else if (variant==='deliberate-unclipped') {
                stage.addChild(sp,outline);
            } else throw Error('unknown variant');
            const tail=own(new X.Graphics()
                .rect(W/2-13,H/2-4,26,8).fill({color:0xeeeedd})
                .rect(5,7,9,7).fill({color:0x06cf8d}));
            stage.addChild(tail);
            renderer.render({container:stage,clear:true});
            const b=surface(W*q.dpr,H*q.dpr);
            if (renderer.canvas.width!==b.c.width ||
                renderer.canvas.height!==b.c.height) {
                throw Error('B39 wrong framebuffer dimensions');
            }
            b.g.drawImage(renderer.canvas,0,0);
            return b.g.getImageData(0,0,b.c.width,b.c.height).data;
        } finally {
            for(const n of resources) if(n.mask) n.mask=null;
            for(let i=resources.length-1;i>=0;i--) {
                const n=resources[i];
                if(n.parent) n.parent.removeChild(n);
                if(!n.destroyed) n.destroy({children:false,texture:false,textureSource:false});
            }
            stage.destroy({children:false});
            if(tex && !tex.destroyed) tex.destroy(true);
        }
    }
    function distance2(px,py,ax,ay,bx,by) {
        const dx=bx-ax,dy=by-ay,d=dx*dx+dy*dy;
        const t=d>0?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/d)):0;
        return (px-ax-t*dx)**2+(py-ay-t*dy)**2;
    }
    function region(p,x,y,dpr,strokeCss) {
        let inside=false, dist=Infinity;
        for(let i=0,j=p.length-2;i<p.length;j=i,i+=2) {
            const ax=p[j],ay=p[j+1],bx=p[i],by=p[i+1];
            if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
            dist=Math.min(dist,distance2(x,y,ax,ay,bx,by));
        }
        if(Math.sqrt(dist)*dpr <= strokeCss*dpr/2+2) return 'edge';
        return inside?'interior':'exterior';
    }
    function delta(a,b,i) {
        const aa=a[i+3]/255,ba=b[i+3]/255;
        return Math.max(Math.abs(a[i+3]-b[i+3]),
            Math.abs(a[i]*aa-b[i]*ba),
            Math.abs(a[i+1]*aa-b[i+1]*ba),
            Math.abs(a[i+2]*aa-b[i+2]*ba));
    }
    function compare(q,f,variant,a,b) {
        const w=W*q.dpr,h=H*q.dpr;
        if(a.length!==w*h*4 || b.length!==a.length) throw Error('B39 invalid readback');
        const row={caseName:q.name,variant,interior:0,interiorBad:0,
            exterior:0,exteriorBad:0,edge:0,edgeBad:0,totalBad:0,
            max:0,mean:0,inkRef:0,inkNative:0,worst:[0,0,0],bad:[]};
        let sum=0;
        const badAll=[];
        for(let y=0;y<h;y++) for(let x=0;x<w;x++){
            const i=(y*w+x)*4;
            if(a[i+3]>16) row.inkRef++;
            if(b[i+3]>16) row.inkNative++;
            const v=delta(a,b,i), k=region(f.css,(x+.5)/q.dpr,
                (y+.5)/q.dpr,q.dpr,f.lw*f.scale);
            row[k]++; sum+=v;
            if(v>8){
                row[k+'Bad']++;row.totalBad++;
                if(badAll.length<4096) badAll.push({x,y,region:k,delta:Math.round(v),
                    ref:[a[i],a[i+1],a[i+2],a[i+3]],native:[b[i],b[i+1],b[i+2],b[i+3]]});
            }
            if(v>row.max){row.max=v;row.worst=[x,y,v];}
        }
        row.mean=sum/(w*h);
        /* the readbacks of the worst bad pixels, edge ones first (their alpha shows a coverage
         * or premultiplication difference) */
        badAll.sort((p,r)=>(p.region==='edge'?0:1)-(r.region==='edge'?0:1) || r.delta-p.delta);
        row.bad=badAll.slice(0,6);
        return row;
    }
    /* drawImage premultiplication calibration: flat patches of known colour and alpha through the
     * same readback (PixiJS canvas -> drawImage -> getImageData) against Canvas2D fills; the error
     * of the readback path alone, inside each patch */
    const PATCHES=[[242,71,20,1],[21,190,245,.62],[39,219,105,.47],[245,245,30,.8],[117,84,229,.72],[255,55,95,.25],[6,207,141,.1],[238,238,221,.55]];
    function calibrate(renderer,dpr) {
        const stage=new X.Container(), g=new X.Graphics();
        PATCHES.forEach((p,k)=>g.rect(8+(k%4)*64,8+Math.floor(k/4)*64,48,48).fill({color:(p[0]<<16)|(p[1]<<8)|p[2],alpha:p[3]}));
        stage.addChild(g);
        try {
            renderer.render({container:stage,clear:true});
            const b=surface(W*dpr,H*dpr);
            b.g.drawImage(renderer.canvas,0,0);
            const nat=b.g.getImageData(0,0,b.c.width,b.c.height).data;
            const r=surface(W*dpr,H*dpr);
            r.g.setTransform(dpr,0,0,dpr,0,0);
            PATCHES.forEach((p,k)=>{ r.g.globalAlpha=p[3]; r.g.fillStyle='rgb('+p[0]+','+p[1]+','+p[2]+')'; r.g.fillRect(8+(k%4)*64,8+Math.floor(k/4)*64,48,48); });
            const ref=r.g.getImageData(0,0,r.c.width,r.c.height).data;
            let max=0,sum=0,n=0,worst=null;
            PATCHES.forEach((p,k)=>{
                const x0=(8+(k%4)*64+2)*dpr,y0=(8+Math.floor(k/4)*64+2)*dpr,s=44*dpr;
                for(let y=y0;y<y0+s;y++) for(let x=x0;x<x0+s;x++){
                    const i=(y*W*dpr+x)*4, v=delta(ref,nat,i);
                    sum+=v;n++;
                    if(v>max){max=v;worst={ref:[ref[i],ref[i+1],ref[i+2],ref[i+3]],native:[nat[i],nat[i+1],nat[i+2],nat[i+3]],alpha:p[3]};}
                }
            });
            return {dpr,antialias:null,patches:PATCHES.length,max:Math.round(max*100)/100,mean:n?sum/n:0,worst};
        } finally { g.destroy(); stage.destroy({children:false}); }
    }
    const rows=[];
    const calib=[];
    const adapters=[];
    for(const aa of [true,false]) {
        const active=cases.filter(q=>q.aa===aa);
        for(const dpr of [1,2]) {
            const group=active.filter(q=>q.dpr===dpr);
            if(!group.length) continue;
            const renderer=await X.autoDetectRenderer({
                preference:'webgl',preferWebGLVersion:2,width:W,height:H,
                resolution:dpr,autoDensity:false,antialias:aa,
                backgroundAlpha:0,clearBeforeRender:true,
                preserveDrawingBuffer:true
            });
            try {
                const gl=renderer.gl;
                if(!gl || typeof gl.drawArraysInstanced!=='function')
                    throw Error('B39 expected actual WebGL2 renderer');
                const ext=gl.getExtension('WEBGL_debug_renderer_info');
                adapters.push(ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):'unavailable');
                /* the real drawing buffer: its MSAA samples are those of the default framebuffer */
                const buffer=function(){
                    const fb=gl.getParameter(gl.FRAMEBUFFER_BINDING);
                    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
                    const samples=gl.getParameter(gl.SAMPLES);
                    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
                    return {resolution:renderer.resolution,bufferW:gl.drawingBufferWidth,bufferH:gl.drawingBufferHeight,samples};
                };
                const cal=calibrate(renderer,dpr);
                cal.antialias=aa;
                calib.push(cal);
                for(const q of group) {
                    const f=fixture(q), refSkin=makeSkin(q.transparent);
                    const ref=reference(q,f,refSkin);
                    if(!ref.some(v=>v!==0)) throw Error('empty Canvas oracle');
                    /* the Canvas oracle drawn again (a new skin canvas too) must be the same, byte for byte */
                    const again=reference(q,f,makeSkin(q.transparent));
                    let refRepeatExact=again.length===ref.length;
                    for(let i=0;refRepeatExact && i<ref.length;i++) if(again[i]!==ref[i]) refRepeatExact=false;
                    for(const variant of ['group','per-op','deliberate-unclipped']){
                        const pixels=build(renderer,q,f,makeSkin(q.transparent),variant);
                        const row=Object.assign(compare(q,f,variant,ref,pixels),buffer(),{antialias:aa,dpr,refRepeatExact});
                        if(row.inkNative<100 || row.inkRef<100) throw Error('empty native/reference draw');
                        if(variant==='deliberate-unclipped' && row.exteriorBad<50)
                            throw Error('B39 negative control did not detect leaked skin');
                        rows.push(row);
                    }
                }
            } finally { renderer.destroy(true); }
        }
    }
    const adapter=adapters[adapters.length-1] || 'unavailable';
    const softwareOrUnknown=adapters.length===0 || adapters.some(a=>/swiftshader|llvmpipe|software|unavailable/i.test(a));
    return {version:X.VERSION,adapter,adapters,softwareOrUnknown,rows,calib};
})()
`;
                const report = await evaluate<GateReport>(payload);
                console.log('B39 vendor', report.version, 'adapters', JSON.stringify(report.adapters));
                /* the readback path alone (flat patches, drawImage of the PixiJS canvas): its error
                 * must stay under the 8 the fixtures allow, else a mismatch could be the readback's */
                let calibBad = !report.calib || report.calib.length < 3;
                for (const c of report.calib || []) {
                    console.log('B39 readback calibration dpr ' + c.dpr + ', antialias ' + c.antialias + ': ' + c.patches + ' patches, max ' + c.max + ', mean ' + c.mean.toFixed(3) +
                        (c.worst ? ', worst alpha ' + c.worst.alpha + ' Canvas2D ' + JSON.stringify(c.worst.ref) + ' PixiJS ' + JSON.stringify(c.worst.native) : ''));
                    if (!(c.max <= 8)) calibBad = true;
                }
                const expected = new Set([
                    'opaque-convex', 'alpha-convex', 'alpha-concave',
                    'fractional-world', 'dpr2', 'dpr2-opaque', 'no-msaa'
                ]);
                type VariantVerdict = {
                    seen: Set<string>;
                    mismatches: number;
                    edgePixels: number;
                    maxError: number;
                };
                const verdicts = new Map<string, VariantVerdict>(
                    ['group', 'per-op', 'deliberate-unclipped'].map(
                        name => [name, {
                            seen: new Set<string>(), mismatches: 0,
                            edgePixels: 0, maxError: 0
                        }] as const
                    )
                );
                let invalid = report.version !== '8.23.0' || errors.length > 0;
                for (const r of report.rows) {
                    const { bad: badPx, ...rest } = r;
                    console.log(JSON.stringify(rest));
                    /* the real drawing buffer of the case and an exact repeat of its Canvas reference */
                    const wantSamples = r.antialias ? r.samples > 0 : r.samples === 0;
                    if (r.resolution !== r.dpr || r.bufferW !== 272 * r.dpr || r.bufferH !== 248 * r.dpr || !wantSamples || !r.refRepeatExact) {
                        console.log('B39 ' + r.caseName + ' ' + r.variant + ': drawing buffer resolution ' + r.resolution + ', ' + r.bufferW + 'x' + r.bufferH + ', SAMPLES ' + r.samples +
                            ' (antialias ' + r.antialias + ', dpr ' + r.dpr + '), Canvas reference repeated exactly: ' + r.refRepeatExact);
                        invalid = true;
                    }
                    /* a mismatching row: the edge and alpha readbacks of its worst pixels */
                    if (r.variant !== 'deliberate-unclipped' && r.totalBad > 0) {
                        for (const p of badPx || []) console.log('     B39 ' + r.caseName + ' ' + r.variant + ' ' + p.region + ' (' + p.x + ',' + p.y + ') delta ' + p.delta +
                            ': Canvas2D rgba ' + p.ref.join(',') + ' (alpha ' + p.ref[3] + '), PixiJS rgba ' + p.native.join(',') + ' (alpha ' + p.native[3] + ')');
                    }
                    const v = verdicts.get(r.variant);
                    if (!v || !expected.has(r.caseName) || v.seen.has(r.caseName)) {
                        invalid = true;
                        continue;
                    }
                    v.seen.add(r.caseName);
                    const counts = [
                        r.interior, r.interiorBad, r.exterior, r.exteriorBad,
                        r.edge, r.edgeBad, r.totalBad, r.inkRef, r.inkNative
                    ];
                    if (counts.some(n => !Number.isSafeInteger(n) || n < 0) ||
                        r.interiorBad > r.interior || r.exteriorBad > r.exterior ||
                        r.edgeBad > r.edge ||
                        r.totalBad !== r.interiorBad + r.exteriorBad + r.edgeBad ||
                        r.inkRef < 100 || r.inkNative < 100 ||
                        !Number.isFinite(r.max) || r.max < 0 || r.max > 255 ||
                        !Number.isFinite(r.mean) || r.mean < 0 || r.mean > 255) {
                        invalid = true;
                        continue;
                    }
                    v.edgePixels += r.edgeBad;
                    v.maxError = Math.max(v.maxError, r.max);
                    if (r.variant === 'deliberate-unclipped') {
                        if (r.exteriorBad < 50) invalid = true;
                    } else if (r.exteriorBad > 0 || r.interiorBad > 0 ||
                        r.edgeBad > 0 || r.max > 8) {
                        v.mismatches++;
                    }
                }
                for (const v of verdicts.values()) {
                    if (v.seen.size !== expected.size) invalid = true;
                }
                if (report.rows.length !== expected.size * verdicts.size) invalid = true;
                const perOp = verdicts.get('per-op')!;
                const group = verdicts.get('group')!;
                console.log('B39 group:', group.mismatches, 'mismatched fixtures,',
                    group.edgePixels, 'edge pixels >8, max', group.maxError);
                console.log('B39 per-op:', perOp.mismatches, 'mismatched fixtures,',
                    perOp.edgePixels, 'edge pixels >8, max', perOp.maxError);
                if (errors.length) console.log('page errors:\n  ' + errors.join('\n  '));
                if (calibBad) {
                    console.log('B39 INVALID: the readback calibration itself is off by more than 8');
                    invalid = true;
                }
                if (invalid) {
                    console.log('B39 INVALID: incomplete fixture, invalid oracle, drawing buffer or page errors');
                    return done(1);
                }
                if (perOp.mismatches) {
                    console.log('B39 MISMATCH: individually clipped candidate remains raster');
                    return done(1);
                }
                if (report.softwareOrUnknown) {
                    console.log('B39 SOFTWARE/UNKNOWN: preliminary pixels only, hardware not verified');
                    return done(1);
                }
                console.log('B39 provisional unshadowed vendor test passed; not production parity');
                return done(0);
            }
            let pf2 = 0;
            /* B4 (--standalone-labels): the labels drawn from textures of their own, forced, from cold
             * entries (a new renderer each run): direct (no atlas, _textCanvas uploaded) and staged
             * (the atlas has no slot, a copy from the staging canvas). Each frame is compared with
             * the atlas frame of the same config and size, and its ink centres with Canvas2D's. */
            const standaloneLabels = async (): Promise<number> => {
                const c2dp = cellLabels(_lmReadSource('ogario/ogario.v4.js'));
                if (!c2dp) { console.log('FAIL B4 standalone labels: irenderfromagario or a cell label method could not be cut out of the source'); return 1; }
                await evaluate('window.__glbC2d = ' + JSON.stringify(c2dp) + '; true');
                let nf = 0;
                const cfgs: Array<{ scale: number; dpr: number; sizes: number[]; map?: Record<string, unknown>; settings?: Record<string, unknown>; virus?: boolean }> = [
                    { scale: 1, dpr: 1, sizes: [45, 120, 300] }, { scale: 0.7, dpr: 1.5, sizes: [45, 140, 400] },
                    { scale: 1, dpr: 2, sizes: [60, 250], settings: { namesScale: 1.5, massScale: 4, strokeScale: 2 } }, { scale: 1, dpr: 1, sizes: [100, 150], virus: true },
                    { scale: 1, dpr: 1, sizes: [60, 250], map: { noNames: true } },
                    { scale: 1, dpr: 1, sizes: [60, 250], map: { namesStroke: false, massStroke: false }, settings: { textAlpha: 0.5 } }];
                for (const lc of cfgs) {
                    const base = 'B4 standalone labels ' + JSON.stringify(Object.assign({}, lc, { sizes: undefined }));
                    /* labels a cell has: the mass always (showMass), the nick unless a virus or noNames */
                    const want = (lc.virus || (lc.map && lc.map['noNames'])) ? 1 : 2;
                    let atlas: LabelAlignRes | null = null;
                    for (const own of [null, 'direct', 'staged'] as const) {
                        const nm = base + ' ' + (own || 'atlas (the oracle)');
                        /* (the atlas oracle row runs as a dependency of the others, not counted) */
                        if (own && !selectCase(nm)) continue;
                        const la = await evaluate<LabelAlignRes>('__glb.labelAlign(__glbNew, __glbDefaults, ' + JSON.stringify(Object.assign({ pixi: true, ownLabels: own }, lc)) + ', __glbC2d)');
                        if (la.why) { console.log('FAIL ' + nm + ': ' + la.why); nf++; continue; }
                        if (!own) atlas = la;
                        let ok = la.glError === 0 && la.rows.length === lc.sizes.length;
                        const bad: string[] = [];
                        const centre = (x: number | null, y: number | null | undefined): boolean => x != null && y != null && Math.abs(x - y) <= 0.05;
                        la.rows.forEach((r, k) => {
                            const a = atlas && atlas.rows[k];
                            console.log('     ' + nm + ' size ' + r.size + ': own-texture labels ' + r.ownN + ' (filled from _textCanvas ' + r.ownWay.direct + ', from the stage ' + r.ownWay.staged + '), scene ' + r.sceneOk + ', present ' + r.presentOk +
                                ', nick ' + r.nickGl + ' (Canvas2D ' + r.nick2d + '), mass ' + r.massGl + ' (Canvas2D ' + r.mass2d + ')' +
                                (r.diff ? ', against the atlas frame: max ' + r.diff.max + ', ' + r.diff.count + ' bytes differ, ' + r.diff.over1 + ' by more than 1' : ''));
                            if (!r.sceneOk || !r.presentOk) bad.push(r.size + ': scene/present');
                            if (r.massGl == null || (want === 2 && r.nickGl == null)) bad.push(r.size + ': a label missing');
                            if (!own) { if (r.ownN !== 0) bad.push(r.size + ': the atlas frame drew own textures'); return; }
                            if (r.ownN < want) bad.push(r.size + ': ' + r.ownN + ' own-texture labels, ' + want + ' wanted');
                            /* cold entries: frame 0 fills >= want; subsequent sizes reuse shared mass glyphs (#141) so only newly scaled nicks must fill */
                            const minFilled = k === 0 ? want : (!lc.virus && !(lc.map && lc.map['noNames']) ? 1 : 0);
                            if (r.ownWay[own] < minFilled || r.ownWay[own === 'direct' ? 'staged' : 'direct'] !== 0) bad.push(r.size + ': filled ' + JSON.stringify(r.ownWay) + ', ' + own + ' wanted');
                            if (!r.diff || r.diff.max > 2) bad.push(r.size + ': differs from the atlas frame');
                            if (!a || !centre(r.massGl, a.massGl) || (want === 2 && !centre(r.nickGl, a.nickGl))) bad.push(r.size + ': ink centres moved from the atlas frame');
                        });
                        if (bad.length) { ok = false; console.log('     ' + nm + ': ' + bad.join('; ')); }
                        if (!ok) nf++;
                        console.log((ok ? 'ok   ' : 'FAIL ') + nm + (own ? ': every label from a texture of its own, the frame within 2 of the atlas one, the same ink centres' : ': drawn from the atlas, no own textures'));
                    }
                }
                return nf;
            };
            /* C93 (--video-reconcile): lib/mbplayers.js's multibox scene (six players, Full Map tiles,
             * the real hide step of the engine core): slot 2 a provisional unit (no feed, not placed;
             * its own cells owned as spect.js marks them) whose main copy is at the mirrored place,
             * so the hide step hides its own cell and draws the main copy for it (_lmOwnProxy). The
             * cells as that frame leaves them go to the page (videoReconcile). */
            const reconcileScene = (): { why?: string; [k: string]: unknown } => {
                const s = MB.scene({ players: 6, fullMap: true }), LMs = s.LM as typeof s.LM & Record<string, unknown>;
                LMs['mapMinX'] = LMs['mapMinY'] = -7071; LMs['mapMaxX'] = LMs['mapMaxY'] = 7071;
                const p2 = s.player(2)!, u = p2.unit!;
                u['_lmFeedOk'] = () => false; u['transformReady'] = () => false; u['_lmOwnCellVote'] = () => { };
                const pos: Array<[number, number]> = [[-1400, -500], [-1200, 350], [0, -500], [600, -500], [1400, -500], [200, 500]];
                for (let slot = 1; slot <= 6; slot++) s.own(slot, { x: pos[slot - 1]![0], y: pos[slot - 1]![1], size: 170, seenBy: slot === 2 ? [0] : [] });
                /* spect.js: a unit owns the ids it was told are its own */
                for (const p of s.players) {
                    const un = p && p.unit;
                    if (!un) continue;
                    un['_lmOwnsId'] = (id: number) => un.playerCellIDs.indexOf(id) >= 0;
                    for (const c of un.getOwnPlayerCells()) (c as unknown as Record<string, unknown>)['_lmOwner'] = un;
                }
                const ent = s.ents.find((e) => e.owner === p2.src)!, main = ent.copies.get(0)!, own = ent.copies.get(p2.src)!;
                main.x = main.targetX = -own.x;
                s.step(3);
                const list = s.LM.cells.filter((c) => c && !c.removed && !c.isFood);
                const iOwn = list.indexOf(own), iMain = list.indexOf(main);
                const mainR = main as unknown as Record<string, unknown>;
                if (iOwn < 0 || iMain < 0 || mainR['_lmOwnProxy'] !== own || !own.invisible || main.invisible) return { why: 'the hide step made no own proxy (own hidden ' + own.invisible + ', copy hidden ' + main.invisible + ', proxy ' + (mainR['_lmOwnProxy'] === own) + ')' };
                const units = s.players.filter((p) => p && p.unit).map((p) => ({ number: p!.unit!.number, slotId: p!.slot, gen: p!.unit!.connectionGeneration, ids: p!.unit!.playerCellIDs.slice() }));
                const cells = list.map((c) => {
                    const r = c as unknown as Record<string, unknown>, o = r['_lmOwner'] as { number: number } | undefined, px = r['_lmOwnProxy'] as object | undefined;
                    return { id: c.id, x: c.x, y: c.y, size: c.size, color: c.color, nick: c.targetNick, spectator: c.spectator || 0, isPlayerCell: c.isPlayerCell, isPlayerCellMulti: c.isPlayerCellMulti,
                        invisible: !!c.invisible, gen: c._lmGen, owner: o ? o.number : 0, proxyOf: px ? list.indexOf(px as typeof c) : -1 };
                });
                const nicks = ['Prof1', 'Prof2', 'Prof3', 'Prof4', 'Prof5', 'Prof6', main.targetNick];
                return { cells, units, nicks, proxy: iMain, owner: iOwn, slot: 2 };
            };
            /* the opt-in cases (each flag runs only its own; several flags run each of them) */
            const optFlags = ['--video-modes', '--video-reconcile', '--video-el', '--video-combined', '--standalone-labels', '--freshness-controlled', '--font-face', '--overlay-top'];
            const optOn = optFlags.filter(f => args.includes(f));
            if (optOn.length) {
                await evaluate('window.__glbV = ' + VIDEO_PAGE + '; true');
                const pageCase = async (label: string, expr: string): Promise<number> => {
                    let r: PageChecks;
                    try { r = await evaluate<PageChecks>(expr); } catch (e: unknown) { r = { why: e instanceof Error ? e.message.split('\n')[0] : String(e) }; }
                    if (r.why || !r.checks || !r.checks.length) { console.log('FAIL ' + label + ': ' + (r.why || 'no checks ran')); return 1; }
                    let nf = 0;
                    for (const c of r.checks) {
                        if (!selectCase(label + ' ' + c.name)) continue;
                        if (c.info) console.log('     ' + label + ' ' + c.name + ': ' + c.info);
                        console.log((c.ok ? 'ok   ' : 'FAIL ') + label + ' ' + c.name);
                        if (!c.ok) nf++;
                    }
                    return nf;
                };
                for (const flag of optOn) {
                    if (flag === '--video-modes') {
                        for (const jelly of [false, true]) pf2 += await pageCase('C91 video modes (' + (jelly ? 'jelly' : 'circles') + '):', '__glbV.videoModes(__glbNew, __glbDefaults, ' + JSON.stringify({ jelly: jelly }) + ')');
                    } else if (flag === '--video-el') {
                        for (const jelly of [false, true]) pf2 += await pageCase('C94 video under Expanding Land (' + (jelly ? 'jelly' : 'circles') + '):', '__glbV.videoEl(__glbNew, __glbDefaults, ' + JSON.stringify({ jelly: jelly }) + ')');
                    } else if (flag === '--video-combined') {
                        /* (Cell's label methods of the working copy: the Canvas2D labels it measures against) */
                        const c2dv = cellLabels(_lmReadSource('ogario/ogario.v4.js'));
                        if (!c2dv) { console.log('FAIL C100: a cell label method could not be cut out of the source'); pf2++; continue; }
                        await evaluate('window.__glbC2d = ' + JSON.stringify(c2dv) + '; true');
                        pf2 += await pageCase('C100 combined video scene:', '__glbV.videoCombined(__glbNew, __glbDefaults, {})');
                    } else if (flag === '--video-reconcile') {
                        const sc = reconcileScene();
                        if (sc.why) { console.log('FAIL C93 reconciled multibox scene: ' + sc.why); pf2++; continue; }
                        pf2 += await pageCase('C93 reconciled multibox scene:', '__glbV.videoReconcile(__glbNew, __glbDefaults, ' + JSON.stringify(sc) + ')');
                    } else if (flag === '--freshness-controlled') {
                        /* the real video skin registry (video-skins.js), its frame clock included */
                        const regSrc = grabFn(_lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n'), 'lmVideoSkinRegistry');
                        if (!regSrc) { console.log('FAIL --freshness-controlled: lmVideoSkinRegistry could not be cut out of the engine core'); pf2++; continue; }
                        pf2 += await pageCase('freshness of a file video with requestVideoFrameCallback held:', '__glbV.freshnessControlled(__glbNew, __glbDefaults, ' + JSON.stringify(regSrc) + ')');
                    } else if (flag === '--font-face') {
                        /* the font revision watcher of runtime-globals.js (its IIFE, run with the page
                         * stand-in's window) and a local face (OpenSans, from the repository) */
                        const core = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
                        const wi = core.indexOf("(function () {\n    var fs = typeof document !== 'undefined' && document ? document.fonts : null;");
                        if (wi < 0) { console.log('FAIL --font-face: the font revision watcher could not be cut out of the engine core'); pf2++; continue; }
                        const watcher = (grabFn(core, 'lmFontFamilyName') || '') + '\n' + block(core, wi) + ')();';
                        const ttf = fs.readFileSync(path.join(root, 'LMexpress', 'assets', 'fonts', 'OpenSans-Regular-webfont.ttf')).toString('base64');
                        pf2 += await pageCase('PX-69..71 font faces and the label rasters:', '__glbV.fontFace(__glbNew, __glbDefaults, ' + JSON.stringify({ watcher: watcher, ttf: ttf }) + ')');
                    } else if (flag === '--overlay-top') {
                        pf2 += await pageCase('POSTR-RETIRE-B2 the overlay in the PixiJS top layer:', '__glbV.overlayTop(__glbNew, __glbDefaults)');
                    } else if (flag === '--standalone-labels') pf2 += await standaloneLabels();
                }
                pf2 += await presentFaultLeft();
                if (noSelectedCases()) pf2++;
                console.log('glbatch selected cases/groups: ' + selectedCases);
                if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); pf2++; }
                console.log(pf2 ? pf2 + ' check(s) failed (--pixi ' + optOn.join(' ') + ')' : 'glbatch ok (--pixi ' + optOn.join(' ') + ')');
                return done(pf2 ? 1 : 0);
            }
            if (LABELS) {
                if (selectCase('labels where Canvas2D has them')) pf2 += await pixiLabels();
                pf2 += await presentFaultLeft();
                if (noSelectedCases()) pf2++;
                console.log('glbatch selected cases/groups: ' + selectedCases);
                if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); pf2++; }
                console.log(pf2 ? pf2 + ' check(s) failed (--pixi --labels)' : 'glbatch ok (--pixi --labels)');
                return done(pf2 ? 1 : 0);
            }
            if (DLVIRUS) {
                pf2 += await pixiDl();
                pf2 += await presentFaultLeft();
                if (noSelectedCases()) pf2++;
                console.log('glbatch selected cases/groups: ' + selectedCases);
                if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); pf2++; }
                console.log(pf2 ? pf2 + ' check(s) failed (--dlvirus --pixi)' : 'glbatch ok (--dlvirus --pixi)');
                return done(pf2 ? 1 : 0);
            }
            const pcases: Array<{
                name: string; jelly: boolean; scale?: number; camX?: number; camY?: number; labels?: boolean; skins?: boolean;
                magenta?: boolean; ejected?: boolean; keepMassGlyph?: boolean; map?: Record<string, unknown>; settings?: Record<string, unknown>;
            }> = [
                { name: 'jelly off, labels off', jelly: false, map: { noNames: true, showMass: false } },
                { name: 'jelly off, labels off, zoomed in', jelly: false, scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false } },
                { name: 'jelly off, labels off, cell contours', jelly: false, map: { noNames: true, showMass: false, cellContours: true } },
                { name: 'jelly off, labels off, no virus glow / spikes', jelly: false, map: { noNames: true, showMass: false, virusGlow: false, virusSpikes: false } },
                { name: 'jelly off, labels off, transparent viruses', jelly: false, map: { noNames: true, showMass: false, transparentViruses: true }, settings: { virusAlpha: 0.4 } },
                { name: 'jelly off, labels on', jelly: false, labels: true },
                { name: 'jelly off, labels on, zoomed in (large labels), short mass, no strokes', jelly: false, labels: true, scale: 1.1, camX: 300, camY: -200, map: { shortMass: true, namesStroke: false, massStroke: false } },
                { name: 'jelly off, labels on, text alpha 0.7', jelly: false, labels: true, settings: { textAlpha: 0.7 } },
                { name: 'jelly off, mass glyph atlas, text alpha 0.7', jelly: false, labels: true, keepMassGlyph: true, settings: { textAlpha: 0.7 } },
                { name: 'jelly off, skins, labels off', jelly: false, skins: true, map: { noNames: true, showMass: false } },
                { name: 'jelly off, skins and labels', jelly: false, skins: true, labels: true },
                { name: 'jelly off, skins, transparent cells / skins', jelly: false, skins: true, map: { noNames: true, showMass: false, transparentSkins: true }, settings: { skinsAlpha: 0.5 } },
                { name: 'jelly off, skins, zoomed in', jelly: false, skins: true, scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false } },
                { name: 'jelly on, labels off', jelly: true, map: { noNames: true, showMass: false } },
                { name: 'jelly on, labels on', jelly: true, labels: true },
                { name: 'jelly on, skins and labels', jelly: true, skins: true, labels: true },
                { name: 'jelly on, cell contours', jelly: true, map: { noNames: true, showMass: false, cellContours: true } },
                { name: 'jelly on, transparent cells / skins / viruses', jelly: true, skins: true, map: { noNames: true, showMass: false, transparentCells: true, transparentSkins: true, transparentViruses: true }, settings: { cellsAlpha: 0.6, skinsAlpha: 0.5, virusAlpha: 0.4 } },
                { name: 'jelly on, zoomed in', jelly: true, skins: true, labels: true, scale: 1.1, camX: 300, camY: -200 },
                /* V1-10: ejected mass among the cells (a nick and skin of its own are not drawn on it) */
                { name: 'V1-10 ejected mass among the cells, skins and labels on', jelly: false, skins: true, labels: true, ejected: true },
                { name: 'V1-10 ejected mass among the cells, jelly on, skins and labels on, zoomed in', jelly: true, skins: true, labels: true, ejected: true, scale: 1.1, camX: 300, camY: -200 }
            ];
            for (const c of pcases) {
                if (!selectCase(c.name)) continue;
                const dumpDir = opt('--dump', null);
                const cfg = Object.assign({ scale: 0.35, dump: !!dumpDir }, c);
                const sc = await buildScene(J, 500, 777);
                /* V1-10: every fourth small player cell is ejected mass (its nick kept: no name or skin may show) */
                let nEj = 0;
                if (c.ejected) {
                    let k = 0;
                    for (const o of sc) if (!o.isVirus && !o.own && o.size < 90 && (k++ & 3) === 0) { o.ejected = true; nEj++; }
                }
                const r = await evaluate<PixiCompareRes>('__glb.pixiCompare(__glbOld, __glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc) + ')');
                if (r.pngGl && dumpDir) {
                    for (const k of ['pngGl', 'pngPixi'] as const) {
                        fs.writeFileSync(path.join(dumpDir, 'pixi' + pcases.indexOf(c) + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(r[k]!.split(',')[1], 'base64'));
                        delete r[k];
                    }
                }
                if (r.why) { console.log('FAIL ' + c.name + ': ' + r.why); pf2++; continue; }
                const pct = (100 * r.differing / (1920 * 1080 * 4)).toFixed(3);
                console.log('     ' + c.name + ': ' + r.bodies + ' GPU bodies' + (c.ejected ? ' (' + nEj + ' ejected)' : '') + ', max diff ' + r.max + ', mean ' + r.mean.toFixed(5) + ', channels differing ' + r.differing + ' (' + pct + '%), >8: ' + r.over8 + ', lit pixels ' + r.litPixels);
                const okDraw = r.okGl && r.okPixi && witnessed(r, c.name) && r.glError === 0 && r.pixiGlError === 0 && (r.bodies || 0) > 0;
                const okPx = r.max <= 8 || r.over8 < 1920 * 1080 * 4 * 0.0005;
                console.log((okDraw ? 'ok   ' : 'FAIL ') + c.name + ': the reference WebGL (' + refName + ') and PixiJS both draw the bodies, no GL error');
                console.log((okPx ? 'ok   ' : 'FAIL ') + c.name + ': PixiJS picture = reference WebGL picture (max channel diff <= 8, < 0.05% channels over 8)');
                if (!okDraw || !okPx) pf2++;
                if (c.magenta) {
                    const okMag = (r.magPixi || 0) > 100 && Math.abs((r.magPixi || 0) - (r.magGl || 0)) <= Math.max(8, (r.magGl || 0) * 0.02);
                    console.log((okMag ? 'ok   ' : 'FAIL ') + c.name + ': the P2 rings in the theme colour on PixiJS as on the reference WebGL (magenta pixels ' + r.magPixi + ' / ' + r.magGl + ')');
                    if (!okMag) pf2++;
                }
            }
            /* P9: Full Map rounds on PixiJS (the GPU objects and pools do not grow from round to round) */
            for (const fmc of [
                { fmName: 'Full Map rounds on PixiJS: 1500 new cells, 600 nicks, 300 skins, 10000 food on, 30 cells off (every other round ordered)', cfg: { scale: 0.13, rounds: 6, labels: true } },
                /* V1-20: the same rounds with six special effects (Gladiator hue among them) on 60 cells and the live suffix route on */
                { fmName: 'V1-20 Full Map rounds on PixiJS with special effects on 60 cells (six kinds) and the live suffix route on', cfg: { scale: 0.13, rounds: 6, labels: true, specials: true, probe: true } }
            ]) {
                const fmName = fmc.fmName;
                if (!selectCase(fmName, 'Full Map rounds')) continue;
                const r = await evaluate<PixiFullMapRes>('__glb.pixiFullMap(__glbNew, __glbDefaults, ' + JSON.stringify(fmc.cfg) + ')');
                if (r.why) { console.log('FAIL ' + fmName + ': ' + r.why); pf2++; }
                else {
                    const show = (c: PixiFullMapCount): string => 'GL textures ' + c.tex + ', buffers ' + c.buf + ', vertex arrays ' + c.vao + ', framebuffers ' + c.fb + ', renderbuffers ' + c.rb + ', PixiJS textures ' + c.managed +
                        ', meshes ' + c.meshes + ', canvases ' + c.slots + ', atlas banks ' + c.banks + ' (' + c.pages + ' pages), nicks ' + c.nicks + ', mass ' + c.mass + ', skin arrays ' + c.skinArrays + ', skin keys ' + c.skinKeys;
                    r.on.forEach((c, i) => console.log('     round ' + (i + 1) + ' on:  ' + show(c) + (i % 2 ? ', ordered runs ' + c.runs : '') + '\n     round ' + (i + 1) + ' off: ' + show(r.off[i])));
                    const GPU = ['tex', 'buf', 'vao', 'fb', 'rb', 'managed', 'meshes', 'slots', 'banks', 'pages', 'skinArrays'] as const;
                    /* rounds 1 and 2 (plain, ordered) set the pools; from round 3 on nothing grows */
                    const okDraw = r.drawn === r.frames && witnessed(r, fmName) && r.glError === 0 && r.ordFrames > 0;
                    const okOff = r.off.slice(2).every((c) => GPU.every((k) => c[k] <= r.off[1][k]));
                    const okOn = r.on.slice(2).every((c) => GPU.every((k) => c[k] <= Math.max(r.on[0][k], r.on[1][k])));
                    const okSk = r.on.concat(r.off).every((c) => c.skinArrays <= 2 && c.skinOk && c.skinKeys <= 256) && r.off.every((c) => c.nicks <= 500);
                    console.log((okDraw ? 'ok   ' : 'FAIL ') + fmName + ': every frame drawn by PixiJS (' + r.drawn + ' / ' + r.frames + ', ' + r.ordFrames + ' ordered), no GL error');
                    console.log((okOff && okOn ? 'ok   ' : 'FAIL ') + fmName + ': from round 3 on no more GL objects, PixiJS textures, meshes, canvases or atlas pages than in rounds 1 and 2');
                    console.log((okSk ? 'ok   ' : 'FAIL ') + fmName + ': at most the two skin arrays (256 layers), every skin key on a layer that holds it, the nick cache back to 500 when off');
                    /* the runs of the ordered mode draw from one instance buffer per kind (_lmPxArena): the
                     * ordered round has its runs but at most 4 GL buffers and vertex arrays more than the plain one */
                    const okRuns = r.on[1].runs >= 20 && r.on[1].buf <= r.on[0].buf + 4 && r.on[1].vao <= r.on[0].vao + 4;
                    console.log((okRuns ? 'ok   ' : 'FAIL ') + fmName + ': ' + r.on[1].runs + ' ordered runs drawn from ' + r.on[1].buf + ' GL buffers and ' + r.on[1].vao +
                        ' vertex arrays (the plain round: ' + r.on[0].buf + ' and ' + r.on[0].vao + '; at most 4 more, not one per run)');
                    if (!okDraw || !okOff || !okOn || !okSk || !okRuns) pf2++;
                    if (fmc.cfg.specials) {
                        const okFx = (r.specialN || 0) > 0 && !r.linkFail;
                        console.log((okFx ? 'ok   ' : 'FAIL ') + fmName + ': ' + r.specialN + ' special effects painted into their slots' + (r.linkFail ? ', linkFail ' + r.linkFail : ', no link failure'));
                        if (!okFx) pf2++;
                    }
                }
            }
            /* P7: the ordered mode */
            const ocases: Array<{
                name: string; kind: string; normal?: boolean; jelly?: boolean; labels?: boolean; scale?: number; camX?: number; camY?: number; maxDiff?: number;
                replayFx?: string; chat?: boolean; map?: Record<string, unknown>; settings?: Record<string, unknown>;
            }> = [
                /* (with labels or rings the normal frame differs where a later body's soft edge meets an earlier
                 * label or ring: its depth hides them there, the ordered frame blends over them as Canvas2D) */
                { name: 'ordered = depth (opaque, no labels, no rings)', kind: 'depth', map: { transparentViruses: false, noNames: true, showMass: false, mbRingsP1: false, mbRingsP2: false } },
                { name: 'ordered runs = one run per cell (opaque, labels, rings)', kind: 'strict', labels: true, map: { transparentViruses: false } },
                { name: 'ordered runs = one run per cell (opaque, zoomed in)', kind: 'strict', labels: true, scale: 1.1, camX: 300, camY: -200 },
                { name: 'ordered runs = one run per cell (transparent cells, labels)', kind: 'strict', labels: true, map: { transparentCells: true }, settings: { cellsAlpha: 0.6 } },
                { name: 'ordered runs = one run per cell (transparent, zoomed in)', kind: 'strict', labels: true, scale: 1.1, camX: 300, camY: -200, map: { transparentCells: true, transparentViruses: true }, settings: { cellsAlpha: 0.5, virusAlpha: 0.4 } },
                { name: 'ordered runs = one run per cell (cell shadows, labels)', kind: 'strict', labels: true, map: { showCellShadows: true }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered: the canvas of a cell Cell.draw draws over the cells, in its place (later cells cover it)', kind: 'slot', labels: true, map: { transparentViruses: false } },
                { name: 'ordered: the replay grayscale filter over the cells = the cells in grey', kind: 'replay', labels: true },
                { name: 'ordered cell shadows = Canvas2D shadows', kind: 'shadow', map: { noNames: true, showMass: false, showCellShadows: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                /* jelly (the runs are ranges of the jelly index lists) */
                { name: 'ordered runs = one run per cell (jelly, transparent cells, labels)', kind: 'strict', jelly: true, labels: true, map: { transparentCells: true }, settings: { cellsAlpha: 0.6 } },
                { name: 'ordered runs = one run per cell (jelly, cell shadows, labels, zoomed in)', kind: 'strict', jelly: true, labels: true, scale: 1.1, camX: 300, camY: -200, map: { showCellShadows: true }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered: the replay grayscale filter over the cells = the cells in grey (jelly)', kind: 'replay', jelly: true, labels: true },
                /* V1-13: the replay's sepia and hue rotation against Canvas2D's own filter of the plain picture */
                { name: 'V1-13 ordered: the replay sepia filter = Canvas2D sepia(100%) of the cells', kind: 'replay', replayFx: 'sepia', labels: true },
                { name: 'V1-13 ordered: the replay hue rotation = Canvas2D hue-rotate(90deg) of the cells', kind: 'replay', replayFx: 'hue', labels: true },
                { name: 'V1-13 ordered: the replay sepia filter = Canvas2D sepia(100%) of the cells (jelly)', kind: 'replay', replayFx: 'sepia', jelly: true, labels: true },
                { name: 'V1-13 ordered: the replay hue rotation = Canvas2D hue-rotate(90deg) of the cells (jelly)', kind: 'replay', replayFx: 'hue', jelly: true, labels: true },
                /* V1-18: a chat line on its first frame (not measured yet) bounds its slot, no slot of the whole canvas (C4) */
                { name: 'V1-18 ordered: the slot of a cell with a new chat line, on its first frame, is not the whole canvas', kind: 'slot', chat: true, labels: true, map: { transparentViruses: false } },
                { name: 'ordered cell shadows = Canvas2D shadows (jelly)', kind: 'shadow', jelly: true, map: { noNames: true, showMass: false, showCellShadows: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                /* cell contours: the shadows of the stroked rings, also inside them */
                { name: 'ordered cell shadows = Canvas2D shadows (cell contours)', kind: 'shadow', map: { noNames: true, showMass: false, showCellShadows: true, cellContours: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                /* a hard shadow of a fill: Chrome's GPU canvas rasters it with a one pixel ramp across the edge
                 * or, by where the fill lies on the canvas (Skia's choice, not reproduced), with the pixel
                 * square's coverage: up to 0.15 of the shadow alpha apart at a diagonal edge pixel. The soft
                 * disc takes their mean (half that from either), which the scene's 2 to 4 coincident copies
                 * (split pieces) add up where Chrome took the second: max 40 there; the 0.5 % limit as all */
                { name: 'ordered cell shadows = Canvas2D shadows (zoomed in, hard shadow)', kind: 'shadow', maxDiff: 40, scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false, showCellShadows: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 0, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered cell shadows = Canvas2D shadows (cell contours, zoomed in, hard shadow)', kind: 'shadow', scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false, showCellShadows: true, cellContours: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 0, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered cell shadows = Canvas2D shadows (jelly, cell contours)', kind: 'shadow', jelly: true, map: { noNames: true, showMass: false, showCellShadows: true, cellContours: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered runs = one run per cell (cell shadows, cell contours, labels)', kind: 'strict', labels: true, map: { showCellShadows: true, cellContours: true }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                /* V1-3: the virus glow keeps the cell shadow's offsets (_glShadowVir refused the whole frame, C1);
                 * V1-4: the virus shadow follows the virus outline, not a disc (C1); against Canvas2D */
                { name: 'V1-3 ordered virus glow with the cell shadow offsets = Canvas2D (spikes)', kind: 'virus', maxDiff: 40, map: { noNames: true, showMass: false, showCellShadows: true, virusGlow: true, virusSpikes: true, transparentViruses: false, mbRingsP1: false, mbRingsP2: false },
                    settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8, virusGlowSize: 14, virusGlowColor: 'rgba(30,220,90,0.8)' } },
                { name: 'V1-3 ordered virus glow with the cell shadow offsets = Canvas2D (no spikes, zoomed in)', kind: 'virus', maxDiff: 40, scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false, showCellShadows: true, virusGlow: true, virusSpikes: false, transparentViruses: false, mbRingsP1: false, mbRingsP2: false },
                    settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8, virusGlowSize: 14, virusGlowColor: 'rgba(30,220,90,0.8)' } },
                { name: 'V1-4 ordered virus shadow along the spiked outline = Canvas2D', kind: 'virus', maxDiff: 40, map: { noNames: true, showMass: false, showCellShadows: true, virusGlow: false, virusSpikes: true, transparentViruses: false, mbRingsP1: false, mbRingsP2: false },
                    settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                /* #233: the same shadows drawn by a normal frame's depth tested pass (_lmPixiShadowPass), against Canvas2D */
                { name: '#233 normal frame cell shadows = Canvas2D shadows', kind: 'shadow', normal: true, map: { noNames: true, showMass: false, showCellShadows: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: '#233 normal frame cell shadows = Canvas2D shadows (jelly)', kind: 'shadow', normal: true, jelly: true, map: { noNames: true, showMass: false, showCellShadows: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: '#233 normal frame cell shadows = Canvas2D shadows (cell contours)', kind: 'shadow', normal: true, map: { noNames: true, showMass: false, showCellShadows: true, cellContours: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: '#233 normal frame virus glow with the cell shadow offsets = Canvas2D (spikes)', kind: 'virus', normal: true, maxDiff: 40, map: { noNames: true, showMass: false, showCellShadows: true, virusGlow: true, virusSpikes: true, transparentViruses: false, mbRingsP1: false, mbRingsP2: false },
                    settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8, virusGlowSize: 14, virusGlowColor: 'rgba(30,220,90,0.8)' } },
                { name: '#233 normal frame virus shadow along the spiked outline = Canvas2D', kind: 'virus', normal: true, maxDiff: 40, map: { noNames: true, showMass: false, showCellShadows: true, virusGlow: false, virusSpikes: true, transparentViruses: false, mbRingsP1: false, mbRingsP2: false },
                    settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'V1-4 ordered virus shadow along the outline = Canvas2D (hard shadow, zoomed in)', kind: 'virus', maxDiff: 40, scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false, showCellShadows: true, virusGlow: false, virusSpikes: true, transparentViruses: false, mbRingsP1: false, mbRingsP2: false },
                    settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 0, cellShadowOffsetX: 12, cellShadowOffsetY: 10 } }
            ];
            /* (V1-18: Cell's label methods for the slot cell; V1-3 V1-4: the virus outline methods) */
            await evaluate('window.__glbC2d = ' + JSON.stringify(cellLabels(_lmReadSource('ogario/ogario.v4.js'))) + '; true');
            await evaluate('window.__glbVirusFns = ' + JSON.stringify(cellMethods(_lmReadSource('ogario/ogario.v4.js'), ['lmStaticVirusBodyPath', 'lmVirusSpikePath'], '')) + '; true');
            for (const c of ocases) {
                if (!selectCase(c.name)) continue;
                const dumpDir = opt('--dump', null);
                const cfg = Object.assign({ scale: 0.35, dump: !!dumpDir }, c);
                const sc = await buildScene(J, 500, 777);
                const r = await evaluate<PixiOrdRes>('__glb.pixiOrdCompare(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc) + ')');
                if (r.pngGl && dumpDir) {
                    for (const k of ['pngGl', 'pngPixi'] as const) fs.writeFileSync(path.join(dumpDir, 'pixiord' + ocases.indexOf(c) + '-' + (k === 'pngGl' ? 'ref' : 'ord') + '.png'), Buffer.from(r[k]!.split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + c.name + ': ' + r.why); pf2++; continue; }
                if (r.slot) {
                    const okS = r.okB && witnessed(r, c.name) && r.lastRed && !r.hidRed && r.slots === 2 && (r.ordFrames || 0) > 0 && r.pixiGlError === 0 && !(c.chat && r.chatFull);
                    console.log('     ' + c.name + ': ' + r.slots + ' canvases (drawn ' + r.okB + ', GL error ' + r.pixiGlError + '), the last cell ' + JSON.stringify(r.pl) + ', the covered one ' + JSON.stringify(r.ph) +
                        ', slot sizes ' + JSON.stringify(r.slotSizes) + (r.chatFull ? ' (one of the whole canvas)' : ''));
                    console.log((okS ? 'ok   ' : 'FAIL ') + c.name);
                    if (!okS) pf2++;
                    continue;
                }
                const shadowKind = c.kind === 'shadow' || c.kind === 'virus';
                const lim = shadowKind ? 1920 * 1080 * 4 * 0.01 : 1920 * 1080 * 4 * 0.0005;
                console.log('     ' + c.name + ': runs ' + r.runsB + ' (reference ' + r.runsA + '), ordered frames ' + r.ordFrames + ', depth pass instances ' + r.shN + ', max diff ' + r.max + ', channels > 8: ' + r.over8 + ', lit pixels ' + r.litPixels);
                const okO = r.okA && r.okB && witnessed(r, c.name) && r.pixiGlError === 0 && (r.litPixels || 0) > 0 && (c.normal ? (r.ordFrames || 0) === 0 && (r.shN || 0) > 0 : (r.ordFrames || 0) > 0) &&
                    (shadowKind ? (r.max || 0) <= (c.maxDiff || 24) && (r.over8 || 0) < (r.litPixels || 0) * 4 * 0.005 : (r.max || 0) <= 8 || (r.over8 || 0) < lim);
                console.log((okO ? 'ok   ' : 'FAIL ') + c.name + (shadowKind ? ' (outside the bodies: max channel diff <= ' + (c.maxDiff || 24) + ', under 0.5 % of the shadow channels differ by more than 8)' : ' (max channel diff <= 8, < 0.05% channels over 8)'));
                if (!okO) pf2++;
            }
            for (const ls of [
                { name: 'ordered live suffix: band, body, circular skin, MB ring, nick, mass, chat under later cell', scale: 1, band: true, skin: 'circle', ring: true, labels: true, nativeExpected: true },
                { name: 'ordered live suffix: transparent cell contour, shadow, MB ring and nick', scale: 1, contour: true, shadow: true, cellAlpha: 0.65, ring: true, labels: true, nativeExpected: true, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered live suffix: dynamic jelly fill and MB ring (unskinned)', scale: 1, jelly: true, ring: true, nativeExpected: true },
                { name: 'ordered live suffix barrier: jelly and clipped non-circular skin fallback', scale: 1, jelly: true, skin: 'clipped', ring: true, nativeExpected: false },
                /* V1-19: a live Gladiator (its hue filter) on the slot, = Canvas2D in every case. With the probe off a
                 * barrier (the slot canvas uploaded). With the live suffix route on (C2) the special effect joins
                 * Cell.draw's raster-backed transaction, which only a jelly body with a canvas skin opens
                 * (_lmPixiSuffixJelly rasterBacked, _lmPixiSuffixJellySkinRaster): there it is drawn natively; on
                 * a plain or unskinned jelly body it stays a barrier (a per-cell slot, D6) */
                { name: 'V1-19 ordered live suffix: live Gladiator hue (Gladiator;Hat), probe off (barrier)', scale: 1, special: 'Gladiator;Hat', sec: 30, probe: false, nativeExpected: false },
                { name: 'V1-19 ordered live suffix: live Gladiator hue (Gladiator;Hat), the live suffix route on (C2), plain body (barrier)', scale: 1, special: 'Gladiator;Hat', sec: 30, probe: true, nativeExpected: false },
                { name: 'V1-19 ordered live suffix: live Gladiator hue (Gladiator;Smoke), the live suffix route on (C2), unskinned jelly body (barrier)', scale: 1, jelly: true, special: 'Gladiator;Smoke', sec: 45, probe: true, nativeExpected: false },
                { name: 'V1-19 ordered live suffix: live Gladiator hue (Gladiator;Smoke), the live suffix route on (C2), jelly body with a skin (native)', scale: 1, jelly: true, skin: 'jelly', special: 'Gladiator;Smoke', sec: 45, probe: true, nativeExpected: true }
            ]) {
                if (!selectCase(ls.name)) continue;
                const r = await evaluate<PixiLiveSuffixRes>('__glb.pixiLiveSuffixCompare(__glbNew, __glbDefaults, ' + JSON.stringify(ls) + ')');
                if (r.why) { console.log('FAIL ' + ls.name + ': ' + r.why); pf2++; continue; }
                const nativeStateOk = ls.nativeExpected
                    ? (r.nativeBodyMatch && !r.placeholderVisible && r.slotUploads === 0)
                    : (!r.nativeBodyMatch && r.placeholderVisible && (r.slotUploads || 0) > 0);
                const pixOk = r.ok && witnessed(r, ls.name) && !r.linkFail && r.pixiGlError === 0 && r.ink === 0 && (r.n || 0) > 0 &&
                    Math.abs((r.inkRatio || 0) - 1) < 0.05 && (r.blocksBad || 0) < Math.max(1, (r.blocks || 0) * 0.02) &&
                    (!ls.labels ? (r.bad32 || 0) < (r.n || 0) * 0.05 : true);
                const okLs = !!(nativeStateOk && pixOk);
                console.log('     ' + ls.name + ': ' + r.n + ' px, bad32 ' + r.bad32 + ', max ' + r.max + ', ink ' + (r.inkRatio || 0).toFixed(3) + 'x, blocksBad ' + r.blocksBad + ' / ' + r.blocks +
                    ', nativeBodyMatch ' + r.nativeBodyMatch + ', placeholderVisible ' + r.placeholderVisible + ', slotUploads ' + r.slotUploads + ', 2D ink ' + r.ink + (r.linkFail ? ', linkFail ' + r.linkFail : ''));
                console.log((okLs ? 'ok   ' : 'FAIL ') + ls.name);
                if (!okLs) pf2++;
            }
            /* V1-14: a live video skin, pending then ready */
            const vName = 'V1-14 live video skin on PixiJS';
            if (selectCase(vName)) {
                const r = await evaluate<PixiVideoRes>('__glb.pixiVideoSkin(__glbNew, __glbDefaults, ' + JSON.stringify({ scale: 1 }) + ')');
                if (r.why) { console.log('FAIL ' + vName + ': ' + r.why); pf2++; }
                else {
                    /* (the first frame with the video ready waits for its upload too) */
                    const okPend = r.pendingOk === r.pendingFrames && r.readyOk === r.readyFrames;
                    const okPic = !!r.lastOk && witnessed(r, vName) && r.pixiGlError === 0 && !r.linkFail && (r.n || 0) > 0 &&
                        (r.bad32 || 0) < (r.n || 0) * 0.05 && Math.abs((r.inkRatio || 0) - 1) < 0.05;
                    console.log('     ' + vName + ': frames on PixiJS with the video pending ' + r.pendingOk + ' / ' + r.pendingFrames + ', ready ' + r.readyOk + ' / ' + r.readyFrames +
                        '; ' + r.n + ' px, bad32 ' + r.bad32 + ', max ' + r.max + ', ink ' + (r.inkRatio || 0).toFixed(3) + 'x, GL error ' + r.pixiGlError + (r.linkFail ? ', linkFail ' + r.linkFail : ''));
                    console.log((okPend ? 'ok   ' : 'FAIL ') + vName + ': the frames whose video frame is not on the GPU yet (no frame, upload pending) stay on PixiJS (C3: a slot of its own, not the whole frame to Canvas2D)');
                    console.log((okPic ? 'ok   ' : 'FAIL ') + vName + ': its frame uploaded, the last frame on PixiJS = Canvas2D (bad32 < 5 %, ink within 5 %)');
                    if (!okPend || !okPic) pf2++;
                }
            }
            if (selectCase('stroke replay')) {
                const sr = await evaluate<PixiStrokeReplayRes>('__glb.pixiStrokeReplay(__glbNew, __glbDefaults)');
                for (const row of sr.rows || []) {
                    if (!row.ok) console.log('     stroke replay ' + row.kind + ' dpr ' + row.dpr + ' dash ' + JSON.stringify(row.dash) + ': ' + row.diff + ' channels differ (max ' + row.max + '), ink ' + row.ink +
                        ', dash restored ' + row.restored + (row.err ? ', threw ' + row.err : ''));
                }
                const okSr = !!sr.ok && sr.cases === 27;
                console.log((okSr ? 'ok   ' : 'FAIL ') + 'stroke replay (PX-B39): ' + sr.cases + ' contour / ring / jelly strokes replayed over a left dash at DPR 1, 1.5 and 2 equal a solid Path2D stroke in every channel, the caller\'s dash and offset restored' + (sr.why ? ': ' + sr.why : ''));
                if (!okSr) pf2++;
            }
            /* the indicator pictures (render-2d-overlays.js preDrawIndicator / preDrawHeartIndicator /
             * preDrawSmileIndicator) made by the real setIndicatorColor of settings-theme.js: PNG data
             * URLs that decode at 90 x 50, 50 x 50 and 150 x 150 in the teammate colour; a colour
             * change makes new Image objects and leaves the old ones' src as it was */
            const indName = 'indicator pictures (setIndicatorColor)';
            if (selectCase(indName)) {
                const core = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
                const si = core.indexOf('setIndicatorColor() {');
                if (si < 0) { console.log('FAIL ' + indName + ': setIndicatorColor could not be cut out of the engine core'); pf2++; }
                else {
                    const setter = block(core, si);
                    const ind = await evaluate<{ why?: string; checks?: PageCheck[] }>(String.raw`(async function (src, defaults, setterSrc) {
    var lib = window.__glb._env, env = lib.makeEnv(defaults, { scale: 1, map: {}, settings: {} });
    var R = (0, eval)('(' + src + ')')(env);
    /* the settings method as settings-theme.js has it, its drawRender the renderer */
    var app = (0, eval)('(function (drawRender) { return { ' + setterSrc + ' }; })')(R);
    var checks = [], add = function (name, ok, info) { checks.push({ name: name, ok: !!ok, info: info === undefined ? '' : JSON.stringify(info) }); };
    var hex = function (h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; };
    var look = async function (img, x, y) {
        await img.decode();
        var c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        var g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        return { w: img.naturalWidth, h: img.naturalHeight, at: Array.from(g.getImageData(x, y, 1, 1).data) };
    };
    var near = function (a, b) { return Math.abs(a[0] - b[0]) <= 2 && Math.abs(a[1] - b[1]) <= 2 && Math.abs(a[2] - b[2]) <= 2 && a[3] >= 200; };
    /* name, size, a pixel of the teammate colour (the triangle and heart fills, the smile's outer circle
     * stroke, antialiased: alpha 200 or more) */
    var spec = [['indicator', 90, 50, 45, 12], ['heartIndicator', 50, 50, 25, 30], ['smileIndicator', 150, 150, 125, 75]];
    var round = async function (colour) {
        env.defaultSettings.teammatesIndColor = colour;
        app.setIndicatorColor();
        var out = {};
        for (var k = 0; k < spec.length; k++) {
            var s = spec[k], img = R[s[0]];
            if (!(img instanceof HTMLImageElement)) { add(s[0] + ' is an Image', false, String(img)); continue; }
            var l = await look(img, s[3], s[4]);
            add(s[0] + ' in ' + colour + ': a PNG data URL that decodes at ' + s[1] + ' x ' + s[2] + ', its fill or stroke the teammate colour',
                /^data:image\/png;base64,/.test(img.src) && l.w === s[1] && l.h === s[2] && near(l.at, hex(colour)), { size: [l.w, l.h], pixel: l.at });
            out[s[0]] = { img: img, src: img.src };
        }
        return out;
    };
    try {
        var a = await round('#22cc88'), b = await round('#3366ff');
        spec.forEach(function (s) {
            var x = a[s[0]], y = b[s[0]];
            if (!x || !y) return;
            add(s[0] + ': the colour change makes a new Image, the old one keeps its src', x.img !== y.img && x.img.src === x.src && y.src !== x.src);
        });
    } catch (e) { return { why: String(e && e.stack || e) }; }
    return { checks: checks };
})(__glbNew, __glbDefaults, ` + JSON.stringify(setter) + ')');
                    if (ind.why || !ind.checks || !ind.checks.length) { console.log('FAIL ' + indName + ': ' + (ind.why || 'no checks ran')); pf2++; }
                    else for (const c of ind.checks) {
                        if (c.info) console.log('     ' + indName + ' ' + c.name + ': ' + c.info);
                        console.log((c.ok ? 'ok   ' : 'FAIL ') + indName + ': ' + c.name);
                        if (!c.ok) pf2++;
                    }
                }
            }
            for (const wc of [
                { name: 'food', scale: 0.35, map: { showGrid: false } }, { name: 'food, zoomed in', scale: 1.2, camX: 200, camY: 100, map: { showGrid: false } },
                { name: 'grid and food', scale: 0.35, grid: true }, { name: 'grid and food, zoomed out', scale: 0.12, grid: true },
                { name: 'helper rings', scale: 0.35, rings: true, nofood: true, map: { showGrid: false } }, { name: 'helper rings and food', scale: 0.35, rings: true, map: { showGrid: false } },
                { name: 'grid, helper rings and food', scale: 0.35, rings: true }, { name: 'grid, helper rings and food, canvas without multisampling', scale: 0.35, rings: true, map: { glAntialias: false } },
                { name: 'grid, helper rings and food, through the render texture', scale: 0.35, rings: true, ringRtAt: 0 }
            ] as Array<{ name: string; scale: number; camX?: number; camY?: number; grid?: boolean; rings?: boolean; nofood?: boolean; ringRtAt?: number; map?: Record<string, unknown> }>) {
                if (!selectCase(wc.name)) continue;
                const dumpDir = opt('--dump', null);
                const cfg = Object.assign({ dump: !!dumpDir }, wc);
                const r = await evaluate<PixiWorldRes>('__glb.pixiWorldCompare(__glbOld, __glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                if (r.pngGl && dumpDir) {
                    for (const k of ['pngGl', 'pngPixi'] as const) fs.writeFileSync(path.join(dumpDir, 'pixiworld-' + wc.scale + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(r[k]!.split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + wc.name + ': ' + r.why); pf2++; continue; }
                console.log('     ' + wc.name + ': ' + r.n + ' px with alpha > 32, ' + r.bad + ' differ by more than 8 (' + (100 * (r.bad || 0) / Math.max(1, r.n || 0)).toFixed(3) + '%), max ' + r.max + ', drawn ' + JSON.stringify(r.okParts) + '; against Canvas2D (drawGrid / drawCachedFood): gridGl ' + r.gl2d!.bad + ' / ' + r.gl2d!.n + ', PixiJS ' + r.pixi2d!.bad + ' / ' + r.pixi2d!.n +
                    '; render texture frames ' + r.rtFrames + (r.msaa ? ' (multisampled canvas)' : ''));
                /* grid and food: straight on the canvas, multisampled or not; with enough helper rings (P.ringPx) on a multisampled
                 * canvas through the render texture (_lmPixiGridGroup) */
                const viaRT = r.msaa && !!wc.rings && r.ringViaRT;
                const okW = r.ok && witnessed(r, wc.name) && r.glError === 0 && r.pixiGlError === 0 && (r.n || 0) > 0 && (r.bad || 0) < (r.n || 0) * 0.01 && ((r.rtFrames || 0) > 0) === viaRT;
                console.log((okW ? 'ok   ' : 'FAIL ') + wc.name + ': PixiJS grid + food = reference gridGl (alpha > 32: under 1 % of the pixels differ by more than 8), ' +
                    (viaRT ? 'through the render texture' : 'straight on the canvas'));
                if (!okW) pf2++;
            }
            /* P5 / P8: the Canvas2D drawing code on the PixiJS stand-in context against Canvas2D itself
             * (no GPU path draws these on WebGL: Canvas2D is the reference) */
            /* P8: the death cinematic's own drawing code (render-pixi-deathfx.js), in the scene's source */
            const tp = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'render', 'render-pixi-deathfx.js'), 'utf8');
            const fnSrc = (name: string): string => {
                const a = tp.indexOf('function ' + name + '(');
                if (a < 0) throw new Error(name + ' not found');
                let i = tp.indexOf('{', a), depth = 0;
                for (; i < tp.length; i++) { if (tp[i] === '{') depth++; else if (tp[i] === '}' && --depth === 0) break; }
                return tp.slice(a, i + 1);
            };
            const deathSrc = 'function (ctx, R, LM, kind) {\n' + fnSrc('_elCanDrawImageNode') + '\n' + 'var _particleBlobCache = {};\n' + fnSrc('_getParticleBlob') + '\n' + fnSrc('_drawExpandingLandDeathSnapshotCell') + '\n' +
                '(' + function (
                    ctx: GlCanvas2D,
                    R: GlRenderer,
                    kind: string,
                    snap: (c: GlCanvas2D, p: { color: string; skinNode: GlCanvas | null; x: number; y: number; r: number }, x: number, y: number, r: number, a: number) => void,
                    blob: (c: string) => GlCanvas
                ): void {
                    /* screen space (CSS pixels): the overlay's transform, or the stand-in moved there */
                    if (kind === '2d') ctx.setTransform(1, 0, 0, 1, 0, 0);
                    else { ctx.restore(); ctx = R._lmPixiScreen(); }
                    var sk = window.__glbDeathSkin;
                    if (!sk) {
                        sk = window.__glbDeathSkin = document.createElement('canvas');
                        sk.width = sk.height = 256;
                        var x = sk.getContext('2d');
                        for (var i = 0; i < 8; i++) { x.fillStyle = i & 1 ? '#fd3' : '#d33'; x.beginPath(); x.moveTo(128, 128); x.arc(128, 128, 128, i * Math.PI / 4, (i + 1) * Math.PI / 4); x.fill(); }
                    }
                    var pieces = [{ color: '#33aaff', skinNode: sk, x: 700, y: 400, r: 140 }, { color: '#ff5533', skinNode: null, x: 1150, y: 560, r: 90 }, { color: '#55ee77', skinNode: sk, x: 900, y: 700, r: 60 }];
                    pieces.forEach(function (p, k) { snap(ctx, p, p.x, p.y, p.r, k === 1 ? 0.6 : 1); });
                    for (var q = 0; q < 24; q++) {
                        ctx.save();
                        ctx.globalAlpha = 0.4 + 0.6 * ((q * 7) % 10) / 10;
                        var pr = 6 + (q % 5) * 3, px = 600 + (q * 37) % 700, py = 300 + (q * 53) % 450;
                        ctx.drawImage(blob(q & 1 ? '#ffcc00' : '#66ddff'), px - pr, py - pr, pr * 2, pr * 2);
                        ctx.restore();
                    }
                    if (kind !== '2d') { ctx.restore(); ctx.save(); }
                }.toString() + ')(ctx, R, kind, _drawExpandingLandDeathSnapshotCell, _getParticleBlob);\n}';
            const FXS: FxSpec[] = [
                { name: 'map border and sector lines', scale: 0.12, camX: 1500, camY: 1000, layer: 1, scene: function (ctx, R) {
                    R.drawSectors(ctx, true, 5, 5, -7071, -7071, 7071, 7071, '#6a6a6a', 'rgba(0,0,0,0)', 6, true);
                    R.drawMapBorders(ctx, true, -7081, -7081, 7081, 7081, '#ff3030', 20);
                } },
                { name: 'spawn burst: rings, rays and the radial flash (drawSpawnEffect)', scale: 0.35, layer: 4, scene: function (ctx, R) {
                    var dn = Date.now;
                    Date.now = function () { return 1e12 + 150; };
                    R._spawnEffect = { active: true, startTime: 1e12, duration: 1200, x: 200, y: -100, color: '#33ccff', numRays: 12, el: false };
                    try { R.drawSpawnEffect(ctx); } finally { Date.now = dn; }
                } },
                { name: 'death cinematic: snapshot discs, skins cut to them, particles (screen space)', scale: 0.35, layer: 4, sceneSrc: deathSrc },
                { name: 'sector labels', text: true, scale: 0.12, layer: 1, scene: function (ctx, R) {
                    R.drawSectors(ctx, true, 5, 5, -7071, -7071, 7071, 7071, 'rgba(0,0,0,0)', '#e6e6e6', 6, true);
                } },
                { name: 'background picture over the map, Dying Light grade and fog (as drawCustomBackgrounds draws them)', scale: 0.12, layer: 0, scene: function (ctx) {
                    var pic = window.__glbBg, fog = window.__glbFog;
                    if (!pic) {
                        pic = window.__glbBg = document.createElement('canvas');
                        pic.width = pic.height = 1100;
                        var x = pic.getContext('2d'), g = x.createLinearGradient(0, 0, 1100, 1100);
                        g.addColorStop(0, '#203060'); g.addColorStop(1, '#a04020');
                        x.fillStyle = g; x.fillRect(0, 0, 1100, 1100);
                        x.fillStyle = '#ffffff';
                        for (var i = 0; i < 40; i++) x.fillRect(i * 27, (i * 53) % 1100, 12, 12);
                        fog = window.__glbFog = document.createElement('canvas');
                        fog.width = fog.height = 64;
                        var f = fog.getContext('2d');
                        f.fillStyle = 'rgba(200,220,255,0.5)'; f.fillRect(0, 0, 32, 32); f.fillRect(32, 32, 32, 32);
                    }
                    ctx.save();
                    ctx.globalAlpha = 0.8;
                    ctx.drawImage(pic, -7071, -7071, 14142, 14142);
                    ctx.globalAlpha = 0.25; ctx.fillStyle = '#ff8800'; ctx.fillRect(-7071, -7071, 14142, 14142);
                    var pat = ctx.createPattern(fog, 'repeat'), k = 9, ox = 170, oy = 70;
                    ctx.globalAlpha = 0.6; ctx.fillStyle = pat; ctx.translate(-7071 + ox, -7071 + oy); ctx.scale(k, k);
                    ctx.fillRect(-ox / k, -oy / k, 14142 / k, 14142 / k);
                    ctx.restore();
                } },
                { name: 'map border corner, zoomed in', scale: 0.6, camX: 6600, camY: 6700, layer: 1, scene: function (ctx, R) {
                    R.drawMapBorders(ctx, true, -7081, -7081, 7081, 7081, '#ff3030', 20);
                } },
                { name: 'virus ranges (one fill of every circle at alpha 0.1)', scale: 0.2, layer: 1, litMin: 8, scene: function (ctx, R) {
                    R.drawVirusesRange(ctx, [{ x: -1500, y: -500, size: 100 }, { x: -700, y: -300, size: 110 }, { x: 900, y: 600, size: 130 }, { x: 2600, y: -1600, size: 100 }]);
                } },
                { name: 'ghosts (fill with its glow, names along the arc)', scale: 0.35, layer: 3, scene: function (ctx, R, _LM, kind) {
                    var G: Array<[number, number, number]> = [[-1100, -300, 320], [800, 350, 230], [100, -800, 160]];
                    ctx.beginPath();
                    G.forEach(function (g) { ctx.moveTo(g[0], g[1]); ctx.arc(g[0], g[1], g[2], 0, 2 * Math.PI, false); });
                    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.3; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 40; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
                    if (typeof ctx._lmGhostFill === 'function') ctx._lmGhostFill(); else ctx.fill();
                    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
                    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000000'; ctx.lineWidth = 4;
                    var arc = kind === 'pixi' ? function (c: GlCanvas2D, s: string, x: number, y: number, r: number, a: number, st: boolean) { return R._lmPixiArcText(R.drawTextAlongArc, c, s, x, y, r, a, st); } : R.drawTextAlongArc.bind(R);
                    G.forEach(function (g) { ctx.font = '700 ' + ~~Math.max(g[2] * 0.3, 26) + 'px Ubuntu'; arc(ctx, 'Ghost', g[0], g[1], g[2] * Math.PI * 2 / 6, Math.PI * 0.8, true); });
                } },
                { name: 'over the cells, labels: ping, viewport', text: true, scale: 0.35, layer: 4, scene: function (ctx, R, LM) {
                    LM._lmPings = [{ x: 900, y: 500, time: Date.now(), color: '#ff00ff', label: 'Help!' }];
                    R.drawLmPings(ctx);
                    R.drawViewport(ctx, 'Viewport# 3', -2400, -1300, 2000, 1200, '#ffffff', 15);
                } },
                { name: 'over the cells: selected ring, split guide, gradient bubbles, particles, HUD arrow', scale: 0.35, layer: 4, scene: function (ctx, R, LM) {
                    R.drawRing(ctx, 0, 0, 400, 0.75, '#ffffff');
                    LM.cursorX = 1500; LM.cursorY = -600; R._lmSplitPred = false;
                    R.drawSplitVectorGuide(ctx, [{ x: -600, y: 300, size: 200, isInView: function () { return true; } }]);
                    R._lmDrawGradBubble(ctx, { x: -1500, y: -400, size: 240 }, 0.7, '#00e6ff', 0.75);
                    R._lmDrawGradBubble(ctx, { x: 1500, y: 700, size: 180 }, 2.5, '#ff4040', 0.35);
                    var b = window.__glbBlob;
                    if (!b) {
                        b = window.__glbBlob = document.createElement('canvas');
                        b.width = b.height = 64;
                        var bx = b.getContext('2d'), gr = bx.createRadialGradient(32, 32, 0, 32, 32, 32);
                        gr.addColorStop(0, 'rgba(255,200,0,1)'); gr.addColorStop(1, 'rgba(255,200,0,0)');
                        bx.fillStyle = gr; bx.fillRect(0, 0, 64, 64);
                    }
                    for (var i = 0; i < 12; i++) { ctx.save(); ctx.globalAlpha *= 0.3 + i * 0.05; ctx.drawImage(b, -2000 + i * 300 - 40, 1000 - 40, 80, 80); ctx.restore(); }
                    ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 0.6; ctx.strokeStyle = ctx.fillStyle = 'rgba(255, 214, 64, 1)'; ctx.lineWidth = 8;
                    ctx.beginPath(); ctx.moveTo(-300, -900); ctx.lineTo(300, -900); ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(400, -900); ctx.lineTo(280, -970); ctx.lineTo(280, -830); ctx.closePath(); ctx.fill(); ctx.restore();
                } },
                { name: 'waves annulus shader (_lmGlslWaveAnnulus vs Canvas2D)', scale: 0.35, layer: 1, litMin: 8, scene: function (_ctx, R, LM, kind) {
                    var t0 = 1700000000000;
                    LM.Waves = [
                        { x: -600, y: 200, time: t0 - 800, wavelength: 1000, color: '#00e6ff', moreAnimation: false },
                        { x: 900, y: -250, time: t0 - 2500, wavelength: 2000, color: '#ff8800', moreAnimation: true }
                    ];
                    var origNow = Date.now;
                    Date.now = function () { return t0; };
                    try { R.drawWaves(); } finally { Date.now = origNow; }
                    void kind;
                } },
                { name: 'battle royale danger + safe area (_lmGlslDangerRect vs Canvas2D)', scale: 0.2, layer: 1, litMin: 8, scene: function (ctx, R, LM, kind) {
                    LM.battleRoyale = { state: 1, x: -300, y: 150, radius: 1800, maxRadius: 7071, targetX: -200, targetY: 100, targetRadius: 1100 };
                    var brCtx = kind === 'pixi' ? R._lmPixiBattleCtx() : ctx;
                    R.drawBattleArea(brCtx);
                } },
                { name: 'overlapping translucent ghosts (_lmGhostFill union mask vs Canvas2D)', scale: 0.35, layer: 3, litMin: 8, scene: function (ctx) {
                    var G: Array<[number, number, number]> = [[-120, -40, 260], [120, 40, 260], [0, -140, 180]];
                    ctx.beginPath();
                    G.forEach(function (g) { ctx.moveTo(g[0], g[1]); ctx.arc(g[0], g[1], g[2], 0, 2 * Math.PI, false); });
                    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.3; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 40; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
                    if (typeof ctx._lmGhostFill === 'function') ctx._lmGhostFill(); else ctx.fill();
                    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
                } },
                ...[0, 1, 15, 20, 25, 30, 35, 40, 50].flatMap(blur => [false, true].map((corner): FxSpec => ({
                    name: 'native border glow ' + blur + (corner ? ' corner' : ' edge'),
                    scale: corner ? 0.6 : 0.35, camX: corner ? 6600 : 7081, camY: corner ? 6700 : 0,
                    layer: 3, litMin: 8, route: true, fallback: blur > 40,
                    map: { borderGlow: true }, settings: { borderGlowSize: blur, borderGlowColor: '#00d0ff' },
                    scene: function (ctx, R, _LM, kind) {
                        var c = kind === 'pixi' ? R._lmPixiBorderCtx(-7081, -7081, 7081, 7081, '#ff3030', 20) || R.ctx! : ctx;
                        R.drawMapBorders(c, true, -7081, -7081, 7081, 7081, '#ff3030', 20);
                    }
                }))),
                ...[
                    { name: 'thin low zoom edge', scale: .09, camX: 7081, camY: 0 },
                    { name: 'thin low zoom corner', scale: .09, camX: 7081, camY: 7081 },
                    { name: 'DPR2 translucent edge', scale: .35, dpr: 2, camX: 7081, camY: 0, alpha: true },
                    { name: 'DPR2 translucent corner', scale: .6, dpr: 2, camX: 6600, camY: 6700, alpha: true },
                    { name: 'circle edge', scale: .35, camX: 7081, camY: 0, circle: true },
                    { name: 'circle full map', scale: .03, camX: 0, camY: 0, circle: true },
                    { name: 'circle DPR2', scale: .5, dpr: 2, camX: 7081, camY: 0, circle: true },
                    { name: 'circle low zoom', scale: .08, camX: 7081, camY: 0, circle: true },
                    { name: 'imported value fallback', scale: .35, camX: 7081, camY: 0, blur: 50 },
                    /* #74 O8: the deformed Expanding Land border (a 64-segment polyline): strips along it */
                    { name: 'deformed edge', scale: .35, camX: 7081, camY: 0, deform: true },
                    { name: 'deformed full map', scale: .03, camX: 0, camY: 0, deform: true },
                    { name: 'deformed DPR2 translucent', scale: .5, dpr: 2, camX: 5007, camY: 5007, alpha: true, deform: true },
                    { name: 'deformed low zoom', scale: .08, camX: 7081, camY: 0, deform: true },
                    { name: 'deformed zoomed in', scale: 1.5, camX: 0, camY: -7081, deform: true, blur: 15 }
                ].map((q: { name: string; scale: number; camX: number; camY: number; dpr?: number; alpha?: boolean; circle?: boolean; blur?: number; deform?: boolean }): FxSpec => ({
                    name: 'native border glow stress ' + q.name, scale: q.scale, dpr: q.dpr, camX: q.camX, camY: q.camY,
                    layer: 1, litMin: 8, route: true, fallback: (q.blur || 0) > 40,
                    map: { borderGlow: true }, settings: { borderGlowSize: q.blur || 40, borderGlowColor: q.alpha ? 'rgba(0,208,255,.55)' : '#00d0ff' },
                    sceneSrc: 'function(ctx,R,LM,kind){return (' + function (ctx: GlCanvas2D, R: GlRenderer, LM: GlEnv['LM'], kind: string, qo: typeof q) {
                        LM.isLegendWorld = !!(qo.circle || qo.deform);
                        R.isLegendWorldMapDeformationVisible = function () { return !!qo.deform; };
                        if (qo.deform) R.deformWorldPoint = function (x: number, y: number, o: { x: number; y: number }) {
                            var a = Math.atan2(y, x), k = 1 + 0.012 * Math.sin(5 * a) + 0.008 * Math.cos(3 * a);
                            o.x = x * k; o.y = y * k;
                            return o;
                        };
                        var color = qo.alpha ? 'rgba(255,48,48,.65)' : '#ff3030';
                        var c = kind === 'pixi' ? R._lmPixiBorderCtx(-7081, -7081, 7081, 7081, color, 20) || R.ctx! : ctx;
                        R.drawMapBorders(c, true, -7081, -7081, 7081, 7081, color, 20);
                    }.toString() + ')(ctx,R,LM,kind,' + JSON.stringify(q) + ');}'
                })),
                ...[0.35, 1, 2].map((scale): FxSpec => ({
                    name: 'native removed solid fades scale ' + scale, scale, layer: 3, litMin: 8, route: true,
                    map: { customSkins: false, vanillaSkins: false, ownVanillaSkin: false, showCellShadows: false, multiBoxShadow: false, cellContours: false, teammatesInd: false, oppColors: false },
                    scene: function (ctx, R, _LM, kind) {
                        R.cellsColored = {};
                        var s = R.scale, rows: Array<[number, number, number, number, string]> = [[-45, -20, 110, .75, '#ff3030'], [25, 10, 75, .5, '#00bbff'], [55, 30, 30, .25, '#ff3030']];
                        var cells = rows.map(function (d): GlPageCell { return { x: d[0] / s, y: d[1] / s, size: d[2] / s, targetSize: 0, removed: true, nick: '', targetNick: 'Enemy', color: d[4], mass: 0 }; });
                        var target = kind === 'pixi' ? R._lmPixiRemovedCtx(cells) : ctx;
                        if (!target) throw new Error('ordinary fades rejected');
                        for (var i = cells.length - 1; i >= 0; i--) {
                            var c = cells[i], alpha = rows[i][3];
                            target.globalAlpha = alpha;
                            if (kind === 'pixi') {
                                if (!target._lmRemovedBody!(c.x, c.y, c.size, c.color, false)) throw new Error('native body veto');
                            } else {
                                if (!R.cellsColored[c.color]) R.preDrawCellsColors(c.color);
                                target.drawImage(R.cellsColored[c.color], c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
                            }
                        }
                        target.globalAlpha = 1;
                    }
                })),
                ...([
                    { name: 'large raster body', scale: 1, large: true, blur: -1 },
                    { name: 'large raster body zoom 0.5', scale: .5, large: true, blur: -1 },
                    { name: 'cached skin overlap', scale: 1, skin: true, blur: -1 },
                    { name: 'cached skin and large body overlap', scale: .65, skin: true, large: true, blur: -1 },
                    { name: 'hard offset shadow', scale: 1, blur: 0 },
                    { name: 'soft offset shadow 5', scale: .5, blur: 5 },
                    { name: 'soft offset shadow 15', scale: 1, blur: 15 },
                    { name: 'skin and shadow', scale: 1, skin: true, blur: 15 },
                    { name: 'default blur 20', scale: 1, blur: 20 },
                    { name: 'small partial-alpha disc blur 20', scale: 1, blur: 20, small: true, alpha: true },
                    { name: 'contours overlapping', scale: 1, blur: -1, contour: true, f4: true },
                    { name: 'contours at zoom 0.1', scale: .1, blur: -1, contour: true, f4: true },
                    { name: 'contours at zoom 2', scale: 2, blur: -1, contour: true, f4: true },
                    { name: 'small contours', scale: 1, blur: -1, contour: true, small: true, alpha: true, f4: true },
                    { name: 'contour and hard offset shadow', scale: 1, blur: 0, contour: true, f4: true },
                    { name: 'contour and soft offset shadow', scale: 1, blur: 20, contour: true, f4: true },
                    { name: 'contour and cached skin', scale: 1, blur: -1, contour: true, skin: true, f4: true },
                    { name: 'contour shadow and skin', scale: .5, blur: 20, contour: true, skin: true, f4: true },
                    { name: 'large contours', scale: 1, blur: -1, contour: true, large: true, f4: true },
                    { name: 'opponent bands', scale: 1, blur: -1, band: true, f4: true },
                    { name: 'opponent band and shadow', scale: .5, blur: 20, band: true, f4: true },
                    { name: 'opponent band shadow and skin', scale: 1, blur: 20, band: true, skin: true, f4: true },
                    { name: 'opponent band large raster body', scale: 1, blur: -1, band: true, large: true, f4: true },
                    { name: 'own body color and skin', scale: 1, blur: -1, own: true, skin: true, f4: true },
                    { name: 'own large raster body', scale: 1, blur: -1, own: true, large: true, f4: true },
                    { name: 'normal teammate indicator', scale: 1, blur: -1, mark: 'normal', f5: true },
                    { name: 'heart teammate indicator', scale: .65, blur: -1, mark: 'heart', skin: true, f5: true },
                    { name: 'smile teammate indicator', scale: 1, blur: 20, mark: 'smile', skin: true, f5: true },
                    { name: 'friend badge on skin', scale: 1, blur: -1, skin: true, badge: true, f5: true },
                    { name: 'badge, contour, shadow and teammate', scale: .5, blur: 20, skin: true, badge: true, contour: true, mark: 'normal', f5: true },
                    { name: 'badge and large skinned body', scale: 1, blur: -1, skin: true, badge: true, large: true, mark: 'heart', f5: true },
                    { name: 'raw wide image', scale: 1, blur: -1, skin: true, raw: true, f7: true },
                    { name: 'raw tall image', scale: .5, blur: -1, skin: true, raw: true, tall: true, f7: true },
                    { name: 'raw image with marks and shadow', scale: 1, blur: 15, skin: true, raw: true, badge: true, mark: 'smile', f7: true },
                    { name: 'raw large body contour', scale: 1, blur: -1, skin: true, raw: true, large: true, contour: true, f7: true },
                    { name: 'raw small cell', scale: 1, blur: -1, skin: true, raw: true, small: true, f7: true },
                    { name: 'raw high DPI', scale: .5, dpr: 2, blur: -1, skin: true, raw: true, f7: true },
                    { name: 'raw changed raster version', scale: 1, blur: -1, skin: true, raw: true, animate: true, f7: true },
                    { name: 'video stretched landscape', scale: 1, blur: -1, skin: true, video: true, f7: true },
                    { name: 'video cover landscape', scale: 1, blur: -1, skin: true, video: true, cover: true, f7: true },
                    { name: 'video cover portrait', scale: .5, blur: -1, skin: true, video: true, cover: true, tall: true, f7: true },
                    { name: 'video with contour and mark DPR2', scale: .5, dpr: 2, blur: -1, skin: true, video: true, cover: true, contour: true, mark: 'heart', f7: true },
                    { name: 'video decoded frame refresh', scale: 1, blur: -1, skin: true, video: true, cover: true, refresh: true, f7: true },
                    { name: 'raw unversioned canvas update', scale: 1, blur: -1, skin: true, raw: true, animate: true, unversioned: true, f7: true },
                    { name: 'raw no MSAA', scale: 1, blur: -1, skin: true, raw: true, aa: false, f7: true },
                    { name: 'raw small no MSAA', scale: 1, blur: -1, skin: true, raw: true, small: true, aa: false, f7: true },
                    { name: 'raw loaded HTMLImageElement', scale: 1, blur: -1, skin: true, raw: true, image: true, f7: true },
                    { name: 'raw mask reuse as teammate sprite', scale: 1, blur: -1, skin: true, raw: true, mark: 'heart', switchToMark: true, f7: true },
                    { name: 'skin alpha silhouette', scale: 1, blur: -1, skin: true, own: true, glow: '#00e9ff', f9: true },
                    { name: 'skin and badge glow', scale: 1, blur: -1, skin: true, badge: true, own: true, glow: 'rgba(250,20,180,.7)', f9: true },
                    { name: 'skin glow and body shadow', scale: 1, blur: 15, skin: true, own: true, glow: '#ffff00', f9: true },
                    { name: 'skin glow DPR2', scale: .5, dpr: 2, blur: -1, skin: true, own: true, glow: '#22ff80', f9: true },
                    { name: 'small fading skin glow', scale: 1, blur: -1, skin: true, own: true, small: true, glow: '#ff2080', f9: true },
                    { name: 'two overlapping glowing own fades', scale: 1, blur: -1, skin: true, own: true, allOwn: true, glow: '#ff9020', f9: true },
                    { name: 'no-skin own cell', scale: 1, blur: -1, own: true, glow: '#aa33ff', f9: true },
                    { name: 'raw clipped skin glow', scale: 1, blur: -1, skin: true, raw: true, own: true, glow: '#ff2080', f9: true },
                    { name: 'raw clipped tall glow DPR2', scale: .5, dpr: 2, blur: -1, skin: true, raw: true, tall: true, own: true, glow: '#20eaff', f9: true },
                    { name: 'video clipped stretch glow', scale: 1, blur: -1, skin: true, video: true, own: true, glow: '#ff2080', f9: true },
                    { name: 'video clipped cover glow', scale: .65, blur: -1, skin: true, video: true, cover: true, own: true, glow: '#20eaff', f9: true },
                    { name: 'video glow decoded frame refresh', scale: .65, blur: -1, skin: true, video: true, cover: true, refresh: true, own: true, glow: '#20eaff', f9: true },
                    { name: 'raw sparse silhouette no MSAA', scale: 1, blur: -1, skin: true, raw: true, own: true, glow: '#f01fff', sparse: true, aa: false, f9: true },
                    { name: 'offscreen skin casts visible glow', scale: 1, blur: -1, skin: true, own: true, glow: '#ffffff', offscreen: true, f9: true },
                    { name: 'masked glow sprite reused after glow disabled', scale: 1, blur: -1, skin: true, raw: true, own: true, glow: '#ff2080', glowOffAfterFirst: true, f9: true },
                    ...[30, 40, 60, 80, 100].flatMap(blur => [
                        { name: 'body blur ' + blur, scale: 1, blur, f10: true },
                        { name: 'tiny translucent body blur ' + blur, scale: 1, blur, small: true, alpha: true, f10: true, fallback: true },
                        { name: 'contour blur ' + blur, scale: 1, blur, contour: true, f10: true },
                        { name: 'large raster blur ' + blur, scale: 1, blur, large: true, f10: true }
                    ]),
                    { name: 'wide shadow DPR2', scale: .5, dpr: 2, blur: 40, f10: true },
                    { name: 'wide shadow minimum radius and low alpha', scale: 1, blur: 100, f10: true, minAlpha: true },
                    { name: 'wide shadow opponent bands and skins', scale: 1, blur: 60, band: true, skin: true, f10: true },
                    { name: 'large body blur 20', scale: 1, blur: 20, large: true, f10: true }
                ] as Array<{
                    name: string; scale: number; dpr?: number; blur: number; large?: boolean; skin?: boolean; small?: boolean; alpha?: boolean; contour?: boolean;
                    f4?: boolean; band?: boolean; own?: boolean; mark?: string; f5?: boolean; badge?: boolean; raw?: boolean; tall?: boolean; f7?: boolean;
                    animate?: boolean; video?: boolean; cover?: boolean; refresh?: boolean; unversioned?: boolean; aa?: boolean; image?: boolean; switchToMark?: boolean;
                    glow?: string; f9?: boolean; allOwn?: boolean; sparse?: boolean; offscreen?: boolean; glowOffAfterFirst?: boolean; f10?: boolean; fallback?: boolean; minAlpha?: boolean;
                }>).map((q): FxSpec => ({
                    name: 'native removed ' + (q.f10 ? 'F10 ' : q.f9 ? 'F9 ' : q.f7 ? 'F7 ' : q.f5 ? 'F5 ' : q.f4 ? 'F4 ' : 'F3 ') + q.name, scale: q.scale, dpr: q.dpr, videoFixture: q.video ? (q.tall ? 'portrait' : 'landscape') : null, videoRefresh: !!q.refresh, imageFixture: !!q.image, layer: 3, litMin: 8, route: true, fallback: !!q.fallback,
                    map: { customSkins: !!q.skin, vanillaSkins: false, ownVanillaSkin: false,
                        glAntialias: q.aa !== false, showCellShadows: q.blur >= 0, multiBoxShadow: !!q.glow, cellContours: !!q.contour, teammatesInd: !!q.mark, oppColors: !!q.band, oppRings: false, myCustomColor: !!q.own, FBTracking: !!q.badge, videoSkins: !!q.video, videoDestorted: !!q.cover },
                    settings: { indicators: q.mark || 'normal', cellShadowColor: 'rgba(15,35,90,0.65)', cellShadowBlur: Math.max(0, q.blur), cellShadowOffsetX: 13, cellShadowOffsetY: -7 },
                    sceneSrc: 'function(ctx,R,LM,kind,app,win){return (' + function (ctx: GlCanvas2D, R: GlRenderer, LM: GlEnv['LM'], kind: string, app: GlEnv['application'], win: GlWindow, qo: typeof q) {
                        R.cellsColored = {};
                        if (qo.band || qo.own) LM.play = true;
                        var oldProfiles = window.profiles;
                        if (qo.glow) { window.profiles = [{ color: qo.glow }]; app.selectedProfile = 0; LM.playerCellsMulti = [{} as GlPageCell]; }
                        R._testSceneFrame = (R._testSceneFrame || 0) + 1;
                        if (qo.glowOffAfterFirst && (kind !== 'pixi' || R._testSceneFrame > 1)) LM.playerCellsMulti = [];
                        var hasSkin = qo.skin && (!qo.switchToMark || kind === 'pixi' && R._testSceneFrame === 1);
                        var s = R.scale, rows: Array<[number, number, number, number, string]> = [[-65, -25, qo.large ? 230 : qo.small ? 12 : 95, .78, qo.alpha ? '#ff303080' : '#ff3030'], [25, 10, qo.small ? 5 : 75, .5, '#00bbff'], [55, 30, qo.small ? 2 : 30, .25, '#f53070']];
                        if (qo.offscreen) rows[0][0] = -R.canvasWidth / 2 - rows[0][2] - 12;
                        var skin: GlCanvas | GlImg = qo.animate ? (R._testRawSkin || (R._testRawSkin = document.createElement('canvas'))) : document.createElement('canvas');
                        skin.width = qo.raw && !qo.tall ? 320 : 256; skin.height = qo.raw && qo.tall ? 384 : 256;
                        (skin as GlCanvas)._lmCircle = !qo.raw;
                        var k = (skin as GlCanvas).getContext('2d');
                        if (!qo.raw) { k.beginPath(); k.arc(128, 128, 128, 0, Math.PI * 2); k.clip(); }
                        if (!qo.sparse) { k.fillStyle = 'rgba(240,190,20,.75)'; k.fillRect(0, 0, skin.width, skin.height!); }
                        k.fillStyle = '#1530f0'; k.fillRect(0, 0, 128, 96);
                        k.fillStyle = '#30ff90'; k.fillRect(140, 90, 70, 130);
                        if (qo.animate) { R._testRawRevision = (R._testRawRevision || 0) + 1; if (!qo.unversioned) (skin as GlCanvas)._lmDrawn = R._testRawRevision; k.fillStyle = kind === 'pixi' && R._testRawRevision === 1 ? '#a500d2' : '#d2ff30'; k.fillRect(65, 40, 120, 100); }
                        if (qo.minAlpha) { rows.forEach(function (d) { d[2] = 30; d[3] = .1; }); }
                        var cells = rows.map(function (d, i): GlPageCell {
                            return { x: d[0] / s, y: d[1] / s, size: d[2] / s, targetSize: qo.f10 ? d[2] / s : 0, removed: true, nick: '',
                                targetNick: qo.skin || qo.mark ? 'Enemy' + i : '', color: d[4], oppColor: qo.band ? 'rgba(75,230,30,.8)' : null, isPlayerCell: !!qo.own && (i === 0 || !!qo.allOwn && i === 1), _deathSlowMo: !!qo.own && i === 0, mass: 0, lmPaintNormalSkinKey: function () { return qo.video ? 'fixture.webm' : 'static-skin'; } };
                        });
                        if (qo.image) skin = win._testRawImage!;
                        // The renderer factory keeps its page globals in a closure: pass a cached skin
                        // through the actual preflight's existing window.application object.
                        if (kind === 'pixi' && qo.skin) app.getCachedSkin = function () { return qo.video || !hasSkin ? null : skin; };
                        function marker(w: number, h: number, col: string): GlCanvas {
                            var c = document.createElement('canvas'); c.width = w; c.height = h;
                            var g = c.getContext('2d'); g.fillStyle = col; g.fillRect(2, 2, w - 4, h - 4);
                            g.fillStyle = 'rgba(240,60,120,.7)'; g.fillRect(w / 4, h / 4, w / 2, h / 2); return c;
                        }
                        var badge = qo.badge ? marker(128, 128, 'rgba(40,190,245,.8)') : null;
                        if (qo.badge) cells.forEach(function (c) { c.lmFbBadge = function () { return badge; }; });
                        if (qo.mark) {
                            R.indicator = marker(90, 50, 'rgba(255,230,30,.8)');
                            R.heartIndicator = marker(50, 50, '#df1530');
                            R.smileIndicator = marker(110, 110, '#ffb733');
                            win.teammatenicks = cells.map(function (c) { return c.targetNick; });
                            win._lmTeammateNickSet = new Set(win.teammatenicks);
                        }
                        var target = kind === 'pixi' ? R._lmPixiRemovedCtx(cells) : ctx;
                        if (!target) { if (!qo.fallback) throw new Error('F3 rejected'); target = R.ctx!; kind = 'canvas'; }
                        for (var i = cells.length - 1; i >= 0; i--) {
                            var c = cells[i], fade = rows[i][3], col = c.isPlayerCell ? '#01d9cc' : c.color;
                            target.save(); target.globalAlpha = fade * .6;
                            if (qo.blur >= 0) { target.shadowColor = 'rgba(15,35,90,0.65)'; target.shadowBlur = qo.blur; target.shadowOffsetX = 13; target.shadowOffsetY = -7; }
                            if (qo.band) {
                                var alpha = target.globalAlpha; target.globalAlpha *= .45;
                                if (kind === 'pixi') {
                                    if (!target._lmRemovedBand!(c.x, c.y, c.size + 10, c.oppColor ?? null)) throw new Error('F4 band veto');
                                } else {
                                    target.beginPath(); target.arc(c.x, c.y, c.size + 10, 0, Math.PI * 2); target.fillStyle = c.oppColor ?? ''; target.fill();
                                }
                                target.globalAlpha = alpha;
                            }
                            if (qo.contour) {
                                if (kind === 'pixi') {
                                    if (!target._lmRemovedContour!(c.x, c.y, c.size, 20, col)) throw new Error('F4 contour veto');
                                } else {
                                    target.beginPath(); target.arc(c.x, c.y, c.size, 0, Math.PI * 2); target.closePath();
                                    target.lineWidth = 20; target.strokeStyle = col; target.stroke();
                                }
                            } else if (kind === 'pixi') {
                                if (!target._lmRemovedBody!(c.x, c.y, c.size, col, false, c)) throw new Error('F3/F4 body veto');
                            } else {
                                if (!R.cellsColored[col]) R.preDrawCellsColors(col);
                                target.drawImage(R.cellsColored[col], c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
                            }
                            target.shadowColor = 'transparent'; target.shadowBlur = 0; target.shadowOffsetX = target.shadowOffsetY = 0;
                            if (qo.glow && c.isPlayerCell && LM.playerCellsMulti.length) { target.shadowColor = qo.glow; target.shadowBlur = 40; }
                            if (qo.video) {
                                var v = win.videoSkinPlayer!['fixture.webm'];
                                target.globalAlpha = fade;
                                var ar = v.videoWidth / v.videoHeight, sx = qo.cover ? Math.max(1, ar) : 1, sy = qo.cover ? Math.max(1, 1 / ar) : 1;
                                if (kind === 'pixi') { if (!target._lmRemovedVideoDraw!(c, v, c.x, c.y, c.size, sx, sy)) throw Error('video veto'); }
                                else {
                                    target.save(); target.beginPath(); target.arc(c.x, c.y, c.size, 0, Math.PI * 2); target.clip();
                                    target.drawImage(v, c.x - c.size * sx, c.y - c.size * sy, 2 * c.size * sx, 2 * c.size * sy); target.restore();
                                }
                            } else if (hasSkin) {
                                target.globalAlpha = fade * .7;
                                if (kind === 'pixi') {
                                    if (!target._lmRemovedSkinDraw!(c, skin, c.x, c.y, c.size)) throw new Error('F3 skin veto');
                                } else {
                                    if (qo.raw) { target.save(); target.beginPath(); target.arc(c.x, c.y, c.size, 0, Math.PI * 2); target.clip(); }
                                    target.drawImage(skin, c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
                                    if (qo.raw) target.restore();
                                }
                                if (qo.badge) {
                                    var bx = c.x - c.size * .5, by = c.y - c.size;
                                    if (kind === 'pixi') {
                                        if (!target._lmRemovedPictureDraw!(c, badge!, bx, by, c.size, c.size, 'badge')) throw new Error('F5 badge veto');
                                    } else target.drawImage(badge!, bx, by, c.size, c.size);
                                }
                            }
                            if (qo.mark) { target.globalAlpha = fade; R.drawTeammatesInd(target, c.x, c.y, c.size, c); }
                            target.restore();
                        }
                        if (kind === 'pixi') target._lmRemovedDone!();
                        if (qo.glow) window.profiles = oldProfiles;
                    }.toString() + ')(ctx,R,LM,kind,app,win,' + JSON.stringify(q) + ');}'
                })),
                ...([
                    { name: 'circle', scale: 1 },
                    { name: 'circle fractional zoom', scale: .5 },
                    { name: 'circle large zoom', scale: 2 },
                    { name: 'circle glow', scale: 1, glow: 14 },
                    { name: 'circle glow small radius', scale: 1, glow: 14, small: true },
                    { name: 'static jelly polygon', scale: .65, jelly: true },
                    { name: 'static jelly polygon zoom 2', scale: 2, jelly: true },
                    { name: 'static spike stroke', scale: 1, spikes: true },
                    { name: 'static spike stroke zoom .5', scale: .5, spikes: true },
                    { name: 'static jelly and spike stroke', scale: 1, jelly: true, spikes: true },
                    { name: 'jelly small radius', scale: 1, jelly: true, r1: 18, r2: 14 },
                    { name: 'spike minimum zoom', scale: .12, spikes: true },
                    { name: 'jelly minimum zoom', scale: .12, jelly: true },
                    { name: 'jelly width 40', scale: 1, jelly: true, width: 40 },
                    { name: 'spike width 40', scale: 1, spikes: true, width: 40 },
                    { name: 'spike ratio .8', scale: 1, spikes: true, ratio: .8 },
                    { name: 'spike ratio .03', scale: 1, spikes: true, ratio: .03 },
                    { name: 'spike depth 60', scale: 1, spikes: true, depth: 60 },
                    { name: 'spike small radius', scale: 1, spikes: true, r1: 18, r2: 14 },
                    { name: 'jelly high opacity', scale: 1, jelly: true, opaque: true },
                    { name: 'spike fractional camera', scale: .8, spikes: true, camX: .37, camY: -.42 },
                    { name: 'circle thin stroke', scale: .5, width: 2 },
                    { name: 'circle with cell shadow', scale: 1, shadow: true },
                    { name: 'circle with inherited offset glow', scale: 1, shadow: true, glow: 14 },
                    { name: 'circle dynamic danger colours', scale: 1, dynamic: true },
                    { name: 'circle with mass label', scale: 1, mass: true },
                    { name: 'jelly and spikes with mass label', scale: .65, jelly: true, spikes: true, mass: true },
                    { name: 'jelly and spikes DPR 2', scale: .5, jelly: true, spikes: true, dpr: 2 },
                    { name: 'circle glow DPR 2', scale: .5, glow: 14, dpr: 2 },
                    { name: 'circle wide glow 30', scale: 1, glow: 30, f10: true },
                    { name: 'circle wide glow 40', scale: 1, glow: 40, f10: true },
                    { name: 'circle wide glow 40 and body blur 100', scale: 1, glow: 40, shadow: true, bodyBlur: 100, f10: true },
                    { name: 'circle large radius wide glow', scale: 1, glow: 40, r1: 230, r2: 180, f10: true },
                    { name: 'circle wide glow DPR2', scale: .5, glow: 40, dpr: 2, f10: true },
                    { name: 'spikes glow 14', scale: 1, spikes: true, glow: 14, f11: true },
                    { name: 'spikes inherited offset shadow', scale: 1, spikes: true, shadow: true, f11: true },
                    { name: 'spikes override glow with body shadow', scale: 1, spikes: true, shadow: true, glow: 14, f11: true },
                    { name: 'spikes wide glow 40', scale: 1, spikes: true, glow: 40, r1: 75, r2: 45, f11: true },
                    { name: 'spikes glow DPR2', scale: .5, spikes: true, glow: 14, dpr: 2, f11: true },
                    { name: 'spikes glow fractional camera', scale: .8, spikes: true, glow: 14, camX: .37, camY: -.42, f11: true },
                    { name: 'jelly fill and outline shadows', scale: 1, jelly: true, shadow: true, r1: 70, r2: 50, f12: true },
                    { name: 'jelly outline glow only', scale: 1, jelly: true, glow: 14, f12: true },
                    { name: 'jelly and custom spikes shadow', scale: 1, jelly: true, spikes: true, shadow: true, depth: 10, ratio: .3, r1: 70, r2: 50, f12: true },
                    { name: 'jelly fill shadow and override glow', scale: 1, jelly: true, shadow: true, glow: 14, r1: 70, r2: 50, f12: true },
                    { name: 'jelly shadow DPR2', scale: .5, jelly: true, shadow: true, dpr: 2, r1: 70, r2: 50, f12: true },
                    { name: 'jelly shadow fractional camera', scale: .8, jelly: true, shadow: true, camX: .37, camY: -.42, r1: 75, r2: 55, f12: true },
                    { name: 'jelly blur 40', scale: 1, jelly: true, shadow: true, bodyBlur: 40, width: 2, r1: 38, r2: 34, f12: true },
                    { name: 'jelly blur 0 hard offset', scale: 1, jelly: true, shadow: true, bodyBlur: 0, f12: true }
                ] as Array<{
                    name: string; scale: number; dpr?: number; camX?: number; camY?: number; glow?: number; small?: boolean; jelly?: boolean; spikes?: boolean;
                    r1?: number; r2?: number; width?: number; ratio?: number; depth?: number; opaque?: boolean; shadow?: boolean; dynamic?: boolean; mass?: boolean;
                    bodyBlur?: number; f10?: boolean; f11?: boolean; f12?: boolean;
                }>).map((q): FxSpec => ({
                    name: 'native removed ' + (q.f12 ? 'F12 virus ' : q.f11 ? 'F11 virus ' : q.f10 ? 'F10 virus ' : 'F6 ') + q.name, scale: q.scale, dpr: q.dpr, camX: q.camX, camY: q.camY, layer: 3, litMin: 8,
                    map: { customSkins: false, vanillaSkins: false, ownVanillaSkin: false, jellyPhisycs: !!q.jelly, virusSpikes: !!q.spikes,
                        virusGlow: !!q.glow, showMass: !!q.mass, showCellShadows: !!q.shadow, oppColors: false, virColors: !!q.dynamic },
                    settings: { virusStrokeSize: q.width || 11, virusColor: '#33ff33', virusStrokeColor: '#2ca52c', virusGlowColor: 'rgba(30,220,90,.7)', virusGlowSize: q.glow || 0, virusSpikesSize: q.depth || 6, virusSpikesRatio: q.ratio || .46, virMassScale: 3, cellShadowColor: 'rgba(15,35,90,.65)', cellShadowBlur: q.bodyBlur ?? 15, cellShadowOffsetX: 13, cellShadowOffsetY: -7 },
                    sceneSrc: 'function(ctx,R,LM,kind,app,win){return (' + function (ctx: GlCanvas2D, R: GlRenderer, _LM: GlEnv['LM'], kind: string, app: GlEnv['application'], _win: GlWindow, qo: typeof q) {
                        var cells = [{ x: -45, y: -25, size: qo.r1 || (qo.small ? 12 : 95), alpha: qo.opaque ? .02 : .4 }, { x: 25, y: 10, size: qo.r2 || (qo.small ? 5 : 75), alpha: qo.opaque ? .05 : .6 }] as Array<{
                            x: number; y: number; size: number; alpha: number; removed?: boolean; isVirus?: boolean; targetSize?: number; startSize?: number; virMassSize?: number;
                            massCanvas?: { txtCanvas: GlCanvas }; drawMass?: () => void; lmVirusSpikePath?: (p: GlCanvas2D, x: number, y: number, r: number, w: number) => void;
                        }>;
                        cells.forEach(function (c) {
                            c.removed = c.isVirus = true; c.targetSize = c.startSize = c.size;
                            c.virMassSize = 26;
                            if (qo.mass) {
                                var cv = document.createElement('canvas'); cv.width = 90; cv.height = 40;
                                var g = cv.getContext('2d'); g.font = '700 30px sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(String(~~(c.size * c.size / 100)), 45, 31);
                                c.massCanvas = { txtCanvas: cv }; c.drawMass = function () { };
                            }
                            c.lmVirusSpikePath = function (p: GlCanvas2D, x: number, y: number, r: number, w: number) {
                                var count = Math.max(3, ~~(r * (qo.ratio || .46)) || 0), step = Math.PI * 2 / count;
                                for (var i = 0, j = step / 2; i <= Math.PI * 2 + step; j = (i += step) + step / 2) {
                                    p.lineTo(~~(x + (r - w) * Math.sin(i)), ~~(y + (r - w) * Math.cos(i)));
                                    p.lineTo(~~(x + r * Math.sin(j)), ~~(y + r * Math.cos(j)));
                                }
                            };
                        });
                        if (qo.dynamic) { app.setVirusColor = function () { return '#c80000'; }; app.setVirusStrokeColor = function () { return '#ffdc00'; }; }
                        var t = kind === 'pixi' ? R._lmPixiRemovedCtx(cells as unknown as GlPageCell[]) : ctx;
                        if (!t) throw new Error('F6 rejected');
                        cells.slice().reverse().forEach(function (c) {
                            t!.save(); t!.globalAlpha = (1 - c.alpha) * .6 * .7;
                            if (qo.shadow) { t!.shadowBlur = qo.bodyBlur ?? 15; t!.shadowColor = 'rgba(15,35,90,.65)'; t!.shadowOffsetX = 13; t!.shadowOffsetY = -7; }
                            t!.beginPath();
                            if (qo.jelly) {
                                for (var k = 0; k < 120; k++) {
                                    var theta = k * Math.PI * 2 / 120, d = c.size + (k % 2 ? -3 : 3), x = c.x + d * Math.fround(Math.sin(theta)), y = c.y + d * Math.fround(Math.cos(theta));
                                    if (k) t!.lineTo(x, y); else t!.moveTo(x, y);
                                }
                                t!.lineTo(c.x, c.y + c.size + 3);
                            } else t!.arc(c.x, c.y, c.size, 0, Math.PI * 2);
                            t!.closePath(); t!.fillStyle = qo.dynamic ? app.setVirusColor(c.size) : '#33ff33'; t!.strokeStyle = String(qo.dynamic ? app.setVirusStrokeColor(c.size) : '#2ca52c');
                            if (kind === 'pixi') { if (!t!._lmRemovedVirusFill!(c as unknown as GlPageCell)) throw new Error('F6 fill veto'); } else t!.fill();
                            t!.globalAlpha = 1 - c.alpha; t!.lineWidth = qo.width || 11;
                            if (qo.glow) { t!.shadowBlur = qo.glow; t!.shadowColor = 'rgba(30,220,90,.7)'; }
                            if (qo.spikes) { t!.beginPath(); c.lmVirusSpikePath!(t!, c.x, c.y, c.size - 2, qo.depth || 6); }
                            if (kind === 'pixi') t!._lmRemovedVirusStroke!(c as unknown as GlPageCell); else t!.stroke();
                            if (qo.mass) t!.drawImage(c.massCanvas!.txtCanvas, c.x - 45 / R.scale, c.y - 20 / R.scale, 90 / R.scale, 40 / R.scale);
                            t!.restore();
                        });
                        if (kind === 'pixi') t._lmRemovedDone!();
                    }.toString() + ')(ctx,R,LM,kind,app,win,' + JSON.stringify(q) + ');}'
                })),
                ...([
                    { name: 'hat and smoke', fx: 'Hat;Smoke' },
                    { name: 'crown and mask', fx: 'King;Mask', scale: .65 },
                    { name: 'priority within first group', fx: 'King;Hat' },
                    { name: 'first and last distinct effect', fx: 'Hat;Smoke;Heart' },
                    { name: 'hero opacity ramp up', fx: 'Hat;Hero1', sec: 12 },
                    { name: 'hero opacity ramp down', fx: 'Hero1;Heart', sec: 48 },
                    { name: 'hero zero opacity', fx: 'Hero1', sec: 0 },
                    { name: 'baby boss both masses', fx: 'BabyBoss;Smoke' },
                    { name: 'large splash and Santa hat', fx: 'Splash;SantaHat', scale: .8 },
                    { name: 'gladiator hue 90', fx: 'Gladiator;Hat', sec: 15 },
                    { name: 'gladiator hue 180 DPR2', fx: 'Gladiator;Heart', sec: 30, dpr: 2, scale: .5 },
                    { name: 'gladiator hue 270', fx: 'Gladiator;Smoke', sec: 45 },
                    { name: 'gladiator hue refresh', fx: 'Gladiator;Hat', sec: 23, refresh: true },
                    { name: 'filtered sprite reused unfiltered', fx: 'Gladiator;Hat', sec: 30, unfilter: true },
                    { name: 'unknown string draws only body', fx: 'notAnEffect' },
                    { name: 'commander red arrow and hat', fx: 'RedArrow;Hat', arrow: true },
                    { name: 'commander white arrow steady', fx: 'WhiteArrow;Smoke', arrow: true, white: true },
                    { name: 'gladiator saturated opaque no MSAA', fx: 'Gladiator;Hat', sec: 30, opaque: true, aa: false },
                    { name: 'gladiator small fade', fx: 'Gladiator;Hat', sec: 43, small: true },
                    { name: 'mutable special source refresh', fx: 'Hat;Hero1', sec: 23, mutable: true },
                    { name: 'special hat and hero shadow', fx: 'Hat;Hero1', sec: 12, glow: '#00eaff' },
                    { name: 'special crown and smoke shadow DPR2', fx: 'King;Smoke', sec: 48, glow: 'rgba(250,20,100,.7)', scale: .5, dpr: 2 },
                    { name: 'gladiator hue and shadow', fx: 'Gladiator;Hat', sec: 30, glow: '#ff2080' },
                    { name: 'gladiator hue and shadow DPR2', fx: 'Gladiator;Smoke', sec: 15, glow: '#20eaff', scale: .5, dpr: 2 }
                ] as Array<{
                    name: string; fx: string; scale?: number; dpr?: number; sec?: number; refresh?: boolean; unfilter?: boolean;
                    arrow?: boolean; white?: boolean; opaque?: boolean; aa?: boolean; small?: boolean; mutable?: boolean; glow?: string;
                }>).map((q): FxSpec => ({
                    name: 'native removed F8 ' + q.name, scale: q.scale || 1, dpr: q.dpr, layer: 3, route: true, litMin: 8,
                    map: { customSkins: true, vanillaSkins: false, ownVanillaSkin: false, glAntialias: q.aa !== false, multiBoxShadow: !!q.glow,
                        showCellShadows: false, cellContours: false, FBTracking: false, videoSkins: false, oppColors: false, teammatesInd: false },
                    sceneSrc: 'function(ctx,R,LM,kind,app,win){return (' + function (ctx: GlCanvas2D, R: GlRenderer, LM: GlEnv['LM'], kind: string, app: GlEnv['application'], win: GlWindow, qo: typeof q) {
                        var old = window.SpecialEffectPlayers, old2 = window.cimg2, old5 = window.cimg5, oldProfiles = window.profiles, effects: Record<string, string> = Object.create(null);
                        window.SpecialEffectPlayers = effects;
                        try {
                            if (qo.glow) { window.profiles = [{ color: qo.glow }]; app.selectedProfile = 0; LM.playerCellsMulti = [{} as GlPageCell]; }
                            if (qo.arrow) {
                                var arrow = document.createElement('canvas') as GlCanvas & { complete?: boolean; naturalWidth?: number; naturalHeight?: number };
                                arrow.width = 128; arrow.height = 128;
                                arrow.complete = true; arrow.naturalWidth = 128; arrow.naturalHeight = 128;
                                var ac = arrow.getContext('2d'); ac.fillStyle = 'rgba(245,30,30,.6)'; ac.beginPath(); ac.moveTo(64, 5); ac.lineTo(120, 100); ac.lineTo(10, 100); ac.closePath(); ac.fill();
                                window.cimg2 = window.cimg5 = arrow; (win as unknown as { testAnimatCells?: boolean }).testAnimatCells = !!qo.white;
                            }
                            var frameN = R._testSpecialFrame = (R._testSpecialFrame || 0) + 1;
                            R._frameSeconds = qo.refresh && kind === 'pixi' && frameN === 1 ? 8 : (qo.sec == null ? 20 : qo.sec);
                            var raw = qo.unfilter && (kind !== 'pixi' || frameN > 1) ? 'Hero;Hat' : qo.fx;
                            var cells = [{ x: -45, y: -25, size: qo.small ? 12 : 95, mass: 2000, alpha: qo.opaque ? .02 : .4 }, { x: 25, y: 10, size: qo.small ? 8 : 75, mass: 3500, alpha: qo.opaque ? .05 : .6 }] as Array<{
                                x: number; y: number; size: number; mass: number; alpha: number; targetNick?: string; nick?: string; removed?: boolean; color?: string;
                                isPlayerCell?: boolean; startSize?: number; targetSize?: number; lmPaintNormalSkinKey?: () => null;
                                drawSpecialSkin?: NonNullable<GlPageCell['drawSpecialSkin']>; drawImageSpecialSkin?: unknown; lmDrawSpecialArrow?: unknown;
                            }>;
                            var methods = window.__glbSpecialFactory(win, R, effects);
                            cells.forEach(function (c, i) {
                                c.targetNick = 'Special' + i; c.nick = ''; c.removed = true; c.color = i ? '#30baff' : '#f03075'; c.isPlayerCell = !!qo.glow && i === 0;
                                c.startSize = c.targetSize = c.size;
                                c.lmPaintNormalSkinKey = function () { return null; };
                                c.drawSpecialSkin = methods.drawSpecialSkin; c.drawImageSpecialSkin = methods.drawImageSpecialSkin; c.lmDrawSpecialArrow = methods.lmDrawSpecialArrow;
                                effects[c.targetNick] = raw;
                                // Use the real dispatcher itself to discover the selected fixture images.
                                var stack: Array<[number, string]> = [], probe = { globalAlpha: 1, filter: 'none', save: function () { stack.push([this.globalAlpha, this.filter]); }, restore: function () { var a = stack.pop()!; this.globalAlpha = a[0]; this.filter = a[1]; } };
                                c.drawSpecialSkin(probe as unknown as GlCanvas2D, c.size, function (name: string) {
                                    var wRec = win as unknown as Record<string, GlCanvas | undefined>;
                                    if (!name || wRec[name] && !qo.mutable) return;
                                    var img = wRec[name] || document.createElement('canvas'); img.width = 144; img.height = 108;
                                    var g = img.getContext('2d'); g.fillStyle = qo.mutable && kind === 'pixi' && frameN === 1 ? 'rgba(75,10,245,.75)' : 'rgba(245,120,25,.75)'; g.fillRect(4, 4, 136, 100);
                                    g.fillStyle = '#1530f0'; g.fillRect(0, 0, 70, 42); g.fillStyle = '#30ff90'; g.fillRect(80, 42, 58, 50);
                                    g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(20, 25, 100, 24);
                                    wRec[name] = img;
                                });
                            });
                            R.cellsColored = R.cellsColored || {}; app.getCachedSkin = function () { return null; };
                            var target = kind === 'pixi' ? R._lmPixiRemovedCtx(cells as unknown as GlPageCell[]) : ctx;
                            if (!target) throw Error('F8 rejected');
                            cells.slice().reverse().forEach(function (c) {
                                target!.save(); target!.globalAlpha = (1 - c.alpha!) * .6;
                                if (kind === 'pixi') { if (!target!._lmRemovedBody!(c.x, c.y, c.size, c.color!, false, c as unknown as GlPageCell)) throw Error('F8 body veto'); }
                                else { if (!R.cellsColored[c.color!]) R.preDrawCellsColors(c.color!); target!.drawImage(R.cellsColored[c.color!], c.x - c.size, c.y - c.size, c.size * 2, c.size * 2); }
                                target!.globalAlpha = 1 - c.alpha!;
                                if (qo.glow && c.isPlayerCell) { target!.shadowBlur = 40; target!.shadowColor = qo.glow; }
                                c.drawSpecialSkin!(target!, c.size);
                                target!.restore();
                            });
                            if (kind === 'pixi') target._lmRemovedDone!();
                        } finally { window.SpecialEffectPlayers = old; window.cimg2 = old2; window.cimg5 = old5; window.profiles = oldProfiles; }
                    }.toString() + ')(ctx,R,LM,kind,app,win,' + JSON.stringify(q) + ');}'
                })),
                { name: 'map border corner with glow (_lmGlslBorderShadow vs Canvas2D)', scale: 0.6, camX: 6600, camY: 6700, layer: 1, litMin: 8, map: { borderGlow: true }, scene: function (ctx, R, _LM, kind) {
                    var bCtx = kind === 'pixi' ? R._lmPixiBorderCtx(-7081, -7081, 7081, 7081, '#ff3030', 20)! : ctx;
                    R.drawMapBorders(bCtx, true, -7081, -7081, 7081, 7081, '#ff3030', 20);
                } },
                /* ---- the gate scenes of the PixiJS-only plan (#74 V1-x) on the stand-in context ---- */
                /* V1-6: the sector labels where their raster is larger than at the usual zoom (the text
                 * raster cap of the stand-in, O2) */
                { name: 'V1-6 sector labels at scale 0.6', text: true, scale: 0.6, layer: 1, scene: function (ctx, R) {
                    R.drawSectors(ctx, true, 5, 5, -7071, -7071, 7071, 7071, 'rgba(0,0,0,0)', '#e6e6e6', 6, true);
                } },
                { name: 'V1-6 sector labels and lines at scale 0.6, off centre', text: true, scale: 0.6, camX: 2828, camY: -1414, layer: 1, scene: function (ctx, R) {
                    R.drawSectors(ctx, true, 5, 5, -7071, -7071, 7071, 7071, '#6a6a6a', '#e6e6e6', 6, true);
                } },
                /* V1-8: drawFBTracking itself (the rotated gradient arrows round the own cells, layer 4 as
                 * drawMiscRings puts them over the cells) */
                { name: 'V1-8 drawFBTracking: gradient arrows round two own cells', scale: 0.35, layer: 4, scene: function (ctx, R) {
                    R.drawFBTracking(ctx, [{ x: -900, y: 300, size: 420 }, { x: 700, y: -250, size: 260 }, { x: 1800, y: 900, size: 150 }], 2600, -1400);
                } },
                { name: 'V1-8 drawFBTracking, dark theme, zoomed in', scale: 1, layer: 4, settings: { darkTheme: true, splitRangeColor: 'rgba(255,60,200,0.9)' }, scene: function (ctx, R) {
                    R.drawFBTracking(ctx, [{ x: -200, y: 80, size: 230 }, { x: 260, y: -120, size: 140 }], -900, -700);
                } },
                { name: 'Practice & Replay FX layer 3 (dashed path, goal arc + pxW text, cursor crosshair, split ring)', text: true, scale: 0.5, layer: 3, scene: function (ctx, R) {
                    var u = 1 / Math.max(R.scale || 1, 1e-4);
                    ctx.save();
                    try {
                        ctx.lineWidth = 2 * u;
                        ctx.strokeStyle = 'rgba(255,215,0,0.35)';
                        ctx.setLineDash!([10 * u, 8 * u]);
                        ctx.beginPath(); ctx.moveTo(-400, -180); ctx.lineTo(-100, -40); ctx.lineTo(220, -180); ctx.stroke();
                        ctx.setLineDash!([]);
                        ctx.strokeStyle = 'rgba(1,217,204,1)'; ctx.lineWidth = 4 * u;
                        ctx.beginPath(); ctx.arc(-100, -40, 120, 0, Math.PI * 2); ctx.stroke();
                        ctx.fillStyle = ctx.strokeStyle;
                        ctx.font = 'bold ' + (16 * u).toFixed(3) + 'px sans-serif';
                        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                        ctx.fillText('1', -100, -40);
                        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2 * u;
                        ctx.beginPath(); ctx.arc(220, 140, 9 * u, 0, Math.PI * 2); ctx.stroke();
                        ctx.beginPath(); ctx.moveTo(220 - 14 * u, 140); ctx.lineTo(220 + 14 * u, 140); ctx.moveTo(220, 140 - 14 * u); ctx.lineTo(220, 140 + 14 * u); ctx.stroke();
                        ctx.globalAlpha = 0.6; ctx.strokeStyle = '#ff9900'; ctx.lineWidth = 4 * u;
                        ctx.beginPath(); ctx.arc(-300, 160, 160, 0, Math.PI * 2); ctx.stroke();
                    } finally { ctx.restore(); }
                } },
                /* V1-17: removed-cell fades in a replay and in Expanding Land: the native removed path (O3)
                 * as in any other game, nothing through the bridge; with the replay colour filter Cell.paint
                 * sets on its context (Canvas2D filters each draw; the stand-in colours the solid ink and
                 * filters the enlarged body picture, _lmRemovedTintRgba / _lmPixiRemovedMatrix), and under
                 * Expanding Land's jelly deformation (drawLegendWorldDeformedCanvasCell translates the context) */
                ...([{ name: 'replay', replay: true, scale: 1 }, { name: 'replay, zoom 0.35', replay: true, scale: 0.35 }, { name: 'Expanding Land', el: true, scale: 1 },
                    { name: 'Expanding Land, zoom 2', el: true, scale: 2 },
                    { name: 'a replay with its grey filter and an enlarged body', replay: true, fx: 'grey', big: true, scale: 1 },
                    { name: 'a replay with its sepia filter and an enlarged body', replay: true, fx: 'sepia', big: true, scale: 1 },
                    { name: 'a replay with its hue filter, zoom 0.35', replay: true, fx: 'hue', big: true, scale: 0.35 },
                    { name: 'Expanding Land under its jelly deformation, an enlarged body', el: true, jelly: true, big: true, scale: 1 }
                ] as Array<{ name: string; scale: number; replay?: boolean; el?: boolean; fx?: string; big?: boolean; jelly?: boolean }>).map((q): FxSpec => ({
                    name: 'V1-17 native removed fades in ' + q.name, scale: q.scale, layer: 3, litMin: 8, route: true,
                    map: { customSkins: false, vanillaSkins: false, ownVanillaSkin: false, showCellShadows: false, multiBoxShadow: false, cellContours: false, teammatesInd: false, oppColors: false, jellyPhisycs: !!q.jelly },
                    sceneSrc: 'function(ctx,R,LM,kind,app,win){return (' + function (ctx: GlCanvas2D, R: GlRenderer, LM: GlEnv['LM'], kind: string, win: GlWindow, qo: typeof q) {
                        if (qo.replay) LM._isReplay = true;
                        if (qo.fx) { win.replayGreyScale = qo.fx === 'grey'; win.replaySepia = qo.fx === 'sepia'; win.replayHueRotate = qo.fx === 'hue'; }
                        if (qo.el) { LM.isLegendWorld = true; LM.serverType = 'expandingland'; R.isLegendWorldMapDeformationVisible = function () { return !!qo.jelly; }; }
                        R.cellsColored = {};
                        var s = R.scale, rows: Array<[number, number, number, number, string]> = [[-45, -20, 110, .75, '#ff3030'], [25, 10, 75, .5, '#00bbff'], [55, 30, 30, .25, '#ff3030']];
                        if (qo.big) rows.unshift([-60, 40, 170, .6, '#ffe040']);
                        var cells = rows.map(function (d): GlPageCell { return { x: d[0] / s, y: d[1] / s, size: d[2] / s, targetSize: 0, removed: true, nick: '', targetNick: 'Enemy', color: d[4], mass: 0 }; });
                        var target = kind === 'pixi' ? R._lmPixiRemovedCtx(cells) : ctx;
                        if (!target) throw new Error('fades ' + (qo.replay ? 'in a replay' : 'in Expanding Land') + ' rejected by _lmPixiRemovedCtx (O3)');
                        /* (Cell.paint: the filter of its replay branch; the jelly wrapper's translation) */
                        var css = qo.fx === 'grey' ? 'grayscale(100%)' : qo.fx === 'sepia' ? 'sepia(100%)' : qo.fx === 'hue' ? 'hue-rotate(90deg)' : '';
                        for (var i = cells.length - 1; i >= 0; i--) {
                            var c = cells[i];
                            target.save();
                            if (qo.jelly) target.translate(14 / s, -9 / s);
                            if (css) target.filter = css;
                            target.globalAlpha = rows[i][3];
                            if (kind === 'pixi') {
                                if (!target._lmRemovedBody!(c.x, c.y, c.size, c.color, false, c)) throw new Error('native body veto');
                            } else {
                                if (!R.cellsColored[c.color]) R.preDrawCellsColors(c.color);
                                target.drawImage(R.cellsColored[c.color], c.x - c.size, c.y - c.size, c.size * 2, c.size * 2);
                            }
                            target.restore();
                        }
                        if (kind === 'pixi') target._lmRemovedDone!();
                    }.toString() + ')(ctx,R,LM,kind,win,' + JSON.stringify(q) + ');}'
                }))
            ];
            for (const fc of FXS) {
                if (!selectCase(fc.name)) continue;
                const dumpDir = opt('--dump', null);
                const cfg = Object.assign({ dump: !!dumpDir }, fc);
                delete cfg.scene;
                /* (a scene that throws, as one the stand-in rejects: that case fails, the others still run) */
                let r: PixiFxRes;
                try { r = await evaluate<PixiFxRes>('__glb.pixiFxCompare(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(fc.sceneSrc || fc.scene!.toString()) + ')'); }
                catch (e: unknown) { console.log('FAIL ' + fc.name + ': ' + (e instanceof Error ? e.message : String(e)).split(/\r?\n/)[0]); pf2++; continue; }
                if (r.pngGl && dumpDir) {
                    for (const k of ['pngGl', 'pngPixi'] as const) fs.writeFileSync(path.join(dumpDir, 'pixifx' + FXS.indexOf(fc) + '-' + (k === 'pngGl' ? '2d' : 'pixi') + '.png'), Buffer.from(r[k]!.split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + fc.name + ': ' + r.why); pf2++; continue; }
                console.log('     ' + fc.name + ': ' + r.n + ' px with alpha > ' + (fc.litMin || 32) + ', ' + r.bad8 + ' differ by more than 8 (' + (100 * (r.bad8 || 0) / Math.max(1, r.n || 0)).toFixed(2) + '%), ' + r.bad32 + ' by more than 32 (' +
                    (100 * (r.bad32 || 0) / Math.max(1, r.n || 0)).toFixed(2) + '%), mean ' + (r.mean || 0).toFixed(2) + ', max ' + r.max + ', ink ' + (r.inkRatio || 0).toFixed(3) + 'x, 4x4 blocks differing by more than 24: ' + r.blocksBad + ' / ' + r.blocks + '; not drawn by the stand-in: ' + r.miss + (r.missWhy ? ' (' + r.missWhy + ')' : '') + '; 2D calls on #canvas: ' + r.ink + (r.linkFail ? '; linkFail: ' + r.linkFail : ''));
                /* shapes: Canvas2D's own antialiasing is the reference (edges may differ by a fraction of a
                 * pixel's coverage); labels: atlas rasters resampled as in the WebGL label pass */
                const okF = r.ok && witnessed(r, fc.name) && !r.linkFail && r.pixiGlError === 0 && (r.n || 0) > 0 && r.miss === 0 && (fc.fallback ? (r.ink || 0) > 0 : r.ink === 0) &&
                    (fc.text ? Math.abs((r.inkRatio || 0) - 1) < 0.08 && (r.blocksBad || 0) < (r.blocks || 0) * 0.02 : (r.bad32 || 0) < (r.n || 0) * 0.05 && Math.abs((r.inkRatio || 0) - 1) < 0.05);
                console.log((okF ? 'ok   ' : 'FAIL ') + fc.name + ': PixiJS stand-in = Canvas2D (' + (fc.text ? 'labels: ink within 8 %, under 2 % of the 4x4 blocks differ by more than 24' :
                    'alpha > ' + (fc.litMin || 32) + ': under 5 % of the pixels differ by more than 32, ink within 5 %') + '), nothing left out, ' + (fc.fallback ? 'original Canvas fallback' : 'no 2D call'));
                if (!okF) pf2++;
            }
            /* V1-2, V1-5, V1-7, V1-15, V1-16: food, overlays and cells over each other against Canvas2D, in
             * renderFrame's painter order; the food through drawFood's gate (it must stay on PixiJS) */
            const vpAt = /_lmPixiWith\((\d), 'drawViewPorts'/.exec(fxSource);
            const vpLayer = vpAt ? +vpAt[1] : 0;
            const STACK: Array<{ name: string; scale: number; camX?: number; camY?: number; food?: boolean; foodColors?: string[]; layer?: number; overAfter?: boolean;
                cells?: StackCell[]; bandsUnder?: boolean; map?: Record<string, unknown>; settings?: Record<string, unknown>; over?: (ctx: GlCanvas2D, R: GlRenderer, LM: GlEnv['LM'], kind: string, layer: number) => void }> = [
                { name: 'V1-2 single-colour food (rainbowFood off) = Canvas2D', scale: 0.35, food: true, map: { rainbowFood: false } },
                /* #211 TH-R02: Food glow is removed (owner decision 2026-12-12); a value an older theme still holds leaves the food on PixiJS */
                { name: 'TH-R02 food with a leftover Food Glow 6 (the option is removed) = Canvas2D, on PixiJS', scale: 0.35, food: true, map: { rainbowFood: false }, settings: { foodGlowSize: 6 } },
                { name: 'V1-2 single-colour food (rainbowFood off, foodColor and foodSize set), zoomed in', scale: 1.2, camX: 200, camY: 100, food: true, map: { rainbowFood: false }, settings: { foodColor: '#33ccff', foodSize: 4 } },
                { name: 'V1-15 food colours other than #rgb / #rrggbb (rgb(), names, hsl(), alpha) = Canvas2D, on PixiJS', scale: 0.35, food: true,
                    foodColors: ['rgb(255, 59, 59)', 'orange', 'hsl(200, 80%, 55%)', 'rgba(51, 255, 102, 0.6)', '#cc33ff80', 'rebeccapurple'] },
                { name: 'V1-5 sectors, virus ranges and food over each other = Canvas2D (food over the map layer)', scale: 0.35, food: true, layer: 1,
                    map: { virusColor: '#33ff33' }, over: function (ctx, R) {
                        R.drawSectors(ctx, true, 5, 5, -7071, -7071, 7071, 7071, '#6a6a6a', 'rgba(0,0,0,0)', 90, true);
                        R.drawVirusesRange(ctx, [{ x: -1500, y: -500, size: 100 }, { x: -700, y: -300, size: 110 }, { x: 900, y: 600, size: 130 }, { x: 2200, y: -900, size: 100 }]);
                    } },
                { name: 'V1-16 food with oppRings on: the opponent bubbles of the help layer under the food, the food still on PixiJS', scale: 0.35, food: true, layer: 2,
                    map: { oppRings: true, bubbleInd: true }, over: function (ctx, R) {
                        R.drawBubbleCircles(ctx, [{ x: -900, y: 200, size: 520, targetX: -400, targetY: 400, threatLevel: 2, motionConfidence: 1 },
                            { x: 1100, y: -300, size: 380, targetX: 1300, targetY: -900, threatLevel: 1, motionConfidence: 0.6 }], R.scale, 4, 0.75, '#ff4040');
                    } },
                { name: 'V1-7 debug viewport on its production layer (layer ' + vpLayer + ') = Canvas2D: over the cells (D4)', scale: 0.35, layer: vpLayer, overAfter: true,
                    cells: [{ x: 1500, y: 0, r: 420, color: '#3388ff' }, { x: -1500, y: 500, r: 380, color: '#ff3b3b' }, { x: 200, y: 900, r: 300, color: '#ffcc00' }, { x: -300, y: -900, r: 260, color: '#cc33ff' }], over: function (ctx, R, LM) {
                        LM.srvViewMinX = -1500; LM.srvViewMinY = -900; LM.srvViewMaxX = 1500; LM.srvViewMaxY = 900;
                        var real = R.ctx;
                        R.ctx = ctx;
                        try { R.drawViewPorts(ctx); } finally { R.ctx = real; }
                    } },
                /* V1-11: the opponent bands (oppColors) of overlapping cells, all in one layer under all the bodies as
                 * D5 accepts (Cell.draw draws each band right under its own body, over the earlier bodies) */
                { name: 'V1-11 opponent bands in one layer under all the bodies (D5) = Canvas2D', scale: 0.35, bandsUnder: true, map: { oppColors: true, oppRings: false },
                    cells: [{ x: -500, y: 0, r: 300, color: '#3388ff', nick: 'Opp1', opp: 'rgba(255,40,200,0.9)' }, { x: 0, y: 120, r: 380, color: '#ffcc00', nick: 'Opp2', opp: 'rgba(40,255,120,0.9)' },
                        { x: 560, y: -100, r: 420, color: '#ff3b3b', nick: 'Opp3', opp: 'rgba(80,80,255,0.9)' }] },
                /* V1-12: a cell whose colour is none, transparent, alpha 0 or no colour: Cell.draw's gradient avatar (D1) */
                { name: 'V1-12 cells without a colour: the gradient avatar (D1) = Canvas2D', scale: 0.35,
                    cells: [{ x: -1500, y: 0, r: 380, color: 'transparent', nick: 'Alpha' }, { x: -500, y: -350, r: 300, color: '', nick: 'Beta' }, { x: 500, y: 250, r: 330, color: '#NaNNaNNaN', nick: 'Gamma' },
                        { x: 1500, y: -200, r: 260, color: 'rgba(10, 20, 30, 0)' }, { x: 300, y: -800, r: 200, color: '#33aa55', nick: 'Delta' }] }
            ];
            /* (V1-12: the avatar of runtime-globals.js for the Canvas2D side) */
            const rgSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8').replace(/\r\n/g, '\n');
            const fbParts = ['_fallbackGradientCache', '_FALLBACK_GRADIENT_MAX', '_FALLBACK_GRADIENT_SIZE'].map((n) => grabVar(rgSrc, n)).concat(['_djb2Hash', '_getFallbackGradient'].map((n) => grabFn(rgSrc, n)));
            const fbOk = fbParts.every((x) => !!x);
            if (fbOk) await evaluate('window.__glbFallback = (function () {\n' + fbParts.join('\n') + '\nreturn _getFallbackGradient;\n})(); true');
            for (const st of STACK) {
                if (!selectCase(st.name)) continue;
                if (st.layer === 0) { console.log('FAIL ' + st.name + ": no _lmPixiWith(k, 'drawViewPorts') in renderFrame"); pf2++; continue; }
                if (!fbOk && (st.cells || []).length) { console.log('FAIL ' + st.name + ': _getFallbackGradient could not be cut out of runtime-globals.js'); pf2++; continue; }
                const dumpDir = opt('--dump', null);
                const cfg = Object.assign({ dump: !!dumpDir, overSrc: st.over ? st.over.toString() : undefined }, st);
                delete cfg.over;
                const r = await evaluate<PixiStackRes>('__glb.pixiStackCompare(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                if (r.pngGl && dumpDir) {
                    for (const k of ['pngGl', 'pngPixi'] as const) fs.writeFileSync(path.join(dumpDir, 'pixistack' + STACK.indexOf(st) + '-' + (k === 'pngGl' ? '2d' : 'pixi') + '.png'), Buffer.from(r[k]!.split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + st.name + ': ' + r.why); pf2++; continue; }
                const n = r.n || 0, ordN = r.ordN || 0, ordOk = r.ordOk || 0;
                console.log('     ' + st.name + ': ' + n + ' px with alpha > 32, ' + r.bad8 + ' differ by more than 8, ' + r.bad32 + ' by more than 32 (' + (100 * (r.bad32 || 0) / Math.max(1, n)).toFixed(2) + '%), max ' + r.max +
                    ', ink ' + (r.inkRatio || 0).toFixed(3) + 'x' + (st.over || st.bandsUnder ? '; where the order shows: ' + ordOk + ' / ' + ordN + ' px nearer the right order' : '') +
                    (st.food ? '; food gate ' + r.foodGate + ' (under ' + r.foodUnder + '), drawn on PixiJS ' + r.foodNative : '') + '; 2D calls on #canvas ' + r.ink + ', left out ' + r.miss);
                const okPic = !!r.ok && witnessed(r, st.name) && r.pixiGlError === 0 && n > 0 && r.miss === 0 && (r.bad32 || 0) < n * 0.05 && Math.abs((r.inkRatio || 0) - 1) < 0.05;
                console.log((okPic ? 'ok   ' : 'FAIL ') + st.name + ': PixiJS picture = Canvas2D (alpha > 32: under 5 % of the pixels differ by more than 32, ink within 5 %), nothing left out');
                const okOrd = !(st.over || st.bandsUnder) || ordN < 50 || ordOk >= ordN * 0.9;
                if (st.over || st.bandsUnder) console.log((okOrd ? 'ok   ' : 'FAIL ') + st.name + ': in Canvas2D\'s order (where the other order shows, 90 % of the pixels nearer the right one)');
                const okFood = !st.food || (!!r.foodNative && r.ink === 0);
                if (st.food) console.log((okFood ? 'ok   ' : 'FAIL ') + st.name + ': the food drawn on PixiJS, nothing through the bridge');
                if (!okPic || !okOrd || !okFood) pf2++;
            }
            /* P6: the Expanding Land land on gridGl and on the PixiJS land meshes */
            /* (no MSAA on either: gridGl has none, PixiJS's one context follows the Anti-aliasing setting) */
            for (const lc of ([{ name: 'Expanding Land land: deformed grid, sectors, border', scale: 0.08 }, { name: 'Expanding Land land, zoomed in', scale: 0.45, camX: 3000, camY: 500 },
                { name: 'Expanding Land land and debris', scale: 0.15, debris: true }] as Array<{ name: string; scale: number; camX?: number; camY?: number; debris?: boolean; map?: Record<string, unknown> }>).map((c) => Object.assign(c, { map: { glAntialias: false } })).concat(
                /* a multisampled canvas: the land's triangles through the render texture (_lmPixiGridGroup) */
                [{ name: 'Expanding Land land and debris, multisampled canvas', scale: 0.15, debris: true, map: { glAntialias: true } }])) {
                if (!selectCase(lc.name)) continue;
                const dumpDir = opt('--dump', null);
                const cfg = Object.assign({ dump: !!dumpDir }, lc);
                const r = await evaluate<PixiLandRes>('__glb.pixiLandCompare(__glbOld, __glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                if (r.pngGl && dumpDir) {
                    for (const k of ['pngGl', 'pngPixi'] as const) fs.writeFileSync(path.join(dumpDir, 'pixiland-' + lc.scale + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(r[k]!.split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + lc.name + ': ' + r.why); pf2++; continue; }
                console.log('     ' + lc.name + ': ' + r.n + ' px with alpha > 32, ' + r.bad + ' differ by more than 8 (' + (100 * (r.bad || 0) / Math.max(1, r.n || 0)).toFixed(3) + '%), max ' + r.max + ', drawn ' + JSON.stringify(r.okParts) + ', PixiJS meshes ' + JSON.stringify(r.meshes) +
                    ', render texture frames ' + r.rtFrames + (r.msaa ? ' (multisampled canvas)' : ''));
                const okL = r.ok && witnessed(r, lc.name) && r.glError === 0 && r.pixiGlError === 0 && (r.n || 0) > 0 && (r.bad || 0) < (r.n || 0) * 0.01 && ((r.rtFrames || 0) > 0) === r.msaa;
                console.log((okL ? 'ok   ' : 'FAIL ') + lc.name + ': PixiJS land = reference gridGl (alpha > 32: under 1 % of the pixels differ by more than 8)');
                if (!okL) pf2++;
            }
            pf2 += await pixiDl();
            if (selectCase('#252 WebGL2 volumetric removed virus: real 3D shader link, shaded spikes, independent shadow/glow, zero body alpha, shrink, fallbacks and context recovery')) {
                const vr3 = await evaluate<{ ok: boolean; why?: string; litOk?: boolean; zeroShadowOk?: boolean; shrinkOk?: boolean; fallbackOk?: boolean; recoveryOk?: boolean }>('__glb.pixiRemovedVirus3d(__glbNew, __glbDefaults)');
                console.log((vr3.ok ? 'ok   ' : 'FAIL ') + '#252 WebGL2 volumetric removed virus: real 3D shader link, shaded spikes, independent shadow/glow, zero body alpha, shrink, fallbacks and context recovery' +
                    (vr3.ok ? '' : ' (' + JSON.stringify(vr3) + ')'));
                if (!vr3.ok) pf2++;
            }
            if (selectCase('labels where Canvas2D has them')) pf2 += await pixiLabels();
            /* Full Map hidden copies and Teams colours on PixiJS WebGL2 and the canvas backend (TEST-GOLDENS2) */
            pf2 += await cellGoldens(evaluate);
            pf2 += await presentFaultLeft();
            if (noSelectedCases()) pf2++;
            console.log('glbatch selected cases/groups: ' + selectedCases);
            if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); pf2++; }
            console.log(pf2 ? pf2 + ' check(s) failed (--pixi)' : 'glbatch ok (--pixi)');
            return done(pf2 ? 1 : 0);
        }

        /* ---- the default mode, --fx, --labels and --dlvirus: the working copy's PixiJS renderer against
         * Canvas2D (Cell.draw's labels, the Dying Light virus picture, drawImage of the marks, drawRing,
         * the contours as Cell.draw strokes them) and against the PNG goldens of the scene cases ---- */
        let failed = 0;
        const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };
        /* the Dying Light virus picture on PixiJS against Canvas2D (--dlvirus: only this) */
        if (!FX) failed += await pixiDl();
        if (DLVIRUS) {
            if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); failed++; }
            console.log(failed ? failed + ' check(s) failed' : 'glbatch ok (--dlvirus)');
            return done(failed ? 1 : 0);
        }
        /* nick and mass of the PixiJS scene where Cell.draw's Canvas2D puts them (--labels: only these) */
        if (!FX) {
            failed += await pixiLabels();
            if (LABELS) {
                if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); failed++; }
                console.log(failed ? failed + ' check(s) failed' : 'glbatch ok (--labels)');
                return done(failed ? 1 : 0);
            }
        }
        const sceneCache = new Map<string, SceneCell[]>();
        const scene = async (n: number, seed: number): Promise<SceneCell[]> => {
            const k = n + ':' + seed;
            if (!sceneCache.has(k)) sceneCache.set(k, await buildScene(J, n, seed));
            return sceneCache.get(k)!;
        };

        /* ---- the scene cases: the PixiJS frame against its PNG golden (GOLDEN_DIR, a tile of the frame) ---- */
        const cases: Array<{ name: string; golden: string; jelly: boolean; scale?: number; camX?: number; camY?: number; map?: Record<string, unknown>; settings?: Record<string, unknown> }> = [
            { name: 'jelly on, labels on', golden: 'jelly-labels', jelly: true },
            { name: 'jelly off, labels on', golden: 'circles-labels', jelly: false },
            { name: 'jelly on, labels off', golden: 'jelly-nolabels', jelly: true, map: { noNames: true, showMass: false } },
            { name: 'jelly off, labels off', golden: 'circles-nolabels', jelly: false, map: { noNames: true, showMass: false } },
            { name: 'jelly on, transparent cells/skins/viruses, text alpha', golden: 'jelly-transparent', jelly: true,
                map: { transparentCells: true, transparentSkins: true, transparentViruses: true },
                settings: { cellsAlpha: 0.6, skinsAlpha: 0.5, virusAlpha: 0.4, textAlpha: 0.7 } },
            { name: 'jelly on, zoomed in (large labels), short mass, no strokes', golden: 'jelly-zoomed', jelly: true, scale: 1.1, camX: 300, camY: -200,
                map: { shortMass: true, namesStroke: false, massStroke: false } },
            { name: 'jelly on, hide own name/mass, hide teammates names', golden: 'jelly-hidden-labels', jelly: true, map: { hideMyName: true, hideMyMass: true, hideTeammatesNames: true } }
        ];
        const hashes: Record<string, number> = {};
        /* (--out DIR: the differences to the goldens as JSON) */
        const stats: Array<{ case: string; max: number; mean: number; differing: number; over8: number }> = [];
        for (const c of FX ? [] : cases) {
            const dumpDir = opt('--dump', null);
            const cfg = Object.assign({ scale: 0.35, dump: !!dumpDir }, c);
            const r = await evaluate<{ ok: boolean; glError: number; bodies: number; hash: number; lit: number; tileLit: number; tile: string; png: string }>(
                '__glb.pixiFrame(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(await scene(500, 777)) + ', ' + JSON.stringify(GOLDEN_TILE) + ')');
            hashes[c.golden] = r.hash;
            const got = Buffer.from(r.tile, 'base64');
            if (dumpDir) {
                fs.writeFileSync(path.join(dumpDir, 'golden-' + c.golden + '-pixi.png'), pngEncode(GOLDEN_TILE[2], GOLDEN_TILE[3], got));
                if (r.png) fs.writeFileSync(path.join(dumpDir, 'golden-' + c.golden + '-frame.png'), Buffer.from(r.png.split(',')[1], 'base64'));
            }
            check(c.name + ': drawn on PixiJS (' + r.bodies + ' GPU bodies), no GL error, the frame is not empty', r.ok && r.glError === 0 && r.bodies > 0 && r.lit > 1920 * 1080 * 0.05 && r.tileLit > GOLDEN_TILE[2] * GOLDEN_TILE[3] * 0.05);
            const d = goldenAgainst(c.name, c.golden, got, UPDATE_GOLDENS && r.ok && r.glError === 0, check);
            if (d) stats.push(Object.assign({ case: c.name }, d));
        }
        /* the labels are really drawn: labels on and off give different pictures */
        if (!FX) check('labels are drawn (labels on and off differ)', hashes['jelly-labels'] !== hashes['jelly-nolabels'] && hashes['circles-labels'] !== hashes['circles-nolabels']);
        /* Full Map hidden copies and Teams colours on PixiJS WebGL2 and the canvas backend (TEST-GOLDENS2) */
        if (!FX) failed += await cellGoldens(evaluate);
        /* teammate indicator, chat bubble and merge timer in the PixiJS label pass (_lmGlMarks, _lmGlMerge) against Canvas2D */
        for (const mc of ([{ scale: 1, jelly: true }, { scale: 0.6, jelly: false }, { scale: 1.3, jelly: true, dpr: 2 }, { scale: 1, jelly: true, textAlpha: 0.6 }, { scale: 0.6, jelly: true, noAtlas: true, textAlpha: 0.8 },
            { scale: 1, jelly: true, merge: true }, { scale: 0.6, jelly: false, merge: true, textAlpha: 0.7 }, { scale: 1.3, jelly: true, dpr: 2, merge: true }, { scale: 1, jelly: true, merge: true, noAtlas: true }] as Array<Record<string, unknown>>)) {
            const mr = await evaluate<MarksGpuRes>('__glb.marksGpu(__glbNew, __glbDefaults, ' + JSON.stringify(mc) + ')');
            const nm = 'PixiJS marks ' + JSON.stringify(mc);
            console.log('     ' + nm + ': shown px ' + mr.shown + ' (max diff to Canvas2D ' + mr.shownMax + ', mean ' + mr.shownMean.toFixed(3) + ', >4: ' + mr.over4 + '), covered px ' + mr.covered +
                ' (changed ' + mr.coveredDiff + '), changed outside the marks ' + mr.outside);
            check(nm + ': drawn by the label pass, no GL error', mr.ok && mr.marked && mr.glError === 0 && mr.shown > 1000);
            check(nm + ': the later cell covers them (no pixel changed there), nothing else changed', mr.covered > 100 && mr.coveredDiff === 0 && mr.outside === 0);
            check(nm + ': the same pixels as Canvas2D drawing them (max channel diff <= 4)', mr.over4 === 0);
        }
        /* the selected-cell ring on the stand-in context over the cells against Canvas2D drawRing */
        for (const rc of [{ scale: 1, jelly: true }, { scale: 0.45, jelly: false }, { scale: 1.6, jelly: true, dpr: 2 }, { scale: 1, jelly: true, size: 16 }]) {
            const rr = await evaluate<RingGpuRes>('__glb.ringGpu(__glbNew, __glbDefaults, ' + JSON.stringify(rc) + ')');
            const nm = 'PixiJS selected ring ' + JSON.stringify(rc);
            console.log('     ' + nm + ': ring px ' + rr.band + ' (max diff to Canvas2D ' + rr.bandMax + ', >2: ' + rr.bandOver2 + '), edge px ' + rr.edge + ' (max ' + rr.edgeMax + ', mean ' + rr.edgeMean.toFixed(2) + '), changed elsewhere ' + rr.outside +
                ', 2D calls on #canvas ' + rr.ink + ', left out ' + rr.miss);
            check(nm + ': drawn, no GL error, nothing through the bridge or left out', rr.ok && rr.drawn && rr.glError === 0 && rr.band > 200 && rr.ink === 0 && rr.miss === 0);
            check(nm + ': the same pixels as Canvas2D drawRing inside the ring (max channel diff <= 2), nothing else changed', rr.bandOver2 === 0 && rr.outside === 0);
            check(nm + ': antialiased edges as Canvas2D (max channel diff <= 48, mean <= 10)', rr.edgeMax <= 48 && rr.edgeMean <= 10);
        }
        /* FB badge, special effect and multibox ring in the PixiJS label pass (_lmGlMarks 0, _lmGlRingOne) */
        for (const fc of [{ scale: 0.8, jelly: true }, { scale: 0.6, jelly: false }, { scale: 0.6, jelly: true, dpr: 2 }, { scale: 0.8, jelly: true, skinAlpha: 0.6 }]) {
            const fr = await evaluate<FgGpuRes>('__glb.fgGpu(__glbNew, __glbDefaults, ' + JSON.stringify(fc) + ')');
            const nm = 'PixiJS badge + effect ' + JSON.stringify(fc);
            console.log('     ' + nm + ': shown px ' + fr.shown + ' (max diff to Canvas2D ' + fr.shownMax + ', mean ' + fr.shownMean.toFixed(3) + ', >4: ' + fr.over4 + '), covered px ' + fr.covered +
                ' (changed ' + fr.coveredDiff + '), ring px ' + fr.ringPx + ' (changed ' + fr.ringDiff + '), changed outside them ' + fr.outside);
            check(nm + ': drawn by the label pass, no GL error', fr.ok && fr.done && !fr.ring && fr.glError === 0 && fr.shown > 1000);
            check(nm + ': the later cell covers them, no retired own-cell ring or changes elsewhere', fr.covered > 100 && fr.coveredDiff === 0 && fr.ringPx === 0 && fr.ringDiff === 0 && fr.outside === 0);
            check(nm + ': the same pixels as Canvas2D drawing them (max channel diff <= 4)', fr.over4 === 0);
        }
        /* cell contours of the PixiJS scene against Canvas2D stroking them as Cell.draw does */
        for (const cc of ([{ scale: 1, jelly: true }, { scale: 1, jelly: false }, { scale: 0.55, jelly: true, dpr: 2 }, { scale: 1.4, jelly: false, dpr: 2 },
            { scale: 1, jelly: true, alpha: 0.6 }, { scale: 0.8, jelly: false, alpha: 0.5 }, { scale: 1, jelly: true, labels: true }, { scale: 1, jelly: false, labels: true },
            { scale: 1, jelly: true, fill: true }, { scale: 0.55, jelly: true, fill: true, dpr: 2 }, { scale: 1, jelly: true, fill: true, alpha: 0.6 },
            /* contours off, jelly off: the circle shader's edge (body and skin) over one pixel as Canvas2D's */
            { scale: 1, jelly: false, fill: true }, { scale: 2.2, jelly: false, fill: true }, { scale: 0.55, jelly: false, fill: true, dpr: 2 }] as Array<{
            scale: number; jelly: boolean; dpr?: number; alpha?: number; labels?: boolean; fill?: boolean;
        }>)) {
            const cr = await evaluate<ContoursGpuRes>('__glb.contoursGpu(__glbNew, __glbDefaults, ' + JSON.stringify(cc) + ')');
            const nm = 'PixiJS contours ' + JSON.stringify(cc);
            if (cc.labels) {
                console.log('     ' + nm + ': nick pixels of the earlier cell seen through the later one ' + cr.labelPx);
                check(nm + ': drawn, no GL error, the nick of the earlier cell shows through the empty inside of the later one', cr.ok && cr.glError === 0 && cr.labelPx > 100);
                continue;
            }
            const a = cc.alpha || 1, want = [51, 136, 255].map((v) => Math.round(v * a)).concat([Math.round(255 * a)]);
            console.log('     ' + nm + ': px ' + cr.strict + ' (max diff to Canvas2D ' + cr.strictMax + ', >2: ' + cr.over2 + '), skin px ' + cr.skin + ' (mean ' + cr.skinMean.toFixed(2) + ', >24: ' + cr.skinOver24 +
                '), edge px ' + cr.edge + ' (max ' + cr.edgeMax + ', mean ' + cr.edgeMean.toFixed(2) + '), skin border rim px left out ' + cr.rim + ', ring seen through ' + cr.hollow);
            check(nm + ': drawn, no GL error', cr.ok && cr.glError === 0 && cr.strict > 100000);
            check(nm + ': the same pixels as Canvas2D (rings, empty insides, cells seen through; max channel diff <= 2)', cr.over2 === 0);
            check(nm + ': skins over the rings as Canvas2D (mean diff <= 3, < 1% over 24)', cr.skinMean <= 3 && cr.skinOver24 < cr.skin * 0.01);
            check(nm + ': antialiased edges as Canvas2D (mean diff <= 16)', cr.edgeMean <= 16);
            if (cc.fill) continue;
            check(nm + ': the earlier cell shows through the empty inside of the later one', cr.hollow.split(',').every((v, k) => Math.abs(+v - want[k]) <= 2));
        }
        /* --fx: only the marks / timer / ring / contour checks above (a few seconds) */
        if (FX) {
            if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); failed++; }
            if (failed) { console.log(failed + ' check(s) failed'); return done(1); }
            console.log('glbatch ok (--fx: PixiJS marks, FB badge / effects, merge timer, selected ring and cell contours against Canvas2D only)');
            return done(0);
        }
        /* the label atlas of the PixiJS renderer (its banks are PixiJS texture arrays) */
        const au = await evaluate<AtlasUploadsRes>('__glb.atlasUploads(__glbNew, __glbDefaults)');
        console.log('     label atlas: ' + au.inAtlas + '/' + au.labels + ' labels in the atlas, texels differing from their own texture ' + au.differing + ' (max ' + au.max + '), canvas reads by texSubImage3D ' + au.canvasReads + (au.stagedOwn != null ? '; half of them made in the text pass (staged), a staged label without a slot in its own texture: ' + au.stagedOwn : ''));
        check('label atlas: every label in the atlas, the same texels as its own texture, no GL error', au.inAtlas === au.labels && au.differing === 0 && au.glError === 0);
        const capOld = await evaluate<AtlasCapRes | null>('__glb.atlasCapacity(__glbNew, __glbDefaults, 16)');
        const cap = await evaluate<AtlasCapRes | null>('__glb.atlasCapacity(__glbNew, __glbDefaults, 0)');
        if (cap) {
            console.log('     dense labels: ' + cap.labels + ' labels, ' + cap.own + ' with their own texture, ' + cap.pages + ' pages used (' + cap.layers + ' allocated, limit ' + cap.maxPages + '), ' + (cap.texels / 2097152).toFixed(1) + ' pages of label texels' +
                (capOld ? '; held to 16 pages: ' + capOld.own + ' with their own texture' : ''));
            check('label atlas: a dense world\'s labels all get a slot (more than 16 pages, within the memory budget), no GL error',
                cap.own === 0 && cap.pages > 16 && cap.layers <= cap.maxPages && cap.glError === 0);
        }
        if (au.adoptFallback !== undefined) {
            console.log('     full atlas: a new label kept its own texture ' + au.adoptFallback + ', moved into the atlas once slots were freed ' + au.adopted + ', texels differing ' + au.adoptDiffering);
            check('label atlas full: the label keeps its own texture, then goes into a freed slot with the same texels', !!(au.adoptFallback && au.adopted && au.adoptDiffering === 0 && au.glError === 0));
        }
        check('label atlas: no texSubImage3D from a canvas (a GPU wait per label)', au.canvasReads === 0);
        /* the virus colour of the Theme tab in every format it accepts (and Canvas2D draws): the cell
         * shaders read only #rgb and #rrggbb once and drew the others grey */
        const VCOLS: Array<[string, number[]]> = [['green', [0, 128, 0]], ['#00ff00ff', [0, 255, 0]], ['rgb(0, 255, 0)', [0, 255, 0]], ['rgba(0,200,0,1)', [0, 200, 0]], ['#0f0', [0, 255, 0]], ['#33ff33', [51, 255, 51]]];
        for (const jelly of [false, true]) {
            for (const [col, want] of VCOLS) {
                const cfg = { scale: 1, jelly: jelly, map: { virColors: false, virusGlow: false, transparentViruses: false }, settings: { virusColor: col, virusStrokeColor: col } };
                const nw = await evaluate<PixelRes>('__glb.virusPixel(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                const near = nw.px.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= 3);
                console.log('     virus colour ' + col + ', jelly ' + (jelly ? 'on' : 'off') + ': body ' + nw.px.join(','));
                check('jelly ' + (jelly ? 'on' : 'off') + ': a virus coloured ' + col + ' is drawn in that colour on PixiJS', nw.ok && nw.glError === 0 && near);
            }
        }
        /* "Simplified cell colors" (setting oneColoredSpectator): another player's cell seen through
         * another connection in the food colour, jelly on and off; the main connection's cells, a
         * unit's own cells, viruses, teammates and Teams keep their colour, and the cell's colour is
         * not changed */
        const FOODC = [0x50, 0x00, 0xff], REDC = [255, 59, 59], VIRC = [0x33, 0xff, 0x33], OWNC = [0x01, 0xd9, 0xcc];
        const SCOL: Array<[string, boolean, string, { color?: string; spectator?: number; isVirus?: boolean; targetNick?: string; isPlayerCell?: boolean; isPlayerCellMulti?: boolean }, number[]]> = [
            ['another player\'s cell of a unit', true, ':ffa', { spectator: 2, targetNick: 'Foe' }, FOODC],
            ['another player\'s cell of a Full Map tile', true, ':ffa', { spectator: 17 }, FOODC],
            ['the main connection\'s cell', true, ':ffa', { spectator: 0, targetNick: 'Foe' }, REDC],
            ['a unit\'s own cell (my custom colour)', true, ':ffa', { spectator: 2, isPlayerCell: true, isPlayerCellMulti: true }, OWNC],
            ['a virus of a unit', true, ':ffa', { spectator: 2, isVirus: true, color: '#33ff33' }, VIRC],
            ['a teammate of a unit', true, ':ffa', { spectator: 2, targetNick: 'Mate' }, REDC],
            ['another player\'s cell of a unit in Teams', true, ':teams', { spectator: 2, targetNick: 'Foe' }, REDC],
            ['another player\'s cell of a unit, setting off', false, ':ffa', { spectator: 2, targetNick: 'Foe' }, REDC]
        ];
        for (const jelly of [false, true]) {
            for (const [nm0, on, mode, cl, want] of SCOL) {
                const cfg = { scale: 1, jelly: jelly, mode: mode, cell: cl, mates: ['Mate'],
                    map: { oneColoredSpectator: on, noNames: true, showMass: false, virColors: false, virusGlow: false, transparentViruses: false, transparentCells: false, customSkins: false },
                    settings: { foodColor: '#5000ff', virusColor: '#33ff33', virusStrokeColor: '#33ff33' } };
                const r = await evaluate<PixelRes>('__glb.cellPixel(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                const near = r.px.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= 3);
                check('jelly ' + (jelly ? 'on' : 'off') + ', simplified cell colours ' + (on ? 'on' : 'off') + ': ' + nm0 + ' drawn ' + JSON.stringify(want) + ' on PixiJS, its colour unchanged',
                    r.ok && r.glError === 0 && near && r.color === (cl.color || '#ff3b3b'));
                if (!near) console.log('     got ' + r.px.join(','));
            }
        }
        /* #292 CFG-06: translucent and tinted body colours render with matching RGB & alpha on PixiJS (Classic and Jelly) */
        const TCOLS: Array<[string, number, number, string, number[], number]> = [
            ['#33669980', 50, 0, '#33669980', [140, 178, 217], 0.502],
            ['rgba(51, 102, 153, 0.5)', 50, 0, 'rgba(51, 102, 153, 0.5)', [140, 178, 217], 0.5],
            ['rgb(51 102 153 / 50%)', 50, 0, 'rgb(51 102 153 / 50%)', [140, 178, 217], 0.5],
            ['steelblue', 50, 0, 'steelblue', [161, 193, 219], 1],
            ['#4682b4 (steelblue hex)', 50, 0, '#4682b4', [161, 193, 219], 1],
            ['#000000', 0, 0, '#000000', [0, 0, 0], 1]
        ];
        for (const jelly of [false, true]) {
            for (const [nm0, br, sat, rawCol, wantRgb, wantA] of TCOLS) {
                const cfg = { scale: 1, jelly: jelly, mode: ':ffa', cell: { color: rawCol, spectator: 0, targetNick: 'Foe' },
                    map: { noColors: false, oneColoredSpectator: false, noNames: true, showMass: false, virColors: false, virusGlow: false, transparentViruses: false, transparentCells: false, customSkins: false },
                    settings: { cellBrightness: br, cellSaturation: sat } };
                const r = await evaluate<PixelRes>('__glb.cellPixel(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                /* Over transparent GL canvas background, premultiplied pixel = wantRgb * wantA */
                const expR = wantRgb.map((c) => Math.round(c * wantA));
                const near = expR.every((v, i) => Math.abs(r.px[i] - v) <= 5) && Math.abs(r.px[3] - Math.round(255 * wantA)) <= 5;
                check('#292 CFG-06 jelly ' + (jelly ? 'on' : 'off') + ', body colour ' + nm0 + ' (br=' + br + '): RGB+alpha matches Canvas2D on PixiJS',
                    r.ok && r.glError === 0 && near);
                if (!near) console.log('     got=' + r.px.join(',') + ' want=' + expR.concat(Math.round(255 * wantA)).join(','));
            }
        }
        const su = await evaluate<SkinUploadsRes>('__glb.skinUploads(__glbOld, __glbNew, __glbDefaults)');
        console.log('     skin layers (PixiJS against the reference ' + refName + ' on WebGL): ' + su.uploadedNew + '/' + su.skins + ' uploaded (reference ' + su.uploadedOld + '), texels differing from the reference ' + su.differing + ' (max ' + su.max + ', ' +
            su.partial + ' semi-transparent texels) [' + su.perSkin.join(' ') + '], uploads from a CPU canvas: reference ' + su.cpuReadsOld + ', now ' + su.cpuReadsNew +
            ', texSubImage3D from a canvas now ' + su.canvasReads3DNew);
        check('skin layers: every skin uploaded, the same texels as the reference upload, no GL error', su.uploadedNew === su.skins && su.uploadedOld === su.skins && su.differing === 0 && su.glError === 0);
        check('skin layers: no upload from a CPU canvas and no texSubImage3D from a canvas (a GPU wait of 20-70 ms per new skin)', su.cpuReadsNew === 0 && su.canvasReads3DNew === 0);
        const sw = su.sweep;
        console.log('     GPU skin upload on the PixiJS skin context, every colour value at every alpha: texels differing from the canvas upload ' + sw.differing + ' (max ' + sw.max + '), GL state kept ' + sw.stateKept +
            (sw.stateKept ? '' : ' (' + sw.state.join(' -> ') + ')'));
        check('GPU skin upload: the same texels as texSubImage3D from the canvas for every premultiplied value, GL state as before, no GL error',
            sw.available && sw.differing === 0 && sw.stateKept && sw.glError === 0);
        console.log('     GPU skin upload into a layer that cannot be drawn into: ' + JSON.stringify(sw.incomplete));
        check('GPU skin upload: a layer that cannot be drawn into gives false (the canvas upload runs), GL state as before; the real layers still go on the GPU',
            !!sw.incomplete && sw.incomplete.result === false && sw.incomplete.stateKept && sw.incomplete.realAgain === true);
        if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); failed++; }
        const outDir = opt('--out', null);
        if (outDir) fs.writeFileSync(path.join(outDir, 'glbatch-diff.json'), JSON.stringify(stats, null, 2));

        if (failed) { console.log(failed + ' check(s) failed'); return done(1); }
        console.log('glbatch ok');
        return done(0);
    } catch (e: unknown) {
        const err = e as { stack?: unknown };
        console.log('glbatch error:', (err && err.stack) || e);
        return done(1);
    }
}

const api = { rendererFactory, findChrome, pageLib, cellGoldens };
Object.assign(module.exports, api);

if (require.main === module) main();
export = api;
