// @ts-check
/* mb-twins.js — Candidate search and the frame hide step: the nearest copy (_lmMbQ,
 * _lmMbNearest), lmMbFrameHide, the drawn copy hand-over (lmMbHandoff, _lmMbEase), canonical repair
 * and the position twins (lmMultiboxPositionTwin).
 * One of the multibox reconciliation family, moved unchanged out of multibox/mb-food-dedup.js (#80 D2)
 * and loaded in its order: mb-feed-match.js, mb-looks.js, mb-twins.js, mb-observations.js,
 * mb-motion-conf.js, mb-food-store.js, mb-food-frame.js, mb-food-dedup.js (last: its
 * _lmCore_mb_food_dedup flag marks the whole family loaded). Classic script: its top-level
 * names are the page globals they always were, shared with the other files of the family.
 */
/* Nearest copy to `cell` in idx (cells of connection `conn` only, or of any other connection
 * than `notConn`), within `reach` of matching position (px, py): _lmMbQ = [px, py, reach], set
 * by the caller (numbers passed to a call are new heap numbers). Ties: the lower id. A verified
 * connection's copy comes before the own cell of a unit that is not verified yet (it may be
 * drawn at a wrong place: a verified copy hid behind it instead of behind its own player's cell).
 * _lmMbAmbig: the copy found is an own cell and an own cell of another connection matches too
 * (two players of one nick stacked): which player this copy shows is not known. */
var _lmMbQ = new Float64Array(3), _lmMbAmbig = false, _lmMbPosD = { x: 0, y: 0 }, _lmMbPosE = { x: 0, y: 0 };
/* Of two equal matches (distance, id) in a kept index: is a the one a new build lists first (its
 * bucket now, then its place in LM.cells this frame, _lmMbCI), the one its search finds first? */
/** @param {LmCell} a
 * @param {LmCell} b
 * @returns {boolean} */
function _lmMbListedFirst(a: LmCell, b: LmCell): boolean {
    var p = _lmMbPosOf(a, _lmMbPosE), ka = Math.floor(p.x / LM_MB_BUCKET) * 65536 + Math.floor(p.y / LM_MB_BUCKET);
    p = _lmMbPosOf(b, _lmMbPosE);
    var kb = Math.floor(p.x / LM_MB_BUCKET) * 65536 + Math.floor(p.y / LM_MB_BUCKET);
    return ka !== kb ? ka < kb : a._lmMbCI! < b._lmMbCI!;
}
/* (skip, skipE: a copy and a look that are no match, _lmMbShareClear; skipHid: also the copies the
 * hide step hid behind skip this frame, the one cell's copies on other sources, _lmMbLossHandoff) */
/** @param {LmMbIndex} idx
 * @param {LmCell} cell
 * @param {number} conn a connection number, or -1: any
 * @param {number | false | undefined} notConn with conn -1: not this connection (-1: none; a
 *        cell's own spectator value as it is: false or undefined match no connection)
 * @param {boolean | 2} anyOrder
 * @param {boolean} asOther the copies found are tested against cell (cell the other copy)
 * @param {LmCell} [skip]
 * @param {LmMbLook | null} [skipE]
 * @param {boolean} [skipHid]
 * @param {LmCell} [only] (PERF-04b) no test: the first copy other than only that the tests would
 *        look at (null: none; _lmMbAmbig and _lmMbD2[1] are not set)
 * @returns {LmCell | null} */
function _lmMbNearest(idx: LmMbIndex, cell: LmCell, conn: number, notConn: number | false | undefined, anyOrder: boolean | 2, asOther: boolean, skip?: LmCell, skipE?: LmMbLook | null, skipHid?: boolean, only?: LmCell): LmCell | null {
    var n = idx.n, px = _lmMbQ[0], py = _lmMbQ[1], reach = _lmMbQ[2];
    _lmMbAmbig = false;
    if (!n) return null;
    /* an index kept from an earlier frame: its stored positions are up to _lmMbDrift away */
    var stale = _lmMbStale, wide = stale ? reach + _lmMbDrift[0] : reach, q = _lmMbPosD;
    /* cur: its px / py are the positions now (the hide step's check wrote them, no packet since) */
    var cur = stale && _lmMbGridRev === _lmMbPktRev, lim = cur ? reach : wide;
    var gx = Math.floor(px / LM_MB_BUCKET), gy = Math.floor(py / LM_MB_BUCKET);
    var rb = Math.max(1, Math.ceil(wide / LM_MB_BUCKET));
    /* T1-B010B: in a fresh or current index (a cell the tests below take is within wide of (px, py)
     * by its stored place, which keys its bucket) with a start table, only the columns and rows of
     * buckets within wide, never more than the rb square (1e-6: the rounding of px +- wide; |p| +
     * wide <= 2^20). The same cells in the same order as the whole square, so the same match. */
    var ox0 = -rb, ox1 = rb, oy0 = -rb, oy1 = rb;
    if (idx.sh && (!stale || cur) && wide >= 0 && Math.abs(px) + wide <= 1048576 && Math.abs(py) + wide <= 1048576) {
        var e = wide + 1e-6;
        ox0 = Math.max(-rb, Math.floor((px - e) / LM_MB_BUCKET) - gx); ox1 = Math.min(rb, Math.floor((px + e) / LM_MB_BUCKET) - gx);
        oy0 = Math.max(-rb, Math.floor((py - e) / LM_MB_BUCKET) - gy); oy1 = Math.min(rb, Math.floor((py + e) / LM_MB_BUCKET) - gy);
    }
    var keys = idx.keys, list = idx.cells, conns = idx.conns, xs = idx.px, ys = idx.py, lo = 0, best = null, bestD = Infinity;
    /* bestU: the copy found is an unverified unit's own cell; own0 / own1: the connection of the
     * first own cell matched (verified / not), amb0 / amb1: one of another connection too */
    var bestU = 0, own0 = -1, own1 = -1, amb0 = false, amb1 = false;
    /* the start table's row of the first bucket of each column (sh 0: binary search) */
    var st = idx.start, sh = idx.sh, sw = idx.sw, sx = idx.sx, ry = gy + oy0;
    if (!(ry >= -idx.srow && ry <= idx.srow)) sh = 0;
    ry = ry < idx.sy ? 0 : ry - idx.sy >= sh ? sh - 1 : ry - idx.sy;
    for (var ox = ox0; ox <= ox1; ox++) {
        /* buckets (gx + ox, gy + oy0 .. gy + oy1): consecutive keys */
        var base = (gx + ox) * 65536 + gy, k0 = base + oy0, k1 = base + oy1;
        if (k1 < idx.minKey) continue;
        if (k0 > idx.maxKey) break;
        var a = lo, b = n;
        if (sh) {
            /* the first key not below k0, as the binary search below finds it */
            b = gx + ox - sx;
            b = b < 0 ? 0 : b >= sw ? n : st[b * sh + ry];
            if (b > a) a = b;
        } else {
            while (a < b) {
                var m = (a + b) >> 1;
                if (keys[m] < k0) a = m + 1;
                else b = m;
            }
        }
        for (; a < n && keys[a] <= k1; a++) {
            if (conn >= 0 ? conns[a] !== conn : conns[a] === notConn) continue;
            if (Math.abs(xs[a] - px) > lim || Math.abs(ys[a] - py) > lim) continue;
            var o = /* a < n: a cell */ (list[a]!);
            /* (_lmMbShareClear: the pair's own copy and its player's other pieces are no other match) */
            if (o === skip || (skipE && o._lmMbLookE === skipE) || (skipHid && o._lmMbPosDup && o._lmMbTwin === skip)) continue;
            if (stale && !cur) {
                _lmMbPosOf(o, q);
                if (Math.abs(q.x - px) > reach || Math.abs(q.y - py) > reach) continue;
            }
            if (only) {
                if (o !== only) return o;
                continue;
            }
            /* a copy held behind an eaten copy shows a cell that is gone: not a nearer copy of
             * this connection (a new cell at the place was drawn twice during the hold) */
            if (asOther && o._lmMbTwin && _lmMbEatHeld(o._lmMbTwin, window.legendmod, o)) continue;
            if (asOther ? !_lmMbCellRadius(o) || !_lmMbTwinTest(o, cell, anyOrder, false) : !_lmMbTwinTest(cell, o, anyOrder, false)) continue;
            var d = _lmMbD2[0];
            var u = 0;
            if (!asOther) {
                u = _lmMbFeeds(o) ? 0 : 1;
                if (typeof o.spectator === 'number' && o.spectator > 0 ? o.isPlayerCellMulti : o.isPlayerCell) {
                    if (u) {
                        if (own1 < 0) own1 = conns[a];
                        else if (own1 !== conns[a]) amb1 = true;
                    } else if (own0 < 0) own0 = conns[a];
                    else if (own0 !== conns[a]) amb0 = true;
                }
            }
            if (!best || u < bestU || (u === bestU && (d < bestD || (d === bestD && (o.id < best.id ||
                (stale && o.id === best.id && _lmMbListedFirst(o, best))))))) { best = o; bestD = d; bestU = u; }
        }
        lo = a;
    }
    _lmMbAmbig = !!best && (bestU ? amb1 : amb0) && (typeof best.spectator === 'number' && best.spectator > 0 ? !!best.isPlayerCellMulti : !!best.isPlayerCell);
    _lmMbD2[1] = bestD;
    return best;
}
/** Frame-local scratch: source generations, display-transform signatures, source-loss pairs,
 * and the same-source canonical collision repair table (#112). */
var _lmMbLossPairs: LmCell[] = [];
var _lmMbSrcGen: (ConnectionGeneration | 0 | undefined)[] = [];
var _lmMbXfPrev: number[] = [], _lmMbXfCur: number[] = [];
var _lmMbXfVnrPrev = -1, _lmMbXfVnrCur = -1;
/* FM-C04-C durable proof: each source's display-transform epoch (one more whenever its signature,
 * _lmMbXfSet, differs from the hide step before or it had none), the main view's (vnr), and the
 * loss step's drawn successor per stalled drawn copy (null: two of them, none promoted); reused */
var _lmMbXfEp: number[] = [], _lmMbXfEpV = 0;
/** @type {Map<LmCell, LmCell | null>} */
var _lmMbLossTo: Map<LmCell, LmCell | null> = new Map();
/* G05: the canonical keys of one repair, (source, key) -> slot in LM.cells: open addressing, an
 * entry stamped with its repair (gen; an older stamp is an empty slot), so nothing is cleared or
 * made per frame; it holds numbers only, no cell */
var _lmMbCanonT = { gen: 0, n: 0, mask: 255, id: new Float64Array(256), src: new Float64Array(256), at: new Int32Array(256), st: new Int32Array(256) };
/** @type {Map<LmCell, number>} */
var _lmMbCanonForks: Map<LmCell, number> = new Map();

/** Capture a source's current display-transform signature for cross-frame stall stability checks.
 * @param {LmMbUnit} sp @param {number} s */
function _lmMbXfSet(sp: LmMbUnit, s: number): void {
    var o = s * 5, cur = _lmMbXfCur;
    if (typeof sp.getX === 'function' && typeof sp.getY === 'function') {
        cur[o] = sp._lmXfRev || 0;
        cur[o + 1] = sp.getX(0);
        cur[o + 2] = sp.getX(1000);
        cur[o + 3] = sp.getY(0);
        cur[o + 4] = sp.getY(1000);
    } else {
        cur[o] = sp._lmXfRev !== undefined ? sp._lmXfRev : 0;
        cur[o + 1] = cur[o + 2] = cur[o + 3] = cur[o + 4] = 0;
    }
}
/** @param {number} s @returns {boolean} */
function _lmMbXfChanged(s: number): boolean {
    if (_lmMbXfVnrPrev !== _lmMbXfVnrCur) return true;
    var o = s * 5, p = _lmMbXfPrev, c = _lmMbXfCur;
    if (p[o] === undefined || c[o] === undefined) return false;
    for (var i = 0; i < 5; i++) if (p[o + i] !== c[o + i]) return true;
    return false;
}

