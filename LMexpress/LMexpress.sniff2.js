/* LMexpress.sniff2.js — Thin loader for User Scripts, animated skins, and HUD fixes.
 *
 * Keeps public URL compatibility for play.html, userscripts, and extensions.
 * Code now lives in:
 *   - LMexpress/modules/skins/animated-skins.js
 *   - LMexpress/modules/userscripts/userscripts.js
 *   - LMexpress/modules/ui/hud-fixes.js
 */
(function () {
    'use strict';

    var MODULES = [
        ['skins/animated-skins.js',    '_lmAnimatedSkinsLoaded'],
        ['userscripts/userscripts.js', '_lmUserscriptsLoaded'],
        ['ui/hud-fixes.js',            '_lmHudFixesLoaded']
    ];

    var base = 'https://www.legendmod.ml/LMexpress/modules/';
    var ver = '';
    try {
        var cs = document.currentScript;
        if (cs && cs.src) {
            var q = cs.src.indexOf('?');
            base = (q >= 0 ? cs.src.slice(0, q) : cs.src).replace(/[^/]*$/, '') + 'modules/';
            ver = q >= 0 ? cs.src.slice(q) : '';
        }
    } catch (e) {}

    if (!ver && window.OgVer) ver = '?v=' + encodeURIComponent(String(window.OgVer));

    var head = document.head || document.documentElement;
    for (var i = 0; i < MODULES.length; i++) {
        if (window[MODULES[i][1]]) continue;
        var s = document.createElement('script');
        s.async = false;
        s.type = 'text/javascript';
        s.src = base + MODULES[i][0] + ver;
        head.appendChild(s);
    }
})();
