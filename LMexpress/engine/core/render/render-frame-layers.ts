// @ts-check
/* render-frame-layers.js — the page layers of a frame of renderFrame (render-frame.js): the screen
 * shake and the Expanding Land join entrance as CSS transforms of the world layers, the
 * backgroundCanvas picture, the overlay canvas before the cell pass and its top pass (the teams pie
 * of a GPU frame, the Expanding Land death cinematic), the overlay in the PixiJS top layer (or on
 * #canvas in a frame without PixiJS), and the teams pie on #canvas. Phase methods
 * of drawRender, called by renderFrame in its order (POSTR-FRAME-C).
 */
(function () {
    var LM = window.legendmod; /* made by lib-guard.js; world-state.js fills it */
    var drawRender = window.drawRender; /* made by the render files loaded before this one (render-frame.js) */
    window._lmMergeDescriptors(drawRender, {
        /* renderFrame's screen shake (Expanding Land deaths): the CSS transform of the layers, '' when still. */
        _lmFrameShake() {
            /*
             * ============================================================
             * EXPANDING LAND — COMPLETE RENDER-STACK SCREEN SHAKE
             * ============================================================
             *
             * Do NOT shake only this.ctx.
             *
             * Legend Mod now has independent rendering surfaces:
             *
             *      backgroundCanvas
             *      canvas
             *      glCanvas (the PixiJS canvas, the overlay in its top layer)
             *
             * A Canvas2D translate therefore cannot move GPU-rendered cells.
             *
             * Shake all surfaces at DOM-compositor level instead.
             *
             * Values below are SCREEN pixels, so they must NOT be divided
             * by camera zoom.
             */
            var _shakeScreenX =
                0;
            var _shakeScreenY =
                0;
            if (
                _screenShakeStart &&
                !defaultmapsettings.reducedMotion
            ) {
                var _shakeElapsed =
                    Date.now() -
                    _screenShakeStart;
                if (
                    _shakeElapsed >= 0 &&
                    _shakeElapsed <
                        _SCREEN_SHAKE_DURATION
                ) {
                    /*
                     * Linear time remaining:
                     *
                     *      1.0 at impact
                     *      0.0 at 300 ms
                     */
                    var _shakeDecay =
                        1 -
                        (
                            _shakeElapsed /
                            _SCREEN_SHAKE_DURATION
                        );
                    /*
                     * Quadratic decay makes the first impact strong but
                     * rapidly settles instead of continuously vibrating.
                     */
                    _shakeDecay *=
                        _shakeDecay;
                    var _shakeAmplitude =
                        _SCREEN_SHAKE_AMPLITUDE *
                        _shakeDecay;
                    _shakeScreenX =
                        (
                            Math.random() *
                            2 -
                            1
                        ) *
                        _shakeAmplitude;
                    _shakeScreenY =
                        (
                            Math.random() *
                            2 -
                            1
                        ) *
                        _shakeAmplitude;
                }
                else {
                    _screenShakeStart =
                        0;
                }
            }
            /*
             * Empty transform after the shake ends restores every layer to
             * its exact normal location.
             */
            var _shakeCssTransform =
                (
                    _shakeScreenX !== 0 ||
                    _shakeScreenY !== 0
                )
                    ? (
                        'translate3d(' +
                        _shakeScreenX.toFixed(2) +
                        'px,' +
                        _shakeScreenY.toFixed(2) +
                        'px,0)'
                    )
                    : '';
            return _shakeCssTransform;
        },
        /* renderFrame's Expanding Land join entrance: this._elEntranceScale, _elEntranceRotation and
         * _elEntranceAlpha of this frame. Returns whether it runs. */
        _lmFrameEntrance() {
            /*
             * ============================================================
             * EXPANDING LAND — ORIGINAL WORKING SERVER-JOIN ENTRANCE
             * ============================================================
             *
             * The working morning OLDogario.v4.js used:
             *
             *      LM._elWorldEntrance
             *
             * armed directly by the LW beacon.
             *
             * It then ran a 3500 ms:
             *
             *      scale spring
             *      rotation unwind
             *      alpha fade-in
             *
             * around the MAP CENTER.
             *
             *
             * THAT is the joining effect that disappeared.
             *
             *
             * The renderer has changed since that version:
             *
             *      backgroundCanvas
             *      canvas
             *      glCanvas (the PixiJS canvas)
             *
             * are now independent rendering surfaces.
             *
             * Therefore copying the old:
             *
             *      this.ctx.scale(...)
             *
             * literally would affect Canvas2D only and would leave the
             * current WebGL world behind.
             *
             * Use the EXACT old timing/math, but apply the final visual
             * transform to ALL WORLD SURFACES together.
             *
             *
             * This changes VISUAL PRESENTATION ONLY.
             *
             * It does NOT modify:
             *
             *      LM.mapMinX / mapMaxX
             *      cell coordinates
             *      server coordinates
             *      movement
             *      collision
             *      mouse coordinates
             *      jelly points
             *
             * Opcode 200 is NOT involved.
             * ============================================================
             */
            /*
             * Defaults when no entrance is active.
             */
            this._elEntranceScale =
                1.0;
            this._elEntranceRotation =
                0.0;
            this._elEntranceAlpha =
                1.0;
            var _elEntranceRunning =
                false;
            if (
                LM._elWorldEntrance &&
                LM._elWorldEntrance.active
            ) {
                var _elFx =
                    LM._elWorldEntrance;
                var _elElapsed =
                    Date.now() -
                    _elFx.startTime;
                /*
                 * EXACT duration from OLDogario.v4.js.
                 */
                var _EL_DURATION =
                    3500;
                /* a start after now (the wall clock set back since the join) ends it, as the
                 * screen shake: a negative time made the spring's exp() grow without bound, so
                 * the world layers were scaled thousands of times (or to 0.001), turned and given
                 * an opacity far over 1 until the clock caught up */
                if (
                    !(_elElapsed >= 0) ||
                    _elElapsed >=
                        _EL_DURATION ||
                    defaultmapsettings.reducedMotion
                ) {
                    _elFx.active =
                        false;
                }
                else {
                    _elEntranceRunning =
                        true;
                    var _elT =
                        _elElapsed /
                        _EL_DURATION;
                    /*
                     * ====================================================
                     * EXACT OLD DAMPED SCALE SPRING
                     * ====================================================
                     *
                     * x(t) =
                     *
                     *      1 - exp(-ζt) * cos(ωt)
                     *
                     * Original values:
                     *
                     *      damping   = 5.5
                     *      frequency = 4π
                     *      time ×3
                     */
                    var _spring_zeta =
                        5.5;
                    var _spring_omega =
                        4.0 *
                        Math.PI;
                    var _spring_t =
                        _elT *
                        3.0;
                    var _elScale =
                        1.0 -
                        Math.exp(
                            -_spring_zeta *
                            _spring_t
                        ) *
                        Math.cos(
                            _spring_omega *
                            _spring_t
                        );
                    /*
                     * Original implementation never allowed a literal zero
                     * transform.
                     */
                    _elScale =
                        Math.max(
                            0.001,
                            _elScale
                        );
                    this._elEntranceScale =
                        _elScale;
                    /*
                     * ====================================================
                     * EXACT OLD ROTATION UNWIND
                     * ====================================================
                     *
                     * Starts around 12 degrees and springs back to zero.
                     */
                    var _rotAmplitude =
                        0.21;
                    var _rot_omega =
                        3.0 *
                        Math.PI;
                    this._elEntranceRotation =
                        _rotAmplitude *
                        Math.exp(
                            -_spring_zeta *
                            _spring_t
                        ) *
                        Math.sin(
                            _rot_omega *
                            _spring_t
                        );
                    /*
                     * ====================================================
                     * EXACT OLD ALPHA FADE
                     * ====================================================
                     *
                     * 0 -> 1 during first 15% of the entrance.
                     */
                    var _alphaT =
                        Math.min(
                            1.0,
                            _elT /
                            0.15
                        );
                    this._elEntranceAlpha =
                        _alphaT *
                        _alphaT;
                }
            }
            return _elEntranceRunning;
        },
        /* renderFrame's world layer styles (backgroundCanvas, #canvas, the PixiJS canvas; the overlay's place):
         * the shake and the entrance as CSS transforms around the map centre. Only while an effect runs
         * or once after the last one (renderFrame's _elLayersIdle). */
        _lmFrameLayerCss(_shakeCssTransform, _elEntranceRunning) {
            /*
             * ============================================================
             * CALCULATE THE MAP CENTER IN SCREEN COORDINATES
             * ============================================================
             *
             * OLD code performed:
             *
             *      translate(mapCenter)
             *      rotate()
             *      scale()
             *      translate(-mapCenter)
             *
             * CSS transform-origin gives the current multi-canvas renderer
             * the same map-center pivot.
             */
            var _elMapCX =
                (
                    Number(
                        LM.mapMinX
                    ) +
                    Number(
                        LM.mapMaxX
                    )
                ) *
                0.5;
            var _elMapCY =
                (
                    Number(
                        LM.mapMinY
                    ) +
                    Number(
                        LM.mapMaxY
                    )
                ) *
                0.5;
            /*
             * Defensive fallback.
             */
            if (
                !Number.isFinite(
                    _elMapCX
                )
            ) {
                _elMapCX =
                    this.camX ||
                    0;
            }
            if (
                !Number.isFinite(
                    _elMapCY
                )
            ) {
                _elMapCY =
                    this.camY ||
                    0;
            }
            /*
             * Convert world map centre -> viewport CSS pixels.
             */
            var _elOriginX =
                this.canvasWidth *
                    0.5 +
                (
                    _elMapCX -
                    (
                        this.camX ||
                        0
                    )
                ) *
                this.scale;
            var _elOriginY =
                this.canvasHeight *
                    0.5 +
                (
                    _elMapCY -
                    (
                        this.camY ||
                        0
                    )
                ) *
                this.scale;
            var _elTransformOrigin =
                _elOriginX.toFixed(
                    2
                ) +
                'px ' +
                _elOriginY.toFixed(
                    2
                ) +
                'px';
            /*
             * Preserve the existing death screen shake.
             *
             * During entrance:
             *
             *      shake
             *        +
             *      old rotation
             *        +
             *      old spring scale
             */
            var _worldCssTransform =
                _shakeCssTransform;
            if (
                _elEntranceRunning
            ) {
                var _entranceTransform =
                    'rotate(' +
                    this
                        ._elEntranceRotation
                        .toFixed(
                            6
                        ) +
                    'rad) scale(' +
                    this
                        ._elEntranceScale
                        .toFixed(
                            6
                        ) +
                    ')';
                if (
                    _worldCssTransform
                ) {
                    _worldCssTransform +=
                        ' ' +
                        _entranceTransform;
                }
                else {
                    _worldCssTransform =
                        _entranceTransform;
                }
            }
            var _worldOpacity =
                String(
                    this
                        ._elEntranceAlpha
                );
            /*
             * The overlay is drawn inside #canvas / the PixiJS canvas: while
             * it stays opaque (the death cinematic in the entrance's fade)
             * they stay opaque and fade what is under the overlay themselves
             * (_lmOvFade: _lmPixiOverlayFade, _lmFrameOverlayOut).
             */
            this._lmFrameOverlayCss(_elEntranceRunning, _elOriginX, _elOriginY);
            var _fgOpacity =
                this._lmOvFade !== undefined && this._lmOvFade < 1 ? '1' : _worldOpacity;
            /*
             * ============================================================
             * ONE APPLICATION FUNCTION FOR THE COMPLETE WORLD STACK
             * ============================================================
             */
            var _applyEntranceToWorldLayer =
                function (
                    layer: HTMLElement | null | undefined,
                    opacity: string
                ) {
                    if (
                        !layer
                    ) {
                        return;
                    }
                    if (
                        layer
                            .style
                            .transform !==
                            _worldCssTransform
                    ) {
                        layer
                            .style
                            .transform =
                            _worldCssTransform;
                    }
                    /*
                     * The origin only matters while a transform is set; it
                     * follows the camera, so writing it with no transform
                     * restyled four full-screen layers every frame for nothing.
                     */
                    if (
                        _worldCssTransform &&
                        layer
                            .style
                            .transformOrigin !==
                            _elTransformOrigin
                    ) {
                        layer
                            .style
                            .transformOrigin =
                            _elTransformOrigin;
                    }
                    if (
                        layer
                            .style
                            .opacity !==
                            opacity
                    ) {
                        layer
                            .style
                            .opacity =
                            opacity;
                    }
                };
            /*
             * Lowest custom-background layer.
             */
            _applyEntranceToWorldLayer(
                this.backgroundCanvas,
                _worldOpacity
            );
            /*
             * Canvas world fallback / labels / helpers.
             */
            _applyEntranceToWorldLayer(
                this.canvas,
                _fgOpacity
            );
            /*
             * Main WebGL cell / virus / skin world.
             */
            _applyEntranceToWorldLayer(
                this.glCanvas,
                _fgOpacity
            );
        },
        /* The overlay's place of _lmFrameLayerCss: with the world layers during the entrance, its shake
         * alone while the death cinematic plays. */
        _lmFrameOverlayCss(_elEntranceRunning: boolean, _elOriginX: number, _elOriginY: number) {
            /*
             * ============================================================
             * FOREGROUND OVERLAY AND THE WORLD ENTRANCE
             * ============================================================
             *
             * The overlay is drawn in the PixiJS canvas (its top layer) or,
             * without PixiJS, last on #canvas: it takes their CSS, the shake
             * and the entrance. During the join entrance it turns and fades
             * with the world layers: it holds world marks and cells of a
             * WebGL frame (_lmFgHeld), which Canvas2D draws on this.canvas.
             * While the death cinematic is on it, it keeps only the shake: the
             * entrance's turn and scale around the map centre are taken back
             * (_lmOvRot, _lmOvScale around _lmOvX/_lmOvY, CSS pixels; read by
             * _lmPixiOverlay and _lmFrameOverlayOut), and it stays opaque as
             * its own layer did in the entrance's fade (the first 15%):
             * _lmOvFade, the fade of what is under it (#canvas and the PixiJS
             * canvas stay opaque, _lmFrameLayerCss), 1 when none.
             */
            var _elOverlayBack =
                _elEntranceRunning &&
                !!(_elDeathVisual && _elDeathVisual.active);
            this._lmOvRot =
                _elOverlayBack ? -this._elEntranceRotation : 0;
            this._lmOvScale =
                _elOverlayBack ? 1 / this._elEntranceScale : 1;
            this._lmOvX = _elOriginX;
            this._lmOvY = _elOriginY;
            this._lmOvFade =
                _elOverlayBack && this._elEntranceAlpha < 1 ? Math.max(0, this._elEntranceAlpha) : 1;
        },
        /* renderFrame's backgroundCanvas phase: the custom background or Dying Light's scene, cleared once after the last. */
        _lmFrameBackground(this: DrawRender2D) {
            /*
             * ============================================================
             * DEDICATED BACKGROUND IMAGE CANVAS
             * ============================================================
             *
             * Keep custom bitmap backgrounds untouched.
             *
             * They are the lowest background layer and are NOT the
             * deformation geometry itself.
             */
            /* (PixiJS too: the picture stays on backgroundCanvas, under what modules put above
             * it, as Dying Light's side figures, and under the overlays at #canvas's place) */
            if (
                this.backgroundCtx &&
                /* the same background drawCustomBackgrounds draws (Dying Light's scene) */
                ((defaultSettings.customBackground && defaultmapsettings.showCustomMapBg !== false) || defaultSettings.customMapLogo || (_lmDl && lmDlBackground()))
            ) {
                var bg = this.backgroundCtx;
                this._lmBgDirty = true;
                bg.setTransform(1, 0, 0, 1, 0, 0);
                bg.clearRect(0, 0, bg.canvas.width, bg.canvas.height);
                bg.save();
                try {
                    var d = this.dpr || 1;
                    bg.scale(d, d);
                    bg.translate((this.canvasWidth / 2) - (this.camX * this.scale), (this.canvasHeight / 2) - (this.camY * this.scale)
                    );
                    bg.scale(this.scale, this.scale);
                    this.drawCustomBackgrounds(bg);
                } finally {
                    bg.restore();
                }
            }
            else if (
                this.backgroundCtx &&
                /* nothing else draws here: clear once after the last background, then skip */
                this._lmBgDirty !== false
            ) {
                /* a Dying Light scene that was shown is let go with it (the map background holder, render-2d-map.js) */
                this._lmMapBg.letGoScene();
                var bgClr = this.backgroundCtx;
                bgClr.setTransform(1, 0, 0, 1, 0, 0);
                bgClr.clearRect(0, 0, bgClr.canvas.width, bgClr.canvas.height);
                this._lmBgDirty = false;
            }
        },
        /* The background canvas is redrawn or cleared on the next frame (setting, theme or custom background changed). */
        markBgDirty() {
            this._lmBgDirty = true;
        },
        /* The freeze detector of render() starts again (a new or closed connection): stall and watch latches cleared. */
        resetStallWatch() {
            this._lmStallLogged = 0;
            this._lmFreezeLogged = 0;
            this._lmWorldWatchSince = 0;
            this._lmWorldWatchSock = null;
            this._lmStallBaseWorldAt = 0;
            this._lmStallBaseWatch = 0;
            this._lmStallBaseBad = 0;
            this._lmStallBaseIgn = 0;
            this._lmStallBaseAbr = 0;
            this._lmStallBaseWu = 0;
        },
        /* The short-stall window of render() starts again from the packet counters now (a stall ended or none is running). */
        _lmStallRebase(_fl: { _lmBadPktN?: number | undefined; _lmIgnPktN?: number | undefined; _lmAbortedPktN?: number | undefined; _lmWuBadN?: number | undefined }) {
            this._lmStallRafGapMax = 0;
            this._lmStallRafN = 0;
            this._lmStallBaseBad = _fl._lmBadPktN || 0;
            this._lmStallBaseIgn = _fl._lmIgnPktN || 0;
            this._lmStallBaseAbr = _fl._lmAbortedPktN || 0;
            this._lmStallBaseWu = _fl._lmWuBadN || 0;
        },
        /* renderFrame's overlay canvas before the cell pass: shown, sized and cleared when something goes
         * over the PixiJS cells this frame, else hidden; sets _foregroundCtx. Returns whether it is on
         * (_lmFgOn); the context over the cells is then this.overlayCtx, else this.ctx. */
        _lmFrameFgPrep(this: DrawRender2D, unifiedWebGLWorldOK, _pxO) {
            /*
             * Overlay canvas (above the GL canvas) for what goes above GL cells: the
             * per-cell marks of the cell pass below (canUseWebGLScene counted them) and
             * the later effects (cursor lines, spawn burst, death particles, pings, HUD,
             * FB arrow). Prepared HERE, before the cell pass draws on it: sized, cleared
             * once, DPR + world transform. Nothing clears it again this frame. Frames
             * without any of it keep this.ctx and the overlay hidden: no clear, no
             * compositing. While the join entrance holds the overlay (_lmFgHeld) they stay
             * on this.ctx as before; the death cinematic is drawn over them later.
             */
            var _lmFxCtx = this.ctx;
            var _lmFgOn = !!(unifiedWebGLWorldOK && this.overlayCanvas && this.overlayCtx &&
                typeof this.ctx.getTransform === 'function' && !this._lmFgHeld() &&
                (this._lmFgFxN > 0 || this._lmRingFg || (this._glFbArrowActive && !_pxO) ||
                    (!_pxO && (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)) && defaultmapsettings.cursorTracking && !defaultmapsettings.bubbleCursorTracker) ||
                    /* the merge rings of split own cells (drawPostCellOverlays: the same setting rule;
                     * a multibox unit counts its own cells, _lmUnitSplit) */
                    (!_pxO && (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)) && defaultmapsettings.mergeRings !== false &&
                        !(window.MergeTimerController && window.MergeTimerController.secondsOn()) &&
                        ((LM.playerCells && LM.playerCells.length > 1) || (LM.playerCellsMulti && LM.playerCellsMulti.length > 1 && this._lmUnitSplit()))) ||
                    /* the Canvas2D cursor bubbles and line split guide (no PixiJS layer: _pxO) */
                    (!_pxO && (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)) && defaultmapsettings.cursorTracking && defaultmapsettings.bubbleCursorTracker) ||
                    (!_pxO && LM.lineSplitActive) ||
                    (!_pxO && ((this._spawnEffects && this._spawnEffects.hasActive()) || (this._spawnEffect && this._spawnEffect.active))) || (!_pxO && (_deathParticles.length > 0 || (LM._lmPings && LM._lmPings.length))) ||
                    (!_pxO && window.LMHudHelpers && window.LMHudHelpers.worldActive && window.LMHudHelpers.worldActive(LM))));
            if (_lmFgOn) {
                this._lmFitOverlay();
                /* _lmFgOn: overlayCanvas and overlayCtx are set */
                _lmFxCtx =  ((this.overlayCtx) as CanvasRenderingContext2D);
                _lmFxCtx.setTransform(1, 0, 0, 1, 0, 0);
                /* only when something is on it (a resize leaves it empty) */
                if (this._lmOverlayDirty !== false) _lmFxCtx.clearRect(0, 0, ((this.overlayCanvas) as HTMLCanvasElement).width, ((this.overlayCanvas) as HTMLCanvasElement).height);
                this._lmOverlayDirty = true;
                _lmFxCtx.setTransform(this.ctx.getTransform());
                this._lmOverlayFxFrame = true;
                if (((this.overlayCanvas) as HTMLCanvasElement).style.display !== 'block')  ((this.overlayCanvas) as HTMLCanvasElement).style.display = 'block';
                this._lmOverlayFxShown = true;
            } else if (this._lmOverlayFxShown && this.overlayCanvas &&
                /* (the death cinematic is drawn on it at the end of the frame) */
                !(_elDeathVisual && _elDeathVisual.active)) {
                this.overlayCanvas.style.display = 'none';
                this._lmOverlayFxShown = false;
            }
            /* cell.draw() draws the marks of WebGL cells here (null: on this.ctx) */
            this._foregroundCtx = _lmFgOn ? _lmFxCtx : null;
            return _lmFgOn;
        },
        /* renderFrame's teams pie chart on #canvas (Canvas2D frames). Returns whether it goes on the overlay. */
        _lmFramePie(this: DrawRender2D) {
            /* WebGL frame: the cells sit above this canvas, so the pie is drawn on the overlay canvas further down */
            var _lmPieOnOverlay = false;
            if (LM.gameMode === ':teams') {
                /* the pie is drawn by its owner: on opcode 50 and when the view is sized
                 * (resizeCanvas: also a pie whose opcode 50 came before the canvas had a size),
                 * not again every frame (#266 FX-RENDER-22) */
                _lmPieOnOverlay = !!(this._lmFrameGL && this.overlayCanvas);
                /* naturalWidth: none on a canvas (undefined > 0 is false) */
                if (!_lmPieOnOverlay && this.pieChart && !this.pieChart._failed && (this.pieChart.width > 0 ||  ((this.pieChart.naturalWidth) as number) > 0)) {
                    /* The DPR scale is already restored here: re-apply it so
                     * the CSS-pixel position/size is right on HiDPI. */
                    this.ctx.save();
                    try {
                        var _pieDpr = this.dpr || 1;
                        this.ctx.setTransform(_pieDpr, 0, 0, _pieDpr, 0, 0);
                        this.ctx.drawImage(this.pieChart, _lmPieX(this.canvasWidth - this.pieChart.width - 10, this.pieChart.width), 10);
                    } catch (ePieDraw) {
                        this.pieChart._failed = true;
                    } finally {
                        this.ctx.restore();
                    }
                }
            }
            return _lmPieOnOverlay;
        },
        /* renderFrame's top overlay pass on overlayCanvas: the pie of a GPU frame and the Expanding Land death cinematic. */
        _lmFrameTopOverlay(_lmPieOnOverlay) {
            /* Top overlay pass below runs before finalizing timing on outer RAF boundary (or directly for standalone callers) */
            /*
             * ============================================================
             * EXPANDING LAND — TOP OVERLAY DEATH CINEMATIC PASS
             * ============================================================
             *
             * overlayCanvas sits on top of WebGL + main Canvas2D.
             *
             * Rendering the death effect HERE guarantees:
             *
             *   1. The cinematic is visible over WebGL cells, Canvas cells, and
             *      background maps.
             *   2. It survives even if LM.cells, LM.indexedCells, or
             *      LM.removedCells are completely emptied by the server.
             */
            this._lmPiePx = false;
            if (this.overlayCanvas) {
                var oCtx = this.overlayCanvas.getContext('2d');
                if (oCtx) {
                    var oW = this.canvasWidth || window.innerWidth;
                    var oH = this.canvasHeight || window.innerHeight;
                    if (this._lmOverlayFxFrame) {
                        /* sized and cleared before the cell pass and holding this frame's
                         * marks: keep them (no resize, no clear) */
                        this._lmOverlayFxFrame = false;
                    } else {
                        /* resizeCanvas sizes the backing store in physical pixels
                         * (CSS size * dpr): keep that size and draw in CSS pixels
                         * through a DPR transform, instead of shrinking it to 1x. */
                        this._lmFitOverlay();
                        if (this._lmOverlayDirty !== false) {
                            oCtx.setTransform(1, 0, 0, 1, 0, 0);
                            oCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
                            this._lmOverlayDirty = false;
                        }
                    }
                    /* screen space (CSS pixels) for the pie and the death cinematic */
                    oCtx.setTransform(this.overlayCanvas.width / oW, 0, 0, this.overlayCanvas.height / oH, 0, 0);
                    /* naturalWidth: none on a canvas (undefined > 0 is false) */
                    var _lmPieOk = !!(_lmPieOnOverlay && this.pieChart && !this.pieChart._failed && (this.pieChart.width > 0 ||  ((this.pieChart.naturalWidth) as number) > 0));
                    /* #142: PixiJS shows the pie as a sprite of its own canvas in the top layer, over the
                     * overlay (_lmPixiOverlay: uploaded again only when drawPieChart drew it again), so a
                     * frame whose overlay holds nothing else uploads no full-screen overlay texture. While
                     * the death cinematic plays it stays on the overlay, under the cinematic. */
                    this._lmPiePx = _lmPieOk && !(_elDeathVisual && _elDeathVisual.active) &&
                        typeof this._lmPixiActive === 'function' && this._lmPixiActive();
                    if (_lmPieOk && !this._lmPiePx && this.pieChart) {
                        this._lmOverlayDirty = true;
                        try {
                            oCtx.drawImage(this.pieChart, _lmPieX(oW - this.pieChart.width - 10, this.pieChart.width), 10);
                        } catch (ePieDraw) {
                            this.pieChart._failed = true;
                        }
                        if (this.overlayCanvas.style.display !== 'block') this.overlayCanvas.style.display = 'block';
                        this._lmPieOverlayShown = true;
                    } else if (this._lmPieOverlayShown) {
                        this._lmPieOverlayShown = false;
                        if (!this._lmOverlayFxShown) this.overlayCanvas.style.display = 'none';
                    }
                    if (_elDeathVisual && _elDeathVisual.active) {
                        this._lmOverlayDirty = true;
                        var dNow = Date.now();
                        var dElapsed = dNow - _elDeathVisual.startTime;
                        /* a start after now (the wall clock set back since the death) ends it too:
                         * its snapshot stayed over the game at its first frame, and its particles
                         * were drawn backwards, until the clock caught up */
                        if (!(dElapsed >= 0) || dElapsed >= _elDeathVisual.duration + 100) {
                            _elDeathVisual.active = false;
                            _elDeathVisual = null;
                        } else {
                            /* the overlay starts hidden and frames without overlay marks hide
                             * it: shown while the cinematic plays, hidden after it like marks */
                            if (this.overlayCanvas.style.display !== 'block') this.overlayCanvas.style.display = 'block';
                            this._lmOverlayFxShown = true;
                            var dProgress = Math.max(0, Math.min(1, dElapsed / _elDeathVisual.duration));
                            var easeProgress = 1 - Math.pow(1 - dProgress, 3);
                            var pieceScale = Math.max(0, 1 - easeProgress * 0.95);
                            var alpha = Math.max(0, 1 - easeProgress * 1.05);
                            for (var pIdx = 0; pIdx < _elDeathVisual.pieces.length; pIdx++) {
                                var pCell = _elDeathVisual.pieces[pIdx];
                                var curX = pCell.screenX + (_elDeathVisual.targetX - pCell.screenX) * easeProgress;
                                var curY = pCell.screenY + (_elDeathVisual.targetY - pCell.screenY) * easeProgress;
                                var curR = pCell.screenR * pieceScale;
                                _drawExpandingLandDeathSnapshotCell(oCtx, pCell, curX, curY, curR, alpha);
                            }
                            if (_elDeathVisual.particles && _elDeathVisual.particles.length > 0) {
                                /* expired ones pruned first (one stable pass), so a draw that throws neither duplicates
                                 * particles nor leaves the list at its old length (as the world-space copy in render-frame.ts); then each live one is drawn
                                 * in its own save/try/finally restore */
                                var parts = _elDeathVisual.particles, ptAge = dNow - _elDeathVisual.startTime, pAlive = 0, pI = 0;
                                for (pI = 0; pI < parts.length; pI++) {
                                    if (ptAge >= parts[pI].duration) continue;
                                    parts[pAlive++] = parts[pI];
                                }
                                parts.length = pAlive;
                                for (pI = 0; pI < pAlive; pI++) {
                                    var pt = parts[pI];
                                    var ptT = ptAge / pt.duration;
                                    var ptPosT = 1 - (1 - ptT) * (1 - ptT);
                                    var ptX = pt.x + pt.vx * ptPosT * (pt.duration / 1000);
                                    var ptY = pt.y + pt.vy * ptPosT * (pt.duration / 1000);
                                    var ptAlpha = ptT < 0.3 ? 1.0 : 1.0 - (ptT - 0.3) / 0.7;
                                    var ptR = pt.r * (1.0 - ptT * 0.35);
                                    oCtx.save();
                                    try {
                                        oCtx.globalAlpha = Math.max(0, Math.min(1, ptAlpha * alpha));
                                        var blob = _getParticleBlob(pt.color);
                                        oCtx.drawImage(blob, ptX - ptR, ptY - ptR, ptR * 2, ptR * 2);
                                    } finally {
                                        oCtx.restore();
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
        /* PixiJS draws (_lmPixiPresent): the overlay (render-scene-gate.js: a 2D canvas off the page)
         * over everything of its stage, in the top layer, while it is shown (style.display 'block': the
         * marks of the cell pass, the teams pie while the death cinematic plays, the death cinematic):
         * uploaded in each such frame, else not drawn; the teams pie of a GPU frame over it as a sprite
         * of its own (_lmPixiPie). Its place over the world layers (_lmFrameOverlayCss): the
         * entrance taken back around the map centre while the death cinematic plays; under it the
         * entrance's fade of the layers below while it stays opaque (_lmPixiOverlayFade). */
        _lmPixiOverlay(P: LmPixiInitState) {
            var c = this.overlayCanvas, L = P.layers && P.layers.top;
            if (!L) return;
            var on = !!c && c.style.display === 'block' && c.width > 0 && c.height > 0;
            var fade = this._lmPixiOverlayFade(P, L);
            var pie = this._lmPixiPie(P, L);
            if (!on && !fade && !pie) {
                L.visible = false;
                return;
            }
            var B = P.overlay;
            if (on && c) {
                if (!B || B.canvas !== c) {
                    if (B) this._lmPixiBridgeFree(B);
                    B = P.overlay = this._lmPixiBridge(c);
                    L.addChild(B.sprite);
                }
                this._lmPixiBridgeSync(B);
            }
            if (B) B.sprite.visible = on;
            /* the pie over the overlay (a new overlay sprite was added after it) */
            if (pie && P.pie) {
                var pi = L.children.length - 1;
                if (L.getChildIndex(P.pie.sprite) !== pi) L.setChildIndex(P.pie.sprite, pi);
            }
            var r = this._lmOvRot || 0, s = this._lmOvScale || 1;
            if (r || s !== 1 || L.rotation || L.scale.x !== 1) {
                var back = !!(r || s !== 1), ox = back ? this._lmOvX || 0 : 0, oy = back ? this._lmOvY || 0 : 0;
                L.pivot.set(ox, oy);
                L.position.set(ox, oy);
                L.rotation = r;
                L.scale.set(s, s);
            }
            L.visible = true;
        },
        /* _lmPixiOverlay: while the overlay stays opaque in the entrance's fade (_lmOvFade < 1, the
         * PixiJS canvas opaque: _lmFrameLayerCss), the layers under it are faded in the stage as its
         * CSS opacity did: a black sprite under the overlay, blend 'erase' at alpha 1 - fade (what is
         * drawn there times the fade), over the whole canvas wherever the top layer's place puts it.
         * Returns whether it is drawn. */
        _lmPixiOverlayFade(P: LmPixiInitState, L: LmPixiInitContainer): boolean {
            var f = this._lmOvFade === undefined ? 1 : this._lmOvFade, F = P.ovFade;
            if (!(f < 1)) {
                if (F) F.sprite.visible = false;
                return false;
            }
            if (!F) {
                var k = document.createElement('canvas');
                k.width = k.height = 1;
                var kx = k.getContext('2d');
                if (kx) {
                    kx.fillStyle = '#000';
                    kx.fillRect(0, 0, 1, 1);
                }
                F = P.ovFade = this._lmPixiBridge(k);
                F.sprite.blendMode = 'erase';
                L.addChild(F.sprite);
                L.setChildIndex(F.sprite, 0);
            }
            /* a square around the top layer's pivot that covers the canvas once turned and scaled */
            var sp = F.sprite, W = this.canvasWidth || 1, H = this.canvasHeight || 1, ox = this._lmOvX || 0, oy = this._lmOvY || 0;
            var d = Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, H - oy), Math.hypot(W - ox, H - oy)) / (this._lmOvScale || 1) + 1;
            sp.x = ox - d;
            sp.y = oy - d;
            sp.width = sp.height = 2 * d;
            sp.alpha = 1 - Math.max(0, f);
            sp.visible = true;
            return true;
        },
        /* _lmPixiOverlay: the teams pie of a GPU frame (_lmPiePx, _lmFrameTopOverlay) as a sprite of its
         * own canvas in the top layer, where it was on the overlay (CSS pixels). Its texture is uploaded
         * again only when drawPieChart drew the canvas again (_lmDrawn), made again when its size
         * changed (#142: before, the whole overlay, the size of the screen, was uploaded every frame
         * for it). Returns whether it is shown. */
        _lmPixiPie(P: LmPixiInitState, L: LmPixiInitContainer): boolean {
            var pc = this._lmPiePx ? this.pieChart : null, B = P.pie;
            if (!pc || !(pc.width > 0 && pc.height > 0)) {
                if (B) B.sprite.visible = false;
                return false;
            }
            if (!B || B.canvas !== pc || B.w !== pc.width || B.h !== pc.height) {
                if (B) this._lmPixiBridgeFree(B);
                P.pie = null;
                B = P.pie = this._lmPixiBridge(pc);
                L.addChild(B.sprite);
            } else if (B.rev !== pc._lmDrawn) {
                B.src.update();
            }
            B.rev = pc._lmDrawn;
            var sp = B.sprite, W = this.canvasWidth || window.innerWidth;
            sp.x = _lmPieX(W - pc.width - 10, pc.width);
            sp.y = 10;
            sp.width = pc.width;
            sp.height = pc.height;
            sp.visible = true;
            return true;
        },
        /* _lmPixiDrop: the overlay's sprites let go (the overlay, the entrance's fade under it, the pie) */
        _lmPixiOverlayFree(P: LmPixiInitState) {
            this._lmPixiBridgeFree(P.overlay);
            this._lmPixiBridgeFree(P.ovFade);
            this._lmPixiBridgeFree(P.pie);
            P.overlay = P.ovFade = P.pie = null;
        },
        /* _lmPixiPresent, once it knows whether PixiJS shows the frame (shown): the overlay renderFrame left
         * to PixiJS (_lmOvPend) is drawn on #canvas when not (a present that threw or found the context
         * lost: #canvas shows that frame), as in a frame without PixiJS (_lmFrameOverlayOut) */
        _lmPixiOverlayMissed(shown: boolean) {
            var pend = !!this._lmOvPend;
            this._lmOvPend = false;
            if (shown || !pend) return;
            try {
                this._lmFrameOverlayOut(true);
            } catch (e) { }
        },
        /* renderFrame's last phase: the overlay is off the page (render-scene-gate.js). PixiJS shows it in
         * the top layer of its stage (_lmPixiOverlay); a frame PixiJS does not draw (not adopted yet,
         * lost, failed) draws it on #canvas last, while it is shown, in its place (_lmFrameOverlayCss),
         * after the entrance's fade of #canvas while the overlay stays opaque (_lmOvFade). With PixiJS
         * on, the frame's overlay is pending (_lmOvPend): a present that fails or finds the context lost
         * draws it here then (force, _lmPixiOverlayMissed), so that frame shows it too. */
        _lmFrameOverlayOut(this: DrawRender2D, force?: boolean) {
            if (!force) this._lmOvPend = false;
            var c = this.overlayCanvas, x = this.ctx, f = this._lmOvFade === undefined ? 1 : this._lmOvFade;
            var on = !!c && c.style.display === 'block' && c.width > 0 && c.height > 0, fade = f < 1;
            /* the pie left to PixiJS (_lmPiePx): on #canvas, over the overlay, when PixiJS does not show the frame */
            var pc = this._lmPiePx ? this.pieChart : null, pie = !!pc && pc.width > 0 && pc.height > 0;
            if (!x || !(on || fade || pie)) return;
            if (!force && typeof this._lmPixiActive === 'function' && this._lmPixiActive()) {
                this._lmOvPend = true;
                return;
            }
            var W = x.canvas.width, H = x.canvas.height, r = this._lmOvRot || 0, s = this._lmOvScale || 1;
            x.save();
            try {
                x.setTransform(1, 0, 0, 1, 0, 0);
                if (fade) {
                    /* what is drawn on #canvas times the fade (its CSS opacity stays 1) */
                    x.globalAlpha = 1 - Math.max(0, f);
                    x.globalCompositeOperation = 'destination-out';
                    x.fillStyle = '#000';
                    x.fillRect(0, 0, W, H);
                }
                if (!(on && c) && !pie) return;
                if (r || s !== 1) {
                    /* the origin in #canvas's pixels */
                    var k = W / (this.canvasWidth || W), ox = (this._lmOvX || 0) * k, oy = (this._lmOvY || 0) * k;
                    x.translate(ox, oy);
                    x.rotate(r);
                    x.scale(s, s);
                    x.translate(-ox, -oy);
                }
                x.globalAlpha = 1;
                x.globalCompositeOperation = 'source-over';
                if (on && c) x.drawImage(c, 0, 0, W, H);
                if (pie && pc) {
                    /* in CSS pixels as _lmFrameTopOverlay places it on the overlay */
                    var oW = this.canvasWidth || window.innerWidth, oH = this.canvasHeight || window.innerHeight;
                    x.scale(W / oW, H / oH);
                    try {
                        x.drawImage(pc, _lmPieX(oW - pc.width - 10, pc.width), 10);
                    } catch (ePieDraw) {
                        pc._failed = true;
                    }
                }
            } finally {
                x.restore();
            }
        }
    });
    window._lmCore_render_frame_layers = true;
})();
