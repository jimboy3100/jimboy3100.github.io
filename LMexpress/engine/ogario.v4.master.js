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

    /* lm-required-failure:begin */
    /** @param {string} path @param {boolean} [checkOnly] @returns {boolean} */
    function markRequiredFailure(path, checkOnly) {
        var curBoot = window.LM && window.LM.boot, bs = window._lmBootStatus;
        if (checkOnly && !(curBoot && (curBoot.requiredFailed || curBoot.initState === 'failed')) &&
            !(bs && (bs.stage === 'failed' || bs.stage === 'stalled' || (bs.failed || 0) > 0 || (bs.executionFailed || 0) > 0))) return false;
        /** @type {LmModules} */
        var LM = window.LM = window.LM || {};
        /** @type {LmBoot} */
        var boot = LM.boot = LM.boot || {};
        if (path && !boot.requiredFailed) boot.requiredFailed = path;
        boot.initState = 'failed';
        if (!boot.initError) boot.initError = path ? ('Required module failed to load: ' + path) : ('Page boot failure: ' + ((bs && (bs.reason || bs.stage)) || 'failed'));
        if (window.init && window.init._lmStub) window.init._lmStubFailed = true;
        return true;
    }
    /* lm-required-failure:end */

    /* Flags describe local script registration, not network/SDK readiness. */
    function masterReady() {
        return MODULES.every(function (m) { return window[m[0]] === true; });
    }
    function failed() {
        return markRequiredFailure('', true);
    }
    /** @param {string} path */
    function fail(path) {
        window._lmMasterBootReady = false;
        markRequiredFailure('master/' + path);
    }
    function publishReady() {
        var failNow = failed();
        window._lmMasterBootReady = !failNow && masterReady();
        if ((window._lmMasterBootReady || failNow) && window._lmStaticInitPending && typeof window.thelegendmodproject === 'function') window.thelegendmodproject();
    }
    publishReady();
    if (window._lmMasterBootReady || failed()) return;

    /* Only schedule an unrequested suffix. Never replay a known tag or repair a hole
     * behind a registered dependent. A previous instance owns its pending tags. */
    var scripts = document.scripts || [];
    for (var k = 0; k < scripts.length; k++) {
        if (scripts[k].hasAttribute('data-lm-master-pending')) return;
    }
    var first = -1;
    for (var fi = 0; fi < MODULES.length; fi++) {
        if (window[MODULES[fi][0]] !== true) { first = fi; break; }
    }
    if (first < 0) return;
    for (var i = first; i < MODULES.length; i++) {
        var m = MODULES[i];
        if (window[m[0]] === true) { fail(MODULES[first][1]); return; }
        for (var j = 0; j < scripts.length; j++) {
            var pathname;
            try { pathname = new URL(scripts[j].src, location.href).pathname; }
            catch (e) { continue; }
            if (pathname.endsWith('/LMexpress/engine/master/' + m[1])) {
                fail(m[1]);
                return;
            }
        }
    }

    var head = document.head || document.documentElement;
    /** @param {string} flag @param {string} path */
    function enqueue(flag, path) {
        var s = document.createElement('script');
        s.src = base + path + ver;
        s.charset = 'utf-8';
        s.async = false;
        s.setAttribute('data-lm-master-pending', '');
        /** @param {Event} e */
        function done(e) {
            s.removeEventListener('load', done);
            s.removeEventListener('error', done);
            s.removeAttribute('data-lm-master-pending');
            if (e.type === 'error' || window[flag] !== true) fail(path);
            publishReady();
        }
        s.addEventListener('load', done);
        s.addEventListener('error', done);
        head.appendChild(s);
    }
    for (var n = first; n < MODULES.length; n++) enqueue(MODULES[n][0], MODULES[n][1]);
})();
