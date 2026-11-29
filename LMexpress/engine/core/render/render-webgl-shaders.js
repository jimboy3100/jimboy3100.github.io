/* render-webgl-shaders.js — WebGL shader compilation, skin texture uploader, grid shader.
 */
(function () {
    var LM = window.legendmod = window.legendmod || {};
    var drawRender = window.drawRender = window.legendmod2 = window.drawRender || {};
    var Settings = window.Settings;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(drawRender, {
        initWebGL() {
            try {
                /* (removed: unused Worker + 16 MB WebAssembly.Memory "fake WASM" block; nothing called it) */

                if (!this.glCanvas) {
                    this.glCanvas =
                        document.createElement(
                            'canvas'
                        );

                    /*
                     * initOverlayCanvas() owns ALL z-indices.
                     *
                     * Never hardcode z-index here.
                     */
                    this.glCanvas.style.cssText =
                        'position:absolute;' +
                        'top:0;' +
                        'left:0;' +
                        'pointer-events:none;' +
                        'background:transparent;';

                    if (
                        this.canvas &&
                        this.canvas.parentNode
                    ) {
                        this.canvas.parentNode.appendChild(
                            this.glCanvas
                        );
                    }

                    if (this.canvas) {
                        this.canvas.style.background =
                            'transparent';
                    }

                    /* WebGL context loss recovery: GPU driver reset, tab backgrounding, etc.
                     * On loss: null out gl so batch functions return false → Canvas2D fallback.
                     * On restore: re-initialize all shaders, buffers, textures from scratch. */
                    var _self = this;
                    this.glCanvas.addEventListener('webglcontextlost', function (e) {
                        e.preventDefault();
                        console.warn('[LegendMod WebGL] Context lost — falling back to Canvas2D');
                        _self.gl = null;
                        /* counted as "contextLost" until a context is back */
                        _self._lmGlLost = true;
                    }, false);
                    this.glCanvas.addEventListener('webglcontextrestored', function () {
                        console.log('[LegendMod WebGL] Context restored — re-initializing');
                        _self.gl = null;
                        _self.glSkinMap = {};
                        _self._glSkinLayers = null;
                        _self.glTextCache = new Map();
                        _self._lmTextBytes = 0;
                        _self._lmMassTex = null;
                        _self._lmMassBytes = 0;
                        _self._lmTextAtlas = null;
                        if (_self.glCanvas) _self.glCanvas.style.display = '';
                        /* hidden again by _lmGlFrameStart while WebGL acceleration is off */
                        _self._lmGlHidden = false;
                        _self.initWebGL();
                        _self.resizeCanvas();
                    }, false);
                }
                /* antialias follows the "Anti-aliasing" setting (MSAA is costly on integrated GPUs) */
                /* premultipliedAlpha + blendFuncSeparate(SRC_ALPHA, ONE_MINUS_SRC_ALPHA, ONE, ONE_MINUS_SRC_ALPHA):
                 * translucent pixels (virus body, edges, text) were faded twice by the page compositor */
                var gl = this.glCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: defaultmapsettings.glAntialias !== false, depth: true });
                if (!gl) return;
                this.gl = gl;
                /* what the context was made with: a context restored after a loss keeps it, so a
                 * change of Anti-aliasing needs a reload only while it differs (lmGlAAPending) */
                if (this._lmGlAA === undefined) this._lmGlAA = defaultmapsettings.glAntialias !== false;
                try { var _ca = gl.getContextAttributes(); if (_ca && typeof _ca.antialias === 'boolean') this._lmGlAAGot = _ca.antialias; } catch (e) { }

                var vsSource = `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_cellPos;
                in float a_radius;
                in vec4 a_color;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                out vec4 v_color;
                out vec2 v_unitPos;
                void main() {
                    v_color = a_color;
                    v_unitPos = a_unitPos;
                    vec2 worldPos = a_cellPos + a_unitPos * a_radius;
                    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);
                }`;

                var fsSource = `#version 300 es
                precision highp float;
                in vec4 v_color;
                in vec2 v_unitPos;
                out vec4 fragColor;
                void main() {
                    float distSq = dot(v_unitPos, v_unitPos);
                    if (distSq > 1.0) discard;
                    float alpha = 1.0 - smoothstep(0.9, 1.0, distSq);
                    fragColor = vec4(v_color.rgb, v_color.a * alpha);
                }`;

                function compileShader(gl, type, source) {
                    var shader = gl.createShader(type);
                    gl.shaderSource(shader, source);
                    gl.compileShader(shader);
                    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                        console.warn('[WebGL Shader Compile Error]', gl.getShaderInfoLog(shader));
                        gl.deleteShader(shader);
                        return null;
                    }
                    return shader;
                }

                function createAndLinkProgram(gl, vsSource, fsSource) {
                    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
                    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
                    if (!vs || !fs) {
                        /* Clean up the successful shader if the other failed */
                        if (vs) gl.deleteShader(vs);
                        if (fs) gl.deleteShader(fs);
                        return null;
                    }
                    var prog = gl.createProgram();
                    gl.attachShader(prog, vs);
                    gl.attachShader(prog, fs);
                    gl.linkProgram(prog);
                    /* Detach+delete shader objects after link — they're no longer needed
                     * and holding them leaks GPU memory (18 shader objects across 9 programs). */
                    gl.detachShader(prog, vs);
                    gl.detachShader(prog, fs);
                    gl.deleteShader(vs);
                    gl.deleteShader(fs);
                    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
                        console.warn('[WebGL Program Link Error]', gl.getProgramInfoLog(prog));
                        gl.deleteProgram(prog);
                        return null;
                    }
                    return prog;
                }

                var program = createAndLinkProgram(gl, vsSource, fsSource);
                if (!program) throw new Error('Main WebGL program creation failed');
                this.glProgram = program;

                var unitQuad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
                var quadVBO = gl.createBuffer();
                gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
                gl.bufferData(gl.ARRAY_BUFFER, unitQuad, gl.STATIC_DRAW);

                this.glVAO = gl.createVertexArray();
                gl.bindVertexArray(this.glVAO);

                var a_unitPos = gl.getAttribLocation(program, 'a_unitPos');
                gl.enableVertexAttribArray(a_unitPos);
                gl.vertexAttribPointer(a_unitPos, 2, gl.FLOAT, false, 0, 0);

                this.glInstanceVBO = gl.createBuffer();
                gl.bindBuffer(gl.ARRAY_BUFFER, this.glInstanceVBO);
                gl.bufferData(gl.ARRAY_BUFFER, 50000 * 7 * 4, gl.DYNAMIC_DRAW);
                var stride = 7 * 4;

                var a_cellPos = gl.getAttribLocation(program, 'a_cellPos');
                gl.enableVertexAttribArray(a_cellPos);
                gl.vertexAttribPointer(a_cellPos, 2, gl.FLOAT, false, stride, 0);
                gl.vertexAttribDivisor(a_cellPos, 1);

                var a_radius = gl.getAttribLocation(program, 'a_radius');
                gl.enableVertexAttribArray(a_radius);
                gl.vertexAttribPointer(a_radius, 1, gl.FLOAT, false, stride, 2 * 4);
                gl.vertexAttribDivisor(a_radius, 1);

                var a_color = gl.getAttribLocation(program, 'a_color');
                gl.enableVertexAttribArray(a_color);
                gl.vertexAttribPointer(a_color, 4, gl.FLOAT, false, stride, 3 * 4);
                gl.vertexAttribDivisor(a_color, 1);

                gl.bindVertexArray(null);

                // --- WebGL2 Procedural Border Shader ---
                // Uses view-relative coordinates to avoid float precision loss on huge maps.
                // The vertex shader outputs position relative to viewCenter so the fragment
                // shader never works with large absolute world coordinates.
                var borderVsSource = `#version 300 es
                in vec2 a_unitPos;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                out vec2 v_relPos;  // position relative to viewCenter (small values)
                void main() {
                    gl_Position = vec4(a_unitPos, 0.0, 1.0);
                    // Convert clip-space [-1,+1] → view-relative world offset
                    v_relPos = (a_unitPos / u_viewScale) * vec2(1.0, -1.0);
                }`;

                var borderFsSource = `#version 300 es
                precision highp float;
                in vec2 v_relPos;
                // Border rect stored as view-relative offsets (borderEdge - viewCenter)
                uniform vec4 u_borderRect;   // relMinX, relMinY, relMaxX, relMaxY
                uniform float u_lineWidth;
                uniform vec4 u_borderColor;
                uniform float u_glowSize;    // 0 = no glow
                out vec4 fragColor;
                void main() {
                    float x = v_relPos.x;
                    float y = v_relPos.y;
                    float hw = u_lineWidth * 0.5;
                    float relMinX = u_borderRect.x;
                    float relMinY = u_borderRect.y;
                    float relMaxX = u_borderRect.z;
                    float relMaxY = u_borderRect.w;

                    // Signed distances to each border edge (negative = inside the line)
                    float dLeft  = abs(x - relMinX) - hw;
                    float dRight = abs(x - relMaxX) - hw;
                    float dTop   = abs(y - relMinY) - hw;
                    float dBot   = abs(y - relMaxY) - hw;

                    // Range checks — is this pixel within the horizontal/vertical span of the border?
                    // Use smoothstep with a 1-pixel feather to avoid hard aliasing at corners
                    float inRangeX = smoothstep(relMinX - hw - 1.0, relMinX - hw + 1.0, x)
                                   * smoothstep(relMaxX + hw + 1.0, relMaxX + hw - 1.0, x);
                    float inRangeY = smoothstep(relMinY - hw - 1.0, relMinY - hw + 1.0, y)
                                   * smoothstep(relMaxY + hw + 1.0, relMaxY + hw - 1.0, y);

                    // Core line: smoothstep for anti-aliased edges (no flickering)
                    float lineLeft  = smoothstep(1.0, -1.0, dLeft)  * inRangeY;
                    float lineRight = smoothstep(1.0, -1.0, dRight) * inRangeY;
                    float lineTop   = smoothstep(1.0, -1.0, dTop)   * inRangeX;
                    float lineBot   = smoothstep(1.0, -1.0, dBot)   * inRangeX;
                    float coreLine  = max(max(lineLeft, lineRight), max(lineTop, lineBot));

                    if (u_glowSize > 0.0) {
                        // Glow: soft falloff beyond the line edge
                        float glowLeft  = max(0.0, 1.0 - max(dLeft, 0.0) / u_glowSize) * inRangeY;
                        float glowRight = max(0.0, 1.0 - max(dRight, 0.0) / u_glowSize) * inRangeY;
                        float glowTop   = max(0.0, 1.0 - max(dTop, 0.0) / u_glowSize) * inRangeX;
                        float glowBot   = max(0.0, 1.0 - max(dBot, 0.0) / u_glowSize) * inRangeX;
                        float glow      = max(max(glowLeft, glowRight), max(glowTop, glowBot));
                        float alpha     = max(coreLine, glow * 0.5);
                        if (alpha <= 0.001) discard;
                        fragColor = vec4(u_borderColor.rgb, u_borderColor.a * alpha);
                    } else {
                        if (coreLine <= 0.001) discard;
                        fragColor = vec4(u_borderColor.rgb, u_borderColor.a * coreLine);
                    }
                }`;

                var borderProgram =
                    createAndLinkProgram(
                        gl,
                        borderVsSource,
                        borderFsSource
                    );

                if (!borderProgram) {
                    throw new Error(
                        'Border WebGL program creation failed'
                    );
                }

                this.glBorderProgram =
                    borderProgram;

                this.u_border_viewCenter =
                    gl.getUniformLocation(
                        borderProgram,
                        'u_viewCenter'
                    );

                this.u_border_viewScale =
                    gl.getUniformLocation(
                        borderProgram,
                        'u_viewScale'
                    );

                this.u_borderRect =
                    gl.getUniformLocation(
                        borderProgram,
                        'u_borderRect'
                    );

                this.u_borderLineWidth =
                    gl.getUniformLocation(
                        borderProgram,
                        'u_lineWidth'
                    );

                this.u_borderColor =
                    gl.getUniformLocation(
                        borderProgram,
                        'u_borderColor'
                    );

                this.u_borderGlowSize =
                    gl.getUniformLocation(
                        borderProgram,
                        'u_glowSize'
                    );

                /*
                 * BORDER-SPECIFIC VAO.
                 *
                 * Same rule as grid:
                 * never use the generic program's VAO with another program.
                 */
                this.glBorderVAO =
                    gl.createVertexArray();

                gl.bindVertexArray(
                    this.glBorderVAO
                );

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    quadVBO
                );

                var a_border_unitPos =
                    gl.getAttribLocation(
                        borderProgram,
                        'a_unitPos'
                    );

                if (
                    a_border_unitPos <
                    0
                ) {
                    throw new Error(
                        'Border shader a_unitPos attribute unavailable'
                    );
                }

                gl.enableVertexAttribArray(
                    a_border_unitPos
                );

                gl.vertexAttribPointer(
                    a_border_unitPos,
                    2,
                    gl.FLOAT,
                    false,
                    0,
                    0
                );

                gl.bindVertexArray(
                    null
                );

                this.glMaxInstances =
                    50000;
                this.glInstanceData = new Float32Array(this.glMaxInstances * 7);

                this.u_viewCenter = gl.getUniformLocation(program, 'u_viewCenter');
                this.u_viewScale = gl.getUniformLocation(program, 'u_viewScale');
                /*
                 * ============================================================
                 * UNIFIED WEBGL2 CELL + VIRUS SHADER
                 * ============================================================
                 *
                 * ONE instance stream.
                 * ONE draw call.
                 * ONE depth buffer.
                 *
                 * Existing 10-float instance layout is retained:
                 *
                 *  0 x
                 *  1 y
                 *  2 radius
                 *  3 red
                 *  4 green
                 *  5 blue
                 *  6 body alpha
                 *  7 skin layer
                 *  8 skin alpha
                 *  9 depth Z
                 *
                 * For viruses only:
                 *
                 *     skinLayer = -2
                 *
                 * identifies a virus.
                 *
                 * The otherwise-unused skinAlpha float stores packed
                 * 0xRRGGBB virus stroke colour.
                 */
                var cellVsSource = `#version 300 es

                precision highp float;

                in vec2 a_unitPos;
                in vec2 a_cellPos;
                in float a_radius;
                in vec4 a_color;
                in float a_skinLayer;
                in float a_skinAlpha;
                in float a_z;

                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;

                /*
                 * Extra quad radius required by virus stroke/glow.
                 * Ordinary cells receive zero extra radius.
                 */
                uniform float u_virusExtraRadius;

                /*
                 * 1.0 = second, glow-only pass for viruses (no depth write).
                 */
                uniform float u_glowPass;

                /*
                 * Cell contours: x = half the Canvas2D line width (0 = off), y = how
                 * far the quad of an ordinary cell grows for the outer half and its
                 * antialiased edge.
                 */
                uniform vec2 u_contour;

                out vec4 v_color;
                out vec2 v_localWorld;

                flat out float v_skinLayer;
                flat out float v_skinAlpha;
                flat out float v_radius;
                flat out float v_isVirus;

                void main() {
                    float isVirus =
                        a_skinLayer < -1.5
                            ? 1.0
                            : 0.0;

                    float quadRadius =
                        a_radius +
                        isVirus *
                        u_virusExtraRadius +
                        (1.0 - isVirus) *
                        u_contour.y;

                    v_color =
                        a_color;

                    v_localWorld =
                        a_unitPos *
                        quadRadius;

                    v_skinLayer =
                        a_skinLayer;

                    v_skinAlpha =
                        a_skinAlpha;

                    v_radius =
                        a_radius;

                    v_isVirus =
                        isVirus;

                    vec2 worldPos =
                        a_cellPos +
                        v_localWorld;

                    vec2 clipPos =
                        (
                            worldPos -
                            u_viewCenter
                        ) *
                        u_viewScale;

                    gl_Position =
                        vec4(
                            clipPos.x,
                            -clipPos.y,
                            a_z,
                            1.0
                        );

                    /* glow pass: only viruses, everything else is culled */
                    if (
                        u_glowPass > 0.5 &&
                        isVirus < 0.5
                    ) {
                        gl_Position =
                            vec4(
                                2.0,
                                2.0,
                                2.0,
                                1.0
                            );
                    }
                }`;

                var cellFsSource = `#version 300 es

                precision highp float;
                precision highp sampler2DArray;

                in vec4 v_color;
                in vec2 v_localWorld;

                flat in float v_skinLayer;
                flat in float v_skinAlpha;
                flat in float v_radius;
                flat in float v_isVirus;

                uniform sampler2DArray u_skinArray;
                uniform sampler2DArray u_skinArray2;

                uniform float u_virusStrokeWidth;
                uniform float u_virusSpikesEnabled;
                uniform float u_virusSpikesRatio;
                uniform float u_virusSpikesSize;

                uniform float u_virusGlowEnabled;
                uniform float u_virusGlowSize;
                uniform vec3 u_virusGlowColor;

                uniform float u_glowPass;

                uniform vec2 u_contour;

                out vec4 fragColor;

                const float TAU =
                    6.28318530717958647692;

                /*
                 * Virus stroke RGB is packed into the already-existing
                 * skinAlpha float slot.
                 *
                 * Every integer <= 0xFFFFFF can be represented exactly by
                 * highp float32.
                 */
                vec3 unpackRgb24(
                    float packedValue
                ) {
                    float packed =
                        floor(
                            packedValue +
                            0.5
                        );

                    float red =
                        floor(
                            packed /
                            65536.0
                        );

                    packed -=
                        red *
                        65536.0;

                    float green =
                        floor(
                            packed /
                            256.0
                        );

                    float blue =
                        packed -
                        green *
                        256.0;

                    return
                        vec3(
                            red,
                            green,
                            blue
                        ) /
                        255.0;
                }

                /*
                 * Reproduce createStrokeVirusPath().
                 *
                 * Existing Canvas implementation:
                 *
                 *     outer = size - 2
                 *     inner = outer - virusSpikesSize
                 *     spikes = floor(outer * virusSpikesRatio)
                 *
                 * Its edges are straight Path2D polygon edges.
                 *
                 * Therefore calculate the actual ray/segment intersection
                 * instead of approximating spikes with sin().
                 */
                float virusStarRadius(
                    vec2 localWorld,
                    float radius
                ) {
                    float outerRadius =
                        max(
                            radius -
                            2.0,
                            0.0
                        );

                    /*
                     * "Virus spikes" off means normal circular stroke.
                     */
                    if (
                        u_virusSpikesEnabled <
                        0.5
                    ) {
                        return radius;
                    }

                    float innerRadius =
                        max(
                            outerRadius -
                            max(
                                u_virusSpikesSize,
                                0.0
                            ),
                            0.0
                        );

                    float spikeCount =
                        max(
                            floor(
                                outerRadius *
                                max(
                                    u_virusSpikesRatio,
                                    0.001
                                )
                            ),
                            3.0
                        );

                    float sector =
                        TAU /
                        spikeCount;

                    float halfSector =
                        sector *
                        0.5;

                    /*
                     * createStrokeVirusPath() uses:
                     *
                     * x = centerX + radius * sin(angle)
                     * y = centerY + radius * cos(angle)
                     *
                     * therefore zero degrees is +Y.
                     */
                    float angle =
                        atan(
                            localWorld.x,
                            localWorld.y
                        );

                    if (
                        angle <
                        0.0
                    ) {
                        angle +=
                            TAU;
                    }

                    float localAngle =
                        mod(
                            angle,
                            sector
                        );

                    float theta =
                        localAngle <=
                        halfSector
                            ? localAngle
                            : sector -
                                localAngle;

                    float sinHalf =
                        sin(
                            halfSector
                        );

                    float cosHalf =
                        cos(
                            halfSector
                        );

                    /*
                     * Exact ray/line-segment intersection with a single
                     * spike edge.
                     */
                    float numerator =
                        innerRadius *
                        outerRadius *
                        sinHalf;

                    float denominator =
                        cos(theta) *
                            outerRadius *
                            sinHalf -
                        sin(theta) *
                            (
                                outerRadius *
                                    cosHalf -
                                innerRadius
                            );

                    return
                        numerator /
                        max(
                            denominator,
                            0.000001
                        );
                }

                void main() {
                    /*
                     * ========================================================
                     * VIRUS
                     * ========================================================
                     */
                    if (
                        v_isVirus >
                        0.5
                    ) {
                        float radial =
                            length(
                                v_localWorld
                            );

                        float aa =
                            max(
                                fwidth(
                                    radial
                                ),
                                0.0001
                            );

                        /*
                         * Normal non-jelly virus body is a circular fill.
                         */
                        float bodyCoverage =
                            1.0 -
                            smoothstep(
                                v_radius -
                                    aa,
                                v_radius +
                                    aa,
                                radial
                            );

                        float strokeRadius =
                            virusStarRadius(
                                v_localWorld,
                                v_radius
                            );

                        float halfStroke =
                            max(
                                u_virusStrokeWidth *
                                0.5,
                                0.0
                            );

                        float strokeDistance =
                            abs(
                                radial -
                                strokeRadius
                            );

                        float strokeCoverage =
                            u_virusStrokeWidth >
                            0.0
                                ? 1.0 -
                                    smoothstep(
                                        max(
                                            halfStroke -
                                            aa,
                                            0.0
                                        ),
                                        halfStroke +
                                            aa,
                                        strokeDistance
                                    )
                                : 0.0;

                        float glowCoverage =
                            0.0;

                        if (
                            u_virusGlowEnabled >
                                0.5 &&
                            u_virusGlowSize >
                                0.0
                        ) {
                            glowCoverage =
                                (
                                    1.0 -
                                    smoothstep(
                                        halfStroke,
                                        halfStroke +
                                            u_virusGlowSize,
                                        strokeDistance
                                    )
                                ) *
                                (
                                    1.0 -
                                    strokeCoverage
                                );
                        }

                        /*
                         * VIVID-BORDER VIRUS SEMANTICS:
                         *
                         * virusAlpha (v_color.a) controls ONLY the
                         * body fill, matching the Canvas2D path:
                         *
                         *     globalAlpha *= virusAlpha;
                         *     fill();                       // body
                         *     globalAlpha = savedAlpha;     // restore
                         *     stroke();                     // border at full
                         *
                         * Stroke, spikes, and glow stay at full
                         * visibility so borders remain vivid.
                         */
                        float virusAlpha =
                            clamp(
                                v_color.a,
                                0.0,
                                1.0
                            );

                        float bodyAlpha =
                            virusAlpha *
                            bodyCoverage;

                        float glowAlpha =
                            glowCoverage *
                            0.45;

                        /*
                         * Glow-only fragments (outside the body and stroke) are drawn in
                         * a second pass without depth writes, so the nearly transparent
                         * halo does not hide the nick/mass of smaller cells behind it.
                         */
                        bool glowOnly =
                            bodyCoverage +
                            strokeCoverage <=
                            0.001;

                        if (
                            glowOnly !=
                            (u_glowPass > 0.5)
                        ) {
                            discard;
                        }

                        float strokeAlpha =
                            strokeCoverage;

                        vec3 strokeRgb =
                            unpackRgb24(
                                v_skinAlpha
                            );

                        /*
                         * Same logical order as Canvas:
                         *
                         * body
                         * -> stroke shadow/glow
                         * -> actual stroke
                         */
                        vec3 premultiplied =
                            v_color.rgb *
                            bodyAlpha;

                        float outAlpha =
                            bodyAlpha;

                        /*
                         * Dying Light virus picture (skin layer = -3 - layer):
                         * over the body inside it, at the body alpha times
                         * LM_DL_VIRUS_A, as Cell.draw (lmDlVirusDraw).
                         */
                        if (
                            v_skinLayer <
                            -2.5
                        ) {
                            float vLayer =
                                -v_skinLayer -
                                3.0;
                            vec2 vUV =
                                clamp(
                                    v_localWorld /
                                    max(
                                        v_radius,
                                        0.0001
                                    ) *
                                    0.5 +
                                    0.5,
                                    vec2(0.0),
                                    vec2(1.0)
                                );
                            vec4 vTex =
                                vLayer >= 128.0 ?
                                texture(
                                    u_skinArray2,
                                    vec3(
                                        vUV,
                                        vLayer - 128.0
                                    )
                                ) :
                                texture(
                                    u_skinArray,
                                    vec3(
                                        vUV,
                                        vLayer
                                    )
                                );
                            float vTexA =
                                clamp(
                                    vTex.a *
                                    ${LM_DL_VIRUS_A.toFixed(4)} *
                                    virusAlpha,
                                    0.0,
                                    1.0
                                ) *
                                bodyCoverage;
                            premultiplied =
                                vTex.rgb *
                                vTexA +
                                premultiplied *
                                (
                                    1.0 -
                                    vTexA
                                );
                            outAlpha =
                                vTexA +
                                outAlpha *
                                (
                                    1.0 -
                                    vTexA
                                );
                        }

                        premultiplied =
                            u_virusGlowColor *
                            glowAlpha +
                            premultiplied *
                            (
                                1.0 -
                                glowAlpha
                            );

                        outAlpha =
                            glowAlpha +
                            outAlpha *
                            (
                                1.0 -
                                glowAlpha
                            );

                        premultiplied =
                            strokeRgb *
                            strokeAlpha +
                            premultiplied *
                            (
                                1.0 -
                                strokeAlpha
                            );

                        outAlpha =
                            strokeAlpha +
                            outAlpha *
                            (
                                1.0 -
                                strokeAlpha
                            );

                        if (
                            outAlpha <=
                            0.001
                        ) {
                            discard;
                        }

                        fragColor =
                            vec4(
                                premultiplied /
                                max(
                                    outAlpha,
                                    0.00001
                                ),
                                outAlpha
                            );

                        return;
                    }

                    /*
                     * ========================================================
                     * ORDINARY CELL
                     * ========================================================
                     *
                     * Existing cell/skin behaviour remains unchanged.
                     */
                    /*
                     * Cell contours, the order of Cell.draw: the body is not filled
                     * but stroked (a ring of u_contour.x on both sides of the edge,
                     * at the body alpha), then the skin clipped to the circle over
                     * it. The inside stays empty (no depth write there), so earlier
                     * cells and their labels show through as on Canvas2D.
                     */
                    if (
                        u_contour.x >
                        0.0
                    ) {
                        float cRadial =
                            length(
                                v_localWorld
                            );

                        float cPx =
                            max(
                                fwidth(
                                    cRadial
                                ),
                                0.0001
                            );

                        float cRingA =
                            clamp(
                                v_color.a,
                                0.0,
                                1.0
                            ) *
                            clamp(
                                0.5 -
                                (
                                    abs(
                                        cRadial -
                                        v_radius
                                    ) -
                                    u_contour.x
                                ) /
                                cPx,
                                0.0,
                                1.0
                            );

                        vec3 cPremul =
                            v_color.rgb *
                            cRingA;

                        float cOutA =
                            cRingA;

                        if (
                            v_skinLayer >=
                            0.0
                        ) {
                            vec2 cUV =
                                v_localWorld /
                                max(
                                    v_radius,
                                    0.0001
                                ) *
                                0.5 +
                                0.5;

                            vec4 cSkin =
                                v_skinLayer >= 128.0 ?
                                texture(
                                    u_skinArray2,
                                    vec3(
                                        cUV,
                                        v_skinLayer - 128.0
                                    )
                                ) :
                                texture(
                                    u_skinArray,
                                    vec3(
                                        cUV,
                                        v_skinLayer
                                    )
                                );

                            float cSkinA =
                                clamp(
                                    cSkin.a *
                                    v_skinAlpha,
                                    0.0,
                                    1.0
                                ) *
                                clamp(
                                    0.5 -
                                    (
                                        cRadial -
                                        v_radius
                                    ) /
                                    cPx,
                                    0.0,
                                    1.0
                                );

                            cPremul =
                                cSkin.rgb *
                                cSkinA +
                                cPremul *
                                (
                                    1.0 -
                                    cSkinA
                                );

                            cOutA =
                                cSkinA +
                                cOutA *
                                (
                                    1.0 -
                                    cSkinA
                                );
                        }

                        if (
                            cOutA <=
                            0.001
                        ) {
                            discard;
                        }

                        fragColor =
                            vec4(
                                cPremul /
                                cOutA,
                                cOutA
                            );

                        return;
                    }

                    vec2 unitPos =
                        v_localWorld /
                        max(
                            v_radius,
                            0.0001
                        );

                    float distSq =
                        dot(
                            unitPos,
                            unitPos
                        );

                    if (
                        distSq >
                        1.0
                    ) {
                        discard;
                    }

                    float edgeAlpha =
                        1.0 -
                        smoothstep(
                            0.95,
                            1.0,
                            distSq
                        );

                    float bodyAlpha =
                        clamp(
                            v_color.a,
                            0.0,
                            1.0
                        );

                    vec3 outRgb =
                        v_color.rgb;

                    float outAlpha =
                        bodyAlpha;

                    if (
                        v_skinLayer >=
                        0.0
                    ) {
                        vec2 skinUV =
                            unitPos *
                            0.5 +
                            0.5;

                        /* layers from 128 on: the second texture array (_lmSkinBankAdd) */
                        vec4 skinSample =
                            v_skinLayer >= 128.0 ?
                            texture(
                                u_skinArray2,
                                vec3(
                                    skinUV,
                                    v_skinLayer - 128.0
                                )
                            ) :
                            texture(
                                u_skinArray,
                                vec3(
                                    skinUV,
                                    v_skinLayer
                                )
                            );

                        float skinAlpha =
                            clamp(
                                skinSample.a *
                                v_skinAlpha,
                                0.0,
                                1.0
                            );

                        /*
                         * Skin over body.
                         */
                        outAlpha =
                            skinAlpha +
                            bodyAlpha *
                            (
                                1.0 -
                                skinAlpha
                            );

                        if (
                            outAlpha >
                            0.00001
                        ) {
                            vec3 outPremultiplied =
                                skinSample.rgb *
                                skinAlpha +
                                v_color.rgb *
                                bodyAlpha *
                                (
                                    1.0 -
                                    skinAlpha
                                );

                            outRgb =
                                outPremultiplied /
                                outAlpha;
                        }
                    }

                    fragColor =
                        vec4(
                            outRgb,
                            outAlpha *
                            edgeAlpha
                        );
                }`;

                var cellProgram =
                    createAndLinkProgram(
                        gl,
                        cellVsSource,
                        cellFsSource
                    );

                if (!cellProgram) {
                    throw new Error(
                        'Unified cell/virus WebGL program creation failed'
                    );
                }

                this.glCellProgram =
                    cellProgram;

                this.u_cell_viewCenter =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_viewCenter'
                    );

                this.u_cell_viewScale =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_viewScale'
                    );

                this.u_skinArray =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_skinArray'
                    );
                this.u_skinArray2 = gl.getUniformLocation(cellProgram, 'u_skinArray2');

                this.u_cell_virusExtraRadius =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_virusExtraRadius'
                    );

                this.u_cell_virusStrokeWidth =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_virusStrokeWidth'
                    );

                this.u_cell_virusSpikesEnabled =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_virusSpikesEnabled'
                    );

                this.u_cell_virusSpikesRatio =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_virusSpikesRatio'
                    );

                this.u_cell_virusSpikesSize =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_virusSpikesSize'
                    );

                this.u_cell_virusGlowEnabled =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_virusGlowEnabled'
                    );

                this.u_cell_virusGlowSize =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_virusGlowSize'
                    );

                this.u_cell_virusGlowColor =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_virusGlowColor'
                    );

                this.u_cell_glowPass =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_glowPass'
                    );

                this.u_cell_contour =
                    gl.getUniformLocation(
                        cellProgram,
                        'u_contour'
                    );

                // Cell VAO:
                // 10-float instance stride with independent body and skin alpha.
                this.glCellVAO =
                    gl.createVertexArray();

                gl.bindVertexArray(
                    this.glCellVAO
                );

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    quadVBO
                );

                var a_cell_unitPos =
                    gl.getAttribLocation(
                        cellProgram,
                        "a_unitPos"
                    );

                gl.enableVertexAttribArray(
                    a_cell_unitPos
                );

                gl.vertexAttribPointer(
                    a_cell_unitPos,
                    2,
                    gl.FLOAT,
                    false,
                    0,
                    0
                );

                /*
                 * Instance layout:
                 *
                 *  0 x
                 *  1 y
                 *  2 radius
                 *  3 red
                 *  4 green
                 *  5 blue
                 *  6 body alpha
                 *  7 skin layer
                 *  8 skin alpha
                 *  9 depth Z
                 */
                this.glCellInstanceVBO =
                    gl.createBuffer();

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    this.glCellInstanceVBO
                );

                this.glCellMaxInstances =
                    8192;

                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    this.glCellMaxInstances *
                    10 *
                    4,
                    gl.DYNAMIC_DRAW
                );

                var cellStride =
                    10 *
                    4;

                var a_cell_cellPos =
                    gl.getAttribLocation(
                        cellProgram,
                        "a_cellPos"
                    );

                gl.enableVertexAttribArray(
                    a_cell_cellPos
                );

                gl.vertexAttribPointer(
                    a_cell_cellPos,
                    2,
                    gl.FLOAT,
                    false,
                    cellStride,
                    0
                );

                gl.vertexAttribDivisor(
                    a_cell_cellPos,
                    1
                );

                var a_cell_radius =
                    gl.getAttribLocation(
                        cellProgram,
                        "a_radius"
                    );

                gl.enableVertexAttribArray(
                    a_cell_radius
                );

                gl.vertexAttribPointer(
                    a_cell_radius,
                    1,
                    gl.FLOAT,
                    false,
                    cellStride,
                    2 * 4
                );

                gl.vertexAttribDivisor(
                    a_cell_radius,
                    1
                );

                var a_cell_color =
                    gl.getAttribLocation(
                        cellProgram,
                        "a_color"
                    );

                gl.enableVertexAttribArray(
                    a_cell_color
                );

                gl.vertexAttribPointer(
                    a_cell_color,
                    4,
                    gl.FLOAT,
                    false,
                    cellStride,
                    3 * 4
                );

                gl.vertexAttribDivisor(
                    a_cell_color,
                    1
                );

                var a_cell_skinLayer =
                    gl.getAttribLocation(
                        cellProgram,
                        "a_skinLayer"
                    );

                gl.enableVertexAttribArray(
                    a_cell_skinLayer
                );

                gl.vertexAttribPointer(
                    a_cell_skinLayer,
                    1,
                    gl.FLOAT,
                    false,
                    cellStride,
                    7 * 4
                );

                gl.vertexAttribDivisor(
                    a_cell_skinLayer,
                    1
                );

                var a_cell_skinAlpha =
                    gl.getAttribLocation(
                        cellProgram,
                        "a_skinAlpha"
                    );

                gl.enableVertexAttribArray(
                    a_cell_skinAlpha
                );

                gl.vertexAttribPointer(
                    a_cell_skinAlpha,
                    1,
                    gl.FLOAT,
                    false,
                    cellStride,
                    8 * 4
                );

                gl.vertexAttribDivisor(
                    a_cell_skinAlpha,
                    1
                );

                var a_cell_z =
                    gl.getAttribLocation(
                        cellProgram,
                        "a_z"
                    );

                gl.enableVertexAttribArray(
                    a_cell_z
                );

                gl.vertexAttribPointer(
                    a_cell_z,
                    1,
                    gl.FLOAT,
                    false,
                    cellStride,
                    9 * 4
                );

                gl.vertexAttribDivisor(
                    a_cell_z,
                    1
                );

                gl.bindVertexArray(
                    null
                );

                this.glCellInstanceData =
                    new Float32Array(
                        this.glCellMaxInstances *
                        10
                    );

                // Skin TEXTURE_2D_ARRAY (512×512, 128 layers, ~128 MB VRAM)
                /* the second skin array is made again only when needed; never again once a
                 * context that had one was lost (it may have been the 128 MB too many) */
                if (this.glSkinArray2) this._lmSkinBankNo = true;
                this.glSkinArray2 = null;
                this._lmGlSkinArrayMake(gl);
                this.glSkinAlphaMode = new WeakMap();
                /* new skins go into their layer on the GPU (_lmSkinGpuPut) */
                this.initWebGLSkinPut(gl, createAndLinkProgram);

                /*
                 * Delta-style dynamic jelly polygons use the SAME raw WebGL2
                 * context and the SAME skin TEXTURE_2D_ARRAY as normal cells.
                 *
                 * Physics itself remains CPU-side:
                 *
                 *      updateNumPoints()
                 *      updateQuadtree()
                 *      movePoints()
                 *
                 * The renderer below only consumes the resulting cell.points[].
                 */
                this.initWebGLJellyRenderer(
                    gl,
                    createAndLinkProgram
                );

                // ===== WebGL2 Text Shader (textured quad with depth Z) =====
                var textVsSource = `#version 300 es
                in vec2 a_pos;      // [-1,1] unit quad
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                uniform vec2 u_worldPos;    // cell world position
                uniform vec2 u_quadSize;    // half-width, half-height in world units
                uniform float u_z;          // depth value
                uniform vec2 u_offset;      // vertical offset from cell center (world units)
                uniform float u_premul;     // 1: a mark (_lmGlMarkQuad)
                uniform vec2 u_res;         // canvas size in pixels
                out vec2 v_uv;
                void main() {
                    v_uv = a_pos * 0.5 + 0.5;
                    vec2 worldPos = u_worldPos + u_offset + a_pos * u_quadSize;
                    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;
                    if (u_premul > 0.5) {
                        /* a mark: edges on pixel borders, as Canvas2D draws an image */
                        vec2 snapped = floor((clipPos * 0.5 + 0.5) * u_res + 0.5) / u_res * 2.0 - 1.0;
                        v_uv += (snapped - clipPos) / (u_viewScale * u_quadSize * 2.0);
                        clipPos = snapped;
                    }
                    gl_Position = vec4(clipPos.x, -clipPos.y, u_z, 1.0);
                }`;

                var textFsSource = `#version 300 es
                precision highp float;
                in vec2 v_uv;
                uniform sampler2D u_textTex;
                uniform float u_alpha;
                uniform float u_premul;     // 1: premultiplied texels (marks, _lmGlMarkQuad)
                out vec4 fragColor;
                void main() {
                    fragColor = texture(u_textTex, v_uv);
                    if (fragColor.a < 0.01) discard;
                    if (u_premul > 0.5) fragColor.rgb /= fragColor.a;
                    fragColor.a *= u_alpha;
                }`;

                var textProgram = createAndLinkProgram(gl, textVsSource, textFsSource);
                if (textProgram) {
                    this.glTextProgram = textProgram;
                    this.u_text_viewCenter = gl.getUniformLocation(textProgram, 'u_viewCenter');
                    this.u_text_viewScale = gl.getUniformLocation(textProgram, 'u_viewScale');
                    this.u_text_worldPos = gl.getUniformLocation(textProgram, 'u_worldPos');
                    this.u_text_quadSize = gl.getUniformLocation(textProgram, 'u_quadSize');
                    this.u_text_z = gl.getUniformLocation(textProgram, 'u_z');
                    this.u_text_offset = gl.getUniformLocation(textProgram, 'u_offset');
                    this.u_text_tex = gl.getUniformLocation(textProgram, 'u_textTex');
                    this.u_text_alpha = gl.getUniformLocation(textProgram, 'u_alpha');
                    this.u_text_premul = gl.getUniformLocation(textProgram, 'u_premul');
                    this.u_text_res = gl.getUniformLocation(textProgram, 'u_res');

                    // Text VAO — reuse the unit quad VBO
                    this.glTextVAO = gl.createVertexArray();
                    gl.bindVertexArray(this.glTextVAO);
                    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
                    var a_text_pos = gl.getAttribLocation(textProgram, 'a_pos');
                    gl.enableVertexAttribArray(a_text_pos);
                    gl.vertexAttribPointer(a_text_pos, 2, gl.FLOAT, false, 0, 0);
                    gl.bindVertexArray(null);
                    /* the same quads from the label atlas, all labels in one instanced draw */
                    this.initWebGLTextAtlas(gl, createAndLinkProgram, quadVBO);
                }

                // Text texture cache: Map<cacheKey, {tex, w, h, lastUsed}>
                this.glTextCache = new Map();
                this.glTextCacheMaxSize = 500;
                /* bytes of glTextCache (lmTextCacheEvict) and the per-cell mass textures (_lmMassTexture) */
                this._lmTextBytes = 0;
                this._lmMassTex = null;
                this._lmMassBytes = 0;
                /* label atlas (_lmTextAtlasGet): made again for this context when first needed */
                this._lmTextAtlas = null;

                // Offscreen Canvas2D for text rendering → GL texture upload
                this._textCanvas = document.createElement('canvas');
                this._textCtx = this._textCanvas.getContext('2d');

                // ===== Multibox rings (drawWebGLMultiboxRings), with each cell's depth =====
                this.initWebGLMultiboxRings(gl, createAndLinkProgram, quadVBO);

                // ===== WebGL2 Solid Ring Shader (per-instance Canvas2D-equivalent stroke width) =====
                var solidRingVs = `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_cellPos;
                in float a_radius;
                in vec4 a_color;
                in float a_thickness;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                out vec4 v_color;
                out vec2 v_unitPos;
                out float v_thickness;
                void main() {
                    v_color = a_color;
                    v_unitPos = a_unitPos;
                    v_thickness = a_thickness;
                    vec2 worldPos = a_cellPos + a_unitPos * a_radius;
                    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);
                }`;

                var solidRingFs = `#version 300 es
                precision highp float;
                in vec4 v_color;
                in vec2 v_unitPos;
                in float v_thickness;
                out vec4 fragColor;
                void main() {
                    float dist = length(v_unitPos);
                    float aa = max(fwidth(dist), 0.0005);
                    float inner = max(0.0, 1.0 - v_thickness);

                    float outerAlpha =
                        1.0 -
                        smoothstep(
                            1.0 - aa,
                            1.0 + aa,
                            dist
                        );

                    float innerAlpha =
                        smoothstep(
                            inner - aa,
                            inner + aa,
                            dist
                        );

                    float ringAlpha =
                        outerAlpha *
                        innerAlpha;

                    if (ringAlpha < 0.001) {
                        discard;
                    }

                    fragColor =
                        vec4(
                            v_color.rgb,
                            v_color.a * ringAlpha
                        );
                }`;

                var solidRingProg =
                    createAndLinkProgram(
                        gl,
                        solidRingVs,
                        solidRingFs
                    );

                if (solidRingProg) {
                    this.glSolidRingProgram =
                        solidRingProg;

                    this.u_solidRing_viewCenter =
                        gl.getUniformLocation(
                            solidRingProg,
                            "u_viewCenter"
                        );

                    this.u_solidRing_viewScale =
                        gl.getUniformLocation(
                            solidRingProg,
                            "u_viewScale"
                        );

                    this.glSolidRingVAO =
                        gl.createVertexArray();

                    gl.bindVertexArray(
                        this.glSolidRingVAO
                    );

                    gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        quadVBO
                    );

                    var a_sr_unit =
                        gl.getAttribLocation(
                            solidRingProg,
                            "a_unitPos"
                        );

                    gl.enableVertexAttribArray(
                        a_sr_unit
                    );

                    gl.vertexAttribPointer(
                        a_sr_unit,
                        2,
                        gl.FLOAT,
                        false,
                        0,
                        0
                    );

                    this.glSolidRingInstanceVBO =
                        gl.createBuffer();

                    gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        this.glSolidRingInstanceVBO
                    );

                    gl.bufferData(
                        gl.ARRAY_BUFFER,
                        5000 * 8 * 4,
                        gl.DYNAMIC_DRAW
                    );

                    var srStride =
                        8 * 4;

                    var a_sr_pos =
                        gl.getAttribLocation(
                            solidRingProg,
                            "a_cellPos"
                        );

                    gl.enableVertexAttribArray(
                        a_sr_pos
                    );

                    gl.vertexAttribPointer(
                        a_sr_pos,
                        2,
                        gl.FLOAT,
                        false,
                        srStride,
                        0
                    );

                    gl.vertexAttribDivisor(
                        a_sr_pos,
                        1
                    );

                    var a_sr_r =
                        gl.getAttribLocation(
                            solidRingProg,
                            "a_radius"
                        );

                    gl.enableVertexAttribArray(
                        a_sr_r
                    );

                    gl.vertexAttribPointer(
                        a_sr_r,
                        1,
                        gl.FLOAT,
                        false,
                        srStride,
                        2 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_sr_r,
                        1
                    );

                    var a_sr_col =
                        gl.getAttribLocation(
                            solidRingProg,
                            "a_color"
                        );

                    gl.enableVertexAttribArray(
                        a_sr_col
                    );

                    gl.vertexAttribPointer(
                        a_sr_col,
                        4,
                        gl.FLOAT,
                        false,
                        srStride,
                        3 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_sr_col,
                        1
                    );

                    var a_sr_thickness =
                        gl.getAttribLocation(
                            solidRingProg,
                            "a_thickness"
                        );

                    gl.enableVertexAttribArray(
                        a_sr_thickness
                    );

                    gl.vertexAttribPointer(
                        a_sr_thickness,
                        1,
                        gl.FLOAT,
                        false,
                        srStride,
                        7 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_sr_thickness,
                        1
                    );

                    gl.bindVertexArray(null);

                    this.glSolidRingData =
                        new Float32Array(
                            5000 * 8
                        );
                }

                // ===== WebGL2 Dashed Ring Shader (for sdsplitRange) =====
                var dashedRingVs = `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_cellPos;
                in float a_radius;
                in vec4 a_color;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                out vec4 v_color;
                out vec2 v_unitPos;
                void main() {
                    v_color = a_color;
                    v_unitPos = a_unitPos;
                    vec2 worldPos = a_cellPos + a_unitPos * a_radius;
                    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);
                }`;
                var dashedRingFs = `#version 300 es
                precision highp float;
                in vec4 v_color;
                in vec2 v_unitPos;
                out vec4 fragColor;
                void main() {
                    float distSq = dot(v_unitPos, v_unitPos);
                    if (distSq > 1.0) discard;
                    float dist = sqrt(distSq);
                    // Ring band: 0.95 to 1.0 of radius (thinner to match Canvas2D)
                    float ringAlpha = smoothstep(0.94, 0.96, dist) * (1.0 - smoothstep(0.97, 1.0, dist));
                    if (ringAlpha < 0.01) discard;
                    // Dashed pattern: 20px dash, 30px gap → 40% on (dash=20, total=50)
                    float angle = atan(v_unitPos.y, v_unitPos.x) + 3.14159265;
                    float dashVal = fract(angle * 5.0 / 6.28318530718);
                    if (dashVal > 0.4) discard;
                    fragColor = vec4(v_color.rgb, v_color.a * ringAlpha);
                }`;
                var dashedRingProg = createAndLinkProgram(gl, dashedRingVs, dashedRingFs);
                if (dashedRingProg) {
                    this.glDashedRingProgram = dashedRingProg;
                    this.u_dashedRing_viewCenter = gl.getUniformLocation(dashedRingProg, 'u_viewCenter');
                    this.u_dashedRing_viewScale = gl.getUniformLocation(dashedRingProg, 'u_viewScale');

                    this.glDashedRingVAO = gl.createVertexArray();
                    gl.bindVertexArray(this.glDashedRingVAO);
                    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
                    var a_dr_unit = gl.getAttribLocation(dashedRingProg, 'a_unitPos');
                    gl.enableVertexAttribArray(a_dr_unit);
                    gl.vertexAttribPointer(a_dr_unit, 2, gl.FLOAT, false, 0, 0);

                    this.glDashedRingInstanceVBO = gl.createBuffer();
                    gl.bindBuffer(gl.ARRAY_BUFFER, this.glDashedRingInstanceVBO);
                    gl.bufferData(gl.ARRAY_BUFFER, 5000 * 7 * 4, gl.DYNAMIC_DRAW);
                    var drStride = 7 * 4;
                    var a_dr_pos = gl.getAttribLocation(dashedRingProg, 'a_cellPos');
                    gl.enableVertexAttribArray(a_dr_pos);
                    gl.vertexAttribPointer(a_dr_pos, 2, gl.FLOAT, false, drStride, 0);
                    gl.vertexAttribDivisor(a_dr_pos, 1);
                    var a_dr_r = gl.getAttribLocation(dashedRingProg, 'a_radius');
                    gl.enableVertexAttribArray(a_dr_r);
                    gl.vertexAttribPointer(a_dr_r, 1, gl.FLOAT, false, drStride, 2 * 4);
                    gl.vertexAttribDivisor(a_dr_r, 1);
                    var a_dr_col = gl.getAttribLocation(dashedRingProg, 'a_color');
                    gl.enableVertexAttribArray(a_dr_col);
                    gl.vertexAttribPointer(a_dr_col, 4, gl.FLOAT, false, drStride, 3 * 4);
                    gl.vertexAttribDivisor(a_dr_col, 1);
                    gl.bindVertexArray(null);
                    this.glDashedRingData = new Float32Array(5000 * 7);
                }

                // ===== WebGL2 Gradient Bubble Shader (for drawBCursorTracking; opponent bubbles are Canvas2D) =====
                var bubbleVs = `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_bubbleCenter;
                in float a_radius;
                in vec2 a_gradDir;
                in vec4 a_color;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                out vec4 v_color;
                out vec2 v_unitPos;
                out vec2 v_gradDir;
                void main() {
                    v_color = a_color;
                    v_unitPos = a_unitPos;
                    v_gradDir = a_gradDir;
                    vec2 worldPos = a_bubbleCenter + a_unitPos * a_radius;
                    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);
                }`;
                var bubbleFs = `#version 300 es
                precision highp float;
                in vec4 v_color;
                in vec2 v_unitPos;
                in vec2 v_gradDir;
                out vec4 fragColor;
                void main() {
                    float distSq = dot(v_unitPos, v_unitPos);
                    if (distSq > 1.0) discard;
                    float edgeAlpha = 1.0 - smoothstep(0.85, 1.0, distSq);
                    // Linear gradient: dot product with gradient direction
                    float gradT = dot(v_unitPos, v_gradDir) * 0.5 + 0.5;
                    float gradAlpha = gradT;
                    fragColor = vec4(v_color.rgb, v_color.a * edgeAlpha * gradAlpha);
                }`;
                var bubbleProg = createAndLinkProgram(gl, bubbleVs, bubbleFs);
                if (bubbleProg) {
                    this.glBubbleProgram = bubbleProg;
                    this.u_bubble_viewCenter = gl.getUniformLocation(bubbleProg, 'u_viewCenter');
                    this.u_bubble_viewScale = gl.getUniformLocation(bubbleProg, 'u_viewScale');

                    this.glBubbleVAO = gl.createVertexArray();
                    gl.bindVertexArray(this.glBubbleVAO);
                    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
                    var a_bb_unit = gl.getAttribLocation(bubbleProg, 'a_unitPos');
                    gl.enableVertexAttribArray(a_bb_unit);
                    gl.vertexAttribPointer(a_bb_unit, 2, gl.FLOAT, false, 0, 0);

                    // Instance data: [cx, cy, radius, gradDirX, gradDirY, r, g, b, a] = 9 floats
                    this.glBubbleInstanceVBO = gl.createBuffer();
                    gl.bindBuffer(gl.ARRAY_BUFFER, this.glBubbleInstanceVBO);
                    gl.bufferData(gl.ARRAY_BUFFER, 2000 * 9 * 4, gl.DYNAMIC_DRAW);
                    var bbStride = 9 * 4;
                    var a_bb_pos = gl.getAttribLocation(bubbleProg, 'a_bubbleCenter');
                    gl.enableVertexAttribArray(a_bb_pos);
                    gl.vertexAttribPointer(a_bb_pos, 2, gl.FLOAT, false, bbStride, 0);
                    gl.vertexAttribDivisor(a_bb_pos, 1);
                    var a_bb_r = gl.getAttribLocation(bubbleProg, 'a_radius');
                    gl.enableVertexAttribArray(a_bb_r);
                    gl.vertexAttribPointer(a_bb_r, 1, gl.FLOAT, false, bbStride, 2 * 4);
                    gl.vertexAttribDivisor(a_bb_r, 1);
                    var a_bb_gd = gl.getAttribLocation(bubbleProg, 'a_gradDir');
                    gl.enableVertexAttribArray(a_bb_gd);
                    gl.vertexAttribPointer(a_bb_gd, 2, gl.FLOAT, false, bbStride, 3 * 4);
                    gl.vertexAttribDivisor(a_bb_gd, 1);
                    var a_bb_col = gl.getAttribLocation(bubbleProg, 'a_color');
                    gl.enableVertexAttribArray(a_bb_col);
                    gl.vertexAttribPointer(a_bb_col, 4, gl.FLOAT, false, bbStride, 5 * 4);
                    gl.vertexAttribDivisor(a_bb_col, 1);
                    gl.bindVertexArray(null);
                    this.glBubbleData = new Float32Array(2000 * 9);
                }

                // ===== WebGL2 Line Shader (solid and Canvas2D-compatible dashed lines) =====
                var lineVs = `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_startPos;
                in vec2 a_endPos;
                in vec4 a_color;

                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                uniform float u_halfLineWidth;

                out vec4 v_color;
                out float v_lineDistance;
                out float v_across;

                void main() {
                    v_color = a_color;

                    vec2 dir =
                        a_endPos -
                        a_startPos;

                    float len =
                        length(dir);

                    vec2 fwd =
                        len > 0.001
                            ? dir / len
                            : vec2(1.0, 0.0);

                    vec2 right =
                        vec2(
                            -fwd.y,
                            fwd.x
                        );

                    float t =
                        a_unitPos.x *
                            0.5 +
                        0.5;

                    v_lineDistance =
                        t * len;

                    v_across =
                        a_unitPos.y;

                    vec2 worldPos =
                        mix(
                            a_startPos,
                            a_endPos,
                            t
                        ) +
                        right *
                            a_unitPos.y *
                            u_halfLineWidth;

                    vec2 clipPos =
                        (
                            worldPos -
                            u_viewCenter
                        ) *
                        u_viewScale;

                    gl_Position =
                        vec4(
                            clipPos.x,
                            -clipPos.y,
                            0.0,
                            1.0
                        );
                }`;

                var lineFs = `#version 300 es
                precision highp float;

                in vec4 v_color;
                in float v_lineDistance;
                in float v_across;

                uniform bool u_dashed;
                uniform float u_dashLength;
                uniform float u_gapLength;

                out vec4 fragColor;

                void main() {
                    if (u_dashed) {
                        float period =
                            max(
                                0.0001,
                                u_dashLength +
                                    u_gapLength
                            );

                        if (
                            mod(
                                v_lineDistance,
                                period
                            ) >
                            u_dashLength
                        ) {
                            discard;
                        }
                    }

                    float edge =
                        abs(v_across);

                    float aa =
                        max(
                            fwidth(edge),
                            0.0005
                        );

                    float alpha =
                        1.0 -
                        smoothstep(
                            1.0 - aa,
                            1.0 + aa,
                            edge
                        );

                    if (alpha < 0.001) {
                        discard;
                    }

                    fragColor =
                        vec4(
                            v_color.rgb,
                            v_color.a * alpha
                        );
                }`;

                var lineProg =
                    createAndLinkProgram(
                        gl,
                        lineVs,
                        lineFs
                    );

                if (lineProg) {
                    this.glLineProgram =
                        lineProg;

                    this.u_line_viewCenter =
                        gl.getUniformLocation(
                            lineProg,
                            "u_viewCenter"
                        );

                    this.u_line_viewScale =
                        gl.getUniformLocation(
                            lineProg,
                            "u_viewScale"
                        );

                    this.u_line_halfLineWidth =
                        gl.getUniformLocation(
                            lineProg,
                            "u_halfLineWidth"
                        );

                    this.u_line_dashed =
                        gl.getUniformLocation(
                            lineProg,
                            "u_dashed"
                        );

                    this.u_line_dashLength =
                        gl.getUniformLocation(
                            lineProg,
                            "u_dashLength"
                        );

                    this.u_line_gapLength =
                        gl.getUniformLocation(
                            lineProg,
                            "u_gapLength"
                        );

                    this.glLineVAO =
                        gl.createVertexArray();

                    gl.bindVertexArray(
                        this.glLineVAO
                    );

                    gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        quadVBO
                    );

                    var a_ln_unit =
                        gl.getAttribLocation(
                            lineProg,
                            "a_unitPos"
                        );

                    gl.enableVertexAttribArray(
                        a_ln_unit
                    );

                    gl.vertexAttribPointer(
                        a_ln_unit,
                        2,
                        gl.FLOAT,
                        false,
                        0,
                        0
                    );

                    this.glLineInstanceVBO =
                        gl.createBuffer();

                    gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        this.glLineInstanceVBO
                    );

                    gl.bufferData(
                        gl.ARRAY_BUFFER,
                        200 * 8 * 4,
                        gl.DYNAMIC_DRAW
                    );

                    var lnStride =
                        8 * 4;

                    var a_ln_start =
                        gl.getAttribLocation(
                            lineProg,
                            "a_startPos"
                        );

                    gl.enableVertexAttribArray(
                        a_ln_start
                    );

                    gl.vertexAttribPointer(
                        a_ln_start,
                        2,
                        gl.FLOAT,
                        false,
                        lnStride,
                        0
                    );

                    gl.vertexAttribDivisor(
                        a_ln_start,
                        1
                    );

                    var a_ln_end =
                        gl.getAttribLocation(
                            lineProg,
                            "a_endPos"
                        );

                    gl.enableVertexAttribArray(
                        a_ln_end
                    );

                    gl.vertexAttribPointer(
                        a_ln_end,
                        2,
                        gl.FLOAT,
                        false,
                        lnStride,
                        2 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_ln_end,
                        1
                    );

                    var a_ln_col =
                        gl.getAttribLocation(
                            lineProg,
                            "a_color"
                        );

                    gl.enableVertexAttribArray(
                        a_ln_col
                    );

                    gl.vertexAttribPointer(
                        a_ln_col,
                        4,
                        gl.FLOAT,
                        false,
                        lnStride,
                        4 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_ln_col,
                        1
                    );

                    gl.bindVertexArray(null);

                    this.glLineData =
                        new Float32Array(
                            200 * 8
                        );
                }

                // ===== WebGL2 Arc Ring Shader (merge-progress arcs) =====
                var arcRingVs = `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_cellPos;
                in float a_radius;
                in float a_thickness;
                in float a_startAngle;
                in float a_endAngle;
                in vec4 a_color;

                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;

                out vec2 v_unitPos;
                out float v_thickness;
                out float v_startAngle;
                out float v_endAngle;
                out vec4 v_color;

                void main() {
                    v_unitPos =
                        a_unitPos;

                    v_thickness =
                        a_thickness;

                    v_startAngle =
                        a_startAngle;

                    v_endAngle =
                        a_endAngle;

                    v_color =
                        a_color;

                    vec2 worldPos =
                        a_cellPos +
                        a_unitPos *
                            a_radius;

                    vec2 clipPos =
                        (
                            worldPos -
                            u_viewCenter
                        ) *
                        u_viewScale;

                    gl_Position =
                        vec4(
                            clipPos.x,
                            -clipPos.y,
                            0.0,
                            1.0
                        );
                }`;

                var arcRingFs = `#version 300 es
                precision highp float;

                in vec2 v_unitPos;
                in float v_thickness;
                in float v_startAngle;
                in float v_endAngle;
                in vec4 v_color;

                out vec4 fragColor;

                const float TWO_PI =
                    6.28318530717958647692;

                void main() {
                    float dist =
                        length(v_unitPos);

                    float aa =
                        max(
                            fwidth(dist),
                            0.0005
                        );

                    float inner =
                        max(
                            0.0,
                            1.0 -
                                v_thickness
                        );

                    float outerAlpha =
                        1.0 -
                        smoothstep(
                            1.0 - aa,
                            1.0 + aa,
                            dist
                        );

                    float innerAlpha =
                        smoothstep(
                            inner - aa,
                            inner + aa,
                            dist
                        );

                    float ringAlpha =
                        outerAlpha *
                        innerAlpha;

                    if (ringAlpha < 0.001) {
                        discard;
                    }

                    float angle =
                        mod(
                            atan(
                                v_unitPos.y,
                                v_unitPos.x
                            ) +
                                TWO_PI,
                            TWO_PI
                        );

                    float start =
                        mod(
                            v_startAngle +
                                TWO_PI,
                            TWO_PI
                        );

                    float span =
                        clamp(
                            v_endAngle -
                                v_startAngle,
                            0.0,
                            TWO_PI
                        );

                    float relativeAngle =
                        mod(
                            angle -
                                start +
                                TWO_PI,
                            TWO_PI
                        );

                    float angleAA =
                        max(
                            fwidth(
                                relativeAngle
                            ),
                            0.0005
                        );

                    float arcAlpha =
                        1.0 -
                        smoothstep(
                            span -
                                angleAA,
                            span +
                                angleAA,
                            relativeAngle
                        );

                    if (arcAlpha < 0.001) {
                        discard;
                    }

                    fragColor =
                        vec4(
                            v_color.rgb,
                            v_color.a *
                                ringAlpha *
                                arcAlpha
                        );
                }`;

                var arcRingProgram =
                    createAndLinkProgram(
                        gl,
                        arcRingVs,
                        arcRingFs
                    );

                if (arcRingProgram) {
                    this.glArcRingProgram =
                        arcRingProgram;

                    this.u_arcRing_viewCenter =
                        gl.getUniformLocation(
                            arcRingProgram,
                            "u_viewCenter"
                        );

                    this.u_arcRing_viewScale =
                        gl.getUniformLocation(
                            arcRingProgram,
                            "u_viewScale"
                        );

                    this.glArcRingVAO =
                        gl.createVertexArray();

                    gl.bindVertexArray(
                        this.glArcRingVAO
                    );

                    gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        quadVBO
                    );

                    var a_ar_unit =
                        gl.getAttribLocation(
                            arcRingProgram,
                            "a_unitPos"
                        );

                    gl.enableVertexAttribArray(
                        a_ar_unit
                    );

                    gl.vertexAttribPointer(
                        a_ar_unit,
                        2,
                        gl.FLOAT,
                        false,
                        0,
                        0
                    );

                    this.glArcRingInstanceVBO =
                        gl.createBuffer();

                    gl.bindBuffer(
                        gl.ARRAY_BUFFER,
                        this.glArcRingInstanceVBO
                    );

                    gl.bufferData(
                        gl.ARRAY_BUFFER,
                        128 * 10 * 4,
                        gl.DYNAMIC_DRAW
                    );

                    var arStride =
                        10 * 4;

                    var a_ar_pos =
                        gl.getAttribLocation(
                            arcRingProgram,
                            "a_cellPos"
                        );

                    gl.enableVertexAttribArray(
                        a_ar_pos
                    );

                    gl.vertexAttribPointer(
                        a_ar_pos,
                        2,
                        gl.FLOAT,
                        false,
                        arStride,
                        0
                    );

                    gl.vertexAttribDivisor(
                        a_ar_pos,
                        1
                    );

                    var a_ar_radius =
                        gl.getAttribLocation(
                            arcRingProgram,
                            "a_radius"
                        );

                    gl.enableVertexAttribArray(
                        a_ar_radius
                    );

                    gl.vertexAttribPointer(
                        a_ar_radius,
                        1,
                        gl.FLOAT,
                        false,
                        arStride,
                        2 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_ar_radius,
                        1
                    );

                    var a_ar_thickness =
                        gl.getAttribLocation(
                            arcRingProgram,
                            "a_thickness"
                        );

                    gl.enableVertexAttribArray(
                        a_ar_thickness
                    );

                    gl.vertexAttribPointer(
                        a_ar_thickness,
                        1,
                        gl.FLOAT,
                        false,
                        arStride,
                        3 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_ar_thickness,
                        1
                    );

                    var a_ar_start =
                        gl.getAttribLocation(
                            arcRingProgram,
                            "a_startAngle"
                        );

                    gl.enableVertexAttribArray(
                        a_ar_start
                    );

                    gl.vertexAttribPointer(
                        a_ar_start,
                        1,
                        gl.FLOAT,
                        false,
                        arStride,
                        4 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_ar_start,
                        1
                    );

                    var a_ar_end =
                        gl.getAttribLocation(
                            arcRingProgram,
                            "a_endAngle"
                        );

                    gl.enableVertexAttribArray(
                        a_ar_end
                    );

                    gl.vertexAttribPointer(
                        a_ar_end,
                        1,
                        gl.FLOAT,
                        false,
                        arStride,
                        5 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_ar_end,
                        1
                    );

                    var a_ar_color =
                        gl.getAttribLocation(
                            arcRingProgram,
                            "a_color"
                        );

                    gl.enableVertexAttribArray(
                        a_ar_color
                    );

                    gl.vertexAttribPointer(
                        a_ar_color,
                        4,
                        gl.FLOAT,
                        false,
                        arStride,
                        6 * 4
                    );

                    gl.vertexAttribDivisor(
                        a_ar_color,
                        1
                    );

                    gl.bindVertexArray(null);

                    this.glArcRingData =
                        new Float32Array(
                            128 * 10
                        );
                }

                gl.enable(gl.BLEND);
                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

                var self = this;
                /*
                 * Register once (initWebGL runs again on every context restore).
                 * Do not hide glCanvas here: nothing ever showed it again, so after
                 * a restore cells were drawn into a hidden canvas (empty world).
                 * gl = null (other lost handler) already routes drawing to Canvas2D.
                 */
                if (!this._glCooldownListenerAdded) {
                    this._glCooldownListenerAdded = true;
                    this.glCanvas.addEventListener('webglcontextlost', function (event) {
                        event.preventDefault();
                        self._webglDisabledUntil = Date.now() + 5000;
                        self._gpuSceneActive = false;
                    }, false);
                }
            } catch (e) {
                console.warn('[WebGL2 Instanced Renderer] Initialization failed, falling back to 2D Canvas:', e);
                this.gl = null;
                if (this.glCanvas && this.glCanvas.parentNode) {
                    this.glCanvas.parentNode.removeChild(this.glCanvas);
                    this.glCanvas = null;
                }
            }
        },

        /* own: asked for by the player's own (or a multibox unit's) cell, uploaded before other skins */
        uploadSkinTexture(sourceNode, keyNode, own) {
            /* no skin array while WebGL is off for a while (_lmGlSkinRelease) */
            if (!this.gl || !this.glSkinArray || !sourceNode) return -1;

            var node = keyNode || sourceNode;

            if (typeof sourceNode === 'string') {
                var url = sourceNode;
                var canvas = keyNode;
                if (!canvas) return -1;
                if (this.glSkinMap && this.glSkinMap[url] !== undefined) return this.glSkinMap[url];
                node = canvas;
            }

            if (!this.glSkinNodeMap) {
                this.glSkinNodeMap = new WeakMap();
            }

            var existingLayer = this.glSkinNodeMap.get(node);

            if (typeof existingLayer === 'number') {
                if (typeof sourceNode === 'string' && this.glSkinMap) {
                    this.glSkinMap[sourceNode] = existingLayer;
                    this._lmSkinLayerKey(existingLayer, sourceNode);
                }
                return existingLayer;
            }

            /* already being decoded for the GPU (see _lmQueueSkinUpload): body only until then */
            var pend = this._lmSkinPend;
            if (pend) {
                var pendJob = pend.nodes.get(node) || (typeof sourceNode === 'string' ? pend.keys[sourceNode] : null);
                if (pendJob) {
                    /* still wanted: a draw asked for it in this frame (_lmSkinPurge) */
                    pendJob.seen = this._glSkinFrame || 0;
                    if (own) pendJob.own = true;
                    if (typeof sourceNode === 'string' && !pend.keys[sourceNode]) {
                        pend.keys[sourceNode] = pendJob;
                        pendJob.keys.push(sourceNode);
                    }
                    return -1;
                }
            }

            /* every layer was drawn in this or the previous frame (over 256 skins on screen, or
             * over 128 without a second array, see _lmSkinLayerFree): this one stays body-only,
             * nothing is queued or decoded for it */
            var layer = this._lmSkinLayerFree();
            if (layer < 0) return -1;

            /* Decoded skin images and canvases go the async way: a canvas as texSubImage3D source
             * is read back from the GPU synchronously (15-65 ms main-thread stall per new skin).
             * Only a node without a size stays here (_lmQueueSkinUpload). */
            if (this._lmQueueSkinUpload(node, typeof sourceNode === 'string' ? sourceNode : null, own)) {
                return -1;
            }

            var gl = this.gl;
            var size = this.glSkinTexSize || 512;

            try {
                var srcCanvas = this._lmSkinSized(node, size);

                gl.bindTexture(gl.TEXTURE_2D_ARRAY, this._lmSkinArrayOf(layer));

                gl.texSubImage3D(
                    gl.TEXTURE_2D_ARRAY,
                    0,
                    0,
                    0,
                    layer % (this.glSkinMaxLayers || 128),
                    size,
                    size,
                    1,
                    gl.RGBA,
                    gl.UNSIGNED_BYTE,
                    srcCanvas
                );

                gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
                /* first: forgets the keys of the skin that had this layer before */
                this._lmSkinLayerStore(layer, node, typeof sourceNode === 'string' ? [sourceNode] : []);
                this.glSkinNodeMap.set(node, layer);
                if (typeof sourceNode === 'string' && this.glSkinMap) {
                    this.glSkinMap[sourceNode] = layer;
                }
                return layer;
            } catch (error) {
                /* a tainted scratch canvas would fail every later upload: start a fresh one */
                this._lmSkinScratch = null;
                try {
                    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
                } catch (unbindError) { }
                if (typeof sourceNode === 'string' && this.glSkinMap) {
                    this.glSkinMap[sourceNode] = -1;
                }

                return -1;
            }
        },
        /* node at size x size: itself, or drawn scaled onto one reused scratch canvas instead of a
         * new canvas per skin (stutter when many skins load at once). Cleared first (transparent
         * skins); callers drop it on any failure: a canvas tainted by a non-CORS image stays tainted. */
        _lmSkinSized(node, size) {
            if (!node.width || !node.height || (node.width === size && node.height === size)) return node;
            var tmp = this._lmSkinScratch || (this._lmSkinScratch = document.createElement('canvas'));
            if (tmp.width !== size || tmp.height !== size) {
                tmp.width = size;
                tmp.height = size;
            }
            var tmpCtx = tmp.getContext('2d');
            tmpCtx.clearRect(0, 0, size, size);
            tmpCtx.drawImage(node, 0, 0, size, size);
            return tmp;
        },

        /* Off-main-thread skin upload: createImageBitmap decodes and resizes the source image
         * in the background (from the skin's Blob when loadSkin kept it: decoding from an
         * image element still costs ~4 ms on the main thread), then the bitmap is cut to the same circle as cacheSkin into a
         * CPU-backed canvas, and _lmSkinGpuPut puts that into the layer (about 1 ms instead of 20-70 ms).
         * A canvas with no decodable image behind it is put into its layer the same way, from
         * the same frame job. Uploads run from requestAnimationFrame with a small time budget per
         * frame. The cell is drawn body-only (as while its skin loads) until its layer is ready.
         * At most _lmSkinBmpMax decodes run at once and at most _lmSkinQueueBytesMax of decoded
         * bitmaps wait for their layer (before, every new skin on screen started its decode at
         * once: 200 skins held about 200 MB of bitmaps); past either a skin is not queued in this
         * frame and its next draw asks again. Any other picture (an image createImageBitmap cannot
         * decode, or no createImageBitmap) is uploaded as before, texSubImage3D from the picture,
         * but from the same frame job instead of inside the draw (it waits for the GPU: 15-65 ms,
         * once for every such skin of a frame before; measured again with skinqueue.js: 3-10 ms
         * each, the first one into a new skin array 70-330 ms). A picture whose width reads 0
         * but that has a natural size is uploaded the same way (it was uploaded inside the draw).
         * Returns false when the node has no size at all (the synchronous upload is used then). */
        _lmSkinBmpMax: 8,
        _lmSkinQueueBytesMax: 32 * 1048576,
        _lmQueueSkinUpload(node, key, own) {
            if (!node) return false;
            var src = node._lmSrc || node;
            var bitmap = typeof createImageBitmap === 'function' && !node._lmBmpFail && typeof HTMLImageElement !== 'undefined' &&
                src instanceof HTMLImageElement && src.complete && src.naturalWidth > 0 && !src._failed;
            var canvas = !bitmap && typeof HTMLCanvasElement !== 'undefined' && node instanceof HTMLCanvasElement && node.width > 0 && node.height > 0;
            var sync = !bitmap && !canvas && (node.width > 0 && node.height > 0 || node.naturalWidth > 0 && node.naturalHeight > 0);
            if (!bitmap && !canvas && !sync) return false;
            var size = this.glSkinTexSize || 512;
            /* same intermediate size as before: the cacheSkin canvas (512 / graphics) */
            var w = node !== src && node.width > 0 ? node.width : size;
            var h = node !== src && node.height > 0 ? node.height : size;
            var bytes = bitmap ? w * h * 4 : 0;
            if (bitmap && ((this._lmSkinBmpN || 0) >= this._lmSkinBmpMax ||
                (this._lmSkinQBytes || 0) > 0 && this._lmSkinQBytes + bytes > this._lmSkinQueueBytesMax)) return true;
            var pend = this._lmSkinPend || (this._lmSkinPend = { nodes: new WeakMap(), keys: {} });
            /* seen: the last frame a draw asked for it (_lmSkinStale) */
            var job = { node: node, keys: key ? [key] : [], clip: !!node._lmCircle && node !== src, seen: this._glSkinFrame || 0, bytes: bytes, sync: sync, bmp: null, own: !!own };
            pend.nodes.set(node, job);
            if (key) pend.keys[key] = job;
            var self = this;
            if (!bitmap) {
                /* the canvas (or picture) itself is uploaded, as the synchronous upload used it */
                (this._lmSkinReady || (this._lmSkinReady = [])).push(job);
                this._lmScheduleSkinUploads();
                return true;
            }
            var opts = { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' };
            var r = node !== src && node._lmSrcRect;
            var make = function (from) {
                try {
                    return r ? createImageBitmap(from, r[0], r[1], r[2], r[3], opts) : createImageBitmap(from, opts);
                } catch (e) {
                    return Promise.reject(e);
                }
            };
            this._lmSkinBmpN = (this._lmSkinBmpN || 0) + 1;
            this._lmSkinQBytes = (this._lmSkinQBytes || 0) + bytes;
            var p = src._lmBlob ? make(src._lmBlob).catch(function () { return make(src); }) : make(src);
            p.then(function (bmp) {
                self._lmSkinBmpN--;
                /* no context, or no draw asked for it lately: closed now, not kept in the queue */
                if (!self.gl || self._lmSkinStale(job)) {
                    self._lmDropSkinJob(job);
                    try { bmp.close(); } catch (e) { }
                    return;
                }
                job.bmp = bmp;
                (self._lmSkinReady || (self._lmSkinReady = [])).push(job);
                self._lmScheduleSkinUploads();
            }, function () {
                self._lmSkinBmpN--;
                /* undecodable here: the next draw queues the upload from the picture */
                node._lmBmpFail = true;
                self._lmDropSkinJob(job);
            });
            return true;
        },
        _lmDropSkinJob(job) {
            if (job.bytes) {
                this._lmSkinQBytes -= job.bytes;
                job.bytes = 0;
            }
            var pend = this._lmSkinPend;
            if (!pend) return;
            if (pend.nodes.get(job.node) === job) pend.nodes.delete(job.node);
            for (var i = 0; i < job.keys.length; i++) {
                if (pend.keys[job.keys[i]] === job) delete pend.keys[job.keys[i]];
            }
        },
        /* no draw asked for this skin in the last 60 frames (off screen, a disconnect, dropped
         * from the skin cache): it would take a layer another skin may still need */
        _lmSkinStale(job) {
            return (this._glSkinFrame || 0) - job.seen > 60;
        },
        /* stale queued skins: bitmap closed at once, no layer taken; a draw that asks for one
         * again queues it again */
        _lmSkinPurge(q) {
            var k = 0;
            for (var i = 0; i < q.length; i++) {
                var job = q[i];
                if (!this._lmSkinStale(job)) {
                    q[k++] = job;
                    continue;
                }
                this._lmDropSkinJob(job);
                try { if (job.bmp) job.bmp.close(); } catch (e) { }
                job.bmp = null;
            }
            q.length = k;
        },
        /* 4 ms per frame, shared with the skin canvases (lmSkinJobsRun, lmSkinSlack): the next
         * upload starts only when it is expected to fit (running average of the last ones);
         * skins drawn in this or the previous frame first */
        _lmScheduleSkinUploads() {
            if (this._lmSkinRaf) return;
            var self = this;
            /* the frame callback and the upload callback are made once: no new functions in
             * every frame while uploads wait */
            var run = this._lmSkinUpRun || (this._lmSkinUpRun = function (job) {
                var bmp = job.bmp;
                job.bmp = null;
                self._lmUploadSkinJob(job, bmp);
            });
            var tick = this._lmSkinUpTick || (this._lmSkinUpTick = function (stamp) {
                self._lmSkinRaf = 0;
                var q = self._lmSkinReady || [];
                self._lmSkinPurge(q);
                var lane = self._lmSkinLane || (self._lmSkinLane = { starved: false });
                self._lmSkinJobMs = lmSkinJobsRun(q, 4, self._lmSkinJobMs || 0, lmClockMs, self._glSkinFrame || 0, 2, run, lmSkinSlack(), stamp, lane);
                if (q.length) self._lmScheduleSkinUploads();
            });
            this._lmSkinRaf = requestAnimationFrame(tick);
        },
        _lmUploadSkinJob(job, bmp) {
            this._lmDropSkinJob(job);
            var gl = this.gl;
            var node = job.node;
            var keys = job.keys;
            var i;
            try {
                if (!gl || gl.isContextLost() || !this.glSkinArray) return;
                if (!this.glSkinNodeMap) this.glSkinNodeMap = new WeakMap();
                var known = this.glSkinNodeMap.get(node);
                if (typeof known !== 'number') {
                    /* every layer was drawn in this or the previous frame: dropped, the next
                     * draw asks again */
                    var layer = this._lmSkinLayerFree();
                    if (layer < 0) return;
                    var size = this.glSkinTexSize || 512;
                    var cv;
                    if (bmp) {
                        /* cut on the CPU canvas as before: a GPU canvas draws the circle edge a little differently */
                        cv = this._lmSkinCpuScratch;
                        if (!cv) {
                            cv = this._lmSkinCpuScratch = document.createElement('canvas');
                            cv._lmCtx = cv.getContext('2d', { willReadFrequently: true });
                        }
                        if (cv.width !== size || cv.height !== size) {
                            cv.width = size;
                            cv.height = size;
                        }
                        var ctx = cv._lmCtx;
                        ctx.save();
                        ctx.clearRect(0, 0, size, size);
                        if (job.clip) {
                            ctx.beginPath();
                            ctx.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI, false);
                            ctx.clip();
                        }
                        ctx.drawImage(bmp, 0, 0, size, size);
                        ctx.restore();
                    }
                    try {
                        /* a canvas without an image: the canvas itself, at the layer size (as the synchronous upload) */
                        if (!bmp) cv = this._lmSkinSized(node, size);
                        /* job.sync: any other picture, uploaded from itself exactly as the synchronous path did */
                        if (job.sync || !this._lmSkinGpuPut(cv, layer, !!bmp)) {
                            gl.bindTexture(gl.TEXTURE_2D_ARRAY, this._lmSkinArrayOf(layer));
                            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer % (this.glSkinMaxLayers || 128), size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, cv);
                            gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
                        }
                    } catch (upErr) {
                        /* as the synchronous path: a tainted canvas stays tainted, start a fresh one */
                        this._lmSkinCpuScratch = null;
                        this._lmSkinGpuScratch = null;
                        this._lmSkinScratch = null;
                        try { gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } catch (unbindError) { }
                        if (this.glSkinMap) {
                            for (i = 0; i < keys.length; i++) this.glSkinMap[keys[i]] = -1;
                        }
                        return;
                    }
                    this._lmSkinLayerStore(layer, node, keys);
                    this.glSkinNodeMap.set(node, layer);
                    known = layer;
                }
                if (this.glSkinMap) {
                    for (i = 0; i < keys.length; i++) {
                        if (this.glSkinMap[keys[i]] === undefined) {
                            this.glSkinMap[keys[i]] = known;
                            this._lmSkinLayerKey(known, keys[i]);
                        }
                    }
                }
            } catch (err) {
                this._lmSkinCpuScratch = null;
            } finally {
                try { if (bmp) bmp.close(); } catch (closeErr) { }
            }
        },
        /*
         * Skin pictures go into their layer on the GPU. texSubImage3D (or texImage2D) from a canvas
         * kept in CPU memory waits until the GPU has done every frame queued before it: 20-70 ms
         * per new skin with Expanding Land's bots (developers/tests/bench.js --preset bots). From a
         * GPU canvas into a 2D texture the browser copies on the GPU. So the picture is copied 1:1
         * onto a GPU canvas (the same premultiplied pixels), into a scratch texture as stored
         * (premultiplied), and one draw into the layer turns that into colours with the browser's
         * own CPU conversion (lmSkinUnpremulLut): the same texels as the upload from the canvas
         * (developers/tests/glbatch.js). Units 2 and 3 hold the scratch and the table; nothing else
         * uses them. Without this program the caller uploads from the canvas as before.
         */
        /* the first skin texture array (512 x 512, 128 layers, ~128 MB) and its empty layer
         * bookkeeping: made by initWebGL, and again when WebGL is turned on after _lmGlSkinRelease */
        _lmGlSkinArrayMake(gl) {
            this.glSkinArray = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.glSkinArray);
            this.glSkinTexSize = 512;
            this.glSkinMaxLayers = 128;
            gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 512, 512, 128);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            /* which skin owns each layer and when it was last drawn (lmSkinLayerPick) */
            this._glSkinLayers = lmSkinLayersNew(this.glSkinMaxLayers);
        },
        /* both skin texture arrays freed (WebGL off for a while): the skins are uploaded again
         * once WebGL draws them (_lmGlSkinArrayMake on turning it on) */
        _lmGlSkinRelease() {
            var gl = this.gl;
            if (gl && !(gl.isContextLost && gl.isContextLost())) {
                if (this.glSkinArray2) gl.deleteTexture(this.glSkinArray2);
                if (this.glSkinArray) gl.deleteTexture(this.glSkinArray);
            }
            this.glSkinArray = null;
            this.glSkinArray2 = null;
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            this._glSkinLayers = null;
        },
        /* this._frameHours, the local hour: a Date only when the next local hour starts (or the
         * clock went back), not one every frame */
        _lmFrameHours(now) {
            if (!(now < this._frameHoursNext && now >= this._frameHoursAt)) {
                var d = new Date(now);
                this._frameHours = d.getHours();
                this._frameHoursAt = now;
                this._frameHoursNext = now + 3600000 - (d.getMinutes() * 60000 + d.getSeconds() * 1000 + d.getMilliseconds());
            }
            return this._frameHours;
        },
        /* Start of every frame. WebGL on: the GL canvas is cleared to transparent black (the
         * Canvas2D background and grid show through) with the frame blend. WebGL acceleration
         * turned off: the empty GL canvas is cleared once and hidden (not cleared and composited
         * every frame), and after 10 s off the skin texture arrays (128-256 MB) are freed; turned
         * on again, it shows and the skin array is made again. */
        _lmGlFrameStart(now) {
            var gl = this.gl;
            if (defaultmapsettings.webgl2Acceleration === false) {
                if (!this._lmGlHidden && this.glCanvas) {
                    if (gl) {
                        gl.clearColor(0, 0, 0, 0.0);
                        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
                    }
                    this.glCanvas.style.display = 'none';
                    this._lmGlHidden = true;
                    this._lmGlOffAt = now;
                }
                if (this.glSkinArray && this._lmGlHidden && now - this._lmGlOffAt > 10000) this._lmGlSkinRelease();
                return;
            }
            if (this._lmGlHidden) {
                this._lmGlHidden = false;
                if (this.glCanvas) this.glCanvas.style.display = '';
            }
            if (!gl) return;
            if (!this.glSkinArray && !(gl.isContextLost && gl.isContextLost())) this._lmGlSkinArrayMake(gl);
            gl.clearColor(0, 0, 0, 0.0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            /* Enable blending once for the entire frame so rings, food, and
             * other overlays drawn before the cell batch are alpha-correct. */
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        },
        initWebGLSkinPut(gl, createAndLinkProgram) {
            this._lmSkinPut = null;
            try {
                var vs = '#version 300 es\n' +
                    'void main() { gl_Position = vec4(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0, 0.0, 1.0); }';
                var fs = '#version 300 es\nprecision highp float;\nuniform highp sampler2D u_src;\nuniform highp sampler2D u_lut;\nout vec4 o;\n' +
                    'void main() {\n' +
                    '    ivec4 q = ivec4(texelFetch(u_src, ivec2(gl_FragCoord.xy), 0) * 255.0 + 0.5);\n' +
                    '    o = vec4(texelFetch(u_lut, ivec2(q.r, q.a), 0).r, texelFetch(u_lut, ivec2(q.g, q.a), 0).r,\n' +
                    '        texelFetch(u_lut, ivec2(q.b, q.a), 0).r, float(q.a) / 255.0);\n' +
                    '}';
                var prog = createAndLinkProgram(gl, vs, fs);
                if (!prog) return;
                var g = { prog: prog, vao: gl.createVertexArray(), fb: gl.createFramebuffer(), src: gl.createTexture(), lut: gl.createTexture() };
                gl.useProgram(prog);
                gl.uniform1i(gl.getUniformLocation(prog, 'u_src'), 2);
                gl.uniform1i(gl.getUniformLocation(prog, 'u_lut'), 3);
                gl.useProgram(null);
                gl.activeTexture(gl.TEXTURE3);
                gl.bindTexture(gl.TEXTURE_2D, g.lut);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, lmSkinUnpremulLut());
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                gl.activeTexture(gl.TEXTURE2);
                gl.bindTexture(gl.TEXTURE_2D, g.src);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                gl.activeTexture(gl.TEXTURE0);
                this._lmSkinPut = g;
            } catch (e) {
                console.warn('[LegendMod WebGL] GPU skin upload unavailable; skins are uploaded from their canvas:', e);
                try { gl.activeTexture(gl.TEXTURE0); } catch (e2) { }
                this._lmSkinPut = null;
            }
        },
        /* src (size x size) into the layer; copy: src is a CPU canvas (copied onto a GPU canvas
         * first). False when the program is missing or the layer cannot be drawn into (then the
         * caller uploads from the canvas). Throws as texImage2D does (tainted canvas). */
        _lmSkinGpuPut(src, layer, copy) {
            var g = this._lmSkinPut, gl = this.gl, size = this.glSkinTexSize || 512;
            if (!g || !gl || !this._lmSkinArrayOf(layer)) return false;
            if (copy) {
                var gc = this._lmSkinGpuScratch;
                if (!gc) {
                    gc = this._lmSkinGpuScratch = document.createElement('canvas');
                    gc._lmCtx = gc.getContext('2d');
                }
                if (gc.width !== size || gc.height !== size) {
                    gc.width = size;
                    gc.height = size;
                }
                gc._lmCtx.globalCompositeOperation = 'copy';
                gc._lmCtx.drawImage(src, 0, 0);
                src = gc;
            }
            /* these are kept on the JS side by the browser: no wait for the GPU */
            var unit = gl.getParameter(gl.ACTIVE_TEXTURE), pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
            gl.activeTexture(gl.TEXTURE3);
            gl.bindTexture(gl.TEXTURE_2D, g.lut);
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, g.src);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            try {
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
            } finally {
                gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
                gl.activeTexture(unit);
            }
            var prog = gl.getParameter(gl.CURRENT_PROGRAM), vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING), fb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
            var caps = [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.STENCIL_TEST, gl.DITHER], on = [], i, drawn = false;
            for (i = 0; i < caps.length; i++) {
                on.push(gl.isEnabled(caps[i]));
                if (on[i]) gl.disable(caps[i]);
            }
            try {
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, g.fb);
                var arr = this._lmSkinArrayOf(layer);
                gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, 0, layer % (this.glSkinMaxLayers || 128));
                /* WebGL reports no error by throwing: whether the layers can be drawn into is asked
                 * once per texture array (every layer has the same format), not per skin (the
                 * question waits for the GPU) */
                if (arr._lmPutOk === undefined) {
                    arr._lmPutOk = gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
                    if (!arr._lmPutOk) console.warn('[LegendMod WebGL] skin layers cannot be drawn into; skins are uploaded from their canvas');
                }
                if (arr._lmPutOk) {
                    gl.viewport(0, 0, size, size);
                    gl.useProgram(g.prog);
                    gl.bindVertexArray(g.vao);
                    gl.drawArrays(gl.TRIANGLES, 0, 3);
                    drawn = true;
                }
            } finally {
                /* the frame's state back, also when a call above threw */
                gl.bindVertexArray(vao);
                gl.useProgram(prog);
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb);
                /* the viewport the resize handler sets on this canvas (this context draws nothing
                 * with another one) */
                gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
                for (i = 0; i < caps.length; i++) if (on[i]) gl.enable(caps[i]);
            }
            return drawn;
        },

        /* Skin layer bookkeeping around lmSkinLayersNew / lmSkinLayerPick / lmSkinLayerTake.
         * Created again with the texture array in initWebGL (also after a context restore). */
        _lmSkinLayers() {
            return this._glSkinLayers || (this._glSkinLayers = lmSkinLayersNew((this.glSkinMaxLayers || 128) * (this.glSkinArray2 ? 2 : 1)));
        },
        /* the layer the next upload may write, or -1. Every layer drawn in this or the previous
         * frame (more than 128 skins on screen): a second texture array instead of leaving the
         * rest body-only; layers 128-255 are in it */
        _lmSkinLayerFree() {
            var st = this._lmSkinLayers(), layer = lmSkinLayerPick(st, this._glSkinFrame || 0);
            if (layer < 0 && st.max === (this.glSkinMaxLayers || 128) && this._lmSkinBankAdd()) {
                lmSkinLayersGrow(st, this.glSkinMaxLayers || 128);
                layer = lmSkinLayerPick(st, this._glSkinFrame || 0);
            }
            return layer;
        },
        /* the second skin texture array (as the first: 128 layers of 512 px, 128 MB), made the
         * first time more than 128 skins are drawn in two frames; until then nothing is held */
        _lmSkinBankAdd() {
            var gl = this.gl, n = this.glSkinMaxLayers || 128, size = this.glSkinTexSize || 512;
            /* the shaders take layers from 128 on from it */
            if (n !== 128 || !gl || !this.glSkinArray || this.glSkinArray2 || this._lmSkinBankNo || (gl.isContextLost && gl.isContextLost())) return false;
            try {
                var tex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
                gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, size, size, n);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
                this.glSkinArray2 = tex;
                return true;
            } catch (e) {
                this._lmSkinBankNo = true;
                return false;
            }
        },
        /* the texture array that holds skin layer l (layer l - 128 of the second one from 128 on) */
        _lmSkinArrayOf(l) {
            return l >= (this.glSkinMaxLayers || 128) && this.glSkinArray2 ? this.glSkinArray2 : this.glSkinArray;
        },
        /* both skin arrays for a cell or jelly draw: the first on unit 0, the second on unit 11
         * (no other program samples there; while there is none, the first again: a sampler needs
         * a texture array bound) */
        _lmSkinBind(gl) {
            gl.activeTexture(gl.TEXTURE11);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.glSkinArray2 || this.glSkinArray);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.glSkinArray);
        },
        /* a layer is drawn in this frame: it is not reused before the frame after next */
        _lmSkinLayerUsed(layer) {
            lmSkinLayerTouch(this._glSkinLayers, layer, this._glSkinFrame || 0);
        },
        /* The skin layer of the Dying Light virus picture (_lmDlVirus) for a virus of the cell
         * batch or the jelly batch, uploaded like a skin when it is not there yet, or -1 (not
         * loaded yet, or not uploadable: the virus is then drawn without it). The caller checks
         * glSkinArray afterwards, as after any skin upload. */
        _lmDlVirusLayer() {
            var key = _lmDlVirus, cache = application.customSkinsCache;
            if (!key || !cache) return -1;
            var layer = this.glSkinMap[key];
            if (layer === undefined) {
                var node = cache[key + '_cached'] || cache[key];
                if (node && !node._failed && (node.naturalWidth > 0 || node.width > 0)) layer = this.uploadSkinTexture(key, node, false);
            }
            if (!(layer >= 0)) return -1;
            application._lmTouchSkin(key);
            this._lmSkinLayerUsed(layer);
            return layer;
        },
        /* after an upload: the layer now holds node (looked up by keys); the skin that held it
         * before loses only its own mappings and is uploaded again when next drawn */
        _lmSkinLayerStore(layer, node, keys) {
            var owner = { node: typeof WeakRef === 'function' ? new WeakRef(node) : node, keys: keys.slice() };
            var old = lmSkinLayerTake(this._lmSkinLayers(), layer, owner, this._glSkinFrame || 0);
            if (!old) return;
            var map = this.glSkinMap;
            if (map) {
                for (var i = 0; i < old.keys.length; i++) {
                    if (map[old.keys[i]] === layer) delete map[old.keys[i]];
                }
            }
            var oldNode = typeof WeakRef === 'function' && old.node instanceof WeakRef ? old.node.deref() : old.node;
            if (oldNode && this.glSkinNodeMap && this.glSkinNodeMap.get(oldNode) === layer) this.glSkinNodeMap.delete(oldNode);
        },
        /* another key (e.g. the same canvas under a second URL) now maps to layer */
        _lmSkinLayerKey(layer, key) {
            var st = this._glSkinLayers;
            var owner = st && layer >= 0 ? st.owner[layer] : null;
            if (owner && owner.keys.indexOf(key) < 0) owner.keys.push(key);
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
        drawWebGLGridShader() {
            /*
             * ============================================================
             * DEDICATED WEBGL GRID DRAW
             * ============================================================
             *
             * IMPORTANT:
             *
             * this function uses:
             *
             *     this.gridGl
             *
             * NOT:
             *
             *     this.gl
             *
             * The grid therefore has a physically lower DOM layer than every
             * world object.
             */

            if (
                !this.gridGl ||
                !this.gridGlProgram ||
                !this.gridGlVAO
            ) {
                return false;
            }

            var gl =
                this.gridGl;

            var viewScale =
                Number(
                    this.scale
                );

            if (
                !Number.isFinite(
                    viewScale
                ) ||
                viewScale <= 0
            ) {
                return false;
            }

            var width =
                Number(
                    this.canvasWidth
                );

            var height =
                Number(
                    this.canvasHeight
                );

            if (
                !Number.isFinite(width) ||
                !Number.isFinite(height) ||
                width <= 0 ||
                height <= 0
            ) {
                return false;
            }

            /*
             * Dedicated grid layer is completely rebuilt each frame.
             */
            gl.clearColor(
                0,
                0,
                0,
                0
            );

            gl.clear(
                gl.COLOR_BUFFER_BIT
            );
            /* cleared this frame: drawFood may put the food here */
            this._lmGridGlClear = true;

            gl.disable(
                gl.DEPTH_TEST
            );

            gl.disable(
                gl.CULL_FACE
            );

            gl.enable(
                gl.BLEND
            );

            gl.blendFunc(
                gl.SRC_ALPHA,
                gl.ONE_MINUS_SRC_ALPHA
            );

            gl.useProgram(
                this.gridGlProgram
            );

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

            gl.uniform2f(
                this.grid_u_gridPhase,
                gridPhaseX,
                gridPhaseY
            );

            gl.uniform2f(
                this.grid_u_viewScale,
                2.0 *
                    viewScale /
                    width,
                2.0 *
                    viewScale /
                    height
            );

            gl.uniform1f(
                this.grid_u_gridSpacing,
                gridSpacing
            );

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

            gl.uniform4f(
                this.grid_u_mapBoundsRelative,
                mapMinX -
                    this.camX,
                mapMinY -
                    this.camY,
                mapMaxX -
                    this.camX,
                mapMaxY -
                    this.camY
            );

            /* Expanding Land: the map is a circle, do not draw grid in the corners */
            if (this.grid_u_mapCircle) {
                gl.uniform1f(
                    this.grid_u_mapCircle,
                    LM && LM.isLegendWorld ? 1.0 : 0.0
                );
            }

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

            gl.uniform4f(
                this.grid_u_gridColor,
                rgba[0],
                rgba[1],
                rgba[2],
                alpha
            );

            /*
             * gridScreenSpacing was already calculated by the WebGL LOD
             * selection above.
             */

            gl.uniform1f(
                this.grid_u_gridScreenSpacing,
                Math.max(
                    gridScreenSpacing,
                    0.0001
                )
            );

            gl.bindVertexArray(
                this.gridGlVAO
            );

            gl.drawArrays(
                gl.TRIANGLE_STRIP,
                0,
                4
            );

            gl.bindVertexArray(
                null
            );

            return true;
        },

        clearWebGLGrid() {
            /*
             * Required when user turns showGrid OFF.
             *
             * Since grid has its own persistent canvas, failing to clear it
             * would leave the previous frame visible.
             */

            if (!this.gridGl) {
                return;
            }

            this.gridGl.clearColor(
                0,
                0,
                0,
                0
            );

            this.gridGl.clear(
                this.gridGl.COLOR_BUFFER_BIT
            );
            this._lmGridGlClear = true;
        },


        /*
         * ================================================================
         * EXPANDING LAND — WEBGL MAP MATERIAL PIPELINE
         * ================================================================
         *
         * IMPORTANT:
         *
         * This renderer uses:
         *
         *      this.gridGl
         *      this.gridCanvas
         *
         * NOT:
         *
         *      this.gl
         *      this.glCanvas
         *
         *
         * DOM ORDER:
         *
         *      backgroundCanvas
         *      gridCanvas        <-- THIS PIPELINE
         *      canvas            <-- Canvas fallback cells
         *      glCanvas          <-- WebGL cells / skins / text
         *      overlayCanvas
         *
         *
         * Therefore:
         *
         *      deformed grid
         *      deformed sector lines
         *      deformed map border
         *      deformed food
         *      map debris / streaks
         *
         * can NEVER cover player cells merely because the cell renderer
         * switched between Canvas and WebGL.
         *
         *
         * This system is STRICTLY Expanding Land only.
         *
         * It does NOT:
         *
         *      touch cell.points[]
         *      touch jelly physics
         *      touch quadtree
         *      touch collision
         *      touch network coordinates
         *      alter authoritative map bounds
         *      alter camX/camY
         *
         * It only consumes getLegendWorldMapRenderPoint(), which is the
         * existing draw-only deformation field.
         * ================================================================
         */
    });
    window._lmCore_render_webgl_shaders = true;
})();
