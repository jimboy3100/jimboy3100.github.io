// @ts-check
//SPECS v4.8 WORKS UNTIL HERE

/** @param {Spect} spect @returns {ProfileId | -1} */
/* The profile a unit plays: the one of its player slot (lmMbProfileIdx, ogario.v4.js: P2 is
 * application.mbSlots[1] ...). An older core: by its number, as before. */
function lmUnitProfileIdx(spect: Spect): ProfileId | -1 {
    if (typeof lmMbProfileIdx === 'function') return lmMbProfileIdx(spect);
    if (!(application.mbSlots && spect && spect.number < application.mbSlots.length)) return application.selectedOldProfile;
    /* an older core without lmMbProfileIdx: its slot as before; an empty one (null) is -1, unassigned */
    var slot = application.mbSlots[spect.number];
    return slot == null ? -1 : slot;
}

/** @param {Spect} spect */
function loadMultiCellSkin(spect: Spect) {
    var prof = profiles[lmUnitProfileIdx(spect)];
    if (prof && prof.nick && prof.skinURL) {
        lmPreloadUnitSkin(prof.skinURL);
    }
}

/** @param {string} url */
/*
 * A unit's profile skin is carried by its own cells (cell.skin = the URL), so it is
 * only loaded here. It used to be stored under the profile's nick, which is often
 * the main player's nick too: the main player and the unit then kept swapping skins.
 */
function lmPreloadUnitSkin(url: string) {
    if (!url || typeof application === 'undefined' || !application || !application.loadSkin) return;
    var clean = application.checkSkinURL ? application.checkSkinURL(url) : url;
    if (clean && application.customSkinsCache && !application.customSkinsCache.hasOwnProperty(clean)) {
        application.loadSkin(application.customSkinsCache, clean);
    }
}

if (typeof window.spects === "undefined" || !window.spects) {
    window.spects = [];
}
var spects = window.spects;

/** @type {LmSpectIdx} */
/* The core's indexed-list helpers (lmCellIdx, ogario.v4.js). A cached older core
 * without them gets the plain array operations it was written for. */
var _lmIdxPlain: LmSpectIdx = {
    push: function (a, c) { a.push(c); },
    of: function (a, c) { return a.indexOf(c); },
    remove: function (a, c) { var i = a.indexOf(c); if (i !== -1) a.splice(i, 1); return i !== -1; },
    filter: function (a, p, keep) { return a.filter(keep); }
};
/** @returns {LmSpectIdx} */
function lmSpectIdx(): LmSpectIdx { return window.lmCellIdx || _lmIdxPlain; }

/** @param {string} msg */
/* A routine protocol note (an opcode that came: '[SPECT] case 102'): written only with the debug
 * switch on (defaultmapsettings.debug, the top bar debug button, as the debug viewports), not for
 * every packet of every connection. Errors and connection failures are logged as before. */
function lmSpectTrace(msg: string) {
    if (typeof defaultmapsettings !== 'undefined' && defaultmapsettings && /** @type {LmDebugSettings} the debug switch is no schema setting */ ((defaultmapsettings) as LmDebugSettings).debug) console.log(msg);
}

/* removed pellets a connection keeps for its next pellets (Spect._lmFoodRelease) */
var LM_SPECT_FOOD_POOL = 256;

/* Socket generations of every spect.js connection come from one counter: a new Spect that
 * reuses a number (Full Map off / on, a removed unit) started at 1 again, so (number,
 * generation) repeated and the old object's cells, anchors and colours passed as its own.
 * Always above the connection's previous one. */
var _lmSpectGenSeq = 0;
/** @param {Spect | null | undefined} sp @returns {ConnectionGeneration} */
function lmSpectNextGen(sp: Spect | null | undefined): ConnectionGeneration {
    _lmSpectGenSeq = Math.max(_lmSpectGenSeq, (sp && sp.connectionGeneration) || 0) + 1;
    return /** @type {ConnectionGeneration} the counter's new value */ ((_lmSpectGenSeq) as ConnectionGeneration);
}

/*
 * ═══ Coordinates: one transform per connection ═══
 *
 * Every agar.io connection has its own raw frame: its own offset, per axis possibly a
 * mirror of the main connection's, and per axis its own scale (live captures: full
 * borders 14073..14211 wide and 14072..14199 high; the same pellet sits at the same
 * fraction of each connection's border to ~1 unit; sizes are not scaled). All of them
 * share one world frame (map centre = 0, the main connection's orientation, the full map
 * LM_WORLD_SIZE wide and high, edge to edge):
 *
 *     world = s * k * (raw - C) + d          raw = C + s * (world - d) / k
 *
 * C = exact centre of the connection's full-map border (opcode 64; spect.mapOffsetX = -C),
 * k = LM_WORLD_SIZE / that border's width (height for y; spect._lmKX/_lmKY; 1 on private
 * servers and Expanding Land), s = +1 / -1 per axis (spect.fixX/fixY), d = residual
 * verified on shared food (spect.fix3x/fix3y; with C and k exact it stays 0 and the food
 * check only verifies it). Only the full border counts: agar.io sends it twice at the
 * handshake, then view-rect borders (~4250 x 2560) to playing connections, which never
 * set C or k. The main client keeps its cells in its own raw frame (main frame =
 * C_main + world / k_main, LM._lmBorderCX/CY/KX/KY) and Rotate Map is a separate display
 * flip on top (LM.translateX/Y),
 * so raw and world values are never flipped, rounded or snapped. Every incoming
 * coordinate (cells, food, top players, view) goes through rawToWorld and every outgoing
 * one (mouse, multibox movement, spectator targets) through worldToRaw, rounded to the
 * integer the server reads only when it is sent.
 */
var LM_WORLD_SIZE = 14142.135623730952;
/** raw -> world on one axis (the contract above)
 * @param {number} raw @param {number} c @param {number} s @param {number} d @param {number} k @returns {number} */
function lmRawToWorld(raw: number, c: number, s: number, d: number, k: number): number { return s * k * (raw - c) + d; }
/** world -> raw on one axis
 * @param {number} world @param {number} c @param {number} s @param {number} d @param {number} k @returns {number} */
function lmWorldToRaw(world: number, c: number, s: number, d: number, k: number): number { return c + s * (world - d) / k; }
/** @param {number} axis 0: x, 1: y @returns {number} */
/* the main connection's border centre (its raw frame); an older core: its mapOffsetX */
function lmMainCentre(axis: number): number {
    var lm = window.legendmod;
    if (lm.isLegendWorld || lm.serverType === 'expandingland') {
        var lo = axis ? lm.mapMinY : lm.mapMinX, hi = axis ? lm.mapMaxY : lm.mapMaxX;
        if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) return (lo + hi) / 2;
    }
    var c = axis ? lm._lmBorderCY : lm._lmBorderCX;
    return Number.isFinite(c) ? c : -(axis ? lm.mapOffsetY : lm.mapOffsetX);
}
/** @param {number} axis 0: x, 1: y @returns {number} */
/* the main connection's scale k (world units per raw unit); 1 when unknown (older core, private) */
function lmMainScale(axis: number): number {
    var lm = window.legendmod;
    if (lm.isLegendWorld || lm.serverType === 'expandingland') return 1;
    var k = axis ? lm._lmBorderKY : lm._lmBorderKX;
    return Number.isFinite(k) && k > 0 ? k : 1;
}
/** @param {number} v @param {number} axis 0: x, 1: y @returns {number} */
/* Rotate Map display flip (self-inverse), as the main client does for its own cells */
function lmDisplayFlip(v: number, axis: number): number {
    var lm = window.legendmod;
    var vec = lm && lm.vector && lm.vector[lm.vnr];
    if (!vec || !vec[axis]) return v;
    return axis ? lm.mapMaxY - (v - lm.mapMinY) : lm.mapMaxX - (v - lm.mapMinX);
}
/** @param {number} v @param {number} axis @param {LmSpectXf} T @returns {number} */
/* raw -> drawn (main frame + Rotate Map) with a transform snapshot T (Spect._lmXf) */
function lmXfFwd(v: number, axis: number, T: LmSpectXf): number {
    if (!T.ok) return v;
    var res = T.same ? v : lmRawToWorld(v, axis ? T.cy : T.cx, axis ? T.sy : T.sx, axis ? T.dy : T.dx, axis ? T.ky : T.kx) / (axis ? T.mky : T.mkx) + (axis ? T.my : T.mx);
    return lmDisplayFlip(res, axis);
}
/** @param {number} v @param {number} axis @param {LmSpectXf} T @returns {number} */
/* drawn -> raw (exact, not rounded) with the same snapshot */
function lmXfInv(v: number, axis: number, T: LmSpectXf): number {
    if (!T.ok) return v;
    var res = lmDisplayFlip(v, axis);
    return T.same ? res : lmWorldToRaw((res - (axis ? T.my : T.mx)) * (axis ? T.mky : T.mkx), axis ? T.cy : T.cx, axis ? T.sy : T.sx, axis ? T.dy : T.dx, axis ? T.ky : T.kx);
}

/* orientation candidates [sx, sy] against the main connection */
var LM_ORI = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
/** @param {LmOriPoint[]} ref @param {LmOriPoint[]} obs @param {number} tol @param {number} massTol
 * @param {boolean} distinct @returns {number[]} per candidate of LM_ORI */
/*
 * Top players (opcode 69) of the main connection (ref, world) and of this one (obs,
 * raw - C): per candidate, how many pair up one-to-one with the same mass (massTol) and
 * the same place (tol). A player near a centre line fits both signs of that axis, so it
 * adds to both candidates and decides nothing. distinct: a player with two candidates of
 * its mass within tol is ambiguous and not counted.
 */
function lmGhostOrientationCounts(ref: LmOriPoint[], obs: LmOriPoint[], tol: number, massTol: number, distinct: boolean): number[] {
    var counts = [0, 0, 0, 0], tol2 = tol * tol;
    var order = ref.slice().sort(function (a, b) { return b.mass - a.mass; });
    for (var c = 0; c < 4; c++) {
        var sx = LM_ORI[c][0], sy = LM_ORI[c][1], used = [];
        for (var i = 0; i < order.length; i++) {
            var m = order[i], best = -1, bestD = tol2, n = 0;
            for (var j = 0; j < obs.length; j++) {
                var g = obs[j];
                if (Math.abs(g.mass - m.mass) > massTol * Math.max(g.mass, m.mass)) continue;
                var dx = sx * g.x - m.x, dy = sy * g.y - m.y, dd = dx * dx + dy * dy;
                if (dd > tol2) continue;
                n++;
                if (!used[j] && dd <= bestD) { bestD = dd; best = j; }
            }
            if (best < 0 || (distinct && n !== 1)) continue;
            used[best] = true;
            counts[c]++;
        }
    }
    return counts;
}
/*
 * Top-player lists compared for the orientation: at most LM_GHOST_MAX_DT apart; a player
 * may have moved LM_GHOST_TOL0 + LM_GHOST_SPEED * dt between them (live agar.io FFA,
 * consecutive lists of one connection: p50 132-140, p95 252-297, p99 434 units/s; the
 * tolerance was 150 + 1 per ms, up to 3150 units for lists 3 s apart) and has the same
 * mass within LM_GHOST_MASS (p99 of the change in ~1 s: 2.5%; it was 15%). Two votes are
 * independent evidence only LM_GHOST_VOTE_GAP apart (the next list of the same players a
 * second later is not a second confirmation).
 */
var LM_GHOST_MAX_DT = 1000, LM_GHOST_TOL0 = 60, LM_GHOST_SPEED = 0.5, LM_GHOST_MASS = 0.03, LM_GHOST_VOTE_GAP = 1500;
/** @param {number[]} counts @param {number} minBest @param {number} minMargin @param {number} ratio
 * @returns {number} the candidate of LM_ORI, -1: none */
/* the candidate that clearly wins (at least minBest, minMargin more than any other and the
 * runner-up at most ratio of it), else -1 (ambiguous: wait for more) */
function lmDecideOrientation(counts: number[], minBest: number, minMargin: number, ratio: number): number {
    var best = 0, second = 0, c;
    for (c = 1; c < 4; c++) if (counts[c] > counts[best]) best = c;
    for (c = 0; c < 4; c++) if (c !== best && counts[c] > second) second = counts[c];
    var n = counts[best];
    return n >= minBest && n - second >= minMargin && second <= n * ratio ? best : -1;
}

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
/* one record: a = the anchor and u = the connection (another connection's pellet), f = the main food cell */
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
    grid.a[i] = a || null; grid.u[i] = u || null; grid.f[i] = f || null; grid.gen[i] = a ? a.generation : 0;
    grid.claimQ[i] = 0;
    if (ent < 0) { grid.ent[i] = i; grid.entNext[i] = -1; } else { grid.ent[i] = ent; grid.entNext[i] = grid.entNext[ent]; grid.entNext[ent] = i; }
    grid.next[i] = grid.head[h];
    grid.head[h] = i;
}
/** @param {LmAnchorGrid} grid @param {number} i @returns {boolean} */
/* a record counts while its pellet is there: checked at use, the reference is cached */
function lmAnchorRecLive(grid: LmAnchorGrid, i: number): boolean {
    var f = grid.f[i];
    if (f) return !f.removed;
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

/** @returns {Spect | null} */
/* Opens one multibox unit (a playing connection) in the lowest free player slot and returns it;
 * null when Settings "Maximum Multibox players" is reached (lmMbCapacity, P1 and the slots taken
 * or being opened count, Full Map tiles never; checked before a slot is held or a socket made,
 * so a lower maximum closes no open player, it only refuses the next one; the same check as
 * application.mbAddPlayer, for direct callers), when six players are there or another one is
 * being made. Its number is the lowest free one (Spect._lmFreeNumber: Full Map tiles included), so callers take
 * unit.number from the object returned, never a guessed 1. The slot is held before the unit is
 * made and freed again when making it fails. */
function addBox(): Spect | null {
    /* no unit where its socket cannot play (Spect._lmNoUnitServer: a private room's single-use
     * ticket, a replay, Practice, Sigmally / Senpa): refused before a slot is held, the player is
     * told why (the server's own text for Sigmally / Senpa) */
    const noUnit = typeof Spect._lmNoUnitServer === 'function' ? Spect._lmNoUnitServer() : '';
    if (noUnit) {
        if (typeof toastr !== 'undefined') toastr.warning('<b>[' + lmT('game2.tag.multibox') + ']:</b> ' + lmT(noUnit === 'server' ? 'game2.spMbNoServer' : 'game2.spMbNoRoom'));
        return null;
    }
    const reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : null;
    if (reg && typeof lmMbCapacity === 'function' && reg.count() >= lmMbCapacity()) return null;
    const r = reg ? reg.reserve() : null;
    if (reg && !r) return null;
    /* MB-R10: the slot just held gets its own profile before the unit can spawn (ensureMbSlots,
     * the one allocator; an import, a load or the profile count may have left it none) */
    if (typeof application !== 'undefined' && application && typeof application.ensureMbSlots === 'function') {
        try { application.ensureMbSlots(); } catch (e) { }
    }
    let spect;
    if (reg) reg._busy = true;
    try {
        spect = new Spect({ player: true, slotId: r ? r.slotId : 0, slotEpoch: r ? r.slotEpoch : 0 });
    } catch (e) {
        if (reg) { reg._busy = false; reg.release(/** @type {NonNullable<typeof r>} reserved (reg && !r returned) */ ((r) as NonNullable<typeof r>).slotId, /** @type {NonNullable<typeof r>} */ ((r) as NonNullable<typeof r>).slotEpoch); }
        throw e;
    }
    if (reg) reg._busy = false;
    spects.push(spect);
    if (reg && !reg.attach(spect)) {
        /* a slot or source taken twice: never two units in one */
        spect._lmRemoved = true;
        spect.closeConnection();
        const i = spects.indexOf(spect);
        if (i !== -1) spects.splice(i, 1);
        reg.release(/** @type {NonNullable<typeof r>} reserved (reg && !r returned) */ ((r) as NonNullable<typeof r>).slotId, /** @type {NonNullable<typeof r>} */ ((r) as NonNullable<typeof r>).slotEpoch);
        return null;
    }
    if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
    else legendmod.multiBoxPlayerExists = true;
    if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerAdded', spect);
    return spect;
}
window.addBox = addBox;

/** the in-game spectator */
function addSpectator() {
    let spect = new Spect();
    spects.push(spect);
}
window.addSpectator = addSpectator;

/* "View on middle of both (when close)" is decided by drawRender.getMultiboxFrame()
 * (ogario.v4.js), which replaced lmMultiUnitIsClose(). */

/*
 * Server view of one connection, in world units (lmRawToWorld), around its camera (opcode 17:
 * camera and scale). Measured live (agar.io FFA, 15 free spectators at scale 0.4 settled for 2
 * minutes, every pellet centre relative to the camera): at most 2535.8 x 1485.9 from it on
 * every connection, the same in world units on connections whose own scale k differs by up to
 * 0.5% (so the view is applied in world units, not raw ones): 5071.7 x 2971.9, BASE = 2028.7 x
 * 1188.8. That box is where the centre of a pellet (radius 10) is seen: agar.io sends a cell
 * while its circle reaches into the view, not only its centre (recorded captures: the farthest
 * centre grows with the radius, centre distance minus radius stays within 2525.8 x 1475.1), so a
 * cell of radius r is sent while its centre is within half + (r - 10) of the camera
 * (the model in developers/tests/debugviewports.js). The Full Map plan and the drawn box use the pellet box (larger cells
 * are seen farther out, so coverage is never less).
 * scale is pow(min(64 / total size, 1), 0.4) for a player (an estimate: its boxes say "est.")
 * and 0.4 for a free spectator.
 */
var LM_VIEW_BASE_W = 2028.7, LM_VIEW_BASE_H = 1188.8, LM_SPECT_FREE_SCALE = 0.4;
/** @param {number} scale @param {number[]} [out] @returns {number[]} [width, height] */
/* out: an array to fill instead of a new one (callers that run every frame) */
function lmServerViewSize(scale: number, out?: number[]): number[] {
    if (!(scale > 0.01 && scale <= 4)) scale = LM_SPECT_FREE_SCALE;
    var o = out || [0, 0];
    o[0] = LM_VIEW_BASE_W / scale; o[1] = LM_VIEW_BASE_H / scale;
    return o;
}
/* scratch of Spect._lmServerViewWorld / _lmServerViewDisplay (used at once, never kept) */
var _lmSvSize = [0, 0], _lmSvWorld = [0, 0, 0, 0];
/** @param {number} totalSize @returns {number} */
function lmPlayerViewScale(totalSize: number): number {
    return Math.pow(Math.min(64 / (totalSize > 0 ? totalSize : 1), 1), 0.4);
}
window.lmServerViewSize = lmServerViewSize;
window.lmPlayerViewScale = lmPlayerViewScale;

/*
 * Full Map tiles. Per axis, the fewest views that cover the map with LM_FULLMAP_EDGE past both
 * edges and overlap their neighbours by at least LM_FULLMAP_MIN_SEAM; the outer views reach just
 * past the map edge (no view is spent outside the map) and the spare length goes into equal
 * seams. Over the budget, the cover with seams >= 0 is tried, then null. Tile centres are
 * canonical world coordinates (0, 0 = the map centre), converted to each spectator's own raw
 * frame (scale, mirror, offset) when sent. On agar.io (14142 map, measured 5071.7 x 2971.9 view):
 * 3 x 5 = 15 connections, never more (LM_FULLMAP_MAX), seams 528 / 175 units. Live, every
 * spectator camera settled within 0.5 units of its target, so a seam loses at most 1 unit
 * (the earlier centred 3 x 5 cut gave seams 357 / 143 and spent 178 / 72 past each map edge).
 */
var LM_FULLMAP_EDGE = 8, LM_FULLMAP_MIN_SEAM = 64, LM_FULLMAP_MAX = 15;
/* Full Map only on a server with at most 180 players, again at 170 or fewer (LM._lmFullMapCrowdCheck) */
var LM_FULLMAP_MAX_PLAYERS = 180, LM_FULLMAP_REOPEN_PLAYERS = 170;
/* a tile camera within 4 of its target has arrived (live: they settle within 0.5). At most half
 * LM_FULLMAP_EDGE, so an arrived corner tile still reaches 4 past the map edge: with 16 a corner
 * camera 16 inward counted as arrived and left 8 x 8 of the map edge unseen. One threshold for
 * the box label and the sender's cadence below. A target is
 * sent at once when it changes, then every 500 ms while the camera glides there (it keeps
 * moving to the last target sent) and once a second once it has arrived: 2 packets a second
 * per spectator at most (it was 20 while gliding, 300 a second for 15 spectators) */
var LM_TILE_SETTLED = 4, LM_TILE_MOVING_MS = 500, LM_TILE_REFRESH_MS = 1000;
/* A spectator's server view counts (coverage, "arrived", the drawn box) only while it is fresh:
 * its camera (opcode 17, sent with every update of a spectating connection) at most
 * LM_CAM_FRESH_MS old and its world (opcode 16) at most LM_TILE_STALE_MS. A camera from a minute
 * ago still counted as the tile's view and hid the ghost cells inside it. */
var LM_CAM_FRESH_MS = 1000, LM_TILE_STALE_MS = 3000;
/* a tile target waits this long after the border for the orientation (Spect._lmTileRaw) */
var LM_TILE_UNVERIFIED_MS = 5000;
/* a unit's own death (opcode 16) waits this long for the server's game over (102 type 62) before
 * its Background auto-respawn goes out without it (Spect._lmArmAutoResp) */
var LM_MB_AUTORESP_FALLBACK_MS = 1500;
/* a unit's spawn requests other than a socket's first ('hello') go at most one in this many ms:
 * after a request at t the next one goes from t + LM_MB_SPAWN_GAP_MS + 1 (Spect._lmSpawnWait) */
var LM_MB_SPAWN_GAP_MS = 2000;
/* a unit's first spawn waits this long at most for its orientation (Spect._lmSpawnHold) */
var LM_MB_SPAWN_HOLD_MS = 3000;
/* a living unit's own cells emptied by a world reset of its socket (ClearAll 18, ClearOwned 20)
 * are no death for this long: its cells come back (32 / their records). After it, or at its game
 * over, a world update without own cells is its death again (Spect._lmOwnLost) */
var LM_MB_RESET_MS = 5000;
/** @param {number} map @param {number} view @param {number} seam @returns {number} */
/* tiles on one axis: the fewest views of length view covering map + 2 * edge with seams >= seam */
function lmFullMapAxis(map: number, view: number, seam: number): number {
    var span = map + 2 * LM_FULLMAP_EDGE;
    if (view >= span) return 1;
    if (!(view > seam)) return Infinity;
    return Math.ceil((span - seam) / (view - seam) - 1e-9);
}
/** @param {number} mapW @param {number} mapH @param {number} viewW @param {number} viewH
 * @param {number} [budget] @returns {LmFullMapPlan | null} */
function lmFullMapPlan(mapW: number, mapH: number, viewW: number, viewH: number, budget?: number): LmFullMapPlan | null {
    budget = budget || LM_FULLMAP_MAX;
    if (!(mapW >= 1 && mapH >= 1 && viewW > 1 && viewH > 1)) return null;
    var cols = lmFullMapAxis(mapW, viewW, LM_FULLMAP_MIN_SEAM), rows = lmFullMapAxis(mapH, viewH, LM_FULLMAP_MIN_SEAM);
    if (!(cols * rows <= budget)) { cols = lmFullMapAxis(mapW, viewW, 0); rows = lmFullMapAxis(mapH, viewH, 0); }
    if (!(cols * rows <= budget)) return null;
    var e = LM_FULLMAP_EDGE;
    var stepX = cols > 1 ? (mapW + 2 * e - viewW) / (cols - 1) : 0, stepY = rows > 1 ? (mapH + 2 * e - viewH) / (rows - 1) : 0;
    var x0 = cols > 1 ? -mapW / 2 - e + viewW / 2 : 0, y0 = rows > 1 ? -mapH / 2 - e + viewH / 2 : 0;
    var tiles = [];
    for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
            tiles.push({ index: tiles.length, col: c, row: r, x: x0 + c * stepX, y: y0 + r * stepY });
        }
    }
    return { cols: cols, rows: rows, viewW: viewW, viewH: viewH, stepX: stepX, stepY: stepY,
        seamX: cols > 1 ? viewW - stepX : 0, seamY: rows > 1 ? viewH - stepY : 0,
        /* how far the outer views reach past the map edge */
        marginX: cols > 1 ? e : (viewW - mapW) / 2, marginY: rows > 1 ? e : (viewH - mapH) / 2,
        tiles: tiles };
}
window.lmFullMapPlan = lmFullMapPlan;

/** @returns {LmFullMapPlan | null} */
/* The Full Map plan (null: the map needs more than LM_FULLMAP_MAX views). Tiles are world
 * coordinates (lmRawToWorld): the full agar.io map is LM_WORLD_SIZE wide and high in them,
 * whatever the main connection's own scale (its border is 14073..14211 wide), so the plan never
 * changes and is made once (LM.addSpect asks for it on every border packet). */
function lmFullMapTilePlan(): LmFullMapPlan | null {
    if (window.lmFullMapLastPlan) return window.lmFullMapLastPlan;
    var view = lmServerViewSize(LM_SPECT_FREE_SCALE);
    var plan = lmFullMapPlan(LM_WORLD_SIZE, LM_WORLD_SIZE, view[0], view[1], LM_FULLMAP_MAX);
    if (plan) window.lmFullMapLastPlan = plan;
    return plan;
}

/** @param {number} index @returns {Spect | null} */
/*
 * Opens Full Map tile `index` of the plan: one free spectator held on that tile. Which tiles open,
 * and when, is decided by LM._lmSpecReconcile (ogario.v4.js): only from the validated main border
 * (mapOffsetFixed), only the planned tiles that have no spectator yet. It used a fixed 2400 / 1000
 * start, 1024 x 600 x 4.95 steps that only touched (no overlap) and left the grid off centre.
 */
function addFullSpectator(index: number): Spect | null {
    var plan = lmFullMapTilePlan(), t = plan && plan.tiles[index];
    if (!t) return null;
    /* OP-R09: the first tile of a grid (none open) starts a new grid (Spect._lmGridEpoch); a tile
     * opened beside open ones (a missing index) is of the same grid */
    if (!spects.some(function (s) { return s && !s.player && s.tile != null && !s.closedByUser; })) Spect._lmGridEpoch++;
    var spect = new Spect({ staticX: t.x, staticY: t.y, tile: t.index });
    spects.push(spect);
    return spect;
}

/** @returns {LmFullMapHealth} */
/* Full Map state per tile, for the console: lmFullMapHealth() counts the tiles per state
 * (Spect._lmTileStateNow: live / moving / calibrating / stalled / connecting / failed / refused /
 * captcha) and lists them; perTile ages are ms (-1: none yet). crowd / reason: the grid is held
 * closed (LM._lmSpecReconcile) by the player limit (LM._lmFullMapCrowdCheck), by Teams / Battle
 * Royale, by a replay or Practice (no game server) or until the main border is known, so the
 * planned tiles are not open. A replay or Practice showed 15 planned with no tile and no reason.
 * Four different tests, counted and listed per tile (perTile connected / calibrated / covers /
 * contributes), each the predicate the code that uses it runs; they are not the same:
 * - connected: the socket is open (isSocketOpen).
 * - calibrated: border known and orientation VERIFIED (_lmFeedOk; nothing to verify on private
 *   servers).
 * - covering (perTile covers): the view stands for what is there (_lmCoverageOk, the settled
 *   viewport boxes' test and the first of the ghost cells' coverage tests): calibrated, socket
 *   open, a fresh server camera (a moving tile covers where it is) and a world update within
 *   LM_TILE_STALE_MS (3 s). The ghost cells also need it contributing and its world update near
 *   the ghost list's time (LM_GHOST_COV_SLACK / LM_GHOST_COV_MAX_AGE), not counted here.
 * - contributing (perTile contributes): the frame's hide step draws its cells and lets them hide
 *   other copies (ogario.v4.js lmSrcContributes, the very function lmMbFrameHide uses: lmSrcFeeds
 *   and not _lmMbStalled: world updates at most 400 ms behind the main socket's and at most 1 s
 *   old, and a whole world update on this socket: calibrated before the first one is not
 *   contributing). A covering tile may not contribute, and a contributing one may not cover (the frame
 *   does not test the camera); null when that function is not loaded.
 * The state counts are the tile lifecycle, not these tests: live = fresh, calibrated and arrived;
 * stalled = open with no fresh view for LM_TILE_STALE_MS (not the frame's 400 ms / 1 s stall).
 * missing = planned tiles with no spectator at all. */
window.lmFullMapHealth = function (): LmFullMapHealth {
    var plan = window.lmSpecMode === 'full' ? lmFullMapTilePlan() : null, now = Date.now();
    var contrib = typeof lmSrcContributes === 'function' ? lmSrcContributes : null;
    /** @type {LmFullMapHealth} */
    var h: LmFullMapHealth = { planned: plan ? plan.tiles.length : 0, live: 0, moving: 0, calibrating: 0, stalled: 0, connecting: 0, failed: 0, refused: 0, captcha: 0,
        connected: 0, calibrated: 0, covering: 0, contributing: contrib ? 0 : null, missing: 0, crowd: false, reason: '', perTile: [] };
    var LM = window.legendmod;
    if (plan && LM && typeof LM._lmSpecLocal === 'function' && LM._lmSpecLocal()) h.reason = 'replay or Practice (no game server)';
    else if (plan && LM && typeof LM._lmFullMapModeOff === 'function' && LM._lmFullMapModeOff()) h.reason = 'Teams / Battle Royale';
    /* A1: the grid held closed on a private server, the mode kept (LM._lmSpecReconcile) */
    else if (plan && LM && !LM.integrity) h.reason = 'private server (opens again on agar.io)';
    else if (plan && LM && LM.integrity && LM._lmFullMapCrowd !== false) {
        h.crowd = LM._lmFullMapCrowd === true;
        h.reason = h.crowd ? 'more than ' + LM_FULLMAP_MAX_PLAYERS + ' players (opens again at ' + LM_FULLMAP_REOPEN_PLAYERS + ' or fewer)' : 'waiting for the player count';
    }
    else if (plan && LM && !LM.mapOffsetFixed) h.reason = 'waiting for the map border';
    var list = window.spects || [], /** @type {boolean[] | null} */ seen: boolean[] | null = plan ? [] : null;
    for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!s || s.player || s.tile == null || typeof s._lmTileStateNow !== 'function') continue;
        var st = s._lmTileStateNow(now), w = s._lmWorldStamp();
        var connected = s.isSocketOpen(), calibrated = !!s._lmFeedOk();
        var covers = typeof s._lmCoverageOk === 'function' && s._lmCoverageOk(now);
        var contributes = contrib ? !!contrib(s, now) : null;
        h[st]++;
        if (connected) h.connected++;
        if (calibrated) h.calibrated++;
        if (covers) h.covering++;
        if (contributes) /** @type {number} contributes: lmSrcContributes is there, so 0 or more */ ((h.contributing) as number)++;
        if (seen && s.tile >= 0 && s.tile < h.planned) seen[s.tile] = true;
        h.perTile.push({ tile: s.tile, number: s.number, state: st, reason: s._lmTileReason || '', connected: connected, calibrated: calibrated,
            covers: covers, contributes: contributes, camAge: s._lmCamAt > 0 ? now - s._lmCamAt : -1, worldAge: w > 0 ? now - w : -1,
            /* GQ-R02: its last world update's wait in the tile queue (receive to applied, ms) */
            worldWait: w > 0 && s._lmWorldApplyAt >= w ? Math.round(s._lmWorldApplyAt - w) : -1 });
    }
    for (var t = 0; t < h.planned; t++) if (!/** @type {boolean[]} planned: a plan, so a list */ ((seen) as boolean[])[t]) h.missing++;
    h.perTile.sort(function (a, b) { return a.tile - b.tile; });
    /* the tiles' group health as the last tick round saw it (Spect._lmTileGroupNow): a correlated
     * delay holds and spaces the renewals; the states and tests above stay what they are. Not of
     * an old grid (_lmTileGroupScope, no scan) */
    Spect._lmTileGroupScope();
    var g = Spect._lmTileGroup;
    h.group = { age: g.at > 0 ? now - g.at : -1, eligible: g.eligible, silent: g.silent, stalled: g.stalled, mainSilent: g.mainSilent, gap: g.gap,
        correlated: g.correlated, delayMs: g.since > 0 ? now - g.since : 0, holdMs: g.holdAt > 0 ? Math.max(0, Spect.LM_TILE_GROUP_HOLD_MS - (now - g.holdAt)) : 0 };
    return h;
};
/** @returns {number} */
/* Reconnects the spectators that gave up (8 failed reconnects) at once, without waiting for
 * their 3-minute retry (Spect.onclose): the Full Map tiles and the
 * in-game spectator (it held the in-game mode with nothing open), on the same objects: no new
 * spectator, no second socket. Refused (114) and captcha (85) ones wait for their mode off / on.
 * Returns how many were restarted. */
window.lmFullMapRetry = function (): number {
    var LM = window.legendmod, mode = window.lmSpecMode;
    if (!LM || (mode !== 'full' && mode !== 'ingame')) return 0;
    if (!LM._lmSpecEligible()) {
        LM._lmSpecSetMode('off');
        return 0;
    }
    if (LM._lmSpecLocal() || LM.serverType === 'sigmally' ||
        LM.serverType === 'senpa' ||
        (window._lmIsRoomUrl && window._lmIsRoomUrl(LM.ws)) ||
        !LM.isSocketOpen() || !LM._lmConnIs('live')) return 0;
    if (mode === 'full' && (LM._lmFullMapModeOff() || !LM.integrity ||
        LM._lmLbSeq !== (LM._connectSeq || 0) || LM._lmFullMapCrowd !== false ||
        !LM.mapOffsetFixed)) return 0;

    /* Keep the documented result: number of existing failed objects restarted.
     * Newly created missing slots are not included. */
    var list = window.spects || [], n = 0;
    for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!s || s.player || s._lmTileState !== 'failed' || s.socket ||
            (mode === 'full' ? s.tile == null : s.tile != null)) continue;
        s._reconnectAttempts = 0;
        if (s._lmRetryPassiveConnect('retry', false)) n++;
    }
    if (mode === 'full' && window.lmSpecMode === 'full' && LM._lmFullMapMissing()) {
        LM._lmSpecRetryAt = 0;
        LM._lmSpecRetryFailures = 0;
        LM._lmSpecReconcile();
    }
    return n;
};

if (!window.spects) window.spects = [];
spects = window.spects;

class Spect {
    declare tile: number | null;
    declare positionController: number | null;
    declare staticPositionController: number | null;
    declare socketErrorTimer: number | null;
    declare pingInterval: number | null;
    declare mapOffset: number;
    declare fixX: number;
    declare fixY: number;
    declare _lmTQShut: unknown;
    declare static LM_TILE_RENEW_MS: number;
    declare static LM_TILE_GROUP_TICK_MS: number;
    declare static LM_TILE_GROUP_HOLD_MS: number;
    declare static LM_TILE_RENEW_GAP_MS: number;
    declare static _lmCalibSlot: number;
    declare static _lmGridEpoch: number;
    declare static LM_TILE_Q_MS: number;
    declare static LM_TILE_Q_LAG_MS: number;
    declare static LM_TILE_Q_HARD_MS: number;
    declare static LM_TILE_Q_SHED_MS: number;
    declare static LM_TILE_Q_MAX: number;
    declare static _lmTileIllegal: number;
    declare static _lmTileGroup: LmTileGroup;
    declare static _lmTQ: LmTileQueue;
    declare static _lmTileTable: LmTileRow[];
    declare static _lmTileIllegalLast: string;
    declare static _lmTileWarned: Record<string, boolean>;

