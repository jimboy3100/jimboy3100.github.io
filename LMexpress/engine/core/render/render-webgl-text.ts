// @ts-check
/* render-webgl-text.js — WebGL text atlas & cell label batching.
 */
(function () {
    var LM = window.legendmod =  ((window.legendmod || {}) as LmConnection);
    var drawRender = window.drawRender = window.legendmod2 =  ((window.drawRender || {}) as DrawRender);
    var Settings = window.Settings;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;
    window._lmMergeDescriptors(drawRender, {
        /* GLSL of the label atlas program (glTextAtlasProgram) for banks texture arrays: shared by
         * initWebGLTextAtlas and the PixiJS label meshes (render-pixi-text.js) */
        _lmGlslTextAtlas(banks) {
            var pick = '';
            for (var b = 0; b < banks; b++) {
                pick += (b ? ' else if (b == ' + b + ') ' : 'if (b == 0) ') + 'fragColor = textureLod(u_atlas' + b + ', p, 0.0);';
            }
            var vs = `#version 300 es
            in vec2 a_pos;      // [-1,1] unit quad
            in vec4 a_quad;     // world x, y (deformed), half width, half height
            in vec2 a_offZ;     // vertical offset from the cell centre, depth
            in vec4 a_rect;     // texel rectangle in the atlas page: x, y, w, h
            in float a_layer;   // bank * 4096 + page (-1 - that: premultiplied texels, a mark)
            uniform vec2 u_viewCenter;
            uniform vec2 u_viewScale;
            uniform vec2 u_res;         // canvas size in pixels
            out vec2 v_uv;
            flat out vec4 v_rect;
            flat out float v_layer;
            flat out float v_premul;
            void main() {
                v_uv = a_pos * 0.5 + 0.5;
                vec2 worldPos = a_quad.xy + vec2(0.0, a_offZ.x) + a_pos * a_quad.zw;
                vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;
                v_premul = a_layer < -0.5 ? 1.0 : 0.0;
                if (v_premul > 0.5) {
                    /* a mark: the pixels whose centre it covers, as Canvas2D draws an
                     * image (edges on pixel borders, so no antialiasing of the edges),
                     * sampled where the unrounded quad maps them */
                    vec2 snapped = floor((clipPos * 0.5 + 0.5) * u_res + 0.5) / u_res * 2.0 - 1.0;
                    v_uv += (snapped - clipPos) / (u_viewScale * a_quad.zw * 2.0);
                    clipPos = snapped;
                }
                gl_Position = vec4(clipPos.x, -clipPos.y, a_offZ.y, 1.0);
                v_rect = a_rect;
                v_layer = a_layer < -0.5 ? -1.0 - a_layer : a_layer;
            }`;
            var fs = `#version 300 es
            precision highp float;
            precision highp int;
            precision highp sampler2DArray;
            in vec2 v_uv;
            flat in vec4 v_rect;
            flat in float v_layer;
            flat in float v_premul;
            uniform sampler2DArray ` + Array.from({ length: banks }, function (x, k) { return 'u_atlas' + k; }).join(', ') + `;
            uniform vec2 u_atlasInv;
            uniform float u_alpha;
            out vec4 fragColor;
            void main() {
                vec2 t = v_rect.xy + clamp(v_uv * v_rect.zw, vec2(0.5), v_rect.zw - vec2(0.5));
                int code = int(v_layer + 0.5);
                int b = code >> 12;
                vec3 p = vec3(t * u_atlasInv, float(code & 4095));
                fragColor = vec4(0.0);
                ` + pick + `
                if (fragColor.a < 0.01) discard;
                /* a mark: filtered as Canvas2D filters (premultiplied texels), drawn with the
                 * label blending */
                if (v_premul > 0.5) fragColor.rgb /= fragColor.a;
                fragColor.a *= u_alpha;
            }`;
            return { vs: vs, fs: fs };
        },
        _lmGlslTextOwn(vs) {
            return {
                vs: vs,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_uv;
                flat in vec4 v_rect;
                flat in float v_premul;
                uniform sampler2D u_own;
                uniform vec2 u_atlasInv;
                uniform float u_alpha;
                out vec4 fragColor;
                void main() {
                    vec2 t = v_rect.xy + clamp(v_uv * v_rect.zw, vec2(0.5), v_rect.zw - vec2(0.5));
                    fragColor = texture(u_own, t * u_atlasInv);
                    if (fragColor.a < 0.01) discard;
                    if (v_premul > 0.5) fragColor.rgb /= fragColor.a;
                    fragColor.a *= u_alpha;
                }`
            };
        },
        initWebGLTextAtlas(gl, createAndLinkProgram, quadVBO) {
            this.glTextAtlasProgram = null;
            try {
                if (typeof gl.texStorage3D !== 'function' || typeof gl.vertexAttribDivisor !== 'function') return;
                var banks = this.glTextAtlasBanks = 8;
                var glsl = this._lmGlslTextAtlas(banks), vs = glsl.vs, fs = glsl.fs;
                var prog = createAndLinkProgram(gl, vs, fs);
                if (!prog) return;
                this.u_textAtlas_viewCenter = gl.getUniformLocation(prog, 'u_viewCenter');
                this.u_textAtlas_viewScale = gl.getUniformLocation(prog, 'u_viewScale');
                this.u_textAtlas_atlasInv = gl.getUniformLocation(prog, 'u_atlasInv');
                this.u_textAtlas_alpha = gl.getUniformLocation(prog, 'u_alpha');
                this.u_textAtlas_res = gl.getUniformLocation(prog, 'u_res');
                this._lmGlProgram(gl, prog);
                /* bank 0 is kept on texture unit 1, the others on 4 and up: nothing else uses them */
                for (var u = 0; u < banks; u++) gl.uniform1i(gl.getUniformLocation(prog, 'u_atlas' + u), lmTextAtlasUnit(u));
                this._lmGlProgram(gl, null);
                this.glTextAtlasMax = 1024;
                this.glTextAtlasData = new Float32Array(this.glTextAtlasMax * 11);
                this.glTextAtlasVAO = gl.createVertexArray();
                this.glTextAtlasVBO = gl.createBuffer();
                this._lmGlVao(gl, this.glTextAtlasVAO);
                gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
                var loc = gl.getAttribLocation(prog, 'a_pos');
                gl.enableVertexAttribArray(loc);
                gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
                gl.bindBuffer(gl.ARRAY_BUFFER, this.glTextAtlasVBO);
                gl.bufferData(gl.ARRAY_BUFFER, this.glTextAtlasData.byteLength, gl.DYNAMIC_DRAW);
                var attrs: [string, number, number][] = [['a_quad', 4, 0], ['a_offZ', 2, 4], ['a_rect', 4, 6], ['a_layer', 1, 10]];
                for (var i = 0; i < attrs.length; i++) {
                    loc = gl.getAttribLocation(prog, attrs[i][0]);
                    gl.enableVertexAttribArray(loc);
                    gl.vertexAttribPointer(loc, attrs[i][1], gl.FLOAT, false, 44, attrs[i][2] * 4);
                    gl.vertexAttribDivisor(loc, 1);
                }
                this._lmGlVao(gl, null);
                gl.bindBuffer(gl.ARRAY_BUFFER, null);
                this.glTextAtlasProgram = prog;
            } catch (e) {
                console.warn('[LegendMod WebGL] Label atlas unavailable; labels keep their own textures:', e);
                this.glTextAtlasProgram = null;
            }
        },
        /* the atlas of this context (made when first needed), or null: labels then keep their own
         * textures, as before */
        /* The context the label atlas and text textures live in: gl, or the PixiJS renderer's
         * (its state cache is reset before PixiJS draws again: rawGl). peek: a caller that only
         * asks (queries, no binding or upload): no reset for it */
        _lmTextGl(peek) {
            if (this.gl) return this.gl;
            var P = this._lmPixi;
            if (!P || !P.text || P.lost) return null;
            if (!peek) P.rawGl = true;
            return  ((P.gl) as WebGL2RenderingContext);
        },
        /* labels can be made and drawn: the WebGL text program, or the PixiJS label meshes */
        _lmTextOk() {
            return this.gl ? !!this.glTextProgram : !!(this._lmPixi && this._lmPixi.text && !this._lmPixi.lost);
        },
        _lmTextAtlasGet() {
            var gl = this._lmTextGl(true);
            if (!gl || !(this.gl ? this.glTextAtlasProgram : true) || this._lmTextAtlasOff) return null;
            var a = this._lmTextAtlas;
            if (a && a.gl === gl) return a;
            var budget = this._lmTextBudget || (this._lmTextBudget = lmTextTexBudget(window.navigator && Number(window.navigator.deviceMemory)));
            var W = 2048, H = 1024;
            var maxLayers = Number(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) || 256;
            /* no more pages than the program's banks hold (8 banks: 28 pages, above the 24 of the
             * biggest budget) */
            var pages = lmTextAtlasBankCap(lmTextAtlasMaxPages(budget, W, H, maxLayers), this.glTextAtlasBanks || 1);
            /* banks: { tex, start, n, idle }; code: per page, bank * 4096 + page in the bank (a_layer) */
            a = this._lmTextAtlas = { gl: gl, banks: [], code: [], layers: 0, w: W, h: H, alloc: lmTextAtlasNew(W, H, pages), reclaimFrame: -1, adoptFrame: -1, adoptN: 0 };
            return a;
        },
        /*
         * Room for layers pages: a new bank (texture array) for the pages from a.layers up. The
         * banks made before stay as they are: growing never copies pages (copying every page in
         * use into a bigger texture array took 0.2 to 4.4 s of the main thread on an Intel UHD in
         * developers/tests/bench.js scenes). False when the GPU could not make it.
         * Whether it could is asked once the GPU has got that far (_lmTextAtlasCheck): asked
         * here, the question waited for the GPU, 0.3 to 0.5 s per bank on an Intel UHD.
         */
        _lmTextAtlasBank(a, layers) {
            /* a: the atlas of this.gl (_lmTextAtlasGet checked it), via _lmTextStore / _lmTextAdopt */
            var gl =  ((this._lmTextGl()) as WebGL2RenderingContext), n = layers - a.layers;
            if (n <= 0) return true;
            if (!gl || a.gl !== gl || a.banks.length >= (this.glTextAtlasBanks || 1)) return false;
            var px = null, tex = null, sync = null, ok = false;
            try {
                /* PixiJS: a texture array source of its own, made by it (_lmPixiTexArray) */
                px = this.gl ? null : this._lmPixiTexArray(a.w, a.h, n);
                tex = px ? px.tex : gl.createTexture();
                if (!tex) throw new Error('atlas texture unavailable');
                gl.activeTexture(gl.TEXTURE1);
                gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
                if (!px) gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, a.w, a.h, n);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                /* sync: signalled once the GPU has made it; without fences, checked 3 frames on */
                sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
                if (gl.isContextLost && gl.isContextLost()) throw new Error('atlas context lost');
                ok = true;
            } catch (e) {
                return false;
            } finally {
                if (!ok) {
                    try { if (sync) gl.deleteSync(sync); } catch (e) { }
                    try {
                        if (px && px.src) px.src.destroy();
                        else if (tex && !(gl.isContextLost && gl.isContextLost())) gl.deleteTexture(tex);
                    } catch (e) { }
                }
                try { gl.activeTexture(gl.TEXTURE0); } catch (e) { }
                if (typeof this._lmGlStReset === 'function') this._lmGlStReset(gl);
            }
            var b = a.banks.length;
            a.banks.push({ tex: tex, start: a.layers, n: n, idle: 0, sync: sync, due: (this._lmTextFrame || 0) + 3, src: px ? px.src : null });
            a.unsure = true;
            for (var l = 0; l < n; l++) a.code[a.layers + l] = b * 4096 + l;
            a.layers = layers;
            return true;
        },
        /*
         * Once per frame while a bank is not known good: when the GPU has made it, one getError.
         * Out of memory: that bank and the later ones go, with the labels in them (drawn again
         * next time, in the pages left or their own textures), and the atlas keeps the pages it
         * has, as when a bank could not be made. Nothing else in the client asks getError.
         */
        _lmTextAtlasCheck(a) {
            /* its one caller (_lmTextFrameBegin) checked gl and a.gl === gl */
            var gl =  ((this._lmTextGl(true)) as WebGL2RenderingContext), frame = this._lmTextFrame || 0, bad = -1;
            if (gl.isContextLost && gl.isContextLost()) return;
            a.unsure = false;
            for (var b = 0; b < a.banks.length; b++) {
                var bk = a.banks[b];
                if (bk.due < 0) continue;
                if (bk.sync ? gl.getSyncParameter(bk.sync, gl.SYNC_STATUS) !== gl.SIGNALED : frame < bk.due) {
                    a.unsure = true;
                    continue;
                }
                if (bk.sync) gl.deleteSync(bk.sync);
                bk.sync = null;
                bk.due = -1;
                for (var k = 0, err; k < 4 && (err = gl.getError()) !== gl.NO_ERROR; k++) {
                    if (err === gl.OUT_OF_MEMORY && bad < 0) bad = b;
                }
            }
            if (bad < 0) return;
            /* the nick cache and the mass pool: both hold text entries */
            var start = a.banks[bad].start, maps =  (([this.glTextCache, this._lmMassTex]) as (Map<unknown, LmTextEntry> | null)[]), bytesKey =  ((['_lmTextBytes', '_lmMassBytes']) as ('_lmTextBytes' | '_lmMassBytes')[]);
            for (var m = 0; m < 2; m++) {
                var map = maps[m];
                if (!map) continue;
                map.forEach( function (this: DrawRender, e: LmTextEntry, key: unknown) {
                    if (e.atlas !== a || !e.slot || e.slot.page < start) return;
                    this._lmTextRelease(e);
                    this[bytesKey[m]] -= e.bytes || 0;
                    /* checked before the forEach */
                     ((map) as Map<unknown, LmTextEntry>).delete(key);
                }, this);
            }
            while (a.banks.length > bad) this._lmTextAtlasDrop(a);
            a.alloc.maxPages = a.alloc.pages.length = a.layers;
            if (!a.layers) this._lmTextAtlasOff = true;
            this._lmTextBatchN = 0;
            console.warn('[LegendMod WebGL] no GPU memory for more label atlas pages; keeping ' + a.layers);
        },
        /* gives the last bank back (it holds no label): its pages leave the allocator */
        _lmTextAtlasDrop(a) {
            var bank = a.banks.pop();
            if (!bank) return;
            var gl = this._lmTextGl();
            // Pixi sources must be destroyed even when the underlying GL
            // context is already lost. Raw GL objects belong to that context.
            var live = gl && a.gl === gl && !(gl.isContextLost && gl.isContextLost());
            if (live && gl && bank.sync) {
                try { gl.deleteSync(bank.sync); } catch (e) { }
            }
            try {
                if (bank.src) bank.src.destroy();
                else if (live && gl) this._lmTextBankFree(gl, bank);
            } catch (e) { }
            a.layers = bank.start;
            a.code.length = bank.start;
            if (a.alloc.pages.length > bank.start) a.alloc.pages.length = bank.start;
        },
        /* deletes a bank's texture array (a PixiJS source is destroyed by PixiJS) */
        _lmTextBankFree(gl, bank) {
            if (bank.src) bank.src.destroy();
            else {
                if (typeof this._lmGlForgetDrawArrays === 'function') this._lmGlForgetDrawArrays(gl);
                gl.deleteTexture(bank.tex);
            }
        },
        /* the bank that holds page p */
        _lmTextAtlasBankOf(a, p) {
            if (!a || p < 0 || (typeof a.layers === 'number' && p >= a.layers)) return null;
            var c = a.code[p];
            if (typeof c !== 'number') return null;
            var bk = a.banks[c >> 12];
            if (!bk || p < bk.start || (typeof bk.n === 'number' && p >= bk.start + bk.n)) return null;
            return bk;
        },
        /*
         * Puts the text just drawn on _textCanvas (w x h) into entry: in its atlas slot when it still
         * fits there (a mass value of about the same width), else a new slot; without the atlas, or
         * with no room left, in the entry's own texture (redrawn in place when the size is the same).
         * The caller sets entry.w / entry.h afterwards. at: what _lmRasterText returned; with four
         * numbers the text is on the atlas's staging canvas at (at[2], at[3]) (_lmTextStageAt):
         * a slot gets it with the next _lmTextStageFlush, an own texture at once from there.
         */
        _lmTextStore(entry, w, h, at) {
            /* both callers (_lmTextCached via getOrCreateTextTexture, _lmMassTexture) return early without gl */
            var gl =  ((this._lmTextGl()) as WebGL2RenderingContext);
            var a = this._lmTextAtlasGet();
            /* staged only with a stage of this atlas (_lmTextStageAt made it) */
            var stage = at && at.length > 3 && a ? a.stage : null;
            var slot = entry.slot;
            if (slot && !(a && entry.atlas === a && w <= slot.cw && h <= slot.h && slot.h <= h + (h >> 3) + 2)) {
                if (a && entry.atlas === a) lmTextAtlasFree(a.alloc, slot);
                slot = entry.slot = null;
            }
            if (a && !slot) slot = this._lmTextAtlasSlot(a, w, h, true);
            if (slot) {
                var P10 = !this.gl ? this._lmPixi : null, bad0 = P10 ? P10.textBadFrame : undefined;
                if (!stage && !this._lmTextAtlasPut(((a) as LmTextAtlas), slot, w, h)) {
                    /* PixiJS (#74 PX-12D C10): a label its atlas slot could not take goes to its own
                     * texture (the raster is still on _textCanvas) instead of failing the whole
                     * frame. The slot stays quarantined and is freed at the next frame start; only
                     * a slot this entry already had (it may have been drawn this frame) keeps the
                     * frame bad. */
                    if (!P10 || typeof this._lmPixiTextOwnPut !== 'function') return false;
                    var fresh = entry.slot !== slot;
                    entry.slot = null;
                    if (!this._lmPixiTextOwnPut(entry, w, h, null, null)) {
                        this._lmPixiTextMiss = true;
                        return false;
                    }
                    if (fresh && bad0 !== P10.frameN) {
                        if (bad0 === undefined) delete P10.textBadFrame;
                        else P10.textBadFrame = bad0;
                    }
                    return true;
                }
                if (typeof this._lmTextOwnFree === 'function') this._lmTextOwnFree(entry);
                else if (entry.tex) {
                    if (gl && !(gl.isContextLost && gl.isContextLost())) gl.deleteTexture(entry.tex);
                    entry.tex = null;
                }
                /* a slot here is one of a (a kept entry.slot only with a, a new one comes from a) */
                if (stage) stage.list.push({ slot: slot, x:  ((at) as number[])[2], y:  ((at) as number[])[3], w: w, h: h });
                entry.slot = slot;
                entry.atlas =  ((a) as LmTextAtlas);
                return true;
            }
            /* the stage uploaded now (this text with it): its own texture copies it on the GPU */
            if (stage) this._lmTextStageFlush();
            if (!this.gl && this._lmPixi) {
                return typeof this._lmPixiTextOwnPut === 'function' ? this._lmPixiTextOwnPut(entry, w, h, at, stage) : false;
            }
            if (!gl || (gl.isContextLost && gl.isContextLost())) return false;
            var fresh = !entry.tex, tex = fresh ? gl.createTexture() : entry.tex, ok = false, preSet = false;
            if (!tex) return false;
            try {
                gl.bindTexture(gl.TEXTURE_2D, tex);
                if (stage) {
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage.fb);
                    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ((at) as number[])[2], ((at) as number[])[3], w, h, 0);
                } else {
                    if (this._lmUpPremul) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); preSet = true; }
                    if (!fresh && entry.w === w && entry.h === h) {
                        /* same size (digits are usually equally wide): rewrite the pixels only */
                        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this._textCanvas);
                    } else {
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._textCanvas);
                    }
                }
                if (fresh) {
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                }
                if (gl.isContextLost && gl.isContextLost()) throw new Error('own text context lost');
                entry.tex = tex;
                ok = true;
                return true;
            } catch (err) {
                return false;
            } finally {
                if (preSet) { try { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); } catch (e) { } }
                if (stage) { try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); } catch (e) { } }
                try { gl.bindTexture(gl.TEXTURE_2D, null); } catch (e) { }
                if (!ok) {
                    try {
                        if (fresh && !(gl.isContextLost && gl.isContextLost())) gl.deleteTexture(tex);
                        else if (!fresh && entry.tex) {
                            if (!(gl.isContextLost && gl.isContextLost())) gl.deleteTexture(entry.tex);
                            entry.tex = null;
                        }
                    } catch (e) { }
                }
            }
        },
        /* a slot for a w x h label (a new bank when it opens a page past the banks), or
         * null; with reclaim, a full atlas first gives up the slots of labels not drawn lately */
        _lmTextAtlasSlot(a, w, h, reclaim) {
            /* whole pixels that fit a page only: NaN, 0 or negative sizes would make the reclaim
             * below free labels for a request no slot can take */
            if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0 || w > a.w || h > a.h) return null;
            var slot = lmTextAtlasAlloc(a.alloc, w, h);
            if (!slot && reclaim) slot = this._lmTextAtlasReclaim(a, w, h);
            if (slot && a.alloc.pages.length > a.layers) {
                var want = lmTextAtlasStep(a.alloc.pages.length, a.alloc.maxPages);
                if (!this._lmTextAtlasBank(a, want)) {
                    /* no GPU memory for more pages: keep the ones there are */
                    lmTextAtlasFree(a.alloc, slot);
                    slot = null;
                    a.alloc.pages.length = Math.max(a.layers, lmTextAtlasLayers(a.alloc));
                    a.alloc.maxPages = a.alloc.pages.length;
                    if (!a.layers) this._lmTextAtlasOff = true;
                }
            }
            return slot;
        },
        /*
         * Every page is in use and full: frees the slots of labels not drawn in this or the last
         * frame (least recently drawn nicks first, then the mass texts of cells gone from view)
         * whose shelf can take a w x h label, until it fits; 16 at most. Each map shows at most
         * 128 entries a frame (the whole mass pool was walked in every frame while every label
         * was on screen); its walk goes on where it stopped, also in the next frames, and starts
         * again once it has seen every entry, so every label not drawn lately is reached. A
         * search that found nothing is not repeated in the same frame for the same size while no
         * slot was freed; another size searches again with what is left of the two budgets of
         * the frame (never more than 128 entries a map). The slot, or null (the label then keeps
         * its own texture).
         */
        _lmTextAtlasReclaim(a, w, h) {
            var frame = this._lmTextFrame || 0;
            if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0 || w > a.w || h > a.h) return null;
            if (a.walkFrame !== frame) {
                a.walkFrame = frame;
                a.walkLeftC = a.walkLeftM = 128;
            }
            /* both set above in this frame (walkFrame) */
            var leftC =  ((a.walkLeftC) as number), leftM =  ((a.walkLeftM) as number);
            if ((leftC <= 0 || !this.glTextCache || !this.glTextCache.size) && (leftM <= 0 || !this._lmMassTex || !this._lmMassTex.size)) return null;
            if (a.reclaimFrame === frame) {
                /* the same size found nothing in this frame and no slot was freed since */
                if (a.reclaimW === w && a.reclaimH === h && a.reclaimFreed === a.alloc.freed) return null;
                /* another size: the walks start again, with what is left of the frame's budgets */
                a.walkCache = a.walkMass = null;
                a.reclaimFrame = -1;
            }
            var keep = frame - 1, maxH = h + (h >> 3) + 2, slot = null, n = 0;
            for (var m = 0; m < 2 && !slot && n < 16; m++) {
                /* the mass pool or the nick cache: both hold text entries */
                var map =  ((m ? this._lmMassTex : this.glTextCache) as Map<unknown, LmTextEntry> | null);
                if (!map || !map.size || ( ((m ? a.walkLeftM : a.walkLeftC) as number)) <= 0) continue;
                var it = m ? a.walkMass : a.walkCache;
                /* a walk of this map, made when the last one ended (or the map was made again) */
                if (!it || (m ? a.walkMassMap : a.walkCacheMap) !== map) {
                    it = map.entries();
                    if (m) {
                        a.walkMass = it;
                        a.walkMassMap = map;
                    } else {
                        a.walkCache = it;
                        a.walkCacheMap = map;
                    }
                }
                for (;;) {
                    /* both set above in this frame (walkFrame); they stop at 0 */
                    if ( ((m ? a.walkLeftM : a.walkLeftC) as number) <= 0) break;
                    if (m)  ((a.walkLeftM) as number)--;
                    else  ((a.walkLeftC) as number)--;
                    var r = it.next();
                    if (r.done) {
                        if (m) a.walkMass = null;
                        else a.walkCache = null;
                        break;
                    }
                    var e = r.value[1];
                    if (e.frame >= keep) {
                        /* the nick cache is least recently drawn first: the rest were drawn lately too */
                        if (!m) {
                            a.walkCache = null;
                            break;
                        }
                        continue;
                    }
                    var sl = e.slot, sh = sl && sl.shelf;
                    /* sh is set only with sl */
                    if (!sh || e.atlas !== a ||  ((sl) as LmAtlasSlot).freed || sh.h < h || sh.h > (sh.used > 1 ? maxH : 2 * h)) continue;
                    this._lmTextRelease(e);
                    if (m) this._lmMassBytes -= e.bytes || 0;
                    else this._lmTextBytes -= e.bytes || 0;
                    map.delete(r.value[0]);
                    slot = lmTextAtlasAlloc(a.alloc, w, h);
                    if (slot || ++n >= 16) break;
                }
            }
            if (!slot) {
                a.reclaimFrame = frame;
                a.reclaimW = w;
                a.reclaimH = h;
                a.reclaimFreed = a.alloc.freed;
            }
            return slot;
        },
        /* A label drawn with its own texture (the atlas was full when it was made) goes into the
         * atlas once slots have been freed: copied there on the GPU (the same texels) and its own
         * texture deleted. Up to 8 a frame; a label that found no slot is not tried again at the
         * same size until another slot is freed (a smaller one may still fit: its own stamp) */
        _lmTextAdopt(e) {
            var a = this._lmTextAtlas, gl = this._lmTextGl(), frame = this._lmTextFrame || 0;
            if (!a || a.gl !== gl || !a.layers || !e.tex || e.slot || this._lmTextAtlasOff) return;
            if (e._lmAdoptFailAtlas === a && e._lmAdoptFailFreed === a.alloc.freed && e._lmAdoptFailW === e.w &&
                e._lmAdoptFailH === e.h && e._lmAdoptFailMax === a.alloc.maxPages) return;
            if (a.adoptFrame !== frame) {
                a.adoptFrame = frame;
                a.adoptN = 0;
            }
            if (a.adoptN >= 8) return;
            a.adoptN++;
            var slot = this._lmTextAtlasSlot(a, e.w, e.h, false);
            if (!slot) {
                /* (after the attempt: a bank that could not be made frees its slot again) */
                e._lmAdoptFailAtlas = a;
                e._lmAdoptFailFreed = a.alloc.freed;
                e._lmAdoptFailW = e.w;
                e._lmAdoptFailH = e.h;
                e._lmAdoptFailMax = a.alloc.maxPages;
                return;
            }
            var bank = this._lmTextAtlasBankOf(a, slot.page);
            if (!bank) {
                lmTextAtlasFree(a.alloc, slot);
                return;
            }
            var ok = false;
            try {
                if (!a.upFb) a.upFb = gl.createFramebuffer();
                if (!a.upFb) throw new Error('adopt framebuffer unavailable');
                /* back to no read framebuffer after: nothing else in the renderer binds one (the skin
                 * put binds DRAW_FRAMEBUFFER only), and asking for the binding waited for the GPU */
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a.upFb);
                gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, e.tex, 0);
                gl.activeTexture(gl.TEXTURE1);
                gl.bindTexture(gl.TEXTURE_2D_ARRAY, bank.tex);
                gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, slot.x, slot.y, slot.page - bank.start, 0, 0, e.w, e.h);
                if (gl.isContextLost && gl.isContextLost()) throw new Error('adopt context lost');
                ok = true;
            } catch (err) {
                lmTextAtlasFree(a.alloc, slot);
            } finally {
                if (gl && a.gl === gl && !(gl.isContextLost && gl.isContextLost())) {
                    try { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); } catch (e2) { }
                    try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); } catch (e2) { }
                    try { gl.activeTexture(gl.TEXTURE0); } catch (e2) { }
                    if (typeof this._lmGlStReset === 'function') this._lmGlStReset(gl);
                }
            }
            if (!ok) return;
            if (typeof this._lmTextOwnFree === 'function') this._lmTextOwnFree(e);
            else {
                gl.deleteTexture(e.tex);
                e.tex = null;
            }
            e.slot = slot;
            e.atlas = a;
            e._lmAdoptFailAtlas = null;
        },
        /*
         * Copies the text on _textCanvas (w x h) into its atlas slot: the canvas goes into a scratch
         * 2D texture (the upload each label texture had before the atlas, done on the GPU) and the
         * GPU copies it into the slot. texSubImage3D straight from the canvas has no GPU path in
         * the browser: it read the canvas back and waited for the GPU to finish the frames before,
         * 6 to 70 ms per label on an Intel UHD (developers/tests/bench.js), against 0.2 ms here.
         */
        _lmTextAtlasPut(a, slot, w, h) {
            /* its one caller (_lmTextStore) has the atlas of this.gl */
            var gl =  ((this._lmTextGl()) as WebGL2RenderingContext);
            /* the staged labels first: the atlas gets every label in the order it was drawn */
            this._lmTextStageFlush();
            if (!gl || a.gl !== gl || (gl.isContextLost && gl.isContextLost())) {
                if (typeof this._lmTextStageQuarantine === 'function') this._lmTextStageQuarantine(a, [{ slot: slot }]);
                return false;
            }
            var preSet = false, prevPre = false;
            try {
                var bank = this._lmTextAtlasBankOf(a, slot.page);
                if (!bank) throw new Error('text atlas bank missing');
                gl.activeTexture(gl.TEXTURE1);
                if (!a.upTex || !a.upFb) {
                    if (a.upTex && typeof gl.deleteTexture === 'function') gl.deleteTexture(a.upTex);
                    if (a.upFb && typeof gl.deleteFramebuffer === 'function') gl.deleteFramebuffer(a.upFb);
                    a.upTex = a.upFb = null;
                    a.upTex = gl.createTexture();
                    if (!a.upTex) throw new Error('atlas upload texture unavailable');
                    a.upFb = gl.createFramebuffer();
                    if (!a.upFb) throw new Error('atlas upload framebuffer unavailable');
                    gl.bindTexture(gl.TEXTURE_2D, a.upTex);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                } else {
                    gl.bindTexture(gl.TEXTURE_2D, a.upTex);
                }
                if (typeof gl.pixelStorei === 'function') {
                    prevPre = typeof gl.getParameter === 'function' ? !!gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) : false;
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!this._lmUpPremul);
                    preSet = true;
                }
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._textCanvas);
                if (preSet) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, prevPre); preSet = false; }
                gl.bindTexture(gl.TEXTURE_2D, null);
                /* (no read framebuffer after, as in _lmTextAdopt) */
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a.upFb);
                gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a.upTex, 0);
                gl.bindTexture(gl.TEXTURE_2D_ARRAY, bank.tex);
                gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, slot.x, slot.y, slot.page - bank.start, 0, 0, w, h);
                if (gl.isContextLost && gl.isContextLost()) throw new Error('atlas put context lost');
                return true;
            } catch (err) {
                if (typeof this._lmTextStageQuarantine === 'function') this._lmTextStageQuarantine(a, [{ slot: slot }]);
                if (gl && a.gl === gl && !(gl.isContextLost && gl.isContextLost())) {
                    try { if (a.upTex && typeof gl.deleteTexture === 'function') gl.deleteTexture(a.upTex); } catch (e) { }
                    try { if (a.upFb && typeof gl.deleteFramebuffer === 'function') gl.deleteFramebuffer(a.upFb); } catch (e) { }
                }
                a.upTex = a.upFb = null;
                /* (PixiJS: its one caller, _lmTextStore, gives the label its own texture or counts the miss) */
                return false;
            } finally {
                if (gl && a.gl === gl && !(gl.isContextLost && gl.isContextLost())) {
                    if (preSet && typeof gl.pixelStorei === 'function') { try { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, prevPre); } catch (e) { } }
                    try { gl.bindTexture(gl.TEXTURE_2D, null); } catch (e) { }
                    try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); } catch (e) { }
                    try { gl.activeTexture(gl.TEXTURE0); } catch (e) { }
                    if (typeof this._lmGlStReset === 'function') this._lmGlStReset(gl);
                }
            }
        },
        /*
         * Staged labels: in the text pass, _lmRasterText draws each new nick / mass text on the
         * atlas's staging canvas (1024 x 512, shelves left to right) instead of resizing
         * _textCanvas for it, and _lmTextStore queues its slot. _lmTextStageFlush then uploads the
         * part of the stage in use once (a sub-rectangle texSubImage2D into a scratch texture of
         * the stage's size) and copies each label into its slot on the GPU, in the order they
         * were drawn: one canvas upload for all of them instead of one per label (each one
         * flushed the canvas and synchronised with the GPU), the same texels (glbatch.js label
         * atlas check). Flushed before anything draws from the atlas (_lmTextFlush), before a
         * label is put there directly (_lmTextAtlasPut) and when the stage is full; a label
         * whose slot was given back meanwhile is not copied.
         */
        /* a place for a w x h label on the stage of atlas a (made when first needed): [x, y], or
         * null (bigger than the stage, or no 2D context: a.stage null) */
        _lmTextStageAt(a, w, h) {
            var SW = 1024, SH = 512, st = a.stage;
            if (w > SW || h > SH || st === null) return null;
            if (!st) {
                var cv = document.createElement('canvas');
                cv.width = SW;
                cv.height = SH;
                var ctx = cv.getContext('2d');
                if (!ctx) {
                    a.stage = null;
                    return null;
                }
                st = a.stage = { canvas: cv, ctx: ctx, tex: null, fb: null, x: 0, y: 0, rowH: 0, w: 0, n: 0, list: [], cost: 0 };
            }
            if (st.x + w > SW) {
                st.y += st.rowH;
                st.x = st.rowH = 0;
            }
            /* full: what is on it goes up first, and it starts again at the top */
            if (st.y + h > SH) this._lmTextStageFlush();
            var x = st.x, y = st.y;
            st.x += w;
            if (st.x > st.w) st.w = st.x;
            if (h > st.rowH) st.rowH = h;
            st.n++;
            return [x, y];
        },
        /* uploads the stage and copies the staged labels into their slots (see above) */
        _lmTextStageFlush() {
            var a = this._lmTextAtlas, st = a && a.stage;
            if (!st || !st.n) return;
            /* the context the atlas lives in (gl, or PixiJS's: _lmTextGl) */
            var gl = this._lmTextGl();
            var list = st.list;
            var preSet = false, prevPre = false;
            try {
                /* st is set only with a */
                if (!gl ||  ((a) as LmTextAtlas).gl !== gl || (gl.isContextLost && gl.isContextLost())) {
                    throw new Error('text stage context unavailable');
                }
                var t0 = lmClockMs();
                gl.activeTexture(gl.TEXTURE1);
                if (!st.tex || !st.fb) {
                    if (st.tex && typeof gl.deleteTexture === 'function') gl.deleteTexture(st.tex);
                    if (st.fb && typeof gl.deleteFramebuffer === 'function') gl.deleteFramebuffer(st.fb);
                    st.tex = st.fb = null;
                    st.tex = gl.createTexture();
                    if (!st.tex) throw new Error('text stage texture unavailable');
                    gl.bindTexture(gl.TEXTURE_2D, st.tex);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, st.canvas.width, st.canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
                    st.fb = gl.createFramebuffer();
                    if (!st.fb) throw new Error('text stage framebuffer unavailable');
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, st.fb);
                    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, st.tex, 0);
                } else {
                    gl.bindTexture(gl.TEXTURE_2D, st.tex);
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, st.fb);
                }
                if (typeof gl.pixelStorei === 'function') {
                    prevPre = typeof gl.getParameter === 'function' ? !!gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) : false;
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
                    preSet = true;
                }
                /* (no read framebuffer after, as in _lmTextAdopt) */
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, st.w, st.y + st.rowH, gl.RGBA, gl.UNSIGNED_BYTE, st.canvas);
                if (preSet) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, prevPre); preSet = false; }
                gl.bindTexture(gl.TEXTURE_2D, null);
                // This synchronous copy loop owns unit 1 until finally.
                // Keep source/destination order; only repeated binds are removed.
                var boundBank: WebGLTexture | null = null;
                for (var i = 0; i < list.length; i++) {
                    var p = list[i], sl = p.slot;
                    if (sl.freed) continue;
                    var bank = this._lmTextAtlasBankOf(((a) as LmTextAtlas), sl.page);
                    if (!bank) throw new Error('text atlas bank missing');
                    if (boundBank !== bank.tex) {
                        gl.bindTexture(gl.TEXTURE_2D_ARRAY, bank.tex);
                        boundBank = bank.tex;
                    }
                    gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, sl.x, sl.y, sl.page - bank.start, p.x, p.y, p.w, p.h);
                }
                /* per label: what _lmMassTexture counts for each staged mass text */
                var per = (lmClockMs() - t0) / st.n;
                st.cost = st.cost ? st.cost * 0.8 + per * 0.2 : per;
            } catch (err) {
                if (typeof this._lmTextStageQuarantine === 'function' && a) this._lmTextStageQuarantine(a, list);
                if (gl && a && a.gl === gl && !(gl.isContextLost && gl.isContextLost())) {
                    try { if (st.tex && typeof gl.deleteTexture === 'function') gl.deleteTexture(st.tex); } catch (e) { }
                    try { if (st.fb && typeof gl.deleteFramebuffer === 'function') gl.deleteFramebuffer(st.fb); } catch (e) { }
                }
                st.tex = st.fb = null;
                if (!this.gl && this._lmPixi) this._lmPixiTextMiss = true;
                throw err;
            } finally {
                if (gl && a && a.gl === gl && !(gl.isContextLost && gl.isContextLost())) {
                    if (preSet && typeof gl.pixelStorei === 'function') { try { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, prevPre); } catch (e) { } }
                    try { gl.bindTexture(gl.TEXTURE_2D, null); } catch (e) { }
                    try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); } catch (e) { }
                    try { gl.activeTexture(gl.TEXTURE0); } catch (e) { }
                    if (typeof this._lmGlStReset === 'function') this._lmGlStReset(gl);
                }
                list.length = 0;
                st.x = st.y = st.rowH = st.w = st.n = 0;
            }
        },
        _lmTextStageQuarantine(a, list) {
            var q = this._lmTextStageBad;
            if (!q || q.atlas !== a) q = this._lmTextStageBad = { atlas: a, slots: new Set() };
            for (var i = 0; i < list.length; i++) {
                var sl = list[i] && list[i].slot;
                if (sl && !sl.freed) q.slots.add(sl);
            }
            var P = this._lmPixi;
            if (!this.gl && P) P.textBadFrame = P.frameN || 0;
        },
        _lmTextRecoverStage() {
            var q = this._lmTextStageBad;
            if (!q) return;
            this._lmTextStageBad = null;
            var atlas = q.atlas, slots = q.slots;
            if (atlas !== this._lmTextAtlas) return;
            var maps =  (([this.glTextCache, this._lmMassTex]) as (Map<unknown, LmTextEntry> | null)[]);
            var bytesKeys =  ((['_lmTextBytes', '_lmMassBytes']) as ('_lmTextBytes' | '_lmMassBytes')[]);
            for (var m = 0; m < 2; m++) {
                var map = maps[m];
                if (!map) continue;
                map.forEach( function (this: DrawRender, e: LmTextEntry, k: unknown) {
                    if (e.atlas !== atlas || !e.slot || !slots.has(e.slot)) return;
                    this._lmTextRelease(e);
                    this[bytesKeys[m]] = Math.max(0, (this[bytesKeys[m]] || 0) - (e.bytes || 0));
                     ((map) as Map<unknown, LmTextEntry>).delete(k);
                }, this);
            }
            slots.forEach(function (sl) {
                if (!sl.freed) lmTextAtlasFree(atlas.alloc, sl);
            });
        },
        /* frees what holds a text entry's pixels (atlas slot or own texture) */
        _lmTextRelease(e) {
            if (e.slot) {
                if (this._lmTextAtlas && e.atlas === this._lmTextAtlas) lmTextAtlasFree(this._lmTextAtlas.alloc, e.slot);
                e.slot = null;
            }
            if (typeof this._lmTextOwnFree === 'function') this._lmTextOwnFree(e);
            else if (e.tex) {
                var gl = this._lmTextGl();
                if (gl && !(gl.isContextLost && gl.isContextLost())) gl.deleteTexture(e.tex);
                e.tex = null;
            }
        },
        /* draws the labels queued by drawWebGLTextQuad (one instanced draw, in their order) */
        _lmTextFlush(alpha) {
            /* the staged labels into their slots before anything is drawn from them */
            this._lmTextStageFlush();
            var n = this._lmTextBatchN || 0;
            this._lmTextBatchN = 0;
            /* PixiJS: the batch becomes one PixiJS label mesh of this frame */
            if (!this.gl && this._lmPixi) {
                if (n) this._lmPixiTextSeg(n, alpha);
                return;
            }
            var gl = this.gl, a = this._lmTextAtlas;
            if (!n || !gl || !a || !a.layers || a.gl !== gl) return;
            var s = this.scale || 1;
            this._lmGlProgram(gl, this.glTextAtlasProgram);
            this._lmGlUniform2f(gl, this.u_textAtlas_viewCenter, this.camX, this.camY);
            this._lmGlUniform2f(gl, this.u_textAtlas_viewScale, 2.0 * s / this.canvasWidth, 2.0 * s / this.canvasHeight);
            this._lmGlUniform2f(gl, this.u_textAtlas_atlasInv, 1 / a.w, 1 / a.h);
            /* none: undefined >= 0 is false */
            this._lmGlUniform1f(gl, this.u_textAtlas_alpha, ((alpha) as number) >= 0 ?  ((alpha) as number) : defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0);
            this._lmGlUniform2f(gl, this.u_textAtlas_res, this.glCanvas ? this.glCanvas.width : this.canvasWidth, this.glCanvas ? this.glCanvas.height : this.canvasHeight);
            /* every bank on its unit; units of banks not made get bank 0 (a sampler without a
             * texture array of its kind would be an incomplete texture) */
            for (var b = 0, nb = this.glTextAtlasBanks || 1; b < nb; b++) {
                this._lmGlBindDrawArray(gl, gl.TEXTURE0 + lmTextAtlasUnit(b), (a.banks[b] || a.banks[0]).tex);
            }
            gl.activeTexture(gl.TEXTURE0);
            this._lmGlVao(gl, this.glTextAtlasVAO);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.glTextAtlasVBO);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.glTextAtlasData, 0, n * 11);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
        },
        /*
         * The nick/mass pass over the GPU-drawn cells, in cell order, after the bodies and rings:
         * depth-tested against the bodies (LEQUAL: a label shows on its own body's depth, not over
         * a bigger cell in front), no depth writes. Labels in the atlas are queued and drawn
         * together; one with its own texture first draws the queue, so the order stays the same.
         */
        drawWebGLTextPass(worldGl, cells) {
            this._lmTextFrameBegin();
            /* the frame blend, the depth test without depth writes */
            this._lmGlPass(worldGl, this.glTextProgram, this.glTextVAO, 1, worldGl.LEQUAL, false);
            var s = this.scale || 1;
            this._lmGlUniform2f(worldGl, this.u_text_viewCenter, this.camX, this.camY);
            this._lmGlUniform2f(worldGl, this.u_text_viewScale, 2.0 * s / this.canvasWidth, 2.0 * s / this.canvasHeight);
            this._lmGlUniform1i(worldGl, this.u_text_tex, 0);
            worldGl.uniform1f(this.u_text_alpha, defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0);
            this._lmTextBatchN = 0;
            this._lmTextBatchOn = !!this.glTextAtlasProgram;
            try {
                this._lmTextPassCells(cells);
                this._lmTextFlush();
            } finally {
                /* (after a throw: what was staged still goes into its slots; batch flags always clear) */
                try {
                    this._lmTextStageFlush();
                } finally {
                    this._lmTextBatchOn = false;
                    this._lmTextBatchN = 0;
                }
            }
        },
        /* the labels and marks of the GPU-drawn cells in cell order (drawWebGLTextPass, and the
         * PixiJS pass: drawPixiTextPass) */
        _lmTextPassCells(cells) {
                for (var i = 0; i < cells.length; i++) {
                    var cell = cells[i];
                    if (!cell || !cell._webglRendered) continue;
                    /* its labels are on the overlay this frame (FB badge / special effect) */
                    if (this._lmLabelsOnFg(cell)) continue;
                    /* its FB badge, special effect and then its multibox ring (_lmFgOk) */
                    if (this._glSkinFrame > 0 && cell._lmFgOk === this._glSkinFrame) this._lmGlMarks(cell, 0);
                    /* its teammate indicator and chat bubble are drawn here, in the Canvas2D order */
                    var mk = cell._lmMkOk === this._glSkinFrame;
                    if (mk) this._lmGlMarks(cell, 1);
                    try {
                        this.drawWebGLCellText(cell);
                    } catch (e) {
                        /* A Pixi scene is atomic: Cell.draw skips GPU-owned labels, so any
                         * thrown label failure aborts the Pixi text pass; legacy WebGL keeps
                         * its per-label best effort. */
                        if (!this.gl && this._lmPixi) {
                            this._lmPixiTextMiss = true;
                            return;
                        }
                    }
                    /* the merge timer after the nick and mass, before the bubble */
                    if (cell._lmMgOk === this._glSkinFrame) this._lmGlMerge(cell);
                    if (mk) this._lmGlMarks(cell, 2);
                }
        },
        /* Cell.draw's Canvas2D label (irenderfromagario.drawTxt) of a font of px whole pixels: a box
         * of px plus two margins of ~~(px / 5), the baseline ~~(px + margin / 2) from its top.
         * Returns how far that baseline is below the box middle, in the same pixels. */
        _lmLabelBase(px) {
            var m = ~~(px * 0.2);
            return ~~(px + m * 0.5) - (px + 2 * m) / 2;
        },
        /* Draws text on this._textCanvas (resized to fit) the way every WebGL text texture is
         * made; returns [w, h] or null. stage (an atlas, in the text pass): drawn on its staging
         * canvas instead when there is room (_lmTextStageAt), clipped to its box there as on a
         * canvas of its own; returns [w, h, x, y], (x, y) its place on the stage */
        _lmRasterText(text, font, fillStyle, strokeStyle, strokeWidth, stage) {
            var tc = this._textCanvas;
            var tctx = this._textCtx;
            /* no 2D context: nothing to draw (the null every caller handles) */
            if (!tctx) return null;
            tctx.font = font;
            var metrics = tctx.measureText(text);
            /* Match the old Canvas2D text box: its height was always
             * fontSize + 2 * (fontSize * 0.2) = 1.4 * fontSize.
             * Do not add fixed pixel padding vertically: fixed pixels become
             * variable world-space distance after division by viewScale. */
            var sidePad = Math.max(1, Math.ceil(strokeWidth || 0));
            var w = Math.ceil(metrics.width + sidePad * 2);
            var fontSizeMatch = font.match(/(\d+)\s*px/);
            var fontPx = fontSizeMatch ? parseInt(fontSizeMatch[1], 10) : 24;
            var h = Math.ceil(fontPx * 1.4);
            /* (NaN or infinite metrics: no reservation, nothing drawn) */
            if (!(w >= 1 && h >= 1 && Number.isFinite(w) && Number.isFinite(h))) return null;
            /* Clamp to reasonable size to avoid huge textures. Scale the
             * drawing down uniformly instead of cropping it, so the whole
             * text fits and the w/h aspect used by the quad stays right. */
            var fullW = w, fullH = h;
            var texScale = Math.min(1, 2048 / w, 512 / h);
            if (texScale < 1) {
                w = Math.max(1, Math.ceil(w * texScale));
                h = Math.max(1, Math.ceil(h * texScale));
            }
            var at = stage ? this._lmTextStageAt(stage, w, h) : null;
            /* at is set only with the stage it is on */
            var c = at ?  ((((stage) as LmTextAtlas).stage) as LmTextStage).ctx : tctx;
            /* the shared staging canvas keeps no clip or transform of a paint that threw (save
             * outside the try: a save that failed pops nothing); a failed reservation stays an
             * unused hole until the next stage flush */
            if (at) c.save();
            try {
                if (at) {
                    /* moved by whole pixels: the glyphs are rasterised as at (0, 0) */
                    c.setTransform(1, 0, 0, 1, at[0], at[1]);
                    c.beginPath();
                    c.rect(0, 0, w, h);
                    c.clip();
                } else {
                    tc.width = w;
                    tc.height = h;
                    c.setTransform(1, 0, 0, 1, 0, 0);
                }
                c.clearRect(0, 0, w, h);
                if (texScale < 1) c.scale(w / fullW, h / fullH);
                c.font = font;
                c.textAlign = 'center';
                /* The baseline where Cell.draw's Canvas2D label has it (_lmLabelBase), below the middle.
                 * 'middle' put the text about a tenth of the font size higher than Canvas2D: labels
                 * jumped on every frame that changed renderer (glbatch.js --labels). */
                c.textBaseline = 'alphabetic';
                var baseY = fullH / 2 + this._lmLabelBase(fontPx);
                /* none: undefined > 0 is false */
                if (strokeStyle &&  ((strokeWidth) as number) > 0) {
                    c.strokeStyle = strokeStyle;
                    c.lineWidth =  ((strokeWidth) as number);
                    c.lineJoin = 'round';
                    c.miterLimit = 2;
                    c.strokeText(text, fullW / 2, baseY);
                }
                c.fillStyle = fillStyle;
                c.fillText(text, fullW / 2, baseY);
                return at ? [w, h, at[0], at[1]] : [w, h];
            } finally {
                if (at) c.restore();
                else c.setTransform(1, 0, 0, 1, 0, 0);
            }
        },
        /* Draws an image or canvas (a mark of _lmGlMarkQuad) on this._textCanvas at its own size
         * (scaled down only past the texture size limit); returns [w, h] or null */
        _lmRasterImage(src) {
            var sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
            if (!(sw > 0 && sh > 0)) return null;
            /* at most 2048 a side, as text rasters (_lmRasterText): a large mark image grew the
             * shared text canvas up to 8192 x 8192 (256 MB) and uploaded it as one texture;
             * every WebGL2 context takes 2048 (MAX_TEXTURE_SIZE) */
            var k = Math.min(1, 2048 / sw, 2048 / sh);
            var w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
            var tc = this._textCanvas, tctx = this._textCtx;
            /* no 2D context: nothing to draw (the null every caller handles) */
            if (!tctx) return null;
            tc.width = w;
            tc.height = h;
            tctx.setTransform(1, 0, 0, 1, 0, 0);
            tctx.clearRect(0, 0, w, h);
            tctx.drawImage(src, 0, 0, w, h);
            return [w, h];
        },
        /*
         * Mass text of one cell: its own texture, drawn again in place when the text changes
         * (lmMassTexDue), instead of a new glTextCache texture for every mass value. Same raster
         * as getOrCreateTextTexture. Per frame: redraws while they took under 2 ms (only urgent
         * ones while busy), then at most 6 urgent ones (new cell, new style, value past its
         * deadline). The pool's bytes
         * (_lmMassBytes) have their own budget (half the text budget) and are trimmed by
         * _lmTextFrameBegin; the whole pool is freed when the WebGL text pass stops (_lmTextIdle).
         */
        _lmMassTexture(cell, text, font, fillStyle, strokeStyle, strokeWidth) {
            if (!this._lmTextOk()) return null;
            var pool = this._lmMassTex || (this._lmMassTex = new Map());
            /* the style string is the same for every cell: made again only when a part changed */
            var sm = this._lmMassStyleMemo || (this._lmMassStyleMemo = { font: null, fill: null, stroke: null, sw: 0, fontRev: 0, style: '' });
            /* the font revision (runtime-globals.js) is part of the style: once fonts load, every
             * mass text is due again (lmMassTexDue), within the usual per-frame budget */
            var fontRev = window._lmFontRev || 0;
            if (sm.font !== font || sm.fill !== fillStyle || sm.stroke !== strokeStyle || sm.sw !== strokeWidth || sm.fontRev !== fontRev) {
                sm.font = font;
                sm.fill = fillStyle;
                sm.stroke = strokeStyle;
                sm.sw = strokeWidth;
                sm.fontRev = fontRev;
                sm.style = (fontRev ? fontRev + '\u0000' : '') + font + '|' + fillStyle + '|' + (strokeStyle || '') + '|' + (strokeWidth || 0);
            }
            var style = sm.style;
            var entry = pool.get(cell);
            if (entry && !entry.tex && (!entry.slot || entry.slot.freed)) {
                this._lmTextRelease(entry);
                this._lmMassBytes = Math.max(0, (this._lmMassBytes || 0) - (entry.bytes || 0));
                pool.delete(cell);
                entry = undefined;
            }
            var frame = this._lmTextFrame || 0;
            if (entry) {
                if (entry.frame !== frame) this._lmMassTouched = (this._lmMassTouched || 0) + 1;
                entry.frame = frame;
                /* unchanged text and style (a backing checked above): lmMassTexDue says 0 for it
                 * whatever the clock, so no clock read (#74 PX-TEXT-EXACT-WORK B) */
                if (entry.txt === text && entry.style === style) {
                    if (entry.tex) this._lmTextAdopt(entry);
                    return entry;
                }
            }
            /* (performance.now is missing in very old browsers) */
            var clock = typeof performance !== 'undefined' &&  ((performance) as { now?: () => number }).now ? performance : Date;
            var t0 = clock.now();
            var due = lmMassTexDue(entry, text, style, t0, this._lmMassSpent || 0, 2, this._lmMassForced || 0, 6, this._lmMassBusy);
            if (!due) {
                if (!entry || entry.txt !== text || entry.style !== style) this._lmMassDeferred = (this._lmMassDeferred || 0) + 1;
                if (entry && entry.tex) this._lmTextAdopt(entry);
                return entry || null;
            }
            if (due === 2) this._lmMassForced = (this._lmMassForced || 0) + 1;
            /* in the text pass on the atlas's staging canvas (_lmTextStageAt) */
            var stage = this._lmTextBatchOn ? this._lmTextAtlasGet() : null;
            var size = this._lmRasterText(text, font, fillStyle, strokeStyle, strokeWidth, stage);
            if (!size) {
                /* A scheduled raster failed, unlike intentional lmMassTexDue budget deferral
                 * above: do not publish an incomplete Pixi scene. */
                if (!this.gl && this._lmPixi) {
                    this._lmPixiTextMiss = true;
                    return null;
                }
                return entry || null;
            }
            if (!entry) {
                entry = { tex: null, slot: null, w: 0, h: 0, bytes: 0, txt: '', style: '', at: 0, due: 0, frame: frame };
                pool.set(cell, entry);
                this._lmMassTouched = (this._lmMassTouched || 0) + 1;
            }
            /* atlas slot (drawn again in place while it fits) or its own texture */
            var stored = this._lmTextStore(entry, size[0], size[1], size);
            if (!entry.slot && !entry.tex) {
                this._lmMassBytes = Math.max(0, (this._lmMassBytes || 0) - (entry.bytes || 0));
                if (pool.get(cell) === entry) pool.delete(cell);
                entry.bytes = 0;
                if (!this.gl && this._lmPixi) this._lmPixiTextMiss = true;
                return null;
            }
            if (!stored) return entry.tex || (entry.slot && !entry.slot.freed) ? entry : null;
            var bytes = size[0] * size[1] * 4;
            this._lmMassBytes = (this._lmMassBytes || 0) + bytes - entry.bytes;
            entry.bytes = bytes;
            entry.w = size[0];
            entry.h = size[1];
            entry.txt = text;
            entry.style = style;
            entry.frame = frame;
            var t1 = clock.now();
            entry.at = t1;
            entry.due = lmMassDue(t1, this._lmMassLag || 100, Math.random());
            this._lmMassDrawn = (this._lmMassDrawn || 0) + 1;
            /* a staged text goes up later (_lmTextStageFlush): its share of that counts too */
            var up = size.length > 3 && stage && stage.stage ? stage.stage.cost : 0;
            this._lmMassSpent = (this._lmMassSpent || 0) + (t1 - t0) + up;
            return entry;
        },
        /*
         * Once per frame before the WebGL nick/mass pass: the mass redraw time and count start
         * again; every 30 frames (or at once while over its budget) mass textures of cells not
         * drawn for 60 frames, or over the pool budget the least recently drawn ones, are deleted;
         * a text cache left over its budget by a burst of new text is trimmed here too (64
         * textures per frame at most), so it does not stay over while later frames are all hits.
         */
        _lmTextFrameBegin() {
            var frame = this._lmTextFrame = (this._lmTextFrame || 0) + 1;
            if (typeof this._lmTextRecoverStage === 'function') this._lmTextRecoverStage();
            this._lmMassSpent = 0;
            this._lmMassForced = 0;
            this._lmMassBusy = (this._lmMassDeferred || 0) > 0;
            this._lmMassLag = lmMassLag(this._lmMassDeferred || 0, this._lmMassDrawn || 0, 16, 100);
            this._lmMassDeferred = 0;
            this._lmMassDrawn = 0;
            this._lmTextPassAt = lmClockMs();
            /* how many textures the last frame drew (_lmTextTouched / _lmMassTouched) */
            var textDrawn = this._lmTextTouched || 0, massDrawn = this._lmMassTouched || 0;
            this._lmTextTouched = 0;
            this._lmMassTouched = 0;
            var gl = this._lmTextGl(true);
            if (!gl) return;
            var atl = this._lmTextAtlas;
            /* a new bank's memory, once the GPU has made it (_lmTextAtlasBank) */
            if (atl && atl.unsure && atl.gl === gl) this._lmTextAtlasCheck(atl);
            var budget = this._lmTextBudget || (this._lmTextBudget = lmTextTexBudget(window.navigator && Number(window.navigator.deviceMemory)));
            var i;
            var cache = this.glTextCache;
            /* a pass that could free nothing (everything over the budget is on screen) is not
             * repeated for 30 frames, unless the number of textures changed or the last frame
             * did not draw all of them (then some can go) */
            if (cache && (cache.size > this.glTextCacheMaxSize || (this._lmTextBytes || 0) > budget) &&
                (frame >= (this._lmTextTrimWait || 0) || cache.size !== this._lmTextTrimSize || textDrawn < cache.size)) {
                var drop = lmTextCacheEvict(cache, this._lmTextBytes || 0, this.glTextCacheMaxSize, budget, frame - 1, 64);
                if (!drop.length) {
                    this._lmTextTrimWait = frame + 30;
                    this._lmTextTrimSize = cache.size;
                }
                for (i = 0; i < drop.length; i++) {
                    var old = cache.get(drop[i]);
                    if (!old) continue;
                    this._lmTextRelease(old);
                    this._lmTextBytes -= old.bytes || 0;
                    cache.delete(drop[i]);
                }
            }
            var pool = this._lmMassTex;
            if (pool && pool.size && (frame % 30 === 0 || ((this._lmMassBytes || 0) > budget / 2 &&
                (frame >= (this._lmMassTrimWait || 0) || pool.size !== this._lmMassTrimSize || massDrawn < pool.size)))) {
                var gone = lmMassPoolTrim(pool, this._lmMassBytes || 0, budget / 2, frame, 60, frame - 1, 64);
                if (!gone.length) {
                    this._lmMassTrimWait = frame + 30;
                    this._lmMassTrimSize = pool.size;
                }
                for (i = 0; i < gone.length; i++) {
                    /* gone: keys of pool */
                    var e =  ((pool.get(gone[i])) as LmMassEntry);
                    this._lmTextRelease(e);
                    this._lmMassBytes -= e.bytes || 0;
                    pool.delete(gone[i]);
                }
            }
            /* every 60 frames: a bank above the last page in use is given back once it has held no
             * label for 10 s (one bank per check), so a scene that keeps changing does not make
             * and delete the same bank again and again (a monotonic clock: setting the system clock
             * back does not keep them) */
            atl = this._lmTextAtlas;
            if (atl && atl.gl === gl && atl.banks.length && frame % 60 === 0) {
                var used = lmTextAtlasLayers(atl.alloc), at = this._lmTextPassAt;
                for (i = 0; i < atl.banks.length; i++) {
                    var bk = atl.banks[i];
                    if (bk.start < used) bk.idle = 0;
                    else if (!bk.idle) bk.idle = at;
                }
                var last = atl.banks[atl.banks.length - 1];
                /* bank 0 (one page) stays, as the one page the old shrink kept */
                if (last.start && last.idle && at - last.idle >= 10000) this._lmTextAtlasDrop(atl);
            }
            if (this._lmTextIdleDraining) {
                /* the pass is back: stop freeing */
                clearTimeout(this._lmTextIdleTimer);
                this._lmTextIdleTimer = 0;
                this._lmTextIdleDraining = false;
            }
            /* armed also while nothing is held yet: the labels this frame makes after this
             * maintenance are freed if the pass then stops (one timer, it exits when nothing is held) */
            if (!this._lmTextIdleTimer) {
                var self = this;
                var timer = setTimeout(function () {
                    if (self._lmTextIdleTimer === timer) self._lmTextIdle();
                }, 2000);
                this._lmTextIdleTimer = timer;
            }
        },
        /* the WebGL text pass has not run for 2 s (Canvas2D renderer, WebGL off, no game):
         * free every text texture, 64 per timer tick (every 50 ms) until none is left, stopped
         * when the pass runs again; they are made again when it does */
        _lmTextIdle() {
            this._lmTextIdleTimer = 0;
            var self = this;
            var pool = this._lmMassTex, cache = this.glTextCache;
            if (lmClockMs() - (this._lmTextPassAt || 0) < 2000) {
                this._lmTextIdleDraining = false;
                /* (an atlas holds GPU memory also with no label in it) */
                if ((pool && pool.size) || (cache && cache.size) || this._lmTextAtlas) {
                    var timer = setTimeout(function () {
                        if (self._lmTextIdleTimer === timer) self._lmTextIdle();
                    }, 2000);
                    this._lmTextIdleTimer = timer;
                }
                return;
            }
            var gl = this._lmTextGl();
            var live = gl && !(gl.isContextLost && gl.isContextLost());
            /* the mass pool and the nick cache: both hold text entries */
            var maps =  (([pool, cache]) as (Map<unknown, LmTextEntry> | null)[]), bytesKey =  ((['_lmMassBytes', '_lmTextBytes']) as ('_lmMassBytes' | '_lmTextBytes')[]), n = 0;
            for (var m = 0; m < 2; m++) {
                var map = maps[m];
                if (!map) continue;
                var it = map.keys();
                for (var r = it.next(); !r.done && n < 64; r = it.next()) {
                    /* r.value: a key of map, deleted only below */
                    var e =  ((map.get(r.value)) as LmTextEntry);
                    this._lmTextRelease(e);
                    this[bytesKey[m]] -= e.bytes || 0;
                    map.delete(r.value);
                    n++;
                }
                if (!map.size) this[bytesKey[m]] = 0;
            }
            this._lmTextIdleDraining = !!((pool && pool.size) || (cache && cache.size));
            var atl = this._lmTextAtlas;
            if (!this._lmTextIdleDraining && atl) {
                /* Nothing left in it: release all banks using the same
                 * owner as normal bank shrink, including lost Pixi sources. */
                while (atl.banks.length) this._lmTextAtlasDrop(atl);
                if (live && atl.gl === gl) {
                    if (atl.upTex) gl.deleteTexture(atl.upTex);
                    if (atl.upFb) gl.deleteFramebuffer(atl.upFb);
                    if (atl.stage && atl.stage.tex) gl.deleteTexture(atl.stage.tex);
                    if (atl.stage && atl.stage.fb) gl.deleteFramebuffer(atl.stage.fb);
                }
                this._lmTextAtlas = null;
            }
            if (this._lmTextIdleDraining) {
                var drainTimer = setTimeout(function () {
                    if (self._lmTextIdleTimer === drainTimer) self._lmTextIdle();
                }, 50);
                this._lmTextIdleTimer = drainTimer;
            }
        },
        drawWebGLTextQuad(texEntry, worldX, worldY, offsetY, targetWorldH, z) {
            if (!texEntry || !this._lmTextOk()) return;
            var viewScale = this.scale || 1;
            /* Texture resolution follows screen zoom for sharpness, but the
             * displayed world-space size must not. Using an explicit world
             * height prevents nick/mass size and spacing from walking when the
             * user scroll-zooms. */
            var worldH = targetWorldH > 0 ? targetWorldH : texEntry.h / viewScale;
            var worldW = worldH * (texEntry.w / texEntry.h);
            var halfW = worldW * 0.5;
            var halfH = worldH * 0.5;
            /* Program, viewCenter, viewScale, texture unit, and VAO are set once by caller */
            /* EXPANDING LAND — deform text world position (jelly ON = no-op) */
            var _txtPt = this.getLegendWorldAttachedRenderPoint(
                worldX, worldY, this._elMapPointA
            );
            worldX = _txtPt.x;
            worldY = _txtPt.y;
            this._lmTextQuadAt(texEntry, worldX, worldY, halfW, halfH, offsetY, z, -1);
        },
        /* A stand-in 2D context for the teammate indicator and the chat bubble of a WebGL cell
         * in the GL text pass (_lmGlMarks): what drawTeammatesInd and lmChatBubble draw on it
         * becomes a quad at the cell's depth (_lmGlMarkQuad), offset by dx/dy, with its alpha. */
        _lmMarkCtx() {
            /* made once in its own method: with the closure in this one, the browser's quicker
             * compiled code allocated a context on every call (two calls per WebGL cell per frame) */
            return this._lmMkCtx || this._lmMarkCtxMake();
        },
        _lmMarkCtxMake() {
            var r = this;
            return this._lmMkCtx = {
                globalAlpha: 1, dx: 0, dy: 0, z: 0.5, filter: 'none',
                /* chk: the FB badge and effects (_lmGlFg) check their images (_lmMkClean) */
                chk: false,
                /* save / restore of the alpha and filter (an effect fades with them), 8 deep */
                _sn: 0, _sa: [1, 1, 1, 1, 1, 1, 1, 1], _sf: ['none', 'none', 'none', 'none', 'none', 'none', 'none', 'none'],
                save: function () {
                    if (this._sn < 8) { this._sa[this._sn] = this.globalAlpha; this._sf[this._sn] = this.filter; }
                    this._sn++;
                },
                restore: function () {
                    if (this._sn > 0 && --this._sn < 8) { this.globalAlpha = this._sa[this._sn]; this.filter = this._sf[this._sn]; }
                },
                drawImage: function (img, x, y, w, h) {
                    if (this.chk && ((this.filter && this.filter !== 'none') || !r._lmMkClean(img))) {
                        /* a canvas filter, or a source that would taint the text canvas: not
                         * drawn here, the effect goes back to the overlay (_lmSpFxGl) */
                        r._lmMkFail = true;
                        return;
                    }
                    if (!this.chk) {
                        r._lmGlMarkQuad(img, x + this.dx, y + this.dy, w, h, this.z, this.globalAlpha);
                        return;
                    }
                    /* never throws into drawImageSpecialSkin (it would mark the image failed for
                     * Canvas2D too) */
                    try {
                        r._lmGlMarkQuad(img, x + this.dx, y + this.dy, w, h, this.z, this.globalAlpha);
                    } catch (e) {
                        r._lmMkFail = true;
                    }
                }
            };
        },
        /* true when this image or canvas may be drawn into the text canvas and uploaded: one
         * without CORS (e.g. a picture loaded without crossOrigin) would taint that canvas for
         * good and every later label upload would fail. Known clean: data: / blob: images; others
         * (crossOrigin set too: the attribute does not prove the loaded pixels clean, PX-52) are
         * tried once per version, address and size on a 1x1 canvas. */
        _lmMkClean(src) {
            if (!src) return false;
            if (src.readyState !== undefined && src.readyState < 2) return false;
            if (src.complete === false) return false;
            var sw = src.videoWidth || src.naturalWidth || src.width || 0;
            var sh = src.videoHeight || src.naturalHeight || src.height || 0;
            if (!(sw > 0 && sh > 0)) return false;
            var v = src._lmDrawn || 0, u = src.currentSrc || src.src || '';
            if (src._lmClV === v && src._lmClU === u && src._lmClW === sw && src._lmClH === sh && src._lmCl !== undefined) return src._lmCl;
            var ok = false;
            if (u && (u.indexOf('data:') === 0 || u.indexOf('blob:') === 0)) ok = true;
            else {
                try {
                    var p = this._lmClProbe || (this._lmClProbe = document.createElement('canvas'));
                    p.width = 1;
                    p.height = 1;
                    var pc = p.getContext('2d');
                    /* no 2D context: the catch below, as the TypeError it was (not clean, a new probe next time) */
                    if (!pc) throw new Error('no 2D context');
                    pc.drawImage(src, 0, 0, 1, 1);
                    pc.getImageData(0, 0, 1, 1);
                    ok = true;
                } catch (e) {
                    /* (a tainted probe stays tainted: a new one next time) */
                    this._lmClProbe = null;
                }
            }
            src._lmCl = ok;
            src._lmClV = v;
            src._lmClU = u;
            src._lmClW = sw;
            src._lmClH = sh;
            return ok;
        },
        /* An image or canvas drawn at world x, y (w x h, or its own size) as a quad at depth z,
         * from the text cache: one entry per image, a new one when a canvas was drawn again
         * (irenderfromagario counts that in _lmDrawn) or an image got another address. */
        _lmGlMarkQuad(src, x, y, w, h, z, alpha) {
            if (!src || !(alpha > 0)) return false;
            var sw = src.videoWidth || src.naturalWidth || src.width || 0, sh = src.videoHeight || src.naturalHeight || src.height || 0;
            if (!(sw > 0 && sh > 0)) return false;
            if (w === undefined) {
                w = sw;
                h = sh;
            }
            /* h is given with w (undefined > 0 is false) */
            if (!(((w) as number) > 0 &&  ((h) as number) > 0)) return false;
            var v = src._lmDrawn || 0, u = src.currentSrc || src.src || '';
            if (!src._lmMkKey || src._lmMkV !== v || src._lmMkU !== u || src._lmMkW !== sw || src._lmMkH !== sh) {
                if (!src._lmMkId) src._lmMkId = this._lmMkIds = (this._lmMkIds || 0) + 1;
                /* (never a label key: the second part of those is a font) */
                src._lmMkKey = '\u0001mark|' + src._lmMkId + '|' + v + '|' + sw + 'x' + sh + '|' + u;
                src._lmMkV = v;
                src._lmMkU = u;
                src._lmMkW = sw;
                src._lmMkH = sh;
            }
            var e = this._lmTextCached(src._lmMkKey, src);
            if (!e) return false;
            var ta = defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0;
            /* h > 0 above */
            return this._lmTextQuadAt(e, x + w * 0.5, y +  ((h) as number) * 0.5, w * 0.5, ((h) as number) * 0.5, 0, z, alpha === ta ? -1 : alpha);
        },
        /* The teammate indicator (which 1: before the cell's nick and mass, as in Canvas2D) or
         * the chat bubble (2: after them) of a WebGL cell canUseWebGLScene gave to the GL
         * layer (_lmMkOk), drawn by the Canvas2D code itself onto _lmMarkCtx: at the cell's
         * depth in the text pass order, a later cell and its labels cover them as in
         * Canvas2D. cell.draw leaves them out then (_lmGlMarked). */
        _lmGlMarks(cell, which) {
            /* (0: the FB badge, special effect and multibox ring, _lmGlFgDone) */
            if (which === 0) cell._lmFgAt = this._glSkinFrame;
            else cell._lmMkAt = this._glSkinFrame;
            var ms = defaultmapsettings, c = this._lmMarkCtx();
            c._sn = 0;
            var deform = this._lmMarkAt(cell, c);
            try {
                if (which < 2) {
                    /* the rule and size of cell.draw (eat pulse included) */
                    /* read only by which 0 and 1 (set here); undefined in the type: the checker does not follow which */
                    var y: number | undefined = cell.size;
                    if (cell._eatPulseTime) y *= this._lmEatPulseK(cell, Date.now());
                }
                if (which === 0) {
                    if (deform && !ms.jellyPhisycs) {
                        /* drawn with the moved cell centre, as cell.draw */
                        c.dx = 0;
                        c.dy = 0;
                        /* y: set above (which < 2) */
                        this._lmGlFgMoved(cell, c, ((y) as number));
                    } else {
                        this._lmGlFg(cell, c, ((y) as number));
                    }
                    /* the cell's multibox ring over them, as in Canvas2D (the ring pass left it out) */
                    this._lmGlRingOne(cell);
                    return;
                }
                if (which === 1) {
                    /* y: set above (which < 2) */
                    if (ms.teammatesInd && !cell.isPlayerCell &&  ((y) as number) <= 800 && window.teammatenicks && cell.targetNick != "" &&
                        (window._lmTeammateNickSet ? window._lmTeammateNickSet.has(cell.targetNick) : window.teammatenicks.includes(cell.targetNick))) {
                        this.drawTeammatesInd(c, cell.x, cell.y, ((y) as number));
                    }
                    return;
                }
                var ce = cell.lmChatLine();
                if (!ce) return;
                /* as the WebGL branch of cell.draw drew it on the overlay */
                cell.setDrawing();
                cell.setDrawingScale();
                if (defaultSettings.textAlpha != 1) c.globalAlpha *= defaultSettings.textAlpha;
                if (deform && !ms.jellyPhisycs) {
                    /* drawn with the moved cell centre there (it is rounded to whole units) */
                    c.dx = 0;
                    c.dy = 0;
                    this._lmGlChatMoved(cell, c, ce);
                } else {
                    cell.lmChatBubble(c, ce, true, false);
                }
            } catch (e) {
                /* a mark failing must not stop the labels of the other cells */
            }
        },
        /* the chat bubble of _lmGlMarks with the Expanding Land map deformation (no jelly): its
         * closure lives here, so _lmGlMarks allocates no closure context per call */
        _lmGlChatMoved(cell, c, ce: LmChatBubbleLine | null) {
            this.withLegendWorldDeformedCellRenderState(cell, function () { cell.lmChatBubble(c, ce, true, false); });
        },
        /* _lmMarkCtx set up for a mark of this cell: its depth, the frame alpha and the Expanding
         * Land map deformation (cell.draw is moved with jelly, else drawn at the moved centre by
         * drawLegendWorldDeformedCanvasCell). Returns whether that deformation is on. */
        _lmMarkAt(cell, c) {
            c.z = cell._webglZ || 0.5;
            c.globalAlpha = this.ctx ? this.ctx.globalAlpha : 1;
            c.dx = 0;
            c.dy = 0;
            var deform = typeof this.isLegendWorldMapDeformationVisible === 'function' && this.isLegendWorldMapDeformationVisible();
            if (deform) {
                var p = this.getLegendWorldMapRenderPoint(cell.x, cell.y, this._lmMkPt || (this._lmMkPt = { x: 0, y: 0 }));
                if (Number.isFinite(p.x - cell.x) && Number.isFinite(p.y - cell.y)) {
                    c.dx = p.x - cell.x;
                    c.dy = p.y - cell.y;
                }
            }
            return deform;
        },
        /* The seconds merge timer of a WebGL own cell canUseWebGLScene gave to the GL layer
         * (_lmMgOk), after its nick and mass in the text pass (the Canvas2D order): drawMerge
         * itself onto _lmMarkCtx, on the cells lmLabels gives a mass and placed from the Canvas2D
         * nick layout, as the WebGL branch of cell.draw drew it on the overlay. A later cell and
         * its labels cover it as in Canvas2D. cell.draw leaves it out then (_lmGlMerged). */
        _lmGlMerge(cell) {
            cell._lmMgAt = this._glSkinFrame;
            var ms = defaultmapsettings, c = this._lmMarkCtx();
            var deform = this._lmMarkAt(cell, c);
            try {
                var lab = cell.lmLabels(cell.size, (ms.hideTeammatesNames && lmSkinsShown() && !cell.isEjected)
                    ? application.getCustomSkin(cell.targetNick, cell.color, cell.skin, false, !!(cell.isPlayerCell || cell.isPlayerCellMulti)) : null);
                if (!(lab & 1)) return;
                cell.setDrawing();
                cell.setDrawingScale();
                if ((lab & 2) && cell.setNick(cell.targetNick)) cell.layoutNick();
                if (!cell.setMass(cell.size)) return;
                if (defaultSettings.textAlpha != 1) c.globalAlpha *= defaultSettings.textAlpha;
                if (deform && !ms.jellyPhisycs) {
                    /* drawn with the moved cell centre there */
                    c.dx = 0;
                    c.dy = 0;
                    this._lmGlMergeMoved(cell, c);
                } else {
                    cell.drawMerge(c);
                }
            } catch (e) {
                /* a timer failing must not stop the labels of the other cells */
            }
        },
        /* the timer of _lmGlMerge with the Expanding Land map deformation (no jelly) */
        _lmGlMergeMoved(cell, c) {
            this.withLegendWorldDeformedCellRenderState(cell, function () { cell.drawMerge(c); });
        },
        /* The FB friend badge and special effect of _lmGlMarks 0, drawn on the mark context c
         * as the WebGL branch of cell.draw draws them (badge with the skin alpha, then
         * drawSpecialSkin); y: the drawn radius */
        _lmGlFg(cell, c, y) {
            var ms = defaultmapsettings, ds = defaultSettings, raw = null;
            c.chk = true;
            c.filter = 'none';
            this._lmMkFail = false;
            try {
                var img = ms.FBTracking ? cell.lmFbBadge() : null;
                if (img) {
                    var a = c.globalAlpha;
                    if ((ms.transparentSkins && !(cell.isPlayerCell && !ms.myTransparentSkin)) ||
                        (cell.isPlayerCell && ms.myTransparentSkin && ds.skinsAlpha < 0.99)) {
                        c.globalAlpha = a * ds.skinsAlpha;
                    }
                    c.drawImage(img, cell.x - 1 / 2 * y, cell.y - y, y, y);
                    c.globalAlpha = a;
                }
                if (ms.customSkins && LM.showCustomSkins && typeof SpecialEffectPlayers !== 'undefined' &&
                    typeof SpecialEffectPlayers[cell.targetNick] === 'string' && SpecialEffectPlayers[cell.targetNick]) {
                    raw = SpecialEffectPlayers[cell.targetNick];
                    cell.drawSpecialSkin(c, y);
                }
            } catch (e) {
                /* a mark failing must not stop the ring and labels */
            }
            /* an image of this effect could not be drawn here: from the next frame on it is
             * drawn on the overlay again, as before (canUseWebGLScene, _lmSpFxGl) */
            if (this._lmMkFail && raw) (this._lmSpFxNoGl || (this._lmSpFxNoGl = Object.create(null)))[raw] = true;
            this._lmMkFail = false;
            c.chk = false;
            c.filter = 'none';
            c._sn = 0;
        },
        /* _lmGlFg with the Expanding Land map deformation (no jelly), with one function made
         * once instead of a closure per call */
        _lmGlFgMoved(cell, c, y) {
            this._lmFgMvCell = cell;
            this._lmFgMvCtx = c;
            this._lmFgMvY = y;
            try {
                this.withLegendWorldDeformedCellRenderState(cell, this._lmFgMvFn || this._lmFgMvMake());
            } finally {
                this._lmFgMvCell = this._lmFgMvCtx = null;
            }
        },
        /* (in its own method, as _lmMarkCtxMake: no closure context per _lmGlFgMoved call) */
        _lmFgMvMake() {
            var r = this;
            /* called only inside _lmGlFgMoved, which sets the cell and context around it */
            return this._lmFgMvFn = function () { r._lmGlFg(((r._lmFgMvCell) as LmCell), ((r._lmFgMvCtx) as LmMarkCtx), r._lmFgMvY); };
        },
        /* true when the GL text pass drew this cell's FB badge and special effect */
        _lmGlFgDone(cell) {
            return this._glSkinFrame > 0 && cell._lmFgAt === this._glSkinFrame;
        },
        /* The multibox ring of a cell of _lmGlMarks 0 (buildWebGLMultiboxRingData left it out),
         * one instance with the ring pass's program and state, in the text pass order */
        _lmGlRingOne(cell) {
            var gl = this.gl;
            /* PixiJS: a ring mesh of its label pass (render-pixi-fx.js) */
            if (!gl && this._lmPixi) {
                this._lmPixiRingOne(cell);
                return;
            }
            if (!gl || !this.glMbRingProgram || !this.glMbRingVAO || !this.glMbRingData || !LM.multiBoxPlayerExists) return;
            if (!this._lmMbRingPut(cell, this.glMbRingData, 0)) return;
            /* the labels queued so far are below it */
            if (this._lmTextBatchN) this._lmTextFlush();
            /* the depth state of the text pass (the next label sets its own program) */
            this._lmMbRingDraw(gl, 1, gl.LEQUAL);
        },
        /* true when the GL text pass drew this cell's teammate indicator and chat bubble */
        _lmGlMarked(cell) {
            return this._glSkinFrame > 0 && cell._lmMkAt === this._glSkinFrame;
        },
        /* true when the GL text pass drew this cell's merge timer */
        _lmGlMerged(cell) {
            return this._glSkinFrame > 0 && cell._lmMgAt === this._glSkinFrame;
        },
        /* One quad of a text cache entry (a label or a mark), centred at worldX, worldY +
         * offsetY with half sizes halfW x halfH, at depth z, in the order of the calls. alpha
         * below 0: the label alpha (textAlpha); otherwise the quad is drawn with that alpha. */
        _lmTextQuadAt(texEntry, worldX, worldY, halfW, halfH, offsetY, z, alpha) {
            var gl = this._lmTextGl(true);
            /* no context: nothing can be drawn (the callers' own gl checks) */
            if (!gl) return false;
            /* a slot is drawn only while it belongs to the current atlas, is not given back and its
             * page has a bank code (#74 PX-61); otherwise the entry's own texture, if any, or a miss */
            var sl = texEntry.slot, slAtlas = sl ? texEntry.atlas : null;
            var slCode = sl && slAtlas && slAtlas === this._lmTextAtlas && !sl.freed ? slAtlas.code[sl.page] : undefined;
            if (sl && typeof slCode === 'number') {
                /* another alpha than the queued labels: they are drawn first */
                if (alpha >= 0 && this._lmTextBatchN) this._lmTextFlush();
                /* in the atlas: queued, drawn by _lmTextFlush with the others */
                var n = this._lmTextBatchN || 0;
                if (n >= this.glTextAtlasMax) {
                    var grown = new Float32Array(this.glTextAtlasMax * 2 * 11);
                    grown.set(this.glTextAtlasData);
                    this.glTextAtlasData = grown;
                    this.glTextAtlasMax *= 2;
                    /* (PixiJS: its label meshes take the data per frame) */
                    if (this.gl) {
                        gl.bindBuffer(gl.ARRAY_BUFFER, this.glTextAtlasVBO);
                        gl.bufferData(gl.ARRAY_BUFFER, grown.byteLength, gl.DYNAMIC_DRAW);
                        gl.bindBuffer(gl.ARRAY_BUFFER, null);
                    }
                }
                var d = this.glTextAtlasData, o = n * 11;
                d[o] = worldX;
                d[o + 1] = worldY;
                d[o + 2] = halfW;
                d[o + 3] = halfH;
                d[o + 4] = offsetY;
                d[o + 5] = z;
                d[o + 6] = sl.x;
                d[o + 7] = sl.y;
                d[o + 8] = texEntry.w;
                d[o + 9] = texEntry.h;
                d[o + 10] = texEntry.premul ? -1 - slCode : slCode;
                this._lmTextBatchN = n + 1;
                /* outside the text pass nothing would draw the queue */
                if (alpha >= 0 || !this._lmTextBatchOn) this._lmTextFlush(alpha);
                return true;
            }
            if (!texEntry.tex) {
                if (!this.gl && this._lmPixi) this._lmPixiTextMiss = true;
                return false;
            }
            /* PixiJS: standalone own texture rendered via shared quad arena */
            if (!this.gl) {
                if (this._lmPixi && typeof this._lmPixiTextOwnQuad === 'function' &&
                    this._lmPixiTextOwnQuad(texEntry, worldX, worldY, halfW, halfH, offsetY, z, alpha)) return true;
                if (this._lmPixi) this._lmPixiTextMiss = true;
                return false;
            }
            /* its own texture: what is queued goes first, then this label with the per-label program */
            if (this._lmTextBatchN) this._lmTextFlush();
            /* (after an atlas draw or a ring: the per-label program again) */
            this._lmGlProgram(gl, this.glTextProgram);
            this._lmGlVao(gl, this.glTextVAO);
            gl.uniform2f(this.u_text_worldPos, worldX, worldY);
            gl.uniform2f(this.u_text_quadSize, halfW, halfH);
            /*
             * Exact body depth.
             *
             * Text uses LEQUAL during its pass, so it can draw on its own
             * body's depth without jumping in front of larger objects.
             */
            gl.uniform1f(
                this.u_text_z,
                z
            );
            gl.uniform2f(this.u_text_offset, 0, offsetY);
            if (alpha >= 0) gl.uniform1f(this.u_text_alpha, alpha);
            if (texEntry.premul) {
                gl.uniform1f(this.u_text_premul, 1);
                gl.uniform2f(this.u_text_res, this.glCanvas ? this.glCanvas.width : this.canvasWidth, this.glCanvas ? this.glCanvas.height : this.canvasHeight);
            }
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, texEntry.tex);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            if (texEntry.premul) gl.uniform1f(this.u_text_premul, 0);
            /* back to the label alpha drawWebGLTextPass set */
            if (alpha >= 0) gl.uniform1f(this.u_text_alpha, defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0);
            return true;
        },
        drawWebGLCellText(cell) {
            if (
                !cell ||
                !cell._webglRendered ||
                !this._lmTextOk()
            ) {
                return;
            }
            if (
                !cell.targetNick &&
                cell.size <= 40
            ) {
                return;
            }
            if (
                cell.isFood ||
                cell.isEjected
            ) {
                return;
            }
            var z = cell._webglZ || 0.5;
            var cellSize = cell.size || 10;
            var viewScale = this.scale || 1;
            /* Match Canvas2D auto-hide: pass cell size (world units), same as Canvas2D's `y` */
            var recursive = false;
            /* own-cell rules as cell.lmLabels: a main copy drawn for a unit's hidden own cell
             * (_lmOwnProxy) is that own cell */
            var ownCell = (cell._lmOwnProxy || cell).isPlayerCell;
            /*
             * Canvas viruses never used normal-cell auto-hide rules.
             */
            if (
                !ownCell &&
                !cell.isVirus
            ) {
                recursive =
                    application.setAutoHideCellInfo(
                        cellSize
                    );
                if (
                    recursive &&
                    defaultmapsettings.autoHideNames &&
                    defaultmapsettings.autoHideMass
                ) {
                    return;
                }
            }
            /* No text to draw at all? */
            if (defaultmapsettings.noNames && !defaultmapsettings.showMass) return;
            /* Check if cell has a skin (for hideTeammatesNames, matching Canvas2D's `node`) */
            var hasSkin = false;
            /* only read together with hideTeammatesNames: skip the per-cell skin lookup otherwise */
            if (defaultmapsettings.hideTeammatesNames && lmSkinsShown()) {
                hasSkin = !!application.getCustomSkin(cell.targetNick, cell.color, cell.skin, false, !!(cell.isPlayerCell || cell.isPlayerCellMulti));
            }
            /* Preserve the Canvas2D sizing formula in world units. Only the
             * texture rasterization size is multiplied by viewScale; layout is
             * deliberately independent of zoom. */
            var namesScale = defaultSettings.namesScale || 1;
            var massScale =
                cell.isVirus
                    ? (
                        defaultSettings.virMassScale ||
                        3
                    )
                    : (
                        defaultSettings.massScale ||
                        1
                    );
            var strokeScale = defaultSettings.strokeScale || 1;
            var baseWorldFontSize = Math.max(cellSize * 0.3, 26);
            var nickWorldFontSize = baseWorldFontSize * namesScale;
            /* Read colors and font from settings (matching Canvas2D path) */
            var nickColor = defaultSettings.namesColor || '#ffffff';
            var massColor = defaultSettings.massColor || '#ffffff';
            var fontFamily = defaultSettings.namesFontFamily || 'Ubuntu';
            var fontWeight = defaultSettings.namesFontWeight || 'bold';
            var nickStrokeColor = defaultSettings.namesStrokeColor || '#000000';
            var massStrokeColor = defaultSettings.massStrokeColor || '#000000';
            var showNick = !cell.isVirus
                && cell.targetNick
                && !defaultmapsettings.noNames
                && !(recursive && defaultmapsettings.autoHideNames)
                && !(ownCell && defaultmapsettings.hideMyName)
                && !(defaultmapsettings.hideTeammatesNames && hasSkin);
            var showMass = defaultmapsettings.showMass
                && cellSize > 40
                && !(recursive && defaultmapsettings.autoHideMass)
                && !(ownCell && defaultmapsettings.hideMyMass)
                && !(defaultmapsettings.hideEnemiesMass && !ownCell && !cell.isVirus);
            if (!showNick && !showMass) return;
            /* Canvas2D geometry (Cell.layoutNick, drawMass, irenderfromagario.drawTxt):
             * - nick box centred on the cell, mass box right below it (centred without a nick);
             * - a label of a font of n whole CSS pixels is a box of n + 2 * ~~(n / 5), its baseline
             *   _lmLabelBase(n) below the box middle.
             * The quads keep 1.4 * the world font size; each is moved so its baseline is where the
             * Canvas2D one is (labels must not move on a frame that changes renderer). */
            var nickWorldH = 0;
            /* the nick font of the Canvas2D label in CSS pixels (Cell.setFontSize) */
            var nickPx = Math.max(6, Math.round(nickWorldFontSize * viewScale));
            if (showNick) {
                /* the nick raster font is made only for a nick that is drawn (#74 PX-TEXT-EXACT-WORK A).
                 * Raster size in ~12.5% steps (power-of-1.125 buckets): the on-screen size comes from
                 * nickWorldH, so this only affects sharpness, and a zoom no longer makes a new texture
                 * for every whole pixel (20->40 px: 7 textures per name instead of 21). */
                /* times the canvas pixel ratio (as drawTxt does): the GL canvas has dpr pixels per CSS pixel */
                var _lmNickRaw = nickWorldFontSize * viewScale * (this.dpr || 1);
                var nickFontSize = Math.max(6, Math.round(Math.pow(1.125, Math.round(Math.log(_lmNickRaw) / Math.log(1.125)))));
                var nickFont = this._lmNickFont(fontWeight, nickFontSize, fontFamily);
                var nickStrokeW = defaultmapsettings.namesStroke
                    ? ~~(nickFontSize * 0.1 * strokeScale) : 0;
                var nickEntry = this.getOrCreateTextTexture(cell.targetNick, nickFont, nickColor, nickStrokeColor, nickStrokeW,
                    cell._lmNickKey || (cell._lmNickKey = { text: null, font: null, fill: null, stroke: null, sw: 0, key: '' }));
                if (nickEntry) {
                    nickWorldH = nickWorldFontSize * 1.4;
                    /* the Canvas2D baseline less the texture's (_lmRasterText) */
                    var nickDy = this._lmLabelBase(nickPx) / viewScale - this._lmLabelBase(nickFontSize) * nickWorldH / Math.ceil(nickFontSize * 1.4);
                    this.drawWebGLTextQuad(nickEntry, cell.x, cell.y, nickDy, nickWorldH, z);
                } else if (!this.gl && this._lmPixi) {
                    /* showNick already passed visibility rules: a missing required
                     * raster/texture is a scene miss, not intentionally hidden text. */
                    this._lmPixiTextMiss = true;
                    return;
                }
            }
            /*
             * Draw ordinary-cell mass with one invariant relationship:
             *
             *     mass height = nickname height * 0.5 * normalizedMassScale
             *
             * Text width is never allowed to reduce text height. Therefore
             * "12.4k" and "85" have the same height on equivalent cells.
             */
            if (showMass) {
                var configuredMassScale =
                    Number(
                        massScale
                    );
                if (
                    !Number.isFinite(
                        configuredMassScale
                    )
                ) {
                    configuredMassScale =
                        3;
                }
                var normalizedMassScale =
                    Math.max(
                        0,
                        configuredMassScale
                    ) /
                    3;
                /*
                 * Derive mass directly from the nickname's world-space size.
                 * Camera zoom is applied later, once, by drawWebGLTextQuad().
                 */
                var massWorldFontSize =
                    cell.isVirus
                        ? (
                            26 *
                            Math.max(
                                0,
                                configuredMassScale
                            )
                        )
                        : (
                            nickWorldFontSize *
                            0.85 *
                            normalizedMassScale
                        );
                /*
                 * Prevent drawWebGLTextQuad() from activating its legacy
                 * texture-height fallback when the configured scale is zero.
                 */
                if (
                    !(massWorldFontSize > 0)
                ) {
                    return;
                }
                var massWorldH =
                    massWorldFontSize *
                    1.4;
                /*
                 * Delta rasterizes mass glyphs at a fixed resolution and then
                 * scales their geometry. Keep one fixed texture font size here
                 * so zoom does not generate different glyph metrics or cache
                 * entries for the same mass value.
                 */
                var massFontSize =
                    100;
                /* the family setting as Cell.draw's Canvas2D mass gets it (Ubuntu when empty:
                 * lmLabelFamily, applied below) */
                var massFontFamily =
                    defaultSettings.massFontFamily;
                var massFontWeight =
                    defaultSettings.massFontWeight ||
                    fontWeight;
                /* made again only when the weight or family setting changed */
                if (this._lmMassFontW !== massFontWeight || this._lmMassFontF !== massFontFamily || !this._lmMassFont) {
                    this._lmMassFontW = massFontWeight;
                    this._lmMassFontF = massFontFamily;
                    this._lmMassFont = massFontWeight + ' ' + massFontSize + 'px ' + lmLabelFamily(massFontFamily);
                }
                var massFont = this._lmMassFont;
                var massStrokeW =
                    defaultmapsettings.massStroke
                        ? Math.max(
                            1,
                            Math.round(
                                10 *
                                strokeScale
                            )
                        )
                        : 0;
                var massVal;
                if (
                    cell.isVirus
                ) {
                    /*
                     * IMPORTANT:
                     *
                     * Do NOT use cell.mass here.
                     *
                     * The legacy setMass() may already have converted cell.mass
                     * from raw virus mass into the Virus Shots counter.
                     *
                     * Reusing cell.mass and applying the formula again causes:
                     *
                     *     normal virus:
                     *         raw mass 100
                     *         -> shots 7
                     *         -> shots AGAIN = 13   WRONG
                     *
                     * Always reconstruct the RAW virus mass from its size first,
                     * exactly as the original Virus Shots implementation did.
                     */
                    var rawVirusMass =
                        ~~(
                            cellSize *
                            cellSize /
                            100
                        );
                    massVal =
                        rawVirusMass;
                    /*
                     * Original Legend Mod Virus Shots formula.
                     *
                     * Only convert viruses below 200 raw mass,
                     * exactly like the original implementation.
                     */
                    if (
                        defaultmapsettings.virMassShots &&
                        rawVirusMass <
                        200
                    ) {
                        massVal =
                            ~~((
                                    200 -
                                    rawVirusMass
                                ) /
                                14
                            );
                    }
                }
                else {
                    /*
                     * Ordinary cells: from the current size. cell.mass is only refreshed by
                     * setMass() in the Canvas text pass (skipped for WebGL cells unless chat on
                     * cells is on), so it froze at the first value.
                     */
                    massVal =
                        ~~(
                            cellSize *
                            cellSize /
                            100
                        );
                }
                var massStr;
                if (
                    defaultmapsettings.shortMass &&
                    massVal >= 1000
                ) {
                    massStr =
                        (
                            Math.round(
                                massVal /
                                100
                            ) /
                            10
                        ) +
                        'k';
                } else {
                    massStr =
                        '' +
                        massVal;
                }
                /* HUD helpers: Mass format auto and relative enemy mass (same text as the Canvas path) */
                if (!cell.isVirus && (defaultmapsettings.massFormat === 3 || defaultmapsettings.hudRelativeMass) && window.LMHudHelpers) {
                    massStr = window.LMHudHelpers.massText(massVal, cell);
                }
                /* one texture per cell, redrawn when the text changes (_lmMassTexture) */
                var massEntry =
                    this._lmMassTexture(
                        cell,
                        massStr,
                        massFont,
                        massColor,
                        massStrokeColor,
                        massStrokeW
                    );
                if (massEntry) {
                    /*
                     * Stack mass below nickname without any circle-chord fit.
                     * Width affects horizontal extent only, never height.
                     * Its baseline where the Canvas2D one is (drawMass): the mass font in CSS
                     * pixels as Cell.setFontSize makes it, its box right below the nick box.
                     */
                    var massPx = cell.isVirus
                        ? Math.max(4, Math.round(26 * viewScale * configuredMassScale))
                        : Math.max(1, Math.round(nickPx * 0.85 * normalizedMassScale));
                    var massOffsetY =
                        (nickWorldH > 0
                            ? (nickPx + 2 * ~~(nickPx * 0.2) + massPx + 2 * ~~(massPx * 0.2)) * 0.5 / viewScale
                            : 0) +
                        this._lmLabelBase(massPx) / viewScale -
                        this._lmLabelBase(massFontSize) * massWorldH / Math.ceil(massFontSize * 1.4);
                    this.drawWebGLTextQuad(
                        massEntry,
                        cell.x,
                        cell.y,
                        massOffsetY,
                        massWorldH,
                        z
                    );
                }
            }
        },
        /*
         * ================================================================
         * DELTA-STYLE RAW WEBGL JELLY RENDERER
         * ================================================================
         *
         * CPU physics stays authoritative.
         *
         *      updateNumPoints()
         *      updateQuadtree()
         *      movePoints()
         *             |
         *             v
         *        cell.points[]
         *             |
         *             v
         *        dynamic VBO
         *             |
         *             v
         *      gl.TRIANGLE_FAN
         *
         * No Canvas geometry is used when this batch succeeds.
         */
    });
    window._lmCore_render_webgl_text = true;
})();
