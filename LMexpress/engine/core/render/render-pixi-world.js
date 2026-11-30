/* render-pixi-world.js — branch pixi-renderer: the world under the cells drawn by PixiJS. P1: the
 * grid (one full-screen quad with the grid GLSL of initGridWebGL, _lmGlslGrid, and the uniform
 * values of drawWebGLGridShader, _lmGridUniforms) and the food (the instanced SDF pellets of
 * drawFoodWebGL: the food GLSL _lmGlslFood and the same instances, _lmFoodPrep / _lmFoodFill /
 * _lmFoodInst, one slot per list as _lmFoodSlot). Both lie under the bridge of #canvas, where
 * gridGl lies under #canvas. Background, borders, sectors, Expanding Land land and debris: later
 * phases (Canvas2D on #canvas meanwhile).
 */
(function () {
    var drawRender = window.drawRender = window.legendmod2 = (window.drawRender || {});

    window._lmMergeDescriptors(drawRender, {
        /* gridGl is a straight-alpha canvas and blends the grid and the helper rings with
         * blendFunc(SRC_ALPHA, ONE_MINUS_SRC_ALPHA): over a clear pixel it keeps (rgb * a, a * a) of the
         * shader's (rgb, a), which the page shows as the premultiplied (rgb * a^3, a^2). Over the clear
         * PixiJS canvas the same look is that colour written as it is (premultiplied 'normal' blend):
         * the one GLSL of gridGl (fs, writing fragColor) with that last step after its main. */
        _lmPixiStraight(fs) {
            return fs.replace(/void\s+main\s*\(\s*\)/, 'void lmGridMain()') +
                '\nvoid main() {\n    lmGridMain();\n    float lmA = fragColor.a;\n    fragColor = vec4(fragColor.rgb * lmA * lmA * lmA, lmA * lmA);\n}\n';
        },
        /* the grid quad and the two food meshes, made once with the renderer (_lmPixiBuild) */
        _lmPixiWorldBuild(P) {
            var X = window.PIXI;
            var quad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            /* (non-premultiplied output, as on gridGl: SRC_ALPHA blending into the premultiplied canvas;
             * the mesh pipe takes the blend from the container) */
            var npm = function (m) {
                m.blendMode = 'normal-npm';
                return X.State.for2d();
            };
            var G = this._lmGlslGrid();
            P.gridU = new X.UniformGroup({
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_gridPhase: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_gridSpacing: { value: 0, type: 'f32' },
                u_gridScreenSpacing: { value: 0, type: 'f32' },
                u_gridColor: { value: new Float32Array(4), type: 'vec4<f32>' },
                u_mapBoundsRelative: { value: new Float32Array(4), type: 'vec4<f32>' },
                u_mapCircle: { value: 0, type: 'f32' }
            });
            var gfs = this._lmPixiStraight(G.fs);
            var gg = new X.Geometry({ attributes: { a_unitPos: { buffer: quad, format: 'float32x2' } }, topology: 'triangle-strip' });
            var gm = P.grid = new X.Mesh({
                geometry: gg,
                shader: new X.Shader({ glProgram: new X.GlProgram({ vertex: G.vs, fragment: gfs, name: 'lm-grid' }), resources: { lmGrid: P.gridU } })
            });
            gm.blendMode = 'normal';
            gm.state = X.State.for2d();
            gm.label = 'lm-grid';
            gm.visible = false;
            P.layers.grid.addChild(gm);
            P.parts.push(gm);
            var F = this._lmGlslFood(), fprog = new X.GlProgram({ vertex: F.vs, fragment: F.fs, name: 'lm-food' });
            P.foodU = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_pad: { value: 0, type: 'f32' },
                u_px: { value: 0, type: 'f32' }
            });
            /* slot 0: LM.food, kept between frames; 1: any other list (as _lmFoodSlot) */
            P.food = [0, 1].map(function (k) {
                var S = { ver: -1, n: 0, data: null, x0: 0, y0: 0, x1: 0, y1: 0 };
                var buf = new X.Buffer({ data: new Float32Array(8192 * 7), usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
                var inst = function (offset, format) { return { buffer: buf, format: format, stride: 28, offset: offset, instance: true }; };
                var geom = new X.Geometry({
                    attributes: {
                        a_unitPosition: { buffer: quad, format: 'float32x2' },
                        i_center: inst(0, 'float32x2'),
                        i_radius: inst(8, 'float32'),
                        i_color: inst(12, 'float32x4')
                    },
                    topology: 'triangle-strip'
                });
                geom.instanceCount = 0;
                var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: fprog, resources: { lmFood: P.foodU } }) });
                m.state = npm(m);
                m.label = 'lm-food-' + k;
                m.visible = false;
                P.layers.food.addChild(m);
                P.parts.push(m);
                return { S: S, buf: buf, geom: geom, mesh: m };
            });
            /* helper rings (_lmGridRingsBatch): the GLSL of ensureGridHelperRings, one pool entry per
             * batch call of a frame (its solid and dashed mesh share the geometry), in call order */
            var R = this._lmGlslHelperRings();
            P.ringProg = [new X.GlProgram({ vertex: R.vs, fragment: this._lmPixiStraight(R.solid), name: 'lm-ring' }),
                new X.GlProgram({ vertex: R.vs, fragment: this._lmPixiStraight(R.dashed), name: 'lm-ring-dashed' })];
            P.ringQuad = quad;
            P.ringData = new Float32Array(5000 * 8);
            P.ringSegs = [];
            P.ringN = 0;
            P.rings = true;
        },
        /* one helper ring pool entry (instances: the 8 floats of _lmRingsPack) */
        _lmPixiRingSeg(P) {
            var X = window.PIXI, cap = 256;
            var buf = new X.Buffer({ data: new Float32Array(cap * 8), usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset, format) { return { buffer: buf, format: format, stride: 32, offset: offset, instance: true }; };
            var geom = new X.Geometry({
                attributes: {
                    a_unitPos: { buffer: P.ringQuad, format: 'float32x2' },
                    a_cellPos: inst(0, 'float32x2'),
                    a_radius: inst(8, 'float32'),
                    a_color: inst(12, 'float32x4'),
                    a_thickness: inst(28, 'float32')
                },
                topology: 'triangle-strip'
            });
            geom.instanceCount = 0;
            var u = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            var meshes = P.ringProg.map(function (prog, k) {
                var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: prog, resources: { lmRing: u } }) });
                m.blendMode = 'normal';
                m.state = X.State.for2d();
                m.label = k ? 'lm-ring-dashed' : 'lm-ring';
                m.visible = false;
                P.layers.rings.addChild(m);
                P.parts.push(m);
                return m;
            });
            return { buf: buf, data: buf.data, cap: cap, geom: geom, u: u, meshes: meshes };
        },
        /* _lmGridRingsBatch with PixiJS (its result as on gridGl: false for no players or no view) */
        drawPixiRings(dashed, players, scaleOffset, colorHex, alphaVal, sizeMultiplier, canvasLineWidth, urgent) {
            var P = this._lmPixi;
            if (!players || !players.length) return false;
            var n = this._lmRingsPack(P.ringData, 5000, players, scaleOffset, colorHex, alphaVal, sizeMultiplier, canvasLineWidth, urgent, dashed);
            if (n < 0) return false;
            if (n === 0) return true;
            var S = P.ringSegs[P.ringN] || (P.ringSegs[P.ringN] = this._lmPixiRingSeg(P));
            P.ringN++;
            var src = P.ringData.subarray(0, n * 8);
            if (S.cap < n) {
                S.cap = Math.max(n, S.cap * 2);
                S.data = new Float32Array(S.cap * 8);
                S.data.set(src);
                S.buf.data = S.data;
            } else {
                S.data.set(src);
                S.buf.update(n * 32);
            }
            S.geom.instanceCount = n;
            var s = this.scale, u = S.u.uniforms;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = 2.0 * s / this.canvasHeight;
            S.u.update();
            S.meshes[dashed ? 1 : 0].visible = true;
            return true;
        },
        /* drawWebGLGridShader with PixiJS: false while it cannot draw (Canvas draws the grid) */
        drawPixiGrid() {
            var P = this._lmPixi;
            if (!P || !P.grid || !this._lmPixiActive()) return false;
            var U = this._lmGridUniforms();
            if (!U) return false;
            var u = P.gridU.uniforms;
            u.u_viewScale[0] = U.viewScale[0];
            u.u_viewScale[1] = U.viewScale[1];
            u.u_gridPhase[0] = U.phase[0];
            u.u_gridPhase[1] = U.phase[1];
            u.u_gridSpacing = U.spacing;
            u.u_gridScreenSpacing = U.screenSpacing;
            for (var i = 0; i < 4; i++) {
                u.u_gridColor[i] = U.color[i];
                u.u_mapBoundsRelative[i] = U.bounds[i];
            }
            u.u_mapCircle = U.circle;
            P.gridU.update();
            P.grid.visible = true;
            /* this frame's grid layer is new: drawFood may put the food under the bridge */
            this._lmGridGlClear = true;
            return true;
        },
        /* drawFoodWebGL with PixiJS: the pellets of list (false: Canvas draws the list) */
        drawPixiFood(list) {
            var P = this._lmPixi, s = this.scale, cx = this.camX, cy = this.camY;
            if (!P || !P.food || !this._lmPixiActive() || !(s > 0) || !Number.isFinite(cx) || !Number.isFinite(cy)) return false;
            if (!list || !list.length) return true;
            var T = this._lmFoodPrep(list);
            if (!T) return false;
            var Fd = P.food[this._lmFoodMain ? 0 : 1], S = Fd.S;
            if (this._lmFoodFill(T, S) && S.n > 0) {
                /* S.data grows in _lmFoodInst: a new array is uploaded whole, else only the pellets */
                if (Fd.buf.data !== S.data) Fd.buf.data = S.data;
                else Fd.buf.update(S.n * 28);
            }
            if (!S.n) return true;
            /* device pixels per world unit (gridGl: its canvas width; here the PixiJS canvas) */
            var px = s * (P.canvas.width / this.canvasWidth);
            var u = P.foodU.uniforms;
            u.u_viewCenter[0] = cx;
            u.u_viewCenter[1] = cy;
            u.u_viewScale[0] = 2 * s / this.canvasWidth;
            u.u_viewScale[1] = 2 * s / this.canvasHeight;
            u.u_pad = 1 / px;
            u.u_px = px;
            P.foodU.update();
            Fd.geom.instanceCount = S.n;
            Fd.mesh.visible = true;
            return true;
        }
    });
    window._lmCore_render_pixi_world = true;
})();
