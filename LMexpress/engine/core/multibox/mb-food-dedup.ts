// @ts-check
/* mb-food-dedup.js — Multibox frame hide and multi-connection food deduplication.
 * Extracted from LMexpress/engine/ogario.v4.js (L2889-L5095).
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
    return !(c.spectator > 0) || _lmMbFeed[c.spectator] === true;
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
        if (ownOnly && !(/* i < count: a collected cell */ (_lmMbTmpCells[i]!).spectator > 0 && (_lmMbTmpCells[i]!).isPlayerCellMulti)) continue;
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
            conns[i] = c.spectator > 0 ? c.spectator : 0;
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
            conns[i] = c.spectator > 0 ? c.spectator : 0;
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
        /* an unverified connection's cells are matched with nothing, except a unit's own cells
         * (always drawn: the main connection's copy of one still hides behind it) */
        if (!_lmMbFeeds(c) && !c.isPlayerCellMulti) continue;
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
        _lmMbGC[count - 1] = c.spectator > 0 ? c.spectator : 0;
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
    var mine = cell.spectator > 0 ? cell.spectator : 0;
    var theirs = other.spectator > 0 ? other.spectator : 0;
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
    if (hidden.removed || drawn.removed || hidden.isVirus || drawn.isVirus || !hidden.color || !drawn.color) return;
    /* ejected mass keeps its server colour */
    if (hidden.isEjected || drawn.isEjected || !_lmMbSameCell(hidden, drawn)) return;
    var t = _lmMbBuildT || 1;
    if (!hidden._lmMbLookT) hidden._lmMbLookT = t;
    if (!drawn._lmMbLookT) drawn._lmMbLookT = t;
    var drawnOwn = drawn.spectator > 0 ? !!drawn.isPlayerCellMulti : !!drawn.isPlayerCell;
    /* Party: skins are found by nick and the main connection's colour (customSkinsMap[nick +
     * colour]), so the main copy keeps its colour there */
    var LMp = typeof window !== 'undefined' ? window.legendmod : null;
    var mainKeeps = !(drawn.spectator > 0) && !!LMp && LMp.gameMode === ':party';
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
     * one on the other were each set and reset in the same call, and never met) */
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
    if (!_lmMbShareClear(hidden, drawn)) return;
    var w = _lmMbLookFirst(eh, ed) ? eh : ed;
    /* a team or profile look goes over with its revision (propagated, not a new one) */
    _lmMbLookAt(w === eh ? ed.k : eh.k, w.c, w.t, w.f, w.n, w.r);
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
    if (!_lmMbAll.n) return true;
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
    if (_lmMbNearest(_lmMbAll, d, h.spectator > 0 ? h.spectator : 0, -1, 2, true, h, h._lmMbLookE)) return false;
    _lmMbQ[0] = ax;
    _lmMbQ[1] = ay;
    return !_lmMbNearest(_lmMbAll, h, d.spectator > 0 ? d.spectator : 0, -1, 2, true, d, d._lmMbLookE);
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
    var s = of.spectator > 0 ? of.spectator | 0 : 0, o = 4 * s, v = _lmMbIdView;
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
/*
 * The shared colour of a player per connection: a connection gives all cells of one player
 * the same server colour (and agar.io sends it once, with the cell's first packet; live: no
 * colour change for any cell), but each connection another one. Each piece's colour is decided
 * here once for the player (lmMbLookPut: both parsers, every record with a colour), so its other
 * pieces on that connection (split pieces made later, also those no other connection sees) take
 * the colour its first pieces were shown with, not the team / nick / raw colour of that moment;
 * once a copy is matched (lmMbShareLook) the player's look on that connection is the older one.
 * Keyed by connection, exact server colour (_lmServerColor: 0.9 makes two RGB values one) and
 * server name (two players of one name have other colours); bounded, and emptied with the world
 * (lmObsResetAll). An entry: c the colour, t when it was first shown, f set by a profile or team
 * colour (only another such one replaces it), l its live pieces (each with _lmMbLookE: the
 * entry), so a look that changes reaches the pieces that have it (_lmMbLookSpread), no others.
 */
/** @type {Map<string, LmMbLookRec>} */
var _lmMbLooks: Map<string, LmMbLookRec> = new Map();
var LM_MB_LOOKS_MAX = 4096;
/** a look's key (null: no server colour)
 * @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string | null | undefined} name
 * @returns {string | null} */
function _lmMbLookKey(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string | null | undefined): string | null {
    return raw ? src + '.' + (gen || 0) + '|' + raw + '|' + (name || '') : null;
}
/* An entry still in the map under its key has ep === _lmMbLooksEp: one taken out here gets 0, and
 * all of them a new number when the map is emptied or another script took keys out (spect.js
 * _lmDropLooks; its size is then not the one left here, _lmMbLooksN), so an unchanged look is
 * passed over without a map read. */
var _lmMbLooksEp = 1, _lmMbLooksN = 0;
/* room for one more key: at the cap only the oldest goes (clear() also dropped every live
 * player's look). One key map for the looks, raw colours, nicks and split groups of every
 * connection: a look with a live piece (a player in the world whose copies are not stored each
 * frame) goes to the young end instead, as a read does, and the next oldest goes; at most
 * 8 of them per key (bounded work). A live look is never dropped (CC-14: its pieces kept the
 * dropped entry and the player's next piece got a new one, a second colour): with only live looks
 * at the old end the map grows past the cap, up to LM_MB_LOOKS_OVER more keys; at that bound no
 * key is added (false: the caller stores nothing, a new piece keeps the parser's colour). */
var LM_MB_LOOKS_OVER = 512;
/** @param {LmMbLookRec} [keep] directory currently being populated
 * @returns {boolean} */
function _lmMbLookRoom(keep?: LmMbLookRec): boolean {
    /* (past the cap each new key takes out up to 8 old ones: back under it soon) */
    for (var i = 0; i < 8 && _lmMbLooks.size >= LM_MB_LOOKS_MAX; i++) {
        var old = _lmMbLooks.keys().next().value, oe = _lmMbLooks.get(old);
        if (oe && (oe === keep || (oe.l && _lmMbLookLive(oe)) ||
            ('g' in oe && oe.g && oe.g.some(function (ge) { return _lmMbLooks.get(ge.k) === ge && _lmMbLookLive(ge); })))) {
            _lmMbLooks.delete(old);
            _lmMbLooks.set(old, oe);
            continue;
        }
        /* a look without a live piece, a raw colour, nick or stale group record */
        if (oe) {
            oe.ep = 0;
            if (oe.l) oe.l = null;
        }
        _lmMbLooks.delete(old);
    }
    return _lmMbLooks.size < LM_MB_LOOKS_MAX + LM_MB_LOOKS_OVER;
}
/* The look under key k given colour (first shown at t; force: a profile or team colour). Of two
 * looks for one player the one set by a profile or team colour wins, then the older one, then (the
 * same age: copies made between two frames) the lower colour string. One order for all looks, so
 * a look only ever goes down it: the same result in any order of the stores, and no look turns
 * back (the last one stored was kept, so a new split piece took whichever copy was stored last:
 * a third colour). A team or profile colour has a revision (r, _lmMbLookRev): one set here
 * (rev 0) is the latest and replaces any look; one given over from another connection's look
 * (lmMbShareLook: rev, its revision) replaces only an older revision, so a stale one coming back
 * from a third connection does not undo a newer one (CC-16). null: no room (_lmMbLookRoom). */
var _lmMbLookRev = 0;
/** the look under key k (see the comment above _lmMbLookRev)
 * @param {string} k
 * @param {string} colour
 * @param {number} t
 * @param {boolean} force
 * @param {string} [name]
 * @param {number} [rev]
 * @param {LmMbLookRec} [keep]
 * @returns {LmMbLook | null} */
