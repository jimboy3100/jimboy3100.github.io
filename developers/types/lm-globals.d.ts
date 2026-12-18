/* Globals of the Legend Mod page for the type check (node developers/tools/typecheck.js). The mod
 * keeps its state on window under many names, so window takes any property (the compatibility
 * boundary); the ones with a domain contract below are typed. Globals a checked file uses by their
 * bare name are declared here with the file that defines them. One file per domain:
 *   ids.d.ts (CellId, ConnectionId, ProfileId, ConnectionGeneration, PlayerSlotId), coords.d.ts,
 *   connection.d.ts (window.legendmod's socket lifecycle), multibox.d.ts, food.d.ts, spect.d.ts (engine/spect.js), settings.d.ts
 *   (+ settings.generated.d.ts), counters.d.ts (lmCounters), profiler.d.ts (clientProfiler, lmProtocolAudit), loader.d.ts (_lmLoader), mergetimer.d.ts, config.d.ts
 *   (settings, agar config and master files: jQuery, profiles, master headers), core.d.ts (LmCell
 *   from world/cell-model.js, the jelly point index and the globals of the core world files),
 *   extension.d.ts (the extension's own pages: the chrome.* calls they make), dyinglight.d.ts
 *   (utils/dyinglight.js, window.LMDyingLight), misc.d.ts (shop/shop.js,
 *   engine/captcha.js, utils/foggy.js), input.d.ts (engine/core/input: window.hotkeysSetup, the
 *   hotkeys, the key and mouse handlers), app-core.d.ts (window.core of boot/core-init.js, the
 *   application members of app/app-core.js), packets.d.ts (world/packet-dispatcher.js: its members of
 *   window.legendmod, the records its parsers build, the decoded protobuf messages), world.d.ts (the
 *   world update parsers of world/world-cell-updates.js: packet buffer, record layouts, cell identities),
 *   public-api.d.ts (the public window API: window.init, LMPlugins, LMLab and every public global of
 *   developers/tests/fixtures/public-api.json no domain file declares; developers/tests/publicapi.js checks it). */
/// <reference path="ids.d.ts" />
/// <reference path="coords.d.ts" />
/// <reference path="connection.d.ts" />
/// <reference path="ws-client.d.ts" />
/// <reference path="multibox.d.ts" />
/// <reference path="food.d.ts" />
/// <reference path="spect.d.ts" />
/// <reference path="settings.generated.d.ts" />
/// <reference path="settings.d.ts" />
/// <reference path="counters.d.ts" />
/// <reference path="profiler.d.ts" />
/// <reference path="loader.d.ts" />
/// <reference path="mergetimer.d.ts" />
/// <reference path="config.d.ts" />
/// <reference path="pixi-global.d.ts" />
/// <reference path="render.d.ts" />
/// <reference path="render-overlays.d.ts" />
/// <reference path="app.d.ts" />
/// <reference path="app-core.d.ts" />
/// <reference path="app-menu.d.ts" />
/// <reference path="input.d.ts" />
/// <reference path="shop.d.ts" />
/// <reference path="core.d.ts" />
/// <reference path="packets.d.ts" />
/// <reference path="modules.d.ts" />
/// <reference path="engine.d.ts" />
/// <reference path="extension.d.ts" />
/// <reference path="mobile.d.ts" />
/// <reference path="dyinglight.d.ts" />
/// <reference path="misc.d.ts" />
/// <reference path="runtime-globals.d.ts" />
/// <reference path="world.d.ts" />
/// <reference path="public-site.d.ts" />
/// <reference path="addons.d.ts" />
/// <reference path="public-api.d.ts" />
/// <reference path="dom-events.d.ts" />
/* window.LM: the modules' namespace, seeded by modules/utils/_namespace.js (each module fills its
 * part). The fields after VERSION are the other ones the checked files use: isLegendWorld (reset by
 * ws-client.js, master-client.js, runtime-globals.js, app-menu.js), user (profile-sync.js makes it
 * with potionsStatus), and legacy fallbacks that the code reads but nothing in this repository
 * writes (gameMode, lastGameOver, playerCells: their live copies are on legendmod /
 * window._lmLastGameOverField). A field not listed here is a type error: declare it with its writer. */
/* window.lmUtil (modules/utils/_namespace.js, first on every page): the one copy of the small helpers
 * the feature scripts share; LM.utils carries the same functions */
/* lmUtil.lsRead: ok false when the storage could not be read (value null then), else the stored text
 * or null for a key that is not there (#212) */
