declare var module: { exports: unknown } | undefined;
// @ts-check
/* Legend Mod plugins, inside the User Scripts panel (its 5 slots: a URL or pasted code each).
 *
 * A user script can start with a header that makes it a plugin:
 *
 *   // ==LMPlugin==
 *   // @name        Mass milestone toasts
 *   // @version     1.0.0
 *   // @description A short message when your mass passes 1k, 5k, 10k...
 *   // @author      Someone
 *   // @minVersion  3.568
 *   // @maxVersion  4
 *   // @permissions reads game state, shows messages
 *   // ==/LMPlugin==
 *
 * Fields can also be written "name: value"; unknown fields are ignored, every value is cleaned
 * and shown as text only. The panel gets: the header of the chosen slot under the slot chooser,
 * a "Plugins" view (all slots with their header, on/off at start, compatibility, settings). The slots keep their storage
 * (Userscript<n>, Userscripttexture<n>, UserscriptEnabled<n>); LMexpress/modules/userscripts/userscripts.js asks
 * window._lmUsGate before a slot runs: a plugin runs only on the Legend Mod versions it supports,
 * and its declared permissions (or a URL from another site) are confirmed when the user loads it.
 * Scripts without a header run as before.
 *
 * Scripts run in this page with full access to it: a script in the page cannot be isolated, the
 * permissions are what the author declares, not limits. Turning a slot off stops it at the next
 * start (at once when the plugin supports that); its code stays loaded until a reload.
 *
 * A plugin can call LMPlugins.ready({ settings: [...], onSettingsChange, onEnable, onDisable })
 * at its top level (developers/LMEvents.md); its settings are kept in 'lmPluginSettings.<id>'.
 * The pure helpers are tested in developers/tests/plugins.js.
 */
