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
            this._lmPixiJellyBuild(P);
            this._lmPixiBandsBuild(P);
            /* the skins (P2): the GPU skin upload program and the first texture array on PixiJS's context */
            P.skins = true;
            this._lmPixiSkinsMake();
        },
        /* The jelly meshes (P4): the fill and band programs of initWebGLJellyRenderer (_lmGlslJelly) on
         * the vertex and index arrays _lmJellyPack writes (the layouts of glJellyVAO / glJellyStrokeVAO:
         * 11 floats position, uv, colour, skin layer, skin alpha, z; 7 floats position, colour, z), drawn
         * after the circle meshes with the depth function LEQUAL (a body's own band over it), the bands
         * without depth writes, as the WebGL jelly submit */
        _lmPixiJellyBuild(P) {
            var X = window.PIXI, G = this._lmGlslJelly(), self = this;
            /* the arrays without gl: ensureWebGLJellyCapacity makes them at their first sizes */
            this.glJellyStride = 11;
            this.glJellyStrokeStride = 7;
            this.glJellyVertexCapacity = this.glJellyStrokeVertexCapacity = this.glJellyIndexCapacity = this.glJellyStrokeIndexCapacity = this.glJellyDrawCapacity = 0;
            this._glJellyIdxCells = 0;
            this.ensureWebGLJellyCapacity(1, 1, 1, 1, 1);
            P.jellyU = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            var make = function (stroke) {
                var vb = new X.Buffer({ data: stroke ? self.glJellyStrokeVertexData : self.glJellyVertexData, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
                var ib = new X.Buffer({ data: stroke ? self.glJellyStrokeIndexData : self.glJellyIndexData, usage: X.BufferUsage.INDEX | X.BufferUsage.COPY_DST });
                var at = function (offset, format) { return { buffer: vb, format: format, stride: stroke ? 28 : 44, offset: offset }; };
                var attrs = stroke ? { a_position: at(0, 'float32x2'), a_color: at(8, 'float32x4'), a_z: at(24, 'float32') } :
                    { a_position: at(0, 'float32x2'), a_uv: at(8, 'float32x2'), a_color: at(16, 'float32x4'), a_skinLayer: at(32, 'float32'), a_skinAlpha: at(36, 'float32'), a_z: at(40, 'float32') };
                var geom = new X.Geometry({ attributes: attrs, indexBuffer: ib, topology: 'triangle-list' });
                var res = { lmJelly: P.jellyU };
                if (!stroke) {
                    res.u_skinArray = P.skinNone;
                    res.u_skinArray2 = P.skinNone;
                }
                var prog = new X.GlProgram({ vertex: stroke ? G.strokeVs : G.fillVs, fragment: stroke ? G.strokeFs : G.fillFs, name: stroke ? 'lm-jelly-band' : 'lm-jelly' });
                var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: prog, resources: res }) });
                /* the frame blend (_lmGlBlend 1), depth tested; bands write no depth */
                m.blendMode = 'normal-npm';
                var st = X.State.for2d();
                st.depthTest = true;
                st.depthMask = !stroke;
                m.state = st;
                m.label = stroke ? 'lm-jelly-band' : 'lm-jelly';
                m.visible = false;
                P.parts.push(m);
                return { mesh: m, geom: geom, vb: vb, ib: ib };
            };
            var layer = P.layers.cells;
            layer.addChild(new X.RenderContainer({ render: function (r) { r.gl.depthFunc(r.gl.LEQUAL); } }));
            P.jellyFill = make(false);
            P.jellyBand = make(true);
            layer.addChild(P.jellyFill.mesh);
            layer.addChild(P.jellyBand.mesh);
            layer.addChild(new X.RenderContainer({ render: function (r) { r.gl.depthFunc(r.gl.LESS); } }));
            P.jelly = true;
        },
        /* The opponent-colour bands of the GPU cells (_lmOppBand), which Cell.draw strokes on #canvas under
         * every GPU body: one instanced draw of the helper ring GLSL (_lmGlslHelperRings, solid, a band
         * of 10 just outside the drawn radius, alpha 0.45) in the layer above the #canvas bridge, so
         * #canvas holds less to upload. Canvas2D blending (normal-npm), not gridGl's look. */
        _lmPixiBandsBuild(P) {
            var X = window.PIXI, G = this._lmGlslHelperRings();
            P.bandData = new Float32Array(1024 * 8);
            P.bandBuf = new X.Buffer({ data: P.bandData, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset, format) { return { buffer: P.bandBuf, format: format, stride: 32, offset: offset, instance: true }; };
            P.bandGeom = new X.Geometry({
                attributes: { a_unitPos: { buffer: P.ringQuad, format: 'float32x2' }, a_cellPos: inst(0, 'float32x2'), a_radius: inst(8, 'float32'), a_color: inst(12, 'float32x4'), a_thickness: inst(28, 'float32') },
                topology: 'triangle-strip'
            });
            P.bandGeom.instanceCount = 0;
            P.bandU = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            var m = P.bands = new X.Mesh({ geometry: P.bandGeom, shader: new X.Shader({ glProgram: new X.GlProgram({ vertex: G.vs, fragment: G.solid, name: 'lm-opp-band' }), resources: { lmBand: P.bandU } }) });
            m.blendMode = 'normal-npm';
            m.state = X.State.for2d();
            m.label = 'lm-opp-band';
            m.visible = false;
            P.layers.bands.addChild(m);
            P.parts.push(m);
        },
        /* the bands of this frame's GPU cells (jelly: their size, the fixed batch: its drawn radius) */
        _lmPixiBands(cellsArray, jelly) {
            var P = this._lmPixi, d = P.bandData, n = 0, frame = this._glSkinFrame;
            for (var i = 0; i < cellsArray.length; i++) {
                var c = cellsArray[i];
                if (!c || !c._webglRendered) continue;
                var col = this._lmOppBand(c);
                if (!col) continue;
                if ((n + 1) * 8 > d.length) {
                    var g = new Float32Array(d.length * 2);
                    g.set(d);
                    d = P.bandData = g;
                }
                var rgb = this.parseWebGLOverlayColor(col, '#ffffff'), outer = (jelly ? c.size : (c._lmGpuR || c.size)) + 10, o = n * 8;
                d[o] = c.x; d[o + 1] = c.y; d[o + 2] = outer;
                d[o + 3] = rgb[0]; d[o + 4] = rgb[1]; d[o + 5] = rgb[2]; d[o + 6] = 0.45;
                d[o + 7] = 10 / outer;
                n++;
            }
            /* Cell.draw leaves them out in this frame */
            this._lmOppBandsAt = frame;
            if (!n) return;
            if (P.bandBuf.data !== d) P.bandBuf.data = d;
            else P.bandBuf.update(n * 32);
            P.bandGeom.instanceCount = n;
            var s = this.scale || 1, u = P.bandU.uniforms;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = 2.0 * s / this.canvasHeight;
            P.bandU.update();
            P.bands.visible = true;
        },
        /* the jelly frame _lmJellyPack wrote: vertices, the index lists that changed (all of them in a
         * new array), the draw sizes */
        _lmPixiJellySubmit(P) {
            var J = this._lmJellyU, r = J.idx, s = J.viewScale;
            var put = function (buf, data, bytes) {
                if (buf.data !== data) buf.data = data;
                else if (bytes > 0) buf.update(bytes);
            };
            put(P.jellyFill.vb, this.glJellyVertexData, this._glJellyVertexCount * this.glJellyStride * 4);
            put(P.jellyFill.ib, this.glJellyIndexData, r.fillTo > r.fillFrom ? r.fillTo * 4 : 0);
            P.jellyFill.geom.indexCount = r.fillTotal;
            P.jellyFill.mesh.visible = r.fillTotal > 0;
            if (this._glJellyStrokeVertexCount > 0) {
                put(P.jellyBand.vb, this.glJellyStrokeVertexData, this._glJellyStrokeVertexCount * this.glJellyStrokeStride * 4);
                put(P.jellyBand.ib, this.glJellyStrokeIndexData, r.strokeTo > r.strokeFrom ? r.strokeTo * 4 : 0);
                P.jellyBand.geom.indexCount = r.strokeTotal;
                P.jellyBand.mesh.visible = r.strokeTotal > 0;
            }
            this._glJellyIdxCells = J.draws;
            var u = P.jellyU.uniforms;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = 2.0 * s / this.canvasHeight;
            P.jellyU.update();
            var ss = this._lmSkinSrc, s0 = (ss && ss[0]) || P.skinNone, s1 = (ss && ss[1]) || s0, res = P.jellyFill.mesh.shader.resources;
            if (res.u_skinArray !== s0) res.u_skinArray = s0;
            if (res.u_skinArray2 !== s1) res.u_skinArray2 = s1;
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
            /* what the stand-in contexts drew under the cells is complete (its labels are queued in
             * the same label batch the cell pass uses) */
            if (P.fx) this._lmPixiFxClose();
            /* jelly bodies (P4): the jelly half of the WebGL batch, its meshes here */
            if (defaultmapsettings.jellyPhisycs) {
                if (!P.jelly) return false;
                var jn = this._lmJellyPack(cellsArray);
                if (jn < 0) return false;
                if (jn === 0) return true;
                if (this._lmPixiTextReady() && !this.drawPixiTextPass(cellsArray)) {
                    this._lmGlWhy = this.GLW.PIXI_TODO;
                    return false;
                }
                this._lmPixiJellySubmit(P);
                this._lmPixiBands(cellsArray, true);
                if (P.fx) this._lmPixiMbRings();
                if (window.clientProfiler) window.clientProfiler.recordWebGL(performance.now() - t0);
                return true;
            }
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
            this._lmPixiBands(cellsArray, false);
            /* the multibox rings over the GPU bodies, under the labels (drawWebGLMultiboxRings) */
            if (P.fx) this._lmPixiMbRings();
            if (window.clientProfiler) window.clientProfiler.recordWebGL(performance.now() - t0);
            return true;
        }
    });
    window._lmCore_render_pixi_cells = true;
})();
