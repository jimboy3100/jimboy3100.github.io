/* Music FX (#243, experimental, off by default): a music-reactive effect around your cells, driven by live
 * internet radio, that your teammates see too without hearing the radio.
 *
 * Station: Enzonic Radio only (radio.enzonic.com: "Free for bots, sites and game servers", every track
 * "Played with the artist's permission"; its terms ask that the artist's name and channel link be shown
 * wherever the music plays: the Music FX panel and a short notice at each track do). No other provider,
 * no other source (a video skin's sound is not one), no stream address from anywhere else: only addresses
 * under https://radio.enzonic.com/audio/ are played. The music never passes through any Legend Mod server.
 *
 * Audio: one <audio> element for the page (one decoder for the one station), its source node taken from the
 * shared AudioContext through application._lmMediaSource (app-audio.js, the _lmAudioGraphMap owner: never a
 * second createMediaElementSource), then an AnalyserNode, then this feature's own GainNode (its volume and
 * mute; the element's volume and mute stay 1 / off because they come before the analyser). The radio starts
 * only from the player's click (Play, or switching Music FX on); no stored setting, import or profile starts
 * it. A refused autoplay waits for Play, a failed track or request (also one that does not start in 15 s or
 * stalls for 20 s) retries a few times with growing gaps (2 s .. 60 s, at most 6, counted again only after
 * 30 s of media that really played) then stops; an analyser that stays silent while the radio plays (the
 * station's CORS changed) stops it and says so. A hidden tab stops the sampling and the samples (the music
 * goes on, and the stall check moves to the maintenance tick).
 *
 * Shared: 8 bands, 8 samples a second, 2 samples per packet: 4 packets a second of opcode 47 command 17 on
 * the Agile relay only (application.sendAgileCommand; never on Delta's socket). Payload, 30 ASCII characters:
 *   '1' version, the slot mask of our players that show it (2 hex: bit 0 P1 .. bit 5 P6), the style (S
 *   spectrum, P pulse, X particles), the colour (6 hex), the intensity (1 hex), a sequence digit (base 36),
 *   then 2 samples of 8 band levels and 1 beat level (1 hex each).
 *   '100' (3 characters): stopped (Music FX off, no player alive, the tab hidden).
 * The relay keeps at least 200 ms between two of a sender and at most 8 senders a room (relay.rs). Receivers
 * (readAgileCommand: only a sender whose identity the minimap drawings' path verified) check every field,
 * keep at most 8 senders, show a sender's samples one after another, interpolated, and fade to nothing 1 s
 * after its last packet; they open no audio. "Show teammates' Music FX" off drops them all. A sender's
 * effect is drawn on the cells named as its masked players (P1's relay nick, its multibox players' records in
 * application._lmTeamUnits), and only where that nick names them alone: a nick of two senders, of another
 * teammate or of our own players, or one with more mass in view than the sender reports, gets none (no guess).
 * This is a cosmetic heuristic, not a verified cell owner: the protocol names a cell only by its nick, so a much
 * smaller stranger of the same nick next to the sender's cells passes the mass check and shows the effect too
 * (#243 MFX-R07, a known limit; a controlled non-P1 multibox player, whose nick the relay does not send, gets
 * none, MFX-R08). Everything of a sender clears on a new relay connection or room, when it leaves the relay list, and in
 * Practice and replays.
 *
 * Drawing: only pooled ring instances of the helper ring batch (drawRender.drawPixiRingsBatch: the PixiJS
 * ring meshes, else its Canvas2D fallback, the canvas backend included), under the cells (drawHelpers), so
 * the skin, nick, mass and cell size stay as they are. Nothing is allocated per frame once warm: the points
 * are kept objects, each frame writes into them. The detail follows the cell's size on screen and the
 * backend (fewer on the canvas fallback), Reduced motion slows the particles; at most 2400 points a frame
 * (600 on the canvas fallback). Nothing of the game (input, spawn, world, the frame) waits for the radio,
 * a request or a sample. Replays record none of it and show none of it; Practice shows your own only. */
