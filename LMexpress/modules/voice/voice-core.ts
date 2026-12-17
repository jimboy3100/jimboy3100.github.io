// @ts-check
/* voice-core.js — the shared, game-independent Legend Voice core (#246): the WebRTC mesh, the microphone and
 * camera capture, the bounded per-peer signal queue, the speaking poll and the opcode 48 frame codecs of the
 * Agile relay (server/lm-team-relay/src/voice.rs). It reads no game state, no setting and no page element.
 * Two thin adapters use it: modules/voice/voice-room.js (Legend Mod in game: the HUD buttons, the settings,
 * the relay wrapper of standby-server.js) and lib/lm-voice-page.js (the Legend Voice userscript legend-voice.user.js inside
 * agar.io for players without Legend Mod). One engine, one signaling protocol: media runs peer to peer, or through TURN in
 * relay-only mode, and never through the WebSocket.
 */

type LmVoiceMode = 'off' | 'listen' | 'speak';
type LmVoicePhase = 'off' | 'empty' | 'suspended' | 'active';
type LmVoicePrivacyPolicy = 'direct' | 'relay';

interface LmVoicePeerInfo {
    id: string;
    mode: LmVoiceMode;
    nick: string;
    /* the peer announced camera support ([48, 7]); absent on relays and clients without it */
    video?: boolean | undefined;
}

interface LmVoiceRoster {
    epoch: string;
    revision: number;
    self: string;
    active: boolean;
    phase: LmVoicePhase;
    trusted: boolean;
    peers: LmVoicePeerInfo[];
}

interface LmVoiceSignal {
    epoch: string;
    peer: string;
    description?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
}

interface LmVoiceTurnConfig {
    url: string;
    urls?: string[] | undefined;
    username: string;
    credential: string;
    policy: LmVoicePrivacyPolicy;
    expiresAt?: number | undefined;
}

interface LmVoiceSpeaker {
    nick: string;
    since: number;
    /* #262: the sound waves of the speaker's last sample (1-3) and that sample's time (the poll's clock) */
    level: number;
    at: number;
}

/* one decoded opcode 48 frame of the relay */
type LmVoiceRelayEvent =
    | { kind: 'roster'; roster: LmVoiceRoster }
    | { kind: 'availability'; active: boolean; count: number; trusted: boolean }
    | { kind: 'signal'; signal: LmVoiceSignal }
    | { kind: 'reject'; code: number }
    | { kind: 'turn'; turn: LmVoiceTurnConfig };

/* #245: on-demand video RTP counters. Missing browser data is null, not zero.
 * Compare only the same connection and stream ID across snapshots. Bytes are
 * RTP payload counters, not total TURN wire traffic. Never expose addresses. */
interface LmCameraRtpSample {
    stream: string;
    direction: 'send' | 'receive';
    timestamp: number | null;
    bytes: number | null;
    frames: number | null;
    droppedFrames: number | null;
    relayed: boolean | null;
}
interface LmCameraMediaSample {
    peers: Array<{
        peer: string;
        connection: number;
        status: 'sampled' | 'busy' | 'unavailable' | 'retired';
        streams: LmCameraRtpSample[];
    }>;
}

interface LmVoiceMeshOptions {
    getConfig: () => RTCConfiguration;
    sendMembership: (mode: LmVoiceMode, relayOnly: boolean, passphrase: string) => boolean;
    sendSignal: (sig: LmVoiceSignal) => boolean;
    isRelayOnly: () => boolean;
    isBlockedNick: (nick: string) => boolean;
    /* Recipient-side per-peer media block: tears down the peer connection rather than muting playback. */
    isPeerBlocked?: (peer: LmVoicePeerInfo) => boolean;
    onUpdate: () => void;
    onError: (msg: string) => void;
    onMicEnded?: () => void;
    onListenFailed?: () => void;
    /* V246-R14: a speaking membership the relay did not confirm in time, already retired by the core (reset, OFF asked);
     * called before onUpdate, so the controller ends (or steps back from) the intent that asked for it */
    onSpeakFailed?: () => void;
    speakingEnabled?: () => boolean;
    onSpeaking?: (speakers: LmVoiceSpeaker[], changed: boolean) => void;
    /* the network quality sink of the speaking poll's report (Legend Mod's profiler capture); null: none */
    qualityNet?: () => LmClientNet | null;
    /* camera support of this side (#246), or a function asked for each new connection (the standalone page: private
     * rooms only): video is negotiated only with peers that announced it too */
    video?: boolean | (() => boolean);
    /* A dedicated camera adapter owns no audio, even before its first join. */
    videoOnly?: boolean;
    /* Camera-only adapter's receive policy. Ordinary voice is unchanged. */
    receiveVideo?: () => boolean;
    /* a peer's received camera track, or null when it ended or the peer left */
    onVideo?: (peerId: string, track: MediaStreamTrack | null) => void;
    /* #245: the most each camera send may use (kbit/s, frames/s) once negotiated; absent: the browser's own */
    videoMaxKbps?: number;
    videoMaxFps?: number;
}

