// @ts-check
/* mb-food-store.js — The one reconciled food store of every connection (_lmFood, the GPU box
 * _lmFoodBox, spatial buckets, entries, regroup, attach / detach, lmFoodAdd, lmFoodRemove,
 * lmFoodRebuild) and the world reset coordinator lmObsResetAll.
 * One of the multibox reconciliation family, moved unchanged out of multibox/mb-food-dedup.js (#80 D2)
 * and loaded in its order: mb-feed-match.js, mb-looks.js, mb-twins.js, mb-observations.js,
 * mb-motion-conf.js, mb-food-store.js, mb-food-frame.js, mb-food-dedup.js (last: its
 * _lmCore_mb_food_dedup flag marks the whole family loaded). Classic script: its top-level
 * names are the page globals they always were, shared with the other files of the family.
 */
/*
 * ═══════════════════════════════════════════════════════════════════════════
 * MULTIBOX / FULL MAP: ONE FOOD LIST
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Food: the main socket's pellets are in LM.food, each other connection's in
 * LM.foodMulti; with Full Map one pellet is seen by up to every spectator. The
 * pellets of all connections are reconciled into one list (lmFoodDrawList),
 * drawn by both the Canvas2D and the Expanding Land WebGL food pass: one
 * entry per pellet, the main socket's copy first, then the lowest connection
 * number. Copies of one pellet are found in a spatial hash of 16-unit buckets
 * (the bucket and its 8 neighbours are searched; a bucket is an index, not an
 * identity): same size (within 1), at most LM_FOOD_TOL from the drawn copy, at
 * most one copy per connection, the nearest first, the same whatever order the
 * copies came in (_lmFoodRegroup). Raw ids are never compared (each connection
 * has its own ids) and neither is the colour (not the same on every connection).
 * Live captures: copies of one pellet on two calibrated connections are 0.4-1.4
 * apart (median), at most about 4 (integer rounding); pellets of one size closer
 * than 5 are rare, and two pellets of one connection are never merged. Two
 * pellets close together stay two. The list only runs while another connection has food;
 * alone, LM.food is drawn as before.
 */
var LM_FOOD_BUCKET = 16;
var LM_FOOD_TOL = 5;
/** @type {LmFoodState} */
var _lmFood: LmFoodState = {
    on: false,
    /* drawn pellets (one cell per pellet) and their entries, same slots */
    list: [],
    ents: [],
    grid: new Map(),
    pool: [],
    /* copies held from other connections than the main socket */
    spectObs: 0,
    /* each connection's transform when its pellets were placed (lmFoodFrame) */
    sig: new Map(),
    /* whether each connection fed the list last frame (spect.js _lmFeedOk) */
    feed: new Map(),
    /* the connections whose pellets are stale evidence (verified, not contributing: lmFoodFrame) */
    stale: new Map(),
    /* every pellet to be placed again at the next frame (lmFoodReplaceAll) */
    replaceAll: false,
    /* the other copies of a pellet just eaten (lmFoodRemove; reused, empty between calls) */
    eat: []
};
/* Main-socket pellets suppressed by a verified spectator eat (_lmFoodEaten) even after the
 * last spectator leaves and _lmFood.on goes false: kept out of lmFoodDrawList() without
 * mutating LM.food or its indices. Empty in the ordinary no-suppression case. */
var _lmFoodEatenMain: Set<LmCell> = new Set();
var _lmFoodMainFilt: LmCell[] = [];
var _lmFoodMainFiltArr: LmCell[] | null = null;
var _lmFoodMainFiltLen = -1;
var _lmFoodMainFiltRev = -1;
var _lmFoodMainFiltDirty = false;
/* LM.food's pellet box (calMinMax; ok while it is right) and a count of its changes (rev: the GPU
 * food copy is made again). Pellets do not move while listed: added, dropped, or the tab snap. */
/** @type {LmFoodBox} */
var _lmFoodBox: LmFoodBox = { arr: null, len: 0, ok: false, rev: 0, x0: 0, y0: 0, x1: 0, y1: 0 };
/** a pellet c joined the list arr: the box grows (only while it is the box of arr)
 * @param {LmCell[]} arr
 * @param {LmCell} c
 * @returns {void} */
function lmFoodBoxAdd(arr: LmCell[], c: LmCell): void {
    var B = _lmFoodBox;
    B.rev++;
    if (!B.ok || B.arr !== arr) return;
    B.len = arr.length;
    if (c.spectator) return;
    var x = c.x, y = c.y;
    if (x < B.x0) B.x0 = x;
    if (x > B.x1) B.x1 = x;
    if (y < B.y0) B.y0 = y;
    if (y > B.y1) B.y1 = y;
}
/** a pellet c left the list arr
 * @param {LmCell[]} arr
 * @param {LmCell} c
 * @returns {void} */
function lmFoodBoxDrop(arr: LmCell[], c: LmCell): void {
    var B = _lmFoodBox;
    B.rev++;
    if (_lmFoodEatenMain.delete(c)) _lmFoodMainFiltDirty = true;
    if (!B.ok || B.arr !== arr) return;
    B.len = arr.length;
    /* a pellet on the box's edge (or not a number): the box is made again */
    if (!c.spectator && !(c.x > B.x0 && c.x < B.x1 && c.y > B.y0 && c.y < B.y1)) B.ok = false;
}
/** the box of food's own pellets (not a spectator's) now: _lmFoodBox while it is that box, else
 * made again from food (the one scan: calMinMax and lmMainSrvView). With no own pellet x0 > x1.
 * @param {LmCell[]} food
 * @returns {LmFoodBox} */
