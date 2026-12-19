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
    var META_KEY = '_lmSyncMeta';
    /* #269: the section rules (the JSON shapes, the secrets, the coupled pairs, the size limits) are the one copy of
     * utils/_namespace.js (window.lmStoreRules), which settings-sync.html loads first, as the page's settings-io.js uses
     * it; this frame keeps its own list of the sections it gives and takes (SYNC_KEYS) */
    function rules(): LmStoreRules {
        return window.lmStoreRules;
    }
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

    function readMetaObj(): Record<string, unknown> | null {
        try {
            var raw = store().getItem(META_KEY);
            if (!raw) return null;
            var obj: unknown = JSON.parse(raw);
            return isPlainRecord(obj) ? obj : null;
        } catch (e) { return null; }
    }

    function readUpdatedAt(): number {
        var obj = readMetaObj();
        if (!obj) return 0;
        return typeof obj['updatedAt'] === 'number' && Number.isFinite(obj['updatedAt']) && obj['updatedAt'] > 0 ? obj['updatedAt'] : 0;
    }

    function structFit(k: string, v: string | null): boolean {
        return typeof k === 'string' && k.length > 0 && k.length <= 80 && (v === null || typeof v === 'string');
    }

    function readV2Doc(raw: unknown): LmSyncStorageMeta | null {
        var sv2 = rules().syncV2;
        if (!sv2 || !isPlainRecord(raw) || raw['v'] !== 2 ||
            typeof raw['replica'] !== 'string' || !/^[a-f0-9]{32}$/.test(raw['replica'])) return null;
        var state = sv2.read(raw['state'], structFit);
        return state ? { v: 2, replica: raw['replica'], state: state } : null;
    }

    function readOwnV2(): LmSyncStorageMeta | null {
        try {
            var raw = store().getItem('_lmSyncV2');
            return raw ? readV2Doc(JSON.parse(raw)) : null;
        } catch (e) { return null; }
    }

    function readBridgeV2(): LmSyncStorageMeta | null {
        var obj = readMetaObj();
        return obj && obj['metaV2'] !== undefined ? readV2Doc(obj['metaV2']) : null;
    }

    /* a plain (legacy) push was stored over the raw sections after this site's own v2 stamps: those stamps no longer
     * describe the sections, so no v2 state is given or merged until this site's page stamps its own edits again */
    function legacyOverOwn(): boolean {
        var obj = readMetaObj();
        return !!obj && obj['legacy'] === true;
    }

    function convergedV2(): LmSyncStorageMeta | null {
        if (legacyOverOwn()) return null;
        var own = readOwnV2(), br = readBridgeV2(), sv2 = rules().syncV2;
        if (!own) return br;
        if (!br || !sv2) return own;
        var merged = sv2.merge(own.state, br.state, structFit);
        return merged ? { v: 2, replica: own.replica, state: merged.state } : own;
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
            if (rules().isSecret(k)) continue;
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
    function writeSafePayload(data: Record<string, unknown>, updatedAt: number, srcOrigin: string, metaV2?: LmSyncStorageMeta | null) {
        if (!isPlainRecord(data)) return;
        if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt) || updatedAt <= 0) return;
        /* #269: a section that does not fit (its shape, or the store's size limit) is refused alone and this site keeps
         * its own value; a coupled pair is refused together; a push over the document's size limit is not taken */
        var refused = rules().refused(data, SYNC_KEYS, typeof window !== 'undefined' && window.lmStore ? window.lmStore.limits : null), validCount = 0;
        if (!refused) return;
        var taken: Record<string, unknown> = {};
        for (var ti = 0; ti < SYNC_KEYS.length; ti++) {
            var tk = SYNC_KEYS[ti]!;
            if (refused[tk] || !Object.prototype.hasOwnProperty.call(data, tk)) continue;
            taken[tk] = data[tk];
            validCount++;
        }
        if (!validCount && !metaV2) return;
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
            if (rules().isSecret(k) || handled[k]) continue;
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
        var prevMeta: string | null = null;
        try { prevMeta = store().getItem(META_KEY); } catch (ePm0) { prevMeta = null; }
        try {
            var metaOut: Record<string, unknown> = { updatedAt: updatedAt, origin: srcOrigin };
            if (metaV2) metaOut['metaV2'] = metaV2;
            else if (readOwnV2()) metaOut['legacy'] = true;
            store().setItem(META_KEY, JSON.stringify(metaOut));
            if (!kept()) {
                if (prevMeta === null) store().removeItem(META_KEY);
                else store().setItem(META_KEY, prevMeta);
            }
        } catch (eMeta) { }
    }

    if (typeof window === 'undefined' || !window.addEventListener) return;

    window.addEventListener('message', function (ev: MessageEvent) {
        if (!isAllowedOrigin(ev.origin)) return;
        var msg = ev.data as { ns?: unknown; type?: unknown; updatedAt?: unknown; payload?: unknown; metaV2?: unknown } | null;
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
            var dumpV2 = convergedV2();
            var dumpMsg: Record<string, unknown> = {
                ns: 'lm-sync',
                type: 'dump',
                origin: window.location.origin,
                updatedAt: readUpdatedAt(),
                payload: readSafePayload()
            };
            if (dumpV2) dumpMsg['metaV2'] = dumpV2;
            srcWin.postMessage(dumpMsg, ev.origin);
        } else if (msg.type === 'push') {
            var remoteAt = typeof msg.updatedAt === 'number' && Number.isFinite(msg.updatedAt) ? msg.updatedAt : 0;
            var localAt = readUpdatedAt();
            if (hostOn) {
                if (msg.metaV2 !== undefined) {
                    var v2Push = readV2Doc(msg.metaV2);
                    var v2Ref = v2Push && isPlainRecord(msg.payload) ? rules().refused(msg.payload, SYNC_KEYS, typeof window !== 'undefined' && window.lmStore ? window.lmStore.limits : null) : null;
                    if (v2Push && v2Ref && !Object.keys(v2Ref).length) {
                        var stale = legacyOverOwn(), ownV2 = stale ? null : readOwnV2(), brV2 = readBridgeV2(), sv2 = rules().syncV2;
                        var nextState: LmSyncState | null = v2Push.state;
                        if (sv2 && brV2) {
                            var mb = sv2.merge(brV2.state, nextState, structFit);
                            nextState = mb ? mb.state : null;
                        }
                        if (nextState && sv2 && ownV2) {
                            if (!sv2.merge(ownV2.state, nextState, structFit)) nextState = null;
                        }
                        if (nextState) {
                            var mergedAt = remoteAt > localAt ? remoteAt : localAt > 0 ? localAt : 1;
                            var nextMetaV2: LmSyncStorageMeta = { v: 2, replica: ownV2 ? ownV2.replica : (readOwnV2() || v2Push).replica, state: nextState };
                            if (stale && remoteAt <= localAt) {
                                /* the stored sections are a newer plain push: an older v2 copy replaces nothing */
                            } else if (ownV2 || (remoteAt <= localAt && localAt > 0)) {
                                var prevMetaRaw: string | null = null;
                                try { prevMetaRaw = store().getItem(META_KEY); } catch (ePm) { prevMetaRaw = null; }
                                try {
                                    store().setItem(META_KEY, JSON.stringify({ updatedAt: mergedAt, origin: ev.origin, metaV2: nextMetaV2 }));
                                    if (!kept()) {
                                        if (prevMetaRaw === null) store().removeItem(META_KEY);
                                        else store().setItem(META_KEY, prevMetaRaw);
                                    }
                                } catch (eMetaV2) { }
                            } else {
                                writeSafePayload(msg.payload as Record<string, unknown>, mergedAt, ev.origin, nextMetaV2);
                            }
                        }
                    }
                } else if (remoteAt > localAt && isPlainRecord(msg.payload)) {
                    writeSafePayload(msg.payload as Record<string, unknown>, remoteAt, ev.origin);
                }
            }
            /* the revision held now: below the one pushed, the storage refused it (#210 SET-R17); off tells a
             * site with sync off (it stores nothing by choice) from one that could not store */
            var ackV2 = hostOn ? convergedV2() : null;
            var ackMsg: Record<string, unknown> = {
                ns: 'lm-sync',
                type: 'ack',
                origin: window.location.origin,
                updatedAt: hostOn ? readUpdatedAt() : 0,
                off: !hostOn
            };
            if (ackV2) ackMsg['metaV2'] = ackV2;
            srcWin.postMessage(ackMsg, ev.origin);
        }
    });

    if (window.parent && window.parent !== window) {
        var readyOn = hostSyncOn();
        var readyV2 = readyOn ? convergedV2() : null;
        for (var i = 0; i < ALLOWED_ORIGINS.length; i++) {
            var targetOrigin = ALLOWED_ORIGINS[i];
            if (targetOrigin === window.location.origin) continue;
            try {
                var readyMsg: Record<string, unknown> = {
                    ns: 'lm-sync',
                    type: 'ready',
                    origin: window.location.origin,
                    updatedAt: readyOn ? readUpdatedAt() : 0,
                    payload: readyOn ? readSafePayload() : {},
                    off: !readyOn
                };
                if (readyV2) readyMsg['metaV2'] = readyV2;
                window.parent.postMessage(readyMsg, targetOrigin);
            } catch (ePost) { }
        }
    }
})();
