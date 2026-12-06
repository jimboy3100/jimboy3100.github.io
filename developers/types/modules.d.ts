/* Feature modules (LMexpress/modules/**): the page globals they use by bare name
 * or on window, and the shared surfaces they talk through. Referenced from lm-globals.d.ts.
 *   LMEvents  engine/core/boot/lib-guard.js (developers/LMEvents.md): typed once here
 *   _lmHooks  engine/core/boot/lib-guard.js: the internal hooks (LmHookMap), typed here too
 *   window.LM utils/_namespace.js (LmModules in lm-globals.d.ts) */

/* ------------------------------------------------------------------ LMEvents */
/* where an event comes from (lib-guard.js context()) */
type LmEventContext = 'live' | 'practice' | 'replay';
/* every event's data: a frozen plain object; emit() adds context. Type literals (not interfaces), so
 * each event's data is also an LmEventData (app.d.ts: what lib-guard.js passes to a listener) */
type LmEventBase = {
    readonly context: LmEventContext;
};
/* the multibox player events (playerAdded ... playerDisconnected) */
type LmPlayerEvent = LmEventBase & {
    readonly slot: PlayerSlotId;
    readonly source: ConnectionId;
    readonly slotEpoch: number;
    readonly socketGeneration: ConnectionGeneration;
    readonly life: number;
    readonly role: 'main' | 'unit';
    readonly active: boolean;
    /* how many of your players live (lmMbLiving) */
    readonly living: number;
    readonly reason?: string;
};
/* event name -> its data (developers/LMEvents.md "Events") */
interface LmEventMap {
    spawn: LmEventBase & { readonly time: number };
    death: LmEventBase & { readonly time: number; readonly mass: number; readonly msAlive: number; readonly unit: number; readonly scope: string };
    disconnect: LmEventBase & { readonly time: number; readonly server: string; readonly code: number; readonly clean: boolean; readonly playing: boolean };
    chat: LmEventBase & { readonly nick: string; readonly text: string; readonly type: 'chat' | 'command'; readonly own: boolean };
    serverChange: LmEventBase & { readonly host: string };
    massUpdate: LmEventBase & { readonly mass: number; readonly cells: number };
    leaderboard: LmEventBase & { readonly position: number; readonly entries: ReadonlyArray<{ readonly nick: string; readonly pos: number }> };
    /* unit: absent for the main player (ws-client.js), the connection number for a unit (spect.js) */
    split: LmEventBase & { readonly time: number; readonly count: number; readonly before: number; readonly unit?: number };
    kill: LmEventBase & { readonly time: number; readonly nick: string; readonly mass: number };
    /* slot: absent for the main player (app-life-events.js), a unit's slot 2-6 (history-badges.js) */
    personalBest: LmEventBase & { readonly time: number; readonly mass: number; readonly msAlive: number; readonly massRecord: boolean; readonly timeRecord: boolean; readonly slot?: PlayerSlotId };
    gameStats: LmEventBase & { readonly time: number; readonly playersEaten: number; readonly topPosition: number; readonly highestMass: number; readonly finalMass: number; readonly secondsAlive: number };
    merge: LmEventBase & { readonly merged: number; readonly cells: number };
    gameModeChange: LmEventBase & { readonly mode: string; readonly previous: string };
    multiboxSwap: LmEventBase & { readonly unit: number; readonly previous: number; readonly slot: PlayerSlotId; readonly previousSlot: PlayerSlotId };
    playerAdded: LmPlayerEvent;
    playerRemoved: LmPlayerEvent;
    playerSpawned: LmPlayerEvent;
    playerDied: LmPlayerEvent & { readonly mass: number; readonly msAlive: number; readonly scope: string };
    playerDisconnected: LmPlayerEvent;
    replayStart: LmEventBase & { readonly packets: number; readonly start: number };
    replayStop: LmEventBase & { readonly reason: 'left' | 'stopped' };
    /* value: the setting's new value (a string is cut to 500 characters, map-settings.js) */
    settingsChange: LmEventBase & { readonly key: LmSettingKey; readonly value: unknown };
    /* world/map-bounds.js: the game connection is ready (its first map border); session: what the page
     * shows then (developers/LMEvents.md) */
    connectionReady: LmEventBase & { readonly server: string; readonly mode: string; readonly session: string };
    dyingLightChange: LmEventBase & { readonly state: 'off' | 'loading' | 'on' | 'disabling'; readonly enabled: boolean; readonly generation: number };
}
type LmEventName = keyof LmEventMap;
/* the multibox player events (mb-players.js lmMbPlayerEvent) */
type LmPlayerEventName = 'playerAdded' | 'playerRemoved' | 'playerSpawned' | 'playerDied' | 'playerDisconnected';
/* on / off / once: one signature, so `var f = on ? E.on : E.off; f(name, fn)` checks. Declared as
 * methods: lib-guard.js implements them for any name and any LmEventListener (app.d.ts), and a
 * method's listener parameter is compared both ways, so that implementation fits this typed view */
