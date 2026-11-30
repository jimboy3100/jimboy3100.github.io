/* Types of the seconds merge timer (LMexpress/engine/mergetimer.js, window.MergeTimerController). */

/* The merge state of one own cell, kept in window.playerCellsId[cell id] (created as [] by
 * engine/core/settings/theme-presets.js). The timer writes the merge fields; cell-model.js
 * (drawMerge) also adds entries and historyMass, anti.js reads historyMass, render-webgl-init.js
 * reads the entry for the GL merge text. */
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

/* An own cell of window.legendmod.playerCells / indexedCells as far as the timer reads it. */
interface LmMergeOwnCell extends LmMassCell {
    id?: number | string | null;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
}

/* window.LMEvents (engine/core/boot/lib-guard.js) as the timer uses it: on(name, fn) adds a listener. */
interface LmMergeEvents {
    on(name: string, fn: (data?: { key?: string } | null) => void): unknown;
}

/* window.MergeTimerController: the public API, used by app-menu.js and ws-client.js (reset),
 * render-2d-overlays.js and modules/hudhelpers.js (duration, cellMass). */
interface LmMergeTimerApi {
    start(): void;
    stop(): void;
    reset(): void;
    isActive(): boolean;
    clearCellState(cellData: LmMergeCellData | null | undefined): void;
    cellMass(cell: LmMassCell | null | undefined): number;
    duration(mass: number): number;
    updateCell(cellData: LmMergeCellData | null | undefined, now: number): void;
}
