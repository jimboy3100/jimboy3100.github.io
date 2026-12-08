// @ts-check
/* mb-feed-match.js — Multibox frame classification and matching primitives: the per-connection
 * feed / draw-only / unplaced lists of the frame (_lmMbFeed, _lmMbDrawOnly, _lmMbUnplaced), the retained
 * cell grids (_lmMbAll, _lmMbOwn), source eligibility (lmSrcContributes) and quality (_lmMbSrcQ,
 * _lmMbOutranks), the twin test (_lmMbTwinTest) and the look share (lmMbShareLook).
 * One of the multibox reconciliation family, moved unchanged out of multibox/mb-food-dedup.js (#80 D2)
 * and loaded in its order: mb-feed-match.js, mb-looks.js, mb-twins.js, mb-observations.js,
 * mb-motion-conf.js, mb-food-store.js, mb-food-frame.js, mb-food-dedup.js (last: its
 * _lmCore_mb_food_dedup flag marks the whole family loaded). Classic script: its top-level
 * names are the page globals they always were, shared with the other files of the family.
 */
/** per connection number: its view takes part in this frame (lmSrcContributes, set by the hide step)
 * @type {boolean[]} */
var _lmMbFeed: boolean[] = [];
/* per connection number: a multibox unit whose cells are drawn while it is not verified
 * (lmMbFrameHide) */
/** @type {boolean[]} */
var _lmMbDrawOnly: boolean[] = [];
/* per connection number: a multibox unit with no place on this map yet (PROVISIONAL: transformReady
 * false), filled by the hide step: its own cells are drawn only where the main connection confirms */
/** @type {boolean[]} */
var _lmMbUnplaced: boolean[] = [];
/** does the cell's connection feed this frame (_lmMbFeed; the main one always)
 * @param {LmCell} c
 * @returns {boolean} */
function _lmMbFeeds(c: LmCell): boolean {
    var s = c.spectator;
    if (!(typeof s === 'number' && s > 0)) return true;
    /* #134 LM-B25: reject known generation mismatches for all roles (units and passive tiles). */
    if (c._lmGen !== undefined && _lmMbSrcGen[s] !== undefined && c._lmGen !== _lmMbSrcGen[s]) return false;
    if (_lmMbFeed[s] !== true) return false;
    /* Passive Full Map tiles also require an explicit known observation/source generation. */
    return _lmMbTile[s] !== true || (c._lmGen !== undefined && _lmMbSrcGen[s] !== undefined);
}
/* #116 B1: the Full Map fault ring, a bounded developer diagnostic (lmFmFaultSnapshot() in the
 * console): the last LM_FM_FAULT_CAP faults of the world deltas, the eat hold and the camera, with
 * numbers only (no packet bytes, names, skins or accounts). Written only where a fault happens:
 * nothing on a healthy packet or frame. Reset only by lmFmFaultReset (console, a session change).
 * #116 D2: 'look-account-conflict' (a look's colour change reached a piece of another account,
 * _lmMbLookSpread) and 'look-key-change' (a piece left the look of its account for another look of
 * the same parts: FM-C01's separation undone, lmMbApplyLook / _lmMbLookSet); D3 (developer mode
 * only): 'look-converged' (lmMbShareLook gave one look's colour to another); B4 (developer mode
 * only): 'camera-jump' (a valid zoom target or scale changed by more than 1.5 times in one
 * frame, render-frame.js setScale), with its camera snapshot (cam). */
type LmFmFaultKind = 'delta-gap' | 'delta-apply-fault' | 'eat-hold-release' | 'index-mismatch' |
    'camera-size-invalid' | 'camera-scale-invalid' | 'removed-membership' |
    'look-account-conflict' | 'look-key-change' | 'look-converged' | 'camera-jump' | 'proto-queue-overflow';
/* #116 B4: the camera of a 'camera-jump' (0: the frame before, 1: this frame): the followed
 * player's size (its owned radius sum) and mass (its squared target radius sum / 100), the zoom
 * target (fit included) and scale, LM.zoomValue (the wheel) and the canvas size (a resize: getZoom),
 * the multibox fit, the camera centre, the renderer's backend and the device pixel ratio */
interface LmFmCamSnap {
    size0: number; size1: number; mass: number;
    target0: number; target1: number; scale0: number; scale1: number;
    zoom0: number; zoom1: number; w0: number; h0: number; w1: number; h1: number;
    fit: number; camX: number; camY: number; backend: string; dpr: number;
}
interface LmFmFault {
    kind: LmFmFaultKind;
    at: number;
    source: number;
    generation: number;
    raw: number;
    a: number;
    b: number;
    c: number;
    d: number;
    cam?: LmFmCamSnap;
}
var LM_FM_FAULT_CAP = 128;
/** @type {(LmFmFault | undefined)[]} */
var _lmFmFaultRing: (LmFmFault | undefined)[] = new Array(LM_FM_FAULT_CAP);
var _lmFmFaultSeq = 0;
/** @param {LmFmFaultKind} kind @param {number} source @param {number} generation @param {number} raw
 * @param {number} [a] @param {number} [b] @param {number} [c] @param {number} [d] @param {LmFmCamSnap} [cam] */
function lmFmFault(kind: LmFmFaultKind, source: number, generation: number, raw: number, a: number = 0, b: number = 0, c: number = 0, d: number = 0, cam?: LmFmCamSnap): void {
    var f: LmFmFault = { kind: kind, at: Date.now(), source: source, generation: generation, raw: raw, a: a, b: b, c: c, d: d };
    if (cam) f.cam = cam;
    _lmFmFaultRing[_lmFmFaultSeq++ % LM_FM_FAULT_CAP] = f;
}
/** @returns {LmFmFault[]} the faults kept, oldest first (copies) */
function lmFmFaultSnapshot(): LmFmFault[] {
    var out: LmFmFault[] = [];
    for (var i = Math.max(0, _lmFmFaultSeq - LM_FM_FAULT_CAP); i < _lmFmFaultSeq; i++) {
        var e = _lmFmFaultRing[i % LM_FM_FAULT_CAP];
        if (!e) continue;
        var o: LmFmFault = { kind: e.kind, at: e.at, source: e.source, generation: e.generation, raw: e.raw, a: e.a, b: e.b, c: e.c, d: e.d };
        if (e.cam) o.cam = Object.assign({}, e.cam);
        out.push(o);
    }
    return out;
}
/** the developer mode (clientProfiler.isEnabled: its HUD), where the faults that are no defect by
 * themselves are noted too (B4 'camera-jump', D3 'look-converged')
 * @returns {boolean} */
