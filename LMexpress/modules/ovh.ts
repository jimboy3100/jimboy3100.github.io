// @ts-check
/* Agarbot.ovh team (always on, no setting: owner 2026-12-14): on agar.io, Legend Mod also joins
 * Agarbot.ovh's minimap server (wss://minimap.agarbot.ovh:2096), so players of the Agarbot.ovh
 * extension (and other mods on it) on the same agar.io server are Legend Mod teammates: in the team
 * list, on the minimap, and in the chat both ways. The Legend Mod / Delta relay and AgarTool
 * (modules/agartool.js) are not touched.
 *
 * Protocol (socket.io 2 over Engine.IO 3: text frames on a plain WebSocket):
 *   in  0{"sid":..}  open           out 2 / in 3   ping / pong (an in 2 is answered 3)
 *   in  40           connected      in 41          the server ended the session    out 41  leave
 *   out 42["room",{"room":<game address>,"minimapVisible":true}]   the room of the game server
 *   out 42["minimapVisibility",true]
 *   out 42["Pos",{"isalive","x","y","size","name","lasttime","ffa":{"x","y","stamp","reference","referenceAge"}}]
 *        x, y: centred world units of our raw frame; size: the radius (mass = size * size / 100);
 *        ffa: our place and (when new) our leaderboard ghosts over the border's size, so a player
 *        can line us up (team-frames.js reference)
 *   in  42["updatePos",{<sid>:{"name","isalive","x","y","size","lasttime","room","ffa"}}]
 *   out/in 42["chatmsg",{"name","color","text","srv"}]
 * The room is the game server's address: Agarbot.ovh has no clan tags, so everyone on it on that
 * server is shown (in the team list, on the minimap and in the chat). A player whose
 * nick is also a relay or AgarTool teammate's is shown once, from there.
 * While the Agarbot.ovh extension is installed in this browser (html[data-agarbot-extension-version])
 * it sends our place itself: we only listen then.
 *
 * No socket or timer while the game is not on agar.io; then only the page's own signals (a new
 * game connection, a spawn) look again. Nothing of the game (input, spawn, world) waits for this module. */
