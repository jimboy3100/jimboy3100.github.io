// @ts-check
/* cloud-settings.js — Cloud settings upload/download via LM account.
 *
 * Extracts: IdfromLegendmod, _lmCloudCode, _lmCloudPass, _lmCloudLogin,
 * _lmCloudRequest, _lmCloudNeedLogin, SNEZOgarUpload, _lmCloudSettingsFilter,
 * SNEZOgarDownload.
 *
 * All are called from button click handlers (HTML onclick), never from
 * startLM(). They reference postSNEZ/getSNEZ which are global function
 * declarations on window from LMexpress.js.
 */
(function () {
    'use strict';
    if (window._lmCloudSettingsLoaded) return;
    window._lmCloudSettingsLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM || (window.LM = {});
    LM.settings = LM.settings || {};

    function IdfromLegendmod() {
        var rawId = typeof $ === 'function' ? $("#UserProfileID2a").val() : '';
        if (typeof _lmOnLegendWebsite === 'function' && _lmOnLegendWebsite() && rawId != null && String(rawId) !== '') {
            window.userid = String(rawId);
            /* a full or blocked storage keeps it for this page only: it threw, and the cloud upload
             * and download (which need no storage) did nothing at all */
            window.lmUtil.lsSet("userid", window.userid);
        }
    }

    function _lmCloudCode() {
        return window.lmUtil.lsGet('lmCloudSyncCode') || '';
    }

    /** @param {string} code */
    function _lmCloudPass(code: string) {
        return code ? 'LMSettings:' + code : 'LMSettings';
    }

    /** @typedef {{ user: string, auth: string, session: string }} LmCloudLogin */
    /** @returns {LmCloudLogin | null} */
    type LmCloudLogin = { user: string, auth: string, session: string };
    /* #232 ARCH-R04: the login session, from the existing account owners (agar-auth.ts): the account reset epoch
     * (_clearAccountDomainRuntime: a logout or a crossing between account domains) and the logout generation
     * (_lwLoginRetryGeneration: every intended logout and every unexpected one of a session). A logout ends the
     * session's work even when the same account and token come back; a token refresh, a status or profile
     * callback or a login click (master.authGeneration) changes neither */
    function _lmCloudSession(): string {
        var lm = window.legendmod;
        return ((lm && lm._lmAccountResponseEpoch) || 0) + ':' + (window._lwLoginRetryGeneration || 0);
    }
    function _lmCloudLogin(): LmCloudLogin | null {
        var m = window.master;
        if (!m || !m.accessToken || (m.context !== 'google' && m.context !== 'facebook')) return null;
        var user = String(window.userid || '');
        if (m.context === 'google') {
            try {
                var part = String(m.accessToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
                var p: { sub?: unknown } | null = JSON.parse(atob(part + '==='.slice((part.length + 3) % 4)));
                if (p && p.sub) user = String(p.sub);
            } catch (e) { }
        }
        if (!user) return null;
        return { user: user, auth: m.context + ':' + m.accessToken, session: _lmCloudSession() };
    }

    /** @param {LmCloudLogin} original */
    function cloudLoginStillCurrent(original: LmCloudLogin) {
        var current = _lmCloudLogin();
        if (current && current.user === original.user && current.auth === original.auth && current.session === original.session) return true;
        toastr.warning(_lmxT('lmx.ex.cloudLoginChanged'));
        return false;
    }

    /* #232 ARCH-04: the deadline of a request of the settings buttons (the upload, the download and its
     * legacy copies, the clearing of the legacy copies after an upload): one whole export (some hundred kB
     * at most) over a slow phone connection; a request with no answer by then ends like a network error,
     * so no button's request waits for good. The Daily Challenges award copy (live-game.ts) gives its own. */
    var CLOUD_REQUEST_MS = 30000;
    /** @param {string} method @param {Record<string, string>} headers @param {string | null} body
     * @param {(x: XMLHttpRequest | null) => void} cb
     * @param {number} [timeoutMs] the deadline (default CLOUD_REQUEST_MS): after it cb gets null, like a
     *        network error. cb is called once: the answer, an error or the deadline, whichever comes first
     *        (a late answer calls nothing); cancel() (a newer download) ends the request without calling cb. */
    function _lmCloudRequest(method: string, headers: Record<string, string>, body: string | null, cb: (x: XMLHttpRequest | null) => void, timeoutMs?: number): LmCloudRequestHandle {
        var done = false, req: XMLHttpRequest | null = null;
        var once = function (x: XMLHttpRequest | null) { if (done) return; done = true; cb(x); };
        try {
            var x = new XMLHttpRequest();
            req = x;
            x.open(method, 'https://api.legendmod.ml/lm-settings', true);
            for (var h in headers) x.setRequestHeader(h, headers[h]);
            x.onload = function () { once(x); };
            x.onerror = function () { once(null); };
            x.onabort = function () { once(null); };
            x.timeout = timeoutMs && timeoutMs > 0 ? timeoutMs : CLOUD_REQUEST_MS;
            x.ontimeout = function () { once(null); };
            x.send(body == null ? null : body);
        } catch (e) { once(null); }
        return {
            cancel: function () {
                if (done) return;
                done = true;
                try { if (req) req.abort(); } catch (e) { }
            }
        };
    }

    /** @param {boolean} expired */
    function _lmCloudNeedLogin(expired: boolean) {
        toastr.warning(_lmxT(expired ? 'lmx.ex.cloudLoginExpired' : 'lmx.ex.cloudNeedLogin'));
    }

    function SNEZOgarUpload() {
        IdfromLegendmod();
        var login = _lmCloudLogin();
        if (!login) { _lmCloudNeedLogin(false); return; }
        // Confirm the exact snapshot before sending it. Local file/clipboard exports are unaffected.
        var snapshot = String($('#export-settings').val() || '');
        try {
            var parsed = JSON.parse(snapshot);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Object.keys(parsed).length) throw Error('Empty settings');
        } catch (e) {
            toastr.warning(_lmxT('lmx.ex.cloudUploadInvalid'));
            return;
        }
        if (!confirm(_lmxT('lmx.ex.cloudUploadConfirm')) || !cloudLoginStillCurrent(login)) return;
        var code = _lmCloudCode();
        _lmCloudRequest('POST',
            { username: login.user, 'lm-auth': login.auth },
            encodeURIComponent(snapshot),
            function (x) {
                // The original upload may already have reached the server. Do not start new writes
                // or report success for a different login after the response arrives.
                if (!cloudLoginStillCurrent(/** @type {LmCloudLogin} */ ((login) as LmCloudLogin))) return;
                if (!x) { toastr.error(_lmxT('lmx.ex.cloudUploadNetwork')); return; }
                if (x.status === 401) { _lmCloudNeedLogin(true); return; }
                if (x.status !== 200) { toastr.error(_lmxT('lmx.ex.cloudUploadFailed', [x.status])); return; }
                /* login: checked before the request (the closure loses the narrowing). The legacy copies are
                 * cleared through the same request (the same address and headers postSNEZ sent), so they end
                 * by the deadline too; their answer changes nothing */
                var user = /** @type {LmCloudLogin} */ ((login) as LmCloudLogin).user;
                var cleared = function () { };
                _lmCloudRequest('POST', { username: user, password: _lmCloudPass('') }, '{}', cleared);
                if (code) _lmCloudRequest('POST', { username: user, password: _lmCloudPass(code) }, '{}', cleared);
                toastr.info(_lmxT('lmx.ex.cloudSaved', [/** @type {LmCloudLogin} */ ((login) as LmCloudLogin).auth.indexOf('google:') === 0 ? 'Google' : 'Facebook']));
            }
        );
    }

    /** @param {string} text */
    function _lmCloudSettingsFilter(text: string) {
        // Consent is for this download, never a previous snapshot.
        window._lmCloudConfirmedScripts = {};
        var json: { legendSettings?: Record<string, unknown> | null } | null | undefined;
        try { json = JSON.parse(text); } catch (e) { return text; }
        var ls = json && json.legendSettings;
        if (!ls || typeof ls !== "object") return text;
        var keys = ["Userscript1", "Userscript2", "Userscript3", "Userscript4", "Userscript5",
            "Userscripttexture1", "Userscripttexture2", "Userscripttexture3", "Userscripttexture4", "Userscripttexture5",
            "discwebhook1", "discwebhook2"];
        var changed = [];
        for (var i = 0; i < keys.length; i++) {
            var v = ls[keys[i]];
            if (v === undefined || v === null || v === "" || v === "null") continue;
            /* a blocked storage reads as nothing stored (it threw out of the download's answer) */
            if (String(v) === String(window.lmUtil.lsGet(keys[i]))) continue;
            changed.push(keys[i]);
        }
        if (!changed.length) return text;
        if (confirm(_lmxT('lmx.ex.cloudScriptsAsk', [changed.join(", ")]))) {
            window._lmCloudConfirmedScripts = {};
            changed.forEach(function (k) { window._lmCloudConfirmedScripts[k] = String(ls![k]); });
            return text;
        }
        for (var j = 0; j < keys.length; j++) delete ls[keys[j]];
        return JSON.stringify(json, null, 4);
    }

    /* the latest download: an older one's answer (or its legacy fallback) arriving later imports
     * nothing and asks nothing (#146 LM-ORG-01); it imported over the newer one and cleared its consent */
    var _downloadGen = 0;
    /* #232 ARCH-04: ends the latest download's open request and its wait for an import; a newer download
     * calls it first, so the older one's work stops instead of only being ignored when it answers */
    var _downloadStop: (() => void) | null = null;

    function SNEZOgarDownload() {
        IdfromLegendmod();
        var login = _lmCloudLogin();
        if (!login) { _lmCloudNeedLogin(false); return; }
        if (_downloadStop) { var stopOld = _downloadStop; _downloadStop = null; stopOld(); }
        var gen = ++_downloadGen;
        var superseded = function () { return gen !== _downloadGen; };
        var open: LmCloudRequestHandle | null = null, unwait: (() => void) | null = null;
        _downloadStop = function () {
            if (open) open.cancel();
            open = null;
            if (unwait) unwait();
            unwait = null;
        };
        var empty = /** @param {XMLHttpRequest} x */ function (x: XMLHttpRequest) {
            var b = String(x.response || '').trim();
            return x.status === 404 || (x.status === 200 && (b === '' || b === '{}' || b === '%7B%7D'));
        };
        var apply = /** @param {XMLHttpRequest} x */ function (x: XMLHttpRequest) {
            open = null;
            /* the request and the account again before it waits, and again when the wait ends (below) */
            if (superseded() || !cloudLoginStillCurrent(/** @type {LmCloudLogin} */ ((login) as LmCloudLogin))) return;
            var S = LM.settings;
            if (S && typeof S.isImportPending === 'function' && S.isImportPending()) {
                /* an import is in its transaction (settings-ui.ts, its 100 ms timer): this download's consent
                 * and import wait for its end (afterImport: once it completed or was rolled back), not a 30 ms
                 * poll; the consent of that import is its own. A settings-ui without afterImport (never on the
                 * page: the two files load together): nothing imported */
                if (typeof S.afterImport !== 'function') { toastr.error(_lmxT('lmx.ex.cloudLoadFailed')); return; }
                unwait = S.afterImport(function () { unwait = null; apply(x); });
                return;
            }
            if (gen === _downloadGen) _downloadStop = null;
            var _decoded;
            try { _decoded = decodeURIComponent(x.response); } catch (_e) { _decoded = unescape(x.response); }
            var filtered = _lmCloudSettingsFilter(_decoded);
            if (!cloudLoginStillCurrent(/** @type {LmCloudLogin} */ ((login) as LmCloudLogin))) {
                window._lmCloudConfirmedScripts = {};
                return;
            }
            $('#import-settings').val(filtered);
            /* #232 ARCH-R02: the import (settings-ui.ts) runs 100 ms later; it is bound to this download: when its
             * timer runs (and before its main import) the download must still be the latest and its login current,
             * else it imports nothing and is rolled back (a logout, another account or a newer download meanwhile).
             * The same import the Import button (#import-settings-btn2) starts, called directly to carry that check;
             * the button only without settings-ui's import */
            if (LM.settings && typeof LM.settings.importSettings === 'function') {
                LM.settings.importSettings(window.switcheryLegendSwitch2, function () {
                    return !superseded() && cloudLoginStillCurrent(/** @type {LmCloudLogin} */ ((login) as LmCloudLogin));
                });
            } else {
                if (typeof document !== 'undefined' && document && typeof document.getElementById === 'function' && !document.getElementById('import-settings-btn2')) {
                    window._lmCloudConfirmedScripts = {};
                }
                $("#import-settings-btn2").click();
            }
        };
        /** @type {string[]} */
        var legacy: string[] = [];
        var code = _lmCloudCode();
        if (code) legacy.push(_lmCloudPass(code));
        legacy.push(_lmCloudPass(''));
        var nextLegacy = function () {
            if (superseded() || !cloudLoginStillCurrent(/** @type {LmCloudLogin} */ ((login) as LmCloudLogin))) return;
            if (!legacy.length) { toastr.warning(_lmxT('lmx.ex.cloudNone')); return; }
            /* login: checked above; legacy: not empty (checked just before) */
            open = _lmCloudRequest('GET', { username: /** @type {LmCloudLogin} */ ((login) as LmCloudLogin).user, password: /** @type {string} */ ((legacy.shift()) as string) }, null, function (x) {
                open = null;
                if (superseded() || !cloudLoginStillCurrent(/** @type {LmCloudLogin} */ ((login) as LmCloudLogin))) return;
                if (!x || x.status !== 200 || empty(x)) return nextLegacy();
                apply(x);
            });
        };
        open = _lmCloudRequest('GET', { username: login.user, 'lm-auth': login.auth }, null, function (x) {
            open = null;
            if (superseded() || !cloudLoginStillCurrent(/** @type {LmCloudLogin} */ ((login) as LmCloudLogin))) return;
            if (!x) { toastr.error(_lmxT('lmx.ex.cloudLoadNetwork')); return; }
            if (x.status === 401) { _lmCloudNeedLogin(true); return; }
            if (empty(x)) return nextLegacy();
            if (x.status !== 200) { toastr.error(_lmxT('lmx.ex.cloudLoadFailed')); return; }
            apply(x);
        });
    }

    /* ---- Register on namespace ---- */
    LM.settings.IdfromLegendmod      = IdfromLegendmod;
    LM.settings.cloudCode            = _lmCloudCode;
    LM.settings.cloudPass            = _lmCloudPass;
    LM.settings.cloudLogin           = _lmCloudLogin;
    LM.settings.cloudRequest         = _lmCloudRequest;
    LM.settings.cloudNeedLogin       = _lmCloudNeedLogin;
    LM.settings.cloudUpload          = SNEZOgarUpload;
    LM.settings.cloudSettingsFilter  = _lmCloudSettingsFilter;
    LM.settings.cloudDownload        = SNEZOgarDownload;

    /* Backward-compat window globals */
    /** @type {Record<string, (...args: never[]) => unknown>} */
    var globals: Record<string, (...args: never[]) => unknown> = {
        IdfromLegendmod: IdfromLegendmod,
        _lmCloudCode: _lmCloudCode,
        _lmCloudPass: _lmCloudPass,
        _lmCloudLogin: _lmCloudLogin,
        _lmCloudRequest: _lmCloudRequest,
        _lmCloudNeedLogin: _lmCloudNeedLogin,
        SNEZOgarUpload: SNEZOgarUpload,
        _lmCloudSettingsFilter: _lmCloudSettingsFilter,
        SNEZOgarDownload: SNEZOgarDownload
    };
    for (var name in globals) {
        if (Object.prototype.hasOwnProperty.call(globals, name)) {
            if (typeof window.lmWinGet(name) === 'undefined') {
                window.lmWinSet(name, globals[name]);
            }
        }
    }
})();
