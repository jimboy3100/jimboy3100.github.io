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
        /* The stand-in 2D context (made once): Canvas2D state, the current path in world units (points
         * are transformed when added, as Canvas2D does), and the batch being filled. */
        _lmPixiCtxClass() {
            if (this._lmPxCtxC) return this._lmPxCtxC;
            var R0 = this;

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
            R0._lmPixiInstallPath(LP);
            R0._lmPixiInstallDraw(LP);
            R0._lmPixiInstallAdapters(LP);

            function lmPxRgba(c) { return R0._lmPixiRgba(c); }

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
