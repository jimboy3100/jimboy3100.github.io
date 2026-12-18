// @ts-check
/* Legend Mod notification centre and sound mixer.
 *
 * Notification centre (option "notificationCentre", off by default): every toastr toast
 * (success / info / warning / error) is also kept, as plain text, in localStorage
 * 'lmNotifications' (last 200). A bell shows the unread count and opens a list that can be
 * filtered, marked read, cleared, and can stop the toasts of a category from showing (they
 * are still recorded). It opens from its bell (it has no hotkey).
 * While the option is off the toasts pass straight through and nothing is stored.
 *
 * Mixer: volume per channel (chat, commands, gameplay effects, notifications) times the master
 * volume (video skins: their own "Video skin sound level" slider times the master volume), all 1 by default (unchanged), and "audioDucking" (off by default):
 * a chat or alert sound that is really heard lowers the video skins while it plays. ogario.v4.js
 * asks LMNotifications.soundVolume / videoVolume where it plays a sound and reports the started
 * playback with duckPlayback (LMNotifications.play does both).
 */
(/** @param {Window} root */ function (root: typeof window) {
    'use strict';
    function ntNeed<T>(v: T | null | undefined): T { /* the checked non-null cast: a missing value throws, as the cast did */
        if (v == null) throw new TypeError('notifications: a needed value is not set');
        return v;
    }
    if (root._lmNotificationsLoaded) return;
    root._lmNotificationsLoaded = true;

    /** @typedef {{ id: number, t: number, ty: string, c: string, m: string }} NfItem  a kept toast (ty: its type, c: its category, m: its text) */
    /** @typedef {{ items: NfItem[], nextId: number }} NfState */
    /** @typedef {{ readId: number, muted: Record<string, true>, cat: string, type: string }} NfPrefs */
    /** @typedef {HTMLMediaElement & { _lmDuckL?: boolean }} NfAudio  a sound's element (_lmDuckL: its end listeners are on) */

    type NfItem = { id: number, t: number, ty: string, c: string, m: string };
    type NfState = { items: NfItem[], nextId: number, clearedId?: number | undefined };
    type NfPrefs = { readId: number, muted: Record<string, true>, cat: string, type: string };
    type NfAudio = HTMLMediaElement & { _lmDuckL?: boolean };
    var CATEGORIES = ['achievements', 'bests', 'party', 'replay', 'connection', 'settings', 'chat', 'other'];
    var TYPES = ['success', 'info', 'warning', 'error'];
    var STORE_KEY = 'lmNotifications';
    var PREFS_KEY = 'lmNotificationPrefs';
    var MAX_ITEMS = 200;
    var MAX_TEXT = 300;          /* characters kept per notification */
    var MAX_BYTES = 120000;      /* stored JSON is cut (oldest first) to stay under this */
    var MAX_SAFE_ID = Number.MAX_SAFE_INTEGER || 9007199254740991;
    var DUCK_MS = 1500;          /* how long the video skins stay lowered when the sound's length is unknown */
    var DUCK_MAX_MS = 10000;     /* at most, for a long sound */
    var DUCK_LEVEL = 0.3;        /* their volume meanwhile, as a fraction */
    /* channels whose sound lowers the video skins while "audioDucking" is on */
    /** @type {Record<string, number>} */
    var DUCK_CHANNELS: Record<string, number> = { chat: 1, commands: 1, notifications: 1 };
    /** @type {Record<string, string>} */
    var CHANNEL_KEYS: Record<string, string> = { chat: 'volChat', commands: 'volCommands', gameplay: 'volGameplay', notifications: 'volNotifications' };
    /* "[TAG]:" prefixes used by the toasts. SERVER (the generic prefix) and ERROR are not
     * listed: their text decides. */
    /** @type {Record<string, string>} */
    var TAGS: Record<string, string> = {
        'SETTINGS': 'settings', 'PRESET': 'settings', 'MULTIBOX': 'settings',
        'PARTY': 'party', 'TEAM': 'party', 'CLAN': 'party', 'INVITE': 'party',
        'CHAT': 'chat',
        'AUTH': 'connection', 'CONNECTION': 'connection', 'SERVERS': 'connection',
        'REPLAY': 'replay',
        'BADGE': 'achievements', 'ACHIEVEMENT': 'achievements', 'ACHIEVEMENTS': 'achievements',
        'BEST': 'bests', 'RECORD': 'bests'
    };
    /** @type {Array<[string, RegExp]>} */
    var CONTENT_RULES: Array<[string, RegExp]> = [
        ['achievements', /\bbadges?\b|achievement|\bunlocked\b/],
        ['bests', /personal best|new best|new record|record broken|\bbeat your (best|record)/],
        ['party', /invit|\bparty\b|\bclan\b|joined (your|the) team|team (invite|request)/],
        ['replay', /\breplays?\b/],
        ['connection', /disconnect|reconnect|connect|websocket|\bsocket\b|offline|\bping\b|timed out|timeout|login elsewhere|logged in from another/],
        ['settings', /setting|preset|import|export|\bprofile\b|restored|hotkey/]
    ];

    /* ── pure helpers (also used by developers/tests/notifications.js) ── */

    /** @param {string} s */
    function decodeEntities(s: string) {
        /** @type {Record<string, string>} */
        var named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
        return s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6}|#39);/gi, function (all: string, code: string) {
            var c = code.toLowerCase();
            if (named.hasOwnProperty(c)) return named[c];
            if (c.charAt(0) === '#') {
                var n = c.charAt(1) === 'x' ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
                /* no control characters, surrogates or values past Unicode */
                if (n >= 32 && n <= 0x10FFFF && !(n >= 0xD800 && n <= 0xDFFF) && n !== 127) {
                    try { return String.fromCodePoint(n); } catch (e) { }
                }
                return '';
            }
            return all;
        });
    }

    /* Toast HTML to plain text without parsing it as HTML (no DOM, so nothing in it can
     * load or run): script/style blocks and tags removed, entities decoded, spaces folded. */
    /** @param {unknown} html the toast text: a string, number or jQuery object (any: toastr callers pass any of them) @param {number} [max] */
    function stripHtml(html: unknown, max?: number) {
        if (html == null) return '';
        var s = typeof html === 'string' ? html : (typeof html === 'number' || typeof html === 'boolean') ? String(html) : '';
        if (!s && html && typeof (html as { text?: unknown }).text === 'function') {
            try { s = String((html as { text(): unknown }).text()); } catch (e) { s = ''; }
        }
        s = s.slice(0, 20000)
            .replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, ' ')
            .replace(/<!--[\s\S]*?-->/g, ' ')
            .replace(/<br\s*\/?>|<\/?(p|div|li|tr|td|h\d)\b[^>]*>/gi, ' ')
            .replace(/<\/?[a-z!\/?][^>]*>/gi, '')
            .replace(/</g, ' ');
        s = decodeEntities(s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
        max = max || MAX_TEXT;
        return s.length > max ? s.slice(0, max - 1) + '\u2026' : s;
    }

    /* Category of a toast: chat popups by their markup, then the "[TAG]:" prefix, then words. */
    /** @param {unknown} rawHtml @param {unknown} text */
    function detectCategory(rawHtml: unknown, text: unknown) {
        var raw = typeof rawHtml === 'string' ? rawHtml : '';
        if (/class\s*=\s*["']?(message|command)-(nick|text)\b/i.test(raw)) return 'chat';
        var t = String(text || '');
        var m = /^\s*\[([^\]\[]{1,24})\]\s*:?\s*/.exec(t);
        if (m) {
            var tag = m[1].trim().toUpperCase();
            if (TAGS.hasOwnProperty(tag)) return TAGS[tag];
            t = t.slice(m[0].length);
        }
        var low = t.toLowerCase();
        for (var i = 0; i < CONTENT_RULES.length; i++) {
            if (CONTENT_RULES[i][1].test(low)) return CONTENT_RULES[i][0];
        }
        return 'other';
    }

    /* the category a caller names in its toastr options (lmCategory, one of CATEGORIES): a toast whose
     * text is translated (the Daily Challenges unlock, #223) is filed by it and not by its words */
    /** @param {unknown} options a toastr call's third argument @returns {string} '' when none is named */
    function namedCategory(options: unknown): string {
        if (!options || typeof options !== 'object') return '';
        var c = (options as { lmCategory?: unknown }).lmCategory;
        return typeof c === 'string' && CATEGORIES.indexOf(c) >= 0 ? c : '';
    }

    /** @param {string} type @param {unknown} message @param {unknown} title @param {number} id @param {number} now @param {string} [cat] @returns {NfItem} */
    function makeItem(type: string, message: unknown, title: unknown, id: number, now: number, cat?: string): NfItem {
        var msg = stripHtml(message);
        var ttl = typeof title === 'string' ? stripHtml(title, 80) : '';
        var text = ttl && msg ? ttl + ': ' + msg : (ttl || msg);
        if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT - 1) + '\u2026';
        return {
            id: id,
            t: now,
            ty: TYPES.indexOf(type) >= 0 ? type : 'info',
            c: cat && CATEGORIES.indexOf(cat) >= 0 ? cat : detectCategory(typeof message === 'string' ? message : '', msg),
            m: text
        };
    }

    /* Stored list -> clean list: anything malformed is dropped, text re-capped, ids unique. */
    /** @param {unknown} arr @returns {NfItem[]} */
    function sanitizeItems(arr: unknown): NfItem[] {
        var out: NfItem[] = [], seen: Record<number, number> = {};
        if (!Array.isArray(arr)) return out;
        for (var i = 0; i < arr.length; i++) {
            var it: Partial<Record<keyof NfItem, unknown>> | null = arr[i];
            if (!it || typeof it !== 'object') continue;
            var id = Number(it.id), t = Number(it.t);
            if (!Number.isSafeInteger(id) || id < 1 || seen[id]) continue;
            if (!Number.isFinite(t) || t <= 0) continue;
            /* indexOf finds only the strings of TYPES and CATEGORIES */
            if (TYPES.indexOf(it.ty as string) < 0 || CATEGORIES.indexOf(it.c as string) < 0 || typeof it.m !== 'string') continue;
            seen[id] = 1;
            out.push({ id: id, t: t, ty: it.ty as string, c: it.c as string, m: it.m.length > MAX_TEXT ? it.m.slice(0, MAX_TEXT) : it.m });
        }
        out.sort(function (a, b) { return a.id - b.id; });
        if (out.length > MAX_ITEMS) out = out.slice(out.length - MAX_ITEMS);
        return out;
    }

    /* broken (#212): told stored text that is too long, not JSON or no object (it reads as empty) */
    /** @param {unknown} raw @returns {NfState} */
    function parseStore(raw: unknown, broken?: (text: string) => void): NfState {
        /** @type {NfState} */
        var state: NfState = { items: [], nextId: 1 };
        if (typeof raw !== 'string' || !raw) return state;
        if (raw.length > MAX_BYTES * 4) { if (broken) broken(raw); return state; }
        var o: { items?: unknown, nextId?: unknown } | null = null;
        try { o = JSON.parse(raw); } catch (e) { if (broken) broken(raw); return state; }
        if (!o || typeof o !== 'object') { if (broken) broken(raw); return state; }
        state.items = sanitizeItems(o.items);
        var last = state.items.length ? state.items[state.items.length - 1].id : 0;
        /* compared after flooring: a stored 7.5 after the id 7 gave the next record the id 7 again (#146 B60) */
        var n = Math.floor(Number(o.nextId));
        var okNext = Number.isSafeInteger(n) && n > last && (n < 9e15 || last >= 9e15 - 1);
        state.nextId = okNext ? n : last + 1;
        var cid = Math.floor(Number((o as { clearedId?: unknown }).clearedId));
        if (Number.isSafeInteger(cid) && cid > 0 && cid <= MAX_SAFE_ID) state.clearedId = cid;
        return state;
    }

    /** @param {NfState} st @param {NfPrefs | null} p @returns {boolean} */
    function compactIds(st: NfState, p: NfPrefs | null): boolean {
        if (st.nextId <= MAX_SAFE_ID && (!st.items.length || st.items[st.items.length - 1].id <= MAX_SAFE_ID)) return false;
        var readId = p ? p.readId : 0;
        var newReadId = 0;
        for (var i = 0; i < st.items.length; i++) {
            var newId = i + 1;
            if (st.items[i].id <= readId) newReadId = newId;
            st.items[i].id = newId;
        }
        st.nextId = st.items.length + 1;
        st.clearedId = 0;
        if (p) p.readId = newReadId;
        return true;
    }

    /* JSON for storage, oldest entries dropped until it fits maxBytes (characters). */
    /** @param {{ items?: NfItem[], nextId: number, clearedId?: number | undefined }} state @param {number} [maxBytes] */
    function serializeStore(state: { items?: NfItem[], nextId: number, clearedId?: number | undefined }, maxBytes?: number) {
        var items = (state.items || []).slice(-MAX_ITEMS);
        var limit = maxBytes || MAX_BYTES;
        var payload = function (arr: NfItem[]) {
            return state.clearedId && state.clearedId > 0
                ? JSON.stringify({ v: 1, nextId: state.nextId, clearedId: state.clearedId, items: arr })
                : JSON.stringify({ v: 1, nextId: state.nextId, items: arr });
        };
        var json = payload(items);
        while (json.length > limit && items.length) {
            items = items.slice(Math.max(1, Math.ceil(items.length / 10)));
            json = payload(items);
        }
        return json;
    }

    /** @param {unknown} raw @returns {NfPrefs} */
    function parsePrefs(raw: unknown, broken?: (text: string) => void): NfPrefs {
        /** @type {NfPrefs} */
        var p: NfPrefs = { readId: 0, muted: {}, cat: 'all', type: 'all' };
        /** @type {unknown} the JSON.parse result (stored data, checked below) */
        var o: unknown = null;
        try { o = typeof raw === 'string' && raw.length < 4000 ? JSON.parse(raw) : null; } catch (e) { o = null; }
        if (!o || typeof o !== 'object') { if (broken && typeof raw === 'string' && raw) broken(raw); return p; }
        var r = Number((o as Record<string, unknown>)['readId']);
        if (Number.isFinite(r) && r >= 0) p.readId = Math.floor(r);
        if ((o as Record<string, unknown>)['muted'] && typeof (o as Record<string, unknown>)['muted'] === 'object') {
            CATEGORIES.forEach(function (c) { if (((o as Record<string, unknown>)['muted'] as Record<string, unknown>)[c] === true) p.muted[c] = true; });
        }
        if ((o as Record<string, unknown>)['cat'] === 'all' || (CATEGORIES as readonly unknown[]).indexOf((o as Record<string, unknown>)['cat']) >= 0) p.cat = (o as Record<string, unknown>)['cat'] as string;
        if ((o as Record<string, unknown>)['type'] === 'all' || (TYPES as readonly unknown[]).indexOf((o as Record<string, unknown>)['type']) >= 0) p.type = (o as Record<string, unknown>)['type'] as string;
        return p;
    }

    /** @param {NfItem[]} items @param {number} readId */
    function unreadCount(items: NfItem[], readId: number) {
        var n = 0;
        for (var i = items.length - 1; i >= 0 && items[i].id > readId; i--) n++;
        return n;
    }

    /** @param {NfItem[]} items @param {string} [cat] @param {string} [type] */
    function filterItems(items: NfItem[], cat?: string, type?: string) {
        var out = [];
        for (var i = items.length - 1; i >= 0; i--) {
            var it = items[i];
            if (cat && cat !== 'all' && it.c !== cat) continue;
            if (type && type !== 'all' && it.ty !== type) continue;
            out.push(it);
        }
        return out; /* newest first */
    }

    /* a volume setting: a number 0..1, anything else counts as 1 (unchanged). One owner: _lmVol01
     * (engine/core/app/video-skins.js, a static core script that every page runs before
     * engine/core/loader/feature-loaders.js loads this file) */
    /** @type {(v: unknown) => number} */
    var vol: (v: unknown) => number = root._lmVol01;

    /* base volume x channel x master x ducking, kept inside 0..1 (media elements throw outside) */
    /** @param {unknown} base @param {unknown} channel @param {unknown} master @param {unknown} [duck] */
    function mixVolume(base: unknown, channel: unknown, master: unknown, duck?: unknown) {
        var b = Number(base);
        if (!Number.isFinite(b)) b = 0;
        var v = b * vol(channel) * vol(master) * (duck == null ? 1 : vol(duck));
        return v < 0 ? 0 : v > 1 ? 1 : v;
    }

    /* ── state ── */

    function settings() { return root.legendmod5 || root.defaultmapsettings || {}; }
    function enabled() { return !!settings().notificationCentre; }
    function storage() { try { return root.lmStore || root.localStorage || null; } catch (e) { return null; } }
    function now() { return Date.now(); }

    /* state, prefs: set by load(), which every user calls first (the casts below: after load()) */
    var state: NfState | null = null, prefs: NfPrefs | null = null, saveTimer: number | null = null;
    var dirtyMutes: Record<string, boolean> = {};
    var dirtyCat = false, dirtyType = false, dirtyRead = false;
    var pendingAdded: NfItem[] = [];
    var pendingClearedId = 0;
    var pendingReadLocalId = 0;

    function load() {
        if (state) return;
        var ls = storage(), raw = null, rawP = null;
        try { if (ls) { raw = ls.getItem(STORE_KEY); rawP = ls.getItem(PREFS_KEY); } } catch (e) { }
        /* #212: a stored list or preferences that read as empty are replaced by the next save: one bounded raw copy first */
        var U = root.lmUtil, keep = function (k: string) { return function (text: string) { if (U && typeof U.lsKeepBroken === 'function') U.lsKeepBroken(k, text); }; };
        state = parseStore(raw, keep(STORE_KEY));
        prefs = parsePrefs(rawP, keep(PREFS_KEY));
        compactIds(state, prefs);
        if (prefs.readId >= state.nextId) prefs.readId = state.nextId - 1;
        pendingAdded = [];
        pendingClearedId = 0;
        pendingReadLocalId = 0;
    }

    /** @param {string} key @param {string} value */
    function writeKey(key: string, value: string) {
        var ls = storage();
        if (!ls) return false;
        try { ls.setItem(key, value); return true; } catch (e) { return false; }
    }

    function writeHistory(key: string, value: string): 'ok' | 'quota' | 'failed' {
        var ls = storage();
        if (!ls) return 'failed';
        try {
            ls.setItem(key, value);
            return 'ok';
        } catch (e) {
            var name = e && typeof e === 'object' && 'name' in e ? (e as { name: unknown }).name : '';
            return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' ? 'quota' : 'failed';
        }
    }

    /* storage full or blocked: merge latest stored list + local delta so another tab's writes
     * or clears are never clobbered or assigned colliding IDs (#146 B56b), then write */
    function saveNow(clearing?: boolean) {
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
        if (!state) return;
        var ls = storage();
        var rawDisk: string | null = null, diskOk = false, didCompact = false;
        if (ls && typeof ls.getItem === 'function') {
            try { rawDisk = ls.getItem(STORE_KEY); diskOk = true; } catch (eDisk) { }
            if (diskOk && rawDisk !== null) {
                var disk = parseStore(rawDisk);
                var diskCompacted = false;
                if (disk.nextId > MAX_SAFE_ID || (disk.items.length && disk.items[disk.items.length - 1].id > MAX_SAFE_ID)) {
                    var rawDiskPrefs: string | null = null;
                    try { rawDiskPrefs = ls.getItem(PREFS_KEY); } catch (eDP) { }
                    var diskP = parsePrefs(rawDiskPrefs);
                    if (compactIds(disk, diskP)) didCompact = true;
                    diskCompacted = true;
                    if (prefs) {
                        var diskTop = disk.items.length ? disk.items[disk.items.length - 1].id : 0;
                        prefs.readId = pendingReadLocalId > 0 ? Math.max(diskP.readId, diskTop) : diskP.readId;
                    }
                }
                /* Clear (clearAll's save, the click itself) empties everything stored now, not only ids up
                 * to this tab's unsaved ones (#265 MED-NOTIF-CLEAR-ID) */
                var cleared = Math.max(disk.clearedId || 0, pendingClearedId, clearing && disk.items.length ? disk.items[disk.items.length - 1].id : 0);
                var merged: NfItem[] = [];
                for (var di = 0; di < disk.items.length; di++) {
                    if (disk.items[di].id > cleared) merged.push(disk.items[di]);
                }
                var baseLocalNext = Math.max(1, state.nextId - pendingAdded.length);
                var nextId = Math.max(diskCompacted ? 1 : disk.nextId, diskCompacted ? 1 : baseLocalNext, merged.length ? merged[merged.length - 1].id + 1 : 1);
                for (var pi = 0; pi < pendingAdded.length; pi++) {
                    var src = pendingAdded[pi];
                    var assignedId = nextId++;
                    merged.push({ id: assignedId, t: src.t, ty: src.ty, c: src.c, m: src.m });
                    if (src.id <= pendingReadLocalId && prefs && assignedId > prefs.readId) prefs.readId = assignedId;
                }
                if (merged.length > MAX_ITEMS) merged = merged.slice(merged.length - MAX_ITEMS);
                state = { items: merged, nextId: nextId, clearedId: cleared };
                if (compactIds(state, prefs)) didCompact = true;
                if (pendingClearedId > 0 && prefs) prefs.readId = state.nextId - 1;
                ui.changed();
            }
        }
        var payload = serializeStore(state);
        /* #212: a storage that refused the read of the stored list just now is not written: the list
         * here may lack items another tab (or the read refused at load) has, so they stay; the new
         * items wait for the next save */
        var wrote = diskOk || !ls || typeof ls.getItem !== 'function';
        /* the list here is the stored one (read just now, or no storage to read): only then does it bound
         * the read mark below (#265 CRIT-NOTIF-READMARK: a refused read kept an empty list) */
        var listKnown = wrote;
        if (wrote && payload !== rawDisk) {
            var historyResult = writeHistory(STORE_KEY, payload);
            wrote = historyResult === 'ok';
            if (!wrote && historyResult === 'quota') {
                var half = { nextId: state.nextId, clearedId: state.clearedId, items: state.items.slice(Math.floor(state.items.length / 2)) };
                if (writeHistory(STORE_KEY, serializeStore(half)) === 'ok') {
                    state.items = half.items;
                    wrote = true;
                }
            }
        }
        if (wrote) {
            pendingAdded = [];
            pendingClearedId = 0;
            pendingReadLocalId = 0;
        }
        var curPrefs = ntNeed(prefs);
        var rawDiskP: string | null = null, prefsDiskOk = !ls || typeof ls.getItem !== 'function';
        if (ls && typeof ls.getItem === 'function') {
            try { rawDiskP = ls.getItem(PREFS_KEY); prefsDiskOk = true; } catch (ePR) { prefsDiskOk = false; }
        }
        if (!prefsDiskOk) {
            return;
        }
        var mergedPrefs: NfPrefs = rawDiskP !== null ? parsePrefs(rawDiskP) : { readId: curPrefs.readId, muted: {}, cat: curPrefs.cat, type: curPrefs.type };
        if (rawDiskP === null) {
            CATEGORIES.forEach(function (c) { if (curPrefs.muted[c]) mergedPrefs.muted[c] = true; });
        } else {
            Object.keys(dirtyMutes).forEach(function (c) {
                if (dirtyMutes[c]) {
                    if (curPrefs.muted[c]) mergedPrefs.muted[c] = true;
                    else delete mergedPrefs.muted[c];
                }
            });
            if (dirtyCat) mergedPrefs.cat = curPrefs.cat;
            if (dirtyType) mergedPrefs.type = curPrefs.type;
            var maxValidId = listKnown ? Math.max(0, state.nextId - 1) : Infinity;
            if (didCompact) {
                mergedPrefs.readId = Math.min(maxValidId, curPrefs.readId);
            } else if (dirtyRead) {
                mergedPrefs.readId = Math.min(maxValidId, Math.max(mergedPrefs.readId, curPrefs.readId));
            } else {
                mergedPrefs.readId = Math.min(maxValidId, mergedPrefs.readId);
            }
        }
        prefs = mergedPrefs;
        try { ui.syncMutes(); } catch (eSync) { }
        var prefsPayload = JSON.stringify(prefs);
        if (rawDiskP === null || prefsPayload !== rawDiskP) {
            if (!writeKey(PREFS_KEY, prefsPayload)) return;
        }
        dirtyMutes = {};
        dirtyCat = false;
        dirtyType = false;
        if (wrote) dirtyRead = false;
    }

    /* The muted categories stored now into the running prefs: an import or a cloud download wrote
     * them (lmImportExtras, the muted field only) and the next save (the import's own toast, 1 s
     * later) would write the old ones back. The read mark and the list filter stay this device's. */
    function tryReloadPrefs(): boolean {
        load();
        var ls = storage();
        if (!ls || typeof ls.getItem !== 'function') {
            return false;
        }
        var raw: string | null = null;
        try {
            raw = ls.getItem(PREFS_KEY);
        } catch (e) {
            return false;
        }
        var recovered = parsePrefs(raw).muted;
        var curMuted = ntNeed(prefs).muted;
        Object.keys(dirtyMutes).forEach(function (c) {
            if (dirtyMutes[c]) {
                if (curMuted[c]) recovered[c] = true;
                else delete recovered[c];
            }
        });
        ntNeed(prefs).muted = recovered;
        return true;
    }

    /* toasts come in bursts: write once they settle */
    function saveSoon() {
        if (saveTimer) return;
        saveTimer = setTimeout(saveNow, 1000);
    }

    /** @param {string} type @param {unknown} message @param {unknown} [title] @param {unknown} [options] its lmCategory files it */
    function record(type: string, message: unknown, title?: unknown, options?: unknown) {
        load();
        compactIds(ntNeed(state), prefs);
        var it = makeItem(type, message, title, ntNeed(state).nextId, now(), namedCategory(options));
        if (!it.m) return null;
        ntNeed(state).nextId++;
        ntNeed(state).items.push(it);
        if (ntNeed(state).items.length > MAX_ITEMS) ntNeed(state).items.splice(0, ntNeed(state).items.length - MAX_ITEMS);
        pendingAdded.push({ id: it.id, t: it.t, ty: it.ty, c: it.c, m: it.m });
        if (pendingAdded.length > MAX_ITEMS) pendingAdded.shift();
        saveSoon();
        ui.changed();
        return it;
    }

    /* ── toastr wrapper ── */

    /* Streamer Mode (#195, ui/mini-scripts.js; owner decision 2026-12-12: hold only private notices).
     * A toast is private when its caller names it so in the toastr options, lmPrivate: one of
     * STREAMER_PRIVATE (chat lines and the chat's user lists, mentions, invites, server or room names
     * and codes, account names and e-mails, party tokens). While the mode is on a private toast is
     * held: kept in the Notification centre as any toast, not shown. Every other toast shows: game and
     * system notices ("Brewing started", respawn and connection warnings, the Multibox login notice
     * game2.mbAcc.*, errors). This list and the callers' lmPrivate decide, nothing reads the toast's
     * text. A private toast that is shown carries the class lm-private-toast, so the mode coming on
     * takes it off the screen (mini-scripts retireVisible; css/ogario.v3.css hides it meanwhile). */
    var STREAMER_PRIVATE: readonly LmToastPrivate[] = ['chat', 'mention', 'invite', 'server', 'account', 'party'];
    var PRIVATE_TOAST_CLASS = 'lm-private-toast';
    function streamerOn(): boolean {
        var s = root.LM && root.LM.ui && root.LM.ui.streamer;
        return !!(s && s.isActive());
    }
    /** @param {unknown} options a toastr call's third argument */
    function isPrivate(options: unknown): boolean {
        if (!options || typeof options !== 'object') return false;
        var k = (options as { lmPrivate?: unknown }).lmPrivate;
        return typeof k === 'string' && (STREAMER_PRIVATE as readonly string[]).indexOf(k) >= 0;
    }
    /* #266 FX-UI-07: a HUD box made (again) here: the bell, or the popups' container (toastr makes #toast-container
     * with a toast and removes it with the last one): a HUD layout that moves it measures it from now on (the HUD
     * editor's ResizeObserver; once per frame at most, nothing without an active layout) */
    function hudBoxMade(): void {
        var he = root.LMHudEditor;
        if (he && typeof he.refresh === 'function') { try { he.refresh(); } catch (e) { } }
    }
    /** @param {unknown} toast toastr's jQuery result (a toast was shown) @param {unknown} options */
    function markPrivate(toast: unknown, options: unknown): unknown {
        if (toast && isPrivate(options) && typeof (toast as { addClass?: unknown }).addClass === 'function') {
            try { (toast as { addClass(c: string): unknown }).addClass(PRIVATE_TOAST_CLASS); } catch (e) { }
        }
        hudBoxMade();
        return toast;
    }

    /** @param {(Record<string, unknown> & { _lmNotifWrapped?: boolean }) | null | undefined} t the toastr object */
    function wrapToastr(t: (Record<string, unknown> & { _lmNotifWrapped?: boolean }) | null | undefined) {
        if (!t || t._lmNotifWrapped) return false;
        TYPES.forEach(function (type) {
            var orig = t[type];
            if (typeof orig !== 'function') return;
            var wrapped = /** @this {unknown} @param {unknown} message @param {unknown} [title] @param {unknown} [options] */ function (this: unknown, message: unknown, title?: unknown, options?: unknown) {
                var it = null;
                if (enabled()) {
                    try { it = record(type, message, title, options); } catch (e) { it = null; }
                    /* a category the player muted: recorded, not shown. An empty jQuery set stands
                     * in for the toast so callers that chain on it (.css(...)) keep working. */
                    if (it && ntNeed(prefs).muted[it.c]) return root.jQuery ? root.jQuery() : undefined;
                }
                /* Streamer Mode (#195): a private toast is recorded as above, not shown */
                if (isPrivate(options) && streamerOn()) return root.jQuery ? root.jQuery() : undefined;
                return markPrivate((orig as (this: unknown, ...args: unknown[]) => unknown).apply(this, arguments as unknown as unknown[]), options);
            };
            (wrapped as typeof wrapped & { _lmOriginal?: unknown })._lmOriginal = orig;
            t[type] = wrapped;
        });
        try { Object.defineProperty(t, '_lmNotifWrapped', { value: true }); } catch (e) { t._lmNotifWrapped = true; }
        return true;
    }

    /* A toast that answers the player's own click (the chat box's Active / Muted users lists, the
     * mute he just set with its Unmute button): kept in the list like any other, but shown also
     * when its category is muted. With Other muted the Muted users list never showed, so nobody
     * could be unmuted. */
    /** @param {string} type @param {unknown} message @param {unknown} [title] @param {unknown} [options] */
    function showAlways(type: LmToastType, message: unknown, title?: unknown, options?: unknown) {
        var t = root.toastr;
        if (!t || TYPES.indexOf(type) < 0) return undefined;
        var show = t[type];
        if (typeof show !== 'function') return undefined;
        var fn = show._lmOriginal || show;
        if (fn !== show && enabled()) { try { record(type, message, title, options); } catch (e) { } }
        if (isPrivate(options) && streamerOn()) return root.jQuery ? root.jQuery() : undefined;
        return markPrivate(fn.apply(t, Array.prototype.slice.call(arguments, 1) as Parameters<LmToastrShow>), options);
    }

    /* ── mixer ── */

    var duckUntil = 0;

    /** @param {string} channel */
    function channelVolume(channel: string) {
        var s = settings();
        var key = CHANNEL_KEYS[channel];
        return mixVolume(1, key ? s[key] : 1, s.volMaster, 1);
    }

    function duckFactor() {
        return settings().audioDucking && now() < duckUntil ? DUCK_LEVEL : 1;
    }

    /** @param {number} base */
    function videoVolume(base: number) {
        var s = settings();
        /* base is the video skin sound level already (one volume slider for them, Settings > Skins) */
        return mixVolume(base, 1, s.volMaster, duckFactor());
    }

    /* Ducks of the sounds playing now, { a: audio element, until: ms }: the video skins stay low until
     * the latest deadline. Their 500 ms volume tick (lmVideoSkinRegistry in ogario.v4.js) keeps them
     * low until then and brings them back afterwards. */
    /** @type {{ a: NfAudio | null, until: number }[]} */
    var ducks: { a: NfAudio | null, until: number }[] = [];
    var duckPlaySeq = 0;
    var duckSeqMap = typeof WeakMap === 'function' ? new WeakMap<NfAudio, number>() : null;
    var duckGenMap = typeof WeakMap === 'function' ? new WeakMap<NfAudio, number>() : null;
    function duckRecompute() {
        var t = now(), max = 0;
        ducks = ducks.filter(function (d) { return d.until > t; });
        ducks.forEach(function (d) { if (d.until > max) max = d.until; });
        duckUntil = max;
    }
    /** @param {number} until @param {NfAudio | null} [audio] */
    function duck(until: number, audio?: NfAudio | null) {
        var wasDucked = now() < duckUntil;
        /* the same element played again: its new playback replaces the old one */
        ducks = ducks.filter(function (d) { return !audio || d.a !== audio; });
        ducks.push({ a: audio || null, until: until });
        duckRecompute();
        if (wasDucked || !(now() < duckUntil)) return;
        var players = root.videoSkinPlayer;
        if (!players) return;
        for (var k in players) {
            var v = players[k];
            if (!v || v.paused || !(v.volume > 0)) continue;
            try { v.volume = mixVolume(v.volume, 1, 1, DUCK_LEVEL); } catch (e) { }
        }
    }
    /* a sound ended, failed or was paused: its duck ends (others keep theirs) */
    /** @param {NfAudio} audio */
    function release(audio: NfAudio) {
        ducks = ducks.filter(function (d) { return d.a !== audio; });
        duckRecompute();
    }
    /** @param {NfAudio} audio */
    function listenEnd(audio: NfAudio) {
        if (audio._lmDuckL || typeof audio.addEventListener !== 'function') return;
        try { audio._lmDuckL = true; } catch (e) { return; }
        /* pause too: a paused sound is silent and kept the video skins low up to DUCK_MAX_MS (#146 B57).
         * A queued pause/ended/error seen after the same element restarted while actively playing
         * (paused === false && ended === false) belongs to the previous playback (#146 RA-15-05). */
        ['ended', 'error', 'pause'].forEach(function (n) {
            audio.addEventListener(n, function () {
                if (n === 'pause' && audio.paused === false) return;
                if (n === 'ended' && audio.paused === false && audio.ended === false && duckGenMap && (duckGenMap.get(audio) || 0) > 1) return;
                if (n === 'error' && audio.paused === false && audio.ended === false && !(audio as HTMLMediaElement).error && duckGenMap && (duckGenMap.get(audio) || 0) > 1) return;
                release(audio);
            });
        });
    }
    /* A chat / alert sound was started with audio.play() (p: its promise). Ducks only when it is
     * heard: volume above 0, not muted, and play() succeeded (a muted channel or a refused play,
     * e.g. no user gesture yet, must not lower the video). Lasts as long as the sound still plays
     * (DUCK_MS when its length is unknown, at most DUCK_MAX_MS), less when it ends or fails. */
    /** @param {NfAudio | null | undefined} audio @param {string} channel @param {Promise<void> | undefined} [p] */
    function duckPlayback(audio: NfAudio | null | undefined, channel: string, p?: Promise<void> | undefined) {
        if (!audio) return;
        var mySeq = ++duckPlaySeq;
        if (duckSeqMap) duckSeqMap.set(audio, mySeq);
        if (!settings().audioDucking || !DUCK_CHANNELS[channel] || audio.muted || !(+audio.volume > 0)) {
            release(audio);
            return;
        }
        var go = function () {
            if (duckSeqMap && duckSeqMap.get(audio) !== mySeq) return;
            if (!settings().audioDucking || audio.muted || !(+audio.volume > 0) || audio.paused === true || audio.ended === true) return;
            var d = +audio.duration, left = isFinite(d) && d > 0 ? (d - (+audio.currentTime || 0)) * 1000 : DUCK_MS;
            if (!(left > 0)) return;
            if (duckGenMap) duckGenMap.set(audio, (duckGenMap.get(audio) || 0) + 1);
            duck(now() + Math.min(left, DUCK_MAX_MS), audio);
            listenEnd(audio);
        };
        if (p && typeof p.then === 'function') p.then(go, function () { });
        /* old browsers: play() gives no promise, the element says whether it plays */
        else if (audio.paused === false) go();
    }

    /* volume for a sound of this channel (ducking: duckPlayback once it plays) */
    /** @param {string} channel */
    function soundVolume(channel: string) {
        return channelVolume(channel);
    }

    /* gain of one sound inside its channel (0..1, default 1): a quiet effect stays below the
     * channel volume, never above it, so the channel / master sliders and a muted channel still win */
    /** @param {unknown} g */
    function gainOf(g: unknown) {
        if (g == null) return 1;
        var n = Number(g);
        return Number.isFinite(n) ? (n < 0 ? 0 : n > 1 ? 1 : n) : 1;
    }

    /* for scripts: play an Audio element on a mixer channel; gain (optional, 0..1) lowers it inside
     * the channel (soundVolume(channel) x gain) */
    /** @param {NfAudio | null | undefined} audio @param {string} [channel] @param {unknown} [gain] */
    function play(audio: NfAudio | null | undefined, channel?: string, gain?: unknown) {
        if (!audio || typeof audio.play !== 'function') return;
        try {
            var ch = channel || 'notifications', v = soundVolume(ch) * gainOf(gain);
            /* #270 AUD-02: silent (Master, its channel or its gain at 0): nothing loads or starts, and the element is
             * left as it is (a playback of it on another channel goes on) */
            if (!(v > 0)) return;
            if (audio.volume !== v) audio.volume = v;
            audio.currentTime = 0;
            var p = audio.play();
            if (p && p.catch) p.catch(function () { });
            duckPlayback(audio, ch, p);
        } catch (e) { }
    }

    /* ── UI: bell + panel ── */

    /* texts: the settings keys of the language packs (developers/i18n/src/settings.json), the same
     * labels the menu shows */
    /** @type {Record<string, string>} */
    var CAT_KEYS: Record<string, string> = {
        achievements: 'lmNotifCatAchievements', bests: 'lmNotifCatBests', party: 'lmNotifCatParty', replay: 'lmNotifCatReplay',
        connection: 'lmNotifCatConnection', settings: 'lmNotifCatSettings', chat: 'lmNotifCatChat', other: 'lmNotifCatOther'
    };
    /** @type {Record<string, string>} */
    var TYPE_KEYS: Record<string, string> = { success: 'lmNotifTypeSuccess', info: 'lmNotifTypeInfo', warning: 'lmNotifTypeWarning', error: 'lmNotifTypeError' };
    /** @type {Record<string, string>} */
    var TYPE_COLORS: Record<string, string> = { success: '#51a351', info: '#2f96b4', warning: '#f89406', error: '#bd362f' };

    /** @param {string} key */
    function L(key: string) { return typeof root.lmT === 'function' ? root.lmT('settings.' + key) : key; }
    /** @param {string} c */
    function catLabel(c: string) { return L(CAT_KEYS[c] || CAT_KEYS['other']); }
    /** @param {string} ty */
    function typeLabel(ty: string) { return L(TYPE_KEYS[ty] || TYPE_KEYS['info']); }

    var CSS = '' +
        /* HUD scale (Theme > HUD): the bell is placed from its measured size */
        '#lm-notif-bell{position:fixed;z-index:99;width:calc(32px * var(--lm-hud-scale,1));height:calc(32px * var(--lm-hud-scale,1));padding:0;margin:0;border:0;border-radius:50%;' +
        'background:var(--lm-hud-bg,rgba(0,0,0,.55));color:var(--lm-hud-tc,#fff);font-size:calc(17px * var(--lm-hud-scale,1));line-height:calc(32px * var(--lm-hud-scale,1));text-align:center;cursor:pointer;' +
        'touch-action:manipulation;-webkit-tap-highlight-color:transparent;box-shadow:0 0 0 1px rgba(255,255,255,.18)}' +
        '#lm-notif-bell:hover,#lm-notif-bell:focus-visible{background:rgba(0,0,0,.75);outline:none;box-shadow:0 0 0 2px rgba(255,255,255,.45)}' +
        '#lm-notif-bell .lmn-count{position:absolute;top:-4px;right:-6px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;' +
        'background:#d9213a;color:#fff;font-weight:700;font-size:10px;line-height:16px;font-family:inherit;box-sizing:border-box}' +
        '#lm-notif-panel{position:fixed;z-index:100001;top:8px;left:50%;transform:translateX(-50%);width:400px;max-width:calc(100vw - 16px);' +
        'max-height:calc(100vh - 16px);display:flex;flex-direction:column;box-sizing:border-box;background:var(--lm-w-bg,var(--lm-pc,#12141a));color:var(--lm-tc,#eee);overflow:hidden;' +
        'border:1px solid var(--lm-pc2,rgba(255,255,255,.15));border-top:3px solid var(--lm-mc,rgba(255,255,255,.15));border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);font-size:var(--lm-w-fs,13px);font-weight:400;line-height:1.35;font-family:inherit}' +
        '#lm-notif-panel .lmn-head,#lm-notif-panel .lmn-bar{display:flex;align-items:center;gap:6px;padding:6px 8px;flex-wrap:wrap}' +
        '#lm-notif-panel .lmn-head{padding:var(--lm-w-hpad,6px 8px);border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,.1));background:var(--lm-w-head,linear-gradient(180deg,var(--lm-pc2,transparent) 0%,var(--lm-pc,transparent) 100%))}' +
        '#lm-notif-panel .lmn-title{font-size:var(--lm-w-title,13px);font-weight:700;flex:1;white-space:nowrap;color:var(--lm-mc,inherit);text-transform:uppercase;letter-spacing:1px}' +
        '#lm-notif-panel button,#lm-notif-panel select{background:var(--lm-w-btn,rgba(255,255,255,.05));color:var(--lm-tc,#eee);border:1px solid var(--lm-pc2,rgba(255,255,255,.2));' +
        'border-radius:var(--lm-radius-s,4px);padding:3px 8px;min-height:var(--lm-w-ctl,30px);font:inherit;cursor:pointer;touch-action:manipulation}' +
        '#lm-notif-panel select{background:var(--lm-w-field,rgba(0,0,0,.25))}' +
        '#lm-notif-panel button:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.12))}' +
        '#lm-notif-panel .lmn-close{min-width:var(--lm-w-x,32px);min-height:var(--lm-w-x,30px);font-size:18px;line-height:1;padding:2px 6px;color:var(--lm-tc2,#eee);border-color:transparent}' +
        /* on a short screen (a 915x412 phone) the switches scroll inside their box: the box kept its full
         * height, so the list below it was pushed out of the panel and the last switch was cut off */
        '#lm-notif-panel .lmn-mutes{padding:4px 10px 8px;border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,.1));flex:0 1 auto;min-height:48px;overflow-y:auto;-webkit-overflow-scrolling:touch}' +
        '#lm-notif-panel .lmn-mutes label{display:inline-flex;align-items:center;gap:4px;margin:3px 12px 3px 0;font-weight:400;cursor:pointer}' +
        '#lm-notif-panel .lmn-note{padding:6px 10px;color:#f8c56a}' +
        '#lm-notif-panel .lmn-list{list-style:none;margin:0;padding:0;overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1;min-height:60px}' +
        '#lm-notif-panel .lmn-list li{padding:6px 12px;border-top:1px solid var(--lm-w-sep,rgba(255,255,255,.06));border-left:3px solid transparent;word-wrap:break-word;overflow-wrap:anywhere}' +
        '#lm-notif-panel .lmn-list li.lmn-unread{background:rgba(255,255,255,.05)}' +
        '#lm-notif-panel .lmn-meta{font-size:var(--lm-w-fs-s,11px);color:var(--lm-tc2,rgba(238,238,238,.65));margin-bottom:2px}' +
        '#lm-notif-panel .lmn-empty{padding:16px 10px;text-align:center;color:var(--lm-tc2,rgba(238,238,238,.6))}';

    /** @typedef {{ bell: HTMLButtonElement | null, count: HTMLSpanElement | null, panel: (HTMLDivElement & { _lmEsc?: boolean }) | null,
     *   list: HTMLElement | null, timer: null, placedAt: { x: number, y: number, w: number, h: number, free: boolean } | null,
     *   muteBoxes?: Record<string, HTMLInputElement>, note?: HTMLElement,
     *   changed(): void, css(): void, sync(): void, updateCount(): void, place(): void, build(): void, renderList(): void,
     *   open(): void, close(): void, expanded(on: boolean): void, toggle(): void, syncMutes(): void, relabel(): void }} NfUi  the bell and its panel */
    /** @type {NfUi} */
    type NfUi = { bell: HTMLButtonElement | null, count: HTMLSpanElement | null, panel: (HTMLDivElement & { _lmEsc?: boolean }) | null,
  list: HTMLElement | null, timer: null, placedAt: { x: number, y: number, w: number, h: number, free: boolean } | null,
  muteBoxes?: Record<string, HTMLInputElement>, note?: HTMLElement,
  changed(): void, css(): void, sync(): void, updateCount(): void, place(): void, build(): void, renderList(): void,
  open(): void, close(): void, expanded(on: boolean): void, toggle(): void, syncMutes(): void, relabel(): void };
    var ui: NfUi = {
        bell: null,
        count: null,
        panel: null,
        list: null,
        timer: null,
        placedAt: null,

        changed: function () {
            this.updateCount();
            if (this.panel && this.panel.style.display !== 'none') this.renderList();
        },

        css: function () {
            var d = root.document;
            /* the shared window look (LMexpress.js) */
            if (typeof root.lmUiKit === 'function') root.lmUiKit();
            if (!d || d.getElementById('lm-notif-css')) return;
            var st = d.createElement('style');
            st.id = 'lm-notif-css';
            st.textContent = CSS;
            (d.head || d.body).appendChild(st);
        },

        /* bell shown while the option is on, removed while it is off */
        sync: function () {
            var d = root.document;
            if (!d || !d.body) return;
            if (!enabled()) {
                if (this.bell) {
                    this.bell.parentNode && this.bell.parentNode.removeChild(this.bell); this.bell = null; this.count = null;
                    /* turned off: its open panel closes with the bell (#265 MED-NOTIF-DISABLE-PANEL) */
                    if (this.panel && this.panel.style.display !== 'none') this.close();
                }
                return;
            }
            if (!this.bell) {
                this.css();
                var b = d.createElement('button');
                b.id = 'lm-notif-bell';
                b.type = 'button';
                b.textContent = '\uD83D\uDD14';
                var c = d.createElement('span');
                c.className = 'lmn-count';
                c.style.display = 'none';
                b.appendChild(c);
                b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); ui.toggle(); });
                /* a tap on the bell must not also reach the game (split / feed) */
                ['mousedown', 'pointerdown', 'touchstart'].forEach(function (n) {
                    b.addEventListener(n, function (ev) { ev.stopPropagation(); }, { passive: true });
                });
                d.body.appendChild(b);
                hudBoxMade();
                this.bell = b;
                this.count = c;
                this.expanded(!!this.panel && this.panel.style.display !== 'none');
                this.placedAt = null;
                this.updateCount();
            }
            this.place();
        },

        updateCount: function () {
            if (!this.bell) return;
            load();
            var n = unreadCount(ntNeed(state).items, ntNeed(prefs).readId);
            ntNeed(this.count).style.display = n ? '' : 'none';
            ntNeed(this.count).textContent = n > 99 ? '99+' : String(n);
            var title = L('lmNotifTitle') + (n ? ' (' + n + ')' : '');
            this.bell.title = title;
            this.bell.setAttribute('aria-label', title);
        },

        /* Places the bell where it covers nothing: every visible element on screen is avoided
         * (HUD, minimap, leaderboard, chat, the phone buttons). Spots along the top edge first,
         * then the sides, then the bottom; it stays put while its spot is still free. */
        place: function () {
            var b = this.bell, d = root.document;
            if (!b) return;
            var w = root.innerWidth || d.documentElement.clientWidth, h = root.innerHeight || d.documentElement.clientHeight;
            /* its drawn size: 32 px times the HUD scale (#lm-notif-bell) */
            var size = Math.max(b.offsetWidth || 0, b.offsetHeight || 0) || 32;
            var pick = pickSpot(w, h, size, avoidRects(), this.placedAt);
            if (!pick) return;
            b.style.left = pick.x + 'px';
            b.style.top = pick.y + 'px';
            this.placedAt = { x: pick.x, y: pick.y, w: w, h: h, free: pick.free };
        },

        build: function () {
            var d = root.document;
            this.css();
            var p: HTMLDivElement & { _lmEsc?: boolean } = d.createElement('div');
            p.id = 'lm-notif-panel';
            p.classList.add('lm-modal-container', 'lm-w');
            p.setAttribute('role', 'dialog');
            p.setAttribute('aria-label', L('lmNotifTitle'));
            /* Arabic reads right to left (the panel, not the game) */
            try { if (root.LMi18n && root.LMi18n.dir) p.setAttribute('dir', root.LMi18n.dir()); } catch (e) { }
            p.style.display = 'none';

            var head = el('div', 'lmn-head');
            head.appendChild(el('span', 'lmn-title', L('lmNotifTitle')));
            head.appendChild(btn(L('lmNotifMarkRead'), function () { markAllRead(); }));
            head.appendChild(btn(L('lmNotifClear'), function () { clearAll(); }));
            var close = btn('\u00d7', function () { ui.close(); });
            close.className = 'lmn-close';
            close.title = L('close');
            close.setAttribute('aria-label', L('close'));
            head.appendChild(close);
            p.appendChild(head);

            var bar = el('div', 'lmn-bar');
            var cat = d.createElement('select');
            cat.className = 'lmn-cat';
            cat.setAttribute('aria-label', L('lmNotifCategory'));
            addOpt(cat, 'all', L('lmNotifAllCats'));
            CATEGORIES.forEach(function (c) { addOpt(cat, c, catLabel(c)); });
            cat.value = ntNeed(prefs).cat;
            cat.addEventListener('change', function () { ntNeed(prefs).cat = cat.value; dirtyCat = true; saveSoon(); ui.renderList(); });
            var type = d.createElement('select');
            type.className = 'lmn-type';
            type.setAttribute('aria-label', L('lmNotifType'));
            addOpt(type, 'all', L('lmNotifAllTypes'));
            TYPES.forEach(function (t) { addOpt(type, t, typeLabel(t)); });
            type.value = ntNeed(prefs).type;
            type.addEventListener('change', function () { ntNeed(prefs).type = type.value; dirtyType = true; saveSoon(); ui.renderList(); });
            var mutesBtn = btn(L('lmNotifMutesBtn'), function () {
                mutes.style.display = mutes.style.display === 'none' ? '' : 'none';
            });
            mutesBtn.title = L('lmNotifMutesTitle');
            bar.appendChild(cat);
            bar.appendChild(type);
            bar.appendChild(mutesBtn);
            p.appendChild(bar);

            var mutes = el('div', 'lmn-mutes');
            mutes.style.display = 'none';
            mutes.appendChild(el('div', 'lmn-meta', L('lmNotifMutesTitle')));
            var boxes = this.muteBoxes = /** @type {Record<string, HTMLInputElement>} */ (({}) as Record<string, HTMLInputElement>);
            CATEGORIES.forEach(function (c) {
                var lab = d.createElement('label');
                var cb = d.createElement('input');
                cb.type = 'checkbox';
                cb.checked = !!ntNeed(prefs).muted[c];
                boxes[c] = cb;
                cb.addEventListener('change', function () {
                    if (cb.checked) ntNeed(prefs).muted[c] = true; else delete ntNeed(prefs).muted[c];
                    dirtyMutes[c] = true;
                    saveNow();
                });
                lab.appendChild(cb);
                lab.appendChild(d.createTextNode(catLabel(c)));
                mutes.appendChild(lab);
            });
            p.appendChild(mutes);

            this.note = el('div', 'lmn-note', L('lmNotifOffNote'));
            p.appendChild(this.note);
            this.list = el('ul', 'lmn-list');
            p.appendChild(this.list);

            /* keys typed in the panel (selects) and wheel / taps on it are not game input */
            ['keydown', 'keyup', 'wheel', 'mousedown', 'pointerdown', 'touchstart', 'contextmenu'].forEach(function (n) {
                p.addEventListener(n, function (ev) { ev.stopPropagation(); }, { passive: n === 'wheel' || n === 'touchstart' });
            });
            /* Esc closes it wherever the focus is (after a tap on the bell the focus is on the bell,
             * and Esc opened the menu with the panel still open); only the window in front closes */
            p._lmEsc = true;
            d.body.appendChild(p);
            this.panel = p;
        },

        renderList: function () {
            var d = root.document, list = this.list;
            if (!list) return;
            while (list.firstChild) list.removeChild(list.firstChild);
            ntNeed(this.note).style.display = enabled() ? 'none' : '';
            var items = filterItems(ntNeed(state).items, ntNeed(prefs).cat, ntNeed(prefs).type);
            if (!items.length) {
                list.appendChild(el('li', 'lmn-empty', L('lmNotifEmpty')));
                return;
            }
            var frag = d.createDocumentFragment();
            items.forEach(function (it) {
                var li = d.createElement('li');
                if (it.id > ntNeed(prefs).readId) li.className = 'lmn-unread';
                li.style.borderLeftColor = TYPE_COLORS[it.ty] || '#888';
                li.appendChild(el('div', 'lmn-meta', fmtTime(it.t) + ' \u00b7 ' + typeLabel(it.ty) + ' \u00b7 ' + catLabel(it.c)));
                li.appendChild(el('div', 'lmn-text', it.m)); /* textContent: stored text is never HTML */
                frag.appendChild(li);
            });
            list.appendChild(frag);
        },

        open: function () {
            if (!root.document || !root.document.body) return;
            load();
            if (!this.panel) this.build();
            /** @type {HTMLDivElement} */ ((this.panel) as HTMLDivElement).style.display = '';
            this.renderList();
            var wc = winCtl();
            if (wc) wc.opened();
            this.expanded(true);
        },
        close: function () {
            if (this.panel) this.panel.style.display = 'none';
            if (escCtl) escCtl.closed();
            this.expanded(false);
            saveNow();
        },
        /* #253 UI5-12: the bell says whether its panel is open and which panel it opens */
        expanded: function (on: boolean) {
            if (!this.bell) return;
            this.bell.setAttribute('aria-expanded', on ? 'true' : 'false');
            this.bell.setAttribute('aria-controls', 'lm-notif-panel');
        },
        toggle: function () {
            if (this.panel && this.panel.style.display !== 'none') this.close(); else this.open();
        },
        /* the mute boxes follow a change made from outside the panel (LMNotifications.setMuted) */
        syncMutes: function () {
            var boxes = this.panel && this.muteBoxes;
            if (boxes) CATEGORIES.forEach(function (c) { if (ntNeed(boxes)[c]) ntNeed(boxes)[c].checked = !!ntNeed(prefs).muted[c]; });
            /* #276 A4-HUD-13: and the category / type filters another tab chose (saveNow adopts them): the selects show the
             * filter the list uses, the list follows once when one changed */
            var pn = this.panel, changed = false;
            if (pn && typeof pn.querySelector === 'function') {
                var cs = pn.querySelector('.lmn-cat') as HTMLSelectElement | null, ts = pn.querySelector('.lmn-type') as HTMLSelectElement | null;
                if (cs && cs.value !== ntNeed(prefs).cat) { cs.value = ntNeed(prefs).cat; changed = true; }
                if (ts && ts.value !== ntNeed(prefs).type) { ts.value = ntNeed(prefs).type; changed = true; }
            }
            if (changed && pn && pn.style.display !== 'none') this.renderList();
        },
        /* another language: the panel is built again (open again if it was open), the bell retitled */
        relabel: function () {
            if (this.panel) {
                var wasOpen = this.panel.style.display !== 'none';
                if (this.panel.parentNode) this.panel.parentNode.removeChild(this.panel);
                this.panel = null;
                this.list = null;
                if (wasOpen) this.open();
            }
            this.updateCount();
        }
    };

    /* the Hotkeys window's "Close window" key (#233) closes the panel when it is the window in front: the shared
     * window controller (LM.ui.windowControl, modal-chrome.js); #253 UI5-12: the focus goes back to the bell */
    var escCtl: LmWindowControlApi | null = null;
    function winCtl(): LmWindowControlApi | null {
        var u = root.LM && root.LM.ui;
        if (!escCtl && u && u.windowControl) escCtl = u.windowControl({
            root: function () { return ui.panel; },
            close: function () {
                ui.close();
                if (ui.bell && ui.bell.isConnected) { try { ui.bell.focus({ preventScroll: true }); } catch (e) { } }
            }
        });
        return escCtl;
    }
    var el = function <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, text?: string | null): HTMLElementTagNameMap[K] {
        /* the one element builder, LM.ui.el (theme/ui-kit.js), looked up when called (this file can load first) */
        return ntNeed(ntNeed(root.LM && root.LM.ui).el)(tag, null, text, cls ? { 'class': cls } : undefined); /* cls: its class */
    };
    /** @param {string} text @param {() => void} fn */
    function btn(text: string, fn: () => void) {
        var b = el('button', null, text);
        b.type = 'button';
        b.addEventListener('click', function (ev) { ev.preventDefault(); fn(); });
        return b;
    }
    /** @param {HTMLSelectElement} sel @param {string} value @param {string} text */
    function addOpt(sel: HTMLSelectElement, value: string, text: string) {
        var o = root.document.createElement('option');
        o.value = value;
        o.textContent = text;
        sel.appendChild(o);
    }
    var pad2 = root.lmUtil.pad2; /* utils/_namespace.js: first on every page, before the feature scripts */
    /** @param {number} t */
    function fmtTime(t: number) {
        var dt = new Date(t), today = new Date();
        var hm = pad2(dt.getHours()) + ':' + pad2(dt.getMinutes()) + ':' + pad2(dt.getSeconds());
        if (dt.toDateString() === today.toDateString()) return hm;
        return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()) + ' ' + hm;
    }

    /* the bell's spots: along the top edge (outwards from just right of the centre, where the
     * target HUD is not), then the right and left edges, then the bottom */
    /** @param {number} w @param {number} h @param {number} size @returns {number[][]} */
    function candidateSpots(w: number, h: number, size: number): number[][] {
        var m = 8, step = 36, out = [], xs = [], i;
        var maxX = Math.max(m, w - size - m), maxY = Math.max(m, h - size - m);
        for (var x = m; x <= maxX; x += step) xs.push(x);
        var pref = w * 0.5 + 150;
        xs.sort(function (a, b) { return Math.abs(a - pref) - Math.abs(b - pref); });
        for (i = 0; i < xs.length; i++) out.push([xs[i], m]);
        for (var y = m + step; y <= maxY; y += step) out.push([maxX, y]);
        for (y = m + step; y <= maxY; y += step) out.push([m, y]);
        for (i = 0; i < xs.length; i++) out.push([xs[i], maxY]);
        return out;
    }
    /* The bell's place (ui.place): null while the spot it has stays good (same screen, still free,
     * and still on the screen at the bell's present size: #146 LM-C10, a bell grown by the HUD
     * scale kept a spot that ran past the edge), else the first free spot. The 36px steps of
     * candidateSpots can miss a gap between two things (#146 LM-C11): before giving up, the spots
     * of each edge right beside every thing are tried (at most 200 things, 8 spots each). With no
     * free spot at all it takes the first one, as before. */
    /**
     * @param {number} w @param {number} h @param {number} size
     * @param {{ left: number, top: number, right: number, bottom: number }[]} rects
     * @param {{ x: number, y: number, w: number, h: number } | null} prev
     */
    function pickSpot(w: number, h: number, size: number, rects: { left: number, top: number, right: number, bottom: number }[],
        prev: { x: number, y: number, w: number, h: number } | null): { x: number, y: number, free: boolean } | null {
        var m = 8, gap = 6, i, j;
        var maxX = Math.max(m, w - size - m), maxY = Math.max(m, h - size - m);
        var free = /** @param {number} x @param {number} y */ function (x: number, y: number) {
            for (var k = 0; k < rects.length; k++) {
                var r = rects[k];
                if (x < r.right + gap && x + size > r.left - gap && y < r.bottom + gap && y + size > r.top - gap) return false;
            }
            return true;
        };
        if (prev && prev.w === w && prev.h === h && prev.x <= maxX && prev.y <= maxY && free(prev.x, prev.y)) return null;
        var spots = candidateSpots(w, h, size);
        for (i = 0; i < spots.length; i++) {
            if (free(spots[i][0], spots[i][1])) return { x: spots[i][0], y: spots[i][1], free: true };
        }
        var top: number[][] = [], right: number[][] = [], left: number[][] = [], bottom: number[][] = [];
        for (i = 0; i < rects.length && i < 200; i++) {
            var q = rects[i], xs = [Math.ceil(q.right + gap), Math.floor(q.left - gap - size)], ys = [Math.ceil(q.bottom + gap), Math.floor(q.top - gap - size)];
            for (j = 0; j < 2; j++) {
                if (xs[j] >= m && xs[j] <= maxX) { top.push([xs[j], m]); bottom.push([xs[j], maxY]); }
                if (ys[j] >= m && ys[j] <= maxY) { right.push([maxX, ys[j]]); left.push([m, ys[j]]); }
            }
        }
        var edge = top.concat(right, left, bottom);
        for (i = 0; i < edge.length; i++) {
            if (free(edge[i][0], edge[i][1])) return { x: edge[i][0], y: edge[i][1], free: true };
        }
        return { x: spots[0][0], y: spots[0][1], free: false };
    }

    /* Rectangles of the visible things on screen. Big containers (the canvas, full screen
     * wrappers) are looked into instead of avoided. Left out: toasts (they come and go) and
     * the main menu (it covers the bell anyway; avoiding it made the bell jump on every
     * menu open / close). */
    /** @type {Record<string, number>} */
    var SKIP_IDS: Record<string, number> = { 'lm-notif-bell': 1, 'lm-notif-panel': 1, 'toast-container': 1, 'overlays': 1 };
    /* nothing to see: no children, no text, no background or border (the font preload line
     * "&nbsp;" spans the whole top edge) */
    /** @type {Record<string, number>} */
    var REPLACED: Record<string, number> = { IMG: 1, CANVAS: 1, VIDEO: 1, INPUT: 1, BUTTON: 1, SELECT: 1, TEXTAREA: 1, IFRAME: 1, svg: 1, SVG: 1, OBJECT: 1, EMBED: 1 };
    /** @param {Element} c @param {CSSStyleDeclaration} cs */
    function looksEmpty(c: Element, cs: CSSStyleDeclaration) {
        if (c.children.length || REPLACED[c.tagName]) return false;
        if (String(c.textContent || '').trim()) return false;
        var bg = cs.backgroundColor;
        if (bg && bg !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(bg)) return false;
        if (cs.backgroundImage && cs.backgroundImage !== 'none') return false;
        if (parseFloat(cs.borderTopWidth) || parseFloat(cs.borderBottomWidth) || parseFloat(cs.borderLeftWidth) || parseFloat(cs.borderRightWidth)) return false;
        if (cs.boxShadow && cs.boxShadow !== 'none') return false;
        /* icon font buttons draw in ::before / ::after */
        try {
            var b = root.getComputedStyle(c, '::before').content, a = root.getComputedStyle(c, '::after').content;
            if ((b && b !== 'none' && b !== 'normal') || (a && a !== 'none' && a !== 'normal')) return false;
        } catch (e) { return false; }
        return true;
    }
    function avoidRects() {
        var d = root.document, out: { left: number, top: number, right: number, bottom: number }[] = [];
        var w = root.innerWidth || 0, h = root.innerHeight || 0, area = w * h;
        var budget = 1500;
        /** @param {Element} parent @param {number} depth */
        function visit(parent: Element, depth: number) {
            var kids = parent.children;
            for (var i = 0; i < kids.length && budget > 0; i++) {
                var c = kids[i];
                budget--;
                var tag = c.tagName;
                if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META' || tag === 'TEMPLATE') continue;
                if (SKIP_IDS[c.id]) continue;
                var cs = root.getComputedStyle(c);
                if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
                if (looksEmpty(c, cs)) continue;
                var r = c.getBoundingClientRect();
                var onScreen = r.right > 0 && r.bottom > 0 && r.left < w && r.top < h;
                var big = r.width * r.height > area * 0.3 || tag === 'CANVAS' && r.width >= w * 0.9;
                if (r.width >= 1 && r.height >= 1 && onScreen && !big) {
                    out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
                    /* #276 A4-HUD-03: its children drawn outside it count too (the minimap's open button rows and its
                     * picture-in-picture button stand above it); the first 16, inside the same budget */
                    var ks = c.children;
                    for (var j = 0; j < ks.length && j < 16 && budget > 0; j++) {
                        budget--;
                        var q = ks[j].getBoundingClientRect();
                        if (!(q.width >= 1 && q.height >= 1) || (q.left >= r.left && q.top >= r.top && q.right <= r.right && q.bottom <= r.bottom)) continue;
                        var qs = root.getComputedStyle(ks[j]);
                        if (qs.visibility === 'hidden' || Number(qs.opacity) === 0) continue;
                        out.push({ left: q.left, top: q.top, right: q.right, bottom: q.bottom });
                    }
                    continue;
                }
                if (depth < 4 && tag !== 'CANVAS' && tag !== 'VIDEO' && tag !== 'IFRAME') visit(c, depth + 1);
            }
        }
        if (d && d.body && /** @type {Partial<Window>} */ ((root) as Partial<Window>).getComputedStyle) /* missing outside a browser */ visit(d.body, 0);
        return out;
    }

    function markAllRead() {
        load();
        var st = ntNeed(state), p = ntNeed(prefs);
        var top = Math.max(st.nextId - 1, st.items.length ? st.items[st.items.length - 1].id : 0);
        if (top > p.readId) p.readId = top;
        if (top > pendingReadLocalId) pendingReadLocalId = top;
        dirtyRead = true;
        saveNow();
        ui.changed();
    }

    function clearAll() {
        load();
        var st = ntNeed(state);
        var clearTop = Math.max(st.nextId - 1, st.items.length ? st.items[st.items.length - 1].id : 0);
        if (clearTop > pendingClearedId) pendingClearedId = clearTop;
        if (clearTop > pendingReadLocalId) pendingReadLocalId = clearTop;
        st.clearedId = Math.max(st.clearedId || 0, pendingClearedId);
        pendingAdded = [];
        st.items = [];
        ntNeed(prefs).readId = st.nextId - 1;
        dirtyRead = true;
        saveNow(true);
        ui.changed();
    }

    /* While the option is on (or the bell is still shown) a 2 s look: a toastr made again is
     * wrapped and the bell finds a free spot again (the HUD moves when the menu closes or a panel
     * opens). Off: no timer. The one way in is settingsChange: the save of every change (the
     * switch, a preset, an import, a script) announces it, and refresh is idempotent (one timer at
     * most). The look stays a timer: no single event covers every HUD move (menu, panels, chat,
     * the HUD editor, the phone buttons). */
    /** @type {number | null} */
    var pollTimer: number | null = null;
    /* the 2 s look in a hidden tab: the toastr is still wrapped (a toast while hidden is kept),
     * the bell is not placed (place() reads every HUD box); the first look when shown places it */
    function pollTick() {
        if (root.document && root.document.hidden) {
            if (root.toastr && !root.toastr._lmNotifWrapped) wrapToastr(root.toastr);
            return;
        }
        refresh();
    }
    function refresh() {
        if (root.toastr && !root.toastr._lmNotifWrapped) wrapToastr(root.toastr);
        try { ui.sync(); } catch (e) { }
        var on = enabled() || !!ui.bell;
        if (on && !pollTimer && root.setInterval) pollTimer = root.setInterval(pollTick, 2000);
        else if (!on && pollTimer) { root.clearInterval(pollTimer); pollTimer = null; }
    }

    /* ── start ── */

    load();
    wrapToastr(root.toastr);
    var api = {
        record: /** @param {string} type @param {unknown} message @param {unknown} [title] */ function (type: string, message: unknown, title?: unknown) { return record(type, message, title); },
        showAlways: showAlways,
        items: function () { load(); return ntNeed(state).items.map(function (it) { return { id: it.id, t: it.t, type: it.ty, category: it.c, text: it.m }; }); },
        unread: function () { load(); return unreadCount(ntNeed(state).items, ntNeed(prefs).readId); },
        markAllRead: markAllRead,
        clear: clearAll,
        open: function () { ui.open(); },
        close: function () { ui.close(); },
        toggle: function () { ui.toggle(); },
        refresh: refresh,
        isMuted: /** @param {string} cat */ function (cat: string) { load(); return !!ntNeed(prefs).muted[cat]; },
        setMuted: /** @param {string} cat @param {unknown} on */ function (cat: string, on: unknown) {
            load();
            if (CATEGORIES.indexOf(cat) < 0) return;
            if (on) ntNeed(prefs).muted[cat] = true; else delete ntNeed(prefs).muted[cat];
            dirtyMutes[cat] = true;
            saveNow();
            ui.syncMutes();
        },
        /* the settings import (syncV2ImportBundle) after it wrote lmNotificationPrefs */
        reloadPrefs: function () {
            var ok = tryReloadPrefs();
            try { ui.syncMutes(); } catch (e) { }
            if (!ok) throw new Error('Notification prefs read refused');
        },
        soundVolume: soundVolume,
        duckPlayback: duckPlayback,
        channelVolume: channelVolume,
        videoVolume: videoVolume,
        play: play,
        categories: CATEGORIES.slice(),
        _avoidRects: avoidRects,
        _core: {
            stripHtml: stripHtml, decodeEntities: decodeEntities, detectCategory: detectCategory, makeItem: makeItem,
            sanitizeItems: sanitizeItems, parseStore: parseStore, serializeStore: serializeStore, parsePrefs: parsePrefs,
            unreadCount: unreadCount, filterItems: filterItems, mixVolume: mixVolume, vol: vol, candidateSpots: candidateSpots, pickSpot: pickSpot,
            wrapToastr: wrapToastr, saveNow: saveNow, catLabel: catLabel, typeLabel: typeLabel, MAX_ITEMS: MAX_ITEMS, MAX_TEXT: MAX_TEXT, MAX_BYTES: MAX_BYTES,
            DUCK_LEVEL: DUCK_LEVEL, DUCK_MS: DUCK_MS, DUCK_MAX_MS: DUCK_MAX_MS, gainOf: gainOf,
            STREAMER_PRIVATE: STREAMER_PRIVATE.slice(), isPrivate: isPrivate, namedCategory: namedCategory
        }
    };
    root.LMNotifications = api;

    if (root.LMi18n && typeof root.LMi18n.onChange === 'function') {
        root.LMi18n.onChange(function () { try { ui.relabel(); } catch (e) { } });
    }
    if (root.addEventListener) {
        root.addEventListener('pagehide', function () {
            if (!saveTimer) return;
            /* Export / Import Settings reloads the page after writing the muted categories: the
             * stored ones are kept (a mute change is written at once, so nothing of ours is lost) */
            if (root._lmSettingsReload) tryReloadPrefs();
            saveNow();
        });
        root.addEventListener('resize', function () { if (ui.bell) { ui.placedAt = null; refresh(); } });
    }
    if (root.LMEvents && typeof root.LMEvents.on === 'function') {
        root.LMEvents.on('settingsChange', function (d) { if (d && d.key === 'notificationCentre') root.setTimeout(refresh, 0); });
    }
    refresh();
})(window);
