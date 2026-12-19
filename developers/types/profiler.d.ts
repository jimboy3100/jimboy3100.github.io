/* Types of engine/core/world/profiler.js (checked): window.lmProtocolAudit (the opt-in protocol
 * inventory), window.clientProfiler (its counters: counters.d.ts LmCounters; net: the role timing),
 * window.lmConnState. _lmG2Tag and pickPlayerCellBySize are typed by the file's JSDoc. */

/* DevTools' console.profile / profileEnd (window.startProfile / stopProfile); not in lib.dom */
interface Console {
    profile(label?: string): void;
    profileEnd(label?: string): void;
}

/* window.lmConnState(): a read-only copy of the main connection's state (ws-lifecycle.js _lmConnTable):
 * the state ('idle' before the first), the event that set it, for how long (ms, null: no time) and
 * the last steps joined with ' > ' */
interface LmConnStateInfo {
    state: string;
    why: string;
    forMs: number | null;
    recent: string;
}

/* lmProtocolAudit */

/* a connection the audit counts: the main one (window.legendmod, no .player) or a spect.js socket
 * (player true: a multibox unit; false: a Full Map tile or the in-game spectator). Only what the
 * audit reads. */
interface LmAuditSource {
    player?: boolean | undefined;
    serverType?: string | undefined;
    isLegendWorld?: boolean;
    ws?: string | null;
    gameMode?: string;
    integrity?: boolean | null;
    closedByUser?: boolean | undefined;
    /* a spect.js socket's generation; the main connection's is _connectSeq */
    connectionGeneration?: ConnectionGeneration | undefined;
    _connectSeq?: ConnectionGeneration | undefined;
    /* the own cells: the main player's / a unit's (spect.js getOwnPlayerCells) */
    playerCells?: LmCell[];
    _lmOwn?: LmCell[];
}
/* a message that went out (a DataView or typed array view of it; without .buffer it is not counted) */
interface LmAuditMessage {
    readonly byteLength: number;
    readonly buffer?: ArrayBufferLike;
    readonly byteOffset?: number;
    getUint8?: (byteOffset: number) => number;
}
/* a list field of a decoded message, as far as its length is read */
type LmAuditLen = { readonly length?: unknown } | null | undefined;
/* a decoded protobuf (102) message: the envelope (type + one sub-message) or its payload; the three
 * fields whose list lengths protoFields records are named */
interface LmAuditMsg {
    [field: string]: unknown;
    gameArenaStateField?: { appeared?: LmAuditLen; changed?: LmAuditLen; disappeared?: LmAuditLen; died?: LmAuditLen } | null;
    gameArenaPartyCellUpdatesField?: { gameArenaPartyCells?: LmAuditLen; totalPartyMembersInArena?: unknown } | null;
    gameArenaPartyLeaderboardEntriesUpdatesField?: { gameArenaPartyLeaderboardEntries?: LmAuditLen } | null;
}
/* a decoded opcode-69 ghost, as far as its place is read (not finite: unknown) */
interface LmAuditGhostPoint { x: number; y: number; }

/* one row of the opcode inventory (min / max null: a 'proto' row, size unknown; both null together) */
interface LmAuditRow { mode: string; role: string; layer: string; op: number; count: number; min: number | null; max: number | null; }
/* one 102 type: the sub-message field, the own-field bit of each name, the presence masks */
interface LmAuditProtoType {
    field: string | null; count: number; bits: Map<string, number>; masks: Map<number, number>;
    lostNames: number; lostMasks: number;
}
/* one list field of a breakdown row: its record field bits and record shapes */
interface LmAuditList {
    records: number; unread: number; names: Map<string, number>; masks: Map<number, number>;
    lostNames: number; lostMasks: number;
}
/* one breakdown row (type x role index x mode index) */
interface LmAuditBdRow {
    type: number; role: number; mode: number; count: number; present: Uint32Array;
    lists: Map<string, LmAuditList> | null; lostLists: number;
}
/* the opcode-69 research tables (9 counters per context / overlap class / rank: samples + 8 bits) */
interface LmAuditGhostTables {
    ctx: Uint32Array; own: Uint32Array; rank: Uint32Array;
    pairs: Uint32Array; changed: Uint32Array; flips: Uint32Array; rankOverflow: number;
}
/* per source, its current socket: the ghost list count, the last byte and list of each rank slot,
 * the last opcode-54 header (-1: none) */
interface LmAuditSourceState {
    conn: ConnectionGeneration | undefined; list: number; prev: Int16Array; prevList: Int32Array; lb: number;
}

/* report() */
interface LmAuditMaskCount { fields: string[]; count: number; }
interface LmAuditBits { count: number; bits: number[]; }
interface LmAuditProtoReport {
    field: string | null; count: number; fields: string[]; masks: LmAuditMaskCount[]; lostNames: number; lostMasks: number;
}
interface LmAuditListReport { records: number; unread: number; masks: LmAuditMaskCount[]; lostNames: number; lostMasks: number; }
interface LmAuditBreakdownRow {
    type: number; role: string; mode: string; count: number;
    fields: Record<string, number>; lists: Record<string, LmAuditListReport>; lostLists: number;
}
interface LmAuditLb54Role {
    boards: number;
    vsEntries: { eq: number; lt: number; gt: number };
    vsOwn: { none: number; eq: number; lt: number; gt: number };
    vsFriends: { eq: number; lt: number; gt: number };
    delta: Record<string, number>;
}

