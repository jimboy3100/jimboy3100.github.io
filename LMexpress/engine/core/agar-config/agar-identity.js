// @ts-check
/* agar-identity.js — Official Agar.io identity capture and Facebook/protocol bridge.
 * Extracted from LMexpress/engine/ogario.v4.js (L5570-L6443).
 */
(function installOfficialAgarIdentityCapture() {
    if (window._lmOfficialIdentityCaptureInstallerStarted) {
        return;
    }

    window._lmOfficialIdentityCaptureInstallerStarted = true;

    /** @param {unknown} value @returns {string} */
    function cleanIdentityValue(value) {
        if (value === undefined || value === null) {
            return "";
        }

        return String(value).trim();
    }

    /* Normalize the server account ID and official bridge ID identically. */
    /** @param {unknown} value @returns {string} */
    window._lmNormalizeOfficialUID = function (value) {
        if (typeof value !== 'string') return '';
        var parts = value.split('$');
        if (parts.length > 2 || (parts.length === 2 && !/^(google|facebook)$/i.test(parts[0]))) return '';
        var uid = parts[parts.length - 1];
        if (!/^[A-Za-z0-9_-]{8,128}$/.test(uid) || /^(undefined|null|guest|0+)$/i.test(uid)) return '';
        return uid;
    };

    /** @param {string} key @param {string} value */
    function saveIdentityValue(key, value) {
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

    /** @param {string} key */
    function removeIdentityValue(key) {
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
            /** @type {HTMLInputElement | null} */ (document.getElementById(
                "UserProfileUUID1"
            ));

        if (
            uidInput &&
            window.agarioUID
        ) {
            uidInput.value =
                window.agarioUID;
        }

        if (
            typeof window.syncProfileTabUI ===
            "function"
        ) {
            try {
                window.syncProfileTabUI();
            } catch (error) {
                console.warn(
                    "[LM UID] Profile UI refresh failed:",
                    error
                );
            }
        }

        /*
         * NORMAL SHOP LOGIN STATE
         */
        if (
            typeof window.updateShopLoginState ===
            "function"
        ) {
            try {
                window.updateShopLoginState();
            } catch (error) {
                console.warn(
                    "[LM UID] Shop UI refresh failed:",
                    error
                );
            }
        }

        /* The logout listener disables #adRewardBtn, but updateShopLoginState
           does not manage it: re-enable it on login unless a request is pending. */
        try {
            var arBtn = /** @type {HTMLButtonElement | null} */ (document.getElementById('adRewardBtn'));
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

    window.checkUserLoggedIn = function () {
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

    /**
     * @param {any} officialUser Core.user of the official client (the agar.io page's object, checked below)
     * @param {string} source
     * @returns {boolean}
     */
    function captureOfficialUser(
        officialUser,
        source
    ) {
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
                : {};

        var profileName =
            cleanIdentityValue(
                userInfo.displayName ||
                userInfo.name ||
                officialUser.displayName ||
                officialUser.name
            );

        var changed = false;
        if (!uid) return false;

        if (
            uid &&
            uid !== "0"
        ) {
            if (window.agarioUID !== uid) window.agarioEncodedUID = '';
            window.agarioUID = uid;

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
            window.agarioEncodedUID =
                encodedUid;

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
            window.agarioProfileName =
                profileName;
        }

        /*
         * Mark the Legend Mod login as ready only after both required
         * identifiers exist.
         */
        if (
            window.agarioUID &&
            window.agarioEncodedUID
        ) {
            window.loggedIn = true;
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
                event && /** @type {CustomEvent} */ (event).detail
                    ? /** @type {CustomEvent} */ (event).detail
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

            if (window.agarioUID !== uid) window.agarioEncodedUID = '';
            window.agarioUID = uid;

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
                window.agarioProfileName =
                    profileName;
            }

            if (window.agarioEncodedUID) {
                window.loggedIn = true;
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
            window.agarioUID = "";
            window.agarioEncodedUID = "";
            window.agarioProfileName = "";
            window.loggedIn = false;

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
            window.agarioUID = "";
            window.agarioEncodedUID = "";
            window.loggedIn = false;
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
    var officialIdentityPollTimer = null;
    /* Bounded: on the website there is no agarApp, so the bind condition never becomes true. */
    var officialIdentityPollAttempts = 0;

    /** @param {string} [source] @returns {boolean} */
    function inspectExistingOfficialUser(source) {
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
                /** @param {unknown} event @param {any} officialUser Core.user (the agar.io page's object) */
                function (
                    event,
                    officialUser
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
            officialIdentityPollTimer = null;
            return;
        }

        /* Give up after about 2 minutes (480 x 250 ms). */
        if (++officialIdentityPollAttempts >= 480) {
            officialIdentityPollTimer = null;
            return;
        }

        officialIdentityPollTimer =
            window.setTimeout(
                pollOfficialIdentitySources,
                250
            );
    }

    pollOfficialIdentitySources();
})();

/** @param {string} key @param {unknown} fallbackValue @returns {any} the parsed JSON (JSON boundary: the caller checks it) or fallbackValue */
function readLocalStorageJSON(key, fallbackValue) {
    var rawValue;

    try {
        rawValue = window.localStorage.getItem(key);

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

        try {
            window.localStorage.removeItem(key);
        } catch (removeError) { }

        return fallbackValue;
    }
}

/* ─── Persistent Skin & Audio Storage (IndexedDB) ─── */
(function () {
    window.LMSkinStorage = {
        db: null,
        ready: false,
        queue: [],
        evictingSkins: false,
        evictingAudio: false,
        init: function () {
            var self = this;
            try {
                // Version 3: Object format changes to { data: Blob, timestamp: number }
                var req = indexedDB.open("LegendModSkinCache", 3);
                req.onupgradeneeded = function (e) {
                    var db = /** @type {IDBOpenDBRequest} */ (e.target).result;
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
                    self.db = /** @type {IDBOpenDBRequest} */ (e.target).result;
                    self.ready = true;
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
                    while (self.queue.length > 0) {
                        var item = self.queue.shift();
                        if (item.type === "audio") {
                            self.getAudio(item.url, item.cb);
                        } else {
                            self.get(item.url, item.cb);
                        }
                    }
                };
                req.onerror = function () {
                    self.ready = true;
                    while (self.queue.length > 0) {
                        var item = self.queue.shift();
                        item.cb(null);
                    }
                };
            } catch (e) {
                self.ready = true;
            }
        },
        /** @param {string} storeName @param {string} url */
        _touch: function (storeName, url) {
            if (!this.db) return;
            try {
                var tx = this.db.transaction(storeName, "readwrite");
                var store = tx.objectStore(storeName);
                var req = store.get(url);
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
        /** @param {string} storeName @param {number} limit */
        evictIfNeeded: function (storeName, limit) {
            if (!this.db) return;
            var self = this;
            var flagName = storeName === 'skins' ? 'evictingSkins' : 'evictingAudio';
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
                        try {
                            deleteTx = self.db.transaction(storeName, "readwrite");
                        } catch (txErr) {
                            clearFlag();
                            return;
                        }
                        var deleteStore = deleteTx.objectStore(storeName);
                        var index = deleteStore.index("timestamp");
                        var cursorReq = index.openCursor();
                        /** @param {Event} e */
                        cursorReq.onsuccess = function (e) {
                            var cursor = /** @type {IDBRequest<IDBCursorWithValue | null>} */ (e.target).result;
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
        /** @param {string} url @param {(data: unknown) => void} cb */
        get: function (url, cb) {
            if (!this.ready) {
                this.queue.push({ type: "skin", url: url, cb: cb });
                return;
            }
            if (!this.db || !this.db.objectStoreNames.contains("skins")) return cb(null);
            try {
                var tx = this.db.transaction("skins", "readonly");
                var store = tx.objectStore("skins");
                var req = store.get(url);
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
        /** @param {string} url @param {unknown} data */
        put: function (url, data) {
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
        /** @param {string} url @param {(data: unknown) => void} cb */
        getAudio: function (url, cb) {
            if (!this.ready) {
                this.queue.push({ type: "audio", url: url, cb: cb });
                return;
            }
            if (!this.db || !this.db.objectStoreNames.contains("audio")) return cb(null);
            try {
                var tx = this.db.transaction("audio", "readonly");
                var store = tx.objectStore("audio");
                var req = store.get(url);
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
        /** @param {string} url @param {unknown} data */
        putAudio: function (url, data) {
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
        /** @param {(ok: boolean) => void} [cb] */
        clear: function (cb) {
            if (!this.db) return cb && cb(false);
            try {
                var tx = this.db.transaction(["skins", "audio"], "readwrite");
                tx.objectStore("skins").clear();
                tx.objectStore("audio").clear();
                console.log("[LM Skin & Audio Storage] Persistent cache cleared.");
                if (cb) cb(true);
            } catch (e) { if (cb) cb(false); }
        },
        /** @param {(n: { skins: number, audio: number }) => void} [cb] */
        count: function (cb) {
            if (!this.db) return cb && cb({ skins: 0, audio: 0 });
            var result = { skins: 0, audio: 0 };
            try {
                var tx = this.db.transaction(["skins", "audio"], "readonly");
                var reqSkins = tx.objectStore("skins").count();
                reqSkins.onsuccess = function () {
                    result.skins = reqSkins.result;
                    var reqAudio = tx.objectStore("audio").count();
                    reqAudio.onsuccess = function () {
                        result.audio = reqAudio.result;
                        if (cb) cb(result);
                    };
                };
            } catch (e) { if (cb) cb(result); }
        }
    };
    window.LMSkinStorage.init();
})();
/* Hostname, not URL text: agar.io/?sip=wss://ffa.legendmod.ml must not enable website mode. */
window._lmCore_agar_identity = true;
