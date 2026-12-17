// @ts-check
/* render-2d-guides.js: the Canvas2D helpers and guides: drawHelpers, the post-cell overlays, the
 * split prediction and vector guide, merge progress rings, misc rings, line split guide, RMB,
 * rings and the grids.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var LM = window.legendmod;
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawHelpers(this: DrawRender2D) {
            /* RINGS-STATE: every ring here (the opponent rings and bubbles, the split ranges, the
             * triple split range) only while the player you control plays, as compareCells judged
             * it this frame (LM.ringsLive: not in a replay, not for a focused unit that died or
             * was removed with cells still listed, not after a reset or while spectating). It was
             * LM.play || playerCellsMulti.length, looser than the enemy lists it draws. */
            if (LM.ringsLive) {
                /*
                 * Opponent indicators must be below every cell and virus.
                 *
                 * drawHelpers() runs before:
                 *
                 *     drawFood()
                 *     drawGhostCells()
                 *     removed-cell drawing
                 *     drawPixiCellScene()
                 *     cell.draw()
                 *
                 * Therefore both normal opponent rings and bubble opponent
                 * indicators belong here, never in a post-cell pass.
                 *
                 * drawOppRings() and drawBOppRings() are also forced onto
                 * Canvas2D below, ensuring that:
                 *
                 *     GPU cells cover the indicators;
                 *     Canvas2D cells cover the indicators;
                 *     Canvas2D viruses cover the indicators;
                 *     fallback rendering preserves the same order.
                 */
                if (defaultmapsettings.oppRings) {
                    if (defaultmapsettings.bubbleInd) {
                        this.drawBOppRings(
                            this.ctx,
                            this.scale,
                            LM.biggerSTEDCellsCache,
                            LM.biggerSTECellsCache,
                            LM.biggerCellsCache,
                            LM.smallerCellsCache,
                            LM.STECellsCache,
                            LM.STEDCellsCache,
                            LM.SSCellsCache
                        );
                    } else {
                        this.drawOppRings(
                            this.ctx,
                            this.scale,
                            LM.biggerSTEDCellsCache,
                            LM.biggerSTECellsCache,
                            LM.biggerCellsCache,
                            LM.smallerCellsCache,
                            LM.STECellsCache,
                            LM.STEDCellsCache
                        );
                    }
                }

                if (defaultmapsettings.splitRange) {
                    /* Opponent split rings only above 200 mass, opponent double
                     * split rings only above 1500 (owner): the largest mass of
                     * the main or of a living multibox unit of ours. */
                    var ownMass =
                        LM.playerCells && LM.playerCells.length ? +LM.playerMass || 0 : 0;
                    if (typeof spects !== "undefined" && spects) {
                        for (var m = 0; m < spects.length; m++) {
                            var mu = spects[m];
                            if (mu && lmMbAlive(mu) && lmMbUnitValid(mu)) {
                                ownMass = Math.max(ownMass, +mu.playerMass || 0);
                            }
                        }
                    }
                    var oppSplit = ownMass > 200;
                    var oppDouble = ownMass > 1500;
                    var _focusUnit = window.multiboxPlayerEnabled || 0;
                    var _multiSplit = defaultmapsettings.mbMultiSplitRange !== false;
                    var _mainSplitOwn = (_multiSplit || !_focusUnit) && LM.playerCells && LM.playerCells.length;

                    if (LM.playerCells && LM.playerCells.length) {
                        this.drawSplitRange(
                            this.ctx,
                            oppSplit ? LM.biggerSTECellsCache : null,
                            _mainSplitOwn ? LM.playerCells : null,
                            LM.selectBiggestCell
                        );

                        /* Own ring is already drawn by the call above: pass
                         * no players so it is not stroked twice. */
                        this.drawSplitRange(
                            this.ctx,
                            oppSplit ? LM.biggerSTEDCellsCache : null,
                            null,
                            LM.selectBiggestCell
                        );

                        this.drawDoubleSplitRange(
                            this.ctx,
                            oppDouble ? LM.biggerSTEDCellsCache : null,
                            _mainSplitOwn ? LM.playerCells : null,
                            LM.selectBiggestCell
                        );
                    }

                    /* The enemy caches are also filled while only a
                     * multibox unit plays: when the main is dead, the
                     * first unit with cells draws them (once). */
                    var enemySplitDrawn =
                        !!(LM.playerCells && LM.playerCells.length);

                    if (
                        typeof spects !== "undefined" &&
                        spects
                    ) {
                        for (
                            var s = 0;
                            s < spects.length;
                            s++
                        ) {
                            var sp =
                                spects[s];

                            /* only a living unit of ours (lmMbAlive, lmMbUnitValid): one that
                             * died, closed or reconnected keeps its cell ids for a while */
                            if (
                                !sp ||
                                !lmMbAlive(sp) ||
                                !lmMbUnitValid(sp) ||
                                !sp.playerCellIDs ||
                                !sp.playerCellIDs.length
                            ) {
                                continue;
                            }

                            /* the unit's own cell index (a list per unit kept by spect.js,
                             * read only): no new list per unit per frame */
                            var unitCells =
                                sp.getOwnPlayerCells();

                            if (!unitCells.length) {
                                continue;
                            }

                            /* Enemy rings are drawn once (above, or by the
                             * first unit when the main is dead): otherwise
                             * draw only this unit's own rings here. */
                            var drawEnemy = !enemySplitDrawn;
                            enemySplitDrawn = true;
                            var _unitSplitOwn = _multiSplit || sp.number === _focusUnit;

                            if (_unitSplitOwn || drawEnemy) {
                                this.drawSplitRange(
                                    this.ctx,
                                    drawEnemy && oppSplit ? LM.biggerSTECellsCache : null,
                                    _unitSplitOwn ? unitCells : null,
                                    LM.selectBiggestCell
                                );
                            }

                            if (drawEnemy && oppSplit) {
                                this.drawSplitRange(
                                    this.ctx,
                                    LM.biggerSTEDCellsCache,
                                    null,
                                    LM.selectBiggestCell
                                );
                            }

                            if (_unitSplitOwn || drawEnemy) {
                                this.drawDoubleSplitRange(
                                    this.ctx,
                                    drawEnemy && oppDouble ? LM.biggerSTEDCellsCache : null,
                                    _unitSplitOwn ? unitCells : null,
                                    LM.selectBiggestCell
                                );
                            }
                        }
                    }
                }

                /* Triple split range: 3 * size + 760 around enemies >= 8x your mass (lmPhysicsRules) */
                if (defaultmapsettings.tripleSplitRange && LM.biggerTSTECellsCache && LM.biggerTSTECellsCache.length) {
                    this.drawPixiRingsBatch(LM.biggerTSTECellsCache, lmPhysicsRules.SPLIT_DISTANCE, '#4000ff', 0.8, lmPhysicsRules.TRIPLE_SPLIT_MULT, 8);
                }
            }
            /* Music FX (#243, modules/musicfx.js): its rings and dots around the cells, under every cell as the
             * rings above (the skin, nick, mass and size stay as they are), also while ringsLive is off (a
             * teammate's effect seen while spectating). Only while it has something to draw (active) */
            var mfx = window.LMMusicFx;
            if (mfx && mfx.active && typeof mfx.draw === 'function') mfx.draw(this);
        },

        /*
         * Only overlays that intentionally belong above cell bodies remain
         * here. Opponent rings and opponent bubbles are already rendered
         * underneath cells by drawHelpers().
         */
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {CanvasRenderingContext2D} fxCtx */
        drawPostCellOverlays(this: DrawRender2D, fxCtx: CanvasRenderingContext2D) {
            var ctx = fxCtx || this.ctx;
            if (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)) {
                /* (markSplitPrediction marks the same cells again in a second call: O1) */
                if (this._lmPixiFeature?.(ctx, (c) => this.drawPostCellOverlays(c))) return;
                if (defaultmapsettings.cursorTracking && !defaultmapsettings.bubbleCursorTracker) {
                    /* Split prediction, part of the cursor line (agar.io protocol only, as Delta):
                     * the lines of cells that will not split are dimmed */
                    this._lmSplitPred = !!(LM.integrity && !LM.isLegendWorld);
                    if (this._lmSplitPred) {
                        this.markSplitPrediction(LM);
                        if (typeof spects !== 'undefined' && spects) {
                            for (var _sps = 0; _sps < spects.length; _sps++) {
                                if (spects[_sps] && spects[_sps].playerCellIDs) this.markSplitPrediction(spects[_sps]);
                            }
                        }
                    }
                    /* the split guide of the controlled player only, or all living units when mbMultiCursorTracking is on */
                    if (defaultmapsettings.mbMultiCursorTracking) {
                        if (LM.playerCells && LM.playerCells.length) this.drawSplitVectorGuide(ctx, LM.playerCells);
                        if (typeof spects !== 'undefined' && spects) {
                            var _mcCells = this._lmOwnCells || (this._lmOwnCells = []);
                            for (var _mc = 0; _mc < spects.length; _mc++) {
                                var _mcSp = spects[_mc];
                                if (_mcSp && lmMbAlive(_mcSp) && lmMbUnitValid(_mcSp) && _mcSp.playerCellIDs && _mcSp.playerCellIDs.length) {
                                    var _uCells = lmUnitCellsInto(_mcSp.number, _mcCells);
                                    if (_uCells.length) this.drawSplitVectorGuide(ctx, _uCells);
                                }
                            }
                        }
                    } else if (!window.multiboxPlayerEnabled) {
                        if (LM.playerCells && LM.playerCells.length) this.drawSplitVectorGuide(ctx, LM.playerCells);
                    } else {
                        /* the selected unit's own cells (the list holds every unit's) */
                        this.drawSplitVectorGuide(ctx, lmUnitCellsInto(window.multiboxPlayerEnabled, this._lmOwnCells || (this._lmOwnCells = [])));
                    }
                }

                /* "Merge rings" setting (on by default, as before); not with the seconds merge
                 * timer (mergeTimer): one merge countdown or the other. Not a part of Cursor
                 * tracking (OVL-02: they were drawn only with it on). renderFrame's _lmFgOn
                 * puts them above the GL cells. */
                var _mtR = window.MergeTimerController;
                if (defaultmapsettings.mergeRings !== false && !(_mtR && _mtR.secondsOn())) {
                    if (LM.playerCells && LM.playerCells.length) this.drawMergeProgressRings(ctx, LM.playerCells);
                    /* each unit's own cells apart: two units with one cell each are no split */
                    if (LM.playerCellsMulti && LM.playerCellsMulti.length && typeof spects !== 'undefined' && spects) {
                        var _own = this._lmOwnCells || (this._lmOwnCells = []);
                        for (var _mr = 0; _mr < spects.length; _mr++) {
                            if (spects[_mr] && spects[_mr].player === true && lmUnitCellsInto(spects[_mr].number, _own).length) this.drawMergeProgressRings(ctx, _own);
                        }
                    }
                }
            }
        },
        /* Split prediction: own cell IDs in spawn order; at most 16 - count cells
         * split, and only cells with mass >= 35 (agar.io minimum split mass).
         * Cells that will not split get _lmNoSplit = true. */
        markSplitPrediction(owner) {
            var ids = owner && owner.playerCellIDs;
            if (!ids) return;
            var ord = owner._lmSplitOrd || (owner._lmSplitOrd = []);
            var w = 0, i;
            for (i = 0; i < ord.length; i++) if (ids.indexOf(ord[i]) !== -1) ord[w++] = ord[i];
            ord.length = w;
            for (i = 0; i < ids.length; i++) if (ord.indexOf(ids[i]) === -1) ord.push(ids[i]);
            var free = 16 - ord.length, used = 0, cells = LM.indexedCells;
            for (i = 0; i < ord.length; i++) {
                var c = cells && cells[ord[i]];
                if (!c) continue;
                var sz = c.targetSize || c.size;
                if (used < free && sz * sz >= 3500) {
                    c._lmNoSplit = false;
                    used++;
                } else c._lmNoSplit = true;
            }
        },
        drawSplitVectorGuide(ctx, playerCells) {
            if (!playerCells || !playerCells.length || isNaN(LM.cursorX) || isNaN(LM.cursorY)) return;
            ctx.save();
            try {
                /* one dash list kept (setLineDash copies it); restore() below gives the old dash back */
                ctx.setLineDash(this._lmSplitDash || (this._lmSplitDash = [8, 6]));
                ctx.lineWidth = Math.max(1, Number(defaultSettings.cursorTrackingSize) || 2);
                var _pred = this._lmSplitPred, _baseAlpha = ctx.globalAlpha;
                /* #137: the theme's cursor tracking colour (as the bubble style) at the line's 0.4 and the
                 * target ring's 0.6 alpha, through globalAlpha: no colour string is built per frame */
                ctx.strokeStyle = defaultSettings.cursorTrackingColor || '#00e6ff';
                for (var i = 0; i < playerCells.length; i++) {
                    var cell = playerCells[i];
                    if (!cell || !cell.isInView() || isNaN(cell.x) || isNaN(cell.y)) continue;
                    var _cellAlpha = _pred && cell._lmNoSplit ? _baseAlpha * 0.3 : _baseAlpha;

                    /* Gameplay calculation stays authoritative */
                    var rawCellX = cell.x;
                    var rawCellY = cell.y;
                    var angle = Math.atan2(LM.cursorY - rawCellY, LM.cursorX - rawCellX);
                    var splitDistance = Math.min(700, Math.hypot(LM.cursorX - rawCellX, LM.cursorY - rawCellY));
                    var rawTargetX = rawCellX + Math.cos(angle) * splitDistance;
                    var rawTargetY = rawCellY + Math.sin(angle) * splitDistance;

                    /* Only rendering positions are deformed */
                    var fromPoint = this.getLegendWorldAttachedRenderPoint(rawCellX, rawCellY, this._elMapPointA);
                    var targetPoint = this.getLegendWorldAttachedRenderPoint(rawTargetX, rawTargetY, this._elMapPointB);

                    ctx.beginPath();
                    ctx.moveTo(fromPoint.x, fromPoint.y);
                    ctx.lineTo(targetPoint.x, targetPoint.y);
                    ctx.globalAlpha = _cellAlpha * 0.4;
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(targetPoint.x, targetPoint.y, Math.max(12, cell.size * 0.7), 0, Math.PI * 2);
                    ctx.globalAlpha = _cellAlpha * 0.6;
                    ctx.stroke();
                }
            } finally {
                ctx.restore();
            }
        },
        /* Merge rings of one owner's cells, read only: the deadline of each cell is the merge
         * timing state's (LMexpress/engine/mergetimer.js MergeTimerController, armed from accepted world
         * updates), the one the seconds timer and the merge sound read; a cell without a seen
         * split (null) gets no ring. Writes nothing. */
        drawMergeProgressRings(ctx, playerCells) {
            if (!playerCells || playerCells.length <= 1) return;
            var MT = window.MergeTimerController;
            if (!MT || typeof MT.remaining !== 'function' || typeof MT.progress !== 'function') return;
            ctx.save();
            try {
                ctx.lineWidth = 4;
                for (var i = 0; i < playerCells.length; i++) {
                    var cell = playerCells[i];
                    if (!cell || !cell.isInView()) continue;
                    var remaining = MT.remaining(cell);
                    if (remaining === null) continue;
                    var progress = MT.progress(cell);
                    if (progress === null) continue;

                    if (remaining > 0 && progress < 1) {
                        var radius = cell.size + 6;
                        var startAngle = -Math.PI / 2;
                        var endAngle = startAngle + (progress * 2 * Math.PI);

                        var renderPoint = this.getLegendWorldAttachedRenderPoint(
                            cell.x, cell.y, this._elMapPointA
                        );

                        ctx.beginPath();
                        ctx.arc(renderPoint.x, renderPoint.y, radius, startAngle, endAngle, false);
                        ctx.strokeStyle = remaining < 5 ? '#00ff66' : (remaining < 15 ? '#ffcc00' : '#ff3333');
                        ctx.stroke();
                    }
                }
            } finally {
                ctx.restore();
            }
        },
        /* Whether some multibox unit has merge rings to draw: more than one own cell of its own
         * (drawPostCellOverlays gives drawMergeProgressRings each unit's cells apart, lmUnitCellsInto;
         * two units of one cell each are no split). renderFrame's _lmFgOn shows the overlay for it. */
        /** @returns {boolean} */
        _lmUnitSplit(): boolean {
            if (typeof spects === 'undefined' || !spects) return false;
            var own = this._lmOwnCells || (this._lmOwnCells = []);
            for (var i = 0; i < spects.length; i++) {
                if (spects[i] && spects[i].player === true && lmUnitCellsInto(spects[i].number, own).length > 1) return true;
            }
            return false;
        },
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawMiscRings(this: DrawRender2D) {
            if (LM.play || LM.playerCellsMulti.length) {
                /*
                 * Opponent bubbles are rendered below cells by drawHelpers().
                 * Do not draw them again in this post-cell overlay pass.
                 */
                /* the bubble look of Cursor tracking (drawPostCellOverlays draws its line look) */
                if (defaultmapsettings.cursorTracking && defaultmapsettings.bubbleCursorTracker) {
                    var _bCtx = (this._gpuSceneActive && this._foregroundCtx) || this.ctx;
                    if (defaultmapsettings.mbMultiCursorTracking) {
                        if (LM.playerCells && LM.playerCells.length) {
                            this.drawBCursorTracking(_bCtx, LM.playerCells, LM.cursorX, LM.cursorY);
                        }
                        if (typeof spects !== 'undefined' && spects) {
                            var _bcOwn = this._lmOwnCells || (this._lmOwnCells = []);
                            for (var _bc = 0; _bc < spects.length; _bc++) {
                                var _bcSp = spects[_bc];
                                if (_bcSp && lmMbAlive(_bcSp) && lmMbUnitValid(_bcSp) && _bcSp.playerCellIDs && _bcSp.playerCellIDs.length) {
                                    var _bcCells = lmUnitCellsInto(_bcSp.number, _bcOwn);
                                    if (_bcCells.length) this.drawBCursorTracking(_bCtx, _bcCells, LM.cursorX, LM.cursorY);
                                }
                            }
                        }
                    } else {
                        /* the selected player's cells (was always the main player's, also with a unit selected) */
                        /* its Canvas2D fallback (no GL bubble program) goes above the GL cells too */
                        this.drawBCursorTracking(_bCtx, window.multiboxPlayerEnabled ? lmUnitCellsInto(window.multiboxPlayerEnabled, this._lmOwnCells || (this._lmOwnCells = [])) : LM.playerCells, LM.cursorX, LM.cursorY);
                    }
                }
                /* #257 FB-R03/R04: the setting, this connection (AP-17) and the age, one rule with the minimap */
                var _fbArrow = typeof LM._lmFbArrowLive === 'function' ? LM._lmFbArrowLive() : null;
                if (_fbArrow) {
                    /* #257 FB-R02: round the cells of the player you control (lmActiveUnit, as the
                     * Multibox HUD), else of the first living Multibox unit (P1 dead, P2 plays): the
                     * main player's cells left the arrow on P1 with P2 in focus, and drew none
                     * with only P2 alive. Only drawn: no aim, no movement. */
                    var _fbAct = typeof lmActiveUnit === 'function' ? lmActiveUnit() : null;
                    var _fbCells: LmCell[] = _fbAct ? _fbAct.cells : (LM.playerCells || []);
                    if (!_fbCells.length && LM.play && LM.playerCells && LM.playerCells.length) _fbCells = LM.playerCells;
                    if (!_fbCells.length && typeof spects !== 'undefined' && spects) {
                        var _fbOwn = this._lmFbCells || (this._lmFbCells = []);
                        for (var _fbI = 0; _fbI < spects.length; _fbI++) {
                            var _fbSp = spects[_fbI];
                            if (_fbSp && lmMbAlive(_fbSp) && lmMbUnitValid(_fbSp) && lmUnitCellsInto(_fbSp.number, _fbOwn).length) { _fbCells = _fbOwn; break; }
                        }
                    }
                    /* When WebGL drew the cells, the main canvas is below the GL layer:
                     * draw the FB arrow on the overlay prepared for this frame. */
                    var _fbCtx = (this._gpuSceneActive && this._foregroundCtx) || this.ctx;
                    if (_fbCells.length) this.drawFBTracking(_fbCtx, _fbCells, Number(_fbArrow.x), Number(_fbArrow.y));
                }
            }
            if (LM.lineSplitActive) {
                /* its Canvas2D fallback (no GL line program) on the overlay in WebGL frames, above the cells */
                this.drawLineSplitGuide((this._gpuSceneActive && this._foregroundCtx) || this.ctx);
            }
        },
        /* Line split aim guide: from the unit's biggest cell to the locked spot. */
        drawLineSplitGuide(ctx) {
            var target = LM.lineSplitTarget;
            var cell = target && LM.getLineSplitCell(LM.lineSplitUnit);
            if (!target || !cell) return;
            /* (its GPU route, drawPixiLines, draws in the same layer: O1) */
            if (this._lmPixiFeature?.(ctx, (c) => this.drawLineSplitGuide(c))) return;
            var color = '#ff2fd6';
            var alpha = 0.6;
            var width = 6;
            /* Same WebGL2 fast path and 2D fallback as the cursor tracking line. */
            if (!this._lmPixiCanvasActive() && this.drawPixiLineBatch(this._lmOneCell(cell), target.x, target.y, color, alpha, width)) {
                return;
            }
            /* EXPANDING LAND: both ends as map events draw them, as the WebGL line */
            var from = this.getLegendWorldAttachedRenderPoint(cell.x, cell.y, this._elMapPointA);
            var to = this.getLegendWorldAttachedRenderPoint(target.x, target.y, this._elMapPointB);
            ctx.save();
            ctx.lineWidth = width;
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();
            ctx.restore();
        },
        drawRMB() {
            if (
                !drawRender.RMB ||
                /* only with Sticky cell on (a target kept from before it was turned off) */
                !defaultmapsettings.stickyCell ||
                LM.selected == null ||
                !LM.indexedCells[LM.selected]
            ) {
                return;
            }

            /*
             * Logic only — no rendering here.
             *
             * Do not trust LM.playerCells array order.
             */
            /* the player you control: a multibox unit's own cells (lmUnitCellsInto, as the bubble cursor
             * tracking). The main player's cells set the shared cursor, which the unit's cursor loop sends
             * (spect/unit-send.js), beside P1: the unit ran there, and with P1 dead nothing aimed. */
            var unitN = +/** @type {number} +null is 0: the main player */ ((window.multiboxPlayerEnabled) as number) || 0;
            var unit = unitN ? getActiveSpect(unitN) : null;
            if (unitN && !unit) return;
            var ownCells = unit ? lmUnitCellsInto(unitN, this._lmOwnCells || (this._lmOwnCells = [])) : (LM.playerCellIDs.length ? LM.playerCells : null);
            if (!ownCells || !ownCells.length) return;
            var playerCell =
                pickPlayerCellBySize(
                    ownCells,
                    !!LM.selectBiggestCell
                );

            if (!playerCell) {
                return;
            }

            var selectedCell =
                LM.indexedCells[
                    LM.selected
                ];

            var xc =
                playerCell.targetX;

            var yc =
                playerCell.targetY;

            var x =
                selectedCell.targetX;

            var y =
                selectedCell.targetY;

            var dx =
                xc - x;

            var dy =
                yc - y;

            var distance =
                Math.sqrt(
                    dx * dx +
                    dy * dy
                ) -
                (
                    selectedCell.size +
                    playerCell.size
                );

            var ang =
                Math.atan2(
                    y - yc,
                    x - xc
                );

            LM.cursorX =
                xc +
                Math.cos(ang) *
                distance;

            LM.cursorY =
                yc +
                Math.sin(ang) *
                distance;

            /* Sent from here because the mouse (getCursorPosition) overwrites this aim before
             * the 40 ms position timer runs; it went out every frame (144/s at 144 Hz). Now at
             * the timer's cadence: when nothing was sent for 35 ms, or when anything else sent
             * since this last did (that send may carry the mouse aim): at most ~2 per 40 ms. */
            /* (a unit: its own aim send and its last send's time, _lmPosAt) */
            var _rmbNow = Date.now(), _rmbLast = unit ? +unit._lmPosAt || 0 : LM._lmLastCursorAt || 0;
            if (_rmbLast !== this._lmRmbSentAt || _rmbNow - _rmbLast >= 35) {
                if (unit) unit._lmAimSend();
                else LM.sendPosition();
                this._lmRmbSentAt = unit ? +unit._lmPosAt || 0 : LM._lmLastCursorAt || 0;
            }
        },
        /* ctx: where renderFrame draws over the cells (the overlay in a WebGL frame) */
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {CanvasRenderingContext2D} ctx */
        drawRings(this: DrawRender2D, ctx: CanvasRenderingContext2D) {
            ctx = ctx || this.ctx;
            /* the Sticky cell target: only with that setting on */
            if (defaultmapsettings.stickyCell && LM.selected != null && LM.indexedCells[LM.selected]) {
                if (this._lmPixiFeature?.(ctx, (c) => this.drawRings(c))) return;
                var sel = LM.indexedCells[LM.selected];
                /* EXPANDING LAND: on the cell as map events draw it */
                var selPt = this.getLegendWorldAttachedRenderPoint(sel.x, sel.y, this._elMapPointA);
                this.drawRing(ctx,
                    selPt.x,
                    selPt.y,
                    sel.size,
                    0.75, '#ffffff')
            }
        },
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {unknown} _grid (not used) */
        drawCustomNewGrid(this: DrawRender2D, _grid: unknown) {
            if (!legendmod.gridPic) {
                legendmod.gridPic = new Image;
                legendmod.gridPic.src = "https://www.legendmod.ml/LMexpress/assets/icons/grid3.png";
            }
            if (!legendmod.gridPic.complete || !legendmod.gridPic.width) return;

            var mapMinX = (legendmod.mapMinX != null) ? legendmod.mapMinX : -7071;
            var mapMinY = (legendmod.mapMinY != null) ? legendmod.mapMinY : -7071;
            var mapMaxX = (legendmod.mapMaxX != null) ? legendmod.mapMaxX : 7071;
            var mapMaxY = (legendmod.mapMaxY != null) ? legendmod.mapMaxY : 7071;

            if (legendmod.gridPic && !legendmod.gridPic._failed && ((legendmod.gridPic.naturalWidth > 0 && legendmod.gridPic.naturalHeight > 0) || (legendmod.gridPic.width > 0 && legendmod.gridPic.height > 0))) {
                var mapW = (mapMaxX - mapMinX) || 14142;
                var mapH = (mapMaxY - mapMinY) || 14142;
                try {
                    this.ctx.drawImage(legendmod.gridPic, mapMinX, mapMinY, mapW, mapH);
                } catch (eGridPic) {
                    legendmod.gridPic._failed = true;
                }
            }
        },
        /* Native C SIMD Map Grid Engine Fallback / Procedural Grid */
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {CanvasRenderingContext2D} ctx */
        drawGrid(this: DrawRender2D, ctx: CanvasRenderingContext2D) {
            /* #305: use confirmed physical BR bounds, never the safe circle. Keep the existing
             * provisional grid in ordinary play, but do not present it as a Full Map. */
            var br = LM.gameMode === ':battleroyale';
            var brConfirmed = br && LM.mapOffsetFixed;
            if (br && window.lmSpecMode === 'full' && !lmCoords.confirmedPhysicalBorder(LM)) return;
            if (br && (brConfirmed || window.lmSpecMode === 'full') &&
                (!brConfirmed || !lmCoords.borderValid(LM.mapMinX, LM.mapMinY, LM.mapMaxX, LM.mapMaxY))) return;
            /* Always use Canvas2D grid — see renderFrame grid comment. */
            /* on the canvas layer: the food stays on it too (drawFood) */
            if (ctx === this.ctx) this._lmFoodUnder = true;

            var gridColor =
                defaultSettings.gridColor ||
                "rgba(255,255,255,0.05)";

            if (
                !this._staticGridPattern ||
                this._staticGridPatternColor !== gridColor
            ) {
                var pCanvas = document.createElement("canvas");
                pCanvas.width = 50;
                pCanvas.height = 50;

                var pCtx = pCanvas.getContext("2d");
                if (!pCtx) {
                    this._staticGridPattern = null;
                    this._staticGridPatternColor = null;
                    return;
                }

                pCtx.strokeStyle = gridColor;
                pCtx.beginPath();
                pCtx.moveTo(0, 0);
                pCtx.lineTo(50, 0);
                pCtx.moveTo(0, 0);
                pCtx.lineTo(0, 50);
                pCtx.stroke();

                this._staticGridPattern =
                    ctx.createPattern(pCanvas, "repeat");

                this._staticGridPatternColor =
                    gridColor;
            }

            if (this._staticGridPattern) {
                var _gridMinX = LM.mapMinX != null ? LM.mapMinX : -7071;
                var _gridMinY = LM.mapMinY != null ? LM.mapMinY : -7071;
                var _gridSize = LM.mapSize || 14142;

                /* Expanding Land: draw individual deformed grid lines
                 * so the grid visibly stretches during map events.
                 * Only active when deformation is visible. */
                var _gridDeform =
                    this.isLegendWorldMapDeformationVisible &&
                    this.isLegendWorldMapDeformationVisible();

                if (_gridDeform) {
                    var _gridColor =
                        defaultSettings.gridColor ||
                        'rgba(255,255,255,0.05)';

                    ctx.save();
                    ctx.strokeStyle = _gridColor;
                    ctx.lineWidth = 1;

                    var _gdp0 = { x: 0, y: 0 };
                    var _gdp1 = { x: 0, y: 0 };
                    var GRID_STEP = 50;
                    var LINE_SEGS = 16;
                    /* Only the lines on screen (the view and 300 px around it, as the PixiJS
                     * material's grid, drawPixiLegendWorldMapMaterial), at most 4096 a direction,
                     * line k at min + k * 50 as before. The whole map was walked with gx += 50:
                     * a server border far from 0 (where adding 50 leaves the number unchanged)
                     * never ended the loop, one billions of units wide drew millions of lines a
                     * frame. */
                    var _gvs = this.scale > 0 ? this.scale : 1;
                    var _gvm = 300 / Math.max(_gvs, 0.001);
                    var _gvw = (this.canvasWidth || 0) / 2 / _gvs + _gvm;
                    var _gvh = (this.canvasHeight || 0) / 2 / _gvs + _gvm;
                    var _gkn = Math.floor(_gridSize / GRID_STEP);
                    var _gkx0 = Math.max(0, Math.ceil((this.camX - _gvw - _gridMinX) / GRID_STEP));
                    var _gkx1 = Math.min(_gkn, Math.floor((this.camX + _gvw - _gridMinX) / GRID_STEP), _gkx0 + 4095);
                    var _gky0 = Math.max(0, Math.ceil((this.camY - _gvh - _gridMinY) / GRID_STEP));
                    var _gky1 = Math.min(_gkn, Math.floor((this.camY + _gvh - _gridMinY) / GRID_STEP), _gky0 + 4095);

                    ctx.beginPath();

                    /* Vertical lines */
                    for (var _gk = _gkx0; _gk <= _gkx1; _gk++) {
                        var gx = _gridMinX + _gk * GRID_STEP;
                        var segStep = _gridSize / LINE_SEGS;
                        for (var gi = 0; gi <= LINE_SEGS; gi++) {
                            var gy = _gridMinY + gi * segStep;
                            this.deformWorldPoint(gx, gy, _gdp0);
                            if (gi === 0) {
                                ctx.moveTo(_gdp0.x, _gdp0.y);
                            } else {
                                ctx.lineTo(_gdp0.x, _gdp0.y);
                            }
                        }
                    }

                    /* Horizontal lines */
                    for (var _gk2 = _gky0; _gk2 <= _gky1; _gk2++) {
                        var gy2 = _gridMinY + _gk2 * GRID_STEP;
                        var segStep2 = _gridSize / LINE_SEGS;
                        for (var gi2 = 0; gi2 <= LINE_SEGS; gi2++) {
                            var gx2 = _gridMinX + gi2 * segStep2;
                            this.deformWorldPoint(gx2, gy2, _gdp1);
                            if (gi2 === 0) {
                                ctx.moveTo(_gdp1.x, _gdp1.y);
                            } else {
                                ctx.lineTo(_gdp1.x, _gdp1.y);
                            }
                        }
                    }

                    ctx.stroke();
                    ctx.restore();
                } else {
                    ctx.save();
                    ctx.fillStyle = this._staticGridPattern;
                    ctx.fillRect(
                        _gridMinX,
                        _gridMinY,
                        brConfirmed ? LM.mapMaxX - _gridMinX : _gridSize,
                        brConfirmed ? LM.mapMaxY - _gridMinY : _gridSize
                    );
                    ctx.restore();
                }
            }
        },
    });
    window._lmCore_render_2d_guides = true;
})();
