// @ts-check
/* cell-jelly.js — Jelly physics of a cell: the packed point arrays, the point count, movePoints and
 * the collision grid use, the at-rest perimeter of a tiny cell (updateNumPoints .. jellyClear on the
 * prototype).
 * One of the cell files split unchanged out of world/cell-model.js (#80 A7), loaded in this order:
 * cell-index.js, cell-pool.js, cell-entity.js, cell-jelly.js, cell-motion.js, cell-labels.js and
 * cell-model.js last (the drawing, the window aliases, window.legendmod1 and window.lmCellIdx). The
 * prototype methods are added to ogarbasicassembly.prototype in their old order, one block per file.
 */
(function () {
    var LM = window.legendmod;
    var drawRender = window.drawRender;
    (/** @this {LmCell} */ function (this: LmCell) {



        /*
         * ═══════════════════════════════════════════════════════════════
         * JELLY PHYSICS — POINT COUNT
         * ═══════════════════════════════════════════════════════════════
         *
         * Normal cells:
         *     point count depends on visible radius / render scale.
         *
         * Viruses:
         *     ALWAYS use 100 points.
         *
         * This is intentionally global. It has absolutely no dependency on
         * Expanding Land or any particular server type.
         */
        /** @this {LmCell} */
        this.updateNumPoints = function (this: LmCell) {
            var numPoints =
                this.size *
                drawRender.scale |
                0;

            numPoints =
                Math.max(
                    numPoints,
                    5
                );

            numPoints =
                Math.min(
                    numPoints,
                    120
                );

            /*
             * Delta-style virus perimeter density.
             *
             * 100 points means alternating points can produce the dense
             * inner/outer virus edge while still participating in jelly
             * deformation.
             */
            if (this.isVirus) {
                numPoints = 100;
            }

            /* Preserve the exact point count, random index selection, insertion
             * order and velocity sequence. Avoid splice's temporary arrays and
             * recycle retired point records in a bounded shared pool.
             * The collision index is rebuilt after all perimeters are prepared;
             * no queries use the previous frame's retired point records.
             * The packed slots (x, y, rl) move with their records. */
            this.jellySync();
            var points = this.points, velocities = this.pointsVel;
            if (points.length === numPoints) return;
            var len: number, k: number, o: number, velocity: number, copy: LmJellyView, buf: number[];
            while (points.length > numPoints) {
                len = points.length;
                var removeIndex = Math.random() * len | 0;
                /* detached with its values before its slot is overwritten */
                this.jellyRetire(points[removeIndex] as LmJellyView);
                buf = /** @type {number[]} */ (this._lmJp!); /* points.length > numPoints >= 5: packed */
                for (k = removeIndex; k + 1 < len; k++) {
                    points[k] = points[k + 1];
                    points[k]._i = k;
                    velocities[k] = velocities[k + 1];
                    o = k * 3;
                    buf[o] = buf[o + 3];
                    buf[o + 1] = buf[o + 4];
                    buf[o + 2] = buf[o + 5];
                }
                points.pop();
                velocities.pop();
                this._lmJn = len - 1;
            }

            if (points.length === 0 && numPoints !== 0) {
                buf = this.jellyCap(1);
                buf[0] = this.x;
                buf[1] = this.y;
                buf[2] = this.size;
                points.push(this.jellyBind(0));
                velocities.push(Math.random() - 0.5);
                this._lmJn = 1;
            }

            while (points.length < numPoints) {
                len = points.length;
                var insertIndex = Math.random() * len | 0;
                velocity = velocities[insertIndex];
                buf = this.jellyCap(len + 1);
                /* the copy takes insertIndex; the copied point and those after it move up
                 * one, so slot insertIndex keeps its values: they are the copy's */
                copy = this.jellyBind(insertIndex);
                points.push(copy);
                velocities.push(velocity);
                for (k = len; k > insertIndex; k--) {
                    points[k] = points[k - 1];
                    points[k]._i = k;
                    velocities[k] = velocities[k - 1];
                    o = k * 3;
                    buf[o] = buf[o - 3];
                    buf[o + 1] = buf[o - 2];
                    buf[o + 2] = buf[o - 1];
                }
                points[insertIndex] = copy;
                velocities[insertIndex] = velocity;
                this._lmJn = len + 1;
            }
        };


        /** @this {LmCell} @param {{ x: number, y: number }} a @param {{ x: number, y: number }} b @returns {number} */
        this.sqDist = function (this: LmCell, a: { x: number; y: number }, b: { x: number; y: number }): number {
            var dx =
                a.x -
                b.x;

            var dy =
                a.y -
                b.y;

            return (
                dx * dx +
                dy * dy
            );
        };


        /* The JS PointQuadTree questions of movePoints() for a cell (only when
         * wasm_quadtree.js did not load): one probe box and question point reused for every
         * point, the per-point test and the broad-phase test. Made here and not in movePoints:
         * a closure in movePoints over one of its variables would give every call (every jelly
         * cell, every frame) a context object, also on the grid path that never makes one. */
        /** @param {LmCell} cell */
        function jellyTreeQuestion(cell: LmCell) {
            var probe: LmJellyBox = { x: 0, y: 0, w: 10, h: 10 };
            var at: LmJellyXY = { x: 0, y: 0 };
            return {
                probe: probe,
                at: at,
                test: /** @param {LmJellyPoint | null | undefined} item */ function (item: LmJellyPoint | null | undefined) {
                    return (
                        item &&
                        item.parent !== cell &&
                        cell.sqDist(item, at) <= 25
                    );
                },
                broad: /** @param {LmJellyPoint | null | undefined} item */ function (item: LmJellyPoint | null | undefined) {
                    return !!item && item.parent !== cell;
                }
            };
        }


        /*
         * ═══════════════════════════════════════════════════════════════
         * JELLY PHYSICS — SIMULATION
         * ═══════════════════════════════════════════════════════════════
         */
        /** @this {LmCell} */
        this.movePoints = function (this: LmCell) {
            /* the packed perimeter: point i at 3 * i (x, y, rl) */
            var len =
                this.jellySync();

            /* packed by jellySync (len 0 returns below before any read) */
            var jp =
                /** @type {number[]} */ (this._lmJp!);

            var velocity =
                this.pointsVel;

            if (
                len === 0 ||
                velocity.length !== len
            ) {
                return;
            }

            /* Points below are recomputed around the current this.x/this.y now. */
            this._jellyFrameId =
                drawRender._jellyFrameId;


            /*
             * ───────────────────────────────────────────────────────────
             * PASS A — VELOCITY WAVE
             * ───────────────────────────────────────────────────────────
             *
             * Do this without allocating velocity.slice() every frame.
             *
             * IMPORTANT:
             * the final point's "next" neighbor must use the ORIGINAL
             * velocity[0], not the value already overwritten during this
             * loop.
             */
            var originalFirstVelocity =
                velocity[0];

            var previousOriginalVelocity =
                velocity[
                    len - 1
                ];

            /* The jitter of the wave: uniform in [0, 1) like Math.random() and as random, from
             * mulberry32 computed here. Math.random() returned every number in a new heap
             * object (one per point every frame, up to some 17 MB/s in a dense scene, #233
             * DLM-06). The state is the window's (_lmJellyRnd), seeded once from Math.random(),
             * so a test that sets Math.random and empties it replays the same jitter. */
            var rndState: Int32Array | undefined =
                window._lmJellyRnd;
            if (rndState === undefined) {
                rndState = window._lmJellyRnd = new Int32Array(1);
                rndState[0] = Math.random() * 4294967296 | 0;
            }
            var rnd = rndState[0];

            for (
                var i = 0;
                i < len;
                i++
            ) {
                var currentOriginalVelocity =
                    velocity[i];

                var nextOriginalVelocity =
                    (
                        i + 1 <
                        len
                    )
                        ? velocity[
                            i + 1
                        ]
                        : originalFirstVelocity;

                rnd = rnd + 0x6D2B79F5 | 0;
                var rndT = Math.imul(rnd ^ rnd >>> 15, rnd | 1);
                rndT ^= rndT + Math.imul(rndT ^ rndT >>> 7, rndT | 61);

                var newVelocity =
                    (
                        currentOriginalVelocity +
                        ((rndT ^ rndT >>> 14) >>> 0) / 4294967296 -
                        0.5
                    ) *
                    0.7;

                if (
                    newVelocity > 10
                ) {
                    newVelocity = 10;
                }
                else if (
                    newVelocity < -10
                ) {
                    newVelocity = -10;
                }

                velocity[i] =
                    (
                        previousOriginalVelocity +
                        nextOriginalVelocity +
                        8 *
                        newVelocity
                    ) /
                    10;

                previousOriginalVelocity =
                    currentOriginalVelocity;
            }

            rndState[0] = rnd;


            /*
             * ───────────────────────────────────────────────────────────
             * PASS B — RADIAL PERIMETER
             * ───────────────────────────────────────────────────────────
             */
            this.maxPointRad = 0;

            /*
             * Collision index of this frame. The jelly point grid (WasmQuadTree in
             * wasm_quadtree.js) answers the per-point question itself: is a point of
             * another cell within 5 units? It reads a few packed buckets and stops at
             * the first point that passes, with no callback per point found. The JS
             * PointQuadTree (used only when wasm_quadtree.js did not load) keeps the
             * generic some(box, test) path below.
             */
            var collisionIndex: LmJellyCollisionIndex | null =
                LM.quadtree;
            var collisionGrid =
                collisionIndex &&
                typeof collisionIndex.touchesAt === "function"
                    ? collisionIndex
                    : null;
            /* beginCell() before any point of this cell moves: later questions of
             * other cells then read this cell's new positions. */
            var collisionOrd =
                collisionGrid
                    ? collisionGrid.beginCell(this)
                    : -1;

            /* the probe, point and tests of a JS PointQuadTree (no collisionGrid), the only path
             * that reads them */
            var collisionTree =
                collisionIndex &&
                !collisionGrid
                    ? jellyTreeQuestion(this)
                    : null;

            /*
             * Broad phase: one query over the bounding box of all this cell's
             * points, widened past the +-5 per-point probe so it contains every
             * per-point probe (also after float32 rounding in the grid). If it
             * holds no point of another cell, no per-point query below can find one
             * and they are skipped (affected stays false). A hit or a non-finite
             * point runs the per-point loop unchanged. A cell that was touching
             * another one last frame goes straight to the per-point loop (the broad
             * query would only hit again). The grid answers it from its packed
             * arrays (anyForeign), the PointQuadTree with some(box, test); neither
             * has a result limit any more (quadtree.wasm stopped at 4096, so a
             * full answer had to be checked for).
             */
            var skipCollisionQueries = false;
            var anyAffected = false;
            if (
                collisionIndex &&
                !this._lmJellyTouching
            ) {
                var broadMinX = Infinity, broadMinY = Infinity, broadMaxX = -Infinity, broadMaxY = -Infinity;
                var broadOk = true;
                for (var broadIndex = 0; broadIndex < len; broadIndex++) {
                    var broadX = jp[broadIndex * 3], broadY = jp[broadIndex * 3 + 1];
                    if (!isFinite(broadX) || !isFinite(broadY)) { broadOk = false; break; }
                    if (broadX < broadMinX) broadMinX = broadX;
                    if (broadX > broadMaxX) broadMaxX = broadX;
                    if (broadY < broadMinY) broadMinY = broadY;
                    if (broadY > broadMaxY) broadMaxY = broadY;
                }
                if (broadOk && collisionGrid) {
                    /* the numbers of a grid question go in its array at, not in the call:
                     * number arguments of a call that is not inlined are boxed, a new heap
                     * number each (touchesAt below: two per point every frame) */
                    var broadAt = collisionGrid.at;
                    broadAt[0] = broadMinX - 6;
                    broadAt[1] = broadMinY - 6;
                    broadAt[2] = broadMaxX - broadMinX + 12;
                    broadAt[3] = broadMaxY - broadMinY + 12;
                    skipCollisionQueries =
                        !collisionGrid.anyForeignAt(
                            collisionOrd
                        );
                }
                else if (broadOk && collisionTree !== null) {
                    var broadProbe = collisionTree.probe;
                    broadProbe.x = broadMinX - 6;
                    broadProbe.y = broadMinY - 6;
                    broadProbe.w = broadMaxX - broadMinX + 12;
                    broadProbe.h = broadMaxY - broadMinY + 12;
                    skipCollisionQueries =
                        !collisionIndex.some(broadProbe, collisionTree.broad);
                    broadProbe.w = 10;
                    broadProbe.h = 10;
                }
            }

            /* cos/sin of 2*PI*i/len from a table per point count (same expression, so the
             * same values): 2 trig calls per point per frame for every jelly cell before.
             * Looked up once per cell, not once per point. */
            var _lmTrig = this.jellyTrig(len);
            /* per-cell invariants read once, not once per point (same values: nothing in
             * the loop changes them) */
            var trigC = _lmTrig.c, trigS = _lmTrig.s;
            var cellX = this.x, cellY = this.y, cellSize = this.size;
            var isVirus = this.isVirus;
            var spike = isVirus ? (defaultSettings.virusSpikesSize || 6) : 0;
            var maxRad = 0;
            /* the point of each grid question goes in its array at (see the broad phase) */
            var gridTouchesAt = collisionGrid && !skipCollisionQueries ? collisionGrid.touchesAt : null;
            var gridAt = collisionGrid ? collisionGrid.at : null;

            for (
                var pointIndex = 0;
                pointIndex < len;
                pointIndex++
            ) {
                var curO =
                    pointIndex * 3;

                var curX =
                    jp[curO];

                var curY =
                    jp[curO + 1];

                var curRl =
                    jp[curO + 2];

                /* neighbours without a modulo (point i - 1 is already this step's) */
                var prevRl =
                    jp[
                        (pointIndex > 0
                            ? pointIndex - 1
                            : len - 1) * 3 + 2
                    ];

                var nextRl =
                    jp[
                        (pointIndex + 1 < len
                            ? pointIndex + 1
                            : 0) * 3 + 2
                    ];


                /*
                 * Collision pressure against jelly points belonging to
                 * OTHER cells.
                 */
                var affected =
                    false;

                if (
                    gridTouchesAt !== null &&
                    gridAt !== null
                ) {
                    gridAt[0] =
                        curX;
                    gridAt[1] =
                        curY;
                    affected =
                        gridTouchesAt(
                            collisionOrd
                        );
                }
                else if (
                    collisionIndex &&
                    collisionTree !== null &&
                    !skipCollisionQueries
                ) {
                    // Reuse one probe rect and predicate (no per-point allocations).
                    collisionTree.probe.x = curX - 5;
                    collisionTree.probe.y = curY - 5;
                    collisionTree.at.x = curX;
                    collisionTree.at.y = curY;

                    affected =
                        collisionIndex.some(
                            collisionTree.probe,
                            collisionTree.test
                        );
                }


                var vel =
                    velocity[
                        pointIndex
                    ];

                if (
                    affected
                ) {
                    anyAffected = true;
                    /*
                     * Push the perimeter inward where another cell is touching.
                     */
                    vel =
                        Math.min(
                            vel,
                            0
                        ) - 1;

                    velocity[
                        pointIndex
                    ] = vel;
                }


                curRl +=
                    vel;

                curRl =
                    Math.max(
                        curRl,
                        0
                    );


                /*
                 * Elastic attraction back toward the interpolated cell size.
                 */
                curRl =
                    (
                        9 *
                        curRl +
                        cellSize
                    ) /
                    10;


                /*
                 * Jelly smoothing MUST use both neighboring radii (the old LM
                 * code ignored nextRl, which killed the wave propagation).
                 */
                var newRl =
                    (
                        prevRl +
                        nextRl +
                        8 *
                        curRl
                    ) /
                    10;

                jp[curO + 2] =
                    newRl;


                /*
                 * Delta-style virus jaggedness: every second perimeter point
                 * extends outward, wobbling with the simulated base radius.
                 */
                var renderRadius =
                    isVirus &&
                    (
                        pointIndex &
                        1
                    ) ===
                        0
                        ? newRl + spike
                        : newRl;


                /*
                 * maxPointRad is used for skin sizing: the rendered radius,
                 * virus extension included.
                 */
                if (
                    renderRadius >
                    maxRad
                ) {
                    maxRad =
                        renderRadius;
                }


                jp[curO] =
                    cellX +
                    trigC[pointIndex] *
                    renderRadius;

                jp[curO + 1] =
                    cellY +
                    trigS[pointIndex] *
                    renderRadius;
            }

            this.maxPointRad =
                maxRad;

            this._lmJellyTouching =
                anyAffected;
            this._lmJellyCX = this.x;
            this._lmJellyCY = this.y;
            this._lmJellyHeld = false;
        };

        /* cos/sin of 2*PI*i/len, one shared table per point count (built once per count). */
        /** @this {LmCell} @param {number} len @returns {{ c: Float64Array, s: Float64Array }} */
        this.jellyTrig = function (this: LmCell, len: number): LmJellyTrigTable {
            var _lmTrig: LmJellyTrigTable | undefined = window._lmJellyTrig && window._lmJellyTrig[len];
            if (!_lmTrig) {
                window._lmJellyTrig = window._lmJellyTrig || {};
                _lmTrig = { c: new Float64Array(len), s: new Float64Array(len) };
                for (var _lmTi = 0; _lmTi < len; _lmTi++) {
                    _lmTrig.c[_lmTi] = Math.cos(2 * Math.PI * _lmTi / len);
                    _lmTrig.s[_lmTi] = Math.sin(2 * Math.PI * _lmTi / len);
                }
                window._lmJellyTrig[len] = _lmTrig;
            }
            return _lmTrig;
        };

        /* Lay the points out around (cx, cy) at the radii movePoints() last gave them (rl,
         * plus the virus spike on even points), with the same expressions as the end of
         * movePoints(): around the step's own centre this gives back exactly the points
         * that step left. Changes no radius, velocity or point count. */
        /** @this {LmCell} @param {number} cx @param {number} cy */
        this.placeJellyPoints = function (this: LmCell, cx: number, cy: number) {
            var len = this.jellySync();
            if (len === 0) return;
            var jp = /** @type {number[]} */ (this._lmJp!); /* packed by jellySync (len > 0) */
            var _lmTrig = this.jellyTrig(len);
            var isVirus = this.isVirus;
            for (var i = 0; i < len; i++) {
                var o = i * 3;
                var renderRadius = jp[o + 2];
                if (isVirus && (i & 1) === 0) {
                    renderRadius += (defaultSettings.virusSpikesSize || 6);
                }
                jp[o] = cx + _lmTrig.c[i] * renderRadius;
                jp[o + 1] = cy + _lmTrig.s[i] * renderRadius;
            }
        };

        /* Jelly level of detail (LM.prepareJellyCells): a cell only a few pixels across on the
         * screen takes no jelly step and is no collider. Its perimeter stays this frame's: the
         * point count updateNumPoints gives it (the same on both sides of the threshold), every
         * radius its size and every velocity 0, laid out round around its centre. Every drawer
         * reads it as a current perimeter (the PixiJS jelly packer needs one for every drawn
         * cell, or the frame goes to Canvas2D). Grown past the threshold, the jelly steps on
         * from this rest, with no burst. */
        /** @this {LmCell} */
        this.jellyRest = function (this: LmCell) {
            this.updateNumPoints();
            var len = this.jellySync();
            var vel = this.pointsVel;
            if (len === 0 || !vel) return;
            if (vel.length > len) vel.length = len;
            var jp = /** @type {number[]} */ (this._lmJp!); /* packed by jellySync (len > 0) */
            var size = this.size;
            for (var i = 0; i < len; i++) {
                jp[i * 3 + 2] = size;
                vel[i] = 0;
            }
            this.placeJellyPoints(this.x, this.y);
            this.maxPointRad = this.isVirus ? size + (defaultSettings.virusSpikesSize || 6) : size;
            this._jellyFrameId = drawRender._jellyFrameId;
            this._lmJellyTouching = false;
            this._lmJellyHeld = false;
            this._lmJellyCX = this._lmJellyCY = NaN;
        };

        /*
         * Packed perimeter (see the constructor). jellySync() before the packed values are
         * read: an array put in this.points from outside (records with x, y, rl) or one whose
         * length changed is taken over (jellyAdopt). Returns the point count.
         * Other readers keep using this.points: each record is a view of its slot.
         */
        /** @this {LmCell} @returns {number} */
        this.jellySync = function (this: LmCell): number {
            var pts = this.points;
            if (pts && pts === this._lmJa && pts.length === this._lmJn) return this._lmJn;
            return this.jellyAdopt();
        };
        /* Copy the records of this.points into the packed slots, then make each record a view
         * of its slot (a record that is not already this cell's view of that slot is
         * replaced in the array; its values are those it had). */
        /** @this {LmCell} @returns {number} */
        this.jellyAdopt = function (this: LmCell): number {
            var pts = this.points;
            this._lmJa = pts || null;
            this._lmJn = 0;
            if (!pts) return 0;
            var n = pts.length, i: number, p: LmJellyPoint;
            /* read all first: the records may be views of this cell's own slots */
            var tmp: Float64Array | undefined = LM._lmJellyAdoptTmp;
            if (!tmp || tmp.length < n * 3) tmp = LM._lmJellyAdoptTmp = new Float64Array(Math.max(n * 3, 384));
            for (i = 0; i < n; i++) {
                p = pts[i];
                tmp[i * 3] = p ? p.x : NaN;
                tmp[i * 3 + 1] = p ? p.y : NaN;
                tmp[i * 3 + 2] = p ? p.rl : NaN;
            }
            var buf = this.jellyCap(n);
            for (i = 0; i < n * 3; i++) buf[i] = tmp[i];
            var View = this.jellyPointType();
            for (i = 0; i < n; i++) {
                p = pts[i];
                if (!(p instanceof View && p._c === this && p._i === i)) pts[i] = this.jellyBind(i);
            }
            this._lmJn = n;
            return n;
        };
        /* the packed array with room for n points (grown by doubling, values kept; filled
         * with NaN, a double, so it stays an array of unboxed doubles) */
        /** @this {LmCell} @param {number} n @returns {number[]} */
        this.jellyCap = function (this: LmCell, n: number): number[] {
            var b = this._lmJp;
            if (b && b.length >= n * 3) return b;
            if (!b) b = this._lmJp = [];
            var c = 8;
            while (c < n) c *= 2;
            while (b.length < c * 3) b.push(NaN);
            return b;
        };
        /* The point record type, one per window: x, y and rl read and write slot _i of the
         * cell _c; a detached record (_c null: retired to the pool) keeps its last values. */
        /** @this {LmCell} */
        this.jellyPointType = function (this: LmCell): LmJellyViewConstructor {
            var View: LmJellyViewConstructor | undefined = LM._lmJellyPointType;
            if (View) return View;
            View = function LmJellyPoint(this: LmJellyViewStorage) {
                this._c = null;
                this._i = 0;
                this._x = 0;
                this._y = 0;
                this._rl = 0;
                this.parent = null;
            } as ((this: LmJellyViewStorage) => void) & LmJellyViewConstructor;
            /* a bound record's cell has its packed array (jellyBind comes after jellyCap) */
            var slot = /** @param {number} k @param {'_x' | '_y' | '_rl'} own */ function (k: number, own: '_x' | '_y' | '_rl') {
                return {
                    enumerable: true,
                    get: /** @this {LmJellyView} @returns {number} */ function (this: LmJellyView): number { var c = this._c; return c !== null ? /** @type {number[]} */ (c._lmJp!)[this._i * 3 + k] : this[own]; },
                    set: /** @this {LmJellyView} @param {number} v */ function (this: LmJellyView, v: number) { var c = this._c; if (c !== null) /** @type {number[]} */ (c._lmJp!)[this._i * 3 + k] = v; else this[own] = v; }
                };
            };
            Object.defineProperties(View.prototype, { x: slot(0, '_x'), y: slot(1, '_y'), rl: slot(2, '_rl') });
            LM._lmJellyPointType = View;
            return View;
        };
        /* a record for slot i of this cell, from the shared pool when it has one */
        /** @this {LmCell} @param {number} i @returns {LmJellyView} */
        this.jellyBind = function (this: LmCell, i: number): LmJellyView {
            var View = this.jellyPointType();
            var pool: LmJellyView[] = window._lmJellyPointPool || (window._lmJellyPointPool = []);
            var p = pool.pop();
            if (!(p instanceof View)) p = new View();
            p._c = this;
            p._i = i;
            p.parent = this;
            return p;
        };
        /* A record leaves the perimeter: it keeps its values, holds no cell (never retain the
         * old logical cell) and goes back to the bounded pool. */
        /** @this {LmCell} @param {LmJellyView | null | undefined} p */
        this.jellyRetire = function (this: LmCell, p: LmJellyView | null | undefined) {
            /* only a record bound to this cell: a detached (already pooled) or another cell's
             * record is never pushed into the pool a second time */
            if (!p || p._c !== this) return;
            var c = p._c;
            if (c && c._lmJp) {
                var o = p._i * 3;
                p._x = c._lmJp[o];
                p._y = c._lmJp[o + 1];
                p._rl = c._lmJp[o + 2];
            }
            p._c = null;
            p.parent = null;
            var pool: LmJellyView[] = window._lmJellyPointPool || (window._lmJellyPointPool = []);
            if (pool.length < 8192) pool.push(p);
        };
        /* drop the whole perimeter: its records go back to the pool, points and the packed
         * count are empty (velocities are the caller's) */
        /** @this {LmCell} */
        this.jellyClear = function (this: LmCell) {
            var pts = this.points;
            if (!pts) return;
            this.jellySync();
            for (var i = 0; i < pts.length; i++) this.jellyRetire(pts[i] as LmJellyView);
            pts.length = 0;
            this._lmJn = 0;
        };
        /* Liquid physics (#126): exactly n perimeter points, the packed array returned for the
         * caller to fill (values of kept slots stay, new slots hold their last values). Records
         * leave or join through the shared pool, as in updateNumPoints; no velocity is kept. */
        /** @this {LmCell} @param {number} n @returns {number[]} */
        this.jellyFit = function (this: LmCell, n: number): number[] {
            var pts = this.points || (this.points = []);
            var len = this.jellySync();
            var buf = this.jellyCap(n);
            if (len !== n) {
                for (var i = len - 1; i >= n; i--) this.jellyRetire(pts[i] as LmJellyView);
                if (len > n) pts.length = n;
                for (i = len; i < n; i++) pts.push(this.jellyBind(i));
                this._lmJa = pts;
                this._lmJn = n;
            }
            return buf;
        };
    }).call(ogarbasicassembly.prototype);
})();