interface LmProtocolAudit {
    /* a message of layer ('raw', 'proto', 'sub', 'out') and opcode / 102 type op; ep: the session
     * an asynchronous result began in (undefined: now) */
    add(lm: LmAuditSource | null | undefined, layer: string, op: number, size: number, ep?: number): void;
    /* a message that went out, enciphered in place with key (0: not) */
    sent(lm: LmAuditSource | null | undefined, message: LmAuditMessage, key: number): void;
    protoFields(lm: LmAuditSource | null | undefined, type: number, msg: LmAuditMsg | null | undefined, ep?: number): void;
    /* the last byte v of an opcode-69 record; rank and ghost for the research */
    ghostByte(lm: LmAuditSource | null | undefined, v: number, rank?: number, ghost?: LmAuditGhostPoint | null): void;
    lb54(lm: LmAuditSource | null | undefined, v: number): void;
    lb54Board(lm: LmAuditSource | null | undefined, v: number, n: number, own: number, friends: number): void;
    readonly epoch: number;
    report(): {
        rows: LmAuditRow[]; overflow: number; roles: Record<string, Record<string, number>>;
        ghostLastByte: Record<number, number>; lb54Header: Record<string, number>;
        proto: Record<number, LmAuditProtoReport>; protoOverflow: number;
        protoShape: Record<string, { count: number; min: number; max: number }>;
        breakdown: LmAuditBreakdownRow[]; breakdownOverflow: number;
        research: {
            epoch: number; staleAsync: number;
            ghost69: {
                contexts: Array<{ role: string; playing: boolean; mode: string } & LmAuditBits>;
                ownOverlap: Record<string, LmAuditBits>; alignMs: number;
                ranks: Array<{ rank: number } & LmAuditBits & { pairs: number; changed: number; flips: number[] }>;
                rankOverflow: number;
            } | null;
            lb54: Record<string, LmAuditLb54Role> | null;
        };
    };
    reset(): void;
}

/* clientProfiler.net: the role timing */

/* a mousemove LMmobile synthesized (mouseAt) inside a touch / pen handler: that event's time and kind (#225 PROF-12) */
type LmSourcedMouse = MouseEvent & { _lmSrcTs?: number; _lmSrcKind?: 'touch' | 'pen' | 'other' };

/* a connection the role timing reads: window.legendmod (role main) or a spect.js socket (player
 * true: unitCtl / unit by number; else tile when it has one, else spect). Its baselines live in the
 * capture's WeakMap (LmNetSrcState), keyed by the source; a new generation (main: _connectSeq, else
 * connectionGeneration), role or protocol (main: serverType, else protocolKey) starts them again. */
interface LmNetSource {
    player?: boolean | undefined;
    number?: number | undefined;
    /* #225 3D: a unit's multibox slot (2..6) */
    slotId?: number | undefined;
    tile?: unknown;
    connectionGeneration?: number | undefined;
    _connectSeq?: number | undefined;
    serverType?: string | null | undefined;
    protocolKey?: number | null | undefined;
    /* the committed-aim token's checks (net.aim): its socket (a Practice stand-in has _lmPractice) and life */
    socket?: LmNetSock | null | undefined;
    _lmLife?: number | undefined;
}
/* bufferedAmount: read by net.tick only (#136 LAT-03 baseline); not a finite number: no sample */
interface LmNetSock { readonly readyState: number; readonly _lmPractice?: boolean | undefined; readonly bufferedAmount?: unknown; }
/* the committed-aim token (profiler-net.js): the player in control at its first input (lmActiveUnit(true)) */
interface LmNetAimToken { src: LmNetSource | null; sock: unknown; gen: number; life: number; focus: number; serial: number; oldest: number; latest: number; }
/* one source's baselines in a capture (profiler-net.js st): the generation, role and protocol they
 * belong to, the last apply's start (at), cursor timer run (tick), receipt (rx) and accepted world
 * (cm); 0: none yet */
interface LmNetSrcState { gen: unknown; r: number; pe: unknown; at: number; tick: number; rx: number; cm: number; bp: number; }
/* one metric: valid samples, mean, percentiles (the largest sample of the bucket holding the q-th one) and
 * max (its unit: LmNetReport.units, 3 decimals); over: samples in the overflow bucket (only when any) */
interface LmNetRow { n: number; mean: number; p50: number; p95: number; p99: number; max: number; over?: number; }
/* a histogram set (profiler-net.js hNew): per metric NB bucket counts (h) and largest samples (x), and
 * count, sum, max and invalid samples (a) */
interface LmHistSet { h: Uint32Array; x: Float32Array; a: Float64Array; }
/* the histogram's resolution (#225 PROF-03): buckets per octave from minMs, the overflow bucket from overflowFrom */
interface LmNetHistInfo { bucketsPerOctave: number; minMs: number; overflowFrom: number; quantile: string; }
interface LmNetRoleReport {
    bytes: number; errors: number;
    cb: LmNetRow | null; apply: LmNetRow | null; gap: LmNetRow | null;
    shift: LmNetRow | null; lz4: LmNetRow | null; check: LmNetRow | null;
    /* socket callbacks: their interval, how many, and those of a quarantined tile (#116, not counted in the others) */
    rxGap: LmNetRow | null; received: number; quarantined: number;
    /* #136 LAT-03: bufferedAmount in KiB at each periodic aim run (max: the high-water mark) and the runs at or over 16 KiB */
    outBuffered: LmNetRow | null; outBufferedOver: number;
}
type LmNetExtraName = 'cursorLate' | 'inputToSend' | 'inputDelay' | 'loopLag' | 'renderCpu' | 'frameGap'
    | 'tileQWait' | 'tileQDepth' | 'tileQSlice' | 'tileQSlices'
    | 'overlay' | 'pixiSubmit' | 'afterFrame' | 'rafGap' | 'rafCallbackLag' | 'rafCpu' | 'submitGap' | 'commitGap' | 'applyToSubmit'
    | 'inputDispatch' | 'inputHandler' | 'inputToCommittedAim' | 'latestInputToCommittedAim' | 'practiceInputToApply'
    | 'tickRun' | 'tickEntry'
    | 'captchaWait' | 'captchaFgWait' | 'captchaExec' | 'rafStall' | 'fgRaf' | 'fgSubmit';
