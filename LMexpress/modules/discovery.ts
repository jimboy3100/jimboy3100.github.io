// @ts-check
/* Legend Mod "Discover features": removed (#218). Its cards are gone; every feature they showed has
 * its own place in the menu (Settings, Theme, Hotkeys, the quick menu, the Tools tab), and its two
 * entries without one, the Spectator Director and the Practice arena, are actions of the Mod Info
 * window (LMexpress/utils/legendhelper.js).
 *
 * This address stays a working classic script for scripts and loaders that still ask for it:
 * LMDiscovery.open() opens the Mod Info window (openhelper, engine/core/ui/team-panels.js). Its
 * stored state ('lmDiscover') is deleted by feature-loaders.js (_dropRetiredFeatureData).
 */
(/** @this {unknown} undefined (strict mode); window is used in a page */ function (this: unknown) {
    'use strict';
    var W = typeof window !== 'undefined' ? window : /** @type {Window} */ ((this) as typeof window);
    if (W._lmDiscoveryLoaded) return;
    W._lmDiscoveryLoaded = true;
    W.LMDiscovery = {
        open: function () { if (typeof W.openhelper === 'function') W.openhelper(); }
    };
})();
