/* The public window API that addons, plugins, user scripts, the mobile app and the loaders call, as
 * developers/LMEvents.md and the loaders document it, where no other declaration types it: window.init (the
 * loaders' start call), window.LMPlugins (modules/plugins.js), window.LMLab (modules/lab.js) and, below, every
 * other `public` name of developers/tests/fixtures/public-api.json no domain file declares. LMEvents
 * (modules.d.ts), lmMbPlayers (multibox.d.ts), application (app.d.ts) and Settings (settings.d.ts)
 * have their own. The usage contract of all of them (each documented use compiles, each wrong one
 * gives its own diagnostic) is developers/tests/fixtures/public-api-usage.ts, compiled by
 * developers/tests/unsafetypes.js. */

/* window.init(modVersion, loaderName): modules/boot/init.js, and LMexpress.js's stand-in before it
 * (developers/loader/shared.js lmxAddInitCall calls it) */
interface LmInit {
    (modVersion: string, loaderName?: string): void;
    /* LMexpress.js's stand-in: it keeps the arguments until boot/init.js replaces it */
    _lmStub?: boolean;
    /* a required file of the stand-in failed: the loaders report the mod missing */
    _lmStubFailed?: boolean;
}

/* ---- LMPlugins (modules/plugins.js): a plugin's side and the User Scripts window ---- */
type LmPluginValue = boolean | number | string | undefined;
/* a setting the panel shows (plugins.js validateSchema keeps the valid ones, at most 20) */
interface LmPluginSetting {
    key: string;
    type?: 'text' | 'number' | 'checkbox';
    label?: string;
    default?: boolean | number | string;
    min?: number;
    max?: number;
    maxLength?: number;
}
/* LMPlugins.ready(options) */
interface LmPluginReadyOptions {
    settings?: LmPluginSetting[];
    /* after the player saved them */
    onSettingsChange?: (values: Record<string, LmPluginValue>) => void;
    /* the player turned it off / on again without a reload */
    onDisable?: () => void;
    onEnable?: () => void;
}
/* what ready() returns: the saved settings (the defaults outside a slot, id null then) */
interface LmPluginHandle {
    readonly id: string | null;
    get(key: string): LmPluginValue;
    values(): Record<string, LmPluginValue>;
}
/* LMPlugins.list(): one of the 5 slots */
interface LmPluginSlotInfo {
    slot: number;
    id: string;
    name: string;
    version: string;
    empty: boolean;
    enabled: boolean;
    status: string;
    registered: boolean;
    compatible: boolean;
}
/* LMPlugins.instance(): taken while the script runs; its ready() may come later and registers on
 * that slot only while the same run of the script is the slot's current one */
interface LmPluginInstance {
    readonly slot: number | null;
    ready(options?: LmPluginReadyOptions): LmPluginHandle;
}
interface LmPlugins {
    ready(options?: LmPluginReadyOptions): LmPluginHandle;
    instance(): LmPluginInstance;
    /* the User Scripts window at a view (the list of slots without one) */
    open(view?: 'plugins' | 'editor' | 'experiments'): void;
    close(): void;
    isOpen(): boolean;
    list(): LmPluginSlotInfo[];
    /* a slot's "Runs at start" switch; skipConfirm: no question before it runs */
    setEnabled(slot: number, on: unknown, skipConfirm?: unknown): boolean;
    /* redraws the window (lab.js after an experiment was added or switched) */
    _refresh(): void;
    /* the address check userscripts.js shares */
    readonly _pure: {
        safeUrl(url: string | null | undefined): string;
        redirectOk(requested: string, finalUrl: string | null | undefined, redirected: boolean | undefined): boolean;
    };
}

