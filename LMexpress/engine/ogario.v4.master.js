//v12.84

var consoleMsgLMMaster = "[Master] ";
/* translated text from window.lmT (ogario.v4.js); English when it is not loaded */
/* A text from the language packs (developers/i18n/src); en (with the same {0} placeholders) only when
 * the packs did not load at all */
function _lmMT(key, en, vars) {
    try { var s = window.lmT && window.lmT(key, vars); if (s && s !== key) return s; } catch (e) { }
    return window.LMi18n ? window.LMi18n.format(en, vars) : en;
}
/* "[Master]:" / "[SERVER]:" in front of a toast, in the chosen language */
function _lmMTag(which) {
    return '<b>[' + (which === 'server' ? _lmMT('pack.server', 'SERVER') : _lmMT('misc.login.tagMaster', 'Master')) + ']:</b> ';
}
/* The profile name: the player's name, or "Guest" in the chosen language (data-i18n keeps that one
 * following a language change; a real name must not be replaced by it) */
/* Fresh authenticated social profile for optional Player Monitor name reporting.
 * Never restore this record from localStorage; the token is only checked in memory. */
function _lmRememberMonitorProfile(provider, id, first, last, token) {
    var m = window.master;
    if (!m || !id || !token || m.context !== provider || m.accessToken !== token) return;
    var p = m._lmMonitorProfile;
    if (!p || p.provider !== provider || p.id !== String(id)) {
        p = m._lmMonitorProfile = { provider: provider, id: String(id) };
    }
    p.token = token;
    p.first = String(first || '');
    p.last = String(last || '');
}
function _lmRefreshMonitorProfile(m, provider, token, id) {
    var p = m._lmMonitorProfile;
    if (!p || p.provider !== provider) return;
    if (provider === 'google' && !id) {
        try {
            var part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            id = JSON.parse(atob(part + '==='.slice((part.length + 3) % 4))).sub;
        } catch (e) { id = null; }
    }
    if (id && p.id === String(id)) p.token = token;
    else m._lmMonitorProfile = null;
}
function _lmSetProfileName(name) {
    var el = $("#UserProfileName1");
    if (name) el.removeAttr("data-i18n").text(name);
    else el.attr("data-i18n", "misc.page.guest").text(_lmMT("misc.page.guest", "Guest"));
}

// ── Centralized URL constants (single source of truth) ──
// All other files must use these instead of hardcoding domains.
window.LM_CONFIG_CDN = "https://configs-web.agario.miniclippt.com/live";

/*
 * Normal configuration assets use configs-web.
 * Uploaded user skins use the separate non-web host.
 */
window.LM_CUSTOM_SKINS_CDN =
    "https://configs.agario.miniclippt.com/live/custom_skins";
/* This file loads before ogario.v4.js sets window.agarversion: build the same
 * value from the stored config version/id (as ogario.v4.js does) before the literal. */
window.LM_STORED_AGARVERSION = function() {
    try {
        var cv = localStorage.getItem("EnvConfig.configVersion");
        var id = localStorage.getItem("getLatestID");
        if (cv && id && cv !== "null" && id !== "null") return "v" + cv + "/" + id + "/";
    } catch (e) { }
    return "";
};
// Computed after agarversion is known:
window.LM_CDN_BASE = function() {
    var v = window.agarversion || (typeof Lmagarversion !== 'undefined' && Lmagarversion) || window.LM_STORED_AGARVERSION() || "v15/10935/";
    if (!v.endsWith('/')) v += '/';
    return window.LM_CONFIG_CDN + "/" + v;
};
window.LM_CONFIG_URL = function() {
    return window.LM_CDN_BASE() + "GameConfiguration.json";
};

window.EnvConfig = {};
window.EnvConfig.fb_app_id = self.localStorage.getItem("EnvConfig.fb_app_id");
window.EnvConfig.google_client_id = self.localStorage.getItem("EnvConfig.google_client_id");
window.EnvConfig.master_url = self.localStorage.getItem("EnvConfig.master_url");
window.EnvConfig.configVersion = self.localStorage.getItem("EnvConfig.configVersion");

var window = this;
window.loggedIn=false;
if (
    !(
        document.URL &&
        (
            document.URL.includes("jimboy3100.github.io") ||
            document.URL.includes("expanding.land") ||
            document.URL.includes("legendmod.ml")
        )
    )
) {
    $.ajax("//agar.io/index.html", {
        error(xhr, status, errorThrown) {
            console.debug(
                "[Master] Could not refresh EnvConfig:",
                status,
                errorThrown
            );
        },

        success(sketchContents) {
            if (typeof sketchContents !== "string") {
                console.warn(
                    "[Master] Agar.io index returned no text EnvConfig source"
                );
                return;
            }

            var envConfigMatch =
                sketchContents.match(
                    /EnvConfig\s*=\s*\{[^}]+\}/
                );

            if (!envConfigMatch) {
                console.warn(
                    "[Master] EnvConfig declaration was not found in Agar.io index"
                );
                return;
            }

            try {
                new Function(
                    '"use strict";\n' +
                    "window." +
                    envConfigMatch[0] +
                    ";"
                )();
            } catch (envConfigError) {
                console.error(
                    "[Master] Failed to evaluate EnvConfig:",
                    envConfigError
                );
                return;
            }

            if (
                !window.EnvConfig ||
                typeof window.EnvConfig !== "object"
            ) {
                console.warn(
                    "[Master] Evaluated EnvConfig is invalid"
                );
                return;
            }

            if (window.EnvConfig.fb_app_id != null) {
                localStorage.setItem(
                    "EnvConfig.fb_app_id",
                    window.EnvConfig.fb_app_id
                );
            }

            if (window.EnvConfig.google_client_id != null) {
                localStorage.setItem(
                    "EnvConfig.google_client_id",
                    window.EnvConfig.google_client_id
                );
            }

            if (window.EnvConfig.master_url != null) {
                localStorage.setItem(
                    "EnvConfig.master_url",
                    window.EnvConfig.master_url
                );
            }

            if (window.EnvConfig.configVersion != null) {
                localStorage.setItem(
                    "EnvConfig.configVersion",
                    window.EnvConfig.configVersion
                );
            }
        },

        timeout: 10000,
        dataType: "text",
        method: "GET",
        cache: false,
        crossDomain: true
    });
}
if (window.EnvConfig.master_url != null) {
    $.ajax(window.EnvConfig.master_url + "/getLatestID", {
        error(xhr, status, errorThrown) {
            console.warn(
                "[Master] getLatestID request failed:",
                status,
                errorThrown
            );
        },

        success(sketchContents) {
            var latestIdText = "";

            if (typeof sketchContents === "string") {
                /* Parse in an inert document: innerHTML on a div of the live page ran
                 * <img onerror> handlers from the response. */
                var latestIdDoc =
                    new DOMParser().parseFromString(
                        sketchContents,
                        "text/html"
                    );

                latestIdText =
                    String(
                        (latestIdDoc.body && latestIdDoc.body.textContent) || ""
                    ).trim();
            }

            if (!latestIdText) {
                console.warn(
                    "[Master] getLatestID returned an empty response"
                );
                return;
            }

            window.getLatestID =
                latestIdText;

            localStorage.setItem(
                "getLatestID",
                window.getLatestID
            );
        },

        timeout: 10000,
        dataType: "text",
        method: "GET",
        cache: false,
        crossDomain: true
    });
}
legendmaster(window);