/* RA-06-02: the transformed perimeter's packed positions must agree with the angular
 * slots that placeJellyPoints and movePoints will next use. The callers have already
 * moved x/y and the last step centre. For a reflection on an integral angular grid,
 * swap values, not the bound point views (their indices must stay fixed).
 * An odd grid on an X reflection, or a scale change, cannot represent that geometry
 * exactly with Jelly's radius and fixed angles (server sizes do not scale).
 * Settle just this perimeter at its new centre, keeping its point count and pool.
 * Liquid uses the same point storage but no pointsVel; its own transform epoch owns it. */
function lmJellyReindexAfterTransform(cell: LmCell, kx: number, ky: number, x: number, y: number): void {
    var pts = cell.points, vel = cell.pointsVel;
    if (!pts || pts.length < 3 || !vel || vel.length !== pts.length || typeof cell.placeJellyPoints !== 'function') return;
    if (Math.abs(kx - 1) < 1e-8 && Math.abs(ky - 1) < 1e-8) return;
    var n = pts.length, flipX = kx < 0, flipY = ky < 0;
    var exact = Math.abs(Math.abs(kx) - 1) < 1e-8 && Math.abs(Math.abs(ky) - 1) < 1e-8 &&
        (!flipX || n % 2 === 0);
    if (exact) {
        for (var i = 0; i < n; i++) {
            var j = ((flipX ? n / 2 - i : i) * (flipY ? -1 : 1) + n) % n;
            if (j <= i) continue;
            var a = pts[i], b = pts[j], px = a.x, py = a.y, rl = a.rl, v = vel[i];
            a.x = b.x; a.y = b.y; a.rl = b.rl; vel[i] = vel[j];
            b.x = px; b.y = py; b.rl = rl; vel[j] = v;
        }
        return;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(cell.size)) return;
    for (var i = 0; i < n; i++) { pts[i].rl = cell.size; vel[i] = 0; }
    cell.placeJellyPoints(x, y);
    cell.maxPointRad = cell.size + (cell.isVirus ? (defaultSettings.virusSpikesSize || 6) : 0);
    cell._lmJellyTouching = false;
    cell._lmJellyHeld = false;
    cell._lmJellyCX = cell._lmJellyCY = NaN;
}

window._lmCore_cell_jelly = true;
