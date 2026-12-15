// @ts-check
/* mb-observations.js — The per-connection observation index (LmObsIndex, lmObsIndex: lmObsTrack, lmObsUntrack,
 * lmObsIds, lmObsOfSource, its part of the world reset lmObsClearIndex) and the observed speed of a
 * cell (lmObsVelocity).
 * One of the multibox reconciliation family, moved unchanged out of multibox/mb-food-dedup.js (#80 D2)
 * and loaded in its order: mb-feed-match.js, mb-looks.js, mb-twins.js, mb-observations.js,
 * mb-motion-conf.js, mb-food-store.js, mb-food-frame.js, mb-food-dedup.js (last: its
 * _lmCore_mb_food_dedup flag marks the whole family loaded). Classic script: its top-level
 * names are the page globals they always were, shared with the other files of the family.
 */
/*
 * ═══════════════════════════════════════════════════════════════════════════
 * MULTIBOX / FULL MAP: OBSERVATIONS PER CONNECTION (the one food list: mb-food-store.js)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Every cell object is what one connection saw: the main socket (spectator 0)
 * or a spect.js unit / spectator (spectator = its number), with _lmSrc,
 * _lmGen (socket generation) and _lmRawId (the server's id on that socket).
 *
 * Per-source index: the cells of each spect.js connection are kept in one Set
 * (lmObsTrack / removeCell), so a disconnect or a new socket removes only its
 * own cells without scanning the world.
 */
/* #253 WE-04: the one owner of the per-source observation tables. Each connection's cells are one Set,
 * which also maps the raw id the connection sent to its cell (set._lmIds): the packet path finds a known
 * cell by that number (rawFor). LM.indexedCells, keyed by the unit id (raw id + number * 2^32, above
 * 2^32), stays the global compatibility view written beside it; the index owner keeps, per source, which
 * LM.indexedCells object its raw-id map was last checked against (rawFor), so the readers (spect.js
 * _lmIdsFor, the food reconciliation, the live index inspection) ask this owner instead of reading its
 * tables. lmObsTrack .. lmObsClearIndex are its thin global wrappers. */
class LmObsIndex {
    /** connection number -> its tracked cells */
    private readonly bySrc: Map<ConnectionId, LmObsSet> = new Map();
    /** connection number -> the LM.indexedCells its raw-id map was last checked against (rawFor) */
    private readonly checkedAgainst: Map<ConnectionId, object | null | undefined> = new Map();
    /** a cell joins its connection's set and raw-id map */
    track(cell: LmCell, src: ConnectionId): void {
        var set = this.bySrc.get(src);
        if (!set) {
            this.bySrc.set(src, set = /** @type {LmObsSet} its _lmIds is set next */ ((new Set()) as LmObsSet));
            set._lmIds = new Map();
        }
        set.add(cell);
        cell._lmObsSet = set;
        if (cell._lmRawId != null) set._lmIds.set(cell._lmRawId, cell);
    }
    /** a cell leaves its connection's set (removeCell) */
    untrack(cell: LmCell): void {
        var set = cell._lmObsSet;
        if (set) {
            set.delete(cell);
            cell._lmObsSet = null;
            /* only its own entry (a newer cell under the same raw id keeps its) */
            var ids = set._lmIds;
            if (ids && cell._lmRawId != null && ids.get(cell._lmRawId) === cell) ids.delete(cell._lmRawId);
        }
    }
    /** raw id -> cell of one connection's tracked cells (a Map, or null) */
    ids(src: ConnectionId): Map<number, LmCell> | null {
        var set = this.bySrc.get(src);
        return (set && set._lmIds) || null;
    }
    /** the cells of one connection (a Set, or null) */
    of(src: ConnectionId): LmObsSet | null {
        return this.bySrc.get(src) || null;
    }
    /** every connection's set */
    each(fn: (set: LmObsSet, src: ConnectionId) => void): void {
        this.bySrc.forEach(fn);
    }
    /* One connection's raw id -> cell map for a world update (spect.js _lmIdsFor), or null. After
     * LM.indexedCells was replaced (a flush keeps the connections' cells) each entry is checked once
     * against it: one no longer stored there is dropped, and found there again on its next lookup. Long
     * sessions: each entry's check reads the index through Reflect.get, not a keyed load of its new id
     * string: Chrome 158 kept every such string in the callback's feedback, one per raw map entry for
     * every replacement of the index (a main player's death beside a living unit, Play, a ClearAll),
     * never released (24090 strings after the start of the offline bench world b1000-f10000-s3). */
    rawFor(src: ConnectionId, idx: Record<string, LmCell> | null | undefined): Map<number, LmCell> | null {
        var ids = this.ids(src);
        if (!ids) return null;
        if (this.checkedAgainst.get(src) !== idx) {
            ids.forEach(function (c, raw) { if (!idx || Reflect.get(idx, '' + c.id) !== c) ids!.delete(raw); });
            this.checkedAgainst.set(src, idx);
        }
        return ids;
    }
    /** a new socket of the connection: its raw-id map is checked again at its next world update */
    recheck(src: ConnectionId): void {
        this.checkedAgainst.set(src, null);
    }
    /* the per-source part of the world reset (lmObsClearIndex): every tracked cell counts as removed
     * and leaves its set, the raw-id maps are emptied, then the tables */
    clear(): void {
        this.bySrc.forEach(function (set) {
            set.forEach(function (c) { c._lmObsSet = null; c.removed = true; });
            set.clear();
            if (set._lmIds) set._lmIds.clear();
        });
        this.bySrc.clear();
    }
}
var lmObsIndex = new LmObsIndex();
/** @param {LmCell} cell
 * @param {ConnectionId} src
 * @returns {void} */
