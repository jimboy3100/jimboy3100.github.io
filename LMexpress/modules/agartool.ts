// @ts-check
/* AgarTool team (always on, no setting: owner 2026-12-14): on agar.io, Legend Mod also joins
 * AgarTool's team server (wss://minimap.agartool.io), so players of the AgarTool extension with the
 * same clan tag on the same agar.io server are Legend Mod teammates: in the team list, on the minimap,
 * and in the chat both ways. Without a tag it joins the server's untagged room, as AgarTool itself
 * does (owner 2026-12-14). The Legend Mod / Delta team relay is not touched.
 *
 * Protocol (AgarTool's, little-endian, strings are UTF-8 ending in a 0 byte):
 *   out 0x9b u8 version            hello            in 0x9b str id         our id
 *   out 0x9d str tag, str arena    join a room      in 0x82 u16 n, n x player   everyone in the room
 *   out 0xa3                       leave the room   in 0xc9 player         someone joined
 *   out 0xa1 u8 flags, fields      our changes      in 0xca str id         someone left
 *   out 0x42 u8 type, str nick, str text  chat      in 0xc8 u16 n, n x (str id, u8 flags, fields)
 *   out/in 0xc5                    ping / pong      in 0x42 u8 type, str nick, str text
 *   player = str id, str nick, str skin URL, str skin name, bool alive, i32 x, i32 y, u32 mass, str ogIds
 *   flags: 1 nick, 2 skin URL, 4 skin name, 8 alive, 16 x, 32 y, 64 mass, 128 (u8 sub, sub&1: str ogIds)
 * The room ("arena") of a game server is the token of live-arena-<token>.agar.io, else the whole
 * address the game connected to. Positions are centred on the map, in world units (as Legend
 * Mod's own team positions, lmTeamWorldOut), in the sender's own connection's frame: agar.io can
 * mirror a connection's map on x and/or y, so every player's frame is found from what we see
 * (modules/team-frames.js), and ours is sent in the frame of the biggest player found. ogIds =
 * JSON {relay: our relay player ID}: a player who is on both servers is shown once (from the
 * Legend Mod relay).
 *
 * No socket or timer while the game is not on agar.io; then only the page's own signals (a new
 * game connection, a spawn, a change of the clan tag box) look again.
 * Nothing of the game (input, spawn, world) waits for this module. */
