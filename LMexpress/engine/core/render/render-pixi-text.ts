/* PixiJS label renderer: shared text atlas, standalone textures, ordered runs and frame-owned resources. The WebGL text pass supplies glyph instances; missing labels retain the Canvas2D fallback. */
(function () {
    var drawRender = window.drawRender = window.legendmod2 = (window.drawRender || {}) as DrawRender;

    window._lmMergeDescriptors(drawRender, {
        /* the label layer, made once with the renderer (_lmPixiBuild); the text state of initWebGL
         * that the pass needs (caches, raster canvas, instance array) when no gl made it */
        _lmPixiTextBuild(P) {
            var X = window.PIXI as LmPixiTextApi;
            var banks = this.glTextAtlasBanks = this.glTextAtlasBanks || 8;
            if (!this.glTextAtlasData) {
                this.glTextAtlasMax = 1024;
                this.glTextAtlasData = new Float32Array(this.glTextAtlasMax * 11);
            }
            this._lmPixiTextReset();
            if (!this._textCanvas) {
                this._textCanvas = document.createElement('canvas');
                this._textCtx = this._textCanvas.getContext('2d')!;
            }
            var G = this._lmGlslTextAtlas(banks);
            P.textProg = new X.GlProgram({ vertex: G.vs, fragment: G.fs, name: 'lm-text' });
            var OG = this._lmGlslTextOwn(G.vs);
            P.textOwnProg = new X.GlProgram({ vertex: OG.vs, fragment: OG.fs, name: 'lm-text-own' });
            P.textQuad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            /* samplers of banks not made yet (an incomplete array texture would draw nothing) */
            P.textNone = new X.TextureSource({ width: 1, height: 1, arrayLayerCount: 1, format: 'rgba8unorm', viewDimension: '2d-array', dimensions: '2d', autoGarbageCollect: false });
            P.textSegs = [];
            P.textN = 0;
            P.textOwnSegs = [];
            P.textOwnN = 0;
            /* the depth test of the WebGL text pass: LEQUAL (a label on its own body's depth);
             * PixiJS keeps the GL default LESS and never sets the function itself */
            var layer = P.layers.text;
            layer.addChild(new X.RenderContainer({ render: function (r) { r.gl.depthFunc(r.gl.LEQUAL); } }));
            P.textPool = new X.Container();
            layer.addChild(P.textPool);
            layer.addChild(new X.RenderContainer({ render: function (r) { r.gl.depthFunc(r.gl.LESS); } }));
            P.text = true;
        },
        /* the text caches of a new context (initWebGL does the same for gl) */
        _lmPixiTextReset() {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            if (this._lmTextIdleTimer) clearTimeout(this._lmTextIdleTimer);
            this._lmTextIdleTimer = 0;
            this._lmTextIdleDraining = false;
            var freeMap = function (map: ReadonlyMap<unknown, LmTextEntry> | null, self: DrawRender) {
                if (!map) return;
                map.forEach(function (e) {
                    if (e && (e.pxSrc || e.tex)) self._lmTextOwnFree!(e);
                });
            };
            freeMap(this.glTextCache, this);
            freeMap(this._lmMassTex, this);
            if (P) {
                P.textOwnPreparing = false;
                this._lmPixiOwnRetire!(P);
                P.textEpochF = -1;
                P.textEpochError = null;
                P.textBadFrame = -1;
            }
            this._lmTextStageBad = null;
            /* the PixiJS sources of the atlas banks are destroyed (else they stay in PixiJS's texture
             * list); raw GL textures of a lost or dropped context go with it */
            var a = this._lmTextAtlas, bk = a && a.banks;
            if (bk) for (var i = 0; i < bk.length; i++) { try { if (bk[i] && bk[i].src) bk[i].src!.destroy(); } catch (e) { } }
            this.glTextCache = new Map();
            this.glTextCacheMaxSize = 500;
            this._lmTextBytes = 0;
            this._lmMassTex = null;
            this._lmMassBytes = 0;
            this._lmTextAtlas = null;
        },
        _lmTextOwnFree(e) {
            if (!e) return;
            if (e.pxSrc) {
                var P = this._lmPixi as LmPixiTextState | null | undefined, src = e.pxSrc;
                e.pxSrc = null;
                if (P && e.pxGen === (this._lmGlGen || 0) && P.textOwnPreparing && e.pxPinned === P.frameN) {
                    (P.textOwnRetire || (P.textOwnRetire = [])).push(src);
                } else {
                    try { src.destroy(); } catch (err) { }
                }
                e.pxPinned = -1;
            } else if (e.tex) {
                var gl = this._lmTextGl();
                if (gl && !(gl.isContextLost && gl.isContextLost())) gl.deleteTexture(e.tex);
            }
            e.tex = null;
        },
        _lmPixiOwnRetire(P) {
            if (!P || !P.textOwnRetire || !P.textOwnRetire.length) return;
            while (P.textOwnRetire.length) {
                var src = P.textOwnRetire.pop();
                try { if (src && !src.destroyed) src.destroy(); } catch (err) { }
            }
        },
        _lmPixiTextOwnPut(e, w, h, at, stage) {
            var P = this._lmPixi as LmPixiTextState | null | undefined, X = window.PIXI as LmPixiTextApi, gl = this._lmTextGl();
            if (!P || !gl || P.lost || !(w > 0 && h > 0)) return false;
            var gen = this._lmGlGen || 0;
            var reuse = !!(e.pxSrc && e.tex && e.pxGen === gen && e.pxW === w && e.pxH === h && e.pxPinned !== P.frameN);
            var src = reuse ? e.pxSrc : null, tex = reuse ? e.tex : null;
            var pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
            var unit = gl.getParameter(gl.ACTIVE_TEXTURE);
            var fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
            var binding: WebGLTexture | null = null, changedUnit = false, written = false, restored = true;
            try {
                gl.activeTexture(gl.TEXTURE0);
                changedUnit = true;
                binding = gl.getParameter(gl.TEXTURE_BINDING_2D);
                if (!reuse) {
                    src = new X.TextureSource({
                        width: w, height: h, format: 'rgba8unorm',
                        viewDimension: '2d', dimensions: '2d', autoGarbageCollect: false
                    });
                    tex = P.renderer.texture.getGlSource(src).texture;
                    if (!tex) throw new Error('own text allocation failed');
                }
                gl.bindTexture(gl.TEXTURE_2D, tex!);
                if (!reuse) {
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                }
                if (stage) {
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage.fb);
                    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, at![2], at![3], w, h);
                } else {
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!this._lmUpPremul);
                    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this._textCanvas);
                }
                if (gl.isContextLost && gl.isContextLost()) throw new Error('own text context lost');
                written = true;
            } catch (err) {
                written = false;
            } finally {
                /* every restore is tried; one that throws fails the upload (#74 B4): the GL state the
                 * frame goes on with is not known then */
                try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); } catch (e2) { restored = false; }
                try { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); } catch (e2) { restored = false; }
                if (changedUnit) { try { gl.bindTexture(gl.TEXTURE_2D, binding); } catch (e2) { restored = false; } }
                try { gl.activeTexture(unit); } catch (e2) { restored = false; }
                P.rawGl = true;
            }
            if (written && restored) {
                /* published only now: the entry's previous texture goes once the new one is complete */
                if (!reuse) {
                    this._lmTextOwnFree!(e);
                    e.pxSrc = src!; e.tex = tex!; e.pxGen = gen;
                    e.pxW = w; e.pxH = h; e.pxPinned = -1;
                }
                return true;
            }
            /* failed: a fresh texture is destroyed and the entry keeps the one it had; a reused one
             * may hold half its pixels, so the entry loses it */
            if (!reuse) { if (src) { try { src.destroy(); } catch (e2) { } } } else this._lmTextOwnFree!(e);
            return false;
        },
        _lmPixiTextOwnQuad(e, x, y, hw, hh, oy, z, alpha) {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            if (!P || !P.textOwnProg || !e.pxSrc || !e.tex || e.pxGen !== (this._lmGlGen || 0) ||
                !(e.w > 0 && e.h > 0 && hw > 0 && hh > 0)) return false;
            var T = P.textTo, owner = P.textOwner;
            var a = alpha >= 0 ? alpha :
                owner ? owner.tAlpha :
                    defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1;
            if (this._lmTextBatchN) this._lmTextFlush(owner ? owner.tAlpha : undefined);
            if (!T) this._lmPixiOrdBefore();
            var pool, at;
            if (T) {
                pool = T.ownSegs || (T.ownSegs = []);
                at = T.ownN || 0;
                T.ownN = at + 1;
            } else {
                pool = P.textOwnSegs || (P.textOwnSegs = []);
                at = P.textOwnN || 0;
                P.textOwnN = at + 1;
            }
            var S = pool[at] || (pool[at] = this._lmPixiTextMesh(P, !T, e.pxSrc));
            var D = P.textOwnData || (P.textOwnData = new Float32Array(11));
            D[0] = x; D[1] = y; D[2] = hw; D[3] = hh; D[4] = oy; D[5] = z;
            D[6] = 0; D[7] = 0; D[8] = e.w; D[9] = e.h;
            D[10] = e.premul ? -1 : 0;
            S.base = this._lmPxArenaPut(S.A, D, 0, 1);
            S.n = 1;
            var u = S.u.uniforms, s = this.scale || 1;
            u.u_viewCenter[0] = this.camX; u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = (!T && this._lmPxFlip ? -2.0 : 2.0) * s / this.canvasHeight;
            u.u_res[0] = P.canvas.width; u.u_res[1] = P.canvas.height;
            u.u_atlasInv[0] = 1 / e.w; u.u_atlasInv[1] = 1 / e.h;
            u.u_alpha = a;
            S.u.update();
            if (S.shader.resources.u_own !== e.pxSrc) S.shader.resources.u_own = e.pxSrc;
            e.pxPinned = P.frameN!;
            this._lmPxAdd(T ? T.into : P.textPool, S.rc);
            if (!T && this._lmPxOrdOn && this._lmPxO) {
                var O = this._lmPxO, pad = 2 / (O.px || 1);
                O.tb = this._lmPxBoxPut(O.tb, O.tn, O.tu, x - hw - pad, y + oy - hh - pad, x + hw + pad, y + oy + hh + pad);
                O.tn++;
            }
            return true;
        },
        _lmPixiTextReady() {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            return !!(P && P.text && !P.lost && P.state === 'ready');
        },
        /* a w x h texture array of n layers made by PixiJS, and its GL texture for the label
         * atlas's GPU copies (_lmTextAtlasBank) */
        _lmPixiTexArray(w, h, n) {
            var P = this._lmPixi as LmPixiTextState | null | undefined, X = window.PIXI as LmPixiTextApi;
            var src = new X.TextureSource({ width: w, height: h, arrayLayerCount: n, format: 'rgba8unorm', viewDimension: '2d-array', dimensions: '2d', autoGarbageCollect: false });
            try {
                var glt = P!.renderer.texture.getGlSource(src);
                if (!glt || !glt.texture) throw new Error('Pixi texture array allocation failed');
                return { src: src, tex: glt.texture };
            } catch (e) {
                try { src.destroy(); } catch (cleanup) { }
                throw e;
            } finally { P!.rawGl = true; }
        },
        /* one label draw (instances: the 11 floats of glTextAtlasData, in the frame's label arena:
         * _lmPxArena); depth: tested LEQUAL without writes (the cell pass), else not tested (the
         * layers of render-pixi-fx.js) */
        _lmPixiTextMesh(P, depth, ownSrc) {
            var X = window.PIXI as LmPixiTextApi;
            var A = this._lmPxArena(P, 'text', 11, { a_quad: [0, 'float32x4'], a_offZ: [16, 'float32x2'], a_rect: [24, 'float32x4'], a_layer: [40, 'float32'] }, ['a_pos', P.textQuad]);
            var u = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_res: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_atlasInv: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_alpha: { value: 1, type: 'f32' }
            });
            var res: Record<string, LmPixiSource | LmPixiWorldUniformGroup<LmPixiTextUniforms>> = ownSrc ? { lmText: u, u_own: ownSrc } : { lmText: u };
            if (!ownSrc) for (var b = 0; b < (this.glTextAtlasBanks || 8); b++) res['u_atlas' + b] = P.textNone;
            /* the frame blend of the WebGL pass (_lmGlBlend 1: normal-npm), depth tested, no depth writes */
            var st = X.State.for2d();
            st.depthTest = depth !== false;
            st.depthMask = false;
            var D = this._lmPxRun(A, new X.Shader({ glProgram: ownSrc ? P.textOwnProg : P.textProg, resources: res }), st);
            (D as LmPixiTextRun).u = u;
            return D as LmPixiTextRun;
        },
        /* _lmTextFlush with PixiJS: the n queued instances (alpha: that alpha, else the label
         * alpha) as the next label mesh of this frame, in the order of the batches: in the cell
         * pass, or in the layer of a stand-in context (P.textTo, render-pixi-fx.js) */
        _lmPixiTextSeg(n, alpha) {
            var P = this._lmPixi as LmPixiTextState | null | undefined, a = this._lmTextAtlas;
            if (!(n > 0)) return;
            /* a positive batch needs the current atlas of PixiJS's live context with a source for
             * every bank its labels can name; else it fails closed (a miss, and a throw for the
             * scene's abort or the frame recovery) before any mesh, arena write or counter */
            var bks = a && a.banks, bad = bks ? bks.length : 0;
            while (bad > 0 && bks![bad - 1] && bks![bad - 1].src) bad--;
            if (!P || !P.text || P.lost || !a || !a.layers || a.gl !== P.gl || !a.banks.length || bad) {
                this._lmPixiTextMiss = true;
                throw new Error('native text atlas unavailable');
            }
            var T = P.textTo, S;
            if (T) {
                S = T.segs[T.n] || (T.segs[T.n] = this._lmPixiTextMesh(P, false));
                T.n++;
                this._lmPxAdd(T.into, S.rc);
            } else {
                var k = P.textN++;
                S = P.textSegs[k] || (P.textSegs[k] = this._lmPixiTextMesh(P, true));
                /* ordered mode (P7): the bodies of the run before these labels */
                this._lmPixiOrdBefore();
                this._lmPxAdd(P.textPool, S.rc);
            }
            S.base = this._lmPxArenaPut(S.A, this.glTextAtlasData, 0, n);
            S.n = n;
            var u = S.u.uniforms, s = this.scale || 1;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            /* (the replay filter of the ordered mode: into a texture, y up) */
            u.u_viewScale[1] = (!T && this._lmPxFlip ? -2.0 : 2.0) * s / this.canvasHeight;
            u.u_res[0] = P.canvas.width;
            u.u_res[1] = P.canvas.height;
            u.u_atlasInv[0] = 1 / a.w;
            u.u_atlasInv[1] = 1 / a.h;
            /* none: undefined >= 0 is false */
            u.u_alpha = alpha! >= 0 ? alpha! : defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0;
            S.u.update();
            var res = S.shader.resources;
            for (var b = 0, nb = this.glTextAtlasBanks || 8; b < nb; b++) {
                var bk = a.banks[b] || a.banks[0];
                var want = (bk && bk.src) || P.textNone;
                if (res['u_atlas' + b] !== want) res['u_atlas' + b] = want;
            }
        },
        /* Run shared atlas maintenance at most once per frame epoch before the first FX or cell atlas producer. */
        _lmPixiTextBeginOnce() {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            if (!P || !this._lmPixiTextReady()) return false;
            var f = P.frameN || 0;
            if (P.textEpochF !== f) {
                P.textEpochF = f;
                P.textEpochError = null;
                try {
                    if (typeof this._lmTextRecoverStage === 'function') this._lmTextRecoverStage();
                    this._lmTextFrameBegin();
                } catch (err) {
                    P.textEpochError = err || new Error('text maintenance failed');
                    this._lmPixiTextMiss = true;
                    throw P.textEpochError;
                }
            }
            if (P.textEpochError) throw P.textEpochError;
            return true;
        },
        /* the text pass with PixiJS (drawPixiCellScene, after the bodies): false when a label of
         * it could not be drawn (the frame goes to Canvas2D) */
        drawPixiTextPass(cellsArray, ord) {
            var P = this._lmPixi as LmPixiTextState | null | undefined;
            if (!this._lmPixiTextReady()) return false;
            P!.textN = 0;
            P!.textOwnN = 0;
            P!.ringOneN = 0;
            P!.textTo = null;
            P!.textOwner = null;
            /* the label meshes (and multibox rings, _lmPixiRingOne) of this pass in their order (the
             * last frame's that are not added again leave before the stage is drawn: _lmPxSettle) */
            this._lmPxRestart(P!, P!.textPool);
            this._lmPixiTextMiss = false;
            if (typeof this._lmPixiTextBeginOnce === 'function') {
                if (!this._lmPixiTextBeginOnce()) return false;
            } else this._lmTextFrameBegin();
            this._lmTextBatchN = 0;
            this._lmTextBatchOn = true;
            try {
                /* ordered mode (P7): with the bodies, in the cell order (render-pixi-cells.js) */
                this._lmPxOrdOn = !!ord;
                if (ord) this._lmPixiOrdPass(cellsArray);
                else {
                    this._lmTextPassCells(cellsArray);
                    this._lmTextFlush();
                }
            } finally {
                this._lmPxOrdOn = false;
                /* (after a throw: what was staged still goes into its slots; batch flags always clear even if flush throws) */
                try {
                    this._lmTextStageFlush();
                } finally {
                    this._lmTextBatchOn = false;
                    this._lmTextBatchN = 0;
                }
                /* the atlas uploads were raw GL calls on PixiJS's context */
                if (P!.rawGl) {
                    P!.renderer.resetState();
                    P!.rawGl = false;
                }
            }
            if (this._lmPixiTextMiss || P!.textBadFrame === P!.frameN) {
                this._lmPxRestart(P!, P!.textPool);
                return false;
            }
            return true;
        }
    });
    window._lmCore_render_pixi_text = true;
})();
