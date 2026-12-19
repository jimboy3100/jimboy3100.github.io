/* PixiJS cell renderer: fixed and jelly geometry, ordered runs, replay filters and raster slots. Shared packing with WebGL. */
(function () {
    var drawRender = window.drawRender;
    /* #222 Legend 3D: the fastest turn (rad/s) and the longest frame gap rolled over (s): _lm3dRoll */
    var LM3D_SPIN = 30, LM3D_GAP = 0.25, LM3D_CRACK_W = 0.4;

    window._lmMergeDescriptors(drawRender, {
        _lmPixiLargeSpecialName(name: string): LmLargeSpecialName | undefined {
            return name === 'iconSpecialSkinEffectsHero1' ||
                name === 'iconSpecialSkinEffectsBabyBoss1' ? name : undefined;
        },
        /* the body meshes, made once with the renderer (_lmPixiBuild) */
        _lmPixiCellsBuild(P) {
            var X = window.PIXI as LmPixiApi, G = this._lmGlslCell();
            /* the instance capacity (the overflow goes to Canvas2D, _lmCellPack) */
            P.cellMax = 8192;
            P.cellData = new Float32Array(P.cellMax * 10);
            var quad = P.cellQuad = new X.Buffer({ data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), usage: X.BufferUsage.VERTEX });
            var ib = P.cellBuf = new X.Buffer({ data: P.cellData, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var inst = function (offset: number, format: LmPixiWorldFormat) { return { buffer: ib, format: format, stride: 40, offset: offset, instance: true }; };
            /* #222 Legend 3D: each instance's orientation (x, y, z of the turn, 1 for a lit ball) in a
             * stream of its own, named only by the 3D program (the classic program does not name
             * a_orient: its vertex array never points at it, nothing is written or uploaded for it);
             * 4 floats until the 3D Graphics first draw (_lm3dFrame gives it its data) */
            var ori = P.cellOri = new X.Buffer({ data: new Float32Array(4), usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var geom = P.cellGeom = new X.Geometry({
                /* the non-instanced quad first: PixiJS takes the vertex count from it */
                attributes: {
                    a_unitPos: { buffer: quad, format: 'float32x2' },
                    a_cellPos: inst(0, 'float32x2'),
                    a_radius: inst(8, 'float32'),
                    a_color: inst(12, 'float32x4'),
                    a_skinLayer: inst(28, 'float32'),
                    a_skinAlpha: inst(32, 'float32'),
                    a_z: inst(36, 'float32'),
                    a_orient: { buffer: ori, format: 'float32x4', stride: 16, offset: 0, instance: true }
                },
                topology: 'triangle-strip'
            });
            geom.instanceCount = 0;
            /* the glow pass has a program of its own (the same GLSL; a comment makes the source, and
             * so the key, differ): PixiJS keeps one uniform sync function per program source
             * (GlShaderSystem._shaderSyncFunctions[glProgram._key]), built for the first shader bound.
             * Drawn as a Mesh, a shader gets PixiJS's groups 100 / 101; the ordered runs bind both
             * shaders by hand (_lmPxRunDraw). With one program for both, the glow run of an ordered
             * frame threw in that sync ('resources') when the body Mesh had been drawn first and the
             * glow Mesh never (Virus glow turned on while transparency or shadows keep the frames
             * ordered), and the frame failed (then over to the custom WebGL renderer, retired in #74 R). */
            var prog = new X.GlProgram({ vertex: G.vs, fragment: G.fs, name: 'lm-cell' });
            var progGlow = new X.GlProgram({ vertex: G.vs + '\n/* lm-cell-glow */\n', fragment: G.fs, name: 'lm-cell-glow' });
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
                u_virusGlowColor: { value: new Float32Array(3), type: 'vec3<f32>' },
                u_glowShift: { value: new Float32Array(2), type: 'vec2<f32>' }
            });
            var mesh = function (glow: boolean) {
                var pass = new X.UniformGroup({ u_glowPass: { value: glow ? 1 : 0, type: 'f32' } });
                var sh = new X.Shader({ glProgram: glow ? progGlow : prog, resources: { lmCell: P.cellU, lmPass: pass, u_skinArray: P.skinNone, u_skinArray2: P.skinNone } });
                var m = new X.Mesh({ geometry: geom, shader: sh });
                /* the batch's frame blend (normal-npm: SRC_ALPHA into the premultiplied canvas; the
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
        /* The jelly meshes (P4): the fill and band programs (_lmGlslJelly) on the vertex and index
         * arrays _lmJellyPack writes (11 floats position, uv, colour, skin layer, skin alpha, z;
         * 7 floats position, colour, z), drawn after the circle meshes with the depth function LEQUAL
         * (a body's own band over it), the bands without depth writes */
        _lmPixiJellyBuild(P) {
            var X = window.PIXI as LmPixiApi, G = this._lmGlslJelly(), self = this;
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
                /* #222 Legend 3D: the fill's orientation per vertex, a stream of its own as the body mesh's
                 * (named only by the 3D fill program; 4 floats until its first draw) */
                var ori = stroke ? null : new X.Buffer({ data: new Float32Array(4), usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
                var attrs = stroke ? { a_position: at(0, 'float32x2'), a_color: at(8, 'float32x4'), a_z: at(24, 'float32') } :
                    { a_position: at(0, 'float32x2'), a_uv: at(8, 'float32x2'), a_color: at(16, 'float32x4'), a_skinLayer: at(32, 'float32'), a_skinAlpha: at(36, 'float32'), a_z: at(40, 'float32'),
                        a_orient: { buffer: ori!, format: 'float32x4' as LmPixiWorldFormat, stride: 16, offset: 0 } };
                var geom = new X.Geometry({ attributes: attrs, indexBuffer: ib, topology: 'triangle-list' });
                var res: LmPixiCellShader["resources"] = { lmJelly: P.jellyU };
                if (!stroke) {
                    res['u_skinArray'] = P.skinNone;
                    res['u_skinArray2'] = P.skinNone;
                }
                var prog = new X.GlProgram({ vertex: stroke ? G.strokeVs : G.fillVs, fragment: stroke ? G.strokeFs : G.fillFs, name: stroke ? 'lm-jelly-band' : 'lm-jelly' });
                var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: prog, resources: res }) });
                /* the frame blend (normal-npm), depth tested; bands write no depth */
                m.blendMode = 'normal-npm';
                var st = X.State.for2d();
                st.depthTest = true;
                st.depthMask = !stroke;
                m.state = st;
                m.label = stroke ? 'lm-jelly-band' : 'lm-jelly';
                m.visible = false;
                P.parts.push(m);
                return { mesh: m, geom: geom, vb: vb, ib: ib, ori: ori };
            };
            var layer = P.layers.cells;
            layer.addChild(new X.RenderContainer({ render: function (r) { self._lmRawGlDepth(r.gl, true); } }));
            P.jellyFill = make(false);
            P.jellyBand = make(true);
            layer.addChild(P.jellyFill.mesh);
            layer.addChild(P.jellyBand.mesh);
            layer.addChild(new X.RenderContainer({ render: function (r) { self._lmRawGlDepth(r.gl, false); } }));
            P.jelly = true;
        },
        /* The opponent-colour bands of the GPU cells (_lmOppBand), which Cell.draw strokes on #canvas under
         * every GPU body: one instanced draw of the helper ring GLSL (_lmGlslHelperRings, solid, a band
         * of 10 just outside the drawn radius, alpha 0.45) in the layer above the #canvas bridge, so
         * #canvas holds less to upload. Canvas2D blending (normal-npm), not gridGl's look. */
        _lmPixiBandsBuild(P) {
            var X = window.PIXI as LmPixiApi, G = this._lmGlslHelperRings();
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
            /* #256 RP-01: the bodies the pack accepted (no walk over the rejected cells), and no walk
             * at all in a frame no cell can have a band in (_lmOppBandOn) */
            var on = this._lmOppBandOn(), gpu = on ? this._lmGpuListFor(cellsArray) : null;
            var src: ArrayLike<LmCell | null | undefined> = gpu || cellsArray, len = !on ? 0 : gpu ? this._lmGpuLN || 0 : cellsArray.length;
            for (var i = 0; i < len; i++) {
                var c = src[i];
                if (!c || !c._webglRendered) continue;
                var col = this._lmOppBand(c);
                if (!col) continue;
                if ((n + 1) * 8 > d.length) {
                    var g = new Float32Array(d.length * 2);
                    g.set(d);
                    d = P.bandData = g;
                }
                /* parseWebGLOverlayColor(col, '#ffffff') without its array (one per band per frame) */
                var rgb = this._lmGlColorInt(col), outer = (jelly ? c.size : (c._lmGpuR || c.size)) + 10, o = n * 8;
                if (rgb < 0) rgb = this._lmGlColorInt('#ffffff');
                if (rgb < 0) rgb = 0xffffff;
                d[o] = c.x; d[o + 1] = c.y; d[o + 2] = outer;
                d[o + 3] = ((rgb >> 16) & 255) / 255; d[o + 4] = ((rgb >> 8) & 255) / 255; d[o + 5] = (rgb & 255) / 255; d[o + 6] = 0.45;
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
            if (res['u_skinArray'] !== s0) res['u_skinArray'] = s0;
            if (res['u_skinArray2'] !== s1) res['u_skinArray2'] = s1;
        },
        /* the skin upload program of this context and the first skin texture array (a PixiJS texture
         * array source, _lmGlSkinArrayMake); the upload queue and layers are the WebGL ones */
        _lmPixiSkinsMake() {
            var P = this._lmPixi as LmPixiCellState, gl = /** @type {WebGL2RenderingContext} */ (this._lmSkinGl());
            if (!gl) return;
            /* #214: this GPU context's skin array kept no pictures (_lmSkinVerify): none is made
             * again in it, Canvas2D draws the skinned cells; a new context (restore) tries again */
            if (this._lmSkinGpuNo === (this._lmGlGen || 0)) return;
            if (!this._lmSkinPut || this._lmSkinPutGl !== gl) {
                this.initWebGLSkinPut(gl, this._lmGlLinkProgram);
                this._lmSkinPutGl = gl;
            }
            /* the skins are optional: an array that cannot be made (its allocation throws) leaves
             * the frame start and the adoption going on without it (a throw there let the whole
             * PixiJS renderer go after three frames), as an array that keeps no pictures does:
             * Canvas2D draws the skinned cells, no array is made again in this context. A throw on
             * a lost context says nothing about the device: the restored one tries again (as the
             * second array, _lmSkinBankAdd) */
            try {
                this._lmGlSkinArrayMake(gl);
            } catch (e) {
                var lost = false;
                try { lost = this._lmRawGlLost(gl); } catch (lostError) { }
                if (!lost) {
                    this._lmSkinGpuNo = this._lmGlGen || 0;
                    console.warn('[LegendMod WebGL] the skin texture array cannot be made; Canvas2D draws the skins', e);
                }
            }
            P.renderer.resetState();
            P.rawGl = false;
        },
        /* a restored context: the arrays and the upload program are made again (next frame) */
        _lmPixiSkinsReset() {
            /* Use the same teardown owner for restore, quality changes and backend retirement. */
            this._lmGlSkinRelease();
            this._lmSkinPut = null;
        },
        /* P7, ordered mode. The frames canUseWebGLScene hands to Canvas2D for the order of what is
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
            /* (#115 G01) the last frame went ordered by drawPixiCellScene's packSlot retry (a video or
             * tainted skin only Canvas2D can draw): the ordered gate first, as that retry would end
             * there again, instead of a gate and a whole pack that are thrown away. P.ordHintF: the
             * frame it was taken in; a frame with no such cell any more is gated and packed again as
             * without it (_lmPixiOrdHintMiss) */
            var P = this._lmPixi as LmPixiCellState | null;
            if (P && P.ordHint) {
                if (this._lmPixiOrdOk()) {
                    this._lmPxOrd = true;
                    if (this.canUseWebGLScene(cells)) {
                        P.ordHintF = this._glSkinFrame;
                        return true;
                    }
                    this._lmPxOrd = false;
                }
                P.ordHint = false;
            }
            if (this.canUseWebGLScene(cells)) return true;
            var G = this.GLW, w = this._lmGlWhy;
            if (w === G.ALPHA || w === G.REPLAY || w === G.SHADOWS || w === G.COVERED || (w >= G.COVER_TEAM && w <= G.COVER_LABELS) ||
                w === G.MB_SHADOW || w === G.MERGE || w === G.CHAT_NEW || w === G.OWN_LABEL || w === G.CINEMATIC) {
                if (this._lmPixiOrdOk()) {
                    this._lmPxOrd = true;
                    if (this.canUseWebGLScene(cells)) return true;
                    this._lmPxOrd = false;
                }
            }
            /* a refused frame (a sustained fallback may refuse many) keeps no cell of the last pack
             * (#256 PERF256-R02) */
            this._lmGpuListDrop();
            this._lmJCandDrop();
            return false;
        },
        /* (#115 G01) the ordered gate hint was stale: no cell of the frame went to a slot for its skin
         * (P.packSlot). Its pack is undone and the frame gated and packed as without the hint (the
         * normal frame where that is allowed), so it is drawn as before. The pack's count, -1 when
         * that gate refuses the frame (packSlot then false: no retry). */
        _lmPixiOrdHintMiss(cellsArray: ArrayLike<LmCell | null | undefined>, jelly: boolean): number {
            var P = this._lmPixi as LmPixiCellState;
            P.ordHint = false;
            /* (jelly: that pack changed the counts the uploaded index lists are compared with) */
            this._lmAbortCellBatch(cellsArray, jelly ? 0 : undefined);
            if (!this._lmPixiCanScene(cellsArray)) {
                P['packSlot'] = false;
                P['packOrd'] = false;
                this._lmPackNoSkin = false;
                return -1;
            }
            return jelly ? this._lmJellyPack(cellsArray) : this._lmCellPack(cellsArray, P.cellData, P.cellMax, !this.glSkinArray);
        },
        _lmPixiOrdOk() {
            var P = this._lmPixi as LmPixiCellState, ms = defaultmapsettings;
            /* (a replay colour filter only while its filter can be made: _lmPixiReplay) */
            return !!(P && P.fxOk && P.cells && this._lmPixiTextReady() && !((ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid') && !P.jelly) &&
                (!this._lmPixiReplayMatrix() || this._lmPixiReplayFilters()));
        },
        /* the frame's run state; the shadow of Cell.draw (the values it sets, in canvas pixels) */
        _lmPixiOrdBegin(P) {
            var O = this._lmPxO || (this._lmPxO = {
                from: 0, to: 0, fl: 0, tb: new Float64Array(256), tn: 0, bb: new Float64Array(256), bn: 0,
                tu: [0, 0, 0, 0], bu: [0, 0, 0, 0], sh: false, ring: false, shD: new Float32Array(13 * 64), shN: 0, shC: null,
                shBlur: 0, shOx: 0, shOy: 0, px: 1, segN: 0, sdN: 0, slotN: 0, slotK: 0, slotK2: 0, slotCurF: 0, slotPrevF: 0, t: null
            });
            O.from = O.to = O.tn = O.bn = O.shN = O.segN = O.sdN = O.slotN = O.slotK = O.slotK2 = 0;
            O.vsN = O.vPic = O.vDisc = 0;
            P.vshSpN = 0;
            this._lmPixiShadowParams(P, O);
            O.t = this.ctx && typeof this.ctx.getTransform === 'function' ? this.ctx.getTransform() : null;
            /* the replay filter draws the cell layers into a texture (y up) */
            this._lmPxFlip = !!this._lmPixiReplayMatrix();
            P.ordFrames = (P.ordFrames || 0) + 1;
            return O;
        },
        /* the frame's cell shadow values (Cell.draw's, in canvas pixels) into O: the ordered runs' and
         * the depth tested shadow pass's (_lmPixiShadowPass) */
        _lmPixiShadowParams(P: LmPixiCellState, O: LmPixiShadowParams): void {
            var ds = defaultSettings, ms = defaultmapsettings;
            /* jelly: the runs are ranges of the jelly index lists (_lmJellyPack, cell._lmJellyI) */
            O.jelly = !!(ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid');
            O.px = (this.scale || 1) * (P.canvas.width / (this.canvasWidth || P.canvas.width));
            /* #252: a 3D frame (_lm3dOnF) has a floor: its bodies cast ground shadows (_lmPixiShadowDisc) even
             * with Cell shadows off, then with the fixed default look (no theme offset) */
            var floor3d = !!this._lm3dOnF && this._lm3dOnF === this._glSkinFrame;
            O.sh = (!!ms.showCellShadows && this._lmShadowSeen()) || floor3d;
            O.fo = floor3d && !(ms.showCellShadows && this._lmShadowSeen());
            /* cell contours: the shadows of rings (_lmPixiOrdAdd) */
            O.ring = !!ms.cellContours;
            if (O.sh && O.fo) {
                O.shC = [0, 0, 0, 0.35];
                O.shBlur = 20;
                O.shOx = O.shOy = 0;
            } else if (O.sh) {
                O.shC = this._lmPixiRgba(ds.cellShadowColor || 'rgba(0,0,0,0.35)') || [0, 0, 0, 0.35];
                var rawBlur: unknown = ds.cellShadowBlur;
                var b = rawBlur === '' || rawBlur == null ? NaN : +rawBlur;
                O.shBlur = b >= 0 && b < Infinity ? b : 20;
                O.shOx = +(ds.cellShadowOffsetX || 0) || 0;
                O.shOy = +(ds.cellShadowOffsetY || 0) || 0;
            }
        },
        /* The soft disc of a body's cell shadow (O.sh on), as Cell.draw casts it: into out its centre
         * x, y, radius, inner radius (a contour ring's) and reach (radius, blur and a pixel); false when
         * the fill's alpha leaves nothing. x, y, r: the body's centre and radius; vir: a virus (its fill
         * and stroke); jelly (ci, jo: its jelly draw and vertex offset): the mean radius of its perimeter */
        _lmPixiShadowDisc(O: LmPixiShadowParams, ci: number, jo: number, x: number, y: number, r: number, vir: boolean, out: Float64Array): boolean {
            /* Canvas2D: the shadow of the body fill (a virus: of its fill and stroke) */
            var sr = vir ? r + Math.max(0, +defaultSettings.virusStrokeSize || 0) * 0.5 : r, si = 0;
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
            out[0] = x + O.shOx / O.px;
            out[1] = y + O.shOy / O.px;
            /* #252 3D-04: in a frame whose bodies draw 3D (_lm3dOnF) a filled body or virus casts a
             * compact ground contact footprint instead: away from the shared upper-left light
             * (-0.3815, -0.5220, -0.7629) by 0.21 / 0.29 of its radius on top of the theme's
             * offsets, 0.87 of the radius; colour, blur and alpha the theme's. A contour ring keeps its
             * classic shadow. Overhead only (an angled camera would project this offset too). The
             * GPU shadow pass and the ordered runs both read this, and both bound its reach (out[4]) */
            var ground = !!this._lm3dOnF && this._lm3dOnF === this._glSkinFrame && (vir || !O.ring);
            if (ground) {
                out[0] += r * 0.209825;
                out[1] += r * 0.2871;
                sr *= 0.87;
            }
            out[2] = sr;
            out[3] = si;
            /* the blur of this disc (canvas pixels) and a darker contact disc under the body: a bigger ball
             * casts a softer, longer shadow; the contact one hugs the floor under it (out[9] 0: none) */
            var blur = O.shBlur, rpx = r * O.px;
            out[9] = 0;
            if (ground) {
                blur = O.shBlur * Math.min(1.8, Math.max(0.35, rpx / 100));
                if (rpx >= 8 && !vir) {
                    out[7] = x + r * 0.05;
                    out[8] = y + r * 0.07;
                    out[9] = r * 0.66;
                    out[10] = blur * 0.35;
                }
            }
            out[6] = blur;
            out[4] = sr + 1.5 * blur / O.px + 2 / O.px;
            /* the alpha the fill has in Cell.draw */
            var ms = defaultmapsettings, ds = defaultSettings, a = O.shC![3];
            if (vir) {
                if (ms.transparentViruses && ds.virusAlpha < 0.99) a *= +ds.virusAlpha || 0;
                /* (the footprint stands for the classic virus picture, whose fill also takes the
                 * cell transparency) */
                if (ground && ms.transparentCells && ds.cellsAlpha < 0.99) a *= +ds.cellsAlpha || 0;
            }
            else if (ms.transparentCells && ds.cellsAlpha < 0.99) a *= ds.cellsAlpha;
            out[5] = a;
            return a > 0;
        },
        /* the 13 floats of a cell shadow soft disc (_lmGlslSoftDisc, shadow only: blur -1 - b) from
         * _lmPixiShadowDisc's out, at D[p] */
        _lmPixiShadowWrite(O: LmPixiShadowParams, s: Float64Array, D: Float32Array, p: number): void {
            D[p] = s[0]; D[p + 1] = s[1]; D[p + 2] = s[2];
            D[p + 3] = O.shC![0]; D[p + 4] = O.shC![1]; D[p + 5] = O.shC![2]; D[p + 6] = s[5];
            /* shadow only (_lmGlslSoftDisc: -1 - blur) */
            D[p + 7] = -1 - s[6];
            /* (_lmGlslSoftDisc: shadow only, x of the gradient the inner radius of a ring) */
            D[p + 8] = s[3]; D[p + 9] = 0; D[p + 10] = 0; D[p + 11] = 1; D[p + 12] = 1;
        },
        /* the contact disc of _lmPixiShadowDisc's out (out[9] > 0), 13 floats at D[p]: darker, smaller, nearly under the body */
        _lmPixiShadowContactWrite(O: LmPixiShadowParams, s: Float64Array, D: Float32Array, p: number): void {
            D[p] = s[7]; D[p + 1] = s[8]; D[p + 2] = s[9];
            D[p + 3] = O.shC![0]; D[p + 4] = O.shC![1]; D[p + 5] = O.shC![2]; D[p + 6] = Math.min(1, s[5] * 1.5);
            D[p + 7] = -1 - s[10];
            D[p + 8] = 0; D[p + 9] = 0; D[p + 10] = 0; D[p + 11] = 1; D[p + 12] = 1;
        },
        /* the ordered cell pass (drawPixiTextPass): bodies, rings, labels and marks, the canvases of
         * the cells Cell.draw draws over the cells, in LM.cells order */
        _lmPixiOrdPass(cellsArray) {
            var P = this._lmPixi as LmPixiCellState, f = this._glSkinFrame, O = this._lmPixiOrdBegin(P);
            var one = this._lmPxOne || (this._lmPxOne = [null]);
            try {
                for (var i = 0; i < cellsArray.length; i++) {
                    var c = cellsArray[i];
                    if (!c || c.removed) continue;
                    var gpu = c._webglRendered, onFg = f > 0 && c._lmFgLab === f;
                    if (!gpu && !onFg) continue;
                    if (gpu) this._lmPixiOrdAdd(c);
                    if (onFg) {
                        this._lmPixiSlotAdd(c);
                        continue;
                    }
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
        /* the box of jelly body ci as it is packed: its contour ring and fan (glJellyVertexData) and
         * its stroke / glow bands (glJellyStrokeVertexData), with the box of radius R around x, y,
         * one device pixel wider (O.jb, reused). Packed ranges that are not whole: the frame fails */
        _lmPixiJellyBounds(ci, O, x, y, R) {
            var n = this.glJellyDrawCounts[ci], rings = this.glJellyDrawRings[ci], bands = this.glJellyDrawBands[ci];
            var start = this.glJellyDrawStarts[ci], ss = this.glJellyDrawStrokeStarts[ci];
            var d = this.glJellyVertexData, stride = this.glJellyStride, first = start - 2 * n * rings, end = start + n + 1;
            var x0 = x - R, y0 = y - R, x1 = x + R, y1 = y + R, i, vx, vy;
            if (!(n >= 3 && first >= 0 && end <= this._glJellyVertexCount && stride > 0 && end * stride <= d.length))
                throw Error('invalid jelly fill bounds');
            for (i = first * stride; i < end * stride; i += stride) {
                vx = d[i]; vy = d[i + 1];
                if (!Number.isFinite(vx) || !Number.isFinite(vy)) throw Error('invalid jelly position');
                if (vx < x0) x0 = vx;
                if (vx > x1) x1 = vx;
                if (vy < y0) y0 = vy;
                if (vy > y1) y1 = vy;
            }
            if (bands) {
                d = this.glJellyStrokeVertexData;
                stride = this.glJellyStrokeStride;
                end = ss + 2 * n * bands;
                if (!(ss >= 0 && end <= this._glJellyStrokeVertexCount && stride > 0 && end * stride <= d.length))
                    throw Error('invalid jelly stroke bounds');
                for (i = ss * stride; i < end * stride; i += stride) {
                    vx = d[i]; vy = d[i + 1];
                    if (!Number.isFinite(vx) || !Number.isFinite(vy)) throw Error('invalid jelly position');
                    if (vx < x0) x0 = vx;
                    if (vx > x1) x1 = vx;
                    if (vy < y0) y0 = vy;
                    if (vy > y1) y1 = vy;
                }
            }
            var pad = O.px > 0 && Number.isFinite(O.px) ? 1 / O.px : 0;
            var b = O.jb || (O.jb = [0, 0, 0, 0]);
            b[0] = x0 - pad; b[1] = y0 - pad;
            b[2] = x1 + pad; b[3] = y1 + pad;
            return b;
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
                if (ci === undefined || !(ci >= 0)) return;
                var jv = this.glJellyVertexData;
                jo = this.glJellyDrawStarts[ci] * this.glJellyStride;
                x = jv[jo];
                y = jv[jo + 1];
                r = c.size;
                vir = !!c.isVirus;
                R = r * 1.25 + 10;
            } else {
                ci = c._lmGpuI;
                if (ci === undefined || !(ci >= 0)) return;
                var o = ci * 10;
                x = d[o];
                y = d[o + 1];
                r = d[o + 2];
                vir = d[o + 7] < -1.5;
                R = r + (vir ? U.virusExtraRadius : Math.max(0, U.contour[1]));
                /* the glow moved by the shadow offsets reaches that much further (C1) */
                if (vir) {
                    var gs = this._lmPixiGlowAt || (this._lmPixiGlowAt = [0, 0]);
                    this._lmPixiVirusGlowShift(gs, O.px);
                    R += Math.sqrt(gs[0] * gs[0] + gs[1] * gs[1]);
                }
            }
            /* jelly: also every vertex it is packed with (spikes, contour, glow reach past R) */
            var x0 = x - R, y0 = y - R, x1 = x + R, y1 = y + R;
            if (O.jelly) {
                var jb = this._lmPixiJellyBounds(ci, O, x, y, R);
                x0 = jb[0]; y0 = jb[1]; x1 = jb[2]; y1 = jb[3];
            }
            var hit = this._lmPxBoxHit(O.tb, O.tn, O.tu, x0, y0, x1, y1);
            var sh = O.sh && !c.isEjected && !c.isFood, sv = O.sv || (O.sv = new Float64Array(11));
            /* a virus: its shadow and glow as Canvas2D draws them, along its outline (C1, V1-3 V1-4);
             * #252: in a 3D frame its ground footprint (_lmPixiShadowDisc), the glow its own draw */
            var vpic = sh && vir && !O.jelly && !(this._lm3dOnF && this._lm3dOnF === this._glSkinFrame) ? this._lmPixiVirusShadowPic(c, P, O) : null;
            if (vpic) {
                var vb = O.vb!;
                if (!hit) hit = this._lmPxBoxHit(O.tb, O.tn, O.tu, vb[0], vb[1], vb[2], vb[3]) ||
                    this._lmPxBoxHit(O.bb, O.bn, O.bu, vb[0], vb[1], vb[2], vb[3]);
                sh = false;
            } else if (sh) {
                var sAlpha = this._lmPixiShadowDisc(O, ci, jo, x, y, r * Math.sqrt(this._lm3dSqK(c)), vir, sv);
                var sx = sv[0], sy = sv[1], se = sv[4];
                if (!hit) hit = this._lmPxBoxHit(O.tb, O.tn, O.tu, sx - se, sy - se, sx + se, sy + se) ||
                    this._lmPxBoxHit(O.bb, O.bn, O.bu, sx - se, sy - se, sx + se, sy + se);
                /* (no shadow to draw: the fill's alpha leaves none; its reach still starts a run as before) */
                if (!sAlpha) sh = false;
            }
            /* (_lmPxStrict: one run per cell, the reference of glbatch.js --pixi) */
            if (hit || this._lmPxStrict) this._lmPixiOrdFlush();
            if (ci + 1 > O.to) O.to = ci + 1;
            if (vpic) {
                var vsp = this._lmPixiVirusShadowSprite(P, vpic, O.vb!);
                var vsN = O.vsN || 0;
                (O.vs || (O.vs = []))[vsN] = vsp;
                O.vsN = vsN + 1;
                O.vPic = (O.vPic || 0) + 1;
            } else if (vir) O.vDisc = (O.vDisc || 0) + 1;
            if (O.sh) {
                O.bb = this._lmPxBoxPut(O.bb, O.bn, O.bu, x0, y0, x1, y1);
                O.bn++;
            }
            /* jelly bands (the second draw of a run) of this body: a later body of the run that reaches
             * them covers them, so it starts a new run (as a label) */
            if (O.jelly && this.glJellyDrawBands[ci] > 0) {
                O.tb = this._lmPxBoxPut(O.tb, O.tn, O.tu, x0, y0, x1, y1);
                O.tn++;
            }
            if (sh) {
                if ((O.shN + 1) * 13 > O.shD.length) {
                    var g = new Float32Array(O.shD.length * 2);
                    g.set(O.shD);
                    O.shD = g;
                }
                this._lmPixiShadowWrite(O, sv, O.shD, O.shN * 13);
                O.shN++;
                if (sv[9] > 0) {
                    if ((O.shN + 1) * 13 > O.shD.length) {
                        var g2 = new Float32Array(O.shD.length * 2);
                        g2.set(O.shD);
                        O.shD = g2;
                    }
                    this._lmPixiShadowContactWrite(O, sv, O.shD, O.shN * 13);
                    O.shN++;
                }
            }
        },
        /* the run's bodies (after their shadows, with the virus glow) into the cell pass, in order */
        _lmPixiOrdEmit() {
            var P = this._lmPixi as LmPixiCellState, O = this._lmPxO;
            if (!P || !O || O.to <= O.from) return;
            var _fzEm = window.clientProfiler && window.clientProfiler.freeze, _fzEmTok = 0;
            try { if (_fzEm && (_fzEm.diagnosticOnly || _fzEm.on) && _fzEm.enterScope) _fzEmTok = _fzEm.enterScope(50, 0); } catch (eSc) { }
            try {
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
            /* the virus shadow pictures (_lmPixiVirusShadowPic) */
            for (var vi = 0; vi < (O.vsN || 0); vi++) this._lmPxAdd(pool, O.vs![vi]!);
            O.vsN = 0;
            /* their glow is in the pictures: no glow pass when every virus of the run has one */
            var vGlow = !(O.vPic && !O.vDisc);
            O.vPic = O.vDisc = 0;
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
                /* the glow draws only virus instances (packed a_skinLayer < -1.5, _lmGlslCell):
                 * none in the run, no draw; else from the run's first to its last virus */
                if (U && U.virusGlowOn && U.virusGlowSize > 0 && vGlow) {
                    var first = O.from, last = O.to - 1, data = P.cellData;
                    while (first <= last && !(data[first * 10 + 7] < -1.5)) first++;
                    while (last >= first && !(data[last * 10 + 7] < -1.5)) last--;
                    if (first <= last) {
                        S.glow.base = first;
                        S.glow.n = last - first + 1;
                        this._lmPxAdd(pool, S.glow.rc);
                    }
                }
            }
            O.from = O.to;
            O.bn = 0;
            } finally { try { if (_fzEmTok && _fzEm && _fzEm.leaveScope) _fzEm.leaveScope(_fzEmTok); } catch (eScEnd) { } }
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
        /* the ordered runs' arena of the frame's instance buffer: borrowed (A.own false, A.n 0), its
         * drawable count A.live the frame's packed count (drawPixiCellScene, _lmPxRunDraw) */
        _lmPixiCellArena(P) {
            return this._lmPxArena(P, 'cells', 10, { a_cellPos: [0, 'float32x2'], a_radius: [8, 'float32'], a_color: [12, 'float32x4'], a_skinLayer: [28, 'float32'],
                a_skinAlpha: [32, 'float32'], a_z: [36, 'float32'] }, ['a_unitPos', P.cellQuad], P.cellBuf, P.cellData);
        },
        /* body run k: draws of the body and glow shaders from the frame's instance buffer (the one
         * the normal frame draws, P.cellBuf: an arena with a geometry of its own, _lmPxArena) */
        _lmPixiOrdSeg(P, k) {
            var segs = P.ordSegs || (P.ordSegs = []);
            if (segs[k]) return segs[k];
            var X = window.PIXI as LmPixiApi;
            var A = this._lmPixiCellArena(P);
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
            var X = window.PIXI as LmPixiApi;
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
            var X = window.PIXI as LmPixiApi;
            if (!P.ordShSh) {
                /* its own program, as the single ring's (_lmPixiRing1): PixiJS keeps one uniform sync
                 * function per program source (GlShaderSystem._shaderSyncFunctions[glProgram._key]),
                 * built for the first shader bound. fxProg.sdisc also feeds the soft-disc Meshes of
                 * the FX layers (removed-cell shadows, _lmPixiFxMesh), whose groups 100 / 101 these
                 * shaders lack: when such a Mesh was bound first, this run threw in the sync
                 * ('resources') and the frame failed (then over to the retired custom WebGL renderer). The comment only
                 * makes the source, and so the key, differ. */
                var Sd = this._lmGlslSoftDisc();
                var prog = new X.GlProgram({ vertex: Sd.vs + '\n/* lm-ord-sdisc */\n', fragment: Sd.fs, name: 'lm-ord-sdisc' });
                P.ordShSh = [new X.Shader({ glProgram: prog, resources: { lmDisc: P.fxDisc } }), new X.Shader({ glProgram: prog, resources: { lmDisc: P.fxDiscF } })];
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
        /* the replay colour filter of the cell layers (its Canvas2D CSS filter), or null: the
         * clamped colour matrix the removed fades take (_lmPixiRemovedMatrix, its replay role and
         * key): Canvas2D clamps the straight colour before it multiplies the alpha back, PixiJS's
         * ColorMatrixFilter does not (a translucent edge of sepia or hue-rotate brighter than it);
         * its texture antialiased as the canvas (the jelly polygons have no edge of their own) */
        _lmPixiReplayFilters() {
            var m = this._lmPixiReplayMatrix();
            return m ? this._lmPixiRemovedMatrix(true, 'replay ' + this._lmReplayFilterCss(), m) : null;
        },
        /* ordered frames: the cell layers through the replay filter while one is chosen */
        _lmPixiReplay(P) {
            var F = this._lmPxFlip ? this._lmPixiReplayFilters() : null;
            if (F && !P.replayArea) {
                P.replayArea = new (window.PIXI as LmPixiApi).Rectangle(0, 0, 1, 1);
            }
            if (F) {
                P.replayArea!.width = this.canvasWidth || 1;
                P.replayArea!.height = this.canvasHeight || 1;
            }
            var ls = [P.layers.bands, P.layers.text];
            for (var i = 0; i < ls.length; i++) {
                ls[i].filters = F;
                (ls[i] as LmPixiFilterAreaSlot).filterArea = F ? P.replayArea : null;
            }
        },
        _lmPixiRasterResize(S: LmPixiRasterSlot, X: LmPixiApi, nw: number, nh: number) {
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
                this._lmPixiTexFree(tex, src);
                cv.width = cv.height = 0;
                throw e;
            }
            S.canvas = cv;
            S.ctx = ctx as LmPixiSlotContext;
            S.src = src;
            S.sprite = sp || created;
            S.cw = nw;
            S.ch = nh;
            this._lmPixiTexFree(oldTex, oldSrc);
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
                /* (#262: drawn with the speaker before it exactly when it has one now: a speaker that came or
                 * went changes the width while the line's time stays) */
                if (c._lmChatAt === ce.time && !!c._lmChatIc === !!ce.voiceLevel && c._lmChatW! > 0) {
                    hw = Math.max(hw, c._lmChatW! * 0.55 + 4);
                    hh = Math.max(hh, Math.abs(c._lmChatDy!) + 1.2 * c._lmChatH!);
                } else {
                    /* a chat line not drawn yet (#74 PX-05 C4): its raster's size is known before
                     * drawChat makes it (fontSize massSize / 2, the text measured at 10 px in the
                     * mass font, the stroke twice, fontSize + 2 * margin high, all / the cell's
                     * scale; placed under the nick: 4 * margin, half the nick height, above), from
                     * the cell's last layout with a quarter more for a zoom since; else the screen */
                    var cs = c.scale, fs = c.massSize / 2, nh = c._lmNickH, m10 = -1;
                    /* a cell never laid out (labelled by the GPU text pass until now): laid out now
                     * as lmChatBubble lays it out before the bubble (setDrawing, setDrawingScale and
                     * the nick, or no nick: margin 0), which Cell.draw then does again the same */
                    if (typeof nh !== 'number' && typeof c.setDrawingScale === 'function' && typeof c.layoutNick === 'function') {
                        try {
                            c.setDrawing();
                            c.setDrawingScale();
                            nh = c.setNick(c.targetNick) ? (c.layoutNick(), c._lmNickH) : 0;
                            cs = c.scale;
                            fs = c.massSize / 2;
                        } catch (layoutError) { nh = undefined; }
                    }
                    if (cs > 0 && fs > 0 && Number.isFinite(cs) && Number.isFinite(fs) && typeof ce.message === 'string' &&
                        typeof nh === 'number' && nh >= 0 && typeof document !== 'undefined') {
                        try {
                            /* (the 2D context that measures a chat line before its first draw, made once) */
                            var mctx = this._lmPixiChatCtx || (this._lmPixiChatCtx = document.createElement('canvas').getContext('2d'));
                            if (mctx) {
                                var dsc = typeof defaultSettings !== 'undefined' ? defaultSettings : null;
                                mctx.font = (dsc ? dsc.massFontWeight : 'normal') + ' 10px ' + lmLabelFamily(dsc ? dsc.massFontFamily : null);
                                /* #262: the speaker's slot (1.5 em: 15 at 10 px) before the text */
                                m10 = mctx.measureText(ce.message).width + (ce.voiceLevel ? 15 : 0);
                            }
                        } catch (measureError) { m10 = -1; }
                    }
                    if (m10 >= 0 && Number.isFinite(m10)) {
                        var csw = Math.max(0, +c.massStrokeSize || 0);
                        var cw = 1.25 * (fs / 10 * m10 + 2 * csw + 2) / cs;
                        var ch = 1.25 * (fs + 2 * Math.floor(0.2 * fs) + 2) / cs;
                        if (ce.cellText && ce.cellText.includes('\n')) ch *= 2;
                        var cdy = Math.max(ch / 2 + 1, 1.25 * 2 * nh! + 4);
                        hw = Math.max(hw, cw * 0.55 + 4);
                        hh = Math.max(hh, cdy + 1.2 * ch);
                    } else full = true;
                }
            }
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            var minWx = c.x - hw, maxWx = c.x + hw, minWy = c.y - hh, maxWy = c.y + hh;
            if (!full && ms && (ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid') && !c.removed && !c._webglRendered &&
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
            var shiftedVirusSlot = !!(
                c.isVirus && c._lmGlowFg === f &&
                ms && ms.showCellShadows && ms.virusGlow &&
                this._lmShadowSeen(true)
            );
            var vx = 0, vy = 0, vgPad = 0;
            if (!full && shiftedVirusSlot) {
                var dsv = typeof defaultSettings !== 'undefined' ? defaultSettings : null;
                var vw = dsv ? +dsv.virusStrokeSize : NaN;
                var vb = dsv ? +dsv.virusGlowSize : NaN;
                vx = dsv ? +(dsv.cellShadowOffsetX || 0) : 0;
                vy = dsv ? +(dsv.cellShadowOffsetY || 0) : 0;
                if (!Number.isFinite(vw) || !Number.isFinite(vb) ||
                    !Number.isFinite(vx) || !Number.isFinite(vy) ||
                    vw <= 0 || vb < 0) {
                    full = true;
                } else {
                    var worldStroke = vw * 5;
                    minWx -= worldStroke; maxWx += worldStroke;
                    minWy -= worldStroke; maxWy += worldStroke;
                    vgPad = 2 * vb + 4;
                }
            }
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
                if (shiftedVirusSlot) {
                    padL = Math.max(padL, vgPad + Math.max(0, -vx));
                    padR = Math.max(padR, vgPad + Math.max(0, vx));
                    padT = Math.max(padT, vgPad + Math.max(0, -vy));
                    padB = Math.max(padB, vgPad + Math.max(0, vy));
                }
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
            var P = this._lmPixi as LmPixiCellState, O = this._lmPxO, X = window.PIXI as LmPixiApi;
            if (!P || !O || !O.t) throw new Error('Pixi ordered slot: missing ordered state');
            var _fzSl = window.clientProfiler && window.clientProfiler.freeze, _fzSlTok = 0;
            try { if (_fzSl && (_fzSl.diagnosticOnly || _fzSl.on) && _fzSl.enterScope) _fzSlTok = _fzSl.enterScope(51, 0); } catch (eSc) { }
            try {
            var box = O.slotBox || (O.slotBox = new Float64Array(4));
            if (!this._lmPixiSlotBounds(c, P, O, box)) return;
            var x0 = box[0], y0 = box[1], bw = box[2] - x0, bh = box[3] - y0;
            var W = P.canvas.width, f = this._glSkinFrame, slots = P.slots || (P.slots = []), k = c._lmPxSlotK;
            /* #225: the slot this cell had last, while no other cell had it since: its canvas and texture
             * keep their size. Else the first slot no cell had in this frame or the last one with slots
             * (O.slotPrevF; _glSkinFrame does not count frames one by one), so no slot is taken from a
             * cell that may still come; else a new one while there are fewer slots than cells in a frame
             * so far (P.slotHigh), else the first slot no cell had in this frame: never more slots than
             * handing them out in draw order made. That way a slot went to a cell of another size every
             * frame and was made again (_lmPixiRasterResize: about 90 new canvases and textures a frame
             * with 500 accessory wearers) */
            if (O.slotCurF !== f) {
                O.slotPrevF = O.slotCurF || 0;
                O.slotCurF = f;
            }
            if (O.slotN + 1 > (P.slotHigh || 0)) P.slotHigh = O.slotN + 1;
            var Sp = c._lmPxSlotF! > 0 ? slots[k] : undefined;
            if (!Sp || Sp.lastF !== c._lmPxSlotF || Sp.lastF === f) {
                var prev = O.slotPrevF || 0;
                /* (the cursors stay within the slots: a new one goes at the end, never past it) */
                k = Math.min(O.slotK || 0, slots.length);
                while (k < slots.length && ((slots[k]!.lastF || 0) === f || (prev > 0 && (slots[k]!.lastF || 0) >= prev))) k++;
                O.slotK = k + 1;
                if (k >= slots.length && slots.length >= (P.slotHigh || 0)) {
                    /* (its cell, if it comes later in this frame, takes the next one) */
                    k = Math.min(O.slotK2 || 0, slots.length);
                    while (k < slots.length && (slots[k]!.lastF || 0) === f) k++;
                    O.slotK2 = k + 1;
                }
            }
            O.slotN++;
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
            } finally { try { if (_fzSlTok && _fzSl && _fzSl.leaveScope) _fzSl.leaveScope(_fzSlTok); } catch (eScEnd) { } }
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
                P['linkFail'] = 'Pixi ordered slot reused after native suffix';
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
            this._lmPixiTexFree(tx, src);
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
                    P['linkFail'] = 'unfinalized live suffix journal before sync';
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
            if ((P.slotHigh || 0) > sl.length) P.slotHigh = sl.length;
        },
        /* Roll back any partially queued or exposed cell-scene work on false/throw so Canvas2D fallback draws cleanly */
        _lmPixiAbortCellScene(P: LmPixiCellState) {
            if (!P) return;
            /* (#115 G01) a failed frame keeps no ordered gate hint */
            P.ordHint = false;
            /* (#252 L3D-I01: not a frame drawn 3D) */
            if (this._lm3dDrawnF) this._lm3dAbort();
            try { if (P.textPool && typeof this._lmPxRestart === 'function') this._lmPxRestart(P, P.textPool); } catch (e0) { }
            try {
                if (P.liveSuffixJournal) P.liveSuffixJournal.clear();
                if (P.liveSuffixQuarantine) P.liveSuffixQuarantine.clear();
                if (P.liveClipChecks) P.liveClipChecks.length = 0;
                P.liveClipCheckF = -1;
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
                if (P.layers.text) { P.layers.text.filters = null; (P.layers.text as LmPixiFilterAreaSlot).filterArea = null; }
                if (P.layers.bands) { P.layers.bands.filters = null; (P.layers.bands as LmPixiFilterAreaSlot).filterArea = null; }
            }
            this._lmPxOrdOn = false;
            this._lmPxOrd = false;
            this._lmPxSlots = false;
            this._lmPxFlip = false;
            this._lmTextBatchOn = false;
            this._lmTextBatchN = 0;
            /* (#222: no nick of this frame is printed on a ball) */
            this._lm3dText = 0;
            this._lm3dNickN = 0;
            P.textTo = null;
            P.textOwner = null;
            this._glJellyIdxCells = 0;
            if (this._lmOppBandsAt === this._glSkinFrame) this._lmOppBandsAt = 0;
            /* (#256 PERF256-R02: nor any cell of its pack) */
            this._lmGpuListDrop();
            this._lmJCandDrop();
        },
        /* renderFrame's cell scene with PixiJS: the bodies of the GPU cells (_webglRendered /
         * _webglZ set by the packers, so Cell.draw skips their bodies). false:
         * the whole frame goes to Canvas2D (flags reset; GLW.PIXI_TODO for a skin). */
        drawPixiCellScene(cellsArray) {
            var P = this._lmPixi as LmPixiCellState;
            /* (no cells: still a PixiJS frame, nothing packed, #74 C11) */
            if (!P || !P.cells || !this._lmPixiActive() || !cellsArray) return false;
            var _lmFzSc = window.clientProfiler && window.clientProfiler.freeze;
            /* #222 Legend 3D: the classic shaders first too (_lm3dPut); the packers write orientations
             * only in a frame the 3D variants can draw (_lm3dPrep; off: one read) */
            var S3 = P.lm3d;
            var _lmFzCe0 = 0;
            try { if (_lmFzSc && (_lmFzSc.diagnosticOnly || _lmFzSc.on) && _lmFzSc.enterScope) _lmFzCe0 = _lmFzSc.enterScope(47, 0); } catch (e) { }
            try {
                if (S3 && (S3.cellOn || S3.jellyOn)) this._lm3dPut(P);
                if (defaultmapsettings.graphics3d) this._lm3dPrep(P, !!(defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid'));
                else if (this._lm3dOnF) this._lm3dOnF = this._lm3dText = 0;
                var t0 = performance.now();
                /* what the stand-in contexts drew under the cells is complete (its labels are queued in
                 * the same label batch the cell pass uses) */
                if (P.fx) this._lmPixiFxClose();
            } finally { try { if (_lmFzCe0 && _lmFzSc && _lmFzSc.leaveScope) _lmFzSc.leaveScope(_lmFzCe0); } catch (e) { } }
            /* jelly bodies (P4): the jelly pack (_lmJellyPack), its meshes here */
            if (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid') {
                if (!P.jelly) return false;
                /* ordered mode (P7): the jelly bodies go with the labels in the cell order too */
                var ordJ = !!this._lmPxOrd;
                var jn = -1;
                var _lmFzJPk = 0;
                try { if (_lmFzSc && (_lmFzSc.diagnosticOnly || _lmFzSc.on) && _lmFzSc.enterScope) _lmFzJPk = _lmFzSc.enterScope(28, 0); } catch (e) { }
                try {
                    jn = this._lmJellyPack(cellsArray);
                    /* (#115 G01) ordered by the hint but no cell needed its slot: as without the hint */
                    if (ordJ && P.ordHintF === this._glSkinFrame && jn >= 0 && P['packSlot'] !== true && P['packOrd'] !== true) {
                        jn = this._lmPixiOrdHintMiss(cellsArray, true);
                        ordJ = !!this._lmPxOrd;
                    }
                    /* a cell only Canvas2D can draw (C3, _lmCellPack), or intrinsic body translucency: the frame as an ordered one */
                    if (jn < 0 && !ordJ && (P['packSlot'] === true || P['packOrd'] === true) && this._lmPixiOrdOk()) {
                        /* (_lmPixiCanScene's second try: the gate again with the ordered mode) */
                        this._lmPxOrd = true;
                        var _jGateOk = (this.glCanvas && this.overlayCtx || P['packSlot'] === true)
                            ? this.canUseWebGLScene(cellsArray)
                            : !this._lmPixiCan();
                        if (_jGateOk) {
                            ordJ = true;
                            jn = this._lmJellyPack(cellsArray);
                            /* (#115 G01) the next frame tries the ordered gate first */
                            if (jn >= 0) P.ordHint = true;
                        } else this._lmPxOrd = false;
                    }
                } finally {
                    try { if (_lmFzSc && _lmFzSc.leaveScope) _lmFzSc.leaveScope(_lmFzJPk); } catch (e) { }
                }
                if (jn < 0) return false;
                if (jn === 0 && !ordJ) return true;
                /* (#222: the nicks printed on the balls when the 3D fill draws this frame) */
                if (this._lm3dOnF) this._lm3dText = P.lm3d && P.lm3d.text ? this._lm3dOnF : 0;
                var _lmTxtReadyJ = this._lmPixiTextReady(), _lmTxtOkJ = true;
                if (_lmTxtReadyJ) {
                    var _lmFzJTxt = 0;
                    try { if (_lmFzSc && (_lmFzSc.diagnosticOnly || _lmFzSc.on) && _lmFzSc.enterScope) _lmFzJTxt = _lmFzSc.enterScope(29, 0); } catch (e) { }
                    try { _lmTxtOkJ = this.drawPixiTextPass(cellsArray, ordJ); }
                    finally { try { if (_lmFzSc && _lmFzSc.leaveScope) _lmFzSc.leaveScope(_lmFzJTxt); } catch (e) { } }
                }
                if (_lmTxtReadyJ && !_lmTxtOkJ) {
                    if (typeof this._lmPixiAbortCellScene === 'function') this._lmPixiAbortCellScene(P);
                    this._lmGlWhy = this.GLW.PIXI_TODO;
                    /* the index lists this pack changed were not uploaded: all of them again next time */
                    this._glJellyIdxCells = 0;
                    return false;
                }
                var _lmFzCeJ = 0;
                try { if (_lmFzSc && (_lmFzSc.diagnosticOnly || _lmFzSc.on) && _lmFzSc.enterScope) _lmFzCeJ = _lmFzSc.enterScope(47, 0); } catch (e) { }
                try {
                    if (this._lm3dOnF) this._lm3dFrame(P, true, ordJ, jn);
                    if (jn > 0) this._lmPixiJellySubmit(P, ordJ);
                    /* (#233: the cell shadows and glows by depth) */
                    if (!ordJ && jn > 0) this._lmPixiShadowPass(cellsArray, true);
                    this._lmPixiBands(cellsArray, true);
                    if (ordJ) this._lmPixiReplay(P);
                } finally { try { if (_lmFzCeJ && _lmFzSc && _lmFzSc.leaveScope) _lmFzSc.leaveScope(_lmFzCeJ); } catch (e) { } }
                try { if (window.clientProfiler) window.clientProfiler.recordWebGL(performance.now() - t0); } catch (e) { }
                return true;
            }
            /* a Classic frame after Jelly keeps no candidate of the last jelly count (#256 PERF256-R02) */
            this._lmJCandDrop();
            /* the instance buffer grows with the scene (#74 C7): a frame never goes to Canvas2D for
             * the number of its cells (Full Map has no culling). Each packed cell is one of
             * cellsArray, so its length is enough; the borrowed ordered-run arena follows. */
            if (cellsArray.length > P.cellMax) {
                var grown = Math.ceil(Math.max(cellsArray.length, P.cellMax * 2) / 1024) * 1024;
                var bigger = new Float32Array(grown * 10);
                P.cellBuf.data = bigger;
                P.cellData = bigger;
                P.cellMax = grown;
                var cellArenas = (P as { arenas?: Record<string, LmPixiTextArena> | null }).arenas;
                if (cellArenas && cellArenas['cells']) cellArenas['cells'].data = bigger;
            }
            /* skins only once the arrays are there (_lmPixiSkinsMake) */
            var n = -1;
            var _lmFzCPk = 0;
            try { if (_lmFzSc && (_lmFzSc.diagnosticOnly || _lmFzSc.on) && _lmFzSc.enterScope) _lmFzCPk = _lmFzSc.enterScope(28, 0); } catch (e) { }
            try {
                n = this._lmCellPack(cellsArray, P.cellData, P.cellMax, !this.glSkinArray);
                /* (#115 G01) ordered by the hint but no cell needed its slot: as without the hint */
                if (this._lmPxOrd && P.ordHintF === this._glSkinFrame && n >= 0 && P['packSlot'] !== true && P['packOrd'] !== true) {
                    n = this._lmPixiOrdHintMiss(cellsArray, false);
                }
                /* a cell whose skin or video only Canvas2D can draw (#74 PX-04a/B41 C3), or intrinsic body translucency:
                 * this frame again as an ordered one, keeping Canvas2D painter's order */
                if (n < 0 && !this._lmPxOrd && (P['packSlot'] === true || P['packOrd'] === true) && this._lmPixiOrdOk()) {
                    /* (_lmPixiCanScene's second try: the gate again with the ordered mode) */
                    this._lmPxOrd = true;
                    var _cGateOk = (this.glCanvas && this.overlayCtx || P['packSlot'] === true)
                        ? this.canUseWebGLScene(cellsArray)
                        : !this._lmPixiCan();
                    if (_cGateOk) {
                        n = this._lmCellPack(cellsArray, P.cellData, P.cellMax, !this.glSkinArray);
                        /* (#115 G01) the next frame tries the ordered gate first */
                        if (n >= 0) P.ordHint = true;
                    } else this._lmPxOrd = false;
                }
            } finally {
                try { if (_lmFzSc && _lmFzSc.leaveScope) _lmFzSc.leaveScope(_lmFzCPk); } catch (e) { }
            }
            if (n < 0) {
                if (this._lmPackNoSkin) this._lmGlWhy = this.GLW.PIXI_TODO;
                return false;
            }
            /* ordered mode (P7): the bodies go with the labels in the cell order (_lmPixiOrdPass); its
             * runs may draw the n instances packed now (_lmPxRunDraw's range check) */
            var ord = !!this._lmPxOrd;
            if (ord) this._lmPixiCellArena(P).live = n;
            if (n === 0 && !ord) return true;
            /* (#222: the nicks printed on the balls when the 3D bodies draw this frame) */
            if (this._lm3dOnF) this._lm3dText = P.lm3d && P.lm3d.text ? this._lm3dOnF : 0;
            /* the labels and marks of these cells (render-pixi-text.js); one it cannot draw: Canvas2D */
            var _lmTxtReadyC = this._lmPixiTextReady(), _lmTxtOkC = true;
            if (_lmTxtReadyC) {
                var _lmFzCTxt = 0;
                try { if (_lmFzSc && (_lmFzSc.diagnosticOnly || _lmFzSc.on) && _lmFzSc.enterScope) _lmFzCTxt = _lmFzSc.enterScope(29, 0); } catch (e) { }
                try { _lmTxtOkC = this.drawPixiTextPass(cellsArray, ord); }
                finally { try { if (_lmFzSc && _lmFzSc.leaveScope) _lmFzSc.leaveScope(_lmFzCTxt); } catch (e) { } }
            }
            if (_lmTxtReadyC && !_lmTxtOkC) {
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
            /* (u_glowShift: _lmPixiCellsBuild's uniform group, the C1 glow shift of _lmGlslCell) */
            this._lmPixiVirusGlowShift((u as LmPixiCellUniforms & { u_glowShift: Float32Array }).u_glowShift, s * (P.canvas.width / (this.canvasWidth || P.canvas.width)));
            P.cellU.update();
            var _lmFzCeC = 0;
            try { if (_lmFzSc && (_lmFzSc.diagnosticOnly || _lmFzSc.on) && _lmFzSc.enterScope) _lmFzCeC = _lmFzSc.enterScope(47, 0); } catch (e) { }
            try {
                if (this._lm3dOnF) this._lm3dFrame(P, false, ord, n);
                /* the skin arrays as the two samplers of both meshes (a placeholder while there is none) */
                var ss = this._lmSkinSrc, s0 = (ss && ss[0]) || P.skinNone, s1 = (ss && ss[1]) || s0;
                for (var k = 0; k < 2; k++) {
                    var res = (k ? P.cellsGlow : P.cells).shader.resources;
                    if (res['u_skinArray'] !== s0) res['u_skinArray'] = s0;
                    if (res['u_skinArray2'] !== s1) res['u_skinArray2'] = s1;
                }
                /* (the ordered runs draw from it too: _lmPixiOrdSeg) */
                if (n > 0) P.cellBuf.update(n * 40);
                if (!ord) {
                    P.cellGeom.instanceCount = n;
                    P.cells.visible = true;
                    /* (#233: the cell shadows and glows by depth; the virus pictures hold the glow when they draw) */
                    var picGlow = this._lmPixiShadowPass(cellsArray, false);
                    P.cellsGlow.visible = !!(U.virusGlowOn && U.virusGlowSize > 0) && !picGlow;
                }
                this._lmPixiBands(cellsArray, false);
                if (ord) this._lmPixiReplay(P);
            } finally { try { if (_lmFzCeC && _lmFzSc && _lmFzSc.leaveScope) _lmFzSc.leaveScope(_lmFzCeC); } catch (e) { } }
            try { if (window.clientProfiler) window.clientProfiler.recordWebGL(performance.now() - t0); } catch (e) { }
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
        _lmPixiStaticVirusBounds(cell: LmCell, cap: LmStaticVirusBodyCapture): { minEdgeDist: number; maxR: number } | null {
            if (!cap || cap.count !== 121 || cap.points.length !== 242 ||
                cap.x !== cell.x || cap.y !== cell.y || cap.size !== cell.size ||
                !Number.isFinite(cap.x) || !Number.isFinite(cap.y) ||
                !Number.isFinite(cap.size) || cap.size < 15 || cap.size > 253) {
                return null;
            }
            var p = cap.points;
            if (p[0] !== p[240] || p[1] !== p[241]) return null;
            var minEdgeDist = Infinity, maxR = 0, sign = 0, crossings = 0;
            for (var i = 0; i < 120; i++) {
                var ax = p[i * 2] - cap.x;
                var ay = p[i * 2 + 1] - cap.y;
                var bx = p[(i + 1) * 2] - cap.x;
                var by = p[(i + 1) * 2 + 1] - cap.y;
                var ar = Math.hypot(ax, ay);
                if (!Number.isFinite(ar) || ar < 12 || ar > 256) return null;
                maxR = Math.max(maxR, ar);
                var cross = ax * by - ay * bx;
                var norm = (ax * ax + ay * ay) * (bx * bx + by * by);
                if (!Number.isFinite(cross) || cross === 0 || !(cross * cross > 1e-10 * norm)) return null;
                var s = cross > 0 ? 1 : -1;
                if (!sign) sign = s;
                else if (sign !== s) return null;
                var dx = bx - ax, dy = by - ay;
                var len = Math.hypot(dx, dy);
                if (!(len > 0) || !Number.isFinite(len)) return null;
                var dist = Math.abs(cross) / len;
                if (!Number.isFinite(dist) || dist < 12) return null;
                minEdgeDist = Math.min(minEdgeDist, dist);
                if ((ay > 0) !== (by > 0)) {
                    var hit = ax - ay * (bx - ax) / (by - ay);
                    if (hit > 0) crossings++;
                }
            }
            if (crossings !== 1 || maxR < minEdgeDist) return null;
            return { minEdgeDist: minEdgeDist, maxR: maxR };
        },
        _lmPixiVirusSlotSafe(cell: LmCell): boolean {
            var P = this._lmPixi;
            var LM = window.legendmod;
            /* replay, Expanding Land and the 'The Dying Light' nick are no exclusion (#74 C5 B44):
             * see _lmPixiSuffixTarget */
            if (!P || !P.fxOk || !this._lmPxOrd || !this._lmPixiTextReady() ||
                !LM || !cell.isVirus || cell.removed) return false;
            if (!Number.isFinite(cell.x) || !Number.isFinite(cell.y) ||
                !Number.isFinite(cell.size) || cell.size < 12 || cell.size > 256) return false;
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            var ds = typeof defaultSettings !== 'undefined' ? defaultSettings : null;
            if (!ms || !ds) return false;
            if (ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid') {
                if (!cell.points || cell.points.length < 3 || cell._jellyFrameId !== this._jellyFrameId) return false;
            } else if (ms.virusSpikes) return false;
            var ox = +(ds.cellShadowOffsetX || 0);
            var oy = +(ds.cellShadowOffsetY || 0);
            var blur = +ds.virusGlowSize;
            var width = +ds.virusStrokeSize;
            if (!Number.isFinite(ox) || !Number.isFinite(oy) ||
                Math.abs(ox) > 32 || Math.abs(oy) > 32 ||
                !Number.isFinite(blur) || blur < 0 || blur > 40 ||
                !Number.isFinite(width) || width <= 0 || width > 40) return false;
            return true;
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
            return !!k && (k.kind === 'body' || k.kind === 'contour' || k.kind === 'virusFill' || (k.kind === 'jelly' && (!tx.cell.isVirus || !k.isContour)));
        },
        _lmPixiSuffixTarget(cell: LmCell, style: CanvasRenderingContext2D, allowShadow: boolean, allowJelly: boolean, mirror = false, allowSpecialHue = false): { tx: LmLiveSuffixTx; target: LmLiveTailTarget } | null {
            var P = this._lmPixi as LmPixiCellState | null | undefined, O = this._lmPxO, LM = window.legendmod;
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            if (!P || P['linkFail'] || !P.fxOk || !P.renderer || !P.canvas || !P.textPool || !O || !LM || !this._lmPixiActive()) return null;
            /* #74 C5 (B44): replay, Expanding Land and the 'The Dying Light' nick take this route too.
             * A replay colour filter is the slot context's filter (Cell.draw), refused below; the
             * Expanding Land deformation moves cell.x/y or translates the slot context while
             * Cell.draw runs, and every op takes both as it is recorded; the nick's commander
             * picture (lmDrawSpecialArrow, as RedArrow) puts a barrier before its raster ink. */
            if (cell.removed || !ms) return null;
            var fxList = P.fx as LmFxDrawLayer[] | null | undefined;
            var layer = fxList && fxList[3];
            if (!layer || !layer.c) return null;
            var f = this._glSkinFrame;
            if (cell._lmPxSlotF !== f || !P.slots) return null;
            var S = P.slots[cell._lmPxSlotK];
            if (!S || (S.ctx as unknown) !== style || !S.src || !S.sprite || !S.used || S.lastF !== f || S.paintF !== f) return null;
            if (S.suffixBarrierF === f) return null;
            if (style.globalCompositeOperation !== 'source-over') return null;
            var filter = style.filter;
            if (filter && filter !== 'none' && (!allowSpecialHue || !/^hue-rotate\((-?[0-9.]+)turn\)$/.test(filter))) return null;
            if (!Number.isFinite(style.globalAlpha) || !(style.globalAlpha > 0)) return null;
            if (!allowShadow && (style.shadowOffsetX || style.shadowOffsetY)) return null;
            var journal = P.liveSuffixJournal || (P.liveSuffixJournal = new Map<LmPixiRasterSlot, LmLiveSuffixTx>());
            var tx = journal.get(S);
            var frame = P.frameN || 0;
            if (tx && (tx.bailed || tx.cell !== cell || tx.frame !== frame)) return null;
            if (tx && tx.rasterBacked) {
                if (!mirror || !P.liveJellyRasterProbe || tx.rasterPainted !== tx.ops.length) return null;
            } else if (mirror) {
                return null;
            }
            var hasJellyOp = !!(tx && tx.ops.length > 0 && tx.ops[0].kind === 'jelly');
            if ((ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid') && !allowJelly && !hasJellyOp) return null;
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
        _lmPixiSpecialOrder(tx: LmLiveSuffixTx): number {
            var count = 0;
            for (var i = 0; i < tx.ops.length; i++) {
                if (tx.ops[i].kind === 'special') count++;
            }
            var order = count === 0 ? 2.70 : count === 1 ? 2.75 : -1;
            return order > tx.lastOrder ? order : -1;
        },
        _lmPixiSuffixRecord(tx: LmLiveSuffixTx, order: number, op: LmLiveSuffixOp): boolean {
            if (tx.bailed || !Number.isFinite(order) || order <= tx.lastOrder || tx.ops.length >= 12) return false;
            if (tx.rasterBacked && tx.rasterPainted !== tx.ops.length) return false;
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
            /* B39-C.1: an FX layer's pooled sprites and graphics stay children of its containers (an
             * earlier frame's draw) until drawn again or settled; a node of another owner is not
             * borrowed, known before a reservation sets its texture or visibility (as the insertion) */
            var parent = (node as LmPixiWorldNode & { parent?: unknown }).parent;
            if (parent != null && parent !== (pool as unknown)) return false;
            var activeN = pool._lmPxN || 0, ch = pool.children;
            for (var i = 0; i < activeN && i < ch.length; i++) if (ch[i] === node) return false;
            return true;
        },
        _lmPixiLiveMaskReserveAbort(t: LmLiveTailTarget, nodes: LmPixiWorldNode[], spriteBefore: number, graphicBefore: number, operationActiveN: number): void {
            var P = t.P, pool = t.pool, layer = t.layer;
            if (P['linkFail']) return;
            var active = pool._lmPxN || 0;
            var safe = active === operationActiveN;
            type Owned = LmPixiWorldNode & {
                parent?: LmLivePoolContainer | null;
                filters?: unknown[] | null;
                mask?: unknown;
            };
            var seen = new Set<LmPixiWorldNode>();
            for (var i = 0; i < nodes.length; i++) {
                var n = nodes[i];
                if (!n || seen.has(n)) continue;
                seen.add(n);
                var a = n as Owned;
                if (t.committed.includes(n) ||
                    !this._lmPixiLiveTailBorrowable(P, pool, n) ||
                    (a.parent != null && (a.parent as unknown) !== (pool as unknown)) ||
                    ((a.parent as unknown) === (pool as unknown)) !== pool.children.includes(n)) {
                    safe = false;
                    continue;
                }
                try { a.visible = false; if (a.visible) safe = false; } catch (e) { safe = false; }
                try { if ('mask' in a) a.mask = null; } catch (e) { safe = false; }
                try { if ('filters' in a) a.filters = null; } catch (e) { safe = false; }
                try {
                    var remMask = ((): unknown => a.mask)();
                    var remFilters = ((): unknown[] | null | undefined => a.filters)();
                    if (remMask != null || remFilters?.length) safe = false;
                } catch (e) { safe = false; }
            }
            if (!safe) {
                P['linkFail'] = 'B42 reserve rollback could not prove safe ownership';
                return;
            }
            layer.spriteN = spriteBefore;
            layer.virusGraphicN = graphicBefore;
        },
        _lmPixiLiveTailInsert(t: LmLiveTailTarget, nodes: LmPixiWorldNode[], configure: () => void): 'committed' | 'failed' {
            var pool = t.pool, ch = pool.children, activeN = pool._lmPxN ?? 0;
            if (t.P['linkFail'] || !nodes.length) return 'failed';
            if (!Number.isSafeInteger(activeN) || activeN < 0 || activeN > ch.length) {
                t.P['linkFail'] = 'B36 invalid active prefix length';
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
                t.P['linkFail'] = 'B36 invalid original active prefix';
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
                    t.P['linkFail'] = 'B36 inconsistent borrowed node parent';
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
                    // Hide every staged candidate before detaching masks/filters and removing from pool.
                    for (var n of nodes) try { n.visible = false; } catch (e) { /* verify below */ }
                    for (var n of nodes) {
                        var node = n as NodeState;
                        try { if ('mask' in node) node.mask = null; } catch (e) { /* verify below */ }
                        try { if ('filters' in node) node.filters = null; } catch (e) { /* verify below */ }
                    }
                    for (var n of nodes) {
                        var node = n as NodeState;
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
                    if (unsafe) t.P['linkFail'] = 'B36 live suffix rollback could not prove original prefix';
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
                        if (!P['linkFail']) this._lmPixiPolygonShadowRollback(P, shMark);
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
                        if (!P['linkFail']) this._lmPixiPolygonShadowRollback(P, shMark);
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
                if (!ok && !P['linkFail'] && t.pool._lmPxN === t.beforeN) layer.spriteN = before;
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
                if (!ok && !P['linkFail'] && t.pool._lmPxN === t.beforeN) layer.spriteN = before;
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
                    if (!shG.filterArea) shG.filterArea = new (window.PIXI as LmPixiApi).Rectangle(0, 0, 1, 1);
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
                            if (jelly.closed !== false) target.closePath();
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
                    if (!P['linkFail'] && t.pool._lmPxN === t.beforeN) layer.virusGraphicN = gBefore;
                    if (!P['linkFail']) this._lmPixiPolygonShadowRollback(P, shMark);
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
            if (op.kind === 'band' || op.kind === 'contour' || op.kind === 'ring' ||
                op.kind === 'virusFill' || op.kind === 'virusStroke') {
                var isBand = op.kind === 'band' || op.kind === 'virusFill';
                var rad0 = op.kind === 'ring' ? op.r - op.width * 0.5 : op.r;
                var planC = this._lmPixiPolygonShadowPlan(isBand ? 'fill' : 'stroke', spec, rad0, rad0, isBand ? 0 : op.width, px, dpr, dpr, 10, budget.polySlots, budget.polyPixels, budget.pixels);
                return { has: true, valid: !!planC, plan: planC };
            }
            return { has: true, valid: false, plan: null };
        },
        _lmPixiSuffixReplay(tx: LmLiveSuffixTx): void {
            if (tx.rasterBacked) throw new Error('B39C forbidden replay of mirrored suffix');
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
                    if (op.kind === 'contour' || op.kind === 'ring' || op.kind === 'virusStroke' ||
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
                    } else if (op.kind === 'virusFill' || op.kind === 'virusStroke') {
                        var vp = new Path2D();
                        vp.arc(op.x, op.y, op.r, 0, Math.PI * 2, false);
                        vp.closePath();
                        if (op.kind === 'virusFill') {
                            ctx.fillStyle = op.color;
                            ctx.fill(vp);
                        } else {
                            ctx.lineWidth = op.width;
                            ctx.strokeStyle = op.color;
                            ctx.stroke(vp);
                        }
                    } else if (op.kind === 'jelly') {
                        var jp = op.sourcePath;
                        if (!jp) {
                            jp = new Path2D();
                            var pts = op.pts, cnt = op.count;
                            jp.moveTo(pts[0], pts[1]);
                            for (var k = 1; k < cnt; k++) jp.lineTo(pts[k * 2], pts[k * 2 + 1]);
                            if (op.closed !== false) jp.closePath();
                        }
                        if (op.isContour) {
                            ctx.lineWidth = op.width;
                            ctx.strokeStyle = op.color;
                            ctx.stroke(jp);
                        } else {
                            ctx.fillStyle = op.color;
                            ctx.fill(jp);
                        }
                    } else if (op.kind === 'clippedSkin' || op.kind === 'clippedVideo') {
                        if (!op.clip || !this._lmPixiLiveClipSourceValid(op)) {
                            var P2 = this._lmPixi as LmPixiCellState | null | undefined;
                            if (P2) P2['linkFail'] = 'B41 clipped source changed before replay';
                            throw new Error('B41 clipped source changed before replay');
                        }
                        ctx.clip(op.clip.path);
                        ctx.drawImage(op.img as unknown as CanvasImageSource, op.x, op.y, op.w, op.h);
                    } else if (op.kind === 'special') {
                        if (!this._lmPixiLiveSpecialSourceValid(op)) {
                            var P3 = this._lmPixi as LmPixiCellState | null | undefined;
                            if (P3) P3['linkFail'] = 'B43 special source changed before replay';
                            throw new Error('B43 special source changed before replay');
                        }
                        ctx.drawImage(op.img as unknown as CanvasImageSource, op.x, op.y, op.w, op.h);
                    } else if (op.kind === 'body' || op.kind === 'skin' ||
                        op.kind === 'badge' || op.kind === 'indicator' ||
                        op.kind === 'nick' || op.kind === 'mass' ||
                        op.kind === 'merge' || op.kind === 'chat') {
                        if (!this._lmPixiLiveSourceValid(op)) {
                            var P = this._lmPixi as LmPixiCellState | null | undefined;
                            if (P) P['linkFail'] = 'live suffix raster source mutated before replay';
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
                if (!P['linkFail']) P['linkFail'] = 'B38 live suffix barrier owner mismatch';
                return;
            }
            if (tx.bailed) return;
            tx.bailed = true;
            if (tx.rasterBacked) return;
            if (!tx.ops.length) return;
            try {
                this._lmPixiSuffixReplay(tx);
            } catch (replayErr) {
                // A replay can fail after painting earlier operations. Retrying
                // would blend them twice. Existing B36 pre-render guards retire
                // this incomplete stage; leave the journal sealed until finish.
                if (!P['linkFail']) P['linkFail'] = 'B38 live suffix barrier replay failed';
            }
        },
        _lmPixiSuffixCommitOp(t: LmLiveTailTarget, op: LmLiveSuffixOp, mirror = false): boolean {
            var budget = t.budget;
            var opOk = false;
            if (op.kind === 'body') {
                var bSh = this._lmPixiPlanOpShadow(op, op.state.a, t.dpr, budget);
                opOk = bSh.valid && this._lmPixiLiveBodyCommit(t, op, bSh.plan);
            } else if (op.kind === 'band' || op.kind === 'contour' || op.kind === 'ring' ||
                op.kind === 'virusFill' || op.kind === 'virusStroke') {
                var cSh = this._lmPixiPlanOpShadow(op, op.state.a, t.dpr, budget);
                var rad = op.kind === 'ring' ? op.r - op.width * 0.5 : op.r;
                var fill = op.kind === 'band' || op.kind === 'virusFill';
                opOk = cSh.valid && this._lmPixiLiveCircleCommit(t, op.x, op.y, rad, op.width, op.rgba, op.state, fill, cSh.plan);
            } else if (op.kind === 'jelly') {
                var jSh = this._lmPixiPlanOpShadow(op, op.state.a, t.dpr, budget);
                opOk = jSh.valid && this._lmPixiLiveCircleCommit(t, 0, 0, 0, op.width, op.rgba, op.state, !op.isContour, jSh.plan, op);
            } else if (op.kind === 'jellySkin') {
                opOk = mirror && this._lmPixiLiveJellySkinCommit(t, op);
            } else if (op.kind === 'special') {
                opOk = mirror && this._lmPixiLiveSpecialCommit(t, op);
            } else if (op.kind === 'clippedSkin' || op.kind === 'clippedVideo') {
                opOk = !mirror && this._lmPixiLiveClipCommit(t, op);
            } else if (op.kind === 'skin' || op.kind === 'badge' ||
                op.kind === 'indicator' || op.kind === 'nick' ||
                op.kind === 'mass' || op.kind === 'merge' ||
                op.kind === 'chat') {
                opOk = this._lmPixiLivePictureCommit(t, op);
            }
            return opOk;
        },
        _lmPixiMirrorOwned(P: LmPixiCellState, S: LmPixiRasterSlot, tx: LmLiveSuffixTx, f: number): boolean {
            return this._lmPixi === P && this._glSkinFrame === f &&
                tx.S === S && tx.frame === (P.frameN || 0) &&
                tx.cell._lmPxSlotF === f &&
                P.slots?.[tx.cell._lmPxSlotK] === S &&
                P.liveSuffixJournal?.get(S) === tx &&
                S.used === true && S.lastF === f && S.paintF === f &&
                !!S.ctx && !!S.src && !!S.sprite &&
                S.bodyAcquireF === tx.frame;
        },
        _lmPixiMirrorReady(P: LmPixiCellState, S: LmPixiRasterSlot, tx: LmLiveSuffixTx, f: number, expectedVisible = true): boolean {
            if (!this._lmPixiMirrorOwned(P, S, tx, f) ||
                P['linkFail'] || !P.liveJellyRasterProbe || !P.liveJellyNativeProbe ||
                tx.bailed || !tx.rasterBacked || !tx.rasterBodyPainted ||
                tx.rasterPainted !== tx.ops.length ||
                S.suffixBarrierF === f || S.nativeBodyF === tx.frame ||
                S.sprite!.visible !== expectedVisible ||
                tx.ops.length < 2 || tx.ops.length > 8) return false;
            var body = tx.ops[0], skin = tx.ops[1];
            if (body.kind !== 'jelly' || skin.kind !== 'jellySkin' || skin.body !== body) return false;
            var previous = -1, specialSeen = 0, firstSpecial = '';
            for (var op of tx.ops) {
                var rank: number;
                switch (op.kind) {
                    case 'jelly': rank = 0; break;
                    case 'jellySkin': rank = 1; break;
                    case 'special':
                        if (!op.specialName || specialSeen >= 2 || (specialSeen === 1 && op.specialName === firstSpecial)) return false;
                        if (specialSeen === 0) { firstSpecial = op.specialName; rank = 2; } else { rank = 3; }
                        specialSeen++;
                        break;
                    case 'ring': rank = 4; break;
                    case 'nick': rank = 5; break;
                    case 'mass': rank = 6; break;
                    case 'chat': rank = 7; break;
                    default: return false;
                }
                if (rank <= previous) return false;
                previous = rank;
                if (op.kind === 'jellySkin') {
                    var app = window.application;
                    if (!app || typeof app._lmIsFinishedGameSkin !== 'function' ||
                        !app._lmIsFinishedGameSkin(op.picture.img) ||
                        !this._lmPixiLiveSourceValid(op.picture)) return false;
                } else if (op.kind === 'special') {
                    if (!this._lmPixiLiveSpecialSourceValid(op)) return false;
                } else if (op.kind === 'nick' || op.kind === 'mass' || op.kind === 'chat') {
                    if (!this._lmPixiLiveSourceValid(op)) return false;
                }
            }
            return true;
        },
        _lmPixiMirrorPrefixIntact(t: LmLiveTailTarget, original: readonly LmPixiWorldNode[], slot: LmPixiWorldNode): boolean {
            var i = original.indexOf(slot);
            if (i < 0) return false;
            var expected = original.slice(0, i + 1).concat(t.committed, original.slice(i + 1));
            var pool = t.pool;
            return new Set(expected).size === expected.length &&
                (pool._lmPxN ?? 0) === expected.length &&
                expected.every((n, k) => pool.children[k] === n && (n as LmPixiWorldNode & { parent?: unknown }).parent === pool);
        },
        _lmPixiMirrorRollback(t: LmLiveTailTarget): void {
            var P = t.P, pool = t.pool;
            type MaskNode = LmPixiWorldNode & { parent?: unknown; mask?: unknown; filters?: unknown[] | null };
            var unsafe = false;
            var bad = (n: LmPixiWorldNode): void => {
                unsafe = true;
                (P.liveSuffixQuarantine || (P.liveSuffixQuarantine = new Set<LmPixiWorldNode>())).add(n);
            };
            for (var n of t.committed) {
                try { n.visible = false; if (n.visible) bad(n); }
                catch (e) { bad(n); }
            }
            for (var n of t.committed) {
                var node = n as MaskNode;
                try {
                    if ('mask' in node) node.mask = null;
                    if (node.mask != null) bad(n);
                } catch (e) { bad(n); }
            }
            for (var n of t.committed) {
                var node = n as MaskNode;
                try {
                    if ('filters' in node) node.filters = null;
                    var filtersLeft = ((): unknown[] | null | undefined => node.filters)();
                    if (filtersLeft?.length || node.visible ||
                        node.parent !== pool || !pool.children.includes(node))
                        bad(n);
                } catch (e) { bad(n); }
            }
            if (unsafe && !P['linkFail']) P['linkFail'] = 'B39D native rollback unsafe';
        },
        _lmPixiMirrorFinish(P: LmPixiCellState, S: LmPixiRasterSlot, tx: LmLiveSuffixTx, f: number): void {
            var t: LmLiveTailTarget | null = null;
            var published = false;
            var attempted = false;
            var originalPrefix: LmPixiWorldNode[] | null = null;
            var slotSprite = S.sprite;
            try {
                if (!this._lmPixiMirrorOwned(P, S, tx, f) || !slotSprite || slotSprite.visible !== true || S.nativeBodyF === tx.frame) {
                    if (!P['linkFail']) P['linkFail'] = 'B39D original raster ownership lost';
                    return;
                }
                if (!this._lmPixiMirrorReady(P, S, tx, f)) return;
                var fxList = P.fx as LmFxDrawLayer[] | null | undefined;
                var layer = fxList && fxList[3], budget = this._lmPixiFrameEffectBudget();
                var pool = P.textPool as unknown as LmLivePoolContainer | null;
                if (!layer || !budget || !pool || !P.canvas) return;
                var W = P.canvas.width, H = P.canvas.height;
                var cw = this.canvasWidth || W, ch = this.canvasHeight || H;
                if (![W, H, cw, ch].every(v => Number.isFinite(v) && v > 0)) return;
                var count = pool._lmPxN ?? 0;
                if (!Number.isSafeInteger(count) || count < 0 || count > pool.children.length ||
                    pool.children.indexOf(slotSprite) < 0 || pool.children.indexOf(slotSprite) >= count) {
                    if (!P['linkFail']) P['linkFail'] = 'B39D invalid original prefix';
                    return;
                }
                originalPrefix = pool.children.slice(0, count);
                if (new Set(originalPrefix).size !== count ||
                    originalPrefix.some(n => (n as LmPixiWorldNode & { parent?: unknown }).parent !== pool)) {
                    if (!P['linkFail']) P['linkFail'] = 'B39D inconsistent original prefix';
                    return;
                }
                t = {
                    P, S, layer, pool, budget, frame: tx.frame, W, H, dpr: W / cw,
                    px: (this._lmPxO && this._lmPxO.px) || 1,
                    anchor: slotSprite, beforeN: count, committed: []
                };
                attempted = true;
                /* (_lmPxRestart of this pool before the finish ends clears it: no rollback writes then) */
                P.mirrorPool = pool;
                var ops = tx.ops.slice();
                for (var op of ops) {
                    if (!this._lmPixiMirrorReady(P, S, tx, f) ||
                        tx.ops.length !== ops.length ||
                        tx.ops.some((o, i) => o !== ops[i])) return;
                    if (!this._lmPixiSuffixCommitOp(t, op, true) || P['linkFail']) return;
                }
                if (!this._lmPixiMirrorReady(P, S, tx, f) ||
                    tx.ops.length !== ops.length ||
                    tx.ops.some((o, i) => o !== ops[i]) ||
                    S.sprite !== slotSprite) return;
                if (!t.committed.length || !this._lmPixiMirrorPrefixIntact(t, originalPrefix, slotSprite)) {
                    if (!P['linkFail']) P['linkFail'] = 'B39E inconsistent complete native prefix';
                    return;
                }
                slotSprite.visible = false;
                if (!this._lmPixiMirrorReady(P, S, tx, f, false) ||
                    S.sprite !== slotSprite ||
                    tx.ops.length !== ops.length ||
                    tx.ops.some((o, i) => o !== ops[i]) ||
                    !this._lmPixiMirrorPrefixIntact(t, originalPrefix, slotSprite)) {
                    throw Error('B39E post-hide admission lost');
                }
                S.nativeBodyF = tx.frame;
                published = true;
            } catch (e) {
                if (!P['linkFail']) P['linkFail'] = 'B39D mirror finalization exception';
            } finally {
                if (!published) {
                    if (P.liveClipCheckF === (P.frameN || 0) && P.liveClipChecks) {
                        P.liveClipChecks = P.liveClipChecks.filter(chk => !tx.ops.includes(chk));
                    }
                    tx.bailed = true;
                    if (t && attempted) {
                        if (this._lmPixi === P && this._glSkinFrame === f &&
                            tx.frame === (P.frameN || 0) && P.textPool === (t.pool as unknown) && P.mirrorPool === (t.pool as unknown)) {
                            try {
                                this._lmPixiMirrorRollback(t);
                                if (!originalPrefix || !this._lmPixiMirrorPrefixIntact(t, originalPrefix, slotSprite!)) {
                                    if (!P['linkFail']) P['linkFail'] = 'B39E rollback prefix invalid';
                                }
                            } catch (e) {
                                if (!P['linkFail']) P['linkFail'] = 'B39E rollback exception';
                            }
                        } else if (!P['linkFail']) {
                            P['linkFail'] = 'B39E stale native rollback';
                        }
                    }
                    if (this._lmPixiMirrorOwned(P, S, tx, f) && slotSprite && S.sprite === slotSprite) {
                        try {
                            if (!slotSprite.visible) slotSprite.visible = true;
                            if (!slotSprite.visible) throw Error('restore failed');
                            if (S.nativeBodyF === tx.frame) S.nativeBodyF = -1;
                        } catch (e) {
                            if (!P['linkFail']) P['linkFail'] = 'B39D original raster restore failed';
                        }
                    } else if (!P['linkFail']) {
                        P['linkFail'] = 'B39D stale mirror rollback';
                    }
                }
                if (attempted && P.mirrorPool === (t && (t.pool as unknown))) P.mirrorPool = null;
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
                if (tx.rasterBacked) {
                    this._lmPixiMirrorFinish(P, S, tx, f);
                    return;
                }
                if (tx.bailed || !tx.ops.length) return;
                if (P['linkFail']) {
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
                if (cell.isVirus && this._lmPixiSuffixHasBody(tx)) {
                    var vf = tx.ops[0], vs = tx.ops[1];
                    var pair = !!vf && !!vs && (
                        (vf.kind === 'virusFill' && vs.kind === 'virusStroke') ||
                        (vf.kind === 'jelly' && !vf.isContour && vs.kind === 'jelly' && vs.isContour &&
                            vf.staticVirusBody === true && vf.closed === true && !!vf.sourcePath &&
                            vs.staticVirusBody === true && vs.closed === true &&
                            vf.sourcePath === vs.sourcePath && vf.pts === vs.pts && vf.count === vs.count) ||
                        (vf.kind === 'jelly' && !vf.isContour && !vf.staticVirusBody &&
                            vs.kind === 'jelly' && vs.isContour && !vs.staticVirusBody &&
                            vf.pts === vs.pts && vf.count === vs.count) ||
                        (vf.kind === 'virusFill' &&
                            vs.kind === 'jelly' && vs.isContour && vs.closed === false && !!vs.sourcePath) ||
                        (vf.kind === 'jelly' && !vf.isContour && vf.staticVirusBody === true &&
                            vf.closed === true && !!vf.sourcePath &&
                            vs.kind === 'jelly' && vs.isContour && vs.closed === false && !!vs.sourcePath)
                    );
                    if (!pair) {
                        tx.bailed = true;
                        this._lmPixiSuffixReplay(tx);
                        return;
                    }
                }
                var ok = true;
                try {
                    for (var i = 0; i < tx.ops.length; i++) {
                        var op = tx.ops[i];
                        if (!this._lmPixiSuffixCommitOp(t, op, false) || P['linkFail']) { ok = false; break; }
                    }
                } catch (nativeErr) {
                    ok = false;
                    P['linkFail'] = 'B36 unexpected live suffix native commit failure';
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
                            try { S.sprite!.visible = true; } catch (re) { P['linkFail'] = 'placeholder restore failed'; }
                        }
                    }
                }
                if (!ok) {
                    for (var c = 0; c < t.committed.length; c++) {
                        try {
                            t.committed[c].visible = false;
                            if (t.committed[c].visible) P['linkFail'] = 'live suffix failed node remained visible';
                        } catch (hc) {
                            P['linkFail'] = 'live suffix hide failed';
                        }
                    }
                    for (var c2 = 0; c2 < t.committed.length; c2++) {
                        var cnode = t.committed[c2] as LmPixiWorldNode & { mask?: LmFxGraphic | null; filters?: unknown[] | null };
                        try {
                            if ('mask' in cnode) cnode.mask = null;
                            if (cnode.mask != null) P['linkFail'] = 'B41 committed mask remained attached';
                        } catch (mc) {
                            P['linkFail'] = 'B41 committed mask cleanup failed';
                        }
                    }
                    if (P.liveClipCheckF === (P.frameN || 0) && P.liveClipChecks) {
                        /* the ops as filter's this: a closure over tx made every call (one per painted cell) allocate a context */
                        P.liveClipChecks = P.liveClipChecks.filter(function (this: LmLiveSuffixOp[], chk) { return !this.includes(chk); }, tx.ops);
                    }
                    tx.bailed = true;
                    this._lmPixiSuffixReplay(tx);
                }
            } catch (replayErr) {
                // A failed replay may have painted a partial raster. Never retry
                // it in this frame or submit the incomplete GPU stage.
                tx.bailed = true;
                P['linkFail'] = 'B36 live suffix finalization/replay failed';
            } finally {
                if (journal.get(S) === tx) journal.delete(S);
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
        _lmPixiJellyRasterProbeEnabled(): boolean {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            return !!(P && P.liveJellyRasterProbe === true && !P['linkFail']);
        },
        _lmPixiConfirmJellyRasterBody(cell: LmCell, style: CanvasRenderingContext2D): void {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            if (!P || !P.slots || !P.liveSuffixJournal) return;
            var f = this._glSkinFrame;
            if (cell._lmPxSlotF !== f) return;
            var S = P.slots[cell._lmPxSlotK];
            if (!S || !S.used || S.lastF !== f || S.paintF !== f ||
                S.suffixBarrierF === f || (S.ctx as unknown) !== style ||
                S.bodyAcquireF !== (P.frameN || 0) ||
                S.nativeBodyF === (P.frameN || 0)) return;
            var tx = P.liveSuffixJournal.get(S);
            if (!tx || tx.S !== S || tx.cell !== cell ||
                tx.frame !== (P.frameN || 0) ||
                !tx.rasterBacked || tx.bailed || tx.rasterPainted !== 0 ||
                tx.ops.length !== 1 || tx.ops[0].kind !== 'jelly') return;
            tx.rasterBodyPainted = true;
            tx.rasterPainted = 1;
        },
        _lmPixiRasterTx(cell: LmCell): LmLiveSuffixTx | null {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            if (!P || !P.slots || !P.liveSuffixJournal) return null;
            var f = this._glSkinFrame;
            if (cell._lmPxSlotF !== f) return null;
            var S = P.slots[cell._lmPxSlotK];
            if (!S) return null;
            var tx = P.liveSuffixJournal.get(S);
            if (!tx || !tx.rasterBacked) return null;
            if (tx.cell !== cell || tx.S !== S || tx.frame !== (P.frameN || 0)) {
                if (!P['linkFail']) P['linkFail'] = 'B39C raster journal owner mismatch';
                return null;
            }
            return tx;
        },
        _lmPixiRasterTicket(cell: LmCell, style: CanvasRenderingContext2D, tx: LmLiveSuffixTx): LmLiveRasterTicket | null {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            var S = tx.S, f = this._glSkinFrame;
            var ordinal = tx.ops.length - 1;
            if (!P || P['linkFail'] || !P.liveJellyRasterProbe ||
                !P.slots || !P.liveSuffixJournal ||
                cell._lmPxSlotF !== f || P.slots[cell._lmPxSlotK] !== S ||
                P.liveSuffixJournal.get(S) !== tx ||
                tx.cell !== cell || tx.frame !== (P.frameN || 0) ||
                !tx.rasterBacked || tx.bailed ||
                !S.used || S.lastF !== f || S.paintF !== f ||
                S.suffixBarrierF === f || (S.ctx as unknown) !== style ||
                S.bodyAcquireF !== tx.frame || S.nativeBodyF === tx.frame ||
                ordinal < 0 || tx.rasterPainted !== ordinal) return null;
            var op = tx.ops[ordinal];
            if (!op) return null;
            return { P, tx, S, style, slotFrame: f, ordinal, op };
        },
        _lmPixiRasterSameMatrix(style: CanvasRenderingContext2D, state: LmLiveSuffixState): boolean {
            var m = style.getTransform();
            return m.a === state.a && m.b === state.b && m.c === state.c &&
                m.d === state.d && m.e === state.e && m.f === state.f;
        },
        _lmPixiRasterConfirm(ticket: LmLiveRasterTicket, painted: boolean): boolean {
            var { P, tx, S, style, slotFrame, ordinal, op } = ticket;
            var cell = tx.cell;
            if (this._lmPixi !== P ||
                this._glSkinFrame !== slotFrame ||
                tx.frame !== (P.frameN || 0) ||
                !P.slots || cell._lmPxSlotF !== slotFrame ||
                P.slots[cell._lmPxSlotK] !== S ||
                P.liveSuffixJournal?.get(S) !== tx) {
                tx.bailed = true;
                if (!P['linkFail']) P['linkFail'] = 'B39C stale raster confirmation';
                return false;
            }
            if (tx.bailed) return false;
            var sourceOK = true;
            try {
                if (op.kind === 'jellySkin')
                    sourceOK = this._lmPixiLiveSourceValid(op.picture);
                else if (op.kind === 'special')
                    sourceOK = this._lmPixiLiveSpecialSourceValid(op);
                else if (op.kind === 'body' || op.kind === 'skin' ||
                    op.kind === 'badge' || op.kind === 'indicator' ||
                    op.kind === 'nick' || op.kind === 'mass' ||
                    op.kind === 'merge' || op.kind === 'chat')
                    sourceOK = this._lmPixiLiveSourceValid(op);
                if (!painted || P['linkFail'] || !P.liveJellyRasterProbe ||
                    tx.rasterPainted !== ordinal ||
                    tx.ops.length !== ordinal + 1 ||
                    tx.ops[ordinal] !== op ||
                    !S.used || S.lastF !== slotFrame || S.paintF !== slotFrame ||
                    S.suffixBarrierF === slotFrame || (S.ctx as unknown) !== style ||
                    S.bodyAcquireF !== tx.frame || S.nativeBodyF === tx.frame ||
                    !sourceOK ||
                    !this._lmPixiRasterSameMatrix(style, op.state)) {
                    this._lmPixiSuffixBarrier(cell);
                    return false;
                }
            } catch (e) {
                this._lmPixiSuffixBarrier(cell);
                return false;
            }
            tx.rasterPainted = ordinal + 1;
            return true;
        },
        _lmPixiSuffixJellySkinRaster(cell: LmCell, style: CanvasRenderingContext2D, img: LmFxPicture,
            x: number, y: number, w: number, h: number, width: number, color: string): LmLiveRasterTicket | null {
            var ticket: LmLiveRasterTicket | null = null;
            try {
                if (cell.removed || cell.isVirus || cell.isEjected ||
                    !img || img._failed || img.readyState !== undefined ||
                    typeof HTMLCanvasElement !== 'function' ||
                    !(img instanceof HTMLCanvasElement) ||
                    img._lmDrawn == null || !Number.isFinite(img._lmDrawn) ||
                    !(img.width > 0 && img.height > 0) ||
                    img.width > 1024 || img.height > 1024 ||
                    !this._lmMkClean(img) ||
                    ![x, y, w, h, width].every(Number.isFinite) ||
                    !(w > 0 && h > 0 && width > 0 && width <= 40) ||
                    style.lineCap !== 'butt' || style.lineJoin !== 'miter' ||
                    style.miterLimit !== 10 || style.getLineDash().length ||
                    !style.imageSmoothingEnabled ||
                    style.imageSmoothingQuality !== 'low') return null;
                var res = this._lmPixiSuffixTarget(cell, style, false, true, true);
                if (!res || !res.tx.rasterBacked || !res.tx.rasterBodyPainted ||
                    res.tx.rasterPainted !== 1 || res.tx.ops.length !== 1) return null;
                var body = res.tx.ops[0];
                if (body.kind !== 'jelly') return null;
                var st = this._lmPixiSuffixState(style);
                if (!this._lmPixiRasterSameMatrix(style, body.state)) return null;
                var rgba = this._lmPixiRgba(color);
                var shadow = this._lmPixiRgba(st.shadowColor);
                if (!rgba || !shadow || shadow[3] > 0 &&
                    (st.shadowBlur !== 0 || st.shadowOffsetX !== 0 || st.shadowOffsetY !== 0)) return null;
                if (!(st.globalAlpha > 0 && st.globalAlpha <= 1) ||
                    !Number.isFinite(st.globalAlpha) ||
                    width * st.a < 1 || body.maxR + 5 * width > 256) return null;
                var pos = this._lmPixiLiveRectPlacement(res.target.P, res.target.S, st, x, y, w, h);
                if (!pos || pos.w * pos.dpr > 1024 || pos.h * pos.dpr > 1024) return null;
                var pic: LmLiveSuffixPicture = {
                    kind: 'skin', img, x, y, w, h,
                    sourceW: img.width, sourceH: img.height,
                    revision: img._lmDrawn,
                    sourceURL: img.currentSrc || img.src || '', state: st
                };
                if (!this._lmPixiLiveSourceValid(pic)) return null;
                var pinnedNow = this._lmPixiPinRaster(img);
                var recorded = false;
                try {
                    var op: LmLiveSuffixJellySkin = {
                        kind: 'jellySkin', state: st, body, picture: pic, width, rgba, color
                    };
                    recorded = this._lmPixiSuffixRecord(res.tx, 2, op);
                    if (!recorded) return null;
                    ticket = this._lmPixiRasterTicket(cell, style, res.tx);
                    return ticket;
                } finally {
                    if (!recorded && pinnedNow) this._lmPixiUnpinRaster(img);
                }
            } catch (e) {
                return null;
            } finally {
                if (!ticket) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiLiveJellySkinCommit(t: LmLiveTailTarget, op: LmLiveSuffixJellySkin): boolean {
            var { P, S, layer, budget } = t, st = op.state, body = op.body;
            if (P['linkFail'] || !P.liveJellyNativeProbe ||
                !P.liveJellyRasterProbe || !this._lmPixiLiveSourceValid(op.picture)) return false;
            var pos = this._lmPixiLiveRectPlacement(P, S, st,
                op.picture.x, op.picture.y, op.picture.w, op.picture.h);
            if (!pos || body.count < 3 || body.count > 128 ||
                body.pts.length !== body.count * 2 ||
                !(op.width > 0 && op.width <= 40)) return false;
            var shadow = this._lmPixiRgba(st.shadowColor);
            if (!shadow || shadow[3] > 0 &&
                (st.shadowBlur || st.shadowOffsetX || st.shadowOffsetY)) return false;
            var dpr = pos.dpr, sc = st.a / dpr;
            var left = (st.e + (S.ox || 0)) / dpr, top = (st.f + (S.oy || 0)) / dpr;
            var cssWidth = op.width * sc;
            var css = new Float64Array(body.count * 2);
            var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (var i = 0; i < body.count; i++) {
                var x = left + body.pts[2 * i] * sc;
                var y = top + body.pts[2 * i + 1] * sc;
                if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
                css[2 * i] = x; css[2 * i + 1] = y;
                minX = Math.min(minX, x); minY = Math.min(minY, y);
                maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
            }
            var pad = cssWidth * 5 + 2;
            var aw = Math.ceil((maxX - minX + 2 * pad) * dpr);
            var ah = Math.ceil((maxY - minY + 2 * pad) * dpr);
            var mw = Math.ceil((maxX - minX + 4) * dpr);
            var mh = Math.ceil((maxY - minY + 4) * dpr);
            var sw = Math.ceil(pos.w * dpr), sh = Math.ceil(pos.h * dpr);
            var cost = 2 * mw * mh + sw * sh + 2 * aw * ah;
            if (![aw, ah, mw, mh, sw, sh].every(v => Number.isSafeInteger(v) && v > 0) ||
                !Number.isSafeInteger(cost) || cost <= 0 ||
                !this._lmPixiLiveBudgetFits(budget, 4, cost)) return false;
            var g0 = layer.virusGraphicN || 0, s0 = layer.spriteN;
            if (g0 + 3 > 64) return false;
            for (var i2 = 0; i2 < 3; i2++) {
                if (!this._lmPixiLiveTailBorrowable(P, t.pool, layer.virusGraphics?.[g0 + i2] as unknown as LmPixiWorldNode)) return false;
            }
            if (!this._lmPixiLiveTailBorrowable(P, t.pool, layer.sprites[s0] as unknown as LmPixiWorldNode)) return false;
            var m1: LmFxGraphic | null = null, m2: LmFxGraphic | null = null;
            var outline: LmFxGraphic | null = null, sp: LmFxSprite | null = null;
            try {
                m1 = this._lmPixiRemovedGraphic(layer, false);
                m2 = this._lmPixiRemovedGraphic(layer, false);
                outline = this._lmPixiRemovedGraphic(layer, true);
                sp = this._lmPixiRemovedReserve(layer, op.picture.img);
                if (!m1 || !m2 || !outline || !sp ||
                    !outline._lmVirusAlpha || !outline._lmVirusFilters ||
                    !outline.filterArea || m1 === m2 || m1 === outline || m2 === outline) return false;
                var mask1 = m1, mask2 = m2, g = outline, sprite = sp;
                var nodes: LmPixiWorldNode[] = [
                    mask1 as unknown as LmPixiWorldNode,
                    sprite as unknown as LmPixiWorldNode,
                    mask2 as unknown as LmPixiWorldNode,
                    g as unknown as LmPixiWorldNode
                ];
                var rgb = (Math.round(op.rgba[0] * 255) << 16) |
                    (Math.round(op.rgba[1] * 255) << 8) | Math.round(op.rgba[2] * 255);
                var a = op.rgba[3] * st.globalAlpha;
                if (!Number.isFinite(a) || a < 0 || a > 1) return false;
                var build = (target: LmFxGraphic): void => {
                    target.clear(); target.moveTo(css[0], css[1]);
                    for (var k = 1; k < body.count; k++) target.lineTo(css[2 * k], css[2 * k + 1]);
                    target.closePath();
                };
                /* the outline's mask too: a graphic still masked next frame is not borrowed again
                 * (_lmPixiLiveTailInsert), so its cell would fall back to the raster from then on */
                (layer.removedMasked || (layer.removedMasked = [])).push(sprite, g);
                (layer.removedFiltered || (layer.removedFiltered = [])).push(g);
                var result = this._lmPixiLiveTailInsert(t, nodes, () => {
                    build(mask1); mask1.fill({ color: 0xffffff, alpha: 1 });
                    build(mask2); mask2.fill({ color: 0xffffff, alpha: 1 });
                    sprite.x = pos!.x; sprite.y = pos!.y;
                    sprite.width = pos!.w; sprite.height = pos!.h;
                    sprite.alpha = st.globalAlpha; sprite.filters = null;
                    sprite.mask = mask1;
                    build(g);
                    var area = g.filterArea!;
                    area.x = Math.floor(minX - pad); area.y = Math.floor(minY - pad);
                    area.width = Math.max(1, Math.ceil(maxX + pad) - area.x);
                    area.height = Math.max(1, Math.ceil(maxY + pad) - area.y);
                    g._lmVirusAlpha!.alpha = a;
                    g.filters = g._lmVirusFilters!;
                    g.stroke({
                        color: rgb, alpha: 1, width: cssWidth, alignment: 0.5,
                        join: 'miter', cap: 'butt', miterLimit: 10
                    });
                    g.mask = mask2;
                });
                if (result !== 'committed') return false;
                budget.n += 4; budget.pixels += cost;
                return true;
            } catch (e) {
                if (!P['linkFail']) P['linkFail'] = 'B39C jelly skin native exception';
                return false;
            }
        },
        _lmPixiRasterObserve(cell: LmCell, style: CanvasRenderingContext2D, tx: LmLiveSuffixTx,
            capture: () => boolean, paint: () => void): boolean {
            var ticket: LmLiveRasterTicket | null = null;
            try {
                if (!tx.bailed && tx.rasterPainted === tx.ops.length && capture())
                    ticket = this._lmPixiRasterTicket(cell, style, tx);
            } catch (e) { }
            if (!ticket) this._lmPixiSuffixBarrier(cell);
            var painted = false;
            try {
                paint();
                painted = true;
                return true;
            } finally {
                if (ticket) this._lmPixiRasterConfirm(ticket, painted);
                else if (!painted) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixPaintRing(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, ring: LmMbRing): boolean {
            var tx = this._lmPixiJellyRasterProbeEnabled() ? this._lmPixiRasterTx(cell) : null;
            if (!tx) return this._lmPixiSuffixRing(cell, style, x, y, r, ring);
            return this._lmPixiRasterObserve(cell, style, tx,
                () => this._lmPixiSuffixRing(cell, style, x, y, r, ring, true),
                () => this.strokeMultiboxRing(style, x, y, r, ring));
        },
        _lmPixiSuffixPaintLabel(cell: LmCell, style: CanvasRenderingContext2D, kind: 'nick' | 'mass' | 'merge' | 'chat',
            img: LmFxPicture, x: number, y: number, w: number, h: number): boolean {
            var tx = this._lmPixiJellyRasterProbeEnabled() ? this._lmPixiRasterTx(cell) : null;
            if (!tx) return this._lmPixiSuffixLabel(cell, style, kind, img, x, y, w, h);
            return this._lmPixiRasterObserve(cell, style, tx,
                () => this._lmPixiSuffixLabel(cell, style, kind, img, x, y, w, h, true),
                () => style.drawImage(img as unknown as CanvasImageSource, x, y, w, h));
        },
        _lmPixiLiveClipSourceValid(op: LmLiveSuffixPicture): boolean {
            if (op.kind === 'clippedSkin') {
                return this._lmPixiLiveSourceValid(op);
            }
            if (op.kind !== 'clippedVideo' || !op.videoStamp) return false;
            var img = op.img;
            var saved = op.videoStamp;
            if (typeof HTMLVideoElement !== 'function' ||
                !(img instanceof HTMLVideoElement) ||
                !window.videoSkinPlayer ||
                (window.videoSkinPlayer as unknown as Record<string, unknown>)[saved.url] !== img ||
                img.readyState < 2 || img.seeking ||
                img.videoWidth !== op.sourceW ||
                img.videoHeight !== op.sourceH ||
                (img.currentSrc || img.src || '') !== op.sourceURL) return false;
            var now = this._lmPixiRemovedVideoFrame(saved.url, img as LmFxVideo);
            if (!now) return false;
            var v = saved.version;
            /* a known net playback count that moved on is a new picture too (#146 LM-COMBO-VIDEO-FRESHNESS) */
            return v.kind === 'decoded' &&
                now.kind === 'decoded' &&
                now.clock === v.clock &&
                now.stamp === v.stamp &&
                now.epoch === v.epoch &&
                (now.quality == null || v.quality == null || now.quality === v.quality);
        },
        _lmPixiSuffixClipPicture(cell: LmCell, style: CanvasRenderingContext2D, img: LmFxPicture,
            x: number, y: number, r: number, sx: number, sy: number, videoURL?: string): boolean {
            var recorded = false;
            try {
                if (cell.removed || cell.isVirus ||
                    (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid') ||
                    typeof Path2D !== 'function' || !img ||
                    img._failed ||
                    ![x, y, r, sx, sy].every(Number.isFinite) ||
                    !(r > 0 && sx >= 1 && sy >= 1) ||
                    !(sx === 1 || sy === 1) ||
                    !style.imageSmoothingEnabled ||
                    style.imageSmoothingQuality !== 'low') return false;
                var res = this._lmPixiSuffixTarget(cell, style, false, false);
                if (!res || !this._lmPixiSuffixHasBody(res.tx) ||
                    res.tx.S.bodyAcquireF !== res.tx.frame ||
                    res.tx.S.nativeBodyF === res.tx.frame) return false;
                var st = this._lmPixiSuffixState(style);
                var col = this._lmPixiRgba(st.shadowColor);
                if (!col || (col[3] > 0 && (st.shadowBlur || st.shadowOffsetX || st.shadowOffsetY))) return false;
                if (!(st.globalAlpha > 0 && st.globalAlpha <= 1) || !Number.isFinite(st.globalAlpha)) return false;
                var sw: number, sh: number;
                var stamp: LmLiveVideoStamp | undefined;
                var isVideo = videoURL !== undefined;
                if (isVideo) {
                    if (!videoURL || typeof HTMLVideoElement !== 'function' ||
                        !(img instanceof HTMLVideoElement) ||
                        !window.videoSkinPlayer ||
                        (window.videoSkinPlayer as unknown as Record<string, unknown>)[videoURL] !== img) return false;
                    var frame = this._lmPixiRemovedVideoFrame(videoURL, img as LmFxVideo);
                    if (!frame || frame.kind !== 'decoded' || !frame.clock) return false;
                    sw = img.videoWidth; sh = img.videoHeight;
                    stamp = {
                        url: videoURL,
                        version: { kind: frame.kind, stamp: frame.stamp, clock: frame.clock, epoch: frame.epoch, quality: frame.quality ?? null }
                    };
                } else {
                    if (typeof HTMLCanvasElement !== 'function' ||
                        !(img instanceof HTMLCanvasElement) ||
                        img._lmDrawn == null ||
                        !Number.isFinite(img._lmDrawn) ||
                        !this._lmMkClean(img) || sx !== 1 || sy !== 1) return false;
                    sw = img.width; sh = img.height;
                }
                if (!(sw > 0 && sh > 0 && sw <= 1024 && sh <= 1024) || sw * sh * 4 > 4194304) return false;
                var bx = x - r * sx, by = y - r * sy;
                var w = 2 * r * sx, h = 2 * r * sy;
                var pos = this._lmPixiLiveRectPlacement(res.target.P, res.target.S, style, bx, by, w, h);
                var circle = this._lmPixiLiveRectPlacement(res.target.P, res.target.S, style, x - r, y - r, 2 * r, 2 * r);
                if (!pos || !circle || circle.w * circle.dpr > 1024 || circle.h * circle.dpr > 1024) return false;
                var pw = Math.ceil(pos.w * pos.dpr);
                var ph = Math.ceil(pos.h * pos.dpr);
                var maskPixels = Math.ceil(circle.w * circle.dpr) * Math.ceil(circle.h * circle.dpr);
                var cost = pw * ph + maskPixels;
                if (!this._lmPixiLiveBudgetFits(res.target.budget, 2, cost)) return false;
                var path = new Path2D();
                path.arc(x, y, r, 0, Math.PI * 2, false);
                path.closePath();
                var op: LmLiveSuffixPicture = {
                    kind: isVideo ? 'clippedVideo' : 'clippedSkin',
                    img, x: bx, y: by, w, h,
                    sourceW: sw, sourceH: sh,
                    revision: img._lmDrawn,
                    sourceURL: img.currentSrc || img.src || '',
                    state: st,
                    clip: { x, y, radius: r, path }
                };
                if (stamp) op.videoStamp = stamp;
                var pinned = !isVideo && this._lmPixiPinRaster(img);
                recorded = this._lmPixiSuffixRecord(res.tx, 2, op);
                if (!recorded && pinned) this._lmPixiUnpinRaster(img);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiLiveClipCommit(t: LmLiveTailTarget, op: LmLiveSuffixPicture): boolean {
            var { P, S, layer, budget } = t;
            var c = op.clip, st = op.state;
            if (!c || !this._lmPixiLiveClipSourceValid(op)) return false;
            var rect = this._lmPixiLiveRectPlacement(P, S, st, op.x, op.y, op.w, op.h);
            var circle = this._lmPixiLiveRectPlacement(P, S, st, c.x - c.radius, c.y - c.radius, 2 * c.radius, 2 * c.radius);
            if (!rect || !circle || Math.abs(circle.w - circle.h) > 1e-3 * Math.max(circle.w, circle.h)) return false;
            var pw = Math.ceil(rect.w * rect.dpr);
            var ph = Math.ceil(rect.h * rect.dpr);
            var mw = Math.ceil(circle.w * circle.dpr);
            var mh = Math.ceil(circle.h * circle.dpr);
            var cost = pw * ph + mw * mh;
            if (!Number.isFinite(cost) || cost <= 0 || !this._lmPixiLiveBudgetFits(budget, 2, cost)) return false;
            var spriteBefore = layer.spriteN;
            var graphicBefore = layer.virusGraphicN || 0;
            var operationActiveN = t.pool._lmPxN || 0;
            var oldSp = layer.sprites[spriteBefore];
            var oldG = layer.virusGraphics?.[graphicBefore];
            if (!this._lmPixiLiveTailBorrowable(P, t.pool, oldSp as unknown as LmPixiWorldNode) ||
                !this._lmPixiLiveTailBorrowable(P, t.pool, oldG as unknown as LmPixiWorldNode)) return false;
            var sp: LmFxSprite | null = null;
            var mask: LmFxGraphic | null = null;
            var committed = false;
            try {
                var version = op.videoStamp?.version;
                sp = this._lmPixiRemovedReserve(layer, op.img, version);
                mask = this._lmPixiRemovedGraphic(layer, false);
                if (!sp || !mask || sp.destroyed || mask.destroyed || sp.mask != null) return false;
                var spr = sp, m = mask, rr = rect, cc = circle;
                var result = this._lmPixiLiveTailInsert(t, [
                    m as unknown as LmPixiWorldNode,
                    spr as unknown as LmPixiWorldNode
                ], () => {
                    m.filters = null;
                    m.clear().circle(cc.x + cc.w * 0.5, cc.y + cc.h * 0.5, cc.w * 0.5).fill(0xffffff);
                    spr.x = rr.x; spr.y = rr.y;
                    spr.width = rr.w; spr.height = rr.h;
                    spr.alpha = st.globalAlpha;
                    spr.filters = null;
                    spr.mask = m;
                });
                if (result !== 'committed') return false;
                (layer.removedMasked || (layer.removedMasked = [])).push(spr);
                budget.n += 2;
                budget.pixels += cost;
                var cf = P.frameN || 0;
                if (P.liveClipCheckF !== cf) {
                    P.liveClipCheckF = cf;
                    (P.liveClipChecks || (P.liveClipChecks = [])).length = 0;
                }
                (P.liveClipChecks || (P.liveClipChecks = [])).push(op);
                committed = true;
                return true;
            } catch (e) {
                if (sp && t.committed.includes(sp as unknown as LmPixiWorldNode)) {
                    P['linkFail'] = 'B41 clipped picture publication failed';
                }
                return false;
            } finally {
                if (!committed) {
                    var cleanupNodes: LmPixiWorldNode[] = [];
                    if (sp) cleanupNodes.push(sp as unknown as LmPixiWorldNode);
                    if (mask) cleanupNodes.push(mask as unknown as LmPixiWorldNode);
                    this._lmPixiLiveMaskReserveAbort(t, cleanupNodes, spriteBefore, graphicBefore, operationActiveN);
                }
            }
        },
        _lmPixiSuffixJelly(cell: LmCell, style: CanvasRenderingContext2D, width: number, color: string, isContour: boolean, eligible: boolean, rasterBacked = false): boolean {
            var recorded = false;
            try {
                if (rasterBacked && !this._lmPixiJellyRasterProbeEnabled()) return false;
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
                if (rasterBacked) {
                    if (res.tx.ops.length !== 0 || res.tx.S.bodyAcquireF !== res.tx.frame || res.tx.S.nativeBodyF === res.tx.frame) return false;
                    res.tx.rasterBacked = true;
                    res.tx.rasterBodyPainted = false;
                    res.tx.rasterPainted = 0;
                }
                recorded = this._lmPixiSuffixRecord(res.tx, 1, op);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixVirus(cell: LmCell, style: CanvasRenderingContext2D, phase: 'fill' | 'stroke', x: number, y: number, r: number, dynamic: boolean, eligible: boolean): boolean {
            var recorded = false;
            try {
                if (!eligible || !cell.isVirus || cell.removed || typeof Path2D !== 'function') return false;
                if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || !(r >= 12 && r <= 256)) return false;
                var stroke = phase === 'stroke';
                if (!stroke && phase !== 'fill') return false;
                var color = stroke ? style.strokeStyle : style.fillStyle;
                if (typeof color !== 'string') return false;
                var rgba = this._lmPixiRgba(color);
                if (!rgba || rgba.length < 4 || !rgba.every(Number.isFinite) || !(rgba[3] > 0)) return false;
                var width = stroke ? style.lineWidth : 0;
                if (stroke && (!Number.isFinite(width) || !(width > 0 && width <= 40) ||
                    style.lineCap !== 'butt' || style.lineJoin !== 'miter' ||
                    style.miterLimit !== 10 || style.getLineDash().length)) return false;
                var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
                if (!ms) return false;
                if (!dynamic && (ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid')) return false;
                if (stroke && !dynamic && ms.virusSpikes) return false;
                var res = this._lmPixiSuffixTarget(cell, style, true, true);
                if (!res || res.tx.S.bodyAcquireF !== res.tx.frame || res.tx.S.nativeBodyF === res.tx.frame) return false;
                var tx = res.tx;
                var st = this._lmPixiSuffixState(style);
                if (!Number.isFinite(st.globalAlpha) || !(st.globalAlpha > 0 && st.globalAlpha <= 1) ||
                    !Number.isFinite(st.a) || !(st.a > 0) || !Number.isFinite(st.d) ||
                    !Number.isFinite(st.b) || !Number.isFinite(st.c) ||
                    !Number.isFinite(st.e) || !Number.isFinite(st.f) ||
                    Math.abs(st.b) > 1e-4 || Math.abs(st.c) > 1e-4 ||
                    Math.abs(st.a - st.d) > 1e-3 * Math.max(1, st.a)) return false;
                if (stroke && width * st.a < 1) return false;
                if ((!stroke && tx.ops.length !== 0) || (stroke && tx.ops.length !== 1)) return false;
                var prior = stroke ? tx.ops[0] : null;
                var op: LmLiveSuffixOp;
                if (dynamic) {
                    var snap: { pts: Float64Array; count: number; minEdgeDist: number; maxR: number } | null;
                    if (stroke) {
                        if (!prior || prior.kind !== 'jelly' || prior.isContour || prior.staticVirusBody) return false;
                        snap = prior;
                    } else {
                        snap = this._lmPixiJellySnapshot(cell);
                    }
                    if (!snap || (stroke && snap.maxR + 5 * width > 256)) return false;
                    op = {
                        kind: 'jelly', isContour: stroke, width: width,
                        color: color, rgba: rgba, pts: snap.pts, count: snap.count,
                        minEdgeDist: snap.minEdgeDist, maxR: snap.maxR, state: st
                    };
                } else {
                    if (stroke && (!prior || prior.kind !== 'virusFill' || prior.x !== x || prior.y !== y || prior.r !== r)) return false;
                    op = {
                        kind: stroke ? 'virusStroke' : 'virusFill',
                        x: x, y: y, r: r, width: width,
                        color: color, rgba: rgba, state: st
                    };
                }
                if (prior) {
                    var a = prior.state;
                    if (a.a !== st.a || a.b !== st.b || a.c !== st.c || a.d !== st.d || a.e !== st.e || a.f !== st.f) return false;
                }
                var sh = this._lmPixiPlanOpShadow(op, st.a, res.target.dpr, res.target.budget);
                if (!sh.valid) return false;
                recorded = this._lmPixiSuffixRecord(tx, stroke ? 1.5 : 1, op);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixVirusSpike(cell: LmCell, style: CanvasRenderingContext2D, path: Path2D, radius: number, depth: number): boolean {
            var recorded = false;
            try {
                var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
                var ds = typeof defaultSettings !== 'undefined' ? defaultSettings : null;
                if (!ms || !ds || !cell.isVirus || cell.removed || !ms.virusSpikes ||
                    typeof Path2D !== 'function' || !(path instanceof Path2D) || path !== cell._virusCachedPath) return false;
                var staticFallback = !!(ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid') && !(cell.points && cell.points.length >= 3 && cell._jellyFrameId === this._jellyFrameId);
                if ((ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid') && !staticFallback) return false;
                var params = cell._virusCachedPathParams;
                var pts = cell._virusCachedPathPoints;
                if (!params || !pts || params.radius !== radius || params.depth !== depth || params.pi2 !== cell.pi2 ||
                    cell._virusCachedPathRatio !== ds.virusSpikesRatio ||
                    cell._virusCachedPathX !== cell.x || cell._virusCachedPathY !== cell.y ||
                    pts.length < 4 || pts.length > 1024 || pts.length % 2) return false;
                var width = style.lineWidth;
                if (!Number.isFinite(width) || !(width > 0 && width <= 40) ||
                    style.lineCap !== 'butt' || style.lineJoin !== 'miter' ||
                    style.miterLimit !== 10 || style.getLineDash().length) return false;
                var color = style.strokeStyle;
                if (typeof color !== 'string') return false;
                var rgba = this._lmPixiRgba(color);
                if (!rgba || rgba.length < 4 || !rgba.every(Number.isFinite) || !(rgba[3] > 0)) return false;
                var res = this._lmPixiSuffixTarget(cell, style, true, true);
                if (!res || res.tx.S.bodyAcquireF !== res.tx.frame || res.tx.S.nativeBodyF === res.tx.frame || res.tx.ops.length !== 1) return false;
                var prior = res.tx.ops[0];
                if (staticFallback) {
                    if (prior.kind !== 'jelly' || prior.isContour || !prior.staticVirusBody || prior.closed !== true || !prior.sourcePath) return false;
                } else {
                    if (prior.kind !== 'virusFill' || prior.x !== cell.x || prior.y !== cell.y) return false;
                }
                var st = this._lmPixiSuffixState(style), a = prior.state;
                if (!Number.isFinite(st.globalAlpha) || !(st.globalAlpha > 0 && st.globalAlpha <= 1) ||
                    !Number.isFinite(st.a) || st.a <= 0 || width * st.a < 1 ||
                    st.a !== a.a || st.b !== a.b || st.c !== a.c || st.d !== a.d || st.e !== a.e || st.f !== a.f) return false;
                var maxR = 0, minEdgeDist = Infinity, cnt = pts.length / 2;
                for (var i = 0; i < cnt; ++i) {
                    var vx = pts[i * 2] - cell.x;
                    var vy = pts[i * 2 + 1] - cell.y;
                    var rr = Math.hypot(vx, vy);
                    if (!Number.isFinite(rr)) return false;
                    maxR = Math.max(maxR, rr);
                    if (i + 1 < cnt) {
                        var nx = pts[(i + 1) * 2] - cell.x;
                        var ny = pts[(i + 1) * 2 + 1] - cell.y;
                        var dx = nx - vx, dy = ny - vy;
                        var dd = dx * dx + dy * dy;
                        if (!(dd > 0 && Number.isFinite(dd))) return false;
                        var t = Math.max(0, Math.min(1, -(vx * dx + vy * dy) / dd));
                        var dist = Math.hypot(vx + t * dx, vy + t * dy);
                        if (!Number.isFinite(dist)) return false;
                        minEdgeDist = Math.min(minEdgeDist, dist);
                    }
                }
                if (!(minEdgeDist >= 12 && maxR >= minEdgeDist && maxR + 5 * width <= 256)) return false;
                var op: LmLiveSuffixJelly = {
                    kind: 'jelly', isContour: true, width: width,
                    color: color, rgba: rgba, pts: pts, count: cnt,
                    minEdgeDist: minEdgeDist, maxR: maxR, state: st,
                    closed: false, sourcePath: path
                };
                var sh = this._lmPixiPlanOpShadow(op, st.a, res.target.dpr, res.target.budget);
                if (!sh.valid) return false;
                recorded = this._lmPixiSuffixRecord(res.tx, 1.5, op);
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixStaticVirus(cell: LmCell, style: CanvasRenderingContext2D, phase: 'fill' | 'stroke', cap: LmStaticVirusBodyCapture): boolean {
            var recorded = false;
            try {
                var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
                if (!ms || !cell.isVirus || cell.removed || !(ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid') ||
                    !cap || typeof Path2D !== 'function' || !(cap.path instanceof Path2D)) return false;
                if (cell.points && cell.points.length >= 3 && cell._jellyFrameId === this._jellyFrameId) return false;
                var stroke = phase === 'stroke';
                if (!stroke && phase !== 'fill') return false;
                if (stroke && ms.virusSpikes) return false;
                var width = stroke ? style.lineWidth : 0;
                if (stroke && (!Number.isFinite(width) || !(width > 0 && width <= 40) ||
                    style.lineCap !== 'butt' || style.lineJoin !== 'miter' ||
                    style.miterLimit !== 10 || style.getLineDash().length)) return false;
                var color = stroke ? style.strokeStyle : style.fillStyle;
                if (typeof color !== 'string') return false;
                var rgba = this._lmPixiRgba(color);
                if (!rgba || rgba.length < 4 || !rgba.every(Number.isFinite) || !(rgba[3] > 0)) return false;
                var res = this._lmPixiSuffixTarget(cell, style, true, true);
                if (!res || res.tx.S.bodyAcquireF !== res.tx.frame || res.tx.S.nativeBodyF === res.tx.frame) return false;
                var tx = res.tx;
                if ((!stroke && tx.ops.length !== 0) || (stroke && tx.ops.length !== 1)) return false;
                var prior = stroke ? tx.ops[0] : null;
                var st = this._lmPixiSuffixState(style);
                if (![st.a, st.b, st.c, st.d, st.e, st.f, st.globalAlpha].every(Number.isFinite) ||
                    !(st.a > 0 && st.globalAlpha > 0 && st.globalAlpha <= 1) ||
                    Math.abs(st.b) > 1e-4 || Math.abs(st.c) > 1e-4 ||
                    Math.abs(st.a - st.d) > 1e-3 * Math.max(1, st.a) || (stroke && width * st.a < 1)) return false;
                var bounds: { minEdgeDist: number; maxR: number } | null;
                if (stroke) {
                    if (!prior || prior.kind !== 'jelly' || !prior.staticVirusBody || prior.isContour ||
                        prior.sourcePath !== cap.path || prior.pts !== cap.points || prior.count !== cap.count) return false;
                    var a = prior.state;
                    if (a.a !== st.a || a.b !== st.b || a.c !== st.c || a.d !== st.d || a.e !== st.e || a.f !== st.f) return false;
                    bounds = prior;
                } else {
                    bounds = this._lmPixiStaticVirusBounds(cell, cap);
                }
                if (!bounds || (stroke && bounds.maxR + 5 * width > 256)) return false;
                var op: LmLiveSuffixJelly = {
                    kind: 'jelly', staticVirusBody: true,
                    isContour: stroke, width: width,
                    color: color, rgba: rgba, pts: cap.points,
                    count: cap.count, minEdgeDist: bounds.minEdgeDist,
                    maxR: bounds.maxR, state: st,
                    sourcePath: cap.path, closed: true
                };
                var sh = this._lmPixiPlanOpShadow(op, st.a, res.target.dpr, res.target.budget);
                if (!sh.valid) return false;
                recorded = this._lmPixiSuffixRecord(tx, stroke ? 1.5 : 1, op);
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
        _lmPixiSuffixSpecial(cell: LmCell, style: CanvasRenderingContext2D, name: string, img: LmFxPicture, x: number, y: number, w: number, h: number, mirror = false): boolean {
            var recorded = false;
            try {
                if (!mirror || cell.removed || !name || !img || img._failed ||
                    typeof lmSpecialStaticReady !== 'function' ||
                    !lmSpecialStaticReady(name, img) ||
                    !this._lmMkClean(img) ||
                    !Number.isFinite(x) || !Number.isFinite(y) ||
                    !Number.isFinite(w) || !Number.isFinite(h) || !(w > 0 && h > 0) ||
                    !style.imageSmoothingEnabled || style.imageSmoothingQuality !== 'low') return false;
                var filter = style.filter || 'none';
                var hue = filter !== 'none';
                if (hue && (name !== 'iconSpecialSkinEffectsGladiator' || !/^hue-rotate\((-?[0-9.]+)turn\)$/.test(filter))) return false;
                var res = this._lmPixiSuffixTarget(cell, style, false, true, true, hue);
                if (!res || !res.tx.rasterBacked || res.tx.rasterPainted !== res.tx.ops.length || !this._lmPixiSuffixHasBody(res.tx)) return false;
                var order = this._lmPixiSpecialOrder(res.tx);
                if (order < 0) return false;
                for (var oi = 0; oi < res.tx.ops.length; oi++) {
                    var prevOp = res.tx.ops[oi];
                    if (prevOp.kind === 'special' && prevOp.specialName === name) return false;
                }
                var st = this._lmPixiSuffixState(style);
                var shadow = this._lmPixiRgba(st.shadowColor);
                if (!shadow || (shadow[3] > 0 && (st.shadowBlur || st.shadowOffsetX || st.shadowOffsetY))) return false;
                if (!Number.isFinite(st.globalAlpha) || !(st.globalAlpha > 0 && st.globalAlpha <= 1)) return false;
                var sw = img.naturalWidth || img.width || 0;
                var sh = img.naturalHeight || img.height || 0;
                var large = this._lmPixiLargeSpecialName(name);
                if (large) {
                    if (!this._lmPixiLargeSpecialBytes || !this._lmPixiLargeSpecialBytes(large, img)) return false;
                } else if (!(sw > 0 && sh > 0 && sw <= 1024 && sh <= 1024) || sw * sh * 4 > 4194304) {
                    return false;
                }
                var pos = this._lmPixiLiveRectPlacement(res.target.P, res.target.S, st, x, y, w, h);
                if (!pos) return false;
                var pw = Math.ceil(pos.w * pos.dpr);
                var ph = Math.ceil(pos.h * pos.dpr);
                var cost = pw * ph + (hue ? (pw + 2) * (ph + 2) : 0);
                if (!this._lmPixiLiveBudgetFits(res.target.budget, 1, cost)) return false;
                recorded = this._lmPixiSuffixRecord(res.tx, order, {
                    kind: 'special', specialName: name, img: img,
                    x: x, y: y, w: w, h: h, sourceW: sw, sourceH: sh,
                    revision: img._lmDrawn, sourceURL: img.currentSrc || img.src || '', state: st
                });
                return recorded;
            } catch (e) {
                return false;
            } finally {
                if (!recorded) this._lmPixiSuffixBarrier(cell);
            }
        },
        _lmPixiSuffixPaintSpecial(cell: LmCell, style: CanvasRenderingContext2D, name: string, img: LmFxPicture, x: number, y: number, w: number, h: number, paint: () => void): boolean {
            var tx = this._lmPixiJellyRasterProbeEnabled() ? this._lmPixiRasterTx(cell) : null;
            if (!tx) {
                this._lmPixiSuffixBarrier(cell);
                return false;
            }
            return this._lmPixiRasterObserve(cell, style, tx,
                () => this._lmPixiSuffixSpecial(cell, style, name, img, x, y, w, h, true),
                paint);
        },
        _lmPixiLiveSpecialSourceValid(op: LmLiveSuffixPicture): boolean {
            if (op.kind !== 'special' || !op.specialName ||
                typeof lmSpecialStaticReady !== 'function' ||
                !lmSpecialStaticReady(op.specialName, op.img) ||
                !this._lmPixiLiveSourceValid(op)) return false;
            var large = this._lmPixiLargeSpecialName(op.specialName);
            return !large || (!!this._lmPixiLargeSpecialBytes && this._lmPixiLargeSpecialBytes(large, op.img) > 0);
        },
        _lmPixiLiveSpecialCommit(t: LmLiveTailTarget, op: LmLiveSuffixPicture): boolean {
            if (!this._lmPixiLiveSpecialSourceValid(op)) return false;
            var { P, S, layer, budget } = t, st = op.state;
            var pos = this._lmPixiLiveRectPlacement(P, S, st, op.x, op.y, op.w, op.h);
            if (!pos) return false;
            var hueOn = !!st.filter && st.filter !== 'none';
            var pw = Math.ceil(pos.w * pos.dpr), ph = Math.ceil(pos.h * pos.dpr);
            var cost = pw * ph + (hueOn ? (pw + 2) * (ph + 2) : 0);
            if (!this._lmPixiLiveBudgetFits(budget, 1, cost)) return false;
            var filters = hueOn ? this._lmPixiRemovedHue(st.filter) : null;
            if (hueOn && !filters) return false;
            var spriteBefore = layer.spriteN;
            var graphicBefore = layer.virusGraphicN || 0;
            var operationActiveN = t.pool._lmPxN || 0;
            if (!this._lmPixiLiveTailBorrowable(P, t.pool, layer.sprites[spriteBefore] as unknown as LmPixiWorldNode)) return false;
            var sp: LmFxSprite | null = null;
            var done = false;
            try {
                var large = this._lmPixiLargeSpecialName(op.specialName || '');
                sp = this._lmPixiRemovedReserve(layer, op.img, undefined, large);
                if (!sp || sp.destroyed || sp.mask != null) return false;
                var sprite = sp, rect = pos;
                if (this._lmPixiLiveTailInsert(t, [sprite as unknown as LmPixiWorldNode], function () {
                    sprite.x = rect.x; sprite.y = rect.y;
                    sprite.width = rect.w; sprite.height = rect.h;
                    sprite.alpha = st.globalAlpha;
                    sprite.filters = filters;
                }) !== 'committed') return false;
                if (filters) (layer.removedFiltered || (layer.removedFiltered = [])).push(sprite);
                var cf = P.frameN || 0;
                if (P.liveClipCheckF !== cf) {
                    P.liveClipCheckF = cf;
                    (P.liveClipChecks || (P.liveClipChecks = [])).length = 0;
                }
                (P.liveClipChecks || (P.liveClipChecks = [])).push(op);
                budget.n++;
                budget.pixels += cost;
                done = true;
                return true;
            } catch (e) {
                if (sp && t.committed.includes(sp as unknown as LmPixiWorldNode)) {
                    P['linkFail'] = 'B43 special sprite publication failed';
                }
                return false;
            } finally {
                if (!done) {
                    this._lmPixiLiveMaskReserveAbort(t, sp ? [sp as unknown as LmPixiWorldNode] : [], spriteBefore, graphicBefore, operationActiveN);
                }
            }
        },
        _lmPixiSuffixRing(cell: LmCell, style: CanvasRenderingContext2D, x: number, y: number, r: number, ring: LmMbRing, mirror = false): boolean {
            var recorded = false;
            try {
                if (typeof Path2D !== 'function' || !ring || !(ring.width > 0 && ring.width <= 40) ||
                    !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r < 12 || r > 256) return false;
                if (style.lineCap !== 'butt' || style.lineJoin !== 'miter' || style.miterLimit !== 10 || style.getLineDash().length) return false;
                var rgba = this._lmPixiRgba(ring.color);
                if (!rgba) return false;
                var res = this._lmPixiSuffixTarget(cell, style, false, true, mirror);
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
        _lmPixiSuffixLabel(cell: LmCell, style: CanvasRenderingContext2D, kind: 'nick' | 'mass' | 'merge' | 'chat', img: LmFxPicture, x: number, y: number, w: number, h: number, mirror = false): boolean {
            var recorded = false;
            try {
                if (!img || img._failed || img.readyState !== undefined || !(w > 0 && h > 0) ||
                    !('getContext' in img) || !(img.width > 0 && img.height > 0) ||
                    img.width > 1024 || img.height > 1024 || img._lmDrawn == null || !this._lmMkClean(img)) return false;
                var res = this._lmPixiSuffixTarget(cell, style, false, true, mirror);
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
        },
        /* The virus glow's shift (#74 B40.6/B40.7 C1): Cell.draw strokes a virus with the glow as the
         * stroke's shadow, so with Cell shadows on it is moved by the cell shadow offsets (canvas
         * pixels; a non-finite one counts 0, as on a canvas). In world units at px canvas pixels per
         * world unit (the ordered shadows' O.px), into out; 0 0 otherwise. */
        /* A virus's cell shadow in an ordered frame (#74 C1, glbatch --pixi V1-3 V1-4): Cell.draw fills its
         * 120-point body with the cell shadow, then strokes it (the spike outline with virusSpikes) with
         * that shadow or, with virusGlow, the glow (which keeps the shadow's offsets). Both shadows, the
         * stroke's over the fill's, drawn by Canvas2D with the cell's own outline methods
         * (lmStaticVirusBodyPath, lmVirusSpikePath) on a canvas of the frame's scale, the shapes moved
         * off it so only the shadows stay (a picture kept while its key holds: P.vshPics, swept after
         * 120 frames unused). A blurred one is placed at the virus's sub-pixel position by the texture's
         * filtering, a hard one (blur under 2 px) is made at it. O.vb gets the picture's box (world
         * units, then its place on the canvas in CSS pixels). null: the disc (no outline methods, a
         * jelly virus, a picture over 1024 px, more than 96 pictures). */
        _lmPixiVirusShadowPic(c: LmCell, P: LmPixiCellState, O: LmPixiShadowParams): LmPixiVirusShadowPic | null {
            var ds = defaultSettings, ms = defaultmapsettings, X = window.PIXI as LmPixiApi;
            if (typeof c.lmStaticVirusBodyPath !== 'function' || (ms.virusSpikes && (typeof c.lmVirusSpikePath !== 'function' || !(c.pi2! > 0))) ||
                typeof document === 'undefined' || !X || typeof X.CanvasSource !== 'function') return null;
            var px = O.px, cw = P.canvas.width, ch = P.canvas.height, dp = cw / (this.canvasWidth || cw);
            var w = +ds.virusStrokeSize, glow = !!ms.virusGlow, gb = +ds.virusGlowSize, b1 = O.shBlur, b2 = glow ? gb : b1;
            if (!(px > 0) || !(dp > 0) || !(w > 0) || !(c.size > 0) || !Number.isFinite(c.x) || !Number.isFinite(c.y) || (glow && !(gb >= 0))) return null;
            var fa = (ms.transparentCells && ds.cellsAlpha < 0.99 ? +ds.cellsAlpha || 0 : 1) * (ms.transparentViruses && ds.virusAlpha < 0.99 ? +ds.virusAlpha || 0 : 1);
            var E = (c.size + 3 + 1.5 * w) * px, M = 1.5 * Math.max(b1, b2) + 3, half = Math.ceil(E + M), side = 2 * half + 2;
            if (side > 1024) return null;
            /* the shadow's centre on the canvas (device pixels) */
            var cx = (c.x - this.camX) * px + cw / 2 + O.shOx, cy = (c.y - this.camY) * px + ch / 2 + O.shOy;
            var hard = Math.max(b1, b2) < 2, fx = hard ? Math.round((cx - Math.floor(cx)) * 256) / 256 : 0, fy = hard ? Math.round((cy - Math.floor(cy)) * 256) / 256 : 0;
            var fill = c.virusColor || ds.virusColor || '#33ff33', stroke = c.virusStroke || ds.virusStrokeColor || '#2ca52c';
            var key = [c.x % 1, c.y % 1, c.size, c.pi2, px, w, ms.virusSpikes ? ds.virusSpikesRatio + '/' + ds.virusSpikesSize : '', glow ? gb + '/' + ds.virusGlowColor : '',
                ds.cellShadowColor, b1, O.shOx, O.shOy, fa, fill, stroke, fx, fy].join('|');
            var map = P.vshPics || (P.vshPics = new Map<string, LmPixiVirusShadowPic>()), e = map.get(key), f = P.frameN || 0;
            if (!e) {
                if (map.size >= 96) this._lmPixiVirusShadowSweep(P, true);
                if (map.size >= 96) return null;
                var cv = document.createElement('canvas'), g = cv.getContext('2d');
                if (!g) return null;
                cv.width = cv.height = side;
                /* one transaction: a throw leaves no texture, entry or sized canvas behind, and is rethrown */
                try {
                    var T = this._lmPixiCanvasTexture!(cv, side, side) as { src: LmPixiSlotSource; tex: LmPixiSlotTexture };
                    e = { key: key, canvas: cv, src: T.src, tex: T.tex, side: side, lx: half + fx, ly: half + fy, f: f };
                    /* the shapes a canvas and more to the right, their shadows moved back onto it */
                    var off = side + 2 * Math.ceil(E) + 64;
                    g.shadowOffsetX = -off;
                    g.shadowOffsetY = 0;
                    g.setTransform(px, 0, 0, px, e.lx + off - c.x * px, e.ly - c.y * px);
                    g.globalAlpha = fa;
                    g.fillStyle = fill;
                    g.shadowColor = ds.cellShadowColor || 'rgba(0,0,0,0.35)';
                    g.shadowBlur = b1;
                    g.beginPath();
                    c.lmStaticVirusBodyPath(g);
                    /* (Cell.draw closes it: the stroke has a join at its start) */
                    g.closePath();
                    g.fill();
                    g.globalAlpha = 1;
                    g.lineWidth = w;
                    g.lineJoin = 'miter';
                    g.lineCap = 'butt';
                    g.miterLimit = 10;
                    g.strokeStyle = stroke;
                    if (glow) {
                        g.shadowBlur = gb;
                        g.shadowColor = ds.virusGlowColor;
                    }
                    if (ms.virusSpikes) {
                        g.beginPath();
                        c.lmVirusSpikePath!(g, c.x, c.y, c.size - 2, ds.virusSpikesSize);
                    }
                    g.stroke();
                    e.src.update();
                } catch (err) {
                    if (e && map.get(key) === e) map.delete(key);
                    try { if (e) this._lmPixiVirusShadowDrop(e); else cv.width = cv.height = 0; } catch (cleanup) { }
                    throw err;
                }
                map.set(key, e);
            }
            e.f = f;
            /* its place: device pixels (left, top), then CSS pixels; the box in world units */
            var left = hard ? Math.floor(cx) - half : cx - e.lx, top = hard ? Math.floor(cy) - half : cy - e.ly;
            var vb = O.vb || (O.vb = new Float64Array(8));
            vb[0] = (left - cw / 2) / px + this.camX;
            vb[1] = (top - ch / 2) / px + this.camY;
            vb[2] = vb[0] + e.side / px;
            vb[3] = vb[1] + e.side / px;
            vb[4] = left / dp; vb[5] = top / dp; vb[6] = vb[7] = e.side / dp;
            return e;
        },
        /* the frame's next sprite of a virus shadow picture, placed at b[4..7] */
        _lmPixiVirusShadowSprite(P: LmPixiCellState, e: LmPixiVirusShadowPic, b: Float64Array): LmPixiSlotSprite {
            var X = window.PIXI as LmPixiApi, pool = P.vshSprites || (P.vshSprites = []), k = P.vshSpN || 0;
            var sp = pool[k] || (pool[k] = new X.Sprite(e.tex));
            P.vshSpN = k + 1;
            if (sp.texture !== e.tex) sp.texture = e.tex;
            sp.x = b[4]; sp.y = b[5];
            sp.width = b[6]; sp.height = b[7];
            sp.visible = true;
            return sp;
        },
        /* the virus shadow pictures not used for 120 frames go (all: every one not used this frame);
         * every 30 frames unless all */
        _lmPixiVirusShadowSweep(P: LmPixiCellState, all: boolean): void {
            var map = P.vshPics, f = P.frameN || 0;
            if (!map || (!all && f % 30)) return;
            var self = this;
            map.forEach(function (e, k) {
                if (all ? e.f === f : f - e.f < 120) return;
                map!.delete(k);
                self._lmPixiVirusShadowDrop(e);
            });
        },
        _lmPixiVirusShadowDrop(e: LmPixiVirusShadowPic): void {
            this._lmPixiTexFree(e.tex, e.src);
            e.canvas.width = e.canvas.height = 0;
        },
        /* teardown: the pictures and their sprites */
        _lmPixiVirusShadowFree(P: LmPixiCellState): void {
            var self = this;
            if (P.vshPics) P.vshPics.forEach(function (e) { self._lmPixiVirusShadowDrop(e); });
            P.vshPics = null;
            if (P.vshSprites) P.vshSprites.forEach(function (sp) {
                try { if (sp.parent) sp.parent.removeChild(sp); if (!sp.destroyed) sp.destroy(); } catch (err) { }
            });
            P.vshSprites = null;
        },
        /* #222: the links of a variant state's programs started without waiting (PixiJS's
         * processed sources, the ones its own build would link), S.gen the context's once every one
         * is started; false: not all could be (the ones that were are let go, S keeps no link) */
        _lmVariantLink(gl: WebGL2RenderingContext, S: LmPixiSphere, progs: LmPixiWorldProgram[]): boolean {
            var links: { gp: LmPixiWorldProgram; job: LmGlLinkJob }[] = [], i, ok = true;
            try {
                for (i = 0; i < progs.length; i++) {
                    var gp = progs[i]!, job = this._lmRawGlLinkStart(gl, gp.vertex || '', gp.fragment || '');
                    if (!job) break;
                    links.push({ gp: gp, job: job });
                }
            } catch (e) {
                ok = false;
            }
            if (!ok || links.length !== progs.length) {
                for (i = 0; i < links.length; i++) this._lmRawGlLinkFree(gl, links[i]!.job);
                return false;
            }
            S.gen = this._lmGlGen || 0;
            S.links = links;
            return true;
        },
        /* the links of S not handed to PixiJS let go (lost context, a failed link) */
        _lmVariantUnlink(S: LmPixiSphere, gl: WebGL2RenderingContext): void {
            var L = S.links;
            S.links = null;
            if (!L || this._lmRawGlLost(gl)) return;
            for (var i = 0; i < L.length; i++) this._lmRawGlLinkFree(gl, L[i]!.job);
        },
        /* once per frame while the variants are linked: 1 all handed to PixiJS, 0 not yet (the frame
         * stays classic), -1 a link failed (the mode declines, also when asked again). Without
         * KHR_parallel_shader_compile one program is asked per frame, and the question waits for it */
        _lmVariantReady(P: LmPixiCellState, S: LmPixiSphere): number {
            var L = S.links, gl = P.gl;
            if (!L) return 1;
            if (!gl || S.gen !== (this._lmGlGen || 0)) return -1;
            var sys = P.renderer.shader, waited = false;
            for (var i = 0; i < L.length; i++) {
                var job = L[i]!.job, done = job.vs ? 0 : 1;
                if (!done && (job.par || !waited)) {
                    waited = !job.par;
                    done = this._lmRawGlLinkPoll(gl, job, true);
                }
                if (done < 0) { S.fail = true; this._lmVariantUnlink(S, gl); return -1; }
                if (!done) return 0;
            }
            /* all linked: PixiJS takes them (its own build reads their attributes and uniforms). A
             * program taken is PixiJS's from then on; one not taken yet is still S's: on a failure
             * every one not taken is let go (S.links keeps them until they are) */
            P.rawGl = true;
            for (i = 0; i < L.length; i++) {
                var gp = L[i]!.gp, prog = L[i]!.job.prog, ok = false;
                if (sys && typeof sys._getProgramData === 'function') {
                    try {
                        this._lmRawGlAdoptProgram(gl, prog, function () { sys!._getProgramData!(gp); });
                        ok = true;
                    } catch (e) {
                        ok = false;
                    }
                }
                if (!ok) {
                    /* (the program as PixiJS would not take it, or no build to take it: the mode
                     * declines, the renderer stays) */
                    S.links = L.slice(i);
                    this._lmVariantUnlink(S, gl);
                    S.fail = true;
                    return -1;
                }
            }
            S.links = null;
            return 1;
        },
        /* #222 Legend 3D: the 3D Graphics setting (graphics3d, off by default, stored with the other
         * settings). While it is on and the frame's cell scene is drawn by PixiJS WebGL2, the body or
         * jelly fill mesh draws with the sphere variant of its own program (_lmGlslCell(true),
         * _lmGlslJelly(true)): the same instances, skin arrays, depth and alpha, one orientation per
         * instance or vertex in a stream of its own (P.cellOri, the fill's ori), no extra draw per
         * cell, no full-screen pass. Each ball rolls by the drawn (interpolated) displacement of its
         * cell (_lm3dRoll: angle = distance / radius); the nick is printed on the ball and rolls with
         * it (_lm3dNick, the 3D label program on the label atlas), and so do the mass under it and the FB friend badge
         * (_lm3dFit, _lm3dPush: one instanced draw); a virus's labels, floating marks and other labels stay upright. The requested setting and what is drawn are kept apart: a frame the mode
         * cannot draw (not PixiJS WebGL2, programs still linking or not linked, no packed bodies) is
         * drawn classic as a whole and lm3dState tells why (ordered frames draw 3D when bodies pack); the setting is never changed by it.
         * Off: one read of the setting per cell scene, no state, no orientation written or uploaded. */
        lm3dState(): LmLegend3dState {
            var N = this._lm3dN, f = this._jellyFrameId || 0, on = !!this._lm3dDrawnF && this._lm3dDrawnF === f;
            /* (what this frame drew: one no PixiJS cell scene drew is 'backend'; 'idle': ready, no
             * body drawn; 'aborted': the scene was given up after its 3D bodies were set up, #252
             * L3D-I01) */
            var why = !defaultmapsettings.graphics3d ? 'off' : on ? '' : this._lm3dWhyF !== f ? 'backend' : this._lm3dWhy || 'idle';
            /* (#252 L3D-I02: the passes apart: food is lit by its own pass, before the cell scene; food: some food
             * list of this frame was drawn by the 3D food program, L3D-R18) */
            return { want: !!defaultmapsettings.graphics3d, on: on, why: why, frames: N ? N.on : 0, classic: N ? N.classic : 0,
                ordered: N ? N.ordered : 0, attempts: N ? N.made : 0, food: !!defaultmapsettings.graphics3d && this._lm3dFoodF === f };
        },
        /* the variant shaders of this context, made when first needed and linked again in each new
         * context generation (_lmGlGen: a restored context retries); they share the meshes' uniform
         * groups and skin arrays. Their programs link without waiting (_lmVariantLink); _lmVariantReady
         * hands them to PixiJS once linked. A string: no variant this frame, 'backend' for a passing
         * state (no context, lost, no shader system: asked again), 'shader' for a failure of this
         * generation (a variant PixiJS would not make, a link that could not start or failed), kept
         * (P.lm3dBad) so it is not tried again every frame; what was made of it is let go */
        _lm3dMake(P: LmPixiCellState): LmPixiSphere3d | string {
            var gen = this._lmGlGen || 0, S = P.lm3d, gl = P.gl;
            if (!gl || this._lmRawGlLost(gl)) return 'backend';
            if (P.lm3dBad === gen) return 'shader';
            if (S && S.gen === gen) return S.fail ? 'shader' : S;
            var sys = P.renderer ? P.renderer.shader : null;
            if (!sys || typeof sys._getProgramData !== 'function') return 'backend';
            var N = this._lm3dN!;
            if (!S) {
                var made: LmPixiDestroyable[] = [];
                N.made++;
                try {
                    var X = window.PIXI as LmPixiApi, c0 = P.cells.shader, r0 = c0.resources, C = this._lmGlslCell(true);
                    /* (L3D-R06: each allocation is owned by made before the next step that can throw) */
                    var cg = new X.GlProgram({ vertex: C.vs, fragment: C.fs, name: 'lm-cell-3d' });
                    made.push(cg);
                    var cell = new X.Shader({ glProgram: cg,
                        resources: { lmCell: P.cellU, lmPass: r0['lmPass'], u_skinArray: r0['u_skinArray'], u_skinArray2: r0['u_skinArray2'] } });
                    made.push(cell);
                    var j0 = P.jelly && P.jellyFill ? P.jellyFill.mesh.shader : null, jelly = null;
                    if (j0) {
                        var J = this._lmGlslJelly(true);
                        var jg = new X.GlProgram({ vertex: J.fillVs, fragment: J.fillFs, name: 'lm-jelly-3d' });
                        made.push(jg);
                        jelly = new X.Shader({ glProgram: jg,
                            resources: { lmJelly: P.jellyU, u_skinArray: j0.resources['u_skinArray'], u_skinArray2: j0.resources['u_skinArray2'] } });
                        made.push(jelly);
                    }
                    /* the food variant (a program only: each food mesh makes its shader, drawPixiFood) */
                    var fp = (P as unknown as LmPixiWorldState).foodProg, food = null;
                    if (fp) {
                        var F = this._lmGlslFood(true);
                        food = new X.GlProgram({ vertex: F.vs, fragment: F.fs, name: 'lm-food-3d' });
                        made.push(food);
                    }
                    var text = null, tu = null;
                    if (P.text && P.textNone) {
                        var banks = this.glTextAtlasBanks || 8, T = this._lmGlslTextAtlas(banks, true);
                        tu = new X.UniformGroup({
                            u_viewCenter: { value: new Float32Array(2), type: 'vec2<f32>' },
                            u_viewScale: { value: new Float32Array(2), type: 'vec2<f32>' },
                            u_res: { value: new Float32Array(2), type: 'vec2<f32>' },
                            u_atlasInv: { value: new Float32Array(2), type: 'vec2<f32>' },
                            u_alpha: { value: 1, type: 'f32' }
                        });
                        made.push(tu);
                        var tr: Record<string, LmPixiSource | LmPixiWorldUniformGroup<LmPixiTextUniforms>> = { lmText: tu };
                        for (var b = 0; b < banks; b++) tr['u_atlas' + b] = P.textNone;
                        var tg = new X.GlProgram({ vertex: T.vs, fragment: T.fs, name: 'lm-text-3d' });
                        made.push(tg);
                        text = new X.Shader({ glProgram: tg, resources: tr });
                        made.push(text);
                    }
                    var picture = null;
                    if (P.fxProg) {
                        var Pic = this._lmGlslSpherePicture();
                        picture = new X.GlProgram({ vertex: Pic.vs, fragment: Pic.fs, name: 'lm-fx-sphere-picture' });
                        made.push(picture);
                    }
                } catch (e) {
                    /* (a variant PixiJS would not make: what was made goes, the classic programs stay,
                     * not tried again in this context generation) */
                    this._lm3dFree(made);
                    P.lm3dBad = gen;
                    return 'shader';
                }
                /* (gen -1: no link started yet) */
                S = P.lm3d = { cell: cell, jelly: jelly, cell0: c0, jelly0: j0, cellOn: false, jellyOn: false, gen: -1, links: null, fail: false,
                    text: text, textU: tu, textRun: null, food: food, picture: picture };
            } else N.made++;
            /* (a new generation: the programs PixiJS had are gone with the old context, linked again) */
            S.fail = false;
            var progs = [S.cell.glProgram];
            if (S.jelly) progs.push(S.jelly.glProgram);
            if (S.text) progs.push(S.text.glProgram);
            if (S.food) progs.push(S.food);
            if (S.picture) progs.push(S.picture);
            if (!this._lmVariantLink(gl, S, progs)) {
                /* (a link that could not start: lost meanwhile is passing, else this generation fails) */
                if (this._lmRawGlLost(gl)) return 'backend';
                P.lm3dBad = gen;
                return 'shader';
            }
            P.rawGl = true;
            return S;
        },
        /* #222: the 3D food program while the 3D programs draw (the setting on, this context's variants
         * linked and handed to PixiJS, not failed), else null (drawPixiFood, _lmPixiFoodRuns) */
        _lm3dFoodProg(P: LmPixiWorldState): LmPixiWorldProgram | null {
            if (!defaultmapsettings.graphics3d) return null;
            var C = P as unknown as LmPixiCellState, S = C.lm3d, gen = this._lmGlGen || 0;
            return S && S.food && !S.links && !S.fail && S.gen === gen && C.lm3dBad !== gen && !C.lost ? S.food : null;
        },
        _lm3dPictureProg(P: LmPixiWorldState): LmPixiWorldProgram | null {
            var S = (P as unknown as LmPixiCellState).lm3d;
            return this._lm3dFoodProg(P) && S && S.picture ? S.picture : null;
        },
        /* what was made for a variant that is given up (its shaders, programs and the nick's uniform
         * group), each destroyed once: a shader without its program (destroy(false)), then its program;
         * a uniform group (PixiJS has no destroy for it) lets its buffer go if one was made. The
         * classic shaders, the shared uniform groups and the skin and atlas sources are not in the
         * list and are left alone */
        _lm3dFree(list: (LmPixiDestroyable | null | undefined)[]): void {
            var done: LmPixiDestroyable[] = [];
            var kill = function (d: LmPixiDestroyable | null | undefined): void {
                if (!d || done.indexOf(d) >= 0) return;
                done.push(d);
                try { if (!d.destroyed && typeof d.destroy === 'function') d.destroy(false); } catch (e) { }
            };
            for (var i = 0; i < list.length; i++) {
                var o = list[i] as (LmPixiDestroyable & { glProgram?: LmPixiDestroyable; buffer?: LmPixiDestroyable }) | null | undefined;
                if (!o) continue;
                kill(o);
                kill(o.glProgram);
                if (typeof o.destroy !== 'function') kill(o.buffer);
            }
        },
        /* the classic shaders back on the meshes and on the ordered runs (every cell scene starts with them) */
        _lm3dPut(P: LmPixiCellState): void {
            var S = P.lm3d, i;
            if (!S) return;
            if (S.cellOn) {
                P.cells.shader = S.cell0;
                if (P.ordSegs) for (i = 0; i < P.ordSegs.length; i++) if (P.ordSegs[i]!.body.shader === S.cell) P.ordSegs[i]!.body.shader = S.cell0;
                S.cellOn = false;
            }
            if (S.jellyOn && S.jelly0) {
                P.jellyFill.mesh.shader = S.jelly0;
                if (P.ordJSegs) for (i = 0; i < P.ordJSegs.length; i++) if (P.ordJSegs[i]!.fill.shader === S.jelly) P.ordJSegs[i]!.fill.shader = S.jelly0;
                S.jellyOn = false;
            }
        },
        /* drawPixiCellScene, before the packers: whether this frame packs orientations (_lm3dOnF =
         * this frame) because the variants can draw it; else why not (the frame is classic) */
        _lm3dPrep(P: LmPixiCellState, jelly: boolean): boolean {
            this._lm3dOnF = 0;
            this._lm3dText = 0;
            if (!defaultmapsettings.graphics3d) return false;
            var N = this._lm3dN || (this._lm3dN = { on: 0, classic: 0, ordered: 0, made: 0 });
            var why = '', S: LmPixiSphere3d | string = 'backend';
            if (!P.gl || P.lost || P.state !== 'ready' || !this._lmPixiActive()) why = 'backend';
            else if (typeof (S = this._lm3dMake(P)) === 'string') why = S;
            else {
                var rd = S.links ? this._lmVariantReady(P, S) : !S.fail && S.gen === (this._lmGlGen || 0) ? 1 : -1;
                why = rd < 0 ? 'shader' : !rd ? 'preparing' : jelly && !S.jelly ? 'shader' : '';
            }
            this._lm3dWhy = why;
            this._lm3dWhyF = this._jellyFrameId || 0;
            if (why) {
                N.classic++;
                /* once per page: the setting stays on, the cells are drawn classic */
                if (why === 'shader' && !this._lm3dNoted) {
                    this._lm3dNoted = true;
                    console.warn('[LegendMod] 3D Graphics: its programs could not be linked on this GPU; the cells are drawn classic');
                }
                return false;
            }
            // Removed ordinary cells use a circle even when their live body was a Jelly/Liquid
            // fan. Prelink their optional skin program for either live shape; failure is isolated.
            if (!defaultmapsettings.cellContours && P.fxQuad && P.fxDisc &&
                typeof lmSkinsShown === 'function' && lmSkinsShown() &&
                typeof this._lmPixiRemovedSphereReady === 'function') this._lmPixiRemovedSphereReady(P);
            if (defaultmapsettings.virusSpikes && !defaultmapsettings.jellyPhisycs &&
                defaultmapsettings.cellPhysicsMode !== 'liquid' && P.fxQuad && P.fxDisc &&
                typeof this._lmPixiRemovedVirusReady === 'function') this._lmPixiRemovedVirusReady(P);
            this._lm3dOnF = this._glSkinFrame || 0;
            return this._lm3dOnF > 0;
        },
        /* drawPixiCellScene, after the packers and the label pass, before the meshes are submitted:
         * the 3D program on the body (or jelly fill) mesh with the orientations of this frame. An
         * ordered frame (P7: transparency, shadows, the replay filter, marks over the cells) draws its
         * bodies 3D too: its body runs read the same instances and orientations (the cell arena's
         * a_orient, pointed at each run's first instance by _lmPxRunDraw), its jelly fill runs the
         * fill's vertices; its nicks are printed after the pass as in a normal frame (depth tested
         * against the bodies in front of them). An ordered frame that packed no body (#252 L3D-R22: every
         * cell on a raster slot of its own) draws no ball: not counted, lm3dState says 'idle' */
        _lm3dFrame(P: LmPixiCellState, jelly: boolean, ord: boolean, n: number): void {
            var S = P.lm3d, N = this._lm3dN!, i;
            if (!S || n <= 0 || this._lm3dOnF !== (this._glSkinFrame || 0)) return;
            if (jelly) {
                var jo = this._lm3dJO, ori = P.jellyFill.ori;
                if (!S.jelly || !jo || !ori) return;
                this._lmPixiJellyUpload(ori, jo, 0, (this._glJellyVertexCount || 0) * 4, P.jellyFill.geom);
                P.jellyFill.mesh.shader = S.jelly;
                if (ord && P.ordJSegs) for (i = 0; i < P.ordJSegs.length; i++) if (P.ordJSegs[i]!.fill.shader === S.jelly0) P.ordJSegs[i]!.fill.shader = S.jelly;
                S.jellyOn = true;
            } else {
                var co = this._lm3dCO;
                if (!co || !P.cellOri) return;
                if (P.cellOri.data !== co) P.cellOri.data = co;
                else if (n > 0) P.cellOri.update(n * 16);
                P.cells.shader = S.cell;
                if (ord) {
                    this._lm3dCellArena(P);
                    if (P.ordSegs) for (i = 0; i < P.ordSegs.length; i++) if (P.ordSegs[i]!.body.shader === S.cell0) P.ordSegs[i]!.body.shader = S.cell;
                }
                S.cellOn = true;
            }
            N.on++;
            if (ord) N.ordered++;
            this._lm3dWhy = '';
            this._lm3dDrawnF = this._jellyFrameId || 0;
            this._lm3dDrawnOrd = ord;
        },
        /* #252 L3D-I01: the cell scene of this frame was given up after _lm3dFrame (_lmPixiAbortCellScene:
         * a later failure of the scene or of its presentation; Canvas2D draws the frame): it is not
         * counted as drawn 3D, lm3dState says 'aborted'. The packers' and shadows' flag (_lm3dOnF) and
         * the setting are left alone */
        _lm3dAbort(): void {
            var f = this._jellyFrameId || 0, N = this._lm3dN;
            if (!N || !this._lm3dDrawnF || this._lm3dDrawnF !== f) return;
            this._lm3dDrawnF = 0;
            if (N.on > 0) N.on--;
            if (this._lm3dDrawnOrd && N.ordered > 0) N.ordered--;
            N.classic++;
            this._lm3dDrawnOrd = false;
            this._lm3dWhy = 'aborted';
            this._lm3dWhyF = f;
        },
        /* #252 L3D-R20: the PixiJS stage of this frame was not shown (its render failed, the context was lost, the
         * backend inactive or let go): food the 3D food program drew into it this frame was not drawn after all
         * (lm3dState food false). A cell scene given up alone (_lm3dAbort) keeps it: the food pass is shown on its own */
        _lm3dFoodUnshown(): void {
            if (this._lm3dFoodF === (this._jellyFrameId || 0)) this._lm3dFoodF = -1;
        },
        /* #252 L3D-R21: the PixiJS stage let go (_lmPixiDrop): nothing of it is drawn now (lm3dState on and food
         * false). This frame's 3D bodies set up but never presented (_lmPixiPresent stamps _lm3dShownF) are taken
         * back as _lm3dAbort does; a frame already presented stays counted, only no longer reported as drawn */
        _lm3dDrop(): void {
            var f = this._jellyFrameId || 0;
            this._lm3dFoodUnshown();
            if (!this._lm3dDrawnF || this._lm3dDrawnF !== f) return;
            if (this._lm3dShownF !== f) { this._lm3dAbort(); return; }
            this._lm3dDrawnF = 0;
            this._lm3dDrawnOrd = false;
            this._lm3dWhy = 'backend';
            this._lm3dWhyF = f;
        },
        /* the ordered runs' cell arena with the orientation stream (once: an attribute only the 3D
         * program reads; the classic one's vertex array leaves it out) */
        _lm3dCellArena(P: LmPixiCellState): void {
            var A = this._lmPixiCellArena(P);
            if (A.ext || !P.cellOri) return;
            A.geom.addAttribute('a_orient', { buffer: P.cellOri, format: 'float32x4', stride: 16, offset: 0, instance: true });
            A.ext = { buf: P.cellOri, name: 'a_orient', size: 4, stride: 16 };
        },
        /* The roll of a cell's ball, once per frame (_jellyFrameId) by the packer that draws it: the
         * drawn displacement of the cell since the last frame (its interpolated x, y: no camera, zoom,
         * cursor or screen value) turns the ball about the ground axis across it, angle = distance /
         * radius (the mean of the two frames' radii: a radius change alone turns nothing; at most
         * LM3D_SPIN radians a second, about 4.8 turns: a ball moving under 30 radii a second, every
         * walk and all but the first instants of a split or an eject, turns exactly; a tiny ball
         * flying faster turns at that rate, so its skin does not strobe. A rate, not a step per
         * frame: the same move turns a ball as far at 30, 60 or 144 frames a second). Ground frame: x right, y down,
         * z into the arena; a move (dx, dy) turns about (dy, -dx, 0) / d, so the top of the ball goes
         * the way the cell goes. The turn is composed onto the orientation quaternion (dq * q),
         * renormalised, w >= 0. A new life of the object (another id, reset), a cell not drawn the
         * frame before (off screen, another Multibox or Full Map copy drawn), a coordinate flip
         * (Rotate Map: LM._lmCoordRev, LM.vnr), a Replay Studio start, seek or stop
         * (window._lmReplayEpoch), no time or more than LM3D_GAP between the frames (a stall, a hidden
         * tab, a held frame) or a jump faster than a split flies (a teleport) turn nothing: the ball
         * continues from its new place. Replay pause/rebuild/reverse and rate transitions also hold
         * the turn; the angular cap uses playback-adjusted time. No relation to a split parent is guessed. #252 3D-01: q is the
         * roll since the life began (a new life: none); the ball shows the roll applied to the life's
         * own starting turn (a: _lm3dSeed, a well spread unit quaternion from the cell id and the
         * world key of the server address, so every observation of that cell on one server, Multibox
         * copies and Full Map sources included, starts alike and no random number is drawn), kept composed in p (x, y, z; w >= 0: _lm3dShow). State: one object
         * per cell object, made at its first 3D frame. */
        _lm3dRoll(cell: LmCell): LmRoll3d {
            var st = cell._lm3d, f = this._jellyFrameId || 0, LM = window.legendmod;
            if (!st) st = cell._lm3d = { id: -1, f: -1, b: 0, t: 0, x: 0, y: 0, r: 0, rev: 0, vnr: 0, ep: 0, rk: 1, qx: 0, qy: 0, qz: 0, qw: 1, s: false, jr: 0, jf: -1, np: false,
                ax: 0, ay: 0, az: 0, aw: 1, px: 0, py: 0, pz: 0, wk: 0 };
            /* the coordinate system the place is in: a Rotate Map flip (_lmCoordRev, the map's vnr) or
             * a Replay Studio start, seek or stop (_lmReplayEpoch) moves every cell without a move */
            var rev = LM ? (LM._lmCoordRev || 0) | 0 : 0, vnr = LM && Number.isFinite(LM.vnr) ? LM.vnr | 0 : 0, ep = window._lmReplayEpoch || 0;
            /* #252 L3D-R15: the world the turn belongs to (_lm3dWorld, the server address's key: every Multibox and Full
             * Map copy of one world shares it); a retained object whose world changed starts again as a new life there */
            var wk = this._lm3dWorld();
            /* (asked again in the same frame: the same object, life, world and coordinates, already stepped) */
            if (st.f === f && st.id === cell.id && st.rev === rev && st.vnr === vnr && st.ep === ep && st.wk === wk) return st;
            var now = LM && typeof LM._lmMoveT === 'number' ? LM._lmMoveT : Date.now();
            var x = cell.x, y = cell.y, r = cell.size, dt = (now - st.t) / 1000;
            // A replay pause, rebuild, reverse step or rate transition holds the turn and reanchors the sample.
            // The velocity guard and angular cap use replay seconds, not display seconds.
            var rk = 1, rs = window.LMReplayStudio, rc = rs && rs.core;
            if (rs && rc && rc.P.driving && typeof rs.isDriving === 'function' && rs.isDriving()) {
                var speed = rc.P.speed;
                rk = !window._lmReplayPaused && rc.P.playing && !rc.P.ff && rc.P.dir > 0 && Number.isFinite(speed) && speed > 0 ? speed : 0;
            }
            /* #252 L3D-R10: a Replay Studio start, seek or stop starts the roll again from the life's
             * starting turn, as a new life: the turn shown at a seek point is the same whatever was
             * played before (another history, speed or frame rate); from there it rolls with the drawn
             * moves. (Not a reconstruction of the roll the recorded game had up to that point.) */
            var fresh = st.id !== cell.id || st.ep !== ep || st.wk !== wk;
            if (st.id !== cell.id || st.ep !== ep || st.wk !== wk) {
                st.qx = st.qy = st.qz = 0;
                st.qw = 1;
                st.b = f;
                st.sx = st.sy = 0;
                if (cell.isVirus) st.virusPhase = 0;
                else this._lm3dSeed(st, cell.id);
            } else if (st.f === f - 1 && st.rev === rev && st.vnr === vnr && st.ep === ep && rk > 0 && st.rk === rk && dt > 0 && dt <= LM3D_GAP &&
                Number.isFinite(x) && Number.isFinite(y) && r > 0 && st.r > 0) {
                var dx = x - st.x, dy = y - st.y, d = Math.sqrt(dx * dx + dy * dy);
                /* (faster than 10000 units per recorded/live second: a jump, nothing turns) */
                var rollDt = dt * rk;
                if (d > 0 && d / rollDt <= 1e4) {
                    var a = d / ((st.r + r) * 0.5);
                    if (a > LM3D_SPIN * rollDt) a = LM3D_SPIN * rollDt;
                    // Spike rings spin about the viewing axis. Reuse the same movement,
                    // replay, teleport and frame guards as a rolling cell.
                    if (cell.isVirus) {
                        st.virusPhase = ((st.virusPhase || 0) + a) % (2 * Math.PI);
                    } else {
                        /* the travel axis (the launch stretch): a short average of the drawn directions */
                        var ux = dx / d, uy = dy / d, mx = (st.sx || 0) * 0.6 + ux * 0.4, my = (st.sy || 0) * 0.6 + uy * 0.4, ml = Math.sqrt(mx * mx + my * my);
                        if (ml > 0.05) { st.sx = mx / ml; st.sy = my / ml; } else { st.sx = ux; st.sy = uy; }
                        var h = a * 0.5, sn = Math.sin(h) / d, c = Math.cos(h), ax = dy * sn, ay = -dx * sn;
                        var qx = st.qx, qy = st.qy, qz = st.qz, qw = st.qw;
                        var nw = c * qw - ax * qx - ay * qy, nx = c * qx + ax * qw + ay * qz, ny = c * qy + ay * qw - ax * qz, nz = c * qz + ax * qy - ay * qx;
                        var l = Math.sqrt(nw * nw + nx * nx + ny * ny + nz * nz);
                        if (l > 0 && Number.isFinite(l)) {
                            if (nw < 0) l = -l;
                            st.qx = nx / l; st.qy = ny / l; st.qz = nz / l; st.qw = nw / l;
                        }
                    }
                }
            }
            st.id = cell.id;
            if (st.fadeGen !== undefined) st.fadeGen = undefined;
            st.f = f;
            st.t = now;
            st.x = x;
            st.y = y;
            st.r = r;
            st.rev = rev;
            st.vnr = vnr;
            st.ep = ep;
            st.rk = rk;
            if (!cell.isVirus) this._lm3dShow(st);
            else this._lm3dMother(cell, st, now, dt);
            this._lm3dAnti(cell, st, now, dt, rk, fresh);
            return st;
        },
        /* #252 mother virus: in a 3D frame of Experimental a virus of the mother class (_lmMotherVirus, #275) has a beat
         * (_lm3dMotherBeat in st.mb; st.mz is set while it is one) and keeps its eat pulse time set, so every reader of the
         * body radius (_lmEatPulseK) follows it; a jelly virus takes the beat in its perimeter, its spike height and its surface. */
        _lm3dMother(cell: LmCell, st: LmRoll3d, now: number, dt: number): void {
            var LM = window.legendmod;
            if (cell._lmMotherVirus === true && LM && LM.gameMode === ':experimental') {
                st.mb = _lm3dMotherBeat(st, +cell.id || 0, cell.size, now, dt);
                cell._eatPulseTime = Date.now();
            } else if (st.mz !== undefined) {
                st.mz = undefined; st.mb = st.mf = 0;
                cell._eatPulseTime = 0;
            }
        },
        /* #252 section 7: the anti level of a ball, 0 .. 1 in st.ak, which the 3D cell program draws as cracks
         * (w 1 + 0.4 * ak; the shader's body-space Voronoi network). FFA and Experimental only; viruses, ejected mass
         * and every other mode stay at 0. Source of the ratio r of the cell's decay to its normal decay:
         * - your own cell in Legend World: the server's exact LM.decayInfo.multiplier / 100;
         * - any other cell (agar.io, other players): its measured loss. A window of about 1 s of the drawn mass
         *   (size^2 / 100) per cell: the rate = loss / mean mass / window, over the learned normal rate of the
         *   frame-by-frame cells that are not anti (st.ar = rate / the normal rate, _lm3dAnt.bl: an EMA of the positive rates below
         *   1.6 times itself, from 0.2 percent a second; a window with no change in the drawn mass, small cells and integer sizes, teaches nothing). A frame with any gain, or a drop over 0.4 percent in one
         *   frame (an eject, split, eat or pop), restarts the window and a gain also clears the ratio; a ratio is dropped
         *   after 4 s without a clean window. No other data is used, no server value is invented.
         * The level: _lm3dAntiMap(r) with hysteresis (on above 1.4, off below 1.2, at least 0.08 while on), then an EMA
         * (about 0.8 s up, 0.9 s down: the cracks close in about 2.5 s). A new life, replay seek, speed change or a gap
         * of over 0.5 s restarts the state. One pass per cell per frame, no allocation. */
        _lm3dAnti(cell: LmCell, st: LmRoll3d, now: number, dt: number, rk: number, fresh: boolean): void {
            var LM = window.legendmod, mode = LM ? LM.gameMode : '';
            if (cell.isVirus || cell.isEjected || (mode !== ':ffa' && mode !== ':experimental')) { if (st.ak) st.ak = 0; st.am = 0; return; }
            var m = cell.size * cell.size / 100, A = this._lm3dAnt || (this._lm3dAnt = { bl: 0.002 });
            var gap = now - (st.ap || 0);
            if (fresh || rk !== 1 || gap > 500 || !(st.am! > 0) || !(m > 0)) {
                st.ak = 0; st.ah = 0; st.ar = 0; st.am = m; st.at = now; st.pm = m; st.aT = now; st.ap = now;
                return;
            }
            var di = LM!.decayInfo, ratio = st.ar || 0;
            if (cell.isPlayerCell && LM!.isLegendWorld && di && di.active && (di.multiplier || 0) > 0) {
                ratio = (di.multiplier || 0) / 100;
                st.aT = now;
            } else {
                var step = st.pm! - m;
                if (step < -0.0003 * m) { st.am = m; st.at = now; ratio = st.ar = 0; st.aT = now; }
                else if (step > 0.004 * m) { st.am = m; st.at = now; }
                else if (now - st.at! >= 1000) {
                    var w = (now - st.at!) / 1000, rate = (st.am! - m) / (0.5 * (st.am! + m) * w);
                    if (rate > 0 && rate < 1.6 * A.bl) { A.bl += 0.02 * (rate - A.bl); if (A.bl < 0.0005) A.bl = 0.0005; else if (A.bl > 0.01) A.bl = 0.01; }
                    ratio = st.ar = rate / A.bl;
                    st.am = m; st.at = now; st.aT = now;
                } else if (now - st.aT! > 4000) ratio = st.ar = 0;
            }
            st.pm = m;
            var h = this._lm3dAntiHold(st.ah || 0, ratio);
            st.ah = h;
            var target = h ? Math.max(0.08, this._lm3dAntiMap(ratio)) : 0, ak = st.ak || 0;
            var dtf = dt < 0 ? 0 : dt > 0.25 ? 0.25 : dt;
            ak += (target - ak) * (1 - Math.exp(-dtf / (target > ak ? 0.8 : 0.9)));
            st.ak = ak < 0.004 && target === 0 ? 0 : ak > 1 ? 1 : ak;
            st.ap = now;
        },
        /* the anti level of a decay ratio r (monotonic, continuous): 0 up to 1.3 times normal, 0.3 at 2, 0.65 at 4, 1 from 8 */
        _lm3dAntiMap(r: number): number {
            if (!(r > 1.3)) return 0;
            if (r < 2) return 0.3 * (r - 1.3) / 0.7;
            if (r < 4) return 0.3 + 0.35 * (r - 2) / 2;
            if (r < 8) return 0.65 + 0.35 * (r - 4) / 4;
            return 1;
        },
        /* the hysteresis of the level: on above 1.4 times normal, off below 1.2 (1 on, 0 off) */
        _lm3dAntiHold(on: number, r: number): number {
            return on ? (r < 1.2 ? 0 : 1) : (r > 1.4 ? 1 : 0);
        },
        /* #252 3D-01: the starting turn of a life (st.a*) from its cell id and its world: three uniform
         * numbers of an integer hash (lowbias32) of the id XOR the world key (_lm3dWorld, L3D-R11),
         * Shoemake's uniform unit quaternion of them, w >= 0. The same id on the same server address always
         * gives the same turn (no random number: replays and Multibox copies agree; two runs of a server at
         * one address are one world, a known limit);
         * neighbouring ids give unrelated turns. An id that is not a finite number starts upright */
        _lm3dRemovedTurn(cell: LmCell): LmRoll3d | null {
            // No roll step during the eat/shrink animation. Only a turn from an actually
            // presented live 3D frame, or the already frozen turn of this removed life.
            var st = cell._lm3d, LM = window.legendmod, gen = this._lmGlGen || 0;
            if (!cell.removed || !st || st.id !== cell.id || st.ep !== (window._lmReplayEpoch || 0) ||
                st.wk !== this._lm3dWorld() || st.rev !== (LM ? (LM._lmCoordRev || 0) | 0 : 0) ||
                st.vnr !== (LM && Number.isFinite(LM.vnr) ? LM.vnr | 0 : 0) ||
                !Number.isFinite(st.px) || !Number.isFinite(st.py) || !Number.isFinite(st.pz) ||
                st.px * st.px + st.py * st.py + st.pz * st.pz > 1.000001) return null;
            if (st.fadeGen !== undefined) return st.fadeGen === gen ? st : null;
            return st.f > 0 && st.f === this._lm3dShownF && st.f === this._lm3dDrawnF ? st : null;
        },
        _lm3dSeed(st: LmRoll3d, id: CellId | number): void {
            var n = +id;
            /* (L3D-R15: the world of this start) */
            st.wk = this._lm3dWorld();
            if (!Number.isFinite(n)) { st.ax = st.ay = st.az = 0; st.aw = 1; return; }
            /* #252 L3D-R11: the id within its server (the world key of _lm3dWorld): every connection to one
             * server (Multibox units, Full Map sources) shares its ids, so its copies agree; the same id on
             * another server is another life and gets another turn */
            var h = ((Math.floor(n) % 4294967296) ^ st.wk) >>> 0, k = this._lm3dU || (this._lm3dU = [0, 0, 0]);
            for (var i = 0; i < 3; i++) {
                h = (h + 0x9e3779b9) >>> 0;
                var z = h;
                z = Math.imul(z ^ (z >>> 16), 0x7feb352d);
                z = Math.imul(z ^ (z >>> 15), 0x846ca68b);
                z = (z ^ (z >>> 16)) >>> 0;
                k[i] = z / 4294967296;
            }
            var s1 = Math.sqrt(1 - k[0]!), s2 = Math.sqrt(k[0]!), t1 = 2 * Math.PI * k[1]!, t2 = 2 * Math.PI * k[2]!;
            var x = s1 * Math.sin(t1), y = s1 * Math.cos(t1), zq = s2 * Math.sin(t2), w = s2 * Math.cos(t2);
            if (w < 0) { x = -x; y = -y; zq = -zq; w = -w; }
            st.ax = x; st.ay = y; st.az = zq; st.aw = w;
        },
        /* #252 L3D-R11: the world key of the seeds, an FNV-1a hash of the server address (legendmod.ws; a
         * replay its own fixed address), kept until the address changes; 0 without an address (the seeds
         * of before) */
        _lm3dWorld(): number {
            var LM = window.legendmod, ws = LM && typeof LM.ws === 'string' ? LM.ws : '';
            if (this._lm3dWs !== ws) {
                var h = 0;
                if (ws) {
                    h = 2166136261;
                    for (var i = 0; i < ws.length; i++) h = Math.imul(h ^ ws.charCodeAt(i), 16777619);
                    h >>>= 0;
                }
                this._lm3dWs = ws;
                this._lm3dWk = h;
            }
            return this._lm3dWk || 0;
        },
        /* the shown turn p: the roll q applied after the life's starting turn a (q * a), w >= 0 */
        _lm3dShow(st: LmRoll3d): void {
            var qx = st.qx, qy = st.qy, qz = st.qz, qw = st.qw, ax = st.ax, ay = st.ay, az = st.az, aw = st.aw;
            var w = qw * aw - qx * ax - qy * ay - qz * az;
            var x = qw * ax + qx * aw + qy * az - qz * ay;
            var y = qw * ay - qx * az + qy * aw + qz * ax;
            var z = qw * az + qx * ay - qy * ax + qz * aw;
            if (w < 0) { x = -x; y = -y; z = -z; }
            st.px = x; st.py = y; st.pz = z;
        },
        /* A split piece takes its parent's turn (mergetimer.js: the pieces of a confirmed own split or
         * pop whose group has one parent, main or Multibox unit), then rolls on its own. Only a piece
         * not drawn yet or born within the last 2 frames (it is drawn as a new ball at most that
         * long: no visible jump later), from a parent whose turn belongs to its life; the piece's
         * place is taken at its next drawn frame, so the inheritance itself turns nothing */
        _lm3dInherit(piece: LmCell, parent: LmCell): void {
            if (!defaultmapsettings.graphics3d || !piece || !parent || piece === parent) return;
            var ps = parent._lm3d, f = this._jellyFrameId || 0, ep = window._lmReplayEpoch || 0;
            /* #252 L3D-R14: only a turn of the current replay epoch and world (the parent stepped since the last seek
             * and world change); an older one is not carried into this epoch: the piece starts at its own turn */
            if (!ps || ps.id !== parent.id || ps.f < f - 2 || ps.ep !== ep || ps.wk !== this._lm3dWorld()) return;
            var st = piece._lm3d;
            /* #252 L3D-R16: a piece's state of another replay epoch or world is a life that is over (_lm3dRoll would
             * start it again): a new life here, born now, so its old birth frame never refuses the parent's turn;
             * a piece of this epoch and world born more than 2 frames ago keeps its own turn */
            var old = !!st && (st.id !== piece.id || st.ep !== ep || st.wk !== ps.wk);
            if (st && !old && f - st.b > 2) return;
            if (!st) st = piece._lm3d = { id: -1, f: -1, b: 0, t: 0, x: 0, y: 0, r: 0, rev: 0, vnr: 0, ep: 0, rk: 1, qx: 0, qy: 0, qz: 0, qw: 1, s: false, jr: 0, jf: -1, np: false,
                ax: 0, ay: 0, az: 0, aw: 1, px: 0, py: 0, pz: 0, wk: 0 };
            if (old || st.id !== piece.id) { st.id = piece.id; st.f = -1; st.b = f; }
            /* (the turn belongs to this replay epoch: L3D-R10 starts it again only at the next seek) */
            st.ep = ep;
            st.wk = ps.wk;
            /* (#252: the parent's starting turn too: the piece shows exactly the parent's turn) */
            st.qx = ps.qx; st.qy = ps.qy; st.qz = ps.qz; st.qw = ps.qw;
            st.ax = ps.ax; st.ay = ps.ay; st.az = ps.az; st.aw = ps.aw;
            this._lm3dShow(st);
        },
        /* the orientation array of the body mesh (4 floats per instance, made once for max instances) */
        _lm3dCells(max: number): Float32Array {
            var o = this._lm3dCO;
            if (!o || o.length < max * 4) o = this._lm3dCO = new Float32Array(max * 4);
            return o;
        },
        /* the orientation array of the jelly fill (4 floats per vertex, made for the fill's capacity) */
        _lm3dJelly(cap: number): Float32Array {
            var o = this._lm3dJO;
            if (!o || o.length < cap * 4) o = this._lm3dJO = new Float32Array(cap * 4);
            return o;
        },
        /* one body instance's orientation at o[k..k+3] (the cell rolled first): w 1 for a ball (its shown
         * turn, _lm3dShow; 1 + 0.4 * the anti level, _lm3dAnti), 2 for a virus (spike phase in x);
         * still: an animated skin (GIF, video, camera). #252 L3D-R12: it shows its varied, stable turn
         * and rolls like any skin (the requested default); only its nick stays upright on it (st.s,
         * render-pixi-text.js), so the name stays readable */
        _lm3dPut4(o: Float32Array, k: number, cell: LmCell, lit: boolean, still: boolean, jelly?: boolean): void {
            if (!lit) {
                var vst = this._lm3dRoll(cell);
                o[k] = vst.virusPhase || 0;
                o[k + 1] = o[k + 2] = 0;
                /* a mother virus (Experimental): w 2.25 + 0.5 * its beat (a normal virus: 2) */
                o[k + 3] = vst.mz !== undefined && !jelly ? 2.25 + 0.5 * (vst.mb || 0) : 2;
                return;
            }
            /* #252: ejected mass is an untextured lit ball: no art to roll, no turn and no state */
            if (cell.isEjected) {
                o[k] = o[k + 1] = o[k + 2] = 0;
                o[k + 3] = 1;
                return;
            }
            var st = this._lm3dRoll(cell);
            st.s = still;
            o[k] = st.px;
            o[k + 1] = st.py;
            o[k + 2] = st.pz;
            var w = 1 + LM3D_CRACK_W * (st.ak || 0);
            /* #252 section 7: the ball's own crack seed above the stretch, 4 * 4096 * seed (only while it has cracks) */
            if (w > 1) w += 16384 * this._lm3dCrackSeed(cell);
            /* #252 section 6: a launch or merge stretch, packed above the w of the ball: + 4 * (axis step * 16 + level 1 .. 15, + 2048 for a split piece: its tear seam),
             * the cell program's vertex stage unpacks it. A jelly body does not pack it (its perimeter is squeezed on the CPU,
             * _lm3dJellyStretch, which called _lm3dStretchSet before its fill) */
            if (!jelly) {
                var lv = this._lm3dStretchSet(cell, st);
                if (lv > 0) w += 4 * ((st.sa! & 127) * 16 + lv + (cell._lm3dAnK === 2 ? 2048 : 0));
            }
            o[k + 3] = w;
        },
        /* #252 section 7: a stable crack seed 0 .. 7 of a cell, from its id (no state, no attribute: it rides in the packed w) */
        _lm3dCrackSeed(cell: LmCell): number {
            return Math.imul(cell.id | 0, 0x9E3779B1) >>> 29;
        },
        /* #252 section 6: the directional stretch of a lit body this frame, in st.sq (the cross-axis scale, 1: none), st.sa (the
         * axis step, 0 .. 127 of a half turn) and st.sax / st.say (that axis); returns its level 0 .. 15 (0: none). The axis is
         * the body's own travel (a split launch) or the partner's direction (a merge). Reduced motion gives none (_lm3dStretchQ) */
        _lm3dStretchSet(cell: LmCell, st: LmRoll3d): number {
            st.sq = 1;
            if (!cell._lm3dAnK) return 0;
            var q = _lm3dStretchQ(cell, Date.now());
            if (!(q > 0.01)) return 0;
            var ax = cell._lm3dAnK === 3 ? cell._lm3dAnDx : st.sx || 0, ay = cell._lm3dAnK === 3 ? cell._lm3dAnDy : st.sy || 0;
            var lv = Math.round(q * 15);
            if (lv <= 0 || (ax === 0 && ay === 0)) return 0;
            var ang = Math.atan2(ay, ax);
            if (ang < 0) ang += Math.PI;
            st.sa = Math.round(ang / Math.PI * 128) & 127;
            st.sax = Math.cos(st.sa * Math.PI / 128); st.say = Math.sin(st.sa * Math.PI / 128);
            st.sq = 1 - _LM3D_STRETCH_MAX * lv / 15;
            return lv;
        },
        /* the cross-axis scale of the stretch a 3D body has this frame (1: none), for what is drawn around it */
        _lm3dSqK(cell: LmCell): number {
            var st = cell._lm3d;
            return st && st.sq !== undefined && st.f === (this._jellyFrameId || 0) && this._lm3dOnF && this._lm3dOnF === this._glSkinFrame ? st.sq : 1;
        },
        /* a jelly body's vertices v0 .. v1 - 1: those before fill (its contour ring) unlit (0), the fill's
         * (the centre at fill, then the outline) with the cell's turn (_lm3dPut4) and w
         * 1 + 1 / s, s the vertex's distance from the centre in skin radii (its uv in the fill's vertex
         * data d, stride floats each, at 2 and 3; at least 0.05): the fill program divides by s, so
         * the outline is the ball's rim wherever the membrane bulges or dents and the light and
         * the print follow it; the centre takes the outline's mean 1 / s. L3D-R07: a lit body keeps the
         * radius of the largest disc about its centre inside this frame's outline (the nearest outline
         * edge, in world units: tr is the skin radius; st.jr, frame st.jf), the ball its nick is
         * printed on (_lm3dNick), so the rolled nick stays inside a dented or squeezed membrane */
        _lm3dJellyPut(o: Float32Array, v0: number, fill: number, v1: number, cell: LmCell, lit: boolean, still: boolean, d: Float32Array, stride: number, tr: number, virusContour?: LmJellyPacked | null): void {
            var v, k;
            for (v = v0; v < fill; v++) o[v * 4] = o[v * 4 + 1] = o[v * 4 + 2] = o[v * 4 + 3] = 0;
            if (v1 <= fill) return;
            this._lm3dPut4(o, fill * 4, cell, lit, still, true);
            var qx = o[fill * 4]!, qy = o[fill * 4 + 1]!, qz = o[fill * 4 + 2]!, sum = 0;
            if (!lit) {
                /* #252: a virus: -w, and x, y, z its spike height in radii (the Virus spikes size, 0
                 * with them off), the outline's spike count and its radius in device pixels (the
                 * detail level of _lmGlsl3dVirus); negative w is -(1 + original membrane
                 * fraction) for the projected fan, -1 at the centre */
                var ds = defaultSettings, rr = cell.size > 0 ? cell.size : 1;
                qx = defaultmapsettings.virusSpikes ? Math.max(0, +ds.virusSpikesSize || 0) / rr * this._lm3dJellyBeatK(cell) : 0;
                qy = Math.floor(Math.max(rr - 2, 0) * Math.max(0.001, +ds.virusSpikesRatio || 0.46));
                // Store phase in the fractional part of the integer count. Leave
                // rounding headroom. The shader clamps counts above 28 anyway.
                qy = Math.min(qy, 1024) + o[fill * 4]! / (8 * Math.PI);
                qz = rr * this._lmJellyGlowPx();
                /* a mother virus (Experimental): z is -(floor(px) + 0.01 + 0.98 * its beat), the program's own surface and beat */
                var mst = cell._lm3d;
                if (mst && mst.mz !== undefined && mst.f === (this._jellyFrameId || 0)) qz = -(Math.floor(qz) + 0.01 + 0.98 * Math.min(1, mst.mb || 0));
            }
            /* (the outline's points in skin radii from the centre; the edge from the last to the first closes it) */
            var lk = (v1 - 1) * stride, lx = 2 * (d[lk + 2]! - 0.5), ly = 2 * (d[lk + 3]! - 0.5), m2 = Infinity;
            for (v = fill + 1; v < v1; v++) {
                k = v * stride;
                var u = d[k + 2]! - 0.5, w = d[k + 3]! - 0.5, s = 2 * Math.sqrt(u * u + w * w), inv = 1 / (s > 0.05 ? s : 0.05);
                sum += inv;
                /* (the centre's squared distance from the edge lx,ly .. ax,ay) */
                var ax = 2 * u, ay = 2 * w, ex = ax - lx, ey = ay - ly, ee = ex * ex + ey * ey;
                var t = ee > 0 ? -(lx * ex + ly * ey) / ee : 0;
                if (t < 0) t = 0; else if (t > 1) t = 1;
                var nx = lx + t * ex, ny = ly + t * ey, n2 = nx * nx + ny * ny;
                if (n2 < m2) m2 = n2;
                lx = ax; ly = ay;
                k = v * 4;
                o[k] = qx; o[k + 1] = qy; o[k + 2] = qz;
                o[k + 3] = lit ? 1 + inv : -(1 + (virusContour ? virusContour[(v - fill - 1) * 3 + 2]! : 1));
            }
            k = fill * 4;
            o[k] = qx; o[k + 1] = qy; o[k + 2] = qz;
            o[k + 3] = lit ? 1 + (v1 > fill + 1 ? sum / (v1 - fill - 1) : 1) : -1;
            var st = lit ? cell._lm3d : null;
            /* #252 section 7: the anti level of a lit ball, 1 .. 31 steps of 32 above w (the vertex stage unpacks it:
             * w - 1 is below 21 with the s floor, so the shape is unchanged; no step for 0) */
            var al = st && st.f === (this._jellyFrameId || 0) ? Math.round(Math.min(1, st.ak || 0) * 31) : 0;
            if (al > 0 && v1 > fill + 1) {
                for (v = fill; v < v1; v++) o[v * 4 + 3] += 32 * al + 1024 * this._lm3dCrackSeed(cell);
            }
            if (st) {
                var jr = Math.sqrt(m2) * tr;
                st.jr = v1 > fill + 2 && jr > 0 && Number.isFinite(jr) ? jr : 0;
                st.jf = st.f;
            }
        },
        /* device pixels per world unit of this frame (the jelly glow band's shift, _lmPixiVirusGlowShift) */
        _lmJellyGlowPx(): number {
            var P = this._lmPixi as LmPixiCellState | null | undefined, cw = P && P.canvas ? P.canvas.width : 0;
            return (this.scale || 1) * (cw > 0 ? cw / (this.canvasWidth || cw) : 1);
        },
        /* #233 GPU effects: cell shadows, the virus glow with the shadow offsets and the "Player 1 & 2"
         * glow of a normal (not ordered) PixiJS frame, drawn after every body by the depth test instead
         * of the Canvas2D order: each soft disc (_lmGlslSoftDisc with a depth, a_z) lies half a depth
         * step behind its cell (_lmCellPack's z: under its own body, over every cell before it, under
         * every cell after it, as the shadow Cell.draw casts before the body), and a glow over the body
         * (the multibox ring's, the labels') a quarter step in front of it. The virus shadow pictures
         * (_lmPixiVirusShadowPic: the outline, and with Virus glow the glow, as Canvas2D draws them) are
         * quads at their virus's depth. Without this pass (WebGPU, the canvas backend, a link failure)
         * the gate keeps those frames ordered (canUseWebGLScene). Differences from Canvas2D: the labels
         * (drawn after every body) are never under a later cell's shadow, and the glow of a glowing
         * cell's skin, ring and labels is the blur of its disc, ring and label block (_lmPixiGlowPut). */
        _lmPixiShadowOk(): boolean {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            return !!(P && P.cells && P.fxDisc && P.fxQuad && P.layers && P.layers.cells && P.shPass !== null && !P['linkFail']);
        },
        _lmPixiShadowMake(P: LmPixiCellState): LmPixiShadowPass | null {
            if (P.shPass !== undefined) return P.shPass;
            /* (DLM-R10: its programs did not link in this context generation: not built again in it) */
            if (P.shBad === (this._lmGlGen || 0)) return null;
            var X = window.PIXI as LmPixiApi | undefined;
            if (!X || !P.fxDisc || !P.fxQuad) return null;
            var G = this._lmGlslSoftDisc();
            var vs = G.vs.replace('in vec2 a_gradA;', 'in vec2 a_gradA;\n                in float a_z;')
                .replace('gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);', 'gl_Position = vec4(clipPos.x, -clipPos.y, a_z, 1.0);');
            if (vs.indexOf('in float a_z;') < 0 || vs.indexOf('-clipPos.y, a_z, 1.0)') < 0) {
                P.shPass = null;
                return null;
            }
            /* DLM-R07: built whole before anything joins the stage; a throw part way destroys what was
             * made and leaves no pass (null: the gate keeps its earlier ordered / Canvas2D rules) */
            /* DLM-R09: every resource this attempt makes, the programs and shaders too (each destroyed once,
             * the latest first; the shared fxQuad / fxDisc are not its own) */
            var made: { destroy(): void }[] = [], S: LmPixiShadowPass;
            var own = function <T extends { destroy(): void }>(o: T): T { if (made.indexOf(o) < 0) made.push(o); return o; };
            var undo = function () {
                for (var k = made.length - 1; k >= 0; k--) { try { made[k]!.destroy(); } catch (e2) { } }
                made.length = 0;
            };
            try {
                var data = new Float32Array(14 * 256);
                var buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
                made.push(buf);
                var at = function (offset: number, format: LmPixiWorldFormat) { return { buffer: buf, format: format, stride: 56, offset: offset, instance: true }; };
                var geom = new X.Geometry({
                    attributes: { a_unitPos: { buffer: P.fxQuad, format: 'float32x2' }, a_center: at(0, 'float32x2'), a_radius: at(8, 'float32'), a_color: at(12, 'float32x4'),
                        a_blur: at(28, 'float32'), a_grad: at(32, 'float32x3'), a_gradA: at(44, 'float32x2'), a_z: at(52, 'float32') },
                    topology: 'triangle-strip'
                });
                made.push(geom);
                geom.instanceCount = 0;
                /* its own program (PixiJS keeps one uniform sync function per program source) */
                var prog = own(new X.GlProgram({ vertex: vs + '\n/* lm-cell-shadow */\n', fragment: G.fs, name: 'lm-cell-shadow' }));
                var m = new X.Mesh({ geometry: geom, shader: own(new X.Shader({ glProgram: prog, resources: { lmDisc: P.fxDisc } })) });
                made.push(m);
                /* straight colour (the Canvas2D blend), depth tested (LESS) without writes */
                m.blendMode = 'normal-npm';
                var st = X.State.for2d();
                st.depthTest = true;
                st.depthMask = false;
                m.state = st;
                m.label = 'lm-cell-shadow';
                m.visible = false;
                var vir = new X.Container();
                made.push(vir);
                vir.label = 'lm-cell-shadow-virus';
                var V = this._lmGlslVirusQuad();
                var vProg = own(new X.GlProgram({ vertex: V.vs, fragment: V.fs, name: 'lm-cell-shadow-pic' }));
                S = {
                    O: { px: 1, sh: false, ring: false, shC: null, shBlur: 0, shOx: 0, shOy: 0, jelly: false },
                    data: data, buf: buf, geom: geom, mesh: m, n: 0, vir: vir, quads: [], qn: 0,
                    prog: prog, vProg: vProg,
                    ring: new Float32Array(9), vl: [],
                    /* (DLM-R10: not linked in any generation yet, _lmPixiShadowLinked) */
                    gen: -1, links: null, fail: false
                };
            } catch (e) {
                undo();
                P.shPass = null;
                return null;
            }
            /* after every body: the circle meshes and the jelly meshes (_lmPixiJellyBuild). DLM-R08: joining
             * the stage is part of the same attempt: a throw takes back what this attempt added (its two
             * nodes, its part) and destroys what it made, and the pass is null (the gate's earlier rules
             * this very frame, no new attempt) */
            var layer = P.layers.cells, pushed = false;
            try {
                layer.addChild(m);
                P.parts.push(m);
                pushed = true;
                layer.addChild(vir);
            } catch (e3) {
                if (pushed) { var pi = P.parts.lastIndexOf(m); if (pi >= 0) P.parts.splice(pi, 1); }
                for (var n of [vir, m]) { try { if (n.parent === layer) layer.removeChild(n); } catch (e4) { } }
                undo();
                P.shPass = null;
                return null;
            }
            P.shPass = S;
            return S;
        },
        /* DLM-R07: a frame needs the pass only for cell shadows that paint (_lmPixiShadowParams' O.sh) or
         * the "Player 1 & 2" glow (lmMbShadowOn); the gate's _glShadows and _glMbShadow are these */
        _lmPixiShadowNeed(): boolean {
            return (!!defaultmapsettings.showCellShadows && this._lmShadowSeen()) || this._lmArena3dReady() || (typeof lmMbShadowOn === 'function' && !!lmMbShadowOn());
        },
        /* the gate's (_gpuFx): the pass can draw this frame. Built on the first frame that needs it, here
         * before the frame's rules are chosen, so a failed build keeps this very frame on the earlier
         * rules with every effect; nothing of it is built while neither effect is on (DLM-R07) */
        _lmPixiShadowReady(need: boolean): boolean {
            if (!this._lmPixiShadowOk()) return false;
            if (!need) return true;
            var P = this._lmPixi as LmPixiCellState, S = this._lmPixiShadowMake(P);
            return !!S && this._lmPixiShadowLinked(P, S);
        },
        /* DLM-R10: a GlProgram is not a linked program. The pass is ready only once both of its programs
         * (the soft disc one and the virus picture one, drawn first by a later picture quad) are linked in
         * this context generation and handed to PixiJS, by the owner of the optional programs' links
         * (_lmVariantLink / _lmVariantReady, as Legend 3D's variants): PixiJS then never links them itself,
         * so a program this GPU rejects cannot fail the renderer (_lmPixiLinkWatch's P.linkFail, the
         * failure chain). Nothing waits: while they link (and while the context is lost) the frames keep
         * the gate's earlier rules with every effect; a link that fails retires the pass for this context
         * generation (_lmPixiShadowRetire: the earlier rules, the renderer kept), a restored context
         * links them again (a new generation) */
        _lmPixiShadowLinked(P: LmPixiCellState, S: LmPixiShadowPass): boolean {
            var gen = this._lmGlGen || 0, gl = P.gl;
            if (!S.links && S.gen === gen) return true;
            if (!gl || P.lost || this._lmRawGlLost(gl)) return false;
            if (S.gen !== gen) {
                /* (the first need, or a new generation: the programs PixiJS had went with the old context) */
                if (S.links) this._lmVariantUnlink(S, gl);
                S.fail = false;
                if (!this._lmVariantLink(gl, S, [S.prog, S.vProg])) {
                    if (!this._lmRawGlLost(gl)) this._lmPixiShadowRetire(P, gen);
                    return false;
                }
                P.rawGl = true;
            }
            /* (DLM-R12: an exception while asking or handing over is this optional pass's rejection, not the
             * renderer's: the pass retires below unless the context is lost) */
            var rd = -1;
            try { rd = this._lmVariantReady(P, S); } catch (e) { rd = -1; }
            if (rd > 0) return true;
            if (rd < 0) {
                /* (lost while linking is passing: linked again in the restored generation) */
                if (this._lmRawGlLost(gl)) { S.fail = false; S.gen = -1; }
                else this._lmPixiShadowRetire(P, gen);
            }
            return false;
        },
        /* DLM-R10: the pass whose programs did not link goes, with everything it made (its nodes off the
         * stage and the part list, each object destroyed once; the shared quad and disc stay), and is not
         * built again in this context generation (P.shBad); the renderer and the user's settings stay */
        _lmPixiShadowRetire(P: LmPixiCellState, gen: number): void {
            var S = P.shPass;
            P.shBad = gen;
            if (!S) return;
            /* (no pass: a later generation may build one, _lmPixiShadowMake) */
            delete P.shPass;
            if (S.links && P.gl) this._lmVariantUnlink(S, P.gl);
            /* (DLM-R11: a warm-up started before the pass existed or before this rule never keeps its programs) */
            if (typeof this._lmPixiWarmDrop === 'function') this._lmPixiWarmDrop(P as unknown as LmPixiInitState, [S.prog, S.vProg]);
            var list: (LmPixiDestroyable | null | undefined)[] = [];
            var off = function (n: LmPixiCellMesh | LmPixiWorldContainer) {
                try { if (n.parent) n.parent.removeChild(n); } catch (e) { }
                var pi = P.parts.indexOf(n as LmPixiWorldNode);
                if (pi >= 0) P.parts.splice(pi, 1);
            };
            for (var i = 0; i < S.quads.length; i++) {
                var q = S.quads[i];
                if (!q) continue;
                off(q.mesh);
                list.push(q.mesh, q.mesh.shader as unknown as LmPixiDestroyable, q.mesh.geometry as unknown as LmPixiDestroyable);
            }
            off(S.mesh);
            off(S.vir);
            list.push(S.mesh, S.mesh.shader as unknown as LmPixiDestroyable, S.geom as unknown as LmPixiDestroyable,
                S.buf as unknown as LmPixiDestroyable, S.vir as unknown as LmPixiDestroyable,
                S.prog as unknown as LmPixiDestroyable, S.vProg as unknown as LmPixiDestroyable);
            this._lm3dFree(list);
        },
        /* GLSL of a virus shadow picture at its virus's depth (_lmPixiShadowPass): the quad u_box (world
         * units) with the picture's premultiplied texels */
        _lmGlslVirusQuad(): LmGlslPair {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                uniform vec4 u_box;
                uniform float u_z;
                out vec2 v_uv;
                void main() {
                    v_uv = a_unitPos * 0.5 + 0.5;
                    vec2 clipPos = (mix(u_box.xy, u_box.zw, v_uv) - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, u_z, 1.0);
                }`,
                // i18n-ok: GLSL fragment shader (not UI copy)
                fs: `#version 300 es
                precision highp float;
                in vec2 v_uv;
                uniform sampler2D u_pic;
                out vec4 fragColor;
                void main() {
                    vec4 c = texture(u_pic, v_uv);
                    if (c.a < 0.002) discard;
                    fragColor = c;
                }`
            };
        },
        /* the next virus picture quad of the frame */
        _lmPixiShadowQuad(P: LmPixiCellState, S: LmPixiShadowPass, e: LmPixiVirusShadowPic, b: Float64Array, z: number): void {
            var X = window.PIXI as LmPixiApi, q = S.quads[S.qn];
            if (!q) {
                var u = new X.UniformGroup({ u_box: { value: new Float32Array(4), type: 'vec4<f32>' }, u_z: { value: 0, type: 'f32' } });
                var geom = new X.Geometry({ attributes: { a_unitPos: { buffer: P.fxQuad, format: 'float32x2' } }, topology: 'triangle-strip' });
                var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: S.vProg, resources: { lmDisc: P.fxDisc, lmPic: u, u_pic: e.src } }) });
                /* premultiplied texels (the canvas texture) */
                m.blendMode = 'normal';
                var st = X.State.for2d();
                st.depthTest = true;
                st.depthMask = false;
                m.state = st;
                m.label = 'lm-cell-shadow-pic';
                m.visible = false;
                S.vir.addChild(m);
                P.parts.push(m);
                q = S.quads[S.qn] = { mesh: m, u: u };
            }
            S.qn++;
            var res = q.mesh.shader.resources;
            if (res['u_pic'] !== e.src) res['u_pic'] = e.src;
            var box = q.u.uniforms.u_box;
            box[0] = b[0]; box[1] = b[1]; box[2] = b[2]; box[3] = b[3];
            q.u.uniforms.u_z = z;
            q.u.update();
            q.mesh.visible = true;
        },
        /* one soft disc instance (13 floats at D[p], _lmPixiShadowWrite's layout) at depth z */
        _lmPixiShadowNext(S: LmPixiShadowPass): number {
            if ((S.n + 1) * 14 > S.data.length) {
                var g = new Float32Array(S.data.length * 2);
                g.set(S.data);
                S.data = g;
            }
            return S.n++ * 14;
        },
        /* The "Player 1 & 2" glow of a GPU cell (lmMbShadowColor): Cell.draw sets a 40 canvas pixel shadow
         * in the profile colour after the body fill, so what it draws after it glows: the skin (a circular
         * cached skin: a disc around the body; a clipped one keeps its glow inside, under the skin), the
         * multibox ring and the nick and mass. Here the blurred disc behind the body, the blurred ring and
         * the blurred label block (its ink about a third of it) a quarter step in front. */
        _lmPixiGlowPut(S: LmPixiShadowPass, c: LmCell, rgba: number[], x: number, y: number, r: number, z: number, half: number, skin: number): void {
            var self = this, a = rgba[3];
            var put = function (cx: number, cy: number, rad: number, alpha: number, gx: number, gy: number, gz: number, zz: number) {
                var p = self._lmPixiShadowNext(S), D = S.data;
                D[p] = cx; D[p + 1] = cy; D[p + 2] = rad;
                D[p + 3] = rgba[0]; D[p + 4] = rgba[1]; D[p + 5] = rgba[2]; D[p + 6] = alpha;
                D[p + 7] = -1 - 40;
                D[p + 8] = gx; D[p + 9] = gy; D[p + 10] = gz; D[p + 11] = 1; D[p + 12] = 1;
                D[p + 13] = zz;
            };
            if (skin > 0) put(x, y, r, a * skin, 0, 0, 0, z + half);
            var R = S.ring;
            if (this._lmMbRingPut(c, R, 0, this.scale)) put(R[0], R[1], R[2], a * R[7], R[2] * R[3], 0, 0, z - half * 0.5);
            this._lmLabelExt2D(c);
            var w = this._lmExtW, h = this._lmExtH;
            /* (_lmGlslSoftDisc: shadow only, gradient z -3: a box of half sizes x, y) */
            if (w > 0 && h > 0) put(c.x, c.y, Math.max(w, h), a * 0.35, w, h, -3, z - half * 0.5);
        },
        /* the pass (see _lmPixiShadowOk) of a normal frame after its pack; true when the virus pictures
         * hold the glow of every virus (the glow pass is not drawn then) */
        _lmPixiShadowPass(cellsArray: ArrayLike<LmCell | null | undefined>, jelly: boolean): boolean {
            var P = this._lmPixi as LmPixiCellState | null | undefined;
            if (!P || !this._lmPixiShadowOk()) return false;
            /* (DLM-R07: not built while neither effect is on) */
            var S = P.shPass || (this._lmPixiShadowNeed() ? this._lmPixiShadowMake(P) : null);
            /* (DLM-R10: drawn only with both programs linked in this generation) */
            if (!S || !this._lmPixiShadowLinked(P, S)) return false;
            S.n = S.qn = 0;
            var O = S.O;
            this._lmPixiShadowParams(P, O);
            var glow = typeof lmMbShadowOn === 'function' && lmMbShadowOn();
            if (!O.sh && !glow) return false;
            this._lmPixiFxView(P as unknown as LmPixiFxBatchState);
            var len = cellsArray.length, half = len > 1 ? 0.445 / (len - 1) : 0.01;
            var d = P.cellData, jv = this.glJellyVertexData, js = this.glJellyStride;
            /* (#252: a 3D frame gives viruses their ground footprint disc, _lmPixiShadowDisc, and the glow pass) */
            var g3 = !!this._lm3dOnF && this._lm3dOnF === this._glSkinFrame;
            var sv = O.sv || (O.sv = new Float64Array(11)), vl = S.vl, vn = 0, pics = O.sh && !jelly && !g3;
            for (var i = 0; i < len; i++) {
                var c = cellsArray[i];
                if (!c || !c._webglRendered || c.removed || c.isFood) continue;
                var ci: number, jo = 0, x: number, y: number, r: number, z: number, vir: boolean, skin = 0;
                if (jelly) {
                    ci = c._lmJellyI === undefined ? -1 : c._lmJellyI;
                    if (!(ci >= 0)) continue;
                    jo = this.glJellyDrawStarts[ci] * js;
                    x = jv[jo]; y = jv[jo + 1]; z = jv[jo + 10]; r = c.size; vir = !!c.isVirus;
                } else {
                    ci = c._lmGpuI === undefined ? -1 : c._lmGpuI;
                    if (!(ci >= 0)) continue;
                    var o = ci * 10;
                    x = d[o]; y = d[o + 1]; r = d[o + 2]; z = d[o + 9]; vir = d[o + 7] < -1.5;
                    if (!vir && d[o + 7] >= 0) skin = d[o + 8];
                }
                if (O.sh && !c.isEjected) {
                    /* a virus of the circle batch: its picture, after the loop (all or none) */
                    if (pics && vir) vl[vn++] = c;
                    else if (this._lmPixiShadowDisc(O, ci, jo, x, y, r * Math.sqrt(this._lm3dSqK(c)), vir, sv)) {
                        var p = this._lmPixiShadowNext(S);
                        this._lmPixiShadowWrite(O, sv, S.data, p);
                        S.data[p + 13] = z + half;
                        if (sv[9] > 0) {
                            var pc = this._lmPixiShadowNext(S);
                            this._lmPixiShadowContactWrite(O, sv, S.data, pc);
                            S.data[pc + 13] = z + half;
                        }
                    }
                }
                if (glow && !vir) {
                    var col = lmMbShadowColor(c), rgba = col ? this._lmPixiRgba(col) : null;
                    if (rgba && rgba[3] > 0) this._lmPixiGlowPut(S, c, rgba, x, y, r, z, half, skin);
                }
            }
            /* the virus pictures: every one or none (then their discs, and the glow pass draws the glow) */
            var allPics = vn > 0;
            for (var k = 0; k < vn && allPics; k++) {
                var e = this._lmPixiVirusShadowPic(vl[k]!, P, O);
                if (!e) allPics = false;
                else this._lmPixiShadowQuad(P, S, e, O.vb!, (vl[k]!._webglZ || 0.5) + half);
            }
            if (!allPics) {
                for (var q = 0; q < S.qn; q++) S.quads[q]!.mesh.visible = false;
                S.qn = 0;
                for (var v = 0; v < vn; v++) {
                    var vc = vl[v]!, vo = (vc._lmGpuI || 0) * 10;
                    if (this._lmPixiShadowDisc(O, -1, 0, d[vo], d[vo + 1], d[vo + 2], true, sv)) {
                        var vp = this._lmPixiShadowNext(S);
                        this._lmPixiShadowWrite(O, sv, S.data, vp);
                        S.data[vp + 13] = d[vo + 9] + half;
                    }
                }
            }
            for (var w = 0; w < vn; w++) vl[w] = null;
            if (O.sh && !jelly) this._lmPixiVirusShadowSweep(P, false);
            if (S.n) {
                if (S.buf.data !== S.data) S.buf.data = S.data;
                else S.buf.update(S.n * 56);
                S.geom.instanceCount = S.n;
                S.mesh.visible = true;
            }
            return allPics;
        },
        _lmPixiVirusGlowShift(out: number[] | Float32Array, px: number): void {
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            var ds = typeof defaultSettings !== 'undefined' ? defaultSettings : null;
            var ox = 0, oy = 0;
            if (ms && ds && ms.showCellShadows && ms.virusGlow && px > 0 && Number.isFinite(px)) {
                ox = +(ds.cellShadowOffsetX || 0) / px;
                oy = +(ds.cellShadowOffsetY || 0) / px;
            }
            out[0] = Number.isFinite(ox) ? ox : 0;
            out[1] = Number.isFinite(oy) ? oy : 0;
        }
    });
    window._lmCore_render_pixi_cells = true;
})();
