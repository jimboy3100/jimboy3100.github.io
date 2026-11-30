/* The merge state of one own cell (window.playerCellsId[id]): idle, or counting down to a deadline. */
import { duration } from './rule';
import type { MergeCellData } from './types';

export function clearCellMergeState(cellData: MergeCellData | null | undefined): void {
    if (!cellData) {
        return;
    }

    cellData.mergeTime = null;
    cellData._mergeDeadline = null;
    cellData._mergeState = 'idle';
    cellData._mergeTriggerActive = false;
}

export function armCellMergeTimer(cellData: MergeCellData, mass: number, now: number): void {
    const mergeDurationSec = duration(mass);

    cellData._mergeDeadline = now + mergeDurationSec * 1000;

    /* the total length (no reader in the engine today) */
    cellData._mergeDurationSec = mergeDurationSec;

    cellData._mergeState = 'counting';
}

/* mergeTime: the whole seconds left while counting, null otherwise; a deadline that has passed
 * ends the count (idle). */
export function updateCellMergeTimer(cellData: MergeCellData | null | undefined, now: number): void {
    if (!cellData) {
        return;
    }

    const deadline = cellData._mergeDeadline;
    if (cellData._mergeState === 'counting' && typeof deadline === 'number' && Number.isFinite(deadline)) {
        const remainingMs = deadline - now;

        if (remainingMs <= 0) {
            clearCellMergeState(cellData);
            return;
        }

        cellData.mergeTime = Math.ceil(remainingMs / 1000);
        return;
    }

    cellData.mergeTime = null;
}
