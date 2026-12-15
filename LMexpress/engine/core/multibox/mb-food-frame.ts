// @ts-check
/* mb-food-frame.js — The food frame: the per-connection transform signatures and freshness
 * (_lmFoodSigNow, _lmFoodFeeds, the stale checks and sweep), lmFoodFrame and lmFoodDrawList.
 * One of the multibox reconciliation family, moved unchanged out of multibox/mb-food-dedup.js (#80 D2)
 * and loaded in its order: mb-feed-match.js, mb-looks.js, mb-twins.js, mb-observations.js,
 * mb-motion-conf.js, mb-food-store.js, mb-food-frame.js, mb-food-dedup.js (last: its
 * _lmCore_mb_food_dedup flag marks the whole family loaded). Classic script: its top-level
 * names are the page globals they always were, shared with the other files of the family.
 */
var _lmFoodSigNow = [0, 0, 0, 0];
/** the spect.js connection of this number (null: none)
 * @param {ConnectionId} number
 * @returns {LmMbUnit | null} */
function _lmFoodSpect(number: ConnectionId): LmMbUnit | null {
    var spects = window.spects;
    for (var i = 0; spects && i < spects.length; i++) if (spects[i] && spects[i].number === number) return spects[i];
    return null;
}
/*
 * Food evidence. A connection's pellets take part in the list while its transform is verified
 * (_lmFoodFeeds). A pellet is sent once, when it comes into view: a healthy connection that does
 * not send a pellet again still has it (absence from a packet is no removal), and nothing outside
 * a connection's view says anything about a pellet there. A connection that stops contributing
 * (lmSrcContributes: a tile or spectator stale against the main socket, or any connection, a
 * played unit too, without a world update for LM_MB_STALL_MS) keeps its pellets in the list:
 * where no fresh view looks they are the only evidence there is (all of a stalled tile's pellets
 * left the list, a hole for the whole stall, and a stalled played unit kept every pellet of its
 * frozen view, also those eaten since, for the whole stall). Only a fresh view says a pellet is
 * gone: inside the main socket's server view (the box of its pellets, while its world updates
 * are fresh) or the server view of a live tile / spectator (contributing, view fresh and verified,
 * a tile on its place), less an edge, a stale copy whose pellet has no copy of the main socket or
 * of a contributing connection leaves the list (_lmFoodStaleSweep): eaten or gone while the copy
 * was frozen. A played unit's view is an estimate and shows nothing gone. When the connection
 * contributes again its pellets are all back in the list (its packets since then removed the
 * ones that are gone; copies of one pellet are one entry, so none is drawn twice). The main
 * socket's own pellets keep their rule (LM.food, its own world updates).
 * The main socket stalled (it had world updates, none for LM_SRC_STALE_MS: lmSrcMainFresh false)
 * is stale evidence too, but only in the drawing: LM.food, its indexes and its lifecycle stay as
 * they are (no removal is made up; its own world updates still add and remove its pellets). Its
 * copy leaves the drawn list (_lmFoodMainStaleCheck) only inside the view of a live tile /
 * spectator as above whose own last world update is itself fresh (at most LM_SRC_STALE_MS ago)
 * and more than LM_SRC_STALE_MS newer than the main socket's last one (the stale rule of
 * lmSrcStale the other way round: a busy page that delays every socket at once drops nothing),
 * and only when the pellet has no copy of a contributing connection there. A copy the main
 * socket has but did not send again is still no evidence: only the fresh view's own state is.
 * Such a main copy stays out of the drawn list until the main socket's world updates are fresh
 * again (or the list is built again), then every pellet LM.food still holds is drawn as before
 * (_lmFoodMainBack); while the main socket is fresh nothing of this runs.
 */
var LM_FOOD_COV_EDGE = 50;
/* the main view's edge, as the hide step's (LM_MB_MAINVIEW_EDGE) */
var LM_FOOD_MAIN_EDGE = 100;
var LM_FOOD_STALE_SWEEP_MS = 100;
/** the fresh views (minX minY maxX maxY each) and the sweep's stamp of each contributing connection (_lmFoodStaleSweep)
 * @type {number[]} */
