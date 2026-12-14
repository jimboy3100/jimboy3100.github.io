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

    // #246: the engine (mesh, capture, signal queue, speaking poll, frame codecs) is the shared core of
    // modules/voice/voice-core.js; this file is Legend Mod's in-game adapter (HUD buttons, settings, the relay
    // wrapper of standby-server.js, the microphone lease between tabs). Without the core, in-game voice stays off.
    var core = window.LmVoiceCore;
    if (!core) return;
    var C = core;

    type TurnConfig = LmVoiceTurnConfig;
    type VoiceSpeaker = LmVoiceSpeaker;
    type VoiceMesh = InstanceType<typeof LmVoiceCoreLib.LegendVoiceMesh>;

    // A listen join that failed (not sent, no confirmation, no TURN reply) is retried after 5 and 10 s,
    // then the user is told once; a change of availability, room or speaker setting starts over.
    var MAX_LISTEN_RETRIES = 2;
    var LISTEN_RETRY_BASE_MS = 5000;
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
    var TURN_CFG_KEY = 'lmVoiceTurnCfg';
    var PRIVACY_CONSENT_KEY = 'lmVoiceDirectConsent';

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

    // The player's own TURN server (Settings, localStorage lmVoiceTurnCfg), if any.
    function readTurnCfg(): TurnConfig {
        var def: TurnConfig = { url: '', urls: [], username: '', credential: '', policy: 'direct' };
        try {
            var raw = window.lmUtil && typeof window.lmUtil.lsGet === 'function' ? window.lmUtil.lsGet(TURN_CFG_KEY) : null;
            if (!raw) return def;
            var obj = JSON.parse(raw) as Partial<TurnConfig>;
            if (obj && typeof obj === 'object') {
                var urls = C.normalizeTurnUrls(obj.url, obj.urls);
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

    function currentTagAndTrusted(pass: string): boolean {
        var tagEl = document.getElementById('clantag') as HTMLInputElement | null;
        var tag = tagEl ? String(tagEl.value || '').trim() : String(window.ogarcopythelb && window.ogarcopythelb.clanTag || '').trim();
        return tag.length > 0 || pass.trim().length > 0;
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
            if (C.hasValidTurnCfg(turnCfg)) return turnCfg;
            // The server's TURN credentials fill in the missing server, never the player's choice:
            // with Relay-Only (policy 'relay') the route stays relay-only (no direct P2P, no STUN).
            if (C.isActiveServerTurn(serverTurnCfg)) {
                if (serverTurnCfg!.policy !== turnCfg.policy) serverTurnCfg!.policy = turnCfg.policy;
                return serverTurnCfg!;
            }
            return turnCfg;
        }

        function requestServerTurnCfg(): boolean {
            if (!relayReady()) return false;
            return sendVoiceFrame(C.encodeTurnRequestFrame());
        }

        function sendVoiceFrame(buf: ArrayBuffer): boolean {
            var ws = window.ogarioWS;
            if (!ws || typeof ws.sendVoiceNow !== 'function') return false;
            return ws.sendVoiceNow(buf);
        }

        var mesh!: VoiceMesh;
        mesh = new C.LegendVoiceMesh({
            getConfig: function (): RTCConfiguration {
                var cfg = ensureTurnCfg();
                var passNow = mesh ? mesh.passphrase : '';
                var relayOnly: boolean = cfg.policy === 'relay' || !currentTagAndTrusted(passNow);
                return C.buildIceConfig(cfg, relayOnly);
            },
            sendMembership: function (mode, relayOnly, pass): boolean {
                if (mode === 'off') return sendVoiceFrame(C.encodeMembershipFrame('off', false, ''));
                if (!sendVoiceFrame(C.encodeMembershipFrame(mode, relayOnly, pass))) {
                    throw new Error(tr('lmx.vr.relayUnavailable'));
                }
                return true;
            },
            sendSignal: function (sig): boolean {
                if (sig.epoch !== (mesh.roster ? mesh.roster.epoch : '')) return false;
                return sendVoiceFrame(C.encodeSignalFrame(sig));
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
            onSpeaking: publishSpeakers,
            // #225 3E: the speaking poll's report into the profiler, only while a capture runs
            qualityNet: function () {
                return window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
            }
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
            if (relayOnly && !C.hasValidTurnCfg(cfg)) {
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
            if (relayOnly && serverTurnCfg && C.isActiveServerTurn(serverTurnCfg) &&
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
            var ev = C.parseRelayPacket(buf);
            if (!ev) return;
            if (ev.kind === 'roster') {
                try { mesh.applyRoster(ev.roster); } catch (_) { }
            } else if (ev.kind === 'availability') {
                var active = ev.active;
                if (active !== availability) {
                    listenAttempted = false;
                    clearListenRetry();
                }
                availability = active;
                // A relay packet is not a press: it never asks for the direct-route consent (a blocking
                // window.confirm in the middle of a game, again on every later availability after a
                // No). Without consent the player joins by pressing the speaker or the microphone.
                maybeListen(false);
            } else if (ev.kind === 'signal') {
                try { mesh.receive(ev.signal); } catch (_) { }
            } else if (ev.kind === 'reject') {
                var code = ev.code;
                warn(C.rejectText(code));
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
            } else if (ev.kind === 'turn') {
                serverTurnCfg = ev.turn;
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
            VoiceCapture: C.VoiceCapture,
            VoiceWorkQueue: C.VoiceWorkQueue,
            LegendVoiceMesh: C.LegendVoiceMesh,
            shouldTransmit: C.shouldTransmit,
            applyTransmission: C.applyTransmission,
            inspectVoiceRoute: C.inspectVoiceRoute,
            readInboundLevel: C.readInboundLevel,
            stepSpeaking: C.stepSpeaking,
            newSpeakState: C.newSpeakState,
            estimateVoiceMesh: C.estimateVoiceMesh,
            encodeMembershipFrame: C.encodeMembershipFrame,
            encodeSignalFrame: C.encodeSignalFrame,
            onRelayPacket: onRelayPacket,
            onTransportReset: onTransportReset,
            onRoomReady: onRoomReady,
            // #245: the player's direct-route choice, read only (camera skins follow it; it never asks)
            directAllowed: function (): boolean { return ensureTurnCfg().policy !== 'relay' && directConsent(false); },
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
    LM.voice.directAllowed = controller.directAllowed;
    LM.voice.setPttHeld = controller.setPttHeld;
    LM.voice.toggleMute = controller.toggleMute;
    LM.voice.estimateVoiceMesh = C.estimateVoiceMesh;
    (LM.voice as unknown as Record<string, unknown>)['_room'] = controller;

    if (typeof document !== 'undefined' && (document.readyState === 'complete' || document.readyState === 'interactive')) {
        controller.init();
    } else if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('DOMContentLoaded', controller.init);
    }
})();