interface LmEventsApi {
    getMass(): number;
    getPosition(): { x: number; y: number };
    isPlaying(): boolean;
    getContext(): LmEventContext;
    getServerType(): string;
    sendChat(text: string): boolean;
    toast(text: string): void;
}
interface LmEvents {
    /* 1: the Legend Mod object (lib-guard.js) */
    readonly _lm: number;
    on<K extends LmEventName>(name: K, fn: (data: LmEventMap[K]) => void): LmEvents;
    off<K extends LmEventName>(name: K, fn: (data: LmEventMap[K]) => void): LmEvents;
    once<K extends LmEventName>(name: K, fn: (data: LmEventMap[K]) => void): LmEvents;
    /* the engine's side (lib-guard.js emit / _has): a documented event and its data without
     * context (emit adds it). A method, so lib-guard.js's emit (any name, any LmEventData) fits */
    emit<K extends LmEventName>(name: K, data: Omit<LmEventMap[K], keyof LmEventBase>): void;
    _has(name: string): boolean;
    readonly api: LmEventsApi;
}
interface Window {
    /* lib-guard.js, defined at boot before any module (non-configurable) */
    LMEvents: LmEvents;
}

/* ------------------------------------------------------------------ _lmHooks */
/* hook name -> its payload: the engine's internal hooks (lib-guard.js window._lmHooks, event-driven
 * EV-2), for the mod's own owners only: not documented in developers/LMEvents.md, not in
 * public-api.json, not for user scripts. The payload is passed as it is (not frozen, no context).
 * Each change that adds an emit adds its hook here. */
interface LmHookMap {
    /* app-menu.js setSettings: a gameplay setting was applied (stored in defaultmapsettings and
     * ogario, its switch shown), before its slider and the save. Sent for every applied value, the
     * same one again too (same: value === previous); value is the one setSettings accepted
     * (lmSettingValue), previous the one before. Listeners: mergetimer.js (mergeTimer, mergeRings,
     * hudMergeSound), app-visibility.js (noSkins). */
    settingApplied: { readonly key: LmSettingKey; readonly value: unknown; readonly previous: unknown; readonly same: boolean };
    /* the account's skins changed (purchase, wallet update, soft purchase 71, skin created 151):
     * world/proto-economy.js and proto-skins.js; modules/shop/skin-equip.js refreshes the skin grid */
    shopSkinsChanged: undefined;
    /* the offers or the balance changed (purchase, wallet update, soft purchase 71): world/proto-economy.js
     * and proto-skins.js; modules/shop/shop-deals-grid.js refreshes the deals tab */
    shopDealsChanged: undefined;
    /* the account's profile data changed (login 11, the raw 102 login, claim gifts 101, activate rewards
     * 118): world/packet-dispatcher.js and proto-account.js; modules/profile/profile-sync.js syncs the
     * profile tab */
    profileDataChanged: undefined;
    /* a connection's free spectate flag changed (lib-guard.js lmSetFreeSpectate, its one writer): the
     * main connection (window.legendmod) or a spect.js unit or spectator; on is the new value. Sent once
     * per change, never for a set to the same value. Listener: LMmobile.js (the free spectate button) */
    freeSpectateChange: { readonly conn: LmFreeSpectateConn; readonly on: boolean };
    /* the team shares of an Expanding Land Teams connection (opcode 0x32 pie): world/el-teams.js
     * _lmElTeamsBoard (packet-dispatcher.js), the teams biggest first; app/app-hud.js lists them in
     * the Leaderboard box */
    elTeamsBoard: readonly LmElTeamsRow[];
    /* the page's side of the protobuf responses (event-driven EV-8, ARCH-A7): world/proto-*.js do not
     * touch the page, they announce it (LmConnection _lmUiNotice / _lmUiDocEvent, proto-economy.js) and
     * core/ui/match-results.js follows, at once. uiNotice: a toast, toastr[kind](message, title,
     * options) (nothing while toastr is absent) */
    uiNotice: LmUiNotice;
    /* uiDocEvent: a DOM event of the page's contract, dispatched on document as before
     * (new CustomEvent(name, { detail })) for its current listeners (modules/leagues, potions, party ...) */
    uiDocEvent: { readonly name: LmUiDocEventName; readonly detail: unknown };
    /* accountChanged: a login (11) set the agar.io UID (uid: '' when the login carries none); the profile
     * tab's UID field (#UserProfileUUID1) shows it */
    accountChanged: { readonly uid: string };
}
/* a uiNotice hook: the toastr kind, its HTML message (escaped by the sender) and toastr's own title and
 * options when the sender gives them */
