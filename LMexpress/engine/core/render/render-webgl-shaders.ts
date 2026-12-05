// @ts-check
/* render-webgl-shaders.js — WebGL shader compilation, skin texture uploader, grid shader.
 */
(function () {
    var LM = window.legendmod = /** @type {LmConnection} */ ((window.legendmod || {}) as LmConnection);
    var drawRender = window.drawRender = window.legendmod2 = /** @type {DrawRender} */ ((window.drawRender || {}) as DrawRender);
    var Settings = window.Settings;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(drawRender, {
        /* a sprite (or tiling sprite) of a picture for this frame; its texture is owned per renderer P.bigTex */
        _lmPixiFxSprite(Ly: LmFxPictureLayer, img: LmFxPicture, tile: boolean, frameVersion?: LmFxFrameVersion): LmFxSprite | null {
            var X: LmPixiResourceApi | undefined = window.PIXI, P = this._lmPixi;
            if (!X || !P) return null;
            var B = P.bigTex || (P.bigTex = new Map<LmFxPicture, LmFxTextureEntry>());
            var w = img.naturalWidth || img.videoWidth || img.width || 0;
            var h = img.naturalHeight || img.videoHeight || img.height || 0;
            var v = frameVersion ? frameVersion.stamp : img._lmDrawn || 0, u = img.currentSrc || img.src || '', needTile = !!tile;
            var vc = frameVersion && frameVersion.clock, vk = frameVersion && frameVersion.kind, ve = frameVersion && frameVersion.epoch;
            var f = this._glSkinFrame || 0;
            var stored = B.get(img);
            var e = typeof stored === "number" ? undefined : stored;
            var tex = e && e.tex;
            if (!e || !tex || tex.destroyed || e.w !== w || e.h !== h || e.u !== u || e.tile !== needTile) {
                var oldTex = tex && !tex.destroyed && P ? tex : null;
                var src: LmFxImageSource | null = null, next: LmFxTexture | null = null;
                try {
                    /* Versioned mutable pictures and decoded video share this source.
                     * The scheduler owns playback, not Pixi's VideoSource ticker. */
                    src = new X.ImageSource(frameVersion ? { resource: img, width: w, height: h, autoGarbageCollect: false } :
                        { resource: img, autoGarbageCollect: false });
                    if (needTile && src.style) src.style.addressMode = 'repeat';
                    next = new X.Texture({ source: src });
                    e = { tex: next, src: src, w: w, h: h, v: v, u: u, tile: needTile, at: f, vc: vc, vk: vk, ve: ve };
                    B.set(img, e);
                    tex = next;
                } catch (err) {
                    try {
                        if (next && !next.destroyed) next.destroy(true);
                        else if (src && !src.destroyed) src.destroy();
                    } catch (cleanup) { }
                    return null;
                }
                if (oldTex) (P.bigTexRetire || (P.bigTexRetire = [])).push(oldTex);
            } else {
                if (e.v !== v || e.vc !== vc || e.vk !== vk || e.ve !== ve) {
                    try {
                        if (tex.source && typeof tex.source.update === 'function') tex.source.update();
                    } catch (eu) {
                        return null;
                    }
                    e.v = v; e.vc = vc; e.vk = vk; e.ve = ve;
                }
                e.at = f;
            }
            if (!tex) return null;
            var list = tile ? Ly.tiles : Ly.sprites, k = tile ? Ly.tileN : Ly.spriteN;
            var sp = list[k];
            try {
                if (!sp || sp.destroyed) sp = list[k] = tile ? new X.TilingSprite({ texture: tex, width: 1, height: 1 }) : new X.Sprite(tex);
                if (sp.texture !== tex) sp.texture = tex;
            } catch (e) { return null; }
            if (tile) Ly.tileN++; else Ly.spriteN++;
            sp.visible = true;
            return sp;
        },
        /* The textures of the pictures _lmPixiFxSprite drew (big pictures, patterns: one each, about
         * 8 MB for 1920 x 1080) not drawn for 120 frames are destroyed, checked every 60 frames: a
         * picture shown once (a Theme or Dying Light scene change) no longer keeps its texture for
         * the rest of the page. Drawn again, it is uploaded again. */
        _lmPixiBigTexSweep(P: LmPixiState): void {
            var B = P.bigTex, f = this._glSkinFrame || 0;
            if (!B || !B.size || f - (P.bigTexAt || 0) < 60) return;
            P.bigTexAt = f;
            // The age policy alone can retain a large burst of backgrounds.
            // Estimate RGBA storage, not driver memory. Keep recent textures
            // (including the working set) even if they exceed the soft budget.
            var bytes = 0;
            const cache = B;
            var cold: {img: LmFxPicture; at: number; bytes: number}[] = [];
            function drop(img: LmFxPicture) {
                var stored = cache.get(img);
                var e = typeof stored === "number" ? undefined : stored;
                cache.delete(img);
                if (P.removedTex && P.removedTex.has(img)) {
                    P.removedTexBytes = Math.max(0, (P.removedTexBytes || 0) - (P.removedTex.get(img) || 0));
                    P.removedTex.delete(img);
                }
                var tex = e && e.tex, src = e && e.src;
                try {
                    if (tex && !tex.destroyed) tex.destroy(true);
                    else if (src && !src.destroyed) src.destroy();
                } catch (err) {
                    try { if (src && !src.destroyed) src.destroy(); } catch (cleanup) { }
                }
            }
            B.forEach(function (e, img) {
                var at = typeof e === 'number' ? e : (e && e.at) || 0;
                if (f - at > 120) { drop(img); return; }
                var size = !e || typeof e === "number" ? 0 : Number(e.w) * Number(e.h) * 4 || 0;
                bytes += size;
                if (f - at > 30 && size > 0) cold.push({ img: img, at: at, bytes: size });
            });
            var budget = 128 * 1048576;
            if (bytes > budget && cold.length) {
                cold.sort(function (a, b) { return a.at - b.at || b.bytes - a.bytes; });
                for (var i = 0; i < cold.length && bytes > budget; i++) {
                    drop(cold[i].img);
                    bytes -= cold[i].bytes;
                }
            }
        },
        /* B43b: explicit original-resolution admission for certified large static special icons. */
        _lmPixiLargeSpecialBytes(name: string, img: LmFxPicture): number {
            var P = this._lmPixi;
            if (!P || P.lost || !img || img._failed ||
                typeof lmSpecialStaticReady !== 'function' ||
                !lmSpecialStaticReady(name, img) ||
                !this._lmMkClean(img) ||
                img.readyState !== undefined) {
                return 0;
            }
            var w = img.naturalWidth || 0, h = img.naturalHeight || 0;
            var hero = name === 'iconSpecialSkinEffectsHero1';
            var boss = name === 'iconSpecialSkinEffectsBabyBoss1';
            if (!((hero && w === 944 && h === 1080) ||
                (boss && w === 1262 && h === 1812))) {
                return 0;
            }
            var lim = P.specialMaxTextureSize || 0;
            if (!Number.isSafeInteger(lim) || w > lim || h > lim) {
                return 0;
            }
            return w * h * 4;
        },
        _lmPixiLargeSpecialReserve(Ly: LmFxPictureLayer, img: LmFxPicture, name: LmLargeSpecialName): LmFxSprite | null {
            var P = this._lmPixi;
            var size = this._lmPixiLargeSpecialBytes(name, img);
            if (!P || !size) return null;
            var own = P.removedTex || (P.removedTex = new Map<LmFxPicture, number>());
            var B = P.bigTex;
            var stored = B?.get(img);
            var prev = own.get(img) || 0;
            var w = img.naturalWidth || 0, h = img.naturalHeight || 0;
            var u = img.currentSrc || img.src || '';
            var v = img._lmDrawn || 0;
            if (stored !== undefined) {
                if (typeof stored === 'number' ||
                    !stored.tex || stored.tex.destroyed ||
                    !stored.src || stored.src.destroyed ||
                    stored.w !== w || stored.h !== h || stored.u !== u ||
                    stored.tile || stored.v !== v ||
                    stored.vc !== undefined || stored.vk !== undefined ||
                    stored.ve !== undefined) {
                    return null;
                }
            } else if (prev) {
                return null;
            }
            if (prev && prev !== size) return null;
            var charge = prev > 0 || stored === undefined;
            var total = P.removedTexBytes || 0;
            if (!Number.isSafeInteger(total) || total < prev) return null;
            var projected = total - prev + size;
            if (charge && ((!prev && own.size >= 64) || projected > 32 * 1024 * 1024)) {
                return null;
            }
            try {
                return this._lmPixiFxSprite(Ly, img, false);
            } finally {
                var retained = P.bigTex?.get(img);
                if (charge && retained && typeof retained !== 'number' &&
                    retained.tex && !retained.tex.destroyed &&
                    (retained === stored || (retained.w === w && retained.h === h &&
                        retained.u === u && !retained.tile))) {
                    own.set(img, size);
                    P.removedTexBytes = projected;
                }
            }
        },
        /* Bound the EXTRA texture residency introduced by removed fades. Already owned
         * FX pictures are reused free of this budget. Sweeping the shared cache retires
         * its entry and the corresponding budget record together. */
        _lmPixiRemovedReserve(Ly: LmFxPictureLayer, img: LmFxPicture, frameVersion?: LmFxFrameVersion, largeSpecial?: LmLargeSpecialName): LmFxSprite | null {
            if (largeSpecial !== undefined) {
                if (frameVersion !== undefined) return null;
                return this._lmPixiLargeSpecialReserve(Ly, img, largeSpecial);
            }
            var P = this._lmPixi;
            if (!P) return null;
            var B = P.bigTex, own = P.removedTex || (P.removedTex = new Map<LmFxPicture, number>());
            var prev = own.get(img) || 0;
            var w = img.videoWidth || img.naturalWidth || img.width || 0, h = img.videoHeight || img.naturalHeight || img.height || 0;
            var size = w * h * 4;
            if (!(size > 0 && size <= 4 * 1024 * 1024)) return null;
            var cached = B?.get(img);
            var charge = prev > 0 || !cached || typeof cached === "number" || !!cached.tex.destroyed;
            if (charge && ((!prev && own.size >= 64) || (P.removedTexBytes || 0) - prev + size > 32 * 1024 * 1024)) return null;
            var sp = this._lmPixiFxSprite(Ly, img, false, frameVersion);
            // The cache owns a successfully constructed texture even if the
            // subsequent sprite constructor fails. Charge it until the shared
            // sweep retires it. A failed replacement retains the previous charge.
            const retained = P.bigTex?.get(img);
            if (charge && (sp || (retained && typeof retained !== 'number' && retained !== cached))) {
                own.set(img, size);
                P.removedTexBytes = (P.removedTexBytes || 0) - prev + size;
            }
            return sp;
        },
        /* Mutable raw canvases without their own revision refresh once per frame.
         * Named effects can also be supplied as such canvases by extensions. */
        _lmPixiRemovedRawRevision(img: LmFxPicture): LmFxFrameVersion | undefined {
            return img._lmDrawn == null && 'getContext' in img && typeof img.getContext === 'function' ?
                { kind: 'canvas', stamp: this._glSkinFrame || 0, clock: null, epoch: 0 } : undefined;
        },
        /* Ready video frames share the same bounded picture owner. Never start, seek,
         * pause or change volume during admission; Cell.paint still calls checkVideos
         * at its original point. Pending video URLs use the legacy pass to start playback. */
        _lmPixiRemovedVideoFrame(url: string, video: LmFxVideo): LmFxFrameVersion | null {
            if (!video || video.tagName !== 'VIDEO' || !(video.readyState >= 2) || video.seeking ||
                !(video.videoWidth > 0 && video.videoHeight > 0) || !this._lmMkClean(video)) return null;
            var clock: LmFxVideoClock | null = typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins &&
                typeof _lmVideoSkins.frameClock === 'function' ? _lmVideoSkins.frameClock(url, video) : null;
            var decoded = clock && clock.presented;
            var stamp = clock && decoded ? clock.serial : video.currentTime;
            if (!Number.isFinite(stamp)) return null;
            return { clock: clock, kind: decoded ? 'decoded' : 'time', stamp: stamp, epoch: clock ? clock.epoch : 0 };
        },
        /* CSS hue-rotate, with straight-RGB clamping before premultiplication.
         * The generic Pixi color matrix does not clamp before multiplying alpha;
         * out-of-gamut translucent pixels can become brighter than their alpha.
         * One program/filter and uniform group per renderer, not per cell. */
        _lmPixiRemovedHue(value: string): LmFxFilter[] | null {
            if (!this._lmPixi) return null;
            var m = /^hue-rotate\((-?[0-9.]+)turn\)$/.exec(value);
            if (!m) return null;
            var a = +m[1] * Math.PI * 2;
            if (!Number.isFinite(a)) return null;
            var c = Math.cos(a), t = Math.sin(a);
            return this._lmPixiRemovedMatrix(false, value, [.213+.787*c-.213*t, .715-.715*c-.715*t, .072-.072*c+.928*t,
                .213-.213*c+.143*t, .715+.285*c+.140*t, .072-.072*c-.283*t,
                .213-.213*c-.787*t, .715-.715*c+.715*t, .072+.928*c+.072*t]);
        },
        /* The clamped colour matrix (3x3 on straight RGB, row by row) of a role: false the hue of an
         * effect picture (_lmPixiRemovedHue), true the replay colour filter of removed fades (O3,
         * _lmPixiRemovedCtx). One filter per role, its matrix fixed for the frame once given out:
         * another key in the same frame is refused. */
        _lmPixiRemovedMatrix(replay: boolean, key: string, mx: ArrayLike<number>): LmFxFilter[] | null {
            var P = this._lmPixi, X: LmPixiResourceApi | undefined = window.PIXI;
            if (!P || !X || !X.Filter || !X.GlProgram || !X.defaultFilterVert || mx.length !== 9) return null;
            for (var k = 0; k < 9; k++) if (!Number.isFinite(mx[k])) return null;
            var h = replay ? P.removedReplay : P.removedHue;
            if (h && h.frame === P.frameN && h.key !== key) return null;
            if (!h) {
                var prog: LmFxProgram | null = null, filter: LmFxFilter | null = null;
                try {
                    prog = new X.GlProgram({
                        name: 'lm-removed-hue',
                        vertex: X.defaultFilterVert,
                        fragment: [
                            'in vec2 vTextureCoord;',
                            'out vec4 finalColor;',
                            'uniform sampler2D uTexture;',
                            'uniform vec3 uHueR;',
                            'uniform vec3 uHueG;',
                            'uniform vec3 uHueB;',
                            'void main(){',
                            ' vec4 c = texture(uTexture,vTextureCoord);',
                            ' vec3 s = c.a > 0.0 ? c.rgb / c.a : vec3(0.0);',
                            ' vec3 t = vec3(dot(uHueR,s),dot(uHueG,s),dot(uHueB,s));',
                            ' finalColor = vec4(clamp(t,0.0,1.0)*c.a,c.a);',
                            '}'
                        ].join('\n')
                    });
                    var u = new X.UniformGroup({
                        uHueR: { value: new Float32Array([1,0,0]), type: 'vec3<f32>' },
                        uHueG: { value: new Float32Array([0,1,0]), type: 'vec3<f32>' },
                        uHueB: { value: new Float32Array([0,0,1]), type: 'vec3<f32>' }
                    });
                    filter = new X.Filter({ glProgram: prog, resources: { lmHue: u }, antialias: 'inherit', resolution: 'inherit' });
                    h = { program: prog, filter: filter, uniforms: u, filters: [filter], frame: -1, key: '' };
                    if (replay) P.removedReplay = h;
                    else P.removedHue = h;
                } catch (e) {
                    try { if (filter && !filter.destroyed) filter.destroy(false); } catch (ef) { }
                    try { if (prog && !prog.destroyed) prog.destroy(); } catch (ep) { }
                    return null;
                }
            }
            if (h.key !== key) {
                var v = h.uniforms.uniforms;
                v.uHueR.set([mx[0], mx[1], mx[2]]);
                v.uHueG.set([mx[3], mx[4], mx[5]]);
                v.uHueB.set([mx[6], mx[7], mx[8]]);
                h.uniforms.update();
                h.key = key;
            }
            h.frame = P.frameN;
            return h.filters;
        },
        /* Shared alpha convolution owner and separable pass factory (reused by both picture
         * glows in _lmPixiRemovedGlowFilters and independent polygon shadow pairs). */
        _lmPixiRemovedGlowPass(program: LmFxProgram, axis: number[], rgba: number[], res: number | 'inherit', pad: number, kernel: number[], antialias: 'inherit' | 'off' | 'on'): LmFxGlowPass {
            const api: LmPixiResourceApi | undefined = window.PIXI;
            if (!api || !api.UniformGroup || !api.Filter) throw new Error('PIXI filter API missing');
            const u = new api.UniformGroup({
                uAxis: { value: new Float32Array(axis), type: 'vec2<f32>' },
                uGlowColor: { value: new Float32Array(rgba), type: 'vec4<f32>' },
                uKernel: { value: new Float32Array(kernel), type: 'vec2<f32>' }
            });
            const filter = new api.Filter({
                glProgram: program, resources: { lmGlow: u }, resolution: res,
                padding: pad, antialias: antialias, clipToViewport: false
            });
            return { filter: filter, uniforms: u };
        },
        _lmPixiRemovedGlowOwner(): LmFxGlow | null {
            const P = this._lmPixi, X: LmPixiResourceApi | undefined = window.PIXI;
            if (!P || !X || !X.Filter || !X.GlProgram || !X.UniformGroup || !X.defaultFilterVert) return null;
            if (P.removedGlow) return P.removedGlow;
            let prog: LmFxProgram | null = null, h: LmFxGlowPass | null = null;
            try {
                prog = new X.GlProgram({
                    name: 'lm-removed-alpha-glow', vertex: X.defaultFilterVert,
                    fragment: [
                        'in vec2 vTextureCoord;',
                        'out vec4 finalColor;',
                        'uniform sampler2D uTexture;',
                        'uniform vec4 uInputPixel, uInputClamp;',
                        'uniform vec2 uAxis;',
                        'uniform vec4 uGlowColor;',
                        'uniform vec2 uKernel;',
                        this._lmGlslAlphaBlur(true),
                        'void main(){',
                        ' float a = lmBlur(uTexture,vTextureCoord,uAxis*uInputPixel.zw,uKernel.x,int(uKernel.y+0.5))*uGlowColor.a;',
                        ' finalColor=vec4(uGlowColor.rgb*a,a);',
                        '}'
                    ].join('\n')
                });
                h = this._lmPixiRemovedGlowPass(prog, [1, 0], [0, 0, 0, 1], 1, 1, [10, 30], 'off');
                return (P.removedGlow = { program: prog, h: h, slots: [], frame: -1, n: 0, polySlots: [], polyN: 0, polyFrame: -1 });
            } catch (e) {
                try { if (h && h.filter && !h.filter.destroyed) h.filter.destroy(false); } catch (eh) { }
                try { if (prog && !prog.destroyed) prog.destroy(); } catch (ep) { }
                return null;
            }
        },
        _lmPixiRemovedGlowFilters(color: number[], dpr: number): LmFxFilter[] | null {
            const P = this._lmPixi;
            if (!P || !(dpr > 0 && Number.isFinite(dpr))) return null;
            const g = this._lmPixiRemovedGlowOwner();
            if (!g) return null;
            const res = dpr * 0.5, pad = Math.ceil(64 / dpr);
            if (g.frame !== P.frameN) {
                g.frame = P.frameN; g.n = 0;
                g.h.filter.padding = pad;
                g.h.filter.resolution = res;
            } else if (g.h.filter.resolution !== res) return null;
            const key = color.join(',');
            for (let i = 0; i < g.n; i++) if (g.slots[i].key === key) return g.slots[i].filters;
            if (g.n >= 6) return null;
            let slot = g.slots[g.n];
            if (!slot) {
                try {
                    const v = this._lmPixiRemovedGlowPass(g.program, [0, 1], color, res, 0, [10, 30], 'off');
                    slot = { ...v, key: '', filters: [g.h.filter, v.filter] };
                    g.slots[g.n] = slot;
                } catch (e) { return null; }
            }
            slot.key = key;
            slot.filter.resolution = res;
            slot.uniforms.uniforms.uGlowColor.set(color);
            slot.uniforms.update();
            g.n++;
            return slot.filters;
        },
        /* B23/B24/B30: read-only polygon shadow plan & independent H/V filter pair slots. */
        _lmPixiPolygonShadowPlan(kind: LmPolygonShadowKind, spec: LmRemovedShadowSpec | null, minR: number, maxR: number, width: number, px: number, dpr: number, ydpr: number, miter: number, usedSlots: number, usedPixels: number, usedEffects: number): LmPolygonShadowPlan | null {
            if (!spec || !spec.color || spec.color.length < 4) return null;
            const c = spec.color;
            if (!Number.isFinite(c[0]) || !Number.isFinite(c[1]) || !Number.isFinite(c[2]) || !Number.isFinite(c[3])) return null;
            if (!Number.isFinite(spec.blur) || spec.blur < 0 || spec.blur > 40) return null;
            if (!Number.isFinite(spec.ox) || !Number.isFinite(spec.oy) || Math.abs(spec.ox) > 32 || Math.abs(spec.oy) > 32) return null;
            if (!Number.isFinite(px) || px <= 0 || !Number.isFinite(dpr) || dpr < 0.5 || dpr > 3 || !Number.isFinite(ydpr) || ydpr < 0.5 || ydpr > 3 || Math.abs(dpr - ydpr) > 1e-3) return null;
            if (!Number.isFinite(minR) || !Number.isFinite(maxR) || minR < 12 || maxR < minR || maxR > 256) return null;
            if (kind === 'fill') {
                if (width !== 0 || !Number.isFinite(miter) || miter < 1 || miter > 10) return null;
                if (spec.blur > 20 && (minR - 3) * px < 30) return null;
            } else {
                if (!Number.isFinite(width) || width <= 0 || width > 40 || width * px < 1 || !Number.isFinite(miter) || miter < 1 || miter > 10) return null;
                if (spec.blur > 20 && minR * px < 30) return null;
            }
            const sigma = spec.blur * 0.5;
            const rad = spec.blur > 0 ? Math.min(80, Math.ceil(2 * spec.blur)) : 0;
            const pad = Math.ceil((rad + 4) / dpr);
            const miterMargin = kind === 'fill' ? 0 : width * miter * 0.5;
            const side = Math.ceil(2 * (maxR + 3 + miterMargin) * px + 6 * dpr + 2 * pad * dpr + 2 * Math.max(Math.abs(spec.ox), Math.abs(spec.oy)));
            const cost = 3 * side * side;
            if (!Number.isFinite(cost) || cost <= 0 || usedSlots >= 8 ||
                usedPixels + cost > 1024 * 1024 || usedEffects + cost > 4 * 1024 * 1024) return null;
            return { kind, spec, width, miter, sigma, rad, pad, dpr, ydpr, cost };
        },
        _lmPixiRemovedVirusShadowPair(body: LmRemovedShadowSpec | null, stroke: LmRemovedShadowSpec | null, jelly: boolean, spikes: boolean, minR: number, maxR: number, width: number, px: number, dpr: number, ydpr: number, miter: number, usedSlots: number, usedPixels: number, usedEffects: number): LmPolygonShadowPairPlan | null {
            const needFill = !!jelly && !!body && body.color[3] > 0 && (body.blur !== 0 || body.ox !== 0 || body.oy !== 0);
            const needStroke = (!!jelly || !!spikes) && !!stroke && stroke.color[3] > 0 && (stroke.blur !== 0 || stroke.ox !== 0 || stroke.oy !== 0);
            let slots = usedSlots, pxSum = usedPixels, fxSum = usedEffects, count = 0, addedPx = 0;
            let fillPlan: LmPolygonShadowPlan | null = null, strokePlan: LmPolygonShadowPlan | null = null;
            if (needFill) {
                fillPlan = this._lmPixiPolygonShadowPlan('fill', body, minR, maxR, 0, px, dpr, ydpr, 1, slots, pxSum, fxSum);
                if (!fillPlan) return null;
                slots++; pxSum += fillPlan.cost; fxSum += fillPlan.cost; count++; addedPx += fillPlan.cost;
            }
            if (needStroke) {
                strokePlan = this._lmPixiPolygonShadowPlan('stroke', stroke, minR, maxR, width, px, dpr, ydpr, miter, slots, pxSum, fxSum);
                if (!strokePlan) return null;
                count++; addedPx += strokePlan.cost;
            }
            return { fill: fillPlan, stroke: strokePlan, count, pixels: addedPx };
        },
        _lmPixiPolygonShadowMark(P: LmPixiState): number {
            const g = P.removedGlow;
            return g && g.polyFrame === P.frameN ? (g.polyN || 0) : 0;
        },
        _lmPixiPolygonShadowRollback(P: LmPixiState, mark: number): void {
            const g = P.removedGlow;
            if (g && g.polyFrame === P.frameN) g.polyN = mark;
        },
        _lmPixiShadowSlotReserve(): LmPolygonShadowSlot | null {
            const P = this._lmPixi;
            if (!P) return null;
            const g = this._lmPixiRemovedGlowOwner();
            if (!g) return null;
            if (g.polyFrame !== P.frameN) { g.polyFrame = P.frameN; g.polyN = 0; }
            const idx = g.polyN || 0;
            if (idx >= 8) return null;
            const slots = g.polySlots || (g.polySlots = []);
            let slot = slots[idx];
            if (!slot || slot.h.filter.destroyed || slot.v.filter.destroyed) {
                let h: LmFxGlowPass | null = null, v: LmFxGlowPass | null = null;
                try {
                    h = this._lmPixiRemovedGlowPass(g.program, [1, 0], [0, 0, 0, 1], 1, 1, [0, 0], 'on');
                    v = this._lmPixiRemovedGlowPass(g.program, [0, 1], [0, 0, 0, 1], 1, 0, [0, 0], 'off');
                    slot = { h, v, filters: [h.filter, v.filter] };
                    slots[idx] = slot;
                } catch (e) {
                    try { if (h && h.filter && !h.filter.destroyed) h.filter.destroy(false); } catch (e1) { }
                    try { if (v && v.filter && !v.filter.destroyed) v.filter.destroy(false); } catch (e2) { }
                    return null;
                }
            }
            g.polyN = idx + 1;
            return slot;
        },
        _lmPixiPolygonShadowReserve(Ly: LmFxPictureLayer, plan: LmPolygonShadowPlan): LmPolygonShadowReserve | null {
            const P = this._lmPixi, X: LmPixiResourceApi | undefined = window.PIXI;
            if (!P || !X || typeof X.Rectangle !== 'function') return null;
            const mark = this._lmPixiPolygonShadowMark(P);
            const slot = this._lmPixiShadowSlotReserve();
            if (!slot) return null;
            const gBefore = Ly.virusGraphicN || 0;
            const shape = this._lmPixiRemovedGraphic(Ly, false);
            if (!shape) {
                this._lmPixiPolygonShadowRollback(P, mark);
                Ly.virusGraphicN = gBefore;
                return null;
            }
            try {
                if (!shape.filterArea) shape.filterArea = new X.Rectangle(0, 0, 1, 1);
            } catch (e) {
                this._lmPixiPolygonShadowRollback(P, mark);
                Ly.virusGraphicN = gBefore;
                return null;
            }
            return { shape, slot, filters: slot.filters, plan };
        },
        _lmPixiPolygonShadowDraw(reserve: LmPolygonShadowReserve, points: ArrayLike<number>, start: number, end: number, closed: boolean, left: number, top: number, scale: number, paintAlpha: number, width: number, join: CanvasLineJoin, cap: CanvasLineCap, miterLimit: number, canvasW: number, canvasH: number, Ly: LmFxDrawLayer): boolean {
            const { shape, slot, filters, plan } = reserve;
            if (!shape || shape.destroyed || slot.h.filter.destroyed || slot.v.filter.destroyed || !(end > start)) return false;
            const ox = plan.spec.ox / plan.dpr, oy = plan.spec.oy / plan.dpr;
            const area = shape.filterArea;
            if (!area) return false;
            shape.clear();
            const x0 = left + points[start] * scale + ox, y0 = top + points[start + 1] * scale + oy;
            let minX = x0, maxX = x0, minY = y0, maxY = y0;
            shape.moveTo(x0, y0);
            for (let i = start + 2; i < end; i += 2) {
                const sx = left + points[i] * scale + ox, sy = top + points[i + 1] * scale + oy;
                if (sx < minX) minX = sx;
                if (sx > maxX) maxX = sx;
                if (sy < minY) minY = sy;
                if (sy > maxY) maxY = sy;
                shape.lineTo(sx, sy);
            }
            if (plan.kind === 'fill' || closed) shape.closePath();
            const areaPad = plan.kind === 'fill' ? 2 : width * Math.max(1, miterLimit) * 0.5 + 2;
            area.x = Math.floor(minX - areaPad);
            area.y = Math.floor(minY - areaPad);
            area.width = Math.max(1, Math.ceil(maxX + areaPad) - area.x);
            area.height = Math.max(1, Math.ceil(maxY + areaPad) - area.y);
            if (area.x + area.width + plan.pad <= 0 || area.x - plan.pad >= canvasW ||
                area.y + area.height + plan.pad <= 0 || area.y - plan.pad >= canvasH) return true;
            slot.h.filter.resolution = plan.dpr;
            slot.h.filter.padding = plan.pad;
            slot.h.uniforms.uniforms.uKernel.set([plan.sigma, plan.rad]);
            slot.h.uniforms.update();
            slot.v.filter.resolution = plan.dpr;
            slot.v.filter.padding = 0;
            slot.v.uniforms.uniforms.uKernel.set([plan.sigma, plan.rad]);
            const sc = plan.spec.color;
            slot.v.uniforms.uniforms.uGlowColor.set([sc[0], sc[1], sc[2], sc[3] * paintAlpha]);
            slot.v.uniforms.update();
            shape.filters = filters;
            if (plan.kind === 'fill') shape.fill({ color: 0xffffff, alpha: 1 });
            else shape.stroke({ color: 0xffffff, alpha: 1, width, alignment: 0.5, join, cap, miterLimit });
            (Ly.removedFiltered || (Ly.removedFiltered = [])).push(shape);
            this._lmPxAdd(Ly.c, shape);
            return true;
        },
        /* Reserve one extra sprite, reusing the original texture. Total coverage
         * and the number of filtered pictures are bounded before native ink. */
        _lmPixiRemovedGlowReserve(Ly: LmFxPictureLayer, img: LmFxPicture, w: number, h: number, glow: number[], budget: LmFxEffectBudget, px: number, revision?: LmFxFrameVersion): LmFxPictureGlow | null {
            if (!glow || !glow[3] || !this._lmPixi) return null;
            var dpr = this._lmPixi.canvas.width / this.canvasWidth;
            var pw = Math.ceil(w * px) + 128, ph = Math.ceil(h * px) + 128;
            var cost = pw * ph;
            if (!(cost > 0 && Number.isFinite(cost)) || pw > 1152 || ph > 1152 ||
                (budget.glows || 0) >= 8 || (budget.glowPixels || 0) + cost > 1024 * 1024 ||
                budget.pixels + cost > 4 * 1024 * 1024) return null;
            var filters = this._lmPixiRemovedGlowFilters(glow, dpr);
            if (!filters) return null;
            var sp = this._lmPixiRemovedReserve(Ly, img, revision);
            if (!sp) return null;
            budget.glows = (budget.glows || 0) + 1;
            budget.glowPixels = (budget.glowPixels || 0) + cost;
            budget.pixels += cost;
            return { sp: sp, filters: filters };
        },
        /* Preview the original dispatcher with a read-only style recorder. It visits
         * only selected pictures, does not load them or change cell/global state.
         * Any unsupported selected branch or allocation rejects the entire list. */
        _lmPixiRemovedSpecial(Ly: LmFxPictureLayer, cell: LmCell, radius: number, px: number, budget: LmFxEffectBudget, glow: number[] | null, tint?: LmRemovedTint | null): Map<string, LmFxSpecialPicture> | null {
            var R = this, images = new Map<string, LmFxSpecialPicture>(), valid = true, stack: [number, string][] = [];
            /* (O3: under a replay colour filter the painter's context starts with it, tint) */
            var style: LmFxPreviewStyle = {
                globalAlpha: 1, filter: tint ? tint.css : 'none',
                save: function () { stack.push([this.globalAlpha, this.filter]); },
                restore: function () { var v = stack.pop(); if (!v) { valid = false; return; } this.globalAlpha = v[0]; this.filter = v[1]; }
            };
            const draw: LmFxPreviewDraw | undefined = cell.drawSpecialSkin;
            if (typeof draw !== "function") return null;
            draw.call(cell, style, radius, function (name, img, w, h, filter) {
                if (!valid) return;
                if (!name || !img || img._failed || img.readyState !== undefined ||
                    !R._lmMkClean(img) || !(w >= 0 && h >= 0) ||
                    (img.naturalWidth || img.width) > 1024 || (img.naturalHeight || img.height) > 1024 ||
                    !Number.isFinite(w * h) || w * px > 2048 || h * px > 2048 ||
                    ++budget.n > 64 || images.has(name)) { valid = false; return; }
                var hue: LmFxFilter[] | null = null;
                if (filter !== 'none') {
                    budget.pixels += (Math.ceil(w * px) + 2) * (Math.ceil(h * px) + 2);
                    if (budget.pixels > 4 * 1024 * 1024 || !(hue = tint && filter === tint.css ? tint.filters : R._lmPixiRemovedHue(filter))) {
                        valid = false; return;
                    }
                }
                var revision = R._lmPixiRemovedRawRevision(img);
                var sp = R._lmPixiRemovedReserve(Ly, img, revision);
                if (!sp) { valid = false; return; }
                var shadow = glow && R._lmPixiRemovedGlowReserve(Ly, img, w, h, glow, budget, px, revision);
                if (glow && !shadow) { valid = false; return; }
                images.set(name, { img: img, sp: sp, filter: filter, hue: hue, glow: shadow });
            });
            return valid && !stack.length ? images : null;
        },
        /* Reserve bounded polygon objects before the pass emits anything. The renderer
         * owns these objects even when a rejected list leaves them detached. */
        _lmPixiRemovedGraphic(Ly: LmFxPictureLayer, stroke?: boolean): LmFxGraphic | null {
            var pool = Ly.virusGraphics || (Ly.virusGraphics = []), n = Ly.virusGraphicN || 0;
            const X: LmPixiResourceApi | undefined = window.PIXI;
            if (n >= 64 || !X || typeof X.Graphics !== "function") return null;
            var g = pool[n];
            try { if (!g || g.destroyed) g = pool[n] = new X.Graphics(); } catch (e) { return null; }
            if (stroke && (!g._lmVirusAlpha || !g._lmVirusFilters || !g.filterArea)) {
                if (typeof X.AlphaFilter !== 'function') return null;
                var af: LmFxAlphaFilter | null = g._lmVirusAlpha && !g._lmVirusAlpha.destroyed ? g._lmVirusAlpha : null;
                try {
                    if (!af) af = new X.AlphaFilter({ alpha: 1, antialias: 'on', resolution: 'inherit' });
                    if (!g.filterArea) g.filterArea = new X.Rectangle(0, 0, 1, 1);
                    g._lmVirusFilters = [af];
                    g._lmVirusAlpha = af;
                } catch (filterErr) {
                    try { if (af && af !== g._lmVirusAlpha && !af.destroyed) af.destroy(); } catch (cleanupErr) { }
                    return null;
                }
            }
            Ly.virusGraphicN = n + 1;
            return g;
        },
        /* Called only after masks/filters have been detached from owned scene objects.
         * Clear the state before destruction so a repeated retirement is harmless. */
        _lmPixiRemovedFiltersFree(P: LmPixiState): void {
            const h = P.removedHue, g = P.removedGlow, rp = P.removedReplay;
            P.removedHue = P.removedGlow = P.removedReplay = null;
            function free(resource: LmFxFilter | LmFxProgram | null | undefined, keepProgram?: false): void {
                try { if (resource && !resource.destroyed) resource.destroy(keepProgram); } catch (e) { }
            }
            if (h) { free(h.filter, false); free(h.program); }
            if (rp) { free(rp.filter, false); free(rp.program); }
            if (g) {
                free(g.h.filter, false);
                for (const slot of g.slots) free(slot.filter, false);
                if (g.polySlots) {
                    for (const ps of g.polySlots) { free(ps.h.filter, false); free(ps.v.filter, false); }
                }
                free(g.program);
            }
        },

        /* GLSL of the soft disc (PixiJS only: no WebGL program draws these, Canvas2D
         * does): a disc with the canvas edge of the food program, a Canvas2D shadow of the same
         * colour under it (shadowBlur in device pixels: a Gaussian of sigma blur / 2) and a linear
         * gradient of its alpha (factor mix(a0, a1, clamp(dot(offset, g.xy) + g.z))). A blur of
         * -1 - b: the shadow alone (blur b, 0: the hard disc), the cell shadows of the ordered mode. A
         * gradient z of -2: radial from the centre, t = distance * y, alpha mix(a0, a1, t), rgb times
         * mix(1, x, t) (Canvas2D's unpremultiplied colour stops, the spawn burst's flash) */
        _lmGlslSoftDisc(): LmGlslPair {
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
                flat out vec2 v_gradA;
                void main() {
                    float sig = abs(a_blur < 0.0 ? -1.0 - a_blur : a_blur) * 0.5 / u_px;
                    float R = a_radius + 3.0 * sig + 2.0 / u_px;
                    v_off = a_unitPos * R;
                    v_r = a_radius;
                    v_blur = a_blur;
                    v_color = a_color;
                    v_grad = a_grad;
                    v_gradA = a_gradA;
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
                uniform float u_px;
                out vec4 fragColor;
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
                    bool so = v_blur < 0.0;
                    float bl = so ? -1.0 - v_blur : v_blur;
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
                    float t = clamp((d - v_g.x) / max(v_g.y - v_g.x, 0.0001), 0.0, 1.0);
                    vec4 c = mix(v_c0, v_c1, t);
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
        /* PX-15B + PX-21: the blurred coverage of one butt stroke segment (axis: start and unit
         * direction, len: its length; u_border: half width, sigma, 1 / (sigma * sqrt 2)), shared by
         * the rectangular border glow and the polyline strips (#74 O8) */
        _lmGlslBorderBlur(): string {
            return `float lmErf(float x) {
                    float t = x * x;
                    return sign(x) * sqrt(max(0.0, 1.0 - exp(-t * (1.2732395 + 0.147 * t) / (1.0 + 0.147 * t))));
                }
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
                out vec4 fragColor;
                ${common}
                void main() {
                    float m = texture(u_mask, v_uv).a;
                    float b = lmBlur(u_hblur, v_uv, vec2(0.0, u_inv.y), u_sigma, u_radius);
                    float fa = m * u_body.a, sa = b * u_shadow.a;
                    float a = fa + sa * (1.0 - fa);
                    if (a <= 0.00001) discard;
                    vec3 pm = u_body.rgb * fa + u_shadow.rgb * sa * (1.0 - fa);
                    fragColor = vec4(pm / a, a);
                }`
            };
        },

        /*
         * The one shader compile + program link of the renderer, for every WebGL
         * context (this.gl, gridGl): the linked program, or null when a shader does
         * not compile or the program does not link; nothing it made is left behind
         * then, and the shader objects are always deleted after the link. label
         * names it in the message; throws: throw an Error instead of returning null.
         * Exception-safe (#74 PX-LINK-UPLOAD B): each object is held by this function as soon as it
         * is created, so a throw of shaderSource, compile, attach, link, detach or a log lookup
         * still deletes the temporary shaders and the failed program (a delete that throws does not
         * stop the others); it becomes the same null / Error as a failed compile. Only a program that
         * linked is returned and kept.
         * Does not use this, so it can be handed to the builders as a function.
         */
        _lmGlLinkProgram(gl, vsSource, fsSource, label, throws) {
            var name = label || 'WebGL';
            var /** @type {unknown} */ error: unknown = null;
            var /** @type {WebGLShader | null} */ vs: WebGLShader | null = null;
            var /** @type {WebGLShader | null} */ fs: WebGLShader | null = null;
            var /** @type {WebGLProgram | null} */ prog: WebGLProgram | null = null;
            var ok = false;
            /** @param {WebGLShader | null} shader @param {string} source */
            function compile(shader: WebGLShader | null, source: string) {
                /* null on a lost context: no shader, the same failure as a compile error */
                if (!shader) throw new Error(name + ' shader create failed (context lost)');
                gl.shaderSource(shader, source);
                gl.compileShader(shader);
                if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
                    throw new Error(name + ' shader compile failed: ' + gl.getShaderInfoLog(shader));
            }
            /** @param {WebGLShader | null} shader */
            function freeShader(shader: WebGLShader | null) {
                if (!shader) return;
                try { gl.deleteShader(shader); } catch (e) { /* the other objects are still deleted */ }
            }
            try {
                vs = gl.createShader(gl.VERTEX_SHADER);
                compile(vs, vsSource);
                fs = gl.createShader(gl.FRAGMENT_SHADER);
                compile(fs, fsSource);
                prog = gl.createProgram();
                /* null on a lost context: the shaders are deleted below, null or the Error is returned */
                if (!prog) throw new Error(name + ' program create failed (context lost)');
                gl.attachShader(prog, /** @type {WebGLShader} */ ((vs) as WebGLShader));
                gl.attachShader(prog, /** @type {WebGLShader} */ ((fs) as WebGLShader));
                gl.linkProgram(prog);
                if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
                    throw new Error(name + ' program link failed: ' + gl.getProgramInfoLog(prog));
                gl.detachShader(prog, /** @type {WebGLShader} */ ((vs) as WebGLShader));
                gl.detachShader(prog, /** @type {WebGLShader} */ ((fs) as WebGLShader));
                if (gl.isContextLost && gl.isContextLost()) throw new Error(name + ' context lost during link');
                ok = true;
            } catch (e) {
                error = e;
            } finally {
                /* the failed program first, so it holds no shader when they are deleted */
                if (!ok && prog) {
                    try { gl.deleteProgram(prog); } catch (e) { /* the shaders are still deleted */ }
                }
                freeShader(vs);
                freeShader(fs);
            }
            if (ok) return prog;
            var message = String((error instanceof Error && error.message) || error || name + ' program build failed');
            if (throws) throw new Error(message);
            console.warn('[LegendMod WebGL] ' + message);
            return null;
        },
        /* GLSL of the cursor bubble program (glBubbleProgram, drawWebGLBubbleBatchCursor): shared by
         * initWebGL and the PixiJS bubble mesh (render-pixi-fx.js) */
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
        /* GLSL of the line program (glLineProgram, drawWebGLLineBatch): shared by initWebGL and the
         * PixiJS line meshes (render-pixi-fx.js) */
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
        /* GLSL of the cell / virus program (glCellProgram): shared by initWebGL and the PixiJS body
         * mesh (render-pixi-cells.js), so both draw with one shader */
        _lmGlslCell() {
            return {
                vs: `#version 300 es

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
                flat out float v_isVirus;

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
                }`,
                fs: `#version 300 es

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
                    float packed =
                        floor(
                            packedValue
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

                        float strokeCoverage =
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

                            if (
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
                                glowCoverage =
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
                }`
            };
        },
        /* #74 PHASE3 / PX-LEGACY-FALLBACK: forgets the handles and the raw skin / text caches of a
         * retired MAIN WebGL generation (lost, failed, or about to be built again), so none of them
         * is used with the next context. Nothing is deleted (a lost or replaced context's objects);
         * never for a live pipeline. The grid context (gridGl and its members) is not touched, and
         * a context that had the second skin array keeps it off (it may have been the 128 MB too many). */
        _lmLegacyMainReset() {
            var names = [
                'glCellProgram', 'glCellVAO', 'glCellInstanceVBO',
                'glTextProgram', 'glTextVAO', 'glTextAtlasProgram', 'glTextAtlasVAO', 'glTextAtlasVBO',
                'glBubbleProgram', 'glBubbleVAO', 'glBubbleInstanceVBO',
                'glLineProgram', 'glLineVAO', 'glLineInstanceVBO',
                'glMbRingProgram', 'glMbRingVAO', 'glMbRingInstanceVBO',
                'glJellyProgram', 'glJellyVAO', 'glJellyVBO', 'glJellyIBO',
                'glJellyStrokeProgram', 'glJellyStrokeVAO', 'glJellyStrokeVBO', 'glJellyStrokeIBO'
            ];
            /* members chosen by name (each holds a GL object or null), as _lmGlDispose */
            var self = /** @type {Record<string, unknown>} */ ((/** @type {unknown} */ (((this)) as unknown)) as Record<string, unknown>);
            for (var i = 0; i < names.length; i++) self[names[i]] = null;
            if (this.glSkinArray2) this._lmSkinBankNo = true;
            this.glSkinArray = this.glSkinArray2 = null;
            this._lmSkinSrc = null;
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            this._glSkinLayers = null;
            this._lmSkinPut = null;
            this._lmSkinPutGl = null;
            this.glTextCache = new Map();
            this._lmTextBytes = 0;
            this._lmMassTex = null;
            this._lmMassBytes = 0;
            this._lmTextAtlas = null;
            /* a bank out of memory in the lost context turned the atlas off; the new one gets it again */
            this._lmTextAtlasOff = false;
            this._lmGlStMain = null;
            this._glJellyIdxCells = 0;
            this._gpuSceneActive = false;
            this._lmLegacyMainReady = null;
        },
        /* the loss of the current legacy canvas, once per loss (not PixiJS's, not a canvas let go) */
        _lmLegacyMainLost(cv) {
            if (this._lmPixi || cv !== this.glCanvas || this._lmLegacyLostCanvas === cv) return;
            this._lmLegacyLostCanvas = cv;
            this.gl = null;
            /* counted as "contextLost" until a context is back */
            this._lmGlLost = true;
            this._lmGlGen = (this._lmGlGen || 0) + 1;
            if (this._lmSkinReady) this._lmSkinPurge(this._lmSkinReady);
            this._lmLegacyMainReset();
        },
        initWebGL() {
            /* PixiJS owns glCanvas and the shared raw skin / text caches while it draws */
            if (this._lmPixi) return;
            var /** @type {WebGL2RenderingContext | null} */ gl: WebGL2RenderingContext | null = null;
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
                    var _self = this, _cv = this.glCanvas;
                    this.glCanvas.addEventListener('webglcontextlost', function (e) {
                        /* a canvas let go for PixiJS (_lmPixiAdopt): nothing to do */
                        if (_cv !== _self.glCanvas || _self._lmPixi) return;
                        e.preventDefault();
                        /* a second event of the same loss: already handled */
                        if (_self._lmLegacyLostCanvas === _cv) return;
                        console.warn('[LegendMod WebGL] Context lost — falling back to Canvas2D');
                        _self._lmLegacyMainLost(_cv);
                    }, false);
                    this.glCanvas.addEventListener('webglcontextrestored', function () {
                        /* rebuilt only after a loss of this canvas (a duplicate restore of a healthy one does nothing) */
                        if (_cv !== _self.glCanvas || _self._lmPixi || _self._lmLegacyLostCanvas !== _cv) return;
                        _self.initWebGL();
                        if (_self.gl && _self._lmLegacyMainReady === _self.gl) {
                            console.log('[LegendMod WebGL] Context restored — re-initialized');
                            _cv.style.display = '';
                            /* hidden again by _lmGlFrameStart while WebGL acceleration is off */
                            _self._lmGlHidden = false;
                        }
                        _self.resizeCanvas();
                    }, false);
                }
                /* antialias follows the "Anti-aliasing" setting (MSAA is costly on integrated GPUs) */
                /* premultipliedAlpha + blendFuncSeparate(SRC_ALPHA, ONE_MINUS_SRC_ALPHA, ONE, ONE_MINUS_SRC_ALPHA):
                 * translucent pixels (virus body, edges, text) were faded twice by the page compositor */
                gl = this.glCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: defaultmapsettings.glAntialias !== false, depth: true });
                if (!gl) return;
                /* lost already: Canvas2D until it is restored, nothing is built on it */
                if (gl.isContextLost && gl.isContextLost()) {
                    this._lmLegacyMainLost(this.glCanvas);
                    return;
                }
                /* this context's pipeline was completed and not lost since (a caller asked again,
                 * maybe after setting gl to null): it stays, nothing new is allocated */
                if (this._lmLegacyMainReady === gl && this._lmLegacyLostCanvas !== this.glCanvas) {
                    this.gl = gl;
                    return;
                }
                /* a restored context: its jobs queued before were of the lost one */
                if (this._lmLegacyLostCanvas === this.glCanvas) {
                    this._lmGlGen = (this._lmGlGen || 0) + 1;
                    if (this._lmSkinReady) this._lmSkinPurge(this._lmSkinReady);
                }
                /* no handle of an earlier generation survives an optional builder that fails now */
                this._lmLegacyMainReset();
                this.gl = gl;
                /* a restored context is the same object, with the default state */
                this._lmGlStReset(gl);
                /* what the context was made with: a context restored after a loss keeps it, so a
                 * change of Anti-aliasing needs a reload only while it differs (lmGlAAPending) */
                if (this._lmGlAA === undefined) this._lmGlAA = defaultmapsettings.glAntialias !== false;
                try { var _ca = gl.getContextAttributes(); if (_ca && typeof _ca.antialias === 'boolean') this._lmGlAAGot = _ca.antialias; } catch (e) { }

                /* the shared compile + link (_lmGlLinkProgram); the builders get it as a parameter */
                var createAndLinkProgram = this._lmGlLinkProgram;

                var unitQuad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
                var quadVBO = gl.createBuffer();
                gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
                gl.bufferData(gl.ARRAY_BUFFER, unitQuad, gl.STATIC_DRAW);

                /* (the legacy circle and border programs, their instance buffer and VAOs were
                 * removed with their unused draw functions) */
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
                var cellVsSource = this._lmGlslCell().vs;

                var cellFsSource = this._lmGlslCell().fs;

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

                this._lmGlVao(gl, this.glCellVAO);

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

                this._lmGlVao(gl, null);

                this.glCellInstanceData =
                    new Float32Array(
                        this.glCellMaxInstances *
                        10
                    );

                // Skin TEXTURE_2D_ARRAY (512×512, 128 layers, ~128 MB VRAM)
                /* the second skin array is made again only when needed; never again once a
                 * context that had one was lost (_lmLegacyMainReset above) */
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
                    this._lmGlVao(gl, this.glTextVAO);
                    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
                    var a_text_pos = gl.getAttribLocation(textProgram, 'a_pos');
                    gl.enableVertexAttribArray(a_text_pos);
                    gl.vertexAttribPointer(a_text_pos, 2, gl.FLOAT, false, 0, 0);
                    this._lmGlVao(gl, null);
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

                // ===== WebGL2 Gradient Bubble Shader (for drawBCursorTracking; opponent bubbles are Canvas2D) =====
                var bubbleGlsl = this._lmGlslBubble(), bubbleVs = bubbleGlsl.vs;
                var bubbleFs = bubbleGlsl.fs;
                var bubbleProg = createAndLinkProgram(gl, bubbleVs, bubbleFs);
                if (bubbleProg) {
                    this.glBubbleProgram = bubbleProg;
                    this.u_bubble_viewCenter = gl.getUniformLocation(bubbleProg, 'u_viewCenter');
                    this.u_bubble_viewScale = gl.getUniformLocation(bubbleProg, 'u_viewScale');

                    this.glBubbleVAO = gl.createVertexArray();
                    this._lmGlVao(gl, this.glBubbleVAO);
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
                    this._lmGlVao(gl, null);
                    this.glBubbleData = new Float32Array(2000 * 9);
                }

                // ===== WebGL2 Line Shader (solid and Canvas2D-compatible dashed lines) =====
                var lineGlsl = this._lmGlslLine(), lineVs = lineGlsl.vs;

                var lineFs = lineGlsl.fs;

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

                    this._lmGlVao(gl, this.glLineVAO);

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

                    this._lmGlVao(gl, null);

                    this.glLineData =
                        new Float32Array(
                            200 * 8
                        );
                }


                var self = this;
                /*
                 * Register once (initWebGL runs again on every context restore).
                 * Do not hide glCanvas here: nothing ever showed it again, so after
                 * a restore cells were drawn into a hidden canvas (empty world).
                 * gl = null (other lost handler) already routes drawing to Canvas2D.
                 */
                /* once per canvas (a canvas made after a PixiJS drop gets its own); a loss on a
                 * canvas that is no longer glCanvas (PixiJS adopting: loseContext on the old one)
                 * starts no cooldown */
                if (this._glCooldownCanvas !== this.glCanvas) {
                    this._glCooldownListenerAdded = true;
                    var _cd = this._glCooldownCanvas = this.glCanvas;
                    _cd.addEventListener('webglcontextlost', function (event) {
                        event.preventDefault();
                        if (_cd !== self.glCanvas) return;
                        self._webglDisabledUntil = Date.now() + 5000;
                        self._gpuSceneActive = false;
                    }, false);
                }
                if (!this.glCellProgram || !this.glCellVAO || !this.glCellInstanceVBO ||
                    (gl.isContextLost && gl.isContextLost())) throw new Error('Main WebGL pipeline incomplete');
                /* completed: a repeated initWebGL on this context allocates nothing */
                this._lmLegacyMainReady = gl;
                this._lmLegacyLostCanvas = null;
                this._lmGlLost = false;
            } catch (e) {
                console.warn('[WebGL2 Instanced Renderer] Initialization failed, falling back to 2D Canvas:', e);
                /* the owner is forgotten first (callbacks of the failed canvas do nothing), then the
                 * canvas is detached (also one without a parent) and only its own main context let go;
                 * the grid context stays */
                var failed = this.glCanvas, failedGl = gl || this.gl;
                this.gl = null;
                this.glCanvas = null;
                this._lmGlGen = (this._lmGlGen || 0) + 1;
                this._lmLegacyMainReset();
                this._lmLegacyLostCanvas = null;
                if (this._glCooldownCanvas === failed) this._glCooldownCanvas = null;
                try {
                    if (failed) {
                        failed.style.display = 'none';
                        if (failed.parentNode) failed.parentNode.removeChild(failed);
                    }
                } catch (removeError) { }
                try {
                    if (failedGl && !(failedGl.isContextLost && failedGl.isContextLost())) {
                        var ext = failedGl.getExtension('WEBGL_lose_context');
                        if (ext) ext.loseContext();
                    }
                } catch (releaseError) { }
            }
        },

        /* own: asked for by the player's own (or a multibox unit's) cell, uploaded before other skins */
        /* The context the skin texture arrays live in: gl, or the PixiJS renderer's (its state
         * cache is reset before PixiJS draws again: rawGl). peek: a caller that only asks whether
         * there is one: no reset for it */
        _lmSkinGl(peek) {
            if (this.gl) return this.gl;
            var P = this._lmPixi;
            if (!P || !P.skins || P.lost) return null;
            if (!peek) P.rawGl = true;
            return /** @type {WebGL2RenderingContext} */ ((P.gl) as WebGL2RenderingContext);
        },
        uploadSkinTexture(sourceNode, keyNode, own) {
            /* no skin array while WebGL is off for a while (_lmGlSkinRelease) */
            if (!this._lmSkinGl(true) || !this.glSkinArray || !sourceNode) return -1;

            /* a string sourceNode: node becomes keyNode (the canvas) below, or it returns */
            var node = /** @type {LmSkinNode} */ ((keyNode || sourceNode) as LmSkinNode);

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
                /* the node's job and the key's job are looked up apart: a job of an earlier
                 * context under either loses only its pending identity (#74 PX-SKIN-PENDING-EPOCH);
                 * its decode keeps its bytes until it settles or the ready queue drops it */
                var byNode = pend.nodes.get(node);
                var byKey = typeof sourceNode === 'string' ? pend.keys[sourceNode] : null;
                if (byNode && byNode.gen !== this._lmGlGen) {
                    this._lmUnlinkSkinJob(byNode);
                    byNode = undefined;
                }
                if (byKey && byKey.gen !== this._lmGlGen) {
                    this._lmUnlinkSkinJob(byKey);
                    byKey = null;
                }
                var pendJob = byNode || byKey;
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
             * nothing is queued or decoded for it. Only asked here: a second array is made by the
             * upload that takes its layer, not for a skin that is not admitted (#74 PX-SKIN-BANK-RESIDENCY) */
            if (this._lmSkinLayerFree(true) < 0) return -1;

            /* Decoded skin images and canvases go the async way: a canvas as texSubImage3D source
             * is read back from the GPU synchronously (15-65 ms main-thread stall per new skin).
             * Only a node without a size stays here (_lmQueueSkinUpload). */
            if (this._lmQueueSkinUpload(node, typeof sourceNode === 'string' ? sourceNode : null, own)) {
                return -1;
            }

            var gl = /** @type {WebGL2RenderingContext} */ ((this._lmSkinGl()) as WebGL2RenderingContext);
            var size = this.glSkinTexSize || 512;
            if (typeof this._lmGlForgetDrawArrays === 'function') this._lmGlForgetDrawArrays(gl);

            try {
                var srcCanvas = this._lmSkinSized(node, size);
                /* the destination once the source is ready (a second array may be made for it now);
                 * no layer or no array for it: nothing is reserved or written, the next draw asks again */
                var layer = this._lmSkinLayerFree();
                var dst = this._lmSkinArrayOf(layer);
                if (!dst) return -1;
                var gen = this._lmGlGen || 0, base = this.glSkinArray;
                /* reserve before the first write (#74 PX-STATIC-SKIN-OWNERSHIP): the skin that had
                 * this layer loses its keys now, so a throw from here on leaves no old key pointing at
                 * pixels that may be overwritten (a failed source above keeps the old skin) */
                this._lmSkinLayerStore(layer, node, typeof sourceNode === 'string' ? [sourceNode] : []);

                gl.bindTexture(gl.TEXTURE_2D_ARRAY, dst);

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
                /* a context lost or a skin array replaced meanwhile: nothing is published */
                if (!this._lmSkinPutSame(gl, gen, base, dst, layer)) return -1;
                /* published only after the upload and the unbind */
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
            /* no 2D context: both callers catch it as a failed upload (-1, fresh scratch next time) */
            if (!tmpCtx) throw new Error('skin scratch canvas: no 2D context');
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
        /* generation of gl, one up on every webglcontextlost and webglcontextrestored: a restored
         * context is the same object, so a skin job (LmSkinJob.gen) decoded or queued before a
         * loss is told from one of the current context by this number, not by gl */
        _lmGlGen: 0,
        _lmQueueSkinUpload(node, key, own) {
            if (!node) return false;
            var src = node._lmSrc || node;
            var bitmap = typeof createImageBitmap === 'function' && !node._lmBmpFail && typeof HTMLImageElement !== 'undefined' &&
                src instanceof HTMLImageElement && src.complete && src.naturalWidth > 0 && !src._failed;
            var canvas = !bitmap && typeof HTMLCanvasElement !== 'undefined' && node instanceof HTMLCanvasElement && node.width > 0 && node.height > 0;
            var sync = !bitmap && !canvas && (node.width > 0 && node.height > 0 || /* undefined on a canvas: > 0 is false then */ /** @type {number} */ ((node.naturalWidth) as number) > 0 && /** @type {number} */ ((node.naturalHeight) as number) > 0);
            if (!bitmap && !canvas && !sync) return false;
            var size = this.glSkinTexSize || 512;
            /* same intermediate size as before: the cacheSkin canvas (512 / graphics) */
            var w = node !== src && node.width > 0 ? node.width : size;
            var h = node !== src && node.height > 0 ? node.height : size;
            var bytes = bitmap ? w * h * 4 : 0;
            if (bitmap && ((this._lmSkinBmpN || 0) >= this._lmSkinBmpMax ||
                (this._lmSkinQBytes || 0) > 0 && this._lmSkinQBytes + bytes > this._lmSkinQueueBytesMax)) return true;
            var pend = this._lmSkinPend || (this._lmSkinPend = { nodes: new WeakMap(), keys: {} });
            /* seen: the last frame a draw asked for it (_lmSkinStale); gen: the context it was asked in (_lmGlGen) */
            /** @type {LmSkinJob} */
            var job: LmSkinJob = { node: node, keys: key ? [key] : [], clip: !!node._lmCircle && node !== src, seen: this._glSkinFrame || 0, bytes: bytes, sync: sync, bmp: null, own: !!own, gen: this._lmGlGen };
            pend.nodes.set(node, job);
            if (key) pend.keys[key] = job;
            var self = this;
            if (!bitmap) {
                /* the canvas (or picture) itself is uploaded, as the synchronous upload used it */
                (this._lmSkinReady || (this._lmSkinReady = [])).push(job);
                this._lmScheduleSkinUploads();
                return true;
            }
            var opts = /** @type {ImageBitmapOptions} */ (({ resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }) as ImageBitmapOptions);
            var r = node !== src && node._lmSrcRect;
            /** @param {ImageBitmapSource} from */
            var make = function (from: ImageBitmapSource) {
                try {
                    return r ? createImageBitmap(from, r[0], r[1], r[2], r[3], opts) : createImageBitmap(from, opts);
                } catch (e) {
                    return Promise.reject(e);
                }
            };
            this._lmSkinBmpN = (this._lmSkinBmpN || 0) + 1;
            this._lmSkinQBytes = (this._lmSkinQBytes || 0) + bytes;
            job.decoding = true;
            function current() {
                return job.gen === self._lmGlGen && pend.nodes.get(node) === job &&
                    self._lmSkinPend === pend && !self._lmSkinStale(job) && !!self._lmSkinGl(true);
            }
            var p = src._lmBlob ? make(src._lmBlob).catch(function (error) {
                if (!current()) throw error;
                return make(src);
            }) : make(src);
            p.then(function (bmp) {
                self._lmSkinBmpN--;
                job.decoding = false;
                /* no context, the context was lost (or lost and restored) while it decoded, or no
                 * draw asked for it lately: closed now, not kept in the queue (the next draw asks again) */
                if (!current()) {
                    self._lmDropSkinJob(job);
                    try { bmp.close(); } catch (e) { }
                    return;
                }
                job.bmp = bmp;
                (self._lmSkinReady || (self._lmSkinReady = [])).push(job);
                self._lmScheduleSkinUploads();
            }, function () {
                self._lmSkinBmpN--;
                job.decoding = false;
                /* An obsolete failure must not disable bitmap decoding for
                 * a replacement job on the current context. */
                if (current()) node._lmBmpFail = true;
                self._lmDropSkinJob(job);
            });
            return true;
        },
        _lmDropSkinJob(job) {
            if (job.video) {
                if (job.e && job.e.pending === job) job.e.pending = null;
                return;
            }
            // Removing a pending-map entry cannot cancel createImageBitmap.
            // Keep its reservation until the underlying decode settles.
            if (job.bytes && !job.decoding) {
                this._lmSkinQBytes -= job.bytes;
                job.bytes = 0;
            }
            this._lmUnlinkSkinJob(job);
        },
        /* a static job's pending identity only (its node and keys, where they still name it): no
         * byte, decode count or bitmap change, those stay with its decode callback or the ready queue */
        _lmUnlinkSkinJob(job) {
            var pend = this._lmSkinPend;
            if (!pend) return;
            if (pend.nodes.get(job.node) === job) pend.nodes.delete(job.node);
            for (var i = 0; i < job.keys.length; i++) {
                if (pend.keys[job.keys[i]] === job) delete pend.keys[job.keys[i]];
            }
        },
        /* a static job of the current context that is still the pending job of its node */
        _lmStaticSkinJobCurrent(job) {
            var p = this._lmSkinPend;
            return job.gen === this._lmGlGen && !!p && p.nodes.get(job.node) === job;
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
                if (!this._lmSkinStale(job) && (job.video ? job.gen === this._lmGlGen && !!job.e && job.e.pending === job && this._lmVideoJobCurrent(job) :
                    this._lmStaticSkinJobCurrent(job))) {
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
                if (job.video) {
                    self._lmUploadVideoJob(job);
                    return;
                }
                var bmp = job.bmp;
                job.bmp = null;
                self._lmUploadSkinJob(job, bmp);
            });
            var pick = this._lmSkinUpPick || (this._lmSkinUpPick = function (q, now, seenMs) {
                var lane = self._lmSkinLane || (self._lmSkinLane = { starved: false, lastVideo: false });
                return lmSkinJobPick(q, now, seenMs, lane);
            });
            var tick = this._lmSkinUpTick || (this._lmSkinUpTick = function (stamp) {
                self._lmSkinRaf = 0;
                var q = self._lmSkinReady || [];
                /* a throw of the purge or the run still asks for the next frame while jobs wait
                 * (#74 PX-SKIN-SCHEDULER); the error itself is not caught */
                try {
                    self._lmSkinPurge(q);
                    var lane = self._lmSkinLane || (self._lmSkinLane = { starved: false, lastVideo: false });
                    var hasVideo = false;
                    for (var qi = 0; qi < q.length; qi++) {
                        if (q[qi] && q[qi].video) { hasVideo = true; break; }
                    }
                    self._lmSkinJobMs = lmSkinJobsRun(q, 4, self._lmSkinJobMs || 0, lmClockMs, self._glSkinFrame || 0, 2, run, lmSkinSlack(), stamp, lane, hasVideo ? pick : undefined);
                } finally {
                    /* the queue read again: its owner may have replaced it */
                    if ((self._lmSkinReady || []).length) self._lmScheduleSkinUploads();
                }
            });
            this._lmSkinRaf = requestAnimationFrame(tick);
        },
        _lmUploadSkinJob(job, bmp) {
            /* from here on the finally closes the handed-over bitmap whatever throws */
            try {
                this._lmDropSkinJob(job);
                var gl = this._lmSkinGl();
                var node = /** @type {LmSkinNode} */ ((job.node) as LmSkinNode);
                var keys = job.keys;
                var i;
                /* a job queued before a context loss (or loss and restore): dropped, the next draw asks again */
                if (!gl || gl.isContextLost() || !this.glSkinArray || job.gen !== this._lmGlGen) return;
                if (!this.glSkinNodeMap) this.glSkinNodeMap = new WeakMap();
                var known = this.glSkinNodeMap.get(node);
                if (typeof known !== 'number') {
                    /* every layer was drawn in this or the previous frame: dropped, the next
                     * draw asks again (asked without making a second array: that is done below,
                     * once the source is ready) */
                    if (this._lmSkinLayerFree(true) < 0) return;
                    var size = this.glSkinTexSize || 512;
                    var cv;
                    if (bmp) {
                        /* cut on the CPU canvas as before: a GPU canvas draws the circle edge a little differently */
                        cv = this._lmSkinCpuScratch;
                        if (!cv) {
                            /* the scratch canvas keeps its 2D context on it */
                            cv = this._lmSkinCpuScratch = /** @type {LmSkinCanvas} */ ((document.createElement('canvas')) as LmSkinCanvas);
                            cv._lmCtx = cv.getContext('2d', { willReadFrequently: true });
                        }
                        if (cv.width !== size || cv.height !== size) {
                            cv.width = size;
                            cv.height = size;
                        }
                        var ctx = cv._lmCtx;
                        /* no 2D context: what the catch below did with the TypeError (fresh scratch next time; finally closes bmp) */
                        if (!ctx) {
                            this._lmSkinCpuScratch = null;
                            return;
                        }
                        ctx.save();
                        try {
                            ctx.clearRect(0, 0, size, size);
                            if (job.clip) {
                                ctx.beginPath();
                                ctx.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI, false);
                                ctx.clip();
                            }
                            ctx.drawImage(bmp, 0, 0, size, size);
                        } finally { ctx.restore(); }
                    }
                    try {
                        /* a canvas without an image: the canvas itself, at the layer size (as the synchronous upload) */
                        if (!bmp) cv = this._lmSkinSized(node, size);
                        /* the source is ready: this admitted job takes its layer (a second array may
                         * be made for it now); none, or no array for it: dropped before any write */
                        var layer = this._lmSkinLayerFree();
                        var dst = this._lmSkinArrayOf(layer);
                        if (!dst) return;
                        var gen = this._lmGlGen || 0, base = this.glSkinArray;
                        /* reserve the layer before the GPU write (as the synchronous upload); the new
                         * skin's keys are published after it */
                        this._lmSkinLayerStore(layer, node, keys);
                        /* job.sync: any other picture, uploaded from itself exactly as the synchronous path did */
                        window.lmCounters && window.lmCounters.inc('textureUploads');
                        /* cv is set: the scratch above with bmp, _lmSkinSized without */
                        if (job.sync || !this._lmSkinGpuPut(/** @type {LmSkinNode} */ ((cv) as LmSkinNode), layer, !!bmp)) {
                            if (typeof this._lmGlForgetDrawArrays === 'function') this._lmGlForgetDrawArrays(gl);
                            gl.bindTexture(gl.TEXTURE_2D_ARRAY, dst);
                            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer % (this.glSkinMaxLayers || 128), size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, /** @type {LmSkinNode} */ ((cv) as LmSkinNode));
                            gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
                        }
                    } catch (upErr) {
                        /* as the synchronous path: a tainted canvas stays tainted, start a fresh one */
                        this._lmSkinCpuScratch = null;
                        this._lmSkinGpuScratch = null;
                        this._lmSkinScratch = null;
                        if (typeof this._lmGlForgetDrawArrays === 'function') this._lmGlForgetDrawArrays(gl);
                        try { gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } catch (unbindError) { }
                        if (this.glSkinMap) {
                            for (i = 0; i < keys.length; i++) this.glSkinMap[keys[i]] = -1;
                        }
                        return;
                    }
                    /* a context lost or a skin array replaced meanwhile: nothing is published */
                    if (!this._lmSkinPutSame(gl, gen, base, dst, layer)) return;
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
            if (typeof this._lmGlForgetDrawArrays === 'function') this._lmGlForgetDrawArrays(gl);
            /* PixiJS: a texture array source made by it (_lmPixiTexArray, render-pixi-text.js) */
            var px = this.gl ? null : this._lmPixiTexArray(512, 512, 128);
            var tex = px ? px.tex : gl.createTexture();
            try {
                if (!tex) throw new Error('skin texture allocation failed');
                gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
                if (!px) gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 512, 512, 128);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            } catch (e) {
                try { if (px) px.src.destroy(); else if (tex) gl.deleteTexture(tex); } catch (cleanup) { }
                throw e;
            } finally { try { gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } catch (cleanup) { } }
            this.glSkinArray = tex;
            this._lmSkinSrc = [px ? px.src : null, null];
            this.glSkinTexSize = 512;
            this.glSkinMaxLayers = 128;
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            /* which skin owns each layer and when it was last drawn (lmSkinLayerPick) */
            this._glSkinLayers = lmSkinLayersNew(this.glSkinMaxLayers);
        },
        /* both skin texture arrays freed (WebGL off for a while): the skins are uploaded again
         * once WebGL draws them (_lmGlSkinArrayMake on turning it on) */
        _lmGlSkinRelease() {
            var gl = this._lmSkinGl(), ps = this._lmSkinSrc;
            var first = this.glSkinArray, second = this.glSkinArray2;
            if (gl && typeof this._lmGlForgetDrawArrays === 'function') this._lmGlForgetDrawArrays(gl);
            this._lmSkinSrc = null;
            this.glSkinArray = null;
            this.glSkinArray2 = null;
            if (ps && (ps[0] || ps[1])) {
                /* Pixi owns its GL textures. Each source is released independently. */
                try { if (ps[1]) ps[1].destroy(); } catch (e) { }
                try { if (ps[0] && ps[0] !== ps[1]) ps[0].destroy(); } catch (e) { }
            } else if (gl && !(gl.isContextLost && gl.isContextLost())) {
                try { if (second) gl.deleteTexture(second); } catch (e) { }
                try { if (first && first !== second) gl.deleteTexture(first); } catch (e) { }
            }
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
         * Canvas2D background and grid show through). WebGL acceleration
         * turned off: the empty GL canvas is cleared once and hidden (not cleared and composited
         * every frame), and after 10 s off the skin texture arrays (128-256 MB) are freed; turned
         * on again, it shows and the skin array is made again. */
        _lmGlFrameStart(now) {
            /* PixiJS: loaded beside WebGL, adopted, dropped, or its layers start empty (render-pixi-init.js) */
            if (this._lmPixiTick) this._lmPixiTick(now);
            var gl = this.gl;
            if (this._lmGlOff()) {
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
            /* the depth is cleared only with depth writes on (a pass may have left them off);
             * blending is set by every pass itself (_lmGlPass) */
            this._lmGlDepthMask(gl, true);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        },
        /* the skin upload program (_lmSkinPut) of gl: published only when every handle was made;
         * a failure deletes what this call made (#74 PX-30), and skins are uploaded from their canvas */
        initWebGLSkinPut(gl, createAndLinkProgram) {
            this._lmSkinPut = null;
            /* each handle is stored here as soon as it is made, so a throw loses none of them */
            var /** @type {{ prog: WebGLProgram | null, vao: WebGLVertexArrayObject | null, fb: WebGLFramebuffer | null, src: WebGLTexture | null, lut: WebGLTexture | null }} */ g: { prog: WebGLProgram | null, vao: WebGLVertexArrayObject | null, fb: WebGLFramebuffer | null, src: WebGLTexture | null, lut: WebGLTexture | null } = { prog: null, vao: null, fb: null, src: null, lut: null };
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
                g.prog = prog;
                g.vao = gl.createVertexArray();
                g.fb = gl.createFramebuffer();
                g.src = gl.createTexture();
                g.lut = gl.createTexture();
                /* null on a lost context: nothing is published */
                if (!g.vao || !g.fb || !g.src || !g.lut) throw new Error('skin upload objects not created');
                this._lmGlProgram(gl, prog);
                gl.uniform1i(gl.getUniformLocation(prog, 'u_src'), 2);
                gl.uniform1i(gl.getUniformLocation(prog, 'u_lut'), 3);
                this._lmGlProgram(gl, null);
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
                this._lmSkinPut = { prog: prog, vao: g.vao, fb: g.fb, src: g.src, lut: g.lut };
            } catch (e) {
                console.warn('[LegendMod WebGL] GPU skin upload unavailable; skins are uploaded from their canvas:', e);
                try { gl.activeTexture(gl.TEXTURE0); } catch (e2) { }
                /* the program state owner forgets the failed program before it is deleted */
                try { this._lmGlProgram(gl, null); } catch (e2) { }
                /* each delete on its own: one that throws does not keep the others */
                try { if (g.vao) gl.deleteVertexArray(g.vao); } catch (e2) { }
                try { if (g.fb) gl.deleteFramebuffer(g.fb); } catch (e2) { }
                try { if (g.src) gl.deleteTexture(g.src); } catch (e2) { }
                try { if (g.lut) gl.deleteTexture(g.lut); } catch (e2) { }
                try { if (g.prog) gl.deleteProgram(g.prog); } catch (e2) { }
                this._lmSkinPut = null;
            }
        },
        /* src (size x size) into the layer; copy: src is a CPU canvas (copied onto a GPU canvas
         * first). False when the program is missing or the layer cannot be drawn into (then the
         * caller uploads from the canvas). Throws as texImage2D does (tainted canvas). */
        _lmSkinGpuPut(src, layer, copy) {
            var g = this._lmSkinPut, gl = this._lmSkinGl(), size = this.glSkinTexSize || 512, arr = this._lmSkinArrayOf(layer);
            if (!g || !gl || !arr) return false;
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
                /* no 2D context: the bail-out above (the caller uploads from the canvas); a fresh scratch next time */
                if (!gc._lmCtx) {
                    this._lmSkinGpuScratch = null;
                    return false;
                }
                gc._lmCtx.globalCompositeOperation = 'copy';
                gc._lmCtx.drawImage(src, 0, 0);
                src = gc;
            }
            /* these are kept on the JS side by the browser: no wait for the GPU */
            var unit = gl.getParameter(gl.ACTIVE_TEXTURE), pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
            try {
                try {
                    gl.activeTexture(gl.TEXTURE3);
                    gl.bindTexture(gl.TEXTURE_2D, g.lut);
                    gl.activeTexture(gl.TEXTURE2);
                    gl.bindTexture(gl.TEXTURE_2D, g.src);
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
                } finally {
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
                    gl.activeTexture(unit);
                }
                var prog = gl.getParameter(gl.CURRENT_PROGRAM), vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING), fb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
                var caps = [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.STENCIL_TEST, gl.DITHER], on = [], i, drawn = false;
                try {
                    for (i = 0; i < caps.length; i++) {
                        on.push(gl.isEnabled(caps[i]));
                        if (on[i]) gl.disable(caps[i]);
                    }
                    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, g.fb);
                    /* checked at the top: the layer has its array */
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
                    for (i = 0; i < on.length; i++) if (on[i]) gl.enable(caps[i]);
                }
                return drawn;
            } finally {
                /* set here past the state cache: what it knows of this context is forgotten */
                this._lmGlStReset(gl);
            }
        },

        /* Skin layer bookkeeping around lmSkinLayersNew / lmSkinLayerPick / lmSkinLayerTake.
         * Created again with the texture array in initWebGL (also after a context restore). */
        _lmSkinLayers() {
            return this._glSkinLayers || (this._glSkinLayers = lmSkinLayersNew((this.glSkinMaxLayers || 128) * (this.glSkinArray2 ? 2 : 1)));
        },
        /* the layer the next upload may write, or -1. Every layer drawn in this or the previous
         * frame (more than 128 skins on screen): a second texture array instead of leaving the
         * rest body-only; layers 128-255 are in it. peek: only whether there is one, nothing grows
         * (>= 0 also when the second array could still be made: the upload that takes the layer
         * makes it, #74 PX-SKIN-BANK-RESIDENCY) */
        _lmSkinLayerFree(peek) {
            var st = this._lmSkinLayers(), frame = this._glSkinFrame || 0, map = this.glSkinMap;
            /* every layer taken: the layers of the skins our players are assigned count as drawn
             * in this frame (application._lmActiveSkinKeys), so an off-screen unit keeps its skin */
            if (st.next >= st.max && map && typeof application !== 'undefined' && application && application._lmActiveSkinKeys) {
                var act = application._lmActiveSkinKeys();
                for (var i = 0; i < act.length; i++) {
                    lmSkinLayerTouch(st, map[act[i]], frame);
                    lmSkinLayerTouch(st, map[act[i] + '_cached3'], frame);
                }
            }
            var layer = lmSkinLayerPick(st, frame);
            if (layer < 0 && peek) return st.max === (this.glSkinMaxLayers || 128) && this._lmSkinBankCan() ? st.max : -1;
            if (layer < 0 && st.max === (this.glSkinMaxLayers || 128) && this._lmSkinBankAdd()) {
                lmSkinLayersGrow(st, this.glSkinMaxLayers || 128);
                layer = lmSkinLayerPick(st, this._glSkinFrame || 0);
            }
            return layer;
        },
        /* the second skin texture array (as the first: 128 layers of 512 px, 128 MB), made the
         * first time more than 128 skins are drawn in two frames; until then nothing is held */
        _lmSkinBankAdd() {
            var gl = this._lmSkinGl(), n = this.glSkinMaxLayers || 128, size = this.glSkinTexSize || 512;
            if (!gl || !this._lmSkinBankCan()) return false;
            if (typeof this._lmGlForgetDrawArrays === 'function') this._lmGlForgetDrawArrays(gl);
            var px: ReturnType<DrawRender['_lmPixiTexArray']> | null = null;
            var tex: WebGLTexture | null = null;
            try {
                px = this.gl ? null : this._lmPixiTexArray(size, size, n);
                tex = px ? px.tex : gl.createTexture();
                if (!tex) throw new Error('second skin texture allocation failed');
                gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
                if (!px) gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, size, size, n);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                if (px) (this._lmSkinSrc as (LmPixiSource | null)[])[1] = px.src;
                this.glSkinArray2 = tex;
                return true;
            } catch (e) {
                try { if (px) px.src.destroy(); else if (tex) gl.deleteTexture(tex); } catch (cleanup) { }
                /* a failure of a context lost meanwhile says nothing about memory: that generation
                 * ends, the restored one may try again (#74 PX-30); any other failure keeps it off */
                var lostNow = false;
                try { lostNow = !!(gl.isContextLost && gl.isContextLost()); } catch (lostError) { }
                if (!lostNow) this._lmSkinBankNo = true;
                return false;
            } finally { try { gl.bindTexture(gl.TEXTURE_2D_ARRAY, null); } catch (cleanup) { } }
        },
        /* whether the second skin array can be made now (nothing is made here). The shaders take
         * layers from 128 on from it */
        _lmSkinBankCan() {
            var gl = this._lmSkinGl(true);
            return (this.glSkinMaxLayers || 128) === 128 && !!gl && !!this.glSkinArray && !this.glSkinArray2 && !this._lmSkinBankNo &&
                !(gl.isContextLost && gl.isContextLost());
        },
        /* the texture array that holds skin layer l (layer l - 128 of the second one from 128 on);
         * null for anything but a whole layer of an array that exists (#74 PX-SKIN-BANK-RESIDENCY:
         * -1, 100000 or 128 without a second array are not written into the first one) */
        _lmSkinArrayOf(l) {
            var n = this.glSkinMaxLayers || 128;
            if (!Number.isInteger(l) || l < 0 || l >= 2 * n) return null;
            return (l < n ? this.glSkinArray : this.glSkinArray2) || null;
        },
        /* after a skin write: still the context generation, the first skin array and the layer's
         * array it began with, and the context not lost (#74 PX-STATIC-SKIN-OWNERSHIP D). Else the
         * maps describe other arrays now: the new keys are not published (and no newer ones dropped) */
        _lmSkinPutSame(gl, gen, base, dst, layer) {
            return gen === (this._lmGlGen || 0) && base === this.glSkinArray && dst === this._lmSkinArrayOf(layer) &&
                !(gl.isContextLost && gl.isContextLost());
        },
        /* both skin arrays for a cell or jelly draw: the first on unit 0, the second on unit 11
         * (no other program samples there; while there is none, the first again: a sampler needs
         * a texture array bound) */
        _lmSkinBind(gl) {
            this._lmGlBindDrawArray(gl, gl.TEXTURE11, this.glSkinArray2 || this.glSkinArray);
            if (!this._lmGlBindDrawArray(gl, gl.TEXTURE0, this.glSkinArray)) gl.activeTexture(gl.TEXTURE0);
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
                if (node && !node._failed && (/** @type {number} */ ((node.naturalWidth) as number) > 0 || node.width > 0)) layer = this.uploadSkinTexture(key, node, false);
            }
            if (!(layer >= 0)) return -1;
            application._lmTouchSkin(key);
            this._lmSkinLayerUsed(layer);
            return layer;
        },
        /* reserve a layer for a new owner before writing into it: the layer now belongs to node
         * (looked up by keys); the skin that held it before loses only its own mappings (and is
         * uploaded again when next drawn). Callers publish the new URL / node mappings only after
         * the upload succeeded */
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
        _lmSkinLayerOwned(layer, node, key) {
            var st = this._glSkinLayers;
            if (!st || !(layer >= 0) || layer >= st.max || layer !== Math.floor(layer)) return false;
            var owner = st.owner[layer];
            if (!owner || !owner.node) return false;
            var ref = owner.node;
            var current = typeof WeakRef === 'function' && ref instanceof WeakRef ? ref.deref() : ref;
            return current === node &&
                owner.keys.indexOf(key) >= 0 &&
                !!this.glSkinMap && this.glSkinMap[key] === layer &&
                !!this.glSkinNodeMap && this.glSkinNodeMap.get(node) === layer;
        },
        _lmPixiVideoCan() {
            var P = this._lmPixi;
            return !!(P && P.skins && !P.lost && !this.gl && this.glSkinArray &&
                this._lmSkinPut && defaultmapsettings.videoSkins && this._lmPixiActive());
        },
        _lmVideoCrop(w, h, cover, out) {
            if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) return false;
            var sw = cover ? Math.min(w, h) : w, sh = cover ? Math.min(w, h) : h;
            out[0] = (w - sw) * 0.5;
            out[1] = (h - sh) * 0.5;
            out[2] = sw;
            out[3] = sh;
            return true;
        },
        /* The net playback count of a file-backed video (getVideoPlaybackQuality: totalVideoFrames
         * less droppedVideoFrames), a hint that its picture moved on while the decoded-frame serial
         * of its clock (_lmVideoSkins.frameClock) stayed the same; null for a stream (srcObject),
         * without the API, or for counters that are not whole numbers 0 <= dropped <= total. */
        _lmPixiVideoQuality(v: HTMLVideoElement): number | null {
            try {
                if (!v || v.srcObject || typeof v.getVideoPlaybackQuality !== 'function') return null;
                var q = v.getVideoPlaybackQuality();
                var t = q ? q.totalVideoFrames : NaN, d = q ? q.droppedVideoFrames : NaN;
                if (!Number.isSafeInteger(t) || !Number.isSafeInteger(d) || t < 0 || d < 0 || d > t) return null;
                return t - d;
            } catch (e) {
                return null;
            }
        },
        _lmPixiVideoSized(P, v, cover) {
            var sz = this.glSkinTexSize || 512;
            var crop = P.videoCrop || (P.videoCrop = new Float64Array(4));
            if (!this._lmVideoCrop(v.videoWidth, v.videoHeight, cover, crop)) return null;
            var cv = P.videoScratch;
            if (!cv) {
                cv = P.videoScratch = document.createElement('canvas');
                cv._lmCtx = cv.getContext('2d', { willReadFrequently: true });
            }
            if (!cv._lmCtx) {
                P.videoScratch = null;
                return null;
            }
            if (cv.width !== sz || cv.height !== sz) {
                cv.width = sz;
                cv.height = sz;
            }
            var c = cv._lmCtx;
            c.save();
            try {
                c.setTransform(1, 0, 0, 1, 0, 0);
                c.globalAlpha = 1;
                c.globalCompositeOperation = 'copy';
                c.drawImage(v, crop[0], crop[1], crop[2], crop[3], 0, 0, sz, sz);
            } catch (e) {
                P.videoScratch = null;
                return null;
            } finally {
                c.restore();
            }
            return cv;
        },
        _lmPixiVideoLayer(url, cell, forJelly) {
            if (!this._lmPixiVideoCan()) return -1;
            var P = this._lmPixi, lm = window.legendmod;
            if (!P || !lm || lm.gameMode === ':teams') return -1;
            if (defaultmapsettings.jellyPhisycs && !forJelly) return -1;

            checkVideos(url, cell.targetNick,
                typeof lmMultiboxRingPlayer === 'function' ? lmMultiboxRingPlayer(cell) : undefined);
            var v = window.videoSkinPlayer && window.videoSkinPlayer[url];
            if (!v || v.readyState < 2 || v.seeking || !(v.videoWidth > 0 && v.videoHeight > 0)) return -1;
            /* (#74 NV-V1) a layer holds the video at glSkinTexSize (_lmPixiVideoSized): a cell wider
             * than that on screen (2 size, world units, x scale x DPR in device pixels) declines it and
             * goes to its ordered slot, where Cell.draw draws the video at full resolution as Canvas2D */
            var onScreen = 2 * (+cell.size) * (this.scale || 1) * (this.dpr || 1);
            if (Number.isFinite(onScreen) && onScreen > (this.glSkinTexSize || 512)) return -1;

            var gen = this._lmGlGen || 0, arr = this.glSkinArray;
            var cover = !!defaultmapsettings.videoDestorted;
            var M = P.videoLayers || (P.videoLayers = new WeakMap());
            var e = M.get(v);
            if (!e || e.gen !== gen || e.arr !== arr || e.url !== url) {
                e = {
                    gen: gen, arr: arr, url: url, layer: -1,
                    valid: false, pending: null, retryAt: 0,
                    failSrc: '', failCover: false,
                    src: '', w: 0, h: 0, cover: false,
                    clock: null, frameKind: '', stamp: -1, uploadedAt: 0,
                    quality: null, qFrame: -1, qSeen: null
                };
                M.set(v, e);
            }
            var src = v.currentSrc || v.src || '', w = v.videoWidth, h = v.videoHeight;
            var owns = e.valid && this._lmSkinLayerOwned(e.layer, v, url);
            var compatible = owns && e.src === src && e.w === w && e.h === h && e.cover === cover;
            if (owns) this._lmSkinLayerUsed(e.layer);

            var clock = typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins && typeof _lmVideoSkins.frameClock === 'function'
                ? _lmVideoSkins.frameClock(url, v) : null;
            var kind = clock && clock.presented ? 'decoded' : 'time';
            var stamp = clock && clock.presented ? clock.serial : v.currentTime;
            if (compatible && e.clock === clock && e.frameKind === kind && e.stamp === stamp) {
                /* (#74 freshness) the same serial, but the net playback count changed (or fell) since
                 * the upload: the picture moved on, refresh it. Read once per element and frame; an
                 * unknown count on either side keeps the layer */
                var f = this._glSkinFrame || 0;
                if (e.qFrame !== f) {
                    e.qFrame = f;
                    e.qSeen = this._lmPixiVideoQuality(v);
                }
                if (e.qSeen == null || e.quality == null || e.qSeen === e.quality) return e.layer;
            }

            var at = lmClockMs();
            var usable = compatible && at - e.uploadedAt <= 250;
            if (e.failSrc === src && e.failCover === cover && at < e.retryAt) return usable ? e.layer : -1;

            var j = e.pending;
            if (!j) {
                j = e.pending = {
                    video: true, node: v, keys: [], gen: gen, arr: arr,
                    url: url, e: e, P: P, seen: 0, wall: 0,
                    bytes: 0, bmp: null, sync: false, clip: false,
                    own: false, src: '', w: 0, h: 0, cover: false
                };
                (this._lmSkinReady || (this._lmSkinReady = [])).push(j);
            }
            j.seen = this._glSkinFrame || 0;
            j.wall = at;
            j.src = src; j.w = w; j.h = h; j.cover = cover;
            this._lmScheduleSkinUploads();
            return usable ? e.layer : -1;
        },
        _lmVideoJobCurrent(j) {
            var P = this._lmPixi, v = /** @type {HTMLVideoElement} */ ((j.node) as HTMLVideoElement);
            return !!(P && P === j.P && this._lmPixiVideoCan() &&
                j.gen === (this._lmGlGen || 0) && j.arr === this.glSkinArray &&
                P.videoLayers && P.videoLayers.get(v) === j.e &&
                window.videoSkinPlayer && j.url && window.videoSkinPlayer[j.url] === v &&
                lmClockMs() - (j.wall || 0) <= 500 &&
                v.readyState >= 2 && !v.seeking &&
                j.src === (v.currentSrc || v.src || '') &&
                j.w === v.videoWidth && j.h === v.videoHeight &&
                j.cover === !!defaultmapsettings.videoDestorted);
        },
        _lmUploadVideoJob(j) {
            var e = j.e, v = /** @type {HTMLVideoElement} */ ((j.node) as HTMLVideoElement), P = j.P, url = j.url;
            if (!e || !P || !url || e.pending !== j) return;
            this._lmDropSkinJob(j);
            if (!this._lmVideoJobCurrent(j)) return;
            var clock = typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins && typeof _lmVideoSkins.frameClock === 'function'
                ? _lmVideoSkins.frameClock(url, v) : null;
            var kind = clock && clock.presented ? 'decoded' : 'time';
            var stamp = clock && clock.presented ? clock.serial : v.currentTime;
            var owns = e.valid && this._lmSkinLayerOwned(e.layer, v, url);
            var compatible = owns && e.src === j.src && e.w === j.w && e.h === j.h && e.cover === j.cover;
            /* the net playback count right before the picture is taken (_lmPixiVideoSized draws the
             * frame that _lmSkinGpuPut uploads); kept only once the upload succeeded */
            var quality = this._lmPixiVideoQuality(v);
            if (compatible && e.clock === clock && e.frameKind === kind && e.stamp === stamp &&
                (quality == null || e.quality == null || quality === e.quality)) return;
            var layer = owns ? e.layer : -1, writing = false;
            try {
                var cv = this._lmPixiVideoSized(P, v, !!j.cover);
                if (!cv) throw new Error('video raster unavailable');
                if (!this._lmVideoJobCurrent(j)) return;
                if (!owns) {
                    layer = this._lmSkinLayerFree();
                    if (!this._lmSkinArrayOf(layer)) return;
                    this._lmSkinLayerStore(layer, v, [url]);
                }
                if (!this._lmVideoJobCurrent(j)) return;
                writing = true;
                if (!this._lmSkinGpuPut(/** @type {LmSkinNode} */ ((/** @type {unknown} */ (((cv)) as unknown)) as LmSkinNode), layer, true)) {
                    throw new Error('video texture upload unavailable');
                }
                var gl = this._lmSkinGl(true);
                if (!gl || (gl.isContextLost && gl.isContextLost()) || !this._lmVideoJobCurrent(j)) {
                    throw new Error('video upload context changed');
                }
                if (!this.glSkinMap) this.glSkinMap = {};
                if (!this.glSkinNodeMap) this.glSkinNodeMap = new WeakMap();
                this.glSkinMap[url] = layer;
                this.glSkinNodeMap.set(v, layer);
                this._lmSkinLayerUsed(layer);
                e.layer = layer; e.valid = true;
                e.src = j.src || ''; e.w = j.w || 0; e.h = j.h || 0; e.cover = !!j.cover;
                e.clock = clock; e.frameKind = kind; e.stamp = stamp;
                e.quality = quality;
                e.uploadedAt = lmClockMs();
                e.retryAt = 0;
            } catch (err) {
                if (writing) {
                    e.valid = false;
                    e.layer = -1;
                    if (this._lmPixi === P && j.gen === (this._lmGlGen || 0) && j.arr === this.glSkinArray) {
                        var st = this._glSkinLayers;
                        var owner = st && layer >= 0 ? st.owner[layer] : null;
                        var node = owner && owner.node;
                        if (typeof WeakRef === 'function' && node instanceof WeakRef) node = node.deref() || null;
                        if (node === v && owner && owner.keys.indexOf(url) >= 0) {
                            if (this.glSkinMap && this.glSkinMap[url] === layer) delete this.glSkinMap[url];
                            if (this.glSkinNodeMap && this.glSkinNodeMap.get(v) === layer) this.glSkinNodeMap.delete(v);
                        }
                    }
                }
                e.failSrc = j.src || ''; e.failCover = !!j.cover;
                e.retryAt = lmClockMs() + 1000;
                P.videoScratch = null;
                this._lmSkinGpuScratch = null;
            }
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

            /* the PixiJS grid quad (render-pixi-world.js) */
            if (this._lmPixi) return this.drawPixiGrid();
            if (
                !this.gridGl ||
                !this.gridGlProgram ||
                !this.gridGlVAO
            ) {
                return false;
            }

            var gl =
                this.gridGl;

            /* the uniform values of this frame, false without a usable view (_lmGridUniforms) */
            var U = this._lmGridUniforms();
            if (!U) {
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

            this._lmGlPass(gl, this.gridGlProgram, this.gridGlVAO, 1, 0);

            gl.uniform2f(this.grid_u_gridPhase, U.phase[0], U.phase[1]);
            gl.uniform2f(this.grid_u_viewScale, U.viewScale[0], U.viewScale[1]);
            gl.uniform1f(this.grid_u_gridSpacing, U.spacing);
            gl.uniform4f(this.grid_u_mapBoundsRelative, U.bounds[0], U.bounds[1], U.bounds[2], U.bounds[3]);
            /* Expanding Land: the map is a circle, do not draw grid in the corners */
            if (this.grid_u_mapCircle) {
                gl.uniform1f(this.grid_u_mapCircle, U.circle);
            }
            gl.uniform4f(this.grid_u_gridColor, U.color[0], U.color[1], U.color[2], U.color[3]);
            gl.uniform1f(this.grid_u_gridScreenSpacing, U.screenSpacing);
            gl.drawArrays(
                gl.TRIANGLE_STRIP,
                0,
                4
            );

            return true;
        },

        /* The grid uniforms of this frame (LOD spacing, phase, map clip, colour): drawWebGLGridShader
         * and the PixiJS grid quad (drawPixiGrid) draw with them. null without
         * a positive finite camera scale and canvas size. */
        _lmGridUniforms() {
            var viewScale = Number(this.scale), width = Number(this.canvasWidth), height = Number(this.canvasHeight);
            if (!this._lmGridGlView(viewScale, width, height)) {
                return null;
            }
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

            /*
             * gridScreenSpacing was already calculated by the WebGL LOD
             * selection above.
             */

            var U = this._lmGridU || (this._lmGridU = { phase: [0, 0], viewScale: [0, 0], spacing: 0, bounds: [0, 0, 0, 0], circle: 0, color: [0, 0, 0, 0], screenSpacing: 0 });
            U.phase[0] = gridPhaseX;
            U.phase[1] = gridPhaseY;
            U.viewScale[0] = 2.0 * viewScale / width;
            U.viewScale[1] = 2.0 * viewScale / height;
            U.spacing = gridSpacing;
            U.bounds[0] = mapMinX - this.camX;
            U.bounds[1] = mapMinY - this.camY;
            U.bounds[2] = mapMaxX - this.camX;
            U.bounds[3] = mapMaxY - this.camY;
            U.circle = LM && LM.isLegendWorld ? 1.0 : 0.0;
            U.color[0] = rgba[0];
            U.color[1] = rgba[1];
            U.color[2] = rgba[2];
            U.color[3] = alpha;
            /*
             * gridScreenSpacing was already calculated by the WebGL LOD
             * selection above.
             */
            U.screenSpacing = Math.max(gridScreenSpacing, 0.0001);
            return U;
        },
        clearWebGLGrid() {
            /*
             * Required when user turns showGrid OFF.
             *
             * Since grid has its own persistent canvas, failing to clear it
             * would leave the previous frame visible.
             */

            /* PixiJS: its grid and food layers are hidden at every frame start
             * (_lmPixiFrameStart), so this frame's food may go there */
            if (this._lmPixi) {
                this._lmGridGlClear = this._lmPixiActive();
                return;
            }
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
