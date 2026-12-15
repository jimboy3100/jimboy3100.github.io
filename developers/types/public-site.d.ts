/* Public website scripts (lib/lm-*.ts, nicks/*.ts, skins/skins.ts): globals and cross-page APIs
 * declared here with zero unsafe `any` for strict typecheck (developers/tsconfig.check.json). */

type LmPublicThemePreference = 'dark' | 'light' | null;

interface LmPublicThemeApi {
    isDark(): boolean;
    subscribe(listener: (dark: boolean, preference: LmPublicThemePreference) => void): () => void;
    setPreference(value: LmPublicThemePreference): boolean;
    toggle(): boolean;
    reset(): boolean;
}

interface LmI18nApi {
    onChange(fn: (code: string, prev: string, from: string) => void): () => void;
    ready(fn: () => void): void;
    has(key: string): boolean;
    t(key: string, vars?: unknown): string;
    apply(root?: ParentNode | Element | null): void;
    renderPickers?: (root?: ParentNode | Element | null) => void;
    lang(): string;
    dir(): string;
    num(): string;
    prefixed(prefix: string, lang?: string): Record<string, string>;
    format(text: string, vars?: unknown): string;
    chosen(): string;
    names?: string[];
    setLang(code: string, cb?: () => void): void;
}

interface LmNicknameSymbolGroup {
    label: string;
    symbols: string[];
}

interface LmPublicMediaOptions {
    roots?: Element[];
    onSync?: (suspended: boolean, visible: (node: Element) => boolean) => void;
}

interface LmPublicMediaApi {
    load(frame: Element, url?: string | null): boolean;
    unload(frame: Element): boolean;
    watch(doc: Document, win: Window, options?: LmPublicMediaOptions): () => void;
}

type LmServerStatusKind = 'checking' | 'online' | 'offline' | 'unavailable';

interface LmServerStatusState {
    state: LmServerStatusKind;
    alive: number | null;
    connected: number | null;
    spectators: number | null;
    uptime: number | null;
    mapScale: number | null;
}

interface LmServerStatusPollerOptions {
    render?: (state: LmServerStatusState) => void;
    fetcher?: typeof fetch;
    doc?: Document;
    win?: Window;
    intervalMs?: number;
    timeoutMs?: number;
}

interface LmServerStatusPoller {
    start(): void;
    stop(): void;
    refresh(): Promise<void>;
    snapshot(): LmServerStatusState;
    repaint(): void;
}

interface LmServerStatusApi {
    normalize(d: unknown): LmServerStatusState;
    createPoller(opts?: LmServerStatusPollerOptions): LmServerStatusPoller;
    formatUptime(s: unknown): string;
    formatScale(s: unknown): string;
}

interface LmMonitorDurationRow {
    duration_secs?: number | string | null;
}

interface LmMonitorViewApi {
    activity(total: number, playing: number): void;
    durations(rows: ReadonlyArray<LmMonitorDurationRow> | null | undefined): void;
    refreshError(failed: boolean): void;
}

interface LmThemeBridgeTheme {
    [key: string]: string;
    pc: string;
    pc2: string;
    mc: string;
    tc: string;
    tc2: string;
    bg: string;
    op: string;
    btc: string;
    b1: string;
    b2: string;
    b3: string;
    b4: string;
    b1b: string;
    b2b: string;
    b3b: string;
    b4b: string;
    hm: string;
    hb: string;
    ht: string;
    hf: string;
    hw: string;
    hs: string;
    rad: string;
    rs: string;
    lang: string;
}

interface LmThemeBridgeMessageEvent {
    data?: unknown;
    source?: unknown;
    origin?: string;
}

/* an event trusted() accepted: an lm-theme message with a plain-object theme from the opener or embedder, on a game origin */
interface LmThemeBridgeTrustedEvent extends LmThemeBridgeMessageEvent {
    data: { type: 'lm-theme'; theme: Record<string, unknown> };
    origin: string;
}

interface LmThemeBridgeApi {
    apply(data: unknown): boolean;
    clean(data: unknown): LmThemeBridgeTheme | null;
    url(href: string): string;
    trusted(ev: LmThemeBridgeMessageEvent | null | undefined): ev is LmThemeBridgeTrustedEvent;
    reset(): void;
    isOff(): boolean;
    image(v: unknown): string;
    isThemed(): boolean;
    getLang(): string;
    urlLang(): string;
    getTheme(): LmThemeBridgeTheme | null;
    onApply(fn: (theme: LmThemeBridgeTheme) => void): void;
}