function lmObsTrack(cell: LmCell, src: ConnectionId): void {
    lmObsIndex.track(cell, src);
}
/** a cell leaves its connection's set (removeCell)
 * @param {LmCell} cell
 * @returns {void} */
function lmObsUntrack(cell: LmCell): void {
    lmObsIndex.untrack(cell);
}
/* raw id -> cell of one connection's tracked cells (a Map, or null) */
/** @param {ConnectionId} src
 * @returns {Map<number, LmCell> | null} */
function lmObsIds(src: ConnectionId): Map<number, LmCell> | null {
    return lmObsIndex.ids(src);
}
/* the cells of one connection (a Set, or null) */
/** @param {ConnectionId} src
 * @returns {LmObsSet | null} */
function lmObsOfSource(src: ConnectionId): LmObsSet | null {
    return lmObsIndex.of(src);
}
/* Speed of a cell from its last two packet positions (units per ms), before the new
 * position is stored. Copies on two connections are compared at one time with it. Not known
 * (undefined) before a second packet or after a gap of more than 1 s: the twin test then takes
 * the other copy's speed (_lmMbTwinTol; with 0 a moving cell's new copy was not matched).
 * For the motion-aware threat (lmObsMotionConf) also when that speed was measured: _lmVelocityAt,
 * the time (now: the connection's packet clock, Date.now() when the message is handled, the same
 * value as updateTime) of a recomputed speed only, and _lmVelSize, the last packet's size (the
 * authoritative targetSize the speed starts from). A packet that keeps the speed (under 8 ms) moves
 * updateTime on but not _lmVelocityAt: the speed ages. 0: no speed the threat may use (none, not
 * finite, after a gap, or from two packets handled within 16 ms, a burst of the network or of the
 * Full Map tile queue's slices, not the server's 40 ms tick: the distance over a compressed time). */
/** @param {LmCell} cell
 * @param {number} x the new packet position (world frame)
 * @param {number} y
 * @param {number} now
 * @returns {void} */
function lmObsVelocity(cell: LmCell, x: number, y: number, now: number): void {
    /* Advance handoff packet-revision before any early return (including dt < 8 ms) so same-ms packets retire active ease displacement. */
    if (cell._lmMbEaseRev !== undefined) cell._lmMbEaseRev++;
    var t = cell.updateTime;
    if (!t || !Number.isFinite(cell.targetX) || !Number.isFinite(cell.targetY)) {
        cell._lmVX = cell._lmVY = undefined;
        cell._lmVelocityAt = 0;
        return;
    }
    var dt = now - t;
    if (dt < 8) return; /* two packets in one tick: keep the speed (and its time) */
    if (dt > 1000) {
        cell._lmVX = cell._lmVY = undefined;
        cell._lmVelocityAt = 0;
        return;
    }
    var vx = cell._lmVX = (x - cell.targetX) / dt;
    var vy = cell._lmVY = (y - cell.targetY) / dt;
    cell._lmVelocityAt = dt >= 16 && isFinite(vx) && isFinite(vy) ? now : 0;
    cell._lmVelSize = cell.targetSize;
}
/* The per-source index part of the world reset (lmObsResetAll, mb-food-store.js, the only caller and
 * the only complete reset): every tracked cell counts as removed and leaves its set, the raw-id maps
 * are emptied, then the index. */
