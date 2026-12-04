/* Cell colours from the server to the screen, with real code cut out of ogario/ogario.v4.js.
 *
 * Node part: the real handleMessage / updateCells / flushCellsData run in a vm and are fed
 * agar.io world updates (opcode 16). A record without colour keeps the known colour, a new cell
 * without colour has none (the renderers draw their neutral fallback, never black), a later
 * colour is applied, server black (0,0,0) stays black, channels below 16 are padded, a cut
 * packet changes no colour. Multibox with the unit far away: the parser hides no main cell. Battle
 * Royale follows the same rules.
 *
 * Headless Chrome part (skipped without Chrome): the real window.drawRender (WebGL batch) and
 * the real cell.draw (Canvas2D), jelly on and off. A string that is no colour ('#f80ff',
 * '#NaNNaNNaN') is drawn with the same neutral fallback by both renderers (Canvas2D filled it
 * with its default black and cached that disc), real black stays black, a valid colour is
 * the same in both. The whole cell draw runs (labels, rings, skins). An own multibox unit's cells
 * keep my custom colour whatever unit has the focus. A skin that is loading, failed (also by CORS
 * or decoding), dropped from the cache, a video not started or an animated skin still loading
 * shows the cell's colour in both renderers; a ready skin, an animated skin's second picture and a
 * skin the GPU cannot take show the skin. Each cell's draw leaves the drawing state (save depth,
 * clip, alpha, composite, filter, colours, lines, shadow, transform) as it found it after skins,
 * shadows, rings, contours and labels, so the next cell looks as when drawn alone.
 * FM-C07 T12 (#112, end of this file): one Full Map scene resolved by the real hide step and looks
 * (lib/mbplayers.js) drawn by WebGL, Canvas2D and PixiJS (the vendored bundle), jelly and skins on and
 * off: the same body colour, place and drawn copies in all three; no renderer reads look state.
 * node developers/tests/cellcolors.js [ogario.v4.js] */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import os = require('os');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
import offline = require('./lib/offline');
import glbatch = require('./glbatch');
import MB = require('./lib/mbplayers');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { spawn } = cp;
const { rendererFactory, findChrome } = glbatch;

interface LookEntry {
    k: string;
    c: string;
    f?: boolean;
    l?: unknown;
    r?: number;
}
interface SimCell {
    id: number;
    x: number;
    y: number;
    size: number;
    targetSize?: number;
    targetX?: number;
    targetY?: number;
    color: string | null;
    rawServerColor?: string | null;
    _lmServerColor?: string | null;
    _lmRawColor?: string | null;
    _lmSrvName?: string;
    _lmSrvSkin?: string;
    _lmProfileSkin?: boolean;
    _lmOwner?: unknown;
    _lmRawId?: number;
    _lmMbLook?: string;
    _lmMbLookE?: LookEntry;
    _playerIdx?: number;
    isFood?: boolean;
    isVirus?: boolean;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
    spectator?: number;
    targetNick: string;
    nick?: string;
    skin: string | null;
    invisible?: boolean;
    removed?: boolean;
    removeCell(): void;
}
interface CellRec {
    id: number;
    x?: number;
    y?: number;
    size?: number;
    color?: [number, number, number];
    skin?: string | null;
    name?: string | null;
    food?: boolean;
    virus?: boolean;
    ejected?: boolean;
    acc?: number;
}
interface MainParser {
    serverType: string;
    isLegendWorld: boolean;
    connectionIntegrity: boolean;
    integrity: boolean;
    gameMode: string;
    playerNick: string;
    leaderboard: unknown[];
    fbOnline: unknown[];
    cells: SimCell[];
    food: SimCell[];
    viruses: SimCell[];
    removedCells: SimCell[];
    playerCells: SimCell[];
    playerCellIDs: number[];
    indexedCells: Record<number, SimCell>;
    cellcolors: Record<string, string>;
    playerCellsMulti: SimCell[];
    multiBoxPlayerExists: boolean;
    vector: number[][];
    vnr: number;
    play: boolean;
    time: number;
    mapEvent: Record<string, unknown>;
    decayInfo: Record<string, unknown>;
    _colorByRawMap: unknown;
    _colorByRawNick?: unknown;
    _connectSeq: number;
    camMinMultiX?: number;
    camMinMultiY?: number;
    camMaxMultiX?: number;
    camMaxMultiY?: number;
    handleMessage(dv: DataView): void;
    flushCellsData(preserveMapGeometry?: boolean): void;
    _lmClearOwned(): void;
    _lmOwnColorsRestore?: () => void;
}
interface MinimapCellCtor {
    new (id: number, nick: string, disp: string, col: string): { setColor(a: string | undefined, b: string | undefined): void };
}
interface MateLookCell {
    isVirus?: boolean;
    color: string;
    _lmRawColor?: string;
    _lmServerColor?: string;
    _lmSrvName?: string;
    _lmGen: number;
    spectator: number;
    _lmMbLook?: string;
    _lmMbLookE?: LookEntry;
    _lmMbLookT?: number;
    x?: number;
    y?: number;
    size?: number;
    targetSize?: number;
}
interface MainVmCtx {
    console: { log: () => void; warn: () => void; error: (...a: unknown[]) => void };
    errors: string[];
    Math: Math;
    Date: DateConstructor;
    JSON: JSON;
    Object: ObjectConstructor;
    Array: ArrayConstructor;
    Map: MapConstructor;
    Set: SetConstructor;
    Number: NumberConstructor;
    String: StringConstructor;
    Boolean: BooleanConstructor;
    Uint8Array: Uint8ArrayConstructor;
    DataView: DataViewConstructor;
    ArrayBuffer: ArrayBufferConstructor;
    TextDecoder: typeof TextDecoder;
    RangeError: RangeErrorConstructor;
    Error: ErrorConstructor;
    isFinite: typeof isFinite;
    escape: (s: string) => string;
    unescape: (s: string) => string;
    decodeURIComponent: typeof decodeURIComponent;
    encodeURIComponent: typeof encodeURIComponent;
    parseInt: typeof parseInt;
    parseFloat: typeof parseFloat;
    Infinity: number;
    NaN: number;
    undefined: undefined;
    performance: typeof performance;
    setTimeout: typeof setTimeout;
    clearTimeout: typeof clearTimeout;
    window?: MainVmCtx;
    LMEvents?: { _has: () => boolean; emit: () => void; on: () => void; off: () => void };
    buffer?: { Buffer: (ab: ArrayBufferLike) => Buffer };
    defaultmapsettings: Record<string, unknown>;
    defaultSettings?: { miniMapTeammatesColor: string };
    $?: () => { val: () => string };
    application: { teamPlayers: unknown[]; customSkinsMap: Record<string, unknown>; deaths: number; selectedProfile: number; [k: string]: unknown };
    drawRender: Record<string, () => void>;
    userBots: { startedBots: boolean };
    profiles: Array<{ nick: string; color: string }>;
    spects: unknown[] | undefined;
    document: { createElement: () => { getContext: () => null } };
    ogarbasicassembly: (this: SimCell, id: number, x: number, y: number, size: number, color: string | null, isFood: boolean, isVirus: boolean) => void;
    legendmod?: MainParser;
    LM?: MainParser;
    __h: MainParser | null;
    __env?: Record<string | symbol, unknown>;
    minimapCell?: MinimapCellCtor;
    lmMbTeamRecolour?: (...args: unknown[]) => unknown;
    lmMbShareLook?: (a: MateLookCell, b: MateLookCell) => void;
    lmMbLookOf?: (s: number, gen: number, raw: string, name: string) => LookEntry | undefined;
    _lmMbLookSet?: (o: MateLookCell, force?: boolean) => void;
    lmMbLooksReset?: () => void;
    lmTimeAlive?: () => void;
}
interface CcDrawConfig {
    gl?: boolean;
    jelly?: boolean;
    play?: boolean;
    mode?: string;
    focus?: number;
    skin?: string;
    own?: { color?: string };
    profiles?: Array<{ nick: string; color: string }>;
    mates?: string[];
    map?: Record<string, unknown>;
    settings?: Record<string, unknown>;
    cells: Array<Record<string, unknown>>;
    at?: [number, number];
    at2?: [number, number];
    /* the gradient avatar of this name is on the GPU already (its upload is asynchronous) */
    avatar?: string | number;
    /* (FM-C07 T12) the canvas size (200 x 200), more points read (pxs), magenta pixels counted (mag) */
    w?: number;
    h?: number;
    pts?: Array<[number, number]>;
    mag?: boolean;
}
interface CcDrawResult {
    gl: boolean;
    why: string;
    px: number[];
    px2: number[] | null;
    keys: string[];
    colors: string[];
    leaks: string[];
    errors: string[];
    depth: [number, number];
    clipFree: boolean;
    pxs?: number[][];
    mag?: number;
}
interface CcCanvas2D {
    globalAlpha: number;
    globalCompositeOperation: string;
    filter: string;
    fillStyle: string;
    strokeStyle: string;
    lineWidth: number;
    lineJoin: string;
    shadowBlur: number;
    shadowColor: string;
    shadowOffsetX: number;
    shadowOffsetY: number;
    save(): void;
    restore(): void;
    getTransform(): { a: number; b: number; c: number; d: number; e: number; f: number };
    setTransform(a: number | unknown, b?: number, c?: number, d?: number, e?: number, f?: number): void;
    translate(x: number, y: number): void;
    fillRect(x: number, y: number, w: number, h: number): void;
    getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray };
}
interface CcCanvas {
    width: number;
    height: number;
    _failed?: boolean;
    getContext(kind: '2d'): CcCanvas2D;
}
interface CcImg {
    _failed?: boolean;
}
interface CcGl {
    FRAMEBUFFER: number;
    COLOR_BUFFER_BIT: number;
    DEPTH_BUFFER_BIT: number;
    TEXTURE_2D_ARRAY: number;
    RGBA: number;
    UNSIGNED_BYTE: number;
    BLEND: number;
    SRC_ALPHA: number;
    ONE_MINUS_SRC_ALPHA: number;
    ONE: number;
    viewport(x: number, y: number, w: number, h: number): void;
    clearColor(r: number, g: number, b: number, a: number): void;
    depthMask(f: boolean): void;
    clear(mask: number): void;
    enable(cap: number): void;
    blendFuncSeparate(a: number, b: number, c: number, d: number): void;
    bindTexture(t: number, tex: unknown): void;
    texSubImage3D(t: number, lvl: number, x: number, y: number, z: number, w: number, h: number, d: number, fmt: number, typ: number, src: CcCanvas): void;
    bindFramebuffer(t: number, fb: unknown): void;
    readPixels(x: number, y: number, w: number, h: number, fmt: number, typ: number, dst: Uint8Array): void;
}
interface CcRenderer {
    gl: CcGl | null;
    glCanvas: CcCanvas;
    overlayCanvas: CcCanvas;
    overlayCtx: CcCanvas2D;
    canvasWidth: number;
    canvasHeight: number;
    scale: number;
    camX: number;
    camY: number;
    _skinHalf: boolean;
    _jellyFrameId?: number;
    _lmGlPass?: unknown;
    _lmGlFallback?: string;
    _foregroundCtx: CcCanvas2D | null;
    cellsColored?: Record<string, unknown>;
    glSkinTexSize?: number;
    glSkinArray?: unknown;
    glSkinMap?: Record<string, number>;
    initWebGL(): void;
    canUseWebGLScene(cells: unknown[]): boolean;
    drawWebGLCellBatch(cells: unknown[]): boolean;
    /* the PixiJS scene (render-pixi-*.js; FM-C07 T12) */
    canvas?: CcCanvas;
    dpr?: number;
    _glSkinFrame?: number;
    _lmPixi?: { state: string; err?: string; renderer: { gl: CcGl; resetState(): void; destroy(): void } } | null;
    _lmPixiSetCanvas?(): boolean;
    _lmPixiStart?(): Promise<void>;
    _lmPixiFrameStart?(): void;
    _lmPixiPresent?(): void;
    _lmSkinGl?(): CcGl | null;
    drawPixiCellScene?(cells: unknown[]): boolean;
}
interface CcCellObj {
    id: number; x: number; y: number; size: number; color: string; isPlayerCell: boolean; isPlayerCellMulti: boolean; spectator: number;
    _jellyFrameId: number; _webglRendered: boolean; draw(ctx: CcCanvas2D, flag: boolean): void;
}
interface CcPageEnv {
    window: {
        navigator: { deviceMemory: number };
        devicePixelRatio: number;
        legendmod5: Record<string, unknown>;
        legendmod?: unknown;
        multiboxPlayerEnabled?: number;
        fullSpectator?: boolean;
        clientProfiler?: unknown;
        teammatenicks?: string[];
        _lmTeammateNickSet?: Set<string>;
        videoSkinPlayer?: Record<string, unknown>;
        drawRender?: CcRenderer;
        PIXI?: unknown;
    };
    LM: {
        cells: unknown[];
        playerCells: unknown[];
        playerCellsMulti: unknown[];
        play: boolean;
        showCustomSkins: boolean;
        gameMode: string;
        hideSmallBots: boolean;
        multiBoxPlayerExists: boolean;
        removedCells: unknown[];
        sortCells: boolean;
        indexedCells: Record<string, unknown>;
        selected: unknown;
    };
    application: {
        gameMode: string;
        customSkinsMap: Record<string, string>;
        customSkinsCache: Record<string, CcCanvas | CcImg>;
        loadSkin: () => void;
        _lmTouchSkin: () => void;
        setAutoHideCellInfo: () => boolean;
        getCustomSkin: () => null;
        customSkinKey: (nick: string) => string | null;
        setVirusColor: () => unknown;
        setVirusStrokeColor: () => unknown;
        playSound: () => void;
        selectedProfile: number;
        selectedOldProfile: number;
    };
    defaultSettings: Record<string, unknown>;
    defaultmapsettings: Record<string, unknown>;
    ogarcopythelb: Record<string, unknown>;
    ogario: { viewScale: number };
    profiles?: Array<{ nick: string; color: string }>;
    drawRender?: CcRenderer;
}
interface CdpMsg {
    id?: number;
    method?: string;
    error?: { message: string };
    result?: { result?: { value: unknown }; exceptionDetails?: { exception?: { description?: string }; text?: string } };
}
interface SpectCell {
    id: number;
    x: number;
    y: number;
    size: number;
    targetSize?: number;
    color: string | null;
    _lmSrvName?: string;
    _lmSrvSkin?: string;
    _lmProfileSkin?: boolean;
    _lmOwner?: unknown;
    _lmRawId?: number;
    _lmRawColor?: string;
    targetNick: string;
    skin: string;
    removed?: boolean;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
    spectator?: number;
    removeCell(): void;
}
interface SpectInst {
    number: number;
    playerCellIDs: number[];
    time: number;
    _lmFeedOk?: () => boolean;
    updateCells(pkt: Buffer, off: number): void;
    newID(raw: number): number;
    _lmRefreshProfileSkin(): void;
    _lmOwnClear(keep?: boolean): void;
    _lmAdoptOwn(c: SpectCell): void;
    _lmOwnDrop(c: SpectCell): void;
    getOwnPlayerCells(): SpectCell[];
}
interface SpectVmCtx {
    console: { log(): void; warn(): void; error(): void };
    Date: DateConstructor;
    Math: Math;
    JSON: JSON;
    Buffer: BufferConstructor;
    Map: MapConstructor;
    Set: SetConstructor;
    Array: ArrayConstructor;
    Float64Array: Float64ArrayConstructor;
    Int32Array: Int32ArrayConstructor;
    window?: SpectVmCtx;
    Spect: { prototype: object };
    LM: { cells: SpectCell[]; indexedCells: Record<number, SpectCell> };
    spects: SpectInst[];
    profiles: Array<{ nick: string; color: string; skinURL?: string }>;
    lmMbShareLook: (a: unknown, b: unknown) => void;
}
interface CcLooksVm {
    Math: Math;
    Map: MapConstructor;
    Number: NumberConstructor;
    String: StringConstructor;
    Array: ArrayConstructor;
    Object: ObjectConstructor;
    isFinite: typeof isFinite;
    Infinity: number;
    NaN: number;
    window?: CcLooksVm;
    legendmod: { time: number; indexedCells: null };
    LM_MB_LOOKS_OVER?: number;
    _lmMbLooks: Map<string, LookEntry>;
    c: (s: number, raw: string, col: string, name?: string, px?: number) => MateLookCell;
    put: (o: MateLookCell, name: string, col?: string, auth?: boolean) => void;
    lmMbApplyLook: (o: MateLookCell, entry: LookEntry | null) => void;
    lmMbLookPut: (s: number, gen: number, raw: string, name: string, col: string, auth: boolean, cell?: MateLookCell, x?: number, y?: number, sz?: number) => LookEntry | null;
    lmMbRawNote: (s: number, gen: number, raw: string, name: string, entry: LookEntry | undefined, auth: boolean, x: number, y: number, sz: number) => void;
    lmMbRawName: (s: number, gen: number, raw: string, x: number, y: number, sz: number) => string;
    _lmMbLookSet: (o: MateLookCell, force: boolean) => LookEntry | undefined;
    lmMbLookName?: (o: MateLookCell, s: number, gen: number, raw: string) => string;
    lmMbLooksReset: () => void;
    lmMbNickOwns: (s: number, gen: number, raw: string, name: string) => void;
    lmMbShareLook: (a: MateLookCell, b: MateLookCell) => void;
    _lmMbSameCell: () => boolean;
}

interface MinimalWebSocket {
    onmessage: ((ev: { data: string }) => void) | null;
    onopen: (() => void) | null;
    send(data: string): void;
    close(): void;
}
declare const WebSocket: new (url: string) => MinimalWebSocket;
interface CcHost {
    appendChild(c: CcCanvas): void;
    remove(): void;
}
declare const document: { createElement(tag: 'canvas'): CcCanvas; createElement(tag: 'div'): CcHost; body: { appendChild(h: CcHost): void } };
declare const window: {
    __ccGlc?: CcCanvas;
    _getFallbackGradient?: (name: string | number) => CcCanvas;
    PIXI?: unknown;
    Image: new () => CcImg;
};
declare const Image: new () => CcImg;

/* [ogario.v4.js] [--no-chrome] */
const ARGS = process.argv.slice(2);
const NO_CHROME = ARGS.indexOf('--no-chrome') >= 0;
const FILE = ARGS.filter((a) => a.slice(0, 2) !== '--')[0];
const src = _lmReadSource(FILE || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
let failed = 0;
const check = (name: string, ok: boolean, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + JSON.stringify(info) + ']'));
    if (!ok) failed++;
};
const cut = (from: string, to: string): string | null => {
    const a = src.indexOf(from), b = src.indexOf(to, a);
    return a < 0 || b < 0 ? null : src.slice(a, b).replace(/,\s*$/, '');
};
function block(from: number | string): string | null {
    const a = typeof from === 'number' ? from : src.indexOf(from);
    if (a < 0) return null;
    let i = src.indexOf('{', a), depth = 0;
    for (; i < src.length; i++) {
        const ch = src[i], nx = src[i + 1];
        if (ch === '/' && nx === '/') { i = src.indexOf('\n', i); continue; }
        if (ch === '/' && nx === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { for (i++; src[i] !== ch; i++) if (src[i] === '\\') i++; continue; }
        if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) return src.slice(a, i + 1);
    }
    return null;
}

/* ---------------- node: the real packet parser ---------------- */
const hm = cut('        handleMessage(data) {\n', '        countPps() {');
const uc = cut(src.includes('        _lmCellIdentityScan(view, offset) {\n') ? '        _lmCellIdentityScan(view, offset) {\n' : '        updateCells(view, offset) {\n', '        sortCells() {');
const fl = cut('        flushCellsData(preserveMapGeometry) {\n', '        /* Spectator toggles');
const isEl = block('function _isExpandingLandClient(');
const helpers = cut('    function quickSwapDelete(arr, index, idxProp) {\n', '    var ogarCellPool');
const lmc = block('\nfunction lmColorInt(');
if (!hm || !uc || !fl || !isEl || !helpers || !lmc) { console.log('FAIL game handler not found in ogario.v4.js'); process.exit(1); }

