// @ts-check
/* Mini Scripts (#195): the actions of the Mini Scripts row above the minimap (#scripting-hud, its
 * button #MiniScripts), which replace the old Copy Names panel.
 *
 *  - Connection Diagnostics (LM.ui.miniDiag): a short recording (30, 60 or 120 s) of the readings
 *    the page already makes (FPS window, native ping pong, game packets per window, the age of the
 *    last world update, the team relay's state), one sample a second, with the problems seen in it
 *    and a summary the player can copy. It reads drawRender / window.legendmod / the relay wrapper
 *    once a second while it records: no hook in a packet or frame path, no new ping, no request,
 *    nothing stored. Only fixed fields and numbers go into the report (no host, token, nick, id).
 *  - Leaderboard History (LM.ui.miniHistory): the changes of the main connection's top 10 seen
 *    while it records (entered, left, rank, repeated names), read from the Spectator Director's
 *    one leaderboard recorder (LMDirector.boards, #195 MS-R05): one observation and one comparison
 *    per board, two views. A name is a name on the board, not a player; nothing is said about
 *    joins, leaves or deaths. At most 256 changes and 15 minutes, this connection only, nothing stored.
 *  - Streamer Mode (LM.ui.streamer): the one Streamer Mode (owner decision 2026-12-12), saved as the
 *    setting streamMode (on after a reload, turned on by the Streamer preset), switched by the eye by
 *    the nick and by this row's button. It hides private information on screen (server and party
 *    fields, room codes and passwords, account details, chat, private notices) with one class on
 *    <html> (css/ogario.v3.css), blurs the nick, clan tag and skin URL as the old Stream mode did, and
 *    blocks the chat box and the share buttons. It changes no other setting: turned off, everything
 *    shows as its owner left it.
 *
 * Idle, none of them has a timer or a listener; the row's buttons are bound in boot/event-bindings.js.
 * Depends on: i18n/i18n-bridge.js (_lmxT), utils/clipboard.js (LM.utils.copyText); the Director
 * (modules/director.js, loaded at boot) for the leaderboard recorder.
 */
