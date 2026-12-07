// @ts-check
/* anchors.js — the food anchor index of the Spect calibration (LM_ANCHOR_*, lmAnchorGrid, lmAnchorPut,
 * lmAnchorResiduals, lmAnchorLive), the robust offset of its residuals (lmMedian, lmRobustOffset) and
 * the shared reference food it is checked against (_lmFoodRef, lmFoodReference, lmFoodRefInvalidate),
 * moved unchanged from LMexpress/engine/spect.js (#80). play.html and LMexpress.html load it right
 * before spect.js. Its functions read the connections (window.spects) and the main client only when
 * they are called, never while this file loads.
 */

/* Food anchors: a spatial index (32-unit buckets: a 24-unit search reads 3 x 3) of
 * stationary food in world coordinates. A bucket is only an index: two pellets in one
 * bucket stay two pellets. One record per pellet as one source saw it (main: 0); the
 * copies of one pellet from other sources (same size +-1, within LM_ANCHOR_COPY per axis)
 * are one entity, two pellets of one source never are. Flat arrays reused between
 * rebuilds (no object per pellet): bucket chains hashed into LM_ANCHOR_SLOTS heads (a
 * record keeps its bucket, so a hash collision is skipped), an entity is the index of its
 * first record with its records chained (entNext). */
var LM_ANCHOR_CELL = 32;
/* anchors kept per connection (the newest; see Spect._lmAnchorPush) */
var LM_ANCHOR_MAX = 384;
/* copies of one pellet: integer positions and per-axis scales (live max 1.8 apart) */
var LM_ANCHOR_COPY = 4;
var LM_ANCHOR_SLOTS = 16384;
/** @param {number} gx @param {number} gy @returns {number} */
function lmAnchorSlot(gx: number, gy: number): number { return (Math.imul(gx, 73856093) ^ Math.imul(gy, 19349663)) & (LM_ANCHOR_SLOTS - 1); }
/** @returns {LmAnchorGrid} */
function lmAnchorGrid(): LmAnchorGrid {
    var g = /** @type {LmAnchorGrid} its typed arrays are made by lmAnchorGrow below */ (({ n: 0, cap: 0, q: 0, head: new Int32Array(LM_ANCHOR_SLOTS).fill(-1), pick: new Int32Array(128), a: /** @type {(LmFoodAnchor | null)[]} */ (([]) as (LmFoodAnchor | null)[]), u: /** @type {(Spect | null)[]} */ (([]) as (Spect | null)[]), f: /** @type {(LmCell | null)[]} */ (([]) as (LmCell | null)[]) }) as LmAnchorGrid);
    lmAnchorGrow(g, 1024);
    return g;
}
/** @param {LmAnchorGrid} g @param {number} cap */
function lmAnchorGrow(g: LmAnchorGrid, cap: number) {
    var /** @type {LmAnchorGridF[]} */ F: LmAnchorGridF[] = ['x', 'y', 'size', 'gen'], /** @type {LmAnchorGridI[]} */ I: LmAnchorGridI[] = ['next', 'gx', 'gy', 'src', 'ent', 'entNext', 'claimQ', 'claimN'], k, v;
    for (k = 0; k < F.length; k++) { v = new Float64Array(cap); if (g[F[k]]) v.set(g[F[k]]); g[F[k]] = v; }
    for (k = 0; k < I.length; k++) { v = new Int32Array(cap); if (g[I[k]]) v.set(g[I[k]]); g[I[k]] = v; }
    g.cap = cap;
}
/** @param {LmAnchorGrid} g */
/* empty for a rebuild: the arrays stay, the pellets and anchors are let go */
function lmAnchorReset(g: LmAnchorGrid) {
    g.head.fill(-1);
    for (var i = 0; i < g.n; i++) { g.a[i] = null; g.u[i] = null; g.f[i] = null; }
    g.n = 0;
}
/** @param {LmAnchorGrid} grid @param {number} x @param {number} y @param {number} size
 * @param {number} src the connection number (0: main) @param {LmFoodAnchor | null} a @param {Spect | null} u
 * @param {LmCell | null} [f] */