var _lmFoodCov: number[] = [], _lmFoodCovR = [0, 0, 0, 0], _lmFoodFreshAt = /** @type {number[]} */ (([]) as number[]), _lmFoodFreshQ = 0, _lmFoodSweepAt = -Infinity;
/* the views newer than a stalled main socket (_lmFoodStaleSweep), and whether a main copy is out
 * of the drawn list for them (_lmFoodMainBack brings them back) */
/** @type {number[]} */
var _lmFoodCovM: number[] = [], _lmFoodMainOut = false;
/** may a connection's pellets join the list (verified, not a dead unit)
 * @param {LmMbUnit | null | undefined} sp
 * @returns {boolean} */
function _lmFoodFeeds(sp: LmMbUnit | null | undefined): boolean {
    if (!sp || (typeof sp._lmFeedOk === 'function' && !sp._lmFeedOk())) return false;
    /* MB-R22: a dead player's connection does not feed the food reconciliation
     * (its pellets are from before the death). active is true (alive), false
     * (dead), or undefined (not yet spawned — still feeds if _lmFeedOk passes,
     * as the viewport between hello and spawn is valid). */
    if (sp.player === true && sp.active === false) return false;
    return true;
}
/* FM-01: whether a connection's pellets are fresh evidence is lmSrcContributes itself (this file),
 * the predicate of the frame's hide step and the Full Map health: no second test here (a fallback to
 * lmSrcFeeds took a verified source before its first world update, or one without a world update
 * for LM_MB_STALL_MS, as fresh). Feeding (_lmFoodFeeds: verified and not a dead unit) stays its
 * own state: a source that feeds but does not contribute keeps its pellets as stale evidence. */
/* had the main socket world updates, none for LM_SRC_STALE_MS? (0 before the first one of its
 * connection: nothing known, not stalled) */
/** @param {number} now
 * @returns {boolean} */
function _lmFoodMainStalled(now: number): boolean {
    var LM = window.legendmod;
    return !!LM && /** @type {number} undefined > 0 is false, as 0 > 0 */ ((LM._lmLastWorldUpdate) as number) > 0 && !lmSrcMainFresh(now);
}
/* A stale copy in the list: out when its pellet has no fresh copy and a fresh view holds its place.
 * A main socket copy still keeps the pellet here, fresh or not: a stalled main socket's copy left
 * the drawn list before this (_lmFoodMainStaleCheck) where a view newer than it says the pellet is
 * gone, and nowhere else (a fresh view as old as the main socket's last update, or older, says
 * nothing against it). */
/** @param {LmCell} c
 * @returns {void} */
function _lmFoodStaleCheck(c: LmCell): void {
    var ent = c._lmFoodEnt;
    if (!ent || c.removed) return;
    var obs = ent.obs, k;
    for (k = 0; k < obs.length; k++) {
        var s = obs[k]._lmFoodSrcN;
        if (!(s > 0) || _lmFoodFreshAt[s] === _lmFoodFreshQ) return;
    }
    var x = c._lmFoodX, y = c._lmFoodY, cov = _lmFoodCov;
    for (k = 0; k < cov.length; k += 4) {
        if (x > cov[k] && y > cov[k + 1] && x < cov[k + 2] && y < cov[k + 3]) {
            lmFoodRemove(c);
            return;
        }
    }
}
/* A stalled main socket's copy in the drawn list: out of it (only of it: c stays in LM.food, its
 * indexes and its world, _lmFoodMainOut) when its pellet has no copy of a contributing connection
 * and a view newer than the main socket (_lmFoodCovM) holds its place. */
/** @param {LmCell} c
 * @returns {void} */
