/* Declarations for browser verification probes (developers/tsconfig.probes.json only).
 * All types here avoid `any` and `Function` so unsafetypes.js remains at zero additions. */

interface LmEventMap {
    _probe: LmEventBase & { v?: number };
}

interface minimapCell {
    x: number;
    y: number;
    color?: string;
    name?: string;
    size?: number;
}

/* engine/core/world/cell-model.js: the jelly collision index (LmConnection.quadtree) */
type LmJellyCollisionIndex = { some(box: LmJellyBox, test: (item: LmJellyPoint | null | undefined) => unknown): boolean };
/* engine/core/world/cell-model.js: the jelly point class (LmConnection._lmJellyPointType) */
interface LmJellyViewConstructor { new (): object; }

/* the cell fields the probes read (engine/core/world/cell-model.js declares them all; LmCell, core.d.ts,
 * has no other key) */
interface ogarbasicassembly {
    [key: string]: unknown;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    color: string;
}

interface LmLabelTextContext {
    [key: string]: unknown;
}

interface LmProbeAnalyticsCore {
    encodeCell(x: number, y: number): string;
}

interface LmProbeAnalytics {
    paint?: (...args: unknown[]) => void;
    open?: unknown;
    core: LmProbeAnalyticsCore;
}

interface LmProbeBotsWorkerSocket {
    readyState: number;
    onmessage: ((ev: { data: ArrayBuffer }) => void) | null;
    _worker?: unknown;
    send(data: ArrayBufferLike): void;
    close(): void;
}

interface LmProbeDirectorBookmarkInput {
    name: string;
    x: unknown;
    y: unknown;
    zoom?: number;
}

interface LmProbeDirector {
    enabled: boolean;
    open(): void;
    close(): void;
    disable(): void;
    bookmarks(): unknown[];
    addBookmark(entry: LmProbeDirectorBookmarkInput): number;
    isAuto(): boolean;
    status(): unknown;
    setBroadcast(on: boolean): void;
}

interface LmProbeDiscovery {
    open(): void;
    close(): void;
    isOpen(): boolean;
    core: {
        parseStore(raw: string | null): { seen: unknown[] };
    };
}

interface LmProbeDeathRecapTest {
    reset(): void;
    sample(t: number, mass: number, cells: number, killer: string): void;
    event(type: string, t: number, mass?: number, killer?: string | null, peak?: number): void;
    feed?: unknown;
}

interface LmProbeBootStatus {
    stage?: string;
    initState?: string;
    pending?: number;
    failed?: number;
    executionFailed?: number;
    loaded?: number;
    required?: number;
}

interface LmProbeVideoSkinState {
    video: HTMLVideoElement;
    nicks: Set<string>;
    pending?: boolean;
    lastDraw: number;
}

interface LmProbeVideoSkinsApi {
    state(url: string): LmProbeVideoSkinState | undefined;
    tick(): void;
    size(): number;
}

interface LmProbeThemeWorkshop {
    open?(): void;
    previewing(): boolean;
    list(): Array<{ id: string; src?: string }>;
    exportPackage(id: string): { format: string; theme: Record<string, unknown> } | null;
    importText(text: string): void;
    preview(data: { theme: Record<string, unknown> }, reason: string, ms?: number): void;
    keep(): void;
    revert(): void;
}

interface LmProbePracticeApi {
    on?: boolean;
    run?: boolean;
    open(): void;
    close(): void;
    isOpen(): boolean;
    start(opts: Record<string, unknown>, extra: Record<string, unknown>): void;
    stop(ask?: boolean): void;
    state(): { tick: number; on: boolean; humanCells: number; ejects: number; errors: number };
}

interface LmProbeReplayStudioStore {
    put(meta: Record<string, unknown>, data: Record<string, unknown>): Promise<{ id: string }>;
    list(): Promise<Array<{ id: string; key?: string }>>;
    get(id: string): Promise<{ data?: { buf: ArrayBuffer } }>;
    remove(id: string): Promise<void>;
}

interface LmProbeReplayStudioApi {
    run?: boolean;
    state(): { key: string; n: number; marks: number };
    store: LmProbeReplayStudioStore;
}

interface LmProbeMobileLayoutEntry {
    cx: number;
    cy: number;
    s: number;
    hide?: boolean;
}

interface LmProbeMobileLayoutSide {
    controls: Record<string, LmProbeMobileLayoutEntry>;
}

interface LmProbeMobileEditorApi {
    close?: (save: boolean) => void;
    reload?: () => void;
    store(): { current: Record<string, LmProbeMobileLayoutSide | null>; named: Record<string, unknown> };
    saveNamed(name: string): string;
    CONTROLS?: Array<{ id: string }>;
}

