// @ts-check
/* render-2d-overlays.js — 2D canvas fallbacks, guides, food, minimap battle area, ghosts & drawRender.init.
 * Extracted from LMexpress/engine/ogario.v4.js drawRender (drawHelpers..init).
 */
(function () {
    var LM = window.legendmod = /** @type {LmConnection} */ ((window.legendmod || {}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender = window.legendmod2 = /** @type {DrawRender} */ ((window.drawRender || {}) as DrawRender);
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(drawRender, {
        /* Read-only resource admission; the actual painter still owns interpolation,
         * pulse expiry, opacity and shadow state. Imported settings may be strings. */
        _lmPixiRemovedShadowSpec(px: number): LmRemovedShadowSpec | null {
            const ds = defaultSettings;
            const raw: unknown = ds.cellShadowBlur;
            const n = raw === '' || raw == null ? NaN : Number(raw);
            const blur = n >= 0 && n < Infinity ? n : 20;
            const ox = Number(ds.cellShadowOffsetX || 0), oy = Number(ds.cellShadowOffsetY || 0);
            const color = this._lmPixiRgba(ds.cellShadowColor || 'rgba(0,0,0,0.35)');
            if (!color || blur > 100 || !Number.isFinite(px) || px <= 0 ||
                !Number.isFinite(ox) || !Number.isFinite(oy) ||
                Math.abs(ox) > 32 || Math.abs(oy) > 32) return null;
            return { color, blur, ox, oy, px };
        },
        /* Only the newly expanded range incurs this work budget. Keep the existing
         * validated small-shadow path unchanged. Bound the full quad area even when
         * the viewport clips most of it; no resource allocation or cell mutation. */
        _lmRemovedShadowCost(spec: LmRemovedShadowSpec, minRadiusPx: number, outerPx: number, draws: number): number {
            if (!(Number.isFinite(minRadiusPx) && Number.isFinite(outerPx) &&
                minRadiusPx >= 0 && outerPx >= minRadiusPx && outerPx <= 512 &&
                draws > 0 && Number.isFinite(draws))) return Infinity;
            if (spec.blur <= 20 && outerPx <= 128) return 0;
            // Small low-alpha discs lose quantized coverage at very wide blurs.
            // Radius may shrink during the pass, so use the minimum endpoint.
            if (spec.blur > 20 && minRadiusPx < 30) return Infinity;
            const span = 2 * outerPx + 3 * spec.blur + 4;
            return span * span * draws;
        },
        _lmRemovedPaintRadiusBound(cell: LmCell, maxRadius: number, foodExtra: number): number {
            // Do not call _lmEatPulseK: it can clear an expired pulse. The actual
            // painter calls it once. Bound even an expired pulse conservatively.
            const k = !cell.isVirus && cell._eatPulseTime ? 1 + _EAT_PULSE_MAGNITUDE : 1;
            return (maxRadius + foodExtra) * k;
        },
        /* Shared authoritative paint rules: both Cell.paint and removed-list admission
         * read them from the renderer owner; no additional global names or network writes. */
        _lmPaintBodyColor(cell) {
            var color = cell._lmFadeLook ? cell._lmFadeLook.bodyColor || cell.color : cell.color;
            if (!cell._lmFadeLook && lmOwnColorPlaying() && (cell.isPlayerCell || cell.isPlayerCellMulti || cell._lmOwnProxy))
                color = lmOwnBodyColor(cell) || color;
            return color;
        },
        _lmPaintOppColor(cell) {
            var lm = window.legendmod, ms = defaultmapsettings;
            return !cell._lmFadeLook && lmOwnColorPlaying() && !cell.isPlayerCell && !cell.isPlayerCellMulti &&
                !cell._lmOwnProxy && (lm.play || lm._lmUnitPlaying) && ms.oppColors && !ms.oppRings &&
                !cell.isFood && !ms.cellContours && lm.gameMode !== ':teams' ? cell.oppColor || null : null;
        },
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawHelpers(this: DrawRender2D) {
            if (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)) {
                /*
                 * Opponent indicators must be below every cell and virus.
                 *
                 * drawHelpers() runs before:
                 *
                 *     drawFood()
                 *     drawGhostCells()
                 *     removed-cell drawing
                 *     drawWebGLCellBatch()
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
                    if (LM.playerCells && LM.playerCells.length) {
                        this.drawSplitRange(
                            this.ctx,
                            LM.biggerSTECellsCache,
                            LM.playerCells,
                            LM.selectBiggestCell
                        );

                        /* Own ring is already drawn by the call above: pass
                         * no players so it is not stroked twice. */
                        this.drawSplitRange(
                            this.ctx,
                            LM.biggerSTEDCellsCache,
                            null,
                            LM.selectBiggestCell
                        );

                        this.drawDoubleSplitRange(
                            this.ctx,
                            LM.biggerSTEDCellsCache,
                            LM.playerCells,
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

                            if (
                                !sp ||
                                !sp.player ||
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

                            this.drawSplitRange(
                                this.ctx,
                                drawEnemy ? LM.biggerSTECellsCache : null,
                                unitCells,
                                LM.selectBiggestCell
                            );

                            if (drawEnemy) {
                                this.drawSplitRange(
                                    this.ctx,
                                    LM.biggerSTEDCellsCache,
                                    null,
                                    LM.selectBiggestCell
                                );
                            }

                            this.drawDoubleSplitRange(
                                this.ctx,
                                drawEnemy ? LM.biggerSTEDCellsCache : null,
                                unitCells,
                                LM.selectBiggestCell
                            );
                        }
                    }
                }

                /* Triple split range: 3 * size + 760 around enemies >= 8x your mass (lmPhysicsRules) */
                if (defaultmapsettings.tripleSplitRange && LM.biggerTSTECellsCache && LM.biggerTSTECellsCache.length) {
                    this.drawWebGLRingsBatch(LM.biggerTSTECellsCache, lmPhysicsRules.SPLIT_DISTANCE, '#4000ff', 0.8, lmPhysicsRules.TRIPLE_SPLIT_MULT, 8);
                }
            }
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
                    /* the split guide of the controlled player only, also with Follow Mouse (every
                     * player follows the cursor, but a split goes to the controlled one) */
                    if (!window.multiboxPlayerEnabled) {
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
                if (defaultmapsettings.mergeRings !== false && !(window.ExternalScripts && defaultmapsettings.mergeTimer === true)) {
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
                ctx.lineWidth = 2;
                var _pred = this._lmSplitPred, _baseAlpha = ctx.globalAlpha;
                for (var i = 0; i < playerCells.length; i++) {
                    var cell = playerCells[i];
                    if (!cell || !cell.isInView() || isNaN(cell.x) || isNaN(cell.y)) continue;
                    if (_pred) ctx.globalAlpha = cell._lmNoSplit ? _baseAlpha * 0.3 : _baseAlpha;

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
                    ctx.strokeStyle = 'rgba(0, 230, 255, 0.4)';
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.arc(targetPoint.x, targetPoint.y, Math.max(12, cell.size * 0.7), 0, Math.PI * 2);
                    ctx.strokeStyle = 'rgba(0, 230, 255, 0.6)';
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
                    /* the selected player's cells (was always the main player's, also with a unit selected) */
                    /* its Canvas2D fallback (no GL bubble program) goes above the GL cells too */
                    this.drawBCursorTracking((this._gpuSceneActive && this._foregroundCtx) || this.ctx, window.multiboxPlayerEnabled ? lmUnitCellsInto(window.multiboxPlayerEnabled, this._lmOwnCells || (this._lmOwnCells = [])) : LM.playerCells, LM.cursorX, LM.cursorY);
                }
                if (defaultmapsettings.FBTracking && LM.arrowFB && LM.arrowFB[0] && LM.arrowFB[0].visible && LM.arrowFB[0].seq === (LM._connectSeq || 0)) {
                    /* When WebGL drew the cells, the main canvas is below the GL layer:
                     * draw the FB arrow on the overlay prepared for this frame. AP-17: only an
                     * arrow of this connection (opcode 160 stores its _connectSeq). */
                    var _fbCtx = (this._gpuSceneActive && this._foregroundCtx) || this.ctx;
                    this.drawFBTracking(_fbCtx, LM.playerCells, LM.arrowFB[0].x, LM.arrowFB[0].y);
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
            if (!cell) return;
            var color = '#ff2fd6';
            var alpha = 0.6;
            var width = 6;
            /* Same WebGL2 fast path and 2D fallback as the cursor tracking line. */
            if (!this._lmGlOff() && this.drawWebGLLineBatch(this._lmOneCell(cell), target.x, target.y, color, alpha, width)) {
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
                !LM.indexedCells[LM.selected] ||
                !LM.playerCellIDs.length
            ) {
                return;
            }

            /*
             * Logic only — no rendering here.
             *
             * Do not trust LM.playerCells array order.
             */
            var playerCell =
                pickPlayerCellBySize(
                    LM.playerCells,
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
            var _rmbNow = Date.now(), _rmbLast = LM._lmLastCursorAt || 0;
            if (_rmbLast !== this._lmRmbSentAt || _rmbNow - _rmbLast >= 35) {
                LM.sendPosition();
                this._lmRmbSentAt = LM._lmLastCursorAt || 0;
            }
        },
        /* ctx: where renderFrame draws over the cells (the overlay in a WebGL frame) */
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {CanvasRenderingContext2D} ctx */
        drawRings(this: DrawRender2D, ctx: CanvasRenderingContext2D) {
            ctx = ctx || this.ctx;
            /* the Sticky cell target: only with that setting on */
            if (defaultmapsettings.stickyCell && LM.indexedCells[LM.selected]) {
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
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {unknown} grid (not used) */
        drawCustomNewGrid(this: DrawRender2D, grid: unknown) {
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
                    var _gridMaxX = _gridMinX + _gridSize;
                    var _gridMaxY = _gridMinY + _gridSize;
                    var GRID_STEP = 50;
                    var LINE_SEGS = 16;

                    ctx.beginPath();

                    /* Vertical lines */
                    for (var gx = _gridMinX; gx <= _gridMaxX; gx += GRID_STEP) {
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
                    for (var gy2 = _gridMinY; gy2 <= _gridMaxY; gy2 += GRID_STEP) {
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
                        _gridSize,
                        _gridSize
                    );
                    ctx.restore();
                }
            }
        },
        drawCustomBackgrounds(ctx) {
            /*
             * Custom image backgrounds belong on backgroundCanvas.
             *
             * Never draw them on this.ctx anymore, because this.ctx is now a
             * WORLD layer physically ABOVE the WebGL grid.
             */

            ctx =
                ctx ||
                this.backgroundCtx;

            if (!ctx) {
                return;
            }

            /* The background drawn: Dying Light's scene while it is on (lmDlBackground: an
             * image it loaded, or its URL), else the Theme's customBackground, which is never
             * changed by it. */
            var dlBg = _lmDl ? lmDlBackground() : null;
            var src = dlBg ? (dlBg.img || dlBg.url) : defaultSettings.customBackground;

            if (
                !src ||
                src ===
                    ''
            ) {
                return;
            }

            var cur = legendmod.customMidPic, /** @type {LmBgPic | null} */ next: LmBgPic | null = null, fadeT = 1, now = 0;
            /* Compare the configured string (_src), not img.src: the browser normalizes
             * src (encoding, case, trailing slash), which created a new Image every frame. */
            if (
                !cur ||
                (cur !== src && cur._src !== src)
            ) {
                if (!dlBg && !legendmod._lmMidDl) {
                    /* the Theme's background changed: replaced at once, as always */
                    cur = legendmod.customMidPic =
                        new Image();

                    cur._src = src;
                    cur.src = src;
                    legendmod._lmMidPicNext = legendmod._lmMidPicTheme = null;
                }
                else {
                    /* to or from a Dying Light scene: the shown one stays until the next one has
                     * loaded, then they cross-fade (only these two kept); a next one that fails is
                     * skipped and the shown one stays */
                    next = legendmod._lmMidPicNext;
                    if (!next || (next !== src && next._src !== src)) {
                        /* a scene again during the fade back: the Theme image stays kept */
                        if (dlBg && next) lmBgKeepTheme(legendmod, next);
                        /* back to the Theme: its image shown before the scene (kept loaded while
                         * the scene was on) comes back at once; a scene there now is dropped */
                        var kept = dlBg ? null : legendmod._lmMidPicTheme;
                        if (!dlBg) legendmod._lmMidPicTheme = null;
                        if (kept && kept._src === src && lmBgReady(kept)) {
                            next = kept;
                        }
                        else if (typeof src === 'string') {
                            next = new Image();
                            next._src = src;
                            next.onerror = function () { this._failed = true; };
                            next.src = src;
                        }
                        else {
                            next = src;
                        }
                        legendmod._lmMidPicNext = next;
                        legendmod._lmMidFadeAt = 0;
                        legendmod._lmMidAskAt = performance.now();
                        legendmod._lmMidNextDl = !!dlBg;
                    }
                    /* the Theme's image coming back failed, or has not come within
                     * LM_BG_BACK_WAIT_MS: the plain background, as without Dying Light (no scene
                     * left over; the image is drawn when it comes) */
                    /* next: set above (the kept image, a new one or the scene's) */
                    var nextGone = !legendmod._lmMidNextDl && !lmBgReady(next) &&
                        (/** @type {LmBgPic} */ ((next) as LmBgPic)._failed || !(performance.now() - legendmod._lmMidAskAt <= LM_BG_BACK_WAIT_MS));
                    if (lmBgReady(next) || nextGone) {
                        now = performance.now();
                        if (!legendmod._lmMidFadeAt) legendmod._lmMidFadeAt = now;
                        fadeT = lmBgReady(cur) && !nextGone ? (now - legendmod._lmMidFadeAt) / (legendmod._lmMidNextDl ? LM_BG_FADE_MS : LM_BG_BACK_FADE_MS) : 1;
                        if (!(fadeT < 1)) {
                            /* the Theme image the scene replaces is kept for the way back */
                            if (legendmod._lmMidNextDl && !legendmod._lmMidDl) legendmod._lmMidPicTheme = lmBgReady(cur) && cur._src ? cur : null;
                            cur = legendmod.customMidPic = next;
                            legendmod._lmMidDl = legendmod._lmMidNextDl;
                            legendmod._lmMidPicNext = next = null;
                            fadeT = 1;
                        }
                    }
                    else {
                        next = null;
                    }
                }
            }
            else if (legendmod._lmMidPicNext) {
                /* back to the shown one before the next one came: it is let go (the Theme image
                 * on its way back from a scene stays kept for the next way back) */
                lmBgKeepTheme(legendmod, legendmod._lmMidPicNext);
                legendmod._lmMidPicNext = null;
            }

            var alpha =
                lmBgAlpha(
                    defaultSettings.backgroundAlpha
                );

            /* a Dying Light scene has its own alpha (kept for its fade after it is turned off) */
            if (dlBg) legendmod._lmDlAlpha = dlBg.alpha != null ? lmBgAlpha(dlBg.alpha) : alpha;
            var dlAlpha = legendmod._lmDlAlpha != null ? legendmod._lmDlAlpha : alpha;
            var curAlpha = legendmod._lmMidDl ? dlAlpha : alpha;
            var nextAlpha = legendmod._lmMidNextDl ? dlAlpha : alpha;

            var previousAlpha =
                ctx.globalAlpha;

            /* alpha, composite and transform come back even if a draw throws */
            ctx.save();
            try {
                /*
                 * Normal custom map background (or the Dying Light scene).
                 */
                if (next) {
                    if (lmBgReady(cur)) this._lmDrawMidPic(ctx, cur, curAlpha * (1 - fadeT));
                    this._lmDrawMidPic(ctx, next, nextAlpha * fadeT);
                }
                else if (lmBgReady(cur)) {
                    this._lmDrawMidPic(ctx, cur, curAlpha);
                }
                /* the light of the hour over a Dying Light scene (its grade colour at gradeA): on
                 * this background canvas only, under the grid, the cells, the viruses and every
                 * label; kept for the scene's fade after the turn-off, with the scene's share */
                if (dlBg) {
                    legendmod._lmDlGrade = typeof dlBg.grade === 'string' ? dlBg.grade : null;
                    legendmod._lmDlGradeA = legendmod._lmDlGrade ? lmBgAlpha(dlBg.gradeA) : 0;
                    /* and its moving fog (the director's small texture at fogA), kept the same way */
                    /* fogA: given with fog (the director's look) */
                    var fogTex = dlBg.fog && /** @type {number} */ ((dlBg.fogA) as number) > 0 ? dlBg.fog : null;
                    if (fogTex !== legendmod._lmDlFog) legendmod._lmDlFogPat = null;
                    legendmod._lmDlFog = fogTex;
                    legendmod._lmDlFogA = fogTex ? lmBgAlpha(dlBg.fogA) : 0;
                    legendmod._lmDlFogStill = !!dlBg.fogStill;
                }
                if ((legendmod._lmDlGradeA > 0 && legendmod._lmDlGrade) || legendmod._lmDlFog) {
                    var gradeW = next ? (legendmod._lmMidDl && lmBgReady(cur) ? 1 - fadeT : 0) + (legendmod._lmMidNextDl ? fadeT : 0) :
                        (legendmod._lmMidDl && lmBgReady(cur) ? 1 : 0);
                    if (gradeW > 0 && legendmod._lmDlGradeA > 0 && legendmod._lmDlGrade) {
                        ctx.globalAlpha = gradeW * legendmod._lmDlGradeA;
                        ctx.fillStyle = legendmod._lmDlGrade;
                        ctx.fillRect(legendmod.mapMinX, legendmod.mapMinY, legendmod.mapMaxX - legendmod.mapMinX, legendmod.mapMaxY - legendmod.mapMinY);
                    }
                    if (legendmod._lmDlFog) {
                        if (gradeW > 0) this._lmDrawDlFog(ctx, gradeW * legendmod._lmDlFogA);
                        /* the scene has faded out after the turn-off: the fog texture is let go */
                        else if (!dlBg) legendmod._lmDlFog = legendmod._lmDlFogPat = legendmod._lmDlFogCtx = null;
                    }
                }
            }
            finally {
                ctx.restore();
                ctx.globalAlpha =
                    previousAlpha;
            }
        },
        /* Dying Light's fog over its scene at alpha a: its small texture as a repeating pattern
         * (made once per texture and context), two layers of different size drifting apart with
         * the clock (still with Reduced motion); each under save / restore, nothing allocated per
         * frame. A texture that cannot be a pattern is dropped. */
        _lmDrawDlFog(ctx, a) {
            var lm = legendmod, fog = lm._lmDlFog, pat = lm._lmDlFogPat;
            if (!pat || lm._lmDlFogCtx !== ctx) {
                try { pat = typeof ctx.createPattern === 'function' ? ctx.createPattern(fog, 'repeat') : null; } catch (e) { pat = null; }
                if (!pat) { lm._lmDlFog = lm._lmDlFogPat = lm._lmDlFogCtx = null; return; }
                lm._lmDlFogPat = pat;
                lm._lmDlFogCtx = ctx;
            }
            var x0 = lm.mapMinX, y0 = lm.mapMinY, w = lm.mapMaxX - x0, h = lm.mapMaxY - y0;
            var t = lm._lmDlFogStill ? 0 : performance.now() / 1000, px = +fog.width || 256;
            for (var i = 0; i < 2; i++) {
                /* layer 0: 9x the texture, drifting right and down; layer 1: 14x, left, slower */
                var k = i ? 14 : 9, span = px * k, ox = ((i ? -11 : 17) * t) % span, oy = ((i ? 4 : 7) * t) % span;
                ctx.save();
                try {
                    ctx.globalAlpha = a * (i ? 0.6 : 1);
                    ctx.fillStyle = pat;
                    ctx.translate(x0 + ox, y0 + oy);
                    ctx.scale(k, k);
                    ctx.fillRect(-ox / k, -oy / k, w / k, h / k);
                }
                finally {
                    ctx.restore();
                }
            }
        },
        /* One background image over the map, at that alpha. */
        _lmDrawMidPic(ctx, pic, alpha) {
            ctx.globalAlpha =
                alpha;
            try {
                ctx.drawImage(
                    pic,

                    legendmod.mapMinX,
                    legendmod.mapMinY,

                    legendmod.mapMaxX -
                        legendmod.mapMinX,

                    legendmod.mapMaxY -
                        legendmod.mapMinY
                );
            }
            catch (error) {
                pic._failed =
                    true;
            }
        },
        /* Food box of each connection in `list` (units and spectators) from LM.foodMulti, one pass:
         * the area its server sends, i.e. its observed coverage. Debug boxes only (drawViewPorts
         * runs only with Show viewports on). Packet positions (targetX/Y), not the drawn ones;
         * padded by the food radius on BOTH sides (the max side was shifted down by it). A unit's
         * box starts at its own centre like calMinMax starts at the main view; n = 0: no food. */
        _lmConnFoodBoxes(list) {
            var boxes = this._lmConnBoxes || (this._lmConnBoxes = {});
            for (var k in boxes) boxes[k].n = 0;
            for (var i = 0; i < list.length; i++) {
                var sp = list[i];
                if (!sp || sp.number == null) continue;
                var b = boxes[sp.number] || (boxes[sp.number] = { minX: 0, minY: 0, maxX: 0, maxY: 0, n: 0 });
                var seed = sp.player && Number.isFinite(sp.playerX) && Number.isFinite(sp.playerY);
                b.minX = seed ? sp.playerX : Infinity; b.maxX = seed ? sp.playerX : -Infinity;
                b.minY = seed ? sp.playerY : Infinity; b.maxY = seed ? sp.playerY : -Infinity;
            }
            var food = LM.foodMulti;
            if (!food || !food.length) return boxes;
            var pad = 10 + (defaultSettings.foodSize || 0);
            for (var j = 0; j < food.length; j++) {
                var f = food[j];
                if (!f || f.removed) continue;
                var fb = boxes[f.spectator];
                if (!fb) continue;
                var x = Number.isFinite(f.targetX) ? f.targetX : f.x, y = Number.isFinite(f.targetY) ? f.targetY : f.y;
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                if (x - pad < fb.minX) fb.minX = x - pad; if (x + pad > fb.maxX) fb.maxX = x + pad;
                if (y - pad < fb.minY) fb.minY = y - pad; if (y + pad > fb.maxY) fb.maxY = y + pad;
                fb.n++;
            }
            return boxes;
        },
        /*
         * "Show viewports" (debug). Kept apart, never blended or smoothed:
         *   map                 the map border (opcode 64)
         *   P1                  the main connection's observed coverage (its food box, calMinMax)
         *   P2 ... P6           a multibox unit's observed coverage, by its slot (lmMbSlotOf), not
         *                       its connection number (16 and more with Full Map tiles open)
         *   Pn est.             a unit without food yet: its estimated server view (from its size)
         *                       P1 and the units are drawn in their slot's colour while multibox
         *                       runs (lmMbSlotColor, as their ring, minimap dot and
         *                       roster chip; the player you control is shown apart, not here)
         *   Viewport# n         a spectator connection's server view: its server camera (opcode 17)
         *                       and the measured view for its scale (spect.js lmServerViewSize; live,
         *                       every pellet it gets is inside it, up to 1-2 units from its edge);
         *                       where two of them overlap (the Full Map seams) each is drawn up to
         *                       the middle of the overlap (_lmViewTrim), so their borders meet
         *   Viewport# n moving  the same while a Full Map spectator glides to its tile (10-35 s
         *                       after it connects, from the map centre where agar.io puts it)
         *   Viewport# n stale   its socket is closed or its camera / world stopped coming (spect.js
         *                       _lmFresh): where the view was, not what is there now
         *   ... unverified      its orientation is not verified (or in conflict): placed with the
         *                       guess, so maybe mirrored, and its cells are not drawn
         *   Viewport# n food    a spectator without a camera yet: the box of the food it got
         * Only real, current views: a spectator still connecting, reconnecting or given up draws
         * no box (its tile is a hole on the overlay, as on the map); the planned tile ("Tile n")
         * is not drawn, it is no view. Moving and unverified boxes are drawn whole, over the rest.
         * All in the main display frame (the frame its cells are drawn in, with Rotate Map) and
         * converted through the same transform as its cells (world -> main frame), so the views
         * of neighbouring Full Map tiles overlap exactly where they really do (live: seams
         * 310-356 / 107-141 units). It drew each spectator's food box (always smaller than the
         * view: the outermost pellets are not at its edge) next to a 5069 x 2970 tile box, two
         * near-parallel lines per edge, and both boxes around the map centre for every spectator
         * still on its way. None depends on the main camera, zoom or window size, and switching
         * the controlled unit changes none. Units and spectators are told apart by their role
         * (player) and found by their number, not by their slot in spects. The screen viewport is
         * the screen itself and is not drawn.
         */
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {CanvasRenderingContext2D} ctx (replaced by this.ctx) */
        drawViewPorts(this: DrawRender2D, ctx: CanvasRenderingContext2D) {
            ctx = this.ctx;
            var seenColor = defaultSettings.bordersColor || '#ffffff', estColor = '#ffb000';
            if (Number.isFinite(LM.mapMinX) && Number.isFinite(LM.mapMaxX) && Number.isFinite(LM.mapMinY) && Number.isFinite(LM.mapMaxY)) {
                this.drawViewport(ctx, 'map', LM.mapMinX, LM.mapMinY, LM.mapMaxX, LM.mapMaxY, '#808080', 15);
            }
            var mbOn = !!legendmod.multiBoxPlayerExists;
            /* MB-R21: skip drawing the main viewport rectangle when the main player is dead
             * and multibox is active (its world updates are suppressed, so the rectangle
             * would show a stale position and clutter the viewport display) */
            if (Number.isFinite(LM.srvViewMinX) && !(mbOn && window.mainPlayerDeadMbActive && lmMbMainHeld())) this.drawViewport(ctx, 'P1', LM.srvViewMinX, LM.srvViewMinY, LM.srvViewMaxX, LM.srvViewMaxY, mbOn ? lmMbSlotColor(1) : seenColor, 15);
            var list = window.spects || (typeof spects !== "undefined" ? spects : null);
            if (!list || !list.length) return;
            var sizeOf = typeof window.lmServerViewSize === 'function' ? window.lmServerViewSize : null;
            /* world units -> the main frame (its own scale k) */
            var mkx = LM._lmBorderKX > 0 ? LM._lmBorderKX : 1, mky = LM._lmBorderKY > 0 ? LM._lmBorderKY : 1;
            var boxes = this._lmConnFoodBoxes(list);
            /* settled, verified spectator views: drawn after the loop, trimmed where they overlap
             * (_lmViewTrim; reused entries, nothing allocated per frame) */
            var grid = this._lmViewGrid || (this._lmViewGrid = []), gn = 0;
            var rs = this._lmViewRect || (this._lmViewRect = [0, 0, 0, 0]), now = Date.now();
            for (var i = 0; i < list.length; i++) {
                var sp = list[i];
                if (!sp || sp.number == null) continue;
                /** @type {LmViewBox | null | undefined} */
                var seen: LmViewBox | null | undefined = boxes[sp.number];
                if (seen && !seen.n) seen = null;
                var v;
                if (sp.player) {
                    /* 0 is a valid coordinate (the map centre): only a missing centre skips the unit */
                    if (!legendmod.multiBoxPlayerExists || !sp.playerCellIDs || !sp.playerCellIDs.length ||
                        !Number.isFinite(sp.playerX) || !Number.isFinite(sp.playerY)) continue;
                    var slot = lmMbSlotOf(sp), label = 'P' + slot, slotColor = lmMbSlotColor(slot) || seenColor;
                    if (seen) {
                        this.drawViewport(ctx, label, seen.minX, seen.minY, seen.maxX, seen.maxY, slotColor, 15);
                    } else if (sizeOf) {
                        v = sizeOf(typeof window.lmPlayerViewScale === 'function' ? window.lmPlayerViewScale(sp.playerSize) : 1);
                        var hw = v[0] / mkx / 2, hh = v[1] / mky / 2;
                        this.drawViewport(ctx, label + ' est.', sp.playerX - hw, sp.playerY - hh, sp.playerX + hw, sp.playerY + hh, slotColor, 15);
                    }
                    continue;
                }
                var name = 'Viewport# ' + sp.number;
                var tiled = sp.staticX != null && sp.staticY != null;
                var arrived = !tiled || (typeof sp._lmTileArrived === 'function' && sp._lmTileArrived(null, now));
                /* orientation not verified yet (or in conflict): its box is placed with the guess,
                 * so it may be the mirror of where its camera really is, and its cells are not drawn */
                var unv = typeof sp._lmFeedOk === 'function' && !sp._lmFeedOk() ? ' unverified' : '';
                /* socket closed, camera or world not fresh (spect.js _lmFresh): the box is where the
                 * view was, drawn as "stale" (an old camera was drawn as a settled view) */
                var stale = typeof sp._lmFresh === 'function' && !sp._lmFresh(now);
                var covered = typeof sp._lmCoverageOk === 'function' ? sp._lmCoverageOk(now) : !unv;
                var r = typeof sp._lmServerViewDisplay === 'function' ? sp._lmServerViewDisplay(rs, true) : null;
                if (r && arrived && covered && !stale && !unv) {
                    var gb = grid[gn] || (grid[gn] = { name: '', r: [0, 0, 0, 0], d: [0, 0, 0, 0] });
                    /* the settled view covers its place (_lmCoverageOk), but the frame may still
                     * leave its cells out (lmSrcContributes: world updates late against the main
                     * socket or older than 1 s): "not drawn", not the same as contributing */
                    gb.name = typeof lmSrcContributes === 'function' && !lmSrcContributes(sp, now) ? name + ' not drawn' : name;
                    for (var q = 0; q < 4; q++) gb.r[q] = gb.d[q] = r[q];
                    gn++;
                } else if (r) {
                    this.drawViewport(ctx, name + (stale ? ' stale' : arrived ? '' : ' moving') + unv, r[0], r[1], r[2], r[3], estColor, 15);
                } else if (seen) {
                    this.drawViewport(ctx, name + ' food' + unv, seen.minX, seen.minY, seen.maxX, seen.maxY, estColor, 15);
                }
            }
            this._lmViewTrim(grid, gn);
            for (var j = 0; j < gn; j++) {
                var d = grid[j].d;
                /* (never empty for real views; if it were, the whole view rather than nothing) */
                if (!(d[2] > d[0] && d[3] > d[1])) d = grid[j].r;
                this.drawViewport(ctx, grid[j].name, d[0], d[1], d[2], d[3], seenColor, 15);
            }
        },
        /* Show viewports: settled views that overlap (the Full Map seams, 528 / 175 units, drawn
         * as two parallel lines that read as a band) are each drawn up to the middle of the
         * overlap, so neighbouring borders meet in one line and the grid has no crossing borders.
         * Drawing only: g[i].r is the real view and stays, g[i].d the box drawn. Pass 1 cuts only
         * edge neighbours (each within the other's span on the other axis, up to the camera
         * offset two settled tiles can have: 2 x LM_TILE_SETTLED + 2), across their overlap
         * between their centres: the strip one gives up lies inside the other's real view, but
         * for at most that offset at its ends. Diagonal neighbours (sharing a corner only) are not
         * cut: that took a whole edge strip off one view, which only the edge neighbour between
         * them covered, so a missing tile left a drawn hole where the map was seen. Pass 2
         * resolves what is still drawn over each other by at most 2 units. */
        _lmViewTrim(g, n) {
            var TOL = 2, i, j, a, b, ox, oy, k, o, m, aLow, lo, hi;
            /* tiles count as arrived within LM_TILE_SETTLED of their target (spect.js): with a
             * fixed 2, two tiles off by more were not cut and their seam was drawn twice */
            var EDGE = 2 * (typeof LM_TILE_SETTLED === 'number' && LM_TILE_SETTLED > 0 ? LM_TILE_SETTLED : 16) + 2;
            /* 1: edge neighbours only (each lies within the other on the other axis): the strip
             * one gives up is inside the other real view (up to EDGE at its ends) */
            for (i = 0; i < n; i++) {
                a = g[i].r;
                for (j = i + 1; j < n; j++) {
                    b = g[j].r;
                    ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]); oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
                    if (!(ox > 0 && oy > 0)) continue;
                    k = ox <= oy ? 0 : 1; o = 1 - k;
                    if (!(a[o] >= b[o] - EDGE && a[o + 2] <= b[o + 2] + EDGE && b[o] >= a[o] - EDGE && b[o + 2] <= a[o + 2] + EDGE)) continue;
                    m = (Math.max(a[k], b[k]) + Math.min(a[k + 2], b[k + 2])) / 2;
                    aLow = a[k] + a[k + 2] <= b[k] + b[k + 2];
                    lo = aLow ? g[i].d : g[j].d; hi = aLow ? g[j].d : g[i].d;
                    if (lo[k + 2] > m) lo[k + 2] = m;
                    if (hi[k] < m) hi[k] = m;
                }
            }
            /* 2: what is left drawn over each other by at most TOL (cameras settle within 0.5) */
            for (i = 0; i < n; i++) {
                a = g[i].d;
                for (j = i + 1; j < n; j++) {
                    b = g[j].d;
                    ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]); oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
                    if (!(ox > 0 && oy > 0) || Math.min(ox, oy) > TOL) continue;
                    k = ox <= oy ? 0 : 1;
                    m = (Math.max(a[k], b[k]) + Math.min(a[k + 2], b[k + 2])) / 2;
                    aLow = a[k] + a[k + 2] <= b[k] + b[k + 2];
                    lo = aLow ? a : b; hi = aLow ? b : a;
                    if (lo[k + 2] > m) lo[k + 2] = m;
                    if (hi[k] < m) hi[k] = m;
                }
            }
        },
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawWaves(this: DrawRender2D) {
            var waves = LM.Waves;
            if (!waves || !waves.length) return;

            var _dnow = Date.now();
            var px = typeof this._lmPixiWaveCtx === 'function' ? this._lmPixiWaveCtx(waves, _dnow) : null;
            var c = px || this.ctx;
            var _ww = 0; /* compact-in-place write cursor */
            c.globalAlpha = defaultSettings.darkTheme ? 0.75 : 0.35;
            try {
                for (var _wi = 0; _wi < waves.length; _wi++) {
                    var wave = waves[_wi];
                    if (!wave || !wave.time) continue; /* skip invalid — don't keep */
                    var r = Math.max(1, (_dnow - wave.time) / 2);
                    if (r > (wave.wavelength || 1000)) { /* expired — don't keep */
                        if (wave._lmTeam && window.application && window.application._lmWaveStats) window.application._lmWaveStats.expired++;
                        continue;
                    }
                    /* a received team wave: counted the first frame it is drawn */
                    if (wave._lmTeam === 1) {
                        wave._lmTeam = 2;
                        if (window.application && window.application._lmWaveStats) window.application._lmWaveStats.rendered++;
                    }

                    var innerR = Math.max(0.1, r - r / 4);
                    var cr = Math.max(0.1, r - r / 8);
                    var lw = Math.max(1, r / 4);
                    var split = defaultSettings.splitRangeColor || "#00e6ff";
                    var color = (wave.moreAnimation && r > 1160 && r > (wave.wavelength + 760) / 2) ? split : (wave.color || "#00e6ff");
                    var transparent = (typeof color === "string" && color.charAt(0) === "#" && color.length === 7) ? (color + "00") : "rgba(0,0,0,0)";

                    /* EXPANDING LAND — deform wave center (terrain-level) */
                    var _waveDefPt = this.deformWorldPoint(wave.x, wave.y, this._elMapScratch);
                    var _waveDX = _waveDefPt.x;
                    var _waveDY = _waveDefPt.y;

                    if (px && typeof px._lmWaveStroke === 'function') {
                        var c0 = /** @type {number[]} */ ((this._lmPixiRgba(transparent)) as number[]);
                        var c1 = /** @type {number[]} */ ((this._lmPixiRgba(color)) as number[]);
                        var sc = /** @type {number[]} */ ((this._lmPixiRgba(split)) as number[]);
                        px._lmWaveStroke(_waveDX, _waveDY, cr, lw, innerR, r, c0, c1);
                        px._lmWaveStroke(_waveDX, _waveDY, r, 5, 0, 1, sc, sc);
                    } else {
                        var gradient = c.createRadialGradient(_waveDX, _waveDY, innerR, _waveDX, _waveDY, r);
                        gradient.addColorStop(0, transparent);
                        gradient.addColorStop(1, color);
                        c.strokeStyle = gradient;
                        c.lineWidth = lw;
                        c.beginPath();
                        c.arc(_waveDX, _waveDY, cr, 0, this.pi2, false);
                        c.closePath();
                        c.stroke();
                        c.strokeStyle = split;
                        c.lineWidth = 5;
                        c.beginPath();
                        c.arc(_waveDX, _waveDY, r, 0, this.pi2, false);
                        c.closePath();
                        c.stroke();
                    }
                    /* Keep this wave */
                    if (_ww !== _wi) waves[_ww] = wave;
                    _ww++;
                }
                if (_ww < waves.length) waves.length = _ww;
            } finally {
                c.globalAlpha = 1;
            }
            /*
            var wave = {
              x: LM.cursorX,//window.user.mouseX,
              y: LM.cursorY,//window.user.mouseY,
              color: ogario.playerColor
            }
            wave.time = Date.now();
            LM.Waves.push(wave)		  		*/
        },
        /* typed team pings: label at the ping position, fades after ~4 s */
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {CanvasRenderingContext2D} fxCtx */
        drawLmPings(this: DrawRender2D, fxCtx: CanvasRenderingContext2D) {
            var list = LM._lmPings;
            var ctx = fxCtx || this.ctx, now = Date.now(), k = 0;
            var sc = this.scale > 0 ? this.scale : 1;
            var fs = 18 / sc;
            ctx.save();
            ctx.font = 'bold ' + fs + 'px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.lineWidth = 4 / sc;
            ctx.strokeStyle = '#000000';
            for (var i = 0; i < list.length; i++) {
                var p = list[i];
                if (!p) continue;
                var age = now - p.time;
                if (age > 4000 || age < 0) continue;
                var pt = this.deformWorldPoint(p.x, p.y, this._elMapScratch);
                ctx.globalAlpha = age < 3000 ? 1 : (4000 - age) / 1000;
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, 6 / sc, 0, this.pi2, false);
                ctx.fill();
                ctx.strokeText(p.label, pt.x, pt.y - 10 / sc);
                ctx.fillText(p.label, pt.x, pt.y - 10 / sc);
                list[k++] = p;
            }
            list.length = k;
            ctx.restore();
        },
        drawFBTracking(ctx, players, x, y) { //Yahnych
            var fbColor = defaultSettings.splitRangeColor;
            /* a string that is no colour: no arrow (addColorStop would throw and end the frame) */
            var fbClear = this._lmClearStop(fbColor);
            if (!fbClear) return;
            for (let length = 0; length < players.length; length++) {
                let t = players[length];
                if (!t) continue;
                let r = t.size / 3;
                //distance to target
                var dis = Math.sqrt((x - t.x) * (x - t.x) + (y - t.y) * (y - t.y));
                if (dis < 0.001) continue; // prevent NaN from division by zero
                //angle 
                var angl = Math.round((Math.acos((t.y - y) / dis) / Math.PI) * 180);
                //if target on left side

                if ((t.x - x > 0 && t.y - y < 0) || (t.x - x > 0 && t.y - y > 0)) {
                    angl = 180 + (180 - angl);
                }
                // Store the current context state (i.e. rotation, translation etc..)
                ctx.save()
                try {
                    //Convert degrees to radian
                    var rad = angl * Math.PI / 180;

                    /* EXPANDING LAND — deform cell center for rendering (jelly ON = no-op) */
                    var _fbPt = this.getLegendWorldAttachedRenderPoint(t.x, t.y, this._elMapPointA);

                    //Set the origin to the center of the image
                    ctx.translate(_fbPt.x, _fbPt.y);

                    //Rotate the canvas around the origin
                    ctx.rotate(rad);

                    let grad = ctx.createLinearGradient(0, -t.size, 0, r * 2 - t.size); //Yahnych
                    grad.addColorStop(0, fbColor);
                    grad.addColorStop(1, fbClear);

                    ctx.fillStyle = grad;
                    ctx.globalAlpha = defaultSettings.darkTheme ? 0.75 : 0.35;
                    ctx.beginPath();
                    ctx.arc(0, 0 - (t.size - r), r, 0, Math.PI * 2, false)
                    ctx.fill();
                    ctx.globalAlpha = 1;
                } finally {
                    // Restore canvas state as saved from above
                    ctx.restore();
                }
            }
        },
        drawViewport: function (ctx, text, minX, maxY, maxX, minY, stroke, width) {

            ctx.strokeStyle = stroke;
            ctx.lineWidth = Math.max(width || 15, 2.5 / Math.max(this.scale || 1, 0.001));

            ctx.fillStyle = "white";
            ctx.font = "100px sans-serif";
            ctx.textAlign = "end";
            ctx.textBaseline = "hanging"
            ctx.fillText(text, maxX, maxY);

            ctx.beginPath();
            ctx.moveTo(minX, maxY);
            ctx.lineTo(maxX, maxY);
            ctx.lineTo(maxX, minY);
            ctx.lineTo(minX, minY);
            ctx.closePath();
            ctx.stroke();

        },
        pointInCircle: function (x, y, cx, cy, radius) {
            var distancesquared = (x - cx) * (x - cx) + (y - cy) * (y - cy);
            return distancesquared <= radius * radius;
        },
        drawRing: function (ctx, x, y, size, alpha, color) {
            ctx.lineWidth = 20;
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.arc(x, y, size - 10, 0, this.pi2, false);
            ctx.closePath();
            ctx.stroke();

            ctx.globalAlpha = 1;
        },

        /*drawGridCached() {
            //for (var xx = 1; xx > 0; xx -= 0.025){
                //xx = xx.toFixed(2);
            xx = window.xx2
            var i = document.createElement("canvas");
            i.width = window.xx3
            i.height = window.xx4
            //i.width = LM.mapSize;
            //i.height = LM.mapSize;
            var $ = i.getContext("2d");
            $.beginPath();			
            $.strokeStyle = defaultSettings.gridColor;
            $.globalAlpha = 1 * xx;
            $.beginPath();
            for (x = 0; x < i.width; x += 50) {
                $.moveTo(x * xx - 0.5, 0);
                $.lineTo(x * xx - 0.5, i.height * xx);
            }
            for (y = 0; y < i.height; y += 50) {
                $.moveTo(0, y * xx - 0.5);
                $.lineTo(i.width * xx, y * xx - 0.5);
            }
            $.stroke();
            application.customSkinsCache["test" + "_cached"] = new Image;
            application.customSkinsCache["test" + "_cached"].src = i.toDataURL();	
            //}	
            this.drawedGrid = true
            console.log("test_grid_cached")
        },		*/
        drawSectors(ctx, mapOffset, x, y, minX, minY, maxX, maxY, stroke, color, width, type) {
            if (mapOffset || !type) {
                var posX = ~~((maxX - minX) / x);
                var posY = ~~((maxY - minY) / y);
                var rePosX = 0;
                var rePosY = 0;
                if (ctx.strokeStyle = stroke, ctx.fillStyle = color, ctx.lineWidth = width, type || !type && defaultmapsettings.showMiniMapGrid) {
                    ctx.beginPath();
                    var length = 0;
                    for (; length < x + 1; length++) {
                        rePosX = minX + posX * length;
                        ctx.moveTo(length === x ? maxX : rePosX, minY);
                        ctx.lineTo(length === x ? maxX : rePosX, maxY);
                    }
                    length = 0;
                    for (; length < y + 1; length++) {
                        rePosY = minY + posY * length;
                        ctx.moveTo(minX - width / 2, length === y ? maxY : rePosY);
                        ctx.lineTo(maxX + width / 2, length === y ? maxY : rePosY);
                    }
                    ctx.stroke();
                } else if (mapOffset) {
                    /* the minimap outline (type false, minimap grid off): a rectangle of the given
                     * line width. drawMapBorders is the world border (OVL-03: its guard against a
                     * map under 1000 units drew nothing on the ~200 px minimap). */
                    ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
                }
                ctx.font = type ? defaultSettings.sectorsFontWeight + " " + defaultSettings.sectorsFontSize + "px " + defaultSettings.sectorsFontFamily : defaultSettings.miniMapFontWeight + " " + ~~(0.4 * posY) + "px " + defaultSettings.miniMapFontFamily;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                length = 0;
                for (; length < y; length++) {
                    var ogarcopythelb = 0;
                    for (; ogarcopythelb < x; ogarcopythelb++) {
                        var application = String.fromCharCode(65 + length) + (ogarcopythelb + 1);
                        rePosX = ~~(minX + posX / 2 + ogarcopythelb * posX);
                        rePosY = ~~(minY + posY / 2 + length * posY);
                        ctx.fillText(application, rePosX, rePosY);
                    }
                }
            }
        },
        drawCommander(ctx) {
            if (LM.drawCommander) {
                var pickerAxes = ctx;
                var spawnX = isNaN(ogario.spawnX) ? 0 : ogario.spawnX;
                var spawnY = isNaN(ogario.spawnY) ? 0 : ogario.spawnY;
                if (!this._cmdrImg || this._cmdrImg._src !== defaultSettings.commanderImage) {
                    this._cmdrImg = new Image();
                    this._cmdrImg._src = defaultSettings.commanderImage;
                    this._cmdrImg.src = defaultSettings.commanderImage;
                }
                if (!this._cmdrImg1 || this._cmdrImg1._src !== defaultSettings.commanderImage1) {
                    this._cmdrImg1 = new Image();
                    this._cmdrImg1._src = defaultSettings.commanderImage1;
                    this._cmdrImg1.src = defaultSettings.commanderImage1;
                }
                if (!this._cmdrImg2 || this._cmdrImg2._src !== defaultSettings.commanderImage2) {
                    this._cmdrImg2 = new Image();
                    this._cmdrImg2._src = defaultSettings.commanderImage2;
                    this._cmdrImg2.src = defaultSettings.commanderImage2;
                }
                pickerAxes.save();
                pickerAxes.globalAlpha = LM.cAlpha;
                pickerAxes.translate(spawnX, spawnY);
                pickerAxes.rotate(LM.cAngle);
                if (this._cmdrImg.complete) pickerAxes.drawImage(this._cmdrImg, -LM.cRadius / 2, -LM.cRadius / 2, LM.cRadius, LM.cRadius);
                pickerAxes.restore();
                pickerAxes.save();
                pickerAxes.globalAlpha = LM.cAlpha;
                pickerAxes.translate(spawnX, spawnY);
                pickerAxes.rotate(LM.cAngle1);
                if (this._cmdrImg1.complete) pickerAxes.drawImage(this._cmdrImg1, -LM.cRadius / 2, -LM.cRadius / 2, LM.cRadius, LM.cRadius);
                pickerAxes.restore();
                pickerAxes.save();
                pickerAxes.globalAlpha = LM.cAlpha;
                pickerAxes.translate(spawnX, spawnY);
                pickerAxes.rotate(LM.cAngle2);
                if (this._cmdrImg2.complete) pickerAxes.drawImage(this._cmdrImg2, -LM.cRadius / 2, -LM.cRadius / 2, LM.cRadius, LM.cRadius);
                pickerAxes.restore();
                pickerAxes.globalAlpha = 1;
                this.updateCommander();
            }
        },
        drawCommander2(ctx) {
            if (LM.drawCommander2) {
                var pickerAxes = ctx;
                var targetX = (typeof window.targetingLeadX === "number" && !isNaN(window.targetingLeadX)) ? window.targetingLeadX : 0;
                var targetY = (typeof window.targetingLeadY === "number" && !isNaN(window.targetingLeadY)) ? window.targetingLeadY : 0;
                if (!this._cmdrImg3 || this._cmdrImg3._src !== defaultSettings.commanderImage3) {
                    this._cmdrImg3 = new Image();
                    this._cmdrImg3._src = defaultSettings.commanderImage3;
                    this._cmdrImg3.src = defaultSettings.commanderImage3;
                }
                if (!this._cmdrImg4 || this._cmdrImg4._src !== defaultSettings.commanderImage4) {
                    this._cmdrImg4 = new Image();
                    this._cmdrImg4._src = defaultSettings.commanderImage4;
                    this._cmdrImg4.src = defaultSettings.commanderImage4;
                }
                if (!this._cmdrImg5 || this._cmdrImg5._src !== defaultSettings.commanderImage5) {
                    this._cmdrImg5 = new Image();
                    this._cmdrImg5._src = defaultSettings.commanderImage5;
                    this._cmdrImg5.src = defaultSettings.commanderImage5;
                }
                pickerAxes.save();
                pickerAxes.globalAlpha = LM.cAlpha;
                pickerAxes.translate(targetX, targetY);
                pickerAxes.rotate(LM.cAngle);
                if (this._cmdrImg3.complete) pickerAxes.drawImage(this._cmdrImg3, -LM.cRadius / 2, -LM.cRadius / 2, LM.cRadius, LM.cRadius);
                pickerAxes.restore();
                pickerAxes.save();
                pickerAxes.globalAlpha = LM.cAlpha;
                pickerAxes.translate(targetX, targetY);
                pickerAxes.rotate(LM.cAngle1);
                if (this._cmdrImg4.complete) pickerAxes.drawImage(this._cmdrImg4, -LM.cRadius / 2, -LM.cRadius / 2, LM.cRadius, LM.cRadius);
                pickerAxes.restore();
                pickerAxes.save();
                pickerAxes.globalAlpha = LM.cAlpha;
                pickerAxes.translate(targetX, targetY);
                pickerAxes.rotate(LM.cAngle2);
                if (this._cmdrImg5.complete) pickerAxes.drawImage(this._cmdrImg5, -LM.cRadius / 2, -LM.cRadius / 2, LM.cRadius, LM.cRadius);
                pickerAxes.restore();
                pickerAxes.globalAlpha = 1;
                if (!LM.drawCommander) this.updateCommander();
            }
        },
        updateCommander() {
            LM.cRadius += 7 * (60 / drawRender.fps);
            LM.cAngle += .007 * (60 / drawRender.fps);
            LM.cAngle1 -= .006 * (60 / drawRender.fps);
            LM.cAngle2 += .003 * (60 / drawRender.fps);
            if (2025 <= LM.cRadius) {
                LM.cAlpha *= 1 - (1 * (60 / drawRender.fps) / 20);
                //LM.cAlpha *= .95;
            }
            if (0.05 >= LM.cAlpha) {
                this.resetCommander();
            }
        },
        resetCommander() {
            console.log('reset commander')
            LM.cRadius = 10; //LM.clientX
            LM.cAngle = 4;
            LM.cAngle1 = 0;
            LM.cAngle2 = 0;
            LM.cAlpha = 1;
            LM.drawCommander = false;
            LM.drawCommander2 = false;
            ogario.spawnX = 0;
            ogario.spawnY = 0;
        },
        /*
                drawMapBorders(t, e, i, s, o, a, n, r) {
                    e && (t.strokeStyle = n, t.lineWidth = r, t.beginPath(), t.moveTo(i, s), t.lineTo(o, s), t.lineTo(o, a), t.lineTo(i, a), t.closePath(), t.stroke());
                },
                */
        drawMapBorders(ctx, macros, text, x1, x0, y0, radius, canvas) {
            if (macros) {
                if (Math.abs(x0 - text) < 1000 || Math.abs(y0 - x1) < 1000) return;
                ctx.strokeStyle = radius || defaultSettings.bordersColor || "#FF0000";
                var baseLw = canvas || defaultSettings.bordersWidth || 20;
                ctx.lineWidth = Math.max(baseLw, 3 / Math.max(this.scale || 1, 0.001));

                if (LM && LM.isLegendWorld) {
                    /* Expanding Land: deformed circular map border.
                     * Subdivide into segments and pass each vertex through
                     * deformWorldPoint() so the border visibly breathes. */
                    var cx = (text + x0) / 2;
                    var cy = (x1 + y0) / 2;
                    var r = (x0 - text) / 2;

                    var _elDeformActive =
                        this.isLegendWorldMapDeformationVisible &&
                        this.isLegendWorldMapDeformationVisible();

                    if (_elDeformActive) {
                        var SEGS = 64;
                        var step = (Math.PI * 2) / SEGS;
                        var _dp = { x: 0, y: 0 };

                        ctx.beginPath();
                        for (var si = 0; si <= SEGS; si++) {
                            var ang = si * step;
                            var bx = cx + Math.cos(ang) * r;
                            var by = cy + Math.sin(ang) * r;
                            this.deformWorldPoint(bx, by, _dp);

                            if (si === 0) {
                                ctx.moveTo(_dp.x, _dp.y);
                            } else {
                                ctx.lineTo(_dp.x, _dp.y);
                            }
                        }
                        ctx.closePath();
                    } else {
                        ctx.beginPath();
                        ctx.arc(cx, cy, r, 0, 2 * Math.PI, false);
                    }
                } else {
                    /* Standard rectangular border with corner decorations */
                    ctx.beginPath();
                    ctx.moveTo(text + ctx.lineWidth, x1);
                    ctx.lineTo(x0 - ctx.lineWidth, x1);
                    ctx.moveTo(x0, x1);
                    ctx.lineTo(x0 + ctx.lineWidth, x1 - ctx.lineWidth);
                    ctx.moveTo(x0, x1 + ctx.lineWidth);
                    ctx.lineTo(x0, y0 - ctx.lineWidth);
                    ctx.moveTo(x0, y0);
                    ctx.lineTo(x0 + ctx.lineWidth, y0 + ctx.lineWidth);
                    ctx.moveTo(x0 - ctx.lineWidth, y0);
                    ctx.lineTo(text + ctx.lineWidth, y0);
                    ctx.moveTo(text, y0);
                    ctx.lineTo(text - ctx.lineWidth, y0 + ctx.lineWidth);
                    ctx.moveTo(text, y0 - ctx.lineWidth);
                    ctx.lineTo(text, x1 + ctx.lineWidth);
                    ctx.moveTo(text, x1);
                    ctx.lineTo(text - ctx.lineWidth, x1 - ctx.lineWidth);
                }

                var _pxBorder = /** @type {LmPixiCtx2D} */ ((ctx) as LmPixiCtx2D);
                if (defaultmapsettings.borderGlow) {
                    ctx.shadowBlur = defaultSettings.borderGlowSize || 15;
                    ctx.shadowColor = defaultSettings.borderGlowColor || ctx.strokeStyle;
                    if (typeof _pxBorder._lmBorderShadow === 'function' && !_pxBorder._lmBorderShadow(text, x1, x0, y0)) {
                        ctx.shadowBlur = 0;
                        if (this.ctx) return this.drawMapBorders(this.ctx, macros, text, x1, x0, y0, radius, canvas);
                        return;
                    }
                } else {
                    "skrrt";
                }
                if (!_pxBorder._lmBorderStroke || !_pxBorder._lmBorderStroke()) ctx.stroke();
            }
            if (defaultmapsettings.borderGlow) {
                ctx.shadowBlur = 0;
            } else {
                "skrrt";
            }
        },



        /* ── Expanding Land: WebGL zone overlay ── */
        drawWebGLZone() {
            var gl =
                this.gridGl;

            if (
                !gl ||
                !this.gridGlZoneProgram ||
                !this.gridGlZoneVAO
            ) {
                return;
            }

            var me =
                LM.mapEvent;

            if (
                !me ||
                !me.active
            ) {
                return;
            }

            var now =
                Date.now();

            /*
             * Compute transition progress [0..1]: in a replay on the
             * recording's clock (pause, speed and seek follow it).
             */
            var elapsed =
                LM._lmMapEventElapsed();

            var progress =
                me.transitionDuration > 0
                    ? Math.min(
                          1.0,
                          elapsed /
                              me.transitionDuration
                      )
                    : 1.0;

            /*
             * Previous half-size comes from the snapshot stored
             * when handleMapEvent() fired.
             */
            var prevHalfX =
                (
                    me.prevMaxX -
                    me.prevMinX
                ) /
                2.0;

            var prevHalfY =
                (
                    me.prevMaxY -
                    me.prevMinY
                ) /
                2.0;

            var prevHalf =
                Math.max(
                    prevHalfX,
                    prevHalfY,
                    1.0
                );

            /*
             * The shader measures a radius: the server's circle has
             * r = size / sqrt(pi) (equal area, mapscaler.c), as the
             * minimap draws it; prevHalf (border box half) is that radius.
             */
            var currHalf =
                me.targetSize > 0
                    ? me.targetSize / Math.sqrt(Math.PI)
                    : prevHalf;

            /*
             * viewScale and camera center for the full-screen
             * quad inverse transform.
             */
            var viewScale =
                this.scale || 1.0;

            var cameraX =
                this.camX || 0;

            var cameraY =
                this.camY || 0;

            /*
             * CSS pixels, like drawWebGLGridShader(): this.scale is world -> CSS px,
             * gridCanvas.width is the backing size (CSS px x devicePixelRatio).
             */
            var canvasW =
                Number(this.canvasWidth) > 0
                    ? Number(this.canvasWidth)
                    : (
                          this.canvas
                              ? this.canvas.width
                              : 1920
                      );

            var canvasH =
                Number(this.canvasHeight) > 0
                    ? Number(this.canvasHeight)
                    : (
                          this.canvas
                              ? this.canvas.height
                              : 1080
                      );

            var invScaleX =
                canvasW /
                (2.0 * viewScale);

            var invScaleY =
                canvasH /
                (2.0 * viewScale);

            /* the blend of every gridGl pass (straight-alpha fragments, premultiplied canvas), no depth test */
            this._lmGlPass(gl, this.gridGlZoneProgram, this.gridGlZoneVAO, 1, 0);
            gl.uniform2f(
                this.u_zone_viewCenter,
                cameraX,
                cameraY
            );

            gl.uniform2f(
                this.u_zone_invViewScale,
                invScaleX,
                invScaleY
            );

            gl.uniform2f(
                this.u_zone_zoneCenter,
                me.centerX || 0,
                me.centerY || 0
            );

            gl.uniform1f(
                this.u_zone_zonePrevHalf,
                prevHalf
            );

            gl.uniform1f(
                this.u_zone_zoneCurrHalf,
                currHalf
            );

            /*
             * Current visible map half-size — the actual
             * border the player sees right now.
             */
            var mapW =
                (LM.mapMaxX || 7071) -
                (LM.mapMinX || -7071);

            var mapH =
                (LM.mapMaxY || 7071) -
                (LM.mapMinY || -7071);

            var currentHalf =
                Math.max(
                    mapW,
                    mapH,
                    1.0
                ) / 2.0;

            gl.uniform1f(
                this.u_zone_zoneCurrentHalf,
                currentHalf
            );

            gl.uniform1f(
                this.u_zone_zonePhase,
                me.phase
            );

            gl.uniform1f(
                this.u_zone_zoneProgress,
                progress
            );

            gl.uniform1f(
                this.u_zone_time,
                now / 1000.0
            );

            gl.drawArrays(
                gl.TRIANGLE_STRIP,
                0,
                4
            );
        },
        /* ── Expanding Land: Warning/Danger zone overlay ── */
        /* drawLegendWorldZone — removed, zone is now WebGL-only via drawWebGLZone() */
        /*drawMapBorders(ctx, macros, text, x1, x0, y0, radius, canvas) {
                if (macros) {
                    ctx.strokeStyle = radius;
                    ctx.lineWidth = canvas;
                    ctx.beginPath();
                    ctx.moveTo(text, x1);
                    ctx.lineTo(x0, x1);
                    ctx.lineTo(x0, y0);
                    ctx.lineTo(text, y0);
            	
                    //ctx.lineTo(text, x1);
                    if (defaultmapsettings.borderGlow) {
                        ctx.shadowBlur = defaultSettings.borderGlowSize;
                        ctx.shadowColor = defaultSettings.borderGlowColor;
                    } else {
                        "skrrt";
                    }
                    ctx.closePath();
                    ctx.stroke();
                }
                if (defaultmapsettings.borderGlow) {
                    ctx.shadowBlur = 0;
                } else {
                    "skrrt";
                }
            },	*/
        drawVirusesRange(t, e, i) {
            if (!e || !e.length) return;
            var viewScale = this.scale || 1;
            var halfW = (this.canvasWidth / viewScale / 2) + 1800;
            var halfH = (this.canvasHeight / viewScale / 2) + 1800;
            var viewX = (this.camX != null) ? this.camX : (LM.viewX || 0);
            var viewY = (this.camY != null) ? this.camY : (LM.viewY || 0);
            var minX = viewX - halfW, maxX = viewX + halfW;
            var minY = viewY - halfH, maxY = viewY + halfH;
            t.beginPath();
            for (var s = 0; s < e.length; s++) {
                var v = e[s];
                if (v && !v.invisible) {
                    /* Cull from authoritative coordinates */
                    var rawX = v.x, rawY = v.y;
                    if (rawX < minX || rawX > maxX || rawY < minY || rawY > maxY) continue;

                    /* When jelly is ON this returns rawX/rawY unchanged */
                    var renderPoint = this.getLegendWorldAttachedRenderPoint(
                        rawX, rawY, this._elMapPointA
                    );
                    var radius = v.size + 820;
                    t.moveTo(renderPoint.x + radius, renderPoint.y);
                    t.arc(renderPoint.x, renderPoint.y, radius, 0, this.pi2, false);
                }
            }
            t.fillStyle = defaultSettings.virusColor;
            t.globalAlpha = 0.1;
            t.fill();
            t.globalAlpha = 1;
            if (i) e = [];
        },
        calMinMax() {
            var food = LM.food;
            if (!food || !food.length) {
                /* no food (disconnect, server switch, ClearAll): no server view to show, not the last one */
                LM.srvViewMinX = LM.srvViewMinY = LM.srvViewMaxX = LM.srvViewMaxY = NaN;
                return;
            }
            var tempX = legendmod.viewXTrue;
            var tempY = legendmod.viewYTrue;
            /*
             * Start from the camera rectangle computed earlier this frame and
             * only GROW it with the food box. Replacing it with the food box made
             * cell.isInView() false for on-screen cells, so their jelly perimeter
             * stopped updating while Canvas2D still filled the body from it: the
             * cell colour froze in place while skin and name moved on.
             */
            /* the food box alone first: it is the area the server sends, i.e. the server's view of the
             * player, which the "show viewports" button draws (LM.srvViewMin/Max). The camera box is grown
             * by it afterwards, as before. */
            var foodOffset = 10 + defaultSettings.foodSize;
            /* the pellets' own box is kept between frames (_lmFoodBox: grown as pellets come, made
             * again when one on its edge goes); the camera point is added each frame */
            /* without mb-food-dedup.js: a box of this frame only (ok false: filled below) */
            var B = typeof _lmFoodBox !== 'undefined' ? _lmFoodBox : /** @type {typeof _lmFoodBox} */ (({ ok: false }) as typeof _lmFoodBox);
            var fresh = !B.ok || B.arr !== food || B.len !== food.length;
            var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            var len = fresh ? food.length : 0;

            var i = 0, len4 = len & ~3;
            for (; i < len4; i += 4) {
                var f0 = food[i], f1 = food[i + 1], f2 = food[i + 2], f3 = food[i + 3];
                if (!f0 || !f1 || !f2 || !f3) continue;
                if (!f0.spectator) {
                    var x0 = f0.x, y0 = f0.y;
                    if (x0 < minX) minX = x0; if (x0 > maxX) maxX = x0;
                    if (y0 < minY) minY = y0; if (y0 > maxY) maxY = y0;
                }
                if (!f1.spectator) {
                    var x1 = f1.x, y1 = f1.y;
                    if (x1 < minX) minX = x1; if (x1 > maxX) maxX = x1;
                    if (y1 < minY) minY = y1; if (y1 > maxY) maxY = y1;
                }
                if (!f2.spectator) {
                    var x2 = f2.x, y2 = f2.y;
                    if (x2 < minX) minX = x2; if (x2 > maxX) maxX = x2;
                    if (y2 < minY) minY = y2; if (y2 > maxY) maxY = y2;
                }
                if (!f3.spectator) {
                    var x3 = f3.x, y3 = f3.y;
                    if (x3 < minX) minX = x3; if (x3 > maxX) maxX = x3;
                    if (y3 < minY) minY = y3; if (y3 > maxY) maxY = y3;
                }
            }
            for (; i < len; i++) {
                var f = food[i];
                if (!f) continue;
                if (!f.spectator) {
                    var x = f.x, y = f.y;
                    if (x < minX) minX = x; if (x > maxX) maxX = x;
                    if (y < minY) minY = y; if (y > maxY) maxY = y;
                }
            }
            if (fresh) {
                B.x0 = minX; B.x1 = maxX;
                B.y0 = minY; B.y1 = maxY;
                B.arr = food;
                B.len = food.length;
                B.ok = true;
            }
            minX = B.x0 < tempX ? B.x0 : tempX; maxX = B.x1 > tempX ? B.x1 : tempX;
            minY = B.y0 < tempY ? B.y0 : tempY; maxY = B.y1 > tempY ? B.y1 : tempY;
            /* own names: LM.viewMin/Max hold the server's map border (opcode 64), which the visibility
             * restore and the beacon re-apply; writing the food box there shrank the map (3.614-3.627) */
            /* padded by the food radius on both sides (only the min side was, so the box sat
             * a radius too far up and left) */
            minX -= foodOffset; minY -= foodOffset; maxX += foodOffset; maxY += foodOffset;
            LM.srvViewMinX = minX; LM.srvViewMaxX = maxX;
            LM.srvViewMinY = minY; LM.srvViewMaxY = maxY;
            var c0 = LM.camMinX, c1 = LM.camMinY, c2 = LM.camMaxX, c3 = LM.camMaxY;
            if (!(Number.isFinite(c0) && Number.isFinite(c1) && Number.isFinite(c2) && Number.isFinite(c3))) {
                LM.camMinX = minX; LM.camMaxX = maxX;
                LM.camMinY = minY; LM.camMaxY = maxY;
                return;
            }
            /* The camera box is grown only by a server view that overlaps it: the main player's
             * and each living multibox unit's (the cells just off screen that the server already
             * sends keep their jelly). With the camera on a unit far from the main player, the
             * box of both took in every cell between them (Canvas2D pass, jelly isInView). */
            var g0 = c0, g1 = c1, g2 = c2, g3 = c3;
            if (minX < c2 && maxX > c0 && minY < c3 && maxY > c1) {
                g0 = Math.min(g0, minX); g1 = Math.min(g1, minY); g2 = Math.max(g2, maxX); g3 = Math.max(g3, maxY);
            }
            var sps = window.spects;
            for (var s = 0; sps && s < sps.length; s++) {
                var sp = sps[s];
                if (!sp || sp.player !== true || sp.active !== true || typeof sp._lmServerViewDisplay !== 'function') continue;
                var r = sp._lmServerViewDisplay(this._lmUnitViewBox || (this._lmUnitViewBox = [0, 0, 0, 0]));
                if (!r || !(r[0] < c2 && r[2] > c0 && r[1] < c3 && r[3] > c1)) continue;
                g0 = Math.min(g0, r[0]); g1 = Math.min(g1, r[1]); g2 = Math.max(g2, r[2]); g3 = Math.max(g3, r[3]);
            }
            LM.camMinX = g0; LM.camMaxX = g2;
            LM.camMinY = g1; LM.camMaxY = g3;
        },
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawFood(this: DrawRender2D) {
            /* gridGl cleared this frame by the grid pass, and nothing under the food on the canvas
             * layer yet: the food may go on gridGl (below the canvas layer, as Expanding Land's).
             * gridGl not cleared after a frame with GPU food: cleared here (no pellets left there). */
            var _lmGlClear = this._lmGridGlClear, _lmUnder = this._lmFoodUnder;
            if (!_lmGlClear && this._lmFoodGpuLast) this.clearWebGLGrid();
            this._lmGridGlClear = this._lmFoodUnder = this._lmFoodGpuLast = false;

            if (
                !LM.showFood
            ) {
                return;
            }

            if (
                defaultmapsettings
                    .autoHideFoodOnZoom &&
                this.scale <
                    0.2
            ) {
                return;
            }

            if (
                defaultmapsettings
                    .autoHideFood &&
                !LM.foodIsHidden &&
                LM.playerMass >
                    1000
            ) {
                LM.showFood =
                    false;

                LM.foodIsHidden =
                    true;
                LM._lmFoodAutoHid = true;

                return;
            }


            /*
             * ============================================================
             * EXPANDING LAND — GPU TERRAIN-ATTACHED FOOD
             * ============================================================
             *
             * IMPORTANT:
             *
             * Do NOT use the normal main WebGL cell canvas here.
             *
             * The normal glCanvas is above Canvas fallback cells.
             *
             * The Expanding Land implementation instead uses gridGl,
             * physically BELOW both cell backends.
             *
             * Therefore:
             *
             *      food
             *          ↓
             *      gridCanvas / WebGL2
             *          ↓
             *      Canvas cells OR WebGL cells
             *
             * preserves correct compositing.
             */
            /* One list for both food passes: LM.food, or while multibox / Full Map
             * connections have food, one entry per pellet of every connection
             * (lmFoodDrawList). Their pellets used to be drawn a second time as
             * cells (LM.cells, Canvas2D only), once per connection that saw them. */
            var _lmDrawFood =
                typeof lmFoodDrawList === 'function' ? lmFoodDrawList() : LM.food;

            var _elDeformedFood =
                !!(
                    this.isLegendWorldMapDeformationVisible &&
                    this.isLegendWorldMapDeformationVisible()
                );

            if (
                _elDeformedFood &&
                typeof this
                    .drawLegendWorldMapFoodWebGL ===
                    'function'
            ) {
                try {
                    if (
                        this
                            .drawLegendWorldMapFoodWebGL(
                                _lmDrawFood
                            )
                    ) {
                        return;
                    }
                }
                catch (
                    elFoodWebGLError
                ) {
                    console.error(
                        '[Expanding Land WebGL Food] Falling back to Canvas:',
                        elFoodWebGLError
                    );
                }
            }


            /* every other server: the same food on gridGl where it can be (drawFoodWebGL), else Canvas */
            if (!_elDeformedFood && _lmGlClear && !_lmUnder && this._lmFoodGpuOk()) {
                var _lmGpuFood = false;
                try {
                    _lmGpuFood = this.drawFoodWebGL(_lmDrawFood);
                } catch (lmFoodGpuError) {
                    console.error('[WebGL Food] Falling back to Canvas:', lmFoodGpuError);
                    _lmGpuFood = false;
                }
                if (_lmGpuFood) {
                    this._lmFoodGpuLast = true;
                    var _lmDoGpu = typeof lmFoodDrawOnlyList === 'function' ? lmFoodDrawOnlyList() : null;
                    if (_lmDoGpu) {
                        var _lmDoOk = false;
                        try {
                            _lmDoOk = this.drawFoodWebGL(_lmDoGpu);
                        } catch (lmFoodGpuError2) {
                            _lmDoOk = false;
                        }
                        if (!_lmDoOk) this.drawCachedFood(this.ctx, _lmDoGpu, this.scale);
                    }
                    return;
                }
            }

            /*
             * ============================================================
             * ALL OTHER SERVERS / EMERGENCY FALLBACK
             * ============================================================
             *
             * Preserve the existing Canvas implementation exactly.
             *
             * drawCachedFood() already knows how to deform Expanding Land
             * coordinates, so even a WebGL context failure does not remove
             * functionality.
             */
            this.drawCachedFood(
                this.ctx,
                _lmDrawFood,
                this.scale
            );
            /* the pellets only a steered unit not verified yet sees (lmFoodDrawOnlyList; none on
             * Expanding Land, where every connection feeds) */
            var _lmDoFood = typeof lmFoodDrawOnlyList === 'function' ? lmFoodDrawOnlyList() : null;
            if (_lmDoFood) this.drawCachedFood(this.ctx, _lmDoFood, this.scale);
        },
        drawCachedFood(ctx, food, scale, reset) {
            if (!food || !food.length) {
                return;
            }
            ctx.save();

            var minX, maxX, minY, maxY;
            /* the screen, with Full Map too (it culled by the map border: every cell and pellet of
             * the whole map went through the renderer every frame, all but the screen unseen) */
            var viewScale = scale || this.scale || 1;
            /* drawRender has no viewX/viewY (NaN bounds culled nothing):
             * use the camera, as drawVirusesRange does. Extra margin while
             * the EL deformation can shift food (up to ~700 units). */
            var cullPad = 200 + ((this.isLegendWorldMapDeformationVisible &&
                this.isLegendWorldMapDeformationVisible()) ? 1000 : 0);
            var halfW = (this.canvasWidth / viewScale / 2) + cullPad;
            var halfH = (this.canvasHeight / viewScale / 2) + cullPad;
            var cullX = (this.camX != null) ? this.camX : (LM.viewX || 0);
            var cullY = (this.camY != null) ? this.camY : (LM.viewY || 0);
            minX = cullX - halfW; maxX = cullX + halfW;
            minY = cullY - halfH; maxY = cullY + halfH;
            /* The Full Map food list holds every pellet of the map (~10000): its entries (same
             * slots, a few small fields) are culled first, and only the pellets near the screen are
             * read as cells (large objects: reading each one every frame cost ~2 ms). An entry is
             * at most LM_FOOD_TOL from its pellet; 100 more for the pellet still gliding. */
            var _fEnts = (typeof _lmFood !== 'undefined' && food === _lmFood.list) ? _lmFood.ents : null;
            var _fePad = _fEnts ? LM_FOOD_TOL + 100 : 0;
            var _feMinX = minX - _fePad, _feMaxX = maxX + _fePad, _feMinY = minY - _fePad, _feMaxY = maxY + _fePad;
            var twoPi = Math.PI * 2;
            var defaultFoodColor = defaultSettings.foodColor || "#FF0000";

            /* Expanding Land: deform food render positions */
            var _foodDeform =
                this.isLegendWorldMapDeformationVisible &&
                this.isLegendWorldMapDeformationVisible();
            /* (read only under _foodDeform, which makes it) */
            var _foodDP = /** @type {LmElMapPoint} */ ((_foodDeform ? { x: 0, y: 0 } : null) as LmElMapPoint);

            if (!defaultmapsettings.rainbowFood) {
                var foodRad = ((food[0] && food[0].size) ? food[0].size : 10) + defaultSettings.foodSize;
                ctx.lineCap = 'round';
                ctx.lineWidth = foodRad * 2;
                ctx.strokeStyle = defaultFoodColor;
                ctx.beginPath();
                for (var length = 0; length < food.length; length++) {
                    if (_fEnts) {
                        /** @type {LmFoodEntry | undefined} */
                        var _fe: LmFoodEntry | undefined = _fEnts[length];
                        if (_fe && (_fe.x < _feMinX || _fe.x > _feMaxX || _fe.y < _feMinY || _fe.y > _feMaxY)) continue;
                    }
                    var f = food[length];
                    if (!f || f.invisible) continue;
                    if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;

                    var _fx = f.x, _fy = f.y;
                    if (_foodDeform) {
                        this.deformWorldPoint(_fx, _fy, _foodDP);
                        _fx = _foodDP.x;
                        _fy = _foodDP.y;
                    }
                    ctx.moveTo(_fx, _fy);
                    ctx.lineTo(_fx, _fy);
                }
                ctx.stroke();
            } else {
                /* Reuse persistent batch object — arrays are cleared with .length=0 after each draw */
                var batches = this._rainbowBatches || (this._rainbowBatches = {});
                /* Iterate only the colours used this frame (the map keeps every colour ever
                 * seen), and drop the map when it grows large. */
                var batchKeys = this._rainbowUsed || (this._rainbowUsed = []);
                batchKeys.length = 0;
                if (this._rainbowBatchCount > 512) {
                    batches = this._rainbowBatches = {};
                    this._rainbowBatchCount = 0;
                }
                for (var length = 0; length < food.length; length++) {
                    if (_fEnts) {
                        /** @type {LmFoodEntry | undefined} */
                        var _fe: LmFoodEntry | undefined = _fEnts[length];
                        if (_fe && (_fe.x < _feMinX || _fe.x > _feMaxX || _fe.y < _feMinY || _fe.y > _feMaxY)) continue;
                    }
                    var f = food[length];
                    if (!f || f.invisible) continue;
                    if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;

                    /* the Full Map list: the pellet's colour, the same whichever copy is drawn */
                    var color = (_fEnts && _fe && _fe.color) || f.color || defaultFoodColor;
                    if (!batches[color]) {
                        batches[color] = [];
                        this._rainbowBatchCount = (this._rainbowBatchCount || 0) + 1;
                    }
                    if (batches[color].length === 0) batchKeys.push(color);
                    batches[color].push(f);
                }
                for (var ki = 0; ki < batchKeys.length; ki++) {
                    var col = batchKeys[ki];
                    var batch = batches[col];
                    ctx.fillStyle = col;
                    ctx.beginPath();
                    for (var b = 0; b < batch.length; b++) {
                        var item = batch[b];
                        var r = (item.size || 10) + defaultSettings.foodSize;
                        var _ix = item.x, _iy = item.y;
                        if (_foodDeform) {
                            this.deformWorldPoint(_ix, _iy, _foodDP);
                            _ix = _foodDP.x;
                            _iy = _foodDP.y;
                        }
                        ctx.moveTo(_ix + r, _iy);
                        ctx.arc(_ix, _iy, r, 0, twoPi, false);
                    }
                    ctx.fill();
                    batch.length = 0; /* reuse array next frame */
                }
            }

            ctx.restore();
            if (reset) {
                food.length = 0;
            }
        },
        drawCircle(ctx, x, y, radius, color) {
            //if (!LM.integrity) ctx.lineWidth = radius * 2;
            ctx.fillStyle = color;
            //ctx.lineCap = 'round';
            ctx.beginPath();
            //ctx.moveTo(x, y); -----!!!
            //ctx.lineTo(x, y);
            ctx.arc(x, y, radius, 0, 6.283185307179586);
            //ctx.strokeStyle = color;
            ctx.fill();
            //ctx.stroke();
        },
        drawCircle2(ctx, x, y, radius, color) {
            if (!LM.integrity) ctx.lineWidth = radius * 2;
            //ctx.lineCap = 'round';
            //ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, y);
            //ctx.strokeStyle = color;
            //ctx.stroke();
        },
        /*drawCachedFood(t, e, i, s) {
            if (e.length) {
                if (defaultmapsettings.optimizedFood && this.pellet)
                    for (var o = 0; o < e.length; o++) {
                        var a = e[o].x - 10 - defaultSettings.foodSize,
                            n = e[o].y - 10 - defaultSettings.foodSize;
                        t.drawImage(this.pellet, a, n);
                    } else {
                        t.beginPath();
                        for (o = 0; o < e.length; o++) {
                            a = e[o].x, n = e[o].y;
                            if (t.moveTo(a, n), i < 0.16) {
                                var r = e[o].size + defaultSettings.foodSize;
                                t.rect(a - r, n - r, 2 * r, 2 * r);
                            } else t.arc(a, n, e[o].size + defaultSettings.foodSize, 0, this.pi2, false);
                        }
                        t.fillStyle = defaultSettings.foodColor, t.globalAlpha = 1, t.fill();
                    }
                s && (e = []);
            }
        },*/
        /* a one-cell list for the ring and line batches, kept between calls: they read it
         * at once and keep no reference (it made a new array per ring per frame) */
        _lmOneCell(cell) {
            var a = this._lmOneCellList || (this._lmOneCellList = [null]);
            a[0] = cell;
            return a;
        },
        drawSplitRange(
            ctx,
            biggestCell,
            players,
            currentBiggestCell,
            reset
        ) {
            /*
             * WEBGL ONLY.
             *
             * Enemy BSTE:
             *     enemy.size + 760
             *
             * Own split range:
             *     selected.size + 760
             *
             * (offset and multiplier: lmPhysicsRules, runtime-globals.js)
             */
            var rules = lmPhysicsRules;

            if (
                biggestCell &&
                biggestCell.length
            ) {
                this.drawWebGLRingsBatch(
                    biggestCell,
                    rules.SPLIT_DISTANCE,
                    defaultSettings.enemyBSTEColor,
                    0.8,
                    rules.SINGLE_SPLIT_MULT,
                    8
                );
            }

            /*
             * Do NOT trust playerCells array ordering.
             */
            var selected =
                pickPlayerCellBySize(
                    players,
                    !!currentBiggestCell
                );

            if (selected) {
                var splitAlpha =
                    defaultSettings.darkTheme
                        ? 0.7
                        : 0.35;

                this.drawWebGLRingsBatch(
                    this._lmOneCell(selected),
                    rules.SPLIT_DISTANCE,
                    defaultSettings.splitRangeColor,
                    splitAlpha,
                    rules.SINGLE_SPLIT_MULT,
                    6
                );
            }

            if (
                reset &&
                biggestCell
            ) {
                biggestCell.length =
                    0;
            }
        },

        drawDoubleSplitRange(
            ctx,
            biggestCell,
            players,
            currentBiggestCell,
            reset
        ) {
            /*
             * WEBGL ONLY.
             *
             * Quick double split:
             *
             *     2 * size + 760
             *
             * (offsets and multipliers: lmPhysicsRules, runtime-globals.js)
             */
            var rules = lmPhysicsRules;
            if (
                biggestCell &&
                biggestCell.length &&
                defaultmapsettings.qdsplitRange
            ) {
                this.drawWebGLRingsBatch(
                    biggestCell,
                    rules.SPLIT_DISTANCE,
                    defaultSettings.enemyBSTEDColor,
                    0.8,
                    rules.QUICK_DOUBLE_SPLIT_MULT,
                    8
                );
            }

            /*
             * Slow double split:
             *
             *     1.5 * size + 1520
             *
             * Old implementation:
             *
             *     1.5 * size + 2 * 760
             */
            if (
                biggestCell &&
                biggestCell.length &&
                defaultmapsettings.sdsplitRange
            ) {
                this.drawWebGLDashedRingsBatch(
                    biggestCell,
                    rules.TWO_SPLIT_DISTANCE,
                    defaultSettings.enemyBSTEDColor,
                    0.8,
                    rules.SLOW_DOUBLE_SPLIT_MULT,
                    8
                );
            }

            var selected =
                pickPlayerCellBySize(
                    players,
                    !!currentBiggestCell
                );

            /*
             * Preserve original >= 400 requirement.
             */
            if (
                selected &&
                selected.size >= 400 &&
                defaultmapsettings.qdsplitRange
            ) {
                var doubleSplitAlpha =
                    defaultSettings.darkTheme
                        ? 0.7
                        : 0.35;

                this.drawWebGLRingsBatch(
                    this._lmOneCell(selected),
                    rules.SPLIT_DISTANCE,
                    defaultSettings.splitRangeColor,
                    doubleSplitAlpha,
                    rules.QUICK_DOUBLE_SPLIT_MULT,
                    6
                );
            }

            if (
                reset &&
                biggestCell
            ) {
                biggestCell.length =
                    0;
            }
        },
        drawBOppRings(
            ctx,
            scale,
            ip,
            biggerSte,
            biggetCell,
            smallerCell,
            smallSte,
            ap,
            ss,
            reset
        ) {
            const width =
                14 +
                2 / scale;

            /* (ctx, players, scale, width, alpha, stroke): the bubbles are drawn at alpha 0.75 */
            /*
             * Canvas2D, as drawHelpers and drawBubbleCircles describe: on
             * the GL cell layer the bubbles
             * were wiped whenever the cell batch aborted (gl.clear) and were
             * drawn above the cells whenever Canvas2D owned the cells.
             */
            this.drawBubbleCircles(
                ctx,
                ip,
                scale,
                width,
                0.75,
                defaultSettings.enemyBSTEDColor
            );

            this.drawBubbleCircles(
                ctx,
                biggerSte,
                scale,
                width,
                0.75,
                defaultSettings.enemyBSTEColor
            );

            this.drawBubbleCircles(
                ctx,
                biggetCell,
                scale,
                width,
                0.75,
                defaultSettings.enemyBColor
            );

            this.drawBubbleCircles(
                ctx,
                ss,
                scale,
                width,
                0.75,
                defaultSettings.splitRangeColor
            );

            this.drawBubbleCircles(
                ctx,
                smallerCell,
                scale,
                width,
                0.75,
                defaultSettings.enemySColor
            );

            this.drawBubbleCircles(
                ctx,
                smallSte,
                scale,
                width,
                0.75,
                defaultSettings.enemySSTEColor
            );

            this.drawBubbleCircles(
                ctx,
                ap,
                scale,
                width,
                0.75,
                defaultSettings.enemySSTEDColor
            );

            if (reset) {
                biggerSte = [];
                biggetCell = [];
                smallerCell = [];
                smallSte = [];
                ip = [];
                ap = [];
                ss = [];
            }
        },
        //Sonia (entire function update)
        drawOppRings(
            ctx,
            scale,
            ip,
            biggerSte,
            biggetCell,
            smallerCell,
            smallSte,
            ap,
            reset
        ) {
            var width =
                14 +
                2 / scale;

            var alpha =
                12 +
                1 / scale;

            /*
             * WebGL path: opponent rings are drawn before the cell
             * batch (drawHelpers → drawWebGLCellBatch). The GPU depth
             * buffer ensures cells always cover the ring indicators.
             * Urgent: an approaching player's ring is stronger (_lmThreatAlpha).
             */
            this.drawCircles(
                ctx,
                ip,
                width,
                alpha,
                0.75,
                defaultSettings.enemyBSTEDColor,
                false,
                true
            );

            this.drawCircles(
                ctx,
                biggerSte,
                width,
                alpha,
                0.75,
                defaultSettings.enemyBSTEColor,
                false,
                true
            );

            this.drawCircles(
                ctx,
                biggetCell,
                width,
                alpha,
                0.75,
                defaultSettings.enemyBColor,
                false,
                true
            );

            this.drawCircles(
                ctx,
                smallerCell,
                width,
                alpha,
                0.75,
                defaultSettings.enemySColor,
                false,
                true
            );

            this.drawCircles(
                ctx,
                smallSte,
                width,
                alpha,
                0.75,
                defaultSettings.enemySSTEColor,
                false,
                true
            );

            this.drawCircles(
                ctx,
                ap,
                width,
                alpha,
                0.75,
                defaultSettings.enemySSTEDColor,
                false,
                true
            );

            if (reset) {
                biggerSte = [];
                biggetCell = [];
                smallerCell = [];
                smallSte = [];
                ip = [];
                ap = [];
            }
        },
        drawBCursorTracking(ctx, players, cursorX, cursorY) {
            if (!players || !players.length) return;
            var alpha = defaultSettings.darkTheme ? 0.75 : 0.35;
            var color = defaultSettings.cursorTrackingColor;
            /* WebGL2 fast path for cursor-tracking bubbles */
            if (!this._lmGlOff() && this.drawWebGLBubbleBatchCursor(players, cursorX, cursorY, color, alpha)) {
                return;
            }
            for (let length = 0; length < players.length; length++) {
                let t = players[length];
                if (!t) continue;
                this._lmDrawGradBubble(ctx, t, Math.atan2(cursorY - t.y, cursorX - t.x) + Math.PI / 2, color, alpha);
            }
        },
        /* Canvas2D gradient bubble on the cell edge (radius size/3), rad turns it from straight up:
         * the cursor bubble and the opponent bubbles differ only in the angle and the colour */
        _lmDrawGradBubble(ctx, t, rad, color, alpha) {
            /* a string that is no colour: no bubble (addColorStop would throw and end the frame) */
            var clear = this._lmClearStop(color);
            if (!clear) return;
            var r = t.size / 3;
            /* EXPANDING LAND: on the cell as map events draw it, as drawFBTracking */
            var p = this.getLegendWorldAttachedRenderPoint(t.x, t.y, this._elMapPointA);
            ctx.save();
            try {
                ctx.translate(p.x, p.y);
                ctx.rotate(rad);
                var grad = ctx.createLinearGradient(0, -t.size, 0, r * 2 - t.size);
                grad.addColorStop(0, color);
                grad.addColorStop(1, clear);
                ctx.fillStyle = grad;
                ctx.globalAlpha = alpha;
                ctx.beginPath();
                ctx.arc(0, -(t.size - r), r, 0, 6.283185307179586, false);
                ctx.fill();
            } finally {
                ctx.restore();
            }
        },
        /* The transparent end of a gradient that fades colour c out: 'rgba(r,g,b,0)' of every colour
         * the Theme tab accepts (#rgb, #rrggbbaa, rgb()/rgba(), names; lmColorInt). c + "00" is no
         * colour for most of them ('#f0f00', 'red00') and made addColorStop throw inside ctx.save().
         * null: c is no colour. Cached per string. */
        /** @param {unknown} c @returns {string | null} */
        _lmClearStop(c: unknown): string | null {
            var cache = this._lmClearStops || (this._lmClearStops = new Map());
            var v = cache.get(c);
            if (v !== undefined) return v;
            var n = lmColorInt(c);
            v = n < 0 ? null : 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',0)';
            if (cache.size > 64) cache.clear();
            cache.set(c, v);
            return v;
        },
        drawCircles(
            ctx,
            players,
            scale,
            width,
            alpha,
            stroke,
            forceCanvas2D,
            urgent
        ) {
            /*
             * WEBGL ONLY.
             *
             * Historical argument meaning:
             *
             * scale  = extra radius
             * width  = ring line width
             * alpha  = opacity
             * stroke = color
             * urgent = each ring's alpha from its record (the opponent rings, _lmThreatAlpha)
             *
             * forceCanvas2D is deliberately ignored.
             */

            if (
                !players ||
                !players.length
            ) {
                return false;
            }

            return this.drawWebGLRingsBatch(
                players,
                scale,
                stroke,
                alpha,
                1.0,
                width,
                urgent
            );
        },
        drawBubbleCircles(
            ctx,
            players,
            scale,
            width,
            alpha,
            stroke
        ) { //Yahnych
            /*
             * Canvas2D only: every cell and virus must cover the opponent
             * bubbles, and the GL layer is above this canvas.
             */
            /* a list not built (null) draws nothing: it threw and aborted the scene frame */
            if (!players) return;
            if (players.length) this._lmFoodUnder = true;
            for (let length = 0; length < players.length; length++) {
                let t = players[length];
                if (!t) continue;
                /* toward where the cell moves; an approaching player's bubble stronger, as its ring */
                this._lmDrawGradBubble(ctx, t, Math.atan2(t.targetX - t.x, t.y - t.targetY), stroke, this._lmThreatAlpha(t, alpha));
            }
        },
        //Sonia (added entire function)
        draw2Circles(
            ctx,
            players,
            scale,
            width,
            alpha,
            color
        ) {
            /*
             * WEBGL-ONLY compatibility wrapper: the double split rings around
             * the caller's split distance (scale), the multipliers of
             * lmPhysicsRules.
             */

            if (
                !players ||
                !players.length
            ) {
                return false;
            }

            var ok =
                true;

            if (
                defaultmapsettings.qdsplitRange
            ) {
                ok =
                    this.drawWebGLRingsBatch(
                        players,
                        scale,
                        color,
                        alpha,
                        lmPhysicsRules.QUICK_DOUBLE_SPLIT_MULT,
                        width
                    ) &&
                    ok;
            }

            if (
                defaultmapsettings.sdsplitRange
            ) {
                ok =
                    this.drawWebGLDashedRingsBatch(
                        players,
                        2 * scale,
                        color,
                        alpha,
                        lmPhysicsRules.SLOW_DOUBLE_SPLIT_MULT,
                        2 * width
                    ) &&
                    ok;
            }

            return ok;
        },
        drawDashedCircle(ctx, x, y, radius, times, width, color) {
            ctx.lineWidth = width;
            ctx.strokeStyle = color;
            ctx.setLineDash([15, 15]);
            ctx.beginPath();
            ctx.arc(x, y, radius - width / 2, 0, this.pi2, false);
            ctx.stroke();
            ctx.setLineDash([]);
        },
        /* Shared image selection for the ordinary painter and removed-fade preflight. */
        _lmTeammatesIndImage() {
            if (!this.indicator) return null;
            return defaultSettings.indicators === 'normal' ? this.indicator :
                defaultSettings.indicators === 'heart' ? this.heartIndicator :
                    defaultSettings.indicators === 'smile' ? this.smileIndicator : null;
        },
        drawTeammatesInd(ctx, x, y, size, cell) {
            if (!this.indicator) return;
            var mode = defaultSettings.indicators, img = this._lmTeammatesIndImage();
            /* Keep exactly the original placement in world units, irrespective of zoom. */
            if (mode === 'normal') { x -= 45; y -= size + 90; }
            else if (mode === 'heart') { x -= 25; y -= size + 90; }
            else if (mode === 'smile') { x -= 55; y -= size + 150; }
            else return;
            var px = ctx as LmPixiCtx2D;
            if (img && cell && cell.removed && px._lmRemovedPictureDraw &&
                px._lmRemovedPictureDraw(cell, img, x, y, img.naturalWidth || img.width,
                    img.naturalHeight || img.height, 'mark')) return;
            /* The existing drawImage path also retains its original missing-resource behaviour. */
            ctx.drawImage(img as HTMLImageElement, x, y);
        },
        drawPieChart() {
            /* also at most 40% of the height: a phone in landscape had the pie over the zoom buttons */
            var mincanvasWidth = Math.min(200, 0.3 * this.canvasWidth, 0.4 * (this.canvasHeight || 600)) / 200;
            /* AP-16: agar.io's own team colours (opcode 50 7-byte records, R G B) when they belong to
             * this pie; otherwise (4-byte records of private servers, a replay copy) the legacy ones */
            var rgb = LM.pieChartRgb && LM._lmPieRgbOf === LM.pieChart && LM.pieChartRgb.length === LM.pieChart.length ? LM.pieChartRgb : null;
            /* OVL-06: the Agar2 Teams frame calls this every frame, and setting the canvas size
             * reallocates and clears it: drawn again only when the shares (a new list per opcode 50),
             * their colours or the size changed, or the canvas is empty */
            if (this.pieChart && this.pieChart.width > 0 && this._lmPieDrawn === LM.pieChart && this._lmPieDrawnRgb === rgb && this._lmPieDrawnScale === mincanvasWidth) return;
            this.pieChart || (this.pieChart = document.createElement('canvas'));
            var ctx = /** @type {CanvasRenderingContext2D} */ ((this.pieChart.getContext('2d')) as CanvasRenderingContext2D); /* a 2d canvas (made here) */
            if (!ctx) {
                this._lmPieDrawn = null;
                this._lmPieDrawnRgb = null;
                this._lmPieDrawnScale = 0;
                return;
            }
            this._lmPieDrawn = null;
            this._lmPieDrawnRgb = null;
            this._lmPieDrawnScale = 0;
            this.pieChart.width = 200 * mincanvasWidth;
            this.pieChart.height = 240 * mincanvasWidth;
            ctx.scale(mincanvasWidth, mincanvasWidth);
            for (var colors = ['#333333', '#FF3333', '#33FF33', '#3333FF'], time = 0, length = 0; length < LM.pieChart.length; length++) {
                var currentPie = time + LM.pieChart[length] * this.pi2;
                ctx.fillStyle = rgb ? rgb[length] : colors[(length % 3) + 1]; /* legacy: red, green, blue (repeated past 3 teams) */
                ctx.beginPath();
                ctx.moveTo(100, 140);
                ctx.arc(100, 140, 80, time, currentPie, false);
                ctx.fill();
                time = currentPie;
            }
            this._lmPieDrawn = LM.pieChart;
            this._lmPieDrawnRgb = rgb;
            this._lmPieDrawnScale = mincanvasWidth;
            this.pieChart._lmDrawn = (this.pieChart._lmDrawn || 0) + 1;
        },
        drawBattleArea(ctx) {
            if (LM.battleRoyale.state) {
                this.drawDangerArea(ctx, LM.battleRoyale.x, LM.battleRoyale.y, LM.battleRoyale.radius, LM.mapMinX, LM.mapMinY, LM.mapMaxX - LM.mapMinX, LM.mapMaxY - LM.mapMinY, defaultSettings.dangerAreaColor, 0.25);
                this.drawSafeArea(ctx, LM.battleRoyale.targetX, LM.battleRoyale.targetY, LM.battleRoyale.targetRadius, 40, defaultSettings.safeAreaColor);
            }
        },
        /*
         * ═══════════════════════════════════════════════════════════════
         * BATTLE ROYALE MINIMAP
         * ═══════════════════════════════════════════════════════════════
         *
         * Geometry/state:
         *      authoritative live LM.battleRoyale state
         *
         * Presentation:
         *      GameConfiguration "Visual - Minimap"
         *
         * World BR rendering remains untouched and still honors the LM
         * theme/user dangerAreaColor + safeAreaColor settings.
         */
        drawBattleAreaOnMinimap(
            ctx,
            width,
            heigth,
            newWidth,
            offsetX,
            offsetY
        ) {
            if (
                !LM.battleRoyale.state
            ) {
                return;
            }


            /*
             * Lazily allocate one reusable minimap battle-area canvas.
             */
            if (
                !this.battleAreaMap
            ) {
                this.battleAreaMap =
                    document
                        .createElement(
                            'canvas'
                        );

                this.battleAreaMapCtx =
                    this
                        .battleAreaMap
                        .getContext(
                            '2d'
                        );
            }


            if (
                !this.battleAreaMapCtx
            ) {
                return;
            }


            /*
             * Updating either canvas dimension clears its bitmap and resets
             * the complete 2D context state.
             *
             * The old implementation tested only width, which could leave
             * an incorrect backing height when the minimap shape changed.
             */
            if (
                this.battleAreaMap.width !==
                    width ||
                this.battleAreaMap.height !==
                    heigth
            ) {
                this.battleAreaMap.width =
                    width;

                this.battleAreaMap.height =
                    heigth;
            } else {
                this.battleAreaMapCtx
                    .clearRect(
                        0,
                        0,
                        width,
                        heigth
                    );
            }


            var visualStyle =
                typeof window
                    .getAgarBattleRoyaleMinimapStyle ===
                    'function'
                    ? window
                        .getAgarBattleRoyaleMinimapStyle()
                    : {
                        dangerFillCss:
                            defaultSettings
                                .dangerAreaColor ||
                            '#bf00aa',

                        dangerFillAlpha:
                            0.25,

                        dangerOutlineCss:
                            defaultSettings
                                .dangerAreaColor ||
                            '#bf00aa',

                        safeOutlineCss:
                            defaultSettings
                                .safeAreaColor ||
                            '#ffffff'
                    };


            /*
             * ─────────────────────────────────────────────────────────
             * CURRENT LIVE BATTLE CIRCLE
             * ─────────────────────────────────────────────────────────
             */
            var newX =
                (
                    LM.battleRoyale.x +
                    offsetX
                ) *
                newWidth;


            var newY =
                (
                    LM.battleRoyale.y +
                    offsetY
                ) *
                newWidth;


            var newRadius =
                LM
                    .battleRoyale
                    .radius *
                newWidth;


            /*
             * Existing destination-out implementation remains responsible
             * for filling everything OUTSIDE the live circle.
             */
            this.drawDangerArea(
                this.battleAreaMapCtx,

                newX,
                newY,
                newRadius,

                0,
                0,
                width,
                heigth,

                visualStyle
                    .dangerFillCss,

                visualStyle
                    .dangerFillAlpha
            );


            /*
             * Visual - Minimap provides a SEPARATE dangerAreaOutlineColor.
             *
             * The old implementation discarded this distinction entirely.
             */
            if (
                LM.battleRoyale.radius !==
                    LM.battleRoyale.maxRadius &&
                newRadius >
                    0 &&
                visualStyle
                    .dangerOutlineCss
            ) {
                var battleMapCtx =
                    this
                        .battleAreaMapCtx;


                battleMapCtx.save();

                battleMapCtx
                    .beginPath();


                battleMapCtx.arc(
                    newX,
                    newY,
                    newRadius,
                    0,
                    this.pi2,
                    false
                );


                battleMapCtx.lineWidth =
                    1;


                battleMapCtx.strokeStyle =
                    visualStyle
                        .dangerOutlineCss;


                battleMapCtx.stroke();

                battleMapCtx.restore();
            }


            /*
             * ─────────────────────────────────────────────────────────
             * NEXT/TARGET SAFE CIRCLE
             * ─────────────────────────────────────────────────────────
             */
            newX =
                ~~(
                    (
                        LM
                            .battleRoyale
                            .targetX +
                        offsetX
                    ) *
                    newWidth
                );


            newY =
                ~~(
                    (
                        LM
                            .battleRoyale
                            .targetY +
                        offsetY
                    ) *
                    newWidth
                );


            newRadius =
                ~~(
                    LM
                        .battleRoyale
                        .targetRadius *
                    newWidth
                );


            /*
             * Keep the existing dashed-circle behaviour/state checks.
             *
             * Only the color now comes from:
             *
             *      Visual - Minimap.safeAreaOutlineColor
             */
            this.drawSafeArea(
                this.battleAreaMapCtx,

                newX,
                newY,
                newRadius,

                2,

                visualStyle
                    .safeOutlineCss
            );


            /*
             * Composite the cached BR layer onto the actual minimap.
             */
            ctx.drawImage(
                this.battleAreaMap,
                0,
                0
            );
        },
        drawDangerArea(ctx, x, y, radius, minX, minY, maxX, maxY, color, aplha) {
            if (!(LM.battleRoyale.radius === LM.battleRoyale.maxRadius || radius <= 0)) {
                var pxCtx = /** @type {LmPixiCtx2D} */ ((ctx) as LmPixiCtx2D);
                if (pxCtx && typeof pxCtx._lmDangerRect === 'function') {
                    pxCtx._lmDangerRect(x, y, radius, minX, minY, maxX, maxY, color, aplha);
                    return;
                }
                /* Fill the map rect minus the safe circle as one even-odd
                 * path (clipped to the rect). destination-out erased whatever
                 * was already on the canvas inside the circle, e.g. the
                 * sector grid on the world canvas. maxX/maxY are width/height. */
                ctx.save();
                ctx.globalAlpha = aplha;
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.rect(minX, minY, maxX, maxY);
                ctx.clip();
                ctx.beginPath();
                ctx.rect(minX, minY, maxX, maxY);
                ctx.moveTo(x + radius, y);
                ctx.arc(x, y, radius, 0, this.pi2, false);
                ctx.fill('evenodd');
                ctx.restore();
            }
        },
        drawSafeArea(ctx, targetX, targetY, radius, width, color) {
            if (!(LM.battleRoyale.state > 2 || radius <= 0)) {
                this.drawDashedCircle(ctx, targetX, targetY, radius, 60, width, color);
            }
        },
        drawTextAlongArc(ctx, str, centerX, centerY, radius, angle, stroke) {
            var len = str.length;
            if (!len) return;
            ctx.save();
            ctx.translate(centerX, centerY);
            var step = angle / len;
            ctx.rotate(-0.5 * (angle + step));
            for (var n = 0; n < len; n++) {
                ctx.rotate(step);
                ctx.translate(0, -radius);
                if (stroke) ctx.strokeText(str[n], 0, 0);
                ctx.fillText(str[n], 0, 0);
                ctx.translate(0, radius);
            }
            ctx.restore();
        },
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawGhostCells(this: DrawRender2D, fallbackCtx?: CanvasRenderingContext2D) {
            if (defaultmapsettings.showGhostCells) {
                var ghostsCells = LM.ghostCells;
                if (!ghostsCells.length) return;
                /* An agar.io list (opcode 69, rawX) that has not come again for LM_GHOST_LIST_MAX_AGE:
                 * its players may be anywhere by now, so no ghost is drawn and no area is said to
                 * be covered by it (the lag margin grew past every view, so old ghosts were drawn
                 * everywhere). */
                var _ghostNow = Date.now();
                if (lmGhostListExpired(LM, _ghostNow)) return;
                /* Both renderers use the same matcher and visible geometry. Pixi draws
                 * on its under-cell layer; if its mask cannot be drawn, finish the whole
                 * ghost pass on the original Canvas2D context without matching twice. */
                var _showSkins = lmSkinsShown();

                /* Culled by the frame's view box (LM.camMin/Max: the camera's box of this frame,
                 * grown by calMinMax), the box the cells are culled by (isInView). It was built
                 * again here from camX/Y and moved to the main player's view (LM.viewX/Y) when the
                 * two were half a screen apart, so with the camera on a distant unit (or framing
                 * several) the ghosts on screen were culled and the ones round the main player
                 * kept. The camera, then the main view, stand in only when that box is not there. */
                var _vMinX = LM.camMinX, _vMinY = LM.camMinY, _vMaxX = LM.camMaxX, _vMaxY = LM.camMaxY;
                if (!(Number.isFinite(_vMinX) && Number.isFinite(_vMinY) && Number.isFinite(_vMaxX) && Number.isFinite(_vMaxY) &&
                    _vMinX <= _vMaxX && _vMinY <= _vMaxY)) {
                    var _cullingScale = this.scale || 1;
                    var _halfW = this.canvasWidth / _cullingScale / 2;
                    var _halfH = this.canvasHeight / _cullingScale / 2;
                    var _cx = this.camX, _cy = this.camY;
                    if (!Number.isFinite(_cx) || !Number.isFinite(_cy)) { _cx = LM.viewX || 0; _cy = LM.viewY || 0; }
                    _vMinX = _cx - _halfW; _vMaxX = _cx + _halfW;
                    _vMinY = _cy - _halfH; _vMaxY = _cy + _halfH;
                }

                /* The ghosts in view (standard viewport culling: skip if fully outside view),
                 * sorted by x into _gS (their x, y and size squared in _gX, _gY, _gR2);
                 * _gSlot[list index] is the ghost's place there (-1: not in view). Kept between
                 * frames. */
                var _gN = ghostsCells.length;
                var _gS = this._lmGhostS = _lmMbGrow(this._lmGhostS || new Int32Array(16), _gN);
                var _gSlot = this._lmGhostSlot = _lmMbGrow(this._lmGhostSlot || new Int32Array(16), _gN);
                var _gKind = _lmGhostKind = _lmMbGrow(_lmGhostKind, _gN), _gNames = _lmGhostNames, _gMe = _lmGhostMe = _lmMbGrow(_lmGhostMe, _gN);
                var _gX = _lmGhostX = _lmMbGrow(_lmGhostX, _gN);
                var _gY = _lmGhostY = _lmMbGrow(_lmGhostY, _gN);
                var _gR2 = _lmGhostR2 = _lmMbGrow(_lmGhostR2, _gN);
                var _gv = 0, _gMaxSz = 0, _gj;
                for (var length = 0; length < _gN; length++) {
                    _gSlot[length] = -1;
                    var ghost = ghostsCells[length];
                    if (!ghost) continue;
                    var x = ghost.x;
                    var y = ghost.y;
                    var sz = ghost.size || 50;
                    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                    if (x + sz < _vMinX || x - sz > _vMaxX || y + sz < _vMinY || y - sz > _vMaxY) {
                        continue;
                    }
                    if (sz > _gMaxSz) _gMaxSz = sz;
                    for (_gj = _gv++; _gj > 0 && _gX[_gj - 1] > x; _gj--) {
                        _gS[_gj] = _gS[_gj - 1];
                        _gX[_gj] = _gX[_gj - 1];
                        _gY[_gj] = _gY[_gj - 1];
                        _gR2[_gj] = _gR2[_gj - 1];
                    }
                    _gS[_gj] = length;
                    _gX[_gj] = x;
                    _gY[_gj] = y;
                    _gR2[_gj] = sz * sz;
                }
                for (_gj = 0; _gj < _gv; _gj++) {
                    length = _gS[_gj];
                    _gSlot[length] = _gj;
                    /* The name of an opcode-69 ghost is the leaderboard's (its label): 1 named, 2
                     * unnamed (an unnamed player's row), 3 named or unnamed (below); 0 not known
                     * (another server's list, or no row for it). Its row is the one of the board in effect when the list came,
                     * only while nothing says the order changed (lmGhostRowLevel: the current board
                     * may have moved since); the main player's row (id 'isPlayer') is taken as his
                     * ghost only when the next board showed it at that rank too (2: the two boards
                     * agree, stronger evidence, not proof), else it is a hypothesis like a name (1). */
                    var _gLv = ghostsCells[length].rawX !== undefined ? lmGhostRowLevel(LM, length) : 0;
                    var _gRow = _gLv ? LM._lmGhostRows[length] : null, _gRow2 = _gLv === 3 ? LM._lmGhostRowsNext[length] : null;
                    var _gN2 = _gRow2 && _gRow2.nick ? _gRow2.nick : '';
                    _gNames[_gj] = _gRow && _gRow.nick ? _gRow.nick : '';
                    _lmGhostAlt[_gj] = _gN2;
                    /* one of two rows (3): two names, or a named row and an unnamed one (kind 3:
                     * that name or none) */
                    if (_gRow2 && !_gNames[_gj] && _gN2) { _gNames[_gj] = _gN2; _lmGhostAlt[_gj] = ''; }
                    _gKind[_gj] = !_gRow ? 0 : _gRow2 && !_gN2 !== !(_gRow.nick) ? 3 : _gNames[_gj] ? 1 : 2;
                    _gMe[_gj] = !_gRow ? 0 : _gRow2 ? (_gRow.id === 'isPlayer' || _gRow2.id === 'isPlayer' ? 1 : 0) : _gRow.id === 'isPlayer' ? _gLv : 0;
                }
                /* Skip the ghost when the real player is on screen: his cells lie inside the ghost's
                 * radius (LM.cellsId never existed, so this never ran). Only cells that can be his
                 * count (LM_GHOST_ID_MIN / MAX: their mass, summed per connection, is about his;
                 * proximity alone hid the ghost behind another player's cell): with a named ghost
                 * a cell with that server name (an unnamed cell is not his: it hid the ghost of a
                 * named player nearby), with an unnamed one an unnamed cell, with a ghost of
                 * another server any player cell; own and unit cells whatever their name. Cells of
                 * a name or of no name are grouped into players first (two players of one nick or
                 * two unnamed players are not added up; two of about his mass: drawn; pieces are one
                 * player's by one server colour on one connection, copies by the hide step's match,
                 * not by being near each other). Own and unit cells count only with the ghost's
                 * name, or for the row the leaderboard marks as the main player's (taken as his only
                 * when the next board shows it there too; else weighed against the other players
                 * there; the main connection's cells only while its updates are fresh). A cell of a Full
                 * Map spectator whose orientation is not verified, or that is stalled (_lmMbFeeds:
                 * not drawn, maybe mirrored or frozen; the frame's hide step test), hides nothing;
                 * an unverified or stalled unit's own cells neither (drawn where they may be wrong).
                 * Ejected mass never hides a ghost (a blob of 40+ is no player cell). A split
                 * player's pieces out of
                 * the ghost count too (LM_GHOST_REACH): own and unit cells, or a named ghost's
                 * name, within the reach with one of them inside it (for a name his group's biggest
                 * piece). A removed cell or a copy hidden by the hide step without a drawn copy in
                 * front of it hides nothing. One pass over LM.cells
                 * (_lmGhostMatch), not one per ghost. (The hide step's search index is not used: it is built only with other
                 * connections and only in frames that search a copy, and it holds the cells by
                 * their server positions moved on in time, not by where they are drawn.) */
                var _gSps = window.spects, _gConn = Math.max(1, _lmMbFeed.length);
                for (var _gs = 0; _gSps && _gs < _gSps.length; _gs++) {
                    if (_gSps[_gs] && _gSps[_gs].number >= _gConn) _gConn = (_gSps[_gs].number | 0) + 1;
                }
                /* each spectator's socket generation: a cell of an older one hides nothing */
                var _gGen = _lmGhostGen = _lmMbGrow(_lmGhostGen, _gConn);
                _gGen.fill(NaN, 0, _gConn);
                for (_gs = 0; _gSps && _gs < _gSps.length; _gs++) {
                    var _gSn = _gSps[_gs] && _gSps[_gs].number;
                    if (_gSn > 0 && _gSn < _gConn && Number.isFinite(_gSps[_gs].connectionGeneration)) _gGen[_gSn] = _gSps[_gs].connectionGeneration;
                }
                /* the main connection's: its cells carry the connection number (_lmGen = _connectSeq) */
                _gGen[0] = LM._connectSeq || 0;
                /* The main connection's cells stand for a player under an opcode-69 ghost only while
                 * its world updates are fresh (lmSrcMainFresh: the reconciliation's and the coverage's
                 * test, the last whole, valid world update; 0 on a new connection until its first).
                 * _lmMbFeeds takes the main connection as it is (its cells stay drawn and steered):
                 * through a stall they are frozen where the player was, no evidence he is there.
                 * Evaluated once per frame. Lists of other servers (no rawX) as before. */
                var _gMainOk = !(ghostsCells[0] && ghostsCells[0].rawX !== undefined) || lmSrcMainFresh(_ghostNow);
                /* the bound of his mass grows with the list's age (lmGhostMassMax) */
                if (_gv) _lmGhostMatch(LM.cells, _gv, _gMaxSz, _gConn, lmGhostMassMax(LM.ghostCellsTime > 0 ? Math.max(0, _ghostNow - LM.ghostCellsTime) : NaN), _gMainOk);

                this.ctx.beginPath();
                /* Info (skin, nick) is drawn after the ghost fill: drawn inside this loop it
                 * sat under the translucent glow of the fill. One list kept between frames, _gInfoN
                 * its numbers this frame (setting its length to 0 let the next push allocate again) */
                var _ghostInfo = this._lmGhostInfo || (this._lmGhostInfo = []), _gInfoN = 0;
                /* Where the server sends every player cell to a connection whose positions are
                 * right (the main server view, the server views of verified open spectators and
                 * units), filled once per frame on the first ghost that needs it. A ghost there
                 * without its player's cell is stale (he died or moved since the list): with the
                 * list's age the player may have moved LM_GHOST_TOL0 + LM_GHOST_SPEED per ms
                 * (spect.js), so the area is shrunk by that much. */
                var _ghostCov = this._lmGhostCov || (this._lmGhostCov = []);
                var _ghostCovF = false;
                var _ghostLag = LM.ghostCellsTime > 0 ? (typeof LM_GHOST_TOL0 === 'number' ? LM_GHOST_TOL0 : 60) +
                    (typeof LM_GHOST_SPEED === 'number' ? LM_GHOST_SPEED : 0.5) * Math.max(0, _ghostNow - LM.ghostCellsTime) : NaN;
                for (length = 0; length < _gN; length++) {
                    _gj = _gSlot[length];
                    if (_gj < 0) continue;
                    ghost = ghostsCells[length];
                    x = ghost.x;
                    y = ghost.y;
                    sz = ghost.size || 50;

                    /* his cells are there (_lmGhostMatch) */
                    if (_lmGhostHit[_gj] === 1) {
                        continue;
                    }
                    /* The main view is authoritative: the server sends every cell in it.
                     * If the main view is fresh and covers the ghost, and the matcher did
                     * not identify the ghost's player, the ghost is stale — either the
                     * player died or the cells nearby are other players. Spectator views
                     * are not authoritative (they may miss cells), so the conservative
                     * "no cells nearby" check applies only to them. */
                    if (_ghostLag === _ghostLag) {
                        /* Build the coverage arrays once per frame */
                        if (!_ghostCovF) {
                            _ghostCovF = true;
                            _ghostCov.length = 0;
                            /* the main server view only while the main socket's world updates are
                             * fresh (lmSrcMainFresh, the reconciliation's test; its last one is 0 on
                             * a new connection until that one's first) and its last one came at most
                             * LM_GHOST_COV_SLACK before the list: four finite numbers were taken
                             * as coverage through a stall of the main socket */
                            var _gMw = LM._lmLastWorldUpdate;
                            this._lmGhostMainCov = false;
                            if (Number.isFinite(LM.srvViewMinX) && Number.isFinite(LM.srvViewMinY) && Number.isFinite(LM.srvViewMaxX) && Number.isFinite(LM.srvViewMaxY) &&
                                /* _gMw: undefined before the first world update, which fails the >= test */
                                lmSrcMainFresh(_ghostNow) && /** @type {number} */ ((_gMw) as number) >= LM.ghostCellsTime - LM_GHOST_COV_SLACK) {
                                _ghostCov.push(LM.srvViewMinX, LM.srvViewMinY, LM.srvViewMaxX, LM.srvViewMaxY);
                                this._lmGhostMainCov = true;
                            }
                            /* one array kept between frames (it made two new ones per spectator) */
                            var _gRect = this._lmGhostCovR || (this._lmGhostCovR = [0, 0, 0, 0]);
                            if (_gSps) for (_gs = 0; _gs < _gSps.length; _gs++) {
                                var _gSp = _gSps[_gs];
                                if (!_gSp || typeof _gSp._lmServerViewDisplay !== 'function') continue;
                                /* its view says something only while it is fresh: a spectator covers
                                 * an area when its last world update came at most LM_GHOST_COV_SLACK
                                 * before the list and less than LM_GHOST_COV_MAX_AGE ago (a stalled
                                 * socket kept its last camera for good). The time of its last whole
                                 * world update (_lmWorldStamp), not of its last packet: a socket that
                                 * still gets packets but no world update has no current view. */
                                if (typeof _gSp._lmCoverageOk === 'function' ? !_gSp._lmCoverageOk(_ghostNow) : (!_gSp._lmFeedOk() || !_gSp.isSocketOpen())) continue;
                                /* a source the reconciliation leaves out (lmSrcContributes, the frame's
                                 * hide step test: stalled against the main socket, no world update for
                                 * LM_MB_STALL_MS, a dead player's view, no world update on this socket
                                 * yet) draws none of its cells, so its view cannot say a player is not there */
                                if (!lmSrcContributes(_gSp, _ghostNow)) continue;
                                var _gW = typeof _gSp._lmWorldStamp === 'function' ? _gSp._lmWorldStamp() : _gSp.time;
                                if (!(_gW >= LM.ghostCellsTime - LM_GHOST_COV_SLACK && _ghostNow - _gW < LM_GHOST_COV_MAX_AGE)) continue;
                                var _gR = _gSp._lmServerViewDisplay(_gRect);
                                if (_gR) _ghostCov.push(_gR[0], _gR[1], _gR[2], _gR[3]);
                            }
                        }
                        /* The main view is authoritative (every cell there): if it covers
                         * the ghost, the ghost is stale regardless of nearby cells */
                        if (this._lmGhostMainCov) {
                            if (x > _ghostCov[0] + _ghostLag && y > _ghostCov[1] + _ghostLag &&
                                x < _ghostCov[2] - _ghostLag && y < _ghostCov[3] - _ghostLag) continue;
                        }
                        /* For spectator-only coverage: only stale when no cell was found
                         * near the ghost (cells nearby means the matcher was uncertain,
                         * not that the player left). */
                        if (_lmGhostCnt[_gj] === 0 && _lmGhostCntH[_gj] === 0) {
                            var _ghostStale = false;
                            for (var _gk = 0; _gk < _ghostCov.length; _gk += 4) {
                                if (x > _ghostCov[_gk] + _ghostLag && y > _ghostCov[_gk + 1] + _ghostLag &&
                                    x < _ghostCov[_gk + 2] - _ghostLag && y < _ghostCov[_gk + 3] - _ghostLag) { _ghostStale = true; break; }
                            }
                            if (_ghostStale) continue;
                        }
                    }

                    /* EXPANDING LAND: deform ghost cell position (jelly ON = no-op) */
                    var _ghostPt = this.getLegendWorldAttachedRenderPoint(
                        x, y, this._elMapPointA
                    );
                    x = _ghostPt.x;
                    y = _ghostPt.y;

                    this.ctx.moveTo(x, y);
                    this.ctx.arc(x, y, sz, 0, this.pi2, false);
                    _ghostInfo[_gInfoN++] = length;
                    _ghostInfo[_gInfoN++] = x;
                    _ghostInfo[_gInfoN++] = y;
                    _ghostInfo[_gInfoN++] = sz;
                }
                this.ctx.fillStyle = defaultSettings.ghostCellsColor;
                this.ctx.globalAlpha = defaultSettings.ghostCellsAlpha;
                this.ctx.shadowColor = defaultSettings.ghostCellsColor;
                this.ctx.shadowBlur = 40;
                this.ctx.shadowOffsetX = 0;
                this.ctx.shadowOffsetY = 0;
                var _pxGhost = /** @type {LmPixiCtx2D} */ ((this.ctx) as LmPixiCtx2D);
                if (typeof _pxGhost._lmGhostFill === 'function') {
                    if (_pxGhost._lmGhostFill() === false && fallbackCtx && fallbackCtx !== this.ctx) {
                        _pxGhost.globalAlpha = 1;
                        _pxGhost.shadowBlur = 0;
                        this.ctx = fallbackCtx;
                        this.ctx.beginPath();
                        for (var _gf = 0; _gf < _gInfoN; _gf += 4) {
                            var _gx = _ghostInfo[_gf + 1], _gy = _ghostInfo[_gf + 2];
                            this.ctx.moveTo(_gx, _gy);
                            this.ctx.arc(_gx, _gy, _ghostInfo[_gf + 3], 0, this.pi2, false);
                        }
                        this.ctx.fillStyle = defaultSettings.ghostCellsColor;
                        this.ctx.globalAlpha = defaultSettings.ghostCellsAlpha;
                        this.ctx.shadowColor = defaultSettings.ghostCellsColor;
                        this.ctx.shadowBlur = 40;
                        this.ctx.shadowOffsetX = 0;
                        this.ctx.shadowOffsetY = 0;
                        this.ctx.fill();
                    }
                } else {
                    this.ctx.fill();
                }
                this.ctx.globalAlpha = 1;
                this.ctx.shadowBlur = 0;
                if (_gInfoN) {
                    this.ctx.textAlign = 'center';
                    this.ctx.fillStyle = defaultSettings.namesColor;
                    this.ctx.strokeStyle = defaultSettings.namesStrokeColor;
                    this.ctx.lineWidth = 4;
                    for (var _gi = 0; _gi < _gInfoN; _gi += 4) {
                        length = _ghostInfo[_gi];
                        var ghost = ghostsCells[length];
                        x = _ghostInfo[_gi + 1];
                        y = _ghostInfo[_gi + 2];
                        sz = _ghostInfo[_gi + 3];
                        /* World-space size: the context is already scaled by this.scale, so the
                         * old "* this.scale * 4" made the on-screen size grow with scale squared. */
                        this.nickScale = 1;
                        this.fontSize = Math.max(sz * 0.3, 26);
                        this.nickSize = ~~(this.fontSize * this.nickScale);
                        this.ctx.font = defaultSettings.namesFontWeight + " " + this.nickSize + "px " + defaultSettings.namesFontFamily;
                        var angle = Math.PI * 0.8;

                        /* Its player by the matcher's evidence (lmGhostName: the list's own row while
                         * nothing says the board order changed), never the current board's row of its
                         * rank: that row is another player's once ranks move (Beta's skin was drawn at
                         * Alpha's ghost). Not known: the generic label, no skin. No record field
                         * names an opcode-69 ghost (ghost.nick was never set). */
                        var _gName = lmGhostName(LM, length);
                        var ghostNick = _gName !== null ? _gName : lmT('game2.ghostCell');
                        /* Cache cleaned text on ghost cell — only recompute when nick changes */
                        if (!ghost._cleanedText || ghost._cleanedNick !== ghostNick) {
                            ghost._cleanedNick = ghostNick;
                            ghost._cleanedText = removeEmojis(ghostNick); // canvas text: no HTML escaping
                        }
                        this.ghostcellstext = ghost._cleanedText;
                        /* skin first, nick on top of it (a player's name only, never the generic label) */
                        if (_showSkins && _gName) {
                            var node = application.getCustomSkin(ghostNick, "#000000", undefined, true);
                            if (node) {
                                this.ctx.drawImage(node, x - sz, y - sz, sz * 2, sz * 2);
                            }
                        }
                        this.drawTextAlongArc(this.ctx, this.ghostcellstext, x, y, sz * this.pi2 / 6, angle, defaultmapsettings.namesStroke);
                    }
                }
            }
        },
        preDrawPellet() {
            this.pellet = null;
            var size = 10 + defaultSettings.foodSize;
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 2 * size;
            canvas.height = 2 * size;
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
            ctx.beginPath();
            ctx.arc(size, size, size, 0, this.pi2, false);
            ctx.fillStyle = defaultSettings.foodColor;
            ctx.fill();
            this.pellet = new Image();
            this.pellet.src = canvas.toDataURL();
            canvas = null;
        },
        preDrawPelletColors(color) {
            this.pelletColored[color] = null;
            var size = 10 + defaultSettings.foodSize;
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 2 * size;
            canvas.height = 2 * size;
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
            ctx.beginPath();
            ctx.arc(size, size, size, 0, this.pi2, false);
            ctx.fillStyle = color;
            ctx.fill();
            this.pelletColored[color] = new Image();
            /** @type {HTMLImageElement} */ ((this.pelletColored[color]) as HTMLImageElement).src = canvas.toDataURL(); /* the Image just made */
            canvas = null;
        },
        preDrawCellsColors(color) {
            /* no disc for a string that is no colour: the canvas would ignore it and cache black */
            if (lmColorInt(color) < 0) return;
            /* Store canvas directly — drawImage() accepts <canvas> as source.
             * Eliminates PNG encode (toDataURL) + async Image decode per color. */
            var size = 128;
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 2 * size;
            canvas.height = 2 * size;
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
            ctx.beginPath();
            ctx.arc(size, size, size, 0, this.pi2, false);
            ctx.fillStyle = color;
            ctx.fill();
            /* Cap the cache (~256 KB per colour; random-colour servers have no limit). */
            if (!this._cellsColoredKeys) this._cellsColoredKeys = [];
            if (!this.cellsColored[color]) this._cellsColoredKeys.push(color);
            this.cellsColored[color] = canvas;
            while (this._cellsColoredKeys.length > 256) {
                delete this.cellsColored[/** @type {string} */ ((this._cellsColoredKeys.shift()) as string)]; /* length > 256 */
            }
        },
        preDrawIndicator() {
            this.indicator = null;
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 90;
            canvas.height = 50;
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
            ctx.lineWidth = 2;
            ctx.fillStyle = defaultSettings.teammatesIndColor;
            ctx.strokeStyle = '#000000';
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(90, 0);
            ctx.lineTo(45, 50);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            this.indicator = new Image();
            this.indicator.src = canvas.toDataURL();
            canvas = null;
            /* setIndicatorColor() only calls this function: redraw the heart
             * and smile too so they follow the new colour. */
            this.preDrawHeartIndicator();
            this.preDrawSmileIndicator();
        },
        preDrawSmileIndicator() {
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 150;
            canvas.height = 150;
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
            ctx.lineWidth = 2;
            ctx.fillStyle = defaultSettings.teammatesIndColor;
            ctx.strokeStyle = defaultSettings.teammatesIndColor;
            ctx.beginPath();

            ctx.arc(75, 75, 50, 0, Math.PI * 2, true); // Outer circle
            ctx.moveTo(110, 75);
            ctx.arc(75, 75, 35, 0, Math.PI, false);  // Mouth (clockwise)
            ctx.moveTo(65, 65);
            ctx.arc(60, 65, 5, 0, Math.PI * 2, true);  // Left eye
            ctx.moveTo(95, 65);
            ctx.arc(90, 65, 5, 0, Math.PI * 2, true);  // Right eye
            ctx.stroke();
            this.smileIndicator = new Image();
            this.smileIndicator.src = canvas.toDataURL();
            canvas = null;
        },
        preDrawHeartIndicator() {
            this.heartIndicator = null;
            /** @type {HTMLCanvasElement | null} (dropped at the end) */
            var canvas: HTMLCanvasElement | null = document.createElement('canvas');
            canvas.width = 50;
            canvas.height = 50;
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas */
            ctx.lineWidth = 2;
            ctx.fillStyle = defaultSettings.teammatesIndColor;
            ctx.strokeStyle = '#000000';
            var d = Math.min(canvas.width, canvas.height);
            var k = 0;
            ctx.beginPath();

            ctx.moveTo(k, k + d / 4);
            ctx.quadraticCurveTo(k, k, k + d / 4, k);
            ctx.quadraticCurveTo(k + d / 2, k, k + d / 2, k + d / 4);
            ctx.quadraticCurveTo(k + d / 2, k, k + d * 3 / 4, k);
            ctx.quadraticCurveTo(k + d, k, k + d, k + d / 4);
            ctx.quadraticCurveTo(k + d, k + d / 2, k + d * 3 / 4, k + d * 3 / 4);
            ctx.lineTo(k + d / 2, k + d);
            ctx.lineTo(k + d / 4, k + d * 3 / 4);
            ctx.quadraticCurveTo(k, k + d / 2, k, k + d / 4);

            ctx.fill();
            ctx.stroke();
            this.heartIndicator = new Image();
            this.heartIndicator.src = canvas.toDataURL();
            canvas = null;
        },
        /* frames drawn in the last second, counted always (one clock read): the FPS stat only
         * shows it (showStatsFPS, app-core.js); the merge timer beat hint (anti.js celltimer),
         * the commander animation (60 / fps) and the render time window read it too */
        countFps(fake) {
            var Time = Date.now();
            if (!this.fpsLastRequest) {
                this.fpsLastRequest = Time;
            }
            if (Time - this.fpsLastRequest >= 1000) {
                this.fps = this.renderedFrames;
                this.renderedFrames = 0;
                //
                this.renderingDelay = 0
                //
                this.fpsLastRequest = Time;
            }
            this.renderedFrames++;
        },
        //'renderFrame': async function() { //Sonia5
        //await this.sleep(4); //Sonia5				
        render() {
            /* the frame time requestAnimationFrame passes (jelly step cadence): it follows the
             * display refresh, the time the callback starts drifts with main thread work */
            drawRender._lmRafTs = +arguments[0] || 0;
            /* Replay Studio rebuilds a seek or a step backwards in slices: the last frame stays on
             * screen until the world of the target is complete (0 except while a rebuild runs; an
             * end time, so it can never hold the picture for good) */
            var _lmHold = window._lmReplayHoldUntil;
            if (_lmHold && performance.now() < _lmHold) {
                window.requestAnimationFrame(drawRender.render);
                return;
            }
            /* Optional FPS limit (setting "FPS limit", 0 = off): skip this display refresh
             * when the previous frame was drawn too recently. Camera and zoom use the real
             * frame time, so movement speed does not change. */
            var _lmLim = +defaultmapsettings.fpsLimit;
            if (_lmLim > 0) {
                var _lmNowF = performance.now();
                var _lmIv = 1000 / _lmLim, _lmLast = drawRender._lmLastDrawAt;
                if (_lmLast && _lmNowF - _lmLast < _lmIv - 1) {
                    window.requestAnimationFrame(drawRender.render);
                    return;
                }
                /* step the reference by one interval (resetting it to now snapped the rate to
                 * refresh/N: 60 became 48 on 144 Hz); after a long gap start again from now */
                drawRender._lmLastDrawAt = (_lmLast && _lmNowF - _lmLast < 2 * _lmIv) ? _lmLast + _lmIv : _lmNowF;
            }
            /* Always schedule the next frame: one exception in renderFrame()
             * used to stop rendering permanently (frozen game). */
            try {
                drawRender.countFps();
                /* phones (LMmobile.js): their fainter grid and smaller food only while the frame is
                 * drawn, so the theme keeps the player's values; undone in the finally below */
                var _lmPv = window._lmPhoneVis;
                if (_lmPv) _lmPv(true);
                /* the hook of screenshot mode (LMexpress/modules/smalltools.js afterFrame) runs right
                 * after the frame, also when it throws (the error still goes to the handler below) */
                var _lmAf = window._lmAfterFrame;
                var _lmPrepared = false;
                drawRender._lmOuterTiming = true;
                try {
                    drawRender.renderFrame();
                    _lmPrepared = true;
                } finally {
                    drawRender._lmOuterTiming = false;
                    try {
                        /* the PixiJS stage, once per frame (render-pixi-init.js) */
                        var _lmP = drawRender._lmPixi;
                        if (_lmP) {
                            if (_lmPrepared) {
                                _lmP.prepareErr = 0;
                                try {
                                    if (drawRender._lmPixiPresent() === false) _lmPrepared = false;
                                } catch (_lmPxE) {
                                    _lmPrepared = false;
                                    if (drawRender._lmPixi === _lmP && typeof drawRender._lmPixiFail === 'function') {
                                        drawRender._lmPixiFail(_lmPxE);
                                    }
                                }
                            } else {
                                _lmP.prepareErr = (_lmP.prepareErr || 0) + 1;
                                if (_lmP.prepareErr >= 3 && !_lmP.lost && typeof drawRender._lmPixiFail === 'function') {
                                    drawRender._lmPixiFail(new Error('three incomplete frame preparations'));
                                }
                            }
                        }
                        if (_lmPrepared) drawRender._lmFinishRenderTiming(drawRender.renderStarted);
                    } finally {
                        if (_lmAf) { try { _lmAf(); } catch (_lmAfE) { } }
                    }
                }
            } catch (renderError) {
                if (!drawRender._lastRenderErrorLog || Date.now() - drawRender._lastRenderErrorLog > 5000) {
                    drawRender._lastRenderErrorLog = Date.now();
                    console.error('[LM RENDER] Frame failed:', renderError);
                }
                /* (a thrown value without a stack: its String) */
                drawRender._lastRenderErrorMsg = String((renderError && /** @type {Error} */ ((renderError) as Error).stack) || renderError).slice(0, 300);
                /* renderFrame's save()/scale()/translate() may not have been
                 * restored: reset the 2D state so it does not compound into
                 * the next frames. */
                try {
                    var _rc = drawRender.ctx;
                    if (_rc) {
                        if (typeof _rc.reset === 'function') _rc.reset();
                        else _rc.setTransform(1, 0, 0, 1, 0, 0);
                        _rc.globalAlpha = 1;
                        _rc.globalCompositeOperation = 'source-over';
                        _rc.filter = 'none';
                    }
                } catch (_resetError) { }
            } finally {
                if (_lmPv) { try { _lmPv(false); } catch (_lmPvE) { } }
                /* Freeze detector: connected and visible, but no world update for >1 s.
                 * Also detects short stalls (200–3000 ms) the old 3 s threshold missed. */
                try {
                    var _fl = window.legendmod;
                    if (_fl && _fl._lmLastWorldUpdate && !document.hidden && _fl.isSocketOpen && _fl.isSocketOpen()) {
                        var _gap = Date.now() - _fl._lmLastWorldUpdate;
                        /* Short stall tracker: log stalls 200ms–3s that repeat */
                        if (_gap > 200 && _gap <= 3000 && !drawRender._lmStallLogged) {
                            drawRender._lmStallLogged = Date.now();
                            drawRender._lmStallCount = (drawRender._lmStallCount || 0) + 1;
                            /* Only log every 3rd short stall to avoid console spam */
                            if (drawRender._lmStallCount % 3 === 1) {
                                console.warn('[LM STALL] No world update for ' + _gap + ' ms (#' + drawRender._lmStallCount + ')', {
                                    pps: _fl.pps, playing: !!_fl.play,
                                    heapMB: window.performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : '?',
                                    serverType: _fl.serverType
                                });
                            }
                        } else if (_gap < 100 && drawRender._lmStallLogged) {
                            drawRender._lmStallLogged = 0;
                        }
                        /* Major freeze: >3 s */
                        if (_gap > 3000 && !drawRender._lmFreezeLogged) {
                            drawRender._lmFreezeLogged = Date.now();
                            /* host only: the address may carry a token */
                            var _flHost = (/^[a-z][a-z0-9+.\-]*:\/\/(?:[^\/?#@]*@)?(\[[^\]\/?#]*\]|[^\/?#:]+)/i.exec(String(_fl.ws || '')) || [])[1] || '';
                            console.warn('[LM FREEZE] No world update for ' + _gap + ' ms while connected', {
                                server: _flHost, serverType: _fl.serverType,
                                readyState: _fl.socket && _fl.socket.readyState,
                                bufferedAmount: _fl.socket && _fl.socket.bufferedAmount,
                                pps: _fl.pps, playing: !!_fl.play,
                                heapMB: window.performance && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : '?',
                                mainPlayerDeadMbActive: !!window.mainPlayerDeadMbActive,
                                spawnTransitGate: !!_fl._spawnTransitGate,
                                lastRenderError: drawRender._lastRenderErrorMsg || null
                            });
                        } else if (_gap < 1000 && drawRender._lmFreezeLogged) {
                            console.warn('[LM FREEZE] World updates resumed after ' + (Date.now() - drawRender._lmFreezeLogged + 3000) + ' ms');
                            drawRender._lmFreezeLogged = 0;
                        }
                    }
                } catch (_freezeCheckError) { }
                /* the play buttons follow whether the server works (changes only) */
                try {
                    if (typeof lmPlayGate === 'function') lmPlayGate(false);
                } catch (_lmGateError) { }
                try {
                    if (typeof application !== 'undefined' && application) application._lmTouchNow = 0;
                } finally {
                    window.requestAnimationFrame(drawRender.render);
                }
            }
        },
        init() {
            if (this._lmRenderInitState === 'scheduled' || this._lmRenderInitState === 'starting') return;
            if (this._lmRenderInitState === 'failed') throw new Error('[LM RENDER] Startup already failed; reload required');
            this._lmRenderInitState = 'starting';
            try {
                this.setCanvas();
                if (!this.canvas || !this.ctx) throw new Error('[LM RENDER] Missing game canvas or 2D context');
                this.resizeCanvas();
                try { this.preDrawPellet(); }
                catch (e) { this.pellet = null; console.warn('[LM RENDER] Pellet preparation failed:', e); }
                try { this.preDrawIndicator(); }
                catch (e) { this.indicator = null; console.warn('[LM RENDER] Indicator preparation failed:', e); }
                window.requestAnimationFrame(drawRender.render);
                this._lmRenderInitState = 'scheduled';
            } catch (e) {
                this._lmRenderInitState = 'failed';
                throw e;
            }
            try {
            /* Background-tab recovery: when user returns to tab, snap state immediately.
             * requestAnimationFrame stops in hidden tabs, so cells/camera go stale.
             * This ensures the first frame after return starts from correct positions. */
            document.addEventListener('visibilitychange', function () {
                if (document.hidden) {
                    /* Track when the tab was hidden */
                    window._tabHiddenAt = Date.now();
                    /* Immediately clear all pending animations to prevent CPU waste.
                     * requestAnimationFrame pauses in hidden tabs, but WebSocket data
                     * keeps arriving and queuing removedCells. When the user returns,
                     * processing a massive stale animation queue causes a frame spike.
                     * Delta does this exact cleanup in Stage.clearAnimations(). */
                    if (LM) {
                        /* Drop removed/fading cells. They used to be pushed into
                         * ogarCellPool, which is never read (getPooledCell is unused),
                         * so every tab switch leaked them for the whole session. */
                        LM.removedCells.length = 0;
                        /* Clear wave animations */
                        if (LM.Waves) LM.Waves.length = 0;
                    }
                    return;
                }
                if (!LM) return;
                var now = Date.now();
                var hiddenMs = window._tabHiddenAt ? (now - window._tabHiddenAt) : 0;
                /* Snap all cells to target positions */
                for (var i = 0; i < LM.cells.length; i++) {
                    var c = LM.cells[i];
                    if (!c) continue;
                    c.x = c.targetX;
                    c.y = c.targetY;
                    c.size = c.targetSize;
                    c.time = now;
                }
                /* Snap all food to target positions */
                if (typeof _lmFoodBox !== 'undefined') {
                    _lmFoodBox.ok = false;
                    _lmFoodBox.rev++;
                }
                for (var j = 0; j < LM.food.length; j++) {
                    var f = LM.food[j];
                    if (!f) continue;
                    f.x = f.targetX;
                    f.y = f.targetY;
                    f.size = f.targetSize;
                    f.time = now;
                }
                /* Clear removed cells — they've had time to fade */
                LM.removedCells = [];
                /* Snap camera to current view position */
                if (typeof drawRender !== 'undefined') {
                    drawRender.camX = LM.viewX;
                    drawRender.camY = LM.viewY;
                }

                /*
                 * Rebuild every viewport-dependent subsystem before the first
                 * resumed render frame. Browser backgrounding can leave the
                 * canvas dimensions, DPR, GL viewport, HUD layout, minimap
                 * sector canvas and zoom inputs based on stale dimensions.
                 */
                if (typeof drawRender !== 'undefined') {
                    drawRender.resizeCanvas();
                    drawRender.fpsLastRequest = null;
                }

                if (typeof ogarhusettings === 'function') {
                    ogarhusettings();
                }

                if (
                    typeof application !== 'undefined' &&
                    typeof application.resetMiniMapSectors === 'function'
                ) {
                    application.resetMiniMapSectors();
                }

                LM.time = now;
                /* If tab was hidden > 2 seconds, request server resync to clear ghost cells.
                 * When backgrounded, the browser buffers WS messages but pauses JS processing.
                 * DEL records may be missed or applied to recycled cell IDs, leaving phantoms. */
                if (hiddenMs > 500 && typeof application !== 'undefined') {
                    application.sendResyncRequest();
                }

                /*
                 * Expanding Land map restoration.
                 *
                 * While the tab is backgrounded, several things can corrupt the
                 * map state:
                 *   1. Socket drops → onClose resets isLegendWorld → auto-reconnect
                 *      processes the first SetBorder as a generic private server
                 *      (mapOffset = mapSize/2 instead of 0).
                 *   2. Chrome buffers WS messages; when the tab resumes, a flood
                 *      of packets may re-process SetBorder with a stale
                 *      isLegendWorld flag.
                 *   3. Map events (shrink/expand transitions) that depend on
                 *      Date.now() compute wildly wrong interpolation when the
                 *      tab was hidden for seconds/minutes.
                 *
                 * Fix: if we're (still) on an Expanding Land server, re-derive
                 * the map geometry from this connection's last border packet
                 * (_lmServerBorder), and only when the map no longer matches it.
                 */
                if (LM.isLegendWorld) LM._lmReapplyServerBorder('resume', false);
            });
            } catch (e) { console.warn('[LM RENDER] Background recovery registration failed:', e); }
        }

    });
    window._lmCore_render_2d_overlays = true;
})();
