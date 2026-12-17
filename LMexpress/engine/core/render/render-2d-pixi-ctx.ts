// @ts-check
/* render-2d-pixi-ctx.js: the stand-in 2D context of the PixiJS canvas backend and the bridge: CSS
 * colours as [r, g, b, a], disc and polygon pictures, the adapters, the context class, the fx layer
 * frame (build, group, per-layer contexts, feature routing, close) and the screen context.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var drawRender = window.drawRender;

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
                const dx = Math.abs(cx - (R.camX || 0)), dy = Math.abs(cy - (R.camY || 0));
                return dx > W / 2 / s + ext || dy > H / 2 / s + ext;
            }
            function lmBigTextLimit(R: DrawRender): number {
                const P = R._lmPixi, n = P && P.specialMaxTextureSize;
                return Math.min(768, typeof n === 'number' && n > 0 ? n : 768);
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
                while (bigTexts.size > 64 || bigTextBytes > 33554432) {
                    const first = bigTexts.keys().next().value;
                    if (first === undefined || first === key) break;
                    const old = bigTexts.get(first);
                    /* the least recent one drawn in this frame: so are all after it */
                    if (old && old.at === frame && bigTextBytes <= 134217728) break;
                    if (old) {
                        bigTextBytes -= old.bytes;
                        /* Retire any GPU texture bound to the evicted big-text canvas at frame end so VRAM is released promptly instead of lingering for 120 frames. */
                        const P = R._lmPixi, B = P && P.bigTex, kImg = old.cv as unknown as LmFxPicture;
                        const te = B ? B.get(kImg) : undefined;
                        if (P && B && te !== undefined) {
                            B.delete(kImg);
                            if (typeof te !== 'number' && te.tex && !te.tex.destroyed) (P.bigTexRetire || (P.bigTexRetire = [])).push(te.tex);
                        }
                    }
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
                        if (P && (!P.textOwner || P.textOwner === this)) {
                            if (R._lmTextBatchN) R._lmTextFlush(this.tAlpha);
                            else if (typeof R._lmTextStageFlush === 'function') R._lmTextStageFlush();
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
                var want = Math.round(still ? spx : Math.pow(2, Math.round(Math.log2(spx) * (spx > 256 ? 3 : 6)) / (spx > 256 ? 3 : 6)));
                /* past the atlas's 256 px: a raster of its own (lmBigText), capped at 768 px to avoid multi-megabyte per-sector stalls */
                var big = want > 256;
                var rp = Math.max(4, big ? Math.min(want, Math.floor(lmBigTextLimit(R) / 1.4)) : want);
                /* the font at its raster size; world units per raster pixel */
                var rfont = this.font.replace(fm[0], rp + 'px'), ratio = wpx / rp;
                /* premultiplied texels (as Canvas2D keeps them): the edges filtered towards
                 * transparent, not towards black (the straight texels of the cell labels) */
                var fill = stroke ? 'rgba(0,0,0,0)' : style, sc = stroke ? style : null, sw = stroke ? (+this.lineWidth || 1) * k / ratio : 0;
                const wx0 = this._tx(x, y), wy0 = this._ty(x, y);
                if (lmTextOffView(R, wx0, wy0, label, rfont, rp, sw, ratio)) return;
                /* its family counts for the font revision (runtime-globals.js) */
                lmFontUse(this.font);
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
            const X = window.PIXI as LmPixiApi;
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
            /* the multibox rings of the GPU cells, after the bodies with LEQUAL (_lmPixiMbRings) */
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
            const X = window.PIXI as LmPixiApi;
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
            if (!c._fMiss || c._fTaint || !P['inkCtx']) return true;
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
            const main = P && P['inkCtx'] as unknown as CanvasRenderingContext2D | null | undefined;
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
            var sphere = (P as LmPixiState).removedSphere;
            if (sphere && sphere.used) {
                var X = window.PIXI as LmPixiApi;
                for (var si = 0; si < sphere.used; si++) {
                    var ss = sphere.slots[si];
                    if (!ss || ss.mesh.destroyed) continue;
                    ss.mesh.visible = false;
                    ss.mesh.shader.resources['u_pic'] = X.Texture.EMPTY.source;
                }
                sphere.used = 0;
            }
            var rVirus = (P as LmPixiState).removedVirus;
            if (rVirus && rVirus.used) {
                for (var rvi = 0; rvi < rVirus.used; rvi++) {
                    var rvs = rVirus.slots[rvi];
                    if (!rvs) continue;
                    if (rvs.fillMesh && !rvs.fillMesh.destroyed) rvs.fillMesh.visible = false;
                    if (rvs.strokeMesh && !rvs.strokeMesh.destroyed) rvs.strokeMesh.visible = false;
                }
                rVirus.used = 0;
            }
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
        /* a sprite (or tiling sprite) of a picture for this frame; its texture is owned per renderer P.bigTex */
        _lmPixiFxSprite(Ly: LmFxPictureLayer, img: LmFxPicture, tile: boolean, frameVersion?: LmFxFrameVersion): LmFxSprite | null {
            var X: LmPixiApi | undefined = window.PIXI, P = this._lmPixi;
            if (!X || !P) return null;
            var B = P.bigTex || (P.bigTex = new Map<LmFxPicture, LmFxTextureEntry>());
            var w = img.naturalWidth || img.videoWidth || img.width || 0;
            var h = img.naturalHeight || img.videoHeight || img.height || 0;
            var v = frameVersion ? frameVersion.stamp : img._lmDrawn || 0, u = img.currentSrc || img.src || '', needTile = !!tile;
            var vc = frameVersion && frameVersion.clock, vk = frameVersion && frameVersion.kind, ve = frameVersion && frameVersion.epoch;
            /* a video's net playback count: a change under the same serial is a new picture, an unknown count
             * on either side is none (as _lmPixiVideoLayer) (#146 LM-COMBO-VIDEO-FRESHNESS) */
            var vq = frameVersion && frameVersion.quality != null ? frameVersion.quality : null;
            var f = this._lmGlAge || 0;
            var stored = B.get(img);
            var e = typeof stored === "number" ? undefined : stored;
            var tex = e && e.tex, oldSrc = e && e.src;
            if (!e || !tex || tex.destroyed || !e.src || e.src.destroyed || tex.source !== e.src ||
                e.w !== w || e.h !== h || e.u !== u || e.tile !== needTile) {
                var oldTex = tex && !tex.destroyed && P ? tex : null;
                var src: LmFxImageSource | null = null, next: LmFxTexture | null = null;
                try {
                    /* Versioned mutable pictures and decoded video share this source.
                     * The scheduler owns playback, not Pixi's VideoSource ticker. */
                    src = new X.ImageSource(frameVersion ? { resource: img, width: w, height: h, autoGarbageCollect: false } :
                        { resource: img, autoGarbageCollect: false });
                    if (needTile && src.style) src.style.addressMode = 'repeat';
                    next = new X.Texture({ source: src });
                    e = { tex: next, src: src, w: w, h: h, v: v, u: u, tile: needTile, at: f, vc: vc, vk: vk, ve: ve, vq: vq };
                    B.set(img, e);
                    tex = next;
                } catch (err) {
                    this._lmPixiTexFree(next, src);
                    return null;
                }
                if (oldTex) (P.bigTexRetire || (P.bigTexRetire = [])).push(oldTex);
                /* a live source its texture no longer holds (texture dead or re-sourced) is freed once the replacement exists */
                if (oldSrc && !oldSrc.destroyed && (!oldTex || oldTex.source !== oldSrc)) { try { oldSrc.destroy(); } catch (eo) { } }
            } else {
                if (e.v !== v || e.vc !== vc || e.vk !== vk || e.ve !== ve || (vq != null && e.vq != null && vq !== e.vq)) {
                    try {
                        if (tex.source && typeof tex.source.update === 'function') tex.source.update();
                    } catch (eu) {
                        return null;
                    }
                    e.v = v; e.vc = vc; e.vk = vk; e.ve = ve;
                }
                if (vq != null) e.vq = vq;
                e.at = f;
            }
            if (!tex) return null;
            var list = tile ? Ly.tiles : Ly.sprites, k = tile ? Ly.tileN : Ly.spriteN;
            var sp = list[k];
            try {
                if (!sp || sp.destroyed) sp = list[k] = tile ? new X.TilingSprite({ texture: tex, width: 1, height: 1 }) : new X.Sprite(tex);
                if (sp.texture !== tex) sp.texture = tex;
            } catch (e) { return null; }
            if (tile) Ly.tileN++; else Ly.spriteN++;
            sp.visible = true;
            return sp;
        },
        /* The textures of the pictures _lmPixiFxSprite drew (big pictures, patterns: one each, about
         * 8 MB for 1920 x 1080) not drawn for 120 frames are destroyed, checked every 60 frames: a
         * picture shown once (a Theme or Dying Light scene change) no longer keeps its texture for
         * the rest of the page. Drawn again, it is uploaded again. */
        _lmPixiBigTexSweep(P: LmPixiState): void {
            var B = P.bigTex, f = this._lmGlAge || 0;
            if (!B || !B.size || f - (P.bigTexAt || 0) < 60) return;
            P.bigTexAt = f;
            // The age policy alone can retain a large burst of backgrounds.
            // Estimate RGBA storage, not driver memory. Keep recent textures
            // (including the working set) even if they exceed the soft budget.
            var bytes = 0, self = this;
            const cache = B;
            var cold: {img: LmFxPicture; at: number; bytes: number}[] = [];
            function drop(img: LmFxPicture) {
                var stored = cache.get(img);
                var e = typeof stored === "number" ? undefined : stored;
                cache.delete(img);
                if (P.removedTex && P.removedTex.has(img)) {
                    P.removedTexBytes = Math.max(0, (P.removedTexBytes || 0) - (P.removedTex.get(img) || 0));
                    P.removedTex.delete(img);
                }
                self._lmPixiTexFree(e && e.tex, e && e.src);
            }
            B.forEach(function (e, img) {
                var at = typeof e === 'number' ? e : (e && e.at) || 0;
                if (f - at > 120) { drop(img); return; }
                var size = !e || typeof e === "number" ? 0 : Number(e.w) * Number(e.h) * 4 || 0;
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
    });
    window._lmCore_render_2d_pixi_ctx = true;
})();