interface LmStorageRead { ok: boolean; value: string | null; }
/* #269 window.lmStore (modules/utils/_namespace.js): the one stored document. A section: json (a JSON value) or
 * text (a string); bag and name: where the export document keeps it (a legendSettings value: bag 'legendSettings') */
interface LmStoreSpec { kind: 'json' | 'text'; bag?: string; name?: string; }
interface LmStoreApi {
    readonly blocked: boolean;                          /* the stored document could not be read: sections read and write as a blocked storage */
    session: LmStoreApi | null;                         /* the session-only part (sessionStorage 'lmStoreSession'); null on itself */
    readonly limits: { section: number; doc: number };  /* the size limits in characters: a section, the whole document */
    isSection(k: string): boolean;                      /* k is a section of the document (any other key passes through to the storage) */
    getItem(k: string): string | null;                  /* as localStorage: the text, null when none; throws when unreadable */
    setItem(k: string, value: string): void;            /* as localStorage; throws (QuotaExceededError) when refused: kind, rule or size */
    removeItem(k: string): void;
    get(k: string): unknown;                            /* the parsed value (untrusted), null when none or unreadable */
    set(k: string, v: unknown): boolean;                /* false when refused */
    rule(k: string, fit: (v: unknown) => boolean): void; /* the owner's check of the section's whole value */
    /* #265 CRIT-ANALYTICS-CONCURRENT-LOSS: the owner's merge of a json section another tab wrote while this tab changed it:
     * (mine, theirs, base: the value this tab last read or wrote, null when none) => the value to write */
    merge(k: string, fn: (mine: unknown, theirs: unknown, base: unknown) => unknown): void;
    on(k: string, fn: (text: string | null) => void): () => void; /* another tab changed the section; returns the unsubscribe */
    load(): void;
    migrate(): boolean;                                 /* moves the old keys in; false when one stays outside for now */
    flush(): boolean;                                   /* writes the changed sections now; false when refused (they stay to write) */
    syncV2Active(): boolean;
    syncV2Snapshot(): LmSyncStorageSnapshot | null;
    syncV2Commit(expected: LmSyncStorageSnapshot, updates: Readonly<Record<string, string | null>>, meta: LmSyncStorageMeta, policy: LmSyncStoragePolicy, local?: boolean): boolean;
}
/* a key family of the document: every key starting with prefix is a section in bag, under the rest of its name */
interface LmStoreFamily { prefix: string; kind: 'json' | 'text'; bag: string; }
interface LmStoreCtor { new (docKey: string, area: () => Storage | null, specs: Record<string, LmStoreSpec>, families?: LmStoreFamily[]): LmStoreApi; }
/* #269 window.lmStoreRules (modules/utils/_namespace.js): the one copy of the section rules of export, import and sync */
/* #301: versioned sync registers, for canonical settings or indivisible groups.
 * The caller validates and projects stored values; null stamp is an unversioned legacy value.
 * A null value with a stamp is an explicit deletion/reset marker, not absence. */
