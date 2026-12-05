// @ts-check
/* render-2d-rings.js: the Canvas2D circles, split ranges, opponent rings, cursor tracking,
 * bubbles, dashed circles and the teammates indicator.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var LM = window.legendmod;
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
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
             * GPU path: opponent rings are drawn before the cell
             * scene (drawHelpers → drawPixiCellScene). The GPU depth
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
            /* (its GPU route, drawPixiBubbles, draws in the same layer: O1) */
            if (this._lmPixiFeature?.(ctx, (c) => this.drawBCursorTracking(c, players, cursorX, cursorY))) return;
            var alpha = defaultSettings.darkTheme ? 0.75 : 0.35;
            var color = defaultSettings.cursorTrackingColor;
            /* WebGL2 fast path for cursor-tracking bubbles */
            if (!this._lmPixiCanvasActive() && this.drawWebGLBubbleBatchCursor(players, cursorX, cursorY, color, alpha)) {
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
            if (this._lmPixiFeature?.(ctx, (c) => this.drawBubbleCircles(c, players, scale, width, alpha, stroke))) return;
            /* on the canvas layer: the food stays on it too (drawFood). Not on a PixiJS stand-in
             * context (drawHelpers through _lmPixiWith, where this.ctx is the stand-in): that
             * layer lies under the food layer, as for the ring fallback (_drawCanvasRingsFallback) */
            var Cx = this._lmPxCtxC;
            if (players.length && ctx === this.ctx && !(Cx && ctx instanceof Cx)) this._lmFoodUnder = true;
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
            if (cell && !cell.removed) {
                if (img && typeof CanvasRenderingContext2D === 'function' &&
                    ctx instanceof CanvasRenderingContext2D &&
                    typeof this._lmPixiSuffixMark === 'function' &&
                    this._lmPixiSuffixMark(cell, ctx, 'indicator', img as LmFxPicture, x, y,
                        img.naturalWidth || img.width,
                        img.naturalHeight || img.height)) return;
                if (typeof this._lmPixiSuffixBarrier === 'function')
                    this._lmPixiSuffixBarrier(cell);
            }
            /* The existing drawImage path also retains its original missing-resource behaviour. */
            ctx.drawImage(img as HTMLImageElement, x, y);
        },
    });
    window._lmCore_render_2d_rings = true;
})();