function legendmaster(self) {
    function login() {
        if (l) {
            self.getStorage();
            if ("1" === options.loginIntent && "facebook" === options.context) {
                self.FB.getLoginStatus(function(res) {
                    if (res.status === "connected") {
                        init(res);
                    } else {
                        /* FB cookies expired or blocked by browser —
                         * DON'T call self.logout(), that would delete
                         * storeObjectInfo and prevent future auto-login.
                         * Just log a warning and let the user click
                         * the Facebook button to re-authenticate. */
                        console.log("[Master] FB session expired on page load. Click Facebook button to re-login.");
                        /* Restore saved profile picture and name from localStorage
                         * so the UI doesn't reset to Guest while session is stale */
                        if (options.userInfo && options.userInfo.picture) {
                            $(".agario-profile-picture").attr("src", options.userInfo.picture);
                        }
                    }
                });
            }
            self.facebookRelogin = clear;
            self.facebookLogin = clear;
        }
    }

    function clear(nbToClear) {
        if (
            self.FB &&
            typeof self.FB.login === "function"
        ) {
            /* A multibox login (window.MultiPending) must not change the main
             * account's saved provider. */
            var forMulti = !!window.MultiPending;
            /* the unit, request and provider this popup is for, taken now (spect.js lmMbLoginReq):
             * its answer or cancel acts only for them, never for a unit that waits later */
            var req = forMulti && typeof window.lmMbLoginReq === "function" ? window.lmMbLoginReq("facebook") : null;
            if (!forMulti) {
                options.loginIntent = "1";
                options.context = "facebook";
                self.updateStorage();
            }

            self.FB.login(
                function(requestTokenResult) {
                    if (!requestTokenResult) {
                        console.warn(
                            "[Master] Facebook login returned no result"
                        );
                        if (forMulti && typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(req);
                        return;
                    }

                    init(requestTokenResult, forMulti, req);
                },
                {
                    scope: "public_profile, email"
                }
            );

            return true;
        }

        var _lmFbUnav = _lmMT("misc.login.fbUnavailable", "Facebook login is unavailable. Check browser extensions and privacy settings.");
        if (window.toastr) toastr.warning(_lmFbUnav); else alert(_lmFbUnav);

        return false;
    }

    function init(response, forMulti, req) {
        if (
            !response ||
            response.status !== "connected" ||
            !response.authResponse
        ) {
            console.warn(
                "[Master] Invalid Facebook authentication response:",
                response
            );
            /* the multibox popup cancelled: its unit plays as guest now, not after 60 s */
            if (forMulti && typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(req);
            return;
        }

        if (response.status === "connected") {
            var accessToken =
                response.authResponse.accessToken;
            if (accessToken) {
				if (forMulti) {
					/* This popup was opened for a multibox unit (req): its token goes only to
					 * that unit's socket and slot while it still waits for this popup
					 * (lmMbLoginDone). Its wait ended (60 s, cancelled, removed) or another
					 * unit waits now: kept for the next multibox login; never the MAIN player's. */
					master.accessTokenFB = accessToken;
					master.accessTokenFBAt = Date.now();
					if (!(typeof window.lmMbLoginDone === "function" && window.lmMbLoginDone(req))) console.warn("[Master] Late multibox Facebook login kept for multibox only");
				}
				else{
					/* saved on success too: the relogin path calls logout() right after
					 * FB.login(), which clears the provider while the popup is open */
					options.loginIntent = "1";
					options.context = "facebook";
					self.updateStorage();
					master.doLoginWithFB(accessToken);
					self.FB.api("/me/picture?width=180&height=180", function(images) {
						if (images.data && images.data.url) {
							options.userInfo.picture = images.data.url;
							$(".agario-profile-picture").attr("src", images.data.url);
							self.updateStorage();
						}
					});
					
					doFB()
					
					$("#helloContainer").attr("data-logged-in", "1");
					//$(".progress-bar-striped").width("100%");
					$("#login-google").attr("class", "menu-bar-button");
					$("#login-facebook").attr("class", "menu-bar-button barf");
					toastr.info(_lmMTag('server') + _lmMT("misc.login.loggedInTo", "Logged in to {0}!", ["Facebook"]));
					window.loggedIn=true;
				}
            } else {
                if (f < 3 && !window.loggedIn && !window._lwReconnecting && !window._lwAuthRetrying) {
                    f++;
                    self.facebookRelogin();
                    self.logout();
					window.loggedIn=false;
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
    var _LM_GIS_CLIENT_ID = "477064688096-0kjji8rrd64i0nla19c460mhhm8e7eh7.apps.googleusercontent.com";
    function _lmUseGis() {
        return /(^|\.)(legendmod\.ml|expanding\.land|jimboy3100\.github\.io)$/i.test(location.hostname || "");
    }
    function _lmDecodeJwtPayload(token) {
        try {
            var p = String(token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
            while (p.length % 4) p += "=";
            return JSON.parse(decodeURIComponent(escape(atob(p))));
        } catch (e) {
            return null;
        }
    }
    function _lmSetupGis() {
        var btn = document.getElementById("gplusLogin");
        if (!btn) {
            console.warn("[Master] Google login button #gplusLogin was not found");
            return;
        }
        var gisReady = false;
        var pendingRefresh = null;
        var refreshTimer = null;
        var userAsked = false;
        /* the last Google click was for a multibox unit's login (window.MultiPending) */
        var multiAsked = false;
        /* the unit, request and provider of that click (spect.js lmMbLoginReq) */
        var multiReq = null;
        var gisFailed = false;
        var fallbackBox = null;

        function showFallbackButton() {
            if (!gisReady || !self.google || !self.google.accounts) return;
            if (!fallbackBox) {
                fallbackBox = document.createElement("div");
                fallbackBox.id = "lm-gis-btn";
                fallbackBox.style.cssText = "margin-top:6px;display:flex;justify-content:center;";
                btn.parentNode.insertBefore(fallbackBox, btn.nextSibling);
                try {
                    self.google.accounts.id.renderButton(fallbackBox, { type: "standard", theme: "filled_blue", size: "large", text: "signin_with", shape: "rectangular" });
                } catch (e) {
                    console.warn("[Master] Google button render failed:", e);
                }
            }
            fallbackBox.style.display = "flex";
        }

        function onCredential(resp) {
            var idToken = resp && resp.credential;
            /* a credential after the player clicked Google is a login, even while a silent
             * token refresh was waiting (it gets the token too) */
            var asked = userAsked;
            userAsked = false;
            var forMulti = asked && multiAsked;
            var req = forMulti ? multiReq : null;
            if (asked) { multiAsked = false; multiReq = null; }
            if (pendingRefresh) {
                var cb = pendingRefresh;
                pendingRefresh = null;
                clearTimeout(refreshTimer);
                cb(idToken || null);
                if (!asked) return;
            }
            if (!idToken) return;
            if (fallbackBox) fallbackBox.style.display = "none";
            if (forMulti) {
                /* as Facebook's forMulti: the click was for a multibox unit (req), which takes the
                 * token only while it still waits for that click (lmMbLoginDone). Its wait ended
                 * (60 s, cancelled, removed) or another unit waits now: kept for the next multibox
                 * login; never log the MAIN player into that account (nor save Google as its provider). */
                master.accessTokenGPlus = idToken;
                master.accessTokenGPlusAt = Date.now();
                if (!(typeof window.lmMbLoginDone === "function" && window.lmMbLoginDone(req))) console.warn("[Master] Late multibox Google login kept for multibox only");
                return;
            }
            options.loginIntent = "1";
            options.context = "google";
            master.doLoginWithGPlus(idToken);
            var profile = _lmDecodeJwtPayload(idToken) || {};
            if (profile.picture) options.userInfo.picture = profile.picture;
            self.updateStorage();
            _lmApplyGoogleProfile(profile);
            $("#helloContainer").attr("data-logged-in", "1");
            $("#login-facebook").attr("class", "menu-bar-button");
            $("#login-google").attr("class", "menu-bar-button barf");
            toastr.info(_lmMTag('server') + _lmMT("misc.login.loggedInTo", "Logged in to {0}!", ["Google"]));
            window.loggedIn = true;
        }

        /* refreshSocialToken() uses this: a silent prompt for a returning user */
        window._lmGisRefresh = function (cb) {
            if (!gisReady || !self.google || !self.google.accounts) return cb(null);
            pendingRefresh = cb;
            /* One Tap left open without an answer: give up after 15 s */
            clearTimeout(refreshTimer);
            refreshTimer = setTimeout(function () {
                if (pendingRefresh === cb) {
                    pendingRefresh = null;
                    cb(null);
                }
            }, 15000);
            try {
                self.google.accounts.id.prompt(function (n) {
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
            userAsked = true;
            multiAsked = !!window.MultiPending;
            multiReq = multiAsked && typeof window.lmMbLoginReq === "function" ? window.lmMbLoginReq("google") : null;
            try {
                self.google.accounts.id.prompt(function (n) {
                    /* One Tap was not shown (cookies, iframe, cool-down): offer Google's own button */
                    if (n && ((n.isNotDisplayed && n.isNotDisplayed()) || (n.isSkippedMoment && n.isSkippedMoment()))) {
                        showFallbackButton();
                    }
                });
            } catch (e) {
                showFallbackButton();
            }
        });

        var s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client";
        s.async = true;
        s.defer = true;
        s.onload = function () {
            try {
                self.google.accounts.id.initialize({
                    client_id: _LM_GIS_CLIENT_ID,
                    callback: onCredential,
                    auto_select: true,
                    cancel_on_tap_outside: true,
                    itp_support: true
                });
                gisReady = true;
                /* like gapi's get(): a player who logged in with Google last time is signed in
                 * again silently when the browser allows it (no button pops up on failure) */
                if ("1" === options.loginIntent && options.context === "google") {
                    try {
                        self.google.accounts.id.prompt(function (n) {
                            /* silent sign-in not possible (cool-down, blocked cookies): the saved
                             * profile shown at load would look logged in while playing as guest */
                            if (n && ((n.isNotDisplayed && n.isNotDisplayed()) || (n.isSkippedMoment && n.isSkippedMoment())) &&
                                !window.loggedIn && !pendingRefresh) {
                                $("#helloContainer").attr("data-logged-in", "0");
                                toastr.info(_lmMTag('server') + _lmMT("misc.login.googleAgain", "Click Google to sign in again."));
                            }
                        });
                    } catch (e) { }
                }
            } catch (e) {
                console.error("[Master] Google Identity Services init failed:", e);
            }
        };
        s.onerror = function () {
            gisFailed = true;
            console.warn("[Master] Google Identity Services could not be loaded (blocked?)");
        };
        document.head.appendChild(s);
    }

    function setup() {
        if (_lmUseGis()) {
            _lmSetupGis();
            return;
        }
        if (
            !self.gapi ||
            typeof self.gapi.load !== "function"
        ) {
            console.warn(
                "[Master] Google API library is unavailable"
            );
            return;
        }

        self.gapi.load("auth2", function() {
            try {
                api = self.gapi.auth2.init({
                    client_id:
                        headers.gplus_client_id,
                    cookie_policy:
                        "single_host_origin",
                    scope:
                        "profile",
                    app_package_name:
                        "com.miniclip.agar.io"
                });
            } catch (googleInitError) {
                console.error(
                    "[Master] Google auth initialization failed:",
                    googleInitError
                );
                return;
            }

            var contextMenu =
                document.getElementById(
                    "gplusLogin"
                );

            if (!contextMenu) {
                console.warn(
                    "[Master] Google login button #gplusLogin was not found"
                );
                return;
            }

            var prevLogin = null;
            contextMenu.addEventListener(
                "click",
                function() {
                    /* A multibox login must not change the main account's saved provider. Its
                     * unit, request and provider are taken now (spect.js lmMbLoginReq): the
                     * answer (transform) or the cancel goes only to them. */
                    gapiMultiReq = window.MultiPending && typeof window.lmMbLoginReq === "function" ? window.lmMbLoginReq("google") : null;
                    if (window.MultiPending) return;
                    /* transform() needs the Google context before the popup answers; a cancelled
                     * or failed sign-in puts the previous provider back (Facebook auto-login) */
                    prevLogin = { loginIntent: options.loginIntent, context: options.context };
                    options.loginIntent = "1";
                    options.context = "google";
                    self.updateStorage();
                }
            );

            /* Success already arrives through api.currentUser.listen(transform) below, so the
             * success callback here is a no-op; a cancelled or blocked sign-in was silent. */
            api.attachClickHandler(
                contextMenu,
                {},
                function () { },
                function (err) {
                    var code = err && err.error;
                    var mreq = gapiMultiReq;
                    gapiMultiReq = null;
                    /* the multibox popup cancelled: its unit plays as guest now, not after 60 s */
                    if (mreq && typeof window.lmMbLoginCancelled === "function") window.lmMbLoginCancelled(mreq);
                    if (prevLogin && options.context === "google") {
                        options.loginIntent = prevLogin.loginIntent;
                        options.context = prevLogin.context;
                        self.updateStorage();
                    }
                    prevLogin = null;
                    if (window.toastr) {
                        toastr.error(code === "popup_closed_by_user"
                            ? _lmMT("misc.login.googleCancelled", "Google sign-in was cancelled.")
                            : _lmMT("misc.login.googleFailed", "Google sign-in failed. Allow popups and third-party cookies for this site, then try again."));
                    }
                }
            );

            api.currentUser.listen(
                transform
            );

            Promise.resolve(api)
                .then(get)
                .catch(function(error) {
                    console.error(
                        "[Master] Google auth setup failed:",
                        error
                    );
                });
        });
    }

    function get() {
        api.currentUser.get();
        if ("1" === options.loginIntent && options.context === "google" && !api.isSignedIn.get()) {
            api.signIn();
        }
    }

    /* the multibox unit of the last Google click (gapi.auth2; spect.js lmMbLoginReq), until answered */
    var gapiMultiReq = null;
    function transform(event) {
        if (event && api && api.isSignedIn.get() && (gapiMultiReq || ("1" === options.loginIntent && options.context === "google"))) {
			if (gapiMultiReq){
				/* the token goes only to the unit and request of that click (lmMbLoginDone);
				 * its wait ended or another unit waits now: kept for the next multibox login */
				var mreq = gapiMultiReq;
				gapiMultiReq = null;
				master.accessTokenGPlus = event.getAuthResponse().id_token;
				master.accessTokenGPlusAt = Date.now();
				if (!(typeof window.lmMbLoginDone === "function" && window.lmMbLoginDone(mreq))) console.warn("[Master] Late multibox Google login kept for multibox only");
			}
			else{
				var idToken = event.getAuthResponse().id_token;
				var attrVal = event.getBasicProfile().getImageUrl();
				master.doLoginWithGPlus(idToken);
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
				toastr.info(_lmMTag('server') + _lmMT("misc.login.loggedInTo", "Logged in to {0}!", ["Google"]));
				window.loggedIn=true;
			}
        }
    }
    var options = {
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
    if (window.EnvConfig.fb_app_id && window.EnvConfig.google_client_id && window.EnvConfig.master_url) {
        //console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " window.EnvConfig loaded from //agar.io/index.html from the previous time");
        var headers = {
            fb_app_id: window.EnvConfig.fb_app_id,
            gplus_client_id: window.EnvConfig.google_client_id,
            master_url: window.EnvConfig.master_url.replace("https://", ""),
            endpoint_version: "v4",
            proto_version: "15.0.3",
            //client_version: 30706,
			client_version: 31129,
			//3.4.6
            client_version_string: "3.11.29",
			protocolVersion: 23
        };
    } else if (window.EnvConfig.master_url){
        var headers = {
            fb_app_id: 677505792353827,
            gplus_client_id: "686981379285-oroivr8u2ag1dtm3ntcs6vi05i3cpv0j.apps.googleusercontent.com",
            master_url: window.EnvConfig.master_url.replace("https://", ""),
            endpoint_version: "v4",
            proto_version: "15.0.3",
            client_version: 31129,
            client_version_string: "3.11.29",
			protocolVersion: 23
        };
		} else {
        var headers = {
            fb_app_id: 677505792353827,
            gplus_client_id: "686981379285-oroivr8u2ag1dtm3ntcs6vi05i3cpv0j.apps.googleusercontent.com",
            master_url: "webbouncer-live-v8-0.agario.miniclippt.com",
            endpoint_version: "v4",
            proto_version: "15.0.3",
            client_version: 31129,
            client_version_string: "3.11.29",
			protocolVersion: 23
        };		
    }
	/* LW: Override Google OAuth client ID on our domains.
	 * agar.io and expanding.land are different websites with different Google projects.
	 * This ID (317663...) is for our master API headers; GIS login uses a separate ID (477064...). */
	if (window.legendModFromWebsite) {
		headers.gplus_client_id = "317663835351-aurr32dabsfaan9b367vmamutq692hcm.apps.googleusercontent.com";
	}
	window.LMagarioheaders=headers;
    var l = false;
    var f = 0;
    var api = null;
    self.master = {
        ws: null,
        serverIP: null,
        endpoint: null,
        region: "",
        gameMode: ":ffa",
        partyToken: "",
        findingServer: 0,
        curValidFindServer: 0,
        backoffPeriod: 500,
        intentionalDisconnect: false,
        connectionActive: false,
        pendingConnection: null,
        findServerTimer: null,
        connectionGeneration: 0,
        regionNames: {},
        context: "",
        accessToken: null,
        clientVersion: headers.client_version,
        clientVersionString: headers.client_version_string,
		xsupportprotoversion: headers.proto_version,
		protocolVersion: headers.protocolVersion,
		master_url_http: "https://" + headers.master_url,
        getClientVersion() {
            if (
                null !==
                self.localStorage.getItem(
                    "ogarioClientVersionString"
                )
            ) {
                var storedVersionString =
                    self.localStorage.getItem(
                        "ogarioClientVersionString"
                    );

                var parsedStoredVersion =
                    this.parseClientVersion(
                        storedVersionString
                    );

                /* a version saved by an older build must not override a newer default */
                if (parsedStoredVersion != null && parsedStoredVersion < this.clientVersion) {
                    console.log("[Master] Saved client version " + storedVersionString + " is older than " + this.clientVersionString + ", using the newer one");
                } else if (parsedStoredVersion != null) {
                    this.clientVersionString =
                        storedVersionString;

                    this.clientVersion =
                        parsedStoredVersion;
                } else {
                    console.warn(
                        "[Master] Invalid saved client version was removed:",
                        storedVersionString
                    );

                    self.localStorage.removeItem(
                        "ogarioClientVersionString"
                    );
                }
            }
            if (null !== self.localStorage.getItem("ogarioXProtoVersion")) {
                this.xsupportprotoversion = self.localStorage.getItem("ogarioXProtoVersion");
            }	
            if (null !== self.localStorage.getItem("ogarioProtocolVersion")) {
                this.protocolVersion = self.localStorage.getItem("ogarioProtocolVersion");
            }					
            var window = this;
			if (!(document.URL && (document.URL.includes('jimboy3100.github.io') || document.URL.includes('expanding.land') || document.URL.includes('legendmod.ml')))){	
			setTimeout(function() {
				ajaxrequestMaster();
			}, 500);	

            $.ajax("//agar.io/agario.core.js", {
                error() {},
                success(sketchContents) {
                    var optionMatch = sketchContents.match(/\w\[\w\+\d+>>\d\]=\w;\w+\(\w,(\d+)\);/);
                    if (optionMatch) {
                        var pluginName = optionMatch[1];
						//console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Current protocol version:", pluginName);
						window.setProtocolVersion(pluginName);
                    }
                },
                dataType: "text",
                method: "GET",
                cache: false,
                crossDomain: true
            });	
		}
			
        },
        setClientVersion(clientVersion, serverVersion) {
            var parsedClientVersion =
                Number(clientVersion);

            var parsedServerVersion =
                this.parseClientVersion(
                    serverVersion
                );

            if (
                !Number.isInteger(parsedClientVersion) ||
                parsedClientVersion <= 0 ||
                parsedServerVersion == null ||
                parsedClientVersion !==
                    parsedServerVersion
            ) {
                console.warn(
                    "[Master] Rejected invalid client version:",
                    clientVersion,
                    serverVersion
                );
                return;
            }

            clientVersion =
                parsedClientVersion;

            if (this.clientVersion != clientVersion) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing client version...");
                this.clientVersion = clientVersion;
                this.clientVersionString = serverVersion;
                if (self.core) {
                    self.core.setClientVersion(clientVersion, serverVersion);
                }
                self.localStorage.setItem("ogarioClientVersionString", serverVersion);
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " setClientVersion called, reconnecting");
                this.reconnect(true);
            }
        },
        setxsupportprotoversion(serverVersion) {			
            if (this.xsupportprotoversion != serverVersion) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing x-support version...");
                this.xsupportprotoversion = serverVersion;
                self.localStorage.setItem("ogarioXProtoVersion", serverVersion);   
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " setxsupportprotoversion called, reconnecting");
                this.reconnect(true);				
            }
        },		
        setProtocolVersion(serverVersion) {			
            if (this.protocolVersion != serverVersion) {
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Changing protocol version...");
                this.protocolVersion = serverVersion;
                self.localStorage.setItem("ogarioProtocolVersion", serverVersion);   
                console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " ProtocolVersion called, reconnecting");
                this.reconnect(true);				
            }
        },			
        parseClientVersion(styleValue) {
            var parts =
                String(
                    styleValue == null
                        ? ""
                        : styleValue
                ).trim().split(".");

            if (parts.length !== 3) {
                return null;
            }

            var major =
                Number(parts[0]);

            var minor =
                Number(parts[1]);

            var patch =
                Number(parts[2]);

            if (
                !Number.isInteger(major) ||
                !Number.isInteger(minor) ||
                !Number.isInteger(patch) ||
                major < 0 ||
                minor < 0 ||
                patch < 0 ||
                minor > 99 ||
                patch > 99
            ) {
                return null;
            }

            return (
                10000 * major +
                100 * minor +
                patch
            );
        },
        getRegionCode() {
            var nextNodeLoc = window.localStorage.getItem('location');
            /* "Private" (saved by older versions) is not a bouncer region. */
            if (nextNodeLoc === "Private") {
                window.localStorage.removeItem('location');
                nextNodeLoc = null;
            }
            if (nextNodeLoc) {
                this.setRegion(nextNodeLoc, false);
                if (!this.checkPartyHash()) {
                    this.reconnect(false, "saved-region");
                }
                return;
            }
            var canvasLayersManager = this;
            /* The reply can come seconds later: if the player joined a server or picked a
             * region meanwhile (?sip= link, private server, region list), do not move them. */
            var regionGeneration = this.connectionGeneration;
            window.userData = $.ajax(master.master_url_http + "/getCountry", {
                beforeSend(xhr) {
                    return xhr.setRequestHeader("Accept", "text/plain"), xhr.setRequestHeader("Accept", "*/*"), xhr.setRequestHeader("Accept", "q=0.01"), xhr.setRequestHeader("Content-Type", "application/octet-stream"), xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion), xhr.setRequestHeader("x-client-version", master.clientVersion), true;
                },
                error() {
                    canvasLayersManager.checkRegion();
                    if (canvasLayersManager.connectionGeneration !== regionGeneration) return;

                    var selectedRegion = $("#region").val();
                    if (selectedRegion) {
                        canvasLayersManager.setRegion(selectedRegion, false);

                        if (!canvasLayersManager.checkPartyHash()) {
                            canvasLayersManager.reconnect(false, "country-request-fallback");
                        }
                    } else if (window.toastr) {
                        toastr.warning(_lmMTag() + _lmMT('noRegion', 'Could not determine your region. Select a region manually.'));
                    }
                },
                success(playlistCopy) {
                /* .text(): JSON.stringify does not escape < and >. */
                $("#response").text(JSON.stringify(playlistCopy, null, 4));
                if (playlistCopy != null) {
                    localStorage.setItem("userData", JSON.stringify(playlistCopy));
                }
                if (canvasLayersManager.connectionGeneration !== regionGeneration) {
                    /* Still record the region (party join needs one), without reconnecting. */
                    if (!canvasLayersManager.region && playlistCopy && regionobj.hasOwnProperty(playlistCopy.country)) {
                        canvasLayersManager.setRegion(regionobj[playlistCopy.country], false);
                    }
                    return;
                }
				//if (userData && userData.responseJSON){		
				if (playlistCopy){			
				console.log(playlistCopy.country)
                canvasLayersManager.setRegionCode(playlistCopy.country);
				}
				else if (userData && userData.responseJSON){
					/* userData.responseJSON is already available — set region directly */
					canvasLayersManager.setRegionCode(userData.responseJSON.country);
				}
                },
                timeout: 10000,
                dataType: "json",
                method: "POST",
                processData: false,
                cache: false,
                crossDomain: true
            });
        },
        setRegionCode(segment) {
            if (regionobj.hasOwnProperty(segment)) {
                this.setRegion(regionobj[segment], false);
                if (!this.checkPartyHash()) {
                    //console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " setRegionCode called, reconnecting");
                    this.reconnect();
                }
            }
        },
        setRegion(items, left) {
            if (null == left) {
                left = true;
            }

            if (!items) {
                return;
            }

            if (this.region === items && this.connectionActive) {
                return;
            }

            if (typeof LM !== "undefined" && LM) LM.isLegendWorld = false;
            if (typeof ogario !== "undefined" && ogario) ogario.isLegendWorld = false;

            this.region = items;

            /* "Private" is LM's own server list (Expanding Land, Agar2, Senpa...), not an
             * agar.io region: the bouncer has no arena for it (findServer retried forever)
             * and a saved "Private" made the next page load do the same. */
            if (items === "Private") {
                return;
            }

            self.localStorage.setItem(
                "location",
                items
            );

            if ($("#region").val() !== items) {
                $("#region").val(items);
            }

            if (left) {
                this.reconnect(false, "region-change");
            }
        },
        checkRegion() {
            var x = $("#region");
            var options = x.val();
            if (options) {
                if (options !== "Private") self.localStorage.setItem("location", options);
            } else {
                if (options = self.localStorage.getItem("location")) {
                    $("#region").val(options);
                }
            }
            if (x.val()) {
                $("#locationKnown").append(x);
            } else {
                $("#locationUnknown").append(x);
            }
        },
        refreshRegionInfo() {
            var that = this;
            this.makeMasterSimpleRequest("info", "text", function(data) {
                /* a non-JSON answer (proxy/error page) left the counts stale with an exception */
                try { data = JSON.parse(data); } catch (e) { return; }
                var regions = data && data.regions;
                if (!regions) return;
                var i;
                for (i in regions) {
                    if (regions.hasOwnProperty(i)) {
						var tempRegion=that.regionNames[i];
						if (that.regionNames[i] == "North America"){
							tempRegion = Premadeletter134;
						}						
						else if (that.regionNames[i] == "South America"){
							tempRegion = Premadeletter135;
						}
						else if (that.regionNames[i] == "Europe"){
							tempRegion = Premadeletter136;
						}					
						else if (that.regionNames[i] == "Ukraine"){
							tempRegion = Premadeletter137;
						}	
						else if (that.regionNames[i] == "Turkey"){
							tempRegion = Premadeletter138;
						}	
						else if (that.regionNames[i] == "East Asia"){
							tempRegion = Premadeletter139;
						}							
						else if (that.regionNames[i] == "China"){
							tempRegion = Premadeletter139a;
						}	
						else if (that.regionNames[i] == "Oceania"){
							tempRegion = Premadeletter140;
						}	
						else if (that.regionNames[i] == " -- Select a Region -- "){
							tempRegion = Premadeletter140a;
						}						
						$('#region option').filter(function() { return this.value === i; }).text(tempRegion + " (" + regions[i].numPlayers + ")");
                        //$('#region option[value="' + i + '').text(that.regionNames[i] + " (" + regions[i].numPlayers + ")");
                    }
                }
            });
        },
        getRegionNames() {
            var PL$5 = this;
            $("#region option").each(function() {
                var bigg_id = $(this).val();
                var this_gene_data = $(this).text();
                if (!PL$5.regionNames.hasOwnProperty(bigg_id)) {
                    PL$5.regionNames[bigg_id] = this_gene_data;
                }
            });
        },
        setGameMode(val, opt_validate) {
            if (null == opt_validate) {
                opt_validate = true;
            }

            if (this.gameMode === val && this.connectionActive) {
                this.applyGameMode(val);
                return;
            }

            if (typeof LM !== "undefined" && LM) LM.isLegendWorld = false;
            if (typeof ogario !== "undefined" && ogario) ogario.isLegendWorld = false;

            this.applyGameMode(val);
            this.gameMode = val;

            if (opt_validate) {
                this.reconnect(false, "mode-change");
            }
        },
        applyGameMode(value) {
            $("#helloContainer, #overlays-hud").attr("data-gamemode", value);
            $("#gamemode").val(value);
            if (value !== ":party") {
                this.replaceHistoryState("/#" + self.encodeURIComponent(value.replace(":", "")));
            }
        },
        handleChangeMode() {
            var n = $("#gamemode").val();
            this.setGameMode(n);
        },
        findServer(id, params, generation) {
            if (generation == null) {
                generation = this.connectionGeneration;
            }

            if (generation !== this.connectionGeneration) {
                return;
            }

            if (window.legendModFromWebsite) {
                return;
            }

            if (id == null) {
                id = "";
            }

            if (params == null) {
                params = ":ffa";
            }

            var now = Date.now();
            var elapsed = now - this.findingServer;

            if (elapsed < 500) {
                var options = this;
                var delay = Math.max(1, 500 - elapsed);

                clearTimeout(this.findServerTimer);
                this.findServerTimer = setTimeout(function() {
                    if (generation === options.connectionGeneration) {
                        options.findServer(id, params, generation);
                    }
                }, delay);

                return;
            }

            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this.findingServer = now;

            /* Like the official client: at most 3 findServer attempts per connection
             * attempt (region/mode change, reconnect). It used to retry forever. */
            if (this._lmFindGen !== generation) {
                this._lmFindGen = generation;
                this._lmFindAttempts = 0;
            }
            this._lmFindAttempts++;
            this._lmFindGaveUp = false;

            var picKey = "findServer";
            var source2;
            var container = this.setRequestMsg(id, params, null, source2);
            var options = this;
            var requestNumber = ++this.curValidFindServer;
            var requestGeneration = generation;

            this.makeMasterRequest(
                headers.endpoint_version + "/" + picKey,
                container,
                function(response) {
                    if (
                        requestNumber !== options.curValidFindServer ||
                        requestGeneration !== options.connectionGeneration
                    ) {
                        return;
                    }

                    var endpoint =
                        response &&
                        response.endpoints &&
                        response.endpoints.https;

                    /* The bouncer rejects an outdated x-client-version with status
                     * "invalid_client" (agario.js findServer stops there). Read the current
                     * version from agario.js once; setClientVersion() reconnects. */
                    var invalidClient = !!response && response.status === "invalid_client";
                    if (invalidClient) {
                        console.warn("[Master] Bouncer rejected client version " + options.clientVersion);
                        if (!options._lmVersionRefetched && typeof ajaxrequestMaster === "function") {
                            options._lmVersionRefetched = true;
                            ajaxrequestMaster();
                        }
                    }

                    if (!invalidClient && endpoint && endpoint !== "0.0.0.0:0") {
                        options.serverIP = endpoint;

                        if (response.token != null) {
                            options.partyToken = response.token;
                        }

                        options.backoffPeriod = 500;
                        options.connect(options.serverIP, requestGeneration);
                        return;
                    }

                    if (options._lmFindGiveUp(requestGeneration)) return;

                    options.backoffPeriod = Math.min(
                        Math.max(options.backoffPeriod, 500) * 2,
                        30000
                    );

                    clearTimeout(options.findServerTimer);
                    options.findServerTimer = setTimeout(function() {
                        options.findServer(id, params, requestGeneration);
                    }, options.backoffPeriod);
                },
                function() {
                    if (requestGeneration !== options.connectionGeneration) {
                        return;
                    }

                    if (options._lmFindGiveUp(requestGeneration)) return;

                    options.backoffPeriod = Math.min(
                        Math.max(options.backoffPeriod, 500) * 2,
                        30000
                    );

                    clearTimeout(options.findServerTimer);
                    options.findServerTimer = setTimeout(function() {
                        options.findServer(id, params, requestGeneration);
                    }, options.backoffPeriod);
                }
            );
        },
        /* true (and stops) after the 3rd failed findServer of this connection attempt */
        _lmFindGiveUp(generation) {
            if (this._lmFindGen !== generation || this._lmFindAttempts < 3) return false;
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            this.backoffPeriod = 500;
            this._lmFindGaveUp = true;
            console.warn("[Master] No server found after 3 attempts");
            if (window.toastr) {
                toastr.error(_lmMTag() + _lmMT("noServer", "Could not find a server. Press Play, or change the region or mode, to try again."));
            }
            return true;
        },
        setRequestMsg(args, object, source, source2) {
            var encodeVarint = function(target, value) {
                value = Math.max(0, Number(value) || 0);
                do {
                    var byte = value & 127;
                    value = Math.floor(value / 128);
                    target.push(value ? byte | 128 : byte);
                } while (value);
            };
            var encodeText = function(value) {
                var text = unescape(encodeURIComponent(String(value == null ? '' : value)));
                var bytes = [];
                for (var i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i));
                return bytes;
            };
            var appendBytes = function(target, bytes) {
                for (var i = 0; i < bytes.length; i++) target.push(bytes[i]);
            };
            var appendField = function(target, tag, bytes) {
                target.push(tag);
                encodeVarint(target, bytes.length);
                appendBytes(target, bytes);
            };

            /* Bouncer_request_data: 1 regionInfo {1 region, 2 gamemode},
             * 2 findServerWithFriends {2 friendFacebookId}, 3 getToken {1 token}.
             * Friends and token are top-level fields, not part of regionInfo. */
            var payload = [];
            appendField(payload, 10, encodeText(args));
            appendField(payload, 18, encodeText(object));

            var output = [];
            appendField(output, 10, payload);
            if (Array.isArray(source2) && source2.length) {
                var friendsPayload = [];
                source2.forEach(function(element) {
                    appendField(friendsPayload, 18, encodeText(element));
                });
                appendField(output, 18, friendsPayload);
            }
            if (source != null) {
                var sourcePayload = [];
                appendField(sourcePayload, 10, encodeText(source));
                appendField(output, 26, sourcePayload);
            }
            return new Uint8Array(output);
        },
        makeMasterRequest(_wid_attr, data, callback, timeout_callback, type) {
            if (type == null) {
                type = "application/octet-stream";
            }

            $.ajax("https://" + headers.master_url + "/" + _wid_attr, {
                beforeSend(xhr) {
                    xhr.setRequestHeader("Accept", "text/plain, */*;q=0.01");
                    xhr.setRequestHeader("Content-Type", type);
                    xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion);
                    xhr.setRequestHeader("x-client-version", master.clientVersion);
                    return true;
                },
                error(xhr, status, errorThrown) {
                    if (timeout_callback) {
                        timeout_callback(xhr, status, errorThrown);
                    }
                },
                success(playlistCopy) {
                    if (callback) {
                        callback(playlistCopy);
                    }
                },
                timeout: 10000,
                dataType: "json",
                method: "POST",
                data: data,
                processData: false,
                cache: false,
                crossDomain: true
            });
        },
        makeMasterSimpleRequest(key, dataType, success, error) {
            //if (key){
				//key = key = + "/";
			//}
			var obj = this;
            $.ajax("https://" + headers.master_url + "/" + key, {
                beforeSend(xhr) {
                    return xhr.setRequestHeader("x-support-proto-version", master.xsupportprotoversion), xhr.setRequestHeader("x-client-version", master.clientVersion), true;
                },
                error() {
                    if (error) {
                        error();
                    }
                },
                success(nextModel) {
                    success(nextModel);
                },
                dataType: dataType,
                method: "GET",
                cache: false,
                crossDomain: true
            });
        },
        createParty() {
            this.setPartyState("3");
            /*
             * Already connected in party mode: setGameMode() returns early, so no
             * new party was ever created. Force a fresh party connection.
             */
            /* A code kept from an earlier party (left for FFA) would make
             * reconnect() rejoin that party instead of creating a new one. */
            this.partyToken = "";
            if (this.gameMode === ":party" && this.connectionActive) {
                this.applyGameMode(":party");
                this.reconnect(false, "create-party");
                return;
            }
            this.setGameMode(":party");
        },
        joinParty(d, joinOptions) {
            joinOptions = joinOptions || {};
            if (window.legendModFromWebsite) {
                return;
            }

            d = String(
                d == null ? "" : d
            ).trim();

            if (d.indexOf("#") !== -1) {
                d =
                    d.substring(
                        d.lastIndexOf("#") + 1
                    );
            }

            d =
                d.replace(/^\s+|\s+$/g, "");

            if (!d) {
                this.setPartyState("6");

                if (window.toastr) {
                    toastr.warning(
                        _lmMTag() + _lmMT("partyToken", "Enter a valid party token.")
                    );
                }

                return;
            }

            var scopeHeaderOverrides =
                this;

            var previousMode = this.gameMode;
            this.setGameMode(
                ":party",
                false
            );

            this.partyToken = d;

            this.replaceHistoryState(
                "/#" +
                self.encodeURIComponent(d)
            );

            var label =
                this.setRequestMsg(
                    this.region,
                    "",
                    d
                );

            /* This join supersedes any pending findServer reply or backoff, and a newer
             * region/mode choice must win over a late getToken reply. */
            var joinGeneration = ++this.connectionGeneration;
            clearTimeout(this.findServerTimer);
            this.findServerTimer = null;
            ++this.curValidFindServer;

            this.makeMasterRequest(
                headers.endpoint_version +
                    "/getToken",
                label,
                function(moduleParams) {
                    if (joinGeneration !== scopeHeaderOverrides.connectionGeneration) return;
                    /* The official client joins only on status "ok" (agario.js joinParty);
                     * e.g. "party_full" must not connect to the endpoint. */
                    var joinStatus = moduleParams && moduleParams.status;
                    if (joinStatus != null && joinStatus !== "ok") {
                        console.warn("[Master] Party join refused:", joinStatus);
                        if (window.toastr) {
                            toastr.warning(
                                _lmMTag() +
                                (joinStatus === "party_full"
                                    ? _lmMT("partyFull", "This party is full.")
                                    : _lmMT("misc.login.partyJoinFailed", "Could not join the party ({0}).", [String(joinStatus).replace(/[^\w-]/g, "")]))
                            );
                        }
                        scopeHeaderOverrides.setPartyState("6");
                        scopeHeaderOverrides._lmPartyJoinFailed(previousMode);
                        return;
                    }
                    var endpoint =
                        moduleParams &&
                        moduleParams.endpoints &&
                        moduleParams.endpoints.https;

                    if (
                        !endpoint ||
                        typeof endpoint !== "string"
                    ) {
                        console.warn(
                            "[Master] Party token response has no valid endpoint:",
                            moduleParams
                        );

                        scopeHeaderOverrides
                            .setPartyState("6");
                        scopeHeaderOverrides._lmPartyJoinFailed(previousMode);

                        return;
                    }

                    scopeHeaderOverrides.endpoint =
                        endpoint;

                    scopeHeaderOverrides._lmPartyRejoinTries = 0;
                    scopeHeaderOverrides
                        .setPartyState("9");
                },
                function() {
                    if (joinGeneration !== scopeHeaderOverrides.connectionGeneration) return;
                    /* A rejoin after a disconnect whose getToken request failed (network
                     * still down) retries with backoff instead of dropping the party code
                     * and sending the player to a random FFA arena. */
                    var rejoinTries = scopeHeaderOverrides._lmPartyRejoinTries || 0;
                    if (joinOptions.rejoin && rejoinTries < 5) {
                        scopeHeaderOverrides._lmPartyRejoinTries = rejoinTries + 1;
                        var rejoinDelay = 2000 * (rejoinTries + 1);
                        console.warn("[Master] Party rejoin failed, retrying in " + rejoinDelay + " ms");
                        if (rejoinTries === 0 && window.toastr) {
                            toastr.warning(_lmMTag() + _lmMT("partyRejoin", "Connection lost. Trying to rejoin your party..."));
                        }
                        setTimeout(function() {
                            /* The user picked another server/mode meanwhile: their choice wins. */
                            if (joinGeneration !== scopeHeaderOverrides.connectionGeneration) return;
                            scopeHeaderOverrides.joinParty(d, joinOptions);
                        }, rejoinDelay);
                        return;
                    }
                    scopeHeaderOverrides._lmPartyRejoinTries = 0;
                    scopeHeaderOverrides
                        .setPartyState("6");
                    scopeHeaderOverrides._lmPartyJoinFailed(previousMode);
                }
            );
        },
        /* A party join that fails (expired code, network error) must not leave the
         * client without a connection or stuck on :party (a later reconnect would
         * create a new party). Go back to the previous mode and reconnect. */
        _lmPartyJoinFailed(previousMode) {
            this.partyToken = "";
            this.setGameMode(previousMode && previousMode !== ":party" ? previousMode : ":ffa", false);
            this.replaceHistoryState(self.location.pathname + self.location.search);
            this.reconnect(false, "party-join-failed");
        },
        setPartyState(value) {
            if ("9" === value) {
                this.updatePartyToken();
                this.setGameMode(":party", false);
                /* reconnect(true) uses serverIP: point it at the party server. */
                if (this.endpoint) this.serverIP = this.endpoint;
                this.connect(this.endpoint);
                value = "5";
            }
            $("#helloContainer").attr("data-party-state", value);
        },
        connect(body, generation) {
            if (generation == null) {
                generation = this.connectionGeneration;
            }

            /*
             * Reject endpoints returned by an older region, gamemode or
             * reconnect request.
             */
            if (generation !== this.connectionGeneration) {
                console.log(
                    "[Master] Ignoring stale connection:",
                    body
                );
                return;
            }

            if (!body || typeof body !== "string") {
                console.error(
                    "[Master] Invalid server endpoint:",
                    body
                );
                return;
            }

            var nextWs;

            if (
                body.indexOf("ws://") === 0 ||
                body.indexOf("wss://") === 0
            ) {
                nextWs = body;
            } else if (
                body.indexOf("localhost") === 0 ||
                body.indexOf("127.0.0.1") === 0
            ) {
                nextWs = "ws://" + body;
            } else {
                nextWs = "wss://" + body;
            }

            if (
                this.gameMode === ":party" &&
                this.partyToken
            ) {
                nextWs +=
                    "?party_id=" +
                    self.encodeURIComponent(
                        this.partyToken
                    );
            }

            this.ws = nextWs;

            /*
             * Do not call core.disconnect() here.
             *
             * core.connect() reaches LM.connect(), and LM.connect() already
             * closes the previous socket before creating the replacement.
             *
             * core.disconnect() reaches LM.closeConnection(), which removes
             * the socket onclose callback before closing. Waiting for
             * master.onDisconnect() after core.disconnect() therefore leaves
             * pendingConnection stuck and prevents region/gamemode changes.
             */
            this.pendingConnection = null;
            this.intentionalDisconnect = true;
            this.connectionActive = false;

            if (!self.core) {
                this.intentionalDisconnect = false;
                return;
            }

            try {
                self.core.connect(this.ws);
                this._lastConnectAt = Date.now();
                /*
                 * LM.connect() already unbound and closed the previous socket, so
                 * its onclose can no longer consume this flag. Clear it now, or a
                 * new socket that fails before opening is treated as intentional
                 * and never retried.
                 */
                this.intentionalDisconnect = false;
            } catch (connectError) {
                this.connectionActive = false;
                this.intentionalDisconnect = false;

                console.error(
                    "[Master] Failed to connect:",
                    connectError
                );
            }
        },
        reconnect(table, reason) {
            if (window.legendModFromWebsite) {
                return;
            }

            if (!this.region || this.region === "Private") {
                return;
            }

            /* reconnect(true) means "same server" (client/protocol version change, logout).
             * On a private server that is not master's to do (it connected to the last
             * agar.io arena); after a direct join (token, ?sip= link) with nothing started
             * by master since, serverIP is still the last bouncer arena: reopen the joined one. */
            var currentLm = self.legendmod;
            if (table && currentLm && currentLm.ws && currentLm.serverType) {
                if (currentLm.serverType !== "agario") {
                    console.log("[Master] reconnect(true) skipped on a " + currentLm.serverType + " server:", reason || "unspecified");
                    return;
                }
                if (this._lmDirectGen === this.connectionGeneration && currentLm.ws !== this.ws && self.core) {
                    this.reconnectReason = reason || "unspecified";
                    self.core.connect(currentLm.ws);
                    /* Without this the failure counter in onDisconnect reset on every
                     * drop of a ?sip=/token arena: endless reconnects with no delay. */
                    this._lastConnectAt = Date.now();
                    return;
                }
            }

            var generation =
                ++this.connectionGeneration;

            /*
             * Remember why this reconnect began. This value is diagnostic only;
             * compatibility does not depend on callers supplying the second argument.
             */
            this.reconnectReason =
                reason || "unspecified";

            /* In a party, findServer(":party") would create a NEW party and overwrite the
             * code; rejoin the current one instead. */
            if (!table && this.gameMode === ":party" && this.partyToken) {
                this.joinParty(this.partyToken, { rejoin: true });
                return;
            }

            if (table && this.serverIP) {
                this.connect(
                    this.serverIP,
                    generation
                );
            } else {
                this.findServer(
                    this.region,
                    this.gameMode,
                    generation
                );
            }
        },
        onConnect() {
            /* a server is joined (also by token or a private server): Play no longer reconnects */
            this._lmFindGaveUp = false;
            this.connectionActive = true;
            this.intentionalDisconnect = false;
            this.pendingConnection = null;

            if (this.gameMode === ":party") {
                this.updatePartyToken();
            }
        },
        onDisconnect() {
            var wasIntentional = this.intentionalDisconnect;
            var pending = this.pendingConnection;

            this.connectionActive = false;
            this.intentionalDisconnect = false;
            this.pendingConnection = null;

            if (
                wasIntentional &&
                pending &&
                pending.generation === this.connectionGeneration &&
                self.core
            ) {
                this.ws = pending.ws;
                this.connectionActive = true;

                try {
                    self.core.connect(this.ws);
                } catch (connectError) {
                    this.connectionActive = false;
                    console.error("[Master] Failed to open replacement connection:", connectError);
                }

                return;
            }

            if (wasIntentional) {
                console.log(
                    "[Master] Intended disconnect ignored:",
                    this.reconnectReason || "connection replacement"
                );
                return;
            }

            /*
             * Reason sent by the server (protobuf type 20) just before closing.
             * 3 login elsewhere, 5 banned, 10 user deleted: reconnecting only
             * kicks the other session again / fails again, so stop.
             * 14 invalid token, 15 expired token: reconnect as guest instead of
             * resending the same dead token in a loop.
             */
            var lastDisconnect = window._lmLastDisconnect;
            window._lmLastDisconnect = null;
            var serverReason =
                lastDisconnect && Date.now() - lastDisconnect.time < 10000
                    ? lastDisconnect.reason
                    : null;

            /*
             * Right after a server switch the old session can briefly overlap and
             * cause reason 3 on the new socket: reconnect once in that case.
             * The retry is re-armed by the next successful login (type 11).
             */
            if (
                serverReason === 3 &&
                Date.now() - (this._lastConnectAt || 0) < 5000 &&
                !this._reason3Retried
            ) {
                this._reason3Retried = true;
                serverReason = null;
            }

            if (serverReason === 3 || serverReason === 5 || serverReason === 10) {
                console.log("[Master] Not reconnecting: server disconnect reason " + serverReason);
                return;
            }

            var dropToken = serverReason === 14 || serverReason === 15;

            console.log("[Master] Unexpected disconnect; reconnecting");

            window._lwReconnecting = true;

            var savedToken = this.accessToken;
            var savedContext = this.context;
            var savedLoggedIn = window.loggedIn;

            if (dropToken) {
                this.accessToken = null;
                window.loggedIn = false;
                savedToken = null;
                /*
                 * Reason 14/15: the token expired, but the Google/FB session is
                 * usually still valid (Delta requests a refresh here). Get a fresh
                 * token silently and log in again; only ask the user if that fails.
                 */
                var refreshMaster = this;
                this.refreshSocialToken(true, function (ok) {
                    if (ok) {
                        window.loggedIn = true;
                        if (window.legendmod) window.legendmod.accessTokenSent = false;
                        refreshMaster.login();
                    } else if (typeof toastr !== "undefined") {
                        toastr.warning(_lmMTag('server') + _lmMT("loginExpired", "Your login expired. Please log in again."));
                    }
                });
            }

            /*
             * Back off on repeated failures: a server that accepts and then closes
             * (rejected version, kick) used to be retried every ~0.5 s forever.
             * The counter resets once a connection lasted more than a minute.
             */
            if (Date.now() - (this._lastConnectAt || 0) > 60000) this._unexpectedFails = 0;
            this._unexpectedFails = (this._unexpectedFails || 0) + 1;
            if (this._unexpectedFails > 8) {
                this._unexpectedFails = 0;
                window._lwReconnecting = false;
                /* the same gave-up state as findServer's: Play stays enabled (lmPlayBlockReason)
                 * and reconnects (setNick), as the toast says */
                this._lmFindGaveUp = true;
                console.warn("[Master] Giving up after 8 failed reconnects");
                if (typeof toastr !== "undefined") {
                    toastr.error(_lmMTag('server') + _lmMT("connDrops", "The connection keeps dropping. Press Play or change the server to try again."));
                }
                return;
            }

            var master = this;
            var reconnectGeneration = this.connectionGeneration;
            var doReconnect = function () {
                /* The user changed region/server meanwhile: their connect wins. */
                if (master.connectionGeneration !== reconnectGeneration) return;
                /* The first two retries reopen the same arena (or the arena joined by token/link),
                 * so a network blip does not drop the player into a random arena of the region;
                 * if that arena is gone, later retries search for a new one. */
                var lmNow = self.legendmod;
                var onAgario = !lmNow || !lmNow.serverType || lmNow.serverType === "agario";
                var sameServer = onAgario && master._unexpectedFails <= 2 &&
                    (!!master.serverIP || master._lmDirectGen === master.connectionGeneration);
                master.reconnect(sameServer, sameServer ? "unexpected-disconnect-same-server" : "unexpected-disconnect");

                if (savedToken && savedContext) {
                    master.accessToken = savedToken;
                    master.context = savedContext;
                    window.loggedIn = savedLoggedIn;
                }
            };
            var reconnectDelay = this._unexpectedFails <= 1 ? 0 : Math.min(30000, 1000 * Math.pow(2, this._unexpectedFails - 2));
            if (reconnectDelay > 0) {
                console.log("[Master] Reconnect attempt " + this._unexpectedFails + " in " + reconnectDelay + " ms");
                setTimeout(doReconnect, reconnectDelay);
            } else {
                doReconnect();
            }

            /* Only the newest reconnect may clear the flag: an older timer used to clear
             * it while a later, longer-delayed reconnect was still pending. */
            if (this._lwReconnectingTimer) clearTimeout(this._lwReconnectingTimer);
            this._lwReconnectingTimer = setTimeout(function() {
                master._lwReconnectingTimer = null;
                window._lwReconnecting = false;
            }, 3000 + reconnectDelay);
        },
        recaptchaRequested() {
            window.agarCaptcha.requestCaptcha(true);
        },
        sendRecaptchaResponse(mmCoreSplitViewBlock) {
            if (self.core) {
					self.core.recaptchaHandlerResponse(mmCoreSplitViewBlock);				
			}
        },
        notifyToken(n) {
            this.sendRecaptchaResponse(n);
        },
        setNick() {
            if (this._lmFindGaveUp) {
                this._lmFindGaveUp = false;
                this.reconnect(false, "play-after-no-server");
            }
            this.login();
            var result = $("#nick").val();
            //if (result && result.length > 15) {
			if (result && fancyCount2(result) > 15) {
				while (fancyCount2(result) > 15) {
					result= result.slice(0,-1)
				}
                //result = result.substring(0, 15);
            }
            if (self.core) {
                self.core.sendNick(result);
            }
        },
/*		
        setNick() {
            this.login();
            var result = $("#nick").val();
            if (result && result.length > 15) {	
                result = result.substring(0, 15);
            }
            if (self.core) {
                self.core.sendNick(result);
            }
        },	
*/		
        spectate() {
            if (self.core) {
                self.core.sendSpectate();
            }
        },
        updatePartyToken() {
            $("#party-token, .party-token").val(this.partyToken);
        },
        checkHash() {
            if (this.checkPartyHash()) {
                this.joinParty(self.location.hash);
            } else {
                var fm = ["#ffa", "#battleroyale", "#teams", "#experimental"];
                if (self.location.hash && -1 != fm.indexOf(self.location.hash)) {
                    this.setGameMode(self.location.hash.replace("#", ":"));
                }
            }
        },
        checkPartyHash() {
            return self.location.hash && 7 == self.location.hash.length;
        },
        replaceHistoryState(name) {
            if (self.history && self.history.replaceState) {
                self.history.replaceState({}, self.document.title, name);
            }
        },
        facebookLogin() {
            self.facebookLogin();
        },
        doLoginWithFB(session) {
            var prevContext = this.context;
            if (this.context !== "facebook" || this.accessToken !== session) this._lmMonitorProfile = null;
            this.context = "facebook";
            /* A new token may be sent while this connection is not logged in yet
             * (an earlier attempt got no login response). */
            if (window.legendmod && !window.legendmod.loginConfirmed) window.legendmod.accessTokenSent = false;
            this.accessToken = session;
            this._tokenTime = Date.now();
            this._startTokenRefresh();
            this._reloginOnProviderSwitch(prevContext);
        },
        doLoginWithGPlus(value) {
            var prevContext = this.context;
            if (this.context !== "google" || this.accessToken !== value) this._lmMonitorProfile = null;
            this.context = "google";
            /* A new token may be sent while this connection is not logged in yet
             * (an earlier attempt got no login response). */
            if (window.legendmod && !window.legendmod.loginConfirmed) window.legendmod.accessTokenSent = false;
            this.accessToken = value;
            this._tokenTime = Date.now();
            this._startTokenRefresh();
            this._reloginOnProviderSwitch(prevContext);
        },
        /*
         * Provider switch (Facebook <-> Google) on a connection that is already logged in:
         * the token goes out once per connection, so the server kept the old account while
         * the UI showed the new profile until some later reconnect. Open a fresh connection
         * to the same server; its login sends the new token. Token refreshes keep the same
         * provider and do not reconnect.
         */
        _reloginOnProviderSwitch(prevContext) {
            var lm = window.legendmod;
            if (!prevContext || prevContext === this.context || !lm || lm.loginConfirmed !== true) return;
            console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Login provider changed (" + prevContext + " -> " + this.context + "), reconnecting for the new account");
            if (lm.serverType === "agario") {
                this.reconnect(true, "login provider change");
            } else if ((lm.serverType === "expandingland" || lm.isLegendWorld) && lm.ws && self.core) {
                self.core.connect(lm.ws);
            }
        },
        /*
         * Like Delta's AccountManager: refresh the provider token before it
         * expires (Google id_token lives ~1 hour). Otherwise every reconnect
         * after an hour sent an expired token and the session was dropped.
         * The current connection stays logged in; the fresh token is used by
         * the next login() on a new connection.
         */
        _startTokenRefresh() {
            if (this._tokenRefreshTimer) return;
            var m = this;
            this._tokenRefreshTimer = setInterval(function () {
                m.refreshSocialToken();
            }, 5 * 60 * 1000);
        },
        /* force: skip the token-age check (server said the token expired).
         * onDone(ok), optional, is called once with the result. */
        refreshSocialToken(force, onDone) {
            var doneCalled = false;
            var done = function (ok) {
                if (doneCalled) return;
                doneCalled = true;
                if (typeof onDone === "function") onDone(ok);
            };
            if (!force && (!this.accessToken || Date.now() - (this._tokenTime || 0) < 40 * 60 * 1000)) return;
            var m = this;
            try {
                if (this.context === "google" && self.gapi && self.gapi.auth2) {
                    var authInstance = self.gapi.auth2.getAuthInstance();
                    var googleUser = authInstance && authInstance.isSignedIn.get() ? authInstance.currentUser.get() : null;
                    if (googleUser && typeof googleUser.reloadAuthResponse === "function") {
                        googleUser.reloadAuthResponse().then(function (auth) {
                            if (auth && auth.id_token && m.context === "google") {
                                _lmRefreshMonitorProfile(m, "google", auth.id_token);
                                m.accessToken = auth.id_token;
                                m._tokenTime = Date.now();
                                done(true);
                            } else {
                                done(false);
                            }
                        }).catch(function (err) {
                            console.warn("[Master] Google token refresh failed:", err);
                            done(false);
                        });
                    } else {
                        done(false);
                    }
                } else if (this.context === "google" && typeof window._lmGisRefresh === "function") {
                    /* our domains (Google Identity Services): silent re-sign-in of a returning user */
                    window._lmGisRefresh(function (idToken) {
                        if (idToken && m.context === "google") {
                            _lmRefreshMonitorProfile(m, "google", idToken);
                            m.accessToken = idToken;
                            m._tokenTime = Date.now();
                            done(true);
                        } else {
                            done(false);
                        }
                    });
                } else if (this.context === "facebook" && self.FB && typeof self.FB.getLoginStatus === "function") {
                    self.FB.getLoginStatus(function (res) {
                        if (res && res.status === "connected" && res.authResponse && res.authResponse.accessToken && m.context === "facebook") {
                            _lmRefreshMonitorProfile(m, "facebook", res.authResponse.accessToken, res.authResponse.userID);
                            m.accessToken = res.authResponse.accessToken;
                            m._tokenTime = Date.now();
                            done(true);
                        } else {
                            done(false);
                        }
                    }, true);
                } else {
                    done(false);
                }
            } catch (refreshErr) {
                console.warn("[Master] Token refresh error:", refreshErr);
                done(false);
            }
        },
        login() {
            if (this.accessToken) {
                if (this.context === "facebook" && self.core && self.core.sendFbToken) {
                    self.core.sendFbToken(this.accessToken);
                }
                if (this.context === "google" && self.core && self.core.sendGplusToken) {
                    self.core.sendGplusToken(this.accessToken);
                }
            }
        },
        logout() {
            this._lmMonitorProfile = null;
            this.accessToken = null;
            /* Multibox tokens belong to the session that is ending too. */
            this.accessTokenGPlus = null;
            this.accessTokenFB = null;
			this.context = "";
			/* Allow the next login on this connection to send its token. */
			if (window.legendmod) window.legendmod.accessTokenSent = false;
			if (window.legendmod) window.legendmod.loginConfirmed = false;
			if (this._tokenRefreshTimer) {
				clearInterval(this._tokenRefreshTimer);
				this._tokenRefreshTimer = null;
			}
			this._tokenTime = 0;
            console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " logout called, not reconnecting");
			window.loggedIn=false;
            //            this.reconnect();
        },
        setUI() {
            var chat = this;
            $("[data-itr]").each(function() {
                var o = $(this);
                var i = o.attr("data-itr");
                o.html(self.i18n(i));
            });
            $("#gamemode").on("change", function() {
                // When region is Private, the custom handler in ogario.v4.js manages connections
                // (agar2, imsolo, garix, etc.) — don't let master.handleChangeMode redirect to agar.io
                if ($('#region').val() === 'Private') return;
                chat.handleChangeMode();
            });
            $(".btn-play, .btn-play-guest").on("click", function(result) {
                result.preventDefault();
                chat.setNick();
            });
            $(".btn-spectate").on("click", function(result) {
                result.preventDefault();
                chat.spectate();
            });
            $("#create-party-btn-2").on("click", function(event) {
                event.preventDefault();
                chat.createParty();
            });
            $("#join-party-btn-2").on("click", function(result) {
                result.preventDefault();
                chat.joinParty($("#party-token").val());
            });
            self.toggleSocialLogin = function() {
                $("#socialLoginContainer").toggle();
            };
        },
        init() {
            var n = this;
            this.setUI();
            this.getRegionNames();
			if (!window.legendModFromWebsite){ // Skip Agar.io region/hash/geo on private servers
            this.refreshRegionInfo();
			this.checkHash();
			this.getRegionCode()
			this.checkRegion();
            setInterval(function() {
                n.refreshRegionInfo();
            }, 18e4);			
			}
        },
		findFacebookFriends() {
			FB.api("me/friends","GET",{
                    fields: "id, name, picture"
                    }, function(response) {
						if (response != null && response.data != null) {
							window.facebookFriends=response.data;							
                            var _g = 0;
							window.friends=[];
                            while (_g < response.data.length) {
                                window.friends.push(response.data[_g].id);
                                ++_g;
                            }							
                        } else {
                            console.log("Error calling: FP.api");
                        }
			});	
		}		
    };
    self.getStorage = function() {
        var raw = self.localStorage.getItem("storeObjectInfo");
        if (null !== raw) {
            /* a damaged or "null" value used to throw here and break every login */
            try {
                var stored = JSON.parse(raw);
                if (stored && typeof stored === "object") {
                    if (!stored.userInfo || typeof stored.userInfo !== "object") stored.userInfo = {};
                    options = stored;
                }
            } catch (e) {
                self.localStorage.removeItem("storeObjectInfo");
            }
        }
    };
    self.updateStorage = function() {
        self.localStorage.setItem("storeObjectInfo", JSON.stringify(options));
    };
    self.logout = function() {
        /* Don't nuke login state during game server reconnect —
         * reconnect() can trigger FB.getLoginStatus which calls logout
         * when FB cookies expire, killing the Google session too. */
        if (window._lwReconnecting || window._lwAuthRetrying) {
            console.log("[Master] logout() blocked — reconnecting");
            return;
        }
        if (options.context === "google" && api) {
            api.signOut();
        }
        /* Google Identity Services (own domains): without this, the next click picks the same
         * account again automatically and the player cannot switch accounts */
        if (self.google && self.google.accounts && self.google.accounts.id) {
            try { self.google.accounts.id.disableAutoSelect(); } catch (e) { }
        }
        self.localStorage.removeItem("storeObjectInfo");
        /* the in-memory copy would be written back by the next updateStorage() */
        options.loginIntent = "0";
        options.context = null;
        if (options.userInfo) options.userInfo.picture = "";
        $("#helloContainer").attr("data-logged-in", "0");
		$('.progress-bar-star3').text(0);
		$('.progress-bar-star2').text(0);
        $(".progress-bar-striped").width("0%");
		$(".progress-bar-striped2").width("0%");
        $("#login-facebook").attr("class", "menu-bar-button");
        $("#login-google").attr("class", "menu-bar-button");
        /* No toast when nothing was logged in (server switch cleanup), and one toast
         * for a burst of logout() calls. */
        if (!window._lmQuietLogout && !(Date.now() - (self._lmLogoutToastAt || 0) < 3000)) {
            self._lmLogoutToastAt = Date.now();
            toastr.info(_lmMTag('server') + _lmMT("misc.login.loggedOut", "Logged out!"));
        }
		potionsLogout();
        master.logout();
		continuelogout();
    };
    self.facebookLogin = function() {
        /* alert() takes one argument: the console colour codes were shown as "[31m%s[34m%s[0m" */
        var _lmFbMsg = _lmMT("misc.login.fbBlocked", "Facebook login is blocked in your browser. Please check your extensions (ad/tracker blockers) and try again.");
        if (window.toastr) toastr.warning(_lmFbMsg); else alert(_lmFbMsg);
    };
	
	// FB/Google OAuth init — always run, including on private servers
	// (previously guarded by !legendModFromWebsite, which blocked login)
    self.fbAsyncInit = function() {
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
        if (options.loginIntent === "1" && options.context) {
            /* User was logged in last session — restore UI */
            if (options.userInfo && options.userInfo.picture) {
                $(".agario-profile-picture").attr("src", options.userInfo.picture);
            }
            var savedName = self.localStorage.getItem("userfirstname");
            if (savedName) {
                _lmSetProfileName(savedName);
            }
            $("#helloContainer").attr("data-logged-in", "1");

        }
    })();
	
};
function continuelogout(){
        _lmSetProfileName("");
		
        $("#UserProfileUID1").val("");
		$("#replayuid").val("")
		
		$("#UserProfileUUID1").val("");	
        $(".agario-profile-picture").attr('src', 'https://jimboy3100.github.io/LMexpress/assets/icons/profilepic_guest.png');
		$("#stats-content").html("");
		$("#user-info").html("");	
		$(".vanilla-skin-preview").attr('src', 'https://jimboy3100.github.io/LMexpress/assets/icons/profilepic_guest.png');
		$('.progress-bar-star').text("");
		$(".agario-profile-name-container").html('<div class="agario-profile-name"></div>'+
                                        '<div id="coins" style="display: inline-block;">💰000</div>'+
                                        '<div id="dna" style="display: inline-block;">🧬000</div>'+
                                        '<div id="trophy" style="display: inline-block;">🏆000</div>')
		$("#quest-active").html('')
		$("#player-skins").html('');
		
}
function doFB() {
    var monitorToken = window.master && window.master.accessToken;

    FB.api('/me', {
        fields: 'first_name, last_name, gender, id'
    }, function(fbresponse) {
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
		
		if (userid == facebookID){
			setLevelProgressBar();
		}		
		userfirstname = firstName;
        if (userfirstname != null) {
            localStorage.setItem("userfirstname", userfirstname);
        }
        userlastname = lastName;
        if (userlastname != null) {
            localStorage.setItem("userlastname", userlastname);
        }
        userid = facebookID;
        if (userid != null) {
            localStorage.setItem("userid", userid);
        }
        usergender = gender;
        if (usergender != null) {
            localStorage.setItem("usergender", usergender);
        }
        return userfirstname, userlastname, usergender, userid;

    });

	FB.api('/me/friends', function(response){
		window.master.fbUsers = response.data;
	}, {scope: 'user_friends'});	
}
/* Same as doGl(), for a Google Identity Services login: the profile comes from the
 * ID token payload (sub = the Google user id that getId() returned). */
