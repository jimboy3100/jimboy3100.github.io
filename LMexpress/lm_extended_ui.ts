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

    /* lm-loader bootstrap (begin): the same block in every public loader (LMexpress.js,
     * LMexpress.sniff*.js, legend.sniff2.js, lm_extended_ui.js, engine/ogario.v4.js) and in
     * engine/core/loader/feature-loaders.js. Each of them can be the first Legend Mod file a page,
     * userscript or extension loads, so none can wait for a shared file: the first one to run
     * installs window._lmLoader, the others use it. developers/tests/loader-contract.js keeps
     * the copies identical. */
    var L = window._lmLoader || (window._lmLoader = {
        /* folder and ?query (none: ?v=OgVer) of the running loader: document.currentScript when
         * its file name matches re, else the last <script> that does, else dflt */
        self: function (re, dflt) {
            var src = dflt, cs = document.currentScript, all = document.scripts || [], i = all.length, u;
            if (cs && 'src' in cs && re.test(cs.src || ''))
                src = cs.src;
            else
                while (i--)
                    if (re.test(all[i].src || '')) {
                        src = all[i].src;
                        break;
                    }
            try {
                u = new URL(src, location.href);
            }
            catch (e) {
                u = new URL(dflt);
            }
            return { dir: u.origin + u.pathname.replace(/[^/]*$/, ''), ver: u.search || (window.OgVer ? '?v=' + encodeURIComponent(String(window.OgVer)) : '') };
        },
        /* one <script>; ordered ones (async = false) run in the order they were added */
        script: function (src, ordered, onload, onerror) {
            var s = document.createElement('script');
            s.charset = 'utf-8';
            s.async = !ordered;
            s.onload = onload || null;
            s.onerror = onerror || null;
            s.src = src;
            (document.head || document.documentElement).appendChild(s);
            return s;
        },
        /* ordered scripts base + path + ver for each path or [path, flag] (skipped while
         * window[flag] is set); returns the added ones by path */
        add: function (base, list, ver) {
            var out: Record<string, HTMLScriptElement> = {};
            for (var i = 0; i < list.length; i++) {
                var item = list[i], p = typeof item === 'string' ? item : item[0], f = typeof item === 'string' ? undefined : item[1];
                if (!(f && window[f]))
                    out[p] = this.script(base + p + ver, true);
            }
            return out;
        }
    });
    /* lm-loader bootstrap (end) */
    var me = L.self(/\/lm_extended_ui\.js(?:[?#]|$)/i, 'https://www.legendmod.ml/LMexpress/lm_extended_ui.js');

    var MODULES = [
        'modules/utils/_namespace.js',
        'modules/utils/html-escape.js',
        'modules/i18n/i18n-bridge.js',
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

    /* Extended UI is loaded after the engine; its optional failures must not block gameplay boot. */
    var added = L.add(me.dir, MODULES, me.ver);
    Object.keys(added).forEach(function (path) { added[path].setAttribute('data-optional', ''); });
})();
