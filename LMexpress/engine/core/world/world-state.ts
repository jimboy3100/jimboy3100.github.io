// @ts-check
/* world-state.js — World/legendmod base state, jelly prep, quadtree.
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (integrity..chatableServer).
 */
(function () {
    var LM = window.legendmod;
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(LM, {
        integrity: true,
        quadtree: null,
        /*
         * ═══════════════════════════════════════════════════════════
         * JELLY PHYSICS — FRAME PREPARATION (pass 1 of the frame)
         * ═══════════════════════════════════════════════════════════
         *
         * Build/resize the perimeter of every jelly cell drawn this frame
         * and collect them in out (reused array) for updateQuadtree() and
         * movePoints().
         *
         * Cells neither renderer draws (the skip rules of Cell.draw and
         * the GPU cell packers: multibox copies hidden as invisible, small
         * bots while hideSmallBots is on) get no physics and are no
         * colliders: they used to be simulated every frame and dented the
         * drawn cells they overlap (a hidden multibox copy sits exactly on
         * the shown one). Their points are dropped (back to the shared pool),
         * so a cell shown again starts from a round perimeter like a new cell
         * instead of one left from long ago.
         *
         * Multibox / Full Map: a hidden copy remembers the copy it sat behind
         * (_lmMbTwin, kept as _lmJellyFrom after the link is dropped). When it
         * is drawn in that copy's place it starts with that copy's perimeter
         * moved to its own centre, so the wobble and dents go on instead of
         * snapping round (seedJellyCell), if that copy is still a copy of it
         * (jellyFromOk). Without other connections nothing is linked and this
         * costs nothing.
         *
         * hold: a frame between two jelly steps (jellyStepDue): perimeters
         * keep their point count until the next step; only a cell without
         * one gets its round start perimeter. On a step, a perimeter moved
         * by such frames is first put back where its last step left it, so
         * the step starts from exactly the points it would have at 60 Hz.
         */
        /** @param {LmCell[]} cells @param {LmCell[]} out @param {boolean} hold @param {number} pad */
        prepareJellyCells: function (
            cells: LmCell[],
            out: LmCell[],
            hold: boolean,
            pad: number
        ) {
            out.length = 0;
            /* this pass, for the one taker per shape of jellyFromOk */
            this._lmJellyPass = (this._lmJellyPass || 0) + 1;

            var hideSmall =
                !!this.hideSmallBots;

            /*
             * Level of detail: a cell whose radius on the screen is under 3.5 px
             * (cell.size * scale: a tiny cell, or any cell far zoomed out) gets no
             * jelly step and is no collider: its wobble and dents are under a pixel
             * there. It keeps a round perimeter at rest of this frame (jellyRest),
             * which every drawer draws like a jelly one; the PixiJS jelly packer
             * needs a perimeter for every drawn cell. It steps again from 4 px
             * (hysteresis: a cell at the threshold does not switch every frame).
             * An unusable scale leaves every cell to the jelly.
             */
            var lodScale =
                Number(drawRender.scale);
            var lod =
                lodScale > 0 &&
                isFinite(lodScale);

            for (
                var i = 0;
                i < cells.length;
                i++
            ) {
                var cell =
                    cells[i];

                if (
                    !cell ||
                    cell.removed ||
                    cell.isFood ||
                    typeof cell
                        .updateNumPoints !==
                        "function"
                ) {
                    continue;
                }

                if (
                    cell.invisible === true ||
                    (
                        hideSmall &&
                        cell.size <= 36
                    )
                ) {
                    var jellyTo =
                        cell._lmMbTwin;

                    if (
                        cell.points &&
                        cell.points.length
                    ) {
                        /* drawn last frame, now hidden behind a copy with no
                         * perimeter yet: that copy takes this shape */
                        if (
                            jellyTo &&
                            jellyTo.invisible !== true &&
                            !jellyTo.removed &&
                            !(jellyTo.points && jellyTo.points.length)
                        ) {
                            if (this.seedJellyCell(jellyTo, cell)) jellyTo._lmJellyFrom = null;
                        }

                        /* the dropped records go back to the shared pool (the copy above took
                         * its own from it); no index is queried before the next step rebuilds it */
                        cell.jellyClear();

                        if (cell.pointsVel) {
                            cell.pointsVel.length = 0;
                        }
                    }
                    cell._lmJellyHeld = false;
                    cell._lmJellyCX = cell._lmJellyCY = NaN;

                    if (jellyTo || cell._lmJellyFrom) {
                        cell._lmJellyFrom = jellyTo || null;
                        /* which observation it hid behind (connection, socket generation, raw
                         * id): a recycled or reconnected cell object gives no shape later */
                        if (jellyTo) {
                            cell._lmJellyFromSrc = typeof jellyTo.spectator === 'number' && jellyTo.spectator > 0 ? jellyTo.spectator : 0;
                            cell._lmJellyFromGen = jellyTo._lmGen;
                            cell._lmJellyFromRaw = jellyTo._lmRawId;
                        }
                    }

                    continue;
                }


                if (
                    !this.jellyInView(cell, pad)
                ) {
                    continue;
                }

                if (lod && typeof cell.jellyRest === "function") {
                    var screenRadius =
                        cell.size * lodScale;
                    cell._lmJellyRest =
                        cell._lmJellyRest
                            ? screenRadius < 4
                            : screenRadius < 3.5;
                    if (cell._lmJellyRest) {
                        /* round anyway: no shape is taken from a hidden copy */
                        cell._lmJellyFrom = null;
                        try {
                            cell.jellyRest();
                        }
                        catch (
                            jellyRestError
                        ) {
                            console.error(
                                "[JELLY PHYSICS] jellyRest failed:",
                                cell.id,
                                jellyRestError
                            );
                        }
                        continue;
                    }
                }


                var hasPerimeter =
                    !!(
                        cell.points &&
                        cell.points.length >= 3 &&
                        cell.pointsVel &&
                        cell.pointsVel.length === cell.points.length
                    );

                /* drawn in place of the copy it was hidden behind last frame */
                if (!hasPerimeter && cell._lmJellyFrom) {
                    var jellyFrom =
                        cell._lmJellyFrom;

                    cell._lmJellyFrom = null;
                    hasPerimeter =
                        this.jellyFromOk(cell, jellyFrom) &&
                        this.seedJellyCell(cell, jellyFrom);
                }

                if (hold && hasPerimeter) {
                    out.push(cell);
                    continue;
                }

                if (hold) {
                    /* a start perimeter of this frame, not one a step left */
                    cell._lmJellyHeld = false;
                    cell._lmJellyCX = cell._lmJellyCY = NaN;
                }
                else if (cell._lmJellyHeld) {
                    cell._lmJellyHeld = false;
                    if (hasPerimeter && typeof cell.placeJellyPoints === "function") {
                        cell.placeJellyPoints(cell._lmJellyCX, cell._lmJellyCY);
                    }
                }

                try {
                    cell
                        .updateNumPoints();
                }
                catch (
                    jellyPointCountError
                ) {
                    console.error(
                        "[JELLY PHYSICS] updateNumPoints failed:",
                        cell.id,
                        jellyPointCountError
                    );

                    continue;
                }


                /*
                 * Only valid current-frame point sets participate.
                 *
                 * Viruses ARE included.
                 *
                 * updateNumPoints() forces viruses to 100 points.
                 */
                if (
                    cell.points &&
                    cell.points.length >=
                        3 &&
                    cell.pointsVel &&
                    cell.pointsVel.length ===
                        cell.points.length
                ) {
                    out.push(
                        cell
                    );
                }
            }

            return out;
        },
        /* The view test of the deformed perimeters (Jelly and Liquid): the cell's own isInView,
         * widened by pad, the Expanding Land deformation cull pad of the renderer (it draws
         * cells up to ~700 from their position): the same widened test as its GL cull. */
        /** @param {LmCell} cell @param {number} pad @returns {boolean} */
        jellyInView: function (cell: LmCell, pad: number): boolean {
            var inView =
                true;

            if (
                typeof cell
                    .isInView ===
                    "function"
            ) {
                try {
                    inView =
                        cell
                            .isInView();
                    if (!inView && pad > 0) {
                        inView = cell.id > 0 &&
                            cell.x + cell.size + 40 + pad > this.camMinX &&
                            cell.y + cell.size + 40 + pad > this.camMinY &&
                            cell.x - cell.size - 40 - pad < this.camMaxX &&
                            cell.y - cell.size - 40 - pad < this.camMaxY;
                    }
                }
                catch (
                    jellyViewError
                ) {
                    /*
                     * Rendering must not die merely because one
                     * visibility helper threw.
                     */
                    inView =
                        true;
                }
            }
            return inView;
        },
        /*
         * The copy a cell hid behind (_lmJellyFrom) is a link from an earlier frame. Its shape
         * is taken only while it is still that observation (same connection, socket generation
         * and raw id as when the link was made), is not drawn itself (two drawn copies: the
         * match broke, they are two cells), is not hidden behind another copy (that one takes
         * the shape) and gave its shape to no other cell in this pass (one source, one taker).
         * seedJellyCell then checks kind, size, name and place.
         */
        /** @param {LmCell} cell @param {LmCell | null | undefined} from @returns {boolean} */
        jellyFromOk: function (cell: LmCell, from: LmCell | null | undefined): boolean {
            if (!from || from === cell) return false;
            if ((typeof from.spectator === 'number' && from.spectator > 0 ? from.spectator : 0) !== cell._lmJellyFromSrc ||
                from._lmGen !== cell._lmJellyFromGen || from._lmRawId !== cell._lmJellyFromRaw) {
                return false;
            }
            if (!from.removed && from.invisible !== true) return false;
            if (from.invisible === true && from._lmMbTwin && from._lmMbTwin !== cell) return false;
            if (from._lmJellyGaveP === this._lmJellyPass) return false;
            from._lmJellyGaveP = this._lmJellyPass;
            return true;
        },
        /*
         * Give cell the perimeter of from, another connection's copy of the
         * same cell, moved by the centre difference: same radii, velocities
         * and point count (updateNumPoints adjusts the count on the next
         * step). Point records come from the shared pool; this runs once per
         * hand-over, not per frame. Refused for a copy that is not at the
         * same place (a recycled cell object), of another kind (virus,
         * ejected), size or server name.
         * Returns whether cell has a perimeter now.
         */
        /** @param {LmCell} cell @param {LmCell} from @returns {boolean} */
        seedJellyCell: function (cell: LmCell, from: LmCell): boolean {
            var src = from.points, srcVel = from.pointsVel;
            var n = src ? src.length : 0;
            if (
                cell === from ||
                n < 3 ||
                !srcVel ||
                srcVel.length !== n ||
                !cell.isVirus !== !from.isVirus ||
                !cell.isEjected !== !from.isEjected
            ) {
                return false;
            }
            /* the same cell as the twin match sees it: size within 10 % (at least 4) and the
             * same server name when both have one */
            var ra = cell.targetSize > 0 ? cell.targetSize : cell.size;
            var rb = from.targetSize > 0 ? from.targetSize : from.size;
            if (!(Math.abs(ra - rb) <= Math.max(4, 0.1 * Math.max(ra, rb)))) return false;
            if (cell._lmSrvName && from._lmSrvName && cell._lmSrvName !== from._lmSrvName) return false;
            var dx = cell.x - from.x, dy = cell.y - from.y;
            var r = cell.size > from.size ? cell.size : from.size;
            /* also false for NaN */
            if (!(dx * dx + dy * dy <= r * r)) return false;
            var points = cell.points || (cell.points = []);
            var vel = cell.pointsVel || (cell.pointsVel = []);
            var i, o;
            /* a short start set (fewer than 3 points) goes back to the pool */
            cell.jellyClear();
            vel.length = 0;
            from.jellySync();
            /* from has n >= 3 points: jellySync packed them */
            var sb = /** @type {number[]} */ ((from._lmJp) as number[]), db = cell.jellyCap(n);
            for (i = 0; i < n; i++) {
                o = i * 3;
                db[o] = sb[o] + dx;
                db[o + 1] = sb[o + 1] + dy;
                db[o + 2] = sb[o + 2];
                points.push(cell.jellyBind(i));
                vel.push(srcVel[i]);
            }
            cell._lmJn = n;
            /* around this frame's centre, as its own last step would lay it */
            if (typeof cell.placeJellyPoints === "function") cell.placeJellyPoints(cell.x, cell.y);
            cell.maxPointRad = from.maxPointRad || 0;
            /* not a perimeter its own step left */
            cell._lmJellyHeld = false;
            cell._lmJellyCX = cell._lmJellyCY = NaN;
            return true;
        },
        /*
         * Jelly cadence. One jelly step (random wave, collision dents, pull
         * back to the cell size) moves the perimeter by a fixed amount, made
         * for 60 steps a second. A step on every displayed frame made the
         * jelly wobble and dent 2-2.4 times as fast on 120/144 Hz screens, at
         * 2-2.4 times the cost. Steps are due 60 times a second, at most one
         * per frame and with no catch-up, so a 60 Hz screen (also with frame
         * time jitter) and every slow frame still step on each frame exactly
         * as before. now: the frame's time (requestAnimationFrame time) in
         * milliseconds.
         */
        /** @param {number} now @returns {boolean} */
        jellyStepDue: function (now: number): boolean {
            var stepMs = 1000 / 60;
            var last = this._lmJellyClock;
            this._lmJellyClock = now;
            /* first frame, or the clock went back or is not a number */
            if (last === undefined || !(now - last >= 0)) {
                this._lmJellyAcc = 0;
                return true;
            }
            var acc = (this._lmJellyAcc || 0) + Math.min(now - last, 1000);
            /* within a quarter step: frames of a 60 Hz screen that come a bit early still step */
            if (acc < stepMs * 0.75) {
                this._lmJellyAcc = acc;
                return false;
            }
            acc -= stepMs;
            this._lmJellyAcc = acc > stepMs ? stepMs : acc;
            return true;
        },
        /*
         * A frame between two jelly steps: each prepared perimeter keeps the
         * shape of its last step and is laid out around the cell's current
         * centre, so cells still move smoothly on every frame. The next step
         * puts it back first (prepareJellyCells).
         */
        /** @param {LmCell[]} cells */
        holdJellyCells: function (
            cells: LmCell[]
        ) {
            var frameId =
                drawRender._jellyFrameId;

            for (
                var i = 0;
                i < cells.length;
                i++
            ) {
                var cell =
                    cells[i];

                if (
                    !cell ||
                    cell.removed ||
                    typeof cell
                        .placeJellyPoints !==
                        "function"
                ) {
                    continue;
                }

                try {
                    cell.placeJellyPoints(cell.x, cell.y);
                    cell._jellyFrameId = frameId;
                    /* only a step's own perimeter is put back on the next step */
                    if (isFinite(cell._lmJellyCX) && isFinite(cell._lmJellyCY)) cell._lmJellyHeld = true;
                }
                catch (
                    jellyHoldError
                ) {
                    console.error(
                        "[JELLY PHYSICS] holdJellyCells failed:",
                        cell.id,
                        jellyHoldError
                    );
                }
            }
        },
        /** @param {LmCell[]} cells */
        updateQuadtree: function (
            cells: LmCell[]
        ) {
            /*
             * ═══════════════════════════════════════════════════════════
             * JELLY POINT COLLISION QUADTREE
             * ═══════════════════════════════════════════════════════════
             *
             * Input must be the CURRENT FRAME'S already-prepared jelly
             * cells, not the entire stale LM.cells collection.
             */


            var renderScale =
                Number(
                    drawRender.scale
                );


            if (
                !isFinite(
                    renderScale
                ) ||
                renderScale <=
                    0
            ) {
                /*
                 * Never divide by zero or NaN during resize / reconnect.
                 */
                renderScale =
                    0.01;
            }


            var canvasWidth =
                Number(
                    drawRender
                        .canvasWidth
                ) ||
                1;

            var canvasHeight =
                Number(
                    drawRender
                        .canvasHeight
                ) ||
                1;


            var w =
                canvasWidth /
                renderScale;

            var h =
                canvasHeight /
                renderScale;


            var centerX =
                Number(
                    this.viewX
                );

            var centerY =
                Number(
                    this.viewY
                );


            if (
                !isFinite(
                    centerX
                )
            ) {
                centerX =
                    0;
            }

            if (
                !isFinite(
                    centerY
                )
            ) {
                centerY =
                    0;
            }


            var x =
                centerX -
                w /
                2;

            var y =
                centerY -
                h /
                2;


            /*
             * Empty frame = no jelly collision structure. Also empty the
             * global point grid: nulling the pointer alone left it holding
             * the last scene's points (and through them their cells).
             */
            if (
                !cells ||
                !cells.length
            ) {
                this.clearJellyIndex();

                return;
            }


            /*
             * ═══════════════════════════════════════════════════════════
             * POINT GRID FAST PATH (wasm_quadtree.js)
             * ═══════════════════════════════════════════════════════════
             *
             * Packed typed-array grid, complete (no point or result limit);
             * movePoints() asks it LM.quadtree.touchesAt(ord) per point (x, y in .at).
             */
            if (
                typeof WasmQuadTree !==
                    "undefined" &&
                WasmQuadTree &&
                WasmQuadTree.ready &&
                typeof WasmQuadTree
                    .rebuild ===
                    "function" &&
                typeof WasmQuadTree
                    .some ===
                    "function"
            ) {
                try {
                    if (
                        WasmQuadTree.rebuild(
                            x,
                            y,
                            w,
                            h,
                            cells
                        )
                    ) {
                        /*
                         * The grid itself is the index: it has both
                         * LM.quadtree.some(aabb, callback) and the
                         * touches()/ordOf() questions movePoints() uses.
                         */
                        this.quadtree =
                            WasmQuadTree;

                        if (!this._lmJellyVisHook) this.hookJellyIndexHidden();

                        return;
                    }
                }
                catch (
                    wasmQuadtreeError
                ) {
                    /*
                     * The JS PointQuadTree fallback remains authoritative.
                     * A rebuild that threw half way still holds points of
                     * this and the previous scene: let them go.
                     */
                    try { WasmQuadTree.clear(); } catch (e) { }
                }
            }


            /*
             * ═══════════════════════════════════════════════════════════
             * JAVASCRIPT FALLBACK
             * ═══════════════════════════════════════════════════════════
             */
            if (
                typeof PointQuadTree ===
                    "undefined"
            ) {
                /*
                 * Do not crash the frame if the optional quadtree helper has
                 * failed to load.
                 *
                 * movePoints() already handles LM.quadtree === null.
                 */
                this.quadtree =
                    null;

                return;
            }


            this.quadtree =
                new PointQuadTree(
                    x,
                    y,
                    w,
                    h,
                    32
                );


            /*
             * Insert only valid CURRENT point objects.
             */
            for (
                var cellIndex = 0;
                cellIndex <
                    cells.length;
                cellIndex++
            ) {
                var cell =
                    cells[
                        cellIndex
                    ];


                if (
                    !cell ||
                    cell.removed ||
                    cell.isFood ||
                    !cell.points ||
                    cell.points.length <
                        3
                ) {
                    continue;
                }

                /* the records are views of the packed perimeter (an array put there from
                 * outside is taken over first, so movePoints() moves these records) */
                if (typeof cell.jellySync === "function") cell.jellySync();


                for (
                    var pointIndex = 0;
                    pointIndex <
                        cell.points.length;
                    pointIndex++
                ) {
                    var point =
                        cell.points[
                            pointIndex
                        ];


                    if (
                        !point ||
                        !isFinite(
                            point.x
                        ) ||
                        !isFinite(
                            point.y
                        )
                    ) {
                        continue;
                    }


                    /*
                     * Collision filtering inside movePoints() depends on:
                     *
                     *      item.parent !== self
                     *
                     * Reassert ownership here because point arrays may have
                     * been resized and their containing cell object may have
                     * come from the object pool.
                     */
                    point.parent =
                        cell;


                    this.quadtree
                        .insert(
                            point
                        );
                }
            }
        },
        /* The point grid (WasmQuadTree) is one global object that keeps references to the
         * points it indexed, and through point.parent to their cells. Empty it whenever no
         * jelly frame will rebuild it soon (world flushed, empty scene, jelly off, failed
         * build, hidden tab), also when LM.quadtree already points elsewhere or is null.
         * Its typed buffers stay allocated for the next build. */
        clearJellyIndex: function () {
            if (typeof WasmQuadTree !== "undefined" && WasmQuadTree && typeof WasmQuadTree.clear === "function") {
                try { WasmQuadTree.clear(); } catch (e) { }
            }
            this.quadtree = null;
        },
        /* A hidden tab gets no animation frames, so the last scene would stay indexed until
         * the tab is shown again. Every jelly frame rebuilds the grid before using it, so
         * emptying it here changes nothing visible. Installed once, on the first grid build. */
        hookJellyIndexHidden: function () {
            this._lmJellyVisHook = true;
            if (typeof document === "undefined" || !document || typeof document.addEventListener !== "function") return;
            var self = this;
            document.addEventListener("visibilitychange", function () {
                if (!document.hidden) return;
                self.clearJellyIndex();
                /* Liquid's slots let go of their cells; the frame after the tab is shown starts calm */
                if (self._lmLqRt) self.clearLiquid([]);
                /* the frame's jelly list is refilled at the start of every jelly frame */
                if (typeof drawRender !== "undefined" && drawRender && drawRender._jellyCellsScratch) drawRender._jellyCellsScratch.length = 0;
            });
        },
        /*
         * ═══════════════════════════════════════════════════════════
         * LIQUID PHYSICS (#126)
         * ═══════════════════════════════════════════════════════════
         *
         * The third cell physics (cellPhysicsMode 'liquid'): a material response drawn
         * on the cells, never a game force (positions, sizes, collisions and input are
         * untouched). Every drawn non-food cell gets a closed contour in the shared
         * packed perimeter (cell.points, jellyFit), so the PixiJS jelly meshes, the skin
         * clip and the labels draw it as they draw a jelly perimeter. Nothing of Jelly
         * runs: no movePoints, point grid, random wave or copied donor shapes.
         *
         * Up to 256 drawn cells at least 20 px across on the screen, each a current observation
         * of its source (liquidProven), hold a slot (own cells first, then the cells that held
         * one last frame, then the largest; a new cell 1.25 times the radius of the smallest
         * other one holding a slot takes it, at most 8 a frame): a damped
         * oscillator of one internal displacement q, a second harmonic, pressure, spin
         * and four impulses, stepped at a fixed 1/60 s (at most 3 steps a frame; a frame
         * over 100 ms is dropped; the contour is interpolated between two steps). Its
         * inputs are only what the client observed: the accepted positions of the world updates
         * that committed (liquidMotionOpen .. liquidMotionCommit: per source, at its receive time),
         * the eats of the main connection (liquidEat), a
         * virus' accepted growth (targetSize) and the overlap of two drawn cells of one source. The other cells
         * get a round contour. A source, socket generation or display transform change
         * settles the slot; a gap over 0.35 s or a speed beyond the clamp restarts only
         * the motion history; a replay runs on the recording's clock (lmReplayClockMs, neutral
         * without one or during a seek) and Practice on its simulation's ticks (LMPractice.liquidClockMs),
         * so a paused replay or run freezes the material; the system's reduced
         * motion preference draws every contour round. A contour keeps the area of the round
         * cell (pi R^2) within the membrane limit. A proven map wall (liquidBounds: the rectangle,
         * or Expanding Land's circle) flattens the side of a main-connection cell facing it (more while
         * the cell or the wall itself closes in: liquidWallMotion), and
         * no ray of its contour reaches past max(base, the wall) (liquidCaps, liquidCapFit).
         * Confirmed own pops and popsplits (mergetimer.js: liquidPop, liquidPiece) and virus shots
         * (liquidShot) move their real parents and pieces only, within the same limits.
         */
        _lmLqK: {
            step: 1 / 60,
            maxSteps: 3,
            maxFrameMs: 100,
            sampleGap: 0.35,
            minSample: 1 / 240,
            minRadius: 4,
            velocityTau: 0.09,
            accelerationTau: 0.12,
            maxVelocity: 14,
            maxAcceleration: 50,
            omega: 10,
            zeta: 0.55,
            accelerationGain: 1.2,
            maxOffset: 0.3,
            maxInternalSpeed: 3,
            maxSpin: 3.2,
            spinResponse: 2.4,
            spinDecay: 5.2,
            pressureDecay: 6,
            maxPressure: 1,
            membraneLimit: 0.16,
            membraneTau: 0.08,
            /* the time constant of the contact vector's blend (#126 A24) */
            contactTau: 0.08,
            /* two cells sliding past each other (#126 A26 §7): their deepest contact's tangential
             * relative speed (radii a second) turns each one's material, times this */
            contactShear: 1,
            /* A mother virus (#126 A27 §3.1: the renderer's own class, render-pixi-cell-pack.js
             * _lmGlVirus / setMass: mother colours over 220 mass, kept from 200 to 220) is heavier and
             * calmer: its oscillator runs at (1 - motherSlow) of omega (frequency 0.75, relaxation
             * 1.33 times), eased over motherTau seconds when the class changes. */
            motherSlow: 0.25,
            motherTau: 0.15,
            maxImpulses: 4,
            impulseKick: 1.4,
            maxContact: 0.1,
            sleepEpsilon: 0.0005,
            maxSlots: 256,
            pairCap: 4096,
            minDiameter: 20,
            /* the admission swap (#126 A24): with every slot taken, a new cell at least swapRatio
             * times the radius of the smallest other cell holding one takes its slot, at most
             * swapCap a frame (own cells take one from any other cell, as before) */
            swapRatio: 1.25,
            swapCap: 8,
            /* An own split and an own feed (owner: "very slight", a professional game): a short
             * membrane bulge only, no interior push, spin or pressure, so the cell's place, size
             * (the contour keeps pi R^2), mass text and skin read as before. 0.06 and 0.04 are 6 %
             * and 4 % of a cell eat's bulge (1) and below a pellet's (0.1): at most 0.06 x 0.16 x
             * 1.4 = 1.3 % (split) and 0.9 % (feed) of the radius, fading as (1 - age / life)^2 over
             * 0.22 s and 0.16 s (no overshoot). Only on a cell at least 48 px across on the screen
             * (smaller ones would show it as noise); at most 16 new ejected cells looked at per update. */
            splitAmp: 0.06,
            splitLife: 0.22,
            feedAmp: 0.04,
            feedLife: 0.16,
            reactMinDiameter: 48,
            feedCap: 16,
            /* the eats of one main world update held until it commits (#126 A24, A28 §7: liquidEatStage) */
            eatCap: 64,
            /* The map wall (#126 A26 §3, A28 §2): the side of a cell facing a proven wall flattens
             * from wallBand (the gap to it in radii, gap = distance / R - 1) and fully wallRange
             * further in, at most wallMax of the radius (one wall; an approach at speed adds up to
             * half of it, wallApproach per radius a second); it eases in at wallAttack and out at
             * wallRelease per second; sliding along it turns the material (wallShear). Render only. */
            wallBand: 0.035,
            wallRange: 0.12,
            wallMax: 0.06,
            wallApproach: 0.25,
            wallAttack: 16,
            wallRelease: 6,
            wallShear: 0.8,
            /* The wall's own motion (#126 A28 §2: Expanding Land's border shrinking or growing, a moved
             * rectangle): two accepted border changes at most wallMotionGap seconds apart give its speed
             * (world units a second, on the frame clock), held until that long without a change (then
             * none: the border itself is never extrapolated). A wall coming at a cell adds to its
             * approach as the cell's own speed does; a receding one adds nothing. */
            wallMotionGap: 0.6,
            /* Virus and pop events (#126 A26 §4-§6), on the frame clock (ms; a replay's recording clock):
             * - a confirmed own pop (mergetimer.js 'pop': an own cell ate a virus and its pieces add up)
             *   of a parent that itself ate a virus within popWindow: the parent's membrane bulges
             *   toward its pieces (popAmp, popLife) and its material flows there (popKick / 2), its
             *   pressure halves; each piece holding a slot (now or within pieceWait) takes the
             *   parent's phase (one parent only) and a push along its launch, popKick x sqrt(its
             *   mass share) (the group's energy, never per piece); any other pop: an ordinary split;
             * - a confirmed own split within popSplitWindow of that pop (a popsplit): a stronger bulge
             *   (popSplitAmp) and a surge toward the pieces (popSplitKick, shared by them too);
             * - a virus shot (a virus' accepted radius dropped by about the mass of a new virus at
             *   its edge in one main update): the parent bulges toward it (shotAmp, shotLife), its
             *   pressure released and a recoil (shotRecoil), the new virus starts in its phase with
             *   a push along its launch (shotKick). At most pieceCap queued pieces. */
            popWindow: 1000,
            popAmp: 0.35,
            popLife: 0.5,
            popKick: 1.6,
            popSplitWindow: 1500,
            popSplitAmp: 0.25,
            popSplitKick: 1,
            pieceWait: 300,
            pieceCap: 16,
            shotAmp: 0.45,
            shotLife: 0.35,
            shotRecoil: 0.5,
            shotKick: 0.8
        },
        _lmLqRt: null,
        /* the last token given to a world update's accepted motion (liquidMotionOpen): never reset,
         * so a token of an older update or runtime never closes a newer one */
        _lmLqMsn: 0,
        /* the runtime of the Liquid frames (made on the first one, dropped by clearLiquid) */
        /** @returns {LmLiquidRuntime} */
        liquidStart: function (): LmLiquidRuntime {
            var mm: MediaQueryList | null = null;
            try { mm = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null; } catch (e) { mm = null; }
            var rt: LmLiquidRuntime = {
                slots: [], free: [], live: [], cand: [], order: [], feed: [],
                frame: 0, clock: NaN, acc: 0, alpha: 1, stamp: 0, calm: mm, dom: 0,
                wk: 0, wl: 0, wt: 0, wr: 0, wb: 0, wcx: 0, wcy: 0, wa: 0,
                wpk: 0, wep: -1, wat: NaN, wg: new Float64Array(8),
                cap: new Float64Array(128), fix: new Uint8Array(128), pieces: [], pn: 0, eats: [], en: 0,
                mq: [], mn: 0, mtk: 0, msrc: -1, mgen: -1, mat: 0, mb: new Float64Array(10), mok: 0
            };
            for (var pi = 0; pi < this._lmLqK.pieceCap; pi++) rt.pieces.push({ cell: null, src: 0, gen: 0, x: 0, y: 0, amp: 0, kick: 0, ph: NaN, until: 0, vnr: -1, xf: 0 });
            for (var ei = 0; ei < this._lmLqK.eatCap; ei++) rt.eats.push({ eater: null, es: null, est: 0, kind: 0, vs: null, vst: 0, sx: 0, sy: 0, size: 0, player: false, tok: 0 });
            this._lmLqRt = rt;
            if (!this._lmJellyVisHook) this.hookJellyIndexHidden();
            return rt;
        },
        /* a new slot (at most maxSlots in a runtime; kept and reused until clearLiquid) */
        /** @param {LmLiquidRuntime} rt @returns {LmLiquidSlot} */
        liquidSlotNew: function (rt: LmLiquidRuntime): LmLiquidSlot {
            var imp: LmLiquidImpulse[] = [];
            for (var i = 0; i < this._lmLqK.maxImpulses; i++) imp.push({ x: 0, y: 0, strength: 0, age: 0, life: 0 });
            var s: LmLiquidSlot = {
                cell: null, stamp: 0, seen: 0, src: 0, gen: 0, xf: 0, xv: 0, velAt: 0, px: 0, py: 0, size: 0, sampled: false,
                vx: 0, vy: 0, ax: 0, ay: 0, qx: 0, qy: 0, ux: 0, uy: 0, oldQx: 0, oldQy: 0,
                phase: 0, oldPhase: 0, spin: 0, pressure: 0, oldPressure: 0,
                h2c: 0, h2s: 0, oldH2c: 0, oldH2s: 0, contactX: 0, contactY: 0, contactStrength: 0,
                impulses: imp, impulseCount: 0, awake: false,
                x: 0, y: 0, rad: 0, l: 0, r: 0, t: 0, b: 0, cx: 0, cy: 0, cs: 0, co: -1,
                mx: 0, my: 0, mp: 0,
                wall: new Float64Array(15), wnx: 0, wny: 0,
                virAt: NaN, popAt: NaN, fed: 0, csh: 0,
                t2c: 0, t2s: 0, k2c: 0, k2s: 0, mom: 0, mt: 0,
                mk: 0, msx: 0, msy: 0, ok: 0, oc: 0, ost: 0, osrc: -1, ogen: -1, oxf: 0, oxv: 0, ox: 0, oy: 0, oat: 0
            };
            rt.slots.push(s);
            return s;
        },
        /* the visual dynamics at rest (the motion history stays) */
        /** @param {LmLiquidSlot} s */
        liquidRest: function (s: LmLiquidSlot) {
            s.ax = s.ay = s.qx = s.qy = s.ux = s.uy = 0;
            s.oldQx = s.oldQy = s.spin = s.pressure = s.oldPressure = 0;
            s.h2c = s.h2s = s.oldH2c = s.oldH2s = 0;
            s.contactX = s.contactY = s.contactStrength = 0;
            s.k2c = s.k2s = 0;
            s.oldPhase = s.phase;
            s.impulseCount = 0;
            s.mx = s.my = s.mp = 0;
            s.awake = false;
        },
        /* at rest and without motion history: the next velocity sample starts it again */
        /** @param {LmLiquidSlot} s */
        liquidReset: function (s: LmLiquidSlot) {
            this.liquidRest(s);
            /* the wall contact (#126 A26) starts again from the next frame's geometry, no kick */
            s.wall.fill(0);
            s.wnx = s.wny = 0;
            /* no virus or pop evidence crosses a new life, source or clock */
            s.virAt = s.popAt = NaN;
            s.fed = 0;
            s.cs = s.cx = s.cy = s.csh = s.t2c = s.t2s = 0;
            s.mom = s.mt = 0;
            s.vx = s.vy = 0;
            s.sampled = false;
        },
        /* the source of a cell: 0 the main connection, else its spectator connection */
        /** @param {LmCell} cell @returns {number} */
        liquidSrc: function (cell: LmCell): number {
            return typeof cell.spectator === 'number' && cell.spectator > 0 ? cell.spectator : 0;
        },
        /* the continuity keys of a slot: source, socket generation and the display transform
         * epochs of that source and of the main view (mb-twins.js: Rotate Map, reprojection) */
        /** @param {LmLiquidSlot} s @param {LmCell} cell */
        liquidKeys: function (s: LmLiquidSlot, cell: LmCell) {
            s.src = this.liquidSrc(cell);
            s.gen = cell._lmGen;
            s.xf = typeof _lmMbXfEp !== 'undefined' ? (_lmMbXfEp[s.src] || 0) : 0;
            s.xv = typeof _lmMbXfEpV !== 'undefined' ? _lmMbXfEpV : 0;
        },
        /* Is the cell a current observation of its source (#126 A24)? The frame's hide step says
         * its source contributes (_lmMbFeeds: verified, not stale or stalled, a whole world update on
         * its socket; not a draw-only or unverified unit, nor a passive tile's cell of an older
         * socket; the main connection always) and it is of its source's current socket generation
         * (_lmMbGenCurrent). Only such a cell holds a slot (samples, eats, the contact sweep); any
         * other is drawn round. */
        /** @param {LmCell} cell @returns {boolean} */
        liquidProven: function (cell: LmCell): boolean {
            return (typeof _lmMbFeeds !== 'function' || _lmMbFeeds(cell)) &&
                (typeof _lmMbGenCurrent !== 'function' || _lmMbGenCurrent(cell, this));
        },
        /* own cells first, then the larger (the admission order when slots run short) */
        /** @param {LmCell} a @param {LmCell} b @returns {number} */
        liquidRank: function (a: LmCell, b: LmCell): number {
            return ((b.isPlayerCell ? 1 : 0) - (a.isPlayerCell ? 1 : 0)) || (b.size - a.size);
        },
        /* the slot of cell, seen this frame, at rest */
        /** @param {LmLiquidRuntime} rt @param {LmLiquidSlot} s @param {LmCell} cell */
        liquidAdmit: function (rt: LmLiquidRuntime, s: LmLiquidSlot, cell: LmCell) {
            this.liquidReset(s);
            s.cell = cell;
            cell._lmLq = s;
            s.stamp = ++rt.stamp;
            s.seen = rt.frame;
            this.liquidKeys(s, cell);
            s.velAt = 0;
            /* no accepted position of the slot's earlier cell (liquidMotionCommit) reaches this one */
            s.mk = s.ok = s.oc = 0;
            s.size = cell.targetSize;
            /* a fixed start phase per slot life (golden angle): no random numbers */
            s.phase = (s.stamp * 2.399963229728653) % (2 * Math.PI);
            s.oldPhase = s.phase;
        },
        /** @param {LmLiquidRuntime} rt @param {LmLiquidSlot} s */
        liquidRelease: function (rt: LmLiquidRuntime, s: LmLiquidSlot) {
            var c = s.cell;
            if (!c) return;
            if (c._lmLq === s) c._lmLq = null;
            s.cell = null;
            rt.free.push(s);
        },
        /* A cell finds every slot taken: the smallest other cell of this frame (smaller than below,
         * when given) gives its slot up (it is drawn round). Returns the freed slot or null. */
        /** @param {LmLiquidRuntime} rt @param {number} [below] @returns {LmLiquidSlot | null} */
        liquidEvict: function (rt: LmLiquidRuntime, below?: number): LmLiquidSlot | null {
            var live = rt.live, at = -1, min = below === undefined ? Infinity : below;
            for (var i = 0; i < live.length; i++) {
                var c = live[i].cell;
                if (c && !c.isPlayerCell && c.size < min) { min = c.size; at = i; }
            }
            if (at < 0) return null;
            var s = live[at];
            live[at] = live[live.length - 1];
            live.length--;
            this.liquidRelease(rt, s);
            return rt.free.pop() || null;
        },
        /* Live play (#126 A10, A25 §2-4): the newest accepted position of the cell that committed
         * (liquidMotionCommit) since the last frame, at its update's receive time, into the motion
         * history (liquidTrack). Only one of the slot's own life (stamp) and of the source, socket
         * generation and display transforms the slot is keyed to now: a position of another
         * source, an older socket or another transform is never set against this one. Nothing
         * of lmObsVelocity (its times are when the packets were handled). */
        /** @param {LmLiquidSlot} s @param {LmCell} cell */
        liquidAccepted: function (s: LmLiquidSlot, cell: LmCell) {
            if (!s.ok || s.ok === s.oc) return;
            s.oc = s.ok;
            if (s.ost !== s.stamp || s.osrc !== s.src || s.ogen !== s.gen || s.oxf !== s.xf || s.oxv !== s.xv) return;
            this.liquidTrack(s, cell, s.oat, s.ox, s.oy);
        },
        /* An accepted position (x, y) of the cell at time at into the motion history: in live play
         * a committed world update's (liquidAccepted, its receive time), in a replay and in
         * Practice (#126 A25) the target position (targetX, targetY: the last world update
         * handled) on the recording's or the simulation's clock (lmReplayClockMs,
         * LMPractice.liquidClockMs: another playback speed would scale handling times; Practice
         * feeds up to four ticks at one wake). The first position, a step back of the clock or a
         * gap starts the history again without a kick; one clock time gives one sample. */
        /** @param {LmLiquidSlot} s @param {LmCell} cell @param {number} at @param {number} x @param {number} y */
        liquidTrack: function (s: LmLiquidSlot, cell: LmCell, at: number, x: number, y: number) {
            if (!(at > 0) || at === s.velAt || !isFinite(x) || !isFinite(y)) return;
            if (!(s.velAt > 0) || at < s.velAt) {
                s.px = x; s.py = y; s.velAt = at;
                s.vx = s.vy = s.ax = s.ay = 0;
                s.sampled = false;
                return;
            }
            var prev = s.velAt, dt = at - prev;
            this.liquidSample(s, cell, at, (x - s.px) / dt, (y - s.py) / dt);
            if (s.velAt !== prev) { s.px = x; s.py = y; }
        },
        /* One velocity sample (world units per ms) at time at (ms) into the slot's filter. */
        /** @param {LmLiquidSlot} s @param {LmCell} cell @param {number} at @param {number} wx @param {number} wy */
        liquidSample: function (s: LmLiquidSlot, cell: LmCell, at: number, wx: number, wy: number) {
            var K = this._lmLqK;
            var R = cell.size > K.minRadius ? cell.size : K.minRadius;
            var nx = wx * 1000 / R, ny = wy * 1000 / R;
            var speed = Math.sqrt(nx * nx + ny * ny);
            var dt = (at - s.velAt) / 1000;
            /* too close to the last sample: wait for a reliable interval */
            if (s.sampled && s.velAt > 0 && dt > 0 && dt < K.minSample) return;
            var prev = s.velAt;
            s.velAt = at;
            if (!isFinite(speed) || speed > K.maxVelocity * 2.5) {
                s.vx = s.vy = s.ax = s.ay = 0;
                s.sampled = false;
                return;
            }
            if (speed > K.maxVelocity) { nx *= K.maxVelocity / speed; ny *= K.maxVelocity / speed; }
            if (!s.sampled || !(prev > 0) || !(dt > 0) || dt > K.sampleGap) {
                s.vx = nx; s.vy = ny; s.ax = s.ay = 0;
                s.sampled = true;
                return;
            }
            var ovx = s.vx, ovy = s.vy;
            var w = -Math.expm1(-dt / K.velocityTau);
            s.vx += (nx - s.vx) * w;
            s.vy += (ny - s.vy) * w;
            var ax = (s.vx - ovx) / dt, ay = (s.vy - ovy) / dt;
            var a = Math.sqrt(ax * ax + ay * ay);
            if (a > K.maxAcceleration) { ax *= K.maxAcceleration / a; ay *= K.maxAcceleration / a; }
            var wa = -Math.expm1(-dt / K.accelerationTau);
            s.ax += (ax - s.ax) * wa;
            s.ay += (ay - s.ay) * wa;
            var den = ovx * ovx + ovy * ovy;
            var turn = (ovx * s.vy - ovy * s.vx) / ((den > 0.5 ? den : 0.5) * dt);
            turn = turn > K.maxSpin ? K.maxSpin : turn < -K.maxSpin ? -K.maxSpin : (turn || 0);
            /* the turn acts over the time between the samples (not per sample) */
            var spin = s.spin + turn * K.spinResponse * dt;
            s.spin = spin > K.maxSpin ? K.maxSpin : spin < -K.maxSpin ? -K.maxSpin : spin;
            s.awake = true;
        },
        /* An impulse at the direction (x, y) (cell radii, at most 1 long) of strength -1..1
         * (positive: the membrane bulges there) living life seconds. Nearby recent impulses of
         * one sign merge; with four alive the weakest gives way to a stronger one. */
        /* press: the share of the interior pressure it adds (1; 0 for a membrane bulge only) */
        /** @param {LmLiquidSlot} s @param {number} x @param {number} y @param {number} strength @param {number} life @param {number} [press] */
        liquidImpulse: function (s: LmLiquidSlot, x: number, y: number, strength: number, life: number, press?: number) {
            var pk = press === undefined ? 1 : press;
            var K = this._lmLqK;
            if (!isFinite(x) || !isFinite(y) || !isFinite(strength) || !(life > 0)) return;
            var len = Math.sqrt(x * x + y * y);
            if (len > 1) { x /= len; y /= len; }
            var amp = strength > 1 ? 1 : strength < -1 ? -1 : strength;
            if (Math.abs(amp) < 0.0001) return;
            life = life < 0.06 ? 0.06 : life > 0.7 ? 0.7 : life;
            var index = -1, weakest = Infinity, i: number, p: LmLiquidImpulse;
            for (i = 0; i < s.impulseCount; i++) {
                p = s.impulses[i];
                if (p.age < 0.09 && p.strength * amp > 0 && (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y) < 0.18) {
                    var w = Math.abs(amp) / (Math.abs(p.strength) + Math.abs(amp));
                    p.x += (x - p.x) * w;
                    p.y += (y - p.y) * w;
                    var sum = p.strength + amp;
                    p.strength = sum > 1 ? 1 : sum < -1 ? -1 : sum;
                    /* the merged bulge lives on for the newer impulse's life, at most 0.7 s */
                    var left = p.age + life;
                    p.life = left > p.life ? (left < 0.7 ? left : 0.7) : p.life;
                    this.liquidFill(s, Math.abs(amp) * 0.25 * pk);
                    s.awake = true;
                    return;
                }
                var rest = Math.abs(p.strength) * Math.max(0, 1 - p.age / p.life);
                if (rest < weakest) { weakest = rest; index = i; }
            }
            if (s.impulseCount < K.maxImpulses) index = s.impulseCount++;
            else if (Math.abs(amp) <= weakest) {
                /* four stronger directions are alive: this one adds only its share of pressure (#126
                 * A26 §6 chain absorption: the strongest directions kept, the rest scalar) */
                this.liquidFill(s, Math.abs(amp) * 0.25 * pk);
                if (pk > 0) s.awake = true;
                return;
            }
            p = s.impulses[index] as LmLiquidImpulse;
            p.x = x; p.y = y; p.strength = amp; p.age = 0; p.life = life;
            this.liquidFill(s, Math.abs(amp) * 0.45 * pk);
            s.awake = true;
        },
        /* Pressure added as a saturating union (#126 A26 §6, A27 §5.2): p + (max - p) a, a within 0..1,
         * so successive eats saturate toward maxPressure instead of stacking (one eat from rest: a). */
        /** @param {LmLiquidSlot} s @param {number} a */
        liquidFill: function (s: LmLiquidSlot, a: number) {
            if (!(a > 0)) return;
            var M = this._lmLqK.maxPressure;
            s.pressure += (M - s.pressure) * (a < 1 ? a : 1);
        },
        /* One fixed step (dt at most 1/60 s) of a slot: the contact vector eased toward the
         * frame's deepest one (cx, cy times cs; #126 A24: a blend over contactTau, never a snap to
         * a peak or a sudden turn; it fades the same way when the contact ends), the semi-implicit
         * damped oscillator driven by the acceleration, spin and pressure decay, the second
         * harmonic toward the displacement and away from the strongest contact, impulse
         * ageing, then sleep (the velocity history stays for the next sample). */
        /** @param {LmLiquidSlot} s @param {number} dt */
        liquidStep: function (s: LmLiquidSlot, dt: number) {
            var K = this._lmLqK;
            /* The wall contact (#126 A26 §3): each wall's value eases toward this frame's target
             * (liquidWall), fast in and slower out, even while the slot sleeps: a cell resting on a
             * wall keeps its flattened side without waking the oscillator (no repeated kick). Only
             * a changing value or a slide along a wall wakes it; the slide turns the material. */
            var W = s.wall, wake = false, shear = 0;
            if (W[0] + W[1] + W[2] + W[3] + W[4] + W[5] + W[6] + W[7] + W[8] + W[9] + W[10] + W[11] + W[12] + W[13] + W[14] > 0) {
                var wIn = -Math.expm1(-K.wallAttack * dt), wOut = -Math.expm1(-K.wallRelease * dt);
                for (var wi = 0; wi < 5; wi++) {
                    var wv = W[wi] as number, wg = W[wi + 10] as number;
                    W[wi + 5] = wv;
                    var nv = wv + (wg - wv) * (wg > wv ? wIn : wOut);
                    if (wg === 0 && nv < K.sleepEpsilon) nv = 0;
                    W[wi] = nv;
                    if (Math.abs(wg - nv) > 1e-4) wake = true;
                }
                /* the slide: the walls' normals crossed with the velocity, by how pressed each is */
                if (s.sampled) {
                    shear = ((W[1] as number) - (W[0] as number)) * s.vy - ((W[3] as number) - (W[2] as number)) * s.vx +
                        (W[4] as number) * (s.wnx * s.vy - s.wny * s.vx);
                    shear *= K.wallShear / K.wallMax;
                    if (Math.abs(shear) > 0.01) wake = true;
                    else shear = 0;
                }
            }
            if (s.cs > 0 || wake) s.awake = true;
            if (!s.awake) return;
            /* a cell sliding past its deepest contact turns too (#126 A26 §7) */
            if (s.cs > 0 && s.csh !== 0) shear += (s.csh > K.maxSpin ? K.maxSpin : s.csh < -K.maxSpin ? -K.maxSpin : s.csh) * K.contactShear;
            if (shear !== 0) {
                var sp = s.spin + shear * dt;
                s.spin = sp > K.maxSpin ? K.maxSpin : sp < -K.maxSpin ? -K.maxSpin : sp;
            }
            s.oldQx = s.qx; s.oldQy = s.qy; s.oldPhase = s.phase;
            s.oldPressure = s.pressure; s.oldH2c = s.h2c; s.oldH2s = s.h2s;
            var cw = -Math.expm1(-dt / K.contactTau);
            var ox = s.contactX * s.contactStrength, oy = s.contactY * s.contactStrength;
            var tx = ox + (s.cx * s.cs - ox) * cw, ty = oy + (s.cy * s.cs - oy) * cw;
            var clen = Math.sqrt(tx * tx + ty * ty);
            if (clen > 1e-10 && isFinite(clen)) {
                s.contactStrength = clen < K.maxContact ? clen : K.maxContact;
                s.contactX = tx / clen; s.contactY = ty / clen;
            }
            else s.contactStrength = s.contactX = s.contactY = 0;
            /* every contact of the frame as one second-harmonic tensor (#126 A27 §4.1): opposite
             * contacts squeeze along their axis even where their directions cancel; contacts all
             * round cancel (no round shrink); within maxContact, blended like the vector */
            var t2c = s.t2c, t2s = s.t2s, t2 = Math.sqrt(t2c * t2c + t2s * t2s);
            if (t2 > K.maxContact) { t2c *= K.maxContact / t2; t2s *= K.maxContact / t2; }
            s.k2c += (t2c - s.k2c) * cw;
            s.k2s += (t2s - s.k2s) * cw;
            if (Math.abs(s.k2c) + Math.abs(s.k2s) < 1e-10) s.k2c = s.k2s = 0;
            /* a mother virus' calmer material, eased in and out */
            s.mom += (s.mt - s.mom) * -Math.expm1(-dt / K.motherTau);
            if (Math.abs(s.mt - s.mom) < 1e-6) s.mom = s.mt;
            var om = K.omega * (1 - K.motherSlow * s.mom);
            var k = om * om, d = 2 * K.zeta * om;
            s.ux += (-k * s.qx - d * s.ux - K.accelerationGain * s.ax) * dt;
            s.uy += (-k * s.qy - d * s.uy - K.accelerationGain * s.ay) * dt;
            var mag = Math.sqrt(s.ux * s.ux + s.uy * s.uy);
            if (mag > K.maxInternalSpeed) { s.ux *= K.maxInternalSpeed / mag; s.uy *= K.maxInternalSpeed / mag; }
            s.qx += s.ux * dt;
            s.qy += s.uy * dt;
            mag = Math.sqrt(s.qx * s.qx + s.qy * s.qy);
            if (mag > K.maxOffset) {
                s.qx *= K.maxOffset / mag;
                s.qy *= K.maxOffset / mag;
                var outward = (s.ux * s.qx + s.uy * s.qy) / (K.maxOffset * K.maxOffset);
                if (outward > 0) { s.ux -= outward * s.qx; s.uy -= outward * s.qy; }
            }
            var decayA = Math.exp(-dt / K.accelerationTau);
            s.ax *= decayA;
            s.ay *= decayA;
            s.spin *= Math.exp(-K.spinDecay * dt);
            var tau = 2 * Math.PI, ph = s.phase + s.spin * dt;
            s.phase = ph - tau * Math.floor(ph / tau);
            s.pressure *= Math.exp(-K.pressureDecay * dt);
            var q = Math.sqrt(s.qx * s.qx + s.qy * s.qy), hc = 0, hs = 0;
            if (q > 1e-6) {
                var ca = s.qx / q, cb = s.qy / q, amp = Math.min(K.membraneLimit * 0.8, q * 0.6);
                hc = amp * (ca * ca - cb * cb);
                hs = amp * (2 * ca * cb);
            }
            hc -= s.k2c;
            hs -= s.k2s;
            mag = Math.sqrt(hc * hc + hs * hs);
            if (mag > K.membraneLimit * 0.8) { hc *= K.membraneLimit * 0.8 / mag; hs *= K.membraneLimit * 0.8 / mag; }
            var w = -Math.expm1(-dt / K.membraneTau);
            s.h2c += (hc - s.h2c) * w;
            s.h2s += (hs - s.h2s) * w;
            for (var i = s.impulseCount - 1; i >= 0; i--) {
                var p = s.impulses[i] as LmLiquidImpulse;
                p.age += dt;
                if (p.age >= p.life) {
                    var last = --s.impulseCount;
                    s.impulses[i] = s.impulses[last] as LmLiquidImpulse;
                    s.impulses[last] = p;
                }
            }
            if (!isFinite(s.qx + s.qy + s.ux + s.uy + s.phase + s.h2c + s.h2s + s.pressure)) {
                this.liquidReset(s);
                return;
            }
            var activity = Math.abs(s.qx) + Math.abs(s.qy) + Math.abs(s.ux) + Math.abs(s.uy) +
                Math.abs(s.ax) + Math.abs(s.ay) + Math.abs(s.spin) + s.pressure +
                Math.abs(s.h2c) + Math.abs(s.h2s) + s.contactStrength + Math.abs(s.k2c) + Math.abs(s.k2s) + Math.abs(s.mt - s.mom);
            if (!s.impulseCount && activity < K.sleepEpsilon) {
                var vx = s.vx, vy = s.vy;
                this.liquidRest(s);
                s.vx = vx; s.vy = vy;
            }
        },
        /* The contacts of this frame's slots: a bounded sweep (sorted by left edge, at most
         * pairCap pairs) over the drawn cells of one source and socket generation, never
         * ejected mass. Each slot keeps its deepest shallow overlap (cx, cy toward the other
         * cell, cs the radius-scaled depth); deep overlap or containment is no membrane
         * contact. Past the pair budget no slot gets a contact this frame (no biased half). */
        /** @param {LmLiquidRuntime} rt */
        liquidContacts: function (rt: LmLiquidRuntime) {
            var K = this._lmLqK, live = rt.live, ord = rt.order, i: number, j: number, s: LmLiquidSlot;
            ord.length = 0;
            for (i = 0; i < live.length; i++) {
                s = live[i] as LmLiquidSlot;
                s.cs = 0; s.cx = 0; s.cy = 0; s.co = -1; s.csh = 0; s.t2c = s.t2s = 0;
                var c = s.cell;
                if (!c || c.isEjected || !(c.size > 0) || !isFinite(c.x) || !isFinite(c.y)) continue;
                s.x = c.x; s.y = c.y; s.rad = c.size;
                s.l = c.x - c.size; s.r = c.x + c.size; s.t = c.y - c.size; s.b = c.y + c.size;
                ord.push(s);
            }
            var n = ord.length;
            if (n < 2) return;
            /* heap sort by left edge, then stamp: in place, no allocation */
            for (i = (n >> 1) - 1; i >= 0; i--) this.liquidSink(ord, i, n);
            for (var end = n - 1; end > 0; end--) {
                s = ord[0] as LmLiquidSlot;
                ord[0] = ord[end] as LmLiquidSlot;
                ord[end] = s;
                this.liquidSink(ord, 0, end);
            }
            var pairs = 0, over = false;
            outer: for (i = 0; i < n; i++) {
                var a = ord[i] as LmLiquidSlot;
                for (j = i + 1; j < n; j++) {
                    var b = ord[j] as LmLiquidSlot;
                    if (b.l >= a.r) break;
                    if (pairs >= K.pairCap) { over = true; break outer; }
                    pairs++;
                    this.liquidPair(a, b);
                }
            }
            if (over) for (i = 0; i < n; i++) { s = ord[i] as LmLiquidSlot; s.cs = 0; s.co = -1; s.csh = 0; s.t2c = s.t2s = 0; }
        },
        /** @param {LmLiquidSlot[]} ord @param {number} i @param {number} end */
        liquidSink: function (ord: LmLiquidSlot[], i: number, end: number) {
            for (;;) {
                var j = 2 * i + 1;
                if (j >= end) return;
                var x = ord[j] as LmLiquidSlot, y: LmLiquidSlot;
                if (j + 1 < end) {
                    y = ord[j + 1] as LmLiquidSlot;
                    if (x.l < y.l || (x.l === y.l && x.stamp < y.stamp)) { j++; x = y; }
                }
                y = ord[i] as LmLiquidSlot;
                if (!(y.l < x.l || (y.l === x.l && y.stamp < x.stamp))) return;
                ord[i] = x;
                ord[j] = y;
                i = j;
            }
        },
        /** @param {LmLiquidSlot} a @param {LmLiquidSlot} b */
        liquidPair: function (a: LmLiquidSlot, b: LmLiquidSlot) {
            if (a.src !== b.src || a.gen !== b.gen || b.t >= a.b || b.b <= a.t) return;
            var dx = b.x - a.x, dy = b.y - a.y, sum = a.rad + b.rad, d2 = dx * dx + dy * dy;
            if (!(d2 > 1e-12 && d2 < sum * sum)) return;
            var d = Math.sqrt(d2), pen = sum - d, small = a.rad < b.rad ? a.rad : b.rad;
            if (!(pen > 0 && pen < 0.24 * small)) return;
            var t = pen / (0.24 * small);
            var edge = t < 0.5 ? 2 * t : 2 * (1 - t);
            var env = edge * edge * (3 - 2 * edge);
            var nx = dx / d, ny = dy / d, max = this._lmLqK.maxContact;
            var sa = Math.min(max, 0.4 * pen / a.rad) * env, sb = Math.min(max, 0.4 * pen / b.rad) * env;
            /* the slide: the other's accepted velocity relative to this one (world units a second)
             * across the contact normal; the same turn for both (each surface dragged by the other) */
            var wx = (b.sampled ? b.vx * b.rad : 0) - (a.sampled ? a.vx * a.rad : 0);
            var wy = (b.sampled ? b.vy * b.rad : 0) - (a.sampled ? a.vy * a.rad : 0);
            var cr = (nx * wy - ny * wx) * env;
            /* each contact adds to both tensors (the axis, not the side: the same for both) */
            var c2 = nx * nx - ny * ny, s2 = 2 * nx * ny;
            a.t2c += sa * c2; a.t2s += sa * s2;
            b.t2c += sb * c2; b.t2s += sb * s2;
            if (sa > a.cs || (sa === a.cs && b.stamp < a.co)) { a.cx = nx; a.cy = ny; a.cs = sa; a.co = b.stamp; a.csh = cr / a.rad; }
            if (sb > b.cs || (sb === b.cs && a.stamp < b.co)) { b.cx = -nx; b.cy = -ny; b.cs = sb; b.co = a.stamp; b.csh = cr / b.rad; }
        },
        /*
         * The physical map wall of this frame (#126 A26 §3, A28 §2), in the coordinates the main
         * connection's cells are drawn in. Proof (else rt.wk 0: no wall response at all):
         * - the map owner (map-bounds.js) applied exactly a current server border of this socket:
         *   mapMinX..mapMaxY equal the agar.io full border (_lmFullBorderNow) or the last valid
         *   opcode 64 (_lmServerBorderNow), never a view rect, a provisional or an older socket's box;
         * - cells stay in that raw frame (world-cell-updates.js translateX/Y: Rotate Map mirrors
         *   about the border's centre, which maps the border and its inscribed circle onto
         *   themselves; a Rotate Map change re-keys every slot through _lmMbXfEpV);
         * - Expanding Land (isLegendWorld, after its beacon) is a circle (map-bounds.js: the server's
         *   map is circular, border diameter = 2 size / sqrt(pi)): centre the border's centre,
         *   radius half its side, a near-square border only; an Expanding Land socket without that
         *   proof gets no wall (never the rectangle's corners).
         * Battle Royale's zone, a map event's target, the camera, a viewport or a spectator tile
         * are never a wall. Only the main connection's cells (source 0) use it (liquidWall).
         */
        /** @param {LmLiquidRuntime} rt @param {boolean} cont */
        liquidBounds: function (rt: LmLiquidRuntime, cont: boolean) {
            /* the kind of wall the speed history is of (none: no history past this frame) */
            var kind = rt.wpk;
            rt.wk = 0;
            rt.wpk = 0;
            var full = typeof this._lmFullBorderNow === 'function' ? this._lmFullBorderNow() : null;
            var srv = typeof this._lmServerBorderNow === 'function' ? this._lmServerBorderNow() : null;
            var b = full && full.minX === this.mapMinX && full.minY === this.mapMinY && full.maxX === this.mapMaxX && full.maxY === this.mapMaxY ? full :
                srv && srv.minX === this.mapMinX && srv.minY === this.mapMinY && srv.maxX === this.mapMaxX && srv.maxY === this.mapMaxY ? srv : null;
            if (!b) return;
            var w = b.maxX - b.minX, h = b.maxY - b.minY;
            if (!(w >= 1 && h >= 1 && isFinite(w + h + b.minX + b.minY))) return;
            if (this.isLegendWorld === true || this.serverType === 'expandingland') {
                if (this.isLegendWorld !== true || Math.abs(w - h) > 0.01 * (w > h ? w : h)) return;
                rt.wk = 2;
                rt.wcx = (b.minX + b.maxX) / 2;
                rt.wcy = (b.minY + b.maxY) / 2;
                rt.wa = (w + h) / 4;
                this.liquidWallMotion(rt, b.epoch, cont, rt.wcx, rt.wcy, rt.wa, 0, kind);
                return;
            }
            rt.wk = 1;
            rt.wl = b.minX; rt.wt = b.minY; rt.wr = b.maxX; rt.wb = b.maxY;
            this.liquidWallMotion(rt, b.epoch, cont, rt.wl, rt.wt, rt.wr, rt.wb, kind);
        },
        /* The wall's speed (#126 A28 §2) from this frame's geometry g0..g3 (the rectangle's left, top,
         * right, bottom, or the circle's centre x, y and radius): rt.wg[0..3] the geometry of the last
         * accepted change, at rt.wat (frame clock ms), rt.wg[4..7] its speed. A new history (no speed)
         * at another kind of wall or border epoch (another connection), a frame not right after the
         * last (a stall, a replay's seek, a new clock domain) or after a world reset (clearLiquid);
         * an unchanged border (a duplicate) is no change. */
        /** @param {LmLiquidRuntime} rt @param {number} epoch @param {boolean} cont @param {number} g0 @param {number} g1 @param {number} g2 @param {number} g3 @param {number} kind */
        liquidWallMotion: function (rt: LmLiquidRuntime, epoch: number, cont: boolean, g0: number, g1: number, g2: number, g3: number, kind: number) {
            var G = rt.wg, at = rt.clock, gap = this._lmLqK.wallMotionGap;
            if (!cont || kind !== rt.wk || rt.wep !== epoch || !isFinite(at) || !isFinite(rt.wat)) {
                G[0] = g0; G[1] = g1; G[2] = g2; G[3] = g3;
                G[4] = G[5] = G[6] = G[7] = 0;
                rt.wpk = rt.wk; rt.wep = epoch; rt.wat = at;
                return;
            }
            rt.wpk = rt.wk;
            var since = (at - rt.wat) / 1000;
            if (g0 !== G[0] || g1 !== G[1] || g2 !== G[2] || g3 !== G[3]) {
                var ok = since > 0 && since <= gap;
                G[4] = ok ? (g0 - (G[0] as number)) / since : 0;
                G[5] = ok ? (g1 - (G[1] as number)) / since : 0;
                G[6] = ok ? (g2 - (G[2] as number)) / since : 0;
                G[7] = ok ? (g3 - (G[3] as number)) / since : 0;
                G[0] = g0; G[1] = g1; G[2] = g2; G[3] = g3;
                rt.wat = at;
            }
            else if (!(since <= gap)) G[4] = G[5] = G[6] = G[7] = 0;
        },
        /* The wall targets of a slot this frame (s.wall[10..14]: left, right, top, bottom, circle;
         * s.wnx, s.wny the circle's outward normal at the cell) from the drawn centre and radius.
         * A centre outside the wall, opposite walls pressed at once (a map hardly wider than the
         * cell), a cell at the arena's centre or filling it: no target (neutral, no side chosen). */
        /** @param {LmLiquidRuntime} rt @param {LmLiquidSlot} s @param {LmCell} cell */
        liquidWall: function (rt: LmLiquidRuntime, s: LmLiquidSlot, cell: LmCell) {
            var W = s.wall, R = cell.size, x = cell.x, y = cell.y;
            W[10] = W[11] = W[12] = W[13] = W[14] = 0;
            if (!rt.wk || s.src !== 0 || !(R > 0) || !isFinite(x) || !isFinite(y)) return;
            var vx = s.sampled ? s.vx : 0, vy = s.sampled ? s.vy : 0, G = rt.wg;
            /* the approach (radii a second): the cell's own speed toward a wall and the wall's toward
             * the cell (#126 A28 §2: rt.wg[4..7], liquidWallMotion), so a wall closing in on a resting
             * cell presses it more, never a receding one */
            if (rt.wk === 1) {
                if (!(x > rt.wl && x < rt.wr && y > rt.wt && y < rt.wb)) return;
                W[10] = this.liquidPress((x - rt.wl) / R - 1, -vx + (G[4] as number) / R);
                W[11] = this.liquidPress((rt.wr - x) / R - 1, vx - (G[6] as number) / R);
                W[12] = this.liquidPress((y - rt.wt) / R - 1, -vy + (G[5] as number) / R);
                W[13] = this.liquidPress((rt.wb - y) / R - 1, vy - (G[7] as number) / R);
                if (((W[10] as number) > 0 && (W[11] as number) > 0) || ((W[12] as number) > 0 && (W[13] as number) > 0)) W[10] = W[11] = W[12] = W[13] = 0;
                return;
            }
            var dx = x - rt.wcx, dy = y - rt.wcy, d = Math.sqrt(dx * dx + dy * dy);
            if (!(d < rt.wa) || d < 1e-6 * rt.wa || R > 0.9 * rt.wa) return;
            s.wnx = dx / d; s.wny = dy / d;
            /* the circle's point facing the cell moves out at its radius' speed plus its centre's along n */
            W[14] = this.liquidPress((rt.wa - d) / R - 1, vx * s.wnx + vy * s.wny - ((G[6] as number) + (G[4] as number) * s.wnx + (G[5] as number) * s.wny) / R);
        },
        /* the target of one wall: gap (distance / R - 1) within the band, more while approaching
         * it (approach: radii per second toward it) */
        /** @param {number} gap @param {number} approach @returns {number} */
        liquidPress: function (gap: number, approach: number): number {
            var K = this._lmLqK, f = (K.wallBand - gap) / K.wallRange;
            if (!(f > 0)) return 0;
            if (f > 1) f = 1;
            var a = approach > 0 ? approach * K.wallApproach : 0;
            return f * K.wallMax * (1 + (a > 0.5 ? 0.5 : a));
        },
        /* The per-ray reach of a contour near the wall (#126 A26 §3 "Wall contour and area"): ray i
         * may reach at most max(base, its distance to the wall) in radii (rt.cap), so the optional
         * shape never crosses the wall further than the round base polygon does (base: its
         * radius; the circle's distance solves |P + t u - C| = A, the stable form for b > 0).
         * Returns 0 (no ray near the wall), 1 (rt.cap set) or -1 (centre outside: the base only). */
        /** @param {LmLiquidRuntime} rt @param {LmCell} cell @param {number} n @param {Float64Array} C @param {Float64Array} S @param {number} base @returns {number} */
        liquidCaps: function (rt: LmLiquidRuntime, cell: LmCell, n: number, C: Float64Array, S: Float64Array, base: number): number {
            var R = cell.size, x = cell.x, y = cell.y, reach = R * (1 + this._lmLqK.membraneLimit), cap = rt.cap, i: number, m: number;
            if (!(R > 0) || !isFinite(x) || !isFinite(y)) return -1;
            if (rt.wk === 1) {
                var dl = x - rt.wl, dr = rt.wr - x, dt = y - rt.wt, db = rt.wb - y;
                if (!(dl > 0 && dr > 0 && dt > 0 && db > 0)) return -1;
                if (dl >= reach && dr >= reach && dt >= reach && db >= reach) return 0;
                for (i = 0; i < n; i++) {
                    var c = C[i] as number, sn = S[i] as number, e: number;
                    m = Infinity;
                    if (c < 0 ? dl < reach : dr < reach) { e = c < 0 ? dl / -c : dr / c; if (e < m) m = e; }
                    if (sn < 0 ? dt < reach : db < reach) { e = sn < 0 ? dt / -sn : db / sn; if (e < m) m = e; }
                    m /= R;
                    cap[i] = m > base ? m : base;
                }
                return 1;
            }
            var px = x - rt.wcx, py = y - rt.wcy, d2 = px * px + py * py, q2 = rt.wa * rt.wa - d2;
            if (!(q2 > 0)) return -1;
            if (Math.sqrt(d2) + reach <= rt.wa) return 0;
            for (i = 0; i < n; i++) {
                var b = px * (C[i] as number) + py * (S[i] as number), root = Math.sqrt(b * b + q2);
                m = (b > 0 ? q2 / (root + b) : root - b) / R;
                cap[i] = m > base ? m : base;
            }
            return 1;
        },
        /* The area scale of a contour under the wall caps: rays past their cap are held at it and
         * the others scaled (k) so the area stays pi R^2 (the quadratic of the polygon area), at
         * most 6 rounds; buf[i * 3 + 2] the unscaled radii 1 + d * scale. Returns k (rt.fix marks
         * the held rays) or NaN when no such scale exists. */
        /** @param {LmLiquidRuntime} rt @param {number[]} buf @param {number} n @param {number} scale @param {number} k @param {number} St @returns {number} */
        liquidCapFit: function (rt: LmLiquidRuntime, buf: number[], n: number, scale: number, k: number, St: number): number {
            var cap = rt.cap, fix = rt.fix, i: number, j: number;
            for (i = 0; i < n; i++) fix[i] = 0;
            for (var round = 0; ; round++) {
                var more = false;
                for (i = 0; i < n; i++) {
                    if (!fix[i] && (1 + (buf[i * 3 + 2] as number) * scale) * k > (cap[i] as number)) { fix[i] = 1; more = true; }
                }
                if (!more) return k;
                if (round === 6) return NaN;
                var a2 = 0, b1 = 0, c0 = 0;
                for (i = 0; i < n; i++) {
                    j = i + 1 < n ? i + 1 : 0;
                    var ui = 1 + (buf[i * 3 + 2] as number) * scale, uj = 1 + (buf[j * 3 + 2] as number) * scale;
                    if (!fix[i] && !fix[j]) a2 += ui * uj;
                    else if (!fix[i]) b1 += ui * (cap[j] as number);
                    else if (!fix[j]) b1 += uj * (cap[i] as number);
                    else c0 += (cap[i] as number) * (cap[j] as number);
                }
                var rest = St - c0;
                if (a2 > 1e-12) {
                    var disc = b1 * b1 + 4 * a2 * rest;
                    if (!(disc >= 0)) return NaN;
                    k = (Math.sqrt(disc) - b1) / (2 * a2);
                }
                else if (b1 > 1e-12) k = rest / b1;
                else return NaN;
                if (!(k > 0) || !isFinite(k)) return NaN;
            }
        },
        /* An eat (the main connection's at its update's commit, liquidEatsCommit; a multibox unit's or
         * Full Map's from spect.js; only while Liquid runs): the eater's membrane bulges toward where
         * the victim was (sx, sy; vSize its size before the eat), by kind and mass ratio. Only an
         * eater holding a slot (and not removed since); nothing is queued here. */
        /** @param {LmCell} eater @param {LmCell} victim @param {number} sx @param {number} sy @param {number} vSize @param {boolean} wasPlayer */
        liquidEat: function (eater: LmCell, victim: LmCell, sx: number, sy: number, vSize: number, wasPlayer: boolean) {
            var vs = victim._lmLq;
            this.liquidEatOf(eater, this.liquidEatKind(victim), vs && vs.cell === victim ? vs : null, sx, sy, vSize, wasPlayer);
        },
        /* the kind of an eaten cell as liquidEatOf takes it (in its order): 1 a pellet, 2 ejected
         * mass, 3 a pickup (an Expanding Land potion), 4 a virus, 0 a body */
        /** @param {LmCell} victim @returns {number} */
        liquidEatKind: function (victim: LmCell): number {
            return victim.isFood ? 1 : victim.isEjected ? 2 : victim.isPotion === true ? 3 : victim.isVirus ? 4 : 0;
        },
        /* liquidEat from what was known of the victim when it was eaten (#134 LM-B05: a staged eat
         * keeps no victim object, which may be a pooled pellet made into another cell before the
         * commit): its kind (liquidEatKind) and its slot (vsl: null when it held none) */
        /** @param {LmCell} eater @param {number} kind @param {LmLiquidSlot | null} vsl @param {number} sx @param {number} sy @param {number} vSize @param {boolean} wasPlayer */
        liquidEatOf: function (eater: LmCell, kind: number, vsl: LmLiquidSlot | null, sx: number, sy: number, vSize: number, wasPlayer: boolean) {
            var s = eater._lmLq;
            /* none while a replay is paused or re-handles its packets for a seek (_lmReplayQuiet:
             * those eats are long past when the seek shows its frame) */
            if (!s || s.cell !== eater || eater.removed || window._lmReplayPaused || window._lmReplayQuiet) return;
            var R = eater.size;
            if (!(R > 0) || !(vSize >= 0)) return;
            var m = Math.sqrt(Math.min(2, vSize * vSize / (R * R)));
            var amp: number, life: number;
            if (kind === 1) { amp = Math.min(0.1, 0.6 * m); life = 0.18; }
            else if (kind === 2) { amp = Math.min(0.35, 1.2 * m); life = 0.3; }
            /* a pickup (#126 A28 §5: an Expanding Land potion): a restrained local absorption, above
             * a pellet's and below a body's */
            else if (kind === 3) { amp = Math.min(0.2, 0.8 * m); life = 0.25; }
            else if (kind === 4) { amp = Math.min(0.9, 1.2 * m); life = 0.55; }
            else if (wasPlayer && eater.isPlayerCell) { amp = Math.min(1, 1.1 * m); life = 0.7; }
            else { amp = Math.min(1, 1.3 * m); life = 0.7; }
            var x = (sx - eater.x) / R, y = (sy - eater.y) / R;
            var len = Math.sqrt(x * x + y * y);
            if (!isFinite(len) || amp < 0.0001) return;
            if (len > 1) { x /= len; y /= len; }
            /* the evidence of a pop (liquidPop: this cell ate a virus, at the frame clock) and of a
             * fed virus (its growth then adds no second pressure: one event, one injection) */
            var rt = this._lmLqRt;
            if (rt) {
                if (kind === 4) s.virAt = rt.clock;
                if (eater.isVirus) s.fed = rt.frame;
            }
            /* a confirmed merge (#126 A26 §7: an own cell ate an own cell of the same source and
             * socket generation, both holding slots): the receiver's material mixes the victim's by
             * accepted mass (R^2): phase as a circular mean (none when the two nearly cancel),
             * internal motion and pressure; then the ordinary inflow below. Else ordinary absorption. */
            if (wasPlayer && eater.isPlayerCell && (kind === 0 || kind === 3) && vsl && vsl !== s &&
                vsl.src === s.src && vsl.gen === s.gen) {
                var wa = R * R, wv = vSize * vSize, ws = wa + wv;
                var mxp = wa * Math.cos(s.phase) + wv * Math.cos(vsl.phase), myp = wa * Math.sin(s.phase) + wv * Math.sin(vsl.phase);
                if (Math.sqrt(mxp * mxp + myp * myp) > 0.2 * ws) {
                    var ang = Math.atan2(myp, mxp);
                    s.phase = s.oldPhase = ang < 0 ? ang + 2 * Math.PI : ang;
                }
                s.ux = (wa * s.ux + wv * vsl.ux) / ws;
                s.uy = (wa * s.uy + wv * vsl.uy) / ws;
                s.pressure = (wa * s.pressure + wv * vsl.pressure) / ws;
            }
            this.liquidImpulse(s, x, y, amp, life);
            /* the arriving mass pushes the interior toward it: the material sloshes and settles */
            var kick = this._lmLqK.impulseKick * amp, uMax = this._lmLqK.maxInternalSpeed;
            s.ux += x * kick; s.uy += y * kick;
            var um = Math.sqrt(s.ux * s.ux + s.uy * s.uy);
            if (um > uMax) { s.ux *= uMax / um; s.uy *= uMax / um; }
            var cross = s.vx * y - s.vy * x;
            cross = cross > 1 ? 1 : cross < -1 ? -1 : cross;
            var max = this._lmLqK.maxSpin, spin = s.spin + cross * amp * 0.55;
            s.spin = spin > max ? max : spin < -max ? -max : spin;
        },
        /* An eat of a main world update being applied (agar-world-updates.js _lmWuEat, only while
         * Liquid runs; #126 A24, A28 §7): held (at most eatCap; past it a pellet's eat gives way to
         * another kind, the rest are dropped) and given to
         * liquidEat only when the update commits (liquidEatsCommit, before the merge timing reads the
         * pop evidence); an update that fails (#119 _lmWuFault) or a world reset shows none of them
         * (liquidEatsDrop: the next update's start, the fault, clearLiquid).
         * #134 LM-B05: what the eat needs of its victim is taken now (its kind, its slot and that
         * slot's life, stamp), never read from the victim object at the commit (an eaten pellet goes
         * to the pellet pool and a later record of the same update can make it another cell); the
         * eater's slot life too: a slot given to another cell since shows nothing. */
        /** @param {LmCell} eater @param {LmCell} victim @param {number} sx @param {number} sy @param {number} vSize @param {boolean} wasPlayer */
        liquidEatStage: function (eater: LmCell, victim: LmCell, sx: number, sy: number, vSize: number, wasPlayer: boolean) {
            var rt = this._lmLqRt;
            if (!rt) return;
            var kind = this.liquidEatKind(victim), n = rt.en, eats = rt.eats, e: LmLiquidEat, j: number;
            if (n < eats.length) e = eats[rt.en++] as LmLiquidEat;
            else {
                /* #134 LM-B04: full (eatCap). A pellet's eat (a small look) gives way to any other
                 * (a virus pop's evidence, a merge, a body, ejected mass): the latest held pellet eat
                 * leaves and the eats after it move up one, so the held eats keep their order and this
                 * one comes last. No pellet eat held, or a pellet eaten: this one is dropped. At most
                 * eatCap references moved, no allocation. */
                if (kind === 1) return;
                for (j = n - 1; j >= 0 && (eats[j] as LmLiquidEat).kind !== 1; j--);
                if (j < 0) return;
                e = eats[j] as LmLiquidEat;
                for (; j < n - 1; j++) eats[j] = eats[j + 1] as LmLiquidEat;
                eats[n - 1] = e;
            }
            var es = eater._lmLq, vs = victim._lmLq;
                e.eater = eater; e.es = es && es.cell === eater ? es : null; e.est = e.es ? e.es.stamp : 0;
                e.kind = kind; e.vs = vs && vs.cell === victim ? vs : null; e.vst = e.vs ? e.vs.stamp : 0;
                e.sx = sx; e.sy = sy; e.size = vSize; e.player = wasPlayer; e.tok = rt.mtk || 0;
        },
        liquidEatsCommit: function () {
            var rt = this._lmLqRt;
            if (!rt) return;
            var n = rt.en, i = 0, ok = rt.mok || 0;
            rt.en = 0;
            rt.mok = 0;
            try {
                for (; i < n && this._lmLqRt === rt; i++) {
                    var e = rt.eats[i] as LmLiquidEat, a = e.eater, es = e.es, vs = e.vs, et = e.tok || 0;
                    e.eater = null; e.es = e.vs = null; e.tok = 0;
                    if (et && et !== ok) continue;
                    if (a && es && es.stamp === e.est) this.liquidEatOf(a, e.kind, vs && vs.cell && vs.stamp === e.vst ? vs : null, e.sx, e.sy, e.size, e.player);
                }
            }
            finally { for (; i < n; i++) { var d = rt.eats[i] as LmLiquidEat; d.eater = null; d.es = d.vs = null; d.tok = 0; } }
        },
        liquidEatsDrop: function () {
            var rt = this._lmLqRt;
            if (!rt) return;
            rt.mok = 0;
            for (var i = 0; i < rt.en; i++) { var e = rt.eats[i] as LmLiquidEat; e.eater = null; e.es = e.vs = null; e.tok = 0; }
            rt.en = 0;
        },
        /*
         * The accepted motion of one world update (#126 A10, A25 §2-4; only while Liquid runs):
         * the update of source src (0 the main connection, agar-world-updates.js updateCells; else
         * that multibox unit or Full Map tile, spect.js updateCells) with socket generation gen,
         * received at at (ms, the performance.now() clock: one clock for every source) opens it
         * (liquidMotionOpen, after the walk that proved it whole), each record of a cell holding a
         * slot stages its accepted position (liquidMotionStage: the last record of a cell wins, at
         * most one entry per slot, so at most maxSlots), and only the update's commit publishes them
         * (liquidMotionCommit: the main connection's after its removals, a unit's after its
         * calibration) when the source, its generation and its coordinate basis (liquidBasis) are
         * still the ones it opened with. A fault (#119), a refused or quarantined update, a world
         * reset of that source (clearLiquid) or any update not committed publishes nothing
         * (liquidMotionDrop). One update at a time: a nested one stages nothing. Each published
         * position carries its source, generation and transform epochs (liquidAccepted proves them
         * against the slot's keys). Nothing is made per update or per record.
         */
        /* the coordinate basis of a source into rt.mb from o: a unit's display transform (mb-twins.js
         * lmMbXfSig: its revision and where it puts two raw points), the main connection's Rotate Map */
        /** @param {LmLiquidRuntime} rt @param {LmMbUnit | null} sp @param {number} o */
        liquidBasis: function (rt: LmLiquidRuntime, sp: LmMbUnit | null, o: number) {
            var b = rt.mb;
            if (sp && typeof lmMbXfSig === 'function') { lmMbXfSig(sp, b, o); return; }
            b[o] = typeof this.vnr === 'number' ? this.vnr : -1;
            b[o + 1] = b[o + 2] = b[o + 3] = b[o + 4] = 0;
        },
        /* the token of the update (0: none, Liquid not running or another update open) */
        /** @param {number} src @param {number} gen @param {number} at @param {LmMbUnit | null} sp @returns {number} */
        liquidMotionOpen: function (src: number, gen: number, at: number, sp: LmMbUnit | null): number {
            var rt = this._lmLqRt;
            if (!rt || rt.mtk || !(at > 0) || !isFinite(at)) return 0;
            rt.mtk = ++this._lmLqMsn;
            rt.mok = 0;
            rt.msrc = src; rt.mgen = gen; rt.mat = at; rt.mn = 0;
            this.liquidBasis(rt, sp, 0);
            return rt.mtk;
        },
        /* a record of the open update tok: cell (holding slot s) accepted at (x, y) */
        /** @param {number} tok @param {LmLiquidSlot} s @param {LmCell} cell @param {number} x @param {number} y */
        liquidMotionStage: function (tok: number, s: LmLiquidSlot, cell: LmCell, x: number, y: number) {
            var rt = this._lmLqRt;
            if (!rt || !tok || tok !== rt.mtk || s.cell !== cell || cell._lmLq !== s || cell.removed ||
                s.src !== rt.msrc || this.liquidSrc(cell) !== rt.msrc || cell._lmGen !== rt.mgen || !isFinite(x) || !isFinite(y)) return;
            if (s.mk !== tok) {
                if (rt.mn >= this._lmLqK.maxSlots) return;
                rt.mq[rt.mn++] = s;
                s.mk = tok;
            }
            s.msx = x; s.msy = y;
        },
        /* the commit of source src's open update (gen and sp: its generation and unit now); returns
         * how many positions it published. Another source's open update is left to its own commit. */
        /** @param {number} src @param {number} gen @param {LmMbUnit | null} sp @returns {number} */
        liquidMotionCommit: function (src: number, gen: number, sp: LmMbUnit | null): number {
            var rt = this._lmLqRt;
            if (!rt || !rt.mtk || rt.msrc !== src) return 0;
            var tok = rt.mtk, b = rt.mb, n = 0, i: number;
            rt.mok = 0;
            try {
                if (gen !== rt.mgen) { this.liquidEatsDrop(); return 0; }
                /* a basis changed while the update was applied (a calibration): its positions are of two */
                this.liquidBasis(rt, sp, 5);
                for (i = 0; i < 5; i++) if (!(b[i] === b[i + 5])) { this.liquidEatsDrop(); return 0; }
                /* Mark transaction accepted even when 0 motion slots were staged (#134 LM-B07). */
                rt.mok = tok;
                var xf = typeof _lmMbXfEp !== 'undefined' ? (_lmMbXfEp[src] || 0) : 0;
                var xv = typeof _lmMbXfEpV !== 'undefined' ? _lmMbXfEpV : 0;
                for (i = 0; i < rt.mn; i++) {
                    var s = rt.mq[i] as LmLiquidSlot, c = s.cell;
                    if (s.mk !== tok || !c || c._lmLq !== s || c.removed || s.src !== src) continue;
                    s.ok = tok; s.ost = s.stamp; s.osrc = src; s.ogen = gen; s.oxf = xf; s.oxv = xv;
                    s.ox = s.msx; s.oy = s.msy; s.oat = rt.mat;
                    n++;
                }
                return n;
            }
            finally { this.liquidMotionDrop(tok); }
        },
        /* the update tok is over: what it staged and did not publish is dropped (an older token: nothing) */
        /** @param {number} tok */
        liquidMotionDrop: function (tok: number) {
            var rt = this._lmLqRt;
            if (!rt || !tok || rt.mtk !== tok) return;
            for (var i = 0; i < rt.mn; i++) { (rt.mq[i] as LmLiquidSlot).mk = 0; rt.mq[i] = null; }
            rt.mn = 0;
            rt.mtk = 0;
        },
        /* The very slight reaction of an own split or feed (_lmLqK splitAmp / feedAmp): a membrane
         * bulge toward (x, y) (a direction), nothing else; only a slot of a cell big enough on the
         * screen, none while a replay is paused or re-handles its packets for a seek. */
        /** @param {LmLiquidSlot} s @param {number} x @param {number} y @param {number} amp @param {number} life */
        liquidReact: function (s: LmLiquidSlot, x: number, y: number, amp: number, life: number) {
            var c = s.cell;
            if (!c || c._lmLq !== s || c.removed || window._lmReplayPaused || window._lmReplayQuiet) return;
            var scale = Number(drawRender.scale);
            if (!(2 * c.size * (scale > 0 ? scale : 1) >= this._lmLqK.reactMinDiameter)) return;
            var len = Math.sqrt(x * x + y * y);
            if (!(len > 0) || !isFinite(len)) return;
            this.liquidImpulse(s, x / len, y / len, amp, life, 0);
        },
        /* A confirmed split (mergetimer.js match: a set whose masses add up, after a split request
         * that went out; a refused request splits nothing and arms nothing): the parent cell's
         * membrane bulges very slightly toward its pieces (dx, dy). cell: an own cell of any player
         * (main or multibox unit); only the drawn one holding a slot reacts. */
        /** @param {object} cell @param {number} dx @param {number} dy */
        liquidSplit: function (cell: object, dx: number, dy: number) {
            var rt = this._lmLqRt, K = this._lmLqK;
            if (!rt || !cell) return;
            var s = this.liquidFind(rt, cell);
            if (!s) return;
            /* a popsplit (#126 A26 §6): the split of a cell whose own pop was confirmed just before
             * surges toward its pieces (once: the pop's envelope is used up); a split alone stays
             * very slight */
            if (rt.clock - s.popAt <= K.popSplitWindow) {
                s.popAt = NaN;
                this.liquidSurge(s, dx, dy, K.popSplitAmp, K.popLife, K.popSplitKick);
                return;
            }
            this.liquidReact(s, dx, dy, K.splitAmp, K.splitLife);
        },
        /* the slot this frame of a cell (a live slot of it), or null */
        /** @param {LmLiquidRuntime} rt @param {object} cell @returns {LmLiquidSlot | null} */
        liquidFind: function (rt: LmLiquidRuntime, cell: object): LmLiquidSlot | null {
            for (var i = 0; i < rt.live.length; i++) {
                var s = rt.live[i] as LmLiquidSlot, c = s.cell;
                if (c && c === cell) return c._lmLq === s && !c.removed ? s : null;
            }
            return null;
        },
        /* A membrane bulge toward (x, y) (amp, life; no pressure) and an internal push there (kick,
         * within the internal speed limit); none while a replay is paused or re-handles its packets. */
        /** @param {LmLiquidSlot} s @param {number} x @param {number} y @param {number} amp @param {number} life @param {number} kick */
        liquidSurge: function (s: LmLiquidSlot, x: number, y: number, amp: number, life: number, kick: number) {
            if (window._lmReplayPaused || window._lmReplayQuiet) return;
            var len = Math.sqrt(x * x + y * y);
            if (!(len > 0) || !isFinite(len)) return;
            x /= len; y /= len;
            if (amp !== 0) this.liquidImpulse(s, x, y, amp, life, 0);
            var uMax = this._lmLqK.maxInternalSpeed;
            s.ux += x * kick; s.uy += y * kick;
            var um = Math.sqrt(s.ux * s.ux + s.uy * s.uy);
            if (um > uMax) { s.ux *= uMax / um; s.uy *= uMax / um; }
            s.awake = true;
        },
        /* A confirmed own pop (mergetimer.js match, kind 'pop': in a committed update an own cell ate a
         * virus, and this parent lost mass to new own cells that add up with the virus gained): the
         * parent bulges toward its pieces (dx, dy), its material flows there and its pressure goes
         * into them. Only a parent that itself ate a virus within popWindow (liquidEat); any other
         * is an unclassified fragmentation: an ordinary split's reaction. cell: an own cell of any
         * player (main or multibox unit); only one holding a slot reacts. */
        /** @param {object} cell @param {number} dx @param {number} dy */
        liquidPop: function (cell: object, dx: number, dy: number) {
            var rt = this._lmLqRt, K = this._lmLqK;
            if (!rt || !cell) return;
            var s = this.liquidFind(rt, cell);
            if (!s) return;
            if (!(rt.clock - s.virAt <= K.popWindow)) { this.liquidReact(s, dx, dy, K.splitAmp, K.splitLife); return; }
            if (window._lmReplayPaused || window._lmReplayQuiet) return;
            s.virAt = NaN;
            s.popAt = rt.clock;
            s.pressure *= 0.5;
            this.liquidSurge(s, dx, dy, K.popAmp, K.popLife, K.popKick * 0.5);
        },
        /* A piece of a confirmed own pop or popsplit (mergetimer.js, after liquidPop / liquidSplit of
         * its group's parents): lx, ly its launch (from the parent's place before the split), share
         * its part of the pieces' mass, parent the group's one parent (null: several, no phase). A
         * pop's piece takes popKick x sqrt(share) along its launch and the parent's phase; a
         * split's piece only when that parent popped just before (a popsplit: popSplitKick); an
         * ordinary split's pieces nothing. A piece without a slot yet waits up to pieceWait (the
         * next frames admit it), at most pieceCap; past it or without a slot it stays calm. */
        /** @param {object} cell @param {object | null} parent @param {number} lx @param {number} ly @param {number} share @param {boolean} pop */
        liquidPiece: function (cell: object, parent: object | null, lx: number, ly: number, share: number, pop: boolean) {
            var rt = this._lmLqRt, K = this._lmLqK;
            if (!rt || !cell || window._lmReplayPaused || window._lmReplayQuiet || !isFinite(rt.clock)) return;
            var ps = parent ? this.liquidFind(rt, parent) : null;
            var kick: number;
            if (pop) kick = K.popKick;
            else if (ps && rt.clock - ps.popAt <= K.popSplitWindow) kick = K.popSplitKick;
            else return;
            var len = Math.sqrt(lx * lx + ly * ly);
            if (!(len > 0) || !isFinite(len) || !(share > 0)) return;
            if (rt.pn >= rt.pieces.length) return;
            var c = cell as LmCell, p = rt.pieces[rt.pn++] as LmLiquidPiece;
            p.cell = c; p.src = this.liquidSrc(c); p.gen = c._lmGen;
            this.liquidPieceFrame(p, true);
            p.x = lx / len; p.y = ly / len;
            share = share < 1 ? share : 1;
            p.kick = kick * Math.sqrt(share);
            p.amp = (pop ? K.popAmp : K.popSplitAmp) * share;
            p.ph = ps ? ps.phase : NaN;
            p.until = rt.clock + K.pieceWait;
            this.liquidDeliver(rt);
        },
        /* The queued pieces: one whose cell now holds a slot of the same source and socket generation
         * takes its phase and push (once); one expired, removed, of another life or whose launch is of
         * another coordinate frame (a Rotate Map flip, a unit's reprojection since: #146 LM-B32) is dropped. */
        /** @param {LmLiquidRuntime} rt */
        liquidDeliver: function (rt: LmLiquidRuntime) {
            var w = 0, K = this._lmLqK;
            for (var i = 0; i < rt.pn; i++) {
                var p = rt.pieces[i] as LmLiquidPiece, c = p.cell;
                if (!c || c.removed || !(rt.clock <= p.until) || c._lmGen !== p.gen || this.liquidSrc(c) !== p.src || !this.liquidPieceFrame(p, false)) { p.cell = null; continue; }
                var s = c._lmLq;
                if (s && s.cell === c && s.src === p.src && s.gen === p.gen) {
                    if (isFinite(p.ph)) { s.phase = s.oldPhase = p.ph; }
                    this.liquidSurge(s, p.x, p.y, p.amp, K.popLife, p.kick);
                    p.cell = null;
                    continue;
                }
                if (w !== i) { rt.pieces[i] = rt.pieces[w] as LmLiquidPiece; rt.pieces[w] = p; }
                w++;
            }
            rt.pn = w;
        },
        /* the coordinate frame of a queued piece's launch: the main view's Rotate Map (vnr) and its
         * source's display transform epoch (as liquidKeys); set: recorded, else whether it is the same */
        /** @param {LmLiquidPiece} p @param {boolean} set @returns {boolean} */
        liquidPieceFrame: function (p: LmLiquidPiece, set: boolean): boolean {
            var v = typeof this.vnr === 'number' ? this.vnr : -1;
            var xf = typeof _lmMbXfEp !== 'undefined' ? (_lmMbXfEp[p.src] || 0) : 0;
            if (set) { p.vnr = v; p.xf = xf; return true; }
            return p.vnr === v && p.xf === xf;
        },
        /* A new ejected cell of a main world update (agar-world-updates.js _lmWuRecords, only while
         * Liquid runs): kept for liquidFeeds at the update's commit (at most feedCap) */
        /** @param {LmCell} cell */
        liquidFeedSeen: function (cell: LmCell) {
            var rt = this._lmLqRt;
            if (rt && rt.feed.length < this._lmLqK.feedCap) rt.feed.push(cell);
        },
        /* A committed main world update (after its records and removals): an own cell that lost at
         * least about the mass of a new ejected cell at its edge in this update fed it (an eject
         * request alone is nothing: a refused one shows no new mass). Its membrane bulges very
         * slightly toward it, once per update. The new ejected cells are then forgotten. */
        /** @param {LmCell[]} own */
        liquidFeeds: function (own: LmCell[]) {
            var rt = this._lmLqRt;
            if (!rt) return;
            var f = rt.feed, K = this._lmLqK;
            for (var i = 0; f.length && own && i < own.length; i++) {
                var c = own[i], s = c ? c._lmLq : null;
                if (!c || !s || s.cell !== c || c.removed) continue;
                var R = c.targetSize, R0 = typeof c.startSize === 'number' ? c.startSize : 0;
                if (!(R > 0) || !(R0 > R)) continue;
                for (var j = 0; j < f.length; j++) {
                    var e = f[j] as LmCell;
                    if (!e || e.removed || !e.isEjected) continue;
                    var er = e.targetSize, dx = e.targetX - c.targetX, dy = e.targetY - c.targetY;
                    var d = Math.sqrt(dx * dx + dy * dy);
                    if (!(er > 0) || !(d >= 0.7 * R) || d > R + 1.5 * er || R0 * R0 - R * R < 0.8 * er * er) continue;
                    this.liquidReact(s, dx, dy, K.feedAmp, K.feedLife);
                    break;
                }
            }
            /* a virus shot (#126 A26 §4 C): each new virus of the update whose parent virus is found */
            for (var k = 0; k < f.length; k++) {
                var v = f[k] as LmCell;
                if (v && v.isVirus && !v.removed) this.liquidShot(rt, v);
            }
            f.length = 0;
        },
        /* A new virus v of a committed main update: the virus holding a slot of the main connection
         * whose accepted radius dropped since the last frame (s.size: then; targetSize: now) by about
         * v's mass (0.6 to 1.6 times) and that has v at its edge shot it. The parent's membrane bulges
         * toward v, its stored pressure goes out with it and the interior recoils; v takes the
         * parent's phase and a push along its launch when it is admitted (liquidPiece's queue).
         * Nothing without such a parent (a virus coming into view), during a replay seek or pause. */
        /** @param {LmLiquidRuntime} rt @param {LmCell} v */
        liquidShot: function (rt: LmLiquidRuntime, v: LmCell) {
            var K = this._lmLqK, vr = v.targetSize;
            if (!(vr > 0) || window._lmReplayPaused || window._lmReplayQuiet || !isFinite(rt.clock)) return;
            for (var i = 0; i < rt.live.length; i++) {
                var s = rt.live[i] as LmLiquidSlot, c = s.cell;
                if (!c || c === v || c.removed || !c.isVirus || s.src !== 0 || c._lmLq !== s) continue;
                var R0 = s.size, R = c.targetSize, lost = R0 * R0 - R * R;
                if (!(R > 0) || !(lost >= 0.6 * vr * vr && lost <= 1.6 * vr * vr)) continue;
                var dx = v.targetX - c.targetX, dy = v.targetY - c.targetY, d = Math.sqrt(dx * dx + dy * dy);
                if (!(d > 0) || d > R0 + 2 * vr) continue;
                s.pressure *= 0.3;
                this.liquidSurge(s, dx, dy, K.shotAmp, K.shotLife, -K.shotRecoil);
                /* the parent's accepted radius is now the shot one: no second shot from this drop */
                s.size = R;
                if (rt.pn < rt.pieces.length) {
                    var p = rt.pieces[rt.pn++] as LmLiquidPiece;
                    p.cell = v; p.src = 0; p.gen = v._lmGen;
                    this.liquidPieceFrame(p, true);
                    p.x = dx / d; p.y = dy / d; p.kick = K.shotKick; p.amp = 0;
                    p.ph = s.phase; p.until = rt.clock + K.pieceWait;
                }
                return;
            }
        },
        /* The perimeter of one Liquid cell: n points (jellyFit) around its centre at radius
         * R * (1 + d), d the interpolated (alpha) second harmonic, contact flattening, a third
         * harmonic of pressure turned by the phase and the impulse bulges, all times the detail
         * q (0: round) and within the membrane limit; then scaled to the area pi R^2 (a shape
         * that cannot keep it inside the limit is halved up to four times, then drawn round).
         * Viruses: 100 points, the spike on even points as Jelly lays them; rl (slot 2) is the
         * radius without the spike, like movePoints. s.mx, s.my, s.mp: the interpolated
         * displacement and pressure of the slot for the fill (render-pixi-cell-pack.js). */
        /** @param {LmCell} cell @param {number} n @param {LmLiquidSlot | null} s @param {number} alpha @param {number} q */
        liquidContour: function (cell: LmCell, n: number, s: LmLiquidSlot | null, alpha: number, q: number) {
            var K = this._lmLqK, lim = K.membraneLimit;
            var buf = cell.jellyFit(n);
            var T = cell.jellyTrig(n), C = T.c, S = T.s;
            var i: number, o: number, dd: number;
            /* the area of the regular polygon of unit radius is 0.5 n sin(2 pi / n) */
            var sinD = S[1] as number;
            var shaped = false;
            if (s && q > 0) {
                var hc = (s.oldH2c + (s.h2c - s.oldH2c) * alpha) * q;
                var hs = (s.oldH2s + (s.h2s - s.oldH2s) * alpha) * q;
                var cs = (s.contactStrength > K.maxContact ? K.maxContact : s.contactStrength) * q;
                var pr = (s.oldPressure + (s.pressure - s.oldPressure) * alpha) * q * lim * 0.6;
                /* the shortest way from the old phase to the new one */
                var tau = 2 * Math.PI, dph = s.phase - s.oldPhase + Math.PI;
                var ph = s.oldPhase + (dph - tau * Math.floor(dph / tau) - Math.PI) * alpha;
                var pc = Math.cos(ph), ps = Math.sin(ph);
                var ni = s.impulseCount;
                s.mx = (s.oldQx + (s.qx - s.oldQx) * alpha) * q;
                s.my = (s.oldQy + (s.qy - s.oldQy) * alpha) * q;
                s.mp = (s.oldPressure + (s.pressure - s.oldPressure) * alpha) * q;
                /* the walls (#126 A26 §3): left, right, top, bottom and the circle's normal */
                var W = s.wall;
                var wl = ((W[5] as number) + ((W[0] as number) - (W[5] as number)) * alpha) * q;
                var wr = ((W[6] as number) + ((W[1] as number) - (W[6] as number)) * alpha) * q;
                var wt = ((W[7] as number) + ((W[2] as number) - (W[7] as number)) * alpha) * q;
                var wb = ((W[8] as number) + ((W[3] as number) - (W[8] as number)) * alpha) * q;
                var wc = ((W[9] as number) + ((W[4] as number) - (W[9] as number)) * alpha) * q;
                var walled = wl > 0 || wr > 0 || wt > 0 || wb > 0 || wc > 0;
                if (hc !== 0 || hs !== 0 || cs > 0 || pr > 0 || ni > 0 || walled) {
                    shaped = true;
                    var ccx = s.contactX, ccy = s.contactY, wnx = s.wnx, wny = s.wny;
                    for (i = 0; i < n; i++) {
                        var c = C[i] as number, sn = S[i] as number;
                        dd = hc * (c * c - sn * sn) + hs * (2 * c * sn);
                        if (cs > 0) {
                            var f = c * ccx + sn * ccy;
                            if (f > 0) { f *= f; dd -= cs * f * f; }
                        }
                        if (walled) {
                            /* each wall flattens the side facing it (cos^4 of the angle to its normal) */
                            var g4 = c * c;
                            g4 *= g4;
                            dd -= c < 0 ? wl * g4 : wr * g4;
                            g4 = sn * sn;
                            g4 *= g4;
                            dd -= sn < 0 ? wt * g4 : wb * g4;
                            if (wc > 0) {
                                g4 = c * wnx + sn * wny;
                                if (g4 > 0) { g4 *= g4; dd -= wc * g4 * g4; }
                            }
                        }
                        if (pr > 0) {
                            var k3 = (3 * i) % n;
                            dd += pr * ((C[k3] as number) * pc - (S[k3] as number) * ps);
                        }
                        for (var j = 0; j < ni; j++) {
                            var p = s.impulses[j] as LmLiquidImpulse;
                            var e = 1 - p.age / p.life;
                            if (!(e > 0)) continue;
                            var g = c * p.x + sn * p.y;
                            if (g <= 0) continue;
                            g *= g;
                            dd += p.strength * e * e * g * g * lim * 1.4 * q;
                        }
                        /* 0.9 of the limit: room for the area scale, so a strong shape is kept */
                        buf[i * 3 + 2] = dd < -lim * 0.9 ? -lim * 0.9 : dd > lim * 0.9 ? lim * 0.9 : dd;
                    }
                    /* near a proven wall (main connection only) no ray reaches past max(base, its
                     * distance to the wall); a centre outside the wall draws the base only */
                    var rt = this._lmLqRt, capped = 0, St = 2 * Math.PI / sinD;
                    if (rt && rt.wk && s.src === 0) capped = this.liquidCaps(rt, cell, n, C, S, Math.sqrt(St / n));
                    var scale = 1, ok = false, norm = 1;
                    for (var attempt = 0; capped >= 0 && attempt < 4 && !ok; attempt++) {
                        var sum = 0;
                        for (i = 0; i < n; i++) {
                            var nx = i + 1 < n ? i + 1 : 0;
                            sum += (1 + (buf[i * 3 + 2] as number) * scale) * (1 + (buf[nx * 3 + 2] as number) * scale);
                        }
                        norm = Math.sqrt(St / sum);
                        ok = isFinite(norm);
                        if (ok && capped > 0 && rt) {
                            norm = this.liquidCapFit(rt, buf, n, scale, norm, St);
                            ok = isFinite(norm);
                        }
                        for (i = 0; ok && i < n; i++) {
                            var fr = capped > 0 && rt && rt.fix[i] ? rt.cap[i] as number : (1 + (buf[i * 3 + 2] as number) * scale) * norm;
                            if (!(fr >= 1 - lim && fr <= 1 + lim)) ok = false;
                        }
                        if (!ok) scale *= 0.5;
                    }
                    if (ok) {
                        for (i = 0; i < n; i++) {
                            buf[i * 3 + 2] = capped > 0 && rt && rt.fix[i] ? rt.cap[i] as number : (1 + (buf[i * 3 + 2] as number) * scale) * norm;
                        }
                    }
                    else shaped = false;
                }
            }
            else if (s) {
                s.mx = s.my = s.mp = 0;
            }
            if (!shaped) {
                var round = Math.sqrt(2 * Math.PI / (n * sinD));
                for (i = 0; i < n; i++) buf[i * 3 + 2] = round;
            }
            cell._lmLqRound = !shaped && !cell.isVirus ? drawRender._jellyFrameId : 0;
            var R = cell.size, x = cell.x, y = cell.y;
            var spike = cell.isVirus ? (defaultSettings.virusSpikesSize || 6) : 0;
            var maxR = 0;
            for (i = 0; i < n; i++) {
                o = i * 3;
                var rl = R * (buf[o + 2] as number);
                var rr = spike && (i & 1) === 0 ? rl + spike : rl;
                buf[o] = x + (C[i] as number) * rr;
                buf[o + 1] = y + (S[i] as number) * rr;
                buf[o + 2] = rl;
                if (rr > maxR) maxR = rr;
            }
            cell.maxPointRad = maxR;
        },
        /*
         * The Liquid frame (render-frame.js _lmFrameJelly while cellPhysicsMode is 'liquid'):
         * the clock (fixed steps; a replay's on its recording clock, none while it is paused; Practice's
         * on its simulation ticks), the drawn cells into out
         * (the cells Jelly prepares: not removed, food, hidden or a small bot hidden by
         * hideSmallBots, in the padded view), slots released, kept and admitted, the samples,
         * the contacts and the steps, then every contour. now: the frame time (ms).
         */
        /** @param {LmCell[]} cells @param {LmCell[]} out @param {number} now @param {number} pad @returns {LmCell[]} */
        prepareLiquidCells: function (cells: LmCell[], out: LmCell[], now: number, pad: number): LmCell[] {
            var K = this._lmLqK;
            var rt = this._lmLqRt || this.liquidStart();
            var frame = ++rt.frame;
            out.length = 0;
            var paused = !!window._lmReplayPaused;
            /* A replay (#126 A25) runs on the recording's clock (lmReplayClockMs: the time of the
             * packet last handled), never the frame time: a pause or another playback speed moves the
             * material as it moves the world. Without a recorded time, or while a seek or a step back
             * handles the packets again (_lmReplayQuiet), the replay is neutral: no step, no slot,
             * every contour round. */
            var replay = typeof lmIsReplayConn === 'function' && lmIsReplayConn(this), blocked = false;
            if (replay) {
                var rpMs = typeof lmReplayClockMs === 'function' ? lmReplayClockMs(this) : null;
                if (typeof rpMs === 'number' && isFinite(rpMs) && !window._lmReplayQuiet) now = rpMs;
                else blocked = true;
            }
            /* Practice (#126 A25) runs on its simulation's clock (LMPractice.liquidClockMs: the ticks
             * of the run whose stand-in socket is this connection's, the time of the frame last fed),
             * as a replay on its recording's: a paused or finished run stands still, and the material
             * with it. Without that clock (no run of this socket) it is neutral. */
            var sock = this.socket as (WebSocket & { _lmPractice?: boolean }) | null;
            var practice = !replay && !!sock && sock._lmPractice === true;
            if (practice) {
                var pr = window.LMPractice;
                var prMs = pr && typeof pr.liquidClockMs === 'function' ? pr.liquidClockMs(this) : null;
                if (typeof prMs === 'number' && isFinite(prMs)) now = prMs;
                else blocked = true;
            }
            /* the clock's domain: 0 the frame time (live), 1 a replay's recording, 2 Practice's ticks */
            var dom = replay ? 1 : practice ? 2 : 0;
            /* the clock changed domain (a replay or a Practice run began or ended): no time between the two */
            var turn = dom !== rt.dom;
            rt.dom = dom;
            var dtMs = now - rt.clock, steps = 0;
            rt.clock = blocked ? NaN : now;
            /* a frame right after the last one (no stall, hidden tab or replay seek between) */
            var cont = !turn && !blocked && dtMs >= 0 && dtMs <= K.maxFrameMs;
            /* a replay's or Practice's clock that jumped (a seek, a step back, a restarted run, a gap)
             * or a new clock domain: each slot starts at rest with no motion history (no old event
             * shown at the new time) */
            var rebase = !cont && (dom !== 0 || turn);
            if (!cont) {
                rt.acc = 0;
            }
            else if (!paused) {
                var acc = rt.acc + dtMs / 1000;
                while (acc >= K.step && steps < K.maxSteps) { acc -= K.step; steps++; }
                rt.acc = acc >= K.step ? acc % K.step : acc;
                rt.alpha = rt.acc / K.step;
            }
            var scale = Number(drawRender.scale);
            if (!(scale > 0)) scale = 1;
            /* the system asks for reduced motion: every contour round, no slot (Liquid stays the
             * selected physics; no Jelly runs) */
            var detail = !blocked && !(rt.calm && rt.calm.matches);
            var hideSmall = !!this.hideSmallBots;
            var cand = rt.cand, i: number, cell: LmCell, s: LmLiquidSlot | null | undefined;
            cand.length = 0;
            for (i = 0; i < cells.length; i++) {
                cell = cells[i] as LmCell;
                if (!cell || cell.removed || cell.isFood || typeof cell.jellyFit !== "function") continue;
                if (cell.invisible === true || (hideSmall && cell.size <= 36)) {
                    /* not drawn: its records go back to the pool, its slot is released below */
                    if (cell.points && cell.points.length) cell.jellyClear();
                    continue;
                }
                if (!this.jellyInView(cell, pad)) continue;
                s = cell._lmLq;
                /* ejected mass has no material (LP-R2), nor a pickup (#126 A28 §5: an Expanding Land
                 * potion, isPotion): drawn round, they take no slot from a body */
                var big = detail && !cell.isEjected && cell.isPotion !== true && 2 * cell.size * scale >= K.minDiameter && this.liquidProven(cell);
                if (s && s.cell === cell) {
                    if (big) s.seen = frame;
                }
                else {
                    if (s) cell._lmLq = null;
                    if (big) cand.push(cell);
                }
                out.push(cell);
            }
            var live = rt.live;
            live.length = 0;
            for (i = 0; i < rt.slots.length; i++) {
                s = rt.slots[i] as LmLiquidSlot;
                if (!s.cell) continue;
                if (s.seen !== frame || s.cell.removed || s.cell._lmLq !== s) { this.liquidRelease(rt, s); continue; }
                live.push(s);
            }
            if (cand.length) {
                if (cand.length > rt.free.length + K.maxSlots - rt.slots.length) cand.sort(this.liquidRank);
                var swaps = 0;
                for (i = 0; i < cand.length; i++) {
                    cell = cand[i] as LmCell;
                    s = rt.free.pop() || (rt.slots.length < K.maxSlots ? this.liquidSlotNew(rt) : null);
                    if (!s) {
                        if (cell.isPlayerCell) s = this.liquidEvict(rt);
                        /* the candidates are sorted: once none is clearly larger, the rest are not */
                        else if (swaps < K.swapCap && (s = this.liquidEvict(rt, cell.size / K.swapRatio))) swaps++;
                    }
                    if (!s) break;
                    this.liquidAdmit(rt, s, cell);
                    live.push(s);
                }
                cand.length = 0;
            }
            /* the proven map wall of this frame (#126 A26 §3, A28 §2), one check per frame */
            this.liquidBounds(rt, cont);
            /* queued pieces (liquidPiece): delivered to the ones admitted now; a new clock domain, a
             * replay's jump or no clock drops them (no old event at the new time) */
            if (rt.pn) {
                if (rebase || blocked) { for (i = 0; i < rt.pn; i++) (rt.pieces[i] as LmLiquidPiece).cell = null; rt.pn = 0; }
                else if (!paused) this.liquidDeliver(rt);
            }
            for (i = 0; i < live.length; i++) {
                s = live[i] as LmLiquidSlot;
                cell = s.cell as LmCell;
                var src = this.liquidSrc(cell);
                var xf = typeof _lmMbXfEp !== 'undefined' ? (_lmMbXfEp[src] || 0) : 0;
                var xv = typeof _lmMbXfEpV !== 'undefined' ? _lmMbXfEpV : 0;
                var rekey = src !== s.src || cell._lmGen !== s.gen || xf !== s.xf || xv !== s.xv;
                if (rekey || rebase) {
                    this.liquidReset(s);
                    this.liquidKeys(s, cell);
                    s.velAt = 0;
                }
                if (!paused) {
                    if (dom !== 0) this.liquidTrack(s, cell, now, cell.targetX, cell.targetY);
                    else this.liquidAccepted(s, cell);
                    /* a virus that grew (fed): pressure from inside, once per accepted radius change
                     * (targetSize: the radius of the world update handled; #126 A24/A25), never from
                     * the drawn size easing toward it frame by frame. Not across a gap or a new
                     * source / transform (a seek, a hand-over), whose size change is no feeding */
                    if (cont && !rekey && cell.isVirus && s.size > 0 && cell.targetSize > s.size && s.fed !== frame - 1) {
                        s.pressure = Math.min(K.maxPressure, s.pressure + 6 * (cell.targetSize - s.size) / cell.targetSize);
                        s.awake = true;
                    }
                    /* the wall targets from the drawn centre and radius (O(1) per slot) */
                    this.liquidWall(rt, s, cell);
                    /* the renderer's mother-virus class (its colour of the class, only when the two
                     * classes have different colours): the calmer material */
                    s.mt = cell.isVirus && !!defaultSettings.mVirusColor && defaultSettings.mVirusColor !== defaultSettings.virusColor &&
                        cell.virusColor === defaultSettings.mVirusColor ? 1 : 0;
                    if (s.mt !== s.mom) s.awake = true;
                }
                s.size = cell.targetSize;
            }
            if (steps > 0) {
                this.liquidContacts(rt);
                for (var st = 0; st < steps; st++) {
                    for (i = 0; i < live.length; i++) this.liquidStep(live[i] as LmLiquidSlot, K.step);
                }
            }
            var frameId = drawRender._jellyFrameId;
            for (i = 0; i < out.length; i++) {
                cell = out[i] as LmCell;
                s = cell._lmLq;
                if (s && s.cell !== cell) s = null;
                var dia = 2 * cell.size * scale;
                /* points by screen size: a cell filling the screen needs 128 not to show facets */
                var n = cell.isVirus ? 100 : dia < 20 ? 12 : dia < 48 ? 24 : dia < 100 ? 32 : dia < 200 ? 48 : dia < 400 ? 64 : dia < 800 ? 96 : 128;
                /* the detail: none below 20 px, all from 100 px (smoothstep) */
                var t = (dia - 20) / 80;
                t = t < 0 ? 0 : t > 1 ? 1 : t;
                this.liquidContour(cell, n, s || null, rt.alpha, t * t * (3 - 2 * t));
                if (cell.pointsVel) cell.pointsVel.length = 0;
                cell._jellyFrameId = frameId;
                cell._lmJellyHeld = false;
                cell._lmJellyCX = cell._lmJellyCY = NaN;
            }
            return out;
        },
        /* Liquid starts or ends (or the world is flushed): every slot released, the runtime
         * dropped, and each cell's perimeter (Jelly's or Liquid's) back to the pool, so the
         * next physics starts from its own round shape.
         * src (#126 A28 §7): only that source's world went (world-session.js _lmWorldReset of the
         * main connection beside living multibox units and spectators: a ClearAll, Expanding Land's
         * resync, the main player's death): its slots are released (its cells, re-added under the
         * same ids, are new cells admitted at rest), its queued pieces dropped and, for the main
         * connection, the update's new ejected cells and the wall's speed history; the other
         * sources' slots, the clock and the runtime stay. Of cells, only that source's perimeters. */
        /** @param {LmCell[]} cells @param {number} [src] */
        clearLiquid: function (cells: LmCell[], src?: number) {
            var rt = this._lmLqRt, k: number, s: LmLiquidSlot, c: LmCell | null, one = src !== undefined;
            /* the open update's accepted positions and staged eats of the source that went, or of all */
            if (rt && rt.mtk && (!one || rt.msrc === src)) {
                this.liquidEatsDrop();
                this.liquidMotionDrop(rt.mtk);
            }
            if (rt && one) {
                for (k = 0; k < rt.slots.length; k++) {
                    s = rt.slots[k] as LmLiquidSlot; c = s.cell;
                    if (c && (s.src === src || this.liquidSrc(c) === src)) this.liquidRelease(rt, s);
                }
                var live = rt.live, w = 0;
                for (k = 0; k < live.length; k++) { s = live[k] as LmLiquidSlot; if (s.cell) live[w++] = s; }
                live.length = w;
                w = 0;
                for (k = 0; k < rt.pn; k++) {
                    var p = rt.pieces[k] as LmLiquidPiece;
                    if (!p.cell || p.src === src) { p.cell = null; continue; }
                    if (w !== k) { rt.pieces[k] = rt.pieces[w] as LmLiquidPiece; rt.pieces[w] = p; }
                    w++;
                }
                rt.pn = w;
                if (src === 0) { rt.feed.length = 0; rt.wpk = 0; this.liquidEatsDrop(); }
            }
            else if (rt) {
                for (k = 0; k < rt.slots.length; k++) {
                    s = rt.slots[k] as LmLiquidSlot; c = s.cell;
                    if (c && c._lmLq === s) c._lmLq = null;
                    s.cell = null;
                }
                this._lmLqRt = null;
            }
            for (var i = 0; i < cells.length; i++) {
                var cell = cells[i];
                if (!cell || !cell.points || !cell.points.length || typeof cell.jellyClear !== "function") continue;
                if (one && this.liquidSrc(cell) !== src) continue;
                cell.jellyClear();
                if (cell.pointsVel) cell.pointsVel.length = 0;
                cell._lmJellyHeld = false;
                cell._lmJellyCX = cell._lmJellyCY = NaN;
                cell.maxPointRad = 0;
            }
        },
        isFreeSpectate: false,
        isSpectateEnabled: false,
        ws: null,
        socket: null,
        garixFingerprint: null,
        protocolKey: null,
        clientKey: null,
        connectionOpened: false,
        accessTokenSent: false,
        _worldSpectatePending: false,
        _worldSpectatePendingUrl: null,
        _isWorldSpectating: false,
        _worldSpecPanX: 0,
        _worldSpecPanY: 0,
        //clientVersion: 30604,
        clientVersion: master.clientVersion,
        protocolVersion: master.protocolVersion,
        //clientVersionString: '3.6.4',
        clientVersionString: master.clientVersionString,
        xsupportprotoversion: master.xsupportprotoversion,
        time: Date.now(),
        serverTime: 0,
        serverTimeDiff: 0,
        //loggedInTime: 0,
        mapSize: 14142, //14142.13562
        mapOffset: 7071, //7071.067811865476
        mapMinX: -7071,
        mapMinY: -7071,
        mapMaxX: 7071,
        mapMaxY: 7071,

        /* Expanding Land dynamic map state */
        mapEvent: {
            phase: 0,        // 0=normal, 1=expanding, 2=warning, 3=danger, 4=shrinking
            currentSize: 0,
            targetSize: 0,

            /*
             * Authoritative server-supplied map-event center.
             *
             * NEVER assume Expanding Land is centered at 0,0.
             */
            centerX: 0,
            centerY: 0,

            transitionDuration: 0,
            warningDuration: 0,
            startTime: 0,

            // The "old" border before resize started (for zone overlay)
            prevMinX: 0,
            prevMinY: 0,
            prevMaxX: 0,
            prevMaxY: 0,

            active: false
        },
        mapTier: -1,  // current map tier (0-4), set by opcode 200

        /* Expanding Land decay info — populated by unified opcode 203 (0xCB) */
        decayInfo: {
            active: false,
            totalScore: 0,     // ×10 (350 = 35.0)
            threshold: 280,    // ×10000 (2.8%/4s)
            multiplier: 100,   // ×100 (100 = 1.0×)
            virusCount: 0, virusScore: 0, virusMaxSecs: 0,
            splitCount: 0, splitScore: 0, splitMaxSecs: 0,
            ejectCount: 0, ejectScore: 0, ejectMaxSecs: 0,
            dangerCount: 0, dangerScore: 0, dangerMaxSecs: 0,
            decayCount: 0, decayScore: 0, decayMaxSecs: 0,
            inDangerZone: false,
            dangerPhaseSecs: 0,
            decayIntervalSecs: 4
        },

        /* Expanding Land server identification — set true when server sends
         * the LW beacon (opcode 0xF0 + 'LW') during handshake */
        isLegendWorld: false,

        mapOffsetX: 0,
        mapOffsetY: 0,
        mapOffsetFixed: false,
        viewMinX: 0,
        viewMinY: 0,
        viewMaxX: 0,
        viewMaxY: 0,
        //
        camMaxX: 0,
        camMaxY: 0,
        camMinX: 0,
        camMinY: 0,
        /* the visible box (frame-step; camMin/Max is the processing box, #253 ROOT-A09-07) */
        screenMaxX: 0,
        screenMaxY: 0,
        screenMinX: 0,
        screenMinY: 0,
        //
        canvasWidth: 0,
        canvasHeight: 0,
        canvasScale: 1,
        indexedCells: {},
        cells: [],
        removedCells: [],
        food: [],
        viruses: [],
        /* nick -> colour; no prototype (it was an Array: a nick "map" got a function as its
         * colour and "length" threw in the cell update) */
        cellcolors: Object.create(null),
        playerCells: [],
        playerCellIDs: [],
        playerCellsMulti: [],
        fbOnline: [],
        arrowFB: [{}],
        Waves: [],
        ghostCells: [],
        playerX: 0,
        playerY: 0,
        playerXMulti: 0,
        playerYMulti: 0,
        playerSize: 0,
        playerMass: 0,
        totalPlayerMass: 0,
        playerMaxMass: 0,
        playerMinMass: 0,
        playerScore: 0,
        playerSplitCells: 0,
        playerColor: null,
        playerNick: '',
        playerPosition: 0,
        leaderboard: [],
        botNicks: [],
        biggerSTEDCellsCache: [], //Sonia
        biggerTSTECellsCache: [], /* enemies >= 8x dominationRate (triple split range) */
        biggerSTECellsCache: [],
        biggerCellsCache: [],
        smallerCellsCache: [],
        STECellsCache: [],
        STEDCellsCache: [], //Sonia
        SSCellsCache: [],
        STE: 0,
        autoZoom: false,
        zoomValue: 0.1,
        viewX: 0,
        viewY: 0,
        scale: 1,
        viewScale: 1,
        clientX: 0,
        clientY: 0,
        /**
         * @param {number} x
         * @param {number} y
         * @param {number} size
         */
        isInView(x: number, y: number, size: number) {
            var x2s = this.canvasWidth / 2 / this.scale;
            var y2s = this.canvasHeight / 2 / this.scale;
            //console.log("x:" + x + " y:" + y + " i:" + i  + " result:" + !(x + i < this.viewX - s || y + i < this.viewY - o || x - i > this.viewX + s || y - i > this.viewY + o));
            if (x + size < this.viewX - x2s || y + size < this.viewY - y2s || x - size > this.viewX + x2s || y - size > this.viewY + y2s) {
                return false;
            } else {
                return true;
            }
            //return !(x + size < this.viewX - x2s || y + size < this.viewY - y2s || x - size > this.viewX + x2s || y - size > this.viewY + y2s);
        },

        /*
         * Final movement cursor transmitted to the active connection.
         */
        cursorX: 0,
        cursorY: 0,

        /*
         * ═══════════════════════════════════════════════════════════════════
         * SCAN TRICK RUNTIME STATE
         * ═══════════════════════════════════════════════════════════════════
         */
        scanTrickHeld: false,
        scanTrickLMB: false,
        scanTrickActive: false,
        scanTrickSnapped: false,
        scanTrickAngle: 0,
        scanTrickCursorX: 0,
        scanTrickCursorY: 0,
        scanTrickDirectionX: 1,
        scanTrickDirectionY: 0,
        scanTrickRevision: 0,

        /* Line split runtime state (see lineSplit()). lineSplitTarget is in
         * client space, like cursorX/cursorY. lineSplitBurst: the lock is a
         * Starburst's (starburst()), which moves it to each spoke in turn. */
        lineSplitActive: false,
        lineSplitBurst: false,
        lineSplitTarget: null,
        lineSplitUnit: 0,
        lineSplitSeq: 0,
        _lineSplitStatusText: '',

        targetX: 0,
        targetY: 0,
        targetDistance: 0,
        ////
        cRadius: 10,
        cAngle: 4,
        cAngle1: 0,
        cAngle2: 0,
        cAlpha: 1,
        drawCommander: 0,
        ////
        battleRoyale: {
            state: 0,
            players: 0,
            startTime: 0,
            shrinkTime: 0,
            timeLeft: 0,
            x: 0,
            y: 0,
            radius: 0,
            targetX: 0,
            targetY: 0,
            targetRadius: 0,
            maxRadius: 11313,
            rank: [],
            playerRank: 0,
            joined: false
        },
        play: false,
        pause: false,
        targeting: false,
        removePlayerCell: false,
        showCustomSkins: true,
        showFood: true,
        foodIsHidden: false,
        selectBiggestCell: true,
        hideSmallBots: false,
        pressedKeys: {},
        dance: false,
        chatableServer: false
    });
    window._lmCore_world_state = true;
})();
/* lmSetGameMode: the one writer of the game mode (centralized-state STATE-5). It writes
 * legendmod.gameMode and the copies named in also ('master': master.gameMode, 'app':
 * application.gameMode) and returns whether legendmod.gameMode changed. A change sends LMEvents
 * 'gameModeChange' { mode, previous } (the mode without its ':') at once, only while a script
 * listens and only when the mode without its ':' differs (event-driven EV-10a: every writer comes
 * here, so no per-frame compare is left; a script that starts listening gets no event for the
 * mode already set, only for the next change). #gamemode is not written: it holds a Private list
 * entry (5001, ...) where legendmod.gameMode holds the mode that entry plays. why: the caller ('website', 'practice start', 'launch', ...),
 * kept in lmSetGameMode.why for a reader of the last change. */
