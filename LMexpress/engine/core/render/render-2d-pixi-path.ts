// @ts-check
/* render-2d-pixi-path.js: the typed state and path methods of the stand-in 2D context
 * (_lmPixiInstallPath), the identity, wave, battle and border contexts, the border strips and
 * the ghost mask rectangle.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        /* Install typed state/path methods on the existing cached stand-in prototype. */
        _lmPixiInstallPath(LP: LmFxPathContext): void {
            const LMPX_TAU = Math.PI * 2;
            const LMPX_KEYS: (keyof LmFxPaintState)[] = ['globalAlpha', 'strokeStyle', 'fillStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline', 'direction', 'lineCap', 'lineJoin',
                'miterLimit', 'lineDashOffset', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY', 'globalCompositeOperation', 'filter',
                'imageSmoothingEnabled', 'imageSmoothingQuality'];
            function copy<K extends keyof LmFxPaintState>(to: LmFxPaintState, from: LmFxPaintState, key: K): void {
                to[key] = from[key];
            }
            /* the state of c (into s, made when not given): save, and the start of a feature (O1) */
            function snap(c: LmFxPathContext, s: LmFxSavedState | undefined): LmFxSavedState {
                s = s || { globalAlpha: c.globalAlpha, strokeStyle: c.strokeStyle, fillStyle: c.fillStyle, lineWidth: c.lineWidth, font: c.font, textAlign: c.textAlign, textBaseline: c.textBaseline, direction: c.direction, lineCap: c.lineCap, lineJoin: c.lineJoin, miterLimit: c.miterLimit, lineDashOffset: c.lineDashOffset, shadowBlur: c.shadowBlur, shadowColor: c.shadowColor, shadowOffsetX: c.shadowOffsetX, shadowOffsetY: c.shadowOffsetY, globalCompositeOperation: c.globalCompositeOperation, filter: c.filter, imageSmoothingEnabled: c.imageSmoothingEnabled, imageSmoothingQuality: c.imageSmoothingQuality, m: [0, 0, 0, 0, 0, 0], dash: c._dash, clip: c._clip };
                for (var i = 0; i < LMPX_KEYS.length; i++) copy(s, c, LMPX_KEYS[i]);
                for (i = 0; i < 6; i++) s.m[i] = c.m[i];
                s.dash = c._dash;
                s.clip = c._clip;
                return s;
            }
            LP.save = function (this: LmFxPathContext) {
                this._st[this._sn] = snap(this, this._st[this._sn]);
                this._sn++;
            };
            /* O1 (#74 PX-12D): the state a feature starts with (_lmPixiFeature), and no miss of it yet */
            LP._lmFeatSnap = function (this: LmFxPathContext) {
                this._fs = snap(this, this._fs);
                this._fMiss = false;
                this._fTaint = false;
            };
            /* ... given to the 2D context x the feature is painted on instead, x's transform #canvas's
             * (world units): the clip (a circle, in world units), the transform and the paint state.
             * A gradient or pattern of the stand-in is no CanvasGradient: x keeps its own there. */
            LP._lmFeatApply = function (this: LmFxPathContext, x: CanvasRenderingContext2D) {
                var s = this._fs;
                if (!s) return;
                if (s.clip) {
                    x.beginPath();
                    if (s.clip.length === 3) x.arc(s.clip[0], s.clip[1], s.clip[2], 0, LMPX_TAU);
                    else {
                        for (var ci = 0; ci + 1 < s.clip.length; ci += 2) {
                            if (ci) x.lineTo(s.clip[ci], s.clip[ci + 1]);
                            else x.moveTo(s.clip[ci], s.clip[ci + 1]);
                        }
                        x.closePath();
                    }
                    x.clip();
                }
                x.transform(s.m[0], s.m[1], s.m[2], s.m[3], s.m[4], s.m[5]);
                var xs = x as unknown as Record<string, unknown>;
                for (var i = 0; i < LMPX_KEYS.length; i++) {
                    var v = s[LMPX_KEYS[i]];
                    if (typeof v !== 'object') xs[LMPX_KEYS[i]] = v;
                }
                x.setLineDash(s.dash);
                x.beginPath();
            };
            LP.restore = function (this: LmFxPathContext) {
                if (this._sn <= 0) return;
                var s = this._st[--this._sn];
                for (var i = 0; i < LMPX_KEYS.length; i++) copy(this, s, LMPX_KEYS[i]);
                for (i = 0; i < 6; i++) this.m[i] = s.m[i];
                this._dash = s.dash;
                this._clip = s.clip;
            };
            /* a new frame: the default state (as a fresh 2D context) */
            LP._reset = function (this: LmFxPathContext) {
                this._sn = 0;
                this.globalAlpha = 1;
                this.strokeStyle = this.fillStyle = '#000000';
                this.lineWidth = 1;
                this.font = '10px sans-serif';
                this.textAlign = 'start';
                this.textBaseline = 'alphabetic';
                this.direction = 'ltr';
                this.lineCap = 'butt';
                this.lineJoin = 'miter';
                this.miterLimit = 10;
                this.lineDashOffset = 0;
                this.shadowBlur = 0;
                this.shadowColor = 'rgba(0, 0, 0, 0)';
                this.shadowOffsetX = this.shadowOffsetY = 0;
                this.globalCompositeOperation = 'source-over';
                this.filter = 'none';
                this.imageSmoothingEnabled = true;
                this.imageSmoothingQuality = 'low';
                this.m[0] = 1; this.m[1] = 0; this.m[2] = 0; this.m[3] = 1; this.m[4] = 0; this.m[5] = 0;
                this._dash = [];
                this._clip = null;
                this._lmRemovedDone();
                this.beginPath();
            };
            LP.translate = function (this: LmFxPathContext, x: number, y: number) {
                var m = this.m;
                m[4] += m[0] * x + m[2] * y;
                m[5] += m[1] * x + m[3] * y;
            };
            LP.scale = function (this: LmFxPathContext, x: number, y: number) {
                var m = this.m;
                m[0] *= x; m[1] *= x; m[2] *= y; m[3] *= y;
            };
            LP.rotate = function (this: LmFxPathContext, a: number) {
                var m = this.m, c = Math.cos(a), s = Math.sin(a), a0 = m[0], b0 = m[1], c0 = m[2], d0 = m[3];
                m[0] = a0 * c + c0 * s; m[1] = b0 * c + d0 * s;
                m[2] = c0 * c - a0 * s; m[3] = d0 * c - b0 * s;
            };
            LP.transform = function (this: LmFxPathContext, a: number, b: number, c: number, d: number, e: number, f: number) {
                var m = this.m, a0 = m[0], b0 = m[1], c0 = m[2], d0 = m[3];
                m[0] = a0 * a + c0 * b; m[1] = b0 * a + d0 * b;
                m[2] = a0 * c + c0 * d; m[3] = b0 * c + d0 * d;
                m[4] += a0 * e + c0 * f; m[5] += b0 * e + d0 * f;
            };
            LP.setTransform = function (this: LmFxPathContext, a: number | LmFxTransform, b?: number, c?: number, d?: number, e?: number, f?: number) {
                if (a && typeof a === 'object') { f = a.f; e = a.e; d = a.d; c = a.c; b = a.b; a = a.a; }
                var m = this.m;
                m[0] = Number(a); m[1] = Number(b); m[2] = Number(c); m[3] = Number(d); m[4] = Number(e); m[5] = Number(f);
            };
            LP.resetTransform = function (this: LmFxPathContext) { this.setTransform(1, 0, 0, 1, 0, 0); };
            LP.getTransform = function (this: LmFxPathContext) { var m = this.m; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; };
            LP.setLineDash = function (this: LmFxPathContext, d: ArrayLike<number>) {
                if (!d || typeof d.length !== 'number') return;
                var n = d.length >>> 0;
                if (!n) { this._dash = []; return; }
                var a = new Array(n), sum = 0;
                for (var i = 0; i < n; i++) {
                    var v = +d[i];
                    if (!Number.isFinite(v) || v < 0) return;
                    a[i] = v;
                    sum += v;
                }
                if (!Number.isFinite(sum)) return;
                this._dash = sum > 0 ? (n % 2 ? a.concat(a) : a) : [];
            };
            LP.getLineDash = function (this: LmFxPathContext) { return this._dash.slice(); };
            LP.measureText = function (this: LmFxPathContext, t: string) {
                var c = this.R._textCtx;
                if (!c) return { width: 0 };
                c.font = this.font;
                c.textAlign = this.textAlign;
                c.textBaseline = this.textBaseline;
                return c.measureText(t);
            };
            /* styles the stand-in can draw only in part: a marker object */
            LP.createLinearGradient = function (this: LmFxPathContext, x0: number, y0: number, x1: number, y1: number) { return { _lmPx: 'lin', x0: x0, y0: y0, x1: x1, y1: y1, gm: this.m.slice(), stops: [] as (number | string)[], addColorStop: function (this: LmFxGradient, o: number, c: string) { this.stops.push(+o, c); } }; };
            LP.createRadialGradient = function (this: LmFxPathContext, x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) { return { _lmPx: 'rad', x0: x0, y0: y0, r0: r0, x1: x1, y1: y1, r1: r1, gm: this.m.slice(), stops: [] as (number | string)[], addColorStop: function (this: LmFxGradient, o: number, c: string) { this.stops.push(+o, c); } }; };
            LP.createPattern = function (this: LmFxPathContext, img: LmFxPicture | null, rep: string | null) { return img ? { _lmPx: 'pat', img: img, rep: rep } : null; };
            /* a clip to one full circle (the death cinematic's skins, drawImage below) or to one polygon
             * (its points: the jelly perimeter of a Dying Light virus, of which only drawImage is
             * drawn); any other: not drawn */
            LP.clip = function (this: LmFxPathContext) {
                var s = this._subN === 1 ? this._sub[0] : null;
                if (s && s.circ && s.only && !this._clip) this._clip = [s.circ[0], s.circ[1], s.circ[2]];
                else if (s && !s.circ && !this._clip && s.e - s.s >= 6 && s.e - s.s <= 4096) this._clip = this._p.slice(s.s, s.e);
                else this._miss('clip');
            };
            LP.clearRect = function (this: LmFxPathContext) { };
            LP.isPointInPath = function (this: LmFxPathContext) { return false; };
            /* the transformed point */
            LP._tx = function (this: LmFxPathContext, x: number, y: number) { return this.m[0] * x + this.m[2] * y + this.m[4]; };
            LP._ty = function (this: LmFxPathContext, x: number, y: number) { return this.m[1] * x + this.m[3] * y + this.m[5]; };
            /* world units per user unit (uniform scale / rotation) */
            LP._k = function (this: LmFxPathContext) { var m = this.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); };
            LP._axis = function (this: LmFxPathContext) { var m = this.m; return Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9; };
            LP._miss = function (this: LmFxPathContext, why: string) {
                /* O1 (#74 PX-12D): within a feature (_lmPixiFeature) the whole feature is painted by
                 * Canvas2D instead; a picture WebGL may not read (no CORS) PixiJS cannot show at all,
                 * not even in such a painting: that one is counted, the rest of the feature stays */
                if (this._lmFeat) {
                    this._fMiss = true;
                    if (why === 'tainted image' || why === 'tainted pattern') this._fTaint = true;
                }
                var P = this.R._lmPixi;
                if (!P) return;
                P.fxMiss = (P.fxMiss || 0) + 1;
                P.fxMissWhy = why;
                /* PX-12D: the count of each reason, only while a diagnostic set the map (glbatch) */
                var by = P.fxMissBy;
                if (by) by[why] = (by[why] || 0) + 1;
            };
            LP.beginPath = function (this: LmFxPathContext) {
                this._pn = 0;
                this._subN = 0;
                this._cur = null;
            };
            LP._newSub = function (this: LmFxPathContext) {
                var s = this._sub[this._subN] || (this._sub[this._subN] = { s: 0, e: 0, closed: false, circ: null, lazyN: 0, only: true, pre: 0, lazyAt: 0, lazyStart: 0, lazySweep: 0 });
                this._subN++;
                s.s = s.e = this._pn;
                s.closed = false;
                s.circ = null;
                s.lazyN = 0;
                s.only = true;
                s.pre = 0;
                this._cur = s;
                return s;
            };
            LP._pt = function (this: LmFxPathContext, x: number, y: number) {
                var p = this._p, n = this._pn;
                p[n] = x;
                p[n + 1] = y;
                this._pn = n + 2;
                if (this._cur) this._cur.e = this._pn;
            };
            LP._lmArcPoints = function (this: LmFxPathContext, s: LmFxSubpath | null) {
                if (!s || !s.lazyN || !s.circ) return;
                var n = s.lazyN, p = this._p, o = s.lazyAt;
                for (var i = 0; i <= n; i++) {
                    var a = s.lazyStart + s.lazySweep * i / n;
                    p[o++] = s.circ[0] + Math.cos(a) * s.circ[2];
                    p[o++] = s.circ[1] + Math.sin(a) * s.circ[2];
                }
                s.lazyN = 0;
            };
            LP._lmResumeClosed = function (this: LmFxPathContext, c: LmFxSubpath) {
                this._lmArcPoints(c);
                var first = c.s;
                var next = this._newSub();
                this._pt(this._p[first], this._p[first + 1]);
                next.pre = 1;
                return next;
            };
            LP.moveTo = function (this: LmFxPathContext, x: number, y: number) {
                const sub = this._newSub();
                this._pt(this._tx(x, y), this._ty(x, y));
                sub.pre = 1;
            };
            LP.lineTo = function (this: LmFxPathContext, x: number, y: number) {
                const sub = !this._cur ? this._newSub() : this._cur.closed ? this._lmResumeClosed(this._cur) : this._cur;
                this._pt(this._tx(x, y), this._ty(x, y));
                if (sub.circ) sub.only = false;
                else sub.pre++;
            };
            LP.closePath = function (this: LmFxPathContext) {
                if (this._cur && this._cur.e > this._cur.s) this._cur.closed = true;
            };
            LP.rect = function (this: LmFxPathContext, x: number, y: number, w: number, h: number) {
                this.moveTo(x, y);
                this.lineTo(x + w, y);
                this.lineTo(x + w, y + h);
                this.lineTo(x, y + h);
                this.closePath();
            };
            LP.quadraticCurveTo = function (this: LmFxPathContext, cx: number, cy: number, x: number, y: number) {
                if (!this._cur) this.moveTo(cx, cy);
                else if (this._cur.closed) this._lmResumeClosed(this._cur);
                this._lmArcPoints(this._cur);
                var p = this._p, n = this._pn, m = this.m;
                var x0 = p[n - 2], y0 = p[n - 1], qx = this._tx(cx, cy), qy = this._ty(cx, cy), ex = this._tx(x, y), ey = this._ty(x, y);
                for (var i = 1; i <= 12; i++) {
                    var t = i / 12, u = 1 - t;
                    this._pt(u * u * x0 + 2 * u * t * qx + t * t * ex, u * u * y0 + 2 * u * t * qy + t * t * ey);
                }
                void m;
                if (this._cur) this._cur.only = false;
            };
            LP.bezierCurveTo = function (this: LmFxPathContext, c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
                if (!this._cur) this.moveTo(c1x, c1y);
                else if (this._cur.closed) this._lmResumeClosed(this._cur);
                this._lmArcPoints(this._cur);
                var p = this._p, n = this._pn;
                var x0 = p[n - 2], y0 = p[n - 1], ax = this._tx(c1x, c1y), ay = this._ty(c1x, c1y), bx = this._tx(c2x, c2y), by = this._ty(c2x, c2y), ex = this._tx(x, y), ey = this._ty(x, y);
                for (var i = 1; i <= 16; i++) {
                    var t = i / 16, u = 1 - t;
                    this._pt(u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex, u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey);
                }
                if (this._cur) this._cur.only = false;
            };
            LP.ellipse = function (this: LmFxPathContext, x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw?: boolean) {
                if (Math.abs(rx - ry) < 1e-6 && !rot) return this.arc(x, y, rx, a0, a1, ccw);
                this._miss('ellipse');
            };
            /* Canvas2D arc: a line from the current point to its start, then the arc; a full turn is
             * remembered (circ) so a fill draws one disc and a stroke one ring */
            LP.arc = function (this: LmFxPathContext, x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean) {
                if (!(r >= 0)) return;
                var cx = this._tx(x, y), cy = this._ty(x, y), k = this._k(), rw = r * k;
                var rot = Math.atan2(this.m[1], this.m[0]);
                var sw = a1 - a0, full = false;
                if (!ccw) {
                    if (sw >= LMPX_TAU) { sw = LMPX_TAU; full = true; } else { sw = sw % LMPX_TAU; if (sw < 0) sw += LMPX_TAU; }
                } else {
                    sw = a0 - a1;
                    if (sw >= LMPX_TAU) { sw = LMPX_TAU; full = true; } else { sw = sw % LMPX_TAU; if (sw < 0) sw += LMPX_TAU; }
                    sw = -sw;
                }
                /* segments: the chord stays within a fifth of a device pixel of the circle */
                var R = this.R, px = rw * (R.scale || 1) * (R.dpr || 1), step = px > 0.2 ? 2 * Math.acos(Math.max(-1, 1 - 0.2 / px)) : 1;
                var n = Math.max(2, Math.min(720, Math.ceil(Math.abs(sw) / Math.max(step, 0.005))));
                var start = a0 + rot;
                var sx = cx + Math.cos(start) * rw, sy = cy + Math.sin(start) * rw;
                var c = this._cur;
                if (c && !c.closed) this._lmArcPoints(c);
                var fresh = !c || c.e === c.s;
                if (c && c.closed) {
                    c = this._lmResumeClosed(c);
                    fresh = false;
                } else if (!c) c = this._newSub();
                /* a point before the arc: inside the circle (a fill) or its start (a stroke) */
                var pre = c.e - c.s;
                var onStart = pre === 2 && Math.abs(this._p[c.s] - sx) < 1e-3 * Math.max(1, rw) && Math.abs(this._p[c.s + 1] - sy) < 1e-3 * Math.max(1, rw);
                var inside = pre === 2 && Math.hypot(this._p[c.s] - cx, this._p[c.s + 1] - cy) <= rw * 1.0001;
                if (full && (fresh || onStart || inside) && !c.circ) {
                    c.circ = [cx, cy, rw, onStart || fresh ? 1 : 0];
                    if (c.only) {
                        c.lazyAt = this._pn;
                        c.lazyStart = start;
                        c.lazySweep = sw;
                        c.lazyN = n;
                        c.e = this._pn += 2 * (n + 1);
                        return;
                    }
                } else c.only = false;
                for (var i = 0; i <= n; i++) {
                    var a = start + sw * i / n;
                    this._pt(cx + Math.cos(a) * rw, cy + Math.sin(a) * rw);
                }
            };

        },

        /* Layer k stand-in 2D context only when Pixi FX is active, #canvas has no prior ink, and
         * the layer has an unclipped identity source-over state (waves, Battle Royale). */
        _lmPixiIdentityCtx(k: number): LmPixiCtx2D | null {
            var P = this._lmPixi;
            if (!P || !P.fxOk || P.ink || !this._lmPixiActive()) return null;
            var c = this._lmPixiCtxFor(k);
            if (!c) return null;
            var m = c.m;
            if (!m || m[0] !== 1 || m[1] !== 0 || m[2] !== 0 || m[3] !== 1 || m[4] !== 0 || m[5] !== 0 ||
                c._clip || c.globalCompositeOperation !== 'source-over' || (c.filter && c.filter !== 'none')) return null;
            return c;
        },
        _lmPixiWaveCtx(waves: ArrayLike<LmWave | null | undefined>, now: number): LmPixiCtx2D | null {
            var P = this._lmPixi;
            if (!P || !P.fxProg || !P.fxProg['ann']) return null;
            var split = defaultSettings.splitRangeColor || '#00e6ff';
            if (!this._lmPixiRgba(split)) return null;
            for (var i = 0; i < waves.length; i++) {
                var w = waves[i];
                if (!w || !w.time) continue;
                var r = Math.max(1, (now - w.time) / 2);
                if (r > (w.wavelength || 1000)) continue;
                var color = w.moreAnimation && r > 1160 && r > (w.wavelength + 760) / 2 ? split : (w.color || '#00e6ff');
                var tr = typeof color === 'string' && color.charAt(0) === '#' && color.length === 7 ? color + '00' : 'rgba(0,0,0,0)';
                if (!Number.isFinite(r) || !Number.isFinite(w.x) || !Number.isFinite(w.y) || !this._lmPixiRgba(color) || !this._lmPixiRgba(tr)) return null;
            }
            return this._lmPixiIdentityCtx(1);
        },
        _lmPixiBattleCtx(): LmPixiCtx2D | null {
            var P = this._lmPixi, br = window.legendmod && window.legendmod.battleRoyale;
            if (!P || !P.fxProg || !P.fxProg['danger'] || !br || !br.state) return null;
            var lm = window.legendmod;
            if (!(br.radius === br.maxRadius || br.radius <= 0)) {
                var w = lm.mapMaxX - lm.mapMinX, h = lm.mapMaxY - lm.mapMinY;
                if (!(Number.isFinite(br.x) && Number.isFinite(br.y) && Number.isFinite(br.radius) &&
                    Number.isFinite(lm.mapMinX) && Number.isFinite(lm.mapMinY) && Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0 &&
                    this._lmPixiRgba(defaultSettings.dangerAreaColor))) return null;
            }
            if (!(br.state > 2 || br.targetRadius <= 0)) {
                if (!(Number.isFinite(br.targetX) && Number.isFinite(br.targetY) && br.targetRadius >= 20 &&
                    this._lmPixiRgba(defaultSettings.safeAreaColor))) return null;
            }
            return this._lmPixiIdentityCtx(1);
        },
        /* PX-15B G1/G2: four (or one) pairwise-disjoint strips covering border glow without double blend */
        _lmBorderStrips(x0: number, y0: number, x1: number, y1: number, p: number, out: Float64Array): number {
            var L = x0 - p, T = y0 - p, R = x1 + p, B = y1 + p;
            var l = x0 + p, t = y0 + p, r = x1 - p, b = y1 - p, n = 0;
            function add(a: number, c: number, d: number, e: number): void {
                if (d > a && e > c) {
                    var o = n++ * 4;
                    out[o] = a; out[o + 1] = c; out[o + 2] = d; out[o + 3] = e;
                }
            }
            if (r <= l || b <= t) add(L, T, R, B);
            else { add(L, T, R, t); add(L, b, R, B); add(L, t, l, b); add(r, t, R, b); }
            return n;
        },
        /* #74 O8: the strips of a closed polyline's glow (points p[start..end), x y pairs; pad:
         * how far the glow reaches in world units). Each segment gets the strip between the rays
         * from the centre (the mean of the points) through its ends, from inside the nearest point
         * to outside the farthest point by pad (an annulus sector, the outer chord moved out so
         * that it stays past it), so the strips cover all the glow and do not overlap. segs: start
         * xy, end xy of each segment; out (10 per strip): start ray inner xy and outer xy, end ray
         * inner xy and outer xy, the first segment that reaches the strip and their number (a
         * circular run). 0: not a polyline the strips can take (fewer than 3 or more than 64
         * segments, not finite, not star-shaped round the centre, a segment turning a right angle
         * or more round it). */
        _lmBorderPolyStrips(p: ArrayLike<number>, start: number, end: number, pad: number, segs: Float64Array, out: Float64Array): number {
            var n = 0, cx = 0, cy = 0, i: number, j: number;
            if (!(pad >= 0 && Number.isFinite(pad))) return 0;
            var same = function (a: number, b: number): boolean {
                return Math.abs(p[a] - p[b]) + Math.abs(p[a + 1] - p[b + 1]) <= 1e-9 * (1 + Math.abs(p[a]) + Math.abs(p[a + 1]));
            };
            /* (the closing point on the first, as drawMapBorders draws it: no segment) */
            while (end - start >= 4 && same(end - 2, start)) end -= 2;
            for (i = start; i + 1 < end; i += 2) {
                var x = p[i], y = p[i + 1];
                if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
                /* (a point on the one before it: no segment) */
                if (i > start && same(i, i - 2)) continue;
                if (n >= 64) return 0;
                segs[n * 4] = x; segs[n * 4 + 1] = y;
                cx += x; cy += y;
                n++;
            }
            if (n < 3) return 0;
            cx /= n; cy /= n;
            for (i = 0; i < n; i++) {
                j = i + 1 < n ? i + 1 : 0;
                segs[i * 4 + 2] = segs[j * 4]; segs[i * 4 + 3] = segs[j * 4 + 1];
            }
            /* the turn of each segment round the centre: one sign, under a right angle, one turn in all */
            var turn = 0, sign = 0, rMax = 0, rMin = Infinity;
            var turns = new Float64Array(n);
            for (i = 0; i < n; i++) {
                var ax = segs[i * 4] - cx, ay = segs[i * 4 + 1] - cy, bx = segs[i * 4 + 2] - cx, by = segs[i * 4 + 3] - cy;
                var ra = Math.hypot(ax, ay);
                if (!(ra > 0)) return 0;
                var t = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
                if (!(Math.abs(t) > 0 && Math.abs(t) < Math.PI / 2)) return 0;
                if (!sign) sign = t > 0 ? 1 : -1;
                else if ((t > 0 ? 1 : -1) !== sign) return 0;
                turns[i] = Math.abs(t);
                turn += t;
                if (ra > rMax) rMax = ra;
                /* the nearest point of the segment to the centre */
                var dx = bx - ax, dy = by - ay, ll = dx * dx + dy * dy;
                var f = ll > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / ll)) : 0;
                var rs = Math.hypot(ax + dx * f, ay + dy * f);
                if (rs < rMin) rMin = rs;
            }
            if (Math.abs(Math.abs(turn) - 2 * Math.PI) > 1e-6) return 0;
            var rIn = Math.max(0, rMin - pad), rOut = rMax + pad;
            for (i = 0; i < n; i++) {
                var prev = i ? i - 1 : n - 1;
                var vx = segs[i * 4] - cx, vy = segs[i * 4 + 1] - cy, rv = Math.hypot(vx, vy);
                var ux = vx / rv, uy = vy / rv;
                var ro = rOut / Math.cos(Math.max(turns[i], turns[prev]) * 0.5);
                var ix = cx + ux * rIn, iy = cy + uy * rIn, ox = cx + ux * ro, oy = cy + uy * ro;
                /* the start ray of strip i and the end ray of strip prev: the same corners */
                var o = i * 10, q = prev * 10 + 4;
                out[o] = out[q] = ix; out[o + 1] = out[q + 1] = iy;
                out[o + 2] = out[q + 2] = ox; out[o + 3] = out[q + 3] = oy;
            }
            /* the segments that reach each strip (their box grown by pad meets the strip's box):
             * all but the longest circular run of those that do not */
            for (i = 0; i < n; i++) {
                var so = i * 10, l = Infinity, tp = Infinity, r = -Infinity, b = -Infinity;
                for (var c = 0; c < 8; c += 2) {
                    var qx = out[so + c], qy = out[so + c + 1];
                    if (qx < l) l = qx; if (qx > r) r = qx;
                    if (qy < tp) tp = qy; if (qy > b) b = qy;
                }
                var gap = 0, run = 0, gapEnd = 0;
                for (var k = 0; k < 2 * n; k++) {
                    var g = k % n, g4 = g * 4;
                    var reach = Math.min(segs[g4], segs[g4 + 2]) - pad <= r && Math.max(segs[g4], segs[g4 + 2]) + pad >= l &&
                        Math.min(segs[g4 + 1], segs[g4 + 3]) - pad <= b && Math.max(segs[g4 + 1], segs[g4 + 3]) + pad >= tp;
                    if (reach) run = 0;
                    else if (++run > gap && run <= n) {
                        gap = run;
                        gapEnd = g;
                    }
                }
                out[so + 8] = gap ? (gapEnd + 1) % n : 0;
                out[so + 9] = n - gap;
            }
            return n;
        },
        /* PX-15B G1/G2: preflight native border-glow eligibility before drawMapBorders runs */
        _lmPixiBorderCtx(x0: number, y0: number, x1: number, y1: number, color: string, lw: number): LmPixiCtx2D | null {
            var P = this._lmPixi, lm = window.legendmod;
            var blur = this._lmBorderGlowBlur();
            /* glow size 0 (TH-R01): the plain border in the map layer, as with the glow off */
            if (blur === 0) return P ? this._lmPixiCtxFor(1) : null;
            if (!P || !P.fxOk || !P.fxProg || P.ink || !this._lmPixiActive()) return null;
            /* The theme slider's 0..40 range has a bounded analytical path.
             * Imported values above the tested range retain Canvas2D. */
            if (blur > 40) return null;
            if (!(Number.isFinite(lw) && lw > 0 && Number.isFinite(blur) && blur >= 0) ||
                !this._lmPixiRgba(color || defaultSettings.bordersColor || '#FF0000') ||
                !this._lmPixiRgba(defaultSettings.borderGlowColor || color || defaultSettings.bordersColor || '#FF0000')) {
                return null;
            }
            if (![x0, y0, x1, y1].every(Number.isFinite) || x1 - x0 < 1000 || y1 - y0 < 1000) return null;
            if (lm && lm.isLegendWorld) {
                /* the deformed border: a polyline, its glow in strips (#74 O8) */
                if (this.isLegendWorldMapDeformationVisible && this.isLegendWorldMapDeformationVisible() && !P.fxProg['bstrip']) return null;
            } else if (!P.fxProg['bglow'] || x1 - x0 <= 4 * lw || y1 - y0 <= 4 * lw) {
                return null;
            }
            var c = this._lmPixiIdentityCtx(1);
            if (!c || !c._dash || c._dash.length || c.lineCap !== 'butt' || c.shadowOffsetX || c.shadowOffsetY) return null;
            return c;
        },
        /* PX-35: 64px-rounded physical bounds (returns false cleanly when completely offscreen) */
        _lmGhostMaskRect(discs: ArrayLike<{ circ?: number[] | null }>, n: number, blur: number, out: Float64Array): boolean {
            var P = this._lmPixi;
            var W = P && P.canvas && P.canvas.width ? P.canvas.width : this.canvasWidth;
            var H = P && P.canvas && P.canvas.height ? P.canvas.height : this.canvasHeight;
            var cw = this.canvasWidth || W, ch = this.canvasHeight || H, s = this.scale || 1;
            if (!(W > 0 && H > 0 && cw > 0 && ch > 0 && s > 0 && n > 0 && Number.isInteger(n) && Number.isFinite(blur) && blur >= 0)) return false;
            var dx = W / cw, dy = H / ch, px = s * dx, py = s * dy;
            var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (var i = 0; i < n; i++) {
                var c = discs[i]?.circ;
                if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1]) || !Number.isFinite(c[2]) || c[2] < 0) return false;
                var x = W * 0.5 + (c[0] - this.camX) * px, y = H * 0.5 + (c[1] - this.camY) * py;
                if (x - c[2] * px < x0) x0 = x - c[2] * px;
                if (x + c[2] * px > x1) x1 = x + c[2] * px;
                if (y - c[2] * py < y0) y0 = y - c[2] * py;
                if (y + c[2] * py > y1) y1 = y + c[2] * py;
            }
            var pad = Math.ceil(2 * blur) + 2;
            if (x1 + pad <= 0 || y1 + pad <= 0 || x0 - pad >= W || y0 - pad >= H) return false;
            x0 = Math.floor(Math.max(-pad, x0 - pad) / 64) * 64;
            y0 = Math.floor(Math.max(-pad, y0 - pad) / 64) * 64;
            x1 = Math.ceil(Math.min(W + pad, x1 + pad) / 64) * 64;
            y1 = Math.ceil(Math.min(H + pad, y1 + pad) / 64) * 64;
            out[0] = x0; out[1] = y0; out[2] = x1 - x0; out[3] = y1 - y0;
            return out[2] > 0 && out[3] > 0;
        },
    });
    window._lmCore_render_2d_pixi_path = true;
})();
