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
     * 118, the identity refresh, a boost purchase): world/packet-dispatcher.js, proto-account.js,
     * agar-config/agar-identity.js refreshIdentityUI and agar-actions.js; modules/profile/profile-sync.js
     * syncs the profile tab */
    profileDataChanged: undefined;
    /* the login state or the wallet the shop shows changed (the identity refresh, a skin upload's end, a
     * coin or DNA wallet update): agar-config/agar-identity.js refreshIdentityUI, agar-actions.js
     * _lmFinishSkinUploadUi, world/economy-handlers.js updateWalletInfo; modules/shop/shop-auth-state.js
     * runs updateShopLoginState */
    shopAccountChanged: undefined;
    /* the server's equipped skin changed (account/user-settings.js, setting 1); modules/shop/skin-equip.js
     * runs updateEquippedSkinUI */
    equippedSkinChanged: undefined;
    /* the local special effect in use changed (app/app-ppv7.js setLocalSpecialEffect, its one writer); an open
     * special-effects Shop (shop/shopscript.js) redraws its marks */
    localSpfxChange: undefined;
    /* the menu theme changed (modules/theme/theme-sync.js themeChanged, after a colour drag settles): the windows
     * whose stylesheet is built from the theme values restyle (modules/shop/shop-modal.js) */
    themeChange: undefined;
    /* Streamer Mode shown or taken off (modules/ui/mini-scripts.js applyStreamer, its one owner): the displays that
     * mask private values in their own text (ui/server-browser.js: a party code, a server address) draw again */
    streamerChange: { readonly on: boolean };
    /* the user asked for the shop (app/app-ui-bindings.js .vanilla-skin-preview: tab 'skins';
     * app/app-skin-upload.js .quick-custom-skin: tab 'upload'); modules/shop/shop-loader.js opens it
     * (window.SpecialDeals or window.BeforeSpecialDeals). The sender toasts when nothing listens */
    shopOpen: { readonly tab: 'skins' | 'upload' };
    /* a connection's free spectate flag changed (lib-guard.js lmSetFreeSpectate, its one writer): the
     * main connection (window.legendmod) or a spect.js unit or spectator; on is the new value. Sent once
     * per change, never for a set to the same value. Listener: LMmobile.js (the free spectate button) */
    freeSpectateChange: { readonly conn: LmFreeSpectateConn; readonly on: boolean };
    /* Pause (R) turned on or off (app-spectator-controls.js application.setPause, the one writer of
     * application.pause / ogario.pause); on is the new value. Sent once per change, never for a set to
     * the same value. Listener: LMmobile.js (syncAiPause: the AI and Pause buttons) */
    pauseChange: { readonly on: boolean };
    /* autoplay (J) turned on or off (lib-guard.js lmSetAutoPlay, the one writer of window.autoPlay); on is
     * the new value. Sent once per change. Listener: LMmobile.js (syncAiPause) */
    autoPlayChange: { readonly on: boolean };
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
    /* accountChanged: a login set the account UID: the protobuf login 11 (proto-account, uid: '' when the
     * login carries none) or the raw 102 login (packet-dispatcher: the agar.io UID, or the Expanding Land
     * UID fallback); the profile tab's UID field (#UserProfileUUID1) shows it */
    accountChanged: { readonly uid: string };
    /* presenceFeatures: Full Map (spect-controller.js) or Bots (agar-actions.js) availability changed */
    presenceFeatures: { readonly fullMap?: boolean; readonly bots?: boolean };
    /* connectTarget: LM.connect (world/ws-client.js) opens conn to url, a server of serverType (after its
     * account-domain step, before its resets); app/app-play-controls.js shows it on the page: the Private
     * region, the social login buttons (agar.io and Expanding Land only) and the Spectate / World
     * Spectate buttons (ARCH-A8) */
    connectTarget: { readonly conn: LmConnection; readonly url: string; readonly serverType: LmServerType };
    /* the menu (#overlays) was shown or hidden: app/app-menu-visibility.js, once per real change (a style
     * or class mutation of #overlays / #helloContainer that changes nothing visible sends none), also for
     * the direct jQuery show/hide of own-cell-lifecycle, modules/ui/menu and app-respawn. Listeners:
     * LMmobile.js (_syncMenuState), profile-sync.js and economy-panel.js (their 5 s timers run only while
     * the menu is shown), server-browser.js (its 1 s tick paints the row only while the menu is shown)
     * and i18n-bridge.js (the first-visit language chooser) (EVT-5); on 19 February 2027 only, the
     * anniversary banner (utils/ModAnniversary/ModAnniversaryBanner.js, #138) */
    menuVisibility: { readonly visible: boolean };
    /* app-menu-panels.js switchMenuTabs, the one main menu tab transition (#253 ROOT-A12-05): the panel shown now
     * ('#hotkeys', '#og-settings' ...). Listener: hotkeys-setup.js (enters or leaves the Hotkeys tab's keys) */
    menuTab: { readonly panel: string };
    /* the lifecycle steps the merge timer and the cell timer follow (event-driven EV-3); each is sent
     * where the core called MergeTimerController.reset / celltimerstop before, at the same position.
     * Listeners: mergetimer.js (MergeTimerController.reset: window.legendmod's merge timing, whatever
     * the payload) and, for lifeEnded and connectionClosed, anti.js (celltimerstop).
     * ownCellsCleared: world/packet-dispatcher.js, the server cleared the own cells (ClearOwned) */
    ownCellsCleared: { readonly conn: LmConnection };
    /* worldFlush: world/world-session.js flushCellsData, the world collections were reset;
     * connectionLevel: a connection-level flush (it drops the multibox and spectator cells too) */
    worldFlush: { readonly conn: LmConnection; readonly connectionLevel: boolean };
    /* connectionClosed: world/ws-lifecycle.js onClose, after its flushCellsData and the closed socket's
     * cleanup (timers, keepalives, border, server state: a connect() inside a listener keeps its own,
     * #146 LM-B01), before the menu and the reconnect logic */
    connectionClosed: { readonly conn: LmConnection };
    /* lifeEnded: app/app-life-events.js, the main player's death; conn is window.legendmod */
    lifeEnded: { readonly conn: LmConnection };
    /* replayWorldReset: replay/replay-runtime.js lmReplayResetWorld, the empty world before a replay
     * starts or a seek rebuilds it (delivered during the quiet rebuild too) */
    replayWorldReset: Record<string, never>;
    /* the steps that drive the main client's merge timing (EV-3, EVT-LIFEHOOKS D); each is sent where the
     * core called MergeTimerController before, at the same position. Listener: mergetimer.js (the matching
     * MergeTimerController method). Spect units still call it directly (spect.js, spect/unit-*.js).
     * worldCommitted: an accepted world update, applied whole (world/agar-world-updates.js, both world
     * updates of world/private-world-updates.js, protocols/senpa.js), right after the role timing's
     * net.commit; cells: the connection's own cells, pop: an own cell ate a virus (a pop, not a split).
     * Sent on every world update: the sender checks has() first, so nothing is built while nobody listens */
    worldCommitted: { readonly conn: LmConnection; readonly cells: readonly LmCell[]; readonly pop: boolean };
    /* ownCellForgotten: world/cell-entity.js reset, an own cell object reused for a new cell (has() first) */
    ownCellForgotten: { readonly cell: LmCell };
    /* splitSent: world/ws-actions.js _lmSplitSent, a split request of the main connection went out */
    splitSent: { readonly conn: LmConnection };
    /* ejectSent: world/ws-actions.js sendAction, an eject (21) of the main connection went out; the
     * sender checks has() first. Listener: challenges/core/live-game.js (#143, an input intent) */
    ejectSent: { readonly conn: LmConnection };
    /* unitSplitSent / unitEjectSent: spect/unit-socket.js sendAction, a split (17, 26-28) or eject (21)
     * of a playing multibox unit went out (checked with has() first, so zero cost unless listened) */
    unitSplitSent: { readonly unit: Spect };
    unitEjectSent: { readonly unit: Spect };
    /* the connection steps Quick Respawn follows (event-driven EV-4): the core sends them where it
     * called application._lmQuick* before, at the same position; the listener is app/app-respawn.js
     * (it reads window.application when each one comes). Payloads are passed as they are and the
     * emit is synchronous: captchaPending and quickConnectScope carry an answer the listener writes
     * and the sender reads right after emit (a change that froze payloads would break them).
     * connectStarted: world/ws-client.js connect, the new connection sequence seq to url */
    connectStarted: { readonly conn: LmConnection; readonly seq: number; readonly url: string };
    /* disconnectRequested: boot/core-init.js core.disconnect, before the main connection leaves (#266 FX-BOOT-02:
     * the address bar and the videos follow it, boot/event-bindings.js) */
    disconnectRequested: { readonly conn: LmConnection };
    /* socketOpened: world/ws-client.js _lmConnAdopt, the socket of connection seq was CREATED and
     * adopted (sent before it opens, not from onopen) */
    socketOpened: { readonly conn: LmConnection; readonly seq: number; readonly socket: WebSocket | null };
    /* connectionKeyed: the connection can spawn now: ws-client.js onOpen's end, the Garix handshake and
     * the 241 client key (packet-dispatcher.js), Senpa's init and handshake (protocols/senpa.js),
     * Sigmally's opcode map (protocols/sigmally.js) */
    connectionKeyed: { readonly conn: LmConnection };
    /* connectionCloseEnd: world/ws-lifecycle.js onClose's end, after _lmConnCloseEnd (the final
     * _lmConnState is set); separate from connectionClosed, which comes before the reconnect logic */
    connectionCloseEnd: { readonly conn: LmConnection };
    /* spawnAcked: the server confirmed the main player's spawn (packet-dispatcher.js, senpa.js,
     * sigmally.js), before application.onPlayerSpawn */
    spawnAcked: { readonly conn: LmConnection };
    /* playCancelled: a pending Play of the main connection ends: sendSpectate (world/ws-actions.js,
     * why 'spectate') or the connection state practice, replay or idle by disconnect
     * (world/ws-lifecycle.js _lmConnTo, why: the step's reason) */
    playCancelled: { readonly conn: LmConnection; readonly why: string };
    /* captchaPending: the server asked the main connection for a captcha (packet-dispatcher.js opcodes
     * 85 and 87); the listener sets done to the answer of a Quick Respawn the captcha now holds
     * (null: none), the sender reads it right after emit */
    captchaPending: { readonly conn: LmConnection; done: ((ok: boolean) => void) | null };
    /* quickConnectScope: the account-domain switch of world/ws-client.js keeps Quick Respawn's
     * connecting flag across its delayed connect: 'capture' (the listener sets quick to whether a
     * Quick Respawn is connecting now), then around the delayed connect 'begin' and 'end' (the
     * listener turns the flag on and off), sent only when the capture said quick */
    quickConnectScope: { readonly conn: LmConnection; readonly phase: 'capture' | 'begin' | 'end'; quick: boolean };
    /* lifeInputEnd: app/app-life-events.js _lmLifeInputEnd, the life of the player you control ended
     * (Pause, permanent feed and the aim lock end with it); lost: it ended without a death (socket
     * closed, removed, Multibox off, server change). Listener: LMmobile.js feedLost (a held phone Feed
     * ends on lost), subscribed only while the Feed is held (event-driven EV-12) */
    lifeInputEnd: { readonly lost: boolean };
    /* app-ppv7.js _retranslateAllOnFlip: Rotate Map changed one or both axes of the main connection's local
     * frame (once per changed orientation, after the sent points and the units' held boxes (5b) were reflected,
     * before legendmod.vnr is committed; synchronous); x / y: the axis was reflected. Listener: modules/director.js */
    mapFlip: { readonly conn: LmConnection; readonly x: boolean; readonly y: boolean };
    /* app-chat-upload.js muteChatUser / unmuteChatUser: muted or unmuted a user in chat so active voice peers sync audio output immediately */
    chatMuteChanged: { readonly id: string | number; readonly nick: string; readonly muted: boolean };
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
    'friendListUpdate' | 'leaguesInfoUpdate' | 'leaguesPassUpdate' | 'partyMembershipUpdate' | 'battleRoyalePhaseUpdate' |
    'gameEnterResponse' | 'partyCellUpdates' | 'partyLeaderboardUpdates';
/* what lmSetFreeSpectate writes: the main connection (LmConnection) or a spect.js unit (Spect); the
 * flag is readonly to every other reader (a freeSpectateChange listener too) */
type LmFreeSpectateConn = { readonly isFreeSpectate?: boolean | undefined };
/* the flag as its one writer, lmSetFreeSpectate (lib-guard.js), sees it */
interface LmFreeSpectateWrite { isFreeSpectate?: boolean | undefined; }
/* gameMode and isLegendWorld as their one writers see them: lmSetGameMode and lmSetLegendWorld
 * (world-state.js); on LmConnection they are readonly */
interface LmGameModeWrite { gameMode: string; }
interface LmLegendWorldWrite { isLegendWorld?: boolean | undefined; }
/* the replay flags as their one writers see them: lmSetRecLive (world/ws-replay.js), lmSetReplayPaused
 * and lmSetReplayQuiet (replay/replay-runtime.js); on Window they are readonly */
interface LmReplayFlagsWrite { _lmRecLive?: boolean | undefined; _lmReplayPaused?: boolean; _lmReplayQuiet?: 0 | 1 | 2; }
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
declare function getSNEZ(server: string, username: string, password: string, callback?: (xhr: XMLHttpRequest) => void, timeoutMs?: number): void; /* modules/server/snez-api.js */
/* Normalized search result (parseSnezPlayerRecord) and search client of getSNEZServers (window.client2), owned by modules/server/snez-relay.ts. */
type LmSnezRecord = { nickname: string, token: string, region: string, mode: string, country: string };
type LmSnezClient = { server: string, ws: WebSocket | null, isOpen: boolean, generation: number, onOpenCallback: (() => void) | null, onCloseCallback: (() => void) | null, onDataReady: ((count: number, results: LmSnezRecord[]) => void) | null, isCurrent(): boolean, connect(): void, disconnect(): void, onMessage(event: MessageEvent): void, updatePlayers(rawData: unknown): LmSnezClient, finish(results: LmSnezRecord[]): void, send(data: unknown): void };
declare var bannedUserUIDs: string[];                /* modules/admin/ban-system.js */
declare var AdminRights: number;                     /* modules/boot/boot-state.js (0), admin/admin.js (1: the server accepted the admin key), admin/ban-system.js (0: the server rejected it) */
/* admin/ban-system.js verifyBanAdminKey: none = no key given or stored (no request), ok = accepted, rejected = 401/403, unavailable = no clear answer */
type LmBanKeyState = 'none' | 'ok' | 'rejected' | 'unavailable';
/* modules/boot/boot-state.js: localStorage 'languagemod', a language number as text ('1'..) or null; i18n-bridge.js
 * writes the Choose Language value or LMi18n.num(), and page scripts may write a number (compared loosely) */