/* ---- LMLab (modules/lab.js): the experiments shown in the User Scripts window ---- */
/* LMLab.register(experiment): id is a letter then letters, digits, _ . - (40 at most) */
interface LmLabExperiment {
    id: string;
    name: string;
    description?: string;
    onEnable?: () => void;
    onDisable?: () => void;
}
/* LMLab.list(): slot is the User Scripts slot of the plugin that registered it (0: none) */
interface LmLabItem {
    id: string;
    name: string;
    description: string;
    enabled: boolean;
    slot: number;
    builtIn: boolean;
}
interface LmLab {
    /* false: an invalid one, or the id is taken */
    register(experiment: LmLabExperiment): boolean;
    /* whether it is on now (false for an unknown id) */
    set(id: string, on: boolean): boolean;
    isEnabled(id: string): boolean;
    list(): LmLabItem[];
    /* every experiment off; skipConfirm: no question first. false when the player said no */
    reset(skipConfirm?: boolean): boolean;
    /* the User Scripts window at the experiments */
    open(): void;
    /* kept for scripts that called it: the switches are redrawn in the User Scripts window */
    _mount(): boolean;
    /* modules/plugins.js: the plugin of User Scripts slot n was turned off ('off'), is back without a
     * reload ('on') or its script ended for good ('gone': replaced or erased); its experiments follow */
    _slot(n: number, state: 'off' | 'on' | 'gone'): void;
    /* the pure helpers (developers/tests/plugins.js) */
    readonly _pure: object;
}

interface Window {
    /* set by LMexpress.js (its stand-in) or modules/boot/init.js; absent before either loads */
    init?: LmInit;
    /* modules/plugins.js and modules/lab.js, once loaded */
    LMPlugins?: LmPlugins;
    LMLab?: LmLab;
}

/* ---- The rest of the public window API (MI-04c): every `public` name of
 * developers/tests/fixtures/public-api.json that no other declaration types, with the file that creates it.
 * developers/tests/publicapi.js checks that each public name resolves to a declared Window property
 * (not Window's any index) and lists them in the 'Public window API' table of developers/LMEvents.md. ---- */

/* window.LMDyingLightDirector (utils/dyinglight.js): the day / night director of Dying Light, frozen */
interface LmDyingLightDirectorInfo {
    readonly running: boolean;
    readonly on: boolean;
    /* the director's clock in ms (0 while off) and its phase id */
    readonly clock: number;
    readonly phase: string | null;
    readonly replay: boolean;
    readonly busy: boolean;
    /* the scene shown and the one loading (their URLs) */
    readonly scene: string | null;
    readonly loading: string | null;
    readonly sounds: number;
    readonly timer: boolean;
    readonly listeners: number;
    readonly ghost: boolean;
    readonly toasts: number;
    readonly threat: { readonly on: boolean; readonly level: number; readonly asked: boolean; readonly timer: boolean; readonly listeners: number; readonly shown: boolean };
    readonly audio: {
        readonly ctx: AudioContextState | null; readonly bed: string | null; readonly fading: number;
        readonly heart: { readonly level: number; readonly bpm: number; readonly vol: number; readonly beats: number };
        readonly fx: boolean; readonly events: Readonly<Record<string, number>>;
    };
}
interface LmDyingLightDirector {
    /* the phase id at ms of the cycle */
    phaseAt(ms: number): string;
    info(): LmDyingLightDirectorInfo;
    /** Demand-driven committed-game telemetry. Optional for older public scripts. */
    trophyCycle?(): Readonly<{ active: boolean; generation: number; clockMs: number }>;
}

/* window.LMPractice (modules/practice.js): the practice arena; sim and config() are its own records */
interface LmPractice {
    on: boolean;
    sim: object;
    open(): void;
    close(): void;
    toggle(): void;
    isOpen(): boolean;
    start(c: unknown, opts?: { confirm?: boolean, keepOpen?: boolean }): boolean;
    stop(rejoin: boolean): void;
    restart(): void;
    state(): Record<string, unknown>;
    /* the run's simulation clock (ms) for lm, its stand-in socket's connection, else null (#126 A25) */
    liquidClockMs(lm: unknown): number | null;
    /* the simulation time (ms, the clock of liquidClockMs) when own cell id of lm's run may merge, else null (#146) */
    mergeAtMs?(lm: unknown, id: unknown): number | null;
    config(): object;
    reloadCfg(): void;
    run(action?: string, arg?: unknown): void;
}