type LmSyncStamp = readonly [number, string];
interface LmSyncRegister { stamp: LmSyncStamp | null; value: string | null; }
interface LmSyncState { v: 2; rows: Record<string, LmSyncRegister>; }
/* #301: the durable value/metadata snapshot, not an export or a wire payload. */
interface LmSyncStorageSnapshot { sections: Record<string, string | null>; metadata: string | null; }
interface LmSyncHudPlan { sections: Readonly<Record<string, string | null>>; updates: Record<string, string | null>; touched?: readonly string[]; }
interface LmSyncStorageMeta { v: 2; replica: string; state: LmSyncState; }
interface LmSyncBindingsWrite { write: LmBagWrite; values: [string | null, string]; before: [string | null, string | null]; }
interface LmSyncCommandsWrite { write: LmBagWrite; before: string | null; }
interface LmSyncStoragePolicy {
    fit: LmSyncValueCheck;
    project(sections: Readonly<Record<string, string | null>>): Readonly<Record<string, string>> | null;
    defaults?: Readonly<Record<string, string>>;
}
interface LmSyncGameplayPolicy extends LmSyncStoragePolicy {
    rowFor(key: string): string | null;
    materialize(raw: string | null, state: LmSyncState, changed: readonly string[]): string | null;
}
type LmSyncValueCheck = (key: string, value: string | null) => boolean;
interface LmSyncMergeResult {
    state: LmSyncState;
    changed: string[];
    legacyConflicts: string[];
}
interface LmSyncMergeCore {
    read(raw: unknown, fit: LmSyncValueCheck): LmSyncState | null;
    seed(values: Readonly<Record<string, string>>, fit: LmSyncValueCheck): LmSyncState | null;
    edit(state: LmSyncState, replica: string, changes: Readonly<Record<string, string | null>>, fit: LmSyncValueCheck, resolveLegacy?: readonly string[], force?: readonly string[]): LmSyncState | null;
    merge(local: LmSyncState, remote: LmSyncState, fit: LmSyncValueCheck): LmSyncMergeResult | null;
    capture(state: LmSyncState | null, replica: string, before: Readonly<Record<string, string>>, after: Readonly<Record<string, string>>, fit: LmSyncValueCheck, defaults?: Readonly<Record<string, string>>, explicit?: readonly string[], legacyMaterialized?: readonly string[], reset?: readonly string[]): LmSyncState | null;
}
interface LmStoreRules {
    readonly syncV2: LmSyncMergeCore;
    readonly shapes: Readonly<Record<string, 'dict' | 'object' | 'array'>>; /* the JSON shape of a synced section */
    readonly webhooks: readonly string[];                /* the Discord webhook keys (secrets, import-only) */
    readonly pairs: ReadonlyArray<[string, string]>;     /* the sections kept together */
    isSecret(k: string): boolean;                        /* never exported or synced */
    hasReservedKey(rec: Record<string, unknown>): boolean;
    usable(k: string, text: string): boolean;            /* the stored text fits the section's shape */
    exportable(k: string): boolean;                      /* no secret and no meta key */
    /* the sections of a received copy refused alone (a pair together); null: over the document's limit; limits: lmStore.limits */
    refused(copy: Record<string, unknown>, keys: readonly string[], limits?: { section: number; doc: number } | null): Record<string, boolean> | null;
}
interface LmUtilsBase {
    lsGet(k: string): string | null;                    /* localStorage, null when missing or blocked */
    lsSet(k: string, v: string): boolean;               /* false when the write failed */
    lsRead(k: string): LmStorageRead;                   /* tells a missing key from a failed read (#212) */
    lsWritable(k: string): boolean;                     /* the key reads as not there: a write replaces nothing unread (#212) */
    lsKeepBroken(k: string, raw: string | null | undefined): boolean; /* one bounded raw copy '<k>.lmBroken' of a value its owner could not use, before it is replaced (#212) */
    lsGetJson(k: string): unknown;                      /* stored JSON (untrusted), null when missing, blocked or not JSON */
    lsSetJson(k: string, v: unknown): boolean;
    pad2(n: number): string;                            /* 7 -> "07" */
    fmtDuration(ms: unknown, round?: boolean): string;  /* m:ss / h:mm:ss, seconds floored (rounded with round) */
    fmtInt(n: unknown): string;                         /* rounded, en-US thousands commas */
    averageUint64(score: unknown, games: unknown): string | null; /* exact floored uint64 / uint32 decimal quotient */
    fmtCount(v: unknown, fd?: number): string;          /* a count grouped in the chosen language, every digit of a Long or decimal string kept */
    clamp(v: number, a: number, b: number): number;
    hasOwn(o: unknown, k: string | number): boolean;    /* own property; false for null and undefined */
    scope(id: string): LmFeatureScope;                         /* #267: the one live lifecycle scope of a feature id */
}
/* #267 the lifecycle scope of a feature (modules/utils/_namespace.js, lmUtil.scope(id)): every add returns its own
 * undo (run once); dispose() undoes the rest, the last added first, each step alone; after it nothing new starts */
interface LmFeatureScope {
    readonly id: string;
    readonly disposed: boolean;
    readonly size: number;                              /* the steps it still holds (a diagnostic count) */
    add(undo: () => void): () => void;                  /* any other step to undo (a request's abort, an element's removal) */
    timeout(fn: () => void, ms: number): () => void;    /* forgotten once it has run */
    interval(fn: () => void, ms: number): () => void;
    /* a page listener; removed with the same capture */
    listen<K extends keyof WindowEventMap>(target: Window, type: K, fn: (e: WindowEventMap[K]) => void, opts?: boolean | AddEventListenerOptions): () => void;
    listen<K extends keyof DocumentEventMap>(target: Document, type: K, fn: (e: DocumentEventMap[K]) => void, opts?: boolean | AddEventListenerOptions): () => void;
    listen(target: EventTarget, type: string, fn: (e: Event) => void, opts?: boolean | AddEventListenerOptions): () => void;
    /* a listener of window.LMEvents / window._lmHooks, passed by the caller (nothing when it is not there) */
    event<K extends LmEventName>(E: LmEvents | null | undefined, name: K, fn: (data: LmEventMap[K]) => void): () => void;
    hook<K extends LmHookName>(H: LmHooks | null | undefined, name: K, fn: (data: LmHookMap[K]) => void): () => void;
    /* a request held by the scope (its fetch's signal): aborted by abort() or dispose(); done() lets it go */
    request(): LmScopeRequest;
    dispose(): void;
}
interface LmScopeRequest {
    readonly signal: AbortSignal | null;                /* null where the browser has no AbortController */
    abort(): void;
    done(): void;
}
/* the exports of the explicit module source modules/utils/css-color.ts (a type-only import: no runtime module) */
type LmCssColorModule = typeof import('../../LMexpress/modules/utils/css-color');
/* LM.utils: escapeHtml / escapeBasic are the one HTML escaper (modules/utils/html-escape.js); the
 * other utils modules add their own fields (each optional: present once its owner has loaded);
 * the LmUtilsBase helpers are copied in by modules/utils/_namespace.js */