function _lmMbLookAt(k: string, colour: string, t: number, force: boolean, name?: string, rev?: number, keep?: LmMbLookRec): LmMbLook | null {
    var e = /* a look's key */ ((_lmMbLooks.get(k)) as LmMbLook | undefined), changed = false;
    /* stored again: to the young end */
    if (e) _lmMbLooks.delete(k);
    else if (!_lmMbLookRoom(keep)) return null;
    /* k: its key (the share step gives one connection's look to the other's), n: the player's
     * server name ('' none); ks, kg, kr, kn: the parts lmMbLookPut made k of for a named record
     * (ks -1: none), nk: the nick key of those parts (lmMbNickOwns). A known piece's next record
     * reuses both strings: a key string made again is hashed again by every map call. */
    if (!e) e = { c: colour, t: t, ep: 0, f: !!force, r: force ? rev || ++_lmMbLookRev : 0, l: null, ln: 8, k: k, n: name || '', ks: -1, kg: 0, kr: '', kn: '', nk: '' };
    else if (e.c !== colour) {
        if (force ? !rev || !e.f || rev > e.r || (rev === e.r && colour < e.c) : !e.f && (t < e.t || (t === e.t && colour < e.c))) {
            e.c = colour;
            e.t = t;
            e.f = !!force;
            e.r = force ? rev || ++_lmMbLookRev : 0;
            changed = true;
        }
    } else {
        /* the same colour: set by a team or profile colour now (CC-15), or a newer revision of it */
        if (force && !e.f) {
            e.f = true;
            e.r = rev || ++_lmMbLookRev;
        } else if (force && /* undefined > r is false */ ((rev) as number) > e.r) e.r = /* (above r) */ (rev!);
        if (t < e.t) e.t = t;
    }
    _lmMbLooks.set(k, e);
    e.ep = _lmMbLooksEp;
    _lmMbLooksN = _lmMbLooks.size;
    if (changed) _lmMbLookSpread(e);
    return e;
}
/* a look that changed: the live pieces that have it take it (its own list, no search) */
/** @param {LmMbLook} e
 * @returns {void} */
function _lmMbLookSpread(e: LmMbLook): void {
    var l = e.l;
    for (var i = 0; l && i < l.length; i++) {
        var x = l[i];
        if (x._lmMbLookE === e && !x.removed) lmMbApplyLook(x, e);
    }
}
/* A piece is on the list of its look once, at _lmMbLookI: it leaves it when it takes another look
 * or is removed (removeCell, lmMbLookLeave), so a list holds no gone piece and no piece twice (a
 * pooled cell made again joined a second time). A flush drops cells without removeCell: those
 * (no longer in LM.indexedCells) are dropped when the list has doubled (bounded, no work per
 * frame). */
/** @param {LmMbLook} e
 * @param {LmCell} cell
 * @returns {void} */
function _lmMbJoin(e: LmMbLook, cell: LmCell): void {
    var l = e.l || (e.l = []);
    if (l.length >= e.ln) {
        var LMp = window.legendmod, ic = LMp ? LMp.indexedCells : null, j = 0;
        for (var i = 0; i < l.length; i++) {
            var x = l[i];
            if (x._lmMbLookE !== e || x.removed || (ic && ic[x.id] !== x)) {
                if (x._lmMbLookE === e) x._lmMbLookE = null;
                continue;
            }
            x._lmMbLookI = j;
            l[j++] = x;
        }
        l.length = j;
        e.ln = Math.max(8, 2 * j);
    }
    cell._lmMbLookI = l.length;
    l.push(cell);
}
/** a piece leaves its look's list (removeCell, another look)
 * @param {LmCell} cell
 * @returns {void} */
function lmMbLookLeave(cell: LmCell): void {
    var e = cell._lmMbLookE, l = e ? e.l : null, i = cell._lmMbLookI!;
    cell._lmMbLookE = null;
    if (!l || l[i] !== cell) return;
    var last = l.pop()!;
    if (last !== cell) {
        l[i] = last;
        last._lmMbLookI = i;
    }
}
/* ClearOwned leaves the cell in the world. Remove only the local appearance
 * override; normal removal/death fades still draw their existing skin. */
function lmMbReleaseOwnLook(cell: LmCell): void {
    if (cell._lmProfileSkin) cell.skin = cell._lmSrvSkin !== undefined ? cell._lmSrvSkin : null;
    cell._lmProfileSkin = false;
    if (cell._lmSrvName !== undefined) cell.targetNick = cell._lmSrvName || '';
    if (cell._lmRawColor) cell.color = cell._lmRawColor;
}
/* One place sets a piece's look: its colour, the look it keeps (_lmMbLook) and the look's age
 * together (the main parser set the look and its age without the colour: drawn in one colour,
 * kept as another). Never on a pellet, virus, ejected mass or an own cell (its profile colour).
 * The renderers compare the colour string with the one they cached, so nothing else is reset. */
/** @param {LmCell | null | undefined} cell
 * @param {LmMbLook | null | undefined} e
 * @returns {boolean} false: not set */
function lmMbApplyLook(cell: LmCell | null | undefined, e: LmMbLook | null | undefined): boolean {
    if (!cell || !e || !e.c || cell.removed || cell.isFood || cell.isVirus || cell.isEjected || cell.isPlayerCell || cell.isPlayerCellMulti) return false;
    if (cell.color !== e.c) cell.color = e.c;
    if (cell._lmMbLook !== e.c) cell._lmMbLook = e.c;
    if (cell._lmMbLookT !== e.t) cell._lmMbLookT = e.t;
    if (cell._lmMbLookE !== e) {
        if (cell._lmMbLookE) lmMbLookLeave(cell);
        cell._lmMbLookE = e;
        _lmMbJoin(e, cell);
    }
    return true;
}
/* The look of a copy matched in the hide step (each frame; force: see lmMbShareLook). Returns the
 * player's look on the copy's connection, which the copy now has. */
/** @param {LmCell} c
 * @param {boolean} force
 * @returns {LmMbLook | null} */
function _lmMbLookSet(c: LmCell, force: boolean): LmMbLook | null {
    if (_lmMbLooks.size !== _lmMbLooksN) {
        _lmMbLooksEp++;
        _lmMbLooksN = _lmMbLooks.size;
    }
    /* stored already under this key with this colour and time, and still there (no key string
     * each frame; no map read while its entry is known to be there). The key's server colour and
     * name are part of it, as the name can come later; a look dropped at the cap or with the world
     * is stored again. Its connection and socket are part of it, and a store set by a team or
     * profile colour (force) passes only a look set by one (CC-15: it stayed a plain look). The
     * player is the one the parsers take (lmMbLookName, CC-12): a nameless piece that took its
     * named player's look keeps it (it was moved to the nameless look of its colour, and left its
     * player's next colour). The piece still has that look (FM-C01-A: one it left or was moved
     * from, or an older caller's bare nameless look, is not passed). */
    var raw = c._lmServerColor || c._lmRawColor, src = c.spectator > 0 ? c.spectator : 0, gen = c._lmGen;
    var nm = lmMbLookName(c, src, gen, raw), se = c._lmMbLookSE;
    if (c._lmMbLookSC === c.color && c._lmMbLookST === c._lmMbLookT && c._lmMbLookSR === raw &&
        c._lmMbLookSN === nm && c._lmMbLookSS === src && c._lmMbLookSG === gen && se && se === c._lmMbLookE && (!force || se.f)) {
        if (se.ep === _lmMbLooksEp) return se;
        if (_lmMbLooks.get(c._lmMbLookSK!) === se) {
            se.ep = _lmMbLooksEp;
            return se;
        }
    }
    /* the key string of the last store, while its parts are the same (two pieces of one player
     * on one connection store their looks in turn, each frame) */
    var k = c._lmMbLookSK !== undefined && c._lmMbLookSS === src && c._lmMbLookSG === gen && c._lmMbLookSR === raw &&
        c._lmMbLookSN === nm ? c._lmMbLookSK : _lmMbLookKey(src, gen, raw, nm);
    /* a nameless piece: the look of its split group (lmMbLookPut), not of every nameless piece of
     * that server colour. FM-C01-A: with no live split group of this connection, socket and
     * server colour (none given or refused, the registry emptied, another colour or socket) it
     * has no look here, not the bare nameless one: that joined unrelated nameless players of one
     * server colour. The piece leaves the look it no longer belongs to; its copies share their
     * colour only (lmMbShareLook's copy-only step) until a record gives it a group. (k is the
     * last store's key: the group's own key while it is the same group.) */
    if (k && !nm) {
        var grp = c._lmMbLookE, gk = grp ? grp.k : '';
        if (k !== gk && k.indexOf('\u0001') >= 0) k = _lmMbLookKey(src, gen, raw, nm);
        if (grp && gk && k && (k === gk ? k.indexOf('\u0001') >= 0 : gk.lastIndexOf(k + '\u0001', 0) === 0) && _lmMbLooks.get(gk) === grp) k = gk;
        else {
            if (grp) lmMbLookLeave(c);
            k = null;
        }
    }
    c._lmMbLookSR = raw;
    c._lmMbLookSN = nm;
    c._lmMbLookSS = src;
    c._lmMbLookSG = gen;
    c._lmMbLookSE = null;
    c._lmMbLookSK = k;
    if (!k) return null;
    var e = _lmMbLookAt(k, c.color, c._lmMbLookT!, force, nm);
    if (!e) return null;
    /* (a named look's key parts, as lmMbLookPut notes them: lmMbLookName reads them) */
    if (nm && e.ks === -1 && e.k === k) {
        e.ks = src;
        e.kg = gen;
        e.kr = raw!;
        e.kn = nm;
    }
    /* the player's look there is older or set by a profile or team colour: this copy takes it */
    if (e.c !== c.color) lmMbApplyLook(c, e);
    else if (c._lmMbLookE !== e) {
        if (c._lmMbLookE) lmMbLookLeave(c);
        c._lmMbLookE = e;
        _lmMbJoin(e, c);
    }
    c._lmMbLookSC = c.color;
    c._lmMbLookST = c._lmMbLookT;
    c._lmMbLookSE = e;
    return e;
}
/* The player a piece's look is kept under, for both parsers and the share step (CC-12): its server
 * name, else the named player whose look it was given (a nameless split piece: lmMbRawName,
 * lmMbRawNote) while that look is still the one of this connection (src), socket (gen) and exact
 * server colour (raw) and still in the registry; '' none. Never written to _lmSrvName (the
 * server's name only). A record with another server colour or another name ends it. */
