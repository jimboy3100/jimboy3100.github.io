/* Globals of the Legend Mod page for the type check (node developers/tools/typecheck.js). The mod
 * keeps its state on window under many names, so window takes any property (the compatibility
 * boundary); the ones with a domain contract below are typed. Globals a checked file uses by their
 * bare name are declared here with the file that defines them. One file per domain:
 *   ids.d.ts (CellId, ConnectionId, ProfileId, ConnectionGeneration, PlayerSlotId), coords.d.ts,
 *   connection.d.ts (window.legendmod's socket lifecycle), multibox.d.ts, settings.d.ts
 *   (+ settings.generated.d.ts), counters.d.ts (lmCounters), loader.d.ts (_lmLoader), mergetimer.d.ts, config.d.ts
 *   (settings, agar config and master files: jQuery, profiles, master headers). */
/// <reference path="ids.d.ts" />
/// <reference path="coords.d.ts" />
/// <reference path="connection.d.ts" />
/// <reference path="multibox.d.ts" />
/// <reference path="settings.generated.d.ts" />
/// <reference path="settings.d.ts" />
/// <reference path="counters.d.ts" />
/// <reference path="loader.d.ts" />
/// <reference path="mergetimer.d.ts" />
/// <reference path="config.d.ts" />
/* window.LM: the modules' namespace, seeded by modules/utils/_namespace.js (each module fills its
 * part); the page also keeps other UI fields on it (gameMode, user ...), so any other key stays any */
interface LmModules {
    [key: string]: any;
    utils?: Record<string, unknown>; auth?: Record<string, unknown>; chat?: Record<string, unknown>;
    skins?: Record<string, unknown>; theme?: Record<string, unknown>; ui?: Record<string, unknown>;
    i18n?: Record<string, unknown>; dl?: Record<string, unknown>; server?: Record<string, unknown>;
    admin?: Record<string, unknown>; settings?: Record<string, unknown>; shop?: Record<string, unknown>;
    leagues?: Record<string, unknown>; social?: Record<string, unknown>; economy?: Record<string, unknown>;
    store?: Record<string, unknown>; profile?: Record<string, unknown>; userscripts?: Record<string, unknown>;
    voice?: Record<string, unknown>; boot?: Record<string, unknown>;
    VERSION?: string;
}
interface Window {
    [key: string]: any;
    LM?: LmModules;                               /* LMexpress/modules/utils/_namespace.js */
    legendmod: LmConnection;                      /* engine/core/world/world-state.js + ws-client.js */
    application: LmApplicationMultibox & { [key: string]: any }; /* engine/core/app/app-core.js */
    lmMbPlayers: LmMbPlayers;                     /* engine/core/multibox/mb-players.js */
    /* null: the main player is the one you control (written by lmSetMbUnit only) */
    multiboxPlayerEnabled: number | null;
    lmCounters?: LmCounters;                      /* engine/core/world/profiler.js (absent before it loads) */
    _lmCountersStrict?: boolean;
    _lmLoader: LmLoader;                          /* the lm-loader bootstrap of every loader */
}
declare var defaultSettings: any;                 /* engine/core/settings/settings-theme.js */
declare var toastr: any;                          /* vendor/toastr.min.js */
declare function lmT(key: string, vars?: any): string;                   /* languages/lm-i18n.js */
declare function _lmG1e(s: any): string;                                 /* engine/core/stats/history-badges.js */
declare function _lmG1tag(tagKey: string, key: string, vars?: any): string; /* engine/core/stats/history-badges.js */
declare function _initGameConfigSections(gc: any): any;                  /* engine/core/agar-config/config-economy.js */
