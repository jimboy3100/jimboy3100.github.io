// @ts-check
/* master-oauth.js — Facebook SDK + Google Identity Services (GIS) / GAPI authentication & login restoration.
 * Extracted from LMexpress/engine/ogario.v4.master.js (L239-L725, L2197-L2420).
 */
(function (self) {
    function isPageFailed(): boolean {
        var b = window.LM && window.LM.boot;
        var bs = window._lmBootStatus;
        if (!(b && (b.requiredFailed || b.initState === 'failed')) &&
            !(bs && (bs.stage === 'failed' || bs.stage === 'stalled' || (bs.failed || 0) > 0 || (bs.executionFailed || 0) > 0))) return false;
        /** @type {LmModules} */
        var m: LmModules = window.LM = window.LM || {};
        /** @type {LmBoot} */
        var bt: LmBoot = m.boot = m.boot || {};
        if (bt.initState !== 'failed') {
            bt.initState = 'failed';
            if (!bt.initError) bt.initError = 'Page boot failure: ' + ((bs && (bs.reason || bs.stage)) || 'failed');
        }
        window._lmMasterBootReady = false;
        return true;
    }
    /* A page that stops here (its boot failed, or master-config/master-client did not run) still answers the
     * Facebook button (master.facebookLogin()) and logout(): a notice to reload the page, never a TypeError
     * with no message. logout() still forgets the saved login (no reconnect: a failed page never connects). */
    function installUnavailableLogin(): void {
        var unavailable = function (): void {
            var msg = typeof _lmMT === "function" ? _lmMT("misc.login.unavailableReload", "Login is unavailable because the page did not load completely. Please reload the page.")
                : "Login is unavailable because the page did not load completely. Please reload the page.";
            var tq: LmToastr | undefined = window.toastr;
            if (tq) tq.warning(msg); else if (typeof self.alert === "function") self.alert(msg);
        };
        if (typeof self.facebookLogin !== "function") self.facebookLogin = function () { unavailable(); };
        if (typeof self.logout !== "function") self.logout = function () {
            if (!window._isUserManualLogout && (window._lwReconnecting || window._lwAuthRetrying)) return;
            if (typeof master !== "undefined" && master) master.authGeneration = (master.authGeneration || 0) + 1;
            else self._lmAuthGen = (self._lmAuthGen || 0) + 1;
            try { self.localStorage.removeItem("storeObjectInfo"); } catch (e) { }
            if (typeof $ === "function") $("#helloContainer").attr("data-logged-in", "0");
            if (!window._lmQuietLogout) unavailable();
        };
    }
    if (window._lmMaster_config !== true || window._lmMaster_client !== true || isPageFailed()) {
        installUnavailableLogin();
        return;
    }
    var headers = window.LMagarioheaders;
    function _lmSetLoggedIn(loggedIn: boolean, why: string): void {
        if (typeof window.lmIdentitySet === 'function') window.lmIdentitySet({ loggedIn: loggedIn }, why);
        else window.loggedIn = loggedIn;
    }
    var l = false;
    var f = 0;
    /* The Facebook SDK. l: ready (fbAsyncInit ran, once: our FB.init, the login popup works; also when the
     * SDK was in the page before this script: a userscript that started late on agar.io). */
    /* fbSdkFailed: its script failed (its error event, or _lmFbSdkCheck saw it fail): only then a click says
     * "blocked", before that "still loading". fbSdkLoaded: its script's load event came. */
    var fbSdkFailed = false, fbSdkLoaded = false;
    var FB_SDK_RE = /^https:\/\/connect\.facebook\.net\/[^/]+\/sdk\.js/;
    /* the newest main-player Facebook popup (clear): a dropped answer of an older one says nothing */
    var fbClickSeq = 0;
    /** @type {LmGapiAuthView | null} gapi.auth2 GoogleAuth (Google's library, untyped: compatibility boundary); null before setup */
    interface LmGapiAuthView { attachClickHandler(el: HTMLElement, opts: object, ok: () => void, fail: (err: LmGapiError | null | undefined) => void): unknown; currentUser: {listen(fn: (user: LmGapiUser | null | undefined) => void): unknown; get(): unknown}; isSignedIn: {get(): boolean}; signIn(): unknown; signOut(): unknown; }
    var api: LmGapiAuthView | null = null;
    var _lmGisStartupPrompt: (() => void) | null = null;
    function paccMainIsAgar(): boolean {
        var gl = window.legendmod;
        return gl && gl.serverType ? gl.serverType === 'agario' && !gl.isLegendWorld : !window.expandingLand;
    }
    function paccMainIsGuest(): boolean {
        if (!paccMainIsAgar()) return false;
        if (typeof window.lmMbPaccMainMode === "function") return window.lmMbPaccMainMode() === "guest";
        try {
            var raw = self.localStorage ? self.localStorage.getItem("lmMbProfileAcc") : null;
            if (!raw) return false;
            var o = JSON.parse(raw) as { v?: unknown; p1?: unknown } | null;
            return !!o && o.v === 1 && o.p1 === "guest";
        } catch (e) { return false; }
    }
    function login() {
        if (l) {
            self.getStorage();
            if ("1" === options.loginIntent && "facebook" === options.context && paccMainImplicitAllowed()) {
                var statusAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                var statusAgar = paccMainIsAgar();
                self.FB.getLoginStatus(/** @param {LmFbLoginStatus | null | undefined} res */ function(res: LmFbLoginStatus | null | undefined) {
                    var liveAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                    if (liveAuthGen !== statusAuthGen || "1" !== options.loginIntent || "facebook" !== options.context || !paccMainImplicitAllowed(statusAgar)) {
                        console.log("[Master] Facebook login status at load dropped: a newer login or a logout came first");
                        return;
                    }
                    if (res && res.status === "connected") {
                        if (!paccMainRestoreMatches('facebook', res.authResponse?.userID || '')) return;
                        init(res, false, null, statusAuthGen);
                    } else {
                        /* Not connected (unknown, not_authorized: third-party cookies blocked, or the
                         * Facebook session ended). DON'T call self.logout(): it would delete
                         * storeObjectInfo and prevent future auto-login. The saved picture and name stay
                         * as a hint, but the player is a guest: the login buttons come back (earlyRestore
                         * hid them), the session is not marked logged in. One console line, no toast. */
                        console.log("[Master] Facebook session not available at load (" + ((res && res.status) || "no answer") + "); click Facebook to log in again.");
                        if (options.userInfo && options.userInfo.picture) {
                            $(".agario-profile-picture").attr("src", options.userInfo.picture);
                        }
                        if (!window.loggedIn) $("#helloContainer").attr("data-logged-in", "0");
                        paccMainRestoreFailed();
                        paccMainMarkFailed();
                    }
                });
            }
            self.facebookRelogin = clear;
            self.facebookLogin = clear;
        }
    }

    /** @param {unknown} [forUnit] "multibox": the waiting unit's own login (spect.js getTheOppositeSocialToken) @returns {boolean} */
    function clear(forUnit?: unknown): boolean {
        if (self.FB && typeof self.FB.login === "function") {
            /* A multibox login (the unit's own flow while it waits, window.MultiPending) must not change the
             * main account's saved provider. The Facebook button is always the main player's: a unit that
             * waited for a Facebook popup is let go (it plays as guest) with a short notice. */
            /* (Settings > MultiBox "Add account" opens it as a multibox one too: spect/mb-login.js lmMbLoginWanted) */
            var forMulti = forUnit === "multibox" && (typeof window.lmMbLoginWanted === "function" ? window.lmMbLoginWanted("facebook") : !!window.MultiPending), tq: LmToastr | undefined = window.toastr;
            if (!forMulti && typeof window.lmMbLoginReq === "function" && typeof window.lmMbLoginCancelled === "function" &&
                window.lmMbLoginCancelled(window.lmMbLoginReq("facebook")) && tq) tq.info(_lmMT("misc.login.fbUnitCancelled", "The multibox login was cancelled: the Facebook button logs in the main player."));
            /* the unit, request and provider this popup is for, taken now (spect.js lmMbLoginReq):
             * its answer or cancel acts only for them, never for a unit that waits later */
            var req = forMulti && typeof window.lmMbLoginReq === "function" ? window.lmMbLoginReq("facebook") : null;
            var fbAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
            var clickSeq = forMulti ? 0 : ++fbClickSeq;
            if (!forMulti) {
                if (typeof master !== "undefined" && master) fbAuthGen = master.authGeneration = (master.authGeneration || 0) + 1;
                else fbAuthGen = self._lmAuthGen = (self._lmAuthGen || 0) + 1;
                /* loginIntent / context are saved by init() only when Facebook answers with a token: a
                 * cancelled or blocked popup keeps the previous ones (a guest's, a Google player's) */
            }

            self.FB.login(
                /** @param {LmFbLoginStatus | null | undefined} requestTokenResult */
                function(requestTokenResult: LmFbLoginStatus | null | undefined) {
                    var liveAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                    var auth = requestTokenResult && requestTokenResult.status === "connected" && requestTokenResult.authResponse;
                    if (liveAuthGen !== fbAuthGen) {
                        console.log("[Master] Facebook login answer dropped: a newer login or a logout came first");
                        if (forMulti && typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(req);
                        /* the player's own popup (no newer click replaced it) logged in, too late to count */
                        else if (!forMulti && clickSeq === fbClickSeq && auth && auth.accessToken && tq) tq.warning(_lmMT("misc.login.fbInterrupted", "The Facebook login was interrupted. Please try again."));
                        return;
                    }
                    /* no token (cancelled, blocked, refused): a player who is not logged in sees the login buttons */
                    if (!forMulti && !(auth && auth.accessToken) && !window.loggedIn) $("#helloContainer").attr("data-logged-in", "0");
                    if (!requestTokenResult) {
                        console.warn("[Master] Facebook login returned no result");
                        if (forMulti && typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(req);
                        return;
                    }

                    init(requestTokenResult, forMulti, req, fbAuthGen);
            }, { scope: "public_profile,email,user_friends", auth_type: "rerequest" }); /* as agar.io's own client */

            return true;
        }

        var _lmFbUnav = _lmMT("misc.login.fbUnavailable", "Facebook login is unavailable. Check browser extensions and privacy settings.");
        if (window.toastr) toastr.warning(_lmFbUnav); else alert(_lmFbUnav);

        return false;
    }

    /* a 4th argument: the auth generation the answer is for (arguments[3]) */
    /** @param {LmFbLoginStatus | null | undefined} response @param {boolean} forMulti @param {LmMbLoginReq | null} req spect.js lmMbLoginReq's request, passed back as it is */
    function init(response: LmFbLoginStatus | null | undefined, forMulti: boolean, req: LmMbLoginReq | null, expectedAuthGen?: number): void;
    function init(response: LmFbLoginStatus | null | undefined, forMulti: boolean, req: LmMbLoginReq | null) {
        var expectedAuthGen = arguments.length > 3 ? arguments[3] : undefined;
        var currentAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
        if (expectedAuthGen != null && expectedAuthGen !== currentAuthGen) {
            console.log("[Master] Facebook login answer dropped: a newer login or a logout came first");
            if (forMulti && typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(req);
            return;
        }
        if (!response || response.status !== "connected" || !response.authResponse) {
            console.warn("[Master] Invalid Facebook authentication response:", response);
            /* the multibox popup cancelled: its unit plays as guest now, not after 60 s */
            if (forMulti && typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(req);
            return;
        }

        if (response.status === "connected") {
            var accessToken = response.authResponse.accessToken;
            if (accessToken) {
				if (forMulti) {
					/* This popup was opened for a multibox unit (req): its token goes only to
					 * that unit's socket and slot while it still waits for this popup
					 * (lmMbLoginDone). Its wait ended (60 s, cancelled, removed) or another
					 * unit waits now: kept for the next multibox login; never the MAIN player's. */
					master.accessTokenFB = accessToken;
					master.accessTokenFBAt = Date.now();
					/* the saved multibox accounts (spect/mb-login.js) keep it with its account and expiry */
					if (typeof window.lmMbAccSave === "function") window.lmMbAccSave("facebook", accessToken, response.authResponse.userID, response.authResponse.expiresIn);
					if (!(typeof window.lmMbLoginDone === "function" && window.lmMbLoginDone(req))) console.warn("[Master] Late multibox Facebook login kept for multibox only");
				}
				else{
				if (typeof lmMbAccMainAllowed === 'function' && !lmMbAccMainAllowed('facebook', accessToken, response.authResponse.userID)) {
					if (!window.loggedIn) $("#helloContainer").attr("data-logged-in", "0");
					return;
				}
				/* Advance auth epoch so older startup status/profile requests cannot overwrite this login. */
					var restore = paccMainRestoreCurrent() ? paccMainRestore : null;
                    var fbLiveGen = (typeof master !== "undefined" && master) ? (master.authGeneration = (master.authGeneration || 0) + 1) : (self._lmAuthGen = (self._lmAuthGen || 0) + 1);
					/* saved only now, with a token (clear() saves nothing before the popup answers) */
					options.loginIntent = "1";
					options.context = "facebook";
                    paccMainRememberId('facebook', response.authResponse.userID || '');
					self.updateStorage();
					paccMainForget();
					master.doLoginWithFB(accessToken, response.authResponse.expiresIn, response.authResponse.userID);
                    paccMainAcceptRestored(restore);
					_lmSetLoggedIn(true, 'facebook login');
					self.FB.api("/me/picture?width=180&height=180", /** @param {LmFbPicture | null | undefined} images */ function(images: LmFbPicture | null | undefined) {
						var nowAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
						if (nowAuthGen !== fbLiveGen || options.loginIntent !== "1" || options.context !== "facebook") return;
						if (images && images.data && images.data.url) {
							options.userInfo.picture = images.data.url;
							$(".agario-profile-picture").attr("src", images.data.url);
							self.updateStorage();
						}
					});
					doFB(fbLiveGen)
					$("#helloContainer").attr("data-logged-in", "1");
					$("#login-google").attr("class", "menu-bar-button");
					$("#login-facebook").attr("class", "menu-bar-button barf");
					toastr.info('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("misc.login.loggedInTo", "Logged in to {0}!", ["Facebook"])));
				}
            } else {
                if (!forMulti && f < 3 && !window.loggedIn && !window._lwReconnecting && !window._lwAuthRetrying) {
                    f++;
                    /* logout first: it bumps authGeneration (here and in master.logout()), so a
                     * popup opened before it always had its answer dropped as stale */
                    self.logout();
					_lmSetLoggedIn(false, 'facebook relogin');
                    self.facebookRelogin();
                }
            }
        }
    }

    /*
     * Google login on our own domains (www.legendmod.ml, expanding.land's game iframe,
     * jimboy3100.github.io) through Google Identity Services.
     *
     * gapi.auth2 cannot work there (verified in a browser):
     *   - agar.io's client: "Not a valid origin ... https://www.legendmod.ml"
     *   - the Legend Mod client (477064...): "You have created a new client application that
     *     uses libraries ... that are deprecated" (Google blocks gapi.auth2 for it).
     * google.accounts.id returns the same kind of Google ID token (JWT) that gapi's
     * getAuthResponse().id_token gave, so doLoginWithGPlus() and the server see the same
     * token type as before. (The GIS version removed in July used the OAuth token client,
     * which returns an access token instead.) agar.io keeps gapi.auth2 unchanged.
     */
    /* A returning player's saved login is shown at once (earlyRestore below: data-logged-in="1", which hides
     * the login buttons). When that provider's SDK cannot load (blocked by an extension or the network),
     * nothing corrected it: the menu looked logged in while the player played as a guest. The login buttons
     * come back and the player is told why, once per provider. */
    /** @type {{ facebook?: boolean, google?: boolean }} */
    var _lmSdkMissingShown: { facebook?: boolean, google?: boolean } = {};
    /** @param {"facebook" | "google"} provider */
    function _lmLoginSdkMissing(provider: "facebook" | "google") {
        if (_lmSdkMissingShown[provider] || options.loginIntent !== "1" || options.context !== provider || window.loggedIn) return;
        _lmSdkMissingShown[provider] = true;
        paccMainMarkFailed();
        $("#helloContainer").attr("data-logged-in", "0");
        if (window.toastr) toastr.warning(provider === "facebook"
            ? _lmMT("misc.login.fbBlocked", "Facebook login is blocked in your browser. Please check your extensions (ad/tracker blockers) and try again.")
            : _lmMT("misc.login.googleBlocked", "Google sign-in is blocked by an extension or a privacy setting."));
    }
    /* The Google button before its sign-in is set up (setup(): on DOMContentLoaded on our sites, by gapi's
     * own script on agar.io): a click said nothing, and nothing at all when that script stalled or failed.
     * Until setup attaches the real handler (_lmGoogleBound) it says Google is still loading, or blocked. */
    var _lmGoogleBound = false, _lmGoogleFailed = false;
    /* GIS (our sites): its library loaded and initialised (_lmSetupGis's gisReady); null with gapi.auth2 */
    var _lmGisUp: (() => boolean) | null = null;
    /* A click on the Google button starts a sign-in now: its handler is set up, its library did not fail
     * and, with GIS, it is loaded (the handler returns with a "still loading" notice before that). A
     * multibox unit asks before it waits for that popup (spect.js getTheOppositeSocialToken), so a click
     * that starts nothing no longer holds it 60 s (#136 DEP-05, LM-R01). */
    window._lmGoogleLoginReady = function (): boolean {
        return _lmGoogleBound && !_lmGoogleFailed && (!_lmGisUp || _lmGisUp());
    };
    function _lmGoogleSdkFailed() {
        _lmGoogleFailed = true;
        _lmLoginSdkMissing("google");
    }
    document.addEventListener("click", function (e) {
        var t = /** @type {Element | null} */ ((e.target) as Element | null);
        if (_lmGoogleBound || !t || typeof t.closest !== "function" || !t.closest("#gplusLogin")) return;
        if (window.toastr) toastr.warning(_lmGoogleFailed ? _lmMT("misc.login.googleBlocked", "Google sign-in is blocked by an extension or a privacy setting.") :
            _lmMT("misc.login.googleLoading", "Google sign-in is still loading. Please try again in a moment."));
    }, true);
    /* the SDK's own script failed: at once (a black-holed host: the 10 s checks of earlyRestore). GIS has
     * its own onerror (_lmSetupGis); gapi.auth2 (agar.io) is the tag play.html adds; the Facebook SDK's load
     * is noted for _lmFbSdkCheck */
    var _lmSdkScriptEvent = function (e: Event) {
        var t = (e.target) as HTMLScriptElement | null, src = String((t && t.src) || "");
        if (FB_SDK_RE.test(src)) { if (e.type === "load") fbSdkLoaded = true; else _lmFbSdkFailed(); }
        else if (e.type !== "load" && /^https:\/\/apis\.google\.com\/js\/client:platform\.js/.test(src)) _lmGoogleSdkFailed();
    };
    document.addEventListener("error", _lmSdkScriptEvent, true);
    document.addEventListener("load", _lmSdkScriptEvent, true);
    function _lmFbSdkFailed() {
        if (l) return;
        fbSdkFailed = true;
        _lmLoginSdkMissing("facebook");
    }
    /* 10 s after the page's scripts ran, on every page: the SDK there without our init runs it (_lmFbLateInit);
     * its script not in the page, or loaded without window.FB (replaced by a blocker): failed. Still loading (a
     * slow network) is not "blocked": checked again, up to 1 min (its error event says so at once). */
    function _lmFbSdkCheck(round: number) {
        setTimeout(function () {
            if (l || fbSdkFailed || _lmFbLateInit()) return;
            var list = typeof document.getElementsByTagName === "function" ? document.getElementsByTagName("script") : [], script = null;
            for (var i = 0; i < list.length; i++) if (FB_SDK_RE.test(list[i].src || "")) script = list[i];
            var perf = window.performance;
            var done = fbSdkLoaded || !!(script && perf && typeof perf.getEntriesByName === "function" && perf.getEntriesByName(script.src).length);
            if (script && !done && round < 5) _lmFbSdkCheck(round + 1);
            else _lmFbSdkFailed();
        }, 10000);
    }
    var _LM_GIS_CLIENT_ID = "477064688096-0kjji8rrd64i0nla19c460mhhm8e7eh7.apps.googleusercontent.com";
    function _lmUseGis() {
        return /(^|\.)(legendmod\.ml|expanding\.land|jimboy3100\.github\.io)$/i.test(location.hostname || "");
    }
    /** @param {unknown} token @returns {unknown} the payload JSON (JSON boundary: the callers read it as LmGoogleIdProfile), null when it cannot be read */
    function _lmDecodeJwtPayload(token: unknown): unknown {
        try {
            var p = String(token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
            while (p.length % 4) p += "=";
            return JSON.parse(decodeURIComponent(escape(atob(p))));
        } catch (e) {
            return null;
        }
    }
    /* the saved multibox accounts (spect/mb-login.js) and the main player's Google refresh
     * (master-client.js) read Google ID tokens with it */
    window._lmDecodeJwtPayload = _lmDecodeJwtPayload;
    function _lmSetupGis() {
        var btn = document.getElementById("gplusLogin");
        if (!btn) {
            console.warn("[Master] Google login button #gplusLogin was not found");
            return;
        }
        var gisReady = false;
        _lmGisUp = function () { return gisReady; };
        /** @type {((token: string | null) => void) | null} */
        var pendingRefresh: ((token: string | null) => void) | null = null;
        /** @type {number | null} */
        var refreshTimer: number | null = null;
        var userAsked = false;
        /* the last Google click was for a multibox unit's login (window.MultiPending) */
        var multiAsked = false;
        /* the unit, request and provider of that click (spect.js lmMbLoginReq) */
        /** @type {LmMbLoginReq | null} */
        var multiReq: LmMbLoginReq | null = null;
        var gisFailed = false;
        /** @type {HTMLDivElement | null} */
        var fallbackBox: HTMLDivElement | null = null;
        var gisAttemptGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
        var gisMultiGen = gisAttemptGen;
        var startupPromptGen = gisAttemptGen;
        var startupPromptAgar = paccMainIsAgar();
        /* the startup silent sign-in of a returning Google player (s.onload) waits for its answer, at most
         * STARTUP_WAIT_MS: a saved multibox account's refresh does not ask meanwhile (_lmGisRefresh: not asked).
         * Its One Tap set up again for that account took the startup credential (onCredential: the waiting
         * refresh's), so P1 played as a guest while the saved profile shown at load looked logged in (owner
         * report 2026-12-15: "it works some times") */
        var startupOpen = false;
        /** @type {number | null} */
        var startupTimer: number | null = null;
        var STARTUP_WAIT_MS = 15000;
        function endStartup() {
            startupOpen = false;
            clearTimeout(/** @type {number} */ ((startupTimer) as number)); /* clearTimeout(null) does nothing */
            startupTimer = null;
        }
        var fallbackShown = false;
        var fallbackGen = gisAttemptGen;
        var fallbackMulti = false;
        /** @type {LmMbLoginReq | null} */
        var fallbackMultiReq: LmMbLoginReq | null = null;

        self._lmGisReset = function () {
            userAsked = false;
            multiAsked = false;
            multiReq = null;
            fallbackShown = false;
            fallbackMulti = false;
            fallbackMultiReq = null;
            var cancelledRefresh = pendingRefresh;
            pendingRefresh = null;
            clearTimeout(/** @type {number} */ ((refreshTimer) as number)); /* clearTimeout(null) does nothing */
            refreshTimer = null;
            if (fallbackBox) fallbackBox.style.display = "none";
            if (cancelledRefresh) { try { cancelledRefresh(null); } catch (e) { } }
        };

        /** @param {number} reqGen @param {boolean} wasMulti @param {LmMbLoginReq | null} reqObj */
        function showFallbackButton(reqGen: number, wasMulti: boolean, reqObj: LmMbLoginReq | null) {
            if (!gisReady || !self.google || !self.google.accounts) return;
            if (!fallbackBox) {
                fallbackBox = document.createElement("div");
                fallbackBox.id = "lm-gis-btn";
                fallbackBox.style.cssText = "margin-top:6px;display:flex;justify-content:center;";
                /* btn: checked at the top of _lmSetupGis; found by getElementById, so in the page */
                /** @type {ParentNode} */ ((/** @type {HTMLElement} */ ((btn) as HTMLElement).parentNode) as ParentNode).insertBefore(fallbackBox, /** @type {HTMLElement} */ ((btn) as HTMLElement).nextSibling);
                fallbackBox.addEventListener("click", function () {
                    /* shown for Settings > MultiBox "Add account" (spect/mb-login.js): still that request */
                    var keepSave = typeof window.lmMbAccAddOpen === "function" && window.lmMbAccAddOpen(fallbackMultiReq);
                    var isMulti = !!window.MultiPending || keepSave;
                    fallbackMulti = isMulti;
                    fallbackMultiReq = keepSave ? fallbackMultiReq : isMulti && typeof window.lmMbLoginReq === "function" ? window.lmMbLoginReq("google") : null;
                    if (isMulti) {
                        fallbackGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                        gisMultiGen = fallbackGen;
                    } else {
                        fallbackGen = (typeof master !== "undefined" && master)
                            ? (master.authGeneration = (master.authGeneration || 0) + 1)
                            : (self._lmAuthGen = (self._lmAuthGen || 0) + 1);
                        gisAttemptGen = fallbackGen;
                    }
                    fallbackShown = true;
                });
                try {
                    self.google.accounts.id.renderButton(fallbackBox, { type: "standard", theme: "filled_blue", size: "large", text: "signin_with", shape: "rectangular" });
                } catch (e) {
                    console.warn("[Master] Google button render failed:", e);
                }
            }
            fallbackGen = reqGen != null ? reqGen : ((typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0));
            fallbackMulti = !!wasMulti;
            fallbackMultiReq = reqObj || null;
            fallbackShown = true;
            /* for "Add account": under the account list (Settings > MultiBox), where it was asked */
            var accBox = reqObj && reqObj.purpose === "save" ? document.getElementById("lm-mb-accounts") : null;
            var home = accBox || (btn as HTMLElement).parentNode;
            if (home && fallbackBox.parentNode !== home) {
                if (accBox) accBox.appendChild(fallbackBox);
                else home.insertBefore(fallbackBox, (btn as HTMLElement).nextSibling);
            }
            fallbackBox.style.display = "flex";
        }

        /** @param {LmGisCredential | null | undefined} resp */
        function onCredential(resp: LmGisCredential | null | undefined) {
            var idToken = resp && resp.credential;
            /* a credential after the player clicked Google is a login, even while a silent
             * token refresh was waiting (it gets the token too) */
            var wasUserAsked = userAsked;
            userAsked = false;
            /* the startup sign-in answered: the multibox refreshes may ask again */
            endStartup();
            var liveAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
            var viaFallback = !wasUserAsked && !pendingRefresh && fallbackShown && fallbackGen === liveAuthGen && fallbackBox && fallbackBox.style.display !== "none";
            var asked = wasUserAsked || viaFallback;
            var forMulti = wasUserAsked ? multiAsked : (viaFallback ? fallbackMulti : false);
            var req = wasUserAsked ? (forMulti ? multiReq : null) : (viaFallback && forMulti ? fallbackMultiReq : null);
            if (wasUserAsked) { multiAsked = false; multiReq = null; }
            if (viaFallback) {
                gisAttemptGen = fallbackGen;
                gisMultiGen = fallbackGen;
            }
            if (asked) {
                fallbackShown = false;
                fallbackMulti = false;
                fallbackMultiReq = null;
            }
            if (pendingRefresh) {
                var cb = pendingRefresh;
                pendingRefresh = null;
                clearTimeout(/** @type {number} */ ((refreshTimer) as number)); /* clearTimeout(null) does nothing */
                cb(idToken || null);
                if (!asked) return;
            }
            if (!idToken) return;
            if (forMulti) {
                if (gisMultiGen !== liveAuthGen) {
                    if (typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(req);
                    return;
                }
                if (fallbackBox) fallbackBox.style.display = "none";
                /* as Facebook's forMulti: the click was for a multibox unit (req), which takes the
                 * token only while it still waits for that click (lmMbLoginDone). Its wait ended
                 * (60 s, cancelled, removed) or another unit waits now: kept for the next multibox
                 * login; never log the MAIN player into that account (nor save Google as its provider). */
                master.accessTokenGPlus = idToken;
                master.accessTokenGPlusAt = Date.now();
                /* the saved multibox accounts (spect/mb-login.js) keep it with its account and expiry */
                if (typeof window.lmMbAccSave === "function") window.lmMbAccSave("google", idToken);
                if (!(typeof window.lmMbLoginDone === "function" && window.lmMbLoginDone(req))) console.warn("[Master] Late multibox Google login kept for multibox only");
                return;
            }
            if (asked && gisAttemptGen !== liveAuthGen) return;
            if (!asked && (startupPromptGen !== liveAuthGen || options.loginIntent !== "1" || options.context !== "google" || !paccMainImplicitAllowed(startupPromptAgar))) return;
            var profile = _lmDecodeJwtPayload(idToken) as LmGoogleIdProfile | null;
            if (!asked && !paccMainRestoreMatches('google', profile?.sub || '')) return;
            if (typeof lmMbAccMainAllowed === 'function' && !lmMbAccMainAllowed('google', idToken)) {
                if (!window.loggedIn) $("#helloContainer").attr("data-logged-in", "0");
                if (fallbackBox) fallbackBox.style.display = "none";
                return;
            }
            if (fallbackBox) fallbackBox.style.display = "none";
            var restore = !asked && paccMainRestoreCurrent() ? paccMainRestore : null;
            if (typeof master !== "undefined" && master) gisAttemptGen = master.authGeneration = liveAuthGen + 1;
            else gisAttemptGen = self._lmAuthGen = liveAuthGen + 1;
            options.loginIntent = "1";
            options.context = "google";
            paccMainRememberId('google', profile?.sub || '');
            paccMainForget();
            master.doLoginWithGPlus(idToken);
            paccMainAcceptRestored(restore);
            if (profile?.picture) options.userInfo.picture = profile.picture;
            self.updateStorage();
            _lmApplyGoogleProfile(profile);
            $("#helloContainer").attr("data-logged-in", "1");
            $("#login-facebook").attr("class", "menu-bar-button");
            $("#login-google").attr("class", "menu-bar-button barf");
            toastr.info('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("misc.login.loggedInTo", "Logged in to {0}!", ["Google"])));
            _lmSetLoggedIn(true, 'google id token');
        }

        /* google.accounts.id set up with a login hint ('' none) and auto select; set up again (the last
         * set-up counts) only when one of them changes */
        var gisHint = "", gisAuto = true;
        /** @param {string} hint @param {boolean} auto */
        function gisInit(hint: string, auto: boolean) {
            var cfg: LmGisInitConfig = { client_id: _LM_GIS_CLIENT_ID, callback: onCredential, auto_select: auto, cancel_on_tap_outside: true, itp_support: true };
            if (hint) cfg.login_hint = hint;
            self.google.accounts.id.initialize(cfg);
            gisHint = hint;
            gisAuto = auto;
        }
        /** @param {string} hint @param {boolean} auto */
        function gisUse(hint: string, auto: boolean) {
            if (!gisReady || (hint === gisHint && auto === gisAuto)) return;
            try { gisInit(hint, auto); } catch (e) { console.warn("[Master] Google sign-in set-up failed:", e); }
        }

        /* the refresh waiting (pendingRefresh) is a saved multibox account's (forUnit) */
        var pendingUnit = false;
        /* A saved multibox account's One Tap left without an answer (replaced, 15 s) is closed: picked
         * later, its credential came with no refresh waiting and could log the main player into that
         * account (onCredential's returning-user path). Not while the player's own click waits. */
        function gisCancelUnit() {
            var gid = self.google && self.google.accounts ? self.google.accounts.id : null;
            if (!userAsked && gid && typeof gid.cancel === "function") { try { gid.cancel(); } catch (e) { } }
        }

        /* refreshSocialToken() uses this: a silent prompt for a returning user */
        /** @param {(token: string | null) => void} cb */
        /* hint: the e-mail of the account to refresh (a saved multibox account's, the main player's):
         * One Tap is set up again with it as login_hint, so it signs that account in and not another.
         * forUnit: a saved multibox account's refresh (spect/mb-login.js)
         * cb's notAsked (true): no token because Google was not asked (its library still loading, another
         * refresh waiting, the player's own click waiting): the caller may ask again; no refusal by Google */
        window._lmGisRefresh = function (cb: (token: string | null, notAsked?: boolean) => void, hint?: string, forUnit?: boolean) {
            /* a multibox account's refresh never replaces a waiting one: the main player's forced
             * refresh (an expired login, a realm refusal) would end without a token and log it out;
             * nor the main player's startup sign-in (startupOpen) */
            if (forUnit && ((pendingRefresh && pendingRefresh !== cb) || startupOpen)) return cb(null, true);
            /* one refresh at a time: the one it replaces gets no token */
            if (pendingRefresh && pendingRefresh !== cb) {
                var staleRefresh = pendingRefresh;
                pendingRefresh = null;
                if (pendingUnit) gisCancelUnit();
                try { staleRefresh(null); } catch (e) { }
            }
            if (!gisReady || !self.google || !self.google.accounts) return cb(null, !gisFailed);
            /* the player's own click waits for One Tap: setting it up again now would drop that */
            if (userAsked && (hint || "") !== gisHint) return cb(null, true);
            gisUse(hint || "", true);
            pendingRefresh = cb;
            pendingUnit = !!forUnit;
            /* One Tap left open without an answer: give up after 15 s */
            clearTimeout(/** @type {number} */ ((refreshTimer) as number)); /* clearTimeout(null) does nothing */
            refreshTimer = setTimeout(function () {
                if (pendingRefresh === cb) {
                    pendingRefresh = null;
                    if (forUnit) gisCancelUnit();
                    cb(null);
                }
            }, 15000);
            try {
                self.google.accounts.id.prompt(/** @param {LmGisPromptNote | null | undefined} n */ function (n: LmGisPromptNote | null | undefined) {
                    if (pendingRefresh === cb && n && ((n.isNotDisplayed && n.isNotDisplayed()) || (n.isSkippedMoment && n.isSkippedMoment()))) {
                        pendingRefresh = null;
                        cb(null);
                    }
                });
            } catch (e) {
                pendingRefresh = null;
                cb(null);
            }
        };

        btn.addEventListener("click", function () {
            /* the provider is saved by onCredential once sign-in succeeds: a cancelled Google
             * attempt must not switch off a Facebook player's automatic login */
            if (!gisReady) {
                toastr.warning(gisFailed ? _lmMT("misc.login.googleBlocked", "Google sign-in is blocked by an extension or a privacy setting.") :
                    _lmMT("misc.login.googleLoading", "Google sign-in is still loading. Please try again in a moment."));
                return;
            }
            /* (Settings > MultiBox "Add account" opens it as a multibox one too: spect/mb-login.js lmMbLoginWanted) */
            var clickMulti = typeof window.lmMbLoginWanted === "function" ? window.lmMbLoginWanted("google") : !!window.MultiPending;
            var clickMultiReq = clickMulti && typeof window.lmMbLoginReq === "function" ? window.lmMbLoginReq("google") : null;
            /* a click signs in the account the player picks: no login hint of a refresh; "Add account"
             * without auto select, so One Tap lists the accounts instead of the last one used */
            gisUse("", !(clickMultiReq && clickMultiReq.purpose === "save"));
            userAsked = true;
            multiAsked = clickMulti;
            multiReq = clickMultiReq;
            /** @type {number} */
            var clickGen: number;
            if (clickMulti) {
                clickGen = gisMultiGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
            } else {
                clickGen = gisAttemptGen = (typeof master !== "undefined" && master)
                    ? (master.authGeneration = (master.authGeneration || 0) + 1)
                    : (self._lmAuthGen = (self._lmAuthGen || 0) + 1);
            }
            try {
                self.google.accounts.id.prompt(/** @param {LmGisPromptNote | null | undefined} n */ function (n: LmGisPromptNote | null | undefined) {
                    /* One Tap was not shown (cookies, iframe, cool-down): offer Google's own button */
                    if (n && ((n.isNotDisplayed && n.isNotDisplayed()) || (n.isSkippedMoment && n.isSkippedMoment()))) {
                        var nowGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                        /* One Tap dismissed without logging in: clear userAsked so a later _lmGisRefresh
                         * cannot impersonate this click; only show fallback if no logout/new click superseded it. */
                        if (gisAttemptGen === clickGen || gisMultiGen === clickGen) {
                            userAsked = false;
                            multiAsked = false;
                            multiReq = null;
                        }
                        if (nowGen === clickGen) {
                            showFallbackButton(clickGen, clickMulti, clickMultiReq);
                        }
                    }
                });
            } catch (e) {
                var errGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                if (gisAttemptGen === clickGen || gisMultiGen === clickGen) {
                    userAsked = false;
                    multiAsked = false;
                    multiReq = null;
                }
                if (errGen === clickGen) {
                    showFallbackButton(clickGen, clickMulti, clickMultiReq);
                }
            }
        });
        _lmGoogleBound = true;

        var s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.async = true;
        s.defer = true;
        s.onload = function () {
            try {
                gisInit("", true);
                gisReady = true;
                var startGisPrompt = function () {
                    if ("1" !== options.loginIntent || options.context !== "google" || !paccMainImplicitAllowed()) return;
                    startupPromptGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                    startupPromptAgar = paccMainIsAgar();
                    /* silent sign-in not possible (cool-down, blocked cookies) or no answer in STARTUP_WAIT_MS:
                     * the saved profile shown at load would look logged in while playing as guest (a late
                     * credential still logs in and shows it again) */
                    var startupNoLogin = function () {
                        var livePromptGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                        if (livePromptGen !== startupPromptGen || options.loginIntent !== "1" || options.context !== "google" || !paccMainImplicitAllowed(startupPromptAgar)) return;
                        if (window.loggedIn || pendingRefresh) return;
                        paccMainRestoreFailed();
                        paccMainMarkFailed();
                        $("#helloContainer").attr("data-logged-in", "0");
                        toastr.info('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("misc.login.googleAgain", "Click Google to sign in again.")));
                    };
                    endStartup();
                    startupOpen = true;
                    startupTimer = setTimeout(function () {
                        var wasOpen = startupOpen;
                        endStartup();
                        if (wasOpen) startupNoLogin();
                    }, STARTUP_WAIT_MS);
                    try {
                        self.google.accounts.id.prompt(/** @param {LmGisPromptNote | null | undefined} n */ function (n: LmGisPromptNote | null | undefined) {
                            /* not shown, skipped or closed: the startup sign-in is over (a credential came by onCredential) */
                            if (n && ((n.isNotDisplayed && n.isNotDisplayed()) || (n.isSkippedMoment && n.isSkippedMoment()) || (n.isDismissedMoment && n.isDismissedMoment()))) endStartup();
                            if (n && ((n.isNotDisplayed && n.isNotDisplayed()) || (n.isSkippedMoment && n.isSkippedMoment()))) startupNoLogin();
                        });
                    } catch (e) { }
                };
                _lmGisStartupPrompt = startGisPrompt;
                /* like gapi's get(): a player who logged in with Google last time is signed in
                 * again silently when the browser allows it (no button pops up on failure) */
                startGisPrompt();
            } catch (e) {
                console.error("[Master] Google Identity Services init failed:", e);
            }
        };
        s.onerror = function () {
            gisFailed = true;
            console.warn("[Master] Google Identity Services could not be loaded (blocked?)");
            _lmGoogleSdkFailed();
        };
        document.head.appendChild(s);
    }

    function setup() {
        if (_lmUseGis()) {
            _lmSetupGis();
            return;
        }
        if (!self.gapi || typeof self.gapi.load !== "function") {
            console.warn("[Master] Google API library is unavailable");
            _lmGoogleSdkFailed();
            return;
        }

        self.gapi.load("auth2", function() {
            try {
                api = self.gapi.auth2.init({ client_id: headers.gplus_client_id, cookie_policy: "single_host_origin", scope: "profile", app_package_name: "com.miniclip.agar.io" });
            } catch (googleInitError) {
                console.error("[Master] Google auth initialization failed:", googleInitError);
                _lmGoogleSdkFailed();
                return;
            }

            var contextMenu = document.getElementById("gplusLogin");
            if (!contextMenu) {
                console.warn("[Master] Google login button #gplusLogin was not found");
                return;
            }

            var gapiClickGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
            contextMenu.addEventListener("click", function() {
                    /* A multibox login must not change the main account's saved provider. Its
                     * unit, request and provider are taken now (spect.js lmMbLoginReq): the
                     * answer (transform) or the cancel goes only to them. */
                    gapiMultiReq = (typeof window.lmMbLoginWanted === "function" ? window.lmMbLoginWanted("google") : window.MultiPending) && typeof window.lmMbLoginReq === "function" ? window.lmMbLoginReq("google") : null;
                    if (gapiMultiReq) {
                        gapiMultiGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                        return;
                    }
                    gapiClickGen = gapiAttemptGen = (typeof master !== "undefined" && master)
                        ? (master.authGeneration = (master.authGeneration || 0) + 1)
                        : (self._lmAuthGen = (self._lmAuthGen || 0) + 1);
                    /* transform() needs the Google context before the popup answers; a cancelled
                     * or failed sign-in puts the previous provider back (Facebook auto-login) */
                    gapiAttemptAgar = paccMainIsAgar();
                    gapiPrevLogin = { loginIntent: options.loginIntent, context: options.context };
                    options.loginIntent = "1";
                    options.context = "google";
                    self.updateStorage();
            });

            /* Success already arrives through api.currentUser.listen(transform) below, so the
             * success callback here is a no-op; a cancelled or blocked sign-in was silent. */
            (api as LmGapiAuthView).attachClickHandler(contextMenu, {}, function () { },
                /** @param {LmGapiError | null | undefined} err */
                function (err: LmGapiError | null | undefined) {
                    var liveGapiGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                    var rawCode = err && err.error ? String(err.error) : "";
                    var mreq = gapiMultiReq;
                    if (mreq && liveGapiGen !== gapiMultiGen) {
                        return;
                    }
                    if (!mreq && liveGapiGen !== gapiClickGen) {
                        return;
                    }
                    gapiMultiReq = null;
                    /* the multibox popup cancelled: its unit plays as guest now, not after 60 s */
                    if (mreq && typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(mreq);
                    if (!mreq && gapiPrevLogin && options.context === "google") {
                        options.loginIntent = gapiPrevLogin.loginIntent;
                        options.context = gapiPrevLogin.context;
                        self.updateStorage();
                    }
                    if (!mreq) gapiPrevLogin = null;
                    var reason = rawCode === "popup_closed_by_user" || rawCode === "access_denied" ? "cancelled"
                        : rawCode === "popup_blocked_by_browser" ? "popup-blocked"
                        : rawCode === "idpiframe_initialization_failed" ? "iframe-init"
                        : /cookie/i.test(rawCode) ? "cookies-disabled"
                        : /token|expired/i.test(rawCode) ? "token-expired"
                        : /network|fetch|offline|timeout/i.test(rawCode) ? "network"
                        : "other";
                    /* #264 DCE-03 / #290: classify real failures accurately without claiming popups/cookies without evidence */
                    if (reason !== "cancelled" && typeof window.lmDiagCode === "function") window.lmDiagCode("login.failed", "google", undefined, {
                        stage: 'login', outcome: 'google', obj: 'account',
                        provider: 'google',
                        errReason: reason,
                        vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible'
                    });
                    if (window.toastr) {
                        if (reason === "cancelled") toastr.error(_lmMT("misc.login.googleCancelled", "Google sign-in was cancelled."));
                        else if (reason === "popup-blocked") toastr.error(_lmMT("misc.login.googlePopupBlocked", "Google sign-in popup was blocked by your browser. Allow popups for this site and try again."));
                        else if (reason === "iframe-init" || reason === "cookies-disabled") toastr.error(_lmMT("misc.login.googleInitFailed", "Google sign-in could not start. Check privacy or cookie settings for this site and try again."));
                        else if (reason === "token-expired") toastr.error(_lmMT("misc.login.googleExpired", "Google sign-in expired. Please try again."));
                        else if (reason === "network") toastr.error(_lmMT("misc.login.googleNetwork", "Google sign-in failed due to a network error. Please try again."));
                        else toastr.error(_lmMT("misc.login.googleFailed", "Google sign-in failed. Please try again."));
                    }
            });

            _lmGoogleBound = true;
            (api as LmGapiAuthView).currentUser.listen(transform);

            Promise.resolve(api).then(get).catch(function(error) {
                console.error("[Master] Google auth setup failed:", error);
            });
        });
    }

    function get() {
        gapiAttemptGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
        gapiAttemptAgar = paccMainIsAgar();
        (api as LmGapiAuthView).currentUser.get();
        if ("1" === options.loginIntent && options.context === "google" && paccMainImplicitAllowed() && !(api as LmGapiAuthView).isSignedIn.get()) {
            /* refused (Chrome's FedCM switched off for the site, a blocked popup, no Google session): the saved login
             * is not real, the login buttons come back now (before, an uncaught rejection and a menu that looked
             * logged in while P1 played as a guest) */
            var signGen = gapiAttemptGen;
            var signing = (api as LmGapiAuthView).signIn();
            if (signing && typeof (signing as { then?: unknown }).then === "function") (signing as PromiseLike<unknown>).then(undefined, function (err: unknown) {
                console.warn("[Master] Google sign-in of the saved login refused:", err);
                _lmGapiNoLogin(signGen);
            });
        }
    }
    /* agar.io (gapi.auth2): the saved Google login (earlyRestore showed it logged in, data-logged-in="1") did not
     * sign in: Google refused or never answered (owner report 2026-12-16: the menu without login buttons, P1's
     * badge "Guest", the game played as a guest). The login buttons come back with one notice, as GIS's
     * startupNoLogin; the saved login stays, so the Google button signs in again inside the player's click.
     * Only while that saved login is still the one wanted (no click, logout or other login since gen). */
    var _lmGapiNoLoginShown = false;
    /** @param {number} gen the auth generation of the startup sign-in */
    function _lmGapiNoLogin(gen: number) {
        var liveGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
        if (_lmGapiNoLoginShown || _lmSdkMissingShown.google || liveGen !== gen || options.loginIntent !== "1" || options.context !== "google") return;
        if (typeof master !== "undefined" && master && master.context === "google" && master.accessToken) return;
        paccMainRestoreFailed();
        paccMainMarkFailed();
        _lmGapiNoLoginShown = true;
        $("#helloContainer").attr("data-logged-in", "0");
        if (window.toastr) toastr.info('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("misc.login.googleAgain", "Click Google to sign in again.")));
    }

    /* the multibox unit of the last Google click (gapi.auth2; spect.js lmMbLoginReq), until answered */
    /** @type {LmMbLoginReq | null} */
    var gapiMultiReq: LmMbLoginReq | null = null;
    var gapiAttemptGen = 0;
    var gapiAttemptAgar = paccMainIsAgar();
    var gapiMultiGen = 0;
    /** @type {{ loginIntent: string, context: string | null } | null} */
    var gapiPrevLogin: { loginIntent: string, context: string | null } | null = null;
    /** @param {LmGapiUser | null | undefined} event */
    function transform(event: LmGapiUser | null | undefined) {
        if (event && api && api.isSignedIn.get() && (gapiMultiReq || ("1" === options.loginIntent && options.context === "google"))) {
            if (!gapiMultiReq && (gapiAttemptAgar !== paccMainIsAgar() || (!gapiPrevLogin && !paccMainImplicitAllowed(gapiAttemptAgar)))) return;
			var liveAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
			if (gapiMultiReq){
				/* the token goes only to the unit and request of that click (lmMbLoginDone);
				 * its wait ended or another unit waits now: kept for the next multibox login */
				var mreq = gapiMultiReq;
				gapiMultiReq = null;
				if (gapiMultiGen !== liveAuthGen) {
					if (typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(mreq);
					return;
				}
				master.accessTokenGPlus = event.getAuthResponse().id_token;
				master.accessTokenGPlusAt = Date.now();
				/* the saved multibox accounts (spect/mb-login.js) keep it with its account and expiry */
				if (typeof window.lmMbAccSave === "function") window.lmMbAccSave("google", master.accessTokenGPlus);
				if (!(typeof window.lmMbLoginDone === "function" && window.lmMbLoginDone(mreq))) console.warn("[Master] Late multibox Google login kept for multibox only");
			}
			else{
				if (gapiAttemptGen !== liveAuthGen) return;
				var idToken = event.getAuthResponse().id_token;
                var profile = _lmDecodeJwtPayload(idToken) as LmGoogleIdProfile | null;
                if (!gapiPrevLogin && !paccMainRestoreMatches('google', profile?.sub || '')) return;
                if (typeof lmMbAccMainAllowed === 'function' && !lmMbAccMainAllowed('google', idToken)) {
                    if (gapiPrevLogin) {
                        options.loginIntent = gapiPrevLogin.loginIntent;
                        options.context = gapiPrevLogin.context;
                        self.updateStorage();
                    }
                    gapiPrevLogin = null;
                    if (!window.loggedIn) $("#helloContainer").attr("data-logged-in", "0");
                    return;
                }
                var restore = !gapiPrevLogin && paccMainRestoreCurrent() ? paccMainRestore : null;
				gapiPrevLogin = null;
				var attrVal = event.getBasicProfile().getImageUrl();
                paccMainRememberId('google', profile?.sub || '');
                self.updateStorage();
				paccMainForget();
				master.doLoginWithGPlus(idToken);
                paccMainAcceptRestored(restore);
				if (attrVal) {
					options.userInfo.picture = attrVal;
					self.updateStorage();
					$(".agario-profile-picture").attr("src", attrVal);
				}
				
				doGl()
				
				$("#helloContainer").attr("data-logged-in", "1");
				//$(".progress-bar-striped").width("100%");
				$("#login-facebook").attr("class", "menu-bar-button");
				$("#login-google").attr("class", "menu-bar-button barf");
				toastr.info('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("misc.login.loggedInTo", "Logged in to {0}!", ["Google"])));
				_lmSetLoggedIn(true, 'google login');
			}
        }
    }
    /** @type {LmOAuthOptions} */
    var options: LmOAuthOptions = {
        context: null,
        defaultProvider: "facebook",
        loginIntent: "0",
        userInfo: {
            socialToken: null,
            tokenExpires: "",
            level: "",
            xp: "",
            xpNeeded: "",
            name: "",
            picture: "",
            displayName: "",
            loggedIn: "0",
            socialId: ""
        }
    };
    /* Profile selection uses the existing main login owner. Keep its manually selected
     * account in memory while an explicit profile is in effect; never persist another token
     * or replace the saved Auto login intent in storeObjectInfo. */
    type PaccMainCredential = { id: string; provider: 'google' | 'facebook'; token: string; exp: number; picture: string; name: string; banked?: boolean };
    var paccMainBase: PaccMainCredential | null | undefined;
    // A Guest reload has no in-memory credential. Keep the explicit Auto intent
    // until a safe boundary, then allow one bounded provider restoration.
    var paccMainRestoreWanted = false;
    var paccMainRestore: { target: LmConnection; ws: string; gen: number; auth: number; deadline: number; id: string } | null = null;
    var paccMainFailureGen = -1;
    // Use the existing saved main-login record. This ID is only an account
    // reservation, never a credential or proof of a server login.
    function paccMainRememberId(provider: 'google' | 'facebook', id: string): void {
        options.userInfo['socialId'] = id && id.length <= 198 ? (provider === 'google' ? 'g:' : 'f:') + id : '';
        if (paccMainIsAgar()) options.userInfo['agarMainId'] = options.userInfo['socialId'];
    }
    function paccMainExpectedId(): string {
        if (paccMainBase) return paccMainBase.id;
        if (options.loginIntent !== '1' || !options.userInfo) return '';
        var id = options.userInfo['socialId'], prefix = options.context === 'google' ? 'g:' : options.context === 'facebook' ? 'f:' : '';
        return prefix && typeof id === 'string' && id.length > 2 && id.length <= 200 && id.indexOf(prefix) === 0 ? id : '';
    }
    // Reservation metadata in the existing saved-login record survives an
    // account-domain logout. It never authorizes or restores a credential.
    function paccMainSavedId(): string {
        var current = paccMainIsAgar() ? paccMainExpectedId() : '';
        var reserved = options.userInfo && options.userInfo['agarMainId'];
        return current || (typeof reserved === 'string' && /^[gf]:.+$/.test(reserved) && reserved.length <= 200 ? reserved : '');
    }
    self.lmMbPaccMainSavedId = paccMainSavedId;
    function paccMainRestoreMatches(provider: 'google' | 'facebook', id: string): boolean {
        // All implicit provider answers, including ordinary startup, must
        // match the known saved main identity. Explicit HUD login bypasses
        // this check, but still goes through the account-ownership check.
        var restoring = paccMainRestoreCurrent();
        var expected = restoring ? paccMainRestore!.id : paccMainExpectedId();
        if (!expected || expected === (provider === 'google' ? 'g:' : 'f:') + id) return true;
        if (!master.accessToken && !window.loggedIn) $("#helloContainer").attr("data-logged-in", "0");
        if (restoring) paccMainRestoreFailed();
        else {
            var alreadyFailed = paccMainFailureGen === (master.authGeneration || 0);
            paccMainMarkFailed();
            if (!alreadyFailed && window.toastr) toastr.warning(_lmMT("misc.login.mainRestoreFailed", "Main login could not be restored. Sign in again or choose Guest."));
        }
        return false;
    }
    function paccMainMarkFailed(): void {
        var lm = window.legendmod;
        if ((!paccMainIsAgar() && (!lm || lm.serverType !== 'expandingland')) || paccMainIsGuest()) return;
        if (paccMainFailureGen === (master.authGeneration || 0)) return;
        paccMainFailureGen = master.authGeneration || 0;
        if (typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh();
    }
    self.lmMbPaccMainState = function (): 'connecting' | 'reauth' | null {
        var lm = window.legendmod;
        if (paccMainIsGuest() || (!paccMainIsAgar() && (!lm || lm.serverType !== 'expandingland'))) return null;
        var confirming = paccMainAwaiting();
        if (confirming) return confirming.deadline > Date.now() ? 'connecting' : 'reauth';
        if (paccMainRestoreCurrent()) return 'connecting';
        // A realm logout intentionally clears credentials and implicit login
        // intent, not the saved main identity. Sign in explicitly on return.
        if (paccMainIsAgar() && options.loginIntent !== '1' && !master.accessToken && paccMainSavedId()) return 'reauth';
        if (paccMainFailureGen === (master.authGeneration || 0) ||
            (paccMainRestore && paccMainRestoreOwns(paccMainRestore) && paccMainRestore.deadline <= Date.now())) return 'reauth';
        return null;
    };
    function paccMainRestoreOwns(r: NonNullable<typeof paccMainRestore>): boolean {
        var lm = window.legendmod;
        return lm === r.target && paccMainIsAgar() && !paccMainIsGuest() && !lm.play &&
            lm.ws === r.ws && (lm._connectSeq || 0) === r.gen && (master.authGeneration || 0) === r.auth;
    }
    function paccMainRestoreCurrent(): boolean {
        var r = paccMainRestore;
        return !!r && r.deadline > Date.now() && paccMainRestoreOwns(r);
    }
    function paccMainImplicitAllowed(agar = paccMainIsAgar()): boolean {
        // The request's own realm must still be current. A native EL request
        // does not inherit an obsolete Agar.io restoration hold.
        var lm = window.legendmod;
        if (lm && (lm._accountDomainSwitchTimer || (lm.serverType && lm.serverType !== 'agario' && lm.serverType !== 'expandingland'))) return false;
        if (agar !== paccMainIsAgar()) return false;
        if (!agar) return true;
        if (paccMainIsGuest()) return false;
        if (paccMainRestore) return paccMainRestoreCurrent();
        return !paccMainRestoreWanted;
    }
    function paccMainRestoreFailed(): void {
        if (!paccMainRestoreCurrent()) return;
        paccMainRestore!.deadline = 0;
        paccMainCancelDeadline();
        paccMainMarkFailed();
        if (window.toastr) toastr.warning(_lmMT("misc.login.mainRestoreFailed", "Main login could not be restored. Sign in again or choose Guest."));
    }
    var paccMainChanging = false;
    var paccMainSeq = -1;
    var paccMainWs = '';
    // Profile-driven Automatic restoration owns confirmation on its exact connection.
    // The existing Play deadline also bounds confirmation after an accepted SDK answer.
    var paccMainConfirm: { target: LmConnection; auth: number; id: string; deadline: number } | null = null;
    // One UI-only wake at the existing deadline, including when no Play is queued.
    var paccMainDeadlineTimer: number | null = null;
    var paccMainBlockedPlay = false;
    var paccMainActiveId = '';
    var paccMainActiveRev: number | undefined;
    var paccMainRetiring: { socket: WebSocket; id: string } | null = null;
    self.lmMbPaccMainRetiringId = function (): string {
        if (paccMainRetiring && paccMainRetiring.socket.readyState >= 3) paccMainRetiring = null;
        return paccMainRetiring ? paccMainRetiring.id : '';
    };
    // A user login or logout supersedes a temporary profile choice.
    function paccMainForget(preservePreference?: boolean): void {
        paccMainBase = undefined;
        paccMainSeq = -1;
        paccMainConfirm = null;
        paccMainCancelDeadline();
        paccMainActiveId = '';
        paccMainActiveRev = undefined;
        paccMainBlockedPlay = false;
        paccMainRestoreWanted = false;
        paccMainRestore = null;
        paccMainFailureGen = -1;
        if (!preservePreference && paccMainIsAgar() && typeof window.lmMbPaccMainReset === 'function') window.lmMbPaccMainReset();
    }
    // A Guest/pending session may cross realms without the normal logout.
    // Retire that realm's implicit intent, but preserve the official reservation
    // and P1 policy. The destination uses its own native sign-in controls.
    self.lmMbPaccRealmLeave = function (): void {
        var keep = paccMainSavedId();
        paccMainForget(true);
        options.loginIntent = '0';
        options.context = null;
        options.userInfo['socialId'] = '';
        options.userInfo['agarMainId'] = keep;
        options.userInfo.picture = '';
        self.updateStorage();
    };
    // Removing a saved account must not resurrect its earlier Auto snapshot. The current
    // connection still owns its login; this only changes the future Auto choice.
    self.lmMbPaccMainRemoved = function (id: string): void {
        var saved = paccMainSavedId() === id;
        if (paccMainBase && paccMainBase.id === id) paccMainBase = null;
        // Removing the inactive saved main account is distinct from expiry.
        // Do not change a live main session merely because its bank entry
        // was removed. But a removed, inactive preference must not revive
        // via a subsequent implicit SDK response or page reload.
        if (saved && !master.accessToken && !lmMbAccMainSentId()) {
            paccMainRestoreWanted = false;
            if (paccMainRestore) paccMainRestore.deadline = 0;
            paccMainFailureGen = -1;
            options.loginIntent = '0';
            options.context = null;
            options.userInfo['socialId'] = '';
            options.userInfo['agarMainId'] = '';
            options.userInfo.picture = '';
            self.updateStorage();
            if (typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh();
        }
    };
    function paccMainCredential(): PaccMainCredential | null {
        var id = lmMbAccMainId(), token = master.accessToken;
        if (!id || !token || (master.context !== 'google' && master.context !== 'facebook')) return null;
        var provider: 'google' | 'facebook' = master.context === 'google' ? 'google' : 'facebook', p = provider === 'google' ? lmMbAccJwt(token) : null;
        var exp = p && typeof p.exp === 'number' ? p.exp * 1000 : master._lmFbExpiresAt || (master._tokenTime || 0) + LM_MB_ACC_OLD_AGE;
        return { id: id, provider: provider, token: token, exp: exp, banked: !!lmMbAccById(id),
            picture: options.userInfo && options.userInfo.picture || '', name: options.userInfo && typeof options.userInfo['name'] === 'string' ? options.userInfo['name'] : '' };
    }
    function paccMainBank(id: string): PaccMainCredential | null {
        var a = lmMbAccById(id);
        if (!a || !lmMbAccValid(a, Date.now())) return null;
        var p = a.provider === 'google' ? lmMbAccJwt(a.token) : null;
        return { id: a.id, provider: a.provider, token: a.token, exp: a.exp,
            picture: p && typeof p.picture === 'string' ? p.picture : '', name: a.name || '' };
    }
    // Reuse the existing Quick Respawn request/timer, even when its optional hotkey
    // feature is disabled: this is an explicitly requested Play, not a new setting.
    function paccMainPlanPlay(lm: LmConnection, idx: number, ws: string, generation: number, pending: boolean): LmQuickRequest | null {
        var app = window.application;
        if (!app || typeof app._lmQuickStart !== 'function' || typeof app._lmQuickCancel !== 'function') return null;
        var old = app._lmQuickReq;
        if (old && old.profileLogin && old.target === lm && old.generation === generation && app._lmQuickValid(old)) return old;
        var now = Date.now(), p1Mode = typeof window.lmMbPaccMainMode === 'function' ? window.lmMbPaccMainMode() : 'auto';
        var confirming = paccMainAwaiting();
        if (old && (old.target !== lm || old.deadline <= now || old.profileLogin)) old = null;
        var r: LmQuickRequest = {
            id: app._lmQuickSeq = (app._lmQuickSeq || 0) + 1,
            reason: 'profile-login', target: lm, socket: pending ? null : lm.socket,
            generation: generation, life: +lm._lmLife || 0, sourceUrl: ws,
            pendingConnect: pending, phase: pending ? 'waiting-connection' : 'waiting-ready',
            startedAt: now, deadline: Math.min(old ? old.deadline : now + 15000, now + 15000, confirming ? confirming.deadline : Infinity),
            profileLogin: { idx: idx, binding: p1Mode,
                auth: master.authGeneration || 0, account: lmMbAccMainId(),
                selection: typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers.selectCount || 0 : 0,
                background: !!app._lmBackgroundPlayDispatch, auto: !!app._lmAutoRespDispatch,
                quick: !!old && (!old.profileLogin || old.profileLogin.quick) }
        };
        app._lmQuickCancel('profile-login');
        app._lmQuickStart(r);
        return app._lmQuickReq === r ? r : null;
    }
    function paccMainAwaiting(): typeof paccMainConfirm {
        var lm = window.legendmod, c = paccMainConfirm;
        if (!c || !lm || c.target !== lm || !paccMainIsAgar() || paccMainIsGuest() ||
            paccMainSeq !== (lm._connectSeq || 0) || paccMainWs !== lm.ws ||
            c.auth !== (master.authGeneration || 0) || c.id !== lmMbAccMainId()) return null;
        if (lm.loginConfirmed && lmMbAccMainSentId() === c.id) {
            paccMainConfirm = null;
            paccMainCancelDeadline();
            paccMainFailureGen = -1;
            return null;
        }
        return c;
    }
    function paccMainCancelDeadline(): void {
        if (paccMainDeadlineTimer !== null) clearTimeout(paccMainDeadlineTimer);
        paccMainDeadlineTimer = null;
    }
    function paccMainWatchDeadline(): void {
        paccMainCancelDeadline();
        var c = paccMainConfirm, r = paccMainRestore, deadline = c ? c.deadline : r ? r.deadline : 0;
        if (!deadline) return;
        paccMainDeadlineTimer = setTimeout(function () {
            paccMainDeadlineTimer = null;
            if ((c && paccMainAwaiting() === c) || (r && paccMainRestore === r && paccMainRestoreOwns(r))) {
                if (typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh();
            }
        }, Math.max(0, deadline - Date.now()));
    }
    // Only the already accepted, current implicit restoration can extend the
    // hold across SDK success. The normal provider owner still handles login.
    function paccMainAcceptRestored(r: typeof paccMainRestore): void {
        var lm = window.legendmod;
        if (!r || lm !== r.target || !paccMainIsAgar() || paccMainIsGuest() ||
            lm.ws !== r.ws || (lm._connectSeq || 0) !== r.gen ||
            typeof lmMbAccMainId !== 'function' || typeof lmMbAccMainSentId !== 'function') return;
        var id = lmMbAccMainId();
        if (!id || (r.id && r.id !== id)) return;
        paccMainSeq = r.gen;
        paccMainWs = r.ws;
        paccMainConfirm = { target: lm, auth: master.authGeneration || 0, id: id, deadline: r.deadline };
        if (paccMainAwaiting()) paccMainWatchDeadline();
        if (typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh();
    }
    function paccMainReady(): boolean {
        var lm = window.legendmod;
        if (!lm || paccMainSeq !== (lm._connectSeq || 0) || paccMainWs !== lm.ws) return false;
        // A failed/retired transition must not disable the normal Play/reconnect recovery.
        return ((lm._lmConnState === 'connecting' || lm._lmConnState === 'handshaking') &&
            (!lm.isSocketOpen() || !lm.clientKey)) ||
            (!!paccMainAwaiting() && lm.isSocketOpen() && !!lm.clientKey);
    }
    self.lmMbPaccMainChanging = function (): boolean {
        var blocked = paccMainBlockedPlay;
        paccMainBlockedPlay = false;
        return blocked || paccMainChanging || paccMainReady();
    };
    self.lmMbPaccMainApply = function (fromPlay?: boolean): boolean {
        var lm = window.legendmod;
        if (fromPlay) paccMainBlockedPlay = false;
        if (!lm || lm.serverType !== 'agario' || lm.isLegendWorld ||
            typeof lmMbPaccGet !== 'function' || typeof lmMbProfileIdx !== 'function' ||
            !self.core || typeof self.core.connect !== 'function' || !lm.ws ||
            typeof window._clearAccountDomainRuntime !== 'function') return false;
        var p1Mode = typeof window.lmMbPaccMainMode === 'function' ? window.lmMbPaccMainMode() : 'auto';
        if (!fromPlay && p1Mode === 'auto' && paccMainBase === undefined && !master.accessToken &&
            options.loginIntent === '1' && options.context && !paccMainRestoreCurrent()) paccMainRestoreWanted = true;
        if (p1Mode === 'guest') {
            paccMainFailureGen = -1;
            if (paccMainRestore) {
                paccMainRestore.deadline = 0;
                paccMainRestoreWanted = true;
            }
        } else if (paccMainRestore && paccMainRestore.deadline > 0 &&
            (paccMainRestore.target !== lm || paccMainRestore.gen !== (lm._connectSeq || 0) || paccMainRestore.ws !== lm.ws)) {
            // The old answer cannot apply to the new socket. Retry at the next
            // safe Play boundary rather than treating a realm switch as failure.
            paccMainRestore.deadline = 0;
            paccMainRestoreWanted = true;
        }
        if (lm.play) return false;
        var app = window.application;
        if (fromPlay && app && app._lmQuickReq && app._lmQuickReq.profileLogin && !app._lmProfilePlayDispatch &&
            app._lmQuickValid(app._lmQuickReq)) {
            paccMainBlockedPlay = true;
            return true;
        }
        var confirming = paccMainAwaiting();
        if (confirming && confirming.deadline <= Date.now() &&
            (lm.isSocketOpen() || lm._lmConnState === 'connecting' || lm._lmConnState === 'handshaking')) {
            // Do not renew a bounded Play or spawn as Guest on an unconfirmed social session.
            // A deliberate Guest selection, a fresh official sign-in, or a confirmed late
            // server reply can resolve it. A timed-out Play is never automatically replayed.
            if (fromPlay) {
                var alreadyTimedOut = paccMainFailureGen === (master.authGeneration || 0);
                paccMainMarkFailed();
                if (!alreadyTimedOut && window.toastr) toastr.warning(_lmMT("misc.login.mainRestoreFailed", "Main login could not be restored. Sign in again or choose Guest."));
                paccMainBlockedPlay = true;
            }
            return true;
        }
        if (paccMainChanging || paccMainReady()) {
            if (fromPlay) {
                paccMainBlockedPlay = true;
                var at = lmMbProfileIdx(lm);
                if (!paccMainChanging && at >= 0) paccMainPlanPlay(lm, at, lm.ws, lm._connectSeq || 0, !lm.socket);
            }
            return true;
        }
        var idx = lmMbProfileIdx(lm);
        if (idx < 0) return false;
        var base = paccMainBase;
        if (p1Mode !== 'guest' && base === undefined) {
            if (master.accessToken || lm.loginConfirmed || options.loginIntent !== '1' || !options.context) return false;
            if (paccMainRestoreCurrent()) {
                if (fromPlay) paccMainBlockedPlay = true;
                return !!fromPlay;
            }
            if (!paccMainRestoreWanted) {
                if (fromPlay && paccMainRestore && (paccMainRestoreOwns(paccMainRestore) ||
                    (paccMainRestore.deadline === 0 && paccMainRestore.auth === (master.authGeneration || 0) &&
                        paccMainFailureGen === paccMainRestore.auth))) {
                    // Failure retires the provider request, not the selected
                    // account. A replacement socket in the same realm does
                    // not supersede a settled failure in this auth generation.
                    var alreadyFailed = paccMainFailureGen === (master.authGeneration || 0);
                    paccMainRestore.deadline = 0;
                    paccMainCancelDeadline();
                    paccMainMarkFailed();
                    if (!alreadyFailed && window.toastr) toastr.warning(_lmMT("misc.login.mainRestoreFailed", "Main login could not be restored. Sign in again or choose Guest."));
                    paccMainBlockedPlay = true;
                    return true;
                }
                return false;
            }
            // Never interrupt a dispatched Play, another login, or an unfinished handshake.
            if (!lm.isSocketOpen() || !lm.clientKey || window.MultiPending ||
                (typeof _lmMbAccReq !== 'undefined' && _lmMbAccReq) || master._lmTokenDropped ||
                (!fromPlay && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && lmMbPlayers.p1PlayInFlight?.())) {
                if (fromPlay) paccMainBlockedPlay = true;
                return !!fromPlay;
            }
            paccMainRestoreWanted = false;
            // A new explicit main login intent invalidates older startup callbacks.
            master.authGeneration = (master.authGeneration || 0) + 1;
            paccMainRestore = { target: lm, ws: lm.ws, gen: lm._connectSeq || 0,
                auth: master.authGeneration, deadline: Date.now() + 15000, id: paccMainExpectedId() };
            paccMainFailureGen = -1;
            paccMainWatchDeadline();
            if (options.context === 'facebook') login();
            else if (options.context === 'google') {
                if (_lmUseGis()) { if (_lmGisStartupPrompt) _lmGisStartupPrompt(); }
                else if (api && typeof api.isSignedIn?.get === 'function') {
                    if (api.isSignedIn.get()) {
                        gapiAttemptGen = master.authGeneration;
                        gapiAttemptAgar = paccMainIsAgar();
                        transform(api.currentUser.get() as LmGapiUser);
                    } else get();
                }
            }
            // The provider may answer asynchronously. Do not send an implicit Guest
            // spawn or replay a Play against a changed identity. The next explicit
            // Play proceeds once sign-in completes (or the bounded attempt ends).
            if (fromPlay && (!master.accessToken || paccMainAwaiting())) {
                paccMainBlockedPlay = true;
                if (window.toastr) toastr.info(_lmMT("misc.login.mainRestoring", "Restoring main login. Press Play again when signed in."));
                return true;
            }
            return false;
        }
        // Never retire a live cell or a Play already on its way because a profile was browsed.
        if (!fromPlay && typeof lmMbPlayers !== 'undefined' && lmMbPlayers &&
            typeof lmMbPlayers.p1PlayInFlight === 'function' && lmMbPlayers.p1PlayInFlight()) return false;
        if (!lm.isSocketOpen() || !lm.clientKey) return false;
        var current = paccMainCredential(), next: PaccMainCredential | null = null;
        // Unknown current identity is not a safe candidate for a profile-driven transfer.
        if ((master.accessToken || lm.loginConfirmed) && !current) return false;
        if (p1Mode === 'auto' && base) {
            // An existing bank record is authoritative, including its invalidation.
            // Only a genuinely unbanked main login may use the retained snapshot.
            next = paccMainBank(base.id) || (!base.banked && !lmMbAccById(base.id) && base.exp - LM_MB_ACC_SKEW > Date.now() ? base : null);
        } else if (p1Mode === 'auto') {
            next = current;
        }
        // The saved assignment survives a Guest fallback. Do not displace any live owner.
        if (next && lmMbAccSecondaryUser(next.id)) next = null;
        var sentId = lmMbAccMainSentId();
        if (p1Mode === 'auto' && base && !next && !current && !sentId) {
            // The retained account is expired, refused, or currently
            // unavailable. Do not retry its old token or silently describe
            // this as an ordinary Guest preference. A deliberate HUD sign-in
            // or a newly valid eligible bank entry can resolve it.
            var alreadyFailed = paccMainFailureGen === (master.authGeneration || 0);
            paccMainMarkFailed();
            if (!alreadyFailed && window.toastr) toastr.warning(_lmMT("misc.login.mainRestoreFailed", "Main login could not be restored. Sign in again or choose Guest."));
        }
        if ((current ? current.id : '') === (next ? next.id : '') &&
            ((!lm.accessTokenSent && !lm.loginConfirmed && !sentId) || sentId === (next ? next.id : ''))) {
            if (p1Mode === 'auto' && (next || base === null)) paccMainForget();
            return false;
        }
        // If no social token has gone out on this socket yet, switch to Guest locally without forcing a reconnect.
        if (p1Mode === 'guest' && !next && !lm.accessTokenSent && !lm.loginConfirmed && !sentId) {
            if (base === undefined) paccMainBase = current;
            paccMainActiveId = '';
            paccMainActiveRev = undefined;
            lm.loginConfirmed = false;
            window._clearAccountDomainRuntime('official');
            master.authGeneration = (master.authGeneration || 0) + 1;
            master.fbUsers = [];
            delete master._lmFbFriendsGen;
            master._lmMonitorProfile = null;
            master._lmTokenDropped = null;
            master._lmFbScheduleRefresh(0);
            master._lmFbUserId = '';
            gapiPrevLogin = null;
            if (typeof self._lmGisReset === 'function') self._lmGisReset();
            continuelogout();
            $("#helloContainer").attr("data-logged-in", "0");
            $("#login-facebook, #login-google").attr("class", "menu-bar-button");
            master.context = '';
            master.accessToken = null;
            master._tokenTime = 0;
            if (typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh();
            return false;
        }
        // A pending login owns its callbacks; retry the profile choice at the next safe
        // user action instead of cancelling somebody else's login.
        if (window.MultiPending || (typeof _lmMbAccReq !== 'undefined' && _lmMbAccReq) || master._lmTokenDropped || self.lmMbPaccMainRetiringId!()) {
            if (fromPlay) paccMainBlockedPlay = true;
            return !!fromPlay;
        }
        // A same-arena reconnect may keep the other players; refuse any transition that
        // would move or remove them (for example after a handshake-version change).
        if (typeof lmMbUnits === 'function' && lmMbUnits().length &&
            (typeof lm._lmMbCarryFor !== 'function' || lm._lmMbCarryFor(lm.ws, 'agario') !== 'keep')) {
            if (fromPlay) paccMainBlockedPlay = true;
            return !!fromPlay;
        }
        var ws = lm.ws, seq = lm._connectSeq || 0, auth = master.authGeneration || 0;
        paccMainChanging = true;
        if (fromPlay) paccMainBlockedPlay = true;
        try {
            // Reserve the original Auto preference only after the safe boundary is known.
            if (base === undefined) paccMainBase = current;
            // Do not display or operate on a previous account while the new socket authenticates.
            lm.loginConfirmed = false;
            window._clearAccountDomainRuntime('official');
            if (window.legendmod !== lm || (lm._connectSeq || 0) !== seq || lm.ws !== ws ||
                (master.authGeneration || 0) !== auth) return true;
            master.authGeneration = auth + 1;
            master.fbUsers = [];
            delete master._lmFbFriendsGen;
            master._lmMonitorProfile = null;
            master._lmTokenDropped = null;
            master._lmFbScheduleRefresh(0);
            master._lmFbUserId = '';
            gapiPrevLogin = null;
            if (typeof self._lmGisReset === 'function') self._lmGisReset();
            continuelogout();
            $("#helloContainer").attr("data-logged-in", "0");
            $("#login-facebook, #login-google").attr("class", "menu-bar-button");
            if (next) {
                if (next.provider === 'google') master.doLoginWithGPlus(next.token, true);
                else master.doLoginWithFB(next.token, Math.max(1, Math.floor((next.exp - Date.now()) / 1000)), next.id.slice(2), true);
                _lmSetProfileName(next.name);
                if (next.picture) $(".agario-profile-picture").attr("src", next.picture);
                $(next.provider === 'google' ? "#login-google" : "#login-facebook").attr("class", "menu-bar-button barf");
            } else {
                master.context = '';
                master.accessToken = null;
                master._tokenTime = 0;
            }
            paccMainActiveId = next ? next.id : '';
            paccMainActiveRev = next ? lmMbAccById(next.id)?.rev : undefined;
            if (p1Mode === 'auto' && (next || base === null)) { paccMainBase = undefined; paccMainActiveId = ''; paccMainActiveRev = undefined; }
            // The core's close-wait can finish before the native socket actually closes.
            // Keep the retiring identity reserved until real closure, not just a generation change.
            if (sentId && lm.socket && lm.socket.readyState < 3) paccMainRetiring = { socket: lm.socket, id: sentId };
            // Do not send an account token to the old authenticated connection. The existing
            // connect() close-wait and handshake/login route owns all network activity.
            var deferred = fromPlay ? paccMainPlanPlay(lm, idx, ws, seq + 1, true) : null;
            var wasQuick = app && app._lmQuickConnecting;
            if (deferred && app) app._lmQuickConnecting = true;
            try { self.core.connect(ws); }
            finally { if (deferred && app) app._lmQuickConnecting = !!wasQuick; }
            // If connect was superseded before its own generation committed, retire the
            // request; never adopt an unrelated arena or later generation.
            if (deferred && app && app._lmQuickReq === deferred) {
                if ((lm._connectSeq || 0) !== deferred.generation || (lm.ws && lm.ws !== ws)) app._lmQuickCancel('superseded-connect');
                else if (deferred.profileLogin && typeof lmMbPlayers !== 'undefined' && lmMbPlayers &&
                    lmMbPlayers.selectWhy === 'session' && lmMbPlayers.selectCount === deferred.profileLogin.selection + 1 &&
                    typeof lmMbUnits === 'function' && !lmMbUnits().length) {
                    // The solo connection reset selects P1 automatically, once. This is
                    // not a newer user choice; do not cancel the original explicit Play.
                    deferred.profileLogin.selection = lmMbPlayers.selectCount;
                }
            }
            if ((lm._connectSeq || 0) === seq + 1 && (!lm.ws || lm.ws === ws)) {
                paccMainSeq = seq + 1;
                paccMainWs = ws;
                paccMainConfirm = next ? { target: lm, auth: master.authGeneration || 0, id: next.id, deadline: deferred ? deferred.deadline : Date.now() + 15000 } : null;
                if (paccMainConfirm) paccMainWatchDeadline();
                else paccMainCancelDeadline();
            } else { paccMainSeq = -1; paccMainConfirm = null; paccMainCancelDeadline(); }
            if (typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh();
            return true;
        } catch (e) {
            console.error('[Master] Profile account transition failed:', e);
            return true;
        } finally {
            paccMainChanging = false;
        }
    };
    /* Refusing a profile's temporary account must not clear the original saved login.
     * The existing realm recovery owns the following guest connection, not this helper. */
    self.lmMbPaccMainRefused = function (): boolean {
        if (paccMainBase === undefined || !paccMainActiveId ||
            typeof window._clearAccountDomainRuntime !== 'function') return false;
        var a = lmMbAccById(paccMainActiveId);
        if (a && a.rev === paccMainActiveRev) { a.exp = 0; a.failAt = Date.now(); }
        paccMainActiveId = '';
        paccMainActiveRev = undefined;
        paccMainSeq = -1;
        window._clearAccountDomainRuntime('official');
        master.authGeneration = (master.authGeneration || 0) + 1;
        master._lmFbScheduleRefresh(0);
        master._lmFbUserId = '';
        master.fbUsers = [];
        delete master._lmFbFriendsGen;
        master._lmMonitorProfile = null;
        master._lmTokenDropped = null;
        master.context = '';
        master.accessToken = null;
        master._tokenTime = 0;
        continuelogout();
        $("#helloContainer").attr("data-logged-in", "0");
        $("#login-facebook, #login-google").attr("class", "menu-bar-button");
        if (typeof lmMbPaccRefresh === 'function') lmMbPaccRefresh();
        return true;
    };
    function _lmLsGet(key: string): string | null {
        try { return self.localStorage ? self.localStorage.getItem(key) : null; }
        catch (e) { return null; }
    }
    function _lmLsSet(key: string, val: string): void {
        try { if (self.localStorage) self.localStorage.setItem(key, val); }
        catch (e) { }
    }
    function _lmLsRemove(key: string): void {
        try { if (self.localStorage) self.localStorage.removeItem(key); }
        catch (e) { }
    }
    function _lmSaveUserProfile(first: string, last: string, uid: string, gender?: string): void {
        if (first) _lmLsSet("userfirstname", first);
        if (last) _lmLsSet("userlastname", last);
        if (uid) _lmLsSet("userid", uid);
        if (gender != null) _lmLsSet("usergender", gender);
    }
    self.getStorage = function() {
        var raw = _lmLsGet("storeObjectInfo");
        if (null !== raw) {
            /* a damaged or "null" value used to throw here and break every login */
            try {
                var stored: LmOAuthOptions | null = JSON.parse(raw);
                if (stored && typeof stored === "object") {
                    if (!stored.userInfo || typeof stored.userInfo !== "object") stored.userInfo = {};
                    options = stored;
                }
            } catch (e) {
                _lmLsRemove("storeObjectInfo");
            }
        }
    };
    self.updateStorage = function() {
        /* a full (or blocked) storage threw here, inside the Facebook / Google answer, before the login itself
         * ran: the popup succeeded and the player stayed a guest. Only the saved login is lost then. */
        try { self.localStorage.setItem("storeObjectInfo", JSON.stringify(options)); }
        catch (e) { console.warn("[Master] The login could not be saved for the next visit:", e); }
    };
    self.logout = function(logoutOpts?: LmLogoutOptions) {
        /* Don't nuke login state during game server reconnect —
         * reconnect() can trigger FB.getLoginStatus which calls logout
         * when FB cookies expire, killing the Google session too.
         * AUTH-04 fix: a manual logout (window._isUserManualLogout) must
         * always go through, even while reconnecting. Only block the
         * spurious logouts triggered by FB/Google SDK callbacks.
         * AUTH-REALM11: so must a logout its caller asked for (lmIntended: master,
         * after the realm refused the account). */
        var askedQuiet = !!logoutOpts && logoutOpts.lmQuiet === true;   /* lmQuiet: the caller shows its own toast */
        if (!window._isUserManualLogout && !(logoutOpts && logoutOpts.lmIntended === true) && (window._lwReconnecting || window._lwAuthRetrying)) {
            console.log("[Master] logout() blocked — reconnecting");
            return;
        }
        var realmSwitch = !!window._isChangingToPrivateServer || !!logoutOpts?.lmRealmSwitch;
        var keepAgarId = realmSwitch || !paccMainIsAgar() ? paccMainSavedId() : '';
        paccMainForget(realmSwitch);
        /* The account's data goes through its one reset (agar-auth.js _clearAccountDomainRuntime: user, level, XP,
         * rewards, quests, potions, leagues). On Legend Mod's own sites agar-auth.js's logout wrapper runs it before
         * this; on agar.io that wrapper is not installed, so this logout runs it, once (owner 2026-12-16: logged
         * out, the Profiles tab still showed the old account's level, Claim All, rewards and potions). A server
         * switch (ws-client.js _isChangingToPrivateServer) ran it already; its flag is spent here, as the wrapper
         * does. Before authGeneration moves: the reset's deferred provider clear expects this logout's one step. */
        if (!window.legendModFromWebsite) {
            var switchReset = !!window._isChangingToPrivateServer;
            window._isChangingToPrivateServer = false;
            if (!switchReset && typeof window._clearAccountDomainRuntime === "function") {
                try { window._clearAccountDomainRuntime("logout"); } catch (e) {
                    console.warn("[Master] Account reset on logout failed:", e);
                }
            }
        }
        /* Invalidate in-flight OAuth/profile callbacks and UI state immediately at logout start. */
        if (typeof master !== "undefined" && master) {
            master.authGeneration = (master.authGeneration || 0) + 1;
        } else {
            self._lmAuthGen = (self._lmAuthGen || 0) + 1;
        }
        gapiMultiReq = null;
        gapiPrevLogin = null;
        /* a multibox unit waiting for its login popup is let go now, not after its 60 s wait (the
         * wait's owner frees MultiPending) */
        if (window.MultiPending) window.MultiPending._lmLoginEnd(true);
        if (typeof self._lmGisReset === "function") self._lmGisReset();
        if (options.context === "google" && api) {
            api.signOut();
        }
        /* Google Identity Services (own domains): without this, the next click picks the same
         * account again automatically and the player cannot switch accounts */
        if (self.google && self.google.accounts && self.google.accounts.id) {
            try { self.google.accounts.id.disableAutoSelect(); } catch (e) { }
        }
        _lmLsRemove("storeObjectInfo");
        /* the in-memory copy would be written back by the next updateStorage() */
        options.loginIntent = "0";
        options.context = null;
        if (options.userInfo) {
            options.userInfo.picture = ""; options.userInfo['socialId'] = "";
            options.userInfo['agarMainId'] = keepAgarId;
        }
        // Keep only non-credential reservation metadata, not the departed
        // realm's login intent. Native domain logout still ends its session.
        if (keepAgarId) self.updateStorage();
        $("#helloContainer").attr("data-logged-in", "0");
		$('.progress-bar-star3').text(0);
		$('.progress-bar-star2').text(0);
        $(".progress-bar-striped").width("0%");
		$(".progress-bar-striped2").width("0%");
        $("#login-facebook").attr("class", "menu-bar-button");
        $("#login-google").attr("class", "menu-bar-button");
        /* No toast when nothing was logged in (server switch cleanup), and one toast
         * for a burst of logout() calls. */
        if (!window._lmQuietLogout && !askedQuiet && !(Date.now() - (self._lmLogoutToastAt || 0) < 3000)) {
            self._lmLogoutToastAt = Date.now();
            toastr.info('<b>[' + _lmG1e(_lmMT('pack.server', 'SERVER')) + ']:</b> ' + _lmG1e(_lmMT("misc.login.loggedOut", "Logged out!")));
        }
		potionsLogout();
        master.logout();
		continuelogout();
        if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh();
    };
    self.facebookLogin = function() {
        /* before the SDK is ready: "still loading" until its script has been seen to fail (fbSdkFailed) */
        var _lmFbMsg = fbSdkFailed ? _lmMT("misc.login.fbBlocked", "Facebook login is blocked in your browser. Please check your extensions (ad/tracker blockers) and try again.")
            : _lmMT("misc.login.fbLoading", "Facebook is still loading. Please try again in a moment.");
        if (window.toastr) toastr.warning(_lmFbMsg); else alert(_lmFbMsg);
    };
	
	// FB/Google OAuth init — always run, including on private servers
	// (previously guarded by !legendModFromWebsite, which blocked login)
    self.fbAsyncInit = function() {
        /* once (FB.init and the saved login's status check): the SDK may call this again after _lmFbLateInit ran it */
        if (l) return;
        self.FB.init({
            appId: headers.fb_app_id,
            cookie: true,
            xfbml: true,
            status: true,
            /* same Graph API version as agar.io's own client for this app id
             * (agario/bundle_start.js FB.init); v2.8 expired in 2019 */
            version: "v3.2"
        });
        l = true;
        login();
    };
    /* The SDK was in the page before this script (a userscript that started partial or late on agar.io:
     * agar.io's bundle had loaded it, or another page script did): it called its fbAsyncInit before
     * ours existed and will not call ours. Our init runs now, once; until then every click said
     * "blocked" (the stub above). */
    function _lmFbLateInit(): boolean {
        if (l || !self.FB || typeof self.FB.init !== "function" || typeof self.FB.login !== "function") return false;
        self.fbAsyncInit();
        return true;
    }
    _lmFbLateInit();
    self.gapiAsyncInit = function() {
        self.getStorage();
        setup();
    };

    /* Early login-state restoration from localStorage.
     * This runs BEFORE FB/Google SDKs load, so the UI immediately shows
     * the user's saved profile picture, name, and login state instead of
     * flashing "Guest" until the SDK callback fires. */
    (function earlyRestore() {
        self.getStorage();
        paccMainRestoreWanted = options.loginIntent === "1" && !!options.context && paccMainIsGuest();
        var restored = options.loginIntent === "1" && !!options.context && !paccMainIsGuest();
        if (restored) {
            /* User was logged in last session — restore UI */
            if (options.userInfo && options.userInfo.picture) {
                $(".agario-profile-picture").attr("src", options.userInfo.picture);
            }
            var savedName = _lmLsGet("userfirstname");
            if (savedName) {
                _lmSetProfileName(savedName);
            }
            $("#helloContainer").attr("data-logged-in", "1");
        }
        /* 10 s after the page's scripts ran (the SDKs load from then on): no Facebook SDK (_lmFbSdkCheck, on
         * every page), no Google library (GIS on our sites, gapi.auth2 on agar.io): the saved login is not
         * real; a late SDK still logs in and sets "1" again */
        var sdkCheck = function () {
            if (!l) _lmFbSdkCheck(0);
            if (restored) setTimeout(function () {
                if (options.context === "google" && !(_lmUseGis() ? (self.google && self.google.accounts && self.google.accounts.id) : api)) _lmLoginSdkMissing("google");
            }, 10000);
            /* agar.io's gapi.auth2: its silent sign-in has as long as GIS's startup wait (15 s); no Google token by
             * then (its init failed, its answer never came) is not signed in (_lmGapiNoLogin) */
            if (restored && options.context === "google" && !_lmUseGis()) {
                var restoreGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
                setTimeout(function () { _lmGapiNoLogin(restoreGen); }, 15000);
            }
        };
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sdkCheck);
        else sdkCheck();
    })();
	

function continuelogout(){
        _lmSetProfileName("");
		
        $("#UserProfileUID1").val("");
		$("#replayuid").val("")
		
		$("#UserProfileUUID1").val("");	
        $(".agario-profile-picture").attr('src', 'https://jimboy3100.github.io/LMexpress/assets/icons/profilepic_guest.png');
		$("#stats-content").html("");
		$("#user-info").html("");	
		/* #204: the last account's stats and info are not kept for a language change or the next account */
		var _lmLo = window.legendmod;
		if (_lmLo) { _lmLo._lmStatsView = undefined; _lmLo._lmUserInfoView = undefined; }
		/* nor its badges (button, window) and daily trophy line (stats/history-badges.js) */
		if (typeof window._lmBadgesReset === 'function') window._lmBadgesReset();
		/* nor its last game's challenge results (agar-config/config-challenges.js, world/proto-arena.js),
		 * which the Challenges window (economy/challenges.js) showed to the next account; an open one closes */
		window._lmLastChallengeEvaluation = null;
		delete window._lmLastGameOverField;
		var _lmChModal = document.getElementById('lm-challenges-modal');
		if (_lmChModal) _lmChModal.remove();
		$(".vanilla-skin-preview").attr('src', 'https://jimboy3100.github.io/LMexpress/assets/icons/profilepic_guest.png');
		$('.progress-bar-star').text("");
		$(".agario-profile-name-container").html('<div class="agario-profile-name"></div>'+
                                        '<div id="coins" style="display: inline-block;">💰000</div>'+
                                        '<div id="dna" style="display: inline-block;">🧬000</div>'+
                                        '<div id="trophy" style="display: inline-block;">🏆000</div>')
		$("#quest-active").html('')
		$("#player-skins").html('');
		
}
function doFB(expectedAuthGen?: number): void;
function doFB() {
    var expectedAuthGen = arguments.length > 0 ? arguments[0] : undefined;
    var fbGen = expectedAuthGen != null
        ? expectedAuthGen
        : ((typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0));
    var monitorToken = window.master && window.master.accessToken;

    FB.api('/me', {
        fields: 'first_name, last_name, gender, id'
    }, /** @param {LmFbMe | null | undefined} fbresponse */ function(fbresponse: LmFbMe | null | undefined) {
        var nowAuthGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
        if (nowAuthGen !== fbGen || options.loginIntent !== "1" || options.context !== "facebook") return;
        var firstName = fbresponse && fbresponse.first_name || "";
        var lastName = fbresponse && fbresponse.last_name || "";
        var facebookID = fbresponse && fbresponse.id || "";
        var gender = fbresponse && fbresponse.gender || "";
        _lmRememberMonitorProfile("facebook", facebookID, firstName, lastName, monitorToken);

        /* without an access token Graph returns a grey silhouette for app-scoped ids; the
         * tokened /me/picture result (stored in options) is the real one, so keep it */
        $(".agario-profile-picture").attr('src', (options.userInfo && options.userInfo.picture) || ('https://graph.facebook.com/' + encodeURIComponent(facebookID) + '/picture?type=large'));
        _lmSetProfileName(firstName);
        $("#UserProfileUID1").val(facebookID);
		$("#replayuid").val(facebookID)
		
		if (window.userid == facebookID){
			if (typeof setLevelProgressBar === 'function') setLevelProgressBar();
		}		
		userfirstname = firstName;
        userlastname = lastName;
        userid = facebookID;
        usergender = gender;
        if (userfirstname != null) _lmLsSet("userfirstname", userfirstname);
        if (userlastname != null) _lmLsSet("userlastname", userlastname);
        if (userid != null) _lmLsSet("userid", userid);
        if (usergender != null) _lmLsSet("usergender", usergender);
        return userid;

    });

	FB.api('/me/friends', /** @param {{ data?: LmFbFriend[] } | null | undefined} response */ function(response: { data?: LmFbFriend[] } | null | undefined){
		var nowFriendsGen = (typeof master !== "undefined" && master) ? (master.authGeneration || 0) : (self._lmAuthGen || 0);
		if (nowFriendsGen !== fbGen || options.context !== "facebook") return;
		if (response && response.data && window.master) window.master.fbUsers = response.data;
		/* #257 FB-R06: this login's list is known now (an answer without a list too: the one we have,
		 * this account's or empty, goes); sent on the connection once the server acknowledged the login */
		if (window.master) window.master._lmFbFriendsGen = fbGen;
		if (window.legendmod && typeof window.legendmod._lmFbIdsSync === "function") window.legendmod._lmFbIdsSync();
	}, {scope: 'user_friends'});	
}
/* Same as doGl(), for a Google Identity Services login: the profile comes from the
 * ID token payload (sub = the Google user id that getId() returned). */
/** @param {LmGoogleIdProfile | null | undefined} p */
function _lmApplyGoogleProfile(p: LmGoogleIdProfile | null | undefined) {
    p = p || {};
    var GgImg = p.picture || "";
    var GgProfileName = p.given_name || p.name || "";
    var GgProfileSurName = p.family_name || "";
    var GgUID = p.sub || "";
    _lmRememberMonitorProfile("google", GgUID, p.given_name || "", GgProfileSurName, window.master && window.master.accessToken);
    if (GgImg) $(".agario-profile-picture").attr('src', GgImg);
    _lmSetProfileName(GgProfileName);
    $("#UserProfileUID1").val(GgUID);
    $("#replayuid").val(GgUID);
    if (GgUID && window.userid == GgUID) {
        if (typeof setLevelProgressBar === 'function') setLevelProgressBar();
    }
    userfirstname = GgProfileName;
    userid = GgUID;
    userlastname = GgProfileSurName;
    _lmSaveUserProfile(userfirstname, userlastname, userid);
}

function doGl() {
	var GgImg = window.gapi.auth2.getAuthInstance().currentUser.get().getBasicProfile().getImageUrl();
	var GgProfileName = window.gapi.auth2.getAuthInstance().currentUser.get().getBasicProfile().getGivenName(); //First Name
	var GgProfileSurName = window.gapi.auth2.getAuthInstance().currentUser.get().getBasicProfile().getFamilyName(); //Last Name
	var GgUID = window.gapi.auth2.getAuthInstance().currentUser.get().getId();
    _lmRememberMonitorProfile("google", GgUID, GgProfileName, GgProfileSurName, window.master && window.master.accessToken);

	$(".agario-profile-picture").attr('src', GgImg);	
	_lmSetProfileName(GgProfileName);
	
	$("#UserProfileUID1").val(GgUID);
	$("#replayuid").val(GgUID)
	
	if (window.userid == GgUID){
		if (typeof setLevelProgressBar === 'function') setLevelProgressBar();
    }
    userfirstname = GgProfileName;
    userid = GgUID;
    userlastname = GgProfileSurName;
    if (userfirstname != null) _lmLsSet("userfirstname", userfirstname);
    if (userlastname != null) _lmLsSet("userlastname", userlastname);
    if (userid != null) _lmLsSet("userid", userid);
    return userid;

}
    window.continuelogout = continuelogout;
    window.doFB = doFB;
    window._lmApplyGoogleProfile = _lmApplyGoogleProfile;
    window.doGl = doGl;
    window._lmMaster_oauth = true;
    window._lmMasterBootReady = window._lmMaster_config === true && window._lmMaster_client === true && !isPageFailed();
})(window);
