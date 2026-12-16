// @ts-check
/* render-pixi-land-pack.js — WebGL terrain materials, sector labels, food & debris batching.
 */
(function () {
    var LM = window.legendmod =  ((window.legendmod || {}) as LmConnection);
    var drawRender = window.drawRender;
    window._lmMergeDescriptors(drawRender, {
        /* GLSL of the instanced food program: the PixiJS food meshes (render-pixi-world.js,
         * render-2d-pixi-ctx.js). sphere (#222 Legend 3D): the variant of the 3D Graphics setting, the
         * same source with a pellet lit as a small ball under the bodies' light (_lmGlsl3d; no turn:
         * food stands still). Radii at most 2.5 device pixels stay flat, 2.5..5 ease into full sphere
         * lighting (no LOD pop). Expanding Land gives the same device-pixel scale with a negative
         * u_px: its original deformed-food coverage/pad remain unchanged. Classic source unchanged. */
        _lmGlslFood(sphere?: boolean) {
            var S = sphere === true, add = function (s: string): string { return S ? s : ''; };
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
                    /* normal food (drawPixiFoodList): world units round the pellet for its edge, and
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
                    out vec4 fragColor;${S ? this._lmGlsl3d() : ''}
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
${add(`                        vec3 lm3dRgb = v_color.rgb;
                        float lm3dRadiusPx = abs(v_rpx);
                        if (lm3dRadiusPx > 2.5) {
                            float detail = smoothstep(2.5, 5.0, lm3dRadiusPx);
                            lm3dRgb = mix(v_color.rgb, lm3dShade(v_color.rgb, lm3dNormal(v_unitPosition)), detail);
                        }
`)}                        fragColor =
                            vec4(
                                ${S ? 'lm3dRgb' : 'v_color.rgb'},
                                v_color.a *
                                bodyAlpha
                            );
                    }`
            };
        },
        /* GLSL of the Expanding Land map material (triangles of deformed positions and colours,
         * _flushLegendWorldMapTriangleBatch): the PixiJS land meshes (render-pixi-world.js) */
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
        /* the PixiJS land meshes (render-pixi-world.js); false without them: Canvas2D draws the
         * Expanding Land map */
        ensureLegendWorldMapMaterialWebGL() {
            return this._lmPixi ? this._lmPixiLandReady() : false;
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
            rgba,
            relief?: 'rim' | 'debris'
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
            /* #252: relief stays inside this segment's original envelope. Grid, sector and glow
             * callers omit it. Tiny segments retain two triangles. No extra geometry per food. */
            if (relief && width * this.scale >= 3 && length * this.scale >= 1.5) {
                var shadeRGBA = this._elMapReliefRGBA || (this._elMapReliefRGBA = [0, 0, 0, 0]);
                shadeRGBA[3] = rgba[3];
                /* Matte diffuse mirror of the shared overhead light (lm3dShade, Agent 5).
                 * No terrain specular or white rim. Keep this direction in sync with shared GLSL. */
                var across = (-0.3815 * nx - 0.5220 * ny) / half;
                var along = (-0.3815 * dx - 0.5220 * dy) / length;
                var mx = (x1 + x2) * 0.5, my = (y1 + y2) * 0.5;
                var facets = relief === 'rim' ? 3 : 4;
                for (var face = 0; face < facets; face++) {
                    var facing = relief === 'rim' ? (face === 1 ? 1 : 0.6) : Math.SQRT1_2;
                    var nl = 0.7629 * facing;
                    if (relief === 'rim') nl += (face === 0 ? -0.8 : face === 2 ? 0.8 : 0) * across;
                    else nl += 0.5 * ((face === 0 || face === 3 ? -along : along) + (face < 2 ? across : -across));
                    var light = Math.sqrt(Math.min(1, 0.30 + 0.16 * facing + 0.62 * Math.max(0, Math.min(1, (nl + 0.3) / 1.3))));
                    shadeRGBA[0] = rgba[0] * light; shadeRGBA[1] = rgba[1] * light; shadeRGBA[2] = rgba[2] * light;
                    if (relief === 'rim') {
                        /* Two side bevels and a raised top, same width and endpoints. */
                        var lo = face === 0 ? -1 : face === 1 ? -0.5 : 0.5;
                        var hi = face === 0 ? -0.5 : face === 1 ? 0.5 : 1;
                        var hx = nx * hi, hy = ny * hi, lx = nx * lo, ly = ny * lo;
                        this._writeLegendWorldMapVertex(x1 + hx, y1 + hy, shadeRGBA);
                        this._writeLegendWorldMapVertex(x1 + lx, y1 + ly, shadeRGBA);
                        this._writeLegendWorldMapVertex(x2 + hx, y2 + hy, shadeRGBA);
                        this._writeLegendWorldMapVertex(x2 + hx, y2 + hy, shadeRGBA);
                        this._writeLegendWorldMapVertex(x1 + lx, y1 + ly, shadeRGBA);
                        this._writeLegendWorldMapVertex(x2 + lx, y2 + ly, shadeRGBA);
                    } else {
                        /* Four faces of a tapered moving shard, inside the old streak. Centre,
                         * tail, head, fade and velocity still belong to the deformation simulation. */
                        var next = (face + 1) & 3;
                        var fx = face === 0 ? x1 : face === 1 ? mx + nx : face === 2 ? x2 : mx - nx;
                        var fy = face === 0 ? y1 : face === 1 ? my + ny : face === 2 ? y2 : my - ny;
                        var tx = next === 0 ? x1 : next === 1 ? mx + nx : next === 2 ? x2 : mx - nx;
                        var ty = next === 0 ? y1 : next === 1 ? my + ny : next === 2 ? y2 : my - ny;
                        this._writeLegendWorldMapVertex(mx, my, shadeRGBA);
                        this._writeLegendWorldMapVertex(tx, ty, shadeRGBA);
                        this._writeLegendWorldMapVertex(fx, fy, shadeRGBA);
                    }
                }
                return;
            }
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
         * Draw the currently-written triangle stream (the PixiJS land meshes).
         */
        _flushLegendWorldMapTriangleBatch() {
            if (
                !this.ensureLegendWorldMapMaterialWebGL()
            ) {
                return false;
            }
            /* (true above: PixiJS draws the land) */
            return this._lmPixiLandFlush();
        },
        /*
         * ================================================================
         * DRAW DEFORMED GRID / SECTORS / BORDER
         * ================================================================
         */
        drawPixiLegendWorldMapMaterial() {
            /* (PixiJS: the material meshes go to the grid layer) */
            if (this._lmPixi) this._lmPixi['landTo'] = 0;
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
            /* Use only the admitted shared 3D generation, not merely the requested setting. */
            var rim3d = !!(this._lmPixi && this._lm3dFoodProg(this._lmPixi as unknown as LmPixiWorldState));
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
                materialKind?: string,
                relief?: 'rim'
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
                            segmentRGBA,
                            rim3d ? relief : undefined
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
            /* the deformation moves a line before it is drawn: the raw bounds also take the shared
             * deformation pad (_lmDeformCullPad, as the deformed food, drawCachedFood and the cell
             * passes), so a line it moves onto the screen is not culled (#276 A2-GFX-09 grid) */
            var viewMargin =
                300 /
                Math.max(
                    viewScale,
                    0.001
                ) +
                this._lmDeformCullPad();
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
                /* the glow size as the Canvas2D border reads it (_lmBorderGlowBlur); 0 is the plain
                 * border, as with the glow off (TH-R01, #276 A2-GFX-08) */
                var glowSize = defaultmapsettings.borderGlow ? this._lmBorderGlowBlur() : 0;
                if (
                    glowSize > 0
                ) {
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
                        'border',
                        'rim'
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
                        (defaultmapsettings.customBgSectorsSymbol ? String(defaultmapsettings.customBgSectorsSymbol) : '') ||
                        (String.fromCharCode(65 + row) + (column + 1));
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
         * Draw currently-populated food instances (the PixiJS Expanding Land food mesh).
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
            /* (true above: PixiJS draws the food) */
            return this._lmPixiElFood(instanceCount);
        },
        /*
         * ================================================================
         * EXPANDING LAND — DEFORMED GPU FOOD
         * ================================================================
         */
        drawPixiLegendWorldMapFood(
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
            /* #276 A2-GFX-09: the deformation moves a pellet before it is drawn, so its raw position
             * is culled with the shared deformation pad (_lmDeformCullPad, as drawCachedFood and the
             * cell passes) and the moved one with the screen box (dMinX..dMaxY) */
            var _fdPad = this._lmDeformCullPad();
            var dMinX = (this.camX || 0) - halfW, dMaxX = (this.camX || 0) + halfW;
            var dMinY = (this.camY || 0) - halfH, dMaxY = (this.camY || 0) + halfH;
            halfW += _fdPad;
            halfH += _fdPad;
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
                    food.invisible ||
                    food._lmFoodEaten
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
                if (point.x < dMinX || point.x > dMaxX || point.y < dMinY || point.y > dMaxY) continue;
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
         * Normal (undeformed) food on the PixiJS food mesh (drawPixiFood): the pellets,
         * radii, colours and colour order drawCachedFood draws (its cull box; rainbow batches in
         * the order their first pellet is met), with the canvas edge. LM.food is copied to typed
         * arrays only when it changes (_lmFoodBox.rev), the instances are made again only when that
         * copy changes or the cull box no longer holds them (LM.food: all its pellets in both boxes,
         * _lmFoodFill). false: nothing drawn, Canvas draws the list.
         */
        drawPixiFoodList(list) {
            return this._lmPixi ? this.drawPixiFood(list) : false;
        },
        /* The pellets of list as typed arrays (T, _lmFoodFlat; cached for LM.food until it changes),
         * for the cull box of this frame (this._lmFoodBoxV) and whether it is LM.food (this._lmFoodMain:
         * slot 0); null where Canvas draws the list. The caller checked the camera (scale > 0, finite
         * position). Shared by drawPixiFoodList and the PixiJS food mesh (drawPixiFood). */
        _lmFoodPrep(list) {
            var s = this.scale, cx = this.camX, cy = this.camY;
            var halfW = this.canvasWidth / s / 2 + 200, halfH = this.canvasHeight / s / 2 + 200;
            var x0 = cx - halfW, x1 = cx + halfW, y0 = cy - halfH, y1 = cy + halfH;
            var rev = typeof _lmFoodBox !== 'undefined' ? _lmFoodBox.rev : NaN;
            var foodRef = typeof _lmFood !== 'undefined' && _lmFood ? (_lmFood as LmFoodState & { drawRev?: number; rev?: number }) : null;
            var foodOn = !!(foodRef && foodRef.on);
            var foodGen = foodRef ? ((foodRef.drawRev !== undefined ? foodRef.drawRev : foodRef.rev) || 0) : 0;
            var main = list === LM.food && rev === rev, rb = !!defaultmapsettings.rainbowFood, fs = defaultSettings.foodSize, fc = defaultSettings.foodColor || "#FF0000";
            var T = main ? (this._lmFoodTm || (this._lmFoodTm = { ver: 0 })) : (this._lmFoodTo || (this._lmFoodTo = { ver: 0 }));
            var meta = this._lmFoodPrepMeta || (this._lmFoodPrepMeta = { prevList: undefined, foodOn: false, foodGen: -1, init: false });
            var fallbackInvalid = !meta.init || meta.prevList !== list || meta.foodOn !== foodOn || meta.foodGen !== foodGen;
            if (!main || fallbackInvalid || T.arr !== list || T.len !== list.length || T.rev !== rev || T.rb !== rb || T.fs !== fs || T.fc !== fc) {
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
            meta.init = true;
            meta.prevList = list;
            meta.foodOn = foodOn;
            meta.foodGen = foodGen;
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
            /* LM.food whose last instances held every pellet (S.n === T.n) and whose pellets all lie in
             * this box too (T.fullX0..fullY1, inclusive as the cull): the same instances, bit for bit */
            if (S.ver === T.ver && this._lmFoodMain && !T.visibleOnly && S.n === T.n &&
                x0 <= T.fullX0 && y0 <= T.fullY0 && x1 >= T.fullX1 && y1 >= T.fullY1) { S.x0 = x0; S.y0 = y0; S.x1 = x1; S.y1 = y1; return false; }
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
            var n = list.length, i, k = 0, g, f, x, y, r, col, rgb, mx0 = Infinity, my0 = Infinity, mx1 = -Infinity, my1 = -Infinity;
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
                if (!f || f.invisible || f._lmFoodEaten) continue;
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
                if (!box) { if (x < mx0) mx0 = x; if (x > mx1) mx1 = x; if (y < my0) my0 = y; if (y > my1) my1 = y; }
                k++;
            }
            T.n = k;
            /* LM.food: the extrema of its pellets (_lmFoodFill; none: +/-Infinity); a boxed list: NaN */
            T.fullX0 = box ? NaN : mx0; T.fullY0 = box ? NaN : my0; T.fullX1 = box ? NaN : mx1; T.fullY1 = box ? NaN : my1;
            /* a translucent colour (alpha < 1; the instances get alpha 1): Canvas2D fills each
             * colour's pellets as one path, so where two of them overlap the colour is laid once
             * (PixiJS: the colour's pellets under a filter of its alpha, _lmPixiFoodRuns) */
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
        /* GPU food goes on the PixiJS food layer, below the #canvas bridge: only where nothing
         * drawn on #canvas this frame before the food can lie under a pellet. false without PixiJS */
        _lmFoodGpuOk() {
            var s = this.scale;
            if (this._lmPixi) {
                if (!this._lmPixiActive() || !this._lmPixi.food || !(s > 0) || this._lmPixiCanvasActive()) return false;
                /* The PixiJS food layer lies in the Canvas2D order: over the layers of what is drawn
                 * before the food (the grid; the sectors, borders with their glow, virus ranges,
                 * waves and Battle Royale of the map layer; the helpers of the help layer:
                 * render-pixi-world.js, render-pixi-fx.js) and under the bridge of #canvas. So the
                 * only thing that can lie under a pellet and over the food layer is ink already on
                 * #canvas this frame (a Canvas2D fallback drawn there before the food): native food
                 * only while #canvas's own instrumented context (_lmPixiInk) proves there is none,
                 * else Canvas2D draws the food on #canvas over that ink. */
                var P = this._lmPixi;
                var ink =  ((P['inkCtx']) as { _lmPxInk?: boolean; _lmPxInkOwner?: unknown } | null | undefined);
                if (!ink || ink !== this.ctx || !ink._lmPxInk || ink._lmPxInkOwner !== P || P.ink !== 0) return false;
                return true;
            }
            return false;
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
        drawPixiLegendWorldMapDebris() {
            /* (PixiJS: the debris meshes go over the food) */
            if (this._lmPixi) this._lmPixi['landTo'] = 1;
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
            var debris3d = !!(this._lmPixi && this._lm3dFoodProg(this._lmPixi as unknown as LmPixiWorldState));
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
                    rgba,
                    debris3d ? 'debris' : undefined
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
    window._lmCore_render_pixi_land_pack = true;
})();
