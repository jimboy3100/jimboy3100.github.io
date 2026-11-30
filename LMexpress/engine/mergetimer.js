// @ts-check
// Time Merger v3.2 — split detection from player-cell ids, re-armed on every split
window.ExternalScripts = true;

(function () {
    "use strict";

    var intervalId = null;
    /*
     * Polled every 100 ms. Previously the split edge was looked for in a
     * 10-frame historyMass window once per second, so most splits were missed,
     * new pieces (fresh ids) never got a timer and a re-split was ignored.
     */
    var TICK_MS = 100;
    var prevMass = {};   // id -> mass at the previous tick
    var prevCount = 0;
    var followsSetting = false; // true: started and stopped with the setting (LMEvents)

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
     * here, the merge rings, the HUD helpers' merge sound): 29 s + 8/300 s per mass. That is the
     * LegendWorld / Expanding Land server's rule (server.c: merge_seconds = 29 + 8/300 * mass) and
     * the agar.io estimate. The mass is the server's (targetSize), not the drawn size that is still
     * animating after a split. */
    function cellMass(cell) {
        var s = cell && (cell.targetSize || cell.size);
        return s > 0 ? s * s / 100 : (Number(cell && cell.mass) || 0);
    }

    function duration(mass) {
        return 29 + (8 / 300) * (mass > 0 ? mass : 0);
    }

    function armCellMergeTimer(cellData, mass, now) {
        var mergeDurationSec = duration(mass);

        cellData._mergeDeadline =
            now + mergeDurationSec * 1000;

        /* total length, read by the merge ring in ogario.v4.js so both show the same time */
        cellData._mergeDurationSec = mergeDurationSec;

        cellData._mergeState = "counting";
    }

    function updateCellMergeTimer(cellData, now) {
        if (!cellData) {
            return;
        }

        if (cellData._mergeState === "counting" &&
            Number.isFinite(cellData._mergeDeadline)) {

            var remainingMs =
                cellData._mergeDeadline - now;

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
    function pruneTable(playerCellsId) {
        var live = window.legendmod && window.legendmod.indexedCells;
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
        var playerCells =
            window.legendmod.playerCells || [];

        var playerCellsId =
            window.playerCellsId;

        var count = playerCells.length;
        var grew = prevCount > 0 && count > prevCount;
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
    function isActive() {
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

    function sync() {
        if (enabled()) {
            start();
        } else {
            stop();
        }
    }

    var ev = window.LMEvents;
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
