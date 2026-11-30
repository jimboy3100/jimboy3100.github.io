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

    var MODULES = [
        ['utils/_namespace.js',        '_lmNamespaceLoaded'],
        ['admin/admin.js',             '_lmAdminLoaded'],
        ['userscripts/userscripts.js', '_lmUserscriptsLoaded'],
        ['ui/hud-fixes.js',            '_lmHudFixesLoaded']
    ];

    var rootBase = 'https://www.legendmod.ml/LMexpress/';
    var ver = '';
    try {
        var cs = document.currentScript;
        if (cs && cs.src) {
            var q = cs.src.indexOf('?');
            rootBase = (q >= 0 ? cs.src.slice(0, q) : cs.src).replace(/[^/]*$/, '');
            ver = q >= 0 ? cs.src.slice(q) : '';
        }
    } catch (e) {}

    if (!ver && window.OgVer) ver = '?v=' + encodeURIComponent(String(window.OgVer));

    try {
        document.title = 'LM express'; // i18n-ok: page brand title
        var link = document.querySelector("link[rel*='icon']") || document.createElement('link');
        link.type = 'image/x-icon';
        link.rel = 'shortcut icon';
        link.href = rootBase + 'assets/icons/icon32croped.ico.gif';
        (document.head || document.getElementsByTagName('head')[0] || document.documentElement).appendChild(link);
    } catch (e) {}

    var head = document.head || document.documentElement;
    for (var i = 0; i < MODULES.length; i++) {
        if (window[MODULES[i][1]]) continue;
        var s = document.createElement('script');
        s.async = false;
        s.type = 'text/javascript';
        s.src = rootBase + 'modules/' + MODULES[i][0] + ver;
        if (MODULES[i][0] === 'admin/admin.js') {
            s.onload = function () {
                if (typeof window.showstatsphp !== 'function' && typeof window.showstatsphp2 === 'function') {
                    window.showstatsphp = window.showstatsphp2;
                }
            };
        }
        head.appendChild(s);
    }
    if (typeof window.showstatsphp !== 'function' && typeof window.showstatsphp2 === 'function') {
        window.showstatsphp = window.showstatsphp2;
    }
})();