interface LmUtils extends Partial<LmUtilsBase> {
    /* modules/utils/html-escape.js: escapeHtml (escHtml: its old name) escapes & < > " ' `, escapeBasic & < > */
    escapeHtml?: (value: unknown) => string;
    escHtml?: (value: unknown) => string;
    escapeBasic?: (value: unknown) => string;
    /* modules/utils/css-color.js: an explicit module source, so these are the types of its exports
     * (one declaration: the implementation's own signatures) */
    cssColor?: LmCssColorModule['cssColor'];           /* a value safe as a CSS color */
    cssUrl?: LmCssColorModule['cssUrl'];               /* a value safe inside CSS url() */
    hexToRgb?: LmCssColorModule['hexToRgb'];           /* 0xRRGGBB -> "rgb(r,g,b)" */
    hexToRgba?: LmCssColorModule['hexToRgba'];
    parseHex3or6?: LmCssColorModule['parseHex3or6'];   /* #abc / #aabbcc -> [r, g, b] */
    rgbLuminance?: LmCssColorModule['rgbLuminance'];
    luminance?: LmCssColorModule['luminance'];         /* relative luminance of a #hex string */
    inject?: (type: string, code: string) => void; /* modules/utils/inject.js: a script ('javascript') or style ('stylesheet') */
    /* modules/utils/clipboard.js: copyText is the one clipboard write */
    copyText?: (text: string, done?: (ok: boolean) => void) => boolean;
    copyHtml?: (element: string | Element) => boolean;  /* an element's (or selector's) decoded HTML */
    copySync?: (text: string) => boolean;
    boardHtml?: (id: string) => string;
    /* modules/utils/object.js */
    isEquivalent?: (a: Record<string, unknown>, b: Record<string, unknown>) => boolean; /* shallow property equality */
    isObject?: (val: unknown) => boolean;               /* not null, an object, not an array */
    joint?: (a: LmUtilsJointConstructor[]) => LmUtilsJoint; /* consumes a; legacy apply/new chain */
    asType?: <T>(node: unknown, type: (abstract new (...args: never[]) => T) | undefined) => T | null; /* node when an instance of type, else null (the checked DOM cast) */
}
/* LM.utils.joint (modules/utils/object.js): its input constructors and the function it returns,
 * which is also constructible */
interface LmUtilsJointConstructor {
    new (): object;
    apply(receiver: object): unknown;
}
interface LmUtilsJoint extends LmUtilsJointConstructor {
    (): void;
}
/* LM.ui shared panel/control helpers (modules/theme/ui-kit.js; modal chrome in theme/modal-chrome.js) */
interface LmUiLocalizedControls {
    buttonClass: string;
    labels: Array<() => void>;
    register(fn: () => void): void;
    refresh(): void;
    button(label: string | (() => string), title: string | (() => string), onClick: (e: MouseEvent) => void, css?: string): HTMLButtonElement;
}
/* LM.ui has no index: each member is declared with its owner, theme/ui-kit.js here, theme/modal-chrome.js
 * in shop.d.ts, the modules/ui/* owners in modules.d.ts (each optional: present once its owner has loaded) */
interface LmUi {
    el?: <K extends keyof HTMLElementTagNameMap>(tag: K, css?: string | null, text?: string | null, attrs?: Record<string, string>) => HTMLElementTagNameMap[K];
    shield?: (node: HTMLElement) => void;
    toast?: (kind: 'success' | 'info' | 'warning' | 'error', text: unknown, opts?: Record<string, unknown>) => unknown;
    LocalizedControls?: new (buttonClass: string) => LmUiLocalizedControls;
    ensureOverlayCanvas?: (game: HTMLElement, ov: HTMLCanvasElement | null, id: string) => HTMLCanvasElement;
    prepareOverlayCanvas?: (ov: HTMLCanvasElement, rect: DOMRect, dpr: number) => CanvasRenderingContext2D;
    drawGameOverlay?: <A, B>(dr: DrawRender, ov: HTMLCanvasElement | null, id: string, paint: (ctx: CanvasRenderingContext2D, sx: (x: number) => number, sy: (y: number) => number, sc: number, dpr: number, pixi: boolean, a: A, b: B) => void, a: A, b?: B) => HTMLCanvasElement | null;
}
/* LM.launch (modules/boot/launch-params.js): the launch state, read-only. Each member reads the window
 * alias of the same name, which boot/boot-state.js sets from the launch link (boot/init.js: LMVersion);
 * undefined before that. Scripts keep reading and writing the aliases. */