(function () {
    'use strict';
    if (window._lmMiniScriptsLoaded) return;
    window._lmMiniScriptsLoaded = true;

    var LM: LmModules = window.LM || (window.LM = {});
    var ui: LmUi = LM.ui || (LM.ui = {});

    function T(k: string, v?: LmShopI18nVars): string {
        return typeof window._lmxT === 'function' ? window._lmxT(k, v) : k;
    }

    /* ═══ Connection Diagnostics: the recorder (pure, injected clock and timer) ═══ */

    var DIAG_SAMPLE_CAP = 121, DIAG_OBS_CAP = 121, DIAG_EVENT_CAP = 64, DIAG_PERIOD = 1000;
    var DIAG_DURATIONS: readonly number[] = [30, 60, 120];
    var RELAY_STATES: readonly LmMiniRelay[] = ['off', 'connecting', 'open', 'ready', 'room'];
    var EVENT_KINDS: readonly LmMiniDiagKind[] = ['gameDown', 'gameReady', 'worldGap', 'worldOk', 'fpsDrop', 'fpsOk', 'pingHigh', 'pingOk', 'relayDown', 'relayOk', 'hidden', 'mark'];
    var STOP_REASONS: readonly LmMiniDiagStop[] = ['manual', 'deadline', 'context', 'pagehide'];

    /** a finite number in [min, max], rounded to 0.1; else null (missing is never 0) */
    function num(v: unknown, min: number, max: number): number | null {
        return typeof v === 'number' && isFinite(v) && v >= min && v <= max ? Math.round(v * 10) / 10 : null;
    }
    function pick<K extends string>(v: unknown, list: readonly K[], fallback: K): K {
        for (var i = 0; i < list.length; i++) if (list[i] === v) return list[i]!;
        return fallback;
    }
    function median(sorted: number[]): number | null {
        if (!sorted.length) return null;
        var m = sorted.length >> 1;
        return sorted.length % 2 ? sorted[m]! : (sorted[m - 1]! + sorted[m]!) / 2;
    }
    /** n, min, median, mean and max of up to DIAG_OBS_CAP values */
    function stats(values: readonly number[]): LmMiniStats {
        var a = values.filter(function (x) { return typeof x === 'number' && isFinite(x); }).slice(0, DIAG_OBS_CAP).sort(function (x, y) { return x - y; });
        if (!a.length) return { n: 0, min: null, median: null, mean: null, max: null };
        var sum = 0;
        for (var i = 0; i < a.length; i++) sum += a[i]!;
        return { n: a.length, min: a[0]!, median: num(median(a), 0, 1e6), mean: num(sum / a.length, 0, 1e6), max: a[a.length - 1]! };
    }

    /* Two bad readings in a row start a problem, two good ones end it; a missing reading changes nothing. */
    function episode() {
        var bad = 0, good = 0, on = false;
        return {
            /** @returns 'start' | 'end' | '' */
            feed: function (isBad: boolean, isGood: boolean): 'start' | 'end' | '' {
                if (!on) {
                    bad = isBad ? bad + 1 : 0;
                    if (bad >= 2) { on = true; good = 0; return 'start'; }
                    return '';
                }
                good = isGood ? good + 1 : 0;
                if (good >= 2) { on = false; bad = 0; return 'end'; }
                return '';
            },
            reset: function () { bad = good = 0; on = false; },
            active: function () { return on; }
        };
    }

    function createDiagRecorder(env: LmMiniDiagEnv): LmMiniDiagRecorder {
        var state: LmMiniDiagState = 'idle';
        var samples: LmMiniDiagSample[] = [], events: LmMiniDiagEvent[] = [];
        var obs: { fps: number[]; ping: number[]; pingApprox: number; pps: number[] } = { fps: [], ping: [], pingApprox: 0, pps: [] };
        var overflow = 0, worldMax: number | null = null, stopReason: LmMiniDiagStop | null = null;
        /* #195 MS-R10: every event of the recording counted per kind, also those past the kept timeline
         * (DIAG_EVENT_CAP), so the conclusion sees them; #195 MS-R11: how many world readings were made */
        var kinds: Partial<Record<LmMiniDiagKind, number>> = {}, worldObs = 0;
        var startedAt = 0, deadline = 0, duration = 0, epoch = 0, lastMark = -Infinity;
        var timer: unknown = null, detach: (() => void) | null = null;
        var hiddenSince: number | null = null, gameDown = false, worldGap = false;
        var last: { fps: number; ping: number; pps: number } = { fps: -Infinity, ping: -Infinity, pps: -Infinity };
        var latest: { fps: number | null; ping: number | null; pingApprox: boolean; pps: number | null; worldAge: number | null; relay: LmMiniRelay } = { fps: null, ping: null, pingApprox: false, pps: null, worldAge: null, relay: 'off' };
        var relayPrev: LmMiniRelay = 'off';
        var fpsEp = episode(), pingEp = episode(), fpsBase: number[] = [], pingBase: number[] = [];

        function rel(at?: number): number { return Math.max(0, Math.round(Math.min(at === undefined ? env.now() : at, deadline) - startedAt)); }
        function clearTimer() { if (timer !== null) env.clearTimer(timer); timer = null; }
        function add(kind: LmMiniDiagKind, value?: number | null) {
            if (state !== 'recording') return;
            kinds[kind] = (kinds[kind] || 0) + 1;
            if (events.length >= DIAG_EVENT_CAP) { overflow++; return; }
            events.push({ t: rel(), kind: kind, value: value == null ? null : num(value, 0, 600000) });
        }
        /* a new baseline after a pause (hidden tab, new connection): the old problems are left open, not "recovered" */
        function rebase() {
            fpsEp.reset(); pingEp.reset(); fpsBase.length = 0; pingBase.length = 0;
            var s = env.stamps();
            last.fps = s.fpsAt; last.ping = s.pingAt; last.pps = s.ppsAt;
        }
        function baseOf(list: number[]): number | null { return list.length >= 3 ? median(list.slice().sort(function (a, b) { return a - b; })) : null; }
        function feedFps(v: number) {
            var base = baseOf(fpsBase);
            var edge = base === null ? '' : fpsEp.feed(v < base * 0.7, v >= base * 0.85);
            if (edge === 'start') add('fpsDrop', v);
            else if (edge === 'end') add('fpsOk', v);
            if (!fpsEp.active() && (base === null || v >= base * 0.85)) { fpsBase.push(v); if (fpsBase.length > 8) fpsBase.shift(); }
        }
        function feedPing(v: number) {
            var base = baseOf(pingBase);
            var high = v >= 150 || (base !== null && v >= base * 2 && v - base >= 50);
            var normal = v < 120 || (base !== null && v <= base * 1.3);
            var edge = pingEp.feed(high, !high && normal);
            if (edge === 'start') add('pingHigh', v);
            else if (edge === 'end') add('pingOk', v);
            if (!pingEp.active() && !high) { pingBase.push(v); if (pingBase.length > 8) pingBase.shift(); }
        }
        /* the readings made since the last sample: each window and each pong counted once */
        function take(): void {
            var r = env.read(), s = env.stamps(), now = env.now();
            latest.fps = null; latest.ping = null; latest.pps = null; latest.pingApprox = false;
            if (s.fpsAt > last.fps && s.fpsAt >= startedAt) {
                last.fps = s.fpsAt;
                var f = num(r.fps, 0, 1000);
                if (f !== null) { latest.fps = f; if (obs.fps.length < DIAG_OBS_CAP) obs.fps.push(f); feedFps(f); }
            }
            if (s.pingAt > last.ping && s.pingAt >= startedAt) {
                last.ping = s.pingAt;
                var p = num(r.ping, 0, 30000);
                if (p !== null) {
                    latest.ping = p; latest.pingApprox = r.pingApprox;
                    /* an approximate pong is counted apart and judged by nothing */
                    if (r.pingApprox) obs.pingApprox++;
                    else { if (obs.ping.length < DIAG_OBS_CAP) obs.ping.push(p); feedPing(p); }
                }
            }
            if (s.ppsAt > last.pps && s.ppsWall >= env.wallStart()) {
                last.pps = s.ppsAt;
                var q = num(r.pps, 0, 100000);
                if (q !== null) { latest.pps = q; if (obs.pps.length < DIAG_OBS_CAP) obs.pps.push(q); }
            }
            latest.worldAge = r.gameOpen ? num(r.worldAge, 0, 600000) : null;
            latest.relay = pick(r.relay, RELAY_STATES, 'off');
            if (latest.worldAge !== null) {
                worldObs++;
                if (worldMax === null || latest.worldAge > worldMax) worldMax = latest.worldAge;
                if (!worldGap && latest.worldAge >= 1500) { worldGap = true; add('worldGap', latest.worldAge); }
                else if (worldGap && latest.worldAge < 500) { worldGap = false; add('worldOk'); }
            }
            var wasReady = relayPrev === 'ready' || relayPrev === 'room', isReady = latest.relay === 'ready' || latest.relay === 'room';
            /* a relay turned off on purpose is no interruption */
            if (wasReady && !isReady && latest.relay !== 'off') add('relayDown');
            else if (!wasReady && isReady && (relayPrev === 'connecting' || relayPrev === 'open') && events.some(function (e) { return e.kind === 'relayDown'; })) add('relayOk');
            relayPrev = latest.relay;
            if (samples.length < DIAG_SAMPLE_CAP) {
                /* an approximate pong is no round trip: not in the ping series (counted apart, pingApprox) */
                samples.push({ t: rel(now), fps: latest.fps, ping: latest.pingApprox ? null : latest.ping, pps: latest.pps, worldAge: latest.worldAge, relay: latest.relay });
            }
        }
        function schedule(owner: number) {
            clearTimer();
            if (state !== 'recording' || owner !== epoch) return;
            var wait = Math.max(1, Math.min(DIAG_PERIOD, deadline - env.now()));
            timer = env.setTimer(function () {
                timer = null;
                if (state !== 'recording' || owner !== epoch) return;
                if (env.now() >= deadline) { stop('deadline'); return; }
                if (!env.live()) { stop('context'); return; }
                if (!env.hidden()) {
                    try { take(); } catch (e) { stop('context'); return; }
                    env.changed();
                }
                schedule(owner);
            }, wait);
        }
        function start(seconds?: number): boolean {
            var sec = seconds === undefined ? 60 : seconds;
            if (state === 'recording' || DIAG_DURATIONS.indexOf(sec) < 0 || env.hidden() || !env.live()) return false;
            reset();
            startedAt = env.now(); deadline = startedAt + sec * 1000; duration = sec * 1000;
            state = 'recording';
            var owner = ++epoch;
            rebase();
            relayPrev = pick(env.read().relay, RELAY_STATES, 'off');
            try { detach = env.attach(api); }
            catch (e) { detach = null; stop('context'); return false; }
            schedule(owner);
            env.changed();
            return true;
        }
        function stop(reason?: LmMiniDiagStop) {
            if (state !== 'recording') return;
            ++epoch;
            clearTimer();
            duration = rel();
            stopReason = env.now() >= deadline ? 'deadline' : pick(reason, STOP_REASONS, 'manual');
            state = 'stopped';
            var off = detach;
            detach = null;
            if (off) { try { off(); } catch (e) { } }
            env.changed();
        }
        function reset() {
            if (state === 'recording') stop('manual');
            ++epoch;
            clearTimer();
            samples = []; events = []; overflow = 0; worldMax = null; stopReason = null; duration = 0; kinds = {}; worldObs = 0;
            obs = { fps: [], ping: [], pingApprox: 0, pps: [] };
            hiddenSince = null; gameDown = false; worldGap = false; lastMark = -Infinity;
            latest = { fps: null, ping: null, pingApprox: false, pps: null, worldAge: null, relay: 'off' };
            fpsEp.reset(); pingEp.reset(); fpsBase.length = 0; pingBase.length = 0;
            if (state !== 'idle') { state = 'idle'; env.changed(); }
        }
        function visibility() {
            if (state !== 'recording') return;
            var now = env.now();
            if (env.hidden()) { if (hiddenSince === null) hiddenSince = now; }
            else if (hiddenSince !== null) {
                add('hidden', (now - hiddenSince) / 1000);
                hiddenSince = null;
                rebase();
            }
        }
        /* #195 MS-R11: what this recording could not judge: frames (fewer than 3 frame windows, the least a
         * drop is measured against), world updates (fewer than 2 world readings) or the ping (fewer than 2
         * native pongs; approximate ones judge nothing) */
        function unseen(): LmMiniDiagMetric[] {
            var out: LmMiniDiagMetric[] = [];
            if (obs.fps.length < 3) out.push('frames');
            if (worldObs < 2) out.push('world');
            if (obs.ping.length < 2) out.push('ping');
            return out;
        }
        function summary(): LmMiniDiagSummary {
            /* #195 MS-R10: the counts of every event, kept in the timeline or not */
            var counts: Partial<Record<LmMiniDiagKind, number>> = {};
            for (var ki = 0; ki < EVENT_KINDS.length; ki++) { var kc = kinds[EVENT_KINDS[ki]!]; if (kc) counts[EVENT_KINDS[ki]!] = kc; }
            var miss = unseen();
            var noFrames = miss.indexOf('frames') >= 0, noWorld = miss.indexOf('world') >= 0;
            var why: LmMiniDiagWhy = 'none';
            var frames = !!counts.fpsDrop, world = !!counts.worldGap;
            /* #195 MS-R11: a conclusion says the other measures were fine only when they were measured */
            if (counts.gameDown) why = 'game';
            else if (frames && world) why = 'both';
            else if (world) why = noFrames ? 'worldOnly' : 'world';
            else if (frames) why = noWorld ? 'framesOnly' : 'frames';
            else if (counts.relayDown) why = 'relay';
            /* #195 review MS-R04: a ping that stayed high is a finding too (after the frame, world and relay ones) */
            else if (counts.pingHigh) why = noFrames || noWorld ? 'latencyOnly' : 'latency';
            /* nothing found, but the frames or the world were not measured: too little to judge */
            else if (noFrames || noWorld) why = 'insufficient';
            return { fps: stats(obs.fps), ping: stats(obs.ping), pingApprox: obs.pingApprox, pps: stats(obs.pps), worldMax: worldMax, counts: counts, overflow: overflow, why: why, unseen: miss };
        }
        /* the report: fixed fields, numbers and the enums above, nothing read from a socket or a name */
        function report(): LmMiniDiagReport {
            var s = summary();
            return {
                schema: 1,
                durationMs: num(state === 'recording' ? rel() : duration, 0, 600000),
                state: state,
                stopReason: stopReason === null ? null : pick(stopReason, STOP_REASONS, 'manual'),
                summary: {
                    fps: s.fps, ping: s.ping, pingApprox: num(s.pingApprox, 0, 1000) || 0, pps: s.pps,
                    worldAgeMaxMs: num(s.worldMax, 0, 600000), events: events.length, eventsNotKept: overflow,
                    conclusion: s.why, notMeasured: s.unseen.slice()
                },
                samples: samples.slice(0, DIAG_SAMPLE_CAP).map(function (x) {
                    return { t: num(x.t, 0, 600000) || 0, fps: num(x.fps, 0, 1000), ping: num(x.ping, 0, 30000), pps: num(x.pps, 0, 100000), worldAge: num(x.worldAge, 0, 600000), relay: pick(x.relay, RELAY_STATES, 'off') };
                }),
                events: events.slice(0, DIAG_EVENT_CAP).filter(function (e) { return EVENT_KINDS.indexOf(e.kind) >= 0; }).map(function (e) {
                    return { t: num(e.t, 0, 600000) || 0, kind: e.kind, value: num(e.value, 0, 600000) };
                })
            };
        }
        var api: LmMiniDiagRecorder = {
            get recording() { return state === 'recording'; },
            state: function () { return state; },
            start: start,
            stop: function () { stop('manual'); },
            reset: reset,
            mark: function () {
                var now = env.now();
                if (state !== 'recording' || now - lastMark < 1000) return false;
                lastMark = now;
                add('mark');
                env.changed();
                return true;
            },
            elapsed: function () { return state === 'recording' ? rel() : duration; },
            duration: function () { return state === 'recording' ? deadline - startedAt : duration; },
            latest: function () { return { fps: latest.fps, ping: latest.ping, pingApprox: latest.pingApprox, pps: latest.pps, worldAge: latest.worldAge, relay: latest.relay }; },
            events: function () { return events.map(function (e) { return { t: e.t, kind: e.kind, value: e.value }; }); },
            summary: summary,
            report: report,
            onDisconnect: function () { if (state === 'recording' && !gameDown) { gameDown = true; add('gameDown'); env.changed(); } },
            onReady: function () { if (state === 'recording' && gameDown) { gameDown = false; add('gameReady'); rebase(); env.changed(); } },
            onContextChange: function () { stop('context'); },
            onPagehide: function () { stop('pagehide'); },
            onVisibility: visibility,
            _counts: function () { return { samples: samples.length, events: events.length, overflow: overflow, fps: obs.fps.length, ping: obs.ping.length, pps: obs.pps.length, timer: timer !== null, attached: detach !== null }; }
        };
        return api;
    }

    /* ═══ Leaderboard History: the timeline (pure); the boards and their comparison are the Director's recorder's ═══ */

    var HIST_CAP = 256, HIST_TTL = 15 * 60 * 1000;

    function createHistory(env: LmMiniHistoryEnv): LmMiniHistory {
        var state: LmMiniHistoryState = 'idle';
        var items: LmMiniHistoryEvent[] = [];
        /* lastSeq: the recorder's last board this history saw (0: the next one is a baseline) */
        var lastSeq = 0, gen: number | null = null, startedAt = 0, stoppedAt = 0, seq = 0;
        var detach: (() => void) | null = null;

        function prune(now: number) {
            var n = 0;
            while (n < items.length && now - items[n]!.at >= HIST_TTL) n++;
            if (n) items.splice(0, n);
        }
        function unbind() { var off = detach; detach = null; if (off) { try { off(); } catch (e) { } } }
        /* #195 review MS-R03: what was seen belongs to its connection and the live game: a stopped history (its
         * listeners off) is dropped when it is read after a reconnect, another server, a replay or practice */
        function dropStale() {
            if (gen === null || (env.generation() === gen && env.live())) return;
            unbind();
            state = 'idle'; items = []; lastSeq = 0; gen = null; startedAt = stoppedAt = 0;
        }
        /* a new connection, another server, a replay or practice: what was seen belongs to the old one */
        function reset() {
            unbind();
            var was = state !== 'idle' || items.length > 0;
            state = 'idle'; items = []; lastSeq = 0; gen = null; startedAt = stoppedAt = 0;
            if (was) env.changed();
        }
        var api: LmMiniHistory = {
            get recording() { dropStale(); return state === 'recording' || state === 'waiting'; },
            state: function () { dropStale(); return state; },
            start: function () {
                if (api.recording || !env.live()) return false;
                var g = env.generation();
                if (gen !== null && g !== gen) reset();
                var off: (() => void) | null = null;
                try { off = env.attach(api); } catch (e) { off = null; }
                if (!off) return false;
                detach = off;
                gen = g;
                if (!items.length || !startedAt) startedAt = env.now();
                lastSeq = 0;
                state = 'waiting';
                env.changed();
                return true;
            },
            stop: function () {
                if (!api.recording) return;
                unbind();
                lastSeq = 0;
                state = 'stopped';
                stoppedAt = env.now();
                env.changed();
            },
            clear: function () {
                items = []; lastSeq = 0;
                if (api.recording) { state = 'waiting'; startedAt = env.now(); }
                else { state = 'idle'; startedAt = stoppedAt = 0; }
                env.changed();
            },
            reset: reset,
            /* a pause in what was seen (hidden tab, a flush of the world): the next board is a new baseline */
            gap: function () { if (api.recording) { lastSeq = 0; state = 'waiting'; env.changed(); } },
            /* a board of the recorder: its changes count only when this history saw the board before it */
            accept: function (obs: LmBoardObservation) {
                if (!api.recording) return;
                if (obs.gen !== gen || !env.live()) { reset(); return; }
                var now = env.now();
                prune(now);
                if (lastSeq && obs.prevSeq === lastSeq) {
                    var ch = obs.changes();
                    for (var i = 0; i < ch.length; i++) {
                        var c = ch[i]!;
                        items.push({ at: now, seq: ++seq, kind: c.kind, nick: c.nick, from: c.from, to: c.to });
                    }
                    if (items.length > HIST_CAP) items.splice(0, items.length - HIST_CAP);
                    if (ch.length) env.changed();
                }
                lastSeq = obs.seq;
                if (state === 'waiting') { state = 'recording'; env.changed(); }
            },
            read: function () {
                dropStale();
                prune(env.now());
                return items.map(function (e) { return { at: e.at, seq: e.seq, kind: e.kind, nick: e.nick, from: e.from, to: e.to }; });
            },
            elapsed: function (at?: number) { return startedAt ? Math.max(0, (at === undefined ? (api.recording ? env.now() : stoppedAt || env.now()) : at) - startedAt) : 0; },
            _counts: function () { return { items: items.length, attached: detach !== null, baseline: lastSeq !== 0 }; }
        };
        return api;
    }

    /* ═══ Streamer Mode ═══
     * One mode (owner decision 2026-12-12, #195): the saved setting streamMode is its state, this is
     * its one owner. setActive / toggle save streamMode (lmSettingSet) and show it; sync shows what
     * streamMode holds now (application.setStreamMode calls it after every other writer: the start,
     * an import, a preset and its Undo). Two controls, one state: the eye #stream-mode by the nick and
     * the Mini Scripts button #lm-mini-streamer; the status chip turns it off. Shown means the class on
     * <html>, the old blur of the nick, clan tag and skin URL fields (foggy.js), the eye's
     * ogicon-eye-blocked and both buttons' aria-pressed and label. Off restores what on changed. */

    var STREAMER_CLASS = 'lm-streamer-active';
    /* the private fields whose focus is taken away when the layer comes on (the chat input above all) */
    var PRIVATE_FOCUS = '#message-box, #message, #chat-box, #server-ws, #server-token, #party-token, .party-token, #searchInput, #clantag, #nick, #skin, #lm-room-name, #lm-room-code, #lm-room-cpass, #lm-room-jpass';
    /* the fields the old Stream mode blurred, and the inline style properties its blur writes */
    var FOG_IDS: readonly string[] = ['clantag', 'nick', 'skin'];
    var FOG_PROPS: readonly string[] = ['-webkit-filter', 'filter', 'opacity'];
    var streamerOn = false;
    var noticeKey = '';
    /* the blurred fields and their own inline values of FOG_PROPS before the blur (null: not blurred) */
    var fogged: Array<{ el: HTMLElement; props: Array<[string, string, string]> }> | null = null;

    function syncStreamerControls() {
        var label = T(streamerOn ? 'lmx.mini.streamer.onTip' : 'lmx.mini.streamer.offTip');
        var b = document.getElementById('lm-mini-streamer');
        if (b) {
            b.setAttribute('aria-pressed', String(streamerOn));
            b.setAttribute('aria-label', label);
            b.setAttribute('data-original-title', label);
            b.classList.toggle('active', streamerOn);
        }
        /* the eye by the nick: the same state and label (its own look for on: ogicon-eye-blocked) */
        var eye = document.getElementById('stream-mode');
        if (eye) {
            eye.classList.toggle('ogicon-eye-blocked', streamerOn);
            eye.setAttribute('aria-pressed', String(streamerOn));
            eye.setAttribute('aria-label', label);
            eye.setAttribute('title', label);
        }
        var chip = document.getElementById('lm-streamer-status');
        if (chip) {
            chip.setAttribute('aria-pressed', String(streamerOn));
            chip.setAttribute('title', T('lmx.mini.streamer.onTip'));
            var n = chip.querySelector('.lm-streamer-notice');
            if (n) n.textContent = noticeKey ? T(noticeKey) : '';
        }
        var mini = document.getElementById('MiniScripts');
        if (mini) mini.classList.toggle('lm-mini-working', streamerOn || diag.recording || lbHist.recording);
    }
    /* the status chip: shown by the CSS only while the layer is on, the way out of it even with the HUD hidden */
    function ensureChip() {
        if (document.getElementById('lm-streamer-status') || !document.body) return;
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.id = 'lm-streamer-status';
        chip.className = 'lm-streamer-chip';
        var icon = document.createElement('i');
        icon.className = 'fa fa-eye-slash';
        icon.setAttribute('aria-hidden', 'true');
        var label = document.createElement('span');
        label.textContent = T('lmx.mini.streamer.chip');
        var notice = document.createElement('span');
        notice.className = 'lm-streamer-notice';
        notice.setAttribute('role', 'status');
        notice.setAttribute('aria-live', 'polite');
        chip.appendChild(icon);
        chip.appendChild(label);
        chip.appendChild(notice);
        chip.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            setStreamer(false);
        });
        chip.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        document.body.appendChild(chip);
    }
    /* what was on screen before: the focus in a private field, embedded chat media, the private toasts
     * (notifications.js marks them lm-private-toast; game and system toasts stay) */
    function retireVisible() {
        var ae = document.activeElement;
        if (ae instanceof HTMLElement && ae.closest && ae.closest(PRIVATE_FOCUS)) { try { ae.blur(); } catch (e) { } }
        var app = window.application;
        var dispose = app && typeof app._lmDisposeChatMedia === 'function' ? app._lmDisposeChatMedia.bind(app) : null;
        ['chat-box', 'messages'].forEach(function (id) {
            var node = document.getElementById(id);
            if (node && dispose) { try { dispose(node); } catch (e) { } }
        });
        var held = document.querySelectorAll('#toast-container .lm-private-toast');
        var t = window.toastr;
        for (var i = 0; i < held.length; i++) {
            var node = held[i]!;
            if (dispose) { try { dispose(node); } catch (e) { } }
            try {
                if (t && typeof t.remove === 'function' && typeof $ === 'function') t.remove($(node));
                else if (node.parentNode) node.parentNode.removeChild(node);
            } catch (e) { }
        }
    }
    /* the old Stream mode's blur of the nick, clan tag and skin URL (foggy.js, inline styles): on keeps
     * each field's own values of those properties, off puts exactly them back */
    function fogPluginLoaded(): void { if (streamerOn) fogFields(true); }
    function fogFields(on: boolean) {
        if (on) {
            if (fogged || typeof $ !== 'function') return;
            var list: Array<{ el: HTMLElement; props: Array<[string, string, string]> }> = [];
            FOG_IDS.forEach(function (id) {
                var f = document.getElementById(id);
                if (!f) return;
                list.push({ el: f, props: FOG_PROPS.map(function (p): [string, string, string] { return [p, f!.style.getPropertyValue(p), f!.style.getPropertyPriority(p)]; }) });
            });
            if (!list.length) return;
            var q = $('#' + FOG_IDS.join(', #'));
            if (typeof q.foggy !== 'function') {
                // The CSS privacy mask is already active. Apply the optional
                // legacy blur if the plugin arrives later, without changing
                // the user's current Streamer Mode or saved setting.
                var plugin = document.querySelector('script[data-lmx-independent="foggy"][src]');
                if (plugin) plugin.addEventListener('load', fogPluginLoaded, { once: true });
                return;
            }
            fogged = list;
            try { q.foggy(); } catch (e) { }
            return;
        }
        if (!fogged) return;
        fogged.forEach(function (f) {
            f.props.forEach(function (p) {
                if (p[1]) f.el.style.setProperty(p[0], p[1], p[2]); else f.el.style.removeProperty(p[0]);
            });
        });
        fogged = null;
    }
    /* show on or off (the one place that changes what the mode shows); repeated: only the controls,
     * the chip and the blur, for fields or a body that came since */
    function applyStreamer(on: boolean) {
        var changed = on !== streamerOn;
        streamerOn = on;
        if (changed) {
            noticeKey = '';
            document.documentElement.classList.toggle(STREAMER_CLASS, on);
        }
        if (on) ensureChip();
        fogFields(on);
        if (changed && on) retireVisible();
        syncStreamerControls();
        /* #195 review MS-R06: the names in an open history are masked now, not a moment later */
        if (changed && view === 'history') paint();
        if (changed && window._lmHooks && window._lmHooks.has('streamerChange')) window._lmHooks.emit('streamerChange', { on: on });
    }
    function savedOn(): boolean {
        return typeof defaultmapsettings !== 'undefined' && !!defaultmapsettings && defaultmapsettings.streamMode === true;
    }
    /* the eye, the Mini Scripts button and the chip: save streamMode, then show it (shown also when the
     * save is refused: a player who asked for privacy gets it now) */
    function setStreamer(on: boolean): boolean {
        on = !!on;
        if (savedOn() !== on && typeof lmSettingSet === 'function') {
            try { lmSettingSet('streamMode', on, 'button'); } catch (e) { }
        }
        applyStreamer(on);
        return streamerOn;
    }
    var streamer: LmMiniStreamer = {
        isActive: function () { return streamerOn; },
        setActive: setStreamer,
        toggle: function () { return setStreamer(!streamerOn); },
        sync: function () { applyStreamer(savedOn()); },
        notice: function (key: LmMiniStreamerNotice) {
            if (!streamerOn) return;
            noticeKey = key === 'chat' ? 'lmx.mini.streamer.chatBlocked' : 'lmx.mini.streamer.shareBlocked';
            syncStreamerControls();
        }
    };

    /* ═══ The live wiring ═══ */

    function liveContext(): boolean {
        var E = window.LMEvents;
        try { return !!E && !!E.api && E.api.getContext() === 'live'; } catch (e) { return false; }
    }
    function relayState(): LmMiniRelay {
        var ws = window.ogarioWS;
        var rs = ws && typeof ws.getRelayState === 'function' ? ws.getRelayState() : null;
        if (!rs || rs.mode === 'none') return 'off';
        /* only the state flags: never its player id, room revision or peers */
        if (!rs.transportOpen) return 'connecting';
        if (!rs.protoReady) return 'open';
        return rs.roomRegistered ? 'room' : 'ready';
    }
    var wallStart = 0;
    var diag = createDiagRecorder({
        now: function () { return performance.now(); },
        hidden: function () { return !!document.hidden; },
        live: liveContext,
        wallStart: function () { return wallStart; },
        stamps: function () {
            var dr = window.drawRender, lm = window.legendmod;
            var fpsAt = dr && typeof dr.fpsLastRequest === 'number' ? dr.fpsLastRequest : -Infinity;
            var pingAt = dr && typeof dr.pingAt === 'number' ? dr.pingAt : -Infinity;
            /* the packet window's own clock (Date.now) is compared with itself only */
            var ppsWall = lm && typeof lm.ppsLastRequest === 'number' ? lm.ppsLastRequest : -Infinity;
            return { fpsAt: fpsAt, pingAt: pingAt, ppsAt: ppsWall, ppsWall: ppsWall };
        },
        read: function () {
            var dr = window.drawRender, lm = window.legendmod;
            var d = lm ? lm._lmND : null;
            var current = !!(d && d.live && lm && d.seq === (lm._connectSeq || 0));
            var worldAge = current && d && d.worldApplied && d.wMsgAt ? performance.now() - d.wMsgAt : null;
            return {
                fps: dr ? dr.fps : null,
                ping: dr ? dr.ping : null,
                pingApprox: !!(dr && dr.pingApprox),
                pps: lm ? lm.pps : null,
                worldAge: worldAge,
                gameOpen: current,
                relay: relayState()
            };
        },
        setTimer: function (fn: () => void, ms: number) { return window.setTimeout(fn, ms); },
        clearTimer: function (id: unknown) { window.clearTimeout(id as number); },
        attach: function (r: LmMiniDiagRecorder) {
            /* the recorder's listeners: one lifecycle scope (#267), disposed by the detach */
            var E = window.LMEvents, s = window.lmUtil.scope('miniScripts.diag');
            wallStart = Date.now();
            var onCtx = function () { r.onContextChange(); };
            try {
                s.event(E, 'disconnect', function () { r.onDisconnect(); });
                s.event(E, 'connectionReady', function () { r.onReady(); });
                s.event(E, 'serverChange', onCtx);
                s.event(E, 'replayStart', onCtx);
                s.listen(document, 'visibilitychange', function () { r.onVisibility(); });
                s.listen(window, 'pagehide', function () { r.onPagehide(); });
            } catch (e) {
                s.dispose();
                throw e;
            }
            return function () { s.dispose(); };
        },
        changed: function () { syncStreamerControls(); if (view === 'diagnostics') paintSoon(); }
    });

    function mainGeneration(): number {
        var lm = window.legendmod;
        return lm ? +(lm._connectSeq || 0) : 0;
    }
    var lbHist = createHistory({
        now: function () { return performance.now(); },
        live: liveContext,
        generation: mainGeneration,
        attach: function (h: LmMiniHistory) {
            var E = window.LMEvents, d = window.LMDirector, src = d && d.boards;
            if (!E || !src) return null;
            /* the boards (the main connection's whole board) come from the Director's one recorder */
            var offBoards = src.subscribe(function (obs: LmBoardObservation) {
                if (document.hidden) { h.gap(); return; }
                h.accept(obs);
            });
            if (!offBoards) return null;
            /* the history's subscriptions: one lifecycle scope (#267), disposed by the detach */
            var s = window.lmUtil.scope('miniScripts.history');
            var onCtx = function () { h.reset(); };
            s.add(offBoards);
            s.event(E, 'serverChange', onCtx);
            s.event(E, 'replayStart', onCtx);
            s.listen(document, 'visibilitychange', function () { if (document.hidden) h.gap(); });
            return function () { s.dispose(); };
        },
        changed: function () { syncStreamerControls(); if (view === 'history') paintSoon(); }
    });

    /* ═══ The panel (one, for the open view) ═══ */

    var view: LmMiniView | null = null;
    var panel: HTMLElement | null = null;
    var paintTimer: number | null = null;
    var refs: Record<string, HTMLElement> = {};

    function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    }
    function button(key: string, act: string): HTMLButtonElement {
        var b = el('button', 'btn btn-xs btn-default lm-mini-btn', T(key));
        b.type = 'button';
        b.setAttribute('data-lm-mini', act);
        refs['btn-' + act] = b;
        return b;
    }
    function mmss(ms: number): string {
        var s = Math.max(0, Math.floor(ms / 1000));
        return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    }
    function place() {
        var run = function () {
            if (!panel) return;
            var hud = document.getElementById('minimap-hud');
            var r = hud ? hud.getBoundingClientRect() : null;
            var vw = window.innerWidth || 800, vh = window.innerHeight || 600;
            var right = 8, bottom = 8, below = -1;
            /* the panel's width (290 px, at most the screen less 16 px): a minimap moved to the left (a HUD layout, the HUD
             * Editor) keeps the panel on the screen (#195 browser check: it opened 64 px past the left edge) */
            var pw = panel.offsetWidth || Math.min(290, vw - 16);
            if (r && r.width > 0 && r.height > 0) {
                right = Math.max(8, Math.min(Math.round(vw - r.right), Math.round(vw - pw - 8)));
                /* just above its row (#scripting-hud, above the minimap; the toolbar is on the sector label's
                 * line, #199), or above the minimap when the row is not shown; below the minimap when it sits at the top
                 * and there is more room below (it was squeezed to 120 px over the minimap) */
                var row = document.getElementById('scripting-hud');
                var rr = row && row.getClientRects().length ? row.getBoundingClientRect() : null;
                var top = rr && rr.height > 0 ? Math.min(rr.top, r.top) : r.top;
                var bot = rr && rr.height > 0 ? Math.max(rr.bottom, r.bottom) : r.bottom;
                if (top - 12 < 160 && vh - bot - 12 > top - 12) below = Math.round(bot + 4);
                else bottom = Math.max(8, Math.min(vh - 120, Math.round(vh - top + 4)));
            }
            panel.style.right = right + 'px';
            if (below >= 0) {
                panel.style.top = below + 'px';
                panel.style.bottom = 'auto';
                panel.style.maxHeight = Math.max(120, vh - below - 8) + 'px';
            } else {
                panel.style.top = '';
                panel.style.bottom = bottom + 'px';
                panel.style.maxHeight = Math.max(120, vh - bottom - 8) + 'px';
            }
        };
        var app = window.application;
        if (app && typeof app._lmHudWithoutTilt === 'function') app._lmHudWithoutTilt(run);
        else run();
    }
    /* the Hotkeys window's "Close window" key (#233) closes the open view, the focus back on its row button: the
     * shared window controller (LM.ui.windowControl, modal-chrome.js) */
    var escCtl: LmWindowControlApi | null = null;
    function winCtl(): LmWindowControlApi | null {
        var u = window.LM && window.LM.ui;
        if (!escCtl && u && u.windowControl) escCtl = u.windowControl({
            root: function () { return panel; },
            shown: function () { return !!panel && !!view; },
            close: function () {
                var b = document.getElementById(view === 'diagnostics' ? 'lm-mini-diagnostics' : 'lm-mini-history');
                closeView();
                if (b && b.getClientRects().length) { try { b.focus(); } catch (e2) { } }
            }
        });
        return escCtl;
    }
    function onResize() { place(); }
    function act(name: string) {
        switch (name) {
            case 'close': closeView(); return;
            case 'd-start': {
                var sel = refs['dur'] as HTMLSelectElement | undefined;
                diag.start(sel ? +sel.value : 60);
                break;
            }
            case 'd-stop': diag.stop(); break;
            case 'd-mark': diag.mark(); break;
            case 'd-reset': diag.reset(); break;
            case 'd-copy': {
                var text = JSON.stringify(diag.report());
                var out = refs['copyState'];
                var copy = LM.utils && LM.utils.copyText;
                if (!copy) { if (out) out.textContent = T('lmx.mini.diag.copyFailed'); break; }
                copy(text, function (ok: boolean) { if (out) out.textContent = T(ok ? 'lmx.mini.diag.copied' : 'lmx.mini.diag.copyFailed'); });
                break;
            }
            case 'h-start': histRefused = !lbHist.start() && !lbHist.recording && liveContext(); break;
            case 'h-stop': lbHist.stop(); break;
            case 'h-clear': lbHist.clear(); break;
        }
        paint();
    }
    function ensurePanel(): HTMLElement | null {
        if (panel && panel.parentNode) return panel;
        if (!document.body) return null;
        /* the menu's theme (theme/ui-kit.js: --lm-w-bg ..., .lm-w), as the toolbar's rows (#199) */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        var p = el('div', 'lm-mini-panel lm-w');
        p.id = 'lm-mini-panel';
        p.setAttribute('role', 'dialog');
        p.setAttribute('aria-modal', 'false');
        p.setAttribute('aria-labelledby', 'lm-mini-panel-title');
        p.addEventListener('click', function (e) {
            var t = e.target instanceof Element ? e.target.closest('[data-lm-mini]') : null;
            if (!t || !p.contains(t)) return;
            e.preventDefault();
            /* a pointer click gives the focus back to the game (Space must not press the button again) */
            if (e.detail > 0 && t instanceof HTMLElement && t.tagName === 'BUTTON') { try { t.blur(); } catch (e2) { } }
            act(t.getAttribute('data-lm-mini') || '');
        });
        /* the panel's clicks are not the game's (no split, feed or spectator pick through it) */
        ['mousedown', 'contextmenu', 'wheel'].forEach(function (n) { p.addEventListener(n, function (e) { e.stopPropagation(); }); });
        document.body.appendChild(p);
        panel = p;
        return p;
    }
    function build(v: LmMiniView) {
        var p = ensurePanel();
        if (!p) return;
        refs = {};
        histRefused = false;
        p.textContent = '';
        var head = el('div', 'lm-mini-head');
        var title = el('span', 'lm-mini-title', T(v === 'diagnostics' ? 'lmx.mini.diag.title' : 'lmx.mini.hist.title'));
        title.id = 'lm-mini-panel-title';
        var x = el('button', 'lm-mini-x', '×');
        x.type = 'button';
        x.setAttribute('data-lm-mini', 'close');
        x.setAttribute('aria-label', T('lmx.mini.close'));
        head.appendChild(title);
        head.appendChild(x);
        p.appendChild(head);
        /* one short line; the privacy and reading limits open under it (a native disclosure: a tap,
         * Enter or Space opens it, no hover) (#229 N02) */
        var note = el('details', 'lm-mini-note');
        note.appendChild(el('summary', '', T(v === 'diagnostics' ? 'lmx.mini.diag.summary' : 'lmx.mini.hist.summary')));
        note.appendChild(el('div', '', T(v === 'diagnostics' ? 'lmx.mini.diag.note' : 'lmx.mini.hist.note')));
        p.appendChild(note);
        var row = el('div', 'lm-mini-row');
        if (v === 'diagnostics') {
            var sel = el('select', 'lm-mini-select');
            sel.setAttribute('aria-label', T('lmx.mini.diag.length'));
            DIAG_DURATIONS.forEach(function (s) {
                var o = el('option', '', T('lmx.mini.diag.seconds', [s]));
                o.value = String(s);
                if (s === 60) o.selected = true;
                sel.appendChild(o);
            });
            refs['dur'] = sel;
            row.appendChild(sel);
            row.appendChild(button('lmx.mini.start', 'd-start'));
            row.appendChild(button('lmx.mini.stop', 'd-stop'));
            row.appendChild(button('lmx.mini.diag.mark', 'd-mark'));
            row.appendChild(button('lmx.mini.clear', 'd-reset'));
        } else {
            row.appendChild(button('lmx.mini.start', 'h-start'));
            row.appendChild(button('lmx.mini.stop', 'h-stop'));
            row.appendChild(button('lmx.mini.clear', 'h-clear'));
        }
        p.appendChild(row);
        var status = el('p', 'lm-mini-status');
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        refs['status'] = status;
        p.appendChild(status);
        if (v === 'diagnostics') {
            var vals = el('div', 'lm-mini-values');
            refs['values'] = vals;
            p.appendChild(vals);
            var sum = el('div', 'lm-mini-summary');
            refs['summary'] = sum;
            p.appendChild(sum);
            var ev = el('ul', 'lm-mini-list');
            refs['list'] = ev;
            p.appendChild(ev);
            var copyRow = el('div', 'lm-mini-row');
            copyRow.appendChild(button('lmx.mini.diag.copy', 'd-copy'));
            var cs = el('span', 'lm-mini-copystate');
            cs.setAttribute('role', 'status');
            refs['copyState'] = cs;
            copyRow.appendChild(cs);
            refs['copyRow'] = copyRow;
            p.appendChild(copyRow);
            var pre = el('textarea', 'lm-mini-report');
            pre.readOnly = true;
            pre.rows = 3;
            pre.setAttribute('aria-label', T('lmx.mini.diag.reportLabel'));
            refs['report'] = pre;
            p.appendChild(pre);
        } else {
            var list = el('ul', 'lm-mini-list');
            refs['list'] = list;
            p.appendChild(list);
        }
    }
    function show(node: HTMLElement | undefined, on: boolean) { if (node) node.style.display = on ? '' : 'none'; }
    function disable(name: string, off: boolean) { var b = refs['btn-' + name] as HTMLButtonElement | undefined; if (b) b.disabled = off; }
    function eventText(e: LmMiniDiagEvent): string {
        var k = 'lmx.mini.ev.' + e.kind;
        return mmss(e.t) + '  ' + (e.kind === 'hidden' ? T(k, [Math.round(e.value || 0)]) : T(k));
    }
    function paintDiag() {
        var st = diag.state(), live = liveContext();
        var status = refs['status'];
        if (status) {
            status.textContent = st === 'recording' ? T('lmx.mini.state.recording', [mmss(diag.elapsed()), mmss(diag.duration())]) :
                st === 'stopped' ? T('lmx.mini.state.stopped', [mmss(diag.elapsed())]) :
                    live ? T('lmx.mini.state.idle') : T('lmx.mini.unavailable');
        }
        disable('d-start', st === 'recording' || !live);
        var sel = refs['dur'] as HTMLSelectElement | undefined;
        if (sel) sel.disabled = st === 'recording';
        disable('d-stop', st !== 'recording');
        disable('d-mark', st !== 'recording');
        disable('d-reset', st === 'idle');
        var vals = refs['values'];
        if (vals) {
            vals.textContent = '';
            var l = diag.latest(), na = T('lmx.mini.na');
            var line = function (key: string, value: string) {
                var row = el('div', 'lm-mini-kv');
                row.appendChild(el('span', '', T(key)));
                row.appendChild(el('b', '', value));
                vals!.appendChild(row);
            };
            if (st === 'recording') {
                line('lmx.mini.diag.fps', l.fps === null ? na : String(l.fps));
                line('lmx.mini.diag.ping', l.ping === null ? na : (l.pingApprox ? '~' : '') + T('lmx.mini.diag.ms', [l.ping]));
                line('lmx.mini.diag.pps', l.pps === null ? na : String(l.pps));
                line('lmx.mini.diag.world', l.worldAge === null ? na : T('lmx.mini.diag.ms', [Math.round(l.worldAge)]));
                line('lmx.mini.diag.relay', T('lmx.mini.relay.' + l.relay));
            }
            show(vals, st === 'recording');
        }
        var sum = refs['summary'];
        if (sum) {
            sum.textContent = '';
            if (st === 'stopped') {
                var s = diag.summary();
                var add = function (text: string) { sum!.appendChild(el('div', '', text)); };
                add(T('lmx.mini.why.' + s.why));
                /* #195 MS-R11: what was not measured (no reading is shown as a good one) */
                if (s.unseen.length) add(T('lmx.mini.notMeasured', [s.unseen.map(function (m) { return T('lmx.mini.metric.' + m); }).join(', ')]));
                if (s.fps.n) add(T('lmx.mini.sum.fps', [s.fps.min, s.fps.median, s.fps.mean, s.fps.n]));
                if (s.ping.n) add(T('lmx.mini.sum.ping', [s.ping.median, s.ping.max, s.ping.n, s.pingApprox]));
                if (s.pps.n) add(T('lmx.mini.sum.pps', [s.pps.min, s.pps.max]));
                if (s.worldMax !== null) add(T('lmx.mini.sum.world', [Math.round(s.worldMax)]));
            }
            show(sum, st === 'stopped');
        }
        var list = refs['list'];
        if (list) {
            list.textContent = '';
            var evs = diag.events();
            for (var i = evs.length - 1, n = 0; i >= 0 && n < 8; i--, n++) list.appendChild(el('li', '', eventText(evs[i]!)));
            show(list, evs.length > 0);
        }
        var stopped = st === 'stopped';
        show(refs['copyRow'], stopped);
        var rep = refs['report'] as HTMLTextAreaElement | undefined;
        if (rep) {
            /* exactly what Copy report copies */
            var text = stopped ? JSON.stringify(diag.report()) : '';
            if (rep.value !== text) rep.value = text;
            show(rep, stopped);
        }
        if (!stopped && refs['copyState']) refs['copyState']!.textContent = '';
    }
    function histText(e: LmMiniHistoryEvent, masked: boolean): string {
        var raw = masked ? T('lmx.mini.hist.hidden') : displayName(e.nick);
        var name = raw || T('lmx.mini.hist.unnamed');
        switch (e.kind) {
            case 'entry': return T('lmx.mini.hist.entry', [name, e.to]);
            case 'exit': return T('lmx.mini.hist.exit', [name, e.from]);
            case 'rank': return T('lmx.mini.hist.rank', [name, e.from, e.to]);
            default: return raw ? T('lmx.mini.hist.group', [name, e.from, e.to]) : T('lmx.mini.hist.groupUnnamed', [e.from, e.to]);
        }
    }
    /* #264 DCE-08f: a Start the history refused in a live game. Its boards come from the Director's recorder
     * (director.js, a feature loaded after the boot: not there yet, or its download failed), so Start did nothing
     * under "ready"; said until a Start works or the view is built again (Start stays: a later try can work) */
    var histRefused = false;
    function paintHistory() {
        var st = lbHist.state(), live = liveContext();
        if (st !== 'idle' || !live) histRefused = false;
        var status = refs['status'];
        if (status) {
            status.textContent = st === 'waiting' ? T('lmx.mini.state.waiting') :
                st === 'recording' ? T('lmx.mini.state.recordingOpen', [mmss(lbHist.elapsed())]) :
                    st === 'stopped' ? T('lmx.mini.state.stopped', [mmss(lbHist.elapsed())]) :
                        !live ? T('lmx.mini.unavailable') : histRefused ? T('lmx.mini.hist.noSource') : T('lmx.mini.state.idle');
        }
        disable('h-start', lbHist.recording || !live);
        disable('h-stop', !lbHist.recording);
        var items = lbHist.read();
        disable('h-clear', !items.length && st === 'idle');
        var list = refs['list'];
        if (!list) return;
        list.textContent = '';
        var masked = streamerOn;
        for (var i = items.length - 1, n = 0; i >= 0 && n < 40; i--, n++) {
            var it = items[i]!;
            var li = el('li');
            li.appendChild(el('span', 'lm-mini-time', mmss(lbHist.elapsed(it.at)) + '  '));
            /* bdi: a name written right to left does not turn the line around */
            li.appendChild(el('bdi', '', histText(it, masked)));
            list.appendChild(li);
        }
        if (!items.length && st !== 'idle') list.appendChild(el('li', 'lm-mini-empty', T('lmx.mini.hist.empty')));
        /* #195 review MS-R06: while the history is open, one timer: each second while it records or holds what was
         * seen (#195 MS-R09: a stopped history shown open is dropped within a second of a reconnect, a replay or
         * practice, each of which starts a new connection generation, and its entries leave at 15 minutes); none
         * with the panel closed or nothing to update */
        histTimerOff();
        var wait = lbHist.recording || items.length || lbHist.state() === 'stopped' ? 1000 : 0;
        if (wait > 0) histTimer = window.setTimeout(function () { histTimer = null; if (view === 'history') paint(); }, wait);
    }
    var histTimer: number | null = null;
    function histTimerOff() { if (histTimer !== null) { window.clearTimeout(histTimer); histTimer = null; } }
    function paint() {
        if (paintTimer !== null) { window.clearTimeout(paintTimer); paintTimer = null; }
        if (!view || !panel) return;
        if (view === 'diagnostics') paintDiag(); else paintHistory();
    }
    /* at most 4 paints a second, only while a view is open */
    function paintSoon() {
        if (!view || paintTimer !== null) return;
        paintTimer = window.setTimeout(function () { paintTimer = null; paint(); }, 250);
    }
    function syncRowButtons() {
        ['diagnostics', 'history'].forEach(function (v) {
            var b = document.getElementById('lm-mini-' + v);
            if (!b) return;
            b.setAttribute('aria-expanded', String(view === v));
            b.classList.toggle('active', view === v || (v === 'diagnostics' ? diag.recording : lbHist.recording));
            if (panel) b.setAttribute('aria-controls', 'lm-mini-panel');
        });
        syncStreamerControls();
    }
    function openView(v: LmMiniView): boolean {
        if (view === v) { closeView(); return false; }
        if (view) closeView();
        build(v);
        if (!panel) return false;
        view = v;
        panel.style.display = 'block';
        place();
        var wc = winCtl();
        if (wc) wc.opened();
        window.addEventListener('resize', onResize);
        if (window.LMWinStack && typeof window.LMWinStack.front === 'function') window.LMWinStack.front(panel);
        paint();
        syncRowButtons();
        return true;
    }
    /* closes the view only: a recording goes on (its button stays lit) */
    function closeView() {
        if (paintTimer !== null) { window.clearTimeout(paintTimer); paintTimer = null; }
        histTimerOff();
        if (view) {
            if (escCtl) escCtl.closed();
            window.removeEventListener('resize', onResize);
        }
        view = null;
        if (panel) { panel.style.display = 'none'; panel.textContent = ''; }
        refs = {};
        syncRowButtons();
    }

    /* a board name as text for the panel: no direction marks, at most 60 characters */
    function displayName(n: string): string {
        return Array.from(String(n).replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '')).slice(0, 60).join('');
    }

    ui.miniDiag = diag;
    ui.miniHistory = lbHist;
    ui.streamer = streamer;
    ui.miniScripts = {
        select: function (v: LmMiniView) { return openView(v); },
        closeView: closeView,
        current: function () { return view; },
        sync: syncRowButtons,
        _core: { createDiagRecorder: createDiagRecorder, createHistory: createHistory, stats: stats, displayName: displayName }
    };
    /* a saved Streamer Mode hides from the first paint (the start's application.setStreamMode then
     * adds the chip and the blur once the menu and the body are there) */
    if (savedOn()) applyStreamer(true);
})();