/** @param {LmCell} c
 * @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @returns {string} */
function lmMbLookName(c: LmCell, src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined): string {
    if (c._lmSrvName) return c._lmSrvName;
    var e = c._lmMbLookE;
    if (!e || !e.n || !raw || e.ks !== src || e.kg !== gen || e.kr !== raw || e.kn !== e.n) return '';
    return e.ep === _lmMbLooksEp || _lmMbLooks.get(e.k) === e ? e.n : '';
}
/* the shared colour ({c: colour, t: when it was first shown}) of a cell made with this server
 * colour and name on this connection (number and socket generation), or null. A look read
 * goes to the young end too (only when a cell is made): a player still seen keeps it. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string | null | undefined} name
 * @returns {LmMbLook | null} */
function lmMbLookOf(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string | null | undefined): LmMbLook | null {
    var k = _lmMbLookKey(src, gen, raw, name);
    var e = k ? /* a look's key */ ((_lmMbLooks.get(k)) as LmMbLook | undefined) : undefined;
    if (!e) return null;
    _lmMbLooks.delete(/* e found: k is set */ (k!));
    _lmMbLooks.set((k!), e);
    return e;
}
/* The look of a player cell's record with a colour, for both parsers (updateCells, spect.js): the
 * player's look on this connection when it has one, else the colour the parser chose (team, nick
 * or server colour), which becomes it. auth: a team colour sent over the relay, which replaces
 * the player's look and reaches its live pieces. raw is the exact server colour. A nameless
 * record (cell: its cell when known; px, py, pr: its place and size) has the look of its split
 * group (_lmMbGroupKey): nameless players of one exact colour on one connection shared one look,
 * so one's copy matched on another connection recoloured the other, thousands of units away. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string} name the server name ('' none)
 * @param {string | null | undefined} colour
 * @param {boolean} auth
 * @param {LmCell | null | undefined} cell
 * @param {number} px (undefined: an older caller, no group)
 * @param {number} py
 * @param {number} pr
 * @returns {LmMbLook | null} */
function lmMbLookPut(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string, colour: string | null | undefined, auth: boolean, cell: LmCell | null | undefined, px: number, py: number, pr: number): LmMbLook | null {
    if (!raw || !colour) return null;
    if (_lmMbLooks.size !== _lmMbLooksN) {
        _lmMbLooksEp++;
        _lmMbLooksN = _lmMbLooks.size;
    }
    var LMp = typeof window !== 'undefined' ? window.legendmod : null;
    /* a named record of a known piece: the key string of its look when that look was stored
     * under these same parts (the same string, no new one) */
    var ce = name && cell ? cell._lmMbLookE : null;
    var k = ce && ce.ks === src && ce.kg === gen && ce.kr === raw && ce.kn === name ? ce.k : _lmMbLookKey(src, gen, raw, name), b = null;
    /* (lmMbRawName's verdict for this record: a named player and a nameless group both near it) */
    var amb = _lmMbRawAmb;
    _lmMbRawAmb = false;
    if (!name && px !== undefined) {
        k = _lmMbGroupKey(k!, cell, px, py, pr, amb);
        b = _lmMbNewGroup;
        _lmMbNewGroup = null;
        if (!k) return null;
    }
    var e = _lmMbLookAt(k!, colour, (LMp && LMp.time) || 1, !!auth, name, undefined, b || undefined);
    if (!e) return null;
    if (b) _lmMbGroupAdd(b, e);
    /* (named: k is the key of these parts, e the entry under it; its parts never change) */
    else if (name && e.ks === -1 && e.k === k) {
        e.ks = src;
        e.kg = gen;
        e.kr = raw;
        e.kn = name;
    }
    return e;
}
/* Where a split piece of a player can be when it is first sent: near one of its live pieces (its
 * place or its last server place), within twice both radii and LM_MB_SPLIT_NEAR */
var LM_MB_SPLIT_NEAR = 200;
/** the squared distance to the nearest of e's live pieces the place can be split from (-1: none)
 * @param {LmMbLook | null | undefined} e
 * @param {number} px
 * @param {number} py
 * @param {number} pr
 * @param {LmCell | null | undefined} not
 * @returns {number} */
function _lmMbNearPiece(e: LmMbLook | null | undefined, px: number, py: number, pr: number, not: LmCell | null | undefined): number {
    var l = e ? e.l : null, best = null, bd = Infinity;
    for (var i = 0; l && i < l.length; i++) {
        var x = l[i];
        if (x === not || x._lmMbLookE !== e || x.removed) continue;
        var cx = Number.isFinite(x.targetX) ? x.targetX : x.x, cy = Number.isFinite(x.targetY) ? x.targetY : x.y;
        var dx = cx - px, dy = cy - py, d2 = dx * dx + dy * dy, reach = 2 * (_lmMbCellRadius(x) + (pr > 0 ? pr : 0)) + LM_MB_SPLIT_NEAR;
        if (d2 <= reach * reach && d2 < bd) { bd = d2; best = x; }
    }
    return best ? bd : -1;
}
/* The split groups of the nameless pieces of one server colour on one connection (key k0 + '\u0002':
 * their looks, g; new group numbers, id): a nameless piece belongs to the group of its cell, else of
 * the nearest live piece it can be split from, else to a new group (_lmMbNewGroup: its bucket, the
 * look is added once made). Only when a nameless record comes with a colour, over that colour's
 * nameless pieces on that connection. A piece in reach of two groups (or of a group and a named
 * player of that colour: amb) is not told apart by its place (CC-13: the nearest, or on a tie the
 * first listed, took its colour for good): it gets a group of its own, in the colour the parser
 * gave (its server colour), until a name, a relay colour or a proven copy decides. A known piece
 * keeps its group as it moves. null: no room for the groups (_lmMbLookRoom). */
/** @type {LmMbLookGroups | null} */
var _lmMbNewGroup: LmMbLookGroups | null = null;
var _lmMbGroupSerial = 0;
/** @param {string} k0
 * @param {LmCell | null | undefined} cell
 * @param {number} px
 * @param {number} py
 * @param {number} pr
 * @param {boolean} amb
 * @returns {string | null} */
function _lmMbGroupKey(k0: string, cell: LmCell | null | undefined, px: number, py: number, pr: number, amb: boolean): string | null {
    var p = k0 + '\u0001', ce = cell ? cell._lmMbLookE : null;
    if (ce && ce.k && ce.k.lastIndexOf(p, 0) === 0 && _lmMbLooks.get(ce.k) === ce) return ce.k;
    var bk = k0 + '\u0002', b = /* a groups key */ ((_lmMbLookUse(bk)) as LmMbLookGroups | undefined);
    if (!b) {
        if (!_lmMbLookRoom()) return null;
        _lmMbLooks.set(bk, b = { g: [], id: 0, ep: 0 });
    }
    var best = null, n = 0;
    for (var i = 0; !amb && i < b.g.length; i++) {
        var ge = b.g[i];
        if (_lmMbLooks.get(ge.k) !== ge || _lmMbNearPiece(ge, px, py, pr, cell) < 0) continue;
        best = ge;
        n++;
    }
    if (n === 1) return /* n 1: one group found */ (best!).k;
    _lmMbNewGroup = b;
    /* Keep the bucket shape, while assigning a runtime-unique serial so a recreated directory never collides with a surviving live group key. */
    b.id = ++_lmMbGroupSerial;
    return p + b.id;
}
/** a split group look listed under its groups record (the dead ones dropped at each power of two from 16)
 * @param {LmMbLookGroups} b
 * @param {LmMbLook} e
 * @returns {void} */
