// @ts-check
// Time Merger v4 — the one merge timing state, armed from accepted world updates
/* The merge timing of own cells for every merge countdown: the seconds under each own cell
 * (Merge timer, mergeTimer: cell-model.js drawMerge and the GL text pass), the merge rings
 * (render-2d-overlays.js drawMergeProgressRings) and the merge sound (modules/hudhelpers.js).
 * They only read it (remaining / progress / seconds / armSeq); this file is its one writer.
 *
 * Driven by observations, not by polling: each owner (the main player, window.legendmod, and
 * each multibox unit, a Spect) reports its accepted world updates (onWorldCommit, called only
 * after an update was applied whole) and its split requests that went out (onSplitRequest).
 * A split is confirmed when a new own cell and an own cell that lost mass (more than 1/1.4 of
 * it) are seen across one or two accepted updates (the own id, opcode 32, can come before or
 * after the cell's record). New own cells without such a loss (a spawn, a reset, cells taken
 * over) and a mass loss without a new cell (feeding a small cell) arm nothing. Each owner is
 * apart, scoped to its connection generation and life; a death, a new life or a reconnect
 * starts it again, a focus change does nothing.
 * Cells first seen without an observed split (a setting turned on mid-life) are unknown (null):
 * no countdown is guessed for them. Nothing is observed while every merge feature is off.
 * Time: live, the monotonic clock (performance.now); in a replay, the recording's time of the
 * packet being handled (lmReplayClockMs): a pause stops it, a seek rebuilds it from the packets
 * (no sound for those), no time there is unknown.
 * Types: developers/types/mergetimer.d.ts, checked by node developers/tools/typecheck.js. */
window.ExternalScripts = true;