const noop = function (): void { };
const g: MainVmCtx = {
    console: { log: noop, warn: noop, error: (...a: unknown[]) => { g.errors.push(a.join(' ')); } },
    errors: [], Math, Date, JSON, Object, Array, Map, Set, Number, String, Boolean, Uint8Array, DataView, ArrayBuffer, TextDecoder, RangeError, Error,
    isFinite, escape: (s: string) => s, unescape: (s: string) => s, decodeURIComponent, encodeURIComponent, parseInt, parseFloat, Infinity, NaN, undefined,
    performance, setTimeout, clearTimeout,
    defaultmapsettings: {},
    application: new Proxy({ teamPlayers: [], customSkinsMap: {}, deaths: 0, selectedProfile: 0 } as MainVmCtx['application'], { get: (t, k) => (k in t ? t[k as string] : noop) }),
    drawRender: new Proxy({} as Record<string, () => void>, { get: () => noop }),
    userBots: { startedBots: false },
    profiles: [],
    spects: undefined,
    document: { createElement: () => ({ getContext: () => null }) },
    ogarbasicassembly: function (this: SimCell, id: number, x: number, y: number, size: number, color: string | null, isFood: boolean, isVirus: boolean) {
        Object.assign(this, { id, x, y, size, color, isFood, isVirus, targetX: x, targetY: y, targetSize: size, isPlayerCell: false, targetNick: '', skin: null });
        this.removeCell = function () {
            this.removed = true;
            const Lm = g.LM!;
            let i = Lm.cells.indexOf(this); if (i !== -1) Lm.cells.splice(i, 1);
            i = Lm.food.indexOf(this); if (i !== -1) Lm.food.splice(i, 1);
            delete Lm.indexedCells[this.id];
        };
    },
    __h: null
};
g.window = g;
g.LMEvents = { _has: () => false, emit: noop, on: noop, off: noop };
g.buffer = { Buffer: function (ab: ArrayBufferLike) { return Buffer.from(ab); } };
g.$ = () => ({ val: () => '' });
vm.createContext(g);
vm.runInContext(helpers + '\n' + [...helpers.matchAll(/^ {4}function (\w+)\(/gm)].map(m => 'this.' + m[1] + ' = ' + m[1] + ';').join(' ') + '\n' + isEl +
    '\nthis._isExpandingLandClient = _isExpandingLandClient;\nvar _lmColorIntCache = new Map(), _lmColorCtx = null;\n' + lmc + '\nthis.lmColorInt = lmColorInt;', g);
/* the real colour registry of the players' pieces (mb-food-dedup.js: _lmMbLooks and its helpers),
 * as the parser calls it in the page */
const looks = cut('/*\n * One look for the copies of one cell', '/* Nearest copy to `cell` in idx'), looksRadius = cut('function _lmMbCellRadius(', '/* Bucket size of the search index');
if (!looks || !looksRadius) { console.log('FAIL colour registry not found in ogario.v4.js'); process.exit(1); }
/* (with a cell's size: where a split piece of a player can be, _lmMbNearPiece) */
vm.runInContext(looksRadius, g);
vm.runInContext(looks, g);
g.__h = null;
g.__env = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in g), get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : noop) });
vm.runInContext('with (__env) { __h = ({' + hm + ',\n' + uc + ',\n' + fl + '}); }', g);
const L = g.__h!;
function reset(o?: Partial<MainParser>): void {
    Object.assign(L, {
        serverType: 'agario', isLegendWorld: false, connectionIntegrity: true, integrity: true, gameMode: ':ffa', playerNick: 'Me', leaderboard: [], fbOnline: [],
        cells: [], food: [], viruses: [], removedCells: [], playerCells: [], playerCellIDs: [], indexedCells: {}, cellcolors: Object.create(null) as Record<string, string>, playerCellsMulti: [],
        multiBoxPlayerExists: false, vector: [[0, 0]], vnr: 0, play: true, time: 0, mapEvent: {}, decayInfo: {}, _colorByRawMap: null, _connectSeq: 0,
        countPps: noop, _lmWuIncomplete: noop, megaFFAscore: noop, vanillaskins: noop, handleLeaderboard: noop, setMapOffset: noop, _lmOnServerBorder: noop, flushSpecsData: noop,
        _lmKeepMainSuppressed: () => false
    }, o || {});
    g.application.teamPlayers = [];
    /* each section is a new connection: its pieces' colours start from nothing */
    vm.runInContext('lmMbLooksReset()', g);
}
reset();
g.legendmod = g.LM = L;
/* agar.io opcode 16: u16 eats, records [u32 id, i32 x, i32 y, u16 size, u8 flags, (u8 ext), (rgb),
 * (skin\0), (name\0), (u32 account id if ext & 4)], u32 0, u16 removes */
function packet(recs: CellRec[]): DataView {
    const b: number[] = [], u8 = (v: number): void => { b.push(v & 255); }, u16 = (v: number): void => { u8(v); u8(v >>> 8); }, u32 = (v: number): void => { for (let i = 0; i < 4; i++) u8(v >>> (8 * i)); };
    const str = (s: string): void => { for (const ch of Buffer.from(s, 'utf8')) u8(ch); u8(0); };
    u8(16); u16(0);
    recs.forEach(r => {
        const ext = (r.food ? 1 : 0) | (r.acc != null ? 4 : 0);
        const flags = (ext ? 0x80 : 0) | (r.virus ? 1 : 0) | (r.color ? 2 : 0) | (r.skin != null ? 4 : 0) | (r.name != null ? 8 : 0) | (r.ejected ? 32 : 0);
        u32(r.id); u32(r.x || 1000); u32(r.y || 1000); u16(r.size || 100); u8(flags);
        if (ext) u8(ext);
        if (r.color) r.color.forEach(u8);
        if (r.skin != null) str(r.skin);
        if (r.name != null) str(r.name);
        if (r.acc != null) u32(r.acc);
    });
    u32(0); u16(0);
    return new DataView(new Uint8Array(b).buffer);
}
const feed = (recs: CellRec[]): void => L.handleMessage(packet(recs));
const C = (id: number): string | null => L.indexedCells[id] ? L.indexedCells[id].color : '(no cell)';
const hex = (r: number, gg: number, b: number): string => '#' + [r, gg, b].map(v => (~~(0.9 * v)).toString(16).padStart(2, '0')).join('');