function _lmMbGroupAdd(b: LmMbLookGroups, e: LmMbLook): void {
    var g = b.g;
    if (g.length >= 16 && (g.length & (g.length - 1)) === 0) {
        var j = 0;
        for (var i = 0; i < g.length; i++) if (_lmMbLooks.get(g[i].k) === g[i] && _lmMbLookLive(g[i])) g[j++] = g[i];
        g.length = j;
    }
    if (g.indexOf(e) < 0) g.push(e);
}
/* A key read: to the young end of the cap's order (the raw-colour and nick keys were never
 * stored again, so the cap dropped them first) */
/** @param {string} k
 * @returns {LmMbLookRec | undefined} */
function _lmMbLookUse(k: string): LmMbLookRec | undefined {
    var a = _lmMbLooks.get(k);
    if (a !== undefined) {
        _lmMbLooks.delete(k);
        _lmMbLooks.set(k, a);
    }
    return a;
}
/* A connection's socket generation ended (the main socket's number changed): its looks, raw
 * colours and nicks go, and the looks let go of their pieces (with Full Map on, the main flush
 * keeps the looks of the other connections, and the old main ones stayed until the cap). Once
 * per generation. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @returns {void} */
function lmMbLooksDropSrc(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined): void {
    var p = src + '.' + (gen || 0), n = p.length;
    _lmMbLooks.forEach(function (v, k) {
        var ch = k.charAt(n);
        if (k.lastIndexOf(p, 0) === 0 && (ch === '|' || ch === '#')) {
            if (v.l) v.l = null;
            v.ep = 0;
            _lmMbLooks.delete(k);
        }
    });
}
/* A record without a name on one connection, by its exact server colour: the one named player of
 * that colour there (key without a name part: one '|'), '' when none is known or it cannot be
 * told (n null). A private server or Expanding Land sends split pieces without their name; agar.io
 * mostly with it, but a piece can come nameless and get its name a few packets later (live Full
 * Map capture), so there too a nameless piece takes the one named player of its colour; one that
 * cannot be told keeps its own until its name comes. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string} raw
 * @returns {string} */
function _lmMbRawKey(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string): string {
    return src + '.' + (gen || 0) + '|' + raw;
}
/* (px, py, pr: the nameless record's place and size; a piece not near a live piece of that player
 * is not a split piece of it: a nameless player of the same exact colour that came later took
 * the noted player's colour, its team colour too). Near a live nameless piece of that colour as well
 * (CC-13): which of the two it was split from is not known, so neither (_lmMbRawAmb: the record's
 * lmMbLookPut gives it a group of its own, not the nameless one near it). */
var _lmMbRawAmb = false;
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {number} px (undefined: an older caller, not by place)
 * @param {number} py
 * @param {number} pr
 * @returns {string} */
function lmMbRawName(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, px: number, py: number, pr: number): string {
    _lmMbRawAmb = false;
    var a = raw ? /* a raw colour key */ ((_lmMbLookUse(_lmMbRawKey(src, gen, raw))) as LmMbRawRec | undefined) : undefined;
    if (!a || !a.n) return '';
    if (px === undefined) return a.n;
    if (_lmMbNearPiece(/* a look's key */ ((_lmMbLooks.get(/* raw is set (a found) */ (_lmMbLookKey(src, gen, raw, a.n)!))) as LmMbLook | undefined), px, py, pr, null) < 0) return '';
    var g = _lmMbGroupsOf(src, gen, raw), amb = _lmMbNearPiece(/* a look's key */ ((_lmMbLooks.get(/* raw is set */ (_lmMbLookKey(src, gen, raw, '')!))) as LmMbLook | undefined), px, py, pr, null) >= 0;
    for (var i = 0; !amb && g && i < g.length; i++) amb = _lmMbLooks.get(g[i].k) === g[i] && _lmMbNearPiece(g[i], px, py, pr, null) >= 0;
    if (!amb) return a.n;
    _lmMbRawAmb = true;
    return '';
}
/* the nameless split groups of one server colour on one connection (live ones) */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @returns {LmMbLook[] | null} */
function _lmMbGroupsOf(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined): LmMbLook[] | null {
    var b = /* a groups key */ ((_lmMbLooks.get(_lmMbLookKey(src, gen, raw, '') + '\u0002')) as LmMbLookGroups | undefined);
    return b ? b.g : null;
}
/* A named record's player noted for its server colour (e: its look; px, py, pr: the record's
 * place and size); another name with that colour: no nameless piece of it can be told apart (n
 * null). before: split pieces come without the name (private server, Expanding Land): the
 * nameless split groups that came first near this piece take the player's look once it is known.
 * Else (agar.io) a nameless player of that colour may be there (live nameless pieces): no
 * nameless piece can be told apart either. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string} name
 * @param {LmMbLook | null} e
 * @param {boolean} before
 * @param {number} px (undefined: an older caller, every group)
 * @param {number} py
 * @param {number} pr
 * @returns {void} */
function lmMbRawNote(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string, e: LmMbLook | null, before: boolean, px: number, py: number, pr: number): void {
    if (!raw || !name) return;
    var k = _lmMbRawKey(src, gen, raw), a = /** @type {LmMbRawRec | undefined} a raw colour key */ ((_lmMbLookUse(k)) as LmMbRawRec | undefined);
    if (a) {
        if (a.n !== null && a.n !== name) a.n = null;
        return;
    }
    var e0 = e ? /** @type {LmMbLook | undefined} a look's key */ ((_lmMbLooks.get(/** @type {string} raw is set */ ((_lmMbLookKey(src, gen, raw, '')) as string))) as LmMbLook | undefined) : undefined, g = e ? _lmMbGroupsOf(src, gen, raw) : null, live = false, i;
    if (e0 === e) e0 = undefined;
    if (e0 && _lmMbLookLive(e0)) live = true;
    for (i = 0; !live && g && i < g.length; i++) if (g[i] !== e && _lmMbLooks.get(g[i].k) === g[i] && _lmMbLookLive(g[i])) live = true;
    if (!_lmMbLookRoom()) return;
    _lmMbLooks.set(k, { n: before || !live ? name : null, ep: 0 });
    if (!before) return;
    _lmMbMoveNameless(e0, e);
    /* the one split group near this piece; two or more near it (CC-13): one may be another
     * nameless player of this colour, none is moved */
    var one = null;
    for (i = 0; g && i < g.length; i++) {
        if (g[i] === e || _lmMbLooks.get(g[i].k) !== g[i]) continue;
        if (px === undefined) _lmMbMoveNameless(g[i], e);
        else if (_lmMbNearPiece(g[i], px, py, pr, null) >= 0) {
            if (one) return;
            one = g[i];
        }
    }
    if (one) _lmMbMoveNameless(one, e);
}
/** the live nameless pieces of look e0 take look e
 * @param {LmMbLook | null | undefined} e0
 * @param {LmMbLook | null} e
 * @returns {void} */
function _lmMbMoveNameless(e0: LmMbLook | null | undefined, e: LmMbLook | null): void {
    var l = e0 ? e0.l : null;
    for (var i = l ? l.length - 1 : -1; i >= 0; i--) {
        var x = /* i >= 0: l is set */ (l!)[i];
        if (x && x._lmMbLookE === e0 && !x.removed && !x._lmSrvName) lmMbApplyLook(x, e);
    }
}
/* Is the player of this exact server colour the one a nick's colour (team or nick colour) belongs
 * to on this connection? The nick's player (key src.gen#name: its server colour) is the first one
 * seen, while one of its pieces lives (in the world: a flush drops cells without marking them);
 * then the next one. Different players share nicks: the nick colour was per nick, so a second
 * player of that nick at the same time, and its nameless pieces, took the first one's colour. */
