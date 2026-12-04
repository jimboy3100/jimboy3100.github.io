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
(/** @param {Window} root */ function (root: Window) {
    'use strict';
    if (root._lmNotificationsLoaded) return;
    root._lmNotificationsLoaded = true;

    /** @typedef {{ id: number, t: number, ty: string, c: string, m: string }} NfItem  a kept toast (ty: its type, c: its category, m: its text) */
    /** @typedef {{ items: NfItem[], nextId: number }} NfState */
    /** @typedef {{ readId: number, muted: Record<string, true>, cat: string, type: string }} NfPrefs */
    /** @typedef {HTMLMediaElement & { _lmDuckL?: boolean }} NfAudio  a sound's element (_lmDuckL: its end listeners are on) */

    type NfItem = { id: number, t: number, ty: string, c: string, m: string };
    type NfState = { items: NfItem[], nextId: number };
    type NfPrefs = { readId: number, muted: Record<string, true>, cat: string, type: string };
    type NfAudio = HTMLMediaElement & { _lmDuckL?: boolean };
    var CATEGORIES = ['achievements', 'bests', 'party', 'replay', 'connection', 'settings', 'chat', 'other'];
    var TYPES = ['success', 'info', 'warning', 'error'];
    var STORE_KEY = 'lmNotifications';
    var PREFS_KEY = 'lmNotificationPrefs';
    var MAX_ITEMS = 200;
    var MAX_TEXT = 300;          /* characters kept per notification */
    var MAX_BYTES = 120000;      /* stored JSON is cut (oldest first) to stay under this */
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
        return s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6}|#39);/gi, function (all, code) {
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

    /** @param {string} type @param {unknown} message @param {unknown} title @param {number} id @param {number} now @returns {NfItem} */
    function makeItem(type: string, message: unknown, title: unknown, id: number, now: number): NfItem {
        var msg = stripHtml(message);
        var ttl = typeof title === 'string' ? stripHtml(title, 80) : '';
        var text = ttl && msg ? ttl + ': ' + msg : (ttl || msg);
        if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT - 1) + '\u2026';
        return {
            id: id,
            t: now,
            ty: TYPES.indexOf(type) >= 0 ? type : 'info',
            c: detectCategory(typeof message === 'string' ? message : '', msg),
            m: text
        };
    }

    /* Stored list -> clean list: anything malformed is dropped, text re-capped, ids unique. */
    /** @param {unknown} arr @returns {NfItem[]} */
    function sanitizeItems(arr: unknown): NfItem[] {
        var out = /** @type {NfItem[]} */ (([]) as NfItem[]), seen = /** @type {Record<number, number>} */ (({}) as Record<number, number>);
        if (!Array.isArray(arr)) return out;
        for (var i = 0; i < arr.length; i++) {
            var it = arr[i];
            if (!it || typeof it !== 'object') continue;
            var id = Number(it.id), t = Number(it.t);
            if (!Number.isFinite(id) || id < 1 || Math.floor(id) !== id || seen[id]) continue;
            if (!Number.isFinite(t) || t <= 0) continue;
            if (TYPES.indexOf(it.ty) < 0 || CATEGORIES.indexOf(it.c) < 0 || typeof it.m !== 'string') continue;
            seen[id] = 1;
            out.push({ id: id, t: t, ty: it.ty, c: it.c, m: it.m.length > MAX_TEXT ? it.m.slice(0, MAX_TEXT) : it.m });
        }
        out.sort(function (a, b) { return a.id - b.id; });
        if (out.length > MAX_ITEMS) out = out.slice(out.length - MAX_ITEMS);
        return out;
    }

    /** @param {unknown} raw @returns {NfState} */
    function parseStore(raw: unknown): NfState {
        /** @type {NfState} */
        var state: NfState = { items: [], nextId: 1 };
        if (typeof raw !== 'string' || !raw || raw.length > MAX_BYTES * 4) return state;
        var o = null;
        try { o = JSON.parse(raw); } catch (e) { return state; }
        if (!o || typeof o !== 'object') return state;
        state.items = sanitizeItems(o.items);
        var last = state.items.length ? state.items[state.items.length - 1].id : 0;
        var n = Number(o.nextId);
        state.nextId = Number.isFinite(n) && n > last && n < 9e15 ? Math.floor(n) : last + 1;
        return state;
    }

    /* JSON for storage, oldest entries dropped until it fits maxBytes (characters). */
    /** @param {{ items?: NfItem[], nextId: number }} state @param {number} [maxBytes] */
    function serializeStore(state: { items?: NfItem[], nextId: number }, maxBytes?: number) {
        var items = (state.items || []).slice(-MAX_ITEMS);
        var limit = maxBytes || MAX_BYTES;
        var json = JSON.stringify({ v: 1, nextId: state.nextId, items: items });
        while (json.length > limit && items.length) {
            items = items.slice(Math.max(1, Math.ceil(items.length / 10)));
            json = JSON.stringify({ v: 1, nextId: state.nextId, items: items });
        }
        return json;
    }

    /** @param {unknown} raw @returns {NfPrefs} */
    function parsePrefs(raw: unknown): NfPrefs {
        /** @type {NfPrefs} */
        var p: NfPrefs = { readId: 0, muted: {}, cat: 'all', type: 'all' };
        /** @type {unknown} the JSON.parse result (stored data, checked below) */
        var o: unknown = null;
        try { o = typeof raw === 'string' && raw.length < 4000 ? JSON.parse(raw) : null; } catch (e) { o = null; }
        if (!o || typeof o !== 'object') return p;
        var r = Number((o as Record<string, unknown>).readId);
        if (Number.isFinite(r) && r >= 0) p.readId = Math.floor(r);
        if ((o as Record<string, unknown>).muted && typeof (o as Record<string, unknown>).muted === 'object') {
            CATEGORIES.forEach(function (c) { if (((o as Record<string, unknown>).muted as Record<string, unknown>)[c] === true) p.muted[c] = true; });
        }
        if ((o as Record<string, unknown>).cat === 'all' || (CATEGORIES as readonly unknown[]).indexOf((o as Record<string, unknown>).cat) >= 0) p.cat = (o as Record<string, unknown>).cat as string;
        if ((o as Record<string, unknown>).type === 'all' || (TYPES as readonly unknown[]).indexOf((o as Record<string, unknown>).type) >= 0) p.type = (o as Record<string, unknown>).type as string;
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
     * (engine/core/agar-config/agar-actions.js, a static core script that every page runs before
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
    function storage() { try { return root.localStorage || null; } catch (e) { return null; } }
    function now() { return Date.now(); }

    /* state, prefs: set by load(), which every user calls first (the casts below: after load()) */
    var state = /** @type {NfState | null} */ ((null) as NfState | null), prefs = /** @type {NfPrefs | null} */ ((null) as NfPrefs | null), saveTimer = /** @type {number | null} */ ((null) as number | null);

    function load() {
        if (state) return;
        var ls = storage(), raw = null, rawP = null;
        try { if (ls) { raw = ls.getItem(STORE_KEY); rawP = ls.getItem(PREFS_KEY); } } catch (e) { }
        state = parseStore(raw);
        prefs = parsePrefs(rawP);
        if (prefs.readId >= state.nextId) prefs.readId = state.nextId - 1;
    }

    /** @param {string} key @param {string} value */
    function writeKey(key: string, value: string) {
        var ls = storage();
        if (!ls) return false;
        try { ls.setItem(key, value); return true; } catch (e) { return false; }
    }

    /* storage full or blocked: keep half of the list and try once more, else keep it in memory only */
    function saveNow() {
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
        if (!state) return;
        if (!writeKey(STORE_KEY, serializeStore(state))) {
            var half = { nextId: state.nextId, items: state.items.slice(Math.floor(state.items.length / 2)) };
            if (writeKey(STORE_KEY, serializeStore(half))) state.items = half.items;
        }
        writeKey(PREFS_KEY, JSON.stringify(prefs));
    }

    /* The muted categories stored now into the running prefs: an import or a cloud download wrote
     * them (lmImportExtras, the muted field only) and the next save (the import's own toast, 1 s
     * later) would write the old ones back. The read mark and the list filter stay this device's. */
    function reloadPrefs() {
        load();
        var ls = storage(), raw = null;
        try { raw = ls && ls.getItem(PREFS_KEY); } catch (e) { }
        /** @type {NfPrefs} */ ((prefs) as NfPrefs).muted = parsePrefs(raw).muted;
    }

    /* toasts come in bursts: write once they settle */
    function saveSoon() {
        if (saveTimer) return;
        saveTimer = setTimeout(saveNow, 1000);
    }

    /** @param {string} type @param {unknown} message @param {unknown} [title] */
    function record(type: string, message: unknown, title?: unknown) {
        load();
        var it = makeItem(type, message, title, /** @type {NfState} */ ((state) as NfState).nextId, now());
        if (!it.m) return null;
        /** @type {NfState} */ ((state) as NfState).nextId++;
        /** @type {NfState} */ ((state) as NfState).items.push(it);
        if (/** @type {NfState} */ ((state) as NfState).items.length > MAX_ITEMS) /** @type {NfState} */ ((state) as NfState).items.splice(0, /** @type {NfState} */ ((state) as NfState).items.length - MAX_ITEMS);
        saveSoon();
        ui.changed();
        return it;
    }

    /* ── toastr wrapper ── */

    /** @param {(Record<string, unknown> & { _lmNotifWrapped?: boolean }) | null | undefined} t the toastr object */
    function wrapToastr(t: (Record<string, unknown> & { _lmNotifWrapped?: boolean }) | null | undefined) {
        if (!t || t._lmNotifWrapped) return false;
        TYPES.forEach(function (type) {
            var orig = t[type];
            if (typeof orig !== 'function') return;
            var wrapped = /** @this {unknown} @param {unknown} message @param {unknown} [title] */ function (this: unknown, message: unknown, title?: unknown) {
                var it = null;
                if (enabled()) {
                    try { it = record(type, message, title); } catch (e) { it = null; }
                    /* a category the player muted: recorded, not shown. An empty jQuery set stands
                     * in for the toast so callers that chain on it (.css(...)) keep working. */
                    if (it && /** @type {NfPrefs} */ ((prefs) as NfPrefs).muted[it.c]) return root.jQuery ? root.jQuery() : undefined;
                }
                return (orig as (this: unknown, ...args: unknown[]) => unknown).apply(this, arguments as unknown as unknown[]);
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
    function showAlways(type: string, message: unknown, title?: unknown, options?: unknown) {
        var t = root.toastr;
        if (!t || TYPES.indexOf(type) < 0 || typeof t[type] !== 'function') return undefined;
        var fn = t[type]._lmOriginal || t[type];
        if (fn !== t[type] && enabled()) { try { record(type, message, title); } catch (e) { } }
        return fn.apply(t, Array.prototype.slice.call(arguments, 1));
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
    /* a sound ended or failed: its duck ends (others keep theirs) */
    /** @param {NfAudio} audio */
    function release(audio: NfAudio) {
        ducks = ducks.filter(function (d) { return d.a !== audio; });
        duckRecompute();
    }
    /** @param {NfAudio} audio */
    function listenEnd(audio: NfAudio) {
        if (audio._lmDuckL || typeof audio.addEventListener !== 'function') return;
        try { audio._lmDuckL = true; } catch (e) { return; }
        ['ended', 'error'].forEach(function (n) { audio.addEventListener(n, function () { release(audio); }); });
    }
    /* A chat / alert sound was started with audio.play() (p: its promise). Ducks only when it is
     * heard: volume above 0, not muted, and play() succeeded (a muted channel or a refused play,
     * e.g. no user gesture yet, must not lower the video). Lasts as long as the sound still plays
     * (DUCK_MS when its length is unknown, at most DUCK_MAX_MS), less when it ends or fails. */
    /** @param {NfAudio | null | undefined} audio @param {string} channel @param {Promise<void> | undefined} [p] */
    function duckPlayback(audio: NfAudio | null | undefined, channel: string, p?: Promise<void> | undefined) {
        if (!audio || !settings().audioDucking || !DUCK_CHANNELS[channel]) return;
        if (audio.muted || !(+audio.volume > 0)) return;
        var go = function () {
            if (!settings().audioDucking || audio.muted || !(+audio.volume > 0) || audio.paused === true || audio.ended === true) return;
            var d = +audio.duration, left = isFinite(d) && d > 0 ? (d - (+audio.currentTime || 0)) * 1000 : DUCK_MS;
            if (!(left > 0)) return;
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
    function catLabel(c: string) { return L(CAT_KEYS[c] || CAT_KEYS.other); }
    /** @param {string} ty */
    function typeLabel(ty: string) { return L(TYPE_KEYS[ty] || TYPE_KEYS.info); }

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
     *   open(): void, close(): void, toggle(): void, syncMutes(): void, relabel(): void }} NfUi  the bell and its panel */
    /** @type {NfUi} */
    type NfUi = { bell: HTMLButtonElement | null, count: HTMLSpanElement | null, panel: (HTMLDivElement & { _lmEsc?: boolean }) | null,
  list: HTMLElement | null, timer: null, placedAt: { x: number, y: number, w: number, h: number, free: boolean } | null,
  muteBoxes?: Record<string, HTMLInputElement>, note?: HTMLElement,
  changed(): void, css(): void, sync(): void, updateCount(): void, place(): void, build(): void, renderList(): void,
  open(): void, close(): void, toggle(): void, syncMutes(): void, relabel(): void };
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
                if (this.bell) { this.bell.parentNode && this.bell.parentNode.removeChild(this.bell); this.bell = null; this.count = null; }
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
                this.bell = b;
                this.count = c;
                this.placedAt = null;
                this.updateCount();
            }
            this.place();
        },

        updateCount: function () {
            if (!this.bell) return;
            load();
            var n = unreadCount(/** @type {NfState} */ ((state) as NfState).items, /** @type {NfPrefs} */ ((prefs) as NfPrefs).readId);
            /** @type {HTMLSpanElement} */ ((this.count) as HTMLSpanElement).style.display = n ? '' : 'none';
            /** @type {HTMLSpanElement} */ ((this.count) as HTMLSpanElement).textContent = n > 99 ? '99+' : String(n);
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
            var size = Math.max(b.offsetWidth || 0, b.offsetHeight || 0) || 32, gap = 6;
            var rects = avoidRects();
            var free = /** @param {number} x @param {number} y */ function (x: number, y: number) {
                for (var i = 0; i < rects.length; i++) {
                    var r = rects[i];
                    if (x < r.right + gap && x + size > r.left - gap && y < r.bottom + gap && y + size > r.top - gap) return false;
                }
                return true;
            };
            if (this.placedAt && this.placedAt.w === w && this.placedAt.h === h && free(this.placedAt.x, this.placedAt.y)) return;
            var spots = candidateSpots(w, h, size);
            var pick = spots[0];
            for (var i = 0; i < spots.length; i++) {
                if (free(spots[i][0], spots[i][1])) { pick = spots[i]; break; }
            }
            b.style.left = pick[0] + 'px';
            b.style.top = pick[1] + 'px';
            this.placedAt = { x: pick[0], y: pick[1], w: w, h: h, free: free(pick[0], pick[1]) };
        },

        build: function () {
            var d = root.document;
            this.css();
            var p = /** @type {HTMLDivElement & { _lmEsc?: boolean }} */ ((d.createElement('div')) as HTMLDivElement & { _lmEsc?: boolean });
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
            cat.value = /** @type {NfPrefs} */ ((prefs) as NfPrefs).cat;
            cat.addEventListener('change', function () { /** @type {NfPrefs} */ ((prefs) as NfPrefs).cat = cat.value; saveSoon(); ui.renderList(); });
            var type = d.createElement('select');
            type.className = 'lmn-type';
            type.setAttribute('aria-label', L('lmNotifType'));
            addOpt(type, 'all', L('lmNotifAllTypes'));
            TYPES.forEach(function (t) { addOpt(type, t, typeLabel(t)); });
            type.value = /** @type {NfPrefs} */ ((prefs) as NfPrefs).type;
            type.addEventListener('change', function () { /** @type {NfPrefs} */ ((prefs) as NfPrefs).type = type.value; saveSoon(); ui.renderList(); });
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
                cb.checked = !!/** @type {NfPrefs} */ ((prefs) as NfPrefs).muted[c];
                boxes[c] = cb;
                cb.addEventListener('change', function () {
                    if (cb.checked) /** @type {NfPrefs} */ ((prefs) as NfPrefs).muted[c] = true; else delete /** @type {NfPrefs} */ ((prefs) as NfPrefs).muted[c];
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
            /** @type {HTMLElement} */ ((this.note) as HTMLElement).style.display = enabled() ? 'none' : '';
            var items = filterItems(/** @type {NfState} */ ((state) as NfState).items, /** @type {NfPrefs} */ ((prefs) as NfPrefs).cat, /** @type {NfPrefs} */ ((prefs) as NfPrefs).type);
            if (!items.length) {
                list.appendChild(el('li', 'lmn-empty', L('lmNotifEmpty')));
                return;
            }
            var frag = d.createDocumentFragment();
            items.forEach(function (it) {
                var li = d.createElement('li');
                if (it.id > /** @type {NfPrefs} */ ((prefs) as NfPrefs).readId) li.className = 'lmn-unread';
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
            root.addEventListener('keydown', onEsc, true);
        },
        close: function () {
            if (this.panel) this.panel.style.display = 'none';
            root.removeEventListener('keydown', onEsc, true);
            saveNow();
        },
        toggle: function () {
            if (this.panel && this.panel.style.display !== 'none') this.close(); else this.open();
        },
        /* the mute boxes follow a change made from outside the panel (LMNotifications.setMuted) */
        syncMutes: function () {
            var boxes = this.panel && this.muteBoxes;
            if (boxes) CATEGORIES.forEach(function (c) { if (/** @type {Record<string, HTMLInputElement>} */ ((boxes) as Record<string, HTMLInputElement>)[c]) /** @type {Record<string, HTMLInputElement>} */ ((boxes) as Record<string, HTMLInputElement>)[c].checked = !!/** @type {NfPrefs} */ ((prefs) as NfPrefs).muted[c]; });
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

    /** @param {KeyboardEvent} e */
    function onEsc(e: KeyboardEvent) {
        if (!(e.key === 'Escape' || e.keyCode === 27) || !ui.panel || ui.panel.style.display === 'none') return;
        if (root.LMWinStack && typeof root.LMWinStack.escFor === 'function' && !root.LMWinStack.escFor(ui.panel, e)) return;
        e.preventDefault();
        e.stopPropagation();
        ui.close();
    }
    /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string | null} [cls] @param {string | null} [text] */
    function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, text?: string | null) {
        var e = root.document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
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
    /** @param {number} n */
    function pad2(n: number) { return n < 10 ? '0' + n : String(n); }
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
        var d = root.document, out = /** @type {{ left: number, top: number, right: number, bottom: number }[]} */ (([]) as { left: number, top: number, right: number, bottom: number }[]);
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
        /** @type {NfPrefs} */ ((prefs) as NfPrefs).readId = /** @type {NfState} */ ((state) as NfState).nextId - 1;
        saveNow();
        ui.changed();
    }

    function clearAll() {
        load();
        /** @type {NfState} */ ((state) as NfState).items = [];
        /** @type {NfPrefs} */ ((prefs) as NfPrefs).readId = /** @type {NfState} */ ((state) as NfState).nextId - 1;
        saveNow();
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
    function refresh() {
        if (root.toastr && !root.toastr._lmNotifWrapped) wrapToastr(root.toastr);
        try { ui.sync(); } catch (e) { }
        var on = enabled() || !!ui.bell;
        if (on && !pollTimer && root.setInterval) pollTimer = root.setInterval(refresh, 2000);
        else if (!on && pollTimer) { root.clearInterval(pollTimer); pollTimer = null; }
    }

    /* ── start ── */

    load();
    wrapToastr(root.toastr);
    var api = {
        record: /** @param {string} type @param {unknown} message @param {unknown} [title] */ function (type: string, message: unknown, title?: unknown) { return record(type, message, title); },
        showAlways: showAlways,
        items: function () { load(); return /** @type {NfState} */ ((state) as NfState).items.map(function (it) { return { id: it.id, t: it.t, type: it.ty, category: it.c, text: it.m }; }); },
        unread: function () { load(); return unreadCount(/** @type {NfState} */ ((state) as NfState).items, /** @type {NfPrefs} */ ((prefs) as NfPrefs).readId); },
        markAllRead: markAllRead,
        clear: clearAll,
        open: function () { ui.open(); },
        close: function () { ui.close(); },
        toggle: function () { ui.toggle(); },
        refresh: refresh,
        isMuted: /** @param {string} cat */ function (cat: string) { load(); return !!/** @type {NfPrefs} */ ((prefs) as NfPrefs).muted[cat]; },
        setMuted: /** @param {string} cat @param {unknown} on */ function (cat: string, on: unknown) {
            load();
            if (CATEGORIES.indexOf(cat) < 0) return;
            if (on) /** @type {NfPrefs} */ ((prefs) as NfPrefs).muted[cat] = true; else delete /** @type {NfPrefs} */ ((prefs) as NfPrefs).muted[cat];
            saveNow();
            ui.syncMutes();
        },
        /* the import (app-menu.js _lmImportLive) after it wrote lmNotificationPrefs */
        reloadPrefs: function () { reloadPrefs(); try { ui.syncMutes(); } catch (e) { } },
        soundVolume: soundVolume,
        duckPlayback: duckPlayback,
        channelVolume: channelVolume,
        videoVolume: videoVolume,
        play: play,
        categories: CATEGORIES.slice(),
        _avoidRects: avoidRects,
        _bellPlace: function () { return ui.placedAt; },
        _pollOn: function () { return !!pollTimer; },
        _core: {
            stripHtml: stripHtml, decodeEntities: decodeEntities, detectCategory: detectCategory, makeItem: makeItem,
            sanitizeItems: sanitizeItems, parseStore: parseStore, serializeStore: serializeStore, parsePrefs: parsePrefs,
            unreadCount: unreadCount, filterItems: filterItems, mixVolume: mixVolume, vol: vol, candidateSpots: candidateSpots,
            wrapToastr: wrapToastr, saveNow: saveNow, catLabel: catLabel, typeLabel: typeLabel, MAX_ITEMS: MAX_ITEMS, MAX_TEXT: MAX_TEXT, MAX_BYTES: MAX_BYTES,
            DUCK_LEVEL: DUCK_LEVEL, DUCK_MS: DUCK_MS, DUCK_MAX_MS: DUCK_MAX_MS, gainOf: gainOf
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
            if (root._lmSettingsReload) reloadPrefs();
            saveNow();
        });
        root.addEventListener('resize', function () { if (ui.bell) { ui.placedAt = null; refresh(); } });
    }
    if (root.LMEvents && typeof root.LMEvents.on === 'function') {
        root.LMEvents.on('settingsChange', function (d) { if (d && d.key === 'notificationCentre') root.setTimeout(refresh, 0); });
    }
    refresh();
})(window);