/* FM-C04-C durable proof (#112 FM-PATCH-04 sec. 5). The hide step proves a hidden copy one physical
 * cell with the copy drawn instead of it only when the pair changes (another key, a switch of the
 * drawn copy: _lmMbPhysicalClear, two searches); a pair stable since then had no proof of the frame
 * before, so when the drawn copy's source stalled its successor jumped (measured: only a proof one
 * frame old promoted; one 2, 10 or 100 frames old, or one copy of several hidden, never did). The
 * proof is kept on the hidden copy (_lmMbPhysicalEvidence, one record reused, LmMbPhysicalEvidence):
 * the drawn copy and its id, both generations and both sources' display-transform epochs; each hide
 * step that hides it behind the same copy again (nothing new to prove) carries it to this frame
 * while those are unchanged and neither copy is ambiguous or of another account; after a gap or a
 * transform change the same pair is proven again once (the physical test with the present places
 * and rivals), else the record goes. A frame without the link (no match, a rematch, the matcher's
 * own invalidations, mode off, renewal) breaks the chain. The record never certifies the present
 * geometry: the promotion (_lmMbLossHandoff) tests the pair, its views, sizes and rivals again;
 * it only stands for "proven, and linked without a change since". No search per stable pair. */
/** @param {LmCell} cell the hidden copy @param {LmCell} rep the copy drawn instead of it */
function _lmMbPhysicalNote(cell: LmCell, rep: LmCell): void {
    var e = cell._lmMbPhysicalEvidence, so = typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0, sr = typeof rep.spectator === 'number' && rep.spectator > 0 ? rep.spectator : 0;
    if (!e) e = cell._lmMbPhysicalEvidence = { rep: rep, rid: rep.id, f0: 0, f: 0, og: undefined, rg: undefined, ox: 0, rx: 0, v: 0 };
    e.rep = rep;
    e.rid = rep.id;
    e.f0 = e.f = _lmMbFrame;
    e.og = cell._lmGen;
    e.rg = rep._lmGen;
    e.ox = _lmMbXfEp[so] || 0;
    e.rx = _lmMbXfEp[sr] || 0;
    e.v = _lmMbXfEpV;
}
/** does the hidden copy's record stand for this pair, the link unbroken up to frame f
 * @param {LmCell} cell @param {LmCell} rep @param {number} f @returns {boolean} */
function _lmMbPhysicalHeld(cell: LmCell, rep: LmCell, f: number): boolean {
    var e = cell._lmMbPhysicalEvidence;
    if (!e || e.rep !== rep || e.rid !== rep.id || e.f !== f || e.og !== cell._lmGen || e.rg !== rep._lmGen || e.v !== _lmMbXfEpV ||
        cell._lmMbAmb || rep._lmMbAmb || cell.removed || rep.removed || _lmMbAccountConflict(cell, rep)) return false;
    return e.ox === (_lmMbXfEp[typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0] || 0) && e.rx === (_lmMbXfEp[typeof rep.spectator === 'number' && rep.spectator > 0 ? rep.spectator : 0] || 0);
}
/** the matcher dropped the pair's proof (no match, a rematch, ambiguous; with _lmMbPhysicalF)
 * @param {LmCell} cell */
function _lmMbPhysicalDrop(cell: LmCell): void {
    cell._lmMbPhysicalF = undefined;
    if (cell._lmMbPhysicalEvidence) cell._lmMbPhysicalEvidence = undefined;
}
/** Ordinary passive/world cells only; owned/proxy, virus, and ejected cells keep their own contracts.
 * @param {LmCell} c @returns {boolean} */
function _lmMbCanonOrdinary(c: LmCell): boolean {
    return !c.isPlayerCell && !c.isPlayerCellMulti && !c._lmOwnProxy && !c.isVirus && !c.isEjected;
}
/** Current non-pooled live indexed cell check (no detached/replaced objects).
 * @param {LmCell | null | undefined} c @param {LmConnection} LM @returns {boolean} */
function _lmMbCanonCurrent(c: LmCell | null | undefined, LM: LmConnection): c is LmCell {
    return !!c && !c.removed && !c.isFood && c._cellsIdx !== -1 && !!LM.indexedCells && LM.indexedCells[c.id] === c;
}
/** Current contributing passive tile check against recorded connection generation.
 * @param {LmCell} c @param {LmConnection} LM @returns {boolean} */
function _lmMbCanonTileCurrent(c: LmCell, LM: LmConnection): c is LmCell & { spectator: ConnectionId } {
    if (!_lmMbCanonCurrent(c, LM) || !(typeof c.spectator === 'number' && c.spectator > 0) || _lmMbTile[c.spectator] !== true ||
        !_lmMbFeeds(c) || c._lmGen === undefined) return false;
    return _lmMbSrcGen[c.spectator] === c._lmGen;
}
/** Detach an obsolete canonical key when a moving copy rematches across distinct cells on one passive source.
 * @param {LmCell} c @param {LmCell | null | undefined} prev @param {LmCell} next @param {LmConnection} LM */
function _lmMbDetachRematch(c: LmCell, prev: LmCell | null | undefined, next: LmCell, LM: LmConnection): void {
    if (!prev || prev === next || !c._lmCanonId || prev._lmCanonId !== c._lmCanonId ||
        !_lmMbCanonOrdinary(c) || !_lmMbCanonOrdinary(prev) || !_lmMbCanonOrdinary(next) ||
        prev.spectator !== next.spectator || prev._lmGen !== next._lmGen ||
        !_lmMbCanonCurrent(c, LM) || !_lmMbCanonTileCurrent(prev, LM) || !_lmMbCanonTileCurrent(next, LM)) return;
    c._lmCanonId = undefined;
}
/** Deterministic representative keeper for visible same-source canonical collision repair.
 * @param {LmCell} a @param {LmCell} b @returns {boolean} */
function _lmMbCanonKeeper(a: LmCell, b: LmCell): boolean {
    var ao = !_lmMbCanonOrdinary(a), bo = !_lmMbCanonOrdinary(b);
    if (ao !== bo) return ao;
    var as = a._lmMbSticky === _lmMbFrame, bs = b._lmMbSticky === _lmMbFrame;
    if (as !== bs) return as;
    return a.id < b.id;
}
/** @param {LmCell} c */
function _lmMbCanonFork(c: LmCell): void {
    var old = c._lmCanonId;
    if (!old) return;
    c._lmCanonId = undefined;
    lmCellIdentity(c);
    _lmMbCanonForks.set(c, old);
}
/** Is the observation of its source's current generation (the hide step's _lmMbSrcGen; the main
 * socket's _connectSeq)? An unknown generation on either side is no contradiction.
 * @param {LmCell} c @param {LmConnection} LM @returns {boolean} */
function _lmMbGenCurrent(c: LmCell, LM: LmConnection): boolean {
    var s = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0;
    if (c._lmGen === undefined) return true;
    return s > 0 ? _lmMbSrcGen[s] === undefined || c._lmGen === _lmMbSrcGen[s]
        : LM._connectSeq === undefined || c._lmGen === LM._connectSeq;
}
/** Independent physical-transfer gate for irreversible ordinary canonical carry and motion handoff.
 * @param {LmCell} a @param {LmCell} b @returns {boolean} */
function _lmMbPhysicalClear(a: LmCell, b: LmCell): boolean {
    var LM = window.legendmod;
    if (!LM || a === b || a.removed || b.removed || a._lmMbAmb || b._lmMbAmb ||
        !_lmMbFeeds(a) || !_lmMbFeeds(b) || !_lmMbSameCell(a, b) || !_lmMbTwinTest(a, b, true, false)) return false;
    var sa = typeof a.spectator === 'number' && a.spectator > 0 ? a.spectator : 0, sb = typeof b.spectator === 'number' && b.spectator > 0 ? b.spectator : 0;
    if (sa === sb || !_lmMbAll.n) return false;
    if (!_lmMbGenCurrent(a, LM) || !_lmMbGenCurrent(b, LM)) return false;
    if (LM.indexedCells && ((a._cellsIdx >= 0 && LM.indexedCells[a.id] !== a) || (b._cellsIdx >= 0 && LM.indexedCells[b.id] !== b))) return false;
    var p = _lmMbPosOf(a, _lmMbPosC), ax = p.x, ay = p.y;
    var q = _lmMbPosOf(b, _lmMbPosC), bx = q.x, by = q.y;
    var reach = 1.5 * Math.max(_lmMbTwinReach(_lmMbCellRadius(a), _lmMbReachSpeed(a)), _lmMbTwinReach(_lmMbCellRadius(b), _lmMbReachSpeed(b)));
    if (!Number.isFinite(reach)) return false;
    _lmMbQ[0] = ax; _lmMbQ[1] = ay; _lmMbQ[2] = reach;
    if (_lmMbNearest(_lmMbAll, a, sb, -1, 2, false, b)) return false;
    _lmMbQ[0] = bx; _lmMbQ[1] = by; _lmMbQ[2] = reach;
    return !_lmMbNearest(_lmMbAll, b, sa, -1, 2, true, a);
}
/** removeCell's hand-over (cell-model.ts, #112 FM-C05-B): the copy shown in place of a drawn copy
 * that left takes its physical identity (canonical key, drawn motion; _lmMbHandProven) only when the
 * hide step hid it behind that copy this frame, neither is ambiguous, no account or server-name
 * contradiction came up (also one after the hide step), both observations are of their source's
 * current generation (not an old object after a reconnect; the shown copy's source as it is at the
 * removal, also one replaced or closed since the hide step), the shown copy is the live indexed
 * object, and the hide step did not refuse the pair: two different established keys mean it kept
 * them apart (_lmMbNoteHide carries the key of every pair it accepts), unless it proved the pair
 * this frame (_lmMbPhysicalF). The visual hand-over (count, fade routing) does not depend on it.
 * @param {LmCell} from @param {LmCell} to @returns {boolean} */
function _lmMbHandSafe(from: LmCell, to: LmCell): boolean {
    var LM = window.legendmod;
    if (!LM || from === to || to.removed || from._lmMbHidF !== _lmMbFrame || from._lmMbAmb || to._lmMbAmb ||
        _lmMbAccountConflict(from, to)) return false;
    var na = from._lmSrvName, nb = to._lmSrvName;
    if (na && nb && na !== nb) return false;
    if (!_lmMbGenCurrent(from, LM) || !_lmMbGenCurrent(to, LM)) return false;
    /* (FM-PATCH-04: the shown copy's source now, not as of the hide step: a socket replaced or
     * closed between the frame and this removal leaves an old object that takes no identity) */
    if (typeof to.spectator === 'number' && to.spectator > 0 && to._lmGen !== undefined) {
        var sps = window.spects, sp = null;
        for (var i = 0; sps && i < sps.length; i++) {
            if (sps[i] && sps[i].number === to.spectator) { sp = sps[i]; break; }
        }
        if (!sp || (sp.connectionGeneration !== undefined && sp.connectionGeneration !== to._lmGen)) return false;
    }
    if (LM.indexedCells && to._cellsIdx >= 0 && LM.indexedCells[to.id] !== to) return false;
    var ka = from._lmCanonId, kb = to._lmCanonId;
    return !ka || !kb || ka === kb || to._lmMbPhysicalF === _lmMbFrame;
}
/** Fork visibly colliding same-source canonical keys before rendering consumes them.
 * @param {LmConnection} LM */
function _lmMbCanonRepair(LM: LmConnection): void {
    var T = _lmMbCanonT, forks = _lmMbCanonForks, cells = LM.cells, i: number, c: LmCell;
    if (forks.size) forks.clear();
    /* a new repair: every entry of the last one is an empty slot (LM.cells does not change in it) */
    if (++T.gen > 0x3fffffff) { T.gen = 1; T.st.fill(0); }
    T.n = 0;
    for (i = 0; i < cells.length; i++) {
        c = cells[i];
        if (!c || !c._lmCanonId || c.invisible || c._lmOwnProxy || !_lmMbCanonTileCurrent(c, LM)) continue;
        var s = c.spectator, id = c._lmCanonId, h = _lmMbCanonSlot(s, id);
        if (T.st[h] !== T.gen) { _lmMbCanonPut(h, s, id, i); continue; }
        var a = cells[T.at[h]];
        if (a === c) continue;
        if (!_lmMbCanonOrdinary(c) && !_lmMbCanonOrdinary(a)) continue;
        if (_lmMbCanonKeeper(a, c)) {
            _lmMbCanonFork(c);
        } else {
            _lmMbCanonFork(a);
            T.at[h] = i;
        }
    }
    if (!forks.size) return;
    for (i = 0; i < cells.length; i++) {
        c = cells[i];
        var tw = c && c._lmMbTwin;
        if (!_lmMbCanonCurrent(c, LM) || !tw || !forks.has(tw) || !c.invisible || !c._lmMbPosDup ||
            !_lmMbCanonOrdinary(c) || c._lmMbAmb || !_lmMbFeeds(c)) continue;
        if (_lmMbPhysicalClear(c, tw)) {
            c._lmCanonId = tw._lmCanonId;
        } else if (c._lmCanonId === forks.get(tw)) {
            c._lmCanonId = undefined;
        }
    }
}
/** the slot of (source s, key id) in this repair's table: its entry, else the free slot for it
 * @param {number} s @param {number} id @returns {number} */
