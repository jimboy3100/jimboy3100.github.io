// @ts-check
/* render-2d-pixi-draw.js: the typed paint methods of the stand-in 2D context (_lmPixiInstallDraw),
 * installed on its prototype.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        /* Shared typed paint methods, installed on the original stand-in prototype. */
        _lmPixiInstallDraw(LP: LmFxDrawContext): void {
            const R0 = this;
            function lmPxRgba(c: LmFxPaint | number): number[] | null { return typeof c === "string" ? R0._lmPixiRgba(c) : null; }
            function lmPxRemovedVolumetricVirus(ctx: LmFxDrawContext, cell: LmCell, look: LmRemovedLook, stroke: boolean,
                s: LmFxSubpath, c: number[], alpha: number): boolean {
                var slot = look.virusVolumetric, ms = defaultmapsettings, ds = defaultSettings;
                if (!slot || slot.fillMesh.destroyed || slot.strokeMesh.destroyed ||
                    !cell.removed || !cell.isVirus || ctx.into || ctx._clip || ctx._removedTint ||
                    ctx.globalCompositeOperation !== 'source-over' ||
                    (ctx.filter && ctx.filter !== 'none')) return false;
                var k = ctx._lmRemovedK();
                if (!(k > 0 && Number.isFinite(k))) return false;
                var R = ctx.R, P = R._lmPixi as (LmPixiState & LmPixiCellState) | null;
                if (!P || typeof R._lmPixiRemovedVirusEligible !== 'function' || !R._lmPixiRemovedVirusEligible(P)) return false;
                var wx: number, wy: number, wr: number;
                if (s.circ && s.only) {
                    wx = s.circ[0]; wy = s.circ[1]; wr = s.circ[2];
                } else if (stroke) {
                    wx = ctx._tx(cell.x, cell.y); wy = ctx._ty(cell.x, cell.y); wr = cell.size * k;
                } else return false;
                if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(wr) || wr < 0) return false;
                if (wr === 0) return true;
                var lw = 0;
                if (stroke) {
                    lw = +ctx.lineWidth;
                    if (!(lw > 0 && Number.isFinite(lw))) return false;
                } else {
                    ctx._lmRemovedShadow(wx, wy, wr, alpha);
                }
                var sh = ctx._removedShadow;
                if (stroke && !ms.virusGlow && (ctx.shadowBlur || ctx.shadowOffsetX || ctx.shadowOffsetY) && !sh) return false;
                ctx._close();
                R._lmPixiFxView(P);
                var u = slot.u.uniforms;
                u.u_center[0] = wx; u.u_center[1] = wy; u.u_radius = wr;
                u.u_virusSpikesEnabled = ms.virusSpikes ? 1 : 0;
                u.u_virusSpikesRatio = Math.max(0.001, +ds.virusSpikesRatio || 0.46) / k;
                u.u_virusPhase = cell._lm3d?.virusPhase || 0;
                /* #252 section 8: a virus eaten by a cell folds its spikes in over its eat glide (the real eat time,
                 * _lmEatenT, and the glide's length): the spike height eases to 0 while the virus slides into the eater */
                var fold = _virusSwallowFold(cell);
                u.u_virusSpikesSize = Math.max(0, +ds.virusSpikesSize || 0) * k * fold;
                var px = (R.scale || 1) * (((P.canvas && P.canvas.width) || R.canvasWidth || 1) / (R.canvasWidth || 1));
                if (!stroke) {
                    u.u_fill[0] = c[0]!; u.u_fill[1] = c[1]!; u.u_fill[2] = c[2]!; u.u_fill[3] = alpha;
                    u.u_virusStrokeWidth = Math.max(0, +ds.virusStrokeSize || 0) * k;
                    if (ms.virusGlow) {
                        u.u_virusGlowEnabled = 1;
                        u.u_virusGlowSize = Math.max(0, +ds.virusGlowSize || 0) * k;
                        if (typeof R._lmPixiVirusGlowShift === 'function') R._lmPixiVirusGlowShift(u.u_glowShift, px);
                        else { u.u_glowShift[0] = 0; u.u_glowShift[1] = 0; }
                    } else if (sh && sh.color[3]! > 0 && (sh.blur > 0 || sh.ox !== 0 || sh.oy !== 0)) {
                        u.u_virusGlowEnabled = 2;
                        u.u_virusGlowSize = sh.blur;
                        u.u_glowShift[0] = sh.ox / sh.px; u.u_glowShift[1] = sh.oy / sh.px;
                    } else {
                        u.u_virusGlowEnabled = 0; u.u_virusGlowSize = 0;
                        u.u_glowShift[0] = 0; u.u_glowShift[1] = 0;
                    }
                    slot.u.update();
                    slot.fillMesh.visible = true;
                    R._lmPxAdd(ctx.L.c, slot.fillMesh);
                    return true;
                }
                u.u_stroke[0] = c[0]!; u.u_stroke[1] = c[1]!; u.u_stroke[2] = c[2]!; u.u_stroke[3] = alpha;
                u.u_virusStrokeWidth = lw * k;
                if (ms.virusGlow) {
                    var gc = lmPxRgba(ctx.shadowColor) || (look.glow ? look.glow.color : null);
                    var gb = Number.isFinite(ctx.shadowBlur) && ctx.shadowBlur >= 0 ? ctx.shadowBlur : (look.glow ? look.glow.blur : 0);
                    if (gc && gb > 0) {
                        u.u_virusGlowEnabled = 1; u.u_virusGlowSize = gb * k;
                        u.u_glow[0] = gc[0]!; u.u_glow[1] = gc[1]!; u.u_glow[2] = gc[2]!; u.u_glow[3] = gc[3]! * ctx.globalAlpha * 0.45;
                        if (typeof R._lmPixiVirusGlowShift === 'function') R._lmPixiVirusGlowShift(u.u_glowShift, px);
                        else { u.u_glowShift[0] = 0; u.u_glowShift[1] = 0; }
                    } else {
                        u.u_virusGlowEnabled = 0; u.u_virusGlowSize = 0;
                        u.u_glow[0] = u.u_glow[1] = u.u_glow[2] = u.u_glow[3] = 0;
                        u.u_glowShift[0] = 0; u.u_glowShift[1] = 0;
                    }
                } else if (sh && sh.color[3]! > 0 && (sh.blur > 0 || sh.ox !== 0 || sh.oy !== 0)) {
                    u.u_virusGlowEnabled = 2; u.u_virusGlowSize = sh.blur;
                    u.u_glow[0] = sh.color[0]!; u.u_glow[1] = sh.color[1]!; u.u_glow[2] = sh.color[2]!; u.u_glow[3] = sh.color[3]! * ctx.globalAlpha;
                    u.u_glowShift[0] = sh.ox / sh.px; u.u_glowShift[1] = sh.oy / sh.px;
                } else {
                    u.u_virusGlowEnabled = 0; u.u_virusGlowSize = 0;
                    u.u_glow[0] = u.u_glow[1] = u.u_glow[2] = u.u_glow[3] = 0;
                    u.u_glowShift[0] = 0; u.u_glowShift[1] = 0;
                }
                slot.u.update();
                slot.strokeMesh.visible = true;
                R._lmPxAdd(ctx.L.c, slot.strokeMesh);
                return true;
            }
            /* ---- drawing ---- */
            LP._color = function (this: LmFxDrawContext, style: LmFxPaint, what: string): number[] | null {
                var c = lmPxRgba(style);
                if (!c) {
                    if (typeof style !== 'string' && style && style._lmPx) this._miss(what + ' ' + style._lmPx);
                    return null;
                }
                return c;
            };
            LP.stroke = function (this: LmFxDrawContext): void {
                if (!this._subN) return;
                if (this.globalCompositeOperation !== 'source-over' || (this.filter && this.filter !== 'none')) return this._miss('composite');
                if (this._clip) return this._miss('clipped stroke');
                var c = this._color(this.strokeStyle, 'stroke');
                if (!c) return;
                var a = c[3] * this.globalAlpha;
                if (!(a > 0)) return;
                var lw = +this.lineWidth;
                if (!(lw > 0)) return;
                var hw = lw * this._k() * 0.5, dash = this._dash.length ? this._dash : null;
                for (var i = 0; i < this._subN; i++) {
                    var s = this._sub[i];
                    if (s.circ && s.only && s.circ[3] && !dash) {
                        this._ring(s.circ[0], s.circ[1], s.circ[2], hw, c, a);
                        continue;
                    }
                    this._poly(s, hw, c, a, dash);
                }
            };
            /* a full circle stroke: one ring instance (edges where Canvas2D has them: both radii
             * half a device pixel out) */
            LP._ring = function (this: LmFxDrawContext, x: number, y: number, r: number, hw: number, c: number[], a: number): void {
                var R = this.R, h = 0.5 / ((R.scale || 1) * (R.dpr || 1));
                var b = this._b('ring', 0), d = this._room(b, 1), o = b.n * 9, out = r + hw + h;
                d[o] = x; d[o + 1] = y; d[o + 2] = out; d[o + 3] = Math.max(0, r - hw + h) / out;
                d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = a; d[o + 8] = 0;
                b.n++;
            };
            /* Wave radial-gradient annulus and solid split ring (identity transform).
             * #252: both gradient radii negative selects the solid circular wall material. */
            LP._lmWaveStroke = function (this: LmFxDrawContext, x: number, y: number, r: number, width: number, g0: number, g1: number, c0: number[], c1: number[]): void {
                var b = this._b('ann', 0), d = this._room(b, 1), o = b.n * 14, k = this._k();
                d[o] = this._tx(x, y); d[o + 1] = this._ty(x, y);
                d[o + 2] = Math.max(0, r - width * 0.5) * k;
                d[o + 3] = (r + width * 0.5) * k;
                d[o + 4] = g0 * k; d[o + 5] = g1 * k;
                for (var i = 0; i < 4; i++) { d[o + 6 + i] = c0[i]; d[o + 10 + i] = c1[i]; }
                d[o + 9] *= this.globalAlpha;
                d[o + 13] *= this.globalAlpha;
                b.n++;
            };
            /* Battle Royale danger rectangle outside safe circle (maxX/maxY are width/height). */
            LP._lmDangerRect = function (this: LmFxDrawContext, x: number, y: number, r: number, minX: number, minY: number, w: number, h: number, color: string, alpha: number): void {
                var c = lmPxRgba(color);
                if (!c) return this._miss('danger color');
                var b = this._b('danger', 0), d = this._room(b, 1), o = b.n * 11, k = this._k();
                d[o] = this._tx(minX + w * 0.5, minY + h * 0.5);
                d[o + 1] = this._ty(minX + w * 0.5, minY + h * 0.5);
                d[o + 2] = w * k * 0.5; d[o + 3] = h * k * 0.5;
                d[o + 4] = this._tx(x, y); d[o + 5] = this._ty(x, y); d[o + 6] = r * k;
                d[o + 7] = c[0]; d[o + 8] = c[1]; d[o + 9] = c[2]; d[o + 10] = c[3] * alpha;
                b.n++;
            };
            LP._seg = function (this: LmFxDrawContext, b: LmPixiFxBatch, x0: number, y0: number, x1: number, y1: number, c: number[], a: number): void {
                var d = this._room(b, 1), o = b.n * 8;
                d[o] = x0; d[o + 1] = y0; d[o + 2] = x1; d[o + 3] = y1;
                d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = a;
                b.n++;
            };
            /* a polyline stroke: butt segments; a joint is closed by lengthening both segments by
             * hw * tan(turn / 2) (miter, up to miterLimit), dashes walked along the whole path */
            LP._poly = function (this: LmFxDrawContext, s: LmFxSubpath, hw: number, c: number[], a: number, dash: number[] | null): void {
                this._lmArcPoints(s);
                var p = this._p, n = (s.e - s.s) >> 1;
                if (n < 2) return;
                if (!(Number.isFinite(hw) && hw >= 0 && hw < 1e6)) return this._miss('polyline width');
                var closed = s.closed, segs = closed ? n : n - 1;
                var k = 1, di = 0, don = true, drem = 0, dsum = 0, totalLen = 0;
                for (var pi = 0; pi < segs; pi++) {
                    var p0 = s.s + pi * 2, p1 = pi + 1 < n ? p0 + 2 : s.s;
                    if (!(Number.isFinite(p[p0]) && Number.isFinite(p[p0 + 1]) && Number.isFinite(p[p1]) && Number.isFinite(p[p1 + 1]))) {
                        return this._miss('polyline coords');
                    }
                    if (dash) totalLen += Math.hypot(p[p1] - p[p0], p[p1 + 1] - p[p0 + 1]);
                }
                if (dash) {
                    k = this._k();
                    if (!(Number.isFinite(k) && k > 1e-6)) return this._miss('singular dash');
                    for (var q = 0; q < dash.length; q++) dsum += Math.max(0, +dash[q] || 0);
                    if (!(dsum > 0 && Number.isFinite(dsum))) dash = null;
                    else {
                        if (!Number.isFinite(totalLen) || totalLen / (dsum * k) * dash.length > 200000) return this._miss('dash steps');
                        var off = ((+this.lineDashOffset || 0) % dsum + dsum) % dsum;
                        if (!Number.isFinite(off)) return this._miss('singular dash');
                        drem = dash[0] * k;
                        var guard = dash.length * 4 + 16;
                        while (off > 0 && guard-- > 0) {
                            if (drem <= 1e-9) {
                                di = (di + 1) % dash.length;
                                don = !don;
                                drem = dash[di] * k;
                                continue;
                            }
                            var take = Math.min(off * k, drem);
                            drem -= take;
                            off -= take / k;
                            if (drem <= 1e-9) { di = (di + 1) % dash.length; don = !don; drem = dash[di] * k; }
                        }
                        if (off > 1e-6) return this._miss('singular dash');
                    }
                }
                var b = this._b('line', hw);
                var miter = this.lineJoin !== 'bevel', ml = Math.max(1, +this.miterLimit || 10);
                for (var i = 0; i < segs; i++) {
                    var i0 = s.s + i * 2, i1 = i + 1 < n ? i0 + 2 : s.s;
                    var x0 = p[i0], y0 = p[i0 + 1], x1 = p[i1], y1 = p[i1 + 1];
                    var dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy);
                    if (!(len > 1e-9)) continue;
                    var ux = dx / len, uy = dy / len;
                    /* joints with the segment before and after */
                    var e0 = 0, e1 = 0;
                    if (miter && !dash) {
                        if (i > 0 || closed) e0 = this._ext(s, i - 1 < 0 ? segs - 1 : i - 1, ux, uy, hw, ml, true);
                        if (i < segs - 1 || closed) e1 = this._ext(s, i + 1 >= segs ? 0 : i + 1, ux, uy, hw, ml, false);
                    }
                    if (!dash) {
                        this._seg(b, x0 - ux * e0, y0 - uy * e0, x1 + ux * e1, y1 + uy * e1, c, a);
                        continue;
                    }
                    var t = 0, zeros = 0;
                    while (t < len) {
                        if (drem <= 1e-9) {
                            if (++zeros > dash.length) { this._miss('singular dash'); return; }
                            di = (di + 1) % dash.length;
                            don = !don;
                            drem = dash[di] * k;
                            continue;
                        }
                        zeros = 0;
                        var st = Math.min(drem, len - t);
                        var nextT = t + st;
                        if (!(nextT > t)) { this._miss('singular dash'); return; }
                        if (don && st > 0) this._seg(b, x0 + ux * t, y0 + uy * t, x0 + ux * nextT, y0 + uy * nextT, c, a);
                        t = nextT;
                        drem -= st;
                        if (drem <= 1e-9) { di = (di + 1) % dash.length; don = !don; drem = dash[di] * k; }
                    }
                }
            };
            /* how far a segment going (ux, uy) is lengthened at its joint with segment j (before: its start) */
            LP._ext = function (this: LmFxDrawContext, s: LmFxSubpath, j: number, ux: number, uy: number, hw: number, ml: number, before: boolean): number {
                var p = this._p, n = (s.e - s.s) >> 1;
                var j0 = s.s + j * 2, j1 = j + 1 < n ? j0 + 2 : s.s;
                var vx = p[j1] - p[j0], vy = p[j1 + 1] - p[j0 + 1], l = Math.sqrt(vx * vx + vy * vy);
                if (!(l > 1e-9)) return 0;
                vx /= l; vy /= l;
                var cos = before ? vx * ux + vy * uy : ux * vx + uy * vy;
                cos = Math.max(-1, Math.min(1, cos));
                var turn = Math.acos(cos);
                /* past the miter limit Canvas2D bevels: nothing added */
                if (1 / Math.max(1e-6, Math.cos(turn / 2)) > ml) return 0;
                return hw * Math.tan(turn / 2);
            };
            LP.fill = function (this: LmFxDrawContext): void {
                if (!this._subN) return;
                if (this.globalCompositeOperation !== 'source-over' || (this.filter && this.filter !== 'none')) return this._miss('composite');
                if (this._clip) return this._miss('clipped fill');
                var fs = this.fillStyle, lin = fs && typeof fs !== 'string' && fs._lmPx === 'lin' ? fs : null, rad = fs && typeof fs !== 'string' && fs._lmPx === 'rad' ? fs : null, c, i, s;
                if (lin) {
                    c = this._gradColor(lin);
                    if (!c) return this._miss('gradient');
                } else if (rad) {
                    c = this._radColor(rad);
                    if (!c) return this._miss('radial gradient');
                } else {
                    c = this._color(fs, 'fill');
                    if (!c) return;
                }
                var ga = this.globalAlpha, a = c[3] * ga;
                if (!(a > 0)) return;
                /* a shadow: the soft disc program draws it under the disc (same colour, no offset) */
                var sh = 0;
                if (this.shadowBlur > 0) {
                    var sc = lmPxRgba(this.shadowColor);
                    if (sc && sc[3] > 0) {
                        if (sc[0] !== c[0] || sc[1] !== c[1] || sc[2] !== c[2] || this.shadowOffsetX || this.shadowOffsetY) this._miss('shadow');
                        else sh = this.shadowBlur;
                    }
                }
                var discs = 0, other = 0;
                for (i = 0; i < this._subN; i++) {
                    s = this._sub[i];
                    if (s.circ && s.only) discs++;
                    else if (((s.e - s.s) >> 1) >= 3) other++;
                }
                /* several shapes at an alpha below 1: their union once, at that alpha (as Canvas2D) */
                var group = a < 0.999 && !sh && !lin && !rad && discs + other > 1;
                if (group) {
                    this._close();
                    this.into = this.R._lmPixiFxGroup(this.L, a);
                    a = 1;
                }
                try {
                    for (i = 0; i < this._subN; i++) {
                        s = this._sub[i];
                        if (s.circ && s.only) {
                            if (rad) this._rdisc(s.circ[0], s.circ[1], s.circ[2], c, a);
                            else if (sh || lin) this._sdisc(s.circ[0], s.circ[1], s.circ[2], c, a, sh, lin);
                            else this._disc(s.circ[0], s.circ[1], s.circ[2], c, a);
                        } else if (!lin && !rad && ((s.e - s.s) >> 1) >= 3) this._fan(s, c, a);
                        else if (lin && !rad && ((s.e - s.s) >> 1) >= 3) this._fan(s, c, a, true);
                        else if (lin || rad) this._miss('gradient shape');
                    }
                } finally {
                    if (group) {
                        this._close();
                        this.into = null;
                    }
                }
            };
            /* a linear gradient of two stops of one colour: that colour, the alphas in _gradA */
            LP._gradColor = function (this: LmFxDrawContext, g: LmFxGradient): number[] | null {
                var st = g.stops;
                if (st.length !== 4 || st[0] !== 0 || st[2] !== 1) return null;
                var c0 = lmPxRgba(st[1]), c1 = lmPxRgba(st[3]);
                if (!c0 || !c1) return null;
                if (c0[3] > 0 && c1[3] > 0 && (c0[0] !== c1[0] || c0[1] !== c1[1] || c0[2] !== c1[2])) return null;
                /* PX-32: the gradient lies in the space of its creation (gm), whatever the transform at
                 * the fill: its start and its covector (inverse transpose of gm), once per fill; a zero
                 * length or a singular matrix is not drawn */
                var m = g.gm, dx = g.x1 - g.x0, dy = g.y1 - g.y0;
                var l2 = dx * dx + dy * dy, det = m[0] * m[3] - m[1] * m[2];
                if (!(l2 > 0 && Number.isFinite(l2) && det !== 0 && Number.isFinite(det))) return null;
                var gx = (m[3] * dx - m[1] * dy) / det / l2;
                var gy = (-m[2] * dx + m[0] * dy) / det / l2;
                var x0 = m[0] * g.x0 + m[2] * g.y0 + m[4];
                var y0 = m[1] * g.x0 + m[3] * g.y0 + m[5];
                if (!Number.isFinite(gx) || !Number.isFinite(gy) || !Number.isFinite(x0) || !Number.isFinite(y0)) return null;
                this._gradGX = gx; this._gradGY = gy;
                this._gradX = x0; this._gradY = y0;
                var base = c0[3] > 0 ? c0 : c1;
                this._gradA0 = c0[3];
                this._gradA1 = c1[3];
                return [base[0], base[1], base[2], 1];
            };
            /* a radial gradient of two stops from its centre (r0 0) out to r1, the second colour the first one
             * or a transparent black: the colour, the end factor of its rgb in _radK (Canvas2D interpolates the
             * colours unpremultiplied: towards black), the alphas in _gradA, the centre and radius in world units */
            LP._radColor = function (this: LmFxDrawContext, g: LmFxGradient): number[] | null {
                var st = g.stops;
                if (st.length !== 4 || st[0] !== 0 || st[2] !== 1 || g.r0 !== 0 || g.x0 !== g.x1 || g.y0 !== g.y1 || !(typeof g.r1 === 'number' && g.r1 > 0)) return null;
                var c0 = lmPxRgba(st[1]), c1 = lmPxRgba(st[3]);
                if (!c0 || !c1) return null;
                if (c1[0] === c0[0] && c1[1] === c0[1] && c1[2] === c0[2]) this._radK = 1;
                else if (c1[0] === 0 && c1[1] === 0 && c1[2] === 0) this._radK = 0;
                else return null;
                this._gradA0 = c0[3];
                this._gradA1 = c1[3];
                /* PX-32: centre and radius by the transform of its creation (gm); only a uniform
                 * scale with rotation keeps it a circle (no ellipse, shear or singular matrix) */
                var m = g.gm, k = Math.hypot(m[0], m[1]), ky = Math.hypot(m[2], m[3]);
                if (!(k > 0 && ky > 0 && Number.isFinite(k) && Number.isFinite(ky) &&
                    Math.abs(k - ky) <= 1e-8 * k && Math.abs(m[0] * m[2] + m[1] * m[3]) <= 1e-8 * k * ky)) return null;
                this._radX = m[0] * g.x0 + m[2] * g.y0 + m[4];
                this._radY = m[1] * g.x0 + m[3] * g.y0 + m[5];
                this._radR = g.r1 * k;
                if (!Number.isFinite(this._radX) || !Number.isFinite(this._radY) || !Number.isFinite(this._radR)) return null;
                return [c0[0], c0[1], c0[2], 1];
            };
            /* a disc with that radial gradient (centred on it) */
            LP._rdisc = function (this: LmFxDrawContext, x: number, y: number, r: number, c: number[], a: number): void {
                if (Math.abs(x - this._radX) > 1e-3 * Math.max(1, r) || Math.abs(y - this._radY) > 1e-3 * Math.max(1, r)) return this._miss('radial gradient centre');
                var b = this._b('sdisc', 0), d = this._room(b, 1), o = b.n * 13;
                d[o] = x; d[o + 1] = y; d[o + 2] = r;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a;
                d[o + 7] = 0;
                /* (_lmGlslSoftDisc: z -2 a radial gradient, x the rgb end factor, y 1 / its radius) */
                d[o + 8] = this._radK; d[o + 9] = 1 / this._radR; d[o + 10] = -2;
                d[o + 11] = this._gradA0; d[o + 12] = this._gradA1;
                b.n++;
            };
            LP._disc = function (this: LmFxDrawContext, x: number, y: number, r: number, c: number[], a: number, sphere?: boolean): void {
                var b = this._b(sphere ? 'sphere' : 'disc', 0), d = this._room(b, 1), o = b.n * 7;
                d[o] = x; d[o + 1] = y; d[o + 2] = r;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a;
                b.n++;
            };
            /* #252: explicit world-effect material (death particle or spawn flash), after the cell scene. Only a prepared
             * 3D frame and the native world-space context may select it; all other cases
             * retain the original painter. Pack into the existing soft-disc stream. */
            LP._lmDeathParticle3d = function (this: LmFxDrawContext, x: number, y: number, r: number, color: string, spawnFlash = false): boolean {
                var R = R0, P = R._lmPixi, frame = R._jellyFrameId || 0;
                if (!defaultmapsettings.graphics3d || !P || !P.gl || P.lost || P.state !== 'ready' || !frame ||
                    (R._lm3dDrawnF !== frame && R._lm3dFoodF !== frame &&
                        !((R._lm3dOnF || 0) > 0 && R._lm3dOnF === R._glSkinFrame &&
                            R._lm3dWhyF === frame && R._lm3dWhy !== 'aborted')) ||
                    this._clip || this.globalCompositeOperation !== 'source-over' ||
                    (this.filter && this.filter !== 'none') || this.shadowBlur || this.shadowOffsetX || this.shadowOffsetY) return false;
                var k = this._lmRemovedK(), c = lmPxRgba(color);
                if (!c || !(k > 0) || !(r > 0) || !Number.isFinite(r) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
                var wx = this._tx(x, y), wy = this._ty(x, y), wr = r * k;
                var cw = R.canvasWidth || 1, W = P.canvas && P.canvas.width || cw;
                var px = (R.scale || 1) * W / cw;
                if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(wr) || !Number.isFinite(px) || wr * px <= 2.5) return false;
                var a = this.globalAlpha * c[3];
                if (!(a > 0)) return true;
                var b = this._b('sdisc', 0), d = this._room(b, 1), o = b.n * 13;
                d[o] = wx; d[o + 1] = wy; d[o + 2] = wr;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a;
                d[o + 7] = 0; d[o + 8] = 0; d[o + 9] = 0; d[o + 10] = spawnFlash ? -6 : -4;
                d[o + 11] = 1; d[o + 12] = -1;
                b.n++;
                return true;
            };
            /* a disc with a shadow (blur in canvas pixels) and / or a linear gradient */
            LP._sdisc = function (this: LmFxDrawContext, x: number, y: number, r: number, c: number[], a: number, blur: number, lin: LmFxGradient | null): void {
                var b = this._b('sdisc', 0), d = this._room(b, 1), o = b.n * 13;
                d[o] = x; d[o + 1] = y; d[o + 2] = r;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a;
                d[o + 7] = blur;
                if (lin) {
                    /* (the gradient of this fill, _gradColor) */
                    var gx = this._gradGX, gy = this._gradGY;
                    d[o + 8] = gx; d[o + 9] = gy; d[o + 10] = (x - this._gradX) * gx + (y - this._gradY) * gy;
                    d[o + 11] = this._gradA0; d[o + 12] = this._gradA1;
                } else {
                    d[o + 8] = 0; d[o + 9] = 0; d[o + 10] = 0; d[o + 11] = 1; d[o + 12] = 1;
                }
                b.n++;
            };
            /* a polygon fill: a fan (the shapes these callers fill are convex). With a linear gradient (_gradColor: one colour,
             * the alpha linear along the gradient) the alpha is set per vertex, exact for a gradient that spans the shape */
            LP._fan = function (this: LmFxDrawContext, s: LmFxSubpath, c: number[], a: number, grad?: boolean): void {
                this._lmArcPoints(s);
                var p = this._p, n = (s.e - s.s) >> 1;
                var b = this._b('tri', 0), d = this._room(b, (n - 2) * 3), o = b.n * 6;
                var ga = this.globalAlpha, a0 = this._gradA0 * ga, a1 = this._gradA1 * ga;
                var al = function (self: LmFxDrawContext, k: number): number {
                    if (!grad) return a;
                    var t = (p[k] - self._gradX) * self._gradGX + (p[k + 1] - self._gradY) * self._gradGY;
                    return a0 + (a1 - a0) * (t < 0 ? 0 : t > 1 ? 1 : t);
                };
                var s0 = s.s;
                for (var i = 1; i < n - 1; i++) {
                    var i1 = s.s + i * 2, i2 = i1 + 2;
                    d[o] = p[s0]; d[o + 1] = p[s0 + 1]; d[o + 2] = c[0]; d[o + 3] = c[1]; d[o + 4] = c[2]; d[o + 5] = al(this, s0);
                    d[o + 6] = p[i1]; d[o + 7] = p[i1 + 1]; d[o + 8] = c[0]; d[o + 9] = c[1]; d[o + 10] = c[2]; d[o + 11] = al(this, i1);
                    d[o + 12] = p[i2]; d[o + 13] = p[i2 + 1]; d[o + 14] = c[0]; d[o + 15] = c[1]; d[o + 16] = c[2]; d[o + 17] = al(this, i2);
                    o += 18;
                }
                b.n += (n - 2) * 3;
            };
            LP._rectPaint = function (this: LmFxDrawContext, x: number, y: number, w: number, h: number, stroke: boolean): void {
                var p = this._p, sub = this._sub, pn = this._pn, sn = this._subN, cur = this._cur;
                var tmp = this._rectTmp || (this._rectTmp = { p: [], sub: [] });
                if (p === tmp.p) tmp = { p: [], sub: [] };
                this._p = tmp.p;
                this._sub = tmp.sub;
                this.beginPath();
                try {
                    this.rect(x, y, w, h);
                    if (stroke) this.stroke();
                    else this.fill();
                } finally {
                    this._p = p;
                    this._sub = sub;
                    this._pn = pn;
                    this._subN = sn;
                    this._cur = cur;
                }
            };
            LP.fillRect = function (this: LmFxDrawContext, x: number, y: number, w: number, h: number): void {
                var fs = this.fillStyle;
                if (fs && typeof fs !== 'string' && fs._lmPx === 'pat') return this._pattern(fs, x, y, w, h);
                this._rectPaint(x, y, w, h, false);
            };
            LP.strokeRect = function (this: LmFxDrawContext, x: number, y: number, w: number, h: number): void {
                this._rectPaint(x, y, w, h, true);
            };
            /* PX-15B G1/G2 + PX-21: preflight & emit native circle or disjoint 8-segment rect border glow */
            LP._lmBorderShadow = function (this: LmFxDrawContext, x0: number, y0: number, x1: number, y1: number): boolean {
                if (this._clip || this._dash.length || this.lineCap !== 'butt' ||
                    this.shadowOffsetX || this.shadowOffsetY ||
                    this.globalCompositeOperation !== 'source-over' ||
                    (this.filter && this.filter !== 'none')) return false;
                var sh = lmPxRgba(this.shadowColor), sc = lmPxRgba(this.strokeStyle);
                if (!sh || !sc) return false;
                var hw = this.lineWidth * this._k() * 0.5, blur = +this.shadowBlur;
                if (!(hw > 0 && Number.isFinite(hw) && Number.isFinite(blur) && blur >= 0 && blur <= 40)) return false;
                var a = sh[3] * sc[3] * this.globalAlpha;
                if (!(a > 0)) return true;
                if (this._subN === 1) {
                    var s = this._sub[0], cir = s && s.circ;
                    /* #74 O8: a closed polyline (the deformed Expanding Land border) */
                    if (s && !cir && s.closed) return this._lmBorderPolyGlow(s, hw, sh, a, blur);
                    if (!cir || !s.only || !cir[3] || !(cir[2] > 0)) return false;
                    var b = this._b('sdisc', 0), d = this._room(b, 1), o = b.n * 13;
                    d[o] = cir[0]; d[o + 1] = cir[1]; d[o + 2] = cir[2] + hw;
                    d[o + 3] = sh[0]; d[o + 4] = sh[1]; d[o + 5] = sh[2]; d[o + 6] = a;
                    d[o + 7] = -1 - blur; d[o + 8] = Math.max(0, cir[2] - hw);
                    d[o + 9] = d[o + 10] = 0; d[o + 11] = d[o + 12] = 1;
                    b.n++;
                    return true;
                }
                if (this._subN !== 8 || x1 - x0 <= 8 * hw || y1 - y0 <= 8 * hw) return false;
                var R = this.R, P = R._lmPixi;
                if (!P || !P.fxProg || !P.fxProg['bglow']) return false;
                var cw = P.canvas && P.canvas.width ? P.canvas.width : (R.canvasWidth || 1);
                var dw = R.canvasWidth || cw || 1;
                var px = (R.scale || 1) * (cw / dw);
                if (!(px > 0 && Number.isFinite(px))) return false;
                var axes = this._borderAxes || (this._borderAxes = new Float64Array(32));
                var lens = this._borderLens || (this._borderLens = new Float64Array(8));
                for (var i = 0; i < 8; i++) {
                    var sub = this._sub[i], q = sub && sub.s;
                    if (!sub || sub.e - q !== 4 || sub.closed || sub.circ) return false;
                    var sx = this._p[q], sy = this._p[q + 1], ex = this._p[q + 2], ey = this._p[q + 3];
                    if (!Number.isFinite(sx) || !Number.isFinite(sy) || !Number.isFinite(ex) || !Number.isFinite(ey)) return false;
                    var dx = ex - sx, dy = ey - sy, len = Math.hypot(dx, dy);
                    if (!(len > 0) || !Number.isFinite(len)) return false;
                    var ao = i * 4;
                    axes[ao] = sx; axes[ao + 1] = sy; axes[ao + 2] = dx / len; axes[ao + 3] = dy / len;
                    lens[i] = len;
                }
                var sigma = blur * 0.5 / px, inv = sigma > 0 ? 1 / (sigma * Math.SQRT2) : 0;
                var pad = 4 * hw + 4 * sigma + 2 / px;
                var boxes = this._borderBoxes || (this._borderBoxes = new Float64Array(16));
                var n = R._lmBorderStrips(x0, y0, x1, y1, pad, boxes);
                if (!n) return true;
                this._close();
                var B = this._b('bglow', 0);
                if (!B.shadowU) {
                    this._close();
                    return false;
                }
                var U = B.shadowU.uniforms;
                for (var j = 0; j < 8; j++) {
                    var v = U['u_seg' + j], aoi = j * 4;
                    v[0] = axes[aoi]; v[1] = axes[aoi + 1]; v[2] = axes[aoi + 2]; v[3] = axes[aoi + 3];
                }
                U['u_len0'][0] = lens[0]; U['u_len0'][1] = lens[1]; U['u_len0'][2] = lens[2]; U['u_len0'][3] = lens[3];
                U['u_len1'][0] = lens[4]; U['u_len1'][1] = lens[5]; U['u_len1'][2] = lens[6]; U['u_len1'][3] = lens[7];
                U['u_border'][0] = hw; U['u_border'][1] = sigma; U['u_border'][2] = inv; U['u_border'][3] = 0;
                U['u_shadow'][0] = sh[0]; U['u_shadow'][1] = sh[1]; U['u_shadow'][2] = sh[2]; U['u_shadow'][3] = a;
                B.shadowU.update();
                var data = this._room(B, n);
                for (var z = 0; z < n; z++) {
                    var p = z * 4;
                    data[p] = (boxes[p] + boxes[p + 2]) * 0.5;
                    data[p + 1] = (boxes[p + 1] + boxes[p + 3]) * 0.5;
                    data[p + 2] = (boxes[p + 2] - boxes[p]) * 0.5;
                    data[p + 3] = (boxes[p + 3] - boxes[p + 1]) * 0.5;
                }
                B.n = n;
                this._close();
                return true;
            };
            /* #74 O8: the glow of a closed polyline in strips along it that do not overlap
             * (_lmBorderPolyStrips), each summing the blurred segments that reach it
             * (_lmGlslBorderStrip); false (nothing drawn): not a polyline it can take */
            LP._lmBorderPolyGlow = function (this: LmFxDrawContext, s: LmFxSubpath, hw: number, sh: number[], a: number, blur: number): boolean {
                var R = this.R, P = R._lmPixi;
                if (!P || !P.fxProg || !P.fxProg['bstrip']) return false;
                var cw = P.canvas && P.canvas.width ? P.canvas.width : (R.canvasWidth || 1);
                var dw = R.canvasWidth || cw || 1;
                var px = (R.scale || 1) * (cw / dw);
                if (!(px > 0 && Number.isFinite(px))) return false;
                this._lmArcPoints(s);
                var sigma = blur * 0.5 / px, inv = sigma > 0 ? 1 / (sigma * Math.SQRT2) : 0;
                var pad = 4 * hw + 4 * sigma + 2 / px;
                var segs = this._borderSegs || (this._borderSegs = new Float64Array(256));
                var strips = this._borderPoly || (this._borderPoly = new Float64Array(640));
                var n = R._lmBorderPolyStrips(this._p, s.s, s.e, pad, segs, strips);
                if (!n) return false;
                this._close();
                var B = this._b('bstrip', 0);
                if (!B.shadowU) {
                    this._close();
                    return false;
                }
                var U = B.shadowU.uniforms, us = U['u_segs'];
                for (var i = 0; i < n * 4; i++) us[i] = segs[i];
                U['u_border'][0] = hw; U['u_border'][1] = sigma; U['u_border'][2] = inv; U['u_border'][3] = n;
                U['u_shadow'][0] = sh[0]; U['u_shadow'][1] = sh[1]; U['u_shadow'][2] = sh[2]; U['u_shadow'][3] = a;
                B.shadowU.update();
                var data = this._room(B, n);
                for (var j = 0; j < n * 10; j++) data[j] = strips[j];
                B.n = n;
                this._close();
                return true;
            };
            /* PX-15B F3: a frame-scoped resource reservation, consumed by the real painter.
             * No skin lookup, texture allocation or layer change after the list starts drawing. */
            LP._lmRemovedDone = function (this: LmFxDrawContext): void {
                if (this._removedLooks) this._removedLooks.clear();
                this._removedShadow = null;
                this._removedTint = null;
            };
            /* O3: the replay colour filter Cell.paint sets on the context (_lmReplayFilterCss), which
             * the removed pass prepared (_removedTint): Canvas2D filters each draw, so solid ink takes
             * the colour the filter makes of its colour (the CSS matrix on straight RGB, clamped,
             * alpha kept) and a picture goes through the same clamped matrix (_lmPixiRemovedMatrix).
             * A shadow or glow keeps its own colour: Canvas2D draws it from the filtered picture's
             * alpha, which the filter leaves. c itself without a filter; null: a filter not prepared. */
            LP._lmRemovedTintRgba = function (this: LmFxDrawContext, c: number[]): number[] | null {
                var f = this.filter;
                if (!f || f === 'none') return c;
                var t = this._removedTint;
                if (!t || f !== t.css) return null;
                var m = t.m, o = this._tintRgba || (this._tintRgba = [0, 0, 0, 0]);
                for (var i = 0; i < 3; i++) o[i] = Math.min(1, Math.max(0, m[3 * i] * c[0] + m[3 * i + 1] * c[1] + m[3 * i + 2] * c[2]));
                o[3] = c[3];
                return o;
            };
            /* O3: a removed picture can be drawn under the current filter (none, or the prepared
             * replay filter with its picture filter) */
            LP._lmRemovedTintOk = function (this: LmFxDrawContext): boolean {
                var f = this.filter, t = this._removedTint;
                return !f || f === 'none' || !!(t && f === t.css && t.filters);
            };
            /* O3: the prepared replay filter on a placed picture (after _lmRemovedTintOk) */
            LP._lmRemovedTintSprite = function (this: LmFxDrawContext, sp: LmFxSprite): void {
                var f = this.filter, t = this._removedTint;
                if (!f || f === 'none' || !t || !t.filters) return;
                sp.filters = t.filters;
                (this.L.removedFiltered || (this.L.removedFiltered = [])).push(sp);
            };
            LP._lmRemovedSkinLook = function (this: LmFxDrawContext, cell: LmCell): LmRemovedLook | null {
                var look = this._removedLooks && this._removedLooks.get(cell);
                return look && look.skinPrepared ? look : null;
            };
            /* A circular map border uses Canvas-centred stroke coverage, not
             * the selected-player ring's intentional half-device-pixel offset. */
            LP._lmBorderStroke = function (this: LmFxDrawContext): boolean {
                var s = this._subN === 1 ? this._sub[0] : null, cir = s && s.circ;
                if (!s || !cir || !s.only || !cir[3] || !(cir[2] > 0) || this._clip ||
                    this._dash.length || this.globalCompositeOperation !== 'source-over' ||
                    (this.filter && this.filter !== 'none')) return false;
                var c = lmPxRgba(this.strokeStyle), hw = this.lineWidth * this._k() * 0.5;
                if (!c || !(hw > 0 && Number.isFinite(hw))) return false;
                var a = c[3] * this.globalAlpha;
                if (!(a > 0)) return true;
                return this._lmSolidAnnulus(cir[0], cir[1], cir[2] + hw, Math.max(0, cir[2] - hw), c, a);
            };
            /* Actual image-alpha shadow, submitted immediately before the image. */
            LP._lmRemovedPictureGlow = function (this: LmFxDrawContext, entry: LmFxPictureGlow | null | undefined, x: number, y: number, w: number, h: number): void {
                if (!entry || !entry.sp || !(this.globalAlpha > 0 && w > 0 && h > 0)) return;
                this._close();
                this._placeSprite(entry.sp, x, y, w, h, this.globalAlpha);
                entry.sp.filters = entry.filters;
                (this.L.removedFiltered || (this.L.removedFiltered = [])).push(entry.sp);
            };
            /* O3: the scale of the context's transform when it is a translation with a uniform
             * positive scale (Expanding Land's jelly deformation translates the context around
             * Cell.draw, drawLegendWorldDeformedCanvasCell), else 0. The reserved pictures are
             * placed through it as drawImage places a picture; 0: the painter's own route. */
            LP._lmRemovedK = function (this: LmFxDrawContext): number {
                var m = this.m;
                return Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9 && m[0] > 0 && Math.abs(m[3] - m[0]) <= 1e-9 * m[0] ? m[0] : 0;
            };
            /* Shared reserved sprite path for skins, friend badges and indicators. */
            LP._lmRemovedPictureDraw = function (this: LmFxDrawContext, cell: LmCell, img: LmFxPicture | null | undefined, x: number, y: number, w: number, h: number, kind: "skin" | "badge" | "mark"): boolean {
                var look = this._removedLooks && this._removedLooks.get(cell), k = this._lmRemovedK();
                if (!look || !img || !k || !this._lmRemovedTintOk()) return false;
                var source = kind === 'skin' ? look.node : kind === 'badge' ? look.badge : look.mark;
                var sp = kind === 'skin' ? look.skinSprite : kind === 'badge' ? look.badgeSprite : look.markSprite;
                if (source !== img || !sp) return false;
                if (w > 0 && h > 0 && this.globalAlpha > 0) {
                    var wx = this._tx(x, y), wy = this._ty(x, y);
                    w *= k; h *= k;
                    this._lmRemovedPictureGlow(kind === 'skin' ? look.skinGlow : kind === 'badge' ? look.badgeGlow : look.markGlow, wx, wy, w, h);
                    this._close();
                    this._placeSprite(sp, wx, wy, w, h, this.globalAlpha);
                    this._lmRemovedTintSprite(sp);
                }
                return true;
            };
            /* Reuse the reserved source (including decoded video and mutable canvas revisions).
             * Pool by texture run, preserving painter order, without a filter or a new raster.
             * Supports prepared replay colour filters and optional image-alpha glow behind the sphere. */
            LP._lmSpherePicture = function (this: LmFxDrawContext, cell: LmCell, sp: LmFxSprite, x: number, y: number, r: number, sx: number, sy: number, circle?: boolean, glow?: LmFxPictureGlow | null, mask?: LmFxGraphic | null): boolean {
                var R = this.R, P = R._lmPixi, k = this._lmRemovedK();
                if (!P || !k || this._clip || this.globalCompositeOperation !== 'source-over' ||
                    !this._lmRemovedTintOk() || !R._lm3dPictureProg(P as unknown as LmPixiWorldState)) return false;
                var src = sp.texture && sp.texture.source;
                if (!src || src.destroyed || !Number.isFinite(src.uid) || !(r > 0 && sx >= 1 && sy >= 1) ||
                    !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || !Number.isFinite(sx) || !Number.isFinite(sy)) return false;
                if (!(this.globalAlpha > 0)) return true;
                var wx = this._tx(x, y), wy = this._ty(x, y), rk = r * k;
                if (glow && glow.sp) {
                    var bx = wx - rk * sx, by = wy - rk * sy, w = 2 * rk * sx, h = 2 * rk * sy;
                    if (mask) {
                        this._close();
                        var scale = R.scale;
                        var cx = R.canvasWidth * 0.5 + (wx - R.camX) * scale;
                        var cy = R.canvasHeight * 0.5 + (wy - R.camY) * scale;
                        mask.filters = null;
                        mask.clear().circle(cx, cy, rk * scale).fill(0xffffff);
                        R._lmPxAdd(this.L.c, mask);
                        var masked = this.L.removedMasked || (this.L.removedMasked = []);
                        this._lmRemovedPictureGlow(glow, bx, by, w, h);
                        glow.sp.mask = mask;
                        masked.push(glow.sp);
                    } else {
                        this._lmRemovedPictureGlow(glow, bx, by, w, h);
                    }
                }
                var f = this.filter && this.filter !== 'none' ? this.filter : '';
                var t = f ? this._removedTint : null;
                var st = R._lm3dRoll(cell), b = this._b('spherePic', src.uid);
                if (b.n > 0 && b.tintCss !== f) {
                    this._close();
                    b = this._b('spherePic', src.uid);
                }
                b.tintCss = f;
                if (b.shadowU) {
                    var su = b.shadowU.uniforms;
                    var ur = su['u_tintR'], ug = su['u_tintG'], ub = su['u_tintB'];
                    if (t && t.m && t.m.length >= 9 && ur && ug && ub) {
                        ur[0] = t.m[0]!; ur[1] = t.m[1]!; ur[2] = t.m[2]!; ur[3] = 1;
                        ug[0] = t.m[3]!; ug[1] = t.m[4]!; ug[2] = t.m[5]!;
                        ub[0] = t.m[6]!; ub[1] = t.m[7]!; ub[2] = t.m[8]!;
                    } else if (ur) {
                        ur[3] = 0;
                    }
                    b.shadowU.update();
                }
                var data = this._room(b, 1), o = b.n * 11;
                b.mesh.shader.resources['u_pic'] = src;
                data[o] = wx; data[o + 1] = wy; data[o + 2] = rk; data[o + 3] = this.globalAlpha;
                data[o + 4] = st.px; data[o + 5] = st.py; data[o + 6] = st.pz;
                data[o + 7] = src.alphaMode === 'no-premultiply-alpha' ? 0 : 1;
                data[o + 8] = sx; data[o + 9] = sy;
                var span = circle ? Math.min(src.pixelWidth || src.width || 256, src.pixelHeight || src.height || 256) : 0;
                data[o + 10] = span > 0 ? Math.max(0.85, 1 - 6 / span) : 0;
                b.n++;
                sp.visible = false;
                return true;
            };
            /* The raw skin is stretched to the original square and clipped at the
             * actual moved radius. Keep the source pixels, including transparent edges;
             * do not create a second cached raster at an arbitrary resolution. */
            LP._lmRemovedSkinDraw = function (this: LmFxDrawContext, cell: LmCell, node: LmFxPicture, x: number, y: number, r: number): boolean {
                var look = this._removedLooks && this._removedLooks.get(cell);
                if (!look || look.node !== node || !look.skinSprite) return false;
                var circle = !!(node as LmMarkSource)._lmCircle;
                if (this._lmSpherePicture(cell, look.skinSprite, x, y, r, 1, 1, circle, look.skinGlow, circle ? null : look.skinMask)) return true;
                if (!look.skinMask) return this._lmRemovedPictureDraw(cell, node, x - r, y - r, r * 2, r * 2, 'skin');
                return this._lmRemovedClippedSprite(look.skinSprite, look.skinMask, x, y, r, 1, 1, look.skinGlow);
            };
            /* Consume the exact named picture reserved by the shared effect dispatcher.
             * Effect alpha (e.g. Hero1) remains owned by Cell.drawSpecialSkin. */
            LP._lmRemovedSpecialDraw = function (this: LmFxDrawContext, cell: LmCell, name: string, img: LmFxPicture, x: number, y: number, w: number, h: number): boolean {
                var look = this._removedLooks && this._removedLooks.get(cell), k = this._lmRemovedK();
                var e = look && look.special && look.special.get(name);
                if (!e || e.img !== img || e.filter !== this.filter || !k) return false;
                if (w > 0 && h > 0 && this.globalAlpha > 0) {
                    var wx = this._tx(x, y), wy = this._ty(x, y);
                    w *= k; h *= k;
                    this._lmRemovedPictureGlow(e.glow, wx, wy, w, h);
                    this._close();
                    this._placeSprite(e.sp, wx, wy, w, h, this.globalAlpha);
                    if (e.hue) {
                        e.sp.filters = e.hue;
                        (this.L.removedFiltered || (this.L.removedFiltered = [])).push(e.sp);
                    }
                }
                return true;
            };
            LP._lmRemovedVideoDraw = function (this: LmFxDrawContext, cell: LmCell, video: LmFxVideo, x: number, y: number, r: number, sx: number, sy: number): boolean {
                var look = this._removedLooks && this._removedLooks.get(cell);
                if (!look || !video || look.video !== video || !look.videoSprite || !look.videoMask) return false;
                if (this._lmSpherePicture(cell, look.videoSprite, x, y, r, sx, sy, false, look.videoGlow, look.videoMask)) return true;
                return this._lmRemovedClippedSprite(look.videoSprite, look.videoMask, x, y, r, sx, sy, look.videoGlow);
            };
            LP._lmRemovedClippedSprite = function (this: LmFxDrawContext, sp: LmFxSprite, mask: LmFxGraphic, x: number, y: number, r: number, sx: number, sy: number, glow?: LmFxPictureGlow | null): boolean {
                if (!(r > 0 && this.globalAlpha > 0)) return true;
                var k = this._lmRemovedK();
                if (!k || !this._lmRemovedTintOk()) return false;
                var wx = this._tx(x, y), wy = this._ty(x, y);
                x = wx; y = wy; r *= k;
                this._close();
                var R = this.R, scale = R.scale;
                var cx = R.canvasWidth * 0.5 + (x - R.camX) * scale;
                var cy = R.canvasHeight * 0.5 + (y - R.camY) * scale;
                mask.filters = null;
                mask.clear().circle(cx, cy, r * scale).fill(0xffffff);
                R._lmPxAdd(this.L.c, mask);
                var masked = this.L.removedMasked || (this.L.removedMasked = []);
                var bx = x - r * sx, by = y - r * sy, w = 2 * r * sx, h = 2 * r * sy;
                if (glow) {
                    this._lmRemovedPictureGlow(glow, bx, by, w, h);
                    glow.sp.mask = mask;
                    masked.push(glow.sp);
                }
                this._placeSprite(sp, bx, by, w, h, this.globalAlpha);
                this._lmRemovedTintSprite(sp);
                sp.mask = mask;
                masked.push(sp);
                return true;
            };
            /* Draw the shadow immediately BEFORE its body. The same soft-disc program
             * as the ordered live-cell pass: offset and blur are physical canvas pixels.
             * Never batch all shadows behind all bodies, which changes overlapping fades. */
            LP._lmRemovedShadow = function (this: LmFxDrawContext, x: number, y: number, r: number, a: number, inner?: number): void {
                var sh = this._removedShadow;
                if (!sh || !(sh.color[3] * a > 0) || !(this.shadowBlur || this.shadowOffsetX || this.shadowOffsetY)) return;
                var b = this._b('sdisc', 0), d = this._room(b, 1), o = b.n * 13, c = sh.color;
                d[o] = x + sh.ox / sh.px; d[o + 1] = y + sh.oy / sh.px; d[o + 2] = r;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a * c[3];
                d[o + 7] = -1 - sh.blur; d[o + 8] = inner || 0; d[o + 9] = d[o + 10] = 0;
                d[o + 11] = d[o + 12] = 1; b.n++;
            };
            /* F4: the original painter supplies geometry, colour and effective alpha.
             * A contour is an annulus, including its own shadow, never a filled body.
             * Reuse the soft-disc shader's hard-shadow annulus coverage for the stroke. */
            LP._lmRemovedContour = function (this: LmFxDrawContext, x: number, y: number, r: number, width: number, color: LmFxPaint): boolean {
                if (this._clip || this.globalCompositeOperation !== 'source-over') return false;
                if ((this.shadowBlur || this.shadowOffsetX || this.shadowOffsetY) && !this._removedShadow) return false;
                var c = lmPxRgba(color);
                if (!c || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r < 0 ||
                    !(width > 0 && Number.isFinite(width))) return false;
                c = this._lmRemovedTintRgba(c);
                if (!c) return false;
                var a = c[3] * this.globalAlpha;
                if (!(a > 0) || r === 0) return true;
                var k = this._k(), wx = this._tx(x, y), wy = this._ty(x, y);
                var outer = (r + width * 0.5) * k, inner = Math.max(0, r - width * 0.5) * k;
                this._lmRemovedShadow(wx, wy, outer, a, inner);
                return this._lmSolidAnnulus(wx, wy, outer, inner, c, a);
            };
            /* Canvas-centred annulus; the selected-player ring has a deliberately
             * different half-pixel placement and must retain that primitive. */
            LP._lmSolidAnnulus = function (this: LmFxDrawContext, wx: number, wy: number, outer: number, inner: number, c: number[], a: number): boolean {
                var b = this._b('sdisc', 0), d = this._room(b, 1), o = b.n * 13;
                d[o] = wx; d[o + 1] = wy; d[o + 2] = outer;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a;
                d[o + 7] = -1; d[o + 8] = inner; d[o + 9] = d[o + 10] = 0;
                d[o + 11] = d[o + 12] = 1; b.n++;
                return true;
            };
            /* F6: viruses consume the actual Canvas2D path built by Cell.paint. Circular
             * fill and stroke use the existing analytical disc/annulus; a jagged path
             * uses a reserved Pixi Graphics object (no Path2D raster, no new shader).
             * Polygon effects with shadows stay on the original renderer. */
            LP._lmRemovedVirusShape = function (this: LmFxDrawContext, cell: LmCell, stroke: boolean): boolean {
                var look = this._removedLooks && this._removedLooks.get(cell);
                var s = this._subN === 1 && this._sub[0];
                if (!s || !look || !look.virus) return false;
                var c = lmPxRgba(stroke ? this.strokeStyle : this.fillStyle);
                if (c) c = this._lmRemovedTintRgba(c);
                if (!c) return false;
                var alpha = c[3] * this.globalAlpha;
                if (!(alpha > 0)) return true;
                if (look.virusVolumetric && lmPxRemovedVolumetricVirus(this, cell, look, stroke, s, c, alpha)) return true;
                if (s.circ && s.only) {
                    var r = s.circ[2], x = s.circ[0], y = s.circ[1];
                    if (stroke) {
                        /* The path is already in world units: the contour takes user units, as the
                         * painter's arc (O3: Expanding Land's jelly deformation translates the context) */
                        var k = this._lmRemovedK(), m = this.m;
                        if (!k) return false;
                        var old = this._removedShadow;
                        try {
                            if (look.glow) this._removedShadow = look.glow;
                            return this._lmRemovedContour((x - m[4]) / k, (y - m[5]) / k, r / k, this.lineWidth, this.strokeStyle);
                        } finally { this._removedShadow = old; }
                    }
                    this._lmRemovedShadow(x, y, r, alpha);
                    if (r > 0) this._disc(x, y, r, c, alpha, !!(this.R._lmPixi && this.R._lm3dFoodProg(this.R._lmPixi as unknown as LmPixiWorldState)));
                    return true;
                }
                var g = stroke ? look.virusStroke : look.virusFill;
                if (!g) return false;
                var area = stroke ? g.filterArea : null;
                var virusAlpha = stroke ? g._lmVirusAlpha : null;
                var virusFilters = stroke ? g._lmVirusFilters : null;
                if (stroke && (!area || !virusAlpha || !virusFilters)) return false;
                this._close();
                var R = this.R, scale = R.scale, p = this._p;
                var left = R.canvasWidth * 0.5 - R.camX * scale, top = R.canvasHeight * 0.5 - R.camY * scale;
                if (stroke && look.polygonShadow) {
                    var sw = this.lineWidth * this._k() * scale;
                    R._lmPixiPolygonShadowDraw(look.polygonShadow, p, s.s, s.e, s.closed, left, top, scale,
                        alpha, sw, this.lineJoin, this.lineCap, this.miterLimit, R.canvasWidth, R.canvasHeight, this.L);
                } else if (!stroke && look.polygonFillShadow) {
                    R._lmPixiPolygonShadowDraw(look.polygonFillShadow, p, s.s, s.e, s.closed, left, top, scale,
                        alpha, 0, this.lineJoin, this.lineCap, this.miterLimit, R.canvasWidth, R.canvasHeight, this.L);
                }
                g.clear();
                var x0 = left + p[s.s] * scale, y0 = top + p[s.s + 1] * scale;
                var minX = x0, maxX = x0, minY = y0, maxY = y0;
                g.moveTo(x0, y0);
                for (var i = s.s + 2; i < s.e; i += 2) {
                    var sx = left + p[i] * scale, sy = top + p[i + 1] * scale;
                    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
                    minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
                    g.lineTo(sx, sy);
                }
                if (s.closed) g.closePath();
                var color = (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255);
                if (stroke && area && virusAlpha && virusFilters) {
                    var w = this.lineWidth * this._k() * scale;
                    /* Canvas2D paints the union of a stroke once, even at overlapping
                     * miter triangles. Render opaque coverage, then apply its opacity
                     * once in Pixi's existing AlphaFilter, with a tight screen-space
                     * rectangle rather than a full-screen intermediate surface. */
                    var pad = w * Math.max(1, this.miterLimit) * 0.5 + 2;
                    area.x = Math.max(0, Math.floor(minX - pad)); area.y = Math.max(0, Math.floor(minY - pad));
                    area.width = Math.min(R.canvasWidth, Math.ceil(maxX + pad)) - area.x;
                    area.height = Math.min(R.canvasHeight, Math.ceil(maxY + pad)) - area.y;
                    if (!(area.width > 0 && area.height > 0)) return true;
                    virusAlpha.alpha = alpha;
                    g.filters = virusFilters;
                    g.stroke({ color: color, alpha: 1, width: w, alignment: 0.5,
                        join: this.lineJoin, cap: this.lineCap, miterLimit: this.miterLimit });
                } else {
                    g.filters = null;
                    g.fill({ color: color, alpha: alpha });
                }
                R._lmPxAdd(this.L.c, g);
                return true;
            };
            LP._lmRemovedVirusFill = function (this: LmFxDrawContext, cell: LmCell): boolean {
                return this._lmRemovedVirusShape(cell, false);
            };
            LP._lmRemovedVirusStroke = function (this: LmFxDrawContext, cell: LmCell): void {
                if (!this._lmRemovedVirusShape(cell, true)) this._miss('removed virus stroke');
            };
            LP._lmRemovedBand = function (this: LmFxDrawContext, x: number, y: number, r: number, color: string): boolean {
                /* No body raster or cell lookup: the old band is a direct circle fill. */
                return this._lmRemovedBody(x, y, r, color, false);
            };
            LP._lmRemovedBody = function (this: LmFxDrawContext, x: number, y: number, r: number, color: string, fallbackGradient: boolean, cell?: LmCell): boolean {
                if (fallbackGradient || this._clip ||
                    this.globalCompositeOperation !== 'source-over') return false;
                if ((this.shadowBlur || this.shadowOffsetX || this.shadowOffsetY) && !this._removedShadow) return false;
                var c = lmPxRgba(color);
                if (!c || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r < 0) return false;
                c = this._lmRemovedTintRgba(c);
                if (!c) return false;
                if (r === 0 || !(this.globalAlpha > 0)) return true;
                var a = c[3] * this.globalAlpha, wx = this._tx(x, y), wy = this._ty(x, y), wr = r * this._k();
                /* #142: the analytical disc at every radius _lmPixiRemovedCtx admits (up to 8192
                 * physical pixels): its edge one physical pixel wide (u_px), no disc bitmap */
                if (a > 0) {
                    this._lmRemovedShadow(wx, wy, wr, a);
                    // Physical bodies use the existing linked 3D pellet program; bands stay flat.
                    var P = R0._lmPixi;
                    this._disc(wx, wy, wr, c, a, !!(cell && P && R0._lm3dFoodProg(P as unknown as LmPixiWorldState)));
                }
                return true;
            };
        },
        /* B23/B24/B30: read-only polygon shadow plan & independent H/V filter pair slots. */
        _lmPixiPolygonShadowPlan(kind: LmPolygonShadowKind, spec: LmRemovedShadowSpec | null, minR: number, maxR: number, width: number, px: number, dpr: number, ydpr: number, miter: number, usedSlots: number, usedPixels: number, usedEffects: number): LmPolygonShadowPlan | null {
            if (!spec || !spec.color || spec.color.length < 4) return null;
            const c = spec.color;
            if (!Number.isFinite(c[0]) || !Number.isFinite(c[1]) || !Number.isFinite(c[2]) || !Number.isFinite(c[3])) return null;
            if (!Number.isFinite(spec.blur) || spec.blur < 0 || spec.blur > 40) return null;
            if (!Number.isFinite(spec.ox) || !Number.isFinite(spec.oy) || Math.abs(spec.ox) > 32 || Math.abs(spec.oy) > 32) return null;
            if (!Number.isFinite(px) || px <= 0 || !Number.isFinite(dpr) || dpr < 0.5 || dpr > 3 || !Number.isFinite(ydpr) || ydpr < 0.5 || ydpr > 3 || Math.abs(dpr - ydpr) > 1e-3) return null;
            if (!Number.isFinite(minR) || !Number.isFinite(maxR) || minR < 12 || maxR < minR || maxR > 256) return null;
            if (kind === 'fill') {
                if (width !== 0 || !Number.isFinite(miter) || miter < 1 || miter > 10) return null;
                if (spec.blur > 20 && (minR - 3) * px < 30) return null;
            } else {
                if (!Number.isFinite(width) || width <= 0 || width > 40 || width * px < 1 || !Number.isFinite(miter) || miter < 1 || miter > 10) return null;
                if (spec.blur > 20 && minR * px < 30) return null;
            }
            const sigma = spec.blur * 0.5;
            const rad = spec.blur > 0 ? Math.min(80, Math.ceil(2 * spec.blur)) : 0;
            const pad = Math.ceil((rad + 4) / dpr);
            const miterMargin = kind === 'fill' ? 0 : width * miter * 0.5;
            const side = Math.ceil(2 * (maxR + 3 + miterMargin) * px + 6 * dpr + 2 * pad * dpr + 2 * Math.max(Math.abs(spec.ox), Math.abs(spec.oy)));
            const cost = 3 * side * side;
            if (!Number.isFinite(cost) || cost <= 0 || usedSlots >= 8 ||
                usedPixels + cost > 1024 * 1024 || usedEffects + cost > 4 * 1024 * 1024) return null;
            return { kind, spec, width, miter, sigma, rad, pad, dpr, ydpr, cost };
        },
        _lmPixiRemovedVirusShadowPair(body: LmRemovedShadowSpec | null, stroke: LmRemovedShadowSpec | null, jelly: boolean, spikes: boolean, minR: number, maxR: number, width: number, px: number, dpr: number, ydpr: number, miter: number, usedSlots: number, usedPixels: number, usedEffects: number): LmPolygonShadowPairPlan | null {
            const needFill = !!jelly && !!body && body.color[3] > 0 && (body.blur !== 0 || body.ox !== 0 || body.oy !== 0);
            const needStroke = (!!jelly || !!spikes) && !!stroke && stroke.color[3] > 0 && (stroke.blur !== 0 || stroke.ox !== 0 || stroke.oy !== 0);
            let slots = usedSlots, pxSum = usedPixels, fxSum = usedEffects, count = 0, addedPx = 0;
            let fillPlan: LmPolygonShadowPlan | null = null, strokePlan: LmPolygonShadowPlan | null = null;
            if (needFill) {
                fillPlan = this._lmPixiPolygonShadowPlan('fill', body, minR, maxR, 0, px, dpr, ydpr, 1, slots, pxSum, fxSum);
                if (!fillPlan) return null;
                slots++; pxSum += fillPlan.cost; fxSum += fillPlan.cost; count++; addedPx += fillPlan.cost;
            }
            if (needStroke) {
                strokePlan = this._lmPixiPolygonShadowPlan('stroke', stroke, minR, maxR, width, px, dpr, ydpr, miter, slots, pxSum, fxSum);
                if (!strokePlan) return null;
                count++; addedPx += strokePlan.cost;
            }
            return { fill: fillPlan, stroke: strokePlan, count, pixels: addedPx };
        },
        _lmPixiPolygonShadowMark(P: LmPixiState): number {
            const g = P.removedGlow;
            return g && g.polyFrame === P.frameN ? (g.polyN || 0) : 0;
        },
        _lmPixiPolygonShadowRollback(P: LmPixiState, mark: number): void {
            const g = P.removedGlow;
            if (g && g.polyFrame === P.frameN) g.polyN = mark;
        },
        _lmPixiShadowSlotReserve(): LmPolygonShadowSlot | null {
            const P = this._lmPixi;
            if (!P) return null;
            const g = this._lmPixiRemovedGlowOwner();
            if (!g) return null;
            if (g.polyFrame !== P.frameN) { g.polyFrame = P.frameN; g.polyN = 0; }
            const idx = g.polyN || 0;
            if (idx >= 8) return null;
            const slots = g.polySlots || (g.polySlots = []);
            let slot = slots[idx];
            if (!slot) {
                let h: LmFxGlowPass | null = null, v: LmFxGlowPass | null = null;
                try {
                    h = this._lmPixiRemovedGlowPass(g.program, [1, 0], [0, 0, 0, 1], 1, 1, [0, 0], 'on');
                    v = this._lmPixiRemovedGlowPass(g.program, [0, 1], [0, 0, 0, 1], 1, 0, [0, 0], 'off');
                    slot = { h, v, filters: [h.filter, v.filter] };
                    slots[idx] = slot;
                } catch (e) {
                    try { if (h && h.filter) h.filter.destroy(false); } catch (e1) { }
                    try { if (v && v.filter) v.filter.destroy(false); } catch (e2) { }
                    return null;
                }
            }
            g.polyN = idx + 1;
            return slot;
        },
        _lmPixiPolygonShadowReserve(Ly: LmFxPictureLayer, plan: LmPolygonShadowPlan): LmPolygonShadowReserve | null {
            const P = this._lmPixi, X: LmPixiApi | undefined = window.PIXI;
            if (!P || !X || typeof X.Rectangle !== 'function') return null;
            const mark = this._lmPixiPolygonShadowMark(P);
            const slot = this._lmPixiShadowSlotReserve();
            if (!slot) return null;
            const gBefore = Ly.virusGraphicN || 0;
            const shape = this._lmPixiRemovedGraphic(Ly, false);
            if (!shape) {
                this._lmPixiPolygonShadowRollback(P, mark);
                Ly.virusGraphicN = gBefore;
                return null;
            }
            try {
                if (!shape.filterArea) shape.filterArea = new X.Rectangle(0, 0, 1, 1);
            } catch (e) {
                this._lmPixiPolygonShadowRollback(P, mark);
                Ly.virusGraphicN = gBefore;
                return null;
            }
            return { shape, slot, filters: slot.filters, plan };
        },
        _lmPixiPolygonShadowDraw(reserve: LmPolygonShadowReserve, points: ArrayLike<number>, start: number, end: number, closed: boolean, left: number, top: number, scale: number, paintAlpha: number, width: number, join: CanvasLineJoin, cap: CanvasLineCap, miterLimit: number, canvasW: number, canvasH: number, Ly: LmFxDrawLayer): boolean {
            const { shape, slot, filters, plan } = reserve;
            if (!shape || shape.destroyed || !(end > start)) return false;
            const ox = plan.spec.ox / plan.dpr, oy = plan.spec.oy / plan.dpr;
            const area = shape.filterArea;
            if (!area) return false;
            shape.clear();
            const x0 = left + points[start] * scale + ox, y0 = top + points[start + 1] * scale + oy;
            let minX = x0, maxX = x0, minY = y0, maxY = y0;
            shape.moveTo(x0, y0);
            for (let i = start + 2; i < end; i += 2) {
                const sx = left + points[i] * scale + ox, sy = top + points[i + 1] * scale + oy;
                if (sx < minX) minX = sx;
                if (sx > maxX) maxX = sx;
                if (sy < minY) minY = sy;
                if (sy > maxY) maxY = sy;
                shape.lineTo(sx, sy);
            }
            if (plan.kind === 'fill' || closed) shape.closePath();
            const areaPad = plan.kind === 'fill' ? 2 : width * Math.max(1, miterLimit) * 0.5 + 2;
            area.x = Math.floor(minX - areaPad);
            area.y = Math.floor(minY - areaPad);
            area.width = Math.max(1, Math.ceil(maxX + areaPad) - area.x);
            area.height = Math.max(1, Math.ceil(maxY + areaPad) - area.y);
            if (area.x + area.width + plan.pad <= 0 || area.x - plan.pad >= canvasW ||
                area.y + area.height + plan.pad <= 0 || area.y - plan.pad >= canvasH) return true;
            slot.h.filter.resolution = plan.dpr;
            slot.h.filter.padding = plan.pad;
            slot.h.uniforms.uniforms.uKernel.set([plan.sigma, plan.rad]);
            slot.h.uniforms.update();
            slot.v.filter.resolution = plan.dpr;
            slot.v.filter.padding = 0;
            slot.v.uniforms.uniforms.uKernel.set([plan.sigma, plan.rad]);
            const sc = plan.spec.color;
            slot.v.uniforms.uniforms.uGlowColor.set([sc[0], sc[1], sc[2], sc[3] * paintAlpha]);
            slot.v.uniforms.update();
            shape.filters = filters;
            if (plan.kind === 'fill') shape.fill({ color: 0xffffff, alpha: 1 });
            else shape.stroke({ color: 0xffffff, alpha: 1, width, alignment: 0.5, join, cap, miterLimit });
            (Ly.removedFiltered || (Ly.removedFiltered = [])).push(shape);
            this._lmPxAdd(Ly.c, shape);
            return true;
        },
    });
    window._lmCore_render_2d_pixi_draw = true;
})();