interface LmLaunch {
    readonly url: string | undefined;                       /* the launch link (window.url) */
    readonly realmodePS: string | null | undefined;         /* m= of the launch link */
    readonly searchStr: string | null | undefined;          /* search= */
    readonly searchSip: string | null | undefined;          /* sip= */
    readonly clanpass: string | null | undefined;           /* pass= */
    readonly searchedplayer: string | null | undefined;     /* player= */
    readonly autoplayplayer: string | null | undefined;     /* autoplayer= */
    readonly replayURL: string | null | undefined;          /* replay= */
    readonly replayStart: string | null | undefined;        /* replayStart= */
    readonly replayEnd: string | null | undefined;          /* replayEnd= */
    readonly stateObj: object | undefined;                  /* the history state of the address bar updates */
    readonly LMVersion: string | undefined;                 /* the version the loader passed to init() */
}
type LmBootInitState = 'idle' | 'waiting' | 'running' | 'ready' | 'failed';
/* LM.boot: the boot state (written by modules/boot/init.js and by the loaders and engine files that
 * report a failed start: LMexpress.js, ogario.v4*.js, feature-loaders.js, core-init.js,
 * master-oauth.js) and the boot modules' functions (each optional: present once its owner loaded) */
interface LmBoot {
    initState?: LmBootInitState;
    initError?: string;
    requiredFailed?: string;                            /* the path of the first required script that failed */
    /* modules/boot/init.js */
    triggerLMbtns?: () => void;
    initializeLM?: (modVersion: string) => void;
    startLM?: (modVersion: string, loaderName?: string) => void;
    init?: (modVersion: string, loaderName?: string) => void;
    runImmediateStartup?: () => void;
    /* modules/boot/dom-setup.js, event-bindings.js */
    buildDom?: (modVersion: string) => void;
    snapshotThemeInputs?: () => void;
    bindEvents?: () => void;
    /* modules/boot/boot-state.js */
    onLegendWebsite?: () => boolean;
    launchLink?: () => string | null;                   /* this page's launch link (localStorage url, else the session's) */
    loadericon?: () => void;
    loadersettings?: () => void;
    changeFrameWork?: () => void;
    changeFrameWorkStart?: () => void;
    /* modules/boot/launch-params.js, post-boot.js */
    getParameterByName2?: (name: string | null | undefined) => string;
    openGamepad?: () => void;
    /* modules/boot/premium.js */
    checkLegacyPremium?: (ls: Storage) => boolean;
    toastLegacyPremium?: (tries: number) => void;
    premiumUsers?: () => void;
    premiumUsersScore?: () => void;
    premiumMark?: () => void;                           /* the Premium line of the Profiles tab, on a licence change */
    /* modules/boot/version.js: the published loader versions and update links by loader kind
     * (userscript, extension) */
    LMX_LATEST?: Record<string, string>;
    LMX_OWNER_SINCE?: string;
    LMX_UPDATE_URL?: Record<string, string>;
    compareVersions?: (a: unknown, b: unknown) => number;
    ownerLoader?: () => string;
    loaderKind?: (modVersion: unknown, loaderName?: string) => string;
    updateNotice?: (modVersion: unknown, loaderName?: string) => string;
}
interface LmModules {
    utils?: LmUtils; auth?: LmAuth; chat?: LmChatModule;
    skins?: LmSkins; theme?: LmTheme; ui?: LmUi;
    i18n?: LmI18nModule; dl?: LmDl; server?: LmServer;
    admin?: LmAdmin; settings?: LmSettingsModule; shop?: LmShop;
    leagues?: LmLeagues; social?: LmSocial; economy?: LmEconomy;
    store?: LmStore; profile?: LmProfile; userscripts?: LmUserscripts;
    voice?: LmVoice; boot?: LmBoot; launch?: LmLaunch;
    /* engine/core/protocols/deltio.ts: the player's Delta account and items */
    delta?: LmDeltaApi;
    VERSION?: string;
    /* the namespace's copy of the Expanding Land flag: written only by lmSetLegendWorld (world-state.js) */
    readonly isLegendWorld?: boolean;
    /* a stand-in account (the real one: application.user / legendmod.user); product id -> count */
    user?: { potionsStatus?: Record<string, LmPotionSlot | null | undefined>; boosts?: Record<string, number>; rushBoosts?: Record<string, number> };
    gameMode?: string;                            /* read by config-evaluators.js before legendmod.gameMode */
    lastGameOver?: LmProtoFields;                 /* challenges.js, before window._lmLastGameOverField (the same Game Over message) */
    playerCells?: LmCell[];                       /* LMmobile.js, after legendmod.playerCells */
    /* spect-controller.js & agar-actions.js publish Full Map / Bots flags; modules/server/snez-relay.js reads them */
    presenceFeatures?: { fullMap?: boolean; bots?: boolean };
}
interface Window {
    LM?: LmModules;                               /* LMexpress/modules/utils/_namespace.js */
    /* LMexpress/modules/utils/_namespace.js: the one dynamic page-global access, window[name] for a
     * name built at run time; the value is unknown until the caller narrows it. lmWinSet throws a
     * TypeError when the property cannot be written (as a strict-mode assignment does). */
    _lmFeedInputEpoch?: number; /* controlled life end invalidates ordinary physical feed presses */
    _lmInputHoldFocus?: (command: string) => number; /* input-handlers: current player focus, or -1 for a view hold */
    lmWinGet(name: string): unknown;
    lmWinSet(name: string, value: unknown): void;
    lmStore: LmStoreApi;                          /* LMexpress/modules/utils/_namespace.js: the one stored document (#269) */
    LmStore: LmStoreCtor;                         /* its class (the session part and the tests make their own) */
    lmStoreRules: LmStoreRules;                   /* the section rules of export, import and sync (#269) */
    lmUtil: LmUtilsBase;                        /* LMexpress/modules/utils/_namespace.js: the shared small helpers (LmUtilsBase) */
    legendmod: LmConnection;                      /* engine/core/world/world-state.js + ws-client.js */
    application: LmApplication;                   /* engine/core/app/app-core.js (developers/types/app.d.ts) */
    lmMbPlayers: LmMbPlayers;                     /* engine/core/multibox/mb-players.js */
    /* null: the main player is the one you control (written by lmSetMbUnit only) */
    multiboxPlayerEnabled: number | null;
    lmCounters?: LmCounters;                      /* engine/core/world/profiler.js (absent before it loads) */
    _lmCountersStrict?: boolean;
    /* escape of the connection state machine (ws-lifecycle.js _lmConnTo): true applies a step that is
     * not in _lmConnTable (counted), as before enforcement; unset: it is refused */
    _lmConnLenient?: boolean;
    /* escape of the unit state machine (mb-players.js lmMbPlayers.unitTo): true applies a step that
     * is not in unitTable (counted), as before enforcement; unset: it is refused */
    _lmMbLenient?: boolean;
    _lmLoader: LmLoader;                          /* the lm-loader bootstrap of every loader */
    LMLegendHelper?: { _open?: boolean; open(): void; close(event?: Event): boolean }; /* utils/legendhelper.js */
    getParameterByName2?: (name: string | null | undefined) => string; /* modules/boot/launch-params.js */
    /* the launch state aliases (modules/boot/boot-state.js, LMVersion: boot/init.js); modules read them
     * through LM.launch (LmLaunch) */
    url?: string;
    realmodePS?: string | null;
    searchStr?: string | null;
    searchSip?: string | null;
    clanpass?: string | null;
    searchedplayer?: string | null;
    autoplayplayer?: string | null;
    replayURL?: string | null;
    replayStart?: string | null;
    replayEnd?: string | null;
    stateObj?: object;
    LMVersion?: string;
    lmStateCell: LmStateCellFactory;              /* engine/core/boot/lib-guard.js (STATE-1) */
    lmStateTable: LmStateTableFactory;            /* engine/core/boot/lib-guard.js (STATE-2) */
    /* engine/core/boot/lib-guard.js (event-driven EV-6): the one writer of isFreeSpectate */
    lmSetFreeSpectate: (conn: LmFreeSpectateConn | null | undefined, on: boolean) => boolean;
    /* engine/core/boot/lib-guard.js (event-driven EV-6): the one writer of window.autoPlay */
    lmSetAutoPlay: (on: boolean) => boolean;
    /* engine/core/boot/lib-guard.js (centralized-state STATE-12): the one owner of window.spects */
    lmSpects: LmSpectsOwner;
    /* engine/core/agar-config/agar-identity.js (centralized-state STATE-9a): the one writer of the account identity */
    lmIdentitySet: (partial: Partial<LmIdentity>, why: string) => Array<keyof LmIdentity>;
    /* vendor/toastr.min.js (absent until it has loaded); the bare name toastr is the same LmToastr below */
    toastr?: LmToastr;
}
/* lmSpects (engine/core/boot/lib-guard.js, STATE-12): every change of window.spects, in place (the
 * array keeps its identity). add / remove: whether the list changed; retain: how many it dropped */
