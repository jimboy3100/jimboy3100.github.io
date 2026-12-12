// @ts-check
/* render-pixi-gl.js — the raw WebGL2 calls of the renderer, on the PixiJS renderer's own context
 * only (renderer.gl: _lmSkinGl / _lmTextGl, a draw callback's r.gl; rawGl / resetState: _lmPixiRawReset): skin arrays
 * and put program, label atlas copies, program link and cache, depth function, instance pointers,
 * the GPU timer queries of clientProfiler.gpu's scopes (115 P22).
 * No other file of LMexpress/engine calls gl.* (boundaries.js raw-gl; render README). */
(function () {
    /* drawRender is made by the render files before it (render-el-map.js) */
    var drawRender = window.drawRender as DrawRender;

    window._lmMergeDescriptors(drawRender, {
        /* ---- the context: the PixiJS renderer's (its state cache is reset before PixiJS draws
         * again: rawGl). peek: a caller that only asks (queries, no binding or upload): no reset ---- */
        /* the context the skin texture arrays live in */
        _lmSkinGl(peek) {
            var P = this._lmPixi;
            if (!P || !P['skins'] || P.lost) return null;
            if (!peek) P['rawGl'] = true;
            return /** @type {WebGL2RenderingContext} */ ((P.gl) as WebGL2RenderingContext);
        },
        /* the context the label atlas and text textures live in */
        _lmTextGl(peek) {
            var P = this._lmPixi;
            if (!P || !P['text'] || P.lost) return null;
            if (!peek) P['rawGl'] = true;
            return  ((P.gl) as WebGL2RenderingContext);
        },
        /* PixiJS's state cache reset after raw GL calls on its context (rawGl), counted (lmCounters pixiResets) */
        _lmPixiRawReset(P) {
            if (!P || !P.rawGl) return;
            if (P.renderer && typeof P.renderer.resetState === 'function') P.renderer.resetState();
            P.rawGl = false;
            if (window.lmCounters) window.lmCounters.inc('pixiResets');
        },
        /* gl is there and lost */
        _lmRawGlLost(gl) {
            return !!(gl && gl.isContextLost && gl.isContextLost());
        },
        /* MAX_TEXTURE_SIZE of gl (0: not known) */
        _lmRawGlMaxTex(gl) {
            return gl && typeof gl.getParameter === 'function' ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 0;
        },
        /* MAX_ARRAY_TEXTURE_LAYERS of gl (0: not known) */
        _lmRawGlMaxLayers(gl) {
            return Number(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) || 0;
        },
        /* the attributes gl was made with (antialias), or null */
        _lmRawGlAttribs(gl) {
            return gl && typeof gl.getContextAttributes === 'function' ? gl.getContextAttributes() : null;
        },
        /* lets go of a context PixiJS made and never adopted (WEBGL_lose_context) */
        _lmRawGlRelease(gl) {
            var ext = gl.getExtension('WEBGL_lose_context');
            if (ext) ext.loseContext();
        },
        /* the depth function of a pass: LEQUAL (a label or jelly mesh on its own body's depth) or
         * back to the GL default LESS (PixiJS never sets the function itself) */
        _lmRawGlDepth(gl, lequal) {
            gl.depthFunc(lequal ? gl.LEQUAL : gl.LESS);
        },
        /* the instance attributes of a PixiJS run draw (_lmPxRunDraw): each one of prog that is
         * there, from the arena's buffer PixiJS bound, at byte offset off with stride bytes per instance */
        _lmRawGlInstPointers(gl, prog, inst, stride, off) {
            var ad = (prog as LmPixiWorldProgram & { _attributeData: Record<string, { location: number }> })._attributeData;
            for (var i = 0; i < inst.length; i++) {
                var a = inst[i], d = ad[a.name];
                if (d && d.location >= 0) gl.vertexAttribPointer(d.location, a.size, gl.FLOAT, false, stride, off + a.off);
            }
        },
        /*
         * The program cache of the raw context (the skin put program): _lmGlProgram leaves out a
         * useProgram that would set the program the context already has. The cache is forgotten
         * (_lmGlStReset) after an upload that saves and puts back the state itself (_lmRawGlSkinDraw,
         * the label atlas).
         */
        _lmGlSt(gl) {
            var st = this._lmGlStMain;
            if (st && st.gl === gl) return st;
            st = { gl: gl, prog: undefined };
            this._lmGlStMain = st;
            return st;
        },
        /* forget what the cache knows of the context */
        _lmGlStReset(_gl) {
            this._lmGlStMain = null;
        },
        _lmGlProgram(gl, prog) {
            var st = this._lmGlSt(gl);
            if (st.prog === prog) return;
            gl.useProgram(prog);
            st.prog = prog;
        },
        /*
         * The one shader compile + program link of the renderer, for a raw WebGL context
         * (the PixiJS one): the linked program, or null when a shader does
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
        /* why prog did not link on gl (its info log, at most 160 characters), or null: it linked,
         * or the context is lost (_lmPixiLinkWatch: after every linkProgram of PixiJS's context) */
        _lmRawGlLinkFail(gl, prog) {
            if (gl.isContextLost() || gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
            return String(gl.getProgramInfoLog(prog) || '').slice(0, 160);
        },
        /* #201: a program link that does not wait: the shaders compiled and the program linked here,
         * the status asked only later (_lmRawGlLinkPoll, once per frame), so the driver does the work
         * off the main thread (KHR_parallel_shader_compile, enabled here when the context has it).
         * The link is the context's own, not _lmPixiLinkWatch's (that one asks the status at once,
         * and a failure of an experimental program must not hand the renderer over). null: the
         * context is lost; nothing is left behind then */
        _lmRawGlLinkStart(gl, vsSource, fsSource) {
            var par = !!gl.getExtension('KHR_parallel_shader_compile');
            var vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER), prog = gl.createProgram();
            if (!vs || !fs || !prog) {
                try { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); if (prog) gl.deleteProgram(prog); } catch (e) { }
                return null;
            }
            gl.shaderSource(vs, vsSource);
            gl.compileShader(vs);
            gl.shaderSource(fs, fsSource);
            gl.compileShader(fs);
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            (Object.getPrototypeOf(gl) as WebGL2RenderingContext).linkProgram.call(gl, prog);
            return { prog: prog, vs: vs, fs: fs, par: par };
        },
        /* where the link of job is: 0 still linking (asked without waiting; without the extension a
         * link is not asked before wait is set, and then the question waits for it), 1 linked (the
         * shaders are let go, job.prog stays), -1 failed (all of job deleted, the log warned) */
        _lmRawGlLinkPoll(gl, job, wait) {
            if (!job.vs || !job.fs) return job.prog ? 1 : -1;
            if (job.par ? !gl.getProgramParameter(job.prog, 0x91B1 /* COMPLETION_STATUS_KHR */) : !wait) return 0;
            var ok = !gl.isContextLost() && !!gl.getProgramParameter(job.prog, gl.LINK_STATUS);
            if (!ok) console.warn('[LegendMod WebGL] experimental program link failed: ' + String(gl.getProgramInfoLog(job.prog) || gl.getShaderInfoLog(job.fs) || gl.getShaderInfoLog(job.vs) || '').slice(0, 160));
            try {
                if (ok) { gl.detachShader(job.prog, job.vs); gl.detachShader(job.prog, job.fs); }
                gl.deleteShader(job.vs);
                gl.deleteShader(job.fs);
                if (!ok) gl.deleteProgram(job.prog);
            } catch (e) { }
            job.vs = job.fs = null;
            return ok ? 1 : -1;
        },
        /* a link job let go before it was adopted (its program and shaders deleted) */
        _lmRawGlLinkFree(gl, job) {
            try {
                if (job.vs) gl.deleteShader(job.vs);
                if (job.fs) gl.deleteShader(job.fs);
                gl.deleteProgram(job.prog);
            } catch (e) { }
            job.vs = job.fs = null;
        },
        /* #201: PixiJS takes prog, linked by _lmRawGlLinkStart from the same sources, as the program of
         * a GlProgram, instead of compiling and linking them again (its program build does that at
         * once and waits for it): make runs that build (renderer.shader._getProgramData) while
         * createProgram hands it prog and the source, compile, attach and link calls do nothing; it
         * reads the attributes, uniforms and blocks of prog itself. The context's methods come back
         * after, also when make throws. False: prog was not taken (PixiJS had the program already)
         * and is deleted */
        _lmRawGlAdoptProgram(gl, prog, make) {
            var g = gl as unknown as Record<string, unknown>, names = ['createProgram', 'shaderSource', 'compileShader', 'attachShader', 'linkProgram'];
            var had: boolean[] = [], saved: unknown[] = [], taken = false, i;
            for (i = 0; i < names.length; i++) {
                had[i] = Object.prototype.hasOwnProperty.call(g, names[i]!);
                saved[i] = g[names[i]!];
            }
            var none = function () { };
            g['createProgram'] = function () { taken = true; return prog; };
            for (i = 1; i < names.length; i++) g[names[i]!] = none;
            try {
                make();
            } finally {
                for (i = 0; i < names.length; i++) {
                    if (had[i]) g[names[i]!] = saved[i];
                    else delete g[names[i]!];
                }
            }
            if (!taken) { try { gl.deleteProgram(prog); } catch (e) { } }
            return taken;
        },
        /* ---- #196 (experimental): the angled arena view. The presented frame copied into one texture
         * of the canvas size and drawn again as a plane seen at an angle: one homography of the clip
         * coordinates (x, y of the flat frame to m x / (1 + p y), mc y / (1 + p y)), with perspective
         * correct texture coordinates. No other pass, buffer or listener ---- */
        /* its program (a link job: _lmRawGlLinkStart) and vertex array, made once per context */
        _lmRawGlTiltMake(gl, gen) {
            var vs = '#version 300 es\nuniform vec3 u_k;\nout vec2 v_uv;\nvoid main() {\n' +
                '    vec2 s = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;\n' +
                '    v_uv = s * 0.5 + 0.5;\n' +
                '    gl_Position = vec4(u_k.x * s.x, u_k.y * s.y, 0.0, 1.0 + u_k.z * s.y);\n}';
            var fs = '#version 300 es\nprecision mediump float;\nuniform sampler2D u_src;\nin vec2 v_uv;\nout vec4 o;\n' +
                'void main() { o = texture(u_src, v_uv); }';
            var job = this._lmRawGlLinkStart(gl, vs, fs), vao = job ? gl.createVertexArray() : null;
            if (!job || !vao) {
                if (job) this._lmRawGlLinkFree(gl, job);
                return null;
            }
            var a = this._lmRawGlAttribs(gl);
            return { gen: gen, job: job, prog: null, vao: vao, tex: null, w: 0, h: 0, uK: null, rgb: !!(a && a.alpha === false) };
        },
        /* 0 the program still links, 1 ready, -1 it failed (once per frame while the view is asked) */
        _lmRawGlTiltReady(gl, T) {
            var job = T.job;
            if (!job) return T.prog ? 1 : -1;
            var r = this._lmRawGlLinkPoll(gl, job, true);
            if (r <= 0) {
                if (r < 0) T.job = null;
                return r;
            }
            T.job = null;
            T.prog = job.prog;
            T.uK = gl.getUniformLocation(job.prog, 'u_k');
            return 1;
        },
        /* the frame PixiJS just presented on gl's canvas, drawn again tilted (k: m, mc, p). The
         * frame's GL state comes back after (PixiJS's state cache is reset anyway: P.rawGl). False:
         * nothing drawn (the frame stays flat): the copy texture could not be made, or its storage
         * of a new size could not be allocated. That is asked once per new size (getError after
         * texImage2D, the errors before it taken first, at most 8), never per frame: a failure of
         * the copy or the draw itself is not seen (WebGL does not throw for it) */
        _lmRawGlTilt(gl, T, k) {
            var w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
            var unit = gl.getParameter(gl.ACTIVE_TEXTURE), prog = gl.getParameter(gl.CURRENT_PROGRAM), vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
            var rfb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), dfb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), tex0;
            /* the capabilities turned off for the draw and on again after: one list made once; on: bit i
             * set when caps[i] was on (no list made per frame) */
            var caps = this._lmTiltCaps || (this._lmTiltCaps = [gl.BLEND, gl.DEPTH_TEST, gl.SCISSOR_TEST, gl.CULL_FACE, gl.STENCIL_TEST]), on = 0, i;
            try {
                gl.activeTexture(gl.TEXTURE0);
                tex0 = gl.getParameter(gl.TEXTURE_BINDING_2D);
                if (!T.tex) T.tex = gl.createTexture();
                if (!T.tex || !(w > 0 && h > 0)) return false;
                gl.bindTexture(gl.TEXTURE_2D, T.tex);
                if (T.w !== w || T.h !== h) {
                    T.w = T.h = 0;
                    for (i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++) { }
                    /* (the copy keeps the colour components of the drawing buffer: RGB without alpha) */
                    gl.texImage2D(gl.TEXTURE_2D, 0, T.rgb ? gl.RGB8 : gl.RGBA8, w, h, 0, T.rgb ? gl.RGB : gl.RGBA, gl.UNSIGNED_BYTE, null);
                    if (gl.getError() !== gl.NO_ERROR) return false;
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    T.w = w;
                    T.h = h;
                }
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
                for (i = 0; i < caps.length; i++) {
                    if (gl.isEnabled(caps[i]!)) { on |= 1 << i; gl.disable(caps[i]!); }
                }
                gl.viewport(0, 0, w, h);
                gl.useProgram(T.prog);
                gl.uniform3f(T.uK, k[0], k[1], k[2]);
                gl.bindVertexArray(T.vao);
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                return true;
            } finally {
                gl.bindVertexArray(vao);
                gl.useProgram(prog);
                gl.bindTexture(gl.TEXTURE_2D, tex0 || null);
                gl.activeTexture(unit);
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rfb);
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dfb);
                for (i = 0; i < caps.length; i++) if (on & (1 << i)) gl.enable(caps[i]!);
                this._lmGlStReset(gl);
            }
        },
        /* the copy texture let go (the view turned off); all: the program and vertex array too */
        _lmRawGlTiltFree(gl, T, all) {
            try {
                if (T.tex && !this._lmRawGlLost(gl)) gl.deleteTexture(T.tex);
                if (all && !this._lmRawGlLost(gl)) {
                    if (T.job) this._lmRawGlLinkFree(gl, T.job);
                    if (T.prog) gl.deleteProgram(T.prog);
                    if (T.vao) gl.deleteVertexArray(T.vao);
                }
            } catch (e) { }
            T.tex = null;
            T.w = T.h = 0;
            if (all) { T.job = null; T.prog = null; T.vao = null; }
        },
        /* ---- texture arrays (skin layers, label atlas banks): made by PixiJS (_lmPixiTexArray),
         * their sampling set here ---- */
        /* linear, clamped sampling of the texture array tex (left bound; unit1: on texture unit 1,
         * which the label atlas copies use); mips: tex has its mip levels (the skin arrays, #141
         * item 5), sampled trilinear (LINEAR_MIPMAP_LINEAR) */
        _lmRawGlArrayInit(gl, tex, unit1, mips) {
            if (unit1) gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        },
        /* no texture array bound */
        _lmRawGlArrayUnbind(gl) {
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        },
        /* src (size x size) into layer z of the texture array dst, uploaded from src itself */
        _lmRawGlLayerPut(gl, dst, z, size, src) {
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, dst);
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, z, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, src);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        },
        /*
         * The mip levels 1 .. levels - 1 of layer z of the skin array arr (#141 item 5), each from
         * the level above it by one linear blit of half the size (the 2 x 2 average generateMipmap
         * makes, for this layer only: generateMipmap would redo every layer of the array). Called
         * after each write of level 0 (a skin, a GIF frame's layer, a video frame), so the levels
         * never show an older picture. Blits use no program, blending or depth; only the scissor
         * test applies, and it is off meanwhile. Both framebuffer bindings and the scissor test
         * come back, also when a call throws. Whether the levels of arr can be blitted is asked
         * once per array (the question waits for the GPU): false when they cannot, and the caller
         * turns the array's mip levels off (_lmRawGlArrayNoMips), as for a layer the skin put
         * cannot draw into.
         */
        _lmRawGlLayerMips(gl, arr, z, size, levels) {
            if (!(levels > 1)) return true;
            if (arr._lmMipOk === false) return false;
            var gen = this._lmGlGen || 0, fbs = this._lmMipFb;
            if (!fbs || fbs.gl !== gl || fbs.gen !== gen) {
                /* the pair of an older generation of this context (a lost one is gone already) */
                if (fbs && fbs.gl === gl && !this._lmRawGlLost(gl)) {
                    try { gl.deleteFramebuffer(fbs.r); gl.deleteFramebuffer(fbs.d); } catch (e) { }
                }
                this._lmMipFb = null;
                var r = gl.createFramebuffer(), d = gl.createFramebuffer();
                if (!r || !d) {
                    try { if (r) gl.deleteFramebuffer(r); if (d) gl.deleteFramebuffer(d); } catch (e) { }
                    return false;
                }
                fbs = this._lmMipFb = { gl: gl, gen: gen, r: r, d: d };
            }
            /* the draw binding as the skin put asks it (kept on the JS side by the browser); no read
             * framebuffer after, as in _lmRawGlAdopt (nothing else in the renderer binds one) */
            var dfb = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
            var sc = gl.isEnabled(gl.SCISSOR_TEST), ok = false;
            try {
                if (sc) gl.disable(gl.SCISSOR_TEST);
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbs.r);
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbs.d);
                for (var l = 1, s = size; l < levels; l++) {
                    var n = Math.max(1, s >> 1);
                    gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, l - 1, z);
                    gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, l, z);
                    if (arr._lmMipOk === undefined) {
                        arr._lmMipOk = gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE &&
                            gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
                        if (!arr._lmMipOk) {
                            console.warn('[LegendMod WebGL] skin mip levels cannot be made; skins are sampled without them');
                            return false;
                        }
                    }
                    gl.blitFramebuffer(0, 0, s, s, 0, 0, n, n, gl.COLOR_BUFFER_BIT, gl.LINEAR);
                    s = n;
                }
                ok = true;
            } finally {
                try {
                    gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0);
                    gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0);
                } catch (e) { }
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
                gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dfb);
                if (sc) gl.enable(gl.SCISSOR_TEST);
                /* set here past the state cache: what it knows of this context is forgotten */
                this._lmGlStReset(gl);
            }
            return ok;
        },
        /* #214: the n x n texels at (x, y) of mip level `level` of layer z of the texture array arr
         * (RGBA bytes), null when that level cannot be read (an incomplete framebuffer). One
         * readPixels waits for the GPU: asked once per skin array (_lmSkinVerify), never per frame.
         * No read framebuffer is bound after, as in _lmRawGlLayerMips (nothing else binds one). */
        _lmRawGlLayerTexels(gl, arr, level, z, x, y, n) {
            var fb = gl.createFramebuffer();
            if (!fb) return null;
            var out: Uint8Array | null = null;
            try {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
                gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, level, z);
                if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
                    var px = new Uint8Array(n * n * 4);
                    gl.readPixels(x, y, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
                    out = px;
                }
            } finally {
                try { gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0); } catch (e) { }
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
                try { gl.deleteFramebuffer(fb); } catch (e) { }
            }
            return out;
        },
        /* the skin array tex sampled from its base level only (linear, as before mip levels):
         * its mip levels cannot be made (_lmRawGlLayerMips) */
        _lmRawGlArrayNoMips(gl, tex) {
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 0);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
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
        /* The GPU skin put (_lmSkinGpuPut): src (a GPU canvas, size x size) into the scratch texture
         * as stored (premultiplied), then one draw of the put program g turns it into colours in layer
         * z of the texture array arr. False when the layer cannot be drawn into. The frame's GL state
         * comes back, also when a call throws (it throws as texImage2D does: tainted canvas). */
        _lmRawGlSkinDraw(gl, g, src, arr, z, size) {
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
                    gl.framebufferTextureLayer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, arr, 0, z);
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
        /* ---- the label atlas (render-pixi-label-atlas.js): fences, GPU copies into its banks ---- */
        /* a fence signalled once the GPU has done what was asked so far (null without fences) */
        _lmRawGlFence(gl) {
            return typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
        },
        /* the fence is signalled (asking does not wait for the GPU) */
        _lmRawGlSyncDone(gl, sync) {
            return gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED;
        },
        _lmRawGlSyncFree(gl, sync) {
            gl.deleteSync(sync);
        },
        /* the GPU ran out of memory: the errors gl has collected (up to 4) include OUT_OF_MEMORY.
         * Nothing else in the client asks getError */
        _lmRawGlOom(gl) {
            var oom = false;
            for (var k = 0, err; k < 4 && (err = gl.getError()) !== gl.NO_ERROR; k++) {
                if (err === gl.OUT_OF_MEMORY) oom = true;
            }
            return oom;
        },
        /* texture unit 0 active again after a copy on unit 1, and the program cache forgotten */
        _lmRawGlUnit0(gl) {
            try { gl.activeTexture(gl.TEXTURE0); } catch (e) { }
            if (typeof this._lmGlStReset === 'function') this._lmGlStReset(gl);
        },
        /* the label's own texture e.tex (e.w x e.h) copied on the GPU into slot of bank (_lmTextAdopt).
         * False when a step failed (the slot is the caller's to give back). The read framebuffer is
         * unbound and unit 0 active after, while the context lives */
        _lmRawGlAdopt(gl, a, e, slot, bank) {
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
                ok = false;
            } finally {
                if (gl && a.gl === gl && !(gl.isContextLost && gl.isContextLost())) {
                    try { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0); } catch (e2) { }
                    try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); } catch (e2) { }
                    try { gl.activeTexture(gl.TEXTURE0); } catch (e2) { }
                    if (typeof this._lmGlStReset === 'function') this._lmGlStReset(gl);
                }
            }
            return ok;
        },
        /*
         * The text on _textCanvas (w x h) into slot of bank (null: missing, a failure) of atlas a: the
         * canvas goes into a scratch 2D texture (a.upTex, the upload each label texture had before
         * the atlas, done on the GPU) and the GPU copies it into the slot (_lmTextAtlasPut).
         * texSubImage3D straight from the canvas has no GPU path in the browser: it read the canvas
         * back and waited for the GPU to finish the frames before, 6 to 70 ms per label on an Intel
         * UHD (developers/tests/bench.js), against 0.2 ms here. False on a failure: the scratch pair
         * is deleted (the next upload makes both).
         */
        _lmRawGlAtlasPut(gl, a, bank, slot, w, h) {
            var preSet = false, prevPre = false;
            try {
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
                /* (no read framebuffer after, as in _lmRawGlAdopt) */
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, a.upFb);
                gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a.upTex, 0);
                gl.bindTexture(gl.TEXTURE_2D_ARRAY, bank.tex);
                gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, slot.x, slot.y, slot.page - bank.start, 0, 0, w, h);
                if (gl.isContextLost && gl.isContextLost()) throw new Error('atlas put context lost');
                return true;
            } catch (err) {
                if (gl && a.gl === gl && !(gl.isContextLost && gl.isContextLost())) {
                    try { if (a.upTex && typeof gl.deleteTexture === 'function') gl.deleteTexture(a.upTex); } catch (e) { }
                    try { if (a.upFb && typeof gl.deleteFramebuffer === 'function') gl.deleteFramebuffer(a.upFb); } catch (e) { }
                }
                a.upTex = a.upFb = null;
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
        /* The staged labels of atlas a (_lmTextStageFlush): the part of the stage st in use goes up
         * once (a sub-rectangle texSubImage2D into a scratch texture of the stage's size) and each
         * label of list whose slot was not given back is copied into its slot on the GPU, in order.
         * Throws on a failure, after deleting the stage's scratch pair; the bindings come back while
         * the context lives */
        _lmRawGlStageCopy(gl, a, st, list) {
            var preSet = false, prevPre = false;
            try {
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
                /* (no read framebuffer after, as in _lmRawGlAdopt) */
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, st.w, st.y + st.rowH, gl.RGBA, gl.UNSIGNED_BYTE, st.canvas);
                if (preSet) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, prevPre); preSet = false; }
                gl.bindTexture(gl.TEXTURE_2D, null);
                // This synchronous copy loop owns unit 1 until finally.
                // Keep source/destination order; only repeated binds are removed.
                var boundBank: WebGLTexture | null = null;
                for (var i = 0; i < list.length; i++) {
                    var p = list[i], sl = p.slot;
                    if (sl.freed) continue;
                    var bank = this._lmTextAtlasBankOf(a, sl.page);
                    if (!bank) throw new Error('text atlas bank missing');
                    if (boundBank !== bank.tex) {
                        gl.bindTexture(gl.TEXTURE_2D_ARRAY, bank.tex);
                        boundBank = bank.tex;
                    }
                    gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, sl.x, sl.y, sl.page - bank.start, p.x, p.y, p.w, p.h);
                }
            } catch (err) {
                if (gl && a.gl === gl && !(gl.isContextLost && gl.isContextLost())) {
                    try { if (st.tex && typeof gl.deleteTexture === 'function') gl.deleteTexture(st.tex); } catch (e) { }
                    try { if (st.fb && typeof gl.deleteFramebuffer === 'function') gl.deleteFramebuffer(st.fb); } catch (e) { }
                }
                throw err;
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
        /* the scratch textures and framebuffers of an emptied atlas (_lmTextIdle; its banks are
         * PixiJS sources, destroyed by _lmTextAtlasDrop) */
        _lmRawGlAtlasFree(gl, atl) {
            if (atl.upTex) gl.deleteTexture(atl.upTex);
            if (atl.upFb) gl.deleteFramebuffer(atl.upFb);
            if (atl.stage && atl.stage.tex) gl.deleteTexture(atl.stage.tex);
            if (atl.stage && atl.stage.fb) gl.deleteFramebuffer(atl.stage.fb);
        },
        /* A label's own texture (_lmPixiTextOwnPut): tex (null: make() gives a new one, from a PixiJS
         * texture source) gets the w x h text, copied on the GPU from the atlas stage (stage: at[2],
         * at[3] on its framebuffer) or uploaded from _textCanvas. The unit, its 2D binding, the read
         * framebuffer and the premultiply flag come back; every restore is tried and one that throws
         * fails the upload (#74 B4): the GL state the frame goes on with is not known then. The
         * texture written, or null */
        _lmRawGlOwnPut(gl, tex, make, stage, at, w, h) {
            var fresh = !tex;
            var pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
            var unit = gl.getParameter(gl.ACTIVE_TEXTURE);
            var fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
            var binding: WebGLTexture | null = null, changedUnit = false, written = false, restored = true;
            try {
                gl.activeTexture(gl.TEXTURE0);
                changedUnit = true;
                binding = gl.getParameter(gl.TEXTURE_BINDING_2D);
                if (fresh) {
                    tex = make() || null;
                    if (!tex) throw new Error('own text allocation failed');
                }
                gl.bindTexture(gl.TEXTURE_2D, tex);
                if (fresh) {
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                }
                if (stage) {
                    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage.fb);
                    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, at![2], at![3], w, h);
                } else {
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!this._lmUpPremul);
                    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this._textCanvas);
                }
                if (gl.isContextLost && gl.isContextLost()) throw new Error('own text context lost');
                written = true;
            } catch (err) {
                written = false;
            } finally {
                try { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); } catch (e2) { restored = false; }
                try { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); } catch (e2) { restored = false; }
                if (changedUnit) { try { gl.bindTexture(gl.TEXTURE_2D, binding); } catch (e2) { restored = false; } }
                try { gl.activeTexture(unit); } catch (e2) { restored = false; }
            }
            return written && restored ? tex : null;
        },
        /* ---- 115 P22: GPU timer queries (EXT_disjoint_timer_query_webgl2), only while
         * clientProfiler.gpu captures (_lmTimerBegin). No binding PixiJS caches changes (no rawGl);
         * nothing waits for the GPU ---- */
        _lmRawGlTimerExt(gl) {
            /* getExtension of a name lib.dom does not list is any: the extension's two constants (LmTimerQueryExt) */
            try { var e: LmTimerQueryExt | null = gl.getExtension('EXT_disjoint_timer_query_webgl2'); return e || null; } catch (err) { return null; }
        },
        _lmRawGlQueryBusy(gl, ext) {
            return gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY) !== null;
        },
        _lmRawGlQueryNew(gl) {
            return gl.createQuery();
        },
        _lmRawGlQueryBegin(gl, ext, q) {
            gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
        },
        _lmRawGlQueryEnd(gl, ext) {
            gl.endQuery(ext.TIME_ELAPSED_EXT);
        },
        _lmRawGlDisjoint(gl, ext) {
            return !!gl.getParameter(ext.GPU_DISJOINT_EXT);
        },
        _lmRawGlQueryResult(gl, q) {
            return gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) ? Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) : -1;
        },
        _lmRawGlQueryFree(gl, q) {
            gl.deleteQuery(q);
        },
        /* ---- 115 P22: the GPU scopes of the present (grid render texture: render-pixi-world.js; ghost
         * mask: render-pixi-fx.js; main stage: render-pixi-init.js), clientProfiler.gpu's (profiler.js).
         * A call site: `cp && (cp.gpuOn || P.timerQ) ? this._lmTimerBegin(P, label) : -1` before its
         * render(s), `if (i >= 0) this._lmTimerEnd(P, i)` after; capture off and no P.timerQ: that read
         * only, no GL call. Never throws into the present (a failure is counted, never a renderer
         * fallback), never ends or nests on another's active query, never waits (no finish, readPixels
         * or getError). P.timerQ is made at P's first scope of a capture (LmGpuTimerState); own: the
         * slots its queries hold. A P let go (_lmPixiDrop) leaves its queries to its context ---- */
        _lmTimerBegin(P, label) {
            var cp = window.clientProfiler;
            if (!cp) return -1;
            var g = cp.gpu, T = P.timerQ;
            try {
                /* the capture sealed: P's queries let go */
                if (!cp.gpuOn) { if (T) this._lmTimerDispose(P); return -1; }
                var k = this._lmPixiBackendOf(P);
                if (k !== 'webgl') { g.unavailable(k); return -1; }
                var gl = P.gl;
                /* lost: the queries are the dead context's (forgotten, not deleted) */
                if (!gl || P.lost || this._lmRawGlLost(gl)) { if (T) { this._lmTimerForget(T, g, 'lost'); P.timerQ = null; } return -1; }
                var gen = this._lmGlGen || 0;
                if (!T || T.gen !== gen) {
                    /* a restored context: the old queries forgotten, their results stale; the extension asked once per generation */
                    if (T) this._lmTimerForget(T, g, 'stale');
                    T = P.timerQ = { gen: gen, ext: this._lmRawGlTimerExt(gl), q: [null, null, null, null, null, null, null, null], own: 0, open: -1, polledF: -1, sn: [0, 0, 0, 0, 0, 0, 0, 0] };
                    if (!T.ext) g.unavailable('no-extension');
                }
                var ext = T.ext;
                if (!ext) return -1;
                if (T.polledF !== (P.frameN || 0)) this._lmTimerPoll(P, T, gl, ext, g);
                /* an own scope left open (a throw between begin and end) */
                if (T.open >= 0) { var o = T.open; T.open = -1; T.own &= ~(1 << o); g.drop(o, 'endFail', T.sn[o]); this._lmRawGlQueryEnd(gl, ext); }
                if (cp.gpuOn !== 1) return -1;
                if (this._lmRawGlQueryBusy(gl, ext)) { g.fail('foreignActive'); return -1; }
                var i = g.issue(label, gen);
                if (i < 0) return -1;
                /* the issue this query is for (#225 PROF-04): its end, result and drops name it */
                var id = T.sn[i] = g.issueId(i);
                var q = T.q[i] || (T.q[i] = this._lmRawGlQueryNew(gl));
                if (!q) { g.drop(i, 'allocFail', id); return -1; }
                try { this._lmRawGlQueryBegin(gl, ext, q); } catch (e) { g.drop(i, 'beginFail', id); return -1; }
                T.open = i;
                T.own |= 1 << i;
                return i;
            } catch (e) { return -1; }
        },
        _lmTimerEnd(P, i) {
            var T = P.timerQ, cp = window.clientProfiler, gl = P.gl;
            if (i < 0 || !T || T.open !== i || !cp || !gl || !T.ext) return;
            T.open = -1;
            try { this._lmRawGlQueryEnd(gl, T.ext); cp.gpu.ended(i, T.sn[i]); } catch (e) { T.own &= ~(1 << i); cp.gpu.drop(i, 'endFail', T.sn[i]); }
        },
        /* the ended queries' results, once per frame (the first scope): the disjoint flag read once
         * (set: every ended one dropped); a result not available yet stays for the next poll (the
         * owner times a slot out after 1 s) */
        _lmTimerPoll(P, T, gl, ext, g) {
            T.polledF = P.frameN || 0;
            /* slots the owner freed (timeout, sealed, a new capture) or issued again are no longer P's */
            for (var f = 0; f < T.q.length; f++) if ((T.own & (1 << f)) && (!g.slot(f) || g.issueId(f) !== T.sn[f])) T.own &= ~(1 << f);
            if (!T.own) return;
            try {
                var disjoint = this._lmRawGlDisjoint(gl, ext);
                for (var i = 0; i < T.q.length; i++) {
                    var q = T.q[i];
                    if (!(T.own & (1 << i)) || g.slot(i) !== 2 || !q) continue;
                    if (disjoint) { T.own &= ~(1 << i); g.drop(i, 'disjoint', T.sn[i]); continue; }
                    var r = this._lmRawGlQueryResult(gl, q);
                    /* not available yet: -1; anything else (also a value that is not a number) goes to the owner */
                    if (r !== -1) { T.own &= ~(1 << i); g.result(i, r, T.gen, T.sn[i]); }
                }
            } catch (e) { this._lmTimerForget(T, g, 'endFail'); }
        },
        /* T's slots dropped (why) and forgotten (their queries stay, reusable or the dead context's) */
        _lmTimerForget(T, g, why) {
            for (var i = 0; i < T.q.length; i++) if (T.own & (1 << i)) g.drop(i, why, T.sn[i]);
            T.own = 0;
        },
        /* P's queries deleted: only those it made, on the live context of their generation */
        _lmTimerDispose(P) {
            var T = P.timerQ, gl = P.gl;
            P.timerQ = null;
            if (!T || !gl) return;
            try {
                if (T.gen !== (this._lmGlGen || 0) || this._lmRawGlLost(gl)) return;
                if (T.open >= 0 && T.ext) this._lmRawGlQueryEnd(gl, T.ext);
                for (var i = 0; i < T.q.length; i++) { var q = T.q[i]; if (q) this._lmRawGlQueryFree(gl, q); }
            } catch (e) { }
        },
    });
    window._lmCore_render_pixi_gl = true;
})();