interface LmUiNotice {
    kind: LmToastType;
    message: string;
    title?: string;
    options?: object;
}
/* the DOM events the protobuf responses dispatch on document (uiDocEvent) */
type LmUiDocEventName = 'noProperResponse' | 'userRewardsActivated' | 'lm-potion-reward' | 'lm-potions-updated' |
    'friendListUpdate' | 'leaguesInfoUpdate' | 'leaguesPassUpdate' | 'partyMembershipUpdate' | 'battleRoyalePhaseUpdate';
/* what lmSetFreeSpectate writes: the main connection (LmConnection) or a spect.js unit (Spect); the
 * flag is readonly to every other reader (a freeSpectateChange listener too) */
type LmFreeSpectateConn = { readonly isFreeSpectate?: boolean | undefined };
/* the flag as its one writer, lmSetFreeSpectate (lib-guard.js), sees it */
interface LmFreeSpectateWrite { isFreeSpectate?: boolean | undefined; }
/* gameMode and isLegendWorld as their one writers see them: lmSetGameMode and lmSetLegendWorld
 * (world-state.js); on LmConnection they are readonly */
interface LmGameModeWrite { gameMode: string; }
interface LmLegendWorldWrite { isLegendWorld?: boolean | undefined; }
type LmHookName = keyof LmHookMap;
/* what lib-guard.js stores and calls: any name, any payload. An intersection, as LMEvents'
 * LmEventListener (app.d.ts): a plain function type would be checked as a strict callback against
 * the typed on / off below, and lib-guard.js's implementation (any name) would not fit them */
type LmHookListener = ((data: unknown) => unknown) & { readonly _lmHook?: never };
interface LmHooks {
    /* 1: the Legend Mod object (lib-guard.js) */
    readonly _lm: number;
    on<K extends LmHookName>(name: K, fn: (data: LmHookMap[K]) => void): LmHooks;
    off<K extends LmHookName>(name: K, fn: (data: LmHookMap[K]) => void): LmHooks;
    emit<K extends LmHookName>(name: K, data: LmHookMap[K]): void;
    /* whether the hook has a listener: an emit site whose payload costs something checks it first */
    has(name: LmHookName): boolean;
}
interface Window {
    /* lib-guard.js, defined at boot before any module (non-configurable, not enumerable) */
    _lmHooks: LmHooks;
}

/* ------------------------------------------------------------------ page globals used by bare name
 * ($, application, userid: config.d.ts; _lmxT: shop.d.ts; lmThemeEffective: theme-presets.js) */
declare function _lmxE(k: string, v?: unknown): string; /* modules/i18n/i18n-bridge.js (escaped _lmxT) */
declare function _lmEscHtml(value: unknown): string; /* modules/utils/html-escape.js */
declare function _lmOnLegendWebsite(): boolean;      /* modules/boot/boot-state.js */
declare function populateLibConfig(): void;          /* modules/shop/deal-utils.js */
declare function PremiumUsers(): void;               /* modules/boot/premium.js */
declare function PremiumUsersLMscore(): void;        /* modules/boot/premium.js */
declare function lmPromoChrome(sel: string): void;   /* modules/ui/promo.js (promoChrome) */
declare function postSNEZ(server: string, username: string, password: string, data: string): void;  /* modules/server/snez-api.js */
declare function getSNEZ(server: string, username: string, password: string, callback?: (xhr: XMLHttpRequest) => void): void; /* modules/server/snez-api.js */
/* Normalized search result (parseSnezPlayerRecord) and search client of getSNEZServers (window.client2), owned by modules/server/snez-relay.ts. */
type LmSnezRecord = { nickname: string, token: string, region: string, mode: string, country: string };
type LmSnezClient = { server: string, ws: WebSocket | null, isOpen: boolean, generation: number, ifcalled: string | undefined, onOpenCallback: (() => void) | null, onCloseCallback: (() => void) | null, onMessageCallback: unknown, onDataReady: ((count: number, results: LmSnezRecord[]) => void) | null, isCurrent(): boolean, connect(): void, disconnect(): void, onMessage(event: MessageEvent): void, isEmpty(obj: unknown): boolean, updatePlayers(rawData: unknown): LmSnezClient, finish(results: LmSnezRecord[]): void, send(data: unknown): void };
declare var bannedUserUIDs: string[];                /* modules/admin/ban-system.js, ui/hud-fixes.js */
declare var AdminRights: number;                     /* modules/boot/boot-state.js (0), admin/admin.js (1) */
/* modules/boot/boot-state.js: localStorage 'languagemod', a language number as text ('1'..) or null; i18n-bridge.js
 * writes the Choose Language value or LMi18n.num(), and page scripts may write a number (compared loosely) */
declare var languagemod: string | number | null;
declare var Premadeletter113: string;                /* a language pack text set on window (languages/lm-i18n.js) */
/* LMexpress/utils/ProLicenceUsersTableJS.js: the premium licences by user id (server JSON) */
declare var ProLicenceUsersTable: { ProLicenceUsers?: Record<string, { reason: string; [key: string]: unknown }> } | undefined;
declare var Switchery: any;                          /* vendor/switchery.min.js: untyped library */

