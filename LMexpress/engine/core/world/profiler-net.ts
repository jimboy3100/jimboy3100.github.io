// @ts-check
/* profiler-net.js: clientProfiler.net, the role timing (moved unchanged out of profiler.js, 115 P07).
 * Loaded right before profiler.js, which takes it as clientProfiler.net (window._lmProfilerNet); it
 * reads window.clientProfiler only when a capture starts, stops or reports.
 *
 * Role timing (handoff GP-04/05): where the main thread's time goes per connection role,
 * and how late the controlled player's input goes out. Off until net.start() (or the
 * developer mode, as the HUD: sync); off, each packet / input path checks netOn only.
 * Fixed buffers, nothing made per sample: per metric a count, sum, max, an invalid count and a
 * histogram (#225 PROF-03: 8 buckets per octave from 0.01 to 167772 ms, then one overflow bucket; each
 * bucket keeps its largest sample). A percentile is the largest sample of the bucket that holds the
 * q-th sample: never below the true value and at most 9.05 % above it (exact when the bucket holds one
 * value; the overflow bucket's is the maximum). A sample that is not a finite number >= 0 is counted
 * invalid (report().invalid), never stored as 0. performance.now() only. Roles: main (P1), unitCtl (the unit in control), unit, spect (in-game spectator),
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
 * rafDiscontinuity, not a sample (#225 PROF-09: rafBreaks by kind: a hidden page or visibility change,
 * a clock going backwards, or a visible foreground stall, whose interval goes to rafStall and never
 * to rafGap; the configured refresh is kept across a break). Skipped callbacks by kind: rafLimited
 * (the FPS limit), rafHeld (a Replay Studio hold); rafFailed: a drawn frame without a prepared scene.
 * loopLag leaves out the probe's ticks while the page is hidden (loopInterrupted) and the first one
 * after a visibility change (PROF-11). setExpectedRafHz only feeds rafAligned / rafUnaligned and the
 * stall limit (nothing else reads it). problems: prepSceneCaught (a scene that threw inside a frame still prepared,
 * render-frame.js), prepNoContext (a frame without its 2D context), invalidInputStamp.
 * textureUploads: lmCounters' uploads in this capture.
 * Receipt (the socket callback's arrival, not server send time, RTT or accepted-world jitter):
 * received and rxGap per role (the main socket: ws-receive.js onMessage, whose whole synchronous
 * handling is main's cb; a spect.js socket: its binding, before the tile queue), a quarantined
 * tile's (#116) counted apart. The main role's apply and accepted world (commit) count only inside a
 * main socket message: a Replay Studio or Practice feed (handleMessage directly) is not the main
 * socket. main.apply is the compressed opcode 16 only (the uncompressed one is not timed).
 * commitGap: between two accepted world updates of the main socket; applyToSubmit: an accepted
 * world to the first PixiJS submission after it (not input-to-photon). Latest-commit semantics (#225
 * PROF-02): several accepted worlds before one submission give one sample, from the newest
 * (applyCoalesced counts the older ones); a world whose main connection changed generation, socket or
 * life, or a page hidden before the submission, gives none (applyToSubmitInvalidated). Nothing in the game reads
 * these rows.
 * Input (world-init.js mousemove, after the phone rejection): inputDispatch (event timeStamp to the
 * handler), inputHandler (the handler's own ms); a missing or future stamp is an invalidInputStamp; a
 * move LMmobile synthesized is timed from the touch / pen event it was made in, counted once by its
 * source (inputSources; one made with no source event has no dispatch sample: #225 PROF-12);
 * inputDelay stays the legacy row. The committed aim: the first accepted input opens a token on the
 * player in control (lmActiveUnit(true): its source, socket, generation, life and focus), the next
 * ones only move its latest stamp; a send of that source consumes it (net.aim): sent and verified,
 * inputToCommittedAim (oldest input) and latestInputToCommittedAim; not sent keeps it; a send
 * without a verified result is aimUnverified (none since #125 NET-03: every protocol's aim reports
 * whether it was queued; queued is not delivered or applied by the server); a focus, socket, generation
 * or life change, or a token older than AIM_MAX_AGE_MS (a diagnostic window), is aimDiscarded (not
 * network loss; aimDiscardedBy its reason), checked at each input and again at the send (#225 PROF-01:
 * a stale token is never timed, even with no input in between). The legacy inputToSend keeps the
 * same age and focus rule (inputToSendDiscarded). A Practice socket's send is aimPractice and stamps the input for
 * practiceInputToApply (to the first applied world of that source and stand-in socket within the window;
 * else practiceInputDiscarded; not a network send). The shared 40 ms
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
        'captchaWait', 'captchaFgWait', 'captchaExec', 'rafStall', 'fgRaf', 'fgSubmit'];
    var STAGES = ['shift', 'lz4', 'check'], Y = X + EXTRA.length;
    /* the world frame step's phases (frame-step.js) and the whole step, after the stages */
    var PH: LmNetPhaseName[] = ['move', 'camera', 'cursor', 'sort', 'hide', 'dl', 'compare', 'chat', 'step'], Z = Y + ROLES.length * STAGES.length;
    var PHI: Record<LmNetPhaseName, number> = { move: 0, camera: 1, cursor: 2, sort: 3, hide: 4, dl: 5, compare: 6, chat: 7, step: 8 };
    /* rxGap per role, after the phases; then outBuffered per role (#136 LAT-03: the KiB a socket's browser
     * still held at its periodic aim run) */
    var RX = Z + PH.length, OB = RX + ROLES.length;
    /* the histogram sets (#225 PROF-03): NB buckets per metric (OCT per octave from 0.01 ms, the last one
     * the overflow from TOP ms on), per bucket its count (h) and largest sample (x), per metric AW numbers
     * (a: count, sum, max, invalid samples) */
    var OCT = 8, NB = OCT * 24 + 1, AW = 4, TOP = Math.pow(2, (NB - 1) / OCT) / 100;
    var NM = OB + ROLES.length, HS = hNew(NM);
    var bytes = new Float64Array(ROLES.length), errs = new Uint32Array(ROLES.length), sends = new Uint32Array(2);
    /* the periodic aim runs per role whose socket held 16 KiB or more (lmAimBackpressure's threshold,
     * runtime-globals.js: that run's aim was held back), so the time over it is about 40 ms each */
    var obOver = new Uint32Array(ROLES.length);
    var since = 0, inAt = 0, lastFrame = 0, probe = 0, probeAt = 0, manual = false;
    /* #225 PROF-06: a stopped capture is frozen: its end (stopAt) and lmCounters' textureUploads then (texEnd,
     * -1: none) are what its report shows; kept: a manual capture's stopped report, which the developer
     * mode's switch (start(true)) never replaces (a reset or a start by hand does) */
    var stopAt = 0, texEnd = -1, kept = false;
    /* the tile queue's slices since the last frame and its overdue messages (GQ-R05) */
    var tqSlices = 0, tqLate = 0;
    /* the capture: its number, the per-source baselines (replaced at each capture: an old one is
     * dropped whole), the problem counters and lmCounters.textureUploads at its start */
    var epoch = 0, src = new WeakMap<object, LmNetSrcState>(), probs = new Uint32Array(3), texAt = 0;
    /* the RAF rows: the last callback's and the last submitted frame's timestamps, the limiter
     * interval of the last callback, the expected refresh (0: none) and the scalar counts */
    var lastTs = 0, lastSubTs = 0, lastIv = 0, expHz = 0, rafDisc = 0, rafSkip = 0, rafAl = 0, rafUn = 0;
    /* #225 PROF-09: the breaks by kind (a hidden page or visibilitychange, a clock going backwards, a visible
     * foreground stall: its interval in rafStall), the skips by kind (the FPS limit, a Replay Studio hold) and
     * the drawn frames that failed (no prepared scene); PROF-11: the loop probe's ticks while hidden */
    var rafVis = 0, rafClk = 0, rafStl = 0, rafLim = 0, rafHold = 0, rafFail = 0, loopInt = 0;
    /* receipts and quarantined receipts per role; the main connection while one of its socket
     * messages is handled (receive .. packet); the last accepted main world and the last one a
     * submission was measured from */
    var recv = new Uint32Array(ROLES.length), qdrop = new Uint32Array(ROLES.length), cur: LmNetSource | null = null, lastCommit = 0;
    /* #225 PROF-02: the identity of the last accepted main world (its source, connection generation, socket
     * and life), the accepted worlds since the last submission, the ones coalesced into one sample (only the
     * newest is timed) and the ones dropped by a transition before a submission (a2sInv) */
    var cmSrc: LmNetSource | null = null, cmGen = 0, cmSock: unknown = null, cmLife = 0, cmN = 0, a2sCoal = 0, a2sInv = 0;
    /* the committed-aim token (one object, made once), its serial counter, the outcomes it ended in
     * and a Practice input waiting for its applied world */
    var AIM_MAX_AGE_MS = 1000, serial = 0, aimDisc = 0, aimUnv = 0, aimPr = 0, prIn = 0;
    var tk: LmNetAimToken = { src: null, sock: null, gen: 0, life: 0, focus: 0, serial: 0, oldest: 0, latest: 0 };
    /* #225 PROF-01: why a token was discarded (AIM_WHY: its age, a focus switch, another socket, connection
     * generation or life of its source), checked at each input and again when its source sends (even with
     * no input in between); the legacy inputToSend's start is held to the same age and focus (inFocus,
     * i2sDisc), and the Practice input waiting for its applied world to its source, socket and age
     * (prSrc, prSock, prDisc) */
    var AIM_WHY = ['age', 'focus', 'socket', 'generation', 'life'], aimWhy = new Uint32Array(AIM_WHY.length);
    var inFocus = 0, i2sDisc = 0, prSrc: LmNetSource | null = null, prSock: unknown = null, prDisc = 0;
    /* #225 PROF-12: accepted moves by source: 0 a trusted mouse, 1 touch, 2 pen, 3 another source event (a move
     * LMmobile made in its handler, with that event's time), 4 synthetic with no source event (no dispatch time) */
    var srcN = new Uint32Array(5);
    /* #225 3A, frame stability. fgRaf / fgSubmit: the visible forward intervals of the RAF callbacks and of the
     * submitted (or Canvas-shown) frames, stalls included (rafGap / submitGap leave them out); only a hidden page
     * (visibilitychange) or a clock going backwards cuts them, and a Replay Studio hold cuts the submission one
     * (an intentional gap). fgTs / fgSubTs: their last timestamps (0: none). Stalls: fgRaf intervals over
     * STH ms (stN), the worst one and the eligible foreground time (fgMs, the sum of fgRaf). Budgets: per
     * refresh class (BHZ, then the FPS cap, then the configured refresh) the submission intervals past the
     * budget (+ min(1 ms, 15 %), the rafAligned tolerance) and the callbacks whose CPU exceeded it, each with
     * its denominator. nSub / nCanvas: frames submitted by PixiJS / shown by Canvas. */
    var BHZ = [60, 120, 144, 165, 240], NB2 = BHZ.length + 2, STH = [50, 100, 250, 500];
    var ivOver = new Uint32Array(NB2), ivN = new Uint32Array(NB2), cpuOver = new Uint32Array(NB2), cpuN = new Uint32Array(NB2), stN = new Uint32Array(STH.length);
    var fgTs = 0, fgSubTs = 0, fgMs = 0, fgWorst = 0, nSub = 0, nCanvas = 0;
    /* the refresh estimate: the steady RAF intervals (rafGap's) from 2 to 50 ms in 0.05 ms bins; their median is the
     * dominant cadence, a few late frames do not move it (the mean did) */
    var RH = new Uint32Array(960), rhN = 0;
    /* per-scope exclusive CPU of a frame callback (#225 3A) from the existing measurement points, in EXC's
     * order: the net tick run inside the callback, the world frame step's phases and the rest of the step,
     * the renderFrame scopes of the legacy rows (grid, physics: jelly / liquid, cellScene: the PixiJS cell
     * scene, ringsHud: the rings & HUD pass), the overlays, the PixiJS present, renderOther (the render
     * time none of them covers), afterFrame and callbackOther (the callback's time outside render, tick and
     * afterFrame, the profiler's own included). exA: the frame being measured (inF: inside a callback),
     * exStep: its whole step, exRender: its render CPU (renderCpu, -1: none); exSum / exMax over the
     * capture's exN measured frames (exCb: their callback CPU); exClamp: a parent shorter than its
     * children (clock granularity), its rest counted 0 */
    var EXC = ['tick', 'move', 'camera', 'cursor', 'sort', 'hide', 'dl', 'compare', 'chat', 'stepOther', 'grid', 'physics', 'cellScene', 'ringsHud',
        'overlay', 'pixiSubmit', 'renderOther', 'afterFrame', 'callbackOther'], EXN = EXC.length;
    var exA = new Float64Array(EXN), exSum = new Float64Array(EXN), exMax = new Float64Array(EXN), exStep = 0, exRender = -1, exN = 0, exCb = 0, exClamp = 0, inF = false;
    /** @param {LmNetExtraName} n @returns {number} its metric */
    function xi(n: LmNetExtraName): number { return X + EXTRA.indexOf(n); }
    var IDSP = xi('inputDispatch'), IHND = xi('inputHandler'), I2A = xi('inputToCommittedAim'), PRA = xi('practiceInputToApply');
    var FGR = xi('fgRaf'), FGS = xi('fgSubmit');
    var RSTALL = xi('rafStall'), CWAIT = xi('captchaWait'), TRUN = xi('tickRun'), SPAN = xi('overlay'), RGAP = xi('rafGap'), RLAG = xi('rafCallbackLag'), RCPU = xi('rafCpu'), SGAP = xi('submitGap'), CGAP = xi('commitGap'), A2S = xi('applyToSubmit');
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
    /* a histogram set of n metrics (the role timing's below; the GPU scopes' of profiler.js gpu through
     * api.histNew / histPut / histRow); made once by its owner, filled with 0 by hClear */
    function hNew(n: number): LmHistSet { return { h: new Uint32Array(n * NB), x: new Float32Array(n * NB), a: new Float64Array(n * AW) }; }
    function hClear(s: LmHistSet) { s.h.fill(0); s.x.fill(0); s.a.fill(0); }
    /* one sample v of metric m: not a finite number >= 0 (NaN, negative, Infinity) only counts invalid */
    function hPut(s: LmHistSet, m: number, v: number) {
        var o = m * AW, a = s.a;
        if (!(v >= 0 && v < Infinity)) { a[o + 3]++; return; }
        var b = v < 0.01 ? 0 : (Math.log2(v * 100) * OCT) | 0, k = m * NB + (b < NB ? b : NB - 1);
        s.h[k]++;
        if (v > s.x[k]) s.x[k] = v;
        a[o]++; a[o + 1] += v;
        if (v > a[o + 2]) a[o + 2] = v;
    }
    /** @param {number} m the metric @param {number} ms */
    function put(m: number, ms: number) { hPut(HS, m, ms); }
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
    /* the q-th fraction's value (0.5: p50): the largest sample of the bucket holding the ceil(n * q)-th
     * sample (never above the maximum; a set with samples always finds one) */
    function hQ(s: LmHistSet, m: number, q: number) {
        var n = s.a[m * AW], k = Math.max(1, Math.ceil(n * q)), c = 0;
        for (var b = 0; b < NB; b++) if ((c += s.h[m * NB + b]) >= k) return Math.min(s.x[m * NB + b], s.a[m * AW + 2]);
        return s.a[m * AW + 2];
    }
    /** @param {number} m @returns {LmNetRow | null} null: no valid sample (invalid ones: report().invalid) */
    function hRow(s: LmHistSet, m: number): LmNetRow | null {
        var n = s.a[m * AW], f = /** @param {number} v */ function (v: number) { return Math.round(v * 1000) / 1000; };
        if (!n) return null;
        var r: LmNetRow = { n: n, mean: f(s.a[m * AW + 1] / n), p50: f(hQ(s, m, 0.5)), p95: f(hQ(s, m, 0.95)), p99: f(hQ(s, m, 0.99)), max: f(s.a[m * AW + 2]) };
        var ov = s.h[m * NB + NB - 1];
        if (ov) r.over = ov;
        return r;
    }
    /* the invalid samples of set s per metric name (names[m]; only the metrics with one) */
    function hInvalid(s: LmHistSet, names: readonly string[]): Record<string, number> {
        var o: Record<string, number> = {};
        for (var m = 0; m < names.length; m++) if (s.a[m * AW + 3]) o[names[m]] = s.a[m * AW + 3];
        return o;
    }
    function row(m: number): LmNetRow | null { return hRow(HS, m); }
    /* each metric's report name (invalid samples): role.cb / apply / gap, the EXTRA rows, role.shift / lz4 /
     * check, phases.<name> (step), role.rxGap, role.outBuffered; made once */
    var MNAMES: string[] = [];
    (function () {
        var r, i;
        for (r = 0; r < ROLES.length; r++) { MNAMES[r * 3] = ROLES[r] + '.cb'; MNAMES[r * 3 + 1] = ROLES[r] + '.apply'; MNAMES[r * 3 + 2] = ROLES[r] + '.gap'; }
        for (i = 0; i < EXTRA.length; i++) MNAMES[X + i] = EXTRA[i];
        for (r = 0; r < ROLES.length; r++) for (i = 0; i < STAGES.length; i++) MNAMES[Y + r * 3 + i] = ROLES[r] + '.' + STAGES[i];
        for (i = 0; i < PH.length; i++) MNAMES[Z + i] = PH[i] === 'step' ? 'step' : 'phases.' + PH[i];
        for (r = 0; r < ROLES.length; r++) { MNAMES[RX + r] = ROLES[r] + '.rxGap'; MNAMES[OB + r] = ROLES[r] + '.outBuffered'; }
    })();
    /* the unit of each row (#225 PROF-03): ms unless named here; the histogram's resolution */
    var UNITS: Readonly<Record<string, string>> = { default: 'ms', tileQDepth: 'messages queued at a slice start', tileQSlices: 'slices per frame', outBuffered: 'KiB' };
    var HISTO: Readonly<LmNetHistInfo> = { bucketsPerOctave: OCT, minMs: 0.01, overflowFrom: TOP,
        quantile: 'the largest sample of the bucket holding the q-th sample: never below the true value, at most 9.05 % above it; overflow bucket: the maximum' };
    /** @param {boolean} on the capture switch of clientProfiler (profiler.js; defined when a capture starts or stops) */
    function setOn(on: boolean) { var P = window.clientProfiler; if (P) P.netOn = on; }
    function isOn() { var P = window.clientProfiler; return !!(P && P.netOn); }
    /* lmCounters' textureUploads since the page loaded (total(): its resets by snapshotAndReset added back;
     * -1: no lmCounters, never 0 for unavailable) */
    function texNow() { var c = window.lmCounters; return c ? (typeof c.total === 'function' ? c.total() : c.snapshot()).textureUploads : -1; }
    function hidden() { return typeof document !== 'undefined' && !!document.hidden; }
    /* the longest interval of the steady cadence: max(250 ms, 2 intervals of the limiter or the expected refresh) */
    function rafLimit() { var p = expHz > 0 ? 1000 / expHz : 0; return Math.max(250, 2 * Math.max(lastIv, p)); }
    /* a RAF interval g that follows the last one: not backwards, not past rafLimit, the page not hidden */
    function rafNext(g: number) { return g >= 0 && g <= rafLimit() && !hidden(); }
    /* the chain starts again (the configured refresh, setExpectedRafHz, is kept: #225 PROF-09) */
    function rafCut() { rafDisc++; lastTs = 0; lastSubTs = 0; }
    function tkClear() { tk.src = null; tk.sock = null; }
    function focusNow() { var p = window.lmMbPlayers; return p ? +p.focusSeq || 0 : 0; }
    /* the token discarded for reason w (AIM_WHY) */
    function tkDrop(w: number) { aimDisc++; aimWhy[w]++; tkClear(); }
    /* the reason (AIM_WHY index) the token of c may not be consumed now, -1: none */
    function tkStale(c: LmNetSource, now: number) {
        if (c.socket !== tk.sock) return 2;
        if ((role(c) === 0 ? c._connectSeq || 0 : c.connectionGeneration) !== tk.gen) return 3;
        if ((+(c._lmLife || 0) || 0) !== tk.life) return 4;
        if (focusNow() !== tk.focus) return 1;
        return now - tk.oldest > AIM_MAX_AGE_MS ? 0 : -1;
    }
    function prClear() { prIn = 0; prSrc = null; prSock = null; }
    function texUp() {
        var e = texEnd >= 0 ? texEnd : isOn() ? texNow() : -1;
        return since && texAt >= 0 && e >= 0 ? Math.max(0, e - texAt) : null;
    }
    /* the 50 ms loop probe (#225 PROF-11): a tick while the page is hidden (a throttled timer) is an
     * interruption, not lag; the first tick after one, a visibility change or a reset only sets the baseline */
    function onProbe() {
        var now = performance.now();
        if (hidden()) { loopInt++; probeAt = 0; return; }
        if (probeAt > 0) put(X + 3, now - probeAt - 50 > 0 ? now - probeAt - 50 : 0);
        probeAt = now;
    }
    /* the budget of class i (BHZ, then the FPS cap, then the configured refresh; 0: none now) */
    function budget(i: number) { return i < BHZ.length ? 1000 / BHZ[i] : i === BHZ.length ? lastIv : expHz > 0 ? 1000 / expHz : 0; }
    /* a submission interval iv and (cb >= 0) a callback's CPU against every class's budget */
    function overBudget(iv: number, cb: number) {
        for (var i = 0; i < NB2; i++) {
            var b = budget(i);
            if (!(b > 0)) continue;
            if (iv >= 0) { ivN[i]++; if (iv > b + Math.min(1, 0.15 * b)) ivOver[i]++; }
            if (cb >= 0) { cpuN[i]++; if (cb > b) cpuOver[i]++; }
        }
    }
    /* the end of a measured frame callback of cb ms: its exclusive scopes (#225 3A, EXC) into exSum / exMax;
     * returns exA (its scopes, read by the freeze recorder before the next frame) */
    function excEnd(cb: number) {
        var ph = 0, i;
        for (i = 1; i <= 8; i++) ph += exA[i];
        exA[9] = exStep > ph ? exStep - ph : 0;
        var rc = (exStep > ph ? exStep : ph) + exA[10] + exA[11] + exA[12] + exA[13] + exA[14] + exA[15], rt = rc;
        exA[16] = 0;
        if (exRender >= 0) { if (exRender >= rc) { exA[16] = exRender - rc; rt = exRender; } else exClamp++; }
        var co = cb - rt - exA[0] - exA[17];
        if (co >= 0) exA[18] = co; else { exA[18] = 0; exClamp++; }
        for (i = 0; i < EXN; i++) { exSum[i] += exA[i]; if (exA[i] > exMax[i]) exMax[i] = exA[i]; }
        exN++; exCb += cb; inF = false;
        return exA;
    }
    function r3(v: number) { return Math.round(v * 1000) / 1000; }
    /* the frame stability report (#225 3A): its definitions in the world README */
    function framesReport(): LmNetFramesReport {
        var nS = HS.a[FGS * AW], q1 = nS >= 100 ? hQ(HS, FGS, 0.99) : 0, q01 = nS >= 1000 ? hQ(HS, FGS, 0.999) : 0;
        var med = 0, c = 0, i, near = 0;
        if (rhN >= 30) for (i = 0; i < RH.length; i++) if ((c += RH[i]) * 2 >= rhN) { med = 2 + (i + 0.5) * 0.05; break; }
        var est = med > 0 ? 1000 / med : 0;
        for (i = 0; i < BHZ.length; i++) if (!near || Math.abs(est - BHZ[i]) < Math.abs(est - near)) near = BHZ[i];
        var budgets: LmNetBudgetRow[] = [];
        for (i = 0; i < NB2; i++) {
            var b = budget(i);
            if (!(b > 0) && !ivN[i] && !cpuN[i]) continue;
            budgets.push({ hz: b > 0 ? r3(1000 / b) : null, kind: i < BHZ.length ? 'class' : i === BHZ.length ? 'fpsCap' : 'configured', budgetMs: b > 0 ? r3(b) : null,
                intervals: ivN[i], intervalOver: ivOver[i], callbacks: cpuN[i], cpuOver: cpuOver[i] });
        }
        var scopes: Record<string, LmNetExcRow> = {};
        for (i = 0; i < EXN; i++) scopes[EXC[i]] = { ms: r3(exSum[i]), mean: exN ? r3(exSum[i] / exN) : null, max: r3(exMax[i]), share: exCb > 0 ? r3(exSum[i] / exCb) : null };
        return {
            rafInterval: row(FGR), submitInterval: row(FGS), callbackCpu: row(RCPU), renderCpu: row(X + 4),
            lows: { fps1: q1 > 0 ? r3(1000 / q1) : null, fps01: q01 > 0 ? r3(1000 / q01) : null, n: nS, minN1: 100, minN01: 1000 },
            budgets: budgets,
            refresh: { configuredHz: expHz > 0 ? expHz : null, capHz: lastIv > 0 ? r3(1000 / lastIv) : null, estimatedHz: est > 0 ? Math.round(est) : null, nearestClass: est > 0 ? near : null,
                onClass: est > 0 ? Math.abs(est - near) <= 0.03 * near : null },
            stalls: { over50: stN[0], over100: stN[1], over250: stN[2], over500: stN[3], worstMs: fgWorst > 0 ? r3(fgWorst) : null, eligibleMs: r3(fgMs),
                freezesPerMinute: fgMs >= 1000 ? r3(stN[2] / (fgMs / 60000)) : null },
            outcomes: { submitted: nSub, canvas: nCanvas, failed: rafFail, limited: rafLim, held: rafHold },
            exclusive: { frames: exN, callbackMs: r3(exCb), unattributedMs: r3(exSum[16] + exSum[18]), clamped: exClamp, scopes: scopes }
        };
    }
    /** @type {LmClientNet} */
    var api: LmClientNet = {
        roles: ROLES.slice(), extra: EXTRA.slice(), stages: STAGES.slice(), phases: PH.slice(),
        /* the capture's number (one more at each start / reset; bench meta and tests) */
        get epoch() { return epoch; },
        /* the histogram sets of another owner (profiler.js gpu): made once, cleared, filled, read */
        histNew: hNew, histClear: hClear, histPut: hPut, histRow: hRow, histInvalid: hInvalid,
        /* a new capture; auto: the developer mode's switch (sync), which leaves one started by hand on and
         * never replaces a stopped one's report (#225 PROF-06) */
        start: function (auto) {
            if (auto && (manual || kept)) return;
            if (!auto) manual = true;
            var was = isOn();
            if (!was) setOn(true);
            api.reset();
            if (was) return;
            probeAt = performance.now();
            probe = setInterval(onProbe, 50);
        },
        /* the capture ends: its report stays as it was now (frozen), until a reset or a new start */
        stop: function (auto) {
            if (auto && manual) return;
            var was = isOn();
            kept = !auto && was;
            manual = false;
            setOn(false);
            if (probe) clearInterval(probe);
            probe = 0;
            if (was) { stopAt = performance.now(); texEnd = texNow(); }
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
                if (prIn > 0 && c.socket && c.socket._lmPractice === true) {
                    /* PROF-01: only the source and stand-in socket the input went to, within the age window */
                    var pn = performance.now();
                    if (c === prSrc && c.socket === prSock && pn - prIn <= AIM_MAX_AGE_MS) put(PRA, pn - prIn); else prDisc++;
                    prClear();
                }
                return;
            }
            var now = performance.now(), v = st(c, 0);
            if (v.cm > 0) put(CGAP, now - v.cm);
            v.cm = now; lastCommit = now;
            cmSrc = c; cmGen = c._connectSeq || 0; cmSock = c.socket; cmLife = +(c._lmLife || 0) || 0; cmN++;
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
            var now = performance.now(), ts = e && e.timeStamp, h = t0 !== undefined && t0 >= 0 ? t0 : now, se = e as LmSourcedMouse, k = 0;
            /* PROF-12: a synthesized move (LMmobile's mouseAt) is timed from the touch / pen event it was made in;
             * one without a source event has no input time of its own (its stamp is its own construction) */
            if (e && e.isTrusted === false) {
                if (se._lmSrcTs !== undefined && se._lmSrcTs > 0) { ts = se._lmSrcTs; k = se._lmSrcKind === 'touch' ? 1 : se._lmSrcKind === 'pen' ? 2 : 3; }
                else k = 4;
            }
            srcN[k]++;
            if (k === 4) ts = h;
            else {
                /* the legacy row, the same samples as before */
                if (ts > 0 && ts <= now) put(X + 2, now - ts);
                if (ts > 0 && ts <= h) put(IDSP, h - ts); else { probs[2]++; ts = h; }
            }
            put(IHND, now - h);
            if (!inAt) { inAt = ts; inFocus = focusNow(); }
            if (tk.src) { var fw = focusNow() !== tk.focus ? 1 : now - tk.oldest > AIM_MAX_AGE_MS ? 0 : -1; if (fw >= 0) tkDrop(fw); }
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
            var now = performance.now(), s = c.socket, w = tkStale(c, now);
            /* PROF-01: revalidated at consumption (age, focus, socket, generation, life), not only at the next input */
            if (w >= 0) { tkDrop(w); return; }
            if (s && s._lmPractice === true) { aimPr++; if (!prIn) { prIn = tk.oldest; prSrc = c; prSock = s; } tkClear(); return; }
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
            /* PROF-01: an input older than the token's window or from before a focus switch is discarded, not timed */
            if (went && inAt) { var d = performance.now() - inAt; if (d > AIM_MAX_AGE_MS || focusNow() !== inFocus) i2sDisc++; else put(X + 1, d); inAt = 0; }
        },
        frame: function (ms) {
            var now = performance.now();
            put(X + 4, ms);
            if (inF) exRender = ms;
            if (lastFrame > since) put(X + 5, now - lastFrame);
            if (lastFrame > since && HS.a[(X + 8) * AW] > 0) put(X + 9, tqSlices);
            tqSlices = 0;
            lastFrame = now;
        },
        /* a world frame step phase's ms (or the whole step's: 'step') */
        phase: function (name, ms) {
            var i = PHI[name];
            if (i === undefined) return;
            put(Z + i, ms);
            /* #225 3A: inside a frame callback, its exclusive scopes (the whole step apart) */
            if (inF) { if (i === 8) exStep += ms; else exA[i + 1] += ms; }
        },
        /* a renderFrame scope of a legacy row while a capture is on (0 grid, 1 physics, 2 cellScene: the
         * webgl row, 3 ringsHud: the minimap row; profiler.js record*): only its share of the frame (#225 3A) */
        scope: function (k, ms) { if (inF && k >= 0 && k < 4 && ms >= 0 && ms < Infinity) exA[10 + k] += ms; },
        /* a problem: 0 prepSceneCaught, 1 prepNoContext, 2 invalidInputStamp */
        prob: function (i) { if (i >= 0 && i < 3) probs[i]++; },
        /* an outer scope of the frame (0 overlay, 1 pixiSubmit, 2 afterFrame) from t0 to t1 */
        span: function (k, t0, t1) {
            if (!(k >= 0 && k < 3 && t0 >= since)) return;
            put(SPAN + k, t1 - t0);
            if (inF && t1 - t0 >= 0) exA[k === 2 ? 17 : 14 + k] += t1 - t0;
        },
        /* a frame callback's entry: ts its requestAnimationFrame time (0: no callback, a direct
         * render()), cap the FPS limit (0: none); returns the entry time, the start of rafCpu */
        rafIn: function (ts, cap) {
            var now = performance.now();
            /* #225 3A: this callback's exclusive scopes start empty */
            exA.fill(0); exStep = 0; exRender = -1; inF = true;
            if (!(ts > 0)) return now;
            if (fgTs > 0) {
                var fg = ts - fgTs;
                /* a visible forward interval, a stall included (a hidden page: rafBreak cut the chain) */
                if (fg >= 0 && !hidden()) {
                    put(FGR, fg); fgMs += fg;
                    if (fg > fgWorst) fgWorst = fg;
                    for (var si = 0; si < STH.length; si++) if (fg > STH[si]) stN[si]++;
                }
            }
            fgTs = ts;
            if (ts <= now) put(RLAG, now - ts);
            lastIv = cap > 0 ? 1000 / cap : 0;
            if (lastTs > 0) {
                var g = ts - lastTs;
                /* PROF-09: a break by its kind; a visible forward gap past the cadence is a stall (its interval
                 * in rafStall, never in rafGap) */
                if (g < 0) { rafClk++; rafCut(); }
                else if (hidden()) { rafVis++; rafCut(); }
                else if (g > rafLimit()) { rafStl++; put(RSTALL, g); rafCut(); }
                else {
                    put(RGAP, g);
                    if (g >= 2 && g < 50) { RH[((g - 2) * 20) | 0]++; rhN++; }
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
            /* the first PixiJS submission after an accepted world: timed from the newest one (the others since the
             * last submission coalesced into it), only while that world's connection is still the main one in
             * the same generation, socket and life (#225 PROF-02); a Canvas frame (tB -1) does not end it */
            if (tB >= 0 && cmN > 0) {
                var c = cmSrc;
                if (c && c === window.legendmod && (c._connectSeq || 0) === cmGen && c.socket === cmSock && (+(c._lmLife || 0) || 0) === cmLife) {
                    put(A2S, tB - lastCommit);
                    if (cmN > 1) a2sCoal += cmN - 1;
                } else a2sInv += cmN;
                cmN = 0; cmSrc = null;
            }
            if (tB >= 0) nSub++; else nCanvas++;
            if (!(ts > 0)) return;
            if (lastSubTs > 0 && rafNext(ts - lastSubTs)) put(SGAP, ts - lastSubTs);
            lastSubTs = ts;
            /* #225 3A: the foreground submission interval, a stall included, against every budget */
            if (fgSubTs > 0 && ts >= fgSubTs && !hidden()) { put(FGS, ts - fgSubTs); overBudget(ts - fgSubTs, -1); }
            fgSubTs = ts;
        },
        /* the callback that entered at t0 (rafIn) ends: its CPU when it attempted a frame, else
         * (skipped: 1 not due under the FPS limit, 2 held by Replay Studio, true: either) a count */
        rafOut: function (t0, skipped) {
            if (!(t0 >= since) || !isOn()) { inF = false; return; }
            /* a Replay Studio hold is an intentional gap: the foreground submission interval starts again after it */
            if (skipped) { rafSkip++; inF = false; if (skipped === 1) rafLim++; else if (skipped === 2) { rafHold++; fgSubTs = 0; } }
            else { var cb = performance.now() - t0; put(RCPU, cb); overBudget(-1, cb); excEnd(cb); }
        },
        /* a drawn frame that failed (no prepared scene): no submission (#225 PROF-09) */
        rafFail: function () { rafFail++; },
        /* the page was hidden or shown: the RAF chain broke (a visibility break), the loop probe's baseline too */
        rafBreak: function () {
            rafCut(); rafVis++; fgTs = 0; fgSubTs = 0;
            probeAt = 0;
            /* PROF-02: an accepted world before the page was hidden is not timed to a frame after it */
            if (cmN) { a2sInv += cmN; cmN = 0; cmSrc = null; }
        },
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
        tickRun: function (ms) { put(TRUN, ms); if (inF && ms >= 0) exA[0] += ms; },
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
                on: isOn(), epoch: epoch, sinceMs: since ? Math.round((stopAt || performance.now()) - since) : null, roles: {}, cursorSends: sends[0], cursorNoSend: sends[1], tileQOverdue: tqLate,
                /* the EXTRA rows, in their order */
                cursorLate: row(X), inputToSend: row(X + 1), inputDelay: row(X + 2), loopLag: row(X + 3), renderCpu: row(X + 4), frameGap: row(X + 5),
                tileQWait: row(X + 6), tileQDepth: row(X + 7), tileQSlice: row(X + 8), tileQSlices: row(X + 9),
                overlay: row(SPAN), pixiSubmit: row(SPAN + 1), afterFrame: row(SPAN + 2),
                rafGap: row(RGAP), rafCallbackLag: row(RLAG), rafCpu: row(RCPU), submitGap: row(SGAP), commitGap: row(CGAP), applyToSubmit: row(A2S),
                inputDispatch: row(IDSP), inputHandler: row(IHND), inputToCommittedAim: row(I2A), latestInputToCommittedAim: row(I2A + 1), practiceInputToApply: row(PRA),
                tickRun: row(TRUN), tickEntry: row(TRUN + 1), fgRaf: row(FGR), fgSubmit: row(FGS), frames: framesReport(),
                captchaWait: row(CWAIT), captchaFgWait: row(CWAIT + 1), captchaExec: row(CWAIT + 2),
                phases: { move: row(Z), camera: row(Z + 1), cursor: row(Z + 2), sort: row(Z + 3), hide: row(Z + 4), dl: row(Z + 5), compare: row(Z + 6), chat: row(Z + 7) },
                step: row(Z + 8),
                problems: { prepSceneCaught: probs[0], prepNoContext: probs[1], invalidInputStamp: probs[2] },
                rafDiscontinuity: rafDisc, rafSkipped: rafSkip, rafStall: row(RSTALL),
                rafBreaks: { visibility: rafVis, clock: rafClk, stall: rafStl }, rafLimited: rafLim, rafHeld: rafHold, rafFailed: rafFail, loopInterrupted: loopInt, rafAligned: rafAl, rafUnaligned: rafUn, expectedRafHz: expHz > 0 ? expHz : null,
                state: isOn() ? 'capturing' : since ? 'stopped' : 'idle', manual: manual || kept,
                textureUploads: texUp(),
                applyCoalesced: a2sCoal, applyToSubmitInvalidated: a2sInv,
                aimDiscarded: aimDisc, aimUnverified: aimUnv, aimPractice: aimPr,
                aimDiscardedBy: { age: aimWhy[0], focus: aimWhy[1], socket: aimWhy[2], generation: aimWhy[3], life: aimWhy[4] },
                inputToSendDiscarded: i2sDisc, practiceInputDiscarded: prDisc,
                inputSources: { mouse: srcN[0], touch: srcN[1], pen: srcN[2], other: srcN[3], synthetic: srcN[4] },
                labels: LABELS, units: UNITS, histogram: HISTO, invalid: hInvalid(HS, MNAMES)
            };
            for (var r = 0; r < ROLES.length; r++) {
                if (HS.a[r * 3 * AW] || HS.a[(r * 3 + 1) * AW] || errs[r] || recv[r] || qdrop[r] || HS.a[(OB + r) * AW]) o.roles[ROLES[r]] = { bytes: bytes[r], errors: errs[r], cb: row(r * 3), apply: row(r * 3 + 1), gap: row(r * 3 + 2),
                    shift: row(Y + r * 3), lz4: row(Y + r * 3 + 1), check: row(Y + r * 3 + 2), rxGap: row(RX + r), received: recv[r], quarantined: qdrop[r],
                    outBuffered: row(OB + r), outBufferedOver: obOver[r] };
            }
            return o;
        },
        reset: function () {
            hClear(HS); bytes.fill(0); errs.fill(0); sends.fill(0); probs.fill(0);
            /* a capture that is on starts again now; off, the reset leaves no capture (no duration, no texture
             * count) until the next start */
            var now = performance.now(), on = isOn();
            since = on ? now : 0; stopAt = 0; texEnd = -1; kept = false; inAt = 0; lastFrame = 0; tqSlices = 0; tqLate = 0;
            epoch++; src = new WeakMap(); texAt = on ? texNow() : -1;
            /* the loop probe's baseline: from now (a tick of the earlier capture is not this one's) */
            probeAt = probe ? now : 0;
            lastTs = 0; lastSubTs = 0; lastIv = 0; expHz = 0; rafDisc = 0; rafSkip = 0; rafAl = 0; rafUn = 0;
            rafVis = 0; rafClk = 0; rafStl = 0; rafLim = 0; rafHold = 0; rafFail = 0; loopInt = 0;
            recv.fill(0); qdrop.fill(0); obOver.fill(0); cur = null; lastCommit = 0;
            cmSrc = null; cmSock = null; cmN = 0; a2sCoal = 0; a2sInv = 0;
            RH.fill(0); rhN = 0; ivOver.fill(0); ivN.fill(0); cpuOver.fill(0); cpuN.fill(0); stN.fill(0); fgTs = 0; fgSubTs = 0; fgMs = 0; fgWorst = 0; nSub = 0; nCanvas = 0;
            exSum.fill(0); exMax.fill(0); exN = 0; exCb = 0; exClamp = 0; inF = false;
            srcN.fill(0); tkClear(); aimDisc = 0; aimUnv = 0; aimPr = 0; prClear(); aimWhy.fill(0); i2sDisc = 0; prDisc = 0; inFocus = 0;
        }
    };
    return api;
})();
window._lmCore_profiler_net = true;