function lmFmDevOn(): boolean {
    var p = typeof window !== 'undefined' ? window.clientProfiler : undefined;
    return !!p && typeof p.isEnabled === 'function' && p.isEnabled();
}
function lmFmFaultReset(): void {
    _lmFmFaultSeq = 0;
    _lmFmFaultRing.fill(undefined);
}
/*
 * The same cell drawn from another connection, found by position and size.
 * A raw cell id says nothing across connections (agar.io numbers cells per
 * connection; where two connections share a number it can be two different
 * cells), so copies are never matched by id: each cell object is one
 * connection's observation (spectator / _lmSrc, _lmGen, _lmRawId) and keeps
 * its own position, size and mass. Which copy is drawn (_lmMbOutranks): the
 * main player's and a unit's own cells always; otherwise, of the connections
 * whose world updates are not behind (_lmMbSrcQ.low), the controlled unit's
 * (_lmMbSrcQ.ctl), then the main connection's, then the copy that was already drawn
 * last frame (a copy that comes into another connection's view later hides
 * behind it, so the drawn copy does not switch to every new lower-numbered
 * spectator), then the lowest unit number's; the copies of a connection that is
 * behind only after all of those. Matching (which copies are one cell) does not
 * depend on that order. Returns the copy that is drawn instead of this one, or
 * null if this one is drawn.
 *
 * A copy matches only with the same kind (virus, ejected), the same size
 * within 10 %, the same server name when both have one and the same place:
 * the server positions of both (targetX/Y), each moved on by its own speed to
 * the frame's time, within max(8, 0.12 * radius) plus 40 ms of both speeds
 * (at most 60); the copy a cell hid behind last frame is kept up to 1.5 times
 * that. It used to be max(1.2 * radius, 60) on the drawn (interpolated)
 * positions, which hid a different enemy, virus or a split piece next to a
 * cell as its "copy".
 * The colour is not compared: agar.io gives every connection its own colour
 * for one player (live Full Map capture, 15 spectators: 2302 copies of one
 * cell on two connections, none with the same server colour; same size and
 * name in all of them), so with the colour rule no copy was ever hidden and
 * each cell was drawn once per connection that saw it, each in its own colour.
 * The drawn copy shows the colour the cell was first shown with
 * (lmMbShareLook), so the colour does not change when another copy is drawn.
 * One to one: a copy hides only behind its nearest match, and only if no
 * other cell of its own connection is nearer to that match (mutual nearest),
 * so two cells of one connection never hide behind one cell of another and
 * a split piece seen by one connection only stays drawn.
 */
/* Frame number of the hide step (lmMbFrameHide counts it); a cell drawn last frame has
 * _lmMbSticky === _lmMbFrame (set where every hidden copy is shown again, before the search);
 * removeCell() reads it too (the copies hidden behind a cell this frame). */
var _lmMbFrame = 0;
/* copies that left their connection's view and play the removal fade: removeCell notes when
 * (_lmMbGoneT on the copy, and the last one here); while the fade can run (LM_MB_GONE_MS) each
 * hide step looks whether another connection has the cell (then the fade is not drawn) */
var _lmMbGoneT = 0;
var LM_MB_GONE_MS = 250;
/* the hide step (_lmMbFrame) the search index was last made ready in (with _lmMbBuildT, its time):
 * once per hide step, not once per LM.time (two frames of one time, a coarse clock, had a packet
 * between them: the index of the frame before was used without its new cells) */
var _lmMbGridTime = -1;
var _lmMbGridBuilt = false;
/* The search index (the cells' matching positions at the build, _lmMbGridT0) is kept from frame
 * to frame while it holds exactly the cells a new build would hold, on the same connections (the
 * hide step's check of every cell, _lmMbGridKept: a cell it does not hold, one that went or
 * changed connection or own flag builds it again), it is at most LM_MB_GRID_MAX_AGE old (either
 * way: the clock can go back) and no cell is more than LM_MB_GRID_MAX_DRIFT from its stored
 * position. World packets that only move cells (every packet: with Full Map about 8 per frame)
 * keep it: that check measures each cell's matching position at the frame's time against the
 * stored one (the largest distance is _lmMbDrift) and takes the fastest speed a new build would
 * take (_lmMbMaxSpeed). Every test takes the positions at the frame's time (_lmMbBuildT = LM.time);
 * only the stored ones (px / py, the buckets) are from the build, so a search reaches _lmMbDrift
 * farther into the index and applies its own reach to each cell's position now; of equal matches
 * it takes the one a new build would list first (_lmMbListedFirst: its bucket and its place in
 * LM.cells now, also at age 0, as LM.cells is sorted every frame). A packet after that check
 * (_lmMbPktRev: the main updateCells and spect.js updateCells count them, lmMbWorldPacket) builds
 * it again. The same matches as with a new build every frame. */
var _lmMbPktRev = 0, _lmMbGridRev = -1, _lmMbGridId = 0, _lmMbGridT0 = 0, _lmMbGridOkF = -1, _lmMbStale = false;
/* _lmMbDrift[0]: how far a kept index's stored positions may be (its searches); [1] - [3]: the
 * hide step's check (_lmMbGridKept, made with _lmMbGridRev packets counted): its time, the largest
 * distance of a cell from its stored position and the fastest speed it found (a typed array: no
 * heap numbers per cell) */
var _lmMbDrift = new Float64Array(4);
var _lmMbGC = new Float64Array(64);
var LM_MB_GRID_MAX_AGE = 100;
/* one bucket (LM_MB_BUCKET): a kept index is searched at most one bucket wider each way; more
 * (a speed no cell has, e.g. a raw id taken by a cell elsewhere: thousands of buckets) is built
 * again. Kept frames of the Full Map and Multibox simulations drift less than 20. */
var LM_MB_GRID_MAX_DRIFT = 64;
/** a world packet was parsed (the main updateCells, spect.js updateCells): see _lmMbPktRev
 * @returns {void} */
function lmMbWorldPacket(): void {
    _lmMbPktRev++;
}
/** the cell's radius (targetSize, else size; 0: none)
 * @param {LmCell} cell
 * @returns {number} */
function _lmMbCellRadius(cell: LmCell): number {
    var r = Number(cell.targetSize);
    if (!Number.isFinite(r) || r <= 0) r = Number(cell.size);
    return Number.isFinite(r) && r > 0 ? r : 0;
}
/* Bucket size of the search index (world units) */
var LM_MB_BUCKET = 64;
/* The cells in reach of a match, as 64-unit buckets of their matching position (key: x bucket
 * * 65536 + y bucket), held as one list sorted by key and, within a bucket, in LM.cells order.
 * A search reads each column of buckets in reach as one key range, so it does not probe every
 * empty bucket in a big (or zoomed-out) cell's reach. conns holds each cell's connection (its
 * spectator number, 0 for the main one), px / py its matching position, so copies on the
 * searching cell's own connection and cells out of reach are passed over without the full
 * test. Arrays are reused (no per-frame garbage). rank: the place of each build slot (-1: not in
 * this index), so the hide step's check of a kept index writes each cell's position now there.
 * start: where each bucket's keys begin in the list (built by _lmMbSortInto), so a search finds a
 * column's first key at once instead of by a binary search per column (the hottest line of the
 * hide step); sx / sy: its first column and row, sw / sh: columns and rows per column (sh 0: no
 * table, binary search); srow: the rows (key - column * 65536) of the table and of a search's first
 * row stay within it, so a key orders as (column, row) and the table's place is the one the binary
 * search finds. */
/** @returns {LmMbIndex} */
function _lmMbIndexNew(): LmMbIndex {
    return { cells: [], conns: [], keys: new Float64Array(64), px: new Float64Array(64), py: new Float64Array(64), rank: new Int32Array(64), n: 0, minKey: 0, maxKey: 0,
        start: new Int32Array(64), sx: 0, sy: 0, sw: 0, sh: 0, srow: 30000 };
}
var _lmMbAll = _lmMbIndexNew();
/* A main-connection cell can only be hidden behind a unit's own cell (another connection, so a
 * unit, and not drawn instead unless own). Those few cells also go into this index, so main
 * cells search it instead of every cell nearby (crowded buckets made that quadratic). */
var _lmMbOwn = _lmMbIndexNew();
var _lmMbTmpPX = new Float64Array(64), _lmMbTmpPY = new Float64Array(64);
/** the build's collected cells (null past the count: no reference kept)
 * @type {(LmCell | null)[]} */
