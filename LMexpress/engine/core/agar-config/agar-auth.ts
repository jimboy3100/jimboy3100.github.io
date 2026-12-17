// @ts-check
/* agar-auth.js — Website authentication, GIS login, and session state.
 * Extracted from LMexpress/engine/ogario.v4.js (L6444-L7922).
 */
if (/(^|\.)jimboy3100\.github\.io$|(^|\.)legendmod\.ml$|(^|\.)expanding\.land$/i.test(location.hostname)) {
    window.legendModFromWebsite = true;
    if (/(^|\.)expanding\.land$/i.test(location.hostname)) {
        window.expandingLand = true;
    }
    /* (Our domains' Google client id, legend-mod project, is set by master-oauth.js for Google
     * Identity Services; the EnvConfig.gplus_client_id copy written here was read by nothing.) */

    /* Suppress third-party iframe CSP report / sandbox errors from polluting console */
    window.addEventListener('error', function (e) {
        if (e && e.filename && (e.filename.includes('accounts.google.com') || e.filename.includes('csreport') || e.filename.includes('gsi-api'))) {
            if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        }
    }, true);

    /* ── LW: Stateless login state machine ──────────────────────────
     * One _lwAuth object tracks the current login attempt.
     * No sticky provider flags — every login click starts fresh.
     * Only protobuf type-11 from the server confirms login. */

    /* Hardened auth guard: attemptId + done + tabId + timestamp.
     * Every async callback must pass all 5 checks:
     *   1. attemptId matches current attempt
     *   2. provider matches
     *   3. state matches expected (not idle, not logged_in already)
     *   4. not already consumed (done flag)
     *   5. tabId matches (cross-tab isolation)
     *   6. timestamp within window (stale rejection) */
    var _lwTabId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    /** @type {{ loginTimeout: number | null, discordPoll: number | null, discordFinalCheck: number | null, retryTimers: Record<string, number> }} */
    var _lwAuthAsync: { loginTimeout: number | null, discordPoll: number | null, discordFinalCheck: number | null, retryTimers: Record<string, number> } = {
        loginTimeout: null,
        discordPoll: null,
        discordFinalCheck: null,
        retryTimers: {}
    };

    /** @param {string[]} [keepRetryKeys] */
    window._lwCancelAuthAsync = function (keepRetryKeys?: string[]) {
        if (_lwAuthAsync.loginTimeout) clearTimeout(_lwAuthAsync.loginTimeout);
        if (_lwAuthAsync.discordPoll) clearInterval(_lwAuthAsync.discordPoll);
        if (_lwAuthAsync.discordFinalCheck) clearTimeout(_lwAuthAsync.discordFinalCheck);
        _lwAuthAsync.loginTimeout = null;
        _lwAuthAsync.discordPoll = null;
        _lwAuthAsync.discordFinalCheck = null;
        /** @type {Record<string, number>} */
        var kept: Record<string, number> = {};
        Object.keys(_lwAuthAsync.retryTimers).forEach(function (key) {
            if (keepRetryKeys && keepRetryKeys.indexOf(key) !== -1) {
                kept[key] = _lwAuthAsync.retryTimers[key];
                return;
            }
            clearTimeout(_lwAuthAsync.retryTimers[key]);
        });
        _lwAuthAsync.retryTimers = kept;
    };

    window._lwResetAuthState = function () {
        window._lwCancelAuthAsync();
        window._lwAuth = {
            attemptId: (window._lwAuth && window._lwAuth.attemptId) || 0,
            provider: null,
            state: 'idle', /* idle | waiting_oauth | processing_oauth | waiting_server | logged_in */
            startedAt: 0,
            oauthHandled: false,
            done: false,
            tabId: _lwTabId,       /* cross-tab isolation */
            googleAttemptId: 0,    /* snapshot for Google callbacks */
            discordAttemptId: 0    /* snapshot for Discord callbacks */
        };
        window._lw_protobuf102Received = false;
        window._discordLoginDone = false;
        window.legendmod_discordUser = null;
        try { localStorage.removeItem('legendmod_discord'); } catch (e) { }
        try { localStorage.removeItem('legendmod_discord_profile'); } catch (e) { }
        try { sessionStorage.removeItem('legendmod_discord_session'); } catch (e) { }
        console.log('[LW AUTH] State reset to idle');
    };
    /* relogin: a re-send of the session already logged in (gplusRelogin after a reconnect), not a
     * new login: it must not invalidate a Google/Facebook popup the player has open */
    /** @param {string} provider @param {boolean} [relogin] @returns {number} */
    window._lwBeginLogin = function (provider: string, relogin?: boolean): number {
        if (!window._lwAuth) window._lwResetAuthState();
        window._lwCancelAuthAsync();
        if (!relogin && !window.MultiPending && window.master && typeof window.master.authGeneration === 'number') {
            window.master.authGeneration += 1;
        }
        window._lwAuth.attemptId += 1;
        window._lwAuth.provider = provider;
        delete window._lwAuth.failureProvider;
        window._lwAuth.state = 'waiting_oauth';
        if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh();
        window._lwAuth.startedAt = Date.now();
        window._lwAuth.oauthHandled = false;
        window._lwAuth.done = false;
        window._lwAuth.tabId = _lwTabId;
        window._lw_protobuf102Received = false;
        window._discordLoginDone = false;
        console.log('[LW AUTH] Begin login attempt #' + window._lwAuth.attemptId + ' provider=' + provider);
        return window._lwAuth.attemptId;
    };
    /* Accept one OAuth result without declaring the server login complete. */
    /** @param {number} attemptId @param {string} provider @returns {boolean} */
    window._lwTryConsume = function (attemptId: number, provider: string): boolean {
        var a = window._lwAuth;
        if (!a) return false;
        if (a.attemptId !== attemptId) return false;
        if (a.provider !== provider) return false;
        if (a.done || a.oauthHandled) return false;
        if (a.tabId !== _lwTabId) return false;
        /* The OAuth popup (sign-in, 2FA) can take minutes; the server phase has its own 20 s timeout. */
        if (Date.now() - a.startedAt > 300000) return false;
        if (a.state !== 'waiting_oauth') return false;
        a.oauthHandled = true;
        a.state = 'processing_oauth';
        console.log('[LW AUTH] Attempt #' + a.attemptId + ' accepted OAuth result (' + provider + ')');
        return true;
    };
    /*
     * A failed Expanding Land login left the menu looking logged in: the Discord flow sets
     * data-logged-in="1" before the server answers (about line 1239), and every failure path
     * only reset the state and logged to the console. Put the logged-out menu back (the CSS
     * shows the login buttons for data-logged-in="0") and tell the player what to do.
     * Not when the server already confirmed a login or another provider (Facebook/Google)
     * still has a token.
     */
    /** @param {unknown} [devMsg] */
    window._lwShowLoginFailure = function (devMsg?: unknown) {
        if (window.legendmod && window.legendmod.loginConfirmed === true) return;
        var otherLogin = window.master && window.master.accessToken && (window.master.context === 'facebook' || window.master.context === 'google');
        if (!otherLogin) {
            var hello = document.getElementById('helloContainer');
            if (hello) hello.setAttribute('data-logged-in', '0');
        }
        var m = String(devMsg || '');
        var text = lmT(/Popup was blocked/i.test(m) ? 'game1.login.popupBlocked'
            : /Socket did not open/i.test(m) ? 'game1.login.noSocket'
            : /not expanding land/i.test(m) ? 'game1.login.notEl'
            : /timed out/i.test(m) ? 'game1.login.timedOut'
            : 'game1.login.failed');
        if (window.toastr) toastr.error(text);
    };
    /** @param {number} attemptId @param {string} provider @param {string} [message] */
    window._lwFailAuthAttempt = function (attemptId: number, provider: string, message?: string) {
        var a = window._lwAuth;
        if (!a || a.attemptId !== attemptId || a.provider !== provider || a.state === 'logged_in') return;
        if (message) console.error(message);
        window._lwResetAuthState();
        window._lwAuth.failureProvider = provider || '';
        if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh();
        window._lwShowLoginFailure(message);
    };
    /** @param {number} attemptId @param {string} provider @returns {boolean} */
    window._lwIsCurrentAuthAttempt = function (attemptId: number, provider: string): boolean {
        var a = window._lwAuth;
        return !!(a && a.attemptId === attemptId && a.provider === provider &&
            a.tabId === _lwTabId && !a.done && Date.now() - a.startedAt <= 300000);
    };
    /** @param {number} attemptId @param {number} [ms] */
    window._lwArmLoginTimeout = function (attemptId: number, ms?: number) {
        if (_lwAuthAsync.loginTimeout) clearTimeout(_lwAuthAsync.loginTimeout);
        var loginTimer = setTimeout(function () {
            if (_lwAuthAsync.loginTimeout !== loginTimer) return;
            _lwAuthAsync.loginTimeout = null;
            if (window._lwAuth &&
                window._lwAuth.attemptId === attemptId &&
                window._lwAuth.state !== 'logged_in') {
                console.warn('[LW AUTH] Login attempt #' + attemptId + ' timed out');
                var failedProvider = window._lwAuth.provider;
                window._lwResetAuthState();
                window._lwAuth.failureProvider = failedProvider || '';
                if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh();
                /* on a non Expanding Land server the login is never sent (see _lw_authServerGate) */
                var _lwGateNow = (typeof _lw_authServerGate === 'function') ? _lw_authServerGate() : '';
                window._lwShowLoginFailure(_lwGateNow === 'skip' ? 'not expanding land' : 'timed out');
            }
        }, ms || 20000);
        _lwAuthAsync.loginTimeout = loginTimer;
    };
    /* Initialize on page load */
    window._lwResetAuthState();

    /* Google login is handled by gapi.auth2 loaded in play.html and
     * master.js's gapiAsyncInit → setup() → api.attachClickHandler(). */

    /* LW: Send opcode 102 directly via legendmod's socket.
     * Used when MC (from agario.core.js) is unavailable (e.g. expanding.land).
     * The server's fallback parser scans for the longest printable ASCII run
     * in the opcode 102 payload, so we just embed the token as raw bytes.
     * Format: [102][token ASCII bytes] — server hashes this into a UID. */
    /** @param {string} key @param {number | undefined} attemptId @param {string | null | undefined} provider @param {number} initialDelay @param {() => boolean} sendWhenOpen true: sent or nothing to send */
    function _lwScheduleAuthSocketSend(key: string, attemptId: number | undefined, provider: string | null | undefined, initialDelay: number, sendWhenOpen: () => boolean) {
        var auth = window._lwAuth;
        if (!auth || auth.attemptId !== attemptId || auth.provider !== provider) return;
        var socketTarget = typeof legendmod !== 'undefined' ? legendmod.ws : null;
        var attempts = 0;
        var maxAttempts = 10;
        if (_lwAuthAsync.retryTimers[key]) clearTimeout(_lwAuthAsync.retryTimers[key]);
        delete _lwAuthAsync.retryTimers[key];

        /** @param {number} delay */
        function schedule(delay: number) {
            var timer = setTimeout(function () {
                if (_lwAuthAsync.retryTimers[key] !== timer) return;
                delete _lwAuthAsync.retryTimers[key];
                attemptSend();
            }, delay);
            _lwAuthAsync.retryTimers[key] = timer;
        }

        function attemptSend() {
            var current = window._lwAuth;
            if (!current || current.attemptId !== attemptId || current.provider !== provider) return;
            if (current.state !== 'logged_in' && !window._lwIsCurrentAuthAttempt(attemptId, provider)) return;
            if (socketTarget && typeof legendmod !== 'undefined' && legendmod.ws !== socketTarget) return;
            if (sendWhenOpen()) return;
            attempts++;
            if (attempts >= maxAttempts) {
                if (current.state !== 'logged_in') {
                    window._lwFailAuthAttempt(attemptId, provider, '[LW AUTH] Socket did not open for ' + key);
                }
                return;
            }
            schedule(1000);
        }

        if (initialDelay > 0) {
            schedule(initialDelay);
        } else {
            attemptSend();
        }
    }

    /* Only Expanding Land may get the login token or Discord profile (opcodes 102/204).
     * Allowlist, not blocklist: delt.io ('deltio') and custom ?sip= servers ('private')
     * are third parties. A proxied Expanding Land URL starts as 'private' and becomes
     * 'expandingland' when its opcode-240 beacon arrives, so 'private'/unknown waits
     * (the scheduler retries) instead of sending.
     * Returns 'send', 'wait' or 'skip'. (window.LM is only a UI stub; the connection
     * state is on legendmod.) */
    function _lw_authServerGate() {
        if (typeof legendmod === 'undefined' || !legendmod) return 'wait';
        /* any server can send the Expanding Land beacon: the token only goes to an Expanding
         * Land host name (legendmod._lmElTokenHost, set by connect()) */
        if (legendmod.isLegendWorld === true || legendmod.serverType === 'expandingland') return legendmod._lmElTokenHost === true ? 'send' : 'skip';
        if (!legendmod.serverType || legendmod.serverType === 'private') return 'wait';
        return 'skip';
    }

    /** @param {string} token @param {string} [socialId] @param {string} [displayName] @param {number} [attemptId] @param {string | null} [provider] */
    function _lw_sendLogin102(token: string, socialId?: string, displayName?: string, attemptId?: number, provider?: string | null) {
        attemptId = attemptId || (window._lwAuth && window._lwAuth.attemptId);
        provider = provider || (window._lwAuth && window._lwAuth.provider);
        _lwScheduleAuthSocketSend(provider + ':102', attemptId, provider, 0, function () {
            var gate102 = _lw_authServerGate();
            if (gate102 === 'skip') {
                console.log('[LW Login] Skipping opcode 102 for non Expanding Land server: ' + legendmod.serverType);
                return true;
            }
            if (gate102 === 'wait') return false;
            if (typeof legendmod !== 'undefined' && legendmod.isSocketOpen && legendmod.isSocketOpen()) {
                /* Prepend social ID and display name as header lines before the token.
                 * Format: "SID:<socialId>\nNAME:<displayName>\n<token>"
                 * Server parses these prefixes before hashing the token. */
                var tokenBytes = [];
                /** @param {ArrayLike<number>} arr */
                var pushBytes = function (arr: ArrayLike<number>) { for (var k = 0; k < arr.length; k++) tokenBytes.push(arr[k]); };
                if (socialId) { pushBytes(new TextEncoder().encode('SID:')); pushBytes(_lw_utf8Field(socialId, 30)); tokenBytes.push(10); }
                if (displayName) { pushBytes(new TextEncoder().encode('NAME:')); pushBytes(_lw_utf8Field(displayName, 62)); tokenBytes.push(10); }
                for (var i = 0; i < token.length; i++) {
                    tokenBytes.push(token.charCodeAt(i) & 0xFF); /* tokens are ASCII */
                }
                var view = legendmod.createView(1 + tokenBytes.length);
                view.setUint8(0, 102); // opcode
                for (var j = 0; j < tokenBytes.length; j++) {
                    view.setUint8(1 + j, tokenBytes[j]);
                }
                legendmod.sendMessage(view);
                console.log('[LW Login] Sent opcode 102 (token_len=' + token.length + ' socialId=' + (socialId || 'none') + ')');
                return true;
            }
            return false;
        });
    }

    /* UTF-8 bytes of a login/profile string (the server stores the bytes as UTF-8;
     * `charCodeAt & 0xFF` corrupted every non-ASCII name). Newlines and NULs end the
     * server's fields, so drop them; cut at maxBytes on a character boundary. */
    /** @param {unknown} text @param {number} maxBytes @returns {Uint8Array} */
    function _lw_utf8Field(text: unknown, maxBytes: number): Uint8Array {
        var bytes = new TextEncoder().encode(String(text || '').replace(/[\r\n\0]/g, ' '));
        var len = Math.min(bytes.length, maxBytes);
        while (len > 0 && len < bytes.length && (bytes[len] & 0xC0) === 0x80) len--;
        return bytes.subarray(0, len);
    }

    /* LW: Send opcode 204 (Discord profile data) via legendmod's socket.
     * Format: [204][auth_provider=3][socialId\0][displayName\0]
     * Avatar is NOT sent — profile picture is rendered client-side only. */
    /** @param {LmDiscordUser} discordUser @param {number} [attemptId] */
    function _lw_sendDiscordProfile(discordUser: LmDiscordUser, attemptId?: number) {
        attemptId = attemptId || (window._lwAuth && window._lwAuth.attemptId);
        _lwScheduleAuthSocketSend('discord:204', attemptId, 'discord', 500, function () {
            var gate204 = _lw_authServerGate();
            if (gate204 === 'skip') {
                console.log('[LW Discord] Skipping opcode 204 for non Expanding Land server: ' + legendmod.serverType);
                return true;
            }
            if (gate204 === 'wait') return false;
            if (typeof legendmod !== 'undefined' && legendmod.isSocketOpen && legendmod.isSocketOpen()) {
                var socialId = discordUser.id || '';
                var displayName = discordUser.globalName || discordUser.username || '';
                var idBytes = _lw_utf8Field(socialId, 30);
                var nameBytes = _lw_utf8Field(displayName, 63);
                var totalLen = 2 + idBytes.length + 1 + nameBytes.length + 1;
                var view = legendmod.createView(totalLen);
                var offset = 0;
                view.setUint8(offset++, 204);
                view.setUint8(offset++, 3); // auth_provider = discord
                // Social ID
                for (var ci = 0; ci < idBytes.length; ci++)
                    view.setUint8(offset++, idBytes[ci]);
                view.setUint8(offset++, 0); // null terminator
                // Display name (UTF-8)
                for (var ni = 0; ni < nameBytes.length; ni++)
                    view.setUint8(offset++, nameBytes[ni]);
                view.setUint8(offset++, 0); // null terminator
                legendmod.sendMessage(view);
                console.log('[LW Discord] Sent opcode 204 (id=' + socialId + ' name=' + displayName + ')');
                return true;
            }
            return false;
        });
    }

    /* LW: Core Discord login function — used by both initial auth and reconnects.
     * On agar.io: uses MC.doLoginWithGPlus() (agario.core.js available).
     * On expanding.land: sends opcode 102 directly via legendmod socket. */
    /** @param {LmDiscordUser | null | undefined} discordUser */
    window._lw_applyDiscordLogin = function (discordUser: LmDiscordUser | null | undefined) {
        if (!discordUser || !discordUser.token) return;
        var attemptId = window._lwAuth && window._lwAuth.discordAttemptId;
        if (!window._lwIsCurrentAuthAttempt(attemptId, 'discord')) return;
        /* Reset protobuf flag so temporary fallback can run for this new login.
         * It will be set back to true when the server's type-11 response arrives. */
        window._lw_protobuf102Received = false; /* debug marker */
        window.legendmod_discordUser = discordUser;

        /* The current official MiniclipAPI has no doLoginWithGPlus (only doLoginWithGoogle,
         * which expects a Google id_token): without it, send opcode 102 directly. */
        const miniclip = window.MC;
        if (miniclip && typeof miniclip.doLoginWithGPlus === 'function') {
            /* Keep the legacy official-client path and receiver. A partial SDK
             * lacking a setter failed before; do not silently switch transports. */
            if (discordUser.avatar) {
                if (typeof miniclip.setProfilePicture !== 'function') throw new TypeError('MC.setProfilePicture is not a function');
                miniclip.setProfilePicture(discordUser.avatar);
                window.googlePic = discordUser.avatar;
            }
            if (typeof miniclip.setSocialId !== 'function') throw new TypeError('MC.setSocialId is not a function');
            miniclip.setSocialId(discordUser.id);
            miniclip.doLoginWithGPlus({
                access_token: discordUser.token,
                expires_in: 604800
            });
        } else {
            /* expanding.land path: MC unavailable, send opcode 102 directly */
            _lw_sendLogin102(discordUser.token, discordUser.id, discordUser.globalName || discordUser.username, attemptId, 'discord');
        }
        if (window._lwIsCurrentAuthAttempt(attemptId, 'discord')) {
            window._lwAuth.state = 'waiting_server';
            window._lwArmLoginTimeout(attemptId);
        }

        /* UI updates — work on both domains */
        if (discordUser.avatar) {
            var pics = document.querySelectorAll('.agario-profile-picture');
            for (var i = 0; i < pics.length; i++) /** @type {HTMLImageElement} */ ((pics[i]) as HTMLImageElement).src = discordUser.avatar;
            window.googlePic = discordUser.avatar;
        }
        var hello = document.getElementById('helloContainer');
        if (hello) hello.setAttribute('data-logged-in', '1');
        var profileName = document.querySelector('.agario-profile-name');
        if (profileName) profileName.textContent = discordUser.globalName || discordUser.username;
        var slc = document.getElementById('socialLoginContainer');
        if (slc) slc.style.display = 'none';

        /* [DEBUG FALLBACK] LW: Temporary profile fields from Discord user data.
         * This ONLY runs if the server's protobuf type-11 profile response
         * has NOT arrived yet. Once pkt_102_login_response arrives (with the
         * refreshed profile from opcode 204→102), updateUserInfo() will
         * overwrite these values with authoritative server data.
         * The server UID and this fallback UID are DIFFERENT identifiers,
         * so we do NOT set window.agarioUID here — that must come from protobuf. */
        if ((window.expandingLand || window.legendModFromWebsite) && (!window._lwAuth || window._lwAuth.state !== 'logged_in')) {
            console.log('[LW Discord FALLBACK] Setting temporary profile (protobuf not received yet)');
            /* Social ID = Discord user ID (temporary until server confirms) */
            if (discordUser.id) {
                window.lmIdentitySet({ agarioID: discordUser.id }, 'discord fallback');
                try { localStorage.setItem("agarioID", discordUser.id); } catch (e) { }
            }
            /* Do NOT set window.agarioUID here — authoritative UID comes from server protobuf.
             * The old code hashed the token into 'discord-XXXXXXXX' which didn't match
             * the server's uid_hex_to_numeric() format at all. */
            /* Display name for profile panel (temporary until server confirms) */
            if (discordUser.globalName || discordUser.username) {
                var name = discordUser.globalName || discordUser.username;
                $('.agario-profile-name').text(name);
            }
        }

        /* Send opcode 204 with Discord avatar for server-side profile */
        _lw_sendDiscordProfile(discordUser, attemptId);

        /* Register gplusRelogin and facebookRelogin for reconnects.
         * On agar.io the engine calls this; on server switch our hook calls it. */
        /** @param {(attempted: boolean) => void} [callback] @returns {boolean} */
        window.gplusRelogin = function (callback?: (attempted: boolean) => void): boolean {
            var user = window.legendmod_discordUser;
            if (!user) {
                try {
                    var saved = sessionStorage.getItem('legendmod_discord_session');
                    if (saved) {
                        user = JSON.parse(saved);
                        window.legendmod_discordUser = user;
                    }
                } catch (e) { }
            }
            var auth = window._lwAuth;
            var attempted = false;
            if (user && user.token && auth && (auth.provider === 'discord' || !auth.provider)) {
                var newAttemptId = window._lwBeginLogin('discord', true);
                window._lwAuth.discordAttemptId = newAttemptId;
                const miniclip = window.MC;
                if (miniclip && typeof miniclip.doLoginWithGPlus === 'function') {
                    miniclip.doLoginWithGPlus({ access_token: user.token, expires_in: 604800 });
                } else {
                    _lw_sendLogin102(user.token, user.id, user.globalName || user.username, newAttemptId, 'discord');
                }
                _lw_sendDiscordProfile(user, newAttemptId);
                window._lwAuth.state = 'waiting_server';
                attempted = true;
                console.log('[LW Discord] gplusRelogin: re-authenticating attempt #' + newAttemptId);
            }
            if (callback) callback(attempted);
            return attempted;
        };

        console.log('[LW Discord] Applied login for', discordUser.globalName || discordUser.username);
    };

    /* ── LW: Agar.io-style login success notification ─────────────────
     * Triggered ONLY after confirmed protobuf type-11 login response.
     * Uses server-confirmed provider/name, NOT raw OAuth callback data.
     * Visually matches agar.io's native blue login notification. */
    /** @param {string} provider @param {string} [displayName] */
    window._lw_showLoginSuccess = function (provider: string, displayName?: string) {
        /* De-duplicate: don't show if we already showed for this session */
        if (window._lw_loginNotifShown) return;
        window._lw_loginNotifShown = true;

        /* Inject CSS once */
        if (!document.getElementById('lw-login-notif-css')) {
            var style = document.createElement('style');
            style.id = 'lw-login-notif-css';
            style.textContent =
                '#lw-login-notif{position:fixed;top:20px;left:50%;transform:translateX(-50%) translateY(-80px);' + /* i18n-ok: CSS of the login notice */
                'z-index:99999;background:linear-gradient(135deg,#4285f4,#356ac3);border-radius:var(--lm-radius,6px);' +
                'padding:14px 28px;box-shadow:0 4px 24px rgba(66,133,244,.45);display:flex;align-items:center;gap:12px;' +
                'font-family:"Inter","Segoe UI",sans-serif;color:#fff;opacity:0;' +
                'transition:transform .5s cubic-bezier(.4,0,.2,1),opacity .5s ease;}' +
                '#lw-login-notif.show{transform:translateX(-50%) translateY(0);opacity:1;}' +
                '#lw-login-notif.hide{transform:translateX(-50%) translateY(-40px);opacity:0;}' +
                '#lw-login-notif .lw-ln-icon{width:28px;height:28px;border-radius:50%;' + /* i18n-ok: CSS of the login notice */
                'display:flex;align-items:center;justify-content:center;font-size:16px;' +
                'background:rgba(255,255,255,.2);flex-shrink:0;}' +
                '#lw-login-notif .lw-ln-text{font-size:14px;font-weight:500;white-space:nowrap;}' +
                '#lw-login-notif .lw-ln-name{font-weight:700;}';
            document.head.appendChild(style);
        }

        /* Provider icon */
        /** @type {Record<string, string>} */
        var iconMap: Record<string, string> = { Google: '🔵', Discord: '🟣', Facebook: '🔷' };
        var icon = iconMap[provider] || '✓';

        /* Build notification element */
        var el = document.createElement('div');
        el.id = 'lw-login-notif';
        var iconEl = document.createElement('span');
        iconEl.className = 'lw-ln-icon';
        iconEl.textContent = icon;
        var textEl = document.createElement('span');
        textEl.className = 'lw-ln-text';
        var providerEl = document.createElement('b');
        providerEl.textContent = provider || 'Legend Mod';
        var nameEl = document.createElement('span');
        nameEl.className = 'lw-ln-name';
        nameEl.textContent = displayName || lmT('game1.login.player');
        /* "Logged in to {0} as {1}": the words around the two names come from the language pack */
        String(lmT('game1.login.loggedIn')).split(/(\{[01]\})/).forEach(function (part) {
            if (part === '{0}') textEl.appendChild(providerEl);
            else if (part === '{1}') textEl.appendChild(nameEl);
            else if (part) textEl.appendChild(document.createTextNode(part));
        });
        el.appendChild(iconEl);
        el.appendChild(textEl);
        document.body.appendChild(el);

        /* Animate in */
        requestAnimationFrame(function () {
            requestAnimationFrame(function () { el.classList.add('show'); });
        });

        /* Fade out after 4 seconds */
        setTimeout(function () {
            el.classList.remove('show');
            el.classList.add('hide');
            setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 600);
        }, 4000);

        console.log('[LW] Login notification: ' + provider + ' / ' + displayName);
    };

    /* User-initiated manual logout tracking */
    window._isUserManualLogout = false;
    window._isChangingToPrivateServer = false;
    window._loginRetryCount = 0;
    var MAX_LOGIN_RETRIES = 3;

    /* Capture phase: the button's inline onclick="logout()" runs at the target,
     * before a handler delegated to document would see the click. */
    document.addEventListener('click', function (event) {
        /* the clicked element (closest checked: an element) */
        var target = event.target && /** @type {Element} */ ((event.target) as Element).closest ?
            /** @type {Element} */ ((event.target) as Element).closest('#logoutbtn, .btn-logout, [data-itr="page_logout"]') : null;
        if (!target) return;
        console.log('[LW AUTH] User manually clicked Logout button');
        window._isUserManualLogout = true;
    }, true);

    /* A real login session: a social token/provider. window.loggedIn, loginConfirmed and
     * the UIDs do not count, a server-sent profile sets them on a guest connection too
     * (Expanding Land re-sends it, e.g. after opcode 204 or a potion open). */
    window._lmHasLoginSession = function () {
        var m = window.master;
        if (m && (m.accessToken || m.context === 'facebook' || m.context === 'google')) return true;
        var a = window._lwAuth;
        if (a && a.provider && a.state && a.state !== 'idle') return true;
        if (window._discordLoginDone || window.legendmod_discordUser) return true;
        var lm = window.legendmod;
        return !!(lm && lm.serverType === 'agario' && !lm.isLegendWorld && lm.loginConfirmed === true);
    };

    /* Reset ALL login state on logout so provider switching works */
    var _origLogout = window.logout;
    window.logout = function (logoutOpts?: LmLogoutOptions) {
        /* who keeps logging out (the 'Logged out!' toast comes from here): the stack is
         * printed on every call with localStorage.lmDebugLogout = '1', otherwise once
         * when logout() runs more than 2 times within 10 s */
        try {
            var _lmLoNow = Date.now();
            var _lmLoTimes = window._lmLogoutTimes = (window._lmLogoutTimes || []).filter(/** @param {number} t */ function (t: number) { return _lmLoNow - t < 10000; });
            _lmLoTimes.push(_lmLoNow);
            if (_lmLoTimes.length === 1) window._lmLogoutBurstLogged = false;
            var _lmLoDebug = false;
            try { _lmLoDebug = localStorage['lmDebugLogout'] === '1'; } catch (e) { }
            var _lmLoBurst = _lmLoTimes.length > 2 && !window._lmLogoutBurstLogged;
            if (_lmLoBurst) window._lmLogoutBurstLogged = true;
            if (_lmLoDebug || _lmLoBurst) console.warn('[LM LOGOUT] logout() called' + (_lmLoBurst ? ' (' + _lmLoTimes.length + ' times in 10 s)' : ''), { manual: !!window._isUserManualLogout, privateSwitch: !!window._isChangingToPrivateServer, reconnecting: !!window._lwReconnecting, authRetrying: !!window._lwAuthRetrying, server: window.legendmod && window.legendmod.ws }, new Error('logout caller').stack);
        } catch (e) { }
        /* lmIntended (AUTH-REALM11, master after a realm refusal): as the Logout button, flags left alone */
        var intendedLogout = !!(window._isUserManualLogout || window._isChangingToPrivateServer || (logoutOpts && logoutOpts.lmIntended === true));

        var _lmHadSession = window._lmHasLoginSession();
        /* Nothing logged in: an unexpected logout() (official client, SDK callback, a
         * repeating disconnect) started an auto-login retry chain that ended in a
         * 'Logged out!' toast, once per call, for guests. */
        if (!intendedLogout && !_lmHadSession) {
            console.log('[LW AUTH] logout() ignored, nothing is logged in');
            return;
        }
        /* A server switch (or lmQuiet: the caller shows its own toast) clears the account data without one. */
        var _lmQuietLogout = (!!logoutOpts && logoutOpts.lmQuiet === true) || (intendedLogout && !_lmHadSession && !window._isUserManualLogout);

        if (!intendedLogout && (window._lwReconnecting || window._lwAuthRetrying)) {
            console.log(
                '[LW AUTH] Duplicate unexpected logout ignored while reconnecting'
            );
            return;
        }

        // Manual logout/private-server switch must always win over reconnect state.
        if (intendedLogout) {
            /* Both read before the flags below and master.logout() clear them. */
            var _lmPlainLogout = !window._isChangingToPrivateServer;
            /* AUTH-03 fix: allow guest reconnect when the socket already closed
             * or the token was sent but not yet confirmed. The old condition
             * required loginConfirmed === true, which blocked guest reconnect
             * if the server rejected the token before confirming the login. */
            var _lmReconnectAsGuest = _lmPlainLogout &&
                typeof legendmod !== 'undefined' && legendmod &&
                legendmod.serverType === 'agario' && !legendmod.isLegendWorld &&
                (legendmod.loginConfirmed === true || legendmod.accessTokenSent === true ||
                 (window.master && window.master.accessToken));
            window._lwLoginRetryGeneration =
                (window._lwLoginRetryGeneration || 0) + 1;

            window._lwReconnecting = false;
            window._lwAuthRetrying = false;

            console.log('[LW AUTH] Intended logout (user manual or private server switch)');
            window._isUserManualLogout = false;
            window._isChangingToPrivateServer = false;
            window._loginRetryCount = 0;
            window._lw_loginNotifShown = false;
            /* #266 FX-SHOP-03: the account data goes through its one reset (_clearAccountDomainRuntime: identity, stored
             * UIDs, the UUID field, the league responses, scores, gifts), once: here for a plain logout, in ws-client.js
             * (_lmConnAccountSwitch) before the logout of a server switch. This wrapper cleared most of it a second time
             * first. A manual logout kept legendmod.user (userId, coins, skins), so checkUserLoggedIn()/checkUserUID()
             * still said logged in. The Expanding Land account id is not part of that reset: cleared here. */
            if (_lmPlainLogout && typeof window._clearAccountDomainRuntime === 'function') {
                try { window._clearAccountDomainRuntime('logout'); } catch (e) {
                    console.warn('[LW AUTH] Account reset on logout failed:', e);
                }
            }
            window.lmIdentitySet({ expandingLandUID: '' }, 'logout');
            try { localStorage.removeItem('expandingLandUID'); } catch (e) { }

            /* Expanding Land ignores a login (opcode 102) while the socket is still linked
             * to an account, so tell it about the logout: opcode 207 unlinks the player and
             * the next login on this socket is accepted. Other servers never get it.
             * (legendmod, not window.LM: window.LM is only a UI stub.) */
            if (typeof legendmod !== 'undefined' && legendmod && legendmod.isLegendWorld &&
                legendmod.isSocketOpen && legendmod.isSocketOpen()) {
                var logoutView = legendmod.createView(1);
                logoutView.setUint8(0, 207); // 0xCF account logout
                legendmod.sendMessage(logoutView);
            }

            window._lwResetAuthState();

            /* Reset UI */
            var hello = document.getElementById('helloContainer');
            if (hello) hello.removeAttribute('data-logged-in');
            var slc = document.getElementById('socialLoginContainer');
            if (slc) slc.style.display = '';

            console.log(
                '[LW AUTH] Logout — all login state cleared'
            );

            if (_origLogout) {
                window._lmQuietLogout = _lmQuietLogout;
                try {
                    _origLogout.apply(this, arguments);
                } finally {
                    window._lmQuietLogout = false;
                }
            }

            /* The 'logout' listeners (identity, shop buttons, VIP cache) only ran when the
             * official client logged out; Legend Mod's own logout never dispatched it. */
            if (!window._lmDispatchingLogout) {
                window._lmDispatchingLogout = true;
                try { document.dispatchEvent(new CustomEvent('logout')); } catch (e) { }
                window._lmDispatchingLogout = false;
            }

            /* The agar.io socket stays logged in to the old account after a logout, so its
             * games kept counting for it and a new login on it was a second login on one
             * socket. The official client disconnects on logout; reconnect as guest here. */
            /* AUTH-03 fix: reconnect as guest even when the socket is already
             * closed. master.reconnect(true, 'logout') handles the closed
             * socket by reconnecting to the same server or finding a new one.
             * The old condition blocked reconnect when isSocketOpen() was false,
             * leaving the player stuck with no connection after logout. */
            if (_lmReconnectAsGuest && window.master && typeof window.master.reconnect === 'function') {
                var _lmGuestReconnect = false;
                try { _lmGuestReconnect = window.master.reconnect(true, 'logout') === true; } catch (e) {
                    console.warn('[LW AUTH] Reconnect after logout failed:', e);
                }
                /* #137 gap 1: a logout that reconnects ends the multibox session as before; the reconnect to the
                 * same server alone keeps the units (world-session.js _lmMbCarryFor). Ended after it: master
                 * reconnects nothing on the website or a private region (false), where the units play on as
                 * before; a findServer reply connects later and finds no unit */
                if (_lmGuestReconnect && typeof legendmod !== 'undefined' && legendmod && legendmod.multiBoxPlayerExists && typeof legendmod.flushSpecsData === 'function') {
                    legendmod._lmMbAnchor = null;
                    try { legendmod.flushSpecsData(); } catch (e) { console.warn('[LW AUTH] Multibox end on logout failed:', e); }
                }
            }
            return;
        }

        // 2. Unexpected logout! Try auto-login retries up to MAX_LOGIN_RETRIES times
        if (window._loginRetryCount < MAX_LOGIN_RETRIES) {
            window._loginRetryCount++;
            /* Own flag: master.onDisconnect sets _lwReconnecting and clears it 3 s
             * later, which used to stop this chain part-way. */
            window._lwAuthRetrying = true;
            console.warn('[LW AUTH] Unexpected logout detected! Attempting auto-login retry ' + window._loginRetryCount + '/' + MAX_LOGIN_RETRIES + '...');

            if (window.toastr) {
                toastr.warning(_lmG1tag('game1.tag.auth', 'game1.auth.retry', [window._loginRetryCount, MAX_LOGIN_RETRIES]));
            }

            var retryGeneration =
                (window._lwLoginRetryGeneration || 0) + 1;

            window._lwLoginRetryGeneration =
                retryGeneration;

            var executeRetryStep = function () {
                if (
                    retryGeneration !==
                        window._lwLoginRetryGeneration ||
                    !window._lwAuthRetrying
                ) {
                    return;
                }

                var reloginAttempted = false;
                var retryStartedAt = Date.now();

                /* The game connection is still open and logged in: a relogin or reconnect
                   would only end the player's game (the generic fallback below even moved
                   them to another arena). Keep the session, as the Google path does. */
                if (window.legendmod && window.legendmod.loginConfirmed === true &&
                    window.legendmod.isSocketOpen && window.legendmod.isSocketOpen()) {
                    console.log('[LW AUTH] Connection still logged in, no relogin needed');
                    window._lwAuthRetrying = false;
                    window._loginRetryCount = 0;
                    return;
                }

                var authProvider =
                    window._lwAuth &&
                    window._lwAuth.provider
                        ? window._lwAuth.provider
                        : window.master &&
                            window.master.context
                            ? window.master.context
                            : '';

                if (
                    (
                        authProvider === 'discord' ||
                        !authProvider
                    ) &&
                    typeof window.gplusRelogin ===
                        'function'
                ) {
                    try {
                        reloginAttempted =
                            window.gplusRelogin() ===
                            true;
                    } catch (e) {
                        console.warn(
                            '[LW AUTH] Discord relogin failed to start:',
                            e
                        );
                    }
                }

                /* Google: resend the (refreshed) token on the current connection. */
                if (
                    !reloginAttempted &&
                    authProvider === 'google' &&
                    window.master &&
                    window.master.accessToken &&
                    typeof window.master.login === 'function'
                ) {
                    try {
                        /* master.refreshSocialToken() is asynchronous and returns nothing, so
                           calling login() right after it resent the old (maybe expired) token.
                           Reload the Google token here and log in once it has settled. */
                        var gUser = null;
                        try {
                            var gAuth = window.gapi && window.gapi.auth2 && window.gapi.auth2.getAuthInstance();
                            gUser = gAuth && gAuth.isSignedIn.get() ? gAuth.currentUser.get() : null;
                        } catch (gErr) { gUser = null; }
                        var doGoogleLogin = function () {
                            if (!window.master || typeof window.master.login !== 'function') return;
                            /* This connection is still logged in: resending the token on an
                               authenticated socket gets the session dropped. Keep the session. */
                            if (window.legendmod && window.legendmod.loginConfirmed === true) {
                                window._lwAuthRetrying = false;
                                window._loginRetryCount = 0;
                                return;
                            }
                            if (window.legendmod) window.legendmod.accessTokenSent = false;
                            window.master.login();
                        };
                        /* the reload answers this retry of this login only (as master.refreshSocialToken): a
                           logout, another account's login or the end of the retry meanwhile took it over,
                           and the old account's token overwrote the new login's and was sent for it */
                        var reloadAuthGen = window.master.authGeneration || 0;
                        var reloadStillOurs = function (): boolean {
                            return retryGeneration === window._lwLoginRetryGeneration && !!window._lwAuthRetrying &&
                                !!window.master && (window.master.authGeneration || 0) === reloadAuthGen;
                        };
                        /* master's forced refresh reloads it (its gapi branch): a token of another signed-in Google
                           account (gapi.auth2 keeps one user: a multibox "Add Google account" sign-in) is not taken
                           as P1's. This reload took it and logged P1 in as that account. No new token: the current
                           one is sent again */
                        if (gUser && typeof gUser.reloadAuthResponse === 'function' && typeof window.master.refreshSocialToken === 'function') {
                            window.master.refreshSocialToken(true, /** @param {boolean} reloaded */ function (reloaded: boolean) {
                                if (!reloadStillOurs()) return;
                                if (!reloaded) console.warn('[LW AUTH] Google token reload failed, resending current token');
                                doGoogleLogin();
                            });
                        } else {
                            if (typeof window.master.refreshSocialToken === 'function') {
                                window.master._tokenTime = 0;
                                window.master.refreshSocialToken();
                            }
                            doGoogleLogin();
                        }
                        reloginAttempted = true;
                    } catch (e) {
                        console.warn('[LW AUTH] Google relogin failed to start:', e);
                    }
                }

                if (
                    !reloginAttempted &&
                    (
                        authProvider === 'facebook' ||
                        !authProvider
                    ) &&
                    typeof window.facebookRelogin ===
                        'function'
                ) {
                    try {
                        reloginAttempted =
                            window.facebookRelogin() ===
                            true;
                    } catch (e) {
                        console.warn(
                            '[LW AUTH] Facebook relogin failed to start:',
                            e
                        );
                    }
                }

                if (
                    !reloginAttempted &&
                    window.master &&
                    typeof window.master.reconnect ===
                        'function'
                ) {
                    try {
                        /* Same server (findServer picked another arena); nothing on private servers. */
                        window.master.reconnect(true, 'relogin');
                        /* master.reconnect() is a no-op on the website itself. */
                        reloginAttempted = !window.legendModFromWebsite;
                    } catch (e) {
                        console.warn(
                            '[LW AUTH] Generic reconnect failed to start:',
                            e
                        );
                    }
                }

                if (!reloginAttempted) {
                    console.warn(
                        '[LW AUTH] No valid relogin method was available.'
                    );
                }

                setTimeout(function () {
                    if (
                        retryGeneration !==
                            window._lwLoginRetryGeneration ||
                        !window._lwAuthRetrying
                    ) {
                        return;
                    }

                    /*
                     * Success means the server sent a NEW login response after this
                     * retry started. loggedIn / user.userId / _lwAuth.state survive the
                     * logout, so they reported success without any re-authentication.
                     */
                    var isLoggedInNow =
                        (window._lmLoginResponseAt || 0) > retryStartedAt;

                    if (isLoggedInNow) {
                        console.log('[LW AUTH] Auto-login retry ' + window._loginRetryCount + ' succeeded!');

                        if (window.toastr) {
                            toastr.success(
                                _lmG1tag('game1.tag.auth', 'game1.auth.ok')
                            );
                        }

                        window._lwAuthRetrying = false;
                        window._loginRetryCount = 0;
                    } else if (window._loginRetryCount < MAX_LOGIN_RETRIES) {
                        window._loginRetryCount++;
                        console.warn('[LW AUTH] Retrying auto-login (' + window._loginRetryCount + '/' + MAX_LOGIN_RETRIES + ')...');
                        setTimeout(executeRetryStep, 2500);
                    } else {
                        console.error('[LW AUTH] All ' + MAX_LOGIN_RETRIES + ' auto-login retries failed. Proceeding with full logout.');
                        window._lwAuthRetrying = false;
                        window._loginRetryCount = 0;
                        window._isUserManualLogout = true;
                        window.logout();
                    }
                }, 2500);
            };

            setTimeout(executeRetryStep, 1000);
            return;
        }

        window._loginRetryCount = 0;
        window._lw_loginNotifShown = false;
        window._lwResetAuthState();
        var hello2 = document.getElementById('helloContainer');
        if (hello2) hello2.removeAttribute('data-logged-in');
        var slc2 = document.getElementById('socialLoginContainer');
        if (slc2) slc2.style.display = '';
        if (_origLogout) _origLogout.apply(this, arguments);
    };

    /* LW: Auto-login removed — users must explicitly click Sign In.
     * Cached Discord data in localStorage is only used for gplusRelogin reconnects. */

    /* LW: Replace the Facebook login button with Discord login on our domains.
     * On agar.io the original Facebook button is left untouched.
     * After Discord OAuth completes, we feed the token into MC.doLoginWithGPlus()
     * which sends it to the game server via opcode 102 — same path as Google. */
    (function () {
        /* Generate a one-time nonce for CSRF protection on OAuth state */
        var _discordOAuthNonce = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(function (b) { return b.toString(16).padStart(2, '0') }).join('');
        var _discordOAuthState = window.location.origin + '|' + _discordOAuthNonce;
        /* Storage can be blocked (iframe) or full: keep the nonce in this closure too. */
        /** @type {string | null} */
        var _discordNonceLive: string | null = _discordOAuthNonce;
        try { sessionStorage.setItem('discord_oauth_nonce', _discordOAuthNonce); } catch (e) { }
        var DISCORD_AUTH_URL = 'https://discord.com/oauth2/authorize?client_id=1483502380661346396&response_type=code&redirect_uri=https%3A%2F%2Fexpanding.land%2Fauth%2Fdiscord%2Fcallback%2F&scope=identify+email&state=' + encodeURIComponent(_discordOAuthState);
        /* A fresh nonce/state for every login click: an accepted nonce is consumed, and
         * reusing the page-load URL left every later login in this tab unchecked. */
        function renewDiscordNonce() {
            _discordOAuthNonce = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(function (b) { return b.toString(16).padStart(2, '0') }).join('');
            _discordOAuthState = window.location.origin + '|' + _discordOAuthNonce;
            _discordNonceLive = _discordOAuthNonce;
            try { sessionStorage.setItem('discord_oauth_nonce', _discordOAuthNonce); } catch (e) { }
            DISCORD_AUTH_URL = DISCORD_AUTH_URL.replace(/&state=[^&]*/, '&state=' + encodeURIComponent(_discordOAuthState));
        }
        /** @type {Window | null} */
        var discordPopupRef: Window | null = null;
        var discordSetupAttempts = 0;

        function stopDiscordPolling() {
            if (_lwAuthAsync.discordPoll) clearInterval(_lwAuthAsync.discordPoll);
            if (_lwAuthAsync.discordFinalCheck) clearTimeout(_lwAuthAsync.discordFinalCheck);
            _lwAuthAsync.discordPoll = null;
            _lwAuthAsync.discordFinalCheck = null;
        }

        /** @param {LmDiscordUser} discordUser */
        function rememberDiscordProfile(discordUser: LmDiscordUser) {
            var safeProfile = {
                id: discordUser.id || '',
                username: discordUser.username || '',
                globalName: discordUser.globalName || '',
                avatar: discordUser.avatar || ''
            };
            try {
                localStorage.removeItem('legendmod_discord');
                localStorage.setItem('legendmod_discord_profile', JSON.stringify(safeProfile));
                if (discordUser && discordUser.token) {
                    sessionStorage.setItem('legendmod_discord_session', JSON.stringify(discordUser));
                }
            } catch (e) { }
        }

        /** @param {LmDiscordUser | null | undefined} discordUser @param {string} channel @returns {boolean} */
        function acceptDiscordUser(discordUser: LmDiscordUser | null | undefined, channel: string): boolean {
            if (!discordUser || !discordUser.id || !discordUser.token) return false;
            /* CSRF nonce validation: the result must carry the nonce of this page's state */
            var expectedNonce = _discordNonceLive;
            try { expectedNonce = sessionStorage.getItem('discord_oauth_nonce') || _discordNonceLive; } catch (e) { }
            /* Every result page sends the nonce of the state as data.nonce: the expanding.land
             * callback (expandingland 4612806) and Lc/auth/discord/relay.html. A result without it,
             * from any channel or window, is rejected: any page of these origins can post to a
             * BroadcastChannel, localStorage or this frame (login CSRF). */
            if (typeof discordUser.nonce !== 'string') {
                console.warn('[LW Discord] Login result without nonce via ' + channel + ' — rejecting');
                return false;
            }
            if (!expectedNonce || discordUser.nonce !== expectedNonce) {
                console.warn('[LW Discord] CSRF nonce mismatch via ' + channel + ' — rejecting');
                return false;
            }
            /* Consume nonce to prevent replay */
            _discordNonceLive = null;
            try { sessionStorage.removeItem('discord_oauth_nonce'); } catch (e) { }
            var attemptId = window._lwAuth && window._lwAuth.discordAttemptId;
            if (!window._lwTryConsume(attemptId, 'discord')) {
                console.log('[LW Discord] ' + channel + ' ignored (stale/consumed)');
                return false;
            }
            stopDiscordPolling();
            window._discordLoginDone = true;
            rememberDiscordProfile(discordUser);
            window.legendmod_discordUser = discordUser;
            window._lw_applyDiscordLogin(discordUser);
            try { if (discordPopupRef && !discordPopupRef.closed) discordPopupRef.close(); } catch (e) { }
            return true;
        }

        function readStoredDiscordUser() {
            var data = null;
            try {
                data = localStorage.getItem('legendmod_discord');
                if (data) localStorage.removeItem('legendmod_discord');
            } catch (e) { }
            if (!data) return null;
            try { return JSON.parse(data); } catch (e) { return null; }
        }

        function replaceWithDiscord() {
            /* LW: BroadcastChannel listener — PRIMARY method for receiving Discord data.
             * The relay page (same origin) sends via BroadcastChannel, which is
             * 100% reliable for same-origin communication. */
            try {
                if (window._lwDiscordBroadcastChannel) {
                    // Listener is already installed for this page lifecycle.
                } else {
                    var bc = new BroadcastChannel('legendmod_discord');
                    bc.onmessage = function (event: MessageEvent<LmDiscordLoginMessage | null | undefined>) {
                        if (!event.data || event.data.type !== 'legendmod_discord_login') return;
                        var discordUser = event.data.data;
                        var nonce = discordUser && typeof discordUser.nonce === 'string' ? discordUser.nonce : '';
                        if (acceptDiscordUser(discordUser, 'BroadcastChannel') && nonce) {
                            try { bc.postMessage({ type: 'legendmod_discord_ack', nonce: nonce, accepted: true }); } catch (_) { }
                        }
                    };
                    window._lwDiscordBroadcastChannel = bc;
                    console.log('[LW Discord] BroadcastChannel listener registered');
                }
            } catch (e) {
                console.log('[LW Discord] BroadcastChannel not supported:', /** @type {Error} */ ((e) as Error).message);
            }

            /* Find the Facebook button by its onclick handler or data-itr attribute */
            var fbBtn = document.querySelector('[data-itr="page_menu_login_facebook"]');
            if (!fbBtn) fbBtn = document.querySelector('button[onclick*="facebookLogin"]');
            if (!fbBtn) {
                fbBtn = document.querySelector('.btn-fb .btn-text') || document.querySelector('.btn-fb');
            }
            if (!fbBtn) {
                if (++discordSetupAttempts < 40) setTimeout(replaceWithDiscord, 500);
                return;
            }

            /* Walk up to the actual button element */
            /** @type {Element | null} */
            var btnEl: Element | null = fbBtn;
            while (btnEl && btnEl.tagName !== 'BUTTON') btnEl = btnEl.parentElement;
            if (!btnEl) btnEl = fbBtn.closest('button') || fbBtn;

            /* Create new Discord button */
            var discordBtn = document.createElement('button');
            discordBtn.className = btnEl.className.replace('btn-fb', 'btn-discord');
            discordBtn.style.cssText = 'background-color: #5865F2; border-color: #4752C4; color: #fff;';
            discordBtn.innerHTML = '<span class="discord-icon" style="display:inline-block;width:24px;height:24px;position:absolute;left:18px;top:50%;margin-top:-12px;margin-left:-8px;background-size:contain;background-repeat:no-repeat;background-image:url(data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0iI2ZmZiI+PHBhdGggZD0iTTIwLjMxNyA0LjM2OTVhMTkuNzkgMTkuNzkgMCAwMC00Ljg4NS0xLjUxNTUuMDc1Ljc1IDAgMDAtLjA3My4wMzY1Yy0uMjEuMzc0LS40NDQuNzY1LS42MDggMS4yMjQ1LTEuNzY1LS4yNjQ1LTMuNTAyLS4yNjQ1LTUuMjI3IDBhMTIuMzYgMTIuMzYgMCAwMC0uNjE3LTEuMjI0NS4wNzguMDc4IDAgMDAtLjA3NC0uMDM2NSAxOS43MzUgMTkuNzM1IDAgMDAtNC44ODUgMS41MTU1LjA3LjA3IDAgMDAtLjAzMjcuMDI4QzEuMjcxOCA5Ljg0MzUuMjkyNyAxNS4xNjA1Ljc2NTcgMjAuNDA4NWEuMDgyLjA4MiAwIDAwLjAzMS4wNTYgMTkuOSAxOS45IDAgMDA1Ljk5MyAzLjAzLjA3OC4wNzggMCAwMC4wODQtLjAyOCAxNC4wOSAxNC4wOSAwIDAwMS4yMjYtMS45OTQuMDc2LjA3NiAwIDAwLS4wNDItLjEwNjUgMTMuMSAxMy4xIDAgMDEtMS44NzItLjg5MjUuMDc3LjA3NyAwIDAxLS4wMDc1LS4xMjhjLjEyNi0uMDk0LjI1Mi0uMTkxNS4zNzItLjI5YS4wNzQuMDc0IDAgMDEuMDc3NS0uMDFjMy45MjcgMS43OTIgOC4xOCAxLjc5MiAxMi4wNjEgMGEuMDc0LjA3NCAwIDAxLjA3ODUuMDA5Yy4xMi4wOTkuMjQ2LjE5Ny4zNzMuMjkxYS4wNzcuMDc3IDAgMDEtLjAwNjUuMTI4IDEyLjMgMTIuMyAwIDAxLTEuODczLjg5MjUuMDc2LjA3NiAwIDAwLS4wNDEuMTA3NSAxNS45IDE1LjkgMCAwMDEuMjI2IDEuOTkzLjA3Ni4wNzYgMCAwMC4wODQuMDI4IDEuODQ0IDEuODQ0IDAgMDA1Ljk5NC0zLjAzLjA3Ny4wNzcgMCAwMC4wMzItLjA1NWMuNTYtNS44MDUtLjkzOC0xMC44NS00LjE3Mi0xNi4wMTVhLjA2MS4wNjEgMCAwMC0uMDMxLS4wMjkyek04LjAyIDE2LjczMTVjLTEuMTgzIDAtMi4xNTctMS4wODUtMi4xNTctMi40MTlzLjk1NS0yLjQxOTUgMi4xNTctMi40MTk1IDIuMTc2IDEuMDg2IDIuMTU3IDIuNDE5NWMwIDEuMzM0LS45NTUgMi40MTktMi4xNTcgMi40MTl6bTcuOTc1IDBjLTEuMTgzIDAtMi4xNTctMS4wODUtMi4xNTctMi40MTlzLjk1NS0yLjQxOTUgMi4xNTctMi40MTk1IDIuMTc2IDEuMDg2IDIuMTU3IDIuNDE5NWMwIDEuMzM0LS45NTUgMi40MTktMi4xNTcgMi40MTl6Ii8+PC9zdmc+)"></span>' +
                '<span class="btn-text" data-i18n="game1.discord.signIn">' + _lmG1e(lmT('game1.discord.signIn')) + '</span>';

            /* Listen for postMessage from the callback popup (primary channel).
             * Chrome's storage partitioning blocks localStorage sharing between
             * popup and parent when the popup navigates through a cross-origin
             * redirect (discord.com). postMessage bypasses this entirely. */
            if (!window._lwDiscordMessageListenerInstalled) window.addEventListener('message', function (event: MessageEvent<LmDiscordLoginMessage | null | undefined>) {
                /* Accept messages from our domains (relay page or callback) */
                var trusted = ['https://expanding.land', 'https://jimboy3100.github.io', 'https://legendmod.ml', 'https://www.legendmod.ml'];
                if (trusted.indexOf(event.origin) === -1) return;
                if (!event.data || event.data.type !== 'legendmod_discord_login') return;

                var discordUser = event.data.data;
                if (!discordUser) return;
                console.log('[LW Discord DBG] Received postMessage from popup!', JSON.stringify({ id: discordUser.id, hasToken: !!discordUser.token }));
                var ackNonce = typeof discordUser.nonce === 'string' ? discordUser.nonce : '';
                if (acceptDiscordUser(discordUser, 'postMessage') && ackNonce && event.source && typeof (event.source as Window).postMessage === 'function') {
                    try { (event.source as Window).postMessage({ type: 'legendmod_discord_ack', nonce: ackNonce, accepted: true }, event.origin); } catch (_) { }
                }
            });
            window._lwDiscordMessageListenerInstalled = true;

            discordBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                console.log('[LW Discord DBG] Button clicked');
                console.log('[LW Discord DBG] Auth URL:', DISCORD_AUTH_URL);

                /* Start fresh login attempt */
                var attemptId = window._lwBeginLogin('discord');
                /* Give the user time in the Discord popup; re-armed to 20 s once we wait for the server. */
                window._lwArmLoginTimeout(attemptId, 300000);
                window._lwAuth.discordAttemptId = attemptId;

                /* Open Discord auth in a popup */
                var w = 500, h = 700;
                var left = (screen.width - w) / 2;
                var top = (screen.height - h) / 2;
                renewDiscordNonce();
                var popup = window.open(DISCORD_AUTH_URL, 'discordAuth',
                    'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top + ',scrollbars=yes');
                discordPopupRef = popup;
                console.log('[LW Discord DBG] Popup opened:', popup ? 'OK' : 'BLOCKED');

                if (!popup) {
                    window._lwFailAuthAttempt(attemptId, 'discord', '[LW Discord] Popup was blocked');
                    return;
                }

                var pollCount = 0;
                stopDiscordPolling();
                /* Bounded fallback for callback pages that can only write localStorage. */
                var pollTimer = setInterval(function () {
                    if (_lwAuthAsync.discordPoll !== pollTimer) return;
                    var auth = window._lwAuth;
                    if (!auth || auth.attemptId !== attemptId || auth.provider !== 'discord' || auth.state !== 'waiting_oauth') {
                        stopDiscordPolling();
                        return;
                    }
                    pollCount++;
                    var storedUser = readStoredDiscordUser();
                    if (storedUser && acceptDiscordUser(storedUser, 'localStorage')) return;

                    /* popup: not null (a blocked popup returned above) */
                    if (/** @type {Window} */ ((popup) as Window).closed || pollCount >= 300) {
                        stopDiscordPolling();
                        var finalTimer = setTimeout(function () {
                            if (_lwAuthAsync.discordFinalCheck !== finalTimer) return;
                            _lwAuthAsync.discordFinalCheck = null;
                            if (!window._lwIsCurrentAuthAttempt(attemptId, 'discord')) return;
                            var finalUser = readStoredDiscordUser();
                            if (!finalUser || !acceptDiscordUser(finalUser, 'popup-close')) {
                                window._lwFailAuthAttempt(attemptId, 'discord', '[LW Discord] Login did not complete');
                            }
                        }, 500);
                        _lwAuthAsync.discordFinalCheck = finalTimer;
                    }
                }, 1000);
                _lwAuthAsync.discordPoll = pollTimer;
            });

            /* Replace the Facebook button with Discord */
            /* the button is in the page (found by querySelector) */
            // Keep the original Facebook button and its handler for Agar.io.
            // Only the provider supported by the selected realm is visible.
            if (btnEl.parentNode) btnEl.parentNode.insertBefore(discordBtn, btnEl.nextSibling);
            var active = typeof window.lmMbPaccRealm === 'function' ? window.lmMbPaccRealm() : 'none';
            (btnEl as HTMLElement).style.display = active === 'agario' ? '' : 'none';
            (btnEl as HTMLButtonElement).disabled = active !== 'agario';
            discordBtn.style.display = active === 'expandingland' ? '' : 'none';
            discordBtn.disabled = active !== 'expandingland';
            // Provider installation can finish after the connection opened.
            if (typeof window.lmMbPaccSyncUi === 'function') window.lmMbPaccSyncUi();

        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () { setTimeout(replaceWithDiscord, 1500); });
        } else {
            setTimeout(replaceWithDiscord, 1500);
        }
    })();
}
(function () {
    /*
     * Clear account-domain runtime data without replacing the shared user
     * object. On every host (outside the block of Legend Mod's own sites above): agar.io's logout
     * (master-oauth.js) runs it too (owner 2026-12-16: logged out, the Profiles tab kept the old account's
     * level, rewards and potions). This runs on a plain logout, when crossing between official Agar.io and
     * Expanding Land and when leaving them for a server without accounts (both log out).
     * Same-domain reconnects keep their current account state.
     */
    /** @param {unknown} [previousDomain] */
    window._clearAccountDomainRuntime = function (previousDomain?: unknown) {
        if (window.legendmod) {
            window.legendmod._lmAccountResponseEpoch = (window.legendmod._lmAccountResponseEpoch || 0) + 1;
        }
        /* the account identity first (#266 FX-SHOP-03): this reset is its one clearer on a logout, a domain switch
         * and a join of a server without accounts, so a failing later step cannot leave the old UIDs in place (the
         * logout wrapper cleared them a second time before calling this for that) */
        window.lmIdentitySet({ agarioUID: '', agarioEncodedUID: '', agarioProfileName: '', loggedIn: false }, 'account reset');
        try { localStorage.removeItem("agarioUID"); } catch (e) { }
        try { localStorage.removeItem("agarioEncodedUID"); } catch (e) { }
        /* the level, XP and Legend XP must come from the next account's server, not this one: zeroed before the profile
         * sync below (getOfficialAgarXpState falls back to agarioLEVEL once the user's level is cleared, so the guest's
         * XP bar showed the old account's level again); and the old account's login-response data goes */
        window.lmIdentitySet({ LMscore: 0, agarioLEVEL: 0, agarioXP: 0, agarioNextXP: 0 }, 'account reset');
        try { localStorage.removeItem('LMscore'); } catch (e) { }
        if (typeof window.updateLegendXpPanel === 'function') window.updateLegendXpPanel();
        delete window._lmHasVIPSubscription;
        window._lmLoginHasLeaguesInfo = undefined;
        var uuidField =
            /** @type {HTMLInputElement | null} */ ((document.getElementById('UserProfileUUID1')) as HTMLInputElement | null);
        if (uuidField) uuidField.value = '';
        window._lastAllTimeScore = 0;
        window._lastAllTimeScoreExact = undefined;
        window.serverEquippedSkinId = undefined;
        window._lmSkinEquipId = null;
        window._lmSkinEquipTime = 0;
        window._lmLastSkinMismatchLogAt = 0;
        window.UserVanillaSkin = null;
        ['equippedSkinId', 'equippedSkinImage'].forEach(function (cacheKey) {
            try { localStorage.removeItem(cacheKey); } catch (e) { }
        });
        if (Array.isArray(window._lmPendingLeagueRequests)) window._lmPendingLeagueRequests.length = 0;
        window.lastLeaguesPassUpdate = null;
        window._lmUserGifts = null;
        var prevGiftPend = window._lmGiftClaimPending;
        if (prevGiftPend) {
            var lmAuth = window.legendmod;
            var authSock = lmAuth ? lmAuth.socket : null;
            var authSeq = lmAuth ? (lmAuth._connectSeq || 0) : 0;
            var pendSameSock = prevGiftPend.sock !== undefined
                ? (!!authSock && prevGiftPend.sock === authSock && (prevGiftPend.seq || 0) === authSeq)
                : !!authSock;
            if (pendSameSock) {
                /* Retain a PII-free same-socket tombstone until opcode 101 drains the FIFO head or the socket changes. */
                var tomb: NonNullable<Window['_lmGiftClaimPending']> = {
                    from: undefined,
                    at: prevGiftPend.at,
                    sock: prevGiftPend.sock !== undefined ? prevGiftPend.sock : authSock,
                    seq: prevGiftPend.sock !== undefined ? (prevGiftPend.seq || 0) : authSeq,
                    ownerCurrent: function () { return false; }
                };
                if (typeof prevGiftPend.epoch === 'number') tomb.epoch = prevGiftPend.epoch;
                window._lmGiftClaimPending = tomb;
            } else {
                window._lmGiftClaimPending = null;
            }
        } else {
            window._lmGiftClaimPending = null;
        }
        /** @param {Record<string, unknown> | null | undefined} object any object of the account record */
        function clearObject(object: Record<string, unknown> | null | undefined) {
            if (!object || typeof object !== 'object') {
                return;
            }

            Object.keys(object).forEach(function (key) {
                delete object[key];
            });
        }

        /** @param {Record<string, unknown>} owner @param {string} key @param {boolean} arrayFallback */
        function clearCollection(owner: Record<string, unknown>, key: string, arrayFallback: boolean) {
            if (!owner || typeof owner !== 'object') {
                return;
            }

            var value = owner[key];

            if (Array.isArray(value)) {
                value.length = 0;
                return;
            }

            if (value && typeof value === 'object') {
                clearObject(value as Record<string, unknown>);
                return;
            }

            owner[key] = arrayFallback ? [] : {};
        }

        /** @param {Record<string, unknown> | null | undefined} user the account record (the page's user object) */
        function resetUser(user: Record<string, unknown> | null | undefined) {
            if (!user || typeof user !== 'object') {
                return;
            }

            [
                'coins',
                'dna',
                'trophy',
                'trophies',
                'xp',
                'level',
                'mass',
                'massConsumed',
                'gamesPlayed',
                'highestMass',
                'highestPosition'
            ].forEach(function (key) {
                if (key in user) {
                    user[key] = 0;
                }
            });

            [
                'userId',
                'socialId',
                'sessionId',
                'userSessionId',
                'displayName',
                'name',
                'skinId',
                'selectedSkin',
                'equippedSkin',
                'avatarUrl',
                'countryCode',
                /* #227 L2-06: the aliases user-info.js fills next to avatarUrl / countryCode, which the
                 * Leagues window reads first: cleared with them, not left from the old account */
                'picture',
                'country',
                'leagueName'
            ].forEach(function (key) {
                if (key in user) {
                    user[key] = '';
                }
            });

            [
                'authenticated',
                'loggedIn'
            ].forEach(function (key) {
                if (key in user) {
                    user[key] = false;
                }
            });

            [
                ['wallet', false],
                ['userWallet', false],
                ['userWalletItems', true],
                ['inventory', false],
                ['skins', false],
                ['ownedSkins', true],
                ['unapprovedSkins', true],
                ['skinPieces', false],
                ['potions', false],
                ['potionsStatus', false],
                ['skipBrew', false],
                ['boosts', false],
                ['rushBoosts', false],
                ['quests', true],
                ['activeQuests', true],
                ['rewards', true],
                ['timedEvents', true],
                ['actionCounters', true],
                ['statistics', false],
                ['stats', false],
                ['friends', true],
                ['friendList', true]
            ].forEach(function (entry) {
                /* entry: [key, arrayFallback] */
                var key = /** @type {string} */ ((entry[0]) as string);

                if (key in user) {
                    clearCollection(user, key, /** @type {boolean} */ ((entry[1]) as boolean));
                }
            });
        }

        var applicationUser =
            window.application &&
            window.application.user;

        var legendUser =
            window.legendmod &&
            window.legendmod.user;

        resetUser(applicationUser);

        if (legendUser && legendUser !== applicationUser) {
            resetUser(legendUser);
        }

        if (
            window.application &&
            'userInfo' in window.application
        ) {
            window.application.userInfo = null;
        }

        if (
            window.legendmod &&
            'userInfo' in window.legendmod
        ) {
            window.legendmod.userInfo = null;
        }

        window.lmIdentitySet({ lastLeaguesResponse: null }, 'account reset');

        window.currentLeaguesResponse =
            null;

        window.lastWeekLeaguesResponse =
            null;

        /*
         * Never retain a resolved leaderboard identity after an account or
         * domain reset.
         */
        window._leagueCurrentUserIdentity =
            null;
        window._lmLeaguesResetAt = 0; /* the old account's "Resets in" (_lmNoteLeaguesReset, private-rooms.js) */

        window._leaguesRequestType =
            0;

        if (Array.isArray(window.agarioFriends)) {
            window.agarioFriends.length = 0;
        } else {
            window.agarioFriends = [];
        }

        if (window.ogario) {
            window.ogario.friendsCache = null;

            if (Array.isArray(window.ogario.friendList)) {
                window.ogario.friendList.length = 0;
            }

            if (Array.isArray(window.ogario.fbOnline)) {
                window.ogario.fbOnline.length = 0;
            }
        }

        ([
            '_dealSoftTimeout',
            '_dealBundleTimeout',
            '_boostTimeout',
            '_rewardLinkTimeout',
            '_adRewardTimeout',
            '_leagueTimeout',
            '_leaguesTimeout',
            '_leagueRequestTimeout',
            '_friendTimeout',
            '_friendsTimeout',
            '_friendListTimeout',
            '_friendRequestTimeout',
            '_friendsFallbackTimeout',
            '_shopLoginCheckInterval'
        ] as const).forEach(function (timerName) {
            var timer = window[timerName];

            if (timer) {
                clearTimeout(timer);
                clearInterval(timer);
                window[timerName] = null;
            }
        });

        /* the pending custom skin deletes were the old account's (skin-equip.js, #146 LM-SHOP-OP-02) */
        var skinDelTimers = window._lmSkinDeleteTimers;
        if (skinDelTimers) { for (var delId in skinDelTimers) clearTimeout(skinDelTimers[delId]); }
        window._lmSkinDeleteTimers = null;

        window._pendingShopTab = null;
        /* agar.io's promotion offer was the old account's (promo-capture.js, shop-promo.js) */
        window._lmOfficialPromotion = null;
        /* agar.io's offers component (#mainui-offers, bundle_end.js) keeps the last promo_badge_create
         * until another one comes: its badge, and the promoCallback the Daily Deal (daily-deals.js)
         * opens when _lmOfficialPromotion is empty, were the old account's offer. promoId 0 lets the
         * next account's offer of the same id in again. */
        var offersHost = document.getElementById('mainui-offers');
        var offersVm = offersHost && offersHost.__vue__;
        if (offersVm && 'promoCallback' in offersVm) {
            offersVm.promoId = 0;
            offersVm.promoConfig = null;
            offersVm.promoDelegate = null;
            offersVm.promoSystem = null;
            offersVm.promoCallback = null;
        }

        /* the shop's encoded upload image (shop-auth-state.js) belonged to the old account: drop it and
         * any encoding still running, or the next account's Upload & Buy sent it */
        window._lmSkinEncodeJobId = (window._lmSkinEncodeJobId || 0) + 1;
        if (window.LM && window.LM.shop && typeof window.LM.shop.setProcessedSkinBuffer === 'function') {
            window.LM.shop.setProcessedSkinBuffer(null);
        }

        /* #227 R05: the four league windows close through their own close owner first (leagues-modal.js): their
         * focus traps are released, their timers and disposers run and the focus goes back, before the generic
         * removal below (which removed them with their keydown listener still held) */
        try {
            var leaguesApi = window.LM && window.LM.leagues;
            if (leaguesApi && typeof leaguesApi.closeLeaguesModal === 'function') leaguesApi.closeLeaguesModal();
        } catch (leaguesCloseError) { }

        [
            'lm-friends-modal',
            'lm-potion-selector-modal',
            'lm-leagues-modal',
            'league-modal',
            'leaguesModal',
            'specialShopModal',
            /* these showed the old account's balances, results and stats after a logout */
            'lm-main-shop-modal',
            'lm-premium-potions-modal',
            'lm-xp-boost-modal',
            'lm-mass-boost-modal',
            'lm-rush-boost-modal',
            'lm-potions-help-modal',
            'lm-lastweek-modal',
            'lm-prizes-modal',
            'lm-stats-modal',
            /* the shop's Buy confirmations: one left open bought with the next account */
            'skin-confirm-modal',
            'deal-buy-confirm-modal',
            'iap-beta-risk-modal'
        ].forEach(function (id) {
            var element = document.getElementById(id);
            if (!element) return;
            /* #232 ARCH-05: through the windows' one close route (modal-chrome.js): a close callback runs once,
             * the window is taken off the page in any case (dispose); the plain removal only without that owner.
             * ARCH-R01: by id, so a window that a close callback opens again under the id goes too (none is left
             * showing the old account) */
            var ui = window.LM && window.LM.ui;
            if (ui && typeof ui.disposeModalOverlays === 'function') {
                ui.disposeModalOverlays(id, 'reset');
            } else if (ui && typeof ui.closeModalOverlay === 'function') {
                ui.closeModalOverlay(element, 'reset', true);
            } else if (element.parentNode) {
                element.parentNode.removeChild(element);
            }
        });

        [
            'coins',
            'dna',
            'dealsCoinsCount',
            'dealsDnaCount',
            'coinsCountModal',
            'dnaCountModal'
        ].forEach(function (id) {
            var element = document.getElementById(id);

            if (element) {
                element.textContent = '0';
            }
        });

        if (typeof window._lmRefreshIdentityUI === 'function') {
            window._lmRefreshIdentityUI();
        }

        /*
         * The existing logout implementation may still need the current
         * provider context while it runs. Clear provider identity after the
         * synchronous logout chain finishes, but before the delayed 500 ms
         * cross-domain continuation opens the destination connection.
         */
        var resetMaster = window.master;
        var resetAuthGeneration = resetMaster && resetMaster.authGeneration;
        var resetContext = resetMaster && resetMaster.context;
        var resetAccessToken = resetMaster && resetMaster.accessToken;
        var resetToken = resetMaster && resetMaster.token;
        var resetFacebookUser = window.facebookUser;
        var resetAttemptId = window._lwAuth && window._lwAuth.attemptId;
        setTimeout(function () {
            if (window.loggedIn || window.master !== resetMaster ||
                (window._lwAuth && window._lwAuth.attemptId !== resetAttemptId)) return;
            if (resetMaster) {
                var generation = resetMaster.authGeneration;
                /* master.logout() advances authGeneration once and clears context
                 * and accessToken. A subsequent login must own its own identity. */
                if (generation !== resetAuthGeneration &&
                    !(typeof resetAuthGeneration === 'number' && generation === resetAuthGeneration + 1 &&
                      !resetMaster.context && !resetMaster.accessToken)) return;
                if ('context' in resetMaster && (resetMaster.context === resetContext || !resetMaster.context)) {
                    resetMaster.context = null;
                }
                if ('accessToken' in resetMaster && resetMaster.accessToken === resetAccessToken) {
                    resetMaster.accessToken = null;
                }
                if ('token' in resetMaster && resetMaster.token === resetToken) {
                    resetMaster.token = null;
                }
            }
            if ('facebookUser' in window && (window.facebookUser === resetFacebookUser || window.facebookUser == null)) {
                window.facebookUser = null;
                if ('fbLoggedIn' in window) window.fbLoggedIn = false;
            }
        }, 0);

        /* The previous account's timed events, quests, boosts and friends stayed on screen (and
         * its daily-quest timer could still fire) after a logout or account switch. The next
         * login rebuilds all of these from the server. */
        try {
            window._lmTimedEventState = Object.create(null);
            window.hourlyBonusFinalTimer = 0;
            if (window.coinsTimer) { clearTimeout(window.coinsTimer); window.coinsTimer = null; }
            if (window.dailyQuestTimer) { clearTimeout(window.dailyQuestTimer); window.dailyQuestTimer = null; }
            window._lmActiveQuests = []; /* an array, as in displayActiveQuests */
            window._lmDailyChallenges = null; /* Expanding Land daily challenges (102 type 220) */
            window._lmServerMatchHistory = null; /* server match history of that account (102 type 1081) */
            if (window._lmMatchHistoryRefreshOpen) window._lmMatchHistoryRefreshOpen();
            window._lmActiveBoosts = Object.create(null);
            if (window._lmBoostTicker) { clearInterval(window._lmBoostTicker); window._lmBoostTicker = null; }
            if (window._lmQuestTicker) { clearInterval(window._lmQuestTicker); window._lmQuestTicker = null; }
            window.lmIdentitySet({ _friendListData: null }, 'account reset');
            $('#quest-active, #xp-active, #mass-active').empty();
            document.dispatchEvent(new CustomEvent('lm-timed-events-updated'));
        } catch (lmClearErr) {
        }

        try {
            document.dispatchEvent(
                new CustomEvent(
                    'accountDomainRuntimeReset',
                    {
                        detail: {
                            previousDomain: previousDomain || null
                        }
                    }
                )
            );
        } catch (error) {
        }
    };
})();
window._lmCore_agar_auth = true;