    /** @param {LmSpectOptions} [options] */
    constructor(options?: LmSpectOptions) {
        options = options || {};
        this.number = Spect._lmFreeNumber();
        this.player = options.player === true;
        /* the player slot (2..6) and its occupancy (lmMbPlayers, addBox); 0 for a spectator */
        this.slotId = this.player && /** @type {number} undefined >= 2 is false */ ((options.slotId) as number) >= 2 ? /** @type {PlayerSlotId} 2 or more */ ((options.slotId) as PlayerSlotId) : 0;
        this.slotEpoch = this.slotId ? options.slotEpoch || 0 : 0;
        this.staticX = options.staticX != null ? options.staticX : null;
        this.staticY = options.staticY != null ? options.staticY : null;
        /* Full Map: staticX / staticY are the tile centre in canonical world coordinates (map
         * centre = 0, the main connection's orientation, no Rotate Map); _lmTileRaw converts it
         * to this connection's raw frame just before each send. */
        this.tile = options.tile != null ? options.tile : null;
        this.socket = null;
        this.connectionGeneration = /** @type {ConnectionGeneration} none yet */ ((0) as ConnectionGeneration);
        this.positionController = null;
        this.staticPositionController = null;
        this.socketErrorTimer = null;
        this.reconnectTimer = null;
        this.pingInterval = null;
        this.mapOffset = 7071 //7071.067811865476
        this.fixX = 1
        this.fixY = 1
        this.closedByUser = false
        /* spectator state (_lmTileStateNow): failed / refused / captcha are kept here, with
         * the reason, by the code that stopped the connection; the others are read live. Written
         * only by _lmTileTo (table Spect._lmTileTable) */
        this._lmTileTo('connecting', 'new', '')
        if (!legendmod.playerCellsMulti) legendmod.playerCellsMulti = []
        this.integrity = null;
        /* this unit's own cells (_lmAdoptOwn / _lmOwnDrop) and its lives (spawns), never reset */
        this._lmOwn = /** @type {LmCell[]} */ (([]) as LmCell[]);
        this._lmLife = 0;
        this.resetConnectionState();
        /* connect() fails after making the socket (the socket factory, a handler): the caller
         * (addBox, addFullSpectator) never gets this object to close, so it is closed here (its
         * socket and timers) and the error goes on, addBox then frees the slot */
        try {
            this.connect()
        } catch (e) {
            try { this.closeConnection() } catch (e2) { }
            throw e
        }
    }

    clearAsyncState() {
        /* the multibox login wait of an earlier socket (connect() arms it again for the release) */
        if (this._multiPendingTimer) clearTimeout(this._multiPendingTimer);
        this._multiPendingTimer = null;
        if (this.positionController) clearInterval(this.positionController);
        if (this.staticPositionController) clearInterval(this.staticPositionController);
        if (this.socketErrorTimer) clearTimeout(this.socketErrorTimer);
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        if (this.pingInterval) clearInterval(this.pingInterval);
        if (this._lmRefuseTimer) clearTimeout(this._lmRefuseTimer);
        this._lmRefuseTimer = null;
        this._lmClearElStartupTimer();
        /* a death's auto-respawn fallback belongs to its socket */
        this._lmCancelAutoResp();
        this.positionController = null;
        this.staticPositionController = null;
        this.socketErrorTimer = null;
        this.reconnectTimer = null;
        this.pingInterval = null;
    }

    /*
     * Type-30 ping keepalive every 3 s, like the main socket (ReqPing) and Delta
     * (one ping loop per unit). Sent as opcode 102 through this unit's own cipher.
     */
    sendPing() {
        if (!this.integrity || !this.clientKey || !this.isSocketOpen()) return;
        const pingPayload = [8];
        application.writeUint32(pingPayload, Math.floor(Math.random() * 1000)); // pingId
        pingPayload.push(16, 1); // previousRoundtrip = 1
        let uncompressed = [8, 30, 242, 1];
        application.writeUint32(uncompressed, pingPayload.length);
        uncompressed = uncompressed.concat(pingPayload);
        let packet = [102, 8, 1, 18];
        application.writeUint32(packet, uncompressed.length);
        packet = packet.concat(uncompressed);
        this.sendMessage(new DataView(new Uint8Array(packet).buffer));
    }

    resetConnectionState() {
        this.clearAsyncState();
        /* the merge timing of the old socket's cells ends now, not at the next accepted update */
        if (window.MergeTimerController && typeof window.MergeTimerController.resetOwner === 'function') window.MergeTimerController.resetOwner(this);
        /* the packet path's raw id index is checked again against LM.indexedCells (_lmIdsFor);
         * the old socket's spare pellets go */
        this._lmIdxSeen = null
        this._lmFoodPool = /** @type {LmCell[]} */ (([]) as LmCell[])
        this.ws = null
        this.nick = null
        this.accessTokenSent = false
        /* the server answered this socket's login (102 type 11): a later disconnect (20) is no
         * refused token (_lm102) */
        this._lmLoginAnswered = false
        /* the server's hello (242) on this socket (_lmSpawnReady) */
        this._lmHello = false
        this._lmServerType = null
        this._lmElBeacon = false
        this._lmElSpawnNotice = null
        this.protocolKey = null
        this.clientKey = null
        this.clientVersion = null
        this.connectionOpened = false
        this.mapOffsetX = 0
        this.mapOffsetY = 0
        this.mapOffsetFixed = false
        this._lmPendingBorder = null
        delete this.viewMinX;
        delete this.viewMinY;
        delete this.viewMaxX;
        delete this.viewMaxY;
        this.ghostFixed = false
        this.active = null
        this.targetX = null
        this.targetY = null
        /* the target this socket's server has (sendPosition): none yet, the first hold goes out */
        this._lmPosAt = 0
        this._lmCamAt = 0
        /* a new socket starts with no run of bad world updates (the totals stay) */
        this._lmBadRun = 0
        /* the last world packet (_lmWorldStamp) was the old socket's */
        this.time = 0
        this._lmWorldAt = 0
        /* GQ-R02 (see _lmTQPut): when its last world update was applied, and the receive time of
         * the queued message being handled (0: none); the socket the tile queue renewed */
        this._lmWorldApplyAt = 0
        this._lmMsgRx = 0
        /** @type {unknown} */
        this._lmTQShut = null
        /* ownership is the socket's: none of the old one's ids is pending on the new one */
        this.playerCellIDs = []
        if (!this._lmOwn) this._lmOwn = []
        this.playerScore = 0
        this.fix3x = 0
        this.fix3y = 0
        /* orientation belongs to one connection: a reconnect finds it again */
        this.fixX = 1
        this.fixY = 1
        this._lmOffsetFixedAt = 0
        /* the transform contract (see lmRawToWorld): orientation WAITING_BORDER ->
         * PROVISIONAL -> VERIFIED (<-> CONFLICTED), decided by top players and shared food */
        this._lmSameFrame = false
        this._lmKX = 1
        this._lmKY = 1
        this._lmOri = 'WAITING_BORDER'
        this._lmOriStreakC = -1
        this._lmOriStreakN = 0
        this._lmOriVerifiedC = -1
        this._lmOriConflictAt = 0
        this._lmGhostTime = 0
        this._lmGhostPair = null
        this._lmGhostVoteT = 0
        this._lmOwnVoteW = 0
        this._lmSpawnSeenAt = 0
        /* the old socket's anchors are no evidence any more (also in the reference grid) */
        if (this._lmAnchors) for (var _a = 0; _a < this._lmAnchors.length; _a++) {
            if (this._lmAnchors[_a]) { this._lmAnchors[_a].alive = false; this._lmAnchors[_a].cell = null; }
        }
        if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
        this._lmAnchors = /** @type {LmFoodAnchor[]} */ (([]) as LmFoodAnchor[])
        this._lmAnchorNext = 0
        this._lmCalibAt = 0
        this._lmCalibSnaps = /** @type {LmCalibSnap[]} */ (([]) as LmCalibSnap[])
        /* d (fix3x/fix3y) verified on shared food */
        this.foodCalibrated = false
        this.openFirst = false
        this.openSecond = false
        this.annoucementTold = false
        this.friends = 0
        this.leaderboard = /** @type {LmLbRow[]} */ (([]) as LmLbRow[])
        this.ghostCells = /** @type {LmSpectGhost[]} */ (([]) as LmSpectGhost[])
        this.playerSize = 0
        this.playerMass = 0
        this.playerMinMass = 0
        this.playerMaxMass = 0
        this.playerSplitCells = 0
        this._lmRespAuth = null
        this._lmPendingSelAuth = null
    }

    /** @returns {'' | 'room' | 'server'} */
    /* A player unit opens legendmod.ws as it is. In an Expanding Land private room that URL holds the
     * main connection's single-use ticket (private-rooms.js: spent once, refused again, every retry
     * only ran the backoff); a replay or Practice has no game server (LM._lmSpecLocal): 'room'.
     * Sigmally / Senpa (LM.serverType): a unit speaks only the agar.io handshake (254/255), it never
     * spawned there and ran its 9 reconnects to FAILED on every Tab; their spectators are refused
     * the same way (LM._lmSpecReconcile): 'server'. No unit is opened (addBox) or reconnected
     * (connect) there; '' (falsy) where a unit can play. */
    static _lmNoUnitServer(): '' | 'room' | 'server' {
        var lm = typeof legendmod !== 'undefined' ? legendmod : null;
        if (!lm) return '';
        if ((typeof window._lmIsRoomUrl === 'function' && window._lmIsRoomUrl(lm.ws)) ||
            (typeof lm._lmSpecLocal === 'function' && lm._lmSpecLocal())) return 'room';
        return lm.serverType === 'sigmally' || lm.serverType === 'senpa' ? 'server' : '';
    }

    /** @returns {ConnectionId} */
    /* REVISED 2026-11-30 (GP-11): a new connection's number (its source number: cell.spectator, the
     * per-connection tables of the hide step, the food list and the ghosts, all as long as the highest
     * number) is the lowest one free: no connection in spects holds it, no player slot names it
     * (lmMbPlayers.bySource) and no observation of an earlier connection under it is still listed
     * (lmObsOfSource; a connection's close removes them, flushCellsData, and forgets its food
     * feed / transform / stale state). It was max + 1 of the open ones: a unit started with Full Map
     * on and Full Map off / on put the next grid above the unit, the next unit above that grid, 31
     * more a round (143 after 8 rounds). The socket generation (one counter for every connection)
     * still tells an old socket's cells and callbacks from the new one's. */
    static _lmFreeNumber(): ConnectionId {
        var list = window.spects || [], reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : null, n, i, used, obs;
        for (n = 1; ; n++) {
            for (i = 0, used = false; i < list.length && !used; i++) used = !!list[i] && list[i].number === n;
            if (used || (reg && reg.bySource.has(n))) continue;
            obs = typeof lmObsOfSource === 'function' ? lmObsOfSource(/** @type {ConnectionId} a connection number */ ((n) as ConnectionId)) : null;
            if (!obs || !obs.size) return /** @type {ConnectionId} */ ((n) as ConnectionId);
        }
    }

    connect() {
        /* a unit's reconnect (or respawn) after the main connection went to a private room, a replay,
         * Practice, Sigmally or Senpa: no socket on that URL; the unit stays offline, its login wait
         * is released */
        if (this.player && Spect._lmNoUnitServer()) {
            console.warn('[SPECT] Unit ' + this.number + ': not connected (private room, replay, Practice, Sigmally or Senpa)');
            if (window.MultiPending === this) this._lmLoginEnd(false);
            this._lmUnitSync('connect');
            return;
        }
        this.resetConnectionState()
        this.closedByUser = false
        if (!this.player) this._lmTileTo('connecting', 'connect', '');
        this.timeStarted = Date.now()
        this.ws = legendmod.ws
        /* A second connect() (Tab on a unit that is still connecting) left the old socket
         * open on the game server; extra connections count toward the per-IP limit. */
        if (this.socket) {
            const oldSocket = this.socket;
            this.socket = null;
            oldSocket.onopen = oldSocket.onmessage = oldSocket.onerror = oldSocket.onclose = null;
            try { oldSocket.close(); } catch (e) { }
        }
        const generation = this.connectionGeneration = lmSpectNextGen(this);
        /* a login popup still open for the old socket: it is let go after 60 s as before, but
         * that socket's nick is not sent on this one (its own login reply sends it) */
        if (window.MultiPending === this) this._armMultiPendingTimeout(true);
        /* cells of an earlier socket of this unit (a second connect() while connecting) are
         * not this socket's: its ids may name other cells */
        this._lmDropOtherGenerations(generation);
        const createSocket = window.createLegendWebSocket || /** @param {string} url */ function (url: string) { return new WebSocket(url); };
        const socket = createSocket(legendmod.ws);
        this.socket = socket;
        this.integrity =
            typeof socket._lwIntegrity === "boolean"
                ? socket._lwIntegrity
                : Boolean(legendmod.integrity);
        this._lmServerType = legendmod.isLegendWorld || legendmod.serverType === 'expandingland' ? 'expandingland' : null;
        socket.binaryType = 'arraybuffer'
        socket.onopen = () => {
            if (this.socket === socket && this.connectionGeneration === generation) this.onopen();
        };
        /* a passive Full Map tile's message waits in the tile queue (_lmTQPut), so that a round of
         * 15 tiles does not hold the input, the controlled player's packets and the frame */
        socket.onmessage = /** @param {MessageEvent} message */ (message: MessageEvent) => {
            if (this.socket === socket && this.connectionGeneration === generation &&
                !(this.tile != null && this.player !== true && this._lmTQPut(message))) this.onmessage(message);
        };
        socket.onerror = () => {
            if (this.socket === socket && this.connectionGeneration === generation) this.onerror(socket, generation);
        };
        socket.onclose = () => {
            if (this.socket === socket && this.connectionGeneration === generation) this.onclose(socket, generation);
        };
        this._lmUnitSync('connect');
        this._lmArmElStartupNotice();
    }

    onopen() {
        console.log('[SPECT] Game server socket ' + this.number + ' open')
        /* Do not reset the backoff here: a server that accepts and then kicks (login
         * elsewhere, expired token) would loop every second. onclose resets it only
         * after the socket stayed open for a while. */
        this._openedAt = Date.now();

        this.clientVersion = window.master.clientVersion
        this.protocolVersion = window.master.protocolVersion

        const socket = this.socket;
        const gen = this.connectionGeneration;
        if (!socket || !this.isSocketOpen()) return;
        const el = this._lmServerType === 'expandingland';
        const failedHandshake = () => {
            if (this.socket !== socket || this.connectionGeneration !== gen) return;
            this.connectionOpened = false;
            this._lmUnitSync('socket open');
            this.onerror(socket, gen);
        };
        const sendHandshake = (op: number, val: number) => {
            const view = this.createView(5);
            view.setUint8(0, op);
            view.setUint32(1, val, true);
            return this.sendMessage(view);
        };
        if (!sendHandshake(254, this.integrity ? this.protocolVersion : 6) && el) {
            failedHandshake();
            return;
        }
        if (this.socket !== socket || this.connectionGeneration !== gen) return;
        if (!sendHandshake(255, this.integrity ? /** @type {number} window.master's, set above */ ((this.clientVersion) as number) : 1) && el) {
            failedHandshake();
            return;
        }
        if (this.socket !== socket || this.connectionGeneration !== gen) return;
        this.connectionOpened = true;
        this._lmUnitSync('socket open');
        this._lmTileSync();

    }

    /** @param {MessageEvent | DataView} message the socket event (then its bytes as a DataView) */
    onmessage(message: MessageEvent | DataView) {
        /* the whole decode in the one error boundary: a payload that is no binary buffer or a
         * failed protocol shift is counted and reported as any unreadable packet (_lmDecodeError) */
        /* the role timing of this connection (core/world/profiler.js clientProfiler.net; off: this
         * one check) */
        const t0 = window.clientProfiler && window.clientProfiler.netOn ? performance.now() : -1;
        try {
            message = new DataView(/** @type {MessageEvent} the socket event */ ((message) as MessageEvent).data);
            //if (this.buffersKey) message.data = algorithm.rotateBufferBytes(message.data, this.buffersKey)

            if (this.protocolKey) {
                message = this.shiftMessage(message, this.protocolKey ^ /** @type {number} set at the open (onopen), before any message */ ((this.clientVersion) as number));
                /* its stage split: the view + shift (clientProfiler.net.stage) */
                if (t0 >= 0) /** @type {LmClientProfiler} on: t0 was taken */ ((window.clientProfiler) as LmClientProfiler).net.stage(this, 0, t0);
            }
            this.handleMessage(message);
        } catch (e) {
            this._lmDecodeError(e);
        }
        /* its bytes; a payload that was no binary buffer (message still the event): timed with none */
        if (t0 >= 0) /** @type {LmClientProfiler} on: t0 was taken */ ((window.clientProfiler) as LmClientProfiler).net.packet(this, t0, message instanceof DataView ? message : null);
    }

    /** @param {MessageEvent} message @returns {boolean} queued */
    /* The Full Map tile queue (Spect._lmTQ; handoff 2026-11-30 GP-12's "smaller first step"): the
     * socket messages of the passive tiles wait in one queue in arrival order (so each socket's
     * order, its key and every opcode between its world updates stay as they came) and are handled
     * in slices (Spect._lmTQRun). Each socket event only queues; the input, the cursor timers, the
     * frame and the other sockets' messages that came meanwhile run between two slices. Nothing is
     * dropped or merged (world updates are deltas): a message of a socket closed or replaced since
     * (onclose, connect, closeConnection: Full Map off, a server change) is not handled, nor one of a
     * tile the queue renewed (_lmTQShed). GQ-R02, three times of a message: its receive time (the
     * socket event: queued here; the protocol has no server time, so it is also the observation
     * time), the start of its handling (its wait: clientProfiler.net tileQWait) and the time its
     * world update was applied (_lmWorldApplyAt). The stamps that say how recent the server's view
     * is (_lmWorldAt, _lmCamAt, _lmGhostTime: coverage, lmSrcContributes, the source ranks of
     * _lmMbSrcQ, the stale sweep, _lmRxStamp's silence and group rules, the ghost list pairing) are
     * the receive time (_lmMsgRx while a queued message is handled; Date.now() in the socket event
     * otherwise); the animation and calibration clock (this.time) is the handling time: a cell
     * moves on screen from when its update is applied. false: handle it now (the queue is off
     * and empty: Spect.LM_TILE_Q_MS 0, or no MessageChannel). */
    _lmTQPut(message: MessageEvent): boolean {
        var Q = Spect._lmTQ, q = Q.q;
        /* a socket the queue renewed and closed: what it still delivers follows deltas that were
         * not applied (its world is flushed by its close) */
        if (this._lmTQShut === this.socket) { Q.dropped++; return true; }
        if (q.length === Q.head) {
            if (!(Spect.LM_TILE_Q_MS > 0)) return false;
            if (!Q.port) {
                var MC = window.MessageChannel;
                if (typeof MC !== 'function') return false;
                var ch = new MC();
                ch.port1.onmessage = Spect._lmTQRun;
                Q.rx = ch.port1;
                Q.port = ch.port2;
            }
        }
        q.push(this, this.socket, this.connectionGeneration, message, performance.now());
        Q.n++;
        /* the memory backstop: a queue this long (the page did not run its slices) renews the tile
         * with the most queued messages (_lmTQShed), never handles the whole queue at once (that
         * held the page for as long as the queue was) */
        if (q.length - Q.head >= 5 * Spect.LM_TILE_Q_MAX) Spect._lmTQShed(performance.now(), true);
        if (!Q.posted && q.length > Q.head) { Q.posted = true; /** @type {MessagePort} made with the first message */ ((Q.port) as MessagePort).postMessage(0); }
        return true;
    }

    /* One slice of the tile queue (a MessageChannel task, behind what the page queued meanwhile):
     * messages in order until LM_TILE_Q_MS of the slice are spent (one at least), then the next
     * slice is posted. GQ-R01: a message that waited LM_TILE_Q_LAG_MS still goes in this slice, but
     * only until LM_TILE_Q_HARD_MS of it are spent (a backlog never holds the page longer: before,
     * 100 overdue messages of 1 ms ran as one 100 ms task). A queue that cannot keep up (its oldest
     * message waited LM_TILE_Q_SHED_MS) renews one tile at the start of a slice (_lmTQShed); the
     * order of the others' messages holds. */
    static _lmTQRun() {
        var Q = Spect._lmTQ, q = Q.q, B = Spect.LM_TILE_Q_MS, H = Spect.LM_TILE_Q_HARD_MS, t0 = performance.now(), now = t0;
        /* the live queue timing (clientProfiler.net; off: this one check per slice) */
        var P = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
        var head0 = Q.head, depth = (q.length - Q.head) / 5, late = 0, sp = null;
        Q.posted = false; Q.slices++;
        if (depth > 0 && t0 - /** @type {number} slot 4: the time queued */ ((q[Q.head + 4]) as number) >= Spect.LM_TILE_Q_SHED_MS) Spect._lmTQShed(t0, false);
        /* finally: a handler that throws past onmessage's own boundary leaves the rest to the next slice */
        try {
            while (Q.head < q.length) {
                var i = Q.head, at = /** @type {number} slot 4: the time queued */ ((q[i + 4]) as number), el = now - t0;
                if (i > head0 && el >= (B > 0 ? B : H)) {
                    if (el >= H || now - at < Spect.LM_TILE_Q_LAG_MS) break;
                    late++;
                }
                var sock = q[i + 1], gen = q[i + 2], m = /** @type {MessageEvent} slot 3: the event */ ((q[i + 3]) as MessageEvent), w = now - at;
                sp = /** @type {Spect} slot 0: the unit */ ((q[i]) as Spect);
                q[i] = q[i + 1] = q[i + 3] = null;
                Q.head = i + 5;
                if (w > Q.lagMax) Q.lagMax = w;
                if (sp.socket === sock && sp.connectionGeneration === gen) {
                    if (P) P.tileQWait(w);
                    /* its receive time on the Date.now() clock of the stamps (GQ-R02) */
                    sp._lmMsgRx = Date.now() - w;
                    sp.onmessage(m);
                    sp._lmMsgRx = 0;
                } else Q.dropped++;
                now = performance.now();
            }
        } finally {
            if (sp) sp._lmMsgRx = 0;
            if (late > 0) {
                Q.late += late;
                if (window.lmCounters) window.lmCounters.inc('tileQOverdue', late);
            }
            if (P) P.tileQSlice(depth, now - t0, late);
            if (Q.head >= q.length) { q.length = 0; Q.head = 0; }
            else {
                if (Q.head >= 4096) { q.splice(0, Q.head); Q.head = 0; }
                if (!Q.posted && Q.port) { Q.posted = true; Q.port.postMessage(0); }
            }
        }
    }

    /** @param {number} now performance.now() @param {boolean} force @returns {boolean} */
    /* GQ-R01, the tile queue's overload rule: the passive tile with the most messages queued (ties:
     * the one first in the queue) is renewed, as a stalled one (_lmTileTick): its socket closed, so
     * its close event flushes its world, resets its state and takes onclose's backoff and budget
     * (its lifecycle steps: _lmUnitSync / _lmTileTo). Its queued messages are taken out, not handled
     * (world updates are deltas: applying the ones after a gap would build a wrong world), counted
     * (Spect._lmTQ.shed, lmCounters tileQShed / tileQRenewals) and logged once; the other tiles'
     * order holds. At most one per LM_TILE_RENEW_GAP_MS, the spacing of the grid's renewals (force:
     * the memory backstop, LM_TILE_Q_MAX queued). Deterministic: the queue alone decides. Returns
     * whether one was renewed. */
    static _lmTQShed(now: number, force: boolean): boolean {
        var Q = Spect._lmTQ, q = Q.q, i, sp, best = null;
        if (!force && Q.shedAt > 0 && now - Q.shedAt < Spect.LM_TILE_RENEW_GAP_MS) return false;
        var out = Q.head;
        for (i = Q.head; i < q.length; i += 5) {
            sp = /** @type {Spect} slot 0: the unit */ ((q[i]) as Spect);
            if (sp.socket !== q[i + 1] || sp.connectionGeneration !== q[i + 2] || (sp.socket && sp._lmTQShut === sp.socket)) {
                Q.dropped++;
                continue;
            }
            sp._lmTQN = 0;
            if (out !== i) { q[out] = q[i]; q[out + 1] = q[i + 1]; q[out + 2] = q[i + 2]; q[out + 3] = q[i + 3]; q[out + 4] = q[i + 4]; }
            out += 5;
        }
        q.length = out;
        if (q.length === Q.head) return false;
        if (force ? q.length - Q.head < 5 * Spect.LM_TILE_Q_MAX : now - /** @type {number} slot 4: the time queued */ ((q[Q.head + 4]) as number) < Spect.LM_TILE_Q_SHED_MS) return false;
        for (i = Q.head; i < q.length; i += 5) {
            sp = /** @type {Spect} slot 0: the unit */ ((q[i]) as Spect);
            if (++sp._lmTQN > (best ? best._lmTQN : 0)) best = sp;
        }
        if (!best) return false;
        var sock = best.socket, gen = best.connectionGeneration, k = Q.head, n = 0;
        /* its messages out, the rest moved up in order (nothing allocated) */
        for (i = Q.head; i < q.length; i += 5) {
            if (q[i] === best && q[i + 1] === sock && q[i + 2] === gen) { n++; continue; }
            if (k !== i) { q[k] = q[i]; q[k + 1] = q[i + 1]; q[k + 2] = q[i + 2]; q[k + 3] = q[i + 3]; q[k + 4] = q[i + 4]; }
            k += 5;
        }
        q.length = k;
        Q.shed += n; Q.renewed++; Q.shedAt = now;
        if (window.lmCounters) { window.lmCounters.inc('tileQRenewals'); window.lmCounters.inc('tileQShed', n); }
        console.warn('[SPECT] Full Map tile ' + best.tile + ' renewed: ' + n + ' of its messages waited too long in the tile queue');
        best._lmTQShut = sock;
        try { if (sock) sock.close(); } catch (e) { }
        return true;
    }

    /** @param {unknown} e what was thrown, or a text */
    /* A packet this connection could not read: counted (_lmDecodeErrors), and at most one
     * warning per connection per minute (a bad stream logged every packet before, or nothing).
     * Any other error is a fault in the handler: logged with its stack, once per message. */
    _lmDecodeError(e: unknown) {
        this._lmDecodeErrors = (this._lmDecodeErrors || 0) + 1;
        if (window.clientProfiler && window.clientProfiler.netOn) window.clientProfiler.net.error(this);
        if (e && typeof e === 'object' && !(e instanceof RangeError)) {
            const seen = this._lmFaultsSeen || (this._lmFaultsSeen = new Set()), key = String(/** @type {{ message?: unknown }} an object thrown */ ((e) as { message?: unknown }).message);
            if (seen.has(key) || seen.size >= 32) return;
            seen.add(key);
            console.error('[SPECT] Unit ' + this.number + ' packet handler error:', e && /** @type {{ stack?: unknown }} an object thrown */ ((e) as { stack?: unknown }).stack ? /** @type {{ stack?: unknown }} */ ((e) as { stack?: unknown }).stack : e);
            return;
        }
        const now = Date.now();
        if (now - (this._lmDecodeWarnAt || 0) < 60000) return;
        this._lmDecodeWarnAt = now;
        console.warn('[SPECT] Unit ' + this.number + ': unreadable packet (' + this._lmDecodeErrors + ' so far):', e && /** @type {{ message?: unknown }} an error (a text has none) */ ((e) as { message?: unknown }).message ? /** @type {{ message?: unknown }} */ ((e) as { message?: unknown }).message : e);
    }