interface MediaQueryList {
    addListener(callback: ((ev: MediaQueryListEvent) => void) | null): void;
}

declare var LMPublicTheme: LmPublicThemeApi;
declare var LMPublicMedia: LmPublicMediaApi;
declare var LMServerStatus: LmServerStatusApi;
declare var LMMonitorView: LmMonitorViewApi;
declare var LMNicknameSymbols: LmNicknameSymbolGroup[];
declare var lmThemeBridge: LmThemeBridgeApi;
declare var sortAsc: boolean | undefined;
interface LmNickStoredInput extends HTMLInputElement {
    storedValue?: string;
}
interface LmNickGeneratorState {
    input: LmNickStoredInput;
    selStart: number | null;
    selEnd: number | null;
    maxLength: number;
}
declare var nickGenerator: LmNickGeneratorState;
interface Window {
    getRandomInt: (min: number, max: number) => number;
    isA_Z: (value: string) => boolean;
    generateNick: (value: string) => boolean;
    GenerateNickFunction: (event: Event) => void;
    fetchRandomWord: (signal?: AbortSignal) => Promise<string | null>;
    generateWordComboName: () => Promise<void>;
    generateNameWithUrbanWord: () => Promise<void>;
    applyRandomFontAndDisplay: (name: string) => void;
    /* nicks/nicknamechars.js: closes its panel (the onclick of its close button) */
    closecustomskinsIframe: () => void;
}
declare var lmThemeHash: (() => string) | undefined;

type LmMonitorPageKind = 'live' | 'history';
interface LmMonitorServerParts {
    id: string;
    host: string;
    region: string;
    mode: string;
    display: string;
}
interface LmMonitorGateOptions {
    kind: LmMonitorPageKind;
    validationUrl: string;
    expectedUsername: string;
    onAuthorized(): void;
    onUnauthorized?(): void;
    fetcher?: typeof fetch;
    requestTimeoutMs?: number;
}
interface LmMonitorRequestOptions {
    signal?: AbortSignal;
    timeoutMs?: number;
    /* a JSON body: apiFetch sends a POST (the Bugs view's admin actions, #254) */
    post?: string;
}
interface LmMonitorGate {
    monitorKey(): string;
    checkAuth(): boolean;
    isAuthorized(): boolean;
    showLogin(): void;
    apiFetch(url: string, options?: LmMonitorRequestOptions): Promise<Response>;
    readJson(response: Response, options?: LmMonitorRequestOptions): Promise<unknown>;
    apiJson(url: string, options?: LmMonitorRequestOptions): Promise<unknown>;
    doLogin(): void;
    bind(): void;
}
/* a popover's anchor in page coordinates (LMMonitorCommon.placePopover) */
interface LmMonitorPopupAnchor { left: number; top: number; bottom: number; }
/* a row of the clan tag column: the plain tag and its hash (LMMonitorCommon.createTags) */
interface LmMonitorTagRow { tag: string; tagPlain: string; }
interface LmMonitorTags {
    learn(rows: readonly LmMonitorTagRow[]): void;
    cell(row: LmMonitorTagRow): string;
    text(row: LmMonitorTagRow): string;
}
interface LmMonitorCommonApi {
    createGate(options: LmMonitorGateOptions): LmMonitorGate;
    translate(key: string, english: string): string;
    format(template: string, vars: Record<string, string | number>): string;
    record(value: unknown): Record<string, unknown> | null;
    escape(value: unknown): string;
    csvCell(value: string | number | null): string;
    popoverTime(ts?: number): string;
    popoverDuration(secs?: number): string;
    popoverRow(label: string, valueHtml: string): string;
    popoverFlag(cc: string): string;
    placePopover(pop: HTMLElement, anchor: LmMonitorPopupAnchor): void;
    createTags(): LmMonitorTags;
    countryCode(value: unknown): string;
    parseServer(raw: string | null | undefined): LmMonitorServerParts;
    timeAgo(unix: number, kind: LmMonitorPageKind): string;
    formatTime(unix: number | null | undefined): string;
    formatDuration(secs: number | null | undefined): string;
    toLocalISOString(date: Date): string;
    pages(totalPages: number, current: number): number[];
    renderPagination(containerId: string, totalItems: number, current: number,
        onPageClick: (page: number) => void, kind: LmMonitorPageKind): void;
}
declare var LMMonitorCommon: LmMonitorCommonApi;