function _lmFoodMainStaleCheck(c: LmCell): void {
    var ent = c._lmFoodEnt;
    if (!ent || c.removed || c._lmFoodSrcN > 0) return;
    var obs = ent.obs, k;
    for (k = 0; k < obs.length; k++) {
        var s = obs[k]._lmFoodSrcN;
        if (s > 0 && _lmFoodFreshAt[s] === _lmFoodFreshQ) return;
    }
    var x = c._lmFoodX, y = c._lmFoodY, cov = _lmFoodCovM;
    for (k = 0; k < cov.length; k += 4) {
        if (x > cov[k] && y > cov[k + 1] && x < cov[k + 2] && y < cov[k + 3]) {
            _lmFoodMainOut = true;
            _lmFoodDetach(c);
            return;
        }
    }
}
/* The main socket fresh again (or its connection reset): every pellet LM.food holds that is not in
 * the drawn list is drawn again (its world updates since then removed the ones that are gone). */
/** @returns {void} */
function _lmFoodMainBack(): void {
    var LM = window.legendmod, food = LM && LM.food;
    _lmFoodMainOut = false;
    if (!_lmFood.on) return;
    for (var i = 0; food && i < food.length; i++) if (food[i] && !food[i].removed && !food[i]._lmFoodEnt) lmFoodAdd(food[i]);
}
/* the fresh views (main socket, live tiles / spectators) and the contributing connections of now;
 * then every stale connection's listed copies checked against them, a stalled main socket's copies
 * first against the views newer than it */
/** @param {ArrayLike<LmMbUnit | null | undefined>} spects
 * @param {number} now
 * @returns {void} */
function _lmFoodStaleSweep(spects: ArrayLike<LmMbUnit | null | undefined>, now: number): void {
    var F = _lmFood, LM = window.legendmod, n = 0, cov = _lmFoodCov, i, sp, e;
    var nm = 0, covM = _lmFoodCovM, mw = _lmFoodMainStalled(now) ? /** @type {number} stalled: above 0 */ ((LM._lmLastWorldUpdate) as number) : 0, w;
    var q = ++_lmFoodFreshQ;
    _lmFoodSweepAt = now;
    /* the main view as the hide step takes it (agar.io layout, world updates fresh) */
    var mv = LM && LM.integrity && lmSrcMainFresh(now) ? lmMainSrvView(_lmFoodCovR) : null;
    if (mv) {
        e = LM_FOOD_MAIN_EDGE;
        var x0 = mv[0], y0 = mv[1], x1 = mv[2], y1 = mv[3];
        if (x1 - x0 > 2 * e && y1 - y0 > 2 * e) {
            cov[n++] = x0 + e; cov[n++] = y0 + e; cov[n++] = x1 - e; cov[n++] = y1 - e;
        }
    }
    e = LM_FOOD_COV_EDGE;
    for (i = 0; i < spects.length; i++) {
        sp = spects[i];
        if (!sp || !(sp.number > 0) || !lmSrcContributes(sp, now)) continue;
        _lmFoodFreshAt[sp.number] = q;
        /* the tile's tests on their own clock (performance.now(), #125 NET-10; now is Date.now()) */
        if (sp.player === true || typeof sp._lmCoverageOk !== 'function' || !sp._lmCoverageOk() || typeof sp._lmServerViewDisplay !== 'function') continue;
        if ((sp.tile != null || sp._lmFollow !== undefined) && !(typeof sp._lmTileArrived === 'function' && sp._lmTileArrived(null))) continue;
        var r = sp._lmServerViewDisplay(_lmFoodCovR);
        if (!r || !(r[2] - r[0] > 2 * e) || !(r[3] - r[1] > 2 * e)) continue;
        cov[n++] = r[0] + e; cov[n++] = r[1] + e; cov[n++] = r[2] - e; cov[n++] = r[3] - e;
        /* newer than a stalled main socket: its own last world update fresh and past the main
         * socket's by more than LM_SRC_STALE_MS (an initial 0 or an older API: no evidence) */
        w = mw > 0 && typeof sp._lmWorldStamp === 'function' ? sp._lmWorldStamp() : 0;
        if (w > 0 && now - w <= LM_SRC_STALE_MS && w - mw > LM_SRC_STALE_MS) {
            covM[nm++] = cov[n - 4]; covM[nm++] = cov[n - 3]; covM[nm++] = cov[n - 2]; covM[nm++] = cov[n - 1];
        }
    }
    cov.length = n;
    covM.length = nm;
    if (!n) return;
    if (nm && F.on && LM && LM.food) {
        var food = LM.food;
        for (i = 0; i < food.length; i++) if (food[i] && food[i]._lmFoodEnt) _lmFoodMainStaleCheck(food[i]);
    }
    for (i = 0; i < spects.length && F.on; i++) {
        sp = spects[i];
        if (!sp || F.stale.get(sp.number) !== true) continue;
        var set = lmObsOfSource(sp.number);
        if (set && set.size) set.forEach(_lmFoodStaleCheck);
    }
}
/** the frame's food step (lmFoodDrawList): feed and stale changes, moved transforms, the stale sweep
 * @returns {void} */