/* section: a record's colour is optional */
feed([{ id: 11, color: [255, 0, 0], name: 'Red', skin: '' }]);
check('a new cell takes its colour', C(11) === hex(255, 0, 0), C(11));
feed([{ id: 11, size: 110 }]);
check('an update without colour keeps it', C(11) === hex(255, 0, 0), C(11));
feed([{ id: 12, size: 90 }]);
check('a new cell without colour has none (not black)', C(12) === null, C(12));
feed([{ id: 12, color: [10, 200, 30], name: 'Late', skin: '' }]);
check('a later colour is applied', C(12) === hex(10, 200, 30), C(12));
feed([{ id: 13, color: [0, 0, 0], name: 'Coal', skin: '' }]);
check('server black (0,0,0) stays black', C(13) === '#000000', C(13));
feed([{ id: 14, color: [15, 128, 255], name: 'Pad', skin: '' }]);
check('channels below 16 are padded (15,128,255)', C(14) === hex(15, 128, 255) && /^#[0-9a-f]{6}$/.test(C(14) || ''), C(14));
const pk = packet([{ id: 11, color: [0, 255, 0] }, { id: 15, color: [1, 2, 3], name: 'Cut', skin: '' }]);
L.handleMessage(new DataView(pk.buffer.slice(0, pk.byteLength - 12)));
check('a cut packet changes no colour', C(11) === hex(0, 255, 0) || C(11) === hex(255, 0, 0), C(11));
check('the cut record makes no half cell with a wrong colour', C(15) === '(no cell)' || C(15) === hex(1, 2, 3), C(15));
/* the server's RGB unscaled (_lmServerColor) beside the shown 0.9 colour and _lmRawColor */
const S = (id: number): string | null | undefined => L.indexedCells[id] ? L.indexedCells[id]._lmServerColor : '(no cell)';
feed([{ id: 16, color: [255, 10, 200], name: 'True', skin: '' }]);
check('the server colour is the packet RGB, unscaled', S(16) === '#ff0ac8' && C(16) === hex(255, 10, 200) && L.indexedCells[16]._lmRawColor === hex(255, 10, 200), [S(16), C(16)]);
feed([{ id: 16, size: 120 }]);
check('a record without colour keeps the server colour', S(16) === '#ff0ac8', S(16));
feed([{ id: 16, color: [1, 2, 3] }]);
check('a later server colour replaces it', S(16) === '#010203', S(16));
feed([{ id: 17, size: 90 }]);
check('a new cell without colour has no server colour (not black)', S(17) == null, S(17));

/* #95: a present empty string is different from an omitted field. */
reset();
feed([{ id: 810, name: 'Old', skin: 'oldskin', color: [40, 50, 60] }]);
feed([{ id: 810, size: 101 }]);
check('#95 main omitted name and skin retained', L.indexedCells[810]._lmSrvName === 'Old' && L.indexedCells[810].skin === 'oldskin');
feed([{ id: 810, name: '', skin: '' }]);
check('#95 main explicit empty server name clears identity', L.indexedCells[810]._lmSrvName === '' && L.indexedCells[810].targetNick === '');
check('#95 main explicit empty skin clears prior asset', !L.indexedCells[810].skin);
L.playerCellIDs = [811]; feed([{ id: 811, name: 'Me', skin: 'initialvanilla', color: [40, 50, 60] }]);
const p1SkinCell = L.indexedCells[811]; Object.assign(p1SkinCell, { skin: 'https://example.test/own.png', _lmProfileSkin: true, _lmSrvSkin: 'initialvanilla' });
feed([{ id: 811, skin: 'updatedvanilla' }]);
check('#95 main server skin update preserves local override', p1SkinCell.skin === 'https://example.test/own.png' && p1SkinCell._lmSrvSkin === 'updatedvanilla');
feed([{ id: 811, skin: '' }]);
check('#95 main server skin clear preserves local override', p1SkinCell.skin === 'https://example.test/own.png' && p1SkinCell._lmSrvSkin === '');
/* Real ClearOwned handler, without clearing the world. */
Object.assign(L, vm.runInContext('({' + block('        _lmClearOwned() {') + '})', g));
g.lmTimeAlive = () => {}; L.playerCells = [p1SkinCell]; p1SkinCell._playerIdx = 0;
Object.assign(p1SkinCell, { targetNick: 'Local', _lmSrvName: 'Server', color: '#123456', _lmRawColor: '#405060' });
L._lmClearOwned();
check('#95 P1 ClearOwned restores server appearance on live cell', !p1SkinCell.isPlayerCell && !p1SkinCell._lmProfileSkin && !p1SkinCell.skin && p1SkinCell.targetNick === 'Server' && p1SkinCell.color === '#405060');
check('#95 P1 ClearOwned preserves world object and empties ownership', L.indexedCells[811] === p1SkinCell && !p1SkinCell.removed && !L.playerCells.length && !L.playerCellIDs.length);
reset();

/* section: Battle Royale (':battleroyale'): only the main connection's parser draws there (Full Map
 * is refused in it), with the same colour rules as FFA */
reset({ gameMode: ':battleroyale' });
feed([{ id: 51, color: [255, 0, 0], name: 'BrRed', skin: '' }]);
check('Battle Royale: a new cell takes its colour', C(51) === hex(255, 0, 0), C(51));
feed([{ id: 51, size: 120 }]);
check('Battle Royale: an update without colour keeps it', C(51) === hex(255, 0, 0), C(51));
feed([{ id: 52, size: 90 }]);
check('Battle Royale: a new cell without colour has none (not black)', C(52) === null, C(52));
feed([{ id: 52, color: [10, 200, 30], name: 'BrLate', skin: '' }]);
check('Battle Royale: a later colour is applied', C(52) === hex(10, 200, 30), C(52));
feed([{ id: 53, color: [0, 0, 0], name: 'BrCoal', skin: '' }, { id: 54, color: [15, 128, 255], name: 'BrPad', skin: '' }]);
check('Battle Royale: server black stays black, channels below 16 are padded', C(53) === '#000000' && C(54) === hex(15, 128, 255), [C(53), C(54)]);
feed([{ id: 55, color: [255, 0, 0], size: 40 }]);
check('Battle Royale: a nameless piece of a player has its colour', C(55) === hex(255, 0, 0), C(55));
g.profiles = [{ nick: 'Me', color: '#123456' }];
g.defaultmapsettings.myCustomColor = true;
L.playerCellIDs = [56];
feed([{ id: 56, color: [200, 40, 40], name: 'Me', skin: '' }]);
check('Battle Royale: own cell with my custom colour', C(56) === '#123456', C(56));
g.defaultmapsettings.myCustomColor = false;
if (typeof L._lmOwnColorsRestore === 'function') (L._lmOwnColorsRestore as () => void)();
check('Battle Royale: my custom colour off gives the server colour back', C(56) === hex(200, 40, 40), C(56));
g.profiles = [];

/* section: "My custom colour" turned off gives the own cells their server colour back */
reset();
g.profiles = [{ nick: 'Me', color: '#000000' }];
g.defaultmapsettings.myCustomColor = true;
L.playerCellIDs = [21, 22];
feed([{ id: 21, color: [200, 40, 40], name: 'Me', skin: '' }]);
check('own cell with my custom colour (black profile colour) is black', C(21) === '#000000', C(21));
g.defaultmapsettings.myCustomColor = false;
if (typeof L._lmOwnColorsRestore === 'function') (L._lmOwnColorsRestore as () => void)();
check('turned off: the own cell has its server colour again', C(21) === hex(200, 40, 40), C(21));
feed([{ id: 22, color: [200, 40, 40], name: 'Me', skin: '' }]);
check('turned off: a new own piece has the server colour too', C(22) === hex(200, 40, 40), C(22));
/* a spectator / multibox connection had remembered the own nick with the profile colour (spect.js) */
reset();
g.defaultmapsettings.myCustomColor = true;
L.playerCellIDs = [23, 24];
L.cellcolors.Me = '#000000';
feed([{ id: 23, color: [200, 40, 40], name: 'Me', skin: '' }]);
g.defaultmapsettings.myCustomColor = false;
if (typeof L._lmOwnColorsRestore === 'function') (L._lmOwnColorsRestore as () => void)();
feed([{ id: 24, color: [200, 40, 40], name: 'Me', skin: '' }]);
check('turned off after a spectator remembered the profile colour: server colour, also for a new piece', C(23) === hex(200, 40, 40) && C(24) === hex(200, 40, 40), [C(23), C(24)]);
g.profiles = [];

/* section: team colours (the Legend Mod relay) */
const mmc = block('\nfunction minimapCell(');
g.defaultSettings = { miniMapTeammatesColor: '#ffffff' };
vm.runInContext(mmc + '\nthis.minimapCell = minimapCell;', g);
const mate = (nick: string, col: string | undefined) => { const m = new g.minimapCell!(1, nick, nick, ''); m.setColor(col, col); return m; };
reset();
g.application.teamPlayers = [mate('Plain', undefined), mate('Blue', '#3366ff'), mate('Ink', '#000000')];
feed([{ id: 31, color: [200, 40, 40], name: 'Plain', skin: '' }, { id: 32, color: [40, 200, 40], name: 'Blue', skin: '' }, { id: 33, color: [40, 40, 200], name: 'Ink', skin: '' }]);
check('a teammate that sent no colour keeps the server colour (the minimap white is not a cell colour)', C(31) === hex(200, 40, 40), C(31));
check('a teammate that sent a colour is drawn in it', C(32) === '#3366ff', C(32));
check('a teammate that sent black is black (an explicit colour)', C(33) === '#000000', C(33));
/* a stranger with the same server colour as the teammate: its nameless pieces keep their own */
feed([{ id: 34, color: [40, 200, 40], name: 'Stranger', skin: '' }]);
/* the teammate's cell again (a later record), then a nameless piece with that server colour */
feed([{ id: 32, color: [40, 200, 40], name: 'Blue' }]);
feed([{ id: 35, color: [40, 200, 40], size: 40 }]);
check('a stranger with the teammate\'s server colour keeps it', C(34) === hex(40, 200, 40), C(34));
check('a nameless piece of that server colour is not given the team colour', C(35) === hex(40, 200, 40), C(35));
reset();
g.application.teamPlayers = [mate('Blue', '#3366ff')];
feed([{ id: 36, color: [40, 200, 40], name: 'Blue', skin: '' }]);
feed([{ id: 37, color: [40, 200, 40], size: 40 }]);
check('a nameless piece of the teammate (no other nick with that colour) has the team colour', C(37) === '#3366ff', C(37));
/* the teammate and a stranger with one server colour both seen before the teammate's colour came
 * over the relay: the stranger's nameless piece cannot be told from the teammate's */
reset();
feed([{ id: 38, color: [40, 200, 40], name: 'Blue', skin: '' }, { id: 39, color: [40, 200, 40], name: 'Stranger', skin: '' }]);
g.application.teamPlayers = [mate('Blue', '#3366ff')];
feed([{ id: 38, color: [40, 200, 40], name: 'Blue' }]);
feed([{ id: 40, color: [40, 200, 40], size: 40 }]);
check('team colour came later: the teammate is drawn in it', C(38) === '#3366ff', C(38));
check('team colour came later: a nameless piece of a server colour two nicks have keeps it', C(40) === hex(40, 200, 40), C(40));
g.application.teamPlayers = [];

/* section: the colour remembered per nick belongs to one server */
reset();
feed([{ id: 41, color: [1, 1, 1], name: 'Bob', skin: '' }]);
feed([{ id: 42, color: [1, 1, 1], name: 'Bob', skin: '', size: 60 }]);
check('one server: a nick keeps the colour first seen (all its cells one colour)', C(41) === '#000000' && C(42) === '#000000', [C(41), C(42)]);
/* (it was one colour per nick: a second player of that nick, alive at the same time with another
 * server colour, took the first one's colour; different players share nicks) */
feed([{ id: 45, color: [0, 200, 0], name: 'Bob', skin: '' }]);
check('one server: another player of that nick at the same time keeps its own colour', C(45) === hex(0, 200, 0) && C(41) === '#000000', [C(45), C(41)]);
L.flushCellsData(true);
feed([{ id: 43, color: [9, 9, 9], name: 'Bob', skin: '' }]);
check('respawn on that server (a new server colour): still the same colour', C(43) === '#000000', C(43));
/* connect() raises the socket's number before its flush (the players' looks are per socket) */
L._connectSeq = (L._connectSeq || 0) + 1;
L.flushCellsData();
feed([{ id: 44, color: [0, 200, 0], name: 'Bob', skin: '' }]);
check('the next server: the nick has its server colour, not the previous server\'s', C(44) === hex(0, 200, 0), C(44));

/* section: the pieces of one player keep one colour. Every split piece is a new cell whose colour
 * was decided once, from the team / nick / raw-colour / shared-look state of that moment, and the
 * older pieces were never decided again: one player in two or three colours. */
{
    const PINK: [number, number, number] = [238, 0, 238], BLUE: [number, number, number] = [0, 0, 238], GREEN: [number, number, number] = [0, 200, 0];
    const exact = (c: [number, number, number]): string => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
    /* S1: a teammate's relay colour changes (or is missing a moment) while the player lives */
    reset();
    g.application.teamPlayers = [mate('Mate', '#3366ff')];
    feed([{ id: 101, color: PINK, name: 'Mate', skin: '' }]);
    g.application.teamPlayers = [];
    feed([{ id: 102, color: PINK, name: 'Mate', skin: '', size: 70 }]);
    g.application.teamPlayers = [mate('Mate', '#33cc33')];
    feed([{ id: 103, color: PINK, name: 'Mate', skin: '', size: 70 }]);
    feed([{ id: 101, size: 90 }, { id: 102, size: 60 }, { id: 103, size: 60 }]);
    check('teammate whose relay colour changed: all its pieces in the new team colour', C(101) === '#33cc33' && C(102) === '#33cc33' && C(103) === '#33cc33', [C(101), C(102), C(103)]);
    /* the relay colour changes and no new piece comes: the live pieces take it */
    reset();
    g.application.teamPlayers = [mate('Mate', '#3366ff')];
    feed([{ id: 111, color: PINK, name: 'Mate', skin: '' }, { id: 112, color: PINK, name: 'Mate', skin: '', size: 60 }]);
    g.application.teamPlayers = [mate('Mate', '#33cc33')];
    feed([{ id: 111, size: 101 }]);
    check('teammate\'s relay colour changes with no new piece: its live pieces take it', C(111) === '#33cc33' && C(112) === '#33cc33', [C(111), C(112)]);
    g.application.teamPlayers = [];
    /* S2: a nameless enemy (a nameless player on agar.io) whose server colour another player gets too */
    reset();
    feed([{ id: 1, color: PINK, name: 'Bob', skin: '' }]);
    feed([{ id: 201, color: BLUE, name: '', skin: '', size: 80 }]);
    feed([{ id: 2, color: BLUE, name: 'Bob', skin: '' }]);
    feed([{ id: 202, color: BLUE, name: '', skin: '', size: 70 }]);
    feed([{ id: 3, color: BLUE, name: 'Ann', skin: '' }]);
    feed([{ id: 203, color: BLUE, name: '', skin: '', size: 70 }]);
    check('a nameless player\'s pieces keep one colour (not Bob\'s nick colour of that server colour)', C(201) === hex(...BLUE) && C(202) === C(201) && C(203) === C(201), [C(201), C(202), C(203)]);
    /* S3: nameless records after a named player with that server colour, then a stranger with it */
    reset();
    feed([{ id: 1, color: PINK, name: 'X', skin: '' }]);
    /* X died and respawned with another server colour */
    L.indexedCells[1].removeCell();
    feed([{ id: 301, color: BLUE, name: 'X', skin: '' }]);
    feed([{ id: 302, color: BLUE, size: 70 }]);
    check('a nameless piece takes the one named player of its server colour', C(301) === hex(...PINK) && C(302) === hex(...PINK), [C(301), C(302)]);
    feed([{ id: 4, color: BLUE, name: 'Y', skin: '' }]);
    feed([{ id: 303, color: BLUE, size: 70 }]);
    check('a nameless piece of a server colour two players have keeps its own until its name comes', C(303) === hex(...BLUE), C(303));
    /* agar.io can send a piece nameless and its name a few packets later (live Full Map capture) */
    feed([{ id: 303, name: 'X' }]);
    check('its name comes later (no colour in that record): it takes its player\'s colour', C(303) === hex(...PINK), C(303));
    /* the same when the piece came nameless before its named player was seen at all */
    reset();
    L.cellcolors.Zoe = '#0f0f0f';
    feed([{ id: 311, color: BLUE, size: 60 }]);
    feed([{ id: 312, color: BLUE, name: 'Zoe', skin: '' }]);
    feed([{ id: 311, name: 'Zoe' }]);
    check('a piece sent nameless before its named player, then named: one colour with it', C(311) === '#0f0f0f' && C(312) === '#0f0f0f', [C(311), C(312)]);
    /* S4: a private server sends the colour without the name in later records */
    reset({ connectionIntegrity: false, integrity: false, serverType: 'private' });
    feed([{ id: 1, color: PINK, name: 'X', skin: '', size: 100 }]);
    L.indexedCells[1].removeCell();
    feed([{ id: 401, color: BLUE, name: 'X', skin: '', size: 100 }]);
    feed([{ id: 4, color: BLUE, name: 'Y', skin: '', size: 100 }]);
    feed([{ id: 402, color: BLUE, name: 'X', skin: '', size: 70 }]);
    feed([{ id: 401, color: BLUE, size: 100 }]);
    check('private server, a colour-only record of a named cell: it stays in its player\'s colour', C(401) === hex(...PINK) && C(402) === C(401), [C(402), C(401)]);
    /* a private server's split piece without a name that comes before its named parent */
    reset({ connectionIntegrity: false, integrity: false, serverType: 'private' });
    L.cellcolors.Par = '#3355ff';
    feed([{ id: 501, color: PINK, size: 60 }]);
    feed([{ id: 502, color: PINK, name: 'Par', skin: '', size: 100 }]);
    feed([{ id: 501, size: 61 }, { id: 502, size: 101 }]);
    feed([{ id: 503, color: PINK, size: 50 }]);
    check('private server: a nameless piece made before its named parent is corrected once the parent is known', C(501) === '#3355ff' && C(502) === '#3355ff' && C(503) === '#3355ff', [C(501), C(502), C(503)]);
    /* the same on a private server where two named players have that server colour: no transfer */
    reset({ connectionIntegrity: false, integrity: false, serverType: 'private' });
    L.cellcolors.Pa = '#3355ff';
    L.cellcolors.Pb = '#ff5533';
    feed([{ id: 511, color: PINK, name: 'Pa', skin: '' }, { id: 512, color: PINK, name: 'Pb', skin: '' }]);
    feed([{ id: 513, color: PINK, size: 50 }]);
    check('private server: two players with one server colour, a nameless piece takes neither nick colour', C(513) === hex(...PINK), C(513));
    /* Full Map: the nick colour was stored from the raw colour before the shared look was read, so
     * the first piece showed the look and every later piece the raw colour */
    reset({ gameMode: ':ffa' });
    g.spects = [{ number: 1 }];
    vm.runInContext('_lmMbLookSet({ spectator: 0, _lmGen: 0, _lmRawColor: "' + hex(...GREEN) + '", _lmServerColor: "' + exact(GREEN) + '", _lmSrvName: "Zed", color: "#0f0f0f", _lmMbLookT: 0 })', g);
    feed([{ id: 601, color: GREEN, name: 'Zed', skin: '' }]);
    feed([{ id: 602, color: GREEN, name: 'Zed', skin: '', size: 60 }]);
    check('Full Map look of a player: its first and its later pieces in it (the nick colour is the look)', C(601) === '#0f0f0f' && C(602) === '#0f0f0f', [C(601), C(602)]);
    /* one apply: cell.color and the look it keeps are never two colours */
    reset({ gameMode: ':party' });
    feed([{ id: 611, color: GREEN, name: 'Wen', skin: '' }]);
    const w = L.indexedCells[611];
    w.color = w._lmMbLook = '#111111';
    vm.runInContext('_lmMbLookSet({ spectator: 0, _lmGen: 0, _lmRawColor: "' + hex(...GREEN) + '", _lmServerColor: "' + exact(GREEN) + '", _lmSrvName: "Wen", color: "#222222", _lmMbLookT: 0 })', g);
    feed([{ id: 611, color: GREEN, name: 'Wen' }]);
    check('a shared look read for a known cell: its colour and its kept look are the same', w.color === w._lmMbLook && w.color === '#222222', [w.color, w._lmMbLook]);
    /* pellets, viruses and ejected mass keep their own colours */
    feed([{ id: 612, color: GREEN, size: 10, food: true }, { id: 613, color: GREEN, name: '', virus: true, size: 100 }]);
    check('a pellet and a virus of a player\'s server colour keep their own colours', C(612) === hex(...GREEN) && C(613) === hex(...GREEN), [C(612), C(613)]);
    /* ejected mass keeps its server colour: no team, nick or shared colour */
    reset();
    g.application.teamPlayers = [mate('Mate', '#3366ff')];
    L.cellcolors.Nik = '#b42424';
    g.spects = [{ number: 1 }];
    vm.runInContext('_lmMbLookSet({ spectator: 0, _lmGen: 0, _lmRawColor: "' + hex(...GREEN) + '", _lmServerColor: "' + exact(GREEN) + '", _lmSrvName: "Gil", color: "#ff00ff", _lmMbLookT: 0 })', g);
    feed([{ id: 621, color: PINK, name: 'Mate', skin: '', size: 20, ejected: true }, { id: 622, color: BLUE, name: 'Nik', skin: '', size: 20, ejected: true },
        { id: 623, color: GREEN, name: 'Gil', skin: '', size: 20, ejected: true }]);
    check('ejected mass keeps its server colour (not the teammate\'s, the nick\'s or a shared look)', C(621) === hex(...PINK) && C(622) === hex(...BLUE) && C(623) === hex(...GREEN), [C(621), C(622), C(623)]);
    g.application.teamPlayers = [];
    g.spects = undefined;
    /* own cells: "My custom colour" on, a colour that comes later or again */
    reset();
    g.profiles = [{ nick: 'Me', color: '#123456' }];
    g.defaultmapsettings.myCustomColor = true;
    L.playerCellIDs = [631, 632];
    feed([{ id: 631, size: 80 }]);
    feed([{ id: 631, color: [200, 40, 40], name: 'Me', skin: '' }]);
    check('an own piece made without a colour: the profile colour when its colour comes', C(631) === '#123456', C(631));
    feed([{ id: 632, color: [200, 40, 40], name: 'Me', skin: '' }]);
    feed([{ id: 632, color: [10, 10, 10] }]);
    check('an own cell\'s later colour record keeps the profile colour (server colour kept for "off")', C(632) === '#123456' && L.indexedCells[632].rawServerColor === hex(10, 10, 10), [C(632), L.indexedCells[632].rawServerColor]);
    g.defaultmapsettings.myCustomColor = false;
    g.profiles = [];
    /* two players of one nick at once: each its own colour, also their nameless pieces */
    reset({ connectionIntegrity: false, integrity: false, serverType: 'private' });
    feed([{ id: 641, color: PINK, name: 'Twin', skin: '' }]);
    feed([{ id: 642, color: BLUE, name: 'Twin', skin: '' }]);
    feed([{ id: 643, color: BLUE, size: 50 }]);
    check('two players of one nick at once: the second keeps its colour, and its nameless piece', C(641) === hex(...PINK) && C(642) === hex(...BLUE) && C(643) === hex(...BLUE), [C(641), C(642), C(643)]);
    /* a nameless piece takes a named player's look only where a split piece of it can be: near
     * one of its live pieces (a nameless player of that exact server colour far from it took the
     * named player's colour, its team colour too) */
    reset();
    g.application.teamPlayers = [mate('Xen', '#3366ff')];
    feed([{ id: 681, color: PINK, name: 'Xen', skin: '', x: 1000, y: 1000, size: 100 }]);
    feed([{ id: 682, color: PINK, x: 1150, y: 1000, size: 60 }, { id: 683, color: PINK, x: 6000, y: 6000, size: 60 }]);
    check('a nameless piece near a named player\'s piece takes its look, one far from it keeps its own', C(681) === '#3366ff' && C(682) === '#3366ff' && C(683) === hex(...PINK), [C(681), C(682), C(683)]);
    g.application.teamPlayers = [];
    /* two nameless players of one exact server colour far apart: one's look is not the other's */
    reset();
    g.spects = [{ number: 1 }];
    feed([{ id: 691, color: PINK, x: 1000, y: 1000, size: 80 }, { id: 692, color: PINK, x: 5000, y: 5000, size: 80 }]);
    feed([{ id: 693, color: PINK, x: 1100, y: 1000, size: 50 }, { id: 694, color: PINK, x: 5100, y: 5000, size: 50 }]);
    const n1 = L.indexedCells[691], n2 = L.indexedCells[692];
    check('two nameless players of one server colour far apart: two looks, each split piece in its own player\'s', !!n1._lmMbLookE && n1._lmMbLookE !== n2._lmMbLookE &&
        L.indexedCells[693]._lmMbLookE === n1._lmMbLookE && L.indexedCells[694]._lmMbLookE === n2._lmMbLookE, [n1._lmMbLookE && n1._lmMbLookE.k, n2._lmMbLookE && n2._lmMbLookE.k]);
    g.spects = undefined;
    /* private server: a nameless piece given its player's look keeps it once a stranger with that
     * server colour comes (it took the nameless look again at its next colour record) */
    reset({ connectionIntegrity: false, integrity: false, serverType: 'private' });
    L.cellcolors.Xa = '#3355ff';
    feed([{ id: 651, color: PINK, name: 'Xa', skin: '' }]);
    feed([{ id: 652, color: PINK, size: 50 }]);
    feed([{ id: 653, color: PINK, name: 'Yb', skin: '' }]);
    feed([{ id: 652, color: PINK }, { id: 651, color: PINK }]);
    check('private server: a nameless piece keeps its player\'s look after a stranger of that colour comes', C(652) === '#3355ff' && C(651) === '#3355ff', [C(652), C(651)]);
    /* two relay entries for one nick with other colours (a multiboxer's profiles): one colour, in
     * any order, and no recolouring every packet */
    for (const order of [['#3366ff', '#33cc33'], ['#33cc33', '#3366ff']]) {
        reset();
        let n = 0;
        const orig = g.lmMbTeamRecolour!;
        g.lmMbTeamRecolour = function () { n++; return orig.apply(this, arguments as unknown as unknown[]); };
        g.application.teamPlayers = [mate('Duo', order[0]), mate('Duo', order[1])];
        feed([{ id: 661, color: PINK, name: 'Duo', skin: '' }]);
        n = 0;
        for (let i = 0; i < 5; i++) feed([{ id: 661, size: 100 + i }, { id: 662 + i, color: PINK, name: 'Duo', skin: '', size: 40 }]);
        g.lmMbTeamRecolour = orig;
        check('two relay entries of one nick (' + order.join(' then ') + '): one colour on every piece, no recolour per packet', [661, 662, 663, 664, 665, 666].every((id) => C(id) === '#3366ff') && n === 0, [C(661), C(666), n]);
    }
    g.application.teamPlayers = [];
    /* a new socket drops the old one's looks (with Full Map on the main flush keeps the looks, and
     * the old main ones stayed until the cap) */
    reset();
    feed([{ id: 671, color: PINK, name: 'Lis', skin: '' }, { id: 672, color: PINK, name: 'Lis', skin: '', size: 50 }]);
    const lis = L.indexedCells[671]._lmMbLookE!;
    L._connectSeq = 7;
    feed([{ id: 673, color: PINK, name: 'Lis', skin: '' }]);
    const old = vm.runInContext('(function () { var n = 0; _lmMbLooks.forEach(function (v, k) { if (k.lastIndexOf("0.0|", 0) === 0 || k.lastIndexOf("0.0#", 0) === 0) n++; }); return n; })()', g) as number;
    check('a new main socket: the old socket\'s looks, raw colours and nicks are dropped', old === 0 && !lis.l, old);
    g.spects = undefined;
    reset();
}

/* section: multibox on agar.io, the unit far from the main player. The parser hid every main
 * cell outside a box made of a screen at (0,0) and the unit's pellets (isInViewCustom3, while
 * playerCellsMulti had a cell): the main player's own cells and everything around them were not
 * drawn. A copy of a cell seen by both connections is hidden by the twin search, not here. */
{
    reset({ multiBoxPlayerExists: true, playerCellsMulti: [{ id: 1 } as unknown as SimCell], camMinMultiX: -5115, camMinMultiY: -4295, camMaxMultiX: 960, camMaxMultiY: 540 });
    const old = block('        isInViewCustom3(');
    if (old) Object.assign(L, vm.runInContext('({' + old + '})', g));
    L.playerCellIDs = [61];
    feed([{ id: 61, x: 3000, y: 3000, color: [200, 40, 40], name: 'Me', skin: '' }, { id: 62, x: 3050, y: 3000, size: 10, food: true }, { id: 63, x: -2900, y: -3000, color: [9, 99, 199], name: 'Near unit', skin: '' }]);
    const shown = (id: number): boolean => !!L.indexedCells[id] && L.indexedCells[id].invisible !== true;
    check('multibox, unit far away: the main player\'s own cell is drawn', shown(61), L.indexedCells[61] && L.indexedCells[61].invisible);
    check('multibox, unit far away: the pellet next to it is drawn', shown(62));
    check('multibox, unit far away: a main cell beside the unit is drawn', shown(63));
}

/* section: WebGL colour settings (ghost cells, bubbles): the real drawRender with a GL stub */
{
    const F0 = rendererFactory(src);
    const D0 = (new Function('return ' + F0.defaults) as () => { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> })();
    const env = {
        window: { navigator: {}, devicePixelRatio: 1, legendmod: {} },
        LM: { gameMode: ':ffa' },
        application: {},
        defaultSettings: D0.defaultSettings,
        defaultmapsettings: D0.defaultmapsettings,
        ogarcopythelb: {},
        ogario: {}
    };
    const R0 = (new Function('return (' + F0.factory.replace(/return R;\n\}$/, 'R.__lmColorInt = lmColorInt; return R;\n}') + ')') as () => (e: typeof env) => {
        gl?: unknown;
        glProgram?: unknown;
        glInstanceData: Float32Array;
        glMaxInstances?: number;
        glBubbleData: Float32Array;
        glBubbleProgram?: unknown;
        canvasWidth?: number;
        canvasHeight?: number;
        camX?: number;
        camY?: number;
        scale?: number;
        drawWebGLFilledBatch(cells: unknown[], col: string, alpha: number): void;
        drawWebGLBubbleBatchCursor(cells: unknown[], r: number, t: number, col: string, alpha: number): void;
        _lmGlColorInt(c: string): number;
        __lmColorInt(c: string): number;
    })()(env);
    const gl = new Proxy({} as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : (typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 0 : noop)) });
    Object.assign(R0, { gl, glProgram: {}, glInstanceData: new Float32Array(70), glMaxInstances: 10, canvasWidth: 800, canvasHeight: 600, camX: 0, camY: 0, scale: 1 });
    R0.glBubbleData = new Float32Array(90);
    R0.glBubbleProgram = {};
    const rgbOf = (fn: 'drawWebGLFilledBatch' | 'drawWebGLBubbleBatchCursor', col: string): number[] => {
        R0.glInstanceData.fill(-1);
        R0.glBubbleData.fill(-1);
        const cell = [{ x: 0, y: 0, size: 50, targetX: 10, targetY: 0 }];
        if (fn === 'drawWebGLFilledBatch') R0.drawWebGLFilledBatch(cell, col, 1);
        else R0.drawWebGLBubbleBatchCursor(cell, 100, 0, col, 1);
        const at: [Float32Array, number] = fn === 'drawWebGLFilledBatch' ? [R0.glInstanceData, 3] : [R0.glBubbleData, 5];
        return Array.from(at[0].slice(at[1], at[1] + 3)).map((v) => Math.round(v * 255));
    };
    for (const fn of ['drawWebGLFilledBatch', 'drawWebGLBubbleBatchCursor'] as const) {
        if (typeof R0[fn] !== 'function') continue;
        check(fn + ': a black colour setting is drawn black', JSON.stringify(rgbOf(fn, '#000000')) === '[0,0,0]', rgbOf(fn, '#000000'));
        check(fn + ': #3366ff is drawn #3366ff', JSON.stringify(rgbOf(fn, '#3366ff')) === '[51,102,255]', rgbOf(fn, '#3366ff'));
    }
    check('_lmGlColorInt reads bare hex digits', R0._lmGlColorInt('abc') === 0xaabbcc && R0._lmGlColorInt('3366ff') === 0x3366ff);
    check('... and lmColorInt still says \'abc\' is no colour (Canvas2D cannot draw it)', R0.__lmColorInt('abc') === -1, R0.__lmColorInt('abc'));
}