/* window._lmMobileHost (LMmobile/LMmobile.js): the editor's part (LmMobileEditorHost) and reloadPrefs */
interface LmMobileHost extends LmMobileEditorHost {
    /* the control groups: left, right, the small right one and the drawer */
    root: { left?: LmMobileGroup; right?: LmMobileGroup; small?: LmMobileGroup; drawer?: HTMLElement | null };
    /* the stored preferences changed (a script or check): apply them now */
    reloadPrefs?: () => void;
    /* #233 DLM-R03: the touch controls' drawn boxes; the main menu fit places the menu beside them */
    menuAvoid?: () => LmMenuFitRect[];
}

/* window.lmMenuFit (engine/core/input/input-handlers.js): fits the main menu now and returns the plan;
 * queue (once per frame), plan (the pure fit) and state are added right after it is set */
interface LmMenuFit {
    (): LmMenuFitPlan | null | undefined;
    queue?: () => void;
    plan?: (o: LmMenuFitInput) => LmMenuFitPlan;
    state?: () => LmMenuFitState | null;
}

/* window.lmActiveUnit (engine/core/multibox/mb-camera-hud.js) */
interface LmActiveUnitFn {
    (lite: true): LmActiveUnitLite | null;
    (lite?: boolean): LmActiveUnit | null;
}

type LmMbStatusName = 'alive' | 'dead' | 'connecting' | 'offline';

type LmWaveRouteName = 'agile' | 'primary' | 'direct';
interface LmWaveSubmission {
    route: LmWaveRouteName;
    senderID: number;
    relayGen?: number;
    roomSeq?: number;
}

/* window.ogarioWS: the game socket a script keeps there: Neoprivate.js's page WebSocket, or the relay
 * wrapper of standby-server.js (isFake, with its own sockets: a URL not opened yet, or a socket) */
interface LmOgarioWs {
    readonly readyState: number;
    isFake?: boolean;
    sockets?: ReadonlyArray<string | { readonly readyState: number } | null | undefined>;
    send(data: ArrayBuffer): void;
    sendWaveNow?(data: ArrayBuffer): LmWaveSubmission | null;
    sendExtPos30Now?(data: ArrayBuffer): boolean;
    sendSpfxNow?(data: ArrayBuffer): boolean;
    sendAltCmdNow?(data: ArrayBuffer): boolean;
    sendVoiceNow?(data: ArrayBuffer): boolean;
    canSendVoice?(): boolean;
    /* #235 ORI-R235-12: the Agile connection is ready for an Agile-only frame (opcode 43): sent now, not only cached */
    canSendAgile?(): boolean;
    ensureVoiceSocket?(): boolean;
    canSendChat?(): boolean;
    sendChatNow?(data: ArrayBuffer): boolean;
    /* #237 R237-05: the last sendChatNow went to some of the relays its readers need, not all */
    chatSendPartial?(): boolean;
    /* #230: cached and sent to Agile only, never to Delta's socket */
    sendAgileOnly?(data: ArrayBuffer): void;
    hasLegacyDeltaPeers?(): boolean;
    /* the relay wrapper's readiness (standby-server.js LmRelayReadiness): its route and room revision */
    getRelayState?(): { mode: 'primary' | 'alt' | 'none'; roomRev: number; transportOpen?: boolean; protoReady?: boolean; roomRegistered?: boolean; agileGen?: number; agileRoomSeq?: number; deltaID?: number; agileID?: number };
    /* #255 R30: the team list row of a player by his Agile id while Delta carries the list (verified), 0 for none */
    agileTeamPid?(pid: number): number;
}

