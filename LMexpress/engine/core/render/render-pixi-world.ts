/* render-pixi-world.js — the PixiJS renderer: the world under the cells drawn by PixiJS. P1: the
 * grid (one full-screen quad with the grid GLSL _lmGlslGrid and the uniform values of
 * _lmGridUniforms, drawPixiGridShader) and the food (the instanced SDF pellets of drawPixiFoodList:
 * the food GLSL _lmGlslFood and the instances of _lmFoodPrep / _lmFoodFill / _lmFoodInst, one
 * slot per list). The grid lies under the map layer; the food lies in the Canvas2D order, over the map and help layers (sectors, borders,
 * virus ranges, waves, Battle Royale, helpers) and under the bridge of #canvas.
 */
(function () {
    var LM = window.legendmod = /** @type {LmConnection} */ ((window.legendmod || {}) as LmConnection);
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        /* The grid layers (grid, helper rings, food, Expanding Land land and debris; the retired
         * gridGl drew them) are premultiplied and blend as the cells (colour SRC_ALPHA /
         * ONE_MINUS_SRC_ALPHA, alpha ONE / ONE_MINUS_SRC_ALPHA, PixiJS's normal-npm). Its grid,
         * helper rings and debris layers lie right above the background and under the sectors and
         * borders of #canvas (the map layer), drawn straight on the canvas with that blend. The food
         * layer is not one of them: it stays where _lmPixiBuild put it, after the help layer, as
         * Canvas2D draws the food after the sectors, borders, virus ranges and helpers (its
         * pellets' shader edge comes out the same multisampled; the deformed Expanding Land
         * pellets, quads with no pad, are multisampled where a quad edge cuts them). A multisampled canvas (the
         * "Anti-aliasing" setting, glAntialias) gives a pixel the share of its samples a triangle
         * covers, gridGl all or nothing by the pixel's centre: the shader edges of the grid, the
         * food (its quad a pad wider) and the helper rings (the pixels whose centre lies outside
         * the ring's own quad discarded: _lmPixiRingPad) come out the same, the Expanding Land
         * triangles (land, debris) do not. And every pixel drawn there is written and
         * blended on each of its samples: many helper rings (split range and opponent rings, each a
         * band around a big circle) cost about four times what they cost on gridGl (a phone-sized
         * canvas at DPR 2, 1000 cells, defaults: 6-8 ms of a 14-18 ms frame on the GPU). A frame
         * that draws one of those triangles (_lmPxRT) or rings of more pixels than _lmPixiRingRtAt
         * canvases (P.ringPx) on a multisampled canvas draws those layers into a render texture of
         * the canvas size instead (no multisampling, as gridGl), shown as one sprite with the
         * premultiplied blend (normal) in their place: one full-screen pass more, and a render call
         * (with fewer rings, or only the grid, that costs more than the samples: about 0.4 ms
         * at one canvas of rings, even at two, 0.3 ms less at four). The LM programs ignore PixiJS's
         * projection, so the texture holds them upside down: the sprite is flipped. */
        _lmPixiGridGroup(P) {
            var X = window.PIXI as LmPixiApi;
            var G = P.gridGroup = new X.Container();
            G.label = 'lm-gridgl';
            P.gridRT = X.RenderTexture.create({ width: 1, height: 1, resolution: 1 });
            var sp = P.gridSprite = new X.Sprite(P.gridRT);
            sp.blendMode = 'normal';
            sp.label = 'lm-gridgl-sprite';
            sp.visible = false;
            P.stage.addChildAt(sp, P.stage.getChildIndex(P.layers.bg) + 1);
            var ca = this._lmRawGlAttribs(P.gl);
            P.msaa = !ca || ca.antialias !== false;
            P.gridInRT = true;
            this._lmPixiGridPlace(P, false);
        },
        /* the gridGl layers under the map layer into the render texture's group (rt) or straight on
         * the stage after the sprite (the food layer stays after the help layer) */
        _lmPixiGridPlace(P, rt) {
            if (P.gridInRT === rt) return;
            /* unknown (null) until all three layers are in their parent and order: a throw on the way
             * leaves it unknown, so the next frame moves them again */
            P.gridInRT = null;
            var at = P.stage.getChildIndex(P.gridSprite) + 1, G = P.gridGroup;
            (['grid', 'rings', 'debris'] as const).forEach(function (k, i) {
                var L = P.layers[k];
                if (L.parent) L.parent.removeChild(L);
                if (rt) G.addChild(L);
                else P.stage.addChildAt(L, at + i);
            });
            if (!rt) P.gridSprite.visible = false;
            P.gridInRT = rt;
        },
        /* helper rings of more device pixels than this many canvases: through the texture */
        _lmPixiRingRtAt: 2,
        /* a multisampled canvas of more device pixels than this (a desktop at DPR 2: 3200 x 1800 =
         * 5.8 M) draws the grid through the texture too. The grid is a full-screen quad: on every
         * sample of such a canvas it cost about 2.5 ms of GPU a frame, the rings as much again
         * (Full Map, 16 sockets, Intel UHD); with the GPU behind the frames, the next buffer upload
         * waited for it (bufferSubData of the jelly, food or ring instances: stalls of 0.5-4 s in an
         * unthrottled run). Phones (1830 x 824) and desktops at DPR 1 stay straight (cheaper there) */
        _lmPixiGridRtPx: 4e6,
        /* before presenting: straight, or (a multisampled canvas, an Expanding Land triangle,
         * enough helper rings drawn: P.ringPx, or the grid on a big canvas) the layers into their
         * texture */
        _lmPixiGridDraw(P) {
            var rt = false;
            if (P.msaa) {
                var px = P.canvas.width * P.canvas.height;
                rt = P.ringPx > this._lmPixiRingRtAt * px || (px > this._lmPixiGridRtPx && !!P.grid && P.grid.visible);
                for (var i = 0; i < P.parts.length && !rt; i++) rt = P.parts[i].visible && P.parts[i]._lmPxRT === true;
            }
            this._lmPixiGridPlace(P, rt);
            if (!rt) return;
            P.gridSprite.visible = true;
            var w = P.canvas.width, h = P.canvas.height, T = P.gridRT;
            /* a new size (a phone turned, a resize): a new texture, as the bridge does
             * (_lmPixiBridgeSync); the old one resized drew the layers into its old rows */
            if (T.source.pixelWidth !== w || T.source.pixelHeight !== h) {
                var N = (window.PIXI as LmPixiApi).RenderTexture.create({ width: w, height: h, resolution: 1 });
                try {
                    P.gridSprite.texture = N;
                } catch (err) {
                    try { if (P.gridSprite.texture === N) P.gridSprite.texture = T; } catch (restore) { }
                    try { N.destroy(true); } catch (cleanup) { }
                    throw err;
                }
                P.gridRT = N;
                try { T.destroy(true); } catch (e) { }
                T = N;
            }
            if (P.gridSprite.texture !== T) P.gridSprite.texture = T;
            /* its GPU scope while clientProfiler.gpu captures (render-pixi-gl.js _lmTimerBegin; off: one read) */
            var cpg = window.clientProfiler, gq = cpg && (cpg.gpuOn || P.timerQ) ? this._lmTimerBegin(P, 'grid') : -1;
            P.renderer.render({ container: P.gridGroup, target: T, clear: true, clearColor: [0, 0, 0, 0] });
            if (gq >= 0) this._lmTimerEnd(P, gq);
            P.gridRTFrames = (P.gridRTFrames || 0) + 1;
            var cw = this.canvasWidth || w, ch = this.canvasHeight || h;
            /* y up (a render texture): the scale set itself, as PixiJS's height setter keeps the sign
             * the scale had (height -ch on a flipped sprite flipped it back, every other frame) */
            var flip = P.backend !== 'webgpu';
            P.gridSprite.scale.set(cw / w, (flip ? -1 : 1) * ch / h);
            P.gridSprite.y = flip ? ch : 0;
        },
        /* the helper ring GLSL (_lmGlslHelperRings) drawn as an annulus, not the quad gridGl draws
         * (_lmPixiRingAnn: a strip of _lmPixiRingN quads around the circle, a_unitPos the direction,
         * a_lmSide 0 inside, 1 outside): the quad's fragments outside the ring's band are all
         * discarded, and a split range ring around a big cell (a thousand pixels and more, a few
         * pixels wide) made a full-screen quad of them each. The annulus reaches 3 device pixels
         * (u_lmPad: one, in world units) past both edges of the band (their antialiasing, fwidth:
         * about a pixel), its outer polygon around the circle; the fragments whose pixel centre lies
         * outside the ring's own quad are discarded (its window edges as the rasterizer has them:
         * snapped to 1/256 pixel, left and bottom edge in, right and top out; u_lmVp the canvas in
         * pixels): the pixels of gridGl's quad, whole. null when its lines are not found. */
        _lmPixiRingPad(R) {
            var vs = R.vs, a = '    v_unitPos = a_unitPos;', b = '    vec2 worldPos = a_cellPos + a_unitPos * a_radius;', m = 'void main() {';
            if (vs.indexOf(a) < 0 || vs.indexOf(b) < 0 || vs.indexOf('uniform vec2 u_viewScale;') < 0 || vs.indexOf('in float a_thickness;') < 0) return null;
            var cut = 'flat in vec4 v_lmEdge;\n' + m + '\n    if (gl_FragCoord.x < v_lmEdge.x || gl_FragCoord.x >= v_lmEdge.y || gl_FragCoord.y < v_lmEdge.z || gl_FragCoord.y >= v_lmEdge.w) discard;';
            if (R.solid.indexOf(m) < 0 || R.dashed.indexOf(m) < 0) return null;
            return {
                vs: vs.replace('uniform vec2 u_viewScale;', 'uniform vec2 u_viewScale;\nuniform float u_lmPad;\nuniform vec2 u_lmVp;\nflat out vec4 v_lmEdge;')
                    .replace('in float a_thickness;', 'in float a_thickness;\nin float a_lmSide;')
                    .replace(a, '    float lmM = 3.0 * u_lmPad / max(a_radius, 1e-6);\n' +
                        '    vec2 lmU = a_unitPos * (a_lmSide > 0.5 ? (1.0 + lmM) / cos(3.14159265 / ' + this._lmPixiRingN.toFixed(1) + ') : max(0.0, 1.0 - a_thickness - lmM));\n    v_unitPos = lmU;\n' +
                        '    vec2 lmC0 = (a_cellPos - vec2(a_radius) - u_viewCenter) * u_viewScale, lmC1 = (a_cellPos + vec2(a_radius) - u_viewCenter) * u_viewScale;\n' +
                        '    vec4 lmE = vec4((lmC0.x * 0.5 + 0.5) * u_lmVp.x, (lmC1.x * 0.5 + 0.5) * u_lmVp.x, (-lmC1.y * 0.5 + 0.5) * u_lmVp.y, (-lmC0.y * 0.5 + 0.5) * u_lmVp.y);\n' +
                        '    v_lmEdge = floor(lmE * 256.0 + 0.5) / 256.0;')
                    .replace(b, '    vec2 worldPos = a_cellPos + lmU * a_radius;'),
                solid: R.solid.replace(m, cut),
                dashed: R.dashed.replace(m, cut)
            };
        },
        /* the grid quad and the two food meshes, made once with the renderer (_lmPixiBuild) */
        _lmPixiWorldBuild(P) {
            var X = window.PIXI as LmPixiApi;
            var quad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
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
            var gfs = G.fs;
            var gg = new X.Geometry({ attributes: { a_unitPos: { buffer: quad, format: 'float32x2' } }, topology: 'triangle-strip' });
            var gm = P.grid = new X.Mesh({
                geometry: gg,
                shader: new X.Shader({ glProgram: new X.GlProgram({ vertex: G.vs, fragment: gfs, name: 'lm-grid' }), resources: { lmGrid: P.gridU } })
            });
            /* (gridGl's blend: _lmPixiGridGroup) */
            gm.blendMode = 'normal-npm';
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
            /* slot 0: LM.food, kept between frames; 1, 2, ...: the other lists of a frame in call
             * order (made when a frame first needs one: _lmPixiFoodMesh, drawPixiFood) */
            P.foodProg = fprog;
            P.foodQuad = quad;
            /* (the translucent runs' uniforms and shaders: made with this program when needed) */
            P.foodUF = null;
            P.foodSh = null;
            P.food = [this._lmPixiFoodMesh(P, 0)];
            /* helper rings (_lmGridRingsBatch): the GLSL _lmGlslHelperRings, one pool entry per
             * batch call of a frame (its solid and dashed mesh share the geometry), in call order */
            var R = this._lmGlslHelperRings(), Rp = this._lmPixiRingPad(R);
            /* (not found: the quad) */
            P.ringPad = !!Rp;
            if (Rp) R = Rp;
            P.ringProg = [new X.GlProgram({ vertex: R.vs, fragment: R.solid, name: 'lm-ring' }),
                new X.GlProgram({ vertex: R.vs, fragment: R.dashed, name: 'lm-ring-dashed' })];
            P.ringQuad = quad;
            P.ringAnn = Rp ? this._lmPixiRingAnn() : null;
            P.ringData = new Float32Array(5000 * 8);
            P.ringSegs = [];
            P.ringN = 0;
            P.ringPx = 0;
            P.rings = true;
            this._lmPixiLandBuild(P);
        },
        /* P6, Expanding Land: the map material (deformed grid, sectors, border, glow) and the debris
         * are the triangles drawPixiLegendWorldMapMaterial / drawPixiLegendWorldMapDebris write
         * (_writeLegendWorldMapSegment...), drawn by the material GLSL (_lmGlslElMap) with the
         * blend of gridGl; one mesh per flush (_flushLegendWorldMapTriangleBatch), the
         * material in the grid layer, the debris in its layer under the map layer (as on gridGl).
         * The deformed food: the food GLSL with the Expanding Land edge (u_pad, u_px 0), the
         * instances _elMapFoodData holds, in the food layer over the help layer. */
        _lmPixiLandBuild(P) {
            var X = window.PIXI as LmPixiApi, G = this._lmGlslElMap();
            P.landProg = new X.GlProgram({ vertex: G.vs, fragment: G.fs, name: 'lm-land' });
            P.landU = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            P.landSegs = [[], []];
            P.landN = [0, 0];
            P.landTo = 0;
            var F = this._lmGlslFood();
            P.elFoodU = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_pad: { value: 0, type: 'f32' },
                u_px: { value: 0, type: 'f32' }
            });
            var buf = new X.Buffer({ data: new Float32Array(8192 * 7), usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset: number, format: LmPixiWorldFormat) { return { buffer: buf, format: format, stride: 28, offset: offset, instance: true }; };
            var geom = new X.Geometry({
                attributes: { a_unitPosition: { buffer: P.ringQuad, format: 'float32x2' }, i_center: inst(0, 'float32x2'), i_radius: inst(8, 'float32'), i_color: inst(12, 'float32x4') },
                topology: 'triangle-strip'
            });
            geom.instanceCount = 0;
            var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: new X.GlProgram({ vertex: F.vs, fragment: F.fs, name: 'lm-el-food' }), resources: { lmElFood: P.elFoodU } }) });
            m.blendMode = 'normal-npm';
            m.state = X.State.for2d();
            m.label = 'lm-el-food';
            /* (not in the render texture of the gridGl layers: _lmPixiGridGroup) */
            m.visible = false;
            P.layers.food.addChild(m);
            P.parts.push(m);
            P.elFood = { buf: buf, geom: geom, mesh: m };
            P.land = true;
        },
        /* ensureLegendWorldMapMaterialWebGL with PixiJS: its CPU arrays (as made for gridGl) */
        _lmPixiLandReady() {
            var P = this._lmPixi as LmPixiWorldState | null | undefined;
            if (!P || !P.land || !this._lmPixiActive()) return false;
            if (!this._elMapTriangleData) {
                this._elMapTriangleData = new Float32Array(65536);
                this._elMapTriangleWrite = 0;
            }
            if (!this._elMapFoodData) this._elMapFoodData = new Float32Array(8192 * 7);
            if (!this._elMapFoodColorCache) this._elMapFoodColorCache = new Map();
            if (!this._elMapScratchColor) this._elMapScratchColor = [1, 1, 1, 1];
            return true;
        },
        /* the view of this frame in a uniform group of u_viewCenter / u_viewScale */
        _lmPixiViewU(G) {
            var s = this.scale || 1, u = G.uniforms;
            u.u_viewCenter[0] = this.camX || 0;
            u.u_viewCenter[1] = this.camY || 0;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = 2.0 * s / this.canvasHeight;
            G.update();
        },
        /* _flushLegendWorldMapTriangleBatch with PixiJS: the triangles written so far as the next
         * mesh of the material (P.landTo 0) or debris (1) layer */
        _lmPixiLandFlush() {
            var P = this._lmPixi as LmPixiWorldState, used = this._elMapTriangleWrite || 0;
            if (used <= 0) return true;
            var X = window.PIXI as LmPixiApi, k = P.landTo ? 1 : 0, pool = P.landSegs[k], S = pool[P.landN[k]];
            if (!S) {
                var buf = new X.Buffer({ data: new Float32Array(Math.max(used, 6 * 1024)), usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
                var ib = new X.Buffer({ data: new Uint32Array(1024), usage: X.BufferUsage.INDEX | X.BufferUsage.COPY_DST });
                for (var q = 0; q < ib.data.length; q++) ib.data[q] = q;
                var at = function (offset: number, format: LmPixiWorldFormat) { return { buffer: buf, format: format, stride: 24, offset: offset }; };
                var geom = new X.Geometry({ attributes: { a_position: at(0, 'float32x2'), a_color: at(8, 'float32x4') }, indexBuffer: ib, topology: 'triangle-list' });
                var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: P.landProg, resources: { lmLand: P.landU } }) });
                m.blendMode = 'normal-npm';
                m.state = X.State.for2d();
                m.label = k ? 'lm-el-debris' : 'lm-el-land';
                m._lmPxRT = true;
                m.visible = false;
                (k ? P.layers.debris : P.layers.grid).addChild(m);
                P.parts.push(m);
                S = pool[P.landN[k]] = { buf: buf, ib: ib, geom: geom, mesh: m };
            }
            P.landN[k]++;
            var src = this._elMapTriangleData.subarray(0, used);
            if (S.buf.data.length < used) {
                var big = new Float32Array(Math.max(used, S.buf.data.length * 2));
                big.set(src);
                S.buf.data = big;
            } else {
                S.buf.data.set(src);
                S.buf.update(used * 4);
            }
            var n = used / 6;
            if (S.ib.data.length < n) {
                var idx = new Uint32Array(Math.max(n, S.ib.data.length * 2));
                for (var i = 0; i < idx.length; i++) idx[i] = i;
                S.ib.data = idx;
            }
            S.geom.indexCount = n;
            this._lmPixiViewU(P.landU);
            S.mesh.visible = true;
            return true;
        },
        /* _drawLegendWorldMapFoodInstances with PixiJS: the deformed pellets of _elMapFoodData */
        _lmPixiElFood(n) {
            var P = this._lmPixi as LmPixiWorldState, E = P.elFood, used = n * 7;
            if (E.buf.data.length < used) {
                var big = new Float32Array(Math.max(used, E.buf.data.length * 2));
                big.set(this._elMapFoodData.subarray(0, used));
                E.buf.data = big;
            } else {
                E.buf.data.set(this._elMapFoodData.subarray(0, used));
                E.buf.update(used * 4);
            }
            E.geom.instanceCount = n;
            /* #252: same linked food program, buffer and mesh, with the EL edge coverage preserved.
             * The negative scale carries the radius in device pixels without the normal-food edge branch. */
            var f3 = this._lm3dFoodProg(P), gen = this._lmGlGen || 0;
            if (f3 && !E.sh3 && E.sh3FailedGen !== gen) {
                if (!E.sh0) E.sh0 = E.mesh.shader;
                try {
                    E.sh3 = new (window.PIXI as LmPixiApi).Shader({ glProgram: f3, resources: { lmElFood: P.elFoodU } });
                } catch (e) {
                    E.sh3FailedGen = gen;
                }
            }
            var use3 = !!(f3 && E.sh3);
            if (E.sh0) E.mesh.shader = use3 ? E.sh3! : E.sh0;
            if (use3) this._lm3dFoodF = this._jellyFrameId || 0;
            var px = (this.scale || 1) * (P.canvas.width / this.canvasWidth);
            P.elFoodU.uniforms.u_px = use3 && px > 0 && Number.isFinite(px) ? -px : 0;
            this._lmPixiViewU(P.elFoodU);
            E.mesh.visible = true;
            return true;
        },
        /* the annulus of the helper rings (_lmPixiRingPad): _lmPixiRingN + 1 pairs of strip vertices
         * (inside, outside) around the circle: x, y the direction, the side */
        _lmPixiRingN: 64,
        _lmPixiRingAnn() {
            var n = this._lmPixiRingN, d = new Float32Array((n + 1) * 6);
            for (var i = 0; i <= n; i++) {
                var t = (i % n) * 2 * Math.PI / n, c = Math.cos(t), s = Math.sin(t), o = i * 6;
                d[o] = d[o + 3] = c;
                d[o + 1] = d[o + 4] = s;
                d[o + 2] = 0;
                d[o + 5] = 1;
            }
            return new (window.PIXI as LmPixiApi).Buffer({ data: d, usage: (window.PIXI as LmPixiApi).BufferUsage.VERTEX });
        },
        /* one helper ring pool entry (instances: the 8 floats of _lmRingsPack) */
        _lmPixiRingSeg(P) {
            var X = window.PIXI as LmPixiApi, cap = 256;
            var buf = new X.Buffer({ data: new Float32Array(cap * 8), usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset: number, format: LmPixiWorldFormat) { return { buffer: buf, format: format, stride: 32, offset: offset, instance: true }; };
            var geom = new X.Geometry({
                attributes: {
                    /* the annulus (_lmPixiRingPad), else the quad */
                    a_unitPos: P.ringAnn ? { buffer: P.ringAnn, format: 'float32x2', stride: 12, offset: 0 } : { buffer: P.ringQuad, format: 'float32x2' },
                    a_cellPos: inst(0, 'float32x2'),
                    a_radius: inst(8, 'float32'),
                    a_color: inst(12, 'float32x4'),
                    a_thickness: inst(28, 'float32')
                },
                topology: 'triangle-strip'
            });
            if (P.ringAnn) geom.addAttribute('a_lmSide', { buffer: P.ringAnn, format: 'float32', stride: 12, offset: 8 });
            geom.instanceCount = 0;
            var u = new X.UniformGroup(Object.assign({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            }, P.ringPad ? { u_lmPad: { value: 0, type: 'f32' }, u_lmVp: { value: new Float32Array(2), type: 'vec2<f32>' } } : {}));
            var meshes = P.ringProg.map(function (prog, k) {
                var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: prog, resources: { lmRing: u } }) });
                m.blendMode = 'normal-npm';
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
            var P = this._lmPixi as LmPixiWorldState;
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
            /* the device pixels they rasterize, each at most the canvas: what they cost on a
             * multisampled canvas (_lmPixiGridDraw). The annulus (P.ringAnn): their bands with its
             * 3 px on both sides; the quad (no annulus: _lmPixiRingPad found no lines) its whole square,
             * 2r a side, as the fragments of its inside are run before they are discarded */
            var rp = s * (P.canvas.width / (this.canvasWidth || P.canvas.width)), scr = P.canvas.width * P.canvas.height, rd = S.data;
            /* summed in a local and stored once: each number stored on P (a dictionary object) is a
             * new heap number, so += on P allocated one per ring per frame (same sum, same order) */
            var ringPx = P.ringPx;
            for (var ri = 0; ri < n; ri++) {
                var rr = rd[ri * 8 + 2] * rp;
                if (P.ringAnn) ringPx += Math.min(scr, 2 * Math.PI * rr * (rr * Math.min(1, rd[ri * 8 + 7]) + 6));
                else ringPx += Math.min(scr, 4 * rr * rr);
            }
            P.ringPx = ringPx;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            u.u_viewScale[1] = 2.0 * s / this.canvasHeight;
            /* (_lmPixiRingPad: a device pixel) */
            if (P.ringPad) {
                u.u_lmPad = 1 / (s * (this.dpr || 1));
                u.u_lmVp![0] = P.canvas.width;
                u.u_lmVp![1] = P.canvas.height;
            }
            S.u.update();
            S.meshes[dashed ? 1 : 0].visible = true;
            return true;
        },
        /* drawPixiGridShader with PixiJS: false while it cannot draw (Canvas draws the grid) */
        drawPixiGrid() {
            var P = this._lmPixi as LmPixiWorldState | null | undefined;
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
            /* this frame's grid layer is new: drawFood may put the food in the food layer */
            this._lmGridGlClear = true;
            return true;
        },
        /* a food mesh (k 0: LM.food; else one more list of the frame), in the food layer */
        _lmPixiFoodMesh(P, k) {
            var X = window.PIXI as LmPixiApi, quad = P.foodQuad;
            /* the buffer's array is the slot's first instance array (_lmFoodInst writes into it; PixiJS
             * keeps the array it is given): one array, not a second one at the first fill */
            var data = new Float32Array(8192 * 7);
            var S: LmFoodInstSlot = { ver: -1, n: 0, data: data, x0: 0, y0: 0, x1: 0, y1: 0 };
            var buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset: number, format: LmPixiWorldFormat) { return { buffer: buf, format: format, stride: 28, offset: offset, instance: true }; };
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
            var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: P.foodProg, resources: { lmFood: P.foodU } }) });
            m.blendMode = 'normal-npm';
            m.state = X.State.for2d();
            m.label = 'lm-food-' + k;
            m.visible = false;
            P.layers.food.addChild(m);
            P.parts.push(m);
            return { S: S, buf: buf, geom: geom, mesh: m };
        },
        /* One food list (drawPixiFoodList with PixiJS). LM.food has mesh 0; every other list of the frame
         * (with multibox food: every unit's pellets, then the not yet verified unit's draw-only list)
         * a mesh of its own in call order (P.foodK, reset at the frame start), so all of them show,
         * as each gridGl draw did. false: Canvas draws the list. */
        drawPixiFood(list) {
            var P = this._lmPixi as LmPixiWorldState | null | undefined, s = this.scale, cx = this.camX, cy = this.camY;
            if (!P || !P.food || !this._lmPixiActive() || !(s > 0) || !Number.isFinite(cx) || !Number.isFinite(cy)) return false;
            if (!list || !list.length) return true;
            var T = this._lmFoodPrep(list);
            if (!T) return false;
            var fk = 0;
            if (!this._lmFoodMain) fk = P.foodK = (P.foodK || 0) + 1;
            var Fd = P.food[fk] || (P.food[fk] = this._lmPixiFoodMesh(P, fk)), S = Fd.S;
            var fill = this._lmFoodFill(T, S);
            /* (a list with a translucent colour is drawn from its runs' buffers: _lmPixiFoodRuns) */
            if (fill && S.n > 0 && !T.tr) {
                /* S.data grows in _lmFoodInst: a new array is uploaded whole, else only the pellets */
                try {
                    if (Fd.buf.data !== S.data) Fd.buf.data = S.data!;
                    else Fd.buf.update(S.n * 28);
                } catch (err) {
                    S.ver = -1;
                    Fd.mesh.visible = false;
                    throw err;
                }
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
            /* #222 Legend 3D: the pellets lit as small balls while the 3D programs draw (_lm3dFoodProg; its
             * shader made once per mesh, the classic one kept to go back to) */
            var f3 = this._lm3dFoodProg(P);
            if (f3 || Fd.sh3) {
                if (!Fd.sh0) Fd.sh0 = Fd.mesh.shader;
                if (f3 && !Fd.sh3) Fd.sh3 = new (window.PIXI as LmPixiApi).Shader({ glProgram: f3, resources: { lmFood: P.foodU } });
                Fd.mesh.shader = f3 ? Fd.sh3! : Fd.sh0;
            }
            /* a translucent list Canvas2D draws instead (false) was not lit */
            if (T.tr && !this._lmPixiFoodRuns(P, Fd, T, fill)) return false;
            if (!T.tr) {
                Fd.geom.instanceCount = S.n;
                Fd.mesh.visible = true;
            }
            /* (#252 L3D-I02, L3D-R18: some food list of this frame was drawn lit, by the 3D program; a later list
             * Canvas2D draws does not take it back; lm3dState().food) */
            if (f3) this._lm3dFoodF = this._jellyFrameId || 0;
            return true;
        },
        /* A list with a translucent colour (#74 V1-15). Canvas2D fills each colour's pellets as one
         * path, so where two of them overlap the colour is laid once, not twice as two instances
         * would lay it. Each translucent colour's pellets (alpha 1 in the instances) are drawn into
         * the texture of an AlphaFilter of the colour's alpha over the screen (their union, then the
         * alpha), the opaque colours between them as they are; the runs in the colours' order, in
         * the list's place (box, after its mesh). The filter's texture holds the LM program's output
         * upside down (it ignores PixiJS's projection): those runs' uniforms are flipped (foodUF).
         * fill: S was made again this frame (the runs' buffers too). false: Canvas2D draws the list
         * (more than 32 translucent colours in the box, no AlphaFilter). */
        _lmPixiFoodRuns(P, Fd, T, fill) {
            var X = window.PIXI as LmPixiApi;
            var S = Fd.S, cols = T.cols, k = S.gk || 0, ord = S.ord, cnt = S.cnt, nG = k || 1, j, e, nt = 0;
            var copy = fill || !Fd.runsOk;
            Fd.runsOk = false;
            var colOf = function (i: number) { return cols[k ? ord![i] : 0]; };
            var lenOf = function (i: number) { return k ? cnt![ord![i]] : S.n; };
            for (j = 0; j < nG; j++) if (colOf(j)[3] < 1) nt++;
            if (nt > 32 || typeof X.AlphaFilter !== 'function') return false;
            if (!P.foodUF || !P.foodSh) {
                P.foodUF = new X.UniformGroup({
                    u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                    u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                    u_pad: { value: 0, type: 'f32' },
                    u_px: { value: 0, type: 'f32' }
                });
                P.foodSh = [new X.Shader({ glProgram: P.foodProg, resources: { lmFood: P.foodU } }),
                    new X.Shader({ glProgram: P.foodProg, resources: { lmFood: P.foodUF } })];
            }
            /* #222: the same two with the 3D food program while it draws */
            var f3 = this._lm3dFoodProg(P);
            if (f3 && !P.foodSh3) {
                P.foodSh3 = [new X.Shader({ glProgram: f3, resources: { lmFood: P.foodU } }),
                    new X.Shader({ glProgram: f3, resources: { lmFood: P.foodUF } })];
            }
            var shs = f3 && P.foodSh3 ? P.foodSh3 : P.foodSh;
            var u = P.foodU.uniforms, uf = P.foodUF.uniforms;
            uf.u_viewCenter[0] = u.u_viewCenter[0];
            uf.u_viewCenter[1] = u.u_viewCenter[1];
            uf.u_viewScale[0] = u.u_viewScale[0];
            uf.u_viewScale[1] = -u.u_viewScale[1];
            uf.u_pad = u.u_pad;
            uf.u_px = u.u_px;
            P.foodUF.update();
            var L = P.layers.food;
            if (!Fd.box) {
                var box = new X.Container() as unknown as LmPixiWorldContainer;
                box.label = 'lm-food-runs';
                box.visible = false;
                L.addChildAt(box, L.getChildIndex(Fd.mesh) + 1);
                P.parts.push(box);
                Fd.box = box;
                Fd.runs = [];
            }
            var R = Fd.runs!, rn = 0, at = 0, w = this.canvasWidth || 1, h = this.canvasHeight || 1;
            for (j = 0; j < nG; j = e) {
                var a = colOf(j)[3], tr = a < 1, from = at;
                e = j;
                do at += lenOf(e++); while (!tr && e < nG && !(colOf(e)[3] < 1));
                var r = R[rn] || (R[rn] = this._lmPixiFoodRun(P, Fd.box));
                var len = at - from;
                if (copy) {
                    var src = S.data!.subarray(from * 7, at * 7);
                    if (r.data.length < src.length) {
                        r.data = new Float32Array(Math.max(src.length, r.data.length * 2));
                        r.data.set(src);
                        r.buf.data = r.data;
                    } else {
                        r.data.set(src);
                        r.buf.update(len * 28);
                    }
                }
                r.geom.instanceCount = len;
                r.mesh.shader = shs[tr ? 1 : 0]!;
                if (tr) {
                    var af = r.af || (r.af = new X.AlphaFilter({ alpha: a, resolution: 'inherit' }));
                    af.alpha = a;
                    if (!r.ctr.filters) r.ctr.filters = [af];
                    var fa = r.ctr.filterArea || (r.ctr.filterArea = new X.Rectangle(0, 0, 1, 1));
                    fa.width = w;
                    fa.height = h;
                } else if (r.ctr.filters) {
                    r.ctr.filters = null;
                    (r.ctr as LmPixiFilterAreaSlot).filterArea = null;
                }
                r.ctr.visible = true;
                rn++;
            }
            for (j = rn; j < R.length; j++) R[j].ctr.visible = false;
            Fd.runsOk = true;
            Fd.box.visible = true;
            return true;
        },
        /* one run of _lmPixiFoodRuns: a mesh of the food program with a buffer of its own, in a
         * container (for the filter) at the end of box */
        _lmPixiFoodRun(P, box) {
            var X = window.PIXI as LmPixiApi, quad = P.foodQuad;
            var data = new Float32Array(1024 * 7);
            var buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset: number, format: LmPixiWorldFormat) { return { buffer: buf, format: format, stride: 28, offset: offset, instance: true }; };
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
            var m = new X.Mesh({ geometry: geom, shader: P.foodSh![0] }) as LmPixiWorldFoodRun['mesh'];
            m.blendMode = 'normal-npm';
            m.state = X.State.for2d();
            m.label = 'lm-food-run';
            var ctr = new X.Container() as unknown as LmPixiCellContainer;
            ctr.label = 'lm-food-run';
            ctr.filters = null;
            (ctr as LmPixiFilterAreaSlot).filterArea = null;
            ctr.addChild(m);
            box.addChild(ctr);
            return { data: data, buf: buf, geom: geom, mesh: m, ctr: ctr, af: null };
        },
        /* [r, g, b, 1] of a colour: every colour Canvas2D draws (lmColorInt; parseInt read
         * "#00ff0080" as another colour and "rgb()" or names as the fallback), a number
         * 0xRRGGBB or bare hex digits */
        parseWebGLOverlayColor(colorHex, fallbackHex) {
            var cInt = this._lmGlColorInt(colorHex);
            if (cInt < 0) cInt = this._lmGlColorInt(fallbackHex || "#ffffff");
            if (cInt < 0) cInt = 0xffffff;
            return [
                ((cInt >> 16) & 255) / 255,
                ((cInt >> 8) & 255) / 255,
                (cInt & 255) / 255,
                1.0
            ];
        },
        _lmGlColorInt(c) {
            if (typeof c === "number") return Number.isFinite(c) && c >= 0 ? (c & 0xffffff) : -1;
            if (typeof c !== "string" || !c) return -1;
            if (c.charCodeAt(0) === 35) return lmColorInt(c);
            /* the other strings ('abc' as hex digits, names) in a map of their own: in lmColorInt's
             * cache 'abc' became a colour for lmColorInt too, which Canvas2D cannot draw (black) */
            var bare = this._lmBareHexInt || (this._lmBareHexInt = new Map());
            var v = bare.get(c);
            if (v !== undefined) return v;
            v = /^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(c) ? lmColorInt("#" + c) : lmColorInt(c);
            if (bare.size > 200) bare.clear();
            bare.set(c, v);
            return v;
        },
        /* The grid: the PixiJS grid quad (render-pixi-world.js); false without it (Canvas2D draws
         * the grid, drawGrid) */
        drawPixiGridShader() {
            return this._lmPixi ? this.drawPixiGrid() : false;
        },

        /* The grid uniforms of this frame (LOD spacing, phase, map clip, colour): the PixiJS grid
         * quad (drawPixiGrid) draws with them. null without
         * a positive finite camera scale and canvas size. */
        _lmGridUniforms() {
            var viewScale = Number(this.scale), width = Number(this.canvasWidth), height = Number(this.canvasHeight);
            if (!this._lmGridGlView(viewScale, width, height)) {
                return null;
            }
            /*
             * ============================================================
             * WEBGL GRID LOD
             * ============================================================
             *
             * Base grid remains exactly 100 world units.
             *
             * At extreme zoom-out use power-of-two parent grids:
             *
             *     100
             *     200
             *     400
             *     800
             *     1600
             *     ...
             *
             * Because every level is an exact multiple of the previous
             * level, all retained lines stay on the same world origin.
             *
             * Most importantly, the shader is never allowed to reach the
             * <= 6 px fade/discard region.
             */
            var gridSpacing =
                100.0;

            var gridScreenSpacing =
                gridSpacing *
                viewScale;

            while (
                gridScreenSpacing <
                    14.0 &&
                gridSpacing <
                    104857600.0
            ) {
                gridSpacing *=
                    2.0;

                gridScreenSpacing *=
                    2.0;
            }

            /*
             * Wrapped phase keeps values tiny even on enormous private maps.
             */
            var gridPhaseX =
                (
                    (
                        this.camX %
                        gridSpacing
                    ) +
                    gridSpacing
                ) %
                gridSpacing;

            var gridPhaseY =
                (
                    (
                        this.camY %
                        gridSpacing
                    ) +
                    gridSpacing
                ) %
                gridSpacing;

            /*
             * ============================================================
             * MAP CLIPPING
             * ============================================================
             *
             * Old Canvas grid only filled the map rectangle.
             *
             * Do the same on GPU.
             */

            var mapMinX =
                LM.mapMinX != null
                    ? LM.mapMinX
                    : -7071;

            var mapMinY =
                LM.mapMinY != null
                    ? LM.mapMinY
                    : -7071;

            var mapMaxX =
                LM.mapMaxX != null
                    ? LM.mapMaxX
                    : 7071;

            var mapMaxY =
                LM.mapMaxY != null
                    ? LM.mapMaxY
                    : 7071;

            /*
             * Theme color.
             */
            var gridColor =
                defaultSettings.gridColor ||
                '#ffffff';

            var rgba =
                this.parseWebGLOverlayColor(
                    gridColor,
                    '#ffffff'
                );

            var alpha =
                1.0;

            /*
             * Preserve explicit rgba() alpha.
             * Hex colors remain full alpha exactly like Canvas strokeStyle.
             */
            if (
                typeof gridColor ===
                'string'
            ) {
                var alphaMatch =
                    gridColor.match(
                        /rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/i
                    );

                if (alphaMatch) {
                    var parsedAlpha =
                        Number(
                            alphaMatch[1]
                        );

                    if (
                        Number.isFinite(
                            parsedAlpha
                        )
                    ) {
                        alpha =
                            Math.max(
                                0,
                                Math.min(
                                    1,
                                    parsedAlpha
                                )
                            );
                    }
                }
            }

            /*
             * gridScreenSpacing was already calculated by the WebGL LOD
             * selection above.
             */

            var U = this._lmGridU || (this._lmGridU = { phase: [0, 0], viewScale: [0, 0], spacing: 0, bounds: [0, 0, 0, 0], circle: 0, color: [0, 0, 0, 0], screenSpacing: 0 });
            U.phase[0] = gridPhaseX;
            U.phase[1] = gridPhaseY;
            U.viewScale[0] = 2.0 * viewScale / width;
            U.viewScale[1] = 2.0 * viewScale / height;
            U.spacing = gridSpacing;
            U.bounds[0] = mapMinX - this.camX;
            U.bounds[1] = mapMinY - this.camY;
            U.bounds[2] = mapMaxX - this.camX;
            U.bounds[3] = mapMaxY - this.camY;
            U.circle = LM && LM.isLegendWorld ? 1.0 : 0.0;
            U.color[0] = rgba[0];
            U.color[1] = rgba[1];
            U.color[2] = rgba[2];
            U.color[3] = alpha;
            /*
             * gridScreenSpacing was already calculated by the WebGL LOD
             * selection above.
             */
            U.screenSpacing = Math.max(gridScreenSpacing, 0.0001);
            return U;
        },
        /* The start of the grid layers of a frame (renderFrame, drawFood): PixiJS hides its grid
         * and food layers at every frame start (_lmPixiFrameStart), so this frame's food may go
         * there (_lmGridGlClear, read by drawFood); false without an active PixiJS stage. */
        clearWebGLGrid() {
            this._lmGridGlClear = !!this._lmPixi && this._lmPixiActive();
        },
    });
    window._lmCore_render_pixi_world = true;
})();