/* ------------------------------------------------------------------ shared module APIs */
/* The LmModules namespaces below are seeded empty by utils/_namespace.js and filled by their owner
 * modules as these load, so each member is optional; the comment names the owner file. */
/* window.LM.ui: the members of the modules/ui/* owners (the rest of LmUi: theme/ui-kit.js in
 * lm-globals.d.ts, theme/modal-chrome.js in shop.d.ts). LmUi has no index: a new member is declared here. */
interface LmUi {
    /* ui/menu.js: the boot event bindings call these (window.hideMenu, showMenu2 ... stay for scripts) */
    showMenu?: () => void;
    hideMenu?: () => void;
    showSearchHud?: () => void;
    hideSearchHud?: () => void;
    showBotNameHud?: () => void;
    hideBotNameHud?: () => void;
    /* ui/effects.js */
    openBleedMod?: () => void;
    openRotatingMod?: () => void;
    setTrolling?: () => void;
    preventCanvasImageCrash?: () => void;
    /* ui/copy-tools.js (tcm2: also window.tcm2) */
    tcm2?: LmUiTextHooks;
    StartEditGameNames?: () => void;
    ContinueEditGameNames?: () => void;
    StopEditGameNames?: () => void;
    /* ui/button-hover.js: BUTTON_SELECTORS, the buttons bluebtns() binds */
    bluebtns?: () => void;
    BUTTON_SELECTORS?: string[];
    /* ui/promo.js */
    promoCentre?: (sel: string) => void;
    promoChrome?: (sel: string) => void;
    ffaPromo?: () => void;
    /* ui/hud-fixes.js: true once the element is there (done) */
    fixProfileNameAlignment?: () => boolean;
    hideUndefinedCommands?: () => boolean;
    /* ui/hud-logs.js */
    appendLog?: (message: unknown) => void;
    appendLog2?: (message: unknown, message2: unknown) => void;
    appendLog3?: (message: unknown, message2: unknown, message3: unknown, message4: unknown) => void;
    appendLog4?: (message: unknown, message2: unknown) => void;
    bumpLog?: () => void;
    newsubmit?: () => void;
    /* ui/leaderboard-skins.js */
    SLOT_COUNT?: number;
    fakeSkinReport?: (nick: string) => void;
    leaderSkinReport?: (prefix: string, slot: number) => void;
    skinBtnsPut?: () => void;
    /* ui/panel-toggles.js: PANELS, panel name -> its localStorage flag ("YES": hidden) and selector */
    togglePanel?: (name: string) => void;
    showPanel?: (name: string) => void;
    hidePanel?: (name: string) => void;
    PANELS?: Record<string, { flag: string; sel: string }>;
    /* ui/popup-queue.js: the agar.io config popups, one at a time by priority (the queue: window._lmConfigPopupQueue) */
    _lmDispatchConfigPopupEvent?: (eventName: string, detail: unknown) => void;
    _lmResolveConfigPopupPriority?: (popupId: unknown, stateId: unknown, explicitPriority: unknown, explicitShowImmediately: unknown) => LmUiPopupPriority;
    _lmSortConfigPopupQueue?: () => void;
    _lmEnsureConfigPopupObserver?: () => void;
    _lmStopConfigPopupObserverIfIdle?: () => void;
    _lmFindConfigPopupByDedupeKey?: (dedupeKey: unknown) => LmUiPopupEntry | null;
    _lmPumpConfigPopupQueue?: () => boolean;
    /* the entry id (the queued one for a known dedupeKey), null without options.open */
    enqueueAgarConfigPopup?: (options?: LmUiPopupOptions) => string | null;
    closeActiveAgarConfigPopup?: (reason?: string) => boolean;
    getAgarConfigPopupQueueStatus?: () => LmUiPopupQueueStatus;
    /* ui/skin-changer.js */
    skinChanger?: LmUiSkinChanger;
    /* ui/visual-config.js: false while the agar.io settings reader (getAgarMinimapSetting) is not there */
    applyAgarVisualConfiguration?: () => boolean;
}
/* ui/copy-tools.js tcm2: the animated canvas text hooks (a patch of CanvasRenderingContext2D.prototype) */
type LmUiProtoMethods = Record<string, (this: CanvasRenderingContext2D, ...args: unknown[]) => unknown>;
interface LmUiTextHooks {
    prototypes: { canvas: LmUiProtoMethods; old: Record<string, LmUiProtoMethods> };
    f: {
        prototype_override: (type: 'canvas', name: string, runat: string, callback: (ctx: CanvasRenderingContext2D, args: IArguments) => void) => void;
        gradient: (a: CanvasRenderingContext2D) => CanvasGradient;
        override: () => void;
        restore: () => void;
    };
}
/* ui/popup-queue.js: a queued popup, its options (see enqueueAgarConfigPopup), its resolved priority and the queue status */
interface LmUiPopupEntry {
    id: string; sequence: number; popupId: unknown; stateId: unknown; priority: number;
    showImmediately: boolean; dedupeKey: string;
}
interface LmUiPopupOptions {
    popupId?: unknown; stateId?: unknown; priority?: unknown; showImmediately?: unknown; dedupeKey?: unknown; metadata?: unknown;
    open?: (done: (reason?: string, payload?: unknown) => boolean, entry: LmUiPopupEntry) => unknown;
    onClose?: (reason: string, payload: unknown, entry: LmUiPopupEntry) => unknown;
}
/* raw: the GameConfiguration priority row (getAgarPopupPriority), null without one */
interface LmUiPopupPriority {
    priority: number; showImmediately: boolean; configured: boolean; popupId: unknown; stateId: unknown; raw: unknown;
}
interface LmUiPopupQueueStatus {
    active: { id: string; popupId: unknown; stateId: unknown; priority: number } | null;
    queueLength: number;
    queue: Array<Pick<LmUiPopupEntry, 'id' | 'popupId' | 'stateId' | 'priority' | 'showImmediately' | 'dedupeKey'>>;
}
/* ui/skin-changer.js (each also on window under its own name) */
interface LmUiSkinChanger {
    BeforeReportFakesSkin: () => void;
    ReportFakesSkin: () => void;
    OthersSkinChanger: () => void;
    exitSkinChanger: () => void;
    OpenSkinChanger: () => void;
    prevnamereturner: () => unknown;   /* the #nick value it keeps as window.previousnickname */
    ogarioplayfalse: () => boolean;
}
/* window.LM.auth (modules/auth/auth.js) */
interface LmAuth {
    /* application.user, else legendmod.user, else {} (untyped engine objects) */
    getAppUser?: () => LmAppUser;
    getNormalizedUID?: () => string;
    isLoggedIn?: () => boolean;
    hasValidUID?: () => boolean;
    isFacebookAccount?: () => boolean;
    hasServerConnection?: () => boolean;
    /* false (and a toast) unless logged in with a valid UID */
    requireExtendedMenuAccess?: () => boolean;
}
/* LM.auth once auth.js has loaded: `/** @type {LmAuthApi} *\/ (LM.auth)` in the modules loaded after it */
type LmAuthApi = Required<LmAuth>;
/* window.LM.server */
interface LmServer {
    /* server/agar-versions.js: the agar.io version destinations; verId: 'v<major>/<minor>/' as a sortable number, -1 if not one */
    AgarVersionDestinations?: () => void;
    verId?: (v: unknown) => number;
    /* the server's and the repository's version lists merged (verId order, no duplicates, no non-versions);
     * requestVersionLists fetches both (the Skin Rotator page uses these two as well) */
    mergeVersions?: (lists: readonly (readonly unknown[])[]) => string[];
    requestVersionLists?: (repoUrl: string, onServer: (record: Record<string, unknown> | null, status: number) => void,
        onRepo: (list: unknown[] | null) => void) => void;
    /* server/auto-join.js: the launch link joins (sip=, player=, room=, replay=, autoplayer=), room share
     * links and the server region / mode lookup */
    roomShareFor?: () => string;
    roomCopyLink?: () => boolean;
    joinSIPonstart?: () => void;
    joinPLAYERonstart?: () => void;
    joinROOMonstart?: () => void;
    joinreplayURLonstart?: () => void;
    autoplayplaying?: () => void;
    joinSERVERfindinfo?: () => void;
    ModeRegionregion?: () => string | null | undefined;
    /* cancels the pending launch joins (boot/init.js on a failed start) */
    cancelLaunchWork?: () => void;
    /* server/server-search.js: the server box, search and connect */
    enableshortcuts?: () => void;
    selectHasValue?: (sel: string, value: unknown) => boolean;
    /* calls back once with the next server token; returns the cancel */
    whenServerTokenReady?: (callback: (token: string) => void, options?: { previousToken?: unknown, allowCurrentToken?: boolean }) => () => void;
    cancelAddressWaits?: () => void;
    adres?: (info: unknown, thismode?: string | null, thisregion?: string | null) => void;
    serverBox?: () => void;
    urlIpWhenOpened?: () => void;
    play?: () => void;
    changeServer?: (fromSearchTimer?: boolean) => void;
    searchHandler?: (str: string) => void;
    connectTo?: (message2: string, origin?: 'lm-launch') => void;
    /* server/snez-api.js: the SNEZ relay HTTP API */
    postSNEZ?: (server: string, username: string, password: string, data: string) => void;
    getSNEZ?: (server: string, username: string, password: string, callback?: (xhr: XMLHttpRequest) => void) => void;
    /* server/snez-relay.js: the presence relay and the player search client */
    presenceSkinURL?: () => string;
    startRelay?: () => void;
    searchRelay?: (ifcalled?: string, term?: string) => LmSnezClient;
    parseServer?: (serverValue: string | null | undefined) => { token: string, region: string, mode: string } | null;
    /* player: a search result row (server JSON) */
    parsePlayerRecord?: (player: unknown) => LmSnezRecord | null;
    appendSafeLog?: (record: LmSnezRecord | null) => void;
}
/* window.LM.admin */
interface LmAdmin {
    /* admin/admin.js: the administration panel */
    adminStuff?: () => void;
    adminClose?: () => void;
    banList?: () => void;
    disconnect2min?: () => void;
    disconnectnow?: () => void;
    showStats?: () => void;
    sendAdminCommand?: () => void;
    /* admin/ban-system.js: the banned UID list (bannedUserUIDs) */
    UIDcontroller?: () => void;
    checkBannedUID?: () => void;
    loadBannedUIDs?: (onLoaded?: () => void) => void;
    banAdminKey?: (forcePrompt?: boolean) => string;
    postBanList?: () => void;
    resyncBanList?: () => void;
    addBannedUID?: (UID: string) => void;
    removeBannedUID?: (UID: string | null) => void;
    showBannedUIDsModal?: () => void;
    populateBanList?: () => void;
}
/* window.LM.social (social/friends.js): the friends list */
interface LmSocial {
    showFriendsModal?: () => void;
    refreshFriendsList?: () => void;
    /* data: the friends reply (server JSON) */
    renderFriendsList?: (data: unknown) => void;
    spectateFriend?: (realmId: string) => void;
}
/* the account stats of profile/profile-stats.js showUserStatsModal (server JSON) */
interface LmProfileUserStats {
    gamesPlayed?: number | string;
    allTimeScore?: unknown;
    level?: number | string;
    highestMass?: number | string;
    mostCellsEaten?: number | string;
    cellsEaten?: number | string;
    longestTimeAlive?: unknown;
    massConsumed?: unknown;
}
/* window.LM.profile */
interface LmProfile {
    /* profile/boost-dropdown.js */
    initBoostDropdown?: (force?: boolean) => void;
    /* profile/profile-stats.js */
    showUserStatsModal?: (stats: LmProfileUserStats | null | undefined) => void;
    /* profile/profile-sync.js: the profile tab and menu buttons */
    initMenuButtons?: () => boolean | undefined;
    syncProfileTabUI?: (skipEconomy?: boolean) => void;
    /* profile/promo-banner.js */
    parseRewardToken?: (href: string) => string;
    renderPromoRewardBanner?: () => void;
    claimPromoBannerReward?: () => void;
}
/* window.LM.userscripts (userscripts/userscripts.js): the userscript slots (n: the slot number) */
interface LmUserscripts {
    setup?: () => void;
    close?: () => void;
    selectSlot?: () => void;
    eraseSlot?: () => void;
    isSlotEnabled?: (n: number) => boolean;
    setSlotEnabled?: (n: number, on: boolean) => void;
    /* runs run when the check of slot n allows it (e: the click, a jQuery event, or the wait marker) */
    gateRun?: (n: number, e: { isTrigger?: boolean, _lmWaited?: boolean } | undefined, run: () => void) => void;
    fixTooltips?: () => void;
}
/* window.LM.voice (voice/voice-chat.js) */
interface LmVoice {
    init?: () => void;
}
/* window.LM.chat (n: a media slot, 1-6) */
interface LmChatModule {
    /* chat/chat-commands.js */
    sendCommand?: (commandMsg: string, otherMsg?: string) => void;
    msgcommand?: (n: number) => void;
    /* chat/chat-embeds.js: the chat message commands and their embeds */
    youtubeId?: (url: string) => string | null;
    hostIs?: (value: string, re: RegExp) => boolean;
    safeChatUrl?: (value: unknown) => boolean;
    handleCommand?: (MSGCOMMANDS: string, MSGNICK: string, MSGEL: { length: number, remove(): unknown } | null | undefined, trusted?: boolean) => void;
    isLegendExpress?: () => 'True' | 'False';
    parseServerCommand?: () => string;                  /* the [srv] command's text (window.MSGCOMMANDS3) */
    universalChatFix?: () => void;
    initEmbedObserver?: () => void;
    /* chat/chat-emphasis.js */
    setDiscordWebhook?: (slot: number) => void;
    emphasisChat?: () => void;
    /* chat/chat-media.js: the default picture and video of each slot ('pic<n>urlimg', 'yt<n>...') */
    DEFAULT_MEDIA?: Record<string, string>;
    sendIcon?: (n: number | string) => void;
    sendYt?: (n: number | string) => void;
    setPicData?: (n: number | string) => void;
    setPicUrl?: (n: number | string) => string;         /* the slot's stored picture URL */
    setYtData?: (n: number | string) => void;
    setYtUrl?: (n: number | string) => string;          /* the slot's stored video URL */
    /* chat/chat-panel-toggles.js */
    changePhotoFun?: () => void;
}
/* window.LM.i18n */
interface LmI18nModule {
    /* i18n/i18n-bridge.js: t / e (and the ur / ue the modules take): a pack text, e escaped for HTML */
    ur?: (k: string, v?: LmShopI18nVars) => string;
    ue?: (k: string, v?: LmShopI18nVars) => string;
    t?: (key: string, args?: LmShopI18nVars) => string;
    e?: (key: string, args?: LmShopI18nVars) => string;
    escLang?: (v: unknown) => string;                   /* & < > escaped (LM.utils.escapeBasic) */
    addScript?: (src: string, onload: () => void, onfail: () => void) => void;
    changeLang?: (fromUser?: unknown) => void;
    langSetup?: () => void;
    languageOptions?: () => string;                     /* the <option> list of the language selects */
    /* i18n/chat-translation.js */
    findUserLang?: () => void;
    startTranslating?: (_lmTry?: number) => void;
    translateMessage?: (targetNode: Element, bb: string, msgNode?: Element) => void;
}
/* LM.settings.importTx (settings/settings-io.js) takes the main import's transaction: the backup of
 * the part it wrote, the keys it touched, the language it switches to (null: unchanged) and the user
 * script slots it stops; null when there is none or after a rollback */