/* (cell: the record's known piece, optional: the nick key kept on its look when the look's parts
 * are these, lmMbLookPut) */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string} name
 * @param {LmCell | null} [cell]
 * @returns {boolean} */
function lmMbNickOwns(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string, cell?: LmCell | null): boolean {
    if (!raw || !name) return true;
    var ce = cell ? cell._lmMbLookE : null, same = !!ce && ce.ks === src && ce.kg === gen && ce.kn === name;
    var k = same && ce!.nk ? ce!.nk : src + '.' + (gen || 0) + '#' + name, a;
    if (same) ce!.nk = k;
    a = /* a nick key */ ((_lmMbLookUse(k)) as LmMbNickRec | undefined);
    if (!a) {
        if (_lmMbLookRoom()) _lmMbLooks.set(k, { r: raw, ep: 0 });
        return true;
    }
    if (a.r === raw) return true;
    var e = /* a look's key */ ((_lmMbLooks.get(/* a.r is a server colour */ (_lmMbLookKey(src, gen, a.r, name)!))) as LmMbLook | undefined);
    if (e && _lmMbLookLive(e)) return false;
    a.r = raw;
    return true;
}
/** has the look a live piece (in the world)
 * @param {LmMbLook} e
 * @returns {boolean} */
function _lmMbLookLive(e: LmMbLook): boolean {
    var l = e.l, LMp = window.legendmod, ic = LMp ? LMp.indexedCells : null;
    for (var i = 0; l && i < l.length; i++) {
        var x = l[i];
        if (x._lmMbLookE === e && !x.removed && (!ic || ic[x.id] === x)) return true;
    }
    return false;
}
/* A teammate's relay colour changed (the main parser compares the team colours per packet): its
 * live pieces on every connection take it, once (their looks, so their nameless pieces too); not
 * another player of that nick (lmMbNickOwns). */
/** @param {ArrayLike<LmCell> | null | undefined} cells LM.cells
 * @param {string} nick
 * @param {string} colour
 * @returns {void} */
function lmMbTeamRecolour(cells: ArrayLike<LmCell> | null | undefined, nick: string, colour: string): void {
    for (var i = 0; cells && i < cells.length; i++) {
        var c = cells[i], e = c ? c._lmMbLookE : null;
        if (!e || c._lmSrvName !== nick || e.c === colour || c.removed) continue;
        var o = /* a nick key */ ((_lmMbLooks.get((c.spectator > 0 ? c.spectator : 0) + '.' + (c._lmGen || 0) + '#' + nick)) as LmMbNickRec | undefined);
        if (o && o.r !== (c._lmServerColor || c._lmRawColor)) continue;
        e.c = colour;
        e.f = true;
        /* the latest relay colour: a new revision (_lmMbLookAt) */
        e.r = ++_lmMbLookRev;
        _lmMbLookSpread(e);
    }
}
/** the look registry emptied (lmObsResetAll)
 * @returns {void} */
function lmMbLooksReset(): void {
    _lmMbLooks.clear();
    _lmMbLooksEp++;
    _lmMbLooksN = 0;
}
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
/* (skip, skipE: a copy and a look that are no match, _lmMbShareClear) */
/** @param {LmMbIndex} idx
 * @param {LmCell} cell
 * @param {number} conn a connection number, or -1: any
 * @param {number} notConn with conn -1: not this connection (-1: none)
 * @param {boolean | 2} anyOrder
 * @param {boolean} asOther the copies found are tested against cell (cell the other copy)
 * @param {LmCell} [skip]
 * @param {LmMbLook | null} [skipE]
 * @returns {LmCell | null} */