(/** @param {Window} root */ function (root: Window) {
    'use strict';
    if (root.LMAgarTool) return;

    var SERVER = 'wss://minimap.agartool.io:443';
    var VERSION = 5;
    var TICK_MS = 1000;
    var READY_TIMEOUT_MS = 10000;
    var RELAY_KEY = 'wss://chat.delt.io/ws';
    var KEY = 'at:';          /* teamPlayers ids of AgarTool players: strings, never equal to a relay id */
    var AGILE_KEY = 'agile';  /* our Agile relay id in the ogIds (ownRelayIds) */
    var OVH_KEY = 'ovh:';    /* those of Agarbot.ovh players (ovh.js KEY): no row an AgarTool player is the same as */
    var MAX_MEMBERS = 250;
    var enc = new TextEncoder(), dec = new TextDecoder();
    var xy: number[] = [0, 0];

    /** @typedef {{ id: string, nick: string, skin: string, skinName: string, alive: boolean, x: number, y: number, mass: number, og: number[] | null, hasPos: boolean }} AtMember
     *  an AgarTool player in our room (og: the relay player IDs from its ogIds; vx, vy, calT: its frame's votes, team-frames.js) */
    /** @typedef {{ nick: string, skin: string, skinName: string, alive: boolean, mass: number, og: string, x?: number, y?: number }} AtOwn  our state for 0xa1 */
    /** @type {{ ws: WebSocket | null, open: boolean, ready: boolean, id: string, joined: string, tries: number, retry: number, tick: number,
     *   last: Record<string, unknown>, members: Map<string, AtMember>, lastOwn: Array<{ t: number, nick: string, text: string, drop: boolean }>, listening: boolean }}
     *  last: the AgarTool fields last sent (AtOwn keys); retry / tick: timer ids, 0 when none */
    /* #255 R04 (review 7707671366): an ogIds value by its key. d: Delta's (RELAY_KEY; an older build put the id of
     * its list's route there), a: Agile's (AGILE_KEY, 0 when absent: an older build or no Agile id), all: every value */
    type AtOg = { all: number[], d: number, a: number };
    type AtMember = { id: string, nick: string, skin: string, skinName: string, alive: boolean, x: number, y: number, mass: number, og: AtOg | null, hasPos: boolean, vx?: number, vy?: number, calT?: number };
    type AtOwn = { nick: string, skin: string, skinName: string, alive: boolean, mass: number, og: string, x?: number, y?: number };
    var S: { ws: WebSocket | null, open: boolean, ready: boolean, id: string, joined: string, tries: number, retry: number, readyTimer: number, tick: number, last: Record<string, unknown>, members: Map<string, AtMember>, lastOwn: Array<{ t: number, nick: string, text: string, drop: boolean }>, listening: boolean, self: Set<string> } = {
        ws: null, open: false, ready: false, id: '', joined: '',
        tries: 0, retry: 0, readyTimer: 0, tick: 0,
        last: {}, members: new Map(), lastOwn: [], listening: false, self: new Set()
    };
    var SELF_MAX = 16; /* ids found to be our own echo (ownEcho), this connection */
    /* #255 R04: ids found to be our echo by our nick at a place we sent only (no id proves it): left out while that
     * holds and OWN_HOLD_MS after, not for the whole connection (another player of our nick stays a player) */
    var OWN_HOLD_MS = 5000, echoAt = new Map<string, number>();

    /* ---------- packets ---------- */
    /** @param {number} op */
    interface Writer { b: number[]; u8(n: number): Writer; u32(n: number): Writer; i32(n: number): Writer; str(s: unknown): Writer; buffer(): ArrayBuffer; }
    interface Reader { v: DataView; u: Uint8Array; o: number; u8(): number; u16(): number; i32(): number; u32(): number; str(): string; }
    function Writer(this: Writer, op: number) { this.b = [op & 255]; }
    /** @param {number} n */
    (Writer.prototype as Writer).u8 = function (this: Writer, n: number) { this.b.push(n & 255); return this; };
    /** @param {number} n */
    (Writer.prototype as Writer).u32 = function (this: Writer, n: number) { n = n >>> 0; this.b.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24); return this; };
    /** @param {number} n */
    (Writer.prototype as Writer).i32 = function (this: Writer, n: number) { return this.u32(n | 0); };
    /** @param {unknown} s */
    (Writer.prototype as Writer).str = function (this: Writer, s: unknown) {
        var bytes = enc.encode(String(s == null ? '' : s).replace(/\0/g, ''));
        for (var i = 0; i < bytes.length; i++) this.b.push(bytes[i]);
        this.b.push(0);
        return this;
    };
    (Writer.prototype as Writer).buffer = function (this: Writer) { return new Uint8Array(this.b).buffer; };

    /** @param {ArrayBuffer} buf */
    function Reader(this: Reader, buf: ArrayBuffer) { this.v = new DataView(buf); this.u = new Uint8Array(buf); this.o = 1; }
    (Reader.prototype as Reader).u8 = function (this: Reader) { return this.v.getUint8(this.o++); };
    (Reader.prototype as Reader).u16 = function (this: Reader) { var n = this.v.getUint16(this.o, true); this.o += 2; return n; };
    (Reader.prototype as Reader).i32 = function (this: Reader) { var n = this.v.getInt32(this.o, true); this.o += 4; return n; };
    (Reader.prototype as Reader).u32 = function (this: Reader) { var n = this.v.getUint32(this.o, true); this.o += 4; return n; };
    (Reader.prototype as Reader).str = function (this: Reader) {
        var start = this.o, end = this.u.length;
        while (this.o < end && this.u[this.o] !== 0) this.o++;
        if (this.o >= end) throw new RangeError('string without its 0 byte');
        var s = dec.decode(this.u.subarray(start, this.o));
        this.o++;
        return s;
    };

    /* ---------- game state ---------- */
    function app() { return root.application || null; }
    function game() { return root.legendmod || null; }
    /* on (no setting): on agar.io, with or without a clan tag (owner 2026-12-14) */
    function enabled() { return !!arena(); }
    function frames() { return root.LMTeamFrames || null; }
    /* AgarTool players are on agar.io only (LM.integrity: an agar.io / Miniclip game address) */
    function arena() {
        var lm = game();
        if (!lm || !lm.integrity || !lm.ws) return '';
        var ws = String(lm.ws);
        var m = /live-arena-(.*)\.agar\.io/i.exec(ws);
        return m ? m[1] : ws;
    }
    function tag() {
        var el = root.document && /** @type {HTMLInputElement | null} */ ((root.document.getElementById('clantag')) as HTMLInputElement | null);
        return String(el && el.value || '').trim().slice(0, 30);
    }
    function nick() {
        var n: string | null | undefined = root.ogarcopythelb && root.ogarcopythelb.nick;
        if (!n) { var el = root.document && /** @type {HTMLInputElement | null} */ ((root.document.getElementById('nick')) as HTMLInputElement | null); n = el && el.value; }
        return String(n || '').slice(0, 30);
    }
    function skinUrl() {
        var el = root.document && /** @type {HTMLInputElement | null} */ ((root.document.getElementById('skin')) as HTMLInputElement | null);
        return String(el && el.value || '').slice(0, 500);
    }
    /** @param {number} axis 0: x, 1: y */
    function scale(axis: number) {
        var a = app();
        var k = a && typeof a.lmTeamScale === 'function' ? a.lmTeamScale(axis) : 1;
        return Number.isFinite(k) && k > 0 ? k : 1;
    }

    /* ---------- socket ---------- */
    /** @param {Writer} w @param {boolean} [beforeReady] */
    function send(w: Writer, beforeReady?: boolean) {
        var ws = S.ws;
        if (!ws || !S.open || ws.readyState !== 1 || (!S.ready && !beforeReady)) return false;
        try { ws.send(w.buffer()); return true; } catch (e) { return false; }
    }
    function clearReadyTimer() {
        if (S.readyTimer) {
            clearTimeout(S.readyTimer);
            S.readyTimer = 0;
        }
    }
    function armReadyTimer(ws: WebSocket) {
        clearReadyTimer();
        S.readyTimer = setTimeout(function () {
            S.readyTimer = 0;
            if (S.ws !== ws || S.ready) return;
            try { ws.close(); } catch (e) { }
            if (S.ws === ws && !S.ready) {
                S.ws = null; S.open = false; S.id = ''; S.joined = ''; S.last = {}; S.self.clear(); S.lastOwn.length = 0;
                S.members.clear();
                syncTeam();
                if (S.tick) scheduleRetry();
            }
        }, READY_TIMEOUT_MS);
    }
    function close() {
        clearTimeout(S.retry); S.retry = 0;
        clearReadyTimer();
        var ws = S.ws;
        S.ws = null; S.open = S.ready = false; S.id = ''; S.joined = ''; S.last = {}; S.self.clear(); S.lastOwn.length = 0;
        if (ws) {
            ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
            try { ws.close(); } catch (e) { }
        }
        S.members.clear();
        syncTeam();
    }
    function scheduleRetry() {
        clearTimeout(S.retry);
        var delay = Math.min(30000, 2000 * Math.pow(2, Math.min(S.tries, 4)));
        S.tries++;
        S.retry = setTimeout(function () { S.retry = 0; if (S.tick && arena()) connect(); }, delay);
    }
    function connect() {
        close();
        /** @type {WebSocket} */
        var ws: WebSocket;
        try { ws = new WebSocket(SERVER); } catch (e) { scheduleRetry(); return; }
        ws.binaryType = 'arraybuffer';
        S.ws = ws;
        armReadyTimer(ws);
        ws.onopen = function () {
            if (S.ws !== ws) return;
            S.open = true; S.tries = 0;
            armReadyTimer(ws);
            send(new (Writer as unknown as new (op: number) => Writer)(0x9b).u8(VERSION), true);
        };
        ws.onmessage = function (e) { if (S.ws === ws) onMessage(e.data); };
        ws.onclose = function () {
            if (S.ws !== ws) return;
            clearReadyTimer();
            S.ws = null; S.open = S.ready = false; S.id = ''; S.joined = ''; S.last = {}; S.self.clear(); S.lastOwn.length = 0;
            S.members.clear();
            syncTeam();
            if (S.tick) scheduleRetry();
        };
        ws.onerror = function () { };
    }

    function desiredRoom() {
        var ar = arena(), t = tag();
        return ar ? t + '\n' + ar : '';
    }
    function roomMatches() {
        var want = desiredRoom();
        return !!(enabled() && want && S.ready && S.joined === want);
    }

    /* join the room of the current server and tag; leave the old room when the server changed */
    function syncRoom() {
        if (!S.ready) return;
        var ar = arena(), t = tag();
        var want = ar ? t + '\n' + ar : '';
        if (want === S.joined) return;
        S.lastOwn.length = 0;
        /* a room counts only once its packet went out (#146 LM-MED-AT-JOIN / RA-13-01): a leave or join
         * not sent keeps S.joined as-is so the leave retries, while quarantining the obsolete roster so
         * state/chat and stale updates for the old room stop immediately */
        if (S.joined) {
            if (S.members.size) { S.members.clear(); syncTeam(); }
            if (!send(new (Writer as unknown as new (op: number) => Writer)(0xa3))) return;
            S.joined = '';
            S.last = {};
            S.members.clear();
            syncTeam();
        }
        if (ar && !send(new (Writer as unknown as new (op: number) => Writer)(0x9d).str(t).str(ar))) return;
        S.joined = want;
        S.last = {};
        var f = frames();
        if (f) f.reset('at');
    }

    /* our state (0xa1): only the fields that changed since the last one */
    /* Owner report 2026-12-14 ("Socket down, alternative socket open"; a Legend Mod teammate twice, its second row
     * without a sector): our ogIds named only application.playerID, the id of the route our team list uses. A
     * teammate whose list is keyed by the other relay (Delta's socket while ours failed over to Agile, or Agile
     * while theirs did) found no relay row with that id, so our AgarTool copy got a row of its own beside our relay
     * row. Both ids go out now (Delta's under RELAY_KEY as before, Agile's under AGILE_KEY); a receiver reads every
     * value (parseOg), older ones too. application.playerID when the relay wrapper tells neither */
    function ownRelayIds(): { delta: number, agile: number } {
        var ws = root.ogarioWS, st = ws && typeof ws.getRelayState === 'function' ? ws.getRelayState() : null;
        var d = st && st.deltaID ? st.deltaID >>> 0 : 0, g = st && st.agileID ? st.agileID >>> 0 : 0;
        if (!d && !g) { var a = app(); d = a && a.playerID ? (a.playerID >>> 0) : 0; }
        return { delta: d, agile: g };
    }
    function sendState() {
        if (!roomMatches()) return;
        var g = root.ogario, a = app();
        /* alive while the main player or the multibox unit you control plays (lmActiveUnit) */
        var au = typeof root.lmActiveUnit === 'function' ? root.lmActiveUnit(true) : null;
        /* #255 R33: the player the relay reports (application._lmTeamLivePoint: the one you control, else a living player
         * of ours), so a living P3 keeps us alive here too while P1 and the focused P2 are dead */
        var live = a && typeof a._lmTeamLivePoint === 'function' ? a._lmTeamLivePoint() : null;
        var alive = !!(g && (g.play || (au && au.transport === 'spect' && au.alive))) || !!(live && live.mass > 0 && (live.slot || 0) > 0);
        /** @type {AtOwn} */
        var next: AtOwn = { nick: nick(), skin: skinUrl(), skinName: '', alive: alive, mass: 0, og: '{}' };
        if (alive && a && typeof a.getPlayerX === 'function') {
            /* where you are, as the Legend Mod team position (lmMyPosition: the player you
             * control, not the camera), and that player's mass; getPlayerX/Y and the main
             * player's mass with an older core */
            var me = live || (typeof root.lmMyPosition === 'function' ? root.lmMyPosition() : null);
            var lx = me ? me.x + (+g.mapOffsetX || 0) : a.getPlayerX(), ly = me ? me.y + (+g.mapOffsetY || 0) : a.getPlayerY();
            /* in the frame of the room's biggest lined-up player (team-frames.js), else ours */
            var tf = frames();
            if (tf) tf.fromLocal('at', lx, ly, xy); else { xy[0] = lx * scale(0); xy[1] = ly * scale(1); }
            next.x = Math.round(xy[0]!);
            next.y = Math.round(xy[1]!);
            next.mass = Math.max(0, Math.round(Number(me && typeof me.mass === 'number' ? me.mass : g.playerMass) || 0));
        }
        var ids = ownRelayIds();
        if (ids.delta || ids.agile) {
            var o = /** @type {Record<string, number>} */ (({}) as Record<string, number>);
            if (ids.delta) o[RELAY_KEY] = ids.delta;
            if (ids.agile) o[AGILE_KEY] = ids.agile;
            next.og = JSON.stringify(o);
        }
        var L = S.last, f = 0;
        if (next.nick !== L['nick']) f |= 1;
        if (next.skin !== L['skin']) f |= 2;
        if (next.skinName !== L['skinName']) f |= 4;
        if (next.alive !== L['alive']) f |= 8;
        if (next.x !== undefined && next.x !== L['x']) f |= 16;
        if (next.y !== undefined && next.y !== L['y']) f |= 32;
        if (next.mass !== L['mass']) f |= 64;
        if (next.og !== L['og']) f |= 128;
        /* a new life sends its whole position, also where it equals the last one: the receiver drops the
         * position at a death and shows the player again only with one (#146 LM-MED-AT-RESPAWN) */
        if ((f & 8) && next.alive) { if (next.x !== undefined) f |= 16; if (next.y !== undefined) f |= 32; }
        /* the place AgarTool may give back as another player (dropOwnEcho): a place it has, so one sent (#255 R32: not one
         * whose send failed), also unchanged (nothing to send: the last one sent is this place), so a standing player stays known */
        var noteSent = function () {
            if (next.x === undefined || next.y === undefined) return;
            var tfo = frames();
            if (tfo) tfo.noteOwn('at', next.nick, next.x, next.y, Date.now());
        };
        if (!f) { noteSent(); return; }
        var w = new (Writer as unknown as new (op: number) => Writer)(0xa1).u8(f);
        if (f & 1) w.str(next.nick);
        if (f & 2) w.str(next.skin);
        if (f & 4) w.str(next.skinName);
        if (f & 8) w.u8(next.alive ? 1 : 0);
        /* x, y: set when the flag is (checked above) */
        if (f & 16) w.i32(/** @type {number} */ ((next.x) as number));
        if (f & 32) w.i32(/** @type {number} */ ((next.y) as number));
        if (f & 64) w.u32(next.mass);
        if (f & 128) w.u8(1).str(next.og);
        if (send(w)) {
            /** @type {Array<[number, keyof AtOwn]>} */
            var keys: Array<[number, keyof AtOwn]> = [[1, 'nick'], [2, 'skin'], [4, 'skinName'], [8, 'alive'], [16, 'x'], [32, 'y'], [64, 'mass'], [128, 'og']];
            for (var i = 0; i < keys.length; i++) if (f & keys[i][0]) L[keys[i][1]] = next[keys[i][1]];
            noteSent();
        }
    }

    /** @param {string} text @returns {AtOg | null} */
    function parseOg(text: string): AtOg | null {
        try {
            /* a parsed JSON value: read only after the object check */
            var o: Record<string, unknown> | null = JSON.parse(text);
            if (!o || typeof o !== 'object') return null;
            var ids = [], d = 0, a = 0;
            for (var k in o) {
                var n = Number(o[k]);
                if (!(Number.isFinite(n) && n > 0)) continue;
                ids.push(n >>> 0);
                if (k === RELAY_KEY) d = n >>> 0; else if (k === AGILE_KEY) a = n >>> 0;
            }
            return ids.length ? { all: ids.slice(0, 8), d: d, a: a } : null;
        } catch (e) { return null; }
    }
    /* #255 R04: which relay's ids our team list has ('d' Delta's, 'a' Agile's, '' not known): application.playerID
     * is the id of the route the list uses */
    function listRoute(): string {
        /* #255 R30: the relay wrapper says which socket feeds the list (mode 'alt': Agile, 'primary': Delta); our two ids
         * are compared only without it, and two equal ids tell nothing */
        var ws = root.ogarioWS, st = ws && typeof ws.getRelayState === 'function' ? ws.getRelayState() : null;
        if (st && st.mode === 'alt') return 'a';
        if (st && st.mode === 'primary') return 'd';
        var a = app(), own = a && a.playerID ? (a.playerID >>> 0) : 0, ids = ownRelayIds();
        if (!own || ids.delta === ids.agile) return '';
        return own === ids.agile ? 'a' : own === ids.delta ? 'd' : '';
    }
    /* the ids of an ogIds that can name a row of our list: with both keys (this build) only the one of our list's
     * route (a Delta id equal to another player's Agile id names nobody); an older build's every value */
    /* the relay id of the list row it names, 0 for none (#255 R35: the selection follows a player to that row) */
    function ogRelayId(og: AtOg | null, relay: Record<number, boolean>, route: string): number {
        if (!og) return 0;
        if (og.a && route === 'a') return relay[og.a] ? og.a : 0;
        if (og.a && route === 'd') {
            if (og.d && relay[og.d]) return og.d;
            /* #255 R30 (mixed roster): a Delta-carried list also shows Agile-only teammates by their Agile id; the relay
             * wrapper says which row his Agile id names (verified: his Delta alias or his Agile-only row), never a bare
             * equal number */
            var ws = root.ogarioWS, t = ws && typeof ws.agileTeamPid === 'function' ? ws.agileTeamPid(og.a) >>> 0 : 0;
            return t && relay[t] ? t : 0;
        }
        for (var i = 0; i < og.all.length; i++) if (relay[og.all[i]!]) return og.all[i]!;
        return 0;
    }
    /** @param {string} id @returns {AtMember | null} */
    function member(id: string): AtMember | null {
        if (!id || id === S.id || S.self.has(id)) return null;
        var m = S.members.get(id);
        if (!m && S.members.size < MAX_MEMBERS) {
            m = { id: id, nick: '', skin: '', skinName: '', alive: false, x: 0, y: 0, mass: 0, og: null, hasPos: false };
            S.members.set(id, m);
        }
        return m || null;
    }
    /* A message is read whole before it changes anything (#146 LM-MED-AT-ATOMIC): a cut roster (0x82) kept
     * no member and a cut update (0xc8) left some of its fields written; now a message that does not read
     * to its end (RangeError) changes nothing. */
    /** @param {Reader} r @returns {AtMember} a player as read (not yet in S.members) */
    function readPlayer(r: Reader): AtMember {
        var id = r.str(), name = r.str(), skin = r.str(), skinName = r.str(); /* skinName: its agar.io skin */
        var alive = r.u8() !== 0, x = r.i32(), y = r.i32(), mass = r.u32(), og = parseOg(r.str());
        return { id: id, nick: name, skin: skin, skinName: skinName, alive: alive, x: x, y: y, mass: mass, og: og, hasPos: alive };
    }
    /** @param {AtMember} p */
    function applyPlayer(p: AtMember) {
        var m = member(p.id);
        if (!m) return;
        m.nick = p.nick; m.skin = p.skin; m.skinName = p.skinName; m.alive = p.alive; m.x = p.x; m.y = p.y; m.mass = p.mass; m.og = p.og;
        m.hasPos = p.hasPos;
        /* PR #247 review 7696502941 R247-03: a player that joins the room (again) may come from a new game
         * connection, mirrored otherwise: its frame's votes start again (an update, 0xc8, keeps them) */
        var tf = frames();
        if (tf && typeof tf.forget === 'function') tf.forget(m);
    }
    /** @param {Reader} r @returns {{ id: string, t: Partial<AtMember> }} the changed fields as read */
    function readUpdate(r: Reader): { id: string, t: Partial<AtMember> } {
        var id = r.str(), f = r.u8();
        var t: Partial<AtMember> = {}; /* every field is read, also our own, so the offset stays right */
        if (f & 1) t.nick = r.str();
        if (f & 2) t.skin = r.str();
        if (f & 4) t.skinName = r.str();
        if (f & 8) { t.alive = r.u8() !== 0; if (!t.alive) t.hasPos = false; }
        if (f & 16) { t.x = r.i32(); t.hasPos = true; }
        if (f & 32) { t.y = r.i32(); t.hasPos = true; }
        if (f & 64) t.mass = r.u32();
        if (f & 128) { if (r.u8() & 1) t.og = parseOg(r.str()); }
        return { id: id, t: t };
    }
    /** @param {{ id: string, t: Partial<AtMember> }} u */
    function applyUpdate(u: { id: string, t: Partial<AtMember> }) {
        var m = member(u.id), t = u.t;
        if (!m) return;
        if (t.nick !== undefined) m.nick = t.nick;
        if (t.skin !== undefined) m.skin = t.skin;
        if (t.skinName !== undefined) m.skinName = t.skinName;
        if (t.alive !== undefined) m.alive = t.alive;
        if (t.x !== undefined) m.x = t.x;
        if (t.y !== undefined) m.y = t.y;
        if (t.hasPos !== undefined) m.hasPos = t.hasPos;
        if (t.mass !== undefined) m.mass = t.mass;
        if (t.og !== undefined) m.og = t.og;
    }
    /* Chat is allowed before a live roster row appears (dead/spectating
     * peers too). Use explicit namespace evidence, never og.all's legacy
     * numeric fallback. A legacy Delta-only key needs a matching row. */
    function chatPeer(id: string, name: string): number {
        if (!roomMatches() || !id.startsWith(KEY)) return 0;
        var a = app(), m = S.members.get(id.slice(KEY.length)), route = listRoute();
        if (!a || !m || m.nick !== name || !m.og || !route) return 0;
        if (Array.from(S.members.values()).filter(v => v.nick === name).length !== 1) return 0;
        var og = m.og, ws = root.ogarioWS;
        // A live wrapper mapping supersedes a cached Delta id after failover.
        // Never interpret the bare Agile number in the Delta namespace.
        var mapped = route === 'd' && og.a && ws && typeof ws.agileTeamPid === 'function' ? ws.agileTeamPid(og.a) : 0;
        var pid = route === 'a' ? og.a : mapped || og.d;
        if (!Number.isInteger(pid) || pid <= 0 || pid >= 0x40000000 || pid === a.playerID) return 0;
        var rows = (a.teamPlayers || []).filter(r => typeof r.id === 'number' && (r.nick === name || r.id === pid));
        if (rows.some(r => r.id !== pid || r.nick !== name) || rows.length > 1) return 0;
        if (route === 'd' && !og.a && !rows.length) return 0;
        // A contradictory claim from another member makes the id ambiguous.
        if (Array.from(S.members.values()).some(v => v !== m && v.og &&
            (route === 'a' ? v.og.a === pid : v.og.d === pid ||
                (!!v.og.a && !!ws && typeof ws.agileTeamPid === 'function' && ws.agileTeamPid(v.og.a) === pid)))) return 0;
        return pid;
    }
    /** @param {Reader} r */
    function readChat(r: Reader) {
        var type = r.u8(), name = r.str(), text = r.str();
        if (!text || type !== 0) return;
        if (root.defaultmapsettings?.disableChat) { S.lastOwn.length = 0; return; }
        var now = Date.now(), isOwn = false;
        while (S.lastOwn.length && (now < S.lastOwn[0]!.t || now - S.lastOwn[0]!.t >= 4000)) S.lastOwn.shift();
        for (var oi = 0; oi < S.lastOwn.length; oi++) {
            var own = S.lastOwn[oi]!;
            if (own.text === text && own.nick === name && !Array.from(S.members.values()).some(m => m.nick === name)) {
                S.lastOwn.splice(oi, 1);
                if (own.drop) return; /* our own, already echoed by relay or opcode 99 */
                isOwn = true;
                break;
            }
        }
        var a = app();
        if (!a || typeof a.displayChatMessage !== 'function') return;
        var plId: LmChatUserId | null, peer = 0, route = 0;
        if (isOwn) {
            plId = a.playerID;
        } else {
            plId = KEY + name;
            var matches = Array.from(S.members.values()).filter(m => m.nick === name);
            if (matches.length === 1) {
                var m = matches[0]!;
                plId = KEY + m.id;
                route = 2; // real member id, not a nick-derived fallback
                peer = chatPeer(plId, name);
            }
            if (typeof a.isChatUserMuted === 'function' && (a.isChatUserMuted(plId) || (peer > 0 && a.isChatUserMuted(peer)))) return;
            /* muted by nick too, as the relay chat: an AgarTool player who reconnects gets a new id */
            if (typeof a.isChatNickMuted === 'function' && a.isChatNickMuted(plId, name)) return;
        }
        var time = new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1');
        try { a.displayChatMessage(time, 101, plId, (name || 'Unnamed') + ': ' + text, null, null, false, isOwn, route, peer); } catch (e) { }
    }
    /** @param {ArrayBuffer} data a binary socket message (server data) */
    function onMessage(data: ArrayBuffer) {
        if (Object.prototype.toString.call(data) !== '[object ArrayBuffer]' || !data.byteLength) return;
        var r = new (Reader as unknown as new (buf: ArrayBuffer) => Reader)(data);
        try {
            switch (r.v.getUint8(0)) {
                case 0x9b: clearReadyTimer(); S.id = r.str(); S.ready = true; S.joined = ''; syncRoom(); sendState(); break;
                case 0xc5: send(new (Writer as unknown as new (op: number) => Writer)(0xc5)); break;
                case 0x82: {
                    var ps: AtMember[] = [];
                    for (var n = r.u16(); n > 0; n--) ps.push(readPlayer(r));
                    if (!roomMatches()) break;
                    S.members.clear(); ps.forEach(applyPlayer); syncTeam(); break;
                }
                case 0xc9: {
                    var jp = readPlayer(r);
                    if (!roomMatches()) break;
                    applyPlayer(jp); syncTeam(); break;
                }
                case 0xca: {
                    var lid = r.str();
                    if (!roomMatches()) break;
                    S.members.delete(lid); syncTeam(); break;
                }
                case 0xc8: {
                    var us: Array<{ id: string, t: Partial<AtMember> }> = [];
                    for (var k = r.u16(); k > 0; k--) us.push(readUpdate(r));
                    if (!roomMatches()) break;
                    us.forEach(applyUpdate); break;
                }
                case 0x42: if (roomMatches()) readChat(r); break;
            }
        } catch (e) {
            if (!(e instanceof RangeError) && root.console) console.warn('[LM AgarTool] message failed', e);
        }
    }

    /* ---------- AgarTool players as Legend Mod teammates ---------- */
    /* Owner report 2026-12-14 (Rotate Map on): our own player was on the team list three times, its copies at
     * the mirrored place. A player AgarTool gives back that carries our relay id in its ogIds is our own echo
     * under an id that is not S.id: left out, and its id for the rest of this connection (it may stand still or
     * die later), also from the frames' votes. #255 R04 (review 7707671366): by the id of the same relay (its
     * Delta id against ours, its Agile id against ours; an older build's value against application.playerID as
     * before), never a Delta id against an Agile one. Our nick at a place we sent (team-frames.js isOwn) proves
     * no identity: such a player is left out while that holds and OWN_HOLD_MS after (echoAt), not for good */
    function dropOwnEcho() {
        var a = app(), own = a && a.playerID ? (a.playerID >>> 0) : 0, f = frames(), now = Date.now(), ids = ownRelayIds();
        echoAt.forEach(function (t, id) { if (now - t >= OWN_HOLD_MS || now < t || !S.members.has(id)) echoAt.delete(id); });
        S.members.forEach(function (m, id) {
            var og = m.og;
            var mine = !!og && (og.a ? !!((ids.agile && og.a === ids.agile) || (ids.delta && og.d === ids.delta)) : !!(own && og.all.indexOf(own) >= 0));
            if (mine) {
                S.members.delete(id);
                echoAt.delete(id);
                if (S.self.size >= SELF_MAX) S.self.clear();
                S.self.add(id);
                return;
            }
            if (f && m.alive && m.hasPos && f.isOwn('at', m.nick, m.x, m.y, now)) {
                if (!echoAt.has(id) && echoAt.size >= SELF_MAX) echoAt.clear();
                echoAt.set(id, now);
            }
        });
    }
    /* the players that are no echo of ours (dropOwnEcho): the frames' votes and the team list */
    function voters(): AtMember[] {
        var out: AtMember[] = [];
        S.members.forEach(function (m, id) { if (!echoAt.has(id)) out.push(m); });
        return out;
    }
    /* the agar.io skin name AgarTool sent ("%doge", "skin_custom_x"), '' for a value that is no skin identifier in
     * the skin resolver's own syntax (LMSkinResolver.classify: a URL, data:, a path, spaces, too long) */
    function skinNameOf(v: string): string {
        return v && v.length <= 255 && !/^(https?:)?\/\//i.test(v) && !/^(data|blob):/i.test(v) && !/[\/\\?#\s\u0000-\u001f]|\.\./.test(v) ? v : '';
    }
    /* the nick entries cacheCustomSkin wrote for url (nick, clean nick, their "#000000" and colour forms) go while
     * they still hold that url; an agar.io skin a configuration mapped there (vanillaSkinKeys) stays */
    function dropNickSkin(a: LmApplication, nick: string, color: string, url: string) {
        var map = a.customSkinsMap, vk = a.vanillaSkinKeys;
        if (!nick || !url || !map || typeof a._lmSkinKeys !== 'function') return;
        var k = a._lmSkinKeys(nick, color, color.toLowerCase());
        var keys = [nick, k.n0, nick + color, k.cn, k.c0];
        for (var i = 0; i < keys.length; i++) {
            var key = keys[i]!;
            if (key && map[key] === url && !(vk && vk[key] === url)) delete map[key];
        }
    }
    /*
     * AgarTool's skin on team list row p: its own row (fill false), or the relay row of a player on both (fill true),
     * where the relay's own skin wins and AgarTool's is given only while the row has none (or still the one given here:
     * _lmAtSkin / _lmAtGame). The skin URL passes the team relay's one test (_lmTeamSkinUrl: http(s) with a host that
     * has a dot, not cut, not found blank); a value that is no loadable URL ("doge", data:) keeps the last good one, an
     * empty one clears it and the nick entries given for it. The skin name is the row's game skin (_lmGameSkin, as the
     * relay's flag 16), which the teamboard and the target panel give to the cells' own resolver (customSkinKey)
     */
    function giveSkin(a: LmApplication, p: LmTeamMate, m: AtMember, fill: boolean) {
        var given = p._lmAtSkin || '', color = p.color || '#000000';
        if (!fill || !p.skinURL || p.skinURL === given) {
            if (!m.skin) {
                if (given) dropNickSkin(a, p.nick, color, given);
                p.skinURL = '';
                p._lmAtSkin = '';
            } else {
                var url = typeof a._lmTeamSkinUrl === 'function' ? a._lmTeamSkinUrl(m.skin) : '';
                if (url && (url !== p.skinURL || url !== given)) {
                    p.skinURL = url;
                    p._lmAtSkin = url;
                    if (p.nick && typeof a.cacheCustomSkin === 'function') { try { a.cacheCustomSkin(p.nick, color, url); } catch (e) { } }
                }
            }
        }
        var givenName = p._lmAtGame || '';
        if (!fill || !p._lmGameSkin || p._lmGameSkin === givenName) {
            var name = skinNameOf(m.skinName);
            if (!m.skinName) { p._lmGameSkin = ''; p._lmAtGame = ''; }
            else if (name) { p._lmGameSkin = name; p._lmAtGame = name; }
        }
    }
    function syncTeam() {
        var a = app();
        if (!a || !Array.isArray(a.teamPlayers)) return;
        dropOwnEcho();
        var list = a.teamPlayers, relay = /** @type {Record<number, boolean>} */ (({}) as Record<number, boolean>), i;
        for (i = 0; i < list.length; i++) if (typeof list[i].id === 'number') relay[/** @type {number} */ ((list[i].id) as number) >>> 0] = true; /* a number: checked before */
        var want = /** @type {Record<string, boolean>} */ (({}) as Record<string, boolean>), now = Date.now(), kx = scale(0), ky = scale(1), f = frames();
        var route = listRoute();
        /* #255 R35: the selected player whose ids now name a relay row (a verified id, never a name or a place): the
         * selection moves to that row instead of ending as "left" */
        var moveTo = 0;
        S.members.forEach(function (m, id) {
            if (echoAt.has(id)) return; /* our own echo (dropOwnEcho) */
            var onRelay = ogRelayId(m.og, relay, route);
            if (onRelay) {
                /* on the relay too: shown from there, with AgarTool's skin while the relay row has none of its own */
                var ri = typeof a.checkPlayerID === 'function' ? a.checkPlayerID(onRelay) : null;
                if (ri !== null && list[ri]) giveSkin(a, list[ri]!, m, true);
                if (a.targetID && String(a.targetID) === KEY + m.id) moveTo = onRelay;
                return;
            }
            /* the same player as a row of another network by its name and place in either frame (team-frames.js
             * twinOf; owner report 2026-12-14, and again in #255: "why are you showing it twice for each?"): shown from
             * there, once, no row and no dot here. Not an identity (the ids above are): looked at again on every sync,
             * so the player gets his own row as soon as the match ends; a player whose ids name another relay row
             * never reaches this */
            if (f && f.twinOf(m, list, [KEY, OVH_KEY], now)) return;
            var key = KEY + m.id;
            want[key] = true;
            var idx = typeof a.checkPlayerID === 'function' ? a.checkPlayerID(key) : null;
            var p = idx !== null ? list[idx] : null;
            if (!p) {
                if (list.length >= 250 || typeof root.minimapCell !== 'function') return;
                p = /** @type {LmTeamMate} */ ((new root.minimapCell(key, m.nick, m.nick, '')) as LmTeamMate); /* the constructor: checked above */
                p._lmAgarTool = true;
                p.setColor('', '');
                list.push(p);
            }
            if (p.nick !== m.nick) {
                /* #276 SKIN-R02: the old name's entries of the skin given here go; giveSkin gives it to the new name */
                if (p._lmAtSkin) { dropNickSkin(a, p.nick, p.color || '#000000', p._lmAtSkin); p._lmAtSkin = ''; }
                p.nick = m.nick; p.skinID = m.nick;
            }
            giveSkin(a, p, m, false);
            if (m.alive && m.hasPos) {
                /* the player's frame turned into ours (team-frames.js); as sent while not found */
                if (f) f.toLocal(m, m.x, m.y, xy); else { xy[0] = m.x / kx; xy[1] = m.y / ky; }
                /* owner report 2026-12-14: while its frame is not known the place may be mirrored, so the minimap
                 * draws no dot there; the team list row stays */
                p._lmNoDot = !(f && f.verified(m));
                p.setPosition(xy[0]!, xy[1]!);
                p.mass = m.mass > 0 ? m.mass : 1; /* the team list drops mass 0 */
                p.alive = true;
                p.updateTime = now; /* AgarTool sends changes only: a player standing still stays shown */
            } else {
                p.alive = false;
            }
            /* #228: the selected teammate's state follows its updates here too (the relays' owner, app-targeting.js),
             * with targeting on or off (TT-R06). Its entries are real minimapCells, alive only together with a
             * position (setPosition: positionInitialized and _lmPosAt), so the observed-position rule holds here */
            if (a.targetID && String(a.targetID) === key && typeof a._lmTargetFeed === 'function') a._lmTargetFeed(p);
        });
        for (i = list.length - 1; i >= 0; i--) {
            var id = list[i].id;
            if (typeof id === 'string' && id.indexOf(KEY) === 0 && !want[id]) {
                /* #276 SKIN-R02: a player who left (or the bridge closed) keeps no skin given here under his name */
                var gone = list[i]!;
                if (gone._lmAtSkin) dropNickSkin(a, gone.nick, gone.color || '#000000', gone._lmAtSkin);
                list.splice(i, 1);
                /* the selected player left the team list: the target clears at once, as readPlayerRemove does
                 * (owner 2026-12-14: no skin of a player who is not on the list) */
                if (a.targetID && String(a.targetID) === id && moveTo && typeof a.setTarget === 'function') a.setTarget(moveTo);
                else if (typeof a._lmTargetLeft === 'function') a._lmTargetLeft(id);
                else if (a.targetID && String(a.targetID) === id && typeof a.setTargetStatus === 'function') a.setTargetStatus(0);
            }
        }
    }

    /* ---------- lifecycle ---------- */
    /* off agar.io: no socket and no timer (sync starts it again) */
    function tick() {
        if (!enabled()) { stop(); return; }
        if (!S.ws && !S.retry) { connect(); return; }
        syncRoom();
        /* the players' frames (team-frames.js), then ours from them */
        var f = frames();
        if (f && roomMatches()) {
            dropOwnEcho();
            var now = Date.now();
            f.calibrate(voters(), now);
            f.updateFrame('at', voters(), now);
        }
        sendState();
        syncTeam();
    }
    function start() {
        if (S.tick) return;
        S.tick = setInterval(tick, TICK_MS);
        tick();
    }
    function stop() {
        if (S.tick) { clearInterval(S.tick); S.tick = 0; }
        S.tries = 0;
        close();
    }
    function sync() { if (enabled()) start(); else stop(); }

    /* Typed team chat goes to AgarTool too (called by enterChatMessage). echoed: the relay also
     * shows our line, so AgarTool's copy of it is dropped. Lines with Legend Mod's own codes are
     * not sent: AgarTool players would see the raw codes. */
    /** @param {string | null | undefined} text @param {boolean} [echoed] */
    function sendChat(text: string | null | undefined, echoed?: boolean) {
        text = String(text || '').trim();
        if (!text || !roomMatches()) return false;
        if (/\[(url|yt|yut|img|skype|discord|srv|tag|Dos\w*)\]/i.test(text)) return false;
        // Publish changed nickname/relay identity on this same ordered socket
        // before chat rather than waiting for the next one-second team tick.
        // A failed state send must not prevent ordinary chat delivery.
        try { sendState(); } catch (e) { }
        var n = nick(), line = text.slice(0, 200);
        if (!send(new (Writer as unknown as new (op: number) => Writer)(0x42).u8(0).str(n).str(line))) return false;
        S.lastOwn.push({ t: Date.now(), nick: n, text: line, drop: !!echoed });
        if (S.lastOwn.length > 16) S.lastOwn.shift();
        return true;
    }

    root.LMAgarTool = {
        sync: sync,
        sendChat: sendChat,
        chatPeer: chatPeer,
        status: function () {
            return { on: !!S.tick, open: S.open, ready: S.ready, id: S.id, room: S.joined.replace('\n', ' @ '), members: S.members.size };
        },
        _test: { Writer: Writer, Reader: Reader, arena: arena, state: S, onMessage: onMessage, syncTeam: syncTeam, readChat: readChat }
    };

    /* Looks again when the server or the tag may have changed: a new game connection (connectionReady: also a
     * reconnect to the same server), a spawn (a profile switch writes the tag box without an event) and a change
     * of the tag box. Deferred: the game's own work never waits for this; while on, the tick follows them anyway. */
    var later = function () { setTimeout(sync, 0); };
    if (root.LMEvents && typeof root.LMEvents.on === 'function') {
        root.LMEvents.on('connectionReady', later);
        root.LMEvents.on('spawn', later);
    }
    if (root.document && typeof root.document.addEventListener === 'function') {
        root.document.addEventListener('change', function (e) {
            var t = e.target as { id?: unknown } | null; /* any event target: only its id is read */
            if (t && t.id === 'clantag') later();
        });
    }
    sync();
})(typeof window !== 'undefined' ? window : /** @type {Window} */ ((/** @type {unknown} */ (((this)) as unknown)) as Window)); /* this: the global object outside a page (tests), standing in for window */
