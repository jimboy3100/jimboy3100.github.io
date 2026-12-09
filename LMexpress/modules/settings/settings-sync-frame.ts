// @ts-check
/* Legend Mod — Cross-domain settings sync iframe bridge.
 * Accepts postMessage requests only from trusted Legend Mod / Expanding Land origins
 * and reads/writes strictly non-secret settings keys in localStorage.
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
    var SECRET_KEY_RE = /webhook|token|secret|auth/i;

    /** @param {unknown} origin */
    function isAllowedOrigin(origin: unknown): boolean {
        return typeof origin === 'string' && ALLOWED_ORIGINS.indexOf(origin) >= 0;
    }

    function readUpdatedAt(): number {
        try {
            var raw = localStorage.getItem(META_KEY);
            if (!raw) return 0;
            var obj = JSON.parse(raw) as { updatedAt?: unknown };
            return typeof obj.updatedAt === 'number' && obj.updatedAt > 0 ? obj.updatedAt : 0;
        } catch (e) {
            return 0;
        }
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
        if (!data || typeof data !== 'object') return;
        /* a key the storage refused: the revision stays, so the same push is taken again later
         * instead of being acknowledged as complete (#146 LM-ORG-02) */
        var failed = false;
        for (var i = 0; i < SYNC_KEYS.length; i++) {
            var k = SYNC_KEYS[i];
            if (SECRET_KEY_RE.test(k)) continue;
            if (!Object.prototype.hasOwnProperty.call(data, k)) continue;
            var v = data[k];
            if (typeof v !== 'string') continue;
            try { localStorage.setItem(k, v); } catch (e) { failed = true; }
        }
        /* bindings without their command list (an older sender): this site's list does not describe them */
        if (typeof data.ogarioHotkeys === 'string' && typeof data.ogarioHotkeysKnown !== 'string') {
            try { localStorage.removeItem('ogarioHotkeysKnown'); } catch (eKn) { failed = true; }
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

        if (msg.type === 'pull') {
            srcWin.postMessage({
                ns: 'lm-sync',
                type: 'dump',
                origin: window.location.origin,
                updatedAt: readUpdatedAt(),
                payload: readSafePayload()
            }, ev.origin);
        } else if (msg.type === 'push') {
            var remoteAt = typeof msg.updatedAt === 'number' ? msg.updatedAt : 0;
            var localAt = readUpdatedAt();
            if (remoteAt > localAt && msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)) {
                writeSafePayload(msg.payload as Record<string, unknown>, remoteAt, ev.origin);
            }
            srcWin.postMessage({
                ns: 'lm-sync',
                type: 'ack',
                origin: window.location.origin,
                updatedAt: readUpdatedAt()
            }, ev.origin);
        }
    });

    if (window.parent && window.parent !== window) {
        for (var i = 0; i < ALLOWED_ORIGINS.length; i++) {
            var targetOrigin = ALLOWED_ORIGINS[i];
            if (targetOrigin === window.location.origin) continue;
            try {
                window.parent.postMessage({
                    ns: 'lm-sync',
                    type: 'ready',
                    origin: window.location.origin,
                    updatedAt: readUpdatedAt(),
                    payload: readSafePayload()
                }, targetOrigin);
            } catch (ePost) { }
        }
    }
})();
