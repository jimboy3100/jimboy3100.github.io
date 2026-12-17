// @ts-check
/* camera-skins.js — Live camera skins (#245): a player's camera picture as his cell skin, seen by the Legend Mod
 * players and the Legend Voice userscript players on the same server (and party): always shown (owner 2026-12-16: no
 * opt-in), while Video skins are on and No skins is off. No clan tag is needed or used (owner 2026-12-14: "make it no
 * need tag to work", "there is no need for tag"): one camera room per game server, always relay-only through the
 * relay's TURN (no direct route, no IP address shown), the same cap and consent.
 *
 * One engine: the shared Legend Voice core (modules/voice/voice-core.js, #246): its mesh (LegendVoiceMesh), the camera
 * capture (VoiceCapture('video'), never a microphone), the bounded signal queue and the opcode 48 codecs of the Agile
 * relay. This file is a thin adapter on it with a lifecycle and signalling scope of its own:
 *  - its own connection to the Agile relay (opcode 10 nick, opcode 9 room, opcode 48 only: no position, player record
 *    or chat, so no team list shows it) and its own room scope (the passphrase CAMERA_SCOPE): the voice room, its
 *    microphone, speaker and peers are never touched, and voice on or off changes nothing here;
 *  - a membership for the camera alone (mesh.joinVideoOnly): the audio m-line is inactive, every peer's audio
 *    element stays muted (every nick counts as blocked), the camera m-line is VP8 at most MAX_KBPS / MAX_FPS;
 *  - at most MAX_PEERS (the core's MAX_CAMERA_PARTICIPANTS) connections in the oldest-joined order of the roster: a
 *    later member of a full room leaves at once (fail closed) until the room changes.
 * Consent: the camera starts only by a press of its button (the camera button of the minimap toolbar #shortcuts-hud,
 * right after the microphone; crossed out while off) after the explanation is confirmed (no confirmation dialog: no
 * camera), and only while the main game connection is live; nothing starts it again by itself (no restore on load,
 * reconnect, profile or refresh). The press is bound to its room and game connection (_connectSeq, the engine's
 * connectStarted / connectionClosed hooks): a change of either while the browser asks for the camera or while it is
 * live ends it (a camera granted late is stopped by the core before any connection gets it). Stop also cancels a
 * pending camera request.
 * Receiving needs no camera or microphone permission; it needs Video skins on and No skins off. Stop,
 * a lost relay connection, a server, party, nick or game connection change, the page going away (pagehide
 * suspends the reconciler until pageshow; only receiving comes back) and a revoked or ended camera end the capture and
 * the publication at once. A hidden tab keeps them (the game connection stays too).
 * Drawing: the one world skin lookup (lmWorldSkinKey) asks keyFor(cell): the player's own cells (P1, slot 1) show his
 * own camera while it is live; another player's cells (slot 0) show the camera of the player with that nick when
 * the nick is the only one of it in the camera room and not repeated in the team list, he is not hidden or chat-muted and
 * frames arrive (STALE_MS: a paused element counts too, it is woken and shown again only after a new frame); else (and
 * for Multibox units, Practice and Replay) the ordinary skin. The key ('lmcam:<n>.webm', never sent,
 * never stored) names a muted <video> of the stream in window.videoSkinPlayer, so every video skin path (Canvas2D,
 * PixiJS video layers, removed fades) draws it: all split cells share that one element and its one texture. Video
 * skins (Settings > Skins) must be on.
 * Outside Legend Mod (#246: legend-voice.user.js on plain agar.io) a host set before this script loads
 * (window.LmCameraSkinsHost) gives the room (server token, party, nick), the game connection, whether receiving is
 * wanted and the consent; that page draws the pictures itself (videoFor) and has no toolbar or row.
 */