interface LmSettingsImportTx {
    backup: Record<string, string | null>;
    touched: string[];
    lang: string | null;
    off: number[];
}
/* window.LM.settings */
interface LmSettingsModule {
    /* settings/cloud-settings.js: the cloud settings backup */
    IdfromLegendmod?: () => void;
    cloudCode?: () => string;
    cloudPass?: (code: string) => string;
    cloudLogin?: () => { user: string, auth: string } | null;
    cloudRequest?: (method: string, headers: Record<string, string>, body: string | null, cb: (x: XMLHttpRequest | null) => void) => void;
    cloudNeedLogin?: (expired: boolean) => void;
    cloudUpload?: () => void;
    cloudSettingsFilter?: (text: string) => string;
    cloudDownload?: () => void;
    /* settings/settings-io.js: the Legend settings export and import */
    KEYS?: { SIMPLE_KEYS: string[], MAPPED_KEYS: { ls: string, json: string }[], SLOT_TYPES: string[], SLOT_SUFFIXES: string[] };
    getSafe?: (key: string) => string;
    parseLegendJSON?: (obj: Record<string, unknown>) => Record<string, unknown>;
    saveLegendJSON?: () => boolean | undefined;
    importSet?: (key: string, value: unknown) => void;
    importLanguage?: (n: string) => void;
    importTx?: (rollback?: boolean) => LmSettingsImportTx | null;
    importSwitchOff?: (slots: number[]) => void;
    importUserscripts?: (ls: Record<string, unknown>) => void;
    IMPORT_LIVE_KEYS?: Record<string, number>;          /* the keys an import leaves as they are (value 1) */
    /* settings/settings-ui.js (switch: the Switchery of the Legend part) */
    initUI?: () => void;
    firstAPI?: (LegendJSON: unknown, switcheryLegendSwitch: { isChecked(): boolean } | undefined) => object | undefined;
    importSettings?: (switcheryLegendSwitch2: { isChecked(): boolean } | undefined) => void;
}
/* modules/ui/effects.js preventcanvasimagecrash(): the original drawImage, kept on the prototype
 * before the zero-size guard replaces it (absent until the guard is installed) */