    /** @param {WebSocket} socket @param {ConnectionGeneration} generation */
    onerror(socket: WebSocket, generation: ConnectionGeneration) {
        if (this.socketErrorTimer) clearTimeout(this.socketErrorTimer);
        this.socketErrorTimer = setTimeout(() => {
            this.socketErrorTimer = null;
            if (this.socket !== socket || this.connectionGeneration !== generation) return;
            if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
                socket.close()
                /* lifecycle: closing, its onclose follows */
                this._lmUnitSync('socket close')
            }
        }, 1000)
        console.log('error')
    }

    /** @param {WebSocket} socket @param {ConnectionGeneration} generation */
    onclose(socket: WebSocket, generation: ConnectionGeneration) {
        if (this.socket !== socket || this.connectionGeneration !== generation) return;
        const shouldReconnect = !this.closedByUser;
        this.connectionOpened = false
        this.socket = null;
        /* AUTH-3: the state without a socket written before the focus moves below (lmSetMbUnit's
         * takes reads it: no reconnect timer yet, so FAILED as the flags say; the step at the end
         * writes RECONNECTING once the timer is armed) */
        this._lmUnitSync('socket close');
        /* a kicked/dropped unit kept the focus: the main cell and camera stayed frozen for
         * the whole reconnect backoff. A dropped socket is no death: no game-over menu, the
         * unit reconnects in its slot. A focus this socket's spawn was to take (a choice made
         * while it was dead or unverified) ends with it: the reconnect's spawn takes none.
         * Dead or alive, a unit without a connection cannot keep the focus either (it stayed on
         * the dead unit, also after its last retry, while another player lived): it goes on as
         * for a lost socket (lmMbFallbackUnit 'disconnect': the main player while it plays, else
         * the next player that can be steered, else the main player), whatever "Auto-switch focus
         * after death" says. The slot, profile and retries stay. */
        this._lmFocusOnSpawn = false;
        this._lmFocusWait = 0;
        if (window.multiboxPlayerEnabled !== this.number) this._lmWantFocusAt = 0;
        /* MB-R40: a throw in terminate (a focus switch, a listener) or in a cleanup step skipped
         * the flush, the state reset and the reconnect timer: the unit stayed dead and offline.
         * Each step runs; the first error is reported once they all did. */
        var err = null;
        try {
            if (this.active) this.terminate('disconnect');
            else if (window.multiboxPlayerEnabled === this.number) {
                if (typeof lmMbFallbackUnit === 'function') this._lmFocusTo(lmMbFallbackUnit(this, 'disconnect'), 'disconnect');
                else if (legendmod.play) this._lmFocusTo(0, 'disconnect');
            }
        } catch (e) { err = e; }
        try { if (this.player && typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerDisconnected', this, shouldReconnect ? 'reconnect' : ''); } catch (e) { err = err || e; }
        try { this.flushCellsData() } catch (e) { err = err || e; }
        try { this._lmDropLooks() } catch (e) { err = err || e; }
        try { this.resetConnectionState() } catch (e) { err = err || e; }
        if (err) console.error('[SPECT] Unit ' + this.number + ': error while closing (cleanup done):', err);
        /* a spectator's written state: connecting (the give-up below writes failed) */
        this._lmTileSync();
        console.log('closed')
        if (shouldReconnect) {
            /*
             * Exponential backoff with a cap. Reconnecting every second forever
             * resent a dead/expired token and, after "login elsewhere", kicked
             * the other session every second.
             */
            if (this._openedAt && Date.now() - this._openedAt > 60000) this._reconnectAttempts = 0;
            this._openedAt = 0;
            this._reconnectAttempts = (this._reconnectAttempts || 0) + 1;
            if (this._reconnectAttempts > 8) {
                console.warn('[SPECT] Unit ' + this.number + ' gave up reconnecting after 8 attempts');
                /* lifecycle: closed, no retry (a spectator's slow retry below is no player's) */
                this._lmUnitSync('socket close');
                /* its login popup still open: no socket of it will take the answer, and the wait kept
                 * window.MultiPending, so the main player's own next login went to multibox
                 * (ogario.v4.master.js) */
                if (window.MultiPending === this) this._lmLoginEnd(false);
                /* a spectator stays in spects and holds its slot (a Full Map tile is not opened
                 * again by LM.addSpect); window.lmFullMapRetry reconnects it at once. A1: after
                 * ~2 min of a short outage it stayed failed for good (nothing else reopens it), so
                 * it is tried again every 3 min with a new budget, on this timer (connect() and
                 * closeConnection() clear it: lmFullMapRetry, Full Map off, a server change) */
                if (!this.player) {
                    this._lmTileTo('failed', 'retries over', 'gave up after 8 reconnects');
                    this.reconnectTimer = setTimeout(() => {
                        this.reconnectTimer = null;
                        if (!this._lmPassiveRetryAllowed(generation)) return;
                        this._reconnectAttempts = 0;
                        this._lmRetryPassiveConnect('3m retry', true);
                    }, 180000);
                }
                return;
            }
            var reconnectDelay = Math.min(30000, 1000 * Math.pow(2, this._reconnectAttempts - 1));
            this.reconnectTimer = setTimeout(() => {
                this.reconnectTimer = null;
                if (this.player) {
                    if (!this.closedByUser && this.connectionGeneration === generation) this.connect();
                    return;
                }
                if (!this._lmPassiveRetryAllowed(generation)) return;
                this._lmRetryPassiveConnect('retry', true);
            }, reconnectDelay);
        }
        /* lifecycle: closed, its reconnect on the way (or none) */
        this._lmUnitSync('socket close');
    }

    /** @param {number} generation @returns {boolean} */
    _lmPassiveRetryAllowed(generation: number): boolean {
        if (this.player || this.closedByUser || this.connectionGeneration !== generation || this.socket) return false;
        if (!Array.isArray(window.spects) || window.spects.indexOf(this) < 0) return false;
        if (this.tile != null ? window.lmSpecMode !== 'full' : window.lmSpecMode !== 'ingame') return false;
        var lm = window.legendmod;
        return !!(lm && (!lm._lmSpecEligible || lm._lmSpecEligible()));
    }

    /** @param {string} label @param {boolean} [scheduleSlowOnThrow] @returns {boolean} */
    _lmRetryPassiveConnect(label: string, scheduleSlowOnThrow?: boolean): boolean {
        try {
            this.connect();
            return true;
        } catch (e) {
            /* connect can throw after assigning a socket; closeConnection cleans it and retains the slot. */
            try { this.closeConnection(); } catch (cleanup) {
                console.error('[SPECT] failed ' + label + ' cleanup:', cleanup);
            }
            this.closedByUser = false;
            this._lmTileTo('failed', 'retries over', 'retry could not create socket');
            console.error('[SPECT] ' + label + ' of connection ' + this.number + ' failed:', e);
            if (scheduleSlowOnThrow && !this.reconnectTimer) {
                var gen = this.connectionGeneration;
                this.reconnectTimer = setTimeout(() => {
                    this.reconnectTimer = null;
                    if (!this._lmPassiveRetryAllowed(gen)) return;
                    this._reconnectAttempts = 0;
                    this._lmRetryPassiveConnect('3m retry', true);
                }, 180000);
            }
            return false;
        }
    }

    /* MB-R40: every step runs also when an earlier one throws (a throw in clearAsyncState or
     * flushCellsData left the socket open or the state of the old connection); the first error
     * is thrown again once the connection is closed and reset. */
    closeConnection() {
        this.closedByUser = true
        /* A closed unit must not keep the multibox login slot. */
        if (window.MultiPending === this) window.MultiPending = null
        if (this._multiPendingTimer) { clearTimeout(this._multiPendingTimer); this._multiPendingTimer = null }
        this.connectionGeneration = lmSpectNextGen(this)
        var err = null;
        try { this.clearAsyncState() } catch (e) { err = e; }
        if (this.socket) {
            this.socket.onopen = null;
            this.socket.onmessage = null;
            this.socket.onerror = null;
            this.socket.onclose = null;
            try {
                this.socket.close();
            } catch (error) {
            }
            this.socket = null;
            this.ws = null;
        }
        try { this.flushCellsData() } catch (e) { err = err || e; }
        try { this._lmDropLooks() } catch (e) { err = err || e; }
        try { this.resetConnectionState() } catch (e) { err = err || e; }
        this.closedByUser = true
        /* lifecycle: closed for good (Remove Player, multibox off, a server change, a captcha) */
        this._lmUnitSync('remove');
        this._lmTileSync();
        if (err) throw err;
    }

    flushCellsData() {
        this.isSpectateEnabled = false
        this.isFreeSpectate = false;
        this.ghostCells = /** @type {LmSpectGhost[]} */ (([]) as LmSpectGhost[]);
        //this.indexedCells = {};
        //this.deletefromObject("indexedCells")
        //this.cells = [];
        //this.deleteFromArray("cells")
        /* only this unit's own cells leave playerCellsMulti, from its own index (no scan of
         * all units' cells); also when the world dropped them without removeCell() (main
         * connection flush) */
        this._lmOwnClear();
        //this.food = [];
        //this.viruses = [];
        //this.deleteFromArray("viruses")
        /* only this connection's cells, from its own index (no scan of the world's cells) */
        const ownedCells = typeof lmObsOfSource === 'function' ? lmObsOfSource(this.number) : null;
        if (ownedCells) {
            for (let cell of Array.from(ownedCells)) {
                if (cell.spectator === this.number) cell.removeCell();
                else lmObsUntrack(cell);
            }
        }
        /* its pellets are gone, so the food list forgets this connection too: the number is
         * reused (Full Map off / on, reconnect) and an old "fed last frame" kept the next
         * connection's pellets that came before its orientation was verified out of the list
         * for good (no frame in between: hidden tab, food hidden), and an old transform placed
         * all its pellets again on the first frame (ogario.v4.js lmFoodFrame) */
        if (typeof _lmFood !== 'undefined' && _lmFood) {
            _lmFood.feed.delete(this.number);
            _lmFood.sig.delete(this.number);
            if (_lmFood.stale) _lmFood.stale.delete(this.number);
        }
    }

    /* The shared colours seen on this connection (ogario.v4.js _lmMbLooks, keyed by number and
     * socket generation) end with its socket: they were only dropped with the whole world or at
     * the size cap (which also dropped the live connections' ones), and a new spectator with the
     * same number and generation (Full Map off / on) read the old one's colours. */
    _lmDropLooks() {
        if (typeof _lmMbLooks === 'undefined' || !_lmMbLooks || !_lmMbLooks.size) return;
        var p = this.number + '.';
        _lmMbLooks.forEach(function (v, k) { if (k.lastIndexOf(p, 0) === 0) _lmMbLooks.delete(k); });
    }

    /** @param {ConnectionGeneration} generation */
    /* Removes this connection's cells that came from another socket generation. */
    _lmDropOtherGenerations(generation: ConnectionGeneration) {
        const ownedCells = typeof lmObsOfSource === 'function' ? lmObsOfSource(this.number) : null;
        if (!ownedCells || !ownedCells.size) return;
        for (let cell of Array.from(ownedCells)) {
            if (cell._lmGen !== generation) cell.removeCell();
        }
    }

    /** @returns {this is { socket: WebSocket }} */
    isSocketOpen(): this is { socket: WebSocket } {
        return this.socket !== null && this.socket.readyState === this.socket.OPEN;
    }

    /** @param {number} value its length in bytes @returns {DataView} */
    createView(value: number): DataView {
        return new DataView(new ArrayBuffer(value));


    }

    /** @param {DataView} data @returns {boolean} */
    /* Every caller in this file passes a whole-buffer view (createView, new DataView(u8.buffer),
     * the 226 answer is a new createView): data.buffer is exactly its bytes and goes as it is, no
     * copy. A view on a part of a bigger buffer (byteOffset / byteLength) sends only its own bytes
     * (the whole backing buffer put the bytes before and after it on the wire). sendMessage has
     * already enciphered the view in place (it steps the key once this returns true): the slice is
     * of those bytes. true when the bytes were handed to the open socket (queued there: no proof
     * the server took them), false when nothing went out: a socket not open, no view, or a send
     * that threw (WebSocket.send throws when it takes nothing). */
    sendBuffer(data: DataView): boolean {
        if (!this.isSocketOpen()) return false;
        return lmSendViewBytes(this.socket, data);
    }

    /** @param {DataView} message @returns {boolean} */
    /* true when the message was queued on the open socket (sendBuffer). Nothing goes out on a
     * socket that is not open, or before the client key on a socket with the cipher: then the key
     * is not stepped either (it steps once per message that goes out, as the server's does): it
     * steps only after sendBuffer took the message (a send that threw stepped it for nothing). */
    sendMessage(message: DataView): boolean {
        if (!this.isSocketOpen()) return false;
        return lmSendCipherSequence(this, message, !!(this.connectionOpened && this.integrity), false);
    }

    /** @param {number} action the opcode @returns {boolean} */
    /* MB-R31: true when the action went out (sendMessage), false when nothing was sent, so a
     * caller commits its state (spectate flags, the cursor loop) only after a real send. A split
     * that went out (17; 28 / 26 / 27 on private servers) is told to the merge timing state
     * (MergeTimerController.onSplitRequest), as the main client's */
    sendAction(action: number): boolean {
        if (!this.isSocketOpen()) {
            return false;
        }
        const view = this.createView(1);
        view.setUint8(0, action);
        const sent = this.sendMessage(view);
        if (sent && (action === 17 || (action >= 26 && action <= 28)) && window.MergeTimerController && typeof window.MergeTimerController.onSplitRequest === 'function') window.MergeTimerController.onSplitRequest(this);
        return sent;
    }

    /** @param {boolean} [releaseOnly] */
    /*
     * If the multibox login popup is cancelled or blocked, window.MultiPending
     * stayed set and hijacked the next MAIN login. Release it after 60 s and let
     * this unit play as guest.
     */
    _armMultiPendingTimeout(releaseOnly?: boolean) {
        var spect = this;
        if (this._multiPendingTimer) clearTimeout(this._multiPendingTimer);
        this._multiPendingTimer = setTimeout(function () {
            spect._multiPendingTimer = null;
            if (window.MultiPending === spect) console.warn('[SPECT] Multibox login not completed; continuing as guest');
            /* only on the socket that waited (a later one sent its nick itself) */
            spect._lmLoginEnd(!releaseOnly);
        }, 60000);
    }
    /** @param {string} provider */
    /* this socket and slot wait for the login popup of provider (MultiTokenReady takes its answer
     * only for them); _lmPendId names this request: the popup takes it when it opens (lmMbLoginReq) */
    _lmPendLogin(provider: string) {
        var prev = window.MultiPending
        window.MultiPending = this
        this._lmPendId = (this._lmPendId || 0) + 1
        this._lmPendProv = provider || null
        this._lmPendGen = this.connectionGeneration
        this._lmPendEpoch = this.slotEpoch
        this._armMultiPendingTimeout()
        /* lifecycle: this unit waits for its login; another one that waited does not any more */
        if (prev && prev !== this && typeof prev._lmUnitSync === 'function') prev._lmUnitSync('login end')
        this._lmUnitSync('hello')
    }
    /** @returns {boolean} */
    /* the socket and slot that opened the login popup are still this unit's (no reconnect, no
     * removal, the slot not given to another unit since) */
    _lmPendBound(): boolean {
        return !this.closedByUser && this._lmPendGen === this.connectionGeneration && this._lmPendEpoch === this.slotEpoch &&
            (!this.slotId || typeof lmMbPlayers === 'undefined' || !lmMbPlayers || lmMbPlayers.isCurrent(this));
    }
    /** @param {boolean} guest @returns {boolean} */
    /* The login popup of this unit ended without a token (cancelled, blocked, 60 s): the login is
     * free for the main player again, the timer goes, and with guest the socket that asked plays
     * as guest (a later socket of it, a removed unit: nothing sent). */
    _lmLoginEnd(guest: boolean): boolean {
        if (window.MultiPending !== this) return false;
        window.MultiPending = null;
        if (this._multiPendingTimer) { clearTimeout(this._multiPendingTimer); this._multiPendingTimer = null; }
        var bound = this._lmPendBound();
        /* a token that still comes for this popup is not sent (MultiTokenReady): it plays as guest */
        this._lmPendGen = -1;
        this._lmUnitSync('login end');
        if (guest && bound) this._lmSpawn('hello');
        return true;
    }

    /** @returns {boolean} */
    /* The server takes a spawn on this socket: open, its handshake (254 / 255) sent, and on agar.io
     * its cipher (opcode 241) and hello (242) read. Before that a spawn was dropped by sendMessage
     * (no client key) and still counted for the 2 s limit, so the hello's own spawn came late. */
    /** @returns {LmElStartupStage} */
    _lmElStartupStage(): LmElStartupStage {
        if (this.active === true) return this.transformReady() ? 'alive' : 'alive-unplaced';
        if (!this.isSocketOpen()) return 'socket-not-open';
        if (!this.connectionOpened || (this.integrity && (!this.clientKey || this._lmHello !== true))) return 'handshake-not-ready';
        if (!this.mapOffsetFixed) return 'no-valid-border';
        if (this._lmDeadIdle && this._lmHasSpawned &&
            this._lmIdleReq !== this.connectionGeneration) return 'dead-idle';
        if (this._lmSpawnGen !== this.connectionGeneration) return 'spawn-not-sent';
        return this.playerCellIDs.length ? 'waiting-owned-record' : 'waiting-owned-id';
    }
    /** @param {number} now @returns {boolean} */
    _lmElInitialPending(now: number): boolean {
        return this._lmServerType === 'expandingland' &&
            !this.integrity && this.player === true && !this.active &&
            !(this._lmLife > 0) &&
            this.connectionGeneration > 0 &&
            this._lmSpawnGen === this.connectionGeneration &&
            this.isSocketOpen() &&
            now - (this._lmLastSpawnReq || 0) >= 0 &&
            now - (this._lmLastSpawnReq || 0) < 4000 &&
            !this._lmElSpawnNotice;
    }
    _lmClearElStartupTimer() {
        if (this._lmElStartupTimer != null) clearTimeout(this._lmElStartupTimer);
        this._lmElStartupTimer = null;
    }
    /** @param {boolean} [fromElapsed] */
    _lmArmElStartupNotice(fromElapsed?: boolean) {
        if (fromElapsed && this._lmElStartupTimer != null) return;
        this._lmClearElStartupTimer();
        if (this._lmServerType !== 'expandingland' ||
            !this.player || this.closedByUser || !this.socket ||
            (this._lmDeadIdle && this._lmHasSpawned &&
             (typeof defaultmapsettings === 'undefined' || defaultmapsettings.mbAutoRespawn !== true) &&
             this._lmIdleReq !== this.connectionGeneration)) return;
        const sock = this.socket;
        const gen = this.connectionGeneration;
        const epoch = this.slotEpoch;
        const life = this._lmLife;
        const delay = fromElapsed && this.timeStarted ? Math.max(0, 4000 - (Date.now() - this.timeStarted)) : 4000;
        const id = setTimeout(() => {
            if (this._lmElStartupTimer !== id) return;
            this._lmElStartupTimer = null;
            if (this.closedByUser || this.socket !== sock ||
                this.connectionGeneration !== gen || this.slotEpoch !== epoch ||
                this.active || this._lmLife !== life || this.annoucementTold ||
                (this._lmDeadIdle && this._lmHasSpawned)) return;
            if (this.slotId && typeof lmMbPlayers !== 'undefined' &&
                lmMbPlayers && !lmMbPlayers.isCurrent(this)) return;
            this.annoucementTold = true;
            if (window._lmProtocolAuditEnabled) {
                console.warn('[MB startup]', {
                    slot: this.slotId,
                    generation: gen,
                    stage: this._lmElStartupStage(),
                    integrity: this.integrity,
                    handshake: this.connectionOpened,
                    border: this.mapOffsetFixed,
                    spawnSent: this._lmSpawnGen === gen,
                    ownIds: this.playerCellIDs.length,
                    owned: this.getOwnPlayerCells().length,
                    badUpdates: this._lmBadUpdates || 0,
                    refusal: this._lmElSpawnNotice ? this._lmElSpawnNotice.kind : null
                });
            }
            if (typeof toastr !== 'undefined') toastr.warning('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.spSlowStart'));
        }, delay);
        this._lmElStartupTimer = id;
    }
    _lmSpawnReady(): boolean {
        if (!this.isSocketOpen() || this.connectionOpened !== true) return false;
        if (this.integrity && (!this.clientKey || this._lmHello !== true)) return false;
        if (this._lmServerType === 'expandingland' && !this.integrity) {
            return this.mapOffsetFixed === true;
        }
        return true;
    }
    /** @returns {boolean} */
    _lmTryElInitialSpawn(): boolean {
        if (this._lmServerType !== 'expandingland' ||
            this.integrity || this.player !== true ||
            this.active === true || this.closedByUser ||
            !this.mapOffsetFixed || !this._lmSpawnReady() ||
            this._lmSpawnGen === this.connectionGeneration) return false;
        if (this._lmDeadIdle && this._lmHasSpawned &&
            (typeof defaultmapsettings === 'undefined' || defaultmapsettings.mbAutoRespawn !== true) &&
            this._lmIdleReq !== this.connectionGeneration) return false;
        return this._lmSpawn('hello');
    }
    /** @param {'hello' | 'login' | 'auto' | 'manual'} kind @returns {boolean} */
    /* The one eligibility test of every spawn kind (_lmSpawn, so also the game over _lm102, the
     * death's recovery _lmArmAutoResp and respawn): its socket takes a spawn (_lmSpawnReady: on
     * agar.io only after its hello), and a background or asked-for respawn ('auto', 'manual') not
     * while this socket's login popup is open (_lmPendBound): the login answer, or the guest
     * fallback when the popup ends (_lmLoginEnd), is that spawn, also for a respawn asked for
     * meanwhile (_lmDeadIdle false). The socket's own spawns ('hello', 'login': the hello, a
     * private server's border, the login answer, the guest fallback) end that wait and go. */
    _lmSpawnOk(kind: 'hello' | 'login' | 'auto' | 'manual'): boolean {
        if (!this._lmSpawnReady()) return false;
        return !((kind === 'auto' || kind === 'manual') && window.MultiPending === this && this._lmPendBound());
    }
    /** @param {'hello' | 'login' | 'auto' | 'manual'} kind @returns {boolean} */
    /*
     * One spawn request (handleSendNick: opcode 0 with the nick) of this unit, by kind:
     *   'hello'  the first spawn on a socket: the server's hello (242, private servers the border),
     *            the end of a login without a token, the guest fallback of a login. On a socket
     *            after a lost one (reconnect) a unit that was dead with "Background auto-respawn"
     *            off stays dead (it came back alive on every reconnect); a living one comes back.
     *   'login'  the server's answer to this socket's login (opcode 102 after the token): the
     *            same rule as 'hello'.
     *   'auto'   the server's game over (102 type 62) or the death's fallback: Background
     *            auto-respawn (mbAutoRespawn).
     *   'manual' respawn() (Tab, roster, Respawn): always, the setting is for background deaths.
     * Only when its socket takes it (_lmSpawnOk). At most one every 2 s (_lmSpawnWait), except the
     * socket's first ('hello' or 'login' before any spawn went out on this socket, _lmSpawnGen: the
     * last request may be the old socket's). Never while it lives
     * (sendNick sends none then). Returns true only when the request was queued on the socket
     * (handleSendNick: a socket not open, before its client key or a send that threw sends none):
     * only that one takes the 2 s limit, ends the dead wait and the death's pending recovery (the
     * fallback, a deferred game over or respawn) and marks the death recovered (_lmRecovered); a
     * request that did not go out changes nothing.
     */
    _lmSpawn(kind: 'hello' | 'login' | 'auto' | 'manual'): boolean {
        if (!this.player || this.active) return false;
        if (kind === 'manual' && this._lmElInitialPending(Date.now())) return false;
        if (this._lmServerType === 'expandingland' && !this.integrity) {
            if ((kind === 'hello' || kind === 'login') &&
                this._lmSpawnGen === this.connectionGeneration) return false;
            if (kind === 'auto' && !(this._lmLife > 0)) return false;
        }
        var now = Date.now(), /** @type {Partial<LmSettingsValues>} */ ms: Partial<LmSettingsValues> = typeof defaultmapsettings !== 'undefined' && defaultmapsettings || {};
        if (kind === 'auto' && ms.mbAutoRespawn !== true) return false;
        /* the event of this request in the lifecycle table (lmMbPlayers.unitTable) */
        var why = kind === 'hello' ? 'hello' : kind === 'login' ? 'login answer' : kind === 'auto' ? 'auto-respawn' : 'respawn';
        /* the lifecycle gate (lmMbPlayers.unitCan), before any flag changes: a unit removed or failed,
         * or no longer in its slot, sends no spawn (a stray event or an old socket's timer revives none) */
        var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers;
        if (reg && typeof reg.unitCan === 'function' && !reg.unitCan(this, why, this._lmLife > 0 ? reg.ST.RESPAWN_REQUESTED : reg.ST.SPAWN_REQUESTED)) return false;
        if ((kind === 'hello' || kind === 'login' || kind === 'manual') && this._lmSelectionObsolete()) return false;
        /* a respawn asked for that lifted the dead wait is for its own connection attempt only
         * (respawn, _lmIdleReq): another socket's hello / login answer finds the unit dead again
         * (a drop and reconnect spawned a dead unit nobody asked for) */
        if ((kind === 'hello' || kind === 'login') && this._lmIdleReq && this._lmIdleReq !== this.connectionGeneration) {
            this._lmIdleReq = 0;
            this._lmDeadIdle = true;
            this._lmUnitSync(why);
        }
        if ((kind === 'hello' || kind === 'login') && this._lmDeadIdle && this._lmHasSpawned && ms.mbAutoRespawn !== true) return false;
        if (!this._lmSpawnOk(kind)) return false;
        /* only the socket's first spawn skips the 2 s limit: a 'hello' after a spawn that went
         * out on this socket (_lmSpawnGen: a repeated hello, a later guest fallback) waits for it.
         * The login answer is that first spawn of a socket that logged in (its hello sent the token,
         * no spawn): refused inside the limit of the last socket's request, nothing waited for it
         * and the respawn asked for was lost (AUTH-1 L1). Who may spawn is decided above (MB-R12). */
        if (!((kind === 'hello' || kind === 'login') && this._lmSpawnGen !== this.connectionGeneration) && this._lmSpawnWait(now) > 0) return false;
        if (!this.handleSendNick()) return false;
        this._lmSpawnGen = this.connectionGeneration;
        this._lmElSpawnNotice = null;
        this._lmLastSpawnReq = now;
        this._lmDeadIdle = false;
        this._lmIdleReq = 0;
        this._lmRespAuth = null;
        /* a spawn went out: the death's fallback (or a respawn waiting for the limit) has nothing
         * left to do; one automatic recovery per death (the game over and the fallback do not both
         * spawn it, nor do they after the player's own respawn) */
        this._lmCancelAutoResp();
        /* the death this request recovers: the life that ended, on this socket (_lmRecovered). The
         * first spawn of a unit that never lived (a socket's hello or login answer) recovers none. */
        this._lmAutoRespFor = (kind === 'hello' || kind === 'login') && !(this._lmLife > 0) ? undefined : this._lmLife || 0;
        this._lmAutoRespGen = this.connectionGeneration;
        this._lmUnitSync(why);
        return true;
    }
    /** @returns {boolean} */
    /* The unit's current death (dead after life _lmLife) already got a spawn request that went out
     * on this socket (_lmSpawn, any kind): its automatic recovery is done, a later or repeated game
     * over asks for nothing (_lm102Kind). Queued on the socket is no proof the server spawns it: the
     * player may ask again (respawn) once the 2 s limit allows, never an automatic retry. A new life
     * or another socket (connectionGeneration) starts clean. The protocol carries no id of a death
     * or of a request: a game over is matched to this life by the client's own life count only. */
    _lmRecovered(): boolean {
        return this._lmAutoRespFor !== undefined && this._lmAutoRespFor === (this._lmLife || 0) && this._lmAutoRespGen === this.connectionGeneration;
    }
    /** @param {number} now @returns {number} */
    /* ms until a spawn request other than a socket's first may go (0: now): one every
     * LM_MB_SPAWN_GAP_MS, the one rule of _lmSpawn and of the death's fallback (_lmArmAutoResp) */
    _lmSpawnWait(now: number): number {
        return Math.max(0, (this._lmLastSpawnReq || 0) + LM_MB_SPAWN_GAP_MS + 1 - now);
    }
    /** @param {number} [delay] @param {'auto' | 'manual'} [kind] @returns {boolean} */
    /*
     * The unit's own death on this socket (opcode 16, its last own cell gone): Background
     * auto-respawn came only from the server's game over (102 type 62). If none comes for this
     * socket within LM_MB_AUTORESP_FALLBACK_MS, one auto-respawn of its own: once per death, never
     * a loop, with the rules of _lmSpawn. It goes at the later of that wait (delay: another one,
     * 0 for a game over that came inside the 2 s limit, _lm102) and the first ms the 2 s limit
     * allows (_lmSpawnWait), so a death soon after a spawn request still gets it. When it runs it
     * is checked again; the limit moved meanwhile: it waits once more until then, never again.
     * A spawn request that went out, a new socket, a close or removal (clearAsyncState), a slot
     * given to another unit, a new life, Background auto-respawn off or a login popup open for
     * this socket: nothing.
     * kind 'manual': the player's respawn asked for inside the 2 s limit (respawn), on the same one
     * timer: sent at the first ms the limit allows, also with Background auto-respawn off. It takes
     * the place of the death's automatic recovery (its request satisfies that one) and is never
     * replaced by it. Refused when it runs (the send failed, the limit moved twice) it ends the
     * focus it was to take (_lmFocusDrop); the login popup open for this socket: the login answer
     * spawns it. A new life, socket, close or removal ends it as above (a respawn asked for is for
     * its own socket only: the next socket's hello leaves it dead with Background auto-respawn
     * off, _lmIdleReq).
     */
    _lmArmAutoResp(delay?: number, kind?: 'auto' | 'manual'): boolean {
        var manual = kind === 'manual';
        /* the player's pending respawn is this death's recovery too */
        if (!manual && this._lmManualPend()) return true;
        this._lmCancelAutoResp();
        var /** @type {Partial<LmSettingsValues>} */ ms: Partial<LmSettingsValues> = typeof defaultmapsettings !== 'undefined' && defaultmapsettings || {};
        /* the lifecycle event: the player's respawn or the death's automatic one (lmMbPlayers.unitTable) */
        var why = manual ? 'respawn' : 'auto-respawn';
        if (!this.player || this.active || this.closedByUser || !this.socket || (!manual && ms.mbAutoRespawn !== true)) {
            this._lmUnitSync(why);
            return false;
        }
        kind = manual ? 'manual' : 'auto';
        var sock = this.socket, gen = this.connectionGeneration, life = this._lmLife, epoch = this.slotEpoch, again = true, id = 0;
        /* each run, then the state its end left (a spawn sent, waiting again, or refused) */
        var tick = () => {
            run();
            this._lmUnitSync('request refused');
        };
        var run = () => {
            /* obsolete: a timer cancelled or replaced since (its own id no longer armed), another
             * socket or slot, a new life */
            if (this._lmAutoRespTimer !== id) return;
            this._lmAutoRespTimer = null;
            if (this.closedByUser || this.socket !== sock || this.connectionGeneration !== gen || this.slotEpoch !== epoch || this.active || this._lmLife !== life) return;
            if (this.slotId && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && !lmMbPlayers.isCurrent(this)) return;
            if (manual && this._lmSelectionObsolete()) return;
            if (!this._lmSpawnOk(kind)) return;
            var wait = this._lmSpawnWait(Date.now());
            if (wait > 0) {
                if (again) { again = false; id = this._lmAutoRespTimer = setTimeout(tick, wait); return; }
            } else if (this._lmSpawn(kind)) return;
            /* the respawn asked for went nowhere: the focus it was to take ends with it */
            if (manual) this._lmFocusDrop();
        };
        id = this._lmAutoRespTimer = setTimeout(tick, Math.max(delay === undefined ? LM_MB_AUTORESP_FALLBACK_MS : delay, this._lmSpawnWait(Date.now())));
        this._lmRespKind = kind;
        this._lmUnitSync(why);
        return true;
    }
    _lmCancelAutoResp() {
        if (this._lmAutoRespTimer) clearTimeout(this._lmAutoRespTimer);
        this._lmAutoRespTimer = null;
        this._lmRespKind = '';
    }
    /** @returns {boolean} */
    /* the player's respawn waits for the 2 s limit (_lmArmAutoResp 'manual') */
    _lmManualPend(): boolean {
        return !!this._lmAutoRespTimer && this._lmRespKind === 'manual';
    }
    /* The focus this unit's spawn was to take (respawn, application._lmMbFocus: lmMbPendingUnit)
     * ends: the respawn asked for ended without a request (refused at once or when it ran), so it
     * holds no later choice back. The unit in focus keeps its grace (_lmWantFocusAt, 25 s:
     * beforecalculation), as at its death (terminate). */
    _lmSelectionObsolete(): boolean {
        if (!this._lmRespAuth || this._lmRespAuth.origin !== 'selection') return false;
        var ra = this._lmRespAuth;
        var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers;
        var seqNow = reg ? reg.selectCount : undefined;
        var stillChosen = window.multiboxPlayerEnabled === this.number || !!this._lmFocusOnSpawn || !!this._lmFocusWait;
        if (ra.slotEpoch === this.slotEpoch && (this._lmLife || 0) === ra.life &&
            (ra.selectionSeq === undefined || seqNow === undefined || seqNow === ra.selectionSeq || stillChosen)) {
            return false;
        }
        this._lmRespAuth = null;
        this._lmIdleReq = 0;
        if (this._lmHasSpawned) this._lmDeadIdle = true;
        this._lmUnitSync('request refused');
        return true;
    }
    _lmCancelSelectionResp() {
        if (!this._lmRespAuth || this._lmRespAuth.origin !== 'selection') return;
        this._lmRespAuth = null;
        if (this._lmManualPend()) this._lmCancelAutoResp();
        if (this._lmIdleReq) this._lmIdleReq = 0;
        if (!this.active && this._lmHasSpawned && !this._lmAutoRespTimer) this._lmDeadIdle = true;
        this._lmUnitSync('request refused');
    }
    _lmFocusDrop() {
        this._lmFocusOnSpawn = false;
        this._lmFocusWait = 0;
        this._lmRespAuth = null;
        if (window.multiboxPlayerEnabled !== this.number) this._lmWantFocusAt = 0;
        /* the dead wait that respawn lifted for this request is back (_lmIdleReq) */
        if (this._lmIdleReq) {
            this._lmIdleReq = 0;
            this._lmDeadIdle = true;
        }
        this._lmUnitSync('request refused');
    }
    /** @param {string} why */
    /* The unit's lifecycle state (_lmUnitState) written as its flags now give it (lmMbPlayers.unitSync,
     * the one writer, mb-players.js): called right where those flags change, why naming the event
     * (lmMbPlayers.unitTable). A player only; nothing without the registry (an older page). */
    _lmUnitSync(why: string) {
        if (this.player === true && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.unitSync === 'function') lmMbPlayers.unitSync(this, why);
    }
    /** @param {number} [now] */
    /* AUTH-3: a spectator's (Full Map tile, in-game spectator) written state (_lmTileState) as its
     * inputs give it now (_lmTileStateNow, the one writer _lmTileTo, why 'view'), called where they
     * change: its socket opens or closes (onopen, onclose, closeConnection), a whole world update
     * (updateCells: fresh, calibrated, arrived) and the tile tick (100 ms: what only time changes,
     * a view or camera getting old, the stall, its renewal). Before, only lmFullMapHealth wrote it
     * (when read). Nothing for a player (P2-P6: _lmUnitSync). */
    _lmTileSync(now?: number) {
        if (!this.player) this._lmTileStateNow(now);
    }
    /** @param {number | Spect} target @param {LmMbSelectWhy} why */
    /* An automatic focus change of this unit's (its death, a lost socket, a focus due later): the
     * selection operation (lmMbPlayers.selectPlayer, never a spawn) to target, a connection number
     * (0: the main player) or a unit object (itself: a late call of a unit gone, its number given
     * to a new one, takes nothing); lmSetMbUnit itself without the registry (an older page). */
    _lmFocusTo(target: number | Spect, why: LmMbSelectWhy) {
        var obj = typeof target === 'object' && target ? target : null;
        if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.selectPlayer === 'function') lmMbPlayers.selectPlayer(obj || (target ? getActiveSpect(/** @type {number} not an object: a number */ ((target) as number)) : null), why);
        else if (obj) lmSetMbUnit(obj.number, obj);
        else lmSetMbUnit(/** @type {number} not an object: a number */ ((target) as number));
    }
    /* ClearAll (18) / ClearOwned (20) on this socket emptied the own cells of a living unit: a
     * world reset, not a death (it was: the next world update found no own cell, terminate
     * 'death', playerDied, the focus moved on, the auto-respawn armed and the menu showed) */
    _lmWorldReset() {
        if (!this.player || !this.active) return;
        this._lmResetGen = this.connectionGeneration;
        this._lmResetAt = Date.now();
        this._lmUnitSync('world reset');
    }
    /** @param {boolean} force @returns {boolean} */
    /* After a world update (opcode 16): a living unit with no own cell left is lost (its death),
     * except within LM_MB_RESET_MS of a world reset of this socket (_lmWorldReset), whose cells
     * come back (as the main player's: no death without an own cell taken). force: its game over
     * (_lm102), the death after all. Per packet: no allocation. */
    _lmOwnLost(force: boolean): boolean {
        if (!this.player || !this.active) return false;
        if (this.getOwnPlayerCells().length !== 0) {
            if (this._lmResetGen) {
                this._lmResetGen = 0;
                this._lmUnitSync('cells back');
            }
            return false;
        }
        if (!force && this._lmResetGen && this._lmResetGen === this.connectionGeneration && Date.now() - /** @type {number} set with _lmResetGen */ ((this._lmResetAt) as number) < LM_MB_RESET_MS) return false;
        this._lmResetGen = 0;
        console.log('[SPECT] Multibox Player ' + this.number + ' lost');
        /* dead until a respawn: a reconnect does not bring it back with Background auto-respawn off (_lmSpawn) */
        this._lmDeadIdle = true;
        this.terminate();
        this._lmUnitSync(force ? 'game over' : 'world update');
        this._lmArmAutoResp();
        return true;
    }
    /** @param {unknown} type @returns {'' | 'login' | 'auto'} */
    /* Opcode 102 (protobuf): which spawn it asks for, by its type ('' none). The game over (62) is
     * a death: Background auto-respawn; the login answer (11) spawns; before the first life any
     * other answer to this socket's token too (a refused login plays as guest, as every 102 did).
     * Pong (31), disconnect (20), server going offline (34), unreadable or unrelated packets never. */
    _lm102Kind(type: unknown): '' | 'login' | 'auto' {
        if (!this.player || typeof type !== 'number' || !(type >= 0)) return '';
        if (this._lmServerType === 'expandingland' && !this.integrity) {
            if (type !== 62 || !(this._lmLife > 0)) return '';
        }
        /* living (the game over came before the update that took its last cell): not for this
         * life, its death then has its own (the fallback); dead: this death already got a spawn
         * request on this socket (the fallback, an earlier game over, the player's respawn, the
         * hello: _lmRecovered), a late or repeated game over */
        if (type === 62) return this.active || this._lmRecovered() ? '' : 'auto';
        if (type === 11) return 'login';
        if (type === 20 || type === 31 || type === 34) return '';
        return !this._lmHasSpawned && this.accessTokenSent ? 'login' : '';
    }
    /** @param {number} type @param {LmSpect102At | null} [at] @returns {boolean} */
    /* A 102 of this socket, by its type (_lm102Kind). at: the unit when a compressed one came (case
     * 102: its life, whether it lived), for the decision made once it is inflated: a game over read
     * while the unit lived, or before a life that began since, is not the death found now (as a
     * game over read while it lives, above). Other types (the login answer) go as they are. The
     * dead wait, the 2 s limit, the recovery mark and its timer change only for a game over that is
     * this death's and whose spawn the socket takes (_lmSpawnOk: before the hello, or while this
     * socket's login popup is open, the hello / login answer spawns it): a repeated or late one
     * leaves them as they are. */
    _lm102(type: number, at?: LmSpect102At | null): boolean {
        /* a game over while a world reset left the living unit without own cells: its death (the
         * world updates waited for its cells, _lmOwnLost), then this game over as for any death.
         * MB-R33: one of an earlier life (inflated late) ends nothing, before any change; only a
         * reset of this socket's generation is that authority (a same-life one read while it
         * lived still ends this reset's life; outside a reset the at.active guard below holds). */
        if (type === 62) {
            if (at && at.life !== (this._lmLife || 0)) return false;
            if (this._lmResetGen && this._lmResetGen === this.connectionGeneration && this._lmOwnLost(true)) at = null;
        }
        if (type === 11) this._lmLoginAnswered = true;
        /* disconnect (20) after this socket's token and before its login answer: the server refused
         * that token (invalid, expired). The cached one (the other provider's, never the main
         * player's) was sent again on every reconnect for 45 min and the unit ended offline: it is
         * dropped and this unit's next hello plays as guest (getTheOppositeSocialToken). */
        if (type === 20 && this.player && this.accessTokenSent && !this._lmLoginAnswered && typeof master !== 'undefined' && master) {
            if (master.context === 'facebook') master.accessTokenGPlus = null;
            else if (master.context === 'google') master.accessTokenFB = null;
            this._lmGuestNext = true;
        }
        var kind = this._lm102Kind(type);
        if (!kind) return false;
        if (type === 62 && at && (at.active || at.life !== (this._lmLife || 0))) return false;
        if (!this._lmSpawnOk(kind)) return false;
        /* the server ended this life: it waits dead (a reconnect does not bring it back with
         * Background auto-respawn off), unless the player asked for its respawn, which waits for
         * the 2 s limit */
        if (type === 62 && !this._lmManualPend()) {
            this._lmDeadIdle = true;
            this._lmUnitSync('game over');
        }
        /* the spawn that went out ends the death's fallback (_lmSpawn) */
        if (this._lmSpawn(kind)) return true;
        /* a game over inside the 2 s limit: the death's one auto-respawn is kept, moved to the first
         * ms the limit allows; the new life of a spawn asked for meanwhile ends it (refused for
         * another reason: an armed fallback stays as it is; a respawn waiting stays the one) */
        if (kind === 'auto' && this._lmSpawnWait(Date.now()) > 0) this._lmArmAutoResp(0);
        return false;
    }

    //spects[0].sendGplusToken(master.accessToken)
    getTheOppositeSocialToken() {
        if (this._lmServerType === 'expandingland' && !this.integrity) {
            this._lmTryElInitialSpawn();
            return;
        }
        /* the login popup of an earlier socket of this unit and slot is still open (its socket
         * dropped, this is the reconnect): this socket takes over that request (the popup's answer
         * is sent here, lmMbLoginDone) instead of a second popup, whose request made the answer of
         * the one on screen go nowhere. The 60 s guest fallback runs for this socket now. */
        if (window.MultiPending === this && this._lmPendEpoch === this.slotEpoch && this._lmPendGen !== -1 &&
            this._lmPendGen !== this.connectionGeneration && !this.closedByUser) {
            this._lmPendGen = this.connectionGeneration;
            this._armMultiPendingTimeout();
            this._lmUnitSync('hello');
        }
        /* once per socket: not after its token went out (sendAccessToken), while its own login
         * popup is open, or after its first spawn (_lmSpawn): a repeated hello or a late 103
         * sends no token again, opens no second popup and no second guest spawn */
        if (this.accessTokenSent || this._lmSpawnGen === this.connectionGeneration || (window.MultiPending === this && this._lmPendBound())) return;
        /* the server refused this unit's token on its last socket (_lm102, 102 type 20): this hello
         * plays as guest once; the next one logs in again (the popup, the cache being empty) */
        if (this._lmGuestNext) {
            this._lmGuestNext = false;
            this._lmSpawn('hello');
            return;
        }
        /* Google id_tokens live 1 h and FB tokens 1-2 h: drop cached multibox tokens
         * older than 45 min so the login flow runs again instead of resending a dead one. */
        var maxTokenAge = 45 * 60 * 1000;
        if (master.accessTokenGPlus && !(Date.now() - (master.accessTokenGPlusAt || 0) < maxTokenAge)) master.accessTokenGPlus = null;
        if (master.accessTokenFB && !(Date.now() - (master.accessTokenFBAt || 0) < maxTokenAge)) master.accessTokenFB = null;
        if (master.context === "facebook") {
            if (master.accessTokenGPlus) {
                MultiTokenReady(this)
            } else {
                /* no Google login button (master-oauth.js checks it too): the click threw after the
                 * login wait was set (window.MultiPending held until its 60 s timer). Guest instead. */
                var gBtn = document.getElementById("gplusLogin")
                if (!gBtn) {
                    console.warn('[SPECT] Google login button #gplusLogin was not found; the multibox unit plays as guest')
                    this._lmSpawn('hello')
                    return
                }
                this._lmPendLogin("google")
                gBtn.click()
                //this.handleSendNick()
                console.log('[SPECT] Login Tokens - Main: Facebook, Multi: Google')
            }
        } else if (master.context === "google") {
            if (master.accessTokenFB) {
                MultiTokenReady(this)
            } else if (!(window.FB && typeof window.FB.login === "function")) {
                /* Facebook SDK not available (blocked): master.facebookLogin() would show a
                 * blocking alert inside the socket handler. Play this unit as guest. */
                if (!this._fbUnavailableToastShown && typeof toastr !== "undefined") {
                    this._fbUnavailableToastShown = true;
                    toastr.warning('<b>[' + lmT('game2.tag.multibox') + ']:</b> ' + lmT('game2.spFbGuest'));
                }
                this._lmSpawn('hello')
            } else {
                this._lmPendLogin("facebook")
                master.facebookLogin()
                console.log('[SPECT] Login Tokens - Main: Google, Multi: Facebook')
            }
            //this.handleSendNick()
        } else if (!master.context) {
            //this.sendGplusToken(localStorage.getItem("accessTokenGPlus"))
            console.log('[SPECT] Login Tokens - Main: No, Multi: No')
            this._lmSpawn('hello')
        } else {
            console.log('[SPECT] Login Tokens - Main: No, Multi: No')
            this._lmSpawn('hello')
        }
    }

    /** @param {string} token */
    sendFbToken(token: string) {
        this.sendAccessToken(token, 2);
    }

    /** @param {string} token */
    sendGplusToken(token: string) {
        this.sendAccessToken(token, 4);
    }

    /** @param {string} shapes the token @param {number} options the provider (2 Facebook, 4 Google) @param {number} [oW] the opcode */
    sendAccessToken(shapes: string, options: number, oW?: number) {
        if (!this.integrity) {
            return
        }
        if (this.accessTokenSent) {
            return;
        }
        /* not on a closed socket or before its cipher (sendMessage drops it there): marked as
         * sent, that socket never logged in */
        if (!this.isSocketOpen() || !this.connectionOpened || !this.clientKey) {
            return;
        }
        if (!oW) {
            oW = 102;
        }
        const curr = shapes.length;
        const count = legendmod.clientVersionString.length;
        /** @type {number[] | Uint8Array} */
        let data: number[] | Uint8Array = [oW, 8, 1, 18];
        application.writeUint32(data, curr + count + 23);
        data.push(8, 10, 82);
        application.writeUint32(data, curr + count + 18);
        data.push(8, options, 18, count + 8, 8, 5, 18, count);
        let prev = 0;
        for (; prev < count; prev++) {
            data.push(legendmod.clientVersionString.charCodeAt(prev));
        }
        data.push(24, 0, 32, 0, 26);
        application.writeUint32(data, curr + 3);
        data.push(10);
        application.writeUint32(data, curr);
        prev = 0;
        for (; prev < curr; prev++) {
            data.push(shapes.charCodeAt(prev));
        }
        data = new Uint8Array(data);
        const raw_basefont = new DataView(data.buffer);
        if (this.sendMessage(raw_basefont) !== true) return;
        /* Servers no longer send 103, so mark the token as sent here (as the main
         * client does); re-sending it on an authenticated socket gets it kicked.
         * resetConnectionState() clears it for the next connection. */
        this.accessTokenSent = true;
    }

    sendCursor() {
        if (this.positionController) clearInterval(this.positionController);
        this.positionController = setInterval(() => {
            /* role timing (clientProfiler.net; off: this one check): this timer's delay and, for the
             * unit in control, the input-to-send of its cursor */
            const net = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
            if (net) net.tick(this, window.multiboxPlayerEnabled === this.number);
            /* a playing unit without the centre of this life (_lmCentreOk: its first own cell came
             * by opcode 32 and no world update computed it yet; playerX/Y are still where the
             * last life ended, or none): nothing goes out until the next update, the hold, pause,
             * line lock and keep-moving targets all start from that centre */
            if (this.player === true && !this._lmCentreOk()) return;
            /* orientation not verified (transformReady): no cursor or keep-moving offset goes
             * out through the guessed transform, the unit holds on its centre (_lmAimSend) */
            var held = this.player === true && typeof this.transformReady === 'function' && !this.transformReady();
            var me = window.multiboxPlayerEnabled === this.number;
            if (!me && this._lmAimHeld()) {
                /* switched away during its own crazy double split: its aim stays held (nothing goes
                 * out, as the inactive main player's) until that split ends */
            } else if (legendmod.pause && !me) {
                /* true: an unchanged hold goes again only as a 1 s keepalive (sendPosition) */
                this.sendPosition(this.convertX(this.playerX), this.convertY(this.playerY), true);
            } else if (me || this.isFreeSpectate || window.multiboxFollowMouse) {
                /* Only the controlled unit follows the cursor (any truthy value moved every unit).
                 * Same rules as the main cell (_lmAimSend): line lock / dance aim, no update while
                 * its crazy double split holds the position, Pause. The keep-moving offset
                 * is the aim that went out (_lmAimSend, _lmKeepAim), not the raw cursor. */
                const went = this._lmAimSend();
                if (net && me) net.sent(went === true);
            } else {
                /* "Inactive players" (lmMbInactiveMode, the rule of the inactive main player in
                 * LM.sendPosition): Stay still holds it at its own centre, Keep moving runs on by
                 * the offset of the last aim it sent while controlled (distX/Y, world units), Move
                 * to last target goes to the point of that aim (_lmAimPt, world units, made raw
                 * here through the current transform) and the server stops it there. No centre
                 * yet: nothing is sent; no offset or point yet (never controlled, another life or
                 * socket, the orientation not verified): it holds (the offset was NaN: nothing
                 * went out). */
                var mode = lmMbInactiveMode();
                var moves = mode === 'move' && !held && Number.isFinite(this.distX) && Number.isFinite(this.distY);
                var pt = mode === 'target' && !held ? this._lmAimPtOk() : null;
                if (!Number.isFinite(this.playerX) || !Number.isFinite(this.playerY)) {
                    /* no centre of this life yet: no target to hold or run from */
                } else if (pt) {
                    /* a fixed point gives the same int32 target every tick: it goes again only as
                     * the 1 s keepalive (sendPosition) */
                    this.sendPosition(Math.round(this.worldToRawX(pt.x)), Math.round(this.worldToRawY(pt.y)), true);
                } else if (!moves) {
                    this.sendPosition(this.convertX(this.playerX), this.convertY(this.playerY), true);
                } else {
                    this.sendPosition(Math.round(this.worldToRawX(this.rawToWorldX(this.convertX(this.playerX)) + this.distX)),
                        Math.round(this.worldToRawY(this.rawToWorldY(this.convertY(this.playerY)) + this.distY)), true);
                }
            }
        }, 40); /* 40 ms like the main cell's cursor (was 50) */
        //this.sendSpectate()
        //this.sendFreeSpectate()
    }

    /** @returns {boolean} the aim went out */
    /* The aim sent by the cursor loop and before a split or feed (as LM.sendPosition() before the
     * main player's), in its order: a held Limit position / dance key steers the unit you control
     * (also over a hold and Pause); else nothing while its crazy double split holds the position;
     * Pause holds it on its centre; else the cursor. */
    _lmAimSend(): boolean {
        var lined = (window.followStraight || legendmod.dance) && !legendmod.lineSplitActive && window.multiboxPlayerEnabled === this.number;
        /* a crazy double split holds the position: nothing goes out, the keep-moving offset stays */
        if (!lined && this._lmAimHeld()) return false;
        /* Pause holds it on its centre, also for a split or feed (the main player's goes to its
         * pause point); a hold, not a direction: the keep-moving offset stays */
        if (!lined && legendmod.pause) {
            if (this.player === true && !this._lmCentreOk()) return false;
            return this.sendPosition(this.convertX(this.playerX), this.convertY(this.playerY));
        }
        /* orientation not verified: the cursor would go out through a guessed (maybe mirrored)
         * transform and steer the unit away from it; it holds on its own centre (exact: that
         * centre comes from its own raw positions through the same transform) */
        if (this.player === true && typeof this.transformReady === 'function' && !this.transformReady()) {
            if (!this._lmCentreOk()) return false;
            var h = this.sendPosition(this.convertX(this.playerX), this.convertY(this.playerY));
            /* what it did is hold: no offset or point through the guessed transform */
            if (h === true && this.active) {
                this.distX = this.distY = 0;
                this._lmAimPt = null;
            }
            return h;
        }
        var aim = this._lmAimTarget(), rx = this.convertX(aim[0]), ry = this.convertY(aim[1]);
        var ok = this.sendPosition(rx, ry);
        if (ok === true) this._lmKeepAim(rx, ry);
        return ok;
    }

    /** @returns {boolean} */
    /* Is the aim of this unit held by a crazy double split (window.lockPosition): the one pressed
     * for it (window._lmLockBy.to, the player it was pressed for), whoever you control now; a
     * lock without that owner holds the unit you control, as before */
    _lmAimHeld(): boolean {
        if (!window.lockPosition) return false;
        var by = window._lmLockBy;
        return by && by.to ? by.to === this : window.multiboxPlayerEnabled === this.number;
    }

    /** @param {number} rx @param {number} ry */
    /* "Keep moving" (lmMbInactiveMode): the offset of the aim this unit just sent (raw rx, ry of
     * this socket) to its centre, in world units (the same for every socket of the unit, so a
     * background reconnect on a mirrored socket keeps the direction; Rotate Map does not touch it).
     * The effective aim, not the raw cursor: with Limit position, dance or a line split the unit
     * runs on where it was going. Only a send that went out as this unit's own target counts (a
     * not living unit sends its last target instead, sendPosition), and only finite values.
     * "Move to last target" keeps the aim itself (_lmAimPt), also in world units and never raw (a
     * recalibration or a reconnect on a mirrored socket does not move the point), with the life
     * and socket it belongs to (_lmAimPtOk). */
    _lmKeepAim(rx: number, ry: number) {
        if (!this.active || !this._lmCentreOk()) return;
        var wx = this.rawToWorldX(rx), wy = this.rawToWorldY(ry);
        var dx = wx - this.rawToWorldX(this.convertX(this.playerX));
        var dy = wy - this.rawToWorldY(this.convertY(this.playerY));
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
        this.distX = dx;
        this.distY = dy;
        var pt = this._lmAimPt || (this._lmAimPt = { x: 0, y: 0, life: 0, gen: 0 });
        pt.x = wx;
        pt.y = wy;
        pt.life = this._lmLife;
        pt.gen = this.connectionGeneration;
    }

    /** @returns {LmAimPoint | null} */
    /* "Move to last target": the point of its last aim (_lmKeepAim) while it is of the unit's
     * current life and socket and the unit lives with a centre of this life; null otherwise (it
     * holds): a respawn (a new _lmLife), a reconnect or another server (a new connectionGeneration,
     * and the next own cell is a new life too) never sends a point of the last one */
    _lmAimPtOk(): LmAimPoint | null {
        var pt = this._lmAimPt;
        if (!pt || this.player !== true || this.active !== true || !this._lmCentreOk()) return null;
        return pt.life === this._lmLife && pt.gen === this.connectionGeneration ? pt : null;
    }

    /** @returns {boolean} */
    /* the unit's centre (playerX/Y) is finite and of its current life (_lmLife): set by
     * calculatePlayerMassAndPosition from this life's own cells, not left from the last one */
    _lmCentreOk(): boolean {
        return Number.isFinite(this.playerX) && Number.isFinite(this.playerY) && this._lmCentreLife === this._lmLife;
    }

    /** @param {number} count */
    /* LMEvents 'split' for a split of this unit, as LM.sendSplit for the main player's, with unit:
     * its number (count: pieces asked for, before: its own cells then) */
    _lmEmitSplit(count: number) {
        var E = window.LMEvents;
        if (!this.player || !this.active || !E || typeof E._has !== 'function' || !E._has('split')) return;
        var own = typeof this.getOwnPlayerCells === 'function' ? this.getOwnPlayerCells() : null;
        E.emit('split', { time: Date.now(), count: count, before: own ? own.length : 0, unit: this.number });
    }

    /** @returns {number[]} [x, y] */
    /* Cursor target for the controlled unit, in client space (like legendmod.cursorX/Y).
     * Mirrors LM.sendPosition: line lock snaps to the nearest of 8 directions, dance spins;
     * a running line split keeps its locked cursor (legendmod.cursorX/Y) over both. */
    _lmAimTarget(): number[] {
        var cx = legendmod.cursorX, cy = legendmod.cursorY;
        /* (the line and the spin start from this life's centre: none yet, the cursor as before) */
        if ((window.followStraight || legendmod.dance) && !legendmod.lineSplitActive && window.multiboxPlayerEnabled === this.number &&
            Number.isFinite(this.playerX) && Number.isFinite(this.playerY) && this._lmCentreLife === this._lmLife) {
            var d;
            if (window.followStraight) {
                var dx = cx - this.playerX, dy = cy - this.playerY;
                if (dx || dy) {
                    d = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 10) % 8;
                    this._lmLineDir = d;
                } else {
                    d = this._lmLineDir;
                }
            } else {
                d = ~~((Date.now() / 40) % 8);
            }
            if (d !== undefined) {
                var DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [-1, -1, 0, 1, 1, 1, 0, -1], D = 50000;
                cx = this.playerX + DX[d] * D;
                cy = this.playerY + DY[d] * D;
            }
        }
        return [cx, cy];
    }

    /** @returns {boolean} */
    /* MB-R31: the flag only once the server got the request (a closed socket or a missing
     * client key left it on with no spectate on the server) */
    sendSpectate(): boolean {
        if (!this.sendAction(1)) return false;
        this.isSpectateEnabled = true
        /* MB-H2: the in-game spectator's free spectate wanted (_lmWantFree) survives its socket's
         * renewal (flushCellsData cleared the flag, the new socket's hello followed the leader) and
         * a repeated hello (it resets the server's spectate state, as for a tile in case 242) */
        if (this.staticX == null && this._lmWantFree) {
            this.isFreeSpectate = false;
            this.sendFreeSpectate(true);
        }
        return true;
    }

    /** @param {boolean} [want] @returns {boolean} */
    /* MB-R30: accepts an optional desired state so callers that need
     * idempotency (e.g. tile handshake, spectator reconciliation) can set
     * free-spectate without toggling back and forth.  Called without an
     * argument it still toggles (the user hotkey uses that). */
    sendFreeSpectate(want?: boolean): boolean {
        var next = typeof want === 'boolean' ? want : !this.isFreeSpectate;
        if (next === this.isFreeSpectate) return true;
        /* MB-R31: the flag and the cursor loop change only after opcode 18 went out: a failed
         * send left the flag flipped, so the next (idempotent) request was skipped as done */
        if (!this.sendAction(18)) return false;
        this.isFreeSpectate = next;
        /* In-game spectator (no static tile position): free spectate follows the
         * cursor. staticX is null for it, never 0, so this branch was dead. */
        if (this.staticX == null) {
            /* the mode wanted, changed only here (the user's Follow / Free switch): sendSpectate
             * sends it again on the next socket */
            this._lmWantFree = this.isFreeSpectate;
            if (this.isFreeSpectate) {
                this.sendCursor()
            } else {
                clearInterval(this.positionController)
                this.positionController = null
            }
        }
        return true;
    }

    /*
     * Full Map: hold this spectator's free camera on its tile. The target goes out at once and
     * every LM_TILE_MOVING_MS (500 ms) while the camera (opcode 17) is on its way or has drifted
     * off (checked every 100 ms); once the camera
     * sits on the target it is only refreshed every LM_TILE_REFRESH_MS (the server keeps the last
     * target, so the old 50 ms resend of an unchanged target was 20 packets a second per
     * spectator for nothing). A changed raw target (orientation or offset found, Rotate Map,
     * recalibration) is sent at once. Nothing is sent before both borders are known: the target
     * was sent unconverted, i.e. to the wrong place, until then.
     */
    startStaticPositionController() {
        if (this.staticPositionController) clearInterval(this.staticPositionController);
        this.staticPositionController = null;
        if (this.staticX == null || this.staticY == null) return;
        this._lmTileSentAt = 0;
        this._lmTileChangedAt = 0;
        this._lmTileSentOn = false;
        this._lmTileSentX = this._lmTileSentY = NaN;
        this.staticPositionController = setInterval(() => this._lmTileTick(), 100);
    }

    /** @param {number[] | null} r @param {number[]} [out] @returns {number[] | null} */
    /* A world rectangle [minX, minY, maxX, maxY] in the main connection's display space (its
     * frame, then Rotate Map), where getX draws this connection's cells; sorted again after the
     * flip. null until the main border is fixed. */
    _lmWorldRectDisplay(r: number[] | null, out?: number[]): number[] | null {
        var LM = legendmod;
        if (!r || !LM || !LM.mapOffsetFixed) return null;
        var x0 = lmDisplayFlip(lmMainCentre(0) + r[0] / lmMainScale(0), 0), x1 = lmDisplayFlip(lmMainCentre(0) + r[2] / lmMainScale(0), 0);
        var y0 = lmDisplayFlip(lmMainCentre(1) + r[1] / lmMainScale(1), 1), y1 = lmDisplayFlip(lmMainCentre(1) + r[3] / lmMainScale(1), 1);
        if (!Number.isFinite(x0) || !Number.isFinite(x1) || !Number.isFinite(y0) || !Number.isFinite(y1)) return null;
        var o = out || [0, 0, 0, 0];
        o[0] = Math.min(x0, x1); o[1] = Math.min(y0, y1); o[2] = Math.max(x0, x1); o[3] = Math.max(y0, y1);
        return o;
    }

    /** its server view [x0, y0, x1, y1] in the main display space, filled into out (null: unknown)
     * @param {number[]} [out] @param {boolean} [anyAge] @returns {number[] | null} */
    /* Show viewports: this connection's server view around its server camera, drawn where its
     * cells are drawn. out: an array to fill instead of a new one (the ghost cells' coverage,
     * every frame); anyAge: also from a camera that is not fresh (_lmServerViewWorld) */
    _lmServerViewDisplay(out?: number[], anyAge?: boolean): number[] | null {
        return this._lmWorldRectDisplay(this._lmServerViewWorld(_lmSvWorld, anyAge), out);
    }

    /** @returns {number[] | null} */
    /* The tile centre in the main connection's display space (world -> main frame with its
     * centre and scale, then Rotate Map), where getX draws this connection's cells; null until
     * the main border is fixed. */
    _lmTileDisplay(): number[] | null {
        var LM = legendmod;
        if (this.staticX == null || this.staticY == null || !LM || !LM.mapOffsetFixed) return null;
        var x = lmDisplayFlip(lmMainCentre(0) + this.staticX / lmMainScale(0), 0);
        var y = lmDisplayFlip(lmMainCentre(1) + this.staticY / lmMainScale(1), 1);
        return (Number.isFinite(x) && Number.isFinite(y)) ? [x, y] : null;
    }

    /** @param {number} [now] @param {number[]} [out] @returns {number[] | null} */
    /* The tile centre in this connection's raw frame (what opcode 16 carries); null until this
     * connection's border is fixed too, and until its orientation is verified or
     * LM_TILE_UNVERIFIED_MS after its border (sent with the PROVISIONAL "not mirrored" guess, a
     * mirrored connection flew to the mirror tile first; the timed fallback still sends it so
     * food-only verification can happen). out: an array to fill instead of a new one. */
    _lmTileRaw(now?: number, out?: number[]): number[] | null {
        if (!this.mapOffsetFixed || this.staticX == null || this.staticY == null || !legendmod || !legendmod.mapOffsetFixed) return null;
        if (!this._lmFeedOk() && !((now || Date.now()) - (this._lmOffsetFixedAt || 0) >= LM_TILE_UNVERIFIED_MS)) return null;
        /* canonical world -> this connection's raw (scale, mirror and offset; Rotate Map is
         * display only, so it does not move the tile) */
        var x = Math.round(this.worldToRawX(this.staticX)), y = Math.round(this.worldToRawY(this.staticY));
        if (!(Number.isFinite(x) && Number.isFinite(y))) return null;
        if (!out) return [x, y];
        out[0] = x; out[1] = y;
        return out;
    }

    /** the server camera on the tile (raw target, default the current one)
     * @param {number[] | null} [raw] @param {number} [now] @returns {boolean} */
    /* is the server camera (opcode 17) on the tile (raw target, default the current one)? Only a
     * fresh camera: an old one is where the camera was, not where it is. Without raw the target
     * goes into this spectator's own array (_lmTileSync runs it per world update: nothing allocated). */
    _lmTileArrived(raw?: number[] | null, now?: number): boolean {
        raw = raw || this._lmTileRaw(now, this._lmRawOut || (this._lmRawOut = [0, 0]));
        return !!(raw && this._lmCamFresh(now) && Number.isFinite(this.viewX) && Number.isFinite(this.viewY) &&
            Math.abs(this.viewX - raw[0]) <= LM_TILE_SETTLED && Math.abs(this.viewY - raw[1]) <= LM_TILE_SETTLED);
    }

    /** @param {number} [now] @returns {boolean} */
    /* Is the server camera (opcode 17) current? It is at most LM_CAM_FRESH_MS old, or it is a
     * Full Map tile camera that sits on the last target sent, reported after that target was
     * set (or that already sat on that target when it was sent: no newer 17 comes for a camera
     * that does not move), while the socket is open and world updates keep coming
     * (LM_TILE_STALE_MS). How often agar.io sends 17 to a camera that does not move is not
     * measured (live, settled cameras sit exactly on their integer target): if only on change,
     * the age alone made every settled tile stalled after a second. */
    _lmCamFresh(now?: number): boolean {
        if (!(this._lmCamAt > 0)) return false;
        now = now || Date.now();
        if (now - this._lmCamAt <= LM_CAM_FRESH_MS) return true;
        if (this.tile == null || !(this._lmCamAt > (this._lmTileChangedAt || 0) || this._lmTileSentOn === true) || !this.isSocketOpen()) return false;
        var w = this._lmWorldStamp();
        return w > 0 && now - w <= LM_TILE_STALE_MS &&
            Math.abs(this.viewX - this._lmTileSentX) <= LM_TILE_SETTLED && Math.abs(this.viewY - this._lmTileSentY) <= LM_TILE_SETTLED;
    }

    /** @returns {number} */
    /* time of the last whole world update (_lmWorldAt, set by updateCells once it is parsed to
     * its end; 0 before the first one of this socket): when the socket delivered it, not when the
     * tile queue let it be applied (GQ-R02, see _lmTQPut) */
    _lmWorldStamp(): number {
        return this._lmWorldAt || 0;
    }

    /** @param {number} [now] @returns {boolean} */
    /* socket open, camera fresh and a world packet within LM_TILE_STALE_MS */
    _lmFresh(now?: number): boolean {
        now = now || Date.now();
        var w = this._lmWorldStamp();
        return this.isSocketOpen() && this._lmCamFresh(now) && w > 0 && now - w <= LM_TILE_STALE_MS;
    }

    /** @param {number} [now] @returns {boolean} */
    /* May this connection's server view stand for what is there (ghost cells, the settled
     * viewport box)? Fresh (_lmFresh) and its transform verified (_lmFeedOk). */
    _lmCoverageOk(now?: number): boolean {
        return this._lmFresh(now) && this._lmFeedOk();
    }

    /** @param {number} [now] @returns {Exclude<LmTileState, 'none'>} */
    /* A spectator's state: failed / refused / captcha as stored (the connection was stopped);
     * otherwise connecting (no open socket, or open without a fresh view for less than
     * LM_TILE_STALE_MS), stalled (open, no fresh view after that), calibrating (orientation not
     * verified), moving (a Full Map tile on its way) or live. */
    _lmTileStateNow(now?: number): Exclude<LmTileState, 'none'> {
        var st = this._lmTileState;
        if (st === 'failed' || st === 'refused' || st === 'captcha') return st;
        now = now || Date.now();
        if (!this.isSocketOpen()) st = 'connecting';
        else if (!this._lmFresh(now)) st = this._openedAt && now - this._openedAt > LM_TILE_STALE_MS ? 'stalled' : 'connecting';
        else if (!this._lmFeedOk()) st = 'calibrating';
        else if (this.tile != null && !this._lmTileArrived(null, now)) st = 'moving';
        else st = 'live';
        this._lmTileTo(st, 'view');
        return st;
    }

    /** @param {'refused' | 'captcha'} state @param {string} reason @param {string} text the lmT key of the toast */
    /* A spectator the server will not serve (114 spectate mode full, 85 captcha): closed without
     * a reconnect but kept in spects with its state, so its Full Map slot is not opened again
     * until Full Map goes off and on. One toast per grid: the first tile stopped for this reason. */
    _lmSpectStop(state: 'refused' | 'captcha', reason: string, text: string) {
        var first = !spects.some(/** @this {Spect} */ function (this: Spect, s) { return s && s !== this && !s.player && s._lmTileState === state; }, this);
        this.closeConnection();
        this._lmTileTo(state, 'stop', reason);
        if (first) toastr.warning("<b>[" + Premadeletter123 + "]:</b> " + lmT(text));
    }

    /* opcode 114: refused unless this spectator is served anyway (a fresh view, _lmFresh) within
     * LM_TILE_STALE_MS; the mark goes with the socket (clearAsyncState) */
    _lmRefusePending() {
        if (this._lmRefuseTimer) return;
        var gen = this.connectionGeneration;
        this._lmRefuseTimer = setTimeout(() => {
            this._lmRefuseTimer = null;
            if (this.closedByUser || this.connectionGeneration !== gen || this._lmFresh()) return;
            this._lmSpectStop('refused', 'spectate mode is full (opcode 114)', 'pkg.fmg4w.spRefused');
        }, LM_TILE_STALE_MS);
    }

    /** @param {LmTileState} next @param {string} why @param {string} [reason] @returns {boolean} */
    /* The one writer of _lmTileState (and _lmTileReason when reason is given; _lmTileWhy /
     * _lmTileAt: the last change), built as lmMbPlayers.unitTo / ws-client _lmConnTo: a step not in
     * Spect._lmTileTable is counted (lmCounters 'illegalTileSteps', Spect._lmTileIllegal,
     * _lmTileIllegalLast), warned once per pair in developer mode and still applied. Returns whether
     * the state changed. Nothing allocated unless an illegal pair is warned. */
    _lmTileTo(next: LmTileState, why: string, reason?: string): boolean {
        if (reason !== undefined) this._lmTileReason = reason;
        var from = this._lmTileState === undefined ? 'none' : this._lmTileState;
        if (from === next) return false;
        if (!Spect._lmTileStepOk(from, why, next)) {
            Spect._lmTileIllegal++;
            if (window.lmCounters) window.lmCounters.inc('illegalTileSteps');
            var pair = from + ' > ' + next + ' (' + why + ')';
            Spect._lmTileIllegalLast = 'spectator ' + this.number + ': ' + pair;
            if (!Spect._lmTileWarned[pair] && (window._lmCountersStrict === true || (window.clientProfiler && typeof window.clientProfiler.isEnabled === 'function' && window.clientProfiler.isEnabled()))) {
                Spect._lmTileWarned[pair] = true;
                console.warn('[SPECT] tile state ' + pair + ' is not in Spect._lmTileTable');
            }
        }
        this._lmTileState = next;
        this._lmTileWhy = why;
        this._lmTileAt = Date.now();
        return true;
    }

    /** @param {LmTileState} from @param {string} why @param {LmTileState} to @returns {boolean} */
    /* Is from > to by why a row of Spect._lmTileTable ('*': any state, '~': any not stopped)? */
    static _lmTileStepOk(from: LmTileState, why: string, to: LmTileState): boolean {
        if (from === to) return true;
        var rows = Spect._lmTileTable;
        for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (r[1] === why && Spect._lmTileIs(r[2], to) && (r[0] === '*' || Spect._lmTileIs(r[0], from))) return true;
        }
        return false;
    }

    /** @param {LmTileState | '*' | '~'} p @param {LmTileState} st @returns {boolean} */
    /* state st matches the table's pattern p (a state, or '~': connecting / stalled / calibrating /
     * moving / live, the states _lmTileStateNow reads live) */
    static _lmTileIs(p: LmTileState | '*' | '~', st: LmTileState): boolean {
        return p === st || (p === '~' && st !== 'failed' && st !== 'refused' && st !== 'captcha' && st !== 'none');
    }

    /** @returns {number} */
    /* The last valid packet of this socket that shows the server still serves it: a whole world
     * update (_lmWorldAt, an empty one too), a camera (17, _lmCamAt) or a ghost list (69,
     * _lmGhostTime); 0 before the first one (all three are reset with the socket). */
    _lmRxStamp(): number {
        return Math.max(this._lmWorldAt || 0, this._lmCamAt || 0, this._lmGhostTime || 0);
    }

    /** @param {number} now @returns {boolean} */
    /* Has this tile's server gone silent: open, had valid packets on this socket, none for
     * LM_TILE_STALE_MS, and no run of rejected world updates (packets that arrive but do not parse
     * are its own fault: _lmBadWorldUpdate renews it). A stall with packets arriving (a camera
     * without world updates, a world without a camera) is not silent. */
    _lmSilent(now: number): boolean {
        var rx = this._lmRxStamp();
        return rx > 0 && now - rx > LM_TILE_STALE_MS && !(this._lmBadRun > 0);
    }

    /** @param {number} now @returns {LmTileGroup} */
    /* Full Map group health: the tiles' delays compared with each other, computed once per tick
     * round (the first _lmTileTick of each LM_TILE_GROUP_TICK_MS, no timer of its own) into
     * Spect._lmTileGroup, read by every tile's renewal (_lmRenewOk). Counted: the tiles of this
     * arena (the main connection's server) that are open past LM_TILE_STALE_MS and had valid
     * packets on their socket; not the players (P2-P6), not one that failed, was refused (114),
     * asked for a captcha (85), was closed on purpose or has had nothing yet. Silent: _lmSilent.
     * Correlated: at least 2 silent, at least half of the counted, and at least 3 of them, or with
     * the main connection's world updates (_lmLastWorldUpdate) silent too, or right after a gap in
     * the ticks themselves (the page was not run: a frozen or throttled tab, a long task). Delays
     * that come together are the page, the network or the server, not one tile: renewing every
     * tile at once is a burst of new sockets that does not help. The episode starts at the first
     * correlated round and ends when at most one tile is silent (an isolated stall). Nothing here
     * changes a tile's state, coverage or contribution: a silent tile stays stalled. The state is of
     * one grid (_lmTileGroupScope): a new one starts with none, also within a round. */
    static _lmTileGroupNow(now: number): LmTileGroup {
        var g = Spect._lmTileGroup;
        if (!Spect._lmTileGroupScope() && now >= g.at && now - g.at < Spect.LM_TILE_GROUP_TICK_MS) return g;
        var gap = g.at > 0 && g.eligible > 0 && now - g.at > LM_TILE_STALE_MS;
        var LM = typeof legendmod !== 'undefined' ? legendmod : null, list = window.spects || [];
        var eligible = 0, silent = 0, stalled = 0;
        for (var i = 0; i < list.length; i++) {
            var s = list[i];
            if (!s || s.player || s.tile == null || s.closedByUser || !s.socket) continue;
            var st = s._lmTileState;
            if (st === 'failed' || st === 'refused' || st === 'captcha') continue;
            if (!s.isSocketOpen() || !(/** @type {number} undefined > 0 is false */ ((s._openedAt) as number) > 0) || now - /** @type {number} (above 0) */ ((s._openedAt) as number) <= LM_TILE_STALE_MS) continue;
            if (LM && s.ws !== LM.ws) continue;
            if (!(s._lmRxStamp() > 0)) continue;
            eligible++;
            if (!s._lmFresh(now)) stalled++;
            if (s._lmSilent(now)) silent++;
        }
        var mw = LM ? LM._lmLastWorldUpdate : 0, mainSilent = /** @type {number} undefined > 0 is false, as 0 > 0 */ ((mw) as number) > 0 && now - /** @type {number} (above 0) */ ((mw) as number) > LM_TILE_STALE_MS;
        var correlated = silent >= 2 && 2 * silent >= eligible && (silent >= 3 || mainSilent || gap);
        if (correlated && !g.since) g.since = now;
        else if (g.since && silent <= 1) { g.since = 0; g.holdAt = 0; }
        g.at = now; g.eligible = eligible; g.silent = silent; g.stalled = stalled;
        g.mainSilent = mainSilent; g.gap = gap; g.correlated = correlated;
        return g;
    }

    /** @returns {boolean} */
    /* OP-R09: the group state (Spect._lmTileGroup) is of one grid: the main connection's server
     * (ws), its connection (_connectSeq: the same URL connected again is another one) and the grid
     * (Spect._lmGridEpoch: Full Map off and on, a grid closed and opened again). When one of them
     * changed, every field is reset before a round of the old grid can be returned: a new grid
     * does not take an old episode, hold, spacing or tick gap. A tile reconnected on its own (onclose's
     * backoff, a renewal) or a focus change is the same grid: its episode and bound go on.
     * Returns true when it reset. */
    static _lmTileGroupScope(): boolean {
        var g = Spect._lmTileGroup, LM = typeof legendmod !== 'undefined' ? legendmod : null;
        var ws = LM && LM.ws ? String(LM.ws) : '', seq = LM ? +/** @type {number} +undefined is NaN: 0 */ ((LM._connectSeq) as number) || 0 : 0, grid = Spect._lmGridEpoch;
        if (g.ws === ws && g.seq === seq && g.grid === grid) return false;
        g.ws = ws; g.seq = seq; g.grid = grid;
        g.at = 0; g.eligible = 0; g.silent = 0; g.stalled = 0; g.mainSilent = false; g.gap = false; g.correlated = false;
        g.since = 0; g.holdAt = 0; g.renewAt = 0;
        return true;
    }

    /** @param {number} now @returns {boolean} */
    /* May this stalled tile be renewed now (its LM_TILE_RENEW_MS are over)? Yes as before when
     * no correlated delay is on (Spect._lmTileGroupNow) or this tile is not silent (its own stall;
     * a silent one only waits out LM_TILE_RENEW_GAP_MS after a renewal of a delay). In a
     * correlated delay a silent tile waits LM_TILE_GROUP_HOLD_MS from the first renewal held
     * in this episode (the delay may end by itself: the queued packets of a resumed page, a short
     * outage), then one renewal of the grid per LM_TILE_RENEW_GAP_MS, each through onclose's
     * backoff and budget. Bounded: a tile waits at most the hold plus one gap per tile, never for
     * good, also while the delay goes on. */
    _lmRenewOk(now: number): boolean {
        var g = Spect._lmTileGroupNow(now);
        if (!this._lmSilent(now)) return true;
        if (g.since) {
            if (!g.holdAt || now < g.holdAt) g.holdAt = now;
            if (now - g.holdAt < Spect.LM_TILE_GROUP_HOLD_MS) return false;
        }
        /* spaced from the last renewal of a delay, also the last tile of it (its episode ended
         * when it was the only silent one left) */
        if (g.renewAt > 0 && now >= g.renewAt && now - g.renewAt < Spect.LM_TILE_RENEW_GAP_MS) return false;
        if (g.since) g.renewAt = now;
        return true;
    }

    /** @param {number} [now] */
    _lmTileTick(now?: number) {
        now = now || Date.now();
        /* the grid's health for this round (computed by the first tile of the round) */
        Spect._lmTileGroupNow(now);
        /* A1: a tile whose socket stays open but is no longer served (stalled, as _lmTileStateNow
         * says: open, no fresh view, opened over LM_TILE_STALE_MS ago) kept that socket for good:
         * nothing reconnects an open socket and LM._lmSpecReconcile counts the tile present. After
         * LM_TILE_RENEW_MS (10 s) stalled the socket is closed, so its close event takes onclose's
         * backoff (counted in the reconnect budget, as _lmBadWorldUpdate's renewal); in a delay of
         * the whole grid a bounded while later and one tile at a time (_lmRenewOk). */
        if (this.isSocketOpen() && this._openedAt && now - this._openedAt > LM_TILE_STALE_MS && !this._lmFresh(now)) {
            if (!this._lmStallAt) this._lmStallAt = now;
            else if (now - this._lmStallAt > Spect.LM_TILE_RENEW_MS && this._lmRenewOk(now)) {
                this._lmStallAt = 0;
                try { this.socket.close(); } catch (e) { }
                /* AUTH-3: its socket closing is no open one any more (onclose follows) */
                this._lmTileSync(now);
                return;
            }
        } else this._lmStallAt = 0;
        /* AUTH-3: its written state follows what only time changes (a view, camera or world
         * update getting old, the stall) each tick, not only when lmFullMapHealth reads it */
        this._lmTileSync(now);
        var raw = this._lmTileRaw(now);
        if (!raw) return;
        var changed = raw[0] !== this._lmTileSentX || raw[1] !== this._lmTileSentY;
        /* a camera reported after the target was set (a refresh of the same target does not count:
         * with 17 only on change, comparing with the last send made a settled tile unsettled), or
         * one already on the target when it was set (the centre tile's camera starts there) */
        var settled = !changed && (this._lmCamAt > (this._lmTileChangedAt || 0) || this._lmTileSentOn === true) && this._lmTileArrived(raw, now);
        if (!changed && now - this._lmTileSentAt < (settled ? LM_TILE_REFRESH_MS : LM_TILE_MOVING_MS)) return;
        if (this.sendPosition(raw[0], raw[1])) {
            if (changed) {
                this._lmTileChangedAt = now;
                this._lmTileSentOn = this._lmCamAt > 0 && Number.isFinite(this.viewX) && Number.isFinite(this.viewY) &&
                    Math.abs(this.viewX - raw[0]) <= LM_TILE_SETTLED && Math.abs(this.viewY - raw[1]) <= LM_TILE_SETTLED;
            }
            this._lmTileSentAt = now;
            this._lmTileSentX = raw[0];
            this._lmTileSentY = raw[1];
        }
    }

    sendBotEject() { //specific private servers
        this.sendAction(23);
    }

    sendBotSplit() { //specific private servers
        this.sendAction(22);
    }

    sendEject() {
        /* aim like the split (it sent the raw cursor: no line lock / dance, no held position) */
        this._lmAimSend();
        this.sendAction(21);
    }

    sendSplit() {
        /* aim like the cursor loop (line lock / dance); a crazy split keeps the held position */
        this._lmAimSend();
        this._lmEmitSplit(1);
        this.sendAction(17);
    }

    /** @returns {boolean} */
    /*
     * window.core routes double/triple/quad split and freeze to the active
     * multibox unit; these were missing and threw a TypeError. Same opcodes as
     * the main client (LM.sendDoubleSplit etc.).
     */
    _usesMultiSplitOpcodes(): boolean {
        var type = window.legendmod && window.legendmod.serverType;
        return type === 'imsolo' || type === 'agar2' || type === 'garix' || type === 'private';
    }

    /* the atomic opcodes aim as sendSplit does (they sent the raw cursor) and send one 'split'
     * event for all pieces, as the main player's; the fallback's single splits send their own */
    sendDoubleSplit() {
        if (this._usesMultiSplitOpcodes()) {
            this._lmAimSend();
            this._lmEmitSplit(2);
            this.sendAction(28);
        } else {
            this.sendSplit(); this.sendSplit();
        }
    }

    sendTripleSplit() {
        if (this._usesMultiSplitOpcodes()) {
            this._lmAimSend();
            this._lmEmitSplit(3);
            this.sendAction(26);
        } else {
            this.sendSplit(); this.sendSplit(); this.sendSplit();
        }
    }

    sendQuadSplit() {
        if (this._usesMultiSplitOpcodes()) {
            this._lmAimSend();
            this._lmEmitSplit(4);
            this.sendAction(27);
        } else {
            this.sendSplit(); this.sendSplit(); this.sendSplit(); this.sendSplit();
        }
    }

    sendPlayerFreeze() {
        if (this._usesMultiSplitOpcodes()) this.sendAction(32);
    }

    /** @param {string} nick @param {string} [profileSkin] @returns {boolean} */
    /* true when the spawn request was queued on the socket (sendMessage); a living unit sends none */
    sendNick(nick: string, profileSkin?: string): boolean {
        if (!this.active) { //if cell didn't start
            //console.log(nick)
            //this.sendNickOnce=true
            const self = this;
            const sendSpawn = /** @param {string} token */ function (token: string) {
                //var token = grecaptcha.getResponse();
                let wire: string;
                try {
                    wire = window.unescape(window.encodeURIComponent(nick));
                } catch (e) {
                    return false;
                }
                if (self._lmServerType === 'expandingland' && profileSkin && !/[<>\x00]/.test(profileSkin)) {
                    try {
                        const skinWire = window.unescape(window.encodeURIComponent(profileSkin));
                        if (skinWire.length <= 127 && skinWire.length + 2 + wire.length <= 255) {
                            wire = '<' + skinWire + '>' + wire;
                        }
                    } catch (e) { /* malformed optional skin text must not prevent spawning */ }
                }
                const view = self.createView(1 + wire.length + 1 + token.length + 1);
                let pos = 1;
                for (let length = 0; length < wire.length; length++, pos++) view.setUint8(pos, wire.charCodeAt(length))
                pos++
                for (let length = 0; length < token.length; length++, pos++) view.setUint8(pos, token.charCodeAt(length));
                return self.sendMessage(view) === true;
            };
            /* Like the main client (LM.sendNick) and Delta: spawn with token "0" on every
             * server. agar.io asks for a v3 token with opcode 87 when it wants one (case 87
             * answers it with 88), so the unit no longer waits up to 20 s for reCAPTCHA. */
            /* MB-R31: the nick it spawned with (playerNick) only for a request that went out:
             * a refused send changes no identity its cells or sounds read */
            if (!sendSpawn("0")) return false;
            this.playerNick = nick;
            return true;
        }
        return false;
    }

    /** @param {number} x @param {number} y raw, in this socket's frame @param {boolean} [hold] @returns {boolean} */
    sendPosition(x: number, y: number, hold?: boolean): boolean {
        if (!this.isSocketOpen() || !this.connectionOpened || (!this.clientKey && this.integrity)) {
            return false;
        }
        let sendX = x;
        let sendY = y;
        if (this.player === true && !this.active && Number.isFinite(this.targetX) && Number.isFinite(this.targetY)) {
            sendX = /** @type {number} finite (checked) */ ((this.targetX) as number);
            sendY = /** @type {number} finite (checked) */ ((this.targetY) as number);
        }
        if (!Number.isFinite(sendX) || !Number.isFinite(sendY)) return false;
        /* hold: the cursor loop's send for an inactive unit (sendCursor, every 40 ms). The server
         * keeps the last target, so the very same packet (the same int32 target, x | 0 being what
         * setInt32 writes, and protocol key) goes again only as a 1 s keepalive (5 inactive units
         * sent 125 a second); a changed target, any other send and a new socket (_lmPosAt = 0 in
         * resetConnectionState) go out at once. false: nothing went out. */
        if (hold === true && (sendX | 0) === this._lmPosX && (sendY | 0) === this._lmPosY && this.protocolKey === this._lmPosK &&
            Date.now() - this._lmPosAt < 1000) return false;
        const view = this.createView(13);
        view.setUint8(0, 16);
        view.setInt32(1, sendX, true);
        view.setInt32(5, sendY, true);
        view.setUint32(9, /** @type {number} null (no key: a private server) is written as 0 */ ((this.protocolKey) as number), true);
        /* MB-R31: true only when the target went out; a failed send keeps the last target the
         * server has (targetX/Y is what a not living unit sends again) */
        if (!this.sendMessage(view)) return false;
        this.targetX = sendX;
        this.targetY = sendY;
        this._lmPosX = sendX | 0;
        this._lmPosY = sendY | 0;
        this._lmPosK = this.protocolKey;
        this._lmPosAt = Date.now();
        return true;
    }

    /** @param {string} ip the server URL @param {Uint8Array} options @returns {number | null} */
    generateClientKey(ip: string, options: Uint8Array): number | null {
        if (!ip.length || !options.byteLength) {
            return null;
        }
        return lmGenerateClientKey(ip, options);
    }

    /** @param {number} key @returns {number} */
    /* the packet cipher: the main connection's (runtime-globals.js lmShiftKey / lmShiftMessage),
     * always on here (plain false). window.disableIntegrity is the main connection's switch only:
     * a unit or tile takes its cipher from its own socket (this.integrity, connect) and its
     * handshake sends the real client version (onopen: window.master.clientVersion, not the main
     * connection's setClientVersion, which the switch sets to 0), so the server enciphers for it
     * whatever the switch says; plain here would garble every packet it receives. */
    shiftKey(key: number): number {
        return lmShiftKey(key, false);
    }

    /** @param {DataView} view @param {number} key @param {boolean} [write] @returns {DataView} */
    shiftMessage(view: DataView, key: number, write?: boolean): DataView {
        return lmShiftMessage(view, key, write, false);
    }

    /** @param {DataView} message @returns {LmWuBuffer} */
    /* opcode 255: the main client's LZ4 decoder (ws-client.js LM.decompressMessage, which refuses
     * a block that decodes short). spect.js runs only after it: play.html and LMexpress.html (the
     * pages the userscript, the extension, the apps and Expanding Land open) load ws-client.js
     * before spect.js, and a Spect connects only through window.legendmod. Without it the call
     * throws and handleSubmessage counts it as a block that does not decode. */
    decompressMessage(message: DataView): LmWuBuffer {
        return window.legendmod.decompressMessage(message);
    }

    /** @param {DataView} view */
    handleMessage(view: DataView) {
         /** @type {number} */
         let offset: number;
//view.getStringUTF8();
        let temp;
        /** @returns {string} the 0-ended text at offset (offset moves past it) */
        const encode = (): string => {
            let text;
            for (text = ''; ;) {
                const string = view.getUint8(offset++);
                if (string === 0) {
                    break;
                }
                text += String.fromCharCode(string);
            }
            return text;
        };
        offset = 0;
        let opCode = view.getUint8(offset++);
        /* AP-23: the raw opcode as the main connection counts it (before 54 -> 53), role from .player */
        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.add(this, 'raw', opCode, view.byteLength);
        if (opCode === 54) {
            opCode = 53;
        }
        switch (opCode) {
            case 5:

                lmSpectTrace('[SPECT] case 5');

                break;

            case 17:

                /* This connection's own server camera (its server space). The main
                 * camera follows the unit's drawn cells instead (playerX/Y, see
                 * drawRender.getMultiboxFrame); these packets used to move it too,
                 * between frames and to a slightly different point.
                 * A short packet or a broken position keeps the last camera (a cut one moved x
                 * only); a scale out of (0.01, 4] keeps the last usable one (else the free
                 * spectate scale, as lmServerViewSize) and the position is still taken. */
                if (view.byteLength < offset + 12) { this._lmDecodeError('opcode 17: ' + view.byteLength + ' bytes'); break; }
                {
                    const camX = view.getFloat32(offset, true), camY = view.getFloat32(offset + 4, true), camScale = view.getFloat32(offset + 8, true);
                    if (!Number.isFinite(camX) || !Number.isFinite(camY)) { this._lmDecodeError('opcode 17: bad camera'); break; }
                    this.viewX = camX;
                    this.viewY = camY;
                    if (camScale > 0.01 && camScale <= 4) this.scale = camScale;
                    else if (!(this.scale > 0.01 && this.scale <= 4)) this.scale = LM_SPECT_FREE_SCALE;
                }
                this._lmCamAt = this._lmMsgRx || Date.now();
                break;
            case 18:
                /* No key rotation on 18 (same as the main client since PROTO-3 and Delta). */
                if (this.player) {
                    const ids18 = this._lmServerType === 'expandingland' && this.active === true
                        ? this.playerCellIDs.slice() : null;
                    const gen18 = this.connectionGeneration;
                    const sock18 = this.socket;
                    this.flushCellsData();
                    if (this.socket !== sock18 || this.connectionGeneration !== gen18) break;
                    if (ids18 !== null && this.active === true) this.playerCellIDs = ids18;
                    /* a reset, not a death: the next world update without own cells waits (_lmOwnLost) */
                    this._lmWorldReset();
                } else {
                    /* A spectator is still (free) spectating on the server: only its entities go.
                     * Its flags were cleared (the in-game spectator's cursor then stopped following
                     * while the server stayed in free spectate), and its old world kept counting
                     * as coverage. The camera stays (a settled camera may get no new 17), coverage
                     * waits for the next world update and the tile target goes out again at the
                     * next tick (as a refresh: the target itself did not change). */
                    var spOn = this.isSpectateEnabled, freeOn = this.isFreeSpectate;
                    this.flushCellsData();
                    this.isSpectateEnabled = spOn;
                    this.isFreeSpectate = freeOn;
                    this.time = 0;
                    this._lmWorldAt = 0;
                    this._lmTileSentAt = 0;
                }
                lmSpectTrace('[SPECT] case 18');

                break;
            case 20:
                /* ClearOwned, as on the main connection (packet-dispatcher): which cells are ours is
                 * forgotten, the world stays (ClearAll is 18). A reset, not a death (_lmOwnLost). */
                if (this.player) {
                    this._lmOwnClear(true);
                    this._lmWorldReset();
                }
                break;
            case 32:
                if (view.byteLength < offset + 4) {
                    this._lmDecodeError('opcode 32: ' + view.byteLength + ' bytes');
                    break;
                }
                temp = view.getUint32(offset, true);
                /* the cell is adopted now when its record came first, else when it comes */
                this._lmOwnAdd(this.newID(temp));
                this._lmHasSpawned = true;

                this.isSpectateEnabled = false

                //this.active = true
                lmSpectTrace('[SPECT] case 32');
                /*if (!this.openSecond){
                    this.openSecond = true
                    this.getTheOppositeSocialToken()
                }*/
                break;
            case 50:
                lmSpectTrace('[SPECT] case 50');

                break;
            case 49: //leaderboard for specific private servers
                this.leaderboard = /** @type {LmLbRow[]} */ (([]) as LmLbRow[]);
                const count = view.getUint32(offset, true);
                offset += 4;
                for (let i = 0; i < count; ++i) {
                    /** @type {boolean | 'isPlayer'} */
                    let isMe: boolean | 'isPlayer' = !!view.getUint32(offset, true);
                    offset += 4;
                    if (isMe) {
                        isMe = 'isPlayer'
                    }
                    let nick;
                    const rawNick = encode();
                    try {
                        nick = window.decodeURIComponent(window.escape(rawNick));
                    } catch (e) {
                        nick = rawNick || '';
                    }
                    temp = null;

                    if (nick.includes('}')) {
                        temp = nick.split('}')[0].split('{')[1]
                        nick = nick.split('}')[1]
                    }
                    if (!application.customSkinsMap[nick] && temp) {
                        core.registerSkin(nick, null, "https://dkyriak.github.io/imsolo/" + temp + ".png", null);
                        application.customSkinsMap[nick + "\'s imsolo.pro bot"] = "https://dkyriak.github.io/imsolo/" + temp + ".png"
                        //core.registerSkin(nick, null, "https://imsolo.pro/web/skins/" + temp + ".png", null);
                    }

                    this.leaderboard.push({
                        id: isMe,
                        nick: nick
                    });
                }
                break;
            //this.handleLeaderboard();
            case 53: {
                /* a raw 54 (aliased to 53 above) starts with a u16 header, as the main connection
                 * reads it (its rows were read from the header on). As the main connection
                 * (packet-dispatcher.js case 53) the whole board is read first (rows, friends, own rank)
                 * and replaces the old one only when complete: a cut header, a name without its 0 or an
                 * id flag without its 4 bytes keeps the previous board, friends and rank (counted as an
                 * unreadable packet); a whole board without an own row is rank 0. */
                let _lm54H = -1, _lmLbCut = '', nextFriends = 0, nextPosition = 0;
                const nextRows = [];
                if (view.getUint8(0) === 54) {
                    if (offset + 2 > view.byteLength) _lmLbCut = 'header';
                    else {
                        _lm54H = view.getUint16(offset, true);
                        offset += 2;
                        /* the raw header as received (the inventory's histogram), also of a board cut later */
                        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.lb54(this, _lm54H);
                    }
                }
                for (let position = 0; !_lmLbCut && offset < view.byteLength;) {
                    const flags = view.getUint8(offset++);
                    let nick = '';
                    /** @type {number | 'isPlayer'} */
                    let id: number | 'isPlayer' = 0;
                    /* the id as sent (flag 4) beside id ('isPlayer' on the own row), as the main connection */
                    let wireId = 0, hasWireId = false;
                    let isFriend = false;
                    let isFBFriend = false;
                    position++;
                    if (flags & 2) {
                        /* encode() reads up to the name's 0 (one pass): a name running past the end of
                         * the packet throws (cut board); a whole name that is no UTF-8 is an empty one */
                        let raw;
                        try { raw = encode(); } catch (e) { _lmLbCut = 'name'; break; }
                        try {
                            nick = window.decodeURIComponent(window.escape(raw));
                        } catch (e) {
                            nick = '';
                        }
                    }
                    if (flags & 4) {
                        if (offset + 4 > view.byteLength) { _lmLbCut = 'id'; break; }
                        id = wireId = view.getUint32(offset, true);
                        hasWireId = true;
                        offset += 4;
                    }
                    if (flags & 8) {
                        nick = this.playerNick;
                        id = 'isPlayer';
                        nextPosition = position;
                    }
                    if (flags & 16) {
                        isFriend = true;
                        nextFriends++;
                    }
                    nextRows.push({
                        nick: nick,
                        id: id,
                        wireId: wireId,
                        hasWireId: hasWireId,
                        isFriend: isFriend,
                        isFBFriend: isFBFriend
                    });
                }
                if (_lmLbCut) { this._lmDecodeError('opcode ' + view.getUint8(0) + ': leaderboard cut at a ' + _lmLbCut + ' (' + view.byteLength + ' bytes)'); break; }
                this.leaderboard = nextRows;
                this.friends = nextFriends;
                this.playerPosition = nextPosition;
                /* a whole 54 only: its header beside the board's length, own row and friends (counts only) */
                if (_lm54H >= 0 && window._lmProtocolAuditEnabled && window.lmProtocolAudit && window.lmProtocolAudit.lb54Board) window.lmProtocolAudit.lb54Board(this, _lm54H, nextRows.length, nextPosition, nextFriends);
                break;
            }
            case 54:

                lmSpectTrace('[SPECT] case 54');
                break;

            case 69:
                /* as the main client: a cut list keeps the last ghost cells (it was cleared,
                 * then threw half-way) */
                if (view.byteLength < 3) { this._lmDecodeError('opcode 69: ' + view.byteLength + ' bytes'); break; }
                const length = view.getUint16(offset, true);
                if (3 + length * 13 > view.byteLength) { this._lmDecodeError('opcode 69: ' + view.byteLength + ' bytes for ' + length + ' records'); break; }
                offset += 2;
                this.ghostCells = /** @type {LmSpectGhost[]} */ (([]) as LmSpectGhost[]);
                for (let i = 0; i < length; i++) {
                    const x = view.getInt32(offset, true);
                    offset += 4;
                    const y = view.getInt32(offset, true);
                    offset += 4;
                    const mass = view.getUint32(offset, true);
                    offset += 4;
                    //false&&console.log(view.getUint8(offset))
                    offset += 1

                    const size = ~~Math.sqrt(100 * mass);
                    this.ghostCells.push({
                        'x': x,
                        'y': y,
                        'size': size,
                        'mass': mass
                    });
                    /* the record's last byte (not known), with its rank and ghost, as the main connection */
                    if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.ghostByte(this, view.getUint8(offset - 1), i, this.ghostCells[i]);
                }
                this._lmGhostTime = this._lmMsgRx || Date.now();
                this.GhostFix()
                break;

            case 85:
                lmSpectTrace('[SPECT] case 85');
                /* A spectator: no unit died and nothing to spawn, so no terminate / menu. It was
                 * removed from spects, and LM.addSpect then opened its Full Map tile again (and
                 * met the captcha again) on the next border packet. */
                if (!this.player) {
                    this._lmSpectStop('captcha', 'captcha requested (opcode 85)', 'pkg.fmg4w.spCaptcha');
                    break;
                }
                toastr.warning("<b>[" + Premadeletter123 + "]:</b> " + lmT('game2.spCaptchaClosed'));
                /* removed like Remove Player (its slot is free again, the others keep theirs) */
                if (typeof lmMbRemoveUnit === 'function') {
                    lmMbRemoveUnit(this, 'removed');
                    break;
                }
                /* MB-R40: a throw in terminate / closeConnection still closes the socket and
                 * takes the unit out of spects (finally; the error goes on after) */
                try {
                    this.terminate()
                } finally {
                    try {
                        /* The v2 captcha is not answered on this socket, so really close the
                         * unit: left connected it stayed in multibox switching and every
                         * respawn() on it got another 85. */
                        this.closeConnection()
                    } finally {
                        var closedIndex = spects.indexOf(this)
                        if (closedIndex !== -1) spects.splice(closedIndex, 1)
                        if (window.multiboxPlayerEnabled === this.number) this._lmFocusTo(0, 'removed')
                        if (typeof lmMbSyncExists === 'function') lmMbSyncExists()
                        else if (this.player && !spects.some(function (s) { return s && s.player; })) legendmod.multiBoxPlayerExists = false
                    }
                }

                break;
            case 87:
                var _lm87Sock = this.socket, _lm87Gen = this.connectionGeneration;
                window.agarCaptcha.requestCaptchaV3("play", /** @param {string} a the v3 token */ (a: string) => {
                    if (!a) return; /* as the main client */
                    /* only to the socket that asked: after a reconnect the token went to the new socket unasked */
                    if (this.socket !== _lm87Sock || this.connectionGeneration !== _lm87Gen) return;
                    const b = this.createView(2 + a.length);
                    b.setUint8(0, 88);
                    for (let c = 0; c < a.length; c++) b.setUint8(1 + c, a.charCodeAt(c));
                    b.setUint8(a.length + 1, 0);
                    this.sendMessage(b)
                }, 0, false, {
                    /* A1: the request waits in the one v3 queue (captcha.js) behind the main
                     * client's: skipped there once this socket is gone, and a spectator's failed
                     * check neither toasts nor opens the main menu (the main player's Play) */
                    alive: () => this.socket === _lm87Sock && this.connectionGeneration === _lm87Gen,
                    quiet: !this.player
                });
                break;
            case 102:
                //this.sendCursor()
                //console.log("[SPECT] SendNick with")
                /* Every 102 used to (re)spawn the unit: honour "Background auto-respawn" after
                 * the first life, and never start a new spawn within 2 s of the last one. */
                /* Since these sockets ping every 3 s, the server's pong (type 31) is a 102 too:
                 * it must not trigger a spawn (spectators spawned, dead units captcha'd every 3 s). */
                /* Spectator sockets never spawn; which 102 spawns, and how: _lm102Kind / _lmSpawn
                 * (an unreadable one never). */
                var _lm102Type = -1, _lm102 = null;
                try {
                    _lm102 = window.decodeMobileData(new Uint8Array(view.buffer, view.byteOffset + 1, view.byteLength - 1));
                    if (_lm102 && _lm102.uncompressedData) _lm102Type = _lm102.uncompressedData.type;
                } catch (e102) { _lm102 = null; }
                /* AP-23: the decoded type and its field presence, as the main unpackageMessage */
                if (window._lmProtocolAuditEnabled && window.lmProtocolAudit && Number.isInteger(_lm102Type) && _lm102Type >= 0) { window.lmProtocolAudit.add(this, 'proto', _lm102Type, 0); window.lmProtocolAudit.protoFields(this, _lm102Type, /** @type {LmProtoEnvelope} decoded (its type was read) */ ((_lm102) as LmProtoEnvelope).uncompressedData); }
                var _lm102Z = !!(_lm102 && !_lm102.uncompressedData && _lm102.compressedData && _lm102.compressedData.length &&
                    typeof window.decodeCompressedMobileData === 'function');
                if (this.player && _lm102Z) {
                    /* a compressed envelope (the main client inflates it too): decided once inflated,
                     * only for the socket and slot it came on, a game over only for the unit's life
                     * as it was when it came (_lm102: not one read while it lived, nor before a life
                     * that began since; the login answer whatever the life) */
                    var _lm102Sock = this.socket, _lm102Gen = this.connectionGeneration, _lm102Epoch = this.slotEpoch;
                    var _lm102Audit = window._lmProtocolAuditEnabled && window.lmProtocolAudit ? window.lmProtocolAudit.epoch : undefined;
                    var _lm102At = { life: this._lmLife || 0, active: this.active === true };
                    window.decodeCompressedMobileData(/** @type {LmProtoEnvelope} decoded (_lm102Z) */ ((_lm102) as LmProtoEnvelope).compressedData).then(/** @param {LmProtoMessage | null | undefined} u */ (u: LmProtoMessage | null | undefined) => {
                        /* AP-01: counted as the main connection's stale inflate (no replay here: these
                         * sockets never open for a replay, so no protocol epoch to compare) */
                        if (this.socket !== _lm102Sock || this.connectionGeneration !== _lm102Gen || this.slotEpoch !== _lm102Epoch || this.closedByUser) { window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto'); return; }
                        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit && u && Number.isInteger(u.type)) { window.lmProtocolAudit.add(this, 'proto', u.type, 0, _lm102Audit); window.lmProtocolAudit.protoFields(this, u.type, u, _lm102Audit); }
                        /* still the unit it was (a spectator's 102 never plays) */
                        if (this.player === true) this._lm102(u ? u.type : -1, _lm102At);
                    }, () => { });
                } else {
                    /* AP-23: a passive spectator's compressed envelope, inflated only for the protocol
                     * inventory while it is on (its inner type and field presence; nothing of it
                     * plays: it goes on as an unreadable 102, below, as with the inventory off), at
                     * most 4 at a time per spectator, one more dropped and counted as a stale inflate */
                    if (_lm102Z && !this.player && window._lmProtocolAuditEnabled && window.lmProtocolAudit) {
                        if ((this._lm102Audits | 0) >= 4) { window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto'); }
                        else {
                            var _lm102ASock = this.socket, _lm102AGen = this.connectionGeneration, _lm102AEpoch = this.slotEpoch, _lm102AP = null, _lm102AAudit = window.lmProtocolAudit.epoch;
                            try { _lm102AP = window.decodeCompressedMobileData(/** @type {LmProtoEnvelope} decoded (_lm102Z) */ ((_lm102) as LmProtoEnvelope).compressedData); } catch (eZ) { _lm102AP = null; }
                            if (_lm102AP && typeof _lm102AP.then === 'function') {
                                this._lm102Audits = (this._lm102Audits | 0) + 1;
                                _lm102AP.then(/** @param {LmProtoMessage | null | undefined} u */ (u: LmProtoMessage | null | undefined) => {
                                    this._lm102Audits--;
                                    if (this.socket !== _lm102ASock || this.connectionGeneration !== _lm102AGen || this.slotEpoch !== _lm102AEpoch || this.closedByUser) { window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto'); return; }
                                    if (window._lmProtocolAuditEnabled && window.lmProtocolAudit && u && Number.isInteger(u.type)) { window.lmProtocolAudit.add(this, 'proto', u.type, 0, _lm102AAudit); window.lmProtocolAudit.protoFields(this, u.type, u, _lm102AAudit); }
                                }, () => { this._lm102Audits--; });
                            }
                        }
                    }
                    this._lm102(_lm102Type);
                }
                lmSpectTrace('[SPECT] case 102');
                //console.log(Date.now() - this.timeStarted, this.player, this.active, this.annoucementTold)
                if (this._lmServerType !== 'expandingland' && Date.now() - this.timeStarted > 4000 && this.player && !this.active && !this.annoucementTold) {
                    this.annoucementTold = true
                    toastr.warning("<b>[" + Premadeletter123 + "]:</b> " + lmT('game2.spSlowStart'));
                }
                break;
            case 103:
                this.accessTokenSent = true
                lmSpectTrace('[SPECT] case 103');
                /* MB-R02: only a skin P1's profile still has. P1 given a profile without one while
                 * alive keeps its spawn skin in ogarcopythelb (setPlayerSettings waits for the
                 * death), and that skin may be another player's now (a swap): under P1's nick it
                 * was P1's again (_lmRefreshP1ProfileSkin had cleared it) */
                var _lm103Prof = typeof profiles !== 'undefined' && profiles ? profiles[application.selectedProfile] : null;
                if (!_lm103Prof || _lm103Prof.skinURL === ogarcopythelb.skinURL) application.cacheCustomSkin(ogarcopythelb.nick, ogario.playerColor, ogarcopythelb.skinURL);
                /* (legacy) the server's answer to the login: the token is marked as sent above, so
                 * logging in again here could send none (sendAccessToken) and only opened a popup
                 * or a second guest spawn (getTheOppositeSocialToken is once per socket) */
                break;
            case 104:
                lmSpectTrace('[SPECT] case 104');

                break;
            case 114:
                console.error('[Agario] Spectate mode is full')
                lmSpectTrace('[SPECT] case 114');
                /* the server takes no more spectators: the socket stayed open (and counted
                 * toward the per-IP limit) with a tile sender that reached nobody. Whether agar.io
                 * still serves a spectator after a 114 is not known: it is closed only if it gets
                 * no fresh view within LM_TILE_STALE_MS. */
                if (!this.player) this._lmRefusePending();

                break;
            case 160:

                lmSpectTrace('[SPECT] case 160');

                break;
            case 161:
                //console.log('case 161');

                break;
            case 176:
                lmSpectTrace('[SPECT] case 176');

                break;
            case 177:
                lmSpectTrace('[SPECT] case 177');

                break;
            case 178:

                lmSpectTrace('[SPECT] case 178');

                break;
            case 179:

                lmSpectTrace('[SPECT] case 179');

                break;
            case 180:

                lmSpectTrace('[SPECT] case 180');

                break;
            case 226:
                const ping = view.getUint16(1, true);
                view = this.createView(3);
                view.setUint8(0, 227);
                /* little-endian, like the read above (main client and Delta do the same) */
                view.setUint16(1, ping, true);
                this.sendMessage(view);

                break;
            case 241:
                this.protocolKey = view.getUint32(offset, true);
                //console.log('[SPECT] Received protocol key:', this.protocolKey);
                const agarioReader = new Uint8Array(view.buffer, offset += 4);
                this.clientKey = this.generateClientKey(/** @type {string} the URL connect() opened */ ((this.ws) as string), agarioReader);
                if (this.integrity && !this.pingInterval) this.pingInterval = setInterval(() => this.sendPing(), 3000);
                /* lifecycle: the cipher key (with the hello, the socket takes a spawn: _lmSpawnReady) */
                this._lmUnitSync('hello');
                break;
            case 242:
                lmSpectTrace('[SPECT] case 242');
                this.serverTime = view.getUint32(offset, true) * 1000;
                this.serverTimeDiff = Date.now() - this.serverTime;
                /* AP-04: the main connection's monotonic anchor (lmNativeServerNow), one object
                 * per connection; generation: this socket's connectionGeneration */
                const _lmClk = this._lmServerClock || (this._lmServerClock = { generation: 0, serverMs: 0, receivedMono: 0 });
                _lmClk.generation = this.connectionGeneration;
                _lmClk.serverMs = this.serverTime;
                _lmClk.receivedMono = typeof performance !== 'undefined' ? performance.now() : 0;
                this._lmHello = true;

                if (this.player == true) {
                    if (this._lmServerType === 'expandingland' && !this.integrity) {
                        this._lmUnitSync('hello');
                        this._lmTryElInitialSpawn();
                        break;
                    }
                    /* AUTH-3: the hello read (_lmSpawnReady) written before its spawn or login below,
                     * whose dead wait test (_lmSpawn: _lmDeadIdle) then finds the state current */
                    this._lmUnitSync('hello')
                    /* one unit logs in with the other provider's account (lmMbTokenSlot), the
                     * others play as guests: one account on two sockets logs the other out. A
                     * repeated hello after this socket's first spawn went out asks for nothing. */
                    if (this._lmSpawnGen === this.connectionGeneration) {
                        /* nothing */
                    } else if (typeof lmMbTokenSlot === 'function' && !lmMbTokenSlot(this)) {
                        this._lmSpawn('hello')
                    } else {
                        /* every socket of the holder logs in the same way, by connection
                         * generation (getTheOppositeSocialToken is once per socket: the token,
                         * then the login answer spawns it). The same server URL as before
                         * (window.MultiWS) sent the token and a spawn at once: a guest spawn
                         * before the login was answered, or while its new popup opened. */
                        this.getTheOppositeSocialToken()
                    }
                    /* lifecycle: the hello read (its spawn or login wrote their own step) */
                    this._lmUnitSync('hello')
                } else {
                    this.sendSpectate();
                }
                if (this.staticX != null && this.staticY != null) {
                    this.startStaticPositionController();
                    if (!this.player) {
                        /* MB-R30/R31: on a repeated hello, sendSpectate above
                         * resets the server's spectate state. Reset the local
                         * flag so sendFreeSpectate re-sends the free-spectate
                         * packet instead of skipping (the idempotency guard
                         * in sendFreeSpectate compares local vs desired). */
                        this.isFreeSpectate = false;
                        this.sendFreeSpectate(true)
                    }
                }
                break;
            case 255:
                //this.constantrecalculation2()
                /* MB-R38: a block refused (it does not decode, decodes to nothing, an unknown or cut
                 * inner packet, a cut world update) moves no life on: no recalculation, no death */
                if (this.handleSubmessage(view) === true) this.beforecalculation() //render calculations i put them here to avoid another interval
                break;
            case 16: //specific private servers
                //console.log('[SPECT] case 16');
                /* the message as this view holds it (its byteOffset / byteLength: the bundled Buffer
                 * wraps that part of the ArrayBuffer, no copy). MB-R38: only a whole update applied
                 * (updateCells true) is evidence of a death; a refused one leaves the life as it is. */
                if (this.updateCells(new window.buffer.Buffer(view.buffer, view.byteOffset, view.byteLength), offset) === true) {
                    //jimboy3100
                    this._lmOwnLost(false);
                    this.beforecalculation()
                }
                break;
            case 64: //specific private servers
                /* setMapOffset keeps the first usable (on agar.io: full-map) border;
                 * taking only the very first packet could fix a partial one. */
                /* a cut border set some of the four sides, then threw */
                if (view.byteLength < offset + 32) { this._lmDecodeError('opcode 64: ' + view.byteLength + ' bytes'); break; }
                if (!this.mapOffsetFixed || this._lmServerType === 'expandingland') {
                    if (!this._lmAcceptBorder(
                        view.getFloat64(offset, true),
                        view.getFloat64(offset + 8, true),
                        view.getFloat64(offset + 16, true),
                        view.getFloat64(offset + 24, true)
                    )) this._lmDecodeError('opcode 64: invalid border');
                }
                break;
            case 99:
                if (this.player && !this.active && this._lmServerType === 'expandingland' &&
                    this._lmSpawnGen === this.connectionGeneration && this._lmLastSpawnReq &&
                    Date.now() - this._lmLastSpawnReq <= 10000 && view.byteLength >= 7 && view.byteLength <= 1024 && (view.getUint8(1) & 128)) {
                    const readZero = (at: number) => {
                        let text = '';
                        while (at < view.byteLength) {
                            const c = view.getUint8(at++);
                            if (!c) return { text, at };
                            text += String.fromCharCode(c);
                        }
                        return null;
                    };
                    const from = readZero(5), msg = from && from.text === 'SERVER' ? readZero(from.at) : null;
                    if (msg) {
                        /** @type {'capacity' | 'entity-pool' | null} */
                        const kind = /^(?:Room|Server) has maximum [0-9]+ players\. You can spectate\.$/.test(msg.text) ? 'capacity' :
                            msg.text === 'Too many entities! Try again in a moment.' ? 'entity-pool' : null;
                        if (kind) this._lmElSpawnNotice = { kind, at: Date.now() };
                    }
                }
                break;
            case 240:
                if (!this.integrity && view.byteLength >= 3 && view.getUint8(1) === 0x4c && view.getUint8(2) === 0x57) {
                    const newlyIdentified = this._lmServerType !== 'expandingland';
                    this._lmServerType = 'expandingland';
                    if (newlyIdentified) {
                        this._lmArmElStartupNotice(true);
                        if (this.viewMinX != null && this.viewMinY != null && this.viewMaxX != null && this.viewMaxY != null) {
                            this.setMapOffset(this.viewMinX, this.viewMinY, this.viewMaxX, this.viewMaxY);
                        }
                    }
                    if (!this._lmElBeacon) {
                        this._lmElBeacon = this.sendMessage(new DataView(new Uint8Array([240, 0x4c, 0x4d]).buffer)) === true;
                    }
                    if (this.player) this._lmTryElInitialSpawn();
                }
                break;
            case 56:
            case 130:
            case 182:
            case 214:
            case 243:
            case 254:
                break;
            default:
                console.log('[SPECT] Unknown opcode:', view.getUint8(0));
                break;
        }
    }

    /** @returns {boolean} */
    /*
     * The nick a unit spawns with: its player slot's profile (lmUnitProfileIdx: P2 mbSlots[1],
     * P3 mbSlots[2] ...), whatever Settings "Players glow (profile colors)" (multiBoxShadow) is;
     * the main nick (#nick) only when that profile has none. The glow is how the cells look and
     * nothing else: it used to choose the nick too (the 2020 "Player 1 & 2" option), so with it
     * off a unit spawned with P1's nick while its own cells showed its profile's (_lmAdoptOwn).
     * this.nick is the nick sent: its own cells show it (_lmAdoptOwn), the server's name stays
     * in cell._lmSrvName. A slot without a profile of its own (lmUnitProfileIdx -1: none was
     * free) spawns with no nick and no profile skin, never another profile's (MB-R10: it took
     * profile 0, often P1's).
     */
    handleSendNick(): boolean {
        var prof = profiles[lmUnitProfileIdx(this)];
        var nick = !prof ? '' : prof.nick ? prof.nick : this._lmServerType === 'expandingland' ? '' : $("#nick").val();
        /* the request was queued (sendNick): _lmSpawn counts only such a one. MB-R31: a refused
         * one sets no nick and loads no skin (the cells keep showing the nick they spawned with) */
        if (this.sendNick(nick, (prof && prof.skinURL) || undefined) !== true) return false;
        this.nick = nick;
        if (prof && prof.nick && prof.skinURL) {
            lmPreloadUnitSkin(prof.skinURL);
        }
        return true;
    }

    /* Kept for older callers: orientation now comes from detectOrientation(). */
    GhostFix() {
        this.detectOrientation();
    }

    /** border known and orientation verified (or a conflicted player) @returns {boolean} */
    /*
     * Offset and orientation known: positions (and the camera) can be trusted.
     * A spectator connection only once its orientation is VERIFIED (or nothing to verify);
     * a multibox unit also while CONFLICTED (it was verified on this socket: it keeps its
     * place, controls and camera while it is checked again). A PROVISIONAL unit (not
     * verified yet, the orientation a guess) has no place on this map: not for the camera,
     * the minimap and the cells round it, its own cells are drawn only where the main
     * connection confirms them (most unit sockets have a mirrored frame: the camera and its
     * cells were at the mirrored place until it was verified, 0.2 - 2.8 s), its first spawn
     * waits for it (_lmSpawnHold) and its cursor holds (_lmAimSend). Its own cell seen by the
     * main connection verifies it within two updates (lmMbFrameHide, _lmOwnCellVote). No
     * timeout ever accepts an unverified orientation: it was taken for good after 10 s
     * without top-player data, and a wrong guess was never corrected.
     */
    transformReady(): boolean {
        if (!this.mapOffsetFixed) return false;
        if (!this.integrity || this._lmSameFrame || this._lmOri === 'VERIFIED') return true;
        return this.player === true && this._lmOri === 'CONFLICTED';
    }

    /** border known and orientation verified, for the reconciliation @returns {boolean} */
    /*
     * May this connection's cells and pellets take part in the cross-connection
     * reconciliation (twins, the shared food list, the food reference)? Only with its
     * transform verified: border known and orientation VERIFIED (or nothing to verify:
     * private servers, Expanding Land). PROVISIONAL and CONFLICTED sources must not
     * hide, replace or be matched with another connection's copies; a multibox unit in
     * those states draws its own cells (PROVISIONAL: only where the main connection has a
     * copy at its place; CONFLICTED: not where it has one at a mirrored place, lmMbFrameHide).
     */
    _lmFeedOk(): boolean {
        if (this.tile != null && this.socket && this._lmTQShut === this.socket) return false;
        if (!this.mapOffsetFixed) return false;
        return !this.integrity || this._lmSameFrame || this._lmOri === 'VERIFIED';
    }

    /** @param {'WAITING_BORDER' | 'PROVISIONAL' | 'VERIFIED' | 'CONFLICTED'} state */
    _lmOriSet(state: 'WAITING_BORDER' | 'PROVISIONAL' | 'VERIFIED' | 'CONFLICTED') {
        if (state !== this._lmOri) {
            /* residual evidence is per transform state; d is verified again after a new orientation or a conflict (d itself stays) */
            this._lmXfRev = (this._lmXfRev || 0) + 1;
            this._lmCalibSnaps = /** @type {LmCalibSnap[]} */ (([]) as LmCalibSnap[]);
            if (state !== 'VERIFIED') this.foodCalibrated = false;
            if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
            /* the food list adds the pellets kept out while not fed when it sees the feed state
             * change (ogario.v4.js lmFoodFrame), but that runs only from drawFood: with no frame
             * between (hidden tab, food hidden) a round trip through CONFLICTED lost them for good */
            if (typeof _lmFood !== 'undefined' && _lmFood) _lmFood.feed.delete(this.number);
        }
        this._lmOri = state;
        this.ghostFixed = state === 'VERIFIED';
        /* MB-R14: record when CONFLICTED was entered so the vote function
         * can reset calibration after a timeout. */
        if (state === 'CONFLICTED') {
            if (!this._lmOriConflictAt) this._lmOriConflictAt = Date.now();
        } else {
            this._lmOriConflictAt = 0;
        }
    }

    /** @returns {number} */
    _lmOriIndex(): number {
        return (this.fixX < 0 ? 1 : 0) + (this.fixY < 0 ? 2 : 0);
    }

    /** @param {number} c a candidate of LM_ORI @param {string} why */
    /*
     * One decisive observation (top players or shared food) for candidate c of LM_ORI.
     * PROVISIONAL / CONFLICTED: 2 in a row verify it (3 for a candidate other than the
     * last verified one when CONFLICTED); VERIFIED: one against it makes it CONFLICTED
     * (the cells stay where they are until a candidate is verified again).
     */
    _lmOriVote(c: number, why: string) {
        /* MB-R14: if CONFLICTED for more than 10 s (alternating votes preventing
         * a streak), reset calibration to PROVISIONAL so the evidence rules are
         * reapplied cleanly. The timeout does NOT manufacture evidence; it just
         * clears the stricter 3-vote requirement for a different candidate. */
        if (this._lmOri === 'CONFLICTED' && this._lmOriConflictAt &&
            Date.now() - this._lmOriConflictAt > 10000) {
            console.warn('[SPECT] Unit ' + this.number + ': CONFLICTED for >10 s, resetting to PROVISIONAL (' + why + ')');
            this._lmOriSet('PROVISIONAL');
            this._lmOriStreakC = -1;
            this._lmOriStreakN = 0;
            /* fall through: this vote counts as the first observation under PROVISIONAL */
        }
        if (this._lmOriStreakC === c) this._lmOriStreakN++;
        else { this._lmOriStreakC = c; this._lmOriStreakN = 1; }
        if (this._lmOri === 'VERIFIED') {
            if (c !== this._lmOriIndex()) {
                this._lmOriSet('CONFLICTED');
                console.warn('[SPECT] Unit ' + this.number + ': ' + why + ' disagree with the verified orientation; checking again');
            }
            return;
        }
        var need = this._lmOri === 'CONFLICTED' && c !== this._lmOriVerifiedC ? 3 : 2;
        if (this._lmOriStreakN < need) return;
        this._lmApplyTransform(LM_ORI[c][0], LM_ORI[c][1], this.fix3x, this.fix3y);
        this._lmOriVerifiedC = c;
        this._lmOriSet('VERIFIED');
        console.log('[SPECT] Unit ' + this.number + ' orientation vs main (x, y):', LM_ORI[c][0], LM_ORI[c][1], '(verified by ' + why + ')');
    }

    /** @param {number} m 0 none, 1 x, 2 y, 3 both mirrored */
    /*
     * Its own cells as the main connection sees them (lmMbFrameHide): a main copy of the same
     * server name and size only at its own place (m 0) or only at the place mirrored on x (1),
     * on y (2) or on both (3), and every own cell with such a copy agreeing. One vote for that
     * orientation per world update of this unit while it is not VERIFIED: a unit's new cell is
     * in the main view whenever the players are close, so it is verified within two updates
     * (top players and shared food took 0.2 - 2.8 s).
     */
    _lmOwnCellVote(m: number) {
        if (!this.mapOffsetFixed || !this.integrity || this._lmSameFrame || this._lmOri === 'VERIFIED' || !(m >= 0 && m <= 3)) return;
        var w = this._lmWorldAt || 0;
        if (!w || w === this._lmOwnVoteW) return;
        this._lmOwnVoteW = w;
        this._lmOriVote(this._lmOriIndex() ^ m, 'its own cell on the main connection');
    }

    /*
     * Is this connection's map mirrored compared with the main one?
     *
     * agar.io can give each connection a mirrored map (per axis). The top players
     * (opcode 69 "ghost cells") are the same players on both connections. Both lists go
     * to world coordinates (k * (raw - C) on each connection, main: rawX/rawY)
     * and each of the 4 candidates is scored by the players that pair up one-to-one by
     * mass AND place (lmGhostOrientationCounts); pairing by mass alone could take the
     * wrong one. Only lists received within LM_GHOST_MAX_DT of each other are compared
     * (players move: the place tolerance grows with the gap by the measured speed bound),
     * each pair of lists once, only players with one candidate of their mass in reach
     * count, a candidate must clearly win (players near a centre line fit both signs), and
     * votes are LM_GHOST_VOTE_GAP apart. Evaluated again on every new pair, also once
     * verified.
     *
     * Private servers don't mirror: nothing to detect there.
     */
    detectOrientation() {
        if (!this.mapOffsetFixed || this._lmSameFrame) return;
        if (!this.integrity) {
            if (this._lmOri !== 'VERIFIED') this._lmOriSet('VERIFIED');
            return;
        }
        var mainList = legendmod.ghostCells, mine = this.ghostCells;
        var tm = legendmod.ghostCellsTime || 0, ts = this._lmGhostTime || 0;
        if (!mainList || !mainList.length || !mine || !mine.length || !tm || !ts) return;
        var dt = Math.abs(tm - ts);
        if (dt > LM_GHOST_MAX_DT) return;
        var last = this._lmGhostPair;
        if (last && (last[0] === tm || last[1] === ts)) return;
        this._lmGhostPair = [tm, ts];
        var cmx = lmMainCentre(0), cmy = lmMainCentre(1), mkx = lmMainScale(0), mky = lmMainScale(1);
        var cx = -this.mapOffsetX, cy = -this.mapOffsetY, kx = this._lmKX || 1, ky = this._lmKY || 1;
        var ref = [], obs = [], i;
        for (i = 0; i < mainList.length; i++) {
            var m = mainList[i];
            if (m && Number.isFinite(m.rawX) && Number.isFinite(m.rawY) && m.mass > 0) ref.push({ x: (m.rawX - cmx) * mkx, y: (m.rawY - cmy) * mky, mass: m.mass });
        }
        for (i = 0; i < mine.length; i++) {
            var g = mine[i];
            if (g && Number.isFinite(g.x) && Number.isFinite(g.y) && g.mass > 0) obs.push({ x: kx * (g.x - cx), y: ky * (g.y - cy), mass: g.mass });
        }
        if (!ref.length || !obs.length) return;
        var counts = lmGhostOrientationCounts(ref, obs, LM_GHOST_TOL0 + LM_GHOST_SPEED * dt, LM_GHOST_MASS, true);
        this._lmGhostCounts = counts;
        var c = lmDecideOrientation(counts, 2, 2, 0.5);
        if (c < 0) return;
        /* the same players a second later are not a second confirmation */
        if (this._lmGhostVoteT && Math.abs(tm - this._lmGhostVoteT) < LM_GHOST_VOTE_GAP) return;
        this._lmGhostVoteT = tm;
        this._lmOriVote(c, counts[c] + ' top players');
    }

    /** @param {number} fixX @param {number} fixY */
    /* Legacy setter: set the orientation and move the cells already placed. */
    setOrientation(fixX: number, fixY: number) {
        this._lmApplyTransform(fixX, fixY, this.fix3x, this.fix3y);
        this._lmOriVerifiedC = this._lmOriIndex();
        this._lmOriSet('VERIFIED');
    }

    /** @returns {LmSpectXf} */
    /* the current transform as a snapshot (see lmXfFwd / lmXfInv) */
    _lmXf(): LmSpectXf {
        return {
            ok: !!this.mapOffsetFixed, same: !!this._lmSameFrame,
            cx: -this.mapOffsetX, cy: -this.mapOffsetY, sx: this.fixX, sy: this.fixY, dx: this.fix3x, dy: this.fix3y,
            kx: this._lmKX || 1, ky: this._lmKY || 1, mx: lmMainCentre(0), my: lmMainCentre(1), mkx: lmMainScale(0), mky: lmMainScale(1)
        };
    }

    /** @param {number} sx @param {number} sy @param {number} dx @param {number} dy */
    /* new s and d: every cell already placed is reprojected */
    _lmApplyTransform(sx: number, sy: number, dx: number, dy: number) {
        if (sx === this.fixX && sy === this.fixY && dx === this.fix3x && dy === this.fix3y) return;
        var old = this._lmXf();
        /* pending residual evidence was measured under the old transform; a new orientation needs d verified again */
        this._lmXfRev = (this._lmXfRev || 0) + 1;
        this._lmCalibSnaps = /** @type {LmCalibSnap[]} */ (([]) as LmCalibSnap[]);
        if (sx !== this.fixX || sy !== this.fixY) this.foodCalibrated = false;
        this.fixX = sx;
        this.fixY = sy;
        this.fix3x = dx;
        this.fix3y = dy;
        if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
        this._lmReproject(old);
    }

    /** @param {LmSpectXf} oldT */
    /*
     * Put this connection's cells where the current transform says. The target (the
     * last packet's position) comes from the raw value stored at decode time
     * (_lmRawX/_lmRawY); the drawn and start positions of the running interpolation, and
     * every position of a cell animating its removal (it moves to its eater), are mapped
     * from the old transform to the new one. Both are affine, so this is exact for
     * points between start and target too. Rotate Map is applied the same way by both.
     * This replaces moveExistedCells / _lmRawOf, which rebuilt raw values from drawn ones.
     */
    _lmReproject(oldT: LmSpectXf) {
        var newT = this._lmXf(), gen = this.connectionGeneration;
        /** @param {number} v @returns {number} */
        var mapX = function (v: number): number { return lmXfFwd(lmXfInv(v, 0, oldT), 0, newT); };
        /** @param {number} v @returns {number} */
        var mapY = function (v: number): number { return lmXfFwd(lmXfInv(v, 1, oldT), 1, newT); };
        /* velocity (units per ms, used to extrapolate between packets) follows the linear
         * part of the map only: a flip negates it, a scale scales it, a shift leaves it */
        var kvx = mapX(1) - mapX(0), kvy = mapY(1) - mapY(0);
        if (typeof _lmMbEase !== 'undefined' && typeof _lmMbEase.reproject === 'function') {
            var source = this.number;
            _lmMbEase.reproject(kvx, kvy, function (cell) {
                return (cell._lmSrc === source || cell.spectator === source) &&
                    (cell._lmGen === undefined || cell._lmGen === gen);
            });
        }
        this._lmForEachUnitCell(function (cell) {
            /* a cell of an earlier socket (its removal fade) was drawn under that socket's
             * transform, not this one's: it keeps its drawn place until the fade ends */
            if (cell._lmGen !== undefined && cell._lmGen !== gen) return;
            if (cell._lmVX) cell._lmVX *= kvx;
            if (cell._lmVY) cell._lmVY *= kvy;
            var live = !cell.removed && cell._lmGen === gen;
            if (Number.isFinite(cell.x)) cell.x = mapX(cell.x);
            if (Number.isFinite(cell.y)) cell.y = mapY(cell.y);
            if (Number.isFinite(cell.startX)) cell.startX = mapX(cell.startX!);
            if (Number.isFinite(cell.startY)) cell.startY = mapY(cell.startY!);
            if (Number.isFinite(cell.oldX)) cell.oldX = mapX(cell.oldX);
            if (Number.isFinite(cell.oldY)) cell.oldY = mapY(cell.oldY);
            if (live && Number.isFinite(cell._lmRawX)) cell.targetX = lmXfFwd(cell._lmRawX!, 0, newT);
            else if (Number.isFinite(cell.targetX)) cell.targetX = mapX(cell.targetX);
            if (live && Number.isFinite(cell._lmRawY)) cell.targetY = lmXfFwd(cell._lmRawY!, 1, newT);
            else if (Number.isFinite(cell.targetY)) cell.targetY = mapY(cell.targetY);
        });
        /* the unit's centre (the mean of its own cells, drawn under the old transform) moves with
         * them (affine: exact): left, the cursor loop sent it (hold, keep moving, pause) through
         * the new transform until the next update recomputed it, the mirrored place for a
         * provisional guess turned round. A centre of an earlier life or socket (no own cell of
         * this socket now) stays as it is. */
        var own = this.player && typeof this.getOwnPlayerCells === 'function' ? this.getOwnPlayerCells() : null;
        if (own && own.length && own[0] && own[0]._lmGen === gen && Number.isFinite(this.playerX) && Number.isFinite(this.playerY)) {
            this.playerX = mapX(this.playerX);
            this.playerY = mapY(this.playerY);
        }
    }

    /** @param {(cell: LmCell) => void} fn */
    /* Every cell of this unit, including those still animating their removal: its own
     * index (lmObsOfSource, ogario.v4.js) and the short list of removed cells, not a scan
     * of every cell of the world (an older core without the index: the scan). */
    _lmForEachUnitCell(fn: (cell: LmCell) => void) {
        var n = this.number;
        /** @param {LmCell | null | undefined} c @returns {boolean | null | undefined} */
        var mine = function (c: LmCell | null | undefined): boolean | null | undefined { return c && (c._lmSrc === n || c.spectator === n); };
        var own = typeof lmObsOfSource === 'function' ? lmObsOfSource(n) : undefined;
        if (own !== undefined) {
            if (own) own.forEach(function (c) { if (mine(c)) fn(c); });
        } else {
            var cells = legendmod.indexedCells;
            if (cells) {
                for (var id in cells) {
                    if (!Object.prototype.hasOwnProperty.call(cells, id)) continue;
                    if (mine(cells[id])) fn(cells[id]);
                }
            }
        }
        var removed = legendmod.removedCells;
        if (removed) {
            for (var r = 0; r < removed.length; r++) {
                if (mine(removed[r])) fn(removed[r]);
            }
        }
    }

    /** @param {number} x @returns {number} */
    /* the contract itself (no Rotate Map): this connection's raw <-> world */
    rawToWorldX(x: number): number { return this._lmSameFrame ? (x - lmMainCentre(0)) * lmMainScale(0) : lmRawToWorld(x, -this.mapOffsetX, this.fixX, this.fix3x, this._lmKX || 1); }
    /** @param {number} y @returns {number} */
    rawToWorldY(y: number): number { return this._lmSameFrame ? (y - lmMainCentre(1)) * lmMainScale(1) : lmRawToWorld(y, -this.mapOffsetY, this.fixY, this.fix3y, this._lmKY || 1); }
    /** @param {number} x @returns {number} */
    worldToRawX(x: number): number { return this._lmSameFrame ? x / lmMainScale(0) + lmMainCentre(0) : lmWorldToRaw(x, -this.mapOffsetX, this.fixX, this.fix3x, this._lmKX || 1); }
    /** @param {number} y @returns {number} */
    worldToRawY(y: number): number { return this._lmSameFrame ? y / lmMainScale(1) + lmMainCentre(1) : lmWorldToRaw(y, -this.mapOffsetY, this.fixY, this.fix3y, this._lmKY || 1); }
    /** @param {number} x @returns {number} */
    /* a point in the main client's raw frame WITHOUT Rotate Map -> the integer raw position
     * this connection sends */
    mainToRawX(x: number): number { return this.mapOffsetFixed ? Math.round(this.worldToRawX((x - lmMainCentre(0)) * lmMainScale(0))) : x; }
    /** @param {number} y @returns {number} */
    mainToRawY(y: number): number { return this.mapOffsetFixed ? Math.round(this.worldToRawY((y - lmMainCentre(1)) * lmMainScale(1))) : y; }

    /** its raw coordinate on an axis mapped into the main display space @param {number} x @returns {number} */
    /*
     * This connection's raw coordinates -> the main client's drawn coordinates:
     * world = s * k * (raw - C) + d, to the main frame (/ main k + main centre), then the main client's
     * Rotate Map flip. Same arithmetic as lmXfFwd(x, axis, this._lmXf()), written out
     * on its own fields (developers/tests/debugviewports.js runs it alone). Until the
     * orientation is verified the provisional one is used; a later decision reprojects.
     */
    getX(x: number): number {
        if (this.mapOffsetFixed) {
            var res = this._lmSameFrame ? x : (this.fixX * (this._lmKX || 1) * (x + this.mapOffsetX) + this.fix3x) /
                (Number.isFinite(legendmod._lmBorderKX) && legendmod._lmBorderKX > 0 ? legendmod._lmBorderKX : 1) +
                (this._lmServerType === 'expandingland' ? lmMainCentre(0) : (Number.isFinite(legendmod._lmBorderCX) ? legendmod._lmBorderCX : -legendmod.mapOffsetX));
            if (window.legendmod && window.legendmod.vector && window.legendmod.vector[window.legendmod.vnr] && window.legendmod.vector[window.legendmod.vnr][0]) {
                res = legendmod.mapMaxX - (res - legendmod.mapMinX);
            }
            return res;
        }
        return x;
    }

    /** @param {number} y @returns {number} */
    getY(y: number): number {
        if (this.mapOffsetFixed) {
            var res = this._lmSameFrame ? y : (this.fixY * (this._lmKY || 1) * (y + this.mapOffsetY) + this.fix3y) /
                (Number.isFinite(legendmod._lmBorderKY) && legendmod._lmBorderKY > 0 ? legendmod._lmBorderKY : 1) +
                (this._lmServerType === 'expandingland' ? lmMainCentre(1) : (Number.isFinite(legendmod._lmBorderCY) ? legendmod._lmBorderCY : -legendmod.mapOffsetY));
            if (window.legendmod && window.legendmod.vector && window.legendmod.vector[window.legendmod.vnr] && window.legendmod.vector[window.legendmod.vnr][1]) {
                res = legendmod.mapMaxY - (res - legendmod.mapMinY);
            }
            return res;
        }
        return y;
    }

    /** @param {number} x @returns {number} */
    /* Drawn coordinates (cursor, unit centre) -> the integer raw position sent to this
     * connection: the exact inverse of getX, rounded once (setInt32 truncated it, up to
     * 1 unit toward 0). */
    convertX(x: number): number {
        if (!this.mapOffsetFixed) return x; /* getX is the identity until then too */
        return Math.round(lmXfInv(x, 0, this._lmXf()));
    }

    /** @param {number} y @returns {number} */
    convertY(y: number): number {
        if (!this.mapOffsetFixed) return y;
        return Math.round(lmXfInv(y, 1, this._lmXf()));
    }

    /** @param {number} rawX @param {number} rawY @param {number} size @param {number} now @param {LmCell | null} [cell]
     * @returns {LmFoodAnchor | undefined} */
    /* a new food pellet seen by this connection: its authoritative raw place, for the checks
     * (see lmAnchorLive); the newest LM_ANCHOR_MAX, oldest replaced first */
    _lmAnchorPush(rawX: number, rawY: number, size: number, now: number, cell?: LmCell | null): LmFoodAnchor | undefined {
        if (!this._lmAnchors) return;
        var a = { sourceId: this.number, generation: this.connectionGeneration, rawId: cell ? cell._lmRawId : null,
            rawX: rawX, rawY: rawY, size: size, observedAt: now, alive: true, cell: cell || null, voted: false };
        if (this._lmAnchors.length < LM_ANCHOR_MAX) this._lmAnchors.push(a);
        else {
            var old = this._lmAnchors[this._lmAnchorNext];
            if (old) { old.alive = false; old.cell = null; }
            this._lmAnchors[this._lmAnchorNext] = a;
            this._lmAnchorNext = (this._lmAnchorNext + 1) % LM_ANCHOR_MAX;
        }
        return a;
    }

    /** @param {number} now */
    /*
     * Orientation and d from stationary food this connection shares with the main one or
     * with any connection whose orientation is verified (lmFoodReference). This replaces
     * calibrateWithFood, which matched food by id (ids need not be shared between
     * connections), used drawn positions, took the mean of 4 pellets, accepted up to 64
     * units and compared only with the main connection. Food is matched here by its
     * authoritative position (raw -> world) and size, one-to-one. For each of the 4
     * candidates: the inliers around the median residual; a clear winner with >= 8 is one
     * orientation vote (against any verified connection). With the orientation verified, on
     * every live anchor: >= 8 inliers (within 2 units of the median residual), at least half
     * the matches, and no second cluster of half their support; the median of two such checks
     * >= 1 s apart under the same transform and main frame (a change drops the pending one)
     * that agree within 1 unit either verifies d (|median| <= 1: agar.io's case, d stays 0)
     * or corrects it and reprojects the cells from raw. Only the main food and connections
     * whose d is verified can correct d; any verified connection can verify it (|median| <= 1
     * against it), so d is verified across the thin overlaps of neighbouring tiles, but a
     * neighbour with a wrong d neither sets nor moves it. Every second until the orientation
     * is verified, every 3 s until d is, then every 15 s as a watch; one odd pellet moves
     * nothing.
     * REVISED 2026-11-30 (GP-09): a Full Map tile's 15 s watch runs in its own slot of a 15 s grid
     * shared by all connections (number % 16 times Spect._lmCalibSlot, 60 ms, after the grid's start), once
     * per period: the tiles open together and verify within the same second, so every 15 s all 15
     * watches ran within 30-40 ms (up to 9 checks, 11-19 ms of work in one frame:
     * developers/bench/calibbench.js). The 16 slots span 960 ms, inside the reference's 1 s life
     * (lmFoodReference is still built once a round), and a watch never waits longer than 15 s after
     * the one before (the first after d is verified may come sooner). The checks before that (1 s, 3 s)
     * and a unit's (a player's own placement) keep their time.
     */
    _lmCalibrate(now: number) {
        if (!this.mapOffsetFixed || this._lmSameFrame || !this._lmAnchors || this._lmAnchors.length < 8) return;
        var every = this._lmOri !== 'VERIFIED' ? 1000 : this.foodCalibrated ? 15000 : 3000;
        if (every === 15000 && !this.player) {
            var off = (this.number % 16) * Spect._lmCalibSlot;
            if (Math.floor((now - off) / every) === Math.floor(((this._lmCalibAt || 0) - off) / every)) return;
        } else if (now - (this._lmCalibAt || 0) < every) return;
        this._lmCalibAt = now;
        /* a check that runs (lmCounters calibChecks, GP-09's measure) */
        if (window.lmCounters) window.lmCounters.inc('calibChecks');
        /* every live anchor (at most LM_ANCHOR_MAX), newest first (the ring is in arrival
         * order: no sort); the newest 128 no orientation vote used yet are the evidence for the
         * next vote. A d check on a slice of them split the thin overlap with a neighbour
         * (~13-26 shared pellets) below 8 matches per check. */
        var A = this._lmAnchors, len = A.length, gen = this.connectionGeneration;
        var raw = this._lmCalRaw || (this._lmCalRaw = /** @type {LmFoodAnchor[]} */ (([]) as LmFoodAnchor[])), fresh = this._lmCalFresh || (this._lmCalFresh = /** @type {LmFoodAnchor[]} */ (([]) as LmFoodAnchor[]));
        raw.length = 0;
        fresh.length = 0;
        var start = len < LM_ANCHOR_MAX ? len - 1 : (this._lmAnchorNext - 1 + len) % len;
        for (var i = 0; i < len; i++) {
            var a = A[(start - i + len) % len];
            if (!lmAnchorLive(a, gen)) continue;
            raw.push(a);
            if (!a.voted && fresh.length < 128) fresh.push(a);
        }
        if (raw.length < 8) return;
        var ref = lmFoodReference(now);
        if (!ref.grid.n) return;
        if (this.integrity && fresh.length >= 8) {
            var stats = [], inl = [0, 0, 0, 0];
            for (var c = 0; c < 4; c++) {
                stats[c] = this._lmCalStats(ref, fresh, c);
                inl[c] = stats[c].inl;
            }
            this._lmFoodCounts = inl;
            var win = lmDecideOrientation(inl, 8, 4, 0.25);
            if (win >= 0) {
                /* these pellets were this vote's evidence: the next vote needs other ones */
                var w = stats[win];
                for (var r = 0; r < w.res.length; r++) {
                    var e = w.res[r];
                    if (Math.max(Math.abs(e[0] - w.mx), Math.abs(e[1] - w.my)) <= 2) fresh[e[2]].voted = true;
                }
                this._lmOriVote(win, inl[win] + ' shared food pellets');
                ref = lmFoodReference(now);
            }
        }
        if (this._lmOri !== 'VERIFIED') return;
        /** @param {LmRobustOffset} st @returns {boolean} */
        var ok = function (st: LmRobustOffset): boolean { return st.inl >= 8 && st.inl >= st.n * 0.5 && st.alt < Math.max(4, st.inl / 2); };
        /* against the main food and the connections whose d is verified: may correct d; else
         * against every verified connection: may only verify it (vonly) */
        var cur = this._lmCalStats(ref, raw, this._lmOriIndex(), true), vonly = false;
        if (!ok(cur)) {
            cur = this._lmCalStats(ref, raw, this._lmOriIndex(), false);
            if (!ok(cur) || Math.abs(cur.mx) > 1 || Math.abs(cur.my) > 1) return;
            vonly = true;
        }
        /* a snap pairs only with one of the same transform revision and main frame */
        var rev = this._lmXfRev || 0, m0 = lmMainCentre(0), m1 = lmMainCentre(1), k0 = lmMainScale(0), k1 = lmMainScale(1);
        var snaps = this._lmCalibSnaps = this._lmCalibSnaps.filter(function (q) { return q.rev === rev && q.m0 === m0 && q.m1 === m1 && q.k0 === k0 && q.k1 === k1; });
        snaps.push({ x: cur.mx, y: cur.my, n: cur.inl, vonly: vonly, rev: rev, m0: m0, m1: m1, k0: k0, k1: k1 });
        if (snaps.length > 2) snaps.shift();
        if (snaps.length < 2) return;
        if (Math.abs(snaps[0].x - snaps[1].x) > 1 || Math.abs(snaps[0].y - snaps[1].y) > 1) {
            snaps.shift();
            return;
        }
        var mx = (snaps[0].x + snaps[1].x) / 2, my = (snaps[0].y + snaps[1].y) / 2;
        if ((snaps[0].vonly || snaps[1].vonly) && (Math.abs(mx) > 1 || Math.abs(my) > 1)) {
            snaps.shift();
            return;
        }
        this._lmCalibSnaps = /** @type {LmCalibSnap[]} */ (([]) as LmCalibSnap[]);
        if (Math.abs(mx) <= 1 && Math.abs(my) <= 1) {
            if (!this.foodCalibrated) {
                console.log('[SPECT] Unit ' + this.number + ' placement verified on shared food: residual', mx.toFixed(2), my.toFixed(2), '(' + snaps[0].n + ', ' + snaps[1].n + ' pellets)');
            }
            this.foodCalibrated = true;
            return;
        }
        this._lmApplyTransform(this.fixX, this.fixY, this.fix3x + mx, this.fix3y + my);
        this.foodCalibrated = true;
        console.log('[SPECT] Unit ' + this.number + ' food calibration (fix3x, fix3y):', this.fix3x.toFixed(2), this.fix3y.toFixed(2));
    }

    /** @param {LmFoodRefBuilt} ref @param {LmFoodAnchor[]} anchors @param {number} c @param {boolean} [needD] @returns {LmCalStats} */
    /* Residuals of anchors (world under orientation candidate c) against the reference;
     * the observation objects are reused between calls. */
    _lmCalStats(ref: LmFoodRefBuilt, anchors: LmFoodAnchor[], c: number, needD?: boolean): LmCalStats {
        var cx = -this.mapOffsetX, cy = -this.mapOffsetY, sx = LM_ORI[c][0], sy = LM_ORI[c][1];
        var kx = this._lmKX || 1, ky = this._lmKY || 1;
        var pool = this._lmCalPool || (this._lmCalPool = /** @type {LmAnchorObs[]} */ (([]) as LmAnchorObs[])), obs = this._lmCalObs || (this._lmCalObs = /** @type {LmAnchorObs[]} */ (([]) as LmAnchorObs[]));
        obs.length = 0;
        for (var j = 0; j < anchors.length; j++) {
            var o = pool[j] || (pool[j] = { x: 0, y: 0, size: 0 });
            o.x = lmRawToWorld(anchors[j].rawX, cx, sx, this.fix3x, kx);
            o.y = lmRawToWorld(anchors[j].rawY, cy, sy, this.fix3y, ky);
            o.size = anchors[j].size;
            obs.push(o);
        }
        var res = lmAnchorResiduals(ref.grid, obs, 24, this.number, needD);
        var st = /** @type {LmCalStats} its residuals are set below */ ((lmRobustOffset(res)) as LmCalStats);
        st.res = res;
        return st;
    }

    /** @param {number[]} [out] @param {boolean} [anyAge] @returns {number[] | null} */
    /*
     * This connection's server view in world coordinates: its camera (opcode 17, raw) and
     * the measured view for its scale (lmServerViewSize): where a pellet's centre is seen (a
     * bigger cell is sent while its circle reaches into it, up to radius - 10 past). null until
     * the border and a camera are known, and while the camera is not fresh (_lmCamFresh) unless
     * anyAge (Show viewports draws an old one as "stale").
     */
    _lmServerViewWorld(out?: number[], anyAge?: boolean): number[] | null {
        if (!this.mapOffsetFixed || !this._lmCamAt || !Number.isFinite(this.viewX) || !Number.isFinite(this.viewY)) return null;
        if (!anyAge && !this._lmCamFresh()) return null;
        var v = lmServerViewSize(this.scale, _lmSvSize);
        var x = this.rawToWorldX(this.viewX), y = this.rawToWorldY(this.viewY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        var o = out || [0, 0, 0, 0];
        o[0] = x - v[0] / 2; o[1] = y - v[1] / 2; o[2] = x + v[0] / 2; o[3] = y + v[1] / 2;
        return o;
    }

    /** @param {number} left @param {number} top @param {number} right @param {number} bottom */
    /*
     * This connection's map offset, from its own border packet (opcode 64).
     *
     * Every agar.io connection gets its own coordinate offset (and a MultiOgar
     * server that scrambles coordinates does the same per client), so a unit's
     * raw coordinates are not the main client's. The offset used to be copied
     * from the main client whenever the main one was known, which left the unit
     * thousands of units off, often outside the map, until 4 shared food cells
     * were seen (never, when the units were far apart).
     *
     * agar.io also sends smaller borders during play: as on the main client,
     * only the full map (over 14000 x 14000) is used there, and the first one
     * fixes the offset for this connection.
     */
    /** @param {number} l @param {number} t @param {number} r @param {number} b @returns {boolean} */
    _lmAcceptBorder(l: number, t: number, r: number, b: number): boolean {
        if (!Number.isFinite(l) || !Number.isFinite(t) ||
            !Number.isFinite(r) || !Number.isFinite(b) ||
            r - l < 1 || b - t < 1) return false;
        this.viewMinX = l;
        this.viewMinY = t;
        this.viewMaxX = r;
        this.viewMaxY = b;
        this.setMapOffset(l, t, r, b);
        return true;
    }

    /** @param {number} left @param {number} top @param {number} right @param {number} bottom */
    _lmSetElBorder(left: number, top: number, right: number, bottom: number) {
        if (!legendmod.mapOffsetFixed) {
            this._lmPendingBorder = [left, top, right, bottom];
            return;
        }
        const wasFixed = this.mapOffsetFixed;
        const old = this._lmXf();
        const cx = (left + right) / 2;
        const cy = (top + bottom) / 2;
        const same = Math.abs(cx - lmMainCentre(0)) < 1e-6 &&
                     Math.abs(cy - lmMainCentre(1)) < 1e-6;
        const changed = !wasFixed || old.same !== same ||
            (!same && (old.cx !== cx || old.cy !== cy));
        this._lmPendingBorder = null;
        this._lmSameFrame = same;
        this.mapSize = Math.max(right - left, bottom - top);
        this.mapOffset = 0;
        this.mapOffsetX = -cx;
        this.mapOffsetY = -cy;
        this.mapMinX = left;
        this.mapMinY = top;
        this.mapMaxX = right;
        this.mapMaxY = bottom;
        this._lmKX = this._lmKY = 1;
        if (!wasFixed && !this._lmCamAt) {
            this.viewX = cx;
            this.viewY = cy;
        }
        this.mapOffsetFixed = true;
        if (!wasFixed) this._lmOffsetFixedAt = Date.now();
        this._lmOriSet('VERIFIED');
        this._lmOriVerifiedC = this._lmOriIndex();
        if (changed) {
            if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
            this._lmReproject(old);
        }
        if (!this.integrity) {
            if (this.player) {
                this._lmUnitSync('hello');
                this._lmTryElInitialSpawn();
            } else if (!wasFixed) {
                this.sendSpectate();
                if (this.staticX != null && this.staticY != null) {
                    this.startStaticPositionController();
                    this.sendFreeSpectate(true);
                }
            }
        }
    }

    setMapOffset(left: number, top: number, right: number, bottom: number) {
        /* four finite numbers with max at least 1 above min on both axes, as the main client's
         * _lmBorderValid: Math.abs took a reversed border (min > max) and fixed a frame from it */
        if (!(Number.isFinite(left) && Number.isFinite(top) && Number.isFinite(right) && Number.isFinite(bottom) &&
            right - left >= 1 && bottom - top >= 1)) return;
        if (this._lmServerType === 'expandingland' || (this._lmServerType == null && legendmod.isLegendWorld)) {
            this._lmServerType = 'expandingland';
            this._lmSetElBorder(left, top, right, bottom);
            return;
        }
        var pWidth = right - left;
        var pHeight = bottom - top;
        if (this.mapOffsetFixed) return;
        var fullMap = pWidth > 14000 && pHeight > 14000;
        var official = this.integrity && !legendmod.isLegendWorld && legendmod.serverType !== 'deltio';
        if (official && !fullMap) return;
        /* main border not known yet (server switch: the main waits for its old socket while this
         * one is already in): the frame would be taken from the main's fallback centre and scale,
         * and nothing moved its cells when the real one came (thousands of units off for their
         * life). Kept until the main border is fixed: LM.addSpect applies it. */
        if (official && !legendmod.mapOffsetFixed) {
            this._lmPendingBorder = [left, top, right, bottom];
            return;
        }
        this._lmPendingBorder = null;

        this.mapSize = (official || fullMap) ? 14142 : pWidth;
        this.mapOffset = this.mapSize / 2;
        /* C = the exact centre of the full border on every server (mapOffsetX = -C).
         * On agar.io this was mapOffset - right like the main client's mapOffsetX:
         * 0.068 off the centre (the border is 14142.1356 wide), the same on both
         * connections until this one is mirrored, then 0.14 off on that axis. getX
         * adds the main client's exact centre (LM._lmBorderCX/CY). */
        this.mapOffsetX = -(left + right) / 2;
        this.mapOffsetY = -(top + bottom) / 2;
        /* k: agar.io scales every connection per axis; the full border spans the whole map */
        this._lmKX = official ? LM_WORLD_SIZE / pWidth : 1;
        this._lmKY = official ? LM_WORLD_SIZE / pHeight : 1;
        this.mapMinX = left;
        this.mapMinY = top;
        this.mapMaxX = right;
        this.mapMaxY = bottom;

        /* the map centre is only a start: a camera (opcode 17) that came before the border is
         * kept (replaced by the centre, it put the view and "arrived" thousands of units off) */
        if (!this._lmCamAt) {
            this.viewX = (right + left) / 2;
            this.viewY = (bottom + top) / 2;
        }
        var placedBefore = this._lmXf(); /* identity: cells that came before the border */
        this.mapOffsetFixed = true;
        if (typeof lmFoodRefInvalidate === 'function') lmFoodRefInvalidate();
        this._lmOffsetFixedAt = Date.now();
        /* no mirroring to find on private servers and Expanding Land; on agar.io the
         * orientation starts as not mirrored (PROVISIONAL) until it is verified */
        this._lmOriSet(!this.integrity || this._lmSameFrame ? 'VERIFIED' : 'PROVISIONAL');
        if (this._lmOri === 'VERIFIED') this._lmOriVerifiedC = this._lmOriIndex();
        this._lmReproject(placedBefore);
        console.log('[SPECT] Unit ' + this.number + ' map centre (x, y):', -this.mapOffsetX, -this.mapOffsetY,
            '| main:', lmMainCentre(0), lmMainCentre(1));
        /* Ghost cells may already be here. */
        this.detectOrientation();

        if (!this.integrity) {
            if (this.player) {
                /* the socket's first spawn (as agar.io's hello, 242) */
                this._lmSpawn('hello');
            } else if (!this.player) {
                this.sendSpectate();
            }
            if (this.staticX != null && this.staticY != null) {
                this.startStaticPositionController();
                if (!this.player) {
                    this.sendFreeSpectate(true);
                }
            }
        }
    }

    /** its life ends (removePlayer: reason 'removed') @param {string} [reason] */
    /* The unit's life ended. reason: 'death' (no own cell left; the default), 'disconnect' (its
     * socket closed: no death, so no game-over menu while something else of ours lives; it
     * reconnects in its slot, and its spawn hides the menu shown when it was the last one) or 'removed'
     * (closed for good: Remove Player, a captcha; the menu when nothing of ours lives, but a
     * later spawn does not hide it). */
    terminate(reason?: string) {
        reason = reason === 'disconnect' || reason === 'removed' ? reason : 'death';
        /* a life of this unit ends here (once: a second call finds it inactive); wasActive: it was
         * the player you control */
        var wasAlive = this.player === true && this.active === true, wasActive = window.multiboxPlayerEnabled === this.number;
        var died = wasAlive && reason === 'death';
        this.active = false;
        /* a focus it waited for ends with the life (a choice of it too) */
        this._lmFocusOnSpawn = false;
        this._lmFocusWait = 0;
        if (!wasActive) this._lmWantFocusAt = 0;
        /* the next life on this socket is a new spawn for beforecalculation: with the main player
         * dead it takes the focus (mouse and keys stayed on the dead main player) */
        this.openSecond = false;
        this.playerCellIDs = [];
        if (this.positionController) clearInterval(this.positionController);
        this.positionController = null;
        /* its time alive stops (also a lost socket or a removal); a death counts that life as the
         * main player's do (session line, personal bests, match history while controlled) */
        if (typeof lmTimeAlive === 'function') lmTimeAlive(this, 0);
        var life = died && typeof lmMbUnitLifeEnd === 'function' ? lmMbUnitLifeEnd(this, wasActive) : null;
        /* before the focus moves on: 'active' says whether it was the player you control */
        if (died && typeof lmMbPlayerEvent === 'function') {
            lmMbPlayerEvent('playerDied', this, reason, {
                mass: life ? life.mass : Math.round(+this.playerScore || 0), msAlive: life ? life.msAlive : 0,
                scope: typeof lmDeathScope === 'function' ? lmDeathScope(this.number) : 'unit'
            });
        }
        /* the life ended, as application.onPlayerDeath resets the main player: the HUD kept the
         * dead unit's score (the next life showed the best score of all lives) and mass numbers */
        if (this.player) {
            this.playerScore = 0;
            this.playerMass = 0;
            this.playerSize = 0;
            this.playerMinMass = 0;
            this.playerMaxMass = 0;
            this.playerSplitCells = 0;
            this.STE = this.MTE = this.BMTE = this.BSTE = this.TTE = this.PTE = 0;
        }

        // Auto-switch active camera to surviving multibox unit if available
        if (window.multiboxPlayerEnabled === this.number) {
            /* no other living unit: the focus stayed on this dead one and spectating then
             * followed nobody (the main camera ignores its view while a unit has focus).
             * lmMbFallbackUnit: after a death with "Auto-switch focus after death" on the next
             * living player after this one in slot order, with it off this one keeps the focus;
             * a lost socket or a removal always moves it on (never to a spectator) */
            var nextUnit = 0;
            if (typeof lmMbFallbackUnit === 'function') nextUnit = lmMbFallbackUnit(this, reason);
            else if (!legendmod.play) {
                for (var s = 0; s < spects.length; s++) {
                    if (spects[s] && spects[s] !== this && lmMbAlive(spects[s])) {
                        nextUnit = spects[s].number;
                        break;
                    }
                }
            }
            this._lmFocusTo(nextUnit, reason);
        }
        // Check if any unit is still alive (main player or other units; a spectator is no player)
        var anyAlive = legendmod.play;
        if (!anyAlive) {
            for (var i = 0; i < spects.length; i++) {
                if (lmMbAlive(spects[i])) { anyAlive = true; break; }
            }
        }
        /* the life of the player you control ended (a death, a lost socket, a removal), or nothing
         * of ours lives: its Pause, permanent feed and keys end with it, before the early return of
         * a lost socket below (the player the focus moved to kept its Pause and permanent feed).
         * A background unit's end leaves the ones of the player you steer. */
        if (wasAlive && (wasActive || !anyAlive) && typeof application !== 'undefined' && application && typeof application._lmLifeInputEnd === 'function') application._lmLifeInputEnd(!died);
        /* a lost socket is no game over while something else of ours lives; the last living
         * player's lost socket left no menu at all (also when it never reconnected) */
        if (reason === 'disconnect' && (anyAlive || !wasAlive)) return;

        if (!anyAlive) {
            // Last unit died — show menu
            application.showMenu();
            if (reason === 'removed') return;
            /* the unit's own background respawn (after a lost socket: the one after its reconnect)
             * may hide this menu again (beforecalculation), unless the player uses it first (nick,
             * server list, death card) or it is older than LM_MB_DEATH_MENU_MS */
            window._lmMbDeathMenuAt = Date.now();
            if (!window._lmMbMenuUse && typeof document !== 'undefined' && document && document.addEventListener) {
                window._lmMbMenuUse = /** @param {Event} e */ function (e: Event) {
                    var /** @type {Partial<Element> | null | undefined} */ t: Partial<Element> | null | undefined = e && e.target;
                    if (t && t.closest && t.closest('#overlays, .ogario-menu, #helloContainer')) window._lmMbDeathMenuAt = 0;
                };
                ['keydown', 'mousedown', 'touchstart', 'input', 'focusin'].forEach(function (type) {
                    document.addEventListener(type, window._lmMbMenuUse, { capture: true, passive: true });
                });
            }
        }
    }

    respawn() {
        /* a living unit has nothing to spawn: choosing it is application._lmMbFocus (_lmFocusWait
         * while its place is not known). The marks below left it a choice waiting to take the focus
         * (lmMbPendingUnit: the roster marked it, lmMbAutoFocusOk held other spawns back) until
         * its death; a dead unit is the one this asks a spawn for. */
        if (!this.player || this.active) return;
        /* the lifecycle gate (lmMbPlayers.unitCan), before any flag changes: a removed unit, or one no
         * longer in its slot, is never revived (no focus mark, no connect); a failed one only through
         * the connect below (its socket not open: that connect is the step) */
        var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers, open = this.isSocketOpen();
        if (reg && typeof reg.unitCan === 'function' && !reg.unitCan(this, open ? 'respawn' : 'connect', open ? reg.ST.RESPAWN_REQUESTED : reg.ST.CONNECTING)) return;
        /* The player switched to this dead unit: keep the focus on it until it
         * spawns (beforecalculation used to hand it back on the next packet). */
        var pendingSel = this._lmPendingSelAuth || null;
        this._lmPendingSelAuth = null;
        this._lmRespAuth = pendingSel || {
            origin: 'explicit',
            slotEpoch: this.slotEpoch,
            connectionGeneration: this.connectionGeneration,
            life: +this._lmLife || 0
        };
        this._lmWantFocusAt = Date.now();
        this._lmFocusOnSpawn = true;
        /* asked for: its socket's hello / login answer spawns it also with Background auto-respawn
         * off; that connection attempt only (_lmIdleReq, by connection generation: the one being
         * made, or the one connect() below opens). A request that goes nowhere (_lmFocusDrop) or
         * another socket's hello (_lmSpawn) sets the dead wait back */
        if (this._lmDeadIdle || this._lmIdleReq) this._lmIdleReq = this.connectionGeneration || -1;
        this._lmDeadIdle = false;
        /* lifecycle: asked for (its request, refusal or new socket below write their own steps) */
        this._lmUnitSync('respawn');
        if (this._lmElInitialPending(Date.now())) return;
        if (this.isSocketOpen() && !this._lmSpawnReady()) {
            /* open, its handshake not done: its hello (242) spawns it (a spawn now was dropped
             * without a client key and held the hello's spawn back for 2 s) */
            return;
        } else if (this.isSocketOpen()) {
            /* its login popup is open for this socket: the login answer (or the guest fallback
             * when it ends) spawns it, not a guest spawn under the login */
            if (window.MultiPending === this && this._lmPendBound()) return;
            /* Inside the 2 s limit (_lmSpawnWait) the respawn is kept: one request, sent at the
             * first ms the limit allows (_lmArmAutoResp 'manual', also with Background auto-respawn
             * off; it was dropped and its focus waited for ever). Repeated presses (Tab) join that
             * one and never start a captcha + spawn each; a press inside the limit of a request
             * this death already got (_lmRecovered: queued, no life yet) is that request. Once the
             * limit allows the player may ask again. A respawn refused (the send failed) ends the
             * focus it was to take (_lmFocusDrop). */
            var wait = this._lmSpawnWait(Date.now());
            if (wait > 0) {
                if (!this._lmManualPend() && !this._lmRecovered() && !this._lmArmAutoResp(wait, 'manual')) this._lmFocusDrop();
            } else if (!this._lmSpawn('manual')) this._lmFocusDrop();
        } else if (this.socket && this.socket.readyState === WebSocket.CONNECTING) {
            /* already connecting: the server's hello (242) or login reply (opcode 102) spawns it */
            return;
        } else {
            /* a manual respawn gets the full retry budget again */
            this._reconnectAttempts = 0;
            this.connect();
            if (this._lmIdleReq) this._lmIdleReq = this.connectionGeneration;
            if (this._lmRespAuth) this._lmRespAuth.connectionGeneration = this.connectionGeneration;
        }
    }

    /** @param {DataView | LmWuBuffer} message the opcode 255 packet (then the block it inflates to) @returns {boolean} */
    handleSubmessage(message: DataView | LmWuBuffer): boolean {
        /* role timing of the decompression (clientProfiler.net stage lz4; off: this one check) */
        const tz = window.clientProfiler && window.clientProfiler.netOn ? performance.now() : -1;
        try {
            message =
                this.decompressMessage(/** @type {DataView} the opcode 255 packet */ ((message) as DataView));
        } catch (error) {
            /* counted, one warning a minute (see _lmDecodeError); a block that cannot be decoded
             * is a world update lost like a cut one (agar.io sends its updates as opcode 255) */
            this._lmDecodeError(error);
            this._lmBadWorldUpdate();
            return false;
        }
        if (tz >= 0) /** @type {LmClientProfiler} on: tz was taken */ ((window.clientProfiler) as LmClientProfiler).net.stage(this, 1, tz);

        if (!message || message.length < 1) {
            this._lmDecodeError('empty decompressed packet');
            this._lmBadWorldUpdate();
            return false;
        }

        let offset = 0;
        const innerOpcode = message.readUInt8(offset++);
        /* AP-23: protocol inventory of the inner opcodes (off: this one check) */
        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.add(this, 'sub', innerOpcode, message.length);
        switch (innerOpcode) {
            case 16:
                /* MB-R38: a refused update (cut short, counted once by updateCells) is no death */
                if (this.updateCells(message, offset) !== true) return false;
                //jimboy3100
                this._lmOwnLost(false);
                return true;
            case 64:
                /* see the other case 64: the first usable border wins */
                if (message.length < offset + 32) { this._lmDecodeError('opcode 64: ' + message.length + ' bytes'); return false; }
                if (!this.mapOffsetFixed || this._lmServerType === 'expandingland') {
                    if (!this._lmAcceptBorder(
                        message.readDoubleLE(offset),
                        message.readDoubleLE(offset + 8),
                        message.readDoubleLE(offset + 16),
                        message.readDoubleLE(offset + 24)
                    )) {
                        this._lmDecodeError('opcode 64: invalid border');
                        return false;
                    }
                }
                //this.timer=Date.now();
                /* a whole border: recalculated as before (it may end a calibration / focus hold) */
                return true;
            default:
                console.log('[SPECT] Unknown sub opcode:', message.readUInt8(0));
                return false;
        }
    }

    /** @param {LmWuBuffer} view @param {number} offset @returns {boolean} */
    /* true once a whole world update is applied; false when refused (cut short: nothing changed,
     * counted, MB-R38: no evidence of a death for the caller). A parser fault still throws. */
    updateCells(view: LmWuBuffer, offset: number): boolean {
        let cell;
        let length;
        let id;
        /* role timing of the check + apply (clientProfiler.net; off: this one check) */
        const tApply = window.clientProfiler && window.clientProfiler.netOn ? performance.now() : -1;
        /** @returns {string} the 0-ended text at offset (offset moves past it) */
        const encode = (): string => {
            let text;
            for (text = ''; ;) {
                const string = view.readUInt8(offset++);
                if (string === 0) {
                    break;
                }
                text += String.fromCharCode(string);
            }
            return text;
        };
        /* All or nothing, as the main client's parsers (NET-03): the packet is walked whole first
         * with the one walker (LM._lmWorldWalk) and a packet cut short or malformed in any section
         * changes nothing (it used to apply its first sections and throw) and is counted
         * (_lmBadWorldUpdate). Walked in the layout of this connection's server (_lmWuLayout), and
         * where that is not the agar.io one, in the agar.io one too: this parser reads only that
         * layout (one record section, the extended flags byte, the account id after the name), so
         * a packet it cannot read whole would still apply its first sections and then throw.
         * A core without the walker (an older cached copy): read unchecked, as before. */
        const walk = legendmod._lmWorldWalk, lays = legendmod._lmWuLay;
        if (typeof walk === 'function' && lays) {
            const lay = this._lmWuLayout();
            if (walk.call(legendmod, view, offset, null, lays[lay]) < 0 || (lay !== 'agar' && walk.call(legendmod, view, offset, null, lays.agar) < 0)) {
                this._lmBadWorldUpdate();
                return false;
            }
        }
        /* its stage split: the check pass (clientProfiler.net.stage) */
        if (tApply >= 0) /** @type {LmClientProfiler} on: tApply was taken */ ((window.clientProfiler) as LmClientProfiler).net.stage(this, 2, tApply);
        /* a world packet applied: the multibox search index kept is checked again before it is
         * searched (mb-food-dedup.js _lmMbGridFor) */
        if (typeof lmMbWorldPacket === 'function') lmMbWorldPacket();
        this.time = Date.now();
        this.removePlayerCell = false;
        /** @type {boolean | -1} */
        /* the feed state the food list's stored one was last compared with in this packet (-1:
         * none): the next pellets of that state need no Map lookups (only lmFoodFrame sets it) */
        let foodChk: boolean | -1 = -1;
        /* this connection's cells by the raw id it sent (no unit id string per record) */
        const ids = this._lmIdsFor();
        let eatEventsLength = view.readUInt16LE(offset);
        offset += 2;
        let mtPop = false; /* an own cell ate a virus (MergeTimerController: a pop, not a split) */
        /* the game mode and server kind, the same for every record of the packet (read once):
         * Teams keeps the server colours, Teams / Party take no nick colour (see FOR COLOR below);
         * split pieces come nameless on private servers and Expanding Land */
        const teamsMode = legendmod.gameMode === ':teams';
        const nickMode = !teamsMode && legendmod.gameMode !== ':party';
        const namelessSrv = !this.integrity || legendmod.serverType === 'expandingland';
        for (length = 0; length < eatEventsLength; length++) {
            const eaterRaw = view.readUInt32LE(offset), victimRaw = view.readUInt32LE(offset + 4);
            const eaterKey = this.newID(eaterRaw);
            const victimKey = this.newID(victimRaw);
            const eaterCell = this._lmCellOf(ids, eaterRaw, eaterKey);
            const victimCell = this._lmCellOf(ids, victimRaw, victimKey);
            if (victimCell && victimCell.isVirus && eaterCell && eaterCell._lmOwner === this) mtPop = true;
            /* an own cell eaten leaves this unit's index, playerCellsMulti and playerCellIDs
             * (once: removeCell() below finds it gone); an id still waiting for its record goes too */
            if (victimCell) {
                if (this._lmOwnDrop(victimCell)) this.removePlayerCell = true;
            } else this._lmOwnForget(victimKey);

            //remove user cell id if victim was his cell
            //delete legendmod.indexedCells[victimID] //don't even wait for Legend mod, delete eaten cells here
            //console.log('victim isFood',victimID.isFood)
            offset += 8;
            /* The victim is gone even when this connection does not know the eater (out of
             * its view): the server sends no removal for it afterwards, so it stayed drawn. */
            if (victimCell) {
                /* Same eat animation as the main connection: moveCell() runs from
                 * start to target over the animation time, counted from updateTime. */
                victimCell.startX = victimCell.x;
                victimCell.startY = victimCell.y;
                victimCell.startSize = victimCell.size;
                victimCell.targetX = eaterCell ? eaterCell.x : victimCell.x;
                victimCell.targetY = eaterCell ? eaterCell.y : victimCell.y;
                victimCell.targetSize = victimCell.size;
                victimCell.time = victimCell.updateTime = this.time;
                victimCell.removeCell(true);
                if (victimCell.isFood) this._lmFoodRelease(victimCell);
            }
        }
        for (length = 0; ;) {
            id = view.readUInt32LE(offset);
            offset += 4;
            if (id === 0) {
                break;
            }
            let x = view.readInt32LE(offset);
            offset += 4;
            let y = view.readInt32LE(offset);
            offset += 4;
            const size = view.readUInt16LE(offset);
            offset += 2;
            /* this connection's own coordinates and id, as the server sent them */
            const rawX = x, rawY = y, rawId = id;
            /* a connection only receives the cells in its server view: none is hidden or
             * dropped here (a view test and the distance to the main player were computed
             * here and then overridden further down) */
            const invisible = false, remove = false;

            x = this.getX(x);
            y = this.getY(y);

            //

            const flags = view.readUInt8(offset++);
            let extendedFlags = 0;
            if (flags & 128) {
                extendedFlags = view.readUInt8(offset++);
            }
            let color = null
            let skin = null;
            let name = '';
            let accountID = null;
            /* the server's RGB, unscaled (0.9 makes two of them one colour): a player's identity
             * colour (_lmServerColor, as on the main connection), made below for player cells only */
            let sr = 0, sg = 0, sb = 0;
            if (flags & 2) {
                const r = sr = view.readUInt8(offset++);
                const g = sg = view.readUInt8(offset++);
                const b = sb = view.readUInt8(offset++);
                //snez
                color = legendmod.rgb2Hex(~~(r * 0.9), ~~(g * 0.9), ~~(b * 0.9));
            }
            /* the server's colour, before the name, team, profile and food colours below (kept
             * as _lmRawColor: the shared colour of a player on this connection, lmMbLookOf; copies
             * on two connections are not matched by it, each gets its own) */
            let rawColor = color;
            if (flags & 4) {
                skin = encode();
                if (this._lmServerType === 'expandingland') {
                    try { skin = window.decodeURIComponent(escape(skin)); } catch (e) { /* retain legacy wire text if invalid UTF-8 */ }
                }
            }
            if (flags & 8) {
                const rawName = encode();
                try {
                    name = window.decodeURIComponent(escape(rawName));
                } catch (e) {
                    name = rawName;
                }
            }
            if (flags & 10) {
            }
            const isVirus = flags & 1;
            const isEjected = !!(flags & 32);
            let isFood = extendedFlags & 1;
            const isFriend = extendedFlags & 2;

            if (!this.integrity && this._lmServerType !== 'expandingland') { //fix of food for private servers
                if (size < 21) isFood = 1
            }
            /*if (this.player && !this.active && !legendmod.playerCellsMulti.includes(id)){
                invisible = true
            }
            else if  (this.player && this.active){
                invisible = false
            }*/

            id = this.newID(id);

            //FOR COLOR
            /* The unit's own cells take the profile colour, teammates the colour they sent
             * (_lmColorSent, as on the main connection), other named cells the colour first seen
             * for the nick (LM.cellcolors, shared with the main connection, so all connections
             * draw a nick in one colour). Cells without such a colour take the colour this
             * player's copies on the other connections are shown with (lmMbLookOf below,
             * lmMbShareLook in ogario.v4.js): each connection gets its own server colour for one
             * player. As on the main connection, Teams keeps the server's (team) colours and
             * Teams / Party take no nick or teammate colour: a nick's colour from another team
             * painted an enemy, and lmMbShareLook spread it to the main copy. */
            let ownOrTeamColor = false, teamColour = false;
            let nickColours = nickMode;
            const ownRec = !isVirus && !isFood && this._lmOwnsId(id);
            /* the known cell of this record (a colour or name sent after its first record; looked
             * up once: the lookup of the cell below is the same and nothing between removes one) */
            const knownRead = !rawColor !== !name && !isVirus && !isFood;
            const known = knownRead ? this._lmCellOf(ids, rawId, id) : null;
            const knownHere = !!known && known._lmGen === this.connectionGeneration;
            /* a name that comes later for a live piece (a piece can come nameless and get its name
             * a few packets later): its look is decided again, once, as with a colour record */
            let srvKnown = null;
            if (!rawColor && name && knownHere && !known._lmSrvName && known._lmRawColor && !known.isPlayerCell && !ownRec) {
                /* (from the colour it has: a look it shared with another connection's copy stays,
                 * unless the name has a team or nick colour) */
                rawColor = known._lmRawColor;
                color = known.color || rawColor;
                srvKnown = known._lmServerColor || null;
            }
            const srvColor = rawColor && !isFood && !isVirus ? (srvKnown || legendmod.rgb2Hex(sr, sg, sb)) : null;
            const idColour = srvColor || rawColor;
            /* a colour sent later without the name (agar.io sends the name once): the name this
             * cell already has (or the player its look was given for), under which its nick colour
             * and shared look are kept */
            const elNameClear = this._lmServerType === 'expandingland' && !!(flags & 8) && !name;
            let colName = name;
            if (!elNameClear && !colName && rawColor && knownHere) {
                /* (one resolver with the main parser and the share step, lmMbLookName) */
                colName = typeof lmMbLookName === 'function' ? lmMbLookName(known, this.number, this.connectionGeneration, idColour) : (known._lmSrvName || '');
            }
            /* split pieces come without the name on private servers and Expanding Land (a piece
             * there takes its named player's look once it is known); a nameless piece is the one
             * named player of its server colour on this connection, as on the main connection */
            const namelessPieces = !isVirus && !isFood && !isEjected && !!idColour && namelessSrv;
            if (!elNameClear && !colName && idColour && !isVirus && !isFood && !isEjected && typeof lmMbRawName === 'function') {
                /* (only near a live piece of that player: where its split piece can be) */
                colName = lmMbRawName(this.number, this.connectionGeneration, idColour, x, y, size);
            }
            /* ejected mass keeps its server colour; a nick's colour is one live player's on this
             * connection (lmMbNickOwns: two players of one nick are two colours) */
            if (nickColours && (isEjected || (colName && !ownRec && idColour && typeof lmMbNickOwns === 'function' &&
                !lmMbNickOwns(this.number, this.connectionGeneration, idColour, colName, knownHere ? known : null)))) nickColours = false;
            let ownCustom = false;
            if (!isVirus && !isFood && colName !== "") {
                if (ownRec) {
                    var _up = typeof lmUnitProfileIdx === 'function' ? profiles[lmUnitProfileIdx(this)] : profiles[application.selectedOldProfile];
                    if (!teamsMode && defaultmapsettings.myCustomColor && _up) {
                        color = _up.color
                        ownOrTeamColor = ownCustom = true
                    }
                } else if (nickColours) {
                    const mates = application.teamPlayers;
                    /* two teammates of one nick (a multiboxer's profiles): the lower colour
                     * string, as on the main connection (_teamColorMap) */
                    for (let t = 0; mates && t < mates.length; t++) {
                        if (mates[t] && mates[t].nick === colName && mates[t].color && mates[t]._lmColorSent && (!teamColour || /** @type {string} tested above */ ((mates[t].color) as string) < /** @type {string} a teammate's (teamColour) */ ((color) as string))) {
                            color = mates[t].color
                            ownOrTeamColor = teamColour = true
                        }
                    }
                }
                if (nickColours && !ownOrTeamColor && legendmod.cellcolors[colName]) {
                    color = legendmod.cellcolors[colName]
                    ownOrTeamColor = true
                }
            }
            /* the player's look on this connection (lmMbLookPut, shared with the main parser): its
             * first pieces' colour, or the one its copy on another connection was shown with; a
             * team colour replaces it. Not for the unit's own cells (their profile colour). */
            let look = null;
            if (!elNameClear && !isVirus && !isFood && !isEjected && !ownRec && idColour && color && typeof lmMbLookPut === 'function') {
                /* (a nameless one: the look of its split group, by its cell or place) */
                look = lmMbLookPut(this.number, this.connectionGeneration, idColour, colName, color, teamColour, knownHere ? known : null, x, y, size);
                if (look) color = look.c;
                if (look && name) lmMbRawNote(this.number, this.connectionGeneration, idColour, name, look, namelessPieces, x, y, size);
            }
            /* the nick's colour is the one its piece is shown with, stored after the look was read
             * (stored from the server colour before, the first piece showed the look and every
             * later one the server colour); the profile colour is no colour of the nick (main
             * _lmOwnColorsRestore) */
            if (!isVirus && !isFood && colName !== "" && nickColours && !ownCustom && !legendmod.cellcolors[colName] && color) legendmod.cellcolors[colName] = color
            //

            if (isFood && !defaultmapsettings.rainbowFood) {
                color = defaultSettings.foodColor
            }
            /* "Simplified cell colors" (oneColoredSpectator) is drawn by the renderers
             * (lmBodyColorOverride in ogario.v4.js): the cell keeps the colours above */
            cell = null;
            /* every list push stores the cell's slot, so removeCell() never scans */
            var _idx = lmSpectIdx();
            /* A unit id (id + number * 2^32) is no array index: each use as a key turned the number
             * into a string. A known cell is found by its raw id (_lmCellOf); the string is made
             * only for a cell not known by it (looked up and stored in LM.indexedCells). */
            let idKey = null;
            if (knownRead) cell = known;
            else cell = ids !== null ? ids.get(rawId) : undefined;
            if (cell === undefined || (cell !== null && cell.removed)) {
                idKey = '' + id;
                cell = legendmod.indexedCells[idKey] || null;
            }
            if (cell) {
                /* a cell of an earlier socket of this unit under the same id is another cell */
                if (cell._lmGen !== undefined && cell._lmGen !== this.connectionGeneration) {
                    cell.removeCell();
                    cell = null;
                } else {
                    cell.spectator = this.number;
                    /* a colour sent after the cell's first record, or another one, is applied
                     * (as on the main connection); the same server colour again changes nothing
                     * (a shared look or nick colour stays), the unit's own cells keep theirs */
                    /* the player's look: colour, kept look and its age together (lmMbApplyLook) */
                    if (look && !cell.isPlayerCell) lmMbApplyLook(cell, look);
                    else if (rawColor && rawColor !== cell._lmRawColor && !isFood && !isVirus && !cell.isPlayerCell) {
                        cell.color = color;
                        cell._lmMbLook = null;
                    }
                }
            }
            if (!cell) {
                /* a pellet: one this connection removed before, made new (_lmFoodRelease) */
                const spare = isFood ? this._lmFoodPool : undefined;
                if (spare !== undefined && spare.length) cell = /** @type {LmCell} the list is not empty */ ((spare.pop()) as LmCell)._lmRenew(id, x, y, size, color, isFood, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                else cell = new window.legendmod1(id, x, y, size, color, isFood, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                cell.time = this.time;
                cell.spectator = this.number;
                /* one observation of this connection: source, socket generation, raw id */
                cell._lmSrc = this.number;
                cell._lmGen = this.connectionGeneration;
                cell._lmRawId = rawId;
                cell._lmRawColor = rawColor || null;
                cell._lmServerColor = srvColor;
                /* made in its player's look, which it joins (a change of the look reaches it) */
                if (look) lmMbApplyLook(cell, look);
                lmObsTrack(cell, this.number);
                //if (!isFood) {
                if (!isFood && !remove) {
                    if (isVirus && defaultmapsettings.virusesRange) {
                        _idx.push(legendmod.viruses, cell, '_virusIdx');
                    }
                    //legendmod.cells.push(cell);
                    /* an id the server gave this unit (opcode 32 came first): its own cell */
                    if (this._lmOwnsId(id)) this._lmAdoptOwn(cell);
                } else if (isFood) {
                    /* the connection's pellets (its debug viewport box, _lmConnFoodBoxes); drawn
                     * by the food pass from the reconciled list (lmFoodAdd below), not as cells: added to LM.cells too,
                     * every pellet was drawn once more per connection that saw it */
                    _idx.push(legendmod.foodMulti, cell, '_foodMultiIdx');
                }
                if (!isFood && !remove) _idx.push(legendmod.cells, cell, '_cellsIdx');
                legendmod.indexedCells[idKey !== null ? idKey : '' + id] = cell;
            }

            if (flags & 8) {
                cell.targetNick = name;
                /* the server's name (copies on other connections are compared by it) */
                cell._lmSrvName = name;
                if (elNameClear) {
                    if (cell._lmMbLookE && typeof lmMbLookLeave === 'function') lmMbLookLeave(cell);
                    cell._lmMbLook = null;
                }
            }
            /* only a cell this unit owns now (_lmAdoptOwn): a flag left over is no own cell */
            if (cell.isPlayerCell && cell._lmOwner === this) {
                cell.targetNick = this.nick
                cell.isPlayerCellMulti = true
            }
            /*
             * Interpolate like the main connection (updateCells in ogario.v4.js):
             * moveCell() goes from where the cell is drawn now to the new position
             * over the animation time. Unit cells used to set only the target and
             * snap the size, and never set updateTime, so after their first
             * 80-120 ms they jumped to each packet (choppy at the server's tick rate,
             * and so was the camera while following the unit).
             */
            if (rawColor) cell._lmRawColor = rawColor;
            if (srvColor) cell._lmServerColor = srvColor;
            cell._lmRawX = rawX;
            cell._lmRawY = rawY;
            if (!isFood) lmObsVelocity(cell, x, y, this.time);
            cell.startX = cell.x;
            cell.startY = cell.y;
            cell.startSize = cell.size;
            cell.targetX = x;
            cell.targetY = y;
            cell.targetSize = size;
            cell.updateTime = this.time;
            cell.isFood = isFood;
            cell.isVirus = isVirus;
            cell.isEjected = isEjected;
            cell.invisible = invisible;
            /* the observation as this connection sent it (source, socket generation, raw id, raw
             * position) is set where the cell is made / updated above; reprojection and the food
             * checks use those, never the drawn (interpolated, mirrored or snapped) position.
             * Each pellet feeds the calibration anchors once. */
            if (isFood && !cell._lmAnchored) {
                /* its anchor (let go when the cell is reused, _lmFoodRelease) */
                cell._lmAnchored = this._lmAnchorPush(rawX, rawY, size, this.time, cell) || true;
            }
            if (isFood) {
                /* pellets do not move: drawn at the packet position by the food pass */
                cell.x = x;
                cell.y = y;
                cell.size = size;
            }
            /* one entry per pellet of all connections (ogario.v4.js lmFoodAdd) */
            if (isFood && !cell.removed) {
                /* only while this connection's transform is verified (lmFoodFrame adds its
                 * pellets when it becomes so) AND the connection is eligible for food
                 * contribution (MB-R22: a dead player's pellets are from before its death):
                 * the same rule lmFoodFrame stores in _lmFood.feed (_lmFoodFeeds) */
                var feedsNow = _lmFoodFeeds(this);
                if (cell._lmFoodEnt) lmFoodTouch(cell);
                else if (feedsNow) lmFoodAdd(cell);
                /* it feeds otherwise than the last frame saw and may change back before the next
                 * one (hidden tab, food hidden): the next frame looks at its pellets again (compared
                 * with the stored value's own rule: with _lmFeedOk alone a dead unit's every pellet
                 * dropped the entry and the next frame rescanned the whole connection) */
                if (feedsNow !== foodChk) {
                    foodChk = feedsNow;
                    if (typeof _lmFood !== 'undefined' && _lmFood.feed.has(this.number) && _lmFood.feed.get(this.number) !== feedsNow) _lmFood.feed.delete(this.number);
                }
            }

            // In multibox mode or for player cells, cells must NEVER be hidden
            if (this.player || cell.isPlayerCell || cell.isPlayerCellMulti) {
                cell.invisible = false;
            }
            /* Ownership can be adopted before this record's skin is applied.
             * Keep the actual server asset even while a profile overrides it;
             * an empty field clears it, an omitted field leaves it unchanged. */
            if (skin !== null) {
                if (cell._lmOwner === this && cell.isPlayerCell) {
                    cell._lmSrvSkin = skin;
                    var skinProfile = typeof profiles !== 'undefined' && profiles ? profiles[lmUnitProfileIdx(this)] : null;
                    if (!skinProfile || !skinProfile.skinURL) cell.skin = skin;
                } else {
                    if (this._lmServerType === 'expandingland') cell._lmSrvSkin = skin;
                    if (!cell._lmProfileSkin) cell.skin = skin;
                }
            }
            if (extendedFlags & 4) {
                accountID = view.readUInt32LE(offset);
                offset += 4;
                cell.accID = accountID;
                /* AP-05: as the main connection (world-cell-updates.js): the indexed lookup, no
                 * closure per cell, and an account without a friend clears the previous fbID */
                let friend = legendmod.fbOnline.length ? _lmFbFriend(legendmod.fbOnline, accountID) : undefined;
                if (friend !== undefined) cell.fbID = friend.fbId;
                else if (cell.fbID !== undefined) cell.fbID = undefined;
            }
            if (extendedFlags & 2) {
                cell.isFriend = isFriend;
                //console.log('FB friend cell in view', isFriend)
            }
            /* Align spectator registration with main (skin-only flags & 4 and name/combined updates):
             * runs after all cell record fields are parsed, never on food/viruses/ejected mass or in :teams. */
            if (!isVirus && !isFood && !isEjected && (skin || (flags & 8)) && legendmod && legendmod.gameMode && legendmod.gameMode !== ":teams") {
                const regName = name || (cell._lmGen === this.connectionGeneration && (cell._lmSrvName || cell.targetNick)) || '';
                const regColor = color || (cell._lmGen === this.connectionGeneration && (cell._lmRawColor || cell.color)) || null;
                legendmod.vanillaskins(regName, skin, regColor);
            }
        }
        // var rmaxedX=rmaxedY=rminedX=rminedY=0

        eatEventsLength = view.readUInt16LE(offset);
        offset += 2;
        for (length = 0; length < eatEventsLength; length++) {
            const goneRaw = view.readUInt32LE(offset);
            id = this.newID(goneRaw);
            offset += 4;
            cell = this._lmCellOf(ids, goneRaw, id);
            /* an own cell leaves this unit's index and playerCellIDs once (removeCell() then
             * finds it gone); an id still waiting for its record goes too */
            if (cell) {
                this._lmOwnDrop(cell);
                cell.removeCell();
                if (cell.isFood) this._lmFoodRelease(cell);
            } else this._lmOwnForget(id);
        }
        /* orientation and residual checks (each throttled; see the functions) */
        if (this.mapOffsetFixed && this._lmAnchors) {
            if (legendmod.ghostCellsTime && (!this._lmGhostPair || this._lmGhostPair[0] !== legendmod.ghostCellsTime)) this.detectOrientation();
            this._lmCalibrate(this.time);
        }
        /* a whole world update arrived (Full Map coverage reads it): when the socket delivered it
         * (a tile's waited in the tile queue: its age counts) and when it was applied (GQ-R02) */
        this._lmWorldApplyAt = Date.now();
        this._lmWorldAt = this._lmMsgRx || this._lmWorldApplyAt;
        this._lmBadRun = 0;
        /* AUTH-3: a spectator's written state follows it (fresh, calibrated, arrived) */
        this._lmTileSync(this._lmWorldAt);
        /* the merge timing state of this unit's own cells: only an update applied whole (a
         * refused one returned false above); its own state apart from every other owner's */
        if (window.MergeTimerController && typeof window.MergeTimerController.onWorldCommit === 'function') window.MergeTimerController.onWorldCommit(this, this.getOwnPlayerCells(), mtPop);
        if (tApply >= 0) /** @type {LmClientProfiler} on: tApply was taken */ ((window.clientProfiler) as LmClientProfiler).net.apply(this, tApply);
        return true;
    }

    /** @returns {'agar' | 'legacy' | 'garix'} */
    /* This connection's world update layout (a key of LM._lmWuLay): the main client's own choice
     * (garixUpdateCells, updateCells _lmWuLegacy) with this connection's integrity in place of the
     * main one's (as ws-client.js connectionIntegrity: Deltio counts as one without a socket flag).
     * Garix its own; protocol 6-10 records on imsolo, agar2 and private servers and without
     * integrity outside Expanding Land; else agar.io / Expanding Land. */
    _lmWuLayout(): 'agar' | 'legacy' | 'garix' {
        const t = this._lmServerType || (window.legendmod && window.legendmod.serverType);
        if (t === 'garix') return 'garix';
        if (t === 'imsolo' || t === 'agar2' || t === 'private') return 'legacy';
        return this.integrity || t === 'expandingland' || t === 'deltio' ? 'agar' : 'legacy';
    }

    /* A world update that could not be used (cut short or malformed, or an opcode 255 block that
     * does not decode or decodes to nothing): counted (_lmBadUpdates, lmCounters invalidPackets,
     * as the main client's _lmWuIncomplete). On the agar.io / Expanding Land layout, the one this
     * parser reads, the third in a row (_lmBadRun) renews a spectator's / Full Map tile's socket:
     * the server sends only what is new or changed (a pellet once, when it comes into view), so
     * a local flush lost the food and still cells until they changed. Closed as a dropped socket
     * closes: onclose drops this generation's cells, counts the attempt (backoff, gives up after
     * 8) and reconnects; the login reply spectates and sets the tile target again. A playing unit
     * keeps its socket and world (it would lose its cells), its next whole update goes on. Other
     * layouts (legacy, Garix) renew nothing, as before NET-03: their whole packets this parser
     * cannot read are refused too, and a renewal would not change that; nor does Deltio without
     * the integrity of the connection (walked in the agar.io layout, renewed as before: never). */
    _lmBadWorldUpdate() {
        this._lmBadUpdates = (this._lmBadUpdates || 0) + 1;
        window.lmCounters && window.lmCounters.inc('invalidPackets');
        if (this._lmWuLayout() !== 'agar' || !(this.integrity || (this._lmServerType || window.legendmod.serverType) === 'expandingland')) return;
        this._lmBadRun = (this._lmBadRun || 0) + 1;
        const s = this.socket;
        if (this._lmBadRun === 3 && !this.player && s && !(s.readyState > 1)) {
            /* every renewal counts: no reset of the budget for a socket open > 60 s, so a
             * server sending garbage after a minute backs off and gives up too */
            this._openedAt = 0;
            try { s.close(); } catch (e) { }
        }
    }

    beforecalculation() {
        if (!this.player) return;
        const ownCells = this.getOwnPlayerCells();
        /* a life that ended while its spawn waited (_lmSpawnHold): the next one waits anew */
        if (!ownCells.length && !this.openSecond) this._lmSpawnSeenAt = 0;
        if (ownCells.length) {
            /* 1: this spawn takes the focus; 2: it takes it because the player in focus is dead */
            var _lmFocusNow = 0;
            var _lmCur = typeof lmMbFocused === 'function' ? lmMbFocused() : (window.multiboxPlayerEnabled ? null : legendmod);
            var _lmSwitchOn = typeof lmMbSwitchOnDeath !== 'function' || lmMbSwitchOnDeath();
            /* a focus due because the player in focus is not alive never takes it over a choice
             * that still waits (another unit chosen, or the dead player in focus chosen and spawning
             * again: lmMbAutoFocusOk); a background reconnect + spawn took it from that choice */
            /** @param {Spect} u @returns {boolean} */
            var _lmAutoOk = function (u: Spect): boolean { return typeof lmMbAutoFocusOk !== 'function' || lmMbAutoFocusOk(u); };
            if (!this.openSecond && !(typeof this._lmSpawnHold === 'function' && this._lmSpawnHold(Date.now()))) {
                this.openSecond = true;
                /* first spawn of this unit, a spawn the player asked for (Tab), or the player you
                 * control is not alive (the main cell dead, or the unit you control) with
                 * "Auto-switch focus after death" on: focus it. A background reconnect +
                 * auto-respawn used to take the focus mid-fight and freeze the main cell, or
                 * another living unit's. Not the first spawn either once the player chose another
                 * player after this unit was made (_lmFocusClaimed, application._lmMbFocus; set
                 * from the start for an extra player of mbAddPlayer): that spawn may wait up to 3 s
                 * (_lmSpawnHold) and undid the choice. With the setting off a dead player in focus
                 * keeps it: the player chooses the next one himself. */
                _lmFocusNow = (!this._lmSpawnedOnce && !this._lmFocusClaimed) || this._lmFocusOnSpawn || _lmCur === this ? 1 :
                    !lmMbAlive(_lmCur) && _lmSwitchOn && _lmAutoOk(this) ? 2 : 0;
                /* the hold ran out without a verified place on the map: that is no proof of the
                 * orientation, so the focus does not move to it yet (the camera would show it at a
                 * mirrored place); it waits for the place (_lmFocusWait), the player in control
                 * stays so, and so does the death menu's latch. Already the player in focus:
                 * nothing moves. */
                this._lmFocusWait = 0;
                if (_lmFocusNow && _lmCur !== this && typeof this.transformReady === 'function' && !this.transformReady()) {
                    this._lmFocusWait = _lmFocusNow;
                    _lmFocusNow = 0;
                }
                this._lmSpawnedOnce = true;
                this._lmFocusClaimed = false;
                this._lmFocusOnSpawn = false;
            } else if (this._lmFocusWait && this.openSecond && typeof this.transformReady === 'function' && this.transformReady()) {
                /* its place is known now: the focus it was due, unless the player chose another
                 * player meanwhile (application._lmMbFocus cleared the wait) or, due because the
                 * player in focus was dead, that one lives again */
                _lmFocusNow = this._lmFocusWait === 1 || (!lmMbAlive(_lmCur) && _lmSwitchOn && _lmAutoOk(this)) ? 1 : 0;
                this._lmFocusWait = 0;
            }
            if (_lmFocusNow) {
                /* this object (sp): a late call of a unit gone, its number given to a new one,
                 * takes nothing (lmSetMbUnit, through the selection operation) */
                this._lmFocusTo(this, 'later');
                /* the choice it waited for is done */
                if (window.multiboxPlayerEnabled === this.number) this._lmWantFocusAt = 0;
                /* The death menu's latch (terminate: the last player died; a dead unit chosen while
                 * nothing lives: the switch keys, lmMbDeathMenuDue) is taken only by the spawn that
                 * resumes the control: this object is the player in focus now. A spawn in the
                 * background (another unit chosen, "Auto-switch focus after death" off), one whose
                 * focus waits for its place (_lmFocusWait) or a call lmSetMbUnit refused (a unit
                 * gone, its number given to a new one) leaves it to the unit that does: taken by
                 * them it was gone when the unit chosen spawned, and the menu stayed over it. Only
                 * the first such spawn after that death, not long after (the player may have gone
                 * on with the menu). */
                if ((typeof lmMbFocused === 'function' ? lmMbFocused() === this : window.multiboxPlayerEnabled === this.number) && window._lmMbDeathMenuAt) {
                    var _lmDeathMenu = Date.now() - window._lmMbDeathMenuAt < LM_MB_DEATH_MENU_MS;
                    window._lmMbDeathMenuAt = 0;
                    /* the death menu stayed up over the unit now played; not a menu the player
                     * opened (Esc clears the latch) or is using (typing a nick, server list) */
                    var _lmAe = typeof document !== 'undefined' && document ? document.activeElement : null;
                    if (!legendmod.play && _lmDeathMenu && !(_lmAe && _lmAe.closest && _lmAe.closest('#overlays, .ogario-menu, #helloContainer')) &&
                        typeof application !== 'undefined' && application && typeof application.hideMenu === 'function') {
                        /* and the auto-respawn's delayed showMenu must not bring it back over the unit */
                        clearTimeout(/** @type {number | undefined} clearTimeout(null) does nothing */ ((application._lmAutoRespMenuT) as number | undefined));
                        application._lmAutoRespMenuT = null;
                        application.hideMenu();
                    }
                }
            }
        } else if (window.multiboxPlayerEnabled === this.number &&
            !(this._lmWantFocusAt && Date.now() - this._lmWantFocusAt < 25000) &&
            /* MB-H1: alive in a world reset of this socket (RESET_WAIT, _lmWorldReset): its cells
             * come back or _lmOwnLost ends the life; the focus stays (it went to the fallback for good) */
            !(this.active === true && this._lmResetGen && this._lmResetGen === this.connectionGeneration)) {
            let nextUnit = 0;
            if (typeof lmMbFallbackUnit === 'function') nextUnit = lmMbFallbackUnit(this, 'lost');
            else {
                for (let i = 0; i < spects.length; i++) {
                    if (spects[i] && spects[i] !== this && lmMbAlive(spects[i])) {
                        nextUnit = spects[i].number;
                        break;
                    }
                }
            }
            this._lmFocusTo(nextUnit, 'lost');
        }
        /* also without own cells: its numbers are 0 then (kept the last cells' until terminate) */
        this.calculatePlayerMassAndPosition(ownCells);
    }

    /** @param {number} now @returns {boolean} */
    /* The first spawn of a life (its focus, the death menu it hides) waits while the unit has no
     * place on this map yet (transformReady: orientation not verified, the camera would show it
     * at a mirrored place), at most LM_MB_SPAWN_HOLD_MS from its first own cell. Then the spawn
     * goes on unverified, but the focus it is due waits until its place is known (beforecalculation,
     * _lmFocusWait): the player in control keeps it, the camera stays on the placed players and the
     * unit holds. */
    _lmSpawnHold(now: number): boolean {
        if (this.transformReady()) {
            this._lmSpawnSeenAt = 0;
            return false;
        }
        if (!this._lmSpawnSeenAt) this._lmSpawnSeenAt = now;
        if (now - this._lmSpawnSeenAt < LM_MB_SPAWN_HOLD_MS) return true;
        this._lmSpawnSeenAt = 0;
        return false;
    }

    /** its own cells (_lmAdoptOwn / _lmOwnDrop), the index itself: read only
     * @returns {LmCell[]} */
    /* This unit's own cells: its own index, kept by _lmAdoptOwn / _lmOwnDrop (no scan of
     * playerCellsMulti, no new array). Callers only read it. */
    getOwnPlayerCells(): LmCell[] {
        return this._lmOwn || (this._lmOwn = []);
    }

    /** @type {number[]} the cell ids the server gave it on this socket */
    /* The cell ids the server gave this unit (opcode 32) on this socket: playerCellIDs, with
     * _lmOwnIds as its lookup. A new list (a new socket, a death, a flush) replaces both. */
    get playerCellIDs() {
        return this._lmOwnIdList;
    }
    set playerCellIDs(list: number[]) {
        this._lmOwnIdList = list;
        const ids = this._lmOwnIds || (this._lmOwnIds = new Set());
        ids.clear();
        for (let i = 0; list && i < list.length; i++) ids.add(list[i]);
    }

    /** the id is one the server gave it on this socket (a Set lookup)
     * @param {CellId | number} id @returns {boolean} */
    _lmOwnsId(id: CellId | number): boolean {
        return !!this._lmOwnIds && this._lmOwnIds.has(id);
    }

    /** @param {CellId} id */
    /* Opcode 32: the id is this unit's on this socket. Its cell is adopted at once when its
     * record came first; else updateCells adopts it when it comes. */
    _lmOwnAdd(id: CellId) {
        if (!this._lmOwnsId(id)) {
            if (!this._lmOwnIdList) this.playerCellIDs = [];
            this._lmOwnIds.add(id);
            this._lmOwnIdList.push(id);
        }
        const cell = legendmod.indexedCells['' + id];
        if (cell) this._lmAdoptOwn(cell);
    }

    /** @param {CellId} id */
    /* An own id gone before its cell came (eaten or removed while unknown here) */
    _lmOwnForget(id: CellId) {
        if (!this._lmOwnIds || !this._lmOwnIds.delete(id)) return;
        const list = this._lmOwnIdList, i = list ? list.indexOf(id) : -1;
        if (i !== -1) list.splice(i, 1);
    }

    /* MB-R06: re-apply the profile skin to every live own cell.
     * Called when the player's assigned profile changes mid-game. */
    _lmRefreshProfileSkin() {
        var prof = typeof profiles !== 'undefined' && profiles ? profiles[lmUnitProfileIdx(this)] : null;
        var own = this.getOwnPlayerCells();
        if (!own || !own.length) return;
        var url = prof && prof.skinURL ? prof.skinURL : '';
        for (var i = 0; i < own.length; i++) {
            var c = own[i];
            if (!c || c.removed || c._lmOwner !== this) continue;
            if (url) {
                c.skin = url;
                c._lmProfileSkin = true;
                lmPreloadUnitSkin(url);
            } else {
                /* MB-R06: as at adoption (_lmAdoptOwn) with this profile: the skin the server
                 * gave the cell (kept there), not '' (the guard then hid every skin until the
                 * next death); the profile guard only for a profile (no profile: the default
                 * look, MB-R10) */
                c.skin = c._lmSrvSkin !== undefined ? c._lmSrvSkin : '';
                c._lmProfileSkin = !!prof;
            }
            /* MB-R06: only refresh the skin. Color and targetNick are
             * server-authoritative (Teams mode assigns a team colour;
             * nick requires a server round-trip via sendNick). Setting
             * them here would show values not sent to the server. */
        }
    }

    /** @param {LmCell | null | undefined} cell @returns {boolean} */
    /*
     * One own cell joins this unit: its index, the aggregate playerCellsMulti, the profile look
     * and, the first one, the life. From the new-cell record and from opcode 32 (whichever comes
     * second). Only a live cell of this connection's current socket under an id it was given:
     * an old socket's or a removed record is never taken, an adopted one is not taken twice.
     */
    _lmAdoptOwn(cell: LmCell | null | undefined): boolean {
        if (!cell || cell.removed || cell._lmOwner || cell.isFood || cell.spectator !== this.number ||
            cell._lmGen !== this.connectionGeneration || !this._lmOwnsId(cell.id)) return false;
        /* the lifecycle gate (lmMbPlayers.unitCan): a late own cell of a unit removed or failed, or no
         * longer in its slot, is not taken (no life, no ALIVE) */
        if (!this.active && typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.unitCan === 'function' && !lmMbPlayers.unitCan(this, 'own cell', lmMbPlayers.ST.ALIVE)) return false;
        const idx = lmSpectIdx();
        cell._lmOwner = this;
        idx.push(this.getOwnPlayerCells(), cell, '_lmOwnIdx');
        cell.isPlayerCell = true;
        cell.isPlayerCellMulti = true;
        cell.invisible = false;
        var _mbProf = profiles[lmUnitProfileIdx(this)];
        /* Teams: the server's team colour, like the main connection (not the
         * food colour of "one colour for spectator cells") */
        if (legendmod.gameMode === ':teams') {
            if (cell._lmRawColor) cell.color = cell._lmRawColor;
            this.playerColor = cell.color;
        } else if (_mbProf) {
            /* a profile without a colour: the server's colour (it was drawn black) */
            if (_mbProf.color) cell.color = _mbProf.color;
            else if (cell._lmRawColor) cell.color = cell._lmRawColor;
            if (cell.color) this.playerColor = cell.color;
        }
        /* the nick shown is the one this unit spawned with (handleSendNick); the profile's
         * only when none was sent (a unit spawned by an older caller) */
        if (this.nick == null && _mbProf && _mbProf.nick) this.nick = _mbProf.nick;
        if (this.nick) cell.targetNick = this.nick;
        /* the server's skin, for a later profile without one (_lmRefreshProfileSkin) */
        cell._lmSrvSkin = cell.skin;
        if (_mbProf) {
            if (_mbProf.skinURL) {
                cell.skin = _mbProf.skinURL;
                cell._lmProfileSkin = true;
                lmPreloadUnitSkin(_mbProf.skinURL);
            } else {
                /* MB-R02 fix: an empty profile skin is an explicit choice.
                 * Without _lmProfileSkin = true, the skin resolver could assign
                 * another player's skin registered under the same nickname. */
                cell._lmProfileSkin = true;
            }
        }

        idx.push(legendmod.playerCellsMulti, cell, '_playerMultiIdx');
        if (!this.active) {
            this._lmElSpawnNotice = null;
            this._lmClearElStartupTimer();
            if (this._lmServerType === 'expandingland' &&
                this._lmWantFocusAt &&
                Date.now() - this._lmWantFocusAt >= 25000) {
                this._lmFocusOnSpawn = false;
                this._lmFocusWait = 0;
                this._lmWantFocusAt = 0;
                if (!this._lmSpawnedOnce) this._lmFocusClaimed = true;
            }
            console.log('[SPECT] Player cell is active (unit ' + this.number + ')')
            this.active = true
            /* a new life of this unit (lifeGeneration) */
            this._lmLife = (this._lmLife || 0) + 1
            this._lmDeadIdle = false
            /* the last death's auto-respawn fallback has nothing left to do */
            if (this._lmAutoRespTimer) this._lmCancelAutoResp()
            this._lmRespAuth = null
            this._lmPendingSelAuth = null
            /* lifecycle: its first own cell, a life */
            this._lmUnitSync('own cell')
            /* its time alive starts with its first own cell (until terminate) */
            if (typeof lmTimeAlive === 'function') lmTimeAlive(this, 1)
            /* the grace of the unit in focus ends with its spawn; a unit chosen that waits to take
             * the focus (lmMbPendingUnit) keeps its mark until it takes it (beforecalculation) */
            if (window.multiboxPlayerEnabled === this.number) this._lmWantFocusAt = 0
            this.sendCursor()
            loadMultiCellSkin(this)
            if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerSpawned', this)
        }
        return true;
    }

    /** @param {LmCell} cell @returns {boolean} */
    /* An own cell leaves: its index, playerCellsMulti and playerCellIDs, exactly once (every
     * removal path comes here: eats, the remove list, removeCell() in ogario.v4.js). */
    _lmOwnDrop(cell: LmCell): boolean {
        if (!cell || cell._lmOwner !== this) return false;
        const idx = lmSpectIdx();
        cell._lmOwner = null;
        /* MB-R34: clear ownership flags so a removed / reused cell is not
         * mistaken for a multibox player cell by later code paths.
         * isPlayerCell too (_lmAdoptOwn set it): left on, the next record re-flagged the cell as
         * a unit cell without owner (drawn twice, profile colour, own-cell labels). */
        this._lmClearOwnFlags(cell);
        idx.remove(this.getOwnPlayerCells(), cell, '_lmOwnIdx');
        idx.remove(legendmod.playerCellsMulti, cell, '_playerMultiIdx');
        this._lmOwnForget(cell.id);
        /* its merge countdown goes with it (the unit's other pieces keep theirs) */
        if (window.MergeTimerController && typeof window.MergeTimerController.forgetCell === 'function') window.MergeTimerController.forgetCell(cell);
        return true;
    }

    /* All own cells and ids go (ClearAll, flush, closed socket): also cells the world dropped
     * without removeCell() (the main connection's flush), O(own cells) */
    /** @param {boolean} [keepWorld] ClearOwned, not a world flush. */
    _lmOwnClear(keepWorld?: boolean) {
        const own = this.getOwnPlayerCells(), idx = lmSpectIdx();
        for (let i = own.length - 1; i >= 0; i--) {
            const c = own[i];
            if (!c) continue;
            if (c._lmOwner === this) c._lmOwner = null;
            /* ClearOwned keeps this cell live, without its former profile appearance. */
            if (keepWorld && !c.removed && typeof lmMbReleaseOwnLook === 'function') lmMbReleaseOwnLook(c);
            this._lmClearOwnFlags(c);
            c._lmOwnIdx = -1;
            if (legendmod.playerCellsMulti) idx.remove(legendmod.playerCellsMulti, c, '_playerMultiIdx');
        }
        own.length = 0;
        this.playerCellIDs = [];
        /* and this unit's merge timing (the other units and the main player keep theirs) */
        if (window.MergeTimerController && typeof window.MergeTimerController.resetOwner === 'function') window.MergeTimerController.resetOwner(this);
    }

    /** @param {LmCell} cell */
    _lmClearOwnFlags(cell: LmCell) {
        cell.isPlayerCellMulti = false;
        cell.isPlayerCell = false;
        cell._lmProfileSkin = false;
    }

    /** @returns {Map<number, LmCell> | null} */
    /* This connection's raw id -> cell index (lmObsIds, ogario.v4.js), or null (an older core:
     * the lookups go through LM.indexedCells). After LM.indexedCells was replaced (a flush keeps
     * the connections' cells) each entry is checked once against it: one no longer stored there
     * is looked up there again, as before. */
    _lmIdsFor(): Map<number, LmCell> | null {
        const ids = typeof lmObsIds === 'function' ? lmObsIds(this.number) : null;
        if (!ids) return null;
        const idx = legendmod.indexedCells;
        if (this._lmIdxSeen !== idx) {
            ids.forEach(function (c, raw) { if (!idx || idx['' + c.id] !== c) ids.delete(raw); });
            this._lmIdxSeen = idx;
        }
        return ids;
    }

    /** @param {Map<number, LmCell> | null} ids @param {number} rawId @param {CellId} id @returns {LmCell | null} */
    /* The cell this connection has under a raw id (id: its unit id), or null: the index first,
     * LM.indexedCells for one it does not hold. */
    _lmCellOf(ids: Map<number, LmCell> | null, rawId: number, id: CellId): LmCell | null {
        if (ids !== null) {
            const c = ids.get(rawId);
            if (c !== undefined && !c.removed) return c;
        }
        return legendmod.indexedCells['' + id] || null;
    }

    /** @param {LmCell} cell */
    /* A pellet of this connection gone (eaten, out of its view): kept, at most LM_SPECT_FOOD_POOL,
     * for its next pellet (_lmRenew runs the constructor on it again). Only when nothing holds it
     * any more: removeCell() took it out of every list, the food list (_lmFoodEnt) and this
     * connection's index; no removal fade (LM.removedCells); never drawn as a cell or seen by
     * the hide step (no copy points at it); none of the fields a cell gets outside the
     * constructor (account / friend). Its food anchor is let go (dead already: its cell is
     * removed, lmAnchorLive), so the anchor never takes the next pellet as its own. */
    _lmFoodRelease(cell: LmCell) {
        let pool = this._lmFoodPool;
        if (pool === undefined) pool = this._lmFoodPool = /** @type {LmCell[]} */ (([]) as LmCell[]);
        if (pool.length >= LM_SPECT_FOOD_POOL || !cell.removed || cell.spectator !== this.number || typeof cell._lmRenew !== 'function' ||
            cell._lmFoodEnt || cell._lmObsSet || cell._lmOwner || cell.redrawed || cell._lmMbSeenF !== undefined || cell._lmMbTwin !== undefined ||
            cell.accID !== undefined || cell.fbID !== undefined || cell.isFriend !== undefined) return;
        const gone = legendmod.removedCells;
        if (gone && cell._removedIdx >= 0 && gone[cell._removedIdx] === cell) return;
        const a = cell._lmAnchored;
        if (a && a !== true && a.cell === cell) {
            a.alive = false;
            a.cell = null;
        }
        /* no connection's any more (kept once: a second release finds it so) */
        cell.spectator = 0;
        pool.push(cell);
    }

    /** @param {number} id the raw id @returns {CellId} */
    newID(id: number): CellId {
        //return id
        /* see LM_UNIT_ID_STEP in ogario.v4.js: agar.io ids go past 1e9 */
        return lmUnitCellId(id, this.number)
    }

    /** @param {LmCell[]} [ownCells] */
    calculatePlayerMassAndPosition(ownCells?: LmCell[]) {

        let size = 0;
        let targetSize = 0;
        let x = 0;
        let y = 0;
        ownCells = ownCells || this.getOwnPlayerCells();
        const playersLength = ownCells.length;
        /* optional 16-pieces sounds of this unit, by its own cells (lmPieceSound) */
        if (this.player && typeof lmPieceSound === 'function') lmPieceSound(this, playersLength, this.active === true);
        /* no own cell (none yet, or all gone before terminate): no stale mass, size or split numbers */
        if (!playersLength) {
            this.playerSize = this.playerMass = this.playerMinMass = this.playerMaxMass = this.playerSplitCells = 0;
            this.STE = this.MTE = this.BMTE = this.BSTE = this.TTE = this.PTE = 0;
            return;
        }
        for (let length = 0; length < playersLength; length++) {
            const n = ownCells[length];
            size += n.size;
            targetSize += n.targetSize * n.targetSize;
            x += n.x / playersLength;
            y += n.y / playersLength;
        }
        /* The camera (which player, both, zoom) is decided in one place,
         * drawRender.getMultiboxFrame(), from playerX/Y. This used to write the
         * main view centre too, differently from what the camera showed. */
        this.playerX = x;
        this.playerY = y;
        /* the centre of this life (_lmCentreOk): the cursor loop does not aim from the last one's */
        this._lmCentreLife = this._lmLife;

        this.playerSize = size;
        this.playerMass = ~~(targetSize / 100);
        this.recalculatePlayerMass(ownCells);
        /* No 10 ms timer chain any more: setView() calls this every frame
         * (LM.updateMultiboxUnitPositions), also while the main player is dead. */
    }

    /** @param {LmCell[]} [ownCells] */
    /* ownCells: this unit's own cells when the caller has them (every frame from
     * calculatePlayerMassAndPosition), else they are collected. Smallest and biggest in one pass:
     * it copied and sorted the cells every frame for two values. */
    recalculatePlayerMass(ownCells?: LmCell[]) {
        if (this.playerScore = Math.max(this.playerScore, this.playerMass),
        defaultmapsettings.virColors || defaultmapsettings.splitRange || defaultmapsettings.oppColors || defaultmapsettings.oppRings || defaultmapsettings.showStatsSTE || defaultmapsettings.tripleSplitRange) {
            const cells = ownCells || this.getOwnPlayerCells();
            const CellLength = cells.length;
            if (CellLength > 0) {
                let minS = Infinity, maxS = -Infinity;
                for (let i = 0; i < CellLength; i++) {
                    const s = cells[i].size;
                    if (s < minS) minS = s;
                    if (s > maxS) maxS = s;
                }
                this.playerMinMass = ~~(minS * minS / 100);
                this.playerMaxMass = ~~(maxS * maxS / 100);
            } else {
                this.playerMinMass = 0;
                this.playerMaxMass = 0;
            }
            this.playerSplitCells = CellLength;
        }
        const mass = (legendmod.selectBiggestCell ? this.playerMaxMass : this.playerMinMass) || 0;
        /* the main player's formula (recalculatePlayerMass in ogario.v4.js): the unit's HUD showed
         * other split / move-to-eat numbers for the same mass */
        lmApplyMassThresholds(this, mass, defaultmapsettings);
    }
}

/* Full Map tile renewal (Spect._lmTileTick, _lmRenewOk, _lmTileGroupNow); members of Spect, no
 * new globals. A tile stalled this long is renewed (10 s, as before). The group health is
 * computed once per tick round: the tile senders tick every 100 ms (startStaticPositionController).
 * Silence is LM_TILE_STALE_MS (3 s) without a valid packet, against world updates about every
 * 40 ms and a camera at least once a second (LM_CAM_FRESH_MS). A correlated delay holds the
 * renewals one renewal period more (a short outage or a resumed page gets 20 s instead of 10
 * before its first renewal; the queued packets of a resumed page are handled right away), then
 * one tile per second: onclose's first backoff step and the tile sender's settled refresh
 * (LM_TILE_REFRESH_MS), so 15 tiles are renewed over about 15 s instead of in one burst. */
Spect.LM_TILE_RENEW_MS = 10000;
Spect.LM_TILE_GROUP_TICK_MS = 100;
Spect.LM_TILE_GROUP_HOLD_MS = 10000;
Spect.LM_TILE_RENEW_GAP_MS = 1000;
/* a Full Map tile's 15 s calibration watch: the gap between two slots (_lmCalibrate) */
Spect._lmCalibSlot = 60;
/* the group health of the last round (Spect._lmTileGroupNow; lmFullMapHealth().group) and its
 * scope (ws, seq, grid: Spect._lmTileGroupScope) */
/** @type {LmTileGroup} */
Spect._lmTileGroup = { ws: '', seq: 0, grid: 0, at: 0, eligible: 0, silent: 0, stalled: 0, mainSilent: false, gap: false, correlated: false, since: 0, holdAt: 0, renewAt: 0 };
/* the Full Map grid: raised when its first tile opens with no other tile open (addFullSpectator):
 * Full Map on, back on after off, a grid opened again after it was closed (server change, Teams,
 * private server, crowd, replay / Practice) */
Spect._lmGridEpoch = 0;
/* The Full Map tile queue (Spect#_lmTQPut, Spect._lmTQRun). LM_TILE_Q_MS: the time of one slice
 * (0: off, each tile message handled in its own socket event as before); LM_TILE_Q_LAG_MS: a message
 * that waited this long is handled in the current slice, while the slice is under LM_TILE_Q_HARD_MS
 * (GQ-R01: half a 60 Hz frame, so a backlog is worked off at most 8 ms per task, the input and the
 * frame between); LM_TILE_Q_SHED_MS: a message waited this long, the queue renews a tile
 * (_lmTQShed; it is the age at which a source stops being drawn, LM_MB_STALL_MS: its view is of no
 * use by then); LM_TILE_Q_MAX: messages queued that renew a tile at once (the memory backstop).
 * _lmTQ: the queue (5 entries per message: unit, socket, generation, event, performance.now() when
 * queued), the MessageChannel and, for the debug console, n queued, slices, late (handled past the
 * slice time), dropped (their socket gone), shed (not handled: their tile renewed), renewed (tiles),
 * shedAt (performance.now() of the last renewal), lagMax (ms). */
Spect.LM_TILE_Q_MS = 2;
Spect.LM_TILE_Q_LAG_MS = 80;
Spect.LM_TILE_Q_HARD_MS = 8;
Spect.LM_TILE_Q_SHED_MS = 1000;
Spect.LM_TILE_Q_MAX = 1500;
/** @type {LmTileQueue} */
Spect._lmTQ = { q: [], head: 0, port: null, rx: null, posted: false, n: 0, slices: 0, late: 0, dropped: 0, shed: 0, renewed: 0, shedAt: 0, lagMax: 0 };
/* A spectator's (Full Map tile, in-game spectator) _lmTileState transitions, rows [from, why, to] as
 * ws-client _lmConnTable ('*': any state, 'none' the unset one; '~': any of connecting / stalled /
 * calibrating / moving / live). A step from a state to itself is always legal. The one writer is
 * Spect#_lmTileTo:
 *   none      new (constructor)                                   connecting
 *   *         connect (connect: a reconnect, lmFullMapRetry, the 3-min retry)   connecting
 *   ~         view (_lmTileStateNow, the state read live)         ~
 *   ~         retries over (onclose, 8 reconnects failed)         failed
 *   ~         stop (_lmSpectStop: 114 not served, 85 captcha)     refused / captcha
 * failed / refused / captcha leave only by connect. _lmTileIllegal: the illegal steps counted
 * (_lmTileIllegalLast the last one), _lmTileWarned: the pairs warned. */
/** @type {LmTileRow[]} */
Spect._lmTileTable = [
    ['none', 'new', 'connecting'], ['*', 'connect', 'connecting'], ['~', 'view', '~'],
    ['~', 'retries over', 'failed'], ['~', 'stop', 'refused'], ['~', 'stop', 'captcha']
];
Spect._lmTileIllegal = 0;
Spect._lmTileIllegalLast = '';
/** @type {Record<string, boolean>} */
Spect._lmTileWarned = {};

/** @param {number} action */
window.sendAction = (action: number) => {
    legendmod.sendAction(action);
};

/** @param {string} provider @returns {LmMbLoginReq | null} */
/* The owner of a login popup, taken by ogario.v4.master.js when the popup opens: the unit waiting
 * for it (window.MultiPending), its request (_lmPendId: the socket and slot epoch _lmPendLogin took
 * with it) and the popup's provider. null: no unit waits, the popup is the main player's. Its
 * answer (lmMbLoginDone) and its cancel (lmMbLoginCancelled) act only for that request: a popup
 * of an earlier request, of another unit or of the other provider changes nothing. */
function lmMbLoginReq(provider: string): LmMbLoginReq | null {
    var sp = window.MultiPending;
    return sp ? { unit: sp, id: sp._lmPendId, provider: provider, purpose: 'multi' } : null;
}
window.lmMbLoginReq = lmMbLoginReq;
/** @param {LmMbLoginReq | null | undefined} req @returns {req is LmMbLoginReq} */
function lmMbLoginOwns(req: LmMbLoginReq | null | undefined): req is LmMbLoginReq {
    var sp = req && req.unit;
    return !!(sp && window.MultiPending === sp && sp._lmPendId === /** @type {LmMbLoginReq} sp is its unit */ ((req) as LmMbLoginReq).id && sp._lmPendProv === /** @type {LmMbLoginReq} */ ((req) as LmMbLoginReq).provider);
}
/** @param {LmMbLoginReq | null | undefined} req @returns {boolean} */
/* The popup of req answered with its provider's token (master.accessToken*, kept there for the
 * next multibox login in every case): sent only on the socket and slot that asked (MultiTokenReady
 * fromLogin). false: nothing sent (the answer of another request changes nothing). */
function lmMbLoginDone(req: LmMbLoginReq | null | undefined): boolean {
    if (!lmMbLoginOwns(req)) return false;
    /* its socket or slot changed since (a reconnect, a removal): the wait ends, nothing sent */
    if (!req.unit._lmPendBound()) { req.unit._lmLoginEnd(false); return false; }
    window.MultiPending = null;
    /* lifecycle: the login wait ends with the token sent (its login answer spawns it) */
    req.unit._lmUnitSync('login end');
    MultiTokenReady(req.unit, true);
    return true;
}
window.lmMbLoginDone = lmMbLoginDone;
/** @param {LmMbLoginReq | null | undefined} req @returns {boolean} */
/* The multibox login popup req was cancelled (ogario.v4.master.js): the unit that waited plays as
 * guest now (it waited 60 s), on the socket that asked only (Spect._lmLoginEnd). */
function lmMbLoginCancelled(req: LmMbLoginReq | null | undefined): boolean {
    return lmMbLoginOwns(req) && req.unit._lmLoginEnd(true);
}
window.lmMbLoginCancelled = lmMbLoginCancelled;

/** @param {Spect | null | undefined} spector @param {boolean} [fromLogin] */
/* fromLogin: the answer of the login popup (ogario.v4.master.js), taken only for the socket and
 * slot that asked (a reconnect or a removed unit since: the token stays in master for the next
 * login and nothing is sent) */
function MultiTokenReady(spector: Spect | null | undefined, fromLogin?: boolean) {
    if (!spector) return;
    if (fromLogin && !spector._lmPendBound()) return;
    /* the popup answered for this socket: its 60 s wait has nothing left to release */
    if (fromLogin && spector._multiPendingTimer) { clearTimeout(spector._multiPendingTimer); spector._multiPendingTimer = null; }
    /*
     * The multibox player must log in with the OTHER provider's account.
     * Sending the main account's token logs the main connection out
     * ("Login elsewhere"), so pick the token by the main login context.
     */
    var maxTokenAge = 45 * 60 * 1000;
    var neededAt = master.context === "facebook" ? master.accessTokenGPlusAt : master.accessTokenFBAt;
    var needed = master.context === "facebook" ? master.accessTokenGPlus : master.accessTokenFB;
    if (needed && !(Date.now() - (neededAt || 0) < maxTokenAge)) {
        /* Expired cached token: getTheOppositeSocialToken drops it and logs in again. */
        spector.getTheOppositeSocialToken();
        return;
    }
    if (master.context === "facebook" && master.accessTokenGPlus) {
        spector.sendGplusToken(master.accessTokenGPlus)
    } else if (master.context === "google" && master.accessTokenFB) {
        spector.sendFbToken(master.accessTokenFB)
    }
}