function _lmMbCanonSlot(s: number, id: number): number {
    var T = _lmMbCanonT, m = T.mask, g = T.gen, h = (Math.imul((id | 0) ^ Math.imul(s | 0, 0x45d9f3b), 0x9e3779b1) >>> 0) & m;
    while (T.st[h] === g && (T.id[h] !== id || T.src[h] !== s)) h = (h + 1) & m;
    return h;
}
/** a new entry in free slot h (the table doubles past half full)
 * @param {number} h @param {number} s @param {number} id @param {number} at @returns {void} */
function _lmMbCanonPut(h: number, s: number, id: number, at: number): void {
    var T = _lmMbCanonT;
    T.st[h] = T.gen; T.src[h] = s; T.id[h] = id; T.at[h] = at;
    if (++T.n * 2 <= T.mask) return;
    var oid = T.id, osrc = T.src, oat = T.at, ost = T.st, k = T.mask + 1, g = T.gen;
    T.mask = 2 * k - 1;
    T.id = new Float64Array(2 * k); T.src = new Float64Array(2 * k); T.at = new Int32Array(2 * k); T.st = new Int32Array(2 * k);
    for (var j = 0; j < k; j++) {
        if (ost[j] !== g) continue;
        var q = _lmMbCanonSlot(osrc[j], oid[j]);
        T.st[q] = g; T.src[q] = osrc[j]; T.id[q] = oid[j]; T.at[q] = oat[j];
    }
}
/** @param {LmCell} c @param {number} now @param {boolean} stalled @returns {boolean} */
function _lmMbPassiveStillPlaced(c: LmCell, now: number, stalled: boolean): boolean {
    var LM = window.legendmod;
    if (!LM || !LM.indexedCells || LM.indexedCells[c.id] !== c || !(typeof c.spectator === 'number' && c.spectator > 0) || c.removed || c._lmGen === undefined) return false;
    var sps = window.spects, sp = null;
    for (var i = 0; sps && i < sps.length; i++) {
        if (sps[i] && sps[i].number === c.spectator) { sp = sps[i]; break; }
    }
    if (!sp || sp.player === true || sp.connectionGeneration !== c._lmGen ||
        typeof sp._lmFeedOk !== 'function' || !sp._lmFeedOk()) return false;
    return stalled ? !_lmMbFeeds(c) && (lmSrcStale(sp, now) || _lmMbStalled(sp, now)) : _lmMbFeeds(c);
}
/** Bounded display-only smoothing when an uncontested single pair's previously drawn source stalls.
 * Returns false when the promotion is refused (the caller counts it: FM-C07 T07, no unrecorded snap).
 * @param {LmCell} old @param {LmCell} to @param {number} prevF @param {number} now @returns {boolean} */
function _lmMbLossHandoff(old: LmCell, to: LmCell, prevF: number, now: number): boolean {
    /* (FM-C04-C: a proof of the frame before, or the durable record linked up to it; the one drawn
     * successor of old is chosen by the caller, _lmMbLossTo, also of several hidden copies) */
    if (old === to || old._lmMbHidF !== prevF || !(to._lmMbPhysicalF === prevF || _lmMbPhysicalHeld(to, old, prevF)) ||
        old._lmMbAmb || to._lmMbAmb || _lmMbAccountConflict(old, to) ||
        _lmMbCanonForks.has(old) || _lmMbCanonForks.has(to) ||
        to.invisible || to._lmMbPosDup || old.isFood || to.isFood || old.isVirus || to.isVirus ||
        old.isEjected || to.isEjected || old.isPlayerCell || old.isPlayerCellMulti ||
        to.isPlayerCell || to.isPlayerCellMulti || !old._lmCanonId || old._lmCanonId !== to._lmCanonId) return false;
    if (_lmMbXfChanged(Number(old.spectator)) || _lmMbXfChanged(Number(to.spectator))) return false;
    if (!_lmMbPassiveStillPlaced(old, now, true) || !_lmMbPassiveStillPlaced(to, now, false)) return false;
    if (!_lmMbTwinTest(old, to, 2, false) || !_lmMbInView(to, old) || !_lmMbInView(to, to)) return false;
    var ra = _lmMbCellRadius(old), rb = _lmMbCellRadius(to);
    if (!(Math.abs(ra - rb) <= LM_MB_LOOK_SIZE * Math.max(ra, rb))) return false;
    var p = _lmMbPosOf(old, _lmMbPosC);
    _lmMbQ[0] = p.x; _lmMbQ[1] = p.y; _lmMbQ[2] = 1.5 * _lmMbTwinReach(ra, _lmMbReachSpeed(old));
    /* (no other cell there: the copies hidden behind to this frame are its own on other sources) */
    if (_lmMbNearest(_lmMbAll, old, -1, old.spectator, 2, false, to, null, true)) return false;
    /* (a promotion the hand-over cannot smooth: counted as an unavoidable jump, C04-A) */
    if (!lmMbHandoff(old, to) && window.lmCounters) window.lmCounters.inc('mbHandoffGaps');
    return true;
}

/* A copy hidden behind `tw` this frame: the count of them (per frame) tells removeCell() whether
 * a live copy is left when `tw` goes, whichever of them was hidden last (_lmMbHides). */
/** @param {LmCell} tw
 * @param {LmCell} cell
 * @returns {void} */
function _lmMbNoteHide(tw: LmCell, cell: LmCell): void {
    if (tw._lmMbHidF !== _lmMbFrame) {
        tw._lmMbHidF = _lmMbFrame;
        tw._lmMbHidN = 0;
    }
    tw._lmMbHidN = tw._lmMbHidN! + 1;
    tw._lmMbHides = cell;
    var ordinary = !cell.isPlayerCell && !cell.isPlayerCellMulti && !tw.isPlayerCell && !tw.isPlayerCellMulti &&
        ((typeof cell.spectator === 'number' && _lmMbTile[cell.spectator] === true) ||
            (typeof tw.spectator === 'number' && _lmMbTile[tw.spectator] === true));
    var switching = cell._lmMbSticky === _lmMbFrame && tw._lmMbSticky !== _lmMbFrame;
    var changing = cell._lmCanonId !== tw._lmCanonId;
    if (ordinary && (changing || switching)) {
        if (!_lmMbPhysicalClear(cell, tw)) {
            /* no identity or motion carried: counted as an identity uncertainty (C03 / C04-A) */
            if (cell._lmMbPhysicalEvidence) cell._lmMbPhysicalEvidence = undefined;
            if (window.lmCounters) window.lmCounters.inc('mbTransferRefused');
            return;
        }
        cell._lmMbPhysicalF = _lmMbFrame;
        _lmMbPhysicalNote(cell, tw);
    } else if (ordinary && cell._lmMbPhysicalEvidence) {
        /* FM-C04-C: the stable pair's proof goes on; after a gap or a changed transform the same pair
         * is proven again once (else the record goes) */
        var pe = cell._lmMbPhysicalEvidence;
        if (_lmMbPhysicalHeld(cell, tw, _lmMbFrame - 1)) pe.f = _lmMbFrame;
        else if (pe.rep === tw && pe.rid === tw.id && pe.f !== _lmMbFrame && _lmMbPhysicalClear(cell, tw)) {
            cell._lmMbPhysicalF = _lmMbFrame;
            _lmMbPhysicalNote(cell, tw);
        } else if (pe.f !== _lmMbFrame) {
            /* (the same pair not proven again: an identity uncertainty, counted as above) */
            if (pe.rep === tw && window.lmCounters) window.lmCounters.inc('mbTransferRefused');
            cell._lmMbPhysicalEvidence = undefined;
        }
    }
    _lmCanonCarry(tw, cell);
    /* the drawn copy of this cell changes from cell (drawn last frame) to tw (not drawn then); a
     * switch the hand-over cannot smooth keeps the verified old copy drawn while it may
     * (_lmMbKeepDrawn), else it is counted as an unavoidable jump (C04-A) */
    if (!cell._lmMbAmb && switching) {
        if (lmMbHandoff(cell, tw)) cell._lmMbKeepF = cell._lmMbKeepT = undefined;
        else if (!_lmMbKeepDrawn(tw, cell) && window.lmCounters) window.lmCounters.inc('mbHandoffGaps');
    }
}
/* FM-C04-A: the presentation is decided before the switch. The drawn copy would change from `cell`
 * (drawn last frame) to `tw` and the hand-over cannot smooth it (their drawn places are further
 * apart than it eases, twice the twin tolerance: one copy is still far in its interpolation).
 * While `cell` is a verified copy of the same physical cell (the hide step proved the pair this
 * frame, _lmMbPhysicalF) whose source still feeds, is in step (not _lmMbSrcQ.low) and kept its
 * transform (and so did tw's), and neither copy is dying, `cell` stays drawn and `tw` is hidden
 * behind it, for at most moveCell's animation time (and animation / 8 frames) from the first frame
 * it was kept: both copies' drawn places reach their packets' places (which matched), and a later
 * frame's hand-over eases the switch. Never an ineligible old copy (stale authority is not kept
 * for smoothness), and only when no other copy was hidden behind `tw` this frame. Returns true
 * when it kept `cell` drawn (the pair the other way round). */
/** @param {LmCell} tw
 * @param {LmCell} cell
 * @returns {boolean} */
function _lmMbKeepDrawn(tw: LmCell, cell: LmCell): boolean {
    var LM = window.legendmod, sc = typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0, st = typeof tw.spectator === 'number' && tw.spectator > 0 ? tw.spectator : 0;
    /* (lmMbHandoff's own limit: only a gap it refused for its width is waited out) */
    var dx = cell.x - tw.x, dy = cell.y - tw.y, tol = 2 * _lmMbTwinTol(_lmMbCellRadius(tw), cell, tw);
    var keep = !!LM && cell._lmMbPhysicalF === _lmMbFrame && tw._lmMbHidN === 1 && tw._lmMbHides === cell &&
        !cell.removed && !tw.removed && !tw.isFood && !cell._deathSlowMo && !tw._deathSlowMo && !cell._lmMbAmb && !tw._lmMbAmb &&
        tw.startX != null && tw.targetX != null && Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(tol) && dx * dx + dy * dy > tol * tol &&
        _lmMbFeeds(cell) && _lmMbSrcQ.low[sc] !== true && !_lmMbXfChanged(sc) && !_lmMbXfChanged(st);
    if (keep) {
        /* (the episode: from the first frame kept; kept last frame: tw was hidden behind cell) */
        var dms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null, anim = (dms && dms.animation) || 120;
        var on = cell._lmMbHidF === _lmMbFrame - 1 && cell._lmMbHides === tw && cell._lmMbKeepT !== undefined && cell._lmMbKeepF !== undefined;
        var t0 = on ? cell._lmMbKeepT! : LM.time, f0 = on ? cell._lmMbKeepF! : _lmMbFrame;
        cell._lmMbKeepT = t0;
        cell._lmMbKeepF = f0;
        keep = LM.time - t0 <= anim && _lmMbFrame - f0 < Math.ceil(anim / 8);
    }
    if (!keep) {
        cell._lmMbKeepF = cell._lmMbKeepT = undefined;
        return false;
    }
    tw._lmMbHidN = 0;
    tw._lmMbHides = null;
    tw._lmMbPosDup = true;
    tw.invisible = true;
    tw._lmMbTwin = cell;
    cell._lmMbPosDup = false;
    cell.invisible = false;
    cell._lmMbTwin = null;
    if (cell._lmMbHidF !== _lmMbFrame) {
        cell._lmMbHidF = _lmMbFrame;
        cell._lmMbHidN = 0;
    }
    cell._lmMbHidN = cell._lmMbHidN! + 1;
    cell._lmMbHides = tw;
    return true;
}
/* GP-03: the drawn copy of one matched cell changes from `from` to `to` (the hide step's order
 * changed, or `from` left its view and removeCell shows `to` in its place). Each copy moves by its
 * own connection's packets (moveCell: from where it is drawn to the packet's place over the
 * animation time), so `to` was drawn elsewhere (another socket's latency and packet phase: tens of
 * units for a moving cell, and its drawn size another phase of a size change) and the cell jumped
 * there. Instead `to` is drawn where `from` was, at its size, and that gap is eased out (_lmMbEase):
 * linearly by the end of `to`'s interpolation, as when its interpolation start was moved (GQ-B),
 * but over at least half the animation time, so a copy near or past the end of its interpolation
 * (no packet for a while: it stands at its packet's place, a new start did nothing, GQ-R04) eases
 * as well, no faster. Its own motion is not slowed: the gap is added to where moveCell draws it,
 * and its next packet starts from where it is drawn (as every copy does), which ends the easing.
 * Nothing of its packets, speed, colour or identity changes (the matching reads the packets'
 * places and sizes). The size (GQ-R03) only between copies the server gives one size (the twin
 * test's tolerance): a size one copy has and the other not yet (a split, a merge, an eat one
 * packet apart) is drawn at once. Not for own cells (always drawn), an eat (no hand-over: the cell
 * is gone), a death animation, a copy without that interpolation or a gap wider than twice the
 * twin tolerance (a real move: Rotate Map, a source's offset corrected). Called by the hide step
 * (_lmMbNoteHide) and by cell-model.js removeCell (the hand-over). The outcome (C04-A): true, the
 * continuity is prepared (or there is no gap); false, it is not available (the cases above), which
 * the callers count (lmCounters mbHandoffGaps). It never permits moving an invalid observation. */
