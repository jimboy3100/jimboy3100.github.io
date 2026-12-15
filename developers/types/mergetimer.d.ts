/* Types of the merge timing state (LMexpress/engine/mergetimer.js, window.MergeTimerController). */

/* The legacy projection of one main-player cell, kept in window.playerCellsId[cell id] (created as
 * [] by engine/core/settings/theme-presets.js). mergetimer.js is its one writer while the seconds
 * timer is on (the merge fields and historyMass, one sample per accepted update); anti.js reads
 * historyMass. The engine reads the merge time from MergeTimerController, not from here. */
interface LmMergeCellData {
    historyMass?: number[];
    mergeTime?: number | null;
    _mergeDeadline?: number | null;
    _mergeDurationSec?: number;
    _mergeState?: 'idle' | 'counting';
    _mergeTriggerActive?: boolean;
}

/* The fields of a cell the merge time is computed from. */
interface LmMassCell {
    targetSize?: number;
    size?: number;
    mass?: number;
}

/* An own cell of an owner (window.legendmod.playerCells, a Spect's getOwnPlayerCells()) as far as
 * the timer reads it. */
interface LmMergeOwnCell extends LmMassCell {
    id?: number | string | null;
    removed?: boolean;
    /* the server's position (not the drawn one): a split piece's launch envelope */
    targetX?: number | null;
    targetY?: number | null;
    _lmRawX?: number | null | undefined;
    _lmRawY?: number | null | undefined;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean | undefined;
    /* the multibox unit (a Spect) that owns the cell, null when none (spect.js _lmAdoptOwn / _lmOwnDrop) */
    _lmOwner?: unknown;
}

/* Whose cells: the main client (window.legendmod: _connectSeq) or a multibox unit (a Spect:
 * connectionGeneration); _lmLife counts the lives of either; ws names a replay; _lmProtoEpoch:
 * the main client's world resets (lmReplayResetWorld). */
interface LmMergeOwner {
    ws?: unknown;
    _connectSeq?: number | undefined;
    connectionGeneration?: number | undefined;
    _lmLife?: number | undefined;
    _lmProtoEpoch?: number | undefined;
    /* the main client's socket (a Practice run's stand-in: _lmPractice) */
    socket?: unknown;
    /* a multibox unit placed on the main frame (false: its raw frame, not flipped by Rotate Map) */
    mapOffsetFixed?: boolean | undefined;
    getX?(v: number): number;
    getY?(v: number): number;
}

/* live: performance.now(); replay: the recording's time (lmReplayClockMs); practice: the run's simulation time (LMPractice.liquidClockMs) */
type LmMergeDomain = 'live' | 'replay' | 'practice';

/* what armed a cell: a split request that went out, a virus eaten, or a split whose cause was not seen */
type LmMergeKind = 'split' | 'pop' | 'unknown';

/* One owner's state in its connection generation, life and time domain. */
interface LmMergeOwnerState {
    owner: LmMergeOwner;
    dom: LmMergeDomain;
    gen: number;
    life: number;
    /* the owner's _lmProtoEpoch, and the merge features' epoch (all off raises it) at its start */
    ep: number;
    fx: number;
    lastT: number;
    /* the last accepted update's own cells (prior snapshot, its time pT) and this one's, swapped
     * per update; x / y: the server's position (targetX / targetY), NaN when unknown; inc: the
     * cell's incarnation when seen (forgetCell raises it: an older one is no evidence) */
    pIds: (number | string)[];
    pMass: number[];
    pCell: LmMergeOwnCell[];
    pX: number[];
    pY: number[];
    pRawX: number[];
    pRawY: number[];
    pInc: number[];
    pT: number;
    /* the frame of pX / pY (mergetimer.js basisOf: the Rotate Map flip, -1 raw) */
    pB: number;
    cIds: (number | string)[];
    cMass: number[];
    cCell: LmMergeOwnCell[];
    cX: number[];
    cY: number[];
    cRawX: number[];
    cRawY: number[];
    cInc: number[];
    /* accepted updates observed (the pending window counts them) */
    upd: number;
    /* indexes into this update's cells: new ones */
    fresh: number[];
    /* parents that lost mass, waiting for their new own cells (at most 16) */
    pend: LmMergePending[];
    /* the grouping of parents and new cells of one update (reused) */
    uf: number[];
    /* times of split requests that went out */
    reqs: number[];
    /* cells with a record of this state */
    armed: LmMergeOwnCell[];
}

