// @ts-check
/* agar-identity.js — Official Agar.io identity capture and Facebook/protocol bridge.
 * Extracted from LMexpress/engine/ogario.v4.js (L5570-L6443).
 */
/* lmIdentitySet: the one writer of the account identity (centralized-state STATE-9a): loggedIn,
 * agarioUID, agarioEncodedUID, agarioID, agarioProfileName and expandingLandUID, one lmStateCell each
 * (lib-guard.js, named 'identity.<name>'). It applies the names partial holds in the order agarioUID,
 * agarioEncodedUID, agarioID, agarioProfileName, expandingLandUID, loggedIn and returns those that
 * changed. It adds no rule of its own: a caller that clears the encoded UID for a new UID says so.
 * The window names stay, as configurable accessors: the getter reads the cell, the setter comes here
 * with why 'window' (Delta, user scripts and the files not moved here yet still assign them), null
 * and undefined meaning '' (false for loggedIn); a value of another type is refused by the cell
 * (counted in stateCellRefused, warned once). Installed when this file loads, adopting what window
 * already holds; without lmStateCell (a test that runs this file alone) it writes the window names as
 * before. A classic script's top-level function: window.lmIdentitySet.
 * STATE-9b: it also owns the account's LMscore, agarioLEVEL, agarioXP, agarioNextXP (applied in this
 * order after loggedIn, so a level/XP/next XP triple is one call; a number that is not finite and
 * >= 0 is refused; the three stay undefined until the account's first level, as before), and the
 * this-week leagues response lastLeaguesResponse and the friend list _friendListData (an object or
 * null). For these, null and undefined written on window mean 0 (LMscore) or null (the objects). */
