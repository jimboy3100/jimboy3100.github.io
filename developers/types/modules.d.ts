/* Feature modules (LMexpress/modules/**, not director.js): the page globals they use by bare name
 * or on window, and the shared surfaces they talk through. Referenced from lm-globals.d.ts.
 *   LMEvents  engine/core/boot/lib-guard.js (developers/LMEvents.md): typed once here
 *   window.LM utils/_namespace.js (LmModules in lm-globals.d.ts) */

/* ------------------------------------------------------------------ LMEvents */
/* where an event comes from (lib-guard.js context()) */
type LmEventContext = 'live' | 'practice' | 'replay';
/* every event's data: a frozen plain object; emit() adds context */
interface LmEventBase {
    readonly context: LmEventContext;
}
/* the multibox player events (playerAdded ... playerDisconnected) */
interface LmPlayerEvent extends LmEventBase {
    readonly slot: PlayerSlotId;
    readonly source: ConnectionId;
    readonly slotEpoch: number;
    readonly socketGeneration: ConnectionGeneration;
    readonly life: number;
    readonly role: 'main' | 'unit';
    readonly active: boolean;
    readonly living: boolean;
    readonly reason?: string;
}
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
    personalBest: LmEventBase & { readonly time: number; readonly mass: number; readonly msAlive: number; readonly massRecord: boolean; readonly timeRecord: boolean; readonly slot: number };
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
    settingsChange: LmEventBase & { readonly key: string; readonly value: unknown };
    dyingLightChange: LmEventBase & { readonly state: 'off' | 'loading' | 'on' | 'disabling'; readonly enabled: boolean; readonly generation: number };
}
type LmEventName = keyof LmEventMap;
/* on / off / once: one signature, so `var f = on ? E.on : E.off; f(name, fn)` checks */
type LmEventsListen = <K extends LmEventName>(name: K, fn: (data: LmEventMap[K]) => void) => LmEvents;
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
    readonly _lm: 1;
    readonly on: LmEventsListen;
    readonly off: LmEventsListen;
    readonly once: LmEventsListen;
    /* the engine's side: the data without context (emit adds it) */
    emit(name: LmEventName, data?: object): void;
    _has(name: LmEventName): boolean;
    readonly api: LmEventsApi;
}
interface Window {
    /* lib-guard.js, defined at boot before any module (non-configurable) */
    LMEvents: LmEvents;
}

/* ------------------------------------------------------------------ page globals used by bare name */
declare var $: any;                               /* vendor jQuery: untyped library (compatibility boundary) */
declare var application: Window['application'];   /* engine/core/boot/lib-guard.js (window.application) */
declare function _lmxT(k: string, v?: any): string;  /* modules/i18n/i18n-bridge.js; v: lmT's vars (any, as lmT) */
declare function _lmxE(k: string, v?: any): string;  /* modules/i18n/i18n-bridge.js (escaped _lmxT) */
declare function _lmEscHtml(value: unknown): string; /* modules/utils/html-escape.js */
declare function _lmOnLegendWebsite(): boolean;      /* modules/boot/boot-state.js */
declare function lmThemeEffective(): any;            /* engine/core/settings/theme-presets.js: a theme object, untyped like defaultSettings */
declare function populateLibConfig(): void;          /* modules/shop/deal-utils.js */
declare function PremiumUsers(): void;               /* modules/boot/premium.js */
declare function lmPromoChrome(sel: string): void;   /* modules/ui/promo.js (promoChrome) */
declare function postSNEZ(server: string, username: string, password: string, data: string): void;  /* modules/server/snez-api.js */
declare function getSNEZ(server: string, username: string, password: string, callback?: (xhr: XMLHttpRequest) => void): void; /* modules/server/snez-api.js */
declare var bannedUserUIDs: string[];                /* modules/admin/ban-system.js, ui/hud-fixes.js */
declare var AdminRights: number;                     /* modules/boot/boot-state.js (0), admin/admin.js (1) */
/* modules/boot/boot-state.js: localStorage 'languagemod', a language number as text ('1'..) or null; written by
 * untyped page scripts too (LanguagePackHandler.js) and compared loosely with numbers (i18n-bridge.js), so any */
declare var languagemod: any;
declare var userid: string | null;                   /* modules/boot/boot-state.js: localStorage 'userid' */
declare var Premadeletter113: string;                /* a language pack text set on window (languages/lm-i18n.js) */
/* LMexpress/utils/ProLicenceUsersTableJS.js: the premium licences by user id (server JSON) */
declare var ProLicenceUsersTable: { ProLicenceUsers?: Record<string, { reason: string; [key: string]: unknown }> } | undefined;
declare var Switchery: any;                          /* vendor/switchery.min.js: untyped library */

/* ------------------------------------------------------------------ shared module APIs */
/* window.LM.auth (modules/auth/auth.js). A type literal (not an interface), so a cast from
 * LmModules['auth'] (Record<string, unknown> | undefined) is allowed: `/** @type {LmAuthApi} *\/ (LM.auth)` */
type LmAuthApi = {
    /* application.user, else legendmod.user, else {} (untyped engine objects) */
    getAppUser(): any;
    getNormalizedUID(): string;
    isLoggedIn(): boolean;
    hasValidUID(): boolean;
    isFacebookAccount(): boolean;
    hasServerConnection(): boolean;
    /* false (and a toast) unless logged in with a valid UID */
    requireExtendedMenuAccess(): boolean;
};
/* modules/ui/effects.js preventcanvasimagecrash(): the original drawImage, kept on the prototype
 * before the zero-size guard replaces it (absent until the guard is installed) */
interface CanvasRenderingContext2D {
    _drawImage?: CanvasRenderingContext2D['drawImage'];
}
