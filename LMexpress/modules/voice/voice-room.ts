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
    var DEFAULT_STUN_URL = 'stun:stun.l.google.com:19302';
    var TURN_CFG_KEY = 'lmVoiceTurnCfg';
    var PRIVACY_CONSENT_KEY = 'lmVoiceDirectConsent';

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
        username: string;
        credential: string;
        policy: VoicePrivacyPolicy;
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
        sender: RTCRtpSender;
        audio: HTMLAudioElement;
        pending: RTCIceCandidateInit[];
        queue: VoiceWorkQueue;
        volume: number;
        localMuted: boolean;
        nick: string;
        mode: VoiceMode;
        route: VoiceRoute | null;
        playbackBlocked: boolean;
    }

    class LegendVoiceMesh {
        peers = new Map<string, MeshPeer>();
        roster: VoiceRoster | null = null;
        capture = new VoiceCapture();
        mode: VoiceMode = 'off';
        operation = 0;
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
        playbackBlocked = false;
        private configFn: () => RTCConfiguration;
        private sendMembershipFn: (mode: VoiceMode, relayOnly: boolean, passphrase: string) => void;
        private sendSignalFn: (sig: VoiceSignal) => void;
        private isRelayOnlyFn: () => boolean;
        private isBlockedNickFn: (nick: string) => boolean;
        private onUpdateFn: () => void;
        private onErrorFn: (msg: string) => void;

        constructor(opts: {
            getConfig: () => RTCConfiguration;
            sendMembership: (mode: VoiceMode, relayOnly: boolean, passphrase: string) => void;
            sendSignal: (sig: VoiceSignal) => void;
            isRelayOnly: () => boolean;
            isBlockedNick: (nick: string) => boolean;
            onUpdate: () => void;
            onError: (msg: string) => void;
        }) {
            this.configFn = opts.getConfig;
            this.sendMembershipFn = opts.sendMembership;
            this.sendSignalFn = opts.sendSignal;
            this.isRelayOnlyFn = opts.isRelayOnly;
            this.isBlockedNickFn = opts.isBlockedNick;
            this.onUpdateFn = opts.onUpdate;
            this.onErrorFn = opts.onError;
        }

        async enableMicrophone(): Promise<void> {
            var op = ++this.operation;
            var track: MediaStreamTrack | null = null;
            try {
                track = await this.capture.open(function (this: LegendVoiceMesh) {
                    if (this.mode === 'speak') this.listen();
                }.bind(this));
            } catch (err) {
                if (op === this.operation) {
                    this.reset();
                    this.onErrorFn(err instanceof Error ? err.message : tr('lmx.vr.micBlocked'));
                }
                return;
            }
            if (!track || op !== this.operation) {
                if (op !== this.operation) this.capture.close();
                return;
            }
            this.mode = 'speak';
            this.txState.joined = true;
            this.txState.microphoneEnabled = true;
            applyTransmission(track, this.txState);
            this.updateTracks();
            try {
                this.sendMembershipFn('speak', this.isRelayOnlyFn(), this.passphrase);
            } catch (err) {
                this.reset();
                this.onErrorFn(err instanceof Error ? err.message : tr('lmx.vr.signalFailed'));
            }
            this.onUpdateFn();
        }

        listen(): void {
            ++this.operation;
            this.capture.close();
            this.mode = 'listen';
            this.txState.joined = true;
            this.txState.microphoneEnabled = false;
            this.txState.keyHeld = false;
            this.updateTracks();
            try {
                this.sendMembershipFn('listen', this.isRelayOnlyFn(), this.passphrase);
            } catch (err) {
                this.reset();
                this.onErrorFn(err instanceof Error ? err.message : tr('lmx.vr.signalFailed'));
            }
            this.onUpdateFn();
        }

        setMuted(muted: boolean): void {
            this.txState.muted = muted;
            applyTransmission(this.capture.track, this.txState);
            this.onUpdateFn();
        }

        setPushToTalk(on: boolean): void {
            this.txState.pushToTalk = on;
            if (!on) this.txState.keyHeld = false;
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

        retryPlayback(): void {
            this.playbackBlocked = false;
            var self = this;
            this.peers.forEach(function (p) {
                p.playbackBlocked = false;
                if (p.audio.srcObject && typeof p.audio.play === 'function') {
                    void p.audio.play().catch(function () {
                        p.playbackBlocked = true;
                        self.playbackBlocked = true;
                        self.onUpdateFn();
                    });
                }
            });
            this.onUpdateFn();
        }

        leave(): void {
            this.reset();
            try { this.sendMembershipFn('off', false, ''); } catch (_) { }
            this.onUpdateFn();
        }

        reset(): void {
            ++this.operation;
            this.mode = 'off';
            this.txState.joined = false;
            this.txState.microphoneEnabled = false;
            this.txState.keyHeld = false;
            this.playbackBlocked = false;
            this.capture.close();
            this.closeAll();
            this.roster = null;
        }

        applyRoster(next: VoiceRoster): void {
            if (next.phase === 'off' || !next.self || next.peers.length > MAX_VOICE_PARTICIPANTS) {
                if (this.mode !== 'off') this.reset();
                this.onUpdateFn();
                return;
            }
            if (this.mode === 'off') return;
            var selfPresent = next.peers.some(function (p) { return p.id === next.self; });
            if (!selfPresent) {
                this.leave();
                return;
            }
            var old = this.roster;
            if (old && old.epoch === next.epoch && next.revision <= old.revision) return;
            if (old && (old.epoch !== next.epoch || old.self !== next.self)) this.closeAll();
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
            wanted.forEach(function (this: LegendVoiceMesh, peerInfo: VoicePeerInfo, id: string) {
                var existing = this.peers.get(id);
                if (existing) {
                    existing.nick = peerInfo.nick;
                    existing.mode = peerInfo.mode;
                    this.syncAudioOutput(existing);
                } else {
                    this.createPeer(peerInfo, next);
                }
            }.bind(this));
            this.onUpdateFn();
        }

        receive(signal: VoiceSignal): void {
            var roster = this.roster;
            if (!roster || !roster.active || signal.epoch !== roster.epoch) return;
            var peerEntry = this.peers.get(signal.peer);
            if (!peerEntry) return;
            var p = peerEntry;
            var self = this;
            var ok = p.queue.enqueue(async function (isCurrent) {
                if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                var pc = p.pc;
                if (signal.description) {
                    var expected = roster!.self < signal.peer ? 'answer' : 'offer';
                    if (signal.description.type !== expected || pc.remoteDescription) return;
                    await pc.setRemoteDescription(signal.description);
                    if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                    var buffered = p.pending.splice(0);
                    for (var i = 0; i < buffered.length; i++) {
                        await pc.addIceCandidate(buffered[i]!);
                        if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                    }
                    if (expected === 'offer') {
                        var answer = await pc.createAnswer();
                        if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                        await pc.setLocalDescription(answer);
                        if (!isCurrent() || self.peers.get(signal.peer) !== p) return;
                        var ld = pc.localDescription;
                        if (ld) {
                            self.sendSignalFn({
                                epoch: roster!.epoch,
                                peer: signal.peer,
                                description: typeof ld.toJSON === 'function' ? ld.toJSON() : { type: ld.type, sdp: ld.sdp }
                            });
                        }
                    }
                } else if (signal.candidate) {
                    if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate);
                    else if (p.pending.length < MAX_SIGNAL_QUEUE) p.pending.push(signal.candidate);
                }
            }, function () {
                self.closePeer(signal.peer);
                self.onErrorFn(tr('lmx.vr.signalFailed'));
            });
            if (!ok) {
                this.closePeer(signal.peer);
                this.onErrorFn(tr('lmx.vr.signalOverflow'));
            }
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
                    await p.sender.replaceTrack(track);
                }, function () {
                    self.closePeer(id);
                })) {
                    self.closePeer(id);
                }
            });
        }

        private createPeer(info: VoicePeerInfo, roster: VoiceRoster): void {
            if (typeof RTCPeerConnection === 'undefined') return;
            var pc = new RTCPeerConnection(this.configFn());
            var audio = document.createElement('audio');
            audio.autoplay = true;
            audio.hidden = true;
            if (document.body) document.body.append(audio);
            var sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
            var pref = this.peerPrefs.get(info.id) || { volume: 1, muted: false };
            var p: MeshPeer = {
                pc: pc,
                sender: sender,
                audio: audio,
                pending: [],
                queue: new VoiceWorkQueue(MAX_SIGNAL_QUEUE),
                volume: pref.volume,
                localMuted: pref.muted,
                nick: info.nick,
                mode: info.mode,
                route: null,
                playbackBlocked: false
            };
            this.syncAudioOutput(p);
            this.peers.set(info.id, p);
            var self = this;

            pc.ontrack = function (ev) {
                if (self.peers.get(info.id) !== p) return;
                if (typeof MediaStream !== 'undefined') audio.srcObject = new MediaStream([ev.track]);
                if (typeof audio.play === 'function') {
                    void audio.play().catch(function () {
                        p.playbackBlocked = true;
                        self.playbackBlocked = true;
                        self.onUpdateFn();
                    });
                }
            };
            pc.onicecandidate = function (ev) {
                if (!ev.candidate || self.peers.get(info.id) !== p) return;
                try {
                    self.sendSignalFn({
                        epoch: roster.epoch,
                        peer: info.id,
                        candidate: typeof ev.candidate.toJSON === 'function' ? ev.candidate.toJSON() : {
                            candidate: ev.candidate.candidate,
                            sdpMid: ev.candidate.sdpMid,
                            sdpMLineIndex: ev.candidate.sdpMLineIndex
                        }
                    });
                } catch (_) { }
            };
            pc.onconnectionstatechange = function () {
                if (self.peers.get(info.id) !== p) return;
                if (pc.connectionState === 'connected') {
                    void inspectVoiceRoute(pc).then(function (r) {
                        if (self.peers.get(info.id) === p) {
                            p.route = r;
                            self.onUpdateFn();
                        }
                    }).catch(function () { });
                } else if (pc.connectionState === 'failed') {
                    self.closePeer(info.id);
                    self.onErrorFn(tr('lmx.vr.peerFailed'));
                }
            };

            p.queue.enqueue(async function (isCurrent) {
                if (!isCurrent() || self.peers.get(info.id) !== p) return;
                await sender.replaceTrack(self.capture.track);
                if (!isCurrent() || self.peers.get(info.id) !== p) return;
                if (roster.self < info.id) {
                    var offer = await pc.createOffer();
                    if (!isCurrent() || self.peers.get(info.id) !== p) return;
                    await pc.setLocalDescription(offer);
                    if (!isCurrent() || self.peers.get(info.id) !== p) return;
                    var offerDesc = pc.localDescription;
                    if (offerDesc) {
                        self.sendSignalFn({
                            epoch: roster.epoch,
                            peer: info.id,
                            description: typeof offerDesc.toJSON === 'function' ? offerDesc.toJSON() : { type: offerDesc.type, sdp: offerDesc.sdp }
                        });
                    }
                }
            }, function () {
                self.closePeer(info.id);
                self.onErrorFn(tr('lmx.vr.signalFailed'));
            });
        }

        private closePeer(id: string): void {
            var p = this.peers.get(id);
            if (!p) return;
            this.peers.delete(id);
            p.queue.invalidate();
            p.pc.ontrack = null;
            p.pc.onicecandidate = null;
            p.pc.onconnectionstatechange = null;
            try { p.pc.close(); } catch (_) { }
            try { p.audio.pause(); } catch (_) { }
            p.audio.srcObject = null;
            if (typeof p.audio.remove === 'function') p.audio.remove();
            p.pending.length = 0;
        }

        private closeAll(): void {
            var keys = Array.from(this.peers.keys());
            for (var i = 0; i < keys.length; i++) this.closePeer(keys[i]!);
        }
    }

    function readTurnCfg(): TurnConfig {
        var def: TurnConfig = { url: '', username: '', credential: '', policy: 'direct' };
        try {
            var raw = window.lmUtil && typeof window.lmUtil.lsGet === 'function' ? window.lmUtil.lsGet(TURN_CFG_KEY) : null;
            if (!raw) return def;
            var obj = JSON.parse(raw) as Partial<TurnConfig>;
            if (obj && typeof obj === 'object') {
                if (typeof obj.url === 'string') def.url = obj.url.trim().slice(0, 256);
                if (typeof obj.username === 'string') def.username = obj.username.trim().slice(0, 128);
                if (typeof obj.credential === 'string') def.credential = obj.credential.trim().slice(0, 128);
                if (obj.policy === 'relay' || obj.policy === 'direct') def.policy = obj.policy;
            }
        } catch (_) { }
        return def;
    }

    function saveTurnCfg(cfg: TurnConfig): void {
        try {
            if (window.lmUtil && typeof window.lmUtil.lsSet === 'function') {
                window.lmUtil.lsSet(TURN_CFG_KEY, JSON.stringify(cfg));
            }
        } catch (_) { }
    }

    function hasValidTurnUrl(url: string): boolean {
        return /^turns?:[^/\s]+(?::\d+)?(?:\?.*)?$/i.test(url.trim());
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

    function buildController() {
        var connGen = 0;
        var availActive = false;
        var availCount = 0;
        var lastError = '';
        var drawerOpen = false;
        var showTurnForm = false;
        var turnCfg: TurnConfig | null = null;
        var speaking = false;
        var meterTimer: ReturnType<typeof setInterval> | null = null;
        var audioCtx: { close?: () => void; createMediaStreamSource?: (s: MediaStream) => { connect(n: unknown): void }; createAnalyser?: () => { fftSize: number; getByteTimeDomainData(a: Uint8Array): void } } | null = null;
        var analyser: { fftSize: number; getByteTimeDomainData(a: Uint8Array): void } | null = null;
        var meterBuf: Uint8Array | null = null;

        function ensureTurnCfg(): TurnConfig {
            if (!turnCfg) turnCfg = readTurnCfg();
            return turnCfg;
        }

        function stopMeter(): void {
            if (meterTimer !== null) { clearInterval(meterTimer); meterTimer = null; }
            speaking = false;
            analyser = null;
            meterBuf = null;
            if (audioCtx && typeof audioCtx.close === 'function') {
                try { audioCtx.close(); } catch (_) { }
            }
            audioCtx = null;
        }

        function syncMeter(): void {
            var stream = mesh.capture.currentStream;
            if (mesh.mode !== 'speak' || !stream || !mesh.capture.track) {
                stopMeter();
                return;
            }
            if (meterTimer !== null) return;
            var Ctor = (window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown }).AudioContext ||
                (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext;
            if (typeof Ctor !== 'function') return;
            try {
                var ctx = new (Ctor as new () => { close?: () => void; createMediaStreamSource(s: MediaStream): { connect(n: unknown): void }; createAnalyser(): { fftSize: number; getByteTimeDomainData(a: Uint8Array): void } })();
                var src = ctx.createMediaStreamSource(stream);
                var an = ctx.createAnalyser();
                an.fftSize = 256;
                src.connect(an);
                audioCtx = ctx;
                analyser = an;
                meterBuf = new Uint8Array(an.fftSize);
                meterTimer = setInterval(function () {
                    if (!analyser || !meterBuf || mesh.mode !== 'speak') { stopMeter(); return; }
                    if (!shouldTransmit(mesh.txState)) {
                        if (speaking) { speaking = false; renderHud(); }
                        return;
                    }
                    analyser.getByteTimeDomainData(meterBuf);
                    var peak = 0;
                    for (var i = 0; i < meterBuf.length; i++) {
                        var d = Math.abs(meterBuf[i]! - 128);
                        if (d > peak) peak = d;
                    }
                    var nextSpeak = peak > 4;
                    if (nextSpeak !== speaking) { speaking = nextSpeak; renderHud(); }
                }, 125);
            } catch (_) { }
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
                if (hasValidTurnUrl(cfg.url)) {
                    var turn: RTCIceServer = { urls: cfg.url };
                    if (cfg.username) turn.username = cfg.username;
                    if (cfg.credential) turn.credential = cfg.credential;
                    iceServers.push(turn);
                }
                return relayOnly
                    ? { iceServers: iceServers, iceTransportPolicy: 'relay' }
                    : { iceServers: iceServers };
            },
            sendMembership: function (mode, relayOnly, pass) {
                if (mode === 'off') {
                    sendVoiceFrame(encodeMembershipFrame('off', false, ''));
                    return;
                }
                if (!sendVoiceFrame(encodeMembershipFrame(mode, relayOnly, pass))) {
                    throw new Error(tr('lmx.vr.relayUnavailable'));
                }
            },
            sendSignal: function (sig) {
                if (sig.epoch !== (mesh.roster ? mesh.roster.epoch : '')) return;
                sendVoiceFrame(encodeSignalFrame(sig));
            },
            isRelayOnly: function () {
                var cfg = ensureTurnCfg();
                return cfg.policy === 'relay' || !currentTagAndTrusted(mesh.passphrase);
            },
            isBlockedNick: function (nick) {
                var app = window.application;
                return !!(app && typeof app.isChatNickMuted === 'function' && nick && app.isChatNickMuted(0, nick));
            },
            onUpdate: function () {
                syncMeter();
                renderHud();
            },
            onError: function (msg) {
                lastError = msg;
                renderHud();
                if (window.toastr && msg) window.toastr.warning(esc(msg));
            }
        });

        function preflightPrivacy(pass: string): boolean {
            var cfg = ensureTurnCfg();
            var trusted = currentTagAndTrusted(pass);
            var relayOnly = cfg.policy === 'relay' || !trusted;
            if (relayOnly && !hasValidTurnUrl(cfg.url)) {
                lastError = tr(trusted ? 'lmx.vr.needTurnRelay' : 'lmx.vr.publicNeedsTurn');
                showTurnForm = true;
                drawerOpen = true;
                renderHud();
                return false;
            }
            if (!relayOnly) {
                var consented = false;
                try { consented = !!(window.lmUtil && window.lmUtil.lsGet(PRIVACY_CONSENT_KEY) === '1'); } catch (_) { }
                if (!consented) {
                    var ok = typeof window.confirm === 'function' ? window.confirm(tr('lmx.vr.directConsent')) : true;
                    if (!ok) return false;
                    try { window.lmUtil && window.lmUtil.lsSet(PRIVACY_CONSENT_KEY, '1'); } catch (_) { }
                }
            }
            lastError = '';
            return true;
        }

        function startSpeak(): void {
            var passInput = document.getElementById('lm-vr-pass') as HTMLInputElement | null;
            if (passInput) mesh.passphrase = passInput.value.trim();
            if (!preflightPrivacy(mesh.passphrase)) return;
            void mesh.enableMicrophone();
        }

        function startListen(): void {
            var passInput = document.getElementById('lm-vr-pass') as HTMLInputElement | null;
            if (passInput) mesh.passphrase = passInput.value.trim();
            if (!preflightPrivacy(mesh.passphrase)) return;
            mesh.listen();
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
                    lastError = '';
                    mesh.applyRoster(roster);
                } catch (_) { }
            } else if (sub === 3 && buf.byteLength >= 5) {
                availActive = v.getUint8(2) !== 0;
                availCount = v.getUint8(3);
                renderHud();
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
                lastError = tr(msgMap[code] || 'lmx.vr.signalFailed');
                if (code === 1 || code === 2 || code === 3 || code === 6) mesh.reset();
                renderHud();
            }
        }

        function onTransportReset(kind?: 'transport' | 'room', pktGen?: number): void {
            if (typeof pktGen === 'number') {
                if (kind === 'transport' && connGen && pktGen < connGen) return;
                if (kind === 'transport') connGen = pktGen + 1;
            }
            availActive = false;
            availCount = 0;
            mesh.reset();
            stopMeter();
            renderHud();
        }

        function renderHud(): void {
            var root = document.getElementById('lm-voice-hud');
            if (!root) return;
            var pill = document.getElementById('lm-voice-pill');
            var panel = document.getElementById('lm-voice-panel');
            if (!pill || !panel) return;

            var statusText = tr('lmx.vr.inactive');
            if (mesh.mode !== 'off') {
                if (!mesh.roster) statusText = tr('lmx.vr.connecting');
                else if (!mesh.roster.active) statusText = tr('lmx.vr.suspended');
                else statusText = tr('lmx.vr.activeCount', { n: mesh.roster.peers.length });
            } else if (availActive) {
                statusText = tr('lmx.vr.availableCount', { n: availCount });
            }
            pill.textContent = tr('lmx.vr.button') + (statusText ? ' · ' + statusText : '');
            pill.setAttribute('data-voice-state', mesh.mode !== 'off' ? (mesh.roster?.active ? 'active' : 'wait') : (availActive ? 'avail' : 'idle'));
            panel.style.display = drawerOpen ? 'block' : 'none';
            if (!drawerOpen) return;

            var cfg = ensureTurnCfg();
            var html: string[] = [];
            html.push('<div class="lm-vr-row"><strong class="lm-vr-status">' + esc(statusText) + '</strong>' +
                (speaking ? ' <span class="lm-vr-live">' + esc(tr('lmx.vr.speaking')) + '</span>' : '') + '</div>');
            if (lastError) html.push('<div class="lm-vr-err">' + esc(lastError) + '</div>');
            if (mesh.playbackBlocked) {
                html.push('<button type="button" id="lm-vr-unlock" class="btn btn-xs btn-warning">' + esc(tr('lmx.vr.unlockAudio')) + '</button>');
            }

            html.push('<div class="lm-vr-actions">');
            if (mesh.mode !== 'speak') {
                html.push('<button type="button" id="lm-vr-speak" class="btn btn-xs btn-success">' + esc(tr('lmx.vr.startMic')) + '</button>');
            }
            if (mesh.mode !== 'listen' && (availActive || mesh.mode === 'speak')) {
                html.push('<button type="button" id="lm-vr-listen" class="btn btn-xs btn-info">' + esc(tr('lmx.vr.listenOnly')) + '</button>');
            }
            if (mesh.mode !== 'off') {
                html.push('<button type="button" id="lm-vr-leave" class="btn btn-xs btn-danger">' + esc(tr('lmx.vr.leave')) + '</button>');
            }
            html.push('</div>');

            if (mesh.mode !== 'off') {
                html.push('<div class="lm-vr-toggles">');
                if (mesh.mode === 'speak') {
                    html.push('<button type="button" id="lm-vr-mute" class="btn btn-xs ' + (mesh.txState.muted ? 'btn-warning' : 'btn-default') + '">' + esc(tr(mesh.txState.muted ? 'lmx.vr.unmute' : 'lmx.vr.mute')) + '</button>');
                    html.push('<button type="button" id="lm-vr-ptt" class="btn btn-xs ' + (mesh.txState.pushToTalk ? 'btn-primary' : 'btn-default') + '">' + esc(tr('lmx.vr.ptt')) + '</button>');
                }
                html.push('<button type="button" id="lm-vr-deafen" class="btn btn-xs ' + (mesh.deafened ? 'btn-warning' : 'btn-default') + '">' + esc(tr(mesh.deafened ? 'lmx.vr.undeafen' : 'lmx.vr.deafen')) + '</button>');
                html.push('</div>');
            }

            html.push('<div class="lm-vr-privacy"><label><input type="checkbox" id="lm-vr-relay-only"' + (cfg.policy === 'relay' ? ' checked' : '') + '/> ' + esc(tr('lmx.vr.relayOnly')) + '</label>' +
                ' <a href="#" id="lm-vr-turn-toggle">' + esc(tr('lmx.vr.turnSettings')) + '</a></div>');

            html.push('<div class="lm-vr-pass-wrap"><input id="lm-vr-pass" type="password" maxlength="64" class="form-control input-sm" placeholder="' + esc(tr('lmx.vr.passPlaceholder')) + '" value="' + esc(mesh.passphrase) + '"/></div>');

            if (showTurnForm) {
                html.push('<div class="lm-vr-turn-box">' +
                    '<input id="lm-vr-turn-url" type="text" class="form-control input-sm" placeholder="turns:turn.example.com:5349" value="' + esc(cfg.url) + '"/>' +
                    '<input id="lm-vr-turn-user" type="text" class="form-control input-sm" placeholder="' + esc(tr('lmx.vr.turnUser')) + '" value="' + esc(cfg.username) + '"/>' +
                    '<input id="lm-vr-turn-cred" type="password" class="form-control input-sm" placeholder="' + esc(tr('lmx.vr.turnPass')) + '" value="' + esc(cfg.credential) + '"/>' +
                    '<button type="button" id="lm-vr-turn-save" class="btn btn-xs btn-primary">' + esc(tr('lmx.vr.save')) + '</button></div>');
            }

            if (mesh.roster && mesh.roster.peers.length > 0) {
                html.push('<ul class="lm-vr-peers">');
                for (var i = 0; i < mesh.roster.peers.length; i++) {
                    var rp = mesh.roster.peers[i]!;
                    var isSelf = rp.id === mesh.roster.self;
                    var mp = mesh.peers.get(rp.id);
                    var routeLabel = mp && mp.route ? (mp.route.relayed === true ? 'TURN' : mp.route.relayed === false ? 'P2P' : '?') : '';
                    html.push('<li class="lm-vr-peer"><span>' + esc(rp.nick || rp.id) + (isSelf ? ' (' + esc(tr('lmx.vr.you')) + ')' : '') + ' [' + esc(rp.mode) + (routeLabel ? ' · ' + routeLabel : '') + ']</span>');
                    if (!isSelf && mp) {
                        html.push('<div class="lm-vr-peer-ctl"><input type="range" class="lm-vr-vol" data-peer="' + esc(rp.id) + '" min="0" max="100" value="' + Math.round(mp.volume * 100) + '"/>' +
                            '<button type="button" class="btn btn-xs lm-vr-peer-mute ' + (mp.localMuted ? 'btn-warning' : 'btn-default') + '" data-peer="' + esc(rp.id) + '">' + esc(tr(mp.localMuted ? 'lmx.vr.unmute' : 'lmx.vr.mute')) + '</button></div>');
                    }
                    html.push('</li>');
                }
                html.push('</ul>');
            }

            panel.innerHTML = html.join('');
        }

        function bindPanelEvents(panel: HTMLElement): void {
            panel.addEventListener('click', function (ev) {
                var target = ev.target as HTMLElement | null;
                if (!target) return;
                ev.stopPropagation();
                if (target.id === 'lm-vr-speak') { startSpeak(); return; }
                if (target.id === 'lm-vr-listen') { startListen(); return; }
                if (target.id === 'lm-vr-leave') { mesh.leave(); return; }
                if (target.id === 'lm-vr-mute') { mesh.setMuted(!mesh.txState.muted); return; }
                if (target.id === 'lm-vr-ptt') { mesh.setPushToTalk(!mesh.txState.pushToTalk); return; }
                if (target.id === 'lm-vr-deafen') { mesh.setDeafened(!mesh.deafened); return; }
                if (target.id === 'lm-vr-unlock') { mesh.retryPlayback(); return; }
                if (target.id === 'lm-vr-turn-toggle') { ev.preventDefault(); showTurnForm = !showTurnForm; renderHud(); return; }
                if (target.id === 'lm-vr-turn-save') {
                    var cfg = ensureTurnCfg();
                    var u = document.getElementById('lm-vr-turn-url') as HTMLInputElement | null;
                    var usr = document.getElementById('lm-vr-turn-user') as HTMLInputElement | null;
                    var crd = document.getElementById('lm-vr-turn-cred') as HTMLInputElement | null;
                    if (u) cfg.url = u.value.trim().slice(0, 256);
                    if (usr) cfg.username = usr.value.trim().slice(0, 128);
                    if (crd) cfg.credential = crd.value.trim().slice(0, 128);
                    saveTurnCfg(cfg);
                    showTurnForm = false;
                    renderHud();
                    return;
                }
                var peerId = target.getAttribute('data-peer');
                if (peerId && target.classList.contains('lm-vr-peer-mute')) {
                    var mp = mesh.peers.get(peerId);
                    mesh.setPeerMuted(peerId, !(mp && mp.localMuted));
                }
            });
            panel.addEventListener('change', function (ev) {
                var target = ev.target as HTMLInputElement | null;
                if (!target) return;
                if (target.id === 'lm-vr-relay-only') {
                    var cfg = ensureTurnCfg();
                    cfg.policy = target.checked ? 'relay' : 'direct';
                    saveTurnCfg(cfg);
                    renderHud();
                }
            });
            panel.addEventListener('input', function (ev) {
                var target = ev.target as HTMLInputElement | null;
                if (!target) return;
                if (target.id === 'lm-vr-pass') {
                    mesh.passphrase = target.value.trim();
                    return;
                }
                var pid = target.getAttribute('data-peer');
                if (pid && target.classList.contains('lm-vr-vol')) {
                    mesh.setPeerVolume(pid, Number(target.value) / 100);
                }
            });
            panel.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
        }

        function ensureStyles(): void {
            if (document.getElementById('lm-voice-room-css')) return;
            var style = document.createElement('style');
            style.id = 'lm-voice-room-css';
            style.textContent =
                '#lm-voice-hud{margin-top:4px;font-size:12px;pointer-events:auto;}' +
                '#lm-voice-pill{width:100%;min-height:28px;border:1px solid rgba(255,255,255,.22);border-radius:4px;background:rgba(0,0,0,.45);color:#fff;padding:3px 8px;cursor:pointer;text-align:left;}' +
                '#lm-voice-pill[data-voice-state="active"]{border-color:#2ecc71;color:#d6ffdf;}' +
                '#lm-voice-pill[data-voice-state="avail"]{border-color:#3498db;color:#d8f0ff;}' +
                '#lm-voice-panel{margin-top:4px;padding:6px;border:1px solid rgba(255,255,255,.2);border-radius:4px;background:rgba(12,16,22,.88);color:#fff;max-height:240px;overflow-y:auto;}' +
                '#lm-voice-panel .lm-vr-actions,#lm-voice-panel .lm-vr-toggles{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;}' +
                '#lm-voice-panel .lm-vr-err{color:#ff8080;margin:4px 0;font-size:11px;}' +
                '#lm-voice-panel .lm-vr-live{color:#2ecc71;font-weight:700;}' +
                '#lm-voice-panel .lm-vr-peers{list-style:none;margin:4px 0 0;padding:0;}' +
                '#lm-voice-panel .lm-vr-peer{padding:3px 0;border-top:1px solid rgba(255,255,255,.08);}' +
                '#lm-voice-panel .lm-vr-peer-ctl{display:flex;align-items:center;gap:4px;margin-top:2px;}' +
                '#lm-voice-panel .lm-vr-vol{flex:1;height:16px;}' +
                '#lm-voice-panel .lm-vr-turn-box input,#lm-vr-panel .lm-vr-pass-wrap input{margin:3px 0;}';
            if (document.head) document.head.appendChild(style);
        }

        function mountHud(): void {
            if (document.getElementById('lm-voice-hud')) return;
            var host = document.getElementById('top5-hud') || document.getElementById('message-box');
            if (!host) return;
            ensureStyles();
            var wrap = document.createElement('div');
            wrap.id = 'lm-voice-hud';
            var pill = document.createElement('button');
            pill.id = 'lm-voice-pill';
            pill.type = 'button';
            pill.addEventListener('click', function (ev) {
                ev.stopPropagation();
                drawerOpen = !drawerOpen;
                renderHud();
            });
            var panel = document.createElement('div');
            panel.id = 'lm-voice-panel';
            panel.style.display = 'none';
            bindPanelEvents(panel);
            wrap.append(pill, panel);
            host.appendChild(wrap);
            renderHud();
        }

        function bindSuppression(): void {
            if (typeof window.addEventListener !== 'function') return;
            window.addEventListener('blur', function () { mesh.setInputSuppressed(true); });
            window.addEventListener('focus', function () { mesh.setInputSuppressed(false); });
            document.addEventListener('visibilitychange', function () {
                if (document.hidden) mesh.setInputSuppressed(true);
                else mesh.setInputSuppressed(false);
            });
            document.addEventListener('focusin', function (ev) {
                var t = ev.target as HTMLElement | null;
                if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
                    mesh.setPttHeld(false);
                }
            });
            window.addEventListener('pagehide', function () { mesh.leave(); });
        }

        return {
            mesh: mesh,
            VoiceCapture: VoiceCapture,
            VoiceWorkQueue: VoiceWorkQueue,
            LegendVoiceMesh: LegendVoiceMesh,
            shouldTransmit: shouldTransmit,
            applyTransmission: applyTransmission,
            inspectVoiceRoute: inspectVoiceRoute,
            estimateVoiceMesh: estimateVoiceMesh,
            encodeMembershipFrame: encodeMembershipFrame,
            encodeSignalFrame: encodeSignalFrame,
            onRelayPacket: onRelayPacket,
            onTransportReset: onTransportReset,
            setPttHeld: function (held: boolean) { mesh.setPttHeld(held); },
            toggleMute: function () { if (mesh.mode !== 'off') mesh.setMuted(!mesh.txState.muted); },
            init: function () {
                bindSuppression();
                mountHud();
                if (!document.getElementById('lm-voice-hud') && document.body && typeof MutationObserver !== 'undefined') {
                    var obs = new MutationObserver(function () {
                        if (document.getElementById('top5-hud') || document.getElementById('message-box')) {
                            obs.disconnect();
                            mountHud();
                        }
                    });
                    obs.observe(document.body, { childList: true, subtree: true });
                }
            }
        };
    }

    var controller = buildController();
    LM.voice.roomInit = controller.init;
    LM.voice.onRelayPacket = controller.onRelayPacket;
    LM.voice.onTransportReset = controller.onTransportReset;
    LM.voice.setPttHeld = controller.setPttHeld;
    LM.voice.toggleMute = controller.toggleMute;
    LM.voice.estimateVoiceMesh = estimateVoiceMesh;
    (LM.voice as unknown as Record<string, unknown>)._room = controller;

    if (typeof document !== 'undefined' && (document.readyState === 'complete' || document.readyState === 'interactive')) {
        controller.init();
    } else if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('DOMContentLoaded', controller.init);
    }
})();