/* An own cell that lost more than 1/1.4 of its mass: a possible split parent, until its new
 * own cells arm with it (match) or its window ends. */
interface LmMergePending {
    cell: LmMergeOwnCell;
    /* the cell's id at its loss (the cell object reused under another id: no longer pending) */
    id: number | string;
    /* the cell's incarnation at its loss (forgotten since: no longer pending) */
    inc: number;
    /* mass, radius and server position before the split, and that observation's time */
    prior: number;
    r: number;
    x: number;
    y: number;
    rawX?: number;
    rawY?: number;
    /* the frame of x / y (basisOf) */
    b: number;
    tp: number;
    /* mass kept at the (latest) loss, the time that loss was observed */
    kept: number;
    t: number;
    /* the last accepted update (upd) it waits for; -1: armed */
    until: number;
    /* its index in the current update's cells */
    j: number;
    /* an own cell ate a virus in the update of its loss */
    pop: boolean;
}

/* The merge timing of one armed cell. */
interface LmMergeRec {
    st: LmMergeOwnerState;
    id: number | string | null | undefined;
    at: number;
    end: number;
    dur: number;
    seq: number;
    kind: LmMergeKind;
    quiet: boolean;
}

/* window.MergeTimerController: the public API. Writers: the main client's world update parsers
 * (onWorldCommit) and split sends (onSplitRequest) through the worldCommitted and splitSent hooks,
 * Spect.updateCells and the unit's split sends directly, the lifecycle resets through their hooks
 * (reset: app-life-events.js death, ws-lifecycle.js close, world-session.js flushCellsData, packet-dispatcher.js
 * ClearOwned, replay-runtime.js lmReplayResetWorld; resetOwner / forgetCell: spect.js; forgetCell:
 * cell-entity.js reset, a pooled cell reused, through ownCellForgotten) and its own settingApplied listener (app-menu.js setSettings, settingsChanged). Readers: cell-model.js and render-scene-gate.js (seconds),
 * render-2d-guides.js (remaining, progress), modules/hudhelpers.js (remaining, armSeq). */
interface LmMergeTimerApi {
    start(): void;
    stop(): void;
    reset(): void;
    isActive(): boolean;
    /* the seconds merge timer is on (mergeTimer): what the merge text and the merge rings ask */
    secondsOn(): boolean;
    clearCellState(cellData: LmMergeCellData | null | undefined): void;
    cellMass(cell: LmMassCell | null | undefined): number;
    duration(mass: number): number;
    updateCell(cellData: LmMergeCellData | null | undefined, now: number): void;
    onSplitRequest(owner: LmMergeOwner | null | undefined, sentAt?: number): void;
    onWorldCommit(owner: LmMergeOwner | null | undefined, cells: ArrayLike<LmMergeOwnCell | null | undefined> | null | undefined, pop?: boolean): void;
    resetOwner(owner: LmMergeOwner | null | undefined): void;
    forgetCell(cell: LmMergeOwnCell | null | undefined): void;
    settingsChanged(): void;
    remaining(cell: LmMergeOwnCell | null | undefined, now?: number): number | null;
    progress(cell: LmMergeOwnCell | null | undefined, now?: number): number | null;
    seconds(cell: LmMergeOwnCell | null | undefined, now?: number): number | null;
    armSeq(cell: LmMergeOwnCell | null | undefined): number;
    kind(cell: LmMergeOwnCell | null | undefined): LmMergeKind | null;
}
interface Window {
    /* engine/mergetimer.js, once loaded: the merge timer, and its old public loaded flag (read by older scripts only) */
    MergeTimerController?: LmMergeTimerApi;
    ExternalScripts?: boolean;
}