/** @param {LmCell | null | undefined} from
 * @param {LmCell | null | undefined} to
 * @returns {boolean} */
function lmMbHandoff(from: LmCell | null | undefined, to: LmCell | null | undefined): boolean {
    var LM = window.legendmod;
    if (!LM || !from || !to || from === to || to.removed || to.isFood || to._deathSlowMo || to.startX == null || to.targetX == null) return false;
    if ((typeof from.spectator === 'number' && from.spectator > 0 ? from.isPlayerCellMulti : from.isPlayerCell) || (typeof to.spectator === 'number' && to.spectator > 0 ? to.isPlayerCellMulti : to.isPlayerCell)) return false;
    var dx = from.x - to.x, dy = from.y - to.y, tol = 2 * _lmMbTwinTol(_lmMbCellRadius(to), from, to);
    if (!(dx * dx + dy * dy <= tol * tol)) return false;
    /* "Suck animation" on: moveCell eases the size from the one drawn (set once below); off: from
     * startSize, so the size gap is eased like the place */
    var dms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
    var suck = !!dms && !!dms.suckAnimation;
    var ra = _lmMbCellRadius(from), rb = _lmMbCellRadius(to), ds = from.size - to.size;
    if (!(Math.abs(ra - rb) <= Math.max(4, 0.1 * Math.max(ra, rb))) || !Number.isFinite(ds) || (!suck && (to.startSize == null || to.targetSize == null))) ds = 0;
    if (!dx && !dy && !ds) return true;
    /* moveCell's animation time; how far `to` is through its interpolation */
    var anim = (dms && dms.animation) || 120;
    var d = (LM.time - (to.updateTime || to.time)) / anim;
    if (!Number.isFinite(d)) return false;
    var E = _lmMbEase, e = null, i, k = 0;
    for (i = 0; i < E.n; i++) {
        if (E.at[i].c === to) {
            e = E.at[i];
            break;
        }
    }
    /* `to` still easing an earlier gap (no packet since): check both timestamp and packet revision */
    if (e && e.u === to.updateTime && e.rev === to._lmMbEaseRev) {
        k = 1 - (LM.time - e.t) / e.w;
        k = k > 1 ? 1 : k > 0 ? k : 0;
    }
    if (!e) {
        if (E.n === E.at.length) E.at.push({ c: null, x: 0, y: 0, s: 0, t: 0, w: 1, u: 0, rev: 0 });
        e = E.at[E.n++];
    }
    e.x = dx + (e.c === to ? e.x * k : 0);
    e.y = dy + (e.c === to ? e.y * k : 0);
    e.s = suck ? 0 : ds + (e.c === to ? e.s * k : 0);
    e.c = to;
    /* from its packet's time when that is later (removeCell after a packet of `to` that came since
     * the last frame: its interpolation starts there) */
    e.t = d < 0 ? to.updateTime || to.time : LM.time;
    e.w = anim * Math.max(1 - Math.max(d, 0), 0.5);
    e.u = to.updateTime;
    if (to._lmMbEaseRev === undefined) to._lmMbEaseRev = 0;
    e.rev = to._lmMbEaseRev;
    to.x = from.x;
    to.y = from.y;
    if (ds) to.size = from.size;
    /* counted (lmCounters mbHandoffs, the profiler's source handoffs) */
    if (window.lmCounters) window.lmCounters.inc('mbHandoffs');
    return true;
}
/* The hand-overs still easing (lmMbHandoff), added once a frame by the hide step to where moveCell
 * drew each copy: at[i] (i < n) the copy (c), the gap to where the cell was drawn (x, y; s the size
 * with "Suck animation" off) at LM.time t, eased out linearly over w ms; u its packet time then. A
 * packet since starts its interpolation from where the cell is drawn (startX = x, startSize = size:
 * it holds the rest of the gap), so the easing ends there, as at a removal, a death animation and the
 * end of w. Records reused and kept between frames (a few at a time). */
/** @type {LmMbEase} */
var _lmMbEase: LmMbEase = {
    at: [],
    n: 0,
    /* The handover is a displacement, not a point. Only the linear part
     * of a coordinate change applies; size and interpolation time stay put. */
    reproject: function (kx: number, ky: number, accept: (cell: LmCell) => boolean): void {
        if (!Number.isFinite(kx) || !Number.isFinite(ky) || (kx === 1 && ky === 1)) return;
        for (var i = 0; i < this.n; i++) {
            var e = this.at[i], c = e.c;
            if (!c || c.removed || c.updateTime !== e.u || c._lmMbEaseRev !== e.rev || !accept(c)) continue;
            e.x *= kx;
            e.y *= ky;
        }
    },
    on: function (now) {
        var E = _lmMbEase;
        for (var i = 0; i < E.n; i++) {
            var e = E.at[i], c = e.c, k = 1 - (now - e.t) / e.w;
            if (!c || c.removed || c._deathSlowMo || c.updateTime !== e.u || c._lmMbEaseRev !== e.rev || !(k > 0)) {
                /* ended: swapped with the last one in use */
                E.at[i] = E.at[--E.n];
                E.at[E.n] = e;
                e.c = null;
                i--;
                continue;
            }
            if (k > 1) k = 1;
            c.x += e.x * k;
            c.y += e.y * k;
            if (e.s) c.size += e.s * k;
        }
    }
};
/* kept between frames: count per drawing rank, the rank of each cell, the cells in rank order */
var _lmMbOrdCnt = new Int32Array(64), _lmMbOrdKey = new Int32Array(1024), _lmMbOrdIdx = new Int32Array(1024);
/* the hide step ran last frame with a connection open (its marks are cleared once when none is left) */
var _lmMbHideOn = false;
/* Where a verified spectator draws the cells (its fresh server view, minX minY maxX maxY per
 * spectator, shrunk by LM_MB_DRAWONLY_EDGE): a steered unit's draw-only cell there is left to it.
 * Filled once per frame, only while a draw-only unit is there; kept between frames. */
/** @type {number[]} */
var _lmMbDoCov: number[] = [], _lmMbDoRect = [0, 0, 0, 0];
var LM_MB_DRAWONLY_EDGE = 20;
/* a spectator's server view (into out) while it is fresh (the same test as the ghost cells'
 * coverage) and wider than two edges, or null; also the views a shared look is proven in
 * (_lmMbSameCell) */
/** @param {LmMbUnit} sp
 * @param {number} now
 * @param {number[]} out
 * @returns {number[] | null} */
function _lmMbFreshView(sp: LmMbUnit, now: number, out: number[]): number[] | null {
    if (typeof sp._lmServerViewDisplay !== 'function') return null;
    if (typeof sp._lmCoverageOk === 'function' ? !sp._lmCoverageOk(now) : (typeof sp.isSocketOpen === 'function' && !sp.isSocketOpen())) return null;
    /* MB-H3: the receive time of its last whole world update (_lmWorldStamp, as the ghost cells'
     * coverage), not its handle time (sp.time): a tile update handled late from the queue is
     * not a fresh view */
    if (!(now - (typeof sp._lmWorldStamp === 'function' ? sp._lmWorldStamp() : sp.time) < LM_GHOST_COV_MAX_AGE)) return null;
    var r = sp._lmServerViewDisplay(out);
    if (!r || !(r[2] - r[0] > 2 * LM_MB_DRAWONLY_EDGE) || !(r[3] - r[1] > 2 * LM_MB_DRAWONLY_EDGE)) return null;
    return r;
}
/* the fresh views of the verified spectators into out (_lmMbDoCov), each shrunk by edge
 * (LM_MB_DRAWONLY_EDGE); inStep: only of those not behind (_lmMbSrcQ.low) */
/** @param {ArrayLike<LmMbUnit | null | undefined>} sps
 * @param {number} now
 * @param {number[]} [out] (default _lmMbDoCov)
 * @param {number} [edge] (default LM_MB_DRAWONLY_EDGE)
 * @param {boolean} [inStep]
 * @returns {void} */
function _lmMbDrawOnlyCover(sps: ArrayLike<LmMbUnit | null | undefined>, now: number, out?: number[], edge?: number, inStep?: boolean): void {
    var n = 0;
    if (!out) out = _lmMbDoCov;
    if (edge === undefined) edge = LM_MB_DRAWONLY_EDGE;
    for (var i = 0; i < sps.length; i++) {
        var sp = sps[i];
        if (!sp || !(sp.number > 0) || _lmMbFeed[sp.number] !== true || (inStep && _lmMbSrcQ.low[sp.number] === true)) continue;
        var r = _lmMbFreshView(sp, now, _lmMbDoRect);
        if (!r) continue;
        out[n++] = r[0] + edge;
        out[n++] = r[1] + edge;
        out[n++] = r[2] - edge;
        out[n++] = r[3] - edge;
    }
    out.length = n;
}
/*
 * The frame's hide step (drawRender, right after sortCells and before compareCells, so opponent
 * colours, rings, split and virus ranges see this frame's hidden copies). Every copy hidden last
 * frame is shown first; a PROVISIONAL or CONFLICTED connection's cells (not a unit's own) are
 * hidden; then each other cell looks for the copy drawn instead of it, in the order of
 * _lmMbOutranks (main connection, then the copies drawn last frame, then the lower connection
 * number; a counting sort, O(n)). That order makes the result the same in any order of
 * LM.cells: a copy is only hidden behind a copy already decided to be drawn, never behind a
 * hidden one (searched in list order, the cell's sort by size decided which copy stayed). */
