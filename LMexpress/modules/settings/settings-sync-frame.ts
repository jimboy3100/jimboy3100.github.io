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
    /* #269: this site's one stored document (utils/_namespace.js, loaded first by settings-sync.html): the settings
     * are its sections, any other key is the storage itself; an older page without it: the storage */
    function store(): LmStoreApi | Storage {
        return (typeof window !== 'undefined' && window.lmStore) || localStorage;
    }
    /* the sections written now, before the revision says they are (the store writes in batches) */
    function kept(): boolean {
        var s = typeof window !== 'undefined' ? window.lmStore : undefined;
        return !s || s.flush();
    }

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
            var raw = store().getItem(META_KEY);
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
        try { raw = store().getItem('ogarioSettings'); } catch (e) { return false; }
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
                var val = store().getItem(k);
                if (typeof val === 'string') out[k] = val;
            } catch (e) { }
        }
        return out;
    }

    /* #265 CRIT-SYNC-03 (#240 review PACC-R08): this device's account choices per profile place (lmMbProfileAcc,
     * engine/spect/mb-login.js) name its own profile list. A pushed list from another site is a foreign list: the
     * bindings change in the same storage transaction as the list, as the page's own pull does (settings-io.js
     * paccBeforePulledList -> lmMbPaccForeignText, whose rule this is: no visible place keeps its binding; a hidden
     * place, past the visible list, keeps its own while the visible count stays, since a push never carries the hidden
     * profiles). This frame runs no game engine, so that rule is applied here on the stored text. Returns the text to
     * store (null: removed), undefined: nothing to change, false: the bindings cannot be read (the list is not taken). */
    var PACC_KEY = 'lmMbProfileAcc', PACC_MAX = 108;
    function listCount(text: string | null): number {
        if (text === null) return 0;
        try { var a: unknown = JSON.parse(text); return Array.isArray(a) ? a.length : 0; } catch (e) { return 0; }
    }
    function paccForeignNext(oldList: string | null, newList: string): string | null | undefined | false {
        if (oldList === newList) return undefined;
        var text: string | null;
        try { text = store().getItem(PACC_KEY); } catch (e) { return false; }
        if (text === null) return undefined;
        var o: unknown = null;
        try { o = JSON.parse(text); } catch (e) { o = null; }
        var rec = isPlainRecord(o) ? o : null;
        /* a newer version than the page knows: never written over (PACC-R11) */
        if (rec && rec['v'] !== 1) return undefined;
        var before = listCount(oldList), b = rec ? rec['b'] : null, out: Record<string, unknown> = {}, n = 0;
        if (isPlainRecord(b) && before === listCount(newList)) {
            var br: Record<string, unknown> = b;
            Object.keys(br).forEach(function (k) {
                var v = br[k] as Record<string, unknown> | null, id = v ? v['id'] : null;
                var clean = !v || typeof v !== 'object' ? null : v['k'] === 'guest' ? { k: 'guest' } :
                    v['k'] === 'acc' && typeof id === 'string' && id.length <= 200 && /^[gf]:/.test(id) ? { k: 'acc', id: id } : null;
                if (clean && /^\d{1,3}$/.test(k) && +k >= before && +k < PACC_MAX) { out[String(+k)] = clean; n++; }
            });
        }
        var next = n ? JSON.stringify({ v: 1, b: out }) : null;
        return next === text ? undefined : next;
    }

    /** @param {Record<string, unknown>} data @param {number} updatedAt @param {string} srcOrigin */
    function writeSafePayload(data: Record<string, unknown>, updatedAt: number, srcOrigin: string) {
        if (!isPlainRecord(data)) return;
        if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt <= 0) return;
        /* #269: a section that does not fit (its shape, or the store's size limit) is refused alone and this site keeps
         * its own value; a coupled pair is refused together; a push over the document's size limit is not taken */
        var lim = typeof window !== 'undefined' && window.lmStore ? window.lmStore.limits : null;
        var refused: Record<string, boolean> = Object.create(null), total = 0, validCount = 0;
        for (var vi = 0; vi < SYNC_KEYS.length; vi++) {
            var vk = SYNC_KEYS[vi];
            if (SECRET_KEY_RE.test(vk)) continue;
            if (!Object.prototype.hasOwnProperty.call(data, vk)) continue;
            var pv = data[vk];
            if (typeof pv === 'string') total += pv.length;
            if (typeof pv !== 'string' || !syncValueUsable(vk, pv) || (lim && pv.length > lim.section)) refused[vk] = true;
        }
        if (lim && total > lim.doc) return;
        [['ogarioPlayerProfiles', 'ogarioSettings'], ['ogarioHotkeys', 'ogarioHotkeysKnown']].forEach(function (pair) {
            if (refused[pair[0]!] || refused[pair[1]!]) { refused[pair[0]!] = true; refused[pair[1]!] = true; }
        });
        var taken: Record<string, unknown> = {};
        for (var ti = 0; ti < SYNC_KEYS.length; ti++) {
            var tk = SYNC_KEYS[ti]!;
            if (SECRET_KEY_RE.test(tk) || refused[tk] || !Object.prototype.hasOwnProperty.call(data, tk)) continue;
            taken[tk] = data[tk];
            validCount++;
        }
        if (!validCount) return;
        data = taken;
        /* a key the storage refused: the revision stays, so the same push is taken again later
         * instead of being acknowledged as complete (#146 LM-ORG-02) */
        var failed = false;
        var handled: Record<string, boolean> = Object.create(null);
        var hotkeysWriteFailed = false;
        var hotkeysPresent = Object.prototype.hasOwnProperty.call(data, 'ogarioHotkeys');
        /* the values to store: the pushed keys, and with a pushed profile list the account bindings (null: removed) */
        var vals: Record<string, string | null> = Object.create(null);
        for (var di = 0; di < SYNC_KEYS.length; di++) if (Object.prototype.hasOwnProperty.call(data, SYNC_KEYS[di])) vals[SYNC_KEYS[di]] = data[SYNC_KEYS[di]] as string;
        var profilesPresent = Object.prototype.hasOwnProperty.call(data, 'ogarioPlayerProfiles');
        if (profilesPresent) {
            var oldList: string | null;
            try { oldList = store().getItem('ogarioPlayerProfiles'); } catch (eOl) { return; }
            var paccNext = paccForeignNext(oldList, data['ogarioPlayerProfiles'] as string);
            /* bindings that cannot be read: the list is not taken (the revision stays, the push comes again) */
            if (paccNext === false) return;
            if (paccNext !== undefined) vals[PACC_KEY] = paccNext;
        }
        /* Write a logically coupled domain pair atomically across storage failures (#146 RA-16-05, LM-ORG-04).
         * Returns false when either write fails after rolling back only values still owned by this attempt. */
        function writeCoupled(keys: string[]): boolean {
            /** @type {Array<{ k: string, prev: string | null, next: string | null }>} */
            var wrote: Array<{ k: string; prev: string | null; next: string | null }> = [];
            try {
                for (var ci = 0; ci < keys.length; ci++) {
                    var ck = keys[ci];
                    if (!(ck in vals)) continue;
                    var nextV = vals[ck]!;
                    var prevV = store().getItem(ck);
                    if (prevV !== nextV) {
                        if (nextV === null) store().removeItem(ck); else store().setItem(ck, nextV);
                        wrote.push({ k: ck, prev: prevV, next: nextV });
                    }
                }
                if (wrote.length && !kept()) throw new Error('Storage refused the pair');
                return true;
            } catch (eC) {
                for (var ri = wrote.length - 1; ri >= 0; ri--) {
                    var item = wrote[ri];
                    try {
                        if (store().getItem(item.k) === item.next) {
                            if (item.prev === null) store().removeItem(item.k);
                            else store().setItem(item.k, item.prev);
                        }
                    } catch (eRb) { }
                }
                return false;
            }
        }
        if (profilesPresent) {
            handled['ogarioPlayerProfiles'] = true;
            var withSettings = Object.prototype.hasOwnProperty.call(data, 'ogarioSettings');
            if (withSettings) handled['ogarioSettings'] = true;
            /* the bindings first, as the page's own pull does: no tab finds the old bindings with the new list */
            if (!writeCoupled(withSettings ? [PACC_KEY, 'ogarioPlayerProfiles', 'ogarioSettings'] : [PACC_KEY, 'ogarioPlayerProfiles'])) failed = true;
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
            try { store().setItem(k, v); }
            catch (e) { failed = true; if (k === 'ogarioHotkeys') hotkeysWriteFailed = true; }
        }
        /* bindings without their command list (an older sender): this site's list does not describe them */
        if (hotkeysPresent && !Object.prototype.hasOwnProperty.call(data, 'ogarioHotkeysKnown') && !hotkeysWriteFailed) {
            var bindingsStored = false;
            try { bindingsStored = store().getItem('ogarioHotkeys') === data['ogarioHotkeys']; } catch (eGet) { bindingsStored = false; }
            if (bindingsStored) {
                var hadKnown = false;
                try { hadKnown = store().getItem('ogarioHotkeysKnown') !== null; } catch (eHk) { hadKnown = true; }
                if (hadKnown) {
                    try { store().removeItem('ogarioHotkeysKnown'); } catch (eKn) { failed = true; }
                }
            }
        }
        /* a refused section: this site's revision stays (the push is not its state) */
        if (failed || !kept() || Object.keys(refused).length) return;
        try {
            store().setItem(META_KEY, JSON.stringify({ updatedAt: updatedAt, origin: srcOrigin }));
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