/* the world frame step's phases and the whole step (clientProfiler.recordPhase / recordStep) */
type LmNetPhaseName = LmFramePhase | 'step';
/* tileQOverdue: the Full Map tile queue's messages handled past a slice's budget in this capture;
 * epoch: the capture's number; phases / step: the world frame step (profiler on); problems: counts;
 * raf*: the RAF chain's breaks, skipped callbacks and (with setExpectedRafHz) its intervals on or off
 * whole periods; textureUploads: lmCounters' uploads in this capture; labels: what a row measures */
type LmNetReport = {
    /* #225 PROF-06: sinceMs is the capture's duration, frozen at its stop (null: none); state; manual: started by hand */
    on: boolean; epoch: number; sinceMs: number | null; state: 'idle' | 'capturing' | 'stopped'; manual: boolean; roles: Record<string, LmNetRoleReport>; cursorSends: number; cursorNoSend: number; tileQOverdue: number;
    phases: Record<LmFramePhase, LmNetRow | null>; step: LmNetRow | null;
    problems: { prepSceneCaught: number; prepNoContext: number; invalidInputStamp: number };
    rafDiscontinuity: number; rafSkipped: number; rafAligned: number; rafUnaligned: number; expectedRafHz: number | null;
    /* #225 PROF-09 / PROF-11: the breaks by kind, the skips by kind, failed frames, loop probe ticks while hidden */
    rafBreaks: { visibility: number; clock: number; stall: number }; rafLimited: number; rafHeld: number; rafFailed: number; loopInterrupted: number;
    /* lmCounters' uploads in the capture (to its stop; null: no lmCounters or no capture) */
    textureUploads: number | null;
    aimDiscarded: number; aimUnverified: number; aimPractice: number;
    /* #225 PROF-01: the discarded tokens by reason; legacy inputToSend starts and Practice inputs discarded (stale) */
    aimDiscardedBy: { age: number; focus: number; socket: number; generation: number; life: number };
    inputToSendDiscarded: number; practiceInputDiscarded: number;
    /* #225 PROF-02: accepted main worlds coalesced into a later one's applyToSubmit sample, and ones not timed (a transition first) */
    applyCoalesced: number; applyToSubmitInvalidated: number;
    /* #225 PROF-12: accepted moves by source (synthetic: made with no source event, not timed from an input) */
    inputSources: { mouse: number; touch: number; pen: number; other: number; synthetic: number };
    labels: Readonly<Record<string, string>>;
    /* #225 PROF-03: each row's unit (default: ms), the histogram's resolution, the invalid samples per metric */
    units: Readonly<Record<string, string>>; histogram: Readonly<LmNetHistInfo>; invalid: Record<string, number>;
    /* #225 3A: frame stability and refresh-aware performance */
    frames: LmNetFramesReport;
    /* #225 3C: input responsiveness of the actions, focus switches and the aim */
    actions: LmNetActionsReport;
    /* #225 3D: Multibox and Full Map scale */
    scale: LmNetScaleReport;
    /* #225 3E: network and transport */
    transport: LmNetTransportReport;
} & Record<LmNetExtraName, LmNetRow | null>;
/* #225 3E: one connection's milestones after its open (ms; null: not reached in this capture) */
interface LmNetMilestone { firstWorldUpdateMs: number | null; firstWorldFrameMs: number | null; playAllowedMs: number | null; }
/* one game connection role (main, unitCtl, unit, spect, tile): messages received, bytes in and out (the messages
 * lmSendCipherSequence queued) and per second, the receipt interval, the accepted (main) or applied world interval,
 * the send backlog (peak KiB at the periodic aim runs, runs over 16 KiB, episodes) and the verified round trip (main only) */
interface LmNetTransportScope {
    messages: number; bytesIn: number; bytesOut: number; bytesInPerSecond: number | null; bytesOutPerSecond: number | null;
    receiptInterval: LmNetRow | null; acceptedInterval: LmNetRow | null;
    /* open: episodes not ended yet (at the stop: incomplete, not timed) */
    backpressure: { peakKiB: number | null; runsOver: number; episodes: LmNetRow | null; open: number };
    rtt: { verified: LmNetRow | null; variation: LmNetRow | null; approximate: number; source: string } | null;
}
/* one relay socket of the relay wrapper (delta: Delta's primary relay; agile: the Agile relay): messages, bytes in, receipt
 * interval, closes, recovery (a close to the next open), down now, the Agile keepalive's round trip */
interface LmNetRelayScope {
    messages: number; bytesIn: number; bytesInPerSecond: number | null; receiptInterval: LmNetRow | null; closes: number; recovery: LmNetRow | null; down: boolean;
    rtt: { verified: LmNetRow | null; variation: LmNetRow | null; source: string } | null;
}
interface LmNetTransportReport {
    scopes: Record<string, LmNetTransportScope>;
    /* the relay sockets, the bytes the application handed to the relay, and the wrapper's state flags (null: no wrapper) */
    relay: { sockets: Record<string, LmNetRelayScope>; bytesOut: number; bytesOutPerSecond: number | null; mode: string | null; transportOpen: boolean | null; protoReady: boolean | null; roomRegistered: boolean | null };
    /* Voice: an anonymous aggregate of the peers' samples of voice-room.js' speaking poll (noSample: a pass without one) */
    voice: { samples: number; noSample: number; jitter: LmNetRow | null; rtt: LmNetRow | null; jitterBufferDelay: LmNetRow | null; packetsLost: number; packetsReceived: number; lossRatio: number | null; source: string };
    /* the main connection's lmConnState steps in the capture: unexpected closes, intentional disconnects, recoveries, give-ups, connects */
    connection: { state: string | null; interruptions: number; intentional: number; recovered: number; gaveUp: number; connects: number; down: boolean; recovery: LmNetRow | null; connectToOpen: LmNetRow | null };
    /* #225 PROF-R13: 'live' while capturing, 'stop' (frozen at the stop: endpoint state and marks up to it), 'none' (idle: no state) */
    endpoint: 'live' | 'stop' | 'none';
    /* the connections opened in the capture (the last 8; null: no user timing) */
    milestones: LmNetMilestone[] | null;
}
/* #225 3D: one local slot (P1 the main connection, P2..P6 the units): its socket messages and their CPU (cb), those handled
 * while it was the player in control (active) and the rest (inactive), its applied updates and their CPU, received bytes,
 * connection generations after its first, the CPU per second of capture (null under 1 s), per message and per update,
 * and the accepted-world age at its periodic aim runs */
