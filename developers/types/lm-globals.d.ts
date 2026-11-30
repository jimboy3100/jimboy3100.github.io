/* Globals of the Legend Mod page for the type check (node developers/tools/typecheck.js). The mod
 * keeps its state on window under many names, so window takes any property. Globals a checked file
 * uses by their bare name are declared here with the file that defines them. */
interface Window {
    [key: string]: any;
}
declare var defaultSettings: any;                 /* engine/core/settings/settings-theme.js */
declare var toastr: any;                          /* vendor/toastr.min.js */
declare function lmT(key: string, vars?: any): string;                   /* languages/lm-i18n.js */
declare function _lmG1e(s: any): string;                                 /* engine/core/stats/history-badges.js */
declare function _lmG1tag(tagKey: string, key: string, vars?: any): string; /* engine/core/stats/history-badges.js */
declare function _initGameConfigSections(gc: any): any;                  /* engine/core/agar-config/config-economy.js */
