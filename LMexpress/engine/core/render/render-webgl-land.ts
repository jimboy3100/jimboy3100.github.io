// @ts-check
/* render-webgl-land.js — WebGL terrain materials, sector labels, food & debris batching.
 */
(function () {
    var LM = window.legendmod =  ((window.legendmod || {}) as LmConnection);
    var drawRender = window.drawRender = window.legendmod2 =  ((window.drawRender || {}) as DrawRender);
    var Settings = window.Settings;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;
    window._lmMergeDescriptors(drawRender, {
        /* GLSL of the instanced food program (gridGlMapFoodProgram): shared by
         * ensureLegendWorldMapMaterialWebGL and the PixiJS food mesh
         * (render-pixi-world.js) */
        _lmGlslFood() {
            return {
                vs: `#version 300 es
                    precision highp float;
                    layout(location = 0)
                    in vec2 a_unitPosition;
                    layout(location = 1)
                    in vec2 i_center;
                    layout(location = 2)
                    in float i_radius;
                    layout(location = 3)
                    in vec4 i_color;
                    uniform vec2 u_viewCenter;
                    uniform vec2 u_viewScale;
                    /* normal food (drawFoodWebGL): world units round the pellet for its edge, and
                     * device pixels per world unit; both 0 for Expanding Land */
                    uniform float u_pad;
                    uniform float u_px;
                    out vec2 v_unitPosition;
                    out vec4 v_color;
                    out float v_rpx;
                    void main() {
                        float quadRadius =
                            i_radius +
                            u_pad;
                        vec2 worldPosition =
                            i_center +
                            a_unitPosition *
                            quadRadius;
                        vec2 clip =
                            (
                                worldPosition -
                                u_viewCenter
                            ) *
                            u_viewScale;
                        gl_Position =
                            vec4(
                                clip.x,
                                -clip.y,
                                0.0,
                                1.0
                            );
                        v_unitPosition =
                            a_unitPosition *
                            (quadRadius / i_radius);
                        v_rpx =
                            i_radius *
                            u_px;
                        v_color =
                            i_color;
                    }`,
                fs: `#version 300 es
                    precision highp float;
                    in vec2 v_unitPosition;
                    in vec4 v_color;
                    in float v_rpx;
                    out vec4 fragColor;
                    void main() {
                        float distanceFromCenter =
                            length(
                                v_unitPosition
                            );
                        float aa =
                            max(
                                fwidth(
                                    distanceFromCenter
                                ),
                                0.001
                            );
                        float bodyAlpha =
                            1.0 -
                            smoothstep(
                                1.0 - aa,
                                1.0 + aa,
                                distanceFromCenter
                            );
                        /* normal food: the canvas edge, coverage falling over one pixel
                         * (Chrome's canvas circle sits ~0.1 px inside the exact one) */
                        if (
                            v_rpx >
                            0.0
                        ) {
                            bodyAlpha =
                                clamp(
                                    v_rpx *
                                    (1.0 - distanceFromCenter) +
                                    0.4,
                                    0.0,
                                    1.0
                                );
                        }
                        if (
                            bodyAlpha <=
                            0.001
                        ) {
                            discard;
                        }
                        fragColor =
                            vec4(
                                v_color.rgb,
                                v_color.a *
                                bodyAlpha
                            );
                    }`
            };
        },
        /* GLSL of the Expanding Land map material program (gridGlMapMaterialProgram: triangles of
         * deformed positions and colours, _flushLegendWorldMapTriangleBatch): shared by
         * ensureLegendWorldMapMaterialWebGL and the PixiJS land meshes
         * (render-pixi-world.js) */
        _lmGlslElMap() {
            return {
                vs: `#version 300 es
                    precision highp float;
                    layout(location = 0)
                    in vec2 a_position;
                    layout(location = 1)
                    in vec4 a_color;
                    uniform vec2 u_viewCenter;
                    uniform vec2 u_viewScale;
                    out vec4 v_color;
                    void main() {
                        vec2 clip =
                            (
                                a_position -
                                u_viewCenter
                            ) *
                            u_viewScale;
                        gl_Position =
                            vec4(
                                clip.x,
                                -clip.y,
                                0.0,
                                1.0
                            );
                        v_color =
                            a_color;
                    }`,
                fs: `#version 300 es
                    precision highp float;
                    in vec4 v_color;
                    out vec4 fragColor;
                    void main() {
                        if (
                            v_color.a <=
                            0.001
                        ) {
                            discard;
                        }
                        fragColor =
                            v_color;
                    }`
            };
        },
        ensureLegendWorldMapMaterialWebGL() {
            /* the PixiJS land meshes (render-pixi-world.js) */
            if (this._lmPixi) return this._lmPixiLandReady();
            var gl =
                this.gridGl;
            if (!gl || gl.isContextLost()) {
                return false;
            }
            /*
             * A restored context can be the same JS object as the lost one: the
             * loss (_lmGridMarkLost) drops these members, so programs present
             * for the exact current gridGl belong to its live generation.
             */
            if (
                this._elMapMaterialContext === gl &&
                this.gridGlMapMaterialProgram &&
                this.gridGlMapMaterialVAO &&
                this.gridGlMapMaterialVBO &&
                this.gridGlMapFoodProgram &&
                this.gridGlMapFoodVAO &&
                this.gridGlMapFoodQuadVBO &&
                this.gridGlMapFoodInstanceVBO
            ) {
                return true;
            }
            /* the build failed in this context: not again every frame (cleared on context loss/restore) */
            if (this._elMapMaterialFail === gl) {
                return false;
            }
            this._lmGlDispose(null, this._lmGlSets.elMap, this._lmGlSets.elMapBytes);
            this._lmGlDispose(null, this._lmGlSets.elMapLoc);
            var self =
                this;
            try {
                /*
                 * ========================================================
                 * POLYLINE / TRIANGLE PROGRAM
                 * ========================================================
                 *
                 * Used for:
                 *
                 *      grid
                 *      sector boundaries
                 *      map border
                 *      border glow
                 *      debris streaks
                 *
                 *
                 * Positions are already deformed in JavaScript by the
                 * existing Expanding Land deformation field.
                 */
                var materialGlsl = self._lmGlslElMap(), materialVertexSource = materialGlsl.vs;
                var materialFragmentSource = materialGlsl.fs;
                /* throws = true: it throws instead of returning null */
                var materialProgram =
                     ((self._lmGlLinkProgram(gl, materialVertexSource, materialFragmentSource, 'Expanding Land map-material', true)) as WebGLProgram);
                this.gridGlMapMaterialProgram =
                    materialProgram;
                this.grid_u_elMap_viewCenter =
                    gl.getUniformLocation(
                        materialProgram,
                        'u_viewCenter'
                    );
                this.grid_u_elMap_viewScale =
                    gl.getUniformLocation(
                        materialProgram,
                        'u_viewScale'
                    );
                this.gridGlMapMaterialVBO =
                    gl.createBuffer();
                this.gridGlMapMaterialVAO =
                    gl.createVertexArray();
                this._lmGlVao(gl, this.gridGlMapMaterialVAO);
                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.gridGlMapMaterialVBO
                );
                /*
                 * Vertex layout:
                 *
                 *      x
                 *      y
                 *      r
                 *      g
                 *      b
                 *      a
                 *
                 * 6 floats = 24 bytes.
                 */
                var mapMaterialStride =
                    6 * 4;
                gl.enableVertexAttribArray(
                    0
                );
                gl.vertexAttribPointer(
                    0,
                    2,
                    gl.FLOAT,
                    false,
                    mapMaterialStride,
                    0
                );
                gl.enableVertexAttribArray(
                    1
                );
                gl.vertexAttribPointer(
                    1,
                    4,
                    gl.FLOAT,
                    false,
                    mapMaterialStride,
                    2 * 4
                );
                this._lmGlVao(gl, null);
                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    null
                );
                /*
                 * ========================================================
                 * INSTANCED FOOD PROGRAM
                 * ========================================================
                 *
                 * One four-vertex quad per pellet.
                 *
                 * The fragment shader analytically cuts an antialiased
                 * circle out of the quad.
                 *
                 * Instance layout:
                 *
                 *      center.x
                 *      center.y
                 *      radius
                 *      r
                 *      g
                 *      b
                 *      a
                 *
                 * 7 floats = 28 bytes.
                 */
                var foodVertexSource = self._lmGlslFood().vs;
                var foodFragmentSource = self._lmGlslFood().fs;
                /* throws = true: it throws instead of returning null */
                var foodProgram =
                     ((self._lmGlLinkProgram(gl, foodVertexSource, foodFragmentSource, 'Expanding Land map-material', true)) as WebGLProgram);
                this.gridGlMapFoodProgram =
                    foodProgram;
                this.grid_u_elFood_viewCenter =
                    gl.getUniformLocation(
                        foodProgram,
                        'u_viewCenter'
                    );
                this.grid_u_elFood_viewScale =
                    gl.getUniformLocation(
                        foodProgram,
                        'u_viewScale'
                    );
                this.grid_u_elFood_pad =
                    gl.getUniformLocation(
                        foodProgram,
                        'u_pad'
                    );
                this.grid_u_elFood_px =
                    gl.getUniformLocation(
                        foodProgram,
                        'u_px'
                    );
                /*
                 * Static unit quad.
                 *
                 * TRIANGLE_STRIP order:
                 *
                 *      -1,-1
                 *      +1,-1
                 *      -1,+1
                 *      +1,+1
                 */
                this.gridGlMapFoodQuadVBO =
                    gl.createBuffer();
                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.gridGlMapFoodQuadVBO
                );
                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    new Float32Array([
                        -1, -1,
                         1, -1,
                        -1,  1,
                         1,  1
                    ]),
                    gl.STATIC_DRAW
                );
                this.gridGlMapFoodInstanceVBO =
                    gl.createBuffer();
                this.gridGlMapFoodVAO =
                    gl.createVertexArray();
                this._lmGlVao(gl, this.gridGlMapFoodVAO);
                /*
                 * Attribute 0:
                 *
                 * static unit quad position.
                 */
                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.gridGlMapFoodQuadVBO
                );
                gl.enableVertexAttribArray(
                    0
                );
                gl.vertexAttribPointer(
                    0,
                    2,
                    gl.FLOAT,
                    false,
                    2 * 4,
                    0
                );
                gl.vertexAttribDivisor(
                    0,
                    0
                );
                /*
                 * Instance attributes.
                 */
                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.gridGlMapFoodInstanceVBO
                );
                var foodStride =
                    7 * 4;
                /*
                 * Attribute 1:
                 *
                 * centre XY.
                 */
                gl.enableVertexAttribArray(
                    1
                );
                gl.vertexAttribPointer(
                    1,
                    2,
                    gl.FLOAT,
                    false,
                    foodStride,
                    0
                );
                gl.vertexAttribDivisor(
                    1,
                    1
                );
                /*
                 * Attribute 2:
                 *
                 * radius.
                 */
                gl.enableVertexAttribArray(
                    2
                );
                gl.vertexAttribPointer(
                    2,
                    1,
                    gl.FLOAT,
                    false,
                    foodStride,
                    2 * 4
                );
                gl.vertexAttribDivisor(
                    2,
                    1
                );
                /*
                 * Attribute 3:
                 *
                 * RGBA.
                 */
                gl.enableVertexAttribArray(
                    3
                );
                gl.vertexAttribPointer(
                    3,
                    4,
                    gl.FLOAT,
                    false,
                    foodStride,
                    3 * 4
                );
                gl.vertexAttribDivisor(
                    3,
                    1
                );
                this._lmGlVao(gl, null);
                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    null
                );
                /*
                 * Reusable CPU buffers.
                 *
                 * They grow only when required; there is no per-frame
                 * Float32Array allocation.
                 */
                this._elMapTriangleData =
                    new Float32Array(
                        65536
                    );
                this._elMapTriangleWrite =
                    0;
                this._elMapFoodData =
                    new Float32Array(
                        8192 * 7
                    );
                this._elMapFoodColorCache =
                    new Map();
                this._elMapScratchColor =
                    [
                        1,
                        1,
                        1,
                        1
                    ];
                this._elMapMaterialContext =
                    gl;
                return true;
            }
            catch (error) {
                console.error(
                    '[Expanding Land WebGL Map Material] Initialization failed:',
                    error
                );
                /* delete what was built before the throw, and latch the failure for this context */
                this._lmGlVao(gl, null);
                gl.bindBuffer(gl.ARRAY_BUFFER, null);
                this._lmGlDispose(gl, this._lmGlSets.elMap);
                if (!gl.isContextLost()) {
                    this._elMapMaterialFail = gl;
                }
                return false;
            }
        },
        /*
         * Grow the reusable triangle buffer.
         */
        _ensureLegendWorldMapTriangleCapacity(
            additionalFloats
        ) {
            var writeIndex =
                this._elMapTriangleWrite ||
                0;
            var required =
                writeIndex +
                additionalFloats;
            var data =
                this._elMapTriangleData;
            if (
                data &&
                data.length >=
                    required
            ) {
                return data;
            }
            var capacity =
                data
                    ? data.length
                    : 65536;
            while (
                capacity <
                required
            ) {
                capacity *=
                    2;
            }
            var next =
                new Float32Array(
                    capacity
                );
            if (
                data &&
                writeIndex >
                    0
            ) {
                next.set(
                    data.subarray(
                        0,
                        writeIndex
                    )
                );
            }
            this._elMapTriangleData =
                next;
            return next;
        },
        /*
         * Push one XY + RGBA vertex.
         */
        _writeLegendWorldMapVertex(
            x,
            y,
            rgba
        ) {
            var data =
                this
                    ._ensureLegendWorldMapTriangleCapacity(
                        6
                    );
            var index =
                this._elMapTriangleWrite ||
                0;
            data[index++] =
                x;
            data[index++] =
                y;
            data[index++] =
                rgba[0];
            data[index++] =
                rgba[1];
            data[index++] =
                rgba[2];
            data[index++] =
                rgba[3];
            this._elMapTriangleWrite =
                index;
        },
        /*
         * Turn one world-space line segment into a six-vertex quad.
         *
         * We intentionally do NOT use gl.LINE_STRIP:
         *
         *      line widths > 1 are not portable in WebGL.
         *
         * Explicit triangles guarantee the requested world-space width.
         */
        _writeLegendWorldMapSegment(
            x1,
            y1,
            x2,
            y2,
            lineWidth,
            rgba
        ) {
            var dx =
                x2 -
                x1;
            var dy =
                y2 -
                y1;
            var length =
                Math.sqrt(
                    dx * dx +
                    dy * dy
                );
            if (
                !Number.isFinite(
                    length
                ) ||
                length <
                    0.0001
            ) {
                return;
            }
            var width =
                Number(
                    lineWidth
                );
            if (
                !Number.isFinite(
                    width
                ) ||
                width <=
                    0
            ) {
                return;
            }
            var half =
                width *
                0.5;
            var nx =
                -dy /
                length *
                half;
            var ny =
                dx /
                length *
                half;
            var ax =
                x1 +
                nx;
            var ay =
                y1 +
                ny;
            var bx =
                x1 -
                nx;
            var by =
                y1 -
                ny;
            var cx =
                x2 +
                nx;
            var cy =
                y2 +
                ny;
            var dx2 =
                x2 -
                nx;
            var dy2 =
                y2 -
                ny;
            /*
             * Triangle 1.
             */
            this._writeLegendWorldMapVertex(
                ax,
                ay,
                rgba
            );
            this._writeLegendWorldMapVertex(
                bx,
                by,
                rgba
            );
            this._writeLegendWorldMapVertex(
                cx,
                cy,
                rgba
            );
            /*
             * Triangle 2.
             */
            this._writeLegendWorldMapVertex(
                cx,
                cy,
                rgba
            );
            this._writeLegendWorldMapVertex(
                bx,
                by,
                rgba
            );
            this._writeLegendWorldMapVertex(
                dx2,
                dy2,
                rgba
            );
        },
        /*
         * Parse:
         *
         *      #RGB
         *      #RRGGBB
         *      #RRGGBBAA
         *      rgb(...)
         *      rgba(...)
         *
         * into normalized RGBA.
         */
        _legendWorldMapParseRGBA(
            value,
            fallback,
            alphaMultiplier
        ) {
            var source =
                typeof value ===
                    'string'
                    ? value.trim()
                    : '';
            var fallbackSource =
                typeof fallback ===
                    'string'
                    ? fallback.trim()
                    : '#ffffff';
            var multiplier =
                Number(
                    alphaMultiplier
                );
            if (
                !Number.isFinite(
                    multiplier
                )
            ) {
                multiplier =
                    1;
            }
            multiplier =
                Math.max(
                    0,
                    Math.min(
                        1,
                        multiplier
                    )
                );
            /*
             * rgb()/rgba().
             */
            var rgbaMatch =
                source.match(
                    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i
                );
            if (rgbaMatch) {
                var rr =
                    Math.max(
                        0,
                        Math.min(
                            255,
                            Number(
                                rgbaMatch[1]
                            ) ||
                            0
                        )
                    ) /
                    255;
                var rg =
                    Math.max(
                        0,
                        Math.min(
                            255,
                            Number(
                                rgbaMatch[2]
                            ) ||
                            0
                        )
                    ) /
                    255;
                var rb =
                    Math.max(
                        0,
                        Math.min(
                            255,
                            Number(
                                rgbaMatch[3]
                            ) ||
                            0
                        )
                    ) /
                    255;
                var ra =
                    rgbaMatch[4] !==
                        undefined
                        ? Number(
                            rgbaMatch[4]
                        )
                        : 1;
                if (
                    !Number.isFinite(
                        ra
                    )
                ) {
                    ra =
                        1;
                }
                return [
                    rr,
                    rg,
                    rb,
                    Math.max(
                        0,
                        Math.min(
                            1,
                            ra
                        )
                    ) *
                        multiplier
                ];
            }
            /*
             * Hex.
             */
            function parseHex(
                stringValue: unknown
            ): number[] | null {
                var hex =
                    String(
                        stringValue ||
                        ''
                    )
                        .trim()
                        .replace(
                            /^#/,
                            ''
                        );
                if (
                    hex.length ===
                    3
                ) {
                    hex =
                        hex[0] +
                        hex[0] +
                        hex[1] +
                        hex[1] +
                        hex[2] +
                        hex[2];
                }
                var alpha =
                    1;
                if (
                    hex.length ===
                    8
                ) {
                    var alphaByte =
                        parseInt(
                            hex.slice(
                                6,
                                8
                            ),
                            16
                        );
                    if (
                        Number.isFinite(
                            alphaByte
                        )
                    ) {
                        alpha =
                            alphaByte /
                            255;
                    }
                    hex =
                        hex.slice(
                            0,
                            6
                        );
                }
                if (
                    !/^[0-9a-f]{6}$/i
                        .test(hex)
                ) {
                    return null;
                }
                var color =
                    parseInt(
                        hex,
                        16
                    );
                return [
                    ((
                            color >>
                            16
                        ) &
                        255
                    ) /
                        255, ((
                            color >>
                            8
                        ) &
                        255
                    ) /
                        255, (
                        color &
                        255
                    ) /
                        255,
                    alpha
                ];
            }
            var parsed =
                parseHex(
                    source
                );
            if (!parsed) {
                parsed =
                    parseHex(
                        fallbackSource
                    );
            }
            if (!parsed) {
                parsed =
                    [
                        1,
                        1,
                        1,
                        1
                    ];
            }
            parsed[3] *=
                multiplier;
            return parsed;
        },
        /*
         * Upload and draw the currently-written triangle stream.
         */
        _flushLegendWorldMapTriangleBatch() {
            if (
                !this.ensureLegendWorldMapMaterialWebGL()
            ) {
                return false;
            }
            if (this._lmPixi) return this._lmPixiLandFlush();
            var usedFloats =
                this._elMapTriangleWrite ||
                0;
            if (
                usedFloats <=
                0
            ) {
                return true;
            }
            /* ensureLegendWorldMapMaterialWebGL() returned true above: gridGl is set */
            var gl =
                 ((this.gridGl) as WebGL2RenderingContext);
            var viewScale = Number(this.scale), width = Number(this.canvasWidth), height = Number(this.canvasHeight);
            if (!this._lmGridGlView(viewScale, width, height)) {
                return false;
            }
            this._lmGlPass(gl, this.gridGlMapMaterialProgram, this.gridGlMapMaterialVAO, 1, 0);
            gl.uniform2f(
                this.grid_u_elMap_viewCenter,
                this.camX || 0,
                this.camY || 0
            );
            gl.uniform2f(
                this.grid_u_elMap_viewScale,
                2.0 *
                    viewScale /
                    width,
                2.0 *
                    viewScale /
                    height
            );
            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                this.gridGlMapMaterialVBO
            );
            var usedBytes =
                usedFloats *
                4;
            if (
                this._elMapTriangleGpuBytes <
                    usedBytes
            ) {
                var reserveBytes =
                    this._elMapTriangleData
                        .byteLength;
                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    reserveBytes,
                    gl.DYNAMIC_DRAW
                );
                this._elMapTriangleGpuBytes =
                    reserveBytes;
            }
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._elMapTriangleData, 0, usedFloats);
            gl.drawArrays(
                gl.TRIANGLES,
                0,
                usedFloats /
                    6
            );
            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                null
            );
            return true;
        },
        /*
         * ================================================================
         * DRAW DEFORMED GRID / SECTORS / BORDER
         * ================================================================
         */
        drawLegendWorldMapMaterialWebGL() {
            /* (PixiJS: the material meshes go to the grid layer) */
            if (this._lmPixi) this._lmPixi.landTo = 0;
            if (
                !this.isLegendWorldMapDeformationVisible ||
                !this.isLegendWorldMapDeformationVisible()
            ) {
                return false;
            }
            if (
                !this.ensureLegendWorldMapMaterialWebGL()
            ) {
                return false;
            }
            var viewScale =
                Number(
                    this.scale
                );
            if (
                !Number.isFinite(
                    viewScale
                ) ||
                viewScale <=
                    0
            ) {
                return false;
            }
            var mapMinX =
                Number(
                    LM.mapMinX
                );
            var mapMinY =
                Number(
                    LM.mapMinY
                );
            var mapMaxX =
                Number(
                    LM.mapMaxX
                );
            var mapMaxY =
                Number(
                    LM.mapMaxY
                );
            if (
                !Number.isFinite(mapMinX) ||
                !Number.isFinite(mapMinY) ||
                !Number.isFinite(mapMaxX) ||
                !Number.isFinite(mapMaxY) ||
                mapMaxX <= mapMinX ||
                mapMaxY <= mapMinY
            ) {
                return false;
            }
            this._elMapTriangleWrite =
                0;
            var self =
                this;
            /*
             * Draw a logically straight world-space line as a CURVED
             * polyline after passing every sample through the deformation
             * field.
             */
            /*
             * ============================================================
             * DEFORMED + MATERIALIZED LINE
             * ============================================================
             *
             * Geometry:
             *
             *      existing deformWorldPoint()
             *
             * Opacity/fracture:
             *
             *      getLegendWorldLandMaterialAlpha()
             *
             * No second geometry system.
             */
            /* * * */
            function appendDeformedCurve(
                x1: number,
                y1: number,
                x2: number,
                y2: number,
                rgba: number[],
                lineWidth: number,
                sampleCount: number,
                materialKind?: string
            ) {
                sampleCount =
                    Math.max(
                        1,
                        Math.min(
                            64,
                            sampleCount |
                                0
                        )
                    );
                var pointA =
                    self._elMapPointA;
                var pointB =
                    self._elMapPointB;
                self.getLegendWorldMapRenderPoint(
                    x1,
                    y1,
                    pointA
                );
                var previousRawX =
                    x1;
                var previousRawY =
                    y1;
                /*
                 * Already-created reusable RGBA array.
                 *
                 * No per-segment allocation.
                 */
                var segmentRGBA =
                    self._elMapScratchColor;
                for (
                    var sampleIndex =
                        1;
                    sampleIndex <=
                        sampleCount;
                    sampleIndex++
                ) {
                    var t =
                        sampleIndex /
                        sampleCount;
                    var rawX =
                        x1 +
                        (
                            x2 -
                            x1
                        ) *
                        t;
                    var rawY =
                        y1 +
                        (
                            y2 -
                            y1
                        ) *
                        t;
                    self.getLegendWorldMapRenderPoint(
                        rawX,
                        rawY,
                        pointB
                    );
                    /*
                     * Test the middle of this line segment.
                     */
                    var materialAlpha =
                        self.getLegendWorldLandMaterialAlpha((
                                previousRawX +
                                rawX
                            ) *
                                0.5, (
                                previousRawY +
                                rawY
                            ) *
                                0.5,
                            materialKind ||
                                'grid'
                        );
                    /*
                     * Skip fully destroyed/unformed fragments completely.
                     */
                    if (
                        materialAlpha >
                            0.002
                    ) {
                        segmentRGBA[0] =
                            rgba[0];
                        segmentRGBA[1] =
                            rgba[1];
                        segmentRGBA[2] =
                            rgba[2];
                        segmentRGBA[3] =
                            rgba[3] *
                            materialAlpha;
                        self._writeLegendWorldMapSegment(
                            pointA.x,
                            pointA.y,
                            pointB.x,
                            pointB.y,
                            lineWidth,
                            segmentRGBA
                        );
                    }
                    previousRawX =
                        rawX;
                    previousRawY =
                        rawY;
                    var swap =
                        pointA;
                    pointA =
                        pointB;
                    pointB =
                        swap;
                }
            }
            /*
             * ============================================================
             * VISIBLE WORLD BOUNDS
             * ============================================================
             *
             * Grid and sector geometry is culled before tessellation.
             *
             * Border geometry is cheap enough to retain in full.
             */
            var halfViewW =
                this.canvasWidth *
                0.5 /
                viewScale;
            var halfViewH =
                this.canvasHeight *
                0.5 /
                viewScale;
            var viewMargin =
                300 /
                Math.max(
                    viewScale,
                    0.001
                );
            var viewMinX =
                Math.max(
                    mapMinX, (
                        this.camX ||
                        0
                    ) -
                        halfViewW -
                        viewMargin
                );
            var viewMaxX =
                Math.min(
                    mapMaxX, (
                        this.camX ||
                        0
                    ) +
                        halfViewW +
                        viewMargin
                );
            var viewMinY =
                Math.max(
                    mapMinY, (
                        this.camY ||
                        0
                    ) -
                        halfViewH -
                        viewMargin
                );
            var viewMaxY =
                Math.min(
                    mapMaxY, (
                        this.camY ||
                        0
                    ) +
                        halfViewH +
                        viewMargin
                );
            /*
             * ============================================================
             * DEFORMED GRID
             * ============================================================
             */
            if (
                defaultmapsettings.showGrid &&
                viewMaxX >
                    viewMinX &&
                viewMaxY >
                    viewMinY
            ) {
                /*
                 * Preserve the existing 100-world-unit base grid.
                 *
                 * At extreme zoom-out use exact powers of two so the
                 * retained lines stay anchored to the same world origin.
                 */
                var gridSpacing =
                    100;
                while (
                    gridSpacing *
                        viewScale <
                    14
                ) {
                    gridSpacing *=
                        2;
                }
                var gridRGBA =
                    this._legendWorldMapParseRGBA(
                        defaultSettings.gridColor ||
                            'rgba(255,255,255,0.08)',
                        '#ffffff',
                        1
                    );
                var gridWidth =
                    Math.max(
                        0.5,
                        1.15 /
                            Math.max(
                                viewScale,
                                0.001
                            )
                    );
                var visibleWidth =
                    viewMaxX -
                    viewMinX;
                var visibleHeight =
                    viewMaxY -
                    viewMinY;
                var verticalSamples =
                    Math.max(
                        4,
                        Math.min(
                            32,
                            Math.ceil(
                                visibleHeight /
                                Math.max(
                                    gridSpacing *
                                        2,
                                    400
                                )
                            )
                        )
                    );
                var horizontalSamples =
                    Math.max(
                        4,
                        Math.min(
                            32,
                            Math.ceil(
                                visibleWidth /
                                Math.max(
                                    gridSpacing *
                                        2,
                                    400
                                )
                            )
                        )
                    );
                /*
                 * Vertical lines.
                 */
                var firstGridX =
                    Math.floor(
                        viewMinX /
                        gridSpacing
                    ) *
                    gridSpacing;
                var verticalGuard =
                    0;
                for (
                    var gridX = firstGridX;
                    gridX <= viewMaxX &&
                    verticalGuard < 1024;
                    gridX += gridSpacing,
                    verticalGuard++
                ) {
                    if (
                        gridX <
                            mapMinX ||
                        gridX >
                            mapMaxX
                    ) {
                        continue;
                    }
                    appendDeformedCurve(
                        gridX,
                        viewMinY,
                        gridX,
                        viewMaxY,
                        gridRGBA,
                        gridWidth,
                        verticalSamples,
                        'grid'
                    );
                }
                /*
                 * Horizontal lines.
                 */
                var firstGridY =
                    Math.floor(
                        viewMinY /
                        gridSpacing
                    ) *
                    gridSpacing;
                var horizontalGuard =
                    0;
                for (
                    var gridY = firstGridY;
                    gridY <= viewMaxY &&
                    horizontalGuard < 1024;
                    gridY += gridSpacing,
                    horizontalGuard++
                ) {
                    if (
                        gridY <
                            mapMinY ||
                        gridY >
                            mapMaxY
                    ) {
                        continue;
                    }
                    appendDeformedCurve(
                        viewMinX,
                        gridY,
                        viewMaxX,
                        gridY,
                        gridRGBA,
                        gridWidth,
                        horizontalSamples,
                        'grid'
                    );
                }
            }
            /*
             * ============================================================
             * DEFORMED SECTOR BOUNDARIES
             * ============================================================
             *
             * Sector labels remain Canvas text because they are text, not
             * map geometry. The lines themselves are WebGL material.
             */
            if (
                defaultmapsettings.showBgSectors
            ) {
                var sectorsX =
                    Number(
                        defaultSettings.sectorsX
                    );
                var sectorsY =
                    Number(
                        defaultSettings.sectorsY
                    );
                if (
                    !Number.isFinite(
                        sectorsX
                    ) ||
                    sectorsX <
                        1
                ) {
                    sectorsX =
                        5;
                }
                if (
                    !Number.isFinite(
                        sectorsY
                    ) ||
                    sectorsY <
                        1
                ) {
                    sectorsY =
                        5;
                }
                sectorsX =
                    Math.max(
                        1,
                        sectorsX |
                            0
                    );
                sectorsY =
                    Math.max(
                        1,
                        sectorsY |
                            0
                    );
                var sectorWidth =
                    Number(
                        defaultSettings.sectorsWidth
                    );
                if (
                    !Number.isFinite(
                        sectorWidth
                    ) ||
                    sectorWidth <=
                        0
                ) {
                    sectorWidth =
                        2;
                }
                sectorWidth =
                    Math.max(
                        sectorWidth,
                        1.2 /
                            Math.max(
                                viewScale,
                                0.001
                            )
                    );
                /*
                 * drawSectors() currently uses gridColor as the sector LINE
                 * colour and sectorsColor for labels. Preserve that.
                 */
                var sectorRGBA =
                    this._legendWorldMapParseRGBA(
                        defaultSettings.gridColor ||
                            '#ffffff',
                        '#ffffff',
                        1
                    );
                var mapWidth =
                    mapMaxX -
                    mapMinX;
                var mapHeight =
                    mapMaxY -
                    mapMinY;
                var sectorStepX =
                    mapWidth /
                    sectorsX;
                var sectorStepY =
                    mapHeight /
                    sectorsY;
                var sectorVerticalSamples =
                    Math.max(
                        8,
                        Math.min(
                            40,
                            Math.ceil(
                                mapHeight /
                                900
                            )
                        )
                    );
                var sectorHorizontalSamples =
                    Math.max(
                        8,
                        Math.min(
                            40,
                            Math.ceil(
                                mapWidth /
                                900
                            )
                        )
                    );
                for (
                    var sectorXIndex = 1;
                    sectorXIndex <
                        sectorsX;
                    sectorXIndex++
                ) {
                    var sectorX =
                        mapMinX +
                        sectorStepX *
                        sectorXIndex;
                    /*
                     * Cull completely invisible sector lines.
                     */
                    if (
                        sectorX <
                            viewMinX -
                                sectorWidth ||
                        sectorX >
                            viewMaxX +
                                sectorWidth
                    ) {
                        continue;
                    }
                    appendDeformedCurve(
                        sectorX,
                        mapMinY,
                        sectorX,
                        mapMaxY,
                        sectorRGBA,
                        sectorWidth,
                        sectorVerticalSamples,
                        'sector'
                    );
                }
                for (
                    var sectorYIndex = 1;
                    sectorYIndex <
                        sectorsY;
                    sectorYIndex++
                ) {
                    var sectorY =
                        mapMinY +
                        sectorStepY *
                        sectorYIndex;
                    if (
                        sectorY <
                            viewMinY -
                                sectorWidth ||
                        sectorY >
                            viewMaxY +
                                sectorWidth
                    ) {
                        continue;
                    }
                    appendDeformedCurve(
                        mapMinX,
                        sectorY,
                        mapMaxX,
                        sectorY,
                        sectorRGBA,
                        sectorWidth,
                        sectorHorizontalSamples,
                        'sector'
                    );
                }
            }
            /*
             * ============================================================
             * DEFORMED MAP BORDER
             * ============================================================
             *
             * Existing user border colour remains the base colour.
             *
             * Expanding Land phases temporarily blend that base toward:
             *
             *      expansion = cyan
             *      warning   = yellow
             *      danger    = orange
             *      shrinking = red
             *
             * This is presentation only.
             */
            if (
                defaultmapsettings.showMapBorders
            ) {
                var borderWidth =
                    Number(
                        defaultSettings.bordersWidth
                    );
                if (
                    !Number.isFinite(
                        borderWidth
                    ) ||
                    borderWidth <=
                        0
                ) {
                    borderWidth =
                        20;
                }
                /*
                 * Preserve minimum visible width at extreme zoom-out.
                 */
                borderWidth =
                    Math.max(
                        borderWidth,
                        3 /
                            Math.max(
                                viewScale,
                                0.001
                            )
                    );
                var halfBorder =
                    borderWidth *
                    0.5;
                var borderMinX =
                    mapMinX -
                    halfBorder;
                var borderMinY =
                    mapMinY -
                    halfBorder;
                var borderMaxX =
                    mapMaxX +
                    halfBorder;
                var borderMaxY =
                    mapMaxY +
                    halfBorder;
                var borderRGBA =
                    this._legendWorldMapParseRGBA(
                        _lmBorderColorNow() ||
                            '#ff0000',
                        '#ff0000',
                        1
                    );
                /*
                 * ========================================================
                 * PHASE-REACTIVE BORDER MATERIAL
                 * ========================================================
                 */
                var borderPhase =
                    this._elMapDeform
                        ?
                        this._elMapDeform.phase
                        :
                        0;
                var borderPulse =
                    0.5 +
                    0.5 *
                    Math.sin(
                        performance.now() *
                            0.007
                    );
                /*
                 * Default tint = user's own border.
                 */
                var phaseR =
                    borderRGBA[0];
                var phaseG =
                    borderRGBA[1];
                var phaseB =
                    borderRGBA[2];
                var phaseMix =
                    0;
                /*
                 * Expansion.
                 */
                if (
                    borderPhase ===
                        1
                ) {
                    phaseR =
                        0.18;
                    phaseG =
                        0.78;
                    phaseB =
                        1.00;
                    phaseMix =
                        0.68;
                }
                /*
                 * Contraction warning.
                 */
                else if (
                    borderPhase ===
                        2
                ) {
                    phaseR =
                        1.00;
                    phaseG =
                        0.82;
                    phaseB =
                        0.16;
                    phaseMix =
                        0.58;
                }
                /*
                 * Danger.
                 */
                else if (
                    borderPhase ===
                        3
                ) {
                    phaseR =
                        1.00;
                    phaseG =
                        0.34;
                    phaseB =
                        0.05;
                    phaseMix =
                        0.74;
                }
                /*
                 * Active shrinking.
                 */
                else if (
                    borderPhase ===
                        4
                ) {
                    phaseR =
                        1.00;
                    phaseG =
                        0.08;
                    phaseB =
                        0.03;
                    phaseMix =
                        0.84;
                }
                /*
                 * Blend rather than replace user theme.
                 */
                if (
                    phaseMix >
                        0
                ) {
                    var pulseMix =
                        Math.min(
                            0.94,
                            phaseMix +
                                borderPulse *
                                    0.08
                        );
                    borderRGBA[0] =
                        borderRGBA[0] *
                            (
                                1 -
                                pulseMix
                            ) +
                        phaseR *
                            pulseMix;
                    borderRGBA[1] =
                        borderRGBA[1] *
                            (
                                1 -
                                pulseMix
                            ) +
                        phaseG *
                            pulseMix;
                    borderRGBA[2] =
                        borderRGBA[2] *
                            (
                                1 -
                                pulseMix
                            ) +
                        phaseB *
                            pulseMix;
                    borderRGBA[3] =
                        Math.max(
                            borderRGBA[3],
                            0.90
                        );
                }
                var mapDimension =
                    Math.max(
                        mapMaxX -
                            mapMinX,
                        mapMaxY -
                            mapMinY
                    );
                var borderSamples =
                    Math.max(
                        16,
                        Math.min(
                            64,
                            Math.ceil(
                                mapDimension /
                                    900
                            )
                        )
                    );
                /*
                 * Circle center + radius for round border.
                 */
                var _borderCX =
                    (
                        mapMinX +
                        mapMaxX
                    ) *
                    0.5;
                var _borderCY =
                    (
                        mapMinY +
                        mapMaxY
                    ) *
                    0.5;
                var _borderR =
                    mapDimension *
                    0.5 +
                    halfBorder;
                /*
                 * ========================================================
                 * PHASE-REACTIVE GLOW
                 * ========================================================
                 */
                if (
                    defaultmapsettings.borderGlow
                ) {
                    var glowSize =
                        Number(
                            defaultSettings
                                .borderGlowSize
                        );
                    if (
                        !Number.isFinite(
                            glowSize
                        ) ||
                        glowSize <
                            0
                    ) {
                        glowSize =
                            15;
                    }
                    var glowRGBA =
                        this._legendWorldMapParseRGBA(
                            defaultSettings
                                .borderGlowColor ||
                                defaultSettings
                                    .bordersColor ||
                                '#ff0000',
                            '#ff0000',
                            0.22
                        );
                    /*
                     * Same phase colour as physical border.
                     */
                    if (
                        phaseMix >
                            0
                    ) {
                        var glowPhaseMix =
                            Math.min(
                                0.96,
                                phaseMix +
                                    0.10
                            );
                        glowRGBA[0] =
                            glowRGBA[0] *
                                (
                                    1 -
                                    glowPhaseMix
                                ) +
                            phaseR *
                                glowPhaseMix;
                        glowRGBA[1] =
                            glowRGBA[1] *
                                (
                                    1 -
                                    glowPhaseMix
                                ) +
                            phaseG *
                                glowPhaseMix;
                        glowRGBA[2] =
                            glowRGBA[2] *
                                (
                                    1 -
                                    glowPhaseMix
                                ) +
                            phaseB *
                                glowPhaseMix;
                        /*
                         * Intensify glow during active phases.
                         */
                        glowRGBA[3] =
                            Math.min(
                                0.60,
                                glowRGBA[3] +
                                    phaseMix *
                                        0.18 +
                                    borderPulse *
                                        0.06
                            );
                    }
                    /*
                     * During active shrink, enlarge the glow.
                     */
                    var phaseGlowBoost =
                        0;
                    if (
                        borderPhase ===
                            3
                    ) {
                        phaseGlowBoost =
                            glowSize *
                            0.35;
                    }
                    else if (
                        borderPhase ===
                            4
                    ) {
                        phaseGlowBoost =
                            glowSize *
                            0.65 +
                            borderPulse *
                                glowSize *
                                0.20;
                    }
                    var glowWidth =
                        borderWidth +
                        glowSize *
                            2 +
                        phaseGlowBoost;
                    /*
                     * Circular glow ring.
                     */
                    var _glowSegs =
                        borderSamples *
                        4;
                    var _glowStep =
                        (
                            Math.PI *
                            2
                        ) /
                        _glowSegs;
                    for (
                        var _gi = 0;
                        _gi < _glowSegs;
                        _gi++
                    ) {
                        var _gA0 =
                            _gi *
                            _glowStep;
                        var _gA1 =
                            (
                                _gi +
                                1
                            ) *
                            _glowStep;
                        appendDeformedCurve(
                            _borderCX +
                                Math.cos(
                                    _gA0
                                ) *
                                _borderR,
                            _borderCY +
                                Math.sin(
                                    _gA0
                                ) *
                                _borderR,
                            _borderCX +
                                Math.cos(
                                    _gA1
                                ) *
                                _borderR,
                            _borderCY +
                                Math.sin(
                                    _gA1
                                ) *
                                _borderR,
                            glowRGBA,
                            glowWidth,
                            2,
                            'border'
                        );
                    }
                }
                /*
                 * Main solid border — circular.
                 */
                var _borderSegs =
                    borderSamples *
                    4;
                var _borderStep =
                    (
                        Math.PI *
                        2
                    ) /
                    _borderSegs;
                for (
                    var _bi = 0;
                    _bi < _borderSegs;
                    _bi++
                ) {
                    var _bA0 =
                        _bi *
                        _borderStep;
                    var _bA1 =
                        (
                            _bi +
                            1
                        ) *
                        _borderStep;
                    appendDeformedCurve(
                        _borderCX +
                            Math.cos(
                                _bA0
                            ) *
                            _borderR,
                        _borderCY +
                            Math.sin(
                                _bA0
                            ) *
                            _borderR,
                        _borderCX +
                            Math.cos(
                                _bA1
                            ) *
                            _borderR,
                        _borderCY +
                            Math.sin(
                                _bA1
                            ) *
                            _borderR,
                        borderRGBA,
                        borderWidth,
                        2,
                        'border'
                    );
                }
            }
            return this
                ._flushLegendWorldMapTriangleBatch();
        },
        /*
         * ================================================================
         * SECTOR LABELS ONLY
         * ================================================================
         *
         * Geometry is WebGL.
         *
         * Text remains Canvas because raster text is not map geometry.
         *
         * Importantly, the label POSITION follows the same deformation
         * field, so the text stays attached to its sector while the terrain
         * flexes.
         */
        drawLegendWorldSectorLabelsOnly(
            ctx
        ) {
            if (
                !ctx ||
                !defaultmapsettings.showBgSectors ||
                !this.isLegendWorldMapDeformationVisible ||
                !this.isLegendWorldMapDeformationVisible()
            ) {
                return;
            }
            /*
             * Match drawSectors(type=true) behaviour.
             */
            if (
                !LM.mapOffsetFixed
            ) {
                return;
            }
            var sectorsX =
                Number(
                    defaultSettings.sectorsX
                ) ||
                5;
            var sectorsY =
                Number(
                    defaultSettings.sectorsY
                ) ||
                5;
            sectorsX =
                Math.max(
                    1,
                    sectorsX |
                        0
                );
            sectorsY =
                Math.max(
                    1,
                    sectorsY |
                        0
                );
            var minX =
                LM.mapMinX;
            var minY =
                LM.mapMinY;
            var maxX =
                LM.mapMaxX;
            var maxY =
                LM.mapMaxY;
            var stepX =
                (
                    maxX -
                    minX
                ) /
                sectorsX;
            var stepY =
                (
                    maxY -
                    minY
                ) /
                sectorsY;
            ctx.save();
            ctx.fillStyle =
                defaultSettings.sectorsColor;
            ctx.font =
                defaultSettings.sectorsFontWeight +
                    ' ' +
                    defaultSettings.sectorsFontSize +
                    'px ' +
                    defaultSettings.sectorsFontFamily;
            ctx.textAlign =
                'center';
            ctx.textBaseline =
                'middle';
            var labelPoint =
                this._elMapScratch;
            for (
                var row = 0;
                row <
                    sectorsY;
                row++
            ) {
                for (
                    var column = 0;
                    column <
                        sectorsX;
                    column++
                ) {
                    var rawX =
                        minX +
                        stepX *
                            (
                                column +
                                0.5
                            );
                    var rawY =
                        minY +
                        stepY *
                            (
                                row +
                                0.5
                            );
                    this.getLegendWorldMapRenderPoint(
                        rawX,
                        rawY,
                        labelPoint
                    );
                    var label =
                        String.fromCharCode(65 + row) + (column + 1);
                    /*
                     * ====================================================
                     * EXPANDING LAND — SECTOR LABEL MATERIALIZATION
                     * ====================================================
                     *
                     * Sector text belongs to the land underneath it.
                     *
                     * EXPANSION:
                     *
                     *      grid forms
                     *          ↓
                     *      sector structure forms
                     *          ↓
                     *      sector label fades in
                     *
                     *
                     * CONTRACTION:
                     *
                     *      label begins disappearing
                     *          ↓
                     *      sector structure fractures
                     *          ↓
                     *      land disappears
                     *
                     *
                     * This affects presentation only.
                     *
                     * No map coordinates or sector calculations change.
                     */
                    var labelAlpha =
                        this
                            .getLegendWorldLandMaterialAlpha(
                                rawX,
                                rawY,
                                'label'
                            );
                    /*
                     * Completely invisible label:
                     *
                     * don't submit Canvas text at all.
                     */
                    if (
                        labelAlpha <=
                            0.01
                    ) {
                        continue;
                    }
                    ctx.globalAlpha =
                        labelAlpha;
                    ctx.fillText(
                        label,
                        labelPoint.x,
                        labelPoint.y
                    );
                }
            }
            ctx.restore();
        },
        /*
         * Grow the reusable food-instance buffer.
         */
        _ensureLegendWorldMapFoodCapacity(
            instanceCount
        ) {
            var requiredFloats =
                Math.max(
                    1,
                    instanceCount
                ) *
                7;
            var data =
                this._elMapFoodData;
            if (
                data &&
                data.length >=
                    requiredFloats
            ) {
                return data;
            }
            var capacity =
                data
                    ? data.length
                    : 8192 *
                        7;
            while (
                capacity <
                requiredFloats
            ) {
                capacity *=
                    2;
            }
            var next =
                new Float32Array(
                    capacity
                );
            this._elMapFoodData =
                next;
            return next;
        },
        /*
         * Draw currently-populated food instances.
         */
        _drawLegendWorldMapFoodInstances(
            instanceCount
        ) {
            if (
                !this.ensureLegendWorldMapMaterialWebGL()
            ) {
                return false;
            }
            if (
                instanceCount <=
                0
            ) {
                /*
                 * Nothing visible, but the Expanding Land GPU food path
                 * successfully handled the frame.
                 */
                return true;
            }
            if (this._lmPixi) return this._lmPixiElFood(instanceCount);
            /* ensureLegendWorldMapMaterialWebGL() returned true above: gridGl is set */
            var gl =
                 ((this.gridGl) as WebGL2RenderingContext);
            var viewScale =
                Number(
                    this.scale
                );
            if (
                !Number.isFinite(
                    viewScale
                ) ||
                viewScale <=
                0
            ) {
                return false;
            }
            this._lmGlPass(gl, this.gridGlMapFoodProgram, this.gridGlMapFoodVAO, 1, 0);
            /* the Expanding Land edge (drawFoodWebGL sets its own) */
            gl.uniform1f(this.grid_u_elFood_pad, 0);
            gl.uniform1f(this.grid_u_elFood_px, 0);
            gl.uniform2f(
                this.grid_u_elFood_viewCenter,
                this.camX || 0,
                this.camY || 0
            );
            gl.uniform2f(
                this.grid_u_elFood_viewScale,
                2.0 *
                    viewScale /
                    this.canvasWidth,
                2.0 *
                    viewScale /
                    this.canvasHeight
            );
            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                this.gridGlMapFoodInstanceVBO
            );
            var usedFloats =
                instanceCount *
                7;
            var usedBytes =
                usedFloats *
                4;
            if (
                this._elMapFoodGpuBytes <
                usedBytes
            ) {
                var reserveBytes =
                    this._elMapFoodData
                        .byteLength;
                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    reserveBytes,
                    gl.DYNAMIC_DRAW
                );
                this._elMapFoodGpuBytes =
                    reserveBytes;
            }
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._elMapFoodData, 0, usedFloats);
            gl.drawArraysInstanced(
                gl.TRIANGLE_STRIP,
                0,
                4,
                instanceCount
            );
            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                null
            );
            return true;
        },
        /*
         * ================================================================
         * EXPANDING LAND — DEFORMED GPU FOOD
         * ================================================================
         */
        drawLegendWorldMapFoodWebGL(
            cellsArray
        ) {
            if (
                !this.isLegendWorldMapDeformationVisible ||
                !this.isLegendWorldMapDeformationVisible()
            ) {
                return false;
            }
            if (
                !this.ensureLegendWorldMapMaterialWebGL()
            ) {
                return false;
            }
            if (
                !cellsArray ||
                !cellsArray.length
            ) {
                return true;
            }
            var viewScale =
                Number(
                    this.scale
                );
            if (
                !Number.isFinite(
                    viewScale
                ) ||
                viewScale <=
                0
            ) {
                return false;
            }
            var data =
                this
                    ._ensureLegendWorldMapFoodCapacity(
                        cellsArray.length
                    );
            var halfW =
                this.canvasWidth *
                0.5 /
                viewScale +
                250;
            var halfH =
                this.canvasHeight *
                0.5 /
                viewScale +
                250;
            var minX =
                (
                    this.camX ||
                    0
                ) -
                halfW;
            var maxX =
                (
                    this.camX ||
                    0
                ) +
                halfW;
            var minY =
                (
                    this.camY ||
                    0
                ) -
                halfH;
            var maxY =
                (
                    this.camY ||
                    0
                ) +
                halfH;
            /* the screen, with Full Map too (it culled by the map border: every pellet of the whole
             * map went through the renderer every frame, all but the screen unseen) */
            var defaultFoodColor =
                defaultSettings.foodColor ||
                '#FF0000';
            var rainbowFood =
                !!defaultmapsettings
                    .rainbowFood;
            var foodExtra =
                Number(
                    defaultSettings.foodSize
                );
            if (
                !Number.isFinite(
                    foodExtra
                )
            ) {
                foodExtra =
                    0;
            }
            var colorCache =
                this._elMapFoodColorCache;
            if (!colorCache) {
                colorCache =
                    this._elMapFoodColorCache =
                    new Map();
            }
            /*
             * Avoid an unbounded cache if a malicious/private server sends
             * arbitrary colours.
             */
            if (
                colorCache.size >
                512
            ) {
                colorCache.clear();
            }
            var count =
                0;
            var point =
                this._elMapScratch;
            /* the Full Map food list: its entries culled first, as in drawCachedFood */
            var _fEnts = (typeof _lmFood !== 'undefined' && cellsArray === _lmFood.list) ? _lmFood.ents : null;
            var _fePad = _fEnts ? LM_FOOD_TOL + 100 : 0;
            var _feMinX = minX - _fePad, _feMaxX = maxX + _fePad, _feMinY = minY - _fePad, _feMaxY = maxY + _fePad;
            for (
                var foodIndex = 0;
                foodIndex <
                    cellsArray.length;
                foodIndex++
            ) {
                if (_fEnts) {
                    /* below only while _fEnts is set */
                    var _fe: LmFoodEntry | undefined = _fEnts[foodIndex];
                    if (_fe && (_fe.x < _feMinX || _fe.x > _feMaxX || _fe.y < _feMinY || _fe.y > _feMaxY)) continue;
                }
                var food =
                    cellsArray[
                        foodIndex
                    ];
                if (
                    !food ||
                    food.invisible
                ) {
                    continue;
                }
                var rawX =
                    Number(
                        food.x
                    );
                var rawY =
                    Number(
                        food.y
                    );
                if (
                    !Number.isFinite(rawX) ||
                    !Number.isFinite(rawY)
                ) {
                    continue;
                }
                if (
                    rawX <
                        minX ||
                    rawX >
                        maxX ||
                    rawY <
                        minY ||
                    rawY >
                        maxY
                ) {
                    continue;
                }
                this.getLegendWorldMapRenderPoint(
                    rawX,
                    rawY,
                    point
                );
                var baseRadius =
                    Number(
                        food.size
                    );
                if (
                    !Number.isFinite(
                        baseRadius
                    ) ||
                    baseRadius <=
                    0
                ) {
                    baseRadius =
                        10;
                }
                var localScale =
                    Number(
                        point.localScale
                    );
                if (
                    !Number.isFinite(
                        localScale
                    )
                ) {
                    localScale =
                        1;
                }
                /*
                 * Map strain is intentionally tiny, but clamp any corrupt
                 * state so a bad frame can never produce enormous pellets.
                 */
                localScale =
                    Math.max(
                        0.65,
                        Math.min(
                            1.35,
                            localScale
                        )
                    );
                var radius =
                    Math.max(
                        1, (
                            baseRadius +
                            foodExtra
                        ) *
                        localScale
                    );
                var colorString =
                    rainbowFood
                        ? ((_fEnts && _fe && _fe.color) ||
                            food.color ||
                            defaultFoodColor
                        )
                        : defaultFoodColor;
                var rgba =
                    colorCache.get(
                        colorString
                    );
                if (!rgba) {
                    rgba =
                        this
                            ._legendWorldMapParseRGBA(
                                colorString,
                                defaultFoodColor,
                                1
                            );
                    colorCache.set(
                        colorString,
                        rgba
                    );
                }
                /*
                 * ========================================================
                 * EXPANDING LAND — FOOD MATERIALIZATION / DISSOLUTION
                 * ========================================================
                 *
                 * Food remains completely server-authoritative.
                 *
                 * We DO NOT:
                 *
                 *      create food
                 *      delete food
                 *      move food authoritatively
                 *      delay network packets
                 *      modify food.size
                 *
                 *
                 * We only modify render alpha.
                 *
                 *
                 * EXPANSION:
                 *
                 *      void
                 *        ↓
                 *      grid begins forming
                 *        ↓
                 *      sectors form
                 *        ↓
                 *      food gradually appears
                 *
                 *
                 * CONTRACTION:
                 *
                 *      food fades first
                 *        ↓
                 *      grid/sector fractures
                 *        ↓
                 *      terrain disappears
                 *
                 *
                 * getLegendWorldLandMaterialAlpha() already owns the
                 * timing/front calculation.
                 *
                 * DO NOT create another food transition system here.
                 */
                var materialAlpha =
                    this
                        .getLegendWorldLandMaterialAlpha(
                            rawX,
                            rawY,
                            'food'
                        );
                /*
                 * Practically invisible food should not be uploaded to
                 * the GPU instance buffer at all.
                 */
                if (
                    materialAlpha <=
                        0.01
                ) {
                    continue;
                }
                var offset =
                    count *
                    7;
                data[offset] =
                    point.x;
                data[offset + 1] =
                    point.y;
                data[offset + 2] =
                    radius;
                data[offset + 3] =
                    rgba[0];
                data[offset + 4] =
                    rgba[1];
                data[offset + 5] =
                    rgba[2];
                /*
                 * Preserve the user's/server food colour alpha and multiply
                 * only by the Expanding Land material front.
                 */
                data[offset + 6] =
                    rgba[3] *
                    materialAlpha;
                count++;
            }
            return this
                ._drawLegendWorldMapFoodInstances(
                    count
                );
        },
        /*
         * Normal (undeformed) food on gridGl with the Expanding Land food program: the pellets,
         * radii, colours and colour order drawCachedFood draws (its cull box; rainbow batches in
         * the order their first pellet is met), with the canvas edge. LM.food is copied to typed
         * arrays only when it changes (_lmFoodBox.rev), the instances are made again only when that
         * copy or the cull box changes. false: nothing drawn, Canvas draws the list.
         */
        drawFoodWebGL(list) {
            /* the PixiJS food mesh (render-pixi-world.js) */
            if (this._lmPixi) return this.drawPixiFood(list);
            var gl = this.gridGl, s = this.scale, cx = this.camX, cy = this.camY;
            if (!gl || !this.gridGlMapFoodProgram || !(s > 0) || !Number.isFinite(cx) || !Number.isFinite(cy)) return false;
            if (!list || !list.length) return true;
            var T = this._lmFoodPrep(list);
            if (!T || T.tr) return false;
            var S = this._lmFoodSlot(gl, this._lmFoodMain ? 0 : 1);
            if (!S) return false;
            if (this._lmFoodFill(T, S)) {
                if (S.n > 0) {
                    try {
                        gl.bindBuffer(gl.ARRAY_BUFFER, S.vbo);
                        if (S.bytes < S.n * 28) {
                            /* S.data: made by _lmFoodInst just above */
                            gl.bufferData(gl.ARRAY_BUFFER, ((S.data) as Float32Array).byteLength, gl.DYNAMIC_DRAW);
                            S.bytes =  ((S.data) as Float32Array).byteLength;
                        }
                        gl.bufferSubData(gl.ARRAY_BUFFER, 0, ((S.data) as Float32Array), 0, S.n * 7);
                    } catch (err) {
                        S.ver = -1;
                        S.bytes = 0;
                        throw err;
                    } finally {
                        gl.bindBuffer(gl.ARRAY_BUFFER, null);
                    }
                }
            }
            if (!S.n) return true;
            var px = s * this.gridCanvas.width / this.canvasWidth;
            /* the pellet's colour, its coverage as alpha, over what gridGl has below it (the blend of
             * every gridGl pass), as the canvas pellet over the layers below it */
            this._lmGlPass(gl, this.gridGlMapFoodProgram, S.vao, 1, 0);
            gl.uniform2f(this.grid_u_elFood_viewCenter, cx, cy);
            gl.uniform2f(this.grid_u_elFood_viewScale, 2 * s / this.canvasWidth, 2 * s / this.canvasHeight);
            gl.uniform1f(this.grid_u_elFood_pad, 1 / px);
            gl.uniform1f(this.grid_u_elFood_px, px);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, S.n);
            return true;
        },
        /* The pellets of list as typed arrays (T, _lmFoodFlat; cached for LM.food until it changes),
         * for the cull box of this frame (this._lmFoodBoxV) and whether it is LM.food (this._lmFoodMain:
         * slot 0); null where Canvas draws the list. The caller checked the camera (scale > 0, finite
         * position). Shared by drawFoodWebGL and the PixiJS food mesh (drawPixiFood). */
        _lmFoodPrep(list) {
            var s = this.scale, cx = this.camX, cy = this.camY;
            var halfW = this.canvasWidth / s / 2 + 200, halfH = this.canvasHeight / s / 2 + 200;
            var x0 = cx - halfW, x1 = cx + halfW, y0 = cy - halfH, y1 = cy + halfH;
            var rev = typeof _lmFoodBox !== 'undefined' ? _lmFoodBox.rev : NaN;
            var main = list === LM.food && rev === rev, rb = !!defaultmapsettings.rainbowFood, fs = defaultSettings.foodSize, fc = defaultSettings.foodColor || "#FF0000";
            var T = main ? (this._lmFoodTm || (this._lmFoodTm = { ver: 0 })) : (this._lmFoodTo || (this._lmFoodTo = { ver: 0 }));
            if (!main || T.arr !== list || T.len !== list.length || T.rev !== rev || T.rb !== rb || T.fs !== fs || T.fc !== fc) {
                T.ver++;
                T.ok = this._lmFoodFlat(T, list, rb, fs, fc, main ? null : [x0, y0, x1, y1]);
                T.arr = main ? list : null;
                T.len = list.length;
                T.rev = rev;
                T.rb = rb;
                T.fs = fs;
                T.fc = fc;
                T.visibleOnly = !main && T.ok;
                if (T.visibleOnly) { T.bx0 = x0; T.by0 = y0; T.bx1 = x1; T.by1 = y1; }
            }
            var B = this._lmFoodBoxV || (this._lmFoodBoxV = [0, 0, 0, 0]);
            B[0] = x0; B[1] = y0; B[2] = x1; B[3] = y1;
            this._lmFoodMain = main;
            /* T.ok: _lmFoodFlat filled it */
            return T.ok ?  ((T) as LmFoodFlatOk) : null;
        },
        /* The instances of slot S for T in this frame's box (_lmFoodInst): true when they were made
         * again (S.n pellets in S.data, to upload), false when S still holds them */
        _lmFoodFill(T, S) {
            var B =  ((this._lmFoodBoxV) as number[]), x0 = B[0], y0 = B[1], x1 = B[2], y1 = B[3];
            if (S.ver === T.ver && S.x0 === x0 && S.y0 === y0 && S.x1 === x1 && S.y1 === y1) return false;
            S.ver = -1;
            S.n = this._lmFoodInst(T, S, x0, y0, x1, y1);
            S.ver = T.ver;
            S.x0 = x0; S.y0 = y0; S.x1 = x1; S.y1 = y1;
            return true;
        },
        /* the list's drawable pellets as typed arrays (x, y, radius, colour group; box: only those
         * in it, the Full Map entries first, as drawCachedFood); false where Canvas draws something
         * this cannot (a colour _lmFoodRGB does not take, a radius not above 0) */
        _lmFoodFlat(T, list, rb, fs, fc, box) {
            var n = list.length, i, k = 0, g, f, x, y, r, col, rgb;
            /* LM.food (no box): room for the whole list. A boxed list (the Full Map list, the other
             * units' lists) keeps only its pellets in the view, often a small share of a large list:
             * it starts at 1024 and grows when the view holds more (all four arrays made before any
             * is kept, so they always have the same length) */
            if (!T.px || (!box && T.px.length < n)) {
                var cap = box ? 1024 : Math.max(1024, n + (n >> 2));
                var px0 = new Float64Array(cap), py0 = new Float64Array(cap), pr0 = new Float32Array(cap), pg0 = new Int32Array(cap);
                T.px = px0; T.py = py0; T.pr = pr0; T.pg = pg0;
            }
            var map = T.map || (T.map = new Map()), cols = T.cols || (T.cols = []);
            map.clear();
            cols.length = 0;
            var x0 = -Infinity, y0 = -Infinity, x1 = Infinity, y1 = Infinity, ents = null, ex0, ey0, ex1, ey1;
            if (box) {
                x0 = box[0]; y0 = box[1]; x1 = box[2]; y1 = box[3];
                ents = (typeof _lmFood !== 'undefined' && list === _lmFood.list) ? _lmFood.ents : null;
                var ep = ents ? LM_FOOD_TOL + 100 : 0;
                ex0 = x0 - ep; ey0 = y0 - ep; ex1 = x1 + ep; ey1 = y1 + ep;
            }
            if (!rb) {
                r = ((list[0] && list[0].size) ? list[0].size : 10) + fs;
                rgb = this._lmFoodRGB(fc);
                if (!(r > 0) || !Number.isFinite(r) || !rgb) return false;
                cols.push(rgb);
            }
            for (i = 0; i < n; i++) {
                var e = ents ? ents[i] : null;
                /* e only with a box: ex0..ey1 are set */
                if (e && (e.x <  ((ex0) as number) || e.x >  ((ex1) as number) || e.y <  ((ey0) as number) || e.y >  ((ey1) as number))) continue;
                f = list[i];
                if (!f || f.invisible) continue;
                x = f.x; y = f.y;
                if (x < x0 || x > x1 || y < y0 || y > y1 || !Number.isFinite(x) || !Number.isFinite(y)) continue;
                if (rb) {
                    col = (ents && e && e.color) || f.color || fc;
                    g = map.get(col);
                    if (g === undefined) {
                        rgb = this._lmFoodRGB(col);
                        if (!rgb) return false;
                        g = cols.length;
                        cols.push(rgb);
                        map.set(col, g);
                    }
                    r = (f.size || 10) + fs;
                    if (!(r > 0) || !Number.isFinite(r)) return false;
                } else g = 0;
                if (k >= T.px.length) this._lmFoodFlatGrow(T, k, n);
                /* py, pr, pg are made with px; r is set before the loop or in the rb branch */
                T.px[k] = x;  ((T.py) as Float64Array)[k] = y;  ((T.pr) as Float32Array)[k] =  ((r) as number);  ((T.pg) as Int32Array)[k] = g;
                k++;
            }
            T.n = k;
            /* a translucent colour (alpha < 1; the instances get alpha 1): Canvas2D fills each
             * colour's pellets as one path, so where two of them overlap the colour is laid once
             * (PixiJS: the colour's pellets under a filter of its alpha, _lmPixiFoodRuns; gridGl
             * leaves such a list to Canvas2D) */
            T.tr = false;
            for (g = 0; g < cols.length; g++) if (cols[g][3] < 1) T.tr = true;
            return true;
        },
        /* _lmFoodFlat: the arrays of T twice as long, at most the room a list of n gets without a box
         * (so a view of all its pellets keeps no more than before) and at least k + 1; their first k
         * pellets kept */
        _lmFoodFlatGrow(T, k, n) {
            var px = T.px as Float64Array, nc = Math.max(k + 1, Math.min(px.length * 2, n + (n >> 2)));
            var xp = new Float64Array(nc), yp = new Float64Array(nc), rp = new Float32Array(nc), gp = new Int32Array(nc);
            xp.set(px.subarray(0, k));
            yp.set((T.py as Float64Array).subarray(0, k));
            rp.set((T.pr as Float32Array).subarray(0, k));
            gp.set((T.pg as Int32Array).subarray(0, k));
            T.px = xp; T.py = yp; T.pr = rp; T.pg = gp;
        },
        /* the instances in the cull box: each colour's pellets in list order, the colours in the
         * order their first pellet in the box is met (one canvas fill per colour) */
        _lmFoodInst(T, S, x0, y0, x1, y1) {
            var n = T.n, px = T.px, py = T.py, pg = T.pg, G = T.cols.length, i, j, g, x, y, v = 0, k = 0;
            /* (S.gk: the colours in the box, S.ord their order and S.cnt their pellets; 0: one colour) */
            S.gk = 0;
            /* Preculled non-main single-color list: pack instances in one pass when bounds match */
            if (T.visibleOnly && G === 1 && T.bx0 === x0 && T.by0 === y0 && T.bx1 === x1 && T.by1 === y1) {
                if (!S.data || S.data.length < n * 7) S.data = new Float32Array(Math.max(8192, n + (n >> 1)) * 7);
                var out = S.data, col0 = T.cols[0], pr0 = T.pr;
                for (i = 0; i < n; i++) {
                    var o0 = i * 7;
                    out[o0] = px[i]; out[o0 + 1] = py[i]; out[o0 + 2] = pr0[i];
                    out[o0 + 3] = col0[0]; out[o0 + 4] = col0[1]; out[o0 + 5] = col0[2]; out[o0 + 6] = 1;
                }
                return n;
            }
            /* Single colour: stable order needs no counting/scatter pass. */
            if (G === 1) {
                var out1 = S.data || (S.data = new Float32Array(8192 * 7));
                var c0 = T.cols[0], pr1 = T.pr, used = 0;
                for (i = 0; i < n; i++) {
                    x = px[i]; y = py[i];
                    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
                    if (used + 7 > out1.length) {
                        var big = new Float32Array(Math.max(used + 7, out1.length * 2));
                        big.set(out1.subarray(0, used));
                        S.data = out1 = big;
                    }
                    out1[used] = x; out1[used + 1] = y; out1[used + 2] = pr1[i];
                    out1[used + 3] = c0[0]; out1[used + 4] = c0[1]; out1[used + 5] = c0[2]; out1[used + 6] = 1;
                    used += 7;
                }
                return used / 7;
            }
            if (!S.cnt || S.cnt.length < G) {
                S.cnt = new Int32Array(G + 64);
                S.at = new Int32Array(G + 64);
                S.ord = new Int32Array(G + 64);
            }
            /* at and ord are made with cnt */
            var cnt = S.cnt, at =  ((S.at) as Int32Array), ord =  ((S.ord) as Int32Array);
            for (g = 0; g < G; g++) cnt[g] = 0;
            for (i = 0; i < n; i++) {
                x = px[i]; y = py[i];
                if (x < x0 || x > x1 || y < y0 || y > y1) continue;
                g = pg[i];
                if (cnt[g]++ === 0) ord[k++] = g;
                v++;
            }
            S.gk = k;
            if (!S.data || S.data.length < v * 7) S.data = new Float32Array(Math.max(8192, v + (v >> 1)) * 7);
            for (j = 0, i = 0; j < k; j++) {
                g = ord[j];
                at[g] = i;
                i += cnt[g];
            }
            var d = S.data, cols = T.cols, pr = T.pr;
            for (i = 0; i < n; i++) {
                x = px[i]; y = py[i];
                if (x < x0 || x > x1 || y < y0 || y > y1) continue;
                g = pg[i];
                var o = at[g]++ * 7, c = cols[g];
                d[o] = x; d[o + 1] = y; d[o + 2] = pr[i];
                d[o + 3] = c[0]; d[o + 4] = c[1]; d[o + 5] = c[2]; d[o + 6] = 1;
            }
            return v;
        },
        /* the instance buffer and vertex array of a food list (0: LM.food, kept between frames;
         * 1: any other), made again with the food program (a new gridGl context). null: no slot
         * (Canvas draws the list); a slot that could not be made stays null (its failure latch)
         * until a new food program or context makes a new table */
        _lmFoodSlot(gl, i) {
            if (!gl || gl.isContextLost() || !this.gridGlMapFoodProgram || !this.gridGlMapFoodQuadVBO) return null;
            var L = this._lmFoodGl;
            if (!L || L.gl !== gl || L.prog !== this.gridGlMapFoodProgram) {
                /* a rebuild in the same context: delete the old list objects (the context-loss
                 * handler drops the table, so these always belong to gl) */
                if (L && L.gl === gl) {
                    for (var k = 0; k < L.s.length; k++) {
                        var old = L.s[k];
                        if (!old) continue;
                        try { gl.deleteBuffer(old.vbo); } catch (e) { }
                        try { gl.deleteVertexArray(old.vao); } catch (e) { }
                    }
                }
                L = this._lmFoodGl = { prog: this.gridGlMapFoodProgram, gl: gl, s: [] };
            }
            var S = L.s[i];
            if (S) return S;
            if (S === null) return null;
            S = { vbo: null, vao: null, bytes: 0, ver: -1, n: 0, data: null };
            try {
                S.vbo = gl.createBuffer();
                S.vao = gl.createVertexArray();
                if (!S.vbo || !S.vao) throw new Error('Food slot allocation failed');
                this._lmGlVao(gl, S.vao);
                gl.bindBuffer(gl.ARRAY_BUFFER, this.gridGlMapFoodQuadVBO);
                gl.enableVertexAttribArray(0);
                gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
                gl.bindBuffer(gl.ARRAY_BUFFER, S.vbo);
                gl.enableVertexAttribArray(1);
                gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 0);
                gl.vertexAttribDivisor(1, 1);
                gl.enableVertexAttribArray(2);
                gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 8);
                gl.vertexAttribDivisor(2, 1);
                gl.enableVertexAttribArray(3);
                gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 28, 12);
                gl.vertexAttribDivisor(3, 1);
                this._lmGlVao(gl, null);
                gl.bindBuffer(gl.ARRAY_BUFFER, null);
                if (gl.isContextLost()) throw new Error('Food slot context lost');
                L.s[i] = S;
                return S;
            } catch (e) {
                try { this._lmGlVao(gl, null); } catch (e2) { }
                try { gl.bindBuffer(gl.ARRAY_BUFFER, null); } catch (e2) { }
                if (!gl.isContextLost()) {
                    try { if (S.vbo) gl.deleteBuffer(S.vbo); } catch (e2) { }
                    try { if (S.vao) gl.deleteVertexArray(S.vao); } catch (e2) { }
                    L.s[i] = null;
                }
                return null;
            }
        },
        /* a CSS colour as the canvas reads it back, #rrggbb (opaque) or rgba(r, g, b, a)
         * (translucent: _lmFoodFlat's T.tr), when the canvas takes it (set over two different
         * colours, both read back the same; a 1 x 1 canvas made once, _lmFoodCssCtx, null: none);
         * '' otherwise: an unknown colour (Canvas2D keeps the previous fill), currentcolor (the
         * colour of the element) */
        _lmFoodCssHex(c) {
            if (/currentcolor/i.test(c)) return '';
            if (this._lmFoodCssCtx === undefined) {
                this._lmFoodCssCtx = null;
                try {
                    var cv = document.createElement('canvas');
                    cv.width = cv.height = 1;
                    this._lmFoodCssCtx = cv.getContext('2d');
                } catch (e) {
                    this._lmFoodCssCtx = null;
                }
            }
            var x = this._lmFoodCssCtx;
            if (!x) return '';
            x.fillStyle = '#000000';
            x.fillStyle = c;
            var a = x.fillStyle;
            x.fillStyle = '#ffffff';
            x.fillStyle = c;
            var b = x.fillStyle;
            return a === b && typeof a === 'string' && (/^#[0-9a-f]{6}$/i.test(a) || /^rgba\(/.test(a)) ? a : '';
        },
        /* a pellet colour as 0..1 [r, g, b, alpha]: #rgb / #rrggbb at once, any other CSS colour
         * (rgb(), hsl(), a name, #rgba / #rrggbbaa, translucent ones too, ...) as Canvas2D reads it
         * (_lmFoodCssHex: #rrggbb or rgba(r, g, b, a)); null for one Canvas2D does not take */
        _lmFoodRGB(c) {
            var m = this._lmFoodRgbMap || (this._lmFoodRgbMap = new Map()), v = m.get(c);
            if (v !== undefined) return v;
            v = null;
            var hex = typeof c !== 'string' ? '' : /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? c : c ? this._lmFoodCssHex(c) : '';
            if (hex.charAt(0) === '#') {
                var h = hex.length === 4 ? hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex.slice(1), x = parseInt(h, 16);
                v = [(x >> 16 & 255) / 255, (x >> 8 & 255) / 255, (x & 255) / 255, 1];
            } else if (hex) {
                var q = /^rgba\((\d+), (\d+), (\d+), ([0-9.]+)\)$/.exec(hex), al = q ? +q[4] : NaN;
                if (q && al >= 0 && al <= 1) v = [+q[1] / 255, +q[2] / 255, +q[3] / 255, al];
            }
            if (m.size > 512) m.clear();
            m.set(c, v);
            return v;
        },
        /* GPU food goes on gridGl, below the canvas layer: only where nothing the canvas layer drew
         * this frame before the food can lie under a pellet, and the map border is off screen */
        _lmFoodGpuOk() {
            var gl = this.gridGl, s = this.scale;
            if (this._lmPixi) {
                if (!this._lmPixiActive() || !this._lmPixi.food || !(s > 0) || this._lmGlOff()) return false;
                /* The PixiJS food layer lies in the Canvas2D order: over the layers of what is drawn
                 * before the food (the grid; the sectors, borders with their glow, virus ranges,
                 * waves and Battle Royale of the map layer; the helpers of the help layer:
                 * render-pixi-world.js, render-pixi-fx.js) and under the bridge of #canvas. So the
                 * only thing that can lie under a pellet and over the food layer is ink already on
                 * #canvas this frame (a Canvas2D fallback drawn there before the food): native food
                 * only while #canvas's own instrumented context (_lmPixiInk) proves there is none,
                 * else Canvas2D draws the food on #canvas over that ink. */
                var P = this._lmPixi;
                var ink =  ((P.inkCtx) as { _lmPxInk?: boolean; _lmPxInkOwner?: unknown } | null | undefined);
                if (!ink || ink !== this.ctx || !ink._lmPxInk || ink._lmPxInkOwner !== P || P.ink !== 0) return false;
                return true;
            }
            if (!gl || (gl.isContextLost && gl.isContextLost()) || !(s > 0)) return false;
            if (this._lmGlOff() || defaultmapsettings.showBgSectors || defaultmapsettings.virusesRange ||
                LM.gameMode === ':battleroyale' || (LM.Waves && LM.Waves.length)) return false;
            if (defaultmapsettings.showMapBorders && LM.mapOffsetFixed) {
                var w = defaultSettings.bordersWidth || 20, lw = Math.max(w, 3 / Math.max(s, 0.001));
                /* how far inside the map the border's stroke (and glow) reaches */
                var m = lw / 2 - w / 2 + 2 / s + (defaultmapsettings.borderGlow ? 2 * (defaultSettings.borderGlowSize || 15) / s : 0);
                var hw = this.canvasWidth / s / 2 + 200, hh = this.canvasHeight / s / 2 + 200;
                var x0 = this.camX - hw, x1 = this.camX + hw, y0 = this.camY - hh, y1 = this.camY + hh;
                if (LM.isLegendWorld) {
                    var ccx = (LM.mapMinX + LM.mapMaxX) / 2, ccy = (LM.mapMinY + LM.mapMaxY) / 2, rr = (LM.mapMaxX - LM.mapMinX) / 2 - m;
                    var dx = Math.max(Math.abs(x0 - ccx), Math.abs(x1 - ccx)), dy = Math.max(Math.abs(y0 - ccy), Math.abs(y1 - ccy));
                    if (!(rr > 0 && dx * dx + dy * dy < rr * rr)) return false;
                } else if (!(x0 > LM.mapMinX + m && x1 < LM.mapMaxX - m && y0 > LM.mapMinY + m && y1 < LM.mapMaxY - m)) return false;
            }
            return this.ensureLegendWorldMapMaterialWebGL();
        },
        /*
         * ================================================================
         * EXPANDING LAND — GPU MAP DEBRIS / DIRECTIONAL STREAKS
         * ================================================================
         *
         * Expansion particles move OUTWARD.
         *
         * Contraction particles move INWARD.
         *
         * The existing simulation already provides vx/vy; this renderer
         * converts that motion into short physical terrain streaks.
         */
        drawLegendWorldMapDebrisWebGL() {
            /* (PixiJS: the debris meshes go over the food) */
            if (this._lmPixi) this._lmPixi.landTo = 1;
            if (
                !this.isLegendWorldMapDeformationVisible ||
                !this.isLegendWorldMapDeformationVisible()
            ) {
                return false;
            }
            if (
                !this.ensureLegendWorldMapMaterialWebGL()
            ) {
                return false;
            }
            var particles =
                this._elMapDebris;
            if (
                !particles ||
                !particles.length
            ) {
                return true;
            }
            this._elMapTriangleWrite =
                0;
            var head =
                this._elMapPointA;
            var tail =
                this._elMapPointB;
            var rgba =
                this._elMapScratchColor;
            var viewScale =
                Number(
                    this.scale
                ) ||
                1;
            for (
                var particleIndex = 0;
                particleIndex <
                    particles.length;
                particleIndex++
            ) {
                var particle =
                    particles[
                        particleIndex
                    ];
                if (!particle) {
                    continue;
                }
                var life =
                    Math.max(
                        0,
                        Math.min(
                            1,
                            Number(
                                particle.life
                            ) ||
                            0
                        )
                    );
                if (
                    life <=
                    0
                ) {
                    continue;
                }
                /*
                 * Current particle position.
                 */
                this.getLegendWorldMapRenderPoint(
                    particle.x,
                    particle.y,
                    head
                );
                /*
                 * Position a short time BEHIND current velocity.
                 *
                 * This turns the old round Canvas particles into actual
                 * directional expansion/contraction streaks.
                 */
                var tailTime =
                    0.055;
                this.getLegendWorldMapRenderPoint(
                    particle.x -
                        particle.vx *
                            tailTime,
                    particle.y -
                        particle.vy *
                            tailTime,
                    tail
                );
                rgba[0] =
                    Math.max(
                        0,
                        Math.min(
                            255,
                            Number(
                                particle.r
                            ) ||
                            255
                        )
                    ) /
                    255;
                rgba[1] =
                    Math.max(
                        0,
                        Math.min(
                            255,
                            Number(
                                particle.g
                            ) ||
                            255
                        )
                    ) /
                    255;
                rgba[2] =
                    Math.max(
                        0,
                        Math.min(
                            255,
                            Number(
                                particle.b
                            ) ||
                            255
                        )
                    ) /
                    255;
                rgba[3] =
                    life *
                    0.72;
                var streakWidth =
                    Math.max(
                        1.1 /
                            Math.max(
                                viewScale,
                                0.001
                            ), (
                            Number(
                                particle.size
                            ) ||
                            2
                        ) *
                            life *
                            0.85
                    );
                this._writeLegendWorldMapSegment(
                    tail.x,
                    tail.y,
                    head.x,
                    head.y,
                    streakWidth,
                    rgba
                );
            }
            return this
                ._flushLegendWorldMapTriangleBatch();
        },
        /*
         * ================================================================
         * END OF NEW EXPANDING LAND WEBGL MATERIAL METHODS
         * ================================================================
         */
    });
    window._lmCore_render_webgl_land = true;
})();
