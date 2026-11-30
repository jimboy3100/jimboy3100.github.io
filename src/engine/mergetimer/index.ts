/* Time Merger v3.2: the seconds until each own cell can merge, shown under the cell while the
 * Merge timer setting (mergeTimer) is on. Split detection from player-cell ids, re-armed on every
 * split. Built into LMexpress/engine/mergetimer.js (a classic script, window.MergeTimerController)
 * by node developers/build/build.js. */
import { armCellMergeTimer, clearCellMergeState, updateCellMergeTimer } from './cell-state';
import { cellMass, duration } from './rule';
import type { MergeCellData } from './types';

window.ExternalScripts = true;

let intervalId: number | null = null;
/*
 * Polled every 100 ms. Previously the split edge was looked for in a
 * 10-frame historyMass window once per second, so most splits were missed,
 * new pieces (fresh ids) never got a timer and a re-split was ignored.
 */
const TICK_MS = 100;
let prevMass: Record<string, number> = {};   // id -> mass at the previous tick
let prevCount = 0;
let followsSetting = false; // true: started and stopped with the setting (LMEvents)

/* Drop the entries of cells that are gone (eaten, merged, dead, another
 * server): one was added for every own cell id ever seen and none was
 * removed, so the table grew with every split for the whole session. */
function pruneTable(playerCellsId: Record<string, MergeCellData> | undefined): void {
    const live = window.legendmod && window.legendmod.indexedCells;
    if (!playerCellsId || !live) {
        return;
    }

    for (const id in playerCellsId) {
        if (!Object.prototype.hasOwnProperty.call(playerCellsId, id)) {
            continue;
        }

        const cell = live[id];
        if (!cell || !(cell.isPlayerCell || cell.isPlayerCellMulti)) {
            delete playerCellsId[id];
        }
    }
}

/* death or a closed connection: the next life starts with no merge state */
function reset(): void {
    prevMass = {};
    prevCount = 0;
    pruneTable(window.playerCellsId);
}

function enabled(): boolean {
    return !!(window.legendmod5 && window.legendmod5.mergeTimer);
}

function CellTimer(): void {
    if (!enabled()) {
        /* switched off without a save (a script): no ticks until it is on again */
        if (followsSetting) stop();
        return;
    }
    if (!window.ExternalScripts ||
        !window.legendmod ||
        !window.playerCellsId) {
        return;
    }

    const now = performance.now();
    const playerCells = window.legendmod.playerCells || [];
    const playerCellsId = window.playerCellsId;

    const count = playerCells.length;
    const grew = prevCount > 0 && count > prevCount;
    const nextMass: Record<string, number> = {};

    for (let i = 0; i < count; i++) {
        const cell = playerCells[i];

        if (!cell ||
            cell.id === undefined ||
            cell.id === null) {
            continue;
        }

        const mass = cellMass(cell);
        if (!Number.isFinite(mass) || mass <= 0) {
            continue;
        }
        nextMass[cell.id] = mass;

        let cellData = playerCellsId[cell.id];

        if (!cellData) {
            cellData = playerCellsId[cell.id] = { historyMass: [mass] };
        }

        if (count <= 1) {
            // back to one cell: nothing left to merge
            clearCellMergeState(cellData);
            continue;
        }

        const lastMass = prevMass[cell.id];
        const isNewPiece = grew && lastMass === undefined;
        const lostMass = lastMass !== undefined && lastMass > mass * 1.4;

        // a split (or virus pop) arms both the new pieces and the piece
        // that lost mass, also while it is already counting
        if (isNewPiece || (grew && lostMass)) {
            armCellMergeTimer(cellData, mass, now);
        }

        updateCellMergeTimer(cellData, now);
    }

    prevMass = nextMass;
    prevCount = count;
    pruneTable(playerCellsId);
}

/* The 100 ms tick runs only while Merge timer is on: started and stopped with the setting
 * (settingsChange), checked again on each spawn (the stored settings load without an
 * event). Turned on, it starts with no split history, so pieces from before are not taken
 * as a split. */
function start(): void {
    if (intervalId !== null || !enabled()) {
        return;
    }

    prevMass = {};
    prevCount = 0;
    intervalId = setInterval(CellTimer, TICK_MS);
}

function stop(): void {
    if (intervalId === null) {
        return;
    }

    clearInterval(intervalId);
    intervalId = null;
}

// true while CellTimer owns playerCellsId[id].mergeTime (same gate as
// CellTimer); other writers must not overwrite it then
function isActive(): boolean {
    return intervalId !== null &&
        !!window.ExternalScripts &&
        !!window.legendmod &&
        !!window.legendmod5 &&
        !!window.legendmod5.mergeTimer &&
        !!window.playerCellsId;
}

window.MergeTimerController = {
    start: start,
    stop: stop,
    reset: reset,
    isActive: isActive,
    clearCellState: clearCellMergeState,
    cellMass: cellMass,
    duration: duration,
    updateCell: updateCellMergeTimer
};

function sync(): void {
    if (enabled()) {
        start();
    } else {
        stop();
    }
}

const ev = window.LMEvents;
if (ev && typeof ev.on === 'function') {
    followsSetting = true;
    ev.on('settingsChange', (d) => {
        if (d && d.key === 'mergeTimer') sync();
    });
    ev.on('spawn', sync);
    sync();
} else {
    /* no settings events to follow: the tick runs and checks the setting itself */
    intervalId = setInterval(CellTimer, TICK_MS);
}
