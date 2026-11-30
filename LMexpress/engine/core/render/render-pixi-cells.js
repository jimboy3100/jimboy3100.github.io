/* render-pixi-cells.js — branch pixi-renderer: the cell bodies, viruses and ejected mass drawn by
 * PixiJS. One Mesh with the instanced geometry of the WebGL batch (10 floats per cell, the layout
 * of initWebGL's glCellVAO), the same GLSL (_lmGlslCell) and the same instance writer
 * (_lmCellPack), so both backends draw one shader from one packer. The virus glow is a second
 * Mesh on the same geometry (u_glowPass 1, no depth writes), as the second draw of the batch.
 * The depth test keeps the batch's order (a_z: LM.cells small to large). Skins are phase P2: the
 * two skin samplers get a 1x1 placeholder array, and a cell with a skin keeps the frame on
 * Canvas2D (_lmCellPack noSkins, GLW.PIXI_TODO).
 */
(function () {
    var drawRender = window.drawRender = window.legendmod2 = (window.drawRender || {});

    window._lmMergeDescriptors(drawRender, {
        /* the body meshes, made once with the renderer (_lmPixiBuild) */
        _lmPixiCellsBuild(P) {
            var X = window.PIXI, G = this._lmGlslCell();
            /* the instance capacity of initWebGL's batch */
            P.cellMax = 8192;
            P.cellData = new Float32Array(P.cellMax * 10);
            var quad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            var ib = P.cellBuf = new X.Buffer({ data: P.cellData, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset, format) { return { buffer: ib, format: format, stride: 40, offset: offset, instance: true }; };
            var geom = P.cellGeom = new X.Geometry({
                /* the non-instanced quad first: PixiJS takes the vertex count from it */
                attributes: {
                    a_unitPos: { buffer: quad, format: 'float32x2' },
                    a_cellPos: inst(0, 'float32x2'),
                    a_radius: inst(8, 'float32'),
                    a_color: inst(12, 'float32x4'),
                    a_skinLayer: inst(28, 'float32'),
                    a_skinAlpha: inst(32, 'float32'),
                    a_z: inst(36, 'float32')
                },
                topology: 'triangle-strip'
            });
            geom.instanceCount = 0;
            var prog = new X.GlProgram({ vertex: G.vs, fragment: G.fs, name: 'lm-cell' });
            /* P2 puts the two 512 px skin arrays here */
            P.skinNone = new X.TextureSource({ width: 1, height: 1, arrayLayerCount: 1, format: 'rgba8unorm', viewDimension: '2d-array', dimensions: '2d', autoGarbageCollect: false });
            P.cellU = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_virusExtraRadius: { value: 0, type: 'f32' },
                u_contour: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_virusStrokeWidth: { value: 0, type: 'f32' },
                u_virusSpikesEnabled: { value: 0, type: 'f32' },
                u_virusSpikesRatio: { value: 0, type: 'f32' },
                u_virusSpikesSize: { value: 0, type: 'f32' },
                u_virusGlowEnabled: { value: 0, type: 'f32' },
                u_virusGlowSize: { value: 0, type: 'f32' },
                u_virusGlowColor: { value: new Float32Array(3), type: 'vec3<f32>' }
            });
            var mesh = function (glow) {
                var pass = new X.UniformGroup({ u_glowPass: { value: glow ? 1 : 0, type: 'f32' } });
                var sh = new X.Shader({ glProgram: prog, resources: { lmCell: P.cellU, lmPass: pass, u_skinArray: P.skinNone, u_skinArray2: P.skinNone } });
                var m = new X.Mesh({ geometry: geom, shader: sh });
                /* the batch's frame blend (_lmGlBlend 1: SRC_ALPHA into the premultiplied canvas; the
                 * mesh pipe takes the state's blend from the container) and its depth test (LESS,
                 * PixiJS's default function); the glow pass writes no depth */
                m.blendMode = 'normal-npm';
                var st = X.State.for2d();
                st.depthTest = true;
                st.depthMask = !glow;
                m.state = st;
                m.label = glow ? 'lm-cell-glow' : 'lm-cell';
                m.visible = false;
                P.layers.cells.addChild(m);
                P.parts.push(m);
                return m;
            };
            P.cells = mesh(false);
            P.cellsGlow = mesh(true);
            /* the skins (P2): the GPU skin upload program and the first texture array on PixiJS's context */
            P.skins = true;
            this._lmPixiSkinsMake();
        },
        /* the skin upload program of this context and the first skin texture array (a PixiJS texture
         * array source, _lmGlSkinArrayMake); the upload queue and layers are the WebGL ones */
        _lmPixiSkinsMake() {
            var P = this._lmPixi, gl = /** @type {WebGL2RenderingContext} */ (this._lmSkinGl());
            if (!gl) return;
            if (!this._lmSkinPut || this._lmSkinPutGl !== gl) {
                this.initWebGLSkinPut(gl, this._lmGlLinkProgram);
                this._lmSkinPutGl = gl;
            }
            this._lmGlSkinArrayMake(gl);
            P.renderer.resetState();
            P.rawGl = false;
        },
        /* a restored context: the arrays and the upload program are made again (next frame) */
        _lmPixiSkinsReset() {
            this.glSkinArray = null;
            this.glSkinArray2 = null;
            this._lmSkinSrc = null;
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            this._glSkinLayers = null;
            this._lmSkinPut = null;
        },
        /* renderFrame's cell scene with PixiJS: the bodies of the GPU cells (_webglRendered /
         * _webglZ set as drawWebGLCellBatch sets them, so Cell.draw skips their bodies). false:
         * the whole frame goes to Canvas2D (flags reset; GLW.PIXI_TODO for a skin). */
        drawPixiCellScene(cellsArray) {
            var P = this._lmPixi;
            if (!P || !P.cells || !this._lmPixiActive() || !cellsArray || !cellsArray.length) return false;
            var t0 = performance.now();
            /* skins only once the arrays are there (_lmPixiSkinsMake) */
            var n = this._lmCellPack(cellsArray, P.cellData, P.cellMax, !this.glSkinArray);
            if (n < 0) {
                if (this._lmPackNoSkin) this._lmGlWhy = this.GLW.PIXI_TODO;
                return false;
            }
            if (n === 0) return true;
            /* the labels and marks of these cells (render-pixi-text.js); one it cannot draw: Canvas2D */
            if (this._lmPixiTextReady() && !this.drawPixiTextPass(cellsArray)) {
                this._lmGlWhy = this.GLW.PIXI_TODO;
                return false;
            }
            var U = this._lmCellU, s = U.viewScale, u = P.cellU.uniforms;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = 2.0 * s / this.canvasHeight;
            u.u_virusExtraRadius = U.virusExtraRadius;
            u.u_contour[0] = U.contour[0];
            u.u_contour[1] = U.contour[1];
            u.u_virusStrokeWidth = U.virusStrokeWidth;
            u.u_virusSpikesEnabled = U.virusSpikesOn;
            u.u_virusSpikesRatio = U.virusSpikesRatio;
            u.u_virusSpikesSize = U.virusSpikesSize;
            u.u_virusGlowEnabled = U.virusGlowOn;
            u.u_virusGlowSize = U.virusGlowSize;
            u.u_virusGlowColor[0] = U.virusGlowRGB[0];
            u.u_virusGlowColor[1] = U.virusGlowRGB[1];
            u.u_virusGlowColor[2] = U.virusGlowRGB[2];
            P.cellU.update();
            /* the skin arrays as the two samplers of both meshes (a placeholder while there is none) */
            var ss = this._lmSkinSrc, s0 = (ss && ss[0]) || P.skinNone, s1 = (ss && ss[1]) || s0;
            for (var k = 0; k < 2; k++) {
                var res = (k ? P.cellsGlow : P.cells).shader.resources;
                if (res.u_skinArray !== s0) res.u_skinArray = s0;
                if (res.u_skinArray2 !== s1) res.u_skinArray2 = s1;
            }
            P.cellBuf.update(n * 40);
            P.cellGeom.instanceCount = n;
            P.cells.visible = true;
            P.cellsGlow.visible = !!(U.virusGlowOn && U.virusGlowSize > 0);
            if (window.clientProfiler) window.clientProfiler.recordWebGL(performance.now() - t0);
            return true;
        }
    });
    window._lmCore_render_pixi_cells = true;
})();