var _lmMbTmpCells: (LmCell | null)[] = [], _lmMbTmpKeys = new Float64Array(64), _lmMbTmpSort = new Float64Array(64), _lmMbTmpOrder = new Int32Array(64);
/* time the matching positions are taken at (the frame's LM.time), a stamp per build, and the
 * fastest indexed cell (bounds every tolerance, so the search reach; _lmMbMaxSpeed[0], a typed
 * array: a number variable read next to a computed speed made each speed a heap number) */
var _lmMbBuildT = 0, _lmMbMaxSpeed = new Float64Array(1);
/** a typed array of at least n values: a itself while it is long enough, else a longer one of its kind with its values
 * @template {Float64Array | Int32Array | Uint8Array} T
 * @param {T} a
 * @param {number} n
 * @returns {T} */
function _lmMbGrow<T extends Float64Array | Int32Array | Uint8Array>(a: T, n: number): T {
    if (a.length >= n) return a;
    var b = new /* the constructor of a typed array: its own kind */ ((a.constructor) as new (n: number) => T)(Math.max(n, a.length * 2));
    b.set(a);
    return b;
}
/** build slots by key, then slot
 * @param {number} a
 * @param {number} b
 * @returns {number} */
function _lmMbOrderCmp(a: number, b: number): number {
    return _lmMbTmpKeys[a] - _lmMbTmpKeys[b] || a - b;
}
/* Sorts the collected cells (only units' own cells with ownOnly) into idx by key, keeping the
 * LM.cells order within a key. */
/** @param {LmMbIndex} idx
 * @param {number} count
 * @param {boolean} ownOnly
 * @returns {void} */
function _lmMbSortInto(idx: LmMbIndex, count: number, ownOnly: boolean): void {
    var n = 0, i, k, maxAbs = 0;
    _lmMbTmpOrder = _lmMbGrow(_lmMbTmpOrder, count);
    for (i = 0; i < count; i++) {
        if (ownOnly && !(/* i < count: a collected cell */ Number((_lmMbTmpCells[i]!).spectator) > 0 && (_lmMbTmpCells[i]!).isPlayerCellMulti)) continue;
        _lmMbTmpOrder[n++] = i;
        k = Math.abs(_lmMbTmpKeys[i]);
        if (!(k <= maxAbs)) maxAbs = k;
    }
    var cells = idx.cells, conns = idx.conns, keys = idx.keys = _lmMbGrow(idx.keys, n), order = _lmMbTmpOrder, slot, c;
    var px = idx.px = _lmMbGrow(idx.px, n), py = idx.py = _lmMbGrow(idx.py, n), rank = idx.rank = _lmMbGrow(idx.rank, count);
    if (ownOnly) rank.fill(-1, 0, count);
    if (n && (maxAbs + 1) * n < 9007199254740992) {
        /* exact key * n + rank: one numeric sort, equal keys stay in LM.cells order */
        var comp = _lmMbTmpSort = _lmMbGrow(_lmMbTmpSort, n);
        for (i = 0; i < n; i++) comp[i] = _lmMbTmpKeys[order[i]] * n + i;
        var view = comp.subarray(0, n);
        view.sort();
        for (i = 0; i < n; i++) {
            slot = order[((view[i] % n) + n) % n];
            rank[slot] = i;
            keys[i] = _lmMbTmpKeys[slot];
            cells[i] = c = /** @type {LmCell} a collected slot */ ((_lmMbTmpCells[slot]) as LmCell);
            conns[i] = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0;
            px[i] = _lmMbTmpPX[slot];
            py[i] = _lmMbTmpPY[slot];
        }
    } else if (n) {
        /* keys too far out for that (no real map has them): compare keys, then the order */
        var list = Array.prototype.slice.call(order.subarray(0, n)).sort(_lmMbOrderCmp);
        for (i = 0; i < n; i++) {
            rank[list[i]] = i;
            keys[i] = _lmMbTmpKeys[list[i]];
            cells[i] = c = /** @type {LmCell} a collected slot */ ((_lmMbTmpCells[list[i]]) as LmCell);
            conns[i] = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0;
            px[i] = _lmMbTmpPX[list[i]];
            py[i] = _lmMbTmpPY[list[i]];
        }
    }
    /* no references kept to cells of an earlier build */
    for (i = n; i < idx.n; i++) cells[i] = null;
    idx.n = n;
    idx.minKey = n ? keys[0] : 0;
    idx.maxKey = n ? keys[n - 1] : 0;
    /* The bucket start table: start[(x - sx) * sh + y - sy] is the first place whose key is not below
     * x * 65536 + y, for the columns sx .. sx + sw - 1 and rows sy .. sy + sh - 1 (the last one past
     * the largest row indexed: a row above it starts there, one below sy at sy). O(n + sw * sh), at
     * most 262144 entries (a 14142 map: about 222 x 223 buckets); otherwise none. */
    idx.sh = 0;
    if (!n) return;
    var x0 = Math.round(keys[0] / 65536), x1 = Math.round(keys[n - 1] / 65536), y0 = Infinity, y1 = -Infinity, x, y;
    for (i = 0; i < n; i++) {
        k = keys[i];
        y = k - Math.round(k / 65536) * 65536;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
    }
    if (!(y0 >= -idx.srow && y1 < idx.srow)) return;
    var w = x1 - x0 + 1, h = y1 - y0 + 2;
    if (!(w * h <= 262144)) return;
    var t = idx.start = _lmMbGrow(idx.start, w * h), j = 0;
    i = 0;
    for (x = x0; x <= x1; x++) {
        for (y = y0; y < y0 + h; y++) {
            k = x * 65536 + y;
            while (i < n && keys[i] < k) i++;
            t[j++] = i;
        }
    }
    idx.sx = x0;
    idx.sy = y0;
    idx.sw = w;
    idx.sh = h;
}
/* Matching position of a copy: its last packet position (targetX/Y, not the drawn, interpolated
 * one) moved on by its own speed (lmObsVelocity) to time t, at most 200 ms either way. Copies
 * of one cell on two connections then agree whatever their packet times. */
var _lmMbPos = { x: 0, y: 0 };
/** c moved on to time t (world frame) into out
 * @param {LmCell} c
 * @param {number} t LM.time (0: its packet position)
 * @param {{ x: number, y: number }} out
 * @returns {{ x: number, y: number }} out */
function _lmMbPosAt(c: LmCell, t: number, out: { x: number, y: number }): { x: number, y: number } {
    var x = Number.isFinite(c.targetX) ? c.targetX : c.x;
    var y = Number.isFinite(c.targetY) ? c.targetY : c.y;
    if (c.updateTime && t && (c._lmVX || c._lmVY)) {
        var dt = t - c.updateTime;
        if (dt > 200) dt = 200;
        else if (dt < -200) dt = -200;
        x += (c._lmVX || 0) * dt;
        y += (c._lmVY || 0) * dt;
    }
    out.x = x;
    out.y = y;
    return out;
}
/* this build's matching position of a cell */
/** @param {LmCell} c
 * @param {{ x: number, y: number }} out
 * @returns {{ x: number, y: number }} out */
function _lmMbPosOf(c: LmCell, out: { x: number, y: number }): { x: number, y: number } {
    return _lmMbPosAt(c, _lmMbBuildT, out);
}
/** a copy's speed, |vx| + |vy| (units per ms; 0: none yet)
 * @param {LmCell} c
 * @returns {number} */
function _lmMbSpeed(c: LmCell): number {
    return Math.abs(c._lmVX || 0) + Math.abs(c._lmVY || 0);
}
/** builds the search index (_lmMbAll, _lmMbOwn) of LM.cells at LM.time
 * @returns {void} */
