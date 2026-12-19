// @ts-check
/* render-pixi-glsl.js — the GLSL of the PixiJS meshes and filters (_lmGlsl*), as vs / fs pairs.
 */
(function () {
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {

        /* GLSL of the soft disc (PixiJS only: no WebGL program draws these, Canvas2D
         * does): a disc with the canvas edge of the food program, a Canvas2D shadow of the same
         * colour under it (shadowBlur in device pixels: a Gaussian of sigma blur / 2) and a linear
         * gradient of its alpha (factor mix(a0, a1, clamp(dot(offset, g.xy) + g.z))). A blur of
         * -1 - b: the shadow alone (blur b, 0: the hard disc), the cell shadows of the ordered mode. A
         * gradient z of -2: radial from the centre, t = distance * y, alpha mix(a0, a1, t), rgb times
         * mix(1, x, t) (Canvas2D's unpremultiplied colour stops, the spawn burst's flash).
         * Explicit z -4 / a_gradA.y -1: a volumetric death particle (the existing 0.6..1 soft
         * radial alpha stops). Explicit z -5 / a_gradA.y -1: the circular removed body with
         * the ordinary disc's hard edge coverage. Explicit z -6 / a_gradA.y -1: spawn flash,
         * retaining the centred radial gradient coverage and transparent-black colour stop.
         * No general gradient, shadow, ring or HUD opts in. */
        _lmGlslRemovedSphere(): LmGlslPair {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                uniform float u_px;
                uniform vec2 u_center;
                uniform float u_radius;
                out vec2 v_off;
                void main() {
                    v_off = a_unitPos * (u_radius + 1.0 / u_px);
                    vec2 clipPos = (u_center + v_off - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);
                }`,
                // i18n-ok: GLSL fragment shader (not UI copy)
                fs: `#version 300 es
                precision highp float;
                in vec2 v_off;
                uniform float u_radius;
                uniform float u_px;
                uniform float u_alpha;
                uniform vec3 u_q;
                uniform vec2 u_uvScale;
                uniform sampler2D u_pic;
                out vec4 fragColor;${this._lmGlsl3d()}
                void main() {
                    vec2 unit = v_off / max(u_radius, 0.00001);
                    vec3 n = lm3dNormal(unit);
                    // Apply the original cover/stretch crop in material space, not screen space.
                    vec2 uv = lm3dToMaterial(u_q, n).xy * (0.5 * u_uvScale) + 0.5;
                    vec4 c = texture(u_pic, uv);
                    float radiusPx = u_radius * u_px;
                    float cov = clamp(radiusPx * (1.0 - length(unit)) + 0.4, 0.0, 1.0);
                    float a = c.a * u_alpha * cov;
                    if (a < 0.002) discard;
                    // ImageSource provides premultiplied texels. Shade straight RGB,
                    // then composite once at the painter's independent skin opacity.
                    vec3 rgb = c.rgb / max(c.a, 0.00001);
                    rgb = mix(rgb, lm3dShade(rgb, n), smoothstep(2.5, 5.0, radiusPx));
                    fragColor = vec4(rgb * a, a);
                }`
            };
        },
        _lmGlslSoftDisc(physicalDepth?: boolean): LmGlslPair {
            // Experimental removed-body pass only. Use with depthTest on and depthMask off.
            var depth = (s: string): string => physicalDepth === true ? s : '';
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_center;
                in float a_radius;
                in vec4 a_color;
                in float a_blur;
                in vec3 a_grad;
                in vec2 a_gradA;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                uniform float u_px;
                out vec2 v_off;
                flat out float v_r;
                flat out float v_blur;
                flat out vec4 v_color;
                flat out vec3 v_grad;
                flat out vec2 v_gradA;${depth(`
                flat out float v_depthCenterY;`)}
                void main() {
                    float sig = abs(a_blur < 0.0 ? -1.0 - a_blur : a_blur) * 0.5 / u_px;
                    float R = a_radius + 3.0 * sig + 2.0 / u_px;
                    v_off = a_unitPos * R;
                    v_r = a_radius;
                    v_blur = a_blur;
                    v_color = a_color;
                    v_grad = a_grad;
                    v_gradA = a_gradA;${depth(`
                    v_depthCenterY = a_center.y - u_viewCenter.y;`)}
                    vec2 clipPos = (a_center + v_off - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);
                }`,
                // i18n-ok: GLSL fragment shader (not UI copy)
                fs: `#version 300 es
                precision highp float;
                in vec2 v_off;
                flat in float v_r;
                flat in float v_blur;
                flat in vec4 v_color;
                flat in vec3 v_grad;
                flat in vec2 v_gradA;
                uniform float u_px;${depth(`
                flat in float v_depthCenterY;
                uniform vec3 u_physicalDepth;`)}
                out vec4 fragColor;${this._lmGlsl3d()}
                float lmErf(float x) {
                    float t = x * x;
                    return sign(x) * sqrt(1.0 - exp(-t * (1.2732395 + 0.147 * t) / (1.0 + 0.147 * t)));
                }
                /* a disc of radius r blurred by Canvas2D's Gaussian (sigma sg, k = 1 / (sg sqrt 2)) at
                 * the distance d from its centre (pixels). A disc of 6 sigmas or more: the erf across
                 * its edge; a smaller one, where that is not exact: along x the chord at y in closed
                 * form (erf), along y six samples of the Gaussian over the chords it reaches. Deep
                 * inside (3 sigmas): 1. */
                float lmBlurDisc(float r, float d, float sg, float k) {
                    float e = r - d;
                    if (r > 6.0 * sg) return e > 3.0 * sg ? 1.0 : 0.5 * (1.0 + lmErf(e * k));
                    float lo = max(-r, -3.0 * sg), hi = min(r, 3.0 * sg), st = (hi - lo) / 6.0, sh = 0.0;
                    for (int i = 0; i < 6; i++) {
                        float y = lo + (float(i) + 0.5) * st, w = sqrt(max(0.0, r * r - y * y));
                        sh += exp(-0.5 * y * y / (sg * sg)) * 0.5 * (lmErf((d + w) * k) - lmErf((d - w) * k));
                    }
                    return sh * st * 0.39894228 / sg;
                }
                void main() {
                    ${depth(`// Never mix shadows, bands, flashes or other FX into this depth pass.
                    if (v_blur != 0.0 || v_grad.z != -5.0 || v_gradA.y != -1.0) discard;
                    gl_FragDepth = gl_FragCoord.z;
                    `)}bool so = v_blur < 0.0;
                    float bl = so ? -1.0 - v_blur : v_blur;
                    if (v_blur == 0.0 && v_grad.z == -5.0 && v_gradA.y == -1.0) {
                        vec2 unit = v_off / max(v_r, 0.00001);
                        float radiusPx = v_r * u_px;
                        // The same analytic disc edge and opacity as _lmGlslFood.
                        float cov = clamp(radiusPx * (1.0 - length(unit)) + 0.4, 0.0, 1.0);
                        if (cov <= 0.001) discard;${depth(`
                        float centerDepth = v_depthCenterY*u_physicalDepth.x + v_r*u_physicalDepth.y;
                        float front = v_r*sqrt(max(0.0,1.0-dot(unit,unit)));
                        gl_FragDepth = clamp(0.5-(centerDepth+front)*u_physicalDepth.z,0.0,1.0);`)}
                        float detail = smoothstep(2.5, 5.0, radiusPx);
                        fragColor = vec4(mix(v_color.rgb, lm3dShade(v_color.rgb, lm3dNormal(unit)), detail), v_color.a * cov);
                        return;
                    }
                    if (v_blur == 0.0 && v_grad.z == -4.0 && v_gradA.y == -1.0) {
                        vec2 unit = v_off / max(v_r, 0.00001);
                        float a = v_color.a * clamp((1.0 - length(unit)) / 0.4, 0.0, 1.0);
                        if (a < 0.002) discard;
                        float detail = smoothstep(2.5, 5.0, v_r * u_px);
                        fragColor = vec4(mix(v_color.rgb, lm3dShade(v_color.rgb, lm3dNormal(unit)), detail), a);
                        return;
                    }
                    if (v_blur == 0.0 && v_grad.z == -6.0 && v_gradA.y == -1.0) {
                        vec2 unit = v_off / max(v_r, 0.00001);
                        float radiusPx = v_r * u_px;
                        float fade = 1.0 - clamp(length(unit), 0.0, 1.0);
                        float cov = clamp((v_r - length(v_off)) * u_px + 0.4, 0.0, 1.0);
                        float a = v_color.a * fade * cov;
                        if (a < 0.002) discard;
                        float detail = smoothstep(2.5, 5.0, radiusPx);
                        vec3 lit = mix(v_color.rgb, lm3dShade(v_color.rgb, lm3dNormal(unit)), detail);
                        fragColor = vec4(lit * fade, a);
                        return;
                    }
                    if (so && v_grad.z < -2.5) {
                        /* shadow only, gradient z -3: a box of half sizes x, y of a_grad (world units)
                         * blurred by the Gaussian (sigma half the blur): erf along each axis
                         * (the glow of a label block, _lmPixiGlowPut) */
                        float sb = max(bl * 0.5, 0.01), kb = 1.0 / (sb * 1.41421356);
                        vec2 q = abs(v_off) * u_px, hb = v_grad.xy * u_px;
                        float ab = v_color.a * v_gradA.x * 0.25 * (lmErf((hb.x - q.x) * kb) + lmErf((hb.x + q.x) * kb)) *
                            (lmErf((hb.y - q.y) * kb) + lmErf((hb.y + q.y) * kb));
                        if (ab < 0.002) discard;
                        fragColor = vec4(v_color.rgb, ab);
                        return;
                    }
                    /* shadow only: x of a_grad the inner radius of a ring (the stroke of a cell
                     * contour), 0 a disc; the shadow of the ring is the outer disc's less the inner one's */
                    float ri = so ? v_grad.x : 0.0;
                    /* the edge: half a pixel each side (a hard shadow, as Canvas2D's), the body
                     * discs of the stand-in 0.4 inside (as the WebGL bodies). The hard shadow of a
                     * fill: Chrome's GPU canvas rasters it with that ramp, or (a fill whose right half
                     * crosses x = 1024 k, Skia's choice) with the pixel square's coverage, a ramp
                     * |nx| + |ny| of the edge's normal wide (1.41 diagonally): the mean of the two,
                     * within half their difference of either. A ring's (a stroke's): the ramp. */
                    float lo = length(v_off), e = (v_r - lo) * u_px, eb = so ? 0.5 : 0.4;
                    float cov = clamp(e + eb, 0.0, 1.0);
                    if (ri > 0.0) cov -= clamp((ri - lo) * u_px + eb, 0.0, 1.0);
                    else if (so && lo > 0.0) cov = 0.5 * (cov + clamp(e * lo / (abs(v_off.x) + abs(v_off.y)) + eb, 0.0, 1.0));
                    bool rad = !so && v_grad.z < -1.5;
                    float gt = so ? 0.0 : rad ? clamp(length(v_off) * v_grad.y, 0.0, 1.0) : clamp(dot(v_off, v_grad.xy) + v_grad.z, 0.0, 1.0);
                    float ga = v_color.a * mix(v_gradA.x, v_gradA.y, gt);
                    vec3 rgb = rad ? v_color.rgb * mix(1.0, v_grad.x, gt) : v_color.rgb;
                    float a = so && bl > 0.0 ? 0.0 : ga * cov;
                    if (bl > 0.0) {
                        /* the disc (or ring) blurred by Canvas2D's Gaussian (sigma: half the blur) */
                        float sg = bl * 0.5, k = 1.0 / (sg * 1.41421356), d = length(v_off) * u_px;
                        float sh = lmBlurDisc(v_r * u_px, d, sg, k);
                        if (ri > 0.0) sh -= lmBlurDisc(ri * u_px, d, sg, k);
                        a = a + ga * sh * (1.0 - a);
                    }
                    if (a < 0.002) discard;
                    fragColor = vec4(rgb, a);
                }`
            };
        },
        /* The line GLSL (_lmGlslLine) with the Canvas2D edge for the strokes of the stand-in context:
         * the coverage of each pixel by the stroke (a one pixel box against the band of half width
         * u_lmHw, in the quad's across units), so a stroke thinner than a pixel keeps its weight and
         * its edges lie where Canvas2D has them; the quad is a pixel wider on each side for that
         * (_lmPixiFxSubmit). The fragment shader as it is when its alpha line is not found. */
        _lmPixiCanvasLine(fs: string): string {
            var m = /float alpha =[\s\S]*?edge\s*\);/.exec(fs);
            if (!m || fs.indexOf('out vec4 fragColor;') < 0) return fs;
            return fs.replace('out vec4 fragColor;', 'out vec4 fragColor;\n                uniform float u_lmHw;')
                .replace(m[0], 'float lmG = max(length(vec2(dFdx(v_across), dFdy(v_across))), 1e-6);\n' +
                    '                    float lmD = edge / lmG, lmH = u_lmHw / lmG;\n' +
                    '                    float alpha = clamp(min(lmD + 0.5, lmH) - max(lmD - 0.5, -lmH), 0.0, 1.0);');
        },
        /* the programs, the view uniforms and the stand-in contexts of the layers, made once
         * (_lmPixiBuild): 0 bg the background, 1 map (sectors, borders, virus ranges: under the helper
         * rings and the food), 2 help (the Canvas2D parts of drawHelpers: over the helper rings, under
         * the food), 3 under (ghosts, viewports: over the food, under the cells), 4 over (over the cells) */
        _lmGlslWaveAnnulus(): LmGlslPair {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos, a_center, a_radii, a_gradR;
                in vec4 a_c0, a_c1;
                uniform vec2 u_viewCenter, u_viewScale;
                uniform float u_px;
                out vec2 v_off;
                flat out vec2 v_r, v_g;
                flat out vec4 v_c0, v_c1;
                void main() {
                    v_off = a_unitPos * (a_radii.y + 2.0 / max(u_px, 0.0001));
                    v_r = a_radii; v_g = a_gradR; v_c0 = a_c0; v_c1 = a_c1;
                    vec2 p = (a_center + v_off - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_off;
                flat in vec2 v_r, v_g;
                flat in vec4 v_c0, v_c1;
                uniform float u_px;
                out vec4 fragColor;
                void main() {
                    float d = length(v_off), p = max(u_px, 0.0001);
                    float a = clamp((v_r.y - d) * p + 0.5, 0.0, 1.0);
                    if (v_r.x > 0.0) a -= clamp((v_r.x - d) * p + 0.5, 0.0, 1.0);
                    vec4 c;
                    if (v_g.x < 0.0 && v_g.y < 0.0) {
                        // #252: reserved negative gradient pair selects solid wall material.
                        float light = dot(v_off / max(d, 0.0001), vec2(-0.3815, -0.5220));
                        vec3 base = v_c0.rgb;
                        vec3 reflection = vec3(1.0) - base;
                        vec3 bevel = base * (0.78 - 0.28 * light) + reflection * 0.05;
                        vec3 cap = base * 0.98 + reflection * 0.12;
                        vec3 side = base * (0.50 + 0.32 * light) + reflection * 0.02;
                        float depth = max(v_r.y - v_r.x, 0.0001);
                        float q = clamp((d - v_r.x) / depth, 0.0, 1.0);
                        float edge = min(0.10, 0.5 / (p * depth));
                        vec3 rgb = mix(bevel, cap, smoothstep(0.22 - edge, 0.22 + edge, q));
                        rgb = mix(rgb, side, smoothstep(0.65 - edge, 0.65 + edge, q));
                        c = vec4(clamp(rgb, 0.0, 1.0), v_c0.a);
                    } else {
                        float t = clamp((d - v_g.x) / max(v_g.y - v_g.x, 0.0001), 0.0, 1.0);
                        c = mix(v_c0, v_c1, t);
                    }
                    float outA = c.a * max(0.0, a);
                    if (outA < 0.002) discard;
                    fragColor = vec4(c.rgb, outA);
                }`
            };
        },
        _lmGlslDangerRect(): LmGlslPair {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                in vec4 a_rect, a_color;
                in vec3 a_safe;
                uniform vec2 u_viewCenter, u_viewScale;
                out vec2 v_world;
                flat out vec3 v_safe;
                flat out vec4 v_color;
                void main() {
                    v_world = a_rect.xy + a_unitPos * a_rect.zw;
                    v_safe = a_safe; v_color = a_color;
                    vec2 p = (v_world - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_world;
                flat in vec3 v_safe;
                flat in vec4 v_color;
                uniform float u_px;
                out vec4 fragColor;
                void main() {
                    float d = length(v_world - v_safe.xy) - v_safe.z;
                    float a = clamp(d * u_px + 0.5, 0.0, 1.0);
                    float outA = v_color.a * a;
                    if (outA < 0.002) discard;
                    fragColor = vec4(v_color.rgb, outA);
                }`
            };
        },
        _lmGlslErf(): string {
            return `float lmErf(float x) {
                    float t = x * x;
                    return sign(x) * sqrt(max(0.0, 1.0 - exp(-t * (1.2732395 + 0.147 * t) / (1.0 + 0.147 * t))));
                }`;
        },
        /* PX-15B + PX-21: the blurred coverage of one butt stroke segment (axis: start and unit
         * direction, len: its length; u_border: half width, sigma, 1 / (sigma * sqrt 2)), shared by
         * the rectangular border glow and the polyline strips (#74 O8) */
        _lmGlslBorderBlur(): string {
            return `${this._lmGlslErf()}
                float lmRectBlurAxis(vec4 axis, float len) {
                    if (len <= 0.0) return 0.0;
                    vec2 d = v_world - axis.xy, u = axis.zw, n = vec2(-u.y, u.x);
                    float t = dot(d, u), s = dot(d, n), hw = u_border.x, sg = u_border.y;
                    if (sg <= 0.000001) {
                        float edge = min(min(t, len - t), hw - abs(s));
                        return clamp(edge * u_px + 0.5, 0.0, 1.0);
                    }
                    float pad = 4.0 * sg;
                    if (t < -pad || t > len + pad || abs(s) > hw + pad) return 0.0;
                    float k = u_border.z;
                    float along = 0.5 * (lmErf((len - t) * k) - lmErf(-t * k));
                    float across = 0.5 * (lmErf((hw - s) * k) - lmErf((-hw - s) * k));
                    return along * across;
                }`;
        },
        /* PX-15B + PX-21: disjoint border strip shadow shader with precomputed axes & lengths */
        _lmGlslBorderShadow(): LmGlslPair {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                in vec4 a_rect;
                uniform vec2 u_viewCenter, u_viewScale;
                out vec2 v_world;
                void main() {
                    v_world = a_rect.xy + a_unitPos * a_rect.zw;
                    vec2 p = (v_world - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_world;
                uniform vec4 u_border;
                uniform vec4 u_shadow;
                uniform vec4 u_len0, u_len1;
                uniform vec4 u_seg0, u_seg1, u_seg2, u_seg3, u_seg4, u_seg5, u_seg6, u_seg7;
                uniform float u_px;
                out vec4 fragColor;
                ${this._lmGlslBorderBlur()}
                void main() {
                    float a = lmRectBlurAxis(u_seg0, u_len0.x) + lmRectBlurAxis(u_seg1, u_len0.y)
                            + lmRectBlurAxis(u_seg2, u_len0.z) + lmRectBlurAxis(u_seg3, u_len0.w)
                            + lmRectBlurAxis(u_seg4, u_len1.x) + lmRectBlurAxis(u_seg5, u_len1.y)
                            + lmRectBlurAxis(u_seg6, u_len1.z) + lmRectBlurAxis(u_seg7, u_len1.w);
                    float outA = u_shadow.a * clamp(a, 0.0, 1.0);
                    if (outA < 0.001) discard;
                    fragColor = vec4(u_shadow.rgb, outA);
                }`
            };
        },
        /* #74 O8: the glow of a closed polyline border (deformed Expanding Land), the same blurred
         * segments summed, in strips that do not overlap (_lmBorderPolyStrips): one strip per
         * segment between the rays from the centre through its ends, inner and outer corners
         * (a_a: start, a_b: end, each inner xy and outer xy), a_range: the first segment and the
         * number of segments that reach the strip (u_segs: start xy, end xy; u_border.w: their
         * count) */
        _lmGlslBorderStrip(): LmGlslPair {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                in vec4 a_a;
                in vec4 a_b;
                in vec2 a_range;
                uniform vec2 u_viewCenter, u_viewScale;
                out vec2 v_world;
                flat out vec2 v_range;
                void main() {
                    vec4 e = a_unitPos.x < 0.0 ? a_a : a_b;
                    v_world = a_unitPos.y < 0.0 ? e.xy : e.zw;
                    v_range = a_range;
                    vec2 p = (v_world - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_world;
                flat in vec2 v_range;
                uniform vec4 u_border;
                uniform vec4 u_shadow;
                uniform vec4 u_segs[64];
                uniform float u_px;
                out vec4 fragColor;
                ${this._lmGlslBorderBlur()}
                void main() {
                    int first = int(v_range.x + 0.5), cnt = int(v_range.y + 0.5), n = int(u_border.w + 0.5);
                    float a = 0.0;
                    for (int k = 0; k < 64; k++) {
                        if (k >= cnt) break;
                        int i = first + k;
                        if (i >= n) i -= n;
                        vec4 g = u_segs[i];
                        vec2 d = g.zw - g.xy;
                        float len = length(d);
                        if (len > 0.0) a += lmRectBlurAxis(vec4(g.xy, d / len), len);
                    }
                    float outA = u_shadow.a * clamp(a, 0.0, 1.0);
                    if (outA < 0.001) discard;
                    fragColor = vec4(u_shadow.rgb, outA);
                }`
            };
        },
        /* PX-35: paired bilinear separable Gaussian blur + union mask composite shaders */
        _lmGlslAlphaBlur(clamped: boolean): string {
            var tap = clamped ? 'texture(tex, clamp(uv, uInputClamp.xy, uInputClamp.zw)).a' : 'texture(tex, uv).a';
            return `float lmBlurTap(sampler2D tex, vec2 uv) { return ${tap}; }
                float lmBlur(sampler2D tex, vec2 uv, vec2 stepUV, float sigma, int radius) {
                    if (sigma <= 0.0001 || radius <= 0) return lmBlurTap(tex, uv);
                    float sum = lmBlurTap(tex, uv), ws = 1.0, den = 2.0 * sigma * sigma;
                    for (int i = 1; i <= 79; i += 2) {
                        if (i > radius) break;
                        float f = float(i);
                        float w1 = exp(-f * f / den);
                        float w2 = i + 1 <= radius ? exp(-(f + 1.0) * (f + 1.0) / den) : 0.0;
                        float w = w1 + w2;
                        if (w <= 0.0000001) continue;
                        float offset = f + w2 / w;
                        vec2 p = stepUV * offset;
                        sum += (lmBlurTap(tex, uv + p) + lmBlurTap(tex, uv - p)) * w;
                        ws += 2.0 * w;
                    }
                    return sum / ws;
                }`;
        },
        _lmGlslGhostBlur(): LmGlslGhostPair {
            var common = this._lmGlslAlphaBlur(false);
            return {
                hVs: `#version 300 es
                in vec2 a_unitPos;
                out vec2 v_uv;
                void main() {
                    gl_Position = vec4(a_unitPos, 0.0, 1.0);
                    v_uv = a_unitPos * 0.5 + 0.5;
                }`,
                hFs: `#version 300 es
                precision highp float;
                in vec2 v_uv;
                uniform sampler2D u_mask;
                uniform vec2 u_inv;
                uniform float u_sigma;
                uniform int u_radius;
                out vec4 fragColor;
                ${common}
                void main() {
                    float a = lmBlur(u_mask, v_uv, vec2(u_inv.x, 0.0), u_sigma, u_radius);
                    fragColor = vec4(1.0, 1.0, 1.0, a);
                }`,
                fVs: `#version 300 es
                in vec2 a_unitPos;
                uniform vec4 u_rect;
                uniform vec2 u_viewport;
                out vec2 v_uv;
                void main() {
                    vec2 p = a_unitPos * 0.5 + 0.5;
                    vec2 c = (u_rect.xy + p * u_rect.zw) / u_viewport * 2.0 - 1.0;
                    gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
                    v_uv = vec2(p.x, 1.0 - p.y);
                }`,
                fFs: `#version 300 es
                precision highp float;
                in vec2 v_uv;
                uniform sampler2D u_mask, u_hblur;
                uniform vec2 u_inv;
                uniform float u_sigma;
                uniform int u_radius;
                uniform vec4 u_body, u_shadow;
                uniform float u_lit;
                out vec4 fragColor;
                ${common}
                void main() {
                    vec4 maskSample = texture(u_mask, v_uv);
                    float m = maskSample.a;
                    float b = lmBlur(u_hblur, v_uv, vec2(0.0, u_inv.y), u_sigma, u_radius);
                    float fa = m * u_body.a, sa = b * u_shadow.a;
                    float a = fa + sa * (1.0 - fa);
                    if (a <= 0.00001) discard;
                    vec3 body = u_body.rgb;
                    if (u_lit > 0.5 && m > 0.00001) body = clamp(maskSample.rgb / m, 0.0, 1.0);
                    vec3 pm = body * fa + u_shadow.rgb * sa * (1.0 - fa);
                    fragColor = vec4(pm / a, a);
                }`
            };
        },
        /* (the program link of the raw context: _lmGlLinkProgram, render-pixi-gl.js) */
        /* GLSL of the cursor bubble program: the PixiJS bubble mesh (render-pixi-fx.js,
         * drawPixiBubbleBatchCursor) */
        _lmGlslBubble() {
            return {
                vs: `#version 300 es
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
                }`,
                // i18n-ok: GLSL fragment shader (not UI copy)
                fs: `#version 300 es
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
                }`
            };
        },
        /* GLSL of the line program: the PixiJS line meshes (render-pixi-fx.js, drawPixiLineBatch) */
        _lmGlslLine() {
            return {
                vs: `#version 300 es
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
                }`,
                fs: `#version 300 es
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
                }`
            };
        },
        /* Legend 3D (#222): the GLSL functions of the sphere variants (the body, jelly and nick programs;
         * _lmGlslCell(true), _lmGlslJelly(true), _lmGlslTextAtlas(banks, true)). An overhead view of
         * an analytic sphere on the disc of each cell: frame x right, y down (the world's), z into the
         * arena (the viewer looks along +z, so a normal facing the viewer has z < 0). q: a unit
         * orientation (x, y, z; w >= 0 rebuilt) that turns the material into the view.
         * The material: lit in linear light (the colour squared, the square root back), one fixed
         * directional light from the upper left in front (L), a wrapped Lambert diffuse (a soft
         * terminator, no hard shadow line), a hemispheric ambient darker towards the ground contact
         * (curved: more depth between the facing centre and the silhouette), a restrained
         * material-aware Blinn-Phong highlight (exponent 32, 0.12 of the light, partly in the
         * material's colour so dark art stays dark) and a faint Fresnel rim (0.05). #252: the light
         * direction is shared with the CPU light of the jelly bands, the Expanding Land relief
         * (_writeLegendWorldMapSegment) and the arena border (_lmArena3dBorder). The light does not
         * turn with the material (it is applied to the view normal); alpha belongs to the caller. */
        _lmGlsl3d() {
            return `
                vec3 lm3dNormal(vec2 u) {
                    float d = dot(u, u);
                    if (d > 1.0) {
                        u *= inversesqrt(d);
                        d = 1.0;
                    }
                    return vec3(u, -sqrt(max(1.0 - d, 0.0)));
                }
                /* the material point under the view normal n: n turned by the inverse of q */
                vec3 lm3dToMaterial(vec3 q, vec3 n) {
                    float w = sqrt(max(1.0 - dot(q, q), 0.0));
                    vec3 c = -q;
                    return n + 2.0 * cross(c, cross(c, n) + w * n);
                }
                // #252: the cell's own colour marbled in body space (p, the material point), so the pattern rolls with the ball
                // at any size: a domain-warped sine marbling and one soft band, low contrast, in lighter and darker shades of albedo.
                vec3 lm3dMarble(vec3 albedo, vec3 p) {
                    vec3 w = p * 2.6;
                    w += 0.85 * sin(w.yzx * 1.7 + vec3(1.3, 2.1, 0.4));
                    float m = 0.5 * sin(w.x * 2.1 + w.y * 1.3) + 0.5 * sin(w.z * 2.4 - w.x * 0.9);
                    float band = smoothstep(0.35, 0.9, sin(dot(p, vec3(0.62, -0.48, 0.62)) * 4.2 + 0.7 * m));
                    float t = 0.16 * m - 0.11 * band;
                    return clamp(albedo * (1.0 + t) + vec3(0.025 * max(t, 0.0)), 0.0, 1.0);
                }
                // #252: dielectric gel on a reconstructed sphere. Relief, not painted stripes.
                vec3 lm3dPlainMaterial(vec3 albedo, vec3 p, vec3 q, vec3 geometricN, float radiusPx) {
                    albedo = lm3dMarble(albedo, p);
                    const vec3 L = vec3(-0.3815, -0.5220, -0.7629);
                    const vec3 V = vec3(0.0, 0.0, -1.0);
                    const vec3 H = vec3(-0.2032, -0.2780, -0.9388);
                    vec3 n = geometricN;
                    float detail = smoothstep(14.0, 38.0, radiusPx);
                    float roughness = 0.39;
                    if (detail > 0.0) {
                        const vec3 A = vec3(0.8, 0.0, 0.6), B = vec3(-0.48, 0.8, -0.36), C = vec3(0.0, -0.6, -0.8);
                        float a = max(dot(p,A),0.0), b = max(dot(p,B),0.0), c = max(dot(p,C),0.0);
                        vec3 grad = 0.8*a*a*a*A - 0.65*b*b*b*B + 0.55*c*c*c*C;
                        vec3 tangent = grad - p * dot(p,grad);
                        vec3 relief = lm3dToMaterial(-q,tangent);
                        float facing = max(dot(geometricN,V),0.0);
                        n = normalize(geometricN - relief * (0.42 * detail * smoothstep(0.02,0.22,facing)));
                        roughness += 0.055 * detail * (b*b - a*a);
                    }
                    float nv = max(dot(n,V),0.001), nl = max(dot(n,L),0.0);
                    float nh = max(dot(n,H),0.0), vh = max(dot(V,H),0.0);
                    float a2 = roughness*roughness; a2 *= a2;
                    float den = nh*nh*(a2-1.0)+1.0;
                    float D = a2 / max(3.14159265*den*den,0.0001);
                    float k = (roughness+1.0)*(roughness+1.0)*0.125;
                    float G = (nv/(nv*(1.0-k)+k)) * (nl/max(nl*(1.0-k)+k,0.001));
                    float F = 0.04 + 0.96*pow(1.0-vh,5.0);
                    float spec = min(D*G*F/(4.0*nv*max(nl,0.001))*nl,0.42);
                    float fr = 0.04 + 0.96*pow(1.0-nv,5.0);
                    float env = 0.025 + 0.095*max(dot(reflect(-V,n),L),0.0);
                    float wrapped = clamp((dot(geometricN,L)+0.25)/1.25,0.0,1.0);
                    float bounce = 0.12*max(-dot(geometricN,L),0.0);
                    vec3 lin = albedo*albedo;
                    vec3 lit = lin*(0.29+0.78*wrapped+bounce)*(1.0-0.18*fr) + vec3(1.5*spec+fr*env);
                    return sqrt(clamp(lit,0.0,1.0));
                }
                // #252 section 7: anti cracks in body space (p, the material point on the unit sphere), so they roll with the ball.
                // A 3D Voronoi edge network (F2 - F1) whose edges each have a fixed random rank: a higher amount lets more
                // edges in (the same pattern spreads, nothing reshuffles) and widens them. Hairlines at low amount; from
                // about 0.65 the deepest part of each fissure glows faintly. The surface also dries (less colour) as it
                // cracks. seed: a per-cell offset of the pattern; px: the ball radius in device pixels (a crack stays at
                // least about a pixel wide, and is not drawn on a ball too small to show it).
                vec3 lm3dCrackHash(vec3 c) {
                    c = fract(c * vec3(0.1031, 0.1030, 0.0973));
                    c += dot(c, c.yxz + 33.33);
                    return fract((c.xxy + c.yxx) * c.zyx);
                }
                // the per-cell offset of a ball (0 .. 7, packed in its w: _lm3dCrackSeed), added to the colour seed; 0 adds nothing
                vec3 lm3dCrackSeed(vec3 base, float s) {
                    return base + vec3(fract(s * 0.6180339), fract(s * 0.7548777), fract(s * 0.5698403));
                }
                vec3 lm3dCracks(vec3 rgb, vec3 p, float amount, vec3 seed, float px) {
                    if (amount <= 0.0 || px < 6.0) return rgb;
                    vec3 q = p * 2.4 + seed * 17.0;
                    q += 0.16 * sin(q.yzx * 4.7 + vec3(0.6, 1.9, 3.1));
                    vec3 g = floor(q), f = fract(q);
                    float d1 = 9.0, d2 = 9.0, h1 = 1.0, h2 = 1.0;
                    for (int k = 0; k < 27; k++) {
                        vec3 o = vec3(float(k - (k / 3) * 3) - 1.0, float((k / 3) - ((k / 3) / 3) * 3) - 1.0, float(k / 9) - 1.0);
                        vec3 h = lm3dCrackHash(g + o);
                        vec3 r = o + h - f;
                        float d = dot(r, r);
                        if (d < d1) { d2 = d1; h2 = h1; d1 = d; h1 = h.x; }
                        else if (d < d2) { d2 = d; h2 = h.x; }
                    }
                    float edge = sqrt(d2) - sqrt(d1);
                    float rank = max(h1, h2);
                    float reach = clamp(amount * 1.2, 0.0, 1.0);
                    float shown = smoothstep(rank, rank + 0.12, reach);
                    float wide = (mix(0.9, 4.2, amount) / px) * 2.4;
                    float line = (1.0 - smoothstep(wide * 0.3, wide, edge)) * shown;
                    float core = (1.0 - smoothstep(0.0, wide * 0.35, edge)) * shown * smoothstep(0.62, 0.95, amount);
                    float fade = smoothstep(0.0, 0.06, amount);
                    float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
                    rgb = mix(rgb, vec3(luma * 0.92), 0.28 * smoothstep(0.3, 0.75, amount) * fade);
                    rgb *= 1.0 - 0.82 * line * fade;
                    rgb += vec3(0.95, 0.42, 0.08) * 0.38 * core * fade;
                    return clamp(rgb, 0.0, 1.0);
                }
                vec3 lm3dShade(vec3 albedo, vec3 n) {
                    const vec3 L = vec3(-0.3815, -0.5220, -0.7629);
                    const vec3 H = vec3(-0.2032, -0.2780, -0.9388);
                    vec3 lin = albedo * albedo;
                    float nl = dot(n, L);
                    float diffuse = clamp((nl + 0.3) / 1.3, 0.0, 1.0);
                    float facing = clamp(-n.z, 0.0, 1.0);
                    float ambient = 0.30 + 0.16 * facing * facing;
                    float spec = pow(max(dot(n, H), 0.0), 32.0) * 0.12 * clamp(nl * 4.0, 0.0, 1.0);
                    float rim = (1.0 - facing) * (1.0 - facing) * (1.0 - facing) * 0.05;
                    return sqrt(clamp(lin * (ambient + 0.62 * diffuse) + spec * (0.25 + 0.75 * lin) + vec3(rim), 0.0, 1.0));
                }
`;
        },
        /* #252 3D-02: the volumetric virus of the sphere variants (_lmGlslCell(true) and the jelly fill
         * of _lmGlslJelly(true)), after _lmGlsl3d. p: the fragment on the virus disc in drawn radii
         * (|p| 1 the classic body radius); h: the spike height in radii (the Virus spikes size over
         * the radius, 0: spikes off); count: the classic spike count (the outline's); px: the radius
         * in device pixels. An overhead orthographic ray against a sphere of radius 1 - h and finite
         * cones rooted inside it with their tips on radius 1, on staggered latitude rings over both
         * hemispheres (back cones lose to the body by depth): the nearest hit's surface normal. Only
         * the normal is returned (xyz) with antialiased projected body coverage (w) and an approximate
         * signed radial exterior distance (positive inside). Regular viruses use the same distance for their
         * stroke and shifted glow; Jelly retains its independently deformed bands. No extra depth is
         * written or geometry allocated. Bounded:
         * at most 10 rings and one cone per ring (its nearest azimuth); pruned by projected annuli
         * before any trigonometry; quality caps: no detail under 16 device pixels of radius (full at
         * 32) or under 0.65 pixel spikes, at most 28 cones round the equator, fewer with fewer pixels.
         * Its exact all-cones reference: developers/audit/legend-3d (Agent 2, 72,000 rays, 0 misses) */
        _lmGlsl3dVirus(physicalDepth?: boolean) {
            return `${physicalDepth === true ? '\n                float lm3dVirusNearest;\n' : ''}
                float lm3dVirusPhase;
                void lm3dVirusConeRoot(vec3 o, vec3 axis, float root, float c, float t, inout float nearest, inout vec3 n) {
                    if (t <= 0.0 || t >= nearest) return;
                    vec3 v = o + vec3(0.0, 0.0, t);
                    float a = dot(v, axis);
                    if (a > 0.0 || a < root - 1.0) return;
                    vec3 normal = v - c * a * axis;
                    float nn = dot(normal, normal);
                    nearest = t;
                    n = nn > 0.00000001 ? normal * inversesqrt(nn) : axis;
                }
                void lm3dVirusCone(vec2 p, vec3 axis, float root, float width, inout float nearest, inout vec3 n) {
                    vec2 d = axis.xy * (1.0 - root);
                    vec2 q = p - axis.xy * root;
                    float dd = dot(d, d);
                    vec2 delta = q - d * clamp(dot(q, d) / max(dd, 0.000001), 0.0, 1.0);
                    if (dot(delta, delta) > width * width) return;
                    vec3 o = vec3(p, -2.0) - axis;
                    float k = width / (1.0 - root);
                    float c = 1.0 + k * k;
                    float a = dot(o, axis);
                    float A = 1.0 - c * axis.z * axis.z;
                    float B = o.z - c * a * axis.z;
                    float C = dot(o, o) - c * a * a;
                    if (abs(A) < 0.00001) {
                        if (abs(B) > 0.00001) lm3dVirusConeRoot(o, axis, root, c, -C / (2.0 * B), nearest, n);
                        return;
                    }
                    float disc = B * B - A * C;
                    if (disc < 0.0) return;
                    float s = sqrt(disc);
                    float t0 = (-B - s) / A;
                    float t1 = (-B + s) / A;
                    lm3dVirusConeRoot(o, axis, root, c, min(t0, t1), nearest, n);
                    lm3dVirusConeRoot(o, axis, root, c, max(t0, t1), nearest, n);
                }
                /* Orthographic projection of a finite cone is the convex hull of its
                 * base ellipse and tip. Find the outer radial intersection (ellipse or
                 * tangent side) rather than the max of local signed distances: overlapping
                 * shapes must not create interior stroke lines. Roots lie inside the sphere.
                 * As in the Classic star stroke, distance is measured along the radial ray. */
                float lm3dVirusConeRim(vec2 ray, vec3 axis, float root, float width) {
                    float st = length(axis.xy);
                    if (st < 0.00001) return width;
                    vec2 u = axis.xy / st;
                    float c = dot(ray, u);
                    if (c <= 0.0) return 0.0;
                    float s = abs(dot(ray, vec2(-u.y, u.x)));
                    float ex = max(width * abs(axis.z), 0.00001);
                    float center = root * st;
                    // Ellipse quadratic scaled by ex^2 * width^2, avoiding large
                    // reciprocal factors for the almost edge-on base.
                    float cw = c * width, se = s * ex, cs = center * s;
                    float A = cw * cw + se * se;
                    float disc = A - cs * cs;
                    float rim = disc >= 0.0
                        ? (center * c * width * width + ex * width * sqrt(disc)) / max(A, 0.000000000001)
                        : 0.0;
                    float tip = (1.0 - root) * st;
                    if (tip > ex) {
                        float tx = ex * ex / tip;
                        float ty = width * sqrt(max(0.0, 1.0 - (ex / tip) * (ex / tip)));
                        float dx = tip - tx;
                        float denom = ty * c + dx * s;
                        if (denom > 0.00000001) {
                            float t = ty * st / denom;
                            if (t * c >= center + tx) rim = max(rim, t);
                        }
                    }
                    return rim;
                }
                float lm3dVirusDetail(float height, float px) {
                    return smoothstep(16.0, 32.0, px) * smoothstep(0.65, 1.8, height * px);
                }
                // #252: distinguish the large-scale ball curvature from the individual cone faces.
                // Keep a soft reflected fill on the shadow side; do not alter coverage or alpha.
                vec3 lm3dVirusMaterial(vec3 albedo, vec3 n, vec3 macroN, float detail) {
                    const vec3 L = vec3(-0.3815, -0.5220, -0.7629);
                    const vec3 H = vec3(-0.2032, -0.2780, -0.9388);
                    vec3 oldLit = lm3dShade(albedo,n);
                    if (detail <= 0.001) return oldLit;
                    float large = clamp((dot(macroN,L)+0.15)/1.15,0.0,1.0);
                    float face = max(dot(n,L),0.0);
                    float nv = clamp(-n.z,0.0,1.0);
                    float grazing = 1.0-nv;
                    float fresnel = 0.04+0.96*grazing*grazing*grazing*grazing*grazing;
                    float spec = pow(max(dot(n,H),0.0),24.0)*face*0.13;
                    float illumination = 0.16+0.22*large+0.72*face*(0.30+0.70*large);
                    vec3 lin = albedo*albedo;
                    vec3 lit = lin*illumination + vec3(spec+fresnel*(0.018+0.04*large));
                    return mix(oldLit,sqrt(clamp(lit,0.0,1.0)),detail);
                }
                /* #252 a mother virus's own surface (Experimental): darker and heavier than a normal virus, a mottled body with
                 * dark veins (a pattern of the view normal, turning with the spikes) that glow warm with its beat */
                vec3 lm3dMotherSurface(vec3 rgb, vec3 n, float beat, float phase) {
                    float c = cos(phase), s = sin(phase);
                    vec3 q = vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z);
                    float w1 = sin(q.x * 7.0 + sin(q.y * 5.0 + q.z * 4.0) * 1.6) * sin(q.y * 6.5 - q.z * 5.0 + sin(q.x * 4.5) * 1.4);
                    float vein = 1.0 - smoothstep(0.0, 0.16, abs(w1));
                    float mott = 0.5 + 0.5 * sin(q.x * 3.1 + q.y * 2.3 + sin(q.z * 3.7) * 2.0);
                    float rim = 1.0 - clamp(-n.z, 0.0, 1.0);
                    vec3 body = rgb * (0.62 + 0.18 * mott);
                    body = mix(body, body * vec3(0.55, 0.7, 0.8), vein * 0.55);
                    body += vec3(0.35, 0.08, 0.06) * beat * vein * 0.8 + rgb * 0.14 * beat * rim * rim;
                    return clamp(body, 0.0, 1.0);
                }
                vec4 lm3dVirusSurface(vec2 p, float height, float count, float px, float reach, bool shade, out float edge) {
                    const float PI = 3.141592653589793;
                    vec3 baseNormal = lm3dNormal(p);
                    float detail = lm3dVirusDetail(height, px);
                    edge = 1.0 - length(p);${physicalDepth === true ? '\n                    lm3dVirusNearest = 10.0;' : ''}
                    if (detail <= 0.001 || height <= 0.0) return vec4(baseNormal, 1.0);
                    float h = clamp(height, 0.012, 0.22);
                    float baseR = 1.0 - h;
                    float radial = length(p);
                    float aa = 0.5 / max(px, 1.0);
                    reach = max(aa, reach);
                    // The silhouette cannot extend past the unit radius. Skip the cone
                    // loop outside the requested stroke/glow band, including shifted samples.
                    if (radial > 1.0 + reach) return vec4(baseNormal, 1.0 - detail);
                    edge = baseR - radial;
                    if (!shade && edge >= reach) return vec4(baseNormal, 1.0);
                    float pad = edge >= reach ? 0.0 : reach;
                    float nearest = 10.0;
                    vec3 n = baseNormal;
                    float baseDisc = baseR * baseR - dot(p, p);
                    if (baseDisc >= 0.0) {
                        nearest = 2.0 - sqrt(baseDisc);
                        n = vec3(p, nearest - 2.0) / baseR;
                    }
                    float eq = clamp(floor(count + 0.5), 4.0, min(28.0, max(4.0, floor(px * 0.70))));
                    int rings = int(clamp(floor(eq * 0.5 + 0.5), 3.0, 10.0));
                    float phi = radial > 0.00001 ? atan(p.y, p.x) : 0.0;
                    vec2 ray = radial > 0.00001 ? p / radial : vec2(1.0, 0.0);
                    float stepTheta = PI / float(rings);
                    float maxWidth = min(h * 0.85, baseR * stepTheta * 0.44);
                    float minRoot = max(0.1, sqrt(max(baseR * baseR - maxWidth * maxWidth, 0.0)) - 0.004);
                    float minAngle = asin(clamp(radial - maxWidth - pad, 0.0, 1.0));
                    float maxAngle = asin(clamp((radial + maxWidth + pad) / minRoot, 0.0, 1.0));
                    for (int i = 0; i < 10; ++i) {
                        if (i >= rings) break;
                        float theta = (float(i) + 0.5) * stepTheta;
                        float mirror = min(theta, PI - theta);
                        if (mirror < minAngle || mirror > maxAngle) continue;
                        float st = sin(theta), ct = cos(theta);
                        float nc = max(3.0, floor(eq * st + 0.5));
                        float sector = 2.0 * PI / nc;
                        float width = min(min(maxWidth, baseR * sector * st * 0.44), baseR * st * sin(sector * 0.5) * 0.94);
                        float root = max(0.1, sqrt(max(baseR * baseR - width * width, 0.0)) - 0.004);
                        if (radial < max(0.0, root * st - width - pad) || radial > st + width + pad) continue;
                        bool behind = baseDisc >= 0.0 && root * ct > width;
                        if ((!shade || behind) && edge >= reach) continue;
                        float stagger = mod(float(i), 2.0) * 0.5;
                        // Select the nearest cone in the rotating frame, then light its world-space axis.
                        float angle = (floor((phi - lm3dVirusPhase) / sector - stagger + 0.5) + stagger) * sector + lm3dVirusPhase;
                        vec3 axis = vec3(st * cos(angle), st * sin(angle), ct);
                        if (edge < reach)
                            edge = max(edge, lm3dVirusConeRim(ray, axis, root, width) - radial);
                        if (shade && !behind) lm3dVirusCone(p, axis, root, width, nearest, n);
                    }
                    edge = min(edge, 1.0 - radial);
                    float coverage = smoothstep(-aa, aa, edge);
                    float covered = nearest < 9.0 ? 1.0 : 0.0;${physicalDepth === true ? '\n                    lm3dVirusNearest = nearest;' : ''}
                    vec3 blended = mix(baseNormal, n, detail * covered);
                    float bl = dot(blended, blended);
                    return vec4(bl > 0.000001 ? blended * inversesqrt(bl) : baseNormal, mix(1.0, coverage, detail));
                }
`;
        },
        /* Spherical material on an already reserved FX texture. Same turn and lighting as
         * a live cell; no offscreen filter or second texture. Aspect is the original video cover. */
        _lmGlslSpherePicture(): LmGlslPair {
            return {
                vs: `#version 300 es
                precision highp float;
                in vec2 a_unitPosition, i_center;
                in float i_radius, i_alpha;
                in vec4 i_turn;
                in vec2 i_aspect;
                in float i_clipRim;
                uniform vec2 u_viewCenter, u_viewScale;
                uniform float u_pad, u_px;
                out vec2 v_unit;
                flat out vec4 v_turn;
                flat out vec2 v_aspect;
                flat out float v_alpha, v_rpx, v_clipRim;
                void main() {
                    float r = max(i_radius, 0.0001);
                    float extent = r + u_pad;
                    v_unit = a_unitPosition * extent / r;
                    vec2 p = (i_center + a_unitPosition * extent - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
                    v_turn = i_turn; v_aspect = i_aspect; v_alpha = i_alpha; v_rpx = r * u_px; v_clipRim = i_clipRim;
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_unit;
                flat in vec4 v_turn;
                flat in vec2 v_aspect;
                flat in float v_alpha, v_rpx, v_clipRim;
                uniform sampler2D u_pic;
                uniform vec4 u_tintR, u_tintG, u_tintB;
                out vec4 fragColor;
                ${this._lmGlsl3d()}
                void main() {
                    vec3 n = lm3dNormal(v_unit);
                    vec2 q = lm3dToMaterial(v_turn.xyz, n).xy / v_aspect;
                    float qr = length(q);
                    if (v_clipRim > 0.0 && qr > v_clipRim) q *= v_clipRim / qr;
                    vec2 uv = q * 0.5 + 0.5;
                    vec4 c = texture(u_pic, uv);
                    float edge = clamp(v_rpx * (1.0 - length(v_unit)) + 0.4, 0.0, 1.0);
                    float a = c.a * v_alpha * edge;
                    if (a <= 0.001) discard;
                    vec3 rgb = v_turn.w > 0.5 ? clamp(c.rgb / max(c.a, 0.00001), 0.0, 1.0) : c.rgb;
                    vec3 shaded = lm3dShade(rgb, n);
                    if (u_tintR.w > 0.5) {
                        shaded = clamp(vec3(dot(u_tintR.xyz, shaded), dot(u_tintG.xyz, shaded), dot(u_tintB.xyz, shaded)), 0.0, 1.0);
                    }
                    fragColor = vec4(shaded, a);
                }`
            };
        },
        _lmGlslVirusStar(): string {
            return `                /*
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
`;
        },
        /* #252: volumetric cone-projection shader for removed viruses, sharing _lmGlsl3d,
         * _lmGlsl3dVirus and _lmGlslVirusStar with _lmGlslCell(true) while supporting
         * independent fade opacity on body fill (u_pass < 0.5) and vivid stroke/glow (u_pass >= 0.5). */
        _lmGlslRemovedVirus(): LmGlslPair {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                uniform float u_px;
                uniform vec2 u_center;
                uniform float u_radius;
                uniform float u_virusStrokeWidth;
                uniform float u_virusGlowEnabled;
                uniform float u_virusGlowSize;
                uniform vec2 u_glowShift;
                out vec2 v_off;
                void main() {
                    float glowPad = u_virusGlowEnabled > 1.5
                        ? 1.5 * max(u_virusGlowSize, 0.0) / max(u_px, 0.0001)
                        : (u_virusGlowEnabled > 0.5 ? max(u_virusGlowSize, 0.0) : 0.0);
                    float extra = max(u_virusStrokeWidth * 0.5, 0.0) + glowPad +
                        length(u_glowShift) + 2.0 / max(u_px, 0.0001);
                    v_off = a_unitPos * (u_radius + extra);
                    vec2 clipPos = (u_center + v_off - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);
                }`,
                // i18n-ok: GLSL fragment shader (not UI copy)
                fs: `#version 300 es
                precision highp float;
                in vec2 v_off;
                uniform float u_px;
                uniform float u_radius;
                uniform vec4 u_fill;
                uniform vec4 u_stroke;
                uniform vec4 u_glow;
                uniform float u_virusStrokeWidth;
                uniform float u_virusSpikesEnabled;
                uniform float u_virusSpikesRatio;
                uniform float u_virusPhase;
                uniform float u_virusSpikesSize;
                uniform float u_virusGlowEnabled;
                uniform float u_virusGlowSize;
                uniform vec2 u_glowShift;
                uniform float u_pass;
                out vec4 fragColor;
                const float TAU = 6.28318530717958647692;
                ${this._lmGlslErf()}
                ${this._lmGlsl3d()}
                ${this._lmGlsl3dVirus()}
                ${this._lmGlslVirusStar()}
                void main() {
                    float radial = length(v_off);
                    float aa = max(fwidth(radial), 0.0001);
                    float lm3dR = max(u_radius, 0.0001);
                    lm3dVirusPhase = u_virusPhase;
                    float lm3dPx = u_radius * u_px;
                    float lm3dH = u_virusSpikesEnabled > 0.5 ? max(u_virusSpikesSize, 0.0) / lm3dR : 0.0;
                    float lm3dCount = floor(max(u_radius - 2.0, 0.0) * max(u_virusSpikesRatio, 0.001));
                    float lm3dDetail = lm3dVirusDetail(lm3dH, lm3dPx);
                    float lm3dEdge = 1.0 - radial / lm3dR;
                    float halfStroke = max(u_virusStrokeWidth * 0.5, 0.0);
                    bool hasVirusGlow = u_virusGlowEnabled > 0.5 && u_virusGlowEnabled < 1.5 && u_virusGlowSize > 0.0;
                    bool hasStrokeShadow = u_virusGlowEnabled > 1.5 && u_glow.a > 0.0;
                    float glowWorldPad = hasStrokeShadow
                        ? 1.5 * max(u_virusGlowSize, 0.0) / max(u_px, 0.0001)
                        : (hasVirusGlow ? max(u_virusGlowSize, 0.0) : 0.0);
                    float lm3dReach = (halfStroke + aa + glowWorldPad) / lm3dR;
                    float bodyCoverage = 1.0 - smoothstep(u_radius - aa, u_radius + aa, radial);
                    vec3 lm3dN = lm3dNormal(v_off / lm3dR);
                    vec4 lm3dV = vec4(lm3dN, 1.0);
                    bool needShade = u_pass < 0.5 && bodyCoverage > 0.0;
                    if (lm3dDetail > 0.001) {
                        lm3dV = lm3dVirusSurface(v_off / lm3dR, lm3dH, lm3dCount, lm3dPx, lm3dReach, needShade, lm3dEdge);
                        bodyCoverage *= lm3dV.w;
                    }
                    float shadeDetail = smoothstep(2.5, 5.0, lm3dPx);
                    if (u_pass < 0.5) {
                        float bodyAlpha = clamp(u_fill.a, 0.0, 1.0) * bodyCoverage;
                        if (bodyAlpha <= 0.001) discard;
                        vec3 bodyRgb = mix(u_fill.rgb, lm3dVirusMaterial(u_fill.rgb, lm3dV.xyz, lm3dN, lm3dDetail), shadeDetail);
                        fragColor = vec4(bodyRgb, bodyAlpha);
                        return;
                    }
                    float strokeCoverage = 0.0;
                    float glowCoverage = 0.0;
                    if (u_virusStrokeWidth > 0.0 || hasVirusGlow || hasStrokeShadow) {
                        float strokeRadius = virusStarRadius(v_off, u_radius);
                        float strokeDistance = abs(radial - strokeRadius);
                        if (u_virusStrokeWidth > 0.0) {
                            strokeCoverage = 1.0 - smoothstep(max(halfStroke - aa, 0.0), halfStroke + aa, strokeDistance);
                            if (lm3dDetail > 0.001) {
                                float projectedStroke = 1.0 - smoothstep(max(halfStroke - aa, 0.0), halfStroke + aa, abs(lm3dEdge) * lm3dR);
                                strokeCoverage = mix(strokeCoverage, projectedStroke, lm3dDetail);
                            }
                        }
                        if (hasVirusGlow || hasStrokeShadow) {
                            vec2 glowLocal = v_off - u_glowShift;
                            float glowDistance = abs(length(glowLocal) - virusStarRadius(glowLocal, u_radius));
                            float glowEdge = lm3dEdge;
                            if (lm3dDetail > 0.001 && dot(u_glowShift, u_glowShift) > 0.00000001) {
                                lm3dVirusSurface(glowLocal / lm3dR, lm3dH, lm3dCount, lm3dPx, lm3dReach, false, glowEdge);
                            }
                            if (hasVirusGlow) {
                                float classicGlow = 1.0 - smoothstep(halfStroke, halfStroke + u_virusGlowSize, glowDistance);
                                if (lm3dDetail > 0.001) {
                                    float projectedGlow = 1.0 - smoothstep(halfStroke, halfStroke + u_virusGlowSize, abs(glowEdge) * lm3dR);
                                    glowCoverage = mix(classicGlow, projectedGlow, lm3dDetail) * (1.0 - strokeCoverage);
                                } else {
                                    glowCoverage = classicGlow * (1.0 - strokeCoverage);
                                }
                            } else {
                                float distPx = (lm3dDetail > 0.001
                                    ? mix(glowDistance, abs(glowEdge) * lm3dR, lm3dDetail)
                                    : glowDistance) * u_px;
                                float halfStrokePx = halfStroke * u_px;
                                if (u_virusGlowSize <= 0.001) {
                                    glowCoverage = 1.0 - smoothstep(max(halfStrokePx - 0.5, 0.0), halfStrokePx + 0.5, distPx);
                                } else {
                                    float sg = u_virusGlowSize * 0.5;
                                    float gk = 1.0 / (sg * 1.41421356);
                                    glowCoverage = clamp(0.5 * (lmErf((halfStrokePx - distPx) * gk) + lmErf((halfStrokePx + distPx) * gk)), 0.0, 1.0);
                                }
                            }
                        }
                    }
                    float strokeAlpha = clamp(u_stroke.a, 0.0, 1.0) * strokeCoverage;
                    float glowAlpha = clamp(u_glow.a, 0.0, 1.0) * glowCoverage;
                    vec3 shadedStroke = mix(u_stroke.rgb, lm3dShade(u_stroke.rgb, lm3dN), shadeDetail);
                    vec3 strokeRgb = mix(u_stroke.rgb, shadedStroke, 0.35);
                    vec3 premultiplied = u_glow.rgb * glowAlpha;
                    float outAlpha = glowAlpha;
                    premultiplied = strokeRgb * strokeAlpha + premultiplied * (1.0 - strokeAlpha);
                    outAlpha = strokeAlpha + outAlpha * (1.0 - strokeAlpha);
                    if (outAlpha <= 0.001) discard;
                    fragColor = vec4(premultiplied / max(outAlpha, 0.00001), outAlpha);
                }`
            };
        },
        /* GLSL of the cell / virus program: the PixiJS body mesh (render-pixi-cells.js). sphere (#222
         * Legend 3D): the variant of the 3D Graphics setting, composed from the same source: an
         * orientation per instance (a_orient: x, y, z of the turn, w 1 for a lit ball), the skin
         * sampled from the turned ball (a print on both sides: the back shows the picture mirrored,
         * one continuous seam at the material's equator, so no part of the ball is left blank) and
         * the composed body lit (_lmGlsl3d). A virus (w 2) uses the volumetric spiked surface
         * and its projected exterior (_lmGlsl3dVirus, #252). Without it the source is the classic one, unchanged
         * (the inserts below are empty). */
        // #252: experimental opaque wall triangles. Same normalization and physical
        // depth convention as the opt-in sphere fragment shader. No gameplay caller.
        _lmGlslPhysicalWall(): LmGlslPair {
            return {
                vs: `#version 300 es
                precision highp float;
                in vec4 a_physicalPos;
                uniform vec3 u_physicalWallView;
                out float v_light;
                void main() {
                    gl_Position=vec4(a_physicalPos.x*u_physicalWallView.x,
                        -a_physicalPos.y*u_physicalWallView.y,
                        -2.0*a_physicalPos.z*u_physicalWallView.z,1.0);
                    v_light=a_physicalPos.w;
                }`,
                fs: `#version 300 es
                precision highp float;
                in float v_light;
                uniform vec3 u_physicalWallColor;
                out vec4 fragColor;
                void main(){fragColor=vec4(sqrt(clamp(u_physicalWallColor*u_physicalWallColor*v_light+0.006,0.0,1.0)),1.0);}`
            };
        },
        _lmGlslCell(sphere?: boolean, physicalDepth?: boolean) {
            var S = sphere === true, add = function (s: string): string { return S ? s : ''; };
            // #252: explicit offline opaque-circle variant. The ordinary programs remain
            // byte-identical; mixed transparency, contours, viruses and labels are not enabled.
            var depth = function (s: string): string { return S && physicalDepth === true ? s : ''; };
            var gx = S ? 'lm3dGx' : 'skinGx', gy = S ? 'lm3dGy' : 'skinGy';
            return {
                vs: `#version 300 es

                precision highp float;

                in vec2 a_unitPos;
                in vec2 a_cellPos;
                in float a_radius;
                in vec4 a_color;
                in float a_skinLayer;
                in float a_skinAlpha;
                in float a_z;${add(`
                in vec4 a_orient;`)}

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
                 * The virus glow is the shadow of its stroke: moved by the cell shadow
                 * offsets when Cell shadows are on (world units; 0 otherwise, also for the
                 * WebGL batch, which never sets it). The quad of a virus grows by it.
                 */
                uniform vec2 u_glowShift;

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
                flat out float v_isVirus;${add(`
                flat out vec4 v_orient;
                flat out float v_crackSeed;
                flat out vec3 v_tear;`)}${depth(`
                flat out float v_depthCenterY;`)}

                void main() {
                    float isVirus =
                        a_skinLayer < -1.5
                            ? 1.0
                            : 0.0;

                    float quadRadius =
                        a_radius +
                        isVirus *
                        (u_virusExtraRadius + length(u_glowShift)) +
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
                        isVirus;${add(`

                    /* #252 section 6: a stretch is packed above the ball's w (+ 4 * (axis step * 16 + level)),
                     * the fragment stage reads the w alone (a body without one: the same bits as a_orient) */
                    float lm3dSc0 = floor(a_orient.w * 0.25);
                    /* #252 section 7: the ball's crack seed (0 .. 7) is packed above the stretch, in steps of 4096 of that
                     * same count (4 * 4096 in w); a body without one reads the stretch alone. Bit 2048 of the count marks
                     * a split piece's launch (its tear seam, #252 section 8) */
                    float lm3dSd = max(floor(lm3dSc0 / 4096.0), 0.0);
                    float lm3dSr = lm3dSc0 - 4096.0 * lm3dSd;
                    float lm3dTf = floor(lm3dSr / 2048.0);
                    float lm3dSc = lm3dSr - 2048.0 * lm3dTf;
                    v_crackSeed = lm3dSd;
                    v_tear = vec3(0.0);
                    v_orient = vec4(a_orient.xyz, a_orient.w - 4.0 * lm3dSc0);`)}${depth(`
                    v_depthCenterY = a_cellPos.y - u_viewCenter.y;`)}

                    vec2 worldPos =
                        a_cellPos +
                        v_localWorld;${add(`
                    /* the stretched body: it keeps its length along the axis (so the quad and every culling bound
                     * hold) and narrows across it by up to 0.3 (_LM3D_STRETCH_MAX); the fragment stage still sees
                     * the unit circle (v_localWorld), so the surface, light and edge follow the squeeze */
                    if (lm3dSc > 0.5 && isVirus < 0.5) {
                        float lm3dLv = lm3dSc - 16.0 * floor(lm3dSc / 16.0);
                        float lm3dAn = floor(lm3dSc / 16.0) * 0.02454369;
                        vec2 lm3dAx = vec2(cos(lm3dAn), sin(lm3dAn));
                        v_tear = vec3(lm3dAx, lm3dTf * lm3dLv);
                        float lm3dAl = dot(v_localWorld, lm3dAx);
                        worldPos = a_cellPos + lm3dAx * lm3dAl + (v_localWorld - lm3dAx * lm3dAl) * (1.0 - 0.3 * lm3dLv / 15.0);
                    }`)}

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
                }`,
                fs: `#version 300 es

                precision highp float;
                precision highp sampler2DArray;

                in vec4 v_color;
                in vec2 v_localWorld;

                flat in float v_skinLayer;
                flat in float v_skinAlpha;
                flat in float v_radius;
                flat in float v_isVirus;${add(`
                flat in vec4 v_orient;
                flat in float v_crackSeed;
                flat in vec3 v_tear;`)}${depth(`
                flat in float v_depthCenterY;
                // tan(pitch), sec(pitch), inverse shared depth span in world units
                uniform vec3 u_physicalDepth;`)}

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

                uniform vec2 u_glowShift;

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
                    float packedRgb =
                        floor(
                            packedValue
                        );

                    float red =
                        floor(
                            packedRgb /
                            65536.0
                        );

                    packedRgb -=
                        red *
                        65536.0;

                    float green =
                        floor(
                            packedRgb /
                            256.0
                        );

                    float blue =
                        packedRgb -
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

${this._lmGlslVirusStar().trimEnd()}
${add(this._lmGlsl3d() + this._lmGlsl3dVirus(physicalDepth === true))}
                void main() {
                    /*
                     * The skin's texture coordinate gradients (uv = local / radius
                     * * 0.5 + 0.5), taken here in uniform control flow, before any
                     * discard: the skin layers have mip levels (#141 item 5) and
                     * are sampled with these (textureGrad), so a skin far smaller
                     * on screen than its layer is filtered from the level of its
                     * size instead of shimmering.
                     */
                    vec2 skinGx =
                        dFdx(
                            v_localWorld
                        ) *
                        (
                            0.5 /
                            max(
                                v_radius,
                                0.0001
                            )
                        );
                    vec2 skinGy =
                        dFdy(
                            v_localWorld
                        ) *
                        (
                            0.5 /
                            max(
                                v_radius,
                                0.0001
                            )
                        );${add(`
                    /* #222: the view normal of the ball, the turned skin coordinates and their
                     * gradients (uniform control flow, before any discard) */
                    vec3 lm3dN = lm3dNormal(v_localWorld / max(v_radius, 0.0001));
                    vec3 lm3dMat = lm3dToMaterial(v_orient.xyz, lm3dN);
                    vec2 lm3dUv = lm3dMat.xy * 0.5 + 0.5;
                    vec2 lm3dGx = dFdx(lm3dUv);
                    vec2 lm3dGy = dFdy(lm3dUv);
                    /* #252: device pixels per world unit (a virus's detail level) */
                    float lm3dPxW = 1.0 / max(fwidth(v_localWorld.x), 0.000001);`)}${depth(`
                    // Projected centre y = cos(pitch)*groundY - sin(pitch)*radius.
                    // Invert it at height radius, then add the front surface of the ball.
                    float d = v_depthCenterY * u_physicalDepth.x + v_radius * u_physicalDepth.y;
                    d += sqrt(max(0.0, v_radius*v_radius - dot(v_localWorld,v_localWorld)));
                    gl_FragDepth = clamp(0.5 - d*u_physicalDepth.z, 0.0, 1.0);`)}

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

${add(`
                        vec4 lm3dV = vec4(lm3dN, 1.0);
                        lm3dVirusPhase = v_orient.x;
                        float lm3dR = max(v_radius, 0.0001);
                        float lm3dH = u_virusSpikesEnabled > 0.5 ? max(u_virusSpikesSize, 0.0) / lm3dR : 0.0;
                        /* a mother virus (w 2.25 + 0.5 * its beat): its spikes breathe with the beat */
                        float lm3dMom = v_orient.w > 2.2 ? clamp((v_orient.w - 2.25) * 2.0, 0.0, 1.0) : -1.0;
                        if (lm3dMom >= 0.0) lm3dH *= 1.0 + 0.25 * lm3dMom;
                        float lm3dCount = floor(max(v_radius - 2.0, 0.0) * max(u_virusSpikesRatio, 0.001));
                        float lm3dPx = v_radius * lm3dPxW;
                        float lm3dDetail = v_orient.w > 1.5 ? lm3dVirusDetail(lm3dH, lm3dPx) : 0.0;
                        float lm3dEdge = 1.0 - radial / lm3dR;
                        float lm3dReach = (max(u_virusStrokeWidth * 0.5, 0.0) + aa +
                            (u_virusGlowEnabled > 0.5 ? max(u_virusGlowSize, 0.0) : 0.0)) / lm3dR;
                        if (lm3dDetail > 0.001) {
                            lm3dV = lm3dVirusSurface(v_localWorld / lm3dR, lm3dH, lm3dCount,
                                lm3dPx, lm3dReach, bodyCoverage > 0.0 && u_glowPass < 0.5, lm3dEdge);
                            bodyCoverage *= lm3dV.w;
                        }
`)}${depth(`
                        // Opaque ordinary virus body only. Do not assign physical spike
                        // depth to painted outlines, halos or translucent materials.
                        if (lm3dDetail > 0.001 && v_skinLayer >= -2.5 &&
                            v_color.a >= 0.999 && u_virusStrokeWidth <= 0.0 &&
                            u_virusGlowEnabled < 0.5 && u_glowPass < 0.5) {
                            if (lm3dVirusNearest >= 9.0 && lm3dDetail >= 0.999) discard;
                            float sphereFront = sqrt(max(0.0,1.0-dot(v_localWorld/lm3dR,v_localWorld/lm3dR)));
                            float hitFront = lm3dVirusNearest < 9.0 ? 2.0-lm3dVirusNearest : 0.0;
                            float centerDepth = v_depthCenterY*u_physicalDepth.x + v_radius*u_physicalDepth.y;
                            float front = mix(sphereFront,hitFront,lm3dDetail)*v_radius;
                            gl_FragDepth = clamp(0.5-(centerDepth+front)*u_physicalDepth.z,0.0,1.0);
                        }
`)}                        float strokeCoverage =
                            0.0;

                        float glowCoverage =
                            0.0;

                        bool hasVirusGlow =
                            u_virusGlowEnabled >
                                0.5 &&
                            u_virusGlowSize >
                                0.0;

                        if (
                            u_virusStrokeWidth >
                                0.0 ||
                            hasVirusGlow
                        ) {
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

                            if (
                                u_virusStrokeWidth >
                                0.0
                            ) {
                                strokeCoverage =
                                    1.0 -
                                        smoothstep(
                                            max(
                                                halfStroke -
                                                aa,
                                                0.0
                                            ),
                                            halfStroke +
                                                aa,
                                            strokeDistance
                                        );
                            }

${add(`
                            if (lm3dDetail > 0.001 && u_virusStrokeWidth > 0.0) {
                                float projectedStroke = 1.0 - smoothstep(max(halfStroke - aa, 0.0),
                                    halfStroke + aa, abs(lm3dEdge) * lm3dR);
                                strokeCoverage = mix(strokeCoverage, projectedStroke, lm3dDetail);
                            }
`)}                            if (
                                hasVirusGlow
                            ) {
                                /* the stroke's shadow, moved by the shadow offsets (u_glowShift) */
                                vec2 glowLocal =
                                    v_localWorld -
                                    u_glowShift;
                                float glowDistance =
                                    abs(
                                        length(
                                            glowLocal
                                        ) -
                                        virusStarRadius(
                                            glowLocal,
                                            v_radius
                                        )
                                    );
${add(`
                                if (lm3dDetail > 0.001) {
                                    float glowEdge = lm3dEdge;
                                    if (dot(u_glowShift, u_glowShift) > 0.00000001)
                                        lm3dVirusSurface(glowLocal / lm3dR, lm3dH, lm3dCount,
                                            lm3dPx, lm3dReach, false, glowEdge);
                                    float classicGlow = 1.0 - smoothstep(halfStroke, halfStroke + u_virusGlowSize, glowDistance);
                                    float projectedGlow = 1.0 - smoothstep(halfStroke, halfStroke + u_virusGlowSize, abs(glowEdge) * lm3dR);
                                    glowCoverage = mix(classicGlow, projectedGlow, lm3dDetail) * (1.0 - strokeCoverage);
                                } else
`)}                                glowCoverage =
                                    (
                                        1.0 -
                                        smoothstep(
                                            halfStroke,
                                            halfStroke +
                                                u_virusGlowSize,
                                            glowDistance
                                        )
                                    ) *
                                    (
                                        1.0 -
                                        strokeCoverage
                                    );
                            }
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
                                floor(
                                    -v_skinLayer -
                                    3.0 +
                                    0.001
                                );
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
                                textureGrad(
                                    u_skinArray2,
                                    vec3(
                                        vUV,
                                        vLayer - 128.0
                                    ),
                                    skinGx,
                                    skinGy
                                ) :
                                textureGrad(
                                    u_skinArray,
                                    vec3(
                                        vUV,
                                        vLayer
                                    ),
                                    skinGx,
                                    skinGy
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

${add(`                        /* #222 / #252: a virus (w 2) is a spiked ball under the same light: its body
                         * and Dying Light picture on the spikes' and body's normals (_lmGlsl3dVirus).
                         * Projected fill, stroke and shifted glow share the same exterior at full
                         * detail; the vivid border remains independent of body alpha (no roll). */
                        vec3 lm3dFillRgb = strokeRgb;
                        if (v_orient.w > 1.5) {
                            premultiplied = lm3dVirusMaterial(premultiplied / max(outAlpha, 0.00001), lm3dV.xyz, lm3dN, v_skinLayer > -2.75 ? lm3dDetail : 0.0) * outAlpha;
                            strokeRgb = mix(strokeRgb, lm3dShade(strokeRgb, lm3dN), 0.35);
                            // The optional inner fill is part of the same spiked material.
                            lm3dFillRgb = lm3dVirusMaterial(lm3dFillRgb, lm3dV.xyz, lm3dN, lm3dDetail);
                            if (lm3dMom >= 0.0) {
                                premultiplied = lm3dMotherSurface(premultiplied / max(outAlpha, 0.00001), lm3dN, lm3dMom, v_orient.x) * outAlpha;
                                lm3dFillRgb = lm3dMotherSurface(lm3dFillRgb, lm3dN, lm3dMom, v_orient.x);
                            }
                        }

`)}                        /*
                         * #275 Simple fill ring (Cell.draw's fill, lmVirusFill): a disc
                         * in the stroke colour at 0.45 inside the body; its share of the
                         * radius is 0.49 x it below the sentinel -2 (a Dying Light
                         * virus: below -3 - its layer), 0 without it.
                         */
                        float lmFillE =
                            -v_skinLayer -
                            2.0;
                        float lmFillR =
                            (lmFillE < 0.75 ? lmFillE : fract(lmFillE)) /
                            0.49 *
                            v_radius;
                        if (
                            lmFillR >
                            0.0
                        ) {
                            float lmFillA =
                                0.45 *
                                (
                                    1.0 -
                                    smoothstep(
                                        lmFillR - aa,
                                        lmFillR + aa,
                                        radial
                                    )
                                ) *
                                bodyCoverage;
                            premultiplied =
                                ${S ? 'lm3dFillRgb' : 'strokeRgb'} *
                                lmFillA +
                                premultiplied *
                                (
                                    1.0 -
                                    lmFillA
                                );
                            outAlpha =
                                lmFillA +
                                outAlpha *
                                (
                                    1.0 -
                                    lmFillA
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
                                ${S ? 'lm3dUv' : `v_localWorld /
                                max(
                                    v_radius,
                                    0.0001
                                ) *
                                0.5 +
                                0.5`};

                            vec4 cSkin =
                                v_skinLayer >= 128.0 ?
                                textureGrad(
                                    u_skinArray2,
                                    vec3(
                                        cUV,
                                        v_skinLayer - 128.0
                                    ),
                                    ${gx},
                                    ${gy}
                                ) :
                                textureGrad(
                                    u_skinArray,
                                    vec3(
                                        cUV,
                                        v_skinLayer
                                    ),
                                    ${gx},
                                    ${gy}
                                );${add(`
                            if (v_orient.w > 0.5) cSkin.rgb = lm3dShade(cSkin.rgb, lm3dN);`)}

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

                    /*
                     * The antialiased edge as Canvas2D's: one screen pixel
                     * wide, centred on the radius (fwidth: world units per
                     * pixel, taken before the discard below); the quad reaches 1.5 px
                     * past the radius, u_contour.y). It faded over the outer
                     * 2.5 % of the radius inside it (smoothstep 0.95-1.0 of
                     * the squared distance): 5 px of blur on a cell of 200 px
                     * radius and a hard edge under 40 px.
                     */
                    float edgeRadial =
                        length(
                            v_localWorld
                        );

                    float edgePx =
                        max(
                            fwidth(
                                edgeRadial
                            ),
                            0.0001
                        );

                    float edgeAlpha =
                        clamp(
                            0.5 +
                            (
                                v_radius -
                                edgeRadial
                            ) /
                            edgePx,
                            0.0,
                            1.0
                        );

                    if (
                        edgeAlpha <=
                        0.0
                    ) {
                        discard;
                    }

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
                            ${S ? 'lm3dUv' : `unitPos *
                            0.5 +
                            0.5`};

                        /* layers from 128 on: the second texture array (_lmSkinBankAdd) */
                        vec4 skinSample =
                            v_skinLayer >= 128.0 ?
                            textureGrad(
                                u_skinArray2,
                                vec3(
                                    skinUV,
                                    v_skinLayer - 128.0
                                ),
                                ${gx},
                                ${gy}
                            ) :
                            textureGrad(
                                u_skinArray,
                                vec3(
                                    skinUV,
                                    v_skinLayer
                                ),
                                ${gx},
                                ${gy}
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

${add(`                    if (v_orient.w > 0.5) {
                        if (v_skinLayer < 0.0) outRgb = lm3dPlainMaterial(outRgb, lm3dMat, v_orient.xyz, lm3dN, v_radius * lm3dPxW);
                        else outRgb = lm3dShade(outRgb, lm3dN);
                    }
                    /* #252 section 7: w 1 + 0.4 * the anti level of the ball (0 .. 1); 0 draws exactly as before */
                    if (v_orient.w > 1.0005 && v_orient.w < 1.5)
                        outRgb = lm3dCracks(outRgb, lm3dMat, clamp((v_orient.w - 1.0) * 2.5, 0.0, 1.0), lm3dCrackSeed(v_color.rgb, v_crackSeed), v_radius * lm3dPxW);
                    /* #252 section 8: the tear seam of a split piece's launch, a thin dark line along the split axis through
                     * the body for about 150 ms (v_tear: the axis and the stretch level while it runs, 0 for any other body) */
                    if (v_tear.z > 3.5 && v_orient.w > 0.5 && v_radius * lm3dPxW > 8.0) {
                        float lm3dTd = abs(dot(lm3dN.xy, vec2(-v_tear.y, v_tear.x)));
                        float lm3dTw = 1.4 / (v_radius * lm3dPxW);
                        outRgb *= 1.0 - 0.7 * smoothstep(3.5, 10.0, v_tear.z) * (1.0 - smoothstep(lm3dTw * 0.4, lm3dTw, lm3dTd));
                    }
`)}                    fragColor =
                        vec4(
                            outRgb,
                            outAlpha *
                            edgeAlpha
                        );
                }`
            };
        },
    });
    window._lmCore_render_pixi_glsl = true;
})();
