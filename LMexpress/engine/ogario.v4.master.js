// @ts-check
/* ogario.v4.master.js — Compatibility bootloader for the modular master/OAuth modules.
 *
 * The implementation is split by domain under LMexpress/engine/master/:
 *   1. master-config.js — CDN endpoints, EnvConfig, headers & GameConfiguration loader
 *   2. master-client.js — window.master REST API client (servers, regions, parties, tokens)
 *   3. master-oauth.js  — Facebook & Google GIS/GAPI authentication
 *
 * Static entrypoints (play.html, LMexpress/LMexpress.html) load those three modules
 * directly, making this bootloader a fast no-op when window._lmMasterBootReady is true.
 */
(function () {
    if (window._lmMasterBootReady) return;

    var base = 'https://www.legendmod.ml/LMexpress/engine/master/';
    var ver = window.OgVer ? '?v=' + window.OgVer : '';
    try {
        /* the page loads this file with an HTML <script>, never an SVG one */
        var cur = document.currentScript && /** @type {HTMLScriptElement} */ (document.currentScript).src;
        if (cur && /\/ogario\.v4\.master\.js(\?|$)/.test(cur)) {
            base = cur.replace(/\/ogario\.v4\.master\.js(\?.*)?$/, '/master/');
            if (!ver) {
                var q = cur.match(/\?.*$/);
                if (q) ver = q[0];
            }
        }
    } catch (e) { }

    var MODULES = [
        ['_lmMaster_config', 'master-config.js'],
        ['_lmMaster_client', 'master-client.js'],
        ['_lmMaster_oauth', 'master-oauth.js']
    ];

    var head = document.head || document.documentElement;
    for (var i = 0; i < MODULES.length; i++) {
        if (window[MODULES[i][0]]) continue;
        var s = document.createElement('script');
        s.src = base + MODULES[i][1] + ver;
        s.charset = 'utf-8';
        s.async = false;
        head.appendChild(s);
    }
})();