(/** @param {Window} root */ function (root: Window) {
    'use strict';
    if (root._lmMusicFxLoaded) return;
    root._lmMusicFxLoaded = true;

    var BANDS = 8, SAMPLE_MS = 125, FRAMES = 2, STALE_MS = 1000, FADE_MS = 600, MAX_SENDERS = 8;
    /* the relay's minimum gap between two samples of one connection (relay.rs MUSIC_FX_MIN_GAP); 4 packets/s leave 50 ms of timer slack */
    var SEND_GAP_MS = 200;
    /* a receiver's floor between two packets of one sender: the relay keeps 200 ms, the network may bunch two */
    var RECV_MIN_GAP = 40, TICK_MS = 250, NICK_MS = 1000;
    var STATION_API = 'https://radio.enzonic.com/api/now-playing';
    var STATION_SITE = 'https://radio.enzonic.com/';
    var STATION_NAME = 'Enzonic Radio';
    var AUDIO_RE = /^https:\/\/radio\.enzonic\.com\/audio\/[A-Za-z0-9._-]{1,80}\.(?:m4a|webm)(?:\?v=\d{1,6})?$/;
    var LINK_RE = /^https:\/\/[A-Za-z0-9.-]{1,80}(?:\/[^\s"'<>\\]{0,200})?$/;
    var PAYLOAD_RE = /^1([0-3][0-9a-f])([SPX])([0-9a-f]{6})([0-9a-f])([0-9a-z])([0-9a-f]{18})$/;
    var RETRY_MS = [2000, 5000, 15000, 30000, 60000, 60000];
    /* a track that does not start within LOAD_MS, or whose playback does not move for STALL_MS, counts as a
     * failure (one of the retries above); the retry count starts again only after STABLE_MS of media that
     * really played (MFX-R18: not the time since the start, which a stall, a pause or a hidden tab fills too),
     * so playback that keeps breaking soon after it starts still ends after the retries */
    var LOAD_MS = 15000, STALL_MS = 20000, STABLE_MS = 30000;
    /* a station request settles within REQ_MS: its deadline fails the attempt itself, with or without an
     * AbortController (MFX-R21). Silence counts as "no analysis" only over reads at most ZERO_GAP_MS apart: a
     * longer gap (a hidden tab, a replay, a stopped sampler) starts the silence window again (MFX-R20) */
    var REQ_MS = 8000, ZERO_GAP_MS = 1000;
    var COLORS: Record<string, string> = { pink: 'ff4fd8', cyan: '2ee6ff', gold: 'ffd23f', green: '6dff5a', orange: 'ff8a3d', purple: 'a66bff', white: 'ffffff' };
    var STYLE_CH: Record<string, string> = { spectrum: 'S', pulse: 'P', particles: 'X' };
    var GPU_BUDGET = 2400, CANVAS_BUDGET = 600;

    type MfxTrack = { slug: string; title: string; artist: string; channel: string; permission: string; url: string; endsAt: number };
    type MfxLook = { style: string; color: string; intensity: number; lv: Float32Array; beat: number; energy: number; pt: number; ptAt: number; echoAt: number; wasBeat: boolean; fade: number };
    type MfxRemote = MfxLook & {
        pid: number; ownerId: number | string; owner: LmTeamMate | null; mask: number; scope: string;
        prev: Float32Array; next: Float32Array; pend: Float32Array; pendAt: number; hasPend: boolean; t0: number;
        lastAt: number; nickAt: number; nicks: string[]; pts: MfxGroup
    };
    /* the threat-record shape of LmRingPoint (targetX / targetY unused, kept equal to x / y) with its own line width and alpha */
    type MfxPoint = { x: number; y: number; size: number; targetX: number; targetY: number; lmW: number; lmA: number };
    type MfxGroup = { list: Array<MfxPoint | null>; n: number; last: number };

    /* ---------------- pure parts (also checked by developers/tests/settings.js) ---------------- */
    /* log-spaced band edges over the analyser bins (bin 0, the DC part, left out) */
    function bandEdges(nBins: number, bands: number): number[] {
        var e: number[] = [];
        for (var k = 0; k <= bands; k++) e.push(Math.max(1, Math.min(nBins, Math.round(Math.pow(nBins, k / bands)))));
        for (k = 1; k <= bands; k++) if (e[k]! <= e[k - 1]!) e[k] = Math.min(nBins, e[k - 1]! + 1);
        return e;
    }
    /* the mean of each band's bins, 0..1, into out; true when any bin was above 0 */
    function readLevels(bins: Uint8Array, edges: number[], out: Float32Array): boolean {
        var any = false;
        for (var b = 0; b < out.length; b++) {
            var a = edges[b]!, z = edges[b + 1]!, s = 0;
            for (var q = a; q < z && q < bins.length; q++) s += bins[q]!;
            var v = z > a ? s / ((z - a) * 255) : 0;
            out[b] = v > 1 ? 1 : v;
            if (s > 0) any = true;
        }
        return any;
    }
    function quant(v: number): number { var q = Math.round(v * 15); return q < 0 ? 0 : q > 15 ? 15 : q; }
    /* a sample packet; null for anything out of range */
    function encode(mask: number, style: string, color: string, intensity: number, seq: number, frames: Uint8Array): string | null {
        if (!(mask >= 1 && mask <= 63) || (mask | 0) !== mask) return null;
        var ch = STYLE_CH[style];
        if (!ch || !/^[0-9a-f]{6}$/.test(color) || !(intensity >= 0 && intensity <= 1) || frames.length !== FRAMES * (BANDS + 1)) return null;
        var s = '1' + (mask < 16 ? '0' : '') + mask.toString(16) + ch + color + quant(intensity).toString(16) + ((seq % 36 + 36) % 36).toString(36);
        for (var i = 0; i < frames.length; i++) {
            var f = frames[i]!;
            if (!(f >= 0 && f <= 15)) return null;
            s += f.toString(16);
        }
        return s;
    }
    var STOP = '100';
    type MfxDecoded = { stop: boolean; mask: number; style: string; color: string; intensity: number; seq: number; frames: number[] };
    function decode(payload: unknown): MfxDecoded | null {
        if (payload === STOP) return { stop: true, mask: 0, style: '', color: '', intensity: 0, seq: 0, frames: [] };
        if (typeof payload !== 'string' || payload.length !== 30) return null;
        var m = PAYLOAD_RE.exec(payload);
        if (!m) return null;
        var mask = parseInt(m[1]!, 16);
        if (!(mask >= 1 && mask <= 63)) return null;
        var style = m[2] === 'S' ? 'spectrum' : m[2] === 'P' ? 'pulse' : 'particles';
        var frames: number[] = [];
        for (var i = 0; i < m[6]!.length; i++) frames.push(parseInt(m[6]!.charAt(i), 16));
        return { stop: false, mask: mask, style: style, color: '#' + m[3], intensity: Math.max(0.2, parseInt(m[4]!, 16) / 15), seq: parseInt(m[5]!, 36), frames: frames };
    }
    /* how far a sender's levels are shown: 1 up to STALE_MS after its last packet, then down to 0 in FADE_MS */
    function fadeOf(age: number): number {
        if (!(age >= 0)) return 1;
        return age <= STALE_MS ? 1 : Math.max(0, 1 - (age - STALE_MS) / FADE_MS);
    }
    /* the detail for a cell of rPx screen pixels: 0 none, 1..3 (one less on the canvas fallback) */
    function detailOf(rPx: number, gpu: boolean): number {
        var d = rPx < 10 ? 0 : rPx < 40 ? 1 : rPx < 120 ? 2 : 3;
        return !gpu && d > 1 ? d - 1 : d;
    }
    var SPOKES = [0, 16, 24, 32], DOTS = [0, 2, 3, 4], PARTS = [0, 8, 16, 24];
    /* the points a cell of this detail and style takes at most */
    function pointsOf(style: string, detail: number): number {
        if (!detail) return 0;
        return style === 'pulse' ? 2 : style === 'particles' ? PARTS[detail]! : SPOKES[detail]! * DOTS[detail]!;
    }

    /* ---------------- state ---------------- */
    var A = {
        el: null as HTMLAudioElement | null, an: null as AnalyserNode | null, gain: null as GainNode | null,
        bins: null as Uint8Array | null, edges: [] as number[], state: 'off', track: null as MfxTrack | null,
        gen: 0, tries: 0, retryTimer: null as (() => void) | null, nextTimer: null as (() => void) | null, reqTimer: null as (() => void) | null, abort: null as LmScopeRequest | null,
        /* zeroSince / zeroCt: when and at which media time the silence began; zeroLast: its last read */
        zeroSince: 0, zeroCt: 0, zeroLast: 0, readAt: 0, listening: false,
        /* req: the station request that may still answer (clearTimers ends it); playSeq / waitPlay: the newest
         * play() and the one still waiting to start; playedMs: the media time that played since the last
         * failure or start (MFX-R18); stall*: the playback position seen last and since when; chkAt: when the
         * watchdog looked last */
        req: 0, playSeq: 0, waitPlay: 0, playedMs: 0, stallCt: -1, stallAt: 0, chkAt: 0,
        /* the slug whose credit was shown last: set only once its play() started (MFX-R15: a retry of a track that
         * never started still shows it), cleared by a start and a stop */
        announced: ''
    };
    var own: MfxLook = { style: 'spectrum', color: '#ff4fd8', intensity: 0.7, lv: new Float32Array(BANDS), beat: 0, energy: 0, pt: 0, ptAt: 0, echoAt: -1e9, wasBeat: false, fade: 1 };
    var ownAvgLow = 0;
    var tx = { timer: 0, seq: 0, frames: new Uint8Array(FRAMES * (BANDS + 1)), n: 0, sentStop: true, sent: 0, last: '', lastAt: -1e9, units: [] as LmMbUnit[] };
    var rem = new Map<number, MfxRemote>();
    var nickMap = new Map<string, MfxRemote>();
    var tickTimer = 0, scopeKey = '';
    var pool: MfxPoint[] = [], poolN = 0;
    var ownPts: MfxGroup = { list: [], n: 0, last: 0 };
    /* drawErr: failed frames in a row of ours; after 3 the effect stops drawing until a new start or another
     * renderer (drawErrKey / drawErrGpu / drawErrGen: the renderer, backend and context generation it failed on) */
    var drawT = new Float32Array(512), drawN = 0, drawErr = 0, drawErrKey: unknown = null, drawErrGpu = false, drawErrGen = 0;
    /* a nick that names more than the sender's players (another sender, teammate or our own player has it, or
     * more of its cells are in view than the sender's players have mass): no teammate effect on it */
    var nickClaim = new Map<string, MfxRemote | null>(), nickMass = new Map<string, number>();
    var stat = { ownPoints: 0, remotePoints: 0, frames: 0, reads: 0, received: 0, dropped: 0 };
    var api = {} as LmMusicFxApi;

    function clock(): number { return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now(); }
    function S(): LmSettingsValues | null { return typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? defaultmapsettings : null; }
    function app(): LmApplication | null { return root.application || null; }
    function sess(): string { return typeof lmSessionType === 'function' ? lmSessionType() : 'live'; }
    function T(k: string, v?: unknown): string { return typeof lmT === 'function' ? lmT(k, v) : k; }
    /* a setting's live value as the schema takes it, else its default (#253 Workstream D: lmSetting, the one
     * definition of the choices, ranges and defaults; this file loads after the core) */
    function val(k: 'musicFxColor' | 'musicFxStyle' | 'musicFxIntensity' | 'musicFxVolume' | 'volMaster'): unknown {
        var s = S(), d = lmSetting(k);
        if (!d) throw new Error('musicfx: no setting ' + k);
        return d.orDefault(s ? s[k] : undefined);
    }
    function colorHex(): string {
        var c = String(val('musicFxColor'));
        if (c === 'team') {
            var oc = typeof ogarcopythelb !== 'undefined' && ogarcopythelb ? String(ogarcopythelb.color || '') : '';
            return /^#[0-9a-fA-F]{6}$/.test(oc) ? oc.slice(1).toLowerCase() : COLORS['cyan']!;
        }
        return COLORS[c] || COLORS['pink']!;
    }
    function ownLook(): void {
        own.style = String(val('musicFxStyle'));
        own.color = '#' + colorHex();
        own.intensity = Number(val('musicFxIntensity'));
    }
    function enabled(): boolean { var s = S(); return !!(s && s.musicFx); }
    function showOthers(): boolean { var s = S(); return !s || s.musicFxShowOthers !== false; }
    function playing(): boolean { return A.state === 'playing' && !!A.an; }
    /* active: something to draw (never in a replay). The maintenance tick runs while something is active and
     * while the radio plays, a replay included: it watches the playback there with the sampler off (a hidden tab)
     * and makes the effect active again on the return to a live game (MFX-R19) */
    function setActive(): void {
        api.active = (playing() && enabled() && sess() !== 'replay') || rem.size > 0;
        var need = api.active || playing();
        if (need && !tickTimer) tickTimer = root.setInterval(tick, TICK_MS) as unknown as number;
        else if (!need && tickTimer) { root.clearInterval(tickTimer); tickTimer = 0; }
    }

    /* ---------------- the radio ---------------- */
    function volume(): number {
        var s = S();
        if (!s || s.musicFxMuted) return 0;
        return Number(val('musicFxVolume')) * Number(val('volMaster'));
    }
    function applyVolume(): void {
        if (A.gain) { var v = volume(); if (Math.abs(A.gain.gain.value - v) > 0.001) A.gain.gain.value = v; }
    }
    /* the state and the active flag first; the Settings panel only shows them, so a panel that cannot be drawn
     * never stops a retry, a release or a stop that follows (MFX-R23); the next change draws it again */
    function status(key: string): void {
        A.state = key;
        setActive();
        try { renderPanel(); } catch (e) { console.warn('[LM Music FX] panel:', e); }
    }
    /* #267: one attempt's retry, next-track and deadline timers and its station request, in the attempt's feature
     * scope: clearTimers ends them all with one dispose() */
    function attempt(): LmFeatureScope { return root.lmUtil.scope('musicFx.attempt'); }
    function clearTimers(): void {
        A.retryTimer = A.nextTimer = A.reqTimer = null;
        /* the request in flight ends here: its late answer or abort changes nothing (A.req) */
        A.req++;
        A.abort = null;
        attempt().dispose();
    }
    /* the element, its source node (app-audio's) and our analyser and gain behind it, made once */
    function graph(): boolean {
        var a = app();
        if (!A.el) {
            var el = new Audio();
            el.crossOrigin = 'anonymous';
            el.preload = 'auto';
            el.addEventListener('ended', function () { if (A.state === 'playing') nextTrack(A.gen, 0); });
            /* an error of the playing track or of the play() still waiting (MFX-R13: not one of a source given up and
             * released while a retry waits) */
            el.addEventListener('error', function () { if (A.state === 'playing' || A.waitPlay) fail(A.gen); });
            A.el = el;
        }
        var entry = a && typeof a._lmMediaSource === 'function' ? a._lmMediaSource(A.el) : null;
        if (!entry) return false;
        var ctx = entry.ctx;
        if (!A.an) {
            var an = ctx.createAnalyser();
            an.fftSize = 256;
            an.smoothingTimeConstant = 0.6;
            an.minDecibels = -90;
            an.maxDecibels = -20;
            var g = ctx.createGain();
            try { entry.src.disconnect(); } catch (e) { }
            entry.src.connect(an);
            an.connect(g);
            g.connect(ctx.destination);
            entry.gain = g;
            entry.mode = 'musicfx';
            A.an = an;
            A.gain = g;
            A.bins = new Uint8Array(an.frequencyBinCount);
            A.edges = bandEdges(an.frequencyBinCount, BANDS);
        }
        applyVolume();
        return true;
    }
    function trackOf(j: unknown): MfxTrack | null {
        var o = j && typeof j === 'object' ? (j as Record<string, unknown>)['now'] : null;
        if (!o || typeof o !== 'object') return null;
        var n = o as Record<string, unknown>;
        var url = '';
        var srcs = Array.isArray(n['sources']) ? n['sources'] as unknown[] : [];
        var probe = A.el || (typeof document !== 'undefined' ? document.createElement('audio') : null);
        for (var i = 0; i < srcs.length && !url; i++) {
            var sr = srcs[i] as Record<string, unknown> | null;
            if (!sr || typeof sr['url'] !== 'string' || !AUDIO_RE.test(sr['url'])) continue;
            var type = typeof sr['type'] === 'string' ? sr['type'] : '';
            if (!probe || !type || probe.canPlayType(type)) url = sr['url'];
        }
        if (!url && typeof n['streamUrl'] === 'string' && AUDIO_RE.test(n['streamUrl'])) url = n['streamUrl'];
        if (!url) return null;
        var ar = n['artist'] && typeof n['artist'] === 'object' ? n['artist'] as Record<string, unknown> : null;
        var str = function (v: unknown, max: number): string { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) : ''; };
        var channel = ar ? str(ar['channelUrl'], 260) : '';
        var pos = Number(n['positionMs']), dur = Number(n['durationMs']), ends = Number(n['endsAt']), now = Number((j as Record<string, unknown>)['serverTime']);
        return {
            slug: str(n['slug'], 80), title: str(n['title'], 120), artist: ar ? str(ar['name'], 80) : '',
            channel: LINK_RE.test(channel) ? channel : '', permission: str(n['permission'], 160), url: url,
            endsAt: ends > 0 && now > 0 && ends > now ? Math.min(ends - now, 900000) : (dur > 0 && pos >= 0 ? Math.max(0, dur - pos) : 0)
        };
    }
    /* now-playing once per track (the station's rule), then the track from where the station is */
    function nextTrack(gen: number, sameTries: number): void {
        if (gen !== A.gen) return;
        clearTimers();
        /* only this request's answer, failure or timeout counts: a newer track, retry or stop ends it (A.req) */
        var rq = A.req;
        var ac = attempt().request();
        A.abort = ac;
        var t0 = clock();
        /* the attempt's deadline settles it as a failure whether or not the request ever answers (MFX-R21):
         * fail() ends the request (A.req, abort), so its late answer or error changes nothing */
        A.reqTimer = attempt().timeout(function () {
            A.reqTimer = null;
            if (gen === A.gen && rq === A.req) fail(gen);
        }, REQ_MS);
        var init: RequestInit = { mode: 'cors', credentials: 'omit', cache: 'no-store' };
        if (ac.signal) init.signal = ac.signal;
        fetch(STATION_API, init).then(function (r) {
            if (!r.ok) throw new Error('http ' + r.status);
            return r.json();
        }).then(function (j: unknown) {
            if (gen !== A.gen || rq !== A.req) return;
            if (A.reqTimer) { A.reqTimer(); A.reqTimer = null; }
            ac.done();
            A.abort = null;
            var t = trackOf(j);
            if (!t) throw new Error('no playable track');
            var o = (j as Record<string, unknown>)['now'] as Record<string, unknown>;
            var pos = Number(o['positionMs']);
            var at = (pos > 0 ? pos : 0) + (clock() - t0) / 2;
            /* the same track again right at its end (asked a little early): ask once it has ended */
            if (A.track && A.track.slug === t.slug && t.endsAt < 1500 && sameTries < 3) {
                A.nextTimer = attempt().timeout(function () { A.nextTimer = null; nextTrack(gen, sameTries + 1); }, Math.max(300, t.endsAt + 300));
                return;
            }
            play(gen, t, at);
        }).catch(function () {
            if (gen === A.gen && rq === A.req) fail(gen);
        });
    }
    function play(gen: number, t: MfxTrack, atMs: number): void {
        if (gen !== A.gen) return;
        /* graph() makes the element on the first play */
        if (!graph() || !A.el) { fail(gen); return; }
        A.track = t;
        /* only the newest play() may change the state: an older one's late answer (its source was replaced) does not */
        var ps = ++A.playSeq;
        A.waitPlay = ps;
        A.el.src = t.url + '#t=' + Math.max(0, atMs / 1000).toFixed(2);
        A.zeroSince = 0;
        A.stallCt = -1;
        A.stallAt = clock();
        /* a track that never starts (the media stalls before its first frame) counts as a failure */
        if (A.nextTimer) A.nextTimer();
        A.nextTimer = attempt().timeout(function () {
            A.nextTimer = null;
            if (gen === A.gen && A.waitPlay === ps) fail(gen);
        }, LOAD_MS);
        var pr: Promise<void> | undefined;
        try { pr = A.el.play(); } catch (e) { pr = Promise.reject(e); }
        /* only the attempt still waiting may settle it: one a failure, a timeout or a stop gave up (fail and halt
         * move playSeq on and clear waitPlay) starts no sampling and takes no failure or blocked path (MFX-R13) */
        Promise.resolve(pr).then(function () {
            if (gen !== A.gen || ps !== A.playSeq || A.waitPlay !== ps) return;
            A.waitPlay = 0;
            if (A.nextTimer) { A.nextTimer(); A.nextTimer = null; }
            status('playing');
            startSampler();
            /* the credit once per track that started (MFX-R15): not again for a retry of the track already shown */
            if (A.announced !== t.slug) { A.announced = t.slug; credit(); }
        }, function (e: unknown) {
            if (gen !== A.gen || ps !== A.playSeq || A.waitPlay !== ps) return;
            A.waitPlay = 0;
            if (e && (e as { name?: string }).name === 'NotAllowedError') {
                clearTimers();
                stopSampler();
                /* the refused media let go as well (MFX-R16): nothing loads while it waits for Play, which asks
                 * the station again; its error events then start no retry (the error listener: state, waitPlay) */
                status('blocked');
                release();
                /* nothing plays or samples until Play: no visibility listener either */
                listen(false);
                return;
            }
            fail(gen);
        });
    }
    /* the element paused and its source let go; the element, its source node and the shared context stay */
    function release(): void {
        if (!A.el) return;
        try { A.el.pause(); } catch (e) { }
        try { A.el.removeAttribute('src'); A.el.load(); } catch (e) { }
    }
    function fail(gen: number): void {
        if (gen !== A.gen) return;
        stopSampler();
        /* a failure after STABLE_MS of media that really played starts the retries over; one soon after a start,
         * or after a long stall, pause or hidden tab with little playback, does not (MFX-R18) */
        if (A.playedMs >= STABLE_MS) A.tries = 0;
        A.playedMs = 0;
        /* the failed attempt is given up now: its play() settling later (during the wait below) is ignored
         * (MFX-R13) */
        A.playSeq++;
        A.waitPlay = 0;
        if (A.tries >= RETRY_MS.length) { halt('error'); return; }
        var wait = RETRY_MS[A.tries++]!;
        status('retry');
        clearTimers();
        /* nothing plays while it waits: the failed media paused and its source let go (a stalled stream that
         * resumes is not heard); the element, its source node and the shared context stay for the retry. The
         * media events this teardown may raise start no retry of their own (the error listener: waitPlay) */
        release();
        A.retryTimer = attempt().timeout(function () { A.retryTimer = null; if (gen === A.gen) nextTrack(gen, 0); }, wait);
    }
    /* the radio off: every pending request and timer of the last start ends with it (gen), and the visibility
     * listener (the one terminal cleanup: stop, an error, no analysis); the shared AudioContext, the element and
     * its source node stay for the next start */
    function halt(state: string): void {
        A.gen++;
        clearTimers();
        stopSampler();
        listen(false);
        A.playedMs = 0;
        A.playSeq++;
        A.waitPlay = 0;
        release();
        A.track = null;
        A.announced = '';
        A.zeroSince = 0;
        own.lv.fill(0);
        own.beat = own.energy = 0;
        status(state);
    }
    function start(): boolean {
        var a = app();
        if (!a || !enabled()) return false;
        if (typeof a._lmCanUseSpecialEffect === 'function' && !a._lmCanUseSpecialEffect('MusicFX')) {
            if (typeof toastr !== 'undefined' && toastr) toastr.warning(T('shop.notPremium'));
            return false;
        }
        if (sess() === 'replay') return false;
        /* the click that asked for it lets the shared context start (app-audio.js) */
        var ctx = typeof a._lmEnsureAudioCtx === 'function' ? a._lmEnsureAudioCtx(true) : null;
        if (!ctx) { halt('error'); return false; }
        A.gen++;
        A.tries = 0;
        A.playedMs = 0;
        /* a start (Play after a refused autoplay too) shows its first track's credit */
        A.announced = '';
        /* a new start draws again after a drawing failure */
        drawErr = 0;
        clearTimers();
        status('loading');
        var g = A.gen;
        listen(true);
        nextTrack(g, 0);
        return true;
    }
    /* #243 MFX-R26: the switch's newest change (a toggle, from the player or from code); a stop retires any older one */
    var switchRev = 0;
    function stop(): void {
        switchRev++;
        halt('off');
    }
    function credit(): void {
        var t = A.track;
        if (!t || typeof toastr === 'undefined' || !toastr) return;
        var esc = root.LM && root.LM.utils && typeof root.LM.utils.escapeHtml === 'function' ? root.LM.utils.escapeHtml : null;
        if (!esc) return;
        var who = t.artist ? (t.channel ? '<a href="' + esc(t.channel) + '" target="_blank" rel="noopener noreferrer">' + esc(t.artist) + '</a>' : esc(t.artist)) : esc(STATION_NAME);
        toastr.info(esc(T('pkg.musicfx.nowPlaying')) + ' <b>' + esc(t.title || STATION_NAME) + '</b> ' + esc(T('pkg.musicfx.by')) + ' ' + who +
            ' (<a href="' + STATION_SITE + '" target="_blank" rel="noopener noreferrer">' + STATION_NAME + '</a>)', '', { timeOut: 5000 });
    }

    /* ---------------- own levels and samples ---------------- */
    function readOwn(now: number): void {
        if (!A.an || !A.bins || now - A.readAt < 12) return;
        var dt = A.readAt ? Math.min(250, now - A.readAt) : 16;
        A.readAt = now;
        A.an.getByteFrequencyData(A.bins as Uint8Array<ArrayBuffer>);
        stat.reads++;
        var any = readLevels(A.bins, A.edges, own.lv);
        var e = 0;
        for (var b = 0; b < BANDS; b++) e += own.lv[b]!;
        own.energy = e / BANDS;
        var low = (own.lv[0]! + own.lv[1]!) / 2;
        ownAvgLow = ownAvgLow * 0.95 + low * 0.05;
        var hit = low > ownAvgLow * 1.35 && low > 0.25;
        own.beat = hit ? 1 : own.beat * Math.exp(-dt / 180);
        if (hit && !own.wasBeat) own.echoAt = now;
        own.wasBeat = hit;
        /* the station's audio no longer analysable (CORS changed): only silence for 6 s of the element playing
         * in a running context, read without a gap (a quiet start, a paused or suspended context, a read that is
         * not eligible and time nobody read, as a hidden tab or a replay, never count: MFX-R20) */
        var ctx = A.an.context;
        if (A.el && !A.el.paused && A.el.readyState >= 3 && ctx && ctx.state === 'running') {
            if (any) A.zeroSince = 0;
            else if (!A.zeroSince || now - A.zeroLast > ZERO_GAP_MS) { A.zeroSince = now; A.zeroCt = A.el.currentTime; }
            else if (now - A.zeroSince > 6000 && A.el.currentTime - A.zeroCt > 5) {
                halt('nocors');
                if (typeof toastr !== 'undefined' && toastr) toastr.warning(T('pkg.musicfx.noAnalysis'));
                return;
            }
            A.zeroLast = now;
        } else A.zeroSince = 0;
    }
    /* our players that show it: bit 0 P1 (the main player), bit n-1 the unit in slot n */
    function ownMask(): number {
        var LM = root.legendmod, m = 0;
        if (LM && LM.play && LM.playerCells && LM.playerCells.length) m |= 1;
        if (typeof lmMbUnits === 'function') {
            var u = lmMbUnits(tx.units);
            for (var i = 0; i < u.length; i++) {
                var x = u[i]!;
                if (typeof lmMbAlive === 'function' && lmMbAlive(x) && x.playerCellIDs && x.playerCellIDs.length) {
                    var slot = typeof lmMbSlotOf === 'function' ? lmMbSlotOf(x) : 2;
                    if (slot >= 1 && slot <= 6) m |= 1 << (slot - 1);
                }
            }
        }
        return m;
    }
    function send(payload: string): boolean {
        var a = app();
        var s = sess();
        if (!a || typeof a.sendAgileCommand !== 'function' || s === 'practice' || s === 'replay') return false;
        /* the relay keeps one sample per SEND_GAP_MS per connection: a late timer tick never sends two close
         * together (the stop is exempt: the relay takes it only after an accepted sample) */
        var now = clock();
        if (payload !== STOP && now - tx.lastAt < SEND_GAP_MS) return false;
        var ok = a.sendAgileCommand(17, payload);
        if (ok) { tx.sent++; tx.last = payload; if (payload !== STOP) tx.lastAt = now; }
        return ok;
    }
    function sendStop(): void {
        if (!tx.sentStop) { send(STOP); tx.sentStop = true; }
        tx.n = 0;
    }
    /* the one playback watchdog: the sampler runs it while the tab shows, the maintenance tick while the sampler
     * is off (a hidden tab, MFX-R17), with no analyser read and no packet. Only the attempt that started playing
     * is watched; a paused element or a play() still waiting is no stall. Playback that stopped moving for
     * STALL_MS (the stream stalled) is a failure of the track, not silence. Media time that moved forward no
     * faster than the clock between two looks counts as played (MFX-R18); a jump (a reposition) or a stall
     * does not. True: it failed the track */
    function watch(now: number): boolean {
        var ae = A.el;
        if (!playing() || !ae || A.waitPlay) return false;
        /* a pause is no stall: the stall time starts again from the end of the pause */
        if (ae.paused) { A.stallAt = A.chkAt = now; return false; }
        var ct = ae.currentTime;
        if (ct !== A.stallCt) {
            var d = (ct - A.stallCt) * 1000;
            if (A.stallCt >= 0 && d > 0 && d <= now - A.chkAt + 1000) A.playedMs += d;
            A.stallCt = ct;
            A.stallAt = now;
        } else if (now - A.stallAt >= STALL_MS) { fail(A.gen); return true; }
        A.chkAt = now;
        return false;
    }
    /* every SAMPLE_MS while the radio plays and the tab shows: a sample, every FRAMES samples a packet */
    function sample(): void {
        if (!playing() || !enabled()) { stopSampler(); return; }
        applyVolume();
        var now = clock();
        /* a replay shows none of it and sends nothing: only the playback is watched, no analyser read (MFX-R19) */
        if (sess() === 'replay') { tx.n = 0; A.zeroSince = 0; watch(now); return; }
        readOwn(now);
        if (!playing() || watch(now)) return;
        var o = tx.n * (BANDS + 1);
        for (var b = 0; b < BANDS; b++) tx.frames[o + b] = quant(own.lv[b]!);
        tx.frames[o + BANDS] = quant(own.beat);
        if (++tx.n < FRAMES) return;
        tx.n = 0;
        var mask = ownMask();
        if (!mask) { sendStop(); return; }
        ownLook();
        var p = encode(mask, own.style, own.color.slice(1), own.intensity, tx.seq, tx.frames);
        tx.seq = (tx.seq + 1) % 36;
        if (p && send(p)) tx.sentStop = false;
    }
    function startSampler(): void {
        if (tx.timer || typeof document !== 'undefined' && document.hidden) return;
        tx.n = 0;
        /* silence seen before the sampler stopped is no evidence now (MFX-R20) */
        A.zeroSince = 0;
        tx.timer = root.setInterval(sample, SAMPLE_MS) as unknown as number;
    }
    function stopSampler(): void {
        if (tx.timer) { root.clearInterval(tx.timer); tx.timer = 0; }
        A.zeroSince = 0;
        sendStop();
    }
    function onVisibility(): void {
        if (typeof document === 'undefined') return;
        if (document.hidden) stopSampler();
        else if (playing()) startSampler();
        setActive();
    }
    function listen(on: boolean): void {
        if (on === A.listening || typeof document === 'undefined') return;
        A.listening = on;
        if (on) document.addEventListener('visibilitychange', onVisibility);
        else document.removeEventListener('visibilitychange', onVisibility);
    }

    /* ---------------- teammates ---------------- */
    function relayScope(): string {
        var ws = root.ogarioWS || null;
        var rs = ws && typeof ws.getRelayState === 'function' ? ws.getRelayState() : null;
        var LM = root.legendmod;
        return ((LM && LM._connectSeq) || 0) + ':' + (rs ? rs.mode + ':' + rs.roomRev + ':' + (rs.agileGen || 0) : '-');
    }
    function clearRemote(): void {
        rem.clear();
        nickMap.clear();
        setActive();
    }
    /* the nicks a sender's effect is drawn on, each only for a player of the mask: P1's is the relay nick (the
     * sender's opcode 10 nick and its slot 1 record both carry ogarcopythelb.nick, app-ppv7.js), only with bit 0;
     * the others are its multibox players' records (_lmTeamUnits) of a masked slot. The player the sender
     * controls, when that is not P1, has no record of its own (its position is the main one, its nick is not
     * sent): no effect on it rather than a guess. */
    function resolveNicks(st: MfxRemote, now: number): void {
        st.nickAt = now;
        var a = app(), out: string[] = [];
        var owner = st.owner;
        if (owner && owner.nick && (st.mask & 1)) out.push(String(owner.nick));
        var units = a && a._lmTeamUnits ? a._lmTeamUnits : null;
        for (var i = 0; units && i < units.length; i++) {
            var u = units[i]!;
            if (u._lmTeamOwner === st.ownerId && u._lmTeamSlot >= 1 && u._lmTeamSlot <= 6 && (st.mask & (1 << (u._lmTeamSlot - 1))) && u.nick && out.indexOf(String(u.nick)) < 0) out.push(String(u.nick));
        }
        st.nicks = out;
    }
    /* nick -> sender, only where the nick names that sender's players alone: a nick claimed by two senders, held
     * by another living teammate, another owner's multibox player or one of our own players, or carried by more
     * cells in view than the sender's players' reported mass (an unrelated player of the same name) is left out */
    function rebuildNicks(): void {
        nickMap.clear();
        nickClaim.clear();
        if (!rem.size) return;
        rem.forEach(function (r) {
            for (var k = 0; k < r.nicks.length; k++) {
                var n = r.nicks[k]!;
                if (!n) continue;
                var c = nickClaim.get(n);
                if (c === undefined) nickClaim.set(n, r); else if (c !== r) nickClaim.set(n, null);
            }
        });
        var a = app(), i: number, c: MfxRemote | null | undefined;
        var tp = a && a.teamPlayers ? a.teamPlayers : null;
        for (i = 0; tp && i < tp.length; i++) {
            var t = tp[i];
            if (!t || !t.nick || t.alive === false) continue;
            c = nickClaim.get(String(t.nick));
            if (c && c.ownerId !== t.id) nickClaim.set(String(t.nick), null);
        }
        var units = a && a._lmTeamUnits ? a._lmTeamUnits : null;
        for (i = 0; units && i < units.length; i++) {
            var u = units[i]!;
            if (!u.nick) continue;
            c = nickClaim.get(String(u.nick));
            if (c && c.ownerId !== u._lmTeamOwner) nickClaim.set(String(u.nick), null);
        }
        var me = typeof ogarcopythelb !== 'undefined' && ogarcopythelb ? String(ogarcopythelb.nick || '') : '';
        if (me && nickClaim.has(me)) nickClaim.set(me, null);
        if (typeof lmMbUnits === 'function') {
            var mine = lmMbUnits(tx.units);
            for (i = 0; i < mine.length; i++) {
                var mn = mine[i] && mine[i]!.nick ? String(mine[i]!.nick) : '';
                if (mn && nickClaim.has(mn)) nickClaim.set(mn, null);
            }
        }
        /* the cells in view of each claimed nick against the mass its sender reports (its main record, the one it
         * controls, and its multibox players of that nick; a second late by up to a second, hence the margin) */
        var LM = root.legendmod, cells = LM && LM.cells ? LM.cells : null;
        nickMass.clear();
        for (i = 0; cells && i < cells.length; i++) {
            var cl = cells[i];
            if (!cl || cl.isPlayerCell || cl.isVirus || cl.isFood || !cl.targetNick || !nickClaim.get(cl.targetNick)) continue;
            var r0 = +cl.size;
            if (r0 > 0) nickMass.set(cl.targetNick, (nickMass.get(cl.targetNick) || 0) + r0 * r0 / 100);
        }
        nickMass.forEach(function (seen, n) {
            var r = nickClaim.get(n);
            if (!r) return;
            var told = r.owner && +r.owner.mass > 0 ? +r.owner.mass : 0;
            for (var j = 0; units && j < units.length; j++) {
                var uu = units[j]!;
                if (uu._lmTeamOwner === r.ownerId && String(uu.nick || '') === n && +uu.mass > 0) told += +uu.mass;
            }
            if (seen > told * 1.3 + 30) nickClaim.set(n, null);
        });
        nickClaim.forEach(function (r, n) { if (r) nickMap.set(n, r); });
    }
    function receive(owner: LmTeamMate, payload: string, senderPid: number, gen: number, roomSeq: number): boolean {
        stat.received++;
        var s = sess();
        /* Practice and replays show no teammate: what was shown before goes at once */
        if ((s === 'practice' || s === 'replay') && rem.size) clearRemote();
        if (!showOthers() || s === 'practice' || s === 'replay' || !owner || !(senderPid > 0)) { stat.dropped++; return false; }
        var d = decode(payload);
        if (!d) { stat.dropped++; return false; }
        var sc = relayScope();
        if (sc !== scopeKey) { scopeKey = sc; clearRemote(); }
        var key = gen + ':' + roomSeq, now = clock();
        var st = rem.get(senderPid);
        if (st && st.scope !== key) { rem.delete(senderPid); st = undefined; }
        if (d.stop) {
            if (st) { rem.delete(senderPid); rebuildNicks(); }
            setActive();
            return true;
        }
        if (st && now - st.lastAt < RECV_MIN_GAP) { stat.dropped++; return false; }
        if (!st) {
            if (rem.size >= MAX_SENDERS) {
                var stale: number | null = null;
                rem.forEach(function (r, pid) { if (stale === null && now - r.lastAt > STALE_MS) stale = pid; });
                if (stale === null) { stat.dropped++; return false; }
                rem.delete(stale);
            }
            st = {
                style: d.style, color: d.color, intensity: d.intensity, lv: new Float32Array(BANDS), beat: 0, energy: 0, pt: 0, ptAt: 0, echoAt: -1e9, wasBeat: false, fade: 1,
                pid: senderPid, ownerId: owner.id, owner: owner, mask: d.mask, scope: key,
                prev: new Float32Array(BANDS + 1), next: new Float32Array(BANDS + 1), pend: new Float32Array(BANDS + 1), pendAt: 0, hasPend: false, t0: now,
                lastAt: 0, nickAt: -1e9, nicks: [], pts: { list: [], n: 0, last: 0 }
            };
            rem.set(senderPid, st);
        }
        /* the shown levels now are where the next sample starts from */
        interp(st, now);
        st.prev.set(st.lv);
        st.prev[BANDS] = st.beat;
        for (var b = 0; b <= BANDS; b++) { st.next[b] = d.frames[b]! / 15; st.pend[b] = d.frames[BANDS + 1 + b]! / 15; }
        st.t0 = now;
        st.pendAt = now + SAMPLE_MS;
        st.hasPend = true;
        st.lastAt = now;
        st.style = d.style;
        st.color = d.color;
        st.intensity = d.intensity;
        var maskChanged = st.mask !== d.mask || st.owner !== owner;
        st.mask = d.mask;
        st.owner = owner;
        st.ownerId = owner.id;
        if (maskChanged || now - st.nickAt >= NICK_MS) { resolveNicks(st, now); rebuildNicks(); }
        setActive();
        return true;
    }
    /* a sender's levels at now: between its last two samples, faded once its packets stop */
    function interp(st: MfxRemote, now: number): void {
        if (st.hasPend && now >= st.pendAt) {
            for (var i = 0; i <= BANDS; i++) st.prev[i] = st.next[i]!;
            st.next.set(st.pend);
            st.t0 = st.pendAt;
            st.hasPend = false;
        }
        var k = (now - st.t0) / SAMPLE_MS;
        k = k < 0 ? 0 : k > 1 ? 1 : k;
        st.fade = st.lastAt ? fadeOf(now - st.lastAt) : 1;
        var e = 0;
        for (var b = 0; b < BANDS; b++) {
            var v = (st.prev[b]! + (st.next[b]! - st.prev[b]!) * k) * st.fade;
            st.lv[b] = v;
            e += v;
        }
        st.energy = e / BANDS;
        var bt = (st.prev[BANDS]! + (st.next[BANDS]! - st.prev[BANDS]!) * k) * st.fade;
        if (bt > 0.6 && !st.wasBeat) st.echoAt = now;
        st.wasBeat = bt > 0.6;
        st.beat = bt;
    }
    /* every TICK_MS while something is active or the radio plays (setActive): a new relay connection or room, Practice or a replay clears the
     * teammates, a faded one or one that left the relay list goes, the nicks follow the multibox players and the
     * cells in view */
    function tick(): void {
        var now = clock();
        /* the radio's stall check while the sampler is off (a hidden tab): the music plays on, so a stall there
         * still ends in the bounded retries (MFX-R17) */
        if (!tx.timer) watch(now);
        if (rem.size) {
            var s = sess();
            if (s === 'practice' || s === 'replay') { clearRemote(); return; }
            var sc = relayScope();
            if (sc !== scopeKey) { scopeKey = sc; clearRemote(); return; }
            var a = app();
            var gone: number[] | null = null;
            rem.forEach(function (st, pid) {
                var left = !!(a && typeof a.checkPlayerID === 'function' && a.checkPlayerID(st.ownerId) === null);
                if (left || now - st.lastAt > STALE_MS + FADE_MS) (gone || (gone = [])).push(pid);
                else if (now - st.nickAt >= NICK_MS) resolveNicks(st, now);
            });
            if (gone) for (var i = 0; i < (gone as number[]).length; i++) rem.delete((gone as number[])[i]!);
            rebuildNicks();
        }
        setActive();
    }

    /* ---------------- drawing ---------------- */
    function point(): MfxPoint | null {
        if (poolN < pool.length) return pool[poolN++]!;
        if (pool.length >= GPU_BUDGET) return null;
        var p = { x: 0, y: 0, size: 1, targetX: 0, targetY: 0, lmW: 1, lmA: 0 };
        pool.push(p);
        poolN++;
        return p;
    }
    function put(g: MfxGroup, x: number, y: number, pathR: number, w: number, a: number): boolean {
        var p = point();
        if (!p) return false;
        p.x = p.targetX = x; p.y = p.targetY = y; p.size = pathR; p.lmW = w; p.lmA = a;
        g.list[g.n++] = p;
        return true;
    }
    function flush(dr: DrawRender2D, g: MfxGroup, color: string): void {
        for (var i = g.n; i < g.last; i++) g.list[i] = null;
        g.last = g.n;
        if (g.n) dr.drawPixiRingsBatch(g.list, 0, color, 1, 1, 4);
        g.n = 0;
    }
    /* one cell's points of a look: how many were made (0 when the frame's budget is used up) */
    function cellPoints(g: MfxGroup, look: MfxLook, c: LmCell, scale: number, gpu: boolean, now: number, slow: boolean, left: number): number {
        var r = +c.size, x = +c.x, y = +c.y;
        if (!(r > 0) || !isFinite(x) || !isFinite(y)) return 0;
        var detail = detailOf(r * scale, gpu);
        var need = pointsOf(look.style, detail);
        if (!need || need > left) return 0;
        var I = look.intensity, fade = look.fade, px = 1 / scale, lv = look.lv, made = 0;
        if (look.style === 'pulse') {
            var R = r * (1.02 + 0.1 * look.energy * I) + 2 * px;
            var w = Math.max(1.5 * px, r * (0.015 + 0.05 * look.beat * I));
            if (put(g, x, y, R + w / 2, w, (0.35 + 0.65 * Math.max(look.beat, look.energy)) * fade)) made++;
            var ph = (now - look.echoAt) / 600;
            if (ph >= 0 && ph < 1) {
                var w2 = Math.max(1 * px, r * 0.012);
                if (put(g, x, y, r * (1.04 + 0.3 * ph * I) + w2 / 2, w2, (1 - ph) * 0.6 * fade)) made++;
            }
            return made;
        }
        if (look.style === 'particles') {
            var n = PARTS[detail]!;
            for (var k = 0; k < n; k++) {
                var f = (look.pt * (0.25 + ((k * 0.618034) % 1) * 0.5) + ((k * 0.371) % 1)) % 1;
                var a = k * 2.399963 + now * (slow ? 0.0001 : 0.0002);
                var v = lv[k % BANDS]!;
                var dist = r * (1.03 + 0.5 * f * I);
                var dot = Math.max(2.5 * px, r * (0.03 + 0.04 * v * I));
                var al = (1 - f) * (0.3 + 0.7 * v) * fade;
                if (al <= 0.01) continue;
                if (put(g, x + Math.cos(a) * dist, y + Math.sin(a) * dist, dot / 2, dot, al)) made++;
            }
            return made;
        }
        var m = SPOKES[detail]!, dots = DOTS[detail]!, step = Math.max(5 * px, r * 0.11), dr0 = r * 1.04 + step * 0.4;
        var dotR = Math.max(2.2 * px, step * 0.42);
        for (var i = 0; i < m; i++) {
            var u = Math.abs(((i + 0.5) / m) * 2 - 1);
            var band = Math.min(BANDS - 1, Math.floor(u * BANDS));
            var lvl = lv[band]! * (0.55 + 0.45 * I);
            var cnt = Math.round(lvl * dots);
            if (!cnt) continue;
            var ang = -Math.PI / 2 + (i + 0.5) / m * Math.PI * 2;
            var ca = Math.cos(ang), sa = Math.sin(ang);
            var alpha = (0.45 + 0.55 * lvl) * fade;
            for (var j = 0; j < cnt; j++) {
                var d = dr0 + (j + 0.5) * step;
                if (put(g, x + ca * d, y + sa * d, dotR / 2, dotR, alpha)) made++;
            }
        }
        return made;
    }
    function cellsOf(list: ArrayLike<LmCell | null | undefined> | null | undefined, g: MfxGroup, look: MfxLook, scale: number, gpu: boolean, now: number, slow: boolean, budget: number, view: number[]): number {
        var used = 0;
        for (var i = 0; list && i < list.length; i++) {
            var c = list[i];
            if (!c || c.removed || (c as { invisible?: boolean }).invisible === true) continue;
            var r = +c.size;
            if (c.x + r * 1.6 < view[0]! || c.x - r * 1.6 > view[2]! || c.y + r * 1.6 < view[1]! || c.y - r * 1.6 > view[3]!) continue;
            used += cellPoints(g, look, c, scale, gpu, now, slow, budget - used);
        }
        return used;
    }
    var view = [0, 0, 0, 0];
    function advance(look: MfxLook, now: number, slow: boolean): void {
        var dt = look.ptAt ? Math.min(100, now - look.ptAt) : 0;
        look.ptAt = now;
        look.pt += dt / 1000 * (0.4 + 1.2 * look.energy) * (slow ? 0.5 : 1);
        if (look.pt > 1e6) look.pt = 0;
    }
    function draw(dr: DrawRender2D): void {
        if (!api.active) return;
        var P = dr._lmPixi as unknown as Record<string, unknown> | null | undefined;
        var gpu = !!(P && P['rings'] && typeof dr._lmPixiActive === 'function' && dr._lmPixiActive());
        /* stopped after 3 failed frames: drawn again on another renderer (a backend switch, a restored context: a
         * context restored in place keeps P but has a new _lmGlGen, MFX-R24) */
        var gen = +dr._lmGlGen || 0;
        if (drawErr >= 3) {
            if (P === drawErrKey && gpu === drawErrGpu && gen === drawErrGen) return;
            drawErr = 0;
        }
        var t0 = clock();
        try {
            var sNow = sess();
            if (sNow === 'replay') return;
            /* Practice shows our own effect only: a teammate's shown before goes at once */
            if (sNow === 'practice' && rem.size) clearRemote();
            var scale = +dr.scale, W = +dr.canvasWidth, H = +dr.canvasHeight;
            if (!(scale > 0) || !(W > 0) || !(H > 0)) return;
            var budget = gpu ? GPU_BUDGET : CANVAS_BUDGET;
            var hw = W / scale / 2, hh = H / scale / 2;
            view[0] = dr.camX - hw; view[1] = dr.camY - hh; view[2] = dr.camX + hw; view[3] = dr.camY + hh;
            var s = S(), slow = !!(s && s.reducedMotion);
            poolN = 0;
            var used = 0, LM = root.legendmod;
            stat.frames++;
            if (playing() && enabled()) {
                readOwn(t0);
                ownLook();
                own.fade = 1;
                advance(own, t0, slow);
                if (LM && LM.playerCells) used += cellsOf(LM.playerCells, ownPts, own, scale, gpu, t0, slow, budget - used, view);
                if (typeof lmMbUnits === 'function') {
                    var units = lmMbUnits(tx.units);
                    for (var i = 0; i < units.length && used < budget; i++) {
                        var u = units[i]!;
                        if (typeof lmMbAlive === 'function' && !lmMbAlive(u)) continue;
                        if (typeof u.getOwnPlayerCells === 'function') used += cellsOf(u.getOwnPlayerCells(), ownPts, own, scale, gpu, t0, slow, budget - used, view);
                    }
                }
                stat.ownPoints = ownPts.n;
                flush(dr, ownPts, own.color);
            }
            if (rem.size && showOthers() && LM && LM.cells && nickMap.size) {
                frameNow = t0;
                frameSlow = slow;
                frameDr = dr;
                rem.forEach(interpOne);
                var cells = LM.cells, rp = 0;
                for (var ci = 0; ci < cells.length && used < budget; ci++) {
                    var c = cells[ci];
                    if (!c || c.isPlayerCell || c.isVirus || c.isFood || !c.targetNick) continue;
                    var st = nickMap.get(c.targetNick);
                    if (!st || st.fade <= 0) continue;
                    var one = cellsOf(oneCell(c), st.pts, st, scale, gpu, t0, slow, budget - used, view);
                    used += one;
                    rp += one;
                }
                stat.remotePoints = rp;
                rem.forEach(flushOne);
                frameDr = null;
            }
            drawErr = 0;
        } catch (e) {
            /* the failed frame's points go with it (MFX-R22): every group starts the next frame empty, so no pooled
             * point of this frame is drawn again or counted twice */
            ownPts.n = 0;
            rem.forEach(dropPts);
            /* a broken frame of ours never breaks the game's: after 3 in a row the effect stops drawing on this
             * renderer (stats().drawStopped) */
            if (++drawErr === 3) {
                drawErrKey = P;
                drawErrGpu = gpu;
                drawErrGen = gen;
                console.warn('[LM Music FX] drawing stopped:', e);
            }
        } finally {
            drawT[drawN++ & 511] = clock() - t0;
        }
    }
    /* the per-sender steps of a frame, made once (no closure per frame) */
    var frameNow = 0, frameSlow = false, frameDr: DrawRender2D | null = null;
    function interpOne(st: MfxRemote): void { interp(st, frameNow); advance(st, frameNow, frameSlow); }
    function flushOne(st: MfxRemote): void { if (frameDr) flush(frameDr, st.pts, st.color); }
    function dropPts(st: MfxRemote): void { st.pts.n = 0; }
    var one1: Array<LmCell | null> = [null];
    function oneCell(c: LmCell): Array<LmCell | null> { one1[0] = c; return one1; }

    /* ---------------- the panel (Settings > Chat & Audio > Music FX) ---------------- */
    function el(tag: string, cls?: string, text?: string): HTMLElement {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function renderPanel(): void {
        if (typeof document === 'undefined') return;
        var box = document.getElementById('lm-musicfx-panel');
        if (!box) return;
        while (box.firstChild) box.removeChild(box.firstChild);
        var row = el('div', 'lm-mfx-row');
        var on = A.state === 'playing' || A.state === 'loading' || A.state === 'retry';
        var b = el('button', 'btn btn-sm ' + (on ? 'btn-danger' : 'btn-success'), T(on ? 'pkg.musicfx.stop' : 'pkg.musicfx.play')) as HTMLButtonElement;
        b.type = 'button';
        b.disabled = !enabled();
        b.addEventListener('click', function (e) {
            e.preventDefault();
            if (A.state === 'playing' || A.state === 'loading' || A.state === 'retry') stop(); else start();
        });
        row.appendChild(b);
        var stKey = A.state === 'playing' ? 'pkg.musicfx.playing' : A.state === 'loading' ? 'pkg.musicfx.loading' : A.state === 'retry' ? 'pkg.musicfx.retry' :
            A.state === 'blocked' ? 'pkg.musicfx.blocked' : A.state === 'error' ? 'pkg.musicfx.error' : A.state === 'nocors' ? 'pkg.musicfx.noAnalysis' : enabled() ? 'pkg.musicfx.stopped' : 'pkg.musicfx.off';
        row.appendChild(el('span', 'lm-mfx-status', ' ' + T(stKey)));
        /* owner 2026-12-15: Settings notes are tooltips of their row, not lines */
        row.title = T('pkg.musicfx.note');
        box.appendChild(row);
        var t = A.track;
        if (t && A.state === 'playing') {
            var cr = el('div', 'lm-mfx-credit');
            cr.appendChild(el('span', '', T('pkg.musicfx.nowPlaying') + ' '));
            cr.appendChild(el('b', '', t.title || STATION_NAME));
            if (t.artist) {
                cr.appendChild(el('span', '', ' ' + T('pkg.musicfx.by') + ' '));
                if (t.channel) {
                    var a = el('a', '', t.artist) as HTMLAnchorElement;
                    a.href = t.channel;
                    a.target = '_blank';
                    a.rel = 'noopener noreferrer';
                    cr.appendChild(a);
                } else cr.appendChild(el('span', '', t.artist));
            }
            box.appendChild(cr);
            if (t.permission) box.appendChild(el('div', 'lm-mfx-perm', t.permission));
        }
        var stn = el('div', 'lm-mfx-station');
        stn.appendChild(el('span', '', T('pkg.musicfx.station') + ' '));
        var sa = el('a', '', STATION_NAME) as HTMLAnchorElement;
        sa.href = STATION_SITE;
        sa.target = '_blank';
        sa.rel = 'noopener noreferrer';
        stn.appendChild(sa);
        box.appendChild(stn);
    }
    function mount(): void {
        if (typeof document === 'undefined') return;
        if (!document.getElementById('lm-mfx-style')) {
            var st = document.createElement('style');
            st.id = 'lm-mfx-style';
            /* a Settings row's look (ogario.v3.css #og-options): 12px, the sides of the rows; secondary text in the theme's
             * second text colour (menuTextColor2), not faded */
            st.textContent = '#lm-musicfx-panel{padding-top:6px;padding-bottom:4px;font-size:12px;line-height:1.4}#lm-musicfx-panel .lm-mfx-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}' +
                '#lm-musicfx-panel .lm-mfx-credit,#lm-musicfx-panel .lm-mfx-station{margin-top:4px}#lm-musicfx-panel .lm-mfx-perm{margin-top:2px;color:var(--lm-tc2,#8096a7)}';
            document.head.appendChild(st);
        }
        renderPanel();
        /* the switch itself (a click, never an import or a profile) starts or stops the radio. #243 MFX-R25: a value
         * only shown on the switch (app-menu.js _lmOptionUi marks its change _lmShown) starts nothing, and a
         * toggle starts the radio only when it turned the switch on and Music FX is still on when it runs (a later
         * toggle off is not undone by an older queued one); any change with Music FX off stops it */
        var sw = document.getElementById('musicFx') as (HTMLInputElement & { _lmMfx?: boolean; _lmShown?: boolean }) | null;
        if (sw && !sw._lmMfx) {
            var box = sw;
            box._lmMfx = true;
            box.addEventListener('change', function () {
                /* MFX-R26: only the newest change may start it (a later change of either kind, or a stop, retires it) */
                var byPlayer = !box._lmShown && !!box.checked, mine = ++switchRev;
                root.setTimeout(function () { if (!enabled()) stop(); else if (byPlayer && mine === switchRev) start(); renderPanel(); }, 0);
            });
        }
    }

    api.active = false;
    api.draw = draw;
    api.receive = receive;
    api.start = start;
    api.stop = stop;
    api.mount = mount;
    api.state = function () { return A.state; };
    api.stats = function () {
        var n = Math.min(drawN, 512), arr: number[] = [];
        for (var i = 0; i < n; i++) arr.push(drawT[i]!);
        arr.sort(function (a, b) { return a - b; });
        var q = function (p: number): number { return n ? +arr[Math.min(n - 1, Math.floor(p * n))]!.toFixed(4) : 0; };
        return {
            state: A.state, track: A.track ? A.track.slug : '', ownPoints: stat.ownPoints, remotePoints: stat.remotePoints, remotes: rem.size,
            frames: stat.frames, reads: stat.reads, received: stat.received, dropped: stat.dropped, sent: tx.sent, last: tx.last,
            drawMs: { n: n, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: n ? +arr[n - 1]!.toFixed(4) : 0 },
            level: own.energy, decoders: A.el ? 1 : 0, drawStopped: drawErr >= 3
        };
    };
    api._pure = { bandEdges: bandEdges, readLevels: readLevels, quant: quant, encode: encode, decode: decode, fadeOf: fadeOf, detailOf: detailOf, pointsOf: pointsOf, trackOf: trackOf };
    api._test = {
        remote: function (pid: number) { var st = rem.get(pid); return st ? { lv: Array.prototype.slice.call(st.lv) as number[], fade: st.fade, nicks: st.nicks.slice(), style: st.style, color: st.color } : null; },
        interp: function (pid: number, now: number) { var st = rem.get(pid); if (st) interp(st, now); },
        tick: tick, sample: sample, pool: function () { return pool.length; }, graphNodes: function () { return { an: !!A.an, gain: !!A.gain, el: !!A.el }; },
        timers: function () { return { tick: !!tickTimer, sampler: !!tx.timer, retry: !!A.retryTimer, next: !!A.nextTimer, listening: A.listening }; }
    };
    root.LMMusicFx = api;

    /* Settings: "Show teammates' Music FX" off drops them; Music FX off stops the radio (an import may turn it
     * off, never on: only the switch's click and Play start it) */
    if (root.LMEvents && typeof root.LMEvents.on === 'function') {
        root.LMEvents.on('settingsChange', function (d) {
            if (!d) return;
            if (d.key === 'musicFxShowOthers' && !showOthers()) clearRemote();
            if (d.key === 'musicFx' && !enabled() && A.state !== 'off') stop();
            if (d.key === 'musicFx') renderPanel();
            /* mute and volume reach the radio's gain at once, a hidden tab too (MFX-R14: not only with the sampler,
             * which a hidden tab stops) */
            if (d.key === 'musicFxMuted' || d.key === 'musicFxVolume' || d.key === 'volMaster') applyVolume();
        });
    }
    mount();
})(window);
