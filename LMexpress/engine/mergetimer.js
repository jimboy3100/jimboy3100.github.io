// Generated from src/engine/mergetimer/index.ts; edit the TypeScript source and run node developers/build/build.js
(() => {
  "use strict";
  // src/engine/mergetimer/rule.ts
  function cellMass(cell) {
    const s = cell ? cell.targetSize || cell.size : void 0;
    return s !== void 0 && s > 0 ? s * s / 100 : Number(cell ? cell.mass : void 0) || 0;
  }
  function duration(mass) {
    return 29 + 8 / 300 * (mass > 0 ? mass : 0);
  }

  // src/engine/mergetimer/cell-state.ts
  function clearCellMergeState(cellData) {
    if (!cellData) {
      return;
    }
    cellData.mergeTime = null;
    cellData._mergeDeadline = null;
    cellData._mergeState = "idle";
    cellData._mergeTriggerActive = false;
  }
  function armCellMergeTimer(cellData, mass, now) {
    const mergeDurationSec = duration(mass);
    cellData._mergeDeadline = now + mergeDurationSec * 1e3;
    cellData._mergeDurationSec = mergeDurationSec;
    cellData._mergeState = "counting";
  }
  function updateCellMergeTimer(cellData, now) {
    if (!cellData) {
      return;
    }
    const deadline = cellData._mergeDeadline;
    if (cellData._mergeState === "counting" && typeof deadline === "number" && Number.isFinite(deadline)) {
      const remainingMs = deadline - now;
      if (remainingMs <= 0) {
        clearCellMergeState(cellData);
        return;
      }
      cellData.mergeTime = Math.ceil(remainingMs / 1e3);
      return;
    }
    cellData.mergeTime = null;
  }

  // src/engine/mergetimer/index.ts
  window.ExternalScripts = true;
  var intervalId = null;
  var TICK_MS = 100;
  var prevMass = {};
  var prevCount = 0;
  var followsSetting = false;
  function pruneTable(playerCellsId) {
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
      if (followsSetting) stop();
      return;
    }
    if (!window.ExternalScripts || !window.legendmod || !window.playerCellsId) {
      return;
    }
    const now = performance.now();
    const playerCells = window.legendmod.playerCells || [];
    const playerCellsId = window.playerCellsId;
    const count = playerCells.length;
    const grew = prevCount > 0 && count > prevCount;
    const nextMass = {};
    for (let i = 0; i < count; i++) {
      const cell = playerCells[i];
      if (!cell || cell.id === void 0 || cell.id === null) {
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
        clearCellMergeState(cellData);
        continue;
      }
      const lastMass = prevMass[cell.id];
      const isNewPiece = grew && lastMass === void 0;
      const lostMass = lastMass !== void 0 && lastMass > mass * 1.4;
      if (isNewPiece || grew && lostMass) {
        armCellMergeTimer(cellData, mass, now);
      }
      updateCellMergeTimer(cellData, now);
    }
    prevMass = nextMass;
    prevCount = count;
    pruneTable(playerCellsId);
  }
  function start() {
    if (intervalId !== null || !enabled()) {
      return;
    }
    prevMass = {};
    prevCount = 0;
    intervalId = setInterval(CellTimer, TICK_MS);
  }
  function stop() {
    if (intervalId === null) {
      return;
    }
    clearInterval(intervalId);
    intervalId = null;
  }
  function isActive() {
    return intervalId !== null && !!window.ExternalScripts && !!window.legendmod && !!window.legendmod5 && !!window.legendmod5.mergeTimer && !!window.playerCellsId;
  }
  window.MergeTimerController = {
    start,
    stop,
    reset,
    isActive,
    clearCellState: clearCellMergeState,
    cellMass,
    duration,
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
  if (ev && typeof ev.on === "function") {
    followsSetting = true;
    ev.on("settingsChange", (d) => {
      if (d && d.key === "mergeTimer") sync();
    });
    ev.on("spawn", sync);
    sync();
  } else {
    intervalId = setInterval(CellTimer, TICK_MS);
  }
})();