interface Window {
    /* ---- the mod. Required: made while the mod boots (LMexpress.js modules, the engine files of ogario.v4.js),
     * before the mobile app, a user script or a plugin runs; optional: loaded later or only on some pages ---- */
    LMDyingLight?: LmDyingLight;                   /* utils/dyinglight.js */
    LMDyingLightDirector?: LmDyingLightDirector;   /* utils/dyinglight.js */
    LMPractice?: LmPractice;                       /* modules/practice.js */
    OgVer: number;                                 /* engine/core/stats/history-badges.js: the build number */
    _lmEvReplayOn?: boolean;                       /* engine/core/replay/replay-runtime.js: a replay is playing */
    readonly _lmReplayPaused?: boolean;            /* written by lmSetReplayPaused (replay/replay-runtime.js) */
    _lmStaticInitPending?: boolean;                /* engine/ogario.v4.static.js (true), boot/core-init.js (false) */
    _lmLaunchParamsLoaded?: boolean;               /* modules/boot/launch-params.js */
    _lmExtendedUiInitDone?: boolean;               /* LMexpress/lm_extended_ui.js */
    addBox: () => Spect | null;                    /* engine/spect/factories.js: a multibox / spectator unit */
    /* modules/boot/boot-state.js, boot/launch-params.js, modules/dyinglight/dyinglight.js: localStorage 'dyinglight1load' ('yes': on) */
    dyinglight1load: string | null;
    isMobile?: boolean;                            /* modules/boot/post-boot.js (engine/core/boot/runtime-globals.js) */
    lmActiveUnit: LmActiveUnitFn;                  /* engine/core/multibox/mb-camera-hud.js */
    lmPlayerPoint: <T extends { x?: number, y?: number, mass?: number }>(mainOnly: boolean, screen: boolean, out: T) => (T & LmPlayerPoint) | null; /* mb-camera-hud.js */
    lmMbSlotColor: (slot: number) => string;       /* mb-camera-hud.js */
    /* engine/core/multibox/mb-players.js */
    lmMbCanSteer: (p: LmConnection | LmMbUnit | null | undefined) => boolean;
    lmMbPendingUnit: () => LmMbUnit | null;
    lmMbStatus: (p: LmConnection | LmMbUnit | null | undefined, written?: boolean) => LmMbStatusName;
    lmMbUnitValid: (sp: LmConnection | LmMbUnit | null | undefined) => boolean;
    lmHudScale: () => number;                      /* engine/core/input/input-handlers.js */
    lmUiScale: () => number;                       /* input-handlers.js (#219 the interface scale, 1 at the default) */
    lmMenuFit: LmMenuFit;                          /* input-handlers.js */
    lmReplaySeek: (delta: number) => void;         /* engine/core/replay/replay-runtime.js */
    lmReplayTogglePause: () => void;               /* replay-runtime.js */
    /* modules/boot/boot-state.js (1); compared with '0' / '1' by DiscordSIP.user.js and chat-embeds.js */
    messageone?: number | string;
    /* engine/core/boot/lib-guard.js: the old name of window.legendmod */
    ogario: LmConnection;
    /* LMexpress/standby-server.js and Neoprivate.js: the game socket (null: none) */
    ogarioWS?: LmOgarioWs | null;
    /* standby-server.js: explicit team relay wrapper constructor (SOCK-10) */
    _lmRelayWrapperCtor?: typeof WebSocket;
    /* modules/dyinglight/dyinglight.js: open the Dying Light setup (startup: the boot's own call), turn it off */
    opendyinglight: (startup?: boolean) => void;
    stopdyinglight: () => void;
    /* modules/admin/admin.js (showstatsphp: legend.sniff2.js's old name of it) */
    showstatsphp2?: () => void;
    showstatsphp?: () => void;
    /* ---- the mobile app (LMmobile/LMmobile.js) ---- */
    /* a touch-only device in phone mode (LMmobile's phone layout, fullscreen landscape, menu bounds) */
    LM_IS_MOBILE?: boolean;
    /* LMmobile's touch controls run on this page: a touch-only device, or a hybrid touchscreen device
     * (_lmTouchHybrid set automatically by play.html's mobile-loader) */
    LM_TOUCH_CONTROLS?: boolean;
    _lmTouchHybrid?: boolean;
    lmIsEmulatedMouse?: (e: MouseEvent) => boolean;
    _lmMobileHost?: LmMobileHost;
    _lmMobileFeedHeld?: () => boolean;
    _lmMobileFeedStop?: () => void;
    _lmPhoneVis?: (on: boolean) => void;
    _lmWakeLock?: WakeLockSentinel | null; /* engine/core/app/app-menu-visibility.js: the screen wake lock held while the menu is hidden */
    _lm_fitHC?: () => void;
    /* ---- the addons' own (LMexpress/addons/, ExampleScripts/ read them) ---- */
    __WS_send?: WebSocket['send'];                 /* utils/DiscordSIP.user.js: the page's own WebSocket send */
    scver?: string | undefined;                    /* addons/compatibility/Neoprivate.js: its version */
}
