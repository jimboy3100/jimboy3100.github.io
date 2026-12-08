// @ts-check
/* profiler-net.js: clientProfiler.net, the role timing (moved unchanged out of profiler.js, 115 P07).
 * Loaded right before profiler.js, which takes it as clientProfiler.net (window._lmProfilerNet); it
 * reads window.clientProfiler only when a capture starts, stops or reports.
 *
 * Role timing (handoff GP-04/05): where the main thread's time goes per connection role,
 * and how late the controlled player's input goes out. Off until net.start() (or the
 * developer mode, as the HUD: sync); off, each packet / input path checks netOn only.
 * Fixed buffers, nothing made per sample: per metric a count, sum, max and a histogram
 * (4 buckets per octave, 0.01 .. ~650 ms; percentiles are bucket tops). performance.now()
 * only. Roles: main (P1), unitCtl (the unit in control), unit, spect (in-game spectator),
 * tile (Full Map). Per role: cb (a socket message: shift, decode, handling; spect.js
 * onmessage, not the main socket's), apply (a whole world update: check + apply; main: its
 * compressed updates), gap (between two applied updates of one connection). Input of the
 * player in control: cursorLate (its 40 ms cursor timer past 40 ms), inputToSend (first
 * unsent mouse move to the cursor send), inputDelay (event timeStamp to handler); loopLag (a
 * 50 ms probe's delay), renderCpu / frameGap (renderFrame CPU, the submission-end interval:
 * not the display refresh).
 * Stages of a spect.js message per role (no main: its decoder is ws-client.js'): shift
 * (DataView + protocol shift), lz4 (opcode 255's decompression), check (Spect.updateCells'
 * walk over a world update with LM._lmWorldWalk, before it is applied); the rest of cb is the parse + apply.
 * The Full Map tile queue (spect.js Spect._lmTQRun, GQ-R05): tileQWait (a message's wait,
 * receive to the start of its handling), tileQDepth (messages queued at a slice's start;
 * the unit is a message, not ms), tileQSlice (a slice's ms), tileQSlices (slices per frame,
 * once the capture had one) and tileQOverdue (messages handled past a slice's budget).
 *
 * 115 P07: a capture (start / reset) is an epoch: a span that started before it (t0 < since), a
 * message queued before it, a per-source baseline of an earlier capture (the source WeakMap is
 * replaced) never feeds it. phases / step: histograms of the world frame step's phases
 * (recordPhase / recordStep, profiler on). The frame's outer scopes (drawRender.render): overlay
 * (the Practice / Replay painters, when one ran), pixiSubmit (the main-thread _lmPixiPresent call,
 * not GPU completion), afterFrame (window._lmAfterFrame); the callback's own CPU is rafCpu (D-02
 * callback). The RAF rows (D-01, D-14): rafGap (RAF timestamp interval), rafCallbackLag (timestamp to
 * callback entry), rafCpu (entry to exit of a callback that attempted a frame; a hold or FPS-limit
 * skip is counted in rafSkipped), submitGap (timestamp interval of frames that were submitted or
 * shown by Canvas); a backwards or long gap (max(250, 2 intervals)) or a hidden page is a
 * rafDiscontinuity, not a sample. setExpectedRafHz only feeds rafAligned / rafUnaligned (nothing
 * else reads it). problems: prepSceneCaught (a scene that threw inside a frame still prepared,
 * render-frame.js), prepNoContext (a frame without its 2D context), invalidInputStamp.
 * textureUploads: lmCounters' uploads in this capture.
 * Receipt (the socket callback's arrival, not server send time, RTT or accepted-world jitter):
 * received and rxGap per role (the main socket: ws-receive.js onMessage, whose whole synchronous
 * handling is main's cb; a spect.js socket: its binding, before the tile queue), a quarantined
 * tile's (#116) counted apart. The main role's apply and accepted world (commit) count only inside a
 * main socket message: a Replay Studio or Practice feed (handleMessage directly) is not the main
 * socket. main.apply is the compressed opcode 16 only (the uncompressed one is not timed).
 * commitGap: between two accepted world updates of the main socket; applyToSubmit: an accepted
 * world to the first PixiJS submission after it (not input-to-photon). Nothing in the game reads
 * these rows.
 * Input (world-init.js mousemove, after the phone rejection): inputDispatch (event timeStamp to the
 * handler), inputHandler (the handler's own ms); a missing or future stamp is an invalidInputStamp;
 * inputDelay stays the legacy row. The committed aim: the first accepted input opens a token on the
 * player in control (lmActiveUnit(true): its source, socket, generation, life and focus), the next
 * ones only move its latest stamp; a send of that source consumes it (net.aim): sent and verified,
 * inputToCommittedAim (oldest input) and latestInputToCommittedAim; not sent keeps it; a send
 * without a verified result is aimUnverified (none since #125 NET-03: every protocol's aim reports
 * whether it was queued; queued is not delivered or applied by the server); a focus, socket, generation
 * or life change, or a token older than AIM_MAX_AGE_MS (a diagnostic window), is aimDiscarded (not
 * network loss). A Practice socket's send is aimPractice and stamps the input for
 * practiceInputToApply (to the first applied world after it; not a network send). The shared 40 ms
 * net tick (spect/net-tick.js, #136 LAT-00): tickRun (one run, all its entries), tickEntry (one entry
 * of it), the main thread's CPU while a capture is on (not a send's network time). Outgoing backlog
 * per role (#136 LAT-03 baseline): outBuffered (the socket's bufferedAmount in KiB at each periodic
 * aim run, max: the high-water mark) and outBufferedOver (the runs at or over the 16 KiB threshold
 * of lmAimBackpressure). No input is throttled, reordered or read back. */