/** @returns {void} */
function lmMbFrameHide(): void {
    var LM = window.legendmod, cells = LM && LM.cells, sps = window.spects, i, cell;
    _lmMbLossPairs.length = 0;
    var _xfTmp = _lmMbXfPrev; _lmMbXfPrev = _lmMbXfCur; _lmMbXfCur = _xfTmp;
    _lmMbXfCur.length = 0;
    _lmMbSrcGen.length = 0;
    _lmMbXfVnrPrev = _lmMbXfVnrCur;
    _lmMbXfVnrCur = LM && typeof LM.vnr === 'number' ? LM.vnr : -1;
    if (_lmMbXfVnrPrev !== _lmMbXfVnrCur) _lmMbXfEpV++;
    /* this frame's main copies drawn for a unit's own cell (_lmOwnProxy below), one reused list
     * on LM: the own cell is hidden, so the WebGL ring pass (it walks playerCells /
     * playerCellsMulti) reads these too (no new global, nothing called in render) */
    if (LM) {
        if (LM._lmMbProxyCells) LM._lmMbProxyCells.length = 0;
        else LM._lmMbProxyCells = [];
    }
    if (!cells || !sps || !sps.length) {
        _lmMbSrcQ.ctl = 0;
        _lmMbSrcQ.low.length = 0;
        _lmMbSrcQ.was.length = 0;
        /* no hand-over eases on (nor holds a cell) */
        for (i = 0; i < _lmMbEase.n; i++) _lmMbEase.at[i].c = null;
        _lmMbEase.n = 0;
        /* the last connection closed: the search index lets go of the last frame's cells */
        if (_lmMbGridBuilt) {
            _lmMbSortInto(_lmMbAll, 0, false);
            _lmMbSortInto(_lmMbOwn, 0, true);
            _lmMbGridBuilt = false;
        }
        /* once: the copies hidden last frame are shown again (one hidden behind a unit cell
         * that left in the same tick as the last connection stayed hidden for good), and the
         * hidden-copy counts of that frame end */
        if (_lmMbHideOn) {
            _lmMbHideOn = false;
            _lmMbFrame++;
            for (i = 0; cells && i < cells.length; i++) {
                cell = cells[i];
                if (!cell) continue;
                if (cell._lmMbPosDup) {
                    cell._lmMbPosDup = false;
                    cell.invisible = false;
                }
                cell._lmMbTwin = null;
                if (cell._lmOwnProxy) cell._lmOwnProxy = null;
                if (cell._lmMbPhysicalEvidence) cell._lmMbPhysicalEvidence = undefined;
            }
        }
        return;
    }
    /* the hand-overs still easing, after this frame's moveCell (the matching reads packet places) */
    if (_lmMbEase.n) _lmMbEase.on(LM.time);
    /* a copy drawn last frame (it was in LM.cells then and not hidden) is kept drawn before a
     * copy that only came now (_lmMbOutranks) */
    var prevF = _lmMbFrame++;
    _lmMbHideOn = true;
    _lmMbFeed.length = 0;
    _lmMbDrawOnly.length = 0;
    _lmMbUnplaced.length = 0;
    _lmMbTile.length = 0;
    /* last frame's verdicts become _lmMbSrcQ.was (the hysteresis below); the two lists swap, nothing
     * allocated */
    var lowWas = _lmMbSrcQ.was;
    _lmMbSrcQ.was = _lmMbSrcQ.low;
    _lmMbSrcQ.low = lowWas;
    lowWas.length = 0;
    var drawOnly = false, now = Date.now();
    /* the newest whole world update of the main socket and the contributing sources (Date.now
     * clock, as lmSrcStale), and whether the unit in control is one of them */
    var newest = /** @type {number} undefined > 0 is false, as 0 > 0 */ ((LM._lmLastWorldUpdate) as number) > 0 ? /** @type {number} (above 0) */ ((LM._lmLastWorldUpdate) as number) : 0,
        ctl = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) || 0, ctlUnit = false;
    /* the orientation the own cells of an unverified unit showed last frame: a vote, here between
     * two frames (verified in the middle of the hide step, its cells hidden as unverified were
     * neither drawn nor matched in that frame) */
    for (i = 0; _lmMbOwnEv.length && i < sps.length; i++) {
        sp = sps[i];
        if (sp && sp.number > 0 && _lmMbOwnEv[sp.number] >= 0 && typeof sp._lmOwnCellVote === 'function') sp._lmOwnCellVote(_lmMbOwnEv[sp.number]);
    }
    _lmMbOwnEv.length = 0;
    for (i = 0; i < sps.length; i++) {
        var sp = sps[i];
        if (!sp || !(sp.number > 0)) continue;
        if (sp.player !== true) _lmMbTile[sp.number] = true;
        _lmMbSrcGen[sp.number] = sp.connectionGeneration;
        _lmMbXfSet(sp, sp.number);
        if (_lmMbXfPrev[sp.number * 5] === undefined || _lmMbXfChanged(sp.number)) _lmMbXfEp[sp.number] = (_lmMbXfEp[sp.number] || 0) + 1;
        /* a stalled connection (no world update for LM_MB_STALL_MS while its socket is open)
         * feeds nothing: its cells are not drawn, hide no copy of another connection and do not
         * stand for a player's cell under a ghost (they would stay frozen, or draw an eaten
         * cell for good). A unit's own cells stay drawn and steered as before. */
        var stalled = _lmMbStalled(sp, now);
        _lmMbFeed[sp.number] = lmSrcContributes(sp, now);
        if (_lmMbFeed[sp.number] && typeof sp._lmWorldStamp === 'function' && sp._lmWorldStamp() > newest) newest = sp._lmWorldStamp();
        if (sp.number === ctl && sp.player === true) ctlUnit = true;
        /* a multibox unit placed on this map (transformReady: CONFLICTED, steered and followed by
         * the camera while it is checked again) but not feeding: the cells round it are drawn (else
         * the player could be eaten by a cell he does not see) but take no part in the matching;
         * not while it is stalled. A PROVISIONAL unit has no place yet (the camera is not on it):
         * the cells round it are not drawn */
        if (!_lmMbFeed[sp.number] && !stalled && sp.player === true && sp.active !== false && typeof sp.transformReady === 'function' && sp.transformReady()) _lmMbDrawOnly[sp.number] = drawOnly = true;
        else if (!_lmMbFeed[sp.number] && sp.player === true && typeof sp.transformReady === 'function' && !sp.transformReady()) _lmMbUnplaced[sp.number] = true;
    }
    /* the sources behind the newest update (_lmMbSrcQ.low; a source with no stamp, as an older
     * spect.js, never) and the unit in control while in step (_lmMbSrcQ.ctl) */
    var lowAny = false, was = _lmMbSrcQ.was, lowOff = LM_SRC_STALE_MS - _lmMbSrcQ.band;
    if (/** @type {number} as above */ ((LM._lmLastWorldUpdate) as number) > 0 && newest - /** @type {number} */ ((LM._lmLastWorldUpdate) as number) > (was[0] === true ? lowOff : LM_SRC_STALE_MS)) _lmMbSrcQ.low[0] = lowAny = true;
    for (i = 0; i < sps.length; i++) {
        sp = sps[i];
        if (!sp || !(sp.number > 0) || _lmMbFeed[sp.number] !== true || typeof sp._lmWorldStamp !== 'function') continue;
        if (newest - sp._lmWorldStamp() > (was[sp.number] === true ? lowOff : LM_SRC_STALE_MS)) _lmMbSrcQ.low[sp.number] = lowAny = true;
    }
    _lmMbSrcQ.ctl = ctlUnit && _lmMbFeed[ctl] === true && _lmMbSrcQ.low[ctl] !== true ? ctl : 0;
    if (drawOnly) _lmMbDrawOnlyCover(sps, now);
    else _lmMbDoCov.length = 0;
    var vx0 = LM.srvViewMinX, vy0 = LM.srvViewMinY, vx1 = LM.srvViewMaxX, vy1 = LM.srvViewMaxY;
    var mainView = Number.isFinite(vx0) && Number.isFinite(vy0) && Number.isFinite(vx1) && Number.isFinite(vy1);
    /* agar.io sends the main socket every cell in its view: while its updates are fresh, a tile
     * copy well inside that view that matches no copy there is late or stale */
    var mainAll = mainView && !!LM.integrity && lmSrcMainFresh(now);
    if (mainAll) {
        _lmMbView[0] = vx0;
        _lmMbView[1] = vy0;
        _lmMbView[2] = vx1;
        _lmMbView[3] = vy1;
    }
    if (lowAny) _lmMbDrawOnlyCover(sps, now, _lmMbSrcQ.cov, LM_MB_MAINVIEW_EDGE, true);
    else _lmMbSrcQ.cov.length = 0;
    var n = cells.length, maxConn = 0, late = 0;
    /* the search index kept from an earlier frame (_lmMbGridFor): only while it holds exactly the
     * cells it would hold now (held: their count) on their connections; how far they moved from
     * their stored positions and their fastest speed are measured at this time (_lmMbGridKept) */
    var kept = _lmMbGridBuilt, held = 0;
    _lmMbDrift[1] = LM.time;
    _lmMbDrift[2] = 0;
    _lmMbDrift[3] = 0;
    if (_lmMbOrdKey.length < n) {
        _lmMbOrdKey = new Int32Array(n * 2);
        _lmMbOrdIdx = new Int32Array(n * 2);
    }
    var key = _lmMbOrdKey;
    for (i = 0; i < n; i++) {
        key[i] = -1;
        cell = cells[i];
        if (!cell) continue;
        if (cell._lmMbSeenF === prevF && !cell._lmMbPosDup && !cell.invisible) cell._lmMbSticky = _lmMbFrame;
        /* FM-C01: a new piece on the look of another account's player takes its own before it is drawn */
        if (cell._lmMbLookE && cell.accID) _lmMbLookAccount(cell, cell._lmMbSeenF !== prevF);
        cell._lmMbSeenF = _lmMbFrame;
        /* when its colour was first shown (lmMbShareLook keeps the older one) */
        if (!cell._lmMbLookT) cell._lmMbLookT = LM.time || 1;
        /* Capture recently verified single-pair physical association before clearing previous-frame twin links. */
        /* (FM-C04-C: or one with its durable record linked up to the frame before; a record that no
         * longer holds is a refused promotion, counted: FM-C07 T07) */
        if (cell._lmMbPosDup && cell._lmMbTwin && !_lmMbFeeds(cell._lmMbTwin) && _lmMbFeeds(cell)) {
            if (cell._lmMbPhysicalF === prevF || _lmMbPhysicalHeld(cell, cell._lmMbTwin, prevF)) _lmMbLossPairs.push(cell._lmMbTwin, cell);
            else if (cell._lmMbPhysicalEvidence && cell._lmMbPhysicalEvidence.rep === cell._lmMbTwin && window.lmCounters) window.lmCounters.inc('mbTransferRefused');
        }
        if (cell._lmMbPosDup) {
            cell._lmMbPosDup = false;
            cell.invisible = false;
        }
        /* a main copy drawn for an unverified unit's own cell last frame: decided again below */
        if (cell._lmOwnProxy) cell._lmOwnProxy = null;
        if (cell.removed || cell.isFood) continue;
        /* a cell of a connection whose transform is not verified (not its own cell): not drawn
         * this frame (shown again by the next frame's first step) */
        if (!_lmMbFeeds(cell) && !cell.isPlayerCellMulti) {
            /* held behind an eaten copy (lmMultiboxPositionTwin's eat hold): hidden, also as a
             * draw-only cell, and kept linked to it, so the hold goes on once its connection feeds
             * again (it was drawn for the rest of the hold before its own eat came) */
            var eatHeld = _lmMbEatHeld(cell._lmMbTwin, LM, cell);
            /* a unit's draw-only cell where no verified connection sees it: drawn, never
             * searched, hides nothing (not in the search grid, _lmMbTwinDist2 rejects it).
             * Inside the main server view (grown by its radius: the server sends a cell that
             * touches the view) or a verified spectator's fresh view (shrunk a little: at the
             * edge it is drawn twice rather than not at all) that connection draws it. */
            if (typeof cell.spectator === 'number' && _lmMbDrawOnly[cell.spectator] === true && !eatHeld) {
                /* where another connection could see it, it is left to that connection only
                 * once the grid shows a copy there (below): could see is not did see (its
                 * view may reach past the other's, or its unverified place is wrong) */
                if (_lmMbSeenElsewhere(cell, mainView, vx0, vy0, vx1, vy1)) {
                    key[i] = -2;
                    late++;
                }
                continue;
            }
            cell._lmMbPosDup = true;
            cell.invisible = true;
            if (!eatHeld) cell._lmMbTwin = null;
            continue;
        }
        /* a cell a new search index would hold: is the kept one still right for it (_lmMbGridFor)?
         * Its place in LM.cells for equal matches (_lmMbListedFirst) */
        cell._lmMbCI = i;
        held++;
        if (kept && !_lmMbGridKept(cell)) kept = false;
        /* own cells of the main player or a unit are always drawn: no search (an unverified
         * unit's own cell is looked at below) */
        if (cell.invisible || (typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.isPlayerCellMulti : cell.isPlayerCell)) {
            if (typeof cell.spectator === 'number' && cell.spectator > 0 && !cell.invisible && !_lmMbFeeds(cell)) {
                key[i] = -3;
                late++;
            }
            continue;
        }
        var s = typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator | 0 : 0;
        if (s > maxConn) maxConn = s;
        key[i] = s;
    }
    _lmMbGridOkF = kept && held === _lmMbAll.n ? _lmMbFrame : -1;
    _lmMbGridRev = _lmMbPktRev;
    /* rank (_lmMbSrcQ.rank, 0 .. 4M + 3): the order of _lmMbOutranks; one count more for the prefix sums */
    var nb = 4 * maxConn + 5;
    if (_lmMbOrdCnt.length < nb) _lmMbOrdCnt = new Int32Array(nb * 2);
    var cnt = _lmMbOrdCnt, idx = _lmMbOrdIdx;
    cnt.fill(0, 0, nb);
    for (i = 0; i < n; i++) {
        s = key[i];
        if (s < 0) continue;
        s = _lmMbSrcQ.rank(cells[i], s, maxConn);
        key[i] = s;
        cnt[s + 1]++;
    }
    for (i = 1; i < nb; i++) cnt[i] += cnt[i - 1];
    var k = cnt[nb - 1];
    for (i = 0; i < n; i++) if (key[i] >= 0) idx[cnt[key[i]]++] = i;
    for (i = 0; i < k; i++) {
        cell = cells[idx[i]];
        var tw = lmMultiboxPositionTwin(cell);
        if (tw) {
            /* hidden, not dropped: it keeps moving and is shown again as soon as the other
             * copy goes */
            cell._lmMbPosDup = true;
            cell.invisible = true;
            _lmMbNoteHide(tw, cell);
            /* one colour for the copies (the one shown first); not for a copy whose player is
             * not known (_lmMbAmb: it took the colour of another player's cell, and that
             * player's other pieces on its connection were made in it) */
            if (!cell._lmMbAmb) lmMbShareLook(cell, tw);
        } else if (mainAll && typeof cell.spectator === 'number' && _lmMbTile[cell.spectator] === true && _lmMbInMainView(cell)) {
            /* a tile's copy with no match, more than LM_MB_MAINVIEW_EDGE inside the main server
             * view: the main socket has every cell there, so this one is late or stale (a stalled
             * tile's frozen copy of the player's own cell, the size before a split, an eaten own
             * cell whose eat comes later on the tile): not drawn */
            cell._lmMbPosDup = true;
            cell.invisible = true;
            cell._lmMbTwin = null;
        } else if (lowAny && _lmMbSrcQ.low[typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0] === true && _lmMbSrcQ.inCover(cell, mainAll)) {
            /* a copy of a source behind with no match where a source in step sees now
             * (_lmMbSrcQ.inCover): it moved on or is gone there, not drawn */
            cell._lmMbPosDup = true;
            cell.invisible = true;
            cell._lmMbTwin = null;
        }
    }
    if (late) {
        _lmMbGridFor(LM);
        for (i = 0; i < n; i++) {
            if (key[i] !== -2 && key[i] !== -3) continue;
            cell = cells[i];
            /* -2: a draw-only cell where a verified connection could see it, hidden only when one
             * has a copy of it there or at a mirrored place; -3: an unverified unit's own cell,
             * hidden where the main connection has a copy of it at a mirrored place and not at its
             * own (that copy draws it); a PROVISIONAL unit's (not placed, _lmMbUnplaced: its place
             * is a guess, the camera is not on it) also with no main copy at its place; never
             * one a copy hid behind this frame (nothing would draw the cell). The place of the main
             * copy is the unit's orientation (_lmMbOwnEv) */
            var hide;
            if (key[i] === -2) hide = _lmMbVerifiedNear(cell) || _lmMbMirrored(cell, -1);
            else {
                var pl = _lmMbOwnPlaces(cell), sn = typeof cell.spectator === 'number' ? cell.spectator : 0; /* -3: a unit's cell (spectator > 0) */
                hide = !(pl & 1) && (pl > 1 || _lmMbUnplaced[sn] === true) && cell._lmMbHidF !== _lmMbFrame;
                /* the one place of a main copy: 1 own, 2 mirrored on x, 4 on y, 8 on both */
                var ev = pl === 1 ? 0 : pl === 2 ? 1 : pl === 4 ? 2 : pl === 8 ? 3 : -1;
                if (ev >= 0) _lmMbOwnEv[sn] = _lmMbOwnEv[sn] === undefined || _lmMbOwnEv[sn] === ev ? ev : -1;
            }
            if (hide) {
                cell._lmMbPosDup = true;
                cell.invisible = true;
                cell._lmMbTwin = null;
                /* the main copy drawn instead of an unverified unit's own cell (its one mirrored
                 * place): ours for this frame (_lmOwnProxy), and the same physical cell. Only for
                 * an own cell the ownership read accepts (_lmMbOwnLive: a valid owner, its current
                 * socket, an id still its own; one Set lookup): every reader of (_lmOwnProxy ||
                 * cell) (body colour, skin, labels, ring, glow) then gets an owner already checked,
                 * and an old-socket / removed / foreign copy leaves the main copy an enemy */
                var px = key[i] === -3 && _lmMbOwnLive(cell) ? _lmMbOwnHit : null;
                if (px && !px.removed && !px.invisible) {
                    /* A mirrored candidate can be claimed by two unverified own pieces.
                     * Keep the first claim only until all claims are known; a collision leaves
                     * the visible main copy without any borrowed appearance or identity. */
                    if (px._lmOwnProxy) px._lmOwnProxy = null;
                    else if (LM._lmMbProxyCells.indexOf(px) < 0) {
                        LM._lmMbProxyCells.push(px);
                        px._lmOwnProxy = cell;
                    }
                }
            }
        }
        /* Commit only uncontested claims to the existing ring list and canonical identity.
         * A rejected claim never transfers a profile or identity even temporarily. */
        var proxies = LM._lmMbProxyCells, written = 0;
        for (i = 0; i < proxies.length; i++) {
            var proxy = proxies[i], owner = proxy._lmOwnProxy;
            if (!owner) continue;
            if (owner._lmCanonId && !proxy._lmCanonId) proxy._lmCanonId = owner._lmCanonId;
            proxies[written++] = proxy;
        }
        proxies.length = written;
        /* (no cell kept referenced until the next search) */
        _lmMbOwnHit = _lmMbCopyHit = null;
    }
    /* Repair visible same-source canonical collisions before source-loss promotion or removed fades. */
    _lmMbCanonRepair(LM);
    if (_lmMbLossPairs.length) {
        _lmMbGridFor(LM);
        /* (FM-C04-C: the one proven copy of a stalled drawn copy drawn now; two drawn: neither) */
        var lossTo = _lmMbLossTo, _lk, lo, lt;
        for (_lk = 0; _lk < _lmMbLossPairs.length; _lk += 2) {
            lo = _lmMbLossPairs[_lk];
            lt = _lmMbLossPairs[_lk + 1];
            if (!lt.invisible && !lt._lmMbPosDup) lossTo.set(lo, lossTo.has(lo) ? null : lt);
        }
        /* (a refused promotion, also of two drawn successors, is a change of the drawn copy that
         * carried no motion: counted once, FM-C07 T07) */
        for (_lk = 0; _lk < _lmMbLossPairs.length; _lk += 2) {
            lo = _lmMbLossPairs[_lk];
            lt = _lmMbLossPairs[_lk + 1];
            var sel = lossTo.get(lo);
            if (sel === undefined || (sel !== lt && sel !== null)) continue;
            if (sel === null) lossTo.delete(lo);
            if ((sel === null || !_lmMbLossHandoff(lo, lt, prevF, now)) && window.lmCounters) window.lmCounters.inc('mbTransferRefused');
        }
        lossTo.clear();
        _lmMbLossPairs.length = 0;
    }
    if (_lmMbCanonForks.size) _lmMbCanonForks.clear();
    /* a copy that left its connection's view while another connection has the cell (it came
     * into that one's view between two frames, or a frame later, so nothing hid behind the copy
     * that left): its removal fade would be drawn over the live cell */
    if (_lmMbGoneT && LM.time - _lmMbGoneT <= LM_MB_GONE_MS) {
        var gone = LM.removedCells;
        for (i = 0; gone && i < gone.length; i++) {
            var rc = gone[i];
            if (!rc || !rc._lmMbGoneT || !(LM.time - rc._lmMbGoneT <= LM_MB_GONE_MS) || rc.invisible === true) continue;
            _lmMbGridFor(LM);
            if (_lmMbVerifiedNear(rc) || _lmMbResent(rc)) rc.invisible = true;
        }
    }
}
/* per connection number: a spectator or Full Map tile, not a played unit (this frame) */
/** @type {boolean[]} */
var _lmMbTile: boolean[] = [];
var LM_MB_MAINVIEW_EDGE = 100;
/* the main server view of this frame (minX minY maxX maxY, set by the hide step) */
var _lmMbView = new Float64Array(4);
/** is the cell more than LM_MB_MAINVIEW_EDGE inside the main server view (_lmMbView)
 * @param {LmCell} cell
 * @returns {boolean} */