interface LmNetSlotReport {
    messages: number; cbMs: number; activeMessages: number; activeCbMs: number; inactiveCbMs: number; updates: number; applyMs: number; bytes: number; generations: number;
    msPerSecond: number | null; activeMsPerSecond: number | null; inactiveMsPerSecond: number | null; msPerMessage: number | null; msPerUpdate: number | null; worldAge: LmNetRow | null;
    /* its last 4 connection generations in order (generation number, messages, CPU, updates); generationsDropped: older ones */
    byGeneration: LmNetSlotGeneration[]; generationsDropped: number;
}
interface LmNetSlotGeneration { generation: number; messages: number; cbMs: number; updates: number; }
/* #225 3D: the duplicate physical-cell estimate (on demand over LM.cells): cells counted, connections they came from, server
 * ids held by 2 or more connections, the copies beyond one per such id, the copies the hide step hid as twins, copies / cells */
interface LmNetHud { on: boolean; fps: number | null; p99Interval: number | null; rtt: number | null; inputToSend: number | null; stallsPerMinute: number | null; worldAge: number | null; }
interface LmNetDupEstimate { available: boolean; eligible: boolean; cells: number; sources: number; sharedIds: number; copies: number; hidden: number; ratio: number | null; coverage: string; }
interface LmNetScaleReport {
    slots: Record<string, LmNetSlotReport>;
    /* units now (window.spects), the ones with messages in the capture, their CPU per second, per unit */
    /* now: units at the end (the stop; null: idle); start; exposureS: unit-seconds present in the capture (the loop probe's
     * 50 ms samples), perUnitMsPerSecond: the units' CPU over it */
    units: { now: number | null; start: number | null; measured: number; exposureS: number | null; cbMsPerSecond: number | null; perUnitMsPerSecond: number | null };
    /* the shared net tick: a run, an entry, the wait of each rank's entries (main, P2..P6, spect, tile) */
    tick: { run: LmNetRow | null; entry: LmNetRow | null; wait: Record<string, LmNetRow | null> };
    /* lmCounters' deltas in the capture (null: unavailable) and per minute of it */
    handoffs: { handoffs: number | null; gaps: number | null; transferRefused: number | null; perMinute: number | null; handoffsPerMinute: number | null };
    tileQueue: { tiles: number | null; tilesStart: number | null; exposureS: number | null; wait: LmNetRow | null; depth: LmNetRow | null; slice: LmNetRow | null; overdue: number; shed: number | null; renewals: number | null; renewalsPerMinute: number | null;
        cbMsPerSecond: number | null; perTileMsPerSecond: number | null; msPerUpdate: number | null; updatesPerSecond: number | null };
    aimDeferred: number | null;
    duplicates: LmNetDupEstimate;
    endpoint: 'live' | 'stop' | 'none';
}
/* #225 3A: one refresh class's budget (class: 60 / 120 / 144 / 165 / 240 Hz; fpsCap: the FPS limit; configured:
 * setExpectedRafHz): the foreground submission intervals past budget + min(1 ms, 15 %) of intervals, and the
 * callbacks whose CPU exceeded the budget of callbacks (hz / budgetMs null: that budget is not set now) */
interface LmNetBudgetRow { hz: number | null; kind: 'class' | 'fpsCap' | 'configured'; budgetMs: number | null; intervals: number; intervalOver: number; callbacks: number; cpuOver: number; }
/* one exclusive scope over the measured frames: its ms, mean per frame (null: no frame), max, share of the callback CPU */
interface LmNetExcRow { ms: number; mean: number | null; max: number; share: number | null; }
/* #225 3C: one action kind (window.core.act's method): queued on the socket, applied by a Practice stand-in, refused
 * by reason (cancelled: bound to another player, socket, connection, life or focus than now), the input source of
 * each act (scheduled: no input event, a macro step or a held feed's repeat) and its input event to the enqueue */
