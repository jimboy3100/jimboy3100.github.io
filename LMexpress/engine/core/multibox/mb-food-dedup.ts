// @ts-check
/* mb-food-dedup.js — Multi-connection food deduplication, last of its family: the draw-only
 * food of a steered unit not verified yet (_lmFoodDo, lmFoodDrawOnlyList) and the food counts
 * (lmFoodStats).
 * One of the multibox reconciliation family, moved unchanged out of multibox/mb-food-dedup.js (#80 D2)
 * and loaded in its order: mb-feed-match.js, mb-looks.js, mb-twins.js, mb-observations.js,
 * mb-motion-conf.js, mb-food-store.js, mb-food-frame.js, mb-food-dedup.js (last: its
 * _lmCore_mb_food_dedup flag marks the whole family loaded). Classic script: its top-level
 * names are the page globals they always were, shared with the other files of the family.
 */
/*
 * A steered multibox unit that is not verified yet (lmMbFrameHide, _lmMbDrawOnly): its pellets
 * join no list and no reference (they could be mirrored or shifted), but the ones no other
 * connection sees are drawn from this separate list in the same food pass, so the player sees the
 * food round his unit. Inside the main server view or a verified spectator's fresh view
 * (_lmMbSeenElsewhere) that connection draws them, but only where it has a copy of the pellet
 * (_lmFoodDoSeen): could see is not did see (the unit's view reaches past the other's, or its
 * unverified place is wrong), and a pellet left to nobody was not drawn. Two such units both draw
 * their pellets (a unit's view rectangle from its unverified transform left the pellets of a unit
 * listed after it to it, in the order of window.spects). Once the unit is verified its pellets
 * join the list (lmFoodFrame looks at them again when its feed state changes). null, and no
 * work, without such a unit.
 */
/** @type {LmFoodDrawOnly} */
var _lmFoodDo: LmFoodDrawOnly = { list: [], main: false, x0: 0, y0: 0, x1: 0, y1: 0, built: false, idx: new Map(), pool: [], n: -1, snap: new Float64Array(96) };
/** a draw-only unit's pellet into the list unless a verified connection draws it
 * @param {LmCell} c
 * @returns {void} */