/* ---------------- headless Chrome: real WebGL + real Canvas2D ---------------- */
const cellStart = src.indexOf('function ogarbasicassembly(');
const cellEnd = src.indexOf('}).call(ogarbasicassembly.prototype)');
function cellMethod(name: string): string {
    /* (a JSDoc comment may sit between "=" and "function") */
    const re = new RegExp('\\n\\s*this\\.' + name + ' = (?:\\/\\*\\*[^]*?\\*\\/ )?function', 'g');
    re.lastIndex = cellStart;
    let m: RegExpExecArray | null = null;
    for (let x: RegExpExecArray | null; (x = re.exec(src)) && x.index < cellEnd;) m = x;
    if (!m) throw new Error('cell method ' + name + ' not found');
    return block(src.indexOf('function', m.index))!;
}
const F = rendererFactory(src);
/* the gradient avatar of a cell without a valid colour (runtime-globals: its cache, hash and painter) */
const gradSrc = ['\nvar _fallbackGradientCache', '\nvar _FALLBACK_GRADIENT_MAX', '\nvar _FALLBACK_GRADIENT_SIZE'].map((k) => {
    const a = src.indexOf(k);
    return a < 0 ? '' : src.slice(a + 1, src.indexOf('\n', a + 1));
}).join('\n') + '\n' + (block('\nfunction _djb2Hash(') || '').slice(1) + '\n' + (block('\nfunction _getFallbackGradient(') || '').slice(1) + '\n';
/* the whole cell prototype (draw with its labels, skins and rings) and the text canvases, when found */
/* the prototype block's head; its JSDoc (@this on the function, the doc of reset) may sit in it */
const protoM = /\n    \((?:\/\*\*[^\n]*?\*\/ )?function \(\) \{\n(?: *\/\*\*[^]*?\*\/\n)? *this\.reset = function/.exec(src);
const protoA = protoM ? protoM.index + 1 : -1, txtA = src.indexOf('    function irenderfromagario() {');
const wholeProto = protoA > 0 && protoA < cellEnd && txtA > 0 && txtA < cellStart;
const protoSrc = '(function (env) {\n' +
    'var window = env.window, LM = env.LM, legendmod = env.LM, application = env.application, defaultSettings = env.defaultSettings,\n' +
    '  defaultmapsettings = env.defaultmapsettings, drawRender = env.drawRender, ogario = env.ogario, ogarcopythelb = env.ogarcopythelb,\n' +
    '  SpecialEffectPlayers = {}, profiles = env.profiles || [], dyinglight1load = "no", _EAT_PULSE_DURATION = 150, _EAT_PULSE_MAGNITUDE = 0.08;\n' +
    block('\nfunction lmSkinsShown(')!.slice(1) + '\n' + lmc.slice(1) + '\nvar _lmColorIntCache = new Map(), _lmColorCtx = null;\n' +
    /* the own colour and "Player 1 & 2" glow rules (absent in older versions) */
    ['lmOwnColorPlaying', 'lmOwnBodyColor', 'lmBodyColorOverride', 'lmMbShadowOn', 'lmMbShadowColor', '_lmMbOwnLive', 'lmMbUnitValid', 'lmLabelFamily'].map((n) => src.includes('\nfunction ' + n + '(') ? block('\nfunction ' + n + '(')!.slice(1) + '\n' : '').join('') +
    /* the world skin key, Dying Light off: the cell's own key, no virus picture (absent in older versions) */
    (src.includes('\nfunction lmWorldSkinKey(') ? block('\nfunction lmWorldSkinKey(')!.slice(1) + '\nvar _lmDl = false, _lmDlVirus = null;\n' : '') +
    /* the gradient avatar of a cell without colour: the real one (gradSrc), a page global as in the game */
    /* the multibox ring of the cell you control (unit 1 while multiboxPlayerEnabled is set) */
    'function checkVideos() { }\nfunction lmMultiboxControlledPlayer() { return window.multiboxPlayerEnabled ? 2 : 1; }\n' +
    ['LM_MB_RING_MIN_SCREEN_PX', 'LM_MB_RING_DEFAULT_COLORS', '_lmMbSlotCol', 'LM_MB_RING_SIZE', '_lmMbRingOut'].map((n) => {
        const m = new RegExp('\\nvar ' + n + ' = [^\\n]*').exec(src);
        return m ? m[0].slice(1) : '';
    }).join('\n') + '\n' +
    ['lmMultiboxRingPlayer', 'lmMbSlotColor', 'lmMultiboxRing'].map((n) => (block('\nfunction ' + n + '(') || '').slice(1)).join('\n') + '\n' +
    (wholeProto ? src.slice(txtA, cellStart) + '\nvar proto = {};\n' + src.slice(protoA, cellEnd) + '}).call(proto);\nreturn proto;\n})'
        : 'return { draw: ' + cellMethod('draw') + ' };\n})');
/* the skin lookup of the game (getCachedSkin over the URL's cache keys) */
const skinAppSrc = '(function (env) {\nvar drawRender = env.drawRender;\n' + block('\nfunction _isValidSkin(')!.slice(1) +
    '\nreturn {\n' + block('        getCachedSkin(skinCache, skinMap) {') + ',\n' + block('        _lmUrlKeys(url) {') + '\n};\n})';

function pageLib() {
    var W = 200, H = 200;
    var NOSKIN = { customSkins: false, videoSkins: false, noNames: true, showMass: false, showChat: false, teammatesInd: false, FBTracking: false,
        oppColors: false, cellContours: false, transparentCells: false, transparentSkins: false, transparentViruses: false, multiBoxShadow: false,
        spawnSpecialEffects: false, virusGlow: false, showCellShadows: false };
    function makeEnv(defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: CcDrawConfig): CcPageEnv {
        var ds = Object.assign({}, defaults.defaultSettings, cfg.settings || {});
        var dm = Object.assign({}, defaults.defaultmapsettings, NOSKIN, { jellyPhisycs: !!cfg.jelly, webgl2Acceleration: !!cfg.gl, renderBackend: cfg.gl ? 'auto' : 'canvas' }, cfg.map || {});
        var Lm: CcPageEnv['LM'] = { cells: [], playerCells: [], playerCellsMulti: [], play: !!cfg.play, showCustomSkins: true, gameMode: cfg.mode || ':ffa', hideSmallBots: false,
            multiBoxPlayerExists: false, removedCells: [], sortCells: false, indexedCells: {}, selected: null };
        var application: CcPageEnv['application'] = { gameMode: cfg.mode || ':ffa', customSkinsMap: {}, customSkinsCache: {}, loadSkin: function () { }, _lmTouchSkin: function () { },
            setAutoHideCellInfo: function () { return false; }, getCustomSkin: function () { return null; }, customSkinKey: function () { return null; },
            setVirusColor: function () { return ds.virusColor; }, setVirusStrokeColor: function () { return ds.virusStrokeColor; }, playSound: function () { },
            selectedProfile: 0, selectedOldProfile: 0 };
        var win: CcPageEnv['window'] = { navigator: { deviceMemory: 8 }, devicePixelRatio: 1, legendmod5: {} };
        win.legendmod = Lm;
        win.multiboxPlayerEnabled = 0;
        win.fullSpectator = false;
        win.clientProfiler = null;
        return { window: win, LM: Lm, application: application, defaultSettings: ds, defaultmapsettings: dm, ogarcopythelb: cfg.own || {}, ogario: { viewScale: 1 } };
    }
    function lobes(x: number, y: number, size: number, n: number): Array<{ x: number; y: number }> {
        var pts: Array<{ x: number; y: number }> = [];
        for (var i = 0; i < n; i++) { var a = i * 2 * Math.PI / n; pts.push({ x: x + size * Math.cos(a), y: y + size * Math.sin(a) }); }
        return pts;
    }
    /* a skin picture of one colour */
    function skinCv(col: string): CcCanvas {
        var c = document.createElement('canvas');
        c.width = c.height = 64;
        var x = c.getContext('2d');
        x.fillStyle = col;
        x.fillRect(0, 0, 64, 64);
        return c;
    }
    /* a ready skin is on the GPU already (its upload is asynchronous) */
    function gpuLayer(R: CcRenderer, key: string, cv: CcCanvas | CcImg, layer: number): void {
        var gl = R.gl || (R._lmSkinGl ? R._lmSkinGl() : null), n = R.glSkinTexSize || 512;
        if (!gl) return;
        var big = document.createElement('canvas');
        big.width = big.height = n;
        (big.getContext('2d') as unknown as { drawImage(src: unknown, dx: number, dy: number, dw: number, dh: number): void }).drawImage(cv, 0, 0, n, n);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.glSkinArray);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, n, n, 1, gl.RGBA, gl.UNSIGNED_BYTE, big);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        R.glSkinMap![key] = layer;
    }
    /* the skin of every cell with a name, in one state of its life (the cache as loadSkin leaves it) */
    function setSkin(R: CcRenderer, env: CcPageEnv, state: string): void {
        var app = env.application, cache = app.customSkinsCache, video = state === 'video';
        var url = video ? 'https://skins.test/s.mp4' : 'https://skins.test/s.png';
        app.customSkinKey = function (nick: string) { return nick ? url : null; };
        var onGpu = function (key: string, cv: CcCanvas | CcImg, layer: number): void { gpuLayer(R, key, cv, layer); };
        if (state === 'ready') { cache[url] = skinCv('#0000ff'); onGpu(url, cache[url], 0); }
        /* requested, the picture not loaded yet */
        else if (state === 'loading') cache[url] = new Image();
        /* load error, refused by CORS or not decodable: loadSkin marks it failed */
        else if (state === 'failed') { cache[url] = skinCv('#0000ff'); cache[url]._failed = true; }
        /* dropped from the cache (or never asked for): asked again, nothing to draw yet */
        else if (state === 'evicted') { }
        /* a video skin whose video has not started: the frame goes to Canvas2D */
        else if (video) { env.defaultmapsettings.videoSkins = true; env.window.videoSkinPlayer = {}; }
        /* an animated skin (two pictures), both still loading */
        else if (state === 'animLoading') { cache[url] = new Image(); cache[url + '_cached3'] = new Image(); R._skinHalf = true; }
        /* an animated skin showing its second picture */
        else if (state === 'animSecond') {
            cache[url] = skinCv('#0000ff'); cache[url + '_cached3'] = skinCv('#00ff00'); R._skinHalf = true;
            onGpu(url, cache[url], 0); onGpu(url + '_cached3', cache[url + '_cached3'], 1);
        }
        /* loaded, but the GPU cannot take it (a picture without CORS): Canvas2D draws the frame */
        else if (state === 'gpuRefused') { cache[url] = skinCv('#0000ff'); if (R.glSkinMap) R.glSkinMap[url] = -1; }
    }
    /* the drawing state a cell's draw must leave as it found it */
    function snap(c: CcCanvas2D, depth: number): string {
        var t = c.getTransform();
        return [c.globalAlpha, c.globalCompositeOperation, c.filter, c.fillStyle, c.strokeStyle, c.lineWidth, c.lineJoin, c.shadowBlur, c.shadowColor,
            c.shadowOffsetX, c.shadowOffsetY, [t.a, t.b, t.c, t.d, t.e, t.f].join(','), depth].join('|');
    }
    function counted(c: CcCanvas2D): { n: number } {
        var d = { n: 0 }, save = c.save, restore = c.restore;
        c.save = function () { d.n++; return save.call(this); };
        c.restore = function () { d.n--; return restore.call(this); };
        return d;
    }
    /* the cells of a draw, as the game makes them (the prototype with Cell.draw), in LM */
    function makeCells(proto: object, env: CcPageEnv, cfg: CcDrawConfig): CcCellObj[] {
        var cells = cfg.cells.map(function (o) {
            var c = Object.create(proto) as CcCellObj;
            return Object.assign(c, { isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, alpha: 0, redrawed: 0, _eatPulseTime: 0,
                targetNick: '', nick: '', skin: '', isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, pi2: 2 * Math.PI,
                points: cfg.jelly ? lobes(o.x as number, o.y as number, o.size as number, 48) : [], maxPointRad: o.size, isInView: function () { return true; } }, o);
        });
        env.LM.cells = cells;
        env.LM.playerCells = cells.filter(function (c) { return c.isPlayerCell && !(c.spectator > 0); });
        env.LM.playerCellsMulti = cells.filter(function (c) { return c.isPlayerCellMulti; });
        /* multibox: the unit you control (0 = the main player) */
        if (cfg.focus != null) { env.LM.multiBoxPlayerExists = true; env.window.multiboxPlayerEnabled = cfg.focus; }
        return cells;
    }
    /* FM-C07 T12: the RGB of every pixel of a frame (rgb(x, y)), the magenta ones counted */
    function magenta(rgb: (x: number, y: number) => number[]): number {
        var n = 0;
        for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { var p = rgb(x, y); if (p[0] > 200 && p[1] < 80 && p[2] > 200) n++; }
        return n;
    }
    function render(factorySrc: string, protoSrcCode: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: CcDrawConfig, skinAppCode?: string): CcDrawResult {
        W = cfg.w || 200;
        H = cfg.h || 200;
        var env = makeEnv(defaults, cfg);
        env.profiles = cfg.profiles || [];
        if (cfg.mates) { env.window.teammatenicks = cfg.mates; env.window._lmTeammateNickSet = new Set(cfg.mates); }
        var R = ((0, eval)('(' + factorySrc + ')') as (e: CcPageEnv) => CcRenderer)(env);
        env.window.drawRender = R;
        env.drawRender = R;
        if (skinAppCode) Object.assign(env.application, ((0, eval)(skinAppCode) as (e: CcPageEnv) => Record<string, unknown>)(env));
        var proto = ((0, eval)(protoSrcCode) as (e: CcPageEnv) => object)(env);
        var main = document.createElement('canvas'), ov = document.createElement('canvas');
        /* one GL canvas for every draw: its context is made once (a new one per draw cost about 0.2 s) */
        var glc = window.__ccGlc || (window.__ccGlc = document.createElement('canvas'));
        main.width = ov.width = glc.width = W;
        main.height = ov.height = glc.height = H;
        R.glCanvas = glc; R.canvasWidth = W; R.canvasHeight = H;
        /* a Canvas2D frame needs no GL context (making one per draw was most of the time) */
        if (cfg.gl) {
            R.initWebGL();
            if (!R.gl) throw new Error('initWebGL failed');
        }
        R.overlayCanvas = ov; R.overlayCtx = ov.getContext('2d');
        R.scale = 1; R.camX = 0; R.camY = 0; R._skinHalf = false;
        if (cfg.skin) setSkin(R, env, cfg.skin);
        if (cfg.avatar != null && window._getFallbackGradient) gpuLayer(R, 'lm-avatar:' + String(cfg.avatar), window._getFallbackGradient(cfg.avatar), 2);
        var cells = makeCells(proto, env, cfg);
        var gl = R.gl;
        if (gl) gl.viewport(0, 0, W, H);
        R._jellyFrameId = (R._jellyFrameId || 0) + 1;
        for (var i = 0; i < cells.length; i++) { cells[i]._jellyFrameId = R._jellyFrameId; cells[i]._webglRendered = false; }
        if (gl) {
            gl.clearColor(0, 0, 0, 0);
            /* as _lmGlFrameStart: depth writes on for the clear (a pass may leave them off) */
            gl.depthMask(true);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        }
        var m = main.getContext('2d'), fg = R.overlayCtx;
        m.fillStyle = '#ffffff';
        m.fillRect(0, 0, W, H);
        /* a fill left by earlier drawing: an ignored fillStyle must not show it */
        m.fillStyle = '#00ff00';
        var dm = counted(m), df = counted(fg);
        m.save();
        m.translate(W / 2, H / 2);
        fg.setTransform(m.getTransform());
        var useGl = !!gl && R.canUseWebGLScene(cells), drew = false;
        if (useGl && gl) {
            /* (older code: the frame blend renderFrame set; the passes now set their own) */
            if (!R._lmGlPass) {
                gl.enable(gl.BLEND);
                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            }
            drew = R.drawWebGLCellBatch(cells);
            if (!drew) { gl.clear(gl.COLOR_BUFFER_BIT); for (i = 0; i < cells.length; i++) cells[i]._webglRendered = false; }
        }
        /* the overlay above the GL layer, as in a frame drawn by WebGL */
        R._foregroundCtx = useGl && drew ? fg : null;
        var leaks: string[] = [], errors: string[] = [], cerr = console.error;
        console.error = function () { errors.push(([] as unknown[]).slice.call(arguments).map(String).join(' ').slice(0, 300)); };
        try {
            for (i = 0; i < cells.length; i++) {
                var b0 = snap(m, dm.n), f0 = snap(fg, df.n);
                cells[i].draw(m, false);
                var b1 = snap(m, dm.n), f1 = snap(fg, df.n);
                if (b0 !== b1) leaks.push('cell ' + cells[i].id + ' main: ' + b0 + ' -> ' + b1);
                if (f0 !== f1) leaks.push('cell ' + cells[i].id + ' overlay: ' + f0 + ' -> ' + f1);
            }
        } finally {
            console.error = cerr;
        }
        /* a clip left by a draw would keep this corner white */
        m.save();
        m.setTransform(1, 0, 0, 1, 0, 0);
        m.fillStyle = '#0000ff';
        m.fillRect(0, 0, 2, 2);
        m.restore();
        var corner = m.getImageData(0, 0, 1, 1).data;
        m.restore();
        /* the pixel the three layers make at a point: the main canvas, the GL canvas over it (read
         * with readPixels, premultiplied; drawing the GL canvas into a 2D one cost about 0.1 s), the overlay */
        var pixel = function (at: [number, number]): number[] {
            var sx = W / 2 + at[0], sy = H / 2 + at[1];
            var mp = m.getImageData(sx, sy, 1, 1).data, px = [mp[0], mp[1], mp[2]];
            if (gl) {
                var gp = new Uint8Array(4);
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.readPixels(sx, H - 1 - sy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, gp);
                px = px.map(function (v, k) { return gp[k] + v * (1 - gp[3] / 255); });
            }
            var op = fg.getImageData(sx, sy, 1, 1).data;
            return px.map(function (v, k) { return Math.round(op[k] * op[3] / 255 + v * (1 - op[3] / 255)); });
        };
        var px = pixel(cfg.at || [0, 0]), px2 = cfg.at2 ? pixel(cfg.at2) : null;
        var res: CcDrawResult = { gl: !!(useGl && drew), why: R._lmGlFallback || '', px: px, px2: px2, keys: Object.keys(R.cellsColored || {}),
            colors: cells.map(function (c) { return c.color; }), leaks: leaks, errors: errors, depth: [dm.n, df.n],
            clipFree: corner[0] === 0 && corner[1] === 0 && corner[2] === 255 };
        if (cfg.pts) res.pxs = cfg.pts.map(pixel);
        if (cfg.mag) {
            /* the three layers of the whole frame, as pixel() composes them */
            var md = m.getImageData(0, 0, W, H).data, od = fg.getImageData(0, 0, W, H).data, gd = new Uint8Array(W * H * 4);
            if (gl) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, gd); }
            res.mag = magenta(function (x, y) {
                var q = (y * W + x) * 4, g = ((H - 1 - y) * W + x) * 4;
                return [0, 1, 2].map(function (k) { var v = md[q + k]; if (gl) v = gd[g + k] + v * (1 - gd[g + 3] / 255); return Math.round(od[q + k] * od[q + 3] / 255 + v * (1 - od[q + 3] / 255)); });
            });
        }
        return res;
    }
    /* FM-C07 T12: the same cells drawn by the PixiJS scene (render-pixi-*.js, window.PIXI from the
     * vendored bundle; WebGL acceleration on, as the game loads it), read back over white */
    async function renderPixi(factorySrc: string, protoSrcCode: string, defaults: { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> }, cfg: CcDrawConfig, skinAppCode?: string): Promise<CcDrawResult> {
        W = cfg.w || 200;
        H = cfg.h || 200;
        var env = makeEnv(defaults, Object.assign({}, cfg, { gl: true }));
        env.profiles = cfg.profiles || [];
        env.window.PIXI = window.PIXI;
        var R = ((0, eval)('(' + factorySrc + ')') as (e: CcPageEnv) => CcRenderer)(env);
        env.window.drawRender = R;
        env.drawRender = R;
        if (skinAppCode) Object.assign(env.application, ((0, eval)(skinAppCode) as (e: CcPageEnv) => Record<string, unknown>)(env));
        var proto = ((0, eval)(protoSrcCode) as (e: CcPageEnv) => object)(env);
        var host = document.createElement('div'), main = document.createElement('canvas'), ov = document.createElement('canvas');
        document.body.appendChild(host);
        main.width = ov.width = W;
        main.height = ov.height = H;
        host.appendChild(main);
        R.canvas = main; R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
        R.overlayCanvas = ov; R.overlayCtx = ov.getContext('2d');
        R.scale = 1; R.camX = 0; R.camY = 0; R._skinHalf = false;
        var res: CcDrawResult = { gl: false, why: '', px: [], px2: null, keys: [], colors: [], leaks: [], errors: [], depth: [0, 0], clipFree: true };
        var P: CcRenderer['_lmPixi'] = null;
        try {
            if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) { res.why = 'no PixiJS canvas'; return res; }
            await R._lmPixiStart!();
            P = R._lmPixi;
            if (!P || P.state !== 'ready') { res.why = 'PixiJS not ready: ' + (P ? P.state + ' ' + P.err : 'none'); return res; }
            if (cfg.skin) { setSkin(R, env, cfg.skin); P.renderer.resetState(); }
            var cells = makeCells(proto, env, cfg), ok = false;
            /* (two frames: the first one uploads) */
            for (var k = 0; k < 2; k++) {
                R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                R._lmPixiFrameStart!();
                ok = R.drawPixiCellScene!(cells);
                R._lmPixiPresent!();
            }
            var g2 = P.renderer.gl, all = new Uint8Array(W * H * 4);
            g2.readPixels(0, 0, W, H, g2.RGBA, g2.UNSIGNED_BYTE, all);
            var rgb = function (x: number, y: number): number[] {
                var q = ((H - 1 - y) * W + x) * 4;
                return [0, 1, 2].map(function (i) { return Math.round(all[q + i] + 255 * (1 - all[q + 3] / 255)); });
            };
            var pixel = function (at: [number, number]): number[] { return rgb(Math.round(W / 2 + at[0]), Math.round(H / 2 + at[1])); };
            res.gl = ok;
            res.px = pixel(cfg.at || [0, 0]);
            res.colors = cells.map(function (c) { return c.color; });
            if (cfg.pts) res.pxs = cfg.pts.map(pixel);
            if (cfg.mag) res.mag = magenta(rgb);
            return res;
        } finally {
            try { if (P) P.renderer.destroy(); } catch (_e) { }
            host.remove();
        }
    }
    return { render: render, renderPixi: renderPixi };
}