function _lmMbInMainView(cell: LmCell): boolean {
    var e = LM_MB_MAINVIEW_EDGE, x = cell.x, y = cell.y, v = _lmMbView;
    return x > v[0] + e && x < v[2] - e && y > v[1] + e && y < v[3] - e;
}
/* Does the main connection or a verified spectator (_lmMbDoCov) see this cell? */
/** @param {LmCell} cell
 * @param {boolean} mainView vx0 .. vy1 (the main server view) are known
 * @param {number} vx0
 * @param {number} vy0
 * @param {number} vx1
 * @param {number} vy1
 * @returns {boolean} */
function _lmMbSeenElsewhere(cell: LmCell, mainView: boolean, vx0: number, vy0: number, vx1: number, vy1: number): boolean {
    var x = cell.x, y = cell.y, r = cell.size > 0 ? cell.size : 0;
    if (mainView && x > vx0 - r && x < vx1 + r && y > vy0 - r && y < vy1 + r) return true;
    for (var k = 0; k < _lmMbDoCov.length; k += 4) {
        if (x > _lmMbDoCov[k] && y > _lmMbDoCov[k + 1] && x < _lmMbDoCov[k + 2] && y < _lmMbDoCov[k + 3]) return true;
    }
    return false;
}
var _lmMbPosC = { x: 0, y: 0 };
/* the search index of this frame (at most once per hide step; kept from an earlier frame while
 * this hide step found it still holds exactly the cells it would hold (_lmMbGridOkF) at this time
 * with no world packet since, it is at most LM_MB_GRID_MAX_AGE old and no cell is more than
 * LM_MB_GRID_MAX_DRIFT from its stored position; see _lmMbGridTime) */
/** @param {LmConnection} LM
 * @returns {void} */
function _lmMbGridFor(LM: LmConnection): void {
    var t = LM.time;
    if (_lmMbGridTime === _lmMbFrame && _lmMbBuildT === t && _lmMbGridBuilt) return;
    /* the largest distance the check measured (plus rounding) */
    var age = Math.abs(t - _lmMbGridT0), drift = _lmMbDrift[2] * (1 + 1e-9) + 1e-6;
    if (_lmMbGridBuilt && _lmMbGridOkF === _lmMbFrame && _lmMbGridRev === _lmMbPktRev && _lmMbDrift[1] === t && t && _lmMbGridT0 &&
        age <= LM_MB_GRID_MAX_AGE && drift <= LM_MB_GRID_MAX_DRIFT) {
        /* the frame's time for every test; searched with the drift, the fastest speed and the
         * order of a new build also at age 0 (LM.cells was sorted since the build) */
        _lmMbBuildT = t;
        _lmMbStale = true;
        _lmMbDrift[0] = drift;
        _lmMbMaxSpeed[0] = _lmMbDrift[3];
    } else _lmMbBuildGrid();
    _lmMbGridBuilt = true;
    _lmMbGridTime = _lmMbFrame;
}
/* The hide step's check of one cell that a new index would hold (not removed, not food, fed or a
 * unit's own cell): does the kept index hold it on the connection it is on now? Its matching
 * position now (_lmMbDrift[1]) against the stored one and its speed as _lmMbBuildGrid takes them:
 * the largest of each in _lmMbDrift[2] / [3]. */
/** @param {LmCell} c
 * @returns {boolean} */