function _lmMbBuildGrid(): void {
    var LM = window.legendmod;
    var cells = LM && LM.cells, count = 0, i, p = _lmMbPos, maxSpeed = 0, id = ++_lmMbGridId;
    _lmMbGridT0 = _lmMbBuildT = (LM && LM.time) || 0;
    _lmMbStale = false;
    _lmMbDrift[0] = 0;
    for (i = 0; cells && i < cells.length; i++) {
        var c = cells[i];
        if (!c || c.removed || c.isFood || !Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
        /* an unverified connection's cells are matched with nothing, except a current-generation
         * unit's own cells (never stale-generation observations left behind after reconnect) */
        if (!_lmMbFeeds(c) && (!c.isPlayerCellMulti || !_lmMbGenCurrent(c, LM))) continue;
        _lmMbPosAt(c, _lmMbBuildT, p);
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        if (count >= _lmMbTmpPX.length) {
            _lmMbTmpPX = _lmMbGrow(_lmMbTmpPX, count + 1);
            _lmMbTmpPY = _lmMbGrow(_lmMbTmpPY, count + 1);
        }
        _lmMbTmpPX[count] = p.x;
        _lmMbTmpPY[count] = p.y;
        var sp = _lmMbSpeed(c);
        /* a copy with no speed yet is matched as moving (_lmMbTwinTol): searches reach that far */
        if (c._lmVX === undefined && sp < LM_MB_NEW_SPEED) sp = LM_MB_NEW_SPEED;
        if (sp > maxSpeed) maxSpeed = sp;
        if (count >= _lmMbTmpKeys.length) _lmMbTmpKeys = _lmMbGrow(_lmMbTmpKeys, count + 1);
        _lmMbTmpKeys[count] = Math.floor(p.x / LM_MB_BUCKET) * 65536 + Math.floor(p.y / LM_MB_BUCKET);
        _lmMbTmpCells[count++] = c;
        /* the hide step's check (_lmMbGridKept): its slot (its stored position stays in
         * _lmMbTmpPX / PY [slot] until the next build) and its connection (idx.conns: an object
         * listed again under another one is another cell), in a typed array (a number stored
         * on the cell was a new heap number each time) */
        if (count > _lmMbGC.length) _lmMbGC = _lmMbGrow(_lmMbGC, count);
        _lmMbGC[count - 1] = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0;
        c._lmMbGB = id;
        c._lmMbGS = count - 1;
        c._lmMbGO = !!c.isPlayerCellMulti;
    }
    _lmMbMaxSpeed[0] = maxSpeed;
    _lmMbSortInto(_lmMbAll, count, false);
    _lmMbSortInto(_lmMbOwn, count, true);
    for (i = 0; i < count; i++) _lmMbTmpCells[i] = null;
}
/* server name of a cell as its connection received it ('' or null: none received) */
/** @param {LmCell} c
 * @returns {string | null} */
function _lmMbSrvName(c: LmCell): string | null {
    return c._lmSrvName || null;
}
/* How far apart two copies of one cell may be (see the comment above). Live Full Map capture
 * (15 spectators, 2524 copies found one to one): copies of one cell moved to one time are
 * 1.3 apart (median), 10.7 (90 %), 45 (99 %), most of it from the cells' speed and the
 * packet age (25 ms apart at 90 %, 119 ms at 99 %); with 25 ms of the speeds 99.4 % were in
 * reach, with 40 ms all of them, and no second cell of that connection was. */
var LM_MB_SPEED_MS = 40;
/* The connections' eats of one cell come up to about 120 ms apart (live capture: 99 % of packet
 * ages within 119 ms) and the eat animation lasts 80 ms: a copy whose twin was eaten stays hidden
 * for this long after that eat, so it is not drawn again before its own eat comes (and plays no
 * second eat animation). */
var LM_MB_EAT_HOLD_MS = 200;
/* how far apart two connections' packets of one cell may be for the size test to use the size
 * before a packet (a split or an eat seen by one connection first; 99 % of packet ages within
 * 119 ms in the live capture) */
var LM_MB_SIZE_LAG_MS = 120;
/* two sizes of one cell (within 10 %, at least 4) */
/** @param {number} a
 * @param {number} b
 * @returns {boolean} */
function _lmMbSizeNear(a: number | undefined, b: number): boolean {
    return Number.isFinite(a) && Math.abs(a! - b) <= Math.max(4, 0.1 * Math.max(a!, b));
}
/** a connection's world updates stopped for more than LM_MB_STALL_MS (none yet: not stalled)
 * @param {LmMbUnit | LmConnection} sp
 * @param {number} now Date.now()
 * @returns {boolean} */
function _lmMbStalled(sp: LmMbUnit | LmConnection, now: number): boolean {
    var w = typeof sp._lmWorldStamp === 'function' ? sp._lmWorldStamp() : 0;
    return w > 0 && now - w > LM_MB_STALL_MS;
}
/* Does this connection's view take part in the frame now: are its cells drawn, do they hide
 * another connection's copies and stand for a player under a ghost? The frame's hide step
 * (lmMbFrameHide) decides it with this, and the Full Map health (spect.js lmFullMapHealth,
 * "contributing") and the debug viewports report it with this, so they cannot disagree: verified
 * and not stale against the main socket (lmSrcFeeds, 400 ms) and a world update within
 * LM_MB_STALL_MS (1 s), and a whole world update on its current socket: a source verified
 * (border known, nothing to verify) before its first world update (_lmWorldStamp 0) is not
 * stalled (_lmMbStalled: nothing stopped) but has no view yet either, so it does not contribute
 * (health counted it as contributing). The stamp is the socket's (spect.js resetConnectionState
 * clears it at every connect, close and closeConnection, a spectator's opcode 18 too): a closed
 * connection or a reconnect's new socket contributes only from that socket's first world update
 * on. Being ready is lmSrcFeeds (the draw-only unit test, the pellet list); the calibration uses
 * neither: its votes are taken while a world update is parsed (detectOrientation, _lmCalibrate,
 * before that update's stamp is set) and, for an unverified unit's own cells, by the hide step's
 * path for cells that do not feed. A spect.js without _lmWorldStamp (an older cached copy) cannot say
 * whether it had one: as before. Not the tile's coverage (spect.js _lmCoverageOk: a fresh camera,
 * world within 3 s): a tile can cover its place while its cells are not drawn, and its cells can
 * be drawn while its camera is not fresh. */
/** @param {LmMbUnit} sp
 * @param {number} [now] Date.now() (the default)
 * @returns {boolean} */
function lmSrcContributes(sp: LmMbUnit, now?: number): boolean {
    now = now || Date.now();
    if (!lmSrcFeeds(sp, now) || _lmMbStalled(sp, now)) return false;
    /* MB-R19: a dead player's viewport contributes nothing (its cells stay drawn for the death
     * animation via lmSrcFeeds / _lmMbFeeds, but its view is no longer authoritative for
     * deduplication or food reconciliation). active is true (alive), false (dead) or undefined
     * (not yet spawned — still contributes if its world updates arrived, as the viewport is
     * valid between the hello and the first spawn). */
    if (sp.player === true && sp.active === false) return false;
    return typeof sp._lmWorldStamp !== 'function' || sp._lmWorldStamp() > 0;
}
/* the speed taken for a copy with one packet so far, when the other copy has none either
 * (units per ms; a small cell moves about 0.4) */
var LM_MB_NEW_SPEED = 0.3;
/** the tolerance of two copies a and b of one cell of this radius (see the comment above LM_MB_SPEED_MS)
 * @param {number} radius
 * @param {LmCell | null | undefined} a
 * @param {LmCell | null | undefined} b
 * @returns {number} */
function _lmMbTwinTol(radius: number, a: LmCell | null | undefined, b: LmCell | null | undefined): number {
    var sa = a ? _lmMbSpeed(a) : 0, sb = b ? _lmMbSpeed(b) : 0;
    /* a copy with one packet so far has no speed yet (lmObsVelocity): it may move as fast as the
     * other copy, and at least LM_MB_NEW_SPEED (a cell coming into a second connection's view
     * was 8 or 20 from the matching place and drawn twice, or the copy that left faded over it) */
    var na = !!a && a._lmVX === undefined, nb = !!b && b._lmVX === undefined;
    if (na) sa = Math.max(sa, sb, LM_MB_NEW_SPEED);
    if (nb) sb = Math.max(sb, na ? 0 : sa, LM_MB_NEW_SPEED);
    return Math.max(8, 0.12 * radius) + Math.min(60, (sa + sb) * LM_MB_SPEED_MS);
}
/* the largest tolerance of a cell of this radius and speed against any indexed cell (a new
 * match; the kept link of last frame is tested without a search) */
/** @param {number} radius
 * @param {number} speed
 * @returns {number} */
function _lmMbTwinReach(radius: number, speed: number): number {
    return Math.max(8, 0.12 * radius) + Math.min(60, ((speed || 0) + _lmMbMaxSpeed[0]) * LM_MB_SPEED_MS);
}
/* the speed a search from this copy reaches with: a copy with no speed yet may take the other's */
/** @param {LmCell} c
 * @returns {number} */
function _lmMbReachSpeed(c: LmCell): number {
    /* _lmMbSpeed written out: this one is inlined into the search, its call often was not */
    return c._lmVX === undefined ? _lmMbMaxSpeed[0] : Math.abs(c._lmVX || 0) + Math.abs(c._lmVY || 0);
}
/* Which source draws a matched cell (handoff 2026-11-30 GP-01 / 02 / 07 / 10), set by each hide step
 * (lmMbFrameHide) from facts of this frame, separate from the matching (which copies are one cell)
 * and from what a source may do otherwise (lmSrcContributes: are its cells drawn at all; lmMbCanSteer:
 * the input; the fresh coverage below: may it say a cell is gone):
 * _lmMbSrcQ.low[n] (0: the main connection): its last whole world update is more than LM_SRC_STALE_MS
 * older than the newest one of any contributing source (the same bound that stops a Full Map tile,
 * lmSrcStale: about ten of agar.io's 40 ms ticks, three times the 99th percentile of packet ages in
 * the live capture, so the lag of a source in step is rarely near it). A hysteresis band
 * (_lmMbSrcQ.band): a source behind last frame (_lmMbSrcQ.was) is in step again only once its lag is
 * under LM_SRC_STALE_MS - band, so one hovering at the bound (380 / 420 ms by turns) does not change
 * its rank, and the drawn copy, every frame. Measured against the newest source,
 * not the clock: a busy page that delays every socket at once puts none behind. Such a copy is
 * drawn only where no copy of a source in step is (it hid the fresh copy behind it, the frozen cell
 * drawn for a whole stall of the main socket).
 * _lmMbSrcQ.ctl: the number of the unit you control while it contributes and is not behind (0: P1 or
 * none). Its view is the one the player reacts to: the cells round it come from the same packets as
 * its own cells, before the main connection's and before a copy already drawn. With P1 in control
 * (playing or spectating, also with Full Map: the main socket follows the camera) the main
 * connection is that primary view.
 * One object (no more globals of this classic script's top level): ctl, low, was, band, cov and
 * their two readers rank and inCover (below). */
/** @type {LmMbSrcQ} */
var _lmMbSrcQ: LmMbSrcQ = {
    ctl: 0,
    low: [],
    /* last frame's low (swapped with low by each hide step, nothing allocated) and the band in ms */
    was: [],
    band: 100,
    /* GP-01 / 07: where a source in step says what is there now (the fresh views of the sources not
     * behind, shrunk by LM_MB_MAINVIEW_EDGE as the main view's rule for a tile copy; minX minY maxX
     * maxY each): a copy of a source behind that matches no copy there shows a cell that moved on or
     * is gone (the frozen main copy was drawn next to the tile's live one for a whole stall). Filled
     * once per frame, only while a source is behind; a view that is not fresh says nothing. */
    cov: [],
    /* The hide step's rank of copy c of connection s (0: main) in the order of _lmMbOutranks, m the
     * highest connection number of the frame (4 m + 4 ranks): 0 the controlled unit, 1 the main
     * connection, 1 + s drawn last frame, 1 + m + s the others; behind (low): the same plus 2 m + 2. */
    rank: function (c, s, m) {
        var r = s === 0 ? 1 : s === _lmMbSrcQ.ctl ? 0 : c._lmMbSticky === _lmMbFrame ? 1 + s : 1 + m + s;
        return _lmMbSrcQ.low[s] === true ? r + 2 * m + 2 : r;
    },
    /* is the cell inside such a view (or, mainAll, well inside the fresh main view) */
    inCover: function (cell, mainAll) {
        if (mainAll && _lmMbInMainView(cell)) return true;
        var x = cell.x, y = cell.y, v = _lmMbSrcQ.cov;
        for (var k = 0; k < v.length; k += 4) {
            if (x > v[k] && y > v[k + 1] && x < v[k + 2] && y < v[k + 3]) return true;
        }
        return false;
    }
};
/* Is copy a (connection ca) drawn rather than copy b (connection cb)? Own cells are decided by
 * the caller. A connection in step before one behind (_lmMbSrcQ.low), then the controlled unit
 * (_lmMbSrcQ.ctl), the main connection, the copy drawn last frame (hysteresis), the lower connection
 * number. A total order: of two copies exactly one outranks the other; the hide step's ranks
 * (_lmMbSrcQ.rank) are this order. */
/** @param {LmCell} a
 * @param {number} ca
 * @param {LmCell} b
 * @param {number} cb
 * @returns {boolean} */
function _lmMbOutranks(a: LmCell, ca: number, b: LmCell, cb: number): boolean {
    var la = _lmMbSrcQ.low[ca] === true, lb = _lmMbSrcQ.low[cb] === true;
    if (la !== lb) return lb;
    if (_lmMbSrcQ.ctl && (ca === _lmMbSrcQ.ctl) !== (cb === _lmMbSrcQ.ctl)) return ca === _lmMbSrcQ.ctl;
    if (!ca !== !cb) return !ca;
    var sa = a._lmMbSticky === _lmMbFrame, sb = b._lmMbSticky === _lmMbFrame;
    if (sa !== sb) return sa;
    return ca < cb;
}
/* Squared distance between two copies of one cell, or -1 when they are not copies of one
 * cell. With anyOrder the drawing order (which copy is drawn, hidden copies) is not checked:
 * used for the mutual nearest test. anyOrder 2: is other a verified connection's copy of cell
 * (_lmMbVerifiedNear: cell may be a draw-only cell or a copy that just left; 1.5 times the
 * tolerance). keep: the copy it hid behind last frame (1.5 times the tolerance, so a copy does
 * not flicker in and out at the edge of it). */
var _lmMbPosB = { x: 0, y: 0 };
/** @param {LmCell} cell
 * @param {LmCell | null | undefined} other
 * @param {number | undefined} radius
 * @param {boolean | 2} anyOrder
 * @param {boolean} keep
 * @returns {number} */
function _lmMbTwinDist2(cell: LmCell, other: LmCell | null | undefined, radius: number | undefined, anyOrder: boolean | 2, keep: boolean): number {
    return _lmMbTwinTest(cell, other, anyOrder, keep, radius) ? _lmMbD2[0] : -1;
}
/* The same test for the hide step's searches: true or false, the squared distance of a match in
 * _lmMbD2[0]. A number returned from a call that is not inlined is a new heap number, and so is
 * a radius passed in: the radius is the cell's own (_lmMbCellRadius) unless one is given.
 * _lmMbD2[1]: the squared distance of the copy _lmMbNearest returned last. */
var _lmMbD2 = new Float64Array(2);
/** @param {LmCell} cell
 * @param {LmCell | null | undefined} other
 * @param {boolean | 2} anyOrder
 * @param {boolean} keep
 * @param {number} [radius] the radius of cell (default _lmMbCellRadius(cell))
 * @param {number} [at] alternative comparison time for retained own links only
 * @returns {boolean} */
function _lmMbTwinTest(cell: LmCell, other: LmCell | null | undefined, anyOrder: boolean | 2, keep: boolean, radius?: number, at?: number): boolean {
    /* _cellsIdx -1: dropped from LM.cells without removeCell() (spawn gate, a dead main player
     * with a unit), so it is not drawn: the copies behind it stayed hidden for good */
    if (!other || other === cell || other.removed || other.isFood || other._cellsIdx === -1) return false;
    /* a hidden copy is not drawn, so this one must stay (else the cell is drawn by no connection) */
    if (!anyOrder && other.invisible === true) return false;
    var mine = typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0;
    var theirs = typeof other.spectator === 'number' && other.spectator > 0 ? other.spectator : 0;
    if (theirs === mine) return false; /* same connection: a different cell */
    var otherOwn = theirs ? !!other.isPlayerCellMulti : !!other.isPlayerCell;
    var cellOwn = mine ? !!cell.isPlayerCellMulti : !!cell.isPlayerCell;
    /* A PROVISIONAL or CONFLICTED connection's cells may be mirrored or shifted: matched with
     * nothing, whichever side they are on. A unit's own cell stays drawn there, but stands in
     * for another connection's copy only when both server names are known and the same (at a
     * wrong place it hid unnamed cells of other players). */
    var feedsO = _lmMbFeeds(other), feedsC = _lmMbFeeds(cell);
    if (anyOrder === 2) {
        if (!feedsO) return false;
    } else {
        if ((!feedsO && !otherOwn) || (!feedsC && !cellOwn)) return false;
        if (!feedsO || !feedsC) {
            var nu = _lmMbSrvName(cell);
            if (!nu || nu !== _lmMbSrvName(other)) return false;
        }
    }
    if (otherOwn && cellOwn) return false; /* own cells of two connections: two players */
    if (!anyOrder && !otherOwn && !_lmMbOutranks(other, theirs, cell, mine)) return false; /* this copy is the one drawn */
    /* Every connection gets the same kind, size and name for one cell, but its own colour
     * (see the comment above), so the colour is not compared. The name compared is the
     * server's (_lmSrvName), not the drawn one: own cells show the profile nick, and LM
     * rewrites some nicks on the main connection only. */
    if (!!cell.isVirus !== !!other.isVirus || !!cell.isEjected !== !!other.isEjected) return false;
    if ((otherOwn || cellOwn) && (cell.isVirus || cell.isEjected)) return false;
    var nc = _lmMbSrvName(cell), no = _lmMbSrvName(other);
    if ((nc && no && nc !== no) || _lmMbAccountConflict(cell, other)) return false;
    if (radius === undefined) radius = _lmMbCellRadius(cell);
    var r2 = _lmMbCellRadius(other);
    if (!(Math.abs(radius - r2) <= Math.max(4, 0.1 * Math.max(radius, r2)))) {
        /* A split, a merge or an eat reaches the connections one packet apart: one copy has the
         * new size, the other not yet. When the two packets are at most LM_MB_SIZE_LAG_MS apart,
         * each copy's size before its last packet (startSize) is compared with the other's size:
         * the newer packet changed the size, or the older one did and the newer packet is a tick
         * behind (a cell that grew by an eat on one connection was drawn twice for 1-2 frames);
         * otherwise (or when those sizes differ too) these are two cells. */
        var nw = (cell.updateTime || 0) > (other.updateTime || 0) ? cell : other, ol = nw === cell ? other : cell;
        var rn = nw === cell ? radius : r2, ro = nw === cell ? r2 : radius;
        if (!(Number(nw.updateTime) - (ol.updateTime || 0) <= LM_MB_SIZE_LAG_MS &&
            (_lmMbSizeNear(Number(nw.startSize), ro) || _lmMbSizeNear(Number(ol.startSize), rn)))) return false;
    }
    var a = _lmMbPosAt(cell, at === undefined ? _lmMbBuildT : at, _lmMbPos),
        b = _lmMbPosAt(other, at === undefined ? _lmMbBuildT : at, _lmMbPosB);
    var dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
    if (!Number.isFinite(d2)) return false;
    var tol = _lmMbTwinTol(radius, cell, other) * (keep || anyOrder === 2 ? 1.5 : 1);
    if (!(d2 <= tol * tol)) return false;
    _lmMbD2[0] = d2;
    return true;
}
/*
 * One look for the copies of one cell: a hidden copy and the copy drawn instead of it show
 * the same colour, the one the cell was shown with first (_lmMbLookT: when this copy's colour
 * was first drawn; the older one is kept). Every connection gets its own server colour for
 * one cell, so a cell without a name (colour from the server, not from its name) changed
 * colour whenever another copy came to be drawn. An own cell keeps its profile colour, and its
 * copies take it. Viruses keep their own colour. The colour taken is kept in _lmMbLook: the
 * main connection's next packet keeps it while the server's colour for that cell is the same.
 * Also with "Simplified cell colors" (oneColoredSpectator): that is drawn by the renderers
 * (lmBodyColorOverride), the copies keep their shared colour for when it is turned off.
 * The hide step hides a copy behind a near cell of the same kind and size (a duplicate drawn
 * once is harmless), but a look is kept for good and given to the player's next pieces, so it
 * is shared only between copies proven to be one cell (_lmMbSameCell), and a colour goes from one
 * to the other only when no other copy could be the match as well (_lmMbShareClear).
 */
/** @param {LmCell} hidden
 * @param {LmCell} drawn
 * @returns {void} */
function lmMbShareLook(hidden: LmCell, drawn: LmCell): void {
    if (hidden.removed || drawn.removed || hidden.isVirus || drawn.isVirus || (!hidden.color && !drawn.color)) return;
    /* ejected mass keeps its server colour */
    if (hidden.isEjected || drawn.isEjected) return;
    /* a copy with no colour (no colour reached its connection for that id: its add record was cut
     * or refused, #119; it was drawn grey, a player "anonym #0" with no colour) takes the colour of
     * the copy proven to be the same cell, for the copies only: no look is stored without a server
     * colour, and a server colour that comes later replaces it (_lmMbLook, the parsers). It was
     * passed over here, so a colourless main copy stayed grey while a tile's copy had the colour. */
    if (!hidden.color || !drawn.color) {
        var co = hidden.color ? hidden : drawn, cn = co === hidden ? drawn : hidden;
        if (!_lmMbSameCell(hidden, drawn) || !_lmMbShareClear(hidden, drawn)) return;
        if (!co._lmMbLookT) co._lmMbLookT = _lmMbBuildT || 1;
        cn.color = cn._lmMbLook = co.color;
        cn._lmMbLookT = co._lmMbLookT;
        return;
    }
    var drawnOwn = typeof drawn.spectator === 'number' && drawn.spectator > 0 ? !!drawn.isPlayerCellMulti : !!drawn.isPlayerCell;
    /* Party: skins are found by nick and the main connection's colour (customSkinsMap[nick +
     * colour]), so the main copy keeps its colour there */
    var LMp = typeof window !== 'undefined' ? window.legendmod : null;
    var mainKeeps = !(typeof drawn.spectator === 'number' && drawn.spectator > 0) && !!LMp && LMp.gameMode === ':party';
    /* (#115 PERF-04b C-share: a pair the step leaves as it is either way is passed without the proof) */
    if (!drawnOwn && !mainKeeps && _lmMbShareKept(hidden, drawn, LMp)) return;
    if (!_lmMbSameCell(hidden, drawn)) return;
    var t = _lmMbBuildT || 1;
    if (!hidden._lmMbLookT) hidden._lmMbLookT = t;
    if (!drawn._lmMbLookT) drawn._lmMbLookT = t;
    /* the own cell's profile colour and the Party main colour are set, not compared (a profile
     * colour changed on purpose replaces the older one). The time is stored only when it
     * changes: a time stored again each frame was a new heap number each time. */
    if (drawnOwn || mainKeeps) {
        if (hidden.color !== drawn.color) {
            if (!_lmMbShareClear(hidden, drawn)) return;
            hidden.color = hidden._lmMbLook = drawn.color;
        }
        if (hidden._lmMbLookT !== drawn._lmMbLookT) hidden._lmMbLookT = drawn._lmMbLookT;
        /* CC-17: a profile colour becomes the player's look on the copy's connection (forced,
         * for its other pieces there) only for a copy with the own cell's server name: a nameless
         * enemy stacked on a unit's cell took the profile colour for good. Else this copy only. */
        if (mainKeeps || (hidden._lmSrvName && hidden._lmSrvName === drawn._lmSrvName)) _lmMbLookSet(hidden, true);
        return;
    }
    /* each copy with its player's look on its connection; of the two the first in the one order
     * of looks (_lmMbLookFirst) is given to the other connection's look, so both copies and the
     * player's pieces on both connections end on it (a team look on one connection and a plain
     * one on the other were each set and reset in the same call, and never met).
     * #116 D3: these two stores come before _lmMbShareClear, so a share it refuses is no pair
     * left untouched: each copy has stored its own player's look on its own connection (what its
     * own records keep: it may take that look's older colour); nothing of the other copy's
     * connection goes over (malformed.js section 9). */
    var eh = _lmMbLookSet(hidden, false), ed = _lmMbLookSet(drawn, false);
    if (!eh || !ed) {
        /* no server colour to keep it under: the older colour, for the copies only */
        var o = drawn._lmMbLookT <= hidden._lmMbLookT ? drawn : hidden, n = o === drawn ? hidden : drawn;
        if (n.color !== o.color) {
            if (!_lmMbShareClear(hidden, drawn)) return;
            n.color = n._lmMbLook = o.color;
        }
        if (n._lmMbLookT !== o._lmMbLookT) n._lmMbLookT = o._lmMbLookT;
        /* (FM-C01-A: a copy with its own player's look stores the colour it took now, as its next
         * store would: its split group takes it at once; the copy without one spreads nothing) */
        if (n === hidden ? eh : ed) _lmMbLookSet(n, false);
        return;
    }
    /* (the same colour with another authority: the newer authority goes over too, CC-16) */
    if (eh === ed || (eh.c === ed.c && eh.f === ed.f && eh.r === ed.r)) return;
    /* (FM-C01: the looks of two accounts are two players' looks: neither takes the other's colour;
     * the copies keep theirs, as when the evidence does not tell) */
    if (eh.a && ed.a && eh.a !== ed.a && !eh.f && !ed.f && LMp && LMp.integrity && LMp.serverType === 'agario') return;
    if (!_lmMbShareClear(hidden, drawn)) return;
    var w = _lmMbLookFirst(eh, ed) ? eh : ed, lose = w === eh ? ed : eh, was = lose.c, ev = w.f ? 1 : w.t !== lose.t ? 2 : 3;
    /* a team or profile look goes over with its revision (propagated, not a new one) */
    _lmMbLookAt(lose.k, w.c, w.t, w.f, w.n, w.r);
    /* FM-C01: two looks of the player met and the one giving way had a piece drawn: it recolours
     * its pieces once (an unavoidable late convergence of two looks shown apart, reported; the
     * order of looks never turns it back). A look met in the frame its first piece came (not drawn
     * yet) is no event. */
    if (lose.c === was) return;
    var shown = _lmMbLookShown(lose);
    if (shown && window.lmCounters) window.lmCounters.inc('mbLookConverged');
    /* #116 D3 (developer mode only; the counter above stays the measure): the convergence in the
     * Full Map fault ring, 'look-converged': the source, generation and raw id of the copy whose look
     * gave way; a: 1 when that look had a piece drawn; b: the evidence that decided the order
     * (_lmMbLookFirst: 1 a team or profile colour, 2 the older look, 3 the same age, the lower colour
     * string); c, d: the colour before and after (0xRRGGBB, -1 another form). Rare: only a pair
     * proven one cell (_lmMbSameCell) with no other match (_lmMbShareClear) gets here. */
    if (lmFmDevOn()) {
        var lc = lose === eh ? hidden : drawn;
        lmFmFault('look-converged', typeof lc.spectator === 'number' && lc.spectator > 0 ? lc.spectator : 0, lc._lmGen || 0, lc._lmRawId || 0,
            shown ? 1 : 0, ev, _lmFmRgb(was), _lmFmRgb(lose.c));
    }
}
/* a '#rrggbb' colour as the number 0xRRGGBB for the fault ring (-1: another form) */
/** @param {string} c
 * @returns {number} */
function _lmFmRgb(c: string): number {
    var n = c && c.length === 7 && c.charCodeAt(0) === 35 ? parseInt(c.slice(1), 16) : NaN;
    return n >= 0 ? n : -1;
}
/* #115 PERF-04b C-share (exact reuse, #74): lmMbShareLook leaves a pair of copies of no own cell
 * (not Party's main copy either) as it is when it is not proven one cell (_lmMbSameCell false: no
 * write), and the step after that proof writes nothing when both copies have their colour time
 * (_lmMbLookT) and both looks' stores are known to write nothing (_lmMbLookKnown) with nothing to
 * give over: both looks there and the same colour and authority, or two accounts' looks; else (the
 * copy-only step) the same colour and time. Then the proof is not made: it writes nothing either
 * once both connections' views are read in this hide step (_lmMbViewRead; the first proof of the
 * step on a connection reads its view, as before). Every other pair takes the whole step.
 * (#116 D3: it passes only pairs for which the step returns before _lmMbShareClear, so the share
 * gate there, or any gate in it, needs nothing here: the skip stays exact.) */
/** @param {LmCell} h
 * @param {LmCell} d
 * @param {LmConnection | null} LMp
 * @returns {boolean} the step would write nothing */
function _lmMbShareKept(h: LmCell, d: LmCell, LMp: LmConnection | null): boolean {
    if (!h._lmMbLookT || !d._lmMbLookT || !_lmMbViewRead(h) || !_lmMbViewRead(d)) return false;
    var eh = _lmMbLookKnown(h);
    if (eh === undefined) return false;
    var ed = _lmMbLookKnown(d);
    if (ed === undefined) return false;
    if (!eh || !ed) return h.color === d.color && h._lmMbLookT === d._lmMbLookT;
    return eh === ed || (eh.c === ed.c && eh.f === ed.f && eh.r === ed.r) ||
        (!!eh.a && !!ed.a && eh.a !== ed.a && !eh.f && !ed.f && !!LMp && !!LMp.integrity && LMp.serverType === 'agario');
}
/* the one order of looks (the same as _lmMbLookAt's): set by a team or profile colour (of two,
 * the later revision r: one stale on a third connection went back over the newer one), then the
 * older, then the lower colour string */
/** @param {LmMbLook} a
 * @param {LmMbLook} b
 * @returns {boolean} */
function _lmMbLookFirst(a: LmMbLook, b: LmMbLook): boolean {
    if (a.f !== b.f) return a.f;
    if (a.f && a.r !== b.r) return a.r > b.r;
    if (!a.f && a.t !== b.t) return a.t < b.t;
    return a.c <= b.c;
}
/* CC-17: may one copy give the other its colour for good? Not while another copy of either
 * connection, of another look there, could be the match too (a match by the hide step's test):
 * within the pair's distance plus the position error of two copies of one cell (the static part
 * of _lmMbTwinTol and the copies' known speeds; 10.7 at 90 % in the live capture). Two players of
 * one nick and size overlapping were paired crosswise on a tile's first packet, 12 off, and one
 * took the other's colour for good (also an enemy stacked on a unit's own cell: the profile
 * colour). Two searches of the hide step's index, only when a colour would go over (not each frame). */
/** @param {LmCell} h
 * @param {LmCell} d
 * @returns {boolean} */
function _lmMbShareClear(h: LmCell, d: LmCell): boolean {
    /* #116 D3: no index data is no proof. A colour goes over for good only on this hide step's
     * evidence: h hidden behind d in this step (its twin) and the search index of this step, with
     * cells in it (an empty index passed every pair as clear). The hide step always has both, so
     * its pairs are judged as before; C-share's skip (_lmMbShareKept) passes only pairs that never
     * reach this test. */
    if (h._lmMbTwin !== d || !_lmMbAll.n || _lmMbGridTime !== _lmMbFrame) return false;
    /* (the places as numbers: the search writes the shared position objects) */
    var p = _lmMbPosOf(h, _lmMbPosC), ax = p.x, ay = p.y;
    p = _lmMbPosOf(d, _lmMbPosC);
    var dx = ax - p.x, dy = ay - p.y;
    var reach = Math.sqrt(dx * dx + dy * dy) + Math.max(8, 0.12 * Math.max(_lmMbCellRadius(h), _lmMbCellRadius(d))) +
        Math.min(60, (_lmMbSpeed(h) + _lmMbSpeed(d)) * LM_MB_SPEED_MS);
    if (!Number.isFinite(reach)) return false;
    _lmMbQ[0] = p.x;
    _lmMbQ[1] = p.y;
    _lmMbQ[2] = reach;
    if (_lmMbNearest(_lmMbAll, d, typeof h.spectator === 'number' && h.spectator > 0 ? h.spectator : 0, -1, 2, true, h, h._lmMbLookE)) return false;
    _lmMbQ[0] = ax;
    _lmMbQ[1] = ay;
    return !_lmMbNearest(_lmMbAll, h, typeof d.spectator === 'number' && d.spectator > 0 ? d.spectator : 0, -1, 2, true, d, d._lmMbLookE);
}
/* Account identity is negative evidence only, never a cross-socket cell ID.
 * Official records carry account IDs; zero/omitted values are unknown. The
 * same account can have several pieces, so geometry remains mandatory. */
function _lmMbAccountConflict(a: LmCell, b: LmCell | null | undefined): boolean {
    if (!b || !a.accID || !b.accID || a.accID === b.accID) return false;
    var LM = window.legendmod;
    return !!(LM && LM.integrity && LM.serverType === 'agario');
}
/* Is this pair of copies (matched one to one by place and size) proven to be one cell, so that
 * one may give the other its look for good? No two server names (one may come later), sizes
 * within LM_MB_LOOK_SIZE (not the 10 % or the split / eat lag of the hide step) and both copies
 * inside both connections' fresh server views: a cell in a connection's view is sent to it, so
 * each connection sees one cell there and the one-to-one match is that cell; a copy outside the
 * other connection's view (two enemies at the edge between two tiles' views) may be another
 * player. Also for nameless copies (a nameless player drawn by another tile showed that tile's
 * server colour; the name of a named one may come a few packets later). The kept link of the
 * hide step (1.5 times its tolerance) is no proof either: the test is made again here. */
var LM_MB_LOOK_SIZE = 0.02;
/** @param {LmCell} a
 * @param {LmCell} b
 * @returns {boolean} */
function _lmMbSameCell(a: LmCell, b: LmCell): boolean {
    var na = a._lmSrvName, nb = b._lmSrvName;
    if ((na && nb && na !== nb) || _lmMbAccountConflict(a, b)) return false;
    var ra = _lmMbCellRadius(a), rb = _lmMbCellRadius(b);
    if (!(Math.abs(ra - rb) <= LM_MB_LOOK_SIZE * Math.max(ra, rb))) return false;
    return _lmMbInView(a, a) && _lmMbInView(a, b) && _lmMbInView(b, a) && _lmMbInView(b, b);
}
/* the fresh server view of each connection, shrunk by LM_MB_DRAWONLY_EDGE (4 numbers per number,
 * 0 the main socket; NaN: none), read once per hide step (_lmMbIdViewF) */
/** @type {number[]} */
var _lmMbIdView: number[] = [], _lmMbIdViewF: number[] = ([]), _lmMbIdRect = [0, 0, 0, 0];
/** is cell inside the fresh server view of of's connection
 * @param {LmCell} of
 * @param {LmCell} cell
 * @returns {boolean} */
function _lmMbInView(of: LmCell, cell: LmCell): boolean {
    var s = typeof of.spectator === 'number' && of.spectator > 0 ? of.spectator | 0 : 0, o = 4 * s, v = _lmMbIdView;
    if (_lmMbIdViewF[s] !== _lmMbFrame) {
        _lmMbIdViewF[s] = _lmMbFrame;
        var r = _lmMbConnView(s, _lmMbIdRect);
        v[o] = r ? r[0] + LM_MB_DRAWONLY_EDGE : NaN;
        v[o + 1] = r ? r[1] + LM_MB_DRAWONLY_EDGE : NaN;
        v[o + 2] = r ? r[2] - LM_MB_DRAWONLY_EDGE : NaN;
        v[o + 3] = r ? r[3] - LM_MB_DRAWONLY_EDGE : NaN;
    }
    var x = cell.x, y = cell.y;
    return x > v[o] && y > v[o + 1] && x < v[o + 2] && y < v[o + 3];
}
/** is the view of c's connection read in this hide step (_lmMbInView then writes nothing)
 * @param {LmCell} c
 * @returns {boolean} */
function _lmMbViewRead(c: LmCell): boolean {
    return _lmMbIdViewF[typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator | 0 : 0] === _lmMbFrame;
}
/** connection s's fresh server view (0: the main socket's; minX minY maxX maxY into out), or null
 * @param {number} s
 * @param {number[]} out
 * @returns {number[] | null} */
function _lmMbConnView(s: number, out: number[]): number[] | null {
    var now = Date.now(), LM = window.legendmod;
    if (!s) {
        if (!LM || !Number.isFinite(LM.srvViewMinX) || !Number.isFinite(LM.srvViewMinY) || !Number.isFinite(LM.srvViewMaxX) ||
            !Number.isFinite(LM.srvViewMaxY) || !lmSrcMainFresh(now)) return null;
        out[0] = LM.srvViewMinX;
        out[1] = LM.srvViewMinY;
        out[2] = LM.srvViewMaxX;
        out[3] = LM.srvViewMaxY;
        return out;
    }
    var sps = window.spects;
    for (var i = 0; sps && i < sps.length; i++) if (sps[i] && sps[i].number === s) return _lmMbFreshView(sps[i], now, out);
    return null;
}

window._lmCore_mb_feed_match = true;
