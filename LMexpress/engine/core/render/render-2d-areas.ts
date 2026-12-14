// @ts-check
/* render-2d-areas.js: the Canvas2D teams pie chart, the battle royale area on the map and the
 * minimap, danger and safe areas and text along an arc.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var LM = window.legendmod;
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        drawPieChart() {
            /* also at most 40% of the height: a phone in landscape had the pie over the zoom buttons */
            var mincanvasWidth = Math.min(200, 0.3 * this.canvasWidth, 0.4 * (this.canvasHeight || 600)) / 200;
            /* PX-51: no shares or no positive finite size: nothing is cleared or resized */
            var shares = LM.pieChart;
            if (!shares || !(Number.isFinite(mincanvasWidth) && mincanvasWidth > 0)) return;
            /* AP-16: agar.io's own team colours (opcode 50 7-byte records, R G B) when they belong to
             * this pie; otherwise (4-byte records of private servers, a replay copy) the legacy ones */
            var rgb = LM.pieChartRgb && LM._lmPieRgbOf === shares && LM.pieChartRgb.length === shares.length ? LM.pieChartRgb : null;
            /* OVL-06: the Agar2 Teams frame calls this every frame, and setting the canvas size
             * reallocates and clears it: drawn again only when the shares (a new list per opcode 50),
             * their colours or the size changed, the canvas is empty or its last draw failed */
            var cv = this.pieChart;
            if (cv && cv.width > 0 && !cv._failed && this._lmPieDrawn === shares && this._lmPieDrawnRgb === rgb && this._lmPieDrawnScale === mincanvasWidth) return;
            if (!cv) cv = this.pieChart = document.createElement('canvas');
            var ctx = /** @type {CanvasRenderingContext2D} */ ((cv.getContext('2d')) as CanvasRenderingContext2D); /* a 2d canvas (made here) */
            if (!ctx) {
                this._lmPieDrawn = null;
                this._lmPieDrawnRgb = null;
                this._lmPieDrawnScale = 0;
                return;
            }
            this._lmPieDrawn = null;
            this._lmPieDrawnRgb = null;
            this._lmPieDrawnScale = 0;
            /* not drawn (render-frame tests _failed) until every slice is painted */
            cv._failed = true;
            cv.width = 200 * mincanvasWidth;
            cv.height = 240 * mincanvasWidth;
            ctx.scale(mincanvasWidth, mincanvasWidth);
            for (var colors = ['#333333', '#FF3333', '#33FF33', '#3333FF'], time = 0, length = 0; length < shares.length; length++) {
                var currentPie = time + shares[length] * this.pi2;
                ctx.fillStyle = rgb ? rgb[length] : colors[(length % 3) + 1]; /* legacy: red, green, blue (repeated past 3 teams) */
                ctx.beginPath();
                ctx.moveTo(100, 140);
                ctx.arc(100, 140, 80, time, currentPie, false);
                ctx.fill();
                time = currentPie;
            }
            this._lmPieDrawn = shares;
            this._lmPieDrawnRgb = rgb;
            this._lmPieDrawnScale = mincanvasWidth;
            cv._lmDrawn = (cv._lmDrawn || 0) + 1;
            cv._failed = false;
        },
        /* Low-profile danger-zone relief, not a raised collision wall. Both
         * annuli are wholly in the existing danger area. A partially clipped
         * circle keeps the existing exact danger fill rather than adding an
         * expensive clipping/raster pass or drawing outside the map. */
        _lmArena3dDanger(this: DrawRender2D, ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, l: number, t: number, r: number, b: number, color: string): void {
            if (!ctx || !this._lmArena3dReady() || !(Number.isFinite(x) && Number.isFinite(y) &&
                Number.isFinite(radius) && radius > 0 && Number.isFinite(l) && Number.isFinite(t) &&
                Number.isFinite(r) && Number.isFinite(b) && r > l && b > t) || typeof color !== 'string' || !color) return;
            const depth = this._lmArena3dDepth(20, radius * 2);
            if (!depth || x - radius - depth < l || y - radius - depth < t ||
                x + radius + depth > r || y + radius + depth > b) return;
            ctx.save();
            try {
                const alpha = ctx.globalAlpha;
                ctx.shadowBlur = 0;
                ctx.strokeStyle = color;
                ctx.lineWidth = depth / 2;
                ctx.globalAlpha = alpha * 0.32;
                ctx.beginPath(); ctx.arc(x, y, radius + depth / 4, 0, Math.PI * 2); ctx.stroke();
                ctx.globalAlpha = alpha * 0.14;
                ctx.beginPath(); ctx.arc(x, y, radius + depth * 0.75, 0, Math.PI * 2); ctx.stroke();
            } finally { ctx.restore(); }
        },
        drawBattleArea(ctx) {
            if (LM.battleRoyale.state) {
                if (this._lmPixiFeature?.(ctx, (c) => this.drawBattleArea(c))) return;
                this.drawDangerArea(ctx, LM.battleRoyale.x, LM.battleRoyale.y, LM.battleRoyale.radius, LM.mapMinX, LM.mapMinY, LM.mapMaxX - LM.mapMinX, LM.mapMaxY - LM.mapMinY, defaultSettings.dangerAreaColor, 0.25);
                if (LM.battleRoyale.radius !== LM.battleRoyale.maxRadius && LM.mapOffsetFixed) {
                    this._lmArena3dDanger(ctx, LM.battleRoyale.x, LM.battleRoyale.y, LM.battleRoyale.radius,
                        LM.mapMinX, LM.mapMinY, LM.mapMaxX, LM.mapMaxY, defaultSettings.dangerAreaColor);
                }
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
    });
    window._lmCore_render_2d_areas = true;
})();
