// @ts-check
/*
 * wasm_quadtree.js — collision index for jelly physics (global name WasmQuadTree kept, the
 * game code looks it up by that name)
 *
 * Every frame LM.updateQuadtree() puts the perimeter points of all jelly cells in here and
 * movePoints() then asks, for each of its own points, "is a point of another cell within
 * 5 units?". The points are kept in one packed Float32Array sorted into a row-major grid of
 * buckets (at least 10 units wide), so one question reads 1-2 contiguous runs (the bucket
 * columns of a row are next to each other) and stops at the first point that really touches.
 * Consecutive points of a cell are close together, so consecutive questions read memory that
 * is already in the cache.
 *
 * This used to wrap quadtree.wasm. That module held at most 32768 points and returned at
 * most 4096 results per query, so on crowded screens some cells silently lost their
 * collisions, and every query called back into JS for each point it found. Positions are
 * stored as float32 and the query boxes are rounded exactly as the module rounded them, so
 * the answers are the ones it gave, without its limits.
 *
 * Usage:
 *   WasmQuadTree.rebuild(x, y, w, h, cells);   // cells = [{points: [{x,y},...]}], viewport box
 *                                              // (a cell with jellySync(): its packed _lmJp)
 *   var ord = WasmQuadTree.beginCell(cell);    // before a cell changes its points (movePoints)
 *   WasmQuadTree.touches(px, py, ord);         // a point of another cell within 5 units?
 *   WasmQuadTree.anyForeign(x, y, w, h, ord);  // any point of another cell in the box?
 *   WasmQuadTree.at[0] = px; WasmQuadTree.at[1] = py; WasmQuadTree.touchesAt(ord);
 *   WasmQuadTree.anyForeignAt(ord);            // the same two questions with their numbers in
 *                                              // the Float64Array at (x, y, w, h): no heap
 *                                              // number per call (movePoints)
 *   WasmQuadTree.some({x, y, w, h}, test);     // like PointQuadTree.some
 */