declare var languagemod: string | number | null;
/* LMexpress/utils/ProLicenceUsersTableJS.js: the premium licences by user id (server JSON) */
declare var ProLicenceUsersTable: { ProLicenceUsers?: Record<string, { reason: string; [key: string]: unknown }> } | undefined;
/* vendor/switchery.min.js: switch toggle constructor and stand-in contract (lib-guard.ts) */
interface LmSwitcheryInstance {
    element: Element;
    isChecked?(): boolean;
}
interface LmSwitcheryConstructor {
    new(el: Element, opts: unknown): LmSwitcheryInstance;
    prototype: {
        bindClick?: ((this: LmSwitcheryInstance, ...args: unknown[]) => unknown) & {
            _lmLabelFix?: boolean;
            apply(receiver: LmSwitcheryInstance, args: IArguments): unknown;
        };
        setPosition?: () => void;
        handleOnchange?: () => void;
        disable?: () => void;
        enable?: () => void;
    };
    _lmStandIn?: boolean;
}
declare var Switchery: LmSwitcheryConstructor;                          /* vendor/switchery.min.js */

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
    /* ui/copy-tools.js (tcm2: also window.tcm2); the Copy Names entry points are retired no-ops (#195) */
    tcm2?: LmUiTextHooks;
    StartEditGameNames?: () => void;
    ContinueEditGameNames?: () => void;
    StopEditGameNames?: () => void;
    /* ui/mini-scripts.js (#195): the Mini Scripts row's actions and the one Streamer Mode (setting streamMode) */
    miniDiag?: LmMiniDiagRecorder;
    miniHistory?: LmMiniHistory;
    streamer?: LmMiniStreamer;
    miniScripts?: LmMiniScriptsUi;
    /* ui/button-hover.js: BUTTON_SELECTORS, the buttons bluebtns() binds */
    bluebtns?: () => void;
    BUTTON_SELECTORS?: string[];
    /* ui/promo.js */
    promoCentre?: (sel: string) => void;
    promoRecentre?: () => void;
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
    recordFakeLeaderboard?: (entries: ArrayLike<{ nick?: unknown; id?: unknown; wireId?: unknown; hasWireId?: unknown }> | null | undefined, wsUrl?: string) => LmUiFakeChange[];
    getFakeHistory?: (serverKey?: string) => LmUiFakeEntry[];
    clearFakeHistory?: () => void;
    openFakeDetectorModal?: () => void;
    _fakeHelpers?: {
        normalizeServerKey: (wsUrl: unknown) => string;
        recordEntries: (entries: ArrayLike<{ nick?: unknown; id?: unknown; wireId?: unknown; hasWireId?: unknown }>, serverKey: string, now?: number) => LmUiFakeChange[];
        serverLabel: (serverKey: string) => string;
        switchCount: (n: number) => string;
        report: (nick: unknown) => boolean;
        boardNicks: () => string[];
    };
    /* ui/leaderboard-skins.js */
    SLOT_COUNT?: number;
    fakeSkinReport?: (nick: string) => LmFakeReportResult;
    leaderSkinReport?: (prefix: string, slot: number) => LmFakeReportResult;
    skinBtnsPut?: () => void;
    /* ui/panel-toggles.js: PANELS, panel name -> its localStorage flag ("YES": hidden) and selector */
    togglePanel?: (name: string) => void;
    showPanel?: (name: string) => void;
    hidePanel?: (name: string) => void;
    PANELS?: Record<string, { flag: string; sel: string }>;
    /* closes the open row (one at a time; an outside click, Escape or a mode change does it too, #199) */
    closePanels?: () => void;
    /* #257: the dismissal bound while a row or the Team Target actions (application._lmTargetMenuOpen) are open, let go after */
    dismissSync?: () => void;
    /* places the minimap toolbar and its open row on the screen (touch size by the minimap's scale, a wrap where the line has no room, #199) */
    fitToolbar?: () => void;
    fitToolbarSoon?: () => void;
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
/* ui/mini-scripts.js (#195) Connection Diagnostics: the recorder (pure, its clock, timer and readings
 * injected: LmMiniDiagEnv), the samples and events it keeps and the report it copies */
type LmMiniRelay = 'off' | 'connecting' | 'open' | 'ready' | 'room';
type LmMiniDiagKind = 'gameDown' | 'gameReady' | 'worldGap' | 'worldOk' | 'fpsDrop' | 'fpsOk' | 'pingHigh' | 'pingOk' | 'relayDown' | 'relayOk' | 'hidden' | 'mark';
type LmMiniDiagStop = 'manual' | 'deadline' | 'context' | 'pagehide';
type LmMiniDiagState = 'idle' | 'recording' | 'stopped';
type LmMiniDiagWhy = 'none' | 'game' | 'both' | 'world' | 'frames' | 'relay' | 'latency' | 'worldOnly' | 'framesOnly' | 'latencyOnly' | 'insufficient';
/* #195 MS-R11: a measure a recording had too few readings of */
type LmMiniDiagMetric = 'frames' | 'world' | 'ping';
interface LmMiniStats { n: number; min: number | null; median: number | null; mean: number | null; max: number | null }
interface LmMiniDiagSample { t: number; fps: number | null; ping: number | null; pps: number | null; worldAge: number | null; relay: LmMiniRelay }
interface LmMiniDiagEvent { t: number; kind: LmMiniDiagKind; value: number | null }
interface LmMiniDiagSummary {
    fps: LmMiniStats; ping: LmMiniStats; pingApprox: number; pps: LmMiniStats; worldMax: number | null;
    counts: Partial<Record<LmMiniDiagKind, number>>; overflow: number; why: LmMiniDiagWhy; unseen: LmMiniDiagMetric[];
}
interface LmMiniDiagReport {
    schema: 1; durationMs: number | null; state: LmMiniDiagState; stopReason: LmMiniDiagStop | null;
    summary: { fps: LmMiniStats; ping: LmMiniStats; pingApprox: number; pps: LmMiniStats; worldAgeMaxMs: number | null; events: number; eventsNotKept: number; conclusion: LmMiniDiagWhy; notMeasured: LmMiniDiagMetric[] };
    samples: LmMiniDiagSample[];
    events: LmMiniDiagEvent[];
}
/* the readings of one sample: what the page has (drawRender, window.legendmod, the relay wrapper's flags) */
interface LmMiniDiagReading { fps: unknown; ping: unknown; pingApprox: boolean; pps: unknown; worldAge: unknown; gameOpen: boolean; relay: LmMiniRelay }
/* when each reading was last made (a new window / pong / packet window when it moved on) */
interface LmMiniDiagStamps { fpsAt: number; pingAt: number; ppsAt: number; ppsWall: number }
interface LmMiniDiagEnv {
    now(): number;
    hidden(): boolean;
    live(): boolean;
    wallStart(): number;
    stamps(): LmMiniDiagStamps;
    read(): LmMiniDiagReading;
    setTimer(fn: () => void, ms: number): unknown;
    clearTimer(id: unknown): void;
    /* binds the recording's listeners; returns the function that removes them all */
    attach(r: LmMiniDiagRecorder): () => void;
    changed(): void;
}
interface LmMiniDiagRecorder {
    readonly recording: boolean;
    state(): LmMiniDiagState;
    start(seconds?: number): boolean;
    stop(): void;
    reset(): void;
    mark(): boolean;
    elapsed(): number;
    duration(): number;
    latest(): { fps: number | null; ping: number | null; pingApprox: boolean; pps: number | null; worldAge: number | null; relay: LmMiniRelay };
    events(): LmMiniDiagEvent[];
    summary(): LmMiniDiagSummary;
    report(): LmMiniDiagReport;
    onDisconnect(): void;
    onReady(): void;
    onContextChange(): void;
    onPagehide(): void;
    onVisibility(): void;
    _counts(): { samples: number; events: number; overflow: number; fps: number; ping: number; pps: number; timer: boolean; attached: boolean };
}
/* modules/director.js boardChanges (#195): one top-10 change between two boards (ranks 1-based, 0 not in the top;
 * group: a repeated or empty nick, from / to are how many of its rows were in the top) */
interface LmBoardChange { kind: 'entry' | 'exit' | 'rank' | 'group'; nick: string; from: number; to: number }
/* modules/director.js (#195 MS-R05, owner decision 2026-12-12): the one leaderboard recorder, window.LMDirector.boards.
 * A board of the main connection as every view sees it: seq, prevSeq (the board before it on the same
 * connection; 0: a baseline), gen (that connection's _connectSeq), the whole board's raw nicks, and its
 * top-10 changes against prevSeq's board (worked out once, shared: read only) */
interface LmBoardObservation {
    readonly seq: number;
    readonly prevSeq: number;
    readonly gen: number;
    readonly names: readonly string[];
    changes(): readonly LmBoardChange[];
}
/* subscribe: null when the page has no LMEvents yet; the function it returns unsubscribes (the last one
 * removes the recorder's one 'leaderboard' listener) */
