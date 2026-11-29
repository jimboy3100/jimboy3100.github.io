/* Legend Mod shared utilities namespace.
 * Loaded before all other LM modules. Provides window.LM as the shared
 * object for extracted helpers so every module and the frozen LMexpress.js
 * can reach the same canonical implementations.
 *
 * Convention: each sub-namespace is created lazily by its owning module;
 * _namespace.js only seeds the root so early code can rely on window.LM
 * existing. The load guard follows the same pattern as other ogario/modules.
 */
(function () {
    'use strict';
    if (window._lmNamespaceLoaded) return;
    window._lmNamespaceLoaded = true;

    var LM = window.LM = window.LM || {};

    /* Sub-namespace stubs — modules override these with richer objects. */
    LM.utils   = LM.utils   || {};
    LM.chat    = LM.chat    || {};
    LM.skins   = LM.skins   || {};
    LM.theme   = LM.theme   || {};
    LM.ui      = LM.ui      || {};
    LM.i18n    = LM.i18n    || {};
    LM.dl      = LM.dl      || {};
    LM.server   = LM.server   || {};
    LM.admin    = LM.admin    || {};
    LM.settings = LM.settings || {};
    LM.shop     = LM.shop     || {};

    /* Module version: bumped when any module file changes */
    LM.VERSION = '0.6.0';
})();
