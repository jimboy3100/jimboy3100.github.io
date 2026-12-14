// @ts-check
/* render-el-map.js — Expanding Land map deformation, terrain materials, debris, spawn effects.
 * Extracted from LMexpress/engine/ogario.v4.js drawRender (resetDeathScreen..drawSpawnEffect).
 */
(function () {
    var LM = window.legendmod = /** @type {LmConnection} */ ((window.legendmod || {}) as LmConnection);
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        resetDeathScreen() {
            if (typeof window !== 'undefined' && typeof window.lmClearElDeathEffects === 'function') {
                window.lmClearElDeathEffects();
            } else {
                _elDeathVisual = null;
                _screenShakeStart = 0;
                if (typeof window !== 'undefined') window._elDeathUiLockedUntil = 0;
            }
        },
        canvas: null,
        ctx: null,
        overlayCanvas: null,
        overlayCtx: null,
        _gpuSceneActive: false,
        _webglBackgroundActive: false,
        _foregroundCtx: null,
        _overlayFramePrepared: false,
        _retryCanvasFrame: false,
        _renderLayerZ: null,
        canvasWidth: 0,
        canvasHeight: 0,
        camX: 0,
        camY: 0,
        scale: 1,
        fpsLastRequest: null,
        renderedFrames: 0,
        fps: 0,
        fpsAt: null,
        pi2: 2 * Math.PI,
        battleAreaMap: null,
        battleAreaMapCtx: null,
        pieChart: null,
        pellet: null,
        indicator: null,
        //
        counterTime: 0,
        renderTime: 0,
        averageRenderTime: 0,
        renderingDelay: 0,
        lastRenderingDelay: 0,
        /* arrays used as maps by colour string (render.d.ts); through unknown: an empty array
         * literal has no string index */
        cellsColored: /** @type {Record<string, HTMLCanvasElement>} */ ((/** @type {unknown} */ ((([])) as unknown)) as Record<string, HTMLCanvasElement>),


        /*
         * ================================================================
         * EXPANDING LAND — WORLD-SPACE MAP DEFORMATION
         * ================================================================
         *
         * This system deforms RENDERED world coordinates (border, grid,
         * food, debris) using a physics-driven strain spring powered by
         * the actual map border velocity.
         *
         * It NEVER modifies:
         *   - server cell coordinates (cell.x, cell.y, cell.targetX/Y)
         *   - jelly physics or cell.points[]
         *   - quadtree / collision
         *   - mouse commands / movement packets
         *   - gameplay state
         *
         * Active ONLY on Expanding Land servers.
         */
        _elMapDeform: {
            lastFrameTime: 0,
            lastMapSize: 0,
            filteredVelocity: 0,
            strain: 0,
            strainVelocity: 0,
            targetStrain: 0,
            wavePhase: 0,
            waveEnergy: 0,
            /*
             * Current authoritative Expanding Land phase:
             *
             * 0 normal
             * 1 expansion
             * 2 contraction warning
             * 3 contraction danger
             * 4 shrinking
             */
            phase: 0,


            /*
             * +1 expanding / outward material response
             * -1 contracting / inward material response
             *  0 completely settled
             */
            direction: 0,


            /*
             * Whether the deformation field needs rendering.
             */
            visible: false,


            /*
             * ============================================================
             * EXPANDING LAND JOIN SYNCHRONIZATION
             * ============================================================
             *
             * The LW beacon and opcode-200 resize event are independent
             * packets.
             *
             * The server can already be expanding when the beacon finally
             * establishes:
             *
             *      LM.isLegendWorld
             *      LM.serverType === 'expandingland'
             *
             * Therefore the beacon must reconcile the renderer with any
             * mapEvent state that was received immediately before it.
             *
             * joinTriggered also prevents duplicate LW beacon packets from
             * restarting the physical effect.
             */
            joinTriggered: false,


            /*
             * Map-edge debris requested by join/reconciliation is deferred
             * until the authoritative opcode-64 border has been accepted.
             */
            joinDebrisPending: 0,

            joinDebrisDirection: 1,

            joinDebrisStrength: 0,


            /*
             * Current authoritative deformation origin and extents.
             */
            centerX: 0,
            centerY: 0,
            halfW: 1,
            halfH: 1,


            /*
             * Fractional debris emission is accumulated here so behaviour
             * does not depend on frame rate.
             */
            debrisCarry: 0
        },

        _elMapDebris: [],

        _elMapScratch: { x: 0, y: 0 },
        _elMapPointA: { x: 0, y: 0, localScale: 1, weight: 0 },
        _elMapPointB: { x: 0, y: 0, localScale: 1, weight: 0 },


        isLegendWorldMapDeformationServer() {
            return !!(
                typeof LM !== 'undefined' &&
                LM &&
                LM.isLegendWorld === true &&
                LM.serverType === 'expandingland'
            );
        },


        isLegendWorldMapDeformationVisible() {
            return !!(
                this.isLegendWorldMapDeformationServer() &&
                this._elMapDeform &&
                this._elMapDeform.visible
            );
        },


        resetLegendWorldMapDeformation() {
            var s = this._elMapDeform;
            if (!s) return;
            s.lastFrameTime = 0;
            s.lastMapSize = 0;
            s.filteredVelocity = 0;
            s.strain = 0;
            s.strainVelocity = 0;
            s.targetStrain = 0;
            s.wavePhase = 0;
            s.waveEnergy = 0;
            s.phase =
                0;

            s.direction =
                0;

            s.visible =
                false;


            /*
             * A new authoritative Expanding Land connection is allowed to
             * trigger the material-entry response again.
             */
            s.joinTriggered =
                false;


            s.joinDebrisPending =
                0;

            s.joinDebrisDirection =
                1;

            s.joinDebrisStrength =
                0;


            s.centerX =
                0;

            s.centerY =
                0;

            s.halfW =
                1;

            s.halfH =
                1;


            s.debrisCarry =
                0;
            if (this._elMapDebris) {
                this._elMapDebris.length = 0;
            }
        },


        /*
         * Called from opcode 200 (handleMapEvent).
         * Gives the renderer immediate knowledge of the semantic phase.
         */
        onLegendWorldMapEvent(
            eventType, _currentSize, _targetSize,
            centerX, centerY
        ) {
            if (!this.isLegendWorldMapDeformationServer()) {
                this.resetLegendWorldMapDeformation();
                return;
            }

            var s = this._elMapDeform;

            var cx = Number(centerX);
            var cy = Number(centerY);
            if (Number.isFinite(cx)) s.centerX = cx;
            if (Number.isFinite(cy)) s.centerY = cy;

            s.phase = (eventType >= 1 && eventType <= 4)
                ? eventType : 0;

            switch (eventType) {
                case 1: /* EXPANSION START */
                    s.direction = 1;
                    s.targetStrain = Math.max(
                        s.targetStrain, 0.008
                    );
                    s.waveEnergy = Math.max(
                        s.waveEnergy, 0.0045
                    );
                    s.visible = true;
                    break;

                case 2: /* CONTRACTION WARNING */
                    s.direction = -1;
                    s.targetStrain = -0.0015;
                    s.waveEnergy = Math.max(
                        s.waveEnergy, 0.0015
                    );
                    s.visible = true;
                    break;

                case 3: /* CONTRACTION DANGER */
                    s.direction = -1;
                    s.targetStrain = -0.0035;
                    s.waveEnergy = Math.max(
                        s.waveEnergy, 0.0025
                    );
                    s.visible = true;
                    break;

                case 4: /* SHRINK START */
                    s.direction = -1;
                    s.targetStrain = Math.min(
                        s.targetStrain, -0.009
                    );
                    s.waveEnergy = Math.max(
                        s.waveEnergy, 0.0055
                    );
                    s.visible = true;
                    break;

                case 5: /* RESIZE COMPLETE */
                    s.phase = 0;
                    s.direction = 0;
                    s.targetStrain = 0;
                    s.waveEnergy = Math.max(
                        s.waveEnergy, 0.002
                    );
                    s.visible = true;
                    break;

                default:
                    s.phase = 0;
                    s.direction = 0;
                    s.targetStrain = 0;
                    break;
            }
        },


        /*
         * ================================================================
         * EXPANDING LAND — AUTHORITATIVE CONNECTION MATERIALIZATION
         * ================================================================
         *
         * Called ONLY after the LW beacon has positively identified the
         * socket as Expanding Land.
         *
         *
         * THIS IS NOT THE OLD ENTRANCE ANIMATION.
         *
         * We do NOT:
         *
         *      scale the Canvas
         *      rotate the camera
         *      fade an overlay
         *      translate DOM elements
         *      touch cell.points[]
         *
         *
         * Instead we inject an initial physical displacement into the SAME
         * map-material deformation field used by:
         *
         *      border
         *      grid
         *      sectors
         *      custom terrain/background
         *      food
         *      ordinary non-jelly bodies
         *      world debris
         *
         *
         * The spring then returns the geometry naturally to equilibrium.
         *
         * If a real opcode-200 event was already received before the beacon,
         * that event takes priority and we reconstruct its live deformation
         * state instead of pretending the map is stable.
         * ================================================================
         */
        onLegendWorldConnected(
            mapEventSnapshot
        ) {
            /*
             * HARD GATE.
             *
             * Even if some other private server accidentally calls this
             * method, absolutely nothing happens.
             */
            if (
                !this
                    .isLegendWorldMapDeformationServer()
            ) {
                return false;
            }


            var state =
                this._elMapDeform;


            if (
                !state
            ) {
                return false;
            }


            /*
             * LW beacon can theoretically be repeated.
             *
             * Never restart the world-entry deformation on the same socket.
             */
            if (
                state.joinTriggered
            ) {
                return false;
            }


            state.joinTriggered =
                true;


            /*
             * ============================================================
             * READ CURRENT PHYSICAL MAP
             * ============================================================
             */
            var minX =
                Number(
                    LM.mapMinX
                );


            var minY =
                Number(
                    LM.mapMinY
                );


            var maxX =
                Number(
                    LM.mapMaxX
                );


            var maxY =
                Number(
                    LM.mapMaxY
                );


            /*
             * Defensive fallback only.
             *
             * Normally opcode 64 supplies real borders.
             */
            if (
                !Number.isFinite(
                    minX
                ) ||
                !Number.isFinite(
                    minY
                ) ||
                !Number.isFinite(
                    maxX
                ) ||
                !Number.isFinite(
                    maxY
                ) ||
                maxX <=
                    minX ||
                maxY <=
                    minY
            ) {
                var fallbackSize =
                    Number(
                        LM.mapSize
                    );


                if (
                    !Number.isFinite(
                        fallbackSize
                    ) ||
                    fallbackSize <=
                        0
                ) {
                    fallbackSize =
                        14142;
                }


                var fallbackHalf =
                    fallbackSize *
                    0.5;


                minX =
                    -fallbackHalf;

                minY =
                    -fallbackHalf;

                maxX =
                    fallbackHalf;

                maxY =
                    fallbackHalf;
            }


            var mapWidth =
                maxX -
                minX;


            var mapHeight =
                maxY -
                minY;


            state.centerX =
                (
                    minX +
                    maxX
                ) *
                0.5;


            state.centerY =
                (
                    minY +
                    maxY
                ) *
                0.5;


            state.halfW =
                Math.max(
                    1,
                    mapWidth *
                        0.5
                );


            state.halfH =
                Math.max(
                    1,
                    mapHeight *
                        0.5
                );


            state.lastMapSize =
                Math.max(
                    1,
                    (
                        mapWidth +
                        mapHeight
                    ) *
                        0.5
                );


            state.lastFrameTime =
                performance.now();


            state.filteredVelocity =
                0;


            state.debrisCarry =
                0;


            /*
             * ============================================================
             * RECONCILE AN OPCODE-200 EVENT THAT ARRIVED BEFORE THE BEACON
             * ============================================================
             *
             * This is the important race fix.
             */
            var eventState =
                mapEventSnapshot ||
                (
                    LM &&
                    LM.mapEvent
                        ? LM.mapEvent
                        : null
                );


            var livePhase =
                (
                    eventState &&
                    eventState.active
                )
                    ? Number(
                        eventState.phase
                    )
                    : 0;


            if (
                eventState && livePhase >=
                    1 &&
                livePhase <=
                    4
            ) {
                /*
                 * Replay the already-known semantic phase NOW that the hard
                 * Expanding Land server gate can succeed.
                 */
                this
                    .onLegendWorldMapEvent(
                        livePhase,

                        Number(
                            eventState.currentSize
                        ) ||
                            state.lastMapSize,

                        Number(
                            eventState.targetSize
                        ) ||
                            state.lastMapSize,

                        Number.isFinite(
                            Number(
                                eventState.centerX
                            )
                        )
                            ? Number(
                                eventState.centerX
                            )
                            : state.centerX,

                        Number.isFinite(
                            Number(
                                eventState.centerY
                            )
                        )
                            ? Number(
                                eventState.centerY
                            )
                            : state.centerY
                    );


                /*
                 * ========================================================
                 * PHYSICAL INITIAL CONDITION FOR THE LIVE PHASE
                 * ========================================================
                 *
                 * We do not merely set "visible=true".
                 *
                 * The world receives momentum appropriate to what the server
                 * is currently doing.
                 */
                if (
                    livePhase ===
                    1
                ) {
                    /*
                     * EXPANDING:
                     *
                     * Begin slightly compressed, then the real outward target
                     * tension pulls the map through equilibrium.
                     */
                    state.strain =
                        Math.min(
                            state.strain,
                            -0.016
                        );


                    state.strainVelocity =
                        Math.max(
                            state.strainVelocity,
                            0.23
                        );


                    state.direction =
                        1;


                    state.waveEnergy =
                        Math.max(
                            state.waveEnergy,
                            0.010
                        );


                    state.joinDebrisPending =
                        28;


                    state.joinDebrisDirection =
                        1;


                    state.joinDebrisStrength =
                        0.68;
                }


                else if (
                    livePhase ===
                    2
                ) {
                    /*
                     * CONTRACTION WARNING:
                     *
                     * Very small outward pre-load before compression begins.
                     */
                    state.strain =
                        Math.max(
                            state.strain,
                            0.0035
                        );


                    state.strainVelocity =
                        Math.min(
                            state.strainVelocity,
                            -0.045
                        );


                    state.direction =
                        -1;


                    state.waveEnergy =
                        Math.max(
                            state.waveEnergy,
                            0.002
                        );


                    state.joinDebrisPending =
                        5;


                    state.joinDebrisDirection =
                        -1;


                    state.joinDebrisStrength =
                        0.18;
                }


                else if (
                    livePhase ===
                    3
                ) {
                    /*
                     * DANGER:
                     *
                     * Map has visible accumulated compression.
                     */
                    state.strain =
                        Math.max(
                            state.strain,
                            0.0055
                        );


                    state.strainVelocity =
                        Math.min(
                            state.strainVelocity,
                            -0.08
                        );


                    state.direction =
                        -1;


                    state.waveEnergy =
                        Math.max(
                            state.waveEnergy,
                            0.004
                        );


                    state.joinDebrisPending =
                        12;


                    state.joinDebrisDirection =
                        -1;


                    state.joinDebrisStrength =
                        0.38;
                }


                else {
                    /*
                     * SHRINKING:
                     *
                     * Strong inward material impulse.
                     */
                    state.strain =
                        Math.max(
                            state.strain,
                            0.013
                        );


                    state.strainVelocity =
                        Math.min(
                            state.strainVelocity,
                            -0.22
                        );


                    state.direction =
                        -1;


                    state.waveEnergy =
                        Math.max(
                            state.waveEnergy,
                            0.010
                        );


                    state.joinDebrisPending =
                        28;


                    state.joinDebrisDirection =
                        -1;


                    state.joinDebrisStrength =
                        0.70;
                }


                state.visible =
                    true;


                return true;
            }


            /*
             * ============================================================
             * STABLE MAP JOIN
             * ============================================================
             *
             * There is no live resize event.
             *
             * We STILL want the Expanding Land world itself to physically
             * materialize when entering the server, as it did before.
             *
             * But instead of the obsolete:
             *
             *      Canvas scale
             *      Canvas rotation
             *      globalAlpha fade
             *
             * the terrain starts with a small inward elastic displacement.
             *
             * The SAME deformation field then expands:
             *
             *      border
             *      grid
             *      sectors
             *      background mesh
             *      food
             *      non-jelly attached geometry
             *
             * outward toward its real coordinates.
             *
             * There is no fixed animation duration.
             *
             * The spring reaches equilibrium according to its actual physical
             * state.
             * ============================================================
             */
            state.phase =
                0;


            state.direction =
                1;


            state.targetStrain =
                0;


            /*
             * Begin with outer terrain compressed toward the map centre.
             */
            state.strain =
                -0.018;


            /*
             * Outward initial material momentum.
             */
            state.strainVelocity =
                0.25;


            /*
             * Ripple propagates from map edge into the interior.
             */
            state.wavePhase =
                0;


            state.waveEnergy =
                0.0105;


            state.visible =
                true;


            /*
             * Defer edge fragments until the real map border has definitely
             * been accepted.
             */
            state.joinDebrisPending =
                24;


            state.joinDebrisDirection =
                1;


            state.joinDebrisStrength =
                0.52;


            return true;
        },


        /*
         * onLegendWorldPlayerSpawn() and tryStartLegendWorldPlayerSpawnEffect()
         * REMOVED — dead code from abandoned player-join deformation system.
         *
         * The server-join entrance is handled by:
         *
         *      LW beacon → onLegendWorldConnected() → _elWorldEntrance
         *
         * The player-centered cyan spawn burst is handled by:
         *
         *      onPlayerSpawn() → triggerSpawnEffect()
         */


        /*
         * Per-frame deformation physics.
         * Measures actual border movement and drives a damped spring.
         */
        updateLegendWorldMapDeformation(nowMs) {
            if (!this.isLegendWorldMapDeformationServer()) {
                if (
                    this._elMapDeform &&
                    (this._elMapDeform.visible ||
                     this._elMapDeform.strain !== 0 ||
                     this._elMapDebris.length)
                ) {
                    this.resetLegendWorldMapDeformation();
                }
                return;
            }

            var s = this._elMapDeform;

            var minX = Number(LM.mapMinX);
            var maxX = Number(LM.mapMaxX);
            var minY = Number(LM.mapMinY);
            var maxY = Number(LM.mapMaxY);

            if (
                !Number.isFinite(minX) ||
                !Number.isFinite(maxX) ||
                !Number.isFinite(minY) ||
                !Number.isFinite(maxY) ||
                maxX <= minX || maxY <= minY
            ) {
                return;
            }

            /* Map center — prefer event center, fall back to border midpoint */
            var mapCenterX = (minX + maxX) * 0.5;
            var mapCenterY = (minY + maxY) * 0.5;

            s.centerX = mapCenterX;
            s.centerY = mapCenterY;
            s.halfW = Math.max(1, (maxX - minX) * 0.5);
            s.halfH = Math.max(1, (maxY - minY) * 0.5);

            var mapWidth = maxX - minX;
            var mapHeight = maxY - minY;
            var mapSize = (mapWidth + mapHeight) * 0.5;

            var now = Number.isFinite(Number(nowMs))
                ? Number(nowMs) : performance.now();

            /* First frame: seed only */
            if (!s.lastFrameTime || !s.lastMapSize) {
                s.lastFrameTime = now;
                s.lastMapSize = mapSize;
                this.updateLegendWorldMapDebris(0);
                return;
            }

            var dt = (now - s.lastFrameTime) / 1000;
            s.lastFrameTime = now;

            if (!Number.isFinite(dt) || dt <= 0) dt = 0;
            else if (dt > 0.10) dt = 0.10;

            var deltaSize = mapSize - s.lastMapSize;
            s.lastMapSize = mapSize;

            var rawVelocity = dt > 0
                ? deltaSize / dt : 0;
            if (!Number.isFinite(rawVelocity)) rawVelocity = 0;

            /* Exponential low-pass filter */
            var vFollow = 1 - Math.exp(-dt * 8);
            s.filteredVelocity += (rawVelocity - s.filteredVelocity) * vFollow;

            var motion = Math.max(
                -1, Math.min(1, s.filteredVelocity / 3000)
            );

            if (
                s.phase === 1
            ) {
                s.direction =
                    1;

                s.targetStrain =
                    0.006 +
                    Math.max(
                        0,
                        motion
                    ) *
                    0.014;
            }

            else if (
                s.phase === 2
            ) {
                s.direction =
                    -1;

                s.targetStrain =
                    -0.0015;
            }

            else if (
                s.phase === 3
            ) {
                s.direction =
                    -1;

                s.targetStrain =
                    -0.0035;
            }

            else if (
                s.phase === 4
            ) {
                s.direction =
                    -1;

                s.targetStrain =
                    -0.008 -
                    Math.max(
                        0,
                        -motion
                    ) *
                    0.017;
            }

            else {
                s.targetStrain =
                    0;
            }

            /* Damped physical spring. */
            var springK = 52.0;
            var dampingC = 13.0;


            var accel =
                (
                    s.targetStrain -
                    s.strain
                ) *
                springK -
                s.strainVelocity *
                dampingC;


            s.strainVelocity +=
                accel *
                dt;


            s.strain +=
                s.strainVelocity *
                dt;


            s.strain =
                Math.max(
                    -0.035,
                    Math.min(
                        0.035,
                        s.strain
                    )
                );


            /* ── Travelling surface ripple ── */
            var relMove = Math.abs(deltaSize) /
                Math.max(1, mapSize);
            var moveWave = Math.min(0.014, relMove * 7);
            if (moveWave > s.waveEnergy) {
                s.waveEnergy = moveWave;
            }
            s.waveEnergy *= Math.exp(-dt * 4.3);
            s.wavePhase += dt * (s.direction < 0 ? 10 : 8);
            if (s.wavePhase > Math.PI * 4096) {
                s.wavePhase %= Math.PI * 2;
            }

            /* ── Edge debris from actual border delta ── */
            if (
                dt > 0 &&
                Math.abs(deltaSize) > 0.01 &&
                (s.phase === 1 || s.phase === 4)
            ) {
                var debStr = Math.min(
                    1,
                    Math.abs(s.filteredVelocity) / 2200
                );
                s.debrisCarry += Math.abs(deltaSize) *
                    (0.006 + debStr * 0.010);
                var emit = Math.min(
                    12, Math.floor(s.debrisCarry)
                );
                if (emit > 0) {
                    s.debrisCarry -= emit;
                    this.spawnLegendWorldMapDebris(
                        s.phase === 1 ? 1 : -1,
                        emit, debStr
                    );
                }
            }


            /*
             * ============================================================
             * JOIN-DEBRIS BATCH SPAWNING
             * ============================================================
             *
             * joinDebrisPending is set once by onLegendWorldConnected and
             * never refilled.
             *
             * Each frame drains a portion proportional to the frame length
             * and the current wave energy.
             */
            if (
                s.joinDebrisPending >
                    0
            ) {
                /*
                 * Rate: higher wave energy = faster drain.
                 *
                 * Minimum 1 per frame so we always converge to 0.
                 */
                var joinRate =
                    Math.max(
                        1,
                        Math.ceil(
                            s.joinDebrisPending *
                                Math.min(
                                    0.35,
                                    dt *
                                        2.5
                                )
                        )
                    );


                var joinEmit =
                    Math.min(
                        joinRate,
                        s.joinDebrisPending
                    );


                s.joinDebrisPending -=
                    joinEmit;


                if (
                    joinEmit > 0
                ) {
                    this
                        .spawnLegendWorldMapDebris(
                            s.joinDebrisDirection,
                            joinEmit,
                            s.joinDebrisStrength
                        );
                }
            }


            this.updateLegendWorldMapDebris(dt);

            /* Keep rendering while spring/debris settling */
            s.visible =
                Math.abs(
                    s.strain
                ) >
                    0.0001 ||
                Math.abs(
                    s.strainVelocity
                ) >
                    0.0001 ||
                s.waveEnergy >
                    0.0001 ||
                s.phase >
                    0 ||
                s.joinDebrisPending >
                    0 ||
                this._elMapDebris.length >
                    0;
        },


        /*
         * The single source of truth for world-coordinate deformation.
         *
         * Radial distortion relative to map center:
         *   - center: ~no deformation
         *   - edge: maximum deformation
         *
         * Uses square-normalized distance for rectangular maps.
         */
        deformWorldPoint(wx, wy, out) {
            var s = this._elMapDeform;
            if (!out) out = this._elMapScratch;

            if (!s || !s.visible) {
                out.x = wx;
                out.y = wy;
                return out;
            }

            var nx = (wx - s.centerX) / s.halfW;
            var ny = (wy - s.centerY) / s.halfH;

            /* Square-normalized edge distance (0 at center, 1 at border) */
            var edgeDist = Math.max(
                Math.abs(nx), Math.abs(ny)
            );

            /* Cubic ramp — center nearly still, edge strongest */
            var weight = edgeDist * edgeDist * edgeDist;

            /* Strain: radial stretch/compress. */
            var radialOffset =
                s.strain *
                weight;


            /* Travelling ripple */
            var ripple = 0;
            if (s.waveEnergy > 0.0001) {
                ripple = s.waveEnergy *
                    Math.sin(
                        edgeDist * 12 - s.wavePhase
                    ) *
                    weight * 0.35;
            }

            var totalOffset = radialOffset + ripple;

            /* Apply deformation along the radial direction */
            var dx = wx - s.centerX;
            var dy = wy - s.centerY;
            var len = Math.sqrt(dx * dx + dy * dy);

            if (len < 0.001) {
                out.x = wx;
                out.y = wy;
                return out;
            }

            var unitX = dx / len;
            var unitY = dy / len;

            /* Scale deformation by the map half-size so it's proportional */
            var halfSize = Math.max(s.halfW, s.halfH);
            var displacement = totalOffset * halfSize;

            out.x = wx + unitX * displacement;
            out.y = wy + unitY * displacement;
            return out;
        },


        /*
         * ================================================================
         * EXPANDING LAND — TERRAIN RENDER POINT
         * ================================================================
         * Wrapper around deformWorldPoint that also provides localScale
         * and weight for downstream consumers.
         */
        getLegendWorldMapRenderPoint(worldX, worldY, out) {
            out = out || this._elMapScratch;
            var x = Number(worldX);
            var y = Number(worldY);
            if (!Number.isFinite(x)) x = 0;
            if (!Number.isFinite(y)) y = 0;

            this.deformWorldPoint(x, y, out);

            /* Compute local scale from strain + edge weight */
            var s = this._elMapDeform;
            if (s && s.visible) {
                var nx = (x - s.centerX) / s.halfW;
                var ny = (y - s.centerY) / s.halfH;
                var edgeDist = Math.max(Math.abs(nx), Math.abs(ny));
                var weight = edgeDist * edgeDist * edgeDist;
                out.localScale = 1 + s.strain * weight;
                out.weight = weight;
            } else {
                out.localScale = 1;
                out.weight = 0;
            }
            return out;
        },


        /*
         * ────────────────────────────────────────────────────────────────
         * EXPANDING LAND — HOT-PATH HELPERS
         * ────────────────────────────────────────────────────────────────
         *
         * These must live OUTSIDE getLegendWorldLandMaterialAlpha() to
         * avoid allocating new function objects on every call.
         *
         * The material alpha function is invoked per grid segment, per
         * sector segment, per food pellet, and per sector label every
         * frame — thousands of times.
         */
        _elClamp01(
            value
        ) {
            return Math.max(
                0,
                Math.min(
                    1,
                    value
                )
            );
        },


        _elSmooth01(
            value
        ) {
            value =
                this._elClamp01(
                    value
                );


            return (
                value *
                value *
                (
                    3 -
                    2 *
                    value
                )
            );
        },


        /*
         * ================================================================
         * EXPANDING LAND — LAND MATERIALIZATION / DESTRUCTION FRONT
         * ================================================================
         *
         * THIS IS NOT ANOTHER SHOCKWAVE SYSTEM.
         *
         * Existing systems remain authoritative for:
         *
         *      deformWorldPoint()
         *      waveEnergy
         *      _elMapDebris
         *
         * This only calculates how visually SOLID the existing land
         * material should be at one raw world coordinate.
         *
         *
         * EXPANSION:
         *
         *      old terrain                    = fully solid
         *      newly exposed terrain          = fades in behind border
         *      food                           = appears after terrain
         *
         *
         * CONTRACTION:
         *
         *      safe target terrain            = fully solid
         *      doomed outer terrain           = fractures near border
         *      food                           = fades faster
         *
         *
         * NEVER modifies:
         *
         *      LM.mapMinX / mapMaxX
         *      cell.x / cell.y
         *      food.x / food.y
         *      collision
         *      movement
         *      network state
         *      jelly physics
         *      cell.points[]
         * ================================================================
         */
        getLegendWorldLandMaterialAlpha(
            worldX,
            worldY,
            materialKind
        ) {
            var s =
                this._elMapDeform;


            if (
                !s ||
                !s.visible ||
                !this.isLegendWorldMapDeformationServer()
            ) {
                return 1;
            }


            /*
             * Border is never hidden by the material front.
             *
             * Border presentation is changed separately below.
             */
            if (
                materialKind ===
                    'border'
            ) {
                return 1;
            }


            var me =
                LM.mapEvent;


            if (
                !me ||
                !me.active ||
                s.phase <= 0
            ) {
                return 1;
            }


            var x =
                Number(
                    worldX
                );


            var y =
                Number(
                    worldY
                );


            if (
                !Number.isFinite(x) ||
                !Number.isFinite(y)
            ) {
                return 1;
            }


            var mapMinX =
                Number(
                    LM.mapMinX
                );


            var mapMinY =
                Number(
                    LM.mapMinY
                );


            var mapMaxX =
                Number(
                    LM.mapMaxX
                );


            var mapMaxY =
                Number(
                    LM.mapMaxY
                );


            if (
                !Number.isFinite(mapMinX) ||
                !Number.isFinite(mapMinY) ||
                !Number.isFinite(mapMaxX) ||
                !Number.isFinite(mapMaxY) ||
                mapMaxX <= mapMinX ||
                mapMaxY <= mapMinY
            ) {
                return 1;
            }


            /*
             * Outside current authoritative map = void.
             */
            /*
             * Circular map: the Expanding Land map is the circle inscribed in mapMin/Max (server mapscaler.c, Canvas and WebGL border renderers), not the bounding square.
             */
            var mapCX =
                (mapMinX + mapMaxX) * 0.5;
            var mapCY =
                (mapMinY + mapMaxY) * 0.5;
            var mapR =
                Math.max(
                    mapMaxX - mapMinX,
                    mapMaxY - mapMinY
                ) * 0.5;
            var distFromMapCenter =
                Math.sqrt(
                    (x - mapCX) * (x - mapCX) +
                    (y - mapCY) * (y - mapCY)
                );
            if (
                distFromMapCenter >
                    mapR
            ) {
                return 0;
            }


            /*
             * clamp01 / smooth01 moved to _elClamp01 / _elSmooth01
             * renderer methods to avoid per-call allocation.
             */


            /*
             * Distance from point to the CURRENT authoritative circular
             * border.
             *
             *      0 = directly at border
             *      increasing = further into established land
             */
            var depthToCurrentBorder =
                Math.max(
                    0,
                    mapR -
                        distFromMapCenter
                );


            var alpha =
                1;


            /*
             * ============================================================
             * EXPANSION
             * ============================================================
             *
             * The previous map rectangle is permanent/old land.
             *
             * Only material lying OUTSIDE the old rectangle but INSIDE the
             * current rectangle is considered newly formed.
             */
            if (
                s.phase ===
                    1
            ) {
                var prevMinX =
                    Number(
                        me.prevMinX
                    );


                var prevMinY =
                    Number(
                        me.prevMinY
                    );


                var prevMaxX =
                    Number(
                        me.prevMaxX
                    );


                var prevMaxY =
                    Number(
                        me.prevMaxY
                    );


                var hasPreviousBorder =
                    Number.isFinite(
                        prevMinX
                    ) &&
                    Number.isFinite(
                        prevMinY
                    ) &&
                    Number.isFinite(
                        prevMaxX
                    ) &&
                    Number.isFinite(
                        prevMaxY
                    ) &&
                    prevMaxX >
                        prevMinX &&
                    prevMaxY >
                        prevMinY;


                if (
                    hasPreviousBorder
                ) {
                    /* inside the previous (circular) border */
                    var prevCX =
                        (prevMinX + prevMaxX) * 0.5;
                    var prevCY =
                        (prevMinY + prevMaxY) * 0.5;
                    var prevR =
                        Math.max(
                            prevMaxX - prevMinX,
                            prevMaxY - prevMinY
                        ) * 0.5;
                    var wasOldLand =
                        (x - prevCX) * (x - prevCX) +
                        (y - prevCY) * (y - prevCY) <=
                        prevR * prevR;


                    /*
                     * Old land stays untouched.
                     */
                    if (
                        !wasOldLand
                    ) {
                        var currentWidth =
                            mapMaxX -
                            mapMinX;


                        var currentHeight =
                            mapMaxY -
                            mapMinY;


                        var currentSize =
                            (
                                currentWidth +
                                currentHeight
                            ) *
                            0.5;


                        /* opcode 200 sends the equal-area map size; the
                         * border (currentSize) is the circle's diameter,
                         * 2 * size / sqrt(pi) (setMapOffset, mapscaler.c) */
                        var targetSize =
                            Number(
                                me.targetSize
                            ) * 2 / Math.sqrt(Math.PI);


                        var remainingGrowth =
                            Number.isFinite(
                                targetSize
                            ) &&
                            targetSize >
                                0
                                ?
                                Math.max(
                                    0,
                                    targetSize -
                                        currentSize
                                )
                                :
                                0;


                        /*
                         * Early expansion:
                         *
                         *      long materialization wake
                         *
                         * Near target:
                         *
                         *      wake tightens automatically
                         *
                         * This prevents a huge visible snap when opcode 200
                         * reports RESIZE_COMPLETE.
                         */
                        var revealTail =
                            Math.max(
                                90,
                                Math.min(
                                    620,
                                    110 +
                                        remainingGrowth *
                                            0.10
                                )
                            );


                        /*
                         * Directly at expanding border:
                         *
                         *      alpha ≈ 0
                         *
                         * Behind border:
                         *
                         *      alpha → 1
                         */
                        alpha =
                            this._elSmooth01(
                                depthToCurrentBorder /
                                    revealTail
                            );


                        /*
                         * FOOD APPEARS AFTER TERRAIN.
                         *
                         * Existing server food is not changed.
                         *
                         * We only delay visual opacity.
                         */
                        if (
                            materialKind ===
                                'food'
                        ) {
                            alpha =
                                this._elSmooth01(
                                    (
                                        alpha -
                                        0.24
                                    ) /
                                    0.76
                                );
                        }


                        /*
                         * Sector text follows its forming sector.
                         */
                        else if (
                            materialKind ===
                                'label'
                        ) {
                            alpha =
                                this._elSmooth01(
                                    (
                                        alpha -
                                        0.10
                                    ) /
                                    0.90
                                );
                        }
                    }
                }
            }


            /*
             * ============================================================
             * CONTRACTION
             * ============================================================
             *
             * Determine which area survives using opcode-200 targetSize.
             *
             * The map is circular (see above); the target radius scales
             * with targetSize.
             *
             * Preserve the previous rectangle's aspect ratio.
             */
            else if (
                s.phase ===
                    2 ||
                s.phase ===
                    3 ||
                s.phase ===
                    4
            ) {
                var eventCenterX =
                    Number(
                        me.centerX
                    );


                var eventCenterY =
                    Number(
                        me.centerY
                    );


                if (
                    !Number.isFinite(
                        eventCenterX
                    )
                ) {
                    eventCenterX =
                        (
                            mapMinX +
                            mapMaxX
                        ) *
                        0.5;
                }


                if (
                    !Number.isFinite(
                        eventCenterY
                    )
                ) {
                    eventCenterY =
                        (
                            mapMinY +
                            mapMaxY
                        ) *
                        0.5;
                }


                var previousWidth =
                    Number(
                        me.prevMaxX
                    ) -
                    Number(
                        me.prevMinX
                    );


                var previousHeight =
                    Number(
                        me.prevMaxY
                    ) -
                    Number(
                        me.prevMinY
                    );


                if (
                    !Number.isFinite(
                        previousWidth
                    ) ||
                    previousWidth <=
                        0
                ) {
                    previousWidth =
                        mapMaxX -
                        mapMinX;
                }


                if (
                    !Number.isFinite(
                        previousHeight
                    ) ||
                    previousHeight <=
                        0
                ) {
                    previousHeight =
                        mapMaxY -
                        mapMinY;
                }


                var eventCurrentSize =
                    Number(
                        me.currentSize
                    );


                if (
                    !Number.isFinite(
                        eventCurrentSize
                    ) ||
                    eventCurrentSize <=
                        0
                ) {
                    eventCurrentSize =
                        (
                            previousWidth +
                            previousHeight
                        ) *
                        0.5;
                }


                var eventTargetSize =
                    Number(
                        me.targetSize
                    );


                if (
                    !Number.isFinite(
                        eventTargetSize
                    ) ||
                    eventTargetSize <=
                        0
                ) {
                    eventTargetSize =
                        eventCurrentSize;
                }


                /*
                 * Preserve rectangular aspect ratio.
                 */
                var targetRatio =
                    Math.max(
                        0.001,
                        eventTargetSize /
                            Math.max(
                                1,
                                eventCurrentSize
                            )
                    );


                var targetHalfW =
                    previousWidth *
                    0.5 *
                    targetRatio;


                var targetHalfH =
                    previousHeight *
                    0.5 *
                    targetRatio;


                /* inside the target circle */
                var targetR =
                    Math.max(
                        targetHalfW,
                        targetHalfH
                    );
                var insideSafeTarget =
                    (x - eventCenterX) * (x - eventCenterX) +
                    (y - eventCenterY) * (y - eventCenterY) <=
                    targetR * targetR;


                /*
                 * Never damage terrain that survives the contraction.
                 */
                if (
                    !insideSafeTarget
                ) {
                    /*
                     * WARNING PHASE:
                     *
                     * Keep actual terrain fully intact.
                     */
                    if (
                        s.phase ===
                            2
                    ) {
                        alpha =
                            1;
                    }


                    /*
                     * DANGER PHASE:
                     *
                     * Start only a small pre-fade at the extreme border.
                     */
                    else if (
                        s.phase ===
                            3
                    ) {
                        alpha =
                            0.82 +
                            0.18 *
                            this._elSmooth01(
                                depthToCurrentBorder /
                                    260
                            );
                    }


                    /*
                     * SHRINKING:
                     *
                     * The real moving authoritative border becomes the
                     * destruction front.
                     */
                    else {
                        var currentWidth2 =
                            mapMaxX -
                            mapMinX;


                        var currentHeight2 =
                            mapMaxY -
                            mapMinY;


                        var currentSize2 =
                            (
                                currentWidth2 +
                                currentHeight2
                            ) *
                            0.5;


                        var remainingShrink =
                            Math.max(
                                0,
                                currentSize2 -
                                    eventTargetSize
                            );


                        var destructionTail =
                            Math.max(
                                130,
                                Math.min(
                                    720,
                                    180 +
                                        remainingShrink *
                                            0.08
                                )
                            );


                        alpha =
                            this._elSmooth01(
                                depthToCurrentBorder /
                                    destructionTail
                            );


                        /*
                         * Food dissolves faster than terrain.
                         */
                        if (
                            materialKind ===
                                'food'
                        ) {
                            alpha =
                                Math.pow(
                                    alpha,
                                    1.75
                                );
                        }


                        /*
                         * Existing grid/sector line gets broken into fragments
                         * close to the destruction front.
                         *
                         * No new geometry subsystem.
                         *
                         * Deterministic hash means no flickering randomness
                         * between frames.
                         */
                        if (
                            materialKind ===
                                'grid' ||
                            materialKind ===
                                'sector'
                        ) {
                            var edgeDamage =
                                1 -
                                alpha;


                            if (
                                edgeDamage >
                                    0.08
                            ) {
                                var fractureCellX =
                                    Math.floor(
                                        x /
                                            120
                                    );


                                var fractureCellY =
                                    Math.floor(
                                        y /
                                            120
                                    );


                                var fractureHash =
                                    Math.sin(
                                        fractureCellX *
                                            12.9898 +
                                        fractureCellY *
                                            78.233
                                    ) *
                                    43758.5453;


                                fractureHash -=
                                    Math.floor(
                                        fractureHash
                                    );


                                /*
                                 * More damage near moving edge =
                                 * more missing grid fragments.
                                 */
                                var fractureThreshold =
                                    0.88 -
                                    edgeDamage *
                                        0.46;


                                if (
                                    fractureHash >
                                        fractureThreshold
                                ) {
                                    alpha *=
                                        0.08;
                                }
                            }
                        }


                        if (
                            materialKind ===
                                'label'
                        ) {
                            alpha =
                                Math.pow(
                                    alpha,
                                    1.35
                                );
                        }
                    }
                }
            }


            return this._elClamp01(
                alpha
            );
        },


        /*
         * ================================================================
         * EXPANDING LAND — CELL-ATTACHED RENDER POSITION
         * ================================================================
         *
         * When jelly physics is ON, cells move via jelly's own deformation
         * system. We must NOT apply map deformation independently.
         *
         * When jelly is OFF and deformation is visible, cell-attached
         * objects (rings, bubbles, cursor lines, merge rings, etc.)
         * follow the Expanding Land deformation field.
         */
        getLegendWorldAttachedRenderPoint(worldX, worldY, out) {
            /* a new point gets x, y, localScale and weight on every path below */
            out = out || /** @type {LmElMapPoint} */ (({}) as LmElMapPoint);
            var x = Number(worldX);
            var y = Number(worldY);

            var jellyActive = !!(
                typeof defaultmapsettings !== 'undefined' &&
                defaultmapsettings &&
                (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid')
            );

            if (
                !this.isLegendWorldMapDeformationVisible()
            ) {
                out.x = Number.isFinite(x) ? x : 0;
                out.y = Number.isFinite(y) ? y : 0;
                out.localScale = 1;
                out.weight = 0;
                return out;
            }
            /* Jelly (the default) used to stay undeformed while food, grid and
             * border were deformed, so cells drifted off their food and out of
             * the drawn border during map events. Jelly cells now move with the
             * field as a rigid body (no scale, the jelly shape is kept). */
            this.getLegendWorldMapRenderPoint(x, y, out);
            if (jellyActive) out.localScale = 1;
            return out;
        },


        /*
         * ================================================================
         * SYNCHRONOUS DRAW-ONLY CELL STATE
         * ================================================================
         *
         * Temporarily expose deformed render coordinates ONLY while the
         * synchronous Cell.draw() call executes. Restored in finally{}.
         *
         * Does NOT alter movement, network, collision, quadtree, or
         * server truth. Jelly bypasses this completely.
         */
        withLegendWorldDeformedCellRenderState(cell, callback, ctx, cellMoved) {
            if (!cell || typeof callback !== 'function') return;

            var jellyActive = !!(
                typeof defaultmapsettings !== 'undefined' &&
                defaultmapsettings &&
                (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid')
            );

            if (
                jellyActive ||
                !this.isLegendWorldMapDeformationVisible()
            ) {
                return ctx
                    ? (/** @type {(this: LmCell, renderCtx: CanvasRenderingContext2D, moved?: boolean) => unknown} */ (((callback)) as (this: LmCell, renderCtx: CanvasRenderingContext2D, moved?: boolean) => unknown)).call(cell, ctx, cellMoved)
                    : (/** @type {() => unknown} */ (((callback)) as () => unknown))();
            }

            var oldX = cell.x;
            var oldY = cell.y;
            var oldTargetX = cell.targetX;
            var oldTargetY = cell.targetY;

            var centerPoint = this.getLegendWorldMapRenderPoint(
                oldX, oldY, this._elMapPointA
            );
            var nx = centerPoint ? centerPoint.x : NaN;
            var ny = centerPoint ? centerPoint.y : NaN;
            if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
                return ctx
                    ? (/** @type {(this: LmCell, renderCtx: CanvasRenderingContext2D, moved?: boolean) => unknown} */ (((callback)) as (this: LmCell, renderCtx: CanvasRenderingContext2D, moved?: boolean) => unknown)).call(cell, ctx, cellMoved)
                    : (/** @type {() => unknown} */ (((callback)) as () => unknown))();
            }

            var hasTarget =
                Number.isFinite(Number(oldTargetX)) &&
                Number.isFinite(Number(oldTargetY));
            var tx = oldTargetX;
            var ty = oldTargetY;

            if (hasTarget) {
                var targetPoint = this.getLegendWorldMapRenderPoint(
                    oldTargetX, oldTargetY, this._elMapPointB
                );
                if (targetPoint && Number.isFinite(targetPoint.x) && Number.isFinite(targetPoint.y)) {
                    tx = targetPoint.x;
                    ty = targetPoint.y;
                } else {
                    hasTarget = false;
                }
            }

            try {
                cell.x = nx;
                cell.y = ny;
                if (hasTarget) {
                    cell.targetX = tx;
                    cell.targetY = ty;
                }
                return ctx
                    ? (/** @type {(this: LmCell, renderCtx: CanvasRenderingContext2D, moved?: boolean) => unknown} */ (((callback)) as (this: LmCell, renderCtx: CanvasRenderingContext2D, moved?: boolean) => unknown)).call(cell, ctx, cellMoved)
                    : (/** @type {() => unknown} */ (((callback)) as () => unknown))();
            } finally {
                cell.x = oldX;
                cell.y = oldY;
                cell.targetX = oldTargetX;
                cell.targetY = oldTargetY;
            }
        },


        /*
         * ================================================================
         * CANVAS CELL DRAW WRAPPER
         * ================================================================
         * Supports cell.draw(ctx), cell.draw(ctx, true), etc.
         * Jelly remains untouched.
         */
        drawLegendWorldDeformedCanvasCell(cell, ctx, cellMoved) {
            if (!cell || !ctx) return;
            /* cellMoved is cell.draw's second argument, the only one after ctx (its callers pass
             * no more): any use of arguments here made every call allocate the arguments object
             * (about 180 bytes per cell per frame), also on the fast paths */
            // Fast path: no deformation to apply, so skip the argument
            // array, closure and apply() that the wrapper needs per cell.
            if (
                !this.isLegendWorldMapDeformationVisible()
            ) {
                return cell.draw(ctx, cellMoved);
            }
            if (
                typeof defaultmapsettings !== 'undefined' &&
                defaultmapsettings &&
                (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid')
            ) {
                /* Jelly points are absolute world coordinates: move the cell
                 * as a rigid body instead of rewriting cell.x/y. */
                var _jPt = this.getLegendWorldMapRenderPoint(
                    cell.x, cell.y, this._elMapPointA
                );
                var _jDx = _jPt.x - cell.x;
                var _jDy = _jPt.y - cell.y;
                if (!Number.isFinite(_jDx) || !Number.isFinite(_jDy) ||
                    (_jDx === 0 && _jDy === 0)) {
                    return cell.draw(ctx, cellMoved);
                }
                ctx.save();
                try {
                    ctx.translate(_jDx, _jDy);
                    return cell.draw(ctx, cellMoved);
                } finally {
                    ctx.restore();
                }
            }
            return this._elDeformedCellDraw(cell, ctx, cellMoved);
        },
        /* the moved-centre draw of drawLegendWorldDeformedCanvasCell: its closure lives here, so
         * the paths above allocate nothing per cell per frame (a closure there made the slower
         * tiers allocate its variables' context on every call) */
        _elDeformedCellDraw(cell, ctx, cellMoved) {
            return this.withLegendWorldDeformedCellRenderState(cell, cell.draw, ctx, cellMoved);
        },


        /*
         * ================================================================
         * EXPANDING LAND — WORLD-SPACE BORDER DEBRIS
         * ================================================================
         *
         * The authoritative map is rectangular/square.
         *
         * NEVER spawn debris around an imaginary circular border.
         *
         * Debris starts directly on one of the four actual map edges:
         *
         *      TOP
         *      RIGHT
         *      BOTTOM
         *      LEFT
         *
         * Expansion:
         *
         *      edge normal × +1
         *      -> material travels OUTWARD
         *
         * Contraction:
         *
         *      edge normal × -1
         *      -> material travels INWARD
         *
         * The particles remain ordinary world-space state. Rendering is
         * handled later by drawPixiLegendWorldMapDebris() (the PixiJS land meshes).
         * ================================================================
         */
        spawnLegendWorldMapDebris(
            direction,
            count,
            strength
        ) {
            var state =
                this._elMapDeform;


            if (
                !state ||
                !this.isLegendWorldMapDeformationServer()
            ) {
                return;
            }


            var particles =
                this._elMapDebris;


            if (
                !particles
            ) {
                return;
            }


            var MAX_DEBRIS =
                200;


            if (
                particles.length >=
                    MAX_DEBRIS
            ) {
                return;
            }


            var minX =
                Number(
                    LM.mapMinX
                );


            var minY =
                Number(
                    LM.mapMinY
                );


            var maxX =
                Number(
                    LM.mapMaxX
                );


            var maxY =
                Number(
                    LM.mapMaxY
                );


            if (
                !Number.isFinite(
                    minX
                ) ||
                !Number.isFinite(
                    minY
                ) ||
                !Number.isFinite(
                    maxX
                ) ||
                !Number.isFinite(
                    maxY
                ) ||
                maxX <=
                    minX ||
                maxY <=
                    minY
            ) {
                return;
            }


            var mapWidth =
                maxX -
                minX;


            var mapHeight =
                maxY -
                minY;


            /*
             * Choose sides proportional to their physical length.
             *
             * Rectangular maps therefore emit an equal density of particles
             * per world unit rather than an equal particle count per side.
             */
            var perimeter =
                (
                    mapWidth +
                    mapHeight
                ) *
                2;


            if (
                !Number.isFinite(
                    perimeter
                ) ||
                perimeter <=
                    0
            ) {
                return;
            }


            var dir =
                direction <
                    0
                    ? -1
                    : 1;


            var normalizedStrength =
                Number(
                    strength
                );


            if (
                !Number.isFinite(
                    normalizedStrength
                )
            ) {
                normalizedStrength =
                    0;
            }


            normalizedStrength =
                Math.max(
                    0,
                    Math.min(
                        1,
                        normalizedStrength
                    )
                );


            var velocityMagnitude =
                Math.abs(
                    Number(
                        state.filteredVelocity
                    ) ||
                    0
                );


            /*
             * Minimum motion ensures that the connection-entry material
             * response still produces visible debris even when there has not
             * yet been enough time to measure border velocity.
             */
            var baseSpeed =
                95 +
                velocityMagnitude *
                    0.15 +
                normalizedStrength *
                    130;


            count =
                Math.max(
                    0,
                    Math.min(
                        Number(
                            count
                        ) |
                            0,
                        MAX_DEBRIS -
                            particles.length
                    )
                );


            for (
                var i = 0;
                i <
                    count;
                i++
            ) {
                /*
                 * ========================================================
                 * SELECT A REAL BORDER POINT
                 * ========================================================
                 */
                /*
                 * The border is a circle: the Expanding Land map is the circle inscribed in mapMin/Max (server mapscaler.c, Canvas and WebGL border renderers), not the bounding square.
                 * Pick a point on it with a radial outward normal.
                 */
                var borderAngle =
                    Math.random() *
                    Math.PI *
                    2;
                var normalX =
                    Math.cos(
                        borderAngle
                    );
                var normalY =
                    Math.sin(
                        borderAngle
                    );
                /*
                 * Unit tangent running along that border.
                 */
                var tangentX =
                    -normalY;
                var tangentY =
                    normalX;
                var bx =
                    (minX + maxX) * 0.5 +
                    normalX *
                        Math.max(mapWidth, mapHeight) * 0.5;
                var by =
                    (minY + maxY) * 0.5 +
                    normalY *
                        Math.max(mapWidth, mapHeight) * 0.5;
                /*
                 * ========================================================
                 * MATERIAL VELOCITY
                 * ========================================================
                 */
                var speed =
                    baseSpeed *
                    (
                        0.65 +
                        Math.random() *
                            0.70
                    );


                /*
                 * Expansion:
                 *
                 *      dir = +1
                 *      outward normal
                 *
                 * Contraction:
                 *
                 *      dir = -1
                 *      inward, opposite normal
                 */
                var vx =
                    normalX *
                    speed *
                    dir;


                var vy =
                    normalY *
                    speed *
                    dir;


                /*
                 * Tangential breakup.
                 *
                 * The dominant motion still follows expansion/contraction,
                 * while individual fragments do not look mechanically
                 * identical.
                 */
                var tangentScatter =
                    (
                        Math.random() -
                        0.5
                    ) *
                    speed *
                    (
                        0.15 +
                        normalizedStrength *
                            0.25
                    );


                vx +=
                    tangentX *
                    tangentScatter;


                vy +=
                    tangentY *
                    tangentScatter;


                /*
                 * Tiny normal-position jitter.
                 *
                 * Expansion fragments begin just inside/on the material edge.
                 * Contraction fragments begin just outside/on the edge and
                 * are pulled inward.
                 *
                 * This avoids a mathematically perfect single-pixel emission
                 * line without inventing a second visual layer.
                 */
                var edgeJitter =
                    Math.random() *
                    (
                        2 +
                        normalizedStrength *
                            5
                    );


                bx -=
                    normalX *
                    edgeJitter *
                    dir;


                by -=
                    normalY *
                    edgeJitter *
                    dir;


                var size =
                    2 +
                    Math.random() *
                        4 +
                    normalizedStrength *
                        3;


                particles.push({
                    x:
                        bx,

                    y:
                        by,

                    vx:
                        vx,

                    vy:
                        vy,

                    life:
                        1.0,

                    decay:
                        0.70 +
                        Math.random() *
                            0.60,

                    size:
                        size,


                    /*
                     * Expansion:
                     *      cyan / blue material fragments.
                     *
                     * Contraction:
                     *      orange / red compression fragments.
                     */
                    r:
                        dir >
                            0
                            ? 80 +
                                ~~(
                                    Math.random() *
                                    80
                                )
                            : 200 +
                                ~~(
                                    Math.random() *
                                    55
                                ),

                    g:
                        dir >
                            0
                            ? 180 +
                                ~~(
                                    Math.random() *
                                    75
                                )
                            : 80 +
                                ~~(
                                    Math.random() *
                                    80
                                ),

                    b:
                        dir >
                            0
                            ? 220 +
                                ~~(
                                    Math.random() *
                                    35
                                )
                            : 40 +
                                ~~(
                                    Math.random() *
                                    60
                                )
                });
            }
        },


        /*
         * Tick debris particles. Remove dead ones.
         */
        updateLegendWorldMapDebris(dt) {
            var arr = this._elMapDebris;
            if (!arr || !arr.length) return;

            var w = 0;
            for (var i = 0; i < arr.length; i++) {
                var p = arr[i];
                p.x += p.vx * dt;
                p.y += p.vy * dt;

                /* Drag */
                p.vx *= Math.exp(-dt * 1.8);
                p.vy *= Math.exp(-dt * 1.8);

                p.life -= p.decay * dt;

                if (p.life > 0) {
                    arr[w++] = p;
                }
            }
            arr.length = w;
        },


        /*
         * Draw debris in world space (called between grid and cells).
         */
        drawLegendWorldMapDebris(ctx) {
            var arr = this._elMapDebris;
            if (!arr || !arr.length) return;

            for (var i = 0; i < arr.length; i++) {
                var p = arr[i];

                /* Deform debris position too */
                var dp = this.deformWorldPoint(
                    p.x, p.y, this._elMapScratch
                );

                var alpha = Math.max(0,
                    Math.min(1, p.life));

                ctx.globalAlpha = alpha * 0.7;
                ctx.fillStyle = 'rgb(' +
                    p.r + ',' + p.g + ',' + p.b + ')';

                ctx.beginPath();
                ctx.arc(dp.x, dp.y,
                    p.size * alpha, 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.globalAlpha = 1;
        },
        /* ── Expanding Land: Spawn burst animation ── */
        _spawnEffect: {
            active: false,
            startTime: 0,
            x: 0,
            y: 0,
            color: '#00ccff',
            duration: 1400,
            numRays: 16
        },
        _spawnEffects: /** @type {LmSpawnEffectController} assigned below after _lmMergeDescriptors */ ((null) as unknown as LmSpawnEffectController),
        _lmSpawnFxEnabled(isPracticeOrReplay) {
            if (isPracticeOrReplay) return false;
            if (typeof window !== 'undefined' && ((window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn || window._lmReplayQuiet)) return false;
            /* SP-13: defaultmapsettings.reducedMotion defaults to true for EL death shake/particles/entrance spin and
             * Dying Light extras (map-settings.ts), whereas spawnWaveEffect + OS prefers-reduced-motion govern this burst. */
            if (typeof defaultmapsettings !== 'undefined' && defaultmapsettings && defaultmapsettings.spawnWaveEffect === false) return false;
            try {
                if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
            } catch (e) { }
            return true;
        },
        _lmOnMainSpawnAck(conn, app) {
            var isEl = !!(conn ? (conn.isLegendWorld || conn.serverType === 'expandingland') : (LM && (LM.isLegendWorld || LM.serverType === 'expandingland')));
            if (isEl && typeof this.resetDeathScreen === 'function') this.resetDeathScreen();
            if (!conn || !conn.play) return false;
            if ((typeof window !== 'undefined' && (window._lmReplayQuiet || (window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn))) return false;
            var sockGen = Number(conn._connectSeq) || 0;
            var life = Number(conn._lmLife) > 0 ? Number(conn._lmLife) : ((app && Number(app._lmLifeStartAt) > 0) ? Number(app._lmLifeStartAt) : 1);
            this._spawnEffects.setPending({ slot: 1, source: 0, slotEpoch: 0, socketGeneration: sockGen, life: life, isEl: isEl });
            var pt = _lmPickFirstOwnCell(conn.playerCells, conn.playerColor);
            if (!pt) return true;
            var tOpts = _lmSpawnThemeOpts();
            return this._spawnEffects.spawn(
                { slot: 1, source: 0, slotEpoch: 0, socketGeneration: sockGen, life: life, x: pt.x, y: pt.y, color: pt.color },
                this._lmSpawnFxEnabled(false),
                Date.now(),
                { el: isEl, numRays: tOpts ? tOpts.numRays : undefined }
            );
        },
        _lmOnMainOwnCell(conn, cell) {
            if (!conn || (typeof window !== 'undefined' && window.legendmod && conn !== window.legendmod)) return false;
            if (!conn.play) return false;
            if (typeof window !== 'undefined' && (window._lmReplayQuiet || (window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn)) return false;
            var pend = this._spawnEffects.getPending(1);
            if (!pend) return false;
            var sockGen = Number(conn._connectSeq) || 0;
            if (pend.socketGeneration !== sockGen) return false;
            if (Number(conn._lmLife) > 0 && pend.life !== Number(conn._lmLife)) return false;
            var pt = _lmPickFirstOwnCell(conn.playerCells, conn.playerColor);
            if (!pt && cell && !cell.removed && Number.isFinite(+cell.x) && Number.isFinite(+cell.y)) {
                pt = { x: +cell.x, y: +cell.y, color: _lmPickSpawnColor(cell.color, conn.playerColor, cell._lmRawColor, cell.rawServerColor) };
            }
            if (!pt) return false;
            var tOpts = _lmSpawnThemeOpts();
            return this._spawnEffects.spawn(
                { slot: 1, source: 0, slotEpoch: 0, socketGeneration: pend.socketGeneration, life: pend.life, x: pt.x, y: pt.y, color: pt.color },
                this._lmSpawnFxEnabled(false),
                Date.now(),
                { el: pend.isEl, numRays: tOpts ? tOpts.numRays : undefined }
            );
        },
        _lmOnUnitSpawn(sp) {
            if (!sp || sp.player !== true || sp._lmRemoved || sp.active !== true) return false;
            if (typeof window !== 'undefined' && (window._lmReplayQuiet || (window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn)) return false;
            var slot = Number(sp.slotId) || (typeof lmMbSlotOf === 'function' ? lmMbSlotOf(sp) : 0);
            var source = Number(sp.number) || 0;
            var life = Number(sp._lmLife) || 0;
            if (!Number.isInteger(slot) || slot < 2 || slot > (typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6) || !(source > 0) || !(life > 0)) return false;
            var slotEpoch = Number(sp.slotEpoch) || 0;
            var sockGen = Number(sp.connectionGeneration) || 0;
            var own = typeof sp.getOwnPlayerCells === 'function' ? sp.getOwnPlayerCells() : null;
            var rawPt = _lmPickFirstRawOwnCell(own, sp.playerColor, !sp.mapOffsetFixed);
            this._spawnEffects.setPending({
                slot: slot, source: source, slotEpoch: slotEpoch, socketGeneration: sockGen, life: life, isEl: false,
                rawX: rawPt ? rawPt.rawX : undefined,
                rawY: rawPt ? rawPt.rawY : undefined,
                rawColor: rawPt ? rawPt.color : undefined
            });
            if (typeof sp.transformReady === 'function' && !sp.transformReady()) return false;
            var pt = _lmPickFirstOwnCell(own, sp.playerColor);
            var pend = this._spawnEffects.getPending(slot);
            if (pend && pend.source === source && pend.slotEpoch === slotEpoch &&
                pend.socketGeneration === sockGen && pend.life === life &&
                typeof pend.rawX === 'number' && Number.isFinite(pend.rawX) &&
                typeof pend.rawY === 'number' && Number.isFinite(pend.rawY)) {
                var tx = typeof sp.getX === 'function' ? sp.getX(pend.rawX) : (pt ? pt.x : NaN);
                var ty = typeof sp.getY === 'function' ? sp.getY(pend.rawY) : (pt ? pt.y : NaN);
                if (Number.isFinite(tx) && Number.isFinite(ty)) {
                    pt = {
                        x: tx,
                        y: ty,
                        color: _lmPickSpawnColor(pend.rawColor, pt && pt.color, sp.playerColor)
                    };
                }
            }
            if (!pt) return false;
            var tOpts = _lmSpawnThemeOpts();
            return this._spawnEffects.spawn(
                { slot: slot, source: source, slotEpoch: slotEpoch, socketGeneration: sockGen, life: life, x: pt.x, y: pt.y, color: pt.color },
                this._lmSpawnFxEnabled(false),
                Date.now(),
                { el: false, numRays: tOpts ? tOpts.numRays : undefined }
            );
        },
        _lmClearPendingSpawn(slot) {
            if (this._spawnEffects) this._spawnEffects.clearPending(slot);
        },
        _lmClearPendingUnit(sp) {
            if (!this._spawnEffects || !sp || sp.player !== true) return;
            var slot = Number(sp.slotId) || (typeof lmMbSlotOf === 'function' ? lmMbSlotOf(sp) : 0);
            if (Number.isInteger(slot) && slot >= 2 && slot <= (typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6)) {
                this._spawnEffects.clearPending(slot, { source: Number(sp.number) || 0 });
            }
        },
        _lmResetSpawnEffects() {
            if (this._spawnEffects) this._spawnEffects.reset();
            if (this._spawnEffect) this._spawnEffect.active = false;
        },
        triggerSpawnEffect(worldX, worldY, color, opts) {
            if (!LM) return;
            var isEl = !!(LM.isLegendWorld || LM.serverType === 'expandingland');
            if (isEl) {
                this.resetDeathScreen();
            }
            var enabled = typeof this._lmSpawnFxEnabled === 'function'
                ? this._lmSpawnFxEnabled(opts && opts.practiceOrReplay)
                : (typeof defaultmapsettings === 'undefined' || defaultmapsettings.spawnWaveEffect !== false);
            if (opts && Number.isInteger(opts.slot) && this._spawnEffects) {
                var tOpts = _lmSpawnThemeOpts();
                this._spawnEffects.spawn({
                    slot: opts.slot as number,
                    source: Number(opts.source) || 0,
                    slotEpoch: Number(opts.slotEpoch) || 0,
                    socketGeneration: Number(opts.socketGeneration) || 0,
                    life: Number(opts.life) || 0,
                    x: worldX,
                    y: worldY,
                    color: _lmPickSpawnColor(color)
                }, enabled, Date.now(), { el: opts.el !== undefined ? opts.el : isEl, numRays: opts.numRays || (tOpts ? tOpts.numRays : undefined), duration: opts.duration });
                return;
            }
            if (!enabled) return;
            if (this._spawnEffects) {
                this._spawnEffects.spawnManual(worldX, worldY, color, Date.now(), { el: isEl, numRays: opts && opts.numRays, duration: opts && opts.duration });
                if (this._spawnEffect) this._spawnEffect.active = false;
                return;
            }
            this.startSpawnBurst(worldX, worldY, color);
            /* Expanding Land's life cycle: its first frame also ends that server's death cinematic */
            this._spawnEffect.el = isEl;
        },
        /* the spawn burst alone (presentation only, any server): rings and rays at a world point
         * for 1.4 s on the existing effect pass. No death screen, game state or server check here:
         * triggerSpawnEffect keeps those for Expanding Land / Legend World. */
        startSpawnBurst(worldX, worldY, color) {
            var now = Date.now();
            var col = color || '#00ccff';
            if (this._spawnEffects && typeof this._spawnEffects.spawnManual === 'function') {
                this._spawnEffects.spawnManual(worldX, worldY, col, now, { el: false });
                if (this._spawnEffect) this._spawnEffect.active = false;
                return;
            }
            var fx = this._spawnEffect;
            if (!fx) return;
            fx.active = true;
            fx.startTime = now;
            fx.x = worldX;
            fx.y = worldY;
            fx.color = col;
            fx.el = false;
        },
        drawSpawnEffect(ctx) {
            var self = this;
            var now = Date.now();
            var paintFx = function (fx: LmSpawnEffect): void {
                if (!fx || !fx.active) return;
                var elapsed = now - fx.startTime;
                /* a wall clock set back after the start (or no start time): the burst starts again
                 * from now; a negative time gave negative radii, which Canvas2D's arc and
                 * createRadialGradient reject, so every frame threw until the clock caught up */
                if (!(elapsed >= 0)) {
                    fx.startTime = now;
                    elapsed = 0;
                }
                var t = elapsed / fx.duration;
                if (elapsed < 30 && fx.el !== false) {
                    if (typeof window !== 'undefined' && typeof window._elDeathVisual !== 'undefined') {
                        window._elDeathVisual = null;
                    }
                }
                if (t >= 1) {
                    fx.active = false;
                    return;
                }
                /* Easing: fast start, slow end */
                var ease = 1.0 - Math.pow(1.0 - t, 3);
                var fadeOut = 1.0 - t;
                /* the paint alone (O1): a PixiJS stand-in may draw it once more, on Canvas2D */
                var paint = function (target: CanvasRenderingContext2D): void {
                    target.save();
                    try {
                        /* --- Outer expanding ring --- */
                        var maxRadius = 600;
                        var ringRadius = ease * maxRadius;
                        var ringWidth = Math.max(2, (1.0 - ease) * 18);
                        target.beginPath();
                        target.arc(fx.x, fx.y, ringRadius, 0, 2 * Math.PI, false);
                        target.strokeStyle = fx.color;
                        target.lineWidth = ringWidth;
                        target.globalAlpha = fadeOut * 0.7;
                        target.stroke();

                        /* --- Inner glow ring --- */
                        var innerRadius = ease * maxRadius * 0.5;
                        target.beginPath();
                        target.arc(fx.x, fx.y, innerRadius, 0, 2 * Math.PI, false);
                        target.lineWidth = Math.max(1, (1.0 - ease) * 8);
                        target.globalAlpha = fadeOut * 0.4;
                        target.stroke();

                        /* --- Radial light rays --- */
                        var rayLen = ease * maxRadius * 1.2;
                        var rayInner = ease * 40;
                        target.lineWidth = Math.max(1, (1.0 - ease) * 4);
                        target.globalAlpha = fadeOut * 0.5;
                        for (var r = 0; r < fx.numRays; r++) {
                            var angle = (r / fx.numRays) * 2 * Math.PI + t * 0.5;
                            var cosA = Math.cos(angle);
                            var sinA = Math.sin(angle);
                            target.beginPath();
                            target.moveTo(fx.x + cosA * rayInner, fx.y + sinA * rayInner);
                            target.lineTo(fx.x + cosA * rayLen, fx.y + sinA * rayLen);
                            target.stroke();
                        }

                        /* --- Central flash --- */
                        if (t < 0.3) {
                            var flashAlpha = (1.0 - t / 0.3) * 0.3;
                            var flashR = ease * 120;
                            var grad = target.createRadialGradient(fx.x, fx.y, 0, fx.x, fx.y, flashR);
                            grad.addColorStop(0, fx.color);
                            grad.addColorStop(1, 'transparent');
                            target.fillStyle = grad;
                            target.globalAlpha = flashAlpha;
                            target.beginPath();
                            target.arc(fx.x, fx.y, flashR, 0, 2 * Math.PI);
                            target.fill();
                        }

                        target.globalAlpha = 1.0;
                    } finally {
                        target.restore();
                    }
                };
                if (!self._lmPixiFeature?.(ctx, paint)) paint(ctx);
            };
            if (this._spawnEffects && typeof this._spawnEffects.draw === 'function') {
                this._spawnEffects.draw(function (fx) { paintFx(fx); }, now);
            }
            if (this._spawnEffect && this._spawnEffect.active) {
                paintFx(this._spawnEffect);
            }
        }
    });

    function _lmNormalizeSpawnCssColor(c: unknown): string {
        if (typeof c !== 'string') return '';
        var raw = c.trim();
        if (!raw) return '';
        var utils = typeof window !== 'undefined' && window.LM && window.LM.utils;
        var clean = utils && typeof utils.cssColor === 'function'
            ? utils.cssColor(raw).trim()
            : raw.replace(/[^#a-zA-Z0-9(),.%\s-]/g, '').trim();
        if (!clean) return '';
        var low = clean.toLowerCase();
        if (low === 'null' || low === 'undefined' || low === 'none' || low === 'transparent') return '';
        if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(clean)) return clean;
        if (/^(?:rgb|rgba|hsl|hsla)\([^)]+\)$/i.test(clean)) return clean;
        if (/^[a-z]{3,20}$/i.test(clean)) return clean;
        return '';
    }

    function _lmPickSpawnColor(...candidates: unknown[]): string {
        for (var i = 0; i < candidates.length; i++) {
            var v = _lmNormalizeSpawnCssColor(candidates[i]);
            if (v) return v;
        }
        return '#00ccff';
    }

    function _lmPickFirstRawOwnCell(
        cells: ArrayLike<LmCell | null | undefined> | null | undefined,
        ownerColor?: unknown,
        allowFallbackXY?: boolean
    ): { rawX: number; rawY: number; color: string } | null {
        if (!cells || !cells.length) return null;
        for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (!c || c.removed) continue;
            var rx = c._lmRawX !== undefined ? Number(c._lmRawX) : (allowFallbackXY ? Number(c.x) : NaN);
            var ry = c._lmRawY !== undefined ? Number(c._lmRawY) : (allowFallbackXY ? Number(c.y) : NaN);
            if (!Number.isFinite(rx) || !Number.isFinite(ry)) continue;
            return {
                rawX: rx,
                rawY: ry,
                color: _lmPickSpawnColor(c.color, ownerColor, c._lmRawColor, c.rawServerColor)
            };
        }
        return null;
    }

    function _lmPickFirstOwnCell(cells: ArrayLike<LmCell | null | undefined> | null | undefined, ownerColor?: unknown): { x: number; y: number; color: string } | null {
        if (!cells || !cells.length) return null;
        for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (!c || c.removed) continue;
            var cx = Number(c.x), cy = Number(c.y);
            if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
            return {
                x: cx,
                y: cy,
                color: _lmPickSpawnColor(c.color, ownerColor, c._lmRawColor, c.rawServerColor)
            };
        }
        return null;
    }

    function _lmSpawnThemeOpts(): { numRays?: number; glow?: boolean } | null {
        var dl = typeof window !== 'undefined' ? window.LMDyingLight : null;
        if (!dl || typeof dl.isEnabled !== 'function' || !dl.isEnabled()) return null;
        if (typeof dl.spawnStyle === 'function') return dl.spawnStyle();
        if (typeof dl.effect === 'function' && !dl.effect('spawn')) return null;
        return { numRays: 16, glow: true };
    }

    class LmSpawnEffectControllerImpl implements LmSpawnEffectController {
        readonly duration = 1400;
        readonly numRays = 16;
        readonly maxEffects = 48;
        readonly pendingMaxAge = 60000;
        private effects: LmSpawnEffect[] = [];
        private seen = new Map<number, string>();
        private pending = new Map<number, LmSpawnPendingState>();

        private key(p: LmSpawnPointIdentity): string {
            return [p.slot, p.source, p.slotEpoch, p.socketGeneration, p.life].join(':');
        }

        spawn(p: LmSpawnPoint, enabled: boolean, now = Date.now(), opts?: LmSpawnBurstRenderOpts): boolean {
            if (!p || !Number.isInteger(p.slot) || p.slot < 1 || p.slot > (typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6)) return false;
            if (!Number.isFinite(p.source) || p.source < 0) return false;
            if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
            var k = this.key(p);
            var curPend = this.pending.get(p.slot);
            if (curPend && curPend.source === p.source && curPend.slotEpoch === p.slotEpoch &&
                curPend.socketGeneration === p.socketGeneration && curPend.life === p.life) {
                this.pending.delete(p.slot);
            }
            if (this.seen.get(p.slot) === k) return false;
            this.seen.set(p.slot, k);
            if (!enabled) return false;
            var tNow = Number.isFinite(now) ? now : Date.now();
            this.prune(tNow);
            if (this.effects.length >= this.maxEffects) return false;
            var rays = opts && Number.isInteger(opts.numRays) && (opts.numRays as number) > 0 ? (opts.numRays as number) : this.numRays;
            var dur = opts && Number.isFinite(opts.duration) && (opts.duration as number) > 0 ? (opts.duration as number) : this.duration;
            this.effects.push({
                active: true,
                slot: p.slot,
                source: p.source,
                slotEpoch: p.slotEpoch,
                socketGeneration: p.socketGeneration,
                life: p.life,
                x: p.x,
                y: p.y,
                color: _lmPickSpawnColor(p.color),
                startTime: tNow,
                duration: dur,
                numRays: rays,
                el: !!(opts && opts.el)
            });
            return true;
        }

        spawnManual(worldX: number, worldY: number, color?: string, now = Date.now(), opts?: LmSpawnBurstRenderOpts): LmSpawnEffect {
            var tNow = Number.isFinite(now) ? now : Date.now();
            this.prune(tNow);
            var rays = opts && Number.isInteger(opts.numRays) && (opts.numRays as number) > 0 ? (opts.numRays as number) : this.numRays;
            var dur = opts && Number.isFinite(opts.duration) && (opts.duration as number) > 0 ? (opts.duration as number) : this.duration;
            var fx: LmSpawnEffect = {
                active: true,
                x: Number.isFinite(worldX) ? worldX : 0,
                y: Number.isFinite(worldY) ? worldY : 0,
                color: _lmPickSpawnColor(color),
                startTime: tNow,
                duration: dur,
                numRays: rays,
                el: !!(opts && opts.el)
            };
            if (Number.isFinite(worldX) && Number.isFinite(worldY) && this.effects.length < this.maxEffects) {
                this.effects.push(fx);
            } else {
                fx.active = false;
            }
            return fx;
        }

        setPending(p: LmSpawnPointIdentity & { isEl?: boolean; rawX?: number | undefined; rawY?: number | undefined; rawColor?: string | undefined }, now = Date.now()): boolean {
            if (!p || !Number.isInteger(p.slot) || p.slot < 1 || p.slot > (typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6)) return false;
            if (!Number.isFinite(p.source) || p.source < 0) return false;
            var lifeNum = Number(p.life) || 0;
            var epNum = Number(p.slotEpoch) || 0;
            var genNum = Number(p.socketGeneration) || 0;
            var k = [p.slot, p.source, epNum, genNum, lifeNum].join(':');
            /* SP-12: duplicate spawn notifications after a life's effect has spawned must not recreate pending state. */
            if (this.seen.get(p.slot) === k) return false;
            var cur = this.pending.get(p.slot);
            var sameCur = !!(cur && cur.source === p.source && cur.slotEpoch === epNum && cur.socketGeneration === genNum && cur.life === lifeNum);
            var tNow = Number.isFinite(now) ? now : Date.now();
            var keepRawX = sameCur && typeof cur!.rawX === 'number' && Number.isFinite(cur!.rawX)
                ? cur!.rawX
                : (typeof p.rawX === 'number' && Number.isFinite(p.rawX) ? p.rawX : undefined);
            var keepRawY = sameCur && typeof cur!.rawY === 'number' && Number.isFinite(cur!.rawY)
                ? cur!.rawY
                : (typeof p.rawY === 'number' && Number.isFinite(p.rawY) ? p.rawY : undefined);
            var keepRawColor = sameCur && cur!.rawColor
                ? cur!.rawColor
                : (p.rawColor || undefined);
            this.pending.set(p.slot, {
                slot: p.slot,
                source: p.source,
                slotEpoch: epNum,
                socketGeneration: genNum,
                life: lifeNum,
                isEl: !!p.isEl,
                pendingAt: sameCur ? cur!.pendingAt : tNow,
                rawX: keepRawX,
                rawY: keepRawY,
                rawColor: keepRawColor
            });
            return true;
        }

        getPending(slot: number, now = Date.now()): LmSpawnPendingState | null {
            var cur = this.pending.get(slot);
            if (!cur) return null;
            var tNow = Number.isFinite(now) ? now : Date.now();
            var age = tNow - cur.pendingAt;
            if (!(age >= 0)) {
                cur.pendingAt = tNow;
                age = 0;
            }
            if (age >= this.pendingMaxAge) {
                this.pending.delete(slot);
                return null;
            }
            return cur;
        }

        clearPending(slot: number, match?: Partial<LmSpawnPointIdentity>): boolean {
            var cur = this.pending.get(slot);
            if (!cur) return false;
            if (match) {
                if (match.source !== undefined && cur.source !== match.source) return false;
                if (match.slotEpoch !== undefined && cur.slotEpoch !== match.slotEpoch) return false;
                if (match.socketGeneration !== undefined && cur.socketGeneration !== match.socketGeneration) return false;
                if (match.life !== undefined && cur.life !== match.life) return false;
            }
            return this.pending.delete(slot);
        }

        clearPendingAll(): void {
            this.pending.clear();
        }

        prune(now = Date.now()): void {
            var tNow = Number.isFinite(now) ? now : Date.now();
            var count = 0;
            for (var i = 0; i < this.effects.length; i++) {
                var fx = this.effects[i];
                if (!fx || !fx.active) continue;
                var elapsed = tNow - fx.startTime;
                if (!(elapsed >= 0)) {
                    fx.startTime = tNow;
                    elapsed = 0;
                }
                if (elapsed < fx.duration) {
                    this.effects[count++] = fx;
                } else {
                    fx.active = false;
                }
            }
            this.effects.length = count;
            if (this.pending.size) {
                this.pending.forEach((cur, slot) => {
                    var age = tNow - cur.pendingAt;
                    if (!(age >= 0)) cur.pendingAt = tNow;
                    else if (age >= this.pendingMaxAge) this.pending.delete(slot);
                });
            }
        }

        hasActive(now = Date.now()): boolean {
            this.prune(now);
            return this.effects.length > 0;
        }

        getEffects(): readonly LmSpawnEffect[] {
            return this.effects;
        }

        draw(paint: (fx: LmSpawnEffect, t: number) => void, now = Date.now()): void {
            var tNow = Number.isFinite(now) ? now : Date.now();
            this.prune(tNow);
            for (var i = 0; i < this.effects.length; i++) {
                var fx = this.effects[i];
                paint(fx, Math.max(0, (tNow - fx.startTime) / fx.duration));
            }
        }

        rotate(transform: (x: number, y: number) => { x: number; y: number }): void {
            for (var i = 0; i < this.effects.length; i++) {
                var fx = this.effects[i];
                if (!fx || !Number.isFinite(fx.x) || !Number.isFinite(fx.y)) continue;
                var p = transform(fx.x, fx.y);
                if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
                    fx.x = p.x;
                    fx.y = p.y;
                }
            }
        }

        reset(): void {
            for (var i = 0; i < this.effects.length; i++) {
                if (this.effects[i]) this.effects[i].active = false;
            }
            this.effects.length = 0;
            this.seen.clear();
            this.pending.clear();
        }
    }

    drawRender._spawnEffects = new LmSpawnEffectControllerImpl();
    if (typeof window !== 'undefined') window.LmSpawnEffectController = LmSpawnEffectControllerImpl;
    window._lmCore_render_el_map = true;
})();
