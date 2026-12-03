/* PixiJS cell renderer: fixed and jelly geometry, ordered runs, replay filters and raster slots. Shared packing with WebGL. */
(function () {
    var drawRender = window.drawRender = window.legendmod2 = (window.drawRender || {}) as DrawRender;

    window._lmMergeDescriptors(drawRender, {
        /* the body meshes, made once with the renderer (_lmPixiBuild) */
        _lmPixiCellsBuild(P) {
            var X = window.PIXI as LmPixiCellApi, G = this._lmGlslCell();
            /* the instance capacity of initWebGL's batch */
            P.cellMax = 8192;
            P.cellData = new Float32Array(P.cellMax * 10);
            var quad = P.cellQuad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            var ib = P.cellBuf = new X.Buffer({ data: P.cellData, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset: number, format: LmPixiWorldFormat) { return { buffer: ib, format: format, stride: 40, offset: offset, instance: true }; };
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
            var mesh = function (glow: boolean) {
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
            var X = window.PIXI as LmPixiCellApi, G = this._lmGlslJelly(), self = this;
            /* the arrays without gl: ensureWebGLJellyCapacity makes them at their first sizes */
            this._lmJellyCapacityWindows = undefined;
            this.glJellyStride = 11;
            this.glJellyStrokeStride = 7;
            this.glJellyVertexCapacity = this.glJellyStrokeVertexCapacity = this.glJellyIndexCapacity = this.glJellyStrokeIndexCapacity = this.glJellyDrawCapacity = 0;
            this._glJellyIdxCells = 0;
            this.ensureWebGLJellyCapacity(1, 1, 1, 1, 1);
            P.jellyU = new X.UniformGroup({
                u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            var make = function (stroke: boolean) {
                var vb = new X.Buffer({ data: stroke ? self.glJellyStrokeVertexData : self.glJellyVertexData, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
                var ib = new X.Buffer({ data: stroke ? self.glJellyStrokeIndexData : self.glJellyIndexData, usage: X.BufferUsage.INDEX | X.BufferUsage.COPY_DST });
                var at = function (offset: number, format: LmPixiWorldFormat) { return { buffer: vb, format: format, stride: stroke ? 28 : 44, offset: offset }; };
                var attrs = stroke ? { a_position: at(0, 'float32x2'), a_color: at(8, 'float32x4'), a_z: at(24, 'float32') } :
                    { a_position: at(0, 'float32x2'), a_uv: at(8, 'float32x2'), a_color: at(16, 'float32x4'), a_skinLayer: at(32, 'float32'), a_skinAlpha: at(36, 'float32'), a_z: at(40, 'float32') };
                var geom = new X.Geometry({ attributes: attrs, indexBuffer: ib, topology: 'triangle-list' });
                var res: LmPixiCellShader["resources"] = { lmJelly: P.jellyU };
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
            var X = window.PIXI as LmPixiCellApi, G = this._lmGlslHelperRings();
            P.bandData = new Float32Array(1024 * 8);
            P.bandBuf = new X.Buffer({ data: P.bandData, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset: number, format: LmPixiWorldFormat) { return { buffer: P.bandBuf, format: format, stride: 32, offset: offset, instance: true }; };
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
            var P = this._lmPixi as LmPixiCellState, d = P.bandData, n = 0, frame = this._glSkinFrame;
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
            u.u_viewScale[1] = (this._lmPxFlip ? -2.0 : 2.0) * s / this.canvasHeight;
            P.bandU.update();
            P.bands.visible = true;
        },
        /* the jelly frame _lmJellyPack wrote: vertices, the index lists that changed (all of them in a
         * new array), the draw sizes. The indices go up as master's bufferSubData: only from..to
         * (Buffer.update(size, offset); on an uploaded index buffer PixiJS 8.23 uploads at once) */
        _lmPixiJellyUpload<T extends LmPixiWorldData>(buf: LmPixiWorldBuffer<T>, data: T, from: number, to: number, geom?: LmPixiWorldGeometry) {
            if (buf.data !== data) {
                // Both the ordered and batched jelly draws share this geometry.
                // On shrinking, release the cached VAOs before the GPU buffer.
                if (geom && data.byteLength < buf.data.byteLength) this._lmPxUnloadPrivateBuffers(geom, buf);
                buf.data = data;
            } else if (to > from) buf.update((to - from) * 4, from * 4);
        },
        _lmPixiJellySubmit(P, ord) {
            var J = this._lmJellyU!, r = J.idx, s = J.viewScale;
            this._lmPixiJellyUpload(P.jellyFill.vb, this.glJellyVertexData, 0, this._glJellyVertexCount * this.glJellyStride, P.jellyFill.geom);
            this._lmPixiJellyUpload(P.jellyFill.ib, this.glJellyIndexData, r.fillFrom, r.fillTo, P.jellyFill.geom);
            P.jellyFill.geom.indexCount = r.fillTotal;
            P.jellyFill.mesh.visible = r.fillTotal > 0;
            // The stroke arrays may shrink while no band is drawn. Retire
            // their old backing buffers too; upload remains lazy until used.
            this._lmPixiJellyUpload(P.jellyBand.vb, this.glJellyStrokeVertexData, 0, this._glJellyStrokeVertexCount * this.glJellyStrokeStride, P.jellyBand.geom);
            this._lmPixiJellyUpload(P.jellyBand.ib, this.glJellyStrokeIndexData, r.strokeFrom, r.strokeTo, P.jellyBand.geom);
            P.jellyBand.geom.indexCount = r.strokeTotal;
            P.jellyBand.mesh.visible = this._glJellyStrokeVertexCount > 0 && r.strokeTotal > 0;
            this._glJellyIdxCells = J.draws;
            var u = P.jellyU.uniforms;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            /* (ordered: drawn by the runs, _lmPixiOrdJSeg; the replay filter draws them into a texture, y up) */
            u.u_viewScale[1] = (ord && this._lmPxFlip ? -2.0 : 2.0) * s / this.canvasHeight;
            P.jellyU.update();
            if (ord) P.jellyFill.mesh.visible = P.jellyBand.mesh.visible = false;
            var ss = this._lmSkinSrc, s0 = (ss && ss[0]) || P.skinNone, s1 = (ss && ss[1]) || s0, res = P.jellyFill.mesh.shader.resources;
            if (res.u_skinArray !== s0) res.u_skinArray = s0;
            if (res.u_skinArray2 !== s1) res.u_skinArray2 = s1;
        },
        /* the skin upload program of this context and the first skin texture array (a PixiJS texture
         * array source, _lmGlSkinArrayMake); the upload queue and layers are the WebGL ones */
        _lmPixiSkinsMake() {
            var P = this._lmPixi as LmPixiCellState, gl = /** @type {WebGL2RenderingContext} */ (this._lmSkinGl());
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
            /* the PixiJS sources of the arrays are destroyed (else they stay in PixiJS's texture list) */
            var ss = this._lmSkinSrc;
            if (ss) for (var i = 0; i < ss.length; i++) { try { if (ss[i]) ss[i]!.destroy(); } catch (e) { } }
            this.glSkinArray = null;
            this.glSkinArray2 = null;
            this._lmSkinSrc = null;
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            this._glSkinLayers = null;
            this._lmSkinPut = null;
        },
        /* P7, ordered mode. The frames the WebGL renderer hands to Canvas2D for the order of what is
         * drawn (transparent cells or skins, cell shadows, the replay colour filter, and the marks
         * that go on the overlay above every GPU cell: COVER_*, MB_SHADOW, MERGE, CHAT_NEW, OWN_LABEL,
         * CINEMATIC) are drawn by PixiJS in the cell order of Cell.draw: shadow, body, ring, labels and
         * marks of cell i before cell i + 1. The instances of the same writers (_lmCellPack, the text
         * pass) go in runs: a run's shadows, bodies (and virus glow) and labels are three draws, and a
         * new run starts only where a cell's body or shadow reaches something of an earlier cell the
         * run would draw after it (_lmPixiOrdAdd). What Cell.draw itself draws over the cells (a cell
         * with its labels on the overlay: an effect the label pass cannot draw, a cell outside the GPU
         * view whose marks reach the screen, a glowing "Player 1 & 2" cell) goes on a canvas of its
         * own in its place in that order (_lmPixiSlotAdd), not on the overlay above all cells.
         * Cell shadows with cell contours: the shadows of the contour rings. */
        /* canUseWebGLScene with PixiJS: the normal frame, else the ordered one where it helps */
        _lmPixiCanScene(cells) {
            this._lmPxOrd = false;
            if (this.canUseWebGLScene(cells)) return true;
            var G = this.GLW, w = this._lmGlWhy;
            if (!(w === G.ALPHA || w === G.REPLAY || w === G.SHADOWS || w === G.COVERED || (w >= G.COVER_TEAM && w <= G.COVER_LABELS) ||
                w === G.MB_SHADOW || w === G.MERGE || w === G.CHAT_NEW || w === G.OWN_LABEL || w === G.CINEMATIC) || !this._lmPixiOrdOk()) return false;
            this._lmPxOrd = true;
            if (this.canUseWebGLScene(cells)) return true;
            this._lmPxOrd = false;
            return false;
        },
        _lmPixiOrdOk() {
            var P = this._lmPixi as LmPixiCellState, ms = defaultmapsettings;
            return !!(P && P.fxOk && P.cells && this._lmPixiTextReady() && !(ms.jellyPhisycs && !P.jelly));
        },
        /* the frame's run state; the shadow of Cell.draw (the values it sets, in canvas pixels) */
        _lmPixiOrdBegin(P) {
            var O = this._lmPxO || (this._lmPxO = {
                from: 0, to: 0, fl: 0, tb: new Float64Array(256), tn: 0, bb: new Float64Array(256), bn: 0,
                tu: [0, 0, 0, 0], bu: [0, 0, 0, 0], sh: false, ring: false, shD: new Float32Array(13 * 64), shN: 0, shC: null,
                shBlur: 0, shOx: 0, shOy: 0, px: 1, segN: 0, sdN: 0, slotN: 0, t: null
            });
            O.from = O.to = O.tn = O.bn = O.shN = O.segN = O.sdN = O.slotN = 0;
            var ds = defaultSettings, ms = defaultmapsettings;
            /* jelly: the runs are ranges of the jelly index lists (_lmJellyPack, cell._lmJellyI) */
            O.jelly = !!ms.jellyPhisycs;
            O.px = (this.scale || 1) * (P.canvas.width / (this.canvasWidth || P.canvas.width));
            O.sh = !!ms.showCellShadows && this._lmShadowSeen();
            /* cell contours: the shadows of rings (_lmPixiOrdAdd) */
            O.ring = !!ms.cellContours;
            if (O.sh) {
                O.shC = this._lmPixiRgba(ds.cellShadowColor || 'rgba(0,0,0,0.35)') || [0, 0, 0, 0.35];
                var b: number | string | null | undefined = ds.cellShadowBlur;
                b = b === '' || b == null ? NaN : +b;
                O.shBlur = b >= 0 && b < Infinity ? b : 20;
                O.shOx = +(ds.cellShadowOffsetX || 0) || 0;
                O.shOy = +(ds.cellShadowOffsetY || 0) || 0;
            }
            O.t = this.ctx && typeof this.ctx.getTransform === 'function' ? this.ctx.getTransform() : null;
            /* the replay filter draws the cell layers into a texture (y up) */
            this._lmPxFlip = !!this._lmPixiReplayMatrix();
            P.ordFrames = (P.ordFrames || 0) + 1;
            return O;
        },
        /* the ordered cell pass (drawPixiTextPass): bodies, rings, labels and marks, the canvases of
         * the cells Cell.draw draws over the cells, in LM.cells order */
        _lmPixiOrdPass(cellsArray) {
            var P = this._lmPixi as LmPixiCellState, f = this._glSkinFrame, O = this._lmPixiOrdBegin(P);
            var one = this._lmPxOne || (this._lmPxOne = [null]), ring = !!(window.legendmod && window.legendmod.multiBoxPlayerExists);
            try {
                for (var i = 0; i < cellsArray.length; i++) {
                    var c = cellsArray[i];
                    if (!c || c.removed) continue;
                    var gpu = c._webglRendered, onFg = c._lmFgLab === f;
                    if (!gpu && !onFg) continue;
                    if (gpu) this._lmPixiOrdAdd(c);
                    if (onFg) {
                        this._lmPixiSlotAdd(c);
                        continue;
                    }
                    /* its multibox ring over the body, under the labels (a cell of _lmGlMarks 0 gets it there) */
                    if (ring && c._lmFgOk !== f) this._lmPixiRingOne(c);
                    var m0 = this._lmTextBatchN || 0, fl = O.fl;
                    one[0] = c;
                    this._lmTextPassCells(one);
                    this._lmPixiOrdText(O, O.fl === fl ? m0 : 0);
                }
            } finally {
                one[0] = null;
            }
            this._lmPixiOrdFlush();
        },
        /* the union of the labels this cell queued from index m0 on, as a box of the run */
        _lmPixiOrdText(O, m0) {
            var n = this._lmTextBatchN || 0, d = this.glTextAtlasData;
            if (n <= m0) return;
            var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            var pad = (O && O.px > 0 && isFinite(O.px)) ? 1 / O.px : 0;
            for (var q = m0; q < n; q++) {
                var o = q * 11, hw = d[o + 2] + pad, hh = d[o + 3] + pad, yy = d[o + 1] + d[o + 4];
                if (d[o] - hw < x0) x0 = d[o] - hw;
                if (d[o] + hw > x1) x1 = d[o] + hw;
                if (yy - hh < y0) y0 = yy - hh;
                if (yy + hh > y1) y1 = yy + hh;
            }
            O.tb = this._lmPxBoxPut(O.tb, O.tn, O.tu, x0, y0, x1, y1);
            O.tn++;
        },
        /* box k of a list (4 numbers each; u: the union of the list) */
        _lmPxBoxPut(b, k, u, x0, y0, x1, y1) {
            if ((k + 1) * 4 > b.length) {
                var g = new Float64Array(b.length * 2);
                g.set(b);
                b = g;
            }
            var o = k * 4;
            b[o] = x0; b[o + 1] = y0; b[o + 2] = x1; b[o + 3] = y1;
            if (!k) { u[0] = x0; u[1] = y0; u[2] = x1; u[3] = y1; }
            else {
                if (x0 < u[0]) u[0] = x0;
                if (y0 < u[1]) u[1] = y0;
                if (x1 > u[2]) u[2] = x1;
                if (y1 > u[3]) u[3] = y1;
            }
            return b;
        },
        _lmPxBoxHit(b, n, u, x0, y0, x1, y1) {
            if (!n || x1 < u[0] || x0 > u[2] || y1 < u[1] || y0 > u[3]) return false;
            for (var o = 0; o < n * 4; o += 4) {
                if (x0 < b[o + 2] && x1 > b[o] && y0 < b[o + 3] && y1 > b[o + 1]) return true;
            }
            return false;
        },
        /* a GPU cell into the run: its body (and shadow); a new run first when they reach a label of
         * the run (or the shadow a body of it), which this cell must cover */
        _lmPixiOrdAdd(c) {
            var P = this._lmPixi as LmPixiCellState, O = this._lmPxO, d = P.cellData, U = this._lmCellU!, ci, x, y, r, vir, R, jo = 0;
            if (!O) return;
            if (O.jelly) {
                /* a jelly body: its centre vertex (deformation included), its perimeter within 1.25 r
                 * (spikes, wobble), its contour ring or bands 10 more */
                ci = c._lmJellyI;
                if (!(ci >= 0)) return;
                var jv = this.glJellyVertexData;
                jo = this.glJellyDrawStarts[ci] * this.glJellyStride;
                x = jv[jo];
                y = jv[jo + 1];
                r = c.size;
                vir = !!c.isVirus;
                R = r * 1.25 + 10;
            } else {
                ci = c._lmGpuI;
                if (!(ci >= 0)) return;
                var o = ci * 10;
                x = d[o];
                y = d[o + 1];
                r = d[o + 2];
                vir = d[o + 7] < -1.5;
                R = r + (vir ? U.virusExtraRadius : Math.max(0, U.contour[1]));
            }
            var hit = this._lmPxBoxHit(O.tb, O.tn, O.tu, x - R, y - R, x + R, y + R);
            var sh = O.sh && !c.isEjected && !c.isFood, sx = 0, sy = 0, sr = 0, se = 0, si = 0;
            if (sh) {
                /* Canvas2D: the shadow of the body fill (a virus: of its fill and stroke) */
                sr = vir ? r + Math.max(0, +defaultSettings.virusStrokeSize || 0) * 0.5 : r;
                /* jelly: the mean radius of its perimeter (the soft disc stands for the polygon Cell.draw fills) */
                if (O.jelly && !vir) {
                    var jn = this.glJellyDrawCounts[ci], jp = this.glJellyVertexData, js = this.glJellyStride, j0 = jo + js, sum = 0;
                    for (var q = 0; q < jn; q++, j0 += js) sum += Math.sqrt((jp[j0] - x) * (jp[j0] - x) + (jp[j0 + 1] - y) * (jp[j0 + 1] - y));
                    if (jn > 2) sr = sum / jn;
                }
                /* cell contours: Cell.draw strokes the body (lineWidth 20) instead of filling it, the
                 * shadow is that ring's (a virus keeps its fill) */
                if (O.ring && !vir) {
                    si = Math.max(0, sr - 10);
                    sr += 10;
                }
                sx = x + O.shOx / O.px;
                sy = y + O.shOy / O.px;
                se = sr + 1.5 * O.shBlur / O.px + 2 / O.px;
                if (!hit) hit = this._lmPxBoxHit(O.tb, O.tn, O.tu, sx - se, sy - se, sx + se, sy + se) ||
                    this._lmPxBoxHit(O.bb, O.bn, O.bu, sx - se, sy - se, sx + se, sy + se);
            }
            /* (_lmPxStrict: one run per cell, the reference of glbatch.js --pixi) */
            if (hit || this._lmPxStrict) this._lmPixiOrdFlush();
            if (ci + 1 > O.to) O.to = ci + 1;
            if (O.sh) {
                O.bb = this._lmPxBoxPut(O.bb, O.bn, O.bu, x - R, y - R, x + R, y + R);
                O.bn++;
            }
            /* jelly bands (the second draw of a run) of this body: a later body of the run that reaches
             * them covers them, so it starts a new run (as a label) */
            if (O.jelly && this.glJellyDrawBands[ci] > 0) {
                O.tb = this._lmPxBoxPut(O.tb, O.tn, O.tu, x - R, y - R, x + R, y + R);
                O.tn++;
            }
            if (sh) {
                var ms = defaultmapsettings, ds = defaultSettings, a = O.shC![3];
                /* the alpha the fill has in Cell.draw */
                if (vir) { if (ms.transparentViruses && ds.virusAlpha < 0.99) a *= +ds.virusAlpha || 0; }
                else if (ms.transparentCells && ds.cellsAlpha < 0.99) a *= ds.cellsAlpha;
                if (!(a > 0)) return;
                if ((O.shN + 1) * 13 > O.shD.length) {
                    var g = new Float32Array(O.shD.length * 2);
                    g.set(O.shD);
                    O.shD = g;
                }
                var D = O.shD, p = O.shN * 13;
                D[p] = sx; D[p + 1] = sy; D[p + 2] = sr;
                D[p + 3] = O.shC![0]; D[p + 4] = O.shC![1]; D[p + 5] = O.shC![2]; D[p + 6] = a;
                /* shadow only (_lmGlslSoftDisc: -1 - blur) */
                D[p + 7] = -1 - O.shBlur;
                /* (_lmGlslSoftDisc: shadow only, x of the gradient the inner radius of a ring) */
                D[p + 8] = si; D[p + 9] = 0; D[p + 10] = 0; D[p + 11] = 1; D[p + 12] = 1;
                O.shN++;
            }
        },
        /* the run's bodies (after their shadows, with the virus glow) into the cell pass, in order */
        _lmPixiOrdEmit() {
            var P = this._lmPixi as LmPixiCellState, O = this._lmPxO;
            if (!P || !O || O.to <= O.from) return;
            var pool = P.textPool;
            if (O.shN) {
                var sp = P.ordSh || (P.ordSh = []), b = sp[O.sdN] || (sp[O.sdN] = this._lmPixiOrdShRun(P));
                O.sdN++;
                b.base = this._lmPxArenaPut(b.A, O.shD, 0, O.shN);
                b.n = O.shN;
                /* (the y flipped view in the replay filter) */
                b.shader = P.ordShSh[this._lmPxFlip ? 1 : 0];
                this._lmPixiFxView(P);
                this._lmPxAdd(pool, b.rc);
                O.shN = 0;
            }
            if (O.jelly) {
                /* jelly: the fill and band indices of the run's bodies (_lmJellyBuildIndices ranges) */
                var J = this._lmPixiOrdJSeg(P, O.segN++), l = O.to - 1, cn = this.glJellyDrawCounts;
                var fa = this.glJellyFillIdxStarts, sa = this.glJellyStrokeIdxStarts;
                J.fill.base = fa[O.from];
                J.fill.n = fa[l] + cn[l] * (3 + 6 * this.glJellyDrawRings[l]) - J.fill.base;
                J.band.base = sa[O.from];
                J.band.n = sa[l] + cn[l] * this.glJellyDrawBands[l] * 6 - J.band.base;
                if (J.fill.n > 0) this._lmPxAdd(pool, J.fill.rc);
                if (J.band.n > 0 && this._glJellyStrokeVertexCount > 0) this._lmPxAdd(pool, J.band.rc);
            } else {
                /* the run's bodies: instances from .. to of the frame's instance buffer (P.cellBuf) */
                var S = this._lmPixiOrdSeg(P, O.segN++), n = O.to - O.from;
                S.body.base = S.glow.base = O.from;
                S.body.n = S.glow.n = n;
                this._lmPxAdd(pool, S.body.rc);
                var U = this._lmCellU;
                if (U && U.virusGlowOn && U.virusGlowSize > 0) this._lmPxAdd(pool, S.glow.rc);
            }
            O.from = O.to;
            O.bn = 0;
        },
        /* the run is drawn: its bodies, then its labels queued so far */
        _lmPixiOrdFlush() {
            var O = this._lmPxO;
            this._lmPixiOrdEmit();
            if (this._lmTextBatchN) this._lmTextFlush();
            if (O) O.tn = 0;
        },
        /* a label mesh (or ring) of the ordered pass is next in the pool: the run's bodies before it */
        _lmPixiOrdBefore() {
            var O = this._lmPxO;
            if (!this._lmPxOrdOn || !O) return;
            this._lmPixiOrdEmit();
            O.tn = 0;
            O.fl++;
        },
        /* body run k: draws of the body and glow shaders from the frame's instance buffer (the one
         * the normal frame draws, P.cellBuf: an arena with a geometry of its own, _lmPxArena) */
        _lmPixiOrdSeg(P, k) {
            var segs = P.ordSegs || (P.ordSegs = []);
            if (segs[k]) return segs[k];
            var X = window.PIXI as LmPixiCellApi;
            var A = this._lmPxArena(P, 'cells', 10, { a_cellPos: [0, 'float32x2'], a_radius: [8, 'float32'], a_color: [12, 'float32x4'], a_skinLayer: [28, 'float32'],
                a_skinAlpha: [32, 'float32'], a_z: [36, 'float32'] }, ['a_unitPos', P.cellQuad], P.cellBuf, P.cellData);
            var st = function (src: LmPixiCellMesh) {
                var s = X.State.for2d();
                s.depthTest = src.state.depthTest;
                s.depthMask = src.state.depthMask;
                return s;
            };
            return (segs[k] = { body: this._lmPxRun(A, P.cells.shader, st(P.cells)), glow: this._lmPxRun(A, P.cellsGlow.shader, st(P.cellsGlow)) });
        },
        /* jelly run k: the fill and band meshes' geometries drawn from an index range (_lmPxRunDraw) */
        _lmPixiOrdJSeg(P, k) {
            var segs = P.ordJSegs || (P.ordJSegs = []);
            if (segs[k]) return segs[k];
            var X = window.PIXI as LmPixiCellApi;
            var st = function (src: LmPixiCellMesh) {
                var s = X.State.for2d();
                s.depthTest = src.state.depthTest;
                s.depthMask = src.state.depthMask;
                return s;
            };
            var F = P.jellyFill, B = P.jellyBand;
            return (segs[k] = { fill: this._lmPxRun({ indexed: true, geom: F.geom }, F.mesh.shader, st(F.mesh)), band: this._lmPxRun({ indexed: true, geom: B.geom }, B.mesh.shader, st(B.mesh)) });
        },
        /* a shadow draw of a run: soft discs (_lmGlslSoftDisc) from the shadow arena; its two shaders
         * (view, y flipped view) are shared by every run */
        _lmPixiOrdShRun(P) {
            var X = window.PIXI as LmPixiCellApi;
            if (!P.ordShSh) {
                P.ordShSh = [new X.Shader({ glProgram: P.fxProg.sdisc, resources: { lmDisc: P.fxDisc } }), new X.Shader({ glProgram: P.fxProg.sdisc, resources: { lmDisc: P.fxDiscF } })];
            }
            var A = this._lmPxArena(P, 'shadows', 13, { a_center: [0, 'float32x2'], a_radius: [8, 'float32'], a_color: [12, 'float32x4'], a_blur: [28, 'float32'],
                a_grad: [32, 'float32x3'], a_gradA: [44, 'float32x2'] }, ['a_unitPos', P.fxQuad]);
            return this._lmPxRun(A, P.ordShSh[0], X.State.for2d());
        },
        /* the replay colour filter of Cell.draw's Canvas2D branch (style.filter) as a colour matrix, or null */
        _lmPixiReplayMatrix() {
            var LM = window.legendmod;
            if (!LM || !LM._isReplay) return null;
            if (window.replayGreyScale) return [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722];
            if (window.replaySepia) return [0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131];
            /* hue-rotate(90deg) of the Filter Effects spec (cos 0, sin 1) */
            if (window.replayHueRotate) return [0.213 - 0.213, 0.715 - 0.715, 0.072 + 0.928, 0.213 + 0.143, 0.715 + 0.140, 0.072 - 0.283, 0.213 - 0.787, 0.715 + 0.715, 0.072 + 0.072];
            return null;
        },
        /* ordered frames: the cell layers through the replay filter while one is chosen */
        _lmPixiReplay(P) {
            var m = this._lmPixiReplayMatrix(), on = !!m && this._lmPxFlip;
            var X = window.PIXI as LmPixiCellApi, F = P.replayF;
            if (on && !F) {
                F = P.replayF = new X.ColorMatrixFilter();
                /* its texture antialiased as the canvas (the jelly polygons have no edge of their own) */
                F.antialias = 'inherit';
                P.replayArea = new X.Rectangle(0, 0, 1, 1);
            }
            if (on) {
                F!.matrix = [m![0], m![1], m![2], 0, 0, m![3], m![4], m![5], 0, 0, m![6], m![7], m![8], 0, 0, 0, 0, 0, 1, 0];
                P.replayArea!.width = this.canvasWidth || 1;
                P.replayArea!.height = this.canvasHeight || 1;
            }
            var ls = [P.layers.bands, P.layers.text];
            for (var i = 0; i < ls.length; i++) {
                ls[i].filters = on ? [F] : null;
                ls[i].filterArea = on ? P.replayArea : null;
            }
        },
        _lmPixiRasterResize(S: LmPixiRasterSlot, X: LmPixiCellApi, nw: number, nh: number) {
            var cv = document.createElement('canvas'), ctx: CanvasRenderingContext2D | null = null, src: LmPixiSlotSource | null = null, tex: LmPixiSlotTexture | null = null, sp = S.sprite, created: LmPixiSlotSprite | null = null;
            var oldTex = sp && sp.texture, oldSrc = S.src, oldCv = S.canvas;
            try {
                cv.width = nw;
                cv.height = nh;
                ctx = cv.getContext('2d');
                if (!ctx) throw new Error('Pixi ordered slot: no 2D context');
                if (typeof this._lmPixiCanvasTexture === 'function') {
                    var C = this._lmPixiCanvasTexture(cv, nw, nh);
                    src = C.src as LmPixiSlotSource;
                    tex = C.tex as LmPixiSlotTexture;
                } else {
                    src = new X.CanvasSource({ resource: cv, width: nw, height: nh, resolution: 1, autoGarbageCollect: false });
                    tex = new X.Texture({ source: src });
                }
                if (!sp) created = new X.Sprite(tex);
                else sp.texture = tex;
            } catch (e) {
                try { if (sp && sp.texture === tex) sp.texture = oldTex!; } catch (cleanup) { }
                try { if (created && typeof created.destroy === 'function') created.destroy(); } catch (cleanup) { }
                try {
                    if (tex && !tex.destroyed) tex.destroy(true);
                    else if (src && !src.destroyed) src.destroy();
                } catch (cleanup) {
                    try { if (src && !src.destroyed) src.destroy(); } catch (ignored) { }
                }
                cv.width = cv.height = 0;
                throw e;
            }
            S.canvas = cv;
            S.ctx = ctx as LmPixiSlotContext;
            S.src = src;
            S.sprite = sp || created;
            S.cw = nw;
            S.ch = nh;
            try {
                if (oldTex && !oldTex.destroyed) oldTex.destroy(true);
                else if (oldSrc && !oldSrc.destroyed) oldSrc.destroy();
            } catch (cleanup) {
                try { if (oldSrc && !oldSrc.destroyed) oldSrc.destroy(); } catch (ignored) { }
            }
            if (oldCv && oldCv !== cv) oldCv.width = oldCv.height = 0;
        },
        /* Compute clamped physical viewport bounds [x0, y0, x1, y1] for an ordered cell slot. */
        _lmPixiSlotBounds(c: LmCell, P: LmPixiCellState, O: LmPixiOrderedState, out: Float64Array): boolean {
            var t = O.t!, W = P.canvas.width, H = P.canvas.height, f = this._glSkinFrame;
            if (!Number.isFinite(W) || !Number.isFinite(H) || !(W > 0 && H > 0)) throw new Error('Pixi ordered slot: non-finite bounds');
            var r = c.size * (1 + (typeof _EAT_PULSE_MAGNITUDE === 'number' ? _EAT_PULSE_MAGNITUDE : 0)), nick = c.targetNick;
            var fx = typeof SpecialEffectPlayers !== 'undefined' && SpecialEffectPlayers && nick ? SpecialEffectPlayers[nick] : null;
            var hw = r * (typeof fx === 'string' && fx ? this._lmSpFxReach(fx) : 1.2), hh = hw;
            this._lmLabelExt2D(c);
            if (this._lmExtW > hw) hw = this._lmExtW;
            if (this._lmExtH > hh) hh = this._lmExtH;
            /* the teammate indicator above it */
            if (c.size + 160 > hh) hh = c.size + 160;
            if (hw < 60) hw = 60;
            var full = false, ce = c.lmChatLine ? c.lmChatLine() : null;
            if (ce) {
                if (c._lmChatAt === ce.time && c._lmChatW! > 0) {
                    hw = Math.max(hw, c._lmChatW! * 0.55 + 4);
                    hh = Math.max(hh, Math.abs(c._lmChatDy!) + 1.2 * c._lmChatH!);
                } else full = true;
            }
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            var minWx = c.x - hw, maxWx = c.x + hw, minWy = c.y - hh, maxWy = c.y + hh;
            if (!full && ms && ms.jellyPhisycs && !c.removed && !c._webglRendered &&
                c.points && c.points.length >= 3 && c._jellyFrameId === this._jellyFrameId) {
                var jp = c._lmJp, pts = c.points, contourPad = ms.cellContours ? 100 : 0;
                if (jp && c._lmJa === pts && c._lmJn === pts.length && jp.length >= pts.length * 3) {
                    for (var pi = 0; pi < pts.length; pi++) {
                        var pxw = jp[pi * 3], pyw = jp[pi * 3 + 1];
                        if (!Number.isFinite(pxw) || !Number.isFinite(pyw)) { full = true; break; }
                        if (pxw - contourPad < minWx) minWx = pxw - contourPad;
                        if (pxw + contourPad > maxWx) maxWx = pxw + contourPad;
                        if (pyw - contourPad < minWy) minWy = pyw - contourPad;
                        if (pyw + contourPad > maxWy) maxWy = pyw + contourPad;
                    }
                } else {
                    for (var pi = 0; pi < pts.length; pi++) {
                        var pt = pts[pi], pxw = pt ? pt.x : NaN, pyw = pt ? pt.y : NaN;
                        if (!Number.isFinite(pxw) || !Number.isFinite(pyw)) { full = true; break; }
                        if (pxw - contourPad < minWx) minWx = pxw - contourPad;
                        if (pxw + contourPad > maxWx) maxWx = pxw + contourPad;
                        if (pyw - contourPad < minWy) minWy = pyw - contourPad;
                        if (pyw + contourPad > maxWy) maxWy = pyw + contourPad;
                    }
                }
            }
            var x0 = 0, y0 = 0, x1 = W, y1 = H;
            if (!full) {
                minWx -= 8; maxWx += 8; minWy -= 8; maxWy += 8;
                var ta = t.a, tb = t.b || 0, tc = t.c || 0, td = t.d, te = t.e, tf = t.f;
                var cx = (minWx + maxWx) * 0.5, cy = (minWy + maxWy) * 0.5;
                var ehw = (maxWx - minWx) * 0.5, ehh = (maxWy - minWy) * 0.5;
                var sx = ta * cx + tc * cy + te, sy = tb * cx + td * cy + tf;
                var hx = Math.abs(ta) * ehw + Math.abs(tc) * ehh;
                var hy = Math.abs(tb) * ehw + Math.abs(td) * ehh;
                var mbPx = c._lmGlowFg === f ? 60 : 0;
                var hasSh = !!(O.sh && !c.isEjected && !c.isFood);
                var shBlur = hasSh ? Math.max(0, Math.min(100, O.shBlur || 0)) : 0;
                var shPad = hasSh ? (shBlur > 0 ? 2 * shBlur + 2 : 2) : 0;
                var ox = hasSh ? (O.shOx || 0) : 0, oy = hasSh ? (O.shOy || 0) : 0;
                var padL = Math.max(mbPx, shPad + Math.max(0, -ox));
                var padR = Math.max(mbPx, shPad + Math.max(0, ox));
                var padT = Math.max(mbPx, shPad + Math.max(0, -oy));
                var padB = Math.max(mbPx, shPad + Math.max(0, oy));
                x0 = Math.max(0, Math.floor(sx - hx - padL));
                x1 = Math.min(W, Math.ceil(sx + hx + padR));
                y0 = Math.max(0, Math.floor(sy - hy - padT));
                y1 = Math.min(H, Math.ceil(sy + hy + padB));
                if (!Number.isFinite(x0) || !Number.isFinite(y0) || !Number.isFinite(x1) || !Number.isFinite(y1)) {
                    throw new Error('Pixi ordered slot: non-finite bounds');
                }
            }
            out[0] = x0; out[1] = y0; out[2] = x1; out[3] = y1;
            return x1 > x0 && y1 > y0;
        },
        _lmPixiSlotShouldResize(S: LmPixiRasterSlot, bw: number, bh: number, nw: number, nh: number, f: number, prevBytes: number): boolean {
            if (!S.ctx || !S.src || !S.sprite || S.cw < bw || S.ch < bh) {
                S.lowFrame = 0;
                return true;
            }
            var curArea = S.cw * S.ch, nextArea = nw * nh;
            if (nextArea * 2 >= curArea) {
                S.lowFrame = 0;
                return false;
            }
            var saved = curArea - nextArea, consecutive = S.lastF === f - 1;
            if (nextArea * 4 <= curArea || saved > 65536 || prevBytes > 64 * 1048576 || !consecutive) {
                S.lowFrame = 0;
                return true;
            }
            if (S.lowFrame === f - 1) {
                S.lowFrame = 0;
                return true;
            }
            S.lowFrame = f;
            return false;
        },
        /* a cell Cell.draw draws over the cells this frame (its labels on the overlay: _lmLabelsOnFg):
         * a 2D canvas over its box on screen, drawn in this place of the cell order */
        _lmPixiSlotAdd(c) {
            var P = this._lmPixi as LmPixiCellState, O = this._lmPxO, X = window.PIXI as LmPixiCellApi;
            if (!P || !O || !O.t) throw new Error('Pixi ordered slot: missing ordered state');
            var box = O.slotBox || (O.slotBox = new Float64Array(4));
            if (!this._lmPixiSlotBounds(c, P, O, box)) return;
            var x0 = box[0], y0 = box[1], bw = box[2] - x0, bh = box[3] - y0;
            var W = P.canvas.width, f = this._glSkinFrame, slots = P.slots || (P.slots = []), k = O.slotN++;
            var S = slots[k] || (slots[k] = { canvas: null, ctx: null, src: null, sprite: null, cw: 0, ch: 0, uw: 0, uh: 0, paintF: -1, lowFrame: 0 });
            var nw = Math.ceil(bw / 64) * 64, nh = Math.ceil(bh / 64) * 64;
            if (this._lmPixiSlotShouldResize(S, bw, bh, nw, nh, f, P.slotBytes || 0)) {
                this._lmPixiRasterResize!(S, X, nw, nh);
            }
            S.lastF = f;
            S.paintF = -1;
            S.uw = bw;
            S.uh = bh;
            var ctx = S.ctx as LmPixiSlotContext;
            ctx._lmPxSlot = true;
            ctx._lmPxOx = x0;
            ctx._lmPxOy = y0;
            S.ox = x0;
            S.oy = y0;
            var dp = W / (this.canvasWidth || W);
            S.sprite!.x = x0 / dp;
            S.sprite!.y = y0 / dp;
            S.sprite!.width = S.cw / dp;
            S.sprite!.height = S.ch / dp;
            /* Reserve hidden; first acquisition in _lmPixiSlotOf performs full clear and exposes sprite. */
            this._lmPixiOrdFlush();
            this._lmPxAdd(P.textPool, S.sprite!);
            S.sprite!.visible = false;
            S.used = true;
            c._lmPxSlotF = f;
            c._lmPxSlotK = k;
        },
        /* renderFrame's cell loop: the canvas of this cell's place (the frame's transform, moved to
         * the box), or null */
        _lmPixiSlotOf(c) {
            var P = this._lmPixi as LmPixiCellState, O = this._lmPxO, f = this._glSkinFrame;
            if (!P || !O || !O.t || c._lmPxSlotF !== f || !P.slots) return null;
            var S = P.slots[c._lmPxSlotK];
            if (!S || !S.ctx || !S.src || !S.sprite || !S.used || S.lastF !== f) return null;
            var t = O.t, x = S.ctx;
            if (S.paintF !== f) {
                x.setTransform(1, 0, 0, 1, 0, 0);
                x.clearRect(0, 0, S.cw, S.ch);
                S.paintF = f;
            }
            x.setTransform(t.a, t.b, t.c, t.d, t.e - S.ox!, t.f - S.oy!);
            x.globalAlpha = 1;
            S.sprite.visible = true;
            return x;
        },
        /* _lmFgFor: the cell's transform (from #canvas) moved to the slot's box */
        _lmPixiSlotShift(fg) {
            var t = fg.getTransform();
            fg.setTransform(t.a, t.b, t.c, t.d, t.e - fg._lmPxOx, t.f - fg._lmPxOy);
        },
        _lmPixiSlotFree(S: LmPixiRasterSlot) {
            if (!S) return;
            var sp = S.sprite, tx = sp && sp.texture, src = S.src, canvas = S.canvas;
            S.src = S.sprite = S.ctx = S.canvas = null;
            S.used = false;
            try { if (sp && sp.parent) sp.parent.removeChild(sp); } catch (e) { }
            try {
                if (tx && !tx.destroyed) tx.destroy(true);
                else if (src && !src.destroyed) src.destroy();
            } catch (e) {
                try { if (src && !src.destroyed) src.destroy(); } catch (cleanup) { }
            }
            try { if (sp && !sp.destroyed && typeof sp.destroy === 'function') sp.destroy(); } catch (e) { }
            if (canvas) canvas.width = canvas.height = 0;
        },
        /* before presenting: only acquired slot canvases drawn in this frame are uploaded; the last
         * slots, not used for 300 frames (or 60 under pressure), are let go */
        _lmPixiSlotsSync(P) {
            var sl = P.slots, f = this._glSkinFrame;
            if (!sl) return;
            var bytes = 0;
            for (var k = 0; k < sl.length; k++) {
                var S = sl[k];
                // Approximate canvas RGBA plus texture RGBA, not driver overhead.
                if (S.canvas) bytes += S.cw * S.ch * 8;
                if (!S.used) continue;
                S.used = false;
                if (S.lastF === f && S.paintF === f) {
                    if (S.src) S.src.update();
                } else if (S.sprite) {
                    S.sprite.visible = false;
                }
            }
            while (sl.length) {
                var last = sl[sl.length - 1];
                var age = f - (last.lastF || 0);
                // Keep the old 300-frame expiry, but release cold trailing
                // slots earlier under pressure. Never remove an active slot.
                if (age <= 300 && !(bytes > 64 * 1048576 && age > 60)) break;
                if (last.canvas) bytes -= last.cw * last.ch * 8;
                sl.pop();
                this._lmPixiSlotFree!(last);
            }
            P.slotBytes = bytes;
        },
        /* Roll back any partially queued or exposed cell-scene work on false/throw so Canvas2D fallback draws cleanly */
        _lmPixiAbortCellScene(P: LmPixiCellState) {
            if (!P) return;
            try { if (P.textPool && typeof this._lmPxRestart === 'function') this._lmPxRestart(P, P.textPool); } catch (e0) { }
            try {
                if (P.slots) {
                    for (var k = 0; k < P.slots.length; k++) {
                        if (P.slots[k]) {
                            P.slots[k].used = false;
                            P.slots[k].paintF = -1;
                            if (P.slots[k].sprite) P.slots[k].sprite!.visible = false;
                        }
                    }
                }
            } catch (e1) { }
            if (P.cells) P.cells.visible = false;
            if (P.cellsGlow) P.cellsGlow.visible = false;
            if (P.jellyFill && P.jellyFill.mesh) P.jellyFill.mesh.visible = false;
            if (P.jellyBand && P.jellyBand.mesh) P.jellyBand.mesh.visible = false;
            if (P.bands) P.bands.visible = false;
            if (P.mbRing && P.mbRing.mesh) P.mbRing.mesh.visible = false;
            if (P.layers) {
                if (P.layers.text) { P.layers.text.filters = null; P.layers.text.filterArea = null; }
                if (P.layers.bands) { P.layers.bands.filters = null; P.layers.bands.filterArea = null; }
            }
            this._lmPxOrdOn = false;
            this._lmPxOrd = false;
            this._lmPxSlots = false;
            this._lmPxFlip = false;
            this._lmTextBatchOn = false;
            this._lmTextBatchN = 0;
            P.textTo = null;
            P.textOwner = null;
            this._glJellyIdxCells = 0;
            if (this._lmOppBandsAt === this._glSkinFrame) this._lmOppBandsAt = 0;
        },
        /* renderFrame's cell scene with PixiJS: the bodies of the GPU cells (_webglRendered /
         * _webglZ set as drawWebGLCellBatch sets them, so Cell.draw skips their bodies). false:
         * the whole frame goes to Canvas2D (flags reset; GLW.PIXI_TODO for a skin). */
        drawPixiCellScene(cellsArray) {
            var P = this._lmPixi as LmPixiCellState;
            if (!P || !P.cells || !this._lmPixiActive() || !cellsArray || !cellsArray.length) return false;
            var t0 = performance.now();
            /* what the stand-in contexts drew under the cells is complete (its labels are queued in
             * the same label batch the cell pass uses) */
            if (P.fx) this._lmPixiFxClose();
            /* jelly bodies (P4): the jelly half of the WebGL batch, its meshes here */
            if (defaultmapsettings.jellyPhisycs) {
                if (!P.jelly) return false;
                /* ordered mode (P7): the jelly bodies go with the labels in the cell order too */
                var ordJ = !!this._lmPxOrd;
                var jn = this._lmJellyPack(cellsArray);
                if (jn < 0) return false;
                if (jn === 0 && !ordJ) return true;
                if (this._lmPixiTextReady() && !this.drawPixiTextPass(cellsArray, ordJ)) {
                    if (typeof this._lmPixiAbortCellScene === 'function') this._lmPixiAbortCellScene(P);
                    this._lmGlWhy = this.GLW.PIXI_TODO;
                    /* the index lists this pack changed were not uploaded: all of them again next time */
                    this._glJellyIdxCells = 0;
                    return false;
                }
                if (jn > 0) this._lmPixiJellySubmit(P, ordJ);
                this._lmPixiBands(cellsArray, true);
                if (P.fx && !ordJ) this._lmPixiMbRings();
                if (ordJ) this._lmPixiReplay(P);
                if (window.clientProfiler) window.clientProfiler.recordWebGL(performance.now() - t0);
                return true;
            }
            /* skins only once the arrays are there (_lmPixiSkinsMake) */
            var n = this._lmCellPack(cellsArray, P.cellData, P.cellMax, !this.glSkinArray);
            if (n < 0) {
                if (this._lmPackNoSkin) this._lmGlWhy = this.GLW.PIXI_TODO;
                return false;
            }
            /* ordered mode (P7): the bodies go with the labels in the cell order (_lmPixiOrdPass) */
            var ord = !!this._lmPxOrd;
            if (n === 0 && !ord) return true;
            /* the labels and marks of these cells (render-pixi-text.js); one it cannot draw: Canvas2D */
            if (this._lmPixiTextReady() && !this.drawPixiTextPass(cellsArray, ord)) {
                if (typeof this._lmPixiAbortCellScene === 'function') this._lmPixiAbortCellScene(P);
                this._lmGlWhy = this.GLW.PIXI_TODO;
                return false;
            }
            var U = this._lmCellU!, s = U.viewScale, u = P.cellU.uniforms;
            u.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = 2.0 * s / this.canvasWidth;
            /* (the replay filter draws them into a texture, y up: _lmPixiReplay) */
            u.u_viewScale[1] = (ord && this._lmPxFlip ? -2.0 : 2.0) * s / this.canvasHeight;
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
            /* (the ordered runs draw from it too: _lmPixiOrdSeg) */
            if (n > 0) P.cellBuf.update(n * 40);
            if (!ord) {
                P.cellGeom.instanceCount = n;
                P.cells.visible = true;
                P.cellsGlow.visible = !!(U.virusGlowOn && U.virusGlowSize > 0);
            }
            this._lmPixiBands(cellsArray, false);
            /* the multibox rings over the GPU bodies, under the labels (drawWebGLMultiboxRings; the
             * ordered pass draws each with its cell) */
            if (P.fx && !ord) this._lmPixiMbRings();
            if (ord) this._lmPixiReplay(P);
            if (window.clientProfiler) window.clientProfiler.recordWebGL(performance.now() - t0);
            return true;
        }
    });
    window._lmCore_render_pixi_cells = true;
})();
