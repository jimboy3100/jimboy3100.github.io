/* Strict ambient declarations for maintained LMexpress/addons/*.user.ts userscripts (zero any). */

interface LmGmAddonXhrResponse {
    status: number;
    finalUrl?: string;
    responseText: string;
}

interface LmGmAddonXhrRequest {
    method: string;
    url: string;
    headers?: Record<string, string>;
    data?: string;
    timeout?: number;
    nocache?: boolean;
    revalidate?: boolean;
    onload?: (res: LmGmAddonXhrResponse) => void;
    onerror?: (err: unknown) => void;
    ontimeout?: () => void;
}

interface LmGmAddonPromiseApi {
    info?: { script?: { version?: string }; scriptHandler?: string; version?: string };
    getValue?: (key: string, defaultValue?: unknown) => Promise<unknown>;
    setValue?: (key: string, value: unknown) => Promise<void>;
    xmlHttpRequest?: (details: LmGmAddonXhrRequest) => void;
}

declare var GM: LmGmAddonPromiseApi | undefined;
declare var GM_getValue: ((key: string, defaultValue?: unknown) => unknown) | undefined;
declare var GM_setValue: ((key: string, value: unknown) => void) | undefined;
declare var GM_xmlhttpRequest: ((details: LmGmAddonXhrRequest) => void) | undefined;

interface LmIAgarState {
    enabled: boolean;
    versions: string[];
    debug?: boolean;
}
declare var iAgar: LmIAgarState | undefined;

interface LmGoogleSlot {
    addService(pubads: LmGooglePubAds): LmGoogleSlot;
}
interface LmGoogleSlotEvent {
    slot: LmGoogleSlot;
    isEmpty: boolean;
}
interface LmGooglePubAds {
    enableSingleRequest(): void;
    disableInitialLoad(): void;
    addEventListener(event: string, cb: (ev: LmGoogleSlotEvent) => void): void;
    refresh(slots?: LmGoogleSlot[]): void;
    clear(): void;
}
interface LmGoogleTagApi {
    cmd: Array<() => void>;
    apiReady?: boolean;
    defineSlot(path: string, sizes: [number, number], id: string): LmGoogleSlot;
    pubads(): LmGooglePubAds;
    enableServices(): void;
    display(id: string): void;
}
declare var googletag: LmGoogleTagApi | undefined;

interface LmNippleManager {
    on(evt: string, cb: (evt: unknown, data: { position: { x: number; y: number }; force: number }) => void): void;
}
interface LmNippleJs {
    create(options: { zone: HTMLElement; color: string }): LmNippleManager;
}
declare var nipplejs: LmNippleJs | undefined;

interface LmAddonCoreApi {
    registerSkin(nick: string, id: string, url: string, type: number, color: string): void;
}
interface LmAddonAgarAppApi {
    getFreeCoins(): void;
    closeTopView(): void;
}
interface LmAddonDrawApp {
    render?(force?: boolean): void;
}