interface LmSpectsOwner {
    lastWhy: string;
    add(s: Spect): boolean;
    remove(s: object | null | undefined): boolean;
    retain(pred: (s: Spect) => boolean, why: string): number;
    clear(why: string): void;
}
/* lmStateCell (engine/core/boot/lib-guard.js): one owned value with its one writer. An event's data
 * carries value and from only when they are plain (LMEvents freezes what it passes) */
type LmStateCellPlain = string | number | boolean | null;
type LmStateCellEvent = LmEventBase & {
    readonly cell: string;
    readonly value: LmStateCellPlain | undefined;
    readonly from: LmStateCellPlain | undefined;
    readonly why: string;
    readonly generation: number;
};
/* the LMEvents events a cell may emit: those of LmEventMap whose data is LmStateCellEvent */
type LmStateCellEventName = { [K in LmEventName]: [LmEventMap[K]] extends [LmStateCellEvent] ? ([LmStateCellEvent] extends [LmEventMap[K]] ? K : never) : never }[LmEventName];
/* a step of a transition table: [from ('*': any), why, to] */
type LmStateCellRow<T> = readonly [T | '*', string, T];
interface LmStateCellOptions<T> {
    /* false (or a throw) refuses the value: counted, warned once, the value stays */
    validate?: (next: T, prev: T) => boolean;
    /* the allowed steps; a step not in it is refused like an invalid value */
    table?: ReadonlyArray<LmStateCellRow<T>>;
    /* emitted after each change, only while LMEvents has a listener for it */
    event?: LmStateCellEventName;
    /* the counter a refusal adds to (default stateCellRefused) */
    counter?: LmCounterName;
}
type LmStateCellListener<T> = (value: T, prev: T, why: string) => void;
interface LmStateCell<T> {
    readonly name: string;
    get(): T;
    /* whether it was applied: false for the same value and for a refused one */
    set(value: T, why: string): boolean;
    /* changes applied so far, the why and Date.now() of the last one ('initial' and the creation time before any) */
    readonly generation: number;
    readonly why: string;
    readonly at: number;
    /* the owner's follow-ups after each change; returns the function that removes it */
    onChange(fn: LmStateCellListener<T>): () => void;
}
type LmStateCellFactory = <T>(name: string, initial: T, opts?: LmStateCellOptions<T>) => LmStateCell<T>;
/* the account identity (engine/core/agar-config/agar-identity.js, centralized-state STATE-9a): the
 * window names of the same names are accessors over one lmStateCell each, written by lmIdentitySet */
