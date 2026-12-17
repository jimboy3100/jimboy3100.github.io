/* render-pixi-fx.js — the PixiJS renderer: what the Canvas2D code draws under and over the cells
 * (#canvas and overlayCanvas in a GPU frame), ghost union masks, arc text, multibox rings and batch draws.
 */
(function () {
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        /* Install active ghost union mask helper on stand-in prototype. */
        _lmPixiInstallGhost(LP: LmFxRuntimeContext): void {
            var R0 = this;
            function lmPxRgba(c: LmFxPaint): number[] | null { return R0._lmPixiRgba(c); }

            /* PX-35: active ghost union mask + separable Gaussian blur (keeping disjoint analytic sdisc) */
            LP._lmGhostFill = function (): boolean {
                if (!this._subN) return true;
                var R = this.R, P = R._lmPixi as LmFxGhostState | null | undefined;
                if (typeof this.fillStyle !== 'string' || typeof this.shadowColor !== 'string') return false;
                var sh = lmPxRgba(this.shadowColor), c = lmPxRgba(this.fillStyle), a = this.globalAlpha;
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
                            var t = discs[j].circ;
                            if (!t) continue;
                            var rr = q[2] + t[2] + 2 * pad, dx = q[0] - t[0], dy = q[1] - t[1];
                            if (dx * dx + dy * dy <= rr * rr) { mask = true; break; }
                        }
                    }
                }
                if (!mask) {
                    // Disjoint ghosts: keep the original shadow and draw the physical body with the linked sphere program.
                    if (R._lm3dFoodProg(P as unknown as LmPixiWorldState)) {
                        var alpha = a * c[3];
                        for (var k = 0; k < n; k++) {
                            var body = discs[k].circ!;
                            this._sdisc(body[0], body[1], body[2], c, alpha, -1 - this.shadowBlur, null);
                        }
                        for (var k = 0; k < n; k++) {
                            var body = discs[k].circ!;
                            this._disc(body[0], body[1], body[2], c, alpha, true);
                        }
                    } else this.fill();
                    return true;
                }
                this._close();
                /* A rejected mask has emitted no ghost body. The caller owns the original
                 * Canvas2D fallback and already has the reconciled visible geometry. */
                return R._lmPixiGhostMaskQueue(this.L, discs, n, c, sh, a, this.shadowBlur, this.fillStyle, this.shadowColor);
            };
        },
        /* drawGhostCells on the layer under the cells; names along the arc are drawn into a cached canvas */
        _lmPixiGhosts(): boolean {
            if (!this._lmPixiGhostCan()) return false;
            var self = this, orig = this.drawTextAlongArc;
            this.drawTextAlongArc = function (ctx, str, x, y, radius, angle, stroke) {
                return self._lmPixiArcText(orig, ctx, str, x, y, radius, angle, stroke);
            };
            try {
                return this._lmPixiWith(3, 'drawGhostCells', this.ctx);
            } finally {
                this.drawTextAlongArc = orig;
            }
        },
        _lmPixiArcText(orig, ctx, str, x, y, radius, angle, stroke): void {
            if (!ctx || !(ctx instanceof this._lmPixiCtxClass())) {
                orig.call(this, ctx as CanvasRenderingContext2D, str, x, y, radius, angle, stroke);
                return;
            }
            if (!str || !str.length || !(radius >= 0 && Number.isFinite(radius)) || !Number.isFinite(angle)) return;
            var fm = /(\d+(?:\.\d+)?)px/.exec(ctx.font), fpx = fm ? +fm[1] : 10;
            var hw = radius + fpx * 1.5, q = Math.pow(2, Math.round(Math.log2(Math.max(0.01, (this.scale || 1) * (this.dpr || 1))) * 4) / 4);
            if (!(hw > 0 && Number.isFinite(hw))) return;
            /* O5: the raster side cap grows with the device pixel ratio (1024 CSS pixels), within the
             * GPU's texture size (2048, the WebGL2 minimum, while it is not known) */
            var P = this._lmPixi, maxTex = (P && P.specialMaxTextureSize) || 2048;
            var cap = Math.max(256, Math.min(maxTex, Math.ceil(1024 * Math.max(1, this.dpr || 1))));
            if (2 * hw * q > cap) q = cap / (2 * hw);
            if (!(q > 0 && Number.isFinite(q))) return;
            var fs = typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '';
            var ss = typeof ctx.strokeStyle === 'string' ? ctx.strokeStyle : '';
            /* the key holds every state the raster depends on, radius and q exactly (the raster is
             * drawn with them); globalAlpha stays out (drawImage applies it) */
            var key = JSON.stringify([str, ctx.font, radius, angle, !!stroke, fs, ss, ctx.lineWidth, q,
                ctx.textAlign, ctx.textBaseline, ctx.direction, ctx.lineJoin, ctx.lineCap, ctx.miterLimit,
                ctx.lineDashOffset, ctx._dash]);
            var cache = this._lmPxArcs || (this._lmPxArcs = new Map<string, HTMLCanvasElement>()), cv = cache.get(key), fr = this._lmGlAge || 0;
            if (!cv) {
                cv = document.createElement('canvas');
                cv.width = cv.height = Math.max(1, Math.ceil(2 * hw * q));
                var o = cv.getContext('2d');
                if (!o) return;
                o.save();
                try {
                    o.setTransform(q, 0, 0, q, cv.width / 2, cv.height / 2);
                    o.font = ctx.font;
                    if (fs) o.fillStyle = fs;
                    if (ss) o.strokeStyle = ss;
                    o.lineWidth = ctx.lineWidth;
                    o.textAlign = ctx.textAlign;
                    o.textBaseline = ctx.textBaseline;
                    o.direction = ctx.direction;
                    o.lineJoin = ctx.lineJoin;
                    o.lineCap = ctx.lineCap;
                    o.miterLimit = ctx.miterLimit;
                    o.lineDashOffset = ctx.lineDashOffset;
                    if (ctx._dash && ctx._dash.length) o.setLineDash(ctx._dash);
                    orig.call(this, o, str, 0, 0, radius, angle, stroke);
                } finally {
                    o.restore();
                }
                /* text only (no picture drawn into it): it cannot be tainted. Unmarked, the stand-in's
                 * drawImage (_lmMkClean) probed every new raster with a 1x1 getImageData, a GPU
                 * readback, for each one made (#74 gate 5: 30 ghosts on Full Map, made again in every
                 * frame by the LRU below: 6 fps against 113 with the WebGL renderer) */
                var cl = cv as LmMarkSource;
                cl._lmCl = true; cl._lmClV = 0; cl._lmClU = ''; cl._lmClW = cv.width; cl._lmClH = cv.height;
                /* LRU of 48 rasters and 64 MiB (the larger cap allows 16 MiB rasters). A raster drawn
                 * in this frame (_lmGlAge) is not evicted: with more labels in a frame than that
                 * holds, LRU evicted each one before its next use and every raster was made again in
                 * every frame; the new one is drawn without being kept instead */
                var bytes = cv.width * cv.height * 4, keep = true;
                cache.forEach(function (old) { bytes += old.width * old.height * 4; });
                while (cache.size && (cache.size >= 48 || bytes > 67108864)) {
                    var first = cache.keys().next().value;
                    if (first === undefined) break;
                    var gone = cache.get(first) as (HTMLCanvasElement & { _lmArcF?: number }) | undefined;
                    if (fr > 0 && gone && gone._lmArcF === fr) { keep = false; break; }
                    if (gone) bytes -= gone.width * gone.height * 4;
                    cache.delete(first);
                }
                if (keep) cache.set(key, cv);
            } else {
                cache.delete(key);
                cache.set(key, cv);
            }
            (cv as HTMLCanvasElement & { _lmArcF?: number })._lmArcF = fr;
            var h = cv.width / q / 2;
            ctx.drawImage(cv, x - h, y - h, 2 * h, 2 * h);
        },
        _lmGhostMaskEnsure(P: LmFxGhostState | LmPixiInitState): LmGhostGpuState | null {
            var S = P as LmFxGhostState;
            var existing = S.ghostMask;
            if (existing && ((existing as LmGhostGpuState).gpu === true || Boolean((existing as LmGhostGpuState).hMesh && (existing as LmGhostGpuState).fMesh && (existing as LmGhostGpuState).maskB))) {
                return existing as LmGhostGpuState;
            }
            var X = window.PIXI as LmPixiApi | undefined;
            if (!X || !S.fxQuad || !S.fxProg || !S.fxProg.disc) return null;
            var hProg: (LmPixiWorldProgram & LmPixiDestroyable) | null = null, fProg: (LmPixiWorldProgram & LmPixiDestroyable) | null = null;
            var maskB: (LmPixiFxBatch & { mesh: LmGhostMeshNode; geom: LmPixiWorldGeometry; buf: LmPixiDestroyable }) | null = null;
            var hGeom: LmPixiWorldGeometry | null = null, fGeom: LmPixiWorldGeometry | null = null;
            var hSh: LmGhostShader | null = null, fSh: LmGhostShader | null = null;
            var hMesh: LmGhostMeshNode | null = null, fMesh: LmGhostMeshNode | null = null;
            var maskContainer: LmPixiInitContainer | null = null, hContainer: LmPixiInitContainer | null = null;
            try {
                var Sh = this._lmGlslGhostBlur();
                hProg = new X.GlProgram({ vertex: Sh.hVs, fragment: Sh.hFs, name: 'lm-ghost-hblur' });
                fProg = new X.GlProgram({ vertex: Sh.fVs, fragment: Sh.fFs, name: 'lm-ghost-final' });
                var emptySrc = X.Texture && X.Texture.EMPTY ? X.Texture.EMPTY.source : undefined;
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
                    u_lit: { value: 0, type: 'f32' },
                    u_shadow: { value: new Float32Array(4), type: 'vec4<f32>' }
                });
                maskB = this._lmPixiFxMesh(S as unknown as LmPixiFxBatchState, 'disc', false) as unknown as LmGhostGpuState['maskB'];
                maskB.mesh.visible = true;
                maskB.mesh.shader.resources['lmDisc'] = maskU;
                maskContainer = new X.Container();
                maskContainer.label = 'lm-ghost-mask-c';
                maskContainer.addChild(maskB.mesh);
                hGeom = new X.Geometry({ attributes: { a_unitPos: { buffer: S.fxQuad, format: 'float32x2' } }, topology: 'triangle-strip' });
                hSh = new X.Shader({ glProgram: hProg, resources: { lmGhostH: hU, u_mask: emptySrc } });
                hMesh = new X.Mesh({ geometry: hGeom, shader: hSh });
                hMesh.blendMode = 'normal-npm';
                hMesh.state = X.State.for2d();
                hMesh.label = 'lm-ghost-hblur';
                hContainer = new X.Container();
                hContainer.label = 'lm-ghost-h-c';
                hContainer.addChild(hMesh);
                fGeom = new X.Geometry({ attributes: { a_unitPos: { buffer: S.fxQuad, format: 'float32x2' } }, topology: 'triangle-strip' });
                fSh = new X.Shader({ glProgram: fProg, resources: { lmGhostF: fU, u_mask: emptySrc, u_hblur: emptySrc } });
                fMesh = new X.Mesh({ geometry: fGeom, shader: fSh });
                fMesh.blendMode = 'normal-npm';
                fMesh.state = X.State.for2d();
                fMesh.label = 'lm-ghost-final';
                var built: LmGhostGpuState = {
                    gpu: true,
                    readyFrame: -1,
                    maskRT: null,
                    hRT: null,
                    fbCanvas: existing && existing.fbCanvas ? existing.fbCanvas : null,
                    rect: new Float64Array(4),
                    maskB: maskB,
                    maskU: maskU,
                    hU: hU,
                    fU: fU,
                    hProg: hProg,
                    fProg: fProg,
                    hMesh: hMesh,
                    fMesh: fMesh,
                    maskContainer: maskContainer,
                    hContainer: hContainer
                };
                S.ghostMask = built;
                return built;
            } catch (e) {
                var maskSh = maskB && maskB.mesh ? maskB.mesh.shader : null;
                try { if (maskB && maskB.mesh && maskB.mesh.destroy) maskB.mesh.destroy(false); } catch (e1) { }
                try { if (hMesh && hMesh.destroy) hMesh.destroy(false); } catch (e2) { }
                try { if (fMesh && fMesh.destroy) fMesh.destroy(false); } catch (e3) { }
                try { if (maskSh && maskSh.destroy) maskSh.destroy(false); } catch (e4) { }
                try { if (hSh && hSh.destroy) hSh.destroy(false); } catch (e5) { }
                try { if (fSh && fSh.destroy) fSh.destroy(false); } catch (e6) { }
                try { if (maskB && maskB.geom && maskB.geom.destroy) maskB.geom.destroy(false); } catch (e7) { }
                try { if (hGeom && hGeom.destroy) hGeom.destroy(false); } catch (e8) { }
                try { if (fGeom && fGeom.destroy) fGeom.destroy(false); } catch (e9) { }
                try { if (maskB && maskB.buf && maskB.buf.destroy) maskB.buf.destroy(); } catch (e10) { }
                try { if (maskContainer && maskContainer.destroy) maskContainer.destroy({ children: false }); } catch (e11) { }
                try { if (hContainer && hContainer.destroy) hContainer.destroy({ children: false }); } catch (e12) { }
                try { if (hProg && hProg.destroy) hProg.destroy(false); } catch (e13) { }
                try { if (fProg && fProg.destroy) fProg.destroy(false); } catch (e14) { }
                return null;
            }
        },
        _lmPixiGhostCan(): boolean {
            var P = this._lmPixi as LmFxGhostState | null | undefined;
            if (!P || !P.fxOk || !P.fxProg || P.ink || !this._lmPixiActive()) return false;
            var gm = P.ghostMask;
            var isGpu = Boolean(gm && ((gm as LmGhostGpuState).gpu === true || (gm as LmGhostGpuState).hMesh));
            if (!isGpu && window.PIXI && P.fxQuad && !this._lmGhostMaskEnsure(P)) return false;
            return true;
        },
        _lmPixiGhostRaster(Ly, rect, discs, n, fillStyle, shadowColor, a, blur): boolean {
            var P = this._lmPixi as LmFxGhostState | null | undefined;
            if (!P || !Ly || !rect || rect.length < 4 || !discs || !(Number.isInteger(n) && n > 0 && n <= discs.length)) return false;
            if (!Number.isFinite(a) || !(a > 0) || !Number.isFinite(blur) || blur < 0) return false;
            if (!Number.isFinite(this.camX || 0) || !Number.isFinite(this.camY || 0)) return false;
            var W = P.canvas && P.canvas.width ? P.canvas.width : this.canvasWidth;
            var H = P.canvas && P.canvas.height ? P.canvas.height : this.canvasHeight;
            var cw = this.canvasWidth || W, ch = this.canvasHeight || H, s = this.scale || 1;
            var w = rect[2], h = rect[3];
            if (!Number.isFinite(rect[0]) || !Number.isFinite(rect[1]) ||
                !(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h) && w <= 4096 && h <= 4096 && w * h <= 16777216 &&
                W > 0 && H > 0 && Number.isFinite(W) && Number.isFinite(H) &&
                cw > 0 && ch > 0 && Number.isFinite(cw) && Number.isFinite(ch) && s > 0 && Number.isFinite(s))) return false;
            for (var v = 0; v < n; v++) {
                var vc = discs[v] && discs[v].circ;
                if (!vc || vc.length < 3 || !Number.isFinite(vc[0]) || !Number.isFinite(vc[1]) || !(vc[2] > 0 && Number.isFinite(vc[2]))) return false;
            }
            var G: LmGhostMaskState | null | undefined = P.ghostMask;
            if (!G) {
                G = { gpu: false, fbCanvas: null, readyFrame: -1 };
                P.ghostMask = G;
            }
            var cv = (G.fbCanvas as LmGhostCanvas | null | undefined) || (G.fbCanvas = document.createElement('canvas') as LmGhostCanvas);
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
                    var c = discs[i].circ!;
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
            var sp = this._lmPixiFxSprite(Ly, cv as unknown as LmFxPicture, false);
            if (!sp) return false;
            sp.x = rect[0] / dx;
            sp.y = rect[1] / dy;
            sp.width = w / dx;
            sp.height = h / dy;
            sp.alpha = 1;
            this._lmPxAdd(Ly.c, sp);
            return true;
        },
        _lmPixiGhostMaskQueue(Ly, discs, n, c, sh, a, blur, fillStyle, shadowColor): boolean {
            var P = this._lmPixi as LmFxGhostState | null | undefined, X = window.PIXI as LmPixiApi | undefined;
            if (!P || !P.canvas || !Ly || !discs || !(Number.isInteger(n) && n > 0 && n <= discs.length)) return false;
            if (!c || !sh || !Number.isFinite(a) || !(a > 0) || !Number.isFinite(blur) || blur < 0) return false;
            var W = P.canvas.width, H = P.canvas.height;
            var cw = this.canvasWidth || W, ch = this.canvasHeight || H, s = this.scale || 1;
            if (!(W > 0 && H > 0 && Number.isFinite(W) && Number.isFinite(H) &&
                cw > 0 && ch > 0 && Number.isFinite(cw) && Number.isFinite(ch) &&
                s > 0 && Number.isFinite(s) && Number.isFinite(this.camX || 0) && Number.isFinite(this.camY || 0))) return false;
            for (var vi = 0; vi < n; vi++) {
                var vp = discs[vi] && discs[vi].circ;
                if (!vp || vp.length < 3 || !Number.isFinite(vp[0]) || !Number.isFinite(vp[1]) || !(vp[2] > 0 && Number.isFinite(vp[2]))) return false;
            }
            var G = this._lmGhostMaskEnsure(P);
            var rect = (G && G.rect) || (this._lmGhostRectTmp || (this._lmGhostRectTmp = new Float64Array(4)));
            if (!this._lmGhostMaskRect(discs, n, blur, rect)) return true;
            var x0 = rect[0], y0 = rect[1], w = rect[2], h = rect[3];
            var maxTex = this._lmRawGlMaxTex(P.gl) || 4096;
            if (!G || !X || blur > 40 || w > maxTex || h > maxTex || 8 * w * h > 67108864) {
                return this._lmPixiGhostRaster(Ly, rect, discs, n, fillStyle, shadowColor, a, blur);
            }
            var oldM = G.maskRT, oldH = G.hRT;
            var needAlloc = !oldM || !oldH || oldM.destroyed || oldH.destroyed ||
                !oldM.source || !oldH.source ||
                oldM.source.pixelWidth !== w || oldM.source.pixelHeight !== h ||
                oldH.source.pixelWidth !== w || oldH.source.pixelHeight !== h;
            if (needAlloc) {
                var newM: LmGhostRenderTarget | null = null, newH: LmGhostRenderTarget | null = null;
                var prevHMask = G.hMesh.shader.resources['u_mask'];
                var prevFMask = G.fMesh.shader.resources['u_mask'];
                var prevFHBlur = G.fMesh.shader.resources['u_hblur'];
                try {
                    newM = X.RenderTexture.create({ width: w, height: h, resolution: 1 });
                    newH = X.RenderTexture.create({ width: w, height: h, resolution: 1 });
                    if (!newM || !newH || !newM.source || !newH.source) throw new Error('ghost render texture source missing');
                    if (newM.source.style) {
                        newM.source.style.scaleMode = 'linear';
                        newM.source.style.addressMode = 'clamp-to-edge';
                    }
                    if (newH.source.style) {
                        newH.source.style.scaleMode = 'linear';
                        newH.source.style.addressMode = 'clamp-to-edge';
                    }
                    G.hMesh.shader.resources['u_mask'] = newM.source;
                    G.fMesh.shader.resources['u_mask'] = newM.source;
                    G.fMesh.shader.resources['u_hblur'] = newH.source;
                    G.maskRT = newM;
                    G.hRT = newH;
                } catch (e) {
                    try { G.hMesh.shader.resources['u_mask'] = prevHMask; } catch (r1) { }
                    try { G.fMesh.shader.resources['u_mask'] = prevFMask; } catch (r2) { }
                    try { G.fMesh.shader.resources['u_hblur'] = prevFHBlur; } catch (r3) { }
                    G.maskRT = oldM;
                    G.hRT = oldH;
                    try { if (newM && !newM.destroyed && newM.destroy) newM.destroy(true); } catch (e1) { }
                    try { if (newH && !newH.destroyed && newH.destroy) newH.destroy(true); } catch (e2) { }
                    return this._lmPixiGhostRaster(Ly, rect, discs, n, fillStyle, shadowColor, a, blur);
                }
                try { if (oldM && !oldM.destroyed && oldM.destroy) oldM.destroy(true); } catch (e3) { }
                try { if (oldH && !oldH.destroyed && oldH.destroy) oldH.destroy(true); } catch (e4) { }
            } else {
                try {
                    if (G.hMesh.shader.resources['u_mask'] !== oldM!.source) G.hMesh.shader.resources['u_mask'] = oldM!.source;
                    if (G.fMesh.shader.resources['u_mask'] !== oldM!.source) G.fMesh.shader.resources['u_mask'] = oldM!.source;
                    if (G.fMesh.shader.resources['u_hblur'] !== oldH!.source) G.fMesh.shader.resources['u_hblur'] = oldH!.source;
                } catch (e5) {
                    return this._lmPixiGhostRaster(Ly, rect, discs, n, fillStyle, shadowColor, a, blur);
                }
            }
            var S = P as LmFxGhostState;
            var dx = W / cw, dy = H / ch;
            var v = G.maskU.uniforms;
            (v['u_viewCenter'] as Float32Array)[0] = this.camX + ((x0 + w * 0.5) / dx - cw * 0.5) / s;
            (v['u_viewCenter'] as Float32Array)[1] = this.camY + ((y0 + h * 0.5) / dy - ch * 0.5) / s;
            (v['u_viewScale'] as Float32Array)[0] = 2 * s * dx / w;
            (v['u_viewScale'] as Float32Array)[1] = 2 * s * dy / h;
            v['u_px'] = s * dx;
            v['u_pad'] = 1 / (v['u_px'] as number);
            G.maskU.update();
            // The mask still unions coverage before ghost alpha is applied. In 3D it also carries
            // the premultiplied surface colour, using the existing linked food sphere program.
            var f3 = this._lm3dFoodProg(P as unknown as LmPixiWorldState);
            var maskMesh = G.maskB.mesh;
            if (f3 || G.maskSh3) {
                if (!G.maskSh0) G.maskSh0 = maskMesh.shader;
                if (f3 && !G.maskSh3) {
                    try { G.maskSh3 = new X.Shader({ glProgram: f3, resources: { lmDisc: G.maskU } }); }
                    catch (e) { f3 = null; }
                }
                maskMesh.shader = f3 && G.maskSh3 ? G.maskSh3 : G.maskSh0;
            }
            maskMesh.shader.resources['lmDisc'] = G.maskU;
            var lit = !!(f3 && G.maskSh3 && maskMesh.shader === G.maskSh3);
            var B = G.maskB, need = n * 7;
            if (B.data.length < need) B.data = new Float32Array(Math.max(need, B.data.length * 2));
            for (var i = 0; i < n; i++) {
                var p = discs[i].circ!, o = i * 7, d = B.data;
                d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2];
                d[o + 3] = lit ? c[0] : 1; d[o + 4] = lit ? c[1] : 1; d[o + 5] = lit ? c[2] : 1; d[o + 6] = 1;
            }
            B.n = n;
            if (B.buf.data !== B.data) B.buf.data = B.data;
            else B.buf.update(need * 4);
            B.geom.instanceCount = n;
            var sigma = blur * 0.5, rad = blur > 0 ? Math.min(80, Math.ceil(4 * sigma)) : 0;
            var hu = G.hU.uniforms;
            (hu['u_inv'] as Float32Array)[0] = 1 / w; (hu['u_inv'] as Float32Array)[1] = 1 / h;
            hu['u_sigma'] = sigma; hu['u_radius'] = rad;
            G.hU.update();
            var fu = G.fU.uniforms;
            (fu['u_rect'] as Float32Array)[0] = x0; (fu['u_rect'] as Float32Array)[1] = y0; (fu['u_rect'] as Float32Array)[2] = w; (fu['u_rect'] as Float32Array)[3] = h;
            (fu['u_viewport'] as Float32Array)[0] = W; (fu['u_viewport'] as Float32Array)[1] = H;
            (fu['u_inv'] as Float32Array)[0] = 1 / w; (fu['u_inv'] as Float32Array)[1] = 1 / h;
            fu['u_sigma'] = sigma; fu['u_radius'] = rad;
            fu['u_lit'] = lit ? 1 : 0;
            var ba = c[3] * a;
            (fu['u_body'] as Float32Array)[0] = c[0]; (fu['u_body'] as Float32Array)[1] = c[1]; (fu['u_body'] as Float32Array)[2] = c[2]; (fu['u_body'] as Float32Array)[3] = ba;
            (fu['u_shadow'] as Float32Array)[0] = sh[0]; (fu['u_shadow'] as Float32Array)[1] = sh[1]; (fu['u_shadow'] as Float32Array)[2] = sh[2]; (fu['u_shadow'] as Float32Array)[3] = sh[3] * ba;
            G.fU.update();
            G.readyFrame = S.frameN || 0;
            this._lmPxAdd(Ly.c, G.fMesh);
            return true;
        },
        _lmPixiGhostMaskPresent(P: LmPixiState | LmFxGhostState): void {
            var S = P as LmFxGhostState;
            var G = S.ghostMask;
            if (!S.renderer || !G || G.readyFrame !== S.frameN) return;
            var gpu = G as LmGhostGpuState;
            if (!gpu.maskContainer || !gpu.hContainer || !gpu.maskRT || !gpu.hRT ||
                gpu.maskContainer.destroyed || gpu.hContainer.destroyed || gpu.maskRT.destroyed || gpu.hRT.destroyed ||
                !gpu.hMesh || !gpu.fMesh || gpu.hMesh.destroyed || gpu.fMesh.destroyed ||
                !gpu.maskB || !gpu.maskB.mesh || gpu.maskB.mesh.destroyed) return;
            /* one GPU scope for both passes while clientProfiler.gpu captures (render-pixi-gl.js _lmTimerBegin; off: one read) */
            var cpg = window.clientProfiler, gq = cpg && (cpg.gpuOn || S.timerQ) ? this._lmTimerBegin(S, 'ghost') : -1;
            var _fzGh = cpg && cpg.freeze, _fzGhTok = 0, _fzGhFail = false;
            try { if (_fzGh && (_fzGh.diagnosticOnly || _fzGh.on) && _fzGh.enterScope) _fzGhTok = _fzGh.enterScope(49, 0); } catch (eSc) { }
            try {
                S.renderer.render({ container: gpu.maskContainer, target: gpu.maskRT, clear: true, clearColor: [0, 0, 0, 0] });
                S.renderer.render({ container: gpu.hContainer, target: gpu.hRT, clear: true, clearColor: [0, 0, 0, 0] });
            } catch (eGh) { _fzGhFail = true; throw eGh; }
            finally { try { if (_fzGh && _fzGh.leaveScope) _fzGh.leaveScope(_fzGhTok, _fzGhFail); } catch (eScE) { } }
            if (gq >= 0) this._lmTimerEnd(S, gq);
        },
        /* Retired own-cell outlines: compatibility methods for older callers. */
        _lmPixiMbRings(): void { },
        _lmPixiRingOne(_cell: LmCell): void { },
        /* drawPixiBubbleBatchCursor with PixiJS: the same instances (_lmBubblePack) in a bubble
         * mesh over the cells */
        drawPixiBubbles(players, cursorX, cursorY, colorHex, alphaVal): boolean {
            var c = this._lmPixiCtxFor(4) as unknown as LmFxRuntimeContext | null;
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
        /* drawPixiLineBatch with PixiJS: the same instances (_lmLinePack) in a line mesh over the cells */
        drawPixiLines(players, cursorX, cursorY, colorHex, alphaVal, lineWidth): boolean {
            var c = this._lmPixiCtxFor(4) as unknown as LmFxRuntimeContext | null;
            if (!c) return false;
            c._close();
            var width = this._lmOverlayPositive(lineWidth, 4);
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
