// @ts-check
/* lm-voice-page.js — the Legend Voice adapter (#246) of the userscript LMexpress/addons/legend-voice.user.js: voice
 * rooms inside agar.io for players without Legend Mod (its speaker and microphone buttons use window._lmVoicePage; the
 * vp-* form controls below remain for a form, as the retired page had). A thin adapter of the shared core
 * LMexpress/modules/voice/voice-core.js (the same WebRTC mesh, capture and opcode 48 codecs as Legend Mod's in-game
 * voice) on its own connection to the Agile relay (server/lm-team-relay, wss://api.legendmod.ml/team-ws). It
 * joins a team room with the relay's room registration (opcode 10 nick, opcode 9 room, the codec of
 * LMexpress/engine/core/protocols/ppv7.js) and uses only opcode 48 (voice): it sends no position, no player record
 * and no chat, so Legend Mod's team lists never show it, and it ignores every other frame of the room.
 * Media runs peer to peer, or through the relay's TURN server in relay-only mode, never through the WebSocket.
 * Public rooms (no clan tag and no password) are relay-only always; private rooms are relay-only unless the user
 * ticks the direct connection box (which shows the user's IP address to the room). Microphone and camera are off
 * until pressed; leaving or closing the page stops every track.
 */

interface Window {
    /* lib/lm-voice-page.js (#246): a read-only view for the page's checks (developers/tests) */
    _lmVoicePage?: {
        mesh: InstanceType<typeof LmVoiceCoreLib.LegendVoiceMesh>;
        status: () => string;
        connected: () => boolean;
        /* #246 the userscript's buttons (legend-voice.user.js): join a room (no tag, no password) listening, leave it */
        join: (server: string, party: string, nick: string) => void;
        leave: () => void;
        /* the microphone on (the permission asked at the first press) or off; the speaker muted (deafened) or not */
        setMic: (on: boolean) => void;
        setDeafened: (on: boolean) => void;
        state: () => { inRoom: boolean; mic: boolean; deafened: boolean; status: string; error: string };
        /* one listener, called after every render (null removes it) */
        watch: (fn: (() => void) | null) => void;
        /* #246 V246-R25: the userscript retired: the room left, its listeners removed, no new connection afterwards
         * (idempotent) */
        dispose: () => void;
    };
}