function lmIdentitySet(partial: Partial<LmIdentity>, why: string): Array<keyof LmIdentity> {
    var keys: Array<keyof LmIdentity> = ['agarioUID', 'agarioEncodedUID', 'agarioID', 'agarioProfileName', 'expandingLandUID', 'loggedIn',
        'LMscore', 'agarioLEVEL', 'agarioXP', 'agarioNextXP', 'lastLeaguesResponse', '_friendListData'];
    var changed: Array<keyof LmIdentity> = [];
    for (var i = 0; partial && i < keys.length; i++) {
        if (lmIdentitySet.one(keys[i], partial, why)) changed.push(keys[i]);
    }
    return changed;
}
lmIdentitySet.one = function <K extends keyof LmIdentity>(k: K, partial: Partial<LmIdentity>, why: string): boolean {
    var next: LmIdentity[K] | undefined = partial[k];
    if (next === undefined) return false;
    var cells = lmIdentitySet.store;
    if (cells) return cells[k].set(next, why);
    var w: Partial<LmIdentity> = window;
    if (w[k] === next) return false;
    w[k] = next;
    return true;
};
/* the window name k as an accessor over its cell; empty: what null and undefined mean */
lmIdentitySet.accessor = function <K extends keyof LmIdentity>(k: K, cell: LmStateCell<LmIdentity[K]>, empty: LmIdentity[K]): void {
    Object.defineProperty(window, k, {
        get: function () { return cell.get(); },
        set: function (v: LmIdentity[K] | null | undefined) {
            var p: Partial<LmIdentity> = {};
            p[k] = v == null ? empty : v;
            lmIdentitySet(p, 'window');
        },
        enumerable: true,
        configurable: true
    });
};
lmIdentitySet.store = (function (): LmIdentityCells | null {
    if (typeof lmStateCell !== 'function') return null;
    var w = window;
    function isText(v: string) { return typeof v === 'string'; }
    function text(v: unknown): string { return typeof v === 'string' ? v : ''; }
    function isCount(v: number | undefined) { return typeof v === 'number' && isFinite(v) && v >= 0; }
    function count(v: unknown): number | undefined { return typeof v === 'number' && isFinite(v) && v >= 0 ? v : undefined; }
    function isObj(v: object | null) { return typeof v === 'object'; }
    var cells: LmIdentityCells = {
        loggedIn: lmStateCell('identity.loggedIn', w.loggedIn === true, { validate: function (v: boolean) { return typeof v === 'boolean'; } }),
        agarioUID: lmStateCell('identity.agarioUID', text(w.agarioUID), { validate: isText }),
        agarioEncodedUID: lmStateCell('identity.agarioEncodedUID', text(w.agarioEncodedUID), { validate: isText }),
        agarioID: lmStateCell('identity.agarioID', text(w.agarioID), { validate: isText }),
        agarioProfileName: lmStateCell('identity.agarioProfileName', text(w.agarioProfileName), { validate: isText }),
        expandingLandUID: lmStateCell('identity.expandingLandUID', text(w.expandingLandUID), { validate: isText }),
        LMscore: lmStateCell('identity.LMscore', count(w.LMscore) || 0, { validate: isCount }),
        agarioLEVEL: lmStateCell('identity.agarioLEVEL', count(w.agarioLEVEL), { validate: isCount }),
        agarioXP: lmStateCell('identity.agarioXP', count(w.agarioXP), { validate: isCount }),
        agarioNextXP: lmStateCell('identity.agarioNextXP', count(w.agarioNextXP), { validate: isCount }),
        lastLeaguesResponse: lmStateCell('identity.lastLeaguesResponse', w.lastLeaguesResponse || null, { validate: isObj }),
        _friendListData: lmStateCell('identity._friendListData', w._friendListData || null, { validate: isObj })
    };
    lmIdentitySet.accessor('loggedIn', cells.loggedIn, false);
    lmIdentitySet.accessor('agarioUID', cells.agarioUID, '');
    lmIdentitySet.accessor('agarioEncodedUID', cells.agarioEncodedUID, '');
    lmIdentitySet.accessor('agarioID', cells.agarioID, '');
    lmIdentitySet.accessor('agarioProfileName', cells.agarioProfileName, '');
    lmIdentitySet.accessor('expandingLandUID', cells.expandingLandUID, '');
    lmIdentitySet.accessor('LMscore', cells.LMscore, 0);
    lmIdentitySet.accessor('agarioLEVEL', cells.agarioLEVEL, undefined);
    lmIdentitySet.accessor('agarioXP', cells.agarioXP, undefined);
    lmIdentitySet.accessor('agarioNextXP', cells.agarioNextXP, undefined);
    lmIdentitySet.accessor('lastLeaguesResponse', cells.lastLeaguesResponse, null);
    lmIdentitySet.accessor('_friendListData', cells._friendListData, null);
    return cells;
})();
(function installOfficialAgarIdentityCapture() {
    if (window._lmOfficialIdentityCaptureInstallerStarted) {
        return;
    }
    window._lmOfficialIdentityCaptureInstallerStarted = true;
    function cleanIdentityValue(value: unknown): string {
        if (value === undefined || value === null) {
            return "";
        }
        return String(value).trim();
    }
    /* Normalize the server account ID and official bridge ID identically. */
    window._lmNormalizeOfficialUID = function (value: unknown): string {
        if (typeof value !== 'string') return '';
        var parts = value.split('$');
        if (parts.length > 2 || (parts.length === 2 && !/^(google|facebook)$/i.test(parts[0]))) return '';
        var uid = parts[parts.length - 1];
        if (!/^[A-Za-z0-9_-]{8,128}$/.test(uid) || /^(undefined|null|guest|0+)$/i.test(uid)) return '';
        return uid;
    };
    function saveIdentityValue(key: string, value: string) {
        /*
         * Never save user account identifiers (agarioUID, agarioEncodedUID) to localStorage.
         * Account identifiers must strictly come from authoritative live login and server protobuf responses.
         */
        if (key === 'agarioUID' || key === 'agarioEncodedUID') {
            try {
                window.localStorage.removeItem(key);
            } catch (e) { }
            return;
        }
        if (!value) {
            return;
        }
        try {
            window.localStorage.setItem(key, value);
        } catch (error) {
            console.warn(
                "[LM UID] Could not save " + key + ":",
                error
            );
        }
    }
    function removeIdentityValue(key: string) {
        try {
            window.localStorage.removeItem(key);
        } catch (error) {
            console.warn(
                "[LM UID] Could not remove " + key + ":",
                error
            );
        }
    }
    function refreshIdentityUI() {
        var uidInput =
             ((document.getElementById(
                "UserProfileUUID1"
            )) as HTMLInputElement | null);
        if (
            uidInput &&
            window.agarioUID
        ) {
            uidInput.value =
                window.agarioUID;
        }
        /* the profile tab, then the shop's login state, follow (modules/profile, modules/shop: DEP-D3a);
           a failing listener is isolated and warned about once by _lmHooks */
        var H = window._lmHooks;
        if (H) {
            H.emit('profileDataChanged', undefined);
            H.emit('shopAccountChanged', undefined);
        }
        /* The logout listener disables #adRewardBtn, but updateShopLoginState
           does not manage it: re-enable it on login unless a request is pending. */
        try {
            var arBtn =  ((document.getElementById('adRewardBtn')) as HTMLButtonElement | null);
            if (arBtn && arBtn.disabled && !window._adRewardTimeout &&
                typeof window.checkUserLoggedIn === 'function' && window.checkUserLoggedIn()) {
                arBtn.disabled = false;
                arBtn.style.opacity = '1';
                arBtn.style.cursor = '';
                arBtn.style.pointerEvents = 'auto';
                arBtn.removeAttribute('title');
            }
        } catch (arErr) {}
        /*
         * VIP LIVE ACCOUNT STATE
         *
         * The account identity source just changed.
         * Re-read officialUser.hasVIPSubscription.
         */
        if (
            typeof window.refreshAgarVipStatus ===
            "function"
        ) {
            try {
                window.refreshAgarVipStatus(false);
            } catch (vipRefreshError) {
                console.warn(
                    "[LM VIP] VIP refresh after identity update failed:",
                    vipRefreshError
                );
            }
        }
    }
    /* checkUserLoggedIn / checkUserUID: the public login checks. Once modules/auth/auth.js is loaded (the boot
     * list and skinsAndDeals.js load it) they are LM.auth's answer, the one the shop and the extended menu use;
     * the checks below answer only before it (#266 FX-SHOP-01: the shop replaced both globals with LM.auth's when
     * its batch loaded, so the same page answered differently before and after) */
    function _lmAuthOwner(): LmModules['auth'] | null {
        var auth = window.LM && window.LM.auth;
        return auth && typeof auth.isLoggedIn === 'function' && typeof auth.hasValidUID === 'function' ? auth : null;
    }
    window.checkUserLoggedIn = function () {
        var auth = _lmAuthOwner();
        if (auth) return auth.isLoggedIn!();
        var uid = typeof window.agarioUID === 'string' ? window.agarioUID.trim() : '';
        if (uid && uid.length >= 8 && uid !== '0' && uid.indexOf('$') === -1 && uid.toLowerCase() !== 'null' && uid.toLowerCase() !== 'undefined') {
            return true;
        }
        if (window.loggedIn === true) {
            return true;
        }
        var appUser = (window.application && window.application.user) || (window.legendmod && window.legendmod.user) || {};
        if (appUser.authenticated === true || (appUser.userId && String(appUser.userId) !== '0' && String(appUser.userId).toLowerCase() !== 'null')) {
            return true;
        }
        var officialUser = (window.agarApp && window.agarApp.API && typeof window.agarApp.API.getUserInfo === 'function') ? window.agarApp.API.getUserInfo() : null;
        if (officialUser && (officialUser.loggedIn === true || officialUser.hasVIPSubscription || officialUser.userId)) {
            return true;
        }
        return false;
    };
    window.checkUserUID = function () {
        var auth = _lmAuthOwner();
        if (auth) return auth.hasValidUID!();
        var uid = typeof window.agarioUID === 'string' ? window.agarioUID.trim() : '';
        if (uid && uid.length >= 8 && uid !== '0' && uid.indexOf('$') === -1 && uid.toLowerCase() !== 'null' && uid.toLowerCase() !== 'undefined') {
            return true;
        }
        var appUser = (window.application && window.application.user) || (window.legendmod && window.legendmod.user) || {};
        var fallbackUID = typeof appUser.userId !== 'undefined' && appUser.userId !== null ? String(appUser.userId).trim() : '';
        if (fallbackUID && fallbackUID.length >= 8 && fallbackUID !== '0' && fallbackUID.indexOf('$') === -1 && fallbackUID.toLowerCase() !== 'null' && fallbackUID.toLowerCase() !== 'undefined') {
            return true;
        }
        return false;
    };
    /* Core.user of the official client (the agar.io page's object, checked below)
 * * */
    function captureOfficialUser(
        officialUser: LmAgarOfficialUser | null | undefined,
        source: string
    ): boolean {
        if (!officialUser) {
            return false;
        }
        /*
         * Reject explicit guest or logged-out objects.
         */
        if (
            officialUser.isGuest === true ||
            officialUser.loggedIn === false
        ) {
            return false;
        }
        var uid =
            window._lmNormalizeOfficialUID(officialUser.id);
        var encodedUid =
            cleanIdentityValue(
                officialUser.xsollaToken
            );
        var userInfo =
            officialUser.userInfo &&
                typeof officialUser.userInfo ===
                "object"
                ? officialUser.userInfo
                : null;
        var profileName =
            cleanIdentityValue(
                (userInfo && (userInfo.displayName || userInfo.name)) ||
                officialUser.displayName ||
                officialUser.name
            );
        var changed = false;
        if (!uid) return false;
        if (
            uid &&
            uid !== "0"
        ) {
            lmIdentitySet(window.agarioUID !== uid ? { agarioUID: uid, agarioEncodedUID: '' } : { agarioUID: uid }, 'official user');
            saveIdentityValue(
                "agarioUID",
                uid
            );
            changed = true;
        }
        /*
         * The official client has already URL-encoded xsollaToken.
         * Never call encodeURIComponent or any other encoder here.
         */
        if (encodedUid) {
            lmIdentitySet({ agarioEncodedUID: encodedUid }, 'official user');
            saveIdentityValue(
                "agarioEncodedUID",
                encodedUid
            );
            changed = true;
        }
        if (
            profileName &&
            profileName.toLowerCase() !==
            "guest"
        ) {
            lmIdentitySet({ agarioProfileName: profileName }, 'official user');
        }
        /*
         * Mark the Legend Mod login as ready only after both required
         * identifiers exist.
         */
        if (
            window.agarioUID &&
            window.agarioEncodedUID
        ) {
            lmIdentitySet({ loggedIn: true }, 'official user');
        }
        if (changed) {
            refreshIdentityUI();
            console.log(
                "[LM UID] Official Agar.io identity captured:",
                {
                    source:
                        source || "unknown",
                    uidAvailable:
                        !!window.agarioUID,
                    encodedUidAvailable:
                        !!window.agarioEncodedUID
                }
            );
        }
        return changed;
    }
    /*
     * The official update_user_info document event contains the
     * normal account id. It does not expose xsollaToken, so this is
     * only a secondary plain-UID capture path.
     */
    document.addEventListener(
        "update_user_info",
        function (event) {
            /* the official client dispatches it as a CustomEvent */
            var detail =
                event &&  ((event) as CustomEvent<LmUpdateUserInfoDetail | null>).detail
                    ?  ((event) as CustomEvent<LmUpdateUserInfoDetail | null>).detail
                    : null;
            if (!detail) {
                return;
            }
            var uid =
                window._lmNormalizeOfficialUID(detail.id);
            if (
                !uid ||
                uid === "0"
            ) {
                return;
            }
            lmIdentitySet(window.agarioUID !== uid ? { agarioUID: uid, agarioEncodedUID: '' } : { agarioUID: uid }, 'update_user_info');
            saveIdentityValue(
                "agarioUID",
                uid
            );
            var profileName =
                cleanIdentityValue(
                    detail.name
                );
            if (
                profileName &&
                profileName.toLowerCase() !==
                "guest"
            ) {
                lmIdentitySet({ agarioProfileName: profileName }, 'update_user_info');
            }
            if (window.agarioEncodedUID) {
                lmIdentitySet({ loggedIn: true }, 'update_user_info');
            }
            refreshIdentityUI();
        },
        false
    );
    /*
     * Remove cached account identifiers only on a real account
     * logout. Do not clear them on ordinary game disconnection.
     */
    document.addEventListener(
        "logout",
        function () {
            lmIdentitySet({ agarioUID: '', agarioEncodedUID: '', agarioProfileName: '', loggedIn: false }, 'logout');
            removeIdentityValue(
                "agarioUID"
            );
            removeIdentityValue(
                "agarioEncodedUID"
            );
            refreshIdentityUI();
            /* Immediately disable all shop/profile buttons on logout */
            var allMenuBtns = $('#SpecialDealsBtn, #lm-daily-deal-btn, #lm-leagues-btn, #buy-boost, #use-boost, #s-boost, #lm-claim-all-btn, #lm-friends-btn, #lm-official-offer-btn, #adRewardBtn');
            allMenuBtns.prop('disabled', true);
            allMenuBtns.css({ opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'none' })
                .attr('title', window._lmLoginHint ? window._lmLoginHint() : lmT('game1.login.hintGeneric'));
        },
        false
    );
    /*
     * Restore previously captured values while automatic login is
     * pending. Never treat the normal UID as the encoded UID.
     */
    try {
        window.localStorage.removeItem("agarioUID");
        window.localStorage.removeItem("agarioEncodedUID");
        var officialUser = (window.agarApp && window.agarApp.API && typeof window.agarApp.API.getUserInfo === 'function') ? window.agarApp.API.getUserInfo() : null;
        var isExplicitGuestOrLoggedOut = officialUser && (officialUser.isGuest === true || officialUser.loggedIn === false);
        if (isExplicitGuestOrLoggedOut) {
            lmIdentitySet({ agarioUID: '', agarioEncodedUID: '', loggedIn: false }, 'guest at start');
        }
    } catch (error) {
    }
    /* Exposed so code outside this IIFE (_clearAccountDomainRuntime) can refresh the UI. */
    window._lmRefreshIdentityUI = refreshIdentityUI;
    refreshIdentityUI();
    /*
     * Capture the official account through every event surface exposed
     * by the Agar.io client.
     *
     * Loading order is not guaranteed:
     * - Core.user may already exist;
     * - the native Haxe USER_LOGGED event may exist first;
     * - agarApp.core.bind may appear later.
     */
    /* Bounded: on the website there is no agarApp, so the bind condition never becomes true. */
    var officialIdentityPollAttempts = 0;
    function inspectExistingOfficialUser(source?: string): boolean {
        try {
            if (
                window.Core &&
                window.Core.user
            ) {
                return captureOfficialUser(
                    window.Core.user,
                    source || "existing Core.user"
                );
            }
        } catch (error) {
            console.warn(
                "[LM UID] Core.user inspection failed:",
                error
            );
        }
        return false;
    }
    function bindAgarAppUserLogin() {
        var agarApp =
            window.agarApp;
        if (
            window._lmAgarAppUserLoginBound ||
            !agarApp ||
            !agarApp.core ||
            typeof agarApp.core.bind !==
            "function"
        ) {
            return false;
        }
        try {
            agarApp.core.bind(
                "user_login",
                /* Core.user (the agar.io page's object) */
                function (
                    _event: unknown,
                    officialUser?: LmAgarOfficialUser | null
                ) {
                    /*
                     * The official event passes Core.user as the
                     * second argument.
                     */
                    captureOfficialUser(
                        officialUser ||
                        (
                            window.Core &&
                            window.Core.user
                        ),
                        "agarApp.core user_login"
                    );
                }
            );
            window._lmAgarAppUserLoginBound =
                true;
            console.log(
                "[LM UID] Bound to agarApp.core user_login."
            );
            return true;
        } catch (error) {
            console.warn(
                "[LM UID] Could not bind agarApp.core user_login:",
                error
            );
            return false;
        }
    }
    function bindNativeUserLoggedEvent() {
        if (
            window._lmNativeUserLoggedBound ||
            !window.Core ||
            typeof window.Core.get_events !==
            "function"
        ) {
            return false;
        }
        var events;
        try {
            events =
                window.Core.get_events();
        } catch (error) {
            return false;
        }
        if (
            !events ||
            typeof events.addEventListener !==
            "function"
        ) {
            return false;
        }
        try {
            events.addEventListener(
                "UserEvent::USER_LOGGED",
                function () {
                    inspectExistingOfficialUser(
                        "Core USER_LOGGED"
                    );
                }
            );
            window._lmNativeUserLoggedBound =
                true;
            console.log(
                "[LM UID] Bound to Core USER_LOGGED."
            );
            return true;
        } catch (error) {
            console.warn(
                "[LM UID] Could not bind Core USER_LOGGED:",
                error
            );
            return false;
        }
    }
    function pollOfficialIdentitySources() {
        /*
         * Capture first. This covers login that finished before either
         * listener was installed.
         */
        inspectExistingOfficialUser(
            "identity poll"
        );
        bindAgarAppUserLogin();
        bindNativeUserLoggedEvent();
        /*
         * Keep polling until both available official event surfaces have
         * been bound. Do not report their temporary absence as an error.
         */
        if (
            window._lmAgarAppUserLoginBound &&
            (
                window._lmNativeUserLoggedBound ||
                (
                    window.Core &&
                    typeof window.Core.get_events !==
                    "function"
                )
            )
        ) {
            return;
        }
        /* Give up after about 2 minutes (480 x 250 ms). */
        if (++officialIdentityPollAttempts >= 480) {
            return;
        }
        window.setTimeout(pollOfficialIdentitySources, 250);
    }
    pollOfficialIdentitySources();
})();
/* parsed JSON (JSON boundary: the caller checks it) or fallbackValue; seen.raw (#212 review): the exact text the
 * read found and left in the store (null when none, or when invalid JSON was removed), the baseline of the two-tab
 * merge (lmBagLoad) without a second read */