function _lmMbNearest(idx: LmMbIndex, cell: LmCell, conn: number, notConn: number, anyOrder: boolean | 2, asOther: boolean, skip?: LmCell, skipE?: LmMbLook | null): LmCell | null {
    var n = idx.n, px = _lmMbQ[0], py = _lmMbQ[1], reach = _lmMbQ[2];
    _lmMbAmbig = false;
    if (!n) return null;
    /* an index kept from an earlier frame: its stored positions are up to _lmMbDrift away */
    var stale = _lmMbStale, wide = stale ? reach + _lmMbDrift[0] : reach, q = _lmMbPosD;
    /* cur: its px / py are the positions now (the hide step's check wrote them, no packet since) */
    var cur = stale && _lmMbGridRev === _lmMbPktRev, lim = cur ? reach : wide;
    var gx = Math.floor(px / LM_MB_BUCKET), gy = Math.floor(py / LM_MB_BUCKET);
    var rb = Math.max(1, Math.ceil(wide / LM_MB_BUCKET));
    var keys = idx.keys, list = idx.cells, conns = idx.conns, xs = idx.px, ys = idx.py, lo = 0, best = null, bestD = Infinity;
    /* bestU: the copy found is an unverified unit's own cell; own0 / own1: the connection of the
     * first own cell matched (verified / not), amb0 / amb1: one of another connection too */
    var bestU = 0, own0 = -1, own1 = -1, amb0 = false, amb1 = false;
    /* the start table's row of the first bucket of each column (sh 0: binary search) */
    var st = idx.start, sh = idx.sh, sw = idx.sw, sx = idx.sx, ry = gy - rb;
    if (!(ry >= -idx.srow && ry <= idx.srow)) sh = 0;
    ry = ry < idx.sy ? 0 : ry - idx.sy >= sh ? sh - 1 : ry - idx.sy;
    for (var ox = -rb; ox <= rb; ox++) {
        /* buckets (gx + ox, gy - rb .. gy + rb): consecutive keys */
        var base = (gx + ox) * 65536 + gy, k0 = base - rb, k1 = base + rb;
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
            if (o === skip || (skipE && o._lmMbLookE === skipE)) continue;
            if (stale && !cur) {
                _lmMbPosOf(o, q);
                if (Math.abs(q.x - px) > reach || Math.abs(q.y - py) > reach) continue;
            }
            /* a copy held behind an eaten copy shows a cell that is gone: not a nearer copy of
             * this connection (a new cell at the place was drawn twice during the hold) */
            if (asOther && o._lmMbTwin && _lmMbEatHeld(o._lmMbTwin, window.legendmod, o)) continue;
            if (asOther ? !_lmMbCellRadius(o) || !_lmMbTwinTest(o, cell, anyOrder, false) : !_lmMbTwinTest(cell, o, anyOrder, false)) continue;
            var d = _lmMbD2[0];
            var u = 0;
            if (!asOther) {
                u = _lmMbFeeds(o) ? 0 : 1;
                if (o.spectator > 0 ? o.isPlayerCellMulti : o.isPlayerCell) {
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
    _lmMbAmbig = !!best && (bestU ? amb1 : amb0) && (best.spectator > 0 ? !!best.isPlayerCellMulti : !!best.isPlayerCell);
    _lmMbD2[1] = bestD;
    return best;
}
/** Frame-local scratch: source generations, display-transform signatures, source-loss pairs,
 * and same-source canonical collision repair maps (#112). */
var _lmMbLossPairs: LmCell[] = [];
var _lmMbSrcGen: (ConnectionGeneration | 0 | undefined)[] = [];
var _lmMbXfPrev: number[] = [], _lmMbXfCur: number[] = [];
var _lmMbXfVnrPrev = -1, _lmMbXfVnrCur = -1;
/** @type {Array<Map<number, LmCell> | undefined>} */
var _lmMbCanonBySource: Array<Map<number, LmCell> | undefined> = [];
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
function _lmMbCanonTileCurrent(c: LmCell, LM: LmConnection): boolean {
    if (!_lmMbCanonCurrent(c, LM) || !(c.spectator > 0) || _lmMbTile[c.spectator] !== true ||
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
    var s = c.spectator > 0 ? c.spectator : 0;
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
    var sa = a.spectator > 0 ? a.spectator : 0, sb = b.spectator > 0 ? b.spectator : 0;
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
    if (to.spectator > 0 && to._lmGen !== undefined) {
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
    var maps = _lmMbCanonBySource, forks = _lmMbCanonForks, i: number, c: LmCell;
    forks.clear();
    try {
        for (i = 0; i < LM.cells.length; i++) {
            c = LM.cells[i];
            if (!c || !c._lmCanonId || c.invisible || c._lmOwnProxy || !_lmMbCanonTileCurrent(c, LM)) continue;
            var s = c.spectator, map = maps[s];
            if (!map) map = maps[s] = new Map<number, LmCell>();
            var id = c._lmCanonId, a = map.get(id);
            if (!a) { map.set(id, c); continue; }
            if (a === c) continue;
            if (!_lmMbCanonOrdinary(c) && !_lmMbCanonOrdinary(a)) continue;
            if (_lmMbCanonKeeper(a, c)) {
                _lmMbCanonFork(c);
            } else {
                _lmMbCanonFork(a);
                map.set(id, c);
            }
        }
        if (!forks.size) return;
        for (i = 0; i < LM.cells.length; i++) {
            c = LM.cells[i];
            var tw = c && c._lmMbTwin;
            if (!_lmMbCanonCurrent(c, LM) || !tw || !forks.has(tw) || !c.invisible || !c._lmMbPosDup ||
                !_lmMbCanonOrdinary(c) || c._lmMbAmb || !_lmMbFeeds(c)) continue;
            if (_lmMbPhysicalClear(c, tw)) {
                c._lmCanonId = tw._lmCanonId;
            } else if (c._lmCanonId === forks.get(tw)) {
                c._lmCanonId = undefined;
            }
        }
    } finally {
        for (i = 0; i < maps.length; i++) if (maps[i]) maps[i]!.clear();
    }
}
/** @param {LmCell} c @param {number} now @param {boolean} stalled @returns {boolean} */
function _lmMbPassiveStillPlaced(c: LmCell, now: number, stalled: boolean): boolean {
    var LM = window.legendmod;
    if (!LM || !LM.indexedCells || LM.indexedCells[c.id] !== c || !(c.spectator > 0) || c.removed || c._lmGen === undefined) return false;
    var sps = window.spects, sp = null;
    for (var i = 0; sps && i < sps.length; i++) {
        if (sps[i] && sps[i].number === c.spectator) { sp = sps[i]; break; }
    }
    if (!sp || sp.player === true || sp.connectionGeneration !== c._lmGen ||
        typeof sp._lmFeedOk !== 'function' || !sp._lmFeedOk()) return false;
    return stalled ? !_lmMbFeeds(c) && (lmSrcStale(sp, now) || _lmMbStalled(sp, now)) : _lmMbFeeds(c);
}
/** Bounded display-only smoothing when an uncontested single pair's previously drawn source stalls.
 * @param {LmCell} old @param {LmCell} to @param {number} prevF @param {number} now */
function _lmMbLossHandoff(old: LmCell, to: LmCell, prevF: number, now: number): void {
    if (old === to || old._lmMbHidF !== prevF || old._lmMbHidN !== 1 || old._lmMbHides !== to ||
        to._lmMbPhysicalF !== prevF || old._lmMbAmb || to._lmMbAmb ||
        _lmMbCanonForks.has(old) || _lmMbCanonForks.has(to) ||
        to.invisible || to._lmMbPosDup || old.isFood || to.isFood || old.isVirus || to.isVirus ||
        old.isEjected || to.isEjected || old.isPlayerCell || old.isPlayerCellMulti ||
        to.isPlayerCell || to.isPlayerCellMulti || !old._lmCanonId || old._lmCanonId !== to._lmCanonId) return;
    if (_lmMbXfChanged(old.spectator) || _lmMbXfChanged(to.spectator)) return;
    if (!_lmMbPassiveStillPlaced(old, now, true) || !_lmMbPassiveStillPlaced(to, now, false)) return;
    if (!_lmMbTwinTest(old, to, 2, false) || !_lmMbInView(to, old) || !_lmMbInView(to, to)) return;
    var ra = _lmMbCellRadius(old), rb = _lmMbCellRadius(to);
    if (!(Math.abs(ra - rb) <= LM_MB_LOOK_SIZE * Math.max(ra, rb))) return;
    var p = _lmMbPosOf(old, _lmMbPosC);
    _lmMbQ[0] = p.x; _lmMbQ[1] = p.y; _lmMbQ[2] = 1.5 * _lmMbTwinReach(ra, _lmMbReachSpeed(old));
    if (_lmMbNearest(_lmMbAll, old, -1, old.spectator, 2, false, to)) return;
    /* (a promotion the hand-over cannot smooth: counted as an unavoidable jump, C04-A) */
    if (!lmMbHandoff(old, to) && window.lmCounters) window.lmCounters.inc('mbHandoffGaps');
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
        (_lmMbTile[cell.spectator] === true || _lmMbTile[tw.spectator] === true);
    var switching = cell._lmMbSticky === _lmMbFrame && tw._lmMbSticky !== _lmMbFrame;
    var changing = cell._lmCanonId !== tw._lmCanonId;
    if (ordinary && (changing || switching)) {
        if (!_lmMbPhysicalClear(cell, tw)) {
            /* no identity or motion carried: counted as an identity uncertainty (C03 / C04-A) */
            if (window.lmCounters) window.lmCounters.inc('mbTransferRefused');
            return;
        }
        cell._lmMbPhysicalF = _lmMbFrame;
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
    var LM = window.legendmod, sc = cell.spectator > 0 ? cell.spectator : 0, st = tw.spectator > 0 ? tw.spectator : 0;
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
    if ((from.spectator > 0 ? from.isPlayerCellMulti : from.isPlayerCell) || (to.spectator > 0 ? to.isPlayerCellMulti : to.isPlayerCell)) return false;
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
        cell._lmMbSeenF = _lmMbFrame;
        /* when its colour was first shown (lmMbShareLook keeps the older one) */
        if (!cell._lmMbLookT) cell._lmMbLookT = LM.time || 1;
        /* Capture recently verified single-pair physical association before clearing previous-frame twin links. */
        if (cell._lmMbPosDup && cell._lmMbTwin && cell._lmMbPhysicalF === prevF &&
            !_lmMbFeeds(cell._lmMbTwin) && _lmMbFeeds(cell)) {
            _lmMbLossPairs.push(cell._lmMbTwin, cell);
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
            if (_lmMbDrawOnly[cell.spectator] === true && !eatHeld) {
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
        if (cell.invisible || (cell.spectator > 0 ? cell.isPlayerCellMulti : cell.isPlayerCell)) {
            if (cell.spectator > 0 && !cell.invisible && !_lmMbFeeds(cell)) {
                key[i] = -3;
                late++;
            }
            continue;
        }
        var s = cell.spectator > 0 ? cell.spectator | 0 : 0;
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
        } else if (mainAll && _lmMbTile[cell.spectator] === true && _lmMbInMainView(cell)) {
            /* a tile's copy with no match, more than LM_MB_MAINVIEW_EDGE inside the main server
             * view: the main socket has every cell there, so this one is late or stale (a stalled
             * tile's frozen copy of the player's own cell, the size before a split, an eaten own
             * cell whose eat comes later on the tile): not drawn */
            cell._lmMbPosDup = true;
            cell.invisible = true;
            cell._lmMbTwin = null;
        } else if (lowAny && _lmMbSrcQ.low[cell.spectator > 0 ? cell.spectator : 0] === true && _lmMbSrcQ.inCover(cell, mainAll)) {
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
                var pl = _lmMbOwnPlaces(cell), sn = cell.spectator;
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
        for (var _lk = 0; _lk < _lmMbLossPairs.length; _lk += 2) {
            _lmMbLossHandoff(_lmMbLossPairs[_lk], _lmMbLossPairs[_lk + 1], prevF, now);
        }
        _lmMbLossPairs.length = 0;
    }
    _lmMbCanonForks.clear();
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
    if (_lmMbGC[s] !== (c.spectator > 0 ? c.spectator : 0) || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return false;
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
    return !!_lmMbNearest(_lmMbAll, cell, -1, cell.spectator > 0 ? cell.spectator : 0, 2, false);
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
    var radius = _lmMbCellRadius(rc), idx = _lmMbAll, n = idx.n, mine = rc.spectator > 0 ? rc.spectator : 0;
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
    var idx = _lmMbAll, n = idx.n, mine = cell.spectator > 0 ? cell.spectator : 0;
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
/* A packet-supported continuation requires a current playing source, not a
 * passive Full Map tile, old socket, or a connection still calibrating. */
function _lmMbMotionSourceCurrent(c: LmCell): boolean {
    var LM = window.legendmod;
    if (!LM) return false;
    if (!(c.spectator > 0)) return !!(LM.play && LM.socket && LM.socket.readyState === 1 && c._lmGen === LM._connectSeq);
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
    var mine = cell.spectator > 0 ? cell.spectator : 0, theirs = own.spectator > 0 ? own.spectator : 0;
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
    if (cell.spectator > 0 ? cell.isPlayerCellMulti : cell.isPlayerCell) return null;
    if (!Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return null;
    var radius = _lmMbCellRadius(cell);
    if (!radius) return null;
    _lmMbGridFor(LM);
    var mine = cell.spectator > 0 ? cell.spectator : 0;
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
    /* Preserve prior representative for rematch canonical-alias checks; also invalidate any prior frame proof on edge change. */
    var previousTwin = cell._lmMbTwin;
    /* the copy it hid behind last frame, while it is still a match (no search; 1.5 times the
     * tolerance) */
    var kept = false, bd = -1;
    /* not for a copy whose player was not known (searched again, so it is one to one once the
     * two players' cells are apart) */
    if (cell._lmMbTwin && !cell._lmMbAmb && (_lmMbTwinTest(cell, cell._lmMbTwin, false, true) ||
        _lmMbKeepOwnMotion(cell, cell._lmMbTwin, radius))) {
        best = cell._lmMbTwin;
        kept = true;
        bd = _lmMbD2[0];
    }
    cell._lmMbTwin = null;
    var p = _lmMbPosOf(cell, _lmMbPosC), amb = false;
    if (!best) {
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
        if (previousTwin && _lmMbFeeds(previousTwin)) cell._lmMbPhysicalF = undefined;
        return null;
    }
    /* Own cells of two players of one nick, stacked (within the tolerance of both): this copy is
     * one of them, but which is not known. It hides behind the nearest without the one to one
     * test (each copy of one connection took the same own cell, and the other copy stayed drawn:
     * the cell drawn twice) and takes no colour from it (lmMbShareLook). */
    if (amb) {
        cell._lmMbPhysicalF = undefined;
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
    var nearest = _lmMbNearest(_lmMbAll, best, mine, -1, true, true);
    if (nearest && nearest !== cell) {
        if (previousTwin) cell._lmMbPhysicalF = undefined;
        return null;
    }
    _lmMbDetachRematch(cell, previousTwin, best, LM);
    if (previousTwin && best !== previousTwin) cell._lmMbPhysicalF = undefined;
    cell._lmMbTwin = best;
    return best;
}

/*
 * ═══════════════════════════════════════════════════════════════════════════
 * MULTIBOX / FULL MAP: OBSERVATIONS PER CONNECTION AND ONE FOOD LIST
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Every cell object is what one connection saw: the main socket (spectator 0)
 * or a spect.js unit / spectator (spectator = its number), with _lmSrc,
 * _lmGen (socket generation) and _lmRawId (the server's id on that socket).
 *
 * Per-source index: the cells of each spect.js connection are kept in one Set
 * (lmObsTrack / removeCell), so a disconnect or a new socket removes only its
 * own cells without scanning the world.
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
/** connection number -> its tracked cells (lmObsTrack)
 * @type {Map<ConnectionId, LmObsSet>} */
var _lmSrcObs: Map<ConnectionId, LmObsSet> = new Map();
/* Each connection's set also maps the raw id the connection sent to its cell (set._lmIds): the
 * packet path finds a known cell by that number (lmObsIds). LM.indexedCells, keyed by the unit
 * id (raw id + number * 2^32, above 2^32), made a string of every record's id for its lookup. */
/** @param {LmCell} cell
 * @param {ConnectionId} src
 * @returns {void} */
function lmObsTrack(cell: LmCell, src: ConnectionId): void {
    var set = _lmSrcObs.get(src);
    if (!set) {
        _lmSrcObs.set(src, set = /** @type {LmObsSet} its _lmIds is set next */ ((new Set()) as LmObsSet));
        set._lmIds = new Map();
    }
    set.add(cell);
    cell._lmObsSet = set;
    if (cell._lmRawId != null) set._lmIds.set(cell._lmRawId, cell);
}
/** a cell leaves its connection's set (removeCell)
 * @param {LmCell} cell
 * @returns {void} */
function lmObsUntrack(cell: LmCell): void {
    var set = cell._lmObsSet;
    if (set) {
        set.delete(cell);
        cell._lmObsSet = null;
        /* only its own entry (a newer cell under the same raw id keeps its) */
        var ids = set._lmIds;
        if (ids && cell._lmRawId != null && ids.get(cell._lmRawId) === cell) ids.delete(cell._lmRawId);
    }
}
/* raw id -> cell of one connection's tracked cells (a Map, or null) */
/** @param {ConnectionId} src
 * @returns {Map<number, LmCell> | null} */
function lmObsIds(src: ConnectionId): Map<number, LmCell> | null {
    var set = _lmSrcObs.get(src);
    return (set && set._lmIds) || null;
}
/* the cells of one connection (a Set, or null) */
/** @param {ConnectionId} src
 * @returns {LmObsSet | null} */
function lmObsOfSource(src: ConnectionId): LmObsSet | null {
    return _lmSrcObs.get(src) || null;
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
/* Motion-aware threat (lmDlThreatLevel, judged in compareCells): how far ahead (ms) the observed
 * speed of an opponent is followed. The packets of one cell come up to about 120 ms late (live
 * capture: 99 % of packet ages within 119 ms, LM_MB_SIZE_LAG_MS) and the server sends every
 * 40 ms: 120 ms is three of its ticks, never a long extrapolation (research range 0-250 ms). */
var LM_THR_HORIZON = 120;
/* the oldest packet and speed sample (ms) the threat follows (lmObsMotionConf: trust 0 from it on),
 * so a position is never moved on by more than this plus the horizon */
var LM_THR_AGE_MS = 250;
/* the motion trust of the last lmDlThreatLevel call (0: static), read right after it */
var _lmThrConf = 0;
/* The squared closest distance of a relative position (rx, ry) moving at the relative speed
 * (vx, vy) within the next horizon ms (the caller checks the numbers: finite, horizon >= 0). Never
 * more than rx * rx + ry * ry (time 0 counts), so moving away never makes anything safer. */
/** @param {number} rx
 * @param {number} ry
 * @param {number} vx
 * @param {number} vy
 * @param {number} horizon
 * @returns {number} */
function lmClosestApproach(rx: number, ry: number, vx: number, vy: number, horizon: number): number {
    var vv = vx * vx + vy * vy;
    var t = 0;
    if (vv > 0.000001) {
        t = -(rx * vx + ry * vy) / vv;
        t = Math.max(0, Math.min(horizon, t));
    }
    var dx = rx + vx * t, dy = ry + vy * t;
    return dx * dx + dy * dy;
}
/* How far a cell's observed speed (lmObsVelocity) can be trusted at time now: 1 just measured, down
 * to 0 at LM_THR_AGE_MS (250 ms) old, by the older of the speed sample (_lmVelocityAt) and the last
 * position (updateTime, which a packet under 8 ms moves on without a new speed); 0 = not known, not
 * finite, no position, stale (a tile that stopped, a paused replay), from a size jump since the
 * speed's first packet (a split, a virus, an eat: the last packet's targetSize 10 % off the one the
 * speed starts from, _lmVelSize; not the drawn startSize, which lags behind) or faster than a cell
 * of its size moves (3 x 2.2 * radius^-0.44 units per ms: a split's launch, a teleport).
 * One clock: the stamps are Date.now() when the packet is handled (main and spectator connections;
 * the Full Map tile queue handles a message at most 80 ms after it came and stamps it then) and now
 * is the frame's Date.now() taken after them (LM.time), so an age is never negative: a sample from
 * the future means the wall clock went back, and it gets no trust (no tolerance needed).
 * A cell of another connection or socket generation is another cell object, without a speed until
 * its second packet; Rotate Map and the reprojection turn the speed with the positions. 0 keeps the
 * static classification. */
/** @param {LmCell} c
 * @param {number} now
 * @returns {number} */
function lmObsMotionConf(c: LmCell, now: number): number {
    var vx = c._lmVX, vy = c._lmVY, s = c.targetSize, at = c._lmVelocityAt;
    if (typeof vx !== 'number' || typeof vy !== 'number' || !isFinite(vx) || !isFinite(vy)) return 0;
    var age = now - at, pa = now - Number(c.updateTime);
    if (!(age >= 0 && pa >= 0 && age < LM_THR_AGE_MS && pa < LM_THR_AGE_MS) || !(s > 0) || !(Math.abs(s - c._lmVelSize) <= 0.1 * s) ||
        !isFinite(c.targetX) || !isFinite(c.targetY)) return 0;
    /* (no power needed under 0.23 u/ms: the limit of a radius of 2000) */
    var v2 = vx * vx + vy * vy, vmax;
    if ((v2 > 0.054 || s > 2000) && v2 > (vmax = 6.6 * Math.pow(s, -0.44)) * vmax) return 0;
    return 1 - (pa > age ? pa : age) / LM_THR_AGE_MS;
}
/* The trust of each own piece's speed (lmObsMotionConf, slot i for own[i]) for lmDlThreatLevel:
 * worked out once per list, pieces and time (one frame), not again for every opponent; one array
 * kept (grown only past its length). The pieces are compared too: a reused list (the selected
 * unit's, LM._lmActCells) refilled with another unit's pieces in the same millisecond is not the
 * same list. */
/** @type {(own: ArrayLike<LmCell | null | undefined>, now: number) => Float64Array} */
var lmThrOwnConf: (own: ArrayLike<LmCell | null | undefined>, now: number) => Float64Array = (function () {
    var of = /** @type {ArrayLike<LmCell | null | undefined> | null} */ ((null) as ArrayLike<LmCell | null | undefined> | null), at = NaN, n = -1, conf = new Float64Array(16), seen = /** @type {(LmCell | null | undefined)[]} */ (([]) as (LmCell | null | undefined)[]);
    return function (own, now) {
        var i = 0;
        if (own === of && now === at && own.length === n) {
            while (i < n && own[i] === seen[i]) i++;
            if (i === n) return conf;
        }
        if (own.length > conf.length) conf = new Float64Array(own.length * 2);
        for (i = 0; i < own.length; i++) {
            var c = seen[i] = own[i];
            conf[i] = c && !c.removed && c.size > 0 ? lmObsMotionConf(c, now) : 0;
        }
        seen.length = own.length;
        of = own; at = now; n = own.length;
        return conf;
    };
})();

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
    if (!B.ok || B.arr !== arr) return;
    B.len = arr.length;
    /* a pellet on the box's edge (or not a number): the box is made again */
    if (!c.spectator && !(c.x > B.x0 && c.x < B.x1 && c.y > B.y0 && c.y < B.y1)) B.ok = false;
}
/** a pellet's connection (0: the main socket)
 * @param {LmCell} c
 * @returns {ConnectionId} */
function _lmFoodSrcOf(c: LmCell): ConnectionId {
    return c._lmSrc > 0 ? c._lmSrc : (c.spectator > 0 ? c.spectator : 0);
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
    }
    F.on = false;
}
/* A pellet arrived (main socket: from indexedPush into LM.food; spect.js: its packets). */
/** @param {LmCell | null | undefined} cell
 * @returns {void} */
function lmFoodAdd(cell: LmCell | null | undefined): void {
    var F = _lmFood;
    /* a copy of a pellet another connection saw eaten joins no list again (lmFoodRemove) */
    if (!cell || cell.removed || cell._lmFoodEnt || cell._lmFoodEaten) return;
    var src = _lmFoodSrcOf(cell);
    if (!F.on) {
        if (!(src > 0)) return; /* alone: LM.food is drawn as it is */
        F.on = true;
        var LM = window.legendmod, food = LM && LM.food;
        for (var i = 0; food && i < food.length; i++) if (food[i] && !food[i].removed && !food[i]._lmFoodEnt && !food[i]._lmFoodEaten) _lmFoodAttach(food[i]);
    }
    _lmFoodAttach(cell);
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
    var ent = cell && cell._lmFoodEnt;
    if (!ent) return;
    if (eaten && ent.obs.length > 1) {
        var held = _lmFood.eat, i, c;
        for (i = 0; i < ent.obs.length; i++) {
            c = ent.obs[i];
            if (c === cell) continue;
            c._lmFoodEaten = true;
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
    var ent = cell && cell._lmFoodEnt;
    if (!ent) return;
    var s = Number.isFinite(cell.targetSize) ? cell.targetSize : cell.size;
    if (_lmFoodPosX(cell) === cell._lmFoodX && _lmFoodPosY(cell) === cell._lmFoodY && s === cell._lmFoodS && !!cell.invisible === cell._lmFoodInv) return;
    _lmFoodDetach(cell);
    _lmFoodAttach(cell);
}
/* Every pellet moved at once, outside its packets (Rotate Map / orientation flip,
 * _retranslateAllOnFlip): each is placed again where it is now, once, at the next frame
 * (lmFoodFrame). Done here, every spectator's pellets were placed a second time in that frame:
 * the flip's new orientation is set after this call, so their stored transforms were still the
 * old one. The places of the main
 * socket's pellets were kept from before (only a spectator's own transform change places its
 * pellets again, lmFoodFrame), so after a flip a spectator copy matched the place a main pellet
 * had left: that pellet was drawn twice and the one now there not at all. */
/** @returns {void} */
function lmFoodReplaceAll(): void {
    if (_lmFood.on) _lmFood.replaceAll = true;
}
/** lmFoodReplaceAll at the frame (lmFoodFrame)
 * @returns {void} */
function _lmFoodReplaceAllNow(): void {
    var F = _lmFood;
    F.replaceAll = false;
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
/** @returns {void} */
function lmObsResetAll(): void {
    _lmSrcObs.forEach(function (set) {
        set.forEach(function (c) { c._lmObsSet = null; c.removed = true; });
        set.clear();
        if (set._lmIds) set._lmIds.clear();
    });
    _lmSrcObs.clear();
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
    if (LM && LM.integrity && lmSrcMainFresh(now)) {
        e = LM_FOOD_MAIN_EDGE;
        var x0 = LM.srvViewMinX, y0 = LM.srvViewMinY, x1 = LM.srvViewMaxX, y1 = LM.srvViewMaxY;
        if (x1 - x0 > 2 * e && y1 - y0 > 2 * e) {
            cov[n++] = x0 + e; cov[n++] = y0 + e; cov[n++] = x1 - e; cov[n++] = y1 - e;
        }
    }
    e = LM_FOOD_COV_EDGE;
    for (i = 0; i < spects.length; i++) {
        sp = spects[i];
        if (!sp || !(sp.number > 0) || !lmSrcContributes(sp, now)) continue;
        _lmFoodFreshAt[sp.number] = q;
        if (sp.player === true || typeof sp._lmCoverageOk !== 'function' || !sp._lmCoverageOk(now) || typeof sp._lmServerViewDisplay !== 'function') continue;
        if (sp.tile != null && !(typeof sp._lmTileArrived === 'function' && sp._lmTileArrived(null, now))) continue;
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
        var set = _lmSrcObs.get(sp.number);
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
        var set = _lmSrcObs.get(sp.number);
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
    if (!_lmFood.on) return LM ? LM.food : null;
    return _lmFood.list;
}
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
var _lmFoodDo: LmFoodDrawOnly = { list: [], main: false, x0: 0, y0: 0, x1: 0, y1: 0, built: false, idx: new Map(), pool: [] };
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
 * socket's are drawn from LM.food) in buckets of the main socket's pellets, made once per frame
 * and only when a pellet needs them. */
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
/* the main socket's pellets in 16-unit buckets (x, y, size per pellet), kept between frames */
/** @returns {Map<number, number[]>} */
function _lmFoodDoMain(): Map<number, number[]> {
    var D = _lmFoodDo, idx = D.idx, LM = window.legendmod, food = LM && LM.food;
    if (D.built) return idx;
    D.built = true;
    idx.forEach(function (b) { b.length = 0; D.pool.push(b); });
    idx.clear();
    for (var i = 0; food && i < food.length; i++) {
        var p = food[i];
        if (!p || p.removed) continue;
        var x = _lmFoodPosX(p), y = _lmFoodPosY(p);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        var key = _lmFoodKey(Math.floor(x / LM_FOOD_BUCKET), Math.floor(y / LM_FOOD_BUCKET)), b = idx.get(key);
        if (!b) {
            b = D.pool.length ? /** @type {number[]} the pool is not empty */ ((D.pool.pop()) as number[]) : [];
            idx.set(key, b);
        }
        b.push(x, y, Number.isFinite(p.targetSize) ? p.targetSize : p.size);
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
 * Canvas2D, drawWebGLMultiboxRings() for cells drawn by WebGL. The ring is
 * drawn over the skin and under the nick and mass.
 */
window._lmCore_mb_food_dedup = true;
