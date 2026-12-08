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

    /* the version strings ("v<major>/<build>/") of the lists, each once, oldest first */
    function mergeVersions(lists: readonly (readonly unknown[])[]): string[] {
        var /** @type {Record<string, boolean>} */ seen: Record<string, boolean> = {}, /** @type {string[]} */ versions: string[] = [];
        lists.forEach(function (list) {
            list.forEach(function (v: unknown) {
                if (typeof v === 'string' && _lmVerId(v) >= 0 && !seen[v]) {
                    seen[v] = true; versions.push(v);
                }
            });
        });
        versions.sort(function (a, c) { return _lmVerId(a) - _lmVerId(c); });
        return versions;
    }

    /* The two version lists, each answered on its own: onServer gets the stored LMConfigVersion record of
     * api.legendmod.ml (null when missing or unreadable) and the answer's status (0: no answer), onRepo the
     * versions.json array at repoUrl (null when missing or unreadable). Also used by the Skin Rotator page.
     * Each request ends after 10 s as unanswered (status 0, null): the merge waits for both, and one that never
     * answered left the version list (and every version added later) unmerged for the session. */
    function requestVersionLists(repoUrl: string, onServer: (record: Record<string, unknown> | null, status: number) => void,
        onRepo: (list: unknown[] | null) => void): void {
        var LIST_MS = 10000;
        try {
            getSNEZ("https://api.legendmod.ml/lm-settings", "LMConfigVersion", "LMConfigVersionPass", function (xhttp) {
                var status = 0, /** @type {Record<string, unknown> | null} */ record: Record<string, unknown> | null = null;
                try {
                    status = xhttp ? xhttp.status : 0;
                    if (xhttp && xhttp.status === 200 && xhttp.response) {
                        var parsed = JSON.parse(xhttp.response);
                        if (typeof parsed === 'object' && parsed !== null) record = parsed;
                    }
                } catch (e) { }
                onServer(record, status);
            }, LIST_MS);
        } catch (e) { onServer(null, 0); }

        try {
            var _lmVerXhr = new XMLHttpRequest();
            _lmVerXhr.open("GET", repoUrl, true);
            _lmVerXhr.timeout = LIST_MS;
            _lmVerXhr.ontimeout = function () { onRepo(null); };
            _lmVerXhr.onload = function () {
                var /** @type {unknown[] | null} */ repo: unknown[] | null = null;
                try {
                    var list = JSON.parse(_lmVerXhr.responseText);
                    if (Array.isArray(list)) repo = list;
                } catch (e) { }
                onRepo(repo);
            };
            _lmVerXhr.onerror = function () { onRepo(null); };
            _lmVerXhr.send();
        } catch (e) { onRepo(null); }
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
                /** @type {unknown[]} */
                var serverList: unknown[] = [];
                if (_lmVerServer) Object.keys(_lmVerServer).forEach(function (k) { serverList.push(/** @type {Record<string, unknown>} */ ((_lmVerServer) as Record<string, unknown>)[k]); });  /* checked just before */
                var versions = mergeVersions([serverList, _lmVerRepo, [window.agarversion]]);

                var dests: Record<string, string> = window.agarversionDestinations = {};
                versions.forEach(function (value, index) {
                    dests[index] = value;
                });

                var missing = versions.some(function (v) { return serverList.indexOf(v) === -1; });
                if (missing && ((_lmVerServerStatus === 200 && _lmVerServer) || _lmVerServerStatus === 404)) {
                    postSNEZ('https://api.legendmod.ml/lm-settings', 'LMConfigVersion', 'LMConfigVersionPass',
                        JSON.stringify(window.agarversionDestinations));
                }
                refreshDropdown();
            } catch (e) { }
        }

        requestVersionLists("https://www.legendmod.ml/agario/live/versions.json", function (record, status) {
            _lmVerServerStatus = status;
            if (record) _lmVerServer = record;
            _lmVerMerge();
        }, function (list) {
            if (list) _lmVerRepo = list;
            _lmVerMerge();
        });

        window._lmAddAgarVersion = /** @param {string} version */ function (version: string) {
            if (_lmVerPending > 0 || _lmVerId(version) < 0) return;
            var cur = window.agarversionDestinations || {};
            var known = Object.keys(cur).map(function (k) {
                return cur[k];
            });
            if (known.indexOf(version) !== -1) return;
            known.push(version);
            known.sort(function (a, c) { return _lmVerId(a) - _lmVerId(c); });
            var next: Record<string, string> = window.agarversionDestinations = {};
            known.forEach(function (v, i) { next[i] = v; });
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
    LM.server.mergeVersions = mergeVersions;
    LM.server.requestVersionLists = requestVersionLists;

    /* Backward-compat window globals */
    if (typeof window.AgarVersionDestinations === 'undefined') {
        window.AgarVersionDestinations = AgarVersionDestinations;
    }
})();