interface CanvasRenderingContext2D {
    _drawImage?: CanvasRenderingContext2D['drawImage'];
}

/* ------------------------------------------------------------------ HUD layouts (He*) */
/* modules/hudeditor.js (window.LMHudEditor) and the editor it loads, modules/hudeditor-ui.js
 * (window.LMHudEditorUI). Both stay `any` on Window (they are absent until loaded); each file
 * types its own variable with these. */
/* a HUD box the editor knows (hudeditor.js COMPONENTS); extra: parts drawn outside its box */
type HeComp = { id: string; sel: string; extra?: string; shownOnTap?: boolean };
/* one box of a layout (hudeditor.js cleanEntry): placed against an edge (h / v: l r c, t b c),
 * x / y px from it (or of its centre from the screen centre), scale s ... */
type HePlaced = { h: 'l' | 'r' | 'c'; x: number; v: 't' | 'b' | 'c'; y: number; s: number; lock?: boolean; hide?: boolean };
/* ... or only locked / hidden in its normal place */
type HeMark = { h?: undefined; x?: undefined; v?: undefined; y?: undefined; s?: undefined; lock?: boolean; hide?: boolean };
type HeEntry = HePlaced | HeMark;
/* a layout's boxes by HeComp id */
type HeComps = Record<string, HeEntry>;
type HeLayout = { name: string; c: HeComps };
type HePrefs = { snap: boolean; grid: number };
/* localStorage lmHudLayouts (hudeditor.js cleanStore) */
type HeStore = { v: number; active: string; list: HeLayout[]; prefs: HePrefs };
/* the screen size (CSS px) */
type HeView = { w: number; h: number };
type HeRect = { left: number; top: number; width: number; height: number };
/* unscaled size of a box and of the parts outside it (el / er / et / eb px, hudeditor.js measureBox) */
type HeBox = { w: number; h: number; el?: number; er?: number; et?: number; eb?: number };
/* the pure parts (window.LMHudEditor.core, developers/tests/hudeditor.js) */
type HeCore = {
    COMPONENTS: HeComp[]; KEY: string; MAX_LAYOUTS: number; NAME_MAX: number; S_MIN: number; S_MAX: number; GRIDS: number[];
    cleanName(s: unknown): string;
    /* e, c, raw: untrusted (storage, scripts), checked field by field */
    cleanEntry(e: unknown): HeEntry | null;
    cleanComps(c: unknown): HeComps;
    cleanStore(raw: unknown): HeStore;
    findIndex(list: ReadonlyArray<{ name: string }>, name: unknown): number;
    visualPos(e: HePlaced, w: number, h: number, view: HeView): { left: number; top: number };
    entryFromRect(r: HeRect, view: HeView, s: unknown): HePlaced;
    clampEntry(e: HeEntry | null | undefined, box: HeBox, view: HeView): HeEntry | null | undefined;
    rectIn(r: HeRect, view: HeView, tol?: number): boolean;
    snapRect(r: HeRect, others: HeRect[] | null | undefined, view: HeView, opts?: { th?: number; grid?: number; snap?: boolean }): { left: number; top: number; gx: number | null; gy: number | null };
    cssFor(sel: string, e: HeEntry | null | undefined, editing?: boolean): string;
    frameLayers(rects: Array<{ width: number; height: number } | null>): number[];
    labelSpots(items: Array<{ f: HeRect; w: number; h: number } | null>, obstacles: HeRect[] | null | undefined, view: HeView): Array<{ left: number; top: number } | null>;
    /* a deep copy of JSON data (the one copy helper of the HUD editor; hudeditor-ui.js uses it too) */
    clone<T>(o: T): T;
};
/* window.LMHudEditorUI (hudeditor-ui.js) */
type HeUi = {
    open(): void;
    close(kept: boolean): boolean | void;
    isOpen(): boolean;
    _draft(): HeComps;
    _select(id: string): void;
    _measure(id: string): HeMeasure | null;
};
/* a box on screen (hudeditor-ui.js measure): its rect, with the parts outside it, its scale; ghost:
 * shown invisibly to be measured */