/* one record: a = the anchor and u = the connection (another connection's pellet), f = the main food cell
 * (gen: its object's pool count, lmPelletPut: a pellet made new on that object later is not this one) */
function lmAnchorPut(grid: LmAnchorGrid, x: number, y: number, size: number, src: number, a: LmFoodAnchor | null, u: Spect | null, f?: LmCell | null) {
    if (grid.n === grid.cap) lmAnchorGrow(grid, grid.cap * 2);
    var gx = Math.floor(x / LM_ANCHOR_CELL), gy = Math.floor(y / LM_ANCHOR_CELL), ent = -1;
    for (var ix = gx - 1; ix <= gx + 1 && ent < 0; ix++) {
        for (var iy = gy - 1; iy <= gy + 1 && ent < 0; iy++) {
            for (var j = grid.head[lmAnchorSlot(ix, iy)]; j >= 0; j = grid.next[j]) {
                /* measured against the entity's first record, not any member: copies a few units
                 * apart chained one entity through each other (15 units wide with 6 sources), and
                 * two real pellets became one */
                if (grid.gx[j] !== ix || grid.gy[j] !== iy || grid.ent[j] !== j || Math.abs(grid.size[j] - size) > 1 ||
                    Math.abs(grid.x[j] - x) > LM_ANCHOR_COPY || Math.abs(grid.y[j] - y) > LM_ANCHOR_COPY) continue;
                /* a source is in an entity at most once */
                var e = grid.ent[j], k = e;
                while (k >= 0 && grid.src[k] !== src) k = grid.entNext[k];
                if (k < 0) { ent = e; break; }
            }
        }
    }
    var i = grid.n++, h = lmAnchorSlot(gx, gy);
    grid.x[i] = x; grid.y[i] = y; grid.size[i] = size; grid.src[i] = src; grid.gx[i] = gx; grid.gy[i] = gy;
    grid.a[i] = a || null; grid.u[i] = u || null; grid.f[i] = f || null; grid.gen[i] = a ? a.generation : f ? f._lmPoolN || 0 : 0;
    grid.claimQ[i] = 0;
    if (ent < 0) { grid.ent[i] = i; grid.entNext[i] = -1; } else { grid.ent[i] = ent; grid.entNext[i] = grid.entNext[ent]; grid.entNext[ent] = i; }
    grid.next[i] = grid.head[h];
    grid.head[h] = i;
}
/** @param {LmAnchorGrid} grid @param {number} i @returns {boolean} */
/* a record counts while its pellet is there: checked at use, the reference is cached (a main pellet:
 * not removed and not removed since, even when its object came back as a pellet from the pool) */
function lmAnchorRecLive(grid: LmAnchorGrid, i: number): boolean {
    var f = grid.f[i];
    if (f) return !f.removed && (f._lmPoolN || 0) === grid.gen[i];
    var a = grid.a[i];
    return !a || lmAnchorLive(a, grid.gen[i]);
}
/** @param {LmAnchorGrid} grid @param {LmAnchorObs[]} obs @param {number} R @param {number} skipSrc
 * @param {boolean | undefined} needD @returns {LmAnchorResidual[]} */
/*
 * Residuals (reference - observation) of observed food (world, {x, y, size}) against the
 * reference: per observation the live reference records of the same size (+-1) within R
 * from another connection (needD: only the main food and connections whose d is verified);
 * all of one entity: a candidate match, more than one entity: ambiguous, skipped. An entity
 * claimed by two observations is skipped for both (one-to-one, whatever their order).
 */