function _lmApplyGoogleProfile(p) {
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
    if (GgUID && userid == GgUID) {
        setLevelProgressBar();
    }
    userfirstname = GgProfileName;
    userid = GgUID;
    userlastname = GgProfileSurName;
    if (userfirstname) localStorage.setItem("userfirstname", userfirstname);
    if (userlastname) localStorage.setItem("userlastname", userlastname);
    if (userid) localStorage.setItem("userid", userid);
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
	
	if (userid == GgUID){
		setLevelProgressBar();
    }
    userfirstname = GgProfileName;
    userid = GgUID;
    userlastname = GgProfileSurName;
    if (userfirstname != null) {
        localStorage.setItem("userfirstname", userfirstname);
    }
    if (userlastname != null) {
        localStorage.setItem("userlastname", userlastname);
    }
    if (userid != null) {
        localStorage.setItem("userid", userid);
    }
    return userfirstname, userlastname, usergender, userid;

}
window.master.fbUsers=[];

var Lmagarversion = "";

window.LMGameConfiguration = null;
window.LMGameConfigurationReady = new Promise(function(resolve) {
    var version = window.agarversion || (typeof Lmagarversion !== 'undefined' && Lmagarversion) || window.LM_STORED_AGARVERSION() || "v15/10935/";
    if (!version.endsWith('/')) version += '/';
    var primaryUrl = window.LM_CONFIG_CDN + "/" + version + "GameConfiguration.json";
    var fallbackUrl = window.LM_CONFIG_URL();
    var settled = false;

    function finish(configuration) {
        if (settled) return;
        settled = true;
        window.LMGameConfiguration = configuration || null;
        window.dispatchEvent(new CustomEvent("lm-game-configuration-ready", {
            detail: window.LMGameConfiguration
        }));
        resolve(window.LMGameConfiguration);
    }

    /*
     * fallbackUrl used to be the same file as primaryUrl, and without timeouts
     * a stalled CDN request left LMGameConfigurationReady pending forever.
     * Fall back to the mirrored copy in this repository instead.
     */
    if (fallbackUrl === primaryUrl) {
        fallbackUrl = "https://www.legendmod.ml/agario/live/GameConfiguration.json";
    }
    $.ajax({ type: "GET", url: primaryUrl, dataType: "json", timeout: 20000 })
        .done(finish)
        .fail(function() {
            $.ajax({ type: "GET", url: fallbackUrl, dataType: "json", timeout: 20000 })
                .done(finish)
                .fail(function() { finish(null); });
        });
});