type HeMeasure = { main: HeRect; union: HeRect; scale: number; ghost: boolean };
/* window.LMHudEditor (hudeditor.js) */
type HeApi = {
    core: HeCore;
    components: HeComp[];
    compLabel(c: HeComp): string;
    list(): string[];
    active(): string;
    get(name: unknown): HeLayout | null;
    prefs(): HePrefs;
    /* p: from the editor or a script; each field is checked before use */
    setPrefs(p: unknown): boolean;
    applyLayout(name: string | null | undefined, quiet?: boolean): boolean;
    saveLayout(name: unknown, c: unknown): string;
    deleteLayout(name: unknown): boolean;
    owns(id: string): boolean;
    boost(id: string, f: number): void;
    refresh(): void;
    refreshNow(): void;
    setPreview(p: { c?: unknown; editing?: boolean } | null): void;
    isEditing(): boolean;
    open(): void;
    close(): void;
    adoptPending(): boolean;
    /* e: an entry to validate (cleanEntry), null: the box's normal place */
    place(id: string, e: unknown): boolean;
    entry(id: string): HeEntry | null;
    _internal: {
        load(): HeStore;
        save(): boolean;
        comps(): HeComps | null;
        eff(): Record<string, HeEntry | null | undefined>;
        measureBox(el: HTMLElement, c: HeComp): HeBox | null;
        view(): HeView;
        tx(k: string, vars?: unknown): string;
        reset(): void;
    };
};

/* ------------------------------------------------------------------ player profile (map-settings.js ogarcopythelb) */
/* ogarcopythelb with the fields modules/ui/leaderboard-skins.js keeps on it (the nick, skin, colour
 * and play state before a change, null once restored; read back by server/snez-relay.js) */
type LmProfileBefore = LmPlayerProfile & { skinURLBefore?: string | null; nickBefore?: string | null; playerColorBefore?: string | null; playBefore?: boolean | null };
