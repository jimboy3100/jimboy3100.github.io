(function () {
    'use strict';
    if (window.__lmxAndroidShimInstalled) return;
    if (location.protocol !== 'https:' || (location.hostname !== 'agar.io' && location.hostname !== 'www.agar.io')) return;
    var bridge = window.__lmxAndroid;
    if (!bridge) return;
    window.__lmxAndroidShimInstalled = true;

    var seq = 0;
    var pending = Object.create(null);
    var lastErr = null;
    var changeListeners = [];

    function hideGoogleLogin() {
        try {
            if (!document || !document.documentElement) return;
            var css = '#gplusLogin,#lm-gis-btn,.btn-gplus{display:none!important;}';
            var st = document.getElementById('lm-android-hide-gplus');
            if (!st) {
                st = document.createElement('style');
                st.id = 'lm-android-hide-gplus';
                st.textContent = css;
                (document.head || document.documentElement).appendChild(st);
            }
            var g = document.getElementById('gplusLogin');
            if (g) {
                g.style.setProperty('display', 'none', 'important');
                if (g.parentElement && g.parentElement.classList && g.parentElement.classList.contains('row')) {
                    g.parentElement.style.setProperty('display', 'none', 'important');
                }
            }
            var gis = document.getElementById('lm-gis-btn');
            if (gis) gis.style.setProperty('display', 'none', 'important');
        } catch (e) { }
    }

    function watchGoogleLogin() {
        hideGoogleLogin();
        try {
            if (typeof MutationObserver === 'function' && document.documentElement && window.__lmxGplusObservedRoot !== document.documentElement) {
                if (window.__lmxGplusObserver && typeof window.__lmxGplusObserver.disconnect === 'function') {
                    window.__lmxGplusObserver.disconnect();
                }
                var mo = new MutationObserver(hideGoogleLogin);
                mo.observe(document.documentElement, { childList: true, subtree: true });
                window.__lmxGplusObserver = mo;
                window.__lmxGplusObservedRoot = document.documentElement;
            }
        } catch (e) { }
    }

    window.__lmxResolveFetch = function (id, ok, status, text, errorMsg) {
        var cb = pending[id];
        if (!cb) return;
        delete pending[id];
        if (!ok) {
            lastErr = { message: String(errorMsg || ('HTTP ' + status)) };
            try { cb({ error: lastErr.message }); } finally { lastErr = null; }
            return;
        }
        lastErr = null;
        try { cb({ data: String(text || '') }); } catch (e) { }
        watchGoogleLogin();
    };

    function parseJson(s, fallback) {
        try { return s ? JSON.parse(s) : fallback; } catch (e) { return fallback; }
    }

    var chromeObj = window.chrome || {};
    chromeObj.runtime = {
        getManifest: function () { return { version: '1.9.1' }; },
        get lastError() { return lastErr; },
        sendMessage: function (message, callback) {
            var cb = typeof callback === 'function' ? callback : function () { };
            if (!message || typeof message !== 'object') {
                cb({ error: 'Invalid message' });
                return;
            }
            if (message.type === 'syncRules') {
                var enabled = true;
                try { enabled = !!bridge.isExtensionEnabled(); } catch (e) { }
                lastErr = null;
                setTimeout(function () { cb({ on: enabled }); }, 0);
                return;
            }
            if (message.type === 'fetch') {
                var id = String(++seq);
                pending[id] = cb;
                try {
                    bridge.fetchApprovedPage(String(message.url || ''), id);
                } catch (e) {
                    delete pending[id];
                    lastErr = { message: String(e && e.message ? e.message : e) };
                    setTimeout(function () { try { cb({ error: lastErr.message }); } finally { lastErr = null; } }, 0);
                }
                return;
            }
            cb({ error: 'Unsupported message' });
        }
    };

    chromeObj.storage = {
        local: {
            get: function (keys, callback) {
                var cb = typeof callback === 'function' ? callback : function () { };
                try {
                    var norm = typeof keys === 'string' ? [keys] : keys;
                    var req = (norm === null || norm === undefined) ? '{}' : JSON.stringify(norm);
                    var raw = bridge.storageGet(req);
                    lastErr = null;
                    var parsed = parseJson(raw, {});
                    setTimeout(function () { cb(parsed); watchGoogleLogin(); }, 0);
                } catch (e) {
                    lastErr = { message: String(e && e.message ? e.message : e) };
                    setTimeout(function () { try { cb(null); } finally { lastErr = null; } }, 0);
                }
            },
            set: function (items, callback) {
                var cb = typeof callback === 'function' ? callback : function () { };
                try {
                    var prev = parseJson(bridge.storageGet(JSON.stringify(Object.keys(items || {}))), {});
                    bridge.storageSet(JSON.stringify(items || {}));
                    lastErr = null;
                    if (changeListeners.length && items) {
                        var changes = {};
                        var keys = Object.keys(items);
                        for (var i = 0; i < keys.length; i++) {
                            var k = keys[i];
                            changes[k] = { oldValue: prev[k], newValue: items[k] };
                        }
                        for (var j = 0; j < changeListeners.length; j++) {
                            try { changeListeners[j](changes, 'local'); } catch (eL) { }
                        }
                    }
                    setTimeout(function () { cb(); }, 0);
                } catch (e) {
                    lastErr = { message: String(e && e.message ? e.message : e) };
                    setTimeout(function () { try { cb(); } finally { lastErr = null; } }, 0);
                }
            },
            remove: function (keys, callback) {
                var cb = typeof callback === 'function' ? callback : function () { };
                try {
                    var list = Array.isArray(keys) ? keys : [keys];
                    bridge.storageRemove(JSON.stringify(list));
                    lastErr = null;
                    setTimeout(function () { cb(); }, 0);
                } catch (e) {
                    lastErr = { message: String(e && e.message ? e.message : e) };
                    setTimeout(function () { try { cb(); } finally { lastErr = null; } }, 0);
                }
            }
        },
        onChanged: {
            addListener: function (fn) {
                if (typeof fn === 'function' && changeListeners.indexOf(fn) === -1) changeListeners.push(fn);
            },
            removeListener: function (fn) {
                var idx = changeListeners.indexOf(fn);
                if (idx >= 0) changeListeners.splice(idx, 1);
            }
        }
    };
    window.chrome = chromeObj;
})();
