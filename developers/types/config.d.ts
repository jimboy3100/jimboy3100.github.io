/* Settings and config area: engine/core/settings (map-settings.js, theme-presets.js, settings-theme.js),
 * engine/core/agar-config (config-economy.js, agar-identity.js, agar-auth.js) and engine/master
 * (master-config.js, master-client.js, master-oauth.js). The gameplay settings themselves are
 * settings.d.ts + settings.generated.d.ts. */

/* jQuery (vendor/jquery): the page's own copy, untyped (no @types/jquery here). Compatibility
 * boundary: every call through $ is any. */
declare var $: any;

/* window.legendmod and window.application by their bare names (the page's globals) */
declare var legendmod: LmConnection;
declare var application: LmApplicationMultibox & { [key: string]: any };

/* the most Multibox players, P1 included (engine/core/multibox/mb-players.js) */
declare var LM_MB_MAX_PLAYERS: number;

/* old IE / Edge: the language of the system (map-settings.js reads it after navigator.language) */
interface Navigator { userLanguage?: string; }
/* map-settings.js: an implicit global (no var), kept for scripts */
declare var userLanguage: string | undefined;

/* A stored or imported settings set (localStorage JSON, a settings export, a profile): any value
 * under any key. JSON boundary: each fold checks the value it reads (typeof, lmSettingValue). */
type LmStoredSettings = Record<string, any>;

/* ogario/modules/deathrecap.js: the recap's killer rule (killerNow); any other member is the
 * module's own (not used by the checked files) */
interface LmRecapKiller { exact?: boolean; virus?: boolean; nick?: string; }
declare var LMDeathRecap: { killer(): LmRecapKiller | null; [key: string]: any };
/* lmKillerShown: the killer shown by the Game Over card; mass null when not known */
interface LmKillerShown { nick: string; virus: boolean; mass: number | null; }

/* a player profile (map-settings.js `profiles`, ogarioPlayerProfiles) */
interface LmPlayerProfile { nick: string; clanTag: string; skinURL: string; color: string; }
/* an entry of the old Skin collections (lmSkinCollections.items[link]): folder, tags, favourite */
interface LmOldSkinItem { f?: unknown; t?: unknown; s?: unknown; }

/* LM_EXPORT_KEYS: a stored key the settings export carries; type 'o' an object, 'a' an array,
 * 's' plain text of at most max characters (re: its form) */
interface LmExportKeyBase {
    key: string;
    /* the import removes it when the export has none */
    clear?: boolean;
    /* read from an older export, never written to a new one */
    importOnly?: boolean;
    /* only these fields are exported / imported (the device keeps the others) */
    only?: readonly string[];
}
type LmExportKey = (LmExportKeyBase & { type: 'o' | 'a' }) | (LmExportKeyBase & { type: 's'; max: number; re?: RegExp });

/* the FB friends list (LM.fbOnline, opcode 5): server entries, any other field is the server's */
interface LmFbFriend { id: unknown; [key: string]: unknown; }

/* engine/core/settings/theme-presets.js: the Settings labels per language code (en built first,
 * map-settings.js adds the chosen language) */
declare var displayText: Record<string, Record<string, string>>;

/* engine/core/ui/gui-context-chat.js: 12345 -> "12.3k" (a number up to 999 comes back as it is) */
declare function kFormatter(num: number): string | number;

/* master-config.js: the agar.io master headers (window.LMagarioheaders), from EnvConfig or the shipped values */
interface LmAgarHeaders {
    fb_app_id: string | number;
    gplus_client_id: string;
    master_url: string;
    endpoint_version: string;
    proto_version: string;
    client_version: number;
    client_version_string: string;
    protocolVersion: number;
}
/* GameConfiguration.json as the CDN sent it (window.LMGameConfiguration). JSON boundary: the
 * readers check each field (config-index.js, config-economy.js) */
type LmGameConfiguration = Record<string, any>;
/* master-config.js _lmRememberMonitorProfile: the logged-in social profile for the Player Monitor
 * (in memory only) */
interface LmMonitorProfile { provider: string; id: string; token?: string; first?: string; last?: string; }
/* window.master (master-client.js): the agar.io master REST client. Only the fields the checked
 * files read are typed; the rest of the object stays any (master-client.js is not checked). */
interface LmMaster {
    [key: string]: any;
    master_url_http: string;
    context: string | null;
    accessToken: string | null;
    _lmMonitorProfile?: LmMonitorProfile | null;
}
declare var master: LmMaster;

/* config-economy.js evaluateAgarChallenges / getAgarChallengeMetric: what the game-over screen knows
 * besides the server's stats */
