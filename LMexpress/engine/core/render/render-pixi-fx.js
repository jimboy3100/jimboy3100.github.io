/* render-pixi-fx.js — the PixiJS renderer: what the Canvas2D code draws under and over the cells
 * (#canvas and overlayCanvas in a GPU frame) and the background, drawn by PixiJS (_lmPixiFxBuild).
 */
(function () {
    var drawRender = window.drawRender = window.legendmod2 = (window.drawRender || {});

    window._lmMergeDescriptors(drawRender, {
        /* What the Canvas2D code draws under and over the cells
         * (#canvas and overlayCanvas in a GPU frame) and the background, drawn by PixiJS.
         *
         * The drawing code itself is not copied. Each routed caller (renderFrame: drawSectors,
         * drawMapBorders, drawVirusesRange, drawGhostCells, drawViewPorts, drawCustomBackgrounds,
         * drawPostCellOverlays, LMHudHelpers.frame, the death particles, drawRings, drawLmPings, ...) draws
         * as before, on a stand-in 2D context (_lmPixiCtxFor) that turns its paths, texts and images into
         * GPU instances of the shared GLSL:
         *   strokes of full circles      the multibox ring program (_lmGlslMbRing), edges as buildWebGLSelectedRingData
         *   other strokes                the line program (_lmGlslLine), dashes walked on the CPU (Canvas2D dash
         *                                semantics along the whole path), miter joins as segment extensions
         *   fills of circles             the food disc program (_lmGlslFood: the canvas edge), or with a shadow,
         *                                a linear gradient or a radial one from its centre (spawn burst flash) the
         *                                soft disc program below (ghost glow, bubbles)
         *   other fills                  triangles of the Expanding Land material program (_lmGlslElMap)
         *   fillText / strokeText        the label atlas (_lmRasterText, getOrCreateTextTexture, _lmTextQuadAt):
         *                                placed by the text metrics of the font (align / baseline as Canvas2D)
         *   drawImage                    the mark quads of the label atlas (_lmGlMarkQuad); a big picture a sprite;
         *                                inside a clip to one circle that it fills, a copy of the picture cut to
         *                                that circle (_lmPixiDiscImg: the death cinematic's skins)
         *   createPattern + fillRect     a tiling sprite (Dying Light fog)
         * A fill of several shapes at an alpha below 1 is drawn once at full alpha into a group with that
         * alpha (AlphaFilter): Canvas2D fills the union. In the order of the calls, one PixiJS Mesh per run of
         * one kind. What the stand-in cannot draw (rotated text or images, other gradients or clips, filters)
         * is counted (P.fxMiss) and not drawn: such callers are not routed (they stay on the bridges).
         * Also here: the cursor bubbles (drawWebGLBubbleBatchCursor), the line batch (drawWebGLLineBatch) and
         * the multibox rings of the GPU cells (drawWebGLMultiboxRings, _lmGlRingOne) as PixiJS meshes.
         */
        /* instance (or vertex) floats per kind of the batches below */
        _lmPxStride: { line: 8, gline: 8, ring: 9, disc: 7, sdisc: 13, tri: 6, bub: 9, ann: 14, danger: 11, bglow: 4 },
        /* [r, g, b, a] 0..1 of a CSS colour (its own alpha too), null: no colour; cached */
        _lmPixiRgba(c) {
            if (typeof c !== 'string') return null;
            var cache = this._lmPxRgbaC || (this._lmPxRgbaC = new Map());
            var v = cache.get(c);
            if (v !== undefined) return v;
            v = null;
            var s = c.trim(), h = s.charAt(0) === '#' ? s.slice(1) : '';
            if (h && /^[0-9a-f]+$/i.test(h) && (h.length === 3 || h.length === 4 || h.length === 6 || h.length === 8)) {
                if (h.length < 6) h = h.replace(/./g, '$&$&');
                v = [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255, h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
            } else if (s) {
                try {
                    var x = this._lmPxRgbaX || (this._lmPxRgbaX = document.createElement('canvas').getContext('2d'));
                    x.fillStyle = '#000000';
                    x.fillStyle = s;
                    var a = String(x.fillStyle);
                    x.fillStyle = '#ffffff';
                    x.fillStyle = s;
                    if (a === String(x.fillStyle)) {
                        var m = /^#([0-9a-f]{6})$/i.exec(a);
                        if (m) v = [parseInt(m[1].slice(0, 2), 16) / 255, parseInt(m[1].slice(2, 4), 16) / 255, parseInt(m[1].slice(4, 6), 16) / 255, 1];
                        else if ((m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(a))) v = [+m[1] / 255, +m[2] / 255, +m[3] / 255, m[4] === undefined ? 1 : +m[4]];
                    }
                } catch (e) { }
            }
            if (cache.size > 500) cache.clear();
            cache.set(c, v);
            return v;
        },
        /* The stand-in 2D context (made once): Canvas2D state, the current path in world units (points
         * are transformed when added, as Canvas2D does), and the batch being filled. */
        _lmPixiCtxClass() {
            if (this._lmPxCtxC) return this._lmPxCtxC;
            var R0 = this;
            var LMPX_STRIDE = R0._lmPxStride;
            var LMPX_TAU = Math.PI * 2;

            /* The stand-in 2D context: Canvas2D state, the current path in world units (points are
             * transformed when added, as Canvas2D does), and the batch being filled. */
            function LmPxCtx(R, k) {
                this.R = R;
                this.k = k;
                this.canvas = null;
                this.globalAlpha = 1;
                this.strokeStyle = '#000000';
                this.fillStyle = '#000000';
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
                this.shadowOffsetX = 0;
                this.shadowOffsetY = 0;
                this.globalCompositeOperation = 'source-over';
                this.filter = 'none';
                this.imageSmoothingEnabled = true;
                this.imageSmoothingQuality = 'low';
                this.m = [1, 0, 0, 1, 0, 0];
                this._dash = [];
                this._st = [];
                this._sn = 0;
                /* path: points (x, y) and subpaths { s: first point, e: end, closed, circ: [x, y, r] | null, only } */
                this._p = [];
                this._pn = 0;
                this._sub = [];
                this._subN = 0;
                this._cur = null;
                /* the batch of this layer being filled, the group it goes into (null: the layer) */
                this.b = null;
                this.into = null;
                this.tAlpha = 1;
                this.L = null;
            }
            var LP = LmPxCtx.prototype;
            var LMPX_KEYS = ['globalAlpha', 'strokeStyle', 'fillStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline', 'direction', 'lineCap', 'lineJoin',
                'miterLimit', 'lineDashOffset', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY', 'globalCompositeOperation', 'filter',
                'imageSmoothingEnabled', 'imageSmoothingQuality'];
            LP.save = function () {
                var s = this._st[this._sn] || (this._st[this._sn] = { m: [0, 0, 0, 0, 0, 0], dash: null });
                for (var i = 0; i < LMPX_KEYS.length; i++) s[LMPX_KEYS[i]] = this[LMPX_KEYS[i]];
                for (i = 0; i < 6; i++) s.m[i] = this.m[i];
                s.dash = this._dash;
                s.clip = this._clip;
                this._sn++;
            };
            LP.restore = function () {
                if (this._sn <= 0) return;
                var s = this._st[--this._sn];
                for (var i = 0; i < LMPX_KEYS.length; i++) this[LMPX_KEYS[i]] = s[LMPX_KEYS[i]];
                for (i = 0; i < 6; i++) this.m[i] = s.m[i];
                this._dash = s.dash;
                this._clip = s.clip;
            };
            /* a new frame: the default state (as a fresh 2D context) */
            LP._reset = function () {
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
            LP.translate = function (x, y) {
                var m = this.m;
                m[4] += m[0] * x + m[2] * y;
                m[5] += m[1] * x + m[3] * y;
            };
            LP.scale = function (x, y) {
                var m = this.m;
                m[0] *= x; m[1] *= x; m[2] *= y; m[3] *= y;
            };
            LP.rotate = function (a) {
                var m = this.m, c = Math.cos(a), s = Math.sin(a), a0 = m[0], b0 = m[1], c0 = m[2], d0 = m[3];
                m[0] = a0 * c + c0 * s; m[1] = b0 * c + d0 * s;
                m[2] = c0 * c - a0 * s; m[3] = d0 * c - b0 * s;
            };
            LP.transform = function (a, b, c, d, e, f) {
                var m = this.m, a0 = m[0], b0 = m[1], c0 = m[2], d0 = m[3];
                m[0] = a0 * a + c0 * b; m[1] = b0 * a + d0 * b;
                m[2] = a0 * c + c0 * d; m[3] = b0 * c + d0 * d;
                m[4] += a0 * e + c0 * f; m[5] += b0 * e + d0 * f;
            };
            LP.setTransform = function (a, b, c, d, e, f) {
                if (a && typeof a === 'object') { f = a.f; e = a.e; d = a.d; c = a.c; b = a.b; a = a.a; }
                var m = this.m;
                m[0] = +a; m[1] = +b; m[2] = +c; m[3] = +d; m[4] = +e; m[5] = +f;
            };
            LP.resetTransform = function () { this.setTransform(1, 0, 0, 1, 0, 0); };
            LP.getTransform = function () { var m = this.m; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; };
            LP.setLineDash = function (d) {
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
            LP.getLineDash = function () { return this._dash.slice(); };
            LP.measureText = function (t) {
                var c = this.R._textCtx;
                if (!c) return { width: 0 };
                c.font = this.font;
                c.textAlign = this.textAlign;
                c.textBaseline = this.textBaseline;
                return c.measureText(t);
            };
            /* styles the stand-in can draw only in part: a marker object */
            LP.createLinearGradient = function (x0, y0, x1, y1) { return { _lmPx: 'lin', x0: x0, y0: y0, x1: x1, y1: y1, stops: [], addColorStop: function (o, c) { this.stops.push(+o, c); } }; };
            LP.createRadialGradient = function (x0, y0, r0, x1, y1, r1) { return { _lmPx: 'rad', x0: x0, y0: y0, r0: r0, x1: x1, y1: y1, r1: r1, stops: [], addColorStop: function (o, c) { this.stops.push(+o, c); } }; };
            LP.createPattern = function (img, rep) { return img ? { _lmPx: 'pat', img: img, rep: rep } : null; };
            /* a clip to one full circle (the death cinematic's skins, drawImage below); any other: not drawn */
            LP.clip = function () {
                var s = this._subN === 1 ? this._sub[0] : null;
                if (s && s.circ && s.only && !this._clip) this._clip = [s.circ[0], s.circ[1], s.circ[2]];
                else this._miss('clip');
            };
            LP.clearRect = function () { };
            LP.isPointInPath = function () { return false; };
            /* the transformed point */
            LP._tx = function (x, y) { return this.m[0] * x + this.m[2] * y + this.m[4]; };
            LP._ty = function (x, y) { return this.m[1] * x + this.m[3] * y + this.m[5]; };
            /* world units per user unit (uniform scale / rotation) */
            LP._k = function () { var m = this.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); };
            LP._axis = function () { var m = this.m; return Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9; };
            LP._miss = function (why) {
                var P = this.R._lmPixi;
                if (!P) return;
                P.fxMiss = (P.fxMiss || 0) + 1;
                P.fxMissWhy = why;
            };
            LP.beginPath = function () {
                this._pn = 0;
                this._subN = 0;
                this._cur = null;
            };
            LP._newSub = function () {
                var s = this._sub[this._subN] || (this._sub[this._subN] = { s: 0, e: 0, closed: false, circ: null, lazyN: 0, only: true, pre: 0 });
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
            LP._pt = function (x, y) {
                var p = this._p, n = this._pn;
                p[n] = x;
                p[n + 1] = y;
                this._pn = n + 2;
                this._cur.e = this._pn;
            };
            LP._lmArcPoints = function (s) {
                if (!s || !s.lazyN) return;
                var n = s.lazyN, p = this._p, o = s.lazyAt;
                for (var i = 0; i <= n; i++) {
                    var a = s.lazyStart + s.lazySweep * i / n;
                    p[o++] = s.circ[0] + Math.cos(a) * s.circ[2];
                    p[o++] = s.circ[1] + Math.sin(a) * s.circ[2];
                }
                s.lazyN = 0;
            };
            LP._lmResumeClosed = function (c) {
                this._lmArcPoints(c);
                var first = c.s;
                var next = this._newSub();
                this._pt(this._p[first], this._p[first + 1]);
                next.pre = 1;
                return next;
            };
            LP.moveTo = function (x, y) {
                this._newSub();
                this._pt(this._tx(x, y), this._ty(x, y));
                this._cur.pre = 1;
            };
            LP.lineTo = function (x, y) {
                if (!this._cur) this._newSub();
                else if (this._cur.closed) this._lmResumeClosed(this._cur);
                this._pt(this._tx(x, y), this._ty(x, y));
                if (this._cur.circ) this._cur.only = false;
                else this._cur.pre++;
            };
            LP.closePath = function () {
                if (this._cur && this._cur.e > this._cur.s) this._cur.closed = true;
            };
            LP.rect = function (x, y, w, h) {
                this.moveTo(x, y);
                this.lineTo(x + w, y);
                this.lineTo(x + w, y + h);
                this.lineTo(x, y + h);
                this.closePath();
            };
            LP.quadraticCurveTo = function (cx, cy, x, y) {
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
                this._cur.only = false;
            };
            LP.bezierCurveTo = function (c1x, c1y, c2x, c2y, x, y) {
                if (!this._cur) this.moveTo(c1x, c1y);
                else if (this._cur.closed) this._lmResumeClosed(this._cur);
                this._lmArcPoints(this._cur);
                var p = this._p, n = this._pn;
                var x0 = p[n - 2], y0 = p[n - 1], ax = this._tx(c1x, c1y), ay = this._ty(c1x, c1y), bx = this._tx(c2x, c2y), by = this._ty(c2x, c2y), ex = this._tx(x, y), ey = this._ty(x, y);
                for (var i = 1; i <= 16; i++) {
                    var t = i / 16, u = 1 - t;
                    this._pt(u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex, u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey);
                }
                this._cur.only = false;
            };
            LP.ellipse = function (x, y, rx, ry, rot, a0, a1, ccw) {
                if (Math.abs(rx - ry) < 1e-6 && !rot) return this.arc(x, y, rx, a0, a1, ccw);
                this._miss('ellipse');
            };
            /* Canvas2D arc: a line from the current point to its start, then the arc; a full turn is
             * remembered (circ) so a fill draws one disc and a stroke one ring */
            LP.arc = function (x, y, r, a0, a1, ccw) {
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

            function lmPxRgba(c) { return R0._lmPixiRgba(c); }

            /* ---- batches ---- */
            /* the current batch of kind (key: what its uniforms hold), the one before closed */
            LP._b = function (kind, key) {
                var P0 = this.R && this.R._lmPixi;
                if (P0 && P0.textOwner && P0.textOwner !== this) P0.textOwner._close();
                var b = this.b;
                if (b && b.kind === kind && b.key === key && b.into === this.into) return b;
                this._close();
                if (kind === 'text') {
                    var R = this.R, P = R._lmPixi;
                    if (R._lmTextBatchN) R._lmTextFlush();
                    R._lmTextBatchOn = true;
                    R._lmTextBatchN = 0;
                    P.textTo = this.L.tgt;
                    P.textOwner = this;
                    this.L.tgt.into = this.into || this.L.c;
                    b = this.b = this.L.textB || (this.L.textB = { kind: 'text', key: 0, into: null });
                    b.key = key;
                    b.into = this.into;
                    return b;
                }
                b = this.R._lmPixiFxBatch(this.L, kind);
                b.key = key;
                b.into = this.into;
                b.n = 0;
                this.b = b;
                return b;
            };
            /* room for n more instances (or vertices) in b */
            LP._room = function (b, n) {
                var st = LMPX_STRIDE[b.kind], need = (b.n + n) * st;
                if (need > b.data.length) {
                    var g = new Float32Array(Math.max(need, b.data.length * 2));
                    g.set(b.data.subarray(0, b.n * st));
                    b.data = g;
                }
                return b.data;
            };
            /* the batch is done: uploaded, counted, put in its place in the layer */
            LP._close = function () {
                var b = this.b;
                if (!b) return;
                this.b = null;
                var R = this.R, P = R._lmPixi;
                if (b.kind === 'text') {
                    try {
                        if (P && (!P.textOwner || P.textOwner === this) && R._lmTextBatchN) {
                            R._lmTextFlush(this.tAlpha);
                        }
                    } finally {
                        if (!P || !P.textOwner || P.textOwner === this) {
                            R._lmTextBatchOn = false;
                            R._lmTextBatchN = 0;
                            if (P) {
                                P.textTo = null;
                                P.textOwner = null;
                            }
                        }
                    }
                    return;
                }
                if (!b.n) return;
                R._lmPixiFxSubmit(b);
                R._lmPxAdd(b.into || this.L.c, b.mesh);
                b.mesh.visible = true;
            };

            /* ---- drawing ---- */
            LP._color = function (style, what) {
                var c = lmPxRgba(style);
                if (!c) {
                    if (style && style._lmPx) this._miss(what + ' ' + style._lmPx);
                    return null;
                }
                return c;
            };
            LP.stroke = function () {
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
            /* a full circle stroke: one ring instance (edges where Canvas2D has them, as
             * buildWebGLSelectedRingData: both radii half a device pixel out) */
            LP._ring = function (x, y, r, hw, c, a) {
                var R = this.R, h = 0.5 / ((R.scale || 1) * (R.dpr || 1));
                var b = this._b('ring', 0), d = this._room(b, 1), o = b.n * 9, out = r + hw + h;
                d[o] = x; d[o + 1] = y; d[o + 2] = out; d[o + 3] = Math.max(0, r - hw + h) / out;
                d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = a; d[o + 8] = 0;
                b.n++;
            };
            /* Wave radial-gradient annulus and solid split ring (identity transform). */
            LP._lmWaveStroke = function (x, y, r, width, g0, g1, c0, c1) {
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
            LP._lmDangerRect = function (x, y, r, minX, minY, w, h, color, alpha) {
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
            LP._seg = function (b, x0, y0, x1, y1, c, a) {
                var d = this._room(b, 1), o = b.n * 8;
                d[o] = x0; d[o + 1] = y0; d[o + 2] = x1; d[o + 3] = y1;
                d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = a;
                b.n++;
            };
            /* a polyline stroke: butt segments; a joint is closed by lengthening both segments by
             * hw * tan(turn / 2) (miter, up to miterLimit), dashes walked along the whole path */
            LP._poly = function (s, hw, c, a, dash) {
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
            LP._ext = function (s, j, ux, uy, hw, ml, before) {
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
            LP.fill = function () {
                if (!this._subN) return;
                if (this.globalCompositeOperation !== 'source-over' || (this.filter && this.filter !== 'none')) return this._miss('composite');
                if (this._clip) return this._miss('clipped fill');
                var fs = this.fillStyle, lin = fs && fs._lmPx === 'lin' ? fs : null, rad = fs && fs._lmPx === 'rad' ? fs : null, c, i, s;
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
            LP._gradColor = function (g) {
                var st = g.stops;
                if (st.length !== 4 || st[0] !== 0 || st[2] !== 1) return null;
                var c0 = lmPxRgba(st[1]), c1 = lmPxRgba(st[3]);
                if (!c0 || !c1) return null;
                if (c0[3] > 0 && c1[3] > 0 && (c0[0] !== c1[0] || c0[1] !== c1[1] || c0[2] !== c1[2])) return null;
                var base = c0[3] > 0 ? c0 : c1;
                this._gradA0 = c0[3];
                this._gradA1 = c1[3];
                return [base[0], base[1], base[2], 1];
            };
            /* a radial gradient of two stops from its centre (r0 0) out to r1, the second colour the first one
             * or a transparent black: the colour, the end factor of its rgb in _radK (Canvas2D interpolates the
             * colours unpremultiplied: towards black), the alphas in _gradA, the centre and radius in world units */
            LP._radColor = function (g) {
                var st = g.stops;
                if (st.length !== 4 || st[0] !== 0 || st[2] !== 1 || g.r0 !== 0 || g.x0 !== g.x1 || g.y0 !== g.y1 || !(g.r1 > 0)) return null;
                var c0 = lmPxRgba(st[1]), c1 = lmPxRgba(st[3]);
                if (!c0 || !c1) return null;
                if (c1[0] === c0[0] && c1[1] === c0[1] && c1[2] === c0[2]) this._radK = 1;
                else if (c1[0] === 0 && c1[1] === 0 && c1[2] === 0) this._radK = 0;
                else return null;
                this._gradA0 = c0[3];
                this._gradA1 = c1[3];
                this._radX = this._tx(g.x0, g.y0);
                this._radY = this._ty(g.x0, g.y0);
                this._radR = g.r1 * this._k();
                return [c0[0], c0[1], c0[2], 1];
            };
            /* a disc with that radial gradient (centred on it) */
            LP._rdisc = function (x, y, r, c, a) {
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
            LP._disc = function (x, y, r, c, a) {
                var b = this._b('disc', 0), d = this._room(b, 1), o = b.n * 7;
                d[o] = x; d[o + 1] = y; d[o + 2] = r;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a;
                b.n++;
            };
            /* a disc with a shadow (blur in canvas pixels) and / or a linear gradient */
            LP._sdisc = function (x, y, r, c, a, blur, lin) {
                var b = this._b('sdisc', 0), d = this._room(b, 1), o = b.n * 13;
                d[o] = x; d[o + 1] = y; d[o + 2] = r;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a;
                d[o + 7] = blur;
                if (lin) {
                    var g0x = this._tx(lin.x0, lin.y0), g0y = this._ty(lin.x0, lin.y0), gx = this._tx(lin.x1, lin.y1) - g0x, gy = this._ty(lin.x1, lin.y1) - g0y, l2 = gx * gx + gy * gy;
                    if (!(l2 > 0)) { gx = gy = 0; l2 = 1; }
                    d[o + 8] = gx / l2; d[o + 9] = gy / l2; d[o + 10] = ((x - g0x) * gx + (y - g0y) * gy) / l2;
                    d[o + 11] = this._gradA0; d[o + 12] = this._gradA1;
                } else {
                    d[o + 8] = 0; d[o + 9] = 0; d[o + 10] = 0; d[o + 11] = 1; d[o + 12] = 1;
                }
                b.n++;
            };
            /* a polygon fill: a fan (the shapes these callers fill are convex) */
            LP._fan = function (s, c, a) {
                this._lmArcPoints(s);
                var p = this._p, n = (s.e - s.s) >> 1;
                var b = this._b('tri', 0), d = this._room(b, (n - 2) * 3), o = b.n * 6;
                var x0 = p[s.s], y0 = p[s.s + 1];
                for (var i = 1; i < n - 1; i++) {
                    var i1 = s.s + i * 2, i2 = i1 + 2;
                    d[o] = x0; d[o + 1] = y0; d[o + 2] = c[0]; d[o + 3] = c[1]; d[o + 4] = c[2]; d[o + 5] = a;
                    d[o + 6] = p[i1]; d[o + 7] = p[i1 + 1]; d[o + 8] = c[0]; d[o + 9] = c[1]; d[o + 10] = c[2]; d[o + 11] = a;
                    d[o + 12] = p[i2]; d[o + 13] = p[i2 + 1]; d[o + 14] = c[0]; d[o + 15] = c[1]; d[o + 16] = c[2]; d[o + 17] = a;
                    o += 18;
                }
                b.n += (n - 2) * 3;
            };
            LP._rectPaint = function (x, y, w, h, stroke) {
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
            LP.fillRect = function (x, y, w, h) {
                var fs = this.fillStyle;
                if (fs && fs._lmPx === 'pat') return this._pattern(fs, x, y, w, h);
                this._rectPaint(x, y, w, h, false);
            };
            LP.strokeRect = function (x, y, w, h) {
                this._rectPaint(x, y, w, h, true);
            };
            LP.fillText = function (t, x, y) { this._text(t, x, y, false); };
            LP.strokeText = function (t, x, y) { this._text(t, x, y, true); };
            /* text: a label atlas entry rastered at the size it has on screen, placed where Canvas2D
             * puts it for this align and baseline. While the zoom stands still: the whole pixel size,
             * its rows on the pixel rows and its baseline on the pixel row Canvas2D rounds it to (as
             * Canvas2D hints and places glyphs: a raster of another size scaled to it has stems
             * rounded at that size, about 3 % more or less ink); while it moves: steps of 1/6 octave
             * (fewer rasters) */
            LP._text = function (t, x, y, stroke) {
                if (t == null) return;
                t = String(t);
                if (!t) return;
                if (!this._axis()) return this._miss('rotated text');
                if (this._clip) return this._miss('clipped text');
                var R = this.R, style = stroke ? this.strokeStyle : this.fillStyle;
                if (typeof style !== 'string') return this._miss('text style');
                var col = lmPxRgba(style);
                if (!col || !(col[3] * this.globalAlpha > 0)) return;
                var fm = /(\d+(?:\.\d+)?)px/.exec(this.font);
                if (!fm) return this._miss('font');
                var k = Math.abs(this.m[0]), s = R.scale || 1, dpr = R.dpr || 1, wpx = +fm[1] * k, spx = wpx * s * dpr;
                if (!(spx > 0.5)) return;
                var still = R._lmPixi.zoomStill;
                var rp = Math.max(4, Math.min(256, Math.round(still ? spx : Math.pow(2, Math.round(Math.log2(spx) * 6) / 6))));
                /* the font at its raster size; world units per raster pixel */
                var rfont = this.font.replace(fm[0], rp + 'px'), ratio = wpx / rp;
                /* premultiplied texels (as Canvas2D keeps them): the edges filtered towards
                 * transparent, not towards black (the straight texels of the cell labels) */
                var fill = stroke ? 'rgba(0,0,0,0)' : style, sc = stroke ? style : null, sw = stroke ? (+this.lineWidth || 1) * k / ratio : 0;
                if (typeof R._lmPixiTextBeginOnce === 'function' && !R._lmPixiTextBeginOnce()) return this._miss('text unavailable');
                var e = R._lmTextOk() ? R._lmTextCached('\u0002' + t + '|' + rfont + '|' + fill + '|' + (sc || '') + '|' + sw, null, t, rfont, fill, sc, sw, true) : null;
                if (!e) return this._miss('text raster');
                if (!e.slot && !e.pxSrc) return this._miss('text atlas full');
                /* the raster's alphabetic baseline is lb below its middle (_lmRasterText draws the
                 * labels where Cell.draw's Canvas2D has them) */
                var off = R._lmPixiTextOff(t, rfont, this.textAlign, this.textBaseline), lb = R._lmLabelBase(rp);
                var wx = this._tx(x, y) + off[0] * ratio, wy = this._ty(x, y) + (off[1] - lb) * ratio;
                /* device pixels per raster pixel */
                var q = spx / rp;
                if (still && Math.abs(q - 1) < 0.03 && e.h === Math.ceil(rp * 1.4)) {
                    /* the baseline row: Canvas2D's (the alphabetic baseline of this one, from the
                     * metrics of this font size transformed, rounded), the raster's (lb below its
                     * middle at h / 2) on it */
                    var H = R.canvasHeight || window.innerHeight, cy = R.camY;
                    var offU = R._lmPixiTextOff(t, this.font, this.textAlign, this.textBaseline);
                    var yb = Math.round(((this._ty(x, y) - cy) * s + H / 2) * dpr + offU[1] * k * s * dpr), rb = Math.round(e.h / 2 + lb);
                    wy = cy + ((yb + (e.h / 2 - rb) * q) / dpr - H / 2) / s;
                }
                var ga = this.globalAlpha;
                if (this.b && this.b.kind === 'text' && this.tAlpha !== ga) this._close();
                this._b('text', 0);
                this.tAlpha = ga;
                if (!R._lmTextQuadAt(e, wx, wy, e.w * 0.5 * ratio, e.h * 0.5 * ratio, 0, 0, -1)) return this._miss('text own');
            };
            /* drawImage(img, x, y[, w, h]): a mark quad of the label atlas; a big picture a sprite */
            LP.drawImage = function (img, x, y, w, h) {
                if (!img) return;
                if (arguments.length > 5) return this._miss('drawImage 9');
                if (!this._axis()) return this._miss('rotated image');
                var sw = img.naturalWidth || img.videoWidth || img.width, sh = img.naturalHeight || img.videoHeight || img.height;
                if (!(sw > 0 && sh > 0)) return;
                if (arguments.length < 5) { w = sw; h = sh; }
                var ga = this.globalAlpha;
                if (!(ga > 0) || !(w !== 0 && h !== 0)) return;
                var R = this.R, x0 = this._tx(x, y), y0 = this._ty(x, y), ww = w * this.m[0], hh = h * this.m[3];
                if (ww < 0) { x0 += ww; ww = -ww; }
                if (hh < 0) { y0 += hh; hh = -hh; }
                if (!R._lmMkClean(img)) {
                    /* (a picture WebGL may not read: counted as not drawn) */
                    return this._miss('tainted image');
                }
                /* clipped to a circle it fills: the picture cut to that circle */
                if (this._clip) {
                    var cc = this._clip, tol = 0.01 * cc[2] + 1e-6;
                    if (Math.abs(x0 - (cc[0] - cc[2])) > tol || Math.abs(y0 - (cc[1] - cc[2])) > tol || Math.abs(ww - 2 * cc[2]) > 2 * tol || Math.abs(hh - 2 * cc[2]) > 2 * tol) return this._miss('clipped image');
                    img = R._lmPixiDiscImg(img);
                    if (!img) return this._miss('clipped image');
                    sw = img.width;
                    sh = img.height;
                }
                if (sw > 1024 || sh > 1024) return this._big(img, x0, y0, ww, hh, ga);
                if (typeof R._lmPixiTextBeginOnce === 'function' && !R._lmPixiTextBeginOnce()) return this._big(img, x0, y0, ww, hh, ga);
                this._b('text', 0);
                /* the labels queued before at their alpha; this one alone at its alpha, or queued with
                 * the label alpha (_lmGlMarkQuad) */
                if (R._lmTextBatchN) R._lmTextFlush(this.tAlpha);
                this.tAlpha = ga;
                if (!R._lmGlMarkQuad(img, x0, y0, ww, hh, 0, ga)) return this._big(img, x0, y0, ww, hh, ga);
            };
            /* a picture too big for the atlas (a background): a sprite of its own texture */
            LP._big = function (img, x, y, w, h, a) {
                this._close();
                var sp = this.R._lmPixiFxSprite(this.L, img, false);
                if (!sp) return this._miss('picture');
                this._placeSprite(sp, x, y, w, h, a);
            };
            /* Shared by ordinary pictures and resources reserved before the removed pass. */
            LP._placeSprite = function (sp, x, y, w, h, a) {
                var R = this.R, s = R.scale || 1;
                sp.x = R.canvasWidth / 2 + (x - R.camX) * s;
                sp.y = R.canvasHeight / 2 + (y - R.camY) * s;
                sp.width = w * s;
                sp.height = h * s;
                sp.alpha = a;
                this.R._lmPxAdd(this.into || this.L.c, sp);
            };
            /* fillRect with a repeating pattern (Dying Light fog): a tiling sprite, the pattern laid
             * from the user space origin as Canvas2D lays it */
            LP._pattern = function (pat, x, y, w, h) {
                if (!this._axis() || this.m[0] <= 0 || this.m[3] <= 0) return this._miss('pattern transform');
                if (this.globalCompositeOperation !== 'source-over' || (this.filter && this.filter !== 'none')) return this._miss('composite');
                if (this._clip) return this._miss('clipped pattern');
                if (!pat || !pat.img) return this._miss('pattern');
                if (!(this.globalAlpha > 0) || !(w > 0 && h > 0)) return;
                if (!this.R._lmMkClean(pat.img)) return this._miss('tainted pattern');
                this._close();
                var ts = this.R._lmPixiFxSprite(this.L, pat.img, true);
                if (!ts) return this._miss('pattern');
                var R = this.R, s = R.scale || 1, m = this.m;
                var x0 = this._tx(x, y), y0 = this._ty(x, y);
                ts.x = R.canvasWidth / 2 + (x0 - R.camX) * s;
                ts.y = R.canvasHeight / 2 + (y0 - R.camY) * s;
                ts.width = w * m[0] * s;
                ts.height = h * m[3] * s;
                /* the tile origin (user 0, 0) relative to the sprite, in screen units */
                ts.tileScale.set(m[0] * s, m[3] * s);
                ts.tilePosition.set((m[4] - x0) * s, (m[5] - y0) * s);
                ts.alpha = this.globalAlpha;
                this.R._lmPxAdd(this.into || this.L.c, ts);
            };
            /* PX-15B G1/G2 + PX-21: preflight & emit native circle or disjoint 8-segment rect border glow */
            LP._lmBorderShadow = function (x0, y0, x1, y1) {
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
                if (!P || !P.fxProg || !P.fxProg.bglow) return false;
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
                var B = this._b('bglow', 0), U = B.shadowU.uniforms;
                for (var j = 0; j < 8; j++) {
                    var v = U['u_seg' + j], aoi = j * 4;
                    v[0] = axes[aoi]; v[1] = axes[aoi + 1]; v[2] = axes[aoi + 2]; v[3] = axes[aoi + 3];
                }
                U.u_len0[0] = lens[0]; U.u_len0[1] = lens[1]; U.u_len0[2] = lens[2]; U.u_len0[3] = lens[3];
                U.u_len1[0] = lens[4]; U.u_len1[1] = lens[5]; U.u_len1[2] = lens[6]; U.u_len1[3] = lens[7];
                U.u_border[0] = hw; U.u_border[1] = sigma; U.u_border[2] = inv; U.u_border[3] = 0;
                U.u_shadow[0] = sh[0]; U.u_shadow[1] = sh[1]; U.u_shadow[2] = sh[2]; U.u_shadow[3] = a;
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
            /* PX-15B F3: a frame-scoped resource reservation, consumed by the real painter.
             * No skin lookup, texture allocation or layer change after the list starts drawing. */
            LP._lmRemovedDone = function () {
                if (this._removedLooks) this._removedLooks.clear();
                this._removedShadow = null;
            };
            LP._lmRemovedSkinLook = function (cell) {
                var look = this._removedLooks && this._removedLooks.get(cell);
                return look && look.skinPrepared ? look : null;
            };
            /* A circular map border uses Canvas-centred stroke coverage, not
             * the selected-player ring's intentional half-device-pixel offset. */
            LP._lmBorderStroke = function () {
                var s = this._subN === 1 && this._sub[0], cir = s && s.circ;
                if (!cir || !s.only || !cir[3] || !(cir[2] > 0) || this._clip ||
                    this._dash.length || this.globalCompositeOperation !== 'source-over' ||
                    (this.filter && this.filter !== 'none')) return false;
                var c = lmPxRgba(this.strokeStyle), hw = this.lineWidth * this._k() * 0.5;
                if (!c || !(hw > 0 && Number.isFinite(hw))) return false;
                var a = c[3] * this.globalAlpha;
                if (!(a > 0)) return true;
                return this._lmSolidAnnulus(cir[0], cir[1], cir[2] + hw, Math.max(0, cir[2] - hw), c, a);
            };
            /* Actual image-alpha shadow, submitted immediately before the image. */
            LP._lmRemovedPictureGlow = function (entry, x, y, w, h) {
                if (!entry || !entry.sp || !(this.globalAlpha > 0 && w > 0 && h > 0)) return;
                this._close();
                this._placeSprite(entry.sp, x, y, w, h, this.globalAlpha);
                entry.sp.filters = entry.filters;
                (this.L.removedFiltered || (this.L.removedFiltered = [])).push(entry.sp);
            };
            /* Shared reserved sprite path for skins, friend badges and indicators. */
            LP._lmRemovedPictureDraw = function (cell, img, x, y, w, h, kind) {
                var look = this._removedLooks && this._removedLooks.get(cell);
                if (!look || !img) return false;
                var source = kind === 'skin' ? look.node : kind === 'badge' ? look.badge : look.mark;
                var sp = kind === 'skin' ? look.skinSprite : kind === 'badge' ? look.badgeSprite : look.markSprite;
                if (source !== img || !sp) return false;
                if (w > 0 && h > 0 && this.globalAlpha > 0) {
                    this._lmRemovedPictureGlow(look[kind + 'Glow'], x, y, w, h);
                    this._close();
                    this._placeSprite(sp, x, y, w, h, this.globalAlpha);
                }
                return true;
            };
            /* The raw skin is stretched to the original square and clipped at the
             * actual moved radius. Keep the source pixels, including transparent edges;
             * do not create a second cached raster at an arbitrary resolution. */
            LP._lmRemovedSkinDraw = function (cell, node, x, y, r) {
                var look = this._removedLooks && this._removedLooks.get(cell);
                if (!look || look.node !== node || !look.skinSprite) return false;
                if (!look.skinMask) return this._lmRemovedPictureDraw(cell, node, x - r, y - r, r * 2, r * 2, 'skin');
                return this._lmRemovedClippedSprite(look.skinSprite, look.skinMask, x, y, r, 1, 1, look.skinGlow);
            };
            /* Consume the exact named picture reserved by the shared effect dispatcher.
             * Effect alpha (e.g. Hero1) remains owned by Cell.drawSpecialSkin. */
            LP._lmRemovedSpecialDraw = function (cell, name, img, x, y, w, h) {
                var look = this._removedLooks && this._removedLooks.get(cell);
                var e = look && look.special && look.special.get(name);
                if (!e || e.img !== img || e.filter !== this.filter) return false;
                if (w > 0 && h > 0 && this.globalAlpha > 0) {
                    this._lmRemovedPictureGlow(e.glow, x, y, w, h);
                    this._close();
                    this._placeSprite(e.sp, x, y, w, h, this.globalAlpha);
                    if (e.hue) {
                        e.sp.filters = e.hue;
                        (this.L.removedFiltered || (this.L.removedFiltered = [])).push(e.sp);
                    }
                }
                return true;
            };
            LP._lmRemovedVideoDraw = function (cell, video, x, y, r, sx, sy) {
                var look = this._removedLooks && this._removedLooks.get(cell);
                if (!look || !video || look.video !== video || !look.videoSprite || !look.videoMask) return false;
                return this._lmRemovedClippedSprite(look.videoSprite, look.videoMask, x, y, r, sx, sy, look.videoGlow);
            };
            LP._lmRemovedClippedSprite = function (sp, mask, x, y, r, sx, sy, glow) {
                if (!(r > 0 && this.globalAlpha > 0)) return true;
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
                sp.mask = mask;
                masked.push(sp);
                return true;
            };
            /* Draw the shadow immediately BEFORE its body. The same soft-disc program
             * as the ordered live-cell pass: offset and blur are physical canvas pixels.
             * Never batch all shadows behind all bodies, which changes overlapping fades. */
            LP._lmRemovedShadow = function (x, y, r, a, inner) {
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
            LP._lmRemovedContour = function (x, y, r, width, color) {
                if (this._clip || this.globalCompositeOperation !== 'source-over' ||
                    (this.filter && this.filter !== 'none')) return false;
                if ((this.shadowBlur || this.shadowOffsetX || this.shadowOffsetY) && !this._removedShadow) return false;
                var c = lmPxRgba(color);
                if (!c || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r < 0 ||
                    !(width > 0 && Number.isFinite(width))) return false;
                var a = c[3] * this.globalAlpha;
                if (!(a > 0) || r === 0) return true;
                var k = this._k(), wx = this._tx(x, y), wy = this._ty(x, y);
                var outer = (r + width * 0.5) * k, inner = Math.max(0, r - width * 0.5) * k;
                this._lmRemovedShadow(wx, wy, outer, a, inner);
                return this._lmSolidAnnulus(wx, wy, outer, inner, c, a);
            };
            /* Canvas-centred annulus; the selected-player ring has a deliberately
             * different half-pixel placement and must retain that primitive. */
            LP._lmSolidAnnulus = function (wx, wy, outer, inner, c, a) {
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
            LP._lmRemovedVirusShape = function (cell, stroke) {
                var look = this._removedLooks && this._removedLooks.get(cell);
                var s = this._subN === 1 && this._sub[0];
                if (!s || !look || !look.virus) return false;
                var c = lmPxRgba(stroke ? this.strokeStyle : this.fillStyle);
                if (!c) return false;
                var alpha = c[3] * this.globalAlpha;
                if (!(alpha > 0)) return true;
                if (s.circ && s.only) {
                    var r = s.circ[2], x = s.circ[0], y = s.circ[1];
                    if (stroke) {
                        var old = this._removedShadow;
                        try {
                            if (look.glow) this._removedShadow = look.glow;
                            /* Actual world path is already transformed; admitted context is identity. */
                            return this._lmRemovedContour(x, y, r, this.lineWidth, this.strokeStyle);
                        } finally { this._removedShadow = old; }
                    }
                    this._lmRemovedShadow(x, y, r, alpha);
                    if (r > 0) this._disc(x, y, r, c, alpha);
                    return true;
                }
                var g = stroke ? look.virusStroke : look.virusFill;
                if (!g) return false;
                this._close();
                g.clear();
                var R = this.R, scale = R.scale, p = this._p;
                var left = R.canvasWidth * 0.5 - R.camX * scale, top = R.canvasHeight * 0.5 - R.camY * scale;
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
                if (stroke) {
                    var w = this.lineWidth * this._k() * scale;
                    /* Canvas2D paints the union of a stroke once, even at overlapping
                     * miter triangles. Render opaque coverage, then apply its opacity
                     * once in Pixi's existing AlphaFilter, with a tight screen-space
                     * rectangle rather than a full-screen intermediate surface. */
                    var pad = w * Math.max(1, this.miterLimit) * 0.5 + 2;
                    var area = g.filterArea;
                    area.x = Math.max(0, Math.floor(minX - pad)); area.y = Math.max(0, Math.floor(minY - pad));
                    area.width = Math.min(R.canvasWidth, Math.ceil(maxX + pad)) - area.x;
                    area.height = Math.min(R.canvasHeight, Math.ceil(maxY + pad)) - area.y;
                    if (!(area.width > 0 && area.height > 0)) return true;
                    g._lmVirusAlpha.alpha = alpha;
                    g.filters = g._lmVirusFilters;
                    g.stroke({ color: color, alpha: 1, width: w, alignment: 0.5,
                        join: this.lineJoin, cap: this.lineCap, miterLimit: this.miterLimit });
                } else {
                    g.filters = null;
                    g.fill({ color: color, alpha: alpha });
                }
                R._lmPxAdd(this.L.c, g);
                return true;
            };
            LP._lmRemovedVirusFill = function (cell) {
                return this._lmRemovedVirusShape(cell, false);
            };
            LP._lmRemovedVirusStroke = function (cell) {
                if (!this._lmRemovedVirusShape(cell, true)) this._miss('removed virus stroke');
            };
            LP._lmRemovedBand = function (x, y, r, color) {
                /* No body raster or cell lookup: the old band is a direct circle fill. */
                return this._lmRemovedBody(x, y, r, color, false);
            };
            LP._lmRemovedBody = function (x, y, r, color, fallbackGradient, cell) {
                if (fallbackGradient || this._clip ||
                    this.globalCompositeOperation !== 'source-over' ||
                    (this.filter && this.filter !== 'none')) return false;
                if ((this.shadowBlur || this.shadowOffsetX || this.shadowOffsetY) && !this._removedShadow) return false;
                var c = lmPxRgba(color);
                if (!c || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r < 0) return false;
                if (r === 0 || !(this.globalAlpha > 0)) return true;
                var a = c[3] * this.globalAlpha, wx = this._tx(x, y), wy = this._ty(x, y), wr = r * this._k();
                if (a > 0) this._lmRemovedShadow(wx, wy, wr, a);
                var look = cell && this._removedLooks && this._removedLooks.get(cell);
                if (look && look.bodySprite) {
                    this._close();
                    /* The cached Canvas2D disc already contains its colour/alpha. */
                    this._placeSprite(look.bodySprite, wx - wr, wy - wr, wr * 2, wr * 2, this.globalAlpha);
                } else if (a > 0) this._disc(wx, wy, wr, c, a);
                return true;
            };
            /* PX-35: active ghost union mask + separable Gaussian blur (keeping disjoint analytic sdisc) */
            LP._lmGhostFill = function () {
                if (!this._subN) return true;
                var R = this.R, P = R._lmPixi, sh = lmPxRgba(this.shadowColor), c = lmPxRgba(this.fillStyle), a = this.globalAlpha;
                if (c && (!(a > 0) || !(c[3] > 0))) return true;
                if (!P || !sh || !c || !(a > 0) || !(c[3] > 0) || !this.shadowBlur ||
                    this.shadowOffsetX || this.shadowOffsetY || this._clip ||
                    this.globalCompositeOperation !== 'source-over' ||
                    (this.filter && this.filter !== 'none')) return false;
                var cw = P.canvas && P.canvas.width ? P.canvas.width : (R.canvasWidth || 1);
                var dw = R.canvasWidth || cw || 1;
                var px = (R.scale || 1) * (cw / dw);
                if (!(px > 0 && Number.isFinite(px))) return false;
                var discs = this._sub, n = this._subN, pad = 2 * this.shadowBlur / px + 2 / px;
                var mask = sh[3] !== 1 || sh[0] !== c[0] || sh[1] !== c[1] || sh[2] !== c[2] || n > 128;
                for (var i = 0; i < n; i++) {
                    var d = discs[i], q = d && d.circ;
                    if (!q || !d.only || !(q[2] > 0) || !Number.isFinite(q[0]) ||
                        !Number.isFinite(q[1]) || !Number.isFinite(q[2])) return false;
                    if (!mask) {
                        for (var j = 0; j < i; j++) {
                            var t = discs[j].circ, rr = q[2] + t[2] + 2 * pad, dx = q[0] - t[0], dy = q[1] - t[1];
                            if (dx * dx + dy * dy <= rr * rr) { mask = true; break; }
                        }
                    }
                }
                if (!mask) { this.fill(); return true; }
                this._close();
                /* A rejected mask has emitted no ghost body. The caller owns the original
                 * Canvas2D fallback and already has the reconciled visible geometry. */
                return R._lmPixiGhostMaskQueue(this.L, discs, n, c, sh, a, this.shadowBlur, this.fillStyle, this.shadowColor);
            };
            return (this._lmPxCtxC = LmPxCtx);
        },
        /* GLSL of the soft disc (PixiJS only: no WebGL program draws these, Canvas2D
         * does): a disc with the canvas edge of the food program, a Canvas2D shadow of the same
         * colour under it (shadowBlur in device pixels: a Gaussian of sigma blur / 2) and a linear
         * gradient of its alpha (factor mix(a0, a1, clamp(dot(offset, g.xy) + g.z))). A blur of
         * -1 - b: the shadow alone (blur b, 0: the hard disc), the cell shadows of the ordered mode. A
         * gradient z of -2: radial from the centre, t = distance * y, alpha mix(a0, a1, t), rgb times
         * mix(1, x, t) (Canvas2D's unpremultiplied colour stops, the spawn burst's flash) */
        _lmGlslSoftDisc() {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_center;
                in float a_radius;
                in vec4 a_color;
                in float a_blur;
                in vec3 a_grad;
                in vec2 a_gradA;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                uniform float u_px;
                out vec2 v_off;
                flat out float v_r;
                flat out float v_blur;
                flat out vec4 v_color;
                flat out vec3 v_grad;
                flat out vec2 v_gradA;
                void main() {
                    float sig = abs(a_blur < 0.0 ? -1.0 - a_blur : a_blur) * 0.5 / u_px;
                    float R = a_radius + 3.0 * sig + 2.0 / u_px;
                    v_off = a_unitPos * R;
                    v_r = a_radius;
                    v_blur = a_blur;
                    v_color = a_color;
                    v_grad = a_grad;
                    v_gradA = a_gradA;
                    vec2 clipPos = (a_center + v_off - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_off;
                flat in float v_r;
                flat in float v_blur;
                flat in vec4 v_color;
                flat in vec3 v_grad;
                flat in vec2 v_gradA;
                uniform float u_px;
                out vec4 fragColor;
                float lmErf(float x) {
                    float t = x * x;
                    return sign(x) * sqrt(1.0 - exp(-t * (1.2732395 + 0.147 * t) / (1.0 + 0.147 * t)));
                }
                /* a disc of radius r blurred by Canvas2D's Gaussian (sigma sg, k = 1 / (sg sqrt 2)) at
                 * the distance d from its centre (pixels). A disc of 6 sigmas or more: the erf across
                 * its edge; a smaller one, where that is not exact: along x the chord at y in closed
                 * form (erf), along y six samples of the Gaussian over the chords it reaches. Deep
                 * inside (3 sigmas): 1. */
                float lmBlurDisc(float r, float d, float sg, float k) {
                    float e = r - d;
                    if (r > 6.0 * sg) return e > 3.0 * sg ? 1.0 : 0.5 * (1.0 + lmErf(e * k));
                    float lo = max(-r, -3.0 * sg), hi = min(r, 3.0 * sg), st = (hi - lo) / 6.0, sh = 0.0;
                    for (int i = 0; i < 6; i++) {
                        float y = lo + (float(i) + 0.5) * st, w = sqrt(max(0.0, r * r - y * y));
                        sh += exp(-0.5 * y * y / (sg * sg)) * 0.5 * (lmErf((d + w) * k) - lmErf((d - w) * k));
                    }
                    return sh * st * 0.39894228 / sg;
                }
                void main() {
                    bool so = v_blur < 0.0;
                    float bl = so ? -1.0 - v_blur : v_blur;
                    /* shadow only: x of a_grad the inner radius of a ring (the stroke of a cell
                     * contour), 0 a disc; the shadow of the ring is the outer disc's less the inner one's */
                    float ri = so ? v_grad.x : 0.0;
                    /* the edge: half a pixel each side (a hard shadow, as Canvas2D's), the body
                     * discs of the stand-in 0.4 inside (as the WebGL bodies). The hard shadow of a
                     * fill: Chrome's GPU canvas rasters it with that ramp, or (a fill whose right half
                     * crosses x = 1024 k, Skia's choice) with the pixel square's coverage, a ramp
                     * |nx| + |ny| of the edge's normal wide (1.41 diagonally): the mean of the two,
                     * within half their difference of either. A ring's (a stroke's): the ramp. */
                    float lo = length(v_off), e = (v_r - lo) * u_px, eb = so ? 0.5 : 0.4;
                    float cov = clamp(e + eb, 0.0, 1.0);
                    if (ri > 0.0) cov -= clamp((ri - lo) * u_px + eb, 0.0, 1.0);
                    else if (so && lo > 0.0) cov = 0.5 * (cov + clamp(e * lo / (abs(v_off.x) + abs(v_off.y)) + eb, 0.0, 1.0));
                    bool rad = !so && v_grad.z < -1.5;
                    float gt = so ? 0.0 : rad ? clamp(length(v_off) * v_grad.y, 0.0, 1.0) : clamp(dot(v_off, v_grad.xy) + v_grad.z, 0.0, 1.0);
                    float ga = v_color.a * mix(v_gradA.x, v_gradA.y, gt);
                    vec3 rgb = rad ? v_color.rgb * mix(1.0, v_grad.x, gt) : v_color.rgb;
                    float a = so && bl > 0.0 ? 0.0 : ga * cov;
                    if (bl > 0.0) {
                        /* the disc (or ring) blurred by Canvas2D's Gaussian (sigma: half the blur) */
                        float sg = bl * 0.5, k = 1.0 / (sg * 1.41421356), d = length(v_off) * u_px;
                        float sh = lmBlurDisc(v_r * u_px, d, sg, k);
                        if (ri > 0.0) sh -= lmBlurDisc(ri * u_px, d, sg, k);
                        a = a + ga * sh * (1.0 - a);
                    }
                    if (a < 0.002) discard;
                    fragColor = vec4(rgb, a);
                }`
            };
        },
        /* The line GLSL (_lmGlslLine) with the Canvas2D edge for the strokes of the stand-in context:
         * the coverage of each pixel by the stroke (a one pixel box against the band of half width
         * u_lmHw, in the quad's across units), so a stroke thinner than a pixel keeps its weight and
         * its edges lie where Canvas2D has them; the quad is a pixel wider on each side for that
         * (_lmPixiFxSubmit). The fragment shader as it is when its alpha line is not found. */
        _lmPixiCanvasLine(fs) {
            var m = /float alpha =[\s\S]*?edge\s*\);/.exec(fs);
            if (!m || fs.indexOf('out vec4 fragColor;') < 0) return fs;
            return fs.replace('out vec4 fragColor;', 'out vec4 fragColor;\n                uniform float u_lmHw;')
                .replace(m[0], 'float lmG = max(length(vec2(dFdx(v_across), dFdy(v_across))), 1e-6);\n' +
                    '                    float lmD = edge / lmG, lmH = u_lmHw / lmG;\n' +
                    '                    float alpha = clamp(min(lmD + 0.5, lmH) - max(lmD - 0.5, -lmH), 0.0, 1.0);');
        },
        /* the programs, the view uniforms and the stand-in contexts of the layers, made once
         * (_lmPixiBuild): 0 bg the background, 1 map (sectors, borders, virus ranges: under the helper
         * rings and the food), 2 help (the Canvas2D parts of drawHelpers: over the helper rings, under
         * the food), 3 under (ghosts, viewports: over the food, under the cells), 4 over (over the cells) */
        _lmGlslWaveAnnulus() {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos, a_center, a_radii, a_gradR;
                in vec4 a_c0, a_c1;
                uniform vec2 u_viewCenter, u_viewScale;
                uniform float u_px;
                out vec2 v_off;
                flat out vec2 v_r, v_g;
                flat out vec4 v_c0, v_c1;
                void main() {
                    v_off = a_unitPos * (a_radii.y + 2.0 / max(u_px, 0.0001));
                    v_r = a_radii; v_g = a_gradR; v_c0 = a_c0; v_c1 = a_c1;
                    vec2 p = (a_center + v_off - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_off;
                flat in vec2 v_r, v_g;
                flat in vec4 v_c0, v_c1;
                uniform float u_px;
                out vec4 fragColor;
                void main() {
                    float d = length(v_off), p = max(u_px, 0.0001);
                    float a = clamp((v_r.y - d) * p + 0.5, 0.0, 1.0);
                    if (v_r.x > 0.0) a -= clamp((v_r.x - d) * p + 0.5, 0.0, 1.0);
                    float t = clamp((d - v_g.x) / max(v_g.y - v_g.x, 0.0001), 0.0, 1.0);
                    vec4 c = mix(v_c0, v_c1, t);
                    float outA = c.a * max(0.0, a);
                    if (outA < 0.002) discard;
                    fragColor = vec4(c.rgb, outA);
                }`
            };
        },
        _lmGlslDangerRect() {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                in vec4 a_rect, a_color;
                in vec3 a_safe;
                uniform vec2 u_viewCenter, u_viewScale;
                out vec2 v_world;
                flat out vec3 v_safe;
                flat out vec4 v_color;
                void main() {
                    v_world = a_rect.xy + a_unitPos * a_rect.zw;
                    v_safe = a_safe; v_color = a_color;
                    vec2 p = (v_world - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_world;
                flat in vec3 v_safe;
                flat in vec4 v_color;
                uniform float u_px;
                out vec4 fragColor;
                void main() {
                    float d = length(v_world - v_safe.xy) - v_safe.z;
                    float a = clamp(d * u_px + 0.5, 0.0, 1.0);
                    float outA = v_color.a * a;
                    if (outA < 0.002) discard;
                    fragColor = vec4(v_color.rgb, outA);
                }`
            };
        },
        /* PX-15B + PX-21: disjoint border strip shadow shader with precomputed axes & lengths */
        _lmGlslBorderShadow() {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                in vec4 a_rect;
                uniform vec2 u_viewCenter, u_viewScale;
                out vec2 v_world;
                void main() {
                    v_world = a_rect.xy + a_unitPos * a_rect.zw;
                    vec2 p = (v_world - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_world;
                uniform vec4 u_border;
                uniform vec4 u_shadow;
                uniform vec4 u_len0, u_len1;
                uniform vec4 u_seg0, u_seg1, u_seg2, u_seg3, u_seg4, u_seg5, u_seg6, u_seg7;
                uniform float u_px;
                out vec4 fragColor;
                float lmErf(float x) {
                    float t = x * x;
                    return sign(x) * sqrt(max(0.0, 1.0 - exp(-t * (1.2732395 + 0.147 * t) / (1.0 + 0.147 * t))));
                }
                float lmRectBlurAxis(vec4 axis, float len) {
                    if (len <= 0.0) return 0.0;
                    vec2 d = v_world - axis.xy, u = axis.zw, n = vec2(-u.y, u.x);
                    float t = dot(d, u), s = dot(d, n), hw = u_border.x, sg = u_border.y;
                    if (sg <= 0.000001) {
                        float edge = min(min(t, len - t), hw - abs(s));
                        return clamp(edge * u_px + 0.5, 0.0, 1.0);
                    }
                    float pad = 4.0 * sg;
                    if (t < -pad || t > len + pad || abs(s) > hw + pad) return 0.0;
                    float k = u_border.z;
                    float along = 0.5 * (lmErf((len - t) * k) - lmErf(-t * k));
                    float across = 0.5 * (lmErf((hw - s) * k) - lmErf((-hw - s) * k));
                    return along * across;
                }
                void main() {
                    float a = lmRectBlurAxis(u_seg0, u_len0.x) + lmRectBlurAxis(u_seg1, u_len0.y)
                            + lmRectBlurAxis(u_seg2, u_len0.z) + lmRectBlurAxis(u_seg3, u_len0.w)
                            + lmRectBlurAxis(u_seg4, u_len1.x) + lmRectBlurAxis(u_seg5, u_len1.y)
                            + lmRectBlurAxis(u_seg6, u_len1.z) + lmRectBlurAxis(u_seg7, u_len1.w);
                    float outA = u_shadow.a * clamp(a, 0.0, 1.0);
                    if (outA < 0.001) discard;
                    fragColor = vec4(u_shadow.rgb, outA);
                }`
            };
        },
        /* PX-35: paired bilinear separable Gaussian blur + union mask composite shaders */
        _lmGlslAlphaBlur(clamped) {
            var tap = clamped ? 'texture(tex, clamp(uv, uInputClamp.xy, uInputClamp.zw)).a' : 'texture(tex, uv).a';
            return `float lmBlurTap(sampler2D tex, vec2 uv) { return ${tap}; }
                float lmBlur(sampler2D tex, vec2 uv, vec2 stepUV, float sigma, int radius) {
                    if (sigma <= 0.0001 || radius <= 0) return lmBlurTap(tex, uv);
                    float sum = lmBlurTap(tex, uv), ws = 1.0, den = 2.0 * sigma * sigma;
                    for (int i = 1; i <= 79; i += 2) {
                        if (i > radius) break;
                        float f = float(i);
                        float w1 = exp(-f * f / den);
                        float w2 = i + 1 <= radius ? exp(-(f + 1.0) * (f + 1.0) / den) : 0.0;
                        float w = w1 + w2;
                        if (w <= 0.0000001) continue;
                        float offset = f + w2 / w;
                        vec2 p = stepUV * offset;
                        sum += (lmBlurTap(tex, uv + p) + lmBlurTap(tex, uv - p)) * w;
                        ws += 2.0 * w;
                    }
                    return sum / ws;
                }`;
        },
        _lmGlslGhostBlur() {
            var common = this._lmGlslAlphaBlur(false);
            return {
                hVs: `#version 300 es
                in vec2 a_unitPos;
                out vec2 v_uv;
                void main() {
                    gl_Position = vec4(a_unitPos, 0.0, 1.0);
                    v_uv = a_unitPos * 0.5 + 0.5;
                }`,
                hFs: `#version 300 es
                precision highp float;
                in vec2 v_uv;
                uniform sampler2D u_mask;
                uniform vec2 u_inv;
                uniform float u_sigma;
                uniform int u_radius;
                out vec4 fragColor;
                ${common}
                void main() {
                    float a = lmBlur(u_mask, v_uv, vec2(u_inv.x, 0.0), u_sigma, u_radius);
                    fragColor = vec4(1.0, 1.0, 1.0, a);
                }`,
                fVs: `#version 300 es
                in vec2 a_unitPos;
                uniform vec4 u_rect;
                uniform vec2 u_viewport;
                out vec2 v_uv;
                void main() {
                    vec2 p = a_unitPos * 0.5 + 0.5;
                    vec2 c = (u_rect.xy + p * u_rect.zw) / u_viewport * 2.0 - 1.0;
                    gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
                    v_uv = vec2(p.x, 1.0 - p.y);
                }`,
                fFs: `#version 300 es
                precision highp float;
                in vec2 v_uv;
                uniform sampler2D u_mask, u_hblur;
                uniform vec2 u_inv;
                uniform float u_sigma;
                uniform int u_radius;
                uniform vec4 u_body, u_shadow;
                out vec4 fragColor;
                ${common}
                void main() {
                    float m = texture(u_mask, v_uv).a;
                    float b = lmBlur(u_hblur, v_uv, vec2(0.0, u_inv.y), u_sigma, u_radius);
                    float fa = m * u_body.a, sa = b * u_shadow.a;
                    float a = fa + sa * (1.0 - fa);
                    if (a <= 0.00001) discard;
                    vec3 pm = u_body.rgb * fa + u_shadow.rgb * sa * (1.0 - fa);
                    fragColor = vec4(pm / a, a);
                }`
            };
        },
        _lmPixiFxBuild(P) {
            var X = window.PIXI;
            P.fxQuad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            var L = this._lmGlslLine(), Rg = this._lmGlslMbRing(), F = this._lmGlslFood(), Sd = this._lmGlslSoftDisc(), T = this._lmGlslElMap(), Bb = this._lmGlslBubble(), An = this._lmGlslWaveAnnulus(), Dn = this._lmGlslDangerRect(), Bg = this._lmGlslBorderShadow();
            P.fxProg = {
                line: new X.GlProgram({ vertex: L.vs, fragment: this._lmPixiCanvasLine(L.fs), name: 'lm-fx-line' }),
                gline: new X.GlProgram({ vertex: L.vs, fragment: L.fs, name: 'lm-fx-gline' }),
                ring: new X.GlProgram({ vertex: Rg.vs, fragment: Rg.fs, name: 'lm-fx-ring' }),
                disc: new X.GlProgram({ vertex: F.vs, fragment: F.fs, name: 'lm-fx-disc' }),
                sdisc: new X.GlProgram({ vertex: Sd.vs, fragment: Sd.fs, name: 'lm-fx-sdisc' }),
                tri: new X.GlProgram({ vertex: T.vs, fragment: T.fs, name: 'lm-fx-tri' }),
                bub: new X.GlProgram({ vertex: Bb.vs, fragment: Bb.fs, name: 'lm-fx-bubble' }),
                ann: new X.GlProgram({ vertex: An.vs, fragment: An.fs, name: 'lm-fx-ann' }),
                danger: new X.GlProgram({ vertex: Dn.vs, fragment: Dn.fs, name: 'lm-fx-danger' }),
                bglow: new X.GlProgram({ vertex: Bg.vs, fragment: Bg.fs, name: 'lm-fx-bglow' })
            };
            P.fxView = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            P.fxDisc = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_pad: { value: 0, type: 'f32' },
                u_px: { value: 1, type: 'f32' }
            });
            /* the same, y flipped: in a group PixiJS draws into a texture that is y up, and the LM
             * programs do not use its projection (_lmPixiFxGroup) */
            P.fxViewF = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            P.fxDiscF = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_pad: { value: 0, type: 'f32' },
                u_px: { value: 1, type: 'f32' }
            });
            P.fxViewAt = -1;
            P.fxMiss = 0;
            var self = this;
            P.fx = ['bg', 'map', 'help', 'under', 'over'].map(function (name, k) {
                var c = new X.Container();
                c.label = 'lm-fx-' + name;
                P.layers[name].addChild(c);
                var Ly = { name: name, c: c, pools: {}, used: {}, groups: [], groupN: 0, sprites: [], spriteN: 0, tiles: [], tileN: 0,
                    tgt: { into: c, depth: false, segs: [], n: 0 }, textB: null, ctx: null, frame: -1, open: false };
                Ly.ctx = new (self._lmPixiCtxClass())(self, k);
                Ly.ctx.L = Ly;
                Ly.ctx.canvas = self.canvas;
                return Ly;
            });
            /* the multibox rings of the GPU cells, after the bodies with LEQUAL (as drawWebGLMultiboxRings) */

            P.mbRing = this._lmPixiFxMesh(P, 'ring', true);
            var cl = P.layers.cells;
            /* (before the RenderContainer that sets LESS again) */
            cl.addChildAt(P.mbRing.mesh, cl.children.length - 1);
            P.parts.push(P.mbRing.mesh);
            P.fxOk = true;
        },
        /* one mesh of a kind (depth: tested LEQUAL without writes, as the WebGL ring pass) */
        _lmPixiFxMesh(P, kind, depth) {
            var X = window.PIXI, st = this._lmPxStride[kind], data = new Float32Array(st * 64);
            var buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var at = function (offset, format) { return { buffer: buf, format: format, stride: st * 4, offset: offset, instance: kind !== 'tri' }; };
            var q = { buffer: P.fxQuad, format: 'float32x2' }, attrs, res = { lmView: P.fxView }, u = null, ib = null, shadowU = null;
            if (kind === 'line' || kind === 'gline') {
                attrs = { a_unitPos: q, a_startPos: at(0, 'float32x2'), a_endPos: at(8, 'float32x2'), a_color: at(16, 'float32x4') };
                u = new X.UniformGroup({ u_halfLineWidth: { value: 1, type: 'f32' }, u_dashed: { value: 0, type: 'i32' }, u_dashLength: { value: 1, type: 'f32' }, u_gapLength: { value: 0, type: 'f32' },
                    u_lmHw: { value: 1, type: 'f32' } });
                res.lmLine = u;
            } else if (kind === 'ring') {
                attrs = { a_unitPos: q, a_center: at(0, 'float32x2'), a_radius: at(8, 'float32'), a_inner: at(12, 'float32'), a_color: at(16, 'float32x4'), a_z: at(32, 'float32') };
            } else if (kind === 'disc') {
                attrs = { a_unitPosition: q, i_center: at(0, 'float32x2'), i_radius: at(8, 'float32'), i_color: at(12, 'float32x4') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'sdisc') {
                attrs = { a_unitPos: q, a_center: at(0, 'float32x2'), a_radius: at(8, 'float32'), a_color: at(12, 'float32x4'), a_blur: at(28, 'float32'), a_grad: at(32, 'float32x3'), a_gradA: at(44, 'float32x2') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'bub') {
                attrs = { a_unitPos: q, a_bubbleCenter: at(0, 'float32x2'), a_radius: at(8, 'float32'), a_gradDir: at(12, 'float32x2'), a_color: at(20, 'float32x4') };
            } else if (kind === 'ann') {
                attrs = { a_unitPos: q, a_center: at(0, 'float32x2'), a_radii: at(8, 'float32x2'), a_gradR: at(16, 'float32x2'), a_c0: at(24, 'float32x4'), a_c1: at(40, 'float32x4') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'danger') {
                attrs = { a_unitPos: q, a_rect: at(0, 'float32x4'), a_safe: at(16, 'float32x3'), a_color: at(28, 'float32x4') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'bglow') {
                attrs = { a_unitPos: q, a_rect: at(0, 'float32x4') };
                /** @type {Record<string, { value: Float32Array, type: string }>} */
                var bSpec = {
                    u_border: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_shadow: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_len0: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_len1: { value: new Float32Array(4), type: 'vec4<f32>' }
                };
                for (var bi = 0; bi < 8; bi++) bSpec['u_seg' + bi] = { value: new Float32Array(4), type: 'vec4<f32>' };
                shadowU = new X.UniformGroup(bSpec);
                res = { lmDisc: P.fxDisc, lmBorder: shadowU };
            } else {
                attrs = { a_position: at(0, 'float32x2'), a_color: at(8, 'float32x4') };
                ib = new X.Buffer({ data: new Uint32Array(64), usage: X.BufferUsage.INDEX | X.BufferUsage.COPY_DST });
            }
            var geom = new X.Geometry(ib ? { attributes: attrs, indexBuffer: ib, topology: 'triangle-list' } : { attributes: attrs, topology: 'triangle-strip' });
            if (!ib) geom.instanceCount = 0;
            var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: P.fxProg[kind], resources: res }) });
            /* every program writes straight (non-premultiplied) colour: the Canvas2D blend */
            m.blendMode = 'normal-npm';
            var s = X.State.for2d();
            if (depth) {
                s.depthTest = true;
                s.depthMask = false;
            }
            m.state = s;
            m.label = 'lm-fx-' + kind;
            m.visible = false;
            return { kind: kind, key: 0, into: null, n: 0, data: data, buf: buf, geom: geom, mesh: m, u: u, shadowU: shadowU, ib: ib, idx: ib ? ib.data : null };
        },
        /* the next batch of a kind in this layer's pool for this frame */
        _lmPixiFxBatch(Ly, kind) {
            var P = this._lmPixi, pool = Ly.pools[kind] || (Ly.pools[kind] = []), k = Ly.used[kind] || 0;
            Ly.used[kind] = k + 1;
            this._lmPixiFxView(P);
            var batch = pool[k];
            if (!batch) {
                batch = pool[k] = this._lmPixiFxMesh(P, kind, false);
                batch.pooled = true;
            }
            return batch;
        },
        /* this frame's camera in the shared view uniforms (once per frame) */
        _lmPixiFxView(P) {
            var f = this._glSkinFrame || 0, W = this.canvasWidth || 1, H = this.canvasHeight || 1;
            var cw = (P.canvas && P.canvas.width) || W;
            // Numeric snapshot: this check runs on every FX batch lookup.
            // Avoid constructing a camera-key string for unchanged uniforms.
            var cam = P.fxViewCam;
            if (P.fxViewAt === f && cam && cam.x === this.camX && cam.y === this.camY &&
                cam.scale === this.scale && cam.w === W && cam.h === H && cam.cw === cw) return;
            if (!cam || typeof cam !== 'object') cam = P.fxViewCam = {};
            P.fxViewAt = f;
            cam.x = this.camX; cam.y = this.camY; cam.scale = this.scale;
            cam.w = W; cam.h = H; cam.cw = cw;
            var s = this.scale || 1, sx = 2 * s / W, sy = 2 * s / H, px = s * (cw / W);
            var u = P.fxView.uniforms, v = P.fxDisc.uniforms;
            u.u_viewCenter[0] = v.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = v.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = v.u_viewScale[0] = sx;
            u.u_viewScale[1] = v.u_viewScale[1] = sy;
            v.u_pad = 1 / px;
            v.u_px = px;
            P.fxView.update();
            P.fxDisc.update();
            var uf = P.fxViewF.uniforms, vf = P.fxDiscF.uniforms;
            uf.u_viewCenter[0] = vf.u_viewCenter[0] = this.camX;
            uf.u_viewCenter[1] = vf.u_viewCenter[1] = this.camY;
            uf.u_viewScale[0] = vf.u_viewScale[0] = sx;
            uf.u_viewScale[1] = vf.u_viewScale[1] = -sy;
            vf.u_pad = 1 / px;
            vf.u_px = px;
            P.fxViewF.update();
            P.fxDiscF.update();
        },
        /* drawGhostCells on the layer under the cells; the names along the arc (drawTextAlongArc
         * turns every letter) are drawn by drawTextAlongArc itself into a picture of their own,
         * shown as one quad (_lmPixiArcText) */
        _lmPixiGhosts() {
            if (!this._lmPixiGhostCan()) return false;
            var self = this, orig = this.drawTextAlongArc;
            this.drawTextAlongArc = function (ctx, str, x, y, radius, angle, stroke) { return self._lmPixiArcText(orig, ctx, str, x, y, radius, angle, stroke); };
            try {
                return this._lmPixiWith(3, 'drawGhostCells', this.ctx);
            } finally {
                this.drawTextAlongArc = orig;
            }
        },
        _lmPixiArcText(orig, ctx, str, x, y, radius, angle, stroke) {
            if (!ctx || !(ctx instanceof this._lmPixiCtxClass())) return orig.call(this, ctx, str, x, y, radius, angle, stroke);
            if (!str || !str.length || !(radius >= 0) || !Number.isFinite(angle)) return;
            var fm = /(\d+(?:\.\d+)?)px/.exec(ctx.font), fpx = fm ? +fm[1] : 10;
            var hw = radius + fpx * 1.5, q = Math.pow(2, Math.round(Math.log2(Math.max(0.01, (this.scale || 1) * (this.dpr || 1))) * 4) / 4);
            if (!(hw > 0 && Number.isFinite(hw))) return;
            if (2 * hw * q > 1024) q = 1024 / (2 * hw);
            if (!(q > 0)) return;
            var key = str + '\u0001' + ctx.font + '|' + radius.toFixed(1) + '|' + angle + '|' + (stroke ? 1 : 0) + '|' + ctx.fillStyle + '|' + ctx.strokeStyle + '|' + ctx.lineWidth + '|' + q.toFixed(3);
            var cache = this._lmPxArcs || (this._lmPxArcs = new Map()), cv = cache.get(key);
            if (!cv) {
                cv = document.createElement('canvas');
                cv.width = cv.height = Math.max(1, Math.ceil(2 * hw * q));
                var o = cv.getContext('2d');
                if (!o) return;
                o.setTransform(q, 0, 0, q, cv.width / 2, cv.height / 2);
                o.font = ctx.font;
                o.fillStyle = ctx.fillStyle;
                o.strokeStyle = ctx.strokeStyle;
                o.lineWidth = ctx.lineWidth;
                o.textAlign = ctx.textAlign;
                o.textBaseline = ctx.textBaseline;
                orig.call(this, o, str, 0, 0, radius, angle, stroke);
                if (cache.size >= 48) cache.delete(cache.keys().next().value);
                cache.set(key, cv);
            } else {
                cache.delete(key);
                cache.set(key, cv);
            }
            var h = cv.width / q / 2;
            ctx.drawImage(cv, x - h, y - h, 2 * h, 2 * h);
        },
        /* Track low-use windows only for oversized, private FX batches. A
         * sweep at frame start also covers batches not used again after a burst. */
        _lmPixiFxUsage(b, frame, n) {
            var st = this._lmPxStride[b.kind], capacity = b.data.length / st;
            if (capacity < 256 && (!b.idx || b.idx.length < 256)) {
                b.trimAt = undefined;
                b.trimPeak = 0;
                return;
            }
            var capChanged = b.trimData !== b.data.length || b.trimIndex !== (b.idx ? b.idx.length : 0);
            if (b.trimAt === undefined || frame < b.trimAt || capChanged ||
                n > capacity / 4 || (b.idx && n > b.idx.length / 4)) {
                b.trimAt = frame;
                b.trimPeak = n <= capacity / 4 && (!b.idx || n <= b.idx.length / 4) ? n : 0;
            } else b.trimPeak = Math.max(b.trimPeak || 0, n);
            b.trimData = b.data.length;
            b.trimIndex = b.idx ? b.idx.length : 0;
        },
        _lmPixiFxTrim(b, frame) {
            var st = this._lmPxStride[b.kind], capacity = b.data.length / st;
            if (capacity < 256 && (!b.idx || b.idx.length < 256)) return;
            // Do not count unsubmitted capacity growth as idle time.
            if (b.trimAt === undefined || b.trimData !== b.data.length || b.trimIndex !== (b.idx ? b.idx.length : 0) || frame < b.trimAt) {
                this._lmPixiFxUsage(b, frame, 0);
                return;
            }
            if (frame - b.trimAt < 600) return;
            var target = Math.max(64, (b.trimPeak || 0) * 2);
            var data = null, idx = null;
            var changedV = false, changedI = false;
            try {
                if (capacity >= 256 && target <= capacity / 2) data = new Float32Array(target * st);
                if (b.ib && b.idx && b.idx.length >= 256 && target <= b.idx.length / 2) {
                    idx = new Uint32Array(target);
                    for (var i = 0; i < idx.length; i++) idx[i] = i;
                }
                if (data) { b.buf.data = data; b.data = data; changedV = true; }
                if (idx) { b.ib.data = idx; b.idx = idx; changedI = true; }
            } catch (e) {
                // Buffer.data can assign before emitting a throwing listener.
                if (data && b.buf.data === data) { b.data = data; changedV = true; }
                if (idx && b.ib.data === idx) { b.idx = idx; changedI = true; }
            }
            if (changedV || changedI) {
                try { this._lmPxUnloadPrivateBuffers(b.geom, changedV ? b.buf : null, changedI ? b.ib : null); }
                catch (e) { }
            }
            b.trimAt = frame;
            b.trimPeak = 0;
            b.trimData = b.data.length;
            b.trimIndex = b.idx ? b.idx.length : 0;
        },
        /* a closed batch to the GPU: its instances (or triangles: an index list 0..n) and counts */
        _lmPixiFxSubmit(b) {
            /* in a group (a texture): the y flipped view */
            var P = this._lmPixi, res = b.mesh.shader.resources, fl = !!b.into, key = res.lmDisc ? 'lmDisc' : 'lmView';
            var want = key === 'lmDisc' ? (fl ? P.fxDiscF : P.fxDisc) : (fl ? P.fxViewF : P.fxView);
            if (res[key] !== want) res[key] = want;
            var st = this._lmPxStride[b.kind], n = b.n;
            if (b.buf.data !== b.data) b.buf.data = b.data;
            else b.buf.update(n * st * 4);
            if (b.ib) {
                if (b.idx.length < n) {
                    var g = new Uint32Array(Math.max(n, b.idx.length * 2));
                    for (var i = 0; i < g.length; i++) g[i] = i;
                    b.idx = g;
                    b.ib.data = g;
                } else if (b.idx[b.idx.length - 1] !== b.idx.length - 1) {
                    for (var j = 0; j < b.idx.length; j++) b.idx[j] = j;
                    b.ib.update();
                }
                b.geom.indexCount = n;
            } else b.geom.instanceCount = n;
            if (b.pooled && (b.trimAt !== undefined || b.data.length >= st * 256 ||
                (b.idx && b.idx.length >= 256))) this._lmPixiFxUsage(b, P.frameN || 0, n);
            if (b.u) {
                /* line: the quad a device pixel wider than the stroke on each side, the stroke's half
                 * width in quad units (_lmPixiCanvasLine); gline: as the WebGL line batch */
                var u = b.u.uniforms, pad = b.kind === 'line' ? 1 / ((this.scale || 1) * (this._lmPixi.canvas.width / this.canvasWidth || 1)) : 0;
                u.u_halfLineWidth = b.key + pad;
                u.u_lmHw = b.key / (b.key + pad);
                b.u.update();
            }
        },
        /* a group of this frame drawn at alpha a (AlphaFilter over the screen) */
        _lmPixiFxGroup(Ly, a) {
            var X = window.PIXI, g = Ly.groups[Ly.groupN];
            if (!g) {
                g = Ly.groups[Ly.groupN] = new X.Container();
                g.label = 'lm-fx-group';
                g._lmAf = new X.AlphaFilter({ alpha: a });
                g.filters = [g._lmAf];
                g.filterArea = new X.Rectangle(0, 0, 1, 1);
            }
            Ly.groupN++;
            this._lmPxRestart(this._lmPixi, g);
            g._lmAf.alpha = a;
            g.filterArea.width = this.canvasWidth || 1;
            g.filterArea.height = this.canvasHeight || 1;
            this._lmPxAdd(Ly.c, g);
            return g;
        },
        /* a sprite (or tiling sprite) of a picture for this frame; its texture is owned per renderer P.bigTex */
        _lmPixiFxSprite(Ly, img, tile, frameVersion) {
            var X = window.PIXI, P = this._lmPixi;
            var B = P && (P.bigTex || (P.bigTex = new Map()));
            var w = img.naturalWidth || img.videoWidth || img.width || 0;
            var h = img.naturalHeight || img.videoHeight || img.height || 0;
            var v = frameVersion ? frameVersion.stamp : img._lmDrawn || 0, u = img.currentSrc || img.src || '', needTile = !!tile;
            var vc = frameVersion && frameVersion.clock, vk = frameVersion && frameVersion.kind, ve = frameVersion && frameVersion.epoch;
            var f = this._glSkinFrame || 0;
            var e = B ? B.get(img) : null;
            var tex = e && e.tex;
            if (!e || !tex || tex.destroyed || e.w !== w || e.h !== h || e.u !== u || e.tile !== needTile) {
                var oldTex = tex && !tex.destroyed && P ? tex : null;
                var src = null, next = null;
                try {
                    /* Versioned mutable pictures and decoded video share this source.
                     * The scheduler owns playback, not Pixi's VideoSource ticker. */
                    src = new X.ImageSource(frameVersion ? { resource: img, width: w, height: h, autoGarbageCollect: false } :
                        { resource: img, autoGarbageCollect: false });
                    if (needTile && src.style) src.style.addressMode = 'repeat';
                    next = new X.Texture({ source: src });
                    e = { tex: next, src: src, w: w, h: h, v: v, u: u, tile: needTile, at: f, vc: vc, vk: vk, ve: ve };
                    if (B) B.set(img, e);
                    tex = next;
                } catch (err) {
                    try {
                        if (next && !next.destroyed) next.destroy(true);
                        else if (src && !src.destroyed) src.destroy();
                    } catch (cleanup) { }
                    return null;
                }
                if (oldTex) (P.bigTexRetire || (P.bigTexRetire = [])).push(oldTex);
            } else {
                if (e.v !== v || e.vc !== vc || e.vk !== vk || e.ve !== ve) {
                    try {
                        if (tex.source && typeof tex.source.update === 'function') tex.source.update();
                    } catch (eu) {
                        return null;
                    }
                    e.v = v; e.vc = vc; e.vk = vk; e.ve = ve;
                }
                e.at = f;
            }
            var list = tile ? Ly.tiles : Ly.sprites, k = tile ? Ly.tileN++ : Ly.spriteN++;
            var sp = list[k];
            if (!sp) sp = list[k] = tile ? new X.TilingSprite({ texture: tex, width: 1, height: 1 }) : new X.Sprite(tex);
            if (sp.texture !== tex) sp.texture = tex;
            return sp;
        },
        /* The textures of the pictures _lmPixiFxSprite drew (big pictures, patterns: one each, about
         * 8 MB for 1920 x 1080) not drawn for 120 frames are destroyed, checked every 60 frames: a
         * picture shown once (a Theme or Dying Light scene change) no longer keeps its texture for
         * the rest of the page. Drawn again, it is uploaded again. */
        _lmPixiBigTexSweep(P) {
            var B = P.bigTex, f = this._glSkinFrame || 0;
            if (!B || !B.size || f - (P.bigTexAt || 0) < 60) return;
            P.bigTexAt = f;
            // The age policy alone can retain a large burst of backgrounds.
            // Estimate RGBA storage, not driver memory. Keep recent textures
            // (including the working set) even if they exceed the soft budget.
            var bytes = 0;
            /** @type {{ img: object, at: number, bytes: number }[]} */
            var cold = [];
            /** @param {object} img */
            function drop(img) {
                var e = B.get(img);
                B.delete(img);
                if (P.removedTex && P.removedTex.has(img)) {
                    P.removedTexBytes = Math.max(0, (P.removedTexBytes || 0) - P.removedTex.get(img));
                    P.removedTex.delete(img);
                }
                var tex = e && e.tex, src = e && e.src;
                try {
                    if (tex && !tex.destroyed) tex.destroy(true);
                    else if (src && !src.destroyed) src.destroy();
                } catch (err) {
                    try { if (src && !src.destroyed) src.destroy(); } catch (cleanup) { }
                }
            }
            B.forEach(function (e, img) {
                var at = typeof e === 'number' ? e : (e && e.at) || 0;
                if (f - at > 120) { drop(img); return; }
                var size = e && Number(e.w) * Number(e.h) * 4 || 0;
                bytes += size;
                if (f - at > 30 && size > 0) cold.push({ img: img, at: at, bytes: size });
            });
            var budget = 128 * 1048576;
            if (bytes > budget && cold.length) {
                cold.sort(function (a, b) { return a.at - b.at || b.bytes - a.bytes; });
                for (var i = 0; i < cold.length && bytes > budget; i++) {
                    drop(cold[i].img);
                    bytes -= cold[i].bytes;
                }
            }
        },
        /* where Canvas2D puts text of this align and baseline, from the centred text on the
         * alphabetic baseline the label rasterizer draws: the offset in raster pixels (text metrics
         * of the font, cached) */
        _lmPixiTextOff(t, font, align, base) {
            var m = this._lmPxOff || (this._lmPxOff = new Map()), key = t + '\u0001' + font + '\u0001' + align + '\u0001' + base;
            var v = m.get(key);
            if (v) return v;
            /* [0]: from this align to the centred text, [1]: from this baseline down to the
             * alphabetic one, in raster pixels */
            v = [0, 0];
            var c = this._textCtx;
            if (c) {
                c.font = font;
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
                var a = c.measureText(t);
                c.textAlign = align;
                c.textBaseline = base;
                var b = c.measureText(t);
                v[0] = a.actualBoundingBoxLeft - b.actualBoundingBoxLeft;
                v[1] = a.actualBoundingBoxAscent - b.actualBoundingBoxAscent;
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
            }
            if (m.size > 1024) m.clear();
            m.set(key, v);
            return v;
        },
        /* the stand-in context of layer k (_lmPixiFxBuild) for this frame, or null when
         * PixiJS does not draw this frame (the caller then draws on its 2D context) */
        _lmPixiCtxFor(k) {
            var P = this._lmPixi;
            if (!P || !P.fxOk || !this._lmPixiActive() || !P.text) return null;
            var Ly = P.fx[k], f = this._glSkinFrame || 0;
            if (Ly.frame !== P.frameN) {
                Ly.frame = P.frameN;
                Ly.ctx._reset();
            } else if (Ly.ctx._sn) Ly.ctx._sn = 0;
            Ly.open = true;
            void f;
            return Ly.ctx;
        },
        /* this.ctx is the stand-in of layer k for the call (callers that draw on this.ctx) */
        _lmPixiWith(k, name, a, b) {
            var c = this._lmPixiCtxFor(k);
            if (!c) return false;
            var real = this.ctx;
            this.ctx = /** @type {any} */ (c);
            try {
                this[name](a, b);
            } finally {
                this.ctx = real;
            }
            return true;
        },
        /* Layer k stand-in 2D context only when Pixi FX is active, #canvas has no prior ink, and
         * the layer has an unclipped identity source-over state (waves, Battle Royale). */
        _lmPixiIdentityCtx(k) {
            var P = this._lmPixi;
            if (!P || !P.fxOk || P.ink || !this._lmPixiActive()) return null;
            var c = this._lmPixiCtxFor(k);
            if (!c) return null;
            var m = c.m;
            if (!m || m[0] !== 1 || m[1] !== 0 || m[2] !== 0 || m[3] !== 1 || m[4] !== 0 || m[5] !== 0 ||
                c._clip || c.globalCompositeOperation !== 'source-over' || (c.filter && c.filter !== 'none')) return null;
            return c;
        },
        _lmPixiWaveCtx(waves, now) {
            var P = this._lmPixi;
            if (!P || !P.fxProg || !P.fxProg.ann) return null;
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
        _lmPixiBattleCtx() {
            var P = this._lmPixi, br = window.legendmod && window.legendmod.battleRoyale;
            if (!P || !P.fxProg || !P.fxProg.danger || !br || !br.state) return null;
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
        _lmBorderStrips(x0, y0, x1, y1, p, out) {
            var L = x0 - p, T = y0 - p, R = x1 + p, B = y1 + p;
            var l = x0 + p, t = y0 + p, r = x1 - p, b = y1 - p, n = 0;
            function add(a, c, d, e) {
                if (d > a && e > c) {
                    var o = n++ * 4;
                    out[o] = a; out[o + 1] = c; out[o + 2] = d; out[o + 3] = e;
                }
            }
            if (r <= l || b <= t) add(L, T, R, B);
            else { add(L, T, R, t); add(L, b, R, B); add(L, t, l, b); add(r, t, R, b); }
            return n;
        },
        /* PX-15B G1/G2: preflight native border-glow eligibility before drawMapBorders runs */
        _lmPixiBorderCtx(x0, y0, x1, y1, color, lw) {
            var P = this._lmPixi, lm = window.legendmod;
            if (!P || !P.fxOk || !P.fxProg || P.ink || !this._lmPixiActive()) return null;
            var blur = +(defaultSettings.borderGlowSize || 15);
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
                if (this.isLegendWorldMapDeformationVisible && this.isLegendWorldMapDeformationVisible()) return null;
            } else if (!P.fxProg.bglow || x1 - x0 <= 4 * lw || y1 - y0 <= 4 * lw) {
                return null;
            }
            var c = this._lmPixiIdentityCtx(1);
            if (!c || c._dash.length || c.lineCap !== 'butt' || c.shadowOffsetX || c.shadowOffsetY) return null;
            return c;
        },
        /* Bound the EXTRA texture residency introduced by removed fades. Already owned
         * FX pictures are reused free of this budget. Sweeping the shared cache retires
         * its entry and the corresponding budget record together. */
        _lmPixiRemovedReserve(Ly, img, frameVersion) {
            var P = this._lmPixi, B = P.bigTex, own = P.removedTex || (P.removedTex = new Map());
            var prev = own.get(img) || 0;
            var w = img.videoWidth || img.naturalWidth || img.width || 0, h = img.videoHeight || img.naturalHeight || img.height || 0;
            var size = w * h * 4;
            if (!(size > 0 && size <= 4 * 1024 * 1024)) return null;
            var charge = prev || !B || !B.has(img);
            if (charge && ((!prev && own.size >= 64) || (P.removedTexBytes || 0) - prev + size > 32 * 1024 * 1024)) return null;
            var sp = this._lmPixiFxSprite(Ly, img, false, frameVersion);
            if (sp && charge) {
                own.set(img, size);
                P.removedTexBytes = (P.removedTexBytes || 0) - prev + size;
            }
            return sp;
        },
        /* Mutable raw canvases without their own revision refresh once per frame.
         * Named effects can also be supplied as such canvases by extensions. */
        _lmPixiRemovedRawRevision(img) {
            return img._lmDrawn == null && typeof img.getContext === 'function' ?
                { kind: 'canvas', stamp: this._glSkinFrame || 0, clock: null, epoch: 0 } : undefined;
        },
        /* Ready video frames share the same bounded picture owner. Never start, seek,
         * pause or change volume during admission; Cell.paint still calls checkVideos
         * at its original point. Pending video URLs use the legacy pass to start playback. */
        _lmPixiRemovedVideoFrame(url, video) {
            if (!video || video.tagName !== 'VIDEO' || !(video.readyState >= 2) || video.seeking ||
                !(video.videoWidth > 0 && video.videoHeight > 0) || !this._lmMkClean(video)) return null;
            var clock = typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins &&
                typeof _lmVideoSkins.frameClock === 'function' ? _lmVideoSkins.frameClock(url, video) : null;
            var decoded = clock && clock.presented;
            var stamp = decoded ? clock.serial : video.currentTime;
            if (!Number.isFinite(stamp)) return null;
            return { clock: clock, kind: decoded ? 'decoded' : 'time', stamp: stamp, epoch: clock ? clock.epoch : 0 };
        },
        /* CSS hue-rotate, with straight-RGB clamping before premultiplication.
         * The generic Pixi color matrix does not clamp before multiplying alpha;
         * out-of-gamut translucent pixels can become brighter than their alpha.
         * One program/filter and uniform group per renderer, not per cell. */
        _lmPixiRemovedHue(value) {
            var P = this._lmPixi, X = window.PIXI;
            var m = /^hue-rotate\((-?[0-9.]+)turn\)$/.exec(value);
            if (!m || !X || !X.Filter || !X.GlProgram || !X.defaultFilterVert) return null;
            var a = +m[1] * Math.PI * 2;
            if (!Number.isFinite(a)) return null;
            var h = P.removedHue;
            if (h && h.frame === P.frameN && h.key !== value) return null;
            if (!h) {
                var prog = null, filter = null;
                try {
                    prog = new X.GlProgram({
                        name: 'lm-removed-hue',
                        vertex: X.defaultFilterVert,
                        fragment: [
                            'in vec2 vTextureCoord;',
                            'out vec4 finalColor;',
                            'uniform sampler2D uTexture;',
                            'uniform vec3 uHueR;',
                            'uniform vec3 uHueG;',
                            'uniform vec3 uHueB;',
                            'void main(){',
                            ' vec4 c = texture(uTexture,vTextureCoord);',
                            ' vec3 s = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);',
                            ' vec3 t = vec3(dot(uHueR,s),dot(uHueG,s),dot(uHueB,s));',
                            ' finalColor = vec4(clamp(t,0.0,1.0)*c.a,c.a);',
                            '}'
                        ].join('\n')
                    });
                    var u = new X.UniformGroup({
                        uHueR: { value: new Float32Array([1,0,0]), type: 'vec3<f32>' },
                        uHueG: { value: new Float32Array([0,1,0]), type: 'vec3<f32>' },
                        uHueB: { value: new Float32Array([0,0,1]), type: 'vec3<f32>' }
                    });
                    filter = new X.Filter({ glProgram: prog, resources: { lmHue: u }, antialias: 'inherit', resolution: 'inherit' });
                    h = P.removedHue = { program: prog, filter: filter, uniforms: u, filters: [filter], frame: -1, key: '' };
                } catch (e) {
                    try { if (filter && !filter.destroyed) filter.destroy(false); } catch (ef) { }
                    try { if (prog && !prog.destroyed) prog.destroy(); } catch (ep) { }
                    return null;
                }
            }
            if (h.key !== value) {
                var c = Math.cos(a), t = Math.sin(a), v = h.uniforms.uniforms;
                v.uHueR.set([.213+.787*c-.213*t, .715-.715*c-.715*t, .072-.072*c+.928*t]);
                v.uHueG.set([.213-.213*c+.143*t, .715+.285*c+.140*t, .072-.072*c-.283*t]);
                v.uHueB.set([.213-.213*c-.787*t, .715-.715*c+.715*t, .072+.928*c+.072*t]);
                h.uniforms.update();
                h.key = value;
            }
            h.frame = P.frameN;
            return h.filters;
        },
        /* Shared alpha convolution, two passes on the reserved sprite. Half physical
         * resolution is sufficient for the fixed 40px Canvas shadow (sigma 20).
         * Keep one horizontal filter and up to six per-frame colour slots; no per-cell
         * programs, new texture cache, extra raster canvas or playback source. */
        _lmPixiRemovedGlowFilters(color, dpr) {
            var P = this._lmPixi, X = window.PIXI;
            if (!X || !X.Filter || !X.GlProgram || !X.defaultFilterVert ||
                !(dpr > 0 && Number.isFinite(dpr))) return null;
            var g = P.removedGlow;
            var res = dpr * 0.5, pad = Math.ceil(64 / dpr);
            function pass(program, axis, rgba, padding) {
                var u = new X.UniformGroup({
                    uAxis: { value: new Float32Array(axis), type: 'vec2<f32>' },
                    uGlowColor: { value: new Float32Array(rgba), type: 'vec4<f32>' }
                });
                var filter = new X.Filter({
                    glProgram: program, resources: { lmGlow: u }, resolution: res,
                    padding: padding, antialias: 'off', clipToViewport: false
                });
                return { filter: filter, uniforms: u };
            }
            if (!g) {
                var prog = null, h = null;
                try {
                    prog = new X.GlProgram({
                        name: 'lm-removed-alpha-glow', vertex: X.defaultFilterVert,
                        fragment: [
                            'in vec2 vTextureCoord;',
                            'out vec4 finalColor;',
                            'uniform sampler2D uTexture;',
                            'uniform vec4 uInputPixel, uInputClamp;',
                            'uniform vec2 uAxis;',
                            'uniform vec4 uGlowColor;',
                            this._lmGlslAlphaBlur(true),
                            'void main(){',
                            ' float a = lmBlur(uTexture,vTextureCoord,uAxis*uInputPixel.zw,10.0,30)*uGlowColor.a;',
                            ' finalColor=vec4(uGlowColor.rgb*a,a);',
                            '}'
                        ].join('\n')
                    });
                    h = pass(prog, [1,0], [0,0,0,1], pad);
                    g = P.removedGlow = { program: prog, h: h, slots: [], frame: -1, n: 0 };
                } catch (e) {
                    try { if (h && h.filter && !h.filter.destroyed) h.filter.destroy(false); } catch (eh) { }
                    try { if (prog && !prog.destroyed) prog.destroy(); } catch (ep) { }
                    return null;
                }
            }
            if (g.frame !== P.frameN) {
                g.frame = P.frameN; g.n = 0;
                g.h.filter.padding = pad;
                g.h.filter.resolution = res;
            } else if (g.h.filter.resolution !== res) return null;
            var key = color.join(',');
            for (var i = 0; i < g.n; i++) if (g.slots[i].key === key) return g.slots[i].filters;
            if (g.n >= 6) return null;
            var slot = g.slots[g.n];
            if (!slot) {
                try {
                    slot = pass(g.program, [0,1], color, 0);
                    slot.filters = [g.h.filter, slot.filter];
                    g.slots[g.n] = slot;
                } catch (e) { return null; }
            }
            slot.key = key;
            slot.filter.resolution = res;
            slot.uniforms.uniforms.uGlowColor.set(color);
            slot.uniforms.update();
            g.n++;
            return slot.filters;
        },
        /* Reserve one extra sprite, reusing the original texture. Total coverage
         * and the number of filtered pictures are bounded before native ink. */
        _lmPixiRemovedGlowReserve(Ly, img, w, h, glow, budget, px, revision) {
            if (!glow || !glow[3]) return null;
            var dpr = this._lmPixi.canvas.width / this.canvasWidth;
            var pw = Math.ceil(w * px) + 128, ph = Math.ceil(h * px) + 128;
            var cost = pw * ph;
            if (!(cost > 0 && Number.isFinite(cost)) || pw > 1152 || ph > 1152 ||
                (budget.glows || 0) >= 8 || (budget.glowPixels || 0) + cost > 1024 * 1024 ||
                budget.pixels + cost > 4 * 1024 * 1024) return null;
            var filters = this._lmPixiRemovedGlowFilters(glow, dpr);
            if (!filters) return null;
            var sp = this._lmPixiRemovedReserve(Ly, img, revision);
            if (!sp) return null;
            budget.glows = (budget.glows || 0) + 1;
            budget.glowPixels = (budget.glowPixels || 0) + cost;
            budget.pixels += cost;
            return { sp: sp, filters: filters };
        },
        /* Preview the original dispatcher with a read-only style recorder. It visits
         * only selected pictures, does not load them or change cell/global state.
         * Any unsupported selected branch or allocation rejects the entire list. */
        _lmPixiRemovedSpecial(Ly, cell, radius, px, budget, glow) {
            var R = this, images = new Map(), valid = true, stack = [];
            var style = {
                globalAlpha: 1, filter: 'none',
                save: function () { stack.push([this.globalAlpha, this.filter]); },
                restore: function () { var v = stack.pop(); this.globalAlpha = v[0]; this.filter = v[1]; }
            };
            cell.drawSpecialSkin(style, radius, function (name, img, w, h, filter) {
                if (!valid) return;
                if (!name || !img || img._failed || img.readyState !== undefined ||
                    !R._lmMkClean(img) || !(w >= 0 && h >= 0) ||
                    (img.naturalWidth || img.width) > 1024 || (img.naturalHeight || img.height) > 1024 ||
                    !Number.isFinite(w * h) || w * px > 2048 || h * px > 2048 ||
                    ++budget.n > 64 || images.has(name)) { valid = false; return; }
                var hue = null;
                if (filter !== 'none') {
                    budget.pixels += (Math.ceil(w * px) + 2) * (Math.ceil(h * px) + 2);
                    if (budget.pixels > 4 * 1024 * 1024 || !(hue = R._lmPixiRemovedHue(filter))) {
                        valid = false; return;
                    }
                }
                var revision = R._lmPixiRemovedRawRevision(img);
                var sp = R._lmPixiRemovedReserve(Ly, img, revision);
                if (!sp) { valid = false; return; }
                var shadow = glow && R._lmPixiRemovedGlowReserve(Ly, img, w, h, glow, budget, px, revision);
                if (glow && !shadow) { valid = false; return; }
                images.set(name, { img: img, sp: sp, filter: filter, hue: hue, glow: shadow });
            });
            return valid && !stack.length ? images : null;
        },
        /* Shared validated shadow specification: the virus branch inherits the same
         * Canvas2D cell shadow until virusGlow changes colour and blur, not offsets. */
        _lmPixiRemovedShadowSpec(px) {
            var ds = defaultSettings, blur = ds.cellShadowBlur;
            blur = blur === '' || blur == null ? NaN : +blur;
            blur = blur >= 0 && blur < Infinity ? blur : 20;
            var ox = +(ds.cellShadowOffsetX || 0), oy = +(ds.cellShadowOffsetY || 0);
            var sc = this._lmPixiRgba(ds.cellShadowColor || 'rgba(0,0,0,0.35)');
            if (!sc || blur > 20 || !Number.isFinite(ox) || !Number.isFinite(oy) ||
                Math.abs(ox) > 32 || Math.abs(oy) > 32) return null;
            return { color: sc, blur: blur, ox: ox, oy: oy, px: px };
        },
        /* Reserve bounded polygon objects before the pass emits anything. The renderer
         * owns these objects even when a rejected list leaves them detached. */
        _lmPixiRemovedGraphic(Ly, stroke) {
            var pool = Ly.virusGraphics || (Ly.virusGraphics = []), n = Ly.virusGraphicN || 0;
            if (n >= 64 || !window.PIXI || typeof window.PIXI.Graphics !== 'function') return null;
            var g = pool[n];
            if (!g || g.destroyed) g = pool[n] = new window.PIXI.Graphics();
            if (stroke && !g._lmVirusAlpha) {
                if (typeof window.PIXI.AlphaFilter !== 'function') return null;
                var af = null;
                try {
                    af = new window.PIXI.AlphaFilter({ alpha: 1, antialias: 'on', resolution: 'inherit' });
                    g.filterArea = new window.PIXI.Rectangle(0, 0, 1, 1);
                    g._lmVirusFilters = [af];
                    g._lmVirusAlpha = af;
                } catch (filterErr) {
                    try { if (af && !af.destroyed) af.destroy(); } catch (cleanupErr) { }
                    return null;
                }
            }
            Ly.virusGraphicN = n + 1;
            return g;
        },
        /* PX-15B F3: geometry/feature admission first, resource reservation second.
         * All visible members must be supported. No native ink is emitted during preflight.
         * The painter consumes exactly the prepared skin lookup and reserved sprite. */
        _lmPixiRemovedCtx(list) {
            var ms = defaultmapsettings, ds = defaultSettings, lm = window.legendmod;
            if (!list || !list.length || !lm || lm._isReplay || lm.isLegendWorld) return null;
            var c = this._lmPixiIdentityCtx(3);
            if (!c) return null;
            var P = this._lmPixi, cw = this.canvasWidth, pw = P.canvas && P.canvas.width || cw;
            var px = this.scale * pw / cw;
            if (!(px > 0 && Number.isFinite(px)) || c.shadowBlur || c.shadowOffsetX || c.shadowOffsetY) return null;
            var skins = typeof lmSkinsShown === 'function' && lmSkinsShown();
            if (c._lmRemovedDone) c._lmRemovedDone();
            var req = c._removedRequests || (c._removedRequests = []);
            var n = 0, shadow = null, needShadow = false, marker = null, polygonPixels = 0, virusLabels = 0;
            var specialBudget = null;
            /* No images or colour rasters allocated in this loop. */
            for (var i = 0; i < list.length; i++) {
                var a = list[i];
                if (!a || a.invisible === true) continue;
                if (!a.removed || a._lmOwnProxy ||
                    a._eatPulseTime || !Number.isFinite(a.size) || a.size < 0 ||
                    !Number.isFinite(a.x) || !Number.isFinite(a.y) ||
                    (a.targetX != null && !Number.isFinite(a.targetX)) || (a.targetY != null && !Number.isFinite(a.targetY)) ||
                    (a.startX != null && !Number.isFinite(a.startX)) || (a.startY != null && !Number.isFinite(a.startY))) return null;
                var maxR = a.size;
                if (a.startSize != null) {
                    if (!Number.isFinite(a.startSize) || a.startSize < 0) return null;
                    maxR = Math.max(maxR, a.startSize);
                }
                if (a.targetSize != null) {
                    if (!Number.isFinite(a.targetSize) || a.targetSize < 0) return null;
                    maxR = Math.max(maxR, a.targetSize);
                }
                /* Virus admission is separate from ordinary bodies: Cell.paint does
                 * not draw skins or teammate badges on its virus return path. */
                if (a.isVirus) {
                    if (a.isFood || a.isEjected || a.isPlayerCell || a.isPlayerCellMulti ||
                        (typeof _lmDlVirus !== 'undefined' && _lmDlVirus) ||
                        ms.oppColors && this._lmPaintOppColor(a)) return null;
                    var width = +ds.virusStrokeSize;
                    /* Dynamic colours are resolved by the original painter at the moved
                     * radius, against the currently controlled player. Validate the
                     * theme alternatives, not a second player/mass lookup. */
                    var dynamic = !!ms.virColors && (lm.play || lm._lmUnitPlaying);
                    var va = window.application;
                    if (dynamic && (!va || typeof va.setVirusColor !== 'function' ||
                        typeof va.setVirusStrokeColor !== 'function')) return null;
                    var fill = this._lmPixiRgba(dynamic ? ds.virusColor : a.virusColor || ds.virusColor || '#33ff33');
                    var stroke = this._lmPixiRgba(dynamic ? ds.virusStrokeColor : a.virusStroke || ds.virusStrokeColor || '#2ca52c');
                    var poly = !!ms.jellyPhisycs || !!ms.virusSpikes;
                    var outer = (maxR + 3 + width * 0.5) * px;
                    if (!fill || !stroke || !(width > 0 && width <= 40) ||
                        !Number.isFinite(outer) || outer > 512 || width * px < 1 ||
                        poly && (ms.virusGlow || ms.showCellShadows)) return null;
                    if (ms.showCellShadows) {
                        if (outer > 128) return null;
                        if (!shadow) shadow = this._lmPixiRemovedShadowSpec(px);
                        if (!shadow) return null;
                        needShadow = true;
                    }
                    /* Mass is still produced by Cell.setDrawing/Scale/setMass/drawMass
                     * at its original point in paint. A local existing label canvas
                     * may use the established native mark atlas. New label canvases,
                     * huge fonts and shadowed labels keep their existing route. */
                    if (ms.showMass && maxR > 40) {
                        var mc = a.massCanvas, labelScale = typeof ogario !== 'undefined' && ogario.viewScale;
                        var fontPx = a.virMassSize * labelScale * ds.virMassScale * (window.LM_DPR || 1);
                        if (ms.virusGlow || ms.showCellShadows || maxR > 256 ||
                            !mc || !mc.txtCanvas || !(mc.txtCanvas.width > 0 && mc.txtCanvas.height > 0) ||
                            typeof a.drawMass !== 'function' ||
                            !(fontPx > 0 && fontPx <= 256) || mc.txtCanvas.width > 1024 || mc.txtCanvas.height > 1024 ||
                            !this._lmMkClean(mc.txtCanvas) ||
                            ++virusLabels > 32) return null;
                    }
                    if (ms.virusSpikes && (typeof a.lmVirusSpikePath !== 'function' ||
                        !(ds.virusSpikesRatio >= 0.03 && ds.virusSpikesRatio <= 0.8) ||
                        !(ds.virusSpikesSize >= 1 && ds.virusSpikesSize <= 60) || maxR > 256)) return null;
                    /* Very small or inverted star paths may self-intersect. Do not send
                     * them through a polygon tessellator whose fill rule may differ. */
                    if (poly && Math.min(a.size, a.startSize == null ? a.size : a.startSize,
                        a.targetSize == null ? a.size : a.targetSize) < Math.max(12, ms.virusSpikes ? ds.virusSpikesSize + 4 : 12)) return null;
                    if (poly) {
                        /* The stroke filter may need a miter-limit margin. Bound total
                         * physical pixels of all additional polygon intermediates. */
                        var span = 2 * (maxR + 3 + width * 5) * px + 4 * pw / cw;
                        polygonPixels += Math.min(pw, span) * Math.min(P.canvas.height || cw, span);
                        if (!Number.isFinite(polygonPixels) || polygonPixels > 4 * 1024 * 1024) return null;
                    }
                    var glow = null;
                    if (ms.virusGlow) {
                        var gb = +ds.virusGlowSize, gc = this._lmPixiRgba(ds.virusGlowColor);
                        if (!gc || !(gb >= 0 && gb <= 20) || outer > 128) return null;
                        glow = { color: gc, blur: gb, ox: ms.showCellShadows ? shadow.ox : 0, oy: ms.showCellShadows ? shadow.oy : 0, px: px };
                    }
                    if (n >= 64) return null;
                    var v = req[n] || (req[n] = {});
                    v.index = i; v.virus = true; v.polyFill = !!ms.jellyPhisycs; v.polyStroke = poly;
                    v.glow = glow; n++;
                    continue;
                }
                var tiny = maxR <= 38 && !a.targetNick && a.nick === '' && !a.isPlayerCell;
                /* The own-player glow is applied after the body. Preserve the authoritative
                 * ownership check (removed unit copies are not live owners). */
                var mbGlow = null;
                if (!tiny && ms.multiBoxShadow) {
                    if (typeof lmMbShadowColor !== 'function') return null;
                    var glowColor = lmMbShadowColor(a);
                    if (glowColor) {
                        mbGlow = this._lmPixiRgba(glowColor);
                        if (!mbGlow) return null;
                        if (!mbGlow[3]) mbGlow = null;
                    }
                }
                var mark = false;
                if (!tiny && ms.teammatesInd && !a.isPlayerCell && a.targetNick && window.teammatenicks &&
                    (window._lmTeammateNickSet ? window._lmTeammateNickSet.has(a.targetNick) :
                        window.teammatenicks.includes(a.targetNick))) {
                    if (typeof this._lmTeammatesIndImage !== 'function') return null;
                    marker = this._lmTeammatesIndImage();
                    /* No indicator yet: the existing painter does nothing. An incomplete
                     * selected image must keep its normal fallback until it is ready. */
                    if (!marker && this.indicator &&
                        (ds.indicators === 'normal' || ds.indicators === 'heart' || ds.indicators === 'smile')) return null;
                    mark = !!marker;
                }
                var band = this._lmPaintOppColor(a);
                if (band && !this._lmPixiRgba(band)) return null;
                var foodExtra = a.isFood ? ds.foodSize : 0;
                if (!Number.isFinite(foodExtra) || foodExtra < 0) return null;
                var physical = (maxR + foodExtra) * px;
                var outerPhysical = physical + ((ms.cellContours || band) ? 10 * px : 0);
                if (!Number.isFinite(outerPhysical) || outerPhysical > 8192) return null;
                /* At a subpixel stroke width or a very small radius the analytical
                 * annulus is not the same raster as Canvas2D. Keep the legacy route. */
                if (ms.cellContours && (20 * px < 1 || outerPhysical > 512)) return null;
                var withShadow = !!ms.showCellShadows && !a.isFood && !a.isEjected;
                if (withShadow) {
                    if (outerPhysical > 128) return null;
                    if (!shadow) {
                        shadow = this._lmPixiRemovedShadowSpec(px);
                        if (!shadow) return null;
                    }
                    needShadow = true;
                }
                var ov = typeof lmBodyColorOverride === 'function' ? lmBodyColorOverride(a) : '';
                var col = ov || this._lmPaintBodyColor(a);
                var rgba = typeof col === 'string' && this._lmPixiRgba(col);
                if (!rgba || !(rgba[3] > 0) || (!ov && typeof lmColorInt === 'function' && lmColorInt(col) < 0)) return null;
                var wantsSkin = skins && !tiny && !a.isEjected;
                var special = skins && !tiny && ms.customSkins && typeof SpecialEffectPlayers !== 'undefined' &&
                    typeof SpecialEffectPlayers[a.targetNick] === 'string' && !!SpecialEffectPlayers[a.targetNick];
                if (special && (typeof a.drawSpecialSkin !== 'function' || physical > 512)) return null;
                if (wantsSkin && (lm.gameMode === ':teams' || typeof a.lmPaintNormalSkinKey !== 'function')) return null;
                if (wantsSkin || special || mark || (!ms.cellContours && physical > 128)) {
                    /* Bound additional sprite/texture preparation per frame. A dense mass-eat
                     * frame remains on the existing path rather than allocating unbounded resources. */
                    if (n >= 64) return null;
                    var r = req[n] || (req[n] = {});
                    r.index = i; r.virus = false; r.physical = physical; r.color = ov ? col : col.trim(); r.skin = wantsSkin; r.special = special; r.pictureGlow = mbGlow; r.radius = maxR + foodExtra; r.mark = mark; r.large = !ms.cellContours && physical > 128; n++;
                }
            }
            if (!n) {
                c._removedShadow = needShadow ? shadow : null;
                return c;
            }
            var Ly = c.L, app = window.application;
            if (!Ly || typeof this._lmPixiFxSprite !== 'function') return null;
            if (virusLabels) {
                try { if (!this._lmPixiTextBeginOnce || !this._lmPixiTextBeginOnce()) return null; }
                catch (labelErr) { return null; }
            }
            var looks = c._removedLooks || (c._removedLooks = new Map()), before = Ly.spriteN, beforeGraphic = Ly.virusGraphicN || 0, ok = false;
            try {
                for (var j = 0; j < n; j++) {
                    var q = req[j], cell = list[q.index], look = { key: null, node: null, fallback: false, bodySprite: null, skinSprite: null, skinPrepared: q.skin, badge: null, badgeSprite: null, mark: null, markSprite: null };
                    if (q.virus) {
                        look.virus = true; look.skinPrepared = false; look.glow = q.glow;
                        if (q.polyFill) {
                            look.virusFill = this._lmPixiRemovedGraphic(Ly);
                            if (!look.virusFill) return null;
                        }
                        if (q.polyStroke) {
                            look.virusStroke = this._lmPixiRemovedGraphic(Ly, true);
                            if (!look.virusStroke) return null;
                        }
                        looks.set(cell, look);
                        continue;
                    }
                    var pictureGlow = q.pictureGlow;
                    if (pictureGlow && !specialBudget) specialBudget = { n: 0, pixels: polygonPixels };
                    if (q.skin) {
                        if (!app || typeof lmWorldSkinKey !== 'function') return null;
                        var normal = cell.lmPaintNormalSkinKey();
                        look.key = lmWorldSkinKey(cell, normal);
                        look.fallback = look.key !== normal;
                        look.node = look.key ? app.getCachedSkin(app.customSkinsCache, look.key) : null;
                        if (!look.node && look.key && ms.videoSkins && /\.(mp4|webm|ogv)(?:[?#]|$)/i.test(look.key)) {
                            var video = window.videoSkinPlayer && window.videoSkinPlayer[look.key];
                            var frame = this._lmPixiRemovedVideoFrame(look.key, video);
                            if (!frame || q.physical > 512 || video.videoWidth > 1024 || video.videoHeight > 1024) return null;
                            look.video = video;
                            look.videoSprite = this._lmPixiRemovedReserve(Ly, video, frame);
                            if (!look.videoSprite) return null;
                            look.videoMask = this._lmPixiRemovedGraphic(Ly, false);
                            if (!look.videoMask) return null;
                            if (pictureGlow) {
                                var aspect = video.videoWidth / video.videoHeight;
                                var sx = ms.videoDestorted ? Math.max(1, aspect) : 1;
                                var sy = ms.videoDestorted ? Math.max(1, 1 / aspect) : 1;
                                look.videoGlow = this._lmPixiRemovedGlowReserve(Ly, video, q.radius * 2 * sx, q.radius * 2 * sy,
                                    pictureGlow, specialBudget, px, frame);
                                if (!look.videoGlow) return null;
                            }
                        }
                        if (look.node) {
                            /* Cached circular images keep their existing sprite. Raw sources
                             * use a reserved stencil mask; live video has its own lifecycle. */
                            var img = look.node, iw = img.naturalWidth || img.width || 0,
                                ih = img.naturalHeight || img.height || 0;
                            if (img._failed || img.readyState !== undefined ||
                                !(iw > 0 && ih > 0 && iw <= 1024 && ih <= 1024) ||
                                (img._lmCircle && (!(img.width > 0) || img.width !== img.height)) ||
                                !this._lmMkClean(img)) return null;
                            if (!img._lmCircle && q.physical > 512) return null;
                            var revision = img._lmCircle ? undefined : this._lmPixiRemovedRawRevision(img);
                            look.skinSprite = this._lmPixiRemovedReserve(Ly, img, revision);
                            if (!look.skinSprite) return null;
                            if (pictureGlow) {
                                look.skinGlow = this._lmPixiRemovedGlowReserve(Ly, img, q.radius * 2, q.radius * 2, pictureGlow, specialBudget, px, revision);
                                if (!look.skinGlow) return null;
                            }
                            if (!img._lmCircle) {
                                look.skinMask = this._lmPixiRemovedGraphic(Ly, false);
                                if (!look.skinMask) return null;
                            }
                            /* Same badge lookup as Cell.paint, which runs only with a
                             * visible skin. Retain the result even when a load is pending. */
                            if (ms.FBTracking) {
                                if (typeof cell.lmFbBadge !== 'function') return null;
                                look.badge = cell.lmFbBadge();
                                if (look.badge) {
                                    if (!this._lmMkClean(look.badge)) return null;
                                    look.badgeSprite = this._lmPixiRemovedReserve(Ly, look.badge);
                                    if (!look.badgeSprite) return null;
                                    if (pictureGlow) {
                                        look.badgeGlow = this._lmPixiRemovedGlowReserve(Ly, look.badge, q.radius, q.radius, pictureGlow, specialBudget, px);
                                        if (!look.badgeGlow) return null;
                                    }
                                }
                            }
                        }
                    }
                    if (q.special) {
                        if (!specialBudget) specialBudget = { n: 0, pixels: polygonPixels };
                        look.special = this._lmPixiRemovedSpecial(Ly, cell, q.radius, px, specialBudget, pictureGlow);
                        if (!look.special) return null;
                    }
                    if (q.mark) {
                        look.mark = marker;
                        if (!marker || !this._lmMkClean(marker)) return null;
                        look.markSprite = this._lmPixiRemovedReserve(Ly, marker);
                        if (!look.markSprite) return null;
                        if (pictureGlow) {
                            look.markGlow = this._lmPixiRemovedGlowReserve(Ly, marker, marker.naturalWidth || marker.width,
                                marker.naturalHeight || marker.height, pictureGlow, specialBudget, px);
                            if (!look.markGlow) return null;
                        }
                    }
                    if (q.large) {
                        /* Reuse the actual 256px Canvas2D disc for magnification, including its
                         * rasterised edge, rather than approximating it with a hard GPU circle. */
                        if (!this.cellsColored[q.color]) this.preDrawCellsColors(q.color);
                        var body = this.cellsColored[q.color];
                        if (!body || !this._lmMkClean(body)) return null;
                        look.bodySprite = this._lmPixiRemovedReserve(Ly, body);
                        if (!look.bodySprite) return null;
                    }
                    looks.set(cell, look);
                }
                c._removedShadow = needShadow ? shadow : null;
                ok = true;
                return c;
            } catch (e) {
                return null;
            } finally {
                if (!ok) {
                    looks.clear();
                    Ly.spriteN = before;
                    Ly.virusGraphicN = beforeGraphic;
                    c._removedShadow = null;
                }
            }
        },
        /* PX-35: 64px-rounded physical bounds (returns false cleanly when completely offscreen) */
        _lmGhostMaskRect(discs, n, blur, out) {
            var P = this._lmPixi;
            var W = P && P.canvas && P.canvas.width ? P.canvas.width : this.canvasWidth;
            var H = P && P.canvas && P.canvas.height ? P.canvas.height : this.canvasHeight;
            var cw = this.canvasWidth || W, ch = this.canvasHeight || H, s = this.scale || 1;
            if (!(W > 0 && H > 0 && cw > 0 && ch > 0 && s > 0 && n > 0)) return false;
            var dx = W / cw, dy = H / ch, px = s * dx, py = s * dy;
            var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (var i = 0; i < n; i++) {
                var c = discs[i] && discs[i].circ;
                if (!c) return false;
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
        _lmGhostMaskEnsure(P) {
            if (P.ghostMask) return P.ghostMask;
            var X = window.PIXI;
            if (!X || !P.fxQuad || !P.fxProg || !P.fxProg.disc) return null;
            var hProg = null, fProg = null, maskB = null, hGeom = null, fGeom = null, hMesh = null, fMesh = null, maskContainer = null, hContainer = null;
            try {
                var Sh = this._lmGlslGhostBlur();
                hProg = new X.GlProgram({ vertex: Sh.hVs, fragment: Sh.hFs, name: 'lm-ghost-hblur' });
                fProg = new X.GlProgram({ vertex: Sh.fVs, fragment: Sh.fFs, name: 'lm-ghost-final' });
                var emptySrc = X.Texture && X.Texture.EMPTY && X.Texture.EMPTY.source;
                var maskU = new X.UniformGroup({
                    u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                    u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                    u_pad: { value: 0, type: 'f32' },
                    u_px: { value: 1, type: 'f32' }
                });
                var hU = new X.UniformGroup({
                    u_inv: { value: new Float32Array(2), type: 'vec2<f32>' },
                    u_sigma: { value: 0, type: 'f32' },
                    u_radius: { value: 0, type: 'i32' }
                });
                var fU = new X.UniformGroup({
                    u_rect: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_viewport: { value: new Float32Array(2), type: 'vec2<f32>' },
                    u_inv: { value: new Float32Array(2), type: 'vec2<f32>' },
                    u_sigma: { value: 0, type: 'f32' },
                    u_radius: { value: 0, type: 'i32' },
                    u_body: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_shadow: { value: new Float32Array(4), type: 'vec4<f32>' }
                });
                maskB = this._lmPixiFxMesh(P, 'disc', false);
                maskB.mesh.visible = true;
                maskB.mesh.shader.resources.lmDisc = maskU;
                maskContainer = new X.Container();
                maskContainer.label = 'lm-ghost-mask-c';
                maskContainer.addChild(maskB.mesh);
                hGeom = new X.Geometry({ attributes: { a_unitPos: { buffer: P.fxQuad, format: 'float32x2' } }, topology: 'triangle-strip' });
                hMesh = new X.Mesh({ geometry: hGeom, shader: new X.Shader({ glProgram: hProg, resources: { lmGhostH: hU, u_mask: emptySrc } }) });
                hMesh.blendMode = 'normal-npm';
                hMesh.state = X.State.for2d();
                hMesh.label = 'lm-ghost-hblur';
                hContainer = new X.Container();
                hContainer.label = 'lm-ghost-h-c';
                hContainer.addChild(hMesh);
                fGeom = new X.Geometry({ attributes: { a_unitPos: { buffer: P.fxQuad, format: 'float32x2' } }, topology: 'triangle-strip' });
                fMesh = new X.Mesh({ geometry: fGeom, shader: new X.Shader({ glProgram: fProg, resources: { lmGhostF: fU, u_mask: emptySrc, u_hblur: emptySrc } }) });
                fMesh.blendMode = 'normal-npm';
                fMesh.state = X.State.for2d();
                fMesh.label = 'lm-ghost-final';
                P.ghostMask = {
                    readyFrame: -1, maskRT: null, hRT: null, fbCanvas: null, rect: new Float64Array(4),
                    maskB: maskB, maskU: maskU, hU: hU, fU: fU, hProg: hProg, fProg: fProg,
                    hMesh: hMesh, fMesh: fMesh, maskContainer: maskContainer, hContainer: hContainer
                };
                return P.ghostMask;
            } catch (e) {
                try { if (maskContainer) maskContainer.destroy({ children: false }); } catch (e1) { }
                try { if (hContainer) hContainer.destroy({ children: false }); } catch (e2) { }
                try { if (maskB) { if (maskB.mesh) maskB.mesh.destroy(); if (maskB.geom) maskB.geom.destroy(false); if (maskB.buf) maskB.buf.destroy(); } } catch (e3) { }
                try { if (hMesh) hMesh.destroy(); else if (hGeom) hGeom.destroy(false); } catch (e4) { }
                try { if (fMesh) fMesh.destroy(); else if (fGeom) fGeom.destroy(false); } catch (e5) { }
                try { if (hProg) hProg.destroy(); } catch (e6) { }
                try { if (fProg) fProg.destroy(); } catch (e7) { }
                return null;
            }
        },
        _lmPixiGhostCan() {
            var P = this._lmPixi;
            if (!P || !P.fxOk || !P.fxProg || P.ink || !this._lmPixiActive()) return false;
            if (!P.ghostMask && window.PIXI && P.fxQuad && !this._lmGhostMaskEnsure(P)) return false;
            return true;
        },
        _lmPixiGhostRaster(Ly, rect, discs, n, fillStyle, shadowColor, a, blur) {
            var P = this._lmPixi, W = P.canvas && P.canvas.width ? P.canvas.width : this.canvasWidth;
            var H = P.canvas && P.canvas.height ? P.canvas.height : this.canvasHeight;
            var cw = this.canvasWidth || W, ch = this.canvasHeight || H, s = this.scale || 1;
            var w = rect[2], h = rect[3];
            if (!(w > 0 && h > 0 && w <= 4096 && h <= 4096 && w * h <= 16777216 && W > 0 && H > 0 && cw > 0 && ch > 0 && s > 0)) return false;
            var G = P.ghostMask || (P.ghostMask = { fbCanvas: null, readyFrame: -1 });
            var cv = G.fbCanvas || (G.fbCanvas = document.createElement('canvas'));
            if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
            var ctx = cv._lmCtx || (cv._lmCtx = cv.getContext('2d'));
            if (!ctx) return false;
            var dx = W / cw, dy = H / ch, px = s * dx, py = s * dy;
            ctx.save();
            try {
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.clearRect(0, 0, w, h);
                ctx.setTransform(px, 0, 0, py, W * 0.5 - this.camX * px - rect[0], H * 0.5 - this.camY * py - rect[1]);
                ctx.beginPath();
                for (var i = 0; i < n; i++) {
                    var c = discs[i].circ;
                    ctx.moveTo(c[0] + c[2], c[1]);
                    ctx.arc(c[0], c[1], c[2], 0, Math.PI * 2, false);
                }
                ctx.globalAlpha = a;
                ctx.fillStyle = fillStyle;
                ctx.shadowColor = shadowColor;
                ctx.shadowBlur = blur;
                ctx.shadowOffsetX = 0;
                ctx.shadowOffsetY = 0;
                ctx.fill();
            } finally {
                ctx.restore();
            }
            cv._lmDrawn = (cv._lmDrawn || 0) + 1;
            var sp = this._lmPixiFxSprite(Ly, cv, false);
            if (!sp) return false;
            sp.x = rect[0] / dx;
            sp.y = rect[1] / dy;
            sp.width = w / dx;
            sp.height = h / dy;
            sp.alpha = 1;
            this._lmPxAdd(Ly.c, sp);
            return true;
        },
        _lmPixiGhostMaskQueue(Ly, discs, n, c, sh, a, blur, fillStyle, shadowColor) {
            var P = this._lmPixi, X = window.PIXI;
            if (!P || !P.canvas) return false;
            var G = this._lmGhostMaskEnsure(P);
            var rect = (G && G.rect) || (this._lmGhostRectTmp || (this._lmGhostRectTmp = new Float64Array(4)));
            if (!this._lmGhostMaskRect(discs, n, blur, rect)) return true;
            var x0 = rect[0], y0 = rect[1], w = rect[2], h = rect[3];
            var maxTex = (P.gl && P.gl.getParameter && P.gl.getParameter(P.gl.MAX_TEXTURE_SIZE)) || 4096;
            if (!G || !X || blur > 40 || w > maxTex || h > maxTex || 8 * w * h > 67108864) {
                return this._lmPixiGhostRaster(Ly, rect, discs, n, fillStyle, shadowColor, a, blur);
            }
            if (!G.maskRT || !G.hRT || G.maskRT.destroyed || G.hRT.destroyed ||
                G.maskRT.source.pixelWidth !== w || G.maskRT.source.pixelHeight !== h) {
                var oldM = G.maskRT, oldH = G.hRT, newM = null, newH = null;
                try {
                    newM = X.RenderTexture.create({ width: w, height: h, resolution: 1 });
                    newH = X.RenderTexture.create({ width: w, height: h, resolution: 1 });
                    if (newM.source && newM.source.style) {
                        newM.source.style.scaleMode = 'linear';
                        newM.source.style.addressMode = 'clamp-to-edge';
                    }
                    if (newH.source && newH.source.style) {
                        newH.source.style.scaleMode = 'linear';
                        newH.source.style.addressMode = 'clamp-to-edge';
                    }
                    G.hMesh.shader.resources.u_mask = newM.source;
                    G.fMesh.shader.resources.u_mask = newM.source;
                    G.fMesh.shader.resources.u_hblur = newH.source;
                    G.maskRT = newM;
                    G.hRT = newH;
                } catch (e) {
                    try { if (newM && !newM.destroyed) newM.destroy(true); } catch (e1) { }
                    try { if (newH && !newH.destroyed) newH.destroy(true); } catch (e2) { }
                    return this._lmPixiGhostRaster(Ly, rect, discs, n, fillStyle, shadowColor, a, blur);
                }
                try { if (oldM && !oldM.destroyed) oldM.destroy(true); } catch (e3) { }
                try { if (oldH && !oldH.destroyed) oldH.destroy(true); } catch (e4) { }
            }
            var W = P.canvas.width, H = P.canvas.height;
            var cw = this.canvasWidth || W, ch = this.canvasHeight || H, dx = W / cw, dy = H / ch, s = this.scale || 1;
            var v = G.maskU.uniforms;
            v.u_viewCenter[0] = this.camX + ((x0 + w * 0.5) / dx - cw * 0.5) / s;
            v.u_viewCenter[1] = this.camY + ((y0 + h * 0.5) / dy - ch * 0.5) / s;
            v.u_viewScale[0] = 2 * s * dx / w;
            v.u_viewScale[1] = 2 * s * dy / h;
            v.u_px = s * dx;
            v.u_pad = 1 / v.u_px;
            G.maskU.update();
            G.maskB.mesh.shader.resources.lmDisc = G.maskU;
            var B = G.maskB, need = n * 7;
            if (B.data.length < need) B.data = new Float32Array(Math.max(need, B.data.length * 2));
            for (var i = 0; i < n; i++) {
                var p = discs[i].circ, o = i * 7, d = B.data;
                d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2];
                d[o + 3] = d[o + 4] = d[o + 5] = d[o + 6] = 1;
            }
            B.n = n;
            if (B.buf.data !== B.data) B.buf.data = B.data;
            else B.buf.update(need * 4);
            B.geom.instanceCount = n;
            var sigma = blur * 0.5, rad = blur > 0 ? Math.min(80, Math.ceil(4 * sigma)) : 0;
            var hu = G.hU.uniforms;
            hu.u_inv[0] = 1 / w; hu.u_inv[1] = 1 / h;
            hu.u_sigma = sigma; hu.u_radius = rad;
            G.hU.update();
            var fu = G.fU.uniforms;
            fu.u_rect[0] = x0; fu.u_rect[1] = y0; fu.u_rect[2] = w; fu.u_rect[3] = h;
            fu.u_viewport[0] = W; fu.u_viewport[1] = H;
            fu.u_inv[0] = 1 / w; fu.u_inv[1] = 1 / h;
            fu.u_sigma = sigma; fu.u_radius = rad;
            var ba = c[3] * a;
            fu.u_body[0] = c[0]; fu.u_body[1] = c[1]; fu.u_body[2] = c[2]; fu.u_body[3] = ba;
            fu.u_shadow[0] = sh[0]; fu.u_shadow[1] = sh[1]; fu.u_shadow[2] = sh[2]; fu.u_shadow[3] = sh[3] * ba;
            G.fU.update();
            G.readyFrame = P.frameN;
            this._lmPxAdd(Ly.c, G.fMesh);
            return true;
        },
        _lmPixiGhostMaskPresent(P) {
            var G = P.ghostMask;
            if (!G || G.readyFrame !== P.frameN) return;
            P.renderer.render({ container: G.maskContainer, target: G.maskRT, clear: true, clearColor: [0, 0, 0, 0] });
            P.renderer.render({ container: G.hContainer, target: G.hRT, clear: true, clearColor: [0, 0, 0, 0] });
        },
        /* the batches being filled are closed (before the cell pass, before presenting) */
        _lmPixiFxClose() {
            var P = this._lmPixi;
            if (!P || !P.fx) return;
            if (P.textOwner && typeof P.textOwner._close === 'function') {
                P.textOwner._close();
            }
            for (var i = 0; i < P.fx.length; i++) {
                if (P.fx[i].open) {
                    P.fx[i].ctx._close();
                    P.fx[i].open = false;
                }
            }
            P.textTo = null;
            P.textOwner = null;
        },
        /* frame start: every layer empty */
        _lmPixiFxFrame(P) {
            if (P.ghostMask) P.ghostMask.readyFrame = -1;
            /* the zoom stands still (under 0.1 % since the last frame): text at its exact size */
            var zs = this.scale || 1;
            P.zoomStill = !(P.zoomS > 0) || Math.abs(zs - P.zoomS) <= zs * 1e-3;
            P.zoomS = zs;
            var frame = P.frameN || 0;
            var sweep = frame - (P.fxTrimAt || 0) >= 60;
            if (sweep) P.fxTrimAt = frame;
            for (var i = 0; i < P.fx.length; i++) {
                var Ly = P.fx[i];
                /* Clear last frame's mask relationship before either pooled object is
                 * reused as an ordinary sprite or a virus polygon. */
                if (Ly.removedMasked) {
                    for (var m = 0; m < Ly.removedMasked.length; m++) {
                        var masked = Ly.removedMasked[m];
                        if (!masked.destroyed) masked.mask = null;
                    }
                    Ly.removedMasked.length = 0;
                }
                if (Ly.removedFiltered) {
                    for (var f = 0; f < Ly.removedFiltered.length; f++) {
                        var filtered = Ly.removedFiltered[f];
                        if (!filtered.destroyed) filtered.filters = null;
                    }
                    Ly.removedFiltered.length = 0;
                }
                this._lmPxRestart(P, Ly.c);
                for (var k in Ly.used) {
                    for (var kind in Ly.pools) {
                        var pool = Ly.pools[kind];
                        for (var j = 0; j < pool.length; j++) if (pool[j]) this._lmPixiFxTrim(pool[j], frame);
                    }
                }
                for (var k in Ly.used) Ly.used[k] = 0;
                Ly.groupN = 0;
                Ly.spriteN = 0;
                Ly.virusGraphicN = 0;
                Ly.tileN = 0;
                Ly.tgt.n = 0;
                Ly.tgt.ownN = 0;
                Ly.open = false;
                Ly.ctx.b = null;
                Ly.ctx.into = null;
                if (Ly.ctx._lmRemovedDone) Ly.ctx._lmRemovedDone();
            }
            P.textTo = null;
            P.textOwner = null;
            P.mbRing.mesh.visible = false;
        },
        /* the stand-in of the layer over the cells in screen space (CSS pixels): its transform maps them
         * to the world units the layer draws in. null when PixiJS does not draw. The caller restores it.
         * (The team pie and the death cinematic stay on overlayCanvas, above the overlay marks, as with
         * WebGL; glbatch.js --pixi draws the cinematic's code through it to check the stand-in.) */
        _lmPixiScreen() {
            var c = this._lmPixiCtxFor(4);
            if (!c) return null;
            var s = this.scale || 1, W = this.canvasWidth || window.innerWidth, H = this.canvasHeight || window.innerHeight;
            c.save();
            c.setTransform(1 / s, 0, 0, 1 / s, this.camX - W / (2 * s), this.camY - H / (2 * s));
            return c;
        },

        /* a picture cut to the circle it fills (drawImage inside a clip to that circle), cached per picture
         * (a new cut when it is drawn again: _lmDrawn, src) */
        _lmPixiDiscImg(img) {
            var sw = img.naturalWidth || img.videoWidth || img.width, sh = img.naturalHeight || img.videoHeight || img.height;
            if (!(sw > 0 && sh > 0)) return null;
            var m = this._lmPxDiscs || (this._lmPxDiscs = new WeakMap()), e = m.get(img), v = img._lmDrawn || 0, u = img.src || '';
            if (e && e.valid && e.v === v && e.u === u && e.w === sw && e.h === sh) return e.c;
            var n = Math.max(1, Math.min(512, Math.max(sw, sh)));
            if (!e) {
                e = { c: document.createElement('canvas'), v: 0, u: '', w: 0, h: 0, valid: false };
                m.set(img, e);
            }
            e.valid = false;
            e.c.width = e.c.height = n;
            var x = e.c.getContext('2d');
            if (!x) return null;
            x.save();
            try {
                x.beginPath();
                x.arc(n / 2, n / 2, n / 2, 0, Math.PI * 2);
                x.clip();
                x.drawImage(img, 0, 0, n, n);
            } catch (er) {
                return null;
            } finally {
                x.restore();
            }
            /* mark cached metadata & atlas version only after drawImage succeeds */
            e.v = v; e.u = u; e.w = sw; e.h = sh;
            e.c._lmDrawn = (e.c._lmDrawn || 0) + 1;
            e.valid = true;
            return e.c;
        },
        /* drawWebGLMultiboxRings with PixiJS: the rings of the GPU cells after the bodies */
        _lmPixiMbRings() {
            var P = this._lmPixi, LM = window.legendmod;
            if (!P || !P.mbRing || !LM || !LM.multiBoxPlayerExists) return;
            var lists = this._lmMbRingLists || (this._lmMbRingLists = [null, null, null]);
            lists[0] = LM.playerCells;
            lists[1] = LM.playerCellsMulti;
            lists[2] = LM._lmMbProxyCells;
            var B = P.mbRing, max = 256;
            if (B.data.length < max * 9) B.data = new Float32Array(max * 9);
            var n = this.buildWebGLMultiboxRingData(lists, B.data, max);
            if (!n) return;
            B.n = n;
            this._lmPixiFxView(P);
            this._lmPixiFxSubmit(B);
            B.mesh.visible = true;
        },
        /* _lmGlRingOne with PixiJS: this cell's ring as one mesh in the label pass order */
        _lmPixiRingOne(cell) {
            var P = this._lmPixi, LM = window.legendmod;
            if (!P || !P.fxOk || !LM || !LM.multiBoxPlayerExists) return;
            var one = this._lmPxRing1 || (this._lmPxRing1 = new Float32Array(9));
            if (!this._lmMbRingPut(cell, one, 0)) return;
            /* one draw per ring from the frame's ring arena (_lmPxArena); its two shaders (view, y
             * flipped view) shared, depth tested LEQUAL without writes as the WebGL ring pass */
            var X = window.PIXI, pool = P.ringOne || (P.ringOne = []), k = P.ringOneN || 0;
            if (!P.ring1Sh) P.ring1Sh = [new X.Shader({ glProgram: P.fxProg.ring, resources: { lmView: P.fxView } }), new X.Shader({ glProgram: P.fxProg.ring, resources: { lmView: P.fxViewF } })];
            var B = pool[k];
            if (!B) {
                var A = this._lmPxArena(P, 'ring1', 9, { a_center: [0, 'float32x2'], a_radius: [8, 'float32'], a_inner: [12, 'float32'], a_color: [16, 'float32x4'], a_z: [32, 'float32'] }, ['a_unitPos', P.fxQuad]);
                var st = X.State.for2d();
                st.depthTest = true;
                st.depthMask = false;
                B = pool[k] = this._lmPxRun(A, P.ring1Sh[0], st);
            }
            P.ringOneN = k + 1;
            /* the labels queued so far are below it */
            if (this._lmTextBatchN) this._lmTextFlush();
            /* ordered mode (P7): the bodies of the run too; in the replay filter the y flipped view */
            this._lmPixiOrdBefore();
            B.shader = P.ring1Sh[this._lmPxFlip ? 1 : 0];
            B.base = this._lmPxArenaPut(B.A, one, 0, 1);
            B.n = 1;
            this._lmPixiFxView(P);
            this._lmPxAdd(P.textPool, B.rc);
        },
        /* drawWebGLBubbleBatchCursor with PixiJS: the same instances (_lmBubblePack) in a bubble
         * mesh over the cells */
        drawPixiBubbles(players, cursorX, cursorY, colorHex, alphaVal) {
            var c = this._lmPixiCtxFor(4);
            if (!c) return false;
            var Ly = c.L;
            c._close();
            var b = c._b('bub', 0);
            c._room(b, Math.min(players.length, 2000));
            b.n = this._lmBubblePack(players, cursorX, cursorY, colorHex, alphaVal, b.data, 2000);
            c._close();
            void Ly;
            return true;
        },
        /* drawWebGLLineBatch with PixiJS: the same instances (_lmLinePack) in a line mesh over the cells */
        drawPixiLines(players, cursorX, cursorY, colorHex, alphaVal, lineWidth) {
            var c = this._lmPixiCtxFor(4);
            if (!c) return false;
            c._close();
            var width = lineWidth == null ? 4 : Number(lineWidth);
            if (!isFinite(width) || width <= 0) width = 4;
            var b = c._b('gline', width * 0.5);
            c._room(b, 200);
            var n = this._lmLinePack(players, cursorX, cursorY, colorHex, alphaVal, b.data, 200);
            if (n < 0) {
                b.n = 0;
                c._close();
                return false;
            }
            b.n = n;
            c._close();
            return true;
        }
    });
    window._lmCore_render_pixi_fx = true;
})();
