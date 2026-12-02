// @ts-check
/* agar-versions.js — Agar.io version history manager.
 *
 * Extracts: AgarVersionDestinations, _lmVerId, _lmVerMerge,
 * window._lmAddAgarVersion.
 *
 * Merges version lists from the LM settings server, the local versions.json
 * repo file, and agar.io's current version into a sorted dropdown.
 * Calls postSNEZ/getSNEZ which are global function declarations on window
 * from LMexpress.js.
 *
 * AgarVersionDestinations() is called from startLM() (frozen) — the frozen
 * file's internal call uses its own local scope copy. This module version lives
 * on LM.server.AgarVersionDestinations for other modules.
 */
(function () {
    'use strict';
    if (window._lmAgarVersionsLoaded) return;
    window._lmAgarVersionsLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM || (window.LM = {});
    LM.server = LM.server || {};

    /** @param {unknown} v */
    function _lmVerId(v: unknown) {
        var m = /^v(\d+)\/(\d+)\/$/.exec(String(v || ''));
        return m ? Number(m[1]) * 1e7 + Number(m[2]) : -1;
    }

    function AgarVersionDestinations() {
        window.agarversionDestinationFound = false;
        window.agarversionDestinations = { 0: window.agarversion };

        function refreshDropdown() {
            if (typeof populateLibConfig === 'function') populateLibConfig();
        }
        refreshDropdown();

        /* _lmVerServer: the stored versions map (server JSON); _lmVerRepo: versions.json */
        var /** @type {Record<string, unknown> | null} */ _lmVerServer: Record<string, unknown> | null = null, _lmVerServerStatus = 0, /** @type {unknown[]} */ _lmVerRepo: unknown[] = [], _lmVerPending = 2;

        function _lmVerMerge() {
            if (--_lmVerPending > 0) return;
            try {
                var /** @type {Record<string, boolean>} */ seen: Record<string, boolean> = {}, /** @type {string[]} */ versions: string[] = [];
                var add = /** @param {unknown} v */ function (v: unknown) {
                    if (typeof v === 'string' && _lmVerId(v) >= 0 && !seen[v]) {
                        seen[v] = true; versions.push(v);
                    }
                };
                /** @type {unknown[]} */
                var serverList: unknown[] = [];
                if (_lmVerServer) Object.keys(_lmVerServer).forEach(function (k) { serverList.push(/** @type {Record<string, unknown>} */ ((_lmVerServer) as Record<string, unknown>)[k]); });  /* checked just before */
                serverList.forEach(add);
                _lmVerRepo.forEach(add);
                add(window.agarversion);
                versions.sort(function (a, c) { return _lmVerId(a) - _lmVerId(c); });

                window.agarversionDestinations = {};
                versions.forEach(function (value, index) {
                    window.agarversionDestinations[index] = value;
                });

                var missing = versions.some(function (v) { return serverList.indexOf(v) === -1; });
                if (missing && ((_lmVerServerStatus === 200 && _lmVerServer) || _lmVerServerStatus === 404)) {
                    postSNEZ('https://api.legendmod.ml/lm-settings', 'LMConfigVersion', 'LMConfigVersionPass',
                        JSON.stringify(window.agarversionDestinations));
                }
                refreshDropdown();
            } catch (e) { }
        }

        try {
            getSNEZ("https://api.legendmod.ml/lm-settings", "LMConfigVersion", "LMConfigVersionPass", function (xhttp) {
                try {
                    _lmVerServerStatus = xhttp ? xhttp.status : 0;
                    if (xhttp && xhttp.status === 200 && xhttp.response) {
                        var parsed = JSON.parse(xhttp.response);
                        if (typeof parsed === 'object' && parsed !== null) _lmVerServer = parsed;
                    }
                } catch (e) { }
                _lmVerMerge();
            });
        } catch (e) { _lmVerMerge(); }

        try {
            var _lmVerXhr = new XMLHttpRequest();
            _lmVerXhr.open("GET", "https://www.legendmod.ml/agario/live/versions.json", true);
            _lmVerXhr.onload = function () {
                try {
                    var list = JSON.parse(_lmVerXhr.responseText);
                    if (Array.isArray(list)) _lmVerRepo = list;
                } catch (e) { }
                _lmVerMerge();
            };
            _lmVerXhr.onerror = function () { _lmVerMerge(); };
            _lmVerXhr.send();
        } catch (e) { _lmVerMerge(); }

        window._lmAddAgarVersion = /** @param {string} version */ function (version: string) {
            if (_lmVerPending > 0 || _lmVerId(version) < 0) return;
            var known = Object.keys(window.agarversionDestinations || {}).map(function (k) {
                return window.agarversionDestinations[k];
            });
            if (known.indexOf(version) !== -1) return;
            known.push(version);
            known.sort(function (a, c) { return _lmVerId(a) - _lmVerId(c); });
            window.agarversionDestinations = {};
            known.forEach(function (v, i) { window.agarversionDestinations[i] = v; });
            if ((_lmVerServerStatus === 200 && _lmVerServer) || _lmVerServerStatus === 404) {
                postSNEZ('https://api.legendmod.ml/lm-settings', 'LMConfigVersion', 'LMConfigVersionPass',
                    JSON.stringify(window.agarversionDestinations));
            }
            refreshDropdown();
        };
    }

    /* ---- Register on namespace ---- */
    LM.server.AgarVersionDestinations = AgarVersionDestinations;
    LM.server.verId = _lmVerId;

    /* Backward-compat window globals */
    if (typeof window.AgarVersionDestinations === 'undefined') {
        window.AgarVersionDestinations = AgarVersionDestinations;
    }
})();