var LmVoiceCoreLib = (function () {
    'use strict';

    var MAX_VOICE_PARTICIPANTS = 20;
    var MAX_VOICE_PASS_BYTES = 128;
    // #246: the camera is offered only while the voice room has at most this many participants.
    var MAX_CAMERA_PARTICIPANTS = 6;
    var MAX_SIGNAL_QUEUE = 64;
    var MAX_PEER_RECOVERY = 2;
    var PEER_RECOVERY_BASE_MS = 800;
    var MEMBERSHIP_CONFIRM_MS = 5000;
    var MAX_OFF_RETRIES = 3;
    var OFF_RETRY_BASE_MS = 1000;
    // A peer with no remote description after this long failed its negotiation (a lost offer or
    // answer, or an offerer still holding the connection this side rebuilt). The answerer waits
    // twice as long: the offer it needs comes from the other side's own timeout or ICE failure.
    var NEGOTIATION_TIMEOUT_MS = 15000;
    // V246-R10: after the other side answered an offered camera m-line inactive, the offerer looks again this long
    // later (the other side's roster may have come late) and rebuilds once if both may use the camera then.
    var VIDEO_RECHECK_MS = 3000;
    var DEFAULT_STUN_URL = 'stun:stun.l.google.com:19302';
    // Show who is speaking: the received audio level of each eligible speaker is sampled on one
    // bounded timer (one pass at a time). Speaking starts after the level stays at or above
    // SPEAK_LEVEL for SPEAK_ON_MS and ends SPEAK_OFF_MS after it fell below (hysteresis).
    var SPEAK_POLL_MS = 200;
    // A getStats() call that has not answered within this long counts as no sample, ends the pass
    // (the rest are sampled next time) and is not repeated for that connection until it settles,
    // so one stalled call can neither stop the indicator nor pile up requests.
    var SPEAK_STATS_TIMEOUT_MS = 1000;
    var SPEAK_LEVEL = 0.02;
    var SPEAK_ON_MS = 150;
    var SPEAK_OFF_MS = 600;
    // #262: the sound waves of a speaker (1, 2 or 3) from the smoothed received level (normalised RMS):
    // under SPEAK_WAVES2 one, under SPEAK_WAVES3 two, else three. Reversible design values (issue #262).
    var SPEAK_WAVES2 = 0.06;
    var SPEAK_WAVES3 = 0.15;
    // Server TURN credentials are renewed this long before they expire while voice is active. A renewal request
    // that is not answered within TURN_RENEW_REPLY_MS (or cannot be sent) is retried after TURN_RENEW_RETRY_MS,
    // doubled per attempt, at most TURN_RENEW_MAX_ATTEMPTS times (about 3 minutes in all, well inside the renewal
    // window); then the user is told once (VoiceTurnRenewal, for the game and the standalone page).
    var TURN_RENEW_BEFORE_MS = 600000;
    var TURN_RENEW_REPLY_MS = 8000;
    var TURN_RENEW_RETRY_MS = 20000;
    var TURN_RENEW_MAX_ATTEMPTS = 4;
    // Server credentials closer than this to their expiry are no longer used for a new connection (isActiveServerTurn).
    var TURN_USABLE_MARGIN_MS = 60000;
    // The text key prefix of the core's messages: the game's lmx.vr.*, the standalone page's own area.
    var textPrefix = 'lmx.vr.';
    // The relay's rejection codes ([48, 5, code]) and the text of each (after textPrefix).
    var REJECT_TEXT: Record<number, string> = {
        1: 'errNotJoined',
        2: 'errRoomFull',
        3: 'errInactive',
        4: 'errRate',
        5: 'errStale',
        6: 'publicNeedsTurn',
        7: 'signalFailed'
    };

    type VoiceMode = LmVoiceMode;
    type VoicePeerInfo = LmVoicePeerInfo;
    type VoiceRoster = LmVoiceRoster;
    type VoiceSignal = LmVoiceSignal;
    type TurnConfig = LmVoiceTurnConfig;
    type VoiceSpeaker = LmVoiceSpeaker;

    interface TransmissionState {
        joined: boolean;
        microphoneEnabled: boolean;
        muted: boolean;
        pushToTalk: boolean;
        keyHeld: boolean;
        inputSuppressed: boolean;
    }

    interface VoiceRoute {
        localType: string | null;
        remoteType: string | null;
        relayed: boolean | null;
        bytesSent: number;
        bytesReceived: number;
    }

    // Per peer speaking state. energy / duration: the last totalAudioEnergy / totalSamplesDuration
    // (duration < 0: no baseline yet). unsupported: the browser reports no received audio level.
    interface SpeakState {
        speaking: boolean;
        since: number;
        above: number;
        below: number;
        energy: number;
        duration: number;
        unsupported: boolean;
        /* #262: the smoothed level, the sound waves while speaking (0: not speaking) and the last sample's time */
        rms: number;
        waves: number;
        at: number;
        /* #225 3E: the counters of the last quality sample (packets lost / received, jitter-buffer delay s / emitted; -1: none) */
        qLost: number;
        qRecv: number;
        qJbd: number;
        qJbe: number;
        /* the profiler capture (net.epoch) those counters were read in (-1: none) */
        qEp: number;
    }

    interface VoiceMeshEstimate {
        participants: number;
        peerPairs: number;
        perPlayerUploadKbps: number;
        perPlayerDownloadKbps: number;
        aggregateUploadMbps: number;
    }

    function tr(code: string): string {
        var key = textPrefix + code;
        return window.lmT ? window.lmT(key) : key;
    }

    function utf8Encode(s: string): Uint8Array {
        if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
        var bin = unescape(encodeURIComponent(s));
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        return arr;
    }

    function utf8Decode(bytes: Uint8Array): string {
        if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
        var s = '';
        for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
        return decodeURIComponent(escape(s));
    }

    function shouldTransmit(s: TransmissionState): boolean {
        return s.joined && s.microphoneEnabled && !s.muted && !s.inputSuppressed && (!s.pushToTalk || s.keyHeld);
    }

    function applyTransmission(track: MediaStreamTrack | null, s: TransmissionState): void {
        if (track && track.readyState === 'live') {
            track.enabled = shouldTransmit(s);
        }
    }

    function estimateVoiceMesh(rooms: number, participants: number, kbpsPerStream = 40): VoiceMeshEstimate {
        if (Math.floor(rooms) !== rooms || rooms < 0 ||
            Math.floor(participants) !== participants || participants < 0 ||
            participants > MAX_VOICE_PARTICIPANTS || !isFinite(kbpsPerStream) || kbpsPerStream < 0) {
            throw new RangeError('Invalid voice mesh parameters');
        }
        var peers = Math.max(0, participants - 1);
        return {
            participants: rooms * participants,
            peerPairs: rooms * participants * peers / 2,
            perPlayerUploadKbps: peers * kbpsPerStream,
            perPlayerDownloadKbps: peers * kbpsPerStream,
            aggregateUploadMbps: rooms * participants * peers * kbpsPerStream / 1000
        };
    }

    async function inspectVoiceRoute(pc: RTCPeerConnection): Promise<VoiceRoute> {
        var stats = await pc.getStats();
        var localType: string | null = null;
        var remoteType: string | null = null;
        var bytesSent = 0;
        var bytesReceived = 0;
        stats.forEach(function (raw: unknown) {
            var r = raw as {
                type?: string; selectedCandidatePairId?: string;
                localCandidateId?: string; remoteCandidateId?: string;
                candidateType?: string; kind?: string; mediaType?: string;
                bytesSent?: number; bytesReceived?: number;
            };
            if (r.type === 'transport' && r.selectedCandidatePairId) {
                var pair = stats.get(r.selectedCandidatePairId) as { localCandidateId?: string; remoteCandidateId?: string } | undefined;
                var local = pair && pair.localCandidateId ? (stats.get(pair.localCandidateId) as { candidateType?: string } | undefined) : undefined;
                var remote = pair && pair.remoteCandidateId ? (stats.get(pair.remoteCandidateId) as { candidateType?: string } | undefined) : undefined;
                localType = local && local.candidateType ? local.candidateType : null;
                remoteType = remote && remote.candidateType ? remote.candidateType : null;
            }
            if (r.kind !== 'audio' && r.mediaType !== 'audio') return;
            if (r.type === 'outbound-rtp') bytesSent += r.bytesSent || 0;
            if (r.type === 'inbound-rtp') bytesReceived += r.bytesReceived || 0;
        });
        var relayed = localType === 'relay' || remoteType === 'relay' ? true : (localType && remoteType ? false : null);
        return { localType: localType, remoteType: remoteType, relayed: relayed, bytesSent: bytesSent, bytesReceived: bytesReceived };
    }

    // Settles with the report, or null on failure or after timeoutMs; marks the connection while its
    // call is unsettled.
    function statsWithin(pc: RTCPeerConnection, timeoutMs: number, pending: WeakSet<RTCPeerConnection>): Promise<RTCStatsReport | null> {
        return new Promise(function (resolve) {
            var done = false;
            var finish = function (r: RTCStatsReport | null): void {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(r);
            };
            var timer = setTimeout(function () { finish(null); }, timeoutMs);
            if (timer && typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
                (timer as unknown as { unref: () => void }).unref();
            }
            pending.add(pc);
            var call: Promise<RTCStatsReport>;
            try { call = pc.getStats(); } catch (_) { pending.delete(pc); finish(null); return; }
            Promise.resolve(call).then(function (r) { pending.delete(pc); finish(r); },
                function () { pending.delete(pc); finish(null); });
        });
    }

    function readCameraRtp(stats: RTCStatsReport): LmCameraRtpSample[] {
        var streams: LmCameraRtpSample[] = [];
        function counter(v: unknown): number | null {
            return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
        }
        function candidateType(id: unknown): string | null {
            var c = typeof id === 'string' ? stats.get(id) : null;
            var t = c && c.candidateType;
            return t === 'relay' || t === 'host' || t === 'srflx' || t === 'prflx' ? t : null;
        }
        stats.forEach(function (r, id) {
            if (!r || (r.kind || r.mediaType) !== 'video') return;
            if (r.type !== 'outbound-rtp' && r.type !== 'inbound-rtp') return;
            var sending = r.type === 'outbound-rtp';
            var tr = typeof r.transportId === 'string' ? stats.get(r.transportId) : null;
            var pair = tr && typeof tr.selectedCandidatePairId === 'string' ? stats.get(tr.selectedCandidatePairId) : null;
            var local = candidateType(pair && pair.localCandidateId);
            var remote = candidateType(pair && pair.remoteCandidateId);
            streams.push({
                stream: id, direction: sending ? 'send' : 'receive',
                timestamp: counter(r.timestamp),
                bytes: counter(sending ? r.bytesSent : r.bytesReceived),
                frames: counter(sending ? r.framesEncoded : r.framesDecoded),
                droppedFrames: sending ? null : counter(r.framesDropped),
                relayed: local === 'relay' || remote === 'relay' ? true : local && remote ? false : null
            });
        });
        return streams;
    }

    function newSpeakState(): SpeakState {
        return { speaking: false, since: 0, above: 0, below: 0, energy: 0, duration: -1, unsupported: false, rms: 0, waves: 0, at: 0, qLost: -1, qRecv: -1, qJbd: -1, qJbe: -1, qEp: -1 };
    }

    function clearSpeaking(st: SpeakState): void {
        st.speaking = false;
        st.since = 0;
        st.above = 0;
        st.below = 0;
        st.rms = 0;
        st.waves = 0;
    }

    // The received audio level (0..1) of a stats report, from the level only, never from content:
    // the RMS since the previous sample (totalAudioEnergy / totalSamplesDuration deltas), else the
    // latest audioLevel. 0 while no audio is received yet; null when the browser reports neither.
    function readInboundLevel(stats: RTCStatsReport, st: SpeakState): number | null {
        var found = false;
        var level: number | null = null;
        stats.forEach(function (raw: unknown) {
            var r = raw as { type?: string; kind?: string; mediaType?: string; audioLevel?: number; totalAudioEnergy?: number; totalSamplesDuration?: number };
            if (found || r.type !== 'inbound-rtp' || (r.kind !== 'audio' && r.mediaType !== 'audio')) return;
            found = true;
            var e = r.totalAudioEnergy, d = r.totalSamplesDuration;
            if (typeof e === 'number' && typeof d === 'number' && isFinite(e) && isFinite(d)) {
                var dd = d - st.duration;
                if (st.duration >= 0 && dd > 0) level = Math.sqrt(Math.max(0, e - st.energy) / dd);
                else level = typeof r.audioLevel === 'number' && isFinite(r.audioLevel) ? r.audioLevel : 0;
                st.energy = e;
                st.duration = d;
            } else if (typeof r.audioLevel === 'number' && isFinite(r.audioLevel)) {
                level = r.audioLevel;
            }
        });
        return found ? level : 0;
    }

    // #225 3E: the network quality of one peer from the stats report the speaking poll already has (no other getStats
    // call): inbound audio jitter, the selected candidate pair's round trip, the lost / received packets and the
    // jitter-buffer delay per emitted sample since this peer's last sample. Numbers only, into Legend Mod's role timing
    // as one anonymous aggregate: no peer id, address, SDP or audio.
    function readVoiceQuality(stats: RTCStatsReport, st: SpeakState, net: LmClientNet): void {
        var jit = -1, rt = -1, lost = -1, rcv = -1, jbd = -1, jbe = -1, seen = false;
        var num = function (v: unknown): number { return typeof v === 'number' && isFinite(v) && v >= 0 ? v : -1; };
        stats.forEach(function (raw: unknown) {
            var r = raw as { type?: string; kind?: string; mediaType?: string; jitter?: number; packetsLost?: number; packetsReceived?: number;
                jitterBufferDelay?: number; jitterBufferEmittedCount?: number; nominated?: boolean; state?: string; currentRoundTripTime?: number };
            if (r.type === 'inbound-rtp' && (r.kind === 'audio' || r.mediaType === 'audio') && !seen) {
                seen = true;
                jit = num(r.jitter) >= 0 ? (r.jitter as number) * 1000 : -1;
                lost = num(r.packetsLost); rcv = num(r.packetsReceived); jbd = num(r.jitterBufferDelay); jbe = num(r.jitterBufferEmittedCount);
            } else if (r.type === 'candidate-pair' && r.nominated === true && r.state === 'succeeded' && num(r.currentRoundTripTime) >= 0) {
                rt = (r.currentRoundTripTime as number) * 1000;
            }
        });
        if (!seen) { net.voiceNone(); return; }
        /* #225 review: a new capture, or counters that went back (the inbound stream replaced, its counters reset), only set
         * the baseline: no delta from another capture or another stream; a lost count corrected down adds nothing */
        var fresh = st.qEp !== net.epoch || (rcv >= 0 && st.qRecv >= 0 && rcv < st.qRecv) || (jbe >= 0 && st.qJbe >= 0 && jbe < st.qJbe) || (jbd >= 0 && st.qJbd >= 0 && jbd < st.qJbd);
        var dl = !fresh && lost >= 0 && st.qLost >= 0 && lost > st.qLost ? lost - st.qLost : 0, dr = !fresh && rcv >= 0 && st.qRecv >= 0 ? rcv - st.qRecv : 0;
        var jb = !fresh && jbd >= 0 && st.qJbd >= 0 && jbe > st.qJbe && st.qJbe >= 0 ? (jbd - st.qJbd) / (jbe - st.qJbe) * 1000 : -1;
        st.qLost = lost; st.qRecv = rcv; st.qJbd = jbd; st.qJbe = jbe; st.qEp = net.epoch;
        net.voice(jit, rt, dl, dr, jb);
    }

    // One hysteresis step at time now; true when the speaking state changed. #262: the waves follow the
    // smoothed level (the mean of this sample and the last) while it is at or above SPEAK_LEVEL; a short gap
    // keeps them (no flicker) and the end of speaking clears them.
    function stepSpeaking(st: SpeakState, level: number, now: number): boolean {
        var was = st.speaking;
        if (!(level >= 0) || !isFinite(level)) level = 0;
        st.rms = (st.rms + level) / 2;
        st.at = now;
        if (level >= SPEAK_LEVEL) {
            st.below = 0;
            if (!st.above) st.above = now;
            if (!st.speaking && now - st.above >= SPEAK_ON_MS) {
                st.speaking = true;
                st.since = now;
            }
        } else {
            st.above = 0;
            if (st.speaking) {
                if (!st.below) st.below = now;
                if (now - st.below >= SPEAK_OFF_MS) clearSpeaking(st);
            }
        }
        if (!st.speaking) st.waves = 0;
        else if (level >= SPEAK_LEVEL || !st.waves) st.waves = speakWaves(st.rms);
        return was !== st.speaking;
    }

    // #262: the sound waves (1-3) of a smoothed level while speaking
    function speakWaves(rms: number): number {
        return rms >= SPEAK_WAVES3 ? 3 : rms >= SPEAK_WAVES2 ? 2 : 1;
    }

    // One capture of the microphone (kind 'audio', the default) or the camera (#246, kind 'video'). Off until
    // open(); a later open or close supersedes an open in flight, whose late tracks are stopped at once; close
    // stops every track immediately.
    class VoiceCapture {
        private generation = 0;
        private stream: MediaStream | null = null;
        private readonly kind: 'audio' | 'video';

        constructor(kind?: 'audio' | 'video') {
            this.kind = kind === 'video' ? 'video' : 'audio';
        }

        get track(): MediaStreamTrack | null {
            if (!this.stream) return null;
            return (this.kind === 'video' ? this.stream.getVideoTracks()[0] : this.stream.getAudioTracks()[0]) || null;
        }

        get currentStream(): MediaStream | null {
            return this.stream;
        }

        // facing (#245, a camera only): the front ('user') or rear ('environment') camera, where the device has both.
        async open(onTrackEnded: () => void, facing?: 'user' | 'environment'): Promise<MediaStreamTrack | null> {
            var gen = ++this.generation;
            this.releaseStream();
            var video = this.kind === 'video';
            if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
                throw new Error(tr(video ? 'camUnsupported' : 'micUnsupported'));
            }
            var videoWant: MediaTrackConstraints = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 20 } };
            if (video && facing) videoWant.facingMode = { ideal: facing };
            var mediaOrigin = typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.asyncOrigin === 'function'
                ? window.lmDiag.asyncOrigin('voice-core', 'mediaAcquire')
                : null;
            var stream: MediaStream;
            try {
                stream = await navigator.mediaDevices.getUserMedia(video ? {
                    audio: false,
                    video: videoWant
                } : {
                    video: false,
                    audio: {
                        channelCount: { ideal: 1 },
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true
                    }
                });
            } catch (err) {
                // V246-R07: a request superseded meanwhile (closed or opened again) reports nothing, its refusal either
                if (gen !== this.generation) return null;
                /* #254: a typed diagnostic code; a refused permission is its own (expected) code */
                if (typeof window.lmDiagCode === 'function') {
                    var denied = err && (err as { name?: unknown }).name === 'NotAllowedError';
                    var eName = typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.errName === 'function' ? window.lmDiag.errName(err) : (denied ? 'NotAllowedError' : 'Error');
                    var eReason = typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.errReason === 'function' ? window.lmDiag.errReason(err) : (denied ? 'permission-denied' : 'other');
                    window.lmDiagCode(denied ? 'voice.media-denied' : 'voice.media-failed', undefined, undefined, {
                        stage: 'getUserMedia', outcome: denied ? 'denied' : 'error', obj: video ? 'video' : 'audio',
                        provider: 'webrtc', mediaKind: video ? 'video' : 'audio', errName: eName, errReason: eReason
                    }, undefined, undefined, { error: err, asyncOrigin: mediaOrigin });
                }
                throw err;
            }
            if (gen !== this.generation) {
                var staleTracks = stream.getTracks();
                for (var i = 0; i < staleTracks.length; i++) staleTracks[i]!.stop();
                return null;
            }
            var track = video ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
            if (!track || track.readyState !== 'live') {
                var badTracks = stream.getTracks();
                for (var j = 0; j < badTracks.length; j++) badTracks[j]!.stop();
                var noTrackError = new Error(tr('noLiveTrack'));
                if (typeof window.lmDiagCode === 'function') {
                    window.lmDiagCode('voice.media-failed', 'no-live-track', undefined, {
                        stage: 'getUserMedia', outcome: 'error', obj: video ? 'video' : 'audio',
                        provider: 'webrtc', mediaKind: video ? 'video' : 'audio', errName: 'Error', errReason: 'no-device'
                    }, undefined, undefined, { error: noTrackError, asyncOrigin: mediaOrigin });
                }
                throw noTrackError;
            }
            this.stream = stream;
            track.onended = () => {
                if (gen === this.generation && this.stream === stream) onTrackEnded();
            };
            return track;
        }

        close(): void {
            ++this.generation;
            this.releaseStream();
        }

        private releaseStream(): void {
            var stream = this.stream;
            this.stream = null;
            if (!stream) return;
            var tracks = stream.getTracks();
            for (var i = 0; i < tracks.length; i++) {
                tracks[i]!.onended = null;
                tracks[i]!.stop();
            }
        }
    }

    interface VoiceTurnRenewalOptions {
        // voice is active with server credentials that expire (no request while inactive)
        needed: () => boolean;
        expiresAt: () => number | undefined;
        // one TURN request ([48, 6]) on the adapter's relay connection; false: it could not be sent
        request: () => boolean;
        // the bounded attempts ran out (told once)
        onGaveUp: () => void;
    }

    // Renews server TURN credentials before they expire while voice is active, so peers created later (a new
    // member, a rebuilt peer) get valid ones. One owner per adapter: sync() arms it when voice becomes active with
    // expiring server credentials and disposes of it when voice is off; a reply (onReply) re-arms it. A request
    // that cannot be sent or gets no reply is retried a bounded number of times, then the user is told once.
    class VoiceTurnRenewal {
        private timer: ReturnType<typeof setTimeout> | null = null;
        private replyTimer: ReturnType<typeof setTimeout> | null = null;
        private attempts = 0;
        private gaveUp = false;
        private readonly opts: VoiceTurnRenewalOptions;

        constructor(opts: VoiceTurnRenewalOptions) {
            this.opts = opts;
        }

        clear(): void {
            if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
            if (this.replyTimer !== null) { clearTimeout(this.replyTimer); this.replyTimer = null; }
            this.attempts = 0;
            this.gaveUp = false;
        }

        sync(): void {
            if (!this.opts.needed()) {
                if (this.timer !== null || this.replyTimer !== null || this.attempts || this.gaveUp) this.clear();
                return;
            }
            if (this.timer === null && this.replyTimer === null && !this.gaveUp) this.arm();
        }

        // A fresh server reply ends any renewal in flight and starts the next cycle.
        onReply(): void {
            this.clear();
            this.sync();
        }

        private schedule(delay: number): void {
            if (this.timer !== null) clearTimeout(this.timer);
            var self = this;
            var rt = setTimeout(function () {
                if (self.timer !== rt) return;
                self.timer = null;
                self.renewNow();
            }, delay);
            if (rt && typeof (rt as unknown as { unref?: () => void }).unref === 'function') {
                (rt as unknown as { unref: () => void }).unref();
            }
            this.timer = rt;
        }

        private arm(): void {
            if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
            var exp = this.opts.expiresAt();
            if (typeof exp !== 'number') return;
            // V246-R11: before the credentials stop being used (isActiveServerTurn: TURN_USABLE_MARGIN_MS before their
            // expiry): at most TURN_RENEW_BEFORE_MS before that, at the latest at half the usable time left (the old 60 s
            // floor came after it for credentials with less than 2 minutes left). Credentials no longer usable (a short
            // lifetime, a skewed clock): asked again after TURN_RENEW_RETRY_MS, never in a tight loop.
            var left = exp - Date.now() - TURN_USABLE_MARGIN_MS;
            this.schedule(left > 0 ? Math.max(1000, left - Math.min(TURN_RENEW_BEFORE_MS, Math.floor(left / 2))) : TURN_RENEW_RETRY_MS);
        }

        private renewNow(): void {
            if (!this.opts.needed()) { this.clear(); return; }
            if (this.attempts >= TURN_RENEW_MAX_ATTEMPTS) {
                this.gaveUp = true;
                this.opts.onGaveUp();
                return;
            }
            var attempt = ++this.attempts;
            var self = this;
            var retry = function () { self.schedule(TURN_RENEW_RETRY_MS * Math.pow(2, attempt - 1)); };
            if (!this.opts.request()) { retry(); return; }
            var wt = setTimeout(function () {
                if (self.replyTimer !== wt) return;
                self.replyTimer = null;
                if (self.opts.needed()) retry();
                else self.clear();
            }, TURN_RENEW_REPLY_MS);
            if (wt && typeof (wt as unknown as { unref?: () => void }).unref === 'function') {
                (wt as unknown as { unref: () => void }).unref();
            }
            this.replyTimer = wt;
        }
    }

    class VoiceWorkQueue {
        private tail: Promise<void> = Promise.resolve();
        private generation = 0;
        private pending = 0;
        private readonly limit: number;

        constructor(limit = MAX_SIGNAL_QUEUE) {
            this.limit = limit;
        }

        invalidate(): void {
            ++this.generation;
            this.pending = 0;
        }

        enqueue(work: (isCurrent: () => boolean) => Promise<void>, onError: (err: unknown) => void): boolean {
            if (this.pending >= this.limit) return false;
            var gen = this.generation;
            var isCurrent = () => gen === this.generation;
            ++this.pending;
            var self = this;
            var run = async function () {
                try {
                    if (isCurrent()) await work(isCurrent);
                } catch (err) {
                    if (isCurrent()) onError(err);
                } finally {
                    if (self.pending > 0) --self.pending;
                }
            };
            this.tail = this.tail.then(run, run);
            return true;
        }
    }

    // V246-R10: whether the answer to this side's offer declined its camera m-line: the transceiver's negotiated
    // direction where the browser reports it, else the answer's video section (port 0 or a=inactive). Unknown: not
    // declined (nothing is rebuilt on a guess).
    function videoDeclined(pc: RTCPeerConnection, answer: RTCSessionDescriptionInit): boolean {
        var trs = typeof pc.getTransceivers === 'function' ? pc.getTransceivers() : [];
        for (var i = 0; i < trs.length; i++) {
            var t = trs[i]!;
            var kind = t.receiver && t.receiver.track ? t.receiver.track.kind : '';
            if (kind !== 'video') continue;
            var dir: unknown = t.currentDirection;
            if (typeof dir === 'string') return dir === 'inactive' || dir === 'stopped';
        }
        var sdp = typeof answer.sdp === 'string' ? answer.sdp : '';
        var at = sdp.search(/(^|\n)m=video /);
        if (at < 0) return false;
        var section = sdp.slice(at).replace(/^\n/, '');
        var next = section.search(/\nm=/);
        if (next >= 0) section = section.slice(0, next);
        return /^m=video 0 /.test(section) || /\na=inactive\r?(\n|$)/.test(section);
    }

    // #246: keep a camera m-line small (the relay accepts SDP up to 14 KiB): VP8 only, where the browser lets us choose.
    function preferSmallVideo(transceiver: RTCRtpTransceiver): void {
        try {
            var caps = typeof RTCRtpReceiver !== 'undefined' && typeof RTCRtpReceiver.getCapabilities === 'function' ? RTCRtpReceiver.getCapabilities('video') : null;
            if (!caps || typeof transceiver.setCodecPreferences !== 'function') return;
            var vp8 = caps.codecs.filter(function (c) { return /^video\/vp8$/i.test(c.mimeType); });
            if (vp8.length) transceiver.setCodecPreferences(vp8);
        } catch (_) { }
    }

    // #245: a camera send held to maxKbps and maxFps (each > 0 or ignored). The encodings exist only once the
    // connection negotiated; before that, and in a browser without send parameters, nothing changes.
    function capVideoSender(sender: RTCRtpSender | null, maxKbps: number, maxFps: number): void {
        if (!sender || !(maxKbps > 0 || maxFps > 0) || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') return;
        try {
            var params = sender.getParameters();
            var encs = params && params.encodings;
            if (!encs || !encs.length) return;
            var changed = false;
            for (var i = 0; i < encs.length; i++) {
                var enc = encs[i]!;
                if (maxKbps > 0 && enc.maxBitrate !== Math.round(maxKbps * 1000)) { enc.maxBitrate = Math.round(maxKbps * 1000); changed = true; }
                if (maxFps > 0 && enc.maxFramerate !== maxFps) { enc.maxFramerate = maxFps; changed = true; }
            }
            if (changed) void sender.setParameters(params).catch(function () { });
        } catch (_) { }
    }

    interface MeshPeer {
        pc: RTCPeerConnection;
        sender: RTCRtpSender | null;
        audio: HTMLAudioElement;
        pending: RTCIceCandidateInit[];
        queue: VoiceWorkQueue;
        volume: number;
        localMuted: boolean;
        nick: string;
        mode: VoiceMode;
        route: VoiceRoute | null;
        playbackBlocked: boolean;
        // Bumped by every play() attempt; only the newest one may change playbackBlocked.
        playAttempt: number;
        negotiationTimer: ReturnType<typeof setTimeout> | null;
        talk: SpeakState;
        // A candidate of this connection could not be sent and the user was told (once per connection).
        candidateWarned: boolean;
        // #246: this connection may carry the camera (both sides announced it, the room is small enough), and the
        // sender of its camera m-line once negotiated.
        videoOk: boolean;
        videoSender: RTCRtpSender | null;
        videoShown: boolean;
    }

    class LegendVoiceMesh {
        peers = new Map<string, MeshPeer>();
        roster: VoiceRoster | null = null;
        stalePreOffEpoch: string | null = null;
        capture = new VoiceCapture();
        camera = new VoiceCapture('video');
        mode: VoiceMode = 'off';
        operation = 0;
        cameraOperation = 0;
        private cameraPending: Promise<boolean> | null = null;
        private cameraPendingOp = 0;
        membershipConfirmed = false;
        // V246-R18: micAsk: the operation of the microphone request still waiting for the browser (valid while it is the
        // current operation; a cancel clears it). confirmLate: the unconfirmed listen's deadline passed while it waited
        private micAsk = 0;
        private confirmLate = false;
        deafened = false;
        passphrase = '';
        txState: TransmissionState = {
            joined: false,
            microphoneEnabled: false,
            muted: false,
            pushToTalk: false,
            keyHeld: false,
            inputSuppressed: false
        };
        peerPrefs = new Map<string, { volume: number; muted: boolean }>();
        peerRetries = new Map<string, number>();
        peerRetryTimers = new Map<string, ReturnType<typeof setTimeout>>();
        // A peer whose bounded recovery ran out: its room epoch and mode then. It is not rebuilt by
        // a later roster of the same membership (another member joining, a revision bump); it is
        // when the peer leaves, changes mode, the epoch changes or this client rejoins (closeAll).
        peerGaveUp = new Map<string, string>();
        // V246-R10: the roster revision (epoch|revision) a peer's connection was last rebuilt in for the camera m-line,
        // and the pending recheck after an inactive answer (one per peer)
        private videoRebuilt = new Map<string, string>();
        private videoRecheckTimers = new Map<string, ReturnType<typeof setTimeout>>();
        playbackBlocked = false;
        // the speaker volume of every person together (0-1), times each person's own volume (#246 userscript)
        outputVolume = 1;
        private videoFn: () => boolean;
        // A dedicated camera mesh never negotiates active audio, even when
        // communicating with older camera clients.
        private videoOnly = false;
        private receiveVideoFn: () => boolean;
        private confirmTimer: ReturnType<typeof setTimeout> | null = null;
        private offRetryTimer: ReturnType<typeof setTimeout> | null = null;
        private configFn: () => RTCConfiguration;
        private sendMembershipFn: (mode: VoiceMode, relayOnly: boolean, passphrase: string) => boolean;
        private sendSignalFn: (sig: VoiceSignal) => boolean;
        private isRelayOnlyFn: () => boolean;
        private isBlockedNickFn: (nick: string) => boolean;
        private isPeerBlockedFn: ((peer: VoicePeerInfo) => boolean) | undefined;
        private onUpdateFn: () => void;
        private onErrorFn: (msg: string) => void;
        private onMicEndedFn: (() => void) | undefined;
        // A listen join that failed (not sent or not confirmed): the controller's bounded retry.
        private onListenFailedFn: (() => void) | undefined;
        private onSpeakFailedFn: (() => void) | undefined;
        private qualityNetFn: (() => LmClientNet | null) | undefined;
        private onVideoFn: ((peerId: string, track: MediaStreamTrack | null) => void) | undefined;
        private videoMaxKbps: number;
        private videoMaxFps: number;
        // Show who is speaking (received audio level only): the nicks published last, the poll timer,
        // whether a poll pass is running, and its generation (a stop discards a pass in flight).
        speakers: VoiceSpeaker[] = [];
        speakTimer: ReturnType<typeof setTimeout> | null = null;
        private speakBusy = false;
        private speakGen = 0;
        private statsPending = new WeakSet<RTCPeerConnection>();
        private cameraSampleIds = new WeakMap<RTCPeerConnection, number>();
        private cameraSampleSeq = 0;
        private speakingEnabledFn: () => boolean;
        private onSpeakingFn: ((speakers: VoiceSpeaker[], changed: boolean) => void) | undefined;

        constructor(opts: LmVoiceMeshOptions) {
            this.configFn = opts.getConfig;
            this.sendMembershipFn = opts.sendMembership;
            this.sendSignalFn = opts.sendSignal;
            this.isRelayOnlyFn = opts.isRelayOnly;
            this.isBlockedNickFn = opts.isBlockedNick;
            this.isPeerBlockedFn = opts.isPeerBlocked;
            var update = opts.onUpdate;
            // Every peer, mode, mute and deafen change ends in onUpdate: the speaking poll follows it.
            this.onUpdateFn = () => {
                this.syncSpeaking();
                update();
            };
            this.onErrorFn = opts.onError;
            this.onMicEndedFn = opts.onMicEnded;
            this.onListenFailedFn = opts.onListenFailed;
            this.onSpeakFailedFn = opts.onSpeakFailed;
            this.speakingEnabledFn = opts.speakingEnabled || function () { return false; };
            this.onSpeakingFn = opts.onSpeaking;
            this.qualityNetFn = opts.qualityNet;
            var video = opts.video;
            this.videoFn = typeof video === 'function' ? video : function () { return video === true; };
            this.videoOnly = opts.videoOnly === true;
            this.receiveVideoFn = opts.receiveVideo || function () { return true; };
            this.onVideoFn = opts.onVideo;
            this.videoMaxKbps = typeof opts.videoMaxKbps === 'number' && opts.videoMaxKbps > 0 ? opts.videoMaxKbps : 0;
            this.videoMaxFps = typeof opts.videoMaxFps === 'number' && opts.videoMaxFps > 0 ? opts.videoMaxFps : 0;
        }

        // Whether this side may use the camera now (#246); always false for Legend Mod's in-game voice.
        get videoCapable(): boolean {
            try { return this.videoFn() === true; } catch (_) { return false; }
        }

        private videoReceiveAllowed(): boolean {
            if (!this.videoOnly) return true;
            try { return this.receiveVideoFn() === true; } catch (_) { return false; }
        }

        // A peer whose speaking can be shown: a speaker this client hears (not deafened, not muted
        // locally, not chat-muted) in a browser that reports its received audio level.
        private speakingEligible(p: MeshPeer): boolean {
            return p.mode === 'speak' && !this.deafened && !p.localMuted && !p.talk.unsupported && !this.isBlockedNickFn(p.nick);
        }

        private speakingWanted(): boolean {
            if (this.mode === 'off' || !this.roster || !this.roster.active || this.deafened || !this.speakingEnabledFn()) return false;
            var any = false;
            var self = this;
            this.peers.forEach(function (p) { if (!any && self.speakingEligible(p)) any = true; });
            return any;
        }

        // Starts or stops the poll as voice, peers, mutes and the setting change; republishes at once
        // so a peer that became muted or blocked loses its mark without waiting for the next sample.
        syncSpeaking(): void {
            if (!this.speakingWanted()) {
                this.stopSpeaking();
                return;
            }
            if (this.speakTimer === null && !this.speakBusy) this.armSpeakPoll();
            this.publishSpeakers();
        }

        private stopSpeaking(): void {
            ++this.speakGen;
            if (this.speakTimer !== null) {
                clearTimeout(this.speakTimer);
                this.speakTimer = null;
            }
            this.peers.forEach(function (p) { clearSpeaking(p.talk); });
            if (this.speakers.length) {
                this.speakers = [];
                if (this.onSpeakingFn) this.onSpeakingFn([], true);
            }
        }

        private armSpeakPoll(): void {
            var self = this;
            var timer = setTimeout(function () {
                if (self.speakTimer !== timer) return;
                self.speakTimer = null;
                if (!self.speakingWanted()) {
                    self.stopSpeaking();
                    return;
                }
                void self.pollSpeaking().then(function () {
                    if (self.speakTimer === null && !self.speakBusy && self.speakingWanted()) self.armSpeakPoll();
                });
            }, SPEAK_POLL_MS);
            if (timer && typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
                (timer as unknown as { unref: () => void }).unref();
            }
            this.speakTimer = timer;
        }

        // One sampling pass over the eligible peers, one getStats at a time; at most one pass runs and
        // each call is bounded (SPEAK_STATS_TIMEOUT_MS): a stalled call ends the pass and its
        // connection is skipped (its mark cleared) until that call settles.
        async pollSpeaking(now?: number): Promise<void> {
            if (this.speakBusy) return;
            this.speakBusy = true;
            var gen = this.speakGen;
            try {
                var entries = Array.from(this.peers.entries());
                for (var i = 0; i < entries.length; i++) {
                    var id = entries[i]![0];
                    var p = entries[i]![1];
                    if (!this.speakingEligible(p)) continue;
                    if (this.statsPending.has(p.pc)) {
                        clearSpeaking(p.talk);
                        continue;
                    }
                    var stats = await statsWithin(p.pc, SPEAK_STATS_TIMEOUT_MS, this.statsPending);
                    if (gen !== this.speakGen) return;
                    if (this.peers.get(id) !== p || !this.speakingEligible(p)) continue;
                    if (!stats && this.statsPending.has(p.pc)) {
                        clearSpeaking(p.talk);
                        break;
                    }
                    var level = stats ? readInboundLevel(stats, p.talk) : 0;
                    // #225 3E: the same report's network quality, only while the adapter's quality sink is on (Legend Mod's profiler capture)
                    var qNet: LmClientNet | null = null;
                    if (this.qualityNetFn) { try { qNet = this.qualityNetFn(); } catch (eN) { qNet = null; } }
                    if (qNet) { try { if (stats) readVoiceQuality(stats, p.talk, qNet); else qNet.voiceNone(); } catch (eQ) { } }
                    if (level === null) {
                        p.talk.unsupported = true;
                        clearSpeaking(p.talk);
                        continue;
                    }
                    stepSpeaking(p.talk, level, typeof now === 'number' ? now : Date.now());
                }
            } finally {
                this.speakBusy = false;
            }
            if (gen !== this.speakGen) return;
            if (!this.speakingWanted()) this.stopSpeaking();
            else this.publishSpeakers();
        }

        // The speaking peers whose nick is unique in the roster (self included): a repeated nick
        // cannot name one player, so it is not shown anywhere. #262: each with its own sample's waves
        // and time (a later publication does not make an old sample fresh); changed: the nicks or their
        // start only, so a new volume does not redraw the team list.
        private publishSpeakers(): void {
            var counts = new Map<string, number>();
            var rosterPeers = this.roster ? this.roster.peers : [];
            for (var i = 0; i < rosterPeers.length; i++) {
                var n = rosterPeers[i]!.nick;
                counts.set(n, (counts.get(n) || 0) + 1);
            }
            var list: VoiceSpeaker[] = [];
            var self = this;
            this.peers.forEach(function (p) {
                if (!self.speakingEligible(p)) {
                    clearSpeaking(p.talk);
                    return;
                }
                if (p.talk.speaking && p.nick && counts.get(p.nick) === 1) list.push({ nick: p.nick, since: p.talk.since, level: p.talk.waves, at: p.talk.at });
            });
            var changed = list.length !== this.speakers.length;
            for (var j = 0; !changed && j < list.length; j++) {
                if (list[j]!.nick !== this.speakers[j]!.nick || list[j]!.since !== this.speakers[j]!.since) changed = true;
            }
            this.speakers = list;
            if (this.onSpeakingFn) this.onSpeakingFn(list, changed);
        }

        async enableMicrophone(): Promise<void> {
            if (this.videoOnly) return;
            var op = ++this.operation;
            this.micAsk = op;
            var track: MediaStreamTrack | null = null;
            try {
                track = await this.capture.open(function (this: LegendVoiceMesh) {
                    if (this.mode === 'speak') {
                        if (this.onMicEndedFn) this.onMicEndedFn();
                        else this.leave();
                    }
                }.bind(this));
            } catch (err) {
                if (op === this.operation) {
                    // #229 V1: a refused microphone drops only the microphone. A listen session goes on
                    // (its peers and membership stay); an unconfirmed one keeps its bounded confirmation (V246-R18:
                    // the deadline it had, not a new one).
                    this.micAskEnded(op);
                    if (this.mode !== 'listen') this.reset();
                    this.onErrorFn(err instanceof Error ? err.message : tr('micBlocked'));
                }
                return;
            }
            if (this.micAsk === op) this.micAsk = 0;
            if (!track || op !== this.operation) return;
            this.mode = 'speak';
            this.membershipConfirmed = false;
            this.txState.joined = true;
            this.txState.microphoneEnabled = true;
            applyTransmission(track, this.txState);
            this.updateTracks();
            try {
                this.sendMembershipFn('speak', this.isRelayOnlyFn(), this.passphrase);
                this.armConfirmTimer();
            } catch (err) {
                // The server may still hold the listen membership this join was to replace.
                this.reset();
                this.requestOff(0);
                this.onErrorFn(err instanceof Error ? err.message : tr('signalFailed'));
            }
            this.onUpdateFn();
        }

        listen(): void {
            ++this.operation;
            this.clearConfirmTimer();
            this.membershipConfirmed = false;
            this.capture.close();
            this.mode = 'listen';
            this.txState.joined = true;
            this.txState.microphoneEnabled = false;
            this.txState.keyHeld = false;
            this.updateTracks();
            var failed: unknown = null;
            try {
                this.sendMembershipFn('listen', this.isRelayOnlyFn(), this.passphrase);
                this.armConfirmTimer();
            } catch (err) {
                // A failed downgrade (microphone OFF, speaker ON) must not leave the old speaking
                // membership on the server: it gets the same bounded OFF as an explicit OFF.
                this.reset();
                this.requestOff(0);
                failed = err;
            }
            this.onUpdateFn();
            if (failed === null) return;
            if (this.onListenFailedFn) this.onListenFailedFn();
            else this.onErrorFn(failed instanceof Error ? failed.message : tr('signalFailed'));
        }

        // V246-R07: a microphone permission still being asked is cancelled: the grant that comes later is stopped at
        // once by the capture (its generation) and changes nothing; the membership (listening, or none) stays as it is.
        // Nothing to do while the microphone is on (the microphone off is listen()).
        // V246-R18: an unconfirmed listen keeps the confirmation deadline it had (micAskEnded).
        cancelMicrophone(): void {
            if (this.mode === 'speak' && this.capture.track) return;
            this.capture.close();
            if (this.micAsk !== 0 && this.micAsk === this.operation) this.micAskEnded(this.micAsk);
            this.onUpdateFn();
        }

        // #245 camera skins: a membership for the camera alone, in a mesh of its own (its own relay connection and
        // room scope, never the voice room). It joins as 'speak' (the relay opens a room only for a speaker) but no
        // microphone is ever asked for. Keep the legacy audio m-line inactive
        // so older peers remain compatible without negotiating audio media.
        joinVideoOnly(): void {
            ++this.operation;
            if (!this.videoOnly) {
                this.videoOnly = true;
                this.closeAll();
            }
            this.clearConfirmTimer();
            this.membershipConfirmed = false;
            this.capture.close();
            this.mode = 'speak';
            this.txState.joined = true;
            this.txState.microphoneEnabled = false;
            this.txState.keyHeld = false;
            this.updateTracks();
            try {
                this.sendMembershipFn('speak', this.isRelayOnlyFn(), this.passphrase);
                this.armConfirmTimer();
            } catch (err) {
                this.reset();
                this.requestOff(0);
                this.onErrorFn(err instanceof Error ? err.message : tr('signalFailed'));
            }
            this.onUpdateFn();
        }

        // #246: the camera, only on a side that supports it. Off by default; on only by this explicit call (the
        // browser asks for the permission); a refusal or an ended track turns it off again, and every reset or
        // leave stops it at once. facing (#245): the front or rear camera where the device has both.
        // V246-R02: one permission request at a time (a second press while the browser asks joins it); leaving, a
        // reset, disableCamera or a room grown past the camera limit cancel it (cameraOperation), and a capture
        // that arrives when the room is no longer camera-eligible is stopped at once.
        // allowed (#245 CAM-R06): the adapter's own condition (its session still the one the press was for), checked
        // again when the browser answers, before the track reaches any connection; false: the capture is stopped.
        async enableCamera(facing?: 'user' | 'environment', allowed?: () => boolean): Promise<boolean> {
            if (!this.videoCapable) return false;
            if (this.cameraPending && this.cameraPendingOp === this.cameraOperation) return this.cameraPending;
            var op = ++this.cameraOperation;
            var run = this.openCamera(op, facing, allowed);
            this.cameraPending = run;
            this.cameraPendingOp = op;
            try {
                return await run;
            } finally {
                if (this.cameraPendingOp === op) this.cameraPending = null;
            }
        }

        private async openCamera(op: number, facing?: 'user' | 'environment', allowed?: () => boolean): Promise<boolean> {
            var track: MediaStreamTrack | null = null;
            try {
                track = await this.camera.open(function (this: LegendVoiceMesh) {
                    this.disableCamera();
                }.bind(this), facing);
            } catch (err) {
                if (op === this.cameraOperation) {
                    this.camera.close();
                    this.onErrorFn(err instanceof Error ? err.message : tr('camBlocked'));
                    this.onUpdateFn();
                }
                return false;
            }
            if (!track || op !== this.cameraOperation) return false;
            // Still allowed now that the browser answered: this side may use the camera, and a joined room is within
            // the limit (a camera before any room, as #245's camera skins open it, is checked by applyRoster later).
            var stillAllowed = true;
            if (allowed) { try { stillAllowed = allowed() === true; } catch (_) { stillAllowed = false; } }
            if (!stillAllowed || !this.videoCapable || (this.roster !== null && !this.cameraAllowed())) {
                ++this.cameraOperation;
                this.camera.close();
                this.onUpdateFn();
                return false;
            }
            this.updateVideoTracks();
            this.onUpdateFn();
            return true;
        }

        disableCamera(): void {
            ++this.cameraOperation;
            var had = !!this.camera.track;
            this.camera.close();
            if (had) this.updateVideoTracks();
            this.onUpdateFn();
        }

        get cameraOn(): boolean {
            return !!this.camera.track;
        }

        // A camera permission request still waiting for the browser (pressing the camera again cancels it).
        get cameraStarting(): boolean {
            return this.cameraPending !== null && this.cameraPendingOp === this.cameraOperation;
        }

        // V246-R06: whether this peer is speaking now (by connection, so two people of one nick stay apart).
        peerSpeaking(id: string): boolean {
            var p = this.peers.get(id);
            return !!p && p.talk.speaking && this.speakingEligible(p);
        }

        // Whether the camera may be offered in a room of this roster (its participants, self included).
        cameraAllowed(roster?: VoiceRoster | null): boolean {
            var r = roster === undefined ? this.roster : roster;
            return this.videoCapable && !!r && r.peers.length <= MAX_CAMERA_PARTICIPANTS;
        }

        setMuted(muted: boolean): void {
            this.txState.muted = muted;
            applyTransmission(this.capture.track, this.txState);
            this.onUpdateFn();
        }

        setPushToTalk(on: boolean): void {
            this.txState.pushToTalk = on;
            if (!on) {
                this.txState.keyHeld = false;
                this.txState.inputSuppressed = false;
            }
            applyTransmission(this.capture.track, this.txState);
            this.onUpdateFn();
        }

        setPttHeld(held: boolean): void {
            this.txState.keyHeld = held;
            applyTransmission(this.capture.track, this.txState);
            this.onUpdateFn();
        }

        setInputSuppressed(suppressed: boolean): void {
            this.txState.inputSuppressed = suppressed;
            if (suppressed) this.txState.keyHeld = false;
            applyTransmission(this.capture.track, this.txState);
            this.onUpdateFn();
        }

        setDeafened(deafened: boolean): void {
            this.deafened = deafened;
            var self = this;
            this.peers.forEach(function (p) { self.syncAudioOutput(p); });
            this.onUpdateFn();
        }

        setPeerVolume(id: string, value: number): void {
            if (!isFinite(value)) return;
            var vol = Math.max(0, Math.min(1, value));
            var pref = this.peerPrefs.get(id) || { volume: 1, muted: false };
            pref.volume = vol;
            this.peerPrefs.set(id, pref);
            var p = this.peers.get(id);
            if (p) {
                p.volume = vol;
                this.syncAudioOutput(p);
            }
            this.onUpdateFn();
        }

        setOutputVolume(value: number): void {
            if (!isFinite(value)) return;
            this.outputVolume = Math.max(0, Math.min(1, value));
            var self = this;
            this.peers.forEach(function (p) { self.syncAudioOutput(p); });
            this.onUpdateFn();
        }

        setPeerMuted(id: string, muted: boolean): void {
            var pref = this.peerPrefs.get(id) || { volume: 1, muted: false };
            pref.muted = muted;
            this.peerPrefs.set(id, pref);
            var p = this.peers.get(id);
            if (p) {
                p.localMuted = muted;
                this.syncAudioOutput(p);
            }
            this.onUpdateFn();
        }

        syncBlockedPeers(): void {
            var self = this;
            this.peers.forEach(function (p) { self.syncAudioOutput(p); });
            this.syncSpeaking();
        }

        retryPlayback(): void {
            this.playbackBlocked = false;
            var self = this;
            this.peers.forEach(function (p, id) {
                p.playbackBlocked = false;
                if (p.audio.srcObject) self.playPeer(id, p);
            });
            this.onUpdateFn();
        }

        // Starts a peer's playback. Only the newest attempt of a peer still in the mesh may change
        // the blocked state: a late answer after the peer was removed or replaced, after a reset or
        // after a newer attempt (retry, new track) changes nothing and publishes nothing.
        private playPeer(id: string, p: MeshPeer): void {
            if (this.videoOnly || typeof p.audio.play !== 'function') return;
            var attempt = ++p.playAttempt;
            var self = this;
            var settle = function (blocked: boolean): void {
                if (self.peers.get(id) !== p || p.playAttempt !== attempt) return;
                p.playbackBlocked = blocked;
                self.playbackBlocked = Array.from(self.peers.values()).some(function (x) { return x.playbackBlocked; });
                self.onUpdateFn();
            };
            var started: Promise<void> | undefined;
            try { started = p.audio.play(); } catch (_) { settle(true); return; }
            if (started && typeof started.then === 'function') {
                started.then(function () { settle(false); }, function () { settle(true); });
            }
        }

        leave(): void {
            this.reset();
            this.requestOff(0);
            this.onUpdateFn();
        }

        // Local OFF is immediate; the server is told reliably but boundedly. A send that fails while
        // the Agile socket stays open (full buffer, registration not ready) is retried a few times
        // unless a newer voice operation (join, listen, transport or room reset) supersedes it.
        private requestOff(attempt: number): void {
            this.clearOffRetry();
            var sent = false;
            try { sent = this.sendMembershipFn('off', false, ''); } catch (_) { sent = false; }
            if (sent || attempt >= MAX_OFF_RETRIES) return;
            var self = this;
            var op = this.operation;
            var timer = setTimeout(function () {
                if (self.offRetryTimer !== timer) return;
                self.offRetryTimer = null;
                if (self.mode !== 'off' || self.operation !== op) return;
                self.requestOff(attempt + 1);
            }, OFF_RETRY_BASE_MS * (attempt + 1));
            if (timer && typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
                (timer as unknown as { unref: () => void }).unref();
            }
            this.offRetryTimer = timer;
        }

        private clearOffRetry(): void {
            if (this.offRetryTimer !== null) {
                clearTimeout(this.offRetryTimer);
                this.offRetryTimer = null;
            }
        }

        /* kind 'room': the room changed under the same transport: the roster's epoch is kept as stale, so a late
         * membership of the old room is refused (#266 FX-CHAT-09: the mesh owns it; it was written from outside) */
        reset(kind?: 'room' | 'camera-policy'): void {
            // Only a deliberate policy change on a dedicated camera mesh
            // may keep its capture; normal disconnect/reset always stops it.
            var keepCamera = kind === 'camera-policy' && this.videoOnly;
            var stale = kind === 'room' && this.roster && this.roster.epoch ? this.roster.epoch : null;
            ++this.operation;
            if (!keepCamera) ++this.cameraOperation;
            this.clearConfirmTimer();
            this.membershipConfirmed = false;
            this.mode = 'off';
            this.txState.joined = false;
            this.txState.microphoneEnabled = false;
            this.txState.keyHeld = false;
            this.txState.inputSuppressed = false;
            this.playbackBlocked = false;
            this.capture.close();
            if (!keepCamera) this.camera.close();
            this.stopSpeaking();
            this.closeAll();
            this.roster = null;
            this.stalePreOffEpoch = stale;
        }

        private clearConfirmTimer(): void {
            this.confirmLate = false;
            if (this.confirmTimer !== null) {
                clearTimeout(this.confirmTimer);
                this.confirmTimer = null;
            }
        }

        // The bounded confirmation of the membership just sent (ms: what is left of a kept deadline). Only the newest
        // armed timer acts (clearConfirmTimer: a newer membership, listen, the camera membership or a reset).
        // V246-R18: the deadline belongs to the membership, not to a microphone request asked meanwhile (which bumps
        // the operation): an unconfirmed listen whose deadline passes while that request waits is judged when the
        // request ends (micAskEnded: a refusal or a cancel fails it at once; a grant replaces the membership).
        // V246-R18: the microphone request of operation op ended with no new membership (refused or cancelled): an
        // unconfirmed listen whose deadline passed meanwhile fails now (at once, the normal listen failure); one whose
        // deadline has not passed keeps its running timer. No new deadline, so repeated presses never extend it.
        private micAskEnded(op: number): void {
            if (this.micAsk === op) this.micAsk = 0;
            if (!this.confirmLate) return;
            this.confirmLate = false;
            if (this.mode === 'listen' && !this.membershipConfirmed && this.confirmTimer === null) this.armConfirmTimer(0);
        }

        private armConfirmTimer(ms?: number): void {
            this.clearConfirmTimer();
            var self = this;
            var timer = setTimeout(function () {
                if (self.confirmTimer !== timer) return;
                self.confirmTimer = null;
                if (self.mode === 'off' || self.membershipConfirmed) return;
                if (self.mode === 'listen' && self.micAsk !== 0 && self.micAsk === self.operation) { self.confirmLate = true; return; }
                var wasSpeaking = self.mode === 'speak';
                self.reset();
                // The server may have accepted the join without its roster reaching us: retire it.
                self.requestOff(0);
                if (wasSpeaking && self.onSpeakFailedFn) self.onSpeakFailedFn();
                self.onUpdateFn();
                if (wasSpeaking) self.onErrorFn(tr('signalFailed'));
                else if (self.onListenFailedFn) self.onListenFailedFn();
            }, ms === undefined ? MEMBERSHIP_CONFIRM_MS : ms);
            if (timer && typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
                (timer as unknown as { unref: () => void }).unref();
            }
            this.confirmTimer = timer;
        }

        applyRoster(next: VoiceRoster): void {
            if (next.phase === 'off' || !next.self || next.peers.length > MAX_VOICE_PARTICIPANTS) {
                // The old room's OFF does not end a room switch: its epoch stays rejected until a
                // roster of another epoch is accepted or a full reset ends the transition.
                if (this.mode !== 'off' && (this.membershipConfirmed || this.roster !== null)) this.reset();
                this.onUpdateFn();
                return;
            }
            var selfPeer: VoicePeerInfo | null = null;
            for (var si = 0; si < next.peers.length; si++) {
                if (next.peers[si]!.id === next.self) { selfPeer = next.peers[si]!; break; }
            }
            if (this.mode === 'off') {
                // Rosters go only to voice members: the server still holds a membership this client
                // gave up (a lost OFF or a join accepted after its confirmation timed out).
                if (selfPeer && selfPeer.mode !== 'off') this.requestOff(0);
                return;
            }
            if (this.stalePreOffEpoch) {
                if (next.epoch === this.stalePreOffEpoch && !this.membershipConfirmed && this.roster === null) return;
                this.stalePreOffEpoch = null;
            }
            var old = this.roster;
            // Freshness first: an older or repeated revision of the current epoch must not change
            // the microphone, the membership confirmation or the peers. The server raises the
            // revision on every membership change, so a real confirmation is always newer.
            if (old && old.epoch === next.epoch && next.revision <= old.revision) {
                this.onUpdateFn();
                return;
            }
            if (!selfPeer) {
                this.leave();
                return;
            }
            if (selfPeer.mode === 'off') {
                this.reset();
                this.onUpdateFn();
                return;
            }
            if (this.membershipConfirmed && this.mode === 'speak' && selfPeer.mode === 'listen') {
                this.capture.close();
                this.mode = 'listen';
                this.txState.microphoneEnabled = false;
                this.txState.keyHeld = false;
            }
            this.membershipConfirmed = selfPeer.mode === this.mode;
            if (this.membershipConfirmed) this.clearConfirmTimer();
            if (old &&(old.epoch !== next.epoch || old.self !== next.self)) this.closeAll();
            this.roster = next;
            // #246: a room grown past the camera limit stops this side's camera, or the permission request still
            // waiting for it (the peers keep their audio); V246-R11: a suspended room too.
            if ((this.camera.track || this.cameraStarting) && !this.cameraAllowed(next)) this.disableCamera();
            // Suspended phase (listeners only, zero speakers): tear down active media connections
            // while retaining lightweight listen membership until someone activates Capture again.
            if (!next.active) {
                this.closeAll();
                this.onUpdateFn();
                return;
            }
            this.reconcileRoster(next);
            this.onUpdateFn();
        }

        /* Re-evaluates active peers against the current roster and per-peer block policy. */
        syncPeerPolicy(): void {
            if (this.mode === 'off' || !this.roster || !this.roster.active) return;
            this.reconcileRoster(this.roster);
            this.onUpdateFn();
        }

        private reconcileRoster(next: VoiceRoster): void {
            var wanted = new Map<string, VoicePeerInfo>();
            for (var i = 0; i < next.peers.length; i++) {
                var item = next.peers[i]!;
                if (item.id !== next.self && !(this.isPeerBlockedFn && this.isPeerBlockedFn(item))) {
                    wanted.set(item.id, item);
                }
            }
            var existingIds = Array.from(this.peers.keys());
            for (var eIdx = 0; eIdx < existingIds.length; eIdx++) {
                var eid = existingIds[eIdx]!;
                if (!wanted.has(eid)) this.closePeer(eid);
            }
            var gaveUpIds = Array.from(this.peerGaveUp.keys());
            for (var gIdx = 0; gIdx < gaveUpIds.length; gIdx++) {
                var gid = gaveUpIds[gIdx]!;
                var gInfo = wanted.get(gid);
                if (!gInfo || this.peerGaveUp.get(gid) !== next.epoch + '|' + gInfo.mode) this.peerGaveUp.delete(gid);
            }
            var rebuiltIds = Array.from(this.videoRebuilt.keys());
            for (var vIdx = 0; vIdx < rebuiltIds.length; vIdx++) {
                if (!wanted.has(rebuiltIds[vIdx]!)) this.videoRebuilt.delete(rebuiltIds[vIdx]!);
            }
            var retryIds = Array.from(this.peerRetryTimers.keys());
            for (var rIdx = 0; rIdx < retryIds.length; rIdx++) {
                var rid = retryIds[rIdx]!;
                if (!wanted.has(rid)) {
                    clearTimeout(this.peerRetryTimers.get(rid)!);
                    this.peerRetryTimers.delete(rid);
                    this.peerRetries.delete(rid);
                }
            }
            wanted.forEach(function (this: LegendVoiceMesh, peerInfo: VoicePeerInfo, id: string) {
                var existing = this.peers.get(id);
                if (existing) {
                    existing.nick = peerInfo.nick;
                    existing.mode = peerInfo.mode;
                    this.syncAudioOutput(existing);
                    // V246-R05: a connection made audio only (the room was over the camera limit, or the peer had not
                    // announced the camera) is rebuilt with the camera m-line once both may use it again. Only the
                    // offerer rebuilds (its new offer rebuilds the answering side through receive's re-offer path),
                    // only the peers concerned, once; a room that grows keeps its m-lines (the camera stops instead).
                    // V246-R10: videoOk is also false where the other side answered the camera m-line inactive (the
                    // negotiated result, not only this side's policy); at most one rebuild per peer and roster revision.
                    if (!existing.videoOk && peerInfo.video === true && next.self < id && this.cameraAllowed(next)) {
                        this.rebuildForVideo(id, peerInfo, next);
                    }
                } else if (!this.peerRetryTimers.has(id) && !this.peerGaveUp.has(id)) {
                    this.createPeer(peerInfo, next);
                }
            }.bind(this));
        }

        receive(signal: VoiceSignal, retriedStale?: boolean): void {
            var roster = this.roster;
            if (!roster || !roster.active || signal.epoch !== roster.epoch) return;
            if (this.isPeerBlockedFn) {
                for (var bi = 0; bi < roster.peers.length; bi++) {
                    var bInfo = roster.peers[bi]!;
                    if (bInfo.id === signal.peer && this.isPeerBlockedFn(bInfo)) {
                        if (this.peers.has(signal.peer)) this.closePeer(signal.peer);
                        return;
                    }
                }
            }
            var peerEntry = this.peers.get(signal.peer);
            var pendingRetry = this.peerRetryTimers.get(signal.peer);
            if (!peerEntry && pendingRetry !== undefined && signal.description &&
                signal.description.type === 'offer' && roster.self > signal.peer) {
                // The offerer re-offered while this answerer's rebuild waits out its backoff: build it
                // now (same retry count), or the offer the rebuild is waiting for would be lost.
                for (var pi = 0; pi < roster.peers.length; pi++) {
                    if (roster.peers[pi]!.id === signal.peer) {
                        clearTimeout(pendingRetry);
                        this.peerRetryTimers.delete(signal.peer);
                        this.createPeer(roster.peers[pi]!, roster);
                        peerEntry = this.peers.get(signal.peer);
                        break;
                    }
                }
            }
            if (!peerEntry) return;
            var p = peerEntry;
            var self = this;
            var ok = p.queue.enqueue(async function (isCurrent) {
                if (!isCurrent() || !self.peerCurrent(signal.peer, p)) return;
                var pc = p.pc;
                if (signal.description) {
                    var expected = roster!.self < signal.peer ? 'answer' : 'offer';
                    if (signal.description.type !== expected) return;
                    if (pc.remoteDescription) {
                        if (expected === 'offer' && !retriedStale && self.roster && self.roster.epoch === roster!.epoch && self.roster.active) {
                            var latest: VoicePeerInfo | null = null;
                            for (var ri = 0; ri < self.roster.peers.length; ri++) {
                                if (self.roster.peers[ri]!.id === signal.peer) { latest = self.roster.peers[ri]!; break; }
                            }
                            self.closePeer(signal.peer);
                            if (latest) {
                                self.createPeer(latest, self.roster);
                                self.receive(signal, true);
                            }
                        }
                        return;
                    }
                    await pc.setRemoteDescription(signal.description);
                    if (!isCurrent() || !self.peerCurrent(signal.peer, p)) return;
                    var buffered = p.pending.splice(0);
                    for (var i = 0; i < buffered.length; i++) {
                        await pc.addIceCandidate(buffered[i]!);
                        if (!isCurrent() || !self.peerCurrent(signal.peer, p)) return;
                    }
                    // V246-R10: the camera m-line this side offered and the other side answered inactive (it was not
                    // camera-eligible then, e.g. its roster came later): no camera on this connection, and one bounded
                    // recheck offers it again once both may use it.
                    if (expected === 'answer' && p.videoOk && videoDeclined(pc, signal.description)) {
                        p.videoOk = false;
                        self.scheduleVideoRecheck(signal.peer, p);
                        self.onUpdateFn();
                    }
                    if (expected === 'offer') {
                        var transceivers = typeof pc.getTransceivers === 'function' ? pc.getTransceivers() : [];
                        if (self.videoOnly) {
                            // Answer legacy audio (or any additional non-video
                            // media transceiver) inactive, never attach a sender.
                            for (var ai = 0; ai < transceivers.length; ai++) {
                                var at = transceivers[ai]!;
                                if (!at.receiver || !at.receiver.track || at.receiver.track.kind !== 'video') {
                                    at.direction = 'inactive';
                                }
                            }
                        } else if (!p.sender && transceivers.length) {
                            var rxTr = transceivers[0];
                            if (rxTr) {
                                try { rxTr.direction = 'sendrecv'; } catch (_d) { }
                                p.sender = rxTr.sender || null;
                            }
                        }
                        // #246: a camera m-line of the offer: answered sendrecv where this connection may carry
                        // the camera, else inactive (an audio-only side never sends or shows video).
                        for (var ti = self.videoOnly ? 0 : 1; ti < transceivers.length; ti++) {
                            var vt = transceivers[ti]!;
                            var vKind = vt.receiver && vt.receiver.track ? vt.receiver.track.kind : '';
                            if (vKind !== 'video') continue;
                            if (p.videoOk && !p.videoSender) {
                                // A camera-only sender can decline reception
                                // while still offering its approved capture.
                                if (self.videoOnly) vt.direction = self.videoReceiveAllowed() ? 'sendrecv' : 'sendonly';
                                else { try { vt.direction = 'sendrecv'; } catch (_v) { } }
                                preferSmallVideo(vt);
                                p.videoSender = vt.sender || null;
                            } else {
                                try { vt.direction = 'inactive'; } catch (_i) { }
                            }
                        }
                        if (p.sender && typeof p.sender.replaceTrack === 'function') {
                            await p.sender.replaceTrack(self.capture.track);
                            if (!isCurrent() || !self.peerCurrent(signal.peer, p)) return;
                        } else if (!p.sender && typeof pc.addTrack === 'function' && self.capture.track) {
                            p.sender = pc.addTrack(self.capture.track);
                        }
                        if (p.videoSender && typeof p.videoSender.replaceTrack === 'function') {
                            await p.videoSender.replaceTrack(self.camera.track);
                            if (!isCurrent() || !self.peerCurrent(signal.peer, p)) return;
                        }
                        var answer = await pc.createAnswer();
                        if (!isCurrent() || !self.peerCurrent(signal.peer, p)) return;
                        await pc.setLocalDescription(answer);
                        if (!isCurrent() || !self.peerCurrent(signal.peer, p)) return;
                        var ld = pc.localDescription;
                        if (ld) {
                            if (!self.sendSignalFn({
                                epoch: roster!.epoch,
                                peer: signal.peer,
                                description: typeof ld.toJSON === 'function' ? ld.toJSON() : { type: ld.type, sdp: ld.sdp }
                            })) {
                                throw new Error(tr('signalFailed'));
                            }
                        }
                    }
                } else if (signal.candidate) {
                    if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
                    else if (p.pending.length < MAX_SIGNAL_QUEUE) p.pending.push(signal.candidate);
                }
            }, function () {
                self.recoverPeer(signal.peer, p);
            });
            if (!ok) this.recoverPeer(signal.peer, p);
        }

        /* Explicit diagnostic only; no polling or changes to negotiation.
         * The existing stats deadline and pending guard also bound a stuck
         * browser getStats call. Never report a retired peer's late sample. */
        async sampleCameraMedia(): Promise<LmCameraMediaSample | null> {
            if (!this.videoOnly) return null;
            var self = this;
            var entries = Array.from(this.peers.entries());
            var peers = await Promise.all(entries.map(async function ([id, p]) {
                var pc = p.pc;
                var seq = self.cameraSampleIds.get(pc);
                if (seq === undefined) {
                    seq = ++self.cameraSampleSeq;
                    self.cameraSampleIds.set(pc, seq);
                }
                var item: LmCameraMediaSample['peers'][number] = {
                    peer: id, connection: seq, status: 'unavailable', streams: []
                };
                if (self.statsPending.has(pc)) {
                    item.status = 'busy';
                    return item;
                }
                var stats = await statsWithin(pc, SPEAK_STATS_TIMEOUT_MS, self.statsPending);
                if (self.peers.get(id) !== p) {
                    item.status = 'retired';
                } else if (stats) {
                    try {
                        item.streams = readCameraRtp(stats);
                        item.status = 'sampled';
                    } catch (_) { }
                }
                return item;
            }));
            /* A fast peer may have retired while another sample was pending. */
            for (var i = 0; i < entries.length; i++) {
                var entry = entries[i]!;
                if (self.peers.get(entry[0]) !== entry[1]) {
                    peers[i]!.status = 'retired';
                    peers[i]!.streams = [];
                }
            }
            return { peers: peers };
        }

        async refreshRoutes(): Promise<void> {
            var entries = Array.from(this.peers.entries());
            for (var i = 0; i < entries.length; i++) {
                var p = entries[i]![1];
                try { p.route = await inspectVoiceRoute(p.pc); } catch (_) { }
            }
            this.onUpdateFn();
        }

        private syncAudioOutput(p: MeshPeer): void {
            p.audio.volume = p.volume * this.outputVolume;
            p.audio.muted = this.videoOnly || this.deafened || p.localMuted || this.isBlockedNickFn(p.nick);
        }

        private updateTracks(): void {
            var track = this.capture.track;
            var self = this;
            this.peers.forEach(function (p, id) {
                if (!p.queue.enqueue(async function (isCurrent) {
                    if (!isCurrent() || self.peers.get(id) !== p) return;
                    if (p.sender) await p.sender.replaceTrack(track);
                }, function () {
                    self.recoverPeer(id, p);
                })) {
                    self.recoverPeer(id, p);
                }
            });
        }

        // #246: the camera track (or none) on every connection that negotiated a camera m-line; no renegotiation.
        private updateVideoTracks(): void {
            var track = this.camera.track;
            var self = this;
            this.peers.forEach(function (p, id) {
                if (!p.videoSender) return;
                if (!p.queue.enqueue(async function (isCurrent) {
                    if (!isCurrent() || !self.peerCurrent(id, p) || !p.videoSender) return;
                    await p.videoSender.replaceTrack(track);
                    if (!isCurrent() || !self.peerCurrent(id, p)) return;
                    if (track) capVideoSender(p.videoSender, self.videoMaxKbps, self.videoMaxFps);
                }, function () {
                    self.recoverPeer(id, p);
                })) {
                    self.recoverPeer(id, p);
                }
            });
        }

        // Builds one peer, all or nothing: a browser that throws while making the connection, the
        // audio element or the transceiver leaves no connection or element behind, and the failure
        // goes through the bounded recovery of this peer alone (the roster's other peers are built).
        private peerAllowed(id: string): boolean {
            if (!this.isPeerBlockedFn) return true;
            var roster = this.roster;
            if (!roster || !roster.active || roster.self === id) return false;
            for (var i = 0; i < roster.peers.length; i++) {
                var info = roster.peers[i]!;
                if (info.id === id) return !this.isPeerBlockedFn(info);
            }
            return false;
        }

        // Deferred work must honor the latest admission policy, not the
        // roster snapshot that existed when the work was queued.
        private peerCurrent(id: string, p: MeshPeer): boolean {
            if (this.peers.get(id) !== p) return false;
            if (this.peerAllowed(id)) return true;
            this.closePeer(id);
            return false;
        }

        private createPeer(info: VoicePeerInfo, roster: VoiceRoster): void {
            if (typeof RTCPeerConnection === 'undefined' || !this.peerAllowed(info.id)) return;
            var pcMade: RTCPeerConnection | null = null;
            var audioMade: HTMLAudioElement | null = null;
            var isOfferer = roster.self < info.id;
            var videoOk = info.video === true && this.cameraAllowed(roster);
            var p: MeshPeer;
            try {
                var newPc = pcMade = new RTCPeerConnection(this.configFn());
                var newAudio = audioMade = document.createElement('audio');
                newAudio.autoplay = true;
                newAudio.hidden = true;
                try { newAudio.setAttribute('playsinline', ''); } catch (_) { }
                if (document.body) document.body.append(newAudio);
                var sender: RTCRtpSender | null = null;
                if (isOfferer || typeof newPc.getTransceivers !== 'function') {
                    var audioTr = newPc.addTransceiver('audio', { direction: this.videoOnly ? 'inactive' : 'sendrecv' });
                    if (!this.videoOnly) sender = audioTr.sender;
                }
                // #246: the offerer adds the camera m-line after the audio one, only for a peer that supports it.
                var videoSender: RTCRtpSender | null = null;
                if (isOfferer && videoOk) {
                    var vTr = newPc.addTransceiver('video', { direction: this.videoReceiveAllowed() ? 'sendrecv' : 'sendonly' });
                    preferSmallVideo(vTr);
                    videoSender = vTr.sender || null;
                }
                var pref = this.peerPrefs.get(info.id) || { volume: 1, muted: false };
                p = {
                    pc: newPc,
                    sender: sender,
                    audio: newAudio,
                    pending: [],
                    queue: new VoiceWorkQueue(MAX_SIGNAL_QUEUE),
                    volume: pref.volume,
                    localMuted: pref.muted,
                    nick: info.nick,
                    mode: info.mode,
                    route: null,
                    playbackBlocked: false,
                    playAttempt: 0,
                    negotiationTimer: null,
                    talk: newSpeakState(),
                    candidateWarned: false,
                    videoOk: videoOk,
                    videoSender: videoSender,
                    videoShown: false
                };
                this.syncAudioOutput(p);
            } catch (_) {
                var leftPc = pcMade as RTCPeerConnection | null, leftAudio = audioMade as HTMLAudioElement | null;
                if (leftPc) { try { leftPc.close(); } catch (_e) { } }
                if (leftAudio) {
                    try { leftAudio.srcObject = null; } catch (_e) { }
                    if (typeof leftAudio.remove === 'function') { try { leftAudio.remove(); } catch (_e) { } }
                }
                this.scheduleRecovery(info.id);
                return;
            }
            this.peers.set(info.id, p);
            var pc = p.pc, audio = p.audio;
            var self = this;

            var handlePeerFailure = function () {
                self.recoverPeer(info.id, p);
            };
            /* DCE-25-A6-06: an accepted SDP is not a connected media transport.
             * Allow a separate bounded ICE/DTLS grace period, then use the existing
             * recovery budget for this peer only. No polling or room restart. */
            function transportConnected(): boolean {
                if (typeof pc.connectionState === 'string') return pc.connectionState === 'connected';
                return pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed';
            }
            function clearPeerDeadline(): void {
                if (p.negotiationTimer !== null) clearTimeout(p.negotiationTimer);
                p.negotiationTimer = null;
            }
            function armPeerDeadline(ms: number, transportOnly: boolean): void {
                clearPeerDeadline();
                var nTimer = setTimeout(function () {
                    if (p.negotiationTimer !== nTimer) return;
                    p.negotiationTimer = null;
                    if (self.peers.get(info.id) !== p || transportConnected()) return;
                    if (!transportOnly && pc.remoteDescription) {
                        armPeerDeadline(NEGOTIATION_TIMEOUT_MS * 2, true);
                        return;
                    }
                    handlePeerFailure();
                }, ms);
                if (nTimer && typeof (nTimer as unknown as { unref?: () => void }).unref === 'function') {
                    (nTimer as unknown as { unref: () => void }).unref();
                }
                p.negotiationTimer = nTimer;
            }
            armPeerDeadline(isOfferer ? NEGOTIATION_TIMEOUT_MS : NEGOTIATION_TIMEOUT_MS * 2, false);

            pc.ontrack = function (ev) {
                if (!self.peerCurrent(info.id, p)) {
                    // A queued camera callback can arrive after retirement.
                    if (self.videoOnly && ev.track) { try { ev.track.stop(); } catch (_) { } }
                    return;
                }
                // #246: a camera track goes to the adapter (only where this connection may carry it), never into
                // the peer's audio element.
                if (ev.track && ev.track.kind === 'video') {
                    if (!self.videoReceiveAllowed()) {
                        try { ev.track.stop(); } catch (_) { }
                        return;
                    }
                    if (p.videoOk && self.onVideoFn) {
                        p.videoShown = true;
                        try { self.onVideoFn(info.id, ev.track); } catch (_v) { }
                    }
                    return;
                }
                if (self.videoOnly) {
                    // Defense in depth: do not retain unexpected non-video
                    // tracks even if a browser delivers an ontrack event.
                    if (ev.track) { try { ev.track.stop(); } catch (_) { } }
                    return;
                }
                if (typeof MediaStream !== 'undefined') audio.srcObject = new MediaStream([ev.track]);
                self.playPeer(info.id, p);
            };
            pc.onicecandidate = function (ev) {
                if (!ev.candidate || self.peers.get(info.id) !== p) return;
                var sent = false;
                try {
                    sent = self.sendSignalFn({
                        epoch: roster.epoch,
                        peer: info.id,
                        candidate: typeof ev.candidate.toJSON === 'function' ? ev.candidate.toJSON() : {
                            candidate: ev.candidate.candidate,
                            sdpMid: ev.candidate.sdpMid,
                            sdpMLineIndex: ev.candidate.sdpMLineIndex
                        }
                    });
                } catch (_) { sent = false; }
                // One warning per connection: a connection gathers many candidates, and a full or not yet
                // ready socket refuses them all (each was a 15 s toast of the same text).
                if (!sent && self.peers.get(info.id) === p && !p.candidateWarned) {
                    p.candidateWarned = true;
                    self.onErrorFn(tr('signalFailed'));
                }
            };
            pc.onconnectionstatechange = function () {
                if (self.peers.get(info.id) !== p) return;
                if (pc.connectionState === 'connected') {
                    clearPeerDeadline();
                    self.peerRetries.delete(info.id);
                    // #245: the negotiated camera send gets its limits (its encodings exist now)
                    capVideoSender(p.videoSender, self.videoMaxKbps, self.videoMaxFps);
                    void inspectVoiceRoute(pc).then(function (r) {
                        if (self.peers.get(info.id) === p) {
                            p.route = r;
                            self.onUpdateFn();
                        }
                    }).catch(function () { });
                } else if (pc.connectionState === 'failed') {
                    handlePeerFailure();
                } else if (pc.connectionState === 'disconnected' && p.negotiationTimer === null) {
                    /* A transient disconnect can recover. A persistent one must
                     * not hold a previously connected peer forever. */
                    armPeerDeadline(NEGOTIATION_TIMEOUT_MS * 2, true);
                }
            };
            if ('oniceconnectionstatechange' in pc) {
                pc.oniceconnectionstatechange = function () {
                    if (self.peers.get(info.id) !== p) return;
                    if (pc.iceConnectionState === 'failed') {
                        handlePeerFailure();
                    } else if (typeof pc.connectionState !== 'string' && transportConnected()) {
                        clearPeerDeadline();
                        self.peerRetries.delete(info.id);
                    } else if (typeof pc.connectionState !== 'string' &&
                        pc.iceConnectionState === 'disconnected' && p.negotiationTimer === null) {
                        armPeerDeadline(NEGOTIATION_TIMEOUT_MS * 2, true);
                    }
                };
            }

            p.queue.enqueue(async function (isCurrent) {
                if (!isCurrent() || !self.peerCurrent(info.id, p)) return;
                if (p.sender) await p.sender.replaceTrack(self.capture.track);
                if (!isCurrent() || !self.peerCurrent(info.id, p)) return;
                if (p.videoSender) {
                    await p.videoSender.replaceTrack(self.camera.track);
                    if (!isCurrent() || !self.peerCurrent(info.id, p)) return;
                }
                if (isOfferer) {
                    var offer = await pc.createOffer();
                    if (!isCurrent() || !self.peerCurrent(info.id, p)) return;
                    await pc.setLocalDescription(offer);
                    if (!isCurrent() || !self.peerCurrent(info.id, p)) return;
                    var offerDesc = pc.localDescription;
                    if (offerDesc) {
                        if (!self.sendSignalFn({
                            epoch: roster.epoch,
                            peer: info.id,
                            description: typeof offerDesc.toJSON === 'function' ? offerDesc.toJSON() : { type: offerDesc.type, sdp: offerDesc.sdp }
                        })) {
                            throw new Error(tr('signalFailed'));
                        }
                    }
                }
            }, function () {
                self.recoverPeer(info.id, p);
            });
        }

        // V246-R10: an audio-only connection this side offers is rebuilt with the camera m-line (the R05 rule of
        // applyRoster and the recheck after an inactive answer), at most once per peer and roster revision: a side that
        // still answers inactive in the same revision keeps its audio without another interruption.
        private rebuildForVideo(id: string, info: VoicePeerInfo, roster: VoiceRoster): void {
            var key = roster.epoch + '|' + roster.revision;
            if (this.videoRebuilt.get(id) === key) return;
            this.videoRebuilt.set(id, key);
            this.closePeer(id);
            this.createPeer(info, roster);
        }

        private scheduleVideoRecheck(id: string, p: MeshPeer): void {
            var old = this.videoRecheckTimers.get(id);
            if (old !== undefined) clearTimeout(old);
            var self = this;
            var timer = setTimeout(function () {
                if (self.videoRecheckTimers.get(id) !== timer) return;
                self.videoRecheckTimers.delete(id);
                var r = self.roster;
                if (self.peers.get(id) !== p || p.videoOk || self.mode === 'off' || !r || !r.active || !(r.self < id) || !self.cameraAllowed(r)) return;
                for (var i = 0; i < r.peers.length; i++) {
                    var info = r.peers[i]!;
                    if (info.id === id) {
                        if (info.video === true) self.rebuildForVideo(id, info, r);
                        return;
                    }
                }
            }, VIDEO_RECHECK_MS);
            if (timer && typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
                (timer as unknown as { unref: () => void }).unref();
            }
            this.videoRecheckTimers.set(id, timer);
        }

        // One bounded recovery policy for every recoverable peer failure: ICE/connection failure,
        // failed offer/answer negotiation, failed track replacement and signal queue overflow.
        // Only the failed peer is rebuilt; healthy peers stay untouched.
        private recoverPeer(id: string, p: MeshPeer): void {
            if (this.peers.get(id) !== p) return;
            this.closePeer(id, true);
            this.scheduleRecovery(id);
        }

        // The rebuild of a closed (or never built) peer: at most MAX_PEER_RECOVERY times while it is
        // in the active roster, then the user is told once and the peer stays given up for this
        // membership (peerGaveUp).
        private scheduleRecovery(id: string): void {
            var self = this;
            var retries = this.peerRetries.get(id) || 0;
            var currentRoster = this.roster;
            var peerStillPresent: VoicePeerInfo | null = null;
            if (currentRoster && currentRoster.active && this.mode !== 'off') {
                for (var pi = 0; pi < currentRoster.peers.length; pi++) {
                    var cand = currentRoster.peers[pi]!;
                    if (cand.id === id && !(this.isPeerBlockedFn && this.isPeerBlockedFn(cand))) { peerStillPresent = cand; break; }
                }
            }
            if (peerStillPresent && retries < MAX_PEER_RECOVERY) {
                this.peerRetries.set(id, retries + 1);
                var delay = PEER_RECOVERY_BASE_MS * (retries + 1);
                var rTimer = setTimeout(function () {
                    if (self.peerRetryTimers.get(id) !== rTimer) return;
                    self.peerRetryTimers.delete(id);
                    var rNow = self.roster;
                    if (self.mode === 'off' || !rNow || !rNow.active || self.peers.has(id)) return;
                    var latest: VoicePeerInfo | null = null;
                    for (var li = 0; li < rNow.peers.length; li++) {
                        if (rNow.peers[li]!.id === id) { latest = rNow.peers[li]!; break; }
                    }
                    if (latest) self.createPeer(latest, rNow);
                }, delay);
                if (rTimer && typeof (rTimer as unknown as { unref?: () => void }).unref === 'function') {
                    (rTimer as unknown as { unref: () => void }).unref();
                }
                this.peerRetryTimers.set(id, rTimer);
                this.onUpdateFn();
                return;
            }
            this.peerRetries.delete(id);
            if (peerStillPresent && currentRoster) this.peerGaveUp.set(id, currentRoster.epoch + '|' + peerStillPresent.mode);
            this.onErrorFn(tr('peerFailed'));
        }

        private closePeer(id: string, keepRetry?: boolean): void {
            var rTimer = this.peerRetryTimers.get(id);
            if (rTimer !== undefined) {
                clearTimeout(rTimer);
                this.peerRetryTimers.delete(id);
            }
            if (!keepRetry) this.peerRetries.delete(id);
            var vTimer = this.videoRecheckTimers.get(id);
            if (vTimer !== undefined) {
                clearTimeout(vTimer);
                this.videoRecheckTimers.delete(id);
            }
            var p = this.peers.get(id);
            if (!p) return;
            this.peers.delete(id);
            if (p.negotiationTimer !== null) {
                clearTimeout(p.negotiationTimer);
                p.negotiationTimer = null;
            }
            p.queue.invalidate();
            p.pc.ontrack = null;
            p.pc.onicecandidate = null;
            p.pc.onconnectionstatechange = null;
            if ('oniceconnectionstatechange' in p.pc) p.pc.oniceconnectionstatechange = null;
            try { p.pc.close(); } catch (_) { }
            try { p.audio.pause(); } catch (_) { }
            p.audio.srcObject = null;
            if (typeof p.audio.remove === 'function') p.audio.remove();
            p.pending.length = 0;
            if (p.videoShown && this.onVideoFn) {
                p.videoShown = false;
                try { this.onVideoFn(id, null); } catch (_v) { }
            }
            // A blocked peer that leaves must not keep the mesh blocked (a gesture would then retry
            // the healthy peers' playback for nothing).
            if (p.playbackBlocked || this.playbackBlocked) {
                this.playbackBlocked = Array.from(this.peers.values()).some(function (x) { return x.playbackBlocked; });
            }
        }

        private closeAll(): void {
            var retryKeys = Array.from(this.peerRetryTimers.keys());
            for (var r = 0; r < retryKeys.length; r++) {
                clearTimeout(this.peerRetryTimers.get(retryKeys[r]!)!);
            }
            this.peerRetryTimers.clear();
            this.peerRetries.clear();
            this.peerGaveUp.clear();
            this.videoRebuilt.clear();
            var keys = Array.from(this.peers.keys());
            for (var i = 0; i < keys.length; i++) this.closePeer(keys[i]!);
        }
    }

    function hasValidTurnUrl(url: string): boolean {
        return /^turns?:[^/\s]+(?::\d+)?(?:\?.*)?$/i.test(url.trim());
    }

    function normalizeTurnUrls(urlField: unknown, urlsField: unknown): string[] {
        var list: string[] = [];
        if (typeof urlField === 'string' && hasValidTurnUrl(urlField)) {
            list.push(urlField.trim().slice(0, 256));
        }
        if (Array.isArray(urlsField)) {
            for (var i = 0; i < urlsField.length && list.length < 6; i++) {
                var item = urlsField[i];
                if (typeof item === 'string' && hasValidTurnUrl(item)) {
                    var clean = item.trim().slice(0, 256);
                    if (list.indexOf(clean) < 0) list.push(clean);
                }
            }
        }
        return list;
    }

    function hasValidTurnCfg(cfg: TurnConfig): boolean {
        if (cfg.urls && cfg.urls.length > 0) return hasValidTurnUrl(cfg.urls[0]!);
        return hasValidTurnUrl(cfg.url);
    }

    // Server TURN credentials that do not expire within the next minute.
    function isActiveServerTurn(c: TurnConfig | null): boolean {
        if (!c || !hasValidTurnCfg(c)) return false;
        if (typeof c.expiresAt === 'number' && Date.now() >= c.expiresAt - TURN_USABLE_MARGIN_MS) return false;
        return true;
    }

    // The ICE servers of a route: relay-only uses the TURN server alone (no STUN, no direct candidates).
    function buildIceConfig(cfg: TurnConfig, relayOnly: boolean): RTCConfiguration {
        var iceServers: RTCIceServer[] = [];
        if (!relayOnly) iceServers.push({ urls: DEFAULT_STUN_URL });
        if (hasValidTurnCfg(cfg)) {
            var urls = cfg.urls && cfg.urls.length ? cfg.urls.slice() : cfg.url;
            var turn: RTCIceServer = { urls: urls };
            if (cfg.username) turn.username = cfg.username;
            if (cfg.credential) turn.credential = cfg.credential;
            iceServers.push(turn);
        }
        return relayOnly
            ? { iceServers: iceServers, iceTransportPolicy: 'relay' }
            : { iceServers: iceServers };
    }

    function encodeMembershipFrame(mode: VoiceMode, relayOnly: boolean, passphrase: string): ArrayBuffer {
        var modeCode = mode === 'speak' ? 2 : mode === 'listen' ? 1 : 0;
        var passBytes = utf8Encode(passphrase.trim());
        if (passBytes.length > MAX_VOICE_PASS_BYTES) passBytes = passBytes.subarray(0, MAX_VOICE_PASS_BYTES);
        var out = new Uint8Array(5 + passBytes.length);
        out[0] = 48;
        out[1] = 1;
        out[2] = modeCode;
        out[3] = relayOnly ? 1 : 0;
        out[4] = passBytes.length;
        out.set(passBytes, 5);
        return out.buffer;
    }

    function encodeSignalFrame(sig: VoiceSignal): ArrayBuffer {
        var payload = utf8Encode(JSON.stringify(sig));
        var out = new Uint8Array(2 + payload.length);
        out[0] = 48;
        out[1] = 4;
        out.set(payload, 2);
        return out.buffer;
    }

    function encodeTurnRequestFrame(): ArrayBuffer {
        return new Uint8Array([48, 6]).buffer;
    }

    // #246: [48, 7, flags], the media this connection supports (bit 0: camera). A relay without it ignores it
    // (its rosters then name no camera and every connection stays audio only).
    function encodeCapsFrame(video: boolean): ArrayBuffer {
        return new Uint8Array([48, 7, video ? 1 : 0]).buffer;
    }

    // [10, nick as UTF-16LE]: the relay's nick record (the name in a room's roster) of a connection outside Legend Mod's
    // game (lib/lm-voice-page.js; camera-skins.js without application.strToBuff)
    function encodeNickFrame(nick: string): ArrayBuffer {
        var out = new Uint8Array(1 + nick.length * 2);
        var view = new DataView(out.buffer);
        out[0] = 10;
        for (var i = 0; i < nick.length; i++) view.setUint16(1 + i * 2, nick.charCodeAt(i), true);
        return out.buffer;
    }

    // The server's TURN reply ([48, 6] JSON): its valid URLs and credentials, or null.
    function parseServerTurn(obj: unknown): TurnConfig | null {
        if (!obj || typeof obj !== 'object') return null;
        var t = obj as Partial<TurnConfig>;
        var validUrls = normalizeTurnUrls(t.url, t.urls);
        if (validUrls.length === 0 || typeof t.username !== 'string' || typeof t.credential !== 'string') return null;
        return {
            url: validUrls[0]!,
            urls: validUrls,
            username: t.username.trim().slice(0, 128),
            credential: t.credential.trim().slice(0, 128),
            policy: 'direct',
            expiresAt: typeof t.expiresAt === 'number' && isFinite(t.expiresAt) ? t.expiresAt : undefined
        };
    }

    // One opcode 48 frame of the relay, decoded; null for another opcode, a short frame or bad JSON.
    function parseRelayPacket(buf: ArrayBuffer): LmVoiceRelayEvent | null {
        if (!buf || buf.byteLength < 2) return null;
        var v = new DataView(buf);
        if (v.getUint8(0) !== 48) return null;
        var sub = v.getUint8(1);
        var raw = new Uint8Array(buf);
        try {
            if (sub === 2) return { kind: 'roster', roster: JSON.parse(utf8Decode(raw.subarray(2))) as VoiceRoster };
            if (sub === 3 && buf.byteLength >= 5) return { kind: 'availability', active: v.getUint8(2) !== 0, count: v.getUint8(3), trusted: v.getUint8(4) !== 0 };
            if (sub === 4) return { kind: 'signal', signal: JSON.parse(utf8Decode(raw.subarray(2))) as VoiceSignal };
            if (sub === 5 && buf.byteLength >= 3) return { kind: 'reject', code: v.getUint8(2) };
            if (sub === 6) {
                var turn = parseServerTurn(JSON.parse(utf8Decode(raw.subarray(2))) as unknown);
                return turn ? { kind: 'turn', turn: turn } : null;
            }
        } catch (_) { }
        return null;
    }

    function rejectText(code: number): string {
        return tr(REJECT_TEXT[code] || 'signalFailed');
    }

    return {
        MAX_VOICE_PARTICIPANTS: MAX_VOICE_PARTICIPANTS,
        MAX_CAMERA_PARTICIPANTS: MAX_CAMERA_PARTICIPANTS,
        MAX_VOICE_PASS_BYTES: MAX_VOICE_PASS_BYTES,
        TURN_RENEW_BEFORE_MS: TURN_RENEW_BEFORE_MS,
        VoiceTurnRenewal: VoiceTurnRenewal,
        VoiceCapture: VoiceCapture,
        VoiceWorkQueue: VoiceWorkQueue,
        LegendVoiceMesh: LegendVoiceMesh,
        shouldTransmit: shouldTransmit,
        applyTransmission: applyTransmission,
        inspectVoiceRoute: inspectVoiceRoute,
        readInboundLevel: readInboundLevel,
        readVoiceQuality: readVoiceQuality,
        stepSpeaking: stepSpeaking,
        newSpeakState: newSpeakState,
        estimateVoiceMesh: estimateVoiceMesh,
        utf8Encode: utf8Encode,
        utf8Decode: utf8Decode,
        hasValidTurnUrl: hasValidTurnUrl,
        normalizeTurnUrls: normalizeTurnUrls,
        hasValidTurnCfg: hasValidTurnCfg,
        isActiveServerTurn: isActiveServerTurn,
        buildIceConfig: buildIceConfig,
        encodeMembershipFrame: encodeMembershipFrame,
        encodeSignalFrame: encodeSignalFrame,
        encodeTurnRequestFrame: encodeTurnRequestFrame,
        encodeCapsFrame: encodeCapsFrame,
        encodeNickFrame: encodeNickFrame,
        parseServerTurn: parseServerTurn,
        parseRelayPacket: parseRelayPacket,
        rejectText: rejectText,
        /* the text key prefix of the core's messages (the userscript's adapter names its own area) */
        setTextPrefix: function (prefix: string): void { textPrefix = String(prefix || 'lmx.vr.'); },
        tr: tr
    };
})();

interface Window {
    /* modules/voice/voice-core.js (#246): the shared Legend Voice core of the game and the Legend Voice userscript */
    LmVoiceCore?: typeof LmVoiceCoreLib;
}

if (typeof window !== 'undefined' && !window.LmVoiceCore) window.LmVoiceCore = LmVoiceCoreLib;