function _lmMbGridKept(c: LmCell): boolean {
    if (c._lmMbGB !== _lmMbGridId || c._lmMbGO !== !!c.isPlayerCellMulti) return false;
    var s = c._lmMbGS!;
    if (_lmMbGC[s] !== (typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0) || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return false;
    var p = _lmMbPosAt(c, _lmMbDrift[1], _lmMbPos);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    var d = Math.abs(p.x - _lmMbTmpPX[s]), dy = Math.abs(p.y - _lmMbTmpPY[s]), r = _lmMbAll.rank[s];
    /* searched at this position (the buckets stay those of the build) */
    _lmMbAll.px[r] = p.x;
    _lmMbAll.py[r] = p.y;
    r = _lmMbOwn.rank[s];
    if (r >= 0) {
        _lmMbOwn.px[r] = p.x;
        _lmMbOwn.py[r] = p.y;
    }
    if (dy > d) d = dy;
    if (d > _lmMbDrift[2]) _lmMbDrift[2] = d;
    var sp = _lmMbSpeed(c);
    if (c._lmVX === undefined && sp < LM_MB_NEW_SPEED) sp = LM_MB_NEW_SPEED;
    if (sp > _lmMbDrift[3]) _lmMbDrift[3] = sp;
    return true;
}
/* Has a verified connection a copy of this cell (same kind, size and name, in any drawing
 * order, within 1.5 times the twin tolerance: a draw-only unit's offset is known, only its
 * orientation is a guess)? One search of the frame's index. */
/** @param {LmCell} cell
 * @returns {boolean} */
function _lmMbVerifiedNear(cell: LmCell): boolean {
    var radius = _lmMbCellRadius(cell);
    if (!radius || !Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return false;
    var p = _lmMbPosOf(cell, _lmMbPosC);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    _lmMbQ[0] = p.x;
    _lmMbQ[1] = p.y;
    _lmMbQ[2] = 1.5 * _lmMbTwinReach(radius, _lmMbReachSpeed(cell));
    return !!_lmMbNearest(_lmMbAll, cell, -1, typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0, 2, false);
}
/* Has the copy's own connection the cell again under a new id (opcode 18 cleared that connection's
 * world and the server sent every cell again a tick later: the old copies faded over the new ones
 * for 100 ms)? A copy of that connection made since this one went (its time, the packet that made
 * it, not before the removal's frame), of the kind, size and name of it, within 1.5 times the twin
 * tolerance. Two cells of one connection are never matched otherwise (_lmMbTwinTest): a cell of
 * the connection that was there before this copy went is another cell. */
/** @param {LmCell} rc a removed copy
 * @returns {boolean} */
function _lmMbResent(rc: LmCell): boolean {
    var radius = _lmMbCellRadius(rc), idx = _lmMbAll, n = idx.n, mine = typeof rc.spectator === 'number' && rc.spectator > 0 ? rc.spectator : 0;
    if (!radius || !n || !Number.isFinite(rc.x) || !Number.isFinite(rc.y)) return false;
    var p = _lmMbPosOf(rc, _lmMbPosC), px = p.x, py = p.y, nm = _lmMbSrvName(rc);
    if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
    var reach = 1.5 * _lmMbTwinReach(radius, _lmMbReachSpeed(rc));
    /* a kept index (_lmMbNearest): reach its stored positions that much farther, test the ones now */
    var stale = _lmMbStale, wide = stale ? reach + _lmMbDrift[0] : reach, q = _lmMbPosD;
    var cur = stale && _lmMbGridRev === _lmMbPktRev, lim = cur ? reach : wide;
    var gx = Math.floor(px / LM_MB_BUCKET), gy = Math.floor(py / LM_MB_BUCKET), rb = Math.max(1, Math.ceil(wide / LM_MB_BUCKET));
    var keys = idx.keys, list = idx.cells, conns = idx.conns, xs = idx.px, ys = idx.py, lo = 0;
    for (var ox = -rb; ox <= rb; ox++) {
        var base = (gx + ox) * 65536 + gy, k0 = base - rb, k1 = base + rb;
        if (k1 < idx.minKey) continue;
        if (k0 > idx.maxKey) break;
        var a = lo, b = n;
        while (a < b) {
            var m = (a + b) >> 1;
            if (keys[m] < k0) a = m + 1;
            else b = m;
        }
        for (; a < n && keys[a] <= k1; a++) {
            if (conns[a] !== mine || Math.abs(xs[a] - px) > lim || Math.abs(ys[a] - py) > lim) continue;
            var o = /** @type {LmCell} a < n: a cell */ ((list[a]) as LmCell), on = _lmMbSrvName(o), ox2 = xs[a], oy2 = ys[a];
            if (stale && !cur) {
                _lmMbPosOf(o, q);
                ox2 = q.x;
                oy2 = q.y;
                if (Math.abs(ox2 - px) > reach || Math.abs(oy2 - py) > reach) continue;
            }
            if (o === rc || o.removed || o._cellsIdx === -1 || !(o.time >= rc._lmMbGoneT!) || !_lmMbFeeds(o)) continue;
            if (!!o.isVirus !== !!rc.isVirus || !!o.isEjected !== !!rc.isEjected || (nm && on && on !== nm) || _lmMbAccountConflict(rc, o)) continue;
            if (!_lmMbSizeNear(_lmMbCellRadius(o), radius)) continue;
            var tol = 1.5 * _lmMbTwinTol(radius, rc, o), dx = ox2 - px, dy = oy2 - py;
            if (dx * dx + dy * dy <= tol * tol) return true;
        }
        lo = a;
    }
    return false;
}
/* An unverified unit's cell that another connection has not at its place but at a mirrored one
 * (the unit's orientation guessed wrong: mirrored on x, on y or both about the map centre): it
 * is drawn there twice, once at the wrong place. conn 0: an own cell, found on the main
 * connection with the same server name, and not at its own place (there the main copy hides
 * behind it); conn -1: a draw-only cell, found on any verified connection. Up to four searches
 * of the frame's index, only for such cells. */
/** @param {LmCell} cell
 * @param {0 | -1} conn
 * @returns {boolean} */
function _lmMbMirrored(cell: LmCell, conn: 0 | -1): boolean {
    var LM = window.legendmod, nm = _lmMbSrvName(cell), radius = _lmMbCellRadius(cell);
    if ((!nm && conn === 0) || !radius || !LM) return false;
    var x0 = LM.mapMinX, x1 = LM.mapMaxX, y0 = LM.mapMinY, y1 = LM.mapMaxY;
    if (!(x1 > x0) || !(y1 > y0) || !Number.isFinite(x0 + x1 + y0 + y1)) return false;
    var p = _lmMbPosOf(cell, _lmMbPosC), px = p.x, py = p.y;
    if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
    var reach = 1.5 * _lmMbTwinReach(radius, _lmMbSpeed(cell));
    if (conn === 0 && _lmMbCopyAt(cell, nm, radius, px, py, reach, 0)) return false;
    return _lmMbCopyAt(cell, nm, radius, x0 + x1 - px, py, reach, conn) || _lmMbCopyAt(cell, nm, radius, px, y0 + y1 - py, reach, conn) ||
        _lmMbCopyAt(cell, nm, radius, x0 + x1 - px, y0 + y1 - py, reach, conn);
}
/* per connection number: the orientation an unverified unit's own cells showed in the last frame
 * (the mirror of the one place where the main connection has a copy: 0 none, 1 x, 2 y, 3 both; -1
 * cells disagreeing), filled by the hide step, voted (Spect._lmOwnCellVote) by the next one */
/** @type {number[]} */
var _lmMbOwnEv: number[] = [];
/* Where does the main connection have a copy of an unverified unit's own cell (same server name
 * and size, within 1.5 times the twin tolerance)? A mask: 1 at its place, 2 mirrored on x, 4 on y,
 * 8 on both about the map centre; 0 none (or no name). Four searches of the frame's index, only
 * for such cells. */
/** @param {LmCell} cell
 * @returns {number} */
function _lmMbOwnPlaces(cell: LmCell): number {
    _lmMbOwnHit = null;
    var LM = window.legendmod, nm = _lmMbSrvName(cell), radius = _lmMbCellRadius(cell);
    if (!nm || !radius || !LM) return 0;
    var p = _lmMbPosOf(cell, _lmMbPosC), px = p.x, py = p.y;
    if (!Number.isFinite(px) || !Number.isFinite(py)) return 0;
    var reach = 1.5 * _lmMbTwinReach(radius, _lmMbSpeed(cell)), own = _lmMbCopyAt(cell, nm, radius, px, py, reach, 0) ? 1 : 0;
    /* no map border yet: no mirrored place */
    var x0 = LM.mapMinX, x1 = LM.mapMaxX, y0 = LM.mapMinY, y1 = LM.mapMaxY;
    if (!(x1 > x0) || !(y1 > y0) || !Number.isFinite(x0 + x1 + y0 + y1)) return own;
    var mx = x0 + x1 - px, my = y0 + y1 - py, m = 0, hit = null;
    if (_lmMbCopyAt(cell, nm, radius, mx, py, reach, 0)) { m |= 2; hit = _lmMbCopyHit; }
    if (_lmMbCopyAt(cell, nm, radius, px, my, reach, 0)) { hit = m ? null : _lmMbCopyHit; m |= 4; }
    if (_lmMbCopyAt(cell, nm, radius, mx, my, reach, 0)) { hit = m ? null : _lmMbCopyHit; m |= 8; }
    /* the main copy at its one mirrored place (none when at its own place too, or at two) */
    if (!own) _lmMbOwnHit = hit;
    return own | m;
}
/* set by _lmMbOwnPlaces: the main copy of an unverified unit's own cell at its one mirrored place
 * (the copy drawn instead of it), else null; _lmMbCopyHit: the copy _lmMbCopyAt found last */
/** @type {LmCell | null} */
var _lmMbOwnHit: LmCell | null = null, _lmMbCopyHit = /** @type {LmCell | null} */ ((null) as LmCell | null);
/* a cell of the kind and size of cell within 1.5 times the twin tolerance of (px, py): conn 0
 * a main-connection cell (not the main player's own) named nm; conn -1 a verified connection's
 * cell other than cell's own connection's, of the same name when both have one */
/** @param {LmCell} cell
 * @param {string | null} nm
 * @param {number} radius
 * @param {number} px
 * @param {number} py
 * @param {number} reach
 * @param {0 | -1} conn
 * @returns {boolean} */
function _lmMbCopyAt(cell: LmCell, nm: string | null, radius: number, px: number, py: number, reach: number, conn: 0 | -1): boolean {
    var idx = _lmMbAll, n = idx.n, mine = typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0;
    _lmMbCopyHit = null;
    if (!n) return false;
    /* A main copy may lend its appearance only if it is unique at this place.
     * Return presence for calibration even when no unique appearance proxy exists.
     * Passive searches need only presence; keep their fast exit. */
    var stale = _lmMbStale, wide = stale ? reach + _lmMbDrift[0] : reach, q = _lmMbPosD, hit = null;
    var cur = stale && _lmMbGridRev === _lmMbPktRev, lim = cur ? reach : wide;
    var gx = Math.floor(px / LM_MB_BUCKET), gy = Math.floor(py / LM_MB_BUCKET), rb = Math.max(1, Math.ceil(wide / LM_MB_BUCKET));
    var keys = idx.keys, list = idx.cells, conns = idx.conns, xs = idx.px, ys = idx.py, lo = 0;
    for (var ox = -rb; ox <= rb; ox++) {
        var base = (gx + ox) * 65536 + gy, k0 = base - rb, k1 = base + rb;
        if (k1 < idx.minKey) continue;
        if (k0 > idx.maxKey) break;
        var a = lo, b = n;
        while (a < b) {
            var m = (a + b) >> 1;
            if (keys[m] < k0) a = m + 1;
            else b = m;
        }
        for (; a < n && keys[a] <= k1; a++) {
            if ((conn === 0 ? conns[a] !== 0 : conns[a] === mine) || Math.abs(xs[a] - px) > lim || Math.abs(ys[a] - py) > lim) continue;
            var o = /** @type {LmCell} a < n: a cell */ ((list[a]) as LmCell), on = _lmMbSrvName(o), ox2 = xs[a], oy2 = ys[a];
            if (stale && !cur) {
                _lmMbPosOf(o, q);
                ox2 = q.x;
                oy2 = q.y;
                if (Math.abs(ox2 - px) > reach || Math.abs(oy2 - py) > reach) continue;
            }
            if (o.removed || !!o.isVirus !== !!cell.isVirus || !!o.isEjected !== !!cell.isEjected || _lmMbAccountConflict(cell, o)) continue;
            if (conn === 0 ? o.isPlayerCell || on !== nm : !_lmMbFeeds(o) || (nm && on && on !== nm)) continue;
            if (!_lmMbSizeNear(_lmMbCellRadius(o), radius)) continue;
            var tol = 1.5 * _lmMbTwinTol(radius, cell, o), dx = ox2 - px, dy = oy2 - py;
            if (dx * dx + dy * dy <= tol * tol) {
                if (conn === 0) {
                    if (hit && hit !== o) return true;
                    hit = o;
                } else {
                    if (!stale) { _lmMbCopyHit = o; return true; }
                    if (!hit || _lmMbListedFirst(o, hit)) hit = o;
                }
            }
        }
        lo = a;
    }
    if (hit) {
        _lmMbCopyHit = hit;
        return true;
    }
    return false;
}
/* Is tw an eaten copy whose eat hold still runs (its eat animation, or LM_MB_EAT_HOLD_MS after the
 * eat)? The copies hidden behind it show a cell that is gone (lmMultiboxPositionTwin). One test
 * for the twin search, the one to one test (_lmMbNearest) and the hide step's unverified cells. */
/** @param {LmCell | null | undefined} tw
 * @param {LmConnection} LM
 * @returns {boolean} */
function _lmMbEatHeld(tw: LmCell | null | undefined, LM: LmConnection, copy?: LmCell): boolean {
    return !!tw && (!copy || (!copy._lmMbAmb && !_lmMbAccountConflict(copy, tw))) && !!tw.removed && !!tw._lmEaten &&
        ((tw._removedIdx >= 0 && !!LM.removedCells && LM.removedCells[tw._removedIdx] === tw) ||
        LM.time - tw._lmEatenT! < LM_MB_EAT_HOLD_MS);
}
/* #116 B1: the eat hold of a copy ended (_lmMbEatHeld false) while its own passive Full Map tile
 * sent nothing for it since the eat: a candidate for an undeleted cell, noted in the fault ring
 * (lmFmFault 'eat-hold-release') once per copy, victim and their record times. Presentation
 * evidence only (the match behind it is geometric, its clocks are apply times, not server ticks):
 * it hides, removes or keeps nothing. The WeakMap holds nothing alive. */
interface LmFmEatReleaseNote {
    victim: LmCell;
    victimEatAt: number;
    copyGeneration: number | undefined;
    copyUpdateAt: number;
}
var _lmFmEatReleaseNotes: WeakMap<LmCell, LmFmEatReleaseNote> = new WeakMap();
/** @param {LmCell} copy @param {LmCell} victim @param {LmConnection} LM */
function lmFmNoteEatRelease(copy: LmCell, victim: LmCell, LM: LmConnection): void {
    var eatAt = victim._lmEatenT;
    if (copy.removed || !victim.removed || !victim._lmEaten || typeof eatAt !== 'number' || !Number.isFinite(eatAt)) return;
    if (copy._lmMbAmb || _lmMbAccountConflict(copy, victim) || LM.indexedCells[copy.id] !== copy) return;
    var s = copy.spectator;
    if (!(typeof s === 'number' && s > 0) || _lmMbTile[s] !== true || !_lmMbFeeds(copy)) return;
    var seen = copy.updateTime || copy.time || 0;
    /* a record after the eat is newer evidence (a valid record, an id reused, or a wrong match) */
    if (seen > eatAt) return;
    var old = _lmFmEatReleaseNotes.get(copy);
    if (old && old.victim === victim && old.victimEatAt === eatAt && old.copyGeneration === copy._lmGen && old.copyUpdateAt === seen) return;
    _lmFmEatReleaseNotes.set(copy, { victim: victim, victimEatAt: eatAt, copyGeneration: copy._lmGen, copyUpdateAt: seen });
    lmFmFault('eat-hold-release', s, copy._lmGen || 0, copy._lmRawId || 0, LM.time - eatAt, seen, copy.targetSize, victim.targetSize);
}
/* A packet-supported continuation requires a current playing source, not a
 * passive Full Map tile, old socket, or a connection still calibrating. */
function _lmMbMotionSourceCurrent(c: LmCell): boolean {
    var LM = window.legendmod;
    if (!LM) return false;
    if (!(typeof c.spectator === 'number' && c.spectator > 0)) return !!(LM.play && LM.socket && LM.socket.readyState === 1 && c._lmGen === LM._connectSeq);
    var sps = window.spects;
    for (var i = 0; sps && i < sps.length; i++) {
        var sp = sps[i];
        if (!sp || sp.number !== c.spectator) continue;
        return !!(sp.player && sp.active === true && sp.integrity && sp.socket && sp.socket.readyState === 1 &&
            c._lmGen === sp.connectionGeneration && lmMbUnitValid(sp) && typeof sp._lmFeedOk === 'function' && sp._lmFeedOk());
    }
    return false;
}
/* #95: frame-time extrapolation of two recent velocity samples may disagree
 * although the established own-cell pair agrees at the latest packet time.
 * Only continue an existing link between two current playing sources. Never
 * discover a match this way, extend a static offset, or change ordinary reach. */
function _lmMbKeepOwnMotion(cell: LmCell, own: LmCell, radius: number): boolean {
    var LM = window.legendmod;
    if (!LM || !LM.integrity || LM.serverType !== 'agario' || !LM.socket || LM.socket.readyState !== 1 ||
        !cell._lmMbTwin || cell._lmMbTwin !== own || cell._lmMbAmb || own.removed || own.invisible ||
        !(_lmMbFeeds(cell) && _lmMbFeeds(own))) return false;
    var mine = typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0, theirs = typeof own.spectator === 'number' && own.spectator > 0 ? own.spectator : 0;
    if (mine === theirs || !_lmMbMotionSourceCurrent(cell) || !_lmMbMotionSourceCurrent(own) ||
        LM.indexedCells[cell.id] !== cell || LM.indexedCells[own.id] !== own) return false;
    if (theirs ? !_lmMbOwnLive(own) : (!own.isPlayerCell || !(LM._playerCellIDSet ? LM._playerCellIDSet.has(own.id) : LM.playerCellIDs && LM.playerCellIDs.indexOf(own.id) !== -1))) return false;
    if (!cell._lmSrvName || cell._lmSrvName !== own._lmSrvName ||
        !_lmMbSameCell(cell, own)) return false;
    var t1 = cell.updateTime, t2 = own.updateTime, now = _lmMbBuildT;
    if (!(t1 !== undefined && t2 !== undefined && t1 > 0 && t2 > 0 && t1 !== t2 && now >= t1 && now >= t2 && now - Math.min(t1, t2) <= LM_MB_SIZE_LAG_MS) ||
        cell._lmVelocityAt !== t1 || own._lmVelocityAt !== t2 ||
        !Number.isFinite(cell._lmVX) || !Number.isFinite(cell._lmVY) || !Number.isFinite(own._lmVX) || !Number.isFinite(own._lmVY) ||
        !(_lmMbSpeed(cell) + _lmMbSpeed(own) > 0) ||
        !(_lmMbSizeNear(cell.startSize, radius) && _lmMbSizeNear(own.startSize, _lmMbCellRadius(own)))) return false;
    var p = _lmMbPosOf(cell, _lmMbPos), q = _lmMbPosOf(own, _lmMbPosB), ax = p.x, ay = p.y, bx = q.x, by = q.y;
    var dx = ax - bx, dy = ay - by, d2 = dx * dx + dy * dy, tol = _lmMbTwinTol(radius, cell, own);
    if (!(d2 <= 4 * tol * tol) || !_lmMbTwinTest(cell, own, false, false, radius, Math.max(t1, t2))) return false;
    /* Both directions must be free of other compatible current observations.
     * The existing index and comparator handle this; no persistent registry. */
    var reach = Math.sqrt(d2) + 1.5 * _lmMbTwinReach(radius, _lmMbReachSpeed(cell));
    _lmMbQ[0] = ax; _lmMbQ[1] = ay; _lmMbQ[2] = reach;
    if (_lmMbNearest(_lmMbAll, cell, theirs, -1, 2, false, own)) return false;
    _lmMbQ[0] = bx; _lmMbQ[1] = by; _lmMbQ[2] = reach;
    if (_lmMbNearest(_lmMbAll, own, mine, -1, 2, true, cell)) return false;
    _lmMbD2[0] = d2;
    return true;
}
/** the copy drawn instead of this cell this frame (null: this one is drawn; see the comment at the top)
 * @param {LmCell | null | undefined} cell
 * @returns {LmCell | null} */
function lmMultiboxPositionTwin(cell: LmCell | null | undefined): LmCell | null {
    var LM = window.legendmod;
    if (!cell || cell.removed || cell.isFood || !LM || !window.spects || !window.spects.length) return null;
    /* own cells of the main player or a unit are always drawn */
    if (typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.isPlayerCellMulti : cell.isPlayerCell) return null;
    if (!Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return null;
    var radius = _lmMbCellRadius(cell);
    if (!radius) return null;
    _lmMbGridFor(LM);
    var mine = typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0;
    var best = null;
    /* the copy it hid behind was eaten (removeCell(true)): this copy shows a cell that is gone
     * until its own connection's eat comes (up to about 120 ms later), so it stays hidden while
     * the eat animation runs and for LM_MB_EAT_HOLD_MS after the eat (the animation alone is
     * 80 ms: it was drawn again after it and played a second eat animation); shown again after
     * that if no eat comes */
    var _mbEatenTw = cell._lmMbTwin;
    /* it hid behind a copy that left its view (not eaten) since the last hide step and handed the
     * cell to the copy shown in its place (removeCell, _lmMbHandTo), which was eaten in the same
     * ticks: held behind that eat too (it was drawn over the eat animation and played a second
     * one). One level, as removeCell resolves the hand-over. */
    if (!cell._lmMbAmb && _mbEatenTw && _mbEatenTw.removed && !_mbEatenTw._lmEaten &&
        _mbEatenTw._lmMbHandProven === true && _lmMbFrame - _mbEatenTw._lmMbHandF! <= 1 &&
        _mbEatenTw._lmMbHandTo && _mbEatenTw._lmMbHandTo._lmEaten &&
        !_lmMbAccountConflict(cell, _mbEatenTw._lmMbHandTo)) _mbEatenTw = cell._lmMbTwin = _mbEatenTw._lmMbHandTo;
    if (_mbEatenTw && _lmMbEatHeld(_mbEatenTw, LM, cell)) return _mbEatenTw;
    /* #116 B1: the hold over, a passive tile's copy not updated since that eat may be drawn again
     * (a candidate only: the matching below can still hide it); noted once in the fault ring */
    if (_mbEatenTw && _mbEatenTw.removed && _mbEatenTw._lmEaten) lmFmNoteEatRelease(cell, _mbEatenTw, LM);
    /* Preserve prior representative for rematch canonical-alias checks; also invalidate any prior frame proof on edge change. */
    var previousTwin = cell._lmMbTwin;
    /* the copy it hid behind last frame, while it is still a match (no search; 1.5 times the
     * tolerance) */
    var bd = -1;
    /* not for a copy whose player was not known (searched again, so it is one to one once the
     * two players' cells are apart) */
    if (cell._lmMbTwin && !cell._lmMbAmb && (_lmMbTwinTest(cell, cell._lmMbTwin, false, true, radius) ||
        _lmMbKeepOwnMotion(cell, cell._lmMbTwin, radius))) {
        best = cell._lmMbTwin;
        bd = _lmMbD2[0];
    }
    cell._lmMbTwin = null;
    var amb = false;
    if (!best) {
        var p = _lmMbPosOf(cell, _lmMbPosC);
        /* main-connection cell: only units' own cells can match (see _lmMbOwn), unless the
         * controlled unit's copies or, with the main socket behind, any in step come first */
        _lmMbQ[0] = p.x;
        _lmMbQ[1] = p.y;
        _lmMbQ[2] = _lmMbTwinReach(radius, _lmMbReachSpeed(cell));
        best = _lmMbNearest(mine || _lmMbSrcQ.ctl || _lmMbSrcQ.low[0] === true ? _lmMbAll : _lmMbOwn, cell, -1, mine, false, false);
        bd = _lmMbD2[1];
        amb = _lmMbAmbig && !!_lmMbSrvName(cell);
    }
    cell._lmMbAmb = amb;
    if (!best) {
        if (previousTwin && _lmMbFeeds(previousTwin)) _lmMbPhysicalDrop(cell);
        return null;
    }
    /* Own cells of two players of one nick, stacked (within the tolerance of both): this copy is
     * one of them, but which is not known. It hides behind the nearest without the one to one
     * test (each copy of one connection took the same own cell, and the other copy stayed drawn:
     * the cell drawn twice) and takes no colour from it (lmMbShareLook). */
    if (amb) {
        _lmMbPhysicalDrop(cell);
        cell._lmMbTwin = best;
        return best;
    }
    /* one to one: hidden only if this is the nearest cell of its connection to that copy
     * (only cells nearer to it than this one can be, so the search reaches no farther). bd: the
     * pair's squared distance as the test in any order gives it (the kept test or the search's:
     * the same position and tolerance, and the order checks only take matches away) */
    var bp = _lmMbPosOf(best, _lmMbPosC);
    _lmMbQ[0] = bp.x;
    _lmMbQ[1] = bp.y;
    _lmMbQ[2] = Math.sqrt(bd > 0 ? bd : 0) + 1e-6;
    /* (PERF-04b: no other copy of its connection there, so the search finds this one or none and
     * both keep the verdict; it is made only when another one is there) */
    var nearest = _lmMbNearest(_lmMbAll, best, mine, -1, true, true, undefined, null, false, cell) && _lmMbNearest(_lmMbAll, best, mine, -1, true, true);
    if (nearest && nearest !== cell) {
        if (previousTwin) _lmMbPhysicalDrop(cell);
        return null;
    }
    _lmMbDetachRematch(cell, previousTwin, best, LM);
    if (previousTwin && best !== previousTwin) _lmMbPhysicalDrop(cell);
    cell._lmMbTwin = best;
    return best;
}

window._lmCore_mb_twins = true;
