// @ts-check
/* deltio.js — the delt.io protocol family: Delta's own client protocol (ProtocolDelta of its game server).
 * Ported from Delta's source and used with the Delta author's permission:
 *   DeltaClient/js/Providers/Protocols/DeltaProtocol.obf.ts (the messages both ways),
 *   DeltaServer/assembly/antibot/Session.ts (the client xor, the 241 challenges, parseUrl),
 *   DeltaServer/assembly/antibot/algorithmHandshake.ts and assembly/utils/ProtocolUtils.ts (murmur2,
 *   rotateKey, xorBuffer), DeltaClient/js/Providers/ProtocolUtils.ts (the LZ4 block of opcode 255),
 *   DeltaServer/src/utils/isValidFingerprint.obf.ts (the fingerprint form), assembly/antibot/deepcheck.ts
 *   (performance_taper, the answer to a Tamper challenge).
 *
 * One codec for every connection that plays a delt.io server: the main connection (adapters.deltio
 * below, from LM.connect / onOpen / onMessage) and a multibox unit (spect/unit-socket.js). Nothing here
 * draws or keeps a world: Delta's messages become the agar.io packets Legend Mod already reads
 * (handleMessage of the connection), and the agar.io packets Legend Mod sends become Delta's.
 *   - hello: [126][u32 123456] then [255][u32 47] (Delta's client protocol and minimum version), plain;
 *     every later packet is xored with murmur2(host + "47", 255), the key stepped (rotateKey) per packet;
 *   - the socket's subprotocol is a fingerprint of Delta's form (32 hex digits, isValidFingerprint),
 *     made once for this browser;
 *   - 241: the Handshake challenge is answered with algorithmHandshake, a Tamper with the timer
 *     resolution class; remote code (Repl, 251) is never run;
 *   - 100: the player's Delta sign-in (LM.delta below) goes once after the hello, as Delta's client sends its
 *     bearer token (DeltaProtocol.obf.ts sendToken), on P1 and a player unit only;
 *   - 71-73, 76: Delta's items (use result, inventory, buff slots, catalog) are kept per link; the player uses
 *     an item by hand through LM.delta (70 use, 74 unuse, 75 toggle), as Delta's DeltaItems.tsx does;
 *   - 226 / 227: Delta's ping both ways (the server drops a client without a ping for 10 s);
 *   - a world update (16) keeps Delta's record layout (the agar.io one) with the eat and remove lists
 *     counted; a player cell gets its colour and name from the player table (7), own cells (the
 *     player ids the server gave, 62) are announced as opcode 32 first; the leaderboard (53, player ids)
 *     becomes agar.io's rows; 17, 64 (the border) and 69 go through as they are.
 * Owner rules for delt.io (2026-12-15): no bots of any kind and no autoplay (only the player's own
 * input goes out: spawn, spectate, mouse, split, feed), at most 2 players (P1 and one unit).
 * Every refusal or failure is logged with the [delt.io] prefix.
 */
var LM_DELTIO_PROTOCOL = 123456;
var LM_DELTIO_VERSION = 47;
/* at most this many bytes after decompression (opcode 255): a bigger claim is a broken packet */
var LM_DELTIO_MAX_INFLATE = 4 * 1024 * 1024;
var LM_DELTIO_PING_MS = 3000;

