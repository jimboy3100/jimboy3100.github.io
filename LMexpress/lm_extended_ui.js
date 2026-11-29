/* Legend Mod Extended Features UI Module Loader.
 *
 * Dynamically loads the modular Extended UI suite in strict dependency order
 * (HTML5 `async = false` downloads in parallel and executes sequentially).
 * Loaded after engine initialization by LMexpress/engine/ogario.v4.js.
 */
(function () {
    'use strict';
    if (window._lmExtendedUiInitDone) return;
    window._lmExtendedUiInitDone = true;

    var scriptSrc = (document.currentScript && document.currentScript.src) ||
        'https://www.legendmod.ml/LMexpress/lm_extended_ui.js';
    var qMatch = /(\?[^#]*)/.exec(scriptSrc);
    var query = qMatch ? qMatch[1] : (window.OgVer ? '?v=' + window.OgVer : '');
    var base = scriptSrc.replace(/\/[^\/?#]*(?:\?.*)?(?:#.*)?$/, '/');
    var target = document.body || document.head || document.documentElement;

    var MODULES = [
        'modules/utils/_namespace.js',
        'modules/utils/html-escape.js',
        'modules/auth/auth.js',
        'modules/theme/modal-chrome.js',
        'modules/store/promo-capture.js',
        'modules/ui/popup-queue.js',
        'modules/ui/visual-config.js',
        'modules/leagues/leagues-core.js',
        'modules/leagues/leagues-modal.js',
        'modules/leagues/leagues-views.js',
        'modules/social/friends.js',
        'modules/economy/potions-help.js',
        'modules/economy/economy-helpers.js',
        'modules/economy/rewards.js',
        'modules/economy/economy-panel.js',
        'modules/economy/challenges.js',
        'modules/store/daily-deals.js',
        'modules/store/shop-hub.js',
        'modules/store/potions-store.js',
        'modules/store/boost-store.js',
        'modules/profile/profile-stats.js',
        'modules/profile/promo-banner.js',
        'modules/profile/boost-dropdown.js',
        'modules/profile/profile-sync.js'
    ];

    for (var i = 0; i < MODULES.length; i++) {
        var s = document.createElement('script');
        s.type = 'text/javascript';
        s.charset = 'utf-8';
        s.async = false;
        s.src = base + MODULES[i] + query;
        target.appendChild(s);
    }
})();
