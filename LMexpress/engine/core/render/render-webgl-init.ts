// @ts-check
/* render-webgl-init.js — Canvas sizing, WebGL grid & overlay canvas initialization.
 * Extracted from LMexpress/engine/ogario.v4.js drawRender (setCanvas..resizeCanvas).
 */
(function () {
    var LM = window.legendmod = /** @type {LmConnection} */ ((window.legendmod || {}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender = window.legendmod2 = /** @type {DrawRender} */ ((window.drawRender || {}) as DrawRender);
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(drawRender, {
        /*
         * GL state of the two contexts (gl: cells, skins, labels, rings; gridGl: grid, Expanding
         * Land map, food, helper rings, zone). Every draw pass starts with _lmGlPass, which sets
         * all the state the pass draws with: no pass keeps what the pass before it left.
         * Program, vertex array, the BLEND / DEPTH_TEST / CULL_FACE switches, blend function and
         * viewport are kept in one small cache per context (_lmGlSt); every change of them in the
         * render files goes through these functions, so a call that would set the value the
         * context already has is left out. The cache is forgotten when a context is made or
         * restored (initWebGL, initGridWebGL: a restored context is the same object, with the
         * default state) and after _lmSkinGpuPut (it saves and puts back the state itself).
         */
        _lmGlSt(gl) {
            var grid = gl === this.gridGl, st = grid ? this._lmGlStGrid : this._lmGlStMain;
            if (st && st.gl === gl) return st;
            st = { gl: gl, prog: undefined, vao: undefined, cap: {}, blend: -1, vw: -1, vh: -1, depthFunc: undefined, depthWrite: undefined };
            if (grid) this._lmGlStGrid = st;
            else this._lmGlStMain = st;
            return st;
        },
        /* forget what the cache knows of the context */
        _lmGlStReset(gl) {
            if (gl === this.gridGl) this._lmGlStGrid = null;
            else this._lmGlStMain = null;
        },
        /*
         * The gridGl members reset together (_lmGlDispose) by the context-loss and restore
         * handlers (initGridWebGL), a lazy rebuild and a failed build (ensureGridHelperRings,
         * ensureLegendWorldMapMaterialWebGL). grid: the context and the grid / zone pipeline;
         * retry: the contexts a lazy build failed on; rings: helper rings; elMap: Expanding Land
         * map material and food; elMapLoc: their uniform locations; elMapBytes: their GPU bytes.
         */
        _lmGlSets: {
            grid: ['gridGl', 'gridGlProgram', 'gridGlZoneProgram', 'gridGlVAO', 'gridGlZoneVAO', 'gridGlVBO'],
            retry: ['_gridHelperRingFail', '_elMapMaterialFail'],
            rings: ['_gridHelperRingContext', 'gridGlSolidRingProgram', 'gridGlSolidRingVAO', 'gridGlSolidRingInstanceVBO',
                'gridGlDashedRingProgram', 'gridGlDashedRingVAO', 'gridGlDashedRingInstanceVBO'],
            elMap: ['_elMapMaterialContext', 'gridGlMapMaterialProgram', 'gridGlMapMaterialVAO', 'gridGlMapMaterialVBO',
                'gridGlMapFoodProgram', 'gridGlMapFoodVAO', 'gridGlMapFoodQuadVBO', 'gridGlMapFoodInstanceVBO'],
            elMapLoc: ['grid_u_elMap_viewCenter', 'grid_u_elMap_viewScale', 'grid_u_elFood_viewCenter', 'grid_u_elFood_viewScale'],
            elMapBytes: ['_elMapTriangleGpuBytes', '_elMapFoodGpuBytes']
        },
        /* names set to null, zero (optional) to 0. gl: the context the objects belong to, whose
         * programs, vertex arrays and buffers (names ending in Program, VAO, VBO) are deleted
         * first, in the order named; null: nothing deleted (a lost context, or not built yet) */
        _lmGlDispose(gl, names, zero) {
            /* members chosen by name (LmGlMember: each holds a GL object, a context or null) */
            var self = /** @type {Record<string, unknown>} */ ((/** @type {unknown} */ (((this)) as unknown)) as Record<string, unknown>);
            names.forEach(function (n) {
                var v = self[n];
                if (gl && v) {
                    if (/Program$/.test(n)) gl.deleteProgram(/** @type {WebGLProgram} */ ((v) as WebGLProgram));
                    else if (/VAO$/.test(n)) gl.deleteVertexArray(/** @type {WebGLVertexArrayObject} */ ((v) as WebGLVertexArrayObject));
                    else if (/VBO$/.test(n)) gl.deleteBuffer(/** @type {WebGLBuffer} */ ((v) as WebGLBuffer));
                }
                self[n] = null;
            });
            if (zero) {
                zero.forEach(function (n) { self[n] = 0; });
            }
        },
        _lmGlProgram(gl, prog) {
            var st = this._lmGlSt(gl);
            if (st.prog === prog) return;
            gl.useProgram(prog);
            st.prog = prog;
        },
        _lmGlVao(gl, vao) {
            var st = this._lmGlSt(gl);
            if (st.vao === vao) return;
            gl.bindVertexArray(vao);
            st.vao = vao;
        },
        _lmGlCap(gl, cap, on) {
            var st = this._lmGlSt(gl);
            if (st.cap[cap] === on) return;
            if (on) gl.enable(cap);
            else gl.disable(cap);
            st.cap[cap] = on;
        },
        /* Depth write state persists even when DEPTH_TEST is disabled.
         * All raw renderer mask changes, including frame clears, go here. */
        _lmGlDepthMask(gl, write) {
            var st = this._lmGlSt(gl);
            if (st.depthWrite === write) return;
            gl.depthMask(write);
            st.depthWrite = write;
        },
        /* Only canonical raw-renderer uniform locations use this cache.
         * Locations are unique to a linked program. Weak keys do not retain
         * retired programs; the context reset discards the entire cache.
         * No PixiJS or external GL uniform writes are cached here. */
        _lmGlUniformSlot(gl, loc) {
            var st = this._lmGlSt(gl);
            if (!st.prog || !loc || typeof loc !== 'object') return undefined;
            var cache = st.uniforms || (st.uniforms = new WeakMap());
            var slot = cache.get(loc);
            if (!slot) {
                slot = { program: st.prog, kind: 0, x: 0, y: 0, z: 0 };
                cache.set(loc, slot);
            } else if (slot.program !== st.prog) {
                slot.program = st.prog;
                slot.kind = 0;
            }
            return slot;
        },
        _lmGlUniform1i(gl, loc, x) {
            var slot = this._lmGlUniformSlot(gl, loc);
            if (slot && slot.kind === 1 && Object.is(slot.x, x)) return;
            gl.uniform1i(loc, x);
            if (slot) { slot.kind = 1; slot.x = x; }
        },
        _lmGlUniform1f(gl, loc, x) {
            var slot = this._lmGlUniformSlot(gl, loc);
            if (slot && slot.kind === 2 && Object.is(slot.x, x)) return;
            gl.uniform1f(loc, x);
            if (slot) { slot.kind = 2; slot.x = x; }
        },
        _lmGlUniform2f(gl, loc, x, y) {
            var slot = this._lmGlUniformSlot(gl, loc);
            if (slot && slot.kind === 3 && Object.is(slot.x, x) && Object.is(slot.y, y)) return;
            gl.uniform2f(loc, x, y);
            if (slot) { slot.kind = 3; slot.x = x; slot.y = y; }
        },
        _lmGlUniform3f(gl, loc, x, y, z) {
            var slot = this._lmGlUniformSlot(gl, loc);
            if (slot && slot.kind === 4 && Object.is(slot.x, x) && Object.is(slot.y, y) && Object.is(slot.z, z)) return;
            gl.uniform3f(loc, x, y, z);
            if (slot) { slot.kind = 4; slot.x = x; slot.y = y; slot.z = z; }
        },
        /* Only explicit array-sampler draw bindings are cached. Raw uploads
         * invalidate these records; PixiJS owns its own context bindings.
         * Do not assume which texture unit is active after a skipped bind. */
        _lmGlBindDrawArray(gl, unit, tex) {
            var st = gl === this.gl ? this._lmGlSt(gl) : null;
            var bindings = st && (st.drawArrays || (st.drawArrays = new Map()));
            if (bindings && bindings.has(unit) && bindings.get(unit) === tex) return false;
            gl.activeTexture(unit);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
            if (bindings) bindings.set(unit, tex);
            return true;
        },
        _lmGlForgetDrawArrays(gl) {
            var st = this._lmGlStMain;
            if (st && st.gl === gl && st.drawArrays) st.drawArrays.clear();
        },
        _lmGlViewport(gl, w, h) {
            var st = this._lmGlSt(gl);
            if (st.vw === w && st.vh === h) return;
            gl.viewport(0, 0, w, h);
            st.vw = w;
            st.vh = h;
        },
        /* blend: 0 off; 1 on: a straight-alpha fragment (colour, alpha) over a premultiplied
         * canvas (gl and gridGl both are), colour SRC_ALPHA / ONE_MINUS_SRC_ALPHA and alpha ONE /
         * ONE_MINUS_SRC_ALPHA, which stores what Canvas2D source-over shows. (A gridGl that was
         * not premultiplied, blended SRC_ALPHA / ONE_MINUS_SRC_ALPHA, showed colour x alpha^3:
         * the Expanding Land zone almost invisible, translucent grid and rings much fainter.) */
        _lmGlBlend(gl, mode) {
            var st = this._lmGlSt(gl);
            this._lmGlCap(gl, gl.BLEND, mode > 0);
            if (!mode || st.blend === mode) return;
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            st.blend = mode;
        },
        /* The start of a draw pass on gl or gridGl: the whole canvas as viewport, the blend
         * (mode of _lmGlBlend), no face culling, the depth test (depthFunc 0: none; else that
         * test, with depth writes when depthWrite), program and vertex array. Textures, buffers
         * and uniforms are the pass's own. */
        _lmGlPass(gl, prog, vao, blend, depthFunc, depthWrite) {
            var c = gl === this.gridGl ? this.gridCanvas : this.glCanvas;
            if (c) this._lmGlViewport(gl, c.width, c.height);
            this._lmGlBlend(gl, blend);
            this._lmGlCap(gl, gl.CULL_FACE, false);
            this._lmGlCap(gl, gl.DEPTH_TEST, depthFunc > 0);
            if (depthFunc) {
                var st = this._lmGlSt(gl);
                if (st.depthFunc !== depthFunc) {
                    gl.depthFunc(depthFunc);
                    st.depthFunc = depthFunc;
                }
                this._lmGlDepthMask(gl, !!depthWrite);
            }
            this._lmGlProgram(gl, prog);
            this._lmGlVao(gl, vao);
        },
        /* A gridGl pass draws only with a positive finite camera scale and canvas size. */
        _lmGridGlView(scale, width, height) {
            return Number.isFinite(scale) && scale > 0 &&
                Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
        },
        setCanvas() {
            /* #canvas: the game's canvas element of the page */
            this.canvas =
                /** @type {HTMLCanvasElement | null} */ ((document.getElementById(
                    'canvas'
                )) as HTMLCanvasElement | null);

            if (!this.canvas) {
                return;
            }

            this.ctx =
                this.canvas.getContext(
                    '2d'
                );
            if (!this.ctx) return;

            /*
             * PixiJS (the default renderer) wanted with WebGL acceleration on: its load starts now
             * and no custom WebGL renderer is set up; Canvas2D draws until PixiJS is adopted
             * (_lmPixiBoot, render-pixi-init.js, #74 B3). #canvas is transparent over the
             * background canvas, as initWebGL leaves it.
             */
            var pixiBoot = typeof this._lmPixiBoot === 'function' && this._lmPixiBoot();
            if (pixiBoot) {
                this.canvas.style.background = 'transparent';
            } else {
                /*
                 * Main WebGL:
                 * cells / skins / GPU world primitives (PixiJS not wanted, or WebGL acceleration
                 * off). PixiJS turned on later loads beside it and takes its place (_lmPixiTick).
                 */
                this.initWebGL();

                /*
                 * Dedicated WebGL background-grid renderer.
                 *
                 * The grid MUST NOT share the main WebGL DOM canvas because
                 * the main GL canvas must remain above legacy Canvas2D world
                 * objects.
                 */
                this.initGridWebGL();
            }

            /*
             * Creates:
             *
             * backgroundCanvas
             * overlayCanvas
             *
             * and assigns deterministic z-order to every renderer.
             */
            this.initOverlayCanvas();
            this.resetDeathScreen();

            this.canvas.onmousemove =
                function (event) {
                    /* phones: the browser's emulated mousemove after a tap does not move the
                     * cursor (LMmobile.js lmIsEmulatedMouse); a real mouse and the joystick do */
                    if (window.LM_IS_MOBILE && (typeof window.lmIsEmulatedMouse === 'function' ? window.lmIsEmulatedMouse(event) : event.isTrusted)) return;
                    LM.clientX =
                        event.clientX;

                    LM.clientY =
                        event.clientY;

                    LM.getCursorPosition();
                };
        },

        /* Grid context recovery (independent of the main gl: its context, generation and skin,
         * text and cell resources are never touched here). _lmGridForget drops every gridGl
         * member of a lost or retired context (no delete calls: those objects are gone or go with
         * the context): grid / zone pipeline, retry latches, helper rings, Expanding Land map and
         * food, the food list slots and the grid GL state cache. */
        _lmGridForget() {
            var S = this._lmGlSets;
            this._lmGlDispose(null, S.grid);
            this._lmGlDispose(null, S.retry);
            this._lmGlDispose(null, S.rings);
            this._lmGlDispose(null, S.elMap, S.elMapBytes);
            this._lmGlDispose(null, S.elMapLoc);
            this._lmFoodGl = null;
            this._lmGlStGrid = null;
        },
        /* the grid canvas c lost its context: forget its members once per loss (a repeated loss
         * event or poll is ignored), hide it and keep it for its restore. false: not the grid canvas */
        _lmGridMarkLost(c) {
            if (!c || this.gridCanvas !== c) return false;
            if (this._lmGridLostCanvas !== c) {
                this._lmGridLostCanvas = c;
                this._lmGridForget();
                c.style.display = 'none';
                console.warn('[LegendMod Grid WebGL] Context lost');
            }
            return true;
        },
        /* a grid build that failed in a context that is not lost: the canvas is retired (members
         * forgotten, removed from the page, its own context let go); Canvas2D draws what it drew.
         * Never the main gl or a PixiJS context. */
        _lmGridRetire(c, gl) {
            if (!c || this.gridCanvas !== c) return;
            (this as unknown as { gridCanvas: HTMLCanvasElement | null }).gridCanvas = null;
            this._lmGridLostCanvas = null;
            this._lmGridForget();
            try {
                c.style.display = 'none';
                if (c.parentNode) c.parentNode.removeChild(c);
            } catch (e) { }
            try {
                if (gl && !gl.isContextLost()) {
                    var ext = gl.getExtension('WEBGL_lose_context');
                    if (ext) ext.loseContext();
                }
            } catch (e) { }
        },
        initGridWebGL() {
            /*
             * ============================================================
             * DEDICATED WEBGL2 GRID LAYER
             * ============================================================
             *
             * The grid is intentionally isolated from this.glCanvas.
             *
             * Final DOM order:
             *
             *   backgroundCanvas   custom image background
             *   gridCanvas         WebGL procedural grid
             *   canvas             Canvas2D world primitives
             *   glCanvas           WebGL cells / skins / text
             *   overlayCanvas      foreground/UI effects
             *
             * Therefore the grid can NEVER appear above:
             *
             *   food
             *   viruses
             *   opponent rings
             *   Canvas fallback cells
             *   WebGL cells
             *   map border
             *
             * merely because they use another rendering backend.
             */

            try {
                if (
                    !this.canvas ||
                    !this.canvas.parentNode
                ) {
                    return false;
                }

                if (!this.gridCanvas) {
                    var gridCanvas =
                        document.createElement(
                            'canvas'
                        );

                    gridCanvas.id =
                        'legendmod-webgl-grid';

                    gridCanvas.style.cssText =
                        'position:absolute;' +
                        'top:0;' +
                        'left:0;' +
                        'pointer-events:none;' +
                        'background:transparent;';

                    this.canvas.parentNode.appendChild(
                        gridCanvas
                    );

                    this.gridCanvas =
                        gridCanvas;

                    var self =
                        this;

                    /* one loss and one restore per real loss: repeated events are ignored; a canvas
                     * let go for PixiJS (_lmPixiAdopt) or retired is not this.gridCanvas: nothing to do */
                    gridCanvas.addEventListener(
                        'webglcontextlost',
                        function (event) {
                            if (gridCanvas !== self.gridCanvas) return;
                            event.preventDefault();
                            self._lmGridMarkLost(gridCanvas);
                        },
                        false
                    );

                    gridCanvas.addEventListener(
                        'webglcontextrestored',
                        function () {
                            if (gridCanvas !== self.gridCanvas || self._lmGridLostCanvas !== gridCanvas) return;
                            console.log(
                                '[LegendMod Grid WebGL] Context restored'
                            );
                            if (self.initGridWebGL()) {
                                self.initOverlayCanvas();
                                self.resizeCanvas();
                            }
                        },
                        false
                    );
                }

                /* a context found lost here (its event not seen yet): wait for its restore */
                if (this.gridGl && this.gridGl.isContextLost()) {
                    this._lmGridMarkLost(this.gridCanvas);
                    return false;
                }

                if (
                    this.gridGl &&
                    this.gridGlVBO &&
                    this.gridGlProgram &&
                    this.gridGlVAO &&
                    this.gridGlZoneProgram &&
                    this.gridGlZoneVAO
                ) {
                    return true;
                }

                var gl =
                    this.gridCanvas.getContext(
                        'webgl2',
                        {
                            alpha: true,
                            /* premultiplied, as the passes blend (_lmGlBlend 1) */
                            premultipliedAlpha: true,
                            antialias: false,
                            depth: false,
                            stencil: false,
                            preserveDrawingBuffer: false
                        }
                    );

                if (!gl) {
                    this._lmGridRetire(this.gridCanvas, null);
                    console.error(
                        '[LegendMod Grid WebGL] WebGL2 unavailable'
                    );

                    return false;
                }
                if (gl.isContextLost()) {
                    this._lmGridMarkLost(this.gridCanvas);
                    return false;
                }

                this.gridGl =
                    gl;
                /* a restored context is the same object, with the default state */
                this._lmGlStReset(gl);
                /* a new build of a live context (also the one after a restore): a loss from here on
                 * is a new loss, whose _lmGridMarkLost drops what this build made */
                this._lmGridLostCanvas = null;

                /*
                 * Keep TWO coordinate systems:
                 *
                 * v_gridPos:
                 *     wrapped coordinates for fract().
                 *     Small values prevent float32 precision loss.
                 *
                 * v_viewOffset:
                 *     world position relative to camera.
                 *     Used to clip against map bounds without sending huge
                 *     absolute coordinates into the fragment shader.
                 */

                var vertexSource = this._lmGlslGrid().vs;

                var fragmentSource = this._lmGlslGrid().fs;

                /* throws = true: it throws instead of returning null */
                var program =
                    /** @type {WebGLProgram} */ ((this._lmGlLinkProgram(gl, vertexSource, fragmentSource, 'Grid', true)) as WebGLProgram);

                this.gridGlProgram =
                    program;

                this.grid_u_viewScale =
                    gl.getUniformLocation(
                        program,
                        'u_viewScale'
                    );

                this.grid_u_gridPhase =
                    gl.getUniformLocation(
                        program,
                        'u_gridPhase'
                    );

                this.grid_u_gridSpacing =
                    gl.getUniformLocation(
                        program,
                        'u_gridSpacing'
                    );

                this.grid_u_gridScreenSpacing =
                    gl.getUniformLocation(
                        program,
                        'u_gridScreenSpacing'
                    );

                this.grid_u_gridColor =
                    gl.getUniformLocation(
                        program,
                        'u_gridColor'
                    );

                this.grid_u_mapBoundsRelative =
                    gl.getUniformLocation(
                        program,
                        'u_mapBoundsRelative'
                    );

                this.grid_u_mapCircle =
                    gl.getUniformLocation(
                        program,
                        'u_mapCircle'
                    );

                /*
                 * Fullscreen quad.
                 */
                var quad =
                    new Float32Array([
                        -1, -1,
                         1, -1,
                        -1,  1,
                         1,  1
                    ]);

                this.gridGlVBO =
                    gl.createBuffer();
                if (!this.gridGlVBO) throw new Error('Grid VBO allocation failed');

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.gridGlVBO
                );

                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    quad,
                    gl.STATIC_DRAW
                );

                this.gridGlVAO =
                    gl.createVertexArray();
                if (!this.gridGlVAO) throw new Error('Grid VAO allocation failed');

                this._lmGlVao(gl, this.gridGlVAO);

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.gridGlVBO
                );

                var positionLocation =
                    gl.getAttribLocation(
                        program,
                        'a_unitPos'
                    );

                if (
                    positionLocation <
                    0
                ) {
                    throw new Error(
                        'Grid a_unitPos unavailable'
                    );
                }

                gl.enableVertexAttribArray(
                    positionLocation
                );

                gl.vertexAttribPointer(
                    positionLocation,
                    2,
                    gl.FLOAT,
                    false,
                    0,
                    0
                );

                this._lmGlVao(gl, null);

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    null
                );

                /*
                 * ============================================================
                 * EXPANDING-LAND ZONE SHADER
                 * ============================================================
                 *
                 * Full-screen-quad approach:
                 *
                 *     VS emits a clip-space quad covering the viewport.
                 *     FS receives the world-space coordinate and evaluates
                 *     whether the fragment is inside the danger zone.
                 *
                 * One draw call, zero CPU geometry, no Canvas2D overlay.
                 */
                var zoneVsSource = `#version 300 es

                precision highp float;

                in vec2 a_unitPos;

                uniform vec2 u_viewCenter;
                uniform vec2 u_invViewScale;

                out vec2 v_worldPos;

                void main() {
                    /* clip Y is up, world Y is down: flip like every other gridGl/gl pass */
                    v_worldPos =
                        u_viewCenter +
                        vec2(a_unitPos.x, -a_unitPos.y) *
                        u_invViewScale;

                    gl_Position =
                        vec4(
                            a_unitPos,
                            0.0,
                            1.0
                        );
                }`;

                var zoneFsSource = `#version 300 es

                precision highp float;

                in vec2 v_worldPos;

                uniform vec2 u_zoneCenter;
                uniform float u_zonePrevHalf;
                uniform float u_zoneCurrHalf;
                uniform float u_zoneCurrentHalf;
                uniform float u_zonePhase;
                uniform float u_zoneProgress;
                uniform float u_time;

                out vec4 fragColor;

                void main() {
                    float dx =
                        v_worldPos.x -
                        u_zoneCenter.x;

                    float dy =
                        v_worldPos.y -
                        u_zoneCenter.y;

                    /*
                     * Radial distance: the Expanding Land map and its
                     * border are circular.
                     */
                    float distFromCenter =
                        length(
                            vec2(
                                dx,
                                dy
                            )
                        );

                    /*
                     * Smoothly interpolate from previous half-size to
                     * target half-size based on transition progress.
                     */
                    float targetHalf =
                        mix(
                            u_zonePrevHalf,
                            u_zoneCurrHalf,
                            clamp(
                                u_zoneProgress,
                                0.0,
                                1.0
                            )
                        );

                    /*
                     * u_zoneCurrentHalf = the CURRENT visible map border
                     * half-size. This defines the outer limit for contraction
                     * or the inner limit for expansion.
                     */
                    float currentHalf =
                        u_zoneCurrentHalf;

                    float pulse =
                        sin(
                            u_time *
                            3.0
                        ) *
                        0.5 +
                        0.5;

                    float baseAlpha;
                    vec3 baseColor;
                    float penetration;

                    if (
                        u_zonePhase <
                        1.5
                    ) {
                        /*
                         * ═══ EXPANSION (phase 1) ═══
                         *
                         * Shade the NEW territory being added:
                         *     target rect MINUS current rect
                         *
                         * Fragment must be:
                         *     inside target AND outside current
                         *
                         * Enhanced with a bright shockwave ring that
                         * sweeps from old border to new border.
                         */
                        bool inTarget =
                            distFromCenter <=
                            targetHalf;

                        bool inCurrent =
                            distFromCenter <=
                            currentHalf;

                        if (
                            !inTarget ||
                            inCurrent
                        ) {
                            discard;
                        }

                        penetration =
                            distFromCenter -
                            currentHalf;

                        /*
                         * Blue-cyan expansion glow with
                         * animated shockwave ring.
                         */
                        float bandWidth =
                            targetHalf - currentHalf;

                        /* Shockwave ring: bright band that travels
                         * from old edge toward new edge */
                        float ringPos =
                            currentHalf +
                            u_zoneProgress *
                            bandWidth;

                        float ringDist =
                            abs(distFromCenter - ringPos);

                        float ringWidth =
                            max(80.0, bandWidth * 0.08);

                        float ring =
                            smoothstep(
                                ringWidth,
                                0.0,
                                ringDist
                            );

                        /* Animated energy particles along the ring */
                        float angle = atan(dy, dx);
                        float sparkle =
                            sin(angle * 12.0 + u_time * 8.0) *
                            0.5 + 0.5;

                        baseColor =
                            mix(
                                vec3(0.13, 0.67, 1.0),
                                vec3(0.6, 0.9, 1.0),
                                ring * 0.7
                            );

                        baseAlpha =
                            0.04 +
                            pulse * 0.02 +
                            ring * (0.10 + sparkle * 0.04);
                    }
                    else {
                        /*
                         * ═══ CONTRACTION (phases 2-4) ═══
                         *
                         * Shade the DOOMED territory:
                         *     current rect MINUS target rect
                         *
                         * Fragment must be:
                         *     inside current AND outside target
                         */
                        bool inCurrent =
                            distFromCenter <=
                            currentHalf;

                        bool inTarget =
                            distFromCenter <=
                            targetHalf;

                        if (
                            !inCurrent ||
                            inTarget
                        ) {
                            discard;
                        }

                        penetration =
                            distFromCenter -
                            targetHalf;

                        if (
                            u_zonePhase >=
                            2.5
                        ) {
                            /*
                             * Danger / shrinking: red tint with
                             * animated radial scanlines + border ring.
                             */

                            /* Radial scanlines sweeping inward */
                            float angle = atan(dy, dx);
                            float scan =
                                sin(distFromCenter * 0.05 - u_time * 4.0) *
                                0.5 + 0.5;

                            /* Bright warning ring at the target edge */
                            float edgeDist =
                                abs(distFromCenter - targetHalf);
                            float edgeRing =
                                smoothstep(60.0, 0.0, edgeDist);

                            baseColor =
                                mix(
                                    vec3(0.9, 0.1, 0.1),
                                    vec3(1.0, 0.3, 0.1),
                                    edgeRing * 0.6
                                );

                            baseAlpha =
                                0.08 +
                                pulse * 0.04 +
                                scan * 0.03 +
                                edgeRing * (0.12 + pulse * 0.06);
                        }
                        else {
                            /*
                             * Warning: green-yellow tint with
                             * subtle animated hash pattern.
                             */

                            /* Subtle crosshatch pattern */
                            float hash =
                                sin(distFromCenter * 0.03 + u_time * 2.0) *
                                0.5 + 0.5;

                            baseColor =
                                vec3(
                                    0.27,
                                    0.87,
                                    0.4
                                );

                            baseAlpha =
                                0.06 +
                                pulse * 0.03 +
                                hash * 0.02;
                        }
                    }

                    /*
                     * Fade in from zero at the band edge over ~200
                     * world units so the overlay does not pop in harshly.
                     */
                    float edgeFade =
                        smoothstep(
                            0.0,
                            200.0,
                            penetration
                        );

                    fragColor =
                        vec4(
                            baseColor,
                            baseAlpha *
                            edgeFade
                        );
                }`;

                var zoneProgram =
                    this._lmGlLinkProgram(gl, zoneVsSource, zoneFsSource, 'Grid', true);

                if (!zoneProgram) {
                    throw new Error(
                        'Zone WebGL program creation failed'
                    );
                }

                this.gridGlZoneProgram =
                    zoneProgram;

                this.u_zone_viewCenter =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_viewCenter'
                    );

                this.u_zone_invViewScale =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_invViewScale'
                    );

                this.u_zone_zoneCenter =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_zoneCenter'
                    );

                this.u_zone_zonePrevHalf =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_zonePrevHalf'
                    );

                this.u_zone_zoneCurrHalf =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_zoneCurrHalf'
                    );

                this.u_zone_zoneCurrentHalf =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_zoneCurrentHalf'
                    );

                this.u_zone_zonePhase =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_zonePhase'
                    );

                this.u_zone_zoneProgress =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_zoneProgress'
                    );

                this.u_zone_time =
                    gl.getUniformLocation(
                        zoneProgram,
                        'u_time'
                    );

                /*
                 * Zone VAO reuses the same full-screen quad VBO as the
                 * grid (a_unitPos in [-1..+1]).
                 */
                this.gridGlZoneVAO =
                    gl.createVertexArray();
                if (!this.gridGlZoneVAO) throw new Error('Grid zone VAO allocation failed');

                this._lmGlVao(gl, this.gridGlZoneVAO);

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.gridGlVBO
                );

                var zonePositionLocation =
                    gl.getAttribLocation(
                        zoneProgram,
                        'a_unitPos'
                    );

                if (
                    zonePositionLocation <
                    0
                ) {
                    throw new Error(
                        'Zone a_unitPos unavailable'
                    );
                }

                gl.enableVertexAttribArray(
                    zonePositionLocation
                );

                gl.vertexAttribPointer(
                    zonePositionLocation,
                    2,
                    gl.FLOAT,
                    false,
                    0,
                    0
                );

                this._lmGlVao(gl, null);

                /*
                 * Helper rings and Expanding Land programs built with the
                 * context (also after a restore), not in the first frame
                 * that draws them: their compile waited for the GPU there.
                 */
                this.ensureGridHelperRings();
                this.ensureLegendWorldMapMaterialWebGL();

                /* lost while it was built: no success, its restore builds it again */
                if (gl.isContextLost()) {
                    this._lmGridMarkLost(this.gridCanvas);
                    return false;
                }
                this.gridCanvas.style.display = '';
                return true;
            }
            catch (error) {
                console.error(
                    '[LegendMod Grid WebGL] Initialization failed:',
                    error
                );

                /* lost: wait for the restore; else the failed grid canvas and its context are
                 * retired (Canvas2D draws the grid layers) */
                var failedGl = this.gridGl;
                if (failedGl && failedGl.isContextLost()) this._lmGridMarkLost(this.gridCanvas);
                else this._lmGridRetire(this.gridCanvas, failedGl);

                return false;
            }
        },

        /* GLSL of the grid program (gridGlProgram): shared by initGridWebGL and the PixiJS grid
         * quad (render-pixi-world.js) */
        _lmGlslGrid() {
            return {
                vs: `#version 300 es

                    precision highp float;

                    in vec2 a_unitPos;

                    uniform vec2 u_viewScale;
                    uniform vec2 u_gridPhase;

                    out vec2 v_gridPos;
                    out vec2 v_viewOffset;

                    void main() {
                        gl_Position =
                            vec4(
                                a_unitPos,
                                0.0,
                                1.0
                            );

                        vec2 worldOffset =
                            (
                                a_unitPos /
                                u_viewScale
                            ) *
                            vec2(
                                1.0,
                                -1.0
                            );

                        v_viewOffset =
                            worldOffset;

                        v_gridPos =
                            u_gridPhase +
                            worldOffset;
                    }`,
                fs: `#version 300 es

                    precision highp float;

                    in vec2 v_gridPos;
                    in vec2 v_viewOffset;

                    uniform float u_gridSpacing;
                    uniform float u_gridScreenSpacing;

                    uniform vec4 u_gridColor;

                    /*
                     * Map rectangle RELATIVE TO CAMERA:
                     *
                     * x = mapMinX - camX
                     * y = mapMinY - camY
                     * z = mapMaxX - camX
                     * w = mapMaxY - camY
                     */
                    uniform vec4 u_mapBoundsRelative;

                    /* 1.0 on Expanding Land: clip to the circle inscribed in the bounds */
                    uniform float u_mapCircle;

                    out vec4 fragColor;

                    void main() {
                        /*
                         * ====================================================
                         * MAP CLIPPING
                         * ====================================================
                         *
                         * The previous fullscreen WebGL shader painted grid
                         * outside the arena too.
                         *
                         * Canvas drawGrid() never did that: it filled only the
                         * actual LM map rectangle.
                         */

                        if (
                            v_viewOffset.x <
                                u_mapBoundsRelative.x ||
                            v_viewOffset.x >
                                u_mapBoundsRelative.z ||
                            v_viewOffset.y <
                                u_mapBoundsRelative.y ||
                            v_viewOffset.y >
                                u_mapBoundsRelative.w
                        ) {
                            discard;
                        }

                        if (
                            u_mapCircle >
                            0.5
                        ) {
                            vec2 mapCenterRel =
                                (
                                    u_mapBoundsRelative.xy +
                                    u_mapBoundsRelative.zw
                                ) *
                                0.5;

                            float mapRadius =
                                max(
                                    u_mapBoundsRelative.z -
                                        u_mapBoundsRelative.x,
                                    u_mapBoundsRelative.w -
                                        u_mapBoundsRelative.y
                                ) *
                                0.5;

                            if (
                                length(
                                    v_viewOffset -
                                    mapCenterRel
                                ) >
                                mapRadius
                            ) {
                                discard;
                            }
                        }

                        /*
                         * ====================================================
                         * FAR-ZOOM GRID LOD
                         * ====================================================
                         *
                         * Do NOT keep rendering a dense procedural grid until
                         * each grid square is only 1-3 screen pixels wide.
                         *
                         * At that density individual grid lines become
                         * sub-pixel and start producing moire / muddy patterns
                         * while zooming.
                         *
                         * Keep the grid completely unchanged at normal zoom,
                         * then smoothly fade it before it becomes too dense.
                         *
                         * >= 14 px per grid square : fully visible
                         *  6-14 px                  : smooth fade
                         * <= 6 px                   : invisible
                         *
                         * This affects ONLY far-zoom visibility.
                         * It does NOT change:
                         *
                         * - grid position
                         * - grid spacing
                         * - camera coordinates
                         * - line thickness
                         * - user grid color
                         * - user rgba alpha
                         * - fwidth anti-aliasing
                         */
                        float fadeAlpha =
                            smoothstep(
                                6.0,
                                14.0,
                                u_gridScreenSpacing
                            );

                        if (
                            fadeAlpha <=
                            0.001
                        ) {
                            discard;
                        }

                        /*
                         * Continuous grid coordinates.
                         *
                         * IMPORTANT:
                         * calculate derivatives BEFORE fract().
                         * fract() jumps from ~1 back to 0 at every grid line,
                         * which can make fwidth(fract(...)) unstable exactly
                         * where the antialiasing is needed.
                         */
                        vec2 gridUV =
                            v_gridPos /
                            max(
                                u_gridSpacing,
                                0.0001
                            );

                        /*
                         * Stable pixel footprint from the continuous UV.
                         */
                        vec2 aa =
                            max(
                                fwidth(
                                    gridUV
                                ),
                                vec2(
                                    0.000001
                                )
                            );

                        /*
                         * Wrapped position inside one grid square.
                         */
                        vec2 coord =
                            fract(
                                gridUV
                            );

                        vec2 distanceToLine =
                            min(
                                coord,
                                1.0 - coord
                            );

                        /*
                         * Bolder WebGL grid.
                         *
                         * Total line width = 3 world units.
                         * Keep user-selected gridColor and alpha untouched.
                         */
                        float halfLineWidth =
                            1.5 /
                            max(
                                u_gridSpacing,
                                0.0001
                            );

                        /*
                         * Lines thinner than a screen pixel shimmered ("shaking" grid)
                         * as the camera moved by fractions of a pixel. Keep at least
                         * ~1.5 px of footprint and dim the line by the same ratio, so
                         * the grid looks the same but no longer flickers (Delta fades
                         * its grid with zoom for the same reason).
                         */
                        vec2 lineHalf =
                            max(
                                vec2(halfLineWidth),
                                aa * 0.75
                            );
                        vec2 lineGain =
                            clamp(
                                vec2(halfLineWidth) / lineHalf,
                                0.0,
                                1.0
                            );
                        float verticalLine =
                            (
                                1.0 -
                                smoothstep(
                                    lineHalf.x -
                                        aa.x,
                                    lineHalf.x +
                                        aa.x,
                                    distanceToLine.x
                                )
                            ) *
                            lineGain.x;
                        float horizontalLine =
                            (
                                1.0 -
                                smoothstep(
                                    lineHalf.y -
                                        aa.y,
                                    lineHalf.y +
                                        aa.y,
                                    distanceToLine.y
                                )
                            ) *
                            lineGain.y;
                        float line =
                            max(
                                verticalLine,
                                horizontalLine
                            );

                        if (
                            line <=
                            0.001
                        ) {
                            discard;
                        }

                        fragColor =
                            vec4(
                                u_gridColor.rgb,
                                u_gridColor.a *
                                line *
                                fadeAlpha
                            );
                    }`
            };
        },
        initOverlayCanvas() {
            if (
                !this.canvas ||
                !this.canvas.parentNode
            ) {
                return;
            }

            var parent =
                this.canvas.parentNode;

            /*
             * ============================================================
             * BACKGROUND-ONLY CANVAS
             * ============================================================
             *
             * Custom background images used to be painted on this.canvas.
             * That canvas also contains world primitives, so it cannot be
             * placed below the grid without placing ALL Canvas objects below
             * the grid.
             *
             * Separate background ownership fixes that contradiction.
             */

            if (!this.backgroundCanvas) {
                var backgroundCanvas =
                    document.createElement(
                        'canvas'
                    );

                backgroundCanvas.id =
                    'legendmod-render-background';

                backgroundCanvas.style.cssText =
                    'position:absolute;' +
                    'top:0;' +
                    'left:0;' +
                    'pointer-events:none;' +
                    'background:transparent;';

                parent.insertBefore(
                    backgroundCanvas,
                    this.canvas
                );

                this.backgroundCanvas =
                    backgroundCanvas;

                this.backgroundCtx =
                    backgroundCanvas.getContext(
                        '2d'
                    );
            }

            if (!this.overlayCanvas) {
                var overlay =
                    document.createElement(
                        'canvas'
                    );

                overlay.id =
                    'legendmod-render-overlay';

                overlay.style.cssText =
                    'position:absolute;' +
                    'top:0;' +
                    'left:0;' +
                    'pointer-events:none;' +
                    'background:transparent;' +
                    'display:none;';

                parent.appendChild(
                    overlay
                );

                this.overlayCanvas =
                    overlay;

                this.overlayCtx =
                    overlay.getContext(
                        '2d'
                    );
            }

            /*
             * ============================================================
             * ABSOLUTE RENDER STACK
             * ============================================================
             *
             * LOWEST
             *
             *  body CSS background
             *  backgroundCanvas     custom background images
             *  gridCanvas           WEBGL GRID
             *  canvas               Canvas world objects
             *  glCanvas             WebGL world objects
             *  overlayCanvas        foreground/UI
             *
             * HIGHEST
             *
             * This is the key fix.
             */

            this.canvas.style.position =
                this.canvas.style.position ||
                'absolute';

            if (
                this._renderLayerZ ===
                null
            ) {
                var computedZ =
                    parseInt(
                        window
                            .getComputedStyle(
                                this.canvas
                            )
                            .zIndex,
                        10
                    );

                this._renderLayerZ =
                    Number.isFinite(
                        computedZ
                    )
                        ? computedZ
                        : 1;
            }

            var baseZ =
                this._renderLayerZ;

            if (this.backgroundCanvas) {
                this.backgroundCanvas.style.zIndex =
                    String(
                        baseZ
                    );
            }

            if (this.gridCanvas) {
                this.gridCanvas.style.zIndex =
                    String(
                        baseZ +
                        1
                    );
            }

            /*
             * ALL Canvas world primitives now physically sit above grid.
             */
            this.canvas.style.zIndex =
                String(
                    baseZ +
                    2
                );

            /*
             * Preserve the existing relationship:
             *
             * main GL world > Canvas world.
             *
             * We are NOT changing cell/virus architecture in this patch.
             */
            if (this.glCanvas) {
                this.glCanvas.style.zIndex =
                    String(
                        baseZ +
                        3
                    );
            }

            if (this.overlayCanvas) {
                this.overlayCanvas.style.zIndex =
                    String(
                        baseZ +
                        4
                    );
            }

            /*
             * World canvases themselves must never supply an opaque CSS
             * background because the real background belongs underneath grid.
             */
            this.canvas.style.background =
                'transparent';

            if (this.glCanvas) {
                this.glCanvas.style.background =
                    'transparent';
            }

            if (this.gridCanvas) {
                this.gridCanvas.style.background =
                    'transparent';
            }
        },

        _isCellInsideFrame(cell, padding) {
            if (!cell) return false;

            var viewScale = this.scale || 1;
            var halfW = this.canvasWidth / viewScale / 2 + (padding || 250);
            var halfH = this.canvasHeight / viewScale / 2 + (padding || 250);
            var radius = cell.size || 10;

            return !(
                cell.x + radius < this.camX - halfW ||
                cell.x - radius > this.camX + halfW ||
                cell.y + radius < this.camY - halfH ||
                cell.y - radius > this.camY + halfH
            );
        },

        /* WebGL acceleration off on this page: Settings (webgl2Acceleration) off, or ?renderer=canvas,
         * a Canvas2D page (_lmRendererQuery, render-pixi-init.js) that leaves the saved setting as it
         * is. Every "acceleration off" test asks this: no GPU frame, glCanvas hidden (_lmGlFrameStart),
         * no GPU food, lines or bubbles, PixiJS not loaded. */
        _lmGlOff() {
            return defaultmapsettings.webgl2Acceleration === false ||
                (typeof this._lmRendererQuery === 'function' && this._lmRendererQuery() === 'canvas');
        },

        canUseWebGLScene(
            cellsArray
        ) {
            /* once per rendered frame: skin layers drawn in this frame are never reused in it */
            this._glSkinFrame = (this._glSkinFrame || 0) + 1;
            /* no per-cell overlay marks until the cell loop below finds some */
            this._lmFgFxN = 0;
            /* the GL batch culls pad this while the Expanding Land deformation shows */
            var _glCullPad = this._lmDeformCullPad ? this._lmDeformCullPad() : 0;
            /* why this frame stays on Canvas2D, for the checks below that name one */
            this._lmGlFallback = '';
            /* set again by the first rule that keeps this frame on Canvas2D */
            this._lmGlWhy = this.GLW.WEBGL;

            /*
             * ================================================================
             * UNIFIED WEBGL WORLD ELIGIBILITY
             * ================================================================
             *
             * This function decides ONLY whether the detached WebGL world can
             * safely own the complete active-cell body layer for this frame.
             *
             * It does NOT implement:
             *
             *      cell rendering
             *      jelly rendering
             *      virus rendering
             *      skin rendering
             *
             * Those jobs belong to ONE authoritative function:
             *
             *      drawWebGLCellBatch(cellsArray)
             *
             *
             * Most importantly, there is NO:
             *
             *      expandingLand
             *      isLegendWorld
             *      serverType
             *      server URL
             *
             * selection here.
             *
             * Agar.io, Expanding Land, Agar2, ImSolo, Sigmally, etc. all enter
             * the SAME renderer.
             */
            this._webglBackgroundActive =
                false;


            /*
             * User explicitly disabled raw WebGL2 acceleration (or ?renderer=canvas: _lmGlOff).
             */
            if (
                this._lmGlOff()
            ) {
                return this._lmNoGL(this.GLW.OFF);
            }


            /*
             * Temporary GPU-failure cooldown.
             */
            if (
                this._webglDisabledUntil &&
                Date.now() <
                    this._webglDisabledUntil
            ) {
                return this._lmNoGL(this.GLW.RESET);
            }


            /*
             * The selected-cell ring: renderFrame strokes it
             * (drawRings) after the whole cell pass, over every cell and its labels.
             * In a WebGL frame they go on the overlay canvas at that same point of
             * the frame (renderFrame prepares it for _lmRingFg); on the main canvas,
             * below the GL cells, they were hidden. In frames that cannot have the
             * overlay the GL scene draws it last (_lmRingGl, drawWebGLSelectedRing);
             * without the ring program they stay on Canvas2D (reason selRing, below).
             */
            this._lmRingFg = false;
            this._lmRingGl = false;
            var _glRing = !!(
                (
                    /* the Sticky cell target: only with that setting on (drawRings) */
                    defaultmapsettings.stickyCell &&
                    LM.selected != null &&
                    LM.indexedCells &&
                    LM.indexedCells[LM.selected]
                )
            );


            /*
             * Shared base resources.
             *
             * Do NOT require glCellProgram here unconditionally.
             *
             * Jelly uses:
             *
             *      glJellyProgram
             *
             * Non-jelly uses:
             *
             *      glCellProgram
             */
            /* the same rules for the PixiJS scene; what differs is only what
             * its ported parts can draw (_lmPixiCan: loading, lost, no jelly yet; no text pass
             * yet, so no labels: below) */
            var _pixi = !!this._lmPixi;
            var _pixiWhy = _pixi ? this._lmPixiCan() : 0;
            /* its ordered mode (P7, _lmPixiCanScene): every cell drawn in the cell order, so
             * transparency, shadows, the replay filter and the marks that go over the cells
             * (each in its cell's place, _lmPixiSlotAdd) keep the PixiJS frame */
            var _ord = _pixi && !!this._lmPxOrd;
            this._lmPxSlots = false;
            /* its label meshes (the text pass) are there */
            var _pixiText = _pixi && this._lmPixiTextReady();
            if (_pixiWhy) {
                return this._lmNoGL(_pixiWhy);
            }
            if (
                (!_pixi && (!this.gl || !this.glTextProgram)) ||
                !this.glCanvas ||
                !this.overlayCtx
            ) {
                return this._lmNoGL(this.GLW.NOT_READY);
            }


            /* PixiJS (#74 C11): a frame without cells, or without a body to draw, is still a
             * PixiJS frame (its world layers and marks; drawPixiCellScene draws no body), not
             * a whole Canvas2D one. The WebGL batch keeps these reasons. */
            if (
                !cellsArray ||
                (!cellsArray.length && !_pixi)
            ) {
                return this._lmNoGL(this.GLW.NO_CELLS);
            }


            /*
             * ================================================================
             * SELECT GPU GEOMETRY RESOURCES — NOT A SECOND RENDERER
             * ================================================================
             */
            if (
                defaultmapsettings
                    .jellyPhisycs
            ) {
                /*
                 * Variable-length Delta-style geometry.
                 *
                 * The actual draw still happens inside:
                 *
                 *      drawWebGLCellBatch()
                 */
                /* (PixiJS: its jelly meshes, render-pixi-cells.js) */
                if (_pixi && !(this._lmPixi && this._lmPixi.jelly)) {
                    return this._lmNoGL(this.GLW.PIXI_TODO);
                }
                if (
                    !_pixi && (
                    !this.glJellyProgram ||
                    !this.glJellyStrokeProgram ||
                    !this.glJellyVAO ||
                    !this.glJellyVBO ||
                    !this.glJellyStrokeVAO ||
                    !this.glJellyStrokeVBO)
                ) {
                    return this._lmNoGL(this.GLW.NOT_READY);
                }
            }
            else {
                /*
                 * Fixed circle/SDF geometry (PixiJS: its body mesh, _lmPixiCan).
                 */
                if (
                    !_pixi &&
                    !this.glCellProgram
                ) {
                    return this._lmNoGL(this.GLW.NOT_READY);
                }
            }


            /*
             * Cell contours: the batch strokes the bodies itself (the ring in
             * the jelly fill stream, u_contour in the circle shader), in the
             * Cell.draw order. Only a renderer without those stays on Canvas2D.
             */
            if (
                defaultmapsettings
                    .cellContours &&
                (
                    defaultmapsettings.jellyPhisycs
                        ? !this.glJellyDrawRings
                        /* (the PixiJS body mesh uses the same shader, u_contour included) */
                        : !_pixi && !this.u_cell_contour
                )
            ) {
                return this._lmNoGL(this.GLW.CONTOURS);
            }


            /* Teams (agar.io, Agar2 and Expanding Land) uses WebGL: the batch and cell.draw
             * show no skins and no FB badge there, the custom / opponent colours are off in
             * both, and the team pie goes on the overlay in a WebGL frame (GLW.TEAMS is no
             * longer given). */


            /*
             * ================================================================
             * NON-JELLY LEGACY ALPHA RESTRICTIONS
             * ================================================================
             *
             * The new jelly shaders already implement:
             *
             *      cellsAlpha
             *      virusAlpha
             *      skinsAlpha
             *
             * Therefore do NOT reject transparency just because jelly is ON.
             *
             * Preserve the historical restriction only for the old fixed-circle
             * geometry until that path is deliberately upgraded separately.
             */
            if (
                !defaultmapsettings
                    .jellyPhisycs && !_ord
            ) {
                if (
                    defaultmapsettings
                        .transparentCells &&
                    defaultSettings
                        .cellsAlpha <
                        0.999
                ) {
                    return this._lmNoGL(this.GLW.ALPHA);
                }


                if (
                    defaultmapsettings
                        .transparentSkins &&
                    defaultSettings
                        .skinsAlpha <
                        0.999
                ) {
                    return this._lmNoGL(this.GLW.ALPHA);
                }


                if (
                    defaultmapsettings
                        .myTransparentSkin &&
                    defaultSettings
                        .skinsAlpha <
                        0.999
                ) {
                    return this._lmNoGL(this.GLW.ALPHA);
                }
            }


            /*
             * Replay post-processing belongs to Canvas.
             */
            if (
                !_ord &&
                LM.ws &&
                LM.ws.indexOf(
                    'replay'
                ) !==
                    -1 &&
                (
                    window
                        .replayGreyScale ||
                    window
                        .replaySepia ||
                    window
                        .replayHueRotate
                )
            ) {
                return this._lmNoGL(this.GLW.REPLAY);
            }


            /* Teammate indicators (GL text pass or overlay) and the Facebook friend
             * marker (overlay): checked per visible cell below, not per frame just
             * because the option is on. */
            var _glTeamNicks =
                (defaultmapsettings.teammatesInd && window.teammatenicks)
                    ? (window._lmTeammateNickSet || null) : null;
            var _glTeamList =
                (defaultmapsettings.teammatesInd && window.teammatenicks && !_glTeamNicks)
                    ? window.teammatenicks : null;
            var _glFbSkins =
                defaultmapsettings.FBTracking && typeof application !== 'undefined' && application && application.customSkinsMap
                    ? application.customSkinsMap : null;


            /* The Facebook friend arrow is stroked on the main Canvas2D (below the
             * GL cell layer), starting inside the own cell. When GL is active,
             * draw it on the overlay canvas so it stays visible above cells. */
            this._glFbArrowActive =
                defaultmapsettings.FBTracking &&
                LM.arrowFB && LM.arrowFB[0] && LM.arrowFB[0].visible && LM.arrowFB[0].seq === (LM._connectSeq || 0) &&
                (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length));


            /*
             * "Player 1 & 2" is a Canvas2D shadow glow (the GPU passes have no blur):
             * a glowing own cell (lmMbShadowColor, the rule cell.draw uses) is drawn
             * whole by cell.draw on the overlay in the cell order (_lmCellGlow), the
             * rest of the frame stays WebGL while no later cell reaches its glow.
             * Multibox rings no longer need Canvas2D (drawWebGLMultiboxRings), so
             * multiboxing keeps WebGL: the ring used to put every multibox frame on
             * Canvas2D.
             */
            var _glMbShadow =
                lmMbShadowOn();
            /* No ring program (failed to build): Canvas2D draws the rings, so only a frame
             * with a ringed cell in the GL view stays on Canvas2D (checked per cell below):
             * the ring is on the controlled unit only, not on every multibox frame. */
            var _glNoMbRing =
                !this.glMbRingProgram &&
                /* (PixiJS: its ring meshes, render-pixi-fx.js) */
                !(_pixi && this._lmPixi && this._lmPixi.fxOk) &&
                !!LM.multiBoxPlayerExists;


            /* Chat bubbles (GL text pass or overlay): checked only for the visible cells
             * that show one (below), not for 15 s after any chat line. */
            var _glChatMap =
                (defaultmapsettings.showChat && this._chatLookup && this._chatLookup.size)
                    ? this._chatLookup : null;


            /* The seconds merge timer (LMexpress/engine/mergetimer.js) of own cells: drawn by the GL
             * text pass at the cell's depth right after its nick and mass, as Canvas2D orders
             * it (_lmGlMerge), so later cells and their labels cover it there; checked per
             * cell below (_lmCellMerge), not a Canvas2D frame whenever the timer is on. */
            var _glMerge = !!(
                window
                    .ExternalScripts &&
                window
                    .legendmod5 &&
                window
                    .legendmod5
                    .mergeTimer
            );


            /*
             * ================================================================
             * CHECK ONLY BODY-ATTACHED CANVAS EFFECTS
             * ================================================================
             *
             * DO NOT:
             *
             *      resolve skins here
             *      upload skins here
             *      classify viruses as Canvas
             *      duplicate max-instance calculations here
             *      reproduce jelly geometry checks here
             *
             * drawWebGLCellBatch() is authoritative and will atomically return
             * false if its own geometry/skin upload cannot complete.
             */
            var visibleBodyCount =
                0;

            /*
             * The teammate indicator and chat bubble of an on-screen WebGL cell are drawn
             * by the GL text pass at the cell's depth, in the Canvas2D order (_lmGlMarks):
             * a later cell and its labels cover them there as in Canvas2D. Marks on the
             * overlay canvas (above every GL body and label) are those of the cells below,
             * and the indicator and bubble of a cell outside the GL view: in Canvas2D a
             * later (bigger) cell and its labels cover them, so keep WebGL only while no
             * later cell comes near such a mark (boxes in this._lmFxBoxes, conservative).
             * The FB friend badge and special effects of an on-screen WebGL cell are drawn by
             * the GL text pass too, before the cell's multibox ring, indicator and labels
             * (_lmGlMarks 0, _lmFgOk). Those of the cells outside the GL view and the
             * effects the GL pass cannot draw (_lmSpFxGl) take that cell's labels (and
             * multibox ring) onto the overlay with them, in the Canvas2D order (_lmLabelsOnFg).
             */
            var _glSpFx = (defaultmapsettings.customSkins && LM.showCustomSkins &&
                typeof SpecialEffectPlayers !== 'undefined' && SpecialEffectPlayers) ? SpecialEffectPlayers : null;
            var _glFxCheck = !!(_glTeamNicks || _glTeamList || _glChatMap);
            var _glFgCheck = !!(_glFbSkins || _glSpFx);
            /* the text pass runs (it draws the badges and effects of _lmFgOk) */
            this._lmGlFgPass = _pixi ? _pixiText : !!(this.glTextProgram && this.glTextVAO);
            var _glFxN = 0;
            /* Cell shadows are the Canvas2D drop shadow of cell.draw and the GPU batch has no
             * shadow pass, so a frame with a shadowed cell on screen stays on Canvas2D (food
             * and ejected mass cast none). Fallback reason: 'cellShadows'. Settings that
             * make that shadow paint nothing keep WebGL (_lmShadowSeen). A virus with Virus
             * glow keeps the shadow offsets under the glow colour and blur: shifted, unlike the
             * GL glow band, so a virus on screen still stays on Canvas2D then (PixiJS ordered
             * mode: see the cell loop, _glVirShift). */
            var _glShadows = !!defaultmapsettings.showCellShadows && this._lmShadowSeen();
            var _glVirShift = !!defaultmapsettings.showCellShadows && !!defaultmapsettings.virusGlow && this._lmShadowSeen(true);
            var _glShadowVir = !_glShadows && _glVirShift;


            for (
                var i = 0;
                i <
                    cellsArray.length;
                i++
            ) {
                var cell =
                    cellsArray[
                        i
                    ];


                if (
                    !cell ||
                    cell.invisible ||
                    cell.removed ||
                    cell.isFood
                ) {
                    continue;
                }


                if (
                    LM.hideSmallBots &&
                    cell.size <=
                        36
                ) {
                    continue;
                }

                /* a glowing own cell goes on the overlay itself, after the marks there */
                var _glGlow = _glMbShadow && lmMbShadowColor(cell);
                /* drawn after the cells with marks so far: it must not reach one */
                var _glCov = _glFxN && !_glGlow && !_ord ? this._lmFxCovered(cell, _glFxN) : 0;
                if (_glCov) {
                    return this._lmNoGL(_glCov);
                }

                /* (its FB badge and effect too: Canvas2D draws the whole cell) */
                if (_glGlow) {
                    _glFxN = this._lmCellGlow(cell, _glFxN, _glTeamNicks, _glTeamList, _glChatMap, _glSpFx, _glMerge);
                    if (_glFxN < 0) {
                        /* _lmCellGlow set the reason */
                        return false;
                    }
                    if (cell._lmGlowFg === this._glSkinFrame) visibleBodyCount++;
                    continue;
                }

                /* outside the view the GL batch draws (200 around the screen): cell.draw draws
                 * this cell in its Canvas2D branch, on this.ctx under the GL layer */
                var _glOut = !this._isCellInsideFrame(cell, 200 + _glCullPad);

                /* badges / effects of cells off screen too: an effect can reach in */
                if (_glFgCheck) {
                    _glFxN = this._lmCellFg(cell, _glFxN, _glSpFx, _glOut);
                }

                if (_glOut) {
                    if (_glFxCheck) {
                        _glFxN = this._lmOutCellFx(cell, _glFxN, _glTeamNicks, _glTeamList, _glChatMap, _glSpFx);
                        if (_glFxN < 0) {
                            /* _lmCellFx set the reason */
                            return false;
                        }
                    }
                    /* its labels went on the overlay: its merge timer with them */
                    if (_glMerge && cell.isPlayerCell && !cell.isVirus && cell._lmFgLab === this._glSkinFrame) {
                        _glFxN = this._lmCellMerge(cell, _glFxN);
                        if (_glFxN < 0) {
                            return false;
                        }
                    }
                    if (
                        !this
                            ._isCellInsideFrame(
                                cell,
                                250 + _glCullPad
                            )
                    ) {
                        continue;
                    }
                }

                /* (PixiJS ordered mode: a soft disc under each body, _lmPixiOrdAdd; the virus glow
                 * moved by the shadow offsets, #74 B40.6/B40.7 C1: a circle body by u_glowShift of
                 * _lmGlslCell; a jelly virus, whose glow band has no shift, goes whole to its ordered
                 * slot (Cell.draw on a 2D canvas in its place: _lmFgLab; the packers skip _lmGlowFg;
                 * _lmPixiSlotBounds covers the shifted stroke and glow) when _lmPixiVirusSlotSafe
                 * proves it, else the frame stays on Canvas2D. The stamps name this frame only: each
                 * call of this gate is a new _glSkinFrame) */
                if ((_glShadows && !cell.isEjected && !_ord) || (_glShadowVir && cell.isVirus && !_ord)) {
                    this._lmGlFallback = 'cellShadows';
                    return this._lmNoGL(this.GLW.SHADOWS);
                }
                if (_ord && _glVirShift && cell.isVirus && defaultmapsettings.jellyPhisycs) {
                    if (!this._lmPixiVirusSlotSafe(cell)) {
                        this._lmGlFallback = 'cellShadows';
                        return this._lmNoGL(this.GLW.SHADOWS);
                    }
                    cell._lmFgLab = this._glSkinFrame;
                    cell._lmGlowFg = this._glSkinFrame;
                    visibleBodyCount++;
                    continue;
                }

                /* PixiJS: without its label meshes (render-pixi-text.js), a cell of the
                 * GPU view with a nick or mass (as drawWebGLCellText shows them: _lmLabelExt) whose
                 * labels are not on the overlay keeps the frame on Canvas2D. */
                if (_pixi && !_pixiText && !_glOut && cell._lmFgLab !== this._glSkinFrame) {
                    this._lmLabelExt(cell);
                    if (this._lmExtW > 0) {
                        return this._lmNoGL(this.GLW.PIXI_TODO);
                    }
                }

                if (_glFxCheck && !_glOut) {
                    /* (PixiJS without its label meshes: the marks go on the overlay) */
                    _glFxN = this._lmCellFx(cell, _glFxN, _glTeamNicks, _glTeamList, _glChatMap, _glSpFx, !_pixi || _pixiText);
                    if (_glFxN < 0) {
                        /* _lmCellFx set the reason */
                        return false;
                    }
                }

                if (_glMerge && !_glOut && cell.isPlayerCell && !cell.isVirus) {
                    _glFxN = this._lmCellMerge(cell, _glFxN);
                    if (_glFxN < 0) {
                        /* _lmCellMerge set the reason */
                        return false;
                    }
                }

                /* (the GL ring pass skips cells whose ring goes on the overlay) */
                if (_glNoMbRing && !_glOut && cell._lmFgLab !== this._glSkinFrame && lmMultiboxRing(cell, cell.size, this.scale)) {
                    return this._lmNoGL(this.GLW.MB_RING_PROG);
                }


                /*
                 * IMPORTANT:
                 *
                 * VIRUSES ARE NOT SPECIAL-CASED HERE.
                 *
                 * Jelly ON:
                 *
                 *      virus.points[]
                 *          ↓
                 *      TRIANGLE_FAN
                 *
                 * Jelly OFF:
                 *
                 *      existing unified WebGL virus/cell geometry
                 *
                 * They belong to the SAME WebGL world/depth ordering.
                 */
                visibleBodyCount++;
            }


            if (
                visibleBodyCount ===
                0 &&
                !_pixi
            ) {
                return this._lmNoGL(this.GLW.NO_BODIES);
            }

            /* the rings need the overlay too (the join entrance can keep it for itself,
             * _lmFgHeld; renderFrame needs the main transform for it). Then the
             * GL scene strokes it last, over every GL cell and label (drawWebGLSelectedRing):
             * no overlay mark can be above it then (CINEMATIC / NOT_READY below). */
            var _glHeld = this._lmFgHeld();
            /* PixiJS: drawRings strokes it in the PixiJS layer over the cells
             * (render-pixi-fx.js): neither the overlay nor a GL pass is needed */
            if (_glRing && _pixi && this._lmPixi && this._lmPixi.fxOk) _glRing = false;
            if (_glRing && (_glHeld ||
                !this.overlayCanvas || !this.ctx || typeof this.ctx.getTransform !== 'function')) {
                if (!this.glMbRingProgram || !this.glMbRingVAO) return this._lmNoGL(this.GLW.SEL_RING);
                this._lmRingGl = true;
                _glRing = false;
            }
            /* the join entrance keeps the overlay for itself (renderFrame does not prepare
             * it then): marks need Canvas2D */
            /* (PixiJS ordered mode: no overlay, the marks go in their cells' places) */
            if (_ord) {
                this._lmPxSlots = true;
                _glFxN = 0;
            }
            if (_glFxN && _glHeld) {
                return this._lmNoGL(this.GLW.CINEMATIC);
            }
            /* renderFrame needs the main transform to set up the overlay */
            if (_glFxN && (!this.overlayCanvas || !this.ctx || typeof this.ctx.getTransform !== 'function')) {
                return this._lmNoGL(this.GLW.NOT_READY);
            }
            /* renderFrame prepares the overlay before the cell pass when this is > 0 */
            this._lmFgFxN = _glFxN;
            /* and for the rings (drawRings draws them on it) */
            this._lmRingFg = _glRing;


            /*
             * More than 128 distinct skins no longer rebuild the texture array
             * or switch the frame to Canvas2D: the least recently drawn layer
             * is reused (lmSkinLayerPick), see uploadSkinTexture().
             */
            this._webglBackgroundActive =
                false;


            return true;
        },

        /* Why a frame is not drawn by WebGL. canUseWebGLScene leaves one of these in
         * _lmGlWhy (WEBGL: it may be), renderFrame counts every frame by it in _lmGlWhyN
         * (BATCH: allowed but drawWebGLCellBatch failed; NO_GL / LOST: no context) for the
         * tests and the benches. COVER_*: a later cell may cover that
         * overlay mark (COVER_LABELS: the ring / labels moved onto the overlay with a badge
         * or effect). MERGE: a merge timer box is needed but its place is not known yet
         * (_lmCellMerge); SEL_RING / MB_RING_PROG: no ring program (it failed to build).
         * MB_SHADOW: a later cell may cover a glowing own cell on the overlay (_lmCellGlow);
         * CINEMATIC: overlay marks while the join entrance holds the overlay (_lmFgHeld);
         * BODY_FX is no longer given (the Dying Light gate is gone), its number stays.
         * PixiJS: PIXI a frame drawn by the PixiJS scene, PIXI_LOADING PixiJS is
         * chosen but its script or init is not done, PIXI_TODO the frame needs a part not ported
         * to PixiJS yet (labels, skins, jelly).
         * GLW_IDS[n] names reason n. */
        GLW: {
            WEBGL: 0, OFF: 1, RESET: 2, NOT_READY: 3, SEL_RING: 4, NO_CELLS: 5, CONTOURS: 6, TEAMS: 7,
            ALPHA: 8, REPLAY: 9, BODY_FX: 10, MB_SHADOW: 11, MB_RING_PROG: 12, MERGE: 13, COVERED: 14,
            CHAT_NEW: 15, OWN_LABEL: 16, NO_BODIES: 17, CINEMATIC: 18, BATCH: 19, NO_GL: 20, LOST: 21,
            COVER_TEAM: 22, COVER_CHAT: 23, COVER_FB: 24, COVER_FX: 25, COVER_LABELS: 26, SHADOWS: 27,
            PIXI_LOADING: 28, PIXI: 29, PIXI_TODO: 30
        },
        GLW_IDS: ['webgl', 'off', 'reset', 'notReady', 'selRing', 'noCells', 'contours', 'teams',
            'alpha', 'replay', 'bodyFx', 'mbShadow', 'mbRingProg', 'merge', 'covered',
            'chatNew', 'ownLabel', 'noBodies', 'cinematic', 'batch', 'noContext', 'contextLost',
            'coveredTeammate', 'coveredChat', 'coveredFbBadge', 'coveredEffect', 'coveredLabels', 'cellShadows',
            'pixiLoading', 'pixi', 'pixiTodo'],
        _lmNoGL(why) {
            this._lmGlWhy = why;
            return false;
        },
        /* Cell shadows on: does cell.draw's Canvas2D shadow paint anything? It paints none
         * with a fully transparent colour, or with blur 0 and both offsets 0 (the canvas
         * shadow rule); the values are those cell.draw sets. A colour this cannot read
         * counts as seen. The colour test is kept per colour string (no work per frame).
         * virus: only whether an offset shifts it (Virus glow replaces colour and blur). */
        _lmShadowSeen(virus) {
            var ox = +(defaultSettings.cellShadowOffsetX || 0), oy = +(defaultSettings.cellShadowOffsetY || 0);
            /* a non-finite offset is ignored by the canvas (it keeps 0) */
            var shift = (ox !== 0 && isFinite(ox)) || (oy !== 0 && isFinite(oy));
            if (virus) return shift;
            var col = defaultSettings.cellShadowColor || 'rgba(0,0,0,0.35)';
            if (col !== this._lmShColK) {
                var s = String(col).trim().toLowerCase(), a0 = s === 'transparent', m;
                if (s.charAt(0) === '#') a0 = s.length === 5 ? s.charAt(4) === '0' : s.length === 9 && s.slice(7) === '00';
                else if ((m = /^(?:rgb|hsl)a?\(([^)]*)\)$/.exec(s))) {
                    var p = m[1].split(/[\s,\/]+/).filter(Boolean);
                    if (p.length === 4) {
                        var av = parseFloat(p[3]);
                        a0 = av <= 0 && /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?%?$/.test(p[3]);
                    }
                }
                this._lmShColK = col;
                this._lmShColA0 = a0;
            }
            if (this._lmShColA0) return false;
            var b = defaultSettings.cellShadowBlur;
            b = b === '' || b == null ? NaN : +b;
            b = b >= 0 && b < Infinity ? b : 20;
            return b !== 0 || shift;
        },
        /* one frame, drawn by WebGL (GLW.WEBGL) or kept on Canvas2D for that reason */
        _lmGlCount(why) {
            var c = this._lmGlWhyN || (this._lmGlWhyN = new Uint32Array(32));
            c[why >= 0 && why < 31 ? why : 31]++;
        },

        /* canUseWebGLScene: the overlay marks of one on-screen cell. Returns the new box
         * count (4 numbers per box in this._lmFxBoxes), or -1 (reason in _lmGlWhy) when the
         * frame needs Canvas2D. glMk (a cell on screen): its marks go to the GL text pass
         * (_lmMkOk, _lmGlMarks) unless its labels are on the overlay; they get no box then,
         * they only must not reach an overlay mark of an earlier cell (above them there). */
        _lmCellFx(cell, n, teamSet, teamList, chatMap, spFx, glMk) {
            var nick = cell.targetNick, x = cell.x, y = cell.y;
            /* the eat pulse may draw the cell up to that much bigger */
            var r = cell.size * (1 + _EAT_PULSE_MAGNITUDE);
            /* its labels follow on the overlay (_lmCellFg ran first) */
            var onFg = cell._lmFgLab === this._glSkinFrame;
            var gl = !!glMk && !onFg, hit;
            if (gl) cell._lmMkOk = this._glSkinFrame;
            /* teammate indicator (same rule and image as cell.draw / drawTeammatesInd) */
            if ((teamSet || teamList) && nick && !cell.isPlayerCell && cell.size <= 800 && this.indicator &&
                /* teamSet || teamList above: without teamSet, teamList is set */
                (teamSet ? teamSet.has(nick) : /** @type {string[]} */ ((teamList) as string[]).includes(nick))) {
                var ind = defaultSettings.indicators, img = null, dx = 0, dy = 0;
                if (ind === "normal") { img = this.indicator; dx = -45; dy = -90; }
                else if (ind === "heart") { img = this.heartIndicator; dx = -25; dy = -90; }
                else if (ind === "smile") { img = this.smileIndicator; dx = -55; dy = -150; }
                if (img && img.width > 0 && img.height > 0) {
                    var tx = x + dx;
                    var ty0 = y - r + dy;
                    var ty1 = y - cell.size + dy + img.height;
                    if (gl) {
                        /* (PixiJS ordered mode: the marks before it are in their cells' places) */
                        if (n && !this._lmPxOrd && (hit = this._lmFxHit(n, tx, ty0, tx + img.width, ty1))) return this._lmFxFail(hit);
                        img = null;
                    }
                    /* drawn before the cell's own labels in Canvas2D: they must not meet,
                     * unless those labels are on the overlay too (after it) */
                    else if (!onFg) {
                        this._lmLabelExt(cell);
                        if (this._lmExtW > 0 && tx < x + this._lmExtW && tx + img.width > x - this._lmExtW &&
                            ty0 < y + this._lmExtH && ty1 > y - this._lmExtH) return this._lmFxFail(this.GLW.OWN_LABEL);
                    }
                    if (img) n = this._lmFxPush(n, tx, ty0, tx + img.width, ty1, this.GLW.COVER_TEAM);
                }
            }
            /* chat bubble: drawn after the cell's own labels, so only later cells matter */
            if (chatMap && nick && cell.lmChatLine && chatMap.has(nick)) {
                /* the same line cell.draw shows (lmChatLine) */
                var ce = cell.lmChatLine();
                /* (a GL bubble with no overlay mark before it needs no box) */
                if (ce && !(gl && (!n || this._lmPxOrd))) {
                    /* its size is known once Canvas2D has drawn this line */
                    if (cell._lmChatAt !== ce.time) return this._lmFxFail(this.GLW.CHAT_NEW);
                    /* (1 unit or less: drawChat draws nothing) */
                    var _cw = cell._lmChatW, _ch = cell._lmChatH, _cdy = cell._lmChatDy || 0;
                    if (_cw !== undefined && _cw > 1 && _ch !== undefined && _ch > 1) {
                        var cw = _cw * 0.55 + 4, cy0 = y + _cdy;
                        if (!gl) n = this._lmFxPush(n, x - cw, cy0 - 0.1 * _ch, x + cw, cy0 + 1.1 * _ch, this.GLW.COVER_CHAT);
                        else if ((hit = this._lmFxHit(n, x - cw, cy0 - 0.1 * _ch, x + cw, cy0 + 1.1 * _ch))) return this._lmFxFail(hit);
                    }
                }
            }
            return n;
        },
        _lmFxFail(why) {
            this._lmGlWhy = why;
            return -1;
        },
        /* canUseWebGLScene: the seconds merge timer of an own cell (cell.drawMerge). The GL text
         * pass draws it (_lmMgOk, _lmGlMerge); there it only must not reach an overlay mark of an
         * earlier cell (above it there). With the cell's labels on the overlay (_lmLabelsOnFg) it
         * goes there with them and gets a box, so later cells keep clear of it. The box is where
         * drawMerge put it last (_lmMg*, from the Canvas2D nick layout), with room for one more
         * digit; when that is unknown or older than 2 frames, or the cell or the zoom changed by
         * more than 5% since (a split), a frame that needs the box stays on Canvas2D (MERGE). */
        _lmCellMerge(cell, n) {
            var onFg = cell._lmFgLab === this._glSkinFrame;
            if (!onFg) cell._lmMgOk = this._glSkinFrame;
            /* (a GL timer with no overlay mark before it needs no box; PixiJS ordered mode: no
             * boxes, Cell.draw draws the timer of a cell with overlay labels in its place) */
            if ((!onFg && !n) || this._lmPxOrd) return n;
            /* the rule of drawMerge */
            /* (the seconds of the merge timing state, LMexpress/engine/mergetimer.js, as drawMerge reads them) */
            var MT = window.MergeTimerController, sec = window.playerCellsId && MT && typeof MT.seconds === 'function' ? MT.seconds(cell) : null;
            if (!(cell.size > 40) || sec === null || !(sec > 1)) return n;
            /* no mass label, no timer (own cells: the skin only changes the nick bit); its place
             * would never become known and every such frame would stay on Canvas2D */
            if (!(cell.lmLabels(cell.size, null) & 1)) return n;
            var s = this.scale || 1;
            if (!((cell._lmMgF ?? NaN) >= this._glSkinFrame - 2) || !(Math.abs(cell.size - (cell._lmMgS ?? NaN)) <= 0.05 * cell.size) ||
                !(Math.abs(s - (cell._lmMgZ ?? NaN)) <= 0.05 * s)) return this._lmFxFail(this.GLW.MERGE);
            var len = 1;
            for (var v = sec; v >= 10 && len < 12; v = ~~(v / 10)) len++;
            var hw = 0.5 * (cell._lmMgW ?? NaN) * Math.max(len, cell._lmMgLen ?? NaN) / (cell._lmMgLen ?? NaN) + 2;
            var y0 = cell.y + (cell._lmMgDy ?? NaN) - 2, y1 = cell.y + (cell._lmMgDy ?? NaN) + (cell._lmMgH ?? NaN) + 2;
            if (onFg) return this._lmFxPush(n, cell.x - hw, y0, cell.x + hw, y1, this.GLW.COVER_LABELS);
            var hit = this._lmFxHit(n, cell.x - hw, y0, cell.x + hw, y1);
            return hit ? this._lmFxFail(hit) : n;
        },
        /* The GLW reason of the first of the n mark boxes this world box reaches, else 0 */
        _lmFxHit(n, x0, y0, x1, y1) {
            var b = this._lmFxBoxes;
            /* outside the union of the boxes (_lmFxPush): none */
            if (!n || x1 < this._lmFxMinX || x0 > this._lmFxMaxX || y1 < this._lmFxMinY || y0 > this._lmFxMaxY) return 0;
            for (var k = 0; k < n; k += 4) {
                if (x0 < b[k + 2] && x1 > b[k] && y0 < b[k + 3] && y1 > b[k + 1]) return this._lmFxKinds[k >> 2] || this.GLW.COVERED;
            }
            return 0;
        },
        /* canUseWebGLScene: the teammate indicator and chat bubble of a cell outside the view
         * the GL batch draws. A mark of it that reaches the screen lies above the GL cells
         * drawn before it in Canvas2D, so the cell goes onto the overlay with its labels, as a
         * cell with an FB badge does (_lmLabelsOnFg; on this.ctx the mark was under them). */
        _lmOutCellFx(cell, n, teamSet, teamList, chatMap, spFx) {
            var was = cell._lmFgLab;
            /* its labels come after its marks there (no own-label rule) */
            cell._lmFgLab = this._glSkinFrame;
            var m = this._lmCellFx(cell, n, teamSet, teamList, chatMap, spFx);
            if (m < 0) return m;
            var s = this.scale || 1, hw = this.canvasWidth / s / 2, hh = this.canvasHeight / s / 2;
            var b = this._lmFxBoxes, on = false;
            for (var k = n; k < m && !on; k += 4) {
                on = b[k] < this.camX + hw && b[k + 2] > this.camX - hw && b[k + 1] < this.camY + hh && b[k + 3] > this.camY - hh;
            }
            if (!on) {
                /* nothing of it on screen: it stays on this.ctx, no boxes */
                cell._lmFgLab = was;
                return n;
            }
            this._lmLabelExt2D(cell);
            if (this._lmExtW > 0) m = this._lmFxPush(m, cell.x - this._lmExtW, cell.y - this._lmExtH, cell.x + this._lmExtW, cell.y + this._lmExtH, this.GLW.COVER_LABELS);
            return m;
        },
        /* true when cell.draw puts this WebGL cell's nick, mass and multibox ring on the
         * overlay this frame (above its FB badge / special effect): the GL passes skip them */
        /* The opponent colour of a GPU-drawn cell as Cell.draw strokes it (a band of 10 just outside
         * the body, alpha 0.45), or null: with opponent colours as colours (not rings), no contours,
         * not in Teams, for another player's cell while playing. Read by Cell.draw and the PixiJS band
         * mesh (render-pixi-cells.js). */
        _lmOppBand(cell) {
            var ms = defaultmapsettings;
            return (LM.play || LM.playerCellsMulti.length) && !cell.isPlayerCell && !cell.isPlayerCellMulti && !cell._lmOwnProxy &&
                (LM.play || LM._lmUnitPlaying) && ms.oppColors && !ms.oppRings && !cell.isFood && !ms.cellContours && LM.gameMode != ":teams" && cell.oppColor ? cell.oppColor : null;
        },
        _lmLabelsOnFg(cell) {
            /* (never true for a cell no frame marked, nor before the first frame) */
            return this._glSkinFrame > 0 && cell._lmFgLab === this._glSkinFrame;
        },
        /* The join entrance keeps the overlay canvas for itself this frame (renderFrame does not
         * prepare it for marks): while it fades the world layers in (the overlay would fade its
         * marks a second time, over cells already faded) and while the death cinematic is on the
         * overlay too (the cinematic stays still, the entrance turns the world). Otherwise the
         * overlay turns and fades with the world layers (renderFrame) and holds the marks, and
         * the death cinematic is drawn over them, as over the Canvas2D world. */
        _lmFgHeld() {
            if (!(LM && LM._elWorldEntrance && LM._elWorldEntrance.active)) return false;
            return !(this._elEntranceAlpha >= 1) ||
                !!(typeof _elDeathVisual !== 'undefined' && _elDeathVisual && _elDeathVisual.active);
        },
        /* canUseWebGLScene: an own cell with the "Player 1 & 2" glow (lmMbShadowColor). cell.draw
         * paints it in Canvas2D with a 40 px shadow (in canvas pixels at any zoom) over all it draws
         * after the body: skin, jelly rim, special effect, multibox ring, nick, mass, merge timer,
         * chat bubble. The GPU passes have no blur, so the GL batch leaves the cell out (_lmGlowFg)
         * and the cell pass draws all of it with cell.draw's Canvas2D branch on the overlay
         * (_lmLabelsOnFg), in its place in the cell order: above the cells before it, as in
         * Canvas2D. Its boxes grow by the reach of the blur (3 sigma, sigma = blur / 2: 60 canvas
         * pixels), so a later cell or label reaching them keeps the frame on Canvas2D (MB_SHADOW).
         * Nothing of it on screen: left as it was, no boxes. -1 (reason in _lmGlWhy): Canvas2D. */
        _lmCellGlow(cell, n, teamSet, teamList, chatMap, spFx, merge) {
            var f = this._glSkinFrame, was = cell._lmFgLab, n0 = n;
            cell._lmFgLab = f;
            if (teamSet || teamList || chatMap) {
                n = this._lmCellFx(cell, n, teamSet, teamList, chatMap, spFx);
                if (n < 0) return n;
            }
            var x = cell.x, y = cell.y, nick = cell.targetNick, W = this.GLW.MB_SHADOW;
            /* the body with jelly bulge and eat pulse (as _lmFxCovered), its FB badge and ring
             * inside it, or the reach of its special effect */
            var r = cell.size * 1.15;
            if (spFx && nick && typeof spFx[nick] === 'string' && spFx[nick] && defaultmapsettings.customSkins && LM.showCustomSkins) {
                r = Math.max(r, this._lmSpFxReach(spFx[nick]) * cell.size * (1 + _EAT_PULSE_MAGNITUDE));
            }
            n = this._lmFxPush(n, x - r, y - r, x + r, y + r, W);
            this._lmLabelExt2D(cell);
            if (this._lmExtW > 0) n = this._lmFxPush(n, x - this._lmExtW, y - this._lmExtH, x + this._lmExtW, y + this._lmExtH, W);
            var s = this.scale || 1, g = 60 / (s * (this.dpr || 1));
            var hw = this.canvasWidth / s / 2, hh = this.canvasHeight / s / 2;
            var b = this._lmFxBoxes, k;
            /* The merge timer, on the body by the mass: its place is known once the cell pass drew
             * it (_lmCellMerge), which it does not for a cell off screen (culled), so only while the
             * body, labels or marks are on screen; else none of the timer is (and it is not drawn),
             * and asking would keep every frame on Canvas2D (MERGE). */
            if (merge && cell.isPlayerCell && !cell.isVirus) {
                for (k = n0; k < n; k += 4) {
                    if (b[k] < this.camX + hw && b[k + 2] > this.camX - hw && b[k + 1] < this.camY + hh && b[k + 3] > this.camY - hh) {
                        n = this._lmCellMerge(cell, n);
                        if (n < 0) return n;
                        b = this._lmFxBoxes;
                        break;
                    }
                }
            }
            var kinds = this._lmFxKinds, on = false;
            for (k = n0; k < n; k += 4) {
                b[k] -= g;
                b[k + 1] -= g;
                b[k + 2] += g;
                b[k + 3] += g;
                kinds[k >> 2] = W;
                if (b[k] < this._lmFxMinX) this._lmFxMinX = b[k];
                if (b[k + 1] < this._lmFxMinY) this._lmFxMinY = b[k + 1];
                if (b[k + 2] > this._lmFxMaxX) this._lmFxMaxX = b[k + 2];
                if (b[k + 3] > this._lmFxMaxY) this._lmFxMaxY = b[k + 3];
                if (!on) on = b[k] < this.camX + hw && b[k + 2] > this.camX - hw && b[k + 1] < this.camY + hh && b[k + 3] > this.camY - hh;
            }
            /* boxes n0.. grew: the grid (_lmFxGridSync) takes them again from there */
            if (this._lmFxIdxN > n0) this._lmFxIdxN = n0;
            if (!on) {
                cell._lmFgLab = was;
                return n0;
            }
            cell._lmGlowFg = f;
            return n;
        },
        /* How far from the cell centre, in drawn radii, drawSpecialSkin may draw this effect
         * string: 2.5 holds every effect image (Santa hat, Splash, USA reach furthest), the
         * White Arrow grows to 11.5 when it starts. */
        _lmSpFxReach(raw) {
            return typeof raw === 'string' && !window.testAnimatCells && raw.indexOf('WhiteArrow') !== -1 ? 12 : 2.5;
        },
        /* false for an effect string the GL text pass cannot draw as Canvas2D does: the
         * Gladiator helmet changes its hue every frame with a canvas filter, and an effect one
         * of whose images could not go to a texture (_lmGlFg, _lmMkClean) */
        _lmSpFxGl(raw) {
            return raw.indexOf('Gladiator') === -1 && !(this._lmSpFxNoGl && this._lmSpFxNoGl[raw]);
        },
        /* canUseWebGLScene: the FB friend badge and special effect (hats, crowns, smoke...)
         * of a cell, on screen or not (an effect reaches 2.5 radii out). In Canvas2D they
         * sit over the cell's skin and under its multibox ring and labels. A cell on screen
         * (out false) gets them in the GL text pass at its depth, then its ring and labels
         * (_lmFgOk, _lmGlMarks 0): later cells cover them there, so no boxes. One that reaches
         * an overlay mark of an earlier cell (above the GL layer) goes on the overlay after it,
         * as before. On the overlay its ring and labels come after them there too (_lmLabelsOnFg:
         * cell.draw draws them, the GL ring and text passes skip the cell); a cell outside
         * the GL view whose badge and effect do not reach the screen stays on this.ctx.
         * Same box rules as _lmCellFx. */
        _lmCellFg(cell, n, spFx, out) {
            var nick = cell.targetNick, x = cell.x, y = cell.y, ms = defaultmapsettings;
            var r = cell.size * (1 + _EAT_PULSE_MAGNITUDE), on = false, n0 = n;
            var fbImg = ms.FBTracking && cell.lmFbBadge ? cell.lmFbBadge() : null, fb = !!fbImg;
            /* drawSpecialSkin runs with custom skins on, as in the Canvas2D branch */
            var raw = spFx && nick && typeof spFx[nick] === 'string' && spFx[nick] && ms.customSkins && LM.showCustomSkins ? spFx[nick] : null;
            if (!fb && !raw) return n;
            var k = raw ? this._lmSpFxReach(raw) * r : 0;
            if (!out && this._lmGlFgPass && (!raw || this._lmSpFxGl(raw)) && (!fb || this._lmMkClean(fbImg)) &&
                !(n && !this._lmPxOrd && ((fb && this._lmFxHit(n, x - 0.5 * r, y - r, x + 0.5 * r, y)) || (raw && this._lmFxHit(n, x - k, y - k, x + k, y + k))))) {
                cell._lmFgOk = this._glSkinFrame;
                return n;
            }
            if (fb) {
                n = this._lmFxPush(n, x - 0.5 * r, y - r, x + 0.5 * r, y, this.GLW.COVER_FB);
                on = true;
            }
            if (raw) {
                n = this._lmFxPush(n, x - k, y - k, x + k, y + k, this.GLW.COVER_FX);
                on = true;
            }
            if (on && out && this.canvasWidth > 0 && this.canvasHeight > 0) {
                var s = this.scale || 1, hw = this.canvasWidth / s / 2, hh = this.canvasHeight / s / 2, b = this._lmFxBoxes;
                on = false;
                for (var q = n0; q < n && !on; q += 4) {
                    on = b[q] < this.camX + hw && b[q + 2] > this.camX - hw && b[q + 1] < this.camY + hh && b[q + 3] > this.camY - hh;
                }
                /* nothing of them on screen: no boxes */
                if (!on) return n0;
            }
            if (on) {
                /* the ring lies inside the body */
                if (LM.multiBoxPlayerExists && lmMultiboxRingPlayer(cell)) n = this._lmFxPush(n, x - r, y - r, x + r, y + r, this.GLW.COVER_LABELS);
                this._lmLabelExt2D(cell);
                if (this._lmExtW > 0) n = this._lmFxPush(n, x - this._lmExtW, y - this._lmExtH, x + this._lmExtW, y + this._lmExtH, this.GLW.COVER_LABELS);
                cell._lmFgLab = this._glSkinFrame;
            }
            return n;
        },
        /* a mark box; why: the GLW reason a later cell reaching it gives (COVER_*) */
        _lmFxPush(n, x0, y0, x1, y1, why) {
            var b = this._lmFxBoxes;
            if (!b || n + 4 > b.length) {
                var nb = new Float64Array(Math.max(64, b ? b.length * 2 : 0));
                var nk = new Uint8Array(nb.length >> 2);
                if (b) { nb.set(b); nk.set(this._lmFxKinds); }
                this._lmFxBoxes = b = nb;
                this._lmFxKinds = nk;
            }
            if (this._lmFxIdxN > n) this._lmFxIdxN = n;
            /* a few world units of slack */
            b[n] = x0 - 4;
            b[n + 1] = y0 - 4;
            b[n + 2] = x1 + 4;
            b[n + 3] = y1 + 4;
            /* Conservative union of all effect boxes. _lmOutCellFx may discard
             * some appended boxes; retaining their bounds is harmless (it can
             * only cause extra exact checks). The first box resets the union. */
            if (n === 0) {
                this._lmFxMinX = Math.min(b[n], b[n + 2]);
                this._lmFxMinY = Math.min(b[n + 1], b[n + 3]);
                this._lmFxMaxX = Math.max(b[n], b[n + 2]);
                this._lmFxMaxY = Math.max(b[n + 1], b[n + 3]);
            } else {
                this._lmFxMinX = Math.min(this._lmFxMinX, b[n], b[n + 2]);
                this._lmFxMinY = Math.min(this._lmFxMinY, b[n + 1], b[n + 3]);
                this._lmFxMaxX = Math.max(this._lmFxMaxX, b[n], b[n + 2]);
                this._lmFxMaxY = Math.max(this._lmFxMaxY, b[n + 1], b[n + 3]);
            }
            this._lmFxKinds[n >> 2] = why || this.GLW.COVERED;
            return n + 4;
        },
        /* The GLW reason of the first mark box this cell's body (a disc: jelly can bulge and
         * the eat pulse grows it, hence 1.15) or its labels (a box) may reach, else 0. */
        _lmFxCovered(cell, n) {
            var rb = cell.size * 1.15 + 4, x = cell.x, y = cell.y, b = this._lmFxBoxes;
            this._lmLabelExt(cell);
            var lw = this._lmExtW, lh = this._lmExtH;
            /* Reject distant cells in O(1). Keep the original precise checks
             * and first-hit ordering for every potentially overlapping cell. */
            var ex = Math.max(Math.abs(rb), lw, 0), ey = Math.max(Math.abs(rb), lh, 0);
            if (n && (x + ex < this._lmFxMinX || x - ex > this._lmFxMaxX ||
                y + ey < this._lmFxMinY || y - ey > this._lmFxMaxY)) return 0;
            /* many boxes: only those in the grid squares the cell reaches, the same first hit */
            if (n >= 4 * this._lmFxGridMin) {
                var g = this._lmFxGridSync(n), cs = g.cs;
                var bx0 = Math.floor((x - ex) / cs), bx1 = Math.floor((x + ex) / cs);
                var by0 = Math.floor((y - ey) / cs), by1 = Math.floor((y + ey) / cs);
                if ((bx1 - bx0 + 1) * (by1 - by0 + 1) <= 64) {
                    var best = n, e, q, gx, gy;
                    for (q = 0; q < g.bigN; q++) {
                        e = g.big[q];
                        if (e < best && this._lmFxBoxHit(e, x, y, rb, lw, lh)) best = e;
                    }
                    for (gx = bx0; gx <= bx1; gx++) {
                        for (gy = by0; gy <= by1; gy++) {
                            q = ((gx * 73856093) ^ (gy * 19349663)) & g.mask;
                            if (g.stamp[q] !== g.gen) continue;
                            for (e = g.head[q]; e >= 0; e = g.next[e]) {
                                var kb = g.val[e];
                                if (kb < best && this._lmFxBoxHit(kb, x, y, rb, lw, lh)) best = kb;
                            }
                        }
                    }
                    return best < n ? this._lmFxKinds[best >> 2] || this.GLW.COVERED : 0;
                }
            }
            for (var k = 0; k < n; k += 4) {
                var x0 = b[k], y0 = b[k + 1], x1 = b[k + 2], y1 = b[k + 3];
                var hit = lw > 0 && x - lw < x1 && x + lw > x0 && y - lh < y1 && y + lh > y0;
                if (!hit) {
                    var ddx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
                    var ddy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
                    hit = ddx * ddx + ddy * ddy < rb * rb;
                }
                if (hit) return this._lmFxKinds[k >> 2] || this.GLW.COVERED;
            }
            return 0;
        },
        /* the test of the scan above for box k (boxes[k..k+3]) */
        _lmFxBoxHit(k, x, y, rb, lw, lh) {
            var b = this._lmFxBoxes, x0 = b[k], y0 = b[k + 1], x1 = b[k + 2], y1 = b[k + 3];
            if (lw > 0 && x - lw < x1 && x + lw > x0 && y - lh < y1 && y + lh > y0) return true;
            var ddx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
            var ddy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
            return ddx * ddx + ddy * ddy < rb * rb;
        },
        /* From this many mark boxes on, _lmFxCovered looks only at the boxes in the grid squares
         * a cell reaches instead of at every box (measured: 50 boxes spread over the view and
         * 2000 later cells took 1.8 ms a frame, 200 boxes 6 ms). The grid (512 world units a
         * square, hashed into 1024 lists) holds box numbers; it is brought up to n when asked
         * (_lmFxIdxN: the boxes it holds). A push at a lower number (a new frame, a rollback
         * of _lmOutCellFx) and boxes that grow in place (_lmCellGlow) lower _lmFxIdxN, and
         * those boxes go in again; an entry left from before is only tested once more (the test
         * reads the box as it is now) and one past n is skipped. A box over more than 16
         * squares is tested for every cell. Arrays grow by doubling and are kept. */
        _lmFxGridMin: 32,
        _lmFxIdxN: 0,
        _lmFxGridSync(n) {
            var g = this._lmFxGrid;
            if (!g) {
                g = this._lmFxGrid = { cs: 512, mask: 1023, head: new Int32Array(1024), stamp: new Uint32Array(1024), gen: 1,
                    next: new Int32Array(256), val: new Int32Array(256), used: 0, big: new Int32Array(64), bigN: 0 };
            }
            var k = this._lmFxIdxN;
            if (!k) {
                /* everything again (stale lists end at the next generation) */
                g.gen = (g.gen + 1) >>> 0 || 1;
                g.used = 0;
                g.bigN = 0;
            }
            if (k >= n) return g;
            var b = this._lmFxBoxes, cs = g.cs;
            for (; k < n; k += 4) {
                var bx0 = Math.floor(b[k] / cs), bx1 = Math.floor(b[k + 2] / cs);
                var by0 = Math.floor(b[k + 1] / cs), by1 = Math.floor(b[k + 3] / cs);
                if (!((bx1 - bx0 + 1) * (by1 - by0 + 1) <= 16)) {
                    if (g.bigN >= g.big.length) {
                        var nb = new Int32Array(g.big.length * 2);
                        nb.set(g.big);
                        g.big = nb;
                    }
                    g.big[g.bigN++] = k;
                    continue;
                }
                for (var gx = bx0; gx <= bx1; gx++) {
                    for (var gy = by0; gy <= by1; gy++) {
                        if (g.used >= g.val.length) {
                            var nv = new Int32Array(g.val.length * 2), nn = new Int32Array(g.val.length * 2);
                            nv.set(g.val);
                            nn.set(g.next);
                            g.val = nv;
                            g.next = nn;
                        }
                        var q = ((gx * 73856093) ^ (gy * 19349663)) & g.mask, e = g.used++;
                        g.val[e] = k;
                        g.next[e] = g.stamp[q] === g.gen ? g.head[q] : -1;
                        g.head[q] = e;
                        g.stamp[q] = g.gen;
                    }
                }
            }
            this._lmFxIdxN = n;
            return g;
        },
        /* Half width/height (world units, around the cell centre) the WebGL nick and mass of
         * a cell can take, as drawWebGLCellText sizes and places them (nick centred, 1.4 em
         * high, mass under it). Into this._lmExtW/_lmExtH (0 = no labels). Widths come from
         * the measured text (_lmNickEm, _lmMassEm) with room for the raster rounding (the
         * nick raster is 6 px or more, in 1.125 steps) and the stroke; 1 em per character
         * without a text canvas or for HUD mass formats. */
        _lmLabelExt(cell) {
            var ms = defaultmapsettings, ds = defaultSettings, w = 0, h = 0;
            var size = cell.size || 10;
            if (!cell.isFood && !cell.isEjected && (cell.targetNick || size > 40) && !(ms.noNames && !ms.showMass)) {
                /* auto-hide as drawWebGLCellText (not for player cells and viruses) */
                var hide = !cell.isPlayerCell && !cell.isVirus && application.setAutoHideCellInfo(size);
                var f = Math.max(size * 0.3, 26) * (ds.namesScale || 1);
                var showNick = !cell.isVirus && cell.targetNick && !ms.noNames && !(hide && ms.autoHideNames);
                var showMass = ms.showMass && size > 40 && !(hide && ms.autoHideMass);
                if (showMass) {
                    var mf = cell.isVirus ? 26 * Math.max(0, Number(ds.virMassScale) || 3) : f * 0.85 * Math.max(0, Number(ds.massScale) || 1) / 3;
                    var mEm = this._lmMassEm(), mw;
                    if (mEm < 0 || (!cell.isVirus && (ms.massFormat === 3 || ms.hudRelativeMass))) {
                        /* up to 10 characters */
                        mw = 5 * mf + mf;
                    } else {
                        /* the mass text has at most as many characters as digits ("12.4k") */
                        var v = ~~(size * size / 100), len = 1;
                        while (v >= 10 && len < 12) { v = ~~(v / 10); len++; }
                        if (cell.isVirus && len < 2) len = 2;
                        var mPad = ms.massStroke ? Math.max(1, Math.round(10 * (ds.strokeScale || 1))) : 1;
                        /* 100 px raster: (text + 2 pads + rounding) / 140 px for 1.4 mf */
                        mw = 0.5 * mf * (len * mEm * 1.05 + (2 * mPad + 2) / 100);
                    }
                    if (mw > w) w = mw;
                    h = 1.4 * mf;
                }
                if (showNick) {
                    var em = this._lmNickEm(cell), nw;
                    if (em < 0) {
                        nw = 0.5 * cell.targetNick.length * f + f;
                    } else {
                        var px = Math.max(6, f * (this.scale || 1) / 1.0607 - 0.5);
                        nw = 0.5 * f * (1.1 * em + (ms.namesStroke ? 0.2 * (ds.strokeScale || 1) : 0) + (0.6 * cell.targetNick.length + 3) / px);
                    }
                    if (nw > w) w = nw;
                    h += 0.7 * f;
                } else if (h > 0) {
                    /* the mass alone is centred */
                    h *= 0.5;
                }
                if (w > 0) h += 1;
            }
            this._lmExtW = w;
            this._lmExtH = h;
        },
        /* The same for the Canvas2D nick and mass of cell.draw (drawn on the overlay for the
         * cells of _lmLabelsOnFg): whole screen pixels there (the nick 6 or more; with
         * optimizedNames its raster may be 5% off the current size), 1.4 em high, at least
         * 1 em per character (more for a wider measured nick), the mass under the nick
         * (this.margin) or centred. */
        _lmLabelExt2D(cell) {
            var ms = defaultmapsettings, ds = defaultSettings, w = 0, h = 0;
            if (!(ms.noNames && !ms.showMass) && !cell.isVirus) {
                var s = ogario.viewScale || 1, ss = ds.strokeScale || 1;
                var np = 1.06 * Math.max(6, Math.max(cell.size * 0.3, 26) * s * (ds.namesScale || 1) + 0.5);
                var nh = 0, nw = 0, mh = 0, mw = 0;
                if (cell.targetNick && !ms.noNames) {
                    var em = this._lmNickEm(cell), len = cell.targetNick.length;
                    if (em * 1.1 > len) len = em * 1.1;
                    nh = 1.4 * np / s + 1;
                    nw = (np * len + 0.2 * np * ss + 2) / s * 0.5 + 1;
                }
                if (ms.showMass && cell.size > 40) {
                    var conf = Number(ds.massScale);
                    if (!isFinite(conf)) conf = 3;
                    var mp = Math.max(1, np * 0.85 * Math.max(0, conf) / 3 + 0.5);
                    mh = 1.4 * mp / s + 1;
                    /* up to 10 characters */
                    mw = (mp * 10 + 0.2 * mp * ss + 2) / s * 0.5 + 1;
                }
                w = Math.max(nw, mw);
                h = nh > 0 ? 0.5 * nh + mh : 0.5 * mh;
            }
            this._lmExtW = w;
            this._lmExtH = h;
        },
        /* Text width / font size of the cell's nick in the WebGL nick font: measured once
         * per nick (on the cell), again after a font setting change or a web font load (then
         * the larger value is kept: older rasters may still be cached). -1 without a text canvas. */
        _lmNickEm(cell) {
            var tc = this._textCtx;
            if (!tc) return -1;
            this._lmEmCheck();
            if (cell._lmEmGen !== this._lmEmGen || cell._lmEmNick !== cell.targetNick) {
                tc.font = this._lmEmFont;
                var em = tc.measureText(cell.targetNick).width / 100;
                var keep = cell._lmEmNick === cell.targetNick && cell._lmEmFont === this._lmEmFont && cell._lmEm > em;
                cell._lmEm = keep ? cell._lmEm : em;
                cell._lmEmNick = cell.targetNick;
                cell._lmEmFont = this._lmEmFont;
                cell._lmEmGen = this._lmEmGen;
            }
            return cell._lmEm;
        },
        /* the widest character of a mass text ("0"-"9", ".", "k") per font size, the same way */
        _lmMassEm() {
            var tc = this._textCtx;
            if (!tc) return -1;
            this._lmEmCheck();
            if (this._lmMassEmGen !== this._lmEmGen) {
                tc.font = this._lmMassEmFont;
                var m = 0, ch = '0123456789.k';
                for (var i = 0; i < ch.length; i++) {
                    var cw = tc.measureText(ch.charAt(i)).width / 100;
                    if (cw > m) m = cw;
                }
                this._lmMassEmW = this._lmMassEmFor === this._lmMassEmFont ? Math.max(m, this._lmMassEmW) : m;
                this._lmMassEmFor = this._lmMassEmFont;
                this._lmMassEmGen = this._lmEmGen;
            }
            return this._lmMassEmW;
        },
        /* a new generation of measured widths when the label fonts change or web fonts load */
        _lmEmCheck() {
            /* once per frame (all callers run inside canUseWebGLScene, which counts the frames):
             * read for every later cell once a frame had marks, ~0.8 ms per 1000 cells */
            var frame = this._glSkinFrame || 0;
            if (frame && this._lmEmFrame === frame) return;
            this._lmEmFrame = frame;
            var ds = defaultSettings;
            var fam = ds.namesFontFamily || 'Ubuntu', wt = ds.namesFontWeight || 'bold';
            /* the families as the labels get them (lmLabelFamily, Ubuntu when empty) */
            var mfam = ds.massFontFamily || 'Ubuntu', mwt = ds.massFontWeight || wt;
            var fst = typeof document !== 'undefined' && document && document.fonts ? document.fonts.status : '';
            /* fonts that finished loading between two frames leave the status the same: the font
             * revision (runtime-globals.js) still counts them */
            var frev = window._lmFontRev || 0;
            if (this._lmEmFam !== fam || this._lmEmWt !== wt || this._lmEmMFam !== mfam || this._lmEmMWt !== mwt || this._lmEmFs !== fst || this._lmEmFontRev !== frev) {
                if (this._lmEmFam !== fam || this._lmEmWt !== wt) this._lmEmFont = wt + ' 100px ' + lmLabelFamily(fam);
                if (this._lmEmMFam !== mfam || this._lmEmMWt !== mwt) this._lmMassEmFont = mwt + ' 100px ' + lmLabelFamily(mfam);
                this._lmEmFam = fam;
                this._lmEmWt = wt;
                this._lmEmMFam = mfam;
                this._lmEmMWt = mwt;
                this._lmEmFs = fst;
                this._lmEmFontRev = frev;
                this._lmEmGen = (this._lmEmGen || 0) + 1;
            }
        },
        /* The prepared overlay context for a mark of a WebGL cell, set to that cell's transform
         * (style may carry a per-cell offset) and alpha; null when this frame has none. The
         * caller restores it. */
        _lmFgFor(style) {
            var fg = this._foregroundCtx;
            if (!fg || fg === style) return null;
            fg.save();
            if (typeof style.getTransform === 'function') fg.setTransform(style.getTransform());
            /* a canvas of the PixiJS ordered mode starts at its box (_lmPixiSlotOf) */
            var _pxFg = /** @type {CanvasRenderingContext2D & { _lmPxSlot?: boolean, _lmPxOx: number, _lmPxOy: number }} */ ((fg) as CanvasRenderingContext2D & { _lmPxSlot?: boolean, _lmPxOx: number, _lmPxOy: number });
            if (_pxFg._lmPxSlot) this._lmPixiSlotShift(_pxFg);
            fg.globalAlpha = style.globalAlpha;
            return fg;
        },
        /* Overlay backing store at the size of the frame (physical pixels). Resizing clears
         * it, so this runs before anything is drawn on it in a frame. */
        _lmFitOverlay() {
            var c = this.overlayCanvas;
            if (!c) return;
            var d = this.dpr || 1;
            var pw = Math.round((this.canvasWidth || window.innerWidth) * d);
            var ph = Math.round((this.canvasHeight || window.innerHeight) * d);
            if (Math.abs(c.width - pw) > 1 || Math.abs(c.height - ph) > 1) {
                /* each assignment resets the backing store: only the axis that differs (#74 PX-BRIDGE-EXACT-WORK A) */
                if (c.width !== pw) c.width = pw;
                if (c.height !== ph) c.height = ph;
                this._lmOverlayDirty = false;
            }
        },

        canDrawWebGLPrimitive() {
            /*
             * Arbitrary Canvas primitives cannot be interleaved correctly with a
             * separate WebGL DOM canvas. Keep non-cell primitives on Canvas.
             */
            return false;
        },

        resizeCanvas() {
            /* not set up yet (start not finished, or stopped by an error): nothing to size; the
             * window resize / phone hooks call this early (Cannot set properties of null) */
            if (!this.canvas) return;
            var dpr =
                (
                    defaultmapsettings.highDPI ||
                    window.LM_IS_MOBILE
                )
                    ? Math.min(
                        window.devicePixelRatio ||
                        1,
                        2
                    )
                    : 1;

            /* Quality setting / scale_setting (application.setCanvasScale):
             * a scale below 1 lowers the backing-store resolution. Larger
             * values (Retina, a saved pixel ratio) stay governed by highDPI. */
            var qualityScale =
                window.application &&
                window.application.canvasScale;

            if (
                typeof qualityScale === 'number' &&
                isFinite(qualityScale) &&
                qualityScale > 0 &&
                qualityScale < 1
            ) {
                dpr *= qualityScale;
            }

            var prevDpr =
                this.dpr;

            this.dpr =
                dpr;

            window.LM_DPR =
                dpr;

            /* Text sprites are rasterized at LM_DPR and only redrawn on
             * change: re-rasterize them so they keep their on-screen size. */
            if (
                prevDpr &&
                prevDpr !== dpr &&
                LM &&
                LM.cells
            ) {
                for (var ci = 0; ci < LM.cells.length; ci++) {
                    var rc = LM.cells[ci];
                    if (!rc) continue;
                    if (rc.nickCanvas) rc.nickCanvas.redraw = true;
                    if (rc.massCanvas) rc.massCanvas.redraw = true;
                    if (rc.mergeCanvas) rc.mergeCanvas.redraw = true;
                    if (rc.chatCanvas) rc.chatCanvas.redraw = true;
                }
            }

            this.canvasWidth =
                window.innerWidth;

            this.canvasHeight =
                window.innerHeight;

            var physicalWidth =
                Math.max(
                    1,
                    Math.round(
                        this.canvasWidth *
                        dpr
                    )
                );

            var physicalHeight =
                Math.max(
                    1,
                    Math.round(
                        this.canvasHeight *
                        dpr
                    )
                );

            /*
             * ============================================================
             * Canvas2D WORLD
             * ============================================================
             */

            /* a canvas is sized only when its size changes: setting width/height reallocates
             * (and clears) the backing store and the GL drawing buffers, every tab return and
             * window resize did it for all five layers */
            /** @param {HTMLCanvasElement} c */
            function _lmSize(c: HTMLCanvasElement) {
                if (c.width !== physicalWidth) c.width = physicalWidth;
                if (c.height !== physicalHeight) c.height = physicalHeight;
            }

            _lmSize(this.canvas);

            this.canvas.style.width =
                this.canvasWidth +
                'px';

            this.canvas.style.height =
                this.canvasHeight +
                'px';

            LM.canvasWidth =
                this.canvasWidth;

            LM.canvasHeight =
                this.canvasHeight;

            /*
             * ============================================================
             * BACKGROUND IMAGE LAYER
             * ============================================================
             */

            if (this.backgroundCanvas) {
                _lmSize(this.backgroundCanvas);

                this.backgroundCanvas.style.width =
                    this.canvasWidth +
                    'px';

                this.backgroundCanvas.style.height =
                    this.canvasHeight +
                    'px';
            }

            /*
             * ============================================================
             * DEDICATED WEBGL GRID
             * ============================================================
             */

            if (this.gridCanvas) {
                _lmSize(this.gridCanvas);

                this.gridCanvas.style.width =
                    this.canvasWidth +
                    'px';

                this.gridCanvas.style.height =
                    this.canvasHeight +
                    'px';

                if (this.gridGl) {
                    this._lmGlViewport(this.gridGl, physicalWidth, physicalHeight);
                }
            }

            /*
             * ============================================================
             * MAIN WEBGL WORLD
             * ============================================================
             */

            if (this.glCanvas) {
                _lmSize(this.glCanvas);

                this.glCanvas.style.width =
                    this.canvasWidth +
                    'px';

                this.glCanvas.style.height =
                    this.canvasHeight +
                    'px';

                if (this.gl) {
                    this._lmGlViewport(this.gl, physicalWidth, physicalHeight);
                }
            }

            /*
             * ============================================================
             * FOREGROUND
             * ============================================================
             */

            if (this.overlayCanvas) {
                _lmSize(this.overlayCanvas);

                this.overlayCanvas.style.width =
                    this.canvasWidth +
                    'px';

                this.overlayCanvas.style.height =
                    this.canvasHeight +
                    'px';
            }

            /* the PixiJS screen (render-pixi-init.js) */
            if (this._lmPixi) this._lmPixiResize();
        }
    });
    window._lmCore_render_webgl_init = true;
})();
