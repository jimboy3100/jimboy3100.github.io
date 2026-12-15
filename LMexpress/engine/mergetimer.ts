// @ts-check
// Time Merger v4 — the one merge timing state, armed from accepted world updates
/* The merge timing of own cells for every merge countdown: the seconds under each own cell
 * (Merge timer, mergeTimer: cell-model.js drawMerge and the GL text pass), the merge rings
 * (render-2d-guides.js drawMergeProgressRings) and the merge sound (modules/hudhelpers.js).
 * They only read it (remaining / progress / seconds / armSeq); this file is its one writer.
 *
 * Driven by observations, not by polling: each owner (the main player, window.legendmod, and
 * each multibox unit, a Spect) reports its accepted world updates (onWorldCommit, called only
 * after an update was applied whole) and its split requests that went out (onSplitRequest).
 * A split is inferred, never assumed: an own cell that lost mass (more than 1/1.4 of it) waits
 * as a pending parent for up to 2 accepted updates (the own id, opcode 32, can come after the
 * record of its new cell), and the new own cells of an update arm only with the parents they
 * can have come from: no heavier than what the parent lost, inside its split launch envelope,
 * and the parents' mass before the split about their kept mass plus the new cells (see match).
 * Unrelated new own cells (a spawn, a reset, cells taken over, a reappearance), a mass loss
 * without a new cell (feeding a small cell) and a set that does not add up arm nothing.
 * New cells never wait for a later loss (no pending pieces): a split changes the parent's size
 * in the server tick that makes the new cell, so both come in one world update; each parser
 * (main standard / Garix / Sigmally / Senpa, Spect.updateCells) reports an update only after applying
 * it whole, and an own id (32) only makes own a cell a world update made (packet-dispatcher.js,
 * world-cell-updates.js, spect.js _lmOwnAdd). The parent's loss is seen with its new cell's
 * record or before it, never after; a new own cell seen before any loss stays unknown. Each owner is
 * apart, scoped to its connection generation and life; a death, a new life or a reconnect
 * starts it again, a focus change does nothing.
 * Every reader checks the record on each read (recFor, O(1), nothing written): a removed cell,
 * a cell no longer its owner's, every merge feature off, or an owner whose state, connection,
 * life, time domain or replay world (_lmProtoEpoch) is no longer the record's gives unknown
 * (null) at once, before the next accepted update. The owners also reset at their lifecycle
 * boundaries (resetOwner / reset / forgetCell: ClearAll, ClearOwned, flushes, a closed socket,
 * a death, a replay reset, a pooled cell reused) and settingsChanged (Settings) ends the
 * tracking when every merge feature goes off, so turning one on again starts unknown.
 * Cells first seen without an observed split (a setting turned on mid-life) are unknown (null):
 * no countdown is guessed for them. Nothing is observed while every merge feature is off and
 * Liquid physics does not react to splits (cellPhysicsMode not 'liquid').
 * Time: live, the monotonic clock (performance.now); in a replay, the recording's time of the
 * packet being handled (lmReplayClockMs): a pause stops it, a seek rebuilds it from the packets
 * (no sound for those), no time there is unknown; in Practice, its simulation's time
 * (LMPractice.liquidClockMs) and each cell's deadline from the simulation (LMPractice.mergeAtMs).
 * Types: developers/types/mergetimer.d.ts, checked by node developers/tools/typecheck.js. */
/* An old public flag ("the merge timer script is loaded") kept for older scripts that read it.
 * Legend Mod itself asks MergeTimerController (secondsOn) (#266 FX-RENDER-23). */
window.ExternalScripts = true;

