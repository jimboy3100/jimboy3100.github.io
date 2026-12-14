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
    destroy?(): void;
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
    /* #258 LDA-05 (all optional, older entries load unchanged): when the session began, favourite, personal note,
       first and last observed successful connection, end of the last connection, connected time, visits,
       open connection (not restored after a reload) and the lives seen there */
    at?: number;
    fav?: boolean;
    note?: string;
    confirmedAt?: number;
    lastConfirmedAt?: number;
    endedAt?: number;
    durationMs?: number;
    visits?: number;
    openAt?: number;
    stats?: { lives: number; deaths: number; peak: number };
}
/* #258 LDA-02: the Delta add-on's trophy adapter descriptor (sdk/spec/schemas/adapter-descriptor.schema.json) */
interface LmDeltaTrophyDescriptor {
    adapterId: string;
    adapterVersion: string;
    contractMajor: 1;
    supportedMinor: number;
    capabilities: { id: string; revision: number; modes: string[] }[];
    unavailable: { id: string; reason: string }[];
}
type LmDeltaTrophyNegotiate = (required: { id: string; minimumRevision: number }[], descriptor: LmDeltaTrophyDescriptor, mode: string) =>
    { ok: boolean; missing: readonly { id: string; reason: string; detail: string }[] };
interface LmDeltaSession {
    current: LmDeltaSessionEntry;
    history: LmDeltaSessionEntry[];
}
interface LmDeltaPlayerRecord {
    nickname?: string;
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
    /** Delta AppExport: the nick of the active tab and its cells (empty while dead or in the menu) */
    nick?: string;
    cells?: ArrayLike<unknown>;
}
/** The fields of the Legend Mod for Delta presence report (LmAddonForDelta.user.ts lmDeltaPresence) */
interface LmDeltaPresence {
    nickname: string;
    server: string;
    tagPlain: string;
    isPlaying: boolean;
    country: string;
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
    /** Delta AppExport (Eventify): the app's spawn and death events (#258) */
    on?: ((ev: string, fn: (...args: unknown[]) => void) => unknown) | undefined;
    removeListener?: ((ev: string, fn: (...args: unknown[]) => void) => unknown) | undefined;
    server?: {
        /** Delta ServerExport (Eventify): ws, connected and gameMode events, each with (current, previous) */
        on?: ((ev: string, fn: (...args: unknown[]) => void) => unknown) | undefined;
        removeListener?: ((ev: string, fn: (...args: unknown[]) => void) => unknown) | undefined;
        /** Delta AppExport: the game socket address (wss://live-arena-<token>.agar.io:443) */
        ws?: string;
        serverToken?: string;
        mapSizeH?: number;
        mapSizeV?: number;
        /** a token (":ffa") in older Delta; Delta 8.8: its numeric AgarioGamemodes (1 FFA, 3 party, ...) */
        gameMode?: string | number;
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
    /* The search window builder, exposed by the HUD IIFE so the cloud buttons' body observer/poll
       can rebuild the window after Delta (Preact) re-renders the menu and drops #lm-over-root. */
    injectHUD?: () => void;
    connectPrivateServer: (rawUrl: string) => void;
    sendServerToDiscord: (customToken?: string | null, customRegion?: string | null, customMode?: string | null) => void;
    SNEZDeltaUpload: () => Promise<void>;
    SNEZDeltaDownload: () => Promise<boolean>;
    syncAdres: () => void;
    originalURL: string;
    url: string;
    agarioLEVEL?: number;
    app?: LmDeltaApp;
    /** Delta 8.8 server selector (made global by Delta); roomRegion is the selected region, e.g. "EU-London" */
    ServerSelectorModel?: unknown;
    application?: { connect?(url: string): void };
    leaderboard?: LmDeltaHudLeaderboard;
    ApiDelta?: {
        prototype: {
            setUnit: (this: { RootSocket?: { established?: boolean }; playerID?: unknown; connect: () => void }, unit: unknown) => void;
        };
    };
    keyMaster?: LmDeltaApiExportImport;
    profiles?: LmDeltaApiExportImport;
    /** Delta's settings; raw.animatedSkins.value is only read (#258 LDA-06) */
    settings?: LmDeltaApiExportImport & { raw?: Record<string, { value?: unknown } | undefined> };
    theme?: LmDeltaApiExportImport;
    /** the Legend Companion (#258): its menu entry and observer, and the Play click's session check */
    LM_Companion?: { ensure(): void; play(): void };
    /** the player search window (Backspace), for the Companion's Team tab */
    LM_OpenSearch?: () => void;
    /** the trophy SDK's core when a page has it (sdk/src/core/trophy-core.js); Delta's page normally has not */
    DailyTrophies?: { negotiate?: LmDeltaTrophyNegotiate };
    toastr?: LmToastr;   /* lm-globals.d.ts */
    HTMLInputElement: typeof HTMLInputElement;
    HTMLSelectElement: typeof HTMLSelectElement;
    WebSocket: LmDeltaWebSocketConstructor;
    __LM_DELTA_CHAT_OBS__?: boolean;
}

interface LibLmConnectOptions {
    tag?: string;
    nick?: string;
    serverToken?: string;
    gameMode?: string;
    partyToken?: string;
    skinURL?: string;
    ws?: string;
}
interface LibLmSendPlayerOpt {
    nick?: string;
    skinURL?: string;
    color?: string;
    playerColor?: string;
}
interface LibLmChatSendOpt {
    mcode?: number;
    reciverID?: number;
}
interface LibLmChatEvent {
    nick: string;
    message: string;
    mcode: number;
    senderID: number;
    reciverID: number;
    isCommand: boolean;
    messageOriginal: string;
}
interface LibLmTeamPlayer {
    id: number;
    nick: string;
    skinID: string;
    skinURL: string;
    x: number;
    y: number;
    lastX: number;
    lastY: number;
    mass: number;
    clanTag: string;
    color: string;
    alive: boolean;
    updateTime: number | null;
    pi2: number;
    setColor(setColor: string): void;
}
type LibLmLastSentField = 'lastSentClanTag' | 'lastSentPartyToken' | 'lastSentServerToken' | 'lastSentNick' | 'lastSentSkinURL';
interface LibLmInstance {
    tag?: string;
    nick?: string;
    serverToken?: string;
    gameMode?: string;
    partyToken?: string;
    skinURL?: string;
    ws?: string;
    playerID: number;
    socket?: WebSocket;
    teamPlayers: LibLmTeamPlayer[];
    parties: string[];
    customSkinsMap: Record<string, string>;
    customSkinsCache: Record<string, HTMLImageElement>;
    cacheQueue: string[];
    lastSentClanTag?: string;
    lastSentPartyToken?: string;
    lastSentServerToken?: string;
    lastSentNick?: string;
    lastSentSkinURL?: string;
    onchat: (ev: LibLmChatEvent) => void;
    disconnect(): void;
    getPlayerList(): LibLmTeamPlayer[];
    handleMessage(event: MessageEvent<ArrayBuffer | Blob>): void;
    readMessage(rcvBuf: DataView): void;
    updateTeamPlayer(rcvBuf: DataView): void;
    updateTeamPlayerPosition(rcvBuf: DataView): void;
    checkPlayerID(teamPlayerID: number): number | null;
    updateParties(rcvBuf: DataView): boolean | void;
    displayParties(): void;
    readChatMessage(rcvBuf: DataView): void;
    sendPartyData(opt_?: LibLmConnectOptions): void;
    sendPlayerData(code: number, last: LibLmLastSentField, value: string): boolean;
    sendPlayerUpdate(opt_?: LibLmSendPlayerOpt): boolean;
    sendPlayerPosition(playerX: number, playerY: number, playerMass: number): boolean;
    chatSend(message: string, opt_?: LibLmChatSendOpt): boolean;
    checkSkinURL(skinURL: string): string;
    cacheCustomSkin(nick: string, playerColor: string, skinURL: string): void;
    getCustomSkin(nick: string, playerColor: string): HTMLImageElement | null;
    loadSkin(skinsCache: Record<string, HTMLImageElement>, skinURL: string): void;
    cacheSkin(skinsCache: Record<string, HTMLImageElement>): void;
    getCachedSkin(skinsCache: Record<string, HTMLImageElement>, skinURL: string): HTMLImageElement | null;
    flushData(): void;
    strToBuff(code: number, value: string): DataView;
    sendBuffer(buf: DataView): boolean;
    createView(bufsize: number): DataView;
    isConnected(): WebSocket | boolean | undefined;
}
interface LibLmApi {
    name: string;
    publicIP?: string;
    miniMapTeammatesColor?: string;
    log(msg: string): void;
    getOptFromWindow(opt_?: LibLmConnectOptions): LibLmConnectOptions;
    create(opt_?: LibLmConnectOptions): LibLmInstance;
}

declare var LM_MASTER: LmDeltaMasterState;
declare var startSovereignJoin: (region: string, mode: string, token: string) => Promise<void>;
declare var unsafeWindow: LmDeltaAddonWindow | undefined;

interface Window {
    webkitURL?: typeof URL;
    iAgar?: LmIAgarState;
    holdOffSpawn?: boolean;
    prevBg?: string;
    nipplejs?: LmNippleJs;
    drawApp?: LmAddonDrawApp;
    unsafeWindow?: LmDeltaAddonWindow;
    stat?: LibLmApi;
    /* addons/VidMod.user.js reads these through its window parameter (typed Window): the old agar.io
     * client's MC (config.d.ts declares the global) and the page's URL constructor */
    MC?: LmMiniclipApi | null;
    URL: typeof URL;
    /* addons/compatibility/LMtoAgartool.js: the bridge's state for the AgarTool page (its own player,
     * stats and dialog settings; their types are local to that file) */
    ao2t?: { my: object; stat: object; cfg: object };
    /* addons/compatibility/Neoprivate.js: the private server script's hook, run once a socket is set */
    hs?: () => void;
}

/* LMexpress/addons/compatibility/LMtoAgartool.ts (the Legend Mod to AgarTool bridge, ExampleScripts/LMtoAgartool.js
 * is its copy): the page globals it uses by their bare names. */
/* socket.io client (LMexpress/addons/compatibility/socket-io.min.js, vendor; the bridge loads it when io is missing):
 * the calls the bridge makes */
interface LmSocketIoClient {
    connected: boolean;
    on<T>(event: string, callback: (data: T) => void): void;
    emit(event: string, data: unknown): void;
    disconnect(): void;
}
declare var io: { connect(url: string, options: { query: string; reconnection?: boolean }): LmSocketIoClient };
/* modules/chat/chat-embeds.js (window.isLegendExpress): 'True' on Legend Express, else 'False' */
declare function isLegendExpress(): string;
/* the Facebook /me reply (first_name, last_name, gender in key order) the bridge keeps as an implicit global */
declare var fbresponse: Record<string, string>;

/* LMexpress/addons/compatibility/Neoprivate.ts (ExampleScripts/Neoprivate.js is its copy): the userscript manager's
 * GM_info (absent when the extension or the /neo mode loads it as a plain script) and the socket its ogarioWS
 * setter keeps (window.ogarioWS) */
declare var GM_info: { script?: { version?: string } } | undefined;
interface LmNeoWebSocket extends WebSocket { _x?: unknown; }

/* LMexpress/addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.ts (archived; ExampleScripts copy): the
 * old agar.io client's MC hooks it wraps, its WebSocket stand-in and the page's own WebSocket it keeps */
interface LmSnifferMc {
    onPlayerDeath: (this: unknown, ...args: unknown[]) => void;
    _onPlayerDeath: (this: unknown, ...args: unknown[]) => void;
    onPlayerSpawn: (this: unknown, ...args: unknown[]) => void;
    _onPlayerSpawn: (this: unknown, ...args: unknown[]) => void;
    CLIENT_VERSION?: number | string;
}
interface LmSnifferSocket {
    send(data: ArrayBuffer): void;
    close(): void;
    onopen: (event: Event) => void;
    onclose: (event: CloseEvent) => void;
    onerror: (event: Event) => void;
    onmessage: (event: MessageEvent) => void;
}
declare var _WebSocket: typeof WebSocket;
