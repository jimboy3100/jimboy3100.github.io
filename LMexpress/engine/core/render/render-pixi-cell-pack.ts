// @ts-check
/* render-pixi-cell-pack.js — the jelly and cell packers of the PixiJS cell meshes (their GLSL, capacity
 * and instance writers). Extracted from LMexpress/engine/ogario.v4.js drawRender.
 */
(function () {
    var LM = window.legendmod as LmConnection;
    var application = window.application;
    var drawRender = window.drawRender;
    window._lmMergeDescriptors(drawRender, {
        /*
         * The frame clock of 2-frame sheets (owner 2026-12-15: "every 1 minute", with a short smooth
         * effect), set once per frame by renderFrame from its time: each frame shows 60 s
         * (_skinHalf: the second one), and each switch is a 400 ms fade through the cell's body, the
         * old frame out in the first 200 ms, the new one in over the next 200 ms (_skinFade, 1
         * outside a switch; _lmSkinFrame applies it to sheet frames only). _skinWant2: the second
         * frame is shown now or within 2 s, so it is made before its switch.
         */
        _lmSkinSheetClock(now: number): void {
            var P = 60000, H = 200, t = now % (2 * P);
            if (!(t >= 0)) t = t < 0 ? t + 2 * P : 0;
            var second = t >= P, inSwitch = t % P;
            var fade = 1;
            if (inSwitch < H) {
                second = !second;
                fade = 1 - inSwitch / H;
            } else if (inSwitch < 2 * H) {
                fade = (inSwitch - H) / H;
            }
            this._skinHalf = second;
            this._skinFade = fade;
            this._skinWant2 = second || t >= P - 2000;
        },
        /*
         * The frame of skin url a cell draws now (#74 PX-SKIN-VARIANT-DEMAND 2): the one lookup of the
         * PixiJS circle pack (_lmCellPack), the jelly skin resolver and Canvas2D
         * (application.getCachedSkin). While the sheet clock shows the second frame (_skinHalf) the
         * second frame of a 2-frame sheet ('url_cached3') once it is made, else the first: the cell
         * canvas ('url_cached') or, before it, the picture itself ('url'); the whole picture of a
         * sheet (at least 1.5 x as wide as high, as loadSkin tells sheets) is never drawn, both
         * frames at once: its cell canvas is asked for instead. Returns the cache key of that
         * frame, also its GPU layer key ('url' or 'url_cached3'); _lmSkinFrameNode is its picture
         * (null: none can be drawn yet); _lmSkinFrameFade the switch fade of a sheet frame whose
         * two frames are made (1 for every other skin). app: the application whose cache this is,
         * told what the frame needs (_lmSkinFrameNeed: also that the second frame is wanted now
         * but not made yet); keys: its _lmUrlKeys(url) (built here when not given).
         */
        _lmSkinFrame(url, cache, app, keys) {
            this._lmSkinFrameFade = 1;
            /* an animated skin (GIF, animated WebP, APNG) in our cache, "Animated skins" on: its frame of
             * now (modules/skins/gif-skins.js, loaded the first time one is drawn); until it is ready,
             * or when it cannot be animated, the static picture below */
            if (app && defaultmapsettings.gifSkins && this._lmGifUrl(url)) {
                var G = window.LM && window.LM.skins ? window.LM.skins.gifSkins : undefined;
                var gp = G ? G.frame(url, cache[url], this) : (this._lmGifLoad(), null);
                if (gp && gp.node) {
                    this._lmSkinFrameNode = gp.node;
                    return gp.key;
                }
            }
            var key = keys ? keys.c3 : url + '_cached3';
            var node: LmSkinPic | null | undefined = this._skinHalf ? cache[key] : undefined;
            /* the candidates in order (the second frame, the cell canvas, the picture): the first one
             * that can be drawn (not failed, with a size: a video, an image or a canvas) */
            for (var i = 0; i < 3 && !(node && !node._failed && ((node.videoWidth || 0) > 0 || (node.naturalWidth || 0) > 0 || node.width > 0)); i++) {
                key = url;
                node = i === 0 ? cache[keys ? keys.c : url + '_cached'] : i === 1 ? cache[url] : null;
            }
            node = node || null;
            var ask = node, c3 = keys ? keys.c3 : url + '_cached3';
            /* the loaded picture itself, no cell canvas of it: a sheet's is not drawn (both frames at once) */
            if (node && !node._lmVariant && node === cache[url]) {
                var pw = node.naturalWidth || node.width || 0, ph = node.naturalHeight || node.height || 0;
                if (pw >= 1.5 * ph) node = null;
            } else if (node && this._skinFade < 1 && node._lmVariant && node._lmVariant.sheet && cache[c3]) {
                this._lmSkinFrameFade = this._skinFade;
            }
            if (app && typeof app._lmSkinFrameNeed === 'function') {
                app._lmSkinFrameNeed(url, ask, !!this._skinWant2 && (this._skinHalf ? key === url : !cache[c3]));
            }
            this._lmSkinFrameNode = node;
            return key;
        },
        /*
         * The GPU layer of a skin frame (key and node from _lmSkinFrame) for both packers: the layer
         * the key maps to; none yet: the node is uploaded (-1 until it is up). A key whose layer holds
         * another picture of a skin canvas's variant (one made again at another graphics size, #74
         * PX-SKIN-VARIANT-DEMAND 2): the new canvas is uploaded on its own and takes the key once it
         * is up; the old layer is drawn until then. -1 (cannot be uploaded) is kept.
         */
        /* Whether a skin URL names a video, for both packers and Cell.draw (#115 G09, W9 C2): cached
         * in window._lmVideoUrlCache (one entry per URL, cleared past 2000), so the regex runs once
         * per URL, not per skinned cell and frame. */
        _lmVideoUrl(url: string): boolean {
            var vc: Map<string, boolean> = window._lmVideoUrlCache || (window._lmVideoUrlCache = new Map<string, boolean>());
            var v = vc.get(url);
            if (v === undefined) {
                v = /\.(mp4|webm|ogv)(?:[?#]|$)/i.test(url);
                if (vc.size > 2000) vc.clear();
                vc.set(url, v);
            }
            return v;
        },
        /* Whether a skin URL names an animated picture format (.gif, .webp, .apng; whether it really
         * moves is found when it is decoded), cached per URL as _lmVideoUrl */
        _lmGifUrl(url: string): boolean {
            var gc: Map<string, boolean> = this._lmGifUrlCache || (this._lmGifUrlCache = new Map<string, boolean>());
            var v = gc.get(url);
            if (v === undefined) {
                v = /\.(gif|webp|apng)(?:[?#]|$)/i.test(url);
                if (gc.size > 2000) gc.clear();
                gc.set(url, v);
            }
            return v;
        },
        /* loads modules/skins/gif-skins.js once (window._lmLoader); a failed load is asked again after a minute */
        _lmGifLoad(): void {
            var t = Date.now();
            if (this._lmGifLoadAt && t - this._lmGifLoadAt < 60000) return;
            this._lmGifLoadAt = t;
            var L = window._lmLoader;
            if (!L || typeof L.load !== 'function') return;
            L.load('gifSkins', 'https://www.legendmod.ml/LMexpress/modules/skins/gif-skins.js').catch(function () {
                /* the static pictures stay */
            });
        },
        _lmSkinLayerOf(key, node, own) {
            var layer = this.glSkinMap[key];
            if (!node || node._failed || !(/** @type {number} */ ((node.naturalWidth) as number) > 0 || node.width > 0)) return layer;
            if (layer === -1 && (!this.glSkinNodeMap || this.glSkinNodeMap.get(node) !== -1)) {
                /* A replacement healthy node or fresh context must not stay pinned to a prior negative entry. */
                delete this.glSkinMap[key];
                return this.uploadSkinTexture(key, node, own);
            }
            if (layer === undefined) return this.uploadSkinTexture(key, node, own);
            if (!(layer >= 0) || !node._lmVariant || !this.glSkinNodeMap || this.glSkinNodeMap.get(node) === layer) return layer;
            var next = this.uploadSkinTexture(node, null, own);
            if (!(next >= 0)) return layer;
            this.glSkinMap[key] = next;
            this._lmSkinLayerKey(next, key);
            return next;
        },
        /* the cull pad of the Expanding Land map deformation (it moves cells up to ~700): the
         * Canvas cell pass (renderFrame) and drawCachedFood pad 1000 while it shows; the GL
         * culls pad the same, or a cell deformed onto the screen is left to Canvas2D under GL */
        _lmDeformCullPad() {
            return (this.isLegendWorldMapDeformationVisible && this.isLegendWorldMapDeformationVisible()) ? 1000 : 0;
        },
        /* cell.isInView() widened by pad (the same test LM.prepareJellyCells prepares perimeters by) */
        _lmJellyInView(cell, pad) {
            /* the world owner's test, the one the jelly preparation uses (#253 RP-03: its widened box
             * was copied here); a throw there counts as in view, as the caller's catch did */
            return LM.jellyInView(cell, pad);
        },
        /* GLSL of the jelly fill and perimeter band programs of the PixiJS jelly meshes
         * (render-pixi-cells.js) */
        /* sphere (#222 Legend 3D): the fill variant of the 3D Graphics setting, composed from the same
         * source as _lmGlslCell(true): an orientation per vertex (a_orient, the same for every vertex
         * of a body: x, y, z of the turn, w 1 + 1 / s for a lit ball, 0 for a contour ring; a virus
         * -(1 + 1 / s) with x, y, z its spike height, count and pixel radius: #252 _lmGlsl3dVirus),
         * the skin sampled from the turned fan's membrane within the body's texture
         * radius and the composed fill lit (_lmGlsl3d). Projected virus fill and bands share the
         * same sampled perimeter; the bands keep their programs. Without it
         * the sources are the classic ones, unchanged. */
        _lmGlslJelly(sphere?: boolean, physicalDepth?: boolean) {
            var S = sphere === true, add = function (s: string): string { return S ? s : ''; };
            var depth = function (s: string): string { return S && physicalDepth === true ? s : ''; };
            return {
                fillVs: `#version 300 es
                precision highp float;
                in vec2 a_position;
                in vec2 a_uv;
                in vec4 a_color;
                in float a_skinLayer;
                in float a_skinAlpha;
                in float a_z;${add(`
                in vec4 a_orient;
                flat out vec4 v_orient;
                flat out float v_anti;
                flat out float v_crackSeed;
                out float v_shape;
                out float v_membraneRho;`)}${depth(`
                in vec2 a_physicalBody;
                flat out vec2 v_physicalBody;`)}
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
                        a_skinAlpha;${add(`
                    v_orient = a_orient;
                    // (#252: a virus's fill carries -w: _lm3dJellyPut)
                    // #252 section 7: a lit ball's anti level, in steps of 32 above w (_lm3dJellyPut)
                    // and its per-cell crack seed 0 .. 7 in steps of 1024 above that (w - 1 is below 1024 without it)
                    float lm3dSd = a_orient.w > 0.5 ? floor((a_orient.w - 1.0) / 1024.0) : 0.0;
                    float lm3dW = a_orient.w - 1024.0 * lm3dSd;
                    float lm3dAl = a_orient.w > 0.5 ? floor((lm3dW - 1.0) / 32.0) : 0.0;
                    v_anti = lm3dAl / 31.0;
                    v_crackSeed = lm3dSd;
                    v_shape = abs(lm3dW) - 32.0 * lm3dAl;
                    // #252: the existing fan has one centre UV and a perimeter. Its interpolated radial
                    // fraction reaches 1 on every outline edge, not merely on the outline vertices.
                    vec2 local = a_uv * 2.0 - 1.0;
                    v_membraneRho = a_orient.w < -0.5 ? clamp(-a_orient.w - 1.0, 0.0, 1.0) :
                        (abs(a_orient.w) > 0.5 && dot(local, local) > 0.000000000001 ? 1.0 : 0.0);`)}${depth(`
                    v_physicalBody = a_physicalBody;`)}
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
                out vec4 fragColor;${add(`
                flat in vec4 v_orient;
                flat in float v_anti;
                flat in float v_crackSeed;
                in float v_shape;
                in float v_membraneRho;` + this._lmGlsl3d() + this._lmGlsl3dVirus(physicalDepth === true))}${depth(`
                flat in vec2 v_physicalBody;
                uniform float u_physicalJellyInvSpan;`)}
                void main() {
                    /* the skin's texture coordinate gradients, taken in uniform control flow
                     * (before the branches and the discard): the skin layers have mip levels
                     * and are sampled with these (textureGrad, #141 item 5) */
                    vec2 uvGx = dFdx(v_uv);
                    vec2 uvGy = dFdy(v_uv);${add(`
                    /* #222: the view normal of the ball, the turned skin coordinates and their gradients.
                     * The normal follows the membrane: w - 1 is 1 / (a vertex's distance from the centre
                     * in skin radii), so every outline vertex lies on the ball's rim (_lm3dJellyPut) */
                    vec3 lm3dN = lm3dNormal((v_uv * 2.0 - 1.0) * max(v_shape - 1.0, 0.0));
                    bool lm3dOn = abs(v_orient.w) > 0.5;
                    // #252: a jelly virus (w < 0): xyz its spike height, count and pixel radius
                    bool lm3dVir = v_orient.w < -0.5;
                    // a mother virus (_lm3dJellyPut): z is -(its pixel radius + 0.01 + 0.98 * its beat); beat < 0: a normal virus
                    float lm3dPxV = abs(v_orient.z);
                    float lm3dMomJ = lm3dVir && v_orient.z < 0.0 ? fract(lm3dPxV) / 0.98 : -1.0;
                    vec2 lm3dLocal = v_uv * 2.0 - 1.0;
                    float lm3dLocalLen = length(lm3dLocal);
                    float lm3dRho = clamp(v_membraneRho, 0.0, 1.0);
                    // The fan's radial fraction is monotonic even across a deep dent. Keep the
                    // material angle anchored to its UVs (including Liquid's interior displacement).
                    // The old radial estimate is the degenerate-centre fallback.
                    if (lm3dOn && lm3dLocalLen > 0.000001)
                        lm3dN = lm3dNormal(lm3dLocal * (lm3dRho / lm3dLocalLen));
                    // Smooth radial slope approximation: a compressed section is steeper and a
                    // stretched section flatter. The radius ratio is continuous across fan edges,
                    // unlike a per-triangle derivative, which produces visible radial facets.
                    // Keep the material normal untouched; bound the slope at extreme dents.
                    vec3 lm3dLightN = lm3dN;
                    if (lm3dOn && lm3dLocalLen > 0.000001) {
                        float slope = clamp(lm3dRho / lm3dLocalLen, 0.65, 1.5);
                        lm3dLightN = normalize(vec3(lm3dN.xy * slope, lm3dN.z));
                    }
                    vec3 lm3dMat = lm3dToMaterial(lm3dVir ? vec3(0.0) : v_orient.xyz, lm3dN);
                    vec2 lm3dUv = lm3dMat.xy * 0.5 + 0.5;
                    vec2 lm3dGx = dFdx(lm3dUv);
                    vec2 lm3dGy = dFdy(lm3dUv);`)}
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
                        vec2 uv = ${S ? 'lm3dOn ? lm3dUv : ' : ''}clamp(v_uv, vec2(0.0), vec2(1.0));${add(`
                        vec2 uvGx3 = lm3dOn ? lm3dGx : uvGx;
                        vec2 uvGy3 = lm3dOn ? lm3dGy : uvGy;`)}
                        /* layers from 128 on: the second texture array (_lmSkinBankAdd) */
                        vec4 skin =
                            v_skinLayer >= 128.0 ?
                            textureGrad(
                                u_skinArray2,
                                vec3(
                                    uv,
                                    v_skinLayer - 128.0
                                ),
                                ${S ? 'uvGx3' : 'uvGx'},
                                ${S ? 'uvGy3' : 'uvGy'}
                            ) :
                            textureGrad(
                                u_skinArray,
                                vec3(
                                    uv,
                                    v_skinLayer
                                ),
                                ${S ? 'uvGx3' : 'uvGx'},
                                ${S ? 'uvGy3' : 'uvGy'}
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
${add(`                    if (lm3dVir) {
                        // The spiked surface follows the original membrane coordinates.
                        // The shared projected fan and bands already own the silhouette.
                        lm3dVirusPhase = fract(v_orient.y) * 25.132741228718345;
                        float lm3dEdge;
                        vec4 lm3dV = lm3dVirusSurface(lm3dLocalLen > 0.000001 ? lm3dLocal * (lm3dRho / lm3dLocalLen) : vec2(0.0),
                            v_orient.x, v_orient.y, lm3dPxV, 0.0, true, lm3dEdge);
                        rgb = lm3dVirusMaterial(rgb, lm3dV.xyz, lm3dN, lm3dVirusDetail(v_orient.x,lm3dPxV));
                        if (lm3dMomJ >= 0.0) rgb = lm3dMotherSurface(rgb, lm3dN, clamp(lm3dMomJ, 0.0, 1.0), lm3dVirusPhase);
                    } else if (lm3dOn) {
                        if (v_skinLayer < 0.0) {
                            float radiusPx = 0.5 / max(max(length(uvGx), length(uvGy)), 0.000001);
                            rgb = lm3dPlainMaterial(rgb, lm3dMat, v_orient.xyz, lm3dLightN, radiusPx);
                        } else rgb = lm3dShade(rgb, lm3dLightN);
                        // #252 section 7: anti cracks on the membrane, in body space, as the ball's (rolls and deforms with it)
                        if (v_anti > 0.0)
                            rgb = lm3dCracks(rgb, lm3dMat, v_anti, lm3dCrackSeed(v_color.rgb, v_crackSeed), 0.5 / max(max(length(uvGx), length(uvGy)), 0.000001));
                    }
`)}                    /*
                     * Do not allow completely transparent geometry to poison
                     * the depth buffer.
                     */
                    if (
                        outA <=
                        0.001
                    ) {
                        discard;
                    }${depth(`
                    // Experimental opaque membrane cap. The interpolated fan fraction
                    // follows the deformed outline, including the Liquid displaced centre.
                    // Centre depth and radius are constant per body, independent of UVs.
                    // Do not mix this variant with legacy rank-depth passes in gameplay.
                    gl_FragDepth = gl_FragCoord.z;
                    if (lm3dOn && outA >= 0.999 && v_physicalBody.y > 0.0) {
                        float cap = sqrt(max(0.0, 1.0-lm3dRho*lm3dRho));
                        // The native fan owns the Jelly virus silhouette. Interpolate
                        // its original radial fractions; reuse the lit cone hit when
                        // present, but keep the cap where polygon coverage has no hit.
                        // No second tracing loop or discard of the existing membrane.
                        if (lm3dVir && lm3dVirusNearest < 9.0) {
                            cap = mix(cap, 2.0-lm3dVirusNearest, lm3dVirusDetail(v_orient.x,lm3dPxV));
                        }
                        float front = v_physicalBody.y * cap;
                        gl_FragDepth = clamp(0.5-(v_physicalBody.x+front)*u_physicalJellyInvSpan,0.0,1.0);
                    }`)}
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
        /* A capacity decision is independent for each private jelly array.
         * Observe consecutive packed frames, not wall time or repeated calls
         * in the same frame. Keep the existing minimum and power-of-two growth. */
        _lmJellyCapacityTarget(cap, need, floor, slot, observe) {
            var target = Math.max(cap || floor, floor);
            var windows = this._lmJellyCapacityWindows;
            if (need > cap || !cap) {
                while (target < need) target *= 2;
                if (windows) windows[slot] = undefined;
                return target;
            }
            if (!observe || cap <= floor) return cap;
            var frame = this._glSkinFrame;
            if (!Number.isFinite(frame)) return cap;
            if (!windows) windows = this._lmJellyCapacityWindows = [];
            var w = windows[slot];
            if (need > cap / 4) {
                windows[slot] = undefined;
                return cap;
            }
            if (!w || w.cap !== cap || frame < w.last || frame > w.last + 1) {
                windows[slot] = { cap: cap, first: frame, last: frame, peak: need };
                return cap;
            }
            w.last = frame;
            w.peak = Math.max(w.peak, need);
            if (frame - w.first < 599) return cap;
            target = floor;
            while (target < w.peak * 2) target *= 2;
            windows[slot] = undefined;
            return Math.min(cap, target);
        },
        /* Resize before packing any vertices. Allocate CPU arrays before
         * publishing capacity. An index or draw-table resize invalidates
         * the uploaded prefix even if a subsequent allocation fails. */
        ensureWebGLJellyCapacity(needFill, needStroke, needDraws, needFillIdx, needStrokeIdx, observe) {
            if (!this._lmPixi) return false;
            try {
                var cap = this._lmJellyCapacityTarget(this.glJellyVertexCapacity, needFill, 65536, 0, observe === true);
                if (cap !== this.glJellyVertexCapacity) {
                    var fill = new Float32Array(cap * this.glJellyStride);
                    this.glJellyVertexData = fill;
                    this.glJellyVertexCapacity = cap;
                }
                cap = this._lmJellyCapacityTarget(this.glJellyStrokeVertexCapacity, needStroke, 131072, 1, observe === true);
                if (cap !== this.glJellyStrokeVertexCapacity) {
                    var stroke = new Float32Array(cap * this.glJellyStrokeStride);
                    this.glJellyStrokeVertexData = stroke;
                    this.glJellyStrokeVertexCapacity = cap;
                }
                cap = this._lmJellyCapacityTarget(this.glJellyIndexCapacity, needFillIdx, 196608, 2, observe === true);
                if (cap !== this.glJellyIndexCapacity) {
                    var fillIdx = new Uint32Array(cap);
                    this._glJellyIdxCells = 0;
                    this.glJellyIndexData = fillIdx;
                    this.glJellyIndexCapacity = cap;
                }
                cap = this._lmJellyCapacityTarget(this.glJellyStrokeIndexCapacity, needStrokeIdx, 393216, 3, observe === true);
                if (cap !== this.glJellyStrokeIndexCapacity) {
                    var strokeIdx = new Uint32Array(cap);
                    this._glJellyIdxCells = 0;
                    this.glJellyStrokeIndexData = strokeIdx;
                    this.glJellyStrokeIndexCapacity = cap;
                }
                cap = this._lmJellyCapacityTarget(this.glJellyDrawCapacity, needDraws, 8192, 4, observe === true);
                if (cap !== this.glJellyDrawCapacity) {
                    // Publish the seven parallel arrays together. A failed
                    // allocation must not leave the prefix tables mismatched.
                    var starts = new Int32Array(cap), counts = new Int32Array(cap);
                    var bands = new Int32Array(cap), rings = new Int32Array(cap);
                    var strokeStarts = new Int32Array(cap), fillAt = new Int32Array(cap), strokeAt = new Int32Array(cap);
                    this._glJellyIdxCells = 0;
                    this.glJellyDrawStarts = starts;
                    this.glJellyDrawCounts = counts;
                    this.glJellyDrawBands = bands;
                    this.glJellyDrawRings = rings;
                    this.glJellyDrawStrokeStarts = strokeStarts;
                    this.glJellyFillIdxStarts = fillAt;
                    this.glJellyStrokeIdxStarts = strokeAt;
                    this.glJellyDrawCapacity = cap;
                }
                return true;
            } catch (e) {
                this._glJellyIdxCells = 0;
                delete this._lmJellyCapacityWindows;
                console.error('[WEBGL JELLY] capacity resize failed:', e);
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
        /* #252 section 6: the directional stretch of a jelly body (a launch or merge, _lm3dStretchSet): its perimeter points kept along the axis
         * and narrowed across it by the level's cross-axis scale st.sq, about the centre, in the pulse's scratch array (the same shape the
         * cell program gives an instance body; in place when points is that scratch). Render only, nothing of the cell is written. */
        _lm3dJellyStretch(cell: LmCell, points: LmJellyPacked, st: LmRoll3d): Float64Array {
            var n = cell.points.length, out = this._lm3dJellyPulseXY;
            if (!out || out.length < n * 3) out = this._lm3dJellyPulseXY = new Float64Array(Math.max(n * 3, 384));
            var cx = cell.x, cy = cell.y, ax = st.sax!, ay = st.say!, sq = st.sq!;
            for (var i = 0; i < n; i++) {
                var j = i * 3, x = points[j]! - cx, y = points[j + 1]! - cy, l = x * ax + y * ay;
                out[j] = cx + ax * l + (x - ax * l) * sq;
                out[j + 1] = cy + ay * l + (y - ay * l) * sq;
                out[j + 2] = points[j + 2]!;
            }
            return out;
        },
        /* #252 section 6: a 3D frame's body animation (spawn, split, merge, eat) of a jelly body: its perimeter points scaled by the
         * pulse factor k about the centre, in one scratch array (point i at 3 * i as _lmJellyPacked; the third slot is kept).
         * Render only: Cell.points, its packed cache and the physics are never touched, so the membrane stays as stable. */
        _lm3dJellyPulse(cell: LmCell, points: LmJellyPacked, k: number): Float64Array {
            var n = cell.points.length, out = this._lm3dJellyPulseXY;
            if (!out || out.length < n * 3) out = this._lm3dJellyPulseXY = new Float64Array(Math.max(n * 3, 384));
            var cx = cell.x, cy = cell.y;
            for (var i = 0; i < n; i++) {
                var j = i * 3;
                out[j] = cx + (points[j]! - cx) * k;
                out[j + 1] = cy + (points[j + 1]! - cy) * k;
                out[j + 2] = points[j + 2]!;
            }
            return out;
        },
        /* #252 section 6: the spike height factor of a mother virus's beat on a jelly body (1 + 0.25 * beat as the cell program's; 1 for any other),
         * times the swallow fold of an eaten virus (_virusSwallowFold: its spikes ease in over the eat glide, as on the instance path) */
        _lm3dJellyBeatK(cell: LmCell): number {
            var st = cell._lm3d;
            return (st && st.mz !== undefined && st.f === (this._jellyFrameId || 0) ? 1 + 0.25 * (st.mb || 0) : 1) * _virusSwallowFold(cell);
        },
        /* #252: sample the same sphere/cone radial exterior as lm3dVirusConeRim at the
         * existing Jelly perimeter's directions. Use one scratch array (points followed by
         * at most ten ring descriptors); the third point slot stores its original radial
         * fraction for _lm3dJellyPut. Never modify Cell.points, its packed cache or its radius.
         * The existing fan/band tessellation is shared, so the outline cannot detach from
         * the fill. Lower detail blends the radius back to the original membrane. */
        _lm3dJellyVirusContour(cell: LmCell, points: LmJellyPacked): Float64Array | null {
            if (!cell.isVirus || !cell.points || cell.points.length < 3 || !defaultmapsettings.virusSpikes) return null;
            var rr = cell.size > 0 ? cell.size : 1, ds = defaultSettings;
            var height = Math.max(0, +ds.virusSpikesSize || 0) / rr * this._lm3dJellyBeatK(cell), px = rr * this._lmJellyGlowPx();
            if (!(height > 0) || !(px > 16) || !Number.isFinite(px) || !Number.isFinite(height)) return null;
            var a = Math.min(1, (px - 16) / 16), b = Math.max(0, Math.min(1, (height * px - 0.65) / 1.15));
            var detail = a * a * (3 - 2 * a) * b * b * (3 - 2 * b);
            if (detail <= 0.001) return null;
            var h = Math.max(0.012, Math.min(0.22, height)), base = 1 - h;
            var count = Math.floor(Math.max(rr - 2, 0) * Math.max(0.001, +ds.virusSpikesRatio || 0.46));
            var eq = Math.max(4, Math.min(Math.floor(count + 0.5), 28, Math.max(4, Math.floor(px * 0.70))));
            var rings = Math.max(3, Math.min(10, Math.floor(eq * 0.5 + 0.5)));
            var step = Math.PI / rings, maxWidth = Math.min(h * 0.85, base * step * 0.44);
            var n = cell.points.length, first = n * 3, end = first;
            var out = this._lm3dJellyVirusXY;
            if (!out || out.length < first + 90) out = this._lm3dJellyVirusXY = new Float64Array(Math.max(first + 90, 474));
            // Precompute ring constants once per body, not once per point.
            for (var i = 0; i < rings; i++) {
                var theta = (i + 0.5) * step, st = Math.sin(theta), ct = Math.cos(theta);
                var nc = Math.max(3, Math.floor(eq * st + 0.5)), sector = 2 * Math.PI / nc;
                var width = Math.min(maxWidth, base * sector * st * 0.44, base * st * Math.sin(sector * 0.5) * 0.94);
                var root = Math.max(0.1, Math.sqrt(Math.max(0, base * base - width * width)) - 0.004);
                var center = root * st;
                if (Math.max(st, center + width) <= base) continue;
                var ex = Math.max(width * Math.abs(ct), 0.00001), tip = (1 - root) * st;
                var tx = tip > ex ? ex * ex / tip : 0, ty = tip > ex ? width * Math.sqrt(Math.max(0, 1 - (ex / tip) * (ex / tip))) : 0;
                out[end++] = sector; out[end++] = (i % 2) * 0.5; out[end++] = st;
                out[end++] = center; out[end++] = width; out[end++] = ex;
                out[end++] = tx; out[end++] = ty; out[end++] = tip > ex ? tip - tx : 0;
            }
            var cx = cell.x, cy = cell.y;
            for (i = 0; i < n; i++) {
                var k = i * 3, x = points[k]! - cx, y = points[k + 1]! - cy;
                if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) return null;
                var phi = Math.atan2(y, x), rim = base;
                for (var j = first; j < end; j += 9) {
                    var sec = out[j]!, stagger = out[j + 1]!, ts = out[j + 2]!, ce = out[j + 3]!;
                    var wi = out[j + 4]!, e = out[j + 5]!, txr = out[j + 6]!, tyr = out[j + 7]!, dxr = out[j + 8]!;
                    var delta = phi - (Math.floor(phi / sec - stagger + 0.5) + stagger) * sec;
                    var cos = Math.cos(delta), sin = Math.abs(Math.sin(delta));
                    if (cos <= 0) continue;
                    var cw = cos * wi, se = sin * e, cs = ce * sin;
                    var A = cw * cw + se * se, disc = A - cs * cs;
                    if (disc >= 0) rim = Math.max(rim, (ce * cos * wi * wi + e * wi * Math.sqrt(disc)) / Math.max(A, 1e-12));
                    var denom = tyr * cos + dxr * sin;
                    if (tyr > 0 && denom > 1e-8) {
                        var hit = tyr * ts / denom;
                        if (hit * cos >= ce + txr) rim = Math.max(rim, hit);
                    }
                }
                var rho = 1 - detail * (1 - Math.min(1, rim));
                out[k] = cx + x * rho; out[k + 1] = cy + y * rho; out[k + 2] = rho;
            }
            return out;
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
            /* Liquid physics (#126): the interior lags behind the membrane (the centre vertex,
             * and with it the skin's centre, moved by 0.4 of the slot's displacement: at most
             * 0.06 of the skin across), the rim is lighter where the material gathers and darker
             * on the other side (about 20 % at a displacement of 0.15 of the radius; at most 0.3,
             * world-state.js _lmLqK.maxOffset; never below 0.8), and the centre up to 18 %
             * lighter with the pressure. Only a cell holding a Liquid slot
             * (world-state.js liquidContour: mx, my, mp); never a virus or ejected mass, and a
             * video skin (skinAlpha -2) keeps its mapping (no centre offset). */
            var lq = cell._lmLq;
            if (lq && lq.cell === cell && !cell.isVirus && !cell.isEjected && (lq.mx !== 0 || lq.my !== 0 || lq.mp !== 0)) {
                var lqR = cell.size > 1 ? cell.size : 1;
                var lqK = 0.2 / (0.15 * lqR);
                o = start * stride;
                if (skinAlpha !== -2) {
                    d[o] += lq.mx * lqR * 0.4;
                    d[o + 1] += lq.my * lqR * 0.4;
                }
                var lqC = 1 + 0.18 * (lq.mp < 1 ? lq.mp : 1);
                d[o + 4] = Math.min(1, r * lqC);
                d[o + 5] = Math.min(1, g * lqC);
                d[o + 6] = Math.min(1, b * lqC);
                for (i = 0; i < n; i++) {
                    o += stride;
                    var lqF = 1 + lqK * ((points[i * 3] - cx) * lq.mx + (points[i * 3 + 1] - cy) * lq.my);
                    if (lqF < 0.8) lqF = 0.8;
                    d[o + 4] = Math.min(1, r * lqF);
                    d[o + 5] = Math.min(1, g * lqF);
                    d[o + 6] = Math.min(1, b * lqF);
                }
            }
            return start;
        },
        /*
         * Index lists for the drawn cells from..to-1 (from: the first whose point
         * or band count differs from the uploaded indices; the ones before keep
         * theirs). Returns the ranges to upload and the totals to draw.
         */
        _lmJellyBuildIndices(
            from,
            to,
            reuse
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
            var out = reuse || {
                fillFrom: 0, strokeFrom: 0, fillTo: 0, strokeTo: 0,
                fillTotal: 0, strokeTotal: 0
            };
            out.fillFrom = fi;
            out.strokeFrom = si;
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
            toFill,
            normalsReady,
            lit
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
                !this.glJellyNormX || !this.glJellyNormY ||
                this.glJellyNormX.length < n || this.glJellyNormY.length < n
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
                var nextX = new Float32Array(cap), nextY = new Float32Array(cap);
                this.glJellyNormX = nextX;
                this.glJellyNormY = nextY;
                normalsReady = false;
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
            // The caller can reuse normals only for the next band of the
            // same cell and packed points within this synchronous packing pass.
            if (!normalsReady) {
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
                            ((
                                    i -
                                    1 +
                                    n
                                ) %
                                n
                            ) * 3;
                        var nextO =
                            ((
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
            /* #222 Legend 3D: in a frame the 3D fill draws, a band of a ball (lit: how much of the light,
             * 1 the skin border, 0.35 a virus stroke, 0 a glow) takes the ball's light at its rim (the
             * shader's lm3dShade for a normal on the horizon: ambient 0.30, wrapped Lambert x 0.62,
             * rim 0.05; per vertex on the CPU, no other program); else the colour as given */
            var l3 = lit && lit > 0 && this._lm3dOnF && this._lm3dOnF === this._glSkinFrame ? lit : 0;
            var cr = r, cg = g, cb = b;
            var projectedVirus = cell.isVirus && points === this._lm3dJellyVirusXY && innerOffset < 0;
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
                if (l3) {
                    var nl = (-0.3815 * nx[e]! - 0.5220 * ny[e]! + 0.3) / 1.3, kd = 0.30 + 0.62 * (nl < 0 ? 0 : nl > 1 ? 1 : nl);
                    cr = r + (Math.sqrt(Math.min(1, r * r * kd + 0.05)) - r) * l3;
                    cg = g + (Math.sqrt(Math.min(1, g * g * kd + 0.05)) - g) * l3;
                    cb = b + (Math.sqrt(Math.min(1, b * b * kd + 0.05)) - b) * l3;
                }
                // A very thick projected virus stroke may reach the centre, but must not
                // turn the inner edge inside out or draw a new disconnected polygon.
                var inner = projectedVirus ? Math.max(innerOffset, -(epx - cell.x) * nx[e]! - (epy - cell.y) * ny[e]!) : innerOffset;
                d[o] = epx + nx[e] * inner + offX;
                d[o + 1] = epy + ny[e] * inner + offY;
                d[o + 2] = cr;
                d[o + 3] = cg;
                d[o + 4] = cb;
                d[o + 5] = innerA;
                d[o + 6] = z;
                o +=
                    stride;
                d[o] = epx + nx[e] * outerOffset + offX;
                d[o + 1] = epy + ny[e] * outerOffset + offY;
                d[o + 2] = cr;
                d[o + 3] = cg;
                d[o + 4] = cb;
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
            _isParty,
            skinArrayAtStart
        ) {
            /* one scratch result, reused per cell (the batch reads it before resolving the
             * next cell and keeps no reference): no allocation per visible cell per frame */
            var result = this._lmJellySkinRes || (this._lmJellySkinRes = {
                requested: false, layer: -1, alpha: 1.0, arrayChanged: false, video: false, canvasOnly: false, anim: false
            });
            result.requested = false;
            result.layer = -1;
            result.alpha = 1.0;
            result.arrayChanged = false;
            result.video = false;
            result.canvasOnly = false;
            result.anim = false;
            /* Check the same effective appearance that the skin lookup uses. */
            var _lk = cell && (cell._lmOwnProxy || cell);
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
                !_lk || !_lk.targetNick ||
                !String(_lk.targetNick).trim()
            ) {
                return result;
            }
            /* The same lookup as Canvas2D, the teamboard and the WebGL cell batch
             * (application.customSkinKey: team list skins, chat socket skins, the cell's own
             * URL, vanilla skins, and the cache key loadSkin really used); no own skin: the
             * Dying Light skin while it is on (lmWorldSkinKey, as Cell.draw). */
            var skinUrl = lmWorldSkinKey(cell,
                /* MB-R02: a cell with _lmProfileSkin and no skin URL explicitly chose no skin;
                 * skip the nick-based lookup to prevent inheriting another player's skin */
                (_lk._lmProfileSkin && !_lk.skin) ? null :
                application.customSkinKey(_lk.targetNick, _lk.color, _lk.skin, false, !!(_lk.isPlayerCell || _lk.isPlayerCellMulti),
                    _lk._lmProfileSkin ? _lk._lmSrvSkin : null));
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
                this._lmVideoUrl(skinUrl)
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
                var _fzLsJ = window.clientProfiler && window.clientProfiler.freeze, _fzLsJTok = 0;
                try { if (_fzLsJ && (_fzLsJ.diagnosticOnly || _fzLsJ.on) && _fzLsJ.enterScope) _fzLsJTok = _fzLsJ.enterScope(53, 0); } catch (eSc) { }
                try {
                application.loadSkin(
                    application.customSkinsCache,
                    skinUrl,
                    undefined,
                    true
                );
                } finally { try { if (_fzLsJTok && _fzLsJ && _fzLsJ.leaveScope) _fzLsJ.leaveScope(_fzLsJTok); } catch (eScEnd) { } }
            }
            /*
             * The frame and its layer as the instanced path (_lmSkinFrame: 'url' the first frame,
             * 'url_cached3' the second of an animated skin; _lmSkinLayerOf: uploaded lazily if
             * the key is not in glSkinMap yet).
             */
            application._lmTouchSkin(skinUrl);
            /* #222: an animated skin keeps the upright mapping on its ball (3D frames only) */
            if (this._lm3dOnF && this._lm3dOnF === this._glSkinFrame && defaultmapsettings.gifSkins) result.anim = this._lmGifUrl(skinUrl);
            var activeKey = this._lmSkinFrame(skinUrl, application.customSkinsCache, application, application._lmUrlKeys(skinUrl));
            var layer = this._lmSkinLayerOf(activeKey, this._lmSkinFrameNode, !!(cell.isPlayerCell || cell.isPlayerCellMulti));
            if (!(layer >= 0) && activeKey !== skinUrl && this.glSkinMap[skinUrl] >= 0) {
                layer = this.glSkinMap[skinUrl];
            }
            /* -1 = the loaded skin could not be uploaded (tainted, e.g. agar.io custom skins
             * loaded without CORS): only Canvas2D can draw it, like a video skin. No skin array
             * (it failed in this GPU context, _lmSkinGpuNo, or is not made yet): the same, as
             * _lmCellPack's noSkins, not a body without its skin (#229 F5) */
            if (!(layer >= 0) && (this.glSkinMap[activeKey] === -1 || !this.glSkinArray)) {
                result.canvasOnly = true;
            }
            /*
             * The texture array is only created again by _lmGlSkinArrayMake (context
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
            /* a 2-frame sheet at its frame switch (_lmSkinFrame: 1 for any other skin) */
            result.alpha *= this._lmSkinFrameFade;
            return result;
        },
        /* The eat pulse of a body (Expanding Land, setting eatPulse): its drawn radius is
         * cell.size times this, 1 + _EAT_PULSE_MAGNITUDE * t * t with t from 1 at the eat to 0
         * _EAT_PULSE_DURATION ms later (cell._eatPulseTime). Viruses do not pulse (but a mother virus in 3D); an expired
         * pulse is cleared. Cell.draw (Canvas2D), the WebGL cell batch and the multibox rings
         * use it, so a ring follows the body it is drawn around. A jelly perimeter does not
         * pulse: its ring stays at cell.size. */
        _lmEatPulseK(cell, now) {
            /* #252 mother virus (_lm3dMother): a 3D frame's beat of at most _LM3D_MOTHER_K; any other virus does not pulse */
            if (cell.isVirus) {
                var mst = cell._lm3d;
                return cell._eatPulseTime && mst && mst.mz !== undefined && this._lm3dOnF && this._lm3dOnF === this._glSkinFrame ? 1 + _LM3D_MOTHER_K * (mst.mb || 0) : 1;
            }
            if (!cell._eatPulseTime) return 1;
            /* #252 section 6: a running 3D animation of a real event (spawn, split, merge) in a 3D frame */
            if (cell._lm3dAnK) {
                var ak = this._lm3dOnF && this._lm3dOnF === this._glSkinFrame ? _lm3dAnimK(cell, now) : 0;
                if (ak > 0) return ak;
                cell._lm3dAnK = 0;
            }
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
            if (typeof lmCellSkinFades === 'function') return lmCellSkinFades(cell);
            return ((defaultmapsettings.transparentSkins && !(cell.isPlayerCell && !defaultmapsettings.myTransparentSkin)) ||
                (cell.isPlayerCell && defaultmapsettings.myTransparentSkin)
            ) && defaultSettings.skinsAlpha < 0.99;
        },
        /* #253 A4-D02: the look of one pack, the one read of its settings for the cell and the jelly batch (both read
         * the cell contour and the virus stroke, glow and glow colour; the cell batch also the spikes and the quad's
         * extra radius). One record kept on the renderer, filled again at each pack (no allocation per frame). */
        _lmPackLook() {
            var L = this._lmPackLk || (this._lmPackLk = { contour: 0, stroke: 0, spikesSize: 0, spikesRatio: 0.46, glow: 0, extraRadius: 2, glowRGB: [0, 0, 0] });
            /* Cell contours: half the Canvas2D line width (20) of the stroke that replaces the body fill of every
             * cell but viruses (0: off) */
            L.contour = defaultmapsettings.cellContours ? 10 : 0;
            L.stroke = Math.max(0, Number(defaultSettings.virusStrokeSize) || 0);
            L.spikesSize = Math.max(0, Number(defaultSettings.virusSpikesSize) || 0);
            L.spikesRatio = Math.max(0.001, Number(defaultSettings.virusSpikesRatio) || 0.46);
            L.glow = defaultmapsettings.virusGlow ? Math.max(0, Number(defaultSettings.virusGlowSize) || 0) : 0;
            /* the unit quad must include the complete outer glow */
            L.extraRadius = Math.max(2, L.stroke * 0.5 + L.glow + 2);
            L.glowRGB = this.parseWebGLOverlayColor(defaultSettings.virusGlowColor, defaultSettings.virusStrokeColor || '#33ff33');
            return L;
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
                    var _vGlRid = typeof lmRawCellId === 'function' ? lmRawCellId(cell.id) : (Number(cell.id) % 4294967296);
                    var _vGlEpoch = application._lmAudioState ? application._lmAudioState().epoch : undefined;
                    void application.playSound(application.virusSoundurl, cell.x, cell.y, { family: 'virusPop', priority: 85, cooldownMs: 300, dedupKey: 'vir:' + _vGlRid, obsAt: virusSoundNow, epoch: _vGlEpoch });
                }
            }
            if (defaultmapsettings.virusFeedSound && cell._virusSoundMass && rawVirusMass > cell._virusSoundMass) {
                var _vfNow = Date.now();
                if (!cell._virusFeedSoundAt || _vfNow - cell._virusFeedSoundAt > 300) {
                    cell._virusFeedSoundAt = _vfNow;
                    if (typeof application.playVirusFeedSound === 'function') void application.playVirusFeedSound(cell.x, cell.y, cell.id);
                }
            }
            cell._virusSoundMass = rawVirusMass;
            /* normal-virus / mother-virus class and colours (cell-labels.js, #275) */
            lmVirusMother(cell, rawVirusMass);
            if (defaultmapsettings.virColors && (LM.play || LM._lmUnitPlaying)) {
                out[0] = application.setVirusColor(cell.size);
                out[1] = application.setVirusStrokeColor(cell.size);
            } else {
                out[0] = cell.virusColor || defaultSettings.virusColor || '#33ff33';
                out[1] = cell.virusStroke || defaultSettings.virusStrokeColor || out[0];
            }
            return out;
        },
        /* #256 RP-01: the GPU bodies a successful pack accepted (_webglRendered set), in the order of
         * its cellsArray. The later passes of the same frame over the same array (the opponent bands,
         * the label pass) walk these instead of the whole world and its rejected cells. Valid only for
         * that array in that frame (_glSkinFrame); an aborted or newer attempt drops it, and the passes
         * keep their own per-cell checks, so a reader sees exactly the cells the full walk would.
         * One reused array: no allocation per frame, no reference kept past the next pack. */
        _lmGpuListOpen() {
            this._lmGpuLSrc = null;
            this._lmGpuLN = 0;
            return this._lmGpuL || (this._lmGpuL = []);
        },
        _lmGpuListClose(src, n) {
            var L = this._lmGpuL;
            if (L && L.length > n) L.length = n;
            this._lmGpuLN = n;
            this._lmGpuLSrc = src;
            this._lmGpuLAt = this._glSkinFrame;
        },
        _lmGpuListDrop() {
            this._lmGpuLSrc = null;
            this._lmGpuLN = 0;
            if (this._lmGpuL) this._lmGpuL.length = 0;
        },
        /* #256 PERF256-R02: no candidate of a jelly count outlives the attempt that made it (an aborted
         * pack, a failed or refused scene, a Classic frame after Jelly); the reused arrays are emptied, not
         * replaced, so the next count writes into them again (one length read when already empty) */
        _lmJCandDrop() {
            var C = this._lmJCandC, I = this._lmJCandI;
            if (C && C.length) C.length = 0;
            if (I && I.length) I.length = 0;
        },
        /* the accepted bodies of cells in this frame (their count: _lmGpuLN), or null: walk cells (a
         * different array, another frame, or no successful pack) */
        _lmGpuListFor(cells) {
            return this._lmGpuLSrc === cells && this._lmGpuLAt === this._glSkinFrame && this._lmGpuL ? this._lmGpuL : null;
        },
        /* Both cell batch writers must fall back atomically. Keep this on
         * the cold failure path rather than allocating closures every frame. */
        _lmAbortCellBatch(cellsArray, prefix) {
            if (prefix !== undefined) this._glJellyIdxCells = prefix;
            /* no accepted body of this attempt is reused (#256 RP-01), and no candidate of its jelly count is
             * kept for a fallback that may never pack a jelly frame again (#253 ROOT-RENDER-02: the reused
             * arrays are emptied, not replaced) */
            this._lmGpuListDrop();
            this._lmJCandDrop();
            for (var i = 0; i < cellsArray.length; i++) {
                var cell = cellsArray[i];
                if (!cell) continue;
                cell._webglRendered = false;
                if (cell._webglCellIdx !== undefined) cell._webglCellIdx = undefined;
                if (cell._webglZ !== undefined) cell._webglZ = undefined;
            }
            /* nor any video candidate of its cells (#244 R244-11) */
            if (typeof this._lmVidCandDrop === 'function') this._lmVidCandDrop();
            return -1;
        },
        /* The jelly packer of the PixiJS jelly meshes: the fill and band vertices of
         * every jelly body (glJellyVertexData, glJellyStrokeVertexData), the index lists that changed
         * (_lmJellyBuildIndices), _webglRendered / _webglZ; this._lmJellyU: the index range, view scale and
         * draw count of the frame. 1, 0 when no body is drawn, -1 when the frame goes to Canvas2D (every
         * flag reset). */
        _lmJellyPack(cellsArray) {
                /* PixiJS (#74 C3): see _lmCellPack */
                var _pxJPack = this._lmPixi, _pxJSlotCell = !!(_pxJPack && this._lmPxOrd), _jAlphaOrd = false;
                if (_pxJPack) { _pxJPack['packSlot'] = false; _pxJPack['packOrd'] = false; }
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
                /* the same read as the cell batch's (_lmPackLook, #253 A4-D02) */
                var _jLook = this._lmPackLook();
                var virusStroke = _jLook.stroke;
                var virusGlow = _jLook.glow;
                var glowRGB = _jLook.glowRGB;
                /* Cell contours: half the Canvas2D line width (0: off) */
                var jellyContour = _jLook.contour;
                /* #275 Virus mass display Simple fill ring: a virus's fill disc is one more band (#276 A2-GFX-02) */
                var _jSimpleFill = lmVirusMassMode(defaultmapsettings.virMassShots) === 3;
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
                /* #256 RP-02 (#253 ROOT-A07): the cells PASS 1 accepts, in the cell order, with their
                 * index in cellsArray (the depth below). PASS 2 writes only these instead of walking
                 * the whole array again and repeating the same type, duplicate, hide-small, widened
                 * view and screen tests (nothing between the two passes changes their inputs). Its own
                 * later tests (an own cell's glow on the overlay, the perimeter, skins, failures) stay.
                 * Two reused arrays: no allocation per frame. */
                var _jcC = this._lmJCandC || (this._lmJCandC = []), _jcI = this._lmJCandI || (this._lmJCandI = []), _jcN = 0;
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
                                (_jellyScreen.on && this._lmCellCulled(jellyCountCell, _jellyScreen))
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
                        return this._lmAbortCellBatch(cellsArray);
                    }
                    var n = jellyCountCell.points.length;
                    needFill += n + 1;
                    needFillIdx += n * 3;
                    if (jellyContour && !jellyCountCell.isVirus) {
                        needFill += n * 2;
                        needFillIdx += n * 6;
                    }
                    needDraws++;
                    /* Every outline/glow is a two-vertex, six-index band
                     * per point. Preserve the existing conservative skin
                     * estimate even if a skin is not ready to draw. */
                    var bandsNeeded = jellyCountCell.isVirus
                        ? (virusStroke > 0 ? 1 : 0) + (virusGlow > 0 ? 1 : 0) + (_jSimpleFill ? 1 : 0)
                        : (showSkins && !jellyCountCell.isEjected &&
                            (jellyCountCell.targetNick || jellyCountCell.skin) ? 1 : 0);
                    needStroke += n * 2 * bandsNeeded;
                    needStrokeIdx += n * 6 * bandsNeeded;
                    /* #256 RP-02: a cell this count accepts (and its index in cellsArray) */
                    _jcC[_jcN] = jellyCountCell;
                    _jcI[_jcN++] = jellyCountIndex;
                }
                /* (no reference kept past the cells of this frame) */
                if (_jcC.length > _jcN) { _jcC.length = _jcN; _jcI.length = _jcN; }
                var _fzJCap = window.clientProfiler && window.clientProfiler.freeze, _fzJCapTok = 0, _fzJCapOk = false;
                try { if (_fzJCap && (_fzJCap.diagnosticOnly || _fzJCap.on) && _fzJCap.enterScope) _fzJCapTok = _fzJCap.enterScope(54, 0); } catch (eSc) { }
                try {
                _fzJCapOk = !!this.ensureWebGLJellyCapacity(
                    needFill,
                    needStroke,
                    needDraws,
                    needFillIdx,
                    needStrokeIdx,
                    true
                );
                } finally { try { if (_fzJCapTok && _fzJCap && _fzJCap.leaveScope) _fzJCap.leaveScope(_fzJCapTok); } catch (eScEnd) { } }
                if (!_fzJCapOk) {
                    return this._lmAbortCellBatch(cellsArray);
                }
                /* #222 Legend 3D: the fill's orientations, in a frame the 3D fill draws (_lm3dPrep) */
                var _l3o = this._lm3dOnF && this._lm3dOnF === this._glSkinFrame ? this._lm3dJelly(this.glJellyVertexCapacity) : null;
                this
                    ._glJellyVertexCount =
                    0;
                this
                    ._glJellyStrokeVertexCount =
                    0;
                var jellyDrawCount =
                    0;
                /* the bodies this pack accepts, in the cell order (#256 RP-01, _lmGpuListOpen) */
                var _gpuL = this._lmGpuListOpen(), _gpuN = 0;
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
                 * The array is only replaced by _lmGlSkinArrayMake (context restore);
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
                /* #256 RP-02: the cells PASS 1 accepted (_jcC, _jcI), in the cell order */
                for (
                    var _jcK = 0;
                    _jcK <
                        _jcN;
                    _jcK++
                ) {
                    var jellyIndex =
                        _jcI[_jcK] as number;
                    var cell =
                        _jcC[_jcK] as LmCell;
                    this._glJellyOffX = 0;
                    this._glJellyOffY = 0;
                    /* a glowing own cell: cell.draw draws it on the overlay (_lmCellGlow) */
                    if (cell._lmGlowFg > 0 && cell._lmGlowFg === this._glSkinFrame) {
                        continue;
                    }
                    if (
                        !cell.points ||
                        cell.points.length <
                            3
                    ) {
                        return this._lmAbortCellBatch(cellsArray, Math.min(jellyIdxValid, jellyDrawCount));
                    }
                    if (_jellyDeform) {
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
                        if (typeof lmCellBodyTint === 'function') bodyHex = lmCellBodyTint(cell, bodyHex);
                        strokeHex =
                            bodyHex;
                    }
                    /*
                     * Never let a malformed/missing/zero-alpha color make a GPU body
                     * completely disappear; preserve valid intrinsic alpha (< 1)
                     * to match Canvas2D fillStyle opacity.
                     */
                    var bodyFallbackHex =
                        cell.isVirus
                            ? '#33ff33'
                            : '#808080';
                    var _jRgba = typeof lmColorRgba === 'function' ? lmColorRgba(bodyHex) : undefined;
                    if (
                        typeof bodyHex !==
                            'string' ||
                        !bodyHex.trim() ||
                        (_jRgba !== undefined
                            ? (!_jRgba || !(_jRgba[3] > 0))
                            : bodyHex.trim().toLowerCase() === 'transparent')
                    ) {
                        bodyHex =
                            bodyFallbackHex;
                        _jRgba = null;
                    }
                    /*
                     * Parsed colours are cached on the cell, keyed by their
                     * inputs, so the jelly path does not allocate two arrays
                     * per cell per frame. The arrays are only read below.
                     */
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
                        cell._jellyBodyA = _jRgba && _jRgba[3] > 0 && _jRgba[3] < 1 ? _jRgba[3] : 1;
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
                        typeof cell._jellyBodyA === 'number' && cell._jellyBodyA < 1
                            ? cell._jellyBodyA
                            : 1.0;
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
                        bodyAlpha *=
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
                        bodyAlpha *=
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
                        return this._lmAbortCellBatch(cellsArray, Math.min(jellyIdxValid, jellyDrawCount));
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
                        /* PixiJS (#74 C3): a canvas of its own in an ordered frame (_lmCellPack) */
                        if (_pxJSlotCell) {
                            cell._lmFgLab = this._glSkinFrame;
                            if (_pxJPack) _pxJPack['packSlot'] = true;
                            continue;
                        }
                        if (skinRes.video && this._lmPixiVideoCan && this._lmPixiVideoCan()) {
                            videoIncomplete = true;
                            continue;
                        }
                        if (_pxJPack) _pxJPack['packSlot'] = true;
                        return this._lmAbortCellBatch(cellsArray, Math.min(jellyIdxValid, jellyDrawCount));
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
                            return this._lmAbortCellBatch(cellsArray, Math.min(jellyIdxValid, jellyDrawCount));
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
                    var _l3v0 = _l3o ? this._glJellyVertexCount : 0;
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
                            return this._lmAbortCellBatch(cellsArray, Math.min(jellyIdxValid, jellyDrawCount));
                        }
                    }
                    var fillAlpha = dlVirusLayer >= 0 ? bodyAlpha * LM_DL_VIRUS_A : skinRes.alpha;
                    var packedSkinAlpha = nativeVideo ? -2 : Math.max(0, Math.min(1, fillAlpha));
                    /* #252 section 6: the 3D pulse (spawn, split, merge, eat) swells the body and its skin together */
                    if (_l3o && cell.isVirus && cell._lmMotherVirus === true) this._lm3dRoll(cell);
                    if (_l3o && cell._eatPulseTime) {
                        var _jPk = this._lmEatPulseK(cell, Date.now());
                        if (_jPk !== 1 && _jPk > 0.05 && Number.isFinite(_jPk)) {
                            points = this._lm3dJellyPulse(cell, points, _jPk);
                            if (!nativeVideo) textureRadius *= _jPk;
                        }
                    }
                    /* the launch or merge stretch of a lit ball (a squeezed perimeter, the sphere follows it as a dented membrane) */
                    if (_l3o && !cell.isVirus && !cell.isEjected) {
                        var _jSt = this._lm3dRoll(cell);
                        if (this._lm3dStretchSet(cell, _jSt) > 0) points = this._lm3dJellyStretch(cell, points, _jSt);
                    }
                    // Only the active 3D variant projects this render-only perimeter. All subsequent
                    // virus bands consume the exact same points (including the shifted glow).
                    var virusContour = _l3o && cell.isVirus ? this._lm3dJellyVirusContour(cell, points) : null;
                    if (virusContour) points = virusContour;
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
                    if (_l3o) this._lm3dJellyPut(_l3o, _l3v0, fillStart, this._glJellyVertexCount, cell, !cell.isVirus, nativeVideo || skinRes.anim === true, this.glJellyVertexData, this.glJellyStride, textureRadius, virusContour);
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
                            /* With cell shadows the glow is the stroke's shadow: Cell.draw keeps the
                             * shadow offsets under it (_lmPixiVirusGlowShift). The band moves by them
                             * and goes half a depth step behind the body (between it and the cell
                             * before), so the body still covers it, as the shadow under the stroke. */
                            var _jgShift = this._lmPixiGlowAt || (this._lmPixiGlowAt = [0, 0]);
                            this._lmPixiVirusGlowShift(_jgShift, this._lmJellyGlowPx());
                            var _jgOx = this._glJellyOffX || 0, _jgOy = this._glJellyOffY || 0;
                            var _jgMoved = _jgShift[0] !== 0 || _jgShift[1] !== 0;
                            this._glJellyOffX = _jgOx + _jgShift[0];
                            this._glJellyOffY = _jgOy + _jgShift[1];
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
                                    _jgMoved && cellsArray.length > 1 ? z + 0.445 / (cellsArray.length - 1) : z
                                );
                            this._glJellyOffX = _jgOx;
                            this._glJellyOffY = _jgOy;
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
                                    z,
                                    false,
                                    jellyBands > 0,
                                    0.35
                                );
                        }
                        /*
                         * #275 Simple fill ring (#276 A2-GFX-02): the fill disc of the shared
                         * lmVirusFill radius in the stroke colour at 0.45, over the border, as
                         * Cell.draw and the classic body shader draw it. A band of a circle of half
                         * that radius (centred, in the direction of each perimeter point: the same
                         * point count, so the band indices hold) from its centre to its edge.
                         */
                        if (_jSimpleFill) {
                            var _jFillR = lmVirusFill(cell.size, ~~(cell.size * cell.size / 100), cell._lmMotherVirus === true);
                            if (_jFillR > 0) {
                                var _jHalf = _jFillR * 0.5;
                                var _jDisc = this._lmJellyDiscXY;
                                if (!_jDisc || _jDisc.length < pointCount * 3) _jDisc = this._lmJellyDiscXY = new Float64Array(Math.max(pointCount * 3, 384));
                                for (var _jdi = 0; _jdi < pointCount; _jdi++) {
                                    var _jdx = points[_jdi * 3]! - cell.x, _jdy = points[_jdi * 3 + 1]! - cell.y;
                                    var _jdl = Math.sqrt(_jdx * _jdx + _jdy * _jdy);
                                    var _jda = _jdl > 0 ? _jHalf / _jdl : 0;
                                    if (!_jda) { _jdx = Math.cos(_jdi / pointCount * Math.PI * 2); _jdy = Math.sin(_jdi / pointCount * Math.PI * 2); _jda = _jHalf; }
                                    _jDisc[_jdi * 3] = cell.x + _jdx * _jda;
                                    _jDisc[_jdi * 3 + 1] = cell.y + _jdy * _jda;
                                    _jDisc[_jdi * 3 + 2] = _jHalf;
                                }
                                jellyBands += this
                                    .writeWebGLJellyStrokeBand(
                                        cell,
                                        _jDisc,
                                        -_jHalf,
                                        _jHalf,
                                        strokeRGB[0],
                                        strokeRGB[1],
                                        strokeRGB[2],
                                        0.45,
                                        0.45,
                                        z,
                                        false,
                                        false,
                                        0
                                    );
                            }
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
                                z,
                                false,
                                jellyRing > 0,
                                1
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
                    _gpuL[_gpuN++] = cell;
                    if (!cell.isVirus && typeof cell._jellyBodyA === 'number' && cell._jellyBodyA < 0.99) {
                        if (_pxJSlotCell) {
                            if (_pxJPack) _pxJPack['packOrd'] = true;
                        } else {
                            _jAlphaOrd = true;
                        }
                    }
                    cell._webglZ =
                        z;
                }
                /* (the deformation offset the walk over every cell ended with: 0 unless its last
                 * cell was written, #256 RP-02) */
                if (_jcN === 0 || _jcI[_jcN - 1] !== cellsArray.length - 1) {
                    this._glJellyOffX = 0;
                    this._glJellyOffY = 0;
                }
                if (videoIncomplete) {
                    if (_pxJPack) _pxJPack['packSlot'] = true;
                    return this._lmAbortCellBatch(cellsArray, Math.min(jellyIdxValid, jellyDrawCount));
                }
                if (!_pxJSlotCell && _jAlphaOrd && _pxJPack && this._lmPixiOrdOk && this._lmPixiOrdOk()) {
                    _pxJPack['packOrd'] = true;
                    return this._lmAbortCellBatch(cellsArray, Math.min(jellyIdxValid, jellyDrawCount));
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
                    this._lmGpuListClose(cellsArray, _gpuN);
                    return 0;
                }
                /*
                 * Indices of the cells that differ from the uploaded ones (all
                 * of them after a resize or context restore).
                 */
                var _fzJIdx = window.clientProfiler && window.clientProfiler.freeze, _fzJIdxTok = 0, idxRange;
                try { if (_fzJIdx && (_fzJIdx.diagnosticOnly || _fzJIdx.on) && _fzJIdx.enterScope) _fzJIdxTok = _fzJIdx.enterScope(54, 0); } catch (eSc) { }
                try {
                idxRange =
                    this._lmJellyBuildIndices(
                        Math.min(
                            jellyIdxValid,
                            jellyDrawCount
                        ),
                        jellyDrawCount,
                        this._lmJellyU && this._lmJellyU.idx
                    );
                } finally { try { if (_fzJIdxTok && _fzJIdx && _fzJIdx.leaveScope) _fzJIdx.leaveScope(_fzJIdxTok); } catch (eScEnd) { } }
                var JU = this._lmJellyU || (this._lmJellyU = { idx: idxRange, viewScale: 1, draws: 0 });
                JU.idx = idxRange;
                JU.viewScale = jellyViewScale;
                JU.draws = jellyDrawCount;
                this._lmGpuListClose(cellsArray, _gpuN);
                return 1;
        },
        /* The fixed-circle instance writer of the PixiJS body mesh (jelly off): the 10 floats of
         * every GPU cell into data (at most max), _webglRendered / _webglZ as the batch sets them,
         * and the uniform values of the frame in this._lmCellU. The count, or -1 when the whole
         * frame must go to Canvas2D (every cell flag reset). noSkins: the backend has no skin
         * layers (PixiJS before P2): a skinned cell aborts (_lmPackNoSkin). Used by drawPixiCellScene. */
        _lmCellPack(cellsArray, data, max, noSkins) {
            this._lmPackNoSkin = false;
            /* PixiJS (#74 PX-04a/B41 C3): a cell whose skin or video only Canvas2D can draw (a
             * tainted skin, skins before the arrays exist, a video PixiJS cannot take or still
             * waiting for its first frame) is no reason for a whole Canvas2D frame. In an
             * ordered frame it is left out of the batch and gets a canvas of its own in its place
             * of the cell order (_lmFgLab: _lmPixiOrdPass, _lmPixiSlotAdd; Cell.draw paints it
             * whole there); in another frame P.packSlot asks drawPixiCellScene for the ordered
             * one. An ordered frame sets P.packSlot too: it tells whether the ordered gate hint
             * of _lmPixiCanScene was still needed (#115 G01). */
            var _pxPack = this._lmPixi, _pxSlotCell = !!(_pxPack && this._lmPxOrd), _cAlphaOrd = false;
            if (_pxPack) { _pxPack['packSlot'] = false; _pxPack['packOrd'] = false; }
            /* #222 Legend 3D: each instance's orientation, in a frame the 3D bodies draw (_lm3dPrep);
             * still: this cell's skin is animated (its frames keep the upright mapping) */
            var _l3 = this._lm3dOnF && this._lm3dOnF === this._glSkinFrame ? this._lm3dCells(max) : null, _l3still = false;
            var count =
                0;
            /* the bodies this pack accepts, in the cell order (#256 RP-01, _lmGpuListOpen) */
            var _gpuL = this._lmGpuListOpen(), _gpuN = 0;
            var viewScale =
                this.scale ||
                1;
            /* Atomic hybrid rendering: never mix ordinary Canvas2D cells with
             * WebGL cells in the same frame. The WebGL canvas is a separate DOM
             * layer, so partial fallback destroys global size-based z-order. */
            /* the array is only replaced by _lmGlSkinArrayMake (context restore); layers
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
            /* the look, read as the jelly batch reads it (_lmPackLook, #253 A4-D02) */
            var _packLook = this._lmPackLook();
            var _virusStrokeWidth = _packLook.stroke;
            var _virusSpikesSize = _packLook.spikesSize;
            var _virusSpikesRatio = _packLook.spikesRatio;
            var _virusGlowSize = _packLook.glow;
            var _virusExtraRadius = _packLook.extraRadius;
            var _virusGlowRGB = _packLook.glowRGB;
            /*
             * One time sample for the complete GPU batch.
             *
             * Do not call Date.now() separately for every cell.
             */
            var _eatPulseRenderNow =
                Date.now();
            var isPlaying = lmOwnColorPlaying();
            /* PixiJS: the screen cull of the Canvas2D cell pass (_lmCellOffScreen: body, rings, hats,
             * indicator and labels). A cell this box leaves out but that pass keeps (its centre a few
             * radii or a nick off the screen) was painted whole on #canvas: with cell contours its
             * stroke counted as bridge ink, a full #canvas upload every frame for pixels nobody sees
             * (#74 gate 5, circles + contours). Such a cell is packed, as the jelly batch does; the
             * WebGL batch keeps its box. */
            var _pxCull = _pxPack && typeof this._lmCellCullFrame === 'function' ? this._lmCellCullFrame() : null;
            if (_pxCull && !_pxCull.on) _pxCull = null;
            for (
                var i = 0;
                i < cellsArray.length;
                i++
            ) {
                var cell =
                    cellsArray[i];
                if (_l3) _l3still = false;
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
                    if (!_pxCull || this._lmCellCulled(cell, _pxCull)) continue;
                }
                /* Resolve video only through the canonical skin lookup below. */
                /* Never silently truncate the sorted array at 2000 instances. */
                if (count >= max) {
                    return this._lmAbortCellBatch(cellsArray);
                }
                /*
                 * Every GPU cell receives a valid RGB body color.
                 *
                 * Do not use `parsed || fallback`, because black is the valid
                 * integer value 0x000000 and would incorrectly be replaced.
                 */
                var colorHex;
                var strokeHex;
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
                    /* no colour yet: grey and the avatar below, as Cell.draw (a null or ''
                     * colour is the fallback there, not a grey colour) */
                    colorHex =
                        cell.color;
                    if (isPlaying) {
                        colorHex =
                            lmOwnBodyColor(cell) ||
                            colorHex;
                        /* Opponent colours do not replace the body colour (one colour per
                         * player, as on Canvas2D); Cell.draw adds them as a ring. */
                    }
                    /* No colors / Simplified cell colors (as the Canvas2D path) */
                    colorHex = lmBodyColorOverride(cell) || colorHex;
                    if (typeof lmCellBodyTint === 'function') colorHex = lmCellBodyTint(cell, colorHex);
                    strokeHex =
                        colorHex;
                }
                /* a missing, transparent or invalid colour: Cell.draw paints the gradient avatar
                 * (_getFallbackGradient, owner decision D1), so the GPU body gets it as its skin
                 * layer below (viruses and ejected mass keep the grey, as in Canvas2D) */
                var _avatar = false;
                var _colorAlpha = 1;
                if (
                    typeof colorHex !==
                    "string"
                ) {
                    colorHex =
                        cell.isVirus ? "#33ff33" : "#808080";
                    _avatar = !cell.isVirus;
                }
                // Same raw colour as last frame: reuse the validated value
                // instead of re-running trim/lowercase/regex per frame.
                else if (
                    colorHex ===
                    cell._gpuColorRaw
                ) {
                    colorHex =
                        cell._gpuColorValid;
                    _avatar = cell._gpuColorFb === true;
                    _colorAlpha = typeof cell._gpuColorAlpha === 'number' ? cell._gpuColorAlpha : 1;
                }
                else {
                    cell._gpuColorRaw =
                        colorHex;
                    colorHex =
                        colorHex.trim();
                    var _cRgba = typeof lmColorRgba === 'function' ? lmColorRgba(colorHex) : undefined;
                    var _gpuColorLower =
                        colorHex
                            .toLowerCase()
                            .replace(
                                /\s+/g,
                                ""
                            );
                    if (
                        !colorHex ||
                        (_cRgba !== undefined
                            ? (!_cRgba || !(_cRgba[3] > 0))
                            : (_gpuColorLower === "transparent" || /^rgba\([^)]*,0(?:\.0+)?\)$/.test(_gpuColorLower)))
                    ) {
                        colorHex =
                            cell.isVirus ? "#33ff33" : "#808080";
                        _avatar = !cell.isVirus;
                        _colorAlpha = 1;
                    } else if (_cRgba && _cRgba[3] < 1) {
                        _colorAlpha = _cRgba[3];
                    }
                    cell._gpuColorValid =
                        colorHex;
                    cell._gpuColorFb = _avatar;
                    cell._gpuColorAlpha = _colorAlpha;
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
                    cell._colorBad = _parsedColor < 0;
                    cell._colorInt =
                        cInt;
                    cell._colorStr =
                        colorHex;
                }
                if (cell._colorBad === true) _avatar = true;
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
                    !_avatar && _colorAlpha > 0 && _colorAlpha < 1
                        ? _colorAlpha
                        : 1.0;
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
                /* A provisional main observation may not yet have the owner's name. */
                var _lk = cell._lmOwnProxy || cell;
                if (
                    _showSkins &&
                    !cell.isVirus &&
                    !cell.isEjected &&
                    /* no name, no skin: the same rule as getCustomSkin / Cell.draw */
                    _lk.targetNick &&
                    String(_lk.targetNick).trim()
                ) {
                    /* The same lookup as Canvas2D and the teamboard (getCustomSkin): chat socket
                     * skins first, then the cell's own URL and vanilla skins, and the cache key
                     * loadSkin really used. This copy had its own lookup that missed those, so
                     * such skins showed only in frames drawn by Canvas2D. No own skin: the Dying
                     * Light skin while it is on (lmWorldSkinKey, as Cell.draw). */
                    var skinUrl = lmWorldSkinKey(cell,
                        /* MB-R02: empty profile skin = no skin; skip nick-based fallback */
                        (_lk._lmProfileSkin && !_lk.skin) ? null :
                        application.customSkinKey(_lk.targetNick, _lk.color, _lk.skin, false, !!(_lk.isPlayerCell || _lk.isPlayerCellMulti),
                            _lk._lmProfileSkin ? _lk._lmSrvSkin : null));
                    if (skinUrl && noSkins) {
                        /* the backend has no skin layers yet (PixiJS, before P2) */
                        if (_pxSlotCell) {
                            cell._lmFgLab = this._glSkinFrame;
                            if (_pxPack) _pxPack['packSlot'] = true;
                            continue;
                        }
                        if (_pxPack) _pxPack['packSlot'] = true;
                        this._lmPackNoSkin = true;
                        return this._lmAbortCellBatch(cellsArray);
                    }
                    if (skinUrl) {
                        var isVideo = typeof skinUrl === 'string' && this._lmVideoUrl(skinUrl);
                        if (_l3) _l3still = isVideo || (!!defaultmapsettings.gifSkins && typeof skinUrl === 'string' && this._lmGifUrl(skinUrl));
                        var mappedLayer = -1;
                        var activeKey = skinUrl;
                        if (isVideo) {
                            if (!defaultmapsettings.videoSkins) {
                                mappedLayer = -1;
                            } else {
                                if (!this._lmPixiVideoCan || !this._lmPixiVideoCan()) {
                                    if (_pxSlotCell) {
                                        cell._lmFgLab = this._glSkinFrame;
                                        if (_pxPack) _pxPack['packSlot'] = true;
                                        continue;
                                    }
                                    if (_pxPack) _pxPack['packSlot'] = true;
                                    return this._lmAbortCellBatch(cellsArray);
                                }
                                mappedLayer = this._lmPixiVideoLayer(skinUrl, cell, false);
                                if (this.glSkinArray !== skinArrayAtStart) {
                                    return this._lmAbortCellBatch(cellsArray);
                                }
                                if (mappedLayer < 0) {
                                    if (_pxSlotCell) {
                                        cell._lmFgLab = this._glSkinFrame;
                                        if (_pxPack) _pxPack['packSlot'] = true;
                                        continue;
                                    }
                                    videoIncomplete = true;
                                    continue;
                                }
                            }
                        } else {
                            skinRequested = true;
                            if (!application.customSkinsCache.hasOwnProperty(skinUrl)) {
                                var _fzLsC = window.clientProfiler && window.clientProfiler.freeze, _fzLsCTok = 0;
                                try { if (_fzLsC && (_fzLsC.diagnosticOnly || _fzLsC.on) && _fzLsC.enterScope) _fzLsCTok = _fzLsC.enterScope(53, 0); } catch (eSc) { }
                                try { application.loadSkin(application.customSkinsCache, skinUrl, undefined, true); }
                                finally { try { if (_fzLsCTok && _fzLsC && _fzLsC.leaveScope) _fzLsC.leaveScope(_fzLsCTok); } catch (eScEnd) { } }
                            }
                            /* The frame from its key (_lmSkinFrame, the lookup of the jelly
                             * resolver and Canvas2D too): "url" the first frame, "url_cached3"
                             * the second (animated skins); a key without a layer is uploaded
                             * lazily (_lmSkinLayerOf), also after any layer reuse
                             * (lmSkinLayerPick) or context restore. */
                            application._lmTouchSkin(skinUrl);
                            activeKey = this._lmSkinFrame(skinUrl, application.customSkinsCache, application, application._lmUrlKeys(skinUrl));
                            mappedLayer = this._lmSkinLayerOf(activeKey, this._lmSkinFrameNode, !!(cell.isPlayerCell || cell.isPlayerCellMulti));
                            if (this.glSkinArray !== skinArrayAtStart) {
                                return this._lmAbortCellBatch(cellsArray);
                            }
                            if (!(mappedLayer >= 0) && activeKey !== skinUrl && this.glSkinMap[skinUrl] >= 0) {
                                mappedLayer = this.glSkinMap[skinUrl];
                            }
                            /* a loaded skin that cannot be uploaded (tainted, -1) is drawn by Canvas2D */
                            if (!(mappedLayer >= 0) && this.glSkinMap[activeKey] === -1) {
                                if (_pxSlotCell) {
                                    cell._lmFgLab = this._glSkinFrame;
                                    if (_pxPack) _pxPack['packSlot'] = true;
                                    continue;
                                }
                                if (_pxPack) _pxPack['packSlot'] = true;
                                return this._lmAbortCellBatch(cellsArray);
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
                            /* a 2-frame sheet at its frame switch (_lmSkinFrame: 1 for any other skin) */
                            if (!isVideo) skinAlpha *= this._lmSkinFrameFade;
                        }
                    }
                }
                /* Never allow a per-cell fallback. A partial WebGL batch is on a
                 * separate canvas layer and therefore cannot preserve global z-order.
                 * A skin that is still loading (or failed) no longer aborts the whole
                 * frame: the cell stays in this GPU batch body-only (skinLayer -1, the
                 * normal no-skin path) until the upload above succeeds. Video skins
                 * already returned _lmAbortCellBatch() before this point. */
                if (skinRequested && skinLayer < 0) {
                    skinRequested = false;
                }
                /* the gradient avatar of a cell without a valid colour (D1), as Cell.draw's
                 * drawImage of _getFallbackGradient: one cached canvas per name, uploaded like a
                 * skin (body-only grey until its layer is ready). A real skin keeps its layer. */
                if (_avatar && skinLayer < 0 && !noSkins && !cell.isVirus && !cell.isEjected &&
                    typeof _getFallbackGradient === 'function') {
                    /* the same name as Cell.draw's (_getFallbackGradient keys it by String(name || 'cell')) */
                    var _avName = cell.targetNick || cell.id;
                    var _avKey = 'lm-avatar:' + String(_avName || 'cell');
                    var _avLayer = this.glSkinMap ? this.glSkinMap[_avKey] : undefined;
                    if (_avLayer === undefined) {
                        _avLayer = this.uploadSkinTexture(_avKey, _getFallbackGradient(_avName), false);
                        if (this.glSkinArray !== skinArrayAtStart) {
                            return this._lmAbortCellBatch(cellsArray);
                        }
                    }
                    if (typeof _avLayer === 'number' && _avLayer >= 0) {
                        skinLayer = _avLayer;
                        /* the picture replaces the body: the body's own opacity (transparentCells) */
                        skinAlpha = bodyAlpha;
                        this._lmSkinLayerUsed(_avLayer);
                    }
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
                    ((cInt >> 16) &
                        255
                    ) /
                    255;
                data[idx + 4] =
                    ((cInt >> 8) &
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
                    if (_pxSlotCell) {
                        cell._lmFgLab = this._glSkinFrame;
                        if (_pxPack) _pxPack['packSlot'] = true;
                        continue;
                    }
                    if (_pxPack) _pxPack['packSlot'] = true;
                    this._lmPackNoSkin = true;
                    return this._lmAbortCellBatch(cellsArray);
                }
                if (cell.isVirus && _lmDlVirus) {
                    _dlVirusLayer = this._lmDlVirusLayer();
                    if (this.glSkinArray !== skinArrayAtStart) {
                        return this._lmAbortCellBatch(cellsArray);
                    }
                }
                /* #275 Simple fill ring: the fill's share of the radius (lmVirusFill, cell-labels.js, as
                 * Cell.draw), 0.49 x it taken off the sentinel (so -2 .. -2.49, and a Dying Light virus
                 * keeps its whole layer below -3); _lmGlslCell decodes it */
                var _vFillShare = 0;
                if (cell.isVirus && cell.size > 0 && lmVirusMassMode(defaultmapsettings.virMassShots) === 3) {
                    _vFillShare = Math.min(1, lmVirusFill(cell.size, ~~(cell.size * cell.size / 100), cell._lmMotherVirus === true) / cell.size);
                }
                data[idx + 7] =
                    cell.isVirus
                        ? (_dlVirusLayer >= 0 ? -3.0 - _dlVirusLayer : -2.0) - 0.49 * _vFillShare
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
                cell._webglZ = data[idx + 9];
                if (cell._webglCellIdx !== undefined) cell._webglCellIdx = undefined;
                /* the drawn radius (eat pulse included): the PixiJS opponent band; the instance: its
                 * ordered mode (PixiJS) */
                cell._lmGpuR = r;
                cell._lmGpuI = count;
                if (_l3) this._lm3dPut4(_l3, count * 4, cell, !cell.isVirus, _l3still);
                count++;
                cell._webglRendered =
                    true;
                _gpuL[_gpuN++] = cell;
                if (!cell.isVirus && !_avatar && _colorAlpha > 0 && _colorAlpha < 0.99) {
                    if (_pxSlotCell) {
                        if (_pxPack) _pxPack['packOrd'] = true;
                    } else {
                        _cAlphaOrd = true;
                    }
                }
            }
            if (videoIncomplete) {
                if (_pxPack) _pxPack['packSlot'] = true;
                return this._lmAbortCellBatch(cellsArray);
            }
            if (!_pxSlotCell && _cAlphaOrd && _pxPack && this._lmPixiOrdOk && this._lmPixiOrdOk()) {
                _pxPack['packOrd'] = true;
                return this._lmAbortCellBatch(cellsArray);
            }
            var _contourHW = _packLook.contour;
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
            this._lmGpuListClose(cellsArray, _gpuN);
            return count;
        }
    });
    window._lmCore_render_pixi_cell_pack = true;
})();
