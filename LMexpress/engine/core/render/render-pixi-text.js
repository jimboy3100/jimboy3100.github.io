/* render-pixi-text.js — branch pixi-renderer: nicks, mass, merge timer and the per-cell marks
 * (teammate indicator, chat bubble, FB badge, special effects) drawn by PixiJS. The text pass
 * itself is the WebGL one (_lmTextPassCells, drawWebGLCellText, _lmGlMarks, _lmGlMerge): the
 * mod's own rasterizer (_lmRasterText, _lmRasterImage) and label atlas (_lmTextAtlas*), its pages
 * as PixiJS texture array sources (_lmPixiTexArray) filled on the GPU as on WebGL. Each batch
 * _lmTextFlush would draw becomes one Mesh of this frame with the atlas GLSL (_lmGlslTextAtlas)
 * and the batch's instances, drawn after the bodies with the depth test LEQUAL and no depth
 * writes, as the WebGL pass. A label that would need its own texture (atlas full or out of GPU
 * memory) keeps the frame on Canvas2D.
 */
(function () {
    var drawRender = window.drawRender = window.legendmod2 = (window.drawRender || {});

    window._lmMergeDescriptors(drawRender, {
        /* the label layer, made once with the renderer (_lmPixiBuild); the text state of initWebGL
         * that the pass needs (caches, raster canvas, instance array) when no gl made it */
        _lmPixiTextBuild(P) {
            var X = window.PIXI;
            var banks = this.glTextAtlasBanks = this.glTextAtlasBanks || 8;
            if (!this.glTextAtlasData) {
                this.glTextAtlasMax = 1024;
                this.glTextAtlasData = new Float32Array(this.glTextAtlasMax * 11);
            }
            this._lmPixiTextReset();
            if (!this._textCanvas) {
                this._textCanvas = document.createElement('canvas');
                this._textCtx = this._textCanvas.getContext('2d');
            }
            var G = this._lmGlslTextAtlas(banks);
            P.textProg = new X.GlProgram({ vertex: G.vs, fragment: G.fs, name: 'lm-text' });
            P.textQuad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            /* samplers of banks not made yet (an incomplete array texture would draw nothing) */
            P.textNone = new X.TextureSource({ width: 1, height: 1, arrayLayerCount: 1, format: 'rgba8unorm', viewDimension: '2d-array', dimensions: '2d', autoGarbageCollect: false });
            P.textSegs = [];
            P.textN = 0;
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
            this.glTextCache = new Map();
            this.glTextCacheMaxSize = 500;
            this._lmTextBytes = 0;
            this._lmMassTex = null;
            this._lmMassBytes = 0;
            this._lmTextAtlas = null;
        },
        _lmPixiTextReady() {
            var P = this._lmPixi;
            return !!(P && P.text && !P.lost && P.state === 'ready');
        },
        /* a w x h texture array of n layers made by PixiJS, and its GL texture for the label
         * atlas's GPU copies (_lmTextAtlasBank) */
        _lmPixiTexArray(w, h, n) {
            var P = this._lmPixi, X = window.PIXI;
            var src = new X.TextureSource({ width: w, height: h, arrayLayerCount: n, format: 'rgba8unorm', viewDimension: '2d-array', dimensions: '2d', autoGarbageCollect: false });
            var glt = P.renderer.texture.getGlSource(src);
            P.rawGl = true;
            return { src: src, tex: glt.texture };
        },
        /* one label mesh (instances: the 11 floats of glTextAtlasData); depth: tested LEQUAL without
         * writes (the cell pass), else not tested (the layers of render-pixi-fx.js) */
        _lmPixiTextMesh(P, depth) {
            var X = window.PIXI, cap = 256, data = new Float32Array(cap * 11);
            var buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset, format) { return { buffer: buf, format: format, stride: 44, offset: offset, instance: true }; };
            var geom = new X.Geometry({
                attributes: {
                    a_pos: { buffer: P.textQuad, format: 'float32x2' },
                    a_quad: inst(0, 'float32x4'),
                    a_offZ: inst(16, 'float32x2'),
                    a_rect: inst(24, 'float32x4'),
                    a_layer: inst(40, 'float32')
                },
                topology: 'triangle-strip'
            });
            geom.instanceCount = 0;
            var u = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_res: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_atlasInv: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_alpha: { value: 1, type: 'f32' }
            });
            var res = { lmText: u };
            for (var b = 0; b < (this.glTextAtlasBanks || 8); b++) res['u_atlas' + b] = P.textNone;
            var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: P.textProg, resources: res }) });
            /* the frame blend of the WebGL pass (_lmGlBlend 1), depth tested, no depth writes */
            m.blendMode = 'normal-npm';
            var st = X.State.for2d();
            st.depthTest = depth !== false;
            st.depthMask = false;
            m.state = st;
            m.label = 'lm-text';
            m.visible = false;
            P.parts.push(m);
            return { mesh: m, geom: geom, buf: buf, data: data, cap: cap, u: u };
        },
        /* _lmTextFlush with PixiJS: the n queued instances (alpha: that alpha, else the label
         * alpha) as the next label mesh of this frame, in the order of the batches: in the cell
         * pass, or in the layer of a stand-in context (P.textTo, render-pixi-fx.js) */
        _lmPixiTextSeg(n, alpha) {
            var P = this._lmPixi, a = this._lmTextAtlas;
            if (!P || !P.text || !a || !a.layers) return;
            var T = P.textTo, S;
            if (T) {
                S = T.segs[T.n] || (T.segs[T.n] = this._lmPixiTextMesh(P, false));
                T.n++;
                T.into.addChild(S.mesh);
            } else {
                var k = P.textN++;
                S = P.textSegs[k] || (P.textSegs[k] = this._lmPixiTextMesh(P, true));
                /* ordered mode (P7): the bodies of the run before these labels */
                this._lmPixiOrdBefore();
                P.textPool.addChild(S.mesh);
            }
            var src = this.glTextAtlasData.subarray(0, n * 11);
            if (S.cap < n) {
                S.cap = Math.max(n, S.cap * 2);
                S.data = new Float32Array(S.cap * 11);
                S.data.set(src);
                S.buf.data = S.data;
            } else {
                S.data.set(src);
                S.buf.update(n * 44);
            }
            S.geom.instanceCount = n;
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
            u.u_alpha = alpha >= 0 ? alpha : defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0;
            S.u.update();
            var res = S.mesh.shader.resources;
            for (var b = 0, nb = this.glTextAtlasBanks || 8; b < nb; b++) {
                var bk = a.banks[b] || a.banks[0];
                var want = (bk && bk.src) || P.textNone;
                if (res['u_atlas' + b] !== want) res['u_atlas' + b] = want;
            }
            S.mesh.visible = true;
        },
        /* the text pass with PixiJS (drawPixiCellScene, after the bodies): false when a label of
         * it could not be drawn (the frame goes to Canvas2D) */
        drawPixiTextPass(cellsArray, ord) {
            var P = this._lmPixi;
            if (!this._lmPixiTextReady()) return false;
            P.textN = 0;
            P.ringOneN = 0;
            P.textTo = null;
            /* the label meshes (and multibox rings, _lmPixiRingOne) of this pass in their order */
            P.textPool.removeChildren();
            this._lmPixiTextMiss = false;
            this._lmTextFrameBegin();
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
                /* (after a throw: what was staged still goes into its slots) */
                this._lmTextStageFlush();
                this._lmTextBatchOn = false;
                this._lmTextBatchN = 0;
                /* the atlas uploads were raw GL calls on PixiJS's context */
                if (P.rawGl) {
                    P.renderer.resetState();
                    P.rawGl = false;
                }
            }
            if (this._lmPixiTextMiss) {
                for (var i = 0; i < P.textSegs.length; i++) P.textSegs[i].mesh.visible = false;
                P.textPool.removeChildren();
                return false;
            }
            return true;
        }
    });
    window._lmCore_render_pixi_text = true;
})();