function getInfo() {
    $.ajax({
        type: "GET",
        url: master.master_url_http + "/info",
        datatype: "json",
        success: function(info) {
            //$("#currentRegion").html($('#region').val());
            var regions = info.regions;
            var currentRegion;
            for (var key in regions) {
                if (key == $('#region').val()) {
                    currentRegion = regions[key];
                    break;
                }
            }
            //console.log(info);
            //console.log(currentRegion);
            if (currentRegion != undefined) {
                $("#numPlayers").html(kFormatter(currentRegion.numPlayers));
                $("#numServers").html(currentRegion.numRealms);
                $("#pps").html(Math.round(currentRegion.avgPlayersPerRealm));
            }
            $("#totalPlayers").html(kFormatter(info.totals.numPlayers));
        }
    });
}
function potionsLogout(){
$("#potions").html('<div id="potion1" class="potion">'+
                                        '<img src="https://jimboy3100.github.io/LMexpress/assets/icons/potion_empty.png" />'+
                                        '<div data-i18n="misc.page.potionEmpty">' + _lmMT("misc.page.potionEmpty", "empty") + '</div>'+
                                    '</div>'+
                                    '<div id="potion2" class="potion">'+
                                        '<img src="https://jimboy3100.github.io/LMexpress/assets/icons/potion_empty.png" />'+
                                        '<div data-i18n="misc.page.potionEmpty">' + _lmMT("misc.page.potionEmpty", "empty") + '</div>'+
                                    '</div>'+
                                   '<div id="potion3" class="potion">'+
                                        '<img src="https://jimboy3100.github.io/LMexpress/assets/icons/potion_empty.png" />'+
                                        '<div data-i18n="misc.page.potionEmpty">' + _lmMT("misc.page.potionEmpty", "empty") + '</div>'+
                                    '</div>')
$("#potions").hide()									
}

