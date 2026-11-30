/* LMexpress.sniff.js — Thin loader for early launch parameter & URL tracking.
 *
 * Keeps public URL compatibility for play.html, userscripts, and extensions.
 * Logic now lives in LMexpress/modules/boot/launch-params.js.
 */
(function () {
    'use strict';
    if (window._lmLaunchParamsLoaded) return;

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

    var s = document.createElement('script');
    s.async = false;
    s.type = 'text/javascript';
    s.src = base + 'boot/launch-params.js' + ver;
    (document.head || document.documentElement).appendChild(s);
})();