interface LmIdentity {
    loggedIn: boolean;
    agarioUID: string;
    agarioEncodedUID: string;
    agarioID: string;
    agarioProfileName: string;
    expandingLandUID: string;
    /* STATE-9b: the LM score, the account's level, XP and the XP of the next level (undefined until the
     * account's first level), the this-week leagues response and the friend list */
    LMscore: number;
    agarioLEVEL: number | undefined;
    agarioXP: number | undefined;
    agarioNextXP: number | undefined;
    lastLeaguesResponse: LmLeaguesInfoDetail | null;
    _friendListData: LmFriendListData | null;
}
type LmIdentityCells = { readonly [K in keyof LmIdentity]: LmStateCell<LmIdentity[K]> };
/* #253 ROOT-A02-10: P1's life (application._lmP1LifeTo, app-life-events.ts): 'lobby' before its first life
 * and after a life left without a death, 'alive' from its spawn, 'dead' from its death; the step words */
type LmP1LifeState = 'lobby' | 'alive' | 'dead';
type LmP1LifeStep = 'spawn' | 'death' | 'end';
/* lmStateTable (engine/core/boot/lib-guard.js, STATE-2): the transition writer of a state S kept on
 * each object O (connection, multibox unit, spectator tile); P: the patterns of the table's rows */