(function () {
    'use strict';
    var C = window.LmVoiceCore;
    if (!C || typeof lmPpv7Codec === 'undefined' || typeof document === 'undefined') return;
    var core = C;
    var codec = lmPpv7Codec;

    var RELAY_URL = 'wss://api.legendmod.ml/team-ws';
    // The relay closes a connection that sent nothing for 75 s; a ping every 25 s keeps it, and one that gets no
    // pong within 10 s ends the connection (then the bounded reconnect below takes over).
    var KEEPALIVE_MS = 25000;
    var PONG_WAIT_MS = 10000;
    var CONNECT_TIMEOUT_MS = 10000;
    var RECONNECT_BASE_MS = 1000;
    var RECONNECT_MAX_MS = 30000;
    var MAX_RECONNECTS = 8;
    // V246-R04: the reconnect budget starts over only after a connection stayed open this long (a relay that
    // accepts and drops at once still runs out of attempts).
    var STABLE_MS = 30000;
    // A relay-only join waits this long for the relay's TURN reply ([48, 6]), then fails with a message.
    var TURN_WAIT_MS = 4000;
    // A password room sends no availability: a listen join refused because no one speaks yet is retried a few times.
    var LISTEN_RETRY_MS = 10000;
    var MAX_LISTEN_RETRIES = 6;
    var MAX_BUFFERED = 256 * 1024;
    var NICK_KEY = 'lmVoicePageNick';

    type Want = 'off' | 'listen' | 'speak';
    interface RoomSpec { server: string; tag: string; party: string; pass: string; nick: string; direct: boolean; }

    function t(key: string, vars?: unknown): string {
        var full = 'site.voice.' + key;
        if (typeof window.lmT !== 'function') return full;
        return window.lmT(full, vars);
    }
    function byId<T extends HTMLElement>(id: string): T | null {
        return document.getElementById(id) as T | null;
    }
    function inputValue(id: string): string {
        var el = byId<HTMLInputElement>(id);
        return el ? String(el.value || '').trim() : '';
    }

    var videoSupported = typeof RTCRtpSender !== 'undefined' && !!navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function';

    var ws: WebSocket | null = null;
    var wsGen = 0;
    var room: RoomSpec | null = null;
    var connected = false;
    var connectTimer: ReturnType<typeof setTimeout> | null = null;
    var reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    var reconnects = 0;
    var stableTimer: ReturnType<typeof setTimeout> | null = null;
    // V246-R08: the connection stayed up STABLE_MS (stableUp), the relay answered on it (heard: any frame, e.g. the
    // keepalive's pong) and, while voice is on, the relay confirmed the membership: only then the budget starts over.
    var stableUp = false;
    var heard = false;
    // V246-R14: a speaking membership on this connection that the relay never confirmed (the core retired it): this
    // connection starts the budget over only once a later membership is confirmed on it
    var joinFailed = false;
    var keepTimer: ReturnType<typeof setInterval> | null = null;
    var pongTimer: ReturnType<typeof setTimeout> | null = null;
    var pingSeq = 0;
    var serverTurn: LmVoiceTurnConfig | null = null;
    var turnWait: { kind: Want; timer: ReturnType<typeof setTimeout> } | null = null;
    var want: Want = 'off';
    var availability: boolean | null = null;
    var listenTimer: ReturnType<typeof setTimeout> | null = null;
    var listenRetries = 0;
    var statusKey = 'stIdle';
    // the status last shown (render) and the one listener of the userscript's buttons, called after each render
    var shownStatus = 'stIdle';
    var watcher: (() => void) | null = null;
    var lastError = '';
    var tiles = new Map<string, HTMLElement>();
    // V246-R06: one row per participant (by the relay's participant id), kept while the participant stays; only
    // what changed is written, so a slider being dragged or a focused button keeps its place
    interface PersonRow { li: HTMLElement; name: HTMLElement; mode: HTMLElement; btn: HTMLButtonElement | null; vol: HTMLInputElement | null; }
    var rows = new Map<string, PersonRow>();
    var rowOrder: string[] = [];

    core.setTextPrefix('site.voice.');

    function relayUrl(): string {
        // Local checks only: a page served from this computer may name a relay on this computer.
        var host = location.hostname;
        if (host === '127.0.0.1' || host === 'localhost') {
            var m = /[?&]relay=([^&#]+)/.exec(location.search);
            if (m && m[1]) {
                var u = decodeURIComponent(m[1]);
                if (/^wss?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/[\w\-/]*$/.test(u)) return u;
            }
        }
        return RELAY_URL;
    }

    function trusted(): boolean {
        return !!room && (room.tag.length > 0 || room.pass.length > 0);
    }
    function relayOnly(): boolean {
        return !trusted() || !(room && room.direct);
    }

    function send(buf: ArrayBuffer): boolean {
        var s = ws;
        if (!s || s.readyState !== 1 || !connected || s.bufferedAmount > MAX_BUFFERED) return false;
        try { s.send(buf); return true; } catch (_) { return false; }
    }

    // [10, nick as UTF-16LE]: the relay's nick record (shown to the voice room's roster).
    function nickFrame(nick: string): ArrayBuffer {
        var out = new Uint8Array(1 + nick.length * 2);
        var view = new DataView(out.buffer);
        out[0] = 10;
        for (var i = 0; i < nick.length; i++) view.setUint16(1 + i * 2, nick.charCodeAt(i), true);
        return out.buffer;
    }

    var mesh = new core.LegendVoiceMesh({
        getConfig: function (): RTCConfiguration {
            var cfg: LmVoiceTurnConfig = core.isActiveServerTurn(serverTurn) ? serverTurn! : { url: '', urls: [], username: '', credential: '', policy: 'relay' };
            return core.buildIceConfig(cfg, relayOnly());
        },
        sendMembership: function (mode, isRelayOnly, pass): boolean {
            if (mode === 'off') return send(core.encodeMembershipFrame('off', false, ''));
            if (!send(core.encodeMembershipFrame(mode, isRelayOnly, pass))) throw new Error(t('relayUnavailable'));
            return true;
        },
        sendSignal: function (sig): boolean {
            if (sig.epoch !== (mesh.roster ? mesh.roster.epoch : '')) return false;
            return send(core.encodeSignalFrame(sig));
        },
        isRelayOnly: relayOnly,
        isBlockedNick: function () { return false; },
        onUpdate: function () {
            if (mesh.mode !== 'off' && mesh.membershipConfirmed) { listenRetries = 0; joinFailed = false; }
            // V246-R17: a confirmed microphone ends the upgrade: the intent before the press no longer applies
            if (mesh.mode === 'speak' && mesh.membershipConfirmed) speakFrom = 'off';
            checkStable();
            turnRenewal.sync();
            render();
        },
        onError: function (msg) { showError(msg); },
        onMicEnded: function () { micOff(); },
        onListenFailed: function () {
            if (want === 'listen') scheduleListenRetry();
        },
        onSpeakFailed: speakFailed,
        speakingEnabled: function () { return true; },
        // who speaks is read per participant (mesh.peerSpeaking): two people of one nick stay apart
        onSpeaking: function () {
            renderPeople();
        },
        // #246: the camera in private rooms only (public rooms stay audio only)
        video: function () { return videoSupported && trusted(); },
        onVideo: onVideo
    });

    // V246-R03: the relay's TURN credentials renewed before they expire while voice is on (the core's renewal, as
    // in game): peers made later (a new member, a rebuilt connection) get valid ones. Bounded; told once.
    var turnRenewal = new core.VoiceTurnRenewal({
        needed: function () { return connected && mesh.mode !== 'off' && !!serverTurn && typeof serverTurn.expiresAt === 'number'; },
        expiresAt: function () { return serverTurn ? serverTurn.expiresAt : undefined; },
        request: function () { return send(core.encodeTurnRequestFrame()); },
        onGaveUp: function () { showError(t('signalFailed')); }
    });

    function showError(msg: string): void {
        lastError = msg || '';
        render();
    }
    function setStatus(key: string): void {
        statusKey = key;
        render();
    }

    /* ---- the relay connection ---- */
    function connect(): void {
        if (!room || retired) return;
        clearReconnect();
        var gen = ++wsGen;
        var s: WebSocket;
        try {
            s = new WebSocket(relayUrl());
        } catch (_) {
            onSocketGone(gen);
            return;
        }
        ws = s;
        connected = false;
        s.binaryType = 'arraybuffer';
        setStatus('stConnecting');
        connectTimer = setTimeout(function () {
            if (gen === wsGen && !connected) { try { s.close(); } catch (_) { } onSocketGone(gen); }
        }, CONNECT_TIMEOUT_MS);
        s.onopen = function () {
            if (gen !== wsGen || !room) return;
            if (connectTimer !== null) { clearTimeout(connectTimer); connectTimer = null; }
            connected = true;
            // V246-R04: a registration that cannot be sent is no connection (never shown as connected): the socket
            // is dropped and the bounded reconnect takes over. The camera is offered only in private rooms (#246:
            // public rooms stay audio only).
            if (!send(nickFrame(room.nick)) || !send(codec.write9(room.server, room.tag, '', '', room.party).buffer as ArrayBuffer) ||
                !send(core.encodeCapsFrame(videoSupported && trusted()))) {
                try { s.close(); } catch (_) { }
                onSocketGone(gen);
                return;
            }
            // V246-R04/R08: the reconnect budget starts over only once this connection has stayed up and is usable
            clearStable();
            stableTimer = setTimeout(function () {
                stableTimer = null;
                if (gen !== wsGen) return;
                stableUp = true;
                checkStable();
            }, STABLE_MS);
            startKeepalive(gen);
            setStatus('stConnected');
            // After a reconnect the voice the user had comes back: listening at once, the microphone with the
            // permission the browser already gave (it asks again only if the user withdrew it). V246-R01: this is no
            // press of the microphone, so a mute the user chose stays on.
            var resume = want;
            want = 'off';
            if (resume === 'speak') startSpeak(true);
            else if (resume === 'listen') startListen();
        };
        s.onmessage = function (ev) {
            if (gen !== wsGen || !(ev.data instanceof ArrayBuffer)) return;
            if (!heard) { heard = true; checkStable(); }
            onFrame(ev.data);
        };
        s.onclose = function () { onSocketGone(gen); };
        s.onerror = function () { /* onclose follows */ };
    }

    // V246-R08: a usable connection, not only an open socket: up STABLE_MS, the relay answered on it, and voice (when
    // on) confirmed by the relay's roster. A healthy idle connection (no voice) needs no membership. No new retries.
    // V246-R13: the voice phases kept apart (voicePhase); only these start the budget over: 'idle' (no voice wanted),
    // 'waiting' (Listen waits for a speaker: no transport failure) and 'confirmed'. 'pending' (the browser's microphone
    // permission or the relay's TURN reply still awaited) and 'unconfirmed' (a membership sent, not confirmed) wait
    // until they end (render checks again); neither starts a retry of its own. V246-R14: neither does a connection whose
    // speaking membership the relay never confirmed (joinFailed), until a membership is confirmed on it.
    // V246-R15: one phase decision for the status and the budget: a pending microphone comes first, also while a
    // confirmed listen goes on (the status shows the upgrade being asked for; listening stays meanwhile).
    function checkStable(): void {
        if (!stableUp || !heard || !connected || joinFailed) return;
        var phase = voicePhase();
        if (phase === 'pending' || phase === 'unconfirmed') return;
        reconnects = 0;
    }
    function voicePhase(): 'idle' | 'waiting' | 'pending' | 'unconfirmed' | 'confirmed' {
        if (speakPending() || turnWait) return 'pending';
        if (mesh.mode !== 'off') return mesh.membershipConfirmed ? 'confirmed' : 'unconfirmed';
        return want === 'listen' ? 'waiting' : 'idle';
    }

    function onSocketGone(gen: number): void {
        if (gen !== wsGen) return;
        ++wsGen;
        var wasConnected = connected;
        connected = false;
        ws = null;
        stopKeepalive();
        clearStable();
        if (connectTimer !== null) { clearTimeout(connectTimer); connectTimer = null; }
        clearTurnWait();
        clearListenRetry();
        serverTurn = null;
        turnRenewal.clear();
        availability = null;
        // V246-R07: the microphone action in flight ends with the connection (its late answer changes nothing); the
        // intent (want) stays for the reconnect
        endMicAction();
        mesh.reset();
        clearTiles();
        if (!room) { setStatus('stIdle'); return; }
        if (reconnects >= MAX_RECONNECTS) {
            room = null;
            want = 'off';
            showError(t('relayUnavailable'));
            setStatus('stOffline');
            return;
        }
        var delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * Math.pow(2, reconnects++));
        if (!wasConnected && reconnects === 1) delay = RECONNECT_BASE_MS;
        reconnectTimer = setTimeout(function () {
            reconnectTimer = null;
            if (room) connect();
        }, delay);
        setStatus('stReconnecting');
    }

    function clearReconnect(): void {
        if (reconnectTimer !== null) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    }
    function clearStable(): void {
        if (stableTimer !== null) { clearTimeout(stableTimer); stableTimer = null; }
        stableUp = false;
        heard = false;
        joinFailed = false;
    }

    function startKeepalive(gen: number): void {
        stopKeepalive();
        keepTimer = setInterval(function () {
            if (gen !== wsGen || !connected) { stopKeepalive(); return; }
            var ping = new Uint8Array(5);
            ping[0] = 246;
            new DataView(ping.buffer).setUint32(1, ++pingSeq >>> 0, true);
            // V246-R21: a ping the socket refuses (send buffer full, send error) arms the deadline too, one keepalive
            // later: a transient refusal recovers with the next ping's pong, a lasting one ends the connection (the
            // bounded reconnect) instead of staying "connected" with nothing sent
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

    function onFrame(buf: ArrayBuffer): void {
        if (buf.byteLength < 1) return;
        var op = new Uint8Array(buf, 0, 1)[0];
        if (op === 247) {
            if (pongTimer !== null) { clearTimeout(pongTimer); pongTimer = null; }
            return;
        }
        if (op !== 48) return;
        var ev = core.parseRelayPacket(buf);
        if (!ev) return;
        if (ev.kind === 'roster') {
            try { mesh.applyRoster(ev.roster); } catch (_) { }
            if (mesh.mode === 'off' && want !== 'off' && ev.roster.phase === 'off') want = 'off';
            render();
        } else if (ev.kind === 'availability') {
            availability = ev.active;
            if (want === 'listen' && mesh.mode === 'off' && ev.active && !turnWait) startListen();
            render();
        } else if (ev.kind === 'signal') {
            try { mesh.receive(ev.signal); } catch (_) { }
        } else if (ev.kind === 'reject') {
            onReject(ev.code);
        } else if (ev.kind === 'turn') {
            serverTurn = ev.turn;
            turnRenewal.onReply();
            var w = turnWait;
            clearTurnWait();
            // V246-R12: only for the intent that asked for it (a newer Listen, cancel or leave cleared it already)
            if (w && w.kind === 'speak' && want === 'speak') startSpeak(speakResumed);
            else if (w && w.kind === 'listen') startListen();
        }
    }

    function onReject(code: number): void {
        if (code === 3 && want === 'listen') {
            // No one speaks in this room yet: wait for a speaker (the relay's availability frame), or retry a
            // password room a few times.
            mesh.reset();
            if (room && room.pass) scheduleListenRetry();
            setStatus('stWaitSpeaker');
            return;
        }
        showError(core.rejectText(code));
        if (code === 1 || code === 2 || code === 3 || code === 6 || !mesh.membershipConfirmed) {
            clearTurnWait();
            clearListenRetry();
            endMicAction();
            mesh.reset();
            want = 'off';
        }
        render();
    }

    function scheduleListenRetry(): void {
        if (listenTimer !== null) return;
        if (listenRetries >= MAX_LISTEN_RETRIES) {
            want = 'off';
            showError(t('errInactive'));
            return;
        }
        listenRetries++;
        listenTimer = setTimeout(function () {
            listenTimer = null;
            if (want === 'listen' && mesh.mode === 'off' && connected) startListen();
        }, LISTEN_RETRY_MS);
    }
    function clearListenRetry(): void {
        if (listenTimer !== null) { clearTimeout(listenTimer); listenTimer = null; }
    }
    function clearTurnWait(): void {
        if (turnWait) { clearTimeout(turnWait.timer); turnWait = null; }
    }

    // V246-R16: a join that could not get the relay's TURN server (the request not sent, or no reply in time) ends its
    // intent, except a microphone upgrade: the listening the user had stays chosen (a confirmed listen goes on, a
    // waiting listener keeps waiting), so the next reconnect brings back listening, never the microphone.
    function turnFailed(kind: Want): void {
        want = kind === 'speak' && (mesh.mode === 'listen' || speakFrom === 'listen') ? 'listen' : 'off';
    }

    // A relay-only join needs the relay's TURN server: asked once, the join resumes on the reply.
    function turnReady(kind: Want): boolean {
        if (!relayOnly() || core.isActiveServerTurn(serverTurn)) return true;
        clearTurnWait();
        if (!send(core.encodeTurnRequestFrame())) {
            turnFailed(kind);
            showError(t('relayUnavailable'));
            return false;
        }
        var timer = setTimeout(function () {
            if (!turnWait || turnWait.timer !== timer) return;
            turnWait = null;
            turnFailed(kind);
            showError(t(trusted() ? 'needTurnRelay' : 'publicNeedsTurn'));
        }, TURN_WAIT_MS);
        turnWait = { kind: kind, timer: timer };
        render();
        return false;
    }

    /* ---- voice actions ---- */
    // resumed: the automatic return of the microphone after a reconnect (or a TURN reply), not a press: the user's
    // mute stays as it was. A press of the microphone (resumed false) turns the microphone on unmuted.
    var speakResumed = false;
    // V246-R07: one microphone action at a time. micOp names the current one: a press, a cancel, microphone off,
    // leaving or a lost relay start a new one, and the continuation of an older one changes nothing (the core stops
    // its late capture). micPending: its permission request still waits for the browser. want is the user's intent;
    // mesh.mode the media state the core confirmed.
    var micOp = 0;
    var micPending = false;
    // the intent before the press (a cancel goes back to it)
    var speakFrom: Want = 'off';
    function speakPending(): boolean {
        return micPending || (!!turnWait && turnWait.kind === 'speak');
    }
    function endMicAction(): void {
        ++micOp;
        micPending = false;
    }
    // V246-R17: speakFrom is the intent before the press, kept by the automatic resume after a reconnect (its want was
    // set aside for the new connection): an upgrade from listening (confirmed or waiting for a speaker) that a
    // reconnect interrupted still goes back to listening when it is cancelled, refused or fails. A confirmed microphone
    // has no intent before it any more (onUpdate): its failed resume ends at off (V246-R14, decided).
    function startSpeak(resumed?: boolean): void {
        if (!connected) return;
        lastError = '';
        if (want !== 'speak' && resumed !== true) speakFrom = want;
        want = 'speak';
        speakResumed = resumed === true;
        endMicAction();
        clearListenRetry();
        if (!turnReady('speak')) return;
        if (!speakResumed) mesh.setMuted(false);
        var op = micOp;
        micPending = true;
        void mesh.enableMicrophone().finally(function () {
            if (op !== micOp) return;
            micPending = false;
            // A refused microphone (or a speaking membership the core could not send) keeps a listen session (the core
            // keeps it) and ends any other. V246-R17: the listening chosen before the press comes back too (a listener
            // waiting for a speaker, or one whose session a reconnect replaced).
            if (want === 'speak' && mesh.mode !== 'speak') {
                want = mesh.mode === 'listen' || speakFrom === 'listen' ? 'listen' : 'off';
                if (want === 'listen' && mesh.mode === 'off') startListen();
            }
            render();
        });
        render();
    }

    // V246-R07: the microphone pressed again while its permission (or the relay's TURN reply) is still awaited: the
    // request is cancelled (no second one), nothing is sent, and the voice goes back to what it was before the press.
    function cancelSpeak(): void {
        supersedeMic();
        want = mesh.mode === 'listen' || speakFrom === 'listen' ? 'listen' : 'off';
        if (want === 'listen' && mesh.mode === 'off') startListen();
        render();
    }

    // V246-R14: the relay never confirmed the speaking membership (the core already retired it and shows the failure):
    // the attempt ends here, with no intent kept for a later reconnect: a listener before the press listens again, any
    // other side stays off until a new press. A confirmed microphone that a reconnect brings back is unaffected.
    function speakFailed(): void {
        if (want !== 'speak') return;
        joinFailed = true;
        endMicAction();
        want = speakFrom === 'listen' ? 'listen' : 'off';
        if (want === 'listen') startListen();
    }

    function pressMic(): void {
        if (mesh.mode === 'speak') micOff();
        else if (speakPending()) cancelSpeak();
        else startSpeak();
    }

    // V246-R12: a newer choice ends the pending microphone action (its permission request, its TURN wait): the late
    // grant is stopped by the core's capture generation and the late TURN reply finds no speak wait.
    function supersedeMic(): void {
        endMicAction();
        if (turnWait && turnWait.kind === 'speak') clearTurnWait();
        mesh.cancelMicrophone();
    }

    // V246-R20: a press of Listen is a new explicit choice: its join gets the whole retry budget again. The automatic
    // entries (a reconnect, a TURN reply, the retry timer, a returning speaker) call startListen and keep the count.
    function pressListen(): void {
        listenRetries = 0;
        startListen();
    }

    function startListen(): void {
        if (!connected) return;
        // V246-R12: Listen is the latest choice before any readiness or availability branch below returns
        if (speakPending()) supersedeMic();
        want = 'listen';
        if (mesh.mode === 'speak') {
            mesh.listen();
            return;
        }
        if (mesh.mode === 'listen') return;
        if (availability === false && !(room && room.pass)) {
            setStatus('stWaitSpeaker');
            return;
        }
        if (!turnReady('listen')) return;
        mesh.listen();
    }

    function micOff(): void {
        endMicAction();
        want = 'listen';
        if (mesh.mode !== 'off') mesh.listen();
        render();
    }

    function leaveVoice(): void {
        endMicAction();
        want = 'off';
        clearTurnWait();
        clearListenRetry();
        if (mesh.mode !== 'off') mesh.leave();
        else mesh.reset();
        clearTiles();
        render();
    }

    // given: the room of the userscript's buttons (legend-voice.user.js, window._lmVoicePage.join): no clan tag, no
    // password, listening at once; else the room of the form's fields
    function joinRoom(given?: { server: string; party: string; nick: string }): void {
        var server = (given ? String(given.server || '').trim() : inputValue('vp-server')).slice(0, 120);
        var nick = (given ? String(given.nick || '').trim() : inputValue('vp-nick')).slice(0, 24);
        if (!server) { showError(t('needRoom')); return; }
        if (!nick) { showError(t('needNick')); return; }
        var directBox = given ? null : byId<HTMLInputElement>('vp-direct');
        var spec: RoomSpec = {
            server: server,
            tag: given ? '' : inputValue('vp-tag').slice(0, 16),
            party: (given ? String(given.party || '').trim() : inputValue('vp-party')).slice(0, 16),
            pass: given ? '' : inputValue('vp-pass').slice(0, 64),
            nick: nick,
            direct: !!(directBox && directBox.checked)
        };
        if (spec.direct && !spec.tag && !spec.pass) spec.direct = false;
        try { localStorage.setItem(NICK_KEY, nick); } catch (_) { }
        leaveRoom(true);
        room = spec;
        mesh.passphrase = spec.pass;
        reconnects = 0;
        lastError = '';
        // #246 userscript (legend-voice.user.js): its form listens as soon as the room is joined (the connection's
        // open resumes this intent); the page waits for Listen. The microphone stays off until pressed in both.
        var formEl = byId<HTMLFormElement>('vp-form');
        want = given || (formEl && formEl.getAttribute('data-listen-on-join') !== null) ? 'listen' : 'off';
        connect();
    }

    // V246-R20: the listen retry budget belongs to the room session: leaving the room (also before an explicit join of
    // another one) gives the next session the whole budget
    function leaveRoom(quiet?: boolean): void {
        leaveVoice();
        room = null;
        listenRetries = 0;
        clearReconnect();
        ++wsGen;
        var s = ws;
        ws = null;
        connected = false;
        stopKeepalive();
        clearStable();
        if (connectTimer !== null) { clearTimeout(connectTimer); connectTimer = null; }
        serverTurn = null;
        turnRenewal.clear();
        availability = null;
        if (s) { try { s.close(); } catch (_) { } }
        if (!quiet) setStatus('stIdle');
    }

    /* ---- camera tiles ---- */
    function clearTiles(): void {
        tiles.forEach(function (el) { el.remove(); });
        tiles.clear();
        var local = byId<HTMLVideoElement>('vp-local-video');
        if (local) local.srcObject = null;
    }

    function onVideo(peerId: string, track: MediaStreamTrack | null): void {
        var old = tiles.get(peerId);
        if (old) { old.remove(); tiles.delete(peerId); }
        var grid = byId('vp-videos');
        if (!track || !grid) { render(); return; }
        var fig = document.createElement('figure');
        fig.className = 'vp-tile';
        var video = document.createElement('video');
        video.autoplay = true;
        video.muted = true;
        video.setAttribute('playsinline', '');
        video.srcObject = new MediaStream([track]);
        var cap = document.createElement('figcaption');
        cap.textContent = nickOf(peerId);
        fig.append(video, cap);
        var setOff = function (): void { fig.classList.toggle('vp-off', track.muted || track.readyState !== 'live'); };
        track.onmute = setOff;
        track.onunmute = setOff;
        track.onended = setOff;
        setOff();
        grid.append(fig);
        tiles.set(peerId, fig);
        void video.play().catch(function () { });
        render();
    }

    function nickOf(id: string): string {
        var r = mesh.roster;
        if (r) for (var i = 0; i < r.peers.length; i++) if (r.peers[i]!.id === id) return r.peers[i]!.nick;
        return '';
    }

    function toggleCamera(): void {
        // V246-R02: pressed again while the browser still asks for the permission: cancelled (no second request)
        if (mesh.cameraOn || mesh.cameraStarting) { mesh.disableCamera(); return; }
        if (!cameraAllowed()) return;
        void mesh.enableCamera().then(function () { render(); });
        render();
    }
    function cameraAllowed(): boolean {
        return mesh.mode !== 'off' && mesh.cameraAllowed();
    }

    /* ---- invitations ---- */
    function b64url(s: string): string {
        var bytes = core.utf8Encode(s);
        var bin = '';
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
        return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function unb64url(s: string): string {
        var bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return core.utf8Decode(bytes);
    }
    // The invitation names the room (relay room, clan tag, party code), never the password or the nick.
    function inviteUrl(): string {
        if (!room) return '';
        var data = JSON.stringify({ s: room.server, t: room.tag, p: room.party });
        return location.origin + location.pathname + '#join=' + b64url(data);
    }
    function readInvite(): void {
        var m = /#join=([\w-]{1,700})$/.exec(location.hash || '');
        if (!m || !m[1]) return;
        try {
            var obj = JSON.parse(unb64url(m[1])) as { s?: unknown; t?: unknown; p?: unknown };
            var set = function (id: string, v: unknown, max: number): void {
                var el = byId<HTMLInputElement>(id);
                if (el && typeof v === 'string') el.value = v.slice(0, max);
            };
            set('vp-server', obj.s, 120);
            set('vp-tag', obj.t, 16);
            set('vp-party', obj.p, 16);
        } catch (_) { }
        try { history.replaceState(null, '', location.pathname + location.search); } catch (_) { }
    }
    function copyInvite(): void {
        var url = inviteUrl();
        var out = byId<HTMLInputElement>('vp-invite-url');
        if (out) { out.value = url; out.select(); }
        if (url && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            void navigator.clipboard.writeText(url).then(function () { setStatusNote(t('copied')); }, function () { });
        }
    }
    function setStatusNote(text: string): void {
        var el = byId('vp-note');
        if (el) el.textContent = text;
    }

    /* ---- rendering ---- */
    function setText(id: string, text: string): void {
        var el = byId(id);
        if (el && el.textContent !== text) el.textContent = text;
    }
    function setDisabled(id: string, off: boolean): void {
        var el = byId<HTMLButtonElement>(id);
        if (el) el.disabled = off;
    }
    function setPressed(id: string, on: boolean, labelKey: string): void {
        var el = byId<HTMLButtonElement>(id);
        if (!el) return;
        el.setAttribute('aria-pressed', String(on));
        var label = t(labelKey);
        if (el.textContent !== label) el.textContent = label;
    }

    function render(): void {
        // V246-R13: every change of the voice phase renders: a pending action that ended is judged here
        checkStable();
        var inRoom = !!room;
        var key = statusKey;
        if (connected) {
            // V246-R13/R15: the status follows the same phase as the budget (checkStable); a pending microphone (the
            // browser still asks, or the TURN reply is awaited) shows first, also over a confirmed listen
            var phase = voicePhase();
            if (phase === 'pending') key = turnWait ? 'stTurn' : 'stMicAsk';
            else if (phase === 'confirmed') key = mesh.mode === 'speak' ? 'stSpeaking' : 'stListening';
            else if (phase === 'unconfirmed') key = 'stJoining';
            else if (phase === 'waiting') key = 'stWaitSpeaker';
            else key = 'stConnected';
        }
        shownStatus = key;
        setText('vp-status', t(key));
        setText('vp-error', lastError);
        setText('vp-privacy', inRoom ? t(trusted() ? (relayOnly() ? 'privateRelay' : 'privateDirect') : 'publicRelay') : '');
        var form = byId<HTMLFieldSetElement>('vp-room');
        if (form) form.disabled = inRoom;
        setDisabled('vp-join', inRoom);
        setDisabled('vp-leave-room', !inRoom);
        var voiceOn = mesh.mode !== 'off';
        setDisabled('vp-listen', !connected || mesh.mode === 'listen');
        setDisabled('vp-mic', !connected);
        // V246-R07: pressed while the microphone is on or still being asked for (a press then cancels it)
        var micBusy = mesh.mode === 'speak' || speakPending();
        setPressed('vp-mic', micBusy, micBusy ? 'micOff' : 'micOn');
        setDisabled('vp-mute', mesh.mode !== 'speak');
        setPressed('vp-mute', mesh.txState.muted, mesh.txState.muted ? 'unmuteSelf' : 'muteSelf');
        setDisabled('vp-deafen', !voiceOn);
        setPressed('vp-deafen', mesh.deafened, mesh.deafened ? 'undeafen' : 'deafen');
        var camBusy = mesh.cameraOn || mesh.cameraStarting;
        setDisabled('vp-cam', !camBusy && !cameraAllowed());
        setPressed('vp-cam', camBusy, camBusy ? 'camOff' : 'camOn');
        setText('vp-cam-note', !videoSupported ? t('camUnsupported') : inRoom && !trusted() ? t('camPrivateOnly') :
            voiceOn && !mesh.cameraAllowed() ? t('camLimit', [core.MAX_CAMERA_PARTICIPANTS]) : '');
        setDisabled('vp-leave-voice', !voiceOn && want === 'off');
        setDisabled('vp-invite', !inRoom);
        var unlock = byId<HTMLButtonElement>('vp-unlock');
        if (unlock) unlock.disabled = !mesh.playbackBlocked;
        var local = byId<HTMLVideoElement>('vp-local-video');
        if (local) {
            var stream = mesh.camera.currentStream;
            if (local.srcObject !== stream) local.srcObject = stream;
            var fig = local.parentElement;
            if (fig) fig.classList.toggle('vp-off', !stream);
        }
        renderPeople();
        if (watcher) { try { watcher(); } catch (_) { } }
    }

    function renderPeople(): void {
        var list = byId('vp-people');
        if (!list) return;
        var r = mesh.roster;
        var peers = r && mesh.mode !== 'off' ? r.peers : [];
        setText('vp-count', String(peers.length));
        var order: string[] = [];
        var seen = new Set<string>();
        var remade = false;
        for (var i = 0; i < peers.length; i++) {
            var info = peers[i]!;
            if (seen.has(info.id)) continue;
            seen.add(info.id);
            order.push(info.id);
            var self = !!r && info.id === r.self;
            var row = rows.get(info.id);
            // a participant's row is kept by its id; it is made again only when it becomes or stops being this side
            if (row && (row.btn === null) !== self) { row.li.remove(); rows.delete(info.id); row = undefined; }
            if (!row) {
                remade = true;
                var li = document.createElement('li');
                var name = document.createElement('span');
                name.className = 'vp-nick';
                var mode = document.createElement('span');
                mode.className = 'vp-mode';
                li.append(name, mode);
                var btn: HTMLButtonElement | null = null, vol: HTMLInputElement | null = null;
                if (!self) {
                    btn = document.createElement('button');
                    btn.type = 'button';
                    btn.setAttribute('data-peer', info.id);
                    btn.className = 'vp-peer-mute';
                    vol = document.createElement('input');
                    vol.type = 'range';
                    vol.min = '0';
                    vol.max = '100';
                    vol.setAttribute('aria-label', t('volume'));
                    vol.setAttribute('data-peer', info.id);
                    vol.className = 'vp-peer-volume';
                    li.append(btn, vol);
                }
                row = { li: li, name: name, mode: mode, btn: btn, vol: vol };
                rows.set(info.id, row);
            }
            var nameText = info.nick || '?';
            if (row.name.textContent !== nameText) row.name.textContent = nameText;
            var modeText = (self ? t('you') + ' · ' : '') + t(info.mode === 'speak' ? 'modeSpeak' : 'modeListen') +
                (info.video ? ' · ' + t('modeCamera') : '');
            if (row.mode.textContent !== modeText) row.mode.textContent = modeText;
            row.li.classList.toggle('vp-speaking', !self && mesh.peerSpeaking(info.id));
            if (row.btn && row.vol) {
                var pref = mesh.peerPrefs.get(info.id);
                var muted = !!(pref && pref.muted);
                var btnText = t(muted ? 'unmutePeer' : 'mutePeer');
                if (row.btn.textContent !== btnText) row.btn.textContent = btnText;
                if (row.btn.getAttribute('aria-pressed') !== String(muted)) row.btn.setAttribute('aria-pressed', String(muted));
                // the slider being moved is left alone (its own value is the newest)
                var volText = String(Math.round((pref ? pref.volume : 1) * 100));
                if (row.vol.value !== volText && document.activeElement !== row.vol) row.vol.value = volText;
            }
        }
        rows.forEach(function (gone, id) {
            if (!seen.has(id)) { gone.li.remove(); rows.delete(id); remade = true; }
        });
        // V246-R09: the list is reconciled in place when the participants or their order changed: a row that left is
        // removed, a new one inserted, and only a row out of place is moved; a surviving row in place is never taken
        // out (its focused button or slider being dragged stays), and a moved focused control gets its focus back.
        if (remade || order.join('\n') !== rowOrder.join('\n')) {
            var active = document.activeElement as HTMLElement | null;
            var moved = false;
            for (var k = 0; k < order.length; k++) {
                var rowLi = rows.get(order[k]!)!.li;
                var at = list.children[k] || null;
                if (at !== rowLi) { list.insertBefore(rowLi, at); moved = true; }
            }
            while (list.children.length > order.length) list.removeChild(list.children[order.length]!);
            if (moved && active && document.activeElement !== active && typeof active.focus === 'function' &&
                typeof list.contains === 'function' && list.contains(active)) {
                try { active.focus(); } catch (_) { }
            }
            rowOrder = order;
        }
        tiles.forEach(function (fig, id) {
            var cap = fig.querySelector('figcaption');
            var n = nickOf(id);
            if (cap && cap.textContent !== n) cap.textContent = n;
        });
    }

    /* ---- page wiring ---- */
    function bind(id: string, fn: () => void): void {
        var el = byId(id);
        if (el) el.addEventListener('click', function (ev) { ev.preventDefault(); fn(); });
    }

    // V246-R25: set once the embedded panel is retired (dispose): nothing connects again
    var retired = false;

    function init(): void {
        var formEl = byId<HTMLFormElement>('vp-form');
        // V246-R25: neither a form nor the userscript's buttons (data-vp-embedded; removed before this script ran):
        // nothing is set up
        if (!formEl && !document.querySelector('[data-vp-embedded]')) return;
        // V246-R26: an embedded form (data-embedded) leaves the game page's address alone; invitations are the form's
        if (formEl && formEl.getAttribute('data-embedded') === null) readInvite();
        try {
            var saved = localStorage.getItem(NICK_KEY);
            var nickEl = byId<HTMLInputElement>('vp-nick');
            if (saved && nickEl && !nickEl.value) nickEl.value = saved.slice(0, 24);
        } catch (_) { }
        if (formEl) formEl.addEventListener('submit', function (ev) { ev.preventDefault(); if (!retired) joinRoom(); });
        bind('vp-leave-room', function () { leaveRoom(); });
        bind('vp-listen', pressListen);
        bind('vp-mic', pressMic);
        bind('vp-mute', function () { mesh.setMuted(!mesh.txState.muted); });
        bind('vp-deafen', function () { mesh.setDeafened(!mesh.deafened); });
        bind('vp-cam', toggleCamera);
        bind('vp-leave-voice', leaveVoice);
        bind('vp-invite', copyInvite);
        bind('vp-unlock', function () { mesh.retryPlayback(); });
        // the speaker volume of everyone (the userscript's panel has it; the page has one per person)
        var speaker = byId<HTMLInputElement>('vp-volume');
        if (speaker) {
            var setSpeaker = function (): void { mesh.setOutputVolume(Number(speaker!.value) / 100); };
            speaker.addEventListener('input', setSpeaker);
            setSpeaker();
        }
        var people = byId('vp-people');
        if (people) {
            people.addEventListener('click', function (ev) {
                var target = ev.target as HTMLElement | null;
                var id = target && target.classList.contains('vp-peer-mute') ? target.getAttribute('data-peer') : null;
                if (!id) return;
                var pref = mesh.peerPrefs.get(id);
                mesh.setPeerMuted(id, !(pref && pref.muted));
            });
            people.addEventListener('input', function (ev) {
                var target = ev.target as HTMLInputElement | null;
                var id = target && target.classList.contains('vp-peer-volume') ? target.getAttribute('data-peer') : null;
                if (id && target) mesh.setPeerVolume(id, Number(target.value) / 100);
            });
        }
        var onPointer = function (): void { if (mesh.playbackBlocked) mesh.retryPlayback(); };
        document.addEventListener('pointerdown', onPointer);
        // Closing the page ends the voice membership and stops the microphone and the camera at once. V246-R19: the
        // controls and the status show the room left (a page kept in the back-forward cache comes back that way); a
        // restored page shows it again without the old error, and joins or captures nothing by itself.
        var onHide = function (): void { leaveRoom(); };
        var onShow = function (ev: PageTransitionEvent): void {
            if (!ev.persisted) return;
            lastError = '';
            leaveRoom();
        };
        window.addEventListener('pagehide', onHide);
        window.addEventListener('pageshow', onShow);
        window._lmVoicePage = {
            mesh: mesh,
            status: function () { return statusKey; },
            connected: function () { return connected; },
            /* #246 the userscript's two buttons (legend-voice.user.js): the room joined listening, the microphone and
             * the speaker set, read and watched without a form */
            join: function (server: string, party: string, nick: string) {
                if (!retired) joinRoom({ server: server, party: party, nick: nick });
            },
            leave: function () { leaveRoom(); },
            setMic: function (on: boolean) {
                if (retired) return;
                if (on) {
                    if (mesh.mode === 'speak' || speakPending() || want === 'speak') return;
                    if (connected) startSpeak();
                    // still connecting: the microphone starts with the connection (the reconnect resume of onopen)
                    else if (room) { speakFrom = want; want = 'speak'; render(); }
                } else if (speakPending()) cancelSpeak();
                else if (mesh.mode === 'speak') micOff();
                else if (want === 'speak') { want = speakFrom === 'listen' ? 'listen' : 'off'; render(); }
            },
            setDeafened: function (on: boolean) {
                if (mesh.deafened !== on) mesh.setDeafened(on);
                render();
            },
            state: function () {
                return { inRoom: !!room, mic: mesh.mode === 'speak' || want === 'speak' || speakPending(), deafened: mesh.deafened,
                    status: t(shownStatus), error: lastError };
            },
            watch: function (fn: (() => void) | null) { watcher = fn; },
            dispose: function () {
                if (retired) return;
                watcher = null;
                leaveRoom();
                retired = true;
                document.removeEventListener('pointerdown', onPointer);
                window.removeEventListener('pagehide', onHide);
                window.removeEventListener('pageshow', onShow);
            }
        };
        // the status and button texts again once the language file has arrived (a panel opened before it did)
        var i18n = window.LMi18n;
        if (i18n && typeof i18n.load === 'function') {
            try { i18n.load(i18n.lang(), render); } catch (_) { }
        }
        render();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