function lmAnchorResiduals(grid: LmAnchorGrid, obs: LmAnchorObs[], R: number, skipSrc: number, needD: boolean | undefined): LmAnchorResidual[] {
    var /** @type {LmAnchorResidual[]} */ out: LmAnchorResidual[] = [], R2 = R * R, reach = Math.ceil(R / LM_ANCHOR_CELL), q = ++grid.q;
    var X = grid.x, Y = grid.y, S = grid.size, GX = grid.gx, GY = grid.gy, SRC = grid.src, ENT = grid.ent, NX = grid.next, U = grid.u;
    var pick = grid.pick.length >= obs.length ? grid.pick : (grid.pick = new Int32Array(obs.length));
    for (var i = 0; i < obs.length; i++) {
        var o = obs[i], gx = Math.floor(o.x / LM_ANCHOR_CELL), gy = Math.floor(o.y / LM_ANCHOR_CELL);
        var best = -1, bestD = Infinity, amb = false;
        for (var ix = gx - reach; ix <= gx + reach; ix++) {
            for (var iy = gy - reach; iy <= gy + reach; iy++) {
                for (var j = grid.head[lmAnchorSlot(ix, iy)]; j >= 0; j = NX[j]) {
                    if (GX[j] !== ix || GY[j] !== iy || SRC[j] === skipSrc || Math.abs(S[j] - o.size) > 1) continue;
                    var dx = X[j] - o.x, dy = Y[j] - o.y, dd = dx * dx + dy * dy;
                    if (dd > R2 || !lmAnchorRecLive(grid, j) || (needD && U[j] && !/** @type {Spect} tested just before */ ((U[j]) as Spect).foodCalibrated)) continue;
                    if (best >= 0 && ENT[j] !== ENT[best]) amb = true;
                    if (dd < bestD) { best = j; bestD = dd; }
                }
            }
        }
        pick[i] = amb ? -1 : best;
        if (pick[i] >= 0) {
            var e = ENT[best];
            if (grid.claimQ[e] !== q) { grid.claimQ[e] = q; grid.claimN[e] = 0; }
            grid.claimN[e]++;
        }
    }
    for (var m = 0; m < obs.length; m++) {
        var p = pick[m];
        if (p >= 0 && grid.claimN[ENT[p]] === 1) out.push([X[p] - obs[m].x, Y[p] - obs[m].y, m]);
    }
    return out;
}
/** @param {number[]} a @returns {number} */
function lmMedian(a: number[]): number {
    if (!a.length) return 0;
    var s = a.slice().sort(function (p, q) { return p - q; }), h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
/** @param {LmAnchorResidual[]} res @returns {LmRobustOffset} */
/* median residual, the matches within 2 units of it (inliers) and their p95 distance */
function lmRobustOffset(res: LmAnchorResidual[]): LmRobustOffset {
    var mx = lmMedian(res.map(function (r) { return r[0]; })), my = lmMedian(res.map(function (r) { return r[1]; }));
    var dev = [], all = [], rest = [];
    for (var i = 0; i < res.length; i++) {
        var e = Math.max(Math.abs(res[i][0] - mx), Math.abs(res[i][1] - my));
        all.push(e);
        if (e <= 2) dev.push(e); else rest.push(res[i]);
    }
    /** @param {number[]} a @returns {number} */
    var q95 = function (a: number[]): number { a.sort(function (p, q) { return p - q; }); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * 0.95))] : Infinity; };
    var alt = 0;
    if (rest.length) {
        var ax = lmMedian(rest.map(function (r) { return r[0]; })), ay = lmMedian(rest.map(function (r) { return r[1]; }));
        for (var k = 0; k < rest.length; k++) if (Math.max(Math.abs(rest[k][0] - ax), Math.abs(rest[k][1] - ay)) <= 2) alt++;
    }
    return { n: res.length, inl: dev.length, mx: mx, my: my, p95: q95(dev), p95All: q95(all), alt: alt };
}
/** @param {LmFoodAnchor | null | undefined} a @param {number} gen @returns {boolean} */
/*
 * A food anchor: one pellet as one connection saw it, for the orientation and residual
 * checks: { sourceId, generation, rawId, rawX, rawY, size, observedAt, alive, cell }.
 * Alive until the pellet is eaten or leaves that connection's view (its cell is removed)
 * or the connection closes or opens a new socket; a dead anchor is never evidence.
 */
function lmAnchorLive(a: LmFoodAnchor | null | undefined, gen: number): boolean {
    if (!a || !a.alive) return false;
    if (a.generation !== gen || (a.cell && (a.cell.removed || a.cell._lmGen !== a.generation))) {
        a.alive = false;
        a.cell = null;
        return false;
    }
    return true;
}
/** @type {LmFoodRef} */
/*
 * Reference food for every connection's check, rebuilt at most once a second: the main
 * connection's food (its frame -> world) and the live anchors of the connections whose
 * orientation is verified (their raw -> world). Rebuilt at once when a transform it was
 * built with changes (the main border; a verified connection's socket, orientation, d or
 * k) and after a connection closes (lmFoodRefInvalidate).
 */
