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
            S.bodyAcquireF = -1;
            S.nativeBodyF = -1;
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
            var frame = P.frameN || 0;
            if (S.nativeBodyF === frame || (P.liveSuffixJournal && P.liveSuffixJournal.has(S))) {
                P.linkFail = 'Pixi ordered slot reused after native suffix';
                return null;
            }
            var t = O.t, x = S.ctx;
            if (S.paintF !== f) {
                x.setTransform(1, 0, 0, 1, 0, 0);
                x.clearRect(0, 0, S.cw, S.ch);
                S.paintF = f;
                S.bodyAcquireF = frame;
            } else {
                S.bodyAcquireF = -1;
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
            var sl = P.slots, f = this._glSkinFrame, frame = P.frameN || 0;
            if (P.liveSuffixJournal && P.liveSuffixJournal.size > 0) {
                var openJournal = false;
                P.liveSuffixJournal.forEach(function (tx) { if (tx && !tx.bailed && tx.ops.length > 0) openJournal = true; });
                P.liveSuffixJournal.clear();
                if (openJournal) {
                    P.linkFail = 'unfinalized live suffix journal before sync';
                    return;
                }
            }
            if (P.liveSuffixQuarantine) P.liveSuffixQuarantine.clear();
            if (!sl) return;
            var bytes = 0;
            for (var k = 0; k < sl.length; k++) {
                var S = sl[k];
                // Approximate canvas RGBA plus texture RGBA, not driver overhead.
                if (S.canvas) bytes += S.cw * S.ch * 8;
                if (!S.used) continue;
                S.used = false;
                if (S.lastF === f && S.paintF === f) {
                    if (S.nativeBodyF === frame) {
                        if (S.sprite && S.sprite.visible) S.sprite.visible = false;
                    } else if (S.src) {
                        S.src.update();
                    }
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
                if (P.liveSuffixJournal) P.liveSuffixJournal.clear();
                if (P.liveSuffixQuarantine) P.liveSuffixQuarantine.clear();
                if (P.slots) {
                    for (var k = 0; k < P.slots.length; k++) {
                        if (P.slots[k]) {
                            P.slots[k].used = false;
                            P.slots[k].paintF = -1;
                            P.slots[k].bodyAcquireF = -1;
                            P.slots[k].nativeBodyF = -1;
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
        },

        /* B26-B31: Ordered live-cell suffix composition, shared effect budgets, COW raster pins,
         * ordinary body/band/contour composition, and verified live dynamic jelly fill/contour. */
        _lmPixiFrameEffectBudget(): LmLiveEffectBudget | null {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            if (!P) return null;
            var frame = P.frameN || 0;
            var b = P.liveEffectBudget;
            if (!b || b.frame !== frame) {
                b = P.liveEffectBudget = { frame: frame, glows: 0, glowPixels: 0, n: 0, pixels: 0, polySlots: 0, polyPixels: 0 };
            }
            return b;
        },
        _lmPixiPublishRemovedEffectBudget(specialBudget: LmFxEffectBudget | null, polygonPixels: number, polySlots?: number, polyPixels?: number): void {
            var b = this._lmPixiFrameEffectBudget();
            if (!b) return;
            var sPx = specialBudget ? (specialBudget.pixels || 0) : polygonPixels;
            b.n = Math.max(b.n, specialBudget ? (specialBudget.n || 0) : 0);
            b.glows = Math.max(b.glows, (specialBudget && specialBudget.glows) || 0) + (polySlots || 0);
            b.glowPixels = Math.max(b.glowPixels, (specialBudget && specialBudget.glowPixels) || 0);
            b.pixels = Math.max(b.pixels, sPx + (polyPixels || 0));
            b.polySlots = Math.max(b.polySlots, polySlots || 0);
            b.polyPixels = Math.max(b.polyPixels, polyPixels || 0);
        },
        _lmPixiIsRasterPinned(src: object | null | undefined): boolean {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            if (!src || !P || !P.liveRasterPins || P.liveRasterPinFrame !== (P.frameN || 0)) return false;
            return P.liveRasterPins.has(src);
        },
        _lmPixiPinRaster(src: object): boolean {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            if (!src || !P) return false;
            var f = P.frameN || 0;
            if (!P.liveRasterPins || P.liveRasterPinFrame !== f) {
                P.liveRasterPins = new WeakSet<object>();
                P.liveRasterPinFrame = f;
            }
            if (P.liveRasterPins.has(src)) return false;
            P.liveRasterPins.add(src);
            return true;
        },
        _lmPixiUnpinRaster(src: object): void {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            if (!src || !P || !P.liveRasterPins || P.liveRasterPinFrame !== (P.frameN || 0)) return;
            P.liveRasterPins.delete(src);
        },
        _lmPixiCowCanvas(src: LmTxtCanvas | null | undefined): { canvas: LmTxtCanvas; ctx: LmLabelTextContext } | null {
            if (!src || !this._lmPixiIsRasterPinned(src)) return null;
            var canvas = document.createElement('canvas') as LmTxtCanvas;
            var ctx = canvas.getContext('2d') as LmLabelTextContext | null;
            if (!ctx) throw new Error('Pinned raster COW 2D context unavailable');
            ctx.ogarioCtx = true;
            return { canvas: canvas, ctx: ctx };
        },
        _lmPixiLiveRectPlacement(P: LmPixiCellState, S: LmPixiRasterSlot, style: CanvasRenderingContext2D | LmLiveSuffixState, wx: number, wy: number, ww: number, wh: number): LmLiveRectPlacement | null {
            if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(ww) || !Number.isFinite(wh) || !(ww > 0 && wh > 0)) return null;
            var W = P.canvas && P.canvas.width, H = P.canvas && P.canvas.height;
            var cw = this.canvasWidth || W, ch = this.canvasHeight || H;
            if (!(W > 0 && H > 0 && cw > 0 && ch > 0)) return null;
            var dpr = W / cw, ydpr = H / ch;
            if (!(dpr >= 0.5 && dpr <= 3 && ydpr >= 0.5 && ydpr <= 3 && Math.abs(dpr - ydpr) <= 1e-3)) return null;
            var m = 'getTransform' in style ? style.getTransform() : style;
            if (!m || !Number.isFinite(m.a) || !Number.isFinite(m.b) || !Number.isFinite(m.c) ||
                !Number.isFinite(m.d) || !Number.isFinite(m.e) || !Number.isFinite(m.f)) return null;
            if (Math.abs(m.b) > 1e-4 || Math.abs(m.c) > 1e-4 || !(m.a > 0) || Math.abs(m.a - m.d) > 1e-3 * Math.max(1, m.a)) return null;
            var px = m.a;
            var cssX = (px * wx + m.e + (S.ox || 0)) / dpr;
            var cssY = (m.d * wy + m.f + (S.oy || 0)) / dpr;
            var cssW = (ww * px) / dpr;
            var cssH = (wh * m.d) / dpr;
            if (!Number.isFinite(cssX) || !Number.isFinite(cssY) || !(cssW > 0 && cssH > 0) || !Number.isFinite(cssW) || !Number.isFinite(cssH)) return null;
            return { x: cssX, y: cssY, w: cssW, h: cssH, dpr: dpr, px: px };
        },
        _lmPixiLiveSkinPlacement(P: LmPixiCellState, S: LmPixiRasterSlot, style: CanvasRenderingContext2D, x: number, y: number, r: number): boolean {
            return Number.isFinite(r) && r > 0 && !!this._lmPixiLiveRectPlacement(P, S, style, x - r, y - r, 2 * r, 2 * r);
        },
        _lmPixiJellySnapshot(cell: LmCell): { pts: Float64Array; count: number; minEdgeDist: number; maxR: number } | null {
            var pts = cell.points, n = pts ? pts.length : 0, packed = cell._lmJp;
            if (!pts || n < 3 || n > 128 || !packed || cell._lmJa !== pts || cell._lmJn !== n ||
                packed.length < n * 3 || cell._jellyFrameId !== this._jellyFrameId || typeof Path2D !== 'function') return null;
            var cx = cell.x, cy = cell.y;
            if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
            var snap = new Float64Array(n * 2);
            var maxR = 0, minEdgeDist = Infinity, sign = 0, crossings = 0;
            for (var i = 0; i < n; i++) {
                var vx = packed[i * 3], vy = packed[i * 3 + 1];
                if (!Number.isFinite(vx) || !Number.isFinite(vy)) return null;
                var dx = vx - cx, dy = vy - cy, r = Math.hypot(dx, dy);
                if (!Number.isFinite(r) || r < 12 || r > 256) return null;
                if (r > maxR) maxR = r;
                snap[i * 2] = vx;
                snap[i * 2 + 1] = vy;
            }
            for (var i = 0; i < n; i++) {
                var j = (i + 1) % n;
                var ax = snap[i * 2] - cx, ay = snap[i * 2 + 1] - cy;
                var bx = snap[j * 2] - cx, by = snap[j * 2 + 1] - cy;
                var cross = ax * by - ay * bx;
                var normSq = (ax * ax + ay * ay) * (bx * bx + by * by);
                if (!Number.isFinite(cross) || cross === 0 || !(cross * cross > 1e-10 * normSq)) return null;
                var s = cross > 0 ? 1 : -1;
                if (sign === 0) sign = s;
                else if (s !== sign) return null;
                var edgeLen = Math.hypot(bx - ax, by - ay);
                if (!(edgeLen > 0) || !Number.isFinite(edgeLen)) return null;
                var dist = Math.abs(cross) / edgeLen;
                if (dist < 12 || !Number.isFinite(dist)) return null;
                if (dist < minEdgeDist) minEdgeDist = dist;
                if ((ay > 0) !== (by > 0)) {
                    var xInt = ax - ay * (bx - ax) / (by - ay);
                    if (xInt > 0) crossings++;
                }
            }
            if (crossings !== 1) return null;
            return { pts: snap, count: n, minEdgeDist: minEdgeDist, maxR: maxR };
        },
        _lmPixiSuffixState(style: CanvasRenderingContext2D): LmLiveSuffixState {
            var m = style.getTransform();
            return {
                a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f,
                globalAlpha: style.globalAlpha,
                shadowBlur: style.shadowBlur, shadowColor: style.shadowColor,
                shadowOffsetX: style.shadowOffsetX, shadowOffsetY: style.shadowOffsetY,
                globalCompositeOperation: style.globalCompositeOperation, filter: style.filter,
                lineWidth: style.lineWidth, lineCap: style.lineCap, lineJoin: style.lineJoin, miterLimit: style.miterLimit,
                imageSmoothingEnabled: style.imageSmoothingEnabled,
                imageSmoothingQuality: style.imageSmoothingQuality
            };
        },
        _lmPixiSuffixHasBody(tx: LmLiveSuffixTx): boolean {
            if (!tx || !tx.ops.length) return false;
            var k = tx.ops[tx.ops[0].kind === 'band' ? 1 : 0];
            return !!k && (k.kind === 'body' || k.kind === 'contour' || k.kind === 'jelly');
        },
        _lmPixiSuffixTarget(cell: LmCell, style: CanvasRenderingContext2D, allowShadow: boolean, allowJelly: boolean): { tx: LmLiveSuffixTx; target: LmLiveTailTarget } | null {
            var P = this._lmPixi as LmPixiCellState | null | undefined, O = this._lmPxO, LM = window.legendmod;
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            if (!P || P.linkFail || !P.fxOk || !P.renderer || !P.canvas || !P.textPool || !O || !LM || !this._lmPixiActive()) return null;
            if (LM._isReplay || LM.isLegendWorld || cell.removed || !ms) return null;
            if (cell.targetNick && cell.targetNick.indexOf('The Dying Light') !== -1) return null;
            var fxList = P.fx as LmFxDrawLayer[] | null | undefined;
            var layer = fxList && fxList[3];
            if (!layer || !layer.c) return null;
            var f = this._glSkinFrame;
            if (cell._lmPxSlotF !== f || !P.slots) return null;
            var S = P.slots[cell._lmPxSlotK];
            if (!S || (S.ctx as unknown) !== style || !S.src || !S.sprite || !S.used || S.lastF !== f || S.paintF !== f) return null;
            if (S.suffixBarrierF === f) return null;
            if (style.globalCompositeOperation !== 'source-over' || (style.filter && style.filter !== 'none')) return null;
            if (!Number.isFinite(style.globalAlpha) || !(style.globalAlpha > 0)) return null;
            if (!allowShadow && (style.shadowOffsetX || style.shadowOffsetY)) return null;
            var journal = P.liveSuffixJournal || (P.liveSuffixJournal = new Map<LmPixiRasterSlot, LmLiveSuffixTx>());
            var tx = journal.get(S);
            var frame = P.frameN || 0;
            if (tx && (tx.bailed || tx.cell !== cell || tx.frame !== frame)) return null;
            var hasJellyOp = !!(tx && tx.ops.length > 0 && tx.ops[0].kind === 'jelly');
            if (ms.jellyPhisycs && !allowJelly && !hasJellyOp) return null;
            var budget = this._lmPixiFrameEffectBudget();
            if (!budget) return null;
            var pool = P.textPool as unknown as LmLivePoolContainer;
            var cw = this.canvasWidth || P.canvas.width, ch = this.canvasHeight || P.canvas.height;
            if (!(cw > 0 && ch > 0 && P.canvas.width > 0 && P.canvas.height > 0)) return null;
            if (!tx) {
                tx = { cell: cell, S: S, frame: frame, ops: [], lastOrder: -1, bailed: false, pins: [] };
                journal.set(S, tx);
            }
            return {
                tx: tx,
                target: {
                    P: P, S: S, layer: layer, pool: pool, budget: budget, frame: frame,
                    W: P.canvas.width, H: P.canvas.height, dpr: P.canvas.width / cw, px: O.px || 1,
                    anchor: S.sprite, beforeN: pool._lmPxN || 0, committed: []
                }
            };
        },
        _lmPixiSuffixRecord(tx: LmLiveSuffixTx, order: number, op: LmLiveSuffixOp): boolean {
            if (tx.bailed || !Number.isFinite(order) || order <= tx.lastOrder || tx.ops.length >= 10) return false;
            tx.lastOrder = order;
            tx.ops.push(op);
            return true;
        },
        _lmPixiLiveSourceValid(op: LmLiveSuffixPicture): boolean {
            var img = op.img;
            if (!img || img._failed || img.readyState !== undefined) return false;
            if ((op.kind === 'badge' || op.kind === 'indicator') &&
                (typeof HTMLImageElement !== 'function' ||
                    !(img instanceof HTMLImageElement) || !img.complete)) return false;
            var w = img.naturalWidth || img.width || 0, h = img.naturalHeight || img.height || 0;
            if (w !== op.sourceW || h !== op.sourceH || !(w > 0 && h > 0)) return false;
            if ((img.currentSrc || img.src || '') !== op.sourceURL) return false;
            if (img._lmDrawn !== op.revision || !this._lmMkClean(img)) return false;
            return true;
        },
        _lmPixiLiveTailBorrowable(P: LmPixiCellState, pool: LmLivePoolContainer, node: LmPixiWorldNode | null | undefined): boolean {
            if (!node) return true;
            if ((node as LmPixiDestroyable).destroyed) return false;
            if (P.liveSuffixQuarantine && P.liveSuffixQuarantine.has(node)) return false;
            var activeN = pool._lmPxN || 0, ch = pool.children;
            for (var i = 0; i < activeN && i < ch.length; i++) if (ch[i] === node) return false;
            return true;
        },
        _lmPixiLiveTailInsert(t: LmLiveTailTarget, nodes: LmPixiWorldNode[], configure: () => void): 'committed' | 'failed' {
            var pool = t.pool, ch = pool.children, activeN = pool._lmPxN ?? 0;
            if (t.P.linkFail || !nodes.length) return 'failed';
            if (!Number.isSafeInteger(activeN) || activeN < 0 || activeN > ch.length) {
                t.P.linkFail = 'B36 invalid active prefix length';
                return 'failed';
            }
            var anchorIdx = ch.indexOf(t.anchor);
            var prefix = ch.slice(0, activeN);
            type NodeState = LmPixiWorldNode & { parent?: { removeChild(n: LmPixiWorldNode): void } | null; filters?: unknown[] | null; mask?: unknown };
            var valid = (added: readonly LmPixiWorldNode[], count: number): boolean => {
                if ((pool._lmPxN ?? 0) !== count || pool.children.length < activeN + added.length) return false;
                var k = 0;
                for (var i = 0; i < prefix.length; i++) {
                    var p = prefix[i];
                    if (pool.children[k++] !== p || (p as NodeState).parent !== pool) return false;
                    if (i === anchorIdx) for (var n of added) {
                        if (pool.children[k++] !== n || (n as NodeState).parent !== pool) return false;
                    }
                }
                return true;
            };
            if (new Set(prefix).size !== activeN || !valid([], activeN)) {
                t.P.linkFail = 'B36 invalid original active prefix';
                return 'failed';
            }
            if (anchorIdx < 0 || anchorIdx >= activeN) return 'failed';
            for (var i = 0; i < nodes.length; i++) {
                var nd = nodes[i];
                if (!nd || (nd as LmPixiDestroyable).destroyed || !this._lmPixiLiveTailBorrowable(t.P, pool, nd)) return 'failed';
                for (var j = 0; j < i; j++) if (nodes[j] === nd) return 'failed';
                // Borrow only unattached nodes or inactive children of this pool.
                // The allocator must not detach a child from an unrelated owner.
                var parent = (nd as NodeState).parent;
                if (parent && parent !== pool) return 'failed';
                if ((parent === pool) !== ch.includes(nd)) {
                    t.P.linkFail = 'B36 inconsistent borrowed node parent';
                    return 'failed';
                }
            }
            var committed = false;
            try {
                for (var n of nodes) {
                    var node = n as NodeState;
                    node.visible = false;
                    if (node.visible) throw new Error('B36 staging failed');
                    if (node.parent) node.parent.removeChild(node);
                    if (node.parent || pool.children.includes(node)) throw new Error('B36 staging detach failed');
                    // Reserve helpers may reuse filtered nodes. Drop references before
                    // configuration; filter ownership remains with the existing pool.
                    if ('filters' in node) node.filters = null;
                    if ('mask' in node && node.mask != null) throw new Error('B36 unexpected mask on borrowed node');
                }
                configure();
                if (!valid([], activeN)) throw new Error('B36 configuration changed prefix');
                for (var i = 0; i < nodes.length; i++) pool.addChildAt(nodes[i], anchorIdx + 1 + i);
                // addChildAt may throw AFTER mutation. Do not rely on an inserted list.
                if (!valid(nodes, activeN)) throw new Error('B36 insertion changed prefix');
                pool._lmPxN = activeN + nodes.length;
                for (var n of nodes) {
                    n.visible = true;
                    if (!n.visible) throw new Error('B36 publication failed');
                }
                if (!valid(nodes, activeN + nodes.length)) throw new Error('B36 publication changed prefix');
                t.committed.push(...nodes);
                t.anchor = nodes[nodes.length - 1];
                committed = true;
                return 'committed';
            } catch (e) {
                return 'failed';
            } finally {
                if (!committed) {
                    var unsafe = false;
                    // Hide every staged candidate before removing any of them.
                    for (var n of nodes) try { n.visible = false; } catch (e) { /* verify below */ }
                    for (var n of nodes) {
                        var node = n as NodeState;
                        try { if ('filters' in node) node.filters = null; } catch (e) { /* verify below */ }
                        try { if (node.parent === pool || pool.children.includes(node)) pool.removeChild(node); } catch (e) { /* verify below */ }
                        var clean = false;
                        try { clean = !node.parent && !pool.children.includes(node) && !node.visible && !node.filters?.length && node.mask == null; } catch (e) { /* cannot prove clean */ }
                        if (!clean) {
                            unsafe = true;
                            (t.P.liveSuffixQuarantine || (t.P.liveSuffixQuarantine = new Set<LmPixiWorldNode>())).add(n);
                        }
                    }
                    // Restore count only if the original active order is exactly intact.
                    var count = pool._lmPxN ?? 0;
                    if (!valid([], count)) unsafe = true;
                    if (unsafe) t.P.linkFail = 'B36 live suffix rollback could not prove original prefix';
                    else pool._lmPxN = activeN;
                }
            }
        },
        _lmPixiLiveBudgetFits(b: LmLiveEffectBudget, n: number, pixels: number, glows = 0, glowPixels = 0, polySlots = 0, polyPixels = 0): boolean {
            const limits = [64, 4194304, 8, 1048576, 8, 1048576];
            const used = [b.n, b.pixels, b.glows, b.glowPixels, b.polySlots, b.polyPixels];
            const add = [n, pixels, glows, glowPixels, polySlots, polyPixels];
            for (let i = 0; i < limits.length; i++) {
                if (!Number.isFinite(used[i]) || used[i] < 0 || !Number.isFinite(add[i]) || add[i] < 0 ||
                    used[i] + add[i] > limits[i]) return false;
                if ((i === 0 || i === 2 || i === 4) &&
                    (!Number.isSafeInteger(used[i]) || !Number.isSafeInteger(add[i]))) return false;
            }
            return true;
        },
        _lmPixiLiveBodyCommit(t: LmLiveTailTarget, op: LmLiveSuffixPicture, shadowPlan: LmPolygonShadowPlan | null): boolean {
            var { P, S, layer, budget } = t, st = op.state;
            if (op.kind !== 'body' || !this._lmPixiLiveSourceValid(op) ||
                !st.imageSmoothingEnabled || st.imageSmoothingQuality !== 'low') return false;
            var pos = this._lmPixiLiveRectPlacement(P, S, st, op.x, op.y, op.w, op.h);
            if (!pos) return false;
            var cost = Math.ceil(pos.w * pos.dpr) * Math.ceil(pos.h * pos.dpr);
            if (!Number.isFinite(cost) || cost <= 0) return false;
            var shadowCost = shadowPlan ? shadowPlan.cost : 0;
            if (shadowPlan && !(shadowCost > 0)) return false;
            if (!this._lmPixiLiveBudgetFits(budget, shadowPlan ? 2 : 1, cost + shadowCost,
                shadowPlan ? 1 : 0, 0, shadowPlan ? 1 : 0, shadowCost)) return false;
            var before = layer.spriteN;
            if (!this._lmPixiLiveTailBorrowable(P, t.pool, layer.sprites[before] as unknown as LmPixiWorldNode)) return false;
            var ok = false;
            try {
                if (shadowPlan) {
                    if (!this._lmPixiLiveTailBorrowable(P, t.pool, layer.sprites[before + 1] as unknown as LmPixiWorldNode)) return false;
                    var shMark = this._lmPixiPolygonShadowMark(P);
                    var shSlot = this._lmPixiShadowSlotReserve();
                    if (!shSlot) return false;
                    var shSp = this._lmPixiRemovedReserve(layer, op.img);
                    var bodySp = this._lmPixiRemovedReserve(layer, op.img);
                    if (!shSp || !bodySp || shSp === bodySp || shSp.destroyed || bodySp.destroyed) {
                        if (!P.linkFail) this._lmPixiPolygonShadowRollback(P, shMark);
                        return false;
                    }
                    if (this._lmPixiLiveTailInsert(t, [shSp as unknown as LmPixiWorldNode, bodySp as unknown as LmPixiWorldNode], function () {
                        var ox = shadowPlan.spec.ox / shadowPlan.dpr, oy = shadowPlan.spec.oy / shadowPlan.dpr;
                        shSlot!.h.filter.resolution = shadowPlan.dpr;
                        shSlot!.h.filter.padding = shadowPlan.pad;
                        shSlot!.h.uniforms.uniforms.uKernel.set([shadowPlan.sigma, shadowPlan.rad]);
                        shSlot!.h.uniforms.update();
                        shSlot!.v.filter.resolution = shadowPlan.dpr;
                        shSlot!.v.filter.padding = 0;
                        shSlot!.v.uniforms.uniforms.uKernel.set([shadowPlan.sigma, shadowPlan.rad]);
                        shSlot!.v.uniforms.uniforms.uGlowColor.set(shadowPlan.spec.color);
                        shSlot!.v.uniforms.update();
                        shSp!.x = pos!.x + ox; shSp!.y = pos!.y + oy;
                        shSp!.width = pos!.w; shSp!.height = pos!.h;
                        shSp!.alpha = st.globalAlpha;
                        shSp!.filters = shSlot!.filters;
                        bodySp!.x = pos!.x; bodySp!.y = pos!.y;
                        bodySp!.width = pos!.w; bodySp!.height = pos!.h;
                        bodySp!.alpha = st.globalAlpha;
                        bodySp!.filters = null;
                    }) !== 'committed') {
                        if (!P.linkFail) this._lmPixiPolygonShadowRollback(P, shMark);
                        return false;
                    }
                    (layer.removedFiltered || (layer.removedFiltered = [])).push(shSp);
                    budget.n += 2;
                    budget.glows++;
                    budget.polySlots++;
                    budget.polyPixels += shadowPlan.cost;
                    budget.pixels += cost + shadowPlan.cost;
                } else {
                    var sp = this._lmPixiRemovedReserve(layer, op.img);
                    if (!sp || sp.destroyed) return false;
                    if (this._lmPixiLiveTailInsert(t, [sp as unknown as LmPixiWorldNode], function () {
                        sp!.x = pos!.x; sp!.y = pos!.y; sp!.width = pos!.w; sp!.height = pos!.h;
                        sp!.alpha = st.globalAlpha; sp!.filters = null;
                    }) !== 'committed') return false;
                    budget.n++;
                    budget.pixels += cost;
                }
                ok = true;
                return true;
            } finally {
                if (!ok && !P.linkFail && t.pool._lmPxN === t.beforeN) layer.spriteN = before;
            }
        },
        _lmPixiLivePictureCommit(t: LmLiveTailTarget, op: LmLiveSuffixPicture): boolean {
            var { P, S, layer, budget } = t, st = op.state;
            // Do not change the texture sampler of a shared picture.
            if (!st.imageSmoothingEnabled || st.imageSmoothingQuality !== 'low' ||
                !this._lmPixiLiveSourceValid(op)) return false;
            var pos = this._lmPixiLiveRectPlacement(P, S, st, op.x, op.y, op.w, op.h);
            if (!pos) return false;
            var pw = Math.ceil(pos.w * pos.dpr), ph = Math.ceil(pos.h * pos.dpr), cost = pw * ph;
            if (!Number.isFinite(cost) || cost <= 0) return false;
            var hasBlur = st.shadowBlur > 0;
            var glowColor = hasBlur ? this._lmPixiRgba(st.shadowColor) : null;
            var wantGlow = !!(hasBlur && glowColor && glowColor[3] > 0);
            if (hasBlur && (!wantGlow || st.shadowBlur !== 40 || st.shadowOffsetX || st.shadowOffsetY || pw > 1024 || ph > 1024)) return false;
            // pos.w/h are CSS pixels. _lmPixiRemovedGlowReserve expects its
            // size argument multiplied by the supplied physical-pixel scale.
            // Here that scale is DPR, not physical pixels per world unit.
            var glowCost = wantGlow ? (pw + 128) * (ph + 128) : 0;
            if (!this._lmPixiLiveBudgetFits(budget, wantGlow ? 2 : 1, cost + glowCost,
                wantGlow ? 1 : 0, glowCost)) return false;
            var before = layer.spriteN;
            if (!this._lmPixiLiveTailBorrowable(P, t.pool, layer.sprites[before] as unknown as LmPixiWorldNode)) return false;
            var ok = false;
            try {
                if (wantGlow) {
                    if (!this._lmPixiLiveTailBorrowable(P, t.pool, layer.sprites[before + 1] as unknown as LmPixiWorldNode)) return false;
                    var glow = this._lmPixiRemovedGlowReserve(layer, op.img, pos.w, pos.h, glowColor!, budget, pos.dpr);
                    var sp = this._lmPixiRemovedReserve(layer, op.img);
                    if (!glow || !sp || glow.sp === sp || glow.sp.destroyed || sp.destroyed) return false;
                    if (this._lmPixiLiveTailInsert(t, [glow.sp as unknown as LmPixiWorldNode, sp as unknown as LmPixiWorldNode], function () {
                        glow!.sp.x = pos!.x; glow!.sp.y = pos!.y; glow!.sp.width = pos!.w; glow!.sp.height = pos!.h;
                        glow!.sp.alpha = st.globalAlpha; glow!.sp.filters = glow!.filters;
                        sp!.x = pos!.x; sp!.y = pos!.y; sp!.width = pos!.w; sp!.height = pos!.h;
                        sp!.alpha = st.globalAlpha; sp!.filters = null;
                    }) !== 'committed') return false;
                    (layer.removedFiltered || (layer.removedFiltered = [])).push(glow.sp);
                    budget.n += 2;
                    budget.pixels += cost;
                } else {
                    var sp2 = this._lmPixiRemovedReserve(layer, op.img);
                    if (!sp2 || sp2.destroyed) return false;
                    if (this._lmPixiLiveTailInsert(t, [sp2 as unknown as LmPixiWorldNode], function () {
                        sp2!.x = pos!.x; sp2!.y = pos!.y; sp2!.width = pos!.w; sp2!.height = pos!.h;
                        sp2!.alpha = st.globalAlpha; sp2!.filters = null;
                    }) !== 'committed') return false;
                    budget.n++;
                    budget.pixels += cost;
                }
                ok = true;
                return true;
            } finally {
                if (!ok && !P.linkFail && t.pool._lmPxN === t.beforeN) layer.spriteN = before;
            }
        },
        _lmPixiLiveCircleCommit(t: LmLiveTailTarget, x: number, y: number, r: number, width: number, rgba: number[], st: LmLiveSuffixState, isFill: boolean, shadowPlan: LmPolygonShadowPlan | null, jelly?: LmLiveSuffixJelly): boolean {
            var { P, S, layer, budget } = t, cw = this.canvasWidth || P.canvas.width, ch = this.canvasHeight || P.canvas.height;
            var dpr = P.canvas.width / cw, ydpr = P.canvas.height / ch;
            if (!(dpr >= 0.5 && dpr <= 3 && ydpr >= 0.5 && ydpr <= 3 && Math.abs(dpr - ydpr) <= 1e-3)) return false;
            if (Math.abs(st.b) > 1e-4 || Math.abs(st.c) > 1e-4 || !(st.a > 0) || Math.abs(st.a - st.d) > 1e-3 * Math.max(1, st.a)) return false;
            var effAlpha = rgba[3] * st.globalAlpha;
            if (!(effAlpha > 0 && Number.isFinite(effAlpha))) return true;
            var px = st.a, scale = px / dpr;
            var left = (st.e + (S.ox || 0)) / dpr, top = (st.f + (S.oy || 0)) / dpr;
            var outerWorld = jelly ? jelly.maxR + (isFill ? 0 : width * 5) : r + (isFill ? 0 : width * 0.5);
            var physD = Math.ceil(2 * outerWorld * px + 4 * dpr);
            var unionCost = 2 * physD * physD;
            var addPolyPx = shadowPlan ? shadowPlan.cost + unionCost : unionCost;
            if (budget.pixels + addPolyPx > 4194304) return false;
            if (shadowPlan && (budget.glows >= 8 || budget.polySlots >= 8 || budget.polyPixels + addPolyPx > 1048576)) return false;
            var gBefore = layer.virusGraphicN || 0, shMark = this._lmPixiPolygonShadowMark(P);
            var shG: LmFxGraphic | null = null, shSlot: LmPolygonShadowSlot | null = null, g: LmFxGraphic | null = null;
            var ok = false;
            try {
                g = this._lmPixiRemovedGraphic(layer, true);
                if (!g || !g._lmVirusAlpha || !g._lmVirusFilters || !g.filterArea) return false;
                if (!this._lmPixiLiveTailBorrowable(P, t.pool, g as unknown as LmPixiWorldNode)) return false;
                var nodes: LmPixiWorldNode[] = [g as unknown as LmPixiWorldNode];
                if (shadowPlan) {
                    shSlot = this._lmPixiShadowSlotReserve();
                    shG = this._lmPixiRemovedGraphic(layer, false);
                    if (!shSlot || !shG) return false;
                    if (!shG.filterArea) shG.filterArea = new (window.PIXI as LmPixiResourceApi).Rectangle(0, 0, 1, 1);
                    if (!this._lmPixiLiveTailBorrowable(P, t.pool, shG as unknown as LmPixiWorldNode)) return false;
                    nodes = [shG as unknown as LmPixiWorldNode, g as unknown as LmPixiWorldNode];
                }
                var rgbInt = (Math.round(rgba[0] * 255) << 16) | (Math.round(rgba[1] * 255) << 8) | Math.round(rgba[2] * 255);
                var cssW = width * scale;
                var res = this._lmPixiLiveTailInsert(t, nodes, function () {
                    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                    var build = function (target: LmFxGraphic, ox: number, oy: number) {
                        target.clear();
                        if (jelly) {
                            var pts = jelly.pts, cnt = jelly.count;
                            var p0x = left + pts[0] * scale + ox, p0y = top + pts[1] * scale + oy;
                            minX = maxX = p0x; minY = maxY = p0y;
                            target.moveTo(p0x, p0y);
                            for (var i = 1; i < cnt; i++) {
                                var pxv = left + pts[i * 2] * scale + ox, pyv = top + pts[i * 2 + 1] * scale + oy;
                                if (pxv < minX) minX = pxv; if (pxv > maxX) maxX = pxv;
                                if (pyv < minY) minY = pyv; if (pyv > maxY) maxY = pyv;
                                target.lineTo(pxv, pyv);
                            }
                            target.closePath();
                        } else {
                            var cxv = left + x * scale + ox, cyv = top + y * scale + oy, cr = r * scale;
                            minX = cxv - cr; maxX = cxv + cr; minY = cyv - cr; maxY = cyv + cr;
                            target.circle(cxv, cyv, cr);
                        }
                    };
                    var areaPad = isFill ? 2 : cssW * 5 + 2;
                    if (shadowPlan && shG && shSlot) {
                        var sox = shadowPlan.spec.ox / shadowPlan.dpr, soy = shadowPlan.spec.oy / shadowPlan.dpr;
                        build(shG, sox, soy);
                        var sa = shG.filterArea!;
                        sa.x = Math.floor(minX - areaPad); sa.y = Math.floor(minY - areaPad);
                        sa.width = Math.max(1, Math.ceil(maxX + areaPad) - sa.x);
                        sa.height = Math.max(1, Math.ceil(maxY + areaPad) - sa.y);
                        shSlot.h.filter.resolution = shadowPlan.dpr;
                        shSlot.h.filter.padding = shadowPlan.pad;
                        shSlot.h.uniforms.uniforms.uKernel.set([shadowPlan.sigma, shadowPlan.rad]);
                        shSlot.h.uniforms.update();
                        shSlot.v.filter.resolution = shadowPlan.dpr;
                        shSlot.v.filter.padding = 0;
                        shSlot.v.uniforms.uniforms.uKernel.set([shadowPlan.sigma, shadowPlan.rad]);
                        var sc = shadowPlan.spec.color;
                        shSlot.v.uniforms.uniforms.uGlowColor.set([sc[0], sc[1], sc[2], sc[3] * effAlpha]);
                        shSlot.v.uniforms.update();
                        shG.filters = shSlot.filters;
                        if (isFill) shG.fill({ color: 0xffffff, alpha: 1 });
                        else shG.stroke({ color: 0xffffff, alpha: 1, width: cssW, alignment: 0.5, join: 'miter', cap: 'butt', miterLimit: 10 });
                    }
                    build(g!, 0, 0);
                    var ga = g!.filterArea!;
                    ga.x = Math.floor(minX - areaPad); ga.y = Math.floor(minY - areaPad);
                    ga.width = Math.max(1, Math.ceil(maxX + areaPad) - ga.x);
                    ga.height = Math.max(1, Math.ceil(maxY + areaPad) - ga.y);
                    g!._lmVirusAlpha!.alpha = effAlpha;
                    g!.filters = g!._lmVirusFilters!;
                    if (isFill) g!.fill({ color: rgbInt, alpha: 1 });
                    else g!.stroke({ color: rgbInt, alpha: 1, width: cssW, alignment: 0.5, join: 'miter', cap: 'butt', miterLimit: 10 });
                });
                if (res !== 'committed') return false;
                var rf = layer.removedFiltered || (layer.removedFiltered = []);
                if (shG) rf.push(shG);
                rf.push(g);
                budget.pixels += addPolyPx;
                if (shadowPlan) {
                    budget.glows++;
                    budget.polySlots++;
                    budget.polyPixels += addPolyPx;
                }
                ok = true;
                return true;
            } catch (e) {
                return false;
            } finally {
                if (!ok) {
                    if (!P.linkFail && t.pool._lmPxN === t.beforeN) layer.virusGraphicN = gBefore;
                    if (!P.linkFail) this._lmPixiPolygonShadowRollback(P, shMark);
                }
            }
        },
        _lmPixiPlanOpShadow(op: LmLiveSuffixOp, px: number, dpr: number, budget: LmLiveEffectBudget): { has: boolean; valid: boolean; plan: LmPolygonShadowPlan | null } {
            var st = op.state, blur = st.shadowBlur, ox = st.shadowOffsetX, oy = st.shadowOffsetY;
            var col = this._lmPixiRgba(st.shadowColor);
            var has = !!(col && col[3] > 0 && (blur !== 0 || ox !== 0 || oy !== 0));
            if (!has) return { has: false, valid: true, plan: null };
            var spec: LmRemovedShadowSpec = { color: col!, blur: blur, ox: ox, oy: oy, px: px };
            if (op.kind === 'body') {
                var r = op.w * 0.5;
                var planB = this._lmPixiPolygonShadowPlan('fill', spec, Math.max(12, r), Math.min(256, r), 0, px, dpr, dpr, 1, budget.polySlots, budget.polyPixels, budget.pixels);
                if (!planB && r > 0 && r <= 512 && blur >= 0 && blur <= 40 && Math.abs(ox) <= 32 && Math.abs(oy) <= 32) {
                    var sigma = blur * 0.5, rad = blur > 0 ? Math.min(80, Math.ceil(2 * blur)) : 0, pad = Math.ceil((rad + 4) / dpr);
                    var side = Math.ceil(2 * (r + 3) * px + 6 * dpr + 2 * pad * dpr + 2 * Math.max(Math.abs(ox), Math.abs(oy)));
                    var cost = 3 * side * side;
                    if (Number.isFinite(cost) && cost > 0 && budget.polySlots < 8 && budget.glows < 8 &&
                        budget.polyPixels + cost <= 1048576 && budget.pixels + cost <= 4194304) {
                        planB = { kind: 'fill', spec: spec, width: 0, miter: 1, sigma: sigma, rad: rad, pad: pad, dpr: dpr, ydpr: dpr, cost: cost };
                    }
                }
                return { has: true, valid: !!planB, plan: planB };
            }
            if (op.kind === 'jelly') {
                var isFill = !op.isContour;
                var planJ = this._lmPixiPolygonShadowPlan(isFill ? 'fill' : 'stroke', spec, op.minEdgeDist, op.maxR, isFill ? 0 : op.width, px, dpr, dpr, 10, budget.polySlots, budget.polyPixels, budget.pixels);
                return { has: true, valid: !!planJ, plan: planJ };
            }
            if (op.kind === 'band' || op.kind === 'contour' || op.kind === 'ring') {
                var isBand = op.kind === 'band';
                var rad0 = isBand ? op.r : (op.kind === 'ring' ? op.r - op.width * 0.5 : op.r);
                var planC = this._lmPixiPolygonShadowPlan(isBand ? 'fill' : 'stroke', spec, rad0, rad0, isBand ? 0 : op.width, px, dpr, dpr, 10, budget.polySlots, budget.polyPixels, budget.pixels);
                return { has: true, valid: !!planC, plan: planC };
            }
            return { has: true, valid: false, plan: null };
        },
        _lmPixiSuffixReplay(tx: LmLiveSuffixTx): void {
            var S = tx.S, ctx = S.ctx!;
            if (S.sprite) S.sprite.visible = true;
            for (var i = 0; i < tx.ops.length; i++) {
                var op = tx.ops[i], st = op.state;
                ctx.save();
                try {
                    var current = ctx.getTransform();
                    if (current.a !== st.a || current.b !== st.b || current.c !== st.c ||
                        current.d !== st.d || current.e !== st.e || current.f !== st.f) {
                        ctx.setTransform(st.a, st.b, st.c, st.d, st.e, st.f);
                    }
                    ctx.globalAlpha = st.globalAlpha;
                    ctx.shadowBlur = st.shadowBlur;
                    ctx.shadowColor = st.shadowColor;
                    ctx.shadowOffsetX = st.shadowOffsetX;
                    ctx.shadowOffsetY = st.shadowOffsetY;
                    ctx.globalCompositeOperation = st.globalCompositeOperation;
                    ctx.filter = st.filter;
                    ctx.lineWidth = st.lineWidth;
                    ctx.lineCap = st.lineCap;
                    ctx.lineJoin = st.lineJoin;
                    ctx.miterLimit = st.miterLimit;
                    ctx.imageSmoothingEnabled = st.imageSmoothingEnabled;
                    ctx.imageSmoothingQuality = st.imageSmoothingQuality;
                    // Every admitted stroke was solid. A later Canvas painter
                    // may have changed the dash before the deferred replay.
                    if (op.kind === 'contour' || op.kind === 'ring' ||
                        (op.kind === 'jelly' && op.isContour)) {
                        if (ctx.getLineDash().length) ctx.setLineDash([]);
                        if (ctx.lineDashOffset !== 0) ctx.lineDashOffset = 0;
                    }
                    if (op.kind === 'band') {
                        var bp = new Path2D();
                        bp.arc(op.x, op.y, op.r, 0, Math.PI * 2);
                        ctx.fillStyle = op.color;
                        ctx.fill(bp);
                    } else if (op.kind === 'contour') {
                        var cp = new Path2D();
                        cp.arc(op.x, op.y, op.r, 0, Math.PI * 2);
                        ctx.strokeStyle = op.color;
                        ctx.stroke(cp);
                    } else if (op.kind === 'ring') {
                        var rp = new Path2D();
                        rp.arc(op.x, op.y, op.r - op.width * 0.5, 0, Math.PI * 2);
                        ctx.lineWidth = op.width;
                        ctx.strokeStyle = op.color;
                        ctx.stroke(rp);
                    } else if (op.kind === 'jelly') {
                        var jp = new Path2D(), pts = op.pts, cnt = op.count;
                        jp.moveTo(pts[0], pts[1]);
                        for (var k = 1; k < cnt; k++) jp.lineTo(pts[k * 2], pts[k * 2 + 1]);
                        jp.closePath();
                        if (op.isContour) {
                            ctx.lineWidth = op.width;
                            ctx.strokeStyle = op.color;
                            ctx.stroke(jp);
                        } else {
                            ctx.fillStyle = op.color;
                            ctx.fill(jp);
                        }
                    } else if (op.kind === 'body' || op.kind === 'skin' ||
                        op.kind === 'badge' || op.kind === 'indicator' ||
                        op.kind === 'nick' || op.kind === 'mass' ||
                        op.kind === 'merge' || op.kind === 'chat') {
                        if (!this._lmPixiLiveSourceValid(op)) {
                            var P = this._lmPixi as LmPixiCellState | null | undefined;
                            if (P) P.linkFail = 'live suffix raster source mutated before replay';
                            throw new Error('live suffix raster source mutated');
                        }
                        // Preserve the original 3-argument Canvas call for indicators.
                        if (op.kind === 'indicator') {
                            ctx.drawImage(op.img as unknown as CanvasImageSource, op.x, op.y);
                        } else {
                            ctx.drawImage(op.img as unknown as CanvasImageSource, op.x, op.y, op.w, op.h);
                        }
                    }
                } finally {
                    ctx.restore();
                }
            }
        },
        _lmPixiSuffixBarrier(cell: LmCell): void {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            if (!P || !P.slots) return;
            var f = this._glSkinFrame;
            if (cell._lmPxSlotF !== f) return;
            var S = P.slots[cell._lmPxSlotK];
            if (!S || !S.used || S.lastF !== f || S.paintF !== f || !S.ctx || !S.sprite || !S.src) return;

            // A barrier is irreversible for this acquired slot in this frame,
            // even if it runs before the first operation creates a journal.
            S.suffixBarrierF = f;
            var journal = P.liveSuffixJournal;
            var tx = journal && journal.get(S);
            if (!tx) return;
            if (tx.cell !== cell || tx.frame !== (P.frameN || 0)) {
                if (!P.linkFail) P.linkFail = 'B38 live suffix barrier owner mismatch';
                return;
            }
            if (tx.bailed) return;
            tx.bailed = true;
            if (!tx.ops.length) return;
            try {
                this._lmPixiSuffixReplay(tx);
            } catch (replayErr) {
                // A replay can fail after painting earlier operations. Retrying
                // would blend them twice. Existing B36 pre-render guards retire
                // this incomplete stage; leave the journal sealed until finish.
                if (!P.linkFail) P.linkFail = 'B38 live suffix barrier replay failed';
            }
        },
        _lmPixiSuffixFinish(cell: LmCell): void {
            var P = this._lmPixi as LmPixiCellState | null | undefined, journal = P && P.liveSuffixJournal;
            if (!P || !journal) return;
            var f = this._glSkinFrame;
            if (cell._lmPxSlotF !== f || !P.slots) return;
            var S = P.slots[cell._lmPxSlotK];
            if (!S) return;
            var tx = journal.get(S);
            if (!tx || tx.cell !== cell) return;
            try {
                if (tx.bailed || !tx.ops.length) return;
                if (P.linkFail) {
                    tx.bailed = true;
                    this._lmPixiSuffixReplay(tx);
                    return;
                }
                var fxList = P.fx as LmFxDrawLayer[] | null | undefined, layer = fxList && fxList[3];
                var budget = this._lmPixiFrameEffectBudget();
                var cw = this.canvasWidth || P.canvas.width, ch = this.canvasHeight || P.canvas.height;
                var pool = P.textPool as unknown as LmLivePoolContainer | null;
                if (!layer || !budget || !pool || !(cw > 0 && ch > 0 && P.canvas.width > 0 && P.canvas.height > 0)) {
                    tx.bailed = true;
                    this._lmPixiSuffixReplay(tx);
                    return;
                }
                var t: LmLiveTailTarget = {
                    P: P, S: S, layer: layer, pool: pool, budget: budget, frame: tx.frame,
                    W: P.canvas.width, H: P.canvas.height, dpr: P.canvas.width / cw, px: (this._lmPxO && this._lmPxO.px) || 1,
                    anchor: S.sprite!, beforeN: pool._lmPxN || 0, committed: []
                };
                var ok = true;
                try {
                    for (var i = 0; i < tx.ops.length; i++) {
                        var op = tx.ops[i], opOk = false;
                        if (op.kind === 'body') {
                            var bSh = this._lmPixiPlanOpShadow(op, op.state.a, t.dpr, budget);
                            opOk = bSh.valid && this._lmPixiLiveBodyCommit(t, op, bSh.plan);
                        } else if (op.kind === 'band' || op.kind === 'contour' || op.kind === 'ring') {
                            var cSh = this._lmPixiPlanOpShadow(op, op.state.a, t.dpr, budget);
                            var rad = op.kind === 'ring' ? op.r - op.width * 0.5 : op.r;
                            opOk = cSh.valid && this._lmPixiLiveCircleCommit(t, op.x, op.y, rad, op.width, op.rgba, op.state, op.kind === 'band', cSh.plan);
                        } else if (op.kind === 'jelly') {
                            var jSh = this._lmPixiPlanOpShadow(op, op.state.a, t.dpr, budget);
                            opOk = jSh.valid && this._lmPixiLiveCircleCommit(t, 0, 0, 0, op.width, op.rgba, op.state, !op.isContour, jSh.plan, op);
                        } else if (op.kind === 'skin' || op.kind === 'badge' ||
                            op.kind === 'indicator' || op.kind === 'nick' ||
                            op.kind === 'mass' || op.kind === 'merge' ||
                            op.kind === 'chat') {
                            opOk = this._lmPixiLivePictureCommit(t, op);
                        }
                        if (!opOk || P.linkFail) { ok = false; break; }
                    }
                } catch (nativeErr) {
                    ok = false;
                    P.linkFail = 'B36 unexpected live suffix native commit failure';
                }
                if (ok && this._lmPixiSuffixHasBody(tx)) {
                    if (S.bodyAcquireF !== tx.frame || S.nativeBodyF === tx.frame) {
                        ok = false;
                    } else {
                        try {
                            S.sprite!.visible = false;
                            if (S.sprite!.visible) throw new Error('placeholder hide failed');
                            S.nativeBodyF = tx.frame;
                        } catch (he) {
                            ok = false;
                            try { S.sprite!.visible = true; } catch (re) { P.linkFail = 'placeholder restore failed'; }
                        }
                    }
                }
                if (!ok) {
                    for (var c = 0; c < t.committed.length; c++) {
                        try {
                            t.committed[c].visible = false;
                            if (t.committed[c].visible) P.linkFail = 'live suffix failed node remained visible';
                        } catch (hc) {
                            P.linkFail = 'live suffix hide failed';
                        }
                    }
                    tx.bailed = true;
                    this._lmPixiSuffixReplay(tx);
                }
            } catch (replayErr) {
                // A failed replay may have painted a partial raster. Never retry
                // it in this frame or submit the incomplete GPU stage.
                tx.bailed = true;
                P.linkFail = 'B36 live suffix finalization/replay failed';
            } finally {
                journal.delete(S);
            }
        },
        _lmPixiSuffixBand(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): boolean {
            var recorded = false;
            try {
                if (typeof Path2D !== 'function' || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r < 12 || r > 256) return false;
                if (style.lineCap !== 'butt' || style.lineJoin !== 'miter' || style.miterLimit !== 10 || style.getLineDash().length) return false;
                var rgba = this._lmPixiRgba(color);
                if (!rgba) return false;
                var res = this._lmPixiSuffixTarget(cell, style, true, false);
                if (!res || res.tx.ops.length > 0) return false;
                var st = this._lmPixiSuffixState(style);
                var shCheck = this._lmPixiPlanOpShadow({ kind: 'band', x: x, y: y, r: r, width: 0, color: color, rgba: rgba, state: st }, st.a, res.target.dpr, res.target.budget);
                if (!shCheck.valid) return false;
                recorded = this._lmPixiSuffixRecord(res.tx, 0, { kind: 'band', x: x, y: y, r: r, width: 0, color: color, rgba: rgba, state: st });
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixBody(cell: LmCell, style: CanvasRenderingContext2D, img: LmFxPicture, x: number, y: number, r: number, color: string, eligible: boolean): boolean {
            var recorded = false;
            try {
                if (!eligible || !img || img._failed || img.readyState !== undefined ||
                    !('getContext' in img) || typeof img.getContext !== 'function' ||
                    img.width !== 256 || img.height !== 256 || this.cellsColored[color] !== img ||
                    !style.imageSmoothingEnabled || style.imageSmoothingQuality !== 'low' || !this._lmMkClean(img)) return false;
                var res = this._lmPixiSuffixTarget(cell, style, true, false);
                if (!res || res.tx.S.bodyAcquireF !== res.tx.frame || res.tx.S.nativeBodyF === res.tx.frame) return false;
                if (res.tx.ops.length > 1 || (res.tx.ops.length === 1 && res.tx.ops[0].kind !== 'band')) return false;
                if (!this._lmPixiLiveSkinPlacement(res.target.P, res.target.S, style, x, y, r)) return false;
                var st = this._lmPixiSuffixState(style);
                var pic: LmLiveSuffixPicture = {
                    kind: 'body', img: img, x: x - r, y: y - r, w: 2 * r, h: 2 * r,
                    sourceW: img.width, sourceH: img.height, revision: img._lmDrawn,
                    sourceURL: img.currentSrc || img.src || '', state: st
                };
                var shCheck = this._lmPixiPlanOpShadow(pic, st.a, res.target.dpr, res.target.budget);
                if (!shCheck.valid) return false;
                recorded = this._lmPixiSuffixRecord(res.tx, 1, pic);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixContour(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, width: number, color: string, eligible: boolean): boolean {
            var recorded = false;
            try {
                if (!eligible || typeof Path2D !== 'function' || !Number.isFinite(x) || !Number.isFinite(y) ||
                    !Number.isFinite(r) || r < 12 || r > 256 || !Number.isFinite(width) || !(width > 0 && width <= 40)) return false;
                if (style.lineCap !== 'butt' || style.lineJoin !== 'miter' || style.miterLimit !== 10 || style.getLineDash().length) return false;
                var rgba = this._lmPixiRgba(color);
                if (!rgba) return false;
                var res = this._lmPixiSuffixTarget(cell, style, true, false);
                if (!res || res.tx.S.bodyAcquireF !== res.tx.frame || res.tx.S.nativeBodyF === res.tx.frame) return false;
                if (res.tx.ops.length > 1 || (res.tx.ops.length === 1 && res.tx.ops[0].kind !== 'band')) return false;
                var st = this._lmPixiSuffixState(style);
                if (width * st.a < 1) return false;
                var op: LmLiveSuffixCircle = { kind: 'contour', x: x, y: y, r: r, width: width, color: color, rgba: rgba, state: st };
                var shCheck = this._lmPixiPlanOpShadow(op, st.a, res.target.dpr, res.target.budget);
                if (!shCheck.valid) return false;
                recorded = this._lmPixiSuffixRecord(res.tx, 1, op);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixJelly(cell: LmCell, style: CanvasRenderingContext2D, width: number, color: string, isContour: boolean, eligible: boolean): boolean {
            var recorded = false;
            try {
                if (!eligible || typeof Path2D !== 'function') return false;
                if (isContour && (style.lineCap !== 'butt' || style.lineJoin !== 'miter' || style.miterLimit !== 10 || style.getLineDash().length || !(width > 0 && width <= 40))) return false;
                var rgba = this._lmPixiRgba(color);
                if (!rgba) return false;
                var res = this._lmPixiSuffixTarget(cell, style, true, true);
                if (!res || res.tx.ops.length > 0 || res.tx.S.bodyAcquireF !== res.tx.frame || res.tx.S.nativeBodyF === res.tx.frame) return false;
                var snap = this._lmPixiJellySnapshot(cell);
                if (!snap) return false;
                var st = this._lmPixiSuffixState(style);
                if (isContour && (snap.maxR + 5 * width > 256 || width * st.a < 1)) return false;
                var op: LmLiveSuffixJelly = {
                    kind: 'jelly', isContour: isContour, width: isContour ? width : 0, color: color, rgba: rgba,
                    pts: snap.pts, count: snap.count, minEdgeDist: snap.minEdgeDist, maxR: snap.maxR, state: st
                };
                var shCheck = this._lmPixiPlanOpShadow(op, st.a, res.target.dpr, res.target.budget);
                if (!shCheck.valid) return false;
                recorded = this._lmPixiSuffixRecord(res.tx, 1, op);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixSkin(cell: LmCell, style: CanvasRenderingContext2D, img: LmFxPicture, x: number, y: number, w: number, h: number): boolean {
            var recorded = false;
            try {
                if (!img || img._failed || img.readyState !== undefined || !(w > 0 && h > 0) ||
                    !(('_lmCircle' in img) && img._lmCircle) || !(img.width > 0) || img.width !== img.height || img.width > 1024 ||
                    !style.imageSmoothingEnabled || style.imageSmoothingQuality !== 'low' || !this._lmMkClean(img)) return false;
                var res = this._lmPixiSuffixTarget(cell, style, false, false);
                if (!res) return false;
                var pos = this._lmPixiLiveRectPlacement(res.target.P, res.target.S, style, x, y, w, h);
                if (!pos) return false;
                var st = this._lmPixiSuffixState(style);
                if (st.shadowBlur > 0) {
                    if (st.shadowBlur !== 40 || Math.ceil(pos.w * pos.dpr) > 1024 || Math.ceil(pos.h * pos.dpr) > 1024) return false;
                    var shC = this._lmPixiRgba(st.shadowColor);
                    if (!shC || !(shC[3] > 0)) return false;
                }
                recorded = this._lmPixiSuffixRecord(res.tx, 2, {
                    kind: 'skin', img: img, x: x, y: y, w: w, h: h,
                    sourceW: img.naturalWidth || img.width, sourceH: img.naturalHeight || img.height,
                    revision: img._lmDrawn, sourceURL: img.currentSrc || img.src || '', state: st
                });
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixRing(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, ring: LmMbRing): boolean {
            var recorded = false;
            try {
                if (typeof Path2D !== 'function' || !ring || !(ring.width > 0 && ring.width <= 40) ||
                    !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r < 12 || r > 256) return false;
                if (style.lineCap !== 'butt' || style.lineJoin !== 'miter' || style.miterLimit !== 10 || style.getLineDash().length) return false;
                var rgba = this._lmPixiRgba(ring.color);
                if (!rgba) return false;
                var res = this._lmPixiSuffixTarget(cell, style, false, true);
                if (!res) return false;
                var st = this._lmPixiSuffixState(style);
                if (ring.width * st.a < 1) return false;
                var op: LmLiveSuffixCircle = {
                    kind: 'ring', x: x, y: y, r: r, width: ring.width, color: ring.color, rgba: rgba,
                    ringCopy: { player: ring.player, color: ring.color, width: ring.width }, state: st
                };
                var shCheck = this._lmPixiPlanOpShadow(op, st.a, res.target.dpr, res.target.budget);
                if (!shCheck.valid) return false;
                recorded = this._lmPixiSuffixRecord(res.tx, 3, op);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixMark(
            cell: LmCell, style: CanvasRenderingContext2D,
            kind: 'badge' | 'indicator', img: LmFxPicture,
            x: number, y: number, w: number, h: number
        ): boolean {
            var recorded = false;
            try {
                if (kind !== 'badge' && kind !== 'indicator') return false;
                if (typeof HTMLImageElement !== 'function' ||
                    !(img instanceof HTMLImageElement) ||
                    !img.complete || img._failed || !this._lmMkClean(img)) return false;
                var sw = img.naturalWidth, sh = img.naturalHeight;
                if (!(sw > 0 && sh > 0 && sw <= 1024 && sh <= 1024) ||
                    !Number.isFinite(w) || !Number.isFinite(h) ||
                    !(w > 0 && h > 0)) return false;
                var url = img.currentSrc || img.src || '';
                if (kind === 'indicator') {
                    // All three current producers allocate a new Image and assign
                    // canvas.toDataURL() without a format argument (PNG).
                    if (!url.startsWith('data:image/png;base64,') ||
                        img !== this._lmTeammatesIndImage() ||
                        w !== sw || h !== sh) return false;
                    var dimsOK =
                        (img === this.indicator && sw === 90 && sh === 50) ||
                        (img === this.heartIndicator && sw === 50 && sh === 50) ||
                        (img === this.smileIndicator && sw === 150 && sh === 150);
                    if (!dimsOK) return false;
                } else {
                    // Existing remote badge loader is not proven single-frame;
                    // retain Canvas compatibility fallback until proven static.
                    return false;
                }
                if (!style.imageSmoothingEnabled ||
                    style.imageSmoothingQuality !== 'low') return false;
                var st = this._lmPixiSuffixState(style);
                var shadow = this._lmPixiRgba(st.shadowColor);
                if (!shadow || shadow[3] !== 0 ||
                    st.shadowBlur !== 0 || st.shadowOffsetX || st.shadowOffsetY) return false;
                if (!(st.globalAlpha > 0 && st.globalAlpha <= 1) ||
                    !Number.isFinite(st.globalAlpha)) return false;
                var res = this._lmPixiSuffixTarget(cell, style, false, true);
                if (!res) return false;
                var pos = this._lmPixiLiveRectPlacement(res.target.P, res.target.S, style, x, y, w, h);
                if (!pos) return false;
                var pw = Math.ceil(pos.w * pos.dpr), ph = Math.ceil(pos.h * pos.dpr);
                if (!(pw > 0 && ph > 0 && pw <= 1024 && ph <= 1024)) return false;
                if (!this._lmPixiLiveBudgetFits(res.target.budget, 1, pw * ph)) return false;
                recorded = this._lmPixiSuffixRecord(res.tx, 3.5, {
                        kind: kind, img: img, x: x, y: y, w: w, h: h,
                        sourceW: sw, sourceH: sh, revision: img._lmDrawn,
                        sourceURL: url, state: st
                    });
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixLabel(cell: LmCell, style: CanvasRenderingContext2D, kind: 'nick' | 'mass' | 'merge' | 'chat', img: LmFxPicture, x: number, y: number, w: number, h: number): boolean {
            var recorded = false;
            try {
                if (!img || img._failed || img.readyState !== undefined || !(w > 0 && h > 0) ||
                    !('getContext' in img) || !(img.width > 0 && img.height > 0) ||
                    img.width > 1024 || img.height > 1024 || img._lmDrawn == null || !this._lmMkClean(img)) return false;
                var res = this._lmPixiSuffixTarget(cell, style, false, true);
                if (!res) return false;
                var pos = this._lmPixiLiveRectPlacement(res.target.P, res.target.S, style, x, y, w, h);
                if (!pos) return false;
                var st = this._lmPixiSuffixState(style);
                if (st.shadowBlur > 0) {
                    if (st.shadowBlur !== 40 || Math.ceil(pos.w * pos.dpr) > 1024 || Math.ceil(pos.h * pos.dpr) > 1024) return false;
                    var shC = this._lmPixiRgba(st.shadowColor);
                    if (!shC || !(shC[3] > 0)) return false;
                }
                var order = kind === 'nick' ? 4 : kind === 'mass' ? 5 : kind === 'merge' ? 5.5 : 6;
                var pinnedNow = this._lmPixiPinRaster(img);
                recorded = this._lmPixiSuffixRecord(res.tx, order, {
                    kind: kind, img: img, x: x, y: y, w: w, h: h,
                    sourceW: img.width, sourceH: img.height, revision: img._lmDrawn,
                    sourceURL: img.currentSrc || img.src || '', state: st
                });
                if (!recorded && pinnedNow) this._lmPixiUnpinRaster(img);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        }
    });
    window._lmCore_render_pixi_cells = true;
})();
