/* PixiJS initialization: renderer ownership, context loss, draw arenas, Canvas2D bridge and presentation. */
(function () {
    var drawRender = window.drawRender = window.legendmod2 = (window.drawRender || {}) as DrawRender;

    window._lmMergeDescriptors(drawRender, {
        _lmPixiRefreshSpecialMaxTextureSize(P: LmPixiInitState): void {
            P.specialMaxTextureSize = 0;
            try {
                var gl = P.gl;
                if (gl && !gl.isContextLost()) {
                    var n: unknown = gl.getParameter(gl.MAX_TEXTURE_SIZE);
                    if (typeof n === 'number' && Number.isSafeInteger(n) && n > 0) {
                        P.specialMaxTextureSize = n;
                    }
                }
            } catch (e) {
                P.specialMaxTextureSize = 0;
            }
        },
        /* The default renderer is PixiJS. Settings "Renderer: PixiJS" (pixiRenderer) off: WebGL.
         * ?renderer=pixi, =webgl or =canvas chooses for this page only, over the setting (not stored:
         * the next page without it follows the setting again). =canvas is a Canvas2D page: WebGL
         * acceleration off for it (_lmGlOff, render-webgl-init.js; the saved setting is not changed), so
         * PixiJS is not loaded either.
         *
         * PixiJS (LMexpress/vendor/pixi-8.23.0.min.js) is loaded by the feature loader (L.load('pixi'))
         * on a hidden canvas of its own: PixiJS WebGL2, or on a device without WebGL2 (_lmGl2Ok) the
         * canvas backend (#74 B6, _lmPixiChain); with WebGL acceleration off nothing is downloaded and
         * no canvas added. Wanted at boot with acceleration on, its load starts in setCanvas and no
         * custom WebGL renderer is set up (_lmPixiBoot, #74 B3): the Canvas2D painters (those of the
         * canvas backend) draw the frames until PixiJS is adopted. Else setCanvas sets up the WebGL
         * renderer, and PixiJS (the switch turned on later) loads beside it at a frame start
         * (_lmPixiTick); once its async init is done, the start of the next frame hands over
         * (_lmPixiAdopt): the WebGL contexts are let go, and that frame is already drawn and shown by
         * PixiJS, so no frame is blank. The PixiJS canvas takes the place of glCanvas (base z + 3,
         * pointer-events none, so taps still reach #canvas; it is also this.glCanvas, so the shake, join
         * entrance, sizing and the WebGL-off hiding treat it as the GPU world layer), and there is no
         * gl / gridGl context. If PixiJS cannot run (the library does not load, its init throws, no
         * WebGL2, a lost context not restored within 5 s of shown frames) the WebGL renderer draws for
         * the rest of the page (_lmPixiFail: one console note); a load or init not done within 15 s
         * goes to the canvas backend instead (_lmPixiStalled; without the library Canvas2D draws);
         * the switch set to WebGL goes back to it at the next frame (_lmPixiDrop).
         *
         * One stage, in the WebGL order (the background picture stays on backgroundCanvas, under it): the
         * layers of gridGl (grid and
         * Expanding Land land, helper rings, food, land debris with gridGl's blend; a frame with rings
         * or land on a multisampled canvas: through one render texture, render-pixi-world.js), sectors,
         * borders and virus ranges (map, render-pixi-fx.js), the opponent bubbles (help), ghosts and
         * viewports (under), the bridge (a sprite of
         * #canvas: what is still drawn on it, uploaded only in a frame that drew on it; #canvas itself
         * then has filter opacity(0), which keeps its pointer events; above it the overlays modules put
         * at #canvas's place, _lmPixiExtras), the opponent bands and cells
         * (render-pixi-cells.js), the labels and marks (render-pixi-text.js), what Canvas2D drew over
         * the cells (render-pixi-fx.js). overlayCanvas stays its own DOM layer above for what is still
         * drawn on it. The stage is drawn once per frame, after renderFrame (render(), _lmPixiPresent).
         *
         * PIXI is only read inside methods, never at load time.
         */
        /* the vendored PixiJS bundle (public forever: the version in its name) and its PIXI.VERSION */
        _lmPixiVer: '8.23.0',
        _lmPixiUrl: 'https://www.legendmod.ml/LMexpress/vendor/pixi-8.23.0.min.js',
        /* ?renderer= of this page: 'pixi', 'pixi-webgpu', 'pixi-canvas', 'webgl', 'canvas', else ''
         * (read once per page, never stored) */
        _lmRendererQuery() {
            if (this._lmRendererQ === undefined) {
                var q = '';
                try {
                    q = typeof window.getParameterByName2 === 'function' ? String(window.getParameterByName2('renderer') || '').toLowerCase() : '';
                } catch (e) { }
                this._lmRendererQ = q === 'pixi' || q === 'pixi-webgpu' || q === 'pixi-canvas' || q === 'webgl' || q === 'canvas' ? q : '';
            }
            return this._lmRendererQ;
        },
        /* The PixiJS backends this page tries, in order (render README, PixiJS): PixiJS WebGL2 by
         * default; ?renderer=pixi-webgpu (opt-in until WebGPU measurably wins, this page only, never
         * stored) tries WebGPU first; ?renderer=pixi-canvas (this page only) the CanvasRenderer backend
         * (#74 B6: the Canvas2D painters draw the frame on #canvas, PixiJS shows it). A device without
         * WebGL2 (WebGL1 only, or none: _lmGl2Ok, asked only while PixiJS is wanted) has the canvas
         * backend in the place of PixiJS WebGL2. After the last one the custom WebGL renderer draws
         * (_lmPixiFail; without WebGL: Canvas2D). */
        _lmPixiChain(): LmPixiBackendKind[] {
            var wanted = this._lmPixiWanted(), q = wanted && this._lmPixiPick === true ? this._lmRendererQuery() : '';
            if (q === 'pixi-canvas') return ['canvas'];
            var gl: LmPixiBackendKind = wanted && !this._lmGl2Ok() ? 'canvas' : 'webgl';
            var C: LmPixiBackendKind[] = q === 'pixi-webgpu' ? ['webgpu', gl] : [gl];
            /* a backend whose load or init did not finish within 15 s (_lmPixiStalled, #74 B3): the
             * canvas backend ends the chain, in the place of the custom WebGL renderer */
            if (this._lmPixiStalled && C[C.length - 1] !== 'canvas') C.push('canvas');
            return C;
        },
        /* the backend of the next PixiJS candidate ('' once the chain is used up) */
        _lmPixiKind(): LmPixiBackendKind | '' {
            return this._lmPixiChain()[this._lmPixiStep || 0] || '';
        },
        /* the backend a PixiJS state was made for (a state made before backends had kinds: WebGL2) */
        _lmPixiBackendOf(P: LmPixiInitState): LmPixiBackendKind {
            var k = P.backend || P.kind;
            return k === 'webgpu' || k === 'canvas' ? k : 'webgl';
        },
        /* PixiJS wanted: ?renderer= of this page (pixi; webgl or canvas: not), else the setting
         * (default on); decided once per page (_lmPixiPick: true / false, null: the setting decides).
         * A choice an older version remembered (localStorage.lmRenderer) counts once, for this page
         * when it has no query, and is removed: nobody stays on it. */
        _lmPixiWanted() {
            if (this._lmPixiPick === undefined) {
                var q = this._lmRendererQuery(), m = null;
                try {
                    m = localStorage.getItem('lmRenderer');
                    if (m !== null) localStorage.removeItem('lmRenderer');
                } catch (e) { }
                if (!q) q = m!;
                this._lmPixiPick = q === 'pixi' || q === 'pixi-webgpu' || q === 'pixi-canvas' ? true : q === 'webgl' || q === 'canvas' ? false : null;
            }
            return this._lmPixiPick !== null ? this._lmPixiPick : defaultmapsettings.pixiRenderer !== false;
        },
        /* the Settings switch changed (app-menu.js): it decides from now on (over this page's
         * ?renderer=), and PixiJS may be tried again after a failure; _lmPixiTick applies it */
        _lmPixiSettingChanged() {
            this._lmPixiPick = null;
            this._lmPixiOff = false;
            this._lmPixiStep = 0;
            this._lmPixiRebuilt = false;
            this._lmPixiRetryAt = 0;
            this._lmPixiStalled = false;
        },
        /* setCanvas at boot (#74 B3): PixiJS wanted, WebGL acceleration on and a backend of
         * _lmPixiChain to try: its hidden canvas is added and its load starts now, and the custom WebGL
         * renderer is not set up (true; _lmGlLate). The Canvas2D painters (those of the canvas backend)
         * draw the frames until PixiJS is adopted (_lmPixiAdopt, at once: no WebGL renderer to take
         * over from). The custom WebGL renderer is set up later only when the switch turns PixiJS off
         * before that (_lmPixiTick) or the chain ends without a timeout (_lmPixiFail). */
        _lmPixiBoot(): boolean {
            if (this._lmPixi || this._lmPixiWait || this.gl || this._lmGlOff() || !this._lmPixiWanted() || !this._lmPixiKind()) return false;
            if (!this._lmPixiSetCanvas()) return false;
            this._lmGlLate = true;
            this._lmPixiStart();
            return true;
        },
        /* the custom WebGL renderer set up as setCanvas does (PixiJS dropped, or it cannot run) */
        _lmPixiWebglSetup() {
            try {
                this.initWebGL();
                this.initGridWebGL();
                this.initOverlayCanvas();
                this.resizeCanvas();
            } catch (e3) {
                console.error('[LM PixiJS] WebGL renderer setup failed:', e3);
            }
        },
        /* WebGL2 here (the LM shaders need it): the WebGL renderer made a context (this.gl, or one
         * lost since: _lmGlLost; remembered, so the backend chain stays the same once PixiJS took gl's
         * place), else a scratch canvas is asked once per page and let go at once */
        _lmGl2Ok() {
            if (this.gl || this._lmGlLost) return (this._lmGl2Has = true);
            if (this._lmGl2Has === undefined) {
                var ok = false;
                try {
                    var g = document.createElement('canvas').getContext('webgl2');
                    ok = !!g;
                    var x = g && g.getExtension('WEBGL_lose_context');
                    if (x) x.loseContext();
                } catch (e) { }
                this._lmGl2Has = ok;
            }
            return this._lmGl2Has;
        },
        /* PixiJS's canvas, hidden beside the running renderer until it is adopted (nothing loaded yet):
         * the PixiJS state waits in this._lmPixiWait. One candidate canvas per backend attempt (a
         * canvas keeps the first kind of context it gave): kind, else the next of the chain. */
        _lmPixiSetCanvas(kind?: LmPixiBackendKind) {
            if (this._lmPixi || this._lmPixiWait) return true;
            if (!this.canvas || !this.canvas.parentNode) return false;
            var c = document.createElement('canvas');
            c.id = 'legendmod-pixi';
            c.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;background:transparent;display:none;';
            this.canvas.parentNode.appendChild(c);
            this._lmPixiWait = { state: 'idle', kind: kind || this._lmPixiKind() || 'webgl', canvas: c, renderer: null, stage: null, layers: null, parts: [], bridge: null, lost: false, w: 0, h: 0, res: 0, promise: null, err: '' } as LmPixiInitState;
            return true;
        },
        /* Every frame (_lmGlFrameStart): the renderer the player wants. PixiJS active: back to WebGL
         * when the switch says so, or when its context was lost and not restored within 5 s of
         * frames (frames stop while a phone app or tab is in the background: that time is not
         * counted); else its frame start. Waiting: loaded with WebGL acceleration on, adopted at the
         * start of the first frame after its init. now: Date.now() of the frame. */
        _lmPixiTick(now) {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (P) {
                if (!this._lmPixiWanted()) {
                    this._lmPixiDrop();
                    return;
                }
                if (this._lmPixiPollLost(P)) {
                    if (!P.lostAt || !(now - P.tickAt! < 1000)) P.lostAt = now;
                    else if (now - P.lostAt > 5000) {
                        this._lmPixiFail(new Error('WebGL context lost and not restored'));
                        return;
                    }
                } else P.lostAt = 0;
                P.tickAt = now;
                this._lmPixiFrameStart();
                return;
            }
            var W = this._lmPixiWait as LmPixiInitState | null | undefined;
            /* a failed backend is made again (or the next one tried) _lmPixiRetryMs of frames after
             * its failure (_lmPixiFail); the WebGL renderer draws meanwhile */
            if (this._lmPixiOff && this._lmPixiRetryAt && !W) {
                if (this._lmPixiRetryAt < 0) this._lmPixiRetryAt = now + this._lmPixiRetryMs;
                else if (now >= this._lmPixiRetryAt) {
                    this._lmPixiRetryAt = 0;
                    if (this._lmPixiKind()) this._lmPixiOff = false;
                }
            }
            if (!this._lmPixiWanted() || this._lmPixiOff || this._lmGlOff()) {
                if (W) this._lmPixiWaitEnd(W);
                /* booted without the WebGL renderer for PixiJS (_lmPixiBoot) and the switch turned
                 * PixiJS off before it was adopted: the WebGL renderer is set up now */
                if (this._lmGlLate && !this._lmPixiWanted() && !this._lmGlOff()) {
                    this._lmGlLate = false;
                    if (!this.gl && this.canvas && this.canvas.parentNode) this._lmPixiWebglSetup();
                }
                return;
            }
            if (!W) {
                /* WebGL acceleration off (or a Canvas2D page): the bundle is not downloaded and no PixiJS
                 * canvas is added. No WebGL2 (old iOS / Android): the chain has the canvas backend instead
                 * of the WebGL2 one (_lmPixiChain); WebGPU and the canvas backend need no WebGL2 */
                var nk = this._lmPixiKind();
                if (this._lmGlOff() || (nk !== 'webgpu' && nk !== 'canvas' && !this._lmGl2Ok())) return;
                if (this._lmPixiFlightBlocks(null, nk)) return;
                if (!this._lmPixiSetCanvas()) return;
                W = this._lmPixiWait as LmPixiInitState;
            }
            if (W.state === 'idle' && !this._lmGlOff()) this._lmPixiStart();
            if (W.state === 'made') {
                if (this._lmGlOff()) {
                    this._lmPixiWaitEnd(W);
                    return;
                }
                this._lmPixiAdopt(W);
                if (this._lmPixi === W) this._lmPixiFrameStart();
            }
        },
        /* load PixiJS and make its WebGL2 renderer on the waiting canvas (async); a failure leaves
         * the WebGL renderer (_lmPixiFail). With no WebGL renderer running (none could be made, or a
         * test page) it is adopted at once, else at the next frame start (state 'made'). */
        _lmPixiStart() {
            var P = this._lmPixiWait as LmPixiInitState | null | undefined, self = this;
            if (!P || P!.state !== 'idle') return P ? P!.promise : this._lmPixi ? (this._lmPixi as LmPixiInitState).promise : null;
            if (self._lmPixiFlightBlocks(P!, self._lmPixiBackendOf(P!))) return null;
            P!.state = 'loading';
            var L = window._lmLoader, ver = self._lmPixiVer, theirs = window.PIXI as LmPixiInitApi;
            var clearT = function (k: 'loadTimer' | 'initTimer') {
                if (P![k] && typeof clearTimeout === 'function') clearTimeout(P![k]!);
                P![k] = 0;
            };
            var stale = function () { return self._lmPixiWait !== P || !self._lmPixiWanted() || self._lmGlOff(); };
            var disposeCand = function () { self._lmPixiDisposeInit(P!); };
            var settle = function () {
                P!.initPending = false;
                if (self._lmPixiInitFlight === P) self._lmPixiInitFlight = null;
            };
            /* a PIXI already on the page (a userscript's) is used only when it is our version; another
             * one is left as it is: loading ours would replace window.PIXI as LmPixiInitApi under it, and the render-pixi
             * files read window.PIXI as LmPixiInitApi. The WebGL renderer draws then (render README, PixiJS) */
            var load = theirs ? (theirs.VERSION === ver ? Promise.resolve() :
                Promise.reject(new Error('another PixiJS on the page (' + String(theirs.VERSION).slice(0, 24) + '), not ' + ver))) :
                (L && typeof L.load === 'function' ? L.load('pixi', self._lmPixiUrl) : Promise.reject(new Error('no script loader')));
            /* the library not loaded within 15 s (a request that stalls): let go (P.timedOut: no
             * PixiJS backend, and no custom WebGL renderer set up for it: _lmPixiFail) */
            P!.loadTimer = setTimeout(function () {
                if (self._lmPixiWait === P && P!.state === 'loading') {
                    P!.timedOut = true;
                    self._lmPixiFail(new Error('PixiJS not loaded within 15 s'));
                }
            }, 15000);
            /* Anti-aliasing asked for (lmGlAAState: a change needs a reload while it differs) */
            var aa = defaultmapsettings.glAntialias !== false;
            P!.promise = load.then(function () {
                clearT('loadTimer');
                if (stale()) return null;
                var X = window.PIXI as LmPixiInitApi;
                if (X && X.VERSION !== ver) throw new Error('PIXI ' + String(X.VERSION).slice(0, 24) + ' on the page, not ' + ver);
                if (!X || typeof X.WebGLRenderer !== 'function') throw new Error('PIXI has no WebGLRenderer');
                /* the library is there: a failure from here on is the backend's (_lmPixiFailStep) */
                P!.libOk = true;
                return self._lmPixiCreate(P!, X, aa, stale);
            }).then(function (R) {
                clearT('initTimer');
                settle();
                if (!R) {
                    disposeCand();
                    if (self._lmPixiWait === P) self._lmPixiWaitEnd(P!);
                    return null;
                }
                if (stale()) {
                    disposeCand();
                    if (self._lmPixiWait === P) self._lmPixiWaitEnd(P!);
                    return null;
                }
                var bad = self._lmPixiBackendBad(P!, R);
                if (bad) {
                    disposeCand();
                    throw new Error(bad);
                }
                P!.initCandidate = null;
                P!.initContext = null;
                P!.renderer = R;
                P!.backend = R.name;
                if (R.name === 'webgpu') self._lmPixiGpuWatch(P!);
                P!.aa = aa;
                try { var ca = R.gl && R.gl.getContextAttributes(); if (ca && typeof ca.antialias === 'boolean') P!.aaGot = ca.antialias; } catch (e) { }
                P!.state = 'made';
                if (!self.gl && !self._lmGlOff() && self._lmPixiWanted()) self._lmPixiAdopt(P!);
                return R;
            }).catch(function (e) {
                clearT('loadTimer');
                clearT('initTimer');
                settle();
                disposeCand();
                if (self._lmPixiWait !== P && self._lmPixi !== P) return;
                if (!self._lmPixiWanted() || self._lmGlOff()) {
                    if (self._lmPixiWait === P) self._lmPixiWaitEnd(P!);
                    return;
                }
                self._lmPixiFail(e);
            });
            return P!.promise;
        },
        /* The renderer of P's backend on P's canvas, not yet checked (_lmPixiBackendBad); null when
         * it is no longer wanted. WebGL2: the LM shaders use sampler2DArray, so the context is made
         * here with the attributes PixiJS asks for, and without WebGL2 no WebGL1, WebGPU or canvas
         * renderer is built first only to be destroyed (autoDetectRenderer did). */
        _lmPixiCreate(P: LmPixiInitState, X: LmPixiInitApi, aa: boolean, stale: () => boolean): Promise<LmPixiInitRenderer | null> | null {
            if (stale()) return null;
            var self = this;
            var size = function () {
                return { width: Math.max(1, self.canvasWidth || window.innerWidth), height: Math.max(1, self.canvasHeight || window.innerHeight), resolution: self.dpr || 1 };
            };
            /* WebGPU (opt-in): an adapter and device asked first (isWebGPUSupported); none: this
             * backend is unsupported here, the next one is tried without making it again */
            if (this._lmPixiBackendOf(P) === 'webgpu') {
                var Gpu = X.WebGPURenderer, probe = X.isWebGPUSupported;
                if (typeof Gpu !== 'function' || typeof probe !== 'function') throw new Error('PIXI has no WebGPURenderer');
                /* the probe counts in the 15 s of init (an adapter request that never answers fails
                 * the candidate too, and blocks no later one) */
                this._lmPixiInitBegin(P, null);
                return probe({}).then(function (ok) {
                    if (!ok) {
                        P.unsupported = true;
                        throw new Error('no WebGPU adapter');
                    }
                    if (stale()) return null;
                    var G = new Gpu!();
                    self._lmPixiInitBegin(P, G);
                    var z = size();
                    return G.init({
                        canvas: P.canvas, width: z.width, height: z.height, resolution: z.resolution, autoDensity: false, antialias: aa,
                        backgroundAlpha: 0, premultipliedAlpha: true, preserveDrawingBuffer: false
                    }).then(function () { return G; });
                });
            }
            /* the canvas backend (#74 B6): PixiJS's CanvasRenderer on a 2D context of its own canvas;
             * no GPU context is asked for */
            if (this._lmPixiBackendOf(P) === 'canvas') {
                var Cnv = X.CanvasRenderer;
                if (typeof Cnv !== 'function') throw new Error('PIXI has no CanvasRenderer');
                var C = new Cnv();
                this._lmPixiInitBegin(P, C);
                var zc = size();
                return C.init({
                    canvas: P.canvas, width: zc.width, height: zc.height, resolution: zc.resolution, autoDensity: false, antialias: aa,
                    backgroundAlpha: 0, premultipliedAlpha: true, preserveDrawingBuffer: false
                }).then(function () { return C; });
            }
            var ctx = P.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: aa, stencil: true, preserveDrawingBuffer: false, powerPreference: 'default' });
            if (!ctx) throw new Error('no WebGL2 context');
            P.initContext = ctx;
            var R = new X.WebGLRenderer();
            this._lmPixiInitBegin(P, R);
            return R.init({
                context: ctx, canvas: P.canvas,
                width: Math.max(1, this.canvasWidth || window.innerWidth), height: Math.max(1, this.canvasHeight || window.innerHeight),
                resolution: this.dpr || 1, autoDensity: false, antialias: aa,
                backgroundAlpha: 0, premultipliedAlpha: true, preserveDrawingBuffer: false
            }).then(function () { return R; });
        },
        /* One PixiJS init at a time (an init is not cancelled: its renderer is destroyed once it
         * settled), so another init in flight holds a candidate of kind back (not P's own). A GPU
         * init that timed out does not hold the canvas backend back (#74 B3): that one asks no GPU,
         * and the stalled init may never settle. */
        _lmPixiFlightBlocks(P: LmPixiInitState | null, kind: LmPixiBackendKind | ''): boolean {
            var F = this._lmPixiInitFlight as LmPixiInitState | null | undefined;
            return !!F && F !== P && !(kind === 'canvas' && F.timedOut);
        },
        /* R's init starts: it is P's candidate (disposed only after its init settled) and the one
         * init in flight. Not done within 15 s of the first call (null: the WebGPU probe before R,
         * only the clock started): _lmPixiFail, timed out (the canvas backend next, _lmPixiFailStep) */
        _lmPixiInitBegin(P: LmPixiInitState, R: LmPixiInitRenderer | null) {
            var self = this;
            if (R) {
                P.initCandidate = R;
                P.initPending = true;
                this._lmPixiInitFlight = P;
            }
            if (P.initTimer) return;
            P.initTimer = setTimeout(function () {
                if (self._lmPixiWait === P && P.state === 'loading') {
                    P.timedOut = true;
                    self._lmPixiFail(new Error('PixiJS init timed out within 15 s'));
                }
            }, 15000);
        },
        /* '' when R is the renderer P's backend asked for, else why not. WebGL2: the LM shaders use
         * sampler2DArray (no WebGL1). */
        _lmPixiBackendBad(P: LmPixiInitState, R: LmPixiInitRenderer): string {
            var k = this._lmPixiBackendOf(P);
            if (k === 'webgl') return R.name === 'webgl' && R.context && R.context.webGLVersion === 2 ? '' : 'PixiJS gave no WebGL2 renderer';
            if (k === 'canvas') return R.name === 'canvas' && R.canvasContext && R.canvasContext.rootContext ? '' : 'PixiJS gave no canvas renderer';
            return R.name === 'webgpu' && R.gpu && R.gpu.device ? '' : 'PixiJS gave no WebGPU renderer';
        },
        /* the context of P's renderer is gone (none, or lost; WebGPU: no device, or it was lost) */
        _lmPixiCtxGone(P: LmPixiInitState): boolean {
            var R = P.renderer, k = this._lmPixiBackendOf(P);
            if (k === 'webgpu') return !!P.gpuLost || !(R && R.gpu && R.gpu.device);
            /* a 2D context is never lost */
            if (k === 'canvas') return !(R && R.canvasContext && R.canvasContext.rootContext);
            var g = R && R.gl;
            return !g || !!(g.isContextLost && g.isContextLost());
        },
        /* WebGPU: a lost device is never restored here, PixiJS on it fails (made again once, then
         * the next backend: _lmPixiFail); an uncaptured validation error fails the next present
         * (linkFail, _lmPixiPresent). Undone by P.unwatchGpu (_lmPixiDrop, _lmPixiWaitEnd). */
        _lmPixiGpuWatch(P: LmPixiInitState) {
            var R = P.renderer, dev = R && R.gpu && R.gpu.device, self = this, live = true;
            if (!dev || P.unwatchGpu) return;
            var err = function (ev: LmPixiGpuErrorEvent) {
                if (!live || P.linkFail) return;
                var m = ev && ev.error && ev.error.message;
                P.linkFail = 'WebGPU error: ' + String(m || 'uncaptured').slice(0, 160);
            };
            if (typeof dev.addEventListener === 'function') dev.addEventListener('uncapturederror', err);
            P.unwatchGpu = function () {
                live = false;
                P.unwatchGpu = null;
                if (dev && typeof dev.removeEventListener === 'function') dev.removeEventListener('uncapturederror', err);
            };
            if (dev.lost && typeof dev.lost.then === 'function') dev.lost.then(function (info) {
                if (!live) return;
                P.gpuLost = true;
                if (self._lmPixi === P || self._lmPixiWait === P)
                    self._lmPixiFail(new Error('WebGPU device lost' + (info && info.message ? ': ' + String(info.message).slice(0, 120) : '')));
            }, function () { });
        },
        /* PixiJS takes over from the WebGL renderer (the start of a frame, or no WebGL running): the
         * WebGL contexts are let go (their skin arrays freed, contexts lost, canvases removed, every GL
         * object of them dropped), the caches of what lived in them (skin layers, label atlas, text
         * textures) start empty, and the PixiJS canvas is glCanvas. A stage that cannot be built:
         * _lmPixiFail (WebGL again). */
        _lmPixiAdopt(P) {
            if (this._lmPixiWait !== P || P.state !== 'made' || !P.renderer || this._lmGlOff() || !this._lmPixiWanted()) {
                if (this._lmPixiWait === P && (!this._lmPixiWanted() || this._lmGlOff())) this._lmPixiWaitEnd(P);
                return;
            }
            var oc = this.glCanvas, og = this.gridCanvas, gl = this.gl, gg = this.gridGl;
            /* preflight while the WebGL renderer still draws: the candidate's context and its canvas
             * beside #canvas (a candidate that lost them is let go, nothing of WebGL retired) */
            try {
                if (this._lmPixiCtxGone(P)) throw new Error('PixiJS context unavailable before adoption');
                if (!this.canvas || !this.canvas.parentNode || P.canvas.parentNode !== this.canvas.parentNode)
                    throw new Error('PixiJS canvas is no longer attached to the game');
            } catch (e) {
                this._lmPixiFail(e);
                return;
            }
            /* the stage is built on the shared caches, not beside a live WebGL stage: P owns the
             * failure (_lmPixiFail drops it, WebGL set up again) before the first retirement step;
             * it stays hidden and not ready until its stage and size are done */
            this._lmPixiWait = null;
            this._lmPixi = P;
            P.state = 'adopting';
            P.canvas.style.display = 'none';
            /* booted without the WebGL renderer (_lmPixiBoot): no WebGL canvas, the layers set up all the same */
            var late = !!this._lmGlLate;
            this._lmGlLate = false;
            var firstError: unknown = null, self = this;
            /* every retirement step runs; the first error refuses the adoption afterwards */
            var step = function (fn: () => void) {
                try { fn(); } catch (e) {
                    if (!firstError) firstError = e || new Error('PixiJS adoption cleanup failed');
                }
            };
            step(function () { if (gl && self.glSkinArray) self._lmGlSkinRelease(); });
            step(function () { self._lmPixiCachesReset(); });
            /* every gridGl member (as _lmGridForget, render-webgl-init.js), each its own step so one failed
             * disposal does not skip the others; no lost grid canvas waits for a restore */
            var S = this._lmGlSets;
            if (S) {
                step(function () { self._lmGlDispose(null, S.grid); });
                step(function () { self._lmGlDispose(null, S.retry); });
                step(function () { self._lmGlDispose(null, S.rings); });
                step(function () { self._lmGlDispose(null, S.elMap, S.elMapBytes); });
                step(function () { self._lmGlDispose(null, S.elMapLoc); });
            }
            this._lmFoodGl = null;
            this._lmGridLostCanvas = null;
            step(function () { self._lmPixiGlDrop(); });
            /* the state caches and the legacy completed / lost stamps name the retired contexts */
            this._lmGlStMain = this._lmGlStGrid = null;
            this._lmLegacyMainReady = this._lmLegacyLostCanvas = null;
            this.gl = null;
            this.gridGl = null;
            (this as unknown as { gridCanvas: HTMLCanvasElement | null }).gridCanvas = null;
            this.glCanvas = null;
            /* their listeners see a canvas that is no longer this.glCanvas / gridCanvas: nothing to do */
            [[oc, gl], [og, gg]].forEach(function (cg) {
                var c = (cg[0]) as HTMLCanvasElement | null | undefined, g = (cg[1]) as WebGL2RenderingContext | null | undefined;
                if (!c || c === P.canvas) return;
                try { var x = g && g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { }
                /* (a canvas that cannot be removed is at least not seen) */
                step(function () {
                    if (c!.style) c!.style.display = 'none';
                    if (c!.parentNode) c!.parentNode.removeChild(c!);
                });
            });
            this.pixiCanvas = this.glCanvas = P.canvas;
            this._lmGlHidden = false;
            try {
                if (firstError) throw firstError;
                this._lmPixiBuild(P);
                P.w = P.h = P.res = 0;
                /* the layers' z order and sizes, as setCanvas and resizeCanvas set them for glCanvas
                 * (a page without WebGL canvases that did not boot for PixiJS, a test page: its sizes as
                 * they are) */
                if (oc || og || late) {
                    this.initOverlayCanvas();
                    this.resizeCanvas();
                }
                /* (a resize owner may have let PixiJS go already) */
                if (this._lmPixi !== P) return;
                this._lmPixiResize();
                if (this._lmPixi !== P) return;
                if (this._lmPixiCtxGone(P)) throw new Error('PixiJS context lost during adoption');
                P.state = 'ready';
                P.canvas.style.display = '';
            } catch (e) {
                if (this._lmPixi === P) this._lmPixiFail(e);
            }
        },
        /* the caches of what lived in the GPU context that goes away: skin layers and upload program,
         * label atlas, text and mass textures (as after a lost context); skin jobs queued for it are
         * dropped (_lmGlGen) */
        _lmPixiCachesReset() {
            this._lmGlGen = (this._lmGlGen || 0) + 1;
            if (this._lmSkinReady && typeof this._lmSkinPurge === 'function') this._lmSkinPurge(this._lmSkinReady);
            this.glSkinArray = null;
            this.glSkinArray2 = null;
            this._lmSkinSrc = null;
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            this._glSkinLayers = null;
            this._lmSkinPut = null;
            this._lmSkinPutGl = null;
            this._lmPixiTextReset();
            this._lmTextAtlasOff = false;
            this._lmPxO = null;
        },
        /* every member of drawRender that holds an object of a WebGL context (program, buffer,
         * texture, vertex array, uniform location...) set to null: what initWebGL / initGridWebGL made
         * is gone with their contexts, as if they had never run */
        _lmPixiGlDrop() {
            var self = ((this)) as unknown as Record<string, unknown>, K: (new (...args: never[]) => object)[] = ([]);
            var w = ((window)) as unknown as Record<string, unknown>;
            ['WebGLProgram', 'WebGLShader', 'WebGLBuffer', 'WebGLTexture', 'WebGLVertexArrayObject', 'WebGLFramebuffer',
                'WebGLRenderbuffer', 'WebGLUniformLocation', 'WebGLQuery', 'WebGLSampler', 'WebGLSync', 'WebGLTransformFeedback',
                'WebGL2RenderingContext', 'WebGLRenderingContext'].forEach(function (n) {
                var C = w[n];
                if (typeof C === 'function') K.push(C as new (...args: never[]) => object);
            });
            if (!K.length) return;
            Object.keys(self).forEach(function (k) {
                var d = Object.getOwnPropertyDescriptor(self, k);
                if (!d || !('value' in d) || !d.value || typeof d.value !== 'object') return;
                for (var i = 0; i < K.length; i++) {
                    if (d.value instanceof K[i]) { self[k] = null; return; }
                }
            });
        },
        /* Dispose pending candidate & never-adopted waiting context only after async settlement */
        _lmPixiDisposeInit(P: LmPixiInitState) {
            if (!P || P.initPending) return;
            var R = P.initCandidate, gl = P.initContext;
            P.initCandidate = null;
            P.initContext = null;
            try { if (R && typeof R.destroy === 'function') R.destroy(); } catch (e) { }
            try {
                if (gl && (!gl.isContextLost || !gl.isContextLost())) {
                    var ext = gl.getExtension('WEBGL_lose_context');
                    if (ext) ext.loseContext();
                }
            } catch (e) { }
        },
        /* the waiting PixiJS state is not wanted any more (switch, failure): its renderer and canvas go */
        _lmPixiWaitEnd(P) {
            if (this._lmPixiWait === P) this._lmPixiWait = null;
            if (P.unwatchGpu) P.unwatchGpu();
            if (P.loadTimer && typeof clearTimeout === 'function') clearTimeout(P.loadTimer);
            if (P.initTimer && typeof clearTimeout === 'function') clearTimeout(P.initTimer);
            P.loadTimer = P.initTimer = 0;
            this._lmPixiDisposeInit(P);
            P.state = 'off';
            P.promise = null;
            try { if (P.renderer) P.renderer.destroy(); } catch (e) { }
            P.renderer = null;
            if (P.canvas && P.canvas.parentNode) P.canvas.parentNode.removeChild(P.canvas);
        },
        /* Explicit identity-deduplicated GPU draw-pool & detached container disposal without double-destroying
         * shared buffers via Geometry.destroy(true) or touching external textures/programs */
        _lmPixiFreeOwnedDraws(P: LmPixiInitState) {
            var nodes = new Set<LmPixiDestroyable>(), shaders = new Set<LmPixiDestroyable>(), geoms = new Set<LmPixiOwnedGeometry>(), bufs = new Set<LmPixiDestroyable>();
            function add<T>(set: Set<T>, o: T | null | undefined) { if (o) set.add(o); }
            function each<T>(xs: ArrayLike<T> | null | undefined, fn: (o: NonNullable<T>) => void) {
                if (xs) for (var i = 0; i < xs.length; i++) if (xs[i]) fn(xs[i]!);
            }
            function geom(g: LmPixiOwnedGeometry | null | undefined) {
                if (!g || geoms.has(g)) return;
                geoms.add(g);
                each(g.buffers, function (b) { add(bufs, b); });
            }
            function mesh(m: LmPixiOwnedMesh | null | undefined) {
                if (!m || nodes.has(m)) return;
                nodes.add(m);
                add(shaders, m.shader);
                geom(m.geometry);
            }
            function run(d: LmPixiOwnedRun | null | undefined) {
                if (!d) return;
                add(nodes, d.rc);
                add(shaders, d.shader);
                if (d.A) geom(d.A.geom);
            }
            function pool(e: LmPixiOwnedPool) {
                mesh(e.mesh);
                each(e.meshes, mesh);
                geom(e.geom);
                add(bufs, e.buf); add(bufs, e.vb); add(bufs, e.ib);
            }
            function kill(o: LmPixiDestroyable | null | undefined, arg?: LmPixiDestroyArg) {
                if (!o || o.destroyed || typeof o.destroy !== 'function') return;
                try {
                    arg === undefined ? o.destroy() : o.destroy(arg);
                } catch (e) { }
            }

            each(P.parts, mesh);
            mesh(P.grid); mesh(P.cells); mesh(P.cellsGlow); mesh(P.bands);
            if (P.jellyFill) pool(P.jellyFill);
            if (P.jellyBand) pool(P.jellyBand);
            if (P.elFood) pool(P.elFood);
            if (P.mbRing) pool(P.mbRing);
            each(P.food, pool);
            /* (the translucent food runs: _lmPixiFoodRuns; box is one of P.parts) */
            each(P.food, function (f) {
                each(f.runs, function (r) {
                    pool(r);
                    add(nodes, r.ctr);
                    if (r.af) {
                        try { if (!r.ctr.destroyed) r.ctr.filters = null; } catch (e) { }
                        kill(r.af);
                    }
                });
            });
            each(P.ringSegs, pool);
            each(P.landSegs, function (list) { each(list, pool); });

            each(P.ordSegs, function (s) { run(s.body); run(s.glow); });
            each(P.ordJSegs, function (s) { run(s.fill); run(s.band); });
            each(P.ordSh, run);
            each(P.ringOne, run);
            each(P.textSegs, run);
            each(P.textOwnSegs, run);
            each(P.ordShSh, function (s) { add(shaders, s); });
            each(P.ring1Sh, function (s) { add(shaders, s); });

            each(P.fx, function (ly) {
                if (ly.pools) Object.keys(ly.pools).forEach(function (k) {
                    each(ly.pools![k], pool);
                });
                if (ly.tgt) {
                    each(ly.tgt.segs, run);
                    each(ly.tgt.ownSegs, run);
                }
                each(ly.removedMasked, function (n) { try { if (!n.destroyed) n.mask = null; } catch (e) { } });
                if (ly.removedMasked) ly.removedMasked.length = 0;
                each(ly.removedFiltered, function (n) { try { if (!n.destroyed) n.filters = null; } catch (e) { } });
                if (ly.removedFiltered) ly.removedFiltered.length = 0;
                each(ly.sprites, function (n) { add(nodes, n); });
                each(ly.tiles, function (n) { add(nodes, n); });
                each(ly.virusGraphics, function (n) {
                    if (n._lmVirusAlpha) {
                        n.filters = null;
                        kill(n._lmVirusAlpha);
                        n._lmVirusAlpha = null;
                    }
                    kill(n, { context: true });
                });
            });
            var gm = P.ghostMask;
            if (gm) {
                gm.readyFrame = -1;
                if (gm.maskB) pool(gm.maskB);
                mesh(gm.hMesh);
                mesh(gm.fMesh);
            }
            if (P.arenas) Object.keys(P.arenas).forEach(function (k) {
                var a = P.arenas![k];
                if (!a) return;
                geom(a.geom);
                if (a.own) add(bufs, a.buf);
            });
            geom(P.cellGeom); geom(P.bandGeom);
            each([P.cellBuf, P.cellQuad, P.bandBuf, P.fxQuad, P.textQuad,
                P.foodQuad, P.ringQuad, P.ringAnn],
                function (b) { add(bufs, b); });

            nodes.forEach(function (n) { kill(n, false); });
            shaders.forEach(function (s) { kill(s, false); });
            geoms.forEach(function (g) { kill(g, false); });
            bufs.forEach(function (b) { kill(b); });

            var groups = new Set<LmPixiDestroyable>();
            each(P.fx, function (ly) {
                each(ly.groups, function (g) { add(groups, g); });
                add(groups, ly.c);
            });
            each(P.pxSeq, function (c) { add(groups, c); });
            if (gm) {
                add(groups, gm.maskContainer);
                add(groups, gm.hContainer);
            }
            add(groups, P.textPool);
            add(groups, P.gridGroup);
            groups.forEach(function (c) { kill(c, { children: true }); });

            if (gm) {
                kill(gm.maskRT, true);
                kill(gm.hRT, true);
                kill(gm.hProg, false);
                kill(gm.fProg, false);
                if (gm.fbCanvas) gm.fbCanvas.width = gm.fbCanvas.height = 0;
                P.ghostMask = null;
            }
            kill(P.gridSprite, false);
            kill(P.gridRT, true);
            kill(P.skinNone); kill(P.textNone);
            kill(P.textProg, false); kill(P.textOwnProg, false);
            /* the cell layers' replay filter (_lmPixiReplay) is the removed fades' one: detached first */
            if (P.layers) P.layers.text.filters = P.layers.bands.filters = null;
            this._lmPixiRemovedFiltersFree(P);

            P.parts = [];
            P.pxSeq = null;
            P.fx = P.arenas = null;
            P.food = P.ringSegs = P.landSegs = null;
            P.ordSegs = P.ordJSegs = P.ordSh = P.ringOne = P.textSegs = null;
            P.ordShSh = P.ring1Sh = P.textOwnSegs = null;
            P.textProg = P.textOwnProg = null;
            P.textTo = P.textOwner = P.textOwnData = null;
            P.gridGroup = P.gridSprite = P.gridRT = P.grid = null;
            P.cells = P.cellsGlow = P.bands = P.jellyFill =
                P.jellyBand = P.mbRing = P.elFood = null;
            P.cellGeom = P.bandGeom = P.cellBuf = P.cellQuad =
                P.bandBuf = P.fxQuad = P.textQuad = P.foodQuad =
                P.ringQuad = P.ringAnn = null;
            P.skinNone = P.textNone = P.textPool = null;
        },
        /* back to the WebGL renderer (the switch, or _lmPixiFail, also after PixiJS drew): the PixiJS
         * skin arrays and layers, skin upload program, label atlas and caches, the #canvas counters,
         * stage, renderer and canvas go; WebGL is set up as setCanvas does, its next frame draws */
        _lmPixiDrop() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P) return;
            P.state = 'off';
            if (P.unwatchLoss) P.unwatchLoss();
            if (P.unwatchLink) P.unwatchLink();
            if (P.unwatchGpu) P.unwatchGpu();
            try { this._lmGlSkinRelease(); } catch (e) { }
            try { this._lmPixiCachesReset(); } catch (e) { }
            try { this._lmPixiInkOff(P); } catch (e) { }
            if (this._lmPxExS) {
                if (this._lmPxExS.obs) this._lmPxExS.obs.disconnect();
                this._lmPxExS = null;
            }
            if (P.extras) {
                P.extras.forEach(function (this: DrawRender, E, c) {
                    if (E.filterOwned && c.style.filter === 'opacity(0)') c.style.filter = E.beforeFilter || '';
                    E.filterOwned = false;
                    E.beforeFilter = '';
                    this._lmPixiBridgeFree(E);
                }, this);
                P.extras.clear();
                P.extras = null;
            }
            if (P.bridge) {
                this._lmPixiBridgeFree(P.bridge);
                P.bridge = null;
            }
            if (P.slots) {
                for (var si = 0; si < P.slots.length; si++) this._lmPixiSlotFree!(P.slots[si]);
                P.slots = null;
            }
            /* the virus shadow pictures of the ordered mode (render-pixi-cells.js) */
            if ((P as unknown as LmPixiCellState).vshPics || (P as unknown as LmPixiCellState).vshSprites)
                this._lmPixiVirusShadowFree(P as unknown as LmPixiCellState);
            try { this._lmPixiFreeOwnedDraws(P); } catch (e) { }
            P.textOwnPreparing = false;
            if (typeof this._lmPixiOwnRetire === 'function') this._lmPixiOwnRetire(P);
            if (P.bigTexRetire) {
                while (P.bigTexRetire.length) {
                    var rtx = P.bigTexRetire.pop();
                    try { if (rtx && !rtx.destroyed) rtx.destroy(true); } catch (eb) { }
                }
                P.bigTexRetire = null;
            }
            if (P.bigTex) {
                P.bigTex.forEach(function (entry) {
                    var tx = entry && (entry as LmFxTextureEntry).tex;
                    try { if (tx && !tx.destroyed) tx.destroy(true); } catch (eb) { }
                });
                P.bigTex.clear();
                P.bigTex = null;
            }
            if (P.removedTex) P.removedTex.clear();
            P.removedTex = null; P.removedTexBytes = 0;
            try { if (P.stage) P.stage.destroy({ children: true }); } catch (e1) { }
            P.stage = null;
            try { if (P.renderer) P.renderer.destroy(); } catch (e2) { }
            P.renderer = null;
            P.specialMaxTextureSize = 0;
            P.layers = P.gl = P.promise = null;
            if (P.videoScratch) P.videoScratch.width = P.videoScratch.height = 0;
            P.videoScratch = P.videoLayers = P.videoCrop = null;
            if (P.canvas && P.canvas.parentNode) P.canvas.parentNode.removeChild(P.canvas);
            if (this.glCanvas === P.canvas) this.glCanvas = null;
            this.pixiCanvas = null;
            this._lmPixi = null;
            this._lmGlHidden = false;
            /* the WebGL fallback reads _lmPxOrd raw (overlap tests of marks): no PixiJS ordered frame now */
            this._lmPxOrd = false;
            this._lmPxSlots = false;
            /* the new WebGL context records the Anti-aliasing it is made with (initWebGL) */
            this._lmGlAA = undefined;
            this._lmGlAAGot = undefined;
            if (this.canvas) this.canvas.style.filter = '';
            this._lmPixiWebglSetup();
        },
        /* PixiJS cannot run on this backend: the WebGL renderer (else Canvas2D) draws, one console
         * note. Then the failure chain (_lmPixiFailStep): the same backend is made once more on a
         * fresh canvas (its skins and label atlas uploaded again: the caches dropped with it), then
         * the next backend of _lmPixiChain, each _lmPixiRetryMs of frames later (_lmPixiTick); after
         * the last one the WebGL renderer stays for the rest of the page. A page booted for PixiJS
         * (_lmPixiBoot, #74 B3) keeps Canvas2D meanwhile and sets the WebGL renderer up only when the
         * chain ends without a timeout (after one, Canvas2D stays). A change of backend is told once
         * per page (_lmPixiNotice). */
        _lmPixiFail(e) {
            var P = this._lmPixi as LmPixiInitState | null | undefined || this._lmPixiWait as LmPixiInitState | null | undefined;
            this._lmPixiOff = true;
            if (!P) return;
            P.err = String((e && (e as {message?: unknown}).message) || e).slice(0, 200);
            var step = this._lmPixiFailStep(P), next = this._lmPixiKind();
            this._lmPixiRetryAt = step ? -1 : 0;
            var was = this._lmPixiWait !== P, late = !!this._lmGlLate;
            /* no WebGL renderer either (none could be made, a test page, or booted for PixiJS: at the
             * end of the chain, not after a timeout): it is set up now */
            var glUp = !was && !this.gl && !!this.canvas && !!this.canvas.parentNode && (!late || (!step && !this._lmPixiStalled));
            console.warn('[LM PixiJS] not available, ' + (was || this.gl || glUp ? 'the WebGL renderer' : 'Canvas2D') + ' draws:', P.err +
                (step === 'rebuild' ? ' (made again once)' : step === 'next' ? ' (next: ' + next + ')' : ''));
            if (was) this._lmPixiDrop();
            else this._lmPixiWaitEnd(P);
            P.state = 'failed';
            if (glUp) {
                this._lmGlLate = false;
                this._lmPixiWebglSetup();
            }
            if (step !== 'rebuild') this._lmPixiNotice(step === 'next' ? 'pixi-' + next : '');
        },
        /* the failure chain after P failed: 'rebuild' (its backend once more), 'next' (_lmPixiStep
         * moved to the next backend) or '' (none left: the library did not load, or the chain is used
         * up). A load or init not done within 15 s (P.timedOut, #74 B3) is not made again: the
         * canvas backend ends the chain from now on (_lmPixiStalled) and is the next one after a GPU
         * backend (the one after WebGPU is WebGL2 first). */
        _lmPixiFailStep(P: LmPixiInitState): 'rebuild' | 'next' | '' {
            if (P.timedOut) this._lmPixiStalled = true;
            var C = this._lmPixiChain(), at = this._lmPixiStep || 0;
            if (!P.libOk) {
                this._lmPixiStep = C.length;
                return '';
            }
            if (!this._lmPixiRebuilt && at < C.length && !P.unsupported && !P.timedOut) {
                this._lmPixiRebuilt = true;
                return 'rebuild';
            }
            this._lmPixiStep = at + 1;
            this._lmPixiRebuilt = false;
            return at + 1 < C.length ? 'next' : '';
        },
        /* frames between a failure and the next PixiJS candidate (the GPU process settles; the
         * WebGL renderer draws meanwhile) */
        _lmPixiRetryMs: 2000,
        /* what draws the game: 'pixi-webgl', 'pixi-webgpu', 'pixi-canvas', 'webgl' (the custom WebGL
         * renderer) or 'canvas' (Canvas2D); kind: that one, else the one drawing now */
        _lmPixiBackendLabel(kind?: string): string {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            var k = kind || (P && this._lmPixiActive() ? 'pixi-' + this._lmPixiBackendOf(P) : this.gl && !this._lmGlOff() ? 'webgl' : 'canvas');
            var key = k === 'pixi-webgpu' ? 'pkg.pixibackend.pixiWebgpu' : k === 'pixi-canvas' ? 'pkg.pixibackend.pixiCanvas' : k === 'pixi-webgl' ? 'pkg.pixibackend.pixiWebgl' : k === 'webgl' ? 'pkg.pixibackend.webgl' : 'pkg.pixibackend.canvas';
            return typeof lmT === 'function' ? lmT(key) : k;
        },
        /* the game is drawn by another backend from now on: one toast per page naming it (kind: as
         * _lmPixiBackendLabel; '' the custom WebGL renderer, else Canvas2D) */
        _lmPixiNotice(kind: string) {
            if (this._lmPixiNoticed) return;
            this._lmPixiNoticed = true;
            try {
                if (typeof toastr === 'undefined' || !toastr || typeof toastr.warning !== 'function' || typeof lmT !== 'function') return;
                var name = this._lmPixiBackendLabel(kind || (this.gl && !this._lmGlOff() ? 'webgl' : 'canvas'));
                toastr.warning(lmT('pkg.pixibackend.changed', { name: name }));
            } catch (e) { }
        },
        /* the stage: layers in today's z order, the #canvas bridge, the meshes of the ported parts */
        _lmPixiBuild(P) {
            var X = window.PIXI as LmPixiInitApi, self = this;
            P.stage = new X.Container();
            P.layers = {} as Record<LmPixiInitLayer, LmPixiInitContainer>;
            (['bg', 'grid', 'map', 'rings', 'help', 'food', 'debris', 'under', 'bridge', 'bands', 'cells', 'text', 'over'] as const).forEach(function (k) {
                var c = new X.Container();
                c.label = 'lm-' + k;
                P.stage!.addChild(c);
                P.layers![k] = c;
            });
            P.parts = [];
            P.gl = P.renderer!.gl || null;
            this._lmPixiRefreshSpecialMaxTextureSize(P);
            this._lmPixiLinkWatch(P);
            P.bridge = this._lmPixiBridge(this.canvas!);
            P.layers.bridge.addChild(P.bridge.sprite);
            /* the canvas backend (#74 B6): the Canvas2D painters draw the whole frame on #canvas, in
             * the Canvas2D order, and its bridge is drawn every frame: no draw call on #canvas is
             * counted (P.ink), none is wrapped */
            if (this._lmPixiBackendOf(P) === 'canvas') return;
            this._lmPixiInk(P);
            /* the parts below are GLSL on raw WebGL2 (skin and label uploads, depth passes): built on
             * the WebGL backend only; on WebGPU the stage shows the #canvas bridge (_lmPixiCan) */
            if (this._lmPixiBackendOf(P) !== 'webgl') return;
            if (typeof this._lmPixiWorldBuild === 'function') this._lmPixiWorldBuild(P as unknown as LmPixiWorldState);
            if (typeof this._lmPixiCellsBuild === 'function') this._lmPixiCellsBuild(P as unknown as LmPixiCellState);
            /* the live suffix route (#74 C2): Cell.draw's raster-backed jelly transaction (jelly skins,
             * live special effects, badges) and its native publication, on in every WebGL build: the
             * glbatch --pixi cases of the route (V1-19, V1-20) pass with it, and no other case of that
             * run (V1-1 references) changes with it on. After a shader link failure (P.linkFail) the
             * route declines (render-pixi-cells.js) */
            P.liveJellyRasterProbe = P.liveJellyNativeProbe = true;
            if (typeof this._lmPixiTextBuild === 'function') this._lmPixiTextBuild(P as unknown as LmPixiTextState);
            if (typeof this._lmPixiFxBuild === 'function') this._lmPixiFxBuild(P);
            /* the layers of gridGl through one render texture where gridGl lies (render-pixi-world.js) */
            if (P.land && typeof this._lmPixiGridGroup === 'function') this._lmPixiGridGroup(P as unknown as LmPixiWorldState);
            this._lmPixiLossWatch(P);
        },
        /* PixiJS restores its own objects (runners.contextChange); frames are Canvas2D meanwhile (not
         * restored within 5 s of frames: _lmPixiTick, the WebGL renderer). Skin jobs of the lost
         * context are dropped (_lmGlGen, as on gl); a PixiJS let go: nothing. Restored: the label
         * atlas and text textures of the lost context are gone, and the atlas may be made again (a
         * bank out of memory in the lost context turned it off: as initWebGL's restore on gl) */
        _lmPixiMarkLost(P: LmPixiInitState) {
            if (this._lmPixi !== P) return false;
            if (!P.lost) {
                P.lost = true;
                P.lostAt = 0;
                P.textOwnPreparing = false;
                if (P.ghostMask) P.ghostMask.readyFrame = -1;
                if (typeof this._lmPixiOwnRetire === 'function') this._lmPixiOwnRetire(P);
                this._lmGlLost = true;
                this._lmGlGen = (this._lmGlGen || 0) + 1;
                if (this._lmSkinReady && typeof this._lmSkinPurge === 'function') this._lmSkinPurge(this._lmSkinReady);
            }
            return true;
        },
        _lmPixiPollLost(P: LmPixiInitState) {
            if (P.lost) return true;
            if (P.gl && P.gl.isContextLost && P.gl.isContextLost()) return this._lmPixiMarkLost(P);
            return false;
        },
        _lmPixiLossWatch(P) {
            if (P.unwatchLoss) return;
            var self = this, canvas = P.canvas;
            /** @param {Event} e */
            function lost(e: Event) {
                if (self._lmPixi !== P || P.state === 'off' || P.unwatchLoss !== unwatch) return;
                if (e && e.preventDefault) e.preventDefault();
                self._lmPixiMarkLost(P);
            }
            function restored() {
                if (self._lmPixi !== P || P.state === 'off' || P.unwatchLoss !== unwatch || !P.lost) return;
                if (P.gl && P.gl.isContextLost && P.gl.isContextLost()) return;
                self._lmGlGen = (self._lmGlGen || 0) + 1;
                if (self._lmSkinReady && typeof self._lmSkinPurge === 'function') self._lmSkinPurge(self._lmSkinReady);
                try {
                    if (P.text) self._lmPixiTextReset();
                    if (P.skins) self._lmPixiSkinsReset();
                    if (P.food) for (var fi = 0; fi < P.food.length; fi++) if (P.food[fi] && P.food[fi].S) P.food[fi].S!.ver = -1;
                    self._glJellyIdxCells = 0;
                    self._lmTextAtlasOff = false;
                    P.rawGl = true;
                    P.presentErr = 0;
                    P.lostAt = 0;
                    self._lmPixiRefreshSpecialMaxTextureSize(P);
                    P.lost = false;
                    self._lmGlLost = false;
                } catch (e) {
                    if (self._lmPixi === P) self._lmPixiFail(e);
                }
            }
            function unwatch() {
                if (P.unwatchLoss !== unwatch) return;
                P.unwatchLoss = null;
                if (typeof canvas.removeEventListener === 'function') {
                    canvas.removeEventListener('webglcontextlost', lost, false);
                    canvas.removeEventListener('webglcontextrestored', restored, false);
                }
            }
            P.unwatchLoss = unwatch;
            canvas.addEventListener('webglcontextlost', lost, false);
            canvas.addEventListener('webglcontextrestored', restored, false);
        },
        /* A shader PixiJS cannot link (a GPU or driver that rejects one of the LM programs) only logs
         * and draws nothing: every linkProgram on its context is followed by the link status (PixiJS
         * reads it itself right after, so nothing waits more), a failed one is kept in P.linkFail and
         * the present that follows hands over to WebGL (_lmPixiPresent, _lmPixiFail). */
        _lmPixiLinkWatch(P) {
            var gl = P.gl;
            if (!gl || gl._lmPxLink || typeof gl.linkProgram !== 'function') return;
            var link = gl.linkProgram;
            gl._lmPxLink = true;
            /** @param {WebGLProgram} prog */
            var wrapped = function (prog: WebGLProgram) {
                var r = link.call(gl, prog);
                try {
                    if (P.unwatchLink === unwatch && !P.linkFail && !gl!.isContextLost() && !gl!.getProgramParameter(prog, gl!.LINK_STATUS)) {
                        P.linkFail = 'shader link failed: ' + String(gl!.getProgramInfoLog(prog) || '').slice(0, 160);
                    }
                } catch (e) { }
                return r;
            };
            function unwatch() {
                if (P.unwatchLink !== unwatch) return;
                P.unwatchLink = null;
                if (gl!.linkProgram === wrapped) gl!.linkProgram = link;
                gl!._lmPxLink = false;
            }
            P.unwatchLink = unwatch;
            gl.linkProgram = wrapped;
        },
        /* An instance arena: one buffer and one geometry of a kind for the whole frame. The draws of
         * that kind whose number grows with the scene (the runs of the ordered mode, the label batches,
         * the shadows of a run, the ring of one cell) put their instances in it one after the other
         * (_lmPxArenaPut) and each is drawn from its offset (_lmPxRun / _lmPxRunDraw), so the GL
         * buffers and vertex arrays stay one per kind however many draws a frame has. attrs: name ->
         * [byte offset, format] of the instance attributes; quad: [name, buffer] of the unit quad;
         * buf / data: an existing buffer and its array (the bodies: P.cellBuf, filled by _lmCellPack) */
        _lmPxArena(P: LmPixiState & { arenas?: Record<string, LmPixiTextArena> | null }, name: string, stride: number, attrs: Record<string, [number, LmPixiWorldFormat]>, quad: [string, LmPixiWorldBuffer<Float32Array>], buf?: LmPixiWorldBuffer<Float32Array>, data?: Float32Array) {
            var As = P.arenas || (P.arenas = {}), A = As[name];
            if (A) return A;
            var X = window.PIXI as LmPixiInitApi, own = !buf;
            if (!buf) {
                data = new Float32Array(stride * 256);
                buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            }
            var at: Record<string, LmPixiWorldAttribute> = {}, inst: LmPixiInstanceAttr[] = [];
            /* the non-instanced quad first: PixiJS takes the vertex count from it */
            at[quad[0]] = { buffer: quad[1], format: 'float32x2' };
            for (var k in attrs) {
                var f = attrs[k][1], m = /x(\d)$/.exec(f);
                at[k] = { buffer: buf, format: f, stride: stride * 4, offset: attrs[k][0], instance: true };
                inst.push({ name: k, off: attrs[k][0], size: m ? +m[1] : 1 });
            }
            var geom = new X.Geometry({ attributes: at, topology: 'triangle-strip' });
            geom.instanceCount = 0;
            return (As[name] = { stride: stride, data: (data) as Float32Array, buf: buf, geom: geom, inst: inst, n: 0, own: own, dirty: false, lowFrames: 0, lowPeak: 0 });
        },
        /* Invalidate the geometry's VAOs before retiring its private buffers.
         * Shared quad buffers and borrowed cell buffers are not passed here. */
        _lmPxUnloadPrivateBuffers(geom, vb, ib) {
            if (!geom || typeof geom.unload !== 'function' ||
                (vb && typeof vb.unload !== 'function') ||
                (ib && typeof ib.unload !== 'function')) return;
            geom.unload();
            if (vb) vb.unload!();
            if (ib) ib.unload!();
        },
        /* Private arenas can grow during a burst and otherwise retain both
         * CPU and GPU capacity indefinitely. Only shrink at frame boundaries,
         * after 600 consecutive low-use frames. A borrowed buffer (cells) has
         * a different owner; never resize it here. */
        _lmPxArenaReset(A) {
            var used = A.n * A.stride, floor = A.stride * 256;
            if (A.own && A.data.length >= floor * 4 && used <= A.data.length / 4) {
                A.lowFrames = (A.lowFrames || 0) + 1;
                A.lowPeak = Math.max(A.lowPeak || 0, used);
                if (A.lowFrames >= 600) {
                    var target = Math.max(floor, A.lowPeak * 2);
                    // No previous-frame instances will be drawn again.
                    // Pixi Buffer.data changes descriptor.size when shrinkToFit
                    // is true (the default for these private buffers).
                    var smaller: Float32Array | null = null;
                    try {
                        smaller = new Float32Array(target);
                        A.buf.data = smaller;
                        A.data = smaller;
                        // Pixi's GL uploader retains a larger allocation on
                        // bufferSubData. Unload the private GPU allocation so
                        // the next bind/upload allocates exactly the new size.
                        // The GL geometry system caches VAOs by geometry and
                        // shader, not by buffer resource ID. Invalidate those
                        // bindings before retiring the private GL buffer.
                        this._lmPxUnloadPrivateBuffers(A.geom, A.buf);
                    } catch (e) {
                        // A Pixi change listener may throw after assigning data.
                        // Keep the two owners coherent even in that case.
                        if (smaller && A.buf.data === smaller) A.data = smaller;
                    }
                    A.lowFrames = A.lowPeak = 0;
                }
            } else A.lowFrames = A.lowPeak = 0;
            /* (a borrowed arena: none of its owner's instances drawable until the owner packs this frame) */
            if (!A.own) A.live = 0;
            A.n = 0;
        },
        /* count instances of src from instance from on at the end of the arena: their first index */
        _lmPxArenaPut(A, src, from, count) {
            /* the caller's range is checked before anything changes: a short source would
             * otherwise publish the stale tail of the arena as instances */
            var st = A.stride;
            if (!Number.isSafeInteger(from) || from < 0 ||
                !Number.isSafeInteger(count) || count < 0 ||
                !Number.isSafeInteger(st) || st <= 0 ||
                !Number.isSafeInteger(A.n) || A.n < 0 ||
                (from + count) * st > src.length ||
                A.n * st > A.data.length)
                throw Error('invalid arena range');
            var need = (A.n + count) * st;
            if (!Number.isSafeInteger(need)) throw Error('invalid arena size');
            if (!count) return A.n;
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
        _lmPxRun<A extends LmPixiRunArena, S extends LmPixiWorldShader>(A: A, shader: S, state: LmPixiTextDrawState): LmPixiInitRun<A, S> {
            var self = this, X = window.PIXI as LmPixiInitApi;
            var D = { A: A, shader: shader, state: state, base: 0, n: 0, rc: (null) as unknown as LmPixiWorldNode };
            state.blendMode = 'normal-npm';
            D.rc = new X.RenderContainer({ render: function (r: LmPixiRunRenderer) { self._lmPxRunDraw(r, D); } });
            D.rc.label = 'lm-run';
            return D;
        },
        /* as PixiJS's encoder draws a Mesh, with the instance attributes pointed at the run's offset
         * in the arena's buffer (the vertex array of the arena's geometry is only drawn from here) */
        _lmPxRunDraw(r, D) {
            var A = D.A;
            /* (raw WebGL2 only: a renderer without gl draws nothing here) */
            if (!(D.n > 0) || !r.gl) return;
            /* the range is checked against what its producer filled this frame, never against a
             * buffer's capacity alone: an indexed run in indices (the geometry's index count, set by
             * _lmPixiJellySubmit, inside its index buffer), an instance run in instances (an own
             * arena: A.n; the borrowed cell buffer, whose A.n stays 0: the frame's packed count
             * A.live, drawPixiCellScene) inside the data drawn. Out of range: nothing is drawn and
             * the frame fails (linkFail: _lmPixiPresent hands over) */
            var base = D.base, end = base + D.n, ok = Number.isSafeInteger(base) && base >= 0 && Number.isSafeInteger(end);
            if (ok && A.indexed) {
                var ib = A.geom.indexBuffer, cnt = A.geom.indexCount;
                ok = !!ib && !!ib.data && Number.isSafeInteger(cnt) && end <= cnt && end <= ib.data.length;
            } else if (ok && !A.indexed) {
                var live = A.own ? A.n : A.live, st0 = A.stride, held = A.own ? A.data : A.buf.data;
                ok = Number.isSafeInteger(live) && end <= (live as number) && Number.isSafeInteger(st0) && st0 > 0 && !!held && end * st0 <= held.length;
            }
            if (!ok) {
                var P = this._lmPixi as LmPixiInitState | null | undefined;
                if (P && !P.linkFail) P.linkFail = 'Pixi run range out of bounds';
                return;
            }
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
            var gl = r.gl, ad = (prog as LmPixiWorldProgram & { _attributeData: Record<string, { location: number }> })._attributeData, st = A.stride * 4, o = D.base * st;
            r.buffer.bind(A.buf);
            for (var i = 0; i < A.inst.length; i++) {
                var a = A.inst[i], d = ad[a.name];
                if (d && d.location >= 0) gl.vertexAttribPointer(d.location, a.size, gl.FLOAT, false, st, o + a.off);
            }
            r.geometry.draw('triangle-strip', 4, 0, D.n);
        },
        /* The stage without needless changes. A child added to or removed from a container, or a
         * part shown or hidden, makes PixiJS build the stage's instructions again at its next
         * render (structureDidChange: every container walked). The containers whose children each
         * frame makes again (the cell pass's pool, the stand-in layers and their alpha groups) keep
         * them: a frame adding the same children in the same order changes nothing (_lmPxAdd), the
         * ones it did not add again leave before the stage is drawn (_lmPxSettle); the parts hidden
         * at the frame start (_lmPixiFrameStart) are only hidden or shown in PixiJS then, as the
         * frame left them (_lmPxVisDefer). What is drawn is the same. */
        /* container c starts its frame: its children are the last frame's until _lmPxSettle */
        _lmPxRestart(P: LmPixiState & { pxSeq?: LmPixiInitContainer[] | null; linkFail?: string }, c: LmPixiInitContainer) {
            /* a mirror finish commits into c (_lmPixiMirrorFinish): its rollback may not write into a
             * restarted pool and the stage is not presented (no path restarts it there today: the
             * restarts are the frame start, the text pass and the cell-scene abort, none reached from
             * the synchronous finish) */
            if (P.mirrorPool === c) {
                P.mirrorPool = null;
                if (!P.linkFail) P.linkFail = 'B39E pool restarted during mirror finish';
            }
            c._lmPxN = 0;
            if (!c._lmPxReg) {
                c._lmPxReg = true;
                (P.pxSeq || (P.pxSeq = [])).push(c);
            }
        },
        /* ch is the next child of c in this frame (c restarted by _lmPxRestart): left in place when it
         * is already there, else the children from there on go and ch is added */
        _lmPxAdd(c: LmPixiInitContainer, ch: LmPixiWorldNode) {
            /* (a container that never restarted: added as before) */
            if (!c._lmPxReg) return c.addChild(ch);
            var i = c._lmPxN || 0, k = c.children;
            if (k[i] !== ch) {
                if (k.length > i) c.removeChildren(i);
                c.addChild(ch);
            }
            c._lmPxN = i + 1;
            return ch;
        },
        /* before the stage is drawn: the children not added again this frame go, the parts are shown
         * or hidden as the frame set them */
        _lmPxSettle(P) {
            var S = P.pxSeq, i;
            if (S) for (i = 0; i < S.length; i++) {
                var c = S[i], n = c._lmPxN || 0;
                if (c.children.length > n) c.removeChildren(n);
            }
            var pts = P.parts;
            for (i = 0; i < pts.length; i++) {
                var m = pts[i], V = m._lmPxVis;
                if (V && V.set) {
                    var want = !!m._lmPxWant;
                    if (V.get!.call(m) !== want) V.set.call(m, want);
                }
            }
        },
        /* part m's visible: what the frame sets (m._lmPxWant), given to PixiJS by _lmPxSettle; a part
         * without PixiJS's accessor (no Container) keeps its own property (m._lmPxVis null) */
        _lmPxVisDefer(m) {
            var d: PropertyDescriptor | null = null;
            for (var o = Object.getPrototypeOf(m); o && !d; o = Object.getPrototypeOf(o)) {
                var dd = Object.getOwnPropertyDescriptor(o, 'visible');
                if (dd) d = dd;
            }
            if (!d || !d.get || !d.set || Object.prototype.hasOwnProperty.call(m, 'visible')) {
                m._lmPxVis = null;
                return;
            }
            m._lmPxVis = d;
            m._lmPxWant = !!d.get.call(m);
            Object.defineProperty(m, 'visible', {
                configurable: true,
                enumerable: true,
                get: function (this: LmPixiInitPart) { return this._lmPxWant; },
                set: function (this: LmPixiInitPart, v: boolean) { this._lmPxWant = !!v; }
            });
        },
        _lmPixiCanvasTexture(canvas, w, h) {
            var X = window.PIXI as LmPixiInitApi, src: LmPixiSlotSource | null = null, tex: LmPixiSlotTexture | null = null;
            try {
                src = new X.CanvasSource({ resource: canvas, width: w, height: h, resolution: 1, autoGarbageCollect: false });
                tex = new X.Texture({ source: src });
                return { src: src, tex: tex };
            } catch (err) {
                try {
                    if (tex && !tex.destroyed) tex.destroy(true);
                    else if (src && !src.destroyed) src.destroy();
                } catch (cleanup) { }
                throw err;
            }
        },
        _lmPixiBridgeFree(B) {
            if (!B) return;
            var sp = B.sprite, tx = B.tex, src = B.src;
            B.sprite = B.tex = B.src = null;
            try { if (sp && sp.parent) sp.parent.removeChild(sp); } catch (e) { }
            try {
                if (tx && !tx.destroyed) tx.destroy(true);
                else if (src && !src.destroyed) src.destroy();
            } catch (e) {
                try { if (src && !src.destroyed) src.destroy(); } catch (cleanup) { }
            }
            try { if (sp && !sp.destroyed) sp.destroy(); } catch (e) { }
            B.canvas = null;
        },
        /* a 2D canvas shown in the stage: a sprite of a CanvasSource at the canvas's pixel size
         * (resolution 1, so the source never resizes the canvas), drawn at CSS size */
        _lmPixiBridge(canvas) {
            var X = window.PIXI as LmPixiInitApi, w = canvas.width, h = canvas.height;
            var C = this._lmPixiCanvasTexture(canvas, w, h);
            try {
                return { canvas: canvas, src: C.src, tex: C.tex, sprite: new X.Sprite(C.tex), w: w, h: h };
            } catch (err) {
                try { C.tex.destroy(true); } catch (cleanup) { }
                throw err;
            }
        },
        /* The 2D draw calls on #canvas are counted (P.ink: this frame, P.inkN: all): renderFrame
         * clears it at the start of every frame, so in a frame without one it is empty and the
         * bridge is neither uploaded nor drawn. While P.inkClip is set (renderFrame: a cell whose
         * centre is off screen) a drawImage wholly outside the canvas is not counted (P.inkOff), nor
         * made: it would change no pixel (_lmPixiInkSkip: only a source that cannot throw).
         * The calls that change the transform (and save / restore) count its changes
         * (ctx._lmPxTv), so _lmPixiInkOut reads it (getTransform: a new DOMMatrix, ~1 us) once per
         * change, not for every drawImage: about one read a frame for ~240 tests. */
        _lmPixiInk(P) {
            var ctx = this.canvas && this.canvas.getContext('2d') as LmPixiInkContext | null, self = this;
            if (!ctx || ctx!._lmPxInk) return;
            ctx!._lmPxInk = true;
            ctx!._lmPxInkOwner = P;
            P.inkCtx = ctx;
            var orig = ctx!._lmPxInkOrig = ({}) as Record<string, LmPixiInkMethod>;
            ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage', 'putImageData'].forEach(function (k) {
                var f = ctx![k] as LmPixiInkMethod | undefined;
                if (typeof f !== 'function') return;
                orig[k] = f;
                var w: LmPixiInkMethod = k === 'drawImage' ? function () {
                    if (ctx!._lmPxInkOwner !== P) return f!.apply(ctx!, arguments as unknown as unknown[]);
                    if (P.inkClip && self._lmPixiInkOut(ctx!, arguments)) {
                        P.inkOff = (P.inkOff || 0) + 1;
                        if (self._lmPixiInkSkip(arguments[0])) return;
                    } else P.ink = (P.ink || 0) + 1;
                    return f!.apply(ctx!, arguments as unknown as unknown[]);
                } : function () {
                    if (ctx!._lmPxInkOwner !== P) return f!.apply(ctx!, arguments as unknown as unknown[]);
                    P.ink = (P.ink || 0) + 1;
                    return f!.apply(ctx!, arguments as unknown as unknown[]);
                };
                w._lmPxInkW = true;
                ctx![k] = w;
            });
            /* the transform's changes: a new number; restore takes the one save had back when nothing
             * changed in between (a restore with no save of ours: a change). Only with all of them. */
            var tk = ['setTransform', 'resetTransform', 'transform', 'translate', 'scale', 'rotate', 'reset', 'save', 'restore'];
            if (!tk.every(function (k) { return k === 'reset' || typeof ctx![k] === 'function'; })) return;
            var ts = ctx!._lmPxTs = ([]) as number[];
            ctx!._lmPxTv = 1;
            tk.forEach(function (k) {
                var f = ctx![k] as LmPixiInkMethod | undefined;
                if (typeof f !== 'function') return;
                orig[k] = f;
                var w: LmPixiInkMethod = k === 'save' ? function () {
                    if (ctx!._lmPxInkOwner !== P) return f!.apply(ctx!, arguments as unknown as unknown[]);
                    ts.push(ctx!._lmPxTv!);
                    return f!.apply(ctx!, arguments as unknown as unknown[]);
                } : k === 'restore' ? function () {
                    if (ctx!._lmPxInkOwner !== P) return f!.apply(ctx!, arguments as unknown as unknown[]);
                    var v = ts.length ? ts.pop() : -1;
                    if (v !== ctx!._lmPxTv) ctx!._lmPxTv = (ctx!._lmPxTn = (ctx!._lmPxTn || 1) + 1);
                    return f!.apply(ctx!, arguments as unknown as unknown[]);
                } : function () {
                    if (ctx!._lmPxInkOwner !== P) return f!.apply(ctx!, arguments as unknown as unknown[]);
                    /* (reset also empties the save stack) */
                    if (k === 'reset') ts.length = 0;
                    ctx!._lmPxTv = (ctx!._lmPxTn = (ctx!._lmPxTn || 1) + 1);
                    return f!.apply(ctx!, arguments as unknown as unknown[]);
                };
                w._lmPxInkW = true;
                ctx![k] = w;
            });
        },
        /* a drawImage source _lmPixiInkOut found off the canvas can be left out: drawImage would draw
         * nothing and throws for none of these (a canvas or bitmap with pixels, a decoded image); a
         * video or anything else is still drawn */
        _lmPixiInkSkip(img) {
            var W = window;
            if (!img) return false;
            if ((W.HTMLCanvasElement && img instanceof W.HTMLCanvasElement) || (W.OffscreenCanvas && img instanceof W.OffscreenCanvas) ||
                (W.ImageBitmap && img instanceof W.ImageBitmap)) return img.width > 0 && img.height > 0;
            if (W.HTMLImageElement && img instanceof W.HTMLImageElement) return img.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
            return false;
        },
        /* the counters of _lmPixiInk taken off P.inkCtx (or current #canvas context): the methods it
         * wrapped are the context's own again (one a page script wrapped since is left as it is) */
        _lmPixiInkOff(P) {
            var ctx = (P && P.inkCtx) || (this.canvas && this.canvas.getContext('2d') as LmPixiInkContext | null);
            if (P && P.inkCtx === ctx) P.inkCtx = null;
            if (!ctx || !ctx._lmPxInk || (P && ctx._lmPxInkOwner && ctx._lmPxInkOwner !== P)) return;
            var orig = ctx._lmPxInkOrig || {}, proto = Object.getPrototypeOf(ctx);
            for (var k in orig) {
                var cur = ctx[k] as LmPixiInkMethod | undefined;
                if (!cur || !cur._lmPxInkW) continue;
                if (proto && proto[k] === orig[k]) delete ctx[k];
                else ctx[k] = orig[k];
            }
            ctx._lmPxInk = false;
            ctx._lmPxInkOwner = null;
            ctx._lmPxInkOrig = null;
            ctx._lmPxTv = 0;
            ctx._lmPxTs = null;
            ctx._lmPxT = null;
        },
        /* a drawImage (its arguments a) that covers no pixel of ctx's canvas: its destination
         * rectangle through the current transform, and its shadow (moved by the shadow offset and
         * grown by twice the blur: canvas pixels, the transform does not apply), lie a pixel or more
         * outside it; a filter or composite operation that reaches past the rectangle: not tested */
        _lmPixiInkOut(ctx, a) {
            var n = a.length, img = a[0] as LmPixiInkImage | null | undefined, x: number, y: number, w: number, h: number;
            if (n === 5) { x = a[1] as number; y = a[2] as number; w = a[3] as number; h = a[4] as number; }
            else if (n === 9) { x = a[5] as number; y = a[6] as number; w = a[7] as number; h = a[8] as number; }
            else if (n === 3 && img) {
                x = a[1] as number; y = a[2] as number;
                w = img.naturalWidth || img.videoWidth || img.displayWidth || img.width!;
                h = img.naturalHeight || img.videoHeight || img.displayHeight || img.height!;
            } else return false;
            if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h))) return false;
            var W = ctx.canvas.width, H = ctx.canvas.height, m = ctx._lmPxT;
            /* the transform as last read, while no call changed it (_lmPixiInk: ctx._lmPxTv) and the
             * canvas kept its size (a new size resets it); else read */
            if (!(m && ctx._lmPxTv && m.v === ctx._lmPxTv && m.W === W && m.H === H)) {
                var t = ctx.getTransform();
                m = { v: ctx._lmPxTv, W: W, H: H, a: t.a, b: t.b, c: t.c, d: t.d, e: t.e, f: t.f };
                if (ctx._lmPxTv) ctx._lmPxT = m;
            }
            var x0 = m.a * x + m.c * y + m.e, y0 = m.b * x + m.d * y + m.f, ax = m.a * w, ay = m.b * w, cx = m.c * h, cy = m.d * h;
            var lx = x0 + Math.min(0, ax) + Math.min(0, cx), hx = x0 + Math.max(0, ax) + Math.max(0, cx);
            var ly = y0 + Math.min(0, ay) + Math.min(0, cy), hy = y0 + Math.max(0, ay) + Math.max(0, cy);
            /* (inside without its shadow: drawn whatever the rest says) */
            if (!(hx < -1 || lx > W + 1 || hy < -1 || ly > H + 1)) return false;
            if (ctx.globalCompositeOperation !== 'source-over' || ctx.filter !== 'none') return false;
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
            var w = B.canvas.width, h = B.canvas.height;
            if (w !== B.w || h !== B.h) {
                var old = B.tex, C = this._lmPixiCanvasTexture(B.canvas, w, h);
                try {
                    B.sprite.texture = C.tex;
                } catch (err) {
                    try { if (B.sprite.texture === C.tex) B.sprite.texture = old; } catch (cleanup) { }
                    try { C.tex.destroy(true); } catch (cleanup) { }
                    throw err;
                }
                B.src = C.src;
                B.tex = C.tex;
                B.w = w;
                B.h = h;
                try { if (old && !old.destroyed) old.destroy(true); } catch (cleanup) { }
            } else {
                B.src.update();
            }
            B.sprite.width = this.canvasWidth || B.w;
            B.sprite.height = this.canvasHeight || B.h;
        },
        /* the PixiJS scene can be drawn this frame */
        _lmPixiActive() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            return !!(P && P.state === 'ready' && !P.lost && !this._lmGlOff());
        },
        /* canUseWebGLScene with PixiJS chosen: 0 when its cell scene may be tried, else the reason */
        _lmPixiCan() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P || P.state === 'idle' || P.state === 'loading') return this.GLW.PIXI_LOADING;
            if (P.lost) return this.GLW.LOST;
            /* the canvas backend has no GPU scene: the Canvas2D painters draw every frame (OFF, as
             * with WebGL acceleration off), PixiJS shows it through the bridge (#74 B6) */
            if (this._lmPixiBackendOf(P) === 'canvas') return this.GLW.OFF;
            /* the LM programs are GLSL on raw WebGL2: on another backend none is built (_lmPixiBuild),
             * Canvas2D draws the frame and PixiJS shows it (the #canvas bridge) */
            if (this._lmPixiBackendOf(P) !== 'webgl') return this.GLW.PIXI_TODO;
            if (P.state !== 'ready' || !P.cells) return this.GLW.NOT_READY;
            /* (jelly bodies: phase P4, canUseWebGLScene gives PIXI_TODO) */
            return 0;
        },
        /* resizeCanvas: the PixiJS screen at the canvas size and pixel ratio (it sets the same
         * backing size _lmSize did; style sizes stay resizeCanvas's) */
        _lmPixiResize() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P || !P.renderer) return;
            var w = Math.max(1, this.canvasWidth || window.innerWidth), h = Math.max(1, this.canvasHeight || window.innerHeight), d = this.dpr || 1;
            if (P.w === w && P.h === h && P.res === d) return;
            /* a resize that throws: during the adoption its owner fails it; outside it (window,
             * phone, settings) PixiJS is let go, never drawn at sizes it does not have */
            try {
                P.renderer.resize(w, h, d);
            } catch (e) {
                if (P.state === 'adopting') throw e;
                if (this._lmPixi === P) this._lmPixiFail(e);
                return;
            }
            if (this._lmPixi !== P) return;
            P.w = w;
            P.h = h;
            P.res = d;
        },
        /* _lmPixiTick: nothing of the last frame is shown */
        _lmPixiFrameStart() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P) return;
            P.frameN = (P.frameN || 0) + 1;
            P.textOwnPreparing = true;
            P.textOwnN = 0;
            P.textBadFrame = -1;
            /* (hidden as the frame draws them: _lmPxVisDefer) */
            for (var i = 0; i < P.parts.length; i++) {
                var pt = P.parts[i];
                if (pt._lmPxVis === undefined) this._lmPxVisDefer(pt);
                pt.visible = false;
            }
            if (P.fx) this._lmPixiFxFrame(P);
            if (P.land) {
                P.landN![0] = P.landN![1] = 0;
                P.landTo = 0;
            }
            /* the cell pass's meshes, rings and slot canvases of the last frame (render-pixi-text.js):
             * the ones this frame does not add again go before it is drawn (_lmPxAdd, _lmPxSettle) */
            if (P.textPool) this._lmPxRestart(P, P.textPool);
            this._lmPxFlip = false;
            if (P.layers && P.layers.text.filters) {
                P.layers!.text.filters = null;
                P.layers!.bands.filters = null;
            }
            P.inkN = (P.inkN || 0) + (P.ink || 0);
            P.ink = 0;
            P.inkClip = false;
            /* #canvas's transform is read again in the new frame (a resize to the same size resets it) */
            var ic = P.inkCtx;
            if (ic && ic._lmPxTs) {
                ic._lmPxTs.length = 0;
                ic._lmPxTv = (ic._lmPxTn = (ic._lmPxTn || 1) + 1);
            }
            /* the arenas start empty (_lmPxArena) */
            if (P.arenas) for (var an in P.arenas) this._lmPxArenaReset(P.arenas[an]);
            /* the skin arrays: made again after WebGL was off for a while (_lmGlSkinRelease) */
            if (P.skins && !this.glSkinArray && this._lmPixiActive()) this._lmPixiSkinsMake();
            P.ringN = 0;
            /* the food lists of the frame other than LM.food take meshes 1, 2, ... (drawPixiFood) */
            P.foodK = 0;
            /* big pictures not drawn for a while (render-pixi-fx.js) */
            if (P.bigTex) this._lmPixiBigTexSweep(P);
            P.ringPx = 0;
        },
        /* after renderFrame (render()): the stage drawn once; #canvas is seen through the bridge. Non-loss
         * submission failures fall back immediately to the WebGL/Canvas renderer (_lmPixiFail); context
         * loss preserves the 5 s active-frame restore timeout in _lmPixiTick */
        _lmPixiPresent() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P) return true;
            var preparedGPU = !!this._lmFrameGL;
            var wasLost = !!P.lost, lost = !!this._lmPixiPollLost(P);
            var on = !lost && this._lmPixiActive(), failed = lost && (!wasLost || preparedGPU), failure: unknown = null;
            if (on) {
                try {
                    if (P.linkFail) throw new Error(P.linkFail);
                    /* the stand-in contexts' last batches (render-pixi-fx.js, may trigger _lmTextStageFlush) */
                    if (P.fx) this._lmPixiFxClose();
                    /* the canvases of the ordered mode's cells (render-pixi-cells.js) */
                    if (P.slots) this._lmPixiSlotsSync(P as unknown as LmPixiCellState);
                    if (P.linkFail) throw new Error(P.linkFail);
                    /* all raw GL calls (label atlas, _lmTextGl, FX/slot flushes) must reset before Pixi renders */
                    if (P.rawGl) {
                        if (typeof P.renderer!.resetState === 'function') P.renderer!.resetState();
                        P.rawGl = false;
                    }
                    /* the frame's children and parts as it drew them (before the first render) */
                    this._lmPxSettle(P);
                    if (P.gridGroup) this._lmPixiGridDraw(P as unknown as LmPixiWorldState);
                    if (P.ghostMask && typeof this._lmPixiGhostMaskPresent === 'function') this._lmPixiGhostMaskPresent(P);
                    /* #canvas: only a frame that drew on it (the canvas backend: every frame) */
                    var inked = !!P.ink || this._lmPixiBackendOf(P) === 'canvas';
                    P.bridge!.sprite.visible = inked;
                    if (inked) this._lmPixiBridgeSync(P.bridge!);
                    else P.bridgeSkip = (P.bridgeSkip || 0) + 1;
                    /* the overlays modules put at #canvas's place (Practice, Replay Studio) */
                    this._lmPixiExtras(P, true);
                    if (P.textBadFrame === P.frameN) throw new Error('Pixi staged text upload failed');
                    if (P.linkFail) throw new Error(P.linkFail);
                    var cp = P as unknown as LmPixiCellState;
                    if (cp.liveClipCheckF === (P.frameN || 0) && cp.liveClipChecks) {
                        for (var ck = 0; ck < cp.liveClipChecks.length; ck++) {
                            var chk = cp.liveClipChecks[ck];
                            var srcValid = chk.kind === 'special'
                                ? (typeof this._lmPixiLiveSpecialSourceValid === 'function' && this._lmPixiLiveSpecialSourceValid(chk))
                                : (typeof this._lmPixiLiveClipSourceValid === 'function' && this._lmPixiLiveClipSourceValid(chk));
                            if (!srcValid) {
                                P.linkFail = chk.kind === 'special'
                                    ? 'B43 special source changed before GPU presentation'
                                    : 'B41 clipped source changed before GPU presentation';
                                throw new Error(P.linkFail);
                            }
                        }
                    }
                    P.renderer!.render({ container: P.stage!, clear: true });
                    if (this._lmPixiPollLost(P)) throw new Error('Pixi context lost during presentation');
                    if (P.linkFail) throw new Error(P.linkFail);
                    P.frames = (P.frames || 0) + 1;
                    P.presentErr = 0;
                } catch (e) {
                    /* #canvas is shown for this frame; non-loss submission failure hands over immediately to
                     * the WebGL renderer from the next frame on */
                    on = false;
                    failed = true;
                    failure = e;
                    P.presentErr = (P.presentErr || 0) + 1;
                    if (P.food) {
                        for (var fdi = 0; fdi < P.food.length; fdi++) {
                            var Fd = P.food[fdi];
                            if (Fd && Fd.S) Fd.S.ver = -1;
                        }
                    }
                    this._glJellyIdxCells = 0;
                } finally {
                    /* textures retired mid-frame (resize/src swap) are destroyed once the frame's sprites finished using them */
                    var cpm = P as unknown as LmPixiCellState;
                    if (cpm.liveClipChecks) cpm.liveClipChecks.length = 0;
                    cpm.liveClipCheckF = -1;
                    if (P.bigTexRetire) {
                        while (P.bigTexRetire.length) {
                            var rtx = P.bigTexRetire.pop();
                            try { if (rtx && !rtx.destroyed) rtx.destroy(true); } catch (er) { }
                        }
                    }
                }
            }
            P.textOwnPreparing = false;
            if (typeof this._lmPixiOwnRetire === 'function') this._lmPixiOwnRetire(P);
            var f = on ? 'opacity(0)' : '';
            if (this.canvas && this.canvas.style.filter !== f) this.canvas.style.filter = f;
            if (P.canvas && P.canvas.style) {
                var pd = on ? '' : 'none';
                if (P.canvas.style.display !== pd) P.canvas.style.display = pd;
            }
            /* Discard unpublished GPU and cell ownership on presentation failure or loss so the next
             * scheduled frame owns recovery, while preserving Canvas frames prepared while lost. */
            var discarded = !on && preparedGPU;
            if (discarded) {
                if (typeof this._lmPixiAbortCellScene === 'function') this._lmPixiAbortCellScene(P);
                this._lmFrameGL = false;
                this._gpuSceneActive = false;
                this._lmRingGlDone = false;
                this._foregroundCtx = null;
                this._lmPxOrd = this._lmPxSlots = false;
                this._glJellyIdxCells = 0;
                var cells = window.legendmod && window.legendmod.cells;
                if (cells) {
                    for (var i = 0; i < cells.length; i++) {
                        var c = cells[i];
                        if (!c) continue;
                        c._webglRendered = false;
                        if (c._webglCellIdx !== undefined) c._webglCellIdx = undefined;
                        if (c._webglZ !== undefined) c._webglZ = undefined;
                    }
                }
            }
            if (!on && this._lmPixi === P) this._lmPixiExtras(P, false);
            if (failed && this._lmPixi === P && !this._lmPixiPollLost(P)) this._lmPixiFail(failure);
            return !failed && !discarded;
        },
        /* A canvas a module puts right after #canvas at #canvas's z-index (the Practice overlay, the
         * Replay Studio cursor and split overlay: insertAdjacentElement('afterend')) lies, with WebGL,
         * above #canvas and gridCanvas (grid, food, sectors) and under glCanvas (cells). PixiJS draws
         * all of those in its one canvas at glCanvas's place, so such a canvas is shown in the stage
         * instead, right above the #canvas bridge (under the cells): the same order as with WebGL. Its
         * element gets filter opacity(0) (its taps, none, unchanged), given back when PixiJS does not
         * draw (on false) or a canvas leaves the page. Uploaded every frame it is there.
         * The canvases after #canvas are listed again only when its parent's children change
         * (_lmPixiExtrasList); the tests of each one stay per frame. */
        _lmPixiExtras(P, on) {
            var X = (P.extras || (P.extras = new Map<HTMLCanvasElement, LmPixiBridgeLive>())), main = this.canvas, seen: Set<HTMLCanvasElement> | null = null;
            if (on && main && main.parentNode && P.layers && P.layers.bridge) {
                var L = this._lmPixiExtrasList(main), z = main.style.zIndex, at = -1, layer = P.layers.bridge;
                for (var li = 0; li < L.length && z; li++) {
                    var c = L[li];
                    if (c === P.canvas || c === this.overlayCanvas || c === this.gridCanvas || c === this.backgroundCanvas) continue;
                    if (c.style.zIndex !== z || c.style.display === 'none' || !(c.width > 0 && c.height > 0)) continue;
                    /* not seen on the page (HUD hide sets visibility hidden on what it hides): not in the
                     * stage either */
                    if (this._lmPixiElHidden(c)) continue;
                    var E = X.get(c);
                    /* Reject external non-empty CSS filters (or filter mutations while hidden) before touching filter/stage */
                    if (E && E.filterOwned && c.style.filter !== 'opacity(0)') {
                        E.filterOwned = false;
                        E.beforeFilter = '';
                        continue;
                    }
                    if ((!E || !E.filterOwned) && c.style.filter) continue;
                    if (at < 0) at = layer.getChildIndex(P.bridge!.sprite) + 1;
                    if (!seen) seen = new Set();
                    if (!E) {
                        E = this._lmPixiBridge(c);
                        X.set(c, E);
                    }
                    if (E.sprite.parent !== layer) {
                        layer.addChildAt(E.sprite, Math.min(at, layer.children.length));
                    } else if (typeof layer.setChildIndex === 'function') {
                        var wantAt = Math.min(at, layer.children.length - 1);
                        if (layer.getChildIndex(E.sprite) !== wantAt) layer.setChildIndex(E.sprite, wantAt);
                    }
                    at++;
                    this._lmPixiBridgeSync(E);
                    E.sprite.visible = true;
                    if (!E.filterOwned) {
                        E.beforeFilter = c.style.filter || '';
                        E.filterOwned = true;
                    }
                    if (c.style.filter !== 'opacity(0)') c.style.filter = 'opacity(0)';
                    seen.add(c);
                }
            }
            if (X.size) X.forEach(function (this: DrawRender, E, c) {
                if (seen && seen.has(c)) return;
                if (E.filterOwned && c.style.filter === 'opacity(0)') c.style.filter = E.beforeFilter || '';
                E.filterOwned = false;
                E.beforeFilter = '';
                if (on || !c.parentNode) {
                    this._lmPixiBridgeFree(E);
                    X.delete(c);
                } else E.sprite.visible = false;
            }, this);
        },
        /* c's computed visibility is hidden (its own style, or inherited from a parent) */
        _lmPixiElHidden(c: HTMLCanvasElement): boolean {
            if (c.style.visibility === 'hidden') return true;
            try {
                return typeof window.getComputedStyle === 'function' && window.getComputedStyle(c).visibility === 'hidden';
            } catch (e) {
                return false;
            }
        },
        /* the canvases after main among its parent's children, in their order: listed again only when
         * those children changed (a MutationObserver on the parent: its records taken at once, so a
         * canvas put there in this frame counts in this frame) or main has another parent; without
         * MutationObserver, every frame */
        _lmPixiExtrasList(main) {
            var S: LmPixiExtrasState = this._lmPxExS || (this._lmPxExS = { main: null, par: null, obs: null, dirty: true, list: ([]) });
            var par = main.parentNode, MO = window.MutationObserver;
            if (S.main !== main || S.par !== par) {
                if (S.obs) S.obs.disconnect();
                S.obs = null;
                S.main = main;
                S.par = par;
                S.dirty = true;
                if (MO && par) {
                    S.obs = new MO(function () { S.dirty = true; });
                    S.obs.observe(par, { childList: true });
                }
            }
            if (!S.obs || S.dirty || S.obs.takeRecords().length) {
                S.dirty = false;
                var L = S.list;
                L.length = 0;
                for (var el = main.nextElementSibling; el; el = el.nextElementSibling) if (el.tagName === 'CANVAS') L.push((el) as HTMLCanvasElement);
            }
            return S.list;
        },
        /* instance (or vertex) floats per kind of the batches below */
        _lmPxStride: { line: 8, gline: 8, ring: 9, disc: 7, sdisc: 13, tri: 6, bub: 9, ann: 14, danger: 11, bglow: 4, bstrip: 10 },
        /* one mesh of a kind (depth: tested LEQUAL without writes, as the WebGL ring pass) */
        _lmPixiFxMesh(P, kind, depth) {
            var X = window.PIXI as LmPixiCellApi, st = this._lmPxStride[kind], data = new Float32Array(st * 64);
            var buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var at = function (offset: number, format: LmPixiWorldFormat) { return { buffer: buf, format: format, stride: st * 4, offset: offset, instance: kind !== 'tri' }; };
            var q: LmPixiWorldAttribute = { buffer: P.fxQuad, format: 'float32x2' }, attrs: Record<string, LmPixiWorldAttribute>, res: LmPixiCellShader['resources'] = { lmView: P.fxView }, u: LmPixiWorldUniformGroup<LmPixiFxLineUniforms> | null = null, ib: LmPixiWorldBuffer<Uint32Array> | null = null, shadowU: LmPixiWorldUniformGroup<Record<string, Float32Array>> | null = null;
            if (kind === 'line' || kind === 'gline') {
                attrs = { a_unitPos: q, a_startPos: at(0, 'float32x2'), a_endPos: at(8, 'float32x2'), a_color: at(16, 'float32x4') };
                u = new X.UniformGroup({ u_halfLineWidth: { value: 1, type: 'f32' }, u_dashed: { value: 0, type: 'i32' }, u_dashLength: { value: 1, type: 'f32' }, u_gapLength: { value: 0, type: 'f32' },
                    u_lmHw: { value: 1, type: 'f32' } });
                res.lmLine = u;
            } else if (kind === 'ring') {
                attrs = { a_unitPos: q, a_center: at(0, 'float32x2'), a_radius: at(8, 'float32'), a_inner: at(12, 'float32'), a_color: at(16, 'float32x4'), a_z: at(32, 'float32') };
            } else if (kind === 'disc') {
                attrs = { a_unitPosition: q, i_center: at(0, 'float32x2'), i_radius: at(8, 'float32'), i_color: at(12, 'float32x4') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'sdisc') {
                attrs = { a_unitPos: q, a_center: at(0, 'float32x2'), a_radius: at(8, 'float32'), a_color: at(12, 'float32x4'), a_blur: at(28, 'float32'), a_grad: at(32, 'float32x3'), a_gradA: at(44, 'float32x2') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'bub') {
                attrs = { a_unitPos: q, a_bubbleCenter: at(0, 'float32x2'), a_radius: at(8, 'float32'), a_gradDir: at(12, 'float32x2'), a_color: at(20, 'float32x4') };
            } else if (kind === 'ann') {
                attrs = { a_unitPos: q, a_center: at(0, 'float32x2'), a_radii: at(8, 'float32x2'), a_gradR: at(16, 'float32x2'), a_c0: at(24, 'float32x4'), a_c1: at(40, 'float32x4') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'danger') {
                attrs = { a_unitPos: q, a_rect: at(0, 'float32x4'), a_safe: at(16, 'float32x3'), a_color: at(28, 'float32x4') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'bglow') {
                attrs = { a_unitPos: q, a_rect: at(0, 'float32x4') };
                var bSpec: Record<string, { value: Float32Array; type: string }> = {
                    u_border: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_shadow: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_len0: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_len1: { value: new Float32Array(4), type: 'vec4<f32>' }
                };
                for (var bi = 0; bi < 8; bi++) bSpec['u_seg' + bi] = { value: new Float32Array(4), type: 'vec4<f32>' };
                shadowU = new X.UniformGroup(bSpec);
                res = { lmDisc: P.fxDisc, lmBorder: shadowU };
            } else if (kind === 'bstrip') {
                /* #74 O8: the polyline border glow strips (_lmGlslBorderStrip), up to 64 segments */
                attrs = { a_unitPos: q, a_a: at(0, 'float32x4'), a_b: at(16, 'float32x4'), a_range: at(32, 'float32x2') };
                shadowU = new X.UniformGroup({
                    u_border: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_shadow: { value: new Float32Array(4), type: 'vec4<f32>' },
                    u_segs: { value: new Float32Array(256), type: 'vec4<f32>', size: 64 }
                });
                res = { lmDisc: P.fxDisc, lmBorder: shadowU };
            } else {
                attrs = { a_position: at(0, 'float32x2'), a_color: at(8, 'float32x4') };
                ib = new X.Buffer({ data: new Uint32Array(64), usage: X.BufferUsage.INDEX | X.BufferUsage.COPY_DST });
            }
            var geom = new X.Geometry(ib ? { attributes: attrs, indexBuffer: ib, topology: 'triangle-list' } : { attributes: attrs, topology: 'triangle-strip' });
            if (!ib) geom.instanceCount = 0;
            var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: P.fxProg[kind], resources: res }) });
            /* every program writes straight (non-premultiplied) colour: the Canvas2D blend */
            m.blendMode = 'normal-npm';
            var s = X.State.for2d();
            if (depth) {
                s.depthTest = true;
                s.depthMask = false;
            }
            m.state = s;
            m.label = 'lm-fx-' + kind;
            m.visible = false;
            return { kind: kind, key: 0, into: null, n: 0, data: data, buf: buf, geom: geom, mesh: m, u: u, shadowU: shadowU, ib: ib, idx: ib ? ib.data : null };
        },
        /* the next batch of a kind in this layer's pool for this frame */
        _lmPixiFxBatch(Ly, kind) {
            var P = this._lmPixi as LmPixiState & LmPixiFxBatchState, pool = Ly.pools[kind] || (Ly.pools[kind] = []), k = Ly.used[kind] || 0;
            Ly.used[kind] = k + 1;
            this._lmPixiFxView(P);
            var batch = pool[k];
            if (!batch) {
                batch = pool[k] = this._lmPixiFxMesh(P, kind, false);
                batch.pooled = true;
            }
            return batch;
        },
        /* this frame's camera in the shared view uniforms (once per frame) */
        _lmPixiFxView(P) {
            var f = this._glSkinFrame || 0, W = this.canvasWidth || 1, H = this.canvasHeight || 1;
            var cw = (P.canvas && P.canvas.width) || W;
            // Numeric snapshot: this check runs on every FX batch lookup.
            // Avoid constructing a camera-key string for unchanged uniforms.
            var cam = P.fxViewCam;
            if (P.fxViewAt === f && cam && cam.x === this.camX && cam.y === this.camY &&
                cam.scale === this.scale && cam.w === W && cam.h === H && cam.cw === cw) return;
            if (!cam || typeof cam !== 'object') cam = P.fxViewCam = {} as LmPixiFxCamera;
            P.fxViewAt = f;
            cam.x = this.camX; cam.y = this.camY; cam.scale = this.scale;
            cam.w = W; cam.h = H; cam.cw = cw;
            var s = this.scale || 1, sx = 2 * s / W, sy = 2 * s / H, px = s * (cw / W);
            var u = P.fxView.uniforms, v = P.fxDisc.uniforms;
            u.u_viewCenter[0] = v.u_viewCenter[0] = this.camX;
            u.u_viewCenter[1] = v.u_viewCenter[1] = this.camY;
            u.u_viewScale[0] = v.u_viewScale[0] = sx;
            u.u_viewScale[1] = v.u_viewScale[1] = sy;
            v.u_pad = 1 / px;
            v.u_px = px;
            P.fxView.update();
            P.fxDisc.update();
            var uf = P.fxViewF.uniforms, vf = P.fxDiscF.uniforms;
            uf.u_viewCenter[0] = vf.u_viewCenter[0] = this.camX;
            uf.u_viewCenter[1] = vf.u_viewCenter[1] = this.camY;
            uf.u_viewScale[0] = vf.u_viewScale[0] = sx;
            uf.u_viewScale[1] = vf.u_viewScale[1] = -sy;
            vf.u_pad = 1 / px;
            vf.u_px = px;
            P.fxViewF.update();
            P.fxDiscF.update();
        },
        /* Track low-use windows only for oversized, private FX batches. A
         * sweep at frame start also covers batches not used again after a burst. */
        _lmPixiFxUsage(b, frame, n) {
            var st = this._lmPxStride[b.kind], capacity = b.data.length / st;
            if (capacity < 256 && (!b.idx || b.idx!.length < 256)) {
                b.trimAt = undefined;
                b.trimPeak = 0;
                return;
            }
            var capChanged = b.trimData !== b.data.length || b.trimIndex !== (b.idx ? b.idx!.length : 0);
            if (b.trimAt === undefined || frame < b.trimAt || capChanged ||
                n > capacity / 4 || (b.idx && n > b.idx!.length / 4)) {
                b.trimAt = frame;
                b.trimPeak = n <= capacity / 4 && (!b.idx || n <= b.idx!.length / 4) ? n : 0;
            } else b.trimPeak = Math.max(b.trimPeak || 0, n);
            b.trimData = b.data.length;
            b.trimIndex = b.idx ? b.idx!.length : 0;
        },
        _lmPixiFxTrim(b, frame) {
            var st = this._lmPxStride[b.kind], capacity = b.data.length / st;
            if (capacity < 256 && (!b.idx || b.idx!.length < 256)) return;
            // Do not count unsubmitted capacity growth as idle time.
            if (b.trimAt === undefined || b.trimData !== b.data.length || b.trimIndex !== (b.idx ? b.idx!.length : 0) || frame < b.trimAt) {
                this._lmPixiFxUsage(b, frame, 0);
                return;
            }
            if (frame - b.trimAt < 600) return;
            var target = Math.max(64, (b.trimPeak || 0) * 2);
            var data: Float32Array | null = null, idx: Uint32Array | null = null;
            var changedV = false, changedI = false;
            try {
                if (capacity >= 256 && target <= capacity / 2) data = new Float32Array(target * st);
                if (b.ib && b.idx && b.idx!.length >= 256 && target <= b.idx!.length / 2) {
                    idx = new Uint32Array(target);
                    for (var i = 0; i < idx.length; i++) idx[i] = i;
                }
                if (data) { b.buf.data = data; b.data = data; changedV = true; }
                if (idx) { b.ib!.data = idx; b.idx = idx; changedI = true; }
            } catch (e) {
                // Buffer.data can assign before emitting a throwing listener.
                if (data && b.buf.data === data) { b.data = data; changedV = true; }
                if (idx && b.ib!.data === idx) { b.idx = idx; changedI = true; }
            }
            if (changedV || changedI) {
                try { this._lmPxUnloadPrivateBuffers(b.geom, changedV ? b.buf : null, changedI ? b.ib : null); }
                catch (e) { }
            }
            b.trimAt = frame;
            b.trimPeak = 0;
            b.trimData = b.data.length;
            b.trimIndex = b.idx ? b.idx!.length : 0;
        },
        /* a closed batch to the GPU: its instances (or triangles: an index list 0..n) and counts */
        _lmPixiFxSubmit(b) {
            /* in a group (a texture): the y flipped view */
            var P = this._lmPixi as LmPixiState & LmPixiFxBatchState, res = b.mesh.shader.resources, fl = !!b.into, key = res.lmDisc ? 'lmDisc' : 'lmView';
            var want = key === 'lmDisc' ? (fl ? P.fxDiscF : P.fxDisc) : (fl ? P.fxViewF : P.fxView);
            if (res[key] !== want) res[key] = want;
            var st = this._lmPxStride[b.kind], n = b.n;
            if (b.buf.data !== b.data) b.buf.data = b.data;
            else b.buf.update(n * st * 4);
            if (b.ib) {
                if (b.idx!.length < n) {
                    var g = new Uint32Array(Math.max(n, b.idx!.length * 2));
                    for (var i = 0; i < g.length; i++) g[i] = i;
                    b.idx = g;
                    b.ib.data = g;
                } else if (b.idx![b.idx!.length - 1] !== b.idx!.length - 1) {
                    for (var j = 0; j < b.idx!.length; j++) b.idx![j] = j;
                    b.ib.update();
                }
                b.geom.indexCount = n;
            } else b.geom.instanceCount = n;
            if (b.pooled && (b.trimAt !== undefined || b.data.length >= st * 256 ||
                (b.idx && b.idx!.length >= 256))) this._lmPixiFxUsage(b, P.frameN || 0, n);
            if (b.u) {
                /* line: the quad a device pixel wider than the stroke on each side, the stroke's half
                 * width in quad units (_lmPixiCanvasLine); gline: as the WebGL line batch */
                var u = b.u.uniforms, pad = b.kind === 'line' ? 1 / ((this.scale || 1) * (this._lmPixi!.canvas.width / this.canvasWidth || 1)) : 0;
                u.u_halfLineWidth = b.key + pad;
                u.u_lmHw = b.key / (b.key + pad);
                b.u.update();
            }
        },
        /* where Canvas2D puts text of this align and baseline, from the centred text on the
         * alphabetic baseline the label rasterizer draws: the offset in raster pixels (text metrics
         * of the font, cached); null (not cached) while there is no 2D context or the metrics are
         * missing or not finite */
        _lmPixiTextOff(t, font, align, base) {
            var m = this._lmPxOff || (this._lmPxOff = new Map()), key = t + '\u0001' + font + '\u0001' + align + '\u0001' + base;
            /* offsets measured with an older font revision (a fallback font, runtime-globals.js)
             * are dropped once: only offsets, no texture */
            var rev = window._lmFontRev || 0;
            if (this._lmPxOffRev !== rev) {
                m.clear();
                this._lmPxOffRev = rev;
            }
            var v = m.get(key);
            if (v) return v;
            var c = this._textCtx;
            if (!c) return null;
            /* x: from this align to the centred text, y: from this baseline down to the alphabetic
             * one, in raster pixels */
            var x, y;
            try {
                c.font = font;
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
                var a = c.measureText(t);
                c.textAlign = align;
                c.textBaseline = base;
                var b = c.measureText(t);
                x = a.actualBoundingBoxLeft - b.actualBoundingBoxLeft;
                y = a.actualBoundingBoxAscent - b.actualBoundingBoxAscent;
            } finally {
                /* the shared label context stays centred on the alphabetic baseline */
                c.textAlign = 'center';
                c.textBaseline = 'alphabetic';
            }
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            v = [x, y];
            if (m.size > 1024) m.clear();
            m.set(key, v);
            return v;
        }
    });
    window._lmCore_render_pixi_init = true;
})();