(function () {
    'use strict';
    function plNeed<T>(v: T | null | undefined): T { /* the checked non-null cast: a missing value throws, as the cast did */
        if (v == null) throw new TypeError('plugins: a needed value is not set');
        return v;
    }

    /* ------------------------------------------------------------------------------------
     * Pure logic (no DOM): also loaded by developers/tests/plugins.js
     * ------------------------------------------------------------------------------------ */

    /** @typedef {{ id: string, name: string, version: string, description: string, author: string, minVersion: number | null,
     *   maxVersion: number | null, permissions: string[], unknownPermissions: string[] }} PlMeta  a cleaned plugin header */
    /** @typedef {{ ok: boolean, meta: PlMeta | null, errors: string[], warnings: string[] }} PlParse  parseMeta (meta set when ok) */
    /** @typedef {{ ok: boolean, reason: string, need: number | null }} PlCompat */
    /** @typedef {{ key: string, type: string, label: string, default?: boolean | number | string, min?: number, max?: number, maxLength?: number }} PlSetting
     *  one setting of a plugin (min / max: number settings, maxLength: text settings) */
    /** @typedef {{ n: number, empty: boolean, url: string, badUrl: boolean, official: boolean, pasted: boolean, name: string, enabled: boolean,
     *   meta: PlMeta | null }} PlSlot  a user script slot */

    type PlMeta = { id: string, name: string, version: string, description: string, author: string, minVersion: number | null,
  maxVersion: number | null, permissions: string[], unknownPermissions: string[] };
    type PlParse = { ok: boolean, meta: PlMeta | null, errors: string[], warnings: string[] };
    type PlCompat = { ok: boolean, reason: string, need: number | null };
    type PlSetting = { key: string, type: string, label: string, default?: boolean | number | string, min?: number, max?: number, maxLength?: number };
    type PlSlot = { n: number, empty: boolean, url: string, badUrl: boolean, official: boolean, pasted: boolean, name: string, enabled: boolean,
  meta: PlMeta | null };
    /* one entry of a plugin's settings list as the plugin gave it (validateSchema checks each field) */
    type PlSettingIn = { key?: unknown, type?: unknown, label?: unknown, default?: unknown, min?: unknown, max?: unknown, maxLength?: unknown };
    /* one entry of the stored lmPluginApproved map (JSON): its readers test that it is an object before they
     * read u and h (an entry that is not one is skipped) */
    type PlApprovedIn = { u?: unknown, h?: unknown };
    var SET_KEY = 'lmPluginSettings.';
    var SLOTS = 5;
    var MAX_CODE = 200000;      /* characters of a script that is read for its header */
    var MAX_URL = 600;
    var MAX_SETTINGS = 20;
    var ID_RE = /^[a-z0-9][a-z0-9._-]{0,47}$/;
    /* the Legend Mod sites: plugins from there are not "third-party" */
    var OFFICIAL_HOSTS = ['www.legendmod.ml', 'legendmod.ml', 'jimboy3100.github.io'];

    /* a header may use a permission id or one of the plain words */
    /* known permissions -> the key of their label (modules.plugins.<key>) */
    var PERMS: Record<string, string> = {
        'game.read': 'permGameRead',
        'chat.read': 'permChatRead',
        'chat.send': 'permChatSend',
        'settings': 'permSettings',
        'network': 'permNetwork',
        'ui': 'permUi',
        'storage': 'permStorage',
        'controls': 'permControls'
    };
    var PERM_WORDS: Record<string, string> = {
        'reads game': 'game.read', 'reads game state': 'game.read', 'reads the game': 'game.read', 'game': 'game.read',
        'reads chat': 'chat.read', 'read chat': 'chat.read', 'chat': 'chat.read',
        'sends chat': 'chat.send', 'send chat': 'chat.send', 'sends chat messages': 'chat.send',
        'changes settings': 'settings', 'change settings': 'settings',
        'net': 'network', 'internet': 'network',
        'shows messages': 'ui', 'adds to the screen': 'ui', 'screen': 'ui', 'toasts': 'ui',
        'stores data': 'storage', 'localstorage': 'storage',
        'presses keys': 'controls', 'game keys': 'controls', 'input': 'controls'
    };

    function hasOwn(o: object, k: string) { return Object.prototype.hasOwnProperty.call(o, k); }

    /* one line of plain text: no control or direction-changing characters, single spaces */
    function cleanText(v: unknown, max?: number): string {
        if (v == null) return '';
        var s = String(v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ');
        s = s.replace(/\s+/g, ' ').trim();
        return max && s.length > max ? s.slice(0, max).trim() : s;
    }
    /* the one HTML escaper (utils/html-escape.js); this feature script can run before it loads (and in
     * node for its test, no window): same output */
    var escapeHtml = (typeof window !== 'undefined' && window.LM && window.LM.utils && window.LM.utils.escapeHtml) || function (/** @type {unknown} */ s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */
    /* "Chat word highlighter!" -> "chat-word-highlighter" */
    /** @param {string} s */
    function slug(s: string) {
        s = cleanText(s, 80).toLowerCase();
        try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { }
        s = s.replace(/[^a-z0-9._-]+/g, '-').replace(/^[-._]+|[-._]+$/g, '').replace(/-{2,}/g, '-').slice(0, 48).replace(/[-._]+$/, '');
        return ID_RE.test(s) ? s : '';
    }
    /** @param {unknown} v */
    function cleanId(v: unknown) {
        var s = typeof v === 'string' ? v.trim().toLowerCase() : '';
        return ID_RE.test(s) ? s : '';
    }
    /* Legend Mod versions are decimal numbers (3.568): "3.6" means 3.600. Anything else is no
     * version (null). */
    /** @param {unknown} v @returns {number | null} */
    function lmVersion(v: unknown): number | null {
        if (typeof v === 'number') return isFinite(v) && v >= 0 && v < 1000 ? v : null;
        var s = typeof v === 'string' ? v.trim() : '';
        if (!/^\d{1,3}(\.\d{1,6})?$/.test(s)) return null;
        return parseFloat(s);
    }
    /** @param {string | null | undefined} u */
    function safeUrl(u: string | null | undefined) {
        if (typeof u !== 'string') return '';
        u = u.trim();
        if (!u || u.length > MAX_URL || !/^https?:\/\/[^\s"'<>`\\]+$/i.test(u)) return '';
        try {
            var p = new URL(u);
            if (p.protocol !== 'https:' && p.protocol !== 'http:') return '';
            if (p.username || p.password) return '';
            return p.href.length <= MAX_URL ? p.href : '';
        } catch (e) { return ''; }
    }
    /** @param {string} u */
    function hostOf(u: string) {
        try { return new URL(u).hostname.toLowerCase(); } catch (e) { return ''; }
    }
    /** @param {string | null | undefined} u */
    function isOfficialUrl(u: string | null | undefined) {
        u = safeUrl(u);
        if (!u || u.indexOf('https:') !== 0) return false;
        return OFFICIAL_HOSTS.indexOf(hostOf(u)) !== -1;
    }

    /* a fetch that was redirected is used only when it ended on the same host, not downgraded to
     * http: the confirmation and the official check name the address asked for, so an official
     * address must not hand the code over to a third party (#133 A7). One official host to another
     * is no third party: GitHub Pages sends jimboy3100.github.io and legendmod.ml on to
     * www.legendmod.ml (CNAME), so the old official addresses saved in slots keep loading. */
    /** @param {string} requested @param {string | null | undefined} finalUrl @param {boolean | undefined} redirected */
    function redirectOk(requested: string, finalUrl: string | null | undefined, redirected: boolean | undefined) {
        if (!redirected || !finalUrl) return true;
        var to = safeUrl(finalUrl), from = safeUrl(requested);
        if (!to || !from) return false;
        var th = hostOf(to), fh = hostOf(from);
        if (th !== fh && !(OFFICIAL_HOSTS.indexOf(fh) !== -1 && OFFICIAL_HOSTS.indexOf(th) !== -1)) return false;
        return !(from.indexOf('https:') === 0 && to.indexOf('https:') !== 0);
    }

    var BOT_URL_RE =/(?:free-?agario-?bots|freeagarbots|agarbots|ogarbots|ogar-?bots|senpa-?bots|deltabots|agario-?bots|\/bots-?ws|\/botserver)/i;
    var BOT_META_RE = /(?:free\s*agar\.?io\s*bots|agarbots|ogar\s*bots|agario\s*bots|bots?\s*extension)/i;
    var ANTI_BOT_RE = /\b(?:anti|block(?:ing|s|er)?|disable|stop|remove|no)[-_\s]+(?:free\s*)?(?:agar\.?io\s*bots|agarbots|ogar\s*bots|agario\s*bots|bots?\s*extension)/i;

    /** Detect external bot addons/userscripts while preserving official LM bots and non-bot addons.
     * @param {string | null | undefined} u
     * @param {string | null | undefined} [code]
     * @param {PlMeta | null | undefined} [meta]
     * @returns {boolean} */
    function isExternalBotAddon(u: string | null | undefined, code?: string | null, meta?: PlMeta | null): boolean {
        var rawUrl = typeof u === 'string' ? u.trim() : '';
        var officialUrl = !!(rawUrl && isOfficialUrl(rawUrl));
        if (rawUrl && !officialUrl && BOT_URL_RE.test(rawUrl)) return true;
        if (meta && ((BOT_META_RE.test(meta.name) && !ANTI_BOT_RE.test(meta.name)) || (BOT_META_RE.test(meta.description) && !ANTI_BOT_RE.test(meta.description)))) return true;
        var src = typeof code === 'string' ? code.slice(0, MAX_CODE) : '';
        if (!src) return false;
        if (BOT_URL_RE.test(src) && !ANTI_BOT_RE.test(src)) return true;
        var head = src.slice(0, 1500);
        if (BOT_META_RE.test(head) && !ANTI_BOT_RE.test(head)) return true;
        var hasBotProto = /\b(?:startBots|buffers\.startBots|user\.startedBots)\b/i.test(src);
        var hasRelayWs = /\bnew\s+WebSocket\s*\([\s\S]{0,160}?(?:localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|0\.0\.0\.0|::1|SERVER_HOST|BOT_SERVER)/i.test(src);
        return hasBotProto && hasRelayWs;
    }

    /* "reads chat, sends chat; network" -> known ids + the words that are no known permission */
    /** @param {unknown} list */
    function parsePermissions(list: unknown) {
        var known: string[] = [], unknown: string[] = [];
        /** @type {string[]} */
        var parts: string[] = [];
        (Array.isArray(list) ? list : [list]).forEach(function (x) {
            if (typeof x === 'string') parts = parts.concat(x.split(/[,;|]/));
        });
        parts.forEach(function (p) {
            var w = cleanText(p, 60).toLowerCase();
            if (!w) return;
            var id = hasOwn(PERMS, w) ? w : (hasOwn(PERM_WORDS, w) ? PERM_WORDS[w] : '');
            if (!id && hasOwn(PERMS, w.replace(/\s+/g, '.'))) id = w.replace(/\s+/g, '.');
            if (id) { if (known.indexOf(id) === -1) known.push(id); }
            else if (unknown.length < 10 && unknown.indexOf(w) === -1) unknown.push(w.slice(0, 40));
        });
        return { known: known, unknown: unknown };
    }

    /* the fields of a header (or a stored copy of one), cleaned; null without a name */
    /** @param {unknown} m a parsed header or a stored copy (any: script / stored data, checked here) @returns {PlMeta | null} */
    function cleanMeta(m: unknown): PlMeta | null {
        if (!m || typeof m !== 'object') return null;
        var name = cleanText((m as Record<string, unknown>)['name'], 60);
        if (!name) return null;
        var perms = parsePermissions(([] as unknown[]).concat((m as Record<string, unknown>)['permissions'] || [], (m as Record<string, unknown>)['unknownPermissions'] || []));
        var min = lmVersion((m as Record<string, unknown>)['minVersion']), max = lmVersion((m as Record<string, unknown>)['maxVersion']);
        if (min != null && max != null && max < min) max = null;
        return {
            id: cleanId((m as Record<string, unknown>)['id']) || slug(name) || 'plugin',
            name: name,
            version: cleanText((m as Record<string, unknown>)['version'], 20),
            description: cleanText((m as Record<string, unknown>)['description'], 300),
            author: cleanText((m as Record<string, unknown>)['author'], 60),
            minVersion: min,
            maxVersion: max,
            permissions: perms.known,
            unknownPermissions: perms.unknown
        };
    }

    /** @type {Record<string, string>} */
    var FIELD_MAP: Record<string, string> = {
        name: 'name', id: 'id', version: 'version', description: 'description', desc: 'description',
        author: 'author', minversion: 'minVersion', 'min-version': 'minVersion', maxversion: 'maxVersion',
        'max-version': 'maxVersion', permissions: 'permissions', permission: 'permissions'
    };
    /* Reads the ==LMPlugin== header of a script.
     * -> { ok, meta, errors: ['noHeader' | 'noName'], warnings: ['minVersion' | 'maxVersion' | 'range' | 'tooLong'] } */
    /** @param {unknown} src @returns {PlParse} */
    function parseMeta(src: unknown): PlParse {
        /** @type {PlParse} */
        var res: PlParse = { ok: false, meta: null, errors: [], warnings: [] };
        if (typeof src !== 'string') { res.errors.push('noHeader'); return res; }
        if (src.length > MAX_CODE) res.warnings.push('tooLong');
        var head = src.slice(0, 20000);
        var a = head.indexOf('==LMPlugin=='), b = head.indexOf('==/LMPlugin==');
        if (a === -1 || b === -1 || b < a) { res.errors.push('noHeader'); return res; }
        /** @type {{ permissions: string[], [key: string]: string | string[] }} */
        var raw: { permissions: string[], [key: string]: string | string[] } = { permissions: [] };
        head.slice(a + 12, b).split(/\r\n|\r|\n/).forEach(function (line) {
            var m = /^\s*(?:\/\/+|\/?\*+|#)?\s*@([A-Za-z][A-Za-z0-9_-]{0,30})(?:\s+(.*))?$/.exec(line) ||
                /^\s*(?:\/\/+|\/?\*+|#)?\s*([A-Za-z][A-Za-z0-9_-]{0,30})\s*:\s*(.*)$/.exec(line);
            if (!m) return;
            var k = m[1].toLowerCase();
            if (!hasOwn(FIELD_MAP, k)) return; /* unknown fields are ignored */
            var f = FIELD_MAP[k], v = (m[2] || '').replace(/\s*\*\/\s*$/, '');
            if (f === 'permissions') raw.permissions.push(v);
            else if (!hasOwn(raw, f)) raw[f] = v;
        });
        if (hasOwn(raw, 'minVersion') && cleanText(raw['minVersion']) && lmVersion(raw['minVersion']) == null) res.warnings.push('minVersion');
        if (hasOwn(raw, 'maxVersion') && cleanText(raw['maxVersion']) && lmVersion(raw['maxVersion']) == null) res.warnings.push('maxVersion');
        var lo = lmVersion(raw['minVersion']), hi = lmVersion(raw['maxVersion']);
        if (lo != null && hi != null && hi < lo) res.warnings.push('range');
        var meta = cleanMeta(raw);
        if (!meta) { res.errors.push('noName'); return res; }
        res.meta = meta;
        res.ok = true;
        return res;
    }

    /* Can it run on this Legend Mod version? -> { ok, reason: 'ok' | 'old' | 'new' | 'unknown', need } */
    /** @param {PlMeta | null} meta @param {unknown} ogVer @returns {PlCompat} */
    function compat(meta: PlMeta | null, ogVer: unknown): PlCompat {
        var v = +/** @type {number} */ ((ogVer) as number); /* window.OgVer: a number, or anything (then NaN: unknown) */
        if (!meta) return { ok: false, reason: 'unknown', need: null };
        if (!isFinite(v) || v <= 0) return { ok: true, reason: 'unknown', need: null };
        var eps = 1e-9;
        if (meta.minVersion != null && v < meta.minVersion - eps) return { ok: false, reason: 'old', need: meta.minVersion };
        if (meta.maxVersion != null && v > meta.maxVersion + eps) return { ok: false, reason: 'new', need: meta.maxVersion };
        return { ok: true, reason: 'ok', need: null };
    }

    /* a plugin's own settings: [{ key, type: 'checkbox' | 'number' | 'text', label, default, min, max }] */
    /** @param {unknown} list @returns {PlSetting[]} */
    function validateSchema(list: unknown): PlSetting[] {
        var out: PlSetting[] = [], seen: Record<string, number> = {};
        if (!Array.isArray(list)) return out;
        for (var i = 0; i < list.length && out.length < MAX_SETTINGS; i++) {
            /* list: Array.isArray's any[] (a compatibility boundary): each entry is checked below */
            var s: PlSettingIn | null | undefined = list[i];
            if (!s || typeof s !== 'object') continue;
            var key = typeof s.key === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,30}$/.test(s.key) ? s.key : '';
            if (!key || hasOwn(seen, key)) continue;
            var type = s.type === 'checkbox' || s.type === 'number' ? s.type : 'text';
            /** @type {PlSetting} */
            var item: PlSetting = { key: key, type: type, label: cleanText(s.label, 80) || key };
            if (type === 'checkbox') item['default'] = s['default'] === true;
            else if (type === 'number') {
                item.min = typeof s.min === 'number' && isFinite(s.min) ? s.min : -1e9;
                item.max = typeof s.max === 'number' && isFinite(s.max) && s.max >= /** @type {number} */ ((item.min) as number) ? s.max : Math.max(/** @type {number} */ ((item.min) as number), 1e9); /* item.min, item.max: set just above */
                if (typeof s.min === 'number' && isFinite(s.min) && typeof s.max === 'number' && isFinite(s.max) && s.max < s.min) continue;
                if (typeof s.min !== 'number' && typeof s.max === 'number' && isFinite(s.max)) {
                    item.max = s.max;
                    item.min = Math.min(s.max, -1e9);
                }
                var d = typeof s['default'] === 'number' && isFinite(s['default']) ? s['default'] : 0;
                item['default'] = Math.min(/** @type {number} */ ((item.max) as number), Math.max(/** @type {number} */ ((item.min) as number), d));
            } else {
                if (s.maxLength !== undefined && (typeof s.maxLength !== 'number' || !isFinite(s.maxLength) || s.maxLength <= 0)) continue;
                item.maxLength = typeof s.maxLength === 'number' && isFinite(s.maxLength) && s.maxLength > 0 ? Math.max(1, Math.min(500, Math.floor(s.maxLength))) : 200;
                item['default'] = cleanText(s['default'], item.maxLength);
            }
            seen[key] = 1;
            out.push(item);
        }
        return out;
    }
    /* stored or typed values -> one value of the right type per setting */
    /** @param {PlSetting[]} schema @param {unknown} values @returns {Record<string, boolean | number | string | undefined>} */
    function cleanValues(schema: PlSetting[], values: unknown): Record<string, boolean | number | string | undefined> {
        /** @type {Record<string, boolean | number | string | undefined>} */
        var out: Record<string, boolean | number | string | undefined> = {};
        /** @type {unknown} stored JSON or typed values (checked per setting below) */
        var o: unknown = values;
        if (typeof values === 'string') { try { o = JSON.parse(values); } catch (e) { o = null; } }
        if (!o || typeof o !== 'object') o = {};
        schema.forEach(function (s) {
            var v = hasOwn(o as object, s.key) ? (o as Record<string, unknown>)[s.key] : undefined;
            if (s.type === 'checkbox') out[s.key] = typeof v === 'boolean' ? v : s['default'];
            else if (s.type === 'number') {
                var n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? +v : NaN);
                out[s.key] = isFinite(n) ? Math.min(/** @type {number} */ ((s.max) as number), Math.max(/** @type {number} */ ((s.min) as number), n)) /* a number setting has both */ : s['default'];
            } else out[s.key] = typeof v === 'string' ? cleanText(v, s.maxLength || 200) : s['default'];
        });
        return out;
    }

    /* One user script slot as stored ({ url, code, name, enabled } from localStorage, any of them
     * missing or "null") -> a checked entry with the header of its code. */
    /** @param {number} n @param {unknown} raw the stored slot (any: localStorage values, checked here) @returns {PlSlot} */
    function slotEntry(n: number, raw: unknown): PlSlot {
        raw = raw && typeof raw === 'object' ? raw : {};
        var str = /** @param {unknown} v */ function (v: unknown) { return typeof v === 'string' && v !== 'null' && v !== 'undefined' ? v : ''; };
        var rawUrl = str((raw as Record<string, unknown>)['url']).trim(), code = str((raw as Record<string, unknown>)['code']);
        var url = safeUrl(rawUrl);
        var pm = code ? parseMeta(code.length > MAX_CODE ? code.slice(0, MAX_CODE) : code) : { ok: false };
        return {
            n: n,
            empty: !rawUrl && !code.trim(),
            url: url,
            badUrl: !!rawUrl && !url,
            official: !!url && isOfficialUrl(url),
            pasted: !rawUrl && !!code.trim(),
            name: cleanText(str((raw as Record<string, unknown>)['name']), 60),
            enabled: (raw as Record<string, unknown>)['enabled'] === true,
            meta: pm.ok ? /** @type {PlParse} */ ((pm) as PlParse).meta : null
        };
    }

    /* SHA-256 (hex) of a text's UTF-8 bytes, synchronous: the gate below decides at once whether
     * the code a third-party URL sends now is the code the user approved (crypto.subtle is async) */
    var SHA_K: number[] | null = null, SHA_H: number[] | null = null;
    /** @param {unknown} str */
    function sha256(str: unknown) {
        var ror = /** @param {number} v @param {number} k */ function (v: number, k: number) { return (v >>> k) | (v << (32 - k)); };
        var i, j, p, q;
        if (!SHA_K) {
            SHA_K = []; SHA_H = [];
            for (p = 2; SHA_K.length < 64; p++) {
                for (q = 2; q * q <= p && p % q; q++) { }
                if (q * q <= p) continue;
                if (SHA_H.length < 8) SHA_H.push((Math.pow(p, 1 / 2) % 1) * 4294967296 | 0);
                SHA_K.push((Math.pow(p, 1 / 3) % 1) * 4294967296 | 0);
            }
        }
        var s = unescape(encodeURIComponent(String(str))), l = s.length, nw = (((l + 8) >> 6) + 1) * 16;
        var w: number[] = [], W: number[] = [], H = plNeed(SHA_H).slice(); /* made above */
        for (i = 0; i < nw; i++) w[i] = 0;
        for (i = 0; i < l; i++) w[i >> 2] |= (s.charCodeAt(i) & 255) << (24 - (i & 3) * 8);
        w[l >> 2] |= 0x80 << (24 - (l & 3) * 8);
        w[nw - 2] = Math.floor(l / 0x20000000);
        w[nw - 1] = (l * 8) | 0;
        for (j = 0; j < nw; j += 16) {
            var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
            for (i = 0; i < 64; i++) {
                if (i < 16) W[i] = w[j + i];
                else {
                    var x = W[i - 15], y = W[i - 2];
                    W[i] = (W[i - 16] + (ror(x, 7) ^ ror(x, 18) ^ (x >>> 3)) + W[i - 7] + (ror(y, 17) ^ ror(y, 19) ^ (y >>> 10))) | 0;
                }
                var t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[i] + W[i]) | 0;
                var t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
                h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
            }
            H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
            H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
        }
        var out = '';
        for (i = 0; i < 8; i++) out += ('0000000' + (H[i] >>> 0).toString(16)).slice(-8);
        return out;
    }

    var pure = {
        cleanText: cleanText, escapeHtml: escapeHtml, slug: slug, lmVersion: lmVersion, safeUrl: safeUrl, redirectOk: redirectOk,
        isOfficialUrl: isOfficialUrl, isExternalBotAddon: isExternalBotAddon, parsePermissions: parsePermissions, cleanMeta: cleanMeta, parseMeta: parseMeta,
        compat: compat, validateSchema: validateSchema, cleanValues: cleanValues,
        slotEntry: slotEntry, sha256: sha256, PERMS: PERMS, MAX_CODE: MAX_CODE
    };

    if (typeof window === 'undefined') {
        if (typeof module === 'object' && module.exports) module.exports = pure;
        return;
    }
    /* ------------------------------------------------------------------------------------
     * In the page
     * ------------------------------------------------------------------------------------ */

    if (window._lmPluginsLoaded) return;
    window._lmPluginsLoaded = true;
    /* storage through the shared helpers (utils/_namespace.js, first on every page); the pure part
     * above keeps its hasOwn: it also runs in Node */
    var lsGet = window.lmUtil.lsGet, lsSet = window.lmUtil.lsSet;

    /* texts: developers/i18n/src (modules.plugins.*); tx('key', a, b) fills {0} {1} */
    var P = 'modules.plugins.';
    /** @param {string} k the key; more arguments fill {0} {1}... */
    function tx(k: string, ...vars: unknown[]): string;
    function tx(k: string) {
        var v = Array.prototype.slice.call(arguments, 1);
        return typeof window.lmT === 'function' ? window.lmT(P + k, v.length ? v : undefined) : k;
    }
    /** @param {string} id */
    function permLabel(id: string) { return hasOwn(PERMS, id) ? tx(PERMS[id]) : id; }
    /** @param {Element | null} e */
    function setDir(e: Element | null) {
        try { if (e && window.LMi18n && window.LMi18n.dir) e.setAttribute('dir', window.LMi18n.dir()); } catch (er) { }
    }
    /** plain text through LM.ui.toast (theme/ui-kit.js), looked up when shown: none without it (fails closed) @param {'success' | 'info' | 'warning' | 'error'} type @param {unknown} text */
    function toast(type: 'success' | 'info' | 'warning' | 'error', text: unknown) {
        var u = window.LM && window.LM.ui; if (u && typeof u.toast === 'function') u.toast(type, text);
    }
    function ogVer() { return +window.OgVer || 0; }
    /* window.jQuery is untyped (LmJqUntypedValue, config.d.ts): that any compatibility boundary ends here;
     * every caller tests the result */
    function jq(): LmJQueryStatic | null { return window.jQuery || null; }


    /* ---------- the slots (LMexpress/modules/userscripts/userscripts.js) ---------- */

    /** @param {number} n */
    function validSlot(n: number) { return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= SLOTS; }
    /** @param {number} n */
    function slotEnabled(n: number) {
        if (!validSlot(n)) return false;
        try { return typeof window._lmUserscriptEnabled === 'function' ? !!window._lmUserscriptEnabled(n) : lsGet('UserscriptEnabled' + n) === '1'; } catch (e) { return false; }
    }
    /** @param {number} n */
    function slotCode(n: number) {
        var ta = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById('Userscripttexture' + n)) as HTMLTextAreaElement | null);
        if (ta && typeof ta.value === 'string') return ta.value;
        return lsGet('Userscripttexture' + n) || '';
    }
    /** @param {number} n */
    function slot(n: number) {
        // i18n-ok: localStorage key
        return slotEntry(n, { url: lsGet('Userscript' + n), code: slotCode(n), name: lsGet('Userscripttext1' + n), enabled: slotEnabled(n) });
    }
    function slots() { var out = []; for (var n = 1; n <= SLOTS; n++) out.push(slot(n)); return out; }
    /** @param {number} n */
    function ranCode(n: number) { var r = window._lmUsRan; return r && typeof r[n] === 'string' ? r[n] : null; }

    /** @typedef {{ opts: { [key: string]: unknown } | null, schema: PlSetting[], id: string, status: string, execGen?: number }} PlRt
     *  opts: what the plugin gave LMPlugins.ready() (any: plugin data) */
    /** @type {Record<number, PlRt>} */
    type PlRt = { opts: { [key: string]: unknown } | null, schema: PlSetting[], id: string, status: string, execGen?: number, fetchStatus?: string, lifeGen?: number, hookGen?: Record<string, number>, reloadRequired?: boolean, disposed?: boolean };
    var rt: Record<number, PlRt> = {};        /* slot -> { opts, schema, id, status } for this page */
    /** @type {Record<number, { url: string, sum: string }>} */
    var confirmed: Record<number, { url: string, sum: string }> = {}; /* slot -> reviewed canonical URL + SHA-256 */
    /** @type {Record<number, number>} */
    var fetchGen: Record<number, number> = {};
    /** @type {Record<number, AbortController | null>} */
    var fetchCtrl: Record<number, AbortController | null> = {};
    /** @param {number} n */
    function cancelFetch(n: number) {
        fetchGen[n] = (fetchGen[n] || 0) + 1;
        var ac = fetchCtrl[n];
        fetchCtrl[n] = null;
        if (ac) { try { ac.abort(); } catch (e) { } }
        if (typeof window._lmUsCancelFetch === 'function') {
            try { window._lmUsCancelFetch(n); } catch (e) { }
        }
    }
    /** @param {number} n @param {string} url @param {string} sum */
    function isConfirmed(n: number, url: string, sum: string): boolean {
        var c = confirmed[n];
        return !!(c && c.url === url && c.sum === sum);
    }
    /** @param {number} n */
    function R(n: number) { return rt[n] || (rt[n] = { opts: null, schema: [], id: '', status: '' }); }
    /* the Lab experiments the slot's plugin registered follow its script (lab.js _slot): 'off' when it was
     * turned off, 'on' when it is back without a reload, 'gone' when its script ended for good */
    /** @param {number} n @param {'off' | 'on' | 'gone'} state */
    function labSlot(n: number, state: 'off' | 'on' | 'gone') {
        var L = window.LMLab;
        if (L && typeof L._slot === 'function') { try { L._slot(n, state); } catch (e) { } }
    }
    /** @param {number} n @param {string} name @param {unknown} [arg] @returns {'ok' | 'pending' | 'absent' | 'failed'} */
    function callOpt(n: number, name: string, arg?: unknown): 'ok' | 'pending' | 'absent' | 'failed' {
        var r = rt[n], o = r && r.opts;
        if (!o || typeof o[name] !== 'function') return 'absent';
        var hg = r.hookGen || (r.hookGen = {});
        var lGen = r.lifeGen || 0;
        var hGen = hg[name] = (hg[name] || 0) + 1;
        try {
            var res = (o[name] as (arg: unknown) => unknown)(arg);
            if (res && typeof (res as Promise<unknown>).then === 'function') {
                /* an async hook that rejects later is a failure only for the matching activation & hook epoch (#133 R2) */
                (res as Promise<unknown>).then(null, function (err) {
                    try { console.warn('[LM plugins] slot ' + n + ' async ' + name + ' failed:', err); } catch (e2) { }
                    asyncHookFailed(n, name, o, lGen, hGen);
                });
                if (name === 'onDisable') return 'pending';
            }
            return 'ok';
        } catch (e) {
            try { console.warn('[LM plugins] slot ' + n + ' ' + name + ' failed:', e); } catch (e2) { }
            return 'failed';
        }
    }
    /** @param {number} n @param {string} name @param {unknown} o @param {number} lGen @param {number} hGen */
    function asyncHookFailed(n: number, name: string, o: unknown, lGen: number, hGen: number) {
        var r = rt[n];
        if (!r || (r.lifeGen || 0) !== lGen || (r.hookGen && r.hookGen[name] !== hGen)) return;
        if (name === 'onDisable') {
            r.reloadRequired = true;
            r.status = 'reloadOn';
            refresh();
            return;
        }
        if (r.opts !== o) return;
        if (name === 'onEnable' && r.status === 'running') {
            r.lifeGen = (r.lifeGen || 0) + 1;
            if (typeof window._lmUserscriptSetEnabled === 'function') window._lmUserscriptSetEnabled(n, false);
            else lsSet('UserscriptEnabled' + n, '0');
            var asyncRb = callOpt(n, 'onDisable');
            if (asyncRb === 'ok') {
                r.disposed = true;
                r.status = 'error';
                labSlot(n, 'off');
            } else {
                r.disposed = false;
                r.reloadRequired = true;
                r.status = 'reloadOn';
                labSlot(n, 'gone');
            }
            toast('error', tx('readFail'));
        } else if (name === 'onSettingsChange') {
            toast('warning', tx('readFail'));
        } else return;
        refresh();
    }

    /** @param {PlMeta | null} meta @param {string} url */
    function confirmText(meta: PlMeta | null, url: string) {
        var lines = [meta ? tx('confirmRun', meta.name) : tx('confirmScript'), ''];
        if (meta) {
            var perms = meta.permissions.map(permLabel).concat(meta.unknownPermissions.map(function (w) { return w + ' (' + tx('unknownPerm') + ')'; }));
            if (perms.length) { lines.push(tx('confirmPerms')); perms.forEach(function (l) { lines.push('- ' + l); }); }
            else lines.push(tx('confirmNoPerms'));
            lines.push('');
        }
        lines.push(tx('confirmFull'));
        if (url && !isOfficialUrl(url)) lines.push('', tx('confirmThird', hostOf(url) || url));
        return lines.join('\n');
    }
    /** @param {PlCompat} c */
    function needText(c: PlCompat) { return c.reason === 'old' ? tx('needOld', c.need) : tx('needNew', c.need); }

    /* slot -> { u: URL, h: SHA-256 } of the third-party code last approved (lmPluginApproved) */
    var APPROVED_KEY = 'lmPluginApproved';
    /* JSON.parse's any (a compatibility boundary): the map is checked to be an object here, each entry by its reader */
    function approvedAll(): Record<string, PlApprovedIn> {
        var o = null;
        try { o = JSON.parse(lsGet(APPROVED_KEY) || 'null'); } catch (e) { }
        return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    }
    /** @param {number} n @param {string} url */
    function approvedSum(n: number, url: string) {
        var e = approvedAll()[n];
        return e && typeof e === 'object' && e.u === url && typeof e.h === 'string' ? e.h : '';
    }
    /** @param {number} n @param {string} url @param {string} sum */
    function setApprovedSum(n: number, url: string, sum: string) {
        var o = approvedAll(), out: Record<number, { u: string, h: string }> = {};
        for (var i = 1; i <= SLOTS; i++) if (i !== n && o[i] && typeof o[i] === 'object') out[i] = { u: String(o[i].u || ''), h: String(o[i].h || '') };
        out[n] = { u: url, h: sum };
        lsSet(APPROVED_KEY, JSON.stringify(out));
    }

    /* Asked by the slots before a script runs (sniff2 _lmUsGateRun). ask = the user loads it now
     * (Load button, a URL typed in, a switch here); otherwise it is the run at start. */
    /** @param {number | string} n @param {string | null | undefined} code @param {unknown} [ask] */
    function gate(n: number | string, code: string | null | undefined, ask?: unknown) {
        n = +n;
        if (!validSlot(n)) return false;
        code = typeof code === 'string' ? code : '';
        if (!code.trim()) return false;
        var raw = (lsGet('Userscript' + n) || '').trim();
        var pm = parseMeta(code), url = safeUrl(raw);
        var r = R(n);
        /* Durable per-slot reload barrier independent of r.opts (#133 S1). */
        if (r.reloadRequired) {
            r.status = 'reloadOn';
            r.fetchStatus = '';
            toast('error', tx('readFail'));
            refresh();
            return false;
        }
        /* fail closed: a URL that is not a plain http(s) address (//host/x.js, \\host\x.js,
         * https:\\host/x.js, a tab in the scheme) can still be fetched by the browser from a third
         * party, so it is refused as a declined confirm is, never run unchecked ('null': an old
         * empty value, as _lmUserscriptEnabled reads it) */
        if (raw && raw !== 'null' && !url) {
            if (typeof window._lmUserscriptSetEnabled === 'function') window._lmUserscriptSetEnabled(n, false);
            r.status = '';
            toast('warning', tx('badUrlToast', n)); refresh(); return false;
        }
        if (isExternalBotAddon(url || raw, code, pm.meta)) {
            if (typeof window._lmUserscriptSetEnabled === 'function') window._lmUserscriptSetEnabled(n, false);
            r.status = '';
            toast('warning', tx('botBlockedToast', n));
            refresh();
            return false;
        }
        if (pm.ok) {
            var c = compat(pm.meta, ogVer());
            if (!c.ok) {
                r.status = c.reason;
                /* pm.ok: meta is set */
                toast('warning', tx('notCompat', plNeed(pm.meta).name, needText(c)));
                refresh();
                return false;
            }
        }
        /* Bind approval to canonical URL + SHA-256 digest of reviewed code (#133 A3). */
        var third = !!url && !isOfficialUrl(url), sum = sha256(code);
        var changed = third && approvedSum(n, url) !== sum;
        if ((ask || changed) && !isConfirmed(n, url, sum) && (pm.ok || third)) {
            if (!window.confirm(confirmText(pm.ok ? pm.meta : null, url))) { refresh(); return false; }
        }
        confirmed[n] = { url: url, sum: sum };
        if (changed) setApprovedSum(n, url, sum);
        /* Stop any currently active / undisposed execution of this slot before replacing (#133 R1/S1/S2/T1/T2).
         * A script without synchronous onDisable cleanup (or throwing / returning a Promise) cannot unload
         * safely in-page, so lock reloadRequired and refuse hot replacement. A previously cleanly disposed
         * slot (r.disposed && r.status === 'stopped') does not re-invoke onDisable (T2). */
        var hasLiveExec = !r.disposed && (r.status === 'running' || r.status === 'injected' || (liveGen[n] && r.status !== 'stopped'));
        if (hasLiveExec) {
            var repDis = r.opts ? callOpt(n, 'onDisable') : 'absent';
            if (repDis !== 'ok') {
                r.reloadRequired = true;
                r.lifeGen = (r.lifeGen || 0) + 1;
                r.status = 'reloadOn';
                r.fetchStatus = '';
                r.opts = null;
                r.schema = [];
                r.id = '';
                liveGen[n] = 0;
                labSlot(n, 'gone');
                toast('error', tx('readFail'));
                refresh();
                return false;
            }
            r.disposed = true;
        }
        /* the slot's earlier script is over: its experiments end, the new run registers its own */
        labSlot(n, 'gone');
        r.lifeGen = (r.lifeGen || 0) + 1;
        r.status = '';
        r.fetchStatus = '';
        r.opts = null;
        r.schema = [];
        r.id = pm.ok ? plNeed(pm.meta).id : '';
        refresh();
        return true;
    }
    window._lmUsGate = gate;
    /* slot -> the execution generation of the script that runs there now (0: none); an async
     * LMPlugins.instance() handle registers only while its generation is the current one (#133 A6) */
    var liveGen: Record<number, number> = {};
    window._lmUsOnSlotResult = function (n: number, ok: boolean, execGen?: number) {
        if (!validSlot(n)) return;
        var r = R(n);
        /* Durable per-slot reload barrier independent of r.opts (#133 S1). */
        if (r.reloadRequired) {
            r.status = 'reloadOn';
            r.fetchStatus = '';
            toast('error', tx('readFail'));
            refresh();
            return;
        }
        r.fetchStatus = '';
        liveGen[n] = ok && typeof execGen === 'number' ? execGen : 0;
        if (!ok && r.opts && !r.disposed && r.status === 'running' && (typeof execGen !== 'number' || !r.execGen || r.execGen === execGen)) {
            /* #146 LM-PLUGIN-01: this run registered (ready()) and then threw: what it set up ends now, once (its
             * onDisable), else a reload is needed. It kept running with its status 'error', which the off switch,
             * the gate and Erase no longer disposed. */
            var failDis = callOpt(n, 'onDisable');
            r.lifeGen = (r.lifeGen || 0) + 1;
            if (failDis !== 'ok') {
                r.reloadRequired = true;
                r.status = 'reloadOn';
            } else {
                r.disposed = true;
                r.status = 'error';
            }
            labSlot(n, 'gone');
            refresh();
            return;
        }
        if (!ok) {
            r.status = 'error';
            r.disposed = false;
            labSlot(n, 'gone');
            refresh();
            return;
        }
        if (!r.status) {
            /* Distinguish legacy hookless injection ('injected') from verified ready() ('running', #133 S4). */
            r.status = r.opts ? 'running' : 'injected';
            r.disposed = false;
            refresh();
        }
    };
    window._lmUsSetFetchState = function (n: number, state: 'loading' | 'error' | '') {
        if (!validSlot(n)) return;
        var r = R(n);
        /* Durable per-slot reload barrier independent of r.opts (#133 S1). */
        if (r.reloadRequired) {
            r.status = 'reloadOn';
            r.fetchStatus = '';
            toast('error', tx('readFail'));
            refresh();
            return;
        }
        /* Keep pending fetch state separate from active runtime state so replacement fetches never hide r.status === 'running' (#133 R1). */
        r.fetchStatus = state;
        if (state === 'error') {
            if (r.status !== 'running' && !r.opts) r.status = 'error';
            toast('error', tx('readFail'));
        }
        refresh();
    };
    function invalidateSlot(n: number) {
        if (!validSlot(n)) return;
        cancelFetch(n);
        var r = rt[n];
        if (!r) return;
        var was = r.status === 'running' || r.status === 'injected';
        var needDispose = !r.disposed && (was || (liveGen[n] && r.status !== 'stopped'));
        var erDis = needDispose ? (r.opts ? callOpt(n, 'onDisable') : 'absent') : 'ok';
        r.lifeGen = (r.lifeGen || 0) + 1;
        r.opts = null;
        r.schema = [];
        r.id = '';
        if (erDis !== 'ok') {
            r.reloadRequired = true;
            r.status = 'reloadOn';
        } else {
            r.disposed = true;
            if (!r.reloadRequired) r.status = '';
        }
        labSlot(n, 'gone');
        r.fetchStatus = '';
        liveGen[n] = 0;
        delete confirmed[n];
        if (was) toast('info', tx('offToast', n));
        refresh();
    }
    window._lmUsOnSlotErase = invalidateSlot;

    /* ---------- the plugin side: LMPlugins.ready() ---------- */

    /* the slot and execution generation of the script that runs now (synchronously), else 0 */
    function currentExec(): { n: number, gen: number, text: string } {
        var cs = /** @type {HTMLScriptElement | null} */ ((document.currentScript) as HTMLScriptElement | null), text = cs && typeof cs.text === 'string' ? cs.text : '';
        var n = 0, execGen = 0;
        var attrSlot = cs && typeof cs.getAttribute === 'function' ? +(cs.getAttribute('data-lm-slot') || 0) : 0;
        var attrGen = cs && typeof cs.getAttribute === 'function' ? +(cs.getAttribute('data-lm-gen') || 0) : 0;
        if (validSlot(attrSlot)) {
            n = attrSlot;
            execGen = attrGen || 0;
        } else if (window._lmUsExecSlot && validSlot(window._lmUsExecSlot.slot)) {
            n = window._lmUsExecSlot.slot;
            execGen = window._lmUsExecSlot.gen || 0;
        } else {
            for (var i = 1; i <= SLOTS && !n; i++) if (text && ranCode(i) === text) n = i;
        }
        return { n: n, gen: execGen, text: text };
    }
    /** @param {unknown} opts the plugin's options (any: plugin data, checked where used) */
    function ready(opts: unknown) {
        var ex = currentExec();
        return readyAt(opts, ex.n, ex.gen, ex.text);
    }
    /* LMPlugins.instance(): called while the script runs (synchronously), it keeps the slot and
     * execution generation, so its ready() can come later (after an await or a timer) and still
     * registers on its own slot; a handle of a script the slot replaced, erased or stopped since
     * gets only the defaults, as outside a slot (#133 A6). ready() alone keeps working as before. */
    function instance() {
        var ex = currentExec(), n = ex.n, gen = ex.gen, text = ex.text;
        return {
            slot: validSlot(n) ? n : null,
            ready: function (opts: unknown) {
                var live = validSlot(n) && gen > 0 && slotEnabled(n) && (!rt[n] || rt[n].status !== 'stopped') &&
                    (liveGen[n] === gen || (window._lmUsExecSlot != null && window._lmUsExecSlot.slot === n && window._lmUsExecSlot.gen === gen));
                return live ? readyAt(opts, n, gen, text) : readyAt(opts, 0, 0, '');
            }
        };
    }
    /** @param {unknown} opts @param {number} n @param {number} execGen @param {string} text */
    function readyAt(opts: unknown, n: number, execGen: number, text: string) {
        opts = opts && typeof opts === 'object' ? opts : {};
        var schema = validateSchema((opts as Record<string, unknown>)['settings']);
        var pm = parseMeta(text || (validSlot(n) ? ranCode(n) || '' : ''));
        var id = pm.ok ? plNeed(pm.meta).id : '';
        if (!n || !id) {
            /* the console or a script without a header: only the defaults */
            return { id: null, get: /** @param {string} k */ function (k: string) { return cleanValues(schema, {})[k]; }, values: function () { return cleanValues(schema, {}); } };
        }
        var r = R(n);
        /* Durable per-slot reload barrier independent of r.opts (#133 S1). */
        if (r.reloadRequired) {
            r.status = 'reloadOn';
            r.fetchStatus = '';
            toast('error', tx('readFail'));
            refresh();
            return { id: null, get: /** @param {string} k */ function (k: string) { return cleanValues(schema, {})[k]; }, values: function () { return cleanValues(schema, {}); } };
        }
        r.lifeGen = (r.lifeGen || 0) + 1;
        r.execGen = execGen || r.execGen || 0;
        r.opts = opts as Record<string, unknown>;
        r.disposed = false;
        r.schema = schema;
        r.id = id;
        r.status = 'running';
        r.fetchStatus = '';
        refresh();
        var read = function () { return cleanValues(schema, lsGet(SET_KEY + id)); };
        return { id: id, get: /** @param {string} k */ function (k: string) { return read()[k]; }, values: read };
    }

    /* ---------- fetching ---------- */

    /** @param {string} url @param {AbortSignal | null} [signal] @returns {Promise<string>} */
    function fetchText(url: string, signal?: AbortSignal | null): Promise<string> {
        return new Promise(function (resolve, reject) {
            var done = false;
            var timer = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, 15000);
            var ok = /** @param {unknown} t */ function (t: unknown) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                var body = typeof t === 'string' ? t : String(t || '');
                if (!body.trim()) { reject(new Error('empty')); return; }
                resolve(body);
            };
            var bad = /** @param {unknown} e */ function (e: unknown) { if (done) return; done = true; clearTimeout(timer); reject(e || new Error('failed')); };
            try {
                fetch(url, { cache: 'no-store', credentials: 'omit', signal: signal || null }).then(function (r) {
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    if (!redirectOk(url, r.url, r.redirected)) throw new Error('redirected');
                    return r.text();
                }).then(ok, bad);
            } catch (e) { bad(e); }
        });
    }

    /* ---------- turning slots on and off ---------- */

    /** @param {number} n */
    function draftRevOf(n: number): number {
        if (typeof window._lmUsSyncDraftRev === 'function') {
            try { return window._lmUsSyncDraftRev(n); } catch (e) { }
        }
        return window._lmUsDraftRev && typeof window._lmUsDraftRev[n] === 'number' ? window._lmUsDraftRev[n] : 0;
    }

    /** @param {number} n @param {boolean} [askInGate] */
    function runNow(n: number, askInGate?: boolean) {
        if (!validSlot(n)) return;
        var $ = jq();
        if (!$) return;
        cancelFetch(n);
        var gen = fetchGen[n] || 0;
        var s = slot(n), r = R(n);
        var draftRevAtStart = draftRevOf(n);
        var draftAtStart = slotCode(n);
        var go = /** @param {string} [code] @param {boolean} [fromFetch] */ function (code?: string, fromFetch?: boolean) {
            if (fetchGen[n] !== gen) return;
            var body = typeof code === 'string' ? code : '';
            if (!body.trim()) {
                r.fetchStatus = 'error';
                if (r.status !== 'running' && !r.opts) r.status = 'error';
                toast('error', tx('readFail'));
                refresh();
                return;
            }
            if (fromFetch && (draftRevOf(n) !== draftRevAtStart || slotCode(n) !== draftAtStart)) {
                r.fetchStatus = '';
                refresh();
                return;
            }
            r.fetchStatus = '';
            var ta = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById('Userscripttexture' + n)) as HTMLTextAreaElement | null);
            if (ta) ta.value = body;
            if (fromFetch && typeof window._lmUsAcceptFetchedDraft === 'function') {
                try { window._lmUsAcceptFetchedDraft(n, body); } catch (e) { }
            }
            /* Remote code is NEVER pre-approved before gate checks digest + compat + user confirmation (#133 A3/M4). */
            window._lmUsAsk[n] = !!askInGate;
            $!('#userscriptBtn' + n).trigger(s.url ? 'click' : 'click');
        };
        if (s.url) {
            var expectedUrl = s.url;
            var ac = typeof AbortController === 'function' ? new AbortController() : null;
            fetchCtrl[n] = ac;
            r.fetchStatus = 'loading';
            refresh();
            fetchText(s.url, ac ? ac.signal : null).then(function (code) {
                if (fetchCtrl[n] === ac) fetchCtrl[n] = null;
                if (fetchGen[n] !== gen) return;
                r.fetchStatus = '';
                var cur = slot(n);
                if (!cur.enabled || cur.url !== expectedUrl) { refresh(); return; }
                go(code, true);
            }, function (err: Error | null | undefined) {
                if (fetchCtrl[n] === ac) fetchCtrl[n] = null;
                /* #146 LM-PLUGIN-03: a timeout (fetchText's 15 s) ends the transfer too: its own controller only,
                 * never a newer request's; after an error or an abort it changes nothing */
                if (ac) { try { ac.abort(); } catch (e) { } }
                if (fetchGen[n] !== gen) return;
                r.fetchStatus = 'error';
                if (r.status !== 'running' && !r.opts) r.status = 'error';
                if (!(err && err.name === 'AbortError')) toast('error', tx('readFail'));
                refresh();
            });
        } else go(slotCode(n));
    }
    /** @param {number | string} n @param {unknown} on @param {unknown} [skipConfirm] */
    function setSlotEnabled(n: number | string, on: unknown, skipConfirm?: unknown) {
        n = +n;
        if (!validSlot(n)) return false;
        var s = slot(n), r = R(n), desired = !!on;
        if (desired && s.empty) { refresh(); return false; }
        if (desired) {
            /* a slot whose prior disposal failed or ran async cannot start cleanly without reload (#133 S1/S2) */
            if (r.reloadRequired) { r.status = 'reloadOn'; toast('error', tx('readFail')); refresh(); return false; }
            /* a URL the start refuses (gate): not turned on, so no switch stays on with nothing run */
            if (s.badUrl) { refresh(); return false; }
            /* Idempotent enable: do not double-invoke onEnable or duplicate pending fetches (#133 M3). */
            if (s.enabled && (r.status === 'running' || r.status === 'injected' || r.fetchStatus === 'loading') && (s.url || ranCode(n) === slotCode(n))) {
                return true;
            }
            if (!s.url) {
                /* Local paste-only slot: check compat & confirmation on local code synchronously. */
                var localCode = slotCode(n);
                if (!localCode.trim()) { refresh(); return false; }
                if (s.meta) {
                    var c = compat(s.meta, ogVer());
                    if (!c.ok) { toast('warning', tx('notCompat', s.meta.name, needText(c))); refresh(); return false; }
                }
                if (!skipConfirm && !window.confirm(confirmText(s.meta, s.url))) { refresh(); return false; }
                confirmed[n] = { url: '', sum: sha256(localCode) };
            }
            if (typeof window._lmUserscriptSetEnabled === 'function') window._lmUserscriptSetEnabled(n, true);
            else lsSet('UserscriptEnabled' + n, '1');
            if (!s.url && ranCode(n) !== null && ranCode(n) === slotCode(n) && ((r.opts && typeof r.opts['onEnable'] === 'function') || (!r.disposed && (r.opts || r.id)))) {
                /* ran earlier in this page with identical code and plugin hooks: re-enable live; clear disposed
                 * before calling onEnable so partial effects before throw/rejection are tracked (#146 RA-20-06) */
                var actGen = r.lifeGen = (r.lifeGen || 0) + 1;
                r.disposed = false;
                r.status = 'running';
                var enRes = callOpt(n, 'onEnable');
                if (enRes === 'failed') {
                    if (typeof window._lmUserscriptSetEnabled === 'function') window._lmUserscriptSetEnabled(n, false);
                    else lsSet('UserscriptEnabled' + n, '0');
                    var rbRes = (r.lifeGen === actGen && r.opts) ? callOpt(n, 'onDisable') : 'ok';
                    r.lifeGen = (r.lifeGen || 0) + 1;
                    if (rbRes === 'ok') {
                        r.disposed = true;
                        r.status = 'error';
                        labSlot(n, 'off');
                    } else {
                        r.reloadRequired = true;
                        r.status = 'reloadOn';
                        labSlot(n, 'gone');
                    }
                    toast('error', tx('readFail'));
                    refresh();
                    return false;
                }
                if (enRes === 'ok') {
                    if (r.lifeGen === actGen && r.status === 'running') labSlot(n, 'on');
                } else {
                    if (r.opts && typeof r.opts['onDisable'] === 'function') {
                        r.reloadRequired = true;
                        r.status = 'reloadOn';
                        labSlot(n, 'gone');
                        if (typeof window._lmUserscriptSetEnabled === 'function') window._lmUserscriptSetEnabled(n, false);
                        else lsSet('UserscriptEnabled' + n, '0');
                        toast('error', tx('readFail'));
                        refresh();
                        return false;
                    } else {
                        r.status = r.opts ? 'running' : 'injected';
                    }
                }
            } else {
                /* Remote URL: defer confirm to gate() AFTER fetch completes so latest metadata/digest is reviewed (#133 M4). */
                runNow(n, !skipConfirm && !!s.url);
            }
        } else {
            cancelFetch(n);
            r.fetchStatus = '';
            if (lsGet('UserscriptEnabled' + n) !== '0') {
                if (typeof window._lmUserscriptSetEnabled === 'function') window._lmUserscriptSetEnabled(n, false);
                else lsSet('UserscriptEnabled' + n, '0');
            }
            var needOffDispose = !r.disposed && (r.status === 'running' || r.status === 'injected' || (liveGen[n] && r.status !== 'stopped' && ranCode(n) !== null));
            if (needOffDispose) {
                var disRes = r.opts ? callOpt(n, 'onDisable') : 'absent';
                r.lifeGen = (r.lifeGen || 0) + 1;
                if (disRes !== 'ok') {
                    r.reloadRequired = true;
                    r.status = 'reloadOn';
                    labSlot(n, 'gone');
                } else {
                    r.disposed = true;
                    r.status = 'stopped';
                    labSlot(n, 'off');
                }
                toast('info', tx('offToast', n));
            } else {
                if (!r.reloadRequired && r.status !== 'stopped') r.status = '';
                labSlot(n, r.reloadRequired ? 'gone' : 'off');
            }
        }
        refresh();
        return desired;
    }
    /* Erase script on a slot whose script runs in this page: it stops as when it is turned off
     * (a plugin that supports that at once, otherwise at the next start); it kept running */
    function erased() {
        for (var n = 1; n <= SLOTS; n++) {
            var r = rt[n];
            if (!r || ranCode(n) === null || !slot(n).empty) continue;
            invalidateSlot(n);
            if (window._lmUsRan) delete window._lmUsRan[n];
        }
    }

    /* ---------- the panel ---------- */

    /* the list of the 5 slots is the main view; the editor of one slot opens from its Edit button
     * (a separate Editor tab showed the same slots a second way) */
    var view: string | null = 'plugins', settingsFor = 0, opening = false;
    /* the plugin the settings form on screen was made for (renderSettings): Save checks it */
    var settingsOwner: { n: number, id: string, schema: PlSetting[] } | null = null;
    var el = function <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
        /* the one element builder, LM.ui.el (theme/ui-kit.js), looked up when called (this file can load first) */
        return plNeed(plNeed(window.LM && window.LM.ui).el)(tag, null, text, cls ? { 'class': cls } : undefined); /* cls: its class */
    };
    /** @param {string} text @param {string} act @param {number | null} [n] @param {string} [cls] */
    function btn(text: string, act: string, n?: number | null, cls?: string) {
        var b = el('button', 'btn btn-xs lm-us-btn' + (cls ? ' ' + cls : ''), text);
        b.type = 'button';
        b.setAttribute('data-act', act);
        if (n != null) b.setAttribute('data-n', String(n));
        return b;
    }
    function css() {
        /* the shared window look (LMexpress.js) */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        if (document.getElementById('lm-us-style')) return;
        var st = document.createElement('style');
        st.id = 'lm-us-style';
        st.textContent =
            /* the panel had a fixed 600px height: its background now grows with the content */
            '#userscripts{height:auto !important;min-height:600px;padding-bottom:8px}' +
            /* a menu panel: it had the menu colours and background of the moment it was made (inline), a
             * black border and white text; now the current menu theme (the menu opacity is on #helloContainer) */
            '#userscripts{background-color:var(--lm-pc,#00243e) !important;background-image:var(--lm-menu-bg,none) !important;background-size:cover !important;background-position:center !important;' + // i18n-ok: CSS
            'border:1px solid var(--lm-pc2,#002f52) !important;border-top:3px solid var(--lm-mc,#01d9cc) !important;border-radius:var(--lm-radius,6px);max-width:calc(100vw - 16px);box-sizing:border-box;color:var(--lm-tc,#fff);font-size:var(--lm-w-fs,12px)}' +
            '#userscripter1,#Userscriptshud2>.input-box{color:var(--lm-tc2,#fff) !important;font-size:var(--lm-w-fs,12px) !important}' +
            '#Userscriptshud2>h5{font-size:var(--lm-w-title,14px);font-weight:700;letter-spacing:1px;text-transform:uppercase}' +
            '#Userscriptshud2.lm-us-alt > :not(h5):not(#lm-us-bar):not(#lm-us-ext){display:none !important}' +
            '#lm-us-bar{display:flex;gap:4px;justify-content:center;flex-wrap:wrap;margin:0 0 6px}' +
            '#lm-us-bar button{min-height:var(--lm-w-ctl,28px);padding:3px 12px;font-size:var(--lm-w-fs,12px);font-family:inherit;color:var(--lm-tc,#fff);background:var(--lm-w-btn,rgba(255,255,255,.05));border:1px solid var(--lm-pc2,rgba(255,255,255,.25));border-radius:var(--lm-radius-s,4px)}' +
            '#lm-us-bar button.active{background:var(--lm-w-btn-h,rgba(255,255,255,.12));border-color:var(--lm-mc,rgba(255,255,255,.25));color:var(--lm-mc,#fff)}' +
            '#lm-us-ext{display:none;text-align:left;color:var(--lm-tc,#fff);font-size:12px;max-height:440px;overflow:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain;padding:0 2px}' +
            '#Userscriptshud2.lm-us-alt #lm-us-ext{display:block}' +
            '#lm-us-info{text-align:left;color:var(--lm-tc,#fff);font-size:11px;line-height:1.4;margin:4px 0 2px;padding:4px 6px;background:rgba(0,0,0,.25);border-radius:var(--lm-radius-s,3px)}' +
            '.lm-us-warn{border-left:3px solid #e6a23c;background:rgba(230,162,60,.15);padding:4px 7px;margin:0 0 6px;font-size:11px;line-height:1.4}' +
            '.lm-us-item{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 8px;padding:6px 4px;border-top:1px solid var(--lm-pc2,rgba(255,255,255,.15))}' +
            '.lm-us-main{flex:1;min-width:180px;word-break:break-word}' +
            '.lm-us-name{font-weight:600;font-size:12px}' +
            '.lm-us-name small{font-weight:normal;opacity:.7;margin-left:4px}' +
            '.lm-us-desc{opacity:.85}' +
            '.lm-us-meta{font-size:11px;opacity:.75}' +
            '.lm-us-perm{display:inline-block;font-size:10px;padding:0 5px;margin:1px 3px 1px 0;border-radius:8px;background:rgba(255,255,255,.15)}' +
            '.lm-us-perm.lm-us-unk{background:rgba(192,80,77,.5)}' +
            '.lm-us-bad{color:#ff9d94}' +
            '.lm-us-good{color:#9be3ad}' +
            '.lm-us-acts{display:flex;flex-wrap:wrap;align-items:center;gap:4px}' +
            /* the menu theme draws plain buttons white on white here */
            '.lm-us-btn{min-height:var(--lm-w-ctl,28px);padding:3px 10px !important;color:var(--lm-tc,#fff) !important;background:var(--lm-w-btn,rgba(255,255,255,.08)) !important;border:1px solid var(--lm-pc2,rgba(255,255,255,.35)) !important;border-radius:var(--lm-radius-s,4px)}' +
            /* the player's button colour 2 (success), not a fixed green */
            '.lm-us-btn.btn-success{background:rgba(60,158,90,.55) !important;background:color-mix(in srgb,var(--lm-btn2,#3c9e5a) 55%,transparent) !important;border-color:var(--lm-btn2,#3c9e5a) !important}' +
            '.lm-us-btn:disabled{opacity:.5}' +
            'label.lm-us-tg{display:inline-flex;align-items:center;gap:4px;margin:0;font-weight:normal;cursor:pointer;min-height:28px;color:var(--lm-tc,#fff)}' +
            'label.lm-us-tg input{width:18px;height:18px;margin:0}' +
            '#lm-us-ext input[type=text],#lm-us-ext input[type=number]{width:100%;box-sizing:border-box;min-height:var(--lm-w-ctl,28px);color:var(--lm-tc,#fff);background:var(--lm-w-field,rgba(0,0,0,.25));border:1px solid var(--lm-pc2,#002f52);border-radius:var(--lm-radius-s,4px);padding:3px 5px;font-family:inherit}' +
            '.lm-us-field{margin:6px 0}' +
            /* Lab experiments (lab.js): under the plugin that added them, or in the Experiments group */
            '.lm-us-labs{flex-basis:100%;padding:0 4px 0 12px}' +
            '.lm-us-lab{padding:2px 0}' +
            '.lm-us-lab .lm-us-meta{display:block;padding-left:22px}';
        document.head.appendChild(st);
    }
    /** @param {PlSlot} s @returns {{ t: string, bad?: boolean, good?: boolean }} */
    function statusOf(s: PlSlot): { t: string, bad?: boolean, good?: boolean } {
        var r = rt[s.n];
        if (s.meta) {
            var c = compat(s.meta, ogVer());
            if (!c.ok) return { t: c.reason === 'old' ? tx('stOld', c.need) : tx('stNew', c.need), bad: true };
        }
        var st = r ? r.status : '', fst = r ? r.fetchStatus : '';
        if (r && r.reloadRequired) return { t: tx('stReloadOn') };
        if (st === 'error') return { t: tx('readFail'), bad: true };
        if (st === 'running') return { t: tx('stRunning'), good: true };
        if (st === 'injected') return { t: tx('stInjected') };
        if (fst === 'error' && s.enabled) return { t: tx('readFail'), bad: true };
        if (st === 'stopped') return { t: tx('stStopped') };
        if (fst === 'error') return { t: tx('readFail'), bad: true };
        if (fst === 'loading') return { t: tx('stNotRun') };
        /* off too: its switch is greyed (it cannot be turned on), this says why */
        if (s.badUrl) return { t: tx('stBadUrl'), bad: true };
        if (!s.enabled) return { t: tx('stOff') };
        if (st === 'reloadOn') return { t: tx('stReloadOn') };
        if (ranCode(s.n) !== null) return { t: (r && r.opts) ? tx('stRunning') : tx('stInjected'), good: !!(r && r.opts) };
        return { t: tx('stNotRun') };
    }
    /** @param {Element} box @param {PlMeta} meta */
    function chips(box: Element, meta: PlMeta) {
        box.appendChild(document.createTextNode(tx('perms') + ': '));
        if (!meta.permissions.length && !meta.unknownPermissions.length) { box.appendChild(el('span', 'lm-us-perm', tx('noPerms'))); return; }
        meta.permissions.forEach(function (id) { box.appendChild(el('span', 'lm-us-perm', permLabel(id))); });
        meta.unknownPermissions.forEach(function (w) {
            var c = el('span', 'lm-us-perm lm-us-unk', w);
            c.title = tx('unknownPerm');
            box.appendChild(c);
        });
    }
    /** @param {PlMeta} meta */
    function versionLine(meta: PlMeta) {
        if (meta.minVersion == null && meta.maxVersion == null) return tx('compatAny');
        var r = [];
        if (meta.minVersion != null) r.push('\u2265 ' + meta.minVersion);
        if (meta.maxVersion != null) r.push('\u2264 ' + meta.maxVersion);
        return 'Legend Mod ' + r.join(', ');
    }
    /** @param {PlSlot} s */
    function sourceText(s: PlSlot) {
        if (s.pasted) return tx('pasted');
        if (!s.url) return '';
        return s.official ? tx('official') : tx('thirdParty', hostOf(s.url));
    }
    /* the header of a slot: name, version, author, description, permissions, compatibility, source */
    /** @param {Element} box @param {PlSlot} s @param {boolean} [withName] */
    function describe(box: Element, s: PlSlot, withName?: boolean) {
        var m = s.meta;
        if (withName) {
            var name = el('div', 'lm-us-name', (s.n ? s.n + '. ' : '') + (m ? m.name : (s.name || tx('slot', s.n))));
            if (m && m.version) name.appendChild(el('small', '', 'v' + m.version));
            if (m && m.author) name.appendChild(el('small', '', tx('by', m.author)));
            box.appendChild(name);
        }
        if (s.empty) { box.appendChild(el('div', 'lm-us-meta', tx('empty'))); return; }
        if (m && m.description) box.appendChild(el('div', 'lm-us-desc', m.description));
        if (m) { var p = el('div', 'lm-us-meta'); chips(p, m); box.appendChild(p); }
        var st = statusOf(s), info = el('div', 'lm-us-meta');
        info.appendChild(el('span', st.bad ? 'lm-us-bad' : st.good ? 'lm-us-good' : '', st.t));
        var rest = [m ? versionLine(m) : tx('noHeader'), sourceText(s)].filter(Boolean).join(' \u00b7 ');
        info.appendChild(document.createTextNode(' \u00b7 ' + rest));
        box.appendChild(info);
    }

    function renderInfo() {
        var box = document.getElementById('lm-us-info');
        if (!box) return;
        var sel = /** @type {HTMLSelectElement | null} */ ((document.getElementById('Userscriptpages3')) as HTMLSelectElement | null);
        var n = sel ? (+sel.value || 1) : 1;
        var s = slot(n);
        box.textContent = '';
        if (s.empty) { box.style.display = 'none'; return; }
        box.style.display = '';
        /* one short row here (the panel has a fixed height); the Plugins view shows the rest */
        var m = s.meta, st = statusOf(s);
        var acts = el('div', 'lm-us-acts');
        var line = el('span', 'lm-us-main');
        if (m) {
            line.appendChild(el('b', '', m.name + (m.version ? ' v' + m.version : '')));
            var np = m.permissions.length + m.unknownPermissions.length;
            line.appendChild(document.createTextNode(' \u00b7 ' + tx('perms') + ': ' + (np ? m.permissions.map(permLabel).concat(m.unknownPermissions).join(', ') : tx('noPerms')) + ' \u00b7 '));
        } else line.appendChild(document.createTextNode(tx('noHeader') + ' \u00b7 '));
        line.appendChild(el('span', st.bad ? 'lm-us-bad' : st.good ? 'lm-us-good' : '', st.t));
        acts.appendChild(line);
        acts.appendChild(toggleFor(s));
        if (rt[n] && rt[n].schema.length && s.enabled) acts.appendChild(btn(tx('settings'), 'settings', n));
        box.appendChild(acts);
    }
    /** @param {PlSlot} s */
    function toggleFor(s: PlSlot) {
        var tg = el('label', 'lm-us-tg'), cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = s.enabled;
        /* a refused URL cannot be turned on (a slot still on with one can be turned off) */
        cb.disabled = s.empty || (s.badUrl && !s.enabled);
        cb.setAttribute('data-slot-toggle', String(s.n));
        tg.appendChild(cb);
        tg.appendChild(document.createTextNode(tx('atStart')));
        return tg;
    }

    /** @typedef {{ id: string, name: string, description: string, enabled: boolean, slot: number, builtIn?: boolean }} PlLabItem  LMLab.list() */
    /* the Lab experiments (lab.js), [] before it is loaded */
    /** @returns {PlLabItem[]} */
    type PlLabItem = { id: string, name: string, description: string, enabled: boolean, slot: number, builtIn?: boolean };
    function experiments(): PlLabItem[] {
        var L = window.LMLab;
        try { return L && typeof L.list === 'function' ? L.list() : []; } catch (e) { return []; }
    }
    /* one experiment: the window's own switch (as "Runs at start"), stored by the Lab in 'lmLab' */
    /** @param {PlLabItem} x @param {boolean} fromPlugin */
    function labRow(x: PlLabItem, fromPlugin: boolean) {
        var row = el('div', 'lm-us-lab'), tg = el('label', 'lm-us-tg'), cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.id = 'lmLab-' + x.id;
        cb.checked = !!x.enabled;
        cb.setAttribute('data-lab-id', x.id);
        tg.appendChild(cb);
        tg.appendChild(document.createTextNode(x.name));
        row.appendChild(tg);
        var d = (x.description || '') + (fromPlugin ? (x.description ? ' \u00b7 ' : '') + lt('modules.lab.fromPlugin') : '');
        if (d) row.appendChild(el('span', 'lm-us-meta', d));
        return row;
    }
    /** @param {string} k */
    function lt(k: string) { return typeof window.lmT === 'function' ? window.lmT(k) : k; }
    /** @param {HTMLElement} body */
    function renderPlugins(body: HTMLElement) {
        body.appendChild(el('div', 'lm-us-warn', tx('warn')));
        /* no standing "reload to unload" note: turning a running slot off says it once (offToast) and its
         * row keeps saying it (stStopped / stReloadOn) (#229 N03) */
        var exps = experiments(), all = slots(), shown: Record<string, number> = Object.create(null);
        all.forEach(function (s) {
            var row = el('div', 'lm-us-item'), main = el('div', 'lm-us-main');
            row.setAttribute('data-slot', String(s.n));
            describe(main, s, true);
            row.appendChild(main);
            var acts = el('div', 'lm-us-acts');
            if (!s.empty) acts.appendChild(toggleFor(s));
            if (rt[s.n] && rt[s.n].schema.length && s.enabled) acts.appendChild(btn(tx('settings'), 'settings', s.n));
            acts.appendChild(btn(tx('edit'), 'edit', s.n));
            row.appendChild(acts);
            /* the experiments this plugin added */
            var mine = s.empty ? [] : exps.filter(function (x) { return x.slot === s.n; });
            if (mine.length) {
                var labs = el('div', 'lm-us-labs');
                mine.forEach(function (x) { shown[x.id] = 1; labs.appendChild(labRow(x, false)); });
                row.appendChild(labs);
            }
            body.appendChild(row);
        });
        /* the others (Legend Mod's own, or added outside a slot's start) and the reset, while
         * there is any experiment */
        if (!exps.length) return;
        var g = el('div', 'lm-us-item'), gm = el('div', 'lm-us-main');
        g.id = 'lm-us-exps';
        gm.appendChild(el('div', 'lm-us-name', lt('pkg.lb2.experiments')));
        gm.appendChild(el('div', 'lm-us-meta', lt('modules.lab.intro')));
        g.appendChild(gm);
        var ga = el('div', 'lm-us-acts');
        var rb = btn(lt('pkg.lb2.resetAll'), 'labReset', null, 'btn-danger');
        rb.id = 'lm-lab-reset';
        ga.appendChild(rb);
        g.appendChild(ga);
        var rest = exps.filter(function (x) { return !shown[x.id]; });
        if (rest.length) {
            var labs = el('div', 'lm-us-labs');
            rest.forEach(function (x) { labs.appendChild(labRow(x, !x.builtIn)); });
            g.appendChild(labs);
        }
        body.appendChild(g);
    }
    /** @param {HTMLElement} body */
    function renderSettings(body: HTMLElement) {
        var n = settingsFor, r = rt[n], s = slot(n);
        if (!r || !r.schema.length || !r.id) { settingsFor = 0; settingsOwner = null; render(); return; }
        settingsOwner = { n: n, id: r.id, schema: r.schema };
        body.appendChild(el('div', 'lm-us-name', (s.meta ? s.meta.name : tx('slot', n)) + ' \u00b7 ' + tx('settings')));
        var vals = cleanValues(r.schema, lsGet(SET_KEY + r.id));
        r.schema.forEach(function (f) {
            var box = el('div', 'lm-us-field');
            if (f.type === 'checkbox') {
                var lb = el('label', 'lm-us-tg'), cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = !!vals[f.key];
                cb.setAttribute('data-key', f.key);
                lb.appendChild(cb);
                lb.appendChild(document.createTextNode(f.label));
                box.appendChild(lb);
            } else {
                box.appendChild(el('div', '', f.label));
                var i = document.createElement('input');
                i.type = f.type === 'number' ? 'number' : 'text';
                if (f.type === 'number') { i.min = String(f.min); i.max = String(f.max); } else i.maxLength = /** @type {number} */ ((f.maxLength) as number); /* a text setting has one */
                i.value = String(vals[f.key]);
                i.setAttribute('data-key', f.key);
                box.appendChild(i);
            }
            body.appendChild(box);
        });
        var acts = el('div', 'lm-us-acts');
        acts.appendChild(btn(tx('save'), 'saveSettings', n, 'btn-success'));
        acts.appendChild(btn(tx('back'), 'back'));
        body.appendChild(acts);
    }

    function render() {
        var hud = document.getElementById('Userscriptshud2'), ext = document.getElementById('lm-us-ext');
        if (!hud || !ext) return;
        if (settingsFor && view === 'editor') view = 'plugins';
        hud.classList.toggle('lm-us-alt', view !== 'editor');
        var bs = document.querySelectorAll('#lm-us-bar button');
        for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('active', bs[i].getAttribute('data-view') === view);
        /* "All slots" only while a slot is edited */
        var ab = document.getElementById('lm-us-allslots');
        if (ab) ab.style.display = view === 'editor' ? '' : 'none';
        renderInfo();
        if (view === 'editor') return;
        var top = ext.scrollTop;
        ext.textContent = '';
        if (settingsFor) renderSettings(ext);
        else renderPlugins(ext);
        ext.scrollTop = top;
    }
    var refreshTimer = 0;
    function refresh() {
        if (refreshTimer) return;
        /* several changes can come at once (a script's ready(), the gate, a toggle) */
        refreshTimer = setTimeout(function () { refreshTimer = 0; if (!settingsFor) render(); }, 0);
    }

    /** @param {string | null} act @param {number} n @param {string | null} [_id] */
    function onAct(act: string | null, n: number, _id?: string | null) {
        var $ = jq();
        if (act === 'edit') {
            settingsFor = 0;
            view = 'editor';
            if ($ && $('#Userscriptpages3').length) {
                $('#Userscriptpages3').val(String(n || 1));
                try { if (typeof window.userscriptpages === 'function') window.userscriptpages(); } catch (e) { }
            }
            render();
        } else if (act === 'settings') {
            if (rt[n] && rt[n].schema.length) { settingsFor = n; view = 'plugins'; render(); }
        } else if (act === 'back') { settingsFor = 0; render(); }
        else if (act === 'saveSettings') {
            var r = rt[n];
            if (!r || !r.id) return;
            /* #146 LM-PLUGIN-02: the form is of the plugin it was made for (slot, id and settings list): one that
             * a new script replaced meanwhile saves nothing for the new one; the new plugin's form is shown */
            var fo = settingsOwner;
            if (!fo || fo.n !== n || fo.id !== r.id || fo.schema !== r.schema) { settingsFor = r.schema.length ? n : 0; render(); return; }
            var raw: Record<string, string | boolean> = {}, inputs: NodeListOf<HTMLInputElement> = document.querySelectorAll('#lm-us-ext [data-key]');
            for (var i = 0; i < inputs.length; i++) {
                var k = /** @type {string} */ ((inputs[i].getAttribute('data-key')) as string); /* selected by it */
                raw[k] = inputs[i].type === 'checkbox' ? inputs[i].checked : inputs[i].value;
            }
            var vals = cleanValues(r.schema, raw);
            if (!lsSet(SET_KEY + r.id, JSON.stringify(vals))) { toast('error', tx('storeFail')); return; }
            if (callOpt(n, 'onSettingsChange', vals) === 'failed') {
                toast('warning', tx('readFail'));
            } else {
                toast('success', tx('saved'));
            }
            settingsFor = 0;
            render();
        } else if (act === 'labReset') { if (window.LMLab && typeof window.LMLab.reset === 'function') window.LMLab.reset(); }
    }

    /* adds the view switch, the header line and the Plugins area to the panel */
    function mount() {
        var hud = document.getElementById('Userscriptshud2');
        if (!hud) return false;
        if (document.getElementById('lm-us-bar')) return true;
        css();
        var h5 = hud.querySelector('h5');
        var bar = el('div');
        bar.id = 'lm-us-bar';
        [['plugins', 'plugins']].forEach(function (v) {
            var b = el('button', '', tx(v[1]));
            b.type = 'button';
            b.setAttribute('data-view', v[0]);
            bar.appendChild(b);
        });
        /* back from the editor of one slot to the list (the slot's Edit button opens the editor) */
        var all = el('button', '', tx('allSlots'));
        all.type = 'button';
        all.id = 'lm-us-allslots';
        all.setAttribute('data-view', 'plugins');
        all.style.display = 'none';
        bar.insertBefore(all, bar.firstChild);
        var ext = el('div');
        ext.id = 'lm-us-ext';
        setDir(bar);
        setDir(ext);
        if (h5 && h5.nextSibling) { hud.insertBefore(bar, h5.nextSibling); hud.insertBefore(ext, bar.nextSibling); }
        else { hud.appendChild(bar); hud.appendChild(ext); }
        var info = el('div');
        info.id = 'lm-us-info';
        setDir(info);
        var sel = document.getElementById('Userscriptpages3');
        var box = sel && sel.closest ? sel.closest('.input-box') : null;
        if (box && box.parentNode) box.parentNode.insertBefore(info, box.nextSibling);
        else hud.appendChild(info);
        var panel = document.getElementById('userscripts') || hud;
        panel.addEventListener('click', function (e) {
            var t = /** @type {Element} */ ((e.target) as Element);
            var vb = t.closest ? t.closest('#lm-us-bar button') : null;
            if (vb) { e.preventDefault(); view = vb.getAttribute('data-view'); settingsFor = 0; render(); return; }
            var a: HTMLButtonElement | null = t.closest ? t.closest('#lm-us-ext [data-act], #lm-us-info [data-act]') : null; /* btn() buttons */
            /* no data-n: +null, 0 */
            if (a && !a.disabled) { e.preventDefault(); onAct(a.getAttribute('data-act'), +/** @type {string} */ ((a.getAttribute('data-n')) as string) || 0, a.getAttribute('data-id')); }
        });
        panel.addEventListener('change', function (e) {
            var t = /** @type {HTMLInputElement | null} */ ((e.target) as HTMLInputElement | null);
            if (t && t.hasAttribute && t.hasAttribute('data-slot-toggle')) setSlotEnabled(+/** @type {string} */ ((t.getAttribute('data-slot-toggle')) as string), t.checked);
            else if (t && t.hasAttribute && t.hasAttribute('data-lab-id')) { if (window.LMLab && typeof window.LMLab.set === 'function') window.LMLab.set(t.getAttribute('data-lab-id') || '', t.checked); }
            else if (t && (t.id === 'Userscriptpages3' || /^Userscript/.test(t.id || ''))) refresh();
        });
        /* the header line follows what is typed or erased in the editor; code cleared from a slot
         * whose script runs stops it as Erase does (the slot is empty then: no switch to turn it off) */
        panel.addEventListener('focusout', function (e) { if (e.target && /^Userscript/.test(/** @type {Element} */ ((e.target) as Element).id || '')) setTimeout(function () { erased(); refresh(); }, 50); });
        /* the menu's User Scripts button opens the list of slots again (not the last slot edited) */
        var ob = document.getElementById('OpenuserScripts');
        if (ob) ob.addEventListener('click', function () { if (!opening && view === 'editor') { view = 'plugins'; settingsFor = 0; render(); } });
        /* a language change: the views and the header line again in the new language */
        if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () {
            setDir(bar); setDir(ext); setDir(info);
            for (var i = 0; i < bar.children.length; i++) bar.children[i].textContent = bar.children[i].id === 'lm-us-allslots' ? tx('allSlots') : tx(/** @type {string} */ ((bar.children[i].getAttribute('data-view')) as string)) /* every view button has one */;
            render();
        });
        var eb = document.getElementById('EraseScripter');
        if (eb) eb.addEventListener('click', function () { setTimeout(function () { erased(); refresh(); }, 50); });
        render();
        return true;
    }

    /* opens the User Scripts panel (LMLab.open: 'experiments' shows the plugins view scrolled to
     * the experiments) */
    /** @param {string} [v] 'editor', 'experiments' or the list */
    function open(v?: string) {
        var $ = jq();
        /* the list of slots unless a view is asked for */
        view = v === 'editor' ? v : 'plugins';
        settingsFor = 0;
        try { if (window.application && typeof window.application.showMenu === 'function') window.application.showMenu(); } catch (e) { }
        /* the click below is this call's own: it keeps the view asked for */
        opening = true;
        try {
            if ($ && $('#OpenuserScripts').length) $('#OpenuserScripts').trigger('click');
            else if ($) {
                if (typeof lmMenuPanelsHide === 'function') lmMenuPanelsHide();
                else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').hide();
                $('#userscripts').show();
            }
        } finally { opening = false; }
        mount();
        render();
        if (v === 'experiments') {
            var ext = document.getElementById('lm-us-ext');
            var at = document.querySelector('#lm-us-ext .lm-us-labs') || document.getElementById('lm-us-exps');
            if (ext && at) ext.scrollTop += at.getBoundingClientRect().top - ext.getBoundingClientRect().top;
        }
        /* in front of a window already open (it opened behind them) */
        if (window.LMWinStack) window.LMWinStack.front(document.getElementById('overlays'));
    }
    function isOpen() {
        var u = document.getElementById('userscripts');
        return !!(u && u.offsetParent !== null && u.style.display !== 'none');
    }
    function close() {
        if (typeof window.closeuserscripts === 'function') { try { window.closeuserscripts(); } catch (e) { } }
    }

    window.LMPlugins = {
        ready: ready,
        instance: instance,
        open: open,
        close: close,
        isOpen: isOpen,
        /* the 5 slots with their header and state */
        list: function () {
            return slots().map(function (s) {
                var r = rt[s.n];
                return { slot: s.n, id: s.meta ? s.meta.id : '', name: s.meta ? s.meta.name : s.name, version: s.meta ? s.meta.version : '', empty: s.empty, enabled: s.enabled, status: r ? r.status : '', registered: !!(r && r.opts), compatible: s.meta ? compat(s.meta, ogVer()).ok : true };
            });
        },
        setEnabled: /** @param {number} n @param {unknown} on @param {unknown} [skipConfirm] */ function (n: number, on: unknown, skipConfirm?: unknown) { return setSlotEnabled(n, !!on, !!skipConfirm); },
        /* redraws the window (lab.js after an experiment was added or switched) */
        _refresh: refresh,
        _pure: pure
    };

    /* the panel is built by LMexpress/modules/userscripts/userscripts.js once the menu exists */
    var tries = 0;
    (function wait() {
        /* and once LM.ui.el (theme/ui-kit.js, a module list that can load after this file) builds its elements */
        if ((window.LM && window.LM.ui && window.LM.ui.el && mount()) || ++tries > 240) return;
        setTimeout(wait, 500);
    })();
})();