function lmFoodBoxNow(food: LmCell[]): LmFoodBox {
    var B = _lmFoodBox;
    if (B.ok && B.arr === food && B.len === food.length) return B;
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    var len = food.length, i = 0, len4 = len & ~3;
    for (; i < len4; i += 4) {
        var f0 = food[i], f1 = food[i + 1], f2 = food[i + 2], f3 = food[i + 3];
        if (!f0 || !f1 || !f2 || !f3) continue;
        if (!f0.spectator) {
            var x0 = f0.x, y0 = f0.y;
            if (x0 < minX) minX = x0; if (x0 > maxX) maxX = x0;
            if (y0 < minY) minY = y0; if (y0 > maxY) maxY = y0;
        }
        if (!f1.spectator) {
            var x1 = f1.x, y1 = f1.y;
            if (x1 < minX) minX = x1; if (x1 > maxX) maxX = x1;
            if (y1 < minY) minY = y1; if (y1 > maxY) maxY = y1;
        }
        if (!f2.spectator) {
            var x2 = f2.x, y2 = f2.y;
            if (x2 < minX) minX = x2; if (x2 > maxX) maxX = x2;
            if (y2 < minY) minY = y2; if (y2 > maxY) maxY = y2;
        }
        if (!f3.spectator) {
            var x3 = f3.x, y3 = f3.y;
            if (x3 < minX) minX = x3; if (x3 > maxX) maxX = x3;
            if (y3 < minY) minY = y3; if (y3 > maxY) maxY = y3;
        }
    }
    for (; i < len; i++) {
        var f = food[i];
        if (!f || f.spectator) continue;
        var x = f.x, y = f.y;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    B.x0 = minX; B.x1 = maxX;
    B.y0 = minY; B.y1 = maxY;
    B.arr = food;
    B.len = len;
    B.ok = true;
    return B;
}
/** The main socket's server view now (minX minY maxX maxY into out, null: none): the box of its
 * own pellets in LM.food (lmFoodBoxNow) padded by a pellet's radius, as calMinMax pads it. It
 * comes from the same world updates as the main socket's cells, so the hide step's main view rule
 * (lmMbFrameHide) and the food stale sweep read where the main socket sees now. LM.srvViewMin/Max
 * (calMinMax, drawn under the cells after the hide step) is the previous frame's box grown by the
 * camera point: after a jump of the main view (a new spectated player, a zoom) it still held the
 * old view for a frame, and a camera (opcode 17) applied before its world update grew it over
 * the cells between the two, so cells only Full Map tiles saw there were hidden as late copies,
 * drawn by no connection (FM-VIEW).
 * @param {number[]} out
 * @returns {number[] | null} */
function lmMainSrvView(out: number[]): number[] | null {
    var LM = window.legendmod, food = LM && LM.food;
    if (!food || !food.length) return null;
    var B = lmFoodBoxNow(food);
    if (!(B.x1 >= B.x0) || !(B.y1 >= B.y0)) return null;
    var pad = 10 + (typeof defaultSettings !== 'undefined' && defaultSettings && defaultSettings.foodSize > 0 ? defaultSettings.foodSize : 0);
    out[0] = B.x0 - pad; out[1] = B.y0 - pad; out[2] = B.x1 + pad; out[3] = B.y1 + pad;
    out.length = 4;
    return out;
}
/** a pellet's connection (0: the main socket)
 * @param {LmCell} c
 * @returns {ConnectionId} */
function _lmFoodSrcOf(c: LmCell): ConnectionId {
    return typeof c._lmSrc === 'number' && c._lmSrc > 0 ? c._lmSrc : (typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator :
        /** @type {ConnectionId} the main connection */ ((0) as ConnectionId));
}
/** the key of bucket (bx, by)
 * @param {number} bx
 * @param {number} by
 * @returns {number} */
function _lmFoodKey(bx: number, by: number): number {
    return (bx + 32768) * 65536 + (by + 32768);
}
/** a pellet's place (its packet's, else the drawn one)
 * @param {LmCell} c
 * @returns {number} */
function _lmFoodPosX(c: LmCell): number {
    return Number.isFinite(c.targetX) ? c.targetX : c.x;
}
/** @param {LmCell} c
 * @returns {number} */
function _lmFoodPosY(c: LmCell): number {
    return Number.isFinite(c.targetY) ? c.targetY : c.y;
}
/* The connections that have a copy of a pellet: bits of an integer (no Set made per pellet: a
 * Full Map start places some 10000 of them at once), one bit per connection with listed copies,
 * its rank (_lmFoodRk, by connection number): connection numbers grow past 30 with Full Map
 * turned off and on (tiles 19-34, a unit 35) and put a Set on every entry. A Set past 31 such
 * connections at once (main + 15 tiles + 6 units is 22). The rank is the connection's while it
 * has a copy in the list (_lmFoodRkN counts them), so no entry keeps the bit of a rank given to
 * another connection. */
/** @type {(number | undefined)[]} */
var _lmFoodRk: (number | undefined)[] = [], _lmFoodRkN = /** @type {number[]} */ (([]) as number[]), _lmFoodRkUsed = 0;
/** @param {number} src a connection number (cell._lmFoodSrcN)
 * @returns {void} */
function _lmFoodRankIn(src: number): void {
    if (_lmFoodRkN[src] > 0) {
        _lmFoodRkN[src]++;
        return;
    }
    var free = ~_lmFoodRkUsed & 0x7fffffff, r = free ? 31 - Math.clz32(free & -free) : 31 + src;
    if (r < 31) _lmFoodRkUsed |= 1 << r;
    _lmFoodRk[src] = r;
    _lmFoodRkN[src] = 1;
}
/** @param {number} src
 * @returns {void} */
function _lmFoodRankOut(src: number): void {
    if (!(_lmFoodRkN[src] > 0) || --_lmFoodRkN[src]) return;
    var r = _lmFoodRk[src];
    if (/** @type {number} set while its count is above 0 */ ((r) as number) < 31) _lmFoodRkUsed &= ~(1 << /** @type {number} */ ((r) as number));
    _lmFoodRk[src] = undefined;
}
/** @returns {void} */
function _lmFoodRankReset(): void {
    _lmFoodRk.length = 0;
    _lmFoodRkN.length = 0;
    _lmFoodRkUsed = 0;
}
/** @param {LmFoodEntry} e
 * @param {number} src a connection number (cell._lmFoodSrcN)
 * @returns {boolean} */
function _lmFoodHasSrc(e: LmFoodEntry, src: number): boolean {
    var r = _lmFoodRk[src];
    if (r === undefined) return false;
    return r < 31 ? (e.mask & (1 << r)) !== 0 : !!(e.maskX && e.maskX.has(r));
}
/** @param {LmFoodEntry} e
 * @param {number} src
 * @param {boolean} on
 * @returns {void} */
function _lmFoodSrcSet(e: LmFoodEntry, src: number, on: boolean): void {
    var r = _lmFoodRk[src];
    if (r === undefined) return;
    if (r < 31) {
        if (on) e.mask |= 1 << r;
        else e.mask &= ~(1 << r);
    } else if (on) {
        (e.maskX || (e.maskX = new Set())).add(r);
    } else if (e.maskX) e.maskX.delete(r);
}
/* The grouping does not depend on the order the copies came in. Each copy keeps the place it was
 * put with (_lmFoodX/_lmFoodY/_lmFoodS/_lmFoodInv). A change groups again only the copies
 * connected to it (within LM_FOOD_TOL of each other, size +-1, any connection), in a fixed order:
 * drawn before hidden, main socket first, then the lowest connection number, then the place and
 * the raw id. A group's first copy is drawn and is the entry's place; a copy joins a group only
 * within LM_FOOD_TOL of that drawn copy and only if the group has no copy of its connection, the
 * nearest pairs first. Before, the first copy to come made the entry and kept it: copies of one
 * pellet were grouped by arrival, a hidden copy could be up to 2 x LM_FOOD_TOL from the drawn one
 * and the entry stayed at a place its drawn copy had left.
 * An entry is "lone" when it was grouped with no other entry around (no copy of another entry
 * within LM_FOOD_TOL of its copies): nearly every pellet. A copy that leaves a lone entry, or comes
 * next to one, needs no search around it (a disconnect takes out thousands of copies at once). */
var LM_FOOD_COMP_MAX = 64;
/* reused work state (nothing made per packet): the search's mark, whether it stopped at
 * LM_FOOD_COMP_MAX (its groups are then not known to be lone), the copies around a change, the
 * places still to look around, the buckets around one place, the entries of the search's current
 * step and the place of the change (_lmFoodGather), the groups made, the candidate
 * pairs (distance, copy, group) and their order; the grid and the constants, read here in one go */
/** @type {LmFoodWork} */
var _lmFoodW: LmFoodWork = { stamp: 0, capped: false, comp: [], front: [], bks: [], lvl: [], ox: 0, oy: 0, groups: [], pairs: [], ord: [], grid: _lmFood.grid, tol: LM_FOOD_TOL, max: LM_FOOD_COMP_MAX, bsz: LM_FOOD_BUCKET };
/* a copy's connection (_lmFoodSrcOf) is kept on it while it is in the list: _lmFoodSrcN */
/** @param {LmCell} a
 * @param {LmCell} b
 * @returns {number} */
function _lmFoodCmp(a: LmCell, b: LmCell): number {
    if (a._lmFoodInv !== b._lmFoodInv) return a._lmFoodInv ? 1 : -1;
    var d = a._lmFoodSrcN - b._lmFoodSrcN;
    if (d) return d;
    d = a._lmFoodX - b._lmFoodX;
    if (d) return d;
    d = a._lmFoodY - b._lmFoodY;
    if (d) return d;
    return (a._lmRawId || a.id || 0) - (b._lmRawId || b.id || 0);
}
/* a new entry drawn with (and placed at) the copy `anchor`; Rainbow food draws it in the colour it
 * had first, also when another connection's copy (its own colour) is drawn later */
/** @param {LmCell} anchor
 * @returns {LmFoodEntry} */
function _lmFoodEntNew(anchor: LmCell): LmFoodEntry {
    var F = _lmFood, x = anchor._lmFoodX, y = anchor._lmFoodY;
    var e = { x: x, y: y, size: anchor._lmFoodS, obs: [anchor], mask: 0, maskX: null, rep: anchor, slot: F.list.length, key: _lmFoodKey(Math.floor(x / LM_FOOD_BUCKET), Math.floor(y / LM_FOOD_BUCKET)), bslot: -1, st: 0, lone: false, color: anchor.color };
    _lmFoodSrcSet(e, anchor._lmFoodSrcN, true);
    anchor._lmFoodEnt = e;
    var b = F.grid.get(e.key);
    if (!b) {
        b = F.pool.length ? /** @type {LmFoodEntry[]} the pool is not empty */ ((F.pool.pop()) as LmFoodEntry[]) : [];
        F.grid.set(e.key, b);
    }
    e.bslot = b.length;
    b.push(e);
    F.list.push(anchor);
    F.ents.push(e);
    return e;
}
/** @param {LmFoodEntry} e
 * @param {LmCell} c
 * @returns {void} */
function _lmFoodEntAdd(e: LmFoodEntry, c: LmCell): void {
    e.obs.push(c);
    _lmFoodSrcSet(e, c._lmFoodSrcN, true);
    c._lmFoodEnt = e;
}
/* an entry drawn with another of its copies: to that copy's place (and bucket, O(1)) */
/** @param {LmFoodEntry} ent
 * @param {LmCell} rep
 * @returns {void} */
function _lmFoodEntMove(ent: LmFoodEntry, rep: LmCell): void {
    var F = _lmFood, x = rep._lmFoodX, y = rep._lmFoodY;
    ent.rep = rep;
    F.list[ent.slot] = rep;
    ent.x = x;
    ent.y = y;
    ent.size = rep._lmFoodS;
    var key = _lmFoodKey(Math.floor(x / LM_FOOD_BUCKET), Math.floor(y / LM_FOOD_BUCKET));
    if (key === ent.key) return;
    var b = F.grid.get(ent.key);
    if (b) {
        var last = /** @type {LmFoodEntry} the bucket holds ent */ ((b.pop()) as LmFoodEntry);
        if (last !== ent) {
            b[ent.bslot] = last;
            last.bslot = ent.bslot;
        }
        if (!b.length) {
            F.grid.delete(ent.key);
            F.pool.push(b);
        }
    }
    ent.key = key;
    var nb = F.grid.get(key);
    if (!nb) {
        nb = F.pool.length ? /** @type {LmFoodEntry[]} the pool is not empty */ ((F.pool.pop()) as LmFoodEntry[]) : [];
        F.grid.set(key, nb);
    }
    ent.bslot = nb.length;
    nb.push(ent);
}
/* an entry out of its bucket and of the list (O(1), slots kept right); its copies stay in obs */
/** @param {LmFoodEntry} ent
 * @returns {void} */
function _lmFoodEntDrop(ent: LmFoodEntry): void {
    var F = _lmFood;
    if (ent.slot < 0) return;
    var bucket = F.grid.get(ent.key);
    if (bucket) {
        var last = /** @type {LmFoodEntry} the bucket holds ent */ ((bucket.pop()) as LmFoodEntry);
        if (last !== ent) {
            bucket[ent.bslot] = last;
            last.bslot = ent.bslot;
        }
        if (!bucket.length) {
            F.grid.delete(ent.key);
            F.pool.push(bucket);
        }
    }
    var lastEnt = /** @type {LmFoodEntry} ent is listed: not empty */ ((F.ents.pop()) as LmFoodEntry), lastRep = /** @type {LmCell} */ ((F.list.pop()) as LmCell);
    if (lastEnt !== ent) {
        F.ents[ent.slot] = lastEnt;
        F.list[ent.slot] = lastRep;
        lastEnt.slot = ent.slot;
    }
    ent.slot = -1;
    ent.rep = null;
}
/* Adds to `out` the whole entries of every copy within LM_FOOD_TOL (size +-1) of a place in
 * `front` (copies: a new one, or a departed one's old place), and of the copies so reached, at
 * most LM_FOOD_COMP_MAX copies. The search goes step by step (the entries next to the places, then
 * the entries next to their copies, ...); in the step that goes past LM_FOOD_COMP_MAX the entries
 * nearest the change (front[0]) come first, as many as fit, then the search stops. So the copies
 * grouped again do not depend on the order of the entries in the buckets (before, the entries met
 * first in the buckets were taken up to the limit, then any smaller one after them: the same groups
 * and the same change were grouped in another way when only the order in a bucket differed, which
 * follows the copies that came and went there). The 3x3 buckets of a place are looked up once for
 * all places in one bucket (the copies of one pellet nearly always are); around a lone entry's
 * copies there is nothing more to find. Empties `front`. */
/** @param {LmCell[]} out
 * @param {LmCell[]} front
 * @returns {LmCell[]} out */
function _lmFoodGather(out: LmCell[], front: LmCell[]): LmCell[] {
    var W = _lmFoodW, grid = W.grid, stamp = ++W.stamp, bks = W.bks, lvl = W.lvl, capped = false;
    var tol = W.tol, tol2 = tol * tol, far = 2 * tol, max = W.max, bsz = W.bsz;
    var lbx = NaN, lby = NaN, nb = 0;
    /* the places of this step end at `end`; `keep`: the copies taken before it; lvl: its entries */
    var end = front.length, keep = out.length;
    if (front.length) {
        W.ox = front[0]._lmFoodX;
        W.oy = front[0]._lmFoodY;
    }
    for (var q = 0; q < front.length; q++) {
        if (q === end) {
            if (capped) break;
            end = front.length;
            keep = out.length;
            lvl.length = 0;
        }
        var p = front[q], px = p._lmFoodX, py = p._lmFoodY, ps = p._lmFoodS;
        var bx = Math.floor(px / bsz), by = Math.floor(py / bsz);
        if (bx !== lbx || by !== lby) {
            lbx = bx;
            lby = by;
            nb = 0;
            /* _lmFoodKey(bx + ox, by + oy) for ox, oy in -1..1 */
            for (var kx = (bx + 32767) * 65536, ox = 0; ox < 3; ox++, kx += 65536) {
                for (var k = kx + by + 32767, oy = 0; oy < 3; oy++, k++) {
                    var b = grid.get(k);
                    if (b) bks[nb++] = b;
                }
            }
        }
        for (var t = 0; t < nb; t++) {
            var bucket = /** @type {LmFoodEntry[]} t < nb: a bucket */ ((bks[t]) as LmFoodEntry[]);
            for (var i = 0; i < bucket.length; i++) {
                var e = bucket[i];
                /* its copies are within LM_FOOD_TOL of its place */
                if (e.st === stamp || e.x - px > far || px - e.x > far || e.y - py > far || py - e.y > far) continue;
                var near = false, j;
                for (j = 0; j < e.obs.length && !near; j++) {
                    var m = e.obs[j], dx = m._lmFoodX - px, dy = m._lmFoodY - py;
                    near = dx * dx + dy * dy <= tol2 && Math.abs(m._lmFoodS - ps) <= 1;
                }
                if (!near) continue;
                e.st = stamp;
                lvl.push(e);
                if (capped) continue;
                if (out.length + e.obs.length > max) {
                    /* this step is taken again below, in the fixed order */
                    capped = true;
                    out.length = keep;
                    continue;
                }
                for (j = 0; j < e.obs.length; j++) {
                    out.push(e.obs[j]);
                    if (!e.lone) front.push(e.obs[j]);
                }
            }
        }
    }
    for (t = 0; t < bks.length; t++) bks[t] = null;
    if (capped) {
        /* the step that went over: nearest the change first, up to the first entry that does not
         * fit; the ones left out are no longer known to be alone either */
        lvl.sort(_lmFoodLvlCmp);
        var fits = true;
        for (i = 0; i < lvl.length; i++) {
            e = lvl[i];
            e.lone = false;
            if (fits && out.length + e.obs.length > max) fits = false;
            if (fits) for (j = 0; j < e.obs.length; j++) out.push(e.obs[j]);
        }
    }
    lvl.length = 0;
    front.length = 0;
    W.capped = capped;
    return out;
}
/* entries of the step that went over: by distance to the change, then place, then the drawn
 * copy's connection and raw id (one copy, one entry) */
/** @param {LmFoodEntry} a
 * @param {LmFoodEntry} b
 * @returns {number} */
function _lmFoodLvlCmp(a: LmFoodEntry, b: LmFoodEntry): number {
    var W = _lmFoodW, ax = a.x - W.ox, ay = a.y - W.oy, bx = b.x - W.ox, by = b.y - W.oy;
    var d = ax * ax + ay * ay - (bx * bx + by * by);
    if (d) return d;
    d = a.x - b.x;
    if (d) return d;
    d = a.y - b.y;
    if (d) return d;
    d = /** @type {LmCell} a listed entry: its drawn copy */ ((a.rep) as LmCell)._lmFoodSrcN - /** @type {LmCell} */ ((b.rep) as LmCell)._lmFoodSrcN;
    if (d) return d;
    return (/** @type {LmCell} */ ((a.rep) as LmCell)._lmRawId || /** @type {LmCell} */ ((a.rep) as LmCell).id || 0) - (/** @type {LmCell} */ ((b.rep) as LmCell)._lmRawId || /** @type {LmCell} */ ((b.rep) as LmCell).id || 0);
}
/* candidate pairs by distance; equal distances keep the order they were listed in (the copies,
 * then the groups, in the fixed order) */
/** @param {number} p
 * @param {number} q
 * @returns {number} */
function _lmFoodPairCmp(p: number, q: number): number {
    var pairs = _lmFoodW.pairs;
    return pairs[p] - pairs[q] || p - q;
}
/* the copies `cells` (their entries dropped first) grouped again, as described above */
/** @param {LmCell[]} cells
 * @returns {void} */
function _lmFoodRegroup(cells: LmCell[]): void {
    var i, j, k, n = cells.length, tol2 = LM_FOOD_TOL * LM_FOOD_TOL;
    for (i = 0; i < n; i++) {
        var old = cells[i]._lmFoodEnt;
        /* the colour of the pellet it was a copy of (that entry may be dropped already; or kept
         * over a rebuild of the list, _lmFoodAttach) */
        cells[i]._lmFoodCol = old ? old.color : (cells[i]._lmFoodCol || null);
        if (old) _lmFoodEntDrop(old);
        cells[i]._lmFoodEnt = null;
    }
    /* insertion sort: a component is a few copies */
    for (i = 1; i < n; i++) {
        var c = cells[i];
        for (j = i - 1; j >= 0 && _lmFoodCmp(cells[j], c) > 0; j--) cells[j + 1] = cells[j];
        cells[j + 1] = c;
    }
    var W = _lmFoodW, groups = W.groups, pairs = W.pairs, ord = W.ord;
    groups.length = 0;
    for (i = 0; i < n; i = j) {
        var a = cells[i], src = a._lmFoodSrcN;
        for (j = i + 1; j < n && cells[j]._lmFoodSrcN === src && cells[j]._lmFoodInv === a._lmFoodInv; j++);
        pairs.length = 0;
        ord.length = 0;
        for (k = i; k < j; k++) {
            c = cells[k];
            for (var g = 0; g < groups.length; g++) {
                var e = groups[g], r = /** @type {LmCell} a group made here: its drawn copy */ ((e.rep) as LmCell);
                if (_lmFoodHasSrc(e, src) || !(Math.abs(r._lmFoodS - c._lmFoodS) <= 1)) continue;
                var dx = r._lmFoodX - c._lmFoodX, dy = r._lmFoodY - c._lmFoodY, d = dx * dx + dy * dy;
                if (d <= tol2) {
                    ord.push(pairs.length);
                    pairs.push(d, k, g);
                }
            }
        }
        /* nearest pairs first (stable: equal distances in the listed order) */
        if (ord.length > 16) ord.sort(_lmFoodPairCmp);
        else {
            for (k = 1; k < ord.length; k++) {
                var o = ord[k], od = pairs[o], m = k - 1;
                for (; m >= 0 && pairs[ord[m]] > od; m--) ord[m + 1] = ord[m];
                ord[m + 1] = o;
            }
        }
        for (k = 0; k < ord.length; k++) {
            var ci = pairs[ord[k] + 1], ge = groups[pairs[ord[k] + 2]];
            if (cells[ci]._lmFoodEnt || _lmFoodHasSrc(ge, src)) continue;
            _lmFoodEntAdd(ge, cells[ci]);
        }
        for (k = i; k < j; k++) if (!cells[k]._lmFoodEnt) groups.push(_lmFoodEntNew(cells[k]));
    }
    /* one group made of the whole search: no other entry around it */
    if (groups.length === 1 && !W.capped) groups[0].lone = true;
    /* each pellet keeps the colour of the first of its copies that had one */
    for (g = 0; g < groups.length; g++) {
        var go = groups[g].obs;
        for (k = 0; k < go.length && !go[k]._lmFoodCol; k++);
        if (k < go.length) groups[g].color = go[k]._lmFoodCol;
    }
    for (i = 0; i < n; i++) cells[i]._lmFoodCol = null;
    groups.length = 0;
    pairs.length = 0;
    ord.length = 0;
}
/* A copy joins the list. _lmFoodCol: the colour of the pellet it was a copy of before the list
 * was built again (lmFoodReplaceAll, lmFoodRebuild), used once. */
/** @param {LmCell} cell
 * @returns {void} */
function _lmFoodAttach(cell: LmCell): void {
    var F = _lmFood, src = _lmFoodSrcOf(cell), x = _lmFoodPosX(cell), y = _lmFoodPosY(cell), col = cell._lmFoodCol;
    cell._lmFoodCol = null;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    cell._lmFoodX = x;
    cell._lmFoodY = y;
    cell._lmFoodS = Number.isFinite(cell.targetSize) ? cell.targetSize : cell.size;
    cell._lmFoodInv = !!cell.invisible;
    cell._lmFoodSrcN = src;
    cell._lmFoodEnt = null;
    _lmFoodRankIn(src);
    if (src > 0) {
        F.spectObs++;
        /* the transform it was placed with (lmFoodFrame) */
        if (!F.sig.has(src)) F.sig.set(src, _lmFoodSigOf(_lmFoodSpect(src), []));
    }
    var W = _lmFoodW, comp = W.comp;
    comp.push(cell);
    W.front.push(cell);
    _lmFoodGather(comp, W.front);
    if (comp.length === 1) {
        /* nothing near: a pellet of its own */
        comp.length = 0;
        var ne = _lmFoodEntNew(cell);
        if (col) ne.color = col;
        ne.lone = !W.capped;
        return;
    }
    /* the usual case: one more connection's copy of one pellet (no other pellet around) */
    var e = comp[1]._lmFoodEnt!, r = e.rep!, tol2 = LM_FOOD_TOL * LM_FOOD_TOL;
    if (comp.length === e.obs.length + 1 && !_lmFoodHasSrc(e, src)) {
        var dx, dy;
        if (_lmFoodCmp(r, cell) < 0) {
            /* after the drawn copy in the order: joins it when within LM_FOOD_TOL of it */
            dx = r._lmFoodX - cell._lmFoodX;
            dy = r._lmFoodY - cell._lmFoodY;
            if (dx * dx + dy * dy <= tol2 && Math.abs(r._lmFoodS - cell._lmFoodS) <= 1) {
                comp.length = 0;
                _lmFoodEntAdd(e, cell);
                e.lone = !W.capped;
                return;
            }
        } else {
            /* before it (the main socket's copy, most often): drawn from now on when every copy of
             * the pellet is within LM_FOOD_TOL of it, the entry kept (its slot and colour) */
            var all = true;
            for (var i = 0; i < e.obs.length && all; i++) {
                var m = e.obs[i];
                dx = m._lmFoodX - cell._lmFoodX;
                dy = m._lmFoodY - cell._lmFoodY;
                all = dx * dx + dy * dy <= tol2 && Math.abs(m._lmFoodS - cell._lmFoodS) <= 1;
            }
            if (all) {
                comp.length = 0;
                _lmFoodEntAdd(e, cell);
                _lmFoodEntMove(e, cell);
                e.lone = !W.capped;
                return;
            }
        }
    }
    if (col) cell._lmFoodCol = col;
    _lmFoodRegroup(comp);
    comp.length = 0;
}
/* A copy of connection src that is not drawn left ent (its drawn copy stays): may another copy
 * of src now join it? Only one within LM_FOOD_TOL (size +-1) of the drawn copy, that made a group
 * of its own or is no nearer to its own group's drawn copy (in _lmFoodRegroup its pair with ent
 * comes first and the slot is free now); else the groups stay as they are. */
/** @param {LmFoodEntry} ent
 * @param {number} src a connection number (cell._lmFoodSrcN)
 * @returns {boolean} */
function _lmFoodFreedSlot(ent: LmFoodEntry, src: number): boolean {
    var W = _lmFoodW, grid = W.grid, tol2 = W.tol * W.tol, r = /** @type {LmCell} a listed entry: its drawn copy */ ((ent.rep) as LmCell), rx = r._lmFoodX, ry = r._lmFoodY, rs = r._lmFoodS;
    var bx = Math.floor(rx / W.bsz), by = Math.floor(ry / W.bsz);
    for (var kx = (bx + 32767) * 65536, ox = 0; ox < 3; ox++, kx += 65536) {
        for (var k = kx + by + 32767, oy = 0; oy < 3; oy++, k++) {
            var bucket = grid.get(k);
            if (!bucket) continue;
            for (var i = 0; i < bucket.length; i++) {
                var e = bucket[i];
                if (e === ent || !_lmFoodHasSrc(e, src)) continue;
                for (var j = 0; j < e.obs.length; j++) {
                    var m = e.obs[j];
                    if (m._lmFoodSrcN !== src || !(Math.abs(m._lmFoodS - rs) <= 1)) continue;
                    var dx = m._lmFoodX - rx, dy = m._lmFoodY - ry, d = dx * dx + dy * dy;
                    if (d > tol2) continue;
                    if (m === e.rep) return true;
                    var hx = m._lmFoodX - /** @type {LmCell} a listed entry */ ((e.rep) as LmCell)._lmFoodX, hy = m._lmFoodY - /** @type {LmCell} */ ((e.rep) as LmCell)._lmFoodY;
                    if (d <= hx * hx + hy * hy) return true;
                }
            }
        }
    }
    return false;
}
/* A copy leaves its group (removed, or about to be placed again): a hidden copy whose slot no
 * other copy can take leaves the group as it is; otherwise the copies around it are grouped again
 * (the drawn copy left: the next one in the order is drawn, copies too far from it split off). */
/** @param {LmCell} cell
 * @returns {void} */
function _lmFoodDetach(cell: LmCell): void {
    var F = _lmFood, ent = cell._lmFoodEnt;
    if (!ent) return;
    cell._lmFoodEnt = null;
    var obs = ent.obs, k = obs.indexOf(cell);
    if (k < 0) return;
    obs[k] = obs[obs.length - 1];
    obs.pop();
    /* the connection it was put in with */
    var src = cell._lmFoodSrcN;
    _lmFoodSrcSet(ent, src, false);
    _lmFoodRankOut(src);
    if (src > 0) F.spectObs--;
    var W, comp, i;
    if (ent.lone) {
        /* nothing around: only its own copies can change */
        if (!obs.length) {
            _lmFoodEntDrop(ent);
            return;
        }
        if (cell !== ent.rep) return;
        var r = obs[0];
        for (i = 1; i < obs.length; i++) if (_lmFoodCmp(obs[i], r) < 0) r = obs[i];
        var keep = true;
        for (i = 0; i < obs.length && keep; i++) {
            var m = obs[i], dx = m._lmFoodX - r._lmFoodX, dy = m._lmFoodY - r._lmFoodY;
            keep = dx * dx + dy * dy <= LM_FOOD_TOL * LM_FOOD_TOL && Math.abs(m._lmFoodS - r._lmFoodS) <= 1;
        }
        if (keep) {
            /* the next copy in the order is drawn; all others still within LM_FOOD_TOL of it */
            _lmFoodEntMove(ent, r);
            return;
        }
        /* they split: grouped again (still pointing at the dropped entry, for its colour) */
        _lmFoodEntDrop(ent);
        W = _lmFoodW;
        comp = W.comp;
        for (i = 0; i < obs.length; i++) comp.push(obs[i]);
        W.capped = false;
        _lmFoodRegroup(comp);
        comp.length = 0;
        return;
    }
    if (cell !== ent.rep && obs.length && !_lmFoodFreedSlot(ent, src)) return;
    _lmFoodEntDrop(ent);
    W = _lmFoodW;
    comp = W.comp;
    var front = W.front;
    front.push(cell);
    for (i = 0; i < obs.length; i++) {
        comp.push(obs[i]);
        front.push(obs[i]);
    }
    _lmFoodGather(comp, front);
    if (comp.length) _lmFoodRegroup(comp);
    comp.length = 0;
}
/* the list off: every pellet back to LM.food alone (keepFeed: lmFoodRebuild) */
/** @param {boolean} [keepFeed]
 * @returns {void} */
function _lmFoodOff(keepFeed?: boolean): void {
    var F = _lmFood;
    for (var i = 0; i < F.ents.length; i++) {
        var obs = F.ents[i].obs;
        for (var j = 0; j < obs.length; j++) obs[j]._lmFoodEnt = null;
    }
    F.grid.forEach(function (b) { b.length = 0; F.pool.push(b); });
    F.grid.clear();
    F.list.length = 0;
    F.ents.length = 0;
    F.spectObs = 0;
    _lmFoodRankReset();
    F.sig.clear();
    /* LM.food is drawn as it is (and every pellet of it joins the list when it is on again) */
    _lmFoodMainOut = false;
    /* each connection's feed and stale state too: the next frame looks at every connection again */
    if (!keepFeed) {
        F.feed.clear();
        F.stale.clear();
        if (_lmFoodEatenMain.size) {
            _lmFoodEatenMain.clear();
            _lmFoodBox.rev++;
        }
        _lmFoodMainFiltArr = null;
        _lmFoodMainFiltLen = -1;
        _lmFoodMainFiltRev = -1;
        _lmFoodMainFiltDirty = false;
        _lmFoodMainFilt.length = 0;
    }
    F.on = false;
}
function lmFoodMainDrawList(LM: LmConnection | null | undefined): LmCell[] | null {
    if (!LM) return null;
    var food = LM.food;
    if (!food) return null;
    if (!_lmFoodEatenMain.size) return food;
    _lmFoodEatenMain.forEach(function (c) {
        if (c.removed || !c._lmFoodEaten) {
            _lmFoodEatenMain.delete(c);
            _lmFoodMainFiltDirty = true;
            _lmFoodBox.rev++;
        }
    });
    if (!_lmFoodEatenMain.size) return food;
    var rev = _lmFoodBox.rev;
    if (_lmFoodMainFiltDirty || _lmFoodMainFiltArr !== food || _lmFoodMainFiltLen !== food.length || _lmFoodMainFiltRev !== rev) {
        _lmFoodMainFilt.length = 0;
        var foundEaten = false;
        for (var i = 0; i < food.length; i++) {
            var f = food[i];
            if (!f) continue;
            if (f._lmFoodEaten || _lmFoodEatenMain.has(f)) {
                foundEaten = true;
                continue;
            }
            _lmFoodMainFilt.push(f);
        }
        if (!foundEaten) {
            _lmFoodEatenMain.clear();
            _lmFoodMainFiltDirty = false;
            _lmFoodMainFiltArr = null;
            _lmFoodMainFiltLen = -1;
            _lmFoodMainFiltRev = -1;
            _lmFoodBox.rev++;
            return food;
        }
        _lmFoodMainFiltDirty = false;
        _lmFoodMainFiltArr = food;
        _lmFoodMainFiltLen = food.length;
        _lmFoodMainFiltRev = rev;
    }
    return _lmFoodMainFilt;
}
function _lmFoodCurRev(): number {
    var LM = window.legendmod;
    return (LM && LM._lmCoordRev) || 0;
}
var _lmFoodChkSig = [0, 0, 0, 0];
function _lmFoodSyncOneSrc(src: ConnectionId): void {
    var F = _lmFood;
    if (!(src > 0)) return;
    var sp = _lmFoodSpect(src);
    /* RA-06-01: an orientation demotion, quarantine or dead unit is not food evidence.
     * The frame's feed cache can still contain its links, even with an unchanged signature.
     * Detach only this source; do not mark its authoritative observations eaten. */
    if (!_lmFoodFeeds(sp)) {
        F.feed.delete(src);
        F.sig.delete(src);
        if (!F.on) return;
        var invalid = _lmSrcObs.get(src);
        if (invalid) invalid.forEach(function (c) { if (c._lmFoodEnt) lmFoodRemove(c); });
        return;
    }
    var wasFeeding = F.feed.get(src) === true;
    var cur = _lmFoodSigOf(sp, _lmFoodChkSig), old = F.sig.get(src);
    var sigSame = !!(old && Object.is(old[0], cur[0]) && Object.is(old[1], cur[1]) && Object.is(old[2], cur[2]) && Object.is(old[3], cur[3]));
    if (wasFeeding && F.on && sigSame) return;
    var set = _lmSrcObs.get(src);
    var stale = F.stale.get(src) === true;
    if (!F.on) {
        if (!set || !set.size) return;
        var toJoin: LmCell[] = [];
        set.forEach(function (c) {
            if (c.isFood && !c.removed && !c._lmFoodEaten && !(stale && !c._lmFoodEnt)) toJoin.push(c);
        });
        if (!toJoin.length) return;
        F.feed.set(src, true);
        if (!old) F.sig.set(src, old = []);
        old[0] = cur[0]; old[1] = cur[1]; old[2] = cur[2]; old[3] = cur[3];
        F.on = true;
        F.coordRev = _lmFoodCurRev();
        var LM = window.legendmod, food = LM && LM.food;
        for (var fi = 0; food && fi < food.length; fi++) {
            if (food[fi] && !food[fi].removed && !food[fi]._lmFoodEnt && !food[fi]._lmFoodEaten) _lmFoodAttach(food[fi]);
        }
        for (var ti = 0; ti < toJoin.length; ti++) {
            if (!toJoin[ti]._lmFoodEnt) _lmFoodAttach(toJoin[ti]);
        }
        return;
    }
    F.feed.set(src, true);
    if (!old) F.sig.set(src, old = []);
    old[0] = cur[0]; old[1] = cur[1]; old[2] = cur[2]; old[3] = cur[3];
    if (!set || !set.size) return;
    var moved = /** @type {LmCell[]} */ (([]) as LmCell[]);
    var addBack = /** @type {LmCell[]} */ (([]) as LmCell[]);
    set.forEach(function (c) {
        if (!c.isFood || c.removed || c._lmFoodEaten) return;
        if (c._lmFoodEnt) {
            if (!sigSame) { moved.push(c); _lmFoodDetach(c); }
        } else if (!wasFeeding && !stale) {
            addBack.push(c);
        }
    });
    for (var i = 0; i < moved.length; i++) _lmFoodAttach(moved[i]);
    for (var j = 0; j < addBack.length; j++) if (!addBack[j]._lmFoodEnt) _lmFoodAttach(addBack[j]);
}
/** Re-index one source's food cells immediately when its transform changed outside lmFoodFrame (_lmReproject).
 * @param {ConnectionId} src
 * @returns {void} */
function lmFoodSyncSource(src: ConnectionId): void {
    if (src > 0) _lmFoodSyncOneSrc(src);
}
function _lmFoodSyncBeforeOp(src?: ConnectionId, allSources?: boolean): void {
    var F = _lmFood;
    if (F.on) {
        var rev = _lmFoodCurRev();
        if ((F.coordRev || 0) !== rev) {
            _lmFoodReplaceAllNow();
        }
    }
    if (allSources) {
        var synced: Record<number, boolean> = {};
        if (F.on) {
            F.sig.forEach(function (_old, s) { synced[s] = true; _lmFoodSyncOneSrc(s); });
        }
        var spects = window.spects;
        for (var i = 0; spects && i < spects.length; i++) {
            var sp = spects[i];
            if (!sp || !(sp.number > 0) || synced[sp.number]) continue;
            synced[sp.number] = true;
            _lmFoodSyncOneSrc(sp.number);
        }
    } else if (src && src > 0) {
        _lmFoodSyncOneSrc(src);
    }
}
/* A pellet arrived (main socket: from indexedPush into LM.food; spect.js: its packets). */
/** @param {LmCell | null | undefined} cell
 * @returns {void} */
function lmFoodAdd(cell: LmCell | null | undefined): void {
    var F = _lmFood;
    /* a copy of a pellet another connection saw eaten joins no list again (lmFoodRemove) */
    if (!cell || cell.removed || cell._lmFoodEnt || cell._lmFoodEaten) return;
    var src = _lmFoodSrcOf(cell);
    if (F.on) _lmFoodSyncBeforeOp(src, false);
    if (cell._lmFoodEnt) return;
    if (!F.on) {
        if (!(src > 0)) return; /* alone: LM.food is drawn as it is */
        F.on = true;
        F.coordRev = _lmFoodCurRev();
        var LM = window.legendmod, food = LM && LM.food;
        for (var i = 0; food && i < food.length; i++) if (food[i] && !food[i].removed && !food[i]._lmFoodEnt && !food[i]._lmFoodEaten) _lmFoodAttach(food[i]);
    }
    _lmFoodAttach(cell);
}
/* An irreversible cross-source eat needs current-generation evidence at both ends.
 * The local victim has already been marked removed by removeCell: that is not a reason to
 * refuse its legitimate eat. Unknown generations retain the old cached-core compatibility. */
function _lmFoodEatCurrent(c: LmCell): boolean {
    var src = _lmFoodSrcOf(c);
    if (!(src > 0)) {
        var LM = window.legendmod;
        return !!LM && (c._lmGen === undefined || LM._connectSeq === undefined || c._lmGen === LM._connectSeq);
    }
    var sp = _lmFoodSpect(src);
    return !!sp && _lmFoodFeeds(sp) && (c._lmGen === undefined || sp.connectionGeneration === undefined || c._lmGen === sp.connectionGeneration);
}
/* A pellet is gone from one connection (eaten, out of its view, its socket closed). Eaten (an eat
 * record, removeCell(true)): the pellet is gone from the world, so every other copy of it leaves the
 * list too and joins none again (_lmFoodEaten) until it is removed itself; before, the next copy was
 * drawn at once and the pellet popped up again until that connection's own eat came (up to ~120 ms,
 * LM_MB_EAT_HOLD_MS), or for good from a stalled tile. Each copy leaves as it would on its own
 * (_lmFoodDetach: the hidden ones first, mostly without a regroup; the drawn one last). The list goes
 * off with its last spectator copy but keeps each connection's feed and stale state: cleared, the
 * next frame put every pellet of every feeding connection back, a stale tile's swept ones too
 * (_lmFoodStaleSweep), drawn again from the frozen copy once the fresh view moved on. */
/** @param {LmCell} cell
 * @param {boolean} [eaten]
 * @returns {void} */
function lmFoodRemove(cell: LmCell, eaten?: boolean): void {
    if (!cell) return;
    var ent = cell._lmFoodEnt;
    if (eaten) {
        var cellSrc = _lmFoodSrcOf(cell);
        _lmFoodSyncBeforeOp(cellSrc, true);
        ent = cell._lmFoodEnt;
        if (!ent && cell.isFood && !cell._lmFoodEaten && cell._lmObsSet &&
            !(cellSrc > 0 && _lmFood.stale.get(cellSrc) === true) && _lmFoodEatCurrent(cell)) {
            if (!_lmFood.on) {
                if (cellSrc > 0) {
                    _lmFood.on = true;
                    _lmFood.coordRev = _lmFoodCurRev();
                    var LM = window.legendmod, food = LM && LM.food;
                    for (var fi = 0; food && fi < food.length; fi++) {
                        if (food[fi] && !food[fi].removed && !food[fi]._lmFoodEnt && !food[fi]._lmFoodEaten) _lmFoodAttach(food[fi]);
                    }
                    _lmFoodAttach(cell);
                }
            } else {
                _lmFoodAttach(cell);
            }
            ent = cell._lmFoodEnt;
        }
        if (!ent) return;
    } else if (!ent) {
        return;
    }
    if (eaten && ent.obs.length > 1 && _lmFoodEatCurrent(cell) && ent.rep && _lmFoodEatCurrent(ent.rep)) {
        var held = _lmFood.eat, i, c;
        for (i = 0; i < ent.obs.length; i++) {
            c = ent.obs[i];
            if (c === cell || c.removed || !_lmFoodEatCurrent(c)) continue;
            c._lmFoodEaten = true;
            if (!(_lmFoodSrcOf(c) > 0) && !_lmFoodEatenMain.has(c)) {
                _lmFoodEatenMain.add(c);
                _lmFoodMainFiltDirty = true;
                _lmFoodBox.rev++;
            }
            held.push(c);
        }
        for (i = 0; i < held.length; i++) if (held[i]._lmFoodEnt && held[i] !== held[i]._lmFoodEnt!.rep) _lmFoodDetach(held[i]);
        for (i = 0; i < held.length; i++) if (held[i]._lmFoodEnt) _lmFoodDetach(held[i]);
        held.length = 0;
    }
    if (cell._lmFoodEnt) _lmFoodDetach(cell);
    if (_lmFood.on && _lmFood.spectObs <= 0) _lmFoodOff(true);
}
/* A known pellet got a packet: grouped again if its place, size or hidden state changed. */
/** @param {LmCell} cell
 * @returns {void} */
function lmFoodTouch(cell: LmCell): void {
    if (_lmFood.on) _lmFoodSyncBeforeOp(_lmFoodSrcOf(cell), false);
    var ent = cell && cell._lmFoodEnt;
    if (!ent) return;
    var s = Number.isFinite(cell.targetSize) ? cell.targetSize : cell.size;
    if (_lmFoodPosX(cell) === cell._lmFoodX && _lmFoodPosY(cell) === cell._lmFoodY && s === cell._lmFoodS && !!cell.invisible === cell._lmFoodInv) return;
    _lmFoodDetach(cell);
    _lmFoodAttach(cell);
}
/* Every pellet moved at once, outside its packets (Rotate Map / orientation flip,
 * _retranslateAllOnFlip): rebuild immediately so incoming inter-frame food/eat packets
 * never match pre-flip spatial grid entries (LM-B22). */
/** @returns {void} */
function lmFoodReplaceAll(): void {
    if (_lmFood.on) _lmFoodReplaceAllNow();
    else { _lmFood.replaceAll = false; _lmFood.coordRev = _lmFoodCurRev(); }
}
/** lmFoodReplaceAll immediately or at the frame (lmFoodFrame)
 * @returns {void} */
function _lmFoodReplaceAllNow(): void {
    var F = _lmFood;
    F.replaceAll = false;
    F.coordRev = _lmFoodCurRev();
    if (!F.on) return;
    var cells = [];
    for (var i = 0; i < F.ents.length; i++) {
        var obs = F.ents[i].obs;
        for (var j = 0; j < obs.length; j++) cells.push(obs[j]);
    }
    for (i = 0; i < cells.length; i++) {
        /* each pellet keeps its colour (Rainbow food) */
        cells[i]._lmFoodCol = cells[i]._lmFoodEnt!.color;
        cells[i]._lmFoodEnt = null;
    }
    F.grid.forEach(function (b) { b.length = 0; F.pool.push(b); });
    F.grid.clear();
    F.list.length = 0;
    F.ents.length = 0;
    F.spectObs = 0;
    _lmFoodRankReset();
    for (i = 0; i < cells.length; i++) _lmFoodAttach(cells[i]);
    /* each connection's transform its pellets are placed with now */
    F.sig.forEach(function (old, src) { _lmFoodSigOf(_lmFoodSpect(src), old); });
}
/* Main socket's LM.food replaced (spawn, ClearAll) or the world reset: build again from the
 * pellets that are still there, of the connections that feed the list (an unverified one's
 * pellets joined it and stayed drawn: lmFoodFrame takes them out only when its state changes). */
/** @returns {void} */
function lmFoodRebuild(): void {
    if (!_lmFood.on) return;
    var keep = /** @type {LmCell[]} */ (([]) as LmCell[]);
    _lmSrcObs.forEach(function (set, src) {
        /* its pellets are left out: the next frame looks at them again (it may feed again by then) */
        if (!_lmFoodFeeds(_lmFoodSpect(src))) {
            _lmFood.feed.delete(src);
            return;
        }
        /* a stale connection's pellets a fresh view showed gone stay out (_lmFoodStaleSweep) */
        var stale = _lmFood.stale.get(src) === true;
        set.forEach(function (c) {
            /* nor a copy of a pellet another connection saw eaten (lmFoodRemove) */
            if (!c.isFood || c.removed || c._lmFoodEaten || (stale && !c._lmFoodEnt)) return;
            /* each pellet keeps its colour (Rainbow food) */
            if (c._lmFoodEnt) c._lmFoodCol = c._lmFoodEnt.color;
            keep.push(c);
        });
    });
    /* the other feed states stay right (their pellets are all kept): no pass over every
     * connection's cells at the next frame after each spawn */
    _lmFoodOff(true);
    if (!keep.length) return;
    lmFoodAdd(keep[0]);
    for (var i = 1; i < keep.length; i++) if (!keep[i]._lmFoodEnt) _lmFoodAttach(keep[i]);
}
/* Whole world gone (connection flush, ClearAll, replay start): the cells of every connection
 * are dropped from the world with it, so the per-source index and the food list too. Each such
 * cell counts as removed: no packet finds it again (the index and LM.indexedCells are emptied),
 * and the connection's own flush that follows (spect.js flushCellsData) finds no index left to
 * remove it from, so a pellet's calibration anchor stayed live evidence (lmAnchorLive) for a
 * pellet no longer in the world until that connection's next socket. */
/* The one complete world reset: it coordinates the three owners in this order, the per-source
 * index (lmObsClearIndex, mb-observations.js), the food list, the looks. */
/** @returns {void} */
function lmObsResetAll(): void {
    lmObsClearIndex();
    _lmFoodOff();
    if (typeof lmMbLooksReset === 'function') lmMbLooksReset();
}
/* A connection's transform (Full Map offset, orientation) changed since its pellets were
 * placed: place that connection's pellets again (its own cells only, see lmObsOfSource). */
/* where raw 0 and 1000 land on both axes (4 numbers into out): compared every frame for each
 * connection without a string (it was 4 numbers joined into a string per connection per frame) */
/** @param {LmMbUnit | null} sp
 * @param {number[]} out
 * @returns {number[]} out */
function _lmFoodSigOf(sp: LmMbUnit | null, out: number[]): number[] {
    out[0] = out[1] = out[2] = out[3] = 0;
    if (!sp || typeof sp.getX !== 'function' || typeof sp.getY !== 'function') return out;
    try {
        out[0] = sp.getX(0);
        out[1] = sp.getY(0);
        out[2] = sp.getX(1000);
        out[3] = sp.getY(1000);
    } catch (e) {
        out[0] = out[1] = out[2] = out[3] = 0;
    }
    return out;
}

window._lmCore_mb_food_store = true;
