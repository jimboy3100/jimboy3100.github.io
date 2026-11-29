/* render-webgl-shapes.js — WebGL borders, helper/multibox rings, dashed/line/rect batches.
 */
(function () {
    var LM = window.legendmod = window.legendmod || {};
    var drawRender = window.drawRender = window.legendmod2 = window.drawRender || {};
    var Settings = window.Settings;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(drawRender, {
        drawWebGLBorders(
            minX,
            minY,
            maxX,
            maxY,
            colorHex,
            lineWidth
        ) {
            if (
                !this.gl ||
                !this.glBorderProgram ||
                !this.glBorderVAO
            ) {
                return false;
            }

            var gl =
                this.gl;

            var viewScale =
                Number(this.scale);

            if (
                !Number.isFinite(viewScale) ||
                viewScale <= 0
            ) {
                viewScale = 1;
            }

            var borderRGBA =
                this.parseWebGLOverlayColor(
                    colorHex ||
                        '#FF0000',
                    '#FF0000'
                );

            var baseLineWidth =
                Number(
                    lineWidth
                );

            if (
                !Number.isFinite(
                    baseLineWidth
                ) ||
                baseLineWidth <= 0
            ) {
                baseLineWidth =
                    20;
            }

            /*
             * Preserve minimum visual width when extremely zoomed out.
             */
            var effectiveLineWidth =
                Math.max(
                    baseLineWidth,
                    3 /
                        Math.max(
                            viewScale,
                            0.001
                        )
                );

            var glowSize =
                defaultmapsettings.borderGlow
                    ? Number(
                        defaultSettings
                            .borderGlowSize
                    ) || 0
                    : 0;

            gl.disable(
                gl.DEPTH_TEST
            );

            gl.depthMask(
                false
            );

            gl.enable(
                gl.BLEND
            );

            gl.blendFuncSeparate(
                gl.SRC_ALPHA,
                gl.ONE_MINUS_SRC_ALPHA,
                gl.ONE,
                gl.ONE_MINUS_SRC_ALPHA
            );

            gl.useProgram(
                this.glBorderProgram
            );

            gl.uniform2f(
                this.u_border_viewCenter,
                this.camX,
                this.camY
            );

            gl.uniform2f(
                this.u_border_viewScale,
                2.0 *
                    viewScale /
                    this.canvasWidth,
                2.0 *
                    viewScale /
                    this.canvasHeight
            );

            /*
             * Keep border coordinates close to zero.
             * Important on huge private-server maps.
             */
            gl.uniform4f(
                this.u_borderRect,
                minX -
                    this.camX,
                minY -
                    this.camY,
                maxX -
                    this.camX,
                maxY -
                    this.camY
            );

            /*
             * Shader already converts full width -> half width.
             *
             * DO NOT send:
             *
             *     effectiveLineWidth * 0.5
             */
            gl.uniform1f(
                this.u_borderLineWidth,
                effectiveLineWidth
            );

            gl.uniform4f(
                this.u_borderColor,
                borderRGBA[0],
                borderRGBA[1],
                borderRGBA[2],
                borderRGBA[3]
            );

            gl.uniform1f(
                this.u_borderGlowSize,
                Math.max(
                    0,
                    glowSize
                )
            );

            gl.bindVertexArray(
                this.glBorderVAO
            );

            gl.drawArrays(
                gl.TRIANGLE_STRIP,
                0,
                4
            );

            gl.bindVertexArray(
                null
            );

            gl.depthMask(
                true
            );

            return true;
        },
        /* Filled circle batch with uniform color — used by ghost cells and similar
         * cases where Canvas2D uses ctx.fill() (not ctx.stroke()). */
        drawWebGLFilledBatch(players, colorHex, alphaVal) {
            if (!this.gl || !this.glProgram || !players || !players.length) return false;
            var gl = this.gl;
            var data = this.glInstanceData;
            var count = 0;
            var max = this.glMaxInstances;
            var viewScale = this.scale || 1;

            var minX, maxX, minY, maxY;
            /* the screen, with Full Map too (it culled by the map border: every cell and pellet of
             * the whole map went through the renderer every frame, all but the screen unseen) */
            var halfW = (this.canvasWidth / viewScale / 2) + 500;
            var halfH = (this.canvasHeight / viewScale / 2) + 500;
            minX = this.camX - halfW; maxX = this.camX + halfW;
            minY = this.camY - halfH; maxY = this.camY + halfH;

            /* a black setting stays black (parseInt || white drew it white), also rgb() and names */
            var cInt = this._lmGlColorInt(colorHex || '#ffffff');
            if (cInt < 0) cInt = 0xffffff;
            var rR = ((cInt >> 16) & 255) / 255;
            var rG = ((cInt >> 8) & 255) / 255;
            var rB = (cInt & 255) / 255;
            var rA = alphaVal || 0.75;

            for (var i = 0; i < players.length && count < max; i++) {
                var p = players[i];
                if (!p) continue;
                var x = p.x, y = p.y, r = p.size || 50;
                if (x + r < minX || x - r > maxX || y + r < minY || y - r > maxY) continue;

                /* EXPANDING LAND: deform filled-batch position (jelly ON = no-op) */
                var _fbPt = this.getLegendWorldAttachedRenderPoint(
                    x, y, this._elMapPointA
                );
                x = _fbPt.x;
                y = _fbPt.y;

                var idx = count * 7;
                data[idx] = x;
                data[idx + 1] = y;
                data[idx + 2] = r;
                data[idx + 3] = rR;
                data[idx + 4] = rG;
                data[idx + 5] = rB;
                data[idx + 6] = rA;
                count++;
            }

            if (count === 0) return true;

            gl.useProgram(this.glProgram);
            gl.uniform2f(this.u_viewCenter, this.camX, this.camY);
            gl.uniform2f(this.u_viewScale, 2.0 * viewScale / this.canvasWidth, 2.0 * viewScale / this.canvasHeight);

            gl.bindBuffer(gl.ARRAY_BUFFER, this.glInstanceVBO);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * 7));

            gl.bindVertexArray(this.glVAO);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            gl.bindVertexArray(null);

            return true;
        },
        ensureGridHelperRings() {
            /*
             * ============================================================
             * WEBGL-ONLY LOWER HELPER LAYER
             * ============================================================
             *
             * Opponent/split/double-split rings must NOT share this.gl
             * with the atomic cell pass.
             *
             * this.gl may be cleared when any cell/skin/video forces the
             * world to fall back to Canvas2D.
             *
             * gridGl belongs to a separate WebGL2 canvas physically BELOW
             * both:
             *
             *     Canvas2D world
             *     main WebGL world
             *
             * Therefore helper rings survive either rendering backend.
             */

            var gl =
                this.gridGl;

            if (
                !gl ||
                !this.gridGlVBO
            ) {
                return false;
            }

            /*
             * Context restoration creates a NEW WebGL context object.
             * Rebuild lazily when that happens.
             */
            if (
                this._gridHelperRingContext === gl &&
                this.gridGlSolidRingProgram &&
                this.gridGlSolidRingVAO &&
                this.gridGlSolidRingInstanceVBO &&
                this.gridGlDashedRingProgram &&
                this.gridGlDashedRingVAO &&
                this.gridGlDashedRingInstanceVBO
            ) {
                return true;
            }

            this._gridHelperRingContext =
                null;

            this.gridGlSolidRingProgram =
                null;

            this.gridGlSolidRingVAO =
                null;

            this.gridGlSolidRingInstanceVBO =
                null;

            this.gridGlDashedRingProgram =
                null;

            this.gridGlDashedRingVAO =
                null;

            this.gridGlDashedRingInstanceVBO =
                null;

            var self =
                this;

            function compile(
                type,
                source
            ) {
                var shader =
                    gl.createShader(
                        type
                    );

                gl.shaderSource(
                    shader,
                    source
                );

                gl.compileShader(
                    shader
                );

                if (
                    !gl.getShaderParameter(
                        shader,
                        gl.COMPILE_STATUS
                    )
                ) {
                    var error =
                        gl.getShaderInfoLog(
                            shader
                        );

                    gl.deleteShader(
                        shader
                    );

                    console.error(
                        '[LegendMod Helper Rings] Shader compile failed:',
                        error
                    );

                    return null;
                }

                return shader;
            }

            function link(
                vertexSource,
                fragmentSource
            ) {
                var vertexShader =
                    compile(
                        gl.VERTEX_SHADER,
                        vertexSource
                    );

                var fragmentShader =
                    compile(
                        gl.FRAGMENT_SHADER,
                        fragmentSource
                    );

                if (
                    !vertexShader ||
                    !fragmentShader
                ) {
                    if (vertexShader) {
                        gl.deleteShader(
                            vertexShader
                        );
                    }

                    if (fragmentShader) {
                        gl.deleteShader(
                            fragmentShader
                        );
                    }

                    return null;
                }

                var program =
                    gl.createProgram();

                gl.attachShader(
                    program,
                    vertexShader
                );

                gl.attachShader(
                    program,
                    fragmentShader
                );

                gl.linkProgram(
                    program
                );

                gl.deleteShader(
                    vertexShader
                );

                gl.deleteShader(
                    fragmentShader
                );

                if (
                    !gl.getProgramParameter(
                        program,
                        gl.LINK_STATUS
                    )
                ) {
                    console.error(
                        '[LegendMod Helper Rings] Program link failed:',
                        gl.getProgramInfoLog(
                            program
                        )
                    );

                    gl.deleteProgram(
                        program
                    );

                    return null;
                }

                return program;
            }

            /*
             * One instanced quad per ring.
             *
             * Instance layout:
             *
             * 0 x
             * 1 y
             * 2 outer radius
             * 3 red
             * 4 green
             * 5 blue
             * 6 alpha
             * 7 thickness / outer radius
             */
            var vertexSource = [
                '#version 300 es',
                'precision highp float;',
                '',
                'in vec2 a_unitPos;',
                'in vec2 a_cellPos;',
                'in float a_radius;',
                'in vec4 a_color;',
                'in float a_thickness;',
                '',
                'uniform vec2 u_viewCenter;',
                'uniform vec2 u_viewScale;',
                '',
                'out vec4 v_color;',
                'out vec2 v_unitPos;',
                'out float v_thickness;',
                'out float v_radius;',
                '',
                'void main() {',
                '    v_color = a_color;',
                '    v_unitPos = a_unitPos;',
                '    v_thickness = a_thickness;',
                '    v_radius = a_radius;',
                '    vec2 worldPos = a_cellPos + a_unitPos * a_radius;',
                '    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;',
                '    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);',
                '}'
            ].join('\n');

            var solidFragmentSource = [
                '#version 300 es',
                'precision highp float;',
                '',
                'in vec4 v_color;',
                'in vec2 v_unitPos;',
                'in float v_thickness;',
                'in float v_radius;',
                '',
                'out vec4 fragColor;',
                '',
                'void main() {',
                '    float dist = length(v_unitPos);',
                '    float aa = max(fwidth(dist), 0.0005);',
                '    float inner = max(0.0, 1.0 - v_thickness);',
                '    float outerAlpha = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, dist);',
                '    float innerAlpha = smoothstep(inner - aa, inner + aa, dist);',
                '    float ringAlpha = outerAlpha * innerAlpha;',
                '    if (ringAlpha < 0.001) discard;',
                '    fragColor = vec4(v_color.rgb, v_color.a * ringAlpha);',
                '}'
            ].join('\n');

            var dashedFragmentSource = [
                '#version 300 es',
                'precision highp float;',
                '',
                'in vec4 v_color;',
                'in vec2 v_unitPos;',
                'in float v_thickness;',
                'in float v_radius;',
                '',
                'out vec4 fragColor;',
                '',
                'const float TAU = 6.28318530717958647692;',
                '',
                'void main() {',
                '    float dist = length(v_unitPos);',
                '    float aa = max(fwidth(dist), 0.0005);',
                '    float inner = max(0.0, 1.0 - v_thickness);',
                '    float outerAlpha = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, dist);',
                '    float innerAlpha = smoothstep(inner - aa, inner + aa, dist);',
                '    float ringAlpha = outerAlpha * innerAlpha;',
                '    if (ringAlpha < 0.001) discard;',
                '    float angle = atan(v_unitPos.y, v_unitPos.x);',
                '    if (angle < 0.0) angle += TAU;',
                '    float centerRadius = max(v_radius * (1.0 - 0.5 * v_thickness), 0.0001);',
                '    float arcLength = angle * centerRadius;',
                '    if (mod(arcLength, 50.0) >= 20.0) discard;',
                '    fragColor = vec4(v_color.rgb, v_color.a * ringAlpha);',
                '}'
            ].join('\n');

            function createPipeline(
                fragmentSource
            ) {
                var program =
                    link(
                        vertexSource,
                        fragmentSource
                    );

                if (!program) {
                    return null;
                }

                var vao =
                    gl.createVertexArray();

                gl.bindVertexArray(
                    vao
                );

                /*
                 * Reuse gridGl's existing [-1,+1] quad.
                 */
                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    self.gridGlVBO
                );

                var unitPos =
                    gl.getAttribLocation(
                        program,
                        'a_unitPos'
                    );

                if (unitPos < 0) {
                    return null;
                }

                gl.enableVertexAttribArray(
                    unitPos
                );

                gl.vertexAttribPointer(
                    unitPos,
                    2,
                    gl.FLOAT,
                    false,
                    0,
                    0
                );

                var instanceVBO =
                    gl.createBuffer();

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    instanceVBO
                );

                gl.bufferData(
                    gl.ARRAY_BUFFER,
                    5000 *
                    8 *
                    4,
                    gl.DYNAMIC_DRAW
                );

                var stride =
                    8 *
                    4;

                var cellPos =
                    gl.getAttribLocation(
                        program,
                        'a_cellPos'
                    );

                var radius =
                    gl.getAttribLocation(
                        program,
                        'a_radius'
                    );

                var color =
                    gl.getAttribLocation(
                        program,
                        'a_color'
                    );

                var thickness =
                    gl.getAttribLocation(
                        program,
                        'a_thickness'
                    );

                if (
                    cellPos < 0 ||
                    radius < 0 ||
                    color < 0 ||
                    thickness < 0
                ) {
                    return null;
                }

                gl.enableVertexAttribArray(
                    cellPos
                );

                gl.vertexAttribPointer(
                    cellPos,
                    2,
                    gl.FLOAT,
                    false,
                    stride,
                    0
                );

                gl.vertexAttribDivisor(
                    cellPos,
                    1
                );

                gl.enableVertexAttribArray(
                    radius
                );

                gl.vertexAttribPointer(
                    radius,
                    1,
                    gl.FLOAT,
                    false,
                    stride,
                    2 * 4
                );

                gl.vertexAttribDivisor(
                    radius,
                    1
                );

                gl.enableVertexAttribArray(
                    color
                );

                gl.vertexAttribPointer(
                    color,
                    4,
                    gl.FLOAT,
                    false,
                    stride,
                    3 * 4
                );

                gl.vertexAttribDivisor(
                    color,
                    1
                );

                gl.enableVertexAttribArray(
                    thickness
                );

                gl.vertexAttribPointer(
                    thickness,
                    1,
                    gl.FLOAT,
                    false,
                    stride,
                    7 * 4
                );

                gl.vertexAttribDivisor(
                    thickness,
                    1
                );

                gl.bindVertexArray(
                    null
                );

                gl.bindBuffer(
                    gl.ARRAY_BUFFER,
                    null
                );

                return {
                    program:
                        program,

                    vao:
                        vao,

                    instanceVBO:
                        instanceVBO,

                    viewCenter:
                        gl.getUniformLocation(
                            program,
                            'u_viewCenter'
                        ),

                    viewScale:
                        gl.getUniformLocation(
                            program,
                            'u_viewScale'
                        )
                };
            }

            var solid =
                createPipeline(
                    solidFragmentSource
                );

            var dashed =
                createPipeline(
                    dashedFragmentSource
                );

            if (
                !solid ||
                !dashed
            ) {
                return false;
            }

            this.gridGlSolidRingProgram =
                solid.program;

            this.gridGlSolidRingVAO =
                solid.vao;

            this.gridGlSolidRingInstanceVBO =
                solid.instanceVBO;

            this.grid_u_solidRing_viewCenter =
                solid.viewCenter;

            this.grid_u_solidRing_viewScale =
                solid.viewScale;

            this.gridGlSolidRingData =
                new Float32Array(
                    5000 *
                    8
                );

            this.gridGlDashedRingProgram =
                dashed.program;

            this.gridGlDashedRingVAO =
                dashed.vao;

            this.gridGlDashedRingInstanceVBO =
                dashed.instanceVBO;

            this.grid_u_dashedRing_viewCenter =
                dashed.viewCenter;

            this.grid_u_dashedRing_viewScale =
                dashed.viewScale;

            this.gridGlDashedRingData =
                new Float32Array(
                    5000 *
                    8
                );

            this._gridHelperRingContext =
                gl;

            return true;
        },

        /*
         * Canvas2D fallback for the ring batches when gridGl (WebGL2) is not
         * available, so opponent rings and split ranges are not silently lost.
         * Same geometry: stroke centred on size * mult + offset.
         */
        _drawCanvasRingsFallback(
            players,
            scaleOffset,
            colorHex,
            alphaVal,
            sizeMultiplier,
            canvasLineWidth,
            dashed
        ) {
            var ctx = this.ctx;
            if (!ctx || !players || !players.length) return false;
            this._lmFoodUnder = true;
            var mult = Number(sizeMultiplier);
            if (!Number.isFinite(mult) || mult <= 0) mult = 1.0;
            var lw = Number(canvasLineWidth);
            if (!Number.isFinite(lw) || lw <= 0) lw = 4.0;
            var alpha = alphaVal == null ? 0.75 : Number(alphaVal);
            if (!Number.isFinite(alpha)) alpha = 0.75;
            var offset = Number(scaleOffset) || 0;
            ctx.save();
            try {
                ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
                ctx.strokeStyle = colorHex || '#ffffff';
                ctx.lineWidth = lw;
                if (dashed) ctx.setLineDash([15, 15]);
                ctx.beginPath();
                for (var i = 0; i < players.length; i++) {
                    var pl = players[i];
                    if (!pl) continue;
                    var px = Number(pl.x), py = Number(pl.y), ps = Number(pl.size);
                    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(ps) || ps <= 0) continue;
                    var r = ps * mult + offset;
                    if (!Number.isFinite(r) || r <= 0) continue;
                    var rp = this.getLegendWorldAttachedRenderPoint(px, py, this._elMapPointA);
                    ctx.moveTo(rp.x + r, rp.y);
                    ctx.arc(rp.x, rp.y, r, 0, Math.PI * 2, false);
                }
                ctx.stroke();
            } finally {
                ctx.restore();
            }
            return true;
        },
        /*
         * Multibox ring on Canvas2D (see lmMultiboxRing): a band ring.width wide
         * just inside the edge of a circle of this radius, in the current alpha.
         */
        strokeMultiboxRing(ctx, x, y, radius, ring) {
            if (!ctx || !ring || !(radius > 0) || !(ring.width > 0)) return;
            ctx.save();
            try {
                ctx.beginPath();
                ctx.arc(x, y, Math.max(0, radius - ring.width / 2), 0, 2 * Math.PI, false);
                ctx.lineWidth = ring.width;
                ctx.strokeStyle = ring.color;
                ctx.stroke();
            } finally {
                ctx.restore();
            }
        },

        /*
         * Multibox rings over cells drawn by WebGL: an instanced ring quad per
         * own cell at that cell's depth, so the ring covers its own body and
         * skin (LEQUAL, like the body's border) but not bigger cells in front.
         * Built by initWebGL(), so it is rebuilt after a context loss.
         *
         * Instance: x, y, radius, inner radius / radius, r, g, b, a, depth z.
         */
        initWebGLMultiboxRings(gl, createAndLinkProgram, quadVBO) {
            this.glMbRingProgram = null;
            this.glMbRingVAO = null;
            this.glMbRingInstanceVBO = null;
            var vs = `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_center;
                in float a_radius;
                in float a_inner;
                in vec4 a_color;
                in float a_z;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                out vec2 v_local;
                out float v_inner;
                out vec4 v_color;
                void main() {
                    v_local = a_unitPos;
                    v_inner = a_inner;
                    v_color = a_color;
                    vec2 worldPos = a_center + a_unitPos * a_radius;
                    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, a_z, 1.0);
                }`;
            var fs = `#version 300 es
                precision highp float;
                in vec2 v_local;
                in float v_inner;
                in vec4 v_color;
                out vec4 fragColor;
                void main() {
                    float d = length(v_local);
                    float aa = max(fwidth(d), 0.0005);
                    float outerA = 1.0 - smoothstep(1.0 - aa, 1.0, d);
                    float innerA = smoothstep(v_inner - aa, v_inner, d);
                    float a = outerA * innerA;
                    if (a < 0.001) discard;
                    fragColor = vec4(v_color.rgb, v_color.a * a);
                }`;
            var program = createAndLinkProgram(gl, vs, fs);
            if (!program) return;
            this.glMbRingMax = 256;
            this.glMbRingData = new Float32Array(this.glMbRingMax * 9);
            this.u_mbRing_viewCenter = gl.getUniformLocation(program, 'u_viewCenter');
            this.u_mbRing_viewScale = gl.getUniformLocation(program, 'u_viewScale');
            var vao = gl.createVertexArray();
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
            var aUnit = gl.getAttribLocation(program, 'a_unitPos');
            gl.enableVertexAttribArray(aUnit);
            gl.vertexAttribPointer(aUnit, 2, gl.FLOAT, false, 0, 0);
            var instanceVBO = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, instanceVBO);
            gl.bufferData(gl.ARRAY_BUFFER, this.glMbRingData.byteLength, gl.DYNAMIC_DRAW);
            var stride = 9 * 4;
            var attribs = [['a_center', 2, 0], ['a_radius', 1, 2], ['a_inner', 1, 3], ['a_color', 4, 4], ['a_z', 1, 8]];
            for (var i = 0; i < attribs.length; i++) {
                var loc = gl.getAttribLocation(program, attribs[i][0]);
                if (loc < 0) continue;
                gl.enableVertexAttribArray(loc);
                gl.vertexAttribPointer(loc, attribs[i][1], gl.FLOAT, false, stride, attribs[i][2] * 4);
                gl.vertexAttribDivisor(loc, 1);
            }
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
            this.glMbRingProgram = program;
            this.glMbRingVAO = vao;
            this.glMbRingInstanceVBO = instanceVBO;
        },

        /*
         * Fill glMbRingData for the own cells drawn by WebGL this frame
         * (_webglRendered, _webglZ). Returns the instance count. Separate from
         * the draw so it can be checked without a GL context.
         */
        buildWebGLMultiboxRingData(lists, data, max) {
            var count = 0;
            var scale = this.scale || 1;
            for (var l = 0; l < lists.length; l++) {
                var list = lists[l];
                if (!list) continue;
                for (var i = 0; i < list.length && count < max; i++) {
                    var cell = list[i];
                    if (!cell || !cell._webglRendered || cell.invisible === true) continue;
                    /* cell.draw strokes it on the overlay this frame, over its badge / effect */
                    if (this._lmLabelsOnFg(cell)) continue;
                    /* the text pass draws it over the cell's badge / effect (_lmGlRingOne) */
                    if (this._glSkinFrame > 0 && cell._lmFgOk === this._glSkinFrame) continue;
                    if (this._lmMbRingPut(cell, data, count * 9, scale)) count++;
                }
            }
            return count;
        },
        /* One ring instance (9 floats at o) of this WebGL cell; false when it has no ring */
        _lmMbRingPut(cell, data, o, scale) {
            var radius = cell.size;
            var ring = lmMultiboxRing(cell, radius, scale || this.scale || 1);
            if (!ring) return false;
            /* Expanding Land map deformation moves the body; same point as drawWebGLRingsBatch */
            var point = this.getLegendWorldAttachedRenderPoint(cell.x, cell.y, this._elMapPointA);
            /* parsed once per ring colour, not per cell per frame */
            var cache = this._lmMbRingRgba || (this._lmMbRingRgba = {});
            var rgba = cache[ring.color];
            if (!rgba) {
                if (Object.keys(cache).length > 16) cache = this._lmMbRingRgba = {};
                rgba = cache[ring.color] = this.parseWebGLOverlayColor(ring.color, LM_MB_RING_DEFAULT_COLORS[ring.player]);
            }
            data[o] = point.x;
            data[o + 1] = point.y;
            data[o + 2] = radius;
            data[o + 3] = Math.max(0, 1 - ring.width / radius);
            data[o + 4] = rgba[0];
            data[o + 5] = rgba[1];
            data[o + 6] = rgba[2];
            data[o + 7] = rgba[3];
            data[o + 8] = cell._webglZ || 0.5;
            return true;
        },

        drawWebGLMultiboxRings() {
            var gl = this.gl;
            if (!gl || !this.glMbRingProgram || !this.glMbRingVAO) return;
            var LM = window.legendmod;
            if (!LM || !LM.multiBoxPlayerExists) return;
            var lists = this._lmMbRingLists || (this._lmMbRingLists = [null, null]);
            lists[0] = LM.playerCells;
            lists[1] = LM.playerCellsMulti;
            var count = this.buildWebGLMultiboxRingData(lists, this.glMbRingData, this.glMbRingMax);
            if (!count) return;
            var scale = this.scale || 1;
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.depthMask(false);
            gl.enable(gl.BLEND);
            /* the main canvas is premultiplied: alpha blends (ONE, ONE_MINUS_SRC_ALPHA) as in the frame
             * blend, else this state leaks into the label pass and the background shows through */
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.useProgram(this.glMbRingProgram);
            gl.uniform2f(this.u_mbRing_viewCenter, this.camX, this.camY);
            gl.uniform2f(this.u_mbRing_viewScale, 2.0 * scale / this.canvasWidth, 2.0 * scale / this.canvasHeight);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.glMbRingInstanceVBO);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.glMbRingData.subarray(0, count * 9));
            gl.bindVertexArray(this.glMbRingVAO);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
            gl.depthMask(true);
        },

        /* The ring of drawRing (drawRings: the selected cell, 20 units wide inside its edge,
         * white at 0.75) as one instance of the multibox ring program into data: centre, outer
         * radius, inner radius / outer, colour, depth. The program fades an edge over the pixel
         * inside it, Canvas2D antialiasing over the pixel across it: both radii are half a pixel
         * (px: world units per canvas pixel) bigger, so the edges are where Canvas2D has them.
         * 0 when drawRing strokes nothing there (no positive arc radius). */
        buildWebGLSelectedRingData(cell, data, px) {
            var size = cell ? cell.size : 0;
            if (!(size > 10) || !Number.isFinite(size) || !Number.isFinite(cell.x) || !Number.isFinite(cell.y)) return 0;
            var h = px > 0 && Number.isFinite(px) ? 0.5 * px : 0;
            data[0] = cell.x;
            data[1] = cell.y;
            data[2] = size + h;
            data[3] = size > 20 ? (size - 20 + h) / (size + h) : 0;
            data[4] = 1;
            data[5] = 1;
            data[6] = 1;
            data[7] = 0.75;
            data[8] = 0;
            return 1;
        },
        /* The selected-cell ring in a WebGL frame whose overlay is taken (join entrance, death
         * cinematic: canUseWebGLScene _lmRingGl): drawn last in the GL scene, over every GL cell
         * and label as drawRings draws it after the cell pass. True when drawn (or nothing to
         * draw), so renderFrame does not draw it again (_lmRingGlDone). */
        drawWebGLSelectedRing() {
            var gl = this.gl, LM = window.legendmod;
            if (!gl || !this.glMbRingProgram || !this.glMbRingVAO || !this.glMbRingData || !LM || !LM.indexedCells) return false;
            var scale = this.scale || 1;
            var dpr = this.glCanvas && this.canvasWidth > 0 ? this.glCanvas.width / this.canvasWidth : 1;
            if (!this.buildWebGLSelectedRingData(LM.indexedCells[LM.selected], this.glMbRingData, 1 / (scale * dpr))) return true;
            gl.disable(gl.DEPTH_TEST);
            gl.depthMask(false);
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            gl.useProgram(this.glMbRingProgram);
            gl.uniform2f(this.u_mbRing_viewCenter, this.camX, this.camY);
            gl.uniform2f(this.u_mbRing_viewScale, 2.0 * scale / this.canvasWidth, 2.0 * scale / this.canvasHeight);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.glMbRingInstanceVBO);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.glMbRingData, 0, 9);
            gl.bindVertexArray(this.glMbRingVAO);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
            gl.depthMask(true);
            return true;
        },

        drawWebGLRingsBatch(
            players,
            scaleOffset,
            colorHex,
            alphaVal,
            sizeMultiplier,
            canvasLineWidth
        ) {
            /*
             * IMPORTANT:
             *
             * gridGl, NOT this.gl.
             */
            if (
                !this.ensureGridHelperRings()
            ) {
                return this._drawCanvasRingsFallback(
                    players, scaleOffset, colorHex, alphaVal,
                    sizeMultiplier, canvasLineWidth, false
                );
            }

            if (
                !players ||
                !players.length
            ) {
                return false;
            }

            var gl =
                this.gridGl;

            var data =
                this.gridGlSolidRingData;

            var count =
                0;

            var max =
                5000;

            var sizeMultiplierValue =
                sizeMultiplier == null
                    ? 1.0
                    : Number(
                        sizeMultiplier
                    );

            if (
                !Number.isFinite(
                    sizeMultiplierValue
                ) ||
                sizeMultiplierValue <= 0
            ) {
                sizeMultiplierValue =
                    1.0;
            }

            var lineWidth =
                canvasLineWidth == null
                    ? 4.0
                    : Number(
                        canvasLineWidth
                    );

            if (
                !Number.isFinite(
                    lineWidth
                ) ||
                lineWidth <= 0
            ) {
                lineWidth =
                    4.0;
            }

            var alpha =
                alphaVal == null
                    ? 0.75
                    : Number(
                        alphaVal
                    );

            if (
                !Number.isFinite(
                    alpha
                )
            ) {
                alpha =
                    0.75;
            }

            alpha =
                Math.max(
                    0,
                    Math.min(
                        1,
                        alpha
                    )
                );

            var color =
                this.parseWebGLOverlayColor(
                    colorHex,
                    '#ffffff'
                );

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

            var halfW =
                width /
                viewScale /
                2 +
                500;

            var halfH =
                height /
                viewScale /
                2 +
                500;

            var minX =
                this.camX -
                halfW;

            var maxX =
                this.camX +
                halfW;

            var minY =
                this.camY -
                halfH;

            var maxY =
                this.camY +
                halfH;

            for (
                var i = 0;
                i < players.length;
                i++
            ) {
                var player =
                    players[i];

                if (!player) {
                    continue;
                }

                var x =
                    Number(
                        player.x
                    );

                var y =
                    Number(
                        player.y
                    );

                var cellRadius =
                    Number(
                        player.size
                    );

                if (
                    !Number.isFinite(x) ||
                    !Number.isFinite(y) ||
                    !Number.isFinite(cellRadius) ||
                    cellRadius <= 0
                ) {
                    continue;
                }

                /* EXPANDING LAND — deform render center (jelly ON = no-op) */
                var ringRenderPoint =
                    this.getLegendWorldAttachedRenderPoint(
                        x, y, this._elMapPointA
                    );
                x = ringRenderPoint.x;
                y = ringRenderPoint.y;

                var pathRadius =
                    cellRadius *
                    sizeMultiplierValue +
                    (
                        Number(
                            scaleOffset
                        ) ||
                        0
                    );

                if (
                    !Number.isFinite(
                        pathRadius
                    ) ||
                    pathRadius <= 0
                ) {
                    continue;
                }

                /*
                 * Canvas strokes were centered on pathRadius.
                 */
                var outerRadius =
                    pathRadius +
                    lineWidth *
                    0.5;

                if (
                    x + outerRadius < minX ||
                    x - outerRadius > maxX ||
                    y + outerRadius < minY ||
                    y - outerRadius > maxY
                ) {
                    continue;
                }

                if (
                    count >= max
                ) {
                    return false;
                }

                var index =
                    count *
                    8;

                data[index] =
                    x;

                data[index + 1] =
                    y;

                data[index + 2] =
                    outerRadius;

                data[index + 3] =
                    color[0];

                data[index + 4] =
                    color[1];

                data[index + 5] =
                    color[2];

                data[index + 6] =
                    color[3] *
                    alpha;

                data[index + 7] =
                    Math.max(
                        0.0001,
                        Math.min(
                            0.95,
                            lineWidth /
                            outerRadius
                        )
                    );

                count++;
            }

            if (
                count === 0
            ) {
                return true;
            }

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
                this.gridGlSolidRingProgram
            );

            gl.uniform2f(
                this.grid_u_solidRing_viewCenter,
                this.camX,
                this.camY
            );

            gl.uniform2f(
                this.grid_u_solidRing_viewScale,
                2.0 *
                    viewScale /
                    width,
                2.0 *
                    viewScale /
                    height
            );

            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                this.gridGlSolidRingInstanceVBO
            );

            gl.bufferSubData(
                gl.ARRAY_BUFFER,
                0,
                data.subarray(
                    0,
                    count *
                    8
                )
            );

            gl.bindVertexArray(
                this.gridGlSolidRingVAO
            );

            gl.drawArraysInstanced(
                gl.TRIANGLE_STRIP,
                0,
                4,
                count
            );

            gl.bindVertexArray(
                null
            );

            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                null
            );

            return true;
        },

        drawWebGLDashedRingsBatch(
            players,
            scaleOffset,
            colorHex,
            alphaVal,
            sizeMultiplier,
            canvasLineWidth
        ) {
            if (
                !this.ensureGridHelperRings()
            ) {
                return this._drawCanvasRingsFallback(
                    players, scaleOffset, colorHex, alphaVal,
                    sizeMultiplier, canvasLineWidth, true
                );
            }

            if (
                !players ||
                !players.length
            ) {
                return false;
            }

            var gl =
                this.gridGl;

            var data =
                this.gridGlDashedRingData;

            var count =
                0;

            var max =
                5000;

            var sizeMultiplierValue =
                sizeMultiplier == null
                    ? 1.0
                    : Number(
                        sizeMultiplier
                    );

            if (
                !Number.isFinite(
                    sizeMultiplierValue
                ) ||
                sizeMultiplierValue <= 0
            ) {
                sizeMultiplierValue =
                    1.0;
            }

            /*
             * Old draw2Circles used lineWidth = 2 * width;
             * width was normally 4, therefore 8.
             */
            var lineWidth =
                canvasLineWidth == null
                    ? 8.0
                    : Number(
                        canvasLineWidth
                    );

            if (
                !Number.isFinite(
                    lineWidth
                ) ||
                lineWidth <= 0
            ) {
                lineWidth =
                    8.0;
            }

            var alpha =
                alphaVal == null
                    ? 0.75
                    : Number(
                        alphaVal
                    );

            if (
                !Number.isFinite(
                    alpha
                )
            ) {
                alpha =
                    0.75;
            }

            alpha =
                Math.max(
                    0,
                    Math.min(
                        1,
                        alpha
                    )
                );

            var color =
                this.parseWebGLOverlayColor(
                    colorHex,
                    '#ffffff'
                );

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

            var halfW =
                width /
                viewScale /
                2 +
                500;

            var halfH =
                height /
                viewScale /
                2 +
                500;

            var minX =
                this.camX -
                halfW;

            var maxX =
                this.camX +
                halfW;

            var minY =
                this.camY -
                halfH;

            var maxY =
                this.camY +
                halfH;

            for (
                var i = 0;
                i < players.length;
                i++
            ) {
                var player =
                    players[i];

                if (!player) {
                    continue;
                }

                var x =
                    Number(
                        player.x
                    );

                var y =
                    Number(
                        player.y
                    );

                var cellRadius =
                    Number(
                        player.size
                    );

                if (
                    !Number.isFinite(x) ||
                    !Number.isFinite(y) ||
                    !Number.isFinite(cellRadius) ||
                    cellRadius <= 0
                ) {
                    continue;
                }

                /* EXPANDING LAND — deform render center (jelly ON = no-op) */
                var dashedRenderPoint =
                    this.getLegendWorldAttachedRenderPoint(
                        x, y, this._elMapPointA
                    );
                x = dashedRenderPoint.x;
                y = dashedRenderPoint.y;

                var pathRadius =
                    cellRadius *
                    sizeMultiplierValue +
                    (
                        Number(
                            scaleOffset
                        ) ||
                        0
                    );

                if (
                    !Number.isFinite(
                        pathRadius
                    ) ||
                    pathRadius <= 0
                ) {
                    continue;
                }

                var outerRadius =
                    pathRadius +
                    lineWidth *
                    0.5;

                if (
                    x + outerRadius < minX ||
                    x - outerRadius > maxX ||
                    y + outerRadius < minY ||
                    y - outerRadius > maxY
                ) {
                    continue;
                }

                if (
                    count >= max
                ) {
                    return false;
                }

                var index =
                    count *
                    8;

                data[index] =
                    x;

                data[index + 1] =
                    y;

                data[index + 2] =
                    outerRadius;

                data[index + 3] =
                    color[0];

                data[index + 4] =
                    color[1];

                data[index + 5] =
                    color[2];

                data[index + 6] =
                    color[3] *
                    alpha;

                data[index + 7] =
                    Math.max(
                        0.0001,
                        Math.min(
                            0.95,
                            lineWidth /
                            outerRadius
                        )
                    );

                count++;
            }

            if (
                count === 0
            ) {
                return true;
            }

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
                this.gridGlDashedRingProgram
            );

            gl.uniform2f(
                this.grid_u_dashedRing_viewCenter,
                this.camX,
                this.camY
            );

            gl.uniform2f(
                this.grid_u_dashedRing_viewScale,
                2.0 *
                    viewScale /
                    width,
                2.0 *
                    viewScale /
                    height
            );

            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                this.gridGlDashedRingInstanceVBO
            );

            gl.bufferSubData(
                gl.ARRAY_BUFFER,
                0,
                data.subarray(
                    0,
                    count *
                    8
                )
            );

            gl.bindVertexArray(
                this.gridGlDashedRingVAO
            );

            gl.drawArraysInstanced(
                gl.TRIANGLE_STRIP,
                0,
                4,
                count
            );

            gl.bindVertexArray(
                null
            );

            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                null
            );

            return true;
        },
        /* WebGL2 gradient bubble batch for cursor tracking — direction is toward cursor, not stored targetX/Y */
        drawWebGLBubbleBatchCursor(players, cursorX, cursorY, colorHex, alphaVal) {
            if (!this.gl || !this.glBubbleProgram || !players || !players.length) return false;
            var gl = this.gl;
            var data = this.glBubbleData;
            var count = 0;
            var max = 2000;

            var viewScale = this.scale || 1;
            var halfW = (this.canvasWidth / viewScale / 2) + 500;
            var halfH = (this.canvasHeight / viewScale / 2) + 500;
            var minX = this.camX - halfW, maxX = this.camX + halfW;
            var minY = this.camY - halfH, maxY = this.camY + halfH;

            /* a black setting stays black (parseInt || white drew it white), also rgb() and names */
            var cInt = this._lmGlColorInt(colorHex || '#ffffff');
            if (cInt < 0) cInt = 0xffffff;
            var rR = ((cInt >> 16) & 255) / 255;
            var rG = ((cInt >> 8) & 255) / 255;
            var rB = (cInt & 255) / 255;
            var rA = alphaVal || 0.75;

            for (var i = 0; i < players.length && count < max; i++) {
                var t = players[i];
                if (!t) continue;
                var bubbleR = t.size / 3;
                var offset = t.size - bubbleR;
                // drawBCursorTracking uses atan2(dy, dx) + PI/2
                var dx = cursorX - t.x;
                var dy = cursorY - t.y;
                var rad = Math.atan2(dy, dx) + 1.5707963267948966;
                var sinR = Math.sin(rad), cosR = Math.cos(rad);
                // Bubble center: translate(t.x,t.y) then rotate(rad) then offset (0, -(size-r))
                // In world space: bx = t.x + sin(rad)*offset, by = t.y - cos(rad)*offset
                var bx = t.x + sinR * offset;
                var by = t.y - cosR * offset;
                if (bx + bubbleR < minX || bx - bubbleR > maxX || by + bubbleR < minY || by - bubbleR > maxY) continue;
                /* EXPANDING LAND — deform cursor-bubble center (jelly ON = no-op) */
                var bubblePtB = this.getLegendWorldAttachedRenderPoint(bx, by, this._elMapPointA);
                bx = bubblePtB.x;
                by = bubblePtB.y;
                var idx = count * 9;
                data[idx] = bx;
                data[idx + 1] = by;
                data[idx + 2] = bubbleR;
                data[idx + 3] = sinR;
                data[idx + 4] = -cosR;
                data[idx + 5] = rR;
                data[idx + 6] = rG;
                data[idx + 7] = rB;
                data[idx + 8] = rA;
                count++;
            }

            if (count === 0) return true;

            gl.useProgram(this.glBubbleProgram);
            gl.uniform2f(this.u_bubble_viewCenter, this.camX, this.camY);
            gl.uniform2f(this.u_bubble_viewScale, 2.0 * viewScale / this.canvasWidth, 2.0 * viewScale / this.canvasHeight);

            gl.bindBuffer(gl.ARRAY_BUFFER, this.glBubbleInstanceVBO);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * 9));

            gl.bindVertexArray(this.glBubbleVAO);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            gl.bindVertexArray(null);

            return true;
        },
        drawWebGLLineBatch(
            players,
            cursorX,
            cursorY,
            colorHex,
            alphaVal,
            lineWidth
        ) {
            if (
                !this.gl ||
                !this.glLineProgram ||
                !players ||
                !players.length
            ) {
                return false;
            }

            var gl =
                this.gl;

            var data =
                this.glLineData;

            var count = 0;
            var max = 200;

            var color =
                this.parseWebGLOverlayColor(
                    colorHex,
                    "#ffffff"
                );

            var alpha =
                alphaVal == null
                    ? 0.75
                    : Number(alphaVal);

            var width =
                lineWidth == null
                    ? 4
                    : Number(lineWidth);

            if (!isFinite(alpha)) {
                alpha = 0.75;
            }

            if (
                !isFinite(width) ||
                width <= 0
            ) {
                width = 4;
            }

            alpha =
                Math.max(
                    0,
                    Math.min(
                        1,
                        alpha
                    )
                );

            for (
                var i = 0;
                i < players.length;
                i++
            ) {
                var player =
                    players[i];

                if (!player) {
                    continue;
                }

                if (count >= max) {
                    return false;
                }

                /* EXPANDING LAND — deform both endpoints (jelly ON = no-op) */
                var lineStartPt =
                    this.getLegendWorldAttachedRenderPoint(
                        player.x, player.y, this._elMapPointA
                    );
                var lineEndPt =
                    this.getLegendWorldAttachedRenderPoint(
                        cursorX, cursorY, this._elMapPointB
                    );

                var index =
                    count * 8;

                data[index] =
                    lineStartPt.x;

                data[index + 1] =
                    lineStartPt.y;

                data[index + 2] =
                    lineEndPt.x;

                data[index + 3] =
                    lineEndPt.y;

                data[index + 4] =
                    color[0];

                data[index + 5] =
                    color[1];

                data[index + 6] =
                    color[2];

                data[index + 7] =
                    color[3] *
                    alpha;

                count++;
            }

            if (count === 0) {
                return true;
            }

            var viewScale =
                this.scale || 1;

            gl.useProgram(
                this.glLineProgram
            );

            gl.uniform2f(
                this.u_line_viewCenter,
                this.camX,
                this.camY
            );

            gl.uniform2f(
                this.u_line_viewScale,
                2 *
                viewScale /
                this.canvasWidth,
                2 *
                viewScale /
                this.canvasHeight
            );

            gl.uniform1f(
                this.u_line_halfLineWidth,
                width * 0.5
            );

            gl.uniform1i(
                this.u_line_dashed,
                0
            );

            gl.uniform1f(
                this.u_line_dashLength,
                1
            );

            gl.uniform1f(
                this.u_line_gapLength,
                0
            );

            gl.bindBuffer(
                gl.ARRAY_BUFFER,
                this.glLineInstanceVBO
            );

            gl.bufferSubData(
                gl.ARRAY_BUFFER,
                0,
                data,
                0,
                count * 8
            );

            gl.bindVertexArray(
                this.glLineVAO
            );

            gl.drawArraysInstanced(
                gl.TRIANGLE_STRIP,
                0,
                4,
                count
            );

            gl.bindVertexArray(null);

            return true;
        },
        drawWebGLBatch(cellsArray) {
            if (!this.gl || !this.glProgram || !cellsArray || !cellsArray.length) return false;
            var _tGL = performance.now();
            var gl = this.gl;
            var data = this.glInstanceData;
            var count = 0;
            var max = this.glMaxInstances;
            var viewScale = this.scale || 1;

            var minX, maxX, minY, maxY;
            /* the screen, with Full Map too (it culled by the map border: every cell and pellet of
             * the whole map went through the renderer every frame, all but the screen unseen) */
            var halfW = (this.canvasWidth / viewScale / 2) + 200;
            var halfH = (this.canvasHeight / viewScale / 2) + 200;
            minX = this.camX - halfW; maxX = this.camX + halfW;
            minY = this.camY - halfH; maxY = this.camY + halfH;

            if (window.legendWasmInstance && cellsArray.length > 50) {
                var wasmMem = window.legendWasmInstance.exports.memory.buffer;
                var coords = new Float32Array(wasmMem, 0, cellsArray.length * 3);
                for (var i = 0; i < cellsArray.length; i++) {
                    var cell = cellsArray[i];
                    if (!cell) continue;
                    coords[i * 3] = cell.x || 0;
                    coords[i * 3 + 1] = cell.y || 0;
                    coords[i * 3 + 2] = (cell.size || 10) + (typeof defaultSettings !== "undefined" && defaultSettings.foodSize ? defaultSettings.foodSize : 0);
                }
                var outPtr = cellsArray.length * 12;
                var visibleCount = window.legendWasmInstance.exports.wasm_cull_cells(0, cellsArray.length, minX, minY, maxX, maxY, outPtr);
                var visibleIndices = new Int32Array(wasmMem, outPtr, visibleCount);
                for (var v = 0; v < visibleCount && count < max; v++) {
                    var i = visibleIndices[v];
                    var cell = cellsArray[i];
                    if (cell.invisible) continue;
                    var colorHex = cell.color || (typeof defaultSettings !== "undefined" && defaultSettings.foodColor ? defaultSettings.foodColor : '#ff0000');
                    var idx = count * 7;
                    data[idx] = coords[i * 3];
                    data[idx + 1] = coords[i * 3 + 1];
                    data[idx + 2] = coords[i * 3 + 2];
                    var cInt = cell._colorInt;
                    if (cInt === undefined || cell._colorStr !== colorHex) {
                        cInt = lmColorInt(colorHex);
                        if (cInt < 0) cInt = 0xff0000;
                        cell._colorInt = cInt;
                        cell._colorStr = colorHex;
                    }
                    data[idx + 3] = ((cInt >> 16) & 255) / 255;
                    data[idx + 4] = ((cInt >> 8) & 255) / 255;
                    data[idx + 5] = (cInt & 255) / 255;
                    data[idx + 6] = cell.alpha || 1.0;
                    count++;
                }
            } else {
                for (var i = 0; i < cellsArray.length && count < max; i++) {
                    var cell = cellsArray[i];
                    if (!cell || cell.invisible) continue;
                    var x = cell.x, y = cell.y, r = (cell.size || 10) + (typeof defaultSettings !== "undefined" && defaultSettings.foodSize ? defaultSettings.foodSize : 0);
                    if (x + r < minX || x - r > maxX || y + r < minY || y - r > maxY) continue;

                    var colorHex = cell.color || (typeof defaultSettings !== "undefined" && defaultSettings.foodColor ? defaultSettings.foodColor : '#ff0000');
                    var idx = count * 7;
                    data[idx] = x;
                    data[idx + 1] = y;
                    data[idx + 2] = r;

                    var cInt = cell._colorInt;
                    if (cInt === undefined || cell._colorStr !== colorHex) {
                        cInt = lmColorInt(colorHex);
                        if (cInt < 0) cInt = 0xff0000;
                        cell._colorInt = cInt;
                        cell._colorStr = colorHex;
                    }
                    data[idx + 3] = ((cInt >> 16) & 255) / 255;
                    data[idx + 4] = ((cInt >> 8) & 255) / 255;
                    data[idx + 5] = (cInt & 255) / 255;
                    data[idx + 6] = cell.alpha || 1.0;
                    count++;
                }
            }

            if (count === 0) return true;


            gl.useProgram(this.glProgram);
            gl.uniform2f(this.u_viewCenter, this.camX, this.camY);
            gl.uniform2f(this.u_viewScale, 2.0 * viewScale / this.canvasWidth, 2.0 * viewScale / this.canvasHeight);

            gl.bindBuffer(gl.ARRAY_BUFFER, this.glInstanceVBO);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * 7));

            gl.bindVertexArray(this.glVAO);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
            gl.bindVertexArray(null);

            return true;
        },
        /* ===== WebGL Text-as-Texture Rendering =====
         * Renders nick/mass/chat text to an offscreen Canvas2D, uploads as GL texture,
         * then draws as a textured quad on the GL canvas with correct depth Z. */
        getOrCreateTextTexture(text, font, fillStyle, strokeStyle, strokeWidth, memo) {
            if (!this.gl || !this.glTextProgram) return null;
            /* memo (an object kept by the caller, e.g. per cell) holds the last key: the key is
             * built only when one of its parts changed, not on every frame */
            var cacheKey;
            if (memo && memo.text === text && memo.font === font && memo.fill === fillStyle && memo.stroke === strokeStyle && memo.sw === strokeWidth) {
                cacheKey = memo.key;
            } else {
                cacheKey = text + '|' + font + '|' + fillStyle + '|' + (strokeStyle || '') + '|' + (strokeWidth || 0);
                if (memo) {
                    memo.text = text;
                    memo.font = font;
                    memo.fill = fillStyle;
                    memo.stroke = strokeStyle;
                    memo.sw = strokeWidth;
                    memo.key = cacheKey;
                }
            }
            return this._lmTextCached(cacheKey, null, text, font, fillStyle, strokeStyle, strokeWidth);
        },
        /* nick font strings by pixel size, made once per size while weight and family stay */
        _lmNickFont(weight, px, family) {
            var m = this._lmNickFonts;
            if (!m || this._lmNickFontW !== weight || this._lmNickFontF !== family) {
                m = this._lmNickFonts = new Map();
                this._lmNickFontW = weight;
                this._lmNickFontF = family;
            }
            var f = m.get(px);
            if (f === undefined) {
                f = weight + ' ' + px + 'px ' + family;
                m.set(px, f);
            }
            return f;
        },
        /* The text cache entry of cacheKey; on a miss made from src (an image or canvas of a
         * mark, _lmRasterImage) or else from the text (_lmRasterText). */
        _lmTextCached(cacheKey, src, text, font, fillStyle, strokeStyle, strokeWidth) {
            var cached = this.glTextCache.get(cacheKey);
            var now = Date.now();
            var frame = this._lmTextFrame || 0;
            if (cached) {
                cached.lastUsed = now;
                /* textures drawn per frame: below the cache size, some can be trimmed */
                if (cached.frame !== frame) this._lmTextTouched = (this._lmTextTouched || 0) + 1;
                cached.frame = frame;
                /* Map keeps insertion order: re-insert on hit so the first
                 * key is always the least recently used (O(1) eviction). */
                this.glTextCache.delete(cacheKey);
                this.glTextCache.set(cacheKey, cached);
                if (cached.tex) this._lmTextAdopt(cached);
                return cached;
            }

            var size = src ? this._lmRasterImage(src) : this._lmRasterText(text, font, fillStyle, strokeStyle, strokeWidth);
            if (!size) return null;
            var w = size[0], h = size[1];

            var gl = this.gl;
            /* in the label atlas, or its own texture (_lmTextStore); an image of a mark with
             * premultiplied texels (filtered as Canvas2D draws it scaled) */
            var entry = { tex: null, slot: null, w: 0, h: 0, lastUsed: now, bytes: w * h * 4, frame: frame, premul: !!src };
            this._lmUpPremul = !!src;
            try {
                this._lmTextStore(entry, w, h);
            } finally {
                this._lmUpPremul = false;
            }
            entry.w = w;
            entry.h = h;
            this._lmTextTouched = (this._lmTextTouched || 0) + 1;
            this.glTextCache.set(cacheKey, entry);
            this._lmTextBytes = (this._lmTextBytes || 0) + entry.bytes;

            /* Evict the least recently used entries until the cache is back within its count
             * and byte limits (lmTextCacheEvict), keeping those drawn in this or the last frame */
            var budget = this._lmTextBudget || (this._lmTextBudget = lmTextTexBudget(window.navigator && Number(window.navigator.deviceMemory)));
            var drop = lmTextCacheEvict(this.glTextCache, this._lmTextBytes, this.glTextCacheMaxSize, budget, this._lmTextFrame ? frame - 1 : Infinity);
            for (var i = 0; i < drop.length; i++) {
                var old = this.glTextCache.get(drop[i]);
                if (!old || drop[i] === cacheKey) continue;
                this._lmTextRelease(old);
                this._lmTextBytes -= old.bytes || 0;
                this.glTextCache.delete(drop[i]);
            }
            return entry;
        },
        /*
         * ===== Label atlas (nick and mass textures in one texture array) =====
         * Pages of 2048 x 1024 (every text raster fits: _lmRasterText clamps to 2048 x 512), at most
         * twice the text + mass byte budgets in pages; a label that finds no room keeps its own
         * texture and is drawn on its own, in its place in the order (drawWebGLTextQuad).
         */
    });
    window._lmCore_render_webgl_shapes = true;
})();