interface Window {
    __lmInput?: (payload: string) => void;
    __lmInputDone?: ((id: string) => void) | null;
    LM_IS_MOBILE?: boolean;
    _lmBootHide?: (...args: never[]) => unknown;
    _lmBootLang?: number;
    _lmBootStatus?: LmProbeBootStatus;
    _lmDROn?: boolean;
    _lmMatchHistoryRefreshOpen?: () => void;
    _lmServerMatchHistory?: { state: string; askedAt: number; games: Array<Record<string, unknown>> } | null;
    _lmUsGate?: (slot: number, src: string, quiet?: boolean) => boolean;
    _lwAuth?: { state: string };
    _lmRoomOpen?: () => void;
    _skinMemoryCache?: Set<string>;
    LMAnalytics?: LmProbeAnalytics;
    LMBotsWorkerSocket?: new (url: string) => LmProbeBotsWorkerSocket;
    LMCommandCentre?: unknown;
    LMDirector?: LmProbeDirector;
    LMDiscovery?: LmProbeDiscovery;
    LMLab?: { register(exp: { id: string; name: string; onEnable(): void; onDisable(): void }): void; isEnabled(id: string): boolean };
    LMMyThemes?: unknown;
    LMPerf?: unknown;
    LMPlugins?: { list(): Array<{ empty: boolean }>; open(tab: string): void; close(): void; isOpen(): boolean; install?: unknown; catalogue?: unknown };
    LMPractice?: LmProbePracticeApi;
    LMReplayStudio?: LmProbeReplayStudioApi;
    LMThemeWorkshop?: LmProbeThemeWorkshop;
    LMWinStack?: unknown;
    LMAccessibility?: { sync(): void };
    LM_THEME_SCHEMA?: Record<string, readonly number[]>;
    VanillaSkinUrlMap?: Record<string, string>;
    EquippableSkins?: unknown;
    BeforeReplay?: unknown;
    loadReplayFromWeb?: unknown;
    RecordedProtocolArenas: string[];
    connectionBots?: { connect: (...args: unknown[]) => void };
    addKeyListeners?: ((...args: unknown[]) => void) | undefined;
    createLegendWebSocket?: ((url: string) => unknown) | undefined;
    fullSpectator?: boolean;
    mainPlayerDeadMbActive?: boolean;
    temporaryRecordedProtocol?: string | null;
    languagemod?: string | null;
    replayGreyScale?: boolean;
    replayHueRotate?: boolean;
    replaySepia?: boolean;
    setcanvasbgname?: () => void;
    lmApplyLanguagePack?: (...args: unknown[]) => void;
    lmHudScale?: () => number;
    lmPractice?: (action: string) => void;
    lmReplayStudio?: (action: string, key?: string) => void;
    lmShowStopwatch?: unknown;
    lmThemeChanged?: () => void;
    lmThemeData?: () => { bg?: string };
    videoSkinPlayer: Record<string, HTMLVideoElement>;
    videoSkinSweeper: number | null | undefined;
}

declare var ogarbasicassembly: {
    new (...args: unknown[]): ogarbasicassembly;
    prototype: ogarbasicassembly;
};
declare var Settings: {
    setMenu?: () => void;
    setHudScale?: () => void;
    setHudCorners?: () => void;
    setTheme?: () => void;
    setMenuMainColor?: () => void;
    [key: string]: unknown;
};
declare var legendmod6: {
    setHotkey(k: string, cmd: string): void;
    showAllKeys(): void;
    refreshHotkeysMenu(): void;
    loadHotkeys(): void;
    keysText(cmd: string): string;
};
declare var drawRender: {
    canvas?: HTMLCanvasElement;
    gl?: unknown;
    camX: number;
    camY: number;
    scale: number;
    dpr?: number;
    canvasWidth: number;
    canvasHeight: number;
    ctx?: CanvasRenderingContext2D;
    backgroundCanvas?: HTMLCanvasElement;
    gridCanvas?: HTMLCanvasElement;
    glCanvas?: HTMLCanvasElement;
    overlayCanvas?: HTMLCanvasElement;
    _renderLayerZ?: unknown;
    renderFrame(): void;
    setView?: (...args: unknown[]) => unknown;
    drawGhostCells?: (...args: unknown[]) => unknown;
    drawViewport?: (c: unknown, text: string, a: number, b: number, cc: number, d: number) => unknown;
    preDrawPellet?: () => void;
};
declare var profiles: LmPlayerProfile[];
declare var LM_THEME_DEFAULTS: {
    gameBrightness: number;
    gameSaturation: number;
    hudRoundedCorners: boolean;
    [key: string]: unknown;
};
declare var textLanguage: {
    showMass: string;
    [key: string]: unknown;
};
declare var SpectConstructor: new (opts?: LmSpectOptions) => Spect;
declare var LMAnalytics: LmProbeAnalytics;
declare var LMDirector: LmProbeDirector;
declare var LMDiscovery: LmProbeDiscovery;
declare var LMLab: { register(exp: { id: string; name: string; onEnable(): void; onDisable(): void }): void; isEnabled(id: string): boolean };
declare var LMPlugins: { list(): Array<{ empty: boolean }>; open(tab: string): void; close(): void; isOpen(): boolean; install?: unknown; catalogue?: unknown };
declare var LMEvents: LmEvents;
declare var LMThemeWorkshop: LmProbeThemeWorkshop;
declare var LM_THEME_SCHEMA: Record<string, readonly number[]>;
declare var RecordedProtocolArenas: string[];
declare var _lmUsGate: (slot: number, src: string, quiet?: boolean) => boolean;
declare var _lmVideoSkins: LmProbeVideoSkinsApi;
declare var _lmShowLanguageChooser: (() => void) | undefined;
declare var _lmFirstLanguageChooser: (() => void) | undefined;
declare var isMobile: boolean;
declare var themePresets: Record<string, Record<string, unknown>>;
declare var themeMenus: Record<string, Record<string, unknown>>;
declare var changeModLanguage: (save?: boolean) => void;
declare var lmApplyLanguagePack: (() => void) | undefined;
declare var lmSkinsShown: (() => boolean) | undefined;
declare var lmServerViewSize: ((scale: number) => [number, number]) | undefined;
declare function lmSettingValue(k: string, v: unknown): unknown;
declare function lmThemeValue(k: string, v: unknown): unknown;
declare var ogario: { hudScale?: number };
declare function checkVideos(url: string, nick: string): void;
declare function lmSetMbUnit(n: number): void;
declare function lmUnitCellId(id: number, slot: number): number;
declare function lmMbSlotOf(sp: unknown): number;