(/** @param {Window} root */ function (root: Window) {
    'use strict';
    if (root.LMOvh) return;

    var SERVER = 'wss://minimap.agarbot.ovh:2096/socket.io/?EIO=3&transport=websocket';
    var TICK_MS = 250;           /* positions out (Pos) and in (team list, minimap) */
    var DEAD_RESEND_MS = 10000;  /* "not alive" again while dead */
    var PING_MS = 25000;
    var READY_TIMEOUT_MS = 10000;
    var STALE_MS = 3000;         /* no new position this long: not alive */
    var FORGET_MS = 2 * 60 * 1000;
    var MAX_MEMBERS = 250;
    var NICK_MAX = 15, CHAT_MAX = 200;
    var KEY = 'ovh:';            /* teamPlayers ids of Agarbot.ovh players: strings, never equal to a relay id */
    var HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

    type OvhMember = LmOvhMember;
    var S: {
        ws: WebSocket | null, open: boolean, ready: boolean, sid: string, joined: string, tries: number,
        retry: number, readyTimer: number, keep: number, tick: number, n: number, lastPos: number, sentDead: boolean, refStamp: number,
        members: Map<string, OvhMember>, colors: Map<string, string>, lastOwn: Array<{ t: number, nick: string, text: string, drop: boolean }>,
        echo: Map<string, number>
    } = {
        ws: null, open: false, ready: false, sid: '', joined: '', tries: 0,
        retry: 0, readyTimer: 0, keep: 0, tick: 0, n: 0, lastPos: 0, sentDead: false, refStamp: -1,
        members: new Map(), colors: new Map(), lastOwn: [], echo: new Map()
    };
    /* #255 R09 (reviews 7711121540, 7715915028): S.echo, ids whose place was ours (our nick at a place we sent,
     * team-frames.js isOwn) and when (Date.now()). No identity: such a player is held out of the list and the votes
     * while that holds and OWN_HOLD_MS after, then he is a player again (another player of our nick). Only our sid is
     * ours for good. At most SELF_MAX ids */
    var SELF_MAX = 16, OWN_HOLD_MS = 5000;
    var xy: number[] = [0, 0];

    /* ---------- game state ---------- */
    function app() { return root.application || null; }
    function game() { return root.legendmod || null; }
    function frames() { return root.LMTeamFrames || null; }
    /* on (no setting): on agar.io, where room() is the game server's address (the AgarTool rule) */
    function enabled() { return !!room(); }
    /* the room: the game server's address (agar.io only: LM.integrity), its :443 / :80 left out as the
     * extension writes it */
    function room(): string {
        var lm = game();
        if (!lm || !lm.integrity || !lm.ws) return '';
        return canonicalRoom(String(lm.ws));
    }
    function canonicalRoom(address: string): string {
        return address.replace(/^(wss:\/\/[^/?#]+?):443(?=[/?#]|$)/i, '$1').replace(/^(ws:\/\/[^/?#]+?):80(?=[/?#]|$)/i, '$1');
    }
    function nick() {
        var n: string | null | undefined = root.ogarcopythelb && root.ogarcopythelb.nick;
        if (!n) { var el = root.document && /** @type {HTMLInputElement | null} */ ((root.document.getElementById('nick')) as HTMLInputElement | null); n = el && el.value; }
        return String(n || '').slice(0, 30);
    }
    function color(): string {
        var g = root.ogario;
        var c = g && typeof g.playerColor === 'string' ? g.playerColor : '';
        return HEX.test(c) ? c : '#ffffff';
    }
    /* the Agarbot.ovh extension in this browser sends our position itself */
    function listenOnly(): boolean {
        var d = root.document && root.document.documentElement;
        return !!(d && d.dataset && d.dataset['agarbotExtensionVersion']);
    }
    /** @param {unknown} s @param {number} n */
    function text(s: unknown, n: number): string {
        return Array.from(String(s == null ? '' : s).replace(/[\u0000-\u001F\u007F\u200b-\u200f\u2060-\u206f\ufeff]/g, '').trim()).slice(0, n).join('');
    }

    /* ---------- socket ---------- */
    /** @param {string} event @param {unknown} [data] */
    function emit(event: string, data?: unknown): boolean {
        var ws = S.ws;
        if (!ws || !S.open || ws.readyState !== 1) return false;
        try { ws.send('42' + JSON.stringify(data === undefined ? [event] : [event, data])); return true; } catch (e) { return false; }
    }
    function clearTimers() {
        if (S.readyTimer) { clearTimeout(S.readyTimer); S.readyTimer = 0; }
        if (S.keep) { clearInterval(S.keep); S.keep = 0; }
    }
    function dropMembers() {
        if (!S.members.size) return;
        S.members.clear();
        syncTeam();
    }
    function close() {
        clearTimeout(S.retry); S.retry = 0;
        clearTimers();
        var ws = S.ws;
        S.ws = null; S.open = S.ready = false; S.sid = ''; S.joined = ''; S.echo.clear(); S.lastOwn.length = 0;
        if (ws) {
            ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
            try { if (ws.readyState === 1) ws.send('41'); } catch (e) { }
            try { ws.close(); } catch (e) { }
        }
        dropMembers();
    }
    function scheduleRetry() {
        clearTimeout(S.retry);
        var delay = Math.min(30000, 2000 * Math.pow(2, Math.min(S.tries, 4)));
        S.tries++;
        S.retry = setTimeout(function () { S.retry = 0; if (S.tick && room()) connect(); }, delay);
    }
    function connect() {
        close();
        /** @type {WebSocket} */
        var ws: WebSocket;
        try { ws = new WebSocket(SERVER); } catch (e) { scheduleRetry(); return; }
        S.ws = ws;
        /* no "40" in time (a wedged CONNECTING or a silent server): closed and tried again later */
        S.readyTimer = setTimeout(function () {
            S.readyTimer = 0;
            if (S.ws !== ws || S.ready) return;
            close();
            if (S.tick) scheduleRetry();
        }, READY_TIMEOUT_MS);
        ws.onopen = function () { if (S.ws === ws) S.open = true; };
        ws.onmessage = function (e) { if (S.ws === ws && typeof e.data === 'string') onMessage(e.data); };
        ws.onclose = function () {
            if (S.ws !== ws) return;
            clearTimers();
            S.ws = null; S.open = S.ready = false; S.sid = ''; S.joined = ''; S.echo.clear(); S.lastOwn.length = 0;
            dropMembers();
            if (S.tick) scheduleRetry();
        };
        ws.onerror = function () { };
    }
    /** @param {string} s a text frame */
    function onMessage(s: string) {
        var ws = S.ws;
        switch (s.charAt(0)) {
            case '0': {
                /* the Engine.IO session id: socket.io's id of this connection, our own key in updatePos */
                var open: unknown;
                try { open = JSON.parse(s.slice(1)); } catch (e) { return; }
                if (open && typeof open === 'object') S.sid = text((open as Record<string, unknown>)['sid'], 64);
                return;
            }
            case '2': try { if (ws) ws.send('3' + s.slice(1)); } catch (e) { } return;
            case '4': break;
            default: return;
        }
        var kind = s.charAt(1);
        if (kind === '0') {
            if (S.readyTimer) { clearTimeout(S.readyTimer); S.readyTimer = 0; }
            S.ready = true; S.tries = 0; S.joined = '';
            if (S.keep) clearInterval(S.keep);
            S.keep = setInterval(function () { if (S.ws === ws && ws && ws.readyState === 1) { try { ws.send('2'); } catch (e) { } } }, PING_MS);
            syncRoom();
            return;
        }
        if (kind === '1') { close(); if (S.tick) scheduleRetry(); return; }
        if (kind !== '2' || !S.joined || S.joined !== room()) return;
        /* parsed JSON from the network: checked field by field below */
        var msg: unknown;
        try { msg = JSON.parse(s.slice(2)); } catch (e) { return; }
        if (!Array.isArray(msg) || typeof msg[0] !== 'string') return;
        if (msg[0] === 'updatePos') readPositions(msg[1]);
        else if (msg[0] === 'chatmsg') readChat(msg[1]);
    }

    /* join the game server's room; another server: a new session (socket.io has no leave) */
    function syncRoom() {
        if (!S.ready) return;
        var want = room();
        if (want === S.joined) return;
        if (S.joined) { S.tries = 0; connect(); return; }
        if (!want) return;
        if (!emit('room', { room: want, minimapVisible: true })) return;
        emit('minimapVisibility', true);
        S.joined = want; S.lastPos = 0; S.sentDead = false; S.refStamp = -1;
        dropMembers();
    }

    /* our place (Pos): every tick while we play, "not alive" again every 10 s while we do not */
    function sendPos(now: number) {
        if (!S.ready || !S.joined || listenOnly()) return;
        var g = root.ogario, f = frames();
        var au = typeof root.lmActiveUnit === 'function' ? root.lmActiveUnit(true) : null;
        /* #255 R33: the player the relay reports (application._lmTeamLivePoint: the one you control, else a living player
         * of ours), so a living P3 keeps us alive here too while P1 and the focused P2 are dead */
        var a = root.application;
        var live = a && typeof a._lmTeamLivePoint === 'function' ? a._lmTeamLivePoint() : null;
        var alive = !!(g && (g.play || (au && au.transport === 'spect' && au.alive))) || !!(live && live.mass > 0 && (live.slot || 0) > 0);
        var me = alive ? (live || (typeof root.lmMyPosition === 'function' ? root.lmMyPosition() : null)) : null;
        if (me && !(me.mass > 0)) me = null;
        var pos: Record<string, unknown> = { isalive: !!me, x: 0, y: 0, size: 0, name: nick(), lasttime: Date.now() };
        if (me && g && f) {
            var lx = me.x + (+g.mapOffsetX || 0), ly = me.y + (+g.mapOffsetY || 0);
            f.fromLocal('raw', lx, ly, xy);
            pos['x'] = Math.round(xy[0]!); pos['y'] = Math.round(xy[1]!);
            pos['size'] = Math.round(Math.sqrt(me.mass * 100));
            var ffa = f.reference(lx, ly, S.refStamp);
            if (ffa) pos['ffa'] = ffa;
            if (emit('Pos', pos)) {
                S.lastPos = now; S.sentDead = false;
                if (ffa && ffa.reference && typeof ffa.stamp === 'number') S.refStamp = ffa.stamp;
                /* what the server may give back under an id that is not our sid (ownEcho) */
                f.noteOwn('ovh', text(pos['name'], 40), pos['x'] as number, pos['y'] as number, Date.now());
            }
            return;
        }
        if (me) return; /* alive but the frames are not loaded yet */
        if (S.sentDead && now - S.lastPos < DEAD_RESEND_MS) return;
        if (emit('Pos', pos)) { S.lastPos = now; S.sentDead = true; }
    }

    /** @param {string} id @returns {OvhMember | null} */
    function member(id: string): OvhMember | null {
        if (!id || id === S.sid) return null;
        var m = S.members.get(id);
        if (!m && S.members.size < MAX_MEMBERS) {
            m = { id: id, nick: '', color: '', alive: false, x: 0, y: 0, mass: 0, hasPos: false, t: 0, seen: 0, lastTime: null };
            S.members.set(id, m);
        }
        return m || null;
    }
    /** @param {unknown} data updatePos: sid -> entry */
    function readPositions(data: unknown) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) return;
        var now = Date.now(), f = frames(), list = data as Record<string, unknown>, ids = Object.keys(list);
        for (var i = 0; i < ids.length && i < MAX_MEMBERS * 2; i++) {
            var e = list[ids[i]!];
            if (!e || typeof e !== 'object') continue;
            var o = e as Record<string, unknown>;
            if (typeof o['room'] === 'string' && o['room'] && o['room'] !== S.joined) continue;
            var m = member(text(ids[i], 64));
            if (!m) continue;
            m.nick = text(o['name'], 40);
            var c = S.colors.get(m.nick);
            if (c) m.color = c;
            m.seen = now;
            var moved = o['lasttime'] !== m.lastTime;
            m.lastTime = typeof o['lasttime'] === 'number' || typeof o['lasttime'] === 'string' ? o['lasttime'] : null;
            var x = Number(o['x']), y = Number(o['y']);
            if (o['isalive'] && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 1e6 && Math.abs(y) < 1e6) {
                m.x = Math.round(x); m.y = Math.round(y);
                var size = Math.max(0, Number(o['size']) || 0);
                /* owner report 2026-12-15: two Agarbot.ovh players showed 250k (the old cap) on the team list while the
                 * leaderboard had them at 60k and 44k: their client's size is not the radius LM sends. A radius over
                 * 5000 (a mass over 250k, more than an agar.io cell reaches) is not believed: the mass is unknown,
                 * shown as ? on the team list and left out of the team total, never shown as an exact number */
                var mass = Math.round(size * size / 100);
                m.massUnknown = mass > 250000;
                m.mass = m.massUnknown ? 0 : mass;
                if (moved) m.t = now;
                m.hasPos = true;
                /* owner report 2026-12-14: our own place given back under another id (not our sid) was a
                 * teammate of ourselves, drawn mirrored with Rotate Map on (team-frames.js isOwn). #255 R09: held
                 * out (S.echo) while that holds and OWN_HOLD_MS after, not for the whole connection */
                var echo = !!(f && f.isOwn('ovh', m.nick, m.x, m.y, now));
                if (echo) {
                    if (!S.echo.has(m.id) && S.echo.size >= SELF_MAX) S.echo.clear();
                    S.echo.set(m.id, now);
                }
                m.alive = now - m.t <= STALE_MS;
                /* PR #247 review 7701355352 R247-08: the sender's ghost list only with a new position of it (lasttime
                 * changed) while it is alive; its age and whether that list was used already: team-frames.js */
                var ffa = o['ffa'];
                if (f && !echo && moved && m.alive && ffa && typeof ffa === 'object') f.alignByReference(m, (ffa as Record<string, unknown>)['reference'], ffa);
            } else {
                m.alive = false; m.hasPos = false;
            }
        }
    }
    /** @param {unknown} d chatmsg */
    function readChat(d: unknown) {
        if (!d || typeof d !== 'object') return;
        var o = d as Record<string, unknown>;
        if (typeof o['srv'] === 'string' && o['srv'] && canonicalRoom(o['srv']) !== S.joined) return;
        if (root.defaultmapsettings?.disableChat) { S.lastOwn.length = 0; return; }
        var name = text(o['name'], 40), line = text(o['text'], CHAT_MAX), c = typeof o['color'] === 'string' && HEX.test(o['color']) ? o['color'] : '';
        if (name && c) {
            S.colors.set(name, c);
            if (S.colors.size > 300) { var first = S.colors.keys().next(); if (!first.done) S.colors.delete(first.value); }
            S.members.forEach(function (m) { if (m.nick === name) m.color = c; });
        }
        if (!line) return;
        var now = Date.now(), isOwn = false;
        while (S.lastOwn.length && (now < S.lastOwn[0]!.t || now - S.lastOwn[0]!.t >= 4000)) S.lastOwn.shift();
        for (var oi = 0; oi < S.lastOwn.length; oi++) {
            var own = S.lastOwn[oi]!;
            if (own.text === line && own.nick === name && !Array.from(S.members.values()).some(m => m.nick === name && !S.echo.has(m.id))) {
                S.lastOwn.splice(oi, 1);
                if (own.drop) return; /* our own, already shown by the relay or opcode 99 */
                isOwn = true;
                break;
            }
        }
        var a = app();
        if (!a || typeof a.displayChatMessage !== 'function') return;
        /* the chat box takes a nick of up to 15 characters without ": " in it */
        var shown = Array.from(name.replace(/: /g, ' ')).slice(0, NICK_MAX).join('') || 'Unnamed';
        var plId: LmChatUserId | null, peer = 0;
        if (isOwn) {
            plId = a.playerID;
        } else {
            plId = KEY + name;
            var matches = Array.from(S.members.values()).filter(m => m.nick === name);
            if (matches.length === 1) {
                var m = matches[0]!;
                plId = KEY + m.id;
                // OVH has no shared id. Only pair a likely copy when its
                // unique, fresh, verified position AND mass corroborate the
                // unique relay row. A nick or a held twin claim is not enough.
                // The roster sync may not yet have removed this very member's
                // adapter row. It is not a second candidate; all other
                // namesakes still make the association ambiguous.
                var rows = (a.teamPlayers || []).filter(r => r.nick === name && r.id !== plId), f = frames();
                var r = rows.length === 1 ? rows[0] : null;
                if (S.joined === room() && r && typeof r.id === 'number' && r.id !== a.playerID && !S.echo.has(m.id) && r.alive && r.positionInitialized !== false && !r._lmNoDot &&
                    typeof r.updateTime === 'number' && now >= r.updateTime && now - r.updateTime < STALE_MS &&
                    m.alive && m.hasPos && now >= m.t && now - m.t < STALE_MS &&
                    f && f.verified(m) && !m.massUnknown && m.mass > 0 && r.mass > 0 &&
                    Math.abs(m.mass - r.mass) <= Math.max(10, r.mass * 0.15)) {
                    f.toLocal(m, m.x, m.y, xy);
                    if (Math.hypot(r.x - xy[0]!, r.y - xy[1]!) <= 300) peer = r.id;
                }
            }
            if (typeof a.isChatUserMuted === 'function' && a.isChatUserMuted(plId)) return;
            /* muted by nick too: an Agarbot.ovh player gets a new id on every connect */
            if (typeof a.isChatNickMuted === 'function' && a.isChatNickMuted(plId, shown)) return;
        }
        var time = new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1');
        try { a.displayChatMessage(time, 101, plId, shown + ': ' + line, null, null, false, isOwn, 4, peer); } catch (e) { }
    }

    /* ---------- Agarbot.ovh players as Legend Mod teammates ---------- */
    function syncTeam() {
        var a = app();
        if (!a || !Array.isArray(a.teamPlayers)) return;
        var list = a.teamPlayers, f = frames(), shown = /** @type {Record<string, boolean>} */ (({}) as Record<string, boolean>), i;
        /* a nick a relay or AgarTool teammate has: shown from there. PR #247 review 7696502941: the networks share
         * no player id, so a nick is all that links them; that is ambiguous by design, not an identity */
        for (i = 0; i < list.length; i++) {
            var other = list[i]!;
            if (other.nick && !(typeof other.id === 'string' && other.id.indexOf(KEY) === 0)) shown[other.nick] = true;
        }
        var want = /** @type {Record<string, boolean>} */ (({}) as Record<string, boolean>), now = Date.now();
        S.members.forEach(function (m) {
            if (!m.nick || now - m.seen > FORGET_MS || S.echo.has(m.id)) return;
            /* owner report 2026-12-14 (relay teammates two and three times on the list), again in #255 ("why are you
             * showing it twice for each?"): the same player as a relay or AgarTool row by its name and place in either
             * frame (team-frames.js twinOf), the nick alone without team-frames.js: shown from there, once, no row and no
             * dot here. Looked at again on every tick, so he gets his own row as soon as the match ends */
            if (f ? f.twinOf(m, list, [KEY], now) : shown[m.nick]) return;
            var key = KEY + m.id;
            want[key] = true;
            var idx = typeof a.checkPlayerID === 'function' ? a.checkPlayerID(key) : null;
            var p = idx !== null ? list[idx] : null;
            if (!p) {
                if (list.length >= 250 || typeof root.minimapCell !== 'function') return;
                p = /** @type {LmTeamMate} */ ((new root.minimapCell(key, m.nick, m.nick, '')) as LmTeamMate); /* the constructor: checked above */
                p._lmOvh = true;
                p.setColor(m.color, '');
                list.push(p);
            }
            if (p.nick !== m.nick) { p.nick = m.nick; p.skinID = m.nick; }
            if (m.color && p.color !== m.color) p.setColor(m.color, '');
            if (m.alive && m.hasPos && now - m.t <= STALE_MS) {
                if (f) f.toLocal(m, m.x, m.y, xy); else { xy[0] = m.x; xy[1] = m.y; }
                /* owner report 2026-12-14: no minimap dot at a guessed (perhaps mirrored) place while the frame is
                 * not known; the team list row stays */
                p._lmNoDot = !(f && f.verified(m));
                p.setPosition(xy[0]!, xy[1]!);
                p.mass = m.mass > 0 ? m.mass : 1; /* the team list drops mass 0 */
                p._lmMassUnknown = !!m.massUnknown;
                p.alive = true;
                p.updateTime = now;
            } else {
                p.alive = false;
            }
            if (a.targetID && String(a.targetID) === key && typeof a._lmTargetFeed === 'function') a._lmTargetFeed(p);
        });
        for (i = list.length - 1; i >= 0; i--) {
            var id = list[i]!.id;
            if (typeof id === 'string' && id.indexOf(KEY) === 0 && !want[id]) {
                list.splice(i, 1);
                /* the selected player left the team list: the target clears at once, as readPlayerRemove does
                 * (owner 2026-12-14: no skin of a player who is not on the list) */
                if (typeof a._lmTargetLeft === 'function') a._lmTargetLeft(id);
                else if (a.targetID && String(a.targetID) === id && typeof a.setTargetStatus === 'function') a.setTargetStatus(0);
            }
        }
    }

    /* ---------- lifecycle ---------- */
    /* off agar.io: no socket and no timer (sync starts it again) */
    function tick() {
        if (!enabled()) { stop(); return; }
        if (!S.ws && !S.retry) { connect(); return; }
        var now = Date.now();
        syncRoom();
        sendPos(now);
        S.members.forEach(function (m, id) {
            if (now - m.seen > FORGET_MS) S.members.delete(id);
            else if (m.alive && now - m.t > STALE_MS) m.alive = false;
        });
        var f = frames();
        S.echo.forEach(function (t, id) { if (now - t >= OWN_HOLD_MS || now < t || !S.members.has(id)) S.echo.delete(id); });
        /* the votes once a second (team-frames.js), not of a player held out as our own echo (#255 R09) */
        var voters: OvhMember[] = [];
        S.members.forEach(function (m, id) { if (!S.echo.has(id)) voters.push(m); });
        if (f && ++S.n % 4 === 0) f.calibrate(voters, now);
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

    /* Typed team chat goes to Agarbot.ovh too (enterChatMessage). echoed: the relay or the game chat
     * shows our line already, so Agarbot.ovh's copy of it is dropped. Lines with Legend Mod's own codes
     * are not sent: Agarbot.ovh players would see the raw codes. */
    /** @param {string | null | undefined} line @param {boolean} [echoed] */
    function sendChat(line: string | null | undefined, echoed?: boolean): boolean {
        line = text(line, CHAT_MAX);
        if (!line || !S.ready || !S.joined || S.joined !== room()) return false;
        if (/\[(url|yt|yut|img|skype|discord|srv|tag|Dos\w*)\]/i.test(line)) return false;
        var n = nick();
        if (!emit('chatmsg', { name: n, color: color(), text: line, srv: S.joined })) return false;
        S.lastOwn.push({ t: Date.now(), nick: text(n, 40), text: line, drop: !!echoed });
        if (S.lastOwn.length > 16) S.lastOwn.shift();
        return true;
    }

    root.LMOvh = {
        sync: sync,
        sendChat: sendChat,
        status: function () {
            return { on: !!S.tick, open: S.open, ready: S.ready, id: S.sid, room: S.joined, members: S.members.size };
        },
        _test: { state: S, room: room, onMessage: onMessage, syncTeam: syncTeam, tick: tick }
    };

    /* Looks again when the game server may have changed: a new game connection (connectionReady: also a
     * reconnect to the same server) and a spawn. Deferred: the game's own work never waits for this; while
     * on, the tick follows them anyway. */
    var later = function () { setTimeout(sync, 0); };
    if (root.LMEvents && typeof root.LMEvents.on === 'function') {
        root.LMEvents.on('connectionReady', later);
        root.LMEvents.on('spawn', later);
    }
    sync();
})(typeof window !== 'undefined' ? window : /** @type {Window} */ ((/** @type {unknown} */ (((this)) as unknown)) as Window)); /* this: the global object outside a page (tests), standing in for window */
