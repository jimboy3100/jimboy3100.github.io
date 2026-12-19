// @ts-check
/* render-2d-borders-food.js: the Canvas2D ring, sectors, map borders, virus range,
 * the view bounds (calMinMax) and food (drawFood, drawCachedFood).
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 * (#266 FX-RENDER-26: the spawn "commander" painters, off since the owner disabled spawn effects,
 * and their flags are removed.)
 */
(function () {
    var LM = window.legendmod;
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
        /* Three exterior bands form an inner bevel, top cap and darker outer face. The four mitered
         * quads of each band are disjoint, including their corners. They occupy
         * ONLY the exterior of the authoritative rectangle/circle. The original
         * border is still drawn afterwards at its original coordinates. */
        _lmArena3dBorder(this: DrawRender2D, ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, color: string, width: number, round: boolean, projection?: LmWorldProjection): void {
            if (!ctx || !this._lmArena3dReady() || !(Number.isFinite(l) && Number.isFinite(t) &&
                Number.isFinite(r) && Number.isFinite(b) && r > l && b > t)) return;
            const span = Math.min(r - l, b - t);
            const depth = this._lmArena3dDepth(width * 1.5, span);
            const lip = width / 2 + Math.max(width, 3 / this.scale) / 2;
            if (!depth || !Number.isFinite(lip) || lip > span * 0.1 || typeof color !== 'string' || !color) return;
            if (round && Math.abs((r - l) - (b - t)) > 1e-6 * Math.max(r - l, b - t)) return;
            const rgba = lmColorRgba(color);
            if (!rgba || rgba[3] <= 0) return;
            if (this._lmPixiFeature?.(ctx, c => this._lmArena3dBorder(c, l, t, r, b, color, width, round, projection))) return;
            if (projection && projection.sp > 0) {
                this._lmArena3dRaisedWall(ctx, l,t,r,b,lip,depth,rgba,round,projection);
                return;
            }
            ctx.save();
            try {
                const alpha = ctx.globalAlpha;
                ctx.shadowBlur = 0;
                /* the floor's light (#252): the wall's shadow and the room's falloff reach well onto the floor,
                 * the same upper-left-heavy shape as the contact line, wider and fainter; drawn over the theme's floor
                 * only inside the arena, so the background and grid show through */
                this._lmArena3dContact(ctx, l, t, r, b, width, depth * 3.2, round, alpha * rgba[3] * 0.32);
                this._lmArena3dContact(ctx, l, t, r, b, width, depth, round, alpha * rgba[3]);
                // Lighting changes material RGB, never theme opacity.
                const shade = (band: number, light: number): string => {
                    const k = band === 0 ? 0.78 - 0.28 * light : band === 1 ? 0.98 : 0.50 + 0.32 * light;
                    const lift = band === 0 ? 0.05 : band === 1 ? 0.12 : 0.02;
                    const ch = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v * k + (1 - v) * lift)));
                    return 'rgb(' + ch(rgba[0]) + ',' + ch(rgba[1]) + ',' + ch(rgba[2]) + ')';
                };
                const cx = (l + r) / 2, cy = (t + b) / 2, radius = (r - l) / 2;
                const px = ctx as LmPixiCtx2D;
                if (round && typeof px._lmWaveStroke === 'function') {
                    // One continuous annulus in the existing batch.
                    const c = [rgba[0], rgba[1], rgba[2], rgba[3]];
                    px._lmWaveStroke(cx, cy, radius + lip + depth / 2, depth, -1, -1, c, c);
                    this._lmArena3dBevel(ctx, l, t, r, b, lip, depth, rgba, true, alpha * rgba[3]);
                    this._lmArena3dGlow(ctx, l, t, r, b, lip, depth, rgba, true, alpha * rgba[3]);
                    this._lmArena3dWear(ctx, l, t, r, b, lip, depth, true, alpha * rgba[3]);
                    return;
                }
                ctx.globalAlpha = alpha * rgba[3];
                for (let band = 0; band < 3; band++) {
                    const inner = lip + depth * (band === 0 ? 0 : band === 1 ? 0.22 : 0.65);
                    const outer = lip + depth * (band === 0 ? 0.22 : band === 1 ? 0.65 : 1);
                    if (round) {
                        const rr = radius + (inner + outer) / 2;
                        ctx.lineWidth = outer - inner;
                        if (band === 1) ctx.strokeStyle = shade(band, 0);
                        else {
                            const m = Math.hypot(0.3815, 0.5220), dx = -0.3815 / m * rr, dy = -0.5220 / m * rr;
                            const g = ctx.createLinearGradient(cx + dx, cy + dy, cx - dx, cy - dy);
                            g.addColorStop(0, shade(band, m)); g.addColorStop(1, shade(band, -m));
                            ctx.strokeStyle = g;
                        }
                        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
                        continue;
                    }
                    for (let side = 0; side < 4; side++) {
                        const sideLight = side === 0 ? 0.5220 : side === 1 ? -0.3815 : side === 2 ? -0.5220 : 0.3815;
                        ctx.fillStyle = shade(band, sideLight);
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
                this._lmArena3dBevel(ctx, l, t, r, b, lip, depth, rgba, round, alpha * rgba[3]);
                this._lmArena3dGlow(ctx, l, t, r, b, lip, depth, rgba, round, alpha * rgba[3]);
                this._lmArena3dWear(ctx, l, t, r, b, lip, depth, round, alpha * rgba[3]);
            } finally { ctx.restore(); }
        },
        /* #252 section 8: the bevel highlight along the wall's top edge (where the inner bevel meets the cap): a thin
         * light line of the wall's own colour lifted toward white, strongest where the wall faces the shared light
         * (from the upper left, the same direction as the band shading and the contact shadow) and a faint rim
         * elsewhere. One fill colour, the strength in globalAlpha, no allocation: four mitered quads, or a ring of
         * 48 short quads. Drawn after the slab, inside the exterior band like the slab itself. */
        _lmArena3dBevel(this: DrawRender2D, ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, lip: number, depth: number, rgba: readonly number[], round: boolean, alpha: number): void {
            if (!(alpha > 0)) return;
            const w = Math.max(depth * 0.08, 1 / this.scale), inner = lip + depth * 0.22 - w * 0.3, outer = inner + w;
            const ch = (v: number): number => Math.round(255 * (v * 0.35 + 0.65));
            ctx.fillStyle = 'rgb(' + ch(rgba[0]!) + ',' + ch(rgba[1]!) + ',' + ch(rgba[2]!) + ')';
            const m = Math.hypot(0.3815, 0.5220), lx = -0.3815 / m, ly = -0.5220 / m;
            const strength = (light: number): number => Math.min(1, alpha * (0.14 + 0.62 * (light > 0 ? light : 0)));
            if (round) {
                const cx = (l + r) / 2, cy = (t + b) / 2, radius = (r - l) / 2, n = 48, ri = radius + inner, ro = radius + outer;
                for (let i = 0; i < n; i++) {
                    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, am = (a0 + a1) / 2;
                    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
                    ctx.globalAlpha = strength(Math.cos(am) * lx + Math.sin(am) * ly);
                    ctx.beginPath();
                    ctx.moveTo(cx + c0 * ri, cy + s0 * ri); ctx.lineTo(cx + c1 * ri, cy + s1 * ri);
                    ctx.lineTo(cx + c1 * ro, cy + s1 * ro); ctx.lineTo(cx + c0 * ro, cy + s0 * ro);
                    ctx.closePath(); ctx.fill();
                }
                return;
            }
            for (let side = 0; side < 4; side++) {
                ctx.globalAlpha = strength((side === 0 ? 0.5220 : side === 1 ? -0.3815 : side === 2 ? -0.5220 : 0.3815) / m);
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
        },
        /* #252 section 8: the emissive glow strip along the wall's top (the middle of the cap band): the theme border colour
         * lifted toward white, a wide faint strip under a narrow brighter one, the same all round (it is a light of its own, not
         * lit by the shared one). A round wall is two annuli of the existing batch, a rectangular one two sets of four mitered
         * quads; one fill colour, the strength in globalAlpha, shared scratch colours, no allocation per frame. */
        _lmArena3dGlow(this: DrawRender2D, ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, lip: number, depth: number, rgba: readonly number[], round: boolean, alpha: number): void {
            if (!(alpha > 0) || !this._lmArena3dWallInView(l, t, r, b, lip + depth)) return;
            const mid = lip + depth * 0.43, w = Math.max(depth * 0.16, 1.5 / this.scale);
            const ch = (v: number): number => Math.round(255 * (v * 0.4 + 0.6));
            const px = ctx as LmPixiCtx2D;
            /* one shared colour, made on first use (no allocation per frame) */
            const gc = (this._lmArenaGlowC ||= [1, 1, 1, 0]);
            for (let pass = 0; pass < 2; pass++) {
                const ww = pass === 0 ? w * 2.6 : w, a = Math.min(1, alpha * (pass === 0 ? 0.1 : 0.3));
                if (round && typeof px._lmWaveStroke === 'function') {
                    gc[0] = ch(rgba[0]!) / 255; gc[1] = ch(rgba[1]!) / 255; gc[2] = ch(rgba[2]!) / 255; gc[3] = a;
                    ctx.globalAlpha = 1;
                    px._lmWaveStroke((l + r) / 2, (t + b) / 2, (r - l) / 2 + mid, ww, -1, -1, gc, gc);
                    continue;
                }
                ctx.fillStyle = 'rgb(' + ch(rgba[0]!) + ',' + ch(rgba[1]!) + ',' + ch(rgba[2]!) + ')';
                ctx.globalAlpha = a;
                this._lmArena3dBand(ctx, l, t, r, b, mid - ww / 2, mid + ww / 2, round);
            }
        },
        /* false when the whole view lies inside the playable area by more than `reach` (the wall's outer extent): the glow and
         * wear are exterior-only, so nothing of them can show and their per-frame path work is skipped. True when unsure. */
        _lmArena3dWallInView(this: DrawRender2D, l: number, t: number, r: number, b: number, reach: number): boolean {
            const sc = this.scale, cw = this.canvasWidth, ch = this.canvasHeight;
            if (!(sc > 0 && cw > 0 && ch > 0)) return true;
            const vx = this.camX != null ? this.camX : LM.viewX, vy = this.camY != null ? this.camY : LM.viewY;
            if (!Number.isFinite(vx) || !Number.isFinite(vy)) return true;
            const hw = cw / sc / 2 + reach, hh = ch / sc / 2 + reach;
            return vx - hw < l || vx + hw > r || vy - hh < t || vy + hh > b;
        },
        /* the exterior ring between two offsets from the playable edge as one filled path: four mitered quads, or (a round wall without
         * the batch's annulus) a 48-gon ring. No allocation. */
        _lmArena3dBand(this: DrawRender2D, ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, inner: number, outer: number, round: boolean): void {
            ctx.beginPath();
            if (round) {
                const cx = (l + r) / 2, cy = (t + b) / 2, radius = (r - l) / 2, n = 48;
                for (let i = 0; i < n; i++) {
                    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
                    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
                    ctx.moveTo(cx + c0 * (radius + inner), cy + s0 * (radius + inner)); ctx.lineTo(cx + c1 * (radius + inner), cy + s1 * (radius + inner));
                    ctx.lineTo(cx + c1 * (radius + outer), cy + s1 * (radius + outer)); ctx.lineTo(cx + c0 * (radius + outer), cy + s0 * (radius + outer));
                    ctx.closePath();
                }
            } else {
                ctx.moveTo(l - inner, t - inner); ctx.lineTo(r + inner, t - inner); ctx.lineTo(r + outer, t - outer); ctx.lineTo(l - outer, t - outer); ctx.closePath();
                ctx.moveTo(r + inner, t - inner); ctx.lineTo(r + inner, b + inner); ctx.lineTo(r + outer, b + outer); ctx.lineTo(r + outer, t - outer); ctx.closePath();
                ctx.moveTo(r + inner, b + inner); ctx.lineTo(l - inner, b + inner); ctx.lineTo(l - outer, b + outer); ctx.lineTo(r + outer, b + outer); ctx.closePath();
                ctx.moveTo(l - inner, b + inner); ctx.lineTo(l - inner, t - inner); ctx.lineTo(l - outer, t - outer); ctx.lineTo(l - outer, b + outer); ctx.closePath();
            }
            ctx.fill();
        },
        /* #252 section 8: light procedural wear on the wall slab: up to 96 short dark scuffs across the cap band, at fixed places
         * (a golden-ratio sequence along the perimeter, so they never move or flicker with the camera, and the same for the
         * same map), each a slanted quad. All in one path with one fill colour and a faint alpha. No allocation. */
        _lmArena3dWear(this: DrawRender2D, ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, lip: number, depth: number, round: boolean, alpha: number): void {
            if (!(alpha > 0) || depth * this.scale < 4 || !this._lmArena3dWallInView(l, t, r, b, lip + depth)) return;
            const w = r - l, h = b - t, perim = round ? Math.PI * w : 2 * (w + h);
            const n = Math.min(96, Math.floor(perim / (depth * 6)));
            if (n < 1) return;
            const len = depth * 1.6, d0 = lip + depth * 0.25, d1 = lip + depth * 0.62;
            ctx.fillStyle = 'rgb(0,0,0)';
            ctx.globalAlpha = Math.min(1, alpha * 0.16);
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
                const u = (i * 0.6180339887 + 0.137) % 1, k = 0.6 + 0.8 * ((i * 0.7548776662 + 0.31) % 1), e = len * k;
                if (round) {
                    const cx = (l + r) / 2, cy = (t + b) / 2, radius = w / 2, a0 = u * Math.PI * 2, a1 = a0 + e / (radius + d0) * 0.6;
                    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
                    ctx.moveTo(cx + c0 * (radius + d0), cy + s0 * (radius + d0)); ctx.lineTo(cx + c1 * (radius + d0 + (d1 - d0) * 0.3), cy + s1 * (radius + d0 + (d1 - d0) * 0.3));
                    ctx.lineTo(cx + c1 * (radius + d1), cy + s1 * (radius + d1)); ctx.lineTo(cx + c0 * (radius + d0 + (d1 - d0) * 0.7), cy + s0 * (radius + d0 + (d1 - d0) * 0.7));
                    ctx.closePath();
                    continue;
                }
                let s = u * perim;
                const side = s < w ? 0 : s < w + h ? 1 : s < 2 * w + h ? 2 : 3;
                if (side === 0) { ctx.moveTo(l + s, t - d0); ctx.lineTo(l + s + e, t - d0 - (d1 - d0) * 0.3); ctx.lineTo(l + s + e * 0.7, t - d1); ctx.lineTo(l + s - e * 0.3, t - d0 - (d1 - d0) * 0.7); }
                else if (side === 1) { s -= w; ctx.moveTo(r + d0, t + s); ctx.lineTo(r + d0 + (d1 - d0) * 0.3, t + s + e); ctx.lineTo(r + d1, t + s + e * 0.7); ctx.lineTo(r + d0 + (d1 - d0) * 0.7, t + s - e * 0.3); }
                else if (side === 2) { s -= w + h; ctx.moveTo(r - s, b + d0); ctx.lineTo(r - s - e, b + d0 + (d1 - d0) * 0.3); ctx.lineTo(r - s - e * 0.7, b + d1); ctx.lineTo(r - s + e * 0.3, b + d0 + (d1 - d0) * 0.7); }
                else { s -= 2 * w + h; ctx.moveTo(l - d0, b - s); ctx.lineTo(l - d0 - (d1 - d0) * 0.3, b - s - e); ctx.lineTo(l - d1, b - s - e * 0.7); ctx.lineTo(l - d0 - (d1 - d0) * 0.7, b - s + e * 0.3); }
                ctx.closePath();
            }
            ctx.fill();
        },
        /* #252 section 8: where the wall meets the floor. A soft dark contact line (ambient occlusion) on the arena floor
         * just inside the playable edge, wider on the walls the shared light (from the upper left) shades the floor behind
         * (top and left) and short on the others. Drawn before the wall slab and the border, which cover its outer edge;
         * the playable edge itself is untouched. A round wall is one gradient annulus of the existing batch (centre shifted
         * along the light), a rectangular one four mitered gradient quads. */
        _lmArena3dContact(this: DrawRender2D, ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, width: number, depth: number, round: boolean, alpha: number): void {
            const ao = depth * 0.8, shift = Math.min(ao * 0.3, width * 0.25), a = Math.min(1, alpha) * 0.34;
            if (!(ao > 0 && a > 0)) return;
            const dark = 'rgba(0,0,0,' + a + ')', clear = 'rgba(0,0,0,0)';
            if (round) {
                const radius = (r - l) / 2, cx = (l + r) / 2 + shift * 0.6, cy = (t + b) / 2 + shift * 0.8;
                const px = ctx as LmPixiCtx2D;
                if (typeof px._lmWaveStroke === 'function') {
                    const inner = radius - ao, outer = radius + shift;
                    px._lmWaveStroke(cx, cy, (inner + outer) / 2, outer - inner, inner, outer, [0, 0, 0, 0], [0, 0, 0, a]);
                    return;
                }
                const g = ctx.createRadialGradient(cx, cy, radius - ao, cx, cy, radius + shift);
                g.addColorStop(0, clear); g.addColorStop(1, dark);
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.arc(cx, cy, radius + shift, 0, Math.PI * 2); ctx.arc(cx, cy, radius - ao, 0, Math.PI * 2, true); ctx.fill();
                return;
            }
            const wT = ao * 1.25, wL = ao * 1.25, wB = ao * 0.5, wR = ao * 0.5;
            const strip = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, w: number, qx: number[], qy: number[]): void => {
                const g = ctx.createLinearGradient(x0, y0, x1 + nx * w, y1 + ny * w);
                g.addColorStop(0, dark); g.addColorStop(1, clear);
                ctx.fillStyle = g;
                ctx.beginPath(); ctx.moveTo(qx[0]!, qy[0]!);
                for (let i = 1; i < 4; i++) ctx.lineTo(qx[i]!, qy[i]!);
                ctx.closePath(); ctx.fill();
            };
            strip(l, t, l, t, 0, 1, wT, [l, r, r - wR, l + wL], [t, t, t + wT, t + wT]);
            strip(r, t, r, t, -1, 0, wR, [r, r, r - wR, r - wR], [t, b, b - wB, t + wT]);
            strip(l, b, l, b, 0, -1, wB, [r, l, l + wL, r - wR], [b, b, b - wB, b - wB]);
            strip(l, t, l, t, 1, 0, wL, [l, l, l + wL, l + wL], [b, t, t + wT, b - wB]);
        },
        /* #252 experimental extruded wall via the existing convex-fill adapter.
         * Ordinary gameplay supplies no projection. Emit visible vertical faces and cap. */
        _lmArena3dRaisedWall(this: DrawRender2D, ctx: CanvasRenderingContext2D, l: number, t: number, r: number, b: number, lip: number, depth: number, rgba: readonly number[], round: boolean, projection: LmWorldProjection): void {
            const p = projection, cx = (l+r)/2, cy = (t+b)/2, radius = (r-l)/2;
            if (!(p.sp > 0 && p.cp > 0 && Number.isFinite(p.scale) && p.scale > 0)) return;
            const h = Math.min(depth * 1.5, 24 / (p.scale * p.sp), Math.min(r-l,b-t) * p.cp / (4*p.sp));
            const ri = radius+lip, ro = ri+depth;
            const n = round ? Math.min(128, Math.max(32, Math.ceil(Math.PI * Math.sqrt(Math.max(1,ro*p.scale))))) : 4;
            const inside: {x:number;y:number}[] = [], outside: {x:number;y:number}[] = [];
            for (let i=0;i<n;i++) {
                if (round) {
                    const a = i * Math.PI*2/n;
                    inside.push({x:cx+ri*Math.cos(a),y:cy+ri*Math.sin(a)});
                    outside.push({x:cx+ro*Math.cos(a),y:cy+ro*Math.sin(a)});
                } else {
                    const x = i===0 || i===3 ? l : r, y = i<2 ? t : b;
                    const sx = i===0 || i===3 ? -1 : 1, sy = i<2 ? -1 : 1;
                    inside.push({x:x+sx*lip,y:y+sy*lip});
                    outside.push({x:x+sx*(lip+depth),y:y+sy*(lip+depth)});
                }
            }
            const color = (light: number): string => {
                const channel = (v: number): number => Math.round(255*Math.sqrt(Math.min(1,Math.max(0,v*v*light+0.006))));
                return 'rgb('+channel(rgba[0] ?? 0)+','+channel(rgba[1] ?? 0)+','+channel(rgba[2] ?? 0)+')';
            };
            const trace = (a: {x:number;y:number}, az: number, b0: {x:number;y:number}, bz: number, c: {x:number;y:number}, cz: number, d: {x:number;y:number}, dz: number): void => {
                ctx.moveTo(a.x,p.projectY(a.y,az)); ctx.lineTo(b0.x,p.projectY(b0.y,bz));
                ctx.lineTo(c.x,p.projectY(c.y,cz)); ctx.lineTo(d.x,p.projectY(d.y,dz));
                ctx.closePath();
            };
            const quad = (a: {x:number;y:number}, az: number, b0: {x:number;y:number}, bz: number, c: {x:number;y:number}, cz: number, d: {x:number;y:number}, dz: number, light: number): void => {
                ctx.fillStyle = color(light); ctx.beginPath(); trace(a,az,b0,bz,c,cz,d,dz); ctx.fill();
            };
            ctx.save();
            try {
                ctx.shadowBlur=0; ctx.globalAlpha *= rgba[3] ?? 0;
                // The +Y-facing viewer sees outward +Y and inward -Y perimeter
                // faces. Vertices carry actual 0/h heights, not screen-space offsets.
                let pendingColor = '';
                const face = (a: {x:number;y:number}, b0: {x:number;y:number}, light: number): void => {
                    if (!round) {quad(a,0,b0,0,b0,h,a,h,light); return;}
                    const nextColor = color(light);
                    if (nextColor !== pendingColor) {
                        if (pendingColor) ctx.fill();
                        pendingColor = nextColor; ctx.fillStyle = nextColor; ctx.beginPath();
                    }
                    trace(a,0,b0,0,b0,h,a,h);
                };
                for (let i=0;i<n;i++) {
                    const j=(i+1)%n, a=outside[i]!, b0=outside[j]!, ai=inside[i]!, bi=inside[j]!;
                    const dx=b0.x-a.x,dy=b0.y-a.y,len=Math.hypot(dx,dy);
                    if (!(len>0)) continue;
                    const nx=dy/len, ny=-dx/len;
                    if(ny>1e-8) face(a,b0,0.28+0.55*Math.max(0,-0.3815*nx-0.5220*ny));
                    else if(ny < -1e-8) face(bi,ai,0.28+0.55*Math.max(0,0.3815*nx+0.5220*ny));
                }
                if (pendingColor) ctx.fill();
                // A coplanar circular cap is one compound fill, not N separately
                // antialiased paint operations. The native adapter triangulates its convex subpaths.
                if (round) {ctx.fillStyle=color(0.95); ctx.beginPath();}
                for(let i=0;i<n;i++){
                    const j=(i+1)%n;
                    if(round) trace(inside[i]!,h,inside[j]!,h,outside[j]!,h,outside[i]!,h);
                    else quad(inside[i]!,h,inside[j]!,h,outside[j]!,h,outside[i]!,h,0.95);
                }
                if (round) ctx.fill();
            } finally {ctx.restore();}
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
         * shown food is hidden (_lmFoodAutoHid, and foodIsHidden for this life); below 950 (a small
         * gap: no flicker around 1000) the food it hid is shown again. It never writes the
         * player's choice LM.showFood (#266 FX-RENDER-18): the food drawn is showFood && !_lmFoodAutoHid
         * (drawFood). Food the player hid stays hidden, and food the player showed again after
         * it was hidden (setShowFood clears _lmFoodAutoHid, foodIsHidden still set) is not hidden
         * again in that life. No player alive to control (spectating, the menu): nothing changes
         * (onSpectate / onPlay). */
        _lmAutoHideFood(this: DrawRender2D) {
            if (!defaultmapsettings.autoHideFood) return;
            var u = typeof lmActiveUnit === 'function' ? lmActiveUnit() : null;
            if (!u || !u.playing) return;
            /* #270 VIS-02: foodIsHidden (this life's hide, or food shown again over it) is the focused
             * player's: another player focused starts from its own mass (the Show Food choice stays global) */
            if (LM._lmFoodHidOf !== u.number) {
                LM._lmFoodHidOf = u.number;
                if (!LM._lmFoodAutoHid) LM.foodIsHidden = false;
            }
            if (u.mass > 1000) {
                if (LM.showFood && !LM._lmFoodAutoHid && !LM.foodIsHidden) {
                    LM.foodIsHidden = true;
                    LM._lmFoodAutoHid = true;
                }
            } else if (u.mass < 950 && LM._lmFoodAutoHid) {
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
            /* the food shown: the player's choice, unless Auto hide food hides it now */
            if (!LM.showFood || LM._lmFoodAutoHid) {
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