function _lmFoodDoAdd(c: LmCell): void {
    var D = _lmFoodDo;
    if (!c.isFood || c.removed || c.invisible || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return;
    if (_lmMbSeenElsewhere(c, D.main, D.x0, D.y0, D.x1, D.y1) && _lmFoodDoSeen(c)) return;
    D.list.push(c);
}
/* Is there a verified copy of this pellet within 1.5 x LM_FOOD_TOL (size +-1)? In the food list's
 * grid (3 x 3 buckets); without the list (no other connection's pellets are listed: the main
 * socket's are drawn from LM.food) in buckets of the main socket's pellets, looked at once per
 * frame and only when a pellet needs them (made again only when they changed). */
/** @param {LmCell} c
 * @returns {boolean} */
function _lmFoodDoSeen(c: LmCell): boolean {
    var F = _lmFood, x = _lmFoodPosX(c), y = _lmFoodPosY(c), s = Number.isFinite(c.targetSize) ? c.targetSize : c.size;
    var r = 1.5 * LM_FOOD_TOL, r2 = r * r, bx = Math.floor(x / LM_FOOD_BUCKET), by = Math.floor(y / LM_FOOD_BUCKET), ox, oy, b, k, dx, dy;
    var grid = F.on ? F.grid : _lmFoodDoMain();
    for (ox = -1; ox <= 1; ox++) {
        for (oy = -1; oy <= 1; oy++) {
            b = grid.get(_lmFoodKey(bx + ox, by + oy));
            if (!b) continue;
            if (F.on) {
                for (k = 0; k < b.length; k++) {
                    var e = /** @type {LmFoodEntry} F.on: the list's grid */ ((b[k]) as LmFoodEntry);
                    dx = e.x - x;
                    dy = e.y - y;
                    if (dx * dx + dy * dy <= r2 && Math.abs(e.size - s) <= 1) return true;
                }
            } else {
                for (k = 0; k < b.length; k += 3) {
                    dx = /** @type {number} the main pellets' grid: x, y, size */ ((b[k]) as number) - x;
                    dy = /** @type {number} */ ((b[k + 1]) as number) - y;
                    if (dx * dx + dy * dy <= r2 && Math.abs(/** @type {number} */ ((b[k + 2]) as number) - s) <= 1) return true;
                }
            }
        }
    }
    return false;
}
/* the main socket's pellets in 16-unit buckets (x, y, size per pellet), kept between frames. G10:
 * made again only when what it is made of changed: each pellet of LM.food in its order, its place
 * and size (none for a removed one or one without a place), kept in snap (x NaN: none). The same
 * numbers in the same order make the same index. (_lmFoodBox.rev is no proof: a record sent again
 * for a listed pellet writes its target and size and raises no rev.) */
/** @returns {Map<number, number[]>} */
function _lmFoodDoMain(): Map<number, number[]> {
    var D = _lmFoodDo, idx = D.idx, LM = window.legendmod, food = LM && LM.food, n = food ? food.length : 0, sn = D.snap, i, p, x, y;
    if (D.built) return idx;
    D.built = true;
    if (n === D.n) {
        for (i = 0; i < n; i++) {
            p = food![i];
            x = p && !p.removed ? _lmFoodPosX(p) : NaN;
            y = p && !p.removed ? _lmFoodPosY(p) : NaN;
            if (!Number.isFinite(x) || !Number.isFinite(y)) {
                if (sn[3 * i] === sn[3 * i]) break;
            } else if (x !== sn[3 * i] || y !== sn[3 * i + 1] || (Number.isFinite(p!.targetSize) ? p!.targetSize : p!.size) !== sn[3 * i + 2]) break;
        }
        if (i === n) return idx;
    }
    idx.forEach(function (b) { b.length = 0; D.pool.push(b); });
    idx.clear();
    if (sn.length < 3 * n) sn = D.snap = new Float64Array(6 * n);
    D.n = n;
    for (i = 0; i < n; i++) {
        p = food![i];
        sn[3 * i] = NaN;
        if (!p || p.removed) continue;
        x = _lmFoodPosX(p);
        y = _lmFoodPosY(p);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        var key = _lmFoodKey(Math.floor(x / LM_FOOD_BUCKET), Math.floor(y / LM_FOOD_BUCKET)), b = idx.get(key), s = Number.isFinite(p.targetSize) ? p.targetSize : p.size;
        if (!b) {
            b = D.pool.length ? /** @type {number[]} the pool is not empty */ ((D.pool.pop()) as number[]) : [];
            idx.set(key, b);
        }
        b.push(x, y, s);
        sn[3 * i] = x;
        sn[3 * i + 1] = y;
        sn[3 * i + 2] = s;
    }
    return idx;
}
/** the pellets only a not yet verified unit draws (see above), null: none
 * @returns {LmCell[] | null} */
function lmFoodDrawOnlyList(): LmCell[] | null {
    var D = _lmFoodDo, sps = window.spects, LM = window.legendmod;
    if (D.list.length) D.list.length = 0;
    if (!_lmMbDrawOnly.length || !sps || !sps.length || !LM) return null;
    D.x0 = LM.srvViewMinX;
    D.y0 = LM.srvViewMinY;
    D.x1 = LM.srvViewMaxX;
    D.y1 = LM.srvViewMaxY;
    D.main = Number.isFinite(D.x0) && Number.isFinite(D.y0) && Number.isFinite(D.x1) && Number.isFinite(D.y1);
    D.built = false;
    for (var i = 0; i < sps.length; i++) {
        var sp = sps[i];
        if (!sp || !(sp.number > 0) || _lmMbDrawOnly[sp.number] !== true || lmSrcFeeds(sp)) continue;
        var set = _lmSrcObs.get(sp.number);
        if (set && set.size) set.forEach(_lmFoodDoAdd);
    }
    return D.list.length ? D.list : null;
}
/* counts for the tests */
/** @returns {{ on: boolean, pellets: number, observations: number, spectObservations: number }} */
function lmFoodStats(): { on: boolean, pellets: number, observations: number, spectObservations: number } {
    var F = _lmFood, obs = 0;
    for (var i = 0; i < F.ents.length; i++) obs += F.ents[i].obs.length;
    return { on: F.on, pellets: F.on ? F.list.length : 0, observations: obs, spectObservations: F.spectObs };
}
window.lmFoodStats = lmFoodStats;

/*
 * ═══════════════════════════════════════════════════════════════════════════
 * MULTIBOX RINGS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * While multiboxing, the cells of the player you control (player 1 = the
 * main connection, player 2 = the multibox unit) get a ring inside their
 * edge, in that player's colour, LM_MB_RING_SIZE % of the cell's radius
 * wide. It has no settings: it shows which player the mouse and keys move.
 *
 * Both renderers take the ring from lmMultiboxRing(): cell.draw() for
 * Canvas2D, the PixiJS ring meshes (_lmPixiMbRings) for cells drawn on the GPU. The ring is
 * drawn over the skin and under the nick and mass.
 */
window._lmCore_mb_food_dedup = true;
