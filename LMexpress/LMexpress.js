/* Legend Express v1.96 by Jimboy3100 (email:jimboy3100@hotmail.com)
 *
 * Thin bootloader for LMexpress/modules/.
 * Preserves synchronous window.init(modVersion, loaderName) contract required by
 * LMexpress.user.js, extension/content.js, and play.html.
 *
 * - On LMexpress.html, all modules are already loaded before this script; it runs
 *   LM.boot.runImmediateStartup() immediately.
 * - On play.html (no static module <script> tags), it synchronously exposes a queueing
 *   window.init(), loads the domain modules in strict dependency order (async = false),
 *   and boot/init.js completes startup + drains any queued init() call.
 */
(function () {
    'use strict';

    var MODULES = [
        'utils/_namespace.js',
        'utils/html-escape.js',
        'utils/clipboard.js',
        'utils/css-color.js',
        'utils/object.js',
        'utils/inject.js',
        'auth/auth.js',
        'i18n/i18n-bridge.js',
        'i18n/chat-translation.js',
        'boot/premium.js',
        'boot/boot-state.js',
        'boot/version.js',
        'skins/skin-utils.js',
        'theme/hud-bg.js',
        'theme/theme-data.js',
        'theme/theme-sync.js',
        'theme/ui-kit.js',
        'theme/modal-chrome.js',
        'dyinglight/dyinglight.js',
        'ui/menu.js',
        'ui/panel-toggles.js',
        'ui/leaderboard-skins.js',
        'ui/skin-changer.js',
        'ui/button-hover.js',
        'ui/promo.js',
        'ui/effects.js',
        'ui/copy-tools.js',
        'chat/chat-media.js',
        'chat/chat-panel-toggles.js',
        'chat/chat-commands.js',
        'chat/chat-emphasis.js',
        'chat/chat-embeds.js',
        'server/snez-api.js',
        'server/snez-relay.js',
        'server/server-search.js',
        'server/auto-join.js',
        'server/agar-versions.js',
        'ui/hud-logs.js',
        'settings/settings-io.js',
        'settings/settings-ui.js',
        'settings/cloud-settings.js',
        'admin/ban-system.js',
        'admin/admin.js',
        'shop/shop-loader.js',
        'boot/dom-setup.js',
        'boot/event-bindings.js',
        'boot/init.js'
    ];

    if (window._lmBootInitLoaded && window.LM && window.LM.boot && typeof window.LM.boot.runImmediateStartup === 'function') {
        window.LM.boot.runImmediateStartup();
        return;
    }

    if (window._lmExpressBooting) return;
    window._lmExpressBooting = true;
    window._lmBootLoaderQueued = true;

    if (typeof window.init !== 'function') {
        window.init = function (modVersion, loaderName) {
            window._lmPendingInitArgs = [modVersion, loaderName];
        };
    }

    var base = 'https://www.legendmod.ml/LMexpress/modules/';
    var ver = '';
    try {
        var cs = document.currentScript;
        if (!cs || !cs.src) {
            var scripts = document.scripts || [];
            for (var i = scripts.length - 1; i >= 0; i--) {
                if (/\/LMexpress\.js(?:[?#]|$)/i.test(scripts[i].src || '')) {
                    cs = scripts[i];
                    break;
                }
            }
        }
        if (cs && cs.src) {
            var u = new URL(cs.src, location.href);
            base = u.origin + u.pathname.replace(/[^/]*$/, '') + 'modules/';
            ver = u.search || '';
        }
    } catch (e) { }

    if (!ver && window.OgVer) ver = '?v=' + encodeURIComponent(String(window.OgVer));

    var host = document.head || document.documentElement || document.body;
    for (var m = 0; m < MODULES.length; m++) {
        var s = document.createElement('script');
        s.charset = 'utf-8';
        s.async = false;
        s.src = base + MODULES[m] + ver;
        host.appendChild(s);
    }
})();
