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

interface LmThemeBridgeApi {
    apply(data: unknown): boolean;
    clean(data: unknown): LmThemeBridgeTheme | null;
    url(href: string): string;
    trusted(ev: LmThemeBridgeMessageEvent | null | undefined): boolean;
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
declare var nickGenerator: { maxLength: number };
declare var lmThemeHash: (() => string) | undefined;