type LmStateTableRow<P, W extends string = string> = readonly [P, W, P];
/* W: the whys of its steps */
interface LmStateTableOptions<S, O, P, W extends string = string> {
    /* the object's state (its default when unset) and the writer of an applied step */
    get(o: O): S;
    set(o: O, next: S, why: W): void;
    /* the from of a row that matches every state (default '*') and the match of a pattern (default ===) */
    wildcard?: P;
    is?: (pattern: P, state: S) => boolean;
    /* true: a step to the same state needs a row and is written again; else it is a no-op */
    sameRows?: boolean;
    /* true: an illegal step is counted, warned and still applied; else refused unless lenient() */
    apply?: boolean;
    lenient?: () => boolean;
    /* the lmCounters counter of an illegal step */
    counter: LmCounterName;
    /* an illegal step: its key (warned once per key), the domain's own count, the warning's text */
    pair(o: O, from: S, next: S, why: W): string;
    illegal?: (o: O, pair: string) => void;
    warn(o: O, pair: string, why: W, applied: boolean): string;
    /* the record of the keys warned (default one per table); devOnly: warned in developer mode only */
    warned?: (o: O) => Record<string, boolean>;
    devOnly?: boolean;
    /* emitted after each applied step, only while LMEvents has a listener for it */
    event?: LmStateCellEventName;
}
interface LmStateTable<S, O, W extends string = string> {
    readonly name: string;
    /* whether it was applied */
    to(o: O, next: S, why: W, onlyFrom?: S): boolean;
    /* is from > next by why legal */
    ok(from: S, why: W, next: S): boolean;
    /* steps applied so far */
    readonly generation: number;
}
type LmStateTableFactory = <S, O, P = S | '*', W extends string = string>(name: string, table: ReadonlyArray<LmStateTableRow<P, W>>, opts: LmStateTableOptions<S, O, P, W>) => LmStateTable<S, O, W>;
/* engine/core/settings/theme-presets.js: the theme values (LmThemeValues of settings.generated.d.ts); a by-name
 * read or write of a key not known at compile time goes through a local typed LmThemeByName (config.d.ts) */
declare var defaultSettings: LmThemeValues;
declare var toastr: LmToastr;                     /* vendor/toastr.min.js */
/* toastr (window.toastr and the bare name, the one declaration of it): the calls by kind (toastr[type]
 * with an LmToastType), its other members (options, clear and remove: a toast's element as its caller
 * kept it, or all; version) and the marks the mod sets on it: of the hooks that wrap the calls
 * (modules/notifications.js _lmNotifWrapped, addons/LmAddonForDelta.user.js __LM_CHATCMD_HOOKED__),
 * of core/boot/lib-guard.js' stand-in (_lmStandIn) and of modules/replaystudio.js' muted one while a
 * seek runs (_lmHushed). A type literal, not an interface: modules/notifications.js wrapToastr reads
 * it as a Record<string, unknown> */
type LmToastr = {
    info: LmToastrShow;
    success: LmToastrShow;
    warning: LmToastrShow;
    error: LmToastrShow;
    options: LmToastrOptions;
    clear(toast?: object | null, opts?: { force?: boolean }): void;
    remove(toast?: object | null): void;
    version?: string;
    _lmNotifWrapped?: boolean;
    __LM_CHATCMD_HOOKED__?: boolean;
    _lmStandIn?: boolean;
    _lmHushed?: boolean;
};
/* toastr's options (toastr.options, and the third argument of a call): the ones the mod sets, the rest by name */
/* a toast that can carry private details (modules/notifications.js STREAMER_PRIVATE): held while
 * Streamer Mode is on (#195, owner decision 2026-12-12) */
type LmToastPrivate = 'chat' | 'mention' | 'invite' | 'server' | 'account' | 'party';
interface LmToastrOptions {
    positionClass?: string; timeOut?: number; extendedTimeOut?: number; newestOnTop?: boolean;
    closeButton?: boolean; preventDuplicates?: boolean; onclick?: (() => void) | null;
    /* Legend Mod's, toastr ignores it: the toast is private (held while Streamer Mode is on) */
    lmPrivate?: LmToastPrivate;
    /* Legend Mod's, toastr ignores it: the Notification centre category it is filed in (notifications.js
     * CATEGORIES), whatever its translated text says */
    lmCategory?: string;
    [opt: string]: unknown;
}
/* a toastr call (message, title, options): the toast's jQuery element (the vendor, lib-guard's stand-in
 * and notifications.js' muted path, which returns root.jQuery(): jQuery loads before every caller);
 * notifications.js keeps the one it wrapped as _lmOriginal */
type LmToastrShow = ((msg: string, title?: string, opts?: object) => LmJQuery) & { _lmOriginal?: LmToastrShow };
declare function lmT(key: string, vars?: unknown): string;                   /* languages/lm-i18n.js */