async function chromePart(): Promise<void> {
    const chrome = NO_CHROME ? null : findChrome();
    if (!chrome) { console.log('cellcolors: Chrome part skipped (Chrome not found; set CHROME_PATH)'); return; }
    const port = 9400 + Math.floor(Math.random() * 400);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-cellcolors-'));
    const guard = offline.guard('cellcolors');
    const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run',
        '--no-default-browser-check', '--ignore-gpu-blocklist', '--window-size=400,300',
        ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] : []), ...guard.args, 'about:blank'], { stdio: 'ignore' });
    const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
    let ws: MinimalWebSocket | undefined;
    const stop = (): Promise<void> => { if (ws) console.log(guard.summary()); try { if (ws) ws.close(); } catch (_e) { } proc.kill(); return sleep(300).then(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_e) { } }); };
    try {
        let ver: unknown;
        for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch (_e) { await sleep(200); } }
        if (!ver) { console.log('cellcolors: Chrome part skipped (Chrome did not start)'); return stop(); }
        const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json() as Array<{ type: string; webSocketDebuggerUrl: string }>;
        const page = list.find((t) => t.type === 'page')!;
        ws = new WebSocket(page.webSocketDebuggerUrl);
        let id = 0;
        const pending = new Map<number, (m: CdpMsg) => void>();
        ws.onmessage = (ev) => { const m = JSON.parse(String(ev.data)) as CdpMsg; if (m.id && pending.has(m.id)) { pending.get(m.id)!(m); pending.delete(m.id); } else guard.event(m); };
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
        await evaluate('window.dyinglight1load = "no"; ' + gradSrc + 'window._getFallbackGradient = _getFallbackGradient; window.__cc = (' + pageLib.toString() + ')(); window.__ccF = ' + JSON.stringify(F.factory) + '; window.__ccP = ' + JSON.stringify(protoSrc) +
            '; window.__ccS = ' + JSON.stringify(skinAppSrc) + '; window.__ccD = ' + F.defaults + '; true');
        const draw = (cfg: CcDrawConfig): Promise<CcDrawResult> => evaluate<CcDrawResult>('__cc.render(__ccF, __ccP, __ccD, ' + JSON.stringify(cfg) + ', __ccS)');
        const near = (a: number[] | null, b: number[] | null): boolean => !!a && !!b && Math.abs(a[0] - b[0]) <= 2 && Math.abs(a[1] - b[1]) <= 2 && Math.abs(a[2] - b[2]) <= 2;
        const CASES: Array<[string, string | null, number[]]> = [['valid red', '#ff3b3b', [255, 59, 59]], ['server black', '#000000', [0, 0, 0]], ['5 hex digits', '#f80ff', [128, 128, 128]],
            ['NaN hex', '#NaNNaNNaN', [128, 128, 128]], ['no colour (null)', null, [128, 128, 128]]];
        for (const jelly of [false, true]) for (const [name, col, want] of CASES) {
            const cells = [{ id: 1, x: 0, y: 0, size: 60, color: col }];
            /* no valid colour on a round body (jelly off): the gradient avatar of the cell's name
             * (owner decision D1), drawn by Canvas2D and, as a skin layer, by the GPU; a jelly
             * body keeps the neutral grey in both */
            const avatar = !jelly && want[0] === 128;
            const a = await draw({ jelly, gl: true, cells, ...(avatar ? { avatar: 1 } : {}) }), b = await draw({ jelly, gl: false, cells });
            const tag = (jelly ? 'jelly on, ' : 'jelly off, ') + name;
            if (avatar) {
                const close = !!a.px && !!b.px && a.px.every((v, k) => Math.abs(v - b.px[k]!) <= 6);
                check(tag + ': Canvas2D draws the gradient avatar, not the grey under it', !near(b.px, want), b.px);
                check(tag + ': WebGL the same avatar', close && a.gl, [a.px, b.px, a.gl, a.why]);
            } else {
                check(tag + ': WebGL ' + JSON.stringify(want), near(a.px, want), [a.px, a.gl, a.why]);
                check(tag + ': Canvas2D the same', near(b.px, want), b.px);
            }
            check(tag + ': no disc cached for a string that is no colour', b.keys.every((k) => /^#[0-9a-f]{6}$/i.test(k)), b.keys);
        }
        /* own cell, "My custom colour": drawn in the custom colour by both, the cell keeps its own */
        for (const jelly of [false, true]) for (const on of [true, false]) {
            const cells = [{ id: 2, x: 0, y: 0, size: 60, color: '#ff3b3b', isPlayerCell: true }];
            const cfg: CcDrawConfig = { jelly, play: true, own: { color: '#123456' }, map: { myCustomColor: on }, cells };
            const a = await draw(Object.assign({ gl: true }, cfg)), b = await draw(Object.assign({ gl: false }, cfg));
            const want = on ? [0x12, 0x34, 0x56] : [255, 59, 59], tag = (jelly ? 'jelly on' : 'jelly off') + ', own cell, my custom colour ' + (on ? 'on' : 'off');
            check(tag + ': WebGL ' + JSON.stringify(want), near(a.px, want), a.px);
            check(tag + ': Canvas2D the same', near(b.px, want), b.px);
            check(tag + ': Canvas2D leaves the cell its own colour', b.colors[0] === '#ff3b3b', b.colors);
        }
        /* a multibox unit's own cell while the main player is dead and no unit is selected: both
         * renderers decide "playing" the same way (lmOwnColorPlaying), so both draw the own colour
         * (WebGL needed the main player's cells or a selected unit) */
        for (const jelly of [false, true]) {
            const cells = [{ id: 3, x: 0, y: 0, size: 60, color: '#ff3b3b', isPlayerCell: true, isPlayerCellMulti: true, spectator: 1 }];
            const cfg: CcDrawConfig = { jelly, play: false, own: { color: '#123456' }, map: { myCustomColor: true }, cells };
            const a = await draw(Object.assign({ gl: true }, cfg)), b = await draw(Object.assign({ gl: false }, cfg));
            const want = [0x12, 0x34, 0x56], tag = (jelly ? 'jelly on' : 'jelly off') + ', unit cell, main player dead, no unit selected';
            check(tag + ': WebGL draws the own colour', near(a.px, want), [a.px, a.gl, a.why]);
            check(tag + ': Canvas2D the same', near(b.px, want), b.px);
        }
        /* the draws above ran the whole cell draw without an error (labels, rings and skins included) */
        {
            const r = await draw({ jelly: true, gl: false, cells: [{ id: 9, x: 0, y: 0, size: 60, color: '#ff3b3b' }] });
            check('the cell draw runs to its end (no error caught in it)', r.errors.length === 0, r.errors);
        }
        /* multibox: a unit's own cell has the same colour whatever unit you control, the main player
         * alive or dead, in both renderers, and its cell keeps its own colour */
        for (const [jelly, on] of [[false, true]] as const) {
            const unit = { id: 3, x: 0, y: 0, size: 60, color: '#ff3b3b', isPlayerCell: true, isPlayerCellMulti: true, spectator: 1 };
            const want = on ? [0x12, 0x34, 0x56] : [255, 59, 59];
            for (const [mainAlive, focus] of [[true, 0], [true, 1], [false, 1], [false, 0]] as const) {
                const cells: Array<Record<string, unknown>> = ([unit] as Array<Record<string, unknown>>).concat(mainAlive ? [{ id: 4, x: 400, y: 400, size: 30, color: '#3366ff', isPlayerCell: true }] : []);
                const cfg: CcDrawConfig = { jelly, play: mainAlive, focus, own: { color: '#123456' }, map: { myCustomColor: on }, cells };
                const a = await draw(Object.assign({ gl: true }, cfg)), b = await draw(Object.assign({ gl: false }, cfg));
                const tag = (jelly ? 'jelly on' : 'jelly off') + ', my custom colour ' + (on ? 'on' : 'off') + ', main ' + (mainAlive ? 'alive' : 'dead') +
                    ', focus on ' + (focus ? 'the unit' : 'the main player') + ': the unit\'s cell';
                check(tag + ' in WebGL ' + JSON.stringify(want), near(a.px, want), [a.px, a.gl, a.why]);
                check(tag + ' in Canvas2D the same', near(b.px, want), b.px);
                check(tag + ' keeps its colour', a.colors[0] === '#ff3b3b' && b.colors[0] === '#ff3b3b', [a.colors, b.colors]);
            }
        }
        /* Battle Royale: a cell in its colour, an own cell in my custom colour, in both renderers */
        for (const jelly of [false]) {
            const cfg: CcDrawConfig = { jelly, mode: ':battleroyale', play: true, own: { color: '#123456' }, map: { myCustomColor: true }, at: [-50, 0], at2: [50, 0],
                cells: [{ id: 11, x: -50, y: 0, size: 40, color: '#ff3b3b' }, { id: 12, x: 50, y: 0, size: 40, color: '#ff3b3b', isPlayerCell: true }] };
            const a = await draw(Object.assign({ gl: true }, cfg)), b = await draw(Object.assign({ gl: false }, cfg));
            const tag = 'Battle Royale, jelly ' + (jelly ? 'on' : 'off');
            check(tag + ': a cell in its colour in WebGL and Canvas2D', near(a.px, [255, 59, 59]) && near(b.px, [255, 59, 59]), [a.px, b.px, a.gl]);
            check(tag + ': the own cell in my custom colour in WebGL and Canvas2D', near(a.px2, [0x12, 0x34, 0x56]) && near(b.px2, [0x12, 0x34, 0x56]), [a.px2, b.px2]);
        }
        /* "Simplified cell colors" (setting oneColoredSpectator): another player's cell seen through
         * another connection (spectator > 0: a unit's or a Full Map tile's) is drawn in the food
         * colour by both renderers; the main connection's cells, a unit's own cells, viruses,
         * teammates and Teams keep their colour, and no cell's colour is changed (turning it off
         * shows the colours again in the next frame). */
        {
            const FOOD = [0x50, 0x00, 0xff], RED = [255, 59, 59], VIR = [0x33, 0xff, 0x33];
            const foe: Record<string, unknown> = { id: 21, x: -50, y: 0, size: 40, color: '#ff3b3b', targetNick: 'Foe', spectator: 2 };
            const SC: Array<[string, boolean, string, Record<string, unknown>, number[], Record<string, unknown> | null, number[] | null, string]> = [
                ['on, another player\'s cell of a unit', true, ':ffa', foe, FOOD, { id: 22, x: 50, y: 0, size: 40, color: '#ff3b3b', targetNick: 'Foe' }, RED, 'the main connection\'s copy keeps its colour'],
                ['on, a unit\'s own cell', true, ':ffa', foe, FOOD, { id: 23, x: 50, y: 0, size: 40, color: '#ff3b3b', isPlayerCell: true, isPlayerCellMulti: true, spectator: 2 }, RED, 'the unit\'s own cell keeps its colour'],
                ['on, a virus of a unit', true, ':ffa', foe, FOOD, { id: 24, x: 50, y: 0, size: 40, color: '#33ff33', isVirus: true, spectator: 2 }, VIR, 'the virus keeps its colour'],
                ['on, a teammate of a unit', true, ':ffa', foe, FOOD, { id: 25, x: 50, y: 0, size: 40, color: '#ff3b3b', targetNick: 'Mate', spectator: 2 }, RED, 'the teammate keeps its colour'],
                ['on, Teams', true, ':teams', foe, RED, null, null, ''],
                ['off', false, ':ffa', foe, RED, null, null, '']];
            for (const jelly of [false, true]) for (const [name, on, mode, c1, want1, c2, want2, what2] of SC) {
                const cfg: CcDrawConfig = { jelly, mode, play: true, at: [-50, 0], at2: [50, 0], mates: ['Mate'], cells: [c1].concat(c2 ? [c2] : []),
                    map: { oneColoredSpectator: on, virColors: false }, settings: { foodColor: '#5000ff', virusColor: '#33ff33', virusStrokeColor: '#33ff33' } };
                const a = await draw(Object.assign({ gl: true }, cfg)), b = await draw(Object.assign({ gl: false }, cfg));
                const tag = 'simplified cell colours ' + name + ', jelly ' + (jelly ? 'on' : 'off');
                check(tag + ': another player\'s cell of a unit ' + (want1 === FOOD ? 'in the food colour' : 'in its colour') + ' in WebGL and Canvas2D', near(a.px, want1) && near(b.px, want1), [a.px, b.px, a.gl, a.why]);
                if (c2) check(tag + ': ' + what2 + ' in WebGL and Canvas2D', near(a.px2, want2) && near(b.px2, want2), [a.px2, b.px2]);
                check(tag + ': no cell\'s colour changed', a.colors.join() === b.colors.join() && b.colors[0] === '#ff3b3b', [a.colors, b.colors]);
            }
        }
        /* skins: a cell with a valid colour is drawn in it while its skin is not drawable (loading,
         * failed or refused by CORS, dropped from the cache, a video not started, an animated skin
         * still loading), by both renderers; a skin never changes the cell's colour. A ready skin,
         * the second picture of an animated one and a skin the GPU cannot take (drawn by Canvas2D)
         * show the skin. */
        const SKINS: Array<[string, number[] | null]> = [['ready', [0, 0, 255]], ['loading', null], ['failed', null], ['evicted', null], ['video', null], ['animLoading', null],
            ['animSecond', [0, 255, 0]], ['gpuRefused', [0, 0, 255]]];
        /* (jelly on: the states its own resolver tells apart) */
        for (const jelly of [false, true]) for (const [state, skinPx] of SKINS.filter((k) => !jelly || /^(ready|loading|gpuRefused)$/.test(k[0]))) {
            const cells = [{ id: 5, x: 0, y: 0, size: 60, color: '#ff3b3b', targetNick: 'Sk' }];
            const cfg: CcDrawConfig = { jelly, skin: state, map: { customSkins: true }, cells };
            const a = await draw(Object.assign({ gl: true }, cfg)), b = await draw(Object.assign({ gl: false }, cfg));
            const want = skinPx || [255, 59, 59], tag = (jelly ? 'jelly on' : 'jelly off') + ', skin ' + state + ': ' + (skinPx ? 'the skin' : 'the cell colour');
            check(tag + ' in WebGL ' + JSON.stringify(want), near(a.px, want), [a.px, a.gl, a.why]);
            check(tag + ' in Canvas2D ' + JSON.stringify(want), near(b.px, want), b.px);
            check((jelly ? 'jelly on' : 'jelly off') + ', skin ' + state + ': the cell keeps its colour, no error', a.colors[0] === '#ff3b3b' && b.colors[0] === '#ff3b3b' &&
                !a.errors.length && !b.errors.length, [a.colors, b.colors, a.errors, b.errors]);
        }
        /* drawing state: what a cell's skin (jelly clip), shadow, multibox shadow and ring, opponent
         * ring, transparency, contour, nick, mass, teammate indicator and a virus with its glow set
         * is undone by the end of its draw (no save without restore, no clip, alpha, composite,
         * filter, colour, line or shadow left), so the next cell's body is drawn as when it is
         * drawn alone. The same in a WebGL frame (the marks on the overlay). */
        for (const [gl, jelly, contours] of [[false, false, false], [false, true, false], [false, false, true], [false, true, true], [true, false, false], [true, true, false]] as const) {
            const plain = { id: 8, x: 55, y: 55, size: 30, color: '#3366ff' };
            const busy = [
                { id: 6, x: -55, y: -55, size: 45, color: '#ff3b3b', targetNick: 'Dirty', oppColor: '#ffff00' },
                { id: 7, x: 55, y: -55, size: 45, color: '#ff3b3b', targetNick: 'Dirty', isPlayerCell: true, isPlayerCellMulti: true, spectator: 1 },
                { id: 10, x: -55, y: 55, size: 40, color: '#33ff33', isVirus: true }];
            const cfg: CcDrawConfig = { gl, jelly, play: true, focus: 1, skin: 'ready', at: [55, 55], profiles: [{ nick: 'Dirty', color: '#00ffff' }], mates: ['Dirty'],
                map: { customSkins: true, noNames: false, showMass: true, showCellShadows: true, transparentCells: true, transparentSkins: true, oppColors: true,
                    multiBoxShadow: true, teammatesInd: true, virusGlow: true, cellContours: contours },
                settings: { cellsAlpha: 0.6, skinsAlpha: 0.5, textAlpha: 0.7 }, cells: [] };
            const after = await draw(Object.assign({}, cfg, { cells: (busy as Array<Record<string, unknown>>).concat([plain]) }));
            const alone = await draw(Object.assign({}, cfg, { cells: [plain] }));
            const tag = (gl ? 'WebGL frame' : 'Canvas2D') + ', jelly ' + (jelly ? 'on' : 'off') + ', contours ' + (contours ? 'on' : 'off');
            check(tag + ': every cell leaves the drawing state as it found it', after.leaks.length === 0 && after.depth.join() === '0,0', [after.leaks, after.depth]);
            check(tag + ': no clip is left', after.clipFree);
            check(tag + ': the cell after skins, shadows, rings and labels looks as when drawn alone', near(after.px, alone.px) && !near(alone.px, [255, 255, 255]),
                [after.px, alone.px]);
            check(tag + ': no error caught in a cell draw', !after.errors.length, after.errors);
        }
        /* (CC-guard, at the end of this file) */
        await ccGuardChrome(draw, near);
        /* (FM-C07 T12, at the end of this file: WebGL, Canvas2D and PixiJS) */
        await fmT12Chrome(evaluate, draw, near);
    } finally {
        await stop();
    }
}

chromePart().then(() => {
    if (failed) { console.log(failed + ' check(s) failed'); process.exit(1); }
    console.log('all cell colour checks passed');
}, (e: unknown) => { const err = e as { stack?: unknown }; console.log('cellcolors error:', (err && err.stack) || e); process.exit(1); });

/* CC-guard: behaviour the colour fix must keep */
/* Characterization checks of the colours current master gives (a split-cell colour fix is being
 * made elsewhere; these say what it must not change), with the same real code as above: the main
 * parser (L, fed by ccFeed), the Full Map / multibox shared colours (lmMbShareLook, lmMbLookOf)
 * and spect.js's unit parser. These run before the Chrome part resumes (chromePart() above waits
 * for Chrome first), which then draws the colours they gave with both renderers (ccGuardChrome). */