/** @returns {void} */
function lmObsClearIndex(): void {
    lmObsIndex.clear();
}

/* #116 B5: an on-demand check of the live cell indexes (the console, a test, after an anomaly; never
 * per frame): every cell of LM.cells once, in its slot, live, under its id in LM.indexedCells and, for
 * a spect.js connection's cell, in its source set and raw-id map (lmObsTrack). Reports at most limit
 * problems (default 128, at most 1024) with numbers only; changes nothing (a broken index is its
 * owner's cleanup to repair, not this check's). For the native agar.io / Full Map lists.
 * #134 LM-B13: a live cell (LM.cells and the food lists) is also checked for an observation of an
 * earlier socket of its source (its _lmGen against the connection's generation now; an unknown one on
 * either side is none), a position, size or target that is not a finite number, a pellet pool holding
 * it (lmMainFoodPool, a unit's _lmFoodPool) and the removal fades (LM.removedCells) listing it. */
interface LmFmIndexProblem {
    kind: 'duplicate-object' | 'duplicate-id' | 'removed-in-live' | 'wrong-slot' | 'global-index' | 'source-set' | 'raw-index' |
        'stale-generation' | 'bad-geometry' | 'pooled-live' | 'fading-live';
    id: CellId;
    source: number;
    generation: number | undefined;
}
/** @param {number} [limit] @returns {LmFmIndexProblem[]} */
function lmFmInspectLiveIndexes(limit?: number): LmFmIndexProblem[] {
    var LM = window.legendmod, out: LmFmIndexProblem[] = [];
    if (!LM) return out;
    var cap = typeof limit === 'number' && Number.isFinite(limit) ? Math.max(0, Math.min(1024, Math.floor(limit))) : 128;
    var seen = new Set<LmCell>(), ids = new Set<CellId>(), cells = LM && LM.cells ? LM.cells : [];
    var add = function (kind: LmFmIndexProblem['kind'], c: LmCell): void {
        if (out.length < cap) out.push({ kind: kind, id: c.id, source: typeof c.spectator === 'number' ? c.spectator : 0, generation: c._lmGen });
    };
    /* each source's generation now, the pellets the pools hold and the removal fades */
    var srcGen: (number | undefined)[] = [], pooled = new Set<LmCell>(), fading = new Set<LmCell>(LM && LM.removedCells ? LM.removedCells : []);
    var sps = window.spects || [];
    for (var si = 0; si < sps.length; si++) {
        var sp = sps[si];
        if (!sp || !(sp.number > 0)) continue;
        srcGen[sp.number] = sp.connectionGeneration;
        if (sp._lmFoodPool) for (var pi = 0; pi < sp._lmFoodPool.length; pi++) pooled.add(sp._lmFoodPool[pi]);
    }
    if (typeof lmMainFoodPool !== 'undefined') for (var mi = 0; mi < lmMainFoodPool.length; mi++) pooled.add(lmMainFoodPool[mi]);
    var deep = function (c: LmCell): void {
        var s = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0;
        var g = s > 0 ? srcGen[s] : LM._connectSeq;
        if (c._lmGen !== undefined && g !== undefined && c._lmGen !== g) add('stale-generation', c);
        if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.size) || c.size < 0 ||
            !Number.isFinite(c.targetX) || !Number.isFinite(c.targetY) || !Number.isFinite(c.targetSize)) add('bad-geometry', c);
        if (pooled.has(c)) add('pooled-live', c);
        if (fading.has(c)) add('fading-live', c);
    };
    for (var i = 0; i < cells.length && out.length < cap; i++) {
        var c = cells[i];
        if (!c) continue;
        deep(c);
        if (seen.has(c)) add('duplicate-object', c);
        seen.add(c);
        if (ids.has(c.id)) add('duplicate-id', c);
        ids.add(c.id);
        if (c.removed) add('removed-in-live', c);
        if (c._cellsIdx !== i) add('wrong-slot', c);
        if (!LM.indexedCells || LM.indexedCells[c.id] !== c) add('global-index', c);
        var s = c.spectator;
        if (typeof s === 'number' && s > 0) {
            var set = lmObsIndex.of(s);
            if (!set || !set.has(c)) add('source-set', c);
            if (c._lmRawId != null && (!set || !set._lmIds || set._lmIds.get(c._lmRawId) !== c)) add('raw-index', c);
        }
    }
    var auxLists: [LmCell[] | undefined, '_foodIdx' | '_foodMultiIdx' | '_virusIdx' | '_playerIdx' | '_playerMultiIdx', boolean][] = [
        [LM.food, '_foodIdx', true],
        [LM.foodMulti, '_foodMultiIdx', true],
        [LM.viruses, '_virusIdx', false],
        [LM.playerCells, '_playerIdx', false],
        [LM.playerCellsMulti, '_playerMultiIdx', false]
    ];
    var foodSeen = new Set<LmCell>();
    for (var li = 0; li < auxLists.length && out.length < cap; li++) {
        var list = auxLists[li][0], idxKey = auxLists[li][1], isFoodList = auxLists[li][2];
        if (!list) continue;
        var listSeen = new Set<LmCell>();
        for (var j = 0; j < list.length && out.length < cap; j++) {
            var ac = list[j];
            if (!ac) continue;
            if (listSeen.has(ac)) add('duplicate-object', ac);
            listSeen.add(ac);
            if (isFoodList) {
                foodSeen.add(ac);
                deep(ac);
                if (typeof ac.spectator === 'number' && ac.spectator > 0) {
                    var fset = lmObsIndex.of(ac.spectator);
                    if (!fset || !fset.has(ac)) add('source-set', ac);
                    if (ac._lmRawId != null && (!fset || !fset._lmIds || fset._lmIds.get(ac._lmRawId) !== ac)) add('raw-index', ac);
                }
            }
            else if (!seen.has(ac)) add('source-set', ac);
            if (ac.removed) add('removed-in-live', ac);
            if (ac[idxKey] !== undefined && ac[idxKey] !== j) add('wrong-slot', ac);
            if (LM.indexedCells && LM.indexedCells[ac.id] !== ac) add('global-index', ac);
        }
    }
    lmObsIndex.each(function (srcSet) {
        if (out.length >= cap) return;
        srcSet.forEach(function (sc) {
            if (out.length >= cap) return;
            if (sc.removed) add('removed-in-live', sc);
            else if (sc.isFood) {
                if (!foodSeen.has(sc)) { deep(sc); add('source-set', sc); }
                if (!LM.indexedCells || LM.indexedCells[sc.id] !== sc) add('global-index', sc);
            } else if (!seen.has(sc)) {
                deep(sc);
                add('source-set', sc);
            }
            if (srcSet._lmIds && sc._lmRawId != null && srcSet._lmIds.get(sc._lmRawId) !== sc) add('raw-index', sc);
        });
        if (srcSet._lmIds && out.length < cap) {
            srcSet._lmIds.forEach(function (rc, rawId) {
                if (out.length >= cap || !rc) return;
                if (!srcSet.has(rc) || rc.removed || rc._lmRawId !== rawId ||
                    (rc.isFood && (!foodSeen.has(rc) || !LM.indexedCells || LM.indexedCells[rc.id] !== rc))) add('raw-index', rc);
            });
        }
    });
    if (LM.indexedCells && out.length < cap) {
        var idxKeys = Object.keys(LM.indexedCells);
        for (var ki = 0; ki < idxKeys.length && out.length < cap; ki++) {
            var ic = LM.indexedCells[idxKeys[ki]];
            if (!ic) continue;
            if (ic.removed) add('removed-in-live', ic);
            else if (!ic.isFood && !seen.has(ic)) add('global-index', ic);
            else if (ic.isFood && !foodSeen.has(ic)) add('global-index', ic);
        }
    }
    return out;
}

window._lmCore_mb_observations = true;
