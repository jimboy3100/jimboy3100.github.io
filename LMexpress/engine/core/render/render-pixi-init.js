/* render-pixi-init.js — branch pixi-renderer: the PixiJS renderer choice, its lazy load, the one
 * PixiJS canvas, resize, context loss, the 2D bridge of #canvas, and the frame start / present.
 */
(function () {
    var drawRender = window.drawRender = window.legendmod2 = (window.drawRender || {});

    window._lmMergeDescriptors(drawRender, {
        /* Chosen by ?renderer=pixi (remembered in localStorage.lmRenderer; ?renderer=webgl or =canvas
         * forgets it); the default renderer is unchanged. With PixiJS chosen, setCanvas makes no gl /
         * gridGl context: the PixiJS canvas takes the place of glCanvas (base z + 3, pointer-events none,
         * so taps still reach #canvas; it is also this.glCanvas, so the shake, join entrance, sizing and
         * the WebGL-off hiding treat it as the GPU world layer). PixiJS (LMexpress/vendor/pixi-8.23.0.min.js)
         * is loaded by L.load('pixi') on the first frame with WebGL acceleration on; until its async init is
         * done every frame is Canvas2D (GLW.PIXI_LOADING). If it fails (no WebGL2, load error) the default
         * WebGL renderer is set up instead.
         *
         * One stage, in the WebGL order: the background (render-pixi-fx.js), the layers of gridGl (grid and
         * Expanding Land land, helper rings, food, land debris with gridGl's blend; a frame with rings
         * or land on a multisampled canvas: through one render texture, render-pixi-world.js), sectors,
         * borders and virus ranges (map, render-pixi-fx.js), the opponent bubbles (help), ghosts and
         * viewports (under), the bridge (a sprite of
         * #canvas: what is still drawn on it, uploaded only in a frame that drew on it; #canvas itself
         * then has filter opacity(0), which keeps its pointer events), the opponent bands and cells
         * (render-pixi-cells.js), the labels and marks (render-pixi-text.js), what Canvas2D drew over
         * the cells (render-pixi-fx.js). overlayCanvas stays its own DOM layer above for what is still
         * drawn on it. The stage is drawn once per frame, after renderFrame (render(), _lmPixiPresent).
         *
         * PIXI is only read inside methods, never at load time.
         */
        /* the vendored PixiJS bundle (public forever: the version is in the name) */
        _lmPixiUrl: 'https://www.legendmod.ml/LMexpress/vendor/pixi-8.23.0.min.js',
        /* PixiJS chosen for this page: ?renderer=pixi (remembered), ?renderer=<anything else>
         * forgets it, else the remembered choice. Read once per page. */
        _lmPixiWanted() {
            if (this._lmPixiWant !== undefined) return this._lmPixiWant;
            var q = '';
            try {
                q = typeof window.getParameterByName2 === 'function' ? String(window.getParameterByName2('renderer') || '').toLowerCase() : '';
            } catch (e) { }
            var want = q === 'pixi';
            try {
                if (q === 'pixi') localStorage.setItem('lmRenderer', 'pixi');
                else if (q) localStorage.removeItem('lmRenderer');
                want = localStorage.getItem('lmRenderer') === 'pixi';
            } catch (e) { }
            this._lmPixiWant = want;
            return want;
        },
        /* setCanvas with PixiJS chosen: the PixiJS canvas in place of glCanvas (nothing loaded yet) */
        _lmPixiSetCanvas() {
            if (this._lmPixi) return true;
            if (!this.canvas || !this.canvas.parentNode) return false;
            var c = document.createElement('canvas');
            c.id = 'legendmod-pixi';
            c.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;background:transparent;';
            this.canvas.parentNode.appendChild(c);
            this.pixiCanvas = this.glCanvas = c;
            this._lmPixi = { state: 'idle', canvas: c, renderer: null, stage: null, layers: null, parts: [], bridge: null, lost: false, w: 0, h: 0, res: 0, promise: null, err: '' };
            return true;
        },
        /* load PixiJS and make its WebGL2 renderer (async); a failure sets up the default renderer */
        _lmPixiStart() {
            var P = this._lmPixi, self = this;
            if (!P || P.state !== 'idle') return P ? P.promise : null;
            P.state = 'loading';
            var L = window._lmLoader;
            var load = window.PIXI ? Promise.resolve() :
                (L && typeof L.load === 'function' ? L.load('pixi', self._lmPixiUrl) : Promise.reject(new Error('no script loader')));
            P.promise = load.then(function () {
                var X = window.PIXI;
                if (!X || typeof X.autoDetectRenderer !== 'function') throw new Error('PIXI did not define autoDetectRenderer');
                return X.autoDetectRenderer({
                    preference: 'webgl', preferWebGLVersion: 2, canvas: P.canvas,
                    width: Math.max(1, self.canvasWidth || window.innerWidth), height: Math.max(1, self.canvasHeight || window.innerHeight),
                    resolution: self.dpr || 1, autoDensity: false, antialias: defaultmapsettings.glAntialias !== false,
                    backgroundAlpha: 0, premultipliedAlpha: true, preserveDrawingBuffer: false
                });
            }).then(function (R) {
                /* the LM shaders use sampler2DArray: WebGL2 only (no WebGL1, WebGPU or canvas renderer) */
                if (!R || R.name !== 'webgl' || !R.context || R.context.webGLVersion !== 2) {
                    try { if (R) R.destroy(); } catch (e) { }
                    throw new Error('PixiJS gave no WebGL2 renderer');
                }
                P.renderer = R;
                self._lmPixiBuild(P);
                P.state = 'ready';
                P.w = P.h = P.res = 0;
                self._lmPixiResize();
            }).catch(function (e) {
                self._lmPixiFail(e);
            });
            return P.promise;
        },
        /* PixiJS cannot run here: the default renderer (WebGL, else Canvas2D) for the rest of the page */
        _lmPixiFail(e) {
            var P = this._lmPixi;
            if (!P) return;
            P.state = 'failed';
            P.err = String((e && e.message) || e).slice(0, 200);
            console.warn('[LM PixiJS] not available, using the default renderer:', P.err);
            try { if (P.renderer) P.renderer.destroy(); } catch (e2) { }
            if (P.canvas && P.canvas.parentNode) P.canvas.parentNode.removeChild(P.canvas);
            if (this.glCanvas === P.canvas) this.glCanvas = null;
            this.pixiCanvas = null;
            this._lmPixi = null;
            if (this.canvas) this.canvas.style.filter = '';
            try {
                this.initWebGL();
                this.initGridWebGL();
                this.initOverlayCanvas();
                this.resizeCanvas();
            } catch (e3) {
                console.error('[LM PixiJS] default renderer setup failed:', e3);
            }
        },
        /* the stage: layers in today's z order, the #canvas bridge, the meshes of the ported parts */
        _lmPixiBuild(P) {
            var X = window.PIXI, self = this;
            P.stage = new X.Container();
            P.layers = {};
            ['bg', 'grid', 'map', 'rings', 'help', 'food', 'debris', 'under', 'bridge', 'bands', 'cells', 'text', 'over'].forEach(function (k) {
                var c = new X.Container();
                c.label = 'lm-' + k;
                P.stage.addChild(c);
                P.layers[k] = c;
            });
            P.parts = [];
            P.gl = P.renderer.gl;
            P.bridge = this._lmPixiBridge(this.canvas);
            P.layers.bridge.addChild(P.bridge.sprite);
            this._lmPixiInk(P);
            if (typeof this._lmPixiWorldBuild === 'function') this._lmPixiWorldBuild(P);
            if (typeof this._lmPixiCellsBuild === 'function') this._lmPixiCellsBuild(P);
            if (typeof this._lmPixiTextBuild === 'function') this._lmPixiTextBuild(P);
            if (typeof this._lmPixiFxBuild === 'function') this._lmPixiFxBuild(P);
            /* the layers of gridGl through one render texture where gridGl lies (render-pixi-world.js) */
            if (P.land && typeof this._lmPixiGridGroup === 'function') this._lmPixiGridGroup(P);
            /* PixiJS restores its own objects (runners.contextChange); frames are Canvas2D meanwhile */
            /* skin jobs of the lost context are dropped (_lmGlGen, as on gl) */
            P.canvas.addEventListener('webglcontextlost', function () { P.lost = true; self._lmGlLost = true; self._lmGlGen = (self._lmGlGen || 0) + 1; }, false);
            /* the label atlas and text textures of the lost context are gone (as initWebGL on gl) */
            P.canvas.addEventListener('webglcontextrestored', function () {
                P.lost = false;
                self._lmGlGen = (self._lmGlGen || 0) + 1;
                if (P.text) self._lmPixiTextReset();
                if (P.skins) self._lmPixiSkinsReset();
            }, false);
        },
        /* An instance arena: one buffer and one geometry of a kind for the whole frame. The draws of
         * that kind whose number grows with the scene (the runs of the ordered mode, the label batches,
         * the shadows of a run, the ring of one cell) put their instances in it one after the other
         * (_lmPxArenaPut) and each is drawn from its offset (_lmPxRun / _lmPxRunDraw), so the GL
         * buffers and vertex arrays stay one per kind however many draws a frame has. attrs: name ->
         * [byte offset, format] of the instance attributes; quad: [name, buffer] of the unit quad;
         * buf / data: an existing buffer and its array (the bodies: P.cellBuf, filled by _lmCellPack) */
        _lmPxArena(P, name, stride, attrs, quad, buf, data) {
            var As = P.arenas || (P.arenas = {}), A = As[name];
            if (A) return A;
            var X = window.PIXI, own = !buf;
            if (!buf) {
                data = new Float32Array(stride * 256);
                buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            }
            var at = {}, inst = [];
            /* the non-instanced quad first: PixiJS takes the vertex count from it */
            at[quad[0]] = { buffer: quad[1], format: 'float32x2' };
            for (var k in attrs) {
                var f = attrs[k][1], m = /x(\d)$/.exec(f);
                at[k] = { buffer: buf, format: f, stride: stride * 4, offset: attrs[k][0], instance: true };
                inst.push({ name: k, off: attrs[k][0], size: m ? +m[1] : 1 });
            }
            var geom = new X.Geometry({ attributes: at, topology: 'triangle-strip' });
            geom.instanceCount = 0;
            return (As[name] = { stride: stride, data: /** @type {Float32Array} */ (data), buf: buf, geom: geom, inst: inst, n: 0, own: own, dirty: false });
        },
        /* count instances of src from instance from on at the end of the arena: their first index */
        _lmPxArenaPut(A, src, from, count) {
            var st = A.stride, need = (A.n + count) * st;
            if (need > A.data.length) {
                var g = new Float32Array(Math.max(need, A.data.length * 2));
                g.set(A.data.subarray(0, A.n * st));
                A.data = g;
            }
            A.data.set(src.subarray(from * st, (from + count) * st), A.n * st);
            var base = A.n;
            A.n += count;
            A.dirty = true;
            return base;
        },
        /* a draw from an arena (pooled by its caller): shader and state as a Mesh would have them
         * (the blend of the batch: normal-npm); base / n: its instances, set per frame */
        _lmPxRun(A, shader, state) {
            var self = this, X = window.PIXI;
            var D = { A: A, shader: shader, state: state, base: 0, n: 0, rc: /** @type {any} */ (null) };
            state.blendMode = 'normal-npm';
            D.rc = new X.RenderContainer({ render: function (r) { self._lmPxRunDraw(r, D); } });
            D.rc.label = 'lm-run';
            return D;
        },
        /* as PixiJS's encoder draws a Mesh, with the instance attributes pointed at the run's offset
         * in the arena's buffer (the vertex array of the arena's geometry is only drawn from here) */
        _lmPxRunDraw(r, D) {
            var A = D.A;
            if (!(D.n > 0)) return;
            /* an indexed geometry (the jelly meshes): its index range base .. base + n */
            if (A.indexed) {
                r.shader.bind(D.shader, false);
                r.geometry.bind(A.geom, D.shader.glProgram);
                r.state.set(D.state);
                r.geometry.draw('triangle-list', D.n, D.base);
                return;
            }
            /* the arena's instances of this frame go up once, at its first draw */
            if (A.dirty && A.own) {
                if (A.buf.data !== A.data) A.buf.data = A.data;
                else A.buf.update(A.n * A.stride * 4);
            }
            A.dirty = false;
            r.shader.bind(D.shader, false);
            var prog = D.shader.glProgram;
            r.geometry.bind(A.geom, prog);
            r.state.set(D.state);
            var gl = r.gl, ad = prog._attributeData, st = A.stride * 4, o = D.base * st;
            r.buffer.bind(A.buf);
            for (var i = 0; i < A.inst.length; i++) {
                var a = A.inst[i], d = ad[a.name];
                if (d && d.location >= 0) gl.vertexAttribPointer(d.location, a.size, gl.FLOAT, false, st, o + a.off);
            }
            r.geometry.draw('triangle-strip', 4, 0, D.n);
        },
        /* a 2D canvas shown in the stage: a sprite of a CanvasSource at the canvas's pixel size
         * (resolution 1, so the source never resizes the canvas), drawn at CSS size */
        _lmPixiBridge(canvas) {
            var X = window.PIXI;
            var src = new X.CanvasSource({ resource: canvas, width: canvas.width, height: canvas.height, resolution: 1, autoGarbageCollect: false });
            var tex = new X.Texture({ source: src });
            return { canvas: canvas, src: src, tex: tex, sprite: new X.Sprite(tex), w: canvas.width, h: canvas.height };
        },
        /* The 2D draw calls on #canvas are counted (P.ink: this frame, P.inkN: all): renderFrame
         * clears it at the start of every frame, so in a frame without one it is empty and the
         * bridge is neither uploaded nor drawn. While P.inkClip is set (renderFrame: a cell whose
         * centre is off screen) a drawImage wholly outside the canvas is not counted (P.inkOff). */
        _lmPixiInk(P) {
            var ctx = this.canvas && this.canvas.getContext('2d'), self = this;
            if (!ctx || ctx._lmPxInk) return;
            ctx._lmPxInk = true;
            ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage', 'putImageData'].forEach(function (k) {
                var f = ctx[k];
                if (typeof f !== 'function') return;
                ctx[k] = k === 'drawImage' ? function () {
                    if (P.inkClip && self._lmPixiInkOut(ctx, arguments)) P.inkOff = (P.inkOff || 0) + 1;
                    else P.ink = (P.ink || 0) + 1;
                    return f.apply(ctx, arguments);
                } : function () {
                    P.ink = (P.ink || 0) + 1;
                    return f.apply(ctx, arguments);
                };
            });
        },
        /* a drawImage (its arguments a) that covers no pixel of ctx's canvas: its destination
         * rectangle through the current transform, and its shadow (moved by the shadow offset and
         * grown by twice the blur: canvas pixels, the transform does not apply), lie a pixel or more
         * outside it; a filter or composite operation that reaches past the rectangle: not tested */
        _lmPixiInkOut(ctx, a) {
            var n = a.length, img = a[0], x, y, w, h;
            if (n === 5) { x = a[1]; y = a[2]; w = a[3]; h = a[4]; }
            else if (n === 9) { x = a[5]; y = a[6]; w = a[7]; h = a[8]; }
            else if (n === 3 && img) {
                x = a[1]; y = a[2];
                w = img.naturalWidth || img.videoWidth || img.displayWidth || img.width;
                h = img.naturalHeight || img.videoHeight || img.displayHeight || img.height;
            } else return false;
            if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h))) return false;
            if (ctx.globalCompositeOperation !== 'source-over' || ctx.filter !== 'none') return false;
            var m = ctx.getTransform(), W = ctx.canvas.width, H = ctx.canvas.height;
            var x0 = m.a * x + m.c * y + m.e, y0 = m.b * x + m.d * y + m.f, ax = m.a * w, ay = m.b * w, cx = m.c * h, cy = m.d * h;
            var lx = x0 + Math.min(0, ax) + Math.min(0, cx), hx = x0 + Math.max(0, ax) + Math.max(0, cx);
            var ly = y0 + Math.min(0, ay) + Math.min(0, cy), hy = y0 + Math.max(0, ay) + Math.max(0, cy);
            var sb = ctx.shadowBlur, ox = ctx.shadowOffsetX, oy = ctx.shadowOffsetY;
            if (sb || ox || oy) {
                var g = 2 * (sb > 0 ? sb : 0) + 2;
                lx = Math.min(lx, lx + ox) - g; hx = Math.max(hx, hx + ox) + g;
                ly = Math.min(ly, ly + oy) - g; hy = Math.max(hy, hy + oy) + g;
                if (!(Number.isFinite(lx) && Number.isFinite(hx) && Number.isFinite(ly) && Number.isFinite(hy))) return false;
            }
            return hx < -1 || lx > W + 1 || hy < -1 || ly > H + 1;
        },
        /* before presenting: the bridge takes this frame's pixels (a new source after a resize) */
        _lmPixiBridgeSync(B) {
            if (B.canvas.width !== B.w || B.canvas.height !== B.h) {
                var X = window.PIXI, old = B.tex;
                B.src = new X.CanvasSource({ resource: B.canvas, width: B.canvas.width, height: B.canvas.height, resolution: 1, autoGarbageCollect: false });
                B.tex = new X.Texture({ source: B.src });
                B.sprite.texture = B.tex;
                B.w = B.canvas.width;
                B.h = B.canvas.height;
                try { old.destroy(true); } catch (e) { }
            } else {
                B.src.update();
            }
            B.sprite.width = this.canvasWidth || B.w;
            B.sprite.height = this.canvasHeight || B.h;
        },
        /* the PixiJS scene can be drawn this frame */
        _lmPixiActive() {
            var P = this._lmPixi;
            return !!(P && P.state === 'ready' && !P.lost && defaultmapsettings.webgl2Acceleration !== false);
        },
        /* canUseWebGLScene with PixiJS chosen: 0 when its cell scene may be tried, else the reason */
        _lmPixiCan() {
            var P = this._lmPixi;
            if (!P || P.state === 'idle' || P.state === 'loading') return this.GLW.PIXI_LOADING;
            if (P.lost) return this.GLW.LOST;
            if (P.state !== 'ready' || !P.cells) return this.GLW.NOT_READY;
            /* (jelly bodies: phase P4, canUseWebGLScene gives PIXI_TODO) */
            return 0;
        },
        /* resizeCanvas: the PixiJS screen at the canvas size and pixel ratio (it sets the same
         * backing size _lmSize did; style sizes stay resizeCanvas's) */
        _lmPixiResize() {
            var P = this._lmPixi;
            if (!P || !P.renderer) return;
            var w = Math.max(1, this.canvasWidth || window.innerWidth), h = Math.max(1, this.canvasHeight || window.innerHeight), d = this.dpr || 1;
            if (P.w === w && P.h === h && P.res === d) return;
            P.renderer.resize(w, h, d);
            P.w = w;
            P.h = h;
            P.res = d;
        },
        /* _lmGlFrameStart: start PixiJS once WebGL acceleration is on; nothing of the last frame is shown */
        _lmPixiFrameStart() {
            var P = this._lmPixi;
            if (!P) return;
            if (P.state === 'idle' && defaultmapsettings.webgl2Acceleration !== false) this._lmPixiStart();
            for (var i = 0; i < P.parts.length; i++) P.parts[i].visible = false;
            if (P.fx) this._lmPixiFxFrame(P);
            if (P.land) {
                P.landN[0] = P.landN[1] = 0;
                P.landTo = 0;
            }
            /* the cell pass's meshes, rings and slot canvases of the last frame (render-pixi-text.js) */
            if (P.textPool) P.textPool.removeChildren();
            this._lmPxFlip = false;
            if (P.replayF && P.layers.text.filters) {
                P.layers.text.filters = null;
                P.layers.bands.filters = null;
            }
            P.inkN = (P.inkN || 0) + (P.ink || 0);
            P.ink = 0;
            P.inkClip = false;
            /* the arenas start empty (_lmPxArena) */
            if (P.arenas) for (var an in P.arenas) P.arenas[an].n = 0;
            /* the skin arrays: made again after WebGL was off for a while (_lmGlSkinRelease) */
            if (P.skins && !this.glSkinArray && this._lmPixiActive()) this._lmPixiSkinsMake();
            P.ringN = 0;
            P.ringPx = 0;
        },
        /* after renderFrame (render()): the stage drawn once; #canvas is seen through the bridge */
        _lmPixiPresent() {
            var P = this._lmPixi;
            if (!P) return;
            var on = this._lmPixiActive();
            if (on) {
                try {
                    /* raw GL calls on PixiJS's context since its last frame (label atlas, _lmTextGl) */
                    if (P.rawGl) {
                        P.renderer.resetState();
                        P.rawGl = false;
                    }
                    /* the stand-in contexts' last batches (render-pixi-fx.js) */
                    if (P.fx) this._lmPixiFxClose();
                    /* the canvases of the ordered mode's cells (render-pixi-cells.js) */
                    if (P.slots) this._lmPixiSlotsSync(P);
                    if (P.gridGroup) this._lmPixiGridDraw(P);
                    /* #canvas: only a frame that drew on it */
                    P.bridge.sprite.visible = !!P.ink;
                    if (P.ink) this._lmPixiBridgeSync(P.bridge);
                    else P.bridgeSkip = (P.bridgeSkip || 0) + 1;
                    P.renderer.render({ container: P.stage, clear: true });
                    P.frames = (P.frames || 0) + 1;
                } catch (e) {
                    on = false;
                    if (!P.errLogged) {
                        P.errLogged = true;
                        console.error('[LM PixiJS] frame failed:', e);
                    }
                }
            }
            var f = on ? 'opacity(0)' : '';
            if (this.canvas && this.canvas.style.filter !== f) this.canvas.style.filter = f;
        }
    });
    window._lmCore_render_pixi_init = true;
})();
