(function () {
    'use strict';
    if (window.__lmxIosShimInstalled) return;
    if (location.protocol !== 'https:' || (location.hostname !== 'agar.io' && location.hostname !== 'www.agar.io')) return;
    var handlers = window.webkit && window.webkit.messageHandlers;
    var bridge = handlers && handlers.lmxBridge;
    if (!bridge || typeof bridge.postMessage !== 'function') return;
    window.__lmxIosShimInstalled = true;

    var seq = 0;
    var pending = Object.create(null);
    var lastErr = null;
    var changeListeners = [];

    function hideGoogleLogin() {
        try {
            if (!document || !document.documentElement) return;
            var css = '#gplusLogin,#lm-gis-btn,.btn-gplus{display:none!important;}';
            var st = document.getElementById('lm-ios-hide-gplus');
            if (!st) {
                st = document.createElement('style');
                st.id = 'lm-ios-hide-gplus';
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

    window.__lmxIosResolve = function (reqId, payload) {
        var entry = pending[reqId];
        if (!entry) return;
        delete pending[reqId];
        var p = payload || {};
        if (p.error || p.ok === false) {
            lastErr = { message: String(p.error || 'Native bridge error') };
            try { entry.cb(entry.kind === 'fetch' ? { error: lastErr.message } : undefined); }
            finally { lastErr = null; }
            return;
        }
        lastErr = null;
        if (entry.kind === 'fetch') {
            try { entry.cb({ data: String(p.data || '') }); } catch (e) { }
            watchGoogleLogin();
            return;
        }
        if (entry.kind === 'syncRules') {
            try { entry.cb({ on: p.on !== false }); } catch (e) { }
            return;
        }
        if (entry.kind === 'storageGet') {
            try { entry.cb(p.values || {}); } catch (e) { }
            watchGoogleLogin();
            return;
        }
        if (entry.kind === 'storageSet') {
            if (p.changes && changeListeners.length) {
                for (var i = 0; i < changeListeners.length; i++) {
                    try { changeListeners[i](p.changes, 'local'); } catch (eL) { }
                }
            }
            try { entry.cb(); } catch (e) { }
            return;
        }
        try { entry.cb(); } catch (e) { }
    };

    function postNative(op, kind, extra, cb) {
        var id = String(++seq);
        pending[id] = { kind: kind, cb: typeof cb === 'function' ? cb : function () { } };
        var msg = { op: op, reqId: id };
        if (extra) {
            var ks = Object.keys(extra);
            for (var i = 0; i < ks.length; i++) msg[ks[i]] = extra[ks[i]];
        }
        try {
            bridge.postMessage(msg);
        } catch (e) {
            delete pending[id];
            var errMsg = String(e && e.message ? e.message : e);
            setTimeout(function () {
                lastErr = { message: errMsg };
                try {
                    if (kind === 'fetch') pendingCbError(cb, errMsg);
                    else if (typeof cb === 'function') cb();
                } finally { lastErr = null; }
            }, 0);
        }
    }

    function pendingCbError(cb, msg) {
        if (typeof cb === 'function') cb({ error: msg });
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
                postNative('syncRules', 'syncRules', null, cb);
                return;
            }
            if (message.type === 'fetch') {
                postNative('fetch', 'fetch', { url: String(message.url || '') }, cb);
                return;
            }
            cb({ error: 'Unsupported message' });
        }
    };

    chromeObj.storage = {
        local: {
            get: function (keys, callback) {
                var norm = (keys === null || keys === undefined) ? {} : (typeof keys === 'string' ? [keys] : keys);
                postNative('storageGet', 'storageGet', { keysJson: JSON.stringify(norm) }, callback);
            },
            set: function (items, callback) {
                postNative('storageSet', 'storageSet', { itemsJson: JSON.stringify(items || {}) }, callback);
            },
            remove: function (keys, callback) {
                var list = Array.isArray(keys) ? keys : [keys];
                postNative('storageRemove', 'storageRemove', { keysJson: JSON.stringify(list) }, callback);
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
    watchGoogleLogin();
})();
