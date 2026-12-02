// @ts-check
/* render-webgl-cells.js — WebGL jelly & cell batch renderer.
 * Extracted from LMexpress/engine/ogario.v4.js drawRender (initWebGLJellyRenderer..drawWebGLCellBatch).
 */
(function () {
    var LM = window.legendmod = /** @type {LmConnection} */ (window.legendmod || {});
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender = window.legendmod2 = /** @type {DrawRender} */ (window.drawRender || {});
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(drawRender, {
        /* the cull pad of the Expanding Land map deformation (it moves cells up to ~700): the
         * Canvas cell pass (renderFrame) and drawCachedFood pad 1000 while it shows; the GL
         * culls pad the same, or a cell deformed onto the screen is left to Canvas2D under GL */
        _lmDeformCullPad() {
            return (this.isLegendWorldMapDeformationVisible && this.isLegendWorldMapDeformationVisible()) ? 1000 : 0;
        },

        /* cell.isInView() widened by pad (the same test LM.prepareJellyCells prepares perimeters by) */
        _lmJellyInView(cell, pad) {
            if (cell.isInView()) return true;
            return pad > 0 && cell.id > 0 &&
                cell.x + cell.size + 40 + pad > LM.camMinX &&
                cell.y + cell.size + 40 + pad > LM.camMinY &&
                cell.x - cell.size - 40 - pad < LM.camMaxX &&
                cell.y - cell.size - 40 - pad < LM.camMaxY;
        },

        /* GLSL of the jelly fill and perimeter band programs: shared by initWebGLJellyRenderer and the
         * PixiJS jelly meshes (render-pixi-cells.js) */
        _lmGlslJelly() {
            return {
                fillVs: `#version 300 es
                precision highp float;

                in vec2 a_position;
                in vec2 a_uv;
                in vec4 a_color;
                in float a_skinLayer;
                in float a_skinAlpha;
                in float a_z;

                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;

                out vec2 v_uv;
                out vec4 v_color;

                flat out float v_skinLayer;
                flat out float v_skinAlpha;

                void main() {
                    vec2 clip =
                        (a_position - u_viewCenter) *
                        u_viewScale;

                    gl_Position =
                        vec4(
                            clip.x,
                            -clip.y,
                            a_z,
                            1.0
                        );

                    v_uv =
                        a_uv;

                    v_color =
                        a_color;

                    v_skinLayer =
                        a_skinLayer;

                    v_skinAlpha =
                        a_skinAlpha;
                }`,
                fillFs: `#version 300 es
                precision highp float;
                precision highp sampler2DArray;

                in vec2 v_uv;
                in vec4 v_color;

                flat in float v_skinLayer;
                flat in float v_skinAlpha;

                uniform sampler2DArray u_skinArray;
                uniform sampler2DArray u_skinArray2;

                out vec4 fragColor;

                void main() {
                    float bodyA =
                        clamp(
                            v_color.a,
                            0.0,
                            1.0
                        );

                    vec3 rgb =
                        v_color.rgb;

                    float outA =
                        bodyA;

                    /*
                     * skinLayer < 0 means:
                     *
                     *      body only
                     *
                     * skinLayer >= 0 means:
                     *
                     *      body + texture-array skin
                     */
                    bool video = v_skinAlpha == -2.0;
                    bool insideVideo = all(greaterThanEqual(v_uv, vec2(0.0))) &&
                                       all(lessThanEqual(v_uv, vec2(1.0)));
                    if (
                        v_skinLayer >= 0.0 &&
                        (!video || insideVideo)
                    ) {
                        vec2 uv = clamp(v_uv, vec2(0.0), vec2(1.0));
                        /* layers from 128 on: the second texture array (_lmSkinBankAdd) */
                        vec4 skin =
                            v_skinLayer >= 128.0 ?
                            texture(
                                u_skinArray2,
                                vec3(
                                    uv,
                                    v_skinLayer - 128.0
                                )
                            ) :
                            texture(
                                u_skinArray,
                                vec3(
                                    uv,
                                    v_skinLayer
                                )
                            );

                        float skinA =
                            clamp(
                                skin.a *
                                (video ? 1.0 : v_skinAlpha),
                                0.0,
                                1.0
                            );

                        outA =
                            skinA +
                            bodyA *
                            (
                                1.0 -
                                skinA
                            );

                        if (
                            outA >
                            0.00001
                        ) {
                            rgb =
                                (
                                    skin.rgb *
                                    skinA +

                                    v_color.rgb *
                                    bodyA *
                                    (
                                        1.0 -
                                        skinA
                                    )
                                ) /
                                outA;
                        }
                    }

                    /*
                     * Do not allow completely transparent geometry to poison
                     * the depth buffer.
                     */
                    if (
                        outA <=
                        0.001
                    ) {
                        discard;
                    }

                    fragColor =
                        vec4(
                            rgb,
                            outA
                        );
                }`,
                strokeVs: `#version 300 es
                precision highp float;

                in vec2 a_position;
                in vec4 a_color;
                in float a_z;

                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;

                out vec4 v_color;

                void main() {
                    vec2 clip =
                        (a_position - u_viewCenter) *
                        u_viewScale;

                    gl_Position =
                        vec4(
                            clip.x,
                            -clip.y,
                            a_z,
                            1.0
                        );

                    v_color =
                        a_color;
                }`,
                strokeFs: `#version 300 es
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
        initWebGLJellyRenderer(
            gl,
            createAndLinkProgram
        ) {
            try {
                /*
                 * ========================================================
                 * JELLY FILL + SKIN PROGRAM
                 * ========================================================
                 */
                var jellyVS = this._lmGlslJelly().fillVs;


                var jellyFS = this._lmGlslJelly().fillFs;


                var jellyProgram =
                    createAndLinkProgram(
                        gl,
                        jellyVS,
                        jellyFS
                    );

                if (
                    !jellyProgram
                ) {
                    throw new Error(
                        'jelly fill shader failed'
                    );
                }


                this.glJellyProgram =
                    jellyProgram;


                this.u_jelly_viewCenter =
                    gl.getUniformLocation(
                        jellyProgram,
                        'u_viewCenter'
                    );


                this.u_jelly_viewScale =
                    gl.getUniformLocation(
                        jellyProgram,
                        'u_viewScale'
                    );


                this.u_jelly_skinArray =
                    gl.getUniformLocation(
                        jellyProgram,
                        'u_skinArray'
                    );
                this.u_jelly_skinArray2 = gl.getUniformLocation(jellyProgram, 'u_skinArray2');


                /*
                 * ========================================================
                 * FILL VERTEX FORMAT
                 * ========================================================
                 *
                 * 11 Float32 values:
                 *
                 *  0  world x
                 *  1  world y
                 *
                 *  2  skin u
                 *  3  skin v
                 *
                 *  4  body red
                 *  5  body green
                 *  6  body blue
                 *  7  body alpha
                 *
                 *  8  texture-array layer
                 *     -1 = no skin
                 *
                 *  9  skin alpha
                 *
                 * 10  depth Z
                 */
                this.glJellyStride =
                    11;


                this.glJellyVertexCapacity =
                    65536;


                this.glJellyVertexData =
                    new Float32Array(
                        this.glJellyVertexCapacity *
                        this.glJellyStride
                    );


                this.glJellyVAO =
                    gl.createVertexArray();


                this.glJellyVBO =
                    gl.createBuffer();


                this._lmGlVao(gl, this.glJellyVAO);


                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.glJellyVBO
                );


                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    this.glJellyVertexData
                        .byteLength,
                    gl.DYNAMIC_DRAW
                );


                var fillStride =
                    this.glJellyStride *
                    4;


                var loc =
                    gl.getAttribLocation(
                        jellyProgram,
                        'a_position'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    2,
                    gl.FLOAT,
                    false,
                    fillStride,
                    0
                );


                loc =
                    gl.getAttribLocation(
                        jellyProgram,
                        'a_uv'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    2,
                    gl.FLOAT,
                    false,
                    fillStride,
                    2 * 4
                );


                loc =
                    gl.getAttribLocation(
                        jellyProgram,
                        'a_color'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    4,
                    gl.FLOAT,
                    false,
                    fillStride,
                    4 * 4
                );


                loc =
                    gl.getAttribLocation(
                        jellyProgram,
                        'a_skinLayer'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    1,
                    gl.FLOAT,
                    false,
                    fillStride,
                    8 * 4
                );


                loc =
                    gl.getAttribLocation(
                        jellyProgram,
                        'a_skinAlpha'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    1,
                    gl.FLOAT,
                    false,
                    fillStride,
                    9 * 4
                );


                loc =
                    gl.getAttribLocation(
                        jellyProgram,
                        'a_z'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    1,
                    gl.FLOAT,
                    false,
                    fillStride,
                    10 * 4
                );


                /*
                 * Index list of every body's fan triangles (centre, point i,
                 * point i + 1): all bodies in one drawElements instead of one
                 * TRIANGLE_FAN draw per cell (ANGLE on Direct3D also has to turn
                 * every fan into a list on its own). Bound while the VAO is, so
                 * it is the VAO's element buffer.
                 */
                this.glJellyIndexCapacity =
                    196608;


                this.glJellyIndexData =
                    new Uint32Array(
                        this.glJellyIndexCapacity
                    );


                this.glJellyIBO =
                    gl.createBuffer();


                gl.bindBuffer(
                    gl.ELEMENT_ARRAY_BUFFER,
                    this.glJellyIBO
                );


                gl.bufferData(
                    gl.ELEMENT_ARRAY_BUFFER,
                    this.glJellyIndexData
                        .byteLength,
                    gl.DYNAMIC_DRAW
                );


                this._lmGlVao(gl, null);


                /*
                 * One range for every cell:
                 *
                 *      [center]
                 *      [point 0]
                 *      [point 1]
                 *      ...
                 *      [point N - 1]
                 *
                 * plus its number of points, its number of stroke bands and
                 * where its band vertices start. The index lists are built from
                 * these (_lmJellyBuildIndices); _glJellyIdxCells counts the
                 * leading cells whose indices are uploaded (none yet).
                 */
                this.glJellyDrawCapacity =
                    8192;


                this.glJellyDrawStarts =
                    new Int32Array(
                        this.glJellyDrawCapacity
                    );


                this.glJellyDrawCounts =
                    new Int32Array(
                        this.glJellyDrawCapacity
                    );


                this.glJellyDrawBands =
                    new Int32Array(
                        this.glJellyDrawCapacity
                    );
                /* 1: the cell's contour ring is in the fill stream before its fan */
                this.glJellyDrawRings =
                    new Int32Array(
                        this.glJellyDrawCapacity
                    );


                this.glJellyDrawStrokeStarts =
                    new Int32Array(
                        this.glJellyDrawCapacity
                    );


                this.glJellyFillIdxStarts =
                    new Int32Array(
                        this.glJellyDrawCapacity
                    );


                this.glJellyStrokeIdxStarts =
                    new Int32Array(
                        this.glJellyDrawCapacity
                    );


                this._glJellyIdxCells =
                    0;


                /*
                 * ========================================================
                 * JELLY STROKE / VIRUS BORDER / VIRUS GLOW
                 * ========================================================
                 *
                 * Do NOT use gl.lineWidth().
                 *
                 * Browser WebGL implementations commonly clamp lineWidth to
                 * exactly 1px.
                 *
                 * Instead generate real triangle bands from the same current
                 * jelly points.
                 */
                var strokeVS = this._lmGlslJelly().strokeVs;


                var strokeFS = this._lmGlslJelly().strokeFs;


                var strokeProgram =
                    createAndLinkProgram(
                        gl,
                        strokeVS,
                        strokeFS
                    );


                if (
                    !strokeProgram
                ) {
                    throw new Error(
                        'jelly stroke shader failed'
                    );
                }


                this.glJellyStrokeProgram =
                    strokeProgram;


                this.u_jellyStroke_viewCenter =
                    gl.getUniformLocation(
                        strokeProgram,
                        'u_viewCenter'
                    );


                this.u_jellyStroke_viewScale =
                    gl.getUniformLocation(
                        strokeProgram,
                        'u_viewScale'
                    );


                /*
                 * Stroke format:
                 *
                 * 0 x
                 * 1 y
                 * 2 red
                 * 3 green
                 * 4 blue
                 * 5 alpha
                 * 6 z
                 */
                this.glJellyStrokeStride =
                    7;


                this.glJellyStrokeVertexCapacity =
                    131072;


                this.glJellyStrokeVertexData =
                    new Float32Array(
                        this.glJellyStrokeVertexCapacity *
                        this.glJellyStrokeStride
                    );


                this.glJellyStrokeVAO =
                    gl.createVertexArray();


                this.glJellyStrokeVBO =
                    gl.createBuffer();


                this._lmGlVao(gl, this.glJellyStrokeVAO);


                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.glJellyStrokeVBO
                );


                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    this.glJellyStrokeVertexData
                        .byteLength,
                    gl.DYNAMIC_DRAW
                );


                var strokeStride =
                    this.glJellyStrokeStride *
                    4;


                loc =
                    gl.getAttribLocation(
                        strokeProgram,
                        'a_position'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    2,
                    gl.FLOAT,
                    false,
                    strokeStride,
                    0
                );


                loc =
                    gl.getAttribLocation(
                        strokeProgram,
                        'a_color'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    4,
                    gl.FLOAT,
                    false,
                    strokeStride,
                    2 * 4
                );


                loc =
                    gl.getAttribLocation(
                        strokeProgram,
                        'a_z'
                    );


                gl.enableVertexAttribArray(
                    loc
                );


                gl.vertexAttribPointer(
                    loc,
                    1,
                    gl.FLOAT,
                    false,
                    strokeStride,
                    6 * 4
                );


                /*
                 * Bands are indexed too: an inner and an outer vertex per point,
                 * two triangles per edge (see writeWebGLJellyStrokeBand).
                 */
                this.glJellyStrokeIndexCapacity =
                    393216;


                this.glJellyStrokeIndexData =
                    new Uint32Array(
                        this.glJellyStrokeIndexCapacity
                    );


                this.glJellyStrokeIBO =
                    gl.createBuffer();


                gl.bindBuffer(
                    gl.ELEMENT_ARRAY_BUFFER,
                    this.glJellyStrokeIBO
                );


                gl.bufferData(
                    gl.ELEMENT_ARRAY_BUFFER,
                    this.glJellyStrokeIndexData
                        .byteLength,
                    gl.DYNAMIC_DRAW
                );


                this._lmGlVao(gl, null);


                /*
                 * Reused normal buffers.
                 *
                 * Normal jelly cells generally need far fewer than 128 points.
                 * Viruses currently use 100.
                 *
                 * These arrays grow automatically if that ever changes.
                 */
                this.glJellyNormX =
                    new Float32Array(
                        128
                    );


                this.glJellyNormY =
                    new Float32Array(
                        128
                    );


                console.log(
                    '[LegendMod WebGL] Delta-style jelly renderer initialized (indexed batch).'
                );
            }
            catch (
                e
            ) {
                /*
                 * Do NOT destroy normal WebGL rendering just because the jelly
                 * shader could not initialize.
                 *
                 * Non-jelly glCellProgram remains available.
                 */
                console.warn(
                    '[LegendMod WebGL] Jelly renderer unavailable; Canvas jelly fallback remains active:',
                    e
                );


                this.glJellyProgram =
                    null;


                this.glJellyStrokeProgram =
                    null;


                this.glJellyVAO =
                    null;


                this.glJellyVBO =
                    null;


                this.glJellyIBO =
                    null;


                this.glJellyStrokeIBO =
                    null;


                this.glJellyStrokeVAO =
                    null;


                this.glJellyStrokeVBO =
                    null;
            }
        },


        /*
         * Grow persistent CPU/GPU scratch only when required.
         *
         * There are NO per-frame large allocations once capacity has reached
         * the current world size.
         */
        ensureWebGLJellyCapacity(
            needFill,
            needStroke,
            needDraws,
            needFillIdx,
            needStrokeIdx
        ) {
            /* PixiJS: the arrays only (its jelly meshes take them per frame) */
            var gl =
                this.gl;
            if (
                !gl && !this._lmPixi
            ) {
                return false;
            }
            try {
                if (
                    needFill >
                    this.glJellyVertexCapacity
                ) {
                    var fillCap =
                        Math.max(
                            this.glJellyVertexCapacity ||
                                65536,
                            65536
                        );
                    while (
                        fillCap <
                        needFill
                    ) {
                        fillCap *=
                            2;
                    }
                    this.glJellyVertexCapacity =
                        fillCap;
                    this.glJellyVertexData =
                        new Float32Array(
                            fillCap *
                            this.glJellyStride
                        );
                    if (gl) gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        this.glJellyVBO
                    );
                    if (gl) gl.bufferData(
                        gl.ARRAY_BUFFER,
                        this.glJellyVertexData
                            .byteLength,
                        gl.DYNAMIC_DRAW
                    );
                }
                if (
                    needStroke >
                    this.glJellyStrokeVertexCapacity
                ) {
                    var strokeCap =
                        Math.max(
                            this.glJellyStrokeVertexCapacity ||
                                131072,
                            131072
                        );
                    while (
                        strokeCap <
                        needStroke
                    ) {
                        strokeCap *=
                            2;
                    }
                    this.glJellyStrokeVertexCapacity =
                        strokeCap;
                    this.glJellyStrokeVertexData =
                        new Float32Array(
                            strokeCap *
                            this.glJellyStrokeStride
                        );
                    if (gl) gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        this.glJellyStrokeVBO
                    );
                    if (gl) gl.bufferData(
                        gl.ARRAY_BUFFER,
                        this.glJellyStrokeVertexData
                            .byteLength,
                        gl.DYNAMIC_DRAW
                    );
                }
                /*
                 * Index buffers: a new size drops their contents, so every
                 * cell's indices are made and uploaded again (_glJellyIdxCells).
                 * Bound through their VAO (the element buffer is VAO state).
                 */
                if (
                    needFillIdx >
                    this.glJellyIndexCapacity
                ) {
                    var fillIdxCap =
                        Math.max(
                            this.glJellyIndexCapacity ||
                                196608,
                            196608
                        );
                    while (
                        fillIdxCap <
                        needFillIdx
                    ) {
                        fillIdxCap *=
                            2;
                    }
                    this.glJellyIndexCapacity =
                        fillIdxCap;
                    this.glJellyIndexData =
                        new Uint32Array(
                            fillIdxCap
                        );
                    if (gl) {
                    this._lmGlVao(gl, this.glJellyVAO);
                    gl.bufferData(
                        gl.ELEMENT_ARRAY_BUFFER,
                        this.glJellyIndexData
                            .byteLength,
                        gl.DYNAMIC_DRAW
                    );
                    this._lmGlVao(gl, null);
                    }
                    this._glJellyIdxCells =
                        0;
                }
                if (
                    needStrokeIdx >
                    this.glJellyStrokeIndexCapacity
                ) {
                    var strokeIdxCap =
                        Math.max(
                            this.glJellyStrokeIndexCapacity ||
                                393216,
                            393216
                        );
                    while (
                        strokeIdxCap <
                        needStrokeIdx
                    ) {
                        strokeIdxCap *=
                            2;
                    }
                    this.glJellyStrokeIndexCapacity =
                        strokeIdxCap;
                    this.glJellyStrokeIndexData =
                        new Uint32Array(
                            strokeIdxCap
                        );
                    if (gl) {
                    this._lmGlVao(gl, this.glJellyStrokeVAO);
                    gl.bufferData(
                        gl.ELEMENT_ARRAY_BUFFER,
                        this.glJellyStrokeIndexData
                            .byteLength,
                        gl.DYNAMIC_DRAW
                    );
                    this._lmGlVao(gl, null);
                    }
                    this._glJellyIdxCells =
                        0;
                }
                if (
                    needDraws >
                    this.glJellyDrawCapacity
                ) {
                    var drawCap =
                        Math.max(
                            this.glJellyDrawCapacity ||
                                8192,
                            8192
                        );
                    while (
                        drawCap <
                        needDraws
                    ) {
                        drawCap *=
                            2;
                    }
                    this.glJellyDrawCapacity =
                        drawCap;
                    this.glJellyDrawStarts =
                        new Int32Array(
                            drawCap
                        );
                    this.glJellyDrawCounts =
                        new Int32Array(
                            drawCap
                        );
                    this.glJellyDrawBands =
                        new Int32Array(
                            drawCap
                        );
                    this.glJellyDrawRings =
                        new Int32Array(
                            drawCap
                        );
                    this.glJellyDrawStrokeStarts =
                        new Int32Array(
                            drawCap
                        );
                    this.glJellyFillIdxStarts =
                        new Int32Array(
                            drawCap
                        );
                    this.glJellyStrokeIdxStarts =
                        new Int32Array(
                            drawCap
                        );
                    this._glJellyIdxCells =
                        0;
                }
                return true;
            }
            catch (
                e
            ) {
                console.error(
                    '[WEBGL JELLY] capacity growth failed:',
                    e
                );
                return false;
            }
        },


        /*
         * The perimeter of a jelly body packed (point i at 3 * i: x, y, rl): the cell's own
         * buffer while it matches cell.points (Cell.jellySync), else the points copied into a
         * scratch buffer (bodies made from plain records). Reads only; the count is
         * cell.points.length.
         */
        _lmJellyPacked(
            cell
        ) {
            var pts = cell.points;
            var n = pts ? pts.length : 0;
            if (cell._lmJp && cell._lmJa === pts && cell._lmJn === n) return cell._lmJp;
            var s = this._lmJellyScratchXY;
            if (!s || s.length < n * 3) s = this._lmJellyScratchXY = new Float64Array(Math.max(n * 3, 384));
            for (var i = 0; i < n; i++) {
                var p = pts[i];
                s[i * 3] = p.x;
                s[i * 3 + 1] = p.y;
                s[i * 3 + 2] = p.rl;
            }
            return s;
        },


        /*
         * Fill vertices of one jelly body (format above): the centre, then this
         * frame's perimeter points (packed, see _lmJellyPacked). Everything per
         * vertex comes from locals: this object has hundreds of properties, and
         * reading them for each of the 11 floats of every vertex was a large part
         * of the frame. Returns the index of the centre vertex.
         */
        _lmJellyWriteFill(
            cell,
            points,
            textureRadius,
            rgb,
            alpha,
            skinLayer,
            skinAlpha,
            z
        ) {
            var d =
                this.glJellyVertexData;
            var stride =
                this.glJellyStride;
            var start =
                this._glJellyVertexCount;
            var o =
                start *
                stride;
            var offX =
                this._glJellyOffX || 0;
            var offY =
                this._glJellyOffY || 0;
            var cx =
                cell.x;
            var cy =
                cell.y;
            var r =
                rgb[0];
            var g =
                rgb[1];
            var b =
                rgb[2];
            var span =
                2 *
                textureRadius;
            var n =
                cell.points.length;

            d[o] = cx + offX;
            d[o + 1] = cy + offY;
            d[o + 2] = 0.5;
            d[o + 3] = 0.5;
            d[o + 4] = r;
            d[o + 5] = g;
            d[o + 6] = b;
            d[o + 7] = alpha;
            d[o + 8] = skinLayer;
            d[o + 9] = skinAlpha;
            d[o + 10] = z;

            for (
                var i = 0;
                i < n;
                i++
            ) {
                var px =
                    points[i * 3];
                var py =
                    points[i * 3 + 1];

                o +=
                    stride;

                d[o] = px + offX;
                d[o + 1] = py + offY;
                /* skin anchored on the centre, not on this frame's bounds */
                d[o + 2] = 0.5 + (px - cx) / span;
                d[o + 3] = 0.5 + (py - cy) / span;
                d[o + 4] = r;
                d[o + 5] = g;
                d[o + 6] = b;
                d[o + 7] = alpha;
                d[o + 8] = skinLayer;
                d[o + 9] = skinAlpha;
                d[o + 10] = z;
            }

            this._glJellyVertexCount =
                start +
                n +
                1;

            return start;
        },


        /*
         * Index lists for the drawn cells from..to-1 (from: the first whose point
         * or band count differs from the uploaded indices; the ones before keep
         * theirs). Returns the ranges to upload and the totals to draw.
         */
        _lmJellyBuildIndices(
            from,
            to
        ) {
            var counts =
                this.glJellyDrawCounts;
            var bands =
                this.glJellyDrawBands;
            var starts =
                this.glJellyDrawStarts;
            var strokeStarts =
                this.glJellyDrawStrokeStarts;
            var fillAt =
                this.glJellyFillIdxStarts;
            var strokeAt =
                this.glJellyStrokeIdxStarts;
            var fillIdx =
                this.glJellyIndexData;
            var strokeIdx =
                this.glJellyStrokeIndexData;
            /* 1: a contour ring (2 vertices per point) before the fan, 6 indices per point */
            var rings =
                this.glJellyDrawRings;
            var fi =
                from > 0
                    ? fillAt[from - 1] + counts[from - 1] * (3 + 6 * rings[from - 1])
                    : 0;
            var si =
                from > 0
                    ? strokeAt[from - 1] + counts[from - 1] * bands[from - 1] * 6
                    : 0;
            var out = {
                fillFrom: fi,
                strokeFrom: si,
                fillTo: fi,
                strokeTo: si,
                fillTotal: 0,
                strokeTotal: 0
            };

            for (
                var k = from;
                k < to;
                k++
            ) {
                var n =
                    counts[k];

                fillAt[k] =
                    fi;

                if (rings[k]) {
                    fi =
                        lmJellyBandIndices(
                            fillIdx,
                            fi,
                            starts[k] - 2 * n,
                            n
                        );
                }

                fi =
                    lmJellyFanIndices(
                        fillIdx,
                        fi,
                        starts[k],
                        n
                    );

                strokeAt[k] =
                    si;

                for (
                    var b = 0;
                    b < bands[k];
                    b++
                ) {
                    si =
                        lmJellyBandIndices(
                            strokeIdx,
                            si,
                            strokeStarts[k] + b * n * 2,
                            n
                        );
                }
            }

            out.fillTo =
                fi;
            out.strokeTo =
                si;

            var last =
                to - 1;

            out.fillTotal =
                to > 0
                    ? fillAt[last] + counts[last] * (3 + 6 * rings[last])
                    : 0;
            out.strokeTotal =
                to > 0
                    ? strokeAt[last] + counts[last] * bands[last] * 6
                    : 0;

            return out;
        },


        /*
         * Build a real thick perimeter from the final jelly polygon (points: packed,
         * see _lmJellyPacked; the count is cell.points.length).
         *
         * Averaged edge normals keep:
         *
         * - normal cells smooth;
         * - virus spike tips sharp;
         * - line thickness stable around deformed sections.
         */
        writeWebGLJellyStrokeBand(
            cell,
            points,
            innerOffset,
            outerOffset,
            r,
            g,
            b,
            innerA,
            outerA,
            z,
            toFill
        ) {
            var n =
                points && cell && cell.points
                    ? cell.points.length
                    : 0;


            if (
                !cell ||
                n <
                3
            ) {
                return 0;
            }


            if (
                !this.glJellyNormX ||
                this.glJellyNormX.length <
                    n
            ) {
                var cap =
                    128;


                while (
                    cap <
                    n
                ) {
                    cap *=
                        2;
                }


                this.glJellyNormX =
                    new Float32Array(
                        cap
                    );


                this.glJellyNormY =
                    new Float32Array(
                        cap
                    );
            }


            var nx =
                this.glJellyNormX;


            var ny =
                this.glJellyNormY;


            /*
             * Compute edge normals at every point.
             *
             * VIRUS CELLS:
             *     Use RADIAL normals (center → point) so the alternating
             *     inner/outer spike points produce sharp, miter-like stroke
             *     tips instead of the smoothed average that hides the spikes.
             *
             * NORMAL CELLS:
             *     Averaged edge normals from neighboring tangent for smooth
             *     jelly curves.
             */
            var isVirusStroke =
                !!(
                    cell.isVirus
                );

            for (
                var i = 0;
                i <
                    n;
                i++
            ) {
                var curX =
                    points[i * 3];

                var curY =
                    points[i * 3 + 1];

                var x, y, len;

                if (
                    isVirusStroke
                ) {
                    /*
                     * Radial normal: center → point.
                     *
                     * This preserves the alternating inner/outer spike geometry
                     * created by movePoints() (+virusSpikesSize on even indices).
                     */
                    x =
                        curX -
                        cell.x;

                    y =
                        curY -
                        cell.y;

                    len =
                        Math.sqrt(
                            x *
                                x +
                            y *
                                y
                        ) ||
                        1;
                }
                else {
                    var prevO =
                        (
                            (
                                i -
                                1 +
                                n
                            ) %
                            n
                        ) * 3;


                    var nextO =
                        (
                            (
                                i +
                                1
                            ) %
                            n
                        ) * 3;


                    var tx =
                        points[nextO] -
                        points[prevO];


                    var ty =
                        points[nextO + 1] -
                        points[prevO + 1];


                    x =
                        ty;


                    y =
                        -tx;


                    var rx =
                        curX -
                        cell.x;


                    var ry =
                        curY -
                        cell.y;


                    /*
                     * Force outward orientation.
                     */
                    if (
                        x *
                            rx +
                        y *
                            ry <
                        0
                    ) {
                        x =
                            -x;

                        y =
                            -y;
                    }


                    len =
                        Math.sqrt(
                            x *
                                x +
                            y *
                                y
                        );


                    if (
                        !len ||
                        !isFinite(
                            len
                        )
                    ) {
                        x =
                            rx;

                        y =
                            ry;

                        len =
                            Math.sqrt(
                                rx *
                                    rx +
                                ry *
                                    ry
                            ) ||
                            1;
                    }
                }


                nx[i] =
                    x /
                    len;


                ny[i] =
                    y /
                    len;
            }


            /*
             * Two vertices per point, inner then outer; the index list
             * (lmJellyBandIndices) makes two triangles per polygon edge:
             *
             *     inner0 -------- inner1
             *       |           /   |
             *       |         /     |
             *     outer0 -------- outer1
             *
             * Locals only in this loop (see _lmJellyWriteFill).
             */
            if (toFill) {
                /* the contour of a cell: into the fill stream, before its fan, in
                 * the fill layout (no skin), so it is drawn under the cell's skin
                 * in the same draw, in the cell order */
                var fd = this.glJellyVertexData;
                var fs = this.glJellyStride;
                var fo = this._glJellyVertexCount * fs;
                var fOffX = this._glJellyOffX || 0;
                var fOffY = this._glJellyOffY || 0;
                for (var fe = 0; fe < n; fe++) {
                    var fpx = points[fe * 3], fpy = points[fe * 3 + 1];
                    for (var side = 0; side < 2; side++) {
                        var off = side ? outerOffset : innerOffset;
                        fd[fo] = fpx + nx[fe] * off + fOffX;
                        fd[fo + 1] = fpy + ny[fe] * off + fOffY;
                        fd[fo + 2] = 0.5;
                        fd[fo + 3] = 0.5;
                        fd[fo + 4] = r;
                        fd[fo + 5] = g;
                        fd[fo + 6] = b;
                        fd[fo + 7] = side ? outerA : innerA;
                        fd[fo + 8] = -1;
                        fd[fo + 9] = 1;
                        fd[fo + 10] = z;
                        fo += fs;
                    }
                }
                this._glJellyVertexCount += n * 2;
                return 1;
            }
            var d =
                this.glJellyStrokeVertexData;
            var stride =
                this.glJellyStrokeStride;
            var o =
                this._glJellyStrokeVertexCount *
                stride;
            var offX =
                this._glJellyOffX || 0;
            var offY =
                this._glJellyOffY || 0;

            for (
                var e = 0;
                e <
                    n;
                e++
            ) {
                var epx =
                    points[e * 3];
                var epy =
                    points[e * 3 + 1];

                d[o] = epx + nx[e] * innerOffset + offX;
                d[o + 1] = epy + ny[e] * innerOffset + offY;
                d[o + 2] = r;
                d[o + 3] = g;
                d[o + 4] = b;
                d[o + 5] = innerA;
                d[o + 6] = z;

                o +=
                    stride;

                d[o] = epx + nx[e] * outerOffset + offX;
                d[o + 1] = epy + ny[e] * outerOffset + offY;
                d[o + 2] = r;
                d[o + 3] = g;
                d[o + 4] = b;
                d[o + 5] = outerA;
                d[o + 6] = z;

                o +=
                    stride;
            }

            this._glJellyStrokeVertexCount +=
                n * 2;

            return 1;
        },


        /*
         * Return true when this is only the duplicated spectator copy of a
         * cell already present on the main socket.
         */
        _isDuplicateWebGLSpectatorCell(
            cell
        ) {
            /* same rule as the 2D path: the copy hidden by the per-frame position
             * check (lmMultiboxPositionTwin); a raw id says nothing across connections */
            return !!(cell && cell._lmMbPosDup);
        },


        /*
         * Resolve the same texture-array skin source used by the existing raw
         * WebGL cell renderer.
         *
         * IMPORTANT:
         *
         * If the requested skin is not GPU-ready, return requested=true with
         * layer=-1. The caller then aborts the WHOLE GPU world for that frame.
         */
        _resolveWebGLJellySkin(
            cell,
            isParty,
            skinArrayAtStart
        ) {
            /* one scratch result, reused per cell (the batch reads it before resolving the
             * next cell and keeps no reference): no allocation per visible cell per frame */
            var result = this._lmJellySkinRes || (this._lmJellySkinRes = {
                requested: false, layer: -1, alpha: 1.0, arrayChanged: false, video: false, canvasOnly: false
            });
            result.requested = false;
            result.layer = -1;
            result.alpha = 1.0;
            result.arrayChanged = false;
            result.video = false;
            result.canvasOnly = false;


            if (
                !lmSkinsShown() ||
                /* Teams cells show no skins (same as Cell.draw) */
                LM.gameMode === ':teams' ||
                !cell ||
                cell.isVirus ||
                cell.isEjected ||
                /* a cell without a name shows no skin, as in getCustomSkin and Cell.draw (a
                 * server skin id alone drew one here but not on Canvas2D: the skin blinked
                 * whenever the renderer changed, e.g. on zooming in and out) */
                !cell.targetNick ||
                !String(cell.targetNick).trim()
            ) {
                return result;
            }


            /* The same lookup as Canvas2D, the teamboard and the WebGL cell batch
             * (application.customSkinKey: team list skins, chat socket skins, the cell's own
             * URL, vanilla skins, and the cache key loadSkin really used); no own skin: the
             * Dying Light skin while it is on (lmWorldSkinKey, as Cell.draw). */
            var _lk = cell._lmOwnProxy || cell;
            var skinUrl = lmWorldSkinKey(cell,
                /* MB-R02: a cell with _lmProfileSkin and no skin URL explicitly chose no skin;
                 * skip the nick-based lookup to prevent inheriting another player's skin */
                (_lk._lmProfileSkin && !_lk.skin) ? null :
                application.customSkinKey(_lk.targetNick, _lk.color, _lk.skin, false, !!(_lk.isPlayerCell || _lk.isPlayerCellMulti)));


            if (
                !skinUrl
            ) {
                return result;
            }


            /*
             * Native Pixi video layer when available; else legacy Canvas2D video fallback.
             * When videoSkins is disabled, ignore video URLs so cells stay in the GPU batch body-only.
             */
            if (
                typeof skinUrl ===
                    'string' &&
                /\.(mp4|webm|ogv)(?:[?#]|$)/i
                    .test(
                        skinUrl
                    )
            ) {
                if (!defaultmapsettings.videoSkins) {
                    return result;
                }
                result.requested = true;
                result.video = true;
                if (this._lmPixiVideoCan && this._lmPixiVideoCan()) {
                    result.layer = this._lmPixiVideoLayer(skinUrl, cell, true);
                    result.arrayChanged = this.glSkinArray !== skinArrayAtStart;
                }
                return result;
            }

            result.requested =
                true;


            if (
                !application
                    .customSkinsCache
                    .hasOwnProperty(
                        skinUrl
                    )
            ) {
                application.loadSkin(
                    application.customSkinsCache,
                    skinUrl,
                    undefined,
                    true
                );
            }


            /*
             * Pick the node from the key (see the instanced path): 'url' is
             * the first frame, 'url_cached3' the second frame of an animated
             * skin, uploaded lazily if the key is not in glSkinMap yet.
             */
            application._lmTouchSkin(skinUrl);
            var cache3 =
                application
                    .customSkinsCache[
                        skinUrl +
                        '_cached3'
                    ];

            var activeKey =
                (
                    this._skinHalf &&
                    cache3
                )
                    ? (
                        skinUrl +
                        '_cached3'
                    )
                    : skinUrl;


            var node =
                activeKey !== skinUrl
                    ? cache3
                    : (
                        application
                            .customSkinsCache[
                                skinUrl +
                                '_cached'
                            ] ||

                        application
                            .customSkinsCache[
                                skinUrl
                            ]
                    );


            var layer =
                this.glSkinMap[
                    activeKey
                ];


            if (
                layer ===
                    undefined &&
                node &&
                !node._failed &&
                (
                    /** @type {number} */ (node.naturalWidth) >
                        0 ||
                    node.width >
                        0
                )
            ) {
                layer =
                    this.uploadSkinTexture(
                        activeKey,
                        node,
                        !!(cell.isPlayerCell || cell.isPlayerCellMulti)
                    );
            }
            if (!(layer >= 0) && activeKey !== skinUrl && this.glSkinMap[skinUrl] >= 0) {
                layer = this.glSkinMap[skinUrl];
            }
            /* -1 = the loaded skin could not be uploaded (tainted, e.g. agar.io custom skins
             * loaded without CORS): only Canvas2D can draw it, like a video skin */
            if (!(layer >= 0) && this.glSkinMap[activeKey] === -1) {
                result.canvasOnly = true;
            }


            /*
             * The texture array is only created again by initWebGL (context
             * restore). If that happened halfway through a frame, previously
             * resolved layer indices are stale.
             */
            result.arrayChanged =
                this.glSkinArray !==
                skinArrayAtStart;


            if (
                typeof layer ===
                    'number' &&
                layer >=
                    0
            ) {
                result.layer =
                    layer;
                this._lmSkinLayerUsed(layer);
            }


            /*
             * Skin transparency is independent from body transparency.
             */
            if (this._lmSkinFades(cell)) {
                result.alpha =
                    defaultSettings
                        .skinsAlpha;
            }


            return result;
        },

        /* The eat pulse of a body (Expanding Land, setting eatPulse): its drawn radius is
         * cell.size times this, 1 + _EAT_PULSE_MAGNITUDE * t * t with t from 1 at the eat to 0
         * _EAT_PULSE_DURATION ms later (cell._eatPulseTime). Viruses do not pulse; an expired
         * pulse is cleared. Cell.draw (Canvas2D), the WebGL cell batch and the multibox rings
         * use it, so a ring follows the body it is drawn around. A jelly perimeter does not
         * pulse: its ring stays at cell.size. */
        _lmEatPulseK(cell, now) {
            if (!cell._eatPulseTime || cell.isVirus) return 1;
            var el = now - cell._eatPulseTime;
            if (el >= 0 && el < _EAT_PULSE_DURATION) {
                var t = 1 - el / _EAT_PULSE_DURATION;
                return 1 + _EAT_PULSE_MAGNITUDE * t * t;
            }
            cell._eatPulseTime = 0;
            return 1;
        },
        /* Whether the skin of a cell of the cell or the jelly batch is drawn at the skins alpha
         * (Transparent skins; own cells: My transparent skin). The body alpha is separate. */
        _lmSkinFades(cell) {
            return (
                (defaultmapsettings.transparentSkins && !(cell.isPlayerCell && !defaultmapsettings.myTransparentSkin)) ||
                (cell.isPlayerCell && defaultmapsettings.myTransparentSkin)
            ) && defaultSettings.skinsAlpha < 0.99;
        },
        /* A virus of the cell or the jelly batch (setMass() does not run for GPU viruses): its
         * mass, the "Virus shot sound" check and per-virus state as setMass(), the normal /
         * mother virus colours; returns its body and stroke colour ([0], [1] of an array kept for it). */
        _lmGlVirus(cell) {
            var out = this._lmVirusHex || (this._lmVirusHex = ['', '']);
            var rawVirusMass = ~~(cell.size * cell.size / 100);
            cell.mass = rawVirusMass;
            if (defaultmapsettings.virusSound && cell._virusSoundMass && rawVirusMass < cell._virusSoundMass) {
                var virusSoundNow = Date.now();
                if (!cell._virusSoundAt || virusSoundNow - cell._virusSoundAt > 300) {
                    cell._virusSoundAt = virusSoundNow;
                    void application.playSound(application.virusSoundurl);
                }
            }
            cell._virusSoundMass = rawVirusMass;
            /* normal-virus / mother-virus thresholds */
            if (rawVirusMass <= 200) {
                cell.virusColor = defaultSettings.virusColor;
                cell.virusStroke = defaultSettings.virusStrokeColor;
            } else if (rawVirusMass > 220) {
                cell.virusColor = defaultSettings.mVirusColor;
                cell.virusStroke = defaultSettings.mVirusStrokeColor;
            }
            if (defaultmapsettings.virColors && (LM.play || LM._lmUnitPlaying)) {
                out[0] = application.setVirusColor(cell.size);
                out[1] = application.setVirusStrokeColor(cell.size);
            } else {
                out[0] = cell.virusColor || defaultSettings.virusColor || '#33ff33';
                out[1] = cell.virusStroke || defaultSettings.virusStrokeColor || out[0];
            }
            return out;
        },
        drawWebGLCellBatch(cellsArray) {
            var _tGL = performance.now();

            if (
                !this.gl ||
                !cellsArray ||
                !cellsArray.length
            ) {
                return false;
            }

            var gl =
                this.gl;


            /*
             * ============================================================
             * ONE AUTHORITATIVE WEBGL CELL RENDERER
             * ============================================================
             *
             * IMPORTANT:
             *
             * This is GLOBAL.
             *
             * There is intentionally NO:
             *
             *      expandingLand
             *      isLegendWorld
             *      serverType
             *      server URL
             *      game protocol
             *
             * condition here.
             *
             *
             * SAME FUNCTION FOR EVERY SERVER:
             *
             *      drawWebGLCellBatch(cellsArray)
             *
             *
             * Geometry only changes according to the USER'S jelly setting:
             *
             *
             * JELLY OFF
             * =========
             *
             *      existing instanced circle/SDF renderer
             *
             *
             * JELLY ON
             * ========
             *
             *      CPU:
             *
             *          updateNumPoints()
             *          updateQuadtree()
             *          movePoints()
             *
             *                  ↓
             *
             *             cell.points[]
             *
             *                  ↓
             *
             *      GPU dynamic vertex stream
             *
             *                  ↓
             *
             *          gl.TRIANGLE_FAN
             *
             *
             * There is NOT a second world renderer.
             */
            if (
                defaultmapsettings
                    .jellyPhisycs
            ) {
                /*
                 * Jelly geometry requires its variable-length GPU resources.
                 *
                 * Failure means:
                 *
                 *      return false
                 *
                 * and the caller atomically falls back to Canvas for the whole
                 * cell world.
                 */
                if (
                    !this.glJellyProgram ||
                    !this.glJellyStrokeProgram ||
                    !this.glJellyVAO ||
                    !this.glJellyVBO ||
                    !this.glJellyStrokeVAO ||
                    !this.glJellyStrokeVBO
                ) {
                    return false;
                }


                /*
                 * ========================================================
                 * ATOMIC FAILURE
                 * ========================================================
                 *
                 * Never mix:
                 *
                 *      some cell bodies on Canvas
                 *      some cell bodies on WebGL
                 *
                 * because these are separate DOM layers and global
                 * small->large ordering would become impossible.
                 */
                /* the vertices and indices of every jelly body (_lmJellyPack); -1: the frame goes to
                 * Canvas2D, 0: no body to draw */
                var jellyN = this._lmJellyPack(cellsArray);
                if (jellyN < 0) {
                    return false;
                }
                if (jellyN === 0) {
                    return true;
                }
                var JU = /** @type {LmJellyFrame} */ (this._lmJellyU);
                var idxRange = JU.idx, jellyViewScale = JU.viewScale, jellyDrawCount = JU.draws;
                /*
                 * ========================================================
                 * PASS 3
                 *
                 * ONE DYNAMIC VBO UPLOAD + ONE INDEXED DRAW FOR ALL BODIES
                 * ========================================================
                 */
                /*
                 * Body Z and border Z are intentionally identical.
                 *
                 * LEQUAL:
                 *
                 *      lets a cell's own border render over its own body;
                 *
                 * while the global sorted Z values still stop smaller cells
                 * from drawing over larger foreground cells.
                 */
                /* ---------------- JELLY FILL ---------------- (depth writes on, the frame blend) */
                this._lmGlPass(gl, this.glJellyProgram, this.glJellyVAO, 1, gl.LEQUAL, true);


                /*
                 * Shared custom-skin texture arrays (unit 0, the second one on unit 11).
                 */
                this._lmSkinBind(gl);


                gl.uniform2f(
                    this
                        .u_jelly_viewCenter,

                    this.camX,
                    this.camY
                );


                gl.uniform2f(
                    this
                        .u_jelly_viewScale,

                    2.0 *
                    jellyViewScale /
                    this.canvasWidth,

                    2.0 *
                    jellyViewScale /
                    this.canvasHeight
                );


                gl.uniform1i(
                    this
                        .u_jelly_skinArray,

                    0
                );
                gl.uniform1i(this.u_jelly_skinArray2, 11);


                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.glJellyVBO
                );


                gl.bufferSubData(
                    gl.ARRAY_BUFFER,
                    0,

                    this
                        .glJellyVertexData
                        .subarray(
                            0,

                            this
                                ._glJellyVertexCount *
                            this
                                .glJellyStride
                        )
                );


                /*
                 * The fan triangles of every body, in cell order: one draw keeps
                 * the order of the triangles, so depth and blending come out as
                 * with one fan per cell. The element buffer belongs to the VAO.
                 */
                if (
                    idxRange.fillTo >
                    idxRange.fillFrom
                ) {
                    gl.bufferSubData(
                        gl.ELEMENT_ARRAY_BUFFER,
                        idxRange.fillFrom * 4,
                        this.glJellyIndexData
                            .subarray(
                                idxRange.fillFrom,
                                idxRange.fillTo
                            )
                    );
                }


                gl.drawElements(
                    gl.TRIANGLES,
                    idxRange.fillTotal,
                    gl.UNSIGNED_INT,
                    0
                );


                /*
                 * ---------------- PERIMETER BANDS ----------------
                 */
                if (
                    this
                        ._glJellyStrokeVertexCount >
                    0
                ) {
                    /*
                     * Test against existing body depths but don't modify them.
                     */
                    gl.depthMask(
                        false
                    );


                    this._lmGlProgram(gl, this.glJellyStrokeProgram);


                    gl.uniform2f(
                        this
                            .u_jellyStroke_viewCenter,

                        this.camX,
                        this.camY
                    );


                    gl.uniform2f(
                        this
                            .u_jellyStroke_viewScale,

                        2.0 *
                        jellyViewScale /
                        this.canvasWidth,

                        2.0 *
                        jellyViewScale /
                        this.canvasHeight
                    );


                    gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        this
                            .glJellyStrokeVBO
                    );


                    gl.bufferSubData(
                        gl.ARRAY_BUFFER,
                        0,

                        this
                            .glJellyStrokeVertexData
                            .subarray(
                                0,

                                this
                                    ._glJellyStrokeVertexCount *
                                this
                                    .glJellyStrokeStride
                            )
                    );


                    this._lmGlVao(gl, this.glJellyStrokeVAO);


                    if (
                        idxRange.strokeTo >
                        idxRange.strokeFrom
                    ) {
                        gl.bufferSubData(
                            gl.ELEMENT_ARRAY_BUFFER,
                            idxRange.strokeFrom * 4,
                            this.glJellyStrokeIndexData
                                .subarray(
                                    idxRange.strokeFrom,
                                    idxRange.strokeTo
                                )
                        );
                    }


                    gl.drawElements(
                        gl.TRIANGLES,
                        idxRange.strokeTotal,
                        gl.UNSIGNED_INT,
                        0
                    );
                }


                this._glJellyIdxCells =
                    jellyDrawCount;


                if (
                    window.clientProfiler
                ) {
                    window.clientProfiler
                        .recordWebGL(
                            performance.now() -
                            _tGL
                        );
                }


                /*
                 * IMPORTANT:
                 *
                 * Return here.
                 *
                 * Do NOT fall through into the fixed-circle instance path.
                 */
                return true;
            }


            /*
             * ============================================================
             * NORMAL NON-JELLY GEOMETRY
             * ============================================================
             *
             * SAME authoritative function.
             *
             * Only the geometry backend below differs.
             */
            if (
                !this.glCellProgram
            ) {
                return false;
            }


            var data =
                this.glCellInstanceData;
            var count = this._lmCellPack(cellsArray, data, this.glCellMaxInstances, false);
            if (count < 0) return false;
            var U = /** @type {LmCellUniforms} */ (this._lmCellU);
            var viewScale = U.viewScale;
            var _virusExtraRadius = U.virusExtraRadius, _virusStrokeWidth = U.virusStrokeWidth, _virusSpikesRatio = U.virusSpikesRatio,
                _virusSpikesSize = U.virusSpikesSize, _virusGlowSize = U.virusGlowSize, _virusGlowRGB = U.virusGlowRGB;

            if (count === 0) return true;

            // Depth testing: closer fragments (lower Z) occlude farther ones; the frame blend
            this._lmGlPass(gl, this.glCellProgram, this.glCellVAO, 1, gl.LESS, true);

            // Bind skin texture arrays (unit 0, the second one on unit 11)
            this._lmSkinBind(gl);

            gl.uniform2f(
                this.u_cell_viewCenter,
                this.camX,
                this.camY
            );

            gl.uniform2f(
                this.u_cell_viewScale,
                2.0 *
                    viewScale /
                    this.canvasWidth,
                2.0 *
                    viewScale /
                    this.canvasHeight
            );

            gl.uniform1i(
                this.u_skinArray,
                0
            );
            gl.uniform1i(this.u_skinArray2, 11);

            /*
             * ============================================================
             * VIRUS SHADER SETTINGS
             * ============================================================
             */

            gl.uniform1f(
                this.u_cell_virusExtraRadius,
                _virusExtraRadius
            );

            gl.uniform1f(
                this.u_cell_virusStrokeWidth,
                _virusStrokeWidth
            );

            gl.uniform1f(
                this.u_cell_virusSpikesEnabled,
                defaultmapsettings
                    .virusSpikes
                    ? 1.0
                    : 0.0
            );

            gl.uniform1f(
                this.u_cell_virusSpikesRatio,
                _virusSpikesRatio
            );

            gl.uniform1f(
                this.u_cell_virusSpikesSize,
                _virusSpikesSize
            );

            gl.uniform1f(
                this.u_cell_virusGlowEnabled,
                defaultmapsettings
                    .virusGlow
                    ? 1.0
                    : 0.0
            );

            gl.uniform1f(
                this.u_cell_virusGlowSize,
                _virusGlowSize
            );

            gl.uniform3f(
                this.u_cell_virusGlowColor,
                _virusGlowRGB[0],
                _virusGlowRGB[1],
                _virusGlowRGB[2]
            );

            /* Cell contours (0: filled bodies): the quad of an ordinary cell grows by
             * the outer half of the stroke and 1.5 px for its antialiased edge. */
            if (this.u_cell_contour) {
                gl.uniform2f(this.u_cell_contour, U.contour[0], U.contour[1]);
            }

            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                this.glCellInstanceVBO
            );
            gl.bufferSubData(
                gl.ARRAY_BUFFER,
                0,
                data.subarray(
                    0,
                    count * 10
                )
            );

            if (this.u_cell_glowPass) gl.uniform1f(this.u_cell_glowPass, 0.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            /*
             * Virus glow halo: second pass without depth writes (like the jelly
             * path), so the halo does not hide smaller cells' nick/mass in the
             * text pass. Pass 1 above discarded the glow-only fragments.
             */
            if (
                this.u_cell_glowPass &&
                defaultmapsettings.virusGlow &&
                _virusGlowSize > 0
            ) {
                gl.uniform1f(this.u_cell_glowPass, 1.0);
                gl.depthMask(false);
                gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
                gl.depthMask(true);
                gl.uniform1f(this.u_cell_glowPass, 0.0);
            }

            if (window.clientProfiler) window.clientProfiler.recordWebGL(performance.now() - _tGL);
            return true;
        },
        /* The jelly half of drawWebGLCellBatch without its GL calls: the fill and band vertices of
         * every jelly body (glJellyVertexData, glJellyStrokeVertexData), the index lists that changed
         * (_lmJellyBuildIndices), _webglRendered / _webglZ; this._lmJellyU: the index range, view scale and
         * draw count of the frame. 1, 0 when no body is drawn, -1 when the frame goes to Canvas2D (every
         * flag reset). Shared by the WebGL submit and the PixiJS jelly meshes. */
        _lmJellyPack(cellsArray) {
                var abortCellBatch =
                    function () {
                        for (
                            var abortIndex = 0;
                            abortIndex <
                                cellsArray.length;
                            abortIndex++
                        ) {
                            var abortCell =
                                cellsArray[
                                    abortIndex
                                ];


                            if (
                                !abortCell
                            ) {
                                continue;
                            }


                            abortCell
                                ._webglRendered =
                                false;


                            if (
                                abortCell
                                    ._webglCellIdx !==
                                undefined
                            ) {
                                abortCell
                                    ._webglCellIdx = undefined;
                            }


                            if (
                                abortCell
                                    ._webglZ !==
                                undefined
                            ) {
                                abortCell
                                    ._webglZ = undefined;
                            }
                        }


                        return -1;
                    };


                var showSkins =
                    lmSkinsShown();


                var isParty =
                    ':party' ===
                    application.gameMode;


                /*
                 * ========================================================
                 * VIRUS VISUAL CONSTANTS
                 * ========================================================
                 */
                var virusStroke =
                    Math.max(
                        0,
                        Number(
                            defaultSettings
                                .virusStrokeSize
                        ) ||
                        0
                    );


                var virusGlow =
                    defaultmapsettings
                        .virusGlow
                        ? Math.max(
                            0,
                            Number(
                                defaultSettings
                                    .virusGlowSize
                            ) ||
                            0
                        )
                        : 0;


                var glowRGB =
                    this.parseWebGLOverlayColor(
                        defaultSettings
                            .virusGlowColor,

                        defaultSettings
                            .virusStrokeColor ||
                            '#33ff33'
                    );


                /* Cell contours: half the Canvas2D line width (20) of the stroke that
                 * replaces the body fill of every cell but viruses (0: off) */
                var jellyContour =
                    defaultmapsettings.cellContours ? 10 : 0;

                /* Expanding Land deformation: the cull pad of the Canvas pass (see _lmDeformCullPad) */
                var _jellyCullPad =
                    this._lmDeformCullPad();

                /* The screen cull of the Canvas2D cell pass (_lmCellOffScreen: the body, rings and
                 * labels of the cell all off screen). The perimeters of the whole server view are
                 * still prepared and stepped (LM.prepareJellyCells, by the box of _lmJellyInView),
                 * so a cell coming onto the screen has its continuous jelly; only the bodies nobody
                 * sees are not packed and drawn (zoomed in or on a phone the server view is several
                 * screens: every jelly body of it was built and drawn each frame). The Canvas2D
                 * pass leaves out the same cells, so neither draws them. */
                var _jellyScreen =
                    this._lmCellCullFrame();


                var needFill =
                    0;


                var needStroke =
                    0;


                var needDraws =
                    0;


                /* index counts: three per triangle (fill: one triangle per point,
                 * stroke band: two per point) */
                var needFillIdx =
                    0;


                var needStrokeIdx =
                    0;


                /*
                 * ========================================================
                 * PASS 1
                 *
                 * COUNT CURRENT DYNAMIC GEOMETRY
                 * ========================================================
                 *
                 * At this point movePoints() has ALREADY run.
                 *
                 * Therefore cell.points contains this frame's final jelly
                 * perimeter.
                 */
                for (
                    var jellyCountIndex = 0;
                    jellyCountIndex <
                        cellsArray.length;
                    jellyCountIndex++
                ) {
                    var jellyCountCell =
                        cellsArray[
                            jellyCountIndex
                        ];


                    if (
                        !jellyCountCell ||
                        jellyCountCell.invisible ||
                        jellyCountCell.removed ||
                        jellyCountCell.isFood ||
                        this
                            ._isDuplicateWebGLSpectatorCell(
                                jellyCountCell
                            )
                    ) {
                        continue;
                    }


                    if (
                        LM.hideSmallBots &&
                        jellyCountCell.size <=
                            36
                    ) {
                        continue;
                    }


                    if (
                        typeof jellyCountCell
                            .isInView ===
                            'function'
                    ) {
                        try {
                            if (
                                !this._lmJellyInView(jellyCountCell, _jellyCullPad) ||
                                (_jellyScreen.on && this._lmCellOffScreen(jellyCountCell, _jellyScreen))
                            ) {
                                continue;
                            }
                        }
                        catch (
                            jellyGpuViewError
                        ) {
                            /*
                             * Do not kill the complete renderer because one
                             * visibility helper threw.
                             *
                             * Treat the cell as potentially visible.
                             */
                        }
                    }


                    /*
                     * A GPU jelly cell MUST have the current CPU perimeter.
                     *
                     * If not, Canvas owns the whole world for this frame.
                     */
                    if (
                        !jellyCountCell.points ||
                        jellyCountCell
                            .points
                            .length <
                            3
                    ) {
                        return abortCellBatch();
                    }


                    /* centre + one vertex per point (the index list closes the
                     * fan, no repeated first point) */
                    needFill +=
                        jellyCountCell
                            .points
                            .length +
                        1;


                    needFillIdx +=
                        jellyCountCell
                            .points
                            .length *
                        3;


                    /* its contour ring: two vertices and two triangles per point */
                    if (
                        jellyContour &&
                        !jellyCountCell.isVirus
                    ) {
                        needFill +=
                            jellyCountCell.points.length * 2;
                        needFillIdx +=
                            jellyCountCell.points.length * 6;
                    }


                    needDraws++;


                    /*
                     * Real thick outlines are triangle bands.
                     *
                     * Never depend on WebGL lineWidth because browser WebGL
                     * commonly clamps it to one physical pixel.
                     */
                    if (
                        jellyCountCell
                            .isVirus
                    ) {
                        if (
                            virusStroke >
                            0
                        ) {
                            needStroke +=
                                jellyCountCell
                                    .points
                                    .length *
                                2;
                            needStrokeIdx +=
                                jellyCountCell
                                    .points
                                    .length *
                                6;
                        }


                        if (
                            virusGlow >
                            0
                        ) {
                            needStroke +=
                                jellyCountCell
                                    .points
                                    .length *
                                2;
                            needStrokeIdx +=
                                jellyCountCell
                                    .points
                                    .length *
                                6;
                        }
                    }
                    else if (
                        showSkins &&
                        !jellyCountCell
                            .isEjected &&
                        (
                            jellyCountCell
                                .targetNick ||
                            jellyCountCell
                                .skin
                        )
                    ) {
                        /*
                         * Dynamic custom-skin perimeter.
                         */
                        needStroke +=
                            jellyCountCell
                                .points
                                .length *
                            2;
                        needStrokeIdx +=
                            jellyCountCell
                                .points
                                .length *
                            6;
                    }
                }


                if (
                    !this
                        .ensureWebGLJellyCapacity(
                            needFill,
                            needStroke,
                            needDraws,
                            needFillIdx,
                            needStrokeIdx
                        )
                ) {
                    return abortCellBatch();
                }


                this
                    ._glJellyVertexCount =
                    0;


                this
                    ._glJellyStrokeVertexCount =
                    0;


                var jellyDrawCount =
                    0;


                /*
                 * Index lists of the frame (all bodies in one drawElements, all
                 * bands in another). They depend only on the sequence of point
                 * and band counts, so the cells whose counts match the previous
                 * frame keep their uploaded indices: jellyIdxValid is how many
                 * leading cells still match (_glJellyIdxCells: how many were
                 * uploaded). If the batch stops halfway, only the cells that
                 * still match the uploaded indices are kept for the next frame.
                 */
                var jellyIdxValid =
                    this._glJellyIdxCells || 0;


                var jellyDrawCounts =
                    this.glJellyDrawCounts;


                var jellyDrawBands =
                    this.glJellyDrawBands;


                var jellySelf =
                    this;


                var abortJellyLayout =
                    function () {
                        jellySelf._glJellyIdxCells =
                            Math.min(
                                jellyIdxValid,
                                jellyDrawCount
                            );

                        return abortCellBatch();
                    };

                /* Expanding Land: per-cell map deformation offset (rigid) */
                this._glJellyOffX = 0;
                this._glJellyOffY = 0;
                var _jellyDeform =
                    !!(
                        this.isLegendWorldMapDeformationVisible &&
                        this.isLegendWorldMapDeformationVisible()
                    );


                /*
                 * Keep the identity of the texture array for this WHOLE frame.
                 *
                 * The array is only replaced by initWebGL (context restore);
                 * old layer numbers would then be invalid.
                 */
                var skinArrayAtStart =
                    this.glSkinArray;


                var jellyViewScale =
                    this.scale ||
                    1;


                /* the same rule as Cell.draw (lmOwnColorPlaying) */
                var isPlaying =
                    lmOwnColorPlaying();


                /*
                 * ========================================================
                 * PASS 2
                 *
                 * WRITE FINAL cell.points[] TO THE GPU STREAM
                 * ========================================================
                 */
                var videoIncomplete = false;
                for (
                    var jellyIndex = 0;
                    jellyIndex <
                        cellsArray.length;
                    jellyIndex++
                ) {
                    var cell =
                        cellsArray[
                            jellyIndex
                        ];

                    this._glJellyOffX = 0;
                    this._glJellyOffY = 0;
                    if (_jellyDeform && cell) {
                        var _jDefPt =
                            this.getLegendWorldMapRenderPoint(
                                cell.x, cell.y, this._elMapPointA
                            );
                        var _jOx = _jDefPt.x - cell.x;
                        var _jOy = _jDefPt.y - cell.y;
                        if (Number.isFinite(_jOx) && Number.isFinite(_jOy)) {
                            this._glJellyOffX = _jOx;
                            this._glJellyOffY = _jOy;
                        }
                    }


                    if (
                        !cell ||
                        cell.invisible ||
                        cell.removed ||
                        cell.isFood ||
                        this
                            ._isDuplicateWebGLSpectatorCell(
                                cell
                            )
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

                    /* a glowing own cell: cell.draw draws it on the overlay (_lmCellGlow) */
                    if (cell._lmGlowFg > 0 && cell._lmGlowFg === this._glSkinFrame) {
                        continue;
                    }


                    if (
                        typeof cell
                            .isInView ===
                            'function'
                    ) {
                        try {
                            if (
                                !this._lmJellyInView(cell, _jellyCullPad) ||
                                (_jellyScreen.on && this._lmCellOffScreen(cell, _jellyScreen))
                            ) {
                                continue;
                            }
                        }
                        catch (
                            jellyGpuCellViewError
                        ) {
                        }
                    }


                    if (
                        !cell.points ||
                        cell.points.length <
                            3
                    ) {
                        return abortJellyLayout();
                    }


                    var points =
                        this._lmJellyPacked(
                            cell
                        );


                    var pointCount =
                        cell.points.length;


                    /*
                     * ====================================================
                     * GLOBAL Z
                     * ====================================================
                     *
                     * LM.cells is already sorted:
                     *
                     *      small -> large
                     *
                     * Larger cells receive a lower depth value and therefore
                     * appear over smaller cells.
                     *
                     * Use the original cellsArray index. Do not construct an
                     * independent jelly-only ordering.
                     */
                    var z =
                        cellsArray.length >
                            1
                            ? 0.9 -
                                (
                                    jellyIndex /
                                    (
                                        cellsArray
                                            .length -
                                        1
                                    )
                                ) *
                                0.89
                            : 0.45;


                    /*
                     * ====================================================
                     * SHARED LEGEND MOD COLOR RULES
                     * ====================================================
                     */
                    var bodyHex;
                    var strokeHex;


                    /*
                     * ---------------- VIRUS ----------------
                     */
                    if (
                        cell.isVirus
                    ) {
                        var _lmVh = this._lmGlVirus(cell);
                        bodyHex = _lmVh[0];
                        strokeHex = _lmVh[1];
                    }


                    /*
                     * ---------------- ORDINARY CELL ----------------
                     */
                    else {
                        bodyHex =
                            cell.color ||
                            '#808080';


                        if (
                            isPlaying
                        ) {
                            /*
                             * Own player color.
                             */
                            bodyHex =
                                lmOwnBodyColor(cell) ||
                                bodyHex;


                            /* Opponent colours do not replace the body colour (one colour per
                             * player, as on Canvas2D); Cell.draw adds them as a ring. */
                        }
                        /* No colors / Simplified cell colors (as the Canvas2D path) */
                        bodyHex = lmBodyColorOverride(cell) || bodyHex;


                        strokeHex =
                            bodyHex;
                    }


                    /*
                     * Never let a malformed/missing color make a GPU body
                     * completely disappear.
                     */
                    if (
                        typeof bodyHex !==
                            'string' ||
                        !bodyHex.trim() ||
                        bodyHex
                            .trim()
                            .toLowerCase() ===
                            'transparent'
                    ) {
                        bodyHex =
                            '#808080';
                    }


                    /*
                     * Parsed colours are cached on the cell, keyed by their
                     * inputs, so the jelly path does not allocate two arrays
                     * per cell per frame. The arrays are only read below.
                     */
                    var bodyFallbackHex =
                        cell.isVirus
                            ? '#33ff33'
                            : '#808080';

                    if (
                        !cell._jellyBodyRGB ||
                        cell._jellyBodyHex !== bodyHex ||
                        cell._jellyBodyFb !== bodyFallbackHex
                    ) {
                        cell._jellyBodyRGB =
                            this
                                .parseWebGLOverlayColor(
                                    bodyHex,
                                    bodyFallbackHex
                                );
                        cell._jellyBodyHex = bodyHex;
                        cell._jellyBodyFb = bodyFallbackHex;
                    }

                    var bodyRGB =
                        cell._jellyBodyRGB;


                    if (
                        !cell._jellyStrokeRGB ||
                        cell._jellyStrokeHex !== strokeHex ||
                        cell._jellyStrokeFb !== bodyHex
                    ) {
                        cell._jellyStrokeRGB =
                            this
                                .parseWebGLOverlayColor(
                                    strokeHex,
                                    bodyHex
                                );
                        cell._jellyStrokeHex = strokeHex;
                        cell._jellyStrokeFb = bodyHex;
                    }

                    var strokeRGB =
                        cell._jellyStrokeRGB;


                    /*
                     * WebGL text runs before Cell.draw() performs some of its
                     * Canvas mass bookkeeping.
                     */
                    if (
                        !cell.mass &&
                        cell.size >
                            40
                    ) {
                        cell.mass =
                            ~~(
                                cell.size *
                                cell.size /
                                100
                            );
                    }


                    /*
                     * ====================================================
                     * BODY ALPHA
                     * ====================================================
                     */
                    var bodyAlpha =
                        1.0;


                    if (
                        cell.isVirus &&
                        defaultmapsettings
                            .transparentViruses &&
                        defaultSettings
                            .virusAlpha <
                            0.99
                    ) {
                        /*
                         * Correct setting is virusAlpha.
                         *
                         * Do NOT use virusesAlpha.
                         */
                        bodyAlpha =
                            Math.max(
                                0,
                                Math.min(
                                    1,
                                    Number(
                                        defaultSettings
                                            .virusAlpha
                                    ) ||
                                    0
                                )
                            );
                    }
                    else if (
                        !cell.isVirus &&
                        defaultmapsettings
                            .transparentCells &&
                        defaultSettings
                            .cellsAlpha <
                            0.99
                    ) {
                        bodyAlpha =
                            Math.max(
                                0,
                                Math.min(
                                    1,
                                    Number(
                                        defaultSettings
                                            .cellsAlpha
                                    ) ||
                                    0
                                )
                            );
                    }


                    /*
                     * ====================================================
                     * SKIN RESOLUTION
                     * ====================================================
                     */
                    var skinRes =
                        this
                            ._resolveWebGLJellySkin(
                                cell,
                                isParty,
                                skinArrayAtStart
                            );


                    /*
                     * Texture array recreation invalidates every previous
                     * texture layer already written this frame.
                     *
                     * Atomic fallback now.
                     *
                     * Next frame starts against the rebuilt array.
                     */
                    if (
                        skinRes
                            .arrayChanged
                    ) {
                        return abortJellyLayout();
                    }


                    /*
                     * Only a video skin forces the whole frame to Canvas2D.
                     * A skin that is still loading (or failed) keeps the cell in
                     * this GPU batch body-only (layer -1, the normal no-skin path);
                     * the resolver already queued the load/upload, so the skin
                     * appears a frame or two later. The cell never changes layer,
                     * so the "no per-cell fallback" z-order rule still holds.
                     */
                    if (
                        skinRes.requested &&
                        skinRes.layer <
                            0 &&
                        (skinRes.video || skinRes.canvasOnly)
                    ) {
                        if (skinRes.video && this._lmPixiVideoCan && this._lmPixiVideoCan()) {
                            videoIncomplete = true;
                            continue;
                        }
                        return abortJellyLayout();
                    }

                    var nativeVideo = !!(skinRes.video && skinRes.layer >= 0);

                    /*
                     * Canvas's jelly skin branch uses a visible perimeter
                     * border of at least 10 world units (static image only).
                     */
                    var skinBorder =
                        skinRes.layer >= 0 && !nativeVideo
                            ? Math.max(
                                ~~(
                                    cell.size /
                                    50
                                ),
                                10
                            )
                            : 0;


                    /*
                     * ====================================================
                     * STABLE SKIN UV REFERENCE
                     * ====================================================
                     *
                     * DO NOT normalize skin coordinates using each frame's:
                     *
                     *      minX / maxX / minY / maxY
                     *
                     * because that makes the entire skin image resize whenever
                     * one jelly point moves.
                     *
                     * Keep the texture anchored on the cell center.
                     */
                    var textureRadius;
                    if (nativeVideo) {
                        textureRadius = cell.size;
                        if (cell._eatPulseTime) {
                            textureRadius *= this._lmEatPulseK(cell, Date.now());
                        }
                        if (!(textureRadius > 0 && Number.isFinite(textureRadius))) {
                            return abortJellyLayout();
                        }
                    } else {
                        textureRadius =
                            Math.max(
                                1,

                                Number(
                                    cell
                                        .maxPointRad
                                ) ||

                                Number(
                                    cell.size
                                ) ||

                                1
                            ) +
                            skinBorder;
                    }


                    /*
                     * Centre + this frame's perimeter points; the index list
                     * makes the fan triangles (centre, point i, point i + 1).
                     * Cell contours (Cell.draw): the body is not filled but stroked
                     * 10 inside and outside its edge at the body alpha, before the
                     * skin; the ring goes into the fill stream just before the fan,
                     * the fan keeps only the skin (an empty inside writes no depth).
                     */
                    var jellyRing =
                        jellyContour && !cell.isVirus
                            ? this.writeWebGLJellyStrokeBand(
                                cell,
                                points,
                                -jellyContour,
                                jellyContour,
                                bodyRGB[0],
                                bodyRGB[1],
                                bodyRGB[2],
                                bodyAlpha,
                                bodyAlpha,
                                z,
                                true
                            )
                            : 0;
                    /* a virus with the Dying Light picture: that layer over its body at
                     * the body alpha times LM_DL_VIRUS_A, across its largest point
                     * (textureRadius, as Cell.draw's lmDlVirusDraw) */
                    var dlVirusLayer = -1;
                    if (cell.isVirus && _lmDlVirus) {
                        dlVirusLayer = this._lmDlVirusLayer();
                        if (this.glSkinArray !== skinArrayAtStart) {
                            return abortJellyLayout();
                        }
                    }
                    var fillAlpha = dlVirusLayer >= 0 ? bodyAlpha * LM_DL_VIRUS_A : skinRes.alpha;
                    var packedSkinAlpha = nativeVideo ? -2 : Math.max(0, Math.min(1, fillAlpha));
                    var fillStart =
                        this._lmJellyWriteFill(
                            cell,
                            points,
                            textureRadius,
                            bodyRGB,
                            jellyRing ? 0 : bodyAlpha,
                            dlVirusLayer >= 0 ? dlVirusLayer : skinRes.layer,
                            packedSkinAlpha,
                            z
                        );


                    var strokeStart =
                        this
                            ._glJellyStrokeVertexCount;


                    var jellyBands =
                        0;


                    /*
                     * ====================================================
                     * VIRUS PERIMETER
                     * ====================================================
                     *
                     * DO NOT build another rigid spike polygon.
                     *
                     * movePoints() has already generated the alternating
                     * dynamic virus points.
                     *
                     * Therefore body, stroke and glow all follow SAME points[].
                     */
                    if (
                        cell.isVirus
                    ) {
                        /*
                         * Virus glow.
                         *
                         * virusAlpha controls body transparency only.
                         */
                        if (
                            virusGlow >
                            0
                        ) {
                            jellyBands += this
                                .writeWebGLJellyStrokeBand(
                                    cell,
                                    points,

                                    virusStroke *
                                        0.5,

                                    virusStroke *
                                        0.5 +
                                        virusGlow,

                                    glowRGB[0],
                                    glowRGB[1],
                                    glowRGB[2],

                                    0.45,
                                    0.0,

                                    z
                                );
                        }


                        /*
                         * Virus border.
                         *
                         * Full alpha intentionally, matching Canvas behavior.
                         */
                        if (
                            virusStroke >
                            0
                        ) {
                            jellyBands += this
                                .writeWebGLJellyStrokeBand(
                                    cell,
                                    points,

                                    -virusStroke *
                                        0.5,

                                    virusStroke *
                                        0.5,

                                    strokeRGB[0],
                                    strokeRGB[1],
                                    strokeRGB[2],

                                    1.0,
                                    1.0,

                                    z
                                );
                        }
                    }


                    /*
                     * ====================================================
                     * NORMAL CUSTOM-SKIN PERIMETER
                     * ====================================================
                     */
                    else if (
                        skinRes.layer >= 0 && !nativeVideo
                    ) {
                        jellyBands += this
                            .writeWebGLJellyStrokeBand(
                                cell,
                                points,

                                -skinBorder *
                                    0.5,

                                /* only the inner half, as Cell.draw clips the border to
                                 * the body: the outer half made the cell lw/2 bigger than
                                 * on Canvas2D (and lay over a contour ring) */
                                0,

                                bodyRGB[0],
                                bodyRGB[1],
                                bodyRGB[2],

                                skinRes.alpha,
                                skinRes.alpha,

                                z
                            );
                    }


                    /*
                     * This cell's range; the indices from here on are made
                     * again when its counts differ from the uploaded ones.
                     */
                    if (
                        jellyDrawCount < jellyIdxValid &&
                        (
                            jellyDrawCounts[jellyDrawCount] !== pointCount ||
                            jellyDrawBands[jellyDrawCount] !== jellyBands ||
                            this.glJellyDrawRings[jellyDrawCount] !== jellyRing
                        )
                    ) {
                        jellyIdxValid =
                            jellyDrawCount;
                    }


                    this.glJellyDrawRings[jellyDrawCount] =
                        jellyRing;

                    this.glJellyDrawStarts[jellyDrawCount] =
                        fillStart;

                    jellyDrawCounts[jellyDrawCount] =
                        pointCount;

                    jellyDrawBands[jellyDrawCount] =
                        jellyBands;

                    this.glJellyDrawStrokeStarts[jellyDrawCount] =
                        strokeStart;

                    /* (PixiJS: its index ranges for the ordered mode) */
                    cell._lmJellyI =
                        jellyDrawCount;

                    jellyDrawCount++;


                    /*
                     * Cell.draw() now knows the actual world body is GPU-owned.
                     */
                    cell
                        ._webglRendered =
                        true;


                    cell._webglZ =
                        z;
                }

                if (videoIncomplete) {
                    return abortJellyLayout();
                }

                /*
                 * No visible world cells is still a successful GPU batch.
                 */
                if (
                    jellyDrawCount ===
                    0
                ) {
                    this._glJellyIdxCells =
                        0;

                    return 0;
                }


                /*
                 * Indices of the cells that differ from the uploaded ones (all
                 * of them after a resize or context restore).
                 */
                var idxRange =
                    this._lmJellyBuildIndices(
                        Math.min(
                            jellyIdxValid,
                            jellyDrawCount
                        ),
                        jellyDrawCount
                    );


                var JU = this._lmJellyU || (this._lmJellyU = { idx: idxRange, viewScale: 1, draws: 0 });
                JU.idx = idxRange;
                JU.viewScale = jellyViewScale;
                JU.draws = jellyDrawCount;
                return 1;
        },
        /* The fixed-circle instance writer of drawWebGLCellBatch (jelly off): the 10 floats of
         * every GPU cell into data (at most max), _webglRendered / _webglZ as the batch sets them,
         * and the uniform values of the frame in this._lmCellU. The count, or -1 when the whole
         * frame must go to Canvas2D (every cell flag reset). noSkins: the backend has no skin
         * layers (PixiJS before P2): a skinned cell aborts (_lmPackNoSkin). Shared by the raw
         * WebGL submit below and the PixiJS body mesh (drawPixiCellScene). */
        _lmCellPack(cellsArray, data, max, noSkins) {
            this._lmPackNoSkin = false;
            var count =
                0;

            var viewScale =
                this.scale ||
                1;

            /* Atomic hybrid rendering: never mix ordinary Canvas2D cells with
             * WebGL cells in the same frame. The WebGL canvas is a separate DOM
             * layer, so partial fallback destroys global size-based z-order. */
            var abortCellBatch = function () {
                for (var ai = 0; ai < cellsArray.length; ai++) {
                    var abortCell = cellsArray[ai];
                    if (!abortCell) continue;
                    abortCell._webglRendered = false;
                    if (abortCell._webglCellIdx !== undefined) abortCell._webglCellIdx = undefined;
                    if (abortCell._webglZ !== undefined) abortCell._webglZ = undefined;
                }
                return -1;
            };

            /* the array is only replaced by initWebGL (context restore); layers
             * already written for earlier cells would then be stale. */
            var skinArrayAtStart = this.glSkinArray;
            var videoIncomplete = false;

            // Viewport culling bounds
            var minX, maxX, minY, maxY;
            /* the screen, with Full Map too (it culled by the map border: every cell and pellet of
             * the whole map went through the renderer every frame, all but the screen unseen) */
            var _cullPad = this._lmDeformCullPad();
            var halfW = (this.canvasWidth / viewScale / 2) + 200 + _cullPad;
            var halfH = (this.canvasHeight / viewScale / 2) + 200 + _cullPad;
            minX = this.camX - halfW; maxX = this.camX + halfW;
            minY = this.camY - halfH; maxY = this.camY + halfH;


            /* Teams cells show no skins (same as Cell.draw) */
            var _showSkins = lmSkinsShown() && LM.gameMode !== ':teams';

            /*
             * ============================================================
             * UNIFIED CELL + VIRUS GPU CONSTANTS
             * ============================================================
             */

            var _virusStrokeWidth =
                Math.max(
                    0,
                    Number(
                        defaultSettings
                            .virusStrokeSize
                    ) || 0
                );

            var _virusSpikesSize =
                Math.max(
                    0,
                    Number(
                        defaultSettings
                            .virusSpikesSize
                    ) || 0
                );

            var _virusSpikesRatio =
                Math.max(
                    0.001,
                    Number(
                        defaultSettings
                            .virusSpikesRatio
                    ) || 0.46
                );

            var _virusGlowSize =
                defaultmapsettings
                    .virusGlow
                    ? Math.max(
                        0,
                        Number(
                            defaultSettings
                                .virusGlowSize
                        ) || 0
                    )
                    : 0;

            /*
             * The unit quad must include the complete outer glow.
             */
            var _virusExtraRadius =
                Math.max(
                    2,
                    _virusStrokeWidth *
                        0.5 +
                    _virusGlowSize +
                    2
                );

            var _virusGlowRGB =
                this.parseWebGLOverlayColor(
                    defaultSettings
                        .virusGlowColor,
                    defaultSettings
                        .virusStrokeColor ||
                        '#33ff33'
                );

            /*
             * One time sample for the complete GPU batch.
             *
             * Do not call Date.now() separately for every cell.
             */
            var _eatPulseRenderNow =
                Date.now();


            for (
                var i = 0;
                i < cellsArray.length;
                i++
            ) {
                var cell =
                    cellsArray[i];

                if (
                    !cell ||
                    cell.invisible
                ) {
                    continue;
                }


                if (
                    LM.hideSmallBots &&
                    cell.size <= 36
                ) {
                    continue;
                }

                /* a glowing own cell: cell.draw draws it on the overlay (_lmCellGlow) */
                if (cell._lmGlowFg > 0 && cell._lmGlowFg === this._glSkinFrame) {
                    continue;
                }


                if (
                    cell.isFood
                ) {
                    continue;
                }


                /*
                 * Removed cells intentionally remain Canvas2D-owned because
                 * the cinematic death path needs alpha fade + shrink while
                 * living in LM.removedCells.
                 */
                if (
                    cell.removed
                ) {
                    continue;
                }


                var x =
                    cell.x;

                var y =
                    cell.y;

                var r =
                    cell.size;


                /* EXPANDING LAND eater pulse: the radius of the body, not cell.size
                 * (render-only; _lmEatPulseK, the rule of every pulsed body and ring) */
                if (
                    cell._eatPulseTime
                ) {
                    r *=
                        this._lmEatPulseK(
                            cell,
                            _eatPulseRenderNow
                        );
                }


                /*
                 * Virus culling must include outline/glow.
                 *
                 * For ordinary cells use the pulsed render radius so an eater
                 * near the viewport edge isn't clipped during its expansion.
                 */
                var _cullRadius =
                    cell.isVirus
                        ? r +
                            _virusExtraRadius
                        : r;


                if (
                    x + _cullRadius <
                        minX ||
                    x - _cullRadius >
                        maxX ||
                    y + _cullRadius <
                        minY ||
                    y - _cullRadius >
                        maxY
                ) {
                    continue;
                }


                /* Resolve video only through the canonical skin lookup below. */

                /* Never silently truncate the sorted array at 2000 instances. */
                if (count >= max) {
                    return abortCellBatch();
                }

                /*
                 * Every GPU cell receives a valid RGB body color.
                 *
                 * Do not use `parsed || fallback`, because black is the valid
                 * integer value 0x000000 and would incorrectly be replaced.
                 */
                var colorHex;
                var strokeHex;

                /* the same rule as Cell.draw (lmOwnColorPlaying) */
                var isPlaying =
                    lmOwnColorPlaying();

                /*
                 * ========================================================
                 * VIRUS COLOR
                 * ========================================================
                 */
                if (cell.isVirus) {
                    /*
                     * Canvas setMass() is no longer responsible for a GPU
                     * virus, so calculate raw mass here for mother-virus
                     * colour selection.
                     */
                    var _lmVh = this._lmGlVirus(cell);
                    colorHex = _lmVh[0];
                    strokeHex = _lmVh[1];
                }

                /*
                 * ========================================================
                 * ORDINARY CELL COLOR
                 * ========================================================
                 */
                else {
                    colorHex =
                        cell.color ||
                        '#808080';

                    if (isPlaying) {
                        colorHex =
                            lmOwnBodyColor(cell) ||
                            colorHex;
                        /* Opponent colours do not replace the body colour (one colour per
                         * player, as on Canvas2D); Cell.draw adds them as a ring. */
                    }
                    /* No colors / Simplified cell colors (as the Canvas2D path) */
                    colorHex = lmBodyColorOverride(cell) || colorHex;

                    strokeHex =
                        colorHex;
                }

                if (
                    typeof colorHex !==
                    "string"
                ) {
                    colorHex =
                        "#808080";
                }
                // Same raw colour as last frame: reuse the validated value
                // instead of re-running trim/lowercase/regex per frame.
                else if (
                    colorHex ===
                    cell._gpuColorRaw
                ) {
                    colorHex =
                        cell._gpuColorValid;
                }
                else {
                    cell._gpuColorRaw =
                        colorHex;

                    colorHex =
                        colorHex.trim();

                    var _gpuColorLower =
                        colorHex
                            .toLowerCase()
                            .replace(
                                /\s+/g,
                                ""
                            );

                    if (
                        !colorHex ||
                        _gpuColorLower ===
                            "transparent" ||
                        /^rgba\([^)]*,0(?:\.0+)?\)$/.test(
                            _gpuColorLower
                        )
                    ) {
                        colorHex =
                            "#808080";
                    }

                    cell._gpuColorValid =
                        colorHex;
                }

                var cInt =
                    cell._colorInt;

                if (
                    cInt === undefined ||
                    cell._colorStr !==
                        colorHex
                ) {
                    /* every colour Canvas2D draws (lmColorInt), else grey */
                    var _parsedColor =
                        lmColorInt(
                            colorHex
                        );

                    cInt =
                        _parsedColor >= 0
                            ? _parsedColor
                            : 0x808080;

                    cell._colorInt =
                        cInt;

                    cell._colorStr =
                        colorHex;
                }

                /*
                 * Virus stroke colour.
                 *
                 * Viruses are comparatively few, so parsing this second color
                 * is negligible. Ordinary cells simply reuse body cInt.
                 */
                var strokeInt =
                    cInt;

                if (cell.isVirus) {
                    /* cached per colour string: no parsing per frame */
                    var _strokeParsed =
                        lmColorInt(
                            strokeHex
                        );

                    if (
                        _strokeParsed >= 0
                    ) {
                        strokeInt =
                            _strokeParsed;
                    }
                }

                /* Ensure mass is computed even if cell.draw() hasn't run yet.
                 * Canvas2D computes mass inside setMass() which only runs in cell.draw(),
                 * but the WebGL text pass runs BEFORE cell.draw(). */
                if (!cell.mass && cell.size > 40) {
                    cell.mass = ~~(cell.size * cell.size / 100);
                }

                /*
                 * ========================================================
                 * BODY ALPHA
                 * ========================================================
                 */
                var bodyAlpha =
                    1.0;

                if (cell.isVirus) {
                    if (
                        defaultmapsettings
                            .transparentViruses &&
                        defaultSettings
                            .virusAlpha <
                            0.99
                    ) {
                        /*
                         * virusAlpha is sent via v_color.a.
                         * The shader applies it ONLY to the body fill;
                         * stroke/spikes/glow stay vivid (full visibility).
                         */
                        bodyAlpha *=
                            Math.max(
                                0,
                                Math.min(
                                    1,
                                    Number(
                                        defaultSettings
                                            .virusAlpha
                                    ) || 0
                                )
                            );
                    }
                }
                else if (
                    defaultmapsettings
                        .transparentCells &&
                    defaultSettings
                        .cellsAlpha <
                        0.99
                ) {
                    bodyAlpha *=
                        defaultSettings
                            .cellsAlpha;
                }

                var skinLayer =
                    -1.0;

                var skinAlpha =
                    1.0;

                var skinRequested =
                    false;
                if (
                    _showSkins &&
                    !cell.isVirus &&
                    !cell.isEjected &&
                    /* no name, no skin: the same rule as getCustomSkin / Cell.draw */
                    cell.targetNick &&
                    String(cell.targetNick).trim()
                ) {
                    /* The same lookup as Canvas2D and the teamboard (getCustomSkin): chat socket
                     * skins first, then the cell's own URL and vanilla skins, and the cache key
                     * loadSkin really used. This copy had its own lookup that missed those, so
                     * such skins showed only in frames drawn by Canvas2D. No own skin: the Dying
                     * Light skin while it is on (lmWorldSkinKey, as Cell.draw). */
                    var _lk = cell._lmOwnProxy || cell;
                    var skinUrl = lmWorldSkinKey(cell,
                        /* MB-R02: empty profile skin = no skin; skip nick-based fallback */
                        (_lk._lmProfileSkin && !_lk.skin) ? null :
                        application.customSkinKey(_lk.targetNick, _lk.color, _lk.skin, false, !!(_lk.isPlayerCell || _lk.isPlayerCellMulti)));
                    if (skinUrl && noSkins) {
                        /* the backend has no skin layers yet (PixiJS, before P2) */
                        this._lmPackNoSkin = true;
                        return abortCellBatch();
                    }
                    if (skinUrl) {
                        var isVideo = typeof skinUrl === 'string' && /\.(mp4|webm|ogv)(?:[?#]|$)/i.test(skinUrl);
                        var mappedLayer = -1;
                        var activeKey = skinUrl;
                        if (isVideo) {
                            if (!defaultmapsettings.videoSkins) {
                                mappedLayer = -1;
                            } else {
                                if (!this._lmPixiVideoCan || !this._lmPixiVideoCan()) {
                                    return abortCellBatch();
                                }
                                mappedLayer = this._lmPixiVideoLayer(skinUrl, cell, false);
                                if (this.glSkinArray !== skinArrayAtStart) {
                                    return abortCellBatch();
                                }
                                if (mappedLayer < 0) {
                                    videoIncomplete = true;
                                    continue;
                                }
                            }
                        } else {
                            skinRequested = true;
                            if (!application.customSkinsCache.hasOwnProperty(skinUrl)) {
                                application.loadSkin(application.customSkinsCache, skinUrl, undefined, true);
                            }
                            /* Pick the node from the key: the "url" key must get the
                             * first frame, "url_cached3" the second (animated skins),
                             * and the second-frame key is uploaded lazily after any
                             * layer reuse (lmSkinLayerPick) or context restore. */
                            application._lmTouchSkin(skinUrl);
                            var _skinCache3 = application.customSkinsCache[skinUrl + "_cached3"];
                            activeKey = (this._skinHalf && _skinCache3) ? (skinUrl + "_cached3") : skinUrl;
                            var skinNode = activeKey !== skinUrl ? _skinCache3 : (application.customSkinsCache[skinUrl + "_cached"] || application.customSkinsCache[skinUrl]);

                            mappedLayer = this.glSkinMap[activeKey];
                            if (mappedLayer === undefined && skinNode && !skinNode._failed && (/** @type {number} */ (skinNode.naturalWidth) > 0 || skinNode.width > 0)) {
                                mappedLayer = this.uploadSkinTexture(activeKey, skinNode, !!(cell.isPlayerCell || cell.isPlayerCellMulti));
                                if (this.glSkinArray !== skinArrayAtStart) {
                                    return abortCellBatch();
                                }
                            }
                            if (!(mappedLayer >= 0) && activeKey !== skinUrl && this.glSkinMap[skinUrl] >= 0) {
                                mappedLayer = this.glSkinMap[skinUrl];
                            }
                            /* a loaded skin that cannot be uploaded (tainted, -1) is drawn by Canvas2D */
                            if (!(mappedLayer >= 0) && this.glSkinMap[activeKey] === -1) {
                                return abortCellBatch();
                            }
                        }

                        if (
                            typeof mappedLayer ===
                                "number" &&
                            mappedLayer >=
                                0
                        ) {
                            skinLayer =
                                mappedLayer;
                            /* drawn in this frame: not reused by a later upload in it */
                            this._lmSkinLayerUsed(mappedLayer);

                            /*
                             * Fade only the skin overlay (static images only; video matches Canvas opacity).
                             * bodyAlpha remains untouched.
                             */
                            if (!isVideo && this._lmSkinFades(cell)) {
                                skinAlpha =
                                    defaultSettings
                                        .skinsAlpha;
                            }
                        }
                    }
                }

                /* Never allow a per-cell fallback. A partial WebGL batch is on a
                 * separate canvas layer and therefore cannot preserve global z-order.
                 * A skin that is still loading (or failed) no longer aborts the whole
                 * frame: the cell stays in this GPU batch body-only (skinLayer -1, the
                 * normal no-skin path) until the upload above succeeds. Video skins
                 * already returned abortCellBatch() before this point. */
                if (skinRequested && skinLayer < 0) {
                    skinRequested = false;
                }

                var idx =
                    count *
                    10;

                /* EXPANDING LAND — deform cell render position (jelly ON = no-op) */
                var _cellDefPt =
                    this.getLegendWorldAttachedRenderPoint(
                        x, y, this._elMapPointA
                    );
                x = _cellDefPt.x;
                y = _cellDefPt.y;

                data[idx] =
                    x;

                data[idx + 1] =
                    y;

                data[idx + 2] =
                    r;

                data[idx + 3] =
                    (
                        (cInt >> 16) &
                        255
                    ) /
                    255;

                data[idx + 4] =
                    (
                        (cInt >> 8) &
                        255
                    ) /
                    255;

                data[idx + 5] =
                    (
                        cInt &
                        255
                    ) /
                    255;

                data[idx + 6] =
                    bodyAlpha;

                /*
                 * ========================================================
                 * SLOT 7 / SLOT 8
                 * ========================================================
                 *
                 * Ordinary:
                 *
                 *     slot 7 = texture-array layer
                 *     slot 8 = skin alpha
                 *
                 * Virus:
                 *
                 *     slot 7 = -2.0 sentinel
                 *     slot 8 = packed 0xRRGGBB stroke colour
                 *
                 * No extra instance attributes and no larger VBO required.
                 */

                /* a virus with the Dying Light picture: -3 - its layer (still < -1.5) */
                var _dlVirusLayer = -1;
                if (cell.isVirus && _lmDlVirus && noSkins) {
                    this._lmPackNoSkin = true;
                    return abortCellBatch();
                }
                if (cell.isVirus && _lmDlVirus) {
                    _dlVirusLayer = this._lmDlVirusLayer();
                    if (this.glSkinArray !== skinArrayAtStart) {
                        return abortCellBatch();
                    }
                }
                data[idx + 7] =
                    cell.isVirus
                        ? (_dlVirusLayer >= 0 ? -3.0 - _dlVirusLayer : -2.0)
                        : skinLayer;

                data[idx + 8] =
                    cell.isVirus
                        ? strokeInt
                        : skinAlpha;

                /*
                 * GLOBAL LM.cells depth.
                 *
                 * LM.sortCells() already sorted the complete world list
                 * small -> large.
                 *
                 * IMPORTANT:
                 *
                 * Do NOT compress depth using only WebGL ordinary cells.
                 *
                 * Viruses now use this exact same global index, which makes:
                 *
                 *     cell.size < virus.size
                 *         -> cell behind virus
                 *
                 *     cell.size > virus.size
                 *         -> cell in front of virus
                 */
                data[idx + 9] =
                    cellsArray.length > 1
                        ? 0.9 -
                            (
                                i /
                                (
                                    cellsArray.length -
                                    1
                                )
                            ) *
                            0.89
                        : 0.45;

                cell._webglCellIdx =
                    count;
                /* the drawn radius (eat pulse included): the PixiJS opponent band; the instance: its
                 * ordered mode (PixiJS) */
                cell._lmGpuR = r;
                cell._lmGpuI = count;

                count++;

                cell._webglRendered =
                    true;
            }

            if (videoIncomplete) {
                return abortCellBatch();
            }

            /*
             * Preserve the depth value for the WebGL text pass.
             */
            for (
                var i = 0;
                i < cellsArray.length;
                i++
            ) {
                var cell =
                    cellsArray[i];

                if (
                    cell &&
                    cell._webglRendered &&
                    cell._webglCellIdx !==
                        undefined
                ) {
                    var ci2 =
                        cell
                            ._webglCellIdx;

                    cell._webglZ =
                        data[
                            ci2 *
                            10 +
                            9
                        ];

                    cell
                        ._webglCellIdx = undefined;
                }
            }

            var _contourHW = defaultmapsettings.cellContours ? 10 : 0;
            var U = this._lmCellU || (this._lmCellU = { viewScale: 1, virusExtraRadius: 0, virusStrokeWidth: 0, virusSpikesOn: 0, virusSpikesRatio: 0, virusSpikesSize: 0, virusGlowOn: 0, virusGlowSize: 0, virusGlowRGB: [0, 0, 0], contour: [0, 0] });
            U.viewScale = viewScale;
            U.virusExtraRadius = _virusExtraRadius;
            U.virusStrokeWidth = _virusStrokeWidth;
            U.virusSpikesOn = defaultmapsettings.virusSpikes ? 1.0 : 0.0;
            U.virusSpikesRatio = _virusSpikesRatio;
            U.virusSpikesSize = _virusSpikesSize;
            U.virusGlowOn = defaultmapsettings.virusGlow ? 1.0 : 0.0;
            U.virusGlowSize = _virusGlowSize;
            U.virusGlowRGB = _virusGlowRGB;
            /* Cell contours (0: filled bodies): the quad of an ordinary cell grows by
             * the outer half of the stroke and 1.5 px for its antialiased edge (filled
             * bodies too: their edge is centred on the radius, as Canvas2D's). */
            U.contour[0] = _contourHW;
            U.contour[1] = _contourHW + 1.5 / viewScale;
            return count;
        }
    });
    window._lmCore_render_webgl_cells = true;
})();
