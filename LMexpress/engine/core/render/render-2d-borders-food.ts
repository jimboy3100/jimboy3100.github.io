// @ts-check
/* render-2d-borders-food.js: the Canvas2D ring, sectors, commander, map borders, virus range,
 * the view bounds (calMinMax) and food (drawFood, drawCachedFood).
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var LM = window.legendmod;
    var ogario = window.ogario;
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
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
        drawSectors(ctx, mapOffset, x, y, minX, minY, maxX, maxY, stroke, color, width, type) {
            /* (on a PixiJS stand-in: one feature, O1) */
            if (this._lmPixiFeature?.(ctx, (c) => this.drawSectors(c, mapOffset, x, y, minX, minY, maxX, maxY, stroke, color, width, type))) return;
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
                    var _customSector = type && defaultmapsettings.customBgSectorsSymbol ? String(defaultmapsettings.customBgSectorsSymbol) : '';
                    for (; ogarcopythelb < x; ogarcopythelb++) {
                        var application = _customSector || (String.fromCharCode(65 + length) + (ogarcopythelb + 1));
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
            /* the step of one frame at 60 fps (1 until the first second is counted: fps is 0) */
            var k = drawRender.fps > 0 ? 60 / drawRender.fps : 1;
            LM.cRadius += 7 * k;
            LM.cAngle += .007 * k;
            LM.cAngle1 -= .006 * k;
            LM.cAngle2 += .003 * k;
            if (2025 <= LM.cRadius) {
                LM.cAlpha *= 1 - (1 * k / 20);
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
        /* #252: use the existing linked 3D variants and context generation. This
         * preflight does not create resources or change the saved setting. */
        _lmArena3dReady(this: DrawRender2D): boolean {
            if (!defaultmapsettings.graphics3d) return false;
            const P = this._lmPixi as unknown as LmPixiCellState | null | undefined;
            const S = P && P.lm3d, gen = this._lmGlGen || 0;
            return !!(P && P.gl && !P.lost && P.state === 'ready' && S && !S.links && !S.fail &&
                S.gen === gen && P.lm3dBad !== gen && this._lmPixiActive() && !this._lmRawGlLost(P.gl));
        },
        /* World-space width with a screen-space ceiling and a distant LOD.
         * Never expand the gameplay boundary or allocate geometry per cell. */
        _lmArena3dDepth(this: DrawRender2D, width: number, span: number): number {
            const scale = this.scale;
            if (!(Number.isFinite(scale) && scale > 0 && Number.isFinite(width) && width > 0 &&
                Number.isFinite(span) && span > 0)) return 0;
            const depth = Math.min(140, Math.max(12, width * 1.8), 18 / scale, span * 0.06);
            return depth * scale >= 1.25 ? depth : 0;
        },
        /* The two bands form a bevel and a darker side face. The four mitered
         * quads of each band are disjoint, including their corners. They occupy
         * ONLY the exterior of the authoritative rectangle/circle. The original
         * border is still drawn afterwards at its original coordinates. */
        _lmArena3dBorder(this: DrawRender2D, ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, color: string, width: number, round: boolean): void {
            if (!ctx || !this._lmArena3dReady() || !(Number.isFinite(l) && Number.isFinite(t) &&
                Number.isFinite(r) && Number.isFinite(b) && r > l && b > t)) return;
            const span = Math.min(r - l, b - t);
            const depth = this._lmArena3dDepth(width, span);
            const lip = width / 2 + Math.max(width, 3 / this.scale) / 2;
            if (!depth || !Number.isFinite(lip) || lip > span * 0.1 || typeof color !== 'string' || !color) return;
            if (round && Math.abs((r - l) - (b - t)) > 1e-6 * Math.max(r - l, b - t)) return;
            if (this._lmPixiFeature?.(ctx, c => this._lmArena3dBorder(c, l, t, r, b, color, width, round))) return;
            ctx.save();
            try {
                const alpha = ctx.globalAlpha;
                ctx.shadowBlur = 0;
                ctx.fillStyle = color;
                ctx.strokeStyle = color;
                for (let band = 0; band < 2; band++) {
                    const inner = lip + (band ? depth * 0.55 : 0);
                    const outer = lip + (band ? depth : depth * 0.55);
                    if (round) {
                        const cx = l + (r - l) / 2, cy = t + (b - t) / 2;
                        const rr = (r - l) / 2 + (inner + outer) / 2;
                        ctx.lineWidth = outer - inner;
                        // Full annulus: no radial caps or fake edges in the arena.
                        ctx.globalAlpha = alpha * (band ? 0.18 : 0.36);
                        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
                        continue;
                    }
                    for (let side = 0; side < 4; side++) {
                        // CPU face cue uses Agent 5's light (-.3815,-.5220,-.7629),
                        // and the nominal bevel/side normal (30/70 degrees from upward).
                        const sideLight = side === 0 ? 0.5220 : side === 1 ? -0.3815 : side === 2 ? -0.5220 : 0.3815;
                        const diffuse = Math.max(0, 0.7629 * (band ? 0.342 : 0.866) + sideLight * (band ? 0.940 : 0.500));
                        ctx.globalAlpha = alpha * (band ? 0.10 + 0.18 * diffuse : 0.24 + 0.26 * diffuse);
                        ctx.beginPath();
                        if (side === 0) {
                            ctx.moveTo(l - inner, t - inner); ctx.lineTo(r + inner, t - inner);
                            ctx.lineTo(r + outer, t - outer); ctx.lineTo(l - outer, t - outer);
                        } else if (side === 1) {
                            ctx.moveTo(r + inner, t - inner); ctx.lineTo(r + inner, b + inner);
                            ctx.lineTo(r + outer, b + outer); ctx.lineTo(r + outer, t - outer);
                        } else if (side === 2) {
                            ctx.moveTo(r + inner, b + inner); ctx.lineTo(l - inner, b + inner);
                            ctx.lineTo(l - outer, b + outer); ctx.lineTo(r + outer, b + outer);
                        } else {
                            ctx.moveTo(l - inner, b + inner); ctx.lineTo(l - inner, t - inner);
                            ctx.lineTo(l - outer, t - outer); ctx.lineTo(l - outer, b + outer);
                        }
                        ctx.closePath(); ctx.fill();
                    }
                }
            } finally { ctx.restore(); }
        },
        /* TH-R01: the Theme slider (0..40) turns the border glow off with 0 (the plain border is
         * drawn); only a missing or invalid value takes the old fallback 15 (Canvas2D, its PixiJS
         * preflight). */
        _lmBorderGlowBlur(): number {
            /* the settings' number reader (map-settings.js): a number or a numeric string; null, '', true
             * or false are invalid too, not 0 or 1 (#211 review) */
            var b = lmSchemaNumber(defaultSettings.borderGlowSize);
            return b !== undefined && b >= 0 ? b : 15;
        },
        drawMapBorders(ctx, macros, text, x1, x0, y0, radius, canvas) {
            if (this._lmPixiFeature?.(ctx, (c) => this.drawMapBorders(c, macros, text, x1, x0, y0, radius, canvas))) return;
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
                /* glow size 0: the plain border, as with the glow off (no shadow pass, no glow layer) */
                var _glowBlur = defaultmapsettings.borderGlow ? this._lmBorderGlowBlur() : 0;
                if (_glowBlur > 0) {
                    ctx.shadowBlur = _glowBlur;
                    ctx.shadowColor = defaultSettings.borderGlowColor || ctx.strokeStyle;
                    if (typeof _pxBorder._lmBorderShadow === 'function' && !_pxBorder._lmBorderShadow(text, x1, x0, y0)) {
                        ctx.shadowBlur = 0;
                        /* PixiJS: in the map layer all the same (_lmPxRasterIn), not on the bridge over it */
                        if (this._lmPixi && this._lmPxRasterIn(1, (bc) => this.drawMapBorders(bc, macros, text, x1, x0, y0, radius, canvas))) return;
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

        drawVirusesRange(t, e, i) {
            if (!e || !e.length) return;
            if (this._lmPixiFeature?.(t, (c) => this.drawVirusesRange(c, e, i))) return;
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
            /* the pellets' own box (lmFoodBoxNow: _lmFoodBox, kept between frames, grown as pellets come,
             * made again when one on its edge goes; the one scan of it); the camera point is added each frame.
             * The hide step reads the box without that point (lmMainSrvView) */
            if (typeof lmFoodBoxNow !== 'function') {
                LM.srvViewMinX = LM.srvViewMinY = LM.srvViewMaxX = LM.srvViewMaxY = NaN;
                return;
            }
            var B = lmFoodBoxNow(food);
            var minX = B.x0 < tempX ? B.x0 : tempX, maxX = B.x1 > tempX ? B.x1 : tempX;
            var minY = B.y0 < tempY ? B.y0 : tempY, maxY = B.y1 > tempY ? B.y1 : tempY;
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
            if ((!LM.multiBoxPlayerExists || LM.play) && minX < c2 && maxX > c0 && minY < c3 && maxY > c1) {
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
        /** Auto hide food, at each drawFood (#141 item 1): follows the current mass of the player
         * you control (lmActiveUnit: P1, or the focused multibox unit), both ways. Over 1000 the
         * shown food is hidden (foodIsHidden, _lmFoodAutoHid); below 950 (a small gap: no flicker
         * around 1000) the food it hid is shown again. Only its own hiding is undone: food the
         * player hid (setShowFood clears _lmFoodAutoHid) stays hidden, and food the player showed
         * again after it was hidden (foodIsHidden still set) is not hidden again in that life. No
         * player alive to control (spectating, the menu): nothing changes (onSpectate / onPlay). */
        _lmAutoHideFood(this: DrawRender2D) {
            if (!defaultmapsettings.autoHideFood) return;
            var u = typeof lmActiveUnit === 'function' ? lmActiveUnit() : null;
            if (!u || !u.playing) return;
            if (u.mass > 1000) {
                if (LM.showFood && !LM.foodIsHidden) {
                    LM.showFood = false;
                    LM.foodIsHidden = true;
                    LM._lmFoodAutoHid = true;
                }
            } else if (u.mass < 950 && LM._lmFoodAutoHid && !LM.showFood) {
                LM.showFood = true;
                LM.foodIsHidden = false;
                LM._lmFoodAutoHid = false;
            }
        },
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawFood(this: DrawRender2D) {
            /* the PixiJS grid and food layers started this frame (clearWebGLGrid), and nothing under
             * the food on #canvas yet: the food may go on the PixiJS food layer (below the #canvas
             * bridge, as Expanding Land's). Not started after a frame with GPU food: started here. */
            var _lmGlClear = this._lmGridGlClear, _lmUnder = this._lmFoodUnder;
            if (!_lmGlClear && this._lmFoodGpuLast) this.clearWebGLGrid();
            this._lmGridGlClear = this._lmFoodUnder = this._lmFoodGpuLast = false;

            this._lmAutoHideFood();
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
             * The Expanding Land implementation instead uses the PixiJS
             * food layer, BELOW the cells.
             *
             * Therefore:
             *
             *      food
             *          ↓
             *      the PixiJS food layer
             *          ↓
             *      the cells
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
                    .drawPixiLegendWorldMapFood ===
                    'function'
            ) {
                try {
                    if (
                        this
                            .drawPixiLegendWorldMapFood(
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


            /* every other server: the same food on the PixiJS food mesh where it can be (drawPixiFoodList), else Canvas */
            if (!_elDeformedFood && _lmGlClear && !_lmUnder && this._lmFoodGpuOk()) {
                var _lmGpuFood = false;
                try {
                    _lmGpuFood = this.drawPixiFoodList(_lmDrawFood);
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
                            _lmDoOk = this.drawPixiFoodList(_lmDoGpu);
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
                    if (!f || f.invisible || f._lmFoodEaten) continue;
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
                    if (!f || f.invisible || f._lmFoodEaten) continue;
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
    });
    window._lmCore_render_2d_borders_food = true;
})();