interface LmBoardSource {
    subscribe(fn: (obs: LmBoardObservation) => void): (() => void) | null;
    _counts(): { subs: number; attached: boolean; last: boolean; seq: number };
}
/* ui/mini-scripts.js Leaderboard History: the timeline (pure, env injected) */
type LmMiniHistoryState = 'idle' | 'waiting' | 'recording' | 'stopped';
interface LmMiniHistoryEvent extends LmBoardChange { at: number; seq: number }
interface LmMiniHistoryEnv {
    now(): number;
    live(): boolean;
    generation(): number;
    /* subscribes h to the board recorder (and its own context listeners); null: no recorder */
    attach(h: LmMiniHistory): (() => void) | null;
    changed(): void;
}
interface LmMiniHistory {
    readonly recording: boolean;
    state(): LmMiniHistoryState;
    start(): boolean;
    stop(): void;
    clear(): void;
    reset(): void;
    gap(): void;
    accept(obs: LmBoardObservation): void;
    read(): LmMiniHistoryEvent[];
    elapsed(at?: number): number;
    _counts(): { items: number; attached: boolean; baseline: boolean };
}
type LmMiniStreamerNotice = 'chat' | 'share';
/* the one Streamer Mode (#195, owner decision 2026-12-12): its state is the saved setting streamMode */
interface LmMiniStreamer {
    isActive(): boolean;
    /* save streamMode and show it (the eye, the Mini Scripts button, the status chip) */
    setActive(on: boolean): boolean;
    toggle(): boolean;
    /* show what streamMode holds now (application.setStreamMode, after the start, an import or a preset) */
    sync(): void;
    /* a short reason on the status chip (the chat box or a share button was blocked) */
    notice(key: LmMiniStreamerNotice): void;
}
type LmMiniView = 'diagnostics' | 'history';
interface LmMiniScriptsUi {
    select(v: LmMiniView): boolean;
    closeView(): void;
    current(): LmMiniView | null;
    sync(): void;
    _core: {
        createDiagRecorder(env: LmMiniDiagEnv): LmMiniDiagRecorder;
        createHistory(env: LmMiniHistoryEnv): LmMiniHistory;
        stats(values: readonly number[]): LmMiniStats;
        displayName(n: string): string;
    };
}
/* ui/copy-tools.js tcm2: the animated canvas text hooks (a patch of CanvasRenderingContext2D.prototype) */
type LmUiProtoMethods = Record<string, (this: CanvasRenderingContext2D, ...args: unknown[]) => unknown>;
interface LmUiTextHooks {
    prototypes: { canvas: LmUiProtoMethods };
    f: {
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
    joinSERVERfindinfo?: (waitForReady?: boolean) => void;
    ModeRegionregion?: () => string | null | undefined;
    /* cancels the pending launch joins (boot/init.js on a failed start) */
    cancelLaunchWork?: () => void;
    /* ends the pending launch joins for a newer explicit server choice (app-ui-bindings.js), without
     * abandoning later lookups (#146 LM-B40) */
    supersedeLaunchWork?: () => void;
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
    /* the one owner of a running server search and its end (#253 A6-05) */
    search?: LmServerSearchApi;
    searchHandler?: (str: string) => void;
    connectTo?: (message2: string, origin?: 'lm-launch') => void;
    /* a value of an address bar or share link query (encoded; ':' and '/' stay readable) */
    queryValue?: (v: unknown) => string;
    /* server/snez-api.js: the SNEZ relay HTTP API */
    postSNEZ?: (server: string, username: string, password: string, data: string) => void;
    getSNEZ?: (server: string, username: string, password: string, callback?: (xhr: XMLHttpRequest) => void, timeoutMs?: number) => void;
    /* server/snez-relay.js: the presence relay and the player search client */
    presenceSkinURL?: () => string;
    relayPublicToken?: (value: unknown) => string | null;
    sipToken?: (value: string) => string;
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
    verifyBanAdminKey?: (key: string, done: (state: LmBanKeyState) => void) => void;
    postBanList?: () => void;
    resyncBanList?: () => void;
    /* opts: the reason (add, remove) and the duration in ms (add; 0 or none = permanent) the moderator chose */
    addBannedUID?: (UID: string, opts?: { reason?: unknown; durationMs?: unknown }) => void;
    removeBannedUID?: (UID: string | null, opts?: { reason?: unknown }) => void;
    showBannedUIDsModal?: () => void;
    populateBanList?: () => void;
    /* the one restriction panel of a banned browser (bannedUID.js shows it) and the list's state (#130) */
    showRestriction?: () => void;
    /* the own status from the moderation store (#130 v2; default: the flagged or current account) and the relay's restriction event */
    refreshOwnStatus?: (uid?: string, force?: boolean) => void;
    onRelayRestriction?: (data: unknown) => void;
    banListStatus?: () => { loaded: boolean; fresh: boolean; checking: boolean; busy: boolean };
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
    /* #240: the account the Profiles tab shows (idx a profile place; null: P1's, as before) and its account line */
    inspect?: (idx: number | null) => void;
    viewApply?: () => void;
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
/* window.LM.voice (voice/voice-chat.js, voice/voice-room.js) */
interface LmVoice {
    init?: () => void;
    roomInit?: () => void;
    onRoomReady?: () => void;
    onRelayPacket?: (data: ArrayBuffer, connGen?: number) => void;
    onTransportReset?: (kind?: 'transport' | 'room', connGen?: number) => void;
    setPttHeld?: (held: boolean) => void;
    toggleMute?: () => void;
    estimateVoiceMesh?: (rooms: number, participants: number, kbpsPerStream?: number) => {
        participants: number; peerPairs: number;
        perPlayerUploadKbps: number; perPlayerDownloadKbps: number;
        aggregateUploadMbps: number;
    };
    /** Local speech recognition only; zero when no current speech is detected. */
    speakingSince?: number;
    /** voice-room.js: teammates speaking now, from the received audio level only (unique nicks,
     * muted, chat-muted and deafened peers left out); remoteSpeakersAt: when it was last published.
     * level: the sound waves (1-3) of the speaker's last sample, at: that sample's time (#262). */
    remoteSpeakers?: Array<{ nick: string; since: number; level?: number; at?: number }>;
    remoteSpeakersAt?: number;
    listenOnce?: (result: (text: string) => void, lang: string) => boolean;
    cancelOnce?: () => void;
    setTeamReading?: (on: boolean) => boolean;
    readTeamMessage?: (nick: string, text: string) => void;
    /* voice-room.js (#245): whether the player allowed direct voice connections (Relay-Only off and the direct
     * consent given before; never asks): camera skins take the direct route only then */
    directAllowed?: () => boolean;
    /* camera-skins.js (#245): mounts the camera controls once the HUD is built (dom-setup.js) */
    cameraInit?: () => void;
}
/* window.LmCameraSkinsHost: the host of camera-skins.js outside Legend Mod (legend-voice.user.js on agar.io, #246),
 * set before that script loads */
interface LmCameraSkinsHost {
    /* the camera room: the game server's token, its party and the player's nick; null without a game server */
    room(): { server: string; party: string; nick: string } | null;
    /* the game connection: '' while none; another value is another connection (a camera started for one ends with it) */
    connection(): string;
    /* receiving the others' cameras is wanted */
    receive(): boolean;
    /* the player agrees to start the camera (asked at each start) */
    consent(): boolean;
}
/* window.LmCameraSkins (voice/camera-skins.js, #245): the live camera skins */
interface LmCameraSkinsApi {
    /* a camera is shown on some cell now (own or a teammate's): keyFor answers null at once while false */
    live: boolean;
    /* the skin key of a cell's live camera (lmWorldSkinKey, every frame), or null for its ordinary skin */
    keyFor(cell: LmCell): string | null;
    /* a key of a camera skin ('lmcam:<n>.webm': local, never sent or stored) */
    isKey(key: string): boolean;
    /* the host's drawing outside Legend Mod: the element of the own camera (null) or of a nick while fresh, else null */
    videoFor(nick: string | null): HTMLVideoElement | null;
    /* the muted <video> of a camera key while its stream lasts (video-skins.js createVideo, keep), else null */
    element(key: string, fresh?: boolean): HTMLVideoElement | null;
    toggle(): void;
    start(): void;
    stop(): void;
    /* Optional for independently cached older camera scripts. */
    ownerChanged?(): void;
    /* Explicit local video RTP diagnostic; no automatic polling. */
    mediaStats?(): Promise<LmCameraMediaSample | null>;
    setHidden(nick: string, hidden: boolean): void;
    setBlocked(nick: string, blocked: boolean): void;
    /* for the checks (developers/tests) */
    state(): { connected: boolean; sending: boolean; starting: boolean; receiving: boolean; room: string; gaveUp: string | null; peers: number; shown: string[]; hidden: string[]; blocked?: string[]; blockOverflow?: boolean };
    /* its mesh (voice-core.js LegendVoiceMesh), read by the checks */
    mesh: { readonly mode: string; readonly cameraOn: boolean; readonly peers: { readonly size: number } };
}
/* window.LM.chat (n: a media slot, 1-6) */
interface LmChatModule {
    /* chat/chat-commands.js */
    sendCommand?: (commandMsg: string, otherMsg?: string) => void;
    sendInvite?: (tag: string, payload: string) => boolean;
    sendTaggedChat?: (cmdType: number, tag: string, payload: string) => { agile: boolean; legacy: boolean };
    msgcommand?: (n: number) => void;
    /* chat/chat-embeds.js: the chat message commands and their embeds */
    parseInvite?: (text: unknown) => { cmdType: number; tag: 'tag' | 'url' | 'yut' | 'discord' | 'srv'; payload: string; rawPayload: string } | null;
    isLegacyProtocolMessage?: (text: unknown) => boolean;
    youtubeId?: (url: string) => string | null;
    hostIs?: (value: string, re: RegExp) => boolean;
    safeChatUrl?: (value: unknown) => boolean;
    safeChatImgUrl?: (value: unknown) => string | null;
    markAgileMediaSeen?: (nick: string, legacyBody: string) => void;
    consumeAgileMediaSeen?: (nick: string, legacyBody: string) => boolean;
    /* #193 SH-V07: forget the remembered media copies (a connection change of the main connection) */
    resetMediaSeen?: () => void;
    /* a chat line as HTML with its links (plain: escape + emoticons of the other parts), what a link
     * text is, and the click of a join link (asks first; true when it asked) */
    linkify?: (raw: unknown, plain?: (s: string) => string) => string;
    linkTarget?: (text: unknown) => ({ kind: 'url', href: string } | { kind: 'party', token: string } | { kind: 'server', token: string, pass: string }) | null;
    joinFromChat?: (text: unknown) => boolean;
    handleCommand?: (MSGCOMMANDS: string, MSGNICK: string, MSGEL: { length: number, remove(): unknown } | null | undefined, trusted?: boolean) => void;
    receiveAgileCommand?: (cmdType: number, senderNick: string, payload?: string, senderPid?: number) => void;
    isLegendExpress?: () => 'True' | 'False';
    parseServerCommand?: () => string;                  /* the [srv] command's text (window.MSGCOMMANDS3) */
    reconnectBotsServer?: () => void;
    /* #266 FX-CHAT-01: a chat line application.displayChatMessage shows (its chat box row or popup), once */
    lineShown?: (row: Element | null, nick: string, source: string) => void;
    /* chat/chat-emphasis.js */
    setDiscordWebhook?: (slot: number) => void;
    /* chat/chat-media.js: the default picture and video of each slot ('pic<n>urlimg', 'yt<n>...') */
    DEFAULT_MEDIA?: Record<string, string>;
    sendIcon?: (n: number | string) => boolean;
    sendYt?: (n: number | string) => boolean;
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
    /* #266 FX-CHAT-01: a chat box row displayChatMessage shows (chat-embeds.js lineShown) */
    translateChatRow?: (row: Element) => void;
    translateMessage?: (targetNode: Element, bb: string, msgNode?: Element) => void;
    translateOutgoing?: (targetLang: string, text: string) => Promise<string>;
    /* one translation per incoming text, shared by the chat box and the chat bubbles (null: none) */
    translateText?: (text: string) => Promise<string | null>;
    /* a chat bubble's translation (translateChatBubbles): line's cellText becomes wrap(translation) once it is there */
    translateBubble?: (line: LmChatLine, text: string, wrap: (s: string) => string) => void;
    parseOutgoing?: (text: unknown) => { lang: string, body: string } | null; /* a typed "/fr text" line, else null */
}
/* LM.settings.importTx (settings/settings-io.js) takes the main import's transaction: the backup of
 * the part it wrote, the keys it touched, the language it switches to (null: unchanged) and the user
 * script slots it stops; null when there is none or after a rollback */
interface LmSettingsImportTx {
    backup: Record<string, string | null>;
    touched: string[];
    writtenValues?: Record<string, string | null>; /* exact values owned by this import, for conditional rollback */
    lang: string | null;
    off: number[];
}
/* a request of cloud-settings.js (#232 ARCH-04): cancel() ends it without its callback (a newer download) */
interface LmCloudRequestHandle { cancel(): void; }
/* modules/leagues/legend-legacy.js (#259 Legend Legacy): a stored analytics life as it reads it */
interface LmLegacyGame { readonly src: string; readonly t: number; readonly ms: number; readonly peak: number; readonly mk?: string | undefined; readonly slot?: number | undefined; readonly ap?: number | undefined }
interface LmLegacyLogin { readonly user: string; readonly auth: string; readonly session?: string }
/* what its sync runs on (the browser's, or a test's fake) */
interface LmLegacyEnv {
    service: string;
    now(): number;
    login(): LmLegacyLogin | null;
    /* the setting legendRanking ("Show me in the Legend ranking", on by default) */
    enabled(): boolean;
    /* turns that setting off as the player would (a deleted career) */
    disable(): void;
    /* the game nick the profile is published under */
    nick(): string;
    /* the export as a file; false when it could not be offered */
    save(value: unknown): boolean;
    read(key: string): unknown;
    write(key: string, value: unknown): boolean;
    request(method: string, path: string, body: string | null, login: LmLegacyLogin | null): Promise<{ readonly status: number; readonly body: unknown } | null>;
    daily(): LmDailyApi | null;
    timer(fn: () => void, ms: number): ReturnType<typeof setTimeout>;
    clear(handle: ReturnType<typeof setTimeout>): void;
    /* a batch was accepted (LL-R30: an open Legend tab reads its list again) */
    synced?(): void;
}
interface LmLegacyDc { readonly trophies: number; readonly trials: number; readonly days: number }
interface LmLegacyStreak { readonly current: number; readonly best: number }
/* an archived championship place with its cosmetic title */
interface LmLegacyTitle { readonly season: string; readonly category: string; readonly title: string; readonly rank: number; readonly value: number }
/* GET /career/v1/details (server/lm-server/career.ts): one month's collection (the masks of its 31 slots) */
interface LmLegacyMonth { readonly month: string; readonly len: number; readonly masks: readonly number[]; readonly total: LmLegacyDc }
/* a records row: one namespace, period, mode and kind */
interface LmLegacyRecordRow { readonly ns: string; readonly period: string; readonly mode: string; readonly kind: string; readonly lives: number; readonly msTotal: number; readonly peak: number; readonly longest: number }
/* GET /career/v1/details: a hidden category or a value never recorded is null */
interface LmLegacyDetails {
    readonly id: string | null; readonly nick: string | null; readonly access: string; readonly hidden: readonly string[];
    readonly firstSeen: number | null; readonly lastActive: number | null; readonly month: string;
    readonly namespaces: ReadonlyArray<{ readonly ns: string; readonly since: number; readonly lives: number; readonly awards: number }>;
    readonly challenges: {
        readonly month: LmLegacyDc; readonly year: LmLegacyDc; readonly all: LmLegacyDc;
        readonly streaks: { readonly complete: LmLegacyStreak; readonly active: LmLegacyStreak };
        readonly months: readonly LmLegacyMonth[];
        /* #259 LL-R14: the whole career's months with awards and complete months (months: the newest only) */
        readonly monthsAll?: number | undefined; readonly fullMonths?: number | undefined;
    } | null;
    readonly records: readonly LmLegacyRecordRow[] | null;
    readonly titles: readonly LmLegacyTitle[] | null;
    readonly results: readonly LmLegacyTitle[] | null;
    readonly rank: number | null;
    /* LL-R14: how many archived places and titles there are (results and titles may be the newest only) */
    readonly resultsAll?: number | null | undefined; readonly titlesAll?: number | null | undefined;
}
/* GET /career/v1/rankings */
interface LmLegacyRanking {
    /* Array, not ReadonlyArray: Array.isArray narrows a ReadonlyArray to any[] */
    readonly rows: Array<{ readonly rank: number; readonly id: string; readonly nick: string; readonly value: number }>;
    readonly own: { readonly public: boolean; readonly value: number; readonly rank: number | null; readonly id?: string | null; readonly nick?: string | null } | null;
    readonly total: number;
    readonly updated: number;
}
interface LmLegendLegacyApi {
    /* the lives analytics.js just stored, with the login that was current then (another login drops them) */
    lives(games: readonly LmLegacyGame[], who?: LmLegacyLogin | null): void;
    /* an award committed or merged into the daily ledger on this page (live-game.js, once per batch): the award pass
     * walks again after the usual delay (#259 LL-R39) */
    ledger(): void;
    /* the Legend tab into the Leagues window's area; close() drops every late answer */
    open(area: HTMLElement): void;
    close(): void;
    /* hide: a withdrawal not confirmed yet, '' / 'pending' / 'failed' (#259 LL-R07) */
    status(): { state: string; queued: number; at: number; consent: boolean; service: boolean; hide: string };
    /* the setting legendRanking changed (app-menu.js); false when the record could not be written */
    setEnabled(on: boolean): boolean;
    /* the privacy page's data links: 'export' or 'delete' (leagues-modal.js) */
    dataLink(kind: string): void;
    /* the pure parts and the sync factory, for the tests */
    readonly core: unknown;
}
/* window.LM.settings */
interface LmSettingsModule {
    /* settings/cloud-settings.js: the cloud settings backup */
    IdfromLegendmod?: () => void;
    cloudCode?: () => string;
    cloudPass?: (code: string) => string;
    cloudLogin?: () => { user: string, auth: string } | null;
    cloudRequest?: (method: string, headers: Record<string, string>, body: string | null, cb: (x: XMLHttpRequest | null) => void, timeoutMs?: number) => LmCloudRequestHandle;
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
    /* base (#212 review): the stored object a merged save was put over, compared with in place of this tab's last copy */
    recordHistory?: (bag: LmSettingsHistoryBag, current: object, coalesce?: boolean, base?: object) => void;
    getHistory?: () => LmSettingsHistoryEntry[];
    /* confirmed (#276 A5-PERSIST-07): the changes the player confirmed (previewRollback); refused when the restore would now change others */
    rollbackHistory?: (id: string, confirmed?: LmSettingsRollbackChange[] | null) => boolean;
    /* what rollbackHistory(id) would change, written nowhere (null: the entry is gone) */
    previewRollback?: (id: string) => LmSettingsRollbackChange[] | null;
    /* false: the storage refused the removal (the history stays) */
    clearHistory?: () => boolean;
    initAutoSync?: () => void;
    syncPushNow?: (immediate?: boolean) => void;
    syncV2CommitHistory?: (snap: LmSyncStorageSnapshot, updates: Record<string, string | null>, touched: Partial<Record<LmSettingsHistoryBag, string[]>>) => boolean;
    syncV2SaveLanguage?: (raw: string) => boolean;
    syncV2ResetStored?: (keys: readonly string[]) => boolean;
    syncV2SaveProfilePlan?: (plan: readonly LmProfileWrite[], explicit: boolean) => boolean;
    syncV2SaveScale?: (raw: string) => boolean;
    syncV2SaveBindings?: (view: Record<string, string>, rows: Record<string, string>, known: readonly string[], merge: (stored: Record<string, unknown> | null, seen: LmBagSeen, knownRaw: string | null) => LmBagWrite) => LmSyncBindingsWrite | null;
    syncV2ImportCommands?: (values: Record<string, unknown>) => string | null;
    syncV2ImportBundle?: (app: LmApplication, importValue: LmStoredSettings, selected: ReadonlyArray<string>,
        opts?: { hs?: LmHotkeysSetup; settings?: LmSettingsTheme }) =>
        { refused: string[]; need: string[]; failed: string[]; imported: string[]; glowClamped: boolean; rbNote: boolean } | null;
    syncV2SaveCommands?: (view: Record<string, string>, rows: Record<string, string>) => LmSyncCommandsWrite | null;
    syncV2SaveGameplay?: (view: LmSettingsValues, rows: Record<string, string>, local?: { updates: Record<string, string | null>; expected?: Record<string, string | null | undefined> }) => LmBagWrite | null;
    syncV2SaveTheme?: (view: LmThemeValues, rows: Record<string, string>, keep: (plan: LmSyncHudPlan) => (() => void)) => LmBagWrite | null;
    syncV2ExportRemote?: (snap?: LmSyncStorageSnapshot | null) => { meta: LmSyncStorageMeta; sections: Record<string, string> } | null;
    syncV2CommitRemote?: (remoteMeta: unknown, remoteSections?: Readonly<Record<string, string>> | null) =>
        { applied: boolean; changed: string[]; legacyConflicts: string[]; noop: boolean } | null;
    syncV2CommitLegacyPull?: (remoteSections: Readonly<Record<string, string>>) =>
        { applied: boolean; changed: string[]; noop: boolean } | null;
    /* Restore default settings: stamps the reset as this site's newest change while sync is on, keeps the opt-out
     * while it is off (#210 SET-R06); false: the storage refused it (SET-R15) */
    syncNoteReset?: () => boolean;
    /* Restore theme (#276 A5-PERSIST-13): with sync on, an empty theme stored and the reset stamped; false: refused */
    syncNoteThemeReset?: () => boolean;
    _syncHelpers?: {
        isAllowedSyncOrigin: (origin: unknown) => boolean;
        stripSecretsFromSyncBag: (raw: Record<string, string>) => Record<string, string>;
        applyPulledSync: (payload: Record<string, string>, remoteAt: number, srcOrigin: string) => boolean;
        applyPulledSyncV2?: (remoteMeta: unknown, remoteSections: Record<string, string> | null, remoteAt: number, srcOrigin: string) => boolean;
        runBridgeExchange: (mode: 'pull' | 'push', onDone?: (interrupted: boolean) => void) => void;
        /* #210 SET-R16/R17: refused local stamps (nothing sent) and peers that did not store a copy sent, so far */
        refusals: () => { stamp: number; peer: number };
        ALLOWED_ORIGINS: string[];
    };
    /* settings/settings-ui.js (switch: the Switchery of the Legend part) */
    initUI?: () => void;
    isImportPending?: () => boolean;
    /* fn at the end of the import in its transaction (at once when none waits); returns what takes fn off (#232 ARCH-04) */
    afterImport?: (fn: () => void) => () => void;
    firstAPI?: (LegendJSON: unknown, switcheryLegendSwitch: { isChecked?(): boolean } | undefined) => object | undefined;
    /* current (#232 ARCH-R02): the originating transaction (a cloud download), asked before the import commits */
    importSettings?: (switcheryLegendSwitch2: { isChecked?(): boolean } | undefined, current?: () => boolean) => void;
}
type LmSettingsHistoryBag = 'ogarioSettings' | 'ogarioThemeSettings' | 'ogarioHotkeys';
interface LmSettingsHistoryEntry {
    id: string;
    t: number;
    bag: LmSettingsHistoryBag;
    diff: Record<string, [unknown, unknown]>;
}
/* one setting a Restore changes: its stored value now and the one it gets (null: none) */
interface LmSettingsRollbackChange {
    bag: LmSettingsHistoryBag;
    key: string;
    from: unknown;
    to: unknown;
}
interface LmUiFakeHistoryStep {
    nick: string;
    at: number;
}
interface LmUiFakeEntry {
    k: string;
    server: string;
    wireId: number;
    lastNick: string;
    switches: number;
    updatedAt: number;
    history: LmUiFakeHistoryStep[];
}
interface LmUiFakeChange {
    wireId: number;
    prevNick: string;
    nextNick: string;
    switches: number;
    at: number;
    server: string;
}
/* modules/ui/effects.js preventcanvasimagecrash(): the original drawImage, kept on the prototype
 * before the zero-size guard replaces it (absent until the guard is installed) */
interface CanvasRenderingContext2D {
    _drawImage?: CanvasRenderingContext2D['drawImage'];
}

/* ------------------------------------------------------------------ HUD layouts (He*) */
/* modules/hudeditor.js (window.LMHudEditor) and the editor it loads, modules/hudeditor-ui.js
 * (window.LMHudEditorUI, declared on Window below as HeUi: hudeditor.js passes it on inside a
 * callback, where an optional one would be undefined to the checker). Each file types its own
 * variable with these. */
/* a HUD box the editor knows (hudeditor.js COMPONENTS); extra: parts drawn outside its box */
type HeComp = { id: string; sel: string; extra?: string; shownOnTap?: boolean;
    /* host: a hidden ancestor shown invisibly with the box for a measurement; noHide: never hidden (no hide flag);
     * desktop: not offered nor drawn on a phone */
    host?: string; noHide?: boolean; desktop?: boolean };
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
    /* #211 TH-R05: a saved layout shown without being chosen or stored ('' / null: none) */
    showLayout(name: string | null | undefined): boolean;
    shownLayout(): string;
    saveLayout(name: unknown, c: unknown, activate?: boolean): string;
    deleteLayout(name: unknown): boolean;
    owns(id: string): boolean;
    usable(id: string): boolean;
    boost(id: string, f: number): void;
    boosted(id: string): boolean;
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
/** what ui/leaderboard-skins.js fakeSkinReport did (it also shows it as a toast) */
/* server/server-search.js LmServerSearch (#253 A6-05): window.searching / window.timerId's one writer */
/* engine/core/app/app-menu-visibility.js LmMenuClock (#253 A6-06): one 5 s interval while the menu is shown and a
 * view is subscribed (by name: a second every() of a name replaces its tick) */
interface LmMenuClockApi {
    every(name: string, tick: () => void): void;
    has(name: string): boolean;
    running(): boolean;
    sync(): void;
}
/* modules/userscripts/userscripts.js LmSlotFetch (#253 A6-04): the one owner of a User Scripts slot's download.
 * A domain keeps per slot the request generation and the transfer's controller; plugins.js has a linked domain
 * (its cancel also cancels the code box's) */
interface LmSlotFetchOpts {
    redirectOk: (url: string, finalUrl: string, redirected: boolean) => boolean;
    /* an empty body is a failure ('empty'); else it is given to the consumer */
    emptyFails?: boolean;
}
interface LmSlotFetchApi {
    gen(slot: number): number;
    cancel(slot: number): void;
    open(slot: number): AbortController | null;
    close(slot: number, ac: AbortController | null): void;
    text(url: string, ac: AbortController | null, opts: LmSlotFetchOpts): Promise<string>;
    linked(): LmSlotFetchApi;
}
interface LmServerSearchApi {
    readonly running: boolean;
    start(): number;
    stop(): void;
    hop(gen: number, tries: number, found: () => boolean, seen: (tries: number) => void): void;
}
type LmFakeReportResult = 'sent' | 'empty' | 'offline' | 'practice' | 'failed';

/* ------------------------------------------------------------------ module APIs on window */
/* window.LMAccessibility (modules/accessibility.js): written as { _core } first, the rest once the
 * file has set up (sync: the options again, force: remeasure the HUD) */
interface LmAccessibilityApi {
    _core: { cleanScale?: (v: unknown) => number };
    sync?: (force?: boolean) => void;
    remeasure?: () => void;
    _hudTimerOn?: () => boolean;
}
/* window.LMAnalytics (modules/analytics.js, frozen): sync (the option and the listeners again), paint
 * (a view into an element of the Replays window) and the pure parts for the tests */
interface LmAnalyticsApi {
    readonly sync: () => void;
    paint(host?: HTMLElement | null, which?: string | null, fresh?: boolean): void;
    readonly core: { readonly encodeCell: (x: number, y: number) => string; readonly [part: string]: unknown };
}

/* ------------------------------------------------------------------ page globals on window
 * The window.X names LMexpress/modules/** reads or writes (outside shop/ and store/: shop.d.ts), each
 * under the file that writes it. A name another area writes is declared with that area's types
 * (app.d.ts, app-core.d.ts, config.d.ts, world.d.ts ...). The modules read most of them through a
 * variable typed Window (W, root), which does not see the bare-name globals of typeof globalThis;
 * lmT is the bare-name function of lm-globals.d.ts (no Window member: the public site pages and nicks/
 * test window.lmT before they call it), which discovery.js, notifications.js, practice-sim.js and
 * LMmobile/LMmobile-editor.js read through a root typed typeof window.
 * Still on the any index: the window[name] = globals[name] export loops and the computed names
 * (chat-media.js pic<n>urlimg, userscripts.js Userscript<n>, panel-toggles.js flags): a typed export
 * needs a code change. LMPracticeSim: LmPracticeSimApi, at the end of this file with practice-sim.js's types. */
/* window.LMReplayStudio (modules/replaystudio.js): { lib } as soon as the file runs (the tests use
 * lib), the rest once its page part has run, so the engine files check each member they call:
 * takeOver (replay/replay-runtime.js playReplayLM), isDriving, command (the replay bar and phone
 * buttons), dispose (world/ws-replay.js: a live server was joined), recordingEvicted
 * (boot/runtime-globals.js: the memory budget freed a recording), run (loader/feature-loaders.js),
 * open and close (developers/tests/probes/probes.d.ts adds the members the probes call) */
interface LmReplayStudioApi {
    lib: object;
    /* ticket: the Studio's pending join (RP-PENDING, opaque to the engine); undefined: an untagged join */
    takeOver?: (key: string, startAt?: number, ticket?: unknown) => boolean;
    /* RP-PENDING: playReplayLM asks before it resets the world; false: a stale ticket */
    acceptJoin?: (key: string, ticket: unknown) => boolean;
    /* RP-CLOCK: the packets handled of the session the main client plays (null: not it, no session) */
    committedPosition?: (lm: LmConnection | null | undefined) => number | null;
    /* RP-PENDING: the Studio's pending join is not wanted (its ticket, the app's request of it) */
    rejectPendingJoin?: () => void;
    isDriving?: () => boolean;
    blocksCommand?: (cmd: string) => boolean;
    dispose?: (reason?: string) => void;
    recordingEvicted?: (key: string) => void;
    command?: (cmd: string, arg?: unknown) => boolean;
    run?: (action: string, arg?: unknown) => unknown;
    open?: (key?: string) => void;
    close?: () => void;
    isRecorderBusy?: () => boolean;
    /* the window's part (modules/replaystudio/replaystudio-ui.js) and what the core gives it */
    ui?: RsUi;
    core?: RsCore;
    cine?: RsCineApi;
}
type RsCineEasing = 'hold' | 'linear' | 'smoothstep' | 'cubic';
type RsCinePreset = '1080p' | 'shorts' | 'square' | '720p' | '720pPortrait';
type RsCineGrade = 'none' | 'bw' | 'sepia' | 'vibrant' | 'cinematic';
interface RsCineCameraKey { sourceMs: number; x: number; y: number; zoom: number; easing: RsCineEasing; cut?: boolean; followCam?: boolean; followCellId?: number; followNick?: string; /** made by Auto Shots (a suggestion): the next Auto Shots replaces it, a manual key stays */ auto?: boolean; }
interface RsCineSpeedKey { sourceMs: number; speed: number; }
interface RsCineOverlayItem { id: string; startMs: number; endMs: number; kind: 'title' | 'intro' | 'subtitle'; text: string; subtext?: string; fadeMs: number; }
interface RsCineOutputConfig { preset: RsCinePreset; fps: 30 | 60; fit: 'contain' | 'crop'; letterbox: number; grade: RsCineGrade; hideHud: boolean; hideChat: boolean; hideNames: boolean; safeArea: boolean; cropFocusX: number; cropFocusY: number; }
type RsCineValidateOpts = { strict?: boolean };
interface RsCineAudioConfig { enabled: boolean; fileName: string; assetSig?: string; trimMs: number; fadeInMs: number; fadeOutMs: number; gain: number; mute: boolean; mixReplaySfx: boolean; }
interface RsCineProject { v: 1; recId: string; recDurMs: number; inMs: number; outMs: number; cameraTrack: RsCineCameraKey[]; speedTrack: RsCineSpeedKey[]; overlays: RsCineOverlayItem[]; output: RsCineOutputConfig; audio: RsCineAudioConfig; }
interface RsCineApi {
    _pure: object;
    mount(host: HTMLElement): void;
    paint(): void;
    onDispose(reason: string): void;
    onHide(): void;
    isBusy(): boolean;
    isHideChatActive?(): boolean;
    cancel(reason?: string): void;
    /* #272: a cine editor command of the Hotkeys window (addKey, nudgeBack, nudgeFwd, nudgeBackBig, nudgeFwdBig,
     * deleteKey, preview) while the editor is shown; false when it did nothing */
    key?(action: string): boolean;
}
/* Replay Studio (modules/replaystudio.js and its window modules/replaystudio/replaystudio-ui.js, ARCH-A19).
 * RsFlat: flat tuples whose element type depends on the position (events [ms, type letter, value],
 * carry [packet index, kind]), which one array type cannot say. RsSpec: a recording's game info
 * [date, mode, region, nick, skins JSON, ...] from files, links and the page, read with typeof checks and +. */
type RsFlat = (number | string)[];
type RsSpec = unknown[];
type RsParsedFile = { packets: DataView[], spec: RsSpec, side: RsSide };
type RsParseAsyncOpts = (() => boolean) | { current?: () => boolean, minChars?: number };
type RsErr = Error & { lmBig?: boolean, lmStale?: boolean };
type RsExportSlicePolicy = { now: () => number, yieldTask: () => Promise<void>, current: () => boolean, sliceMs: number, maxPackets: number };
/* a Dying Light point (cleanDl); RsDlLook: the look at a time (dlAt; t and ps added for a clip) */
type RsDl = { t: number, on: number, i?: string, cy?: number, ck?: number, ps?: number };
type RsDlLook = { t?: number, on: number, i?: string | undefined, cy?: number | undefined, ck?: number, ps?: number };
/* a Dying Light point as a file, an entry or the page gives it (untrusted: each field is checked by cleanDl) */
type RsDlIn = { t?: unknown, on?: unknown, i?: unknown, cy?: unknown, ck?: unknown, ps?: unknown };
/* a recording's ._lm while it records (window._lmRecM in ogario.v4.js) */
/* cf 1: the cursor c is in server coordinates (#229 R1); absent (older recordings): in the client frame of its time */
type RsLive = { t: number[], s: number[], e: RsFlat, c: number[], dl?: RsDl[] | null, p?: string, cf?: number };
/* the Studio data in memory (readSidecar, or a live recording's: live set) */
type RsSide = { t: number[] | null, est: boolean, s: number[], e: RsFlat, c: number[], start: number, p?: string, dl: RsDl[] | null, live?: RsLive, cf?: number };
/* the stored form (files, library entries): t holds deltas; older files may lack any field */
type RsStored = { lmrs: number, t?: number[] | null, s?: number[], e?: RsFlat, c?: number[], start?: number, p?: string, dl?: RsDlLook[], cf?: number };
type RsMarkSrc = { s?: number[] | null, e?: RsFlat | null };
type RsMark = { t: number, k: string, v: number, n: number };
type RsCutOpts = { checkpoints?: number[], carry?: RsFlat, own?: number[], compact?: boolean, isCell?: (i: number) => boolean, warmMs?: number };
type RsRecord = { id: string, v: number, name: string, tags: string[], date: number, server: string, key: string, nick: string, duration: number, peakMass: number, packets: number, bytes: number, marks: number, est: boolean, clip: boolean };
type RsData = { id?: string, buf: ArrayBufferLike, lens: ArrayBufferLike, spec: RsSpec, side: RsStored };
type RsEntryIn = { packets: DataView[], spec: RsSpec, side: RsStored, key: string, name: string, tags?: string[], clip?: boolean };
type RsUrlJob = { url: string, name: string, start?: unknown, end?: unknown };
type RsUrlOpts = { fetch: (url: string, opts: RequestInit) => Promise<Response>, done: (text: string, job: RsUrlJob, current: () => boolean) => void, fail: (e: unknown, job: RsUrlJob) => void, limit: () => number };
/* window.RecordedProtocol[key]: the packets, with the Studio's fields (_lm: the record of a live recording, read as RsLive) */
type RsRecording = DataView[] & { _lm?: LmRecordingMeta,_lmSide?: RsSide, _lmLib?: string, _lmSaving?: boolean };
type RsRec = { key: string, arr: RsRecording, spec: RsSpec, side: RsSide, n: number, t: number[], marks: RsMark[], cps: number[], cpSet: Record<number, number>, carry: RsFlat, own: number[], cpsScan: number, marksAt: number, refAt: number, endT: number,
    /* a recording still made: its cleaned times kept up by appending (liveTimes), what its bookmarks read last (markInputs) */
    tLive?: number[], tLiveSrc?: ArrayLike<number | undefined>, tLiveOk?: number, marksIn?: string };
/* the starting state of a world reset (grab): the CARRY fields of window.legendmod */
type RsCarry = Record<string, unknown>;
type RsCps = Record<number, RsCarry | null>;
type RsJob = { target: number, resume: boolean, timer: number, from: number, rev: boolean, t0: number, held?: boolean };
/* a join ticket (RP-PENDING): compared by identity; arr: the recording it was asked for */
type RsPending = { key: string, arr: RsRecording, pos: number, autoplay: boolean, at: number };
/* RP-ORIGIN: the replay connection a session's packet-zero state (P.base) belongs to */
type RsOrigin = { lm: LmConnection, socket: WebSocket | null, seq: number };
type RsPlay = { driving: boolean, playing: boolean, seekFailed?: boolean, pos: number, speed: number, dir: number, stopAt: number, baseWall: number, baseT: number, timer: number, ff: RsJob | null, pending: RsPending | null, warnCount: number, inMs: number | null, outMs: number | null, base: RsCarry | null, cpRec: RsCps | null, cpN: number, chatTo: number, resumeT: number | null, origin: RsOrigin | null };
/* the window's options (localStorage lmReplayStudio) */
type RsOpt = { cur: boolean, spl: boolean, compact: boolean, speed: number, sort: string, fx: string };
type RsHost = HTMLDivElement & { _lmAnView?: string | null };
type RsWin = HTMLDivElement & { tabP: HTMLButtonElement, tabL: HTMLButtonElement, tabCin?: HTMLButtonElement, tabG: HTMLButtonElement, tabD: HTMLButtonElement, tabH: HTMLButtonElement, tabC: HTMLButtonElement, tabO: HTMLButtonElement, pv: HTMLDivElement, sel: HTMLSelectElement, info: HTMLSpanElement, track: HTMLDivElement, io: HTMLDivElement, fill: HTMLDivElement, marks: HTMLDivElement, headEl: HTMLDivElement, isDragging: () => boolean, time: HTMLSpanElement, revB: HTMLButtonElement, playB: HTMLButtonElement, nextHlB: HTMLButtonElement, spd: HTMLSelectElement, rampB: HTMLButtonElement, recClipB: HTMLButtonElement, saveB: HTMLButtonElement, backB: HTMLButtonElement, fx: HTMLSelectElement, proto: HTMLSelectElement, chips: HTMLDivElement, lv: HTMLDivElement, cv?: HTMLDivElement, q: HTMLInputElement, sort: HTMLSelectElement, mem: HTMLDivElement, list: HTMLDivElement, usage: HTMLDivElement, av: RsHost, selSig?: string, marksSig?: string, protoSig?: string };
/* a clip [In, Out] of the shown recording (makeClip) */
type RsClip = { packets: DataView[], spec: RsSpec, side: RsStored, name: string };
/* window.LMReplayStudio as replaystudio.js fills it (the args of run and command come from ogario.v4.js
 * and scripts: untyped callers) */
type RsApi = LmReplayStudioApi & { store?: object, state?: () => object, drive?: object };
/* LMReplayStudio.ui (replaystudio-ui.js): the window's part of the core's open, close, setTab, ui,
 * select and refreshLibrary */
type RsUi = {
    show(): void;
    place(): void;
    hide(): void;
    isOpen(): boolean;
    paint(): void;
    setTab(t: string, was: string): void;
    refreshLibrary(): void;
    marksReset(): void;
    onDispose?(reason: string): void;
    /* a window the player placed back on screen by its drawn size (a phone interface scale change, LMmobile.js) */
    keepOnScreen?(): void;
};
/* LMReplayStudio.core (replaystudio.js): what the window uses of the core; REC (the shown recording),
 * tab and selGen (the selection generation) are getters, read live */
interface RsCore {
    readonly REC: RsRec | null;
    readonly tab: string;
    readonly selGen: number;
    /* the playback generation (playEpoch): a new one on every seek, step back, session start and end (cell-model.js
     * lmAccessoryFrame reads it: #208 ACC-R01) */
    readonly epoch: number;
    readonly P: RsPlay;
    readonly OPT: RsOpt;
    readonly KIND: Record<string, { c: string, s: string }>;
    readonly VIEWS: Record<string, number>;
    readonly SPEEDS: number[];
    readonly FX: string[];
    readonly urlJob: { cancel(): void };
    T(k: string, v?: unknown): string;
    K(k: string): () => string;
    toast(kind: 'success' | 'info' | 'warning' | 'error', text: unknown): void;
    need<T>(v: T | null | undefined): T;
    isNum(v: unknown): v is number;
    ui(): void;
    select(key: string): void;
    setTab(t: string): void;
    close(): void;
    refreshRec(): void;
    recKeys(): string[];
    recArr(key: string | null | undefined): RsRecording | null;
    liveKey(): string | null;
    stoppedKey(): string | null;
    inReplay(): boolean;
    serverLabel(key: string | null | undefined): string;
    fmtTime(ms: unknown, round?: boolean): string;
    fmtMass(v: number): string;
    fmtBytes(b: number): string;
    tAt(pos: number): number;
    shownPos(): number;
    seekTo(target: number, resume?: boolean | null, rev?: boolean): void;
    seekTime(ms: number, resume?: boolean): void;
    stepPacket(dir: number): void;
    play(dir?: number): void;
    pause(): void;
    setSpeed(v: number, ephemeral?: boolean): void;
    makeClip(): RsClip | null;
    /* the .lm file parts of a recording in memory (null: none) */
    memoryFile(key: string): string[] | null;
    memoryFileCooperative(key: string, current: () => boolean): Promise<string[] | null>;
    unpackPackets(buf: unknown, lens: unknown): DataView[] | null;
    lmFileParts(packets: DataView[], spec: unknown, side?: RsStored | null): string[];
    lmFilePartsCooperative(packets: readonly DataView[], frozenSpecJson: string, policy?: RsExportSlicePolicy | (() => boolean)): Promise<string[]>;
    parseLmText(text: string): RsParsedFile;
    parseLmTextAsync(text: string, optsOrCurrent?: RsParseAsyncOpts): Promise<RsParsedFile>;
    fileSpec(spec: unknown, side?: RsStored | null): unknown[];
    importError(e: unknown): void;
    buildEntry(o: RsEntryIn): { meta: object, data: RsData };
    libPut(meta: unknown, data: RsData): Promise<RsRecord>;
    libList(): Promise<RsRecord[]>;
    libGet(id: string): Promise<{ meta?: RsRecord | null, data?: RsData }>;
    libDelete(id: string): Promise<void>;
    libUpdateMeta(meta: unknown, fields?: readonly string[]): Promise<void>;
    libError(e: unknown): void;
    importError(e: unknown): void;
    saveMemory(key: string): Promise<void> | undefined;
    /* #264 DCE-09d: a Save or Export of a game freed from memory since its row was drawn: said, library and bar drawn again */
    recGone(): void;
    importFile(file: File | null | undefined): void;
    materialize(meta: RsRecord, data: RsData): string | null;
    parseTags(text: unknown): string[];
    sortRecords(list: RsRecord[], how: string): RsRecord[];
    searchRecords(list: RsRecord[], q: string): RsRecord[];
    setProto(v: string): void;
    recProto(r: RsRec | null): string;
    applyFx(): void;
    saveOpt(): void;
    overlayClear(): void;
    overlayOn(): void;
    cancelPendingSelection(): void;
    /* a recording's library entry id ('' none), a save running (the core reads ._lmLib / ._lmSaving) */
    libId(a: RsRecording | null | undefined): string;
    isSaving(a: RsRecording | null | undefined): boolean;
    forgetLib(id: string): void;
    backToGame(): void;
    /* the Match history list (ogario.v4.js _lmMatchHistoryPaint) and the stats file's download state */
    paintGames(host: HTMLElement): void;
    analyticsFailed(): boolean;
    analyticsRetry(): void;
    hasPendingProto?(): boolean;
}
/* window.LMDirector (modules/director.js): the spectator director. The camera code reads it every
 * frame (render/render-frame.js, world/ws-aim-auth.js): enabled, and the point its camera looks at
 * (local coordinates; null: it leaves the camera alone). _pure: its pure helpers (the tests); the
 * window's controls come once its UI has run (developers/tests/probes/probes.d.ts adds the ones the
 * probes call) */
interface LmDirectorApi {
    _pure: object;
    enabled: boolean;
    camPoint: (LM?: LmConnection | null) => { x: number; y: number } | null;
    boards?: LmBoardSource;
}
/* window.LMMusicFx (#243, modules/musicfx.js): active (something to draw: drawHelpers calls draw then),
 * draw (render-2d-guides.js), receive (app-ppv7.js readAgileCommand, command 17 of a verified sender), the
 * radio's start / stop (the panel and the switch), mount (the panel, app-menu-build.js); stats, _pure and
 * _test for the checks (developers/tests/settings.js, the browser run) */
interface LmMusicFxApi {
    active: boolean;
    draw(dr: DrawRender2D): void;
    receive(owner: LmTeamMate, payload: string, senderPid: number, gen: number, roomSeq: number): boolean;
    start(): boolean;
    stop(): void;
    mount(): void;
    state(): string;
    stats(): Record<string, unknown>;
    _pure: Record<string, unknown>;
    _test: Record<string, unknown>;
}
/* window.LMObsStats (#124): the stand-in of engine/core/loader/feature-loaders.js (open() loads
 * modules/obs-stats.js and opens its panel), then the API that file puts in its place (developers/tests/settings.js
 * reads _pure and _test) */
interface LmObsStatsApi {
    open(): void;
    start?: () => boolean;
    stop?: (why?: string) => void;
    clear?: () => void;
    running?: () => boolean;
    status?: () => string;
    _pure?: object;
    _test?: object;
}
/* window.LMThemeWorkshop:the stand-in of engine/core/loader/feature-loaders.js (open and toggle load
 * modules/themeworkshop.js and run the action), then the API that file puts in its place: its window
 * actions, which feature-loaders.js runs by name, and settle() (themeworkshop.js only: ends a theme
 * preview, true when one ran) */
interface LmThemeWorkshopApi {
    [action: string]: (...args: never[]) => unknown;
    open(): void;
    toggle(): void;
    settle?: (gameplayReplaced?: boolean) => boolean;
    cleanThemeView?: <T extends LmThemeValues>(theme: T) => T;
}
/* window.LegendJSON (settings/settings-ui.js): a Legend settings file being imported (parsed JSON) */
interface LmLegendJSON {
    legendSettings?: Record<string, unknown> | null;
    [section: string]: unknown;
}
/* a popup of the config popup queue (ui/popup-queue.js enqueueAgarConfigPopup): its order, the
 * enqueue options it keeps (open, onClose) and, once shown, finish / requestClose */
interface LmConfigPopupQueued {
    id: string;
    sequence: number;
    popupId: unknown;
    stateId: unknown;
    priority: number;
    showImmediately: boolean;
    configuredPriority?: boolean;
    rawPriority?: unknown;
    dedupeKey: string;
    metadata?: unknown;
    open: (done: (reason?: string, payload?: unknown) => boolean, entry: LmConfigPopupQueued) => unknown;
    onClose?: ((reason: string, payload: unknown, entry: LmConfigPopupQueued) => unknown) | null;
    finish?: ((reason?: string, payload?: unknown) => boolean) | null;
    requestClose?: ((reason?: string) => unknown) | null;
    _finished?: boolean;
}
/* ui/popup-queue.js _lmResolveConfigPopupPriority: a popup's priority from agar.io's config (configured:
 * found there; raw: the config entry) or from the caller */
interface LmConfigPopupPriority {
    priority: number;
    showImmediately: boolean;
    configured: boolean;
    popupId: unknown;
    stateId: unknown;
    raw: unknown;
}
/* window.LMAgarTool (modules/agartool.js): the AgarTool team relay */
interface LmAgarToolApi {
    sync(): void;
    chatPeer(id: string, nick: string): number;
    /* true when the line went to the relay (echoed: it was sent to the game chat too) */
    sendChat(text: string | null | undefined, echoed?: boolean): boolean;
    status(): { on: boolean; open: boolean; ready: boolean; id: string; room: string; members: number };
    /* the inner parts, for the tests */
    _test?: object;
}
/* modules/team-frames.js: a player of AgarTool or Agarbot.ovh whose frame is looked for. x, y: its
 * place in world units of its own frame (centred); vx, vy: the votes on its frame against our raw one
 * (-5..5, verified from 2 or -2); calT: when (Date.now()) it was last checked */
/* vx, vy: the votes, calT: the last calibration, calGen: the game connection (_lmOriGen) the votes belong to,
 * calK / calG: the newest local packet counted (the matched cells' updateTime, the ghost list's ghostCellsTime),
 * refKey: the sender's last ghost list used (its stamp and ghosts; kept across game connections) (team-frames.js) */
interface LmTeamFrameVoter { nick: string; x: number; y: number; mass: number; alive: boolean; hasPos: boolean; vx?: number; vy?: number; calT?: number; calGen?: number; calK?: number; calG?: number; refKey?: string;
    /* twinId: the id of the team list row that already shows this player (twinOf), twinFar: since when their places part,
     * twinKey: #255 R04 its claim on that row (network prefix and row id; one player of a network per row) */
    twinId?: string | number | null; twinFar?: number; twinKey?: string | null }
/* the ffa block of an Agarbot.ovh position: our place over the border's size and our ghosts ([x, y, mass]) the same way */
interface LmTeamFrameRef { x: number; y: number; stamp?: number; reference?: number[][]; referenceAge?: number }
/* window.LMTeamFrames (modules/team-frames.js): lines up the AgarTool and Agarbot.ovh players' frames with ours */
interface LmTeamFramesApi {
    /* the votes of the alive players of a list from the cells and ghosts we see; true when one changed */
    calibrate(list: Iterable<LmTeamFrameVoter>, now: number): boolean;
    /* the votes from the player's own ghost list (Agarbot.ovh ffa.reference; ffa: its block, stamp and referenceAge);
     * true when they changed */
    alignByReference(p: LmTeamFrameVoter, ref: unknown, ffa?: unknown): boolean;
    /* the frame a network gets our place in: the one of its biggest verified player */
    updateFrame(net: string, list: Iterable<LmTeamFrameVoter>, now: number): void;
    /* a player's place (world units, its frame) in our current frame, centred: into out */
    toLocal(p: LmTeamFrameVoter, x: number, y: number, out: number[]): number[];
    /* our place (centred, our current frame) in world units of a network's frame ('raw': our raw frame): into out */
    fromLocal(net: string, x: number, y: number, out: number[]): number[];
    /* Agarbot.ovh's ffa block for our place; the ghosts only when their list is newer than lastStamp */
    reference(x: number, y: number, lastStamp: number): LmTeamFrameRef | null;
    verified(p: LmTeamFrameVoter): boolean;
    /* our place as sent to a network (its units) with our nick, kept a few seconds */
    noteOwn(net: string, nick: string, x: number, y: number, now: number): void;
    /* a player the network gave back is our own echo: our nick at a place we sent it lately */
    isOwn(net: string, nick: string, x: number, y: number, now: number): boolean;
    /* the team list row of another network (id not starting with a skip prefix) that is the same player: its name
     * and, when both places are known, a place near in one of the four orientations */
    twinOf(p: LmTeamFrameVoter, list: ArrayLike<LmTeamMate>, skip: string[], now: number): LmTeamMate | null;
    reset(net?: string): void;
    /* a player's votes start again (AgarTool: it joined the room again) */
    forget(p: LmTeamFrameVoter): void;
    _test?: object;
}
/* an Agarbot.ovh player in our room (modules/ovh.js): t when its place last changed, seen when it was last listed */
interface LmOvhMember extends LmTeamFrameVoter { id: string; color: string; t: number; seen: number; lastTime: number | string | null; massUnknown?: boolean }
/* window.LMOvh (modules/ovh.js): the Agarbot.ovh team */
interface LmOvhApi {
    sync(): void;
    /* true when the line went to Agarbot.ovh (echoed: the relay or the game chat shows it already) */
    sendChat(text: string | null | undefined, echoed?: boolean): boolean;
    status(): { on: boolean; open: boolean; ready: boolean; id: string; room: string; members: number };
    /* the inner parts, for the tests */
    _test?: object;
}
/* window.LMWinStack (modules/winstack.js): the stacking order of the mod's windows. front: raise one;
 * escFor: whether Escape is the given window's to handle (it is the top one; the event marks it
 * taken); _core / _stack: the pure order and the tracked windows, for the tests */
interface LmWinStackApi {
    front(el: HTMLElement | null): void;
    escFor(el: HTMLElement | null, e?: Event & { _lmEscTaken?: boolean }): boolean;
    /* #233: whether the key press is the Hotkeys window's "Close window" key (hk-closeWindow, Escape by
     * default); plainEsc (DLM-R04): the Escape default only without Ctrl, Alt or Meta, a bound combination as
     * it is; closePress: one such press for the windows, sent by the command for a mouse or pad button */
    closeKey(e: (Event & { key?: string, keyCode?: number, which?: number, _lmCloseCmd?: boolean }) | null | undefined, plainEsc?: boolean): boolean;
    closePress(): void;
    /* #266 FX-UI-19: the close key while the menu is in front of windows: the windows come back in front (the press
     * is taken); asked first by the close route (modal-chrome.js) */
    menuEsc(e: KeyboardEvent): boolean;
    _core:{ order(bases: number[], keepTop: boolean): number[] };
    _stack(): HTMLElement[];
}
/* economy/challenges.js: how a challenge type is shown (its icon and texts) */
interface LmChallengePresentation { icon: string; title: string; subtitle: string }
/* economy/potions-help.js: the timing of the potions help animation (agar.io's values) and its skin */
interface LmPotionHelpAnimation {
    startingDelayInSecs?: number;
    waveDurationInSecs?: number;
    timeBetweenWaveAnimationsInSecs?: number;
    timeAfterGlowAnimationsInSecs?: number;
    timeAfterEatAnimationsInSecs?: number;
    skinToShowInPotionsHelpMenu?: string;
}
/* leagues/leagues-core.js getLeagueTierFromLevel: the league tier of a level (agar.io's config entry
 * and its visual league, raw / rawVisual, as read from the config) */
interface LmLeagueTierInfo {
    id?: unknown;
    configName?: unknown;
    name?: unknown;
    localeTag?: unknown;
    color?: unknown;
    gradient?: string;
    icon?: unknown;
    isTiered?: unknown;
    levelFrom?: unknown;
    levelTo?: unknown;
    spread?: unknown;
    topSize?: unknown;
    raw?: unknown;
    rawVisual?: unknown;
}
interface Window {
    /* set outside LMexpress/modules: the language pack texts (languages/*.js, Premadeletter*), the
     * menu labels and the live settings (engine/core/settings/map-settings.js textLanguage,
     * defaultmapsettings), the engine's bare-name globals (engine/core/app/video-skins.js _lmVol01,
     * engine/core/multibox/mb-camera-hud.js lmMyPosition, engine/core/ui/gui-context-chat.js
     * minimapCell), the browser (console, Translator, LanguageDetector, webkitSpeechRecognition), vendor
     * scripts (twemoji) and the page (joinGame, openvidmod, LMBotsEnabled, userCoins, userDna,
     * RecordPlayers, _lmShowChallenges) */
    _lmShowChallenges?: boolean;
    _lmVol01: (v: unknown) => number;
    console: Console;
    defaultmapsettings?: LmSettingsValues;
    joinGame?: (realmId: string) => void;
    LanguageDetector?: unknown;
    LMBotsEnabled?: boolean;
    lmMyPosition?: () => LmPlayerPoint | null;
    minimapCell?: new (id: string, nick: string, playerName: string, skin: string) => object;
    openvidmod?: () => void;
    RecordPlayers?: LmLeagueEntry[];
    textLanguage?: Record<string, string>;
    Translator?: unknown;
    twemoji?: { parse(el: Element, options?: { attributes?: () => Record<string, string> }): void };
    userCoins?: number;
    userDna?: number;
    webkitSpeechRecognition?: new () => unknown;
    Premadeletter109?: string;
    Premadeletter109a?: string;
    Premadeletter13?: string;
    Premadeletter14?: string;
    Premadeletter18?: string;
    Premadeletter19?: string;
    Premadeletter2?: string;
    Premadeletter20?: string;
    Premadeletter21?: string;
    Premadeletter22?: string;
    Premadeletter23?: string;
    Premadeletter26?: string;
    Premadeletter27?: string;
    Premadeletter29?: string;
    Premadeletter3: string;
    Premadeletter30?: string;
    Premadeletter31: string;
    Premadeletter32: string;
    Premadeletter36?: string;
    Premadeletter4: string;
    Premadeletter5?: string;
    Premadeletter6?: string;
    Premadeletter63?: string;
    Premadeletter66?: string;
    Premadeletter67?: string;
    /* engine/core/settings/map-settings.js (its top-level var): the player's profile */
    ogarcopythelb?: LmPlayerProfile;
    /* modules/accessibility.js */
    _lmA11yLoaded?: boolean;
    LMAccessibility?: LmAccessibilityApi;
    /* modules/admin/admin.js */
    _lmAdminLoaded?: boolean;
    AdminClanSymbol: string;
    administrationtools?: () => void;
    adminstuff?: () => void;
    banlistLM?: () => void;
    disconnect2min?: () => void;
    disconnectnow?: () => void;
    dosendadmincommand?: () => void;
    /* modules/admin/ban-system.js */
    _lmBanApplied?: boolean;
    _lmBanSystemLoaded?: boolean;
    AgarBannedUIDsAdded?: boolean;
    BannedUIDS?: () => void;
    /* modules/agartool.js */
    LMAgarTool?: LmAgarToolApi;
    /* modules/ovh.js */
    LMOvh?: LmOvhApi;
    /* modules/team-frames.js */
    LMTeamFrames?: LmTeamFramesApi;
    /* modules/analytics.js */
    _lmAnalyticsLoaded?: boolean;
    LMAnalytics?: LmAnalyticsApi;
    /* modules/leagues/legend-legacy.js (#259, loaded on demand) */
    LMLegendLegacy?: LmLegendLegacyApi;
    /* modules/auth/auth.js */
    _lmAuthModuleLoaded?: boolean;
    _lmExtendedMenuEnabled?: () => boolean;
    isFacebookAgarAccount?: () => boolean;
    /* modules/boot/boot-state.js */
    _lmBootStateLoaded?: boolean;
    _lmLaunchLink?: () => string | null;
    animatedserverchanged?: boolean;
    canvasbimg?: string;
    changeFrameWork?: () => void;
    changeFrameWorkStart?: () => void;
    checkedGameNames?: number;
    checkonlyfourtenth?: string | null;
    checkonlyonce?: string | null;
    checkonlytfourtheenth?: string | null;
    clickedname?: string;
    /* the chat command and its argument (also written by admin/admin.js, chat/chat-commands.js and
     * chat/chat-embeds.js: getParameterByName's value, null when the link has none) */
    commandMsg?: string | null;
    otherMsg?: string | null;
    currentIP?: string;
    currentToken?: string;
    detailed?: string;
    imgHref?: string | null;
    imgUrl?: string | null;
    lastIP?: string | null;
    leadbimg?: string;
    leadbtext?: string | null;
    LegendClanSymbol: string;
    LegendSettings?: string;
    LegendSettingsfirstclicked?: string;
    loadericon?: () => void;
    loadersettings?: () => void;
    minimapbckimg?: string;
    mode?: string;
    openthecommunication?: string;
    playerMsg?: string | null;
    previousMode?: string | null;
    /* the nick of the last game (also boot/event-bindings.js and ui/skin-changer.js: #nick's value) */
    previousnickname?: string | null;
    /* the launch link's game mode (m=), then #gamemode's value (server/auto-join.js,
     * server/server-search.js); null when none is chosen */
    realmode?: string | null;
    realmode2?: string;
    rotateminimap?: number;
    rotateminimapfirst?: number;
    semimodVersion?: string;
    seticon?: string;
    setmessagecom?: string;
    setscriptingcom?: string;
    setyt?: string;
    SHOSHOBtn?: string | null;
    showonceusers3?: number;
    showPlayer?: string | null;
    showToken?: string | null;
    teambimg?: string;
    teambtext?: string | null;
    timesdisconnected?: number;
    token?: string;
    usedonceSkin?: number;
    usercity?: string;
    usercountry?: string;
    userip?: string;
    /* modules/boot/dom-setup.js */
    _lmBootDomSetupLoaded?: boolean;
    legbgcolor?: string | undefined;
    legbgpic?: string | undefined;
    legmaincolor?: string | undefined;
    /* modules/boot/event-bindings.js */
    _lmBootEventBindingsLoaded?: boolean;
    CopyTkPwLb2?: string;
    searching?: boolean;
    /* modules/boot/init.js */
    _lmBootInitLoaded?: boolean;
    _lmImmediateStartupDone?: boolean;
    initializeLM?: (modVersion: string) => void;
    legendModFromWebsite?: boolean;
    LMstarted?: boolean;
    modVersion?: string;
    PanelImageSrc?: string | undefined;
    startLM?: (modVersion: string, loaderName?: string | undefined) => void;
    triggerLMbtns?: () => void;
    /* modules/boot/launch-params.js */
    privateSrv?: string;
    /* modules/boot/post-boot.js */
    _lmPostBootLoaded?: boolean;
    opengamepad?: () => void;
    /* modules/boot/premium.js */
    _lmBootPremiumLoaded?: boolean;
    _lmLegacyPremiumCheck?: (ls: Storage) => boolean;
    _lmLegacyPremiumToast?: (tries: number) => void;
    /* the premium licence (localStorage proLicenceUID, owned by boot/premium.js): null when none */
    proLicenceUID?: string | null;
    /* modules/boot/version.js */
    _lmBootVersionLoaded?: boolean;
    _lmxCompareVersions?: (a: unknown, b: unknown) => number;
    _lmxLoaderKind?: (modVersion: unknown, loaderName?: string | undefined) => string;
    _lmxOwnerLoader?: () => string;
    _lmxUpdateNotice?: (modVersion: unknown, loaderName?: string | undefined) => string;
    LMX_LATEST?: Record<string, string>;
    LMX_OWNER_SINCE?: string;
    LMX_UPDATE_URL?: Record<string, string>;
    /* modules/chat/chat-commands.js */
    _lmMsgCommandsLoaded?: boolean;
    dosendmsgcommand?: () => void;
    /* modules/chat/chat-embeds.js */
    _lmChatEmbedsLoaded?: boolean;
    _lmHostIs?: (value: string, re: RegExp) => boolean;
    _lmSafeChatUrl?: (value: unknown) => boolean;
    _lmYoutubeId?: (url: string) => string | null;
    /** the chat join link el is in (chat box or chat popup), else null (#146 LM-B15-R1) */
    lmChatJoinTarget?: (el: EventTarget | null) => Element | null;
    MsgCommands1?: (MSGCOMMANDS: string, MSGNICK: string, MSGEL: { length: number; remove(): unknown; } | null | undefined, trusted?: boolean | undefined) => void;
    MSGCOMMANDS2a?: string;
    MSGCOMMANDS3?: string;
    MSGCOMMANDSA?: string;
    MsgServCommandsreturner?: () => string;
    MsgServCommandsreturner2?: <T>(val: T) => T;
    targetingLeadclientX?: string;
    targetingLeadclientY?: string;
    /* modules/chat/chat-emphasis.js */
    _lmChatEmphasisLoaded?: boolean;
    setdiscwebhook1?: () => void;
    setdiscwebhook2?: () => void;
    /* modules/chat/chat-media.js */
    _lmChatDefaults?: Record<string, string>;
    _lmChatMediaLoaded?: boolean;
    /* modules/chat/chat-panel-toggles.js */
    _lmChatPanelTogglesLoaded?: boolean;
    changePhotoFun?: () => void;
    /* modules/deathrecap.js */
    _lmDeathRecapLoaded?: boolean;
    _lmDROn?: boolean;
    /* modules/musicfx.js (#243) */
    _lmMusicFxLoaded?: boolean;
    LMMusicFx?: LmMusicFxApi;
    /* modules/obs-stats.js; engine/core/loader/feature-loaders.js writes the stand-in it replaces */
    _lmObsStatsLoaded?: boolean;
    LMObsStats?: LmObsStatsApi;
    /* modules/director.js */
    _lmDirectorLoaded?: boolean;
    LMDirector?: LmDirectorApi;
    /* modules/discovery.js */
    _lmDiscoveryLoaded?: boolean;
    /* modules/dyinglight/dyinglight.js */
    _lmDyingLightModuleLoaded?: boolean;
    lmDyingLightScript?: () => Promise<LmDlSwitchApi>;
    lmDyingLightStartup?: () => void;
    /* modules/economy/challenges.js */
    _lmBuildDailyChallengesSection: (t: LmModalTheme) => HTMLDivElement | null;
    _lmChallengePresentation: Record<string, LmChallengePresentation>;
    _lmChallengesLoaded?: boolean;
    _lmFormatChallengeGoal: (type: string, goal: unknown) => string;
    _lmFormatChallengeValue: (type: string, value: string | number | null | undefined) => string;
    _lmGetChallengePresentation: (type: string | null | undefined) => LmChallengePresentation;
    showChallengesModal: () => void;
    /* modules/economy/economy-helpers.js */
    _formatLmEconomySeconds: (seconds: string | number | null | undefined) => string;
    _lmEconomyEscape: (value: unknown) => string;
    _lmEconomyHelpersLoaded?: boolean;
    _lmGetCurrencyBalance: (currencyId: unknown) => number;
    _lmSkipBrewTokenForSlot?: (slot: unknown, tokens?: Record<string, number> | null) => string;
    getHourlyBonusTimeLeftString?: () => string;
    getLivePotionSecondsRemaining: (potion: LmPotionTiming | null | undefined) => number | null;
    getLiveTimedEventSecondsRemaining: (eventId: string) => number | null;
    /* modules/economy/economy-panel.js */
    _lmEconomyPanelLoaded?: boolean;
    _lmEconomyPanelRefreshTimer?: number;
    /* engine/core/world/ws-aim-auth.js _lmDirCam: the Director camera failure was said */
    _lmDirCamWarned?: boolean;
    /* engine/core/app/app-menu-visibility.js (#253 A6-06): the menu's one 5 s clock */
    lmMenuClock?: LmMenuClockApi;
    _lmPotionBusy?: Record<number, number>;
    renderAgarEconomyPanel: (currentLevel?: unknown) => boolean | void;
    /* modules/economy/potions-help.js */
    _lmPotionsHelpLoaded?: boolean;
    AgarPotionHelpAnimationConfig?: LmPotionHelpAnimation;
    showPotionsHelpModal?: (activeTabName?: string | undefined) => void;
    /* modules/economy/rewards.js */
    _lmClaimWasReady?: boolean;
    _lmGetRewardPresentation: (productId: string) => { icon: string; label: string; color: string };
    /* product id -> its icon, label key (the reward language pack) and colour */
    _lmRewardPresentation: Record<string, { icon: string; labelKey: string; color: string }>;
    _lmRewardsModuleLoaded?: boolean;
    _lmUpdateClaimLabel: (force: boolean) => void;
    claimAllRewardsAndGifts?: () => void;
    /* modules/gamepad-ui.js */
    _lmGamepadUILoaded?: boolean;
    /* modules/hudeditor-ui.js */
    LMHudEditorUI: HeUi;
    /* modules/hudeditor.js */
    _lmHudEditorLoaded?: boolean;
    /* modules/hudhelpers.js */
    _lmHudHelpersLoaded?: boolean;
    /* modules/i18n/chat-translation.js */
    _lmChatTranslationLoaded?: boolean;
    _lmTrGet?: (src: string, dst: string) => Promise<{ translate(text: string): Promise<string> } | null>;
    doMainTranslation?: (targetNode: Element, bb: string, msgNode?: Element | undefined) => void;
    findUserLang?: () => void;
    startTranslating?: (_lmTry?: number | undefined) => void;
    /* modules/i18n/i18n-bridge.js */
    _lmI18nBridgeLoaded?: boolean;
    _lmxLanguageOptions?: () => string;
    changeModLanguage?: (fromUser?: unknown) => void;
    languagemodfun?: () => void;
    /* modules/lab.js */
    _lmLabLoaded?: boolean;
    /* modules/leagues/leagues-core.js */
    _captureLeagueCurrentUserIdentity: (data: LmLeagueResponse | null | undefined) => LmLeagueIdentity | null | undefined;
    _escapeLeagueHtmlText: (value: unknown) => string;
    _getLeagueEntryIdentityId: (entry: unknown) => string;
    _getLeagueEntryIdentityName: (entry: LmLeagueEntry | null | undefined) => string;
    _isLeagueCurrentUser: (entry: LmLeagueEntry | null | undefined, currentUserName: unknown, isOfficialEntry: unknown) => boolean;
    /* null until My League resolved it (also engine/core/agar-config/agar-auth.js and
     * engine/core/world/ws-client.js: null after an account or domain reset) */
    _leagueCurrentUserIdentity?: LmLeagueIdentity | null;
    _lmLeaguesCoreLoaded?: boolean;
    _normalizeLeagueAvatarUrl: (value: unknown) => string;
    _normalizeLeagueCountryCode: (value: unknown) => string;
    _normalizeLeagueIdentityId: (value: unknown) => string;
    _normalizeLeagueIdentityName: (value: unknown) => string;
    _resolveOfficialLeaguePrizeData: (tabType: unknown, response: LmLeagueResponse | null | undefined) => LmLeaguePrizeData;
    currentLeagueTab?: number;
    getLeagueTierFromLevel: (level: unknown) => LmLeagueTierInfo;
    /* #227: the confirmed account's ids / key, its identity, the one board projection, the shared row HTML,
     * the league stylesheet and the one validated prize schedule */
    _leagueAccountIds: () => string[];
    _leagueAccountKey: () => string;
    _currentLeagueIdentity: () => LmLeagueIdentity | null;
    _projectLeagueBoard: (rows: unknown) => LmLeagueBoard;
    _leagueRowsHtml: (board: LmLeagueBoard) => string;
    _ensureLeagueCSS: () => void;
    _normalizeLeaguePrizeSchedule: (raw: unknown) => LmLeaguePrizeSchedule;
    _leaguePrizePodiumHtml: (rows: LmLeaguePrizeRow[]) => string;
    _leagueCurrencyHtml: (currency: string) => string;
    /* modules/leagues/leagues-modal.js */
    _hasRenderableCurrentLeagueRows: (rows: ArrayLike<LmLeagueEntry | null> | null | undefined) => boolean;
    _hasUsableCurrentLeaguesCache: () => boolean;
    _lastWeekModalToken?: number;
    _lastWeekTimeoutTimer?: null | number;
    _leaguesModalToken?: number;
    _leaguesNoDataMessage: (message: string) => string;
    /* idle, loading, success, failure, timeout, received (#227 R08, as _lastWeekRequestState) */
    _leaguesRequestState?: string;
    _leaguesTimeoutTimer?: null | number;
    _lmLastLeaguesRequestAt: number;
    _lmLeaguesModalLoaded?: boolean;
    _lmLeaguesPending?: Record<number, number>;
    _lmLeaguesResetTimer?: null | number;
    /* onSent(sent, sentAt): once, when the request went out (or the one in flight is reused) or could not be sent */
    _lmSendLeaguesRequest: (requestType: number, onSent?: (sent: boolean, sentAt: number) => void) => number;
    _hasUsableLastWeekCache: () => boolean;
    closeLeaguesModal?: () => void;
    _openLeagueDialog: (overlay: HTMLElement, onClose?: () => void) => (why?: string) => void;
    _renderCurrentLeaguesRequestState: (icon: string, message: string, withRetry?: boolean | undefined) => void;
    _startCurrentLeaguesRequest: () => void;
    renderLeaguesContent: (tabType: number | undefined, data: LmLeagueResponse | null | undefined) => void;
    showLeaguesModal?: () => void;
    switchLeagueTab: (tabType: unknown) => void;
    /* modules/leagues/leagues-views.js */
    _lastWeekLeagueTab?: number;
    _lmLeaguesViewsLoaded?: boolean;
    _renderLastWeekContent: (data: LmLeagueResponse | null | undefined) => void;
    _renderLastWeekNoResults: () => void;
    /* #227 R01/R04: the Last week window's status line (failKey: the note when no rows are shown yet) and
     * its request state (loading, success, failure, timeout; #227 R08 received: a checked snapshot came but could not
     * be confirmed as the request's answer, shown as received, not as a failure) */
    _renderLastWeekStatus: (failKey?: string) => void;
    _lastWeekRequestState?: string;
    _switchLeaguesInfoTab: (tab: string) => void;
    /* modules/notifications.js */
    _lmNotificationsLoaded?: boolean;
    /* modules/plugins.js */
    _lmPluginsLoaded?: boolean;
    _lmUsGate?: (slot: number, src: string, quiet?: boolean) => boolean;
    _lmUsOnSlotErase?: (slot: number) => void;
    _lmUsOnSlotResult?: (slot: number, ok: boolean, gen?: number) => void;
    _lmUsSetFetchState?: (slot: number, state: 'loading' | 'error' | '') => void;
    /* modules/practice.js */
    _lmPracticeLoaded?: boolean;
    /* modules/profile/boost-dropdown.js */
    _lmBoostDropdownLoaded?: boolean;
    initBoostDropdown?: (force?: boolean | undefined) => void;
    /* modules/profile/profile-stats.js */
    _lmProfileStatsLoaded?: boolean;
    showUserStatsModal?: (stats: LmProfileUserStats | null | undefined) => void;
    /* modules/profile/profile-sync.js */
    _lmFriendsBtnRevealBound?: boolean;
    _lmProfileSyncLoaded?: boolean;
    _requestedLeagueTab?: number;
    syncProfileTabUI?: (skipEconomy?: boolean) => void;
    /* modules/profile/promo-banner.js */
    _lmPromoBannerLoaded?: boolean;
    claimPromoBannerReward?: () => void;
    currentPromoToken?: string;
    parseRewardToken?: (href: string) => string;
    renderPromoRewardBanner?: () => void;
    /* modules/replaystudio.js */
    _lmReplayStudioLoaded?: boolean;
    LMReplayStudio?: LmReplayStudioApi;
    _lmReplayCineCam?: { x: number; y: number; zoom: number } | null;
    _lmRpAt: number;
    _lmRpSess: number;
    /* modules/server/agar-versions.js */
    _lmAddAgarVersion?: (version: string) => void;
    _lmAgarVersionsLoaded?: boolean;
    agarversionDestinationFound?: boolean;
    /* the agar.io library versions by their place in the list ('0', '1' ...); absent until
     * AgarVersionDestinations has run */
    agarversionDestinations?: Record<string, string>;
    AgarVersionDestinations?: () => void;
    /* modules/server/auto-join.js */
    _lmAutoJoinLoaded?: boolean;
    _lmRoomCopyLink?: () => boolean;
    _lmRoomShareFor?: () => string;
    currentIPopened?: boolean;
    joinPLAYERonstart?: () => void;
    joinreplayURLonstart?: () => void;
    joinROOMonstart?: () => void;
    joinSERVERfindinfo?: (waitForReady?: boolean) => void;
    joinSIPonstart?: () => void;
    /* modules/server/server-search.js */
    _lmSelectHasValue: (sel: string, value: unknown) => boolean;
    _lmServerSearchLoaded?: boolean;
    adres?: (info: unknown, thismode?: string | null | undefined, thisregion?: string | null | undefined) => void;
    connectto?: (message2: string, origin?: "lm-launch" | undefined) => void;
    connectto1a?: (message2: string) => void;
    connectto2?: (message3: string) => void;
    connectto3?: (message4: string) => void;
    joinpartyfromconnect?: (thismode?: string | undefined) => string;
    LegendModServerConnect?: () => void;
    LMserverbox?: () => void;
    realmodereturnfromStart?: () => string | null;
    searchHandler?: (str: string) => void;
    timerId?: number;
    urlIpWhenOpened?: () => void;
    /* modules/server/snez-api.js */
    _lmSnezApiLoaded?: boolean;
    /* modules/server/snez-relay.js */
    _lmPresenceSkinURL?: () => string;
    _lmSnezRelayLoaded?: boolean;
    appendSafeSnezLog?: (record: LmSnezRecord | null) => void;
    client2?: LmSnezClient;
    getSNEZServers?: (ifcalled?: string | undefined, term?: string | undefined) => LmSnezClient;
    normalizeSnezText?: (value: string | null | undefined, maxLength: number) => string;
    parseSnezPlayerRecord?: (player: unknown) => LmSnezRecord | null;
    parseSnezServer?: (serverValue: string | null | undefined) => { token: string; region: string; mode: string; } | null;
    showonceusers3returner?: (v: unknown) => unknown;
    SNEZServers?: () => void;
    /* modules/settings/cloud-settings.js */
    _lmCloudConfirmedScripts: Record<string, string>;
    _lmCloudSettingsLoaded?: boolean;
    IdfromLegendmod?: () => void;
    /* modules/settings/settings-io.js */
    _lmSettingsIOLoaded?: boolean;
    parseLegendJSONAPI?: (obj: Record<string, unknown>) => Record<string, unknown>;
    saveLegendJSONAPI?: () => boolean | undefined;
    /* modules/settings/settings-ui.js */
    _lmSettingsUILoaded?: boolean;
    LegendJSON?: LmLegendJSON;
    LegendSettingsfirst?: () => void;
    LegendSettingsfirstAPI?: (LegendJSON: unknown, switcheryLegendSwitch: { isChecked?(): boolean } | undefined) => object | undefined;
    LegendSettingsImport?: (switcheryLegendSwitch2: { isChecked?(): boolean; } | undefined, current?: () => boolean) => void;
    switcheryLegendSwitch?: { isChecked?(): boolean } | undefined;
    switcheryLegendSwitch2?: { isChecked?(): boolean } | undefined;
    /* modules/skins/animated-skins.js */
    _lmAnimatedSkinsLoaded?: boolean;
    /* modules/skins/gif-skins.js */
    _lmGifSkinsLoaded?: boolean;
    /* modules/skins/skin-utils.js */
    _lmSkinUtilsLoaded?: boolean;
    /* modules/smalltools.js */
    LMSmallTools?: typeof LMSmallTools;
    _lmSmallToolsLoaded?: boolean;
    /* modules/social/friends.js */
    _friendsModalListener?: null | ((e: CustomEvent<unknown>) => void);
    _lmFriendsLoaded?: boolean;
    _refreshFriendsList?: () => void;
    _renderFriendsList?: (data: unknown) => void;
    _spectacteFriend?: (realmId: string) => void;
    showFriendsModal?: () => void;
    /* modules/theme/hud-bg.js */
    _lmHudBgLoaded?: boolean;
    lmHudBgImage?: (sel: string, url: string) => void;
    lmHudBgSaved?: (key: string) => string;
    /* modules/theme/modal-chrome.js */
    _lmEnsureModalCSS?: () => void;
    _lmModalChromeLoaded?: boolean;
    _lmRestoreWhenPurchaseSettled: (purchaseId: unknown, restore: () => void) => void;
    /* modules/theme/theme-data.js */
    _lmThemeDataLoaded?: boolean;
    LM_THEME_ORIGINS?: string[];
    lmThemeData: () => Record<string, string>; /* theme-data.js themeData: the theme a theme link carries (key -> value) */
    /* modules/theme/theme-sync.js */
    _lmSyncThemeVars?: () => void;
    _lmThemeSyncLoaded?: boolean;
    lmThemeChanged?: () => void;
    lmThemeSendToModalIframes?: (sel: string) => void;
    /* modules/theme/ui-kit.js */
    _lmUiKitLoaded?: boolean;
    lmUiAccent?: () => void;
    lmUiKit?: () => void;
    /* modules/themeworkshop.js */
    _lmThemeWorkshopLoaded?: boolean;
    /* modules/themeworkshop.js; engine/core/loader/feature-loaders.js writes the stand-in it replaces
     * (unset until one has run: the readers check it) */
    get LMThemeWorkshop(): LmThemeWorkshopApi;
    set LMThemeWorkshop(v: Record<string, unknown>);
    /* modules/ui/button-hover.js */
    _lmBlueBtnsLoaded?: boolean;
    bluebtns?: () => void;
    /* modules/ui/mini-scripts.js */
    _lmMiniScriptsLoaded?: boolean;
    /* modules/ui/copy-tools.js */
    _lmCopyToolsLoaded?: boolean;
    ContinueEditGameNames?: () => void;
    StartEditGameNames?: () => void;
    StopEditGameNames?: () => void;
    /* modules/ui/effects.js */
    _lmEffectsLoaded?: boolean;
    openbleedmod?: () => void;
    openrotatingmod?: () => void;
    preventcanvasimagecrash?: () => void;
    settrolling?: () => void;
    /* modules/ui/hud-fixes.js */
    _lmHudFixesLoaded?: boolean;
    /* modules/ui/hud-logs.js */
    _lmHudLogsLoaded?: boolean;
    appendLog?: (message: unknown) => void;
    appendLog2?: (message: unknown, message2?: unknown) => void;
    appendLog3?: (message: unknown, message2?: unknown, message3?: unknown, message4?: unknown) => void;
    appendLog4?: (message: unknown, message2?: unknown) => void;
    bumpLog?: () => void;
    newsubmit?: () => void;
    /* modules/ui/leaderboard-skins.js */
    _lmLeaderboardLoaded?: boolean;
    fakeSkinReport?: (nick: string) => LmFakeReportResult;
    SkinBtnsPut?: () => void;
    /* modules/ui/menu.js */
    _lmMenuLoaded?: boolean;
    hideMenu?: () => void;
    hideSearchHud?: () => void;
    showMenu2?: () => void;
    showSearchHud?: () => void;
    /* modules/ui/panel-toggles.js */
    _lmPanelTogglesLoaded?: boolean;
    NoseticonReturn?: () => string;
    NosetMsgComReturn?: () => string;
    NosetScriptingComReturn?: () => string;
    NosetytReturn?: () => string;
    seticonfunction?: () => void;
    setmessagecomfunction?: () => void;
    setscriptingfunction?: () => void;
    setytfunction?: () => void;
    YesseticonReturn?: () => string;
    YessetMsgComReturn?: () => string;
    YessetScriptingComReturn?: () => string;
    YessetytReturn?: () => string;
    /* modules/ui/popup-queue.js */
    _lmConfigPopupActive?: LmConfigPopupQueued | null;
    _lmConfigPopupMutationScheduled?: boolean;
    /* the watch of the windows while a popup waits (#266 FX-UI-21: LM.ui.watchOverlays; disconnect() ends it) */
    _lmConfigPopupObserver?: { disconnect(): void } | null;
    /* the popups waiting their turn (set when the file loads, kept when it was set before) */
    _lmConfigPopupQueue: LmConfigPopupQueued[];
    _lmConfigPopupSequence: number;
    _lmDispatchConfigPopupEvent: (eventName: string, detail: unknown) => void;
    _lmEnsureConfigPopupObserver: () => void;
    _lmFindConfigPopupByDedupeKey: (dedupeKey: unknown) => LmConfigPopupQueued | null;
    _lmPopupQueueLoaded?: boolean;
    _lmPumpConfigPopupQueue: () => boolean;
    _lmResolveConfigPopupPriority: (popupId: unknown, stateId: unknown, explicitPriority: unknown, explicitShowImmediately: unknown) => LmConfigPopupPriority;
    _lmSortConfigPopupQueue: () => void;
    _lmStopConfigPopupObserverIfIdle: () => void;
    /* modules/ui/promo.js */
    _lmPromoLoaded?: boolean;
    lmPromoCentre?: (sel: string) => void;
    /* modules/ui/skin-changer.js */
    _lmSkinChangerLoaded?: boolean;
    BeforeReportFakesSkin?: () => void;
    exitSkinChanger?: () => void;
    ogarioplayfalse?: () => boolean;
    OpenSkinChanger?: () => void;
    OthersSkinChanger?: () => void;
    prevnamereturner?: () => string;
    ReportFakesSkin?: () => void;
    /* modules/ui/visual-config.js */
    _lmVisualConfigLoaded?: boolean;
    applyAgarVisualConfiguration?: () => boolean;
    /* modules/userscripts/userscripts.js */
    _lmsnE?: (k: string, v?: unknown) => string;
    _lmsnT?: (k: string, v?: unknown) => string;
    _lmUsAsk: Record<number, boolean>;
    _lmUsDefaultName?: (n: number) => string;
    _lmUserscriptEnabled?: (n: number) => boolean;
    _lmUserscriptSetEnabled?: (n: number, on: boolean) => void;
    _lmUserscriptsLoaded?: boolean;
    _lmUsGateRun?: (n: number, e: { isTrigger?: boolean; _lmWaited?: boolean; _lmFetchGen?: number } | undefined, run: () => void) => void;
    _lmUsRan: Record<number, string>;
    _lmUsExecGen?: number;
    _lmUsExecSlot?: { slot: number; gen: number } | null;
    _lmUsCancelFetch?: (slot: number) => void;
    _lmUsFetch?: LmSlotFetchApi;
    _lmUsDraftRev?: Record<number, number>;
    _lmUsSyncDraftRev?: (slot: number) => number;
    _lmUsAcceptFetchedDraft?: (slot: number, code: string) => void;
    _setupUserscripts?: () => void;
    closeuserscripts?: () => void;
    datatooltipfix?: () => void;
    erasescripter?: () => void;
    userscriptpages?: () => void;
    /* modules/utils/_namespace.js */
    _lmNamespaceLoaded?: boolean;
    /* modules/utils/clipboard.js */
    _lmBoardHtml?: (id: string) => string;
    _lmClipboardLoaded?: boolean;
    copy?: (text: string) => boolean;
    copyToClipboard?: (element: string | Element) => boolean;
    copyToClipboardAll?: () => boolean;
    /* modules/utils/css-color.js */
    _lmCssColor?: (c: unknown) => string;
    _lmCssColorLoaded?: boolean;
    _lmxCssUrl?: (u: unknown) => string;
    /* modules/utils/html-escape.js */
    _lmEscapeHtmlLoaded?: boolean;
    /* modules/utils/inject.js */
    _lmInjectLoaded?: boolean;
    /* modules/utils/object.js */
    _lmObjectUtilsLoaded?: boolean;
    isEquivalent?: (a: Record<string, unknown>, b: Record<string, unknown>) => boolean;
    isObject?: (val: unknown) => boolean;
    joint?: (a: LmUtilsJointConstructor[]) => LmUtilsJoint;
    /* modules/voice/voice-chat.js */
    _lmvoE?: (k: string, v?: unknown) => string;
    _lmVoiceChatLoaded?: boolean;
    _lmVoiceRoomLoaded?: boolean;
    _lmvoT?: (k: string, v?: unknown) => string;
    SpeechRecognition?: (new () => unknown) | undefined;
    voiceStarted?: null | boolean;
    /* modules/winstack.js */
    _lmWinStackLoaded?: boolean;
    LMWinStack?: LmWinStackApi;
}

/* WF-3: the window names LMexpress/modules write that engine/core/{app,rooms} read (LMWinStack is
 * declared above with modules/winstack.js) */
/* window.LMNotifications (modules/notifications.js): the Notification centre and the sound mixer;
 * showAlways shows a toast even when its category is muted (app/app-chat-upload.js passes its own
 * arguments object on, which apply takes as an array-like) */
interface LmNotifyShowAlways {
    (type: LmToastType, message: unknown, title?: unknown, options?: unknown): unknown;
    apply(thisArg: unknown, args: IArguments): unknown;
}
type LmNotifyAudio = (HTMLMediaElement & { _lmDuckL?: boolean }) | null | undefined;
interface LmNotificationsApi {
    record(type: string, message: unknown, title?: unknown): { id: number; t: number; ty: string; c: string; m: string } | null;
    showAlways: LmNotifyShowAlways;
    items(): Array<{ id: number; t: number; type: string; category: string; text: string }>;
    unread(): number;
    markAllRead(): void;
    clear(): void;
    open(): void;
    close(): void;
    toggle(): void;
    refresh(): void;
    isMuted(cat: string): boolean;
    setMuted(cat: string, on: unknown): void;
    reloadPrefs(): void;
    soundVolume(channel: string): number;
    duckPlayback(audio: LmNotifyAudio, channel: string, p?: Promise<void>): void;
    channelVolume(channel: string): number;
    videoVolume(base: number): number;
    play(audio: LmNotifyAudio, channel?: string, gain?: unknown): void;
    categories: string[];
}
interface Window {
    LMNotifications?: LmNotificationsApi;
}

/* ---- modules/practice-sim.js: the practice arena simulation (window.LMPracticeSim; practice.js
 * drives it, developers/tests/practice.js runs it in Node). Its types, moved here from the file so
 * a declaration of its API can name them. ---- */
/* the numeric settings (practice-sim.js FIELDS) */
type LmSimField = 'seed' | 'startMass' | 'oppMass' | 'bots' | 'difficulty' | 'viruses' | 'mapSize' | 'latency' | 'duration' | 'mergeSecs' | 'rounds';
type LmSimConfig = Record<LmSimField, number> & { exercise: string, splitMode: string, name: string, color: number[] };
type LmSimExerciseDef = { uses: Array<LmSimField | 'splitMode'>, defaults: Partial<LmSimConfig>, decay?: boolean };
type LmSimPoint = { x: number, y: number };
type LmSimCircle = { x: number, y: number, r: number };
/* a cell: k = K_PLAYER / K_FOOD / K_VIRUS / K_EJECT, o = owner's player index (-1 none);
 * src: the player that ejected it; _px/_py: last tick's position (set together, movePlayers) */
type LmSimCell = { id: number, k: number, o: number, x: number, y: number, m: number, r: number, bx: number, by: number, bd: number, born: number, mergeAt: number, fed: number, ldx: number, ldy: number, dead: boolean, pellet: boolean, color: number[] | null, name: string, src?: number, shot?: boolean, shooter?: number, _px?: number, _py?: number };
/* mode: 'bot' (thinks), 'dummy' / 'skittish' (driven by the exercise); drift: the exercise moves it */
type LmSimAi = { lvl: number, mode: string, hunt?: boolean, drift?: boolean | null, trigger?: number };
type LmSimPlayer = { idx: number, human: boolean, name: string, color: number[], cells: LmSimCell[], mx: number, my: number, splitQ: number, ejectQ: number, ejectCd: number, ai: LmSimAi | null, passive: boolean, shield: boolean, noLb: boolean, respawnAt: number, respawnMass: number, kills: number, splits: number, ejects: number, pops: number, think: number, wx: number, wy: number, splitCd: number, flee: number };
type LmSimBot = LmSimPlayer & { ai: LmSimAi };
/* the human's commands (decodeClient, tests); input() checks them */
type LmSimCmd = { t: 'move', x: number, y: number } | { t: 'split', n?: number } | { t: 'eject' } | { t: 'spawn' } | { t: 'spectate' };
/* an exercise's result(); finish() adds ticks, reason and peak (LmSimResult) */
type LmSimScore = { ok: boolean, score: number, lines: Array<Array<string | number>>, rounds?: Array<{ ok: boolean, ms: number, splits: number, delay: number, score?: number | undefined }> };
type LmSimResult = LmSimScore & { ticks: number, reason: string, peak: number };
/* the exercise's state (w.ex): the hooks the engine calls, plus each exercise's own fields */
type LmSimExBase = { clear?: LmSimCircle[], allowDeath?: boolean, onSplit?(w: LmSimWorld, p: LmSimPlayer, n: number): void, onEject?(w: LmSimWorld, p: LmSimPlayer, n: number): void, onFood?(w: LmSimWorld, A: LmSimCell, B: LmSimCell): void, onEjectEaten?(w: LmSimWorld, A: LmSimCell, B: LmSimCell): void, onPop?(w: LmSimWorld, A: LmSimCell, V: LmSimCell): void, onKill?(w: LmSimWorld, A: LmSimCell, B: LmSimCell): void, onShot?(w: LmSimWorld, V: LmSimCell, nv: LmSimCell): void, [key: string]: unknown };
type LmSimWorld = { cfg: LmSimConfig, rnd: () => number, tick: number, nextId: number, cells: LmSimCell[], players: LmSimPlayer[], half: number, inQ: Array<{ at: number, c: LmSimCmd }>, ev: { eats: number[], own: number[] }, foodN: number, virusN: number, foodMax: number, virusMax: number, over: boolean, result: LmSimResult | null, reason: string, ex: LmSimExBase, samples: number[], noSpawn: boolean, decay: boolean, latTicks: number, lastSample: number, peak: number, msg: string, grid?: Map<number, LmSimCell[]> };
type LmSimExercise = { setup(w: LmSimWorld): void, update(w: LmSimWorld): void, result(w: LmSimWorld): LmSimScore };
type LmSimSplitRound = { ok: boolean, ms: number, splits: number, delay: number, start: number, first: number, dist: number, score?: number };
/* cur: the round being played (null in the 'gap' phase); targetP.ai.trigger is set every round */
type LmSimSplitWorld = LmSimWorld & { ex: LmSimExBase & { round: number, phase: string, until: number, log: LmSimSplitRound[], cur: LmSimSplitRound | null, target: (LmSimCircle & { lo: number, hi: number }) | null, targetP: LmSimPlayer & { ai: LmSimAi & { trigger: number } } } };
type LmSimVirusRound = { ok: boolean, ms: number, ejects: number, start: number, selfPop: boolean, score?: number };
type LmSimVirusWorld = LmSimWorld & { ex: LmSimExBase & { round: number, phase: string, until: number, log: LmSimVirusRound[], cur: LmSimVirusRound | null, targetP: LmSimBot } };
type LmSimDodgeWorld = LmSimWorld & { ex: LmSimExBase & { goals: LmSimCircle[], next: number, pops: number, start: LmSimPoint, clear: LmSimCircle[], lastAt?: number } };
type LmSimPathWorld = LmSimWorld & { ex: LmSimExBase & { path: LmSimPoint[], total: number, eaten: number, dev: number, devN: number } };
type LmSimFeedWorld = LmSimWorld & { ex: LmSimExBase & { mate: LmSimBot, got: number, shots: number, moveAt: number } };
type LmSimMergeWorld = LmSimWorld & { ex: LmSimExBase & { ready: number, done: number } };
/* what the client was sent (encodeFrame); hw / hh: null until the first viewBox() */
type LmSimView = { known: Map<number, { x: number, y: number, s: number }>, started: boolean, lbAt: number, cx: number, cy: number, hw: number | null, hh: number | null };
/* a decoded update cell; type: undefined when flag 0x80 is missing (then type >= 0 is false) */
type LmSimDecodedCell = { id: number, x: number, y: number, size: number, color?: number[], skin?: string, name?: string, owner?: number, type: number, party?: string, virus: boolean, ejected: boolean, food: boolean };
type LmSimDecoded = { eats: number[][], cells: LmSimDecodedCell[], removes: number[], length?: number };
type LmSimBest = { s: number, t: number, ok: boolean, d: number, g: number[] };
type LmSimStore = { v: number, best: Record<string, LmSimBest>, hist: Array<{ k: string, s: number, t: number, ok: boolean, a?: true }> };

/* window.LMPracticeSim (modules/practice-sim.js): its API, on window once the file ran (module.exports
 * in Node). practice.js reads it through its own view (PrSim) and returns without it;
 * loader/feature-loaders.js tests createWorld and step after it loaded the file */
interface LmPracticeSimApi {
    TICK_MS: number;
    MAX_CELLS: number;
    EAT_RATIO: number;
    VIRUS_MASS: number;
    VIRUS_FEED: number;
    MIN_SPLIT: number;
    K_PLAYER: number;
    K_FOOD: number;
    K_VIRUS: number;
    K_EJECT: number;
    FIELDS: Record<LmSimField, { min: number; max: number; def: number }>;
    EXERCISES: Record<string, LmSimExerciseDef>;
    EX_IDS: string[];
    SPLIT_MODES: string[];
    SPLIT_NEED: Record<string, number>;
    rng(seed: number): () => number;
    radius(m: number): number;
    speedOf(r: number): number;
    sanitizeConfig(c: unknown): LmSimConfig;
    withDefaults(c: Record<string, unknown>, ex: string): LmSimConfig;
    bestKey(c: unknown): string;
    createWorld(cfg: unknown, opts?: { bare?: boolean; } | undefined): LmSimWorld;
    step(w: LmSimWorld): void;
    input(w: LmSimWorld, cmd: LmSimCmd | null | undefined): void;
    finish(w: LmSimWorld, reason?: string | undefined): void;
    human(w: LmSimWorld): LmSimPlayer;
    centre(p: LmSimPlayer): { x: number; y: number; m: number; } | null;
    addCell(w: LmSimWorld, kind: number, owner: LmSimPlayer | null, x: number, y: number, m: number, extra?: Record<string, unknown> | undefined): LmSimCell;
    newPlayer(w: LmSimWorld, opts: { human?: boolean; name?: string; color?: number[]; ai?: LmSimAi; passive?: boolean; shield?: boolean; noLb?: boolean; respawnMass?: number; }): LmSimPlayer;
    splitOnce(w: LmSimWorld, p: LmSimPlayer): number;
    ejectOnce(w: LmSimWorld, p: LmSimPlayer): number;
    popPieces(mass: number, cellsLeft: number, minMass: number): number[];
    mergeTicks(w: LmSimWorld, m: number): number;
    buildGrid(w: LmSimWorld): void;
    splitReach(mass: number, n: number, gap: number): number;
    scoreSplitRound(r: LmSimSplitRound | null | undefined, mode: string): number;
    distToPath(pts: LmSimPoint[], x: number, y: number): number;
    secs(w: LmSimWorld): number;
    createView(): LmSimView;
    encodeFrame(w: LmSimWorld, view: LmSimView): ArrayBuffer[];
    encodeBorder(w: LmSimWorld): ArrayBuffer;
    encodeClear(): ArrayBufferLike;
    encodeAddOwn(id: number): ArrayBuffer;
    encodeLeaderboard(w: LmSimWorld): ArrayBuffer;
    decodeUpdate(buf: ArrayBuffer): LmSimDecoded | null;
    decodeClient(buf: unknown): LmSimCmd | null;
    thinGhost(flat: number[]): number[];
    validateStore(o: unknown): LmSimStore;
    recordRun(store: LmSimStore | null | undefined, key: string, result: LmSimResult, samples: number[] | null | undefined, now: number, assisted?: boolean): { store: LmSimStore; best: boolean; prev: number | null; };
    ghostAt(g: number[] | null | undefined, tick: number): { x: number; y: number; m: number; } | null;
    emptyStore(): LmSimStore;
    hash(w: LmSimWorld): string;
}
interface Window {
    LMPracticeSim?: LmPracticeSimApi;
}