(function () {
    var adapters = window.lmProtocolAdapters = window.lmProtocolAdapters || /** @type {LmProtocolAdapters} */ (({}) as LmProtocolAdapters);
    var enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
    var dec = typeof TextDecoder === 'function' ? new TextDecoder() : null;
    /* one line per kind and page for the notices that repeat (captcha, remote code, automation) */
    var said: Record<string, boolean> = {};
    function log(kind: string, text: string, err?: boolean): void {
        if (kind && said[kind]) return;
        if (kind) said[kind] = true;
        try { (err ? console.error : console.warn)('%c[delt.io]%c ' + text, 'color:#e44', 'color:inherit'); } catch (e) { }
    }

    /* ---- Delta's hashes (assembly/utils/ProtocolUtils.ts), unchanged ---- */
    function murmur2(str: string, seed: number): number {
        var l = str.length, h = seed ^ l, i = 0, k = 0;
        while (l >= 4) {
            k = (str.charCodeAt(i++) & 0xff) | ((str.charCodeAt(i++) & 0xff) << 8) | ((str.charCodeAt(i++) & 0xff) << 16) | ((str.charCodeAt(i++) & 0xff) << 24);
            k = (k & 0xffff) * 0x5bd1e995 + ((((k >>> 16) * 0x5bd1e995) & 0xffff) << 16);
            k ^= k >>> 24;
            k = (k & 0xffff) * 0x5bd1e995 + ((((k >>> 16) * 0x5bd1e995) & 0xffff) << 16);
            h = ((h & 0xffff) * 0x5bd1e995 + ((((h >>> 16) * 0x5bd1e995) & 0xffff) << 16)) ^ k;
            l -= 4;
        }
        /* the tail bytes (Delta's switch 3 / 2 / 1 with fall-through, as its client writes it) */
        if (l === 3) h ^= (str.charCodeAt(i + 2) & 0xff) << 16;
        if (l >= 2) h ^= (str.charCodeAt(i + 1) & 0xff) << 8;
        if (l >= 1) {
            h ^= str.charCodeAt(i) & 0xff;
            h = (h & 0xffff) * 0x5bd1e995 + ((((h >>> 16) * 0x5bd1e995) & 0xffff) << 16);
        }
        h ^= h >>> 13;
        h = (h & 0xffff) * 0x5bd1e995 + ((((h >>> 16) * 0x5bd1e995) & 0xffff) << 16);
        h ^= h >>> 15;
        return h >>> 0;
    }
    function rotateKey(k: number): number {
        k = (k & 0xffff) * 0x5bd1e995 + (((k >>> 16) * 0xe995) << 16);
        k = (Math.imul((k >>> 24) ^ k, 1540483477) | 0) ^ 114296087;
        k = Math.imul((k >>> 13) ^ k, 1540483477) | 0;
        k = (k >>> 15) ^ k;
        return k;
    }
    /* assembly/antibot/algorithmHandshake.ts (the server checks the same sum) */
    function handshakeSum(hostSeed: number, clientKey: number, fp: string, issuedAt: number): number {
        var h1 = fp.length, diff = 0;
        while (((h1 -= 2), h1 + 2)) fp.charCodeAt(h1) < fp.charCodeAt(h1 + 1) ? diff++ : diff--;
        var acc = (clientKey ^ 0x4187 ^ diff) | 0;
        var salt = rotateKey((issuedAt | 0) ^ (fp.length << 5) ^ (hostSeed | 0));
        var state = (acc ^ salt) & 7;
        var i = 0, rounds = fp.length + 8;
        while (rounds-- > 0) {
            var b = i < fp.length ? fp.charCodeAt(i++) & 0xff : (salt >>> ((rounds & 3) << 3)) & 0xff;
            switch (state) {
                case 0:
                    acc ^= rotateKey((b ^ salt) | 0);
                    salt = rotateKey((salt ^ 0x9e3779b9) | 0);
                    state = (acc ^ salt) & 7;
                    break;
                case 1:
                    acc = rotateKey((acc + b + (salt & 0xff)) | 0);
                    state = (salt >>> ((acc & 3) << 3)) & 7;
                    break;
                case 2:
                    acc ^= ((b << 1) | (b >>> 7)) & 0xff;
                    acc = rotateKey((acc ^ salt) | 0);
                    state = (acc >>> 28) & 7;
                    break;
                case 3:
                    salt ^= rotateKey((acc ^ (b << 8)) | 0);
                    acc = (acc + ((salt ^ b) | 0)) | 0;
                    state = (salt >>> 17) & 7;
                    break;
                case 4:
                    acc = (((acc << 5) | (acc >>> 27)) ^ rotateKey((b ^ rounds) | 0)) | 0;
                    state = ((acc ^ rounds) >>> 9) & 7;
                    break;
                case 5:
                    salt = (salt + rotateKey((b + 0x6d) | 0)) | 0;
                    acc ^= rotateKey((salt ^ acc) | 0);
                    state = (salt ^ acc) & 7;
                    break;
                case 6:
                    acc = rotateKey((acc ^ (b << ((state & 3) + 1))) | 0);
                    salt = (salt + ((b << 24) | (b << 16) | (b << 8) | b)) | 0;
                    state = (acc >>> 5) & 7;
                    break;
                default:
                    acc ^= rotateKey((b ^ (salt >>> 3)) | 0);
                    salt = rotateKey((salt + 0x85ebca6b + rounds) | 0);
                    state = ((acc ^ salt) >>> 13) & 7;
                    break;
            }
        }
        acc ^= rotateKey(salt ^ (issuedAt | 0));
        acc = rotateKey(acc ^ (fp.length << 16));
        acc ^= rotateKey(hostSeed | 0);
        return acc;
    }
    /* Session.ts parseUrl: host name (no port, no user) + path without its last slash, no query / hash */
    function parseUrl(url: string): string {
        var pe = url.indexOf('://'), start = pe === -1 ? 0 : pe + 3;
        var at = url.indexOf('@', start);
        if (at !== -1) start = at + 1;
        var slash = url.indexOf('/', start), endHost = slash === -1 ? url.length : slash;
        var host = url.substring(start, endHost), colon = host.indexOf(':');
        if (colon !== -1) host = host.substring(0, colon);
        var ps = slash === -1 ? url.length : slash, hash = url.indexOf('#', ps), q = url.indexOf('?', ps), pEnd = url.length;
        if (hash !== -1 && (q === -1 || hash < q)) pEnd = hash;
        else if (q !== -1) pEnd = q;
        var p = ps === url.length ? '' : url.substring(ps, pEnd);
        if (p.length > 0 && p.charCodeAt(p.length - 1) === 47) p = p.substring(0, p.length - 1);
        return host + p;
    }
    /* isValidFingerprint.obf.ts: 16 bytes in hex, byte i of each 5 (0, 5, 10, 15) is byte i+2 ^ byte i+3
     * (past the end: 0) */
    function validFp(fp: unknown): boolean {
        if (typeof fp !== 'string' || !/^[0-9a-f]{32}$/i.test(fp)) return false;
        for (var i = 0; i < 16; i += 5) {
            var a = i + 2 < 16 ? parseInt(fp.substr((i + 2) * 2, 2), 16) : 0, b = i + 3 < 16 ? parseInt(fp.substr((i + 3) * 2, 2), 16) : 0;
            if (parseInt(fp.substr(i * 2, 2), 16) !== (a ^ b)) return false;
        }
        return true;
    }
    /* a fingerprint of that form from rnd (0 <= rnd() < 1) */
    function makeFp(rnd: () => number): string {
        var s: number[] = [];
        for (var i = 0; i < 16; i++) s.push(Math.floor(rnd() * 256) & 255);
        for (var j = 0; j < 16; j += 5) s[j] = (j + 2 < 16 ? s[j + 2] || 0 : 0) ^ (j + 3 < 16 ? s[j + 3] || 0 : 0);
        return s.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('');
    }
    /* this browser's fingerprint: made once and kept (a blocked storage: one per page) */
    var pageFp = '';
    function fingerprint(): string {
        if (pageFp) return pageFp;
        var kept = '';
        try { kept = String((window.lmStore || window.localStorage).getItem('lmDeltioFp') || ''); } catch (e) { }
        pageFp = validFp(kept) ? kept.toLowerCase() : makeFp(Math.random);
        if (pageFp !== kept) { try { (window.lmStore || window.localStorage).setItem('lmDeltioFp', pageFp); } catch (e) { } }
        return pageFp;
    }
    /* deepcheck.ts performance_taper: how finely the timer ticks (0 fine ... 8 frozen) */
    function taper(): number {
        var n = 100, s: number[] = [];
        for (var i = 0; i < n; i++) s.push(typeof performance !== 'undefined' ? performance.now() : Date.now());
        s.sort(function (a, b) { return a - b; });
        var u = 1;
        for (var j = 1; j < n; j++) if ((s[j] || 0) - (s[j - 1] || 0) > 0) u++;
        var r = u / n;
        return r > 0.9 ? 0 : r > 0.8 ? 1 : r > 0.6 ? 2 : r > 0.4 ? 3 : r > 0.25 ? 4 : r > 0.1 ? 5 : r > 0.05 ? 6 : r > 0.02 ? 7 : 8;
    }
    /* hsl (s, l in %) to 0xRRGGBB: the colour of a pellet the server sends without one (Delta's client) */
    function hsl(hDeg: number, s: number, l: number): number {
        s /= 100; l /= 100;
        var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((hDeg / 60) % 2 - 1)), m = l - c / 2, r = 0, g = 0, b = 0;
        if (hDeg < 60) { r = c; g = x; } else if (hDeg < 120) { r = x; g = c; } else if (hDeg < 180) { g = c; b = x; }
        else if (hDeg < 240) { g = x; b = c; } else if (hDeg < 300) { r = x; b = c; } else { r = c; b = x; }
        return (Math.round((r + m) * 255) << 16) | (Math.round((g + m) * 255) << 8) | Math.round((b + m) * 255);
    }
    function foodColor(id: number): number {
        return hsl((((id % 360) << 15) + (id % 33)) % 360, 100, 51);
    }

    /* ---- bytes ---- */
    function utf8(s: string): Uint8Array {
        if (enc) return enc.encode(s);
        var t = unescape(encodeURIComponent(s)), u = new Uint8Array(t.length);
        for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i);
        return u;
    }
    function text(b: Uint8Array): string {
        if (dec) return dec.decode(b);
        var t = '';
        for (var i = 0; i < b.length; i++) t += String.fromCharCode(b[i] || 0);
        try { return decodeURIComponent(escape(t)); } catch (e) { return t; }
    }
    /* a growing byte list (one per message) */
    function Out() {
        var a: number[] = [];
        return {
            a: a,
            u8(v: number) { a.push(v & 255); },
            u16(v: number) { a.push(v & 255, (v >>> 8) & 255); },
            u32(v: number) { a.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255); },
            bytes(b: Uint8Array) { for (var i = 0; i < b.length; i++) a.push(b[i] || 0); },
            varint(v: number) { var z = ((v << 1) ^ (v >> 31)) >>> 0; while (z > 127) { a.push((z & 0x7f) | 0x80); z >>>= 7; } a.push(z); },
            done(): Uint8Array { return new Uint8Array(a); }
        };
    }
    function zEnd(b: Uint8Array, at: number): number {
        for (var n = b.length; at < n; at++) if (b[at] === 0) return at;
        return -1;
    }
    function cut(): never { throw new RangeError('delt.io: message cut short'); }

    /* the LZ4 block of opcode 255 ([255][u32 length][block]), Delta's uncompressMessage with bounds */
    function inflate(b: Uint8Array): Uint8Array {
        if (b.length < 5) cut();
        var len = ((b[1] || 0) | ((b[2] || 0) << 8) | ((b[3] || 0) << 16) | ((b[4] || 0) << 24)) >>> 0;
        if (len < 1 || len > LM_DELTIO_MAX_INFLATE) throw new RangeError('delt.io: compressed size ' + len);
        var out = new Uint8Array(len), i = 5, j = 0, n = b.length;
        while (i < n) {
            var token = b[i++] || 0, lit = token >> 4;
            if (lit > 0) {
                var l = lit + 240;
                while (l === 255) { if (i >= n) cut(); l = b[i++] || 0; lit += l; }
                if (i + lit > n || j + lit > len) cut();
                out.set(b.subarray(i, i + lit), j); i += lit; j += lit;
                if (i === n) break;
            }
            if (i + 2 > n) cut();
            var off = (b[i] || 0) | ((b[i + 1] || 0) << 8); i += 2;
            if (off === 0 || off > j) cut();
            var ml = token & 15, l2 = ml + 240;
            while (l2 === 255) { if (i >= n) cut(); l2 = b[i++] || 0; ml += l2; }
            var pos = j - off, end = j + ml + 4;
            if (end > len) cut();
            while (j < end) out[j++] = out[pos++] || 0;
        }
        return j === len ? out : out.subarray(0, j);
    }

    /* ---- a link: one socket's codec state ---- */
    function link(url: string, fp: string): LmDeltioLink {
        var host = parseUrl(String(url || ''));
        return {
            host: host, fp: fp,
            hostSeed: murmur2(host, 202),
            keyNext: murmur2(host + LM_DELTIO_VERSION, 255),
            key: 0,
            pids: [], players: new Map(), own: new Set(),
            pingId: 0, pingAt: 0, rtt: -1,
            established: false, serverName: '', spawnNick: null, unknown: 0,
            tokenSent: false, items: itemsState()
        };
    }
    /* a link's items (Delta's DeltaProtocol fields catalog, inventory, buffs, lastUse) */
    function itemsState(): LmDeltaLinkItems {
        return { families: new Map(), defs: new Map(), inventory: new Map(), buffs: new Map(), lastUse: null, reqId: 1, action: null, seen: false };
    }
    /* at most this many entries per list of one link (a bigger message keeps the first ones) */
    var LM_DELTA_MAX_ENTRIES = 1024;
    /* the hello: the two plain packets (the xor key starts after the 255, as Delta's Session does) */
    function hello(): Uint8Array[] {
        var a = Out(); a.u8(126); a.u32(LM_DELTIO_PROTOCOL);
        var b = Out(); b.u8(255); b.u32(LM_DELTIO_VERSION);
        return [a.done(), b.done()];
    }
    /* the bytes of one packet as they go on the wire (xored once the key is armed, the key stepped);
     * the 255 hello arms the key for the next packet */
    function wire(l: LmDeltioLink, p: Uint8Array): Uint8Array {
        var o = new Uint8Array(p);
        if (l.key !== 0) {
            for (var i = 0; i < o.length; i++) o[i] = (o[i] || 0) ^ ((l.key >>> ((i % 4) * 8)) & 0xff);
            l.key = rotateKey(l.key);
        } else if (o[0] === 255 && l.keyNext !== 0) l.key = l.keyNext;
        return o;
    }
    function ping(l: LmDeltioLink, now: number): Uint8Array {
        var o = Out();
        l.pingId = (l.pingId + 1) >>> 0;
        l.pingAt = now;
        o.u8(226); o.u32(l.pingId); o.u32(now >>> 0);
        return o.done();
    }
    /* automation is on (autoplay, dance): nothing of the player's goes out (owner rule) */
    function automationOn(): string {
        if (window.autoPlay === true) return 'autoplay';
        var lm = window.legendmod;
        if (lm && lm.dance) return 'dance';
        return '';
    }

    /* Legend Mod's agar.io packet as Delta's (not xored), or null when it does not go to delt.io.
     * pid: the player id of the sending connection (0: none yet). */
    function toServer(l: LmDeltioLink, b: Uint8Array): Uint8Array | null {
        if (!b.length) return null;
        var op = b[0], pid = l.pids.length ? (l.pids[0] || 0) : 0, o = Out();
        if (op === 0 || op === 16 || op === 17 || op === 21) {
            var auto = automationOn();
            if (auto) { log('auto-' + auto, (auto === 'autoplay' ? 'Autoplay' : 'Dance') + ' is not allowed on delt.io servers: input not sent'); return null; }
        }
        switch (op) {
            case 0: {
                /* spawn: [0][u16 player][nick\0] (the agar.io '<skin>nick' loses its skin part) */
                var nick = (text(b.subarray(1)).split('\u0000')[0] || '').replace(/^<[^>]*>/, '');
                if (!pid) { l.spawnNick = nick; return null; }
                var nb = utf8(nick);
                if (nb.length > 96) { var cutAt = 96; while (cutAt > 0 && ((nb[cutAt] || 0) & 0xc0) === 0x80) cutAt--; nb = nb.subarray(0, cutAt); }
                o.u8(0); o.u16(pid); o.bytes(nb); o.u8(0);
                return o.done();
            }
            case 1: o.u8(1); return o.done();
            case 18: o.u8(18); return o.done();
            case 16: {
                /* cursor: [16][i32 x][i32 y][u16 player][i8 0][i8 0] (13 bytes, no screen clamp) */
                if (b.length < 9) return null;
                o.u8(16); o.bytes(b.subarray(1, 9)); o.u16(pid); o.u8(0); o.u8(0);
                return o.done();
            }
            case 17: if (!pid) return null; o.u8(17); o.u16(pid); o.u8(1); return o.done();
            case 21: if (!pid) return null; o.u8(21); o.u16(pid); return o.done();
            default:
                /* bot split / eject / bot switch (22-24), the agar.io hello (254 / 255), chat (99),
                 * tokens (102) and every Legend Mod opcode: never to delt.io */
                if (op === 22 || op === 23 || op === 24) log('bots', 'Bots are not allowed on delt.io servers: bot command not sent');
                return null;
        }
    }

    /* items: one of Delta's item messages (71-73, 76) changed the link's items */
    interface LmDeltioIn { agar: Uint8Array[]; reply: Uint8Array[]; items?: boolean; }
    /* One server message: the agar.io packets for the connection (in order) and the replies (not
     * xored) for the server. Throws a RangeError for a message cut short (the caller counts it). */
    function fromServer(l: LmDeltioLink, b: Uint8Array, now: number, res?: LmDeltioIn, depth?: number): LmDeltioIn {
        var r: LmDeltioIn = res || { agar: [], reply: [] };
        if (!b.length) return r;
        var op = b[0] || 0, at = 1, n = b.length, o = Out();
        var u16 = function (): number { if (at + 2 > n) cut(); var v = (b[at] || 0) | ((b[at + 1] || 0) << 8); at += 2; return v; };
        var u32 = function (): number { if (at + 4 > n) cut(); var v = ((b[at] || 0) | ((b[at + 1] || 0) << 8) | ((b[at + 2] || 0) << 16) | ((b[at + 3] || 0) << 24)) >>> 0; at += 4; return v; };
        var str = function (): string { var e = zEnd(b, at); if (e < 0) cut(); var s = text(b.subarray(at, e)); at = e + 1; return s; };
        var varint = function (): number { var res2 = 0, k = 0, x = 0; do { if (at >= n) cut(); x = b[at++] || 0; if (k < 5) res2 |= (x & 0x7f) << (7 * k); k++; } while (x & 0x80); res2 >>>= 0; return ((res2 >>> 1) ^ -(res2 & 1)) | 0; };
        switch (op) {
            case 255:
                if ((depth || 0) > 0) cut();
                return fromServer(l, inflate(b), now, r, 1);
            case 16: {
                /* records until id 0, eats (eater, eaten) until 0, removals until 0 */
                var recs: Uint8Array[] = [], own: number[] = [];
                for (; ;) {
                    var id = u32();
                    if (!id) break;
                    if (at + 11 > n) cut();
                    var body = b.subarray(at, at + 10), flags = b[at + 10] || 0;
                    at += 11;
                    var ext = 0;
                    if (flags & 0x80) { if (at >= n) cut(); ext = b[at++] || 0; }
                    var rgb = -1, skin: Uint8Array | null = null, name: Uint8Array | null = null, acc = 0;
                    if (flags & 2) { if (at + 3 > n) cut(); rgb = ((b[at] || 0) << 16) | ((b[at + 1] || 0) << 8) | (b[at + 2] || 0); at += 3; }
                    if (flags & 4) { var se = zEnd(b, at); if (se < 0) cut(); skin = b.subarray(at, se); at = se + 1; }
                    if (flags & 8) { var ne = zEnd(b, at); if (ne < 0) cut(); name = b.subarray(at, ne); at = ne + 1; }
                    if (ext & 4) acc = u32();
                    var pl = acc ? l.players.get(acc) : undefined;
                    if (pl) {
                        if (rgb < 0) rgb = pl.color;
                        if (!name && pl.name) name = utf8(pl.name);
                    }
                    if (rgb < 0 && (ext & 1)) rgb = foodColor(id);
                    var f2 = flags | (rgb >= 0 ? 2 : 0) | (name ? 8 : 0);
                    var rec = Out();
                    rec.u32(id); rec.bytes(body); rec.u8(f2);
                    if (f2 & 0x80) rec.u8(ext);
                    if (rgb >= 0) { rec.u8(rgb >>> 16); rec.u8(rgb >>> 8); rec.u8(rgb); }
                    if (skin) { rec.bytes(skin); rec.u8(0); }
                    if (name) { rec.bytes(name); rec.u8(0); }
                    if (ext & 4) rec.u32(acc);
                    recs.push(rec.done());
                    if (acc && l.pids.indexOf(acc) !== -1 && !l.own.has(id)) own.push(id);
                }
                var eats: number[] = [];
                for (; ;) {
                    var eater = u32();
                    if (!eater) break;
                    eats.push(eater, u32());
                }
                var rem: number[] = [];
                for (; ;) {
                    var gone = u32();
                    if (!gone) break;
                    rem.push(gone);
                }
                /* (Delta's debug tables after it are only sent on request: never asked for) */
                for (var oi = 0; oi < own.length; oi++) {
                    var ownId = own[oi] || 0, p32 = Out();
                    l.own.add(ownId);
                    p32.u8(32); p32.u32(ownId);
                    r.agar.push(p32.done());
                }
                o.u8(16);
                o.u16(Math.min(eats.length / 2, 65535));
                for (var ei = 0; ei < eats.length && ei < 2 * 65535; ei++) o.u32(eats[ei] || 0);
                for (var ri = 0; ri < recs.length; ri++) o.bytes(recs[ri] as Uint8Array);
                o.u32(0);
                o.u16(Math.min(rem.length, 65535));
                for (var mi = 0; mi < rem.length && mi < 65535; mi++) o.u32(rem[mi] || 0);
                for (var di = 1; di < eats.length; di += 2) l.own.delete(eats[di] || 0);
                for (var dj = 0; dj < rem.length; dj++) l.own.delete(rem[dj] || 0);
                r.agar.push(o.done());
                return r;
            }
            case 7:
                /* the player table: [u16 id][u8 flags] (+ [u24 colour][name\0] when added or updated) until id 0 */
                for (; ;) {
                    var pid = u16();
                    if (!pid) break;
                    if (at >= n) cut();
                    var pf = b[at++] || 0;
                    if (pf & 0x06) {
                        if (at + 3 > n) cut();
                        var col = ((b[at] || 0) << 16) | ((b[at + 1] || 0) << 8) | (b[at + 2] || 0);
                        at += 3;
                        l.players.set(pid, { color: col, name: str() });
                    } else if (pf & 0x08) l.players.delete(pid);
                }
                return r;
            case 17: case 69:
                r.agar.push(b);
                return r;
            case 53: {
                /* the leaderboard: player ids until 0, as agar.io rows (2 name, 4 id, 8 own) */
                o.u8(53);
                for (; ;) {
                    var lid = u16();
                    if (!lid) break;
                    var lp = l.players.get(lid);
                    o.u8(2 | 4 | (l.pids.indexOf(lid) !== -1 ? 8 : 0));
                    o.bytes(utf8(lp ? lp.name : '')); o.u8(0);
                    o.u32(lid);
                }
                r.agar.push(o.done());
                return r;
            }
            case 64: {
                /* the border (4 f64) goes on; the server name after 4 more bytes is logged once */
                if (n < 33) cut();
                r.agar.push(b.slice(0, 33));
                if (n > 37) { at = 37; try { var sn = str(); if (sn && sn !== l.serverName) { l.serverName = sn; console.log('%c[delt.io]%c Server: ' + sn, 'color:#0a0', 'color:inherit'); } } catch (eN) { } }
                l.established = true;
                return r;
            }
            case 62: {
                var mine = u32();
                if (mine && l.pids.indexOf(mine) === -1) l.pids.push(mine);
                /* a Play pressed before the server gave a player id goes now (the latest one only) */
                if (l.spawnNick !== null && l.pids.length) {
                    var sp = toServer(l, (function () { var q = Out(); q.u8(0); q.bytes(utf8(l.spawnNick || '')); return q.done(); })());
                    l.spawnNick = null;
                    if (sp) r.reply.push(sp);
                }
                return r;
            }
            case 63: {
                var lost = u32(), li = l.pids.indexOf(lost);
                if (li !== -1) l.pids.splice(li, 1);
                /* no player left on this connection: ask for one (Delta's quick respawn), once per removal */
                if (li !== -1 && !l.pids.length) { o.u8(62); r.reply.push(o.done()); }
                return r;
            }
            case 128:
                log('', 'Server message: ' + str(), true);
                return r;
            case 14: {
                if (at >= n) cut();
                var cv = b[at] || 0;
                if (cv === 0) { o.u8(15); o.u8(0); o.u8(0); r.reply.push(o.done()); }
                else {
                    log('captcha', 'The server asks for a captcha (type ' + cv + '). Legend Mod cannot show it: spawning stays locked on this server.');
                    /* #264 DCE-03: a count only */
                    if (typeof window.lmDiagCode === 'function') window.lmDiagCode('deltio.captcha', undefined, undefined, {
                        stage: 'handshake', outcome: 'captcha', obj: 'deltio', code: Math.max(0, Math.min(9999, cv || 0)), state: 'menu'
                    });
                }
                return r;
            }
            case 226: {
                /* the server's ping: [226][u32 seq][u32 sent] -> [227][seq][sent][received][sent now] */
                var seq = u32(), sent = u32();
                o.u8(227); o.u32(seq); o.u32(sent); o.u32(now >>> 0); o.u32(now >>> 0);
                r.reply.push(o.done());
                return r;
            }
            case 227: {
                var s2 = u32(), reqAt = u32(), srvIn = u32(), srvOut = u32();
                if (s2 === l.pingId) {
                    var rtt = (((now >>> 0) - reqAt) | 0) - ((srvOut - srvIn) | 0);
                    if (rtt >= 0) l.rtt = rtt;
                }
                return r;
            }
            case 241: {
                if (at >= n) cut();
                var modes = b[at++] || 0;
                if (modes & 1) {
                    /* Handshake: the server's key xor our host seed, its time; the sum goes back */
                    var raw = varint(), issued = varint();
                    o.u8(241); o.u8(1); o.varint(handshakeSum(l.hostSeed, (raw ^ l.hostSeed) | 0, l.fp, issued));
                    r.reply.push(o.done());
                }
                if (modes & 4) log('repl', 'The server sent code to run: Legend Mod never runs remote code (ignored)');
                if (modes & 8) { var t8 = Out(); t8.u8(241); t8.u8(8); t8.u8(taper()); r.reply.push(t8.done()); }
                return r;
            }
            case 251:
                log('repl', 'The server sent code to run: Legend Mod never runs remote code (ignored)');
                return r;
            /* Delta's items, read as DeltaProtocol.obf.ts reads them: a message too short for its fields ends
             * the reading where it is (as Delta's reader), never the connection */
            case 71: {
                /* a use, unuse or toggle result: [u32 request][u8 code][u32 item][u32 family][i32 count][u32 ready in s] */
                if (at + 21 > n) return r;
                var it71 = l.items;
                u32();
                var code = b[at++] || 0, uItem = u32(), uFam = u32(), uCount = u32() | 0, uReady = u32();
                var owned = it71.inventory.get(uItem);
                if (owned) { owned.count = uCount; owned.readyAt = uReady > 0 ? now + uReady * 1000 : 0; }
                it71.lastUse = { code: code, itemId: uItem, family: uFam, action: it71.action };
                it71.action = null;
                r.items = true;
                return r;
            }
            case 72: {
                /* the inventory: [u32 request] then [u32 item][i32 count][u32 ready in s] until item 0, then the
                 * deleted items until 0 */
                if (at + 4 > n) return r;
                var inv = l.items.inventory;
                u32();
                while (at + 4 <= n) {
                    var iid = u32();
                    if (!iid) break;
                    if (at + 8 > n) break;
                    var iCount = u32() | 0, iReady = u32();
                    if (inv.size >= LM_DELTA_MAX_ENTRIES && !inv.has(iid)) continue;
                    inv.set(iid, { id: iid, count: iCount, readyAt: iReady > 0 ? now + iReady * 1000 : 0 });
                }
                while (at + 4 <= n) {
                    var del = u32();
                    if (!del) break;
                    inv.delete(del);
                }
                l.items.seen = true;
                r.items = true;
                return r;
            }
            case 73: {
                /* the buff slots: [u32 request] then [u32 family][u32 item][u32 left s][u8 flags] until family 0
                 * (flags: 1 on, 2 can toggle, 4 can unuse) */
                if (at + 4 > n) return r;
                var bf = l.items.buffs;
                u32();
                bf.clear();
                while (at + 4 <= n) {
                    var fam = u32();
                    if (!fam) break;
                    if (at + 9 > n) break;
                    var bItem = u32(), left = u32(), bFlags = b[at++] || 0;
                    if (bf.size >= LM_DELTA_MAX_ENTRIES) continue;
                    bf.set(fam, {
                        family: fam, itemId: bItem, expiresAt: left > 0 ? now + left * 1000 : 0,
                        enabled: (bFlags & 1) !== 0, canToggle: (bFlags & 2) !== 0, canUnuse: (bFlags & 4) !== 0
                    });
                }
                l.items.seen = true;
                r.items = true;
                return r;
            }
            case 76: {
                /* the catalog: families [u32 id][code\0][title\0][icon\0] until id 0, then items [u32 id][u32 family]
                 * [u8 flags][i32 cost][u32 cooldown s][u32 duration s][code\0][title\0][icon\0] until id 0
                 * (flags: 1 clear on death, 2 clear on spawn, 4 can unuse, 8 can toggle) */
                var zs = function (): string | null { var e = zEnd(b, at); if (e < 0) { at = n; return null; } var s = text(b.subarray(at, e)); at = e + 1; return s; };
                var families = new Map<number, LmDeltaFamily>(), defs = new Map<number, LmDeltaItemDef>();
                while (at + 4 <= n) {
                    var fid = u32();
                    if (!fid) break;
                    var fc = zs(), ft = zs(), fi = zs();
                    if (fc === null || ft === null || fi === null) break;
                    if (families.size < LM_DELTA_MAX_ENTRIES) families.set(fid, { id: fid, code: fc, title: ft, icon: fi });
                }
                while (at + 4 <= n) {
                    var did = u32();
                    if (!did) break;
                    if (at + 21 > n) break;
                    var dFam = u32(), dFlags = b[at++] || 0, cost = u32() | 0, cd = u32(), dur = u32();
                    var dc = zs(), dt = zs(), dIcon = zs();
                    if (dc === null || dt === null || dIcon === null) break;
                    if (defs.size >= LM_DELTA_MAX_ENTRIES) continue;
                    defs.set(did, {
                        id: did, family: dFam, cost: cost, cooldownSec: cd, durationSec: dur,
                        clearOnDeath: (dFlags & 1) !== 0, clearOnSpawn: (dFlags & 2) !== 0,
                        canUnuse: (dFlags & 4) !== 0, canToggle: (dFlags & 8) !== 0,
                        code: dc, title: dt, icon: dIcon
                    });
                }
                l.items.families = families;
                l.items.defs = defs;
                r.items = true;
                return r;
            }
            default:
                /* widgets (2), stats (13, 74), positions (55), quadtree (56), captcha result (15) */
                l.unknown++;
                return r;
        }
    }

    /* Sends Legend Mod's agar.io packet on a delt.io socket: translated, a ping first when one is due,
     * xored. false when nothing went out (not for delt.io, or the socket refused it). */
    function send(sock: { send(data: ArrayBufferLike): void } | null | undefined, l: LmDeltioLink, view: ArrayBufferView): boolean {
        if (!sock || !view || !view.buffer) return false;
        var b = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
        l.spawnNick = b[0] === 0 ? null : l.spawnNick;
        var p = toServer(l, b);
        /* a spawn before the server gave this connection a player id waits for it (opcode 62): queued */
        if (!p) return b[0] === 0 && l.spawnNick !== null;
        var now = Date.now();
        if (l.key !== 0 && now - l.pingAt >= LM_DELTIO_PING_MS && !lmSendViewBytes(sock, wire(l, ping(l, now)))) return false;
        return lmSendViewBytes(sock, wire(l, p));
    }
    /* One socket message: the replies go out on sock (with a ping when due), the agar.io packets are
     * returned for the connection to read. A cut message throws a RangeError. */
    function receive(sock: { send(data: ArrayBufferLike): void } | null | undefined, l: LmDeltioLink, data: ArrayBuffer): Uint8Array[] {
        var now = Date.now();
        var res = fromServer(l, new Uint8Array(data), now);
        if (sock) {
            for (var i = 0; i < res.reply.length; i++) lmSendViewBytes(sock, wire(l, res.reply[i] as Uint8Array));
            if (l.key !== 0 && now - l.pingAt >= LM_DELTIO_PING_MS) lmSendViewBytes(sock, wire(l, ping(l, now)));
        }
        if (res.items) delta.linkItems(l);
        return res.agar;
    }
    /* The hello on an open socket, then the player's Delta sign-in when there is one (Delta's onOpen:
     * version, protocol, token); true when the hello went out */
    function open(sock: { send(data: ArrayBufferLike): void } | null | undefined, l: LmDeltioLink): boolean {
        var h = hello();
        var ok = !!sock && lmSendViewBytes(sock, wire(l, h[0] as Uint8Array)) && lmSendViewBytes(sock, wire(l, h[1] as Uint8Array));
        if (ok) sendToken(sock, l);
        return ok;
    }
    /* [100][token\0]: Delta's sendToken. The server reads it only at 33 to 100 bytes (canRead(32), maxLength(100));
     * null for a token it would refuse */
    function tokenPacket(token: string): Uint8Array | null {
        var tb = utf8(String(token || ''));
        if (tb.length + 2 < 33 || tb.length + 2 > 100 || tb.indexOf(0) !== -1) return null;
        var o = Out();
        o.u8(100); o.bytes(tb); o.u8(0);
        return o.done();
    }
    /* The player's Delta sign-in on one delt.io socket, once per link and only after the hello (the server takes
     * a token only once per connection); true when it went out */
    function sendToken(sock: LmDeltioSocket, l: LmDeltioLink): boolean {
        if (!sock || l.tokenSent || l.key === 0) return false;
        var t = delta.gameToken();
        if (!t) return false;
        var p = tokenPacket(t);
        if (!p) { log('token', 'The Delta sign-in has an unexpected form: not sent to the server', true); return false; }
        if (!lmSendViewBytes(sock, wire(l, p))) return false;
        l.tokenSent = true;
        return true;
    }
    /* One item request of the player (Delta's useItem 70, unuseItem 74, toggleBuff 75): [op][u32 request][u32 id] */
    function itemPacket(l: LmDeltioLink, op: number, id: number): Uint8Array {
        var o = Out();
        o.u8(op); o.u32(l.items.reqId); o.u32(id);
        l.items.reqId = (l.items.reqId + 1) >>> 0 || 1;
        return o.done();
    }
    /* A delt.io socket closed. A close 1007 (Delta: "Unexpected message format", e.g. "Invalid
     * protocol") is this client rejected: one [delt.io] line, and true (the caller does not retry).
     * Before the server's border, its Private list entry is hidden for this session. */
    function closed(l: LmDeltioLink | null | undefined, url: string, ev: { code?: number; reason?: string } | null | undefined): boolean {
        var code = ev && typeof ev.code === 'number' ? ev.code : 0, why = ev && ev.reason ? String(ev.reason) : '';
        var rejected = code === 1007 || /invalid protocol|version mismatch/i.test(why);
        if (!rejected) {
            log('', 'Connection closed: code=' + (code || '?') + (why ? ' reason="' + why + '"' : '') + ' url=' + url);
            return false;
        }
        var first = !l || !l.established;
        /* #264 DCE-03: a count only, by whether the connection had been established (no address, no reason text) */
        if (typeof window.lmDiagCode === 'function') window.lmDiagCode('deltio.refused', first ? 'at-start' : 'later', undefined, {
            stage: first ? 'handshake' : 'open', outcome: 'refused', obj: 'deltio', code: Math.max(0, Math.min(9999, code || 0)),
            state: first ? 'connecting' : 'playing',
            vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible'
        });
        log('', 'The server refused this client (code ' + code + (why ? ', "' + why + '"' : '') + ') at ' + url +
            (first ? ': its list entry is hidden for this session, no automatic retry' : ': no automatic retry'), true);
        if (first && typeof window._lmDeltioListHide === 'function') window._lmDeltioListHide(url);
        return true;
    }
    /* The owner rule (2026-12-15): on a delt.io connection nothing automatic plays. kind: what was asked
     * for ('autoplay', 'dance', 'bots'); true when it is refused (logged once per kind). */
    function noAuto(kind?: string): boolean {
        var lm = window.legendmod;
        if (!lm || lm.serverType !== 'deltio') return false;
        if (kind) log('refuse-' + kind, (kind === 'bots' ? 'Bots are' : kind === 'dance' ? 'Dance is' : 'Autoplay is') + ' not allowed on delt.io servers');
        return true;
    }
    /* at most this many players (P1 and units) on a delt.io connection */
    var LM_DELTIO_MAX_PLAYERS = 2;
    /* A multibox unit may connect to delt.io: it is the only player unit with a socket (P1 is the other). */
    function unitAllowed(unit: { player?: boolean; socket?: WebSocket | null; _lmRemoved?: boolean }): boolean {
        var list = window.spects || [], others = 0;
        for (var i = 0; i < list.length; i++) {
            var u = list[i];
            if (!u || u === unit || !u.player || u._lmRemoved) continue;
            if (u.socket && u.socket.readyState <= 1) others++;
        }
        return others + 2 <= LM_DELTIO_MAX_PLAYERS;
    }

    /* ---- LM.delta: the player's Delta account and items (one owner, #267) ----
     * The account is Delta's own: its better-auth at api.delt.io, called as Delta's client calls it
     * (DeltaClient/js/Providers/Delta/DeltaApi.ts): credentials included, the bearer token in Authorization, a
     * new token from the set-auth-token header. Email and password go only to that API and are never kept.
     * Google: Delta's own popup (GoogleAuthApi.loginWithGoogle, Delta's client id), then its ID token to the
     * same API; Google accepts that only on the origins Delta registered for its client.
     * The token is a secret: kept only in lmDeltaAuth (never exported or synced: settings-io.ts
     * SYNC_SECRET_RE), sent only to api.delt.io and to delt.io game sockets (opcode 100 above).
     * The items are what the delt.io server sends P1's connection (71-73, 76); the player uses them by hand.
     * Supporter (decided, reversible): signed in, and a delt.io server showed this account owning an item or
     * an active buff in the last 30 days. Cosmetic only: the Premium line with a Delta supporter badge
     * (boot/premium.ts) and the special effects of a licence (app-ppv7.ts); never score, rank or gameplay. */
    var DELTA_API = 'https://api.delt.io/api/auth';
    var DELTA_SHOP = 'https://i.delt.io/shop';
    var DELTA_GOOGLE_CLIENT = '231339435300-bul8uu00l2vki36imo79s9rvecdgkjs6.apps.googleusercontent.com';
    var DELTA_KEY = 'lmDeltaAuth';
    var DELTA_TIMEOUT_MS = 15000;
    var DELTA_GOOGLE_MS = 120000;
    var DELTA_SUPPORTER_MS = 30 * 24 * 3600 * 1000;
    /* Delta's UseCode names, by code (DeltaProtocol.obf.ts) */
    var DELTA_USE_CODES = ['Ok', 'Unknown', 'NotOwned', 'FamilyBusy', 'Cooldown', 'Unusable', 'NotActive', 'NotEnough', 'Syncing'];

    interface LmDeltaRecord { t: string; s: number; n: string; }
    interface LmDeltaHttp { status: number; data: unknown; token: string; }
    function rec(): LmDeltaRecord | null {
        try {
            var raw = localStorage.getItem(DELTA_KEY);
            var v: unknown = raw ? JSON.parse(raw) : null;
            if (v && typeof v === 'object') {
                var o = v as Record<string, unknown>;
                if (typeof o['t'] === 'string' && o['t']) {
                    var s = o['s'];
                    return { t: o['t'], s: typeof s === 'number' && isFinite(s) && s > 0 ? s : 0, n: typeof o['n'] === 'string' ? o['n'].slice(0, 64) : '' };
                }
            }
        } catch (e) { }
        return null;
    }
    function keep(r: LmDeltaRecord | null): void {
        try { if (r) localStorage.setItem(DELTA_KEY, JSON.stringify(r)); else localStorage.removeItem(DELTA_KEY); } catch (e) { }
    }
    function field(d: unknown, k: string): unknown {
        return d && typeof d === 'object' ? (d as Record<string, unknown>)[k] : undefined;
    }
    function strOf(v: unknown): string { return typeof v === 'string' ? v : ''; }
    /* One call of Delta's auth API; every call settles (an answer, or status 0 for no answer: offline, refused by
     * the browser (CORS), or DELTA_TIMEOUT_MS) */
    function api(path: string, method: 'GET' | 'POST', body: unknown, token: string): Promise<LmDeltaHttp> {
        var none: LmDeltaHttp = { status: 0, data: null, token: '' };
        if (typeof fetch !== 'function') return Promise.resolve(none);
        var ctl = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = setTimeout(function () { if (ctl) ctl.abort(); }, DELTA_TIMEOUT_MS);
        var headers: Record<string, string> = {};
        if (token) headers['Authorization'] = 'Bearer ' + token;
        var init: RequestInit = { method: method, headers: headers, credentials: 'include' };
        if (body !== undefined) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
        if (ctl) init.signal = ctl.signal;
        var call: Promise<LmDeltaHttp>;
        try { call = fetch(DELTA_API + path, init).then(function (res) {
            var t = '';
            try { t = String(res.headers.get('set-auth-token') || ''); } catch (e) { }
            return res.text().then(function (tx) {
                var d: unknown = null;
                try { d = tx ? JSON.parse(tx) : null; } catch (e) { }
                return { status: res.status, data: d, token: t };
            });
        }); } catch (e) { call = Promise.resolve(none); }
        return call.catch(function () { return none; }).then(function (x) { clearTimeout(timer); return x; });
    }
    function result(ok: boolean, code: LmDeltaResultCode, message?: string): LmDeltaResult {
        return { ok: ok, code: code, message: message || '' };
    }
    /* P1's delt.io connection while it is open */
    function p1(): { l: LmDeltioLink; sock: WebSocket } | null {
        var lm = window.legendmod;
        if (!lm || lm.serverType !== 'deltio' || !lm._lmDl) return null;
        var s = lm.socket;
        if (!s || s.readyState !== 1) return null;
        return { l: lm._lmDl, sock: s };
    }
    /* every open delt.io player socket: P1 and its player unit */
    function openLinks(): Array<{ l: LmDeltioLink; sock: WebSocket }> {
        var out: Array<{ l: LmDeltioLink; sock: WebSocket }> = [], c = p1();
        if (c) out.push(c);
        var list = window.spects || [];
        for (var i = 0; i < list.length; i++) {
            var u = list[i];
            if (u && u._lmDl && u.socket && u.socket.readyState === 1) out.push({ l: u._lmDl, sock: u.socket });
        }
        return out;
    }

    class LmDeltaAccount implements LmDeltaAccountApi {
        private r: LmDeltaRecord | null = null;
        private loaded = false;
        private user: LmDeltaUser | null = null;
        private gen = 0;
        private busy = false;
        private readonly changed: () => void;
        constructor(changed: () => void) { this.changed = changed; }
        private load(): LmDeltaRecord | null {
            if (!this.loaded) { this.loaded = true; this.r = rec(); }
            return this.r;
        }
        get signedIn(): boolean { return !!this.load(); }
        get name(): string { var u = this.user, r = this.load(); return r ? (u && u.name) || r.n || (u && u.email) || '' : ''; }
        get email(): string { return this.load() && this.user ? this.user.email : ''; }
        get image(): string { return this.load() && this.user ? this.user.image : ''; }
        get pending(): boolean { return this.busy; }
        token(): string { var r = this.load(); return r ? r.t : ''; }
        supporterAt(): number { var r = this.load(); return r ? r.s : 0; }
        seenOwning(at: number): void {
            var r = this.load();
            if (!r || at - r.s < 3600000) return;
            r.s = at;
            keep(r);
        }
        private begin(): number { this.busy = true; return ++this.gen; }
        /* the answer of a sign-in or sign-up: the token (header first, as Delta's onSuccess, then the body's) */
        private signedWith(g: number, h: LmDeltaHttp): LmDeltaResult {
            if (g !== this.gen) return result(false, 'cancelled');
            this.busy = false;
            if (h.status === 0) { this.changed(); return result(false, 'network'); }
            if (h.status < 200 || h.status > 299) {
                this.changed();
                return result(false, 'refused', strOf(field(h.data, 'message')) || strOf(field(h.data, 'code')) || 'HTTP ' + h.status);
            }
            var tok = h.token || strOf(field(h.data, 'token'));
            if (!tok) { this.changed(); return result(false, 'verify'); }
            this.user = pickUser(field(h.data, 'user'));
            var old = this.load();
            this.r = { t: tok, s: old ? old.s : 0, n: this.user ? this.user.name : '' };
            this.loaded = true;
            keep(this.r);
            this.changed();
            var links = openLinks();
            for (var i = 0; i < links.length; i++) { var x = links[i]; if (x) sendToken(x.sock, x.l); }
            return result(true, 'ok');
        }
        signIn(email: string, password: string): Promise<LmDeltaResult> {
            if (this.busy) return Promise.resolve(result(false, 'busy'));
            email = String(email || '').trim();
            if (!email || !password) return Promise.resolve(result(false, 'invalid'));
            var g = this.begin(), self = this;
            this.changed();
            return api('/sign-in/email', 'POST', { email: email, password: String(password), rememberMe: true }, this.token())
                .then(function (h) { return self.signedWith(g, h); });
        }
        signUp(email: string, password: string, name: string): Promise<LmDeltaResult> {
            if (this.busy) return Promise.resolve(result(false, 'busy'));
            email = String(email || '').trim();
            var nm = String(name || '').trim().slice(0, 64) || email.split('@')[0] || '';
            if (!email || !password) return Promise.resolve(result(false, 'invalid'));
            var g = this.begin(), self = this;
            this.changed();
            return api('/sign-up/email', 'POST', { email: email, password: String(password), name: nm }, '')
                .then(function (h) { return self.signedWith(g, h); });
        }
        /* Delta's Google popup; call it from the click (a popup opened later is blocked) */
        signInGoogle(): Promise<LmDeltaResult> {
            if (this.busy) return Promise.resolve(result(false, 'busy'));
            if (typeof window.open !== 'function') return Promise.resolve(result(false, 'popup'));
            var params: Record<string, string> = {
                redirect_uri: 'storagerelay://https/' + location.hostname + '?id=auth' + Math.random().toString(10).substring(2, 8),
                response_type: 'permission token id_token',
                scope: 'email profile openid',
                'openid.realm': '',
                include_granted_scopes: 'true',
                client_id: DELTA_GOOGLE_CLIENT,
                ss_domain: location.origin,
                fetch_basic_profile: 'true',
                gsiwebsdk: '2',
                theme: 'glif',
                login_hint: ''
            };
            var w = 400, h = 600;
            var left = Math.max(0, ((window.screenX || 0) + ((window.outerWidth || w) - w) / 2) | 0);
            var top = Math.max(0, ((window.screenY || 0) + ((window.outerHeight || h) - h) / 2) | 0);
            var pop: Window | null = null;
            try { pop = window.open('https://accounts.google.com/o/oauth2/auth?' + new URLSearchParams(params).toString(), 'Auth', 'width=' + w + ',height=' + h + ',left=' + left + ',top=' + top); } catch (e) { }
            if (!pop) return Promise.resolve(result(false, 'popup'));
            var g = this.begin(), self = this, popup = pop;
            this.changed();
            return new Promise<string>(function (resolve) {
                var done = false, poll = 0, dog = 0;
                var settle = function (v: string): void {
                    if (done) return;
                    done = true;
                    window.removeEventListener('message', onMsg);
                    clearInterval(poll); clearTimeout(dog);
                    resolve(v);
                };
                var onMsg = function (e: MessageEvent): void {
                    if (e.source !== popup) return;
                    var m: unknown = null;
                    try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { }
                    settle(strOf(field(field(field(m, 'params'), 'authResult'), 'id_token')));
                };
                window.addEventListener('message', onMsg);
                poll = window.setInterval(function () { if (popup.closed) settle(''); }, 500);
                dog = window.setTimeout(function () { settle(''); }, DELTA_GOOGLE_MS);
            }).then(function (idToken) {
                if (g !== self.gen) return result(false, 'cancelled');
                if (!idToken) { self.busy = false; self.changed(); return result(false, 'closed'); }
                return api('/sign-in/social', 'POST', { provider: 'google', idToken: { token: idToken } }, self.token())
                    .then(function (hh) { return self.signedWith(g, hh); });
            });
        }
        /* Delta's logout: the session ends at api.delt.io, the token is forgotten here */
        signOut(): void {
            var t = this.token();
            this.gen++;
            this.busy = false;
            this.r = null; this.loaded = true; this.user = null;
            keep(null);
            this.changed();
            if (t) void api('/sign-out', 'POST', {}, t);
        }
        /* Delta's getSession: the account behind the kept token; a session the server no longer has signs out */
        refresh(): Promise<LmDeltaResult> {
            var t = this.token();
            if (!t) return Promise.resolve(result(false, 'invalid'));
            var g = this.gen, self = this;
            return api('/get-session', 'GET', undefined, t).then(function (h) {
                if (g !== self.gen) return result(false, 'cancelled');
                if (h.status === 0) return result(false, 'network');
                var u = pickUser(field(h.data, 'user'));
                if ((h.status === 200 && !u) || h.status === 401) { self.signOut(); return result(false, 'refused'); }
                if (h.status !== 200 || !u) return result(false, 'refused', 'HTTP ' + h.status);
                self.user = u;
                var r = self.load();
                if (r && r.n !== u.name) { r.n = u.name; keep(r); }
                self.changed();
                return result(true, 'ok');
            });
        }
    }
    function pickUser(u: unknown): LmDeltaUser | null {
        if (!u || typeof u !== 'object') return null;
        return { id: strOf(field(u, 'id')), name: strOf(field(u, 'name')).slice(0, 64), email: strOf(field(u, 'email')), image: strOf(field(u, 'image')) };
    }

    class LmDelta implements LmDeltaApi {
        readonly shopUrl = DELTA_SHOP;
        readonly useCodes: readonly string[] = DELTA_USE_CODES.slice();
        readonly account: LmDeltaAccount;
        private subs: Record<LmDeltaEvent, Array<() => void>> = { account: [], items: [], supporter: [] };
        private wasSupporter = false;
        constructor() {
            var self = this;
            this.account = new LmDeltaAccount(function () { self.emit('account'); self.checkSupporter(); });
        }
        on(kind: LmDeltaEvent, fn: () => void): () => void {
            var list = this.subs[kind];
            if (!list || typeof fn !== 'function') return function () { };
            list.push(fn);
            return function () { var i = list.indexOf(fn); if (i !== -1) list.splice(i, 1); };
        }
        private emit(kind: LmDeltaEvent): void {
            var list = (this.subs[kind] || []).slice();
            for (var i = 0; i < list.length; i++) {
                try { (list[i] as () => void)(); } catch (e) { log('', 'LM.delta ' + kind + ' listener failed: ' + e, true); }
            }
        }
        get supporter(): boolean {
            var at = this.account.supporterAt();
            return this.account.signedIn && at > 0 && Date.now() - at < DELTA_SUPPORTER_MS;
        }
        private checkSupporter(): void {
            var now = this.supporter;
            if (now === this.wasSupporter) return;
            this.wasSupporter = now;
            this.emit('supporter');
            var b = window.LM && window.LM.boot;
            if (b && typeof b.premiumMark === 'function') { try { b.premiumMark(); } catch (e) { } }
        }
        /* P1's items as Delta's DeltaItems.tsx shows them (empty while P1 is not on a delt.io server) */
        get inventory(): LmDeltaInventory {
            var c = p1();
            if (!c) return { connected: false, seen: false, items: [], buffs: [], lastUse: null };
            var it = c.l.items, items: LmDeltaItemView[] = [], buffs: LmDeltaBuffView[] = [];
            it.inventory.forEach(function (o) {
                var d = it.defs.get(o.id), fam = d ? d.family : 0, slot = fam ? it.buffs.get(fam) : undefined;
                items.push({ id: o.id, count: o.count, readyAt: o.readyAt, title: (d && d.title) || '#' + o.id, icon: (d && d.icon) || 'fa-circle', family: fam, familyBusy: !!slot && slot.itemId !== 0 });
            });
            it.buffs.forEach(function (s) {
                if (!s.itemId) return;
                var d = it.defs.get(s.itemId), f = it.families.get(s.family);
                buffs.push({ family: s.family, itemId: s.itemId, expiresAt: s.expiresAt, enabled: s.enabled, canToggle: s.canToggle, canUnuse: s.canUnuse,
                    title: (d && d.title) || '#' + s.itemId, familyTitle: f ? f.title : String(s.family), icon: (f && f.icon) || 'fa-circle' });
            });
            return { connected: true, seen: it.seen, items: items, buffs: buffs, lastUse: it.lastUse };
        }
        private act(op: number, id: number, action: 'use' | 'unuse' | 'toggle'): boolean {
            var c = p1();
            if (!c || c.l.key === 0 || !(id >= 1 && id <= 0xffffffff) || Math.floor(id) !== id) return false;
            c.l.items.action = action;
            return lmSendViewBytes(c.sock, wire(c.l, itemPacket(c.l, op, id)));
        }
        useItem(id: number): boolean { return this.act(70, id, 'use'); }
        unuseItem(id: number): boolean { return this.act(74, id, 'unuse'); }
        toggleBuff(family: number): boolean { return this.act(75, family, 'toggle'); }
        /* Delta's "Shop extras" link (DeltaItems.tsx); the purchase is made on Delta's page, signed in there */
        openShop(): boolean {
            /* noopener: window.open returns null even when the tab opened */
            try { window.open(DELTA_SHOP, '_blank', 'noopener,noreferrer'); return true; } catch (e) { return false; }
        }
        /* the sign-in for a delt.io socket (sendToken) */
        gameToken(): string { return this.account.token(); }
        /* a link's items changed (receive): P1's are shown; any player link may show the account owning items */
        linkItems(l: LmDeltioLink): void {
            var it = l.items, owns = false;
            it.inventory.forEach(function (o) { if (o.count > 0) owns = true; });
            it.buffs.forEach(function (s) { if (s.itemId) owns = true; });
            if (owns) this.account.seenOwning(Date.now());
            var c = p1();
            if (c && c.l === l) this.emit('items');
            this.checkSupporter();
        }
        /* P1's delt.io connection closed: its items are gone from view */
        closed(): void { this.emit('items'); }
    }
    var delta = new LmDelta();
    var LMns = window.LM = window.LM || {};
    LMns.delta = delta;
    /* Delta's client checks its session at start (DeltaApi constructor): only with a kept sign-in */
    if (delta.account.signedIn) setTimeout(function () { void delta.account.refresh(); }, 0);

    window.lmDeltio = {
        PROTOCOL: LM_DELTIO_PROTOCOL, VERSION: LM_DELTIO_VERSION, MAX_PLAYERS: LM_DELTIO_MAX_PLAYERS,
        murmur2: murmur2, rotateKey: rotateKey, handshakeSum: handshakeSum, parseUrl: parseUrl,
        validFp: validFp, makeFp: makeFp, fingerprint: fingerprint, inflate: inflate,
        link: link, hello: hello, wire: wire, toServer: toServer,
        fromServer: function (l: LmDeltioLink, b: Uint8Array, now: number) { var x = fromServer(l, b, now); return { agar: x.agar, reply: x.reply }; },
        send: send, receive: receive, open: open, closed: closed, noAuto: noAuto, unitAllowed: unitAllowed,
        tokenPacket: tokenPacket, sendToken: sendToken, itemPacket: itemPacket
    };

    adapters.deltio = {
        name: 'deltio',
        /* the socket of connect(): Delta's fingerprint as its subprotocol, then the connection's one binding
         * and post-connect step. No agar.io keys: Delta's own xor (sendMessage, ws-actions.js) */
        connect(conn, url, seq) {
            conn.connectionIntegrity = false;
            /* nothing automatic on delt.io (owner rule): dance stops here; autoplay stopped before serverType
             * became 'deltio' (world/ws-client.js _lmConnResetServer: from then on window.autoPlay reads false) */
            conn.dance = false;
            var fp = fingerprint();
            conn._lmDl = link(url, fp);
            var l = conn._lmDl;
            if (!conn._lmConnBind(url, seq, {
                protocols: [fp],
                failed: function (kind, t) {
                    if (kind === 'error') { log('', 'WebSocket error on ' + url, true); return; }
                    var ev = /** @type {CloseEvent | undefined} */ ((t) as CloseEvent | undefined);
                    /* a refused client does not retry (the "client outdated" path of onClose) */
                    if (closed(l, url, ev || null) && conn._lmDl === l) conn._lmClientOutdated = conn._connectSeq || 0;
                }
            })) return;
            conn._lmConnAfterSocket(true);
        },
        onOpen(conn) {
            var l = conn._lmDl;
            if (!l || !open(conn.socket, l)) { log('', 'Handshake could not be sent', true); return; }
            conn.connectionOpened = true;
        },
        onMessage(conn, message) {
            var raw: unknown = message ? message.data : null, l = conn._lmDl;
            if (!l || Object.prototype.toString.call(raw) !== '[object ArrayBuffer]') {
                if (conn._lmIgnorePkt) conn._lmIgnorePkt();
                return;
            }
            var packets: Uint8Array[];
            try { packets = receive(conn.socket, l, /** @type {ArrayBuffer} */ ((raw) as ArrayBuffer)); }
            catch (e) {
                conn._lmBadPacket('delt.io', new Uint8Array(/** @type {ArrayBuffer} */ ((raw) as ArrayBuffer))[0] || 0, (raw as ArrayBuffer).byteLength, e);
                return;
            }
            if (l.rtt >= 0) conn.ping = l.rtt;
            for (var i = 0; i < packets.length; i++) {
                var p = packets[i] as Uint8Array;
                /* a newer connect() during a packet: the rest is not this connection's */
                if (conn._lmDl !== l) return;
                conn.handleMessage(new DataView(p.buffer, p.byteOffset, p.byteLength));
            }
        },
        /* no timer of its own: the ping goes with the traffic (send / receive); P1's items leave the view */
        onClose() { delta.closed(); }
    };
    window._lmCore_protocol_deltio = true;
})();
