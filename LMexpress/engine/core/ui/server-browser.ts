// @ts-check
/* server-browser.js — Live private/official server browser and latency scanner.
 * Extracted from LMexpress/engine/ogario.v4.js (L92437-L93596).
 */
(function lmServerBrowser() {
    'use strict';

    var SB = Object.freeze({
        scanMaxRequests: 12,      /* findServer requests per scan */
        scanDelayMs: 450,         /* pause between two of them */
        scanDuplicateStop: 5,     /* stop after this many answers in a row add nothing new */
        scanMaxErrors: 2,         /* failed requests before a scan gives up */
        probeConcurrency: 4,
        probeTimeoutMs: 25000,
        probeObservationMs: 12000, /* after spectating, wait this long for the player list */
        probeRefreshMs: 20000,
        probeRetryAfterMs: 5000,
        offlineAfterFails: 3,     /* failed counts in a row before a server leaves the list */
        staleAfterScans: 2,       /* scans without a hidden or failing server before it is forgotten */
        joinTimeoutMs: 15000,
        tickMs: 1000,
        /* #123: a player count older than this is shown as old and sorts with the unknown ones (both
         * directions); the same for a game round trip of an arena you played on */
        popFreshMs: 60000,
        rttFreshMs: 300000
    });

    /* getters: the names in the chosen language each time they are shown */
    /** @type {Record<string, string>} */
    var SB_MODE_LABELS: Record<string, string> = {
        get ':ffa'() { return lmT('agario.page_gamemode_ffa'); },
        get ':battleroyale'() { return lmT('agario.page_gamemode_battle_royale'); },
        get ':teams'() { return lmT('agario.page_gamemode_teams'); },
        get ':experimental'() { return lmT('agario.page_gamemode_experimental'); },
        get ':party'() { return lmT('game2.modeParty'); }
    };

    /* ---------- pure helpers ---------- */

    /** @param {string | null | undefined} mode @returns {string} */
    function sbNormalizeMode(mode: string | null | undefined): string {
        mode = String(mode == null ? '' : mode).trim().toLowerCase();
        if (!mode || mode === ':') return ':ffa';
        return mode.charAt(0) === ':' ? mode : ':' + mode;
    }

    /* One spelling per arena (no scheme, query, :443 or trailing slash): _lmServerKey(value, true) of
     * stats/history-badges.js, which loads before this file */

    /* Streamer Mode is shown (mini-scripts.js, the class on <html>) */
    function sbPrivate(): boolean { return document.documentElement.classList.contains('lm-streamer-active'); }

    /** @param {string} host @returns {string} */
    function sbHostTail(host: string): string {
        /* #195 review MS-R02: Streamer Mode shows no server address (labels, tooltips, details) */
        if (sbPrivate()) return '\u2022\u2022\u2022';
        var parts = _lmServerKey(host, true).split('/');
        return parts[parts.length - 1] || String(host || '');
    }

    /** @param {string} endpoint @returns {string} */
    function sbWebSocketUrl(endpoint: string): string {
        var value = String(endpoint == null ? '' : endpoint).trim();
        return /^wss?:\/\//i.test(value) ? value : 'wss://' + value;
    }

    /* The host + path the client key is made from, as LM.generateClientKey reads it. */
    /** @param {string} url @returns {string} */
    function sbArenaName(url: string): string {
        try {
            var parsed = new URL(url);
            return parsed.hostname + parsed.pathname.replace(/\/$/, '');
        } catch (e) {
            return _lmServerKey(url, true).replace(/:\d+(?=\/|$)/, '');
        }
    }

    /** @param {string} region @returns {string} */
    function sbRegionLabel(region: string): string {
        return String(region || '')
            .replace(/^[A-Z]{2}-/i, '')
            .replace(/[-_]+/g, ' ')
            .trim() || lmT('game2.sbServer');
    }

    /** @param {unknown} value @returns {string} */
    function sbEscHtml(value: unknown): string {
        return _lmG1e(value).replace(/&#96;/g, '`'); /* LM.utils.escapeHtml, with ` kept as before */
    }

    /** @param {number} n @returns {string} */
    function sbPlayers(n: number): string {
        return n === 1 ? lmT('game2.sbPlayer', [n]) : lmT('game2.sbPlayers', [n]);
    }

    /* "74 players · 27 bots": bots as the leaderboard footer counts them */
    /** @param {number} players @param {number} bots @returns {string} */
    function sbPopulationText(players: number, bots: number): string {
        return sbPlayers(players) + (bots > 0 ? ' · ' + (bots === 1 ? lmT('game2.sbBot', [bots]) : lmT('game2.sbBots', [bots])) : '');
    }

    /* Players and bots in a leaderboard (an array of nicks). The footer's rule: a name
     * that appears more than twice is a group of bots. Everyone else is a player. */
    /** @param {string[]} nicks @returns {{ players: number, bots: number }} */
    function sbSplitBots(nicks: string[]): { players: number, bots: number } {
        var seen: Record<string, number> = Object.create(null);
        var i;
        for (i = 0; i < nicks.length; i++) seen[nicks[i]] = (seen[nicks[i]] || 0) + 1;
        var bots = 0;
        for (var name in seen) if (seen[name] > 2) bots += seen[name];
        return { players: nicks.length - bots, bots: bots };
    }

    /* The named players of a leaderboard (no unnamed cells, no bot groups), at most 150:
     * two list entries with mostly the same names at about the same time are one arena. */
    /** @param {string[]} nicks @returns {string[]} */
    function sbNameSet(nicks: string[]): string[] {
        var seen: Record<string, number> = Object.create(null), out = /** @type {string[]} */ (([]) as string[]), i;
        for (i = 0; i < nicks.length; i++) seen[nicks[i]] = (seen[nicks[i]] || 0) + 1;
        for (i = 0; i < nicks.length && out.length < 150; i++) {
            var n = nicks[i];
            if (n && seen[n] <= 2 && out.indexOf(n) < 0) out.push(n);
        }
        return out;
    }

    /* Same arena: at least 5 names on both and 60% of the smaller list in the other one,
     * counted within 2 minutes of each other (boards change as players come and go). */
    /**
     * @param {string[] | null | undefined} a @param {number | undefined} aAt
     * @param {string[] | null | undefined} b @param {number | undefined} bAt
     * @returns {boolean}
     */
    function sbSameArena(a: string[] | null | undefined, aAt: number | undefined, b: string[] | null | undefined, bAt: number | undefined): boolean {
        if (!a || !b || a.length < 5 || b.length < 5 || !aAt || !bAt || Math.abs(aAt - bAt) > 120000) return false;
        var small = a.length <= b.length ? a : b, big = small === a ? b : a, hit = 0;
        for (var i = 0; i < small.length; i++) if (big.indexOf(small[i]) >= 0) hit++;
        return hit >= 0.6 * small.length;
    }

    /* Opcode 53 (or 54 with a uint16 first): the whole leaderboard, which on agar.io lists
     * every player in the arena. Records: u8 flags, nick\0 if flags & 2, u32 id if flags & 4.
     * The nicks, or null when it is not that packet or is cut short. (Opcode 69, the
     * minimap list, holds at most 20 players: it cannot count a busy arena.) */
    /** @param {Uint8Array} bytes @returns {string[] | null} */
    function sbReadLeaderboardNicks(bytes: Uint8Array): string[] | null {
        if (!bytes.length || (bytes[0] !== 53 && bytes[0] !== 54)) return null;
        var o = bytes[0] === 54 ? 3 : 1;
        if (o > bytes.length) return null;
        var nicks = [];
        while (o < bytes.length) {
            var flags = bytes[o++];
            var nick = '';
            if (flags & 2) {
                var end = o;
                while (end < bytes.length && bytes[end] !== 0) end++;
                if (end >= bytes.length) return null;
                nick = sbReadCString(bytes, o);
                o = end + 1;
            }
            if (flags & 4) {
                if (o + 4 > bytes.length) return null;
                o += 4;
            }
            nicks.push(nick);
        }
        return nicks;
    }

    /** @param {Uint8Array} bytes @param {number} offset @returns {number} */
    function sbReadUint32LE(bytes: Uint8Array, offset: number): number {
        return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
    }

    /** @param {Uint8Array} bytes @param {number} offset @returns {string} */
    function sbReadCString(bytes: Uint8Array, offset: number): string {
        var end = offset;
        while (end < bytes.length && bytes[end] !== 0) end++;
        try {
            return new TextDecoder().decode(bytes.subarray(offset, end));
        } catch (e) {
            return '';
        }
    }

    /** @param {Uint8Array} bytes @param {number} key @returns {Uint8Array} */
    function sbXor(bytes: Uint8Array, key: number): Uint8Array {
        var out = new Uint8Array(bytes.length);
        for (var i = 0; i < bytes.length; i++) {
            out[i] = bytes[i] ^ ((key >>> ((i & 3) * 8)) & 255);
        }
        return out;
    }

    /* Opcode 241: server key + NUL-terminated server version, sent unencrypted. */
    /** @param {Uint8Array} raw @param {number} clientVersion @returns {LmSbKeyPacket | null} */
    function sbParseKeyPacket(raw: Uint8Array, clientVersion: number): LmSbKeyPacket | null {
        if (!raw || raw.length < 6 || raw[0] !== 241) return null;
        var serverKey = sbReadUint32LE(raw, 1);
        return {
            serverKey: serverKey,
            serverVersion: sbReadCString(raw, 5),
            incomingKey: (serverKey ^ clientVersion) >>> 0
        };
    }

    /* LM.shiftKey without the disableIntegrity switch. */
    /** @param {number} key @returns {number} */
    function sbRotateKey(key: number): number {
        key = Math.imul(key, 1540483477) >> 0;
        key = (Math.imul((key >>> 24) ^ key, 1540483477) >> 0) ^ 114296087;
        key = Math.imul((key >>> 13) ^ key, 1540483477) >> 0;
        return ((key >>> 15) ^ key) >>> 0;
    }

    /* MurmurHash2 over host + path + server version: the same value as
     * LM.generateClientKey(ws, <version bytes with their NUL>), without its globals. */
    /** @param {string} string @param {number} seed @returns {number} */
    function sbMurmur2(string: string, seed: number): number {
        /** @param {number} a @returns {number} */
        var mul = function (a: number): number {
            return ((a & 0xffff) * 1540483477 + ((((a >>> 16) * 1540483477) & 0xffff) << 16)) | 0;
        };
        var length = string.length;
        var h = seed ^ length;
        var index = 0;
        while (length >= 4) {
            var k = (string.charCodeAt(index) & 255) |
                ((string.charCodeAt(index + 1) & 255) << 8) |
                ((string.charCodeAt(index + 2) & 255) << 16) |
                ((string.charCodeAt(index + 3) & 255) << 24);
            k = mul(k);
            k ^= k >>> 24;
            k = mul(k);
            h = mul(h) ^ k;
            length -= 4;
            index += 4;
        }
        /* the 0-3 bytes left, in the reference's order (its switch from case 3 falls through to case 1) */
        if (length >= 3) h ^= (string.charCodeAt(index + 2) & 255) << 16;
        if (length >= 2) h ^= (string.charCodeAt(index + 1) & 255) << 8;
        if (length >= 1) {
            h ^= string.charCodeAt(index) & 255;
            h = mul(h);
        }
        h ^= h >>> 13;
        h = mul(h);
        h ^= h >>> 15;
        return h >>> 0;
    }

    /* The socket lives in another realm, so instanceof ArrayBuffer would fail. */
    /** @param {unknown} data @returns {Uint8Array | null} */
    function sbToBytes(data: unknown): Uint8Array | null {
        if (!data) return null;
        /* the tag check is the ArrayBuffer test that works across realms */
        if (Object.prototype.toString.call(data) === '[object ArrayBuffer]') return new Uint8Array(/** @type {ArrayBuffer} */ ((data) as ArrayBuffer));
        if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        return null;
    }

    /* Opcode 255: uint32 size + LZ4 block (LM.decompressMessage). */
    /** @param {Uint8Array} bytes @returns {Uint8Array} */
    function sbExpand(bytes: Uint8Array): Uint8Array {
        if (bytes[0] !== 255) return bytes;
        if (bytes.length < 5) throw Error('Short compressed header');
        var size = sbReadUint32LE(bytes, 1);
        if (size > 4 * 1024 * 1024) throw Error('Oversized packet');
        var out = new Uint8Array(size);
        var i = 5;
        var o = 0;
        var read = function () {
            if (i >= bytes.length) throw Error('Truncated LZ4');
            return bytes[i++];
        };
        while (i < bytes.length) {
            var token = read();
            var n = token >>> 4;
            var x;
            if (n === 15) {
                do {
                    x = read();
                    n += x;
                } while (x === 255);
            }
            if (i + n > bytes.length || o + n > size) throw Error('Invalid literals');
            out.set(bytes.subarray(i, i + n), o);
            i += n;
            o += n;
            if (i === bytes.length) break;
            var offset = read() | (read() << 8);
            if (!offset || offset > o) throw Error('Invalid match');
            n = token & 15;
            if (n === 15) {
                do {
                    x = read();
                    n += x;
                } while (x === 255);
            }
            n += 4;
            if (o + n > size) throw Error('Match overflow');
            for (var j = 0; j < n; j++) {
                out[o] = out[o - offset];
                o++;
            }
        }
        if (o !== size) throw Error('Size mismatch');
        return out;
    }

    /* Opcode 69: uint16 count + 13 bytes per player. null when it is not that packet. */
    /** @param {Uint8Array} bytes @returns {number | null} */
    function sbReadPopulation(bytes: Uint8Array): number | null {
        if (bytes.length >= 3 && bytes[0] === 69) {
            var n = bytes[1] | (bytes[2] << 8);
            return bytes.length === 3 + n * 13 ? n : null;
        }
        return null;
    }

    /** @param {Uint8Array} bytes @returns {boolean} */
    function sbIsWorldTraffic(bytes: Uint8Array): boolean {
        return (bytes[0] === 16 && bytes.length >= 7) ||
            (bytes[0] === 17 && bytes.length === 13) ||
            (bytes[0] === 64 && bytes.length >= 33);
    }

    /* #123: a value that can be compared: finite, not negative, observed at most maxAge ago and not in
     * the future. Anything else (unknown, old, broken) is not a value. */
    /** @param {LmSbMetric | null} m @param {number} now @param {number} maxAge @returns {boolean} */
    function sbMetricValid(m: LmSbMetric | null, now: number, maxAge: number): m is LmSbMetric {
        return m !== null && Number.isFinite(m.value) && m.value >= 0 &&
            m.observedAt <= now && now - m.observedAt <= maxAge;
    }

    /* #123: unknown and old values sort last in both directions; two of them tie (the caller breaks
     * ties by arena key). Compare only like values: a game round trip with a game round trip. */
    /**
     * @param {LmSbMetric | null} a @param {LmSbMetric | null} b
     * @param {number} now @param {number} maxAge @param {boolean} descending @returns {number}
     */
    function sbCompareMetric(a: LmSbMetric | null, b: LmSbMetric | null, now: number, maxAge: number, descending: boolean): number {
        var av = sbMetricValid(a, now, maxAge), bv = sbMetricValid(b, now, maxAge);
        if (!av || !bv) return av ? -1 : bv ? 1 : 0;
        /* both valid (checked just above) */
        var x = (a as LmSbMetric).value, y = (b as LmSbMetric).value;
        return descending ? y - x : x - y;
    }

    /* ---------- state ---------- */

    /** @type {Map<string, LmSbList>} */
    var sbLists: Map<string, LmSbList> = new Map();   /* "region|mode" -> { region, mode, servers: Map(host -> entry), ... } */
    var sbActiveKey = '';
    /** @type {LmSbScan} */
    var sbScan: LmSbScan = { token: 0, running: false, key: '', attempt: 0, error: '', timer: null, doneAt: 0 };
    /** @type {LmSbJoin | null} */
    var sbJoin: LmSbJoin | null = null;         /* { id, host, key, alias, startedAt, generation, ready } */
    var sbJoinSeq = 0;
    /* connectionReady ends a join (sbOnReady); without LMEvents an open socket on the arena does, as before */
    var sbReadyHooked = false;
    /** @type {LmSbCurrent} */
    var sbCurrent: LmSbCurrent = { host: '', key: '', since: 0, raw: null, rawAt: 0, bots: 0, fromLb: false, sincePerf: 0, rtt: null, rttAt: 0 };
    /** @type {LmSbProbeState} */
    var sbProbe: LmSbProbeState = { frame: null, queue: [], active: 0, cancels: new Set(), lastCycle: 0 };
    var sbLastSignature = '';
    var sbStarted = false;
    /* the row lives in the menu (#server-info): the 1 s tick paints it only while the menu is
     * shown (the menuVisibility hook of app-menu-visibility.js; the menu is up at load) */
    var sbMenuShown = true;

    /* the main player or a multibox unit lives: lmMbLiving of mb-players.js, the one rule (a Full
     * Map tile or the in-game spectator is a window.spects entry too, never a player of ours) */
    function sbAnyoneAlive() {
        return lmMbLiving() > 0;
    }

    /*
     * visible:   show the row (an agar.io region, and not on a private server)
     * scannable: the list can be scanned and probed (every mode but Party)
     */
    /** @returns {LmSbContext} */
    function sbContext(): LmSbContext {
        var m = window.master;
        var lm = window.legendmod;
        var off = !m || !lm || !!window.legendModFromWebsite, region = off || !m ? '' : String(m.region || '');   /* master-client.js owns it (STATE-8) */
        var ctx = {
            visible: false,
            scannable: false,
            region: region,
            mode: '',
            key: '',
            currentHost: '',
            connected: false,
            alive: sbAnyoneAlive(),
            mainAlive: !!(lm && lm.play)
        };
        if (off || !m || !lm) return ctx;
        ctx.mode = sbNormalizeMode(m.gameMode);
        if (!ctx.region || ctx.region === 'Private' || !SB_MODE_LABELS[ctx.mode]) return ctx;
        var ws = lm.ws ? String(lm.ws) : '';
        var onArena = !!ws && lm.serverType === 'agario';
        /* Connected to a private server picked from the list or by token */
        if (ws && !onArena) return ctx;
        ctx.key = ctx.region + '|' + ctx.mode;
        ctx.visible = true;
        ctx.scannable = ctx.mode !== ':party';
        if (onArena) {
            ctx.currentHost = _lmServerKey(ws, true);
            ctx.connected = !!(lm.socket && lm.socket.readyState === 1);
        }
        return ctx;
    }

    /** @param {string} key @param {string} region @param {string} mode @returns {LmSbList} */
    function sbGetList(key: string, region: string, mode: string): LmSbList {
        var list = sbLists.get(key);
        if (!list) {
            list = { key: key, region: region, mode: mode, servers: new Map(), nextAlias: 1, autoScanned: false, scans: 0, aliasByHost: new Map() };
            sbLists.set(key, list);
        }
        return list;
    }

    /** @param {LmSbList} list @param {unknown} endpoint @returns {LmSbEntry | null} */
    function sbAddServer(list: LmSbList, endpoint: unknown): LmSbEntry | null {
        var host = _lmServerKey(endpoint, true);
        if (!host || host === '0.0.0.0:0') return null;
        var entry = list.servers.get(host);
        if (!entry) {
            /* A forgotten server that comes back keeps its old number */
            var index = list.aliasByHost.get(host);
            if (!index) {
                index = list.nextAlias++;
                list.aliasByHost.set(host, index);
            }
            entry = {
                host: host,
                endpoint: String(endpoint).trim(),
                listKey: list.key,
                index: index,
                alias: sbRegionLabel(list.region) + ' ' + index,
                players: null,
                checkedAt: 0,
                status: '',
                queued: false,
                active: false,
                lastAttempt: 0,
                fails: 0,
                offline: false,
                seenScan: list.scans
            };
            list.servers.set(host, entry);
        }
        /* A hidden (offline) server stays hidden until a count succeeds: matchmaking
         * keeps handing out arenas that already refuse players. */
        return entry;
    }

    /* A failed switch or join is said in a toast: the finder row has no status line */
    /** @param {string} text */
    /** @param {string} text @param {boolean} [priv] it names a server (Streamer Mode hides it, notifications.js lmPrivate) */
    function sbWarn(text: string, priv?: boolean) {
        if (window.toastr) toastr.warning(_lmG2Tag('servers') + sbEscHtml(text), '', priv ? { lmPrivate: 'server' } : undefined);
    }

    /* ---------- current server ---------- */

    /** @param {LmSbContext} ctx */
    function sbTrackCurrent(ctx: LmSbContext) {
        var host = ctx.currentHost;
        if (host !== sbCurrent.host) {
            /* Leaving a server: keep its last live count until a probe replaces it. */
            var oldList = sbLists.get(sbCurrent.key);
            var old = oldList && oldList.servers.get(sbCurrent.host);
            if (old && sbCurrent.raw !== null) {
                old.players = sbCurrent.raw;
                old.bots = sbCurrent.bots || 0;
                old.checkedAt = sbCurrent.rawAt;
                old.status = 'cached';
            }
            /* #123: and its last game round trip, as measured there (shown as old after SB.rttFreshMs) */
            if (old && sbCurrent.rtt !== null) {
                old.rtt = sbCurrent.rtt;
                old.rttAt = sbCurrent.rttAt;
            }
            sbCurrent = { host: host, key: ctx.key, since: Date.now(), raw: null, rawAt: 0, bots: 0, fromLb: false, sincePerf: sbPerfNow(), rtt: null, rttAt: 0 };
            /* old is set only when oldList is */
            if (old && /** @type {LmSbList} */ ((oldList) as LmSbList).key === ctx.key) sbQueueProbe(old, true);
        }
        if (!host) return;

        var lm = window.legendmod;
        /* The leaderboard lists everyone in the arena; the minimap list (ghost cells) stops at
         * 20, so it is only the fallback before a leaderboard arrived. */
        if (ctx.connected && lm && Array.isArray(lm.leaderboard) && lm._lmLbAt >= sbCurrent.since) {
            var curNicks = lm.leaderboard.map(function (e) { return String((e && e.nick) || ''); });
            var split = sbSplitBots(curNicks);
            sbCurrent.names = sbNameSet(curNicks);
            sbCurrent.raw = split.players;
            sbCurrent.bots = split.bots;
            sbCurrent.rawAt = lm._lmLbAt;
            sbCurrent.fromLb = true;
        } else if (ctx.connected && lm && Array.isArray(lm.ghostCells) && lm.ghostCellsTime >= sbCurrent.since) {
            sbCurrent.raw = lm.ghostCells.length;
            sbCurrent.bots = 0;
            sbCurrent.rawAt = lm.ghostCellsTime;
            sbCurrent.fromLb = false;
        }
        sbTrackRtt(ctx);

        /* The current arena joins this region + mode's list only when master (or this
         * list) connected to it for them: not after a token / ?sip= join, and not in
         * the moment between a mode change and master's reconnect. */
        if (!ctx.key || sbCurrent.key !== ctx.key) return;
        var list = sbGetList(ctx.key, ctx.region, ctx.mode);
        /** @type {LmSbEntry | null | undefined} */
        var entry: LmSbEntry | null | undefined = list.servers.get(host);
        var m = window.master;
        if (!entry && m && m.serverIP && _lmServerKey(m.serverIP, true) === host) entry = sbAddServer(list, m.serverIP);
        if (!entry) return;
        entry.fails = 0;
        entry.offline = false;
        if (sbCurrent.raw !== null) {
            entry.players = sbCurrent.raw;
            entry.bots = sbCurrent.bots || 0;
            if (sbCurrent.names) { entry.names = sbCurrent.names; entry.namesAt = sbCurrent.rawAt; }
            entry.checkedAt = sbCurrent.rawAt;
            entry.status = 'live';
            entry.source = 'live-protocol';
            /* the minimap list (the fallback before a leaderboard) stops at 20 */
            entry.popKind = !sbCurrent.fromLb && sbCurrent.raw >= 20 ? 'estimated' : 'reported';
        }
        if (sbCurrent.rtt !== null) {
            entry.rtt = sbCurrent.rtt;
            entry.rttAt = sbCurrent.rttAt;
        }
    }

    /** @returns {number} performance.now(), or 0 where there is none */
    function sbPerfNow(): number {
        var perf = window.performance;
        return perf && typeof perf.now === 'function' ? perf.now() : 0;
    }

    /* #123: the game round trip of the connection you are on: the pong of the native ping
     * (proto-account.js _lmProtoPong: drawRender.ping, pingAt in performance.now() time). Only a
     * value measured since this arena became current, finite and 0..30000 ms; never the time a
     * socket took to open. */
    /** @param {LmSbContext} ctx */
    function sbTrackRtt(ctx: LmSbContext) {
        var dr = window.drawRender;
        if (!ctx.connected || !dr || typeof dr.ping !== 'number' || typeof dr.pingAt !== 'number' || dr.pingAt < sbCurrent.sincePerf) return;
        var at = Date.now() - Math.max(0, sbPerfNow() - dr.pingAt);
        if (!sbMetricValid({ value: dr.ping, observedAt: at, source: 'live-protocol', kind: 'measured' }, Date.now(), SB.rttFreshMs) || dr.ping > 30000) return;
        sbCurrent.rtt = dr.ping;
        sbCurrent.rttAt = at;
        /* #125 NET-04: with the jitter and count of the connection's last round trips (native-proto.js) */
        sbCurrent.jitter = typeof dr.pingJitter === 'number' ? dr.pingJitter : null;
        sbCurrent.samples = dr.pingSamples || 0;
        /* this visit's history sample takes its first round trip (one write per visit) */
        if (sbCurrent.sample) {
            sbCurrent.sample.rtt = Math.round(dr.ping);
            sbCurrent.sample = null;
            sbPrefsSave();
        }
    }

    /** @param {LmSbContext} ctx @returns {number | null} */
    function sbCurrentCount(ctx: LmSbContext): number | null {
        if (!ctx.currentHost || sbCurrent.host !== ctx.currentHost || sbCurrent.raw === null) return null;
        /* The FFA minimap list leaves out your own player (the Piccolo mod's rule); the
         * leaderboard already has you */
        return sbCurrent.raw + (!sbCurrent.fromLb && ctx.mode === ':ffa' && ctx.mainAlive ? 1 : 0);
    }

    /* ---------- favourites, recent arenas, history (#123) ---------- */

    /* localStorage lmServerBrowser, version 1: public arena keys ('agario:' + host key: no scheme, query,
     * party code or token), their region and mode, your label, and per arena its join outcomes and first
     * round trips. Never nicknames, chat, IPs of players, login data or a place. Bounded: 50 favourites,
     * 30 recent arenas, 20 samples of at most 100 arenas. Not in the settings export (owner decision
     * pending, #123); the old Servers window's lmServerFavs is not read. */
    var SB_PREFS_KEY = 'lmServerBrowser';
    var SB_LIMITS = Object.freeze({ favs: 50, recent: 30, histArenas: 100, samples: 20, label: 32 });
    /** @type {LmSbPrefs | null} */
    var sbPrefs: LmSbPrefs | null = null;

    /** @param {string} host @returns {string} */
    function sbArenaKey(host: string): string {
        return 'agario:' + _lmServerKey(host, true);
    }

    /* host[:port][/path]: letters, digits, dots and dashes only (no query, credentials or spaces) */
    /** @param {unknown} k @returns {k is string} */
    function sbValidKey(k: unknown): k is string {
        return typeof k === 'string' && k.length <= 200 && /^agario:[a-z0-9.-]+(:\d{1,5})?(\/[a-z0-9._-]+)*$/.test(k);
    }

    /** @param {unknown} r @returns {r is string} */
    function sbValidRegion(r: unknown): r is string {
        return typeof r === 'string' && /^[A-Za-z]{2}-[A-Za-z]{1,24}$/.test(r);
    }

    /* every scanned mode (not Party: its arenas are private) */
    /** @param {unknown} m @returns {m is string} */
    function sbValidMode(m: unknown): m is string {
        return typeof m === 'string' && m !== ':party' && Object.prototype.hasOwnProperty.call(SB_MODE_LABELS, m);
    }

    /** @param {unknown} t @returns {t is number} */
    function sbValidTime(t: unknown): t is number {
        return typeof t === 'number' && Number.isFinite(t) && t > 0 && t <= Date.now() + 86400000;
    }

    /* A label you typed: no control or direction characters, one space between words, at most 32 */
    /** @param {unknown} value @returns {string} */
    function sbCleanLabel(value: unknown): string {
        return String(value == null ? '' : value)
            .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '')
            .replace(/\s+/g, ' ').trim().slice(0, SB_LIMITS.label).trim();
    }

    /* What a stored value may hold: anything else is dropped, a wrong version or shape is a new start */
    /** @param {unknown} raw @returns {LmSbPrefs} */
    function sbPrefsSanitize(raw: unknown): LmSbPrefs {
        /** @type {LmSbPrefs} */
        var out: LmSbPrefs = { v: 1, favs: [], recent: [], hist: {} };
        /* stored JSON: each field is checked below */
        var data = raw as { v?: unknown, favs?: unknown, recent?: unknown, hist?: unknown } | null;
        if (!data || typeof data !== 'object' || data.v !== 1) return out;
        var seen = new Set<string>();
        if (Array.isArray(data.favs)) data.favs.forEach(function (f: unknown) {
            var x = f as { k?: unknown, r?: unknown, m?: unknown, l?: unknown, t?: unknown } | null;
            if (out.favs.length >= SB_LIMITS.favs || !x || !sbValidKey(x.k) || seen.has(x.k) || !sbValidRegion(x.r) || !sbValidMode(x.m)) return;
            seen.add(x.k);
            out.favs.push({ k: x.k, r: x.r, m: x.m, l: sbCleanLabel(x.l), t: sbValidTime(x.t) ? x.t : 0 });
        });
        seen.clear();
        if (Array.isArray(data.recent)) data.recent.forEach(function (f: unknown) {
            var x = f as { k?: unknown, r?: unknown, m?: unknown, t?: unknown } | null;
            if (out.recent.length >= SB_LIMITS.recent || !x || !sbValidKey(x.k) || seen.has(x.k) || !sbValidRegion(x.r) || !sbValidMode(x.m) || !sbValidTime(x.t)) return;
            seen.add(x.k);
            out.recent.push({ k: x.k, r: x.r, m: x.m, t: x.t });
        });
        var hist = data.hist;
        if (hist && typeof hist === 'object' && !Array.isArray(hist)) {
            var keys = Object.keys(hist).filter(sbValidKey);
            keys.forEach(function (k) {
                var list = (hist as Record<string, unknown>)[k];
                if (!Array.isArray(list)) return;
                /** @type {LmSbSample[]} */
                var samples: LmSbSample[] = [];
                list.forEach(function (e: unknown) {
                    var x = e as { t?: unknown, o?: unknown, rtt?: unknown } | null;
                    if (!x || !sbValidTime(x.t) || (x.o !== 'ok' && x.o !== 'timeout' && x.o !== 'fail')) return;
                    /** @type {LmSbSample} */
                    var sample: LmSbSample = { t: x.t, o: x.o };
                    if (typeof x.rtt === 'number' && Number.isFinite(x.rtt) && x.rtt >= 0 && x.rtt <= 30000) sample.rtt = x.rtt;
                    samples.push(sample);
                });
                if (samples.length) out.hist[k] = samples.slice(-SB_LIMITS.samples);
            });
            sbTrimHistory(out);
        }
        return out;
    }

    /* at most 100 arenas: the ones visited longest ago go first */
    /** @param {LmSbPrefs} prefs */
    function sbTrimHistory(prefs: LmSbPrefs) {
        var keys = Object.keys(prefs.hist);
        if (keys.length <= SB_LIMITS.histArenas) return;
        /** @param {string} k @returns {number} */
        var last = function (k: string): number {
            var list = prefs.hist[k];
            return list[list.length - 1].t;
        };
        keys.sort(function (a, b) { return last(a) - last(b) || (a < b ? -1 : a > b ? 1 : 0); });
        keys.slice(0, keys.length - SB_LIMITS.histArenas).forEach(function (k) { delete prefs.hist[k]; });
    }

    /* read once; a value that is not JSON or not this shape is removed (a new start) */
    /** @returns {LmSbPrefs} */
    function sbPrefsLoad(): LmSbPrefs {
        if (sbPrefs) return sbPrefs;
        var text: string | null = null;
        try { text = window.localStorage ? window.localStorage.getItem(SB_PREFS_KEY) : null; } catch (e) { text = null; }
        /** @type {unknown} */
        var raw: unknown = null;
        if (text) {
            try { raw = JSON.parse(text); } catch (e) { raw = null; }
        }
        sbPrefs = sbPrefsSanitize(raw);
        if (text && (!raw || (raw as { v?: unknown }).v !== 1)) {
            console.warn('[Servers] The saved favourites and recent arenas could not be read: starting again');
            try { window.localStorage.removeItem(SB_PREFS_KEY); } catch (e) { }
        }
        return sbPrefs;
    }

    function sbPrefsSave() {
        if (!sbPrefs) return;
        try { window.localStorage.setItem(SB_PREFS_KEY, JSON.stringify(sbPrefs)); } catch (e) { }
    }

    /** @param {string} key @returns {LmSbFav | null} */
    function sbFindFav(key: string): LmSbFav | null {
        var favs = sbPrefsLoad().favs;
        for (var i = 0; i < favs.length; i++) if (favs[i].k === key) return favs[i];
        return null;
    }

    /* star or unstar an arena; false when it cannot be kept (not a public arena, or 50 already) */
    /** @param {string} host @param {string} region @param {string} mode @returns {boolean} */
    function sbToggleFav(host: string, region: string, mode: string): boolean {
        var key = sbArenaKey(host), prefs = sbPrefsLoad();
        var fav = sbFindFav(key);
        if (fav) {
            prefs.favs.splice(prefs.favs.indexOf(fav), 1);
        } else {
            if (!sbValidKey(key) || !sbValidRegion(region) || !sbValidMode(mode) || prefs.favs.length >= SB_LIMITS.favs) return false;
            prefs.favs.push({ k: key, r: region, m: mode, l: '', t: Date.now() });
        }
        sbPrefsSave();
        return true;
    }

    /** @param {string} key @param {unknown} label @returns {boolean} */
    function sbSetLabel(key: string, label: unknown): boolean {
        var fav = sbFindFav(key);
        if (!fav) return false;
        fav.l = sbCleanLabel(label);
        sbPrefsSave();
        return true;
    }

    /** @param {LmSbPrefs} prefs @param {string} key @param {LmSbSample} sample */
    function sbAddSample(prefs: LmSbPrefs, key: string, sample: LmSbSample) {
        var list = prefs.hist[key] || (prefs.hist[key] = []);
        list.push(sample);
        if (list.length > SB_LIMITS.samples) list.splice(0, list.length - SB_LIMITS.samples);
        sbTrimHistory(prefs);
    }

    /* A confirmed connection (connectionReady) to an arena of a scanned list: it is the newest recent
     * arena (moved to the top only while the Browse window is closed: an open list keeps its order) and
     * gets an ok sample, whose round trip sbTrackRtt fills in once. */
    /** @param {LmSbContext} ctx */
    function sbRecordVisit(ctx: LmSbContext) {
        if (!ctx.scannable || !ctx.currentHost || sbCurrent.key !== ctx.key) return;
        var key = sbArenaKey(ctx.currentHost);
        if (!sbValidKey(key) || !sbValidRegion(ctx.region) || !sbValidMode(ctx.mode)) return;
        var prefs = sbPrefsLoad(), now = Date.now(), at = -1;
        for (var i = 0; i < prefs.recent.length; i++) if (prefs.recent[i].k === key) at = i;
        if (at >= 0 && sbViewIsOpen()) {
            prefs.recent[at].t = now;
        } else {
            if (at >= 0) prefs.recent.splice(at, 1);
            prefs.recent.unshift({ k: key, r: ctx.region, m: ctx.mode, t: now });
            if (prefs.recent.length > SB_LIMITS.recent) prefs.recent.length = SB_LIMITS.recent;
        }
        /** @type {LmSbSample} */
        var sample: LmSbSample = { t: now, o: 'ok' };
        sbAddSample(prefs, key, sample);
        sbCurrent.sample = sbCurrent.rtt !== null ? null : sample;
        if (sbCurrent.rtt !== null) sample.rtt = Math.round(sbCurrent.rtt);
        sbPrefsSave();
    }

    /* a join that did not reach its arena: a timeout sample (only what was seen) */
    /** @param {LmSbJoin} join @param {'timeout' | 'fail'} outcome */
    function sbRecordFailure(join: LmSbJoin, outcome: 'timeout' | 'fail') {
        var list = sbLists.get(join.key);
        var key = sbArenaKey(join.host);
        if (!list || !sbValidKey(key) || !sbValidRegion(list.region) || !sbValidMode(list.mode)) return;
        var prefs = sbPrefsLoad();
        sbAddSample(prefs, key, { t: Date.now(), o: outcome });
        sbPrefsSave();
    }

    /* the median of the round trips of your past visits, and how many there are */
    /** @param {string} key @returns {{ rtt: LmSbMetric | null, samples: number, visits: number, fails: number }} */
    function sbHistory(key: string): { rtt: LmSbMetric | null, samples: number, visits: number, fails: number } {
        var list = sbPrefsLoad().hist[key] || [];
        var rtts: number[] = [], at = 0, visits = 0, fails = 0;
        list.forEach(function (s) {
            if (s.o === 'ok') visits++; else fails++;
            if (s.o === 'ok' && typeof s.rtt === 'number') { rtts.push(s.rtt); at = Math.max(at, s.t); }
        });
        if (!rtts.length) return { rtt: null, samples: 0, visits: visits, fails: fails };
        rtts.sort(function (a, b) { return a - b; });
        var mid = rtts.length >> 1;
        var median = rtts.length & 1 ? rtts[mid] : (rtts[mid - 1] + rtts[mid]) / 2;
        return { rtt: { value: Math.round(median), observedAt: at, source: 'history', kind: 'measured' }, samples: rtts.length, visits: visits, fails: fails };
    }

    /* the Browse servers window is open (#123) */
    /** @returns {boolean} */
    function sbViewIsOpen(): boolean {
        return !!sbView.root;
    }

    /* ---------- finding servers ---------- */

    function sbCancelScan() {
        sbScan.token++;
        /* clearTimeout(null) does nothing */
        clearTimeout(/** @type {number | undefined} */ ((sbScan.timer) as number | undefined));
        sbScan.timer = null;
        sbScan.running = false;
    }

    /** @param {boolean} manual @returns {boolean} */
    function sbStartScan(manual: boolean): boolean {
        var ctx = sbContext();
        if (!ctx.scannable) return false;
        var m = window.master;
        if (!m || typeof m.makeMasterRequest !== 'function' || typeof m.setRequestMsg !== 'function') {
            sbScan.error = lmT('game2.sbNotReady');
            return false;
        }
        if (sbScan.running) {
            if (!manual) return false;
            sbCancelScan();
        }
        var list = sbGetList(ctx.key, ctx.region, ctx.mode);
        list.autoScanned = true;
        var token = ++sbScan.token;
        var endpointVersion = (window.LMagarioheaders && window.LMagarioheaders.endpoint_version) || 'v4';
        var seen = new Set<string>();
        var duplicates = 0;
        var errors = 0;
        sbScan.running = true;
        sbScan.key = list.key;
        sbScan.attempt = 0;
        sbScan.error = '';

        /** @param {string} [error] */
        function finish(error?: string) {
            if (token !== sbScan.token) return;
            /* clearTimeout(null) does nothing */
            clearTimeout(/** @type {number | undefined} */ ((sbScan.timer) as number | undefined));
            sbScan.timer = null;
            sbScan.running = false;
            sbScan.error = error || '';
            sbScan.doneAt = Date.now();
            if (!error && seen.size) sbForgetStale(list, seen);
            console.log('[Servers] ' + sbRegionLabel(list.region) + ' ' + SB_MODE_LABELS[list.mode] + ': ' +
                seen.size + ' server(s) answered, ' + list.servers.size + ' known' + (error ? ' (' + error + ')' : ''));
            sbRender();
        }

        function next() {
            if (token !== sbScan.token) return;
            if (duplicates >= SB.scanDuplicateStop || sbScan.attempt >= SB.scanMaxRequests) {
                finish();
                return;
            }
            sbScan.timer = setTimeout(step, SB.scanDelayMs);
            sbRender();
        }

        function step() {
            if (token !== sbScan.token) return;
            /* #123: also when one of your players lives (P1-P6): no matchmaking requests while you play */
            var stepCtx = sbContext();
            if (stepCtx.key !== list.key || stepCtx.alive) {
                finish();
                return;
            }
            sbScan.attempt++;
            sbRender();
            m.makeMasterRequest(endpointVersion + '/findServer', m.setRequestMsg(list.region, list.mode), /** @param {unknown} reply the findServer answer (server JSON) */ function (reply: unknown) {
                if (token !== sbScan.token) return;
                /* server JSON: each field is checked below */
                var response = reply as { status?: unknown, endpoints?: { https?: unknown } | null } | null | undefined;
                if (response && response.status === 'invalid_client') {
                    finish(lmT('game2.sbRefused'));
                    return;
                }
                var endpoint = response && response.endpoints && response.endpoints.https;
                var entry = endpoint ? sbAddServer(list, endpoint) : null;
                if (entry) {
                    duplicates = seen.has(entry.host) ? duplicates + 1 : 0;
                    seen.add(entry.host);
                    /* Matchmaking repeats the same few arenas: count each one once per refresh period */
                    if (!entry.lastAttempt || Date.now() - entry.lastAttempt >= SB.probeRefreshMs || Date.now() < entry.lastAttempt) sbQueueProbe(entry, false);
                } else {
                    duplicates++;
                }
                next();
            }, function () {
                if (token !== sbScan.token) return;
                if (++errors >= SB.scanMaxErrors) {
                    finish(lmT('game2.sbNoAnswer'));
                    return;
                }
                next();
            });
        }

        step();
        return true;
    }

    /* After a scan: forget servers that matchmaking stopped returning and that are hidden or fail their counts. */
    /** @param {LmSbList} list @param {Set<string>} seen */
    function sbForgetStale(list: LmSbList, seen: Set<string>) {
        list.scans++;
        list.servers.forEach(function (entry) {
            if (seen.has(entry.host)) {
                entry.seenScan = list.scans;
            } else if ((entry.offline || entry.fails > 0) && entry.host !== sbCurrent.host &&
                list.scans - entry.seenScan >= SB.staleAfterScans && !entry.active) {
                list.servers.delete(entry.host);
                console.log('[Servers] Forgot ' + entry.alias + ' (' + (entry.status || 'not found again') + ')');
            }
        });
    }

    /* ---------- player count probes ---------- */

    /** @returns {Window | null} */
    function sbProbeRealm(): Window | null {
        var frame = sbProbe.frame;
        if (frame && frame.isConnected && frame.contentWindow && frame.contentWindow.WebSocket) return frame.contentWindow;
        if (!document.documentElement) return null;
        frame = document.createElement('iframe');
        frame.id = 'lm-server-probe-frame';
        frame.setAttribute('aria-hidden', 'true');
        frame.setAttribute('tabindex', '-1');
        frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-10000px;top:-10000px;opacity:0;pointer-events:none;border:0;';
        document.documentElement.appendChild(frame);
        sbProbe.frame = frame;
        return frame.contentWindow;
    }

    function sbStopProbes() {
        /* the queue goes first: each cancel ends in sbProbeDone -> sbPumpProbes, which started the
         * queued probes again (sbJoin is set only after the stop), and their sockets outlived a
         * server switch */
        var queued = sbProbe.queue;
        sbProbe.queue = [];
        queued.forEach(function (entry) {
            entry.queued = false;
        });
        Array.from(sbProbe.cancels).forEach(function (cancel) {
            cancel();
        });
    }

    /** @param {LmSbContext} ctx @param {LmSbEntry} entry @returns {boolean} */
    function sbProbeAllowed(ctx: LmSbContext, entry: LmSbEntry): boolean {
        return !!entry && ctx.scannable && !ctx.alive && !document.hidden && !sbJoin &&
            entry.listKey === ctx.key && entry.host !== ctx.currentHost;
    }

    /** @param {LmSbEntry} entry @param {boolean} force */
    function sbQueueProbe(entry: LmSbEntry, force: boolean) {
        var ctx = sbContext();
        if (!sbProbeAllowed(ctx, entry) || entry.queued || entry.active) return;
        /* an attempt after now (a wall clock set back since) holds nothing back */
        if (!force && entry.lastAttempt && Date.now() >= entry.lastAttempt && Date.now() - entry.lastAttempt < SB.probeRetryAfterMs) return;
        entry.queued = true;
        sbProbe.queue.push(entry);
        sbPumpProbes();
    }

    /** @param {boolean} force */
    function sbQueueAll(force: boolean) {
        var list = sbLists.get(sbActiveKey);
        if (!list) return;
        list.servers.forEach(function (entry) {
            /* hidden servers are checked again only when a scan returns them */
            if (!entry.offline) sbQueueProbe(entry, force);
        });
    }

    function sbPumpProbes() {
        while (sbProbe.active < SB.probeConcurrency && sbProbe.queue.length) {
            /* the loop condition checked queue.length */
            var entry = /** @type {LmSbEntry} */ ((sbProbe.queue.shift()) as LmSbEntry);
            entry.queued = false;
            var list = sbLists.get(entry.listKey);
            if (!list || list.servers.get(entry.host) !== entry || entry.active || !sbProbeAllowed(sbContext(), entry)) continue;
            entry.active = true;
            entry.lastAttempt = Date.now();
            sbProbe.active++;
            sbRunProbe(entry, sbProbeDone.bind(null, entry));
        }
    }

    /** @param {LmSbEntry} entry @param {LmSbProbeResult} result */
    function sbProbeDone(entry: LmSbEntry, result: LmSbProbeResult) {
        entry.active = false;
        sbProbe.active--;
        if (result.ok) {
            entry.players = result.count;
            entry.bots = result.bots || 0;
            entry.checkedAt = Date.now();
            entry.names = result.names || null;
            entry.namesAt = result.names ? entry.checkedAt : 0;
            entry.status = result.count + (result.bots || 0) === 0 ? 'empty' : result.capped ? 'capped' : 'measured';
            entry.source = 'existing-probe';
            entry.popKind = result.capped ? 'estimated' : 'reported';
            entry.fails = 0;
            entry.offline = false;
        } else if (result.reason !== 'cancelled') {
            entry.status = result.reason;
            /* Every failed count (closed, unreachable, never answers) counts towards dropping
             * the server, except the ones caused by this page itself */
            if (result.reason !== 'probe-realm-unavailable' && result.reason !== 'versions-unknown') {
                entry.fails++;
                if (entry.fails >= SB.offlineAfterFails && entry.host !== sbCurrent.host) {
                    entry.offline = true;
                    entry.players = null;
                }
            }
        }
        sbRender();
        sbPumpProbes();
    }

    /*
     * Spectator connection: handshake (254 protocol, 255 client version), wait for
     * the 241 key, answer 242 with spectate (1), reply to pings (226 -> 227) and
     * finish on the first whole leaderboard (53/54: everyone in the arena). The 69
     * minimap list stops at 20 players, so it is used only when no leaderboard came
     * within the observation time. No login is ever sent.
     */
    /** @param {LmSbEntry} entry @param {(result: LmSbProbeResult) => void} done */
    function sbRunProbe(entry: LmSbEntry, done: (result: LmSbProbeResult) => void) {
        var realm = sbProbeRealm();
        /* the probe iframe's own WebSocket constructor (another realm) */
        var ProbeWebSocket = /** @type {typeof WebSocket | null | undefined} */ ((realm && realm.WebSocket) as typeof WebSocket | null | undefined);
        if (!ProbeWebSocket) {
            done({ ok: false, reason: 'probe-realm-unavailable' });
            return;
        }
        var lm = window.legendmod || {};
        var m = window.master || {};
        var clientVersion = (Number(lm.clientVersion) || Number(m.clientVersion) || 0) >>> 0;
        /* master's protocol version is the one source (the player's copy follows it at the handshake) */
        var protocolVersion = (Number(m.protocolVersion) || Number(lm.protocolVersion) || 0) >>> 0;
        if (!clientVersion || !protocolVersion) {
            done({ ok: false, reason: 'versions-unknown' });
            return;
        }
        var url = sbWebSocketUrl(entry.endpoint);
        var arenaName = sbArenaName(url);
        /** @type {number | null} */
        var incomingKey: number | null = null;
        /** @type {number | null} */
        var outgoingKey: number | null = null;
        var spectateSent = false;
        var finished = false;
        var stage = 'connecting';
        var healthAfterSpectate = 0;
        var positiveLeaderboard = false;
        /** @type {number | null} */
        var ghostCount: number | null = null;
        /** @type {number | null} */
        var observeTimer: number | null = null;
        /** @type {WebSocket | null} */
        var socket: WebSocket | null = null;

        var cancel = function () {
            finish({ ok: false, reason: 'cancelled' });
        };
        sbProbe.cancels.add(cancel);
        var timeout = setTimeout(function () {
            finish({ ok: false, reason: 'timeout-' + stage });
        }, SB.probeTimeoutMs);

        /** @param {LmSbProbeResult} result */
        function finish(result: LmSbProbeResult) {
            if (finished) return;
            finished = true;
            sbProbe.cancels.delete(cancel);
            clearTimeout(timeout);
            /* clearTimeout(null) does nothing */
            clearTimeout(/** @type {number | undefined} */ ((observeTimer) as number | undefined));
            if (socket) {
                socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
                try {
                    if (socket.readyState < 2) socket.close();
                } catch (e) { }
            }
            done(result);
        }

        /** @param {Uint8Array} plain @returns {boolean} */
        function sendEncrypted(plain: Uint8Array): boolean {
            if (outgoingKey === null || !socket || socket.readyState !== 1) return false;
            try {
                socket.send(sbXor(plain, outgoingKey));
            } catch (e) {
                return false;
            }
            outgoingKey = sbRotateKey(outgoingKey);
            return true;
        }

        /** @param {number} opcode @param {number} value @returns {Uint8Array} */
        function uint32Packet(opcode: number, value: number): Uint8Array {
            return Uint8Array.of(opcode, value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255);
        }

        /** @param {unknown} data */
        function receive(data: unknown) {
            var raw = sbToBytes(data);
            if (finished || !raw || !raw.length) return;
            if (incomingKey === null) {
                var keyPacket = sbParseKeyPacket(raw, clientVersion);
                if (keyPacket) {
                    incomingKey = keyPacket.incomingKey;
                    outgoingKey = sbMurmur2(arenaName + keyPacket.serverVersion, 255);
                    stage = 'server-ready';
                }
                return;
            }
            var plain = sbExpand(sbXor(raw, incomingKey));
            var opcode = plain[0];
            if (opcode === 242 && !spectateSent) {
                if (!sendEncrypted(Uint8Array.of(1))) {
                    finish({ ok: false, reason: 'spectate-send-failed' });
                    return;
                }
                spectateSent = true;
                stage = 'population';
                observeTimer = setTimeout(function () {
                    if (ghostCount !== null) {
                        finish({ ok: true, count: ghostCount, bots: 0, capped: ghostCount >= 20 });
                        return;
                    }
                    finish({
                        ok: false,
                        reason: positiveLeaderboard ? 'players-present-count-unavailable'
                            : healthAfterSpectate ? 'population-list-not-received'
                                : 'no-traffic-after-spectate'
                    });
                }, SB.probeObservationMs);
                return;
            }
            var ping = opcode === 226 && plain.length === 3;
            if (ping) {
                var pong = plain.slice();
                pong[0] = 227;
                if (!sendEncrypted(pong)) {
                    finish({ ok: false, reason: 'ping-reply-failed' });
                    return;
                }
            }
            if (spectateSent && (ping || sbIsWorldTraffic(plain))) healthAfterSpectate++;
            if (opcode === 50 && plain.length >= 5) {
                var n = sbReadUint32LE(plain, 1);
                if (n <= 16 && plain.length === 5 + n * 4) {
                    var view = new DataView(plain.buffer, plain.byteOffset, plain.byteLength);
                    for (var i = 0; i < n; i++) {
                        var fraction = view.getFloat32(5 + i * 4, true);
                        if (isFinite(fraction) && fraction > 0) positiveLeaderboard = true;
                    }
                }
            }
            var nicks = sbReadLeaderboardNicks(plain);
            if (nicks !== null) {
                var split = sbSplitBots(nicks);
                finish({ ok: true, count: split.players, bots: split.bots, names: sbNameSet(nicks) });
                return;
            }
            var count = sbReadPopulation(plain);
            if (count !== null) ghostCount = count;
        }

        try {
            socket = new ProbeWebSocket(url);
            socket.binaryType = 'arraybuffer';
        } catch (e) {
            finish({ ok: false, reason: 'socket-create-failed' });
            return;
        }
        socket.onopen = function () {
            stage = 'handshake';
            try {
                /* onopen is the socket's own handler: socket is set */
                /** @type {WebSocket} */ ((socket) as WebSocket).send(uint32Packet(254, protocolVersion));
                /** @type {WebSocket} */ ((socket) as WebSocket).send(uint32Packet(255, clientVersion));
            } catch (e) {
                finish({ ok: false, reason: 'handshake-send-failed' });
            }
        };
        socket.onmessage = function (event) {
            if (finished) return;
            try {
                receive(event.data);
            } catch (e) {
                finish({ ok: false, reason: 'decode-error' });
            }
        };
        socket.onclose = function () {
            finish({ ok: false, reason: 'closed-' + stage });
        };
        socket.onerror = function () {
            finish({ ok: false, reason: 'socket-error-' + stage });
        };
    }

    function sbRefreshCounts() {
        sbProbe.lastCycle = Date.now();
        /* not forced: opening the list twice in a row does not count every server twice */
        sbQueueAll(false);
    }

    /* ---------- joining ---------- */

    /* What master.findServer does with an answer: remember the endpoint and connect. */
    /** @param {string} host @returns {boolean} */
    function sbRequestJoin(host: string): boolean {
        host = _lmServerKey(host, true);
        var ctx = sbContext();
        if (!host || !ctx.scannable || host === ctx.currentHost || sbJoin) return false;
        var list = sbLists.get(ctx.key);
        var entry = list && list.servers.get(host);
        var m = window.master;
        if (!entry || entry.offline || !m || typeof m.connect !== 'function') return false;
        if (ctx.alive && !window.confirm(lmT('game2.sbLeaveJoin', [entry.alias]))) return false;

        sbCancelScan();
        sbStopProbes();
        /* #123: the attempt and the connection generation it started: only connectionReady on this
         * arena ends it as joined (sbOnReady); a server picked since (token, ?sip= link, private server),
         * another region or mode drops it without a word */
        var join: LmSbJoin = sbJoin = { id: ++sbJoinSeq, host: host, key: ctx.key, alias: entry.alias, startedAt: Date.now(), generation: 0, ready: false };
        try {
            var generation = ++m.connectionGeneration;
            join.generation = generation;
            m.curValidFindServer++;
            clearTimeout(m.findServerTimer);
            m.findServerTimer = null;
            if (typeof m._lmResetRealmRecovery === 'function') m._lmResetRealmRecovery(true);
            else m._lmFindGaveUp = false;
            m.backoffPeriod = 500;
            m.serverIP = entry.endpoint;
            m.connect(entry.endpoint, generation);
        } catch (e) {
            sbJoin = null;
            /* #195 MS-R08: a thrown message can name the endpoint, so the toast is private (held while Streamer Mode is on) */
            sbWarn(lmT('game2.sbSwitchFailed', [(e && /** @type {Error} */ ((e) as Error).message ? /** @type {Error} */ ((e) as Error).message : e)] /* a thrown value, read like an Error */), true);
            console.error('[Servers] Join failed:', e);
            return false;
        }
        /* owner 2026-12-14: no "Joining <server>…" toast (needless); failures still warn */
        console.log('[Servers] Joining ' + entry.alias + ' (' + entry.endpoint + ')');
        return true;
    }

    /** @param {LmSbContext} ctx */
    function sbCheckJoin(ctx: LmSbContext) {
        if (!sbJoin) return;
        var m = window.master;
        if (sbJoin.key !== ctx.key || sbJoin.ready || (!sbReadyHooked && ctx.currentHost === sbJoin.host && ctx.connected)) {
            sbJoin = null;
        } else if (m && m.connectionGeneration !== sbJoin.generation && m._lmDirectGen === m.connectionGeneration) {
            /* a server the user picked since owns the connection (core.connect -> master._lmSupersede) */
            sbJoin = null;
        } else if (Date.now() < sbJoin.startedAt) {
            /* a wall clock set back since the join began: its timeout starts again from now (it never came,
             * and the join held the count refreshes back, until the clock caught up) */
            sbJoin.startedAt = Date.now();
        } else if (Date.now() - sbJoin.startedAt > SB.joinTimeoutMs) {
            sbWarn(lmT('game2.sbJoinFailed', [sbJoin.alias]), true);
            sbRecordFailure(sbJoin, m && m.connectionGeneration !== sbJoin.generation ? 'fail' : 'timeout');
            sbJoin = null;
        }
    }

    /* #123: LMEvents connectionReady (map-bounds.js: once per connection, at its first map border, for
     * the connection it names): the confirmed arena. It ends the join of that arena; an older attempt
     * or another arena's connection changes nothing. */
    function sbOnReady() {
        var ctx = sbContext();
        if (!ctx.currentHost) return;
        if (sbJoin && !sbJoin.ready && sbJoin.host === ctx.currentHost && sbJoin.key === ctx.key) sbJoin.ready = true;
        /* the arena becomes current here when the tick has not seen it yet */
        sbTrackCurrent(ctx);
        sbRecordVisit(ctx);
    }

    /* ---------- dropdown ---------- */

    function sbInstallStyles() {
        if (document.getElementById('lm-server-list-style')) return;
        var style = document.createElement('style');
        style.id = 'lm-server-list-style';
        style.textContent =
            '#lm-server-list-row{clear:both;padding-top:6px}' +
            '#lm-server-list{float:left;width:65%;height:34px;padding:4px 8px}' +
            '#lm-server-list option.lm-server-current{font-weight:bold}' +
            '#lm-server-scan{float:right;width:33%;height:34px;padding:4px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}';
        (document.head || document.documentElement).appendChild(style);
    }

    /** @returns {HTMLElement | null} */
    function sbEnsureUI(): HTMLElement | null {
        var info = document.getElementById('server-info');
        if (!info) return null;
        var row = document.getElementById('lm-server-list-row');
        if (row && row.parentNode === info) return row;
        /* found by getElementById, so it is in the document */
        if (row) /** @type {Node} */ ((row.parentNode) as Node).removeChild(row);
        sbInstallStyles();
        row = document.createElement('div');
        row.id = 'lm-server-list-row';
        row.className = 'clearfix';
        row.style.display = 'none';
        row.innerHTML =
            '<select id="lm-server-list" class="form-control" aria-label="' + _lmTH('game2.sbSwitch', '') + '" data-i18n-aria-label="game2.sbSwitch"></select>' +
            '<button type="button" id="lm-server-scan" class="btn btn-primary"><i class="fa fa-search"></i> <span>' + _lmTH('game2.sbScan', '') + '</span></button>';
        var party = document.getElementById('ogario-party');
        if (party && party.parentNode === info) info.insertBefore(row, party);
        else info.appendChild(row);

        /* the innerHTML above made both controls */
        var select = /** @type {HTMLSelectElement} */ ((row.querySelector('#lm-server-list')) as HTMLSelectElement);
        select.addEventListener('change', function () {
            var host = select.value;
            select.blur();
            if (host === SB_BROWSE) {
                sbLastSignature = '';
                sbRender();
                sbViewOpen();
                return;
            }
            sbRequestJoin(host);
            sbLastSignature = '';
            sbRender();
        });
        /* Opening the list asks every server for a fresh count */
        select.addEventListener('focus', function () {
            sbRefreshCounts();
        });
        select.addEventListener('blur', function () {
            sbLastSignature = '';
            sbRender();
        });
        /** @type {HTMLButtonElement} */ ((row.querySelector('#lm-server-scan')) as HTMLButtonElement).addEventListener('click', function () {
            if (sbScan.running) sbCancelScan();
            else sbStartScan(true);
            sbRender();
        });
        sbLastSignature = '';
        return row;
    }

    /** @param {LmSbEntry} entry @returns {string} */
    function sbCountText(entry: LmSbEntry): string {
        if (entry.players !== null) return sbPopulationText(entry.players, entry.bots || 0);
        if (entry.active || entry.queued) return lmT('game2.sbChecking');
        return lmT('game2.sbPlayers', ['?']);
    }

    /** @param {LmSbEntry} entry @returns {string} */
    function sbEntryTitle(entry: LmSbEntry): string {
        var title = entry.alias + ' — ' + sbHostTail(entry.host);
        if (entry.checkedAt) title += '\n' + lmT('game2.sbCountedAt', [new Date(entry.checkedAt).toLocaleTimeString()]);
        if (entry.bots) title += '\n' + lmT('game2.sbBotsTip');
        if (entry.status && entry.status !== 'live' && entry.status !== 'measured') title += '\n' + lmT('game2.sbLastCheck', [entry.status === 'empty' ? lmT('game2.sbStEmpty') : entry.status === 'capped' ? lmT('game2.sbStCapped') : entry.status]); // i18n-ok: other statuses are error codes
        return title;
    }

    /* Current server first, then the most players; servers not counted yet last. */
    /** @param {LmSbContext} ctx @returns {LmSbItem[]} */
    function sbBuildItems(ctx: LmSbContext): LmSbItem[] {
        var list = ctx.key ? sbLists.get(ctx.key) : null;
        /** @type {LmSbItem[]} */
        var items: LmSbItem[] = [];
        /** @type {LmSbItem | null} */
        var currentItem: LmSbItem | null = null;
        if (ctx.currentHost) {
            var current = list && list.servers.get(ctx.currentHost);
            var count = sbCurrentCount(ctx);
            var partyToken = window.master && window.master.partyToken;
            var name = ctx.mode === ':party' ? (partyToken && !sbPrivate() ? lmT('game2.modeParty') + ' ' + partyToken : lmT('game2.sbPartyServer'))
                : current ? current.alias : lmT('game2.sbThisServer');
            currentItem = {
                value: ctx.currentHost,
                text: '★ ' + name + ' · ' + (count !== null ? sbPopulationText(count, sbCurrent.bots || 0) : ctx.connected ? lmT('game2.sbCounting') : lmT('game2.sbConnecting')) + ' · ' + lmT('game2.sbYouHere'),
                title: (current ? sbEntryTitle(current) : name + ' — ' + sbHostTail(ctx.currentHost)),
                current: true
            };
            items.push(currentItem);
        }
        if (list && ctx.scannable) {
            /** @type {LmSbEntry[]} */
            var others: LmSbEntry[] = [];
            list.servers.forEach(function (entry) {
                if (entry.host !== ctx.currentHost && !entry.offline) others.push(entry);
            });
            others.sort(function (a, b) {
                var pa = a.players === null ? -1 : a.players;
                var pb = b.players === null ? -1 : b.players;
                return pb - pa || a.index - b.index;
            });
            /* One arena can come back from matchmaking under another address: an entry whose
             * players are mostly the ones of your arena, or of one listed above it, is that
             * arena again. It is left out and named in the first one's tooltip. */
            /** @type {{ names: string[], at: number | undefined, item: LmSbItem }[]} */
            var shown: { names: string[], at: number | undefined, item: LmSbItem }[] = [];
            if (currentItem && sbCurrent.names) shown.push({ names: sbCurrent.names, at: sbCurrent.rawAt, item: currentItem });
            others.forEach(function (entry) {
                for (var d = 0; d < shown.length; d++) {
                    if (sbSameArena(entry.names, entry.namesAt, shown[d].names, shown[d].at)) {
                        shown[d].item.title += '\n' + lmT('game2.sbSameArena', [entry.alias + ' (' + sbHostTail(entry.host) + ')']);
                        return;
                    }
                }
                var joining = sbJoin && sbJoin.host === entry.host;
                var item = {
                    value: entry.host,
                    text: entry.alias + ' · ' + (joining ? lmT('game2.sbJoiningShort') : sbCountText(entry)),
                    title: sbEntryTitle(entry),
                    current: false
                };
                items.push(item);
                if (entry.names) shown.push({ names: entry.names, at: entry.namesAt, item: item });
            });
        }
        if (!items.length) {
            items.push({ value: '', text: sbScan.running ? lmT('game2.sbLooking') : lmT('game2.sbNoneYet'), title: '', current: false, disabled: true });
        }
        /* #123: the last entry opens the Browse servers window (it never joins) */
        items.push({ value: SB_BROWSE, text: lmT('game2.sbBrowse'), title: '', current: false });
        return items;
    }

    /** @param {HTMLOptionElement} option @param {LmSbItem} item */
    function sbFillOption(option: HTMLOptionElement, item: LmSbItem) {
        if (option.value !== item.value) option.value = item.value;
        if (option.textContent !== item.text) option.textContent = item.text;
        if (option.title !== item.title) option.title = item.title;
        var cls = item.current ? 'lm-server-current' : '';
        if (option.className !== cls) option.className = cls;
        if (option.disabled !== !!item.disabled) option.disabled = !!item.disabled;
    }

    /* the finder row, and the Browse servers window while it is open */
    /** @param {LmSbContext} [ctx] */
    function sbRender(ctx?: LmSbContext) {
        ctx = ctx || sbContext();
        sbRenderRow(ctx);
        if (sbView.root) sbViewRender(ctx);
    }

    /** @param {LmSbContext} ctx */
    function sbRenderRow(ctx: LmSbContext) {
        var row = sbEnsureUI();
        if (!row) return;
        if (!ctx.visible) {
            if (row.style.display !== 'none') row.style.display = 'none';
            return;
        }
        if (row.style.display === 'none') row.style.display = '';

        /* sbEnsureUI made the row with both controls */
        var select = /** @type {HTMLSelectElement} */ ((row.querySelector('#lm-server-list')) as HTMLSelectElement);
        var items = sbBuildItems(ctx);
        var selected = sbJoin ? sbJoin.host : items[0].value;
        var focused = document.activeElement === select;
        var signature = JSON.stringify([items, selected]);
        if (signature !== sbLastSignature) {
            if (focused) {
                /* The list may be open: change the words only, never the order */
                /** @type {Record<string, HTMLOptionElement>} */
                var byValue: Record<string, HTMLOptionElement> = Object.create(null) as Record<string, HTMLOptionElement>;
                Array.prototype.forEach.call(select.options, function (option: HTMLOptionElement) {
                    byValue[option.value] = option;
                });
                items.forEach(function (item) {
                    var option = byValue[item.value];
                    if (!option) {
                        option = document.createElement('option');
                        select.appendChild(option);
                    }
                    sbFillOption(option, item);
                });
                sbLastSignature = '';
            } else {
                while (select.options.length > items.length) select.removeChild(/** @type {ChildNode} */ ((select.lastChild) as ChildNode)); /* it has options left */
                items.forEach(function (item, i) {
                    var option = select.options[i];
                    if (!option) {
                        option = document.createElement('option');
                        select.appendChild(option);
                    }
                    sbFillOption(option, item);
                });
                select.value = selected;
                sbLastSignature = signature;
            }
        }
        if (select.disabled !== !!sbJoin) select.disabled = !!sbJoin;

        var button = /** @type {HTMLButtonElement} */ ((row.querySelector('#lm-server-scan')) as HTMLButtonElement);
        var scanning = sbScan.running && sbScan.key === ctx.key;
        var btnDisabled = !ctx.scannable || !!sbJoin;
        if (button.disabled !== btnDisabled) button.disabled = btnDisabled;
        var btnClass = 'btn ' + (scanning ? 'btn-danger' : 'btn-primary');
        if (button.className !== btnClass) button.className = btnClass;
        var btnTitle = ctx.scannable ? (scanning ? lmT('game2.sbStopTip') : lmT('game2.sbMoreTip', [sbRegionLabel(ctx.region) + ' ' + SB_MODE_LABELS[ctx.mode]])) : lmT('game2.sbPartyNoScan');
        /* why the last scan failed, in the tooltip (the row has no status line) */
        if (!scanning && sbScan.error && sbScan.key === ctx.key) btnTitle += '\n' + sbScan.error;
        if (button.title !== btnTitle) button.title = btnTitle;
        var label = /** @type {HTMLSpanElement} */ ((button.querySelector('span')) as HTMLSpanElement);
        var icon = /** @type {HTMLElement} */ ((button.querySelector('i')) as HTMLElement);
        var _lmSbLbl = scanning ? lmT('game2.sbStop') : lmT('game2.sbScan');
        if (label.textContent !== _lmSbLbl) label.textContent = _lmSbLbl;
        var iconClass = scanning ? 'fa fa-stop' : 'fa fa-search';
        if (icon.className !== iconClass) icon.className = iconClass;
    }

    /* ---------- Browse servers window (#123) ---------- */

    /* The dropdown's last entry opens it (never a host key). Built when opened, removed when closed:
     * closed, it has no element, listener or timer. While open, the 1 s tick and the finder's own
     * events repaint it (no loop, scan or socket of its own); Join, the star and the scan button use
     * the finder's join, preferences and scan. */
    var SB_BROWSE = 'lm:browse';
    /** @type {LmSbViewState} */
    var sbView: LmSbViewState = { root: null, tab: 'all', query: '', region: '', mode: '', sort: 'pop', desc: true, details: new Set(), sig: '', optSig: '', scanFromView: false };
    /** @type {Map<string, LmSbView>} the rows shown, by arena key */
    var sbViewRows: Map<string, LmSbView> = new Map();
    var SB_STATUS_RANK: Record<LmSbView['status'], number> = { current: 0, known: 1, unknown: 2, unreachable: 3 };

    /** @param {string} mode @returns {string} */
    function sbModeLabel(mode: string): string {
        return Object.prototype.hasOwnProperty.call(SB_MODE_LABELS, mode) ? SB_MODE_LABELS[mode] : mode;
    }

    /** @param {string} a @param {string} b @returns {number} */
    function sbCompareText(a: string, b: string): number {
        try {
            return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
        } catch (e) {
            return a < b ? -1 : a > b ? 1 : 0;
        }
    }

    /* Every arena the page knows: the one you are on, the lists of this session (Party arenas are
     * never listed), your favourites and recent arenas. Nothing is asked of a server here. */
    /** @param {LmSbContext} ctx @returns {LmSbView[]} */
    function sbBuildViews(ctx: LmSbContext): LmSbView[] {
        var prefs = sbPrefsLoad();
        var byKey = new Map<string, LmSbView>();
        var favs = new Map<string, LmSbFav>();
        prefs.favs.forEach(function (f) { favs.set(f.k, f); });
        var recent = new Map<string, number>();
        prefs.recent.forEach(function (r, i) { recent.set(r.k, i); });

        /** @param {string} host @param {string} region @param {string} mode @param {LmSbEntry | null} entry */
        function add(host: string, region: string, mode: string, entry: LmSbEntry | null) {
            var key = sbArenaKey(host);
            if (byKey.has(key) || mode === ':party') return;
            var fav = favs.get(key) || null;
            var hist = sbHistory(key);
            var listKey = region + '|' + mode;
            var current = !!ctx.currentHost && ctx.currentHost === host && ctx.key === listKey && sbCurrent.key === ctx.key;
            /** @type {LmSbMetric | null} */
            var population: LmSbMetric | null = null;
            /** @type {LmSbMetric | null} */
            var rtt: LmSbMetric | null = null;
            var bots = 0;
            if (current) {
                var count = sbCurrentCount(ctx);
                if (count !== null) {
                    population = { value: count, observedAt: sbCurrent.rawAt, source: 'live-protocol', kind: !sbCurrent.fromLb && count >= 20 ? 'estimated' : 'reported' };
                    bots = sbCurrent.bots || 0;
                }
                if (sbCurrent.rtt !== null) rtt = { value: sbCurrent.rtt, observedAt: sbCurrent.rttAt, source: 'live-protocol', kind: 'measured' };
            } else if (entry) {
                if (entry.players !== null && entry.checkedAt) {
                    population = { value: entry.players, observedAt: entry.checkedAt, source: entry.source || 'existing-probe', kind: entry.popKind || 'reported' };
                    bots = entry.bots || 0;
                }
                if (typeof entry.rtt === 'number' && entry.rttAt) rtt = { value: entry.rtt, observedAt: entry.rttAt, source: 'live-protocol', kind: 'measured' };
            }
            /* not measured in this session: the median of your past visits (shown as old when it is) */
            if (!rtt && hist.rtt) rtt = hist.rtt;
            var why = current ? lmT('game2.sbYouHere')
                : !ctx.scannable || listKey !== ctx.key ? lmT('game2.sbNotHere')
                    : !entry || entry.offline ? lmT('game2.sbNotListed')
                        : sbJoin ? lmT('game2.sbBusy') : '';
            byKey.set(key, {
                key: key,
                host: host,
                region: region,
                mode: mode,
                name: entry ? entry.alias : sbHostTail(host),
                label: fav ? fav.l : '',
                rtt: rtt,
                population: population,
                bots: bots,
                status: current ? 'current' : entry ? (entry.offline ? 'unreachable' : 'known') : 'unknown',
                fav: !!fav,
                recent: recent.has(key) ? /** @type {number} */ ((recent.get(key)) as number) : -1,
                joinable: !why,
                why: why,
                entry: entry,
                samples: hist.samples
            });
        }

        if (ctx.scannable && ctx.currentHost && sbCurrent.key === ctx.key) {
            var curList = sbLists.get(ctx.key);
            add(ctx.currentHost, ctx.region, ctx.mode, (curList && curList.servers.get(ctx.currentHost)) || null);
        }
        sbLists.forEach(function (list) {
            list.servers.forEach(function (entry) { add(entry.host, list.region, list.mode, entry); });
        });
        prefs.favs.forEach(function (f) { add(f.k.slice(7), f.r, f.m, null); });
        prefs.recent.forEach(function (r) { add(r.k.slice(7), r.r, r.m, null); });
        return Array.from(byKey.values());
    }

    /* the tab, the search text (name, your label, region, mode, provider, address) and the two filters */
    /** @param {LmSbView[]} views @param {LmSbFilter} f @returns {LmSbView[]} */
    function sbFilterViews(views: LmSbView[], f: LmSbFilter): LmSbView[] {
        var q = f.query.trim().toLowerCase();
        return views.filter(function (v) {
            if (f.tab === 'favs' && !v.fav) return false;
            if (f.tab === 'recent' && v.recent < 0) return false;
            if (f.region && v.region !== f.region) return false;
            if (f.mode && v.mode !== f.mode) return false;
            if (!q) return true;
            return [v.name, v.label, v.region, sbRegionLabel(v.region), v.mode, sbModeLabel(v.mode), 'agar.io', sbHostTail(v.host)]
                .join(' ').toLowerCase().indexOf(q) >= 0;
        });
    }

    /* The arena you are on first (outside the sort); the rest by the column, unknown and old values
     * last in both directions, ties by arena key: the same data gives the same order every time. */
    /** @param {LmSbView[]} views @param {LmSbSortKey} sort @param {boolean} desc @param {number} now @returns {LmSbView[]} */
    function sbSortViews(views: LmSbView[], sort: LmSbSortKey, desc: boolean, now: number): LmSbView[] {
        var dir = desc ? -1 : 1;
        var pinned = views.filter(function (v) { return v.status === 'current'; });
        var rest = views.filter(function (v) { return v.status !== 'current'; });
        rest.sort(function (a, b) {
            var r = 0;
            if (sort === 'pop') r = sbCompareMetric(a.population, b.population, now, SB.popFreshMs, desc);
            else if (sort === 'rtt') r = sbCompareMetric(a.rtt, b.rtt, now, SB.rttFreshMs, desc);
            else if (sort === 'name') r = dir * sbCompareText(a.label || a.name, b.label || b.name);
            else if (sort === 'region') r = dir * sbCompareText(a.region + ' ' + a.mode, b.region + ' ' + b.mode);
            else if (sort === 'status') r = dir * (SB_STATUS_RANK[a.status] - SB_STATUS_RANK[b.status]);
            else r = (a.recent < 0 ? 1 : 0) - (b.recent < 0 ? 1 : 0) || dir * (a.recent - b.recent);
            return r || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
        });
        return pinned.concat(rest);
    }

    /* "74 ms", "74 ms (old)" or a dash; class old for an old value */
    /** @param {LmSbMetric | null} m @param {number} now @param {number} maxAge @param {string} text @returns {{ text: string, old: boolean }} */
    function sbMetricText(m: LmSbMetric | null, now: number, maxAge: number, text: string): { text: string, old: boolean } {
        if (!m || !Number.isFinite(m.value) || m.value < 0) return { text: '—', old: false };
        return sbMetricValid(m, now, maxAge) ? { text: text, old: false } : { text: lmT('game2.sbOld', [text]), old: true };
    }

    /** @param {LmSbMetric | null} m @returns {string} */
    function sbSourceText(m: LmSbMetric | null): string {
        if (!m) return lmT('game2.unknown');
        var src = m.source === 'live-protocol' ? lmT('game2.sbSrcLive') : m.source === 'existing-probe' ? lmT('game2.sbSrcProbe') : lmT('game2.sbSrcHistory');
        return src + (m.observedAt ? '\n' + lmT('game2.sbSeenAt', [new Date(m.observedAt).toLocaleString()]) : '');
    }

    function sbViewStyles() {
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        if (document.getElementById('lm-sbv-style')) return;
        var st = document.createElement('style');
        st.id = 'lm-sbv-style';
        st.textContent =
            '#lm-sbv{position:fixed;left:0;top:0;right:0;bottom:0;z-index:999992;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);padding:8px;box-sizing:border-box}' +
            '#lm-sbv *{box-sizing:border-box}#lm-sbv:focus{outline:none}' +
            '#lm-sbv .lm-sbv-panel{width:900px;max-width:100%;max-height:100%;display:flex;flex-direction:column;background:var(--lm-w-bg,var(--lm-pc,#1b1d22));color:var(--lm-tc,#e8e8e8);font-size:var(--lm-w-fs,12px);overflow:hidden}' +
            '#lm-sbv .lm-sbv-head{display:flex;align-items:center;gap:6px;padding:var(--lm-w-hpad,4px 6px 4px 12px);background:var(--lm-w-head,transparent);border-bottom:1px solid var(--lm-w-sep,rgba(255,255,255,.1))}' +
            '#lm-sbv .lm-sbv-title{flex:1 1 auto;font-size:var(--lm-w-title,14px);font-weight:700;text-transform:uppercase;letter-spacing:1px;color:var(--lm-mc,inherit)}' +
            '#lm-sbv .lm-sbv-x{width:var(--lm-w-x,36px);height:var(--lm-w-x,36px);border:0;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn,rgba(255,255,255,.06));color:inherit;font-size:18px;cursor:pointer}' +
            '#lm-sbv .lm-sbv-bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--lm-w-gap,6px);padding:6px 10px;border-bottom:1px solid var(--lm-w-sep,rgba(255,255,255,.1))}' +
            '#lm-sbv button,#lm-sbv input,#lm-sbv select{min-height:var(--lm-w-ctl,28px);font:inherit;color:inherit;border:1px solid var(--lm-pc2,#555);border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn,rgba(255,255,255,.06));padding:2px 8px;touch-action:manipulation}' +
            '#lm-sbv input,#lm-sbv select{background:var(--lm-w-field,rgba(0,0,0,.22))}#lm-sbv select option{color:#000;background:#fff}' +
            '#lm-sbv button{cursor:pointer}#lm-sbv button:disabled{opacity:.45;cursor:default}' +
            '#lm-sbv .lm-sbv-tab[aria-selected="true"]{border-color:var(--lm-mc,#01d9cc);color:var(--lm-w-acc,var(--lm-mc,#01d9cc))}' +
            '#lm-sbv .lm-sbv-q{flex:1 1 160px;min-width:120px}#lm-sbv .lm-sbv-upd{font-size:var(--lm-w-fs-s,11px);opacity:.75}' +
            '#lm-sbv .lm-sbv-state{padding:4px 10px;font-size:var(--lm-w-fs-s,11px);color:var(--lm-mc,#01d9cc)}#lm-sbv .lm-sbv-state:empty{display:none}' +
            '#lm-sbv .lm-sbv-wrap{flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}' +
            '#lm-sbv table{width:100%;border-collapse:collapse}#lm-sbv th,#lm-sbv td{padding:3px 6px;text-align:left;white-space:nowrap;border-bottom:1px solid var(--lm-w-sep,rgba(255,255,255,.08))}' +
            '#lm-sbv th{position:sticky;top:0;background:var(--lm-w-surface,#1b1d22);z-index:1}#lm-sbv th button{border:0;background:transparent;padding:2px 0;font-weight:700}' +
            '#lm-sbv tr.cur td{font-weight:700}#lm-sbv .old{opacity:.6;font-style:italic}#lm-sbv .lm-sbv-name{border:0;background:transparent;padding:2px 0;text-align:left}' +
            '#lm-sbv .lm-sbv-lbl{display:block;font-size:var(--lm-w-fs-s,11px);opacity:.75}#lm-sbv .lm-sbv-star[aria-pressed="true"]{color:#f5c518}' +
            '#lm-sbv tr.lm-sbv-det td{white-space:pre-line;font-size:var(--lm-w-fs-s,11px);opacity:.9}#lm-sbv tr.lm-sbv-det input{width:180px;margin-right:4px}' +
            '#lm-sbv .lm-sbv-foot{padding:4px 10px;font-size:var(--lm-w-fs-s,11px);opacity:.7;border-top:1px solid var(--lm-w-sep,rgba(255,255,255,.1))}' +
            '@media (max-width:600px){#lm-sbv{padding:0}#lm-sbv .lm-sbv-panel{height:100%}#lm-sbv th,#lm-sbv td{padding:3px 4px}}' +
            '@media (pointer:coarse){#lm-sbv button,#lm-sbv input,#lm-sbv select{min-height:36px}}';
        (document.head || document.documentElement).appendChild(st);
    }

    /** @param {Element | null} el @param {string} text */
    function sbSetText(el: Element | null, text: string) {
        if (el && el.textContent !== text) el.textContent = text;
    }

    /** @param {Element | null} el @param {string} name @param {string} value */
    function sbSetAttr(el: Element | null, name: string, value: string) {
        if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
    }

    function sbViewBuild(): HTMLDivElement & { _lmEsc?: boolean, _lmEscTop?: boolean } {
        sbViewStyles();
        var root: HTMLDivElement & { _lmEsc?: boolean, _lmEscTop?: boolean } = document.createElement('div');
        root.id = 'lm-sbv';
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-modal', 'true');
        root.tabIndex = -1;
        /* Esc closes it first (winstack.js reads the flags) */
        root._lmEsc = true;
        root._lmEscTop = true;
        root.innerHTML =
            '<div class="lm-sbv-panel lm-modal-container lm-w">' +
            '<div class="lm-sbv-head"><div class="lm-sbv-title"></div><button type="button" class="lm-sbv-x" data-act="close">×</button></div>' +
            '<div class="lm-sbv-bar">' +
            '<span role="tablist"><button type="button" role="tab" class="lm-sbv-tab" data-act="tab" data-tab="all"></button> ' +
            '<button type="button" role="tab" class="lm-sbv-tab" data-act="tab" data-tab="favs"></button> ' +
            '<button type="button" role="tab" class="lm-sbv-tab" data-act="tab" data-tab="recent"></button></span>' +
            '<input type="search" class="lm-sbv-q" maxlength="60" autocomplete="off" spellcheck="false">' +
            '<select class="lm-sbv-region"></select><select class="lm-sbv-mode"></select>' +
            '<button type="button" class="lm-sbv-scan" data-act="scan"></button><span class="lm-sbv-upd"></span>' +
            '</div>' +
            '<div class="lm-sbv-state" role="status" aria-live="polite"></div>' +
            '<div class="lm-sbv-wrap"><table><thead><tr>' +
            '<th data-sort="name"><button type="button" data-act="sort" data-sort="name"></button></th>' +
            '<th data-sort="region"><button type="button" data-act="sort" data-sort="region"></button></th>' +
            '<th data-sort="rtt"><button type="button" data-act="sort" data-sort="rtt"></button></th>' +
            '<th data-sort="pop"><button type="button" data-act="sort" data-sort="pop"></button></th>' +
            '<th data-sort="status"><button type="button" data-act="sort" data-sort="status"></button></th>' +
            '<th class="lm-sbv-favh"></th><th></th>' +
            '</tr></thead><tbody></tbody></table></div>' +
            '<div class="lm-sbv-foot"></div>' +
            '</div>';
        /* the game reads mouse buttons, the wheel and keys from window handlers */
        ['mousedown', 'mouseup', 'dblclick', 'contextmenu', 'wheel', 'pointerdown', 'pointerup', 'keyup', 'keypress'].forEach(function (ev) {
            root.addEventListener(ev, function (e) { e.stopPropagation(); }, false);
        });
        root.addEventListener('keydown', sbViewKey, false);
        root.addEventListener('click', sbViewClick, false);
        root.addEventListener('input', function (e) {
            var t = e.target as HTMLElement | null;
            if (t && t.classList.contains('lm-sbv-q')) {
                sbView.query = (t as HTMLInputElement).value;
                sbViewRender(sbContext());
            }
        }, false);
        root.addEventListener('change', function (e) {
            var t = e.target as HTMLElement | null;
            if (!t || t.tagName !== 'SELECT') return;
            if (t.classList.contains('lm-sbv-region')) sbView.region = (t as HTMLSelectElement).value;
            else if (t.classList.contains('lm-sbv-mode')) sbView.mode = (t as HTMLSelectElement).value;
            sbViewRender(sbContext());
        }, false);
        return root;
    }

    /** @param {Element | null} el @returns {string} the arena key of the row el is in */
    function sbRowKey(el: Element | null): string {
        var tr = el && el.closest('tr[data-key]');
        return (tr && tr.getAttribute('data-key')) || '';
    }

    /** @param {MouseEvent} e */
    function sbViewClick(e: MouseEvent) {
        e.stopPropagation();
        var root = sbView.root;
        if (!root) return;
        if (e.target === root) { sbViewClose(); return; }
        var target = e.target as Element | null;
        var btn = target && target.closest('[data-act]');
        if (!btn || (btn as HTMLButtonElement).disabled) return;
        var act = btn.getAttribute('data-act');
        var view = sbViewRows.get(sbRowKey(btn)) || null;
        if (act === 'close') {
            sbViewClose();
            return;
        } else if (act === 'tab') {
            var tab = btn.getAttribute('data-tab');
            sbView.tab = tab === 'favs' ? 'favs' : tab === 'recent' ? 'recent' : 'all';
            if (sbView.tab === 'recent') { sbView.sort = 'recent'; sbView.desc = false; }
            else if (sbView.sort === 'recent') { sbView.sort = 'pop'; sbView.desc = true; }
        } else if (act === 'sort') {
            var key = /** @type {LmSbSortKey} */ ((btn.getAttribute('data-sort') || 'pop') as LmSbSortKey);
            if (sbView.sort === key) sbView.desc = !sbView.desc;
            else { sbView.sort = key; sbView.desc = key === 'pop'; }
        } else if (act === 'scan') {
            if (sbScan.running) sbCancelScan();
            else if (sbStartScan(true)) sbView.scanFromView = true;
            sbRender();
            return;
        } else if (act === 'det' && view) {
            if (sbView.details.has(view.key)) sbView.details.delete(view.key);
            else sbView.details.add(view.key);
        } else if (act === 'fav' && view) {
            if (!sbToggleFav(view.host, view.region, view.mode)) sbWarn(lmT('game2.sbFavFull'));
        } else if (act === 'label' && view) {
            var row = btn.closest('tr');
            var input = row && row.querySelector('input');
            if (input) sbSetLabel(view.key, (input as HTMLInputElement).value);
            if (input) (input as HTMLInputElement).blur();
        } else if (act === 'join' && view) {
            /* the finder's join: its confirmation while one of your players lives, its supersession */
            if (view.joinable && sbRequestJoin(view.host)) {
                sbViewClose();
                sbLastSignature = '';
                sbRender();
                return;
            }
        } else {
            return;
        }
        sbViewRender(sbContext());
    }

    /* Esc closes; the arrows move between the rows; Enter in a label field saves it */
    /** @param {KeyboardEvent} e */
    function sbViewKey(e: KeyboardEvent) {
        e.stopPropagation();
        var root = sbView.root;
        if (!root) return;
        /* the Hotkeys window's "Close window" key (#233), Escape without the window stack */
        var ws = window.LMWinStack;
        if (ws && typeof ws.closeKey === 'function' ? ws.closeKey(e) : e.key === 'Escape' || e.keyCode === 27) {
            e.preventDefault();
            sbViewClose();
            return;
        }
        var active = document.activeElement;
        var tbody = root.querySelector('tbody');
        if (!active || !tbody || !tbody.contains(active)) return;
        if (e.key === 'Enter' && active.tagName === 'INPUT') {
            e.preventDefault();
            var save = active.closest('tr') && (active.closest('tr') as HTMLTableRowElement).querySelector('[data-act="label"]');
            if (save) (save as HTMLElement).click();
            return;
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        var names = Array.prototype.slice.call(tbody.querySelectorAll('[data-act="det"]')) as HTMLElement[];
        var at = names.indexOf(active as HTMLElement);
        if (at < 0) {
            var key = sbRowKey(active);
            for (var i = 0; i < names.length; i++) if (sbRowKey(names[i]) === key) at = i;
        }
        var next = names[Math.max(0, Math.min(names.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) {
            e.preventDefault();
            next.focus();
        }
    }

    function sbViewOpen() {
        if (sbView.root) {
            sbView.root.focus();
            return;
        }
        if (!document.body) return;
        var root = sbView.root = sbViewBuild();
        sbView.sig = '';
        sbView.optSig = '';
        document.body.appendChild(root);
        /* as opening the dropdown: a fresh count of this list's servers, within the probe limits */
        sbRefreshCounts();
        sbViewRender(sbContext());
        var q = root.querySelector('.lm-sbv-q');
        if (q) (q as HTMLInputElement).focus();
    }

    /* closed: its element goes, and a scan it started stops */
    function sbViewClose() {
        var root = sbView.root;
        if (!root) return;
        sbView.root = null;
        if (root.parentNode) root.parentNode.removeChild(root);
        if (sbView.scanFromView && sbScan.running) sbCancelScan();
        sbView.scanFromView = false;
        /* the counts it asked for end with it when the menu is hidden (no spectator sockets behind it) */
        if (!sbMenuShown) sbStopProbes();
        sbView.details.clear();
        sbViewRows.clear();
        var select = document.getElementById('lm-server-list');
        if (select && document.activeElement === document.body) select.focus();
        sbRender();
    }

    /** @param {LmSbContext} ctx */
    function sbViewRender(ctx: LmSbContext) {
        var root = sbView.root;
        if (!root) return;
        var now = Date.now();
        var all = sbBuildViews(ctx);
        var views = sbSortViews(sbFilterViews(all, sbView), sbView.sort, sbView.desc, now);

        sbSetText(root.querySelector('.lm-sbv-title'), lmT('game2.sbBrowseTitle'));
        sbSetAttr(root, 'aria-label', lmT('game2.sbBrowseTitle'));
        var x = root.querySelector('.lm-sbv-x');
        sbSetAttr(x, 'title', lmT('core.close'));
        sbSetAttr(x, 'aria-label', lmT('core.close'));
        var tabs: Record<string, string> = { all: lmT('game2.sbTabAll'), favs: lmT('game2.sbTabFavs'), recent: lmT('game2.sbTabRecent') };
        Array.prototype.forEach.call(root.querySelectorAll('.lm-sbv-tab'), function (b: HTMLElement) {
            var tab = b.getAttribute('data-tab') || 'all';
            sbSetText(b, tabs[tab]);
            sbSetAttr(b, 'aria-selected', tab === sbView.tab ? 'true' : 'false');
        });
        var q = root.querySelector('.lm-sbv-q');
        sbSetAttr(q, 'placeholder', lmT('game2.sbSearch'));
        sbSetAttr(q, 'aria-label', lmT('game2.sbSearch'));

        /* the filters list the regions and modes of the known arenas (and the chosen ones) */
        var regions: string[] = [], modes: string[] = [];
        all.forEach(function (v) {
            if (regions.indexOf(v.region) < 0) regions.push(v.region);
            if (modes.indexOf(v.mode) < 0) modes.push(v.mode);
        });
        if (sbView.region && regions.indexOf(sbView.region) < 0) regions.push(sbView.region);
        if (sbView.mode && modes.indexOf(sbView.mode) < 0) modes.push(sbView.mode);
        regions.sort(sbCompareText);
        modes.sort(sbCompareText);
        var optSig = JSON.stringify([regions, modes, lmT('game2.sbAllRegions'), lmT('game2.sbAllModes'), modes.map(sbModeLabel)]);
        var regionSel = root.querySelector('.lm-sbv-region') as HTMLSelectElement | null;
        var modeSel = root.querySelector('.lm-sbv-mode') as HTMLSelectElement | null;
        if (optSig !== sbView.optSig && regionSel && modeSel) {
            sbView.optSig = optSig;
            regionSel.innerHTML = '<option value="">' + sbEscHtml(lmT('game2.sbAllRegions')) + '</option>' +
                regions.map(function (r) { return '<option value="' + sbEscHtml(r) + '">' + sbEscHtml(sbRegionLabel(r)) + '</option>'; }).join('');
            modeSel.innerHTML = '<option value="">' + sbEscHtml(lmT('game2.sbAllModes')) + '</option>' +
                modes.map(function (m) { return '<option value="' + sbEscHtml(m) + '">' + sbEscHtml(sbModeLabel(m)) + '</option>'; }).join('');
        }
        if (regionSel && regionSel.value !== sbView.region) regionSel.value = sbView.region;
        if (modeSel && modeSel.value !== sbView.mode) modeSel.value = sbView.mode;
        sbSetAttr(regionSel, 'aria-label', lmT('game2.sbAllRegions'));
        sbSetAttr(modeSel, 'aria-label', lmT('game2.sbAllModes'));

        /* the finder's scan button, with its rules */
        var scanning = sbScan.running && sbScan.key === ctx.key;
        var scanBtn = root.querySelector('.lm-sbv-scan') as HTMLButtonElement | null;
        if (scanBtn) {
            var off = !ctx.scannable || !!sbJoin;
            if (scanBtn.disabled !== off) scanBtn.disabled = off;
            sbSetText(scanBtn, scanning ? lmT('game2.sbStop') : lmT('game2.sbScan'));
            sbSetAttr(scanBtn, 'title', ctx.scannable ? (scanning ? lmT('game2.sbStopTip') : lmT('game2.sbMoreTip', [sbRegionLabel(ctx.region) + ' ' + sbModeLabel(ctx.mode)])) : ctx.mode === ':party' ? lmT('game2.sbPartyNoScan') : lmT('game2.sbUnavailable'));
        }
        sbSetText(root.querySelector('.lm-sbv-upd'), sbScan.doneAt && sbScan.key === ctx.key ? lmT('game2.sbUpdated', [new Date(sbScan.doneAt).toLocaleTimeString()]) : '');

        /* one state line: offline, not an agar.io region, Party, looking, an early end, nothing found */
        var offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        var state = offline ? lmT('game2.sbOffline')
            : !ctx.visible ? lmT('game2.sbUnavailable')
                : ctx.mode === ':party' ? lmT('game2.sbPartyNoScan')
                    : scanning && !views.length ? lmT('game2.sbLooking')
                        : !scanning && sbScan.error && sbScan.key === ctx.key ? lmT('game2.sbPartial', [sbScan.error])
                            : !views.length ? (sbView.tab === 'all' && !sbView.query && !sbView.region && !sbView.mode ? lmT('game2.sbNoneYet') : lmT('game2.sbEmpty'))
                                : '';
        sbSetText(root.querySelector('.lm-sbv-state'), state);
        sbSetText(root.querySelector('.lm-sbv-foot'), lmT('game2.sbFoot'));

        var heads: Record<string, string> = { name: lmT('game2.sbColArena'), region: lmT('game2.sbColRegion'), rtt: lmT('game2.sbColRtt'), pop: lmT('game2.sbColPop'), status: lmT('game2.sbColStatus') };
        Array.prototype.forEach.call(root.querySelectorAll('th[data-sort]'), function (th: HTMLElement) {
            var key = th.getAttribute('data-sort') || '';
            sbSetAttr(th, 'aria-sort', sbView.sort === key ? (sbView.desc ? 'descending' : 'ascending') : 'none');
            sbSetText(th.querySelector('button'), heads[key] + (sbView.sort === key ? (sbView.desc ? ' ▼' : ' ▲') : ''));
        });
        sbSetText(root.querySelector('.lm-sbv-favh'), '★');
        sbSetAttr(root.querySelector('.lm-sbv-favh'), 'title', lmT('game2.sbColFav'));

        /* the rows: rebuilt only when what they show changed, never while a label is typed; the
         * focused control is found again by its row's arena key */
        sbViewRows.clear();
        var rows = views.map(function (v) {
            sbViewRows.set(v.key, v);
            var rtt = sbMetricText(v.rtt, now, SB.rttFreshMs, v.rtt ? lmT('game2.sbMs', [Math.round(v.rtt.value)]) : '');
            var pop = sbMetricText(v.population, now, SB.popFreshMs, v.population ? (v.population.kind === 'estimated' ? '≥ ' : '') + sbPopulationText(v.population.value, v.bots) : '');
            var joining = !!sbJoin && sbJoin.host === v.host;
            var status = joining ? lmT('game2.sbJoiningShort') : v.status === 'current' ? lmT('game2.sbStCurrent') : v.status === 'known' ? lmT('game2.sbStKnown') : v.status === 'unreachable' ? lmT('game2.sbStUnreachable') : lmT('game2.unknown');
            var det: string[] | null = null;
            if (sbView.details.has(v.key)) {
                var hist = sbHistory(v.key);
                det = [v.name + ' — ' + sbHostTail(v.host) + ' (agar.io)',
                    lmT('game2.sbColPop') + ': ' + sbSourceText(v.population).replace(/\n/g, ' · ')];
                if (v.population && v.population.kind === 'estimated') det.push(lmT('game2.sbPartialCount'));
                if (v.bots) det.push(lmT('game2.sbBotsTip'));
                det.push(lmT('game2.sbColRtt') + ': ' + sbSourceText(v.rtt).replace(/\n/g, ' · '));
                if (v.status === 'current' && typeof sbCurrent.jitter === 'number') det.push(lmT('game2.sbRttJitter', [Math.round(sbCurrent.jitter), sbCurrent.samples || 0]));
                if (hist.rtt) det.push(lmT('game2.sbRttMedian', [hist.rtt.value, hist.samples]));
                if (hist.visits || hist.fails) det.push(lmT('game2.sbVisits', [hist.visits, hist.fails]));
                if (v.entry && v.entry.status && v.entry.status !== 'live' && v.entry.status !== 'measured') det.push(lmT('game2.sbLastCheck', [v.entry.status === 'empty' ? lmT('game2.sbStEmpty') : v.entry.status === 'capped' ? lmT('game2.sbStCapped') : v.entry.status])); // i18n-ok: other statuses are error codes
            }
            return {
                key: v.key, cur: v.status === 'current', name: v.label ? v.label : v.name, sub: v.label ? v.name : '',
                place: sbRegionLabel(v.region) + ' · ' + sbModeLabel(v.mode),
                rtt: rtt.text, rttOld: rtt.old, rttTip: v.rtt ? sbSourceText(v.rtt) : lmT('game2.unknown'),
                pop: pop.text, popOld: pop.old, popTip: v.population ? sbSourceText(v.population) : lmT('game2.unknown'),
                status: status, fav: v.fav, favTip: v.fav ? lmT('game2.sbFavRemove') : lmT('game2.sbFavAdd'),
                join: v.joinable && !joining, joinTip: v.why || lmT('game2.sbJoin'), joinText: lmT('game2.sbJoin'),
                det: det, detTip: lmT('game2.sbDetails'), label: v.fav ? v.label : null,
                labelText: lmT('game2.sbLabel'), saveText: lmT('game2.sbSave')
            };
        });
        var tbody = root.querySelector('tbody');
        if (!tbody) return;
        var sig = JSON.stringify(rows);
        if (sig === sbView.sig) return;
        var active = document.activeElement;
        if (active && tbody.contains(active) && active.tagName === 'INPUT') return;
        var keep = active && tbody.contains(active) ? { key: sbRowKey(active), act: active.getAttribute('data-act') || '' } : null;
        sbView.sig = sig;
        tbody.innerHTML = rows.map(function (r) {
            var k = sbEscHtml(r.key);
            var html = '<tr data-key="' + k + '"' + (r.cur ? ' class="cur"' : '') + '>' +
                '<td><button type="button" class="lm-sbv-name" data-act="det" aria-expanded="' + (r.det ? 'true' : 'false') + '" title="' + sbEscHtml(r.detTip) + '">' + (r.cur ? '★ ' : '') + sbEscHtml(r.name) + '</button>' +
                (r.sub ? '<span class="lm-sbv-lbl">' + sbEscHtml(r.sub) + '</span>' : '') + '</td>' +
                '<td>' + sbEscHtml(r.place) + '</td>' +
                '<td' + (r.rttOld ? ' class="old"' : '') + ' title="' + sbEscHtml(r.rttTip) + '">' + sbEscHtml(r.rtt) + '</td>' +
                '<td' + (r.popOld ? ' class="old"' : '') + ' title="' + sbEscHtml(r.popTip) + '">' + sbEscHtml(r.pop) + '</td>' +
                '<td>' + sbEscHtml(r.status) + '</td>' +
                '<td><button type="button" class="lm-sbv-star" data-act="fav" aria-pressed="' + (r.fav ? 'true' : 'false') + '" title="' + sbEscHtml(r.favTip) + '" aria-label="' + sbEscHtml(r.favTip) + '">' + (r.fav ? '★' : '☆') + '</button></td>' +
                '<td><button type="button" data-act="join"' + (r.join ? '' : ' disabled') + ' title="' + sbEscHtml(r.joinTip) + '">' + sbEscHtml(r.joinText) + '</button></td>' +
                '</tr>';
            if (r.det) {
                html += '<tr class="lm-sbv-det" data-key="' + k + '"><td colspan="7">' + sbEscHtml(r.det.join('\n')) +
                    (r.label !== null ? '\n<input type="text" maxlength="' + SB_LIMITS.label + '" data-act="label-in" aria-label="' + sbEscHtml(r.labelText) + '" placeholder="' + sbEscHtml(r.labelText) + '" value="' + sbEscHtml(r.label) + '">' +
                        '<button type="button" data-act="label">' + sbEscHtml(r.saveText) + '</button>' : '') +
                    '</td></tr>';
            }
            return html;
        }).join('');
        if (keep) {
            var controls = tbody.querySelectorAll('[data-act]');
            for (var i = 0; i < controls.length; i++) {
                if (sbRowKey(controls[i]) === keep.key && controls[i].getAttribute('data-act') === keep.act) {
                    (controls[i] as HTMLElement).focus();
                    break;
                }
            }
        }
    }

    /* ---------- the leaderboard's server toolbar (#263) ---------- */

    /* One arena of the toolbar's lists: its name and place on the line, population, round trip and the last visit
     * in the tooltip; join only when the finder's own rules allow it (why says why not) */
    /** @param {LmSbView} v @param {number} now @param {number} seen @returns {LmSbQuickRow} */
    function sbQuickRow(v: LmSbView, now: number, seen: number): LmSbQuickRow {
        var pop = sbMetricText(v.population, now, SB.popFreshMs, v.population ? (v.population.kind === 'estimated' ? '≥ ' : '') + sbPopulationText(v.population.value, v.bots) : '');
        var rtt = sbMetricText(v.rtt, now, SB.rttFreshMs, v.rtt ? lmT('game2.sbMs', [Math.round(v.rtt.value)]) : '');
        var joining = !!sbJoin && sbJoin.host === v.host;
        var title = [lmT('game2.sbColPop') + ': ' + pop.text, lmT('game2.sbColRtt') + ': ' + rtt.text];
        if (seen > 0) title.push(lmT('game2.sbSeenAt', [new Date(seen).toLocaleString()]));
        if (v.why) title.push(v.why);
        return {
            host: v.host,
            text: (v.fav ? '★ ' : '') + (v.label || v.name) + ' · ' + sbRegionLabel(v.region) + ' · ' + sbModeLabel(v.mode),
            title: title.join('\n'),
            join: v.joinable && !joining,
            current: v.status === 'current'
        };
    }

    /* The toolbar's lists and the arena you are on, from what this page already knows: the recent and favourite
     * arenas of the saved store, the current count and round trip. Nothing is asked of a server. The round trip
     * shows its difference to the median of your past visits there (2 or more). */
    /** @returns {LmSbQuick} */
    function sbQuick(): LmSbQuick {
        var ctx = sbContext(), now = Date.now(), prefs = sbPrefsLoad();
        var byKey = new Map<string, LmSbView>();
        sbBuildViews(ctx).forEach(function (v) { byKey.set(v.key, v); });
        var recent: LmSbQuickRow[] = [], favs: LmSbQuickRow[] = [];
        prefs.recent.slice(0, 10).forEach(function (r) { var v = byKey.get(r.k); if (v) recent.push(sbQuickRow(v, now, r.t)); });
        prefs.favs.forEach(function (f) { var v = byKey.get(f.k); if (v) favs.push(sbQuickRow(v, now, 0)); });
        var info: LmSbQuickLine[] = [];
        var key = ctx.currentHost ? sbArenaKey(ctx.currentHost) : '';
        var cur = key ? byKey.get(key) : undefined;
        var canFav = !!cur && sbValidKey(key) && sbValidRegion(ctx.region) && sbValidMode(ctx.mode);
        if (ctx.currentHost && sbCurrent.host === ctx.currentHost) {
            var list = sbLists.get(ctx.key);
            var entry = list && list.servers.get(ctx.currentHost);
            var name = ctx.mode === ':party' ? lmT('game2.sbPartyServer') : cur && cur.label ? cur.label : entry ? entry.alias : lmT('game2.sbThisServer');
            info.push({ text: (cur && cur.fav ? '★ ' : '') + name, title: '' });
            info.push({ text: sbRegionLabel(ctx.region) + ' · ' + sbModeLabel(ctx.mode), title: '' });
            var count = sbCurrentCount(ctx);
            var popText = count === null ? '—' : (!sbCurrent.fromLb && count >= 20 ? '≥ ' : '') + sbPopulationText(count, sbCurrent.bots || 0);
            info.push({ text: lmT('game2.sbColPop') + ': ' + popText, title: count === null ? lmT('game2.unknown') : lmT('game2.sbSrcLive') });
            var rttText = '—', rttTip = lmT('game2.unknown');
            if (sbCurrent.rtt !== null && sbMetricValid({ value: sbCurrent.rtt, observedAt: sbCurrent.rttAt, source: 'live-protocol', kind: 'measured' }, now, SB.rttFreshMs)) {
                rttText = lmT('game2.sbMs', [Math.round(sbCurrent.rtt)]);
                rttTip = lmT('game2.sbSrcLive');
                var hist = key ? sbHistory(key) : null;
                if (hist && hist.rtt && hist.samples >= 2) {
                    var d = Math.round(sbCurrent.rtt - hist.rtt.value);
                    rttText += ' (' + (d > 0 ? '+' + d : d < 0 ? '−' + -d : '±0') + ')';
                    rttTip = lmT('game2.sbRttMedian', [hist.rtt.value, hist.samples]);
                }
            }
            info.push({ text: lmT('game2.sbColRtt') + ': ' + rttText, title: rttTip });
            /* friends the server marks on this arena's leaderboard (opcode 53 flag 16): only a count it gave */
            var lm = window.legendmod;
            var friends = lm && typeof lm.friends === 'number' && Number.isFinite(lm.friends) ? Math.max(0, Math.floor(lm.friends)) : 0;
            if (friends > 0) info.push({ text: lmT('game2.friends') + ': ' + friends, title: '' });
        } else {
            info.push({ text: lmT('game2.unknown'), title: '' });
        }
        return { recent: recent, favs: favs, info: info, canFav: canFav, fav: !!cur && cur.fav };
    }

    /* star or unstar the arena you are on (the Browse window's star and its rule); false when it cannot be kept */
    /** @returns {boolean} */
    function sbFavCurrent(): boolean {
        if (!sbQuick().canFav) return false;
        var ctx = sbContext();
        if (!sbToggleFav(ctx.currentHost, ctx.region, ctx.mode)) { sbWarn(lmT('game2.sbFavFull')); return false; }
        sbRender(ctx);
        return true;
    }

    /* ---------- loop ---------- */

    function sbTick() {
        var ctx = sbContext();
        if (ctx.key !== sbActiveKey) {
            /* Region or mode changed: each one keeps its own list */
            sbCancelScan();
            sbStopProbes();
            sbActiveKey = ctx.key;
            sbProbe.lastCycle = 0;
            sbLastSignature = '';
        }
        sbCheckJoin(ctx);
        sbTrackCurrent(ctx);
        if (ctx.alive || document.hidden || !ctx.scannable) {
            sbStopProbes();
        } else if (!sbJoin) {
            var list = sbLists.get(ctx.key);
            if (ctx.connected && (!list || !list.autoScanned) && !sbScan.running) {
                sbStartScan(false);
            } else if ((sbMenuShown || sbView.root) && (Date.now() - sbProbe.lastCycle >= SB.probeRefreshMs || Date.now() < sbProbe.lastCycle)) {
                /* #123: the counts are refreshed only while they can be seen (the menu or the Browse
                 * servers window): no spectator sockets behind a hidden menu. Showing the menu again
                 * ticks at once and refreshes counts older than probeRefreshMs. The first scan of a
                 * list on connecting is unchanged. */
                sbProbe.lastCycle = Date.now();
                sbQueueAll(true);
            }
        }
        if (sbMenuShown || sbView.root) sbRender(ctx);
    }

    function sbStart() {
        if (sbStarted) return;
        sbStarted = true;
        setInterval(sbTick, SB.tickMs);
        document.addEventListener('visibilitychange', function () {
            if (!document.hidden) sbProbe.lastCycle = 0;
            sbTick();
        });
        /* Switch lists as soon as the region or mode changes, not on the next tick */
        document.addEventListener('change', function (event) {
            /* change events come from elements */
            var id = event.target && /** @type {Element} */ ((event.target) as Element).id;
            if (id === 'gamemode' || id === 'region') setTimeout(sbTick, 0);
        });
        window.addEventListener('beforeunload', sbStopProbes);
        if (window.LMEvents && typeof window.LMEvents.on === 'function') {
            window.LMEvents.on('connectionReady', sbOnReady);
            sbReadyHooked = true;
        }
        /* Streamer Mode on or off: the row and the Browse window draw again with or without the private values */
        if (window._lmHooks) window._lmHooks.on('streamerChange', function () { sbRender(); });
        if (window._lmHooks) window._lmHooks.on('menuVisibility', function (d) {
            sbMenuShown = d.visible;
            if (d.visible) sbTick();
            /* hidden (Spectate, Esc): the refresh it started stops with it; the queued and open counts
             * kept opening spectator sockets behind the hidden menu for up to a minute */
            else if (!sbView.root) sbStopProbes();
        });
        /* another tab saved favourites or recent arenas: read them again, or this tab's next save
         * (a visit, a star) wrote its older copy over them */
        window.addEventListener('storage', function (e) {
            if (!e.key || e.key === SB_PREFS_KEY) sbPrefs = null;
        });
        sbTick();
    }

    window.LMServerBrowser = {
        settings: SB,
        lists: sbLists,
        scan: function () {
            return sbStartScan(true);
        },
        refresh: sbRefreshCounts,
        join: sbRequestJoin,
        open: sbViewOpen,
        close: sbViewClose,
        /* #263: the leaderboard's server toolbar */
        quick: sbQuick,
        favCurrent: sbFavCurrent,
        helpers: {
            normalizeMode: sbNormalizeMode,
            /* kept for callers of LMServerBrowser.helpers: the arena key of the one owner */
            hostKey: function (value: unknown): string { return _lmServerKey(value, true); },
            arenaName: sbArenaName,
            regionLabel: sbRegionLabel,
            murmur2: sbMurmur2,
            rotateKey: sbRotateKey,
            xor: sbXor,
            parseKeyPacket: sbParseKeyPacket,
            metricValid: sbMetricValid,
            arenaKey: sbArenaKey,
            cleanLabel: sbCleanLabel,
            prefsSanitize: sbPrefsSanitize,
            prefsLoad: sbPrefsLoad,
            toggleFav: sbToggleFav,
            setLabel: sbSetLabel,
            history: sbHistory,
            buildViews: sbBuildViews,
            filterViews: sbFilterViews,
            sortViews: sbSortViews,
            /* the saved favourites and recent arenas are read again (a test changed localStorage) */
            prefsReset: function () { sbPrefs = null; },
            compareMetric: sbCompareMetric,
            expand: sbExpand,
            readPopulation: sbReadPopulation,
            context: sbContext,
            tick: sbTick
        }
    };

    sbStart();
})();
window._lmCore_server_browser = true;
