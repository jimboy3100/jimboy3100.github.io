// @ts-check
/* voice-room.js — Legend Voice on-demand WebRTC mesh & HUD integrated with Agile Rust (opcode 48).
 *
 * Strictly on-demand: joining a game or chat room creates zero media connections and opens
 * zero microphones. Direct audio runs peer-to-peer (or via external TURN in Relay-Only mode)
 * and never traverses the Agile WebSocket or VPS.
 */
(function () {
    'use strict';
    if (window._lmVoiceRoomLoaded) return;
    window._lmVoiceRoomLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.voice = LM.voice || {};

    var MAX_VOICE_PARTICIPANTS = 20;
    var MAX_VOICE_PASS_BYTES = 128;
    var MAX_SIGNAL_QUEUE = 64;
    var MAX_PEER_RECOVERY = 2;
    var PEER_RECOVERY_BASE_MS = 800;
    var MEMBERSHIP_CONFIRM_MS = 5000;
    var MAX_OFF_RETRIES = 3;
    var OFF_RETRY_BASE_MS = 1000;
    // A listen join that failed (not sent, no confirmation, no TURN reply) is retried after 5 and 10 s,
    // then the user is told once; a change of availability, room or speaker setting starts over.
    var MAX_LISTEN_RETRIES = 2;
    var LISTEN_RETRY_BASE_MS = 5000;
    // A peer with no remote description after this long failed its negotiation (a lost offer or
    // answer, or an offerer still holding the connection this side rebuilt). The answerer waits
    // twice as long: the offer it needs comes from the other side's own timeout or ICE failure.
    var NEGOTIATION_TIMEOUT_MS = 15000;
    var MIC_LEASE_KEY = 'lmVoiceMicLease';
    // The lease only stops another tab from auto-restoring its microphone. Hidden tabs may run
    // timers once a minute (Chrome intensive throttling), so it outlives several missed renewals;
    // a tab that ends without pagehide blocks other tabs' auto-restore for at most this long.
    var MIC_LEASE_TTL_MS = 180000;
    var MIC_LEASE_RENEW_MS = 30000;
    // Server TURN credentials are renewed this long before they expire while voice is active.
    var TURN_RENEW_BEFORE_MS = 600000;
    // A renewal request that is not answered within TURN_RENEW_REPLY_MS (or cannot be sent) is
    // retried after TURN_RENEW_RETRY_MS, doubled per attempt, at most TURN_RENEW_MAX_ATTEMPTS times
    // (about 3 minutes in all, well inside the renewal window); then the user is told once.
    var TURN_RENEW_REPLY_MS = 8000;
    var TURN_RENEW_RETRY_MS = 20000;
    var TURN_RENEW_MAX_ATTEMPTS = 4;
    var DEFAULT_STUN_URL = 'stun:stun.l.google.com:19302';
    var TURN_CFG_KEY = 'lmVoiceTurnCfg';
    var PRIVACY_CONSENT_KEY = 'lmVoiceDirectConsent';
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

    type VoiceMode = 'off' | 'listen' | 'speak';
    type VoicePhase = 'off' | 'empty' | 'suspended' | 'active';
    type VoicePrivacyPolicy = 'direct' | 'relay';

    interface VoicePeerInfo {
        id: string;
        mode: VoiceMode;
        nick: string;
    }

    interface VoiceRoster {
        epoch: string;
        revision: number;
        self: string;
        active: boolean;
        phase: VoicePhase;
        trusted: boolean;
        peers: VoicePeerInfo[];
    }

    interface VoiceSignal {
        epoch: string;
        peer: string;
        description?: RTCSessionDescriptionInit;
        candidate?: RTCIceCandidateInit;
    }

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

    interface TurnConfig {
        url: string;
        urls?: string[] | undefined;
        username: string;
        credential: string;
        policy: VoicePrivacyPolicy;
        expiresAt?: number | undefined;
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
        /* #225 3E: the counters of the last quality sample (packets lost / received, jitter-buffer delay s / emitted; -1: none) */
        qLost: number;
        qRecv: number;
        qJbd: number;
        qJbe: number;
        /* the profiler capture (net.epoch) those counters were read in (-1: none) */
        qEp: number;
    }

    interface VoiceSpeaker {
        nick: string;
        since: number;
    }

    interface VoiceMeshEstimate {
        participants: number;
        peerPairs: number;
        perPlayerUploadKbps: number;
        perPlayerDownloadKbps: number;
        aggregateUploadMbps: number;
    }

    function tr(k: string, vars?: LmShopI18nVars): string {
        return window.lmT ? window.lmT(k, vars) : String(k);
    }

    function esc(s: unknown): string {
        var fn = LM.utils && LM.utils.escapeHtml;
        if (typeof fn === 'function') return fn(s);
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;');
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

    function newSpeakState(): SpeakState {
        return { speaking: false, since: 0, above: 0, below: 0, energy: 0, duration: -1, unsupported: false, qLost: -1, qRecv: -1, qJbd: -1, qJbe: -1, qEp: -1 };
    }

    function clearSpeaking(st: SpeakState): void {
        st.speaking = false;
        st.since = 0;
        st.above = 0;
        st.below = 0;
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

    // One hysteresis step at time now; true when the speaking state changed.
    function stepSpeaking(st: SpeakState, level: number, now: number): boolean {
        var was = st.speaking;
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
        return was !== st.speaking;
    }

    class VoiceCapture {
        private generation = 0;
        private stream: MediaStream | null = null;

        get track(): MediaStreamTrack | null {
            return this.stream ? (this.stream.getAudioTracks()[0] || null) : null;
        }

        get currentStream(): MediaStream | null {
            return this.stream;
        }

        async open(onTrackEnded: () => void): Promise<MediaStreamTrack | null> {
            var gen = ++this.generation;
            this.releaseStream();
            if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
                throw new Error(tr('lmx.vr.micUnsupported'));
            }
            var stream = await navigator.mediaDevices.getUserMedia({
                video: false,
                audio: {
                    channelCount: { ideal: 1 },
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                }
            });
            if (gen !== this.generation) {
                var staleTracks = stream.getTracks();
                for (var i = 0; i < staleTracks.length; i++) staleTracks[i]!.stop();
                return null;
            }
            var track = stream.getAudioTracks()[0];
            if (!track || track.readyState !== 'live') {
                var badTracks = stream.getTracks();
                for (var j = 0; j < badTracks.length; j++) badTracks[j]!.stop();
                throw new Error(tr('lmx.vr.noLiveTrack'));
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
    }

    class LegendVoiceMesh {
        peers = new Map<string, MeshPeer>();
        roster: VoiceRoster | null = null;
        stalePreOffEpoch: string | null = null;
        capture = new VoiceCapture();
        mode: VoiceMode = 'off';
        operation = 0;
        membershipConfirmed = false;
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
        playbackBlocked = false;
        private confirmTimer: ReturnType<typeof setTimeout> | null = null;
        private offRetryTimer: ReturnType<typeof setTimeout> | null = null;
        private configFn: () => RTCConfiguration;
        private sendMembershipFn: (mode: VoiceMode, relayOnly: boolean, passphrase: string) => boolean;
        private sendSignalFn: (sig: VoiceSignal) => boolean;
        private isRelayOnlyFn: () => boolean;
        private isBlockedNickFn: (nick: string) => boolean;
        private onUpdateFn: () => void;
        private onErrorFn: (msg: string) => void;
        private onMicEndedFn: (() => void) | undefined;
        // A listen join that failed (not sent or not confirmed): the controller's bounded retry.
        private onListenFailedFn: (() => void) | undefined;
        // Show who is speaking (received audio level only): the nicks published last, the poll timer,
        // whether a poll pass is running, and its generation (a stop discards a pass in flight).
        speakers: VoiceSpeaker[] = [];
        speakTimer: ReturnType<typeof setTimeout> | null = null;
        private speakBusy = false;
        private speakGen = 0;
        private statsPending = new WeakSet<RTCPeerConnection>();
        private speakingEnabledFn: () => boolean;
        private onSpeakingFn: ((speakers: VoiceSpeaker[], changed: boolean) => void) | undefined;

        constructor(opts: {
            getConfig: () => RTCConfiguration;
            sendMembership: (mode: VoiceMode, relayOnly: boolean, passphrase: string) => boolean;
            sendSignal: (sig: VoiceSignal) => boolean;
            isRelayOnly: () => boolean;
            isBlockedNick: (nick: string) => boolean;
            onUpdate: () => void;
            onError: (msg: string) => void;
            onMicEnded?: () => void;
            onListenFailed?: () => void;
            speakingEnabled?: () => boolean;
            onSpeaking?: (speakers: VoiceSpeaker[], changed: boolean) => void;
        }) {
            this.configFn = opts.getConfig;
            this.sendMembershipFn = opts.sendMembership;
            this.sendSignalFn = opts.sendSignal;
            this.isRelayOnlyFn = opts.isRelayOnly;
            this.isBlockedNickFn = opts.isBlockedNick;
            var update = opts.onUpdate;
            // Every peer, mode, mute and deafen change ends in onUpdate: the speaking poll follows it.
            this.onUpdateFn = () => {
                this.syncSpeaking();
                update();
            };
            this.onErrorFn = opts.onError;
            this.onMicEndedFn = opts.onMicEnded;
            this.onListenFailedFn = opts.onListenFailed;
            this.speakingEnabledFn = opts.speakingEnabled || function () { return false; };
            this.onSpeakingFn = opts.onSpeaking;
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
                    // #225 3E: the same report's network quality, only while a Legend Mod profiler capture runs
                    var qNet = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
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
        // cannot name one player, so it is not shown anywhere.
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
                if (p.talk.speaking && p.nick && counts.get(p.nick) === 1) list.push({ nick: p.nick, since: p.talk.since });
            });
            var changed = list.length !== this.speakers.length;
            for (var j = 0; !changed && j < list.length; j++) {
                if (list[j]!.nick !== this.speakers[j]!.nick || list[j]!.since !== this.speakers[j]!.since) changed = true;
            }
            this.speakers = list;
            if (this.onSpeakingFn) this.onSpeakingFn(list, changed);
        }

        async enableMicrophone(): Promise<void> {
            var op = ++this.operation;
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
                    // (its peers and membership stay); an unconfirmed one keeps its bounded confirmation.
                    if (this.mode === 'listen') {
                        if (!this.membershipConfirmed) this.armConfirmTimer(op);
                    } else {
                        this.reset();
                    }
                    this.onErrorFn(err instanceof Error ? err.message : tr('lmx.vr.micBlocked'));
                }
                return;
            }
            if (!track || op !== this.operation) return;
            this.mode = 'speak';
            this.membershipConfirmed = false;
            this.txState.joined = true;
            this.txState.microphoneEnabled = true;
            applyTransmission(track, this.txState);
            this.updateTracks();
            try {
                this.sendMembershipFn('speak', this.isRelayOnlyFn(), this.passphrase);
                this.armConfirmTimer(op);
            } catch (err) {
                // The server may still hold the listen membership this join was to replace.
                this.reset();
                this.requestOff(0);
                this.onErrorFn(err instanceof Error ? err.message : tr('lmx.vr.signalFailed'));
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
                this.armConfirmTimer(this.operation);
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
            else this.onErrorFn(failed instanceof Error ? failed.message : tr('lmx.vr.signalFailed'));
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
            if (typeof p.audio.play !== 'function') return;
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

        reset(keepStaleEpoch?: boolean): void {
            ++this.operation;
            this.clearConfirmTimer();
            this.membershipConfirmed = false;
            this.mode = 'off';
            this.txState.joined = false;
            this.txState.microphoneEnabled = false;
            this.txState.keyHeld = false;
            this.txState.inputSuppressed = false;
            this.playbackBlocked = false;
            this.capture.close();
            this.stopSpeaking();
            this.closeAll();
            this.roster = null;
            if (!keepStaleEpoch) this.stalePreOffEpoch = null;
        }

        private clearConfirmTimer(): void {
            if (this.confirmTimer !== null) {
                clearTimeout(this.confirmTimer);
                this.confirmTimer = null;
            }
        }

        private armConfirmTimer(op: number): void {
            this.clearConfirmTimer();
            var self = this;
            var timer = setTimeout(function () {
                if (self.confirmTimer !== timer) return;
                self.confirmTimer = null;
                if (self.operation !== op || self.mode === 'off' || self.membershipConfirmed) return;
                var wasSpeaking = self.mode === 'speak';
                self.reset();
                // The server may have accepted the join without its roster reaching us: retire it.
                self.requestOff(0);
                self.onUpdateFn();
                if (wasSpeaking) self.onErrorFn(tr('lmx.vr.signalFailed'));
                else if (self.onListenFailedFn) self.onListenFailedFn();
            }, MEMBERSHIP_CONFIRM_MS);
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
            // Suspended phase (listeners only, zero speakers): tear down active media connections
            // while retaining lightweight listen membership until someone activates Capture again.
            if (!next.active) {
                this.closeAll();
                this.onUpdateFn();
                return;
            }
            var wanted = new Map<string, VoicePeerInfo>();
            for (var i = 0; i < next.peers.length; i++) {
                var item = next.peers[i]!;
                if (item.id !== next.self) wanted.set(item.id, item);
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
                } else if (!this.peerRetryTimers.has(id) && !this.peerGaveUp.has(id)) {
                    this.createPeer(peerInfo, next);
                }
            }.bind(this));
            this.onUpdateFn();
        }

        receive(signal: VoiceSignal, retriedStale?: boolean): void {
            var roster = this.roster;
            if (!roster || !roster.active || signal.epoch !== roster.epoch) return;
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
                if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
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
                    if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                    var buffered = p.pending.splice(0);
                    for (var i = 0; i < buffered.length; i++) {
                        await pc.addIceCandidate(buffered[i]!);
                        if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                    }
                    if (expected === 'offer') {
                        if (!p.sender && typeof pc.getTransceivers === 'function') {
                            var rxTr = pc.getTransceivers()[0];
                            if (rxTr) {
                                try { rxTr.direction = 'sendrecv'; } catch (_d) { }
                                p.sender = rxTr.sender || null;
                            }
                        }
                        if (p.sender && typeof p.sender.replaceTrack === 'function') {
                            await p.sender.replaceTrack(self.capture.track);
                            if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                        } else if (!p.sender && typeof pc.addTrack === 'function' && self.capture.track) {
                            p.sender = pc.addTrack(self.capture.track);
                        }
                        var answer = await pc.createAnswer();
                        if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                        await pc.setLocalDescription(answer);
                        if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                        var ld = pc.localDescription;
                        if (ld) {
                            if (!self.sendSignalFn({
                                epoch: roster!.epoch,
                                peer: signal.peer,
                                description: typeof ld.toJSON === 'function' ? ld.toJSON() : { type: ld.type, sdp: ld.sdp }
                            })) {
                                throw new Error(tr('lmx.vr.signalFailed'));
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

        async refreshRoutes(): Promise<void> {
            var entries = Array.from(this.peers.entries());
            for (var i = 0; i < entries.length; i++) {
                var p = entries[i]![1];
                try { p.route = await inspectVoiceRoute(p.pc); } catch (_) { }
            }
            this.onUpdateFn();
        }

        private syncAudioOutput(p: MeshPeer): void {
            p.audio.volume = p.volume;
            p.audio.muted = this.deafened || p.localMuted || this.isBlockedNickFn(p.nick);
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

        // Builds one peer, all or nothing: a browser that throws while making the connection, the
        // audio element or the transceiver leaves no connection or element behind, and the failure
        // goes through the bounded recovery of this peer alone (the roster's other peers are built).
        private createPeer(info: VoicePeerInfo, roster: VoiceRoster): void {
            if (typeof RTCPeerConnection === 'undefined') return;
            var pcMade: RTCPeerConnection | null = null;
            var audioMade: HTMLAudioElement | null = null;
            var isOfferer = roster.self < info.id;
            var p: MeshPeer;
            try {
                var newPc = pcMade = new RTCPeerConnection(this.configFn());
                var newAudio = audioMade = document.createElement('audio');
                newAudio.autoplay = true;
                newAudio.hidden = true;
                try { newAudio.setAttribute('playsinline', ''); } catch (_) { }
                if (document.body) document.body.append(newAudio);
                var sender: RTCRtpSender | null = isOfferer || typeof newPc.getTransceivers !== 'function'
                    ? newPc.addTransceiver('audio', { direction: 'sendrecv' }).sender
                    : null;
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
                    candidateWarned: false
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
            var nTimer = setTimeout(function () {
                if (p.negotiationTimer !== nTimer) return;
                p.negotiationTimer = null;
                if (self.peers.get(info.id) !== p || pc.remoteDescription) return;
                handlePeerFailure();
            }, isOfferer ? NEGOTIATION_TIMEOUT_MS : NEGOTIATION_TIMEOUT_MS * 2);
            if (nTimer && typeof (nTimer as unknown as { unref?: () => void }).unref === 'function') {
                (nTimer as unknown as { unref: () => void }).unref();
            }
            p.negotiationTimer = nTimer;

            pc.ontrack = function (ev) {
                if (self.peers.get(info.id) !== p) return;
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
                    self.onErrorFn(tr('lmx.vr.signalFailed'));
                }
            };
            pc.onconnectionstatechange = function () {
                if (self.peers.get(info.id) !== p) return;
                if (pc.connectionState === 'connected') {
                    self.peerRetries.delete(info.id);
                    void inspectVoiceRoute(pc).then(function (r) {
                        if (self.peers.get(info.id) === p) {
                            p.route = r;
                            self.onUpdateFn();
                        }
                    }).catch(function () { });
                } else if (pc.connectionState === 'failed') {
                    handlePeerFailure();
                }
            };
            if ('oniceconnectionstatechange' in pc) {
                pc.oniceconnectionstatechange = function () {
                    if (self.peers.get(info.id) !== p) return;
                    if (pc.iceConnectionState === 'failed') {
                        handlePeerFailure();
                    }
                };
            }

            p.queue.enqueue(async function (isCurrent) {
                if (!isCurrent() || self.peers.get(info.id) !== p) return;
                if (p.sender) await p.sender.replaceTrack(self.capture.track);
                if (!isCurrent() || self.peers.get(info.id) !== p) return;
                if (isOfferer) {
                    var offer = await pc.createOffer();
                    if (!isCurrent() || self.peers.get(info.id) !== p) return;
                    await pc.setLocalDescription(offer);
                    if (!isCurrent() || self.peers.get(info.id) !== p) return;
                    var offerDesc = pc.localDescription;
                    if (offerDesc) {
                        if (!self.sendSignalFn({
                            epoch: roster.epoch,
                            peer: info.id,
                            description: typeof offerDesc.toJSON === 'function' ? offerDesc.toJSON() : { type: offerDesc.type, sdp: offerDesc.sdp }
                        })) {
                            throw new Error(tr('lmx.vr.signalFailed'));
                        }
                    }
                }
            }, function () {
                self.recoverPeer(info.id, p);
            });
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
                    if (currentRoster.peers[pi]!.id === id) { peerStillPresent = currentRoster.peers[pi]!; break; }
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
            this.onErrorFn(tr('lmx.vr.peerFailed'));
        }

        private closePeer(id: string, keepRetry?: boolean): void {
            var rTimer = this.peerRetryTimers.get(id);
            if (rTimer !== undefined) {
                clearTimeout(rTimer);
                this.peerRetryTimers.delete(id);
            }
            if (!keepRetry) this.peerRetries.delete(id);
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
            var keys = Array.from(this.peers.keys());
            for (var i = 0; i < keys.length; i++) this.closePeer(keys[i]!);
        }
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

    function readTurnCfg(): TurnConfig {
        var def: TurnConfig = { url: '', urls: [], username: '', credential: '', policy: 'direct' };
        try {
            var raw = window.lmUtil && typeof window.lmUtil.lsGet === 'function' ? window.lmUtil.lsGet(TURN_CFG_KEY) : null;
            if (!raw) return def;
            var obj = JSON.parse(raw) as Partial<TurnConfig>;
            if (obj && typeof obj === 'object') {
                var urls = normalizeTurnUrls(obj.url, obj.urls);
                def.urls = urls;
                def.url = urls[0] || '';
                if (typeof obj.username === 'string') def.username = obj.username.trim().slice(0, 128);
                if (typeof obj.credential === 'string') def.credential = obj.credential.trim().slice(0, 128);
                if (obj.policy === 'relay' || obj.policy === 'direct') def.policy = obj.policy;
                if (typeof obj.expiresAt === 'number' && isFinite(obj.expiresAt)) def.expiresAt = obj.expiresAt;
            }
        } catch (_) { }
        return def;
    }

    function hasValidTurnUrl(url: string): boolean {
        return /^turns?:[^/\s]+(?::\d+)?(?:\?.*)?$/i.test(url.trim());
    }

    function hasValidTurnCfg(cfg: TurnConfig): boolean {
        if (cfg.urls && cfg.urls.length > 0) return hasValidTurnUrl(cfg.urls[0]!);
        return hasValidTurnUrl(cfg.url);
    }

    function currentTagAndTrusted(pass: string): boolean {
        var tagEl = document.getElementById('clantag') as HTMLInputElement | null;
        var tag = tagEl ? String(tagEl.value || '').trim() : String(window.ogarcopythelb && window.ogarcopythelb.clanTag || '').trim();
        return tag.length > 0 || pass.trim().length > 0;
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

    function buildController() {
        var connGen = 0;
        var turnCfg: TurnConfig | null = null;
        var serverTurnCfg: TurnConfig | null = null;
        var pendingTurnAction: 'mic' | 'listen' | null = null;
        var pendingTurnInteractive = false;
        var pendingTurnTimer: ReturnType<typeof setTimeout> | null = null;
        var turnRenewTimer: ReturnType<typeof setTimeout> | null = null;
        var turnRenewReplyTimer: ReturnType<typeof setTimeout> | null = null;
        var turnRenewAttempts = 0;
        var turnRenewGaveUp = false;
        var pendingVoiceConnectAction: 'mic' | null = null;
        var pendingVoiceConnectTimer: ReturnType<typeof setTimeout> | null = null;
        var pendingOperation = -1;
        var availability = false;
        var listenAttempted = false;
        // The bounded retry of a failed listen join (onListenFailed): its timer, the failures since the
        // last confirmed membership or change of availability, room or speaker setting, and whether
        // the user was told.
        var listenRetryTimer: ReturnType<typeof setTimeout> | null = null;
        var listenFailures = 0;
        var listenGaveUp = false;
        var restoreAttempted = false;
        var restorePending = false;
        var restoreGeneration = 0;
        var initialized = false;
        var boundButtons = new WeakSet<HTMLElement>();
        var prefMicFallback = false;
        var prefSpeakerFallback = true;
        var sessionDirectConsent = false;
        var inTabMicSession = false;
        var tabId = Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
        var leaseTimer: ReturnType<typeof setInterval> | null = null;

        function clearVoiceConnectWait(): void {
            pendingVoiceConnectAction = null;
            if (pendingVoiceConnectTimer !== null) {
                clearTimeout(pendingVoiceConnectTimer);
                pendingVoiceConnectTimer = null;
            }
        }
        function clearListenRetry(): void {
            listenFailures = 0;
            listenGaveUp = false;
            if (listenRetryTimer !== null) {
                clearTimeout(listenRetryTimer);
                listenRetryTimer = null;
            }
        }
        // A listen join was not sent, not confirmed or got no TURN reply. The speaker stays ON: the
        // join is retried after a backoff (the latch holds until then, so repeated availability
        // packets add nothing); after MAX_LISTEN_RETRIES the user is told once and it waits for a
        // change of availability, room or speaker setting.
        function onListenFailed(msgKey?: string): void {
            listenAttempted = true;
            if (listenRetryTimer !== null) return;
            if (listenFailures >= MAX_LISTEN_RETRIES) {
                if (!listenGaveUp) {
                    listenGaveUp = true;
                    renderHud();
                    warn(tr(msgKey || 'lmx.vr.signalFailed'));
                }
                return;
            }
            listenFailures++;
            var t = setTimeout(function () {
                if (listenRetryTimer !== t) return;
                listenRetryTimer = null;
                listenAttempted = false;
                maybeListen(false);
            }, LISTEN_RETRY_BASE_MS * listenFailures);
            if (t && typeof (t as unknown as { unref?: () => void }).unref === 'function') {
                (t as unknown as { unref: () => void }).unref();
            }
            listenRetryTimer = t;
        }
        // Every way the microphone is turned OFF (the HUD button, the setting changed by a settings
        // import, a reset or another tab) cancels a pending activation the same way: the relay
        // connect wait, the TURN wait, the permission query and the capture in flight. A late
        // readiness, TURN or permission answer then finds nothing to resume.
        function cancelMicActivation(): void {
            inTabMicSession = false;
            clearVoiceConnectWait();
            if (pendingTurnAction === 'mic') clearTurnWait();
            pendingOperation = -1;
            restorePending = false;
            ++restoreGeneration;
        }
        function clearTurnWait(): void {
            pendingTurnAction = null;
            pendingTurnInteractive = false;
            if (pendingTurnTimer !== null) {
                clearTimeout(pendingTurnTimer);
                pendingTurnTimer = null;
            }
        }
        function isActiveServerTurn(c: TurnConfig | null): boolean {
            if (!c || !hasValidTurnCfg(c)) return false;
            if (typeof c.expiresAt === 'number' && Date.now() >= c.expiresAt - 60000) return false;
            return true;
        }
        function writeMicLease(active: boolean): void {
            var util = window.lmUtil;
            if (!util || typeof util.lsGet !== 'function' || typeof util.lsSet !== 'function') return;
            try {
                if (!active) {
                    var cur = util.lsGet(MIC_LEASE_KEY);
                    if (cur && cur.indexOf(tabId + ':') === 0) util.lsSet(MIC_LEASE_KEY, '');
                    return;
                }
                util.lsSet(MIC_LEASE_KEY, tabId + ':' + String(Date.now() + MIC_LEASE_TTL_MS));
            } catch (_) { }
        }
        function syncMicLease(): void {
            if (mesh && mesh.mode === 'speak') {
                writeMicLease(true);
                if (leaseTimer === null) {
                    leaseTimer = setInterval(function () {
                        if (mesh && mesh.mode === 'speak') writeMicLease(true);
                        else if (leaseTimer !== null) { clearInterval(leaseTimer); leaseTimer = null; }
                    }, MIC_LEASE_RENEW_MS);
                    if (leaseTimer && typeof (leaseTimer as unknown as { unref?: () => void }).unref === 'function') {
                        (leaseTimer as unknown as { unref: () => void }).unref();
                    }
                }
            } else {
                if (leaseTimer !== null) { clearInterval(leaseTimer); leaseTimer = null; }
                writeMicLease(false);
            }
        }
        // One lease key serves every tab: when the tab named in it stops (its OFF empties it) while
        // another tab still speaks, that tab writes it again at once (the storage event), so a tab
        // opened meanwhile does not auto-restore its microphone; the 30 s renewal is the fallback.
        function onLeaseStorage(): void {
            if (!mesh || mesh.mode !== 'speak') return;
            var util = window.lmUtil;
            if (!util || typeof util.lsGet !== 'function') return;
            try {
                var raw = util.lsGet(MIC_LEASE_KEY);
                var sep = raw ? raw.indexOf(':') : -1;
                if (!raw || sep <= 0 || !(Number(raw.slice(sep + 1)) > Date.now())) writeMicLease(true);
            } catch (_) { }
        }
        function anotherTabOwnsMicLease(): boolean {
            var util = window.lmUtil;
            if (!util || typeof util.lsGet !== 'function') return false;
            try {
                var raw = util.lsGet(MIC_LEASE_KEY);
                if (!raw) return false;
                var sep = raw.indexOf(':');
                if (sep <= 0) return false;
                var owner = raw.slice(0, sep);
                var exp = Number(raw.slice(sep + 1));
                return owner !== tabId && isFinite(exp) && exp > Date.now();
            } catch (_) { return false; }
        }
        function microphoneWanted(): boolean {
            return window.defaultmapsettings ? window.defaultmapsettings.voiceMicrophone === true : prefMicFallback;
        }
        function speakerWanted(): boolean {
            return window.defaultmapsettings ? window.defaultmapsettings.voiceSpeaker !== false : prefSpeakerFallback;
        }
        function rememberMic(on: boolean): void {
            prefMicFallback = on;
            if (typeof lmSettingSet === 'function') lmSettingSet('voiceMicrophone', on, 'voice microphone');
        }
        function rememberSpeaker(on: boolean): void {
            prefSpeakerFallback = on;
            if (typeof lmSettingSet === 'function') lmSettingSet('voiceSpeaker', on, 'voice speaker');
        }
        function relayReady(): boolean {
            var ws = window.ogarioWS;
            return !!(ws && ws.canSendVoice && ws.canSendVoice());
        }

        function ensureTurnCfg(): TurnConfig {
            if (!turnCfg) turnCfg = readTurnCfg();
            if (hasValidTurnCfg(turnCfg)) return turnCfg;
            // The server's TURN credentials fill in the missing server, never the player's choice:
            // with Relay-Only (policy 'relay') the route stays relay-only (no direct P2P, no STUN).
            if (isActiveServerTurn(serverTurnCfg)) {
                if (serverTurnCfg!.policy !== turnCfg.policy) serverTurnCfg!.policy = turnCfg.policy;
                return serverTurnCfg!;
            }
            return turnCfg;
        }

        function requestServerTurnCfg(): boolean {
            if (!relayReady()) return false;
            return sendVoiceFrame(encodeTurnRequestFrame());
        }

        function sendVoiceFrame(buf: ArrayBuffer): boolean {
            var ws = window.ogarioWS;
            if (!ws || typeof ws.sendVoiceNow !== 'function') return false;
            return ws.sendVoiceNow(buf);
        }

        var mesh!: LegendVoiceMesh;
        mesh = new LegendVoiceMesh({
            getConfig: function (): RTCConfiguration {
                var cfg = ensureTurnCfg();
                var passNow = mesh ? mesh.passphrase : '';
                var relayOnly: boolean = cfg.policy === 'relay' || !currentTagAndTrusted(passNow);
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
            },
            sendMembership: function (mode, relayOnly, pass): boolean {
                if (mode === 'off') return sendVoiceFrame(encodeMembershipFrame('off', false, ''));
                if (!sendVoiceFrame(encodeMembershipFrame(mode, relayOnly, pass))) {
                    throw new Error(tr('lmx.vr.relayUnavailable'));
                }
                return true;
            },
            sendSignal: function (sig): boolean {
                if (sig.epoch !== (mesh.roster ? mesh.roster.epoch : '')) return false;
                return sendVoiceFrame(encodeSignalFrame(sig));
            },
            isRelayOnly: function () {
                var cfg = ensureTurnCfg();
                return cfg.policy === 'relay' || !currentTagAndTrusted(mesh.passphrase);
            },
            isBlockedNick: function (nick) {
                var app = window.application;
                return !!(app && typeof app.isChatNickMuted === 'function' && nick && app.isChatNickMuted(-1, nick));
            },
            onUpdate: function () {
                // A confirmed membership ends a failed-listen episode.
                if (mesh.mode !== 'off' && mesh.membershipConfirmed && (listenFailures || listenGaveUp)) {
                    listenFailures = 0;
                    listenGaveUp = false;
                }
                syncMicLease();
                syncTurnRenewal();
                renderHud();
            },
            onMicEnded: stopMicrophone,
            onListenFailed: function () { onListenFailed(); },
            onError: function (msg) {
                renderHud();
                warn(msg);
            },
            speakingEnabled: function () {
                var s = window.defaultmapsettings;
                return !s || s.voiceShowSpeaking !== false;
            },
            onSpeaking: publishSpeakers
        });

        // Show who is speaking: the speaking teammates' nicks for the on-cell marker (frame-step.js)
        // and the team list (app-hud.js), stamped so a stopped poll shows nothing. The team list is
        // redrawn only when the set changes (its own refresh runs once a second).
        function publishSpeakers(list: VoiceSpeaker[], changed: boolean): void {
            LM.voice!.remoteSpeakers = list;
            LM.voice!.remoteSpeakersAt = Date.now();
            if (!changed) return;
            var app = window.application;
            if (app && typeof app.displayTop5 === 'function') {
                try { app.displayTop5(); } catch (_) { }
            }
        }

        function warn(msg: string): void {
            if (window.toastr && msg) window.toastr.warning(esc(msg));
        }

        // Renews server TURN credentials before they expire while voice is active, so peers created
        // later (a new member, a rebuilt peer) get valid ones. One owner: syncTurnRenewal arms it
        // when voice becomes active with expiring server credentials and disposes of it when voice
        // is off (no request while inactive); a reply re-arms it. A request that cannot be sent or
        // gets no reply is retried a bounded number of times, then the user is told once.
        function turnRenewalNeeded(): boolean {
            return mesh.mode !== 'off' && !!serverTurnCfg && typeof serverTurnCfg.expiresAt === 'number';
        }
        function clearTurnRenewal(): void {
            if (turnRenewTimer !== null) { clearTimeout(turnRenewTimer); turnRenewTimer = null; }
            if (turnRenewReplyTimer !== null) { clearTimeout(turnRenewReplyTimer); turnRenewReplyTimer = null; }
            turnRenewAttempts = 0;
            turnRenewGaveUp = false;
        }
        function scheduleTurnRenewal(delay: number): void {
            if (turnRenewTimer !== null) clearTimeout(turnRenewTimer);
            var rt = setTimeout(function () {
                if (turnRenewTimer !== rt) return;
                turnRenewTimer = null;
                renewTurnNow();
            }, delay);
            if (rt && typeof (rt as unknown as { unref?: () => void }).unref === 'function') {
                (rt as unknown as { unref: () => void }).unref();
            }
            turnRenewTimer = rt;
        }
        function armTurnRenewal(): void {
            if (turnRenewTimer !== null) { clearTimeout(turnRenewTimer); turnRenewTimer = null; }
            var exp = serverTurnCfg ? serverTurnCfg.expiresAt : undefined;
            if (typeof exp !== 'number') return;
            var left = exp - Date.now();
            scheduleTurnRenewal(Math.max(60000, left - Math.min(TURN_RENEW_BEFORE_MS, Math.floor(left / 2))));
        }
        function renewTurnNow(): void {
            if (!turnRenewalNeeded()) { clearTurnRenewal(); return; }
            if (turnRenewAttempts >= TURN_RENEW_MAX_ATTEMPTS) {
                turnRenewGaveUp = true;
                warn(tr('lmx.vr.signalFailed'));
                return;
            }
            var attempt = ++turnRenewAttempts;
            var retry = function () { scheduleTurnRenewal(TURN_RENEW_RETRY_MS * Math.pow(2, attempt - 1)); };
            if (!requestServerTurnCfg()) { retry(); return; }
            var wt = setTimeout(function () {
                if (turnRenewReplyTimer !== wt) return;
                turnRenewReplyTimer = null;
                if (turnRenewalNeeded()) retry();
                else clearTurnRenewal();
            }, TURN_RENEW_REPLY_MS);
            if (wt && typeof (wt as unknown as { unref?: () => void }).unref === 'function') {
                (wt as unknown as { unref: () => void }).unref();
            }
            turnRenewReplyTimer = wt;
        }
        function syncTurnRenewal(): void {
            if (!turnRenewalNeeded()) {
                if (turnRenewTimer !== null || turnRenewReplyTimer !== null || turnRenewAttempts || turnRenewGaveUp) clearTurnRenewal();
                return;
            }
            if (turnRenewTimer === null && turnRenewReplyTimer === null && !turnRenewGaveUp) armTurnRenewal();
        }
        // A fresh server reply ends any renewal in flight and starts the next cycle.
        function onServerTurnReply(): void {
            clearTurnRenewal();
            syncTurnRenewal();
        }

        // 'turn': relay-only without a usable TURN server (a request may be pending); 'denied': no
        // consent for a direct route. A non-interactive restore keeps the saved preference on 'turn'.
        // Whether a join with this passphrase takes the direct route (needs the consent below).
        function directRouteFor(pass: string): boolean {
            return !(ensureTurnCfg().policy === 'relay' || !currentTagAndTrusted(pass));
        }

        // The first-use consent for a direct route: given before, or asked now when prompt is true
        // (only inside a press: a window.confirm blocks the page).
        function directConsent(prompt: boolean): boolean {
            var consented = sessionDirectConsent;
            try { if (!consented && window.lmUtil && window.lmUtil.lsGet(PRIVACY_CONSENT_KEY) === '1') consented = true; } catch (_) { }
            if (consented) return true;
            if (!prompt || typeof window.confirm !== 'function') return false;
            if (!window.confirm(tr('lmx.vr.directConsent'))) return false;
            sessionDirectConsent = true;
            try { window.lmUtil && window.lmUtil.lsSet(PRIVACY_CONSENT_KEY, '1'); } catch (_) { }
            return true;
        }

        // noPrompt: a press continued later (the relay connected after it, #229 V2) never opens the
        // consent window during play; the press itself asked before the relay connect.
        function preflightPrivacy(pass: string, interactive: boolean, waitKind?: 'mic' | 'listen', noPrompt?: boolean): 'ok' | 'turn' | 'denied' {
            var cfg = ensureTurnCfg();
            var trusted = currentTagAndTrusted(pass);
            var relayOnly = cfg.policy === 'relay' || !trusted;
            if (relayOnly && !hasValidTurnCfg(cfg)) {
                if (waitKind && relayReady() && requestServerTurnCfg()) {
                    clearTurnWait();
                    pendingTurnAction = waitKind;
                    pendingTurnInteractive = interactive;
                    var t = setTimeout(function () {
                        if (pendingTurnTimer !== t) return;
                        pendingTurnTimer = null;
                        var kind = pendingTurnAction;
                        pendingTurnAction = null;
                        if (kind === 'mic') {
                            renderHud();
                            warn(tr(trusted ? 'lmx.vr.needTurnRelay' : 'lmx.vr.publicNeedsTurn'));
                        } else if (kind === 'listen') {
                            onListenFailed(trusted ? 'lmx.vr.needTurnRelay' : 'lmx.vr.publicNeedsTurn');
                        }
                    }, 1500);
                    if (t && typeof (t as unknown as { unref?: () => void }).unref === 'function') {
                        (t as unknown as { unref: () => void }).unref();
                    }
                    pendingTurnTimer = t;
                } else {
                    if (interactive) warn(tr(trusted ? 'lmx.vr.needTurnRelay' : 'lmx.vr.publicNeedsTurn'));
                    // A listen whose TURN request could not be sent takes the same bounded retry as one
                    // whose request got no reply: the latch holds, so availability packets add nothing.
                    if (waitKind === 'listen') onListenFailed(trusted ? 'lmx.vr.needTurnRelay' : 'lmx.vr.publicNeedsTurn');
                }
                return 'turn';
            }
            if (relayOnly && serverTurnCfg && isActiveServerTurn(serverTurnCfg) &&
                typeof serverTurnCfg.expiresAt === 'number' && Date.now() >= serverTurnCfg.expiresAt - TURN_RENEW_BEFORE_MS) {
                requestServerTurnCfg();
            }
            if (!relayOnly && !directConsent(interactive && !noPrompt)) return 'denied';
            return 'ok';
        }

        function setOutput(): void {
            if (mesh.deafened === speakerWanted()) mesh.setDeafened(!speakerWanted());
        }

        function maybeListen(interactive: boolean): void {
            setOutput();
            // One TURN request at a time: a listen wait already pending is not restarted.
            if (!speakerWanted() || !availability || mesh.mode !== 'off' ||
                pendingOperation === mesh.operation || restorePending ||
                pendingVoiceConnectAction === 'mic' || pendingTurnAction !== null ||
                listenAttempted || !relayReady()) return;
            if (preflightPrivacy(mesh.passphrase, interactive, 'listen') !== 'ok') return;
            // A join that fails keeps the latch: onListenFailed owns its retry.
            listenAttempted = true;
            mesh.listen();
        }

        function stopMicrophone(): void {
            cancelMicActivation();
            clearTurnWait();
            // Keep the existing listener membership when the speaker is enabled.
            if (speakerWanted() && mesh.mode !== 'off') mesh.listen();
            else mesh.leave();
            syncMicLease();
            rememberMic(false);
            renderHud();
            maybeListen(false);
        }

        function startMicrophone(interactive: boolean, deferred?: boolean): void {
            clearVoiceConnectWait();
            clearTurnWait();
            if (mesh.mode === 'speak' || pendingOperation === mesh.operation) return;
            if (!relayReady()) {
                var ws = window.ogarioWS;
                if (interactive && ws && typeof ws.ensureVoiceSocket === 'function') {
                    // #229 V2 (LM-R01): the first-use consent is asked here, inside the press, before the
                    // relay connect; the continuation in onRoomReady never opens it during play.
                    if (directRouteFor(mesh.passphrase) && !directConsent(true)) {
                        renderHud();
                        return;
                    }
                }
                if (interactive && ws && typeof ws.ensureVoiceSocket === 'function' && ws.ensureVoiceSocket()) {
                    pendingVoiceConnectAction = 'mic';
                    var vt = setTimeout(function () {
                        if (pendingVoiceConnectTimer !== vt) return;
                        pendingVoiceConnectTimer = null;
                        var act = pendingVoiceConnectAction;
                        pendingVoiceConnectAction = null;
                        if (act === 'mic') {
                            renderHud();
                            warn(tr('lmx.vr.relayUnavailable'));
                        }
                    }, 4000);
                    if (vt && typeof (vt as unknown as { unref?: () => void }).unref === 'function') {
                        (vt as unknown as { unref: () => void }).unref();
                    }
                    pendingVoiceConnectTimer = vt;
                    renderHud();
                    return;
                }
                if (interactive) warn(tr('lmx.vr.relayUnavailable'));
                return;
            }
            // A restore waits for server TURN like a press does (the reply resumes it); missing TURN
            // keeps the saved preference, only a real denial clears it.
            var privacy = preflightPrivacy(mesh.passphrase, interactive, 'mic', deferred);
            if (privacy !== 'ok') {
                if (!interactive && privacy === 'denied') rememberMic(false);
                renderHud();
                return;
            }
            mesh.setMuted(false);
            mesh.setPushToTalk(false);
            setOutput();
            var op = mesh.operation + 1;
            pendingOperation = op;
            var starting = mesh.enableMicrophone();
            renderHud();
            void starting.finally(function () {
                if (pendingOperation !== op) return;
                pendingOperation = -1;
                inTabMicSession = mesh.mode === 'speak';
                syncMicLease();
                rememberMic(mesh.mode === 'speak');
                if (mesh.mode === 'off') listenAttempted = false;
                renderHud();
                maybeListen(false);
            });
        }

        function micActivationPending(): boolean {
            return pendingOperation === mesh.operation || restorePending ||
                pendingVoiceConnectAction === 'mic' || pendingTurnAction === 'mic';
        }

        function toggleVoice(): void {
            // A second press cancels any pending activation (permission, relay connect or TURN
            // request); a late answer then finds no pending action and cannot reopen the mic.
            if (mesh.mode === 'speak' || micActivationPending()) {
                stopMicrophone();
            } else {
                startMicrophone(true);
            }
        }

        function toggleSpeaker(): void {
            rememberSpeaker(!speakerWanted());
            setOutput();
            listenAttempted = false;
            clearListenRetry();
            if (!speakerWanted() && mesh.mode === 'listen' && pendingOperation !== mesh.operation) mesh.leave();
            else if (speakerWanted()) {
                if (mesh.playbackBlocked) mesh.retryPlayback();
                maybeListen(true);
            }
            renderHud();
        }

        function onRoomReady(): void {
            setOutput();
            renderHud();
            if (!relayReady()) return;
            if (pendingVoiceConnectAction === 'mic') {
                clearVoiceConnectWait();
                startMicrophone(true, true);
                return;
            }
            maybeListen(false);
            if (!microphoneWanted() || restoreAttempted ||
                mesh.mode === 'speak' || pendingOperation === mesh.operation) return;
            restoreAttempted = true;
            if (inTabMicSession) {
                startMicrophone(false);
                return;
            }
            if (anotherTabOwnsMicLease()) {
                maybeListen(false);
                return;
            }
            // A remembered preference must not grant microphone permission on a new browser/device.
            var op = mesh.operation;
            if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
                rememberMic(false);
                renderHud();
                maybeListen(false);
                return;
            }
            restorePending = true;
            var generation = ++restoreGeneration;
            void navigator.permissions.query({ name: 'microphone' as PermissionName }).then(function (permission) {
                if (generation !== restoreGeneration || op !== mesh.operation || !relayReady() || !microphoneWanted()) return;
                if (permission.state === 'granted') startMicrophone(false);
                else rememberMic(false);
            }).catch(function () {
                if (generation === restoreGeneration && op === mesh.operation && microphoneWanted()) rememberMic(false);
            }).finally(function () {
                // A reset or manual toggle owns the newer operation.
                if (generation !== restoreGeneration) return;
                restorePending = false;
                renderHud();
                maybeListen(false);
            });
        }

        function onRelayPacket(buf: ArrayBuffer, pktGen?: number): void {
            if (!buf || buf.byteLength < 2) return;
            if (typeof pktGen === 'number') {
                if (connGen && pktGen < connGen) return;
                connGen = pktGen;
            }
            var v = new DataView(buf);
            if (v.getUint8(0) !== 48) return;
            var sub = v.getUint8(1);
            var raw = new Uint8Array(buf);
            if (sub === 2) {
                try {
                    var roster = JSON.parse(utf8Decode(raw.subarray(2))) as VoiceRoster;
                    mesh.applyRoster(roster);
                } catch (_) { }
            } else if (sub === 3 && buf.byteLength >= 5) {
                var active = v.getUint8(2) !== 0;
                if (active !== availability) {
                    listenAttempted = false;
                    clearListenRetry();
                }
                availability = active;
                // A relay packet is not a press: it never asks for the direct-route consent (a blocking
                // window.confirm in the middle of a game, again on every later availability after a
                // No). Without consent the player joins by pressing the speaker or the microphone.
                maybeListen(false);
            } else if (sub === 4) {
                try {
                    var sig = JSON.parse(utf8Decode(raw.subarray(2))) as VoiceSignal;
                    mesh.receive(sig);
                } catch (_) { }
            } else if (sub === 5 && buf.byteLength >= 3) {
                var code = v.getUint8(2);
                var msgMap: Record<number, string> = {
                    1: 'lmx.vr.errNotJoined',
                    2: 'lmx.vr.errRoomFull',
                    3: 'lmx.vr.errInactive',
                    4: 'lmx.vr.errRate',
                    5: 'lmx.vr.errStale',
                    6: 'lmx.vr.publicNeedsTurn',
                    7: 'lmx.vr.signalFailed'
                };
                warn(tr(msgMap[code] || 'lmx.vr.signalFailed'));
                if (code === 1 || code === 2 || code === 3 || code === 6 || !mesh.membershipConfirmed) {
                    clearTurnWait();
                    pendingOperation = -1;
                    var wasSpeaking = mesh.mode === 'speak';
                    mesh.reset();
                    syncMicLease();
                    syncTurnRenewal();
                    if (wasSpeaking || code === 1 || code === 2 || code === 3 || code === 6) inTabMicSession = false;
                    if (wasSpeaking) rememberMic(false);
                }
                renderHud();
            } else if (sub === 6) {
                try {
                    var parsedTurn = JSON.parse(utf8Decode(raw.subarray(2))) as Partial<TurnConfig>;
                    if (parsedTurn && typeof parsedTurn === 'object') {
                        var validUrls = normalizeTurnUrls(parsedTurn.url, parsedTurn.urls);
                        if (validUrls.length > 0 && typeof parsedTurn.username === 'string' && typeof parsedTurn.credential === 'string') {
                            serverTurnCfg = {
                                url: validUrls[0]!,
                                urls: validUrls,
                                username: parsedTurn.username.trim().slice(0, 128),
                                credential: parsedTurn.credential.trim().slice(0, 128),
                                policy: 'direct',
                                expiresAt: typeof parsedTurn.expiresAt === 'number' && isFinite(parsedTurn.expiresAt) ? parsedTurn.expiresAt : undefined
                            };
                            onServerTurnReply();
                            var resumeKind = pendingTurnAction;
                            var resumeInteractive = pendingTurnInteractive;
                            clearTurnWait();
                            if (resumeKind === 'mic') {
                                if (resumeInteractive || microphoneWanted()) startMicrophone(resumeInteractive);
                                else renderHud();
                            }
                            else if (resumeKind === 'listen') { listenAttempted = false; maybeListen(false); }
                        }
                    }
                } catch (_) { }
            }
        }

        function onTransportReset(kind?: 'transport' | 'room', pktGen?: number): void {
            if (typeof pktGen === 'number') {
                if (kind === 'transport' && connGen && pktGen < connGen) return;
                if (kind === 'transport') connGen = pktGen + 1;
            }
            if (kind === 'transport') {
                serverTurnCfg = null;
                clearTurnRenewal();
            }
            clearVoiceConnectWait();
            clearTurnWait();
            pendingOperation = -1;
            availability = false;
            listenAttempted = false;
            clearListenRetry();
            restoreAttempted = false;
            restorePending = false;
            ++restoreGeneration;
            mesh.stalePreOffEpoch = kind === 'room' && mesh.roster && mesh.roster.epoch ? mesh.roster.epoch : null;
            mesh.reset(kind === 'room');
            syncMicLease();
            syncTurnRenewal();
            renderHud();
        }

        function renderHud(): void {
            function renderButton(id: string, iconId: string, on: boolean, confirmed: boolean, busy: boolean, labelKey: string, icon: string): void {
                var btn = document.getElementById(id);
                var glyph = document.getElementById(iconId);
                if (!btn || !glyph) return;
                glyph.className = 'fa ' + icon;
                btn.style.opacity = on ? (confirmed ? '1' : '.65') : (busy ? '.65' : '.45');
                var label = tr(labelKey) + ' · ' + tr(on ? 'misc.mobile.powerOn' : 'misc.mobile.powerOff');
                btn.setAttribute('aria-pressed', String(on && confirmed));
                btn.setAttribute('aria-busy', String(busy));
                btn.setAttribute('aria-label', label);
                btn.setAttribute('title', label);
                if (btn.getAttribute('data-original-title') != null) {
                    btn.setAttribute('data-original-title', label);
                }
            }
            var on = mesh.mode === 'speak';
            var confirmed = on && mesh.membershipConfirmed;
            var pending = micActivationPending() || (on && !mesh.membershipConfirmed);
            renderButton('VoiceBtn', 'VoiceMicIcon', on, confirmed, pending, 'lmx.vr.microphone', on ? 'fa-microphone' : 'fa-microphone-slash');
            renderButton('VoiceSpeakerBtn', 'VoiceSpeakerIcon', speakerWanted(), true, false, 'lmx.vr.speaker', speakerWanted() ? 'fa-volume-up' : 'fa-volume-off');
        }

        function mountHud(): void {
            function bind(id: string, action: () => void): void {
                var btn = document.getElementById(id);
                if (!btn || boundButtons.has(btn)) return;
                boundButtons.add(btn);
                btn.addEventListener('click', function (ev) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    action();
                    if (btn && typeof btn.blur === 'function') btn.blur();
                });
            }
            bind('VoiceBtn', toggleVoice);
            bind('VoiceSpeakerBtn', toggleSpeaker);
            renderHud();
        }

        function bindSuppression(): void {
            if (typeof window.addEventListener !== 'function') return;
            window.addEventListener('blur', function () {
                if (mesh.txState.pushToTalk) mesh.setInputSuppressed(true);
            });
            window.addEventListener('focus', function () { mesh.setInputSuppressed(false); });
            document.addEventListener('visibilitychange', function () {
                if (document.hidden) {
                    if (mesh.txState.pushToTalk) mesh.setInputSuppressed(true);
                } else {
                    mesh.setInputSuppressed(false);
                }
            });
            document.addEventListener('focusin', function (ev) {
                var t = ev.target as HTMLElement | null;
                if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
                    mesh.setPttHeld(false);
                }
            });
            var unlockPlayback = function () { if (speakerWanted() && mesh.playbackBlocked) mesh.retryPlayback(); };
            document.addEventListener('pointerdown', unlockPlayback);
            document.addEventListener('keydown', unlockPlayback);
            window.addEventListener('pagehide', function () {
                clearVoiceConnectWait();
                clearTurnWait();
                pendingOperation = -1;
                restorePending = false;
                ++restoreGeneration;
                // A page restored from the back-forward cache is a new session for the microphone:
                // it is reopened only through the permission and lease checks of a cold restore.
                inTabMicSession = false;
                mesh.leave();
                syncMicLease();
                renderHud();
            });
            window.addEventListener('pageshow', function (ev) {
                if (!ev.persisted) return;
                listenAttempted = false;
                restoreAttempted = false;
                // If the relay socket did not survive, its reconnect reports room readiness itself.
                if (relayReady()) onRoomReady();
                else renderHud();
            });
        }

        return {
            mesh: mesh,
            VoiceCapture: VoiceCapture,
            VoiceWorkQueue: VoiceWorkQueue,
            LegendVoiceMesh: LegendVoiceMesh,
            shouldTransmit: shouldTransmit,
            applyTransmission: applyTransmission,
            inspectVoiceRoute: inspectVoiceRoute,
            readInboundLevel: readInboundLevel,
            stepSpeaking: stepSpeaking,
            newSpeakState: newSpeakState,
            estimateVoiceMesh: estimateVoiceMesh,
            encodeMembershipFrame: encodeMembershipFrame,
            encodeSignalFrame: encodeSignalFrame,
            onRelayPacket: onRelayPacket,
            onTransportReset: onTransportReset,
            onRoomReady: onRoomReady,
            setPttHeld: function (held: boolean) { mesh.setPttHeld(held); },
            toggleMute: toggleVoice,
            init: function () {
                if (!initialized) {
                    initialized = true;
                    bindSuppression();
                    // Renew the microphone lease when the tab is hidden or shown again: a hidden
                    // tab's renewal timer may be throttled. pagehide and OFF release it.
                    if (typeof document.addEventListener === 'function') {
                        document.addEventListener('visibilitychange', syncMicLease);
                    }
                    if (typeof window.addEventListener === 'function') window.addEventListener('storage', onLeaseStorage);
                    if (window.LMEvents && typeof window.LMEvents.on === 'function') {
                        window.LMEvents.on('settingsChange', function (d) {
                            if (!d) return;
                            if (d.key === 'voiceSpeaker') {
                                setOutput();
                                clearListenRetry();
                                listenAttempted = false;
                                if (!speakerWanted() && mesh.mode === 'listen' && pendingOperation !== mesh.operation) mesh.leave();
                                else maybeListen(false);
                                renderHud();
                            } else if (d.key === 'voiceShowSpeaking') {
                                mesh.syncSpeaking();
                            } else if (d.key === 'voiceMicrophone') {
                                if (microphoneWanted()) onRoomReady();
                                else {
                                    // The same cancellation as the HUD button (#192 VR-N13): also a
                                    // start waiting for the Agile socket, whose readiness would
                                    // otherwise still open the microphone.
                                    var wasActive = mesh.mode === 'speak' || pendingOperation === mesh.operation;
                                    cancelMicActivation();
                                    if (wasActive) {
                                        if (speakerWanted() && mesh.mode !== 'off') mesh.listen();
                                        else mesh.leave();
                                    }
                                    syncMicLease();
                                    maybeListen(false);
                                }
                                renderHud();
                            }
                        });
                    }
                    if (window._lmHooks && typeof window._lmHooks.on === 'function') {
                        window._lmHooks.on('chatMuteChanged', function () { mesh.syncBlockedPeers(); });
                    }
                }
                mountHud();
                onRoomReady();
            }
        };
    }

    var controller = buildController();
    LM.voice.roomInit = controller.init;
    LM.voice.onRelayPacket = controller.onRelayPacket;
    LM.voice.onTransportReset = controller.onTransportReset;
    LM.voice.onRoomReady = controller.onRoomReady;
    LM.voice.setPttHeld = controller.setPttHeld;
    LM.voice.toggleMute = controller.toggleMute;
    LM.voice.estimateVoiceMesh = estimateVoiceMesh;
    (LM.voice as unknown as Record<string, unknown>)['_room'] = controller;

    if (typeof document !== 'undefined' && (document.readyState === 'complete' || document.readyState === 'interactive')) {
        controller.init();
    } else if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('DOMContentLoaded', controller.init);
    }
})();
