// @ts-check
// Time Merger v3.2 — split detection from player-cell ids, re-armed on every split
/* The seconds until each own cell can merge, shown under the cell while the Merge timer setting
 * (mergeTimer) is on. Types: developers/types/mergetimer.d.ts, checked by
 * node developers/tools/typecheck.js. */
window.ExternalScripts = true;

(function () {
    "use strict";

    /** @type {number | null} */
    var intervalId = null;
    /*
     * Polled every 100 ms. Previously the split edge was looked for in a
     * 10-frame historyMass window once per second, so most splits were missed,
     * new pieces (fresh ids) never got a timer and a re-split was ignored.
     */
    var TICK_MS = 100;
    /** @type {Record<string, number>} */
    var prevMass = {};   // id -> mass at the previous tick
    var prevCount = 0;
    var followsSetting = false; // true: started and stopped with the setting (LMEvents)

    /* The merge state of one own cell (window.playerCellsId[id]): idle, or counting down to a deadline. */
    /** @param {LmMergeCellData | null | undefined} cellData */
    function clearCellMergeState(cellData) {
        if (!cellData) {
            return;
        }

        cellData.mergeTime = null;
        cellData._mergeDeadline = null;
        cellData._mergeState = "idle";
        cellData._mergeTriggerActive = false;
    }

    /* The merge time of an own cell, the one rule of every merge countdown (the seconds timer
     * here, the merge rings of render-2d-overlays.js, the merge sound of modules/hudhelpers.js):
     * 29 s + 8/300 s per mass. That is the LegendWorld / Expanding Land server's rule (server.c:
     * merge_seconds = 29 + 8/300 * mass) and the agar.io estimate. The mass is the server's
     * (targetSize), not the drawn size that is still animating after a split; without a size,
     * cell.mass. */
    /**
     * @param {LmMassCell | null | undefined} cell
     * @returns {number}
     */
    function cellMass(cell) {
        var s = cell ? cell.targetSize || cell.size : undefined;
        return s !== undefined && s > 0 ? s * s / 100 : (Number(cell ? cell.mass : undefined) || 0);
    }

    /**
     * @param {number} mass
     * @returns {number}
     */
    function duration(mass) {
        return 29 + (8 / 300) * (mass > 0 ? mass : 0);
    }

    /**
     * @param {LmMergeCellData} cellData
     * @param {number} mass
     * @param {number} now
     */
    function armCellMergeTimer(cellData, mass, now) {
        var mergeDurationSec = duration(mass);

        cellData._mergeDeadline =
            now + mergeDurationSec * 1000;

        /* the total length (no reader in the engine today) */
        cellData._mergeDurationSec = mergeDurationSec;

        cellData._mergeState = "counting";
    }

    /* mergeTime: the whole seconds left while counting, null otherwise; a deadline that has passed
     * ends the count (idle). */
    /**
     * @param {LmMergeCellData | null | undefined} cellData
     * @param {number} now
     */
    function updateCellMergeTimer(cellData, now) {
        if (!cellData) {
            return;
        }

        var deadline = cellData._mergeDeadline;
        if (cellData._mergeState === "counting" &&
            typeof deadline === "number" && Number.isFinite(deadline)) {

            var remainingMs =
                deadline - now;

            if (remainingMs <= 0) {
                clearCellMergeState(cellData);
                return;
            }

            cellData.mergeTime =
                Math.ceil(remainingMs / 1000);
            return;
        }

        cellData.mergeTime = null;
    }

    /* Drop the entries of cells that are gone (eaten, merged, dead, another
     * server): one was added for every own cell id ever seen and none was
     * removed, so the table grew with every split for the whole session. */
    /** @param {Record<string, LmMergeCellData> | undefined} playerCellsId */
    function pruneTable(playerCellsId) {
        /* indexedCells is an untyped field of window.legendmod (page boundary) */
        var live = /** @type {Record<string, LmMergeOwnCell | undefined> | undefined} */ (window.legendmod && window.legendmod.indexedCells);
        if (!playerCellsId || !live) {
            return;
        }

        for (var id in playerCellsId) {
            if (!Object.prototype.hasOwnProperty.call(playerCellsId, id)) {
                continue;
            }

            var cell = live[id];
            if (!cell || !(cell.isPlayerCell || cell.isPlayerCellMulti)) {
                delete playerCellsId[id];
            }
        }
    }

    /* death or a closed connection: the next life starts with no merge state */
    function reset() {
        prevMass = {};
        prevCount = 0;
        pruneTable(window.playerCellsId);
    }

    /** @returns {boolean} */
    function enabled() {
        return !!(window.legendmod5 && window.legendmod5.mergeTimer);
    }

    function CellTimer() {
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

        var now = performance.now();
        /* playerCells is an untyped field of window.legendmod (page boundary) */
        var playerCells =
            /** @type {LmMergeOwnCell[]} */ (window.legendmod.playerCells || []);

        /* the page global of the own cells' merge state (window takes any property) */
        var playerCellsId =
            /** @type {Record<string, LmMergeCellData>} */ (window.playerCellsId);

        var count = playerCells.length;
        var grew = prevCount > 0 && count > prevCount;
        /** @type {Record<string, number>} */
        var nextMass = {};

        for (var i = 0;
            i < count;
            i++) {

            var cell = playerCells[i];

            if (!cell ||
                cell.id === undefined ||
                cell.id === null) {
                continue;
            }

            var mass = cellMass(cell);
            if (!Number.isFinite(mass) || mass <= 0) {
                continue;
            }
            nextMass[cell.id] = mass;

            var cellData =
                playerCellsId[cell.id];

            if (!cellData) {
                cellData = playerCellsId[cell.id] = { historyMass: [mass] };
            }

            if (count <= 1) {
                // back to one cell: nothing left to merge
                clearCellMergeState(cellData);
                continue;
            }

            var lastMass = prevMass[cell.id];
            var isNewPiece = grew && lastMass === undefined;
            var lostMass = lastMass !== undefined && lastMass > mass * 1.4;

            // a split (or virus pop) arms both the new pieces and the piece
            // that lost mass, also while it is already counting
            if (isNewPiece || (grew && lostMass)) {
                armCellMergeTimer(cellData, mass, now);
            }

            updateCellMergeTimer(
                cellData,
                now
            );
        }

        prevMass = nextMass;
        prevCount = count;
        pruneTable(playerCellsId);
    }

    /* The 100 ms tick runs only while Merge timer is on: started and stopped with the setting
     * (settingsChange), checked again on each spawn (the stored settings load without an
     * event). Turned on, it starts with no split history, so pieces from before are not taken
     * as a split. */
    function start() {
        if (intervalId !== null || !enabled()) {
            return;
        }

        prevMass = {};
        prevCount = 0;
        intervalId =
            setInterval(CellTimer, TICK_MS);
    }

    function stop() {
        if (intervalId === null) {
            return;
        }

        clearInterval(intervalId);
        intervalId = null;
    }

    // true while CellTimer owns playerCellsId[id].mergeTime (same gate as
    // CellTimer); other writers must not overwrite it then
    /** @returns {boolean} */
    function isActive() {
        return intervalId !== null &&
            !!window.ExternalScripts &&
            !!window.legendmod &&
            !!window.legendmod5 &&
            !!window.legendmod5.mergeTimer &&
            !!window.playerCellsId;
    }

    /* the public API, checked against LmMergeTimerApi */
    window.MergeTimerController = /** @satisfies {LmMergeTimerApi} */ ({
        start: start,
        stop: stop,
        reset: reset,
        isActive: isActive,
        clearCellState: clearCellMergeState,
        cellMass: cellMass,
        duration: duration,
        updateCell: updateCellMergeTimer
    });

    function sync() {
        if (enabled()) {
            start();
        } else {
            stop();
        }
    }

    /* window.LMEvents is an untyped page global (page boundary) */
    var ev = /** @type {LmMergeEvents | undefined} */ (window.LMEvents);
    if (ev && typeof ev.on === 'function') {
        followsSetting = true;
        ev.on('settingsChange', function (d) {
            if (d && d.key === 'mergeTimer') sync();
        });
        ev.on('spawn', sync);
        sync();
    } else {
        /* no settings events to follow: the tick runs and checks the setting itself */
        intervalId = setInterval(CellTimer, TICK_MS);
    }
})();
