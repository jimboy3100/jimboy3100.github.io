/* legend.sniff2.js — Thin compatibility bootloader for old userscript installations.
 *
 * Keeps public URL compatibility (LMexpress/legend.sniff2.js).
 * Code now lives in:
 *   - LMexpress/modules/utils/_namespace.js
 *   - LMexpress/modules/admin/admin.js
 *   - LMexpress/modules/userscripts/userscripts.js
 *   - LMexpress/modules/ui/hud-fixes.js
 */
(function () {
    'use strict';
    if (window._lmLegendSniff2Loaded) return;
    window._lmLegendSniff2Loaded = true;

    var MODULES: [string, LmLoadFlag][] = [
        ['utils/_namespace.js',        '_lmNamespaceLoaded'],
        ['admin/admin.js',             '_lmAdminLoaded'],
        ['userscripts/userscripts.js', '_lmUserscriptsLoaded'],
        ['ui/hud-fixes.js',            '_lmHudFixesLoaded']
    ];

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
    var me = L.self(/\/legend\.sniff2\.js(?:[?#]|$)/i, 'https://www.legendmod.ml/LMexpress/legend.sniff2.js');
    var rootBase = me.dir;

    try {
        document.title = 'LM express'; // i18n-ok: page brand title
        var link = document.querySelector<HTMLLinkElement>("link[rel*='icon']") || document.createElement('link');
        link.type = 'image/x-icon';
        link.rel = 'shortcut icon';
        link.href = rootBase + 'assets/icons/icon32croped.ico.gif';
        (document.head || document.getElementsByTagName('head')[0] || document.documentElement).appendChild(link);
    } catch (e) {}

    var admin = L.add(rootBase + 'modules/', MODULES, me.ver)['admin/admin.js'];
    if (admin) {
        admin.onload = function () {
            if (typeof window.showstatsphp !== 'function' && typeof window.showstatsphp2 === 'function') {
                window.showstatsphp = window.showstatsphp2;
            }
        };
    }
    if (typeof window.showstatsphp !== 'function' && typeof window.showstatsphp2 === 'function') {
        window.showstatsphp = window.showstatsphp2;
    }
})();