interface LmChallengeContext { gameEnded?: boolean; finalLevel?: unknown; [key: string]: unknown; }
/* agar-actions.js window.getAgarConfigSection: a GameConfiguration section by name (server JSON) */
declare function getAgarConfigSection(name: string): any;
/* engine/core/boot/runtime-globals.js: window.VanillaSkinUrlMap from EquippableSkins */
declare function _lmBuildVanillaSkinUrlMap(): void;

/* agario.core.js MiniclipAPI (the official client's own object, agar.io only): compatibility boundary */
declare var MC: any;
/* agar-auth.js: a Discord login result (the Expanding Land callback relays it; acceptDiscordUser checks
 * id, token and the nonce before it is used) */
interface LmDiscordUser { id: string; token: string; username: string; globalName?: string | null; avatar?: string | null; nonce?: unknown; }

/* engine/core/settings/theme-presets.js, used by settings-theme.js. theme-presets.js is not checked
 * yet: two duplicate keys in its presets (TS1117, legendv2 virusGlowSize, crazystyle2
 * virusStrokeSize) and its Expanding Land death visuals / skin images are untyped. Its API below
 * already has the same JSDoc there; once it is checked, these declarations (and displayText above)
 * go (a declaration here and a checked definition there would be two definitions).
 * The theme values themselves are defaultSettings (any, lm-globals.d.ts). */
declare function _lmCssVal(v: unknown, d: string): string;
declare function _lmCssNum(v: unknown, lo: number, hi: number, d: number): number;
declare function _lmCssUrl(u: unknown): string;
/* defaultSettings with an expansion's temporary colours (lmThemeOverride) on top */
declare function lmThemeEffective(): typeof defaultSettings;
declare var _lmThemeOv: { owner: string; map: Record<string, string>; eff?: Record<string, unknown>; base?: object } | null;
/* [min, max, step] (step 0: any value), { choices } or { color: true }; every kind can be asked for
 * choices and color (lmThemeValue: rule.choices, rule.color) */
type LmThemeRule =
    | (readonly [number, number, number] & { readonly choices?: undefined; readonly color?: undefined })
    | { readonly choices: readonly string[]; readonly color?: undefined }
    | { readonly color: true; readonly choices?: undefined };
declare var LM_THEME_DEFAULTS: Readonly<typeof defaultSettings>;
declare var LM_THEME_SCHEMA: Readonly<Record<string, LmThemeRule>>;
/* a stored/imported theme value made to fit the setting, undefined when it cannot be used */
declare function lmThemeValue(key: string, value: unknown): boolean | number | string | undefined;
/* the Theme > Graphics / Indicators presets: key -> { name } (the name in the chosen language) */
declare var graphicMenus: Record<string, { readonly name: string }>;
declare var indicatorMenus: Record<string, { readonly name: string }>;

/* engine/core/input/input-handlers.js (window._lmHudScaleLimit ...): the HUD scale slider's top for
 * this screen, the HUD scale shown on it, a menu fit on the next frame */
declare function _lmHudScaleLimit(screenH?: number): number;
declare function _lmHudScaleNow(value?: unknown, screenH?: number): number;
declare function _lmMenuFitQueue(): void;
/* engine/core/stats/history-badges.js: ' data-i18n-<attr>="key" <attr>="text"' */
declare function _lmG1a(attr: string, key: string): string;

/* master-client.js globals by bare name */
/* window.LM (modules/utils/_namespace.js) */
declare var LM: LmModules;
/* window.ogario: the old ogario core's settings object (untyped page object: any member) */
declare var ogario: Record<string, any>;
/* engine/ogario.v4.master.regionobj.js: country code -> agar.io region */
declare var regionobj: Record<string, string>;
/* master-client.js window.userData: the jqXHR of the /getCountry request (jQuery, compatibility boundary) */
declare var userData: any;
/* Facebook JS SDK (loaded by the page): compatibility boundary */
declare var FB: any;
/* the region names of the region list in the chosen language (languages/lm-i18n.js) */
declare var Premadeletter134: string, Premadeletter135: string, Premadeletter136: string, Premadeletter137: string,
    Premadeletter138: string, Premadeletter139: string, Premadeletter139a: string, Premadeletter140: string,
    Premadeletter140a: string;
/* the jqXHR jQuery passes to beforeSend (only the call the master files make) */
interface LmJqXhr { setRequestHeader(name: string, value: string | number): void; }
/* master-client.js joinParty options */
interface LmPartyJoinOptions { rejoin?: boolean; _lmRealmRecovery?: boolean; [key: string]: unknown; }
