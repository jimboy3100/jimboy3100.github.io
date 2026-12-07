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
 * 50 ms probe's delay), renderCpu / frameGap (renderFrame CPU, time between frames).
 * Stages of a spect.js message per role (no main: its decoder is ws-client.js'): shift
 * (DataView + protocol shift), lz4 (opcode 255's decompression), check (Spect.updateCells'
 * walk over a world update with LM._lmWorldWalk, before it is applied); the rest of cb is the parse + apply.
 * The Full Map tile queue (spect.js Spect._lmTQRun, GQ-R05): tileQWait (a message's wait,
 * receive to the start of its handling), tileQDepth (messages queued at a slice's start;
 * the unit is a message, not ms), tileQSlice (a slice's ms), tileQSlices (slices per frame,
 * once the capture had one) and tileQOverdue (messages handled past a slice's budget). */
window._lmProfilerNet = (function () {
    var ROLES = ['main', 'unitCtl', 'unit', 'spect', 'tile'], X = ROLES.length * 3;
    /** @type {LmNetExtraName[]} */
    var EXTRA: LmNetExtraName[] = ['cursorLate', 'inputToSend', 'inputDelay', 'loopLag', 'renderCpu', 'frameGap', 'tileQWait', 'tileQDepth', 'tileQSlice', 'tileQSlices'];
    var STAGES = ['shift', 'lz4', 'check'], Y = X + EXTRA.length;
    var NB = 64, NM = Y + ROLES.length * STAGES.length, hist = new Uint32Array(NM * NB), agg = new Float64Array(NM * 3);
    var bytes = new Float64Array(ROLES.length), errs = new Uint32Array(ROLES.length), sends = new Uint32Array(2);
    var since = 0, inAt = 0, lastFrame = 0, probe = 0, probeAt = 0, manual = false;
    /* the tile queue's slices since the last frame and its overdue messages (GQ-R05) */
    var tqSlices = 0, tqLate = 0;
    /** @param {number} m the metric @param {number} ms */
    function put(m: number, ms: number) {
        if (!(ms >= 0)) return;
        var b = ms < 0.01 ? 0 : (Math.log2(ms * 100) * 4) | 0;
        hist[m * NB + (b < NB ? b : NB - 1)]++;
        agg[m * 3]++; agg[m * 3 + 1] += ms;
        if (ms > agg[m * 3 + 2]) agg[m * 3 + 2] = ms;
    }
    /** @param {LmNetSource} c @returns {number} the ROLES index */
    function role(c: LmNetSource): number {
        return c === window.legendmod ? 0 : c.player === true ? (window.multiboxPlayerEnabled === c.number ? 1 : 2) : c.tile != null ? 4 : 3;
    }
    /** @param {number} m @param {number} q the fraction (0.5: p50) */
    function bucketTop(m: number, q: number) {
        for (var b = 0, k = Math.ceil(agg[m * 3] * q), s = 0; b < NB; b++) {
            /* the last bucket has no top: the max */
            if ((s += hist[m * NB + b]) >= k) return b === NB - 1 ? agg[m * 3 + 2] : Math.min(agg[m * 3 + 2], Math.pow(2, (b + 1) / 4) / 100);
        }
        return 0;
    }
    /** @param {number} m @returns {LmNetRow | null} */
    function row(m: number): LmNetRow | null {
        var n = agg[m * 3], f = /** @param {number} v */ function (v: number) { return Math.round(v * 1000) / 1000; };
        return n ? { n: n, mean: f(agg[m * 3 + 1] / n), p50: f(bucketTop(m, 0.5)), p95: f(bucketTop(m, 0.95)), p99: f(bucketTop(m, 0.99)), max: f(agg[m * 3 + 2]) } : null;
    }
    /** @param {boolean} on the capture switch of clientProfiler (profiler.js; defined when a capture starts or stops) */
    function setOn(on: boolean) { var P = window.clientProfiler; if (P) P.netOn = on; }
    function onProbe() { var now = performance.now(); put(X + 3, now - probeAt - 50 > 0 ? now - probeAt - 50 : 0); probeAt = now; }
    /** @type {LmClientNet} */
    var api: LmClientNet = {
        roles: ROLES.slice(), extra: EXTRA.slice(), stages: STAGES.slice(),
        /* a new capture; auto: the developer mode's switch (sync), which leaves one started
         * by hand on */
        start: function (auto) {
            if (!auto) manual = true;
            api.reset();
            if (window.clientProfiler && window.clientProfiler.netOn) return;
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
        packet: function (c, t0, v) { var r = role(c); put(r * 3, performance.now() - t0); bytes[r] += v && v.byteLength > 0 ? v.byteLength : 0; },
        error: function (c) { errs[role(c)]++; },
        /* stage s (STAGES) of connection c's message done (t0: its start) */
        stage: function (c, s, t0) { put(Y + role(c) * 3 + s, performance.now() - t0); },
        /* a whole world update of connection c applied (t0: its start) */
        apply: function (c, t0) {
            var r = role(c), at = c._lmNetAt;
            put(r * 3 + 1, performance.now() - t0);
            /* undefined before c's first: no gap */
            if (at !== undefined && at > since) put(r * 3 + 2, t0 - at);
            c._lmNetAt = t0;
        },
        input: function (e) {
            var now = performance.now(), ts = e && e.timeStamp;
            if (ts > 0 && ts <= now) put(X + 2, now - ts); else ts = now;
            if (!inAt) inAt = ts;
        },
        /* a run of connection c's cursor timer (ctl: of the player in control); its time */
        tick: function (c, ctl) {
            var now = performance.now(), at = c._lmNetTick;
            /* undefined before c's first run: no sample */
            if (ctl && at !== undefined && at > since) put(X, now - at - 40 > 0 ? now - at - 40 : 0);
            c._lmNetTick = now;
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
        /* a tile queue message's wait (ms) at the start of its handling */
        tileQWait: function (ms) { put(X + 6, ms); },
        /* a tile queue slice: messages queued at its start, its ms, its overdue messages */
        tileQSlice: function (depth, ms, late) { put(X + 7, depth); put(X + 8, ms); tqSlices++; tqLate += late; },
        report: function () {
            var o: LmNetReport = {
                on: !!(window.clientProfiler && window.clientProfiler.netOn), sinceMs: since ? Math.round(performance.now() - since) : 0, roles: {}, cursorSends: sends[0], cursorNoSend: sends[1], tileQOverdue: tqLate,
                /* the EXTRA rows, in their order */
                cursorLate: row(X), inputToSend: row(X + 1), inputDelay: row(X + 2), loopLag: row(X + 3), renderCpu: row(X + 4), frameGap: row(X + 5),
                tileQWait: row(X + 6), tileQDepth: row(X + 7), tileQSlice: row(X + 8), tileQSlices: row(X + 9)
            };
            for (var r = 0; r < ROLES.length; r++) {
                if (agg[r * 9] || agg[r * 9 + 3] || errs[r]) o.roles[ROLES[r]] = { bytes: bytes[r], errors: errs[r], cb: row(r * 3), apply: row(r * 3 + 1), gap: row(r * 3 + 2),
                    shift: row(Y + r * 3), lz4: row(Y + r * 3 + 1), check: row(Y + r * 3 + 2) };
            }
            return o;
        },
        reset: function () {
            hist.fill(0); agg.fill(0); bytes.fill(0); errs.fill(0); sends.fill(0);
            since = performance.now(); inAt = 0; lastFrame = 0; tqSlices = 0; tqLate = 0;
        }
    };
    return api;
})();
window._lmCore_profiler_net = true;
