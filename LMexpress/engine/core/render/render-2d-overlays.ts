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
        /* [r, g, b, a] 0..1 of a CSS colour (its own alpha too), null: no colour; cached */
        _lmPixiRgba(c: unknown): number[] | null {
            if (typeof c !== 'string') return null;
            var cache = this._lmPxRgbaC || (this._lmPxRgbaC = new Map<string, number[] | null>());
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
                    if (!x) throw Error('Canvas colour context unavailable');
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
        _lmPixiDiscImg(img: LmFxPicture): LmMarkSource | null {
            var sw = img.naturalWidth || img.videoWidth || img.width, sh = img.naturalHeight || img.videoHeight || img.height;
            if (!(sw > 0 && sh > 0)) return null;
            var m = this._lmPxDiscs || (this._lmPxDiscs = new WeakMap<LmFxPicture, LmFxDiscEntry>()), e = m.get(img), v = img._lmDrawn || 0, u = img.currentSrc || img.src || '';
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
        /* a picture drawn into box x0, y0, ww, hh (world units) inside a clip to a polygon (poly: its
         * points in world units, as LP.clip keeps them; the jelly perimeter of a Dying Light virus,
         * lmDlVirusDraw): the picture cut to that polygon on a canvas of the box's physical pixels
         * (one of a pool of 16 a frame, painted again each time), or null */
        _lmPixiPolyImg(img: LmFxPicture, poly: number[], x0: number, y0: number, ww: number, hh: number): LmMarkSource | null {
            var P = this._lmPixi, cw = this.canvasWidth;
            var k = (this.scale || 1) * (P && P.canvas && cw > 0 ? P.canvas.width / cw : 1);
            var rw = Math.ceil(ww * k), rh = Math.ceil(hh * k);
            if (!(rw > 0 && rh > 0) || rw > 2048 || rh > 2048 || poly.length < 6) return null;
            var f = P ? P.frameN || 0 : 0;
            if (this._lmPxPolyF !== f) { this._lmPxPolyF = f; this._lmPxPolyN = 0; }
            var pool = this._lmPxPolys || (this._lmPxPolys = []), i = this._lmPxPolyN || 0;
            if (i >= 16) return null;
            var c = pool[i] || (pool[i] = document.createElement('canvas'));
            this._lmPxPolyN = i + 1;
            c.width = rw;
            c.height = rh;
            var x = c.getContext('2d');
            if (!x) return null;
            x.save();
            try {
                x.beginPath();
                for (var q = 0; q + 1 < poly.length; q += 2) {
                    var px = (poly[q] - x0) * rw / ww, py = (poly[q + 1] - y0) * rh / hh;
                    if (q) x.lineTo(px, py);
                    else x.moveTo(px, py);
                }
                x.closePath();
                x.clip();
                x.drawImage(img, 0, 0, rw, rh);
            } catch (er) {
                return null;
            } finally {
                x.restore();
            }
            (c as LmMarkSource)._lmDrawn = ((c as LmMarkSource)._lmDrawn || 0) + 1;
            return c as LmMarkSource;
        },
        /* Typed text/image and batch-state adapter on the existing cached prototype. */
        _lmPixiInstallAdapters(LP: LmFxAdapterContext): void {
            const R0 = this;
            function lmPxRgba(c: string): number[] | null { return R0._lmPixiRgba(c); }
            /* O2: text larger than the label atlas takes (256 px rasters): a raster of its own drawn as
             * _lmRasterText draws a label (its box, centre and baseline), up to 2048 px (or the GPU's
             * texture size) a side, scaled down uniformly past it; shown as a picture sprite. LRU of 24
             * rasters and 32 MiB, the rasters drawn in this frame kept up to 128 MiB (the 25 sector
             * labels, all drawn in every frame, were made again in every frame past 24). */
            const bigTexts = new Map<string, { cv: HTMLCanvasElement; w: number; h: number; bytes: number; at: number }>();
            let bigTextBytes = 0;
            /* text a raster of its own is made for only if it can be on the canvas: Canvas2D draws the
             * rest off it (all the sector labels are drawn). The circle around the view (any rotation),
             * the text's extent from its anchor (any align / baseline) around it. */
            function lmTextOffView(R: DrawRender, cx: number, cy: number, label: string, font: string, px: number, sw: number, ratio: number): boolean {
                const m = R._textCtx;
                if (!m) return false;
                m.font = font;
                const ext = (m.measureText(label).width + 2 * Math.max(1, Math.ceil(sw || 0)) + px * 1.4) * ratio;
                const s = R.scale || 1, W = R.canvasWidth || window.innerWidth, H = R.canvasHeight || window.innerHeight;
                if (!(ext >= 0 && Number.isFinite(ext) && W > 0 && H > 0 && s > 0 && Number.isFinite(cx) && Number.isFinite(cy))) return false;
                const reach = Math.sqrt(W * W + H * H) / 2 / s + ext, dx = cx - (R.camX || 0), dy = cy - (R.camY || 0);
                return dx * dx + dy * dy > reach * reach;
            }
            function lmBigTextLimit(R: DrawRender): number {
                const P = R._lmPixi, n = P && P.specialMaxTextureSize;
                return Math.min(2048, typeof n === 'number' && n > 0 ? n : 2048);
            }
            function lmBigText(R: DrawRender, key: string, label: string, font: string, px: number, fill: string, sc: string | null, sw: number): { cv: HTMLCanvasElement; w: number; h: number } | null {
                const frame = (R._lmPixi && R._lmPixi.frameN) || 0;
                const hit = bigTexts.get(key);
                if (hit) {
                    hit.at = frame;
                    bigTexts.delete(key);
                    bigTexts.set(key, hit);
                    return hit;
                }
                const m = R._textCtx;
                if (!m || typeof document === 'undefined') return null;
                m.font = font;
                const side = Math.max(1, Math.ceil(sw || 0));
                const w = Math.ceil(m.measureText(label).width + side * 2), h = Math.ceil(px * 1.4);
                if (!(w >= 1 && h >= 1 && Number.isFinite(w) && Number.isFinite(h))) return null;
                const lim = lmBigTextLimit(R), k = Math.min(1, lim / w, lim / h);
                const cv = document.createElement('canvas');
                cv.width = Math.max(1, Math.ceil(w * k));
                cv.height = Math.max(1, Math.ceil(h * k));
                const o = cv.getContext('2d');
                if (!o) return null;
                if (k < 1) o.scale(cv.width / w, cv.height / h);
                o.font = font;
                o.textAlign = 'center';
                o.textBaseline = 'alphabetic';
                const by = h / 2 + R._lmLabelBase(px);
                if (sc && sw > 0) {
                    o.strokeStyle = sc;
                    o.lineWidth = sw;
                    o.lineJoin = 'round';
                    o.miterLimit = 2;
                    o.strokeText(label, w / 2, by);
                }
                o.fillStyle = fill;
                o.fillText(label, w / 2, by);
                const e = { cv: cv, w: w, h: h, bytes: cv.width * cv.height * 4, at: frame };
                bigTextBytes += e.bytes;
                bigTexts.set(key, e);
                while (bigTexts.size > 24 || bigTextBytes > 33554432) {
                    const first = bigTexts.keys().next().value;
                    if (first === undefined || first === key) break;
                    const old = bigTexts.get(first);
                    /* the least recent one drawn in this frame: so are all after it */
                    if (old && old.at === frame && bigTextBytes <= 134217728) break;
                    if (old) bigTextBytes -= old.bytes;
                    bigTexts.delete(first);
                }
                return e;
            }
            /* ---- batches ---- */
            /* the current batch of kind (key: what its uniforms hold), the one before closed */
            function batchFor(this: LmFxAdapterContext, kind: 'text', key: number): LmFxTextBatch;
            function batchFor(this: LmFxAdapterContext, kind: LmPixiFxKind, key: number): LmPixiFxBatch;
            function batchFor(this: LmFxAdapterContext, kind: LmPixiFxKind | 'text', key: number): LmPixiFxBatch | LmFxTextBatch {
                var P0 = this.R && this.R._lmPixi;
                if (P0 && P0.textOwner && P0.textOwner !== this) P0.textOwner._close();
                var b = this.b;
                if (b && b.kind === kind && b.key === key && b.into === this.into) return b;
                this._close();
                if (kind === 'text') {
                    var R = this.R, P = R._lmPixi;
                    if (!P) throw Error('Pixi text batch requires an active renderer');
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
            }
            LP._b = batchFor;
            /* room for n more instances (or vertices) in b */
            LP._room = function (this: LmFxAdapterContext, b: LmPixiFxBatch, n: number): Float32Array {
                var st = R0._lmPxStride[b.kind], need = (b.n + n) * st;
                if (need > b.data.length) {
                    var g = new Float32Array(Math.max(need, b.data.length * 2));
                    g.set(b.data.subarray(0, b.n * st));
                    b.data = g;
                }
                return b.data;
            };
            /* the batch is done: uploaded, counted, put in its place in the layer */
            LP._close = function (this: LmFxAdapterContext): void {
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

            LP.fillText = function (this: LmFxAdapterContext, t: unknown, x: number, y: number): void { this._text(t, x, y, false); };
            LP.strokeText = function (this: LmFxAdapterContext, t: unknown, x: number, y: number): void { this._text(t, x, y, true); };
            /* text: a label atlas entry rastered at the size it has on screen, placed where Canvas2D
             * puts it for this align and baseline. While the zoom stands still: the whole pixel size,
             * its rows on the pixel rows and its baseline on the pixel row Canvas2D rounds it to (as
             * Canvas2D hints and places glyphs: a raster of another size scaled to it has stems
             * rounded at that size, about 3 % more or less ink); while it moves: steps of 1/6 octave
             * (fewer rasters) */
            LP._text = function (this: LmFxAdapterContext, t: unknown, x: number, y: number, stroke: boolean): void {
                if (t == null) return;
                const label = String(t);
                if (!label) return;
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
                var still = R._lmPixi?.zoomStill;
                var want = Math.round(still ? spx : Math.pow(2, Math.round(Math.log2(spx) * 6) / 6));
                /* past the atlas's 256 px: a raster of its own (lmBigText), at most 2048 px high */
                var big = want > 256;
                var rp = Math.max(4, big ? Math.min(want, Math.floor(lmBigTextLimit(R) / 1.4)) : want);
                /* the font at its raster size; world units per raster pixel */
                var rfont = this.font.replace(fm[0], rp + 'px'), ratio = wpx / rp;
                /* premultiplied texels (as Canvas2D keeps them): the edges filtered towards
                 * transparent, not towards black (the straight texels of the cell labels) */
                var fill = stroke ? 'rgba(0,0,0,0)' : style, sc = stroke ? style : null, sw = stroke ? (+this.lineWidth || 1) * k / ratio : 0;
                var key = (window._lmFontRev ? window._lmFontRev + '\u0000' : '') + '\u0002' + t + '|' + rfont + '|' + fill + '|' + (sc || '') + '|' + sw;
                var e: LmTextEntry | null = null, bt: { cv: HTMLCanvasElement; w: number; h: number } | null = null;
                if (!big) {
                    /* O1 (PX-12D): a label the atlas cannot take (the text pass unavailable, no raster,
                     * the atlas full) is not dropped: it is drawn from a raster of its own (lmBigText) */
                    var tb = false;
                    try { tb = typeof R._lmPixiTextBeginOnce !== 'function' || R._lmPixiTextBeginOnce(); } catch (eTb) { tb = false; }
                    e = tb && R._lmTextOk() ? R._lmTextCached(key, null, label, rfont, fill, sc, sw, true) : null;
                    if (e && !e.slot && !e.pxSrc) e = null;
                }
                if (!e) {
                    if (lmTextOffView(R, this._tx(x, y), this._ty(x, y), label, rfont, rp, sw, ratio)) return;
                    bt = lmBigText(R, key, label, rfont, rp, fill, sc, sw);
                    if (!bt) return this._miss(big ? 'text raster' : 'text atlas full');
                }
                var eh = bt ? bt.h : e ? e.h : 0;
                /* the raster's alphabetic baseline is lb below its middle (_lmRasterText draws the
                 * labels where Cell.draw's Canvas2D has them) */
                var off = R._lmPixiTextOff(label, rfont, this.textAlign, this.textBaseline);
                if (!off) return this._miss('text metrics');
                var lb = R._lmLabelBase(rp);
                var wx = this._tx(x, y) + off[0] * ratio, wy = this._ty(x, y) + (off[1] - lb) * ratio;
                /* device pixels per raster pixel */
                var q = spx / rp;
                if (still && Math.abs(q - 1) < 0.03 && eh === Math.ceil(rp * 1.4)) {
                    /* the baseline row: Canvas2D's (the alphabetic baseline of this one, from the
                     * metrics of this font size transformed, rounded), the raster's (lb below its
                     * middle at h / 2) on it */
                    var H = R.canvasHeight || window.innerHeight, cy = R.camY;
                    var offU = R._lmPixiTextOff(label, this.font, this.textAlign, this.textBaseline);
                    if (!offU) return this._miss('text metrics');
                    var yb = Math.round(((this._ty(x, y) - cy) * s + H / 2) * dpr + offU[1] * k * s * dpr), rb = Math.round(eh / 2 + lb);
                    wy = cy + ((yb + (eh / 2 - rb) * q) / dpr - H / 2) / s;
                }
                if (!(Number.isFinite(wx) && Number.isFinite(wy) && Number.isFinite(ratio) && ratio > 0)) return this._miss('text geometry');
                var ga = this.globalAlpha;
                if (e) {
                    if (this.b && this.b.kind === 'text' && this.tAlpha !== ga) this._close();
                    this._b('text', 0);
                    this.tAlpha = ga;
                    if (R._lmTextQuadAt(e, wx, wy, e.w * 0.5 * ratio, e.h * 0.5 * ratio, 0, 0, -1)) return;
                    /* (its own texture refused: the label's raster of its own, the same box) */
                    bt = lmBigText(R, key, label, rfont, rp, fill, sc, sw);
                    if (!bt || bt.h !== e.h) return this._miss('text own');
                }
                if (!bt) return;
                /* the same box as the atlas quad: centred on wx, wy (the canvas may be smaller) */
                this._big(bt.cv, wx - bt.w * 0.5 * ratio, wy - bt.h * 0.5 * ratio, bt.w * ratio, bt.h * ratio, ga);
            };
            /* drawImage(img, x, y[, w, h]): a mark quad of the label atlas; a big picture a sprite */
            LP.drawImage = function (this: LmFxAdapterContext, img: LmFxPicture | null | undefined, x: number, y: number, w?: number, h?: number): void {
                if (!img) return;
                if (arguments.length > 5) return this._miss('drawImage 9');
                if (!this._axis()) return this._miss('rotated image');
                var sw = img.naturalWidth || img.videoWidth || img.width, sh = img.naturalHeight || img.videoHeight || img.height;
                if (!(sw > 0 && sh > 0)) return;
                if (arguments.length < 5) { w = sw; h = sh; }
                var ga = this.globalAlpha;
                if (!(ga > 0) || !(w !== 0 && h !== 0)) return;
                var R = this.R, x0 = this._tx(x, y), y0 = this._ty(x, y), ww = Number(w) * this.m[0], hh = Number(h) * this.m[3];
                if (ww < 0) { x0 += ww; ww = -ww; }
                if (hh < 0) { y0 += hh; hh = -hh; }
                if (!R._lmMkClean(img)) {
                    /* (a picture WebGL may not read: counted as not drawn) */
                    return this._miss('tainted image');
                }
                /* clipped to a circle it fills: the picture cut to that circle; to a polygon (_clip of
                 * its points): the picture cut to it on a canvas of its own (_lmPixiPolyImg) */
                if (this._clip) {
                    var cc = this._clip, tol = 0.01 * cc[2] + 1e-6;
                    if (cc.length !== 3) img = R._lmPixiPolyImg(img, cc, x0, y0, ww, hh);
                    else if (Math.abs(x0 - (cc[0] - cc[2])) > tol || Math.abs(y0 - (cc[1] - cc[2])) > tol || Math.abs(ww - 2 * cc[2]) > 2 * tol || Math.abs(hh - 2 * cc[2]) > 2 * tol) return this._miss('clipped image');
                    else img = R._lmPixiDiscImg(img);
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
                if (!R._lmGlMarkQuad(img as LmMarkSource, x0, y0, ww, hh, 0, ga)) return this._big(img, x0, y0, ww, hh, ga);
            };
            /* a picture too big for the atlas (a background): a sprite of its own texture */
            LP._big = function (this: LmFxAdapterContext, img: LmFxPicture, x: number, y: number, w: number, h: number, a: number): void {
                this._close();
                var sp = this.R._lmPixiFxSprite(this.L, img, false);
                if (!sp) return this._miss('picture');
                this._placeSprite(sp, x, y, w, h, a);
            };
            /* Shared by ordinary pictures and resources reserved before the removed pass. */
            LP._placeSprite = function (this: LmFxAdapterContext, sp: LmFxSprite, x: number, y: number, w: number, h: number, a: number): void {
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
            LP._pattern = function (this: LmFxAdapterContext, pat: LmFxPattern, x: number, y: number, w: number, h: number): void {
                if (!this._axis() || this.m[0] <= 0 || this.m[3] <= 0) return this._miss('pattern transform');
                if (this.globalCompositeOperation !== 'source-over' || (this.filter && this.filter !== 'none')) return this._miss('composite');
                if (this._clip) return this._miss('clipped pattern');
                if (!pat || !pat.img) return this._miss('pattern');
                /* PX-53: only 'repeat' is laid as tiles; the source and the bounds are checked before
                 * anything is sent, and a negative width or height moves the rectangle, not the
                 * pattern origin (user space 0, 0), as Canvas2D does */
                if (pat.rep && pat.rep !== 'repeat') return this._miss('pattern repeat');
                if (!(this.globalAlpha > 0) || w === 0 || h === 0) return;
                if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h))) return this._miss('pattern bounds');
                if (!this.R._lmMkClean(pat.img)) return this._miss('tainted pattern');
                if (w < 0) { x += w; w = -w; }
                if (h < 0) { y += h; h = -h; }
                this._close();
                var ts = this.R._lmPixiFxSprite(this.L, pat.img, true);
                if (!ts || !ts.tileScale || !ts.tilePosition) return this._miss('pattern');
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
        },

        /* B21: typed FX context constructor, shader/layer builder and frame lifecycle. */
        _lmPixiCtxClass(): LmFxContextCtor {
            if (this._lmPxCtxC) return this._lmPxCtxC;
            const R0 = this;

            function LmPxCtx(this: LmFxRuntimeContext, R: DrawRender, k: number): void {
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
                this.L = null as unknown as LmFxRuntimeLayer;
            }
            const LP = LmPxCtx.prototype as LmFxRuntimeContext;
            R0._lmPixiInstallPath(LP);
            R0._lmPixiInstallDraw(LP);
            R0._lmPixiInstallAdapters(LP);
            if (typeof R0._lmPixiInstallGhost === 'function') R0._lmPixiInstallGhost(LP);
            return (this._lmPxCtxC = LmPxCtx as unknown as LmFxContextCtor);
        },

        _lmPixiFxBuild(P: LmPixiInitState | LmFxBuildState): void {
            const B = P as LmFxBuildState;
            const X = window.PIXI as unknown as LmFxBuildApi;
            B.fxQuad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            const L = this._lmGlslLine(), Rg = this._lmGlslMbRing(), F = this._lmGlslFood(), Sd = this._lmGlslSoftDisc(),
                T = this._lmGlslElMap(), Bb = this._lmGlslBubble(), An = this._lmGlslWaveAnnulus(), Dn = this._lmGlslDangerRect(),
                Bg = this._lmGlslBorderShadow(), Bs = this._lmGlslBorderStrip();
            B.fxProg = {
                line: new X.GlProgram({ vertex: L.vs, fragment: this._lmPixiCanvasLine(L.fs), name: 'lm-fx-line' }),
                gline: new X.GlProgram({ vertex: L.vs, fragment: L.fs, name: 'lm-fx-gline' }),
                ring: new X.GlProgram({ vertex: Rg.vs, fragment: Rg.fs, name: 'lm-fx-ring' }),
                disc: new X.GlProgram({ vertex: F.vs, fragment: F.fs, name: 'lm-fx-disc' }),
                sdisc: new X.GlProgram({ vertex: Sd.vs, fragment: Sd.fs, name: 'lm-fx-sdisc' }),
                tri: new X.GlProgram({ vertex: T.vs, fragment: T.fs, name: 'lm-fx-tri' }),
                bub: new X.GlProgram({ vertex: Bb.vs, fragment: Bb.fs, name: 'lm-fx-bubble' }),
                ann: new X.GlProgram({ vertex: An.vs, fragment: An.fs, name: 'lm-fx-ann' }),
                danger: new X.GlProgram({ vertex: Dn.vs, fragment: Dn.fs, name: 'lm-fx-danger' }),
                bglow: new X.GlProgram({ vertex: Bg.vs, fragment: Bg.fs, name: 'lm-fx-bglow' }),
                bstrip: new X.GlProgram({ vertex: Bs.vs, fragment: Bs.fs, name: 'lm-fx-bstrip' })
            };
            B.fxView = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            B.fxDisc = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_pad: { value: 0, type: 'f32' },
                u_px: { value: 1, type: 'f32' }
            });
            /* the same, y flipped: in a group PixiJS draws into a texture that is y up, and the LM
             * programs do not use its projection (_lmPixiFxGroup) */
            B.fxViewF = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            B.fxDiscF = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_pad: { value: 0, type: 'f32' },
                u_px: { value: 1, type: 'f32' }
            });
            B.fxViewAt = -1;
            B.fxMiss = 0;
            const Ctor = this._lmPixiCtxClass();
            const layerNames: readonly LmFxLayerName[] = ['bg', 'map', 'help', 'under', 'over'];
            B.fx = layerNames.map((name, k): LmFxRuntimeLayer => {
                const c = new X.Container();
                c.label = 'lm-fx-' + name;
                B.layers[name].addChild(c);
                const Ly: LmFxRuntimeLayer = {
                    name,
                    c,
                    pools: {},
                    used: {},
                    groups: [],
                    groupN: 0,
                    sprites: [],
                    spriteN: 0,
                    tiles: [],
                    tileN: 0,
                    tgt: { into: c as unknown as LmPixiWorldContainer, depth: false, segs: [], n: 0 },
                    textB: null,
                    ctx: null as unknown as LmFxRuntimeContext,
                    frame: -1,
                    open: false
                };
                Ly.ctx = new Ctor(this, k);
                Ly.ctx.L = Ly;
                Ly.ctx.canvas = this.canvas;
                return Ly;
            });
            /* the multibox rings of the GPU cells, after the bodies with LEQUAL (as drawWebGLMultiboxRings) */
            const ring = this._lmPixiFxMesh(B as unknown as LmPixiFxBatchState, 'ring', true);
            B.mbRing = ring;
            const cl = B.layers.cells;
            /* (before the RenderContainer that sets LESS again) */
            cl.addChildAt(ring.mesh as unknown as LmPixiWorldNode, cl.children.length - 1);
            B.parts.push(ring.mesh as unknown as LmPixiWorldNode);
            B.fxOk = true;
        },

        /* a group of this frame drawn at alpha a (AlphaFilter over the screen) */
        _lmPixiFxGroup(Ly: LmFxDrawLayer, a: number): LmPixiInitContainer {
            const X = window.PIXI as unknown as LmFxBuildApi;
            const groups = Ly.groups || (Ly.groups = []);
            const idx = Ly.groupN || 0;
            let g = groups[idx];
            if (!g) {
                const raw = new X.Container() as LmFxUnionGroup;
                raw.label = 'lm-fx-group';
                raw._lmAf = new X.AlphaFilter({ alpha: a });
                raw.filters = [raw._lmAf];
                raw.filterArea = new X.Rectangle(0, 0, 1, 1);
                g = groups[idx] = raw;
            }
            Ly.groupN = idx + 1;
            this._lmPxRestart(this._lmPixi as LmPixiInitState, g);
            g._lmAf.alpha = a;
            g.filterArea.width = this.canvasWidth || 1;
            g.filterArea.height = this.canvasHeight || 1;
            this._lmPxAdd(Ly.c, g as unknown as LmPixiWorldContainer);
            return g;
        },

        /* the stand-in context of layer k (_lmPixiFxBuild) for this frame, or null when
         * PixiJS does not draw this frame (the caller then draws on its 2D context) */
        _lmPixiCtxFor(k: number): LmPixiCtx2D | null {
            const P = this._lmPixi as LmFxRuntimeState | null | undefined;
            if (!P || !P.fxOk || !this._lmPixiActive() || !P.text || !P.fx) return null;
            const Ly = P.fx[k];
            if (!Ly) return null;
            if (Ly.frame !== P.frameN) {
                Ly.frame = P.frameN;
                Ly.ctx._reset();
            } else if (Ly.ctx._sn) Ly.ctx._sn = 0;
            Ly.open = true;
            return Ly.ctx as unknown as LmPixiCtx2D;
        },

        /* this.ctx is the stand-in of layer k for the call (callers that draw on this.ctx) */
        _lmPixiWith(k: number, name: string, a?: unknown, b?: unknown): boolean {
            const c = this._lmPixiCtxFor(k);
            if (!c) return false;
            const fn = (this as unknown as Record<string, unknown>)[name];
            if (typeof fn !== 'function') throw new TypeError(name + ' is not a function');
            const real = this.ctx;
            this.ctx = c as unknown as CanvasRenderingContext2D;
            try {
                (fn as (x?: unknown, y?: unknown) => void).call(this, a, b);
            } finally {
                this.ctx = real;
            }
            return true;
        },

        /* O1 (#74 PX-12D): a feature drawn on a stand-in context (_lmPixiCtxFor) is one transaction.
         * paint(c) draws the whole feature on c. When none of its ink missed (LP._miss), what it
         * emitted stays. When some did (text rotated or clipped, another clip, a composite or filter,
         * a 9-argument drawImage, a pattern that is not 'repeat', a gradient or shadow the shaders do
         * not draw, ...), its batches, labels and pictures leave the layer before anything of it is
         * presented, and paint draws the whole feature once more, on a 2D context
         * (_lmPixiFeatureOut): nothing of it lost, nothing drawn twice. P.fxMiss still counts every
         * miss, P.fxRouted the features drawn so. paint is pure (state is updated before: drawLmPings,
         * drawSpawnEffect) and draws on c only (a GPU route outside the layer, as the helper rings,
         * would be drawn twice: such painters wrap their 2D parts). false: ctx is no stand-in, or
         * this is a part of a feature already: the caller draws on ctx itself. (The painters call
         * this._lmPixiFeature?.(...): their unit tests run them without it.) */
        _lmPixiFeature(ctx: unknown, paint: (c: CanvasRenderingContext2D) => void): boolean {
            const Cx = this._lmPxCtxC;
            if (!Cx || !(ctx instanceof Cx)) return false;
            const c = ctx as LmFxRuntimeContext;
            const P = this._lmPixi as LmPixiState | null | undefined, box = c.L && c.L.c;
            if (c._lmFeat || !P || !box || !box._lmPxReg) return false;
            /* its own batches from here: the one open (ink before it) goes into the layer first */
            c._close();
            const mark = box._lmPxN || 0;
            c._lmFeatSnap();
            c._lmFeat = true;
            try {
                paint(c as unknown as CanvasRenderingContext2D);
            } finally {
                c._lmFeat = false;
            }
            if (!c._fMiss || c._fTaint || !P.inkCtx) return true;
            c._close();
            c.into = null;
            box._lmPxN = mark;
            this._lmPixiFeatureOut(c, paint);
            return true;
        },
        /* O1: the feature painted whole by Canvas2D with the clip, transform and paint state it
         * started with on the stand-in c: on a picture of the screen shown in c's layer, where
         * Canvas2D draws it (_lmPxRasterIn: over the cells always, under them while #canvas holds
         * no ink yet this frame), else on #canvas itself (the bridge, P.fxBridge) */
        _lmPixiFeatureOut(c: LmFxRuntimeContext, paint: (x: CanvasRenderingContext2D) => void): void {
            const P = this._lmPixi as LmPixiState | null | undefined;
            const main = P && P.inkCtx as unknown as CanvasRenderingContext2D | null | undefined;
            if (!P || !main) return;
            P.fxRouted = (P.fxRouted || 0) + 1;
            const draw = (x: CanvasRenderingContext2D): void => {
                x.save();
                try {
                    c._lmFeatApply(x);
                    paint(x);
                } finally {
                    x.restore();
                }
            };
            /* (the 2D context of #canvas: within _lmPixiWith this.ctx is the stand-in) */
            const cur = this.ctx;
            this.ctx = main;
            try {
                if (this._lmPxRasterIn(c.k, draw, c)) return;
                P.fxBridge = (P.fxBridge || 0) + 1;
                draw(main);
            } finally {
                this.ctx = cur;
            }
        },

        /* the batches being filled are closed (before the cell pass, before presenting) */
        _lmPixiFxClose(): void {
            const P = this._lmPixi as LmFxRuntimeState | null | undefined;
            if (!P || !P.fx) return;
            const owner = P.textOwner as LmFxTextOwner | null | undefined;
            if (owner && typeof owner._close === 'function') owner._close();
            for (let i = 0; i < P.fx.length; i++) {
                if (P.fx[i].open) {
                    P.fx[i].ctx._close();
                    P.fx[i].open = false;
                }
            }
            P.textTo = null;
            P.textOwner = null;
        },

        /* frame start: every layer empty */
        _lmPixiFxFrame(P: LmPixiInitState | LmFxRuntimeState): void {
            const R = P as LmFxRuntimeState;
            if (R.ghostMask) R.ghostMask.readyFrame = -1;
            /* the zoom stands still (under 0.1 % since the last frame): text at its exact size */
            const zs = this.scale || 1;
            const prevZoom = R.zoomS || 0;
            R.zoomStill = !(prevZoom > 0) || Math.abs(zs - prevZoom) <= zs * 1e-3;
            R.zoomS = zs;
            const frame = R.frameN || 0;
            const sweep = frame - (R.fxTrimAt || 0) >= 60;
            if (sweep) R.fxTrimAt = frame;
            const fx = R.fx;
            if (fx) {
                for (let i = 0; i < fx.length; i++) {
                    const Ly = fx[i];
                    /* Clear last frame's mask relationship before either pooled object is
                     * reused as an ordinary sprite or a virus polygon. */
                    if (Ly.removedMasked) {
                        for (let m = 0; m < Ly.removedMasked.length; m++) {
                            const masked = Ly.removedMasked[m];
                            if (!masked.destroyed) masked.mask = null;
                        }
                        Ly.removedMasked.length = 0;
                    }
                    if (Ly.removedFiltered) {
                        for (let f = 0; f < Ly.removedFiltered.length; f++) {
                            const filtered = Ly.removedFiltered[f];
                            if (!filtered.destroyed) filtered.filters = null;
                        }
                        Ly.removedFiltered.length = 0;
                    }
                    this._lmPxRestart(P as LmPixiInitState, Ly.c);
                    let hasUsed = false;
                    for (const k in Ly.used) {
                        void k;
                        hasUsed = true;
                        break;
                    }
                    if (hasUsed) {
                        for (const kind in Ly.pools) {
                            const pool = Ly.pools[kind as LmPixiFxKind];
                            if (!pool) continue;
                            for (let j = 0; j < pool.length; j++) {
                                if (pool[j]) this._lmPixiFxTrim(pool[j], frame);
                            }
                        }
                    }
                    for (const k in Ly.used) Ly.used[k as LmPixiFxKind] = 0;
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
            }
            R.textTo = null;
            R.textOwner = null;
            if (R.mbRing && R.mbRing.mesh) R.mbRing.mesh.visible = false;
        },

        /* the stand-in of the layer over the cells in screen space (CSS pixels): its transform maps them
         * to the world units the layer draws in. null when PixiJS does not draw. The caller restores it. */
        _lmPixiScreen(): CanvasRenderingContext2D | null {
            const c = this._lmPixiCtxFor(4);
            if (!c) return null;
            const s = this.scale || 1;
            const W = this.canvasWidth || window.innerWidth;
            const H = this.canvasHeight || window.innerHeight;
            c.save();
            c.setTransform(1 / s, 0, 0, 1 / s, this.camX - W / (2 * s), this.camY - H / (2 * s));
            return c as unknown as CanvasRenderingContext2D;
        },

        /* Shared typed paint methods, installed on the original stand-in prototype. */
        _lmPixiInstallDraw(LP: LmFxDrawContext): void {
            const R0 = this;
            function lmPxRgba(c: LmFxPaint | number): number[] | null { return typeof c === "string" ? R0._lmPixiRgba(c) : null; }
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
            /* a full circle stroke: one ring instance (edges where Canvas2D has them, as
             * buildWebGLSelectedRingData: both radii half a device pixel out) */
            LP._ring = function (this: LmFxDrawContext, x: number, y: number, r: number, hw: number, c: number[], a: number): void {
                var R = this.R, h = 0.5 / ((R.scale || 1) * (R.dpr || 1));
                var b = this._b('ring', 0), d = this._room(b, 1), o = b.n * 9, out = r + hw + h;
                d[o] = x; d[o + 1] = y; d[o + 2] = out; d[o + 3] = Math.max(0, r - hw + h) / out;
                d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = a; d[o + 8] = 0;
                b.n++;
            };
            /* Wave radial-gradient annulus and solid split ring (identity transform). */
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
            LP._disc = function (this: LmFxDrawContext, x: number, y: number, r: number, c: number[], a: number): void {
                var b = this._b('disc', 0), d = this._room(b, 1), o = b.n * 7;
                d[o] = x; d[o + 1] = y; d[o + 2] = r;
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = a;
                b.n++;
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
            /* a polygon fill: a fan (the shapes these callers fill are convex) */
            LP._fan = function (this: LmFxDrawContext, s: LmFxSubpath, c: number[], a: number): void {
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
            /* #74 O8: the glow of a closed polyline in strips along it that do not overlap
             * (_lmBorderPolyStrips), each summing the blurred segments that reach it
             * (_lmGlslBorderStrip); false (nothing drawn): not a polyline it can take */
            LP._lmBorderPolyGlow = function (this: LmFxDrawContext, s: LmFxSubpath, hw: number, sh: number[], a: number, blur: number): boolean {
                var R = this.R, P = R._lmPixi;
                if (!P || !P.fxProg || !P.fxProg.bstrip) return false;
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
                var U = B.shadowU.uniforms, us = U.u_segs;
                for (var i = 0; i < n * 4; i++) us[i] = segs[i];
                U.u_border[0] = hw; U.u_border[1] = sigma; U.u_border[2] = inv; U.u_border[3] = n;
                U.u_shadow[0] = sh[0]; U.u_shadow[1] = sh[1]; U.u_shadow[2] = sh[2]; U.u_shadow[3] = a;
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
            /* The raw skin is stretched to the original square and clipped at the
             * actual moved radius. Keep the source pixels, including transparent edges;
             * do not create a second cached raster at an arbitrary resolution. */
            LP._lmRemovedSkinDraw = function (this: LmFxDrawContext, cell: LmCell, node: LmFxPicture, x: number, y: number, r: number): boolean {
                var look = this._removedLooks && this._removedLooks.get(cell);
                if (!look || look.node !== node || !look.skinSprite) return false;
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
                    if (r > 0) this._disc(x, y, r, c, alpha);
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
                var look = cell && this._removedLooks && this._removedLooks.get(cell);
                var body = look && look.bodySprite;
                if (!c || (body && !this._lmRemovedTintOk())) return false;
                if (r === 0 || !(this.globalAlpha > 0)) return true;
                var a = c[3] * this.globalAlpha, wx = this._tx(x, y), wy = this._ty(x, y), wr = r * this._k();
                if (a > 0) this._lmRemovedShadow(wx, wy, wr, a);
                if (body) {
                    this._close();
                    /* The cached Canvas2D disc already contains its colour/alpha. */
                    this._placeSprite(body, wx - wr, wy - wr, wr * 2, wr * 2, this.globalAlpha);
                    this._lmRemovedTintSprite(body);
                } else if (a > 0) this._disc(wx, wy, wr, c, a);
                return true;
            };
        },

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
        _lmPixiBattleCtx(): LmPixiCtx2D | null {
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
                /* the deformed border: a polyline, its glow in strips (#74 O8) */
                if (this.isLegendWorldMapDeformationVisible && this.isLegendWorldMapDeformationVisible() && !P.fxProg.bstrip) return null;
            } else if (!P.fxProg.bglow || x1 - x0 <= 4 * lw || y1 - y0 <= 4 * lw) {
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

        /* PX-15B F3: geometry/feature admission first, resource reservation second.
         * All visible members must be supported. No native ink is emitted during preflight.
         * The painter consumes exactly the prepared skin lookup and reserved sprite. */
        _lmPixiRemovedCtx(list: ArrayLike<LmCell | null | undefined> | null | undefined): LmPixiCtx2D | null {
            var ms = defaultmapsettings, ds = defaultSettings, lm = window.legendmod;
            if (!list || !list.length || !lm) return null;
            /* O3 (PX-15B): replays and Expanding Land as elsewhere. Expanding Land's jelly deformation
             * translates the context around Cell.draw: every removed draw places its ink through the
             * transform (_lmRemovedK). A replay colour filter (Cell.paint sets _lmReplayFilterCss on
             * the context) is drawn per draw as Canvas2D draws it (_lmRemovedTintRgba, the pictures
             * through _lmPixiRemovedMatrix), except on the label atlas (a virus mass, the Dying Light
             * virus picture), which has no filter of its own: those lists keep Canvas2D. */
            var tintCss = lm._isReplay && typeof this._lmReplayFilterCss === 'function' ? this._lmReplayFilterCss() : '';
            var tintM = tintCss && typeof this._lmPixiReplayMatrix === 'function' ? this._lmPixiReplayMatrix() : null;
            if (tintCss && !tintM) return null;
            var c = this._lmPixiIdentityCtx(3);
            if (!c) return null;
            var P = this._lmPixi;
            if (!P) return null;
            var cw = this.canvasWidth, pw = P.canvas && P.canvas.width || cw;
            var px = this.scale * pw / cw;
            if (!(px > 0 && Number.isFinite(px)) || c.shadowBlur || c.shadowOffsetX || c.shadowOffsetY) return null;
            var skins = typeof lmSkinsShown === 'function' && lmSkinsShown();
            if (c._lmRemovedDone) c._lmRemovedDone();
            var req = c._removedRequests || (c._removedRequests = []);
            var n = 0, shadow: LmRemovedShadowSpec | null = null, needShadow = false, marker: HTMLImageElement | null = null, polygonPixels = 0, virusLabels = 0;
            var specialBudget: LmFxEffectBudget | null = null, shadowPixels = 0, polySlots = 0, polyPixels = 0;
            /* O3: the Dying Light virus picture (lmDlVirusDraw: clipped to the virus circle) */
            var dlVirus: (LmSkinPic & LmMarkSource) | null = null, dlVirusN = 0;
            function request(slot: number): LmRemovedRequest {
                var r = req[slot] || (req[slot] = { index: 0, virus: false, polyFill: false, polyStroke: false, glow: null,
                    physical: 0, color: "", skin: false, special: false, pictureGlow: null, radius: 0, mark: false, large: false,
                    polygonFillShadow: null, polygonStrokeShadow: null });
                r.polygonFillShadow = null;
                r.polygonStrokeShadow = null;
                return r;
            }
            /* No images or colour rasters allocated in this loop. */
            for (var i = 0; i < list.length; i++) {
                var a = list[i];
                if (!a || a.invisible === true) continue;
                if (!a.removed || a._lmOwnProxy ||
                    (a._eatPulseTime && !Number.isFinite(a._eatPulseTime)) || !Number.isFinite(a.size) || a.size < 0 ||
                    !Number.isFinite(a.x) || !Number.isFinite(a.y) ||
                    (a.targetX != null && !Number.isFinite(a.targetX)) || (a.targetY != null && !Number.isFinite(a.targetY)) ||
                    (a.startX != null && !Number.isFinite(a.startX)) || (a.startY != null && !Number.isFinite(a.startY))) return null;
                var maxR = a.size, minR = a.size;
                if (a.startSize != null) {
                    if (!Number.isFinite(a.startSize) || a.startSize < 0) return null;
                    maxR = Math.max(maxR, a.startSize); minR = Math.min(minR, a.startSize);
                }
                if (a.targetSize != null) {
                    if (!Number.isFinite(a.targetSize) || a.targetSize < 0) return null;
                    maxR = Math.max(maxR, a.targetSize); minR = Math.min(minR, a.targetSize);
                }
                /* Virus admission is separate from ordinary bodies: Cell.paint does
                 * not draw skins or teammate badges on its virus return path. */
                if (a.isVirus) {
                    if (a.isFood || a.isEjected || a.isPlayerCell || a.isPlayerCellMulti) return null;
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
                        !Number.isFinite(outer) || outer > 512 || width * px < 1) return null;
                    if (poly && maxR > 256) return null;
                    /* O3: an opponent-colour virus: its band (a disc of radius + 10 behind the body,
                     * _lmRemovedBand, with the cell shadow) */
                    var vBand = ms.oppColors ? this._lmPaintOppColor(a) : null;
                    if (vBand) {
                        var bandOuter = (maxR + 10) * px;
                        if (!this._lmPixiRgba(vBand) || !Number.isFinite(bandOuter) || bandOuter > 512) return null;
                        if (ms.showCellShadows) {
                            if (!shadow) shadow = this._lmPixiRemovedShadowSpec(px);
                            if (!shadow) return null;
                            shadowPixels += this._lmRemovedShadowCost(shadow, (minR + 10) * px, bandOuter, 1);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                            needShadow = true;
                        }
                    }
                    /* O3: the Dying Light picture is clipped to the body path: a circle without jelly
                     * (spikes are the stroke), else the jelly perimeter or the static 120-point body (a
                     * polygon clip, _lmPixiPolyImg); no picture yet: none drawn, as Canvas2D */
                    if (typeof _lmDlVirus !== 'undefined' && _lmDlVirus) {
                        if (!dlVirusN++) {
                            var dlApp = window.application;
                            var dlNode: (LmSkinPic & LmMarkSource) | null | undefined = dlApp && dlApp.customSkinsCache ? dlApp.getCachedSkin(dlApp.customSkinsCache, _lmDlVirus) : null;
                            if (dlNode) {
                                var dlW = dlNode.naturalWidth || dlNode.width || 0, dlH = dlNode.naturalHeight || dlNode.height || 0;
                                if (tintCss || dlNode._failed || dlNode.readyState !== undefined || !(dlW > 0 && dlH > 0) ||
                                    !this._lmMkClean(dlNode)) return null;
                                dlVirus = dlNode;
                            }
                        }
                    }
                    if (ms.showCellShadows) {
                        if (!shadow) shadow = this._lmPixiRemovedShadowSpec(px);
                        if (!shadow) return null;
                        if (!poly) {
                            shadowPixels += this._lmRemovedShadowCost(shadow, minR * px, outer, ms.virusGlow ? 1 : 2);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                            needShadow = true;
                        } else if (!ms.jellyPhisycs) {
                            /* Circular fill retains independent analytic shadow policy even when spikes use polygon stroke shadow. */
                            shadowPixels += this._lmRemovedShadowCost(shadow, minR * px, maxR * px, 1);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                            needShadow = true;
                        }
                    }
                    /* Mass is still produced by Cell.setDrawing/Scale/setMass/drawMass
                     * at its original point in paint. A local existing label canvas
                     * may use the established native mark atlas. New label canvases,
                     * huge fonts and shadowed labels keep their existing route. */
                    if (ms.showMass && maxR > 40) {
                        var mc = a.massCanvas, labelScale = typeof ogario !== 'undefined' && ogario.viewScale;
                        var fontPx = a.virMassSize * labelScale * ds.virMassScale * (window.LM_DPR || 1);
                        if (tintCss || ms.virusGlow || ms.showCellShadows || maxR > 256 ||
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
                    var glow: LmRemovedShadowSpec | null = null;
                    if (ms.virusGlow) {
                        var gb = +ds.virusGlowSize, gc = this._lmPixiRgba(ds.virusGlowColor);
                        if (!gc || !(gb >= 0 && gb <= 40) || outer > 512) return null;
                        glow = { color: gc, blur: gb, ox: ms.showCellShadows && shadow ? shadow.ox : 0, oy: ms.showCellShadows && shadow ? shadow.oy : 0, px: px };
                        if (!poly) {
                            shadowPixels += this._lmRemovedShadowCost(glow, minR * px, outer, 1);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                        }
                    }
                    var polyPair: LmPolygonShadowPairPlan | null = null;
                    if (poly) {
                        var ch = this.canvasHeight || cw;
                        var ph = P.canvas && P.canvas.height || ch;
                        var bodySpec = ms.showCellShadows ? shadow : null;
                        var strokeSpec = ms.virusGlow ? glow : bodySpec;
                        polyPair = this._lmPixiRemovedVirusShadowPair(bodySpec, strokeSpec, !!ms.jellyPhisycs, !!ms.virusSpikes,
                            minR, maxR, width, px, pw / cw, ph / ch, 10, polySlots, polyPixels, polygonPixels + shadowPixels);
                        if (!polyPair) return null;
                        polySlots += polyPair.count;
                        polyPixels += polyPair.pixels;
                        shadowPixels += polyPair.pixels;
                    }
                    if (n >= 64) return null;
                    var v = request(n);
                    v.index = i; v.virus = true; v.polyFill = !!ms.jellyPhisycs; v.polyStroke = poly;
                    v.glow = glow;
                    v.polygonFillShadow = polyPair ? polyPair.fill : null;
                    v.polygonStrokeShadow = polyPair ? polyPair.stroke : null;
                    n++;
                    continue;
                }
                var tiny = maxR <= 38 && !a.targetNick && a.nick === '' && !a.isPlayerCell;
                /* The own-player glow is applied after the body. Preserve the authoritative
                 * ownership check (removed unit copies are not live owners). */
                var mbGlow: number[] | null = null;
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
                var paintRadius = this._lmRemovedPaintRadiusBound(a, maxR, foodExtra);
                var physical = paintRadius * px;
                var outerPhysical = physical + ((ms.cellContours || band) ? 10 * px : 0);
                if (!Number.isFinite(outerPhysical) || outerPhysical > 8192) return null;
                /* At a subpixel stroke width or a very small radius the analytical
                 * annulus is not the same raster as Canvas2D. Keep the legacy route. */
                if (ms.cellContours && (20 * px < 1 || outerPhysical > 512)) return null;
                var withShadow = !!ms.showCellShadows && !a.isFood && !a.isEjected;
                if (withShadow) {
                    if (!shadow) {
                        shadow = this._lmPixiRemovedShadowSpec(px);
                        if (!shadow) return null;
                    }
                    shadowPixels += this._lmRemovedShadowCost(shadow, minR * px, outerPhysical, band ? 2 : 1);
                    if (shadowPixels > 4 * 1024 * 1024) return null;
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
                    var r = request(n);
                    r.index = i; r.virus = false; r.physical = physical; r.color = ov ? col : col.trim(); r.skin = wantsSkin; r.special = special; r.pictureGlow = mbGlow; r.radius = paintRadius; r.mark = mark; r.large = !ms.cellContours && physical > 128; n++;
                }
            }
            var tint: LmRemovedTint | null = tintCss && tintM ? { css: tintCss, m: tintM, filters: null } : null;
            if (!n) {
                c._removedShadow = needShadow ? shadow : null;
                c._removedTint = tint;
                if (typeof this._lmPixiPublishRemovedEffectBudget === 'function') {
                    this._lmPixiPublishRemovedEffectBudget(specialBudget, polygonPixels, polySlots, polyPixels);
                }
                return c;
            }
            var Ly = c.L, app = window.application;
            if (!Ly || typeof this._lmPixiFxSprite !== 'function') return null;
            /* the disc of the Dying Light picture the clipped drawImage takes (_lmPixiDiscImg, cached) */
            if (dlVirus && !this._lmPixiDiscImg(dlVirus)) return null;
            if (virusLabels) {
                try { if (!this._lmPixiTextBeginOnce || !this._lmPixiTextBeginOnce()) return null; }
                catch (labelErr) { return null; }
            }
            var looks = c._removedLooks || (c._removedLooks = new Map<LmCell, LmRemovedLook>()), before = Ly.spriteN, beforeGraphic = Ly.virusGraphicN || 0, beforePoly = this._lmPixiPolygonShadowMark(P), ok = false;
            try {
                /* O3: the pictures under the replay colour filter: one clamped colour matrix filter */
                if (tint && !(tint.filters = this._lmPixiRemovedMatrix(true, 'replay ' + tintCss, tintM!))) return null;
                for (var j = 0; j < n; j++) {
                    var q = req[j], cell = list[q.index];
                    if (!cell) return null;
                    var look: LmRemovedLook = { key: null, node: null, fallback: false, bodySprite: null, skinSprite: null, skinPrepared: q.skin, badge: null, badgeSprite: null, mark: null, markSprite: null };
                    if (q.virus) {
                        look.virus = true; look.skinPrepared = false; look.glow = q.glow;
                        if (q.polyFill) {
                            look.virusFill = this._lmPixiRemovedGraphic(Ly);
                            if (!look.virusFill) return null;
                            if (q.polygonFillShadow) {
                                look.polygonFillShadow = this._lmPixiPolygonShadowReserve(Ly, q.polygonFillShadow);
                                if (!look.polygonFillShadow) return null;
                            }
                        }
                        if (q.polyStroke) {
                            look.virusStroke = this._lmPixiRemovedGraphic(Ly, true);
                            if (!look.virusStroke) return null;
                            if (q.polygonStrokeShadow) {
                                look.polygonShadow = this._lmPixiPolygonShadowReserve(Ly, q.polygonStrokeShadow);
                                if (!look.polygonShadow) return null;
                            }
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
                            var video: LmFxVideo | undefined = window.videoSkinPlayer && window.videoSkinPlayer[look.key];
                            if (!video) return null;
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
                                if (!specialBudget) return null;
                                look.videoGlow = this._lmPixiRemovedGlowReserve(Ly, video, q.radius * 2 * sx, q.radius * 2 * sy,
                                    pictureGlow, specialBudget, px, frame);
                                if (!look.videoGlow) return null;
                            }
                        }
                        if (look.node) {
                            /* Cached circular images keep their existing sprite. Raw sources
                             * use a reserved stencil mask; live video has its own lifecycle. */
                            var img: LmSkinPic & LmMarkSource = look.node, iw = img.naturalWidth || img.width || 0,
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
                                if (!specialBudget) return null;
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
                                        if (!specialBudget) return null;
                                        look.badgeGlow = this._lmPixiRemovedGlowReserve(Ly, look.badge, q.radius, q.radius, pictureGlow, specialBudget, px);
                                        if (!look.badgeGlow) return null;
                                    }
                                }
                            }
                        }
                    }
                    if (q.special) {
                        if (!specialBudget) specialBudget = { n: 0, pixels: polygonPixels };
                        look.special = this._lmPixiRemovedSpecial(Ly, cell, q.radius, px, specialBudget, pictureGlow, tint);
                        if (!look.special) return null;
                    }
                    if (q.mark) {
                        look.mark = marker;
                        if (!marker || !this._lmMkClean(marker)) return null;
                        look.markSprite = this._lmPixiRemovedReserve(Ly, marker);
                        if (!look.markSprite) return null;
                        if (pictureGlow) {
                            if (!specialBudget) return null;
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
                    /* O3: each picture under the replay filter is one filter pass over its area
                     * (the effect pictures are counted by _lmPixiRemovedSpecial) */
                    if (tint) {
                        if (!specialBudget) specialBudget = { n: 0, pixels: polygonPixels };
                        var d2 = Math.ceil(2 * q.physical) + 2, d1 = Math.ceil(q.physical) + 2;
                        var mk = look.markSprite && marker ? (Math.ceil((marker.naturalWidth || marker.width) * px) + 2) * (Math.ceil((marker.naturalHeight || marker.height) * px) + 2) : 0;
                        specialBudget.pixels += ((look.skinSprite || look.videoSprite ? 1 : 0) + (look.bodySprite ? 1 : 0)) * d2 * d2 + (look.badgeSprite ? d1 * d1 : 0) + mk;
                        if (!(specialBudget.pixels <= 4 * 1024 * 1024)) return null;
                    }
                    looks.set(cell, look);
                }
                c._removedShadow = needShadow ? shadow : null;
                c._removedTint = tint;
                if (typeof this._lmPixiPublishRemovedEffectBudget === 'function') {
                    this._lmPixiPublishRemovedEffectBudget(specialBudget, polygonPixels, polySlots, polyPixels);
                }
                ok = true;
                return c;
            } catch (e) {
                return null;
            } finally {
                if (!ok) {
                    looks.clear();
                    Ly.spriteN = before;
                    Ly.virusGraphicN = beforeGraphic;
                    this._lmPixiPolygonShadowRollback(P, beforePoly);
                    c._removedShadow = null;
                    c._removedTint = null;
                }
            }
        },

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
        /* the replay colour filter Cell.paint sets on its context in a replay (the Replay Studio
         * effect: window.replayGreyScale, replaySepia, replayHueRotate; _lmPixiReplayMatrix is its
         * colour matrix), '' without one */
        _lmReplayFilterCss() {
            var lm = window.legendmod;
            if (!lm || !lm._isReplay) return '';
            return window.replayGreyScale ? 'grayscale(100%)' : window.replaySepia ? 'sepia(100%)' : window.replayHueRotate ? 'hue-rotate(90deg)' : '';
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
            /* (its GPU route, drawPixiLines, draws in the same layer: O1) */
            if (this._lmPixiFeature?.(ctx, (c) => this.drawLineSplitGuide(c))) return;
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
            if (this._lmPixiFeature?.(ctx, (c) => {
                const k0 = this.ctx;
                this.ctx = c;
                try {
                    this.drawViewPorts(c);
                } finally {
                    this.ctx = k0;
                }
            })) return;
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
            if (!list || !list.length) return;
            var now = Date.now(), k = 0, i, p, age;
            /* expire once, before any paint can throw (PX-63): a failed paint neither
             * duplicates pings nor leaves the list at its old length */
            for (i = 0; i < list.length; i++) {
                p = list[i];
                if (!p) continue;
                age = now - p.time;
                if (age > 4000 || age < 0) continue;
                list[k++] = p;
            }
            list.length = k;
            if (!k) return;
            /* the paint alone (O1): a PixiJS stand-in may draw it once more, on Canvas2D */
            var paint = (ctx: CanvasRenderingContext2D): void => {
                var sc = this.scale > 0 ? this.scale : 1;
                var fs = 18 / sc;
                ctx.save();
                try {
                    ctx.font = 'bold ' + fs + 'px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.lineWidth = 4 / sc;
                    ctx.strokeStyle = '#000000';
                    for (i = 0; i < k; i++) {
                        p = list[i];
                        age = now - p.time;
                        var pt = this.deformWorldPoint(p.x, p.y, this._elMapScratch);
                        ctx.globalAlpha = age < 3000 ? 1 : (4000 - age) / 1000;
                        ctx.fillStyle = p.color;
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 6 / sc, 0, this.pi2, false);
                        ctx.fill();
                        ctx.strokeText(p.label, pt.x, pt.y - 10 / sc);
                        ctx.fillText(p.label, pt.x, pt.y - 10 / sc);
                    }
                } finally {
                    ctx.restore();
                }
            };
            var ctx = fxCtx || this.ctx;
            if (!this._lmPixiFeature?.(ctx, paint)) paint(ctx);
        },
        drawFBTracking(ctx, players, x, y) { //Yahnych
            var fbColor = defaultSettings.splitRangeColor;
            /* a string that is no colour: no arrow (addColorStop would throw and end the frame) */
            var fbClear = this._lmClearStop(fbColor);
            if (!fbClear) return;
            if (this._lmPixiFeature?.(ctx, (c) => this.drawFBTracking(c, players, x, y))) return;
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
                if (defaultmapsettings.borderGlow) {
                    ctx.shadowBlur = defaultSettings.borderGlowSize || 15;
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
            /* (its GPU route, drawPixiBubbles, draws in the same layer: O1) */
            if (this._lmPixiFeature?.(ctx, (c) => this.drawBCursorTracking(c, players, cursorX, cursorY))) return;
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
        drawBattleArea(ctx) {
            if (LM.battleRoyale.state) {
                if (this._lmPixiFeature?.(ctx, (c) => this.drawBattleArea(c))) return;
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