(function () {
    "use strict";

    var LOSS = 1.4;          /* a parent keeps at most 1/1.4 of its mass in a split or a virus pop */
    var PEND_COMMITS = 2;    /* a parent's loss waits this many accepted updates for its new own cells */
    var PEND_MS = 1000;      /* ... and at most this long (a stalled stream pairs no old loss) */
    var PEND_MAX = 16;       /* pending parents per owner (agar.io: 16 cells a player) */
    var PIECES_MAX = 16;     /* new own cells matched in one update; more: unknown */
    /* Mass of a split set: the parents' mass before = their kept mass + the new cells, within
     * 10 % + 20 per parent (not exact: food, an eject, an eat and the integer sizes of the
     * protocol change it in the same update); a parent that ate a virus (pop) may gain one
     * virus more. Assumption: a virus is at most 200 mass (agar.io: 100, grown by shots up to
     * about 200 before it splits). */
    var MASS_REL = 0.1, MASS_ABS = 20, POP_GAIN = 200;
    /* The launch envelope of a new piece around its parent's position before the split:
     * 2 x the split reach of the parent's radius (lmPhysicsRules.singleSplitReach, r + 760;
     * twice, as two splits can land in one update: a double split macro), plus MOVE units a
     * second the parent may have moved meanwhile. Assumption, the indicator model of the split
     * range rings, not the server's exact physics: generous, as it only keeps far cells
     * (another part of the map, another player's cell taken over) out of a set. */
    var MOVE = 1000;
    var REQ_TTL = 2000;      /* ms a split request that went out waits for its split */
    var REQ_MAX = 8;         /* split requests kept per owner (a macro sends a few at once) */

    /** @type {WeakMap<LmMergeOwner, LmMergeOwnerState>} */
    var states: WeakMap<LmMergeOwner, LmMergeOwnerState> = new WeakMap();
    /** @type {WeakMap<LmMergeOwnCell, LmMergeRec>} */
    var recs: WeakMap<LmMergeOwnCell, LmMergeRec> = new WeakMap();
    /* Each own cell's incarnation: forgetCell raises it (0 when never forgotten). Every old
     * observation of a cell (the prior snapshot, a pending parent) carries the incarnation it saw
     * and is evidence only while it still is the cell's: a forgotten cell, under the same object
     * and id, is new to every owner (no prior mass, no loss). O(1) per read; no owner to find. */
    /** @type {WeakMap<LmMergeOwnCell, number>} */
    var incs: WeakMap<LmMergeOwnCell, number> = new WeakMap();
    var armSeqNext = 0;
    /* raised when every merge feature went off (settingsChanged): the states of before are dropped */
    var fxEpoch = 0;

    /* The legacy projection of the main player's cells (window.playerCellsId[id]): idle, or
     * counting down to a deadline. */
    /** @param {LmMergeCellData | null | undefined} cellData */
    function clearCellMergeState(cellData: LmMergeCellData | null | undefined) {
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
    function cellMass(cell: LmMassCell | null | undefined): number {
        var s = cell ? cell.targetSize || cell.size : undefined;
        return s !== undefined && s > 0 ? s * s / 100 : (Number(cell ? cell.mass : undefined) || 0);
    }

    /**
     * @param {number} mass
     * @returns {number}
     */
    function duration(mass: number): number {
        return 29 + (8 / 300) * (mass > 0 ? mass : 0);
    }

    /* mergeTime: the whole seconds left while counting, null otherwise; a deadline that has passed
     * ends the count (idle). */
    /**
     * @param {LmMergeCellData | null | undefined} cellData
     * @param {number} now
     */
    function updateCellMergeTimer(cellData: LmMergeCellData | null | undefined, now: number) {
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
    function pruneTable(playerCellsId: Record<string, LmMergeCellData> | undefined) {
        /* indexedCells is an untyped field of window.legendmod (page boundary) */
        var live = /** @type {Record<string, LmMergeOwnCell | undefined> | undefined} */ ((window.legendmod && window.legendmod.indexedCells) as Record<string, LmMergeOwnCell | undefined> | undefined);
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
    function enabled(): boolean {
        /* the gameplay settings (the live defaultmapsettings), absent before they load */
        var s: LmSettingsValues | undefined = window.legendmod5;
        return !!(s && s.mergeTimer);
    }

    /* Any merge feature that reads the state: the seconds timer, the merge rings (on by default),
     * the merge sound. All off: nothing is observed and the state is dropped. */
    /** @returns {boolean} */
    function needed(): boolean {
        var s: LmSettingsValues | undefined = window.legendmod5;
        return !!s && (!!s.mergeTimer || s.mergeRings !== false || !!s.hudMergeSound);
    }

    /* What observes the splits: a merge feature (needed), or Liquid physics, whose split and pop
     * reactions (liquidSplit) come from the same matching whatever the merge features are
     * (#146 LM-COMBO-LIQUID-MERGE-GATE). The readers still answer only while needed(). */
    /** @returns {boolean} */
    function observing(): boolean {
        var s: LmSettingsValues | undefined = window.legendmod5;
        return needed() || (!!s && s.cellPhysicsMode === 'liquid');
    }

    /* ───────── time domains ───────── */

    /** @param {LmMergeOwner} owner @returns {LmMergeDomain} */
    function domainOf(owner: LmMergeOwner): LmMergeDomain {
        if (typeof owner.ws === 'string' && owner.ws.indexOf('imsolo.pro.replay') !== -1) return 'replay';
        /* a Practice run's stand-in socket (modules/practice.js): its simulation's time and merge rule */
        var sock = owner.socket as { _lmPractice?: unknown } | null | undefined;
        return sock && sock._lmPractice === true ? 'practice' : 'live';
    }

    /** @param {LmMergeOwner} owner @param {LmMergeDomain} dom @returns {number | null} */
    function clockOf(owner: LmMergeOwner, dom: LmMergeDomain): number | null {
        var v: number | null = null;
        if (dom === 'replay') {
            /* replay-runtime.js (page boundary): the recording's time of the packet being handled */
            var f = /** @type {((lm: LmMergeOwner) => number | null) | undefined} */ ((window.lmReplayClockMs) as ((lm: LmMergeOwner) => number | null) | undefined);
            v = typeof f === 'function' ? f(owner) : null;
        } else if (dom === 'practice') {
            /* the run's simulation time (it stands still while the run is paused or over); none: unknown
             * (#146 LM-COMBO-PRACTICE-MERGE) */
            var pr = window.LMPractice;
            v = pr && typeof pr.liquidClockMs === 'function' ? pr.liquidClockMs(owner) : null;
        } else return performance.now();
        return typeof v === 'number' && Number.isFinite(v) ? v : null;
    }

    /* Rotate Map (#146 LM-COMBO-MERGE-COORD): the frame of the positions an owner's cells carry now:
     * the flip of LM.vector[LM.vnr] (1: x, 2: y; LM.translateX / Y, each its own inverse), -1 for a
     * multibox unit not placed yet (its raw frame, not flipped: app-ppv7.js _retranslateAllOnFlip) */
    /** @param {LmMergeOwner} owner @returns {number} */
    function basisOf(owner: LmMergeOwner): number {
        var LM = window.legendmod;
        if (owner !== LM && owner.mapOffsetFixed === false) return -1;
        var v = LM && LM.vector ? LM.vector[LM.vnr] : null;
        return v ? (v[0] ? 1 : 0) | (v[1] ? 2 : 0) : 0;
    }
    /* x (axis 1) or y (axis 2) of frame from in frame to; NaN (no evidence) when one is a raw frame */
    /** @param {number} p @param {number} axis @param {number} from @param {number} to @returns {number} */
    function rebase(p: number, axis: number, from: number, to: number): number {
        if (from === to || !Number.isFinite(p)) return p;
        if (from < 0 || to < 0) return NaN;
        if (!((from ^ to) & axis)) return p;
        var LM = window.legendmod, f = LM ? (axis === 1 ? LM.translateX : LM.translateY) : null;
        var r = typeof f === 'function' ? f.call(LM, p) : NaN;
        return typeof r === 'number' && Number.isFinite(r) ? r : NaN;
    }

    /** @param {LmMergeOwner} owner @param {number} rx @returns {number} */
    function projectUnitX(owner: LmMergeOwner, rx: number): number {
        if (!Number.isFinite(rx) || owner.mapOffsetFixed === false || typeof owner.getX !== 'function') return NaN;
        var v = owner.getX(rx);
        return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
    }
    /** @param {LmMergeOwner} owner @param {number} ry @returns {number} */
    function projectUnitY(owner: LmMergeOwner, ry: number): number {
        if (!Number.isFinite(ry) || owner.mapOffsetFixed === false || typeof owner.getY !== 'function') return NaN;
        var v = owner.getY(ry);
        return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
    }

    /* the owner's own connection counter: the main client's _connectSeq, a Spect's connectionGeneration */
    /** @param {LmMergeOwner} owner @returns {number} */
    function genOf(owner: LmMergeOwner): number {
        return owner._connectSeq === undefined && typeof owner.connectionGeneration === 'number' ? owner.connectionGeneration : (owner._connectSeq || 0);
    }

    /* ───────── per-owner state ───────── */

    /* The state is still its owner's current one: same connection, life, time domain, replay
     * world (lmReplayResetWorld raises the main client's _lmProtoEpoch), and the merge features
     * were not all switched off since. O(1), writes nothing (the readers call it on every read). */
    /** @param {LmMergeOwnerState} st @returns {boolean} */
    function current(st: LmMergeOwnerState): boolean {
        var owner = st.owner;
        return st.fx === fxEpoch && st.gen === genOf(owner) && st.life === (owner._lmLife || 0) &&
            st.ep === (owner._lmProtoEpoch || 0) && st.dom === domainOf(owner);
    }

    /** @param {LmMergeOwner} owner @param {LmMergeOwnerState} st */
    function drop(owner: LmMergeOwner, st: LmMergeOwnerState) {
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
    function stateFor(owner: LmMergeOwner, create: boolean): LmMergeOwnerState | undefined {
        var dom = domainOf(owner), gen = genOf(owner), life = owner._lmLife || 0, ep = owner._lmProtoEpoch || 0;
        var st = states.get(owner);
        if (st && !current(st)) {
            drop(owner, st);
            st = undefined;
        }
        if (!st && create) {
            st = {
                owner: owner, dom: dom, gen: gen, life: life, ep: ep, fx: fxEpoch, lastT: -Infinity,
                pIds: [], pMass: [], pCell: [], pX: [], pY: [], pRawX: [], pRawY: [], pInc: [], pT: -Infinity, pB: basisOf(owner),
                cIds: [], cMass: [], cCell: [], cX: [], cY: [], cRawX: [], cRawY: [], cInc: [],
                upd: 0, fresh: [], pend: [], uf: [], reqs: [], armed: []
            };
            states.set(owner, st);
        }
        return st;
    }

    /* the oldest split request that went out within REQ_TTL before t (expired ones dropped) */
    /** @param {LmMergeOwnerState} st @param {number} t @returns {boolean} */
    function takeRequest(st: LmMergeOwnerState, t: number): boolean {
        while (st.reqs.length && t - st.reqs[0] > REQ_TTL) st.reqs.shift();
        if (!st.reqs.length || st.reqs[0] > t) return false;
        st.reqs.shift();
        return true;
    }

    /** @param {LmMergeOwnerState} st @param {LmMergeOwnCell} cell @param {number} mass @param {number} t @param {number} seq @param {LmMergeKind} kind */
    function armCell(st: LmMergeOwnerState, cell: LmMergeOwnCell, mass: number, t: number, seq: number, kind: LmMergeKind) {
        var rec = recs.get(cell);
        var dur = duration(mass);
        if (st.dom === 'practice') {
            /* Practice: the simulation's own deadline of this cell (its merge seconds setting, its
             * ticks), not the live servers' rule; none: unknown (#146 LM-COMBO-PRACTICE-MERGE) */
            var pr = window.LMPractice;
            var at = pr && typeof pr.mergeAtMs === 'function' ? pr.mergeAtMs(st.owner, cell.id) : null;
            if (typeof at !== 'number' || !Number.isFinite(at)) {
                if (rec && rec.st === st) {
                    recs.delete(cell);
                    var ai = st.armed.indexOf(cell);
                    if (ai !== -1) st.armed.splice(ai, 1);
                }
                return;
            }
            dur = Math.max(0, at - t) / 1000;
        }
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

    /* Liquid physics (#126, owner decision): a confirmed split ('split': its masses add up after a
     * request that went out) gives each parent of the set a very slight bulge toward its pieces'
     * centre (world-state.js liquidSplit; nothing while Liquid does not run: Classic, Jelly). A
     * confirmed pop ('pop', #126 A26 §5: an own cell ate a virus in the update of the parents' loss
     * and the set adds up with the virus gained) goes to liquidPop instead; each piece goes (before
     * those reactions) to liquidPiece with its launch from its parent's place before the split (one parent: that
     * parent's; several: their mass centre, and no parent named) and its share of the pieces'
     * mass (a split's pieces react only after a pop: a popsplit). Nothing is decided here about
     * which parent a piece came from beyond a single-parent group. */
    /** @param {LmMergeOwnerState} st @param {number[]} uf @param {number} g @param {number} P @param {number} F @param {boolean} pop */
    function liquidSplit(st: LmMergeOwnerState, uf: number[], g: number, P: number, F: number, pop: boolean) {
        var LM = window.legendmod;
        if (!LM || !LM._lmLqRt || typeof LM.liquidSplit !== 'function') return;
        var sx = 0, sy = 0, sm = 0, j, a, k;
        for (j = 0; j < F; j++) {
            if (root(uf, P + j) !== g) continue;
            k = st.fresh[j];
            var m = st.cMass[k];
            if (!(m > 0) || !Number.isFinite(st.cX[k]) || !Number.isFinite(st.cY[k])) continue;
            sx += st.cX[k] * m; sy += st.cY[k] * m; sm += m;
        }
        if (!(sm > 0)) return;
        sx /= sm; sy /= sm;
        var ox = 0, oy = 0, om = 0, parents = 0, one: LmMergeOwnCell | null = null;
        for (a = 0; a < P; a++) {
            if (root(uf, a) !== g) continue;
            var e = st.pend[a];
            k = e.j;
            parents++; one = st.cCell[k] || null;
            if (Number.isFinite(e.x) && Number.isFinite(e.y) && e.prior > 0) { ox += e.x * e.prior; oy += e.y * e.prior; om += e.prior; }
        }
        /* the pieces before their parents' reactions (#146 LM-B31): a popsplit's piece reads its parent's
         * pop (liquidPiece), which the parent's own popsplit reaction (liquidSplit) then uses up */
        if (typeof LM.liquidPiece === 'function' && om > 0) {
            ox /= om; oy /= om;
            for (j = 0; j < F; j++) {
                if (root(uf, P + j) !== g) continue;
                k = st.fresh[j];
                if (!(st.cMass[k] > 0) || !Number.isFinite(st.cX[k]) || !Number.isFinite(st.cY[k])) continue;
                try { LM.liquidPiece(st.cCell[k], parents === 1 ? one : null, st.cX[k] - ox, st.cY[k] - oy, st.cMass[k] / sm, pop); } catch (e3) { }
            }
        }
        for (a = 0; a < P; a++) {
            if (root(uf, a) !== g) continue;
            k = st.pend[a].j;
            if (!Number.isFinite(st.cX[k]) || !Number.isFinite(st.cY[k])) continue;
            if (pop && typeof LM.liquidPop === 'function') { try { LM.liquidPop(st.cCell[k], sx - st.cX[k], sy - st.cY[k]); } catch (e1) { } }
            else { try { LM.liquidSplit(st.cCell[k], sx - st.cX[k], sy - st.cY[k]); } catch (e2) { } }
        }
    }

    /* Legend 3D (#222): the pieces of a confirmed split or pop whose group has one parent take that
     * parent's visual turn (drawRender._lm3dInherit), then roll on their own; a group of several
     * parents names none, its pieces start at their own seeded turn (_lm3dSeed, identity roll). Nothing while
     * 3D Graphics is off (one read). */
    /** @param {LmMergeOwnerState} st @param {number[]} uf @param {number} g @param {number} P @param {number} F */
    function rollInherit(st: LmMergeOwnerState, uf: number[], g: number, P: number, F: number) {
        var dr = window.drawRender;
        if (!dr || typeof dr._lm3dInherit !== 'function' || typeof defaultmapsettings === 'undefined' || !defaultmapsettings.graphics3d) return;
        var one: LmMergeOwnCell | null = null, a, j;
        for (a = 0; a < P; a++) {
            if (root(uf, a) !== g) continue;
            if (one) return;
            one = st.cCell[st.pend[a].j] || null;
        }
        if (!one) return;
        for (j = 0; j < F; j++) if (root(uf, P + j) === g) { try { dr._lm3dInherit(st.cCell[st.fresh[j]] as LmCell, one as LmCell); } catch (e) { } }
    }

    /** @param {number[]} uf @param {number} a @returns {number} */
    function root(uf: number[], a: number): number {
        while (uf[a] !== a) { uf[a] = uf[uf[a]]; a = uf[a]; }
        return a;
    }

    /* Inside the launch envelope of pending parent e (its position before the split, the
     * server's targetX / targetY, never the drawn one): a new piece at x, y seen at t. No
     * position (or no split reach loaded) is no evidence. */
    /** @param {LmMergePending} e @param {number} x @param {number} y @param {number} t @returns {boolean} */
    function inReach(e: LmMergePending, x: number, y: number, t: number): boolean {
        var rules = typeof lmPhysicsRules !== 'undefined' ? lmPhysicsRules : null;
        if (!rules || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(e.x) || !Number.isFinite(e.y)) return false;
        var dt = t - e.tp;
        dt = dt > 0 ? (dt < PEND_MS ? dt : PEND_MS) : 0;
        var reach = 2 * rules.singleSplitReach(e.r) + MOVE * dt / 1000;
        var dx = x - e.x, dy = y - e.y;
        return dx * dx + dy * dy <= reach * reach;
    }

    /* The split sets of this update. Each new own cell is linked to every pending parent it can
     * have come from (no heavier than what that parent lost, within tolerance; inside its launch
     * envelope); linked parents and cells form groups, and a group arms when its parents' mass
     * before the split is about their kept mass plus its new cells (MASS_REL / MASS_ABS, one
     * virus more after a pop). Which parent a cell came from inside a group is not decided (each
     * deadline needs only the cell's own mass and the split's time); a group that does not add
     * up (an unrelated cell next to a split, part of a set not own yet) stays unknown, its
     * parents pending. Time: the group's parents' observed loss (the update that showed the
     * mass drop, the latest of them), never the later update that brought the own ids: the
     * split was before that loss was seen, so the deadline is not early and is the same for
     * every reader. Cause: a virus eaten with a parent's loss labels it 'pop'; else one split
     * request that went out before the loss labels every group armed in this update 'split'
     * (one request splits every big enough cell; a group armed without one is 'unknown', and
     * requests are taken only when a group arms). Neither links a cell to a parent. */
    /** @param {LmMergeOwnerState} st @param {number} t */
    function match(st: LmMergeOwnerState, t: number) {
        var pend = st.pend, fresh = st.fresh, P = pend.length, F = fresh.length, uf = st.uf;
        var cMass = st.cMass, cCell = st.cCell, i, j, a, b, e;
        if (!P || !F || F > PIECES_MAX) return;
        uf.length = P + F;
        for (i = 0; i < P + F; i++) uf[i] = i;
        var linked = false;
        for (j = 0; j < F; j++) {
            var cj = fresh[j], cm = cMass[cj];
            for (i = 0; i < P; i++) {
                e = pend[i];
                if (cm > e.prior - e.kept + MASS_REL * e.prior + MASS_ABS + (e.pop ? POP_GAIN : 0) || !inReach(e, st.cX[cj], st.cY[cj], t)) continue;
                /* (a piece joins the parent's group: the roots are always parents) */
                a = root(uf, i); b = root(uf, P + j);
                if (a !== b) uf[b] = a;
                linked = true;
            }
        }
        if (!linked) return;
        var seq = 0, req = -1, w = 0;
        for (i = 0; i < P; i++) {
            if (root(uf, i) !== i) continue;
            var prior = 0, kept = 0, kids = 0, tol = 0, popd = false, at = -Infinity;
            for (a = 0; a < P; a++) {
                if (root(uf, a) !== i) continue;
                e = pend[a];
                prior += e.prior; kept += e.kept; tol += MASS_REL * e.prior + MASS_ABS;
                if (e.pop) popd = true;
                if (e.t > at) at = e.t;
            }
            for (j = 0; j < F; j++) if (root(uf, P + j) === i) kids += cMass[fresh[j]];
            var gain = kept + kids - prior;
            if (!(kids > 0) || gain < -tol || gain > tol + (popd ? POP_GAIN : 0)) continue;
            if (!popd && req < 0) req = takeRequest(st, at) ? 1 : 0;
            var kind = /** @type {LmMergeKind} */ ((popd ? 'pop' : req ? 'split' : 'unknown') as LmMergeKind);
            if (!seq) seq = ++armSeqNext;
            for (j = 0; j < F; j++) if (root(uf, P + j) === i) armCell(st, cCell[fresh[j]], cMass[fresh[j]], at, seq, kind);
            for (a = 0; a < P; a++) {
                if (root(uf, a) !== i) continue;
                armCell(st, cCell[pend[a].j], cMass[pend[a].j], at, seq, kind);
                pend[a].until = -1;
            }
            if (kind === 'split' || kind === 'pop') { liquidSplit(st, uf, i, P, F, kind === 'pop'); rollInherit(st, uf, i, P, F); }
        }
        /* the parents of an armed group are no longer pending */
        for (i = 0; i < P; i++) if (pend[i].until >= 0) pend[w++] = pend[i];
        pend.length = w;
    }

    /* One accepted update of one owner: compare its own cells with those of its last accepted
     * update, keep the parents that lost mass pending and arm the split sets (match). Reuses
     * the state's arrays (no allocation per update; a loss makes one pending entry, an arm one
     * record per cell, reused on a re-split). */
    /** @param {LmMergeOwnerState} st @param {ArrayLike<LmMergeOwnCell | null | undefined>} cells @param {number} n @param {number} t @param {boolean} pop */
    function observe(st: LmMergeOwnerState, cells: ArrayLike<LmMergeOwnCell | null | undefined>, n: number, t: number, pop: boolean) {
        var cIds = st.cIds, cMass = st.cMass, cCell = st.cCell, cX = st.cX, cY = st.cY, cRawX = st.cRawX, cRawY = st.cRawY, cInc = st.cInc, k = 0, i, j, c, m, id;
        var LM = window.legendmod;
        var isUnitWithTransform = st.owner !== LM && typeof st.owner.getX === 'function' && typeof st.owner.getY === 'function';
        /* the prior snapshot and the pending parents' places into this update's frame (#146 RA-09-03:
         * multibox units with affine getX/getY project their stored raw snapshot rather than flip-only
         * display coordinates so anchor shifts/scales match across delayed children; main keeps flip rebase) */
        var B = basisOf(st.owner);
        if (isUnitWithTransform) {
            for (i = 0; i < st.pX.length; i++) {
                st.pX[i] = Number.isFinite(st.pRawX[i]) ? projectUnitX(st.owner, st.pRawX[i]) : rebase(st.pX[i], 1, st.pB, B);
                st.pY[i] = Number.isFinite(st.pRawY[i]) ? projectUnitY(st.owner, st.pRawY[i]) : rebase(st.pY[i], 2, st.pB, B);
            }
            st.pB = B;
            for (i = 0; i < st.pend.length; i++) {
                var pe = st.pend[i];
                if (typeof pe.rawX === 'number' && Number.isFinite(pe.rawX) && typeof pe.rawY === 'number' && Number.isFinite(pe.rawY)) {
                    pe.x = projectUnitX(st.owner, pe.rawX);
                    pe.y = projectUnitY(st.owner, pe.rawY);
                    pe.b = B;
                } else if (pe.b !== B) {
                    pe.x = rebase(pe.x, 1, pe.b, B); pe.y = rebase(pe.y, 2, pe.b, B); pe.b = B;
                }
            }
        } else {
            if (st.pB !== B) {
                for (i = 0; i < st.pX.length; i++) { st.pX[i] = rebase(st.pX[i], 1, st.pB, B); st.pY[i] = rebase(st.pY[i], 2, st.pB, B); }
                st.pB = B;
            }
            for (i = 0; i < st.pend.length; i++) {
                var peMain = st.pend[i];
                if (peMain.b !== B) { peMain.x = rebase(peMain.x, 1, peMain.b, B); peMain.y = rebase(peMain.y, 2, peMain.b, B); peMain.b = B; }
            }
        }
        for (i = 0; i < n; i++) {
            c = cells[i];
            if (!c || c.removed) continue;
            id = c.id;
            if (id === undefined || id === null) continue;
            m = cellMass(c);
            if (!(m > 0) || !Number.isFinite(m)) continue;
            cIds[k] = id; cMass[k] = m; cCell[k] = c;
            /* the server's position (targetX / targetY), not the drawn one; none: NaN */
            cX[k] = typeof c.targetX === 'number' ? c.targetX : NaN;
            cY[k] = typeof c.targetY === 'number' ? c.targetY : NaN;
            cRawX[k] = typeof c._lmRawX === 'number' && Number.isFinite(c._lmRawX) ? c._lmRawX : NaN;
            cRawY[k] = typeof c._lmRawY === 'number' && Number.isFinite(c._lmRawY) ? c._lmRawY : NaN;
            cInc[k] = incs.get(c) || 0;
            k++;
        }
        cIds.length = k; cMass.length = k; cCell.length = k; cX.length = k; cY.length = k; cRawX.length = k; cRawY.length = k; cInc.length = k;

        /* records of cells that are no longer this owner's (merged, eaten, a pooled cell reused) */
        var armed = st.armed, w = 0;
        for (i = 0; i < armed.length; i++) {
            c = armed[i];
            var rec = recs.get(c);
            if (k > 1 && rec && rec.st === st && rec.id === c.id && cCell.indexOf(c) !== -1) armed[w++] = c;
            else if (rec && rec.st === st) recs.delete(c);
        }
        armed.length = w;

        var fresh = st.fresh, pend = st.pend, upd = ++st.upd, w = 0, e;
        fresh.length = 0;
        /* pending parents still own (same cell, same id, not forgotten since), within PEND_COMMITS
         * updates and PEND_MS of their loss; e.j: their index in this update */
        for (i = 0; i < pend.length; i++) {
            e = pend[i];
            j = k > 0 && upd <= e.until && t - e.t <= PEND_MS && e.cell.id === e.id && (incs.get(e.cell) || 0) === e.inc ? cCell.indexOf(e.cell) : -1;
            if (j !== -1) { e.j = j; pend[w++] = e; }
        }
        pend.length = w;
        /* (a new state has no prior cells: every cell is new, none lost, so its first update is the
         * baseline and arms nothing; one own cell left can be the parent of a split whose new cell is
         * not own yet: its loss waits) */
        for (j = 0; j < k; j++) {
            var at = -1;
            for (i = 0; i < st.pIds.length; i++) if (st.pIds[i] === cIds[j]) { at = i; break; }
            if (at < 0 || st.pCell[at] !== cCell[j] || st.pInc[at] !== cInc[j]) { fresh.push(j); continue; }
            if (!(st.pMass[at] > cMass[j] * LOSS)) continue;
            /* a parent that lost mass: pending (again: it keeps its first mass and position before
             * the split, and its latest loss) */
            for (i = 0; i < pend.length && pend[i].cell !== cCell[j]; i++);
            if (i < pend.length) e = pend[i];
            else if (pend.length < PEND_MAX) {
                var pm = st.pMass[at];
                e = { cell: cCell[j], id: cIds[j], inc: cInc[j], prior: pm, r: Math.sqrt(pm * 100), x: st.pX[at], y: st.pY[at], rawX: st.pRawX[at], rawY: st.pRawY[at], b: B, tp: st.pT, kept: 0, t: t, until: 0, j: j, pop: false };
                pend.push(e);
            } else continue; /* (more than PEND_MAX: this loss stays unknown) */
            e.kept = cMass[j]; e.t = t; e.until = upd + PEND_COMMITS; e.j = j;
            if (pop) e.pop = true;
        }
        if (k > 1) match(st, t);

        /* this update's cells are the next one's prior snapshot (the arrays swap) */
        st.cIds = st.pIds; st.cMass = st.pMass; st.cCell = st.pCell; st.cX = st.pX; st.cY = st.pY; st.cRawX = st.pRawX; st.cRawY = st.pRawY; st.cInc = st.pInc;
        st.pIds = cIds; st.pMass = cMass; st.pCell = cCell; st.pX = cX; st.pY = cY; st.pRawX = cRawX; st.pRawY = cRawY; st.pInc = cInc; st.pT = t; st.pB = B;
    }

    /* The legacy projection, window.playerCellsId[id] of the main player's cells, while the
     * seconds timer is on: written here only (mergeTime, _mergeDeadline, _mergeState in this
     * file's time, and historyMass: the cell's mass at each accepted update, newest first, at most
     * 10, read by anti.js), for scripts that read it; the engine reads remaining / seconds. One
     * sample per accepted update, not per drawn frame (#266 FX-RENDER-24: the drawn merge text
     * added one per frame, so the history covered less time the higher the refresh rate). */
    /** @param {ArrayLike<LmMergeOwnCell | null | undefined>} cells @param {number} t */
    function project(cells: ArrayLike<LmMergeOwnCell | null | undefined>, t: number) {
        var table = /** @type {Record<string, LmMergeCellData> | undefined} */ ((window.playerCellsId) as Record<string, LmMergeCellData> | undefined);
        if (!table) return;
        for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (!c || c.removed) continue;
            var id = c.id;
            if (id === undefined || id === null) continue;
            var e = table[id];
            if (!e) e = table[id] = { historyMass: [cellMass(c)] };
            else {
                var hm = e.historyMass || (e.historyMass = []);
                hm.unshift(cellMass(c));
                if (hm.length > 10) hm.length = 10;
            }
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
    function onWorldCommit(owner: LmMergeOwner | null | undefined, cells: ArrayLike<LmMergeOwnCell | null | undefined> | null | undefined, pop?: boolean) {
        if (!owner) return;
        if (!observing()) {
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
            st = /** @type {LmMergeOwnerState} */ ((stateFor(owner, true)) as LmMergeOwnerState);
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
    function onSplitRequest(owner: LmMergeOwner | null | undefined, sentAt?: number) {
        if (!owner || !observing()) return;
        var st = /** @type {LmMergeOwnerState} */ ((stateFor(owner, true)) as LmMergeOwnerState);
        var t = typeof sentAt === 'number' ? sentAt : clockOf(owner, st.dom);
        if (t === null) return;
        if (st.reqs.length >= REQ_MAX) st.reqs.shift();
        st.reqs.push(t);
    }

    /** @param {LmMergeOwner | null | undefined} owner */
    function resetOwner(owner: LmMergeOwner | null | undefined) {
        var st = owner ? states.get(owner) : undefined;
        if (owner && st) drop(owner, st);
    }

    /* One cell leaves its owner before the next accepted update (a multibox unit's _lmOwnDrop: eaten,
     * removed, given up; a pooled own cell object reused for a new cell): all merge evidence of that
     * incarnation goes, armed or not: its record, and (its incarnation raised) its pending loss and
     * its place in every owner's prior snapshot, so its next observation is new. Its owner's other
     * pieces keep theirs. */
    /** @param {LmMergeOwnCell | null | undefined} cell */
    function forgetCell(cell: LmMergeOwnCell | null | undefined) {
        if (!cell) return;
        incs.set(cell, (incs.get(cell) || 0) + 1);
        var rec = recs.get(cell);
        if (!rec) return;
        recs.delete(cell);
        var armed = rec.st.armed, i = armed.indexOf(cell);
        if (i !== -1) { armed[i] = armed[armed.length - 1]; armed.length--; }
    }

    /* The legacy projection after a reset or with the seconds timer off: no entry counts any more.
     * Only the merge fields of the entries this file set counting change; the entries and their
     * other fields (historyMass) stay. */
    /** @param {Record<string, LmMergeCellData> | undefined} playerCellsId */
    function idleTable(playerCellsId: Record<string, LmMergeCellData> | undefined) {
        if (!playerCellsId) return;
        for (var id in playerCellsId) {
            if (!Object.prototype.hasOwnProperty.call(playerCellsId, id)) continue;
            var e = playerCellsId[id];
            if (e && e._mergeState === "counting") clearCellMergeState(e);
        }
    }

    /* death, a closed connection, ClearAll / ClearOwned or a replay reset of the main player: its
     * next update starts with no merge state; the multibox units keep theirs */
    function reset() {
        resetOwner(window.legendmod);
        var table = /** @type {Record<string, LmMergeCellData> | undefined} */ ((window.playerCellsId) as Record<string, LmMergeCellData> | undefined);
        idleTable(table);
        pruneTable(table);
    }

    /* A merge setting changed (Settings, app-menu.js setSettings: mergeTimer, mergeRings,
     * hudMergeSound; settingApplied below). Every merge feature off: the tracking ends now, also
     * when no world update comes before one is turned on again (it then starts unknown: no
     * countdown of a split it did not see). The seconds timer off: the legacy projection stops counting. */
    function settingsChanged() {
        if (!observing()) fxEpoch++;
        if (!enabled()) idleTable(/** @type {Record<string, LmMergeCellData> | undefined} */ ((window.playerCellsId) as Record<string, LmMergeCellData> | undefined));
    }

    /* ───────── readers ───────── */

    /* The record of every reader (remaining, progress, seconds, armSeq, kind, the projection),
     * valid now, or null (unknown): the cell is not removed, has the id it was armed with and is
     * still its owner's (not given up: ClearOwned, a unit's _lmOwnDrop; not another unit's), a merge
     * feature is on, and the record's state is its owner's current one (current). A focus change
     * changes none of it, and no raw id is compared across connections. O(1), writes and
     * allocates nothing. */
    /** @param {LmMergeOwnCell | null | undefined} cell @returns {LmMergeRec | null} */
    function recFor(cell: LmMergeOwnCell | null | undefined): LmMergeRec | null {
        if (!cell || cell.removed || !needed()) return null;
        var rec = recs.get(cell);
        if (!rec || rec.id !== cell.id) return null; /* (one own cell left: observe dropped every record) */
        var st = rec.st, owner = st.owner;
        if (states.get(owner) !== st || !current(st)) return null;
        /* a main player's cell has no unit (_lmOwner null), a unit's cell carries its unit (spect.js) */
        var by = cell._lmOwner;
        if (cell.isPlayerCell === false || (by !== undefined && by !== (owner === window.legendmod ? null : owner))) return null;
        return rec;
    }

    /** @param {LmMergeRec} rec @param {number | undefined} now @returns {number | null} */
    function timeOf(rec: LmMergeRec, now: number | undefined): number | null {
        if (typeof now === 'number') return now;
        var owner = rec.st.owner;
        return domainOf(owner) === rec.st.dom ? clockOf(owner, rec.st.dom) : null;
    }

    /* Seconds until the cell can merge (0: it can, by the estimate), null when unknown (no split
     * of it was seen, or it is its owner's only cell). now: in this file's time (default: the
     * owner's clock now), as every reader at one moment gets one answer. */
    /** @param {LmMergeOwnCell | null | undefined} cell @param {number} [now] @returns {number | null} */
    function remaining(cell: LmMergeOwnCell | null | undefined, now?: number): number | null {
        var rec = recFor(cell);
        if (!rec) return null;
        var t = timeOf(rec, now);
        if (t === null) return null;
        var r = (rec.end - t) / 1000;
        return r > 0 ? r : 0;
    }

    /* The part of the merge time gone, 0 to 1; null when unknown. */
    /** @param {LmMergeOwnCell | null | undefined} cell @param {number} [now] @returns {number | null} */
    function progress(cell: LmMergeOwnCell | null | undefined, now?: number): number | null {
        var rec = recFor(cell);
        if (!rec) return null;
        var t = timeOf(rec, now);
        if (t === null) return null;
        /* (no merge time: Practice with its merge seconds at 0) */
        if (!(rec.dur > 0)) return 1;
        var p = (t - rec.at) / (rec.dur * 1000);
        return p > 0 ? (p < 1 ? p : 1) : 0;
    }

    /* The seconds timer's number: whole seconds left, null when not counting. */
    /** @param {LmMergeOwnCell | null | undefined} cell @param {number} [now] @returns {number | null} */
    function seconds(cell: LmMergeOwnCell | null | undefined, now?: number): number | null {
        var r = remaining(cell, now);
        return r !== null && r > 0 ? Math.ceil(r) : null;
    }

    /* The number of the split that armed the cell (it grows with every split seen), 0 when
     * unknown or rebuilt by a replay seek: the merge sound beeps once per new number. */
    /** @param {LmMergeOwnCell | null | undefined} cell @returns {number} */
    function armSeq(cell: LmMergeOwnCell | null | undefined): number {
        var rec = recFor(cell);
        return rec && !rec.quiet ? rec.seq : 0;
    }

    /* What armed the cell: 'split' (a split request of its owner went out), 'pop' (an own cell
     * ate a virus), 'unknown' (seen split, cause not seen); null when unknown. */
    /** @param {LmMergeOwnCell | null | undefined} cell @returns {LmMergeKind | null} */
    function kind(cell: LmMergeOwnCell | null | undefined): LmMergeKind | null {
        var rec = recFor(cell);
        return rec ? rec.kind : null;
    }

    /* true while the main player's legacy projection (window.playerCellsId[id].mergeTime) is written */
    /** @returns {boolean} */
    function isActive(): boolean {
        return enabled() &&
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
        secondsOn: enabled,
        clearCellState: clearCellMergeState,
        cellMass: cellMass,
        duration: duration,
        updateCell: updateCellMergeTimer,
        onSplitRequest: onSplitRequest,
        onWorldCommit: onWorldCommit,
        resetOwner: resetOwner,
        forgetCell: forgetCell,
        settingsChanged: settingsChanged,
        remaining: remaining,
        progress: progress,
        seconds: seconds,
        armSeq: armSeq,
        kind: kind
    });
})();

/* The merge settings applied (Settings, a preset, an import, a profile, a script: app-menu.js
 * setSettings sends settingApplied), each real change once; the same value again does nothing.
 * One merge countdown or the other: the seconds merge timer and the merge progress rings are never
 * on together, so one turned on turns the other off (its switch follows silently). The merge sound
 * turned on loads its sound. Then (the other countdown may be off now) settingsChanged: with every
 * merge feature off the tracking ends at once. */
(function () {
    "use strict";

    /** @param {LmHookMap['settingApplied']} d */
    function settingApplied(d: LmHookMap['settingApplied']) {
        var k = d.key;
        /* (cellPhysicsMode: Liquid observes the splits too, #146 LM-COMBO-LIQUID-MERGE-GATE) */
        if (d.same || (k !== 'mergeTimer' && k !== 'mergeRings' && k !== 'hudMergeSound' && k !== 'cellPhysicsMode')) return;
        /* defaultmapsettings: the settings setSettings has just written (window.legendmod5 is the same object) */
        var s = defaultmapsettings, app = window.application;
        if (k === 'mergeTimer' && d.value === true && s.mergeRings !== false) {
            lmSettingSet('mergeRings', false, 'settingApplied', false);
            if (app) app._lmOptionUi('mergeRings');
        } else if (k === 'mergeRings' && d.value && s.mergeTimer === true) {
            lmSettingSet('mergeTimer', false, 'settingApplied', false);
            if (app) app._lmOptionUi('mergeTimer');
        } else if (k === 'hudMergeSound' && d.value && app) {
            app._lmLoadOptSounds();
        }
        var mt: LmMergeTimerApi | undefined = window.MergeTimerController;
        if (mt) mt.settingsChanged();
    }
    if (window._lmHooks) window._lmHooks.on('settingApplied', settingApplied);
    /* the core's lifecycle steps end the main client's merge timing (EV-3): the own cells cleared, a
     * world flush, the connection closed, the life ended, the replay world reset. reset() resets
     * window.legendmod's state whatever the payload, as the core's direct calls did */
    function resetHook() { var mt = window.MergeTimerController; if (mt) mt.reset(); }
    var resetOn: LmHookName[] = ['ownCellsCleared', 'worldFlush', 'connectionClosed', 'lifeEnded', 'replayWorldReset'];
    resetOn.forEach(function (n) { if (window._lmHooks) window._lmHooks.on(n, resetHook); });
    /* the main client's accepted world updates, its split requests and its reused own cells drive the
     * merge timing (EVT-LIFEHOOKS D): each through window.MergeTimerController, as the core's direct
     * calls did */
    var H = window._lmHooks;
    if (H) {
        H.on('worldCommitted', function (d) { var mt = window.MergeTimerController; if (mt) mt.onWorldCommit(d.conn, d.cells, d.pop); });
        H.on('splitSent', function (d) { var mt = window.MergeTimerController; if (mt) mt.onSplitRequest(d.conn); });
        H.on('ownCellForgotten', function (d) { var mt = window.MergeTimerController; if (mt) mt.forgetCell(d.cell); });
    }
})();
