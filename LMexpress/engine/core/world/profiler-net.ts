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
    /* #225 3C, input responsiveness: per action kind (ACTK, by the window.core.act method in ACTM) its input event to its
     * verified enqueue, then the act's dispatch (input event to act) and call (act to enqueued), a split macro step's
     * lateness, a held feed's release (its event to the feed stopped) and a focus switch to the first aim of the new
     * player in control that was queued */
    var ACTM = ['sendSplit', 'sendDoubleSplit', 'sendTripleSplit', 'sendQuadSplit', 'sendEject', 'sendBotSplit', 'sendBotEject'];
    var ACTK = ['split', 'doubleSplit', 'tripleSplit', 'quadSplit', 'feed', 'botSplit', 'botFeed'], ACT = OB + ROLES.length, AD = ACT + ACTK.length;
    /* #225 3D, Multibox and Full Map scale: per local slot (SLOTS: P1 the main connection, P2..P6 the units by their
     * slotId) the accepted-world age at each of its periodic aim runs (WAGE + slot); per net tick rank (TKR: the main
     * connection, the units by slot, the other spectators, the tiles) the wait from the run's start to its entry's
     * start (TKW + rank). #240: the units of P7 and on (as many slots as profiles) share one bucket 'P7+' (its own
     * rows, never counted as P1 or a spectator) */
    var SLOTS = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7+'], NSL = SLOTS.length, TKR = ['main', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7+', 'spect', 'tile'];
    var WAGE = AD + 5, TKW = WAGE + NSL;
    /* #225 3E, network and transport: the verified round trips (RTK: the main connection's native ping / pong, the Agile
     * relay's 246 / 247 keepalive) and their variation (the change from the one before), the send backlog episodes per
     * role (BPD + role: from the first periodic aim run at or over 16 KiB to the first one under it), per relay socket
     * (RLK: Delta's primary relay, the Agile relay) its receipt interval and its recovery (a close to the next open), the
     * main connection's recovery (an unexpected close to open again) and connect to open, and Voice's jitter, round trip
     * and jitter-buffer delay (anonymous aggregate of the peers, from voice-room.js' existing stats pass) */
    var RTK = ['main', 'agile'], RLK = ['delta', 'agile'], RTT = TKW + TKR.length, RTV = RTT + RTK.length, BPD = RTV + RTK.length;
    var RLG = BPD + ROLES.length, RLR = RLG + RLK.length, CREC = RLR + RLK.length, COPEN = CREC + 1, VJ = COPEN + 1, VR = VJ + 1, VB = VR + 1;
    var NM = VB + 1, HS = hNew(NM);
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
    /* #225 3C: per action kind its outcomes (OUTC: queued, practice, then core.act's refusals) and input sources (INS:
     * the event the act ran in: keyboard, mouse, touch, pen, the gamepad sample, scheduled: no input event (a macro step,
     * a held feed's repeat), synthetic: an untrusted event with no source time, other: an event that is no input);
     * split macros' ends by kind (MACK) and reason (MACW); a held feed's releases (stopped it, another binding still
     * holds it, none was running) and its missed repeats (one feed after a stall of a gap or more); focus switches
     * (by source), those superseded by another switch before an aim and those with no aim within AIM_MAX_AGE_MS
     * (fsAt: the open switch's time, 0 none; fsSeq: its focusSeq); aimCoal: accepted moves folded into an open aim token */
    var OUTC = ['queued', 'practice', 'noTarget', 'cancelled', 'socketClosed', 'notAlive', 'notReady', 'sendRefused'];
    var INS = ['keyboard', 'mouse', 'touch', 'pen', 'gamepad', 'scheduled', 'synthetic', 'other'];
    var MACK = ['double', 'triple', 'split16', 'other'], MACW = ['completed', 'cancelled', 'expired', 'refused', 'threw'];
    var actOut = new Uint32Array(ACTK.length * OUTC.length), actSrc = new Uint32Array(ACTK.length * INS.length), macOut = new Uint32Array(MACK.length * MACW.length);
    var frel = new Uint32Array(3), feedMiss = 0, fsAt = 0, fsSeq = 0, fsN = 0, fsSup = 0, fsExp = 0, fsSrc = new Uint32Array(INS.length), aimCoal = 0, srcTs = -1;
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
    var capBudgetAt = 0, refreshBudgetAt = 0;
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
    /* #225 3D: per slot (SLW numbers each, SL*): its socket messages, their CPU (cb, receive to the end of the handling),
     * those handled while the slot was the player in control (active) and their CPU, its applied world updates (main: the
     * accepted ones, inside a main socket message) and their CPU, its received bytes, the connection generations it went
     * through after its first one (SLG), the generation now and whether one was seen; then the time of its last accepted
     * world and that world's generation (slWa / slWg: the world-age rows, unaffected by a role change) */
    var SLW = 10, SLM = 0, SLC = 1, SLAM = 2, SLAC = 3, SLAN = 4, SLAP = 5, SLB = 6, SLG = 7, SLGN = 8, SLGS = 9;
    var sl = new Float64Array(NSL * SLW), slWa = new Float64Array(NSL), slWg = new Float64Array(NSL);
    /* #225 PROF-R13 / 3D: per slot its last GN generations (GW numbers each: the generation, messages, CPU, updates) and
     * the entry in use; the exposure (unit and tile milliseconds present, sampled by the 50 ms loop probe, expAt: its
     * last sample), the unit and tile counts then (cU / cT), at the start (cU0 / cT0) and at the stop (cU1 / cT1; -1:
     * none); the scale and transport reports frozen at the stop (null: not stopped) */
    var GN = 4, GW = 4, slGr = new Float64Array(NSL * GN * GW), slGi = new Uint8Array(NSL);
    var expU = 0, expT = 0, expAt = 0, cU = 0, cT = 0, cU0 = -1, cT0 = -1, cU1 = -1, cT1 = -1;
    var frzScale: LmNetScaleReport | null = null, frzTransport: LmNetTransportReport | null = null;
    /* lmCounters' scale counters (SCN) at the capture's start (scB) and its stop (scE, -1: not stopped); -1: unavailable */
    var SCN: LmCounterName[] = ['mbHandoffs', 'mbHandoffGaps', 'mbTransferRefused', 'tileQShed', 'tileQRenewals', 'tileQOverdue', 'aimDeferred'];
    var scB = new Float64Array(SCN.length), scE = new Float64Array(SCN.length);
    scE.fill(-1); scB.fill(-1);
    /* #225 3E: bytes sent per role (the messages lmSendCipherSequence queued), the last verified round trip per kind (for
     * its variation, -1: none), the main ping's approximate pongs (no id), per relay socket its messages, bytes, last
     * receipt, closes and the time of the open close (0: none), the relay's sent bytes (application.sendBuffer), the main
     * connection's steps (CST: unexpected closes, intentional disconnects, recoveries, give-ups, connects) and its open
     * close and connect (0: none), Voice's samples, passes without a sample, lost and received packet deltas */
    var bOut = new Float64Array(ROLES.length), rtLast = new Float64Array(RTK.length), rtApprox = 0;
    /* the backpressure episodes open now per role (PROF-R13: incomplete at a stop, not timed) */
    var bpOpen = new Uint32Array(ROLES.length);
    var rlN = new Float64Array(RLK.length), rlB = new Float64Array(RLK.length), rlAt = new Float64Array(RLK.length), rlClose = new Float64Array(RLK.length), rlDown = new Float64Array(RLK.length), rlOut = 0;
    var cst = new Uint32Array(5), cDown = 0, cConn = 0, vN = 0, vNo = 0, vLost = 0, vRecv = 0;
    rtLast.fill(-1);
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
        captchaExec: 'a reCAPTCHA v3 execute() to its token, error or 15 s timeout (not the server\'s answer)',
        'actions.inputToEnqueue': 'the input event an action ran in to its verified enqueue on the socket or Practice application (not delivery, server application or input-to-photon)',
        'actions.focusToAim': 'a focus switch (its input event, else its time) to the first queued aim of the new player in control',
        'scale.slots': 'per local slot (P1 the main connection, P2..P6 the units): socket message CPU, active while it was the player in control, applied updates; per second of capture',
        'scale.slots.worldAge': 'the slot\'s last accepted world (P1: an accepted main world; a unit: its applied update) to its periodic aim run, same connection generation',
        'scale.tick.wait': 'the shared net tick run\'s start to the start of an entry of that rank (the time earlier entries took)',
        'scale.duplicates': 'on demand: copies in LM.cells whose server id another connection also holds (an estimate; food not counted), and the hide step\'s hidden twins',
        'scale.exposure': 'unit and tile seconds present in the capture (window.spects sampled by the 50 ms loop probe); perUnit / perTile: their CPU over that exposure, not over the count at the end',
        'scale.endpoint': 'live while capturing; stop: frozen at the stop (counts, estimate, relay and connection state, marks up to it); none: idle, no live state',
        'transport.rtt': 'a round trip whose answer names its request (main: native ping / pong; Agile: keepalive 246 / 247); variation: its change from the one before; no other probe or heartbeat',
        'transport.receiptInterval': 'browser callback arrival interval (not server send time); acceptedInterval: accepted world updates (main) or applied ones (a unit, a tile)',
        'transport.backpressure': 'an episode of the send backlog: the first periodic aim run at or over 16 KiB to the first one under it (about 40 ms resolution; local congestion, not TCP loss)',
        'transport.connection': 'the main connection\'s lmConnState steps: unexpected closes, intentional disconnects, recoveries (close to open again), connect to open',
        'transport.voice': 'anonymous aggregate of the Voice peers from the existing speaking poll\'s getStats pass: jitter, round trip, jitter-buffer delay per sample, lost / received packets'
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
        if (!v) src.set(c, v = { gen: gen, r: r, pe: pe, at: 0, tick: 0, rx: 0, cm: 0, bp: 0 });
        else if (v.gen !== gen || v.r !== r || v.pe !== pe) { v.gen = gen; v.r = r; v.pe = pe; v.at = 0; v.tick = 0; v.rx = 0; v.cm = 0; v.bp = 0; }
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
        for (i = 0; i < ACTK.length; i++) MNAMES[ACT + i] = 'actions.' + ACTK[i] + '.inputToEnqueue';
        for (i = 0; i < NSL; i++) MNAMES[WAGE + i] = 'scale.slots.' + SLOTS[i] + '.worldAge';
        for (i = 0; i < TKR.length; i++) MNAMES[TKW + i] = 'scale.tick.wait.' + TKR[i];
        for (i = 0; i < RTK.length; i++) { MNAMES[RTT + i] = 'transport.rtt.' + RTK[i]; MNAMES[RTV + i] = 'transport.rttVariation.' + RTK[i]; }
        for (i = 0; i < ROLES.length; i++) MNAMES[BPD + i] = 'transport.backpressure.' + ROLES[i];
        for (i = 0; i < RLK.length; i++) { MNAMES[RLG + i] = 'transport.relay.' + RLK[i] + '.receiptInterval'; MNAMES[RLR + i] = 'transport.relay.' + RLK[i] + '.recovery'; }
        MNAMES[CREC] = 'transport.connection.recovery'; MNAMES[COPEN] = 'transport.connection.connectToOpen';
        MNAMES[VJ] = 'transport.voice.jitter'; MNAMES[VR] = 'transport.voice.rtt'; MNAMES[VB] = 'transport.voice.jitterBufferDelay';
        MNAMES[AD] = 'actions.dispatch'; MNAMES[AD + 1] = 'actions.call'; MNAMES[AD + 2] = 'actions.macroStepLate'; MNAMES[AD + 3] = 'actions.feedRelease'; MNAMES[AD + 4] = 'actions.focusToAim';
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
    /* #225 3C: the input source (INS) of the event this call runs in (window.event, or the gamepad sample that is being
     * handled: window._lmPadInputTs) and its time in srcTs (-1: none); no object is made */
    function inSrc() {
        var e = window.event, pd = window._lmPadInputTs;
        srcTs = -1;
        if (!e) { if (pd !== undefined && pd > 0) { srcTs = pd; return 4; } return 5; }
        if (e.isTrusted === false) {
            var se = e as LmSourcedMouse;
            if (se._lmSrcTs !== undefined && se._lmSrcTs > 0) { srcTs = se._lmSrcTs; return se._lmSrcKind === 'touch' ? 2 : se._lmSrcKind === 'pen' ? 3 : 7; }
            return 6;
        }
        var ty = e.type;
        srcTs = e.timeStamp;
        if (ty === 'keydown' || ty === 'keyup' || ty === 'keypress') return 0;
        if (ty.indexOf('touch') === 0) return 2;
        if (ty.indexOf('pointer') === 0) { var pt = (e as PointerEvent).pointerType; return pt === 'touch' ? 2 : pt === 'pen' ? 3 : 1; }
        if (ty.indexOf('mouse') === 0 || ty === 'click' || ty === 'dblclick' || ty === 'auxclick' || ty === 'contextmenu' || ty === 'wheel') return 1;
        srcTs = -1;
        return 7;
    }
    /* the input's time when it is a valid stamp before at (else an invalidInputStamp, -1) */
    function srcAt(at: number) { if (srcTs < 0) return -1; if (srcTs > 0 && srcTs <= at) return srcTs; probs[2]++; return -1; }
    /* the open focus switch against an aim of c that was queued: the first one of the new player in control ends it */
    function fsCheck(c: LmNetSource, now: number) {
        if (focusNow() !== fsSeq) { fsSup++; fsAt = 0; return; }
        if (now - fsAt > AIM_MAX_AGE_MS) { fsExp++; fsAt = 0; return; }
        var mpe = window.multiboxPlayerEnabled;
        if (mpe ? c.player === true && c.number === mpe : c === window.legendmod) { put(AD + 4, now - fsAt); fsAt = 0; }
    }
    function cnt(a: Uint32Array, o: number, names: readonly string[]) { var r: Record<string, number> = {}; for (var i = 0; i < names.length; i++) r[names[i]!] = a[o + i]!; return r; }
    function actionsReport(): LmNetActionsReport {
        var kinds: Record<string, LmNetActionKind> = {}, macros: Record<string, Record<string, number>> = {}, i;
        for (i = 0; i < ACTK.length; i++) {
            var o = i * OUTC.length;
            kinds[ACTK[i]!] = { queued: actOut[o]!, practice: actOut[o + 1]!, refused: { noTarget: actOut[o + 2]!, cancelled: actOut[o + 3]!, socketClosed: actOut[o + 4]!, notAlive: actOut[o + 5]!, notReady: actOut[o + 6]!, sendRefused: actOut[o + 7]! },
                sources: cnt(actSrc, i * INS.length, INS), inputToEnqueue: row(ACT + i) };
        }
        for (i = 0; i < MACK.length; i++) macros[MACK[i]!] = cnt(macOut, i * MACW.length, MACW);
        var now = performance.now();
        return { kinds: kinds, dispatch: row(AD), call: row(AD + 1), macros: macros, macroStepLate: row(AD + 2),
            feed: { release: row(AD + 3), releases: frel[0]!, releasesHeldElsewhere: frel[1]!, releasesIdle: frel[2]!, missedRepeats: feedMiss },
            focus: { switches: fsN, toFirstAim: row(AD + 4), superseded: fsSup, expired: fsExp + (fsAt > 0 && now - fsAt > AIM_MAX_AGE_MS ? 1 : 0), pending: fsAt > 0 && now - fsAt <= AIM_MAX_AGE_MS, sources: cnt(fsSrc, 0, INS) },
            aim: { coalesced: aimCoal, discarded: aimDisc, unverified: aimUnv } };
    }
    function texUp() {
        var e = texEnd >= 0 ? texEnd : isOn() ? texNow() : -1;
        return since && texAt >= 0 && e >= 0 ? Math.max(0, e - texAt) : null;
    }
    /* the 50 ms loop probe (#225 PROF-11): a tick while the page is hidden (a throttled timer) is an
     * interruption, not lag; the first tick after one, a visibility change or a reset only sets the baseline */
    function onProbe() {
        var now = performance.now();
        /* #225 PROF-R13: the units' and tiles' exposure, one sample per probe */
        expose(now);
        if (hidden()) { loopInt++; probeAt = 0; return; }
        if (probeAt > 0) put(X + 3, now - probeAt - 50 > 0 ? now - probeAt - 50 : 0);
        probeAt = now;
    }
    /* the budget of class i (BHZ, then the FPS cap, then the configured refresh; 0: none now) */
    function budget(i: number) { return i < BHZ.length ? 1000 / BHZ[i] : i === BHZ.length ? lastIv : expHz > 0 ? 1000 / expHz : 0; }
    /* a submission interval iv and (cb >= 0) a callback's CPU against every class's budget */
    /* The dynamic budget rows describe the current setting epoch only; fixed refresh-class rows retain the entire capture. */
    function budgetReset(i: number): void { ivN[i] = 0; ivOver[i] = 0; cpuN[i] = 0; cpuOver[i] = 0; }
    function overBudget(iv: number, cb: number, cbAt = 0) {
        for (var i = 0; i < NB2; i++) {
            var b = budget(i);
            if (!(b > 0)) continue;
            var sinceBudget = i === BHZ.length ? capBudgetAt : i === BHZ.length + 1 ? refreshBudgetAt : 0;
            if (iv >= 0 && fgSubTs >= sinceBudget) { ivN[i]++; if (iv > b + Math.min(1, 0.15 * b)) ivOver[i]++; }
            if (cb >= 0 && cbAt >= sinceBudget) { cpuN[i]++; if (cb > b) cpuOver[i]++; }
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
    /* #225 3D: the local slot of c (0 P1: the main connection; 1..5: a unit's slotId 2..6; 6: P7 and on, #240), -1: none
     * (a spectator, a tile) */
    function slotOf(c: LmNetSource): number {
        if (c === window.legendmod) return 0;
        var s = c.player === true ? c.slotId : 0;
        return typeof s === 'number' && s >= 2 && s % 1 === 0 ? Math.min(s, NSL) - 1 : -1;
    }
    /* c is the player in control now (window.multiboxPlayerEnabled: a unit's number, none: the main connection) */
    function ctlOf(c: LmNetSource) { var m = window.multiboxPlayerEnabled; return m ? c.player === true && c.number === m : c === window.legendmod; }
    function genOf(c: LmNetSource) { return +((c === window.legendmod ? c._connectSeq : c.connectionGeneration) || 0); }
    /* slot s saw generation g: a change after its first one counts */
    function slGen(s: number, g: number) {
        var o = s * SLW;
        if (!sl[o + SLGS]) { sl[o + SLGS] = 1; sl[o + SLGN] = g; slGi[s] = 0; slGr[s * GN * GW] = g; }
        else if (sl[o + SLGN] !== g) {
            sl[o + SLG]++; sl[o + SLGN] = g;
            /* the next generation entry (the oldest of GN gives way) */
            var i = (slGi[s]! + 1) % GN, b = (s * GN + i) * GW;
            slGi[s] = i; slGr[b] = g; slGr[b + 1] = 0; slGr[b + 2] = 0; slGr[b + 3] = 0;
        }
    }
    /* the generation entry of slot s in use */
    function slGe(s: number) { return (s * GN + slGi[s]!) * GW; }
    /* the units and Full Map tiles in window.spects now (cU / cT) */
    function cntRead() {
        var sp = window.spects, u = 0, t = 0;
        if (sp) for (var i = 0; i < sp.length; i++) { var x = sp[i]; if (!x) continue; if (x.player === true) u++; else if (x.tile != null) t++; }
        cU = u; cT = t;
    }
    /* the exposure up to now (the counts of this sample for the time since the last one) */
    function expose(now: number) {
        cntRead();
        if (expAt > 0 && now > expAt) { expU += cU * (now - expAt); expT += cT * (now - expAt); }
        expAt = now;
    }
    /* lmCounters' value of counter k now (its resets by snapshotAndReset added back), -1: unavailable */
    function scNow(k: number) { var c = window.lmCounters; return c && typeof c.value === 'function' ? c.value(SCN[k]!) : -1; }
    function scRead(a: Float64Array) { for (var k = 0; k < SCN.length; k++) a[k] = scNow(k); }
    /* the counter k's change in this capture (to its stop; null: unavailable or no capture) */
    function scDelta(k: number) {
        var e = scE[k]! >= 0 ? scE[k]! : isOn() ? scNow(k) : -1;
        return since && scB[k]! >= 0 && e >= 0 ? Math.max(0, e - scB[k]!) : null;
    }
    /* #225 3D: the duplicate physical-cell estimate, made on demand (report(), never in a frame): over LM.cells (every
     * connection's players, viruses and ejected mass; food is reconciled apart and not counted) the copies whose
     * server id (_lmRawId: the id as its connection sent it; the main connection's id) another connection's copy has
     * too, beyond one copy per id (copies), and the copies the hide step hid as another's twin this frame (hidden,
     * _lmMbPosDup). The ids of one server are shared by its connections (agar.io): another protocol's per-connection
     * ids give copies 0, so the hide step's count is the cross-check. */
    function dupEstimate(): LmNetDupEstimate {
        var LMc = window.legendmod, cells = LMc ? LMc.cells : null, out: LmNetDupEstimate = { available: false, eligible: false, cells: 0, sources: 0, sharedIds: 0, copies: 0, hidden: 0, ratio: null,
            coverage: 'LM.cells now (players, viruses, ejected mass; no food); copies: same server id on 2 or more connections; hidden: the hide step\'s twins' }; // i18n-ok: developer report JSON
        if (!cells || !cells.length) return out;
        /* per server id its copies (one connection holds an id once: its cells are keyed by id and connection) */
        var by = new Map<number, number>(), src = new Map<number, number>(), i;
        for (i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (!c || c.removed) continue;
            var sp = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0, id = sp ? +(c._lmRawId || 0) : +c.id;
            out.cells++;
            if (c._lmMbPosDup) out.hidden++;
            src.set(sp, 1);
            if (id > 0) by.set(id, (by.get(id) || 0) + 1);
        }
        by.forEach(function (n) { if (n > 1) { out.sharedIds++; out.copies += n - 1; } });
        out.sources = src.size;
        out.available = true;
        /* PROF-R13 / 3D: copies by id mean something only where one server's ids are shared by its connections (agar.io)
         * and at least two connections are seen; elsewhere the hide step's twins are the estimate */
        out.eligible = out.sources >= 2 && (!LMc!.serverType || LMc!.serverType === 'agario');
        if (!out.eligible) out.coverage += '; ids not known to be shared here (or one connection): hidden is the estimate'; // i18n-ok: developer report JSON
        out.ratio = out.cells ? r3(out.copies / out.cells) : null;
        return out;
    }
    /* an estimate of no capture (idle: no live state in the report) */
    function dupEstimate0(): LmNetDupEstimate { return { available: false, eligible: false, cells: 0, sources: 0, sharedIds: 0, copies: 0, hidden: 0, ratio: null, coverage: 'no capture' }; } // i18n-ok: developer report JSON
    /* #225 3D: the Multibox and Full Map scale report (its definitions in the world README) */
    function scaleReport(dur: number, ep: 'live' | 'stop' | 'none'): LmNetScaleReport {
        var s = dur >= 1000 ? dur / 1000 : 0, slots: Record<string, LmNetSlotReport> = {}, uMs = 0, uN = 0, i, o;
        var ps = function (v: number) { return s ? r3(v / s) : null; };
        for (i = 0; i < NSL; i++) {
            o = i * SLW;
            var wa = row(WAGE + i);
            if (!sl[o + SLM] && !sl[o + SLAN] && !wa) continue;
            var cb = sl[o + SLC]!, ac = sl[o + SLAC]!, gens: LmNetSlotGeneration[] = [], ng = sl[o + SLGS] ? Math.min(GN, sl[o + SLG]! + 1) : 0;
            for (var gk = ng - 1; gk >= 0; gk--) {
                var gb = (i * GN + (slGi[i]! - gk + GN) % GN) * GW;
                gens.push({ generation: slGr[gb]!, messages: slGr[gb + 1]!, cbMs: r3(slGr[gb + 2]!), updates: slGr[gb + 3]! });
            }
            slots[SLOTS[i]!] = { byGeneration: gens, generationsDropped: sl[o + SLGS] ? Math.max(0, sl[o + SLG]! + 1 - GN) : 0, messages: sl[o + SLM]!, cbMs: r3(cb), activeMessages: sl[o + SLAM]!, activeCbMs: r3(ac), inactiveCbMs: r3(cb - ac), updates: sl[o + SLAN]!, applyMs: r3(sl[o + SLAP]!),
                bytes: sl[o + SLB]!, generations: sl[o + SLG]!, msPerSecond: ps(cb), activeMsPerSecond: ps(ac), inactiveMsPerSecond: ps(cb - ac),
                msPerMessage: sl[o + SLM] ? r3(cb / sl[o + SLM]!) : null, msPerUpdate: sl[o + SLAN] ? r3(sl[o + SLAP]! / sl[o + SLAN]!) : null, worldAge: wa };
            if (i > 0 && sl[o + SLM]) { uMs += cb; uN++; }
        }
        var wait: Record<string, LmNetRow | null> = {};
        for (i = 0; i < TKR.length; i++) { var w = row(TKW + i); if (w) wait[TKR[i]!] = w; }
        var hg = scDelta(1), ho = scDelta(0), min = s / 60;
        var tc = HS.a[(4 * 3) * AW + 1]!, tn = HS.a[(4 * 3 + 1) * AW]!, ta = HS.a[(4 * 3 + 1) * AW + 1]!;
        /* PROF-R13: the counts at the end (live now, or the stop's) and the exposure, never the live state of an idle or stopped capture */
        if (ep === 'live') expose(performance.now());
        var units = ep === 'none' ? null : ep === 'stop' ? cU1 : cU, tiles = ep === 'none' ? null : ep === 'stop' ? cT1 : cT;
        var eu = ep === 'none' ? null : r3(expU / 1000), et = ep === 'none' ? null : r3(expT / 1000);
        return {
            slots: slots, endpoint: ep,
            units: { now: units, start: ep === 'none' || cU0 < 0 ? null : cU0, measured: uN, exposureS: eu, cbMsPerSecond: ps(uMs), perUnitMsPerSecond: eu ? r3(uMs / eu) : null },
            tick: { run: row(TRUN), entry: row(TRUN + 1), wait: wait },
            handoffs: { handoffs: ho, gaps: hg, transferRefused: scDelta(2), perMinute: hg !== null && min ? r3(hg / min) : null, handoffsPerMinute: ho !== null && min ? r3(ho / min) : null },
            tileQueue: { tiles: tiles, tilesStart: ep === 'none' || cT0 < 0 ? null : cT0, exposureS: et, wait: row(X + 6), depth: row(X + 7), slice: row(X + 8), overdue: tqLate, shed: scDelta(3), renewals: scDelta(4), renewalsPerMinute: scDelta(4) !== null && min ? r3(scDelta(4)! / min) : null,
                cbMsPerSecond: ps(tc), perTileMsPerSecond: et ? r3(tc / et) : null, msPerUpdate: tn ? r3(ta / tn) : null, updatesPerSecond: ps(tn) },
            aimDeferred: scDelta(6),
            duplicates: ep === 'none' ? dupEstimate0() : dupEstimate()
        };
    }
    /* #225 3E: the connection milestones of this capture from the user timing marks the page already makes (ws-lifecycle.js
     * _lmNetDiagStart and its readers: lm:connection-open, lm:first-world-update, lm:first-world-frame, lm:play-allowed), each
     * after its connection's open in ms; the last 8 connections; made on demand only */
    function milestones(): LmNetMilestone[] | null {
        var pf = typeof performance !== 'undefined' ? performance as Performance : null;
        if (!pf || typeof pf.getEntriesByType !== 'function') return null;
        var ms = pf.getEntriesByType('mark'), out: LmNetMilestone[] = [], cur: LmNetMilestone | null = null, at = 0;
        for (var i = 0; i < ms.length; i++) {
            var m = ms[i]!, t = m.startTime;
            /* PROF-R13: only the marks of the capture (a stopped one ends at its stop) */
            if (t < since || (stopAt && t > stopAt)) continue;
            if (m.name === 'lm:connection-open') { cur = { firstWorldUpdateMs: null, firstWorldFrameMs: null, playAllowedMs: null }; at = t; out.push(cur); if (out.length > 8) out.shift(); }
            else if (!cur) continue;
            else if (m.name === 'lm:first-world-update' && cur.firstWorldUpdateMs === null) cur.firstWorldUpdateMs = r3(t - at);
            else if (m.name === 'lm:first-world-frame' && cur.firstWorldFrameMs === null) cur.firstWorldFrameMs = r3(t - at);
            else if (m.name === 'lm:play-allowed' && cur.playAllowedMs === null) cur.playAllowedMs = r3(t - at);
        }
        return out;
    }
    /* #225 3E: the transport report (its definitions in the world README) */
    function transportReport(dur: number, ep: 'live' | 'stop' | 'none'): LmNetTransportReport {
        var s = dur >= 1000 ? dur / 1000 : 0, scopes: Record<string, LmNetTransportScope> = {}, r;
        var ps = function (v: number) { return s ? Math.round(v / s) : null; };
        for (r = 0; r < ROLES.length; r++) {
            if (!recv[r] && !bytes[r] && !bOut[r] && !HS.a[(OB + r) * AW]) continue;
            var ob = row(OB + r);
            scopes[ROLES[r]!] = { messages: recv[r]!, bytesIn: bytes[r]!, bytesOut: bOut[r]!, bytesInPerSecond: ps(bytes[r]!), bytesOutPerSecond: ps(bOut[r]!),
                receiptInterval: row(RX + r), acceptedInterval: r === 0 ? row(CGAP) : row(r * 3 + 2),
                backpressure: { peakKiB: ob ? ob.max : null, runsOver: obOver[r]!, episodes: row(BPD + r), open: bpOpen[r]! },
                rtt: r === 0 ? { verified: row(RTT), variation: row(RTV), approximate: rtApprox, source: 'native ping / pong (the pong names its ping)' } : null };
        }
        var relays: Record<string, LmNetRelayScope> = {};
        for (r = 0; r < RLK.length; r++) {
            if (!rlN[r] && !rlClose[r]) continue;
            relays[RLK[r]!] = { messages: rlN[r]!, bytesIn: rlB[r]!, bytesInPerSecond: ps(rlB[r]!), receiptInterval: row(RLG + r), closes: rlClose[r]!, recovery: row(RLR + r), down: rlDown[r]! > 0,
                rtt: r === 1 ? { verified: row(RTT + 1), variation: row(RTV + 1), source: 'keepalive 246 / 247 (every 25 s; its id matched)' } : null };
        }
        /* PROF-R13: the endpoint state only of a capture (idle: none) */
        var ws = ep === 'none' ? null : window.ogarioWS, rs = null;
        try { rs = ws && typeof ws.getRelayState === 'function' ? ws.getRelayState() : null; } catch (e) { rs = null; }
        var cs = null;
        try { cs = ep !== 'none' && typeof window.lmConnState === 'function' ? window.lmConnState() : null; } catch (e) { cs = null; }
        return {
            scopes: scopes,
            relay: { sockets: relays, bytesOut: rlOut, bytesOutPerSecond: ps(rlOut), mode: rs ? rs.mode : null, transportOpen: rs ? !!rs.transportOpen : null, protoReady: rs ? !!rs.protoReady : null, roomRegistered: rs ? !!rs.roomRegistered : null },
            voice: { samples: vN, noSample: vNo, jitter: row(VJ), rtt: row(VR), jitterBufferDelay: row(VB), packetsLost: vLost, packetsReceived: vRecv,
                lossRatio: vLost + vRecv > 0 ? r3(vLost / (vLost + vRecv)) : null, source: 'voice-room.js speaking poll (its getStats pass; no other call)' },
            connection: { state: cs ? cs.state : null, interruptions: cst[0]!, intentional: cst[1]!, recovered: cst[2]!, gaveUp: cst[3]!, connects: cst[4]!, down: cDown > 0,
                recovery: row(CREC), connectToOpen: row(COPEN) },
            milestones: ep === 'none' ? null : milestones(), endpoint: ep
        };
    }
    /* #225 3B: the freeze recorder (opt-in: freeze.start(), never with the HUD or the developer mode). While on, the
     * role timing's own hooks (they run only while a capture is on) also write, with no allocation, into two fixed
     * rings: per frame callback (FR) its RAF time, entry, foreground interval, CPU (-1: skipped), kind (0 drawn,
     * 1 FPS-limit skip, 2 Replay hold, 3 failed), the texture uploads in it and its exclusive scopes (EXC); and per
     * event (ER) its kind (EVK), start, duration and one number (a queue depth, the input's dispatch delay, KiB).
     * A visible RAF interval of triggerMs or more (or mark()) opens an incident from preMs before the stall to
     * postMs after it; one one-shot timer seals it (a copy of its slice of both rings); a stall inside an open
     * incident joins it. At most maxIncidents are kept (then the smallest stall gives way, or the new one is
     * dropped). The analysis (overlaps with the stall, merged spans, the largest observed contributor, the
     * unattributed interval and the confidence) is made on demand, by report() or export(), never in a frame.
     * Numbers only: no packet bodies, chat, coordinates, nicks, addresses or ids; times relative to the stall. */
    var FR = 2048, ER = 8192, FC = 4 + EXN;
    var EVK = ['cb.main', 'cb.unitCtl', 'cb.unit', 'cb.spect', 'cb.tile', 'apply.main', 'apply.unitCtl', 'apply.unit', 'apply.spect', 'apply.tile',
        'commit', 'tick', 'tileQueue', 'input', 'longTask', 'visibility', 'outBuffered', 'captcha', 'action', 'mark'];
    /* fzOwn: the recorder started the capture it runs in (#225 PROF-R15: any other start takes the capture over); fzStarting: that start */
    var fzStarting = false, fzOn = false, fzOwn = false, fzTrig = 250, fzMax = 4, fzPre = 5000, fzPost = 2000, fzTmr = 0, fzDrop = 0, fzRuns = 0;
    var frT: Float64Array | null = null, frIn: Float64Array | null = null, frD: Float32Array | null = null, frH = 0, frW = 0;
    var evT: Float64Array | null = null, evV: Float32Array | null = null, evW: Float32Array | null = null, evK: Uint8Array | null = null, evH = 0, evW2 = 0;
    /* this callback's RAF time and foreground interval (-1: none), a failure in it, lmCounters' uploads at its start */
    var cuTs = 0, cuGap = -1, cuFail = false, cuTex = -1;
    /* the open incident: its stall [pS0, pS1], window [pFrom, pUntil], stalls in it, by hand */
    var pOn = false, pS0 = 0, pS1 = 0, pFrom = 0, pUntil = 0, pN = 0, pMan = false;
    var incs: LmFreezeIncident[] = [], ltObs: PerformanceObserver | null = null, ltSup = false;
    var loafObs: PerformanceObserver | null = null, loafSup = false;
    type LoafRec = { t0: number; t1: number; scripts: LmDiagLoafScript[] };
    var LOAF_MAX = 32, loafRing: (LoafRec | undefined)[] = new Array(LOAF_MAX), loafHead = 0, loafCount = 0;
    var loafListener: ((info: LoafRec) => void) | null = null;
    var LOAF_HOSTS: readonly LmDiagHostClass[] = ['first-party', 'jsdelivr', 'github', 'cloudflare', 'google', 'facebook', 'discord', 'imgur', 'skin-host', 'external', 'inline', 'extension', 'unknown'];
    function sanitizeLoafSrc(rawUrl: unknown): { src: string; hostClass: LmDiagHostClass } {
        var u = String(rawUrl || '').trim();
        if (!u) return { src: 'inline', hostClass: 'inline' };
        var hc: LmDiagHostClass = 'external';
        try {
            if (typeof window.lmDiag === 'object' && window.lmDiag && typeof window.lmDiag.hostClass === 'function') {
                var rawHc = window.lmDiag.hostClass(u) as LmDiagHostClass;
                hc = LOAF_HOSTS.indexOf(rawHc) >= 0 ? rawHc : 'external';
            }
            else if (/^chrome-extension:|^moz-extension:|^safari-web-extension:/i.test(u)) hc = 'extension';
            else if (/legendmod\.ml|jimboy3100\.github\.io/i.test(u)) hc = 'first-party';
        } catch (e) { }
        var curHost = '';
        try { curHost = typeof location !== 'undefined' && location.host ? String(location.host).toLowerCase() : ''; } catch (e) { }
        var m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)([^?#]*)/i.exec(u);
        var host = m ? String(m[1] || '').toLowerCase() : '';
        var path = m ? String(m[2] || '') : u.replace(/[?#].*$/, '');
        var isFirst = hc === 'first-party' || (curHost && host === curHost) || (!m && !/^[a-z][a-z0-9+.-]*:/i.test(u));
        if (isFirst) {
            var clean = path.replace(/^\/+/, '').slice(0, 96);
            if (/^[a-zA-Z0-9._\/-]{1,96}$/.test(clean)) return { src: clean, hostClass: 'first-party' };
            return { src: 'first-party', hostClass: 'first-party' };
        }
        return { src: hc, hostClass: hc };
    }
    function sanitizeLoafType(rawType: unknown): LmDiagLoafInvokerType {
        var s = String(rawType || '');
        if (s === 'classic-script' || s === 'module-script' || s === 'event-listener' || s === 'user-callback' || s === 'resolve-promise' || s === 'reject-promise' || s === 'layout-only') return s;
        return 'other';
    }
    function sanitizeLoafInvoker(rawInvoker: unknown, invokerType: LmDiagLoafInvokerType): string | undefined {
        if (invokerType === 'classic-script' || invokerType === 'module-script' || invokerType === 'layout-only') return undefined;
        var s = typeof rawInvoker === 'string' ? rawInvoker.trim() : '';
        if (!s || s.indexOf('://') >= 0) return undefined;
        s = s.replace(/\[[^\]]*\]/g, '').replace(/#[^.\s:]+/g, '').replace(/\s+/g, '');
        return /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(s) ? s : undefined;
    }
    function loafRemember(entries: PerformanceEntry[]) {
        if (!fzOn && !diagScopeOn) return;
        for (var i = 0; i < entries.length; i++) {
            var e = entries[i] as unknown as {
                startTime?: number; duration?: number; renderStart?: number; styleAndLayoutStart?: number;
                scripts?: Array<{ startTime?: number; executionStart?: number; duration?: number; forcedStyleAndLayoutDuration?: number; invokerType?: string; invoker?: string; sourceURL?: string; sourceFunctionName?: string; sourceCharPosition?: number }>;
            };
            var st = e && e.startTime, dur = e && e.duration;
            if (typeof st !== 'number' || !Number.isFinite(st) || typeof dur !== 'number' || !Number.isFinite(dur) || dur < 50 || st < ltSince) continue;
            var rawScripts = Array.isArray(e.scripts) ? e.scripts.slice() : [];
            rawScripts.sort(function (a, b) { return (Number(b && b.duration) || 0) - (Number(a && a.duration) || 0); });
            var cleanScripts: LmDiagLoafScript[] = [];
            for (var si = 0; si < rawScripts.length && cleanScripts.length < 3; si++) {
                var sc = rawScripts[si];
                if (!sc) continue;
                var sdur = Number(sc.duration) || 0;
                if (!(sdur > 0)) continue;
                var sSrc = sanitizeLoafSrc(sc.sourceURL);
                var sType = sanitizeLoafType(sc.invokerType);
                var item: LmDiagLoafScript = { src: sSrc.src, hostClass: sSrc.hostClass, invokerType: sType, ms: r3(Math.min(300000, sdur)) };
                var sInv = sanitizeLoafInvoker(sc.invoker, sType);
                if (sInv) item.invoker = sInv;
                var sfn = typeof sc.sourceFunctionName === 'string' ? sc.sourceFunctionName.trim() : '';
                if (/^[A-Za-z_$][A-Za-z0-9_$.]{0,48}$/.test(sfn)) item.fn = sfn;
                if (typeof sc.sourceCharPosition === 'number' && Number.isInteger(sc.sourceCharPosition) && sc.sourceCharPosition >= 0 && sc.sourceCharPosition <= 100000000) item.pos = sc.sourceCharPosition;
                var sLay = Number(sc.forcedStyleAndLayoutDuration) || 0;
                if (sLay > 0) item.styleMs = r3(Math.min(300000, sLay));
                cleanScripts.push(item);
            }
            var layoutEnd = st + dur;
            var layStart = typeof e.styleAndLayoutStart === 'number' && e.styleAndLayoutStart > 0 ? e.styleAndLayoutStart : (typeof e.renderStart === 'number' && e.renderStart > 0 ? e.renderStart : 0);
            var layMs = layStart > 0 && layoutEnd > layStart ? layoutEnd - layStart : 0;
            if (layMs >= 20) {
                cleanScripts.push({ src: 'browser-render', hostClass: 'unknown', invokerType: 'layout-only', ms: r3(Math.min(300000, layMs)), styleMs: r3(Math.min(300000, layMs)) });
                cleanScripts.sort(function (a, b) { return b.ms - a.ms; });
                if (cleanScripts.length > 3) cleanScripts.length = 3;
            }
            if (!cleanScripts.length) continue;
            var rec: LoafRec = { t0: st, t1: st + dur, scripts: cleanScripts };
            loafRing[loafHead] = rec;
            loafHead = (loafHead + 1) % LOAF_MAX;
            loafCount = Math.min(LOAF_MAX, loafCount + 1);
            if (loafListener) { try { loafListener(rec); } catch (eHook) { } }
        }
    }
    function loafDrain() {
        if (!loafObs) return;
        try { loafRemember(loafObs.takeRecords()); } catch (e) { }
    }
    function loafForRange(a: number, b: number): LmDiagLoafScript[] {
        var out: LmDiagLoafScript[] = [];
        for (var j = 0; j < loafCount; j++) {
            var idx = (loafHead - loafCount + j + LOAF_MAX) % LOAF_MAX;
            var rec = loafRing[idx];
            if (!rec || !(ov(rec.t0, rec.t1, a, b) > 0)) continue;
            for (var k = 0; k < rec.scripts.length; k++) out.push(rec.scripts[k]!);
        }
        if (!out.length) return out;
        out.sort(function (x, y) { return y.ms - x.ms; });
        return out.slice(0, 3);
    }
    /* Long Tasks are observable without a CPU sampler. Keep a bounded history for
     * automatic world-stall summaries as well as manual recordings. */
    var LT_MAX = 128, ltHead = 0, ltCount = 0, ltSince = 0, ltDroppedUntil = 0;
    var ltTimes = new Float64Array(LT_MAX), ltDurations = new Float64Array(LT_MAX);
    function ltRemember(entries: PerformanceEntry[]) {
        if (!fzOn && !diagScopeOn) return;
        for (var i = 0; i < entries.length; i++) {
            var e = entries[i]!;
            if (!Number.isFinite(e.startTime) || !Number.isFinite(e.duration) || e.duration < 50 || e.startTime < ltSince) continue;
            if (ltCount === LT_MAX) ltDroppedUntil = Math.max(ltDroppedUntil, ltTimes[ltHead]! + ltDurations[ltHead]!);
            ltTimes[ltHead] = e.startTime; ltDurations[ltHead] = e.duration;
            ltHead = (ltHead + 1) % LT_MAX; ltCount = Math.min(LT_MAX, ltCount + 1);
            if (fzOn && e.startTime >= fzSince) ev(14, e.startTime, e.duration, 0);
        }
    }
    function ltDrain() {
        if (!ltObs) return;
        try { ltRemember(ltObs.takeRecords()); } catch (e) { }
    }
    function ltIntervals(a: number, b: number, out: number[][]) {
        for (var j = 0; j < ltCount; j++) {
            var i = (ltHead - ltCount + j + LT_MAX) % LT_MAX;
            var t = ltTimes[i]!, end = t + ltDurations[i]!;
            if (ov(t, end, a, b) > 0) out.push([Math.max(t, a), Math.min(end, b)]);
        }
    }
    function intervalUnion(iv: number[][]): number {
        iv.sort(function (p, q) { return p[0]! - q[0]!; });
        var measured = 0, ce = -Infinity;
        for (var i = 0; i < iv.length; i++) {
            var p0 = iv[i]![0]!, p1 = iv[i]![1]!;
            if (p0 > ce) { measured += p1 - p0; ce = p1; } else if (p1 > ce) { measured += p1 - ce; ce = p1; }
        }
        return measured;
    }
    /* #264 DCE-22: opt-in bounded synchronous slow-scope ring (zero allocation when freeze recorder is off) */
    var FZ_STAGES = [
        'ws-receive.ts:onMessage', 'ws-receive.ts:worldApply', 'render-2d-overlays.ts:rafCallback',
        'render-frame.ts:renderFrame', 'render-frame.ts:prepareScene', 'render-frame.ts:cellScene',
        'render-2d-overlays.ts:overlays', 'render-2d-overlays.ts:pixiSubmit', 'render-2d-overlays.ts:afterFrame',
        'unit-socket.ts:unitReceive', 'spect.ts:tileQueueSlice', 'net-tick.ts:unitTick',
        'world-init.ts:inputTick', 'render-2d-overlays.ts:minimap',
        'phase:move', 'phase:camera', 'phase:cursor', 'phase:sort', 'phase:hide', 'phase:dl', 'phase:compare', 'phase:chat', 'phase:step',
        'render-frame.ts:grid', 'render-frame.ts:physics', 'ws-packet-guard.ts:handlePacket',
        'render-frame.ts:background', 'render-frame.ts:mapLines',
        'render-pixi-cells.ts:pack', 'render-pixi-cells.ts:textPass',
        'render-frame.ts:cellDraw2d', 'render-frame.ts:overCells',
        'render-pixi-text.ts:textBegin', 'render-pixi-label-atlas.ts:textMarks',
        'render-pixi-label-atlas.ts:textRaster', 'render-pixi-label-atlas.ts:textUpload',
        'render-pixi-init.ts:presentPrep', 'render-pixi-init.ts:presentBridge',
        'render-pixi-init.ts:pixiStageRender',
        'proto-arena.ts:decompress', 'packet-dispatcher.ts:op102',
        'render-frame.ts:sectors', 'render-frame.ts:borders',
        'render-pixi-world.ts:gridDraw', 'render-pixi-init.ts:bridgeSync', 'render-frame-layers.ts:pixiOverlay',
        'render-scene-gate.ts:canScene', 'render-pixi-cells.ts:cellEffects',
        'render-pixi-init.ts:pixiTick', 'render-pixi-fx.ts:ghostMask',
        'render-pixi-text.ts:textMesh', 'render-pixi-cells.ts:ordSlot',
        'render-pixi-gl.ts:textRawReset', 'render-pixi-cell-pack.ts:packSkin',
        'render-pixi-cell-pack.ts:packGeom', 'render-pixi-skin-gpu.ts:skinUploadTick',
        'render-frame.ts:underCells', 'render-frame.ts:removedCompact',
        'packet-dispatcher.ts:opLb', 'packet-dispatcher.ts:opOther',
        'render-2d-borders-food.ts:drawFood', 'render-frame.ts:removedCells',
        'packet-dispatcher.ts:recCheck'
    ];
    var SC_MAX = 8192, SC_STK = 16;
    var scT0: Float64Array | null = null, scT1: Float64Array | null = null, scEx: Float32Array | null = null;
    var scId: Uint16Array | null = null, scPar: Int16Array | null = null, scRole: Uint8Array | null = null, scFail: Uint8Array | null = null;
    var scH = 0, scW = 0, scDepth = 0, scDroppedUntil = 0;
    var diagScopeOn = false, diagSince = 0, fzSince = 0;
    var scFrames: (string | undefined)[] = new Array(SC_MAX);
    var scFrameAt = new Float64Array(64 * ROLES.length);
    function scEnsure() {
        if (!scT0) { scT0 = new Float64Array(SC_MAX); scT1 = new Float64Array(SC_MAX); scEx = new Float32Array(SC_MAX); scId = new Uint16Array(SC_MAX); scPar = new Int16Array(SC_MAX); scRole = new Uint8Array(SC_MAX); scFail = new Uint8Array(SC_MAX); }
    }
    function scReset() { scH = 0; scW = 0; scDepth = 0; scDroppedUntil = 0; scFrames.fill(undefined); scFrameAt.fill(0); scLastExplicitStart.fill(0); scLastExplicitEnd.fill(0); }
    /* Active scopes are not ring slots: a long parent can outlive a full ring of children. Tokens are opaque across resets. */
    var scTokens = new Float64Array(SC_STK), scStarts = new Float64Array(SC_STK), scStages = new Uint16Array(SC_STK), scRoles = new Uint8Array(SC_STK), scChildMs = new Float64Array(SC_STK), scTokenSeq = 0;
    /* Legacy durations overlap explicit scopes in manual mode. Remember only the most recent explicit interval per stage/role, without scanning on the hot path. */
    var scLastExplicitStart = new Float64Array(FZ_STAGES.length * ROLES.length), scLastExplicitEnd = new Float64Array(FZ_STAGES.length * ROLES.length);
    function scAdvance(idx: number): void {
        scH = idx + 1 === SC_MAX ? 0 : idx + 1; scW++;
    }
    function scBeforeWrite(idx: number): void {
        if (scW >= SC_MAX && scT1) scDroppedUntil = Math.max(scDroppedUntil, scT1[idx]!);
    }
    function scRecDur(stageId: number, t0: number, t1: number, roleId?: number, parentStageId?: number, failed?: boolean): void {
        if (!fzOn || !scT0 || !scT1 || !scEx || !scId || !scPar || !scRole || !scFail) return;
        if (!(stageId >= 0 && stageId < FZ_STAGES.length) || !(t1 >= t0)) return;
        var r = roleId !== undefined && roleId >= 0 && roleId < ROLES.length ? roleId : 0;
        /* An active explicit measurement already owns this stage. Its final interval will be recorded on leave. */
        for (var d = scDepth - 1; d >= 0; d--) if (scStages[d] === stageId && scRoles[d] === r && scStarts[d]! <= t1) return;
        var key = stageId * ROLES.length + r;
        if (ov(t0, t1, scLastExplicitStart[key]!, scLastExplicitEnd[key]!) > 0) return;
        var idx = scH; scBeforeWrite(idx);
        scFrames[idx] = undefined;
        /* Legacy inclusive duration does not establish exclusive execution. Retain occupancy, not invented exclusivity. */
        scT0[idx] = t0; scT1[idx] = t1; scEx[idx] = 0;
        scId[idx] = stageId; scPar[idx] = parentStageId !== undefined ? parentStageId : -1;
        scRole[idx] = roleId !== undefined && roleId >= 0 && roleId < ROLES.length ? roleId : 0;
        scFail[idx] = failed ? 1 : 0;
        scAdvance(idx);
    }
    function scEnter(stageId: number, roleId?: number): number {
        if ((!fzOn && (!diagScopeOn || hidden())) || !scT0 || scDepth >= SC_STK || !(stageId >= 0 && stageId < FZ_STAGES.length)) return 0;
        var depth = scDepth++;
        scStarts[depth] = performance.now(); scStages[depth] = stageId;
        scRoles[depth] = roleId !== undefined && roleId >= 0 && roleId < ROLES.length ? roleId : 0;
        scChildMs[depth] = 0;
        return scTokens[depth] = ++scTokenSeq;
    }
    function scLeave(tok: number, failed?: boolean): void {
        if (!tok || !scDepth || tok !== scTokens[scDepth - 1] || !scT0 || !scT1 || !scEx || !scId || !scPar || !scRole || !scFail) return;
        var now = performance.now(), depth = --scDepth, idx = scH, start = scStarts[depth]!, stage = scStages[depth]!, role = scRoles[depth]!;
        var dur = Math.max(0, now - start);
        scBeforeWrite(idx);
        var key = stage * ROLES.length + role;
        if (fzOn) { scLastExplicitStart[key] = start; scLastExplicitEnd[key] = now; }
        scFrames[idx] = undefined;
        scT0[idx] = start; scT1[idx] = now;
        scEx[idx] = Math.max(0, dur - scChildMs[depth]!);
        scId[idx] = stage; scPar[idx] = depth > 0 ? scStages[depth - 1]! : -1;
        scRole[idx] = role; scFail[idx] = failed ? 1 : 0;
        if (depth > 0) scChildMs[depth - 1]! += dur;
        scAdvance(idx);
        /* Capture a measurement-site frame only for slow completed scopes. */
        if (diagScopeOn && start >= diagSince && dur >= 50) {
            if (!scFrameAt[key] || now - scFrameAt[key]! >= 1000) {
                scFrameAt[key] = now;
                try { var d = window.lmDiag; if (d && d.scopeFrame) scFrames[idx] = d.scopeFrame() || undefined; } catch (e) { }
            }
        }
    }
    /* A sealed manual incident owns its bounded scope snapshot. Analyze on demand, never against a later run's ring. */
    type ScSnapshot = { t0: Float64Array; t1: Float64Array; ex: Float32Array; id: Uint16Array; par: Int16Array; role: Uint8Array; fail: Uint8Array; frames: (string | undefined)[]; h: number; w: number; droppedUntil: number; ltSupported: boolean };
    var sealedScopes = new WeakMap<LmFreezeIncident, ScSnapshot>();
    function scSeal(inc: LmFreezeIncident): void {
        if (!scT0 || !scT1 || !scEx || !scId || !scPar || !scRole || !scFail) return;
        sealedScopes.set(inc, { t0: scT0.slice(), t1: scT1.slice(), ex: scEx.slice(), id: scId.slice(), par: scPar.slice(), role: scRole.slice(), fail: scFail.slice(), frames: scFrames.slice(), h: scH, w: scW, droppedUntil: scDroppedUntil, ltSupported: ltSup });
    }
    function scAnalyzeRange(a: number, b: number, outCat: Record<string, number>, outIv: number[][], snap?: ScSnapshot): LmFreezeScopeStat[] {
        var t0s = snap ? snap.t0 : scT0, t1s = snap ? snap.t1 : scT1, exs = snap ? snap.ex : scEx, ids = snap ? snap.id : scId, pars = snap ? snap.par : scPar, roles = snap ? snap.role : scRole, fails = snap ? snap.fail : scFail, frames = snap ? snap.frames : scFrames;
        var w = snap ? snap.w : scW, h = snap ? snap.h : scH;
        if (!t0s || !t1s || !exs || !ids || !pars || !roles || !fails || !(w > 0)) return [];
        var m = w < SC_MAX ? w : SC_MAX, i = w < SC_MAX ? 0 : h;
        var byStage: Record<number, { stageId: number; roleId: number; spans: number[][]; ex: number; par: number; fail: boolean; frame?: string; frameMs?: number }> = {};
        for (var k = 0; k < m; k++, i = i + 1 === SC_MAX ? 0 : i + 1) {
            var t0 = t0s[i]!, t1 = t1s[i]!;
            if (t1 < a || t0 > b) continue;
            var overlap = ov(t0, t1, a, b);
            if (!(overlap > 0)) continue;
            var sid = ids[i]!, dur = t1 - t0;
            /* Child placement outside the requested interval is unknown. Use a conservative lower bound, not a proportional guess. */
            var exOverlap = Math.min(overlap, Math.max(0, (exs[i]! || 0) - (dur - overlap)));
            var interval = [Math.max(t0, a), Math.min(t1, b)];
            outIv.push(interval);
            var stageRole = sid * ROLES.length + roles[i]!;
            var agg = byStage[stageRole];
            if (!agg) {
                agg = byStage[stageRole] = { stageId: sid, roleId: roles[i]!, spans: [], ex: 0, par: pars[i]!, fail: false };
            } else if (agg.par !== pars[i]) agg.par = -1;
            var measurementFrame = frames[i];
            if (measurementFrame && overlap > (agg.frameMs || 0)) { agg.frame = measurementFrame; agg.frameMs = overlap; }
            agg.spans.push(interval);
            agg.ex += exOverlap;
            if (fails[i]) agg.fail = true;
        }
        var list: LmFreezeScopeStat[] = [];
        for (var sk in byStage) {
            if (!Object.prototype.hasOwnProperty.call(byStage, sk)) continue;
            var g = byStage[sk]!;
            /* Reentrant/nested samples of the same stage and role share elapsed time. Count the union, not the sum of inclusive durations. */
            var covered = Math.min(300000, intervalUnion(g.spans)), exclusive = Math.min(covered, g.ex, 300000);
            var name = FZ_STAGES[g.stageId] || ('stage-' + g.stageId);
            outCat['scope.' + name] = Math.min(300000, (outCat['scope.' + name] || 0) + exclusive);
            var item: LmFreezeScopeStat = {
                stage: FZ_STAGES[g.stageId] || ('stage-' + g.stageId),
                stageId: g.stageId,
                role: ROLES[g.roleId] || 'main',
                inclusiveMs: r3(covered),
                exclusiveMs: r3(exclusive),
                overlapMs: r3(covered)
            };
            if (g.par >= 0 && g.par !== g.stageId && FZ_STAGES[g.par]) item.parentStage = FZ_STAGES[g.par]!;
            if (g.fail) item.failed = true;
            if (g.frame) item.measurementFrame = g.frame;
            list.push(item);
        }
        list.sort(function (x, y) { return y.exclusiveMs - x.exclusiveMs || y.overlapMs - x.overlapMs; });
        return list.slice(0, 5);
    }
    function texV() { var c = window.lmCounters; return c && typeof c.value === 'function' ? c.value('textureUploads') : -1; }
    /* an event of kind k from t0 for d ms with the number w (only while the recorder is on) */
    function ev(k: number, t0: number, d: number, w: number) {
        if (!evT || !evV || !evW || !evK) return;
        var i = evH;
        evT[i] = t0; evV[i] = d; evW[i] = w; evK[i] = k;
        evH = i + 1 === ER ? 0 : i + 1;
        evW2++;
    }
    /* the frame callback that entered at t0 ends (cpu -1: skipped, its kind) */
    function frRec(t0: number, cpu: number, kind: number) {
        if (!frT || !frIn || !frD) return;
        var i = frH, o = i * FC, tx = cuTex >= 0 ? texV() - cuTex : 0;
        frT[i] = cuTs; frIn[i] = t0; frD[o] = cuGap; frD[o + 1] = cpu; frD[o + 2] = cuFail ? 3 : kind; frD[o + 3] = tx > 0 ? tx : 0;
        for (var k = 0; k < EXN; k++) frD[o + 4 + k] = cpu >= 0 ? exA[k] : 0;
        frH = i + 1 === FR ? 0 : i + 1;
        frW++;
    }
    function fzDisarm() { if (fzTmr && typeof window.clearTimeout === 'function') window.clearTimeout(fzTmr); fzTmr = 0; }
    function fzArm(d: number) {
        fzDisarm();
        if (typeof window.setTimeout === 'function') fzTmr = window.setTimeout(function () { fzTmr = 0; try { fzDue(); } catch (e) { } }, Math.max(0, d));
    }
    /* the open incident past its window is sealed (the timer, report(), export(), stop) */
    function fzDue() { if (pOn && performance.now() >= pUntil) fzSeal(false); }
    /* a stall [s0, s1] (manual: a mark with its window [from, until]) */
    function fzTrigger(s0: number, s1: number, manual: boolean, from: number, until: number) {
        if (pOn) {
            if (s0 <= pUntil && !manual && !pMan) {
                pN++;
                if (s1 - s0 > pS1 - pS0) { pS0 = s0; pS1 = s1; }
                /* the window grows with a later stall, to at most 5 s past the default span */
                if (s1 + fzPost > pUntil && s1 + fzPost - pFrom <= fzPre + fzPost + 5000) { pUntil = s1 + fzPost; fzArm(pUntil - performance.now()); }
                return;
            }
            fzSeal(true);
        }
        pOn = true; pS0 = s0; pS1 = s1; pFrom = from; pUntil = until; pN = 1; pMan = manual;
        fzArm(pUntil - performance.now());
    }
    /* the entries of a ring of n (head h, w written) whose time t (and duration d) meet [a, b]: its indexes, oldest first */
    function slice(T: Float64Array, D: Float32Array | null, n: number, h: number, w: number, a: number, b: number, out: number[]) {
        var m = w < n ? w : n, i = w < n ? 0 : h;
        for (var k = 0; k < m; k++, i = i + 1 === n ? 0 : i + 1) {
            var t = T[i], e = D ? t + Math.max(0, D[i]) : t;
            if (e >= a && t <= b) out.push(i);
        }
        /* the oldest entry kept starts after a: the window's start was overwritten */
        return w > n && T[h] > a;
    }
    function fzSeal(partial: boolean) {
        if (!pOn) return;
        ltDrain();
        pOn = false; fzDisarm();
        if (!frT || !frIn || !frD || !evT || !evV || !evW || !evK) return;
        var fi: number[] = [], ei: number[] = [], j, k;
        var trF = slice(frT, null, FR, frH, frW, pFrom, pUntil, fi), trE = slice(evT, evV, ER, evH, evW2, pFrom, pUntil, ei);
        var fT = new Float64Array(fi.length), fIn = new Float64Array(fi.length), fD = new Float32Array(fi.length * FC);
        for (j = 0; j < fi.length; j++) { var x = fi[j]!; fT[j] = frT[x]; fIn[j] = frIn[x]; for (k = 0; k < FC; k++) fD[j * FC + k] = frD[x * FC + k]; }
        var eT = new Float64Array(ei.length), eV = new Float32Array(ei.length), eW = new Float32Array(ei.length), eK = new Uint8Array(ei.length);
        for (j = 0; j < ei.length; j++) { var y = ei[j]!; eT[j] = evT[y]; eV[j] = evV[y]; eW[j] = evW[y]; eK[j] = evK[y]; }
        var P = window.clientProfiler, cx: LmProfileContext | null = null;
        try { cx = P && P.capture && typeof P.capture.context === 'function' ? P.capture.context() : null; } catch (e) { cx = null; }
        var inc: LmFreezeIncident = { run: fzRuns, manual: pMan, s0: pS0, s1: pS1, from: pFrom, until: pUntil, stalls: pN, partial: partial, truncFrames: trF, truncEvents: trE,
            context: cx, fT: fT, fIn: fIn, fD: fD, eT: eT, eV: eV, eW: eW, eK: eK, analysis: null };
        if (incs.length < fzMax) { scSeal(inc); incs.push(inc); return; }
        /* full: the smallest stall gives way to a larger one */
        var lo = 0;
        for (j = 1; j < incs.length; j++) if (incs[j]!.s1 - incs[j]!.s0 < incs[lo]!.s1 - incs[lo]!.s0) lo = j;
        if (inc.s1 - inc.s0 > incs[lo]!.s1 - incs[lo]!.s0) { scSeal(inc); incs[lo] = inc; }
        fzDrop++;
    }
    function ov(a: number, b: number, s0: number, s1: number) { var x = Math.max(a, s0), y = Math.min(b, s1); return y > x ? y - x : 0; }
    /* the top-level span kinds (their own tasks: never inside a frame callback or another one) and their contributor name */
    function evCat(k: number) { return k < 5 ? 'socket.' + ROLES[k] : k === 11 ? 'tick' : k === 12 ? 'tileQueue' : k === 13 ? 'input' : k === 17 ? 'captcha' : ''; }
    function fzAnalyze(inc: LmFreezeIncident): LmFreezeAnalysis {
        if (inc.analysis) return inc.analysis;
        var a = inc.s0, b = inc.s1, D = b - a, cat: Record<string, number> = {}, iv: number[][] = [], j, k, o, x;
        var add = function (n: string, v: number) { if (v > 0) cat[n] = (cat[n] || 0) + v; };
        var fr = { n: 0, drawn: 0, limited: 0, held: 0, failed: 0, maxGapMs: 0, maxCpuMs: 0, textureUploads: 0, textureUploadsInStall: 0 };
        for (j = 0; j < inc.fT.length; j++) {
            o = j * FC; var cpu = inc.fD[o + 1]!, kd = inc.fD[o + 2]!, t0 = inc.fIn[j]!;
            fr.n++; if (kd === 1) fr.limited++; else if (kd === 2) fr.held++; else if (kd === 3) fr.failed++; else fr.drawn++;
            if (inc.fD[o]! > fr.maxGapMs) fr.maxGapMs = inc.fD[o]!;
            fr.textureUploads += inc.fD[o + 3]!;
            if (!(cpu >= 0)) continue;
            if (cpu > fr.maxCpuMs) fr.maxCpuMs = cpu;
            x = ov(t0, t0 + cpu, a, b);
            if (!x) continue;
            fr.textureUploadsInStall += inc.fD[o + 3]!;
            iv.push([Math.max(t0, a), Math.min(t0 + cpu, b)]);
            /* Aggregate phase durations have no exact position within a callback. Only their guaranteed overlap is attributable. */
            for (k = 0; k < EXN; k++) add('frame.' + EXC[k], Math.min(x, Math.max(0, inc.fD[o + 4 + k]! - (cpu - x))));
        }
        var sock: Record<string, { messages: number; maxMs: number }> = {}, lt = { count: 0, inStall: 0, ms: 0 }, cm = { count: 0, maxGapMs: 0, ageAtStallEndMs: null as number | null };
        var tq = { slices: 0, maxDepth: 0, maxMs: 0 }, inp = { n: 0, maxDispatchMs: null as number | null, maxHandlerMs: 0 }, obMax: number | null = null, vis = 0, lastCm = 0, prevCm = 0;
        for (j = 0; j < inc.eT.length; j++) {
            var t = inc.eT[j]!, d = inc.eV[j]!, w = inc.eW[j]!, kk = inc.eK[j]!, c = evCat(kk);
            if (kk < 5) { var s = sock[ROLES[kk]!] || (sock[ROLES[kk]!] = { messages: 0, maxMs: 0 }); s.messages++; if (d > s.maxMs) s.maxMs = d; }
            else if (kk === 10) { cm.count++; if (prevCm && t - prevCm > cm.maxGapMs) cm.maxGapMs = t - prevCm; prevCm = t; if (t <= b) lastCm = t; }
            else if (kk === 12) { tq.slices++; if (w > tq.maxDepth) tq.maxDepth = w; if (d > tq.maxMs) tq.maxMs = d; }
            else if (kk === 13) { inp.n++; if (w >= 0 && (inp.maxDispatchMs === null || w > inp.maxDispatchMs)) inp.maxDispatchMs = w; if (d > inp.maxHandlerMs) inp.maxHandlerMs = d; }
            else if (kk === 14) { lt.count++; x = ov(t, t + d, a, b); if (x) { lt.inStall++; lt.ms += x; } }
            else if (kk === 15) vis++;
            else if (kk === 16) { if (obMax === null || w > obMax) obMax = w; }
            if (!c) continue;
            x = ov(t, t + d, a, b);
            if (!x) continue;
            add(c, x);
            iv.push([Math.max(t, a), Math.min(t + d, b)]);
        }
        if (lastCm) cm.ageAtStallEndMs = b - lastCm;
        var scopeSnapshot = sealedScopes.get(inc);
        var topScopes = scopeSnapshot ? scAnalyzeRange(a, b, cat, iv, scopeSnapshot) : [];
        /* Union named spans with retained anonymous browser tasks; do not attribute anonymous time to a caller. */
        var namedMs = intervalUnion(iv);
        for (j = 0; j < inc.eT.length; j++) {
            if (inc.eK[j] !== 14) continue;
            var lt0 = inc.eT[j]!, lt1 = lt0 + inc.eV[j]!;
            if (ov(lt0, lt1, a, b) > 0) iv.push([Math.max(lt0, a), Math.min(lt1, b)]);
        }
        var measured = intervalUnion(iv);
        var anonymousMs = Math.max(0, measured - namedMs);
        var top = '', topMs = 0, n2: string;
        for (n2 in cat) if (cat[n2]! > topMs) { topMs = cat[n2]!; top = n2; }
        var share = D > 0 ? topMs / D : 0, inFrameRest = top === 'frame.renderOther' || top === 'frame.callbackOther';
        var conf: LmFreezeAnalysis['confidence'] = !topMs ? 'none' : inc.truncFrames || inc.truncEvents || (scopeSnapshot && scopeSnapshot.droppedUntil > a) ? 'low' : share >= 0.5 && !inFrameRest ? 'high' : share >= 0.25 ? 'medium' : 'low';
        var contrib: Record<string, number> = {};
        for (n2 in cat) contrib[n2] = r3(cat[n2]!);
        if (anonymousMs > 0) contrib['browser.longtask'] = r3(anonymousMs);
        fr.maxGapMs = r3(fr.maxGapMs); fr.maxCpuMs = r3(fr.maxCpuMs);
        for (n2 in sock) sock[n2]!.maxMs = r3(sock[n2]!.maxMs);
        return inc.analysis = {
            stallMs: r3(D), stalls: inc.stalls, measuredMs: r3(Math.min(measured, D)), unattributedMs: r3(Math.max(0, D - measured)),
            largest: top ? { name: top, ms: r3(topMs), share: r3(share) } : null, confidence: conf, contributors: contrib,
            frames: fr, sockets: sock, commits: { count: cm.count, maxGapMs: r3(cm.maxGapMs), ageAtStallEndMs: cm.ageAtStallEndMs === null ? null : r3(cm.ageAtStallEndMs) },
            tileQueue: { slices: tq.slices, maxDepth: tq.maxDepth, maxMs: r3(tq.maxMs) }, input: { n: inp.n, maxDispatchMs: inp.maxDispatchMs === null ? null : r3(inp.maxDispatchMs), maxHandlerMs: r3(inp.maxHandlerMs) },
            outBufferedMaxKiB: obMax === null ? null : r3(obMax), visibilityChanges: vis,
            longTasks: { supported: scopeSnapshot ? scopeSnapshot.ltSupported : false, count: lt.count, inStall: lt.inStall, ms: r3(lt.ms) },
            topScopes: topScopes,
            cpuProfiler: 'unavailable'
        };
    }
    function fzIncReport(inc: LmFreezeIncident): LmFreezeIncidentReport {
        return { run: inc.run, manual: inc.manual, stallMs: r3(inc.s1 - inc.s0), windowMs: r3(inc.until - inc.from), preMs: r3(inc.s0 - inc.from), stalls: inc.stalls, partial: inc.partial,
            truncated: { frames: inc.truncFrames, events: inc.truncEvents }, sizes: { frames: inc.fT.length, events: inc.eT.length }, context: inc.context, analysis: fzAnalyze(inc) };
    }
    function ltStart() {
        if (ltObs) return;
        try {
            var PO = typeof PerformanceObserver === 'function' ? PerformanceObserver : null, sup = PO ? PO.supportedEntryTypes : null;
            ltSup = !!sup && sup.indexOf('longtask') >= 0;
            if (!PO || !ltSup) return;
            var observer = new PO(function (l) { if (ltObs === observer) ltRemember(l.getEntries()); });
            ltObs = observer;
            ltSince = performance.now();
            observer.observe({ type: 'longtask' });
            loafSup = !!sup && sup.indexOf('long-animation-frame') >= 0;
            if (loafSup && !loafObs) {
                try {
                    var lo = new PO(function (l) { if (loafObs === lo) loafRemember(l.getEntries()); });
                    loafObs = lo;
                    lo.observe({ type: 'long-animation-frame' });
                } catch (eLo) { loafObs = null; loafSup = false; }
            }
        } catch (e) { ltObs = null; ltSup = false; }
    }
    function ltStop() {
        if (ltObs) { try { ltObs.disconnect(); } catch (e) { } ltObs = null; }
        if (loafObs) { try { loafObs.disconnect(); } catch (e) { } loafObs = null; }
        ltHead = 0; ltCount = 0; ltDroppedUntil = 0; loafHead = 0; loafCount = 0; loafListener = null;
    }
    function clampInt(v: unknown, d: number, lo: number, hi: number) { return typeof v === 'number' && v === v ? Math.min(hi, Math.max(lo, Math.round(v))) : d; }
    /* #225 PROF-R16: the incidents kept within maxIncidents now (the smallest stalls give way, counted as dropped).
     * Incidents stay across runs (each with its run and context) until reset() */
    function fzCap() {
        while (incs.length > fzMax) {
            var lo = 0;
            for (var j = 1; j < incs.length; j++) if (incs[j]!.s1 - incs[j]!.s0 < incs[lo]!.s1 - incs[lo]!.s0) lo = j;
            incs.splice(lo, 1); fzDrop++;
        }
    }
    /* the recorder ends: an open incident is sealed now (partial), the observer and the timer go */
    function fzStop() {
        if (!fzOn) return;
        ltDrain();
        fzOn = false;
        scDepth = 0;
        if (pOn) { if (performance.now() >= pUntil) fzSeal(false); else fzSeal(true); }
        fzDisarm(); if (!diagScopeOn) ltStop();
        if (diagScopeOn) scReset();
    }
    /* #326: the slowest net-tick entries (8 ms or more) as a ring: the entry's end (performance.now()), its ms and rank; no allocation per tick */
    var ssT = new Float64Array(8), ssMs = new Float32Array(8), ssRank = new Uint8Array(8), ssH = 0;
    var freeze: LmFreezeRecorder = {
        noteSlowStep: function (rank, ms, t) {
            if (ms < 8) return;
            ssT[ssH] = t; ssMs[ssH] = ms; ssRank[ssH] = rank; ssH = (ssH + 1) & 7;
        },
        get on() { return fzOn; },
        get diagnosticOnly() { return diagScopeOn && !fzOn; },
        setDiagnosticEnabled: function (on) {
            if (on === diagScopeOn) return;
            diagScopeOn = on;
            if (on) diagSince = performance.now();
            if (on) { scEnsure(); ltStart(); }
            else if (!fzOn) ltStop();
            if (!fzOn) scReset();
            else if (!on) { scFrames.fill(undefined); scFrameAt.fill(0); }
        },
        start: function (o) {
            fzTrig = clampInt(o && o.triggerMs, 250, 50, 5000); fzMax = clampInt(o && o.maxIncidents, 4, 1, 8);
            fzPre = clampInt(o && o.preMs, 5000, 1000, 5000); fzPost = clampInt(o && o.postMs, 2000, 500, 2000);
            fzCap();
            if (!frT) { frT = new Float64Array(FR); frIn = new Float64Array(FR); frD = new Float32Array(FR * FC); evT = new Float64Array(ER); evV = new Float32Array(ER); evW = new Float32Array(ER); evK = new Uint8Array(ER); }
            scEnsure();
            if (fzOn) return;
            fzSince = performance.now();
            frH = 0; frW = 0; evH = 0; evW2 = 0; scReset(); cuTex = -1; fzRuns++;
            /* jsProfiler is retained as a compatible option, but no sampler is started until its trace can be used. */
            /* the hooks run only while a capture is on: one by hand when none runs (stopped with the recorder) */
            fzOwn = !isOn();
            if (fzOwn) { fzStarting = true; try { api.start(); } finally { fzStarting = false; } }
            fzOn = true;
            ltStart();
        },
        enterScope: scEnter,
        leaveScope: scLeave,
        setLoafListener: function (fn) { loafListener = typeof fn === 'function' ? fn : null; },
        summarizeInterval: function (s0, s1) {
            if ((!fzOn && !diagScopeOn) || !(s1 > s0)) return null;
            /* Automatic reports may not include time from a preceding local-only capture. Preserve the requested duration, clip observed evidence to current consent. */
            var a = diagScopeOn ? Math.max(s0, diagSince) : s0, b = s1, D = s1 - s0, cat: Record<string, number> = {}, iv: number[][] = [];
            if (a >= b) return { stallMs: r3(D), measuredMs: 0, unattributedMs: r3(D), confidence: 'none', contributors: {}, topScopes: [], cpuProfiler: 'unavailable' };
            if (fzOn && frT && frIn && frD) {
                var fi: number[] = [];
                slice(frT, null, FR, frH, frW, a - 1000, b, fi);
                for (var j = 0; j < fi.length; j++) {
                    var x = fi[j]!, o = x * FC, cpu = frD[o + 1]!, t0 = frIn[x]!;
                    if (!(cpu >= 0)) continue;
                    var ovMs = ov(t0, t0 + cpu, a, b);
                    if (!ovMs) continue;
                    iv.push([Math.max(t0, a), Math.min(t0 + cpu, b)]);
                    for (var k = 0; k < EXN; k++) {
                        var sv = Math.min(ovMs, Math.max(0, frD[o + 4 + k]! - (cpu - ovMs)));
                        if (sv > 0) cat['frame.' + EXC[k]] = (cat['frame.' + EXC[k]] || 0) + sv;
                    }
                }
            }
            if (fzOn && evT && evV && evK) {
                var ei: number[] = [];
                slice(evT, evV, ER, evH, evW2, a, b, ei);
                for (var ej = 0; ej < ei.length; ej++) {
                    var y = ei[ej]!, cName = evCat(evK[y]!);
                    if (!cName) continue;
                    var eOv = ov(evT[y]!, evT[y]! + evV[y]!, a, b);
                    if (!eOv) continue;
                    cat[cName] = (cat[cName] || 0) + eOv;
                    iv.push([Math.max(evT[y]!, a), Math.min(evT[y]! + evV[y]!, b)]);
                }
            }
            var topScopes = scAnalyzeRange(a, b, cat, iv);
            var scopedMs = intervalUnion(iv);
            /* Consume entries already queued, even if the observer callback has not run yet. */
            ltDrain();
            loafDrain();
            ltIntervals(a, b, iv);
            var loafScripts = loafForRange(a, b);
            var measured = intervalUnion(iv);
            var anonymousTaskMs = Math.max(0, measured - scopedMs);
            var capD = Math.min(300000, Math.max(0, D)), capM = Math.min(capD, Math.max(0, measured));
            var topMs = 0, contrib: Record<string, number> = {};
            var keys = Object.keys(cat).filter(function (k) { return /^[a-zA-Z0-9._:-]{1,48}$/.test(k); });
            keys.sort(function (x, y) { return cat[y]! - cat[x]!; });
            for (var n2 of keys.slice(0, 24)) {
                contrib[n2] = r3(Math.min(capD, Math.max(0, cat[n2]!)));
                if (cat[n2]! > topMs) topMs = Math.min(capD, Math.max(0, cat[n2]!));
            }
            /* A browser long task establishes main-thread occupancy, not its JS caller.
             * Report only coverage outside named spans, without increasing causal confidence. */
            if (anonymousTaskMs > 0) {
                if (Object.keys(contrib).length >= 24) delete contrib[keys[23]!];
                contrib['browser.longtask'] = r3(Math.min(capD, anonymousTaskMs));
            }
            var exactTopMs = 0;
            for (var ti = 0; ti < topScopes.length; ti++) exactTopMs = Math.max(exactTopMs, topScopes[ti]!.exclusiveMs);
            var share = D > 0 ? exactTopMs / D : 0;
            var conf: LmFreezeAnalysis['confidence'] = !exactTopMs ? 'none' : scDroppedUntil > a || ltDroppedUntil > a ? 'low' : share >= 0.5 ? 'high' : share >= 0.25 ? 'medium' : 'low';
            var res: LmDiagFreezeSummary = {
                stallMs: r3(capD),
                measuredMs: r3(capM),
                unattributedMs: r3(Math.max(0, capD - capM)),
                confidence: conf,
                contributors: contrib,
                topScopes: topScopes,
                /* No sampled CPU trace is consumed by this interval summary. */
                cpuProfiler: 'unavailable'
            };
            if (loafScripts.length) res.loafScripts = loafScripts;
            /* #326: the slowest net-tick entry that ended inside the interval (rank: 0 main, 2..54 a unit's slot, 100 spectators, 200 tiles) */
            var ssBest = -1;
            for (var si = 0; si < 8; si++) if (ssT[si]! >= a && ssT[si]! <= b && ssMs[si]! > 0 && (ssBest < 0 || ssMs[si]! > ssMs[ssBest]!)) ssBest = si;
            if (ssBest >= 0) {
                var sr = ssRank[ssBest]!;
                res.slowStep = { name: sr === 0 ? "net-tick:main" : sr === 100 ? "net-tick:spect" : sr === 200 ? "net-tick:tile" : "net-tick:unit" + sr, ms: r3(Math.min(300000, ssMs[ssBest]!)) };
            }
            return res;
        },
        stop: function () {
            /* PROF-R15: only the capture the recorder started (a later start by hand, capture.start or the developer mode took it over) */
            var own = fzOwn;
            fzStop(); fzOwn = false;
            if (own && isOn()) api.stop();
        },
        /* a problem noticed by hand: an incident now, around the largest foreground RAF interval of the last preMs
         * (none: the last second) */
        mark: function () {
            if (!fzOn) return false;
            var now = performance.now(), s0 = now - 1000, s1 = now, g = 0;
            if (frT && frD) for (var j = 0, m = frW < FR ? frW : FR; j < m; j++) {
                var i = (frH - 1 - j + FR) % FR, t = frT[i]!, gp = frD[i * FC]!;
                if (t < now - fzPre) break;
                if (gp > g) { g = gp; s0 = t - gp; s1 = t; }
            }
            ev(19, now, 0, 0);
            fzTrigger(s0, s1, true, now - fzPre, now + fzPost);
            return true;
        },
        report: function () {
            fzDue();
            var list: LmFreezeIncidentReport[] = [];
            for (var j = 0; j < incs.length; j++) list.push(fzIncReport(incs[j]!));
            return { on: fzOn, collecting: fzOn && isOn(), settings: { triggerMs: fzTrig, maxIncidents: fzMax, preMs: fzPre, postMs: fzPost },
                capacity: { frames: FR, events: ER }, pending: pOn, dropped: fzDrop, longTaskSupported: ltSup, incidents: list };
        },
        /* the local report on demand (a JSON string; nothing is sent, stored or logged): numbers only, times in ms
         * from each stall's start */
        export: function () {
            fzDue();
            var out: unknown[] = [], j, k;
            for (j = 0; j < incs.length; j++) {
                var inc = incs[j]!, fr: number[][] = [], es: (number | string)[][] = [];
                for (k = 0; k < inc.fT.length; k++) {
                    var rw = [r3(inc.fT[k]! - inc.s0), r3(inc.fIn[k]! - inc.s0)];
                    for (var c = 0; c < FC; c++) rw.push(r3(inc.fD[k * FC + c]!));
                    fr.push(rw);
                }
                for (k = 0; k < inc.eT.length; k++) es.push([EVK[inc.eK[k]!]!, r3(inc.eT[k]! - inc.s0), r3(inc.eV[k]!), r3(inc.eW[k]!)]);
                out.push(Object.assign(fzIncReport(inc), { frames: fr, events: es }));
            }
            return JSON.stringify({ schema: 'lm-freeze', version: 1, build: typeof window.OgVer === 'number' ? window.OgVer : null,
                settings: { triggerMs: fzTrig, maxIncidents: fzMax, preMs: fzPre, postMs: fzPost }, capacity: { frames: FR, events: ER },
                frameColumns: ['rafTime', 'entry', 'interval', 'cpu', 'kind', 'textureUploads'].concat(EXC), eventColumns: ['kind', 'start', 'ms', 'value'],
                dropped: fzDrop, longTaskSupported: ltSup, incidents: out,
                notes: 'times in ms from each stall start; kind 0 drawn, 1 FPS-limit skip, 2 Replay hold, 3 failed; contributors are observed overlaps, not root causes; the unattributed interval includes the idle wait for the next refresh' // i18n-ok: developer report JSON
            });
        },
        reset: function () { pOn = false; fzDisarm(); incs = []; fzDrop = 0; frH = 0; frW = 0; evH = 0; evW2 = 0; scReset(); fzSince = performance.now(); if (diagScopeOn) diagSince = fzSince; ltHead = 0; ltCount = 0; ltDroppedUntil = 0; ltSince = fzSince; }
    };
    /** @type {LmClientNet} */
    var api: LmClientNet = {
        roles: ROLES.slice(), extra: EXTRA.slice(), stages: STAGES.slice(), phases: PH.slice(),
        /* the capture's number (one more at each start / reset; bench meta and tests) */
        get epoch() { return epoch; },
        /* the histogram sets of another owner (profiler.js gpu): made once, cleared, filled, read */
        clampInt: clampInt, histNew: hNew, histClear: hClear, histPut: hPut, histRow: hRow, histInvalid: hInvalid,
        /* #225 3B: the freeze recorder (its doc above) */
        freeze: freeze,
        /* a new capture; auto: the developer mode's switch (sync), which leaves one started by hand on and
         * never replaces a stopped one's report (#225 PROF-06) */
        start: function (auto) {
            if (auto && (manual || kept)) return;
            /* PROF-R15: a start not made by the freeze recorder takes its capture over */
            if (!fzStarting) fzOwn = false;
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
            /* PROF-R14: a stop of no running capture changes nothing (a stopped manual capture keeps its report and ownership) */
            if (!isOn()) return;
            /* the freeze recorder's hooks end with the capture */
            fzStop();
            kept = !auto;
            manual = false;
            setOn(false);
            if (probe) clearInterval(probe);
            probe = 0;
            stopAt = performance.now(); texEnd = texNow(); scRead(scE);
            /* PROF-R13: the end counts and the scale and transport reports frozen now */
            expose(stopAt); cU1 = cU; cT1 = cT;
            frzScale = scaleReport(stopAt - since, 'stop'); frzTransport = transportReport(stopAt - since, 'stop');
        },
        /* a socket message of connection c done (t0: its start; v: its view, for the bytes) */
        packet: function (c, t0, v) {
            if (c === cur) cur = null;
            if (t0 < since) return;
            var r = role(c);
            var pn = performance.now(), nb = v && v.byteLength > 0 ? v.byteLength : 0;
            put(r * 3, pn - t0); bytes[r] += nb;
            if (fzOn) { ev(r, t0, pn - t0, 0); scRecDur(r === 0 ? 0 : 9, t0, pn, r, -1, false); }
            /* #225 3D: the slot's message, its CPU (active: while it was the player in control), bytes and generation */
            var s = slotOf(c);
            if (s >= 0) {
                var o = s * SLW, d = pn - t0;
                slGen(s, genOf(c));
                var gb = slGe(s);
                if (d >= 0 && d < Infinity) { sl[o + SLM]++; sl[o + SLC] += d; slGr[gb + 1]++; slGr[gb + 2] += d; if (ctlOf(c)) { sl[o + SLAM]++; sl[o + SLAC] += d; } }
                sl[o + SLB] += nb;
            }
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
            if (fzOn) ev(10, now, 0, 0);
            /* #225 3D: P1's accepted world (the world-age rows); its apply is counted in apply() */
            slWa[0] = now; slWg[0] = genOf(c);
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
            var v = st(c, r), an = performance.now();
            put(r * 3 + 1, an - t0);
            if (fzOn) { ev(5 + r, t0, an - t0, 0); scRecDur(1, t0, an, r, r === 0 ? 0 : 9, false); }
            /* #225 3D: the slot's update and its CPU; a unit's applied world is its accepted one (the world-age rows) */
            var s = slotOf(c);
            if (s >= 0 && an - t0 >= 0) {
                slGen(s, genOf(c)); slGr[slGe(s) + 3]++;
                sl[s * SLW + SLAN]++; sl[s * SLW + SLAP] += an - t0; if (s > 0) { slWa[s] = an; slWg[s] = genOf(c); }
            }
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
            if (fzOn) ev(13, h, now - h, k === 4 ? -1 : h - ts);
            if (!inAt) { inAt = ts; inFocus = focusNow(); }
            if (tk.src) { var fw = focusNow() !== tk.focus ? 1 : now - tk.oldest > AIM_MAX_AGE_MS ? 0 : -1; if (fw >= 0) tkDrop(fw); }
            /* #225 3C: a move while the token is open is folded into its send (coalesced) */
            if (tk.src) aimCoal++;
            else {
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
            if (fsAt > 0 && outcome === 1) fsCheck(c, performance.now());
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
            /* #225 3D: the slot's accepted-world age at its periodic aim run (only a world of its generation now and of this capture) */
            var sx = slotOf(c);
            if (sx >= 0 && slWa[sx]! > since && slWg[sx] === genOf(c)) put(WAGE + sx, now - slWa[sx]!);
            /* #136 LAT-03 baseline: the bytes the browser still holds for this socket (bufferedAmount, in
             * KiB: its max is the high-water mark), read only here, while a capture is on. Not TCP
             * occupancy, RTT or delivery. A socket without a finite number (a native adapter) and the
             * Practice stand-in give no sample. */
            var s = c.socket, q = s && s._lmPractice !== true ? s.bufferedAmount : undefined;
            if (typeof q === 'number' && isFinite(q) && q >= 0) {
                put(OB + r, q / 1024);
                if (fzOn) ev(16, now, 0, q / 1024);
                /* #225 3E: an episode from the first run at or over the threshold to the first one under it */
                if (q >= 16384) { obOver[r]++; if (!v.bp) { v.bp = now; bpOpen[r]++; } }
                else if (v.bp) { put(BPD + r, now - v.bp); v.bp = 0; if (bpOpen[r]! > 0) bpOpen[r]--; }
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
            if (fzOn && ms > 0) scRecDur(3, now - ms, now, 0, inF ? 2 : -1, false);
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
            if (fzOn && ms > 0) { var nowP = performance.now(); scRecDur(14 + i, nowP - ms, nowP, 0, inF ? 3 : -1, false); }
            /* #225 3A: inside a frame callback, its exclusive scopes (the whole step apart) */
            if (inF) { if (i === 8) exStep += ms; else exA[i + 1] += ms; }
        },
        /* a renderFrame scope of a legacy row while a capture is on (0 grid, 1 physics, 2 cellScene: the
         * webgl row, 3 ringsHud: the minimap row; profiler.js record*): only its share of the frame (#225 3A) */
        scope: function (k, ms) {
            if (fzOn && ms > 0) {
                var nowS = performance.now();
                var sMap = k === 0 ? 23 : k === 1 ? 24 : k === 2 ? 5 : k === 3 ? 13 : -1;
                if (sMap >= 0) scRecDur(sMap, nowS - ms, nowS, 0, 3, false);
            }
            if (inF && k >= 0 && k < 4 && ms >= 0 && ms < Infinity) exA[10 + k] += ms;
        },
        /* a problem: 0 prepSceneCaught, 1 prepNoContext, 2 invalidInputStamp */
        prob: function (i) { if (i >= 0 && i < 3) probs[i]++; },
        /* an outer scope of the frame (0 overlay, 1 pixiSubmit, 2 afterFrame) from t0 to t1 */
        span: function (k, t0, t1) {
            if (!(k >= 0 && k < 3 && t0 >= since)) return;
            put(SPAN + k, t1 - t0);
            if (fzOn && t1 >= t0) scRecDur(6 + k, t0, t1, 0, 2, false);
            if (inF && t1 - t0 >= 0) exA[k === 2 ? 17 : 14 + k] += t1 - t0;
        },
        /* a frame callback's entry: ts its requestAnimationFrame time (0: no callback, a direct
         * render()), cap the FPS limit (0: none); returns the entry time, the start of rafCpu */
        rafIn: function (ts, cap) {
            var now = performance.now();
            /* #225 3A: this callback's exclusive scopes start empty */
            exA.fill(0); exStep = 0; exRender = -1; inF = true;
            cuTs = ts > 0 ? ts : now; cuGap = -1; cuFail = false;
            if (fzOn) { cuTex = texV(); if (!fzTmr) fzDue(); }
            if (!(ts > 0)) return now;
            if (fgTs > 0) {
                var fg = ts - fgTs;
                /* a visible forward interval, a stall included (a hidden page: rafBreak cut the chain) */
                if (fg >= 0 && !hidden()) {
                    put(FGR, fg); fgMs += fg; cuGap = fg;
                    /* #225 3B: a significant visible stall opens (or joins) an incident */
                    if (fzOn && fg >= fzTrig) fzTrigger(ts - fg, ts, false, ts - fg - fzPre, ts + fzPost);
                    if (fg > fgWorst) fgWorst = fg;
                    for (var si = 0; si < STH.length; si++) if (fg > STH[si]) stN[si]++;
                }
            }
            fgTs = ts;
            if (ts <= now) put(RLAG, now - ts);
            var nextIv = cap > 0 ? 1000 / cap : 0;
            if (nextIv !== lastIv) { lastIv = nextIv; capBudgetAt = ts; budgetReset(BHZ.length); }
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
                    if (expHz > 0 && lastTs >= refreshBudgetAt) {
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
            if (skipped) { rafSkip++; inF = false; if (skipped === 1) rafLim++; else if (skipped === 2) { rafHold++; fgSubTs = 0; lastSubTs = 0; } if (fzOn) frRec(t0, -1, skipped === 2 ? 2 : 1); }
            else { var cb = performance.now() - t0; put(RCPU, cb); overBudget(-1, cb, t0); excEnd(cb); if (fzOn) { frRec(t0, cb, 0); scRecDur(2, t0, t0 + cb, 0, -1, cuFail); } }
        },
        /* a drawn frame that failed (no prepared scene): no submission (#225 PROF-09) */
        rafFail: function () { rafFail++; if (inF) cuFail = true; },
        /* the page was hidden or shown: the RAF chain broke (a visibility break), the loop probe's baseline too */
        rafBreak: function () {
            rafCut(); rafVis++; fgTs = 0; fgSubTs = 0;
            if (fzOn) ev(15, performance.now(), 0, hidden() ? 1 : 0);
            probeAt = 0;
            /* PROF-02: an accepted world before the page was hidden is not timed to a frame after it */
            if (cmN) { a2sInv += cmN; cmN = 0; cmSrc = null; }
        },
        /* the display refresh the RAF rows are compared with (rafAligned / rafUnaligned only);
         * null clears it; 1..1000 Hz, anything else is refused (false, unchanged) */
        expectedRafHz: function () { return expHz > 0 ? expHz : null; },
        /* #225 3G: the developer HUD's compact rows from this capture (its existing 4 Hz update reads it; no report):
         * FPS from the foreground submission intervals' mean, their p99, the main connection's verified round trip
         * (p50), input to send (p50), foreground stalls over 100 ms per minute, the accepted-world age (p95) of the
         * slot in control; null: no sample (never 0 for missing) */
        hud: function () {
            var iv = hRow(HS, FGS), rt = hRow(HS, RTT), is = hRow(HS, X + 1), m = window.multiboxPlayerEnabled, s = 0, sp = window.spects;
            if (m && sp) for (var i = 0; i < sp.length; i++) { var u = sp[i]; if (u && u.player === true && u.number === m) { s = typeof u.slotId === 'number' && u.slotId >= 2 ? Math.min(u.slotId, NSL) - 1 : 0; break; } }
            var wa = hRow(HS, WAGE + s);
            return { on: isOn(), fps: iv && iv.mean > 0 ? r3(1000 / iv.mean) : null, p99Interval: iv ? iv.p99 : null, rtt: rt ? rt.p50 : null, inputToSend: is ? is.p50 : null,
                stallsPerMinute: fgMs >= 1000 ? r3(stN[1]! / (fgMs / 60000)) : null, worldAge: wa ? wa.p95 : null };
        },
        setExpectedRafHz: function (hz) {
            if (hz !== null && (typeof hz !== 'number' || !isFinite(hz) || hz < 1 || hz > 1000)) return false;
            var nextHz = hz === null ? 0 : hz;
            if (nextHz !== expHz) { expHz = nextHz; refreshBudgetAt = performance.now(); budgetReset(BHZ.length + 1); rafAl = 0; rafUn = 0; }
            return true;
        },
        /* a tile queue message's wait (ms) at the start of its handling; at: when it was queued
         * (one queued before this capture is not counted) */
        tileQWait: function (ms, at) { if (!(at !== undefined && at < since)) put(X + 6, ms); },
        /* a tile queue slice: messages queued at its start, its ms, its overdue messages */
        tileQSlice: function (depth, ms, late) {
            put(X + 7, depth); put(X + 8, ms); tqSlices++; tqLate += late;
            if (fzOn && ms >= 0) { var tn = performance.now(); ev(12, tn - ms, ms, depth); scRecDur(10, tn - ms, tn, 3, -1, false); }
        },
        /* the shared 40 ms net tick (net-tick.js, #136 LAT-00): a whole run's ms and one entry's ms (the
         * delay a later rank waits for, and which entry is expensive); called only while a capture is on */
        tickRun: function (ms) {
            put(TRUN, ms);
            if (fzOn && ms > 0) { var tn = performance.now(); scRecDur(11, tn - ms, tn, 0, -1, false); }
            if (inF) { if (ms >= 0) exA[0] += ms; } else if (fzOn && ms >= 0) { var tn = performance.now(); ev(11, tn - ms, ms, 0); }
        },
        /* #225 3D: rank (net-tick.js: 0 the main connection, 2..54 a unit's slot, 100 the spectators, 200 the tiles) and
         * wait (the run's start to this entry's start) give the tick entry wait per rank (#240: slots 7 and on in 'P7+') */
        tickEntry: function (ms, rank, wait) {
            put(TRUN + 1, ms);
            if (rank === undefined || wait === undefined) return;
            put(TKW + (rank === 0 ? 0 : rank >= 2 && rank <= 6 ? rank - 1 : rank >= 7 && rank < 100 ? 6 : rank >= 200 ? 8 : 7), wait);
        },
        /* the one reCAPTCHA v3 widget (engine/captcha.js, #136 DEP-01): a check's wait from its request to
         * its execute() now (t0: the request; cls: its queue class, 0 the player you control), and an
         * execute() that started at t0 ended now; one that started before this capture is not counted */
        captchaWait: function (cls, t0) {
            if (!(t0 >= since)) return;
            var ms = performance.now() - t0;
            put(CWAIT, ms);
            if (cls === 0) put(CWAIT + 1, ms);
        },
        captchaExec: function (t0) {
            if (!(t0 >= since)) return;
            var tn = performance.now();
            put(CWAIT + 2, tn - t0);
            if (fzOn) ev(17, t0, tn - t0, 0);
        },
        /* #225 3C: window.core.act's outcome r for method m (0 queued, -1 Practice, else its refusal 1..6), entered at a0 */
        act: function (m, r, a0) {
            var k = ACTM.indexOf(m);
            if (k < 0) return;
            var now = performance.now(), s = inSrc(), o = r === 0 ? 0 : r < 0 ? 1 : r + 1, at = srcAt(a0);
            actOut[k * OUTC.length + (o < OUTC.length ? o : OUTC.length - 1)]++; actSrc[k * INS.length + s]++;
            if (o > 1) return;
            put(AD + 1, now - a0);
            if (at >= 0) { put(ACT + k, now - at); put(AD, a0 - at); }
            if (fzOn) ev(18, a0, now - a0, k);
        },
        /* a split macro (n splits) ended: 0 completed, 1 another player / socket / life / focus (cancelled), 2 a split
         * more than 150 ms late (expired), 3 a split refused, 4 a send threw */
        macro: function (n, why) { var k = n === 2 ? 0 : n === 3 ? 1 : n === 4 ? 2 : 3; if (why >= 0 && why < MACW.length) macOut[k * MACW.length + why]++; },
        /* a split macro's step sent ms after it was due */
        macroStep: function (ms) { put(AD + 2, ms); },
        /* a held feed's release: 0 it stopped the feed, 1 another binding still holds it, 2 no feed ran */
        feedRelease: function (kind) {
            if (!(kind >= 0 && kind < 3)) return;
            frel[kind]++;
            inSrc();
            var now = performance.now(), at = srcAt(now);
            if (kind === 0 && at >= 0) put(AD + 3, now - at);
        },
        /* a held feed's repeats not sent after a stall (one feed instead of n + 1) */
        feedMissed: function (n) { if (n > 0) feedMiss += n; },
        /* the player in control changed (lmMbPlayers.focusSeq): timed from its input event (else now) to the first queued aim */
        focus: function () {
            var now = performance.now(), s = inSrc(), at = srcAt(now);
            if (fsAt > 0) { if (now - fsAt > AIM_MAX_AGE_MS) fsExp++; else fsSup++; }
            fsAt = at >= 0 ? at : now; fsSeq = focusNow(); fsN++; fsSrc[s]++;
        },
        /* #225 3E: n bytes of c's message queued on its socket (lmSendCipherSequence) */
        out: function (c, n) { if (n > 0) bOut[role(c)] += n; },
        /* a verified round trip of kind k (0 the main connection's native ping, 1 the Agile keepalive); approx: a pong without
         * an id (the main ping's, counted apart, not timed) */
        rtt: function (k, ms, approx) {
            if (!(k >= 0 && k < RTK.length)) return;
            if (approx) { if (k === 0) rtApprox++; return; }
            if (!(ms >= 0 && ms < Infinity)) { put(RTT + k, ms); return; }
            put(RTT + k, ms);
            if (rtLast[k]! >= 0) put(RTV + k, Math.abs(ms - rtLast[k]!));
            rtLast[k] = ms;
        },
        /* a message of relay socket k (0 Delta's primary relay, 1 Agile) of n bytes; its close; its open */
        relay: function (k, n) {
            if (!(k >= 0 && k < RLK.length)) return;
            var now = performance.now();
            rlN[k]++; if (n > 0) rlB[k] += n;
            if (rlAt[k]! > since) put(RLG + k, now - rlAt[k]!);
            rlAt[k] = now;
        },
        relayClose: function (k) { if (k >= 0 && k < RLK.length) { rlClose[k]++; if (!rlDown[k]) rlDown[k] = performance.now(); rlAt[k] = 0; if (k === 1) rtLast[1] = -1; } },
        relayOpen: function (k) { if (k >= 0 && k < RLK.length && rlDown[k]! > 0) { if (rlDown[k]! >= since) put(RLR + k, performance.now() - rlDown[k]!); rlDown[k] = 0; } },
        /* n bytes the application handed to the relay (application.sendBuffer) */
        relayOut: function (n) { if (n > 0) rlOut += n; },
        /* the main connection's state step (ws-lifecycle.js _lmConnTo): an unexpected close (closing by 'socket close') opens a
         * recovery, open ends it; an intentional disconnect ('disconnect') or a new connect ends it uncounted; connecting
         * to open is the connect time */
        conn: function (st, why) {
            var now = performance.now();
            /* a new or closing connection: the next round trip is a new baseline, not a variation (#225 3E) */
            if (st === 'connecting' || st === 'closing') rtLast[0] = -1;
            if (st === 'closing' && why === 'socket close') { cst[0]++; if (!cDown) cDown = now; }
            else if (st === 'idle' && why === 'disconnect') { cst[1]++; cDown = 0; cConn = 0; }
            else if (st === 'gave-up') cst[3]++;
            else if (st === 'connecting') { cst[4]++; cConn = now; }
            else if (st === 'open') {
                if (cDown) { if (cDown >= since) { put(CREC, now - cDown); cst[2]++; } cDown = 0; }
                if (cConn) { if (cConn >= since) put(COPEN, now - cConn); cConn = 0; }
            }
        },
        /* one peer's Voice sample of voice-room.js' stats pass: jitter (ms), round trip (ms, -1: none), the lost and received
         * packets since its last sample and the jitter-buffer delay per emitted sample (ms, -1: none); none: a pass without one */
        voice: function (jit, rt, lost, rcv, jb) {
            vN++;
            if (jit >= 0) put(VJ, jit);
            if (rt >= 0) put(VR, rt);
            if (jb >= 0) put(VB, jb);
            if (lost > 0) vLost += lost;
            if (rcv > 0) vRecv += rcv;
        },
        voiceNone: function () { vNo++; },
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
                labels: LABELS, units: UNITS, histogram: HISTO, invalid: hInvalid(HS, MNAMES), actions: actionsReport(),
                scale: frzScale || scaleReport(since ? performance.now() - since : 0, since && isOn() ? 'live' : 'none'),
                transport: frzTransport || transportReport(since ? performance.now() - since : 0, since && isOn() ? 'live' : 'none')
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
            /* #225 3D: the slots and the scale counters' baseline */
            sl.fill(0); slWa.fill(0); slWg.fill(0); scE.fill(-1);
            /* PROF-R13: the generations, the exposure and its counts from now, nothing frozen */
            slGr.fill(0); slGi.fill(0); bpOpen.fill(0); frzScale = null; frzTransport = null; expU = 0; expT = 0; cU1 = -1; cT1 = -1;
            if (on) { cntRead(); cU0 = cU; cT0 = cT; expAt = now; } else { cU0 = -1; cT0 = -1; expAt = 0; }
            /* #225 3E (a relay socket down or a recovery open before this capture is not timed in it: its start is older) */
            bOut.fill(0); rtLast.fill(-1); rtApprox = 0; rlN.fill(0); rlB.fill(0); rlAt.fill(0); rlClose.fill(0); rlOut = 0; cst.fill(0); vN = 0; vNo = 0; vLost = 0; vRecv = 0;
            if (on) scRead(scB); else scB.fill(-1);
            /* the loop probe's baseline: from now (a tick of the earlier capture is not this one's) */
            probeAt = probe ? now : 0;
            lastTs = 0; lastSubTs = 0; lastIv = 0; expHz = 0; capBudgetAt = 0; refreshBudgetAt = 0; rafDisc = 0; rafSkip = 0; rafAl = 0; rafUn = 0;
            rafVis = 0; rafClk = 0; rafStl = 0; rafLim = 0; rafHold = 0; rafFail = 0; loopInt = 0;
            recv.fill(0); qdrop.fill(0); obOver.fill(0); cur = null; lastCommit = 0;
            cmSrc = null; cmSock = null; cmN = 0; a2sCoal = 0; a2sInv = 0;
            RH.fill(0); rhN = 0; ivOver.fill(0); ivN.fill(0); cpuOver.fill(0); cpuN.fill(0); stN.fill(0); fgTs = 0; fgSubTs = 0; fgMs = 0; fgWorst = 0; nSub = 0; nCanvas = 0;
            exSum.fill(0); exMax.fill(0); exN = 0; exCb = 0; exClamp = 0; inF = false;
            actOut.fill(0); actSrc.fill(0); macOut.fill(0); frel.fill(0); feedMiss = 0; fsAt = 0; fsSeq = 0; fsN = 0; fsSup = 0; fsExp = 0; fsSrc.fill(0); aimCoal = 0;
            srcN.fill(0); tkClear(); aimDisc = 0; aimUnv = 0; aimPr = 0; prClear(); aimWhy.fill(0); i2sDisc = 0; prDisc = 0; inFocus = 0;
            scReset();
        }
    };
    return api;
})();
window._lmCore_profiler_net = true;