/* opcode 16 as packet() above, with the ejected flag (32) too */
function ccPacket(recs: CellRec[]): DataView {
    const b: number[] = [], u8 = (v: number): void => { b.push(v & 255); }, u16 = (v: number): void => { u8(v); u8(v >>> 8); }, u32 = (v: number): void => { for (let i = 0; i < 4; i++) u8(v >>> (8 * i)); };
    const str = (s: string): void => { for (const ch of Buffer.from(s, 'utf8')) u8(ch); u8(0); };
    u8(16); u16(0);
    recs.forEach(r => {
        const ext = r.food ? 1 : 0;
        const flags = (ext ? 0x80 : 0) | (r.virus ? 1 : 0) | (r.color ? 2 : 0) | (r.skin != null ? 4 : 0) | (r.name != null ? 8 : 0) | (r.ejected ? 32 : 0);
        u32(r.id); u32(r.x || 1000); u32(r.y || 1000); u16(r.size || 100); u8(flags);
        if (ext) u8(ext);
        if (r.color) r.color.forEach(u8);
        if (r.skin != null) str(r.skin);
        if (r.name != null) str(r.name);
    });
    u32(0); u16(0);
    return new DataView(new Uint8Array(b).buffer);
}
const ccFeed = (recs: CellRec[]): void => L.handleMessage(ccPacket(recs));
const ccReset = (o?: Partial<MainParser>): void => {
    reset(o);
    L._colorByRawNick = null;
    g.profiles = [];
    g.defaultmapsettings.myCustomColor = false;
    g.spects = undefined;
};
/* colours the parsers gave, drawn by both renderers in the Chrome part */
const ccDrawn: Array<[string, string | null, Record<string, unknown>, string?]> = [];
/* Checks that fail on master b1e70e9ec (reported with the guard, possibly part of the split
 * colour bug): not counted by default, so this file passes on master; --cc-known runs them as
 * they are. They are left unchanged for the fix to decide on. The six found with the guard pass
 * since the split colour fix (CC-1..8) and are normal checks now; none is parked. */
const CC_KNOWN = ARGS.indexOf('--cc-known') >= 0;
let ccKnownSkipped = 0;
const _ccKnown = (name: string, ok: boolean, info?: unknown): void => { if (CC_KNOWN) check(name + ' (failed on master)', ok, info); else ccKnownSkipped++; };
void _ccKnown;
const ccAll = (ids: number[], want: string): boolean => ids.every((id) => C(id) === want);
const ccCols = (ids: number[]): Array<string | null> => ids.map(C);
function ccGuardNode(): void {
    const GREEN: [number, number, number] = [40, 200, 40], RED: [number, number, number] = [200, 40, 40], BLUE: [number, number, number] = [10, 10, 250];
    /* the shared colours of Full Map / multibox copies (real lmMbShareLook, _lmMbLookSet, lmMbLookOf) */
    /* (with what a shared look reads of a cell: its size and server name, _lmMbSameCell) */
    const lookSrc = cut('function lmMbShareLook(hidden, drawn) {', '/* Nearest copy to `cell` in idx');
    const lookCell = [cut('function _lmMbCellRadius(', '/* Bucket size of the search index'), cut('function _lmMbSrvName(', '/* How far apart two copies')];
    if (!lookSrc || !lookCell[0] || !lookCell[1]) { check('CC-guard: lmMbShareLook / lmMbLookOf found in ogario.v4.js', false); return; }
    vm.runInContext('var _lmMbBuildT = 0;\n' + lookCell.join('\n') + '\n' + lookSrc + '\nthis.lmMbShareLook = lmMbShareLook; this.lmMbLookOf = lmMbLookOf; this._lmMbLookSet = _lmMbLookSet; this.lmMbLooksReset = lmMbLooksReset;', g);
    const lookSet = (srcN: number, raw: string, name: string, color: string): void => g._lmMbLookSet!({ spectator: srcN, _lmGen: 0, _lmRawColor: raw, _lmSrvName: name, color: color, _lmMbLookT: 1 });

    /* 1. food, viruses and ejected mass keep their server colour whatever nick, raw-colour, team
     * and shared colours their server colour has */
    ccReset();
    g.application.teamPlayers = [mate('Pat', '#3366ff')];
    /* Pat: team colour; Foe: first seen in red, a later cell of it with a blue server colour in red */
    ccFeed([{ id: 101, color: GREEN, name: 'Pat', skin: '' }, { id: 102, color: RED, name: 'Foe', skin: '' }]);
    /* Foe died and came back with a blue server colour (with its red cell still alive the blue
     * one is another player of that nick, which keeps its own colour: section 6) */
    L.indexedCells[102].removeCell();
    ccFeed([{ id: 103, color: BLUE, name: 'Foe', skin: '' }]);
    check('CC-guard: setup: the teammate in its team colour, the nick in its first colour', C(101) === '#3366ff' && C(103) === hex(...RED), [C(101), C(103)]);
    ccFeed([{ id: 104, color: GREEN, food: true, size: 10 }, { id: 105, color: BLUE, food: true, size: 10 },
        { id: 106, color: GREEN, virus: true, size: 100 }, { id: 107, color: BLUE, virus: true, size: 100 }]);
    check('CC-guard: food with a teammate\'s / a nick\'s server colour keeps its server colour', C(104) === hex(...GREEN) && C(105) === hex(...BLUE), ccCols([104, 105]));
    check('CC-guard: a virus with a teammate\'s / a nick\'s server colour keeps its server colour', C(106) === hex(...GREEN) && C(107) === hex(...BLUE), ccCols([106, 107]));
    ccFeed([{ id: 106, color: RED }, { id: 104, color: RED }]);
    check('CC-guard: a later colour for a virus or a pellet is not applied (as before)', C(106) === hex(...GREEN) && C(104) === hex(...GREEN), ccCols([106, 104]));
    ccFeed([{ id: 108, color: GREEN, ejected: true, size: 38 }, { id: 109, color: BLUE, ejected: true, size: 38 }]);
    check('CC-guard: ejected mass with a teammate\'s / a nick\'s server colour keeps its server colour', C(108) === hex(...GREEN) && C(109) === hex(...BLUE), ccCols([108, 109]));
    /* the same with Full Map / multibox on and a shared colour stored for those server colours */
    ccReset();
    g.lmMbLooksReset!();
    g.spects = [{}];
    lookSet(0, hex(...GREEN), '', '#ff00ff');
    lookSet(0, hex(...BLUE), '', '#ff00ff');
    ccFeed([{ id: 111, color: GREEN, food: true, size: 10 }, { id: 112, color: BLUE, virus: true, size: 100 }, { id: 113, color: GREEN, ejected: true, size: 38 }]);
    check('CC-guard: Full Map shared colour: food keeps its server colour', C(111) === hex(...GREEN), C(111));
    check('CC-guard: Full Map shared colour: a virus keeps its server colour', C(112) === hex(...BLUE), C(112));
    check('CC-guard: Full Map shared colour: ejected mass keeps its server colour', C(113) === hex(...GREEN), C(113));
    {
        const vir: MateLookCell = { isVirus: true, color: '#33ff33', _lmRawColor: '#33ff33', spectator: 1, _lmGen: 0 };
        const cell: MateLookCell = { color: '#ff0000', _lmRawColor: '#ff0000', spectator: 0, _lmGen: 0 };
        g.lmMbShareLook!(vir, cell); g.lmMbShareLook!(cell, vir);
        check('CC-guard: lmMbShareLook leaves a virus and the cell matched with it as they are', vir.color === '#33ff33' && cell.color === '#ff0000' && !vir._lmMbLook && !cell._lmMbLook, [vir.color, cell.color]);
    }
    g.lmMbLooksReset!();

    /* 2. own cells (P1): the profile colour (my custom colour) on every piece, named or not, also
     * after later records */
    ccReset();
    g.profiles = [{ nick: 'Me', color: '#123456' }];
    g.defaultmapsettings.myCustomColor = true;
    L.playerCellIDs = [121, 122, 123, 124];
    ccFeed([{ id: 121, color: RED, name: 'Me', skin: '' }]);
    ccFeed([{ id: 122, color: RED, name: 'Me', skin: '' }, { id: 123, color: RED, size: 50 }]);
    check('CC-guard: own cells: the named and the nameless split piece in the profile colour', ccAll([121, 122, 123], '#123456'), ccCols([121, 122, 123]));
    ccFeed([{ id: 121, size: 120 }, { id: 124, size: 50 }]);
    ccFeed([{ id: 124, color: RED }]);
    check('CC-guard: own cells: records without colour keep it, a piece whose colour comes later takes it', ccAll([121, 122, 123, 124], '#123456'), ccCols([121, 122, 123, 124]));
    ccFeed([{ id: 121, color: RED, name: 'Me' }, { id: 123, color: RED }]);
    check('CC-guard: own cells: a later record with the same server colour keeps the profile colour', ccAll([121, 123], '#123456'), ccCols([121, 123]));
    /* drawn in the profile colour while my custom colour is on (lmOwnBodyColor), whatever colour the cell has */
    ccDrawn.push(['own cell (P1), my custom colour on', C(121), { isPlayerCell: true }, '#123456']);
    g.profiles = [];
    g.defaultmapsettings.myCustomColor = false;

    /* 3. Teams: the server's team colours, no nick, teammate or raw-colour colour */
    ccReset({ gameMode: ':teams' });
    L.cellcolors.Tim = '#abcdef';
    g.application.teamPlayers = [mate('Tim', '#3366ff')];
    ccFeed([{ id: 131, color: RED, name: 'Tim', skin: '' }, { id: 132, color: BLUE, name: 'Ann', skin: '' }]);
    ccFeed([{ id: 133, color: RED, size: 50 }, { id: 134, color: RED, name: 'Tim', skin: '' }, { id: 135, color: BLUE, size: 50 }]);
    ccFeed([{ id: 131, color: RED }, { id: 133, size: 60 }]);
    check('CC-guard: Teams: a player with a teammate and a nick colour is in its server team colour, every piece', ccAll([131, 133, 134], hex(...RED)), ccCols([131, 133, 134]));
    check('CC-guard: Teams: another team\'s player and its nameless piece in their server colour', ccAll([132, 135], hex(...BLUE)), ccCols([132, 135]));
    check('CC-guard: Teams: no nick colour is remembered', L.cellcolors.Tim === '#abcdef' && !L.cellcolors.Ann, [L.cellcolors.Tim, L.cellcolors.Ann]);
    ccDrawn.push(['Teams player', C(131), {}]);
    g.application.teamPlayers = [];

    /* 4. a teammate on the Legend Mod relay that keeps its colour: one colour across splits.
     * Party: the server colour (no nick or teammate colour there); Expanding Land: the sent colour. */
    ccReset({ gameMode: ':party' });
    g.application.teamPlayers = [mate('Pal', '#3366ff')];
    ccFeed([{ id: 141, color: GREEN, name: 'Pal', skin: '' }]);
    ccFeed([{ id: 142, color: GREEN, size: 50 }, { id: 143, color: GREEN, name: 'Pal', skin: '' }]);
    ccFeed([{ id: 141, size: 90 }, { id: 144, color: GREEN, size: 40 }, { id: 142, color: GREEN }]);
    ccFeed([{ id: 145, size: 40 }]); ccFeed([{ id: 145, color: GREEN }]);
    check('CC-guard: Party: a relay teammate keeps its server colour on every piece across splits', ccAll([141, 142, 143, 144, 145], hex(...GREEN)), ccCols([141, 142, 143, 144, 145]));
    ccReset({ serverType: 'expandingland', isLegendWorld: true });
    g.application.teamPlayers = [mate('Pal', '#3366ff')];
    ccFeed([{ id: 151, color: GREEN, name: 'Pal', skin: '' }]);
    ccFeed([{ id: 152, color: GREEN, size: 50 }, { id: 153, color: GREEN, name: 'Pal', skin: '' }]);
    ccFeed([{ id: 151, size: 90 }, { id: 154, color: GREEN, size: 40 }, { id: 152, color: GREEN }, { id: 151, color: GREEN, name: 'Pal' }]);
    check('CC-guard: Expanding Land: a relay teammate in its sent colour on every piece across splits', ccAll([151, 152, 153, 154], '#3366ff'), ccCols([151, 152, 153, 154]));
    ccDrawn.push(['relay teammate', C(152), {}]);
    g.application.teamPlayers = [];

    /* 5. plain play: a named enemy whose server colour stays the same is one colour across splits
     * (named and nameless pieces, a nameless piece before the named one, records without colour) */
    ccReset();
    ccFeed([{ id: 162, color: RED, size: 50 }]);
    ccFeed([{ id: 161, color: RED, name: 'Enemy', skin: '' }]);
    ccFeed([{ id: 163, color: RED, size: 50 }, { id: 164, color: RED, name: 'Enemy', skin: '' }, { id: 161, size: 80 }]);
    ccFeed([{ id: 165, size: 40 }]); ccFeed([{ id: 165, color: RED }, { id: 162, color: RED }, { id: 163, color: RED, name: 'Enemy' }]);
    check('CC-guard: plain play: a named enemy with a stable server colour is one colour on every piece', ccAll([161, 162, 163, 164, 165], hex(...RED)), ccCols([161, 162, 163, 164, 165]));
    ccDrawn.push(['enemy, named piece', C(161), {}], ['enemy, nameless piece', C(162), {}]);

    /* 6. two players of one nick with different server colours keep their own colours */
    ccReset();
    ccFeed([{ id: 171, color: RED, name: 'Dup', skin: '' }]);
    ccFeed([{ id: 172, color: BLUE, name: 'Dup', skin: '' }]);
    ccFeed([{ id: 173, color: RED, size: 50 }, { id: 174, color: BLUE, size: 50 }]);
    check('CC-guard: plain play: two players of one nick keep their own server colours', C(171) === hex(...RED) && C(172) === hex(...BLUE), ccCols([171, 172]));
    check('CC-guard: plain play: their nameless pieces keep their own server colours', C(173) === hex(...RED) && C(174) === hex(...BLUE), ccCols([173, 174]));
    /* the shared colours are kept per server colour too: one nick's two players do not share one */
    g.lmMbLooksReset!();
    lookSet(2, '#110000', 'Dup', '#ff0000');
    lookSet(2, '#000011', 'Dup', '#0000ff');
    const la = g.lmMbLookOf!(2, 0, '#110000', 'Dup'), lb = g.lmMbLookOf!(2, 0, '#000011', 'Dup');
    check('CC-guard: shared colours: two players of one nick keep their own', !!la && !!lb && la.c === '#ff0000' && lb.c === '#0000ff', [la, lb]);
    g.lmMbLooksReset!();

    /* 7. multibox units (spect.js): a unit's own cells in its slot profile's colour, two units with
     * different profiles each in their own, a main copy matched with a unit's own cell takes that
     * unit's colour and the other unit keeps its own (the vm set-up of fullmapfood.js) */
    const spectSrc = _lmReadSource(_lmResolvePath('ogario/spect.js')).replace(/\r\n/g, '\n');
    const sl = (from: string, to: string): string => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); if (a < 0 || b < 0) throw new Error('not found in ogario.v4.js: ' + (a < 0 ? from : to)); return src.slice(a, b); };
    const h = { console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Buffer, Map, Set, Array, Float64Array, Int32Array } as unknown as SpectVmCtx;
    h.window = h;
    vm.createContext(h);
    vm.runInContext([
        sl('var LM_UNIT_ID_STEP = ', 'var _lmMbGridTime = -1;'),
        sl('function _lmMbStalled(sp, now) {', '/* the speed taken for a copy with one packet so far'),
        sl('var _lmSrcObs = new Map();', 'var LM_MB_RING_MIN_SCREEN_PX'),
        'var _lmMbBuildT = 0;',
        sl('function _lmMbCellRadius(', '/* Bucket size of the search index'),
        sl('function _lmMbSrvName(', '/* How far apart two copies'),
        sl('function lmMbShareLook(hidden, drawn) {', '/* Nearest copy to `cell` in idx'),
        /* (the hide step's search index a look share reads, _lmMbShareClear: empty here) */
        sl('function _lmMbIndexNew() {', '/* A main-connection cell can only be hidden'),
        sl('var _lmMbDoCov = [], _lmMbDoRect', 'function lmMbFrameHide() {'),
        /* Does the main connection or a verified spectator (_lmMbDoCov) see this cell? */
        sl('/* Does the main connection or a verified spectator (_lmMbDoCov) see this cell? */', 'var _lmMbPosC = '),
        'var _DEATH_SLOWMO_ANIM = 600;',
        'var defaultmapsettings = { virusesRange: true, animation: 120, shortMass: false, virMassShots: false, rainbowFood: true, myCustomColor: true };',
        'var defaultSettings = { foodColor: "#5000ff", foodSize: 0 };',
        'var application = { mbSlots: [0, 1, 2], selectedProfile: 0, selectedOldProfile: 1, teamPlayers: [] };',
        'var profiles = [{ nick: "Me", color: "#123456" }, { nick: "U2", color: "#aa0000" }, { nick: "U3", color: "#00aa00" }];',
        'function lmMultiboxPositionTwin() { return null; }',
        sl('    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n') + '    }).call(ogarbasicassembly.prototype);',
        'window.legendmod1 = ogarbasicassembly;',
        'window.lmCellIdx = { push: indexedPush, of: lmIdxOf, remove: lmIdxRemove, filter: lmIdxFilter };',
        'var LM = { cells: [], food: [], viruses: [], foodMulti: [], playerCells: [], playerCellIDs: [], playerCellsMulti: [], removedCells: [], indexedCells: {}, fbOnline: [], cellcolors: {}, time: 0, showFood: true, gameMode: ":ffa",',
        '  rgb2Hex: function (r, g, b) { return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); }, vanillaskins: function () { } };',
        'window.legendmod = LM; var legendmod = LM; window.spects = [];',
        'this.LM = LM;'
    ].join('\n'), h);
    vm.runInContext(spectSrc + '\nthis.Spect = Spect;', h);
    const unit = (number: number): SpectInst => {
        const sp = Object.create(h.Spect.prototype) as SpectInst;
        Object.assign(sp, { number, player: true, integrity: true, active: true, foodCalibrated: true, nick: null, playerCellIDs: [], time: 0, connectionGeneration: 1 });
        sp._lmFeedOk = function () { return true; };
        h.spects.push(sp);
        return sp;
    };
    /* spect.js's update body (as fullmapfood.js): eats, cells (id, x, y, size, flags, ext, colour[, skin][, name]), 0, removes */
    interface SpRec { id: number; x?: number; y?: number; size?: number; color?: number; name?: string; skin?: string }
    const spPacket = (cells: SpRec[]): Buffer => {
        const b = Buffer.alloc(16 + cells.reduce((n, c) => n + 20 + (c.name != null ? c.name.length + 1 : 0) + (c.skin != null ? c.skin.length + 1 : 0), 0));
        let o = 0;
        b.writeUInt16LE(0, o); o += 2;
        for (const c of cells) {
            b.writeUInt32LE(c.id, o); b.writeInt32LE(c.x || 500, o + 4); b.writeInt32LE(c.y || 500, o + 8); b.writeUInt16LE(c.size || 60, o + 12); o += 14;
            b.writeUInt8(128 | (c.color != null ? 2 : 0) | (c.name != null ? 8 : 0) | (c.skin != null ? 4 : 0), o++); b.writeUInt8(0, o++);
            if (c.color != null) { b.writeUInt8((c.color >> 16) & 255, o++); b.writeUInt8((c.color >> 8) & 255, o++); b.writeUInt8(c.color & 255, o++); }
            if (c.skin != null) { o += b.write(c.skin, o, 'latin1'); b.writeUInt8(0, o++); }
            if (c.name != null) { o += b.write(c.name, o, 'latin1'); b.writeUInt8(0, o++); }
        }
        b.writeUInt32LE(0, o); o += 4;
        b.writeUInt16LE(0, o); o += 2;
        return b.slice(0, o);
    };
    const u2 = unit(1), u3 = unit(2);
    const sc = (raw: number): SpectCell => h.LM.indexedCells[u2.newID(raw)];
    u2.updateCells(spPacket([{ id: 810, name: 'Old', skin: 'oldskin', color: 0x28323c }]), 0);
    u2.updateCells(spPacket([{ id: 810, size: 61 }]), 0);
    check('#95 secondary omitted name and skin retained', sc(810)._lmSrvName === 'Old' && sc(810).skin === 'oldskin');
    u2.updateCells(spPacket([{ id: 810, name: '', skin: '' }]), 0);
    check('#95 secondary explicit empty server name clears identity', sc(810)._lmSrvName === '' && sc(810).targetNick === '');
    check('#95 secondary explicit empty skin clears prior asset', !sc(810).skin);
    u2.playerCellIDs = [u2.newID(811)];
    u2.updateCells(spPacket([{ id: 811, name: 'U2', skin: 'firstvanilla', color: 0xc80000 }]), 0);
    const own = sc(811);
    check('#95 secondary own initial server skin retained for empty custom profile', own._lmSrvSkin === 'firstvanilla' && own.skin === 'firstvanilla');
    u2.updateCells(spPacket([{ id: 811, skin: 'secondvanilla' }]), 0);
    check('#95 secondary own late server skin retained', own._lmSrvSkin === 'secondvanilla' && own.skin === 'secondvanilla');
    u2.updateCells(spPacket([{ id: 811, skin: '' }]), 0);
    check('#95 secondary own explicit skin removal', own._lmSrvSkin === '' && own.skin === '');
    h.profiles[1].skinURL = 'https://example.test/p2.png'; own.skin = h.profiles[1].skinURL;
    u2.updateCells(spPacket([{ id: 811, skin: 'thirdvanilla' }]), 0);
    check('#95 secondary server update preserves assigned custom profile', own.skin === 'https://example.test/p2.png' && own._lmSrvSkin === 'thirdvanilla');
    u2.updateCells(spPacket([{ id: 811, size: 61 }]), 0);
    check('#95 secondary omitted skin preserves saved server asset and profile', own.skin === 'https://example.test/p2.png' && own._lmSrvSkin === 'thirdvanilla');
    h.profiles[1].skinURL = ''; u2._lmRefreshProfileSkin();
    check('#95 secondary returning to empty custom profile restores latest server asset', own.skin === 'thirdvanilla');
    h.profiles[1].skinURL = 'https://example.test/p2.png'; u2._lmRefreshProfileSkin();
    own.targetNick = 'Local'; own._lmSrvName = 'Server';
    u2._lmOwnClear(true);
    check('#95 P2 ClearOwned restores server appearance on live cell', !own._lmProfileSkin && own.skin === 'thirdvanilla' && own.targetNick === 'Server' && own.color === hex(200, 0, 0));
    check('#95 P2 ClearOwned preserves world object and empties ownership', sc(811) === own && !own.removed && !own._lmOwner && !own.isPlayerCell && !own.isPlayerCellMulti && !u2.playerCellIDs.length && !u2.getOwnPlayerCells().length);
    h.profiles[1].skinURL = ''; u2.playerCellIDs = [u2.newID(811)]; u2._lmAdoptOwn(own);
    check('#95 P2 readoption with empty profile does not inherit old custom asset', own.skin === 'thirdvanilla' && own._lmSrvSkin === 'thirdvanilla' && own._lmOwner === u2);
    h.profiles[1].skinURL = 'https://example.test/p2.png'; u2._lmRefreshProfileSkin();
    u2._lmOwnDrop(own); check('#95 ordinary removal preserves existing fade skin', own.skin === 'https://example.test/p2.png'); own.removeCell(); h.profiles[1].skinURL = '';
    u2.playerCellIDs = [u2.newID(11), u2.newID(12), u2.newID(13)];
    u3.playerCellIDs = [u3.newID(11), u3.newID(12)];
    const ucol = (sp: SpectInst, raw: number): string | null => { const c = h.LM.cells.find((x) => x._lmRawId === raw && x.spectator === sp.number); return c ? c.color : 'none'; };
    u2.updateCells(spPacket([{ id: 11, name: 'U2', color: 0xc80000 }]), 0);
    u3.updateCells(spPacket([{ id: 11, name: 'U3', color: 0xc80000 }]), 0);
    u2.updateCells(spPacket([{ id: 12, color: 0xc80000, size: 40 }, { id: 13, name: 'U2', color: 0xc80000, size: 40 }, { id: 11, size: 50 }]), 0);
    u3.updateCells(spPacket([{ id: 12, color: 0xc80000, size: 40 }, { id: 11, color: 0xc80000 }]), 0);
    check('CC-guard: multibox: a unit\'s own cells (named and nameless pieces) in its slot profile colour', [11, 12, 13].every((r) => ucol(u2, r) === '#aa0000'), [11, 12, 13].map((r) => ucol(u2, r)));
    check('CC-guard: multibox: a second unit with another profile keeps its own colour', [11, 12].every((r) => ucol(u3, r) === '#00aa00'), [11, 12].map((r) => ucol(u3, r)));
    {
        const own2 = h.LM.cells.find((x) => x._lmRawId === 11 && x.spectator === 1)!;
        /* the main copy at the own cell's place and size, both inside both connections' fresh
         * views: a look is shared only between copies proven to be one cell (_lmMbSameCell) */
        const mainCopy = { color: '#b42424', _lmRawColor: '#b42424', _lmSrvName: 'U2', spectator: 0, _lmGen: 0, x: own2.x, y: own2.y, size: own2.size, targetSize: own2.targetSize };
        Object.assign(h.LM, { srvViewMinX: -1e5, srvViewMinY: -1e5, srvViewMaxX: 1e5, srvViewMaxY: 1e5, _lmLastWorldUpdate: Date.now() });
        Object.assign(u2, { time: Date.now(), _lmCoverageOk: () => true, _lmServerViewDisplay: (out: number[]) => { out[0] = out[1] = -1e5; out[2] = out[3] = 1e5; return out; } });
        h.lmMbShareLook(mainCopy, own2);
        u3.updateCells(spPacket([{ id: 14, color: 0xc80000, size: 40 }]), 0);
        check('CC-guard: multibox: the main copy of a unit\'s own cell takes that unit\'s colour', mainCopy.color === '#aa0000' && own2.color === '#aa0000', [mainCopy.color, own2.color]);
        check('CC-guard: multibox: ... and the other unit\'s cells keep theirs', [11, 12].every((r) => ucol(u3, r) === '#00aa00'), [11, 12].map((r) => ucol(u3, r)));
        ccDrawn.push(['unit P2 own cell', ucol(u2, 11), { isPlayerCell: true, isPlayerCellMulti: true, spectator: 1 }],
            ['unit P3 own cell', ucol(u3, 11), { isPlayerCell: true, isPlayerCellMulti: true, spectator: 2 }]);
    }
}
try { ccGuardNode(); } catch (e: unknown) { const err = e as { stack?: unknown }; check('CC-guard: the node checks ran', false, String((err && err.stack) || e)); }