function lmSetGameMode(mode: string, why: string, also?: ReadonlyArray<'master' | 'app'>): boolean {
    var lm = window.legendmod;
    if (also) {
        if (also.indexOf('master') >= 0) lmSetGameMode.copy(mode, 'master');
        if (also.indexOf('app') >= 0) lmSetGameMode.copy(mode, 'app');
    }
    if (!lm) return false;
    var prev = lm.gameMode;
    if (prev === mode) return false;
    var w: LmGameModeWrite = lm; w.gameMode = mode; /* the one write: readonly on LmConnection */
    lmSetGameMode.why = why;
    /* named LMEvents: publicapi.js finds the events the mod sends by LMEvents.emit('name') */
    var LMEvents = window.LMEvents;
    if (LMEvents && typeof LMEvents._has === 'function' && LMEvents._has('gameModeChange')) {
        var next = String(mode || '').replace(/^:/, ''), was = String(prev || '').replace(/^:/, '');
        if (next !== was) LMEvents.emit('gameModeChange', { mode: next, previous: was });
    }
    return true;
}
lmSetGameMode.why = 'initial';
/* lmSetGameMode.copy: writes only the master or the application copy of the mode (to: 'master' |
 * 'app'; holder: that object when it is not window.master / window.application), not
 * legendmod.gameMode, and sends no event: master.setGameMode keeps master's own mode, the mode
 * pick and setParty the application's next to legendmod's, sendServerData the one it tells the
 * chat server. */
lmSetGameMode.copy = function (mode: string, to: 'master' | 'app', holder?: { gameMode: string } | null): void {
    var h = holder || (to === 'master' ? window.master : window.application);
    if (h) h.gameMode = mode;
};
/* lmSetLegendWorld: the one writer of isLegendWorld, the Expanding Land flag (centralized-state
 * STATE-7), on legendmod or on conn (another object's own flag: the closing connection's in
 * ws-lifecycle.js, the connection's in ws-client.js and packet-dispatcher.js, and the window.LM
 * namespace's copy the region and mode picks also reset). Returns whether it changed. why: the
 * caller ('practice start', 'close', ...), kept in lmSetLegendWorld.why. */
function lmSetLegendWorld(on: boolean, why: string, conn?: { readonly isLegendWorld?: boolean | undefined } | null): boolean {
    var c: LmLegendWorldWrite | null | undefined = conn || window.legendmod; /* the one writer: readonly on LmConnection, LM */
    if (!c) return false;
    var v = on === true;
    if (c.isLegendWorld === v) return false;
    c.isLegendWorld = v;
    lmSetLegendWorld.why = why;
    return true;
}
lmSetLegendWorld.why = 'initial';