interface LmNetActionKind {
    queued: number; practice: number;
    refused: { noTarget: number; cancelled: number; socketClosed: number; notAlive: number; notReady: number; sendRefused: number };
    sources: Record<string, number>; inputToEnqueue: LmNetRow | null;
}
interface LmNetActionsReport {
    kinds: Record<string, LmNetActionKind>;
    /* the input event to the act (dispatch, routing) and the act to its enqueue (lookup, send) */
    dispatch: LmNetRow | null; call: LmNetRow | null;
    /* split macros by kind (double / triple / split16 / other): completed, cancelled, expired (a split > 150 ms late), refused, threw */
    macros: Record<string, Record<string, number>>; macroStepLate: LmNetRow | null;
    feed: { release: LmNetRow | null; releases: number; releasesHeldElsewhere: number; releasesIdle: number; missedRepeats: number };
    focus: { switches: number; toFirstAim: LmNetRow | null; superseded: number; expired: number; pending: boolean; sources: Record<string, number> };
    /* coalesced: accepted moves folded into an open aim token; discarded / unverified: the token's (aimDiscardedBy) */
    aim: { coalesced: number; discarded: number; unverified: number };
}
interface LmNetFramesReport {
    /* fgRaf / fgSubmit (stalls included), the callback CPU (rafCpu) and render CPU (renderCpu) */
    rafInterval: LmNetRow | null; submitInterval: LmNetRow | null; callbackCpu: LmNetRow | null; renderCpu: LmNetRow | null;
    /* 1 % / 0.1 % low FPS: 1000 / the P99 / P99.9 foreground submission interval, null below minN1 / minN01 intervals */
    lows: { fps1: number | null; fps01: number | null; n: number; minN1: number; minN01: number };
    budgets: LmNetBudgetRow[];
    /* estimatedHz: 1000 / the median steady RAF interval (2..50 ms, 0.05 ms bins, 30 or more; whole Hz); onClass: within 3 % of nearestClass (else a cap,
     * variable refresh or a throttled display) */
    refresh: { configuredHz: number | null; capHz: number | null; estimatedHz: number | null; nearestClass: number | null; onClass: boolean | null };
    /* foreground RAF intervals over 50 / 100 / 250 / 500 ms, the worst, the eligible foreground time and the intervals
     * over 250 ms per minute of it (null under 1 s) */
    stalls: { over50: number; over100: number; over250: number; over500: number; worstMs: number | null; eligibleMs: number; freezesPerMinute: number | null };
    /* the callbacks' outcomes: submitted by PixiJS, shown by Canvas, failed (no prepared scene), FPS-limit skips, Replay holds */
    outcomes: { submitted: number; canvas: number; failed: number; limited: number; held: number };
    /* per-scope exclusive CPU of the measured frame callbacks; unattributedMs: renderOther + callbackOther; clamped:
     * a parent shorter than its children */
    exclusive: { frames: number; callbackMs: number; unattributedMs: number; clamped: number; scopes: Record<string, LmNetExcRow> };
}
interface LmClientNet {
    roles: string[];
    extra: LmNetExtraName[];
    stages: string[];
    phases: LmNetPhaseName[];
    /* the capture's number (one more at each start / reset) */
    readonly epoch: number;
    /* the histogram sets of another owner (clientProfiler.gpu): a set of n metrics, its clear, a sample of
     * metric m (not a finite number >= 0: invalid), its row, the invalid samples per name */
    histNew(n: number): LmHistSet;
    histClear(s: LmHistSet): void;
    histPut(s: LmHistSet, m: number, ms: number): void;
    /* a finite number rounded and clamped to lo..hi, else d (the one owner; profiler.js gpu takes it) */
    clampInt(v: unknown, d: number, lo: number, hi: number): number;
    histRow(s: LmHistSet, m: number): LmNetRow | null;
    histInvalid(s: LmHistSet, names: readonly string[]): Record<string, number>;
    /* auto: the developer mode's switch (sync) */
    start(auto?: boolean): void;
    stop(auto?: boolean): void;
    packet(c: LmNetSource, t0: number, v?: { readonly byteLength: number } | null): void;
    error(c: LmNetSource): void;
    /* a socket message of c arrived (quarantined: a #116 quarantined tile's); returns its time */
    receive(c: LmNetSource, quarantined?: boolean): number;
    /* an accepted world update of c (main) */
    commit(c: LmNetSource): void;
    /* stage s: 0 shift, 1 lz4, 2 check */
    stage(c: LmNetSource, s: number, t0: number): void;
    apply(c: LmNetSource, t0: number): void;
    /* an accepted mousemove (t0: its handler's start) */
    input(e: Event, t0?: number): void;
    /* a cursor send of c: 1 sent (verified), 0 not sent, 2 sent without a verified result */
    aim(c: LmNetSource, outcome: 0 | 1 | 2): void;
    /* a run of c's cursor timer (ctl: the player in control); returns its time */
    tick(c: LmNetSource, ctl: boolean): number;
    sent(went: boolean): void;
    frame(ms: number): void;
    phase(name: LmNetPhaseName, ms: number): void;
    /* a renderFrame scope of a legacy row (0 grid, 1 physics, 2 cellScene, 3 ringsHud): the frame's exclusive CPU (#225 3A) */
    scope(k: 0 | 1 | 2 | 3, ms: number): void;
    /* 0 prepSceneCaught, 1 prepNoContext, 2 invalidInputStamp */
    prob(i: 0 | 1 | 2): void;
    /* an outer scope of the frame: 0 overlay, 1 pixiSubmit, 2 afterFrame */
    span(k: 0 | 1 | 2, t0: number, t1: number): void;
    /* the RAF rows (drawRender.render): entry (ts: the RAF time, 0 none; cap: the FPS limit) returns
     * its time; a submitted / Canvas frame (tB: its present's end, -1 none); the exit (skipped: a
     * hold or limiter skip); a broken chain (visibilitychange) */
    rafIn(ts: number, cap: number): number;
    rafSubmit(ts: number, tB: number): void;
    /* skipped: 1 an FPS-limit skip, 2 a Replay Studio hold, true either (#225 PROF-09) */
    rafOut(t0: number, skipped: boolean | 0 | 1 | 2): void;
    /* a drawn frame that failed (no prepared scene) */
    rafFail(): void;
    rafBreak(): void;
    setExpectedRafHz(hz: number | null): boolean;
    /* the configured refresh (setExpectedRafHz; null: none), without a report */
    expectedRafHz(): number | null;
    /* #225 3G: the developer HUD's compact rows (null: no sample) */
    hud(): LmNetHud;
    /* the Full Map tile queue (spect.js Spect._lmTQRun): a message's wait (ms) at the start of its
     * handling (at: when it was queued); a slice: messages queued at its start, its ms, its overdue messages */
    tileQWait(ms: number, at?: number): void;
    tileQSlice(depth: number, ms: number, late: number): void;
    /* the shared 40 ms net tick (spect/net-tick.js, #136 LAT-00): a whole run's ms, one entry's ms */
    tickRun(ms: number): void;
    /* #225 3D: rank (net-tick.js) and wait (the run's start to the entry's start) for the tick entry wait per rank */
    tickEntry(ms: number, rank?: number, wait?: number): void;
    /* #225 3E: bytes of c's message queued (lmSendCipherSequence); a verified round trip (k 0 main native ping, 1 Agile
     * keepalive; approx: a pong without an id); a relay socket's message (k 0 Delta's primary, 1 Agile), close and open;
     * bytes handed to the relay; the main connection's state step; a Voice peer sample (jitter ms, rtt ms or -1, lost and
     * received deltas, jitter-buffer ms or -1) and a pass without one */
    out(c: LmNetSource, n: number): void;
    rtt(k: number, ms: number, approx?: boolean): void;
    relay(k: number, n: number): void;
    relayClose(k: number): void;
    relayOpen(k: number): void;
    relayOut(n: number): void;
    conn(state: string, why: string): void;
    voice(jitterMs: number, rttMs: number, lost: number, received: number, jitterBufferMs: number): void;
    voiceNone(): void;
    /* the one reCAPTCHA v3 widget (engine/captcha.js, #136 DEP-01): a check asked at t0 starts its
     * execute() now (cls: its queue class, 0 the player you control); an execute() started at t0 ended */
    captchaWait(cls: number, t0: number): void;
    captchaExec(t0: number): void;
    report(): LmNetReport;
    reset(): void;
    /* #225 3B: the freeze recorder */
    freeze: LmFreezeRecorder;
    /* #225 3C: window.core.act's outcome (0 queued, -1 Practice, 1..6 its refusal) of method m entered at a0; a split
     * macro of n splits ended (why 0..4); a macro step's lateness; a held feed's release (0 stopped, 1 held elsewhere,
     * 2 none ran) and its missed repeats; a focus switch */
    act(m: string, r: number, a0: number): void;
    macro(n: number, why: number): void;
    macroStep(ms: number): void;
    feedRelease(kind: number): void;
    feedMissed(n: number): void;
    focus(): void;
}

