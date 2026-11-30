// @ts-check
/* Legend Mod shared utilities namespace.
 * Loaded before all other LM modules. Provides window.LM as the shared
 * object for extracted helpers and domain modules so every part of the
 * codebase stays modular, self-contained, and free of cross-file patches.
 *
 * Convention: each sub-namespace is created lazily by its owning module;
 * _namespace.js seeds the root so early code can rely on window.LM existing.
 * The load guard follows the same pattern across all modules.
 */
(function () {
    'use strict';
    if (window._lmNamespaceLoaded) return;
    window._lmNamespaceLoaded = true;

    /** @type {LmModules} */
    var LM = window.LM = window.LM || {};

    /* Sub-namespace stubs — domain modules enrich these. */
    LM.utils       = LM.utils       || {};
    LM.auth        = LM.auth        || {};
    LM.chat        = LM.chat        || {};
    LM.skins       = LM.skins       || {};
    LM.theme       = LM.theme       || {};
    LM.ui          = LM.ui          || {};
    LM.i18n        = LM.i18n        || {};
    LM.dl          = LM.dl          || {};
    LM.server      = LM.server      || {};
    LM.admin       = LM.admin       || {};
    LM.settings    = LM.settings    || {};
    LM.shop        = LM.shop        || {};
    LM.leagues     = LM.leagues     || {};
    LM.social      = LM.social      || {};
    LM.economy     = LM.economy     || {};
    LM.store       = LM.store       || {};
    LM.profile     = LM.profile     || {};
    LM.userscripts = LM.userscripts || {};
    LM.voice       = LM.voice       || {};
    LM.boot        = LM.boot        || {};

    /* Module version: bumped when module architecture evolves */
    LM.VERSION = '0.7.0';
})();