/* CC-12..16 (split-cell colour recheck, 2026-11-30): the real colour registry of the players'
 * pieces in a context of its own (a clean registry, LM.time 100, _lmMbBuildT 10; cap: a low
 * LM_MB_LOOKS_MAX that only takes the cap's path), pieces as the parsers leave them. CC-17 (the
 * hide step's look share): fullmaptwin.js. */
function ccLooks(cap?: number, over?: number): CcLooksVm {
    const x = { Math, Map, Number, String, Array, Object, isFinite, Infinity, NaN } as unknown as CcLooksVm;
    x.window = x;
    x.legendmod = { time: 100, indexedCells: null };
    vm.createContext(x);
    vm.runInContext(looksRadius + '\nvar _lmMbBuildT = 10, _lmMbAll = { n: 0 };\n' + looks + (cap ? '\nLM_MB_LOOKS_MAX = ' + cap + ';' : '') +
        (over !== undefined ? '\nLM_MB_LOOKS_OVER = ' + over + ';' : ''), x);
    x.c = (s: number, raw: string, col: string, name?: string, px?: number) => ({ spectator: s, _lmGen: 1, _lmServerColor: raw, _lmSrvName: name || '', color: col, _lmMbLookT: 10, x: px || 0, y: 0,
        targetX: px || 0, targetY: 0, size: 100 });
    /* a record of the piece with a colour, as both parsers store it */
    x.put = (o: MateLookCell, name: string, col?: string, auth?: boolean) => x.lmMbApplyLook(o, x.lmMbLookPut(o.spectator, o._lmGen, o._lmServerColor!, name, col || o.color, !!auth, o, o.x, 0, 100));
    return x;
}
function ccRecheckNode(): void {
    const keyOf = (o: MateLookCell): string | null => o._lmMbLookE ? o._lmMbLookE.k : null;
    /* CC-12: a nameless piece given its named player's look (lmMbRawName) went to the nameless look
     * of its colour at the share step's store (_lmMbLookSet), and kept the player's old colour */
    const cc12 = () => {
        const x = ccLooks(), p = x.c(3, '#ff00ff', '#0000ee', 'X'), q = x.c(3, '#ff00ff', '#0000ee', '', 30);
        x.lmMbApplyLook(p, x.lmMbLookPut(3, 1, '#ff00ff', 'X', '#0000ee', true));
        x.lmMbRawNote(3, 1, '#ff00ff', 'X', p._lmMbLookE, false, 0, 0, 100);
        x.lmMbApplyLook(q, x.lmMbLookPut(3, 1, '#ff00ff', x.lmMbRawName(3, 1, '#ff00ff', 30, 0, 100), '#ee00ee', false, q, 30, 0, 100));
        return { x, p, q };
    };
    let s = cc12();
    s.x._lmMbLookSet(s.q, false);
    s.x._lmMbLookSet(s.q, false);
    const k12 = keyOf(s.q), nm12 = typeof s.x.lmMbLookName === 'function' ? s.x.lmMbLookName(s.q, 3, 1, '#ff00ff') : '(no resolver)';
    s.x.lmMbLookPut(3, 1, '#ff00ff', 'X', '#00ee00', true);
    check('CC-12: a nameless piece in its named player\'s look keeps it at the share step (one resolver with the parsers) and takes its next colour',
        k12 === '3.1|#ff00ff|X' && nm12 === 'X' && s.p.color === '#00ee00' && s.q.color === '#00ee00', [k12, nm12, s.p.color, s.q.color]);
    const sub12: string[] = [];
    for (const [what, f, want] of [['the same name later', (q: MateLookCell) => { q._lmSrvName = 'X'; }, '3.1|#ff00ff|X'], ['another name', (q: MateLookCell) => { q._lmSrvName = 'Y'; }, '3.1|#ff00ff|Y'],
        /* FM-C01-A: with no split group of its own there it has no look (not the bare nameless one) */
        ['another server colour', (q: MateLookCell) => { q._lmServerColor = '#00ffff'; }, null], ['a new socket', (q: MateLookCell) => { q._lmGen = 2; }, null],
        ['the registry emptied', (_q: MateLookCell, x: CcLooksVm) => { x.lmMbLooksReset(); }, null]] as Array<[string, (q: MateLookCell, x: CcLooksVm) => void, string | null]>) {
        s = cc12();
        f(s.q, s.x);
        s.x._lmMbLookSet(s.q, false);
        if (keyOf(s.q) !== want) sub12.push(what + ': ' + keyOf(s.q));
        /* (a piece that left the player's look takes none of its later colours) */
        if (!want) {
            const was = s.q.color;
            s.x.lmMbLookPut(3, 1, '#ff00ff', 'X', '#00ee00', true);
            if (s.q.color !== was) sub12.push(what + ': took the player\'s next colour ' + s.q.color);
        }
    }
    check('CC-12: ... until its server name, another server colour, a new socket or an emptied registry says otherwise', !sub12.length, sub12);
    /* FM-C01-A: nameless pieces without a split group (none given, the registry emptied, an older
     * caller's bare nameless look) never share the bare look of their server colour at the share
     * step; a piece in a live group keeps it (also its cached key) and a piece moved to another
     * group of that colour takes that one */
    {
        const x = ccLooks(), a = x.c(6, '#123123', '#aa0000', '', 0), b = x.c(6, '#123123', '#bb0000', '', 5000);
        const ea = x._lmMbLookSet(a, false), eb = x._lmMbLookSet(b, false);
        const bare = x.lmMbLookPut(6, 1, '#123123', '', '#cc0000', false);
        const o = x.c(6, '#123123', '#dd0000', '', 9000);
        x.lmMbApplyLook(o, bare);
        const eo = x._lmMbLookSet(o, false);
        const g1 = x.c(6, '#123123', '#123123', '', 0), g2 = x.c(6, '#123123', '#123123', '', 20000);
        x.put(g1, '');
        x.put(g2, '');
        const k1 = keyOf(g1), s1 = x._lmMbLookSet(g1, false), s2 = x._lmMbLookSet(g1, false);
        x.lmMbApplyLook(g1, g2._lmMbLookE!);
        const s3 = x._lmMbLookSet(g1, false);
        check('FM-C01-A: nameless pieces with no split group take no shared look at the share step (not the bare one of their colour); a group look is kept and followed',
            !ea && !eb && a.color === '#aa0000' && b.color === '#bb0000' && !!bare && !eo && keyOf(o) === null && o.color === '#cc0000' &&
            !!k1 && k1.indexOf('\u0001') > 0 && !!s1 && s1.k === k1 && s2 === s1 && !!s3 && s3 === g2._lmMbLookE && s3.k !== k1,
            [!!ea, !!eb, a.color, b.color, !!eo, keyOf(o), o.color, k1, s1 && s1.k, s3 && s3.k]);
        /* the copy-only share of a piece in a group with a copy that has none: the group takes the
         * older colour at once; the copy without a group spreads nothing to other pieces */
        const y = ccLooks(), h = y.c(7, '#456456', '#456456', '', 0), sib = y.c(7, '#456456', '#456456', '', 150), other = y.c(7, '#456456', '#456456', '', 9000);
        y.put(h, '');
        y.put(sib, '');
        y.put(other, '');
        const d = y.c(8, '#789789', '#0000ee', '', 0);
        d._lmMbLookT = 1;
        y._lmMbSameCell = () => true;
        y.lmMbShareLook(h, d);
        check('FM-C01-A: a copy without a group shares its older colour with the matched copy, whose split group takes it at once; other nameless players keep theirs',
            h.color === '#0000ee' && sib.color === '#0000ee' && other.color === '#456456' && keyOf(d) === null, [h.color, sib.color, other.color, keyOf(d)]);
    }
    /* CC-13: a nameless piece in reach of two nameless groups of its colour took the nearest (on a
     * tie the first listed) for good; it gets a group of its own unless one group is in reach */
    const grp = (rev: boolean, nx: number): string => {
        const x = ccLooks(), a = x.c(4, '#aa0000', '#aa0000', '', 0), b = x.c(4, '#aa0000', '#bb0000', '', 1000), n = x.c(4, '#aa0000', '#cc0000', '', nx);
        for (const o of rev ? [b, a] : [a, b]) x.put(o, '');
        x.put(n, '');
        return n._lmMbLookE === a._lmMbLookE ? 'a' : n._lmMbLookE === b._lmMbLookE ? 'b' : n.color === '#cc0000' ? 'own' : n.color;
    };
    const g13 = ([[500, 'own'], [450, 'own'], [5000, 'own'], [150, 'a'], [850, 'b']] as Array<[number, string]>).map(([nx, want]) => [grp(false, nx), grp(true, nx)].join(',') === want + ',' + want ? '' : nx + ': ' + grp(false, nx) + ',' + grp(true, nx)).filter(Boolean);
    check('CC-13: a nameless piece in reach of two groups (tie, unequal, either order) takes neither; one in reach of one takes it, of none its own', !g13.length, g13);
    {
        /* a named player of that colour and a nameless group both in reach (lmMbRawName) */
        const x = ccLooks(), X = x.c(4, '#aa0000', '#0000ee', 'X', 0), G = x.c(4, '#aa0000', '#aa0000', '', 300), n = x.c(4, '#aa0000', '#aa0000', '', 150);
        x.put(X, 'X');
        x.lmMbRawNote(4, 1, '#aa0000', 'X', X._lmMbLookE, false, 0, 0, 100);
        x.put(G, '');
        const nm = x.lmMbRawName(4, 1, '#aa0000', 150, 0, 100);
        x.put(n, nm);
        /* private server (split pieces nameless first): the named player seen once two groups are in its reach */
        const y = ccLooks(), g1 = y.c(4, '#aa0000', '#aa0000', '', -400), g2 = y.c(4, '#aa0000', '#aa0000', '', 400), Y = y.c(4, '#aa0000', '#0000ee', 'Y', 0);
        y.put(g1, '');
        y.put(g2, '');
        y.put(Y, 'Y');
        y.lmMbRawNote(4, 1, '#aa0000', 'Y', Y._lmMbLookE, true, 0, 0, 100);
        const late = y.lmMbLookPut(4, 1, '#aa0000', 'Z', '#dd0000', false, g1, -400, 0, 100);
        check('CC-13: neither the named player nor the nameless group near both takes the piece; two groups near a named piece keep their looks; a late name decides',
            nm === '' && n._lmMbLookE !== X._lmMbLookE && n._lmMbLookE !== G._lmMbLookE && g1.color === '#aa0000' && g2.color === '#aa0000' && !!late && late.k === '4.1|#aa0000|Z',
            [nm, keyOf(n), g1.color, g2.color, late && late.k]);
    }
    /* CC-14: the cap dropped a look with live pieces: they kept it and the player's next piece got
     * a new one (two colours) */
    {
        const x = ccLooks(3), a = x.c(1, '#ff00ff', '#0000ee', 'X'), b = x.c(1, '#ff00ff', '#ee00ee', 'X');
        x.put(a, 'X');
        ['#111111', '#222222', '#333333'].forEach((r, i) => x.lmMbLookPut(1, 1, r, 'N' + i, r, false));
        x.put(b, 'X');
        const y = ccLooks(10), live: MateLookCell[] = [];
        for (let i = 0; i < 10; i++) { const o = y.c(1, '#0000' + (10 + i), '#0000' + (10 + i), 'P' + i); y.put(o, 'P' + i); live.push(o); }
        y.lmMbLookPut(1, 1, '#ffffff', 'New', '#ffffff', false);
        const lostY = live.filter((o) => y._lmMbLooks.get(o._lmMbLookE!.k) !== o._lmMbLookE).length, nb = y.c(1, '#000018', '#ffffff', 'P8');
        y.put(nb, 'P8');
        /* at the bound (LM_MB_LOOKS_OVER 0 here): no new key, no live look dropped */
        const z = ccLooks(4, 0), zl: MateLookCell[] = [];
        for (let i = 0; i < 4; i++) { const o = z.c(1, '#0000' + (10 + i), '#0000' + (10 + i), 'P' + i); z.put(o, 'P' + i); zl.push(o); }
        const zn = z.lmMbLookPut(1, 1, '#ffffff', 'New', '#ffffff', false), lostZ = zl.filter((o) => z._lmMbLooks.get(o._lmMbLookE!.k) !== o._lmMbLookE).length;
        check('CC-14: at the cap no live look is dropped (the auditor\'s fixture, a run of 10 live looks; at the bound no new key)',
            a._lmMbLookE === b._lmMbLookE && b.color === '#0000ee' && !lostY && nb._lmMbLookE === live[8]._lmMbLookE && nb.color === live[8].color &&
            zn === null && !lostZ && z._lmMbLooks.size === 4, [b.color, lostY, nb.color, zn && zn.k, lostZ, z._lmMbLooks.size]);
        /* realistic pressure: 40 players with live pieces among 3000 passing nicks and looks, cap 64;
         * then 20 of them gone (their looks go first) */
        const w = ccLooks(64), pl: Array<MateLookCell & { removed?: boolean }> = [];
        for (let i = 0; i < 40; i++) { const o = w.c(2, '#1' + (10000 + i), '#1' + (10000 + i), 'L' + i); w.put(o, 'L' + i); pl.push(o); }
        let lostW = 0, maxW = 0;
        for (let i = 0; i < 3000; i++) {
            if (i % 3) w.lmMbNickOwns(2, 1, '#2' + (10000 + i), 'n' + i);
            else w.lmMbLookPut(2, 1, '#3' + (10000 + i), 'm' + i, '#123456', false);
            if (i === 1500) for (let j = 0; j < 20; j++) pl[j].removed = true;
            maxW = Math.max(maxW, w._lmMbLooks.size);
        }
        for (let j = 20; j < 40; j++) if (w._lmMbLooks.get(pl[j]._lmMbLookE!.k) !== pl[j]._lmMbLookE) lostW++;
        /* (past the cap only while the oldest keys are live, bounded; back at it) */
        const endW = w._lmMbLooks.size, overW = w.LM_MB_LOOKS_OVER === undefined ? 0 : w.LM_MB_LOOKS_OVER;
        check('CC-14: pressure (40 live players, 3000 passing keys, cap 64): no live look lost, the map bounded and back at the cap', !lostW && maxW <= 64 + overW && endW <= 64, [lostW, maxW, endW]);
    }
    /* CC-15: the share step's store of a forced look (an own cell's profile colour, Party's main
     * colour) passed the unchanged look without making it forced; and a copy of another connection
     * with the same colour, time, colour and name took the first one's look */
    {
        const x = ccLooks(), o = x.c(2, '#00ff00', '#00ee00', 'F');
        x.put(o, 'F');
        const e0 = x._lmMbLookSet(o, false), e1 = x._lmMbLookSet(o, false), e2 = x._lmMbLookSet(o, true), f2 = e2 && e2.f, e3 = x._lmMbLookSet(o, true);
        o.spectator = 5;
        const e4 = x._lmMbLookSet(o, false);
        x.lmMbLooksReset();
        const e5 = x._lmMbLookSet(o, false);
        check('CC-15: the share step\'s store: plain then forced makes the look forced, the same again passes, another connection or an emptied registry stores anew',
            e0 === e1 && e2 === e0 && f2 === true && e3 === e2 && !!e4 && e4.k === '5.1|#00ff00|F' && !!e5 && x._lmMbLooks.get(e5.k) === e5, [f2, e4 && e4.k, !!e5]);
    }
    /* CC-16: a relay colour of one connection and a newer one of another: the share step gave the
     * older forced look back over the newer one (the older first); the latest revision wins, in any
     * order and direction of three connections, also at the same time, and a later profile change */
    const conv = (order: Array<[string, string]>, sameT: boolean): [string, boolean, string] => {
        const x = ccLooks(), A = x.c(1, '#110000', '#0000ee', 'T'), B = x.c(2, '#220000', '#00ee00', 'T'), Cc = x.c(3, '#330000', '#ee0000', 'T');
        const m: Record<string, MateLookCell> = { A, B, C: Cc };
        x._lmMbSameCell = () => true;
        x.legendmod.time = 5;
        x.put(Cc, 'T');
        x.legendmod.time = 10;
        x.put(A, 'T', '#0000ee', true);
        x.legendmod.time = sameT ? 10 : 20;
        x.put(B, 'T', '#00ee00', true);
        const share = (): string => { for (const [hh, d] of order) x.lmMbShareLook(m[hh], m[d]); return [A.color, B.color, Cc.color].join('/'); };
        const first = share(), revs = [A, B, Cc].map((o) => o._lmMbLookE!.r).join(), again = share() === first && [A, B, Cc].map((o) => o._lmMbLookE!.r).join() === revs;
        x.legendmod.time = 30;
        x.put(A, 'T', '#aa00aa', true);
        return [first, again, share()];
    };
    const pairs: Array<[string, string]> = [['A', 'B'], ['B', 'C'], ['C', 'A']], bad16: string[] = [];
    for (const p of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
        for (const flip of [false, true]) {
            for (const sameT of [false, true]) {
                const r = conv(p.map((i) => flip ? [pairs[i][1], pairs[i][0]] : pairs[i]), sameT);
                if (r[0] !== '#00ee00/#00ee00/#00ee00' || !r[1] || r[2] !== '#aa00aa/#aa00aa/#aa00aa') bad16.push(p.join('') + (flip ? 'f' : '') + (sameT ? 's' : '') + ': ' + r.join(' '));
            }
        }
    }
    check('CC-16: relay colours on three connections end on the latest (any order and direction, also at one time), unchanged after, then a profile change', !bad16.length, bad16.slice(0, 3));
}
try { ccRecheckNode(); } catch (e: unknown) { const err = e as { stack?: unknown }; check('CC-12..16: the node checks ran', false, String((err && err.stack) || e)); }
/* #112 FM-C04-B extra: the hand-over easing through the real main packet parser (updateCells:
 * lmObsVelocity, then the interpolation start from the drawn place, the packet's target and time),
 * with the real lmMbHandoff, _lmMbEase, lmObsVelocity and Cell.moveCell (cut from the source, the
 * velocity owner set only for this section): packets in the millisecond of the packet the hand-over
 * eased start from the drawn place and end the ease; with no packet the ease goes on; the ease never
 * changes a packet target or a speed. */
