// @ts-check
/* Legend Mod — Cross-domain settings sync iframe bridge.
 * Accepts postMessage requests only from trusted Legend Mod / Expanding Land origins
 * and reads/writes strictly non-secret settings keys in localStorage, only while this site's own
 * Cross-domain settings sync is on (#212).
 */
(function () {
    'use strict';

    var ALLOWED_ORIGINS = [
        'https://www.legendmod.ml',
        'https://legendmod.ml',
        'https://jimboy3100.github.io',
        'https://expanding.land'
    ];
    var SYNC_KEYS = [
        'ogarioSettings',
        'ogarioThemeSettings',
        'ogarioHotkeys',
        /* the commands the bindings were saved with (settings-io.js SYNC_ALLOW_KEYS, #146 LM-ORG-04) */
        'ogarioHotkeysKnown',
        'ogarioPlayerProfiles',
        'ogarioCommands',
        'languagemod',
        'scale_setting'
    ];
    var JSON_SHAPE: Record<string, 'dict' | 'object' | 'array'> = {
        ogarioSettings: 'object',
        ogarioThemeSettings: 'object',
        ogarioHotkeys: 'dict',
        ogarioCommands: 'dict',
        ogarioPlayerProfiles: 'array',
        ogarioHotkeysKnown: 'array'
    };
    var META_KEY = '_lmSyncMeta';
    var SECRET_KEY_RE = /webhook|token|secret|auth/i;

    /** @param {unknown} origin */
    function isAllowedOrigin(origin: unknown): boolean {
        return typeof origin === 'string' && ALLOWED_ORIGINS.indexOf(origin) >= 0;
    }

    /** @param {unknown} v */
    function isPlainRecord(v: unknown): v is Record<string, unknown> {
        return !!v && typeof v === 'object' && !Array.isArray(v);
    }

    /** @param {Record<string, unknown>} rec */
    function hasReservedKey(rec: Record<string, unknown>): boolean {
        var keys = Object.keys(rec);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (k === '__proto__' || k === 'constructor' || k === 'prototype' ||
                Object.prototype.hasOwnProperty.call(Object.prototype, k)) return true;
        }
        return false;
    }

    /** @param {string} k @param {string} text */
    function syncValueUsable(k: string, text: string): boolean {
        var shape = Object.prototype.hasOwnProperty.call(JSON_SHAPE, k) ? JSON_SHAPE[k] : null;
        if (!shape) return true;
        var v: unknown;
        try { v = JSON.parse(text); } catch (e) { return false; }
        if (shape === 'dict') {
            if (!isPlainRecord(v) || hasReservedKey(v)) return false;
            var keys = Object.keys(v);
            for (var i = 0; i < keys.length; i++) {
                if (typeof v[keys[i]] !== 'string') return false;
            }
            return true;
        }
        if (shape === 'object') return isPlainRecord(v) && !hasReservedKey(v);
        return Array.isArray(v) && (k !== 'ogarioHotkeysKnown' || v.every(function (c) { return typeof c === 'string'; }));
    }

    function readUpdatedAt(): number {
        try {
            var raw = localStorage.getItem(META_KEY);
            if (!raw) return 0;
            var obj = JSON.parse(raw) as { updatedAt?: unknown };
            return typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0 ? obj.updatedAt : 0;
        } catch (e) {
            return 0;
        }
    }

    /* #212: this site's own Cross-domain settings sync switch (Settings > HUD, settingsAutoSync in
     * ogarioSettings; on by default, as LM_SETTINGS_DEFAULTS). Off here: this frame neither gives this
     * site's settings to another site nor takes theirs, as the page itself (settings-io.js syncEnabled).
     * Stored settings that cannot be read or are damaged: off, nothing leaves or replaces them. */
    function hostSyncOn(): boolean {
        var raw: string | null;
        try { raw = localStorage.getItem('ogarioSettings'); } catch (e) { return false; }
        if (raw === null) return true;
        try {
            var s: unknown = JSON.parse(raw);
            return isPlainRecord(s) && s['settingsAutoSync'] !== false;
        } catch (eP) { return false; }
    }

    function readSafePayload(): Record<string, string> {
        /** @type {Record<string, string>} */
        var out: Record<string, string> = {};
        for (var i = 0; i < SYNC_KEYS.length; i++) {
            var k = SYNC_KEYS[i];
            if (SECRET_KEY_RE.test(k)) continue;
            try {
                var val = localStorage.getItem(k);
                if (typeof val === 'string') out[k] = val;
            } catch (e) { }
        }
        return out;
    }

    /** @param {Record<string, unknown>} data @param {number} updatedAt @param {string} srcOrigin */
    function writeSafePayload(data: Record<string, unknown>, updatedAt: number, srcOrigin: string) {
        if (!isPlainRecord(data)) return;
        if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt <= 0) return;
        var validCount = 0;
        for (var vi = 0; vi < SYNC_KEYS.length; vi++) {
            var vk = SYNC_KEYS[vi];
            if (SECRET_KEY_RE.test(vk)) continue;
            if (!Object.prototype.hasOwnProperty.call(data, vk)) continue;
            var pv = data[vk];
            if (typeof pv !== 'string' || !syncValueUsable(vk, pv)) return;
            validCount++;
        }
        if (!validCount) return;
        /* a key the storage refused: the revision stays, so the same push is taken again later
         * instead of being acknowledged as complete (#146 LM-ORG-02) */
        var failed = false;
        var handled: Record<string, boolean> = Object.create(null);
        var hotkeysWriteFailed = false;
        var hotkeysPresent = Object.prototype.hasOwnProperty.call(data, 'ogarioHotkeys');
        /* Write a logically coupled domain pair atomically across storage failures (#146 RA-16-05, LM-ORG-04).
         * Returns false when either write fails after rolling back only values still owned by this attempt. */
        function writeCoupled(keys: string[]): boolean {
            /** @type {Array<{ k: string, prev: string | null, next: string }>} */
            var wrote: Array<{ k: string; prev: string | null; next: string }> = [];
            try {
                for (var ci = 0; ci < keys.length; ci++) {
                    var ck = keys[ci];
                    if (!Object.prototype.hasOwnProperty.call(data, ck)) continue;
                    var nextV = data[ck] as string;
                    var prevV = localStorage.getItem(ck);
                    if (prevV !== nextV) {
                        localStorage.setItem(ck, nextV);
                        wrote.push({ k: ck, prev: prevV, next: nextV });
                    }
                }
                return true;
            } catch (eC) {
                for (var ri = wrote.length - 1; ri >= 0; ri--) {
                    var item = wrote[ri];
                    try {
                        if (localStorage.getItem(item.k) === item.next) {
                            if (item.prev === null) localStorage.removeItem(item.k);
                            else localStorage.setItem(item.k, item.prev);
                        }
                    } catch (eRb) { }
                }
                return false;
            }
        }
        if (Object.prototype.hasOwnProperty.call(data, 'ogarioPlayerProfiles') &&
            Object.prototype.hasOwnProperty.call(data, 'ogarioSettings')) {
            handled['ogarioPlayerProfiles'] = true;
            handled['ogarioSettings'] = true;
            if (!writeCoupled(['ogarioPlayerProfiles', 'ogarioSettings'])) failed = true;
        }
        if (hotkeysPresent && Object.prototype.hasOwnProperty.call(data, 'ogarioHotkeysKnown')) {
            handled['ogarioHotkeys'] = true;
            handled['ogarioHotkeysKnown'] = true;
            if (!writeCoupled(['ogarioHotkeys', 'ogarioHotkeysKnown'])) { failed = true; hotkeysWriteFailed = true; }
        }
        for (var i = 0; i < SYNC_KEYS.length; i++) {
            var k = SYNC_KEYS[i];
            if (SECRET_KEY_RE.test(k) || handled[k]) continue;
            if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
            var v = data[k] as string;
            try { localStorage.setItem(k, v); }
            catch (e) { failed = true; if (k === 'ogarioHotkeys') hotkeysWriteFailed = true; }
        }
        /* bindings without their command list (an older sender): this site's list does not describe them */
        if (hotkeysPresent && !Object.prototype.hasOwnProperty.call(data, 'ogarioHotkeysKnown') && !hotkeysWriteFailed) {
            var bindingsStored = false;
            try { bindingsStored = localStorage.getItem('ogarioHotkeys') === data['ogarioHotkeys']; } catch (eGet) { bindingsStored = false; }
            if (bindingsStored) {
                var hadKnown = false;
                try { hadKnown = localStorage.getItem('ogarioHotkeysKnown') !== null; } catch (eHk) { hadKnown = true; }
                if (hadKnown) {
                    try { localStorage.removeItem('ogarioHotkeysKnown'); } catch (eKn) { failed = true; }
                }
            }
        }
        if (failed) return;
        try {
            localStorage.setItem(META_KEY, JSON.stringify({ updatedAt: updatedAt, origin: srcOrigin }));
        } catch (eMeta) { }
    }

    if (typeof window === 'undefined' || !window.addEventListener) return;

    window.addEventListener('message', function (ev: MessageEvent) {
        if (!isAllowedOrigin(ev.origin)) return;
        var msg = ev.data as { ns?: unknown; type?: unknown; updatedAt?: unknown; payload?: unknown } | null;
        if (!msg || typeof msg !== 'object' || msg.ns !== 'lm-sync') return;
        var srcWin = ev.source as Window | null;
        if (!srcWin || typeof srcWin.postMessage !== 'function') return;

        /* sync off on this site: an answer with nothing in it and revision 0 ends the other site's
         * exchange at once; a push is acknowledged without being written (#212) */
        var hostOn = hostSyncOn();
        if (msg.type === 'pull') {
            if (!hostOn) {
                srcWin.postMessage({ ns: 'lm-sync', type: 'dump', origin: window.location.origin, updatedAt: 0, payload: {}, off: true }, ev.origin);
                return;
            }
            srcWin.postMessage({
                ns: 'lm-sync',
                type: 'dump',
                origin: window.location.origin,
                updatedAt: readUpdatedAt(),
                payload: readSafePayload()
            }, ev.origin);
        } else if (msg.type === 'push') {
            var remoteAt = typeof msg.updatedAt === 'number' && Number.isFinite(msg.updatedAt) ? msg.updatedAt : 0;
            var localAt = readUpdatedAt();
            if (hostOn && remoteAt > localAt && msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)) {
                writeSafePayload(msg.payload as Record<string, unknown>, remoteAt, ev.origin);
            }
            /* the revision held now: below the one pushed, the storage refused it (#210 SET-R17); off tells a
             * site with sync off (it stores nothing by choice) from one that could not store */
            srcWin.postMessage({
                ns: 'lm-sync',
                type: 'ack',
                origin: window.location.origin,
                updatedAt: hostOn ? readUpdatedAt() : 0,
                off: !hostOn
            }, ev.origin);
        }
    });

    if (window.parent && window.parent !== window) {
        var readyOn = hostSyncOn();
        for (var i = 0; i < ALLOWED_ORIGINS.length; i++) {
            var targetOrigin = ALLOWED_ORIGINS[i];
            if (targetOrigin === window.location.origin) continue;
            try {
                window.parent.postMessage({
                    ns: 'lm-sync',
                    type: 'ready',
                    origin: window.location.origin,
                    updatedAt: readyOn ? readUpdatedAt() : 0,
                    payload: readyOn ? readSafePayload() : {},
                    off: !readyOn
                }, targetOrigin);
            } catch (ePost) { }
        }
    }
})();
