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

/* a connection the role timing reads: window.legendmod (role main) or a spect.js socket (player
 * true: unitCtl / unit by number; else tile when it has one, else spect). _lmNetAt / _lmNetTick are
 * written by net.apply / net.tick, undefined before the first. */
interface LmNetSource {
    player?: boolean | undefined;
    number?: number | undefined;
    tile?: unknown;
    _lmNetAt?: number | undefined;
    _lmNetTick?: number | undefined;
}
/* one metric: samples, mean, bucket-top percentiles and max (ms, 3 decimals) */
interface LmNetRow { n: number; mean: number; p50: number; p95: number; p99: number; max: number; }
interface LmNetRoleReport {
    bytes: number; errors: number;
    cb: LmNetRow | null; apply: LmNetRow | null; gap: LmNetRow | null;
    shift: LmNetRow | null; lz4: LmNetRow | null; check: LmNetRow | null;
}
type LmNetExtraName = 'cursorLate' | 'inputToSend' | 'inputDelay' | 'loopLag' | 'renderCpu' | 'frameGap'
    | 'tileQWait' | 'tileQDepth' | 'tileQSlice' | 'tileQSlices';
/* tileQOverdue: the Full Map tile queue's messages handled past a slice's budget in this capture */
type LmNetReport = {
    on: boolean; sinceMs: number; roles: Record<string, LmNetRoleReport>; cursorSends: number; cursorNoSend: number; tileQOverdue: number;
} & Record<LmNetExtraName, LmNetRow | null>;
interface LmClientNet {
    roles: string[];
    extra: LmNetExtraName[];
    stages: string[];
    /* auto: the developer mode's switch (sync) */
    start(auto?: boolean): void;
    stop(auto?: boolean): void;
    packet(c: LmNetSource, t0: number, v?: { readonly byteLength: number } | null): void;
    error(c: LmNetSource): void;
    /* stage s: 0 shift, 1 lz4, 2 check */
    stage(c: LmNetSource, s: number, t0: number): void;
    apply(c: LmNetSource, t0: number): void;
    input(e: Event): void;
    /* a run of c's cursor timer (ctl: the player in control); returns its time */
    tick(c: LmNetSource, ctl: boolean): number;
    sent(went: boolean): void;
    frame(ms: number): void;
    /* the Full Map tile queue (spect.js Spect._lmTQRun): a message's wait (ms) at the start of its
     * handling; a slice: messages queued at its start, its ms, its overdue messages */
    tileQWait(ms: number): void;
    tileQSlice(depth: number, ms: number, late: number): void;
    report(): LmNetReport;
    reset(): void;
}

/* clientProfiler */

/* the parts with a 120-sample history; every one but cpu is a time (ms) with last / avg / min / max */
type LmProfPart = 'frame' | 'cpu' | 'webgl' | 'packet' | 'physics' | 'grid' | 'text' | 'minimap' | 'lb' | 'step';
type LmProfTimed = Exclude<LmProfPart, 'cpu'>;
type LmProfAvgKey = `${LmProfTimed}AvgMs` | 'cpuAvgPct';
/* the averages are strings (toFixed), the rest numbers (min 999: no sample yet) */
type LmProfStats = { [P in LmProfTimed as `${P}Ms` | `${P}MinMs` | `${P}MaxMs`]: number }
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
    isEnabled(): boolean;
    sync(): void;
    stats: LmProfStats;
    /* the last time (ms) of each phase of the world frame step */
    phases: Record<LmFramePhase, number>;
    _history: Record<string, LmProfRing>;
    /* the stats key of each part's average (keys: LmProfPart; read with for-in) */
    _avgKeys: Record<string, LmProfAvgKey>;
    _hudAt: number;
    _push(cat: LmProfPart, ms: number): void;
    _avg(cat: string): string;
    _refreshAvgs(): void;
    _recordMetric(cat: LmProfTimed, msKey: `${LmProfTimed}Ms`, avgKey: `${LmProfTimed}AvgMs`, minKey: `${LmProfTimed}MinMs`, maxKey: `${LmProfTimed}MaxMs`, ms: number): void;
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
    printReport(): void;
}

/* the globals profiler.js defines (absent before it loads, as lmCounters) */
interface Window {
    clientProfiler?: LmClientProfiler;
    /* clientProfiler.net (profiler-net.js, loaded right before profiler.js, which reads it) */
    _lmProfilerNet: LmClientNet;
    lmProtocolAudit?: LmProtocolAudit;
    lmConnState?: () => LmConnStateInfo | null;
}