/* #225 3B: the freeze recorder (profiler-net.js). One sealed incident: its stall [s0, s1] (performance.now() ms),
 * window [from, until], the stalls that joined it, sealed before its window ended (partial), a ring overwritten
 * before the window's start (truncFrames / truncEvents), the context at the seal, its copy of the two rings
 * (frames: RAF time, entry, and FC numbers each; events: start, ms, value, kind) and its analysis once made */
interface LmFreezeIncident {
    /* the recorder run it was recorded in (#225 PROF-R16) */
    run: number;
    manual: boolean; s0: number; s1: number; from: number; until: number; stalls: number; partial: boolean; truncFrames: boolean; truncEvents: boolean;
    context: LmProfileContext | null;
    fT: Float64Array; fIn: Float64Array; fD: Float32Array; eT: Float64Array; eV: Float32Array; eW: Float32Array; eK: Uint8Array;
    analysis: LmFreezeAnalysis | null;
}
/* the stall against what was measured in it: measuredMs (the merged spans), unattributedMs (the rest, the idle wait for
 * the next refresh included), the largest observed contributor (its overlap and share of the stall), the confidence
 * and every contributor's overlap ms; the window's frames, socket messages per role, accepted main worlds (their
 * largest gap, the world's age at the stall's end), tile queue slices, inputs, the send backlog, visibility changes
 * and long tasks (where the browser reports them) */
interface LmFreezeScopeStat {
    stage: string; stageId: number; role: string; inclusiveMs: number; exclusiveMs: number; overlapMs: number;
    parentStage?: string; failed?: boolean; measurementFrame?: string;
}
interface LmFreezeAnalysis {
    stallMs: number; stalls: number; measuredMs: number; unattributedMs: number;
    largest: { name: string; ms: number; share: number } | null; confidence: 'high' | 'medium' | 'low' | 'none'; contributors: Record<string, number>;
    frames: { n: number; drawn: number; limited: number; held: number; failed: number; maxGapMs: number; maxCpuMs: number; textureUploads: number; textureUploadsInStall: number };
    sockets: Record<string, { messages: number; maxMs: number }>;
    commits: { count: number; maxGapMs: number; ageAtStallEndMs: number | null };
    tileQueue: { slices: number; maxDepth: number; maxMs: number };
    input: { n: number; maxDispatchMs: number | null; maxHandlerMs: number };
    outBufferedMaxKiB: number | null; visibilityChanges: number;
    longTasks: { supported: boolean; count: number; inStall: number; ms: number };
    topScopes?: LmFreezeScopeStat[];
    cpuProfiler?: 'sampled' | 'unavailable';
}
interface LmFreezeIncidentReport {
    run: number;
    manual: boolean; stallMs: number; windowMs: number; preMs: number; stalls: number; partial: boolean;
    truncated: { frames: boolean; events: boolean }; sizes: { frames: number; events: number };
    context: LmProfileContext | null; analysis: LmFreezeAnalysis;
}
interface LmFreezeReport {
    on: boolean; collecting: boolean; settings: { triggerMs: number; maxIncidents: number; preMs: number; postMs: number };
    capacity: { frames: number; events: number }; pending: boolean; dropped: number; longTaskSupported: boolean; incidents: LmFreezeIncidentReport[];
}
interface LmFreezeRecorder {
    readonly on: boolean;
    readonly diagnosticOnly?: boolean;
    setDiagnosticEnabled?(on: boolean): void;
    /* triggerMs 50..5000 (250), maxIncidents 1..8 (4), preMs 1000..5000 (5000), postMs 500..2000 (2000) */
    start(o?: { triggerMs?: number; maxIncidents?: number; preMs?: number; postMs?: number; jsProfiler?: boolean }): void;
    stop(): void;
    /* an incident now, by hand (false: the recorder is off) */
    mark(): boolean;
    report(): LmFreezeReport;
    /* #264 DCE-22: summarize measured slow-scopes overlapping [s0, s1] in performance.now() time */
    summarizeInterval?(s0: number, s1: number): LmDiagFreezeSummary | null;
    /* #264 DCE-22: bounded opt-in synchronous slow-scope markers (no-op unless freeze recorder is on) */
    enterScope?(stageId: number, roleId?: number): number;
    /* #326: a net-tick entry that ran ms (rank: 0 main, 2..54 a unit, 100 spectators, 200 tiles) and ended at t (performance.now()); 8 ms and more are kept */
    noteSlowStep?(rank: number, ms: number, t: number): void;
    leaveScope?(token: number, failed?: boolean): void;
    setLoafListener?(fn: ((info: { t0: number; t1: number; scripts: LmDiagLoafScript[] }) => void) | null): void;
    /* the local versioned JSON (schema lm-freeze), only when asked */
    export(): string;
    reset(): void;
}

