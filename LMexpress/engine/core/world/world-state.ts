// @ts-check
/* world-state.js — World/legendmod base state, jelly prep, quadtree.
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (integrity..chatableServer).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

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
                        /* pad: the Expanding Land deformation cull pad of the renderer (it draws
                         * cells up to ~700 from their position): the same widened test as its GL cull */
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

                if (
                    !inView
                ) {
                    continue;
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
                /* the frame's jelly list is refilled at the start of every jelly frame */
                if (typeof drawRender !== "undefined" && drawRender && drawRender._jellyCellsScratch) drawRender._jellyCellsScratch.length = 0;
            });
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
         * client space, like cursorX/cursorY. */
        lineSplitActive: false,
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
    /* the one write of legendmod.gameMode: it is readonly on LmConnection */
    var w: LmGameModeWrite = lm;
    w.gameMode = mode;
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
    /* the one write of the flag: it is readonly on LmConnection and the window.LM namespace */
    var c: LmLegendWorldWrite | null | undefined = conn || window.legendmod;
    if (!c) return false;
    var v = on === true;
    if (c.isLegendWorld === v) return false;
    c.isLegendWorld = v;
    lmSetLegendWorld.why = why;
    return true;
}
lmSetLegendWorld.why = 'initial';