function ccMainEase(): void {
    const fnOf = (name: string): string => {
        const a = src.indexOf('\nfunction ' + name + '(');
        if (a < 0) throw new Error(name + ' not found in ogario.v4.js');
        return src.slice(a + 1, src.indexOf('\n}\n', a) + 3);
    };
    const lineOf = (head: string): string => {
        const a = src.indexOf(head);
        if (a < 0) throw new Error(head + ' not found in ogario.v4.js');
        return src.slice(a, src.indexOf('\n', a));
    };
    const easeAt = src.indexOf('var _lmMbEase = {'), mvAt = src.indexOf('this.moveCell = function (');
    const move = src.slice(mvAt + 'this.moveCell = '.length, src.indexOf('this._lmDropRemoved = function', mvAt)).trim().replace(/;$/, '');
    type Own = { lmObsVelocity: unknown; lmMbHandoff(a: SimCell, b: SimCell): boolean; ease: { n: number; on(t: number): void }; move(this: SimCell): void };
    const own = vm.runInContext('(function () {\n' + [lineOf('var LM_MB_SPEED_MS = '), lineOf('var LM_MB_NEW_SPEED = '), lineOf('var LM_MB_SIZE_LAG_MS = '), lineOf('var LM_THR_HORIZON = '),
        lineOf('var LM_THR_AGE_MS = '), 'var _DEATH_SLOWMO_ANIM = 600;', fnOf('_lmMbSpeed'), fnOf('_lmMbTwinTol'), fnOf('lmObsVelocity'), fnOf('lmMbHandoff'),
        src.slice(easeAt, src.indexOf('\n};\n', easeAt) + 4)].join('\n') +
        '\nreturn { lmObsVelocity: lmObsVelocity, lmMbHandoff: lmMbHandoff, ease: _lmMbEase, move: (function (LM) { return ' + move + '; })(legendmod) };\n})()', g) as Own;
    const gx = g as unknown as Record<string, unknown>, realDate = g.Date as DateConstructor;
    let clock = 1000;
    gx.lmObsVelocity = own.lmObsVelocity;
    g.Date = Object.assign(Object.create(realDate) as DateConstructor, { now: () => clock });
    try {
        const run = (mode: 'same' | 'later' | 'none') => {
            reset();
            own.ease.n = 0;
            clock = L.time = 1000;
            feed([{ id: 41, x: 1000, y: 1000, size: 100, color: [20, 60, 160] }]);
            const to = L.indexedCells[41] as SimCell & { startX?: number; _lmVX?: number; _lmVY?: number };
            const from = { x: 1010, y: 1000, size: 100, targetX: 1010, targetY: 1000, startX: 1010, startY: 1000, targetSize: 100, startSize: 100, spectator: 3, updateTime: 1000,
                _lmVX: 0, _lmVY: 0, removed: false, isFood: false, isPlayerCell: false, isPlayerCellMulti: false } as unknown as SimCell;
            const ok = own.lmMbHandoff(from, to), gap = to.x - 1000;
            if (mode !== 'none') {
                clock = mode === 'same' ? 1000 : 1001;
                for (const x of mode === 'same' ? [1004, 1008, 1012] : [1012]) feed([{ id: 41, x, y: 1000, size: 100 }]);
            }
            L.time = 1030;
            own.move.call(to);
            const base = to.x, before = [to.targetX, to.targetY, to.targetSize, to._lmVX, to._lmVY].join();
            own.ease.on(1030);
            return { ok, gap, base, x: to.x, start: to.startX, easing: own.ease.n, mutated: [to.targetX, to.targetY, to.targetSize, to._lmVX, to._lmVY].join() !== before };
        };
        const rs = { same: run('same'), later: run('later'), none: run('none') };
        const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
        check('FM-C04-B main parser: a hand-over eased (' + rs.none.gap + '); packets in its millisecond (three) or a later one start from the drawn place and end the ease, no packet: the ease goes on; targets and speeds untouched',
            rs.same.ok && rs.same.gap === 10 && rs.same.start === 1010 && rs.same.easing === 0 && near(rs.same.x, rs.same.base) && !rs.same.mutated &&
            rs.later.ok && rs.later.start === 1010 && rs.later.easing === 0 && near(rs.later.x, rs.later.base) && !rs.later.mutated &&
            rs.none.ok && rs.none.easing === 1 && near(rs.none.x, 1000 + 10 * (1 - 30 / 120)) && !rs.none.mutated, JSON.stringify(rs));
    } finally {
        g.Date = realDate;
        delete gx.lmObsVelocity;
        reset();
    }
}
try { ccMainEase(); } catch (e: unknown) { const err = e as { stack?: unknown }; check('FM-C04-B main parser: the node checks ran', false, String((err && err.stack) || e)); }
if (ccKnownSkipped) console.log('CC-guard: ' + ccKnownSkipped + ' check(s) that fail on master not run (--cc-known runs them)');
/* Canvas2D and WebGL draw the colours the parsers gave as the same base colour, and neither
 * changes the cell's colour */
async function ccGuardChrome(draw: (cfg: CcDrawConfig) => Promise<CcDrawResult>, near: (a: number[] | null, b: number[] | null) => boolean): Promise<void> {
    const rgb = (s: string): number[] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    for (const [what, col, extra, own] of ccDrawn) {
        if (!/^#[0-9a-f]{6}$/i.test(col || '')) { check('CC-guard: renderers: ' + what + ' has a colour to draw', false, col); continue; }
        const want = own || col!;
        const cfg: CcDrawConfig = { jelly: false, play: true, own: { color: '#123456' }, map: { myCustomColor: !!own }, cells: [Object.assign({ id: 1, x: 0, y: 0, size: 60, color: col }, extra)] };
        const a = await draw(Object.assign({ gl: true }, cfg)), b = await draw(Object.assign({ gl: false }, cfg));
        check('CC-guard: renderers: ' + what + ' is drawn in ' + want + ' by WebGL and Canvas2D', near(a.px, rgb(want)) && near(b.px, rgb(want)), [a.px, b.px, a.gl, a.why]);
        check('CC-guard: renderers: ' + what + ': neither changes the cell\'s colour', a.colors[0] === col && b.colors[0] === col, [a.colors, b.colors]);
    }
    /* two units' own cells with my custom colour on: whatever colour is chosen, both renderers choose the same */
    const units = ccDrawn.filter((d) => d[2].isPlayerCellMulti);
    if (units.length === 2) {
        const cells = units.map((d, k) => Object.assign({ id: 20 + k, x: k ? 50 : -50, y: 0, size: 40, color: d[1] }, d[2]));
        const cfg: CcDrawConfig = { jelly: false, play: true, own: { color: '#123456' }, map: { myCustomColor: true }, at: [-50, 0], at2: [50, 0], cells };
        const a = await draw(Object.assign({ gl: true }, cfg)), b = await draw(Object.assign({ gl: false }, cfg));
        check('CC-guard: renderers: two units\' own cells, my custom colour on: WebGL and Canvas2D draw each in the same colour', near(a.px, b.px) && near(a.px2, b.px2), [a.px, b.px, a.px2, b.px2]);
    }
}

/* ---------------- FM-C07 T12: one resolved Full Map appearance in the three renderers ----------------
 * The scene: lib/mbplayers.js with 3 players and 4 Full Map tiles (the real hide step and frame), each
 * copy given its player's look as the parsers give it (lmMbLookPut, lmMbApplyLook), 4 frames. Every
 * live cell (the hidden copies too, as LM.cells has them) is then put on a 4 x 4 grid of 100 px (one
 * square per entity, the copies' offsets kept, radii scaled to at most 30 px) and drawn by WebGL,
 * Canvas2D (the real Cell.draw) and PixiJS (render-pixi-*.js on the vendored bundle), jelly off and
 * on, skins off and on: each drawn body in its resolved colour (a named one: its skin) at its place
 * and size in all three, nothing drawn of a hidden copy also when it is painted magenta and moved
 * off its drawn twin. No renderer reads the look or twin state (static scan below): the resolved
 * colour and the hide step's invisible flag are their only input. */
interface T12Body { key: number; x: number; y: number; r: number; colour: string; named: boolean; virus: boolean }
function fmT12Scene(): { cells: Array<Record<string, unknown>>; bodies: T12Body[] } {
    const s = MB.scene({ players: 3, fullMap: true });
    const ctx = s.ctx as ReturnType<typeof MB.scene>['ctx'] & { _c?: unknown };
    vm.runInContext('lmMbLooksReset()', ctx);
    MB.populate(s);
    const given = new Set<unknown>();
    for (let f = 0; f < 4; f++) {
        for (const c of s.LM.cells) {
            if (given.has(c) || c.removed) continue;
            given.add(c);
            if (c.isPlayerCell || c.isPlayerCellMulti || c.isVirus || c.isEjected || c.isFood) continue;
            ctx._c = c;
            vm.runInContext('lmMbApplyLook(_c, lmMbLookPut(' + c._lmSrc + ', _c._lmGen, _c._lmRawColor, _c._lmSrvName || "", _c.color, false, null, _c.x, _c.y, _c.size))', ctx);
        }
        s.step(1);
    }
    const live = new Set(s.LM.cells.filter((c) => c && !c.removed));
    const ents = s.ents.filter((e) => !e.gone && e.kind !== 'food' && [...e.copies.values()].some((c) => live.has(c)));
    const k = 30 / Math.max(...ents.map((e) => e.size));
    const cells: Array<Record<string, unknown>> = [], bodies: T12Body[] = [];
    ents.slice(0, 16).forEach((e, i) => {
        const gx = -150 + (i % 4) * 100, gy = -150 + Math.floor(i / 4) * 100;
        for (const c of e.copies.values()) {
            if (!live.has(c)) continue;
            const x = gx + (c.x - e.x) * k, y = gy + (c.y - e.y) * k, r = c.size * k;
            cells.push({ id: c.id, x, y, size: r, color: c.color, invisible: !!c.invisible, _lmMbPosDup: !!c._lmMbPosDup, isVirus: c.isVirus, isEjected: c.isEjected,
                isPlayerCell: c.isPlayerCell, isPlayerCellMulti: c.isPlayerCellMulti, spectator: c.spectator || 0, targetNick: c.isVirus ? '' : c.targetNick, _key: e.key });
            if (!c.invisible) bodies.push({ key: e.key, x, y, r, colour: c.color, named: !c.isVirus && !!c.targetNick, virus: c.isVirus });
        }
    });
    return { cells, bodies };
}
/* (static) the renderers read no look, twin or identity state: only a cell's colour and the hide
 * step's flags (invisible; _lmMbPosDup in the WebGL duplicate test, set with it) */
{
    const RENDER = ['render-frame', 'render-webgl-cells', 'render-webgl-shapes', 'render-webgl-text', 'render-pixi-init', 'render-pixi-cells', 'render-pixi-text', 'render-pixi-world', 'render-pixi-fx']
        .map((n) => 'LMexpress/engine/core/render/' + n + '.ts').concat(['LMexpress/engine/core/world/cell-model.ts']);
    const ID = /\._lm(MbLook\w*|MbTwin|MbAmb|MbPhysical\w*|MbHid\w*|MbHides|ServerColor|RawColor|CanonId|MbSticky|MbKeep\w*)\b/g;
    const hits: string[] = [];
    for (const f of RENDER) {
        const text = fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8').replace(/\r\n/g, '\n');
        /* (cell-model.ts: the cell's draw only, not its field declarations or the parsers' state) */
        const body = f.endsWith('cell-model.ts') ? text.slice(text.indexOf('this.draw =')) : text;
        for (const m of body.matchAll(ID)) hits.push(f.split('/').pop() + ': ' + m[0]);
    }
    check('FM-C07 T12 no renderer reads the look, twin or identity state of a cell (no per-renderer appearance workaround): WebGL, PixiJS, Canvas2D draw the resolved colour',
        hits.length === 0, hits.join(', '));
}
const t12 = fmT12Scene();
check('FM-C07 T12 the Full Map scene: 16 entities, some copies hidden by the hide step', t12.bodies.length === 16 && t12.cells.some((c) => c.invisible),
    t12.bodies.length + ' drawn, ' + t12.cells.filter((c) => c.invisible).length + ' hidden');
/* the T12 scene in WebGL, Canvas2D and PixiJS (called at the end of chromePart) */
async function fmT12Chrome(evaluate: <T>(expr: string) => Promise<T>, draw: (cfg: CcDrawConfig) => Promise<CcDrawResult>, near: (a: number[] | null, b: number[] | null) => boolean): Promise<void> {
    await evaluate(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'vendor', 'pixi-8.23.0.min.js'), 'utf8') + '\n;typeof PIXI');
    const drawPixi = (cfg: CcDrawConfig): Promise<CcDrawResult> => evaluate<CcDrawResult>('__cc.renderPixi(__ccF, __ccP, __ccD, ' + JSON.stringify(cfg) + ', __ccS)');
    const rgb = (s: string): number[] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    /* (a virus: the virus colour setting in all three, as before Full Map) */
    const WHITE = [255, 255, 255], SKIN = [0, 0, 255], VIRUS = '#33cc66';
    for (const jelly of [false, true]) for (const skins of [false, true]) for (const stray of [false, true]) {
        /* stray: every hidden copy painted magenta and moved half its radius off its drawn twin */
        const cells = t12.cells.map((c) => stray && c.invisible ? Object.assign({}, c, { color: '#ff00ff', x: (c.x as number) + 0.5 * (c.size as number) }) : c);
        const pts: Array<[number, number]> = [];
        for (const b of t12.bodies) {
            /* (inside: the centre and 0.35 r each way, clear of the soft rim of a small jelly skin; outside: 1.4 r) */
            pts.push([b.x, b.y], [b.x + 0.35 * b.r, b.y], [b.x - 0.35 * b.r, b.y], [b.x, b.y + 0.35 * b.r], [b.x, b.y - 0.35 * b.r],
                [b.x + 1.4 * b.r, b.y], [b.x - 1.4 * b.r, b.y], [b.x, b.y + 1.4 * b.r], [b.x, b.y - 1.4 * b.r]);
        }
        const cfg: CcDrawConfig = { jelly, play: true, w: 400, h: 400, pts, mag: true, cells, ...(skins ? { skin: 'ready' } : {}),
            map: { myCustomColor: false, customSkins: skins, mbRingsP1: false, mbRingsP2: false, virColors: false }, settings: { virusColor: VIRUS, virusStrokeColor: VIRUS } };
        const out: Array<[string, CcDrawResult]> = [['WebGL', await draw(Object.assign({ gl: true }, cfg))], ['Canvas2D', await draw(Object.assign({ gl: false }, cfg))], ['PixiJS', await drawPixi(cfg)]];
        const tag = 'FM-C07 T12 jelly ' + (jelly ? 'on' : 'off') + ', skins ' + (skins ? 'on' : 'off') + (stray ? ', hidden copies magenta and moved' : '');
        for (const [name, r] of out) {
            const wrong: string[] = [];
            if (!r.pxs) { check(tag + ', ' + name + ': drawn', false, r.why); continue; }
            t12.bodies.forEach((b, i) => {
                const want = b.virus ? rgb(VIRUS) : skins && b.named ? SKIN : rgb(b.colour);
                for (let k = 0; k < 9; k++) {
                    const px = r.pxs![i * 9 + k];
                    if (!near(px, k < 5 ? want : WHITE)) wrong.push('entity ' + b.key + ' point ' + k + ' ' + px + ' want ' + (k < 5 ? want : WHITE));
                }
            });
            check(tag + ', ' + name + ': each drawn body in its resolved ' + (skins ? 'colour or skin' : 'colour') + ', at its place and size; nothing of a hidden copy',
                (name !== 'WebGL' || r.gl) && wrong.length === 0 && r.mag === 0, (r.why ? r.why + '; ' : '') + 'magenta ' + r.mag + '; ' + wrong.slice(0, 4).join('; '));
        }
        check(tag + ': no renderer changes a cell\'s colour', out.every(([, r]) => r.colors.join() === cells.map((c) => c.color).join()), out.map(([n, r]) => n + ' ' + r.colors.length).join(', '));
    }
}