function fancyCount2(str){
  const joiner = "\u{200D}";
  const split = str.split(joiner);
  let count = 0;

  for(const s of split){
    //removing the variation selectors
    const num = Array.from(s.split(/[\ufe00-\ufe0f]/).join("")).length;
    count += num;
  }

  //assuming the joiners are used appropriately
  return count / split.length;
}
function ajaxrequestMaster(){            
	$.ajax("//agar.io/mc/agario.js", {
                error() {},
                success(sketchContents) {
                    //var optionMatch = sketchContents.match(/versionString = "(\d+\.\d+\.\d+)"/);
					//var optionMatch = sketchContents.match(/{\s\s\svar\s*versionString\s?=\s?"(\d+\.\d+\.\d+)"/g);
					//var optionMatch = sketchContents.match(/versionString\s?=\s?"(\d+\.\d+\.\d+)"/g);
					var optionMatch = sketchContents.match(/versionString\s*=\s*,?"(\d+\.\d+\.\d+)"/);	
					var optionMatch2 = sketchContents.match(/x-support-proto-version\","(\d+\.\d+\.\d+)"/);
                    if (optionMatch) {
						var pluginNameLast = optionMatch[1];
						console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Current client version from agario.js:", optionMatch[1]);
						var data = window.master.parseClientVersion(pluginNameLast);
                        window.master.setClientVersion(data, pluginNameLast);
						console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Current client version:", data, pluginNameLast);									
                    }
                    if (optionMatch2) {
						var pluginName2 = optionMatch2[1];
						window.master.setxsupportprotoversion(pluginName2);
						console.log("\x1b[31m%s\x1b[34m%s\x1b[0m", consoleMsgLMMaster, " Current x-proto version:", pluginName2);
                    }
                },
                dataType: "text",
                method: "GET",
                cache: false,
                crossDomain: true
            });
}