/* clientProfiler.gpu (115 P22): the GPU time of the present's labelled partial scopes (profiler.js) */
type LmGpuScope = 'grid' | 'ghost' | 'stage';
type LmGpuDrop = 'disjoint' | 'lost' | 'stale' | 'timeout' | 'beginFail' | 'endFail' | 'allocFail';
type LmGpuFail = 'foreignActive' | 'skippedFull';
type LmGpuUnavailable = 'no-extension' | 'webgpu' | 'canvas';
type LmGpuCounter = LmGpuDrop | LmGpuFail | 'late' | 'unavailable' | 'invalid';
/* sealed: the window closed and its drain ended (later results are late); available: a query was
 * issued and no reason says otherwise; a scope's row is null without a sample, never 0 */
interface LmGpuReport {
    /* #225 PROF-05: the capture's state and its result kind; the valid samples of all scopes */
    status: 'not-started' | 'capturing' | 'draining' | 'unavailable' | 'no-samples' | 'sealed'; samples: number;
    on: boolean; draining: boolean; epoch: number; sealed: boolean; frames: number; pending: number;
    available: boolean; reason: LmGpuUnavailable | 'not-started' | null;
    partial: true; complete: false;
    scopes: Record<LmGpuScope, LmNetRow | null>;
    counters: Record<LmGpuCounter, number>;
    note: string;
}
interface LmClientGpu {
    /* a bounded capture: frames (600; 1..3600) or ms (10000; 100..60000), whichever ends first */
    start(o?: { frames?: number; ms?: number }): void;
    stop(): void;
    /* the render side (render-pixi-gl.js _lmTimerBegin / _lmTimerEnd / _lmTimerPoll): a ring slot for
     * a query of label on context generation gen (-1: none), its end, its result (ns), a drop */
    issue(label: LmGpuScope, gen: number): number;
    /* #225 PROF-04: the id of slot i's issue (never reused); ended, result and a render-side drop name it */
    issueId(i: number): number;
    ended(i: number, id: number): void;
    result(i: number, ns: number, gen: number, id: number): void;
    drop(i: number, why: LmGpuDrop, id?: number): void;
    dropAll(why: LmGpuDrop): void;
    fail(why: LmGpuFail): void;
    unavailable(r: LmGpuUnavailable): void;
    /* a slot's state: 0 free, 1 issued, 2 ended */
    slot(i: number): number;
    pending(): number;
    /* each recorded frame while gpuOn (recordFrame): the window, the drain's seal, the age timeout */
    frame(): void;
    report(): LmGpuReport;
    reset(): void;
}

/* clientProfiler */

/* the parts with a 120-sample history; every one but cpu is a time (ms) with last / avg / min / max */
type LmProfPart = 'frame' | 'cpu' | 'webgl' | 'packet' | 'physics' | 'grid' | 'text' | 'minimap' | 'lb' | 'step';
type LmProfTimed = Exclude<LmProfPart, 'cpu'>;
type LmProfAvgKey = `${LmProfTimed}AvgMs` | 'cpuAvgPct';
/* the averages are strings (toFixed; '-': no sample in the window), the last values numbers, min / max of the
 * same window (null: no sample; #225 PROF-10) */
type LmProfStats = { [P in LmProfTimed as `${P}Ms`]: number }
    & { [P in LmProfTimed as `${P}MinMs` | `${P}MaxMs`]: number | null }
    & { [P in LmProfTimed as `${P}AvgMs`]: string }
    & { cpuPct: number; cpuAvgPct: string; frameCount: number; packetCount: number };
/* a ring of the last 120 samples (oldest at head - n) */
interface LmProfRing { buf: Float64Array; head: number; n: number; }
/* the phases of the world frame step (core/world/frame-step.js lmWorldFrameStep), in its order */
type LmFramePhase = 'move' | 'camera' | 'cursor' | 'sort' | 'hide' | 'dl' | 'compare' | 'chat';
interface LmClientProfiler {
    enabled: boolean;
    hudVisible: boolean;
    hudEl: HTMLElement | null;
    _lastFrameTs: number;
    counters: LmCounters;
    net: LmClientNet;
    netOn: boolean;
    /* 115 P22: 0 off, 1 capturing, 2 draining (no new query; the issued ones polled until sealed) */
    gpuOn: 0 | 1 | 2;
    gpu: LmClientGpu;
    /* #225 section 2: the one capture contract and its versioned report */
    capture: LmProfileCapture;
    /* #225 3B: the freeze recorder (= net.freeze) */
    freeze: LmFreezeRecorder;
    /* #225 3F: the on-demand resource snapshots */
    resources: LmResourceSnapshots;
    isEnabled(): boolean;
    sync(): void;
    /* the developer mode's last switch state sync acted on (#225 PROF-06: on its changes only) */
    _autoNet: boolean;
    stats: LmProfStats;
    /* the samples in each part's window (PROF-10), made with the averages */
    windowN: Record<string, number>;
    /* the last time (ms) of each phase of the world frame step */
    phases: Record<LmFramePhase, number>;
    _history: Record<string, LmProfRing>;
    /* the stats key of each part's average (keys: LmProfPart; read with for-in) */
    _avgKeys: Record<string, LmProfAvgKey>;
    _hudAt: number;
    _push(cat: LmProfPart, ms: number): void;
    _avg(cat: string): string;
    _refreshAvgs(): void;
    _recordMetric(cat: LmProfTimed, msKey: `${LmProfTimed}Ms`, ms: number): void;
    /* the profiler switched on: every window, last value and count empty again (PROF-10) */
    _legacyReset(): void;
    recordFrame(ms: number): void;
    recordWebGL(ms: number): void;
    recordPacket(ms: number): void;
    recordPhysics(ms: number): void;
    recordGrid(ms: number): void;
    recordText(ms: number): void;
    recordMinimap(ms: number): void;
    recordLeaderboard(ms: number): void;
    /* the phase that started at start (performance.now()); returns its end */
    recordPhase(name: LmFramePhase, start: number): number;
    /* the whole world frame step (step) */
    recordStep(ms: number): void;
    toggleHUD(): void;
    _createHUD(): void;
    _updateHUD(): void;
    /* #225 3G: the role timing's compact HUD rows (HTML; '' while the role timing is off) */
    _hudRows(): string;
    printReport(): void;
}