interface LmDeltaSessionEntry {
    nick: string;
    tag: string;
    server: string;
    region: string;
    mode: string;
    time?: string;
}
interface LmDeltaSession {
    current: LmDeltaSessionEntry;
    history: LmDeltaSessionEntry[];
}
interface LmDeltaPlayerRecord {
    nickname?: string;
    tag?: string;
    server?: string;
    country?: string;
    c?: string;
    loc?: string;
    agario_level?: string | number;
    agarioLEVEL?: string | number;
}
interface LmDeltaMasterState {
    socket: WebSocket | null;
    playerCache: LmDeltaPlayerRecord[];
    lastBroadcast: string;
    searching: boolean;
    myCountryCode: string;
    onlineCount: number;
    joinInProgress: boolean;
    lastSearchAt?: number;
    detailsTimer?: ReturnType<typeof setInterval> | null;
    discord: {
        webhook1: string;
        webhook2: string;
        autoSend: boolean;
        [key: string]: string | boolean;
    };
}
interface LmDeltaUnit {
    mass: number;
    view: { x: number; y: number };
}
interface LmDeltaClient {
    socket?: WebSocket & { _isLegendPrivate?: boolean };
    ws?: string;
    _lmLbPatched?: boolean;
    isAgario?: boolean;
    modeInt?: number;
    gameMode?: string;
    emit(event: string, data: LmDeltaClient): void;
}
interface LmDeltaApp {
    server?: {
        serverToken?: string;
        mapSizeH?: number;
        mapSizeV?: number;
        gameMode?: string;
        isAgario?: boolean;
        connected?: boolean;
    };
    unitManager?: { activeUnit?: LmDeltaUnit };
    clients?: { render?: LmDeltaClient[]; player?: LmDeltaClient[] };
    accountManager?: { tokens?: { all?: Record<string, unknown> } };
    connect?(url: string): void;
}
interface LmDeltaLbEntry {
    nick?: string;
    id?: string | number;
    isFriend?: boolean;
    className?: string;
    mass?: string;
}
interface LmDeltaGhostCell {
    x: number;
    y: number;
    mass: number;
    size: number;
}
interface LmDeltaHudLeaderboard {
    leaderboard?: LmDeltaLbEntry[];
    ghostCells?: LmDeltaGhostCell[];
    connectedLength?: number;
    lbStep?: number;
    canSheludeFrame?: boolean;
    setLeaderboardData(): void;
    setGhostCellsdData(): void;
    emit(event: string, data: { leaderboard?: LmDeltaLbEntry[] }): unknown;
    _compileLeaderboard?(): void;
}
interface LmDeltaApiExportImport<T = unknown> {
    export(): T;
    import(data: T): void;
}
interface LmDeltaToastr {
    __LM_CHATCMD_HOOKED__?: boolean;
    info(msg: string, title?: string, opts?: Record<string, unknown>): unknown;
    warning(msg: string, title?: string, opts?: Record<string, unknown>): unknown;
    error(msg: string, title?: string, opts?: Record<string, unknown>): unknown;
    success(msg: string, title?: string, opts?: Record<string, unknown>): unknown;
    [key: string]: unknown;
}
interface LmDeltaWebSocket extends WebSocket {
    _isLegendPrivate?: boolean;
}
interface LmDeltaWebSocketConstructor {
    new (url: string | URL, protocols?: string | string[]): LmDeltaWebSocket;
    prototype: WebSocket;
    CONNECTING: number;
    OPEN: number;
    CLOSING: number;
    CLOSED: number;
}
interface LmDeltaAddonWindow {
    location: Location;
    history: History;
    LOG_TAG: string;
    FALLBACK_ICON: string;
    SNEZ_WS_URL: string;
    FLAG_CSS_LIB: string;
    LM_Session: LmDeltaSession;
    REMOVE_CHAT_MESSAGE_AFTER_PARSE: boolean;
    LM_MASTER: LmDeltaMasterState;
    LM_PRIVATE_SERVER_URL: string;
    rejoinLastServer: () => void;
    startSovereignJoin: (region: string, mode: string, token: string) => Promise<void>;
    injectHistoryButton: () => void;
    connectPrivateServer: (rawUrl: string) => void;
    sendServerToDiscord: (customToken?: string | null, customRegion?: string | null, customMode?: string | null) => void;
    SNEZDeltaUpload: () => Promise<void>;
    SNEZDeltaDownload: () => Promise<void>;
    syncAdres: () => void;
    originalURL: string;
    url: string;
    agarioLEVEL?: number;
    app?: LmDeltaApp;
    application?: { connect?(url: string): void };
    leaderboard?: LmDeltaHudLeaderboard;
    ApiDelta?: {
        prototype: {
            setUnit: (this: { RootSocket?: { established?: boolean }; playerID?: unknown; connect: () => void }, unit: unknown) => void;
        };
    };
    keyMaster?: LmDeltaApiExportImport;
    profiles?: LmDeltaApiExportImport;
    settings?: LmDeltaApiExportImport;
    theme?: LmDeltaApiExportImport;
    toastr?: LmDeltaToastr;
    HTMLInputElement: typeof HTMLInputElement;
    HTMLSelectElement: typeof HTMLSelectElement;
    WebSocket: LmDeltaWebSocketConstructor;
    __LM_DELTA_CHAT_OBS__?: boolean;
}

declare var LM_MASTER: LmDeltaMasterState;
declare var startSovereignJoin: (region: string, mode: string, token: string) => Promise<void>;
declare var unsafeWindow: LmDeltaAddonWindow | undefined;

interface Window {
    webkitURL?: typeof URL;
    iAgar?: LmIAgarState;
    holdOffSpawn?: boolean;
    prevBg?: string;
    keyDown?: (this: string | number | null, code?: unknown) => void;
    keyUp?: (this: string | number | null, code?: unknown) => void;
    nipplejs?: LmNippleJs;
    drawApp?: LmAddonDrawApp;
}