(function () {
    'use strict';
    var core = window.LmVoiceCore;
    if (!core || typeof document === 'undefined' || window.LmCameraSkins) return;
    var C = core;
    // the host outside Legend Mod (legend-voice.user.js), read once: null in Legend Mod
    var host = window.LmCameraSkinsHost || null;
    var LM: LmModules = window.LM = window.LM || {};
    var voice: LmVoice = LM.voice = LM.voice || {};

    // The relay room scope of camera skins (a voice passphrase no voice room uses): its rosters and signals reach
    // only the camera connections of the same server and party (no clan tag).
    var CAMERA_SCOPE = 'lm-camera-skins/1';
    var MAX_PEERS = C.MAX_CAMERA_PARTICIPANTS;
    var MAX_KBPS = 250;
    var MAX_FPS = 15;
    var KEY_PREFIX = 'lmcam:';
    var TICK_MS = 1000;
    // A picture that has not changed for this long (the element playing) is stale: the ordinary skin until frames come.
    var STALE_MS = 2500;
    // Match the existing video-skin idle grace, including sources which
    // have not yet been adopted by that registry's draw path.
    var PREVIEW_IDLE_MS = 3000;
    var KEEPALIVE_MS = 25000;
    var PONG_WAIT_MS = 10000;
    var CONNECT_TIMEOUT_MS = 10000;
    var TURN_WAIT_MS = 4000;
    var RECONNECT_BASE_MS = 2000;
    var MAX_RECONNECTS = 5;
    var MAX_BUFFERED = 256 * 1024;
    var DEFAULT_RELAY = 'wss://api.legendmod.ml/team-ws';

    interface Room { server: string; tag: string; region: string; mode: string; party: string; nick: string; id: string }
    interface Cam { key: string; nick: string; peer: string; track: MediaStreamTrack; video: HTMLVideoElement; frameAt: number; lastTime: number; ok: boolean; rvfc: number | null; gone: boolean; wakeAt: number; requestedAt: number }

    var sendSupported = typeof RTCPeerConnection !== 'undefined' && typeof RTCRtpSender !== 'undefined' &&
        !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
    var receiveSupported = typeof RTCPeerConnection !== 'undefined';

    var ws: WebSocket | null = null;
    var wsGen = 0;
    var connected = false;
    var joinedRoom: Room | null = null;
    // The local game session that owns this camera membership, including a
    // reconnect to the same server. This is not a remote player identity.
    var joinedScope = '';
    var joinedConnection: LmConnection | null = null;
    // Negotiated receive policy of the current membership.
    var joinedReceive = false;
    var connectTimer: ReturnType<typeof setTimeout> | null = null;
    var reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    var reconnects = 0;
    var keepTimer: ReturnType<typeof setInterval> | null = null;
    var pongTimer: ReturnType<typeof setTimeout> | null = null;
    var pingSeq = 0;
    var tickTimer: ReturnType<typeof setInterval> | null = null;
    var turnTimer: ReturnType<typeof setTimeout> | null = null;
    var serverTurn: LmVoiceTurnConfig | null = null;
    // the room id this client gave up on (a full camera room, a refused join, reconnects used up): no new connection
    // to it until the room, the setting or a press changes it
    var gaveUp: string | null = null;
    var wantSend = false;
    // the room and game connection the press was for (scopeOf): another one ends the camera
    var sendScope = '';
    // Local consent belongs to the exact P1 connection, assigned profile
    // and life, not simply the nickname or the currently focused unit.
    interface SendOwner {
        conn: LmConnection;
        profile: number | null;
        record: LmPlayerProfile | null;
        generation: number;
        life: number;
    }
    var sendOwner: SendOwner | null = null;
    // pagehide: no connection and no reconciler until pageshow
    var suspended = false;
    var starting = false;
    var startOp = 0;
    var facing: 'user' | 'environment' = 'user';
    var multiCam = false;
    var keySeq = 0;
    var own: Cam | null = null;
    // A track is bound to the label it had when received. A later roster
    // rename cannot silently move an existing picture to another player.
    var remoteTracks = new Map<string, { track: MediaStreamTrack; nick: string }>();
    var cams = new Map<string, Cam>();
    var byNick = new Map<string, Cam>();
    var byKey = new Map<string, Cam>();
    // the senders hidden in this session (by nick), for one room only (CAM-R09: a room change clears it) and at most
    // MAX_HIDDEN (the oldest go first)
    var hidden = new Set<string>();
    var blocked = new Set<string>();
    // Media blocking must never silently evict a prior decision. Overflow
    // retires camera exchange until a different server/party is observed.
    var blockRoom = '';
    var blockOverflow = false;
    var MAX_BLOCKED = 64;
    // A changed roster label withdraws the peer's original publication.
    // Retire that transport for the rest of its current roster occupancy.
    var retiredLabels = new Set<string>();
    var hiddenRoom = '';
    var MAX_HIDDEN = 64;
    // CAM-R09: the mute/unmute/ended listeners of each received track, removed with it (by peer)
    var trackOff = new Map<string, () => void>();
    var rowSig = '';

    function tr(key: string, vars?: LmShopI18nVars): string {
        return typeof window.lmT === 'function' ? window.lmT(key, vars) : key;
    }
    function esc(s: unknown): string {
        var fn = LM.utils && LM.utils.escapeHtml;
        return typeof fn === 'function' ? fn(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); /* owner: utils/html-escape.js */
    }
    function warn(msg: string): void {
        if (window.toastr && msg) window.toastr.warning(esc(msg));
    }
    // CAM-R08: receiving needs Video skins on (without them no camera skin is drawn: no membership,
    // decoding or timers for nothing). Sending does not depend on Video skins: the camera row and the toolbar's camera button
    // keep showing that the camera is live and stop it. #270 VIS-06: "No skins" (no skin drawn at all) suspends receiving
    // the same way; receiving resumes when No skins goes off.
    function receiveOn(): boolean {
        if (host) return receiveSupported && host.receive();
        var s = window.defaultmapsettings;
        return receiveSupported && !!s && !!s.videoSkins && !s.noSkins;
    }
    // #245 A04: Practice and Replay draw no camera (keyFor), so receiving is suspended there the same way (membership,
    // decoding and the relay connection end at the next tick); the reconciler keeps ticking and back in live play the
    // receiver joins the same room again. The camera itself never restarts (CAM-R16).
    function receiveWanted(): boolean {
        return !blockOverflow && !suspended && receiveOn() && liveWorld() && gameLive();
    }

    // CAM-R06: the main game connection is live (its lifecycle state 'open' or 'handshaking'; an engine without the
    // state counts as live). Not live: no camera starts, and a live one ends (no restart).
    // CAM-R16: Practice and Replay worlds are not live play, with the game connection still open: no camera capture
    // or start there (sync ends a live one at its next tick, the start guard refuses a late grant) and no live camera
    // on their cells (keyFor).
    function liveWorld(): boolean {
        return !(window._lmReplayQuiet || window._lmEvReplayOn || (window.LMPractice && window.LMPractice.on));
    }
    function gameLive(): boolean {
        if (host) return host.connection() !== '';
        var conn = window.legendmod;
        if (!conn || !liveWorld()) return false;
        var st = conn._lmConnState;
        return st === undefined || st === 'open' || st === 'handshaking';
    }

    // The camera room of the game connection: its server (and party, as the relay's rooms) with no clan tag (owner
    // 2026-12-14: "there is no need for tag"): one camera room per game server whatever tag a player has; null without
    // a server or a nick. The nick is the one the game connection sends.
    function currentRoom(): Room | null {
        if (host) {
            var h = host.room();
            if (!h || !h.server || !h.nick) return null;
            var hr: Room = { server: String(h.server).substring(0, 255), tag: '', nick: String(h.nick), region: '', mode: '', party: String(h.party || '').substring(0, 255), id: '' };
            hr.id = JSON.stringify([hr.server, hr.tag, hr.party, hr.nick]);
            return hr;
        }
        var app = window.application;
        var me = window.ogarcopythelb;
        if (!app || !me) return null;
        var server = String(app.serverToken || '').substring(0, 255);
        var nick = String(me.nick || '');
        if (!server || !nick) return null;
        var r: Room = {
            server: server, tag: '', nick: nick,
            region: String(app.region || '').substring(0, 255),
            mode: String(app.gameMode || '').substring(0, 255),
            party: String(app.partyToken || '').substring(0, 255),
            id: ''
        };
        r.id = JSON.stringify([r.server, r.tag, r.party, r.nick]);
        return r;
    }

    // Blocking follows the actual game room, not our mutable nickname or
    // the lifetime of a particular transport. An unknown room is not a reset.
    function syncBlockRoom(room: Room | null): void {
        if (!room || !gameLive()) return;
        var id = JSON.stringify([room.server, room.party]);
        if (id === blockRoom) return;
        blocked.clear();
        blockOverflow = false;
        blockRoom = id;
    }

    // The press's scope: its room and the game connection (a reconnect to the same server is another one).
    function scopeOf(room: Room | null): string {
        if (!room) return '';
        if (host) return room.id + '|' + host.connection();
        var conn = window.legendmod;
        return room.id + '|' + String(conn && conn._connectSeq || 0);
    }

    function ownerProfile(conn: LmConnection): number | null {
        if (typeof lmMbProfileIdx === 'function') return lmMbProfileIdx(conn);
        var app = window.application;
        return app && typeof app.selectedProfile === 'number' ? app.selectedProfile : null;
    }
    function ownerRecord(idx: number | null): LmPlayerProfile | null {
        return idx !== null && idx >= 0 && typeof profiles !== 'undefined' && profiles ? profiles[idx] || null : null;
    }
    function captureOwner(): SendOwner | null {
        var conn = window.legendmod;
        // Camera skins belong to a living controlled cell owner, not to
        // a connected spectator or a player waiting to spawn.
        if (!conn || conn.play !== true) return null;
        var idx = ownerProfile(conn);
        return { conn: conn, profile: idx, record: ownerRecord(idx), generation: Number(conn._connectSeq) || 0, life: Number(conn._lmLife) || 0 };
    }
    function ownerCurrent(owner: SendOwner | null = sendOwner): boolean {
        if (host) return true;
        var conn = window.legendmod;
        if (!owner || !conn || owner.conn !== conn || conn.play !== true) return false;
        var idx = ownerProfile(conn);
        return idx === owner.profile && ownerRecord(idx) === owner.record &&
            (Number(conn._connectSeq) || 0) === owner.generation &&
            (Number(conn._lmLife) || 0) === owner.life;
    }

    function joinedCurrent(): boolean {
        return !blockOverflow && !!joinedRoom && !suspended && gameLive() && liveWorld() &&
            (host !== null || joinedConnection === window.legendmod) &&
            joinedScope !== '' && joinedScope === scopeOf(currentRoom());
    }

    // Every camera connection goes through the Legend Mod relay's TURN server (owner 2026-12-14: no tag, so no direct
    // route: no IP address shown to anyone); the voice privacy choice of voice-room.js is for voice only.
    function relayOnly(): boolean {
        return true;
    }
    function relayUrl(): string {
        try { if (typeof lmRelayAltUrl === 'function') return lmRelayAltUrl(); } catch (_) { }
        return DEFAULT_RELAY;
    }

    function send(buf: ArrayBuffer): boolean {
        var s = ws;
        if (!s || s.readyState !== 1 || !connected || s.bufferedAmount > MAX_BUFFERED) return false;
        try { s.send(buf); return true; } catch (_) { return false; }
    }

    var mesh = new C.LegendVoiceMesh({
        getConfig: function (): RTCConfiguration {
            var cfg: LmVoiceTurnConfig = C.isActiveServerTurn(serverTurn) ? serverTurn! : { url: '', urls: [], username: '', credential: '', policy: 'relay' };
            return C.buildIceConfig(cfg, relayOnly());
        },
        sendMembership: function (mode, isRelayOnly, pass): boolean {
            if (mode === 'off') return send(C.encodeMembershipFrame('off', false, ''));
            if (!send(C.encodeMembershipFrame(mode, isRelayOnly, pass))) throw new Error(tr('lmx.vr.relayUnavailable'));
            return true;
        },
        sendSignal: function (sig): boolean {
            if (!joinedCurrent() || sig.epoch !== (mesh.roster ? mesh.roster.epoch : '')) return false;
            return send(C.encodeSignalFrame(sig));
        },
        isRelayOnly: relayOnly,
        // no sound of camera skins: every peer's audio element stays muted
        isBlockedNick: function () { return true; },
        // The camera-only mesh has no audio fallback. A peer without
        // advertised video capability has no usable media in this room.
        // Reuse the admission predicate for roster updates and retries.
        isPeerBlocked: function (info) {
            if (!joinedCurrent() || info.video !== true || retiredLabels.has(info.id) ||
                !info.nick || !info.nick.trim() || info.nick === joinedRoom!.nick || blocked.has(info.nick)) return true;
            // Do not exchange media when a roster label is ambiguous. This
            // bounded check is only an exclusion rule, never ownership proof.
            var peers = mesh.roster ? mesh.roster.peers : null;
            if (!peers) return true;
            var count = 0;
            for (var i = 0; i < peers.length; i++) {
                if (peers[i]!.nick === info.nick && ++count > 1) return true;
            }
            return count !== 1;
        },
        onUpdate: onMeshUpdate,
        onError: function (msg) {
            if (starting) return;
            if (window.console) console.warn('[Legend Mod] camera skins:', msg);
        },
        speakingEnabled: function () { return false; },
        video: function () { return sendSupported || receiveSupported; },
        videoOnly: true,
        receiveVideo: function () { return joinedReceive && receiveWanted(); },
        onVideo: onVideo,
        videoMaxKbps: MAX_KBPS,
        videoMaxFps: MAX_FPS
    });
    mesh.passphrase = CAMERA_SCOPE;

    // The relay's TURN credentials renewed before they expire while the camera membership is on (the core's renewal,
    // as in game voice and in the Legend Voice userscript): peers made later (a new member, a rebuilt connection) get valid ones.
    // Bounded; a failure is told only to a sender. It never starts the camera again.
    var turnRenewal = new C.VoiceTurnRenewal({
        needed: function () { return connected && mesh.mode !== 'off' && !!serverTurn && typeof serverTurn.expiresAt === 'number'; },
        expiresAt: function () { return serverTurn ? serverTurn.expiresAt : undefined; },
        request: function () { return send(C.encodeTurnRequestFrame()); },
        onGaveUp: function () {
            if (own || wantSend) warn(tr('lmx.vr.signalFailed'));
            else if (window.console) console.warn('[Legend Mod] camera skins: TURN renewal failed');
        }
    });

    /* ---- the camera streams and the skin keys ---- */
    function makeCam(track: MediaStreamTrack, nick: string, peer: string): Cam {
        var v = document.createElement('video');
        v.muted = true;
        v.autoplay = true;
        v.playsInline = true;
        try { v.setAttribute('playsinline', ''); } catch (_) { }
        v.srcObject = new MediaStream([track]);
        var cam: Cam = { key: KEY_PREFIX + (++keySeq) + '.webm', nick: nick, peer: peer, track: track, video: v, frameAt: 0, lastTime: -1, ok: false, rvfc: null, gone: false, wakeAt: 0, requestedAt: Date.now() };
        byKey.set(cam.key, cam);
        /* #253 ROOT-A14-10: lent to the video skins registry, the one writer of window.videoSkinPlayer */
        if (typeof window.lmVideoSkinLend === 'function') window.lmVideoSkinLend(cam.key, v);
        if (typeof v.requestVideoFrameCallback === 'function') {
            var onFrame = function (): void {
                if (cam.gone) return;
                cam.frameAt = Date.now();
                if (!cam.ok) cam.ok = camOk(cam, cam.frameAt);
                cam.rvfc = v.requestVideoFrameCallback(onFrame);
            };
            cam.rvfc = v.requestVideoFrameCallback(onFrame);
        }
        var p: Promise<void> | undefined;
        try { p = v.play(); } catch (_) { p = undefined; }
        if (p && typeof p.then === 'function') p.then(null, function () { });
        return cam;
    }

    function dropCam(cam: Cam | null): void {
        if (!cam || cam.gone) return;
        cam.gone = true;
        cam.ok = false;
        byKey.delete(cam.key);
        var v = cam.video;
        if (cam.rvfc !== null && typeof v.cancelVideoFrameCallback === 'function') { try { v.cancelVideoFrameCallback(cam.rvfc); } catch (_) { } }
        cam.rvfc = null;
        try { v.pause(); } catch (_) { }
        try { v.srcObject = null; } catch (_) { }
        /* #253 ROOT-A14-10: taken back by the registry now (its retired(): this key has no element any more) */
        if (typeof window.lmVideoSkinRetire === 'function') { try { window.lmVideoSkinRetire(cam.key, v); } catch (_) { } }
    }

    // A picture to show: a live track that sends frames, an element with one, and frames within STALE_MS. An element
    // the video skins paused while nothing drew it goes stale too (no old picture): keyFor wakes it (wake) and shows
    // it again from its next frame.
    // CAM-R10: an element with a media error or seeking shows no picture either (as the video skins' presented()); the
    // frame it kept no longer counts: only a frame after the failure (rvfc, or a new currentTime) shows it again.
    // CAM-R13: the same for every loss of a usable picture (a muted or ended track, no frame data, no size): a track
    // that unmutes or an element that is ready again shows the camera only from a frame observed after it (the last
    // currentTime stays known, so an unchanged one is no new frame).
    // CAM-R14: the currentTime seen while the picture is unusable is that baseline too: a time that moved before or
    // during the loss is no new frame after it; only one that moves after the recovery is.
    function camOk(cam: Cam, now: number): boolean {
        var t = cam.track, v = cam.video;
        if (cam.gone) return false;
        if (v.paused || v.error || v.seeking || t.readyState !== 'live' || t.muted || !(v.readyState >= 2) || !(v.videoWidth > 0)) { cam.frameAt = 0; cam.lastTime = +v.currentTime || 0; return false; }
        if (typeof v.requestVideoFrameCallback !== 'function') {
            var ct = +v.currentTime || 0;
            if (ct !== cam.lastTime) { cam.lastTime = ct; cam.frameAt = now; }
        }
        // CAM-R15: no frame seen (0), or one stamped after now (the clock was set back), is no evidence: that frame
        // never counts again, only a frame observed from now on does
        var age = now - cam.frameAt;
        if (age < 0) cam.frameAt = 0;
        return cam.frameAt > 0 && age >= 0 && age <= STALE_MS;
    }

    // A paused element of a live stream asked for: play it (at most once per STALE_MS) for a new frame. CAM-R10/R11: an
    // element with a media error gets its stream again (the same element and track: this module owns the stream; the
    // video skins never load() it like a URL), at most once per STALE_MS too.
    function wake(cam: Cam): void {
        var v = cam.video, t = cam.track;
        if (cam.gone || !(v.paused || v.error) || t.readyState !== 'live' || t.muted) return;
        var now = Date.now(), since = now - cam.wakeAt;
        // CAM-R15: a clock set back does not hold the next wake off (a negative age is no recent wake)
        if (since >= 0 && since < STALE_MS) return;
        cam.wakeAt = now;
        if (v.error) { try { v.srcObject = new MediaStream([t]); } catch (_) { } }
        var p: Promise<void> | undefined;
        try { p = v.play(); } catch (_) { p = undefined; }
        if (p && typeof p.then === 'function') p.then(null, function () { });
    }

    // The shared video registry pauses drawn skins. Before a stream has
    // ever been drawn (and in the standalone host), its element belongs
    // solely to this adapter. Use the existing tick, not another timer.
    // Pausing a preview does not stop the MediaStreamTrack or its RTP.
    function idlePreview(cam: Cam, now: number): void {
        if (now < cam.requestedAt) cam.requestedAt = now;
        if (now - cam.requestedAt > PREVIEW_IDLE_MS && !cam.video.paused) {
            cam.frameAt = 0;
            cam.lastTime = +cam.video.currentTime || 0;
            cam.ok = false;
            try { cam.video.pause(); } catch (_) { }
        }
        cam.ok = camOk(cam, now);
    }

    function requestedCamera(cam: Cam): boolean {
        var now = Date.now();
        cam.requestedAt = now;
        cam.ok = camOk(cam, now);
        if (!cam.ok) wake(cam);
        return cam.ok;
    }

    function setOwn(track: MediaStreamTrack | null): void {
        if (own && track && own.track === track) return;
        dropCam(own);
        own = track ? makeCam(track, '', '') : null;
    }

    function nickCounts(list: ArrayLike<{ nick?: unknown }> | null | undefined, skip?: (x: { nick?: unknown }) => boolean): Map<string, number> {
        var out = new Map<string, number>();
        for (var i = 0; list && i < list.length; i++) {
            var x = list[i];
            if (!x || (skip && skip(x))) continue;
            var n = typeof x.nick === 'string' ? x.nick : '';
            if (n) out.set(n, (out.get(n) || 0) + 1);
        }
        return out;
    }

    function peerNick(id: string): string {
        var r = mesh.roster;
        if (r) for (var i = 0; i < r.peers.length; i++) if (r.peers[i]!.id === id) return r.peers[i]!.nick;
        return '';
    }

    function chatMuted(nick: string): boolean {
        var app = window.application;
        try { return !!(app && typeof app.isChatNickMuted === 'function' && app.isChatNickMuted(-1, nick)); } catch (_) { return true; }
    }

    // Which received cameras are shown, by nick: the receive setting on, the nick once in the camera room and at most
    // once in the team list (a repeated nick names no one: none of them is shown; the team list follows the clan tag,
    // the camera room does not, owner 2026-12-14), not our own nick, not hidden or chat-muted.
    function refresh(): void {
        var now = Date.now();
        var room = mesh.roster ? mesh.roster.peers : null;
        var inRoom = nickCounts(room);
        var app = window.application;
        var mates = nickCounts(app ? app.teamPlayers : null, function (x) {
            var m = x as LmTeamMate;
            return !!(m._lmAgarTool || m._lmOvh);
        });
        var me = joinedRoom ? joinedRoom.nick : '';
        var showAny = receiveWanted() && joinedCurrent();
        remoteTracks.forEach(function (publication, peer) {
            var nick = peerNick(peer), track = publication.track;
            if (nick !== publication.nick) {
                // The old publisher label has been withdrawn. Retire this
                // picture and track even if the old nickname returns later.
                unwatch(peer);
                remoteTracks.delete(peer);
                try { track.stop(); } catch (_) { }
                return;
            }
            var show = showAny && !!nick && nick !== me && inRoom.get(nick) === 1 && (mates.get(nick) || 0) <= 1 &&
                !hidden.has(nick) && !blocked.has(nick) && !chatMuted(nick) && track.readyState === 'live';
            var cam = cams.get(peer);
            if (show && (!cam || cam.track !== track)) {
                dropCam(cam || null);
                cams.set(peer, makeCam(track, nick, peer));
            } else if (!show && cam) {
                dropCam(cam);
                cams.delete(peer);
            }
        });
        cams.forEach(function (cam, peer) {
            if (!remoteTracks.has(peer)) { dropCam(cam); cams.delete(peer); }
        });
        byNick.clear();
        cams.forEach(function (cam) { idlePreview(cam, now); byNick.set(cam.nick, cam); });
        if (own) idlePreview(own, now);
        api.live = !!own || byNick.size > 0;
    }

    function unwatch(peer: string): void {
        var off = trackOff.get(peer);
        if (!off) return;
        trackOff.delete(peer);
        off();
    }

    // every received track and its listeners go (CAM-R09: no listener stays on a track nobody owns)
    function clearRemote(): void {
        trackOff.forEach(function (off) { off(); });
        trackOff.clear();
        remoteTracks.forEach(function (publication) {
            try { publication.track.stop(); } catch (_) { }
        });
        remoteTracks.clear();
        retiredLabels.clear();
    }

    function onVideo(peer: string, track: MediaStreamTrack | null): void {
        var previous = remoteTracks.get(peer);
        unwatch(peer);
        if (previous && previous.track !== track) {
            try { previous.track.stop(); } catch (_) { }
        }
        if (track) {
            var nick = peerNick(peer);
            if (retiredLabels.has(peer) || !nick || blocked.has(nick) || !receiveWanted() || !joinedCurrent()) {
                try { track.stop(); } catch (_) { }
                remoteTracks.delete(peer);
                refresh();
                render();
                return;
            }
            remoteTracks.set(peer, { track: track, nick: nick });
            var again = function (): void { refresh(); render(); };
            try {
                track.addEventListener('mute', again);
                track.addEventListener('unmute', again);
                track.addEventListener('ended', again);
            } catch (_) { }
            trackOff.set(peer, function () {
                try {
                    track.removeEventListener('mute', again);
                    track.removeEventListener('unmute', again);
                    track.removeEventListener('ended', again);
                } catch (_) { }
            });
        } else {
            remoteTracks.delete(peer);
        }
        refresh();
        render();
    }

    function onMeshUpdate(): void {
        // the camera went out under us (an ended or revoked track, a reset of the mesh): the publication ends with it
        // (the next tick lets the connection follow: a reconnect in flight is not doubled from here)
        if (own && !mesh.cameraOn) {
            setOwn(null);
            wantSend = false;
            sendScope = '';
            sendOwner = null;
            warn(tr('lmx.cam.stopped'));
        }
        if (mesh.mode === 'off' && remoteTracks.size) clearRemote();
        if (mesh.membershipConfirmed) reconnects = 0;
        turnRenewal.sync();
        refresh();
        render();
    }

    /* ---- the relay connection ---- */
    // The roster the mesh gets: at most MAX_PEERS members, the earliest joined (the relay's opaque id p<pid>_<seq>
    // numbers the joins); null when this client is not among them.
    function joinOrder(id: string): number {
        var m = /^p\d+_(\d+)$/.exec(id);
        return m ? +m[1]! : Number.MAX_SAFE_INTEGER;
    }
    function admitted(r: LmVoiceRoster): LmVoiceRoster | null {
        if (!r.peers || r.peers.length <= MAX_PEERS) return r;
        var sorted = r.peers.slice().sort(function (a, b) {
            var ja = joinOrder(a.id), jb = joinOrder(b.id);
            if (ja !== jb) return ja < jb ? -1 : 1;
            return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        }).slice(0, MAX_PEERS);
        var self = false;
        for (var i = 0; i < sorted.length; i++) if (sorted[i]!.id === r.self) self = true;
        if (!self) return null;
        return { epoch: r.epoch, revision: r.revision, self: r.self, active: r.active, phase: r.phase, trusted: r.trusted, peers: sorted };
    }

    function connect(room: Room): void {
        clearReconnect();
        if (blockOverflow || suspended || !gameLive() || !liveWorld()) return;
        var url = relayUrl();
        if (!url) return;
        var gen = ++wsGen;
        var s: WebSocket;
        /* #245 CAM-R17: the attempt's room first, so a socket that cannot even be made counts as a reconnect of this
         * room (bounded backoff, then given up) and is not tried again from zero by every tick */
        joinedRoom = room;
        joinedConnection = host ? null : window.legendmod || null;
        joinedScope = scopeOf(room);
        joinedReceive = receiveWanted();
        try {
            s = new WebSocket(url);
        } catch (_) {
            onSocketGone(gen);
            return;
        }
        ws = s;
        connected = false;
        s.binaryType = 'arraybuffer';
        connectTimer = setTimeout(function () {
            if (gen === wsGen && !connected) { try { s.close(); } catch (_) { } onSocketGone(gen); }
        }, CONNECT_TIMEOUT_MS);
        s.onopen = function () {
            if (gen !== wsGen) return;
            if (!joinedCurrent()) { closeSocket(); return; }
            if (connectTimer !== null) { clearTimeout(connectTimer); connectTimer = null; }
            connected = true;
            var app = window.application;
            if (app && typeof app.strToBuff === 'function') send(app.strToBuff(10, room.nick).buffer as ArrayBuffer);
            else send(C.encodeNickFrame(room.nick));
            if (typeof lmPpv7Codec !== 'undefined') send(lmPpv7Codec.write9(room.server, room.tag, room.region, room.mode, room.party).buffer as ArrayBuffer);
            send(C.encodeCapsFrame(true));
            startKeepalive(gen);
            join();
        };
        s.onmessage = function (ev) {
            if (gen !== wsGen || !(ev.data instanceof ArrayBuffer)) return;
            if (!joinedCurrent()) { closeSocket(); return; }
            onFrame(ev.data);
        };
        s.onclose = function () { onSocketGone(gen); };
        s.onerror = function () { /* onclose follows */ };
    }

    // The join waits for the relay's TURN credentials when the route is relay-only (bounded: TURN_WAIT_MS).
    function join(): void {
        if (!connected || mesh.mode !== 'off') return;
        if (relayOnly() && !C.isActiveServerTurn(serverTurn)) {
            if (turnTimer !== null) return;
            if (!send(C.encodeTurnRequestFrame())) { giveUp(tr('lmx.vr.relayUnavailable')); return; }
            turnTimer = setTimeout(function () {
                turnTimer = null;
                if (!C.isActiveServerTurn(serverTurn)) giveUp(tr('lmx.cam.needTurn'));
            }, TURN_WAIT_MS);
            return;
        }
        mesh.passphrase = CAMERA_SCOPE;
        mesh.joinVideoOnly();
    }

    // Use only accepted roster membership, not game nicknames as proof of
    // identity. A relabelled peer must establish a new membership before
    // its camera can be used again. The existing peer-block policy closes
    // both directions, including queued negotiation and retries.
    function retireRelabelledPeers(next: LmVoiceRoster): void {
        var old = mesh.roster;
        if (!old || old.epoch !== next.epoch || old.self !== next.self) {
            retiredLabels.clear();
            return;
        }
        var present = new Set<string>();
        for (var i = 0; i < next.peers.length; i++) {
            var p = next.peers[i]!;
            present.add(p.id);
            if (p.id === next.self) continue;
            for (var j = 0; j < old.peers.length; j++) {
                var before = old.peers[j]!;
                if (before.id === p.id && before.nick !== p.nick) {
                    retiredLabels.add(p.id);
                    break;
                }
            }
        }
        // Keep only current, capped roster entries.
        retiredLabels.forEach(function (id) {
            if (!present.has(id)) retiredLabels.delete(id);
        });
    }

    function onFrame(buf: ArrayBuffer): void {
        if (buf.byteLength < 1) return;
        var op = new Uint8Array(buf, 0, 1)[0];
        if (op === 247) {
            if (pongTimer !== null) { clearTimeout(pongTimer); pongTimer = null; }
            return;
        }
        if (op !== 48) return;
        var ev = C.parseRelayPacket(buf);
        if (!ev) return;
        if (ev.kind === 'roster') {
            var old = mesh.roster;
            // Do not let a stale roster change admission or retire a peer
            // before the mesh's own revision check.
            if (ev.roster.phase !== 'off' && old && old.epoch === ev.roster.epoch &&
                ev.roster.revision <= old.revision) return;
            var r = ev.roster.phase === 'off' ? ev.roster : admitted(ev.roster);
            if (!r) { giveUp(tr('lmx.cam.full', [MAX_PEERS])); return; }
            if (r.phase === 'off') retiredLabels.clear();
            else retireRelabelledPeers(r);
            try { mesh.applyRoster(r); } catch (_) { }
        } else if (ev.kind === 'signal') {
            try { mesh.receive(ev.signal); } catch (_) { }
        } else if (ev.kind === 'reject') {
            if (ev.code === 1 || ev.code === 2 || ev.code === 3 || ev.code === 6 || !mesh.membershipConfirmed) giveUp(C.rejectText(ev.code));
        } else if (ev.kind === 'turn') {
            serverTurn = ev.turn;
            if (turnTimer !== null) { clearTimeout(turnTimer); turnTimer = null; }
            turnRenewal.onReply();
            join();
        }
    }

    // Ends the camera and this room (a full room, a refused join, no TURN, reconnects used up): no new attempt until
    // the room, the setting or a press changes it.
    function giveUp(msg: string): void {
        var hadAny = wantSend || !!own || receiveWanted();
        gaveUp = joinedRoom ? joinedRoom.id : null;
        closeSocket();
        if (hadAny && msg) warn(msg);
        render();
    }

    // CAM-R05: the publication ends with its relay connection, explicitly and once: a pending start is retired, the
    // sending intent, its scope and the own picture (its skin key) are cleared and the capture stops. Nothing starts
    // it again; only receiving may reconnect.
    function retireSend(msg: string): void {
        if (!wantSend && !starting && !own && !mesh.cameraOn) return;
        stopCamera();
        if (msg) warn(msg);
    }

    function onSocketGone(gen: number): void {
        if (gen !== wsGen) return;
        ++wsGen;
        connected = false;
        ws = null;
        stopKeepalive();
        if (connectTimer !== null) { clearTimeout(connectTimer); connectTimer = null; }
        if (turnTimer !== null) { clearTimeout(turnTimer); turnTimer = null; }
        serverTurn = null;
        turnRenewal.clear();
        retireSend(tr('lmx.cam.stopped'));
        mesh.reset();
        clearRemote();
        var room = joinedRoom;
        refresh();
        if (!room || !receiveWanted() || !joinedCurrent()) { joinedRoom = null; joinedScope = ''; joinedConnection = null; render(); return; }
        if (reconnects >= MAX_RECONNECTS) {
            gaveUp = room.id;
            joinedRoom = null;
            joinedScope = '';
            joinedConnection = null;
            warn(tr('lmx.vr.relayUnavailable'));
            render();
            return;
        }
        var delay = RECONNECT_BASE_MS * Math.pow(2, reconnects++);
        var roomId = room.id, retryScope = joinedScope;
        reconnectTimer = setTimeout(function () {
            reconnectTimer = null;
            var now = currentRoom();
            if (now && joinedCurrent() && scopeOf(now) === retryScope && receiveWanted() && gaveUp !== roomId) connect(now);
            else { joinedRoom = null; joinedScope = ''; joinedConnection = null; sync(); }
        }, delay);
        render();
    }

    function clearReconnect(): void {
        if (reconnectTimer !== null) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    }

    function closeSocket(keepCapture = false): void {
        clearReconnect();
        if (turnTimer !== null) { clearTimeout(turnTimer); turnTimer = null; }
        turnRenewal.clear();
        // the caller (a full room, a refusal, no TURN, the room or the setting) has told the user already
        if (keepCapture) {
            // A deliberate receive-policy change in the same live game:
            // retire all old peers, but retain the existing approved capture.
            mesh.reset('camera-policy');
        } else {
            retireSend('');
            if (mesh.mode !== 'off') mesh.leave();
            else mesh.reset();
        }
        ++wsGen;
        var s = ws;
        ws = null;
        connected = false;
        joinedRoom = null;
        joinedScope = '';
        joinedConnection = null;
        joinedReceive = false;
        serverTurn = null;
        stopKeepalive();
        if (connectTimer !== null) { clearTimeout(connectTimer); connectTimer = null; }
        if (s) { try { s.close(); } catch (_) { } }
        clearRemote();
        refresh();
    }

    function startKeepalive(gen: number): void {
        stopKeepalive();
        keepTimer = setInterval(function () {
            if (gen !== wsGen || !connected) { stopKeepalive(); return; }
            var ping = new Uint8Array(5);
            ping[0] = 246;
            new DataView(ping.buffer).setUint32(1, ++pingSeq >>> 0, true);
            // a ping the socket refuses (send buffer full, send error) arms the deadline too, one keepalive later: a
            // transient refusal recovers with the next ping's pong, a lasting one ends the connection (the bounded
            // reconnect) instead of staying "connected" with nothing sent (same as the voice page, V246-R21)
            var sent = send(ping.buffer);
            if (pongTimer === null) {
                pongTimer = setTimeout(function () {
                    pongTimer = null;
                    if (gen === wsGen && ws) { try { ws.close(); } catch (_) { } onSocketGone(gen); }
                }, sent ? PONG_WAIT_MS : KEEPALIVE_MS + PONG_WAIT_MS);
            }
        }, KEEPALIVE_MS);
    }
    function stopKeepalive(): void {
        if (keepTimer !== null) { clearInterval(keepTimer); keepTimer = null; }
        if (pongTimer !== null) { clearTimeout(pongTimer); pongTimer = null; }
    }

    /* ---- the one reconciler: the connection follows the room, the press and the setting ---- */
    function sync(): void {
        if (suspended) {
            if (ws || joinedRoom || reconnectTimer !== null) closeSocket();
            if (tickTimer !== null) { clearInterval(tickTimer); tickTimer = null; }
            return;
        }
        var room = currentRoom();
        if ((wantSend || starting || own) && (scopeOf(room) !== sendScope || !gameLive() || !ownerCurrent())) {
            // the press was for another room or game connection, or the game connection is not live: its camera ends
            // (no restart)
            stopCamera();
            warn(tr('lmx.cam.stoppedRoom'));
        }
        // Preview hiding is independent of the room-scoped media block policy.
        syncBlockRoom(room);
        if (room && room.id !== hiddenRoom) {
            hidden.clear();
            hiddenRoom = room.id;
        }
        if (joinedRoom && !joinedCurrent()) {
            // A new game session (even in the same room), room change or
            // disconnect retires the old membership and any publication.
            var wasSending = wantSend || !!own || starting;
            stopCamera();
            closeSocket();
            if (wasSending) warn(tr('lmx.cam.stoppedRoom'));
        }
        // A changed receive choice requires a new negotiation. Rejoin using
        // the existing relay lifecycle (new peer identity, including when
        // this side is the answerer). Never retain capture across a game
        // boundary, permission cancellation or transport failure.
        if (joinedRoom && wantSend && joinedCurrent() && scopeOf(room) === sendScope &&
            joinedReceive !== receiveWanted()) {
            closeSocket(true);
        }
        if (room && gaveUp !== null && gaveUp !== room.id) gaveUp = null;
        var wanted = !blockOverflow && !!room && (wantSend || receiveWanted()) && gaveUp !== (room ? room.id : null);
        if (!wanted) {
            if (ws || joinedRoom || reconnectTimer !== null) closeSocket();
        } else if (!ws && reconnectTimer === null && room) {
            reconnects = 0;
            connect(room);
        }
        var needTick = receiveOn() || wantSend || !!own || cams.size > 0 || !!ws;
        if (needTick && tickTimer === null) tickTimer = setInterval(tick, TICK_MS);
        else if (!needTick && tickTimer !== null) { clearInterval(tickTimer); tickTimer = null; }
    }

    function tick(): void {
        mountUi();
        sync();
        refresh();
        render();
    }

    /* ---- the camera of this player ---- */
    // CAM-R06: the session a press was for is still the current one (its room and game connection, the game
    // connection live, the page not hidden). The core checks it again when the browser answers, before the track
    // reaches any connection.
    function sessionGuard(scope: string): () => boolean {
        return function () { return !blockOverflow && !suspended && gameLive() && ownerCurrent() && scope !== '' && scopeOf(currentRoom()) === scope; };
    }

    function start(): void {
        if (starting || own || suspended) return;
        if (!sendSupported) { warn(tr('lmx.cam.unsupported')); return; }
        var room = currentRoom();
        if (!room || !gameLive()) { warn(tr('lmx.cam.needServer')); return; }
        syncBlockRoom(room);
        if (blockOverflow) { warn(tr('lmx.cam.blockLimit')); return; }
        // Until secondary publication has verified remote ownership, do not
        // interpret a press on a secondary player as consent to publish P1.
        if (!host && window.multiboxPlayerEnabled) { warn(tr('lmx.cam.selectMain')); return; }
        var owner = host ? null : captureOwner();
        var scope = scopeOf(room);
        if (!ownerCurrent(owner)) { warn(tr('lmx.cam.needServer')); return; }
        // Name the supported slot and bind consent to the state BEFORE the
        // dialog. A changed profile/session must require a new deliberate press.
        if (host ? !host.consent() : typeof window.confirm !== 'function' || !window.confirm('P1: ' + tr('lmx.cam.consent'))) return;
        if (blockOverflow || starting || own || suspended || !gameLive() || scope !== scopeOf(currentRoom()) ||
            !ownerCurrent(owner) || (!host && window.multiboxPlayerEnabled)) return;
        if (gaveUp === room.id) gaveUp = null;
        sendOwner = owner;
        sendScope = scope;
        wantSend = true;
        starting = true;
        var op = ++startOp;
        render();
        void mesh.enableCamera(facing, sessionGuard(scope)).then(function (ok) {
            if (op !== startOp) return;
            starting = false;
            var track = mesh.camera.track;
            if (!sessionGuard(scope)()) {
                // granted after the room or the game connection changed (the core stopped it before any connection
                // got it): never published there
                stopCamera();
                warn(tr('lmx.cam.stoppedRoom'));
            } else if (!ok || !track) {
                wantSend = false;
                warn(tr('lmx.cam.blocked'));
            } else {
                setOwn(track);
                checkDevices();
            }
            sync();
            refresh();
            render();
        });
    }

    // Also a camera the browser is still asking for: disableCamera cancels its request (a stream granted later is
    // stopped by the capture and never reaches a sender).
    function stopCamera(): void {
        ++startOp;
        var pending = starting;
        starting = false;
        wantSend = false;
        sendScope = '';
        sendOwner = null;
        setOwn(null);
        if (mesh.cameraOn || pending) mesh.disableCamera();
    }

    function stop(): void {
        stopCamera();
        sync();
        refresh();
        render();
    }

    function toggle(): void {
        if (own || starting) stop();
        else start();
    }

    // The front and rear cameras (shown only where the device has more than one camera).
    function switchCamera(): void {
        if (!own || starting) return;
        var scope = sendScope;
        var allowed = sessionGuard(scope);
        // A rendered control may outlive its approved owner until the
        // next tick. Refuse before requesting another camera.
        if (!allowed()) { stop(); warn(tr('lmx.cam.stoppedRoom')); return; }
        facing = facing === 'user' ? 'environment' : 'user';
        starting = true;
        var op = ++startOp;
        void mesh.enableCamera(facing, allowed).then(function (ok) {
            if (op !== startOp) return;
            starting = false;
            var track = mesh.camera.track;
            if (!sessionGuard(scope)()) { stopCamera(); warn(tr('lmx.cam.stoppedRoom')); sync(); }
            else if (ok && track) setOwn(track);
            else { setOwn(null); wantSend = false; warn(tr('lmx.cam.blocked')); sync(); }
            refresh();
            render();
        });
    }

    function checkDevices(): void {
        var md = navigator.mediaDevices;
        if (!md || typeof md.enumerateDevices !== 'function') return;
        md.enumerateDevices().then(function (list) {
            var n = 0;
            for (var i = 0; i < list.length; i++) if (list[i]!.kind === 'videoinput') n++;
            multiCam = n > 1;
            rowSig = '';
            render();
        }, function () { });
    }

    /* ---- the controls: the camera button of the minimap toolbar and the camera row above the minimap ---- */
    function button(id: string, icon: string, title: string, onClick: () => void): HTMLButtonElement {
        var b = document.createElement('button');
        b.type = 'button';
        if (id) b.id = id;
        b.className = 'btn-link';
        b.title = title;
        b.setAttribute('aria-label', title);
        var i = document.createElement('i');
        i.className = 'fa ' + icon;
        i.setAttribute('aria-hidden', 'true');
        b.appendChild(i);
        b.addEventListener('click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            onClick();
            try { b.blur(); } catch (_) { }
        });
        return b;
    }

    // The camera button of the minimap toolbar (#shortcuts-hud, dom-setup.js; owner 2026-12-14), right after the
    // microphone (#VoiceBtn): a <button class="btn-link"> with an <i> like the speaker and microphone buttons (the
    // toolbar's look, ogario.v3.css). Off like the microphone off: the camera at opacity .45, crossed out (Font
    // Awesome 4 has no video-slash icon: a line over it, .lm-cam-slash); asking: .65; live: full opacity, the live colour.
    var LIVE_COLOR = '#e53935';
    var camSlash: HTMLElement | null = null;
    function mountUi(): void {
        var bar = document.getElementById('shortcuts-hud');
        if (bar && !document.getElementById('lm-cam-skin-btn')) {
            var b = button('lm-cam-skin-btn', 'fa-video-camera', tr('lmx.cam.start'), toggle);
            b.setAttribute('aria-pressed', 'false');
            b.style.position = 'relative';
            b.style.opacity = '.45';
            var slash = document.createElement('span');
            slash.className = 'lm-cam-slash';
            slash.setAttribute('aria-hidden', 'true');
            var ss = slash.style;
            ss.position = 'absolute';
            ss.left = '50%';
            ss.top = '50%';
            ss.width = '1.15em';
            ss.height = '2px';
            ss.background = 'currentColor';
            ss.transform = 'translate(-50%, -50%) rotate(-45deg)';
            ss.pointerEvents = 'none';
            b.appendChild(slash);
            camSlash = slash;
            var mic =document.getElementById('VoiceBtn');
            var next = mic && mic.parentElement === bar ? mic.nextElementSibling : null;
            bar.insertBefore(b, next || null);
        }
        var hud = document.getElementById('minimap-hud');
        if (hud && !document.getElementById('lm-cam-row')) {
            var row = document.createElement('div');
            row.id = 'lm-cam-row';
            row.className = 'hud lm-shortcut-row lm-tb-sub lm-w';
            row.style.display = 'none';
            hud.insertBefore(row, hud.firstChild);
            rowSig = '';
        }
    }

    function render(): void {
        var live = !!own || starting;
        var b = document.getElementById('lm-cam-skin-btn');
        if (b) {
            var label = tr(live ? 'lmx.cam.stop' : blockOverflow ? 'lmx.cam.blockLimit' : 'lmx.cam.start');
            b.setAttribute('aria-pressed', String(live));
            b.setAttribute('aria-busy', String(starting));
            b.setAttribute('aria-label', label);
            b.title = label;
            b.style.opacity = own ? '1' : starting ? '.65' : '.45';
            b.style.color = own ? LIVE_COLOR : '';
            if (camSlash) camSlash.style.display = live ? 'none' : '';
        }
        var row = document.getElementById('lm-cam-row');
        // The ordinary controls can both be hidden by HUD settings (and
        // phones do not show the shortcut toolbar). Keep a live-only Stop
        // control outside those hidden parents, using the same camera owner.
        var fallback = document.getElementById('lm-cam-active-stop');
        if (live && !host && document.body && !fallback) {
            var stopControl = button('lm-cam-active-stop', 'fa-video-camera', tr('lmx.cam.stop'), stop);
            var labelText = document.createElement('span');
            labelText.textContent = ' ' + tr('lmx.cam.stop');
            stopControl.appendChild(labelText);
            stopControl.style.cssText = 'position:fixed;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:10001;background:#a31e1e;color:white;border:1px solid white;border-radius:4px;padding:8px 12px;min-height:44px;pointer-events:auto;';
            document.body.appendChild(stopControl);
            fallback = stopControl;
        }
        // Check the existing controls' actual visibility only while active.
        // In the standalone userscript its own game-view toolbar is the owner.
        if (fallback) {
            fallback.setAttribute('aria-busy', String(starting));
            var visible = function (el: HTMLElement | null): boolean {
                return !!el && typeof el.getClientRects === 'function' && el.getClientRects().length > 0 &&
                    (typeof window.getComputedStyle !== 'function' || window.getComputedStyle(el).visibility === 'visible');
            };
            // The row is updated below; the live Stop row's parent is the
            // minimap HUD, so use its visibility rather than its old state.
            fallback.style.display = live && !visible(b) && !(row && visible(document.getElementById('minimap-hud'))) ? '' : 'none';
        }
        if (!row) return;
        var nicks: string[] = [];
        var seenNick = new Set<string>();
        // only teammates who send: a connected teammate without a camera has a muted track (no picture, no control)
        remoteTracks.forEach(function (publication, peer) {
            var n = peerNick(peer), t = publication.track;
            if (n && n === publication.nick && !t.muted && t.readyState === 'live' && (byNick.has(n) || hidden.has(n)) && !seenNick.has(n)) {
                seenNick.add(n);
                nicks.push(n);
            }
        });
        // Keep blocked peers present on the active roster visible in the camera bar so the user can unblock them via UI.
        var rPeers = mesh.roster ? mesh.roster.peers : null;
        var me = joinedRoom ? joinedRoom.nick : '';
        if (rPeers) {
            for (var ri = 0; ri < rPeers.length; ri++) {
                var rp = rPeers[ri]!;
                if (rp.id !== mesh.roster!.self && rp.nick && rp.nick !== me && blocked.has(rp.nick) && !seenNick.has(rp.nick)) {
                    seenNick.add(rp.nick);
                    nicks.push(rp.nick);
                }
            }
        }
        nicks.sort();
        var show = live || blockOverflow || (receiveWanted() && nicks.length > 0);
        var sig = wsGen + '|' + (blockOverflow ? 'B' : '') + (show ? '1' : '0') + '|' + (own ? 'o' : '') + (starting ? 's' : '') + (multiCam ? 'm' : '') + '|' +
            nicks.map(function (n) { return n + (blocked.has(n) ? 'B' : hidden.has(n) ? '-' : '+'); }).join('\u0001');
        if (sig === rowSig) return;
        rowSig = sig;
        row.style.display = show ? '' : 'none';
        while (row.firstChild) row.removeChild(row.firstChild);
        if (!show) return;
        if (blockOverflow) {
            var limit = document.createElement('span');
            limit.setAttribute('role', 'status');
            limit.title = tr('lmx.cam.blockLimit');
            limit.textContent = tr('lmx.cam.blockLimitStatus');
            row.appendChild(limit);
            return;
        }
        if (live) {
            var stopBtn = button('', 'fa-video-camera', tr('lmx.cam.stop'), stop);
            stopBtn.style.color = '#e53935';
            var dot = document.createElement('span');
            dot.textContent = ' ' + tr('lmx.cam.live');
            stopBtn.appendChild(dot);
            row.appendChild(stopBtn);
            if (multiCam && own) row.appendChild(button('', 'fa-refresh', tr('lmx.cam.switch'), switchCamera));
        }
        for (var i = 0; i < nicks.length; i++) {
            (function (nick: string) {
                var blk = blocked.has(nick);
                var off = hidden.has(nick);
                if (!blk) {
                    var nb = button('', off ? 'fa-eye-slash' : 'fa-eye', tr(off ? 'lmx.cam.show' : 'lmx.cam.hide', [nick]), function () {
                        if (rowSig === sig && joinedCurrent()) setHide(nick, !off);
                    });
                    var label = document.createElement('span');
                    label.textContent = ' ' + nick;
                    nb.appendChild(label);
                    if (off) nb.style.opacity = '.5';
                    row.appendChild(nb);
                }
                var bb = button('', 'fa-ban', tr(blk ? 'lmx.cam.unblockPeer' : 'lmx.cam.blockPeer', [nick]), function () {
                    if (rowSig === sig && joinedCurrent()) setBlocked(nick, !blk);
                });
                bb.setAttribute('aria-pressed', String(blk));
                if (blk) {
                    var bLabel = document.createElement('span');
                    bLabel.textContent = ' ' + nick;
                    bb.appendChild(bLabel);
                    bb.style.color = LIVE_COLOR;
                    bb.style.opacity = '.75';
                }
                row.appendChild(bb);
            })(nicks[i]!);
        }
    }

    function updateNickSet(set: Set<string>, nick: string, on: boolean): void {
        set.delete(nick);
        if (on) {
            set.add(nick);
            while (set.size > MAX_HIDDEN) set.delete(set.values().next().value as string);
        }
    }

    // A sender hidden (or shown again) in this session: at most MAX_HIDDEN nicks, the oldest forgotten first.
    function setHide(nick: string, off: boolean): void {
        updateNickSet(hidden, nick, off);
        refresh();
        render();
    }

    // Recipient-side media-level sender block: tears down the peer connection immediately and stops receiving media.
    function setBlocked(nick: string, off: boolean): void {
        var room = currentRoom();
        if (!room || !gameLive() || !nick || !nick.trim()) return;
        syncBlockRoom(room);
        if (off && !blocked.has(nick)) {
            if (blockOverflow) return;
            if (blocked.size >= MAX_BLOCKED) {
                blockOverflow = true;
                stopCamera();
                closeSocket();
                sync();
                render();
                warn(tr('lmx.cam.blockLimit'));
                return;
            }
            blocked.add(nick);
        } else if (!off) blocked.delete(nick);
        refresh();
        mesh.syncPeerPolicy();
        render();
    }

    // Called after the profile allocator commits or a main life changes.
    // The existing tick and late-permission guard are a second line of defense.
    function ownerChanged(): void {
        if (host || !(wantSend || starting || own) || ownerCurrent()) return;
        stopCamera();
        warn(tr('lmx.cam.stoppedRoom'));
        sync();
        refresh();
        render();
    }

    /* ---- the page and the setting ---- */
    function init(): void {
        mountUi();
        render();
        sync();
    }

    // pagehide: the camera ends and the reconciler stops (no tick, retry or socket); pageshow brings back only
    // receiving (the camera needs a new press)
    window.addEventListener('pagehide', function () {
        suspended = true;
        stopCamera();
        closeSocket();
        sync();
        render();
    });
    window.addEventListener('pageshow', function () {
        if (!suspended) return;
        suspended = false;
        sync();
        render();
    });
    if (window.LMEvents && typeof window.LMEvents.on === 'function') {
        window.LMEvents.on('playerDied', function (d) { if (d && d.slot === 1) ownerChanged(); });
        window.LMEvents.on('playerSpawned', function (d) { if (d && d.slot === 1) ownerChanged(); });
        window.LMEvents.on('settingsChange', function (d) {
            // CAM-R08: Video skins off (also a Battery preset) or No skins on (#270 VIS-06) ends receiving
            if (!d || (d.key !== 'videoSkins' && d.key !== 'noSkins')) return;
            // a change of either is a new choice: a room given up on is tried again
            gaveUp = null;
            refresh();
            sync();
            render();
        });
    }
    // CAM-R06: the main game connection's own lifecycle (world/ws-client.js connectStarted, ws-lifecycle.js
    // connectionClosed): a new connection or its close ends a live or pending camera at once (no restart, a new press
    // is needed). Only window.legendmod: Multibox units and their connections change nothing here. Light work only
    // (it runs inside the game's connect and close): retire the old membership here,
    // and let the existing tick join only the next live game connection.
    function onGameBoundary(d: { readonly conn: LmConnection } | undefined): void {
        if (!d || d.conn !== window.legendmod) return;
        var wasSending = wantSend || starting || !!own;
        if (wasSending) stopCamera();
        // Both sender and receiver memberships are scoped to this game
        // connection. Do not reconnect from inside the connection hook.
        if (ws || joinedRoom || reconnectTimer !== null) closeSocket();
        if (wasSending) warn(tr('lmx.cam.stoppedRoom'));
        refresh();
        render();
    }
    if (window._lmHooks && typeof window._lmHooks.on === 'function') {
        window._lmHooks.on('chatMuteChanged', function () { refresh(); render(); });
        window._lmHooks.on('connectStarted', onGameBoundary);
        window._lmHooks.on('connectionClosed', onGameBoundary);
    }

    // Cached media belongs to its session and receive policy, not to a proven remote cell owner.
    function publicationCurrent(cam: Cam): boolean {
        if (blockOverflow || cam.gone || suspended || !gameLive() || !liveWorld()) return false;
        if (cam === own) return ownerCurrent() && sendScope !== '' && sendScope === scopeOf(currentRoom());
        return receiveWanted() && joinedCurrent() && byNick.get(cam.nick) === cam &&
            remoteTracks.get(cam.peer)?.track === cam.track &&
            !hidden.has(cam.nick) && !blocked.has(cam.nick) && !chatMuted(cam.nick);
    }

    var api: LmCameraSkinsApi = {
        live: false,
        keyFor: function (cell: LmCell): string | null {
            if (!api.live || !window.defaultmapsettings || !window.defaultmapsettings.videoSkins || window.defaultmapsettings.noSkins) return null;
            if (!cell || cell.isFood || cell.isVirus || cell.isEjected) return null;
            // Practice and Replay worlds are not the live game: no live camera on their cells
            if (suspended || !liveWorld() || !gameLive()) return null;
            var slot = typeof lmMultiboxRingPlayer === 'function' ? lmMultiboxRingPlayer(cell) : (cell.isPlayerCell ? 1 : 0);
            var cam = slot === 1 ? (ownerCurrent() ? own : null) : slot === 0 && cell.targetNick ? byNick.get(cell.targetNick) : undefined;
            if (!cam || !publicationCurrent(cam)) return null;
            // CAM-R07: freshness is checked here, where the key is used (a few reads, no allocation), not only by the
            // periodic refresh: a stale, ended, muted or empty stream gives the ordinary skin at once
            return requestedCamera(cam) ? cam.key : null;
        },
        // the host's drawing (legend-voice.user.js): the element of the own camera (nick null) or of the player with
        // that nick while it has fresh frames, else null (as keyFor)
        videoFor: function (nick: string | null): HTMLVideoElement | null {
            if (!api.live || suspended || !gameLive() || !liveWorld()) return null;
            var cam = nick === null ? own : byNick.get(nick);
            if (!cam || !publicationCurrent(cam)) return null;
            return requestedCamera(cam) ? cam.video : null;
        },
        isKey: function (key: string): boolean {
            return typeof key === 'string' && key.indexOf(KEY_PREFIX) === 0;
        },
        element: function (key: string, fresh?: boolean): HTMLVideoElement | null {
            var cam = byKey.get(key);
            if (!cam || !publicationCurrent(cam)) return null;
            // Rendering/queued uploads require a current frame, without waking playback.
            if (fresh && ((!host && !receiveOn()) || !camOk(cam, Date.now()))) return null;
            return cam.video;
        },
        mediaStats: async function (): Promise<LmCameraMediaSample | null> {
            if (!joinedCurrent() || typeof mesh.sampleCameraMedia !== 'function') return null;
            var gen = wsGen, scope = joinedScope;
            var sample = await mesh.sampleCameraMedia();
            return gen === wsGen && scope === joinedScope && joinedCurrent() ? sample : null;
        },
        toggle: toggle,
        start: start,
        stop: stop,
        ownerChanged: ownerChanged,
        state: function () {
            return {
                connected: connected, sending: !!own, starting: starting, receiving: receiveWanted(),
                room: joinedRoom ? joinedRoom.id : '', gaveUp: gaveUp, peers: mesh.peers.size,
                shown: Array.from(byNick.keys()), hidden: Array.from(hidden), blocked: Array.from(blocked), blockOverflow: blockOverflow
            };
        },
        setHidden: setHide,
        setBlocked: setBlocked,
        mesh: mesh
    };
    window.LmCameraSkins = api;
    voice.cameraInit = init;

    if (document.readyState === 'complete' || document.readyState === 'interactive') init();
    else document.addEventListener('DOMContentLoaded', init);
})();