function readLocalStorageJSON<T = Record<string, unknown> | null>(key: string, fallbackValue: unknown, throwReadError?: boolean, seen?: { raw: string | null }): T;
function readLocalStorageJSON(key: string, fallbackValue: unknown, throwReadError?: boolean, seen?: { raw: string | null }): unknown {
    var rawValue;
    try {
        rawValue = (window.lmStore || window.localStorage).getItem(key);
    } catch (error) {
        if (throwReadError) throw error;
        console.warn('[Legend Mod] localStorage JSON read failed:', key);
        return fallbackValue;
    }
    if (seen) seen.raw = rawValue;
    try {
        if (rawValue === null) {
            return fallbackValue;
        }
        var parsedValue = JSON.parse(rawValue);
        return parsedValue == null
            ? fallbackValue
            : parsedValue;
    } catch (error) {
        console.warn(
            "[Legend Mod] Removing invalid localStorage JSON:",
            key,
            error
        );
        /* #212: one bounded raw copy first (<key>.lmBroken); a refused copy does not stop the removal */
        try { if (window.lmUtil && typeof window.lmUtil.lsKeepBroken === 'function') window.lmUtil.lsKeepBroken(key, rawValue); } catch (keepError) { }
        try {
            (window.lmStore || window.localStorage).removeItem(key);
            if (seen) seen.raw = null;
        } catch (removeError) { }
        return fallbackValue;
    }
}
/* ─── Persistent Skin & Audio Storage (IndexedDB) ─── */
(function () {
    /* #253 A8-05: how often a connection the browser closed was opened again (bounded) */
    var reopens = 0;
    window.LMSkinStorage = {
        db: null,
        ready: false,
        queue: [],
        evictingSkins: false,
        evictingAudio: false,
        init: function () {
            var self = this;
            /* LM-R01: an open request that answers neither success nor error (an upgrade blocked by
             * another tab, a browser whose first IndexedDB open of a page never settles) kept ready
             * false: every read waited in queue for the whole session, so the sounds (app-audio.js
             * setSound sets a source only from this answer) stayed silent and the queue grew with
             * every skin load. After 8 s the cache answers as empty (null: the network), the waiting
             * reads at once; a late success still opens it for the reads after it. */
            var openTimer: ReturnType<typeof setTimeout> | null = null;
            /* ready; the waiting reads are answered from the open database, else with null (once each:
             * a callback that throws does not strand the others) */
            var answerQueue = function () {
                if (openTimer !== null) clearTimeout(openTimer);
                openTimer = null;
                self.ready = true;
                while (self.queue.length > 0) {
                    var item = self.queue.shift();
                    if (!item) break; /* never: the queue holds objects only */
                    try {
                        if (!self.db) item.cb(null);
                        else if (item.type === "audio") self.getAudio(item.url, item.cb);
                        else self.get(item.url, item.cb);
                    } catch (e) { }
                }
            };
            openTimer = setTimeout(function () {
                openTimer = null;
                if (!self.ready) answerQueue();
            }, 8000);
            try {
                // Version 3: Object format changes to { data: Blob, timestamp: number }
                var req = indexedDB.open("LegendModSkinCache", 3);
                req.onupgradeneeded = function (e) {
                    var db =  ((e.target) as IDBOpenDBRequest).result;
                    if (e.oldVersion < 3) {
                        if (db.objectStoreNames.contains("skins")) db.deleteObjectStore("skins");
                        if (db.objectStoreNames.contains("audio")) db.deleteObjectStore("audio");
                    }
                    if (!db.objectStoreNames.contains("skins")) {
                        var skinsStore = db.createObjectStore("skins");
                        skinsStore.createIndex("timestamp", "timestamp", { unique: false });
                    }
                    if (!db.objectStoreNames.contains("audio")) {
                        var audioStore = db.createObjectStore("audio");
                        audioStore.createIndex("timestamp", "timestamp", { unique: false });
                    }
                };
                req.onsuccess = function (e) {
                    var db = self.db =  ((e.target) as IDBOpenDBRequest).result;
                    /* #253 A8-05: a connection the browser closes (its storage cleared, another tab's
                     * upgrade) is dropped and opened again, at most 3 times a session, instead of
                     * answering every later read with null (the network) for the rest of the session */
                    var dropped = function () {
                        if (self.db !== db) return;
                        self.db = null;
                        if (reopens >= 3) return;
                        reopens++;
                        self.ready = false;
                        self.init();
                    };
                    db.onclose = dropped;
                    db.onversionchange = function () { try { db.close(); } catch (err) { } dropped(); };
                    answerQueue();
                    if (navigator.storage && navigator.storage.persist) {
                        navigator.storage.persisted().then(function (already) {
                            if (already) {
                                console.log('[LM Skin Storage] Storage is already persistent.');
                                return;
                            }
                            navigator.storage.persist().then(function (granted) {
                                if (granted) {
                                    console.log('[LM Skin Storage] Persistent storage granted \u2014 cache will survive browser restarts.');
                                } else {
                                    /* Normal on most sites — cache still works, just not guaranteed
                                       to survive extreme storage pressure from Chrome. */
                                    console.log('[LM Skin Storage] Persistent storage not granted \u2014 cache works normally but may be evicted under extreme storage pressure.');
                                }
                            });
                        });
                    }
                };
                req.onerror = function () {
                    answerQueue();
                };
            } catch (e) {
                answerQueue();
            }
        },
        _touch: function (storeName: string, url: string) {
            if (!this.db) return;
            try {
                var tx = this.db.transaction(storeName, "readwrite");
                var store = tx.objectStore(storeName);
                var req: IDBRequest<LmSkinStorageRecord<unknown> | undefined> = store.get(url);
                req.onsuccess = function () {
                    var record = req.result;
                    /* refresh the LRU time at most once a day: every cache hit rewrote the whole
                     * image (hundreds of read-write transactions at start-up) */
                    if (record && record.data && Date.now() - (record.timestamp || 0) > 86400000) {
                        record.timestamp = Date.now();
                        store.put(record, url);
                    }
                };
            } catch (e) { }
        },
        evictIfNeeded: function (storeName: string, limit: number) {
            if (!this.db) return;
            var self = this;
            var flagName: 'evictingSkins' | 'evictingAudio' = storeName === 'skins' ? 'evictingSkins' : 'evictingAudio';
            if (this[flagName]) return;
            this[flagName] = true;
            try {
                var tx = this.db.transaction(storeName, "readonly");
                var store = tx.objectStore(storeName);
                var countReq = store.count();
                /* Every exit path must clear the flag, or eviction never runs again. */
                var clearFlag = function () { self[flagName] = false; };
                tx.onabort = clearFlag;
                countReq.onsuccess = function () {
                    var count = countReq.result;
                    if (count > limit) {
                        var toDelete = count - limit;
                        var deleteTx;
                        /* the database is never closed once open (a null one threw into the catch below) */
                        if (!self.db) { clearFlag(); return; }
                        try {
                            deleteTx = self.db.transaction(storeName, "readwrite");
                        } catch (txErr) {
                            clearFlag();
                            return;
                        }
                        var deleteStore = deleteTx.objectStore(storeName);
                        var index = deleteStore.index("timestamp");
                        var cursorReq = index.openCursor();
                        cursorReq.onsuccess = function (e: Event) {
                            var cursor =  ((e.target) as IDBRequest<IDBCursorWithValue | null>).result;
                            if (cursor && toDelete > 0) {
                                cursor.delete();
                                toDelete--;
                                cursor.continue();
                            }
                        };
                        deleteTx.oncomplete = function () {
                            self[flagName] = false;
                        };
                        deleteTx.onerror = function () {
                            self[flagName] = false;
                        };
                        deleteTx.onabort = clearFlag;
                    } else {
                        self[flagName] = false;
                    }
                };
                countReq.onerror = function () {
                    self[flagName] = false;
                };
            } catch (e) {
                this[flagName] = false;
            }
        },
        get: function (url: string, cb: (data: unknown) => void) {
            if (!this.ready) {
                this.queue.push({ type: "skin", url: url, cb: cb });
                return;
            }
            if (!this.db || !this.db.objectStoreNames.contains("skins")) return cb(null);
            try {
                var tx = this.db.transaction("skins", "readonly");
                var store = tx.objectStore("skins");
                var req: IDBRequest<LmSkinStorageRecord<unknown> | undefined> = store.get(url);
                var self = this;
                req.onsuccess = function () {
                    if (req.result && req.result.data) {
                        cb(req.result.data);
                        setTimeout(function () { self._touch("skins", url); }, 0);
                    } else {
                        cb(null);
                    }
                };
                req.onerror = function () { cb(null); };
            } catch (e) { cb(null); }
        },
        put: function (url: string, data: unknown) {
            if (!this.db || !this.db.objectStoreNames.contains("skins")) return;
            try {
                var tx = this.db.transaction("skins", "readwrite");
                var store = tx.objectStore("skins");
                store.put({ data: data, timestamp: Date.now() }, url);
                var self = this;
                tx.oncomplete = function () {
                    setTimeout(function () { self.evictIfNeeded("skins", 1000); }, 0);
                };
                /* storage full: the put aborts, oncomplete never runs, and nothing was saved
                 * again for good. Make room so later skins are cached. */
                tx.onabort = function () {
                    if (tx.error && tx.error.name === "QuotaExceededError") {
                        setTimeout(function () { self.evictIfNeeded("skins", 600); }, 0);
                    }
                };
            } catch (e) { }
        },
        getAudio: function (url: string, cb: (data: string | null) => void) {
            if (!this.ready) {
                this.queue.push({ type: "audio", url: url, cb: cb });
                return;
            }
            if (!this.db || !this.db.objectStoreNames.contains("audio")) return cb(null);
            try {
                var tx = this.db.transaction("audio", "readonly");
                var store = tx.objectStore("audio");
                var req: IDBRequest<LmSkinStorageRecord<string> | undefined> = store.get(url);
                var self = this;
                req.onsuccess = function () {
                    if (req.result && req.result.data) {
                        cb(req.result.data);
                        setTimeout(function () { self._touch("audio", url); }, 0);
                    } else {
                        cb(null);
                    }
                };
                req.onerror = function () { cb(null); };
            } catch (e) { cb(null); }
        },
        putAudio: function (url: string, data: unknown) {
            if (!this.db || !this.db.objectStoreNames.contains("audio")) return;
            try {
                var tx = this.db.transaction("audio", "readwrite");
                var store = tx.objectStore("audio");
                store.put({ data: data, timestamp: Date.now() }, url);
                var self = this;
                tx.oncomplete = function () {
                    setTimeout(function () { self.evictIfNeeded("audio", 100); }, 0);
                };
                tx.onabort = function () {
                    if (tx.error && tx.error.name === "QuotaExceededError") {
                        setTimeout(function () { self.evictIfNeeded("audio", 60); }, 0);
                    }
                };
            } catch (e) { }
        },
        clear: function (cb?: (ok: boolean) => void) {
            if (!this.db) return cb && cb(false);
            /* #253 A8-06: answered once, after the deletion is committed (false when it aborts) */
            var done = false, end = function (ok: boolean) { if (done) return; done = true; if (cb) cb(ok); };
            try {
                var tx = this.db.transaction(["skins", "audio"], "readwrite");
                tx.objectStore("skins").clear();
                tx.objectStore("audio").clear();
                tx.oncomplete = function () { console.log("[LM Skin & Audio Storage] Persistent cache cleared."); end(true); };
                tx.onabort = tx.onerror = function () { end(false); };
            } catch (e) { end(false); }
        },
        count: function (cb?: (n: { skins: number, audio: number }) => void) {
            if (!this.db) return cb && cb({ skins: 0, audio: 0 });
            var result = { skins: 0, audio: 0 };
            /* #253 A8-06: answered once, also when a count fails (the counts known so far) */
            var done = false, end = function () { if (done) return; done = true; if (cb) cb(result); };
            try {
                var tx = this.db.transaction(["skins", "audio"], "readonly");
                tx.onabort = tx.onerror = end;
                var reqSkins = tx.objectStore("skins").count();
                reqSkins.onsuccess = function () {
                    result.skins = reqSkins.result;
                    var reqAudio = tx.objectStore("audio").count();
                    reqAudio.onsuccess = function () {
                        result.audio = reqAudio.result;
                        end();
                    };
                };
            } catch (e) { end(); }
        }
    };
    window.LMSkinStorage.init();
})();
/* Hostname, not URL text: agar.io/?sip=wss://ffa.legendmod.ml must not enable website mode. */
window._lmCore_agar_identity = true;
