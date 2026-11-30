/* Types of the merge timing state (LMexpress/engine/mergetimer.js, window.MergeTimerController). */

/* The legacy projection of one main-player cell, kept in window.playerCellsId[cell id] (created as
 * [] by engine/core/settings/theme-presets.js). mergetimer.js writes the merge fields while the
 * seconds timer is on; cell-model.js (drawMerge) also adds entries and historyMass, anti.js reads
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
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
}

/* Whose cells: the main client (window.legendmod: _connectSeq) or a multibox unit (a Spect:
 * connectionGeneration); _lmLife counts the lives of either; ws names a replay. */
interface LmMergeOwner {
    ws?: unknown;
    _connectSeq?: number;
    connectionGeneration?: number;
    _lmLife?: number;
}

/* live: performance.now(); replay: the recording's time (lmReplayClockMs) */
type LmMergeDomain = 'live' | 'replay';

/* what armed a cell: a split request that went out, a virus eaten, or a split whose cause was not seen */
type LmMergeKind = 'split' | 'pop' | 'unknown';

/* One owner's state in its connection generation, life and time domain. */
interface LmMergeOwnerState {
    owner: LmMergeOwner;
    dom: LmMergeDomain;
    gen: number;
    life: number;
    lastT: number;
    /* the last accepted update's own cells (prior snapshot) and this one's, swapped per update */
    pIds: (number | string)[];
    pMass: number[];
    pCell: LmMergeOwnCell[];
    cIds: (number | string)[];
    cMass: number[];
    cCell: LmMergeOwnCell[];
    /* indexes into this update's cells: new ones, ones that lost mass */
    fresh: number[];
    lost: number[];
    /* parents that lost mass waiting for their new own cell (its id came after its record) */
    stash: LmMergeOwnCell[];
    stashLeft: number;
    stashPop: boolean;
    /* times of split requests that went out */
    reqs: number[];
    /* cells with a record of this state */
    armed: LmMergeOwnCell[];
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
 * and Spect.updateCells (onWorldCommit), the split sends (onSplitRequest), app-menu.js and
 * ws-client.js (reset). Readers: cell-model.js and render-webgl-init.js (seconds),
 * render-2d-overlays.js (remaining, progress), modules/hudhelpers.js (remaining, armSeq). */
interface LmMergeTimerApi {
    start(): void;
    stop(): void;
    reset(): void;
    isActive(): boolean;
    clearCellState(cellData: LmMergeCellData | null | undefined): void;
    cellMass(cell: LmMassCell | null | undefined): number;
    duration(mass: number): number;
    updateCell(cellData: LmMergeCellData | null | undefined, now: number): void;
    onSplitRequest(owner: LmMergeOwner | null | undefined, sentAt?: number): void;
    onWorldCommit(owner: LmMergeOwner | null | undefined, cells: ArrayLike<LmMergeOwnCell | null | undefined> | null | undefined, pop?: boolean): void;
    resetOwner(owner: LmMergeOwner | null | undefined): void;
    remaining(cell: LmMergeOwnCell | null | undefined, now?: number): number | null;
    progress(cell: LmMergeOwnCell | null | undefined, now?: number): number | null;
    seconds(cell: LmMergeOwnCell | null | undefined, now?: number): number | null;
    armSeq(cell: LmMergeOwnCell | null | undefined): number;
    kind(cell: LmMergeOwnCell | null | undefined): LmMergeKind | null;
}