var WasmQuadTree = (function () {
    'use strict';

    var fround = Math.fround;
    var MIN_STEP = 10;        /* a 10x10 query box then covers at most 2x2 buckets */
    var MIN_BUCKETS = 65536;  /* bucket table size allowed regardless of the point count */

    /* Point storage, grown by doubling and reused every frame (no per-frame allocation).
     * px/py/own/bucketOf/slotOf: insertion order. Sorted by bucket: packed (float32 x, y and the
     * owner per point, read by every question), exact (the float64 x, y at build time),
     * sortedRef (insertion index) and sortedSlot (the point's index in its cell).
     * Cells with a packed perimeter (cell._lmJp, x y rl per point, see Cell.jellySync) are read
     * from it: cellOf[ord] is the cell, no point object is touched. refs: the point objects of
     * other cells (no jellySync), refsHigh past the last one written. */
    var cap = 0;
    /* (empty until the first build with points: ensureCapacity replaces them before any write, and
     * every question returns at count === 0 before reading them) */
    var px = new Float64Array(0), py = new Float64Array(0), own = new Int32Array(0), bucketOf = new Int32Array(0), slotOf = new Int32Array(0);
    var packed = new Float32Array(0), exact = new Float64Array(0);
    /** @type {(LmJellyPoint | null)[]} */
    var refs: (LmJellyPoint | null)[] = [];
    var refsHigh = 0;
    /** @type {(LmCell | null)[]} */
    var cellOf: (LmCell | null)[] = [];
    var ordHigh = 0;
    var sortedRef = new Int32Array(0), sortedSlot = new Int32Array(0);
    var count = 0;

    /* moved[ord] = 1 once that cell's movePoints() started this frame (beginCell): its points
     * then have new positions and are read from the cell's packed perimeter (or its point
     * objects). Until then the build-time position is the current one, read from `exact`. */
    var moved = new Uint8Array(256);

    /* start[b] .. start[b + 1] are the sorted points of bucket b = row * cols + col. */
    var start = new Int32Array(0);
    var cols = 0, rows = 0, inv = 0.1;
    var originX = 0, originY = 0;

    /* Each rebuild gets a new number; a cell's ordinal is valid only for the build that set it. */
    var buildId = 0;
    var cellCount = 0;

    /** @param {number} n */
    function ensureCapacity(n: number) {
        if (n <= cap) return;
        var c = cap || 4096;
        while (c < n) c *= 2;
        px = new Float64Array(c); py = new Float64Array(c);
        own = new Int32Array(c); bucketOf = new Int32Array(c); slotOf = new Int32Array(c);
        packed = new Float32Array(c * 3);
        exact = new Float64Array(c * 2);
        sortedRef = new Int32Array(c); sortedSlot = new Int32Array(c);
        /* Point references grow by push: setting a large length or writing far past the end
         * would turn the arrays into slow dictionary storage. */
        while (refs.length < c) refs.push(null);
        cap = c;
    }

    /**
     * Rebuild the index for the current viewport.
     * Same cells and points as before: cells that are not removed, not food, with at least
     * 3 points; finite points inside the viewport box (compared in float32 like the WASM
     * module did). Always complete.
     * @param {number} x
     * @param {number} y
     * @param {number} w
     * @param {number} h
     * @param {ArrayLike<LmCell | null | undefined>} cells
     */
    function rebuild(x: number, y: number, w: number, h: number, cells: ArrayLike<LmCell | null | undefined>) {
        buildId++;
        cellCount = 0;
        var rootX0 = fround(x), rootY0 = fround(y);
        var rootX1 = fround(rootX0 + fround(w)), rootY1 = fround(rootY0 + fround(h));

        var total = 0;
        for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (c && c.points) total += c.points.length;
        }
        ensureCapacity(total);
        /* point objects of the last build that had any */
        for (var rr = 0; rr < refsHigh; rr++) refs[rr] = null;
        refsHigh = 0;

        var n = 0;
        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (var ci = 0; ci < cells.length; ci++) {
            var cell = cells[ci];
            if (!cell || cell.removed || cell.isFood || !cell.points || cell.points.length < 3) continue;
            /* The same cell object listed twice keeps one ordinal, so its points never count
             * as another cell's (movePoints compared item.parent !== self). */
            var ord;
            if (cell._lmJellyQtBuild === buildId) ord = cell._lmJellyQtOrd;
            else { ord = cellCount++; cell._lmJellyQtBuild = buildId; cell._lmJellyQtOrd = ord; }
            var pts = cell.points;
            var jn = typeof cell.jellySync === 'function' ? cell.jellySync() : -1;
            while (cellOf.length <= ord) cellOf.push(null);
            if (ord >= ordHigh) ordHigh = ord + 1;
            cellOf[ord] = jn >= 0 ? cell : null;
            if (jn >= 0) {
                var jp = /** @type {number[]} */ ((cell._lmJp) as number[]); /* jellySync() >= 0: the packed perimeter is there */
                for (var j3 = 0; j3 < jn; j3++) {
                    var jx = jp[j3 * 3], jy = jp[j3 * 3 + 1];
                    if (!isFinite(jx) || !isFinite(jy)) continue;
                    var gx = fround(jx), gy = fround(jy);
                    if (gx < rootX0 || gx > rootX1 || gy < rootY0 || gy > rootY1) continue;
                    px[n] = jx; py[n] = jy; own[n] = ord; slotOf[n] = j3;
                    if (gx < minX) minX = gx;
                    if (gx > maxX) maxX = gx;
                    if (gy < minY) minY = gy;
                    if (gy > maxY) maxY = gy;
                    n++;
                }
                continue;
            }
            for (var k = 0; k < pts.length; k++) {
                var pt = pts[k];
                if (!pt || !isFinite(pt.x) || !isFinite(pt.y)) continue;
                /* movePoints() of the JS fallback filters collisions with item.parent !== self
                 * (points are made with it; reasserted for points of a recycled cell) */
                if (pt.parent !== cell) pt.parent = cell;
                var fx = fround(pt.x), fy = fround(pt.y);
                if (fx < rootX0 || fx > rootX1 || fy < rootY0 || fy > rootY1) continue;
                px[n] = pt.x; py[n] = pt.y; own[n] = ord; refs[n] = pt; slotOf[n] = k;
                refsHigh = n + 1;
                if (fx < minX) minX = fx;
                if (fx > maxX) maxX = fx;
                if (fy < minY) minY = fy;
                if (fy > maxY) maxY = fy;
                n++;
            }
        }
        count = n;
        if (moved.length < cellCount) moved = new Uint8Array(Math.max(cellCount, moved.length * 2));
        else moved.fill(0, 0, cellCount);
        /* Do not keep last frame's extra cells alive. */
        for (var r = cellCount; r < ordHigh; r++) cellOf[r] = null;
        ordHigh = cellCount;
        if (n === 0) { cols = rows = 0; return true; }

        /* Buckets span the indexed points. 10 units wide when that fits the table budget,
         * wider when zoomed far out (a query box then covers fewer, fuller buckets; the
         * answers are the same, only the bucket a point is in changes). */
        originX = minX; originY = minY;
        var spanX = maxX - minX, spanY = maxY - minY;
        var budget = Math.max(MIN_BUCKETS, n * 2);
        var step = MIN_STEP;
        inv = 1 / step;
        while ((Math.floor(spanX * inv) + 1) * (Math.floor(spanY * inv) + 1) > budget) {
            step *= 1.25;
            inv = 1 / step;
        }
        cols = Math.floor(spanX * inv) + 1;
        rows = Math.floor(spanY * inv) + 1;
        var buckets = cols * rows;
        if (!start || start.length < buckets + 1) start = new Int32Array(Math.max(buckets + 1, MIN_BUCKETS + 1));
        else start.fill(0, 0, buckets + 1);

        /* Counting sort by bucket into contiguous runs. */
        for (var j = 0; j < n; j++) {
            var b = Math.floor((fround(px[j]) - originX) * inv) + Math.floor((fround(py[j]) - originY) * inv) * cols;
            bucketOf[j] = b;
            start[b + 1]++;
        }
        for (var t = 0; t < buckets; t++) start[t + 1] += start[t];
        /* start[b] is now the first slot of bucket b; fill moving it as a cursor, then shift
         * back (each start[b] ends where bucket b + 1 begins). */
        for (var q = 0; q < n; q++) {
            var slot = start[bucketOf[q]]++;
            var o = slot * 3;
            /* the Float32Array rounds like fround() */
            packed[o] = px[q]; packed[o + 1] = py[q]; packed[o + 2] = own[q];
            exact[slot * 2] = px[q]; exact[slot * 2 + 1] = py[q];
            sortedRef[slot] = q;
            sortedSlot[slot] = slotOf[q];
        }
        start.copyWithin(1, 0, buckets);
        start[0] = 0;
        return true;
    }

    /**
     * The cell's number in the current index, -1 when it is not in it.
     * @param {LmCell | null | undefined} cell
     * @returns {number}
     */
    function ordOf(cell: LmCell | null | undefined): number {
        return cell && cell._lmJellyQtBuild === buildId ? cell._lmJellyQtOrd : -1;
    }

    /**
     * movePoints() calls this before it changes any of its points: from now on questions read
     * this cell's positions from its point objects. Returns ordOf(cell).
     * @param {LmCell | null | undefined} cell
     */
    function beginCell(cell: LmCell | null | undefined) {
        var ord = ordOf(cell);
        if (ord >= 0) moved[ord] = 1;
        return ord;
    }

    /* The question of touchesAt / anyForeignAt: the point (at[0], at[1]) or the box at[0..3]
     * (x, y, w, h), written by the caller. A call with number arguments that is not inlined
     * boxes each one in a new heap number (movePoints asks once per point, every frame); the
     * same doubles through this array box nothing. */
    var at = new Float64Array(4);

    /**
     * movePoints() collision question for one perimeter point at (x, y): is there a point of
     * another cell whose indexed position lies in the 10x10 box around (x, y) and whose current
     * position is within 5 units? (The old quadtree.some(box, test) with the same box and test,
     * stopping at the first point that passes the test, not the first point in the box.)
     * @param {number} x
     * @param {number} y
     * @param {number} ord
     */
    function touches(x: number, y: number, ord: number) {
        at[0] = x;
        at[1] = y;
        return touchesAt(ord);
    }
    /* touches(at[0], at[1], ord) */
    /** @param {number} ord */
    function touchesAt(ord: number) {
        if (count === 0) return false;
        var x = at[0], y = at[1];
        var ax = fround(x - 5), ay = fround(y - 5);
        var axe = fround(ax + 10), aye = fround(ay + 10);
        var c0 = Math.floor((ax - originX) * inv), c1 = Math.floor((axe - originX) * inv);
        var r0 = Math.floor((ay - originY) * inv), r1 = Math.floor((aye - originY) * inv);
        if (c0 < 0) c0 = 0;
        if (c1 >= cols) c1 = cols - 1;
        if (r0 < 0) r0 = 0;
        if (r1 >= rows) r1 = rows - 1;
        /* box beside all points (or NaN): start[] past the last bucket is not this frame's */
        if (!(c0 <= c1)) return false;
        for (var row = r0; row <= r1; row++) {
            var base = row * cols;
            /* columns c0..c1 of one row are one contiguous run */
            for (var k = start[base + c0], e = start[base + c1 + 1]; k < e; k++) {
                var o = k * 3;
                var owner = packed[o + 2], qx = packed[o], qy = packed[o + 1];
                /* another cell's point inside the box. One test of the five comparisons, not a
                 * branch each: whether a point is this cell's own or in the box changes from
                 * point to point, and each mispredicted branch cost more than the comparisons
                 * (#233 DLM-06: about 15 % of this function in a 1000-cell scene). Same answer:
                 * the indexed positions and the box are finite here (rebuild skips non-finite
                 * points, a NaN question leaves no bucket above). */
                if ((+(owner !== ord) & +(qx >= ax) & +(qx <= axe) & +(qy >= ay) & +(qy <= aye)) === 0) continue;
                /* distance from the point's current position */
                var dx, dy;
                if (moved[owner] === 1) {
                    var oc = cellOf[owner];
                    if (oc !== null) {
                        var jo = sortedSlot[k] * 3, jb = /** @type {number[]} */ ((oc._lmJp) as number[]); /* cellOf holds only cells with a packed perimeter */
                        dx = jb[jo] - x; dy = jb[jo + 1] - y;
                    } else {
                        var it = /** @type {LmJellyPoint} */ ((refs[sortedRef[k]]) as LmJellyPoint); /* a point object of this build */
                        dx = it.x - x; dy = it.y - y;
                    }
                } else {
                    dx = exact[k * 2] - x; dy = exact[k * 2 + 1] - y;
                }
                if (dx * dx + dy * dy <= 25) return true;
            }
        }
        return false;
    }

    /**
     * Broad phase of movePoints(): is there any point of another cell (indexed position) in the
     * box x, y, w, h? Reads one contiguous run per bucket row and only the packed array.
     * @param {number} x
     * @param {number} y
     * @param {number} w
     * @param {number} h
     * @param {number} ord
     */
    function anyForeign(x: number, y: number, w: number, h: number, ord: number) {
        at[0] = x;
        at[1] = y;
        at[2] = w;
        at[3] = h;
        return anyForeignAt(ord);
    }
    /* anyForeign(at[0], at[1], at[2], at[3], ord) */
    /** @param {number} ord */
    function anyForeignAt(ord: number) {
        if (count === 0) return false;
        var ax = fround(at[0]), ay = fround(at[1]);
        var axe = fround(ax + fround(at[2])), aye = fround(ay + fround(at[3]));
        var c0 = Math.floor((ax - originX) * inv), c1 = Math.floor((axe - originX) * inv);
        var r0 = Math.floor((ay - originY) * inv), r1 = Math.floor((aye - originY) * inv);
        if (c0 < 0) c0 = 0;
        if (c1 >= cols) c1 = cols - 1;
        if (r0 < 0) r0 = 0;
        if (r1 >= rows) r1 = rows - 1;
        /* box beside all points (or NaN): start[] past the last bucket is not this frame's */
        if (!(c0 <= c1)) return false;
        for (var row = r0; row <= r1; row++) {
            var base = row * cols;
            for (var k = start[base + c0], e = start[base + c1 + 1]; k < e; k++) {
                var o = k * 3;
                var qx = packed[o], qy = packed[o + 1];
                /* one test, as in touchesAt (box finite: a NaN question leaves no bucket above) */
                if ((+(packed[o + 2] !== ord) & +(qx >= ax) & +(qx <= axe) & +(qy >= ay) & +(qy <= aye)) !== 0) return true;
            }
        }
        return false;
    }

    /* the point object of sorted slot k (a packed cell's own record of that point) */
    /** @param {number} k */
    function pointAt(k: number) {
        var oc = cellOf[packed[k * 3 + 2]];
        return oc !== null ? oc.points[sortedSlot[k]] : refs[sortedRef[k]];
    }

    /* Points in the box; visit(point) returning true stops the walk. A box covering more
     * buckets than there are points is answered by scanning all points (same result). */
    /**
     * @param {LmQtBox} aabb
     * @param {(point: LmJellyPoint | null) => unknown} visit
     */
    function walkBox(aabb: LmQtBox, visit: (point: LmJellyPoint | null) => unknown) {
        if (count === 0) return false;
        var ax = fround(aabb.x), ay = fround(aabb.y);
        var axe = fround(ax + fround(aabb.w)), aye = fround(ay + fround(aabb.h));
        var k, e, o;
        var c0 = Math.floor((ax - originX) * inv), c1 = Math.floor((axe - originX) * inv);
        var r0 = Math.floor((ay - originY) * inv), r1 = Math.floor((aye - originY) * inv);
        if (c0 < 0) c0 = 0;
        if (c1 >= cols) c1 = cols - 1;
        if (r0 < 0) r0 = 0;
        if (r1 >= rows) r1 = rows - 1;
        if (!(c1 >= c0) || !(r1 >= r0)) return false;
        if ((c1 - c0 + 1) * (r1 - r0 + 1) > count) {
            for (k = 0; k < count; k++) {
                o = k * 3;
                if (packed[o] >= ax && packed[o] <= axe && packed[o + 1] >= ay && packed[o + 1] <= aye && visit(pointAt(k))) return true;
            }
            return false;
        }
        for (var row = r0; row <= r1; row++) {
            var base = row * cols;
            for (k = start[base + c0], e = start[base + c1 + 1]; k < e; k++) {
                o = k * 3;
                if (packed[o] >= ax && packed[o] <= axe && packed[o + 1] >= ay && packed[o + 1] <= aye && visit(pointAt(k))) return true;
            }
        }
        return false;
    }

    /**
     * Test if any point in the AABB satisfies the test callback (PointQuadTree.some API;
     * complete, no result limit).
     * @param {LmQtBox} aabb
     * @param {(point: LmJellyPoint | null) => unknown} test
     */
    function some(aabb: LmQtBox, test: (point: LmJellyPoint | null) => unknown) {
        return walkBox(aabb, test);
    }

    /**
     * All points within an AABB (complete, no result limit).
     * @param {LmQtBox} aabb
     */
    function query(aabb: LmQtBox) {
        /** @type {(LmJellyPoint | null)[]} */
        var results: (LmJellyPoint | null)[] = [];
        walkBox(aabb, function (pt) { results.push(pt); return false; });
        return results;
    }

    /** Release point and cell references and reset counts (disconnect/jelly disabled/empty scene). */
    function clear() {
        /* (refsHigh and ordHigh are kept up to date while a build writes: also after one that threw) */
        for (var i = 0; i < refsHigh; i++) refs[i] = null;
        refsHigh = 0;
        for (var c = 0; c < ordHigh; c++) cellOf[c] = null;
        ordHigh = 0;
        count = 0;
        cellCount = 0;
        cols = rows = 0;
        buildId++;
    }

    function stats() {
        return { nodes: cols * rows, points: count, cells: cellCount };
    }

    /* Kept for the loader in ogario.v4.js; nothing to download any more. */
    function init() {
        return Promise.resolve();
    }

    var api = {
        init: init,
        rebuild: rebuild,
        clear: clear,
        ordOf: ordOf,
        beginCell: beginCell,
        touches: touches,
        anyForeign: anyForeign,
        at: at,
        touchesAt: touchesAt,
        anyForeignAt: anyForeignAt,
        some: some,
        query: query,
        stats: stats
    };
    /* getters added afterwards: a literal with getters is a dictionary-mode object in V8, and
     * movePoints() looks up touchesAt() and at on it once per cell */
    Object.defineProperty(api, 'size', { get: function () { return count; }, enumerable: true, configurable: true });
    Object.defineProperty(api, 'ready', { get: function () { return true; }, enumerable: true, configurable: true });
    /* the two getters added above, for the type checker */
    return /** @type {typeof api & { readonly size: number, readonly ready: boolean }} */ ((api) as typeof api & { readonly size: number, readonly ready: boolean });
})();