var _lmFoodRef: LmFoodRef = { t: -Infinity, grid: null, sig: [], sigN: -1, cur: [] };
function lmFoodRefInvalidate() {
    /* rebuilt on its next use (in place: a check holding it sees the new one) */
    _lmFoodRef.t = -Infinity;
    _lmFoodRef.sigN = -1;
}
/** @param {number[]} out @returns {number} */
/* the transforms the reference is built with, as numbers into out; their count */
function lmFoodRefSig(out: number[]): number {
    var n = 0;
    out[n++] = lmMainCentre(0); out[n++] = lmMainCentre(1); out[n++] = lmMainScale(0); out[n++] = lmMainScale(1);
    var sp = window.spects || [];
    for (var s = 0; s < sp.length; s++) {
        var u = sp[s];
        if (!u || u._lmOri !== 'VERIFIED' || !u.mapOffsetFixed || u._lmSameFrame) continue;
        out[n++] = u.number; out[n++] = u.connectionGeneration; out[n++] = u.mapOffsetX; out[n++] = u.mapOffsetY;
        out[n++] = u.fixX; out[n++] = u.fixY; out[n++] = u.fix3x; out[n++] = u.fix3y; out[n++] = u._lmKX; out[n++] = u._lmKY;
    }
    return n;
}
/** @param {number} now @returns {LmFoodRefBuilt} */
function lmFoodReference(now: number): LmFoodRefBuilt {
    /* fresh: the same transforms, built less than 1 s before now (a clock gone back is not fresh) */
    var R = _lmFoodRef, n = lmFoodRefSig(R.cur), age = now - R.t, same = !!R.grid && n === R.sigN && age >= 0 && age < 1000;
    for (var q = 0; same && q < n; q++) same = R.cur[q] === R.sig[q] || (R.cur[q] !== R.cur[q] && R.sig[q] !== R.sig[q]);
    if (same) return /** @type {LmFoodRefBuilt} same: its grid is there */ ((R) as LmFoodRefBuilt);
    var grid = R.grid || (R.grid = lmAnchorGrid()), lm = window.legendmod, food = lm.food || [];
    lmAnchorReset(grid);
    var cmx = lmMainCentre(0), cmy = lmMainCentre(1), mkx = lmMainScale(0), mky = lmMainScale(1);
    for (var i = 0; i < food.length; i++) {
        var f = food[i];
        if (!f || f.spectator || f.removed) continue;
        /* its raw position (an older core: the drawn target, Rotate Map undone) */
        var x = Number.isFinite(f._lmRawX) ? f._lmRawX! : lmDisplayFlip(Number.isFinite(f.targetX) ? f.targetX : f.x, 0);
        var y = Number.isFinite(f._lmRawY) ? f._lmRawY! : lmDisplayFlip(Number.isFinite(f.targetY) ? f.targetY : f.y, 1);
        var size = Number.isFinite(f.targetSize) ? f.targetSize : f.size;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        lmAnchorPut(grid, (x - cmx) * mkx, (y - cmy) * mky, size, 0, null, null, f);
    }
    var sp = window.spects || [];
    for (var s = 0; s < sp.length; s++) {
        var u = sp[s];
        if (!u || !u._lmAnchors || u._lmOri !== 'VERIFIED' || !u.mapOffsetFixed || u._lmSameFrame) continue;
        for (var a = 0; a < u._lmAnchors.length; a++) {
            var o = u._lmAnchors[a];
            if (lmAnchorLive(o, u.connectionGeneration)) lmAnchorPut(grid, u.rawToWorldX(o.rawX), u.rawToWorldY(o.rawY), o.size, u.number, o, u);
        }
    }
    R.t = now;
    var t = R.sig;
    R.sig = R.cur;
    R.cur = t;
    R.sigN = n;
    return /** @type {LmFoodRefBuilt} built above */ ((R) as LmFoodRefBuilt);
}