function lmFoodFrame(): void {
    var F = _lmFood, spects = window.spects;
    if (F.replaceAll) _lmFoodReplaceAllNow();
    var now = Date.now(), stales = 0, mainStalled = _lmFoodMainStalled(now);
    /* a stalled main socket's copies left out of the drawn list: back once it is fresh */
    if (_lmFoodMainOut && !mainStalled) _lmFoodMainBack();
    if (!spects) return;
    for (var i = 0; i < spects.length; i++) {
        var sp = spects[i];
        if (!sp || !(sp.number > 0)) continue;
        var set = lmObsOfSource(sp.number);
        /* a connection that starts or stops feeding: its pellets join or leave the list at
         * once (a pellet is sent once, so they are not waited for) */
        var feeds = _lmFoodFeeds(sp);
        if (F.feed.get(sp.number) !== feeds) {
            F.feed.set(sp.number, feeds);
            _lmFoodSweepAt = -Infinity;
            if (set) set.forEach(function (c) {
                if (!c.isFood || c.removed) return;
                if (feeds) lmFoodAdd(c);
                else lmFoodRemove(c);
            });
        }
        /* stale evidence (see above): its pellets stay; contributing again, all of them are back */
        var stale = feeds && !lmSrcContributes(sp, now);
        if (stale) stales++;
        if ((F.stale.get(sp.number) === true) !== stale) {
            if (stale) {
                F.stale.set(sp.number, true);
                _lmFoodSweepAt = -Infinity;
            } else {
                F.stale.delete(sp.number);
                if (feeds && set) set.forEach(function (c) { if (c.isFood && !c.removed && !c._lmFoodEnt) lmFoodAdd(c); });
            }
        }
        if (!F.on || !feeds || !set || !set.size) continue;
        var sig = _lmFoodSigOf(sp, _lmFoodSigNow), old = F.sig.get(sp.number);
        if (old && Object.is(old[0], sig[0]) && Object.is(old[1], sig[1]) && Object.is(old[2], sig[2]) && Object.is(old[3], sig[3])) continue;
        if (!old) F.sig.set(sp.number, old = []);
        old[0] = sig[0];
        old[1] = sig[1];
        old[2] = sig[2];
        old[3] = sig[3];
        var moved = /** @type {LmCell[]} */ (([]) as LmCell[]);
        set.forEach(function (c) { if (c._lmFoodEnt) { moved.push(c); _lmFoodDetach(c); } });
        for (var k = 0; k < moved.length; k++) _lmFoodAttach(moved[k]);
    }
    if ((stales || mainStalled) && F.on && !(now - _lmFoodSweepAt >= 0 && now - _lmFoodSweepAt < LM_FOOD_STALE_SWEEP_MS)) _lmFoodStaleSweep(spects, now);
}
/* The pellets to draw this frame: one per pellet while other connections have food. */
/** @returns {LmCell[] | null} */
function lmFoodDrawList(): LmCell[] | null {
    var LM = window.legendmod;
    if (_lmFood.replaceAll || _lmFoodMainOut || (window.spects && window.spects.length)) lmFoodFrame();
    if (!_lmFood.on) return typeof lmFoodMainDrawList === 'function' ? lmFoodMainDrawList(LM) : (LM ? LM.food : null);
    return _lmFood.list;
}

window._lmCore_mb_food_frame = true;
