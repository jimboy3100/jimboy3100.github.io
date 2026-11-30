/* Types of the seconds merge timer (public file LMexpress/engine/mergetimer.js). */

/* The merge state of one own cell, kept in window.playerCellsId[cell id] (created as [] by
 * engine/core/settings/theme-presets.js). The timer writes the merge fields; cell-model.js
 * (drawMerge) also adds entries and historyMass, anti.js reads historyMass, render-webgl-init.js
 * reads the entry for the GL merge text. */
export interface MergeCellData {
    historyMass?: number[];
    mergeTime?: number | null;
    _mergeDeadline?: number | null;
    _mergeDurationSec?: number;
    _mergeState?: 'idle' | 'counting';
    _mergeTriggerActive?: boolean;
}

/* The fields of a cell the merge time is computed from. */
export interface MassCell {
    targetSize?: number;
    size?: number;
    mass?: number;
}

/* An own cell of window.legendmod.playerCells / indexedCells as far as the timer reads it. */
export interface OwnCell extends MassCell {
    id?: number | string | null;
    isPlayerCell?: boolean;
    isPlayerCellMulti?: boolean;
}

/* window.MergeTimerController: the public API, used by app-menu.js and ws-client.js (reset),
 * render-2d-overlays.js and modules/hudhelpers.js (duration, cellMass). */
export interface MergeTimerApi {
    start(): void;
    stop(): void;
    reset(): void;
    isActive(): boolean;
    clearCellState(cellData: MergeCellData | null | undefined): void;
    cellMass(cell: MassCell | null | undefined): number;
    duration(mass: number): number;
    updateCell(cellData: MergeCellData | null | undefined, now: number): void;
}