(function () {
    "use strict";

    var LOSS = 1.4;          /* a parent keeps at most 1/1.4 of its mass in a split or a virus pop */
    var STASH_COMMITS = 2;   /* a loss waits this many accepted updates for its new own cell */
    var REQ_TTL = 2000;      /* ms a split request that went out waits for its split */
    var REQ_MAX = 8;         /* split requests kept per owner (a macro sends a few at once) */

    /** @type {WeakMap<LmMergeOwner, LmMergeOwnerState>} */
    var states = new WeakMap();
    /** @type {WeakMap<LmMergeOwnCell, LmMergeRec>} */
    var recs = new WeakMap();
    var armSeqNext = 0;

    /* The legacy projection of the main player's cells (window.playerCellsId[id]): idle, or
     * counting down to a deadline. */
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

    /* The merge time of an own cell, the one rule of every merge countdown:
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

    /* Drop the projection entries of cells that are gone (eaten, merged, dead, another server). */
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

    /** @returns {boolean} the seconds merge timer is on */
    function enabled() {
        return !!(window.legendmod5 && window.legendmod5.mergeTimer);
    }

    /* Any merge feature that reads the state: the seconds timer, the merge rings (on by default),
     * the merge sound. All off: nothing is observed and the state is dropped. */
    /** @returns {boolean} */
    function needed() {
        var s = window.legendmod5;
        return !!s && (!!s.mergeTimer || s.mergeRings !== false || !!s.hudMergeSound);
    }

    /* ───────── time domains ───────── */

    /** @param {LmMergeOwner} owner @returns {LmMergeDomain} */
    function domainOf(owner) {
        return typeof owner.ws === 'string' && owner.ws.indexOf('imsolo.pro.replay') !== -1 ? 'replay' : 'live';
    }

    /** @param {LmMergeOwner} owner @param {LmMergeDomain} dom @returns {number | null} */
    function clockOf(owner, dom) {
        if (dom === 'replay') {
            /* replay-runtime.js (page boundary): the recording's time of the packet being handled */
            var f = /** @type {((lm: LmMergeOwner) => number | null) | undefined} */ (window.lmReplayClockMs);
            var v = typeof f === 'function' ? f(owner) : null;
            return typeof v === 'number' && Number.isFinite(v) ? v : null;
        }
        return performance.now();
    }

    /* the owner's own connection counter: the main client's _connectSeq, a Spect's connectionGeneration */
    /** @param {LmMergeOwner} owner @returns {number} */
    function genOf(owner) {
        return owner._connectSeq === undefined && typeof owner.connectionGeneration === 'number' ? owner.connectionGeneration : (owner._connectSeq || 0);
    }

    /* ───────── per-owner state ───────── */

    /** @param {LmMergeOwner} owner @param {LmMergeOwnerState} st */
    function drop(owner, st) {
        /* (a cell armed again by another owner since keeps that owner's record) */
        for (var i = 0; i < st.armed.length; i++) {
            var rec = recs.get(st.armed[i]);
            if (rec && rec.st === st) recs.delete(st.armed[i]);
        }
        st.armed.length = 0;
        if (states.get(owner) === st) states.delete(owner);
    }

    /* The owner's state of its current connection, life and time domain (another one: dropped). */
    /** @param {LmMergeOwner} owner @param {boolean} create @returns {LmMergeOwnerState | undefined} */
    function stateFor(owner, create) {
        var dom = domainOf(owner), gen = genOf(owner), life = owner._lmLife || 0;
        var st = states.get(owner);
        if (st && (st.gen !== gen || st.life !== life || st.dom !== dom)) {
            drop(owner, st);
            st = undefined;
        }
        if (!st && create) {
            st = {
                owner: owner, dom: dom, gen: gen, life: life, lastT: -Infinity,
                pIds: [], pMass: [], pCell: [], cIds: [], cMass: [], cCell: [],
                fresh: [], lost: [], stash: [], stashLeft: 0, stashPop: false, reqs: [], armed: []
            };
            states.set(owner, st);
        }
        return st;
    }

    /* the oldest split request that went out within REQ_TTL before t (expired ones dropped) */
    /** @param {LmMergeOwnerState} st @param {number} t @returns {boolean} */
    function takeRequest(st, t) {
        while (st.reqs.length && t - st.reqs[0] > REQ_TTL) st.reqs.shift();
        if (!st.reqs.length || st.reqs[0] > t) return false;
        st.reqs.shift();
        return true;
    }

    /** @param {LmMergeOwnerState} st @param {LmMergeOwnCell} cell @param {number} mass @param {number} t @param {number} seq @param {LmMergeKind} kind */
    function armCell(st, cell, mass, t, seq, kind) {
        var rec = recs.get(cell);
        var dur = duration(mass);
        if (!rec) {
            rec = { st: st, id: cell.id, at: t, end: 0, dur: dur, seq: seq, kind: kind, quiet: false };
            recs.set(cell, rec);
        }
        rec.st = st;
        rec.id = cell.id;
        rec.at = t;
        rec.dur = dur;
        rec.end = t + dur * 1000;
        rec.seq = seq;
        rec.kind = kind;
        /* a split rebuilt by a replay seek is history: no merge sound for it */
        rec.quiet = !!window._lmReplayQuiet;
        if (st.armed.indexOf(cell) === -1) st.armed.push(cell);
    }

    /* One accepted update of one owner: compare its own cells with those of its last accepted
     * update and arm the cells of a confirmed split. Reuses the state's arrays (no allocation
     * per update; an arm makes one record per cell, reused on a re-split). */
    /** @param {LmMergeOwnerState} st @param {ArrayLike<LmMergeOwnCell | null | undefined>} cells @param {number} n @param {number} t @param {boolean} pop */
    function observe(st, cells, n, t, pop) {
        var cIds = st.cIds, cMass = st.cMass, cCell = st.cCell, k = 0, i, j, c, m, id;
        for (i = 0; i < n; i++) {
            c = cells[i];
            if (!c || c.removed) continue;
            id = c.id;
            if (id === undefined || id === null) continue;
            m = cellMass(c);
            if (!(m > 0) || !Number.isFinite(m)) continue;
            cIds[k] = id; cMass[k] = m; cCell[k] = c; k++;
        }
        cIds.length = k; cMass.length = k; cCell.length = k;

        /* records of cells that are no longer this owner's (merged, eaten, a pooled cell reused) */
        var armed = st.armed, w = 0;
        for (i = 0; i < armed.length; i++) {
            c = armed[i];
            var rec = recs.get(c);
            if (k > 1 && rec && rec.st === st && rec.id === c.id && cCell.indexOf(c) !== -1) armed[w++] = c;
            else if (rec && rec.st === st) recs.delete(c);
        }
        armed.length = w;

        var fresh = st.fresh, lost = st.lost;
        fresh.length = 0; lost.length = 0;
        /* (a new state has no prior cells: every cell is new, none lost, so its first update is the
         * baseline and arms nothing; one own cell left can be the parent of a split whose new cell is
         * not own yet: its loss waits) */
        if (k > 0) {
            for (j = 0; j < k; j++) {
                var at = -1;
                for (i = 0; i < st.pIds.length; i++) if (st.pIds[i] === cIds[j]) { at = i; break; }
                if (at < 0 || st.pCell[at] !== cCell[j]) fresh.push(j);
                else if (st.pMass[at] > cMass[j] * LOSS) lost.push(j);
            }
            var stashed = st.stashLeft > 0 && st.stash.length > 0;
            if (k > 1 && fresh.length && (lost.length || stashed)) {
                var kind = /** @type {LmMergeKind} */ (pop || (!lost.length && st.stashPop) ? 'pop' : takeRequest(st, t) ? 'split' : 'unknown');
                var seq = ++armSeqNext;
                for (i = 0; i < fresh.length; i++) armCell(st, cCell[fresh[i]], cMass[fresh[i]], t, seq, kind);
                for (i = 0; i < lost.length; i++) armCell(st, cCell[lost[i]], cMass[lost[i]], t, seq, kind);
                /* the parents of an earlier update whose new cells came only now (id after record) */
                if (!lost.length) {
                    for (i = 0; i < st.stash.length; i++) {
                        j = cCell.indexOf(st.stash[i]);
                        if (j !== -1) armCell(st, cCell[j], cMass[j], t, seq, kind);
                    }
                }
                st.stash.length = 0; st.stashLeft = 0;
            } else if (lost.length) {
                st.stash.length = 0;
                for (i = 0; i < lost.length; i++) st.stash.push(cCell[lost[i]]);
                st.stashLeft = STASH_COMMITS;
                st.stashPop = pop;
            } else if (st.stashLeft > 0 && --st.stashLeft === 0) st.stash.length = 0;
        } else {
            st.stash.length = 0; st.stashLeft = 0;
        }

        /* this update's cells are the next one's prior snapshot (the arrays swap) */
        st.cIds = st.pIds; st.cMass = st.pMass; st.cCell = st.pCell;
        st.pIds = cIds; st.pMass = cMass; st.pCell = cCell;
    }

    /* The legacy projection, window.playerCellsId[id] of the main player's cells, while the
     * seconds timer is on: written here only (mergeTime, _mergeDeadline, _mergeState in this
     * file's time), for scripts that read it; the engine reads remaining / seconds. */
    /** @param {ArrayLike<LmMergeOwnCell | null | undefined>} cells @param {number} t */
    function project(cells, t) {
        var table = /** @type {Record<string, LmMergeCellData> | undefined} */ (window.playerCellsId);
        if (!table || !window.ExternalScripts) return;
        for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (!c || c.removed) continue;
            var id = c.id;
            if (id === undefined || id === null) continue;
            var e = table[id] || (table[id] = { historyMass: [cellMass(c)] });
            var rec = recFor(c);
            if (rec) {
                e._mergeDeadline = rec.end;
                e._mergeDurationSec = rec.dur;
                e._mergeState = "counting";
                updateCellMergeTimer(e, t);
            } else {
                clearCellMergeState(e);
            }
        }
        pruneTable(table);
    }

    /* ───────── writers: the owners' observations ───────── */

    /* An accepted world update of owner (the main client after its update is applied, a Spect
     * when its updateCells returns true). cells: the owner's own cells now; pop: an own cell ate
     * a virus in this update. A refused or failed update is never reported. */
    /**
     * @param {LmMergeOwner | null | undefined} owner
     * @param {ArrayLike<LmMergeOwnCell | null | undefined> | null | undefined} cells
     * @param {boolean} [pop]
     */
    function onWorldCommit(owner, cells, pop) {
        if (!owner) return;
        if (!needed()) {
            var old = states.get(owner);
            if (old) drop(owner, old);
            return;
        }
        var n = cells ? cells.length : 0;
        var st = stateFor(owner, n > 0);
        if (!st || !cells) return;
        var t = clockOf(owner, st.dom);
        /* a replay packet without a time is unknown; the replay time going back is a seek */
        if (t === null || t < st.lastT) {
            drop(owner, st);
            if (t === null) return;
            st = /** @type {LmMergeOwnerState} */ (stateFor(owner, true));
        }
        st.lastT = t;
        observe(st, cells, n, t, !!pop);
        if (owner === window.legendmod && enabled()) project(cells, t);
    }

    /* A split request of owner that went out (its send returned true): only the cause of the
     * next confirmed split ('split', not 'pop' or 'unknown'); no send proves that the server
     * split. Kept REQ_TTL ms, at most REQ_MAX, in the owner's current connection and life. */
    /**
     * @param {LmMergeOwner | null | undefined} owner
     * @param {number} [sentAt]
     */
    function onSplitRequest(owner, sentAt) {
        if (!owner || !needed()) return;
        var st = /** @type {LmMergeOwnerState} */ (stateFor(owner, true));
        var t = typeof sentAt === 'number' ? sentAt : clockOf(owner, st.dom);
        if (t === null) return;
        if (st.reqs.length >= REQ_MAX) st.reqs.shift();
        st.reqs.push(t);
    }

    /** @param {LmMergeOwner | null | undefined} owner */
    function resetOwner(owner) {
        var st = owner ? states.get(owner) : undefined;
        if (owner && st) drop(owner, st);
    }

    /* death or a closed connection of the main player: its next life starts with no merge state */
    function reset() {
        resetOwner(window.legendmod);
        pruneTable(window.playerCellsId);
    }

    /* ───────── readers ───────── */

    /** @param {LmMergeOwnCell | null | undefined} cell @returns {LmMergeRec | null} */
    function recFor(cell) {
        var rec = cell ? recs.get(cell) : undefined;
        if (!cell || !rec || rec.id !== cell.id) return null; /* (one own cell left: observe dropped every record) */
        return rec;
    }

    /** @param {LmMergeRec} rec @param {number | undefined} now @returns {number | null} */
    function timeOf(rec, now) {
        if (typeof now === 'number') return now;
        var owner = rec.st.owner;
        return domainOf(owner) === rec.st.dom ? clockOf(owner, rec.st.dom) : null;
    }

    /* Seconds until the cell can merge (0: it can, by the estimate), null when unknown (no split
     * of it was seen, or it is its owner's only cell). now: in this file's time (default: the
     * owner's clock now), as every reader at one moment gets one answer. */
    /** @param {LmMergeOwnCell | null | undefined} cell @param {number} [now] @returns {number | null} */
    function remaining(cell, now) {
        var rec = recFor(cell);
        if (!rec) return null;
        var t = timeOf(rec, now);
        if (t === null) return null;
        var r = (rec.end - t) / 1000;
        return r > 0 ? r : 0;
    }

    /* The part of the merge time gone, 0 to 1; null when unknown. */
    /** @param {LmMergeOwnCell | null | undefined} cell @param {number} [now] @returns {number | null} */
    function progress(cell, now) {
        var rec = recFor(cell);
        if (!rec) return null;
        var t = timeOf(rec, now);
        if (t === null) return null;
        var p = (t - rec.at) / (rec.dur * 1000);
        return p > 0 ? (p < 1 ? p : 1) : 0;
    }

    /* The seconds timer's number: whole seconds left, null when not counting. */
    /** @param {LmMergeOwnCell | null | undefined} cell @param {number} [now] @returns {number | null} */
    function seconds(cell, now) {
        var r = remaining(cell, now);
        return r !== null && r > 0 ? Math.ceil(r) : null;
    }

    /* The number of the split that armed the cell (it grows with every split seen), 0 when
     * unknown or rebuilt by a replay seek: the merge sound beeps once per new number. */
    /** @param {LmMergeOwnCell | null | undefined} cell @returns {number} */
    function armSeq(cell) {
        var rec = recFor(cell);
        return rec && !rec.quiet ? rec.seq : 0;
    }

    /* What armed the cell: 'split' (a split request of its owner went out), 'pop' (an own cell
     * ate a virus), 'unknown' (seen split, cause not seen); null when unknown. */
    /** @param {LmMergeOwnCell | null | undefined} cell @returns {LmMergeKind | null} */
    function kind(cell) {
        var rec = recFor(cell);
        return rec ? rec.kind : null;
    }

    /* true while the main player's legacy projection (window.playerCellsId[id].mergeTime) is written */
    /** @returns {boolean} */
    function isActive() {
        return enabled() &&
            !!window.ExternalScripts &&
            !!window.legendmod &&
            !!window.playerCellsId;
    }

    /* There is no tick any more (the state follows the accepted updates): start and stop are
     * kept for older callers and do nothing. */
    function start() { }
    function stop() { }

    /* the public API, checked against LmMergeTimerApi */
    window.MergeTimerController = /** @satisfies {LmMergeTimerApi} */ ({
        start: start,
        stop: stop,
        reset: reset,
        isActive: isActive,
        clearCellState: clearCellMergeState,
        cellMass: cellMass,
        duration: duration,
        updateCell: updateCellMergeTimer,
        onSplitRequest: onSplitRequest,
        onWorldCommit: onWorldCommit,
        resetOwner: resetOwner,
        remaining: remaining,
        progress: progress,
        seconds: seconds,
        armSeq: armSeq,
        kind: kind
    });
})();