/* #225 section 2: clientProfiler.capture, the one capture contract and its versioned report (schema lm-profile) */
/* what a capture ran in, at its start and its end (no player-identifying data): the renderer actually used
 * (pixi-webgl / pixi-webgpu / pixi-canvas / canvas2d), mode, units and tiles in window.spects, page visibility,
 * DPR and canvas size, the FPS cap, the configured refresh (unknown without setExpectedRafHz), the GL context
 * generation, the main connection's generation and the relevant settings (renderBackend, glAntialias,
 * jellyPhisycs, dyingLight, showGrid joined) */
interface LmProfileContext {
    renderer: string; mode: 'live' | 'practice' | 'replay'; units: number; tiles: number; visibility: string;
    dpr: number; width: number; height: number; fpsCap: number; refreshHz: number | null; refreshSource: 'configured' | 'unknown';
    glGen: number; connection: number; settings: string;
}
/* a legacy HUD row in the report: its window's samples, mean, min, max (null: none) */
interface LmProfileLegacyRow { n: number; mean: number | null; min: number | null; max: number | null; }
interface LmProfileReport {
    schema: 'lm-profile'; version: 1; state: 'idle' | 'capturing' | 'stopped';
    durationMs: number | null; boundedMs: number | null; build: number | null;
    context: { start: LmProfileContext | null; end: LmProfileContext };
    /* comparable: a start context and no change; incomparable: the context keys that changed, and visibility / replayHold / focus breaks */
    comparable: boolean; incomparable: string[];
    /* net null: a direct net.start() / net.reset() superseded the capture (incomparable 'superseded', #229 PROF-A01) */
    net: LmNetReport | null; gpu: LmGpuReport | null; legacy: Record<string, LmProfileLegacyRow> | null;
    /* lmCounters' changes during the capture (only the nonzero ones) */
    counters: Record<string, number>;
    /* #225 3B: the freeze recorder's report when it is on or holds incidents (else null) */
    freeze: LmFreezeReport | null;
    /* #225 3F: the resource snapshots' comparison when any was taken (else null) */
    resources: LmResourceCompare | null;
    notes: string;
}
interface LmProfileCapture {
    readonly state: 'idle' | 'capturing' | 'stopped';
    /* the context now (#225 3B) */
    context(): LmProfileContext;
    /* ms: a bounded capture (100 .. 3 600 000); gpu: also a GPU capture (true, or its own options) */
    start(o?: { ms?: number; gpu?: boolean | { frames?: number; ms?: number } }): void;
    stop(): void;
    reset(): void;
    snapshot(): LmProfileReport;
    /* #225 3G: the snapshot as a bounded, versioned, sanitized JSON string, made only when called (nothing sent or stored) */
    export(): string;
}

/* #225 3F: clientProfiler.resources, low-frequency resource snapshots taken by hand (one call, one record,
 * at most 32 kept), from the existing owners only: world lists, connections and their send backlog, the
 * Full Map tile queue, the PixiJS texture estimate and caches, the scene graph's node count (a bounded
 * walk), lmCounters' texture uploads and the JS heap where the browser reports it. null: not available */
/* #229 PROF-A05: highWater (a largest-so-far mark such as tileQ.peakBytes), incomplete (pixi node counts of a cut walk) */
type LmResourceVerdict = 'stable' | 'boundedRetention' | 'potentialLeak' | 'cumulative' | 'highWater' | 'incomplete' | 'insufficient';
interface LmResourceRecord {
    label: string; atMs: number; mode: 'live' | 'practice' | 'replay'; conn: string; playing: boolean;
    values: Record<string, number | null>;
}
interface LmResourceKeyCompare {
    n: number; first: number | null; last: number | null; min: number | null; max: number | null;
    /* the lowest value of each third of the snapshots in order (a floor that keeps rising: potentialLeak) */
    floors: (number | null)[]; slack: number; verdict: LmResourceVerdict;
}
interface LmResourceCompare {
    schema: 'lm-resources'; version: 1; snapshots: number; dropped: number;
    labels: string[]; keys: Record<string, LmResourceKeyCompare>;
    potentialLeaks: string[]; notes: string;
}
interface LmResourceSnapshots {
    readonly max: number;
    snapshot(label?: string): LmResourceRecord;
    list(): LmResourceRecord[];
    compare(): LmResourceCompare;
    reset(): void;
}

/* the globals profiler.js defines (absent before it loads, as lmCounters) */
interface Window {
    clientProfiler?: LmClientProfiler;
    /* clientProfiler.net (profiler-net.js, loaded right before profiler.js, which reads it) */
    _lmProfilerNet: LmClientNet;
    /* #225 3C: engine/gamepad.js's sample time (Gamepad.timestamp) while it runs that sample's actions (0: none) */
    _lmPadInputTs?: number;
    lmProtocolAudit?: LmProtocolAudit;
    lmConnState?: () => LmConnStateInfo | null;
}