window._lmProfilerNet = (function () {
    var ROLES = ['main', 'unitCtl', 'unit', 'spect', 'tile'], X = ROLES.length * 3;
    /** @type {LmNetExtraName[]} */
    var EXTRA: LmNetExtraName[] = ['cursorLate', 'inputToSend', 'inputDelay', 'loopLag', 'renderCpu', 'frameGap', 'tileQWait', 'tileQDepth', 'tileQSlice', 'tileQSlices',
        'overlay', 'pixiSubmit', 'afterFrame', 'rafGap', 'rafCallbackLag', 'rafCpu', 'submitGap', 'commitGap', 'applyToSubmit',
        'inputDispatch', 'inputHandler', 'inputToCommittedAim', 'latestInputToCommittedAim', 'practiceInputToApply', 'tickRun', 'tickEntry',
        'captchaWait', 'captchaFgWait', 'captchaExec'];
    var STAGES = ['shift', 'lz4', 'check'], Y = X + EXTRA.length;
    /* the world frame step's phases (frame-step.js) and the whole step, after the stages */
    var PH: LmNetPhaseName[] = ['move', 'camera', 'cursor', 'sort', 'hide', 'dl', 'compare', 'chat', 'step'], Z = Y + ROLES.length * STAGES.length;
    var PHI: Record<LmNetPhaseName, number> = { move: 0, camera: 1, cursor: 2, sort: 3, hide: 4, dl: 5, compare: 6, chat: 7, step: 8 };
    /* rxGap per role, after the phases; then outBuffered per role (#136 LAT-03: the KiB a socket's browser
     * still held at its periodic aim run) */
    var RX = Z + PH.length, OB = RX + ROLES.length;
    var NB = 64, NM = OB + ROLES.length, hist = new Uint32Array(NM * NB), agg = new Float64Array(NM * 3);
    var bytes = new Float64Array(ROLES.length), errs = new Uint32Array(ROLES.length), sends = new Uint32Array(2);
    /* the periodic aim runs per role whose socket held 16 KiB or more (lmAimBackpressure's threshold,
     * runtime-globals.js: that run's aim was held back), so the time over it is about 40 ms each */
    var obOver = new Uint32Array(ROLES.length);
    var since = 0, inAt = 0, lastFrame = 0, probe = 0, probeAt = 0, manual = false;
    /* the tile queue's slices since the last frame and its overdue messages (GQ-R05) */
    var tqSlices = 0, tqLate = 0;
    /* the capture: its number, the per-source baselines (replaced at each capture: an old one is
     * dropped whole), the problem counters and lmCounters.textureUploads at its start */
    var epoch = 0, src = new WeakMap<object, LmNetSrcState>(), probs = new Uint32Array(3), texAt = 0;
    /* the RAF rows: the last callback's and the last submitted frame's timestamps, the limiter
     * interval of the last callback, the expected refresh (0: none) and the scalar counts */
    var lastTs = 0, lastSubTs = 0, lastIv = 0, expHz = 0, rafDisc = 0, rafSkip = 0, rafAl = 0, rafUn = 0;
    /* receipts and quarantined receipts per role; the main connection while one of its socket
     * messages is handled (receive .. packet); the last accepted main world and the last one a
     * submission was measured from */
    var recv = new Uint32Array(ROLES.length), qdrop = new Uint32Array(ROLES.length), cur: LmNetSource | null = null, lastCommit = 0, lastSubMark = 0;
    /* the committed-aim token (one object, made once), its serial counter, the outcomes it ended in
     * and a Practice input waiting for its applied world */
    var AIM_MAX_AGE_MS = 1000, serial = 0, aimDisc = 0, aimUnv = 0, aimPr = 0, prIn = 0;
    var tk: LmNetAimToken = { src: null, sock: null, gen: 0, life: 0, focus: 0, serial: 0, oldest: 0, latest: 0 };
    /** @param {LmNetExtraName} n @returns {number} its metric */
    function xi(n: LmNetExtraName): number { return X + EXTRA.indexOf(n); }
    var IDSP = xi('inputDispatch'), IHND = xi('inputHandler'), I2A = xi('inputToCommittedAim'), PRA = xi('practiceInputToApply');
    var CWAIT = xi('captchaWait'), TRUN = xi('tickRun'), SPAN = xi('overlay'), RGAP = xi('rafGap'), RLAG = xi('rafCallbackLag'), RCPU = xi('rafCpu'), SGAP = xi('submitGap'), CGAP = xi('commitGap'), A2S = xi('applyToSubmit');
    /* what each ambiguous row measures (report().labels, one object) */
    var LABELS: Readonly<Record<string, string>> = {
        frameGap: 'submission-end interval (not display refresh)',
        rafGap: 'RAF callback interval (not display refresh)',
        submitGap: 'submission interval (not physical presentation)',
        rafCpu: 'callback CPU (D-02 callback)',
        pixiSubmit: 'main-thread _lmPixiPresent, not GPU completion',
        rxGap: 'browser callback arrival (not server send time, RTT or accepted-world jitter)',
        'main.apply': 'compressed opcode-16 apply only',
        commitGap: 'accepted world updates of the main socket',
        applyToSubmit: 'accepted world to first Pixi submission (not input-to-photon)',
        inputToCommittedAim: 'accepted input to the verified send of its aim (not input-to-photon)',
        practiceInputToApply: 'Practice input to the first applied world after it (not a network send)',
        tickRun: 'one run of the shared 40 ms net tick, all its entries (main-thread CPU)',
        tickEntry: 'one periodic send entry of that run (main-thread CPU)',
        outBuffered: 'KiB the browser still held for the socket at its periodic aim run (not TCP occupancy, RTT or delivery)',
        captchaWait: 'a reCAPTCHA v3 check, asked to its execute() (load wait and queue); captchaFgWait: the controlled player\'s only',
        captchaExec: 'a reCAPTCHA v3 execute() to its token, error or 15 s timeout (not the server\'s answer)'
    };
    /* a histogram set: per metric m NB buckets in h, count, sum and max in a (the role timing's below;
     * the GPU scopes' of profiler.js gpu through api.histPut / histRow) */
    function hPut(h: Uint32Array, a: Float64Array, m: number, ms: number) {
        if (!(ms >= 0)) return;
        var b = ms < 0.01 ? 0 : (Math.log2(ms * 100) * 4) | 0;
        h[m * NB + (b < NB ? b : NB - 1)]++;
        a[m * 3]++; a[m * 3 + 1] += ms;
        if (ms > a[m * 3 + 2]) a[m * 3 + 2] = ms;
    }
    /** @param {number} m the metric @param {number} ms */
    function put(m: number, ms: number) { hPut(hist, agg, m, ms); }
    /** @param {LmNetSource} c @returns {number} the ROLES index */
    function role(c: LmNetSource): number {
        return c === window.legendmod ? 0 : c.player === true ? (window.multiboxPlayerEnabled === c.number ? 1 : 2) : c.tile != null ? 4 : 3;
    }
    /** @param {LmNetSource} c @param {number} r its role @returns {LmNetSrcState} */
    /* c's baselines in this capture: made once per source and capture; a new connection generation
     * (main: _connectSeq, else connectionGeneration), role or protocol (main: serverType, else a
     * protocol key or none) starts them again in place */
    function st(c: LmNetSource, r: number): LmNetSrcState {
        var gen = r === 0 ? c._connectSeq : c.connectionGeneration, pe = r === 0 ? c.serverType : c.protocolKey == null ? 0 : 1, v = src.get(c);
        if (!v) src.set(c, v = { gen: gen, r: r, pe: pe, at: 0, tick: 0, rx: 0, cm: 0 });
        else if (v.gen !== gen || v.r !== r || v.pe !== pe) { v.gen = gen; v.r = r; v.pe = pe; v.at = 0; v.tick = 0; v.rx = 0; v.cm = 0; }
        return v;
    }
    /** @param {number} m @param {number} q the fraction (0.5: p50) */
    function bucketTop(h: Uint32Array, a: Float64Array, m: number, q: number) {
        for (var b = 0, k = Math.ceil(a[m * 3] * q), s = 0; b < NB; b++) {
            /* the last bucket has no top: the max */
            if ((s += h[m * NB + b]) >= k) return b === NB - 1 ? a[m * 3 + 2] : Math.min(a[m * 3 + 2], Math.pow(2, (b + 1) / 4) / 100);
        }
        return 0;
    }
    /** @param {number} m @returns {LmNetRow | null} */
    function hRow(h: Uint32Array, a: Float64Array, m: number): LmNetRow | null {
        var n = a[m * 3], f = /** @param {number} v */ function (v: number) { return Math.round(v * 1000) / 1000; };
        return n ? { n: n, mean: f(a[m * 3 + 1] / n), p50: f(bucketTop(h, a, m, 0.5)), p95: f(bucketTop(h, a, m, 0.95)), p99: f(bucketTop(h, a, m, 0.99)), max: f(a[m * 3 + 2]) } : null;
    }
    function row(m: number): LmNetRow | null { return hRow(hist, agg, m); }
    /** @param {boolean} on the capture switch of clientProfiler (profiler.js; defined when a capture starts or stops) */
    function setOn(on: boolean) { var P = window.clientProfiler; if (P) P.netOn = on; }
    function isOn() { var P = window.clientProfiler; return !!(P && P.netOn); }
    function texNow() { var c = window.lmCounters; return c ? c.snapshot().textureUploads : 0; }
    /* a RAF interval g that follows the last one: not backwards, not past max(250 ms, 2 intervals) of
     * the limiter or the expected refresh, the page not hidden */
    function rafNext(g: number) {
        var p = expHz > 0 ? 1000 / expHz : 0;
        return g >= 0 && g <= Math.max(250, 2 * Math.max(lastIv, p)) && !(typeof document !== 'undefined' && document.hidden);
    }
    function rafCut() { rafDisc++; lastTs = 0; lastSubTs = 0; expHz = 0; }
    function tkClear() { tk.src = null; tk.sock = null; }
    function focusNow() { var p = window.lmMbPlayers; return p ? +p.focusSeq || 0 : 0; }
    function onProbe() { var now = performance.now(); put(X + 3, now - probeAt - 50 > 0 ? now - probeAt - 50 : 0); probeAt = now; }
    /** @type {LmClientNet} */
    var api: LmClientNet = {
        roles: ROLES.slice(), extra: EXTRA.slice(), stages: STAGES.slice(), phases: PH.slice(),
        /* the capture's number (one more at each start / reset; bench meta and tests) */
        get epoch() { return epoch; },
        /* the histogram of another owner's arrays (h: 64 buckets, a: 3 per metric; profiler.js gpu) */
        histPut: hPut, histRow: hRow,
        /* a new capture; auto: the developer mode's switch (sync), which leaves one started
         * by hand on */
        start: function (auto) {
            if (!auto) manual = true;
            api.reset();
            if (isOn()) return;
            setOn(true);
            probeAt = performance.now();
            probe = setInterval(onProbe, 50);
        },
        stop: function (auto) {
            if (auto && manual) return;
            manual = false;
            setOn(false);
            if (probe) clearInterval(probe);
            probe = 0;
        },
        /* a socket message of connection c done (t0: its start; v: its view, for the bytes) */
        packet: function (c, t0, v) {
            if (c === cur) cur = null;
            if (t0 < since) return;
            var r = role(c);
            put(r * 3, performance.now() - t0); bytes[r] += v && v.byteLength > 0 ? v.byteLength : 0;
        },
        error: function (c) { errs[role(c)]++; },
        /* a socket message of c arrived (quarantined: a #116 quarantined tile's, counted apart);
         * returns its time, the start of main's cb */
        receive: function (c, quarantined) {
            var now = performance.now(), r = role(c);
            if (quarantined) { qdrop[r]++; return now; }
            var v = st(c, r);
            if (v.rx > 0) put(RX + r, now - v.rx);
            v.rx = now; recv[r]++;
            if (r === 0) cur = c;
            return now;
        },
        /* an accepted world update of c (main: inside its socket message; the others have apply) */
        commit: function (c) {
            if (role(c) !== 0) return;
            if (cur !== c) {
                /* Practice (handleMessage directly): its input's first applied world; anything else
                 * outside a main socket message (Replay) is not counted */
                if (prIn > 0 && c.socket && c.socket._lmPractice === true) { put(PRA, performance.now() - prIn); prIn = 0; }
                return;
            }
            var now = performance.now(), v = st(c, 0);
            if (v.cm > 0) put(CGAP, now - v.cm);
            v.cm = now; lastCommit = now;
        },
        /* stage s (STAGES) of connection c's message done (t0: its start) */
        stage: function (c, s, t0) { if (t0 >= since) put(Y + role(c) * 3 + s, performance.now() - t0); },
        /* a whole world update of connection c applied (t0: its start) */
        apply: function (c, t0) {
            if (t0 < since) return;
            var r = role(c);
            /* the main role's only inside a main socket message (not a Replay / Practice feed) */
            if (r === 0 && cur !== c) return;
            var v = st(c, r);
            put(r * 3 + 1, performance.now() - t0);
            if (v.at > 0) put(r * 3 + 2, t0 - v.at);
            v.at = t0;
        },
        /* an accepted mousemove e whose handler started at t0 */
        input: function (e, t0) {
            var now = performance.now(), ts = e && e.timeStamp, h = t0 !== undefined && t0 >= 0 ? t0 : now;
            /* the legacy row, the same samples as before */
            if (ts > 0 && ts <= now) put(X + 2, now - ts);
            if (ts > 0 && ts <= h) put(IDSP, h - ts); else { probs[2]++; ts = h; }
            put(IHND, now - h);
            if (!inAt) inAt = ts;
            if (tk.src && (now - tk.oldest > AIM_MAX_AGE_MS || focusNow() !== tk.focus)) { aimDisc++; tkClear(); }
            if (!tk.src) {
                /* one object only at a token's start (lmActiveUnit(true), mb-camera-hud.js) */
                var b = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null;
                if (b && b.target) {
                    tk.src = b.target; tk.sock = b.sock; tk.gen = b.gen; tk.life = b.lifeGen; tk.focus = b.focus || 0;
                    tk.serial = ++serial; tk.oldest = ts;
                }
            }
            tk.latest = ts;
        },
        /* a cursor send of c: outcome 1 sent (verified), 0 not sent, 2 sent without a verified result */
        aim: function (c, outcome) {
            if (!tk.src || tk.src !== c) return;
            var now = performance.now(), s = c.socket;
            if (s !== tk.sock || (role(c) === 0 ? c._connectSeq || 0 : c.connectionGeneration) !== tk.gen || (+(c._lmLife || 0) || 0) !== tk.life) { aimDisc++; tkClear(); return; }
            if (s && s._lmPractice === true) { aimPr++; if (!prIn) prIn = tk.oldest; tkClear(); return; }
            if (outcome === 1) { put(I2A, now - tk.oldest); put(I2A + 1, now - tk.latest); tkClear(); }
            else if (outcome === 2) { aimUnv++; tkClear(); }
        },
        /* a run of connection c's cursor timer (ctl: of the player in control); its time */
        tick: function (c, ctl) {
            var now = performance.now(), r = role(c), v = st(c, r);
            if (ctl && v.tick > 0) put(X, now - v.tick - 40 > 0 ? now - v.tick - 40 : 0);
            v.tick = now;
            /* #136 LAT-03 baseline: the bytes the browser still holds for this socket (bufferedAmount, in
             * KiB: its max is the high-water mark), read only here, while a capture is on. Not TCP
             * occupancy, RTT or delivery. A socket without a finite number (a native adapter) and the
             * Practice stand-in give no sample. */
            var s = c.socket, q = s && s._lmPractice !== true ? s.bufferedAmount : undefined;
            if (typeof q === 'number' && isFinite(q) && q >= 0) {
                put(OB + r, q / 1024);
                if (q >= 16384) obOver[r]++;
            }
            return now;
        },
        /* the controlled player's cursor timer sent (went) or not */
        sent: function (went) {
            sends[went ? 0 : 1]++;
            if (went && inAt) { put(X + 1, performance.now() - inAt); inAt = 0; }
        },
        frame: function (ms) {
            var now = performance.now();
            put(X + 4, ms);
            if (lastFrame > since) put(X + 5, now - lastFrame);
            if (lastFrame > since && agg[(X + 8) * 3] > 0) put(X + 9, tqSlices);
            tqSlices = 0;
            lastFrame = now;
        },
        /* a world frame step phase's ms (or the whole step's: 'step') */
        phase: function (name, ms) { var i = PHI[name]; if (i !== undefined) put(Z + i, ms); },
        /* a problem: 0 prepSceneCaught, 1 prepNoContext, 2 invalidInputStamp */
        prob: function (i) { if (i >= 0 && i < 3) probs[i]++; },
        /* an outer scope of the frame (0 overlay, 1 pixiSubmit, 2 afterFrame) from t0 to t1 */
        span: function (k, t0, t1) { if (k >= 0 && k < 3 && t0 >= since) put(SPAN + k, t1 - t0); },
        /* a frame callback's entry: ts its requestAnimationFrame time (0: no callback, a direct
         * render()), cap the FPS limit (0: none); returns the entry time, the start of rafCpu */
        rafIn: function (ts, cap) {
            var now = performance.now();
            if (!(ts > 0)) return now;
            if (ts <= now) put(RLAG, now - ts);
            lastIv = cap > 0 ? 1000 / cap : 0;
            if (lastTs > 0) {
                var g = ts - lastTs;
                if (!rafNext(g)) rafCut();
                else {
                    put(RGAP, g);
                    if (expHz > 0) {
                        /* diagnostic only (D-01): a whole number of expected periods, within min(1 ms, 15 %) */
                        var p = 1000 / expHz, k = Math.max(1, Math.round(g / p));
                        if (Math.abs(g - k * p) <= Math.min(1, 0.15 * p)) rafAl++; else rafUn++;
                    }
                }
            }
            lastTs = ts;
            return now;
        },
        /* a frame submitted by PixiJS or shown by Canvas (D-14) at RAF time ts; tB: the end of its
         * PixiJS present (-1: none; no clock is read here) */
        rafSubmit: function (ts, tB) {
            /* the first PixiJS submission after an accepted world */
            if (tB >= 0 && lastCommit > lastSubMark) { put(A2S, tB - lastCommit); lastSubMark = tB; }
            if (!(ts > 0)) return;
            if (lastSubTs > 0 && rafNext(ts - lastSubTs)) put(SGAP, ts - lastSubTs);
            lastSubTs = ts;
        },
        /* the callback that entered at t0 (rafIn) ends: its CPU when it attempted a frame, else
         * (skipped: held by Replay Studio or not due under the FPS limit) a count */
        rafOut: function (t0, skipped) {
            if (!(t0 >= since) || !isOn()) return;
            if (skipped) rafSkip++;
            else put(RCPU, performance.now() - t0);
        },
        /* the page was hidden or shown: the RAF chain broke */
        rafBreak: function () { rafCut(); },
        /* the display refresh the RAF rows are compared with (rafAligned / rafUnaligned only);
         * null clears it; 1..1000 Hz, anything else is refused (false, unchanged) */
        setExpectedRafHz: function (hz) {
            if (hz === null) { expHz = 0; return true; }
            if (typeof hz !== 'number' || !isFinite(hz) || hz < 1 || hz > 1000) return false;
            expHz = hz;
            return true;
        },
        /* a tile queue message's wait (ms) at the start of its handling; at: when it was queued
         * (one queued before this capture is not counted) */
        tileQWait: function (ms, at) { if (!(at !== undefined && at < since)) put(X + 6, ms); },
        /* a tile queue slice: messages queued at its start, its ms, its overdue messages */
        tileQSlice: function (depth, ms, late) { put(X + 7, depth); put(X + 8, ms); tqSlices++; tqLate += late; },
        /* the shared 40 ms net tick (net-tick.js, #136 LAT-00): a whole run's ms and one entry's ms (the
         * delay a later rank waits for, and which entry is expensive); called only while a capture is on */
        tickRun: function (ms) { put(TRUN, ms); },
        tickEntry: function (ms) { put(TRUN + 1, ms); },
        /* the one reCAPTCHA v3 widget (engine/captcha.js, #136 DEP-01): a check's wait from its request to
         * its execute() now (t0: the request; cls: its queue class, 0 the player you control), and an
         * execute() that started at t0 ended now; one that started before this capture is not counted */
        captchaWait: function (cls, t0) {
            if (!(t0 >= since)) return;
            var ms = performance.now() - t0;
            put(CWAIT, ms);
            if (cls === 0) put(CWAIT + 1, ms);
        },
        captchaExec: function (t0) { if (t0 >= since) put(CWAIT + 2, performance.now() - t0); },
        report: function () {
            var o: LmNetReport = {
                on: isOn(), epoch: epoch, sinceMs: since ? Math.round(performance.now() - since) : 0, roles: {}, cursorSends: sends[0], cursorNoSend: sends[1], tileQOverdue: tqLate,
                /* the EXTRA rows, in their order */
                cursorLate: row(X), inputToSend: row(X + 1), inputDelay: row(X + 2), loopLag: row(X + 3), renderCpu: row(X + 4), frameGap: row(X + 5),
                tileQWait: row(X + 6), tileQDepth: row(X + 7), tileQSlice: row(X + 8), tileQSlices: row(X + 9),
                overlay: row(SPAN), pixiSubmit: row(SPAN + 1), afterFrame: row(SPAN + 2),
                rafGap: row(RGAP), rafCallbackLag: row(RLAG), rafCpu: row(RCPU), submitGap: row(SGAP), commitGap: row(CGAP), applyToSubmit: row(A2S),
                inputDispatch: row(IDSP), inputHandler: row(IHND), inputToCommittedAim: row(I2A), latestInputToCommittedAim: row(I2A + 1), practiceInputToApply: row(PRA),
                tickRun: row(TRUN), tickEntry: row(TRUN + 1),
                captchaWait: row(CWAIT), captchaFgWait: row(CWAIT + 1), captchaExec: row(CWAIT + 2),
                phases: { move: row(Z), camera: row(Z + 1), cursor: row(Z + 2), sort: row(Z + 3), hide: row(Z + 4), dl: row(Z + 5), compare: row(Z + 6), chat: row(Z + 7) },
                step: row(Z + 8),
                problems: { prepSceneCaught: probs[0], prepNoContext: probs[1], invalidInputStamp: probs[2] },
                rafDiscontinuity: rafDisc, rafSkipped: rafSkip, rafAligned: rafAl, rafUnaligned: rafUn, expectedRafHz: expHz > 0 ? expHz : null,
                textureUploads: since ? Math.max(0, texNow() - texAt) : 0,
                aimDiscarded: aimDisc, aimUnverified: aimUnv, aimPractice: aimPr,
                labels: LABELS
            };
            for (var r = 0; r < ROLES.length; r++) {
                if (agg[r * 9] || agg[r * 9 + 3] || errs[r] || recv[r] || qdrop[r] || agg[(OB + r) * 3]) o.roles[ROLES[r]] = { bytes: bytes[r], errors: errs[r], cb: row(r * 3), apply: row(r * 3 + 1), gap: row(r * 3 + 2),
                    shift: row(Y + r * 3), lz4: row(Y + r * 3 + 1), check: row(Y + r * 3 + 2), rxGap: row(RX + r), received: recv[r], quarantined: qdrop[r],
                    outBuffered: row(OB + r), outBufferedOver: obOver[r] };
            }
            return o;
        },
        reset: function () {
            hist.fill(0); agg.fill(0); bytes.fill(0); errs.fill(0); sends.fill(0); probs.fill(0);
            since = performance.now(); inAt = 0; lastFrame = 0; tqSlices = 0; tqLate = 0;
            epoch++; src = new WeakMap(); texAt = texNow();
            lastTs = 0; lastSubTs = 0; lastIv = 0; expHz = 0; rafDisc = 0; rafSkip = 0; rafAl = 0; rafUn = 0;
            recv.fill(0); qdrop.fill(0); obOver.fill(0); cur = null; lastCommit = 0; lastSubMark = 0;
            tkClear(); aimDisc = 0; aimUnv = 0; aimPr = 0; prIn = 0;
        }
    };
    return api;
})();
window._lmCore_profiler_net = true;
