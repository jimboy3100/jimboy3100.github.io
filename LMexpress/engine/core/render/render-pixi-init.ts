/* PixiJS initialization: renderer ownership, context loss, draw arenas, Canvas2D bridge and presentation. */
(function () {
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        _lmPixiRefreshSpecialMaxTextureSize(P: LmPixiInitState): void {
            P.specialMaxTextureSize = 0;
            try {
                var gl = P.gl;
                if (gl && !this._lmRawGlLost(gl)) {
                    var n: unknown = this._lmRawGlMaxTex(gl);
                    if (typeof n === 'number' && Number.isSafeInteger(n) && n > 0) {
                        P.specialMaxTextureSize = n;
                    }
                }
            } catch (e) {
                P.specialMaxTextureSize = 0;
            }
        },
        /* The renderer is the setting renderBackend (Settings > Animation "Renderer"), with ?renderer=
         * over it for one page (lmRenderBackendPref, render-backend-pref.js). PixiJS is the only game renderer
         * (#74 R): auto (the default) and webgl are PixiJS WebGL2, webgpu PixiJS WebGPU first (opt-in),
         * canvas (also ?renderer=pixi-canvas) PixiJS's canvas backend (#74 B6).
         *
         * PixiJS (LMexpress/vendor/pixi-8.23.0.min.js) is loaded by the feature loader (L.load('pixi'))
         * on a hidden canvas of its own: the backends of _lmPixiChain in order (on a device without
         * WebGL2, _lmGl2Ok, the canvas backend in the place of PixiJS WebGL2). Its load starts in
         * setCanvas (_lmPixiBoot, #74 B3): the Canvas2D painters draw the frames on #canvas until
         * PixiJS is adopted (_lmPixiAdopt, as soon as its async init is done). The PixiJS canvas is
         * glCanvas (base z + 3, pointer-events none, so taps still reach #canvas; the shake, join
         * entrance and sizing treat it as the GPU world layer). If a backend cannot run (its init
         * throws or times out, no WebGL2, a lost context not restored within 5 s of shown frames, a
         * failed present) it is made once more, then the next backend of the chain is tried
         * (_lmPixiFail); the chain always ends with the canvas backend, and the Canvas2D painters draw
         * meanwhile and after it (also when the library itself does not load). A change of the
         * setting goes to its backend at the next frame (_lmPixiTick, _lmPixiDrop).
         *
         * One stage, in the page's layer order (the background picture stays on backgroundCanvas, under it): the
         * grid layers (grid and
         * Expanding Land land, helper rings, food, land debris, premultiplied; a frame with rings
         * or land on a multisampled canvas: through one render texture, render-pixi-world.js), sectors,
         * borders and virus ranges (map, render-pixi-fx.js), the opponent bubbles (help), ghosts and
         * viewports (under), the bridge (a sprite of
         * #canvas: what is still drawn on it, uploaded only in a frame that drew on it; #canvas itself
         * then has filter opacity(0), which keeps its pointer events; above it the overlays modules put
         * at #canvas's place, _lmPixiExtras), the opponent bands and cells
         * (render-pixi-cells.js), the labels and marks (render-pixi-text.js), what Canvas2D drew over
         * the cells (render-pixi-fx.js), then the overlay (top: overlayCanvas, a 2D canvas off the page,
         * _lmPixiOverlay). The stage is drawn once per frame, after renderFrame (render(), _lmPixiPresent).
         *
         * PIXI is only read inside methods, never at load time.
         */
        /* the vendored PixiJS bundle (public forever: the version in its name) and its PIXI.VERSION */
        _lmPixiVer: '8.23.0',
        _lmPixiUrl: 'https://www.legendmod.ml/LMexpress/vendor/pixi-8.23.0.min.js',
        /* The PixiJS backends this page tries, in order (render README, PixiJS): PixiJS WebGL2 by
         * default (auto, webgl); webgpu (opt-in until WebGPU measurably wins: the setting by import,
         * or ?renderer=webgpu / =pixi-webgpu for one page, not in the menu) tries WebGPU first; canvas
         * (?renderer=canvas or =pixi-canvas) the canvas backend alone (#74 B6: the Canvas2D painters
         * draw the frame on #canvas, PixiJS shows it). A device without WebGL2 (WebGL1 only, or none:
         * _lmGl2Ok) has the canvas backend in the place of PixiJS WebGL2. The canvas backend always
         * ends the chain; after it the Canvas2D painters draw (_lmPixiFail). */
        _lmPixiChain(): LmPixiBackendKind[] {
            var b = lmRenderBackendPref();
            if (b === 'canvas') return ['canvas'];
            var gl: LmPixiBackendKind = this._lmGl2Ok() ? 'webgl' : 'canvas';
            var C: LmPixiBackendKind[] = b === 'webgpu' ? ['webgpu', gl] : [gl];
            if (gl !== 'canvas') C.push('canvas');
            return C;
        },
        /* the backend of the next PixiJS candidate ('' once the chain is used up) */
        _lmPixiKind(): LmPixiBackendKind | '' {
            return this._lmPixiChain()[this._lmPixiStep || 0] || '';
        },
        /* the backend a PixiJS state was made for (a state made before backends had kinds: WebGL2) */
        _lmPixiBackendOf(P: LmPixiState): LmPixiBackendKind {
            var k = P['backend'] || P['kind'];
            return k === 'webgpu' || k === 'canvas' ? k : 'webgl';
        },
        /* the renderer setting changed (app-menu.js; it decides from now on, over this page's
         * ?renderer=: lmRenderBackendPref(true)): the chain starts again, also after a failure;
         * _lmPixiTick goes to its first backend (_lmPixiRechain: a PixiJS of another backend is let go) */
        _lmPixiSettingChanged() {
            this._lmPixiOff = false;
            this._lmPixiStep = 0;
            this._lmPixiRebuilt = false;
            this._lmPixiRetryAt = 0;
            this._lmPixiRechain = true;
        },
        /* setCanvas at boot (#74 B3): a backend of _lmPixiChain to try: its hidden canvas is added
         * and its load starts now (true). The Canvas2D painters (those of the canvas backend) draw
         * the frames until PixiJS is adopted (_lmPixiAdopt, at once when its init is done). The page's
         * layers are set up (_lmPixiLayers): every adopted backend gets their z order and sizes. */
        _lmPixiBoot(): boolean {
            this._lmPixiLayers = true;
            if (this._lmPixi || this._lmPixiWait || !this._lmPixiKind()) return false;
            if (!this._lmPixiSetCanvas()) return false;
            this._lmPixiStart();
            return true;
        },
        /* WebGL2 here (the LM shaders need it): PixiJS had a WebGL context, lost since (_lmGlLost;
         * remembered, so the backend chain stays the same), else a scratch canvas is asked once per
         * page and let go at once */
        _lmGl2Ok() {
            if (this._lmGlLost) return (this._lmGl2Has = true);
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
        /* Every frame (_lmGlFrameStart): the backend the player wants. The renderer setting changed
         * (_lmPixiRechain): a PixiJS drawing or waiting on another backend than the first of the new
         * chain is let go (the Canvas2D painters draw until the new one is adopted). PixiJS active:
         * failed when its context was lost and not restored within 5 s of frames (frames stop while a
         * phone app or tab is in the background: that time is not counted); else its frame start.
         * Waiting: loaded, adopted at the start of the first frame after its init (or at once). now:
         * performance.now() of the frame (monotonic: a wall-clock change never stalls the 5 s loss
         * wait or the retry). */
        _lmPixiTick(now) {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            var W = this._lmPixiWait as LmPixiInitState | null | undefined;
            if (this._lmPixiRechain) {
                this._lmPixiRechain = false;
                var want = this._lmPixiKind();
                if (P && this._lmPixiBackendOf(P) !== want) {
                    this._lmPixiDrop();
                    P = null;
                } else if (W && this._lmPixiBackendOf(W) !== want) {
                    this._lmPixiWaitEnd(W);
                    W = null;
                }
            }
            if (P) {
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
            W = this._lmPixiWait as LmPixiInitState | null | undefined;
            /* a failed backend is made again (or the next one tried) _lmPixiRetryMs of frames after
             * its failure (_lmPixiFail); the Canvas2D painters draw meanwhile */
            if (this._lmPixiOff && this._lmPixiRetryAt && !W) {
                if (this._lmPixiRetryAt < 0) this._lmPixiRetryAt = now + this._lmPixiRetryMs;
                else if (now >= this._lmPixiRetryAt) {
                    this._lmPixiRetryAt = 0;
                    if (this._lmPixiKind()) this._lmPixiOff = false;
                }
            }
            if (this._lmPixiOff) {
                if (W) this._lmPixiWaitEnd(W);
                return;
            }
            /* An abandoned GPU init cannot be cancelled by Pixi. It must not hold
             * a new GPU choice forever, nor permit an unlimited number of GPU inits.
             * Continue at the existing Canvas backend while the old flight is retained. */
            var oldFlight = this._lmPixiInitFlight as LmPixiInitState | null | undefined;
            if (oldFlight && (oldFlight.timedOut || oldFlight.state === 'off' || oldFlight.state === 'failed') &&
                this._lmPixiKind() !== 'canvas' && this._lmPixiKind() &&
                (!W || W.state === 'idle')) {
                var canvasStep = this._lmPixiChain().indexOf('canvas');
                if (canvasStep >= 0) {
                    if (W) { this._lmPixiWaitEnd(W); W = null; }
                    this._lmPixiStep = canvasStep;
                    this._lmPixiRebuilt = false;
                }
            }
            if (!W) {
                /* the next backend of the chain (none left: the Canvas2D painters draw for the page) */
                var nk = this._lmPixiKind();
                if (!nk || this._lmPixiFlightBlocks(null, nk)) return;
                if (!this._lmPixiSetCanvas()) return;
                W = this._lmPixiWait as LmPixiInitState;
            }
            if (W.state === 'idle') this._lmPixiStart();
            if (W.state === 'made') {
                this._lmPixiAdopt(W);
                if (this._lmPixi === W) this._lmPixiFrameStart();
            }
        },
        /* load PixiJS and make the renderer of the waiting candidate's backend on its canvas (async);
         * a failure goes on in the failure chain (_lmPixiFail). Made, it is adopted at once (the
         * Canvas2D painters drew until then). */
        _lmPixiStart() {
            var P = this._lmPixiWait as LmPixiInitState | null | undefined, self = this;
            if (!P || P!.state !== 'idle') return P ? P!.promise : this._lmPixi ? (this._lmPixi as LmPixiInitState).promise : null;
            if (self._lmPixiFlightBlocks(P!, self._lmPixiBackendOf(P!))) return null;
            P!.state = 'loading';
            var L = window._lmLoader, ver = self._lmPixiVer, theirs = window.PIXI as LmPixiApi;
            var clearT = function (k: 'loadTimer' | 'initTimer') {
                if (P![k] && typeof clearTimeout === 'function') clearTimeout(P![k]!);
                P![k] = 0;
            };
            var stale = function () { return self._lmPixiWait !== P; };
            var disposeCand = function () { self._lmPixiDisposeInit(P!); };
            var settle = function () {
                P!.initPending = false;
                if (self._lmPixiInitFlight === P) self._lmPixiInitFlight = null;
                if (self._lmPixiCanvasFlight === P) self._lmPixiCanvasFlight = null;
            };
            /* a PIXI already on the page (a userscript's) is used only when it is our version; another
             * one is left as it is: loading ours would replace window.PIXI under it, and the render-pixi
             * files read window.PIXI. The Canvas2D painters draw then (render README, PixiJS) */
            var load = theirs ? (theirs.VERSION === ver ? Promise.resolve() :
                Promise.reject(new Error('another PixiJS on the page (' + String(theirs.VERSION).slice(0, 24) + '), not ' + ver))) :
                (L && typeof L.load === 'function' ? L.load('pixi', self._lmPixiUrl) : Promise.reject(new Error('no script loader')));
            /* the library not loaded within 15 s (a request that stalls): let go (P.timedOut: no
             * PixiJS backend can run, the Canvas2D painters draw: _lmPixiFail) */
            P!.loadTimer = setTimeout(function () {
                if (self._lmPixiWait === P && P!.state === 'loading') {
                    P!.timedOut = true;
                    self._lmPixiFail(new Error('PixiJS not loaded within 15 s'));
                }
            }, 15000);
            P!.promise = load.then(function () {
                var _fzPi0 = window.clientProfiler && window.clientProfiler.freeze, _fzPi0Tok = 0;
                try { if (_fzPi0 && (_fzPi0.diagnosticOnly || _fzPi0.on) && _fzPi0.enterScope) _fzPi0Tok = _fzPi0.enterScope(48, 0); } catch (eSc) { }
                try {
                    clearT('loadTimer');
                    if (stale()) return null;
                    var X = window.PIXI as LmPixiApi;
                    if (X && X.VERSION !== ver) throw new Error('PIXI ' + String(X.VERSION).slice(0, 24) + ' on the page, not ' + ver);
                    if (!X || typeof X.WebGLRenderer !== 'function') throw new Error('PIXI has no WebGLRenderer');
                    /* the library is there: a failure from here on is the backend's (_lmPixiFailStep) */
                    P!.libOk = true;
                    return self._lmPixiCreate(P!, X, stale);
                } finally { try { if (_fzPi0Tok && _fzPi0 && _fzPi0.leaveScope) _fzPi0.leaveScope(_fzPi0Tok); } catch (eScEnd) { } }
            }).then(function (R) {
                var _fzPi1 = window.clientProfiler && window.clientProfiler.freeze, _fzPi1Tok = 0;
                try { if (_fzPi1 && (_fzPi1.diagnosticOnly || _fzPi1.on) && _fzPi1.enterScope) _fzPi1Tok = _fzPi1.enterScope(48, 0); } catch (eSc) { }
                try {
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
                    try { var ca = R.gl && self._lmRawGlAttribs(R.gl); if (ca && typeof ca.antialias === 'boolean') P!.aaGot = ca.antialias; } catch (e) { }
                    P!.state = 'made';
                    self._lmPixiAdopt(P!);
                    return R;
                } finally { try { if (_fzPi1Tok && _fzPi1 && _fzPi1.leaveScope) _fzPi1.leaveScope(_fzPi1Tok); } catch (eScEnd) { } }
            }).catch(function (e) {
                clearT('loadTimer');
                clearT('initTimer');
                settle();
                disposeCand();
                if (self._lmPixiWait !== P && self._lmPixi !== P) return;
                self._lmPixiFail(e);
            });
            return P!.promise;
        },
        /* The renderer of P's backend on P's canvas, not yet checked (_lmPixiBackendBad); null when
         * it is no longer wanted. WebGL2: the LM shaders use sampler2DArray, so the context is made
         * here with the attributes PixiJS asks for, and without WebGL2 no WebGL1, WebGPU or canvas
         * renderer is built first only to be destroyed (autoDetectRenderer did).
         * Anti-aliasing (glAntialias) is read when the context is made, not when the library load
         * began (#270 GFX-03: a change while PixiJS or the WebGPU adapter loads is the one used);
         * P.aa records what was asked (lmGlAAState: a later change needs a reload while it differs). */
        _lmPixiCreate(P: LmPixiInitState, X: LmPixiApi, stale: () => boolean): Promise<LmPixiInitRenderer | null> | null {
            if (stale()) return null;
            var self = this;
            var askAA = function () { return (P.aa = defaultmapsettings.glAntialias !== false); };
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
                        canvas: P.canvas, width: z.width, height: z.height, resolution: z.resolution, autoDensity: false, antialias: askAA(),
                        backgroundAlpha: 0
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
                    canvas: P.canvas, width: zc.width, height: zc.height, resolution: zc.resolution, autoDensity: false, antialias: askAA(),
                    backgroundAlpha: 0
                }).then(function () { return C; });
            }
            var ctx = P.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: askAA(), stencil: true, preserveDrawingBuffer: false, powerPreference: 'default' });
            if (!ctx) throw new Error('no WebGL2 context');
            P.initContext = ctx;
            var R = new X.WebGLRenderer();
            this._lmPixiInitBegin(P, R);
            return R.init({
                context: ctx, canvas: P.canvas,
                width: Math.max(1, this.canvasWidth || window.innerWidth), height: Math.max(1, this.canvasHeight || window.innerHeight),
                resolution: this.dpr || 1, autoDensity: false, antialias: P.aa === true,
                backgroundAlpha: 0, premultipliedAlpha: true, preserveDrawingBuffer: false
            }).then(function () { return R; });
        },
        /* One active init normally. An abandoned GPU init must not block the
         * independent Canvas backend, and vice versa. Keep both reservations
         * until their actual promises settle; a Canvas fallback must not overwrite
         * a hung GPU reservation and permit repeated unbounded GPU allocations. */
        _lmPixiFlightBlocks(P: LmPixiInitState | null, kind: LmPixiBackendKind | ''): boolean {
            var gpu = this._lmPixiInitFlight as LmPixiInitState | null | undefined;
            var canvas = this._lmPixiCanvasFlight as LmPixiInitState | null | undefined;
            var own = kind === 'canvas' ? canvas : gpu, other = kind === 'canvas' ? gpu : canvas;
            if (own && own !== P) return true;
            return !!other && other !== P && !other.timedOut && other.state !== 'off' && other.state !== 'failed';
        },
        /* R's init starts: it is P's candidate (disposed only after its init settled) and the one
         * init in flight. Not done within 15 s of the first call (null: the WebGPU probe before R,
         * only the clock started): _lmPixiFail, timed out (the canvas backend next, _lmPixiFailStep) */
        _lmPixiInitBegin(P: LmPixiInitState, R: LmPixiInitRenderer | null) {
            var self = this;
            if (R) P.initCandidate = R;
            P.initPending = true;
            if (this._lmPixiBackendOf(P) === 'canvas') this._lmPixiCanvasFlight = P;
            else this._lmPixiInitFlight = P;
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
            return !g || this._lmRawGlLost(g);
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
        /* PixiJS takes over from the Canvas2D painters (its init done, or the start of a frame): the
         * caches of what lived in a GPU context (skin layers, label atlas, text textures) start
         * empty, and the PixiJS canvas is glCanvas, with the layers' z order and sizes set as
         * setCanvas and resizeCanvas set them. A stage that cannot be built: _lmPixiFail (the
         * failure chain). */
        _lmPixiAdopt(P) {
            if (this._lmPixiWait !== P || P.state !== 'made' || !P.renderer) return;
            /* preflight: the candidate's context and its canvas beside #canvas (a candidate that lost
             * them is let go, nothing retired) */
            try {
                if (this._lmPixiCtxGone(P)) throw new Error('PixiJS context unavailable before adoption');
                if (!this.canvas || !this.canvas.parentNode || P.canvas.parentNode !== this.canvas.parentNode)
                    throw new Error('PixiJS canvas is no longer attached to the game');
            } catch (e) {
                this._lmPixiFail(e);
                return;
            }
            /* the stage is built on the shared caches: P owns the failure (_lmPixiFail drops it, the
             * failure chain goes on) before the caches are reset; it stays hidden and not ready
             * until its stage and size are done */
            this._lmPixiWait = null;
            this._lmPixi = P;
            P.state = 'adopting';
            P.canvas.style.display = 'none';
            /* an error of the cache reset refuses the adoption afterwards */
            var firstError: unknown = null;
            try { this._lmPixiCachesReset(); } catch (e) {
                firstError = e || new Error('PixiJS adoption cleanup failed');
            }
            /* the program cache names the context that went away */
            this._lmGlStMain = null;
            this.pixiCanvas = this.glCanvas = P.canvas;
            try {
                if (firstError) throw firstError;
                this._lmPixiBuild(P);
                P.w = P.h = P.res = 0;
                /* the layers' z order and sizes, as setCanvas and resizeCanvas set them for glCanvas (a
                 * page whose layers setCanvas did not set up, a test page: its sizes as they are) */
                if (this._lmPixiLayers) {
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
                /* #121: a PixiJS renderer was adopted (user timing mark; again only after a rebuild) */
                try { performance.mark('lm:renderer-ready'); } catch (eMark) { }
            } catch (e) {
                if (this._lmPixi === P) this._lmPixiFail(e);
            }
        },
        /* the caches of what lived in the GPU context that goes away: skin layers and upload program,
         * label atlas, text and mass textures (as after a lost context); skin jobs queued for it are
         * dropped (_lmGlGen) */
        _lmPixiCachesReset() {
            this._lmGlGen = (this._lmGlGen || 0) + 1;
            if (typeof this._lmSkinRetireJobs === 'function') this._lmSkinRetireJobs();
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
        /* Dispose pending candidate & never-adopted waiting context only after async settlement */
        _lmPixiDisposeInit(P: LmPixiInitState) {
            if (!P || P.initPending) return;
            var R = P.initCandidate, gl = P.initContext;
            P.initCandidate = null;
            P.initContext = null;
            try { if (R && typeof R.destroy === 'function') R.destroy(); } catch (e) { }
            try { if (gl && !this._lmRawGlLost(gl)) this._lmRawGlRelease(gl); } catch (e) { }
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
                if (e.u && e.u.buffer) add(bufs, e.u.buffer);
                if (e.shadowU && e.shadowU.buffer) add(bufs, e.shadowU.buffer);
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
            if (P.elFood) { pool(P.elFood); add(shaders, P.elFood.sh0); add(shaders, P.elFood.sh3); }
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
            /* #222: the 3D Graphics variants (the nick program's run and its arena's geometry too, the food
             * program with the programs below), their raw programs still linking and the orientation
             * streams (each once: Sets) */
            var food3 = P.lm3d ? P.lm3d.food : null, picture3 = P.lm3d ? P.lm3d.picture : null;
            if (P.lm3d) {
                add(shaders, P.lm3d.cell); add(shaders, P.lm3d.jelly); add(shaders, P.lm3d.cell0); add(shaders, P.lm3d.jelly0); add(shaders, P.lm3d.text);
                run(P.lm3d.textRun);
                /* (the nick's uniform group: PixiJS has no destroy for it; a buffer made for it goes, L3D-R06) */
                var tub = P.lm3d.textU ? P.lm3d.textU.buffer : null;
                if (tub) add(bufs, tub);
                if (P.lm3d.links && P.gl) this._lmVariantUnlink(P.lm3d as LmPixiSphere, P.gl);
            }
            /* #225: the links started ahead of the first draws and not handed to PixiJS yet */
            if (P.warm) this._lmPixiWarmEnd(P);
            /* (the food meshes' shaders of both programs, the runs' pairs) */
            each(P.food, function (f) { add(shaders, f.sh0); add(shaders, f.sh3); });
            each(P.foodSh, function (s) { add(shaders, s); });
            each(P.foodSh3, function (s) { add(shaders, s); });
            add(bufs, P.cellOri);
            if (P.jellyFill) add(bufs, P.jellyFill.ori);
            P.lm3d = null;
            P.cellOri = null;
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
            var sphere = P.removedSphere;
            if (sphere) {
                each(sphere.slots, function (slot) { mesh(slot.mesh); add(bufs, slot.u.buffer); });
                if (sphere.links && P.gl) this._lmVariantUnlink(sphere, P.gl);
            }
            var rVirus = P.removedVirus;
            if (rVirus) {
                each(rVirus.slots, function (slot) {
                    mesh(slot.fillMesh);
                    mesh(slot.strokeMesh);
                    add(shaders, slot.fillSh);
                    add(shaders, slot.strokeSh);
                    geom(slot.geom);
                    add(bufs, slot.u.buffer);
                });
                add(bufs, rVirus.pass0 && rVirus.pass0.buffer);
                add(bufs, rVirus.pass1 && rVirus.pass1.buffer);
                if (rVirus.links && P.gl) this._lmVariantUnlink(rVirus, P.gl);
            }
            var gm = P.ghostMask;
            if (gm) {
                gm.readyFrame = -1;
                if (gm.maskB) pool(gm.maskB);
                add(shaders, gm.maskSh0); add(shaders, gm.maskSh3);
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
            /* LIFE-PIXI-SOAK: P's GlPrograms (its shaders' ones, kept by Shader.destroy(false), and its program tables), each destroyed once */
            var progs = new Set<unknown>([P['foodProg'], food3, picture3, P['landProg'], P.textProg, P.textOwnProg, gm && gm.hProg, gm && gm.fProg].concat(P.fxProg ? Object.values(P.fxProg) : [], Array.isArray(P['ringProg']) ? P['ringProg'] : []));
            shaders.forEach(function (s) { if ('glProgram' in s) progs.add(s.glProgram); });
            if (sphere) progs.add(sphere.prog);
            if (rVirus) progs.add(rVirus.prog);
            P.removedSphere = null;
            P.removedSphereBad = undefined;
            P.removedVirus = null;
            P.removedVirusBad = undefined;
            /* DLM-R09: the cell shadow pass's virus picture program, which no shader holds until its first
             * picture quad (a glow-only or virus-free pass never makes one) */
            var shPass = (P as unknown as LmPixiCellState).shPass;
            if (shPass) progs.add(shPass.vProg);
            /* (DLM-R10: and the links of its two programs not handed to PixiJS yet) */
            if (shPass && shPass.links && P.gl) this._lmVariantUnlink(shPass, P.gl);
            nodes.forEach(function (n) { kill(n, false); });
            shaders.forEach(function (s) { kill(s, false); });
            geoms.forEach(function (g) { kill(g, false); });
            bufs.forEach(function (b) { kill(b); });
            progs.forEach(function (p) { try { if (p && typeof p === 'object' && 'destroy' in p && typeof p.destroy === 'function') p.destroy(); } catch (e) { } });

            var groups = new Set<LmPixiDestroyable>();
            each(P.fx, function (ly) {
                if (ly.groups) for (var gi = 0; gi < ly.groups.length; gi++) {
                    var g = ly.groups[gi];
                    if (!g) continue;
                    try { if (!g.destroyed) g.filters = null; } catch (e) { }
                    if (g._lmAf) kill(g._lmAf);
                    add(groups, g);
                }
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
                if (gm.fbCanvas) gm.fbCanvas.width = gm.fbCanvas.height = 0;
                P.ghostMask = null;
            }
            kill(P.gridSprite, false);
            kill(P.gridRT, true);
            kill(P.skinNone); kill(P.textNone);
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
        /* PixiJS let go (another backend chosen, or _lmPixiFail, also after PixiJS drew): the PixiJS
         * skin arrays and layers, skin upload program, label atlas and caches, the #canvas counters,
         * stage, renderer and canvas go; the Canvas2D painters draw the next frames on #canvas until
         * the next backend is adopted (_lmPixiTick) */
        _lmPixiDrop() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P) return;
            P.state = 'off';
            /* #252 L3D-R20/R21: nothing of this stage is shown from now on (an unpresented 3D body frame is taken back) */
            if (typeof this._lm3dDrop === 'function') this._lm3dDrop();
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
            this._lmPixiBridgeFree(P.bridge);
            if (typeof this._lmPixiOverlayFree === 'function') this._lmPixiOverlayFree(P);
            P.bridge = null;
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
            /* a destroy that threw may keep its WebGL context: let it go (on success Pixi already did; P.gl: WebGL only) */
            var dropGl = P.gl;
            try { if (P.renderer) P.renderer.destroy(); } catch (e2) { try { if (dropGl && !this._lmRawGlLost(dropGl)) this._lmRawGlRelease(dropGl); } catch (e3) { } }
            P.renderer = null;
            P.specialMaxTextureSize = 0;
            P.layers = P.gl = P.promise = null;
            if (P.videoScratch) P.videoScratch.width = P.videoScratch.height = 0;
            P.videoScratch = P.videoLayers = P.videoCrop = null;
            if (P.canvas && P.canvas.parentNode) P.canvas.parentNode.removeChild(P.canvas);
            if (this.glCanvas === P.canvas) this.glCanvas = null;
            this.pixiCanvas = null;
            this._lmPixi = null;
            /* no cell reference of the packers is kept past the PixiJS state that drew them (#256
             * PERF256-V02: the accepted-body list and the jelly count's candidates) */
            if (typeof this._lmGpuListDrop === 'function') this._lmGpuListDrop();
            if (this._lmJCandC) this._lmJCandC.length = 0;
            if (this._lmJCandI) this._lmJCandI.length = 0;
            /* the Canvas2D frames read _lmPxOrd raw (overlap tests of marks): no PixiJS ordered frame now */
            this._lmPxOrd = false;
            this._lmPxSlots = false;
            if (this.canvas) this.canvas.style.filter = '';
        },
        /* #115 P07: an estimate of the texture memory the PixiJS renderer of the mod holds, in bytes:
         * width x height x 4 (RGBA8, every layer of a texture array, with the mip levels a source
         * has: the skin arrays, #141 item 5) of the live textures that their owners keep in their
         * own maps and arrays. Made only for the profiler report (clientProfiler.printReport),
         * never in a frame. Not measured GPU memory: no driver padding, PixiJS internals or the
         * backing Canvas2D canvases; null while PixiJS is not running. */
        _lmPixiTexMemEstimate() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P || !P.renderer) return null;
            var C = P as LmPixiState as LmPixiCellState, W = P as LmPixiState as LmPixiWorldState;
            var src = function (s: LmPixiSource | null | undefined): number {
                if (!s || s.destroyed) return 0;
                var w = s.pixelWidth || 0, h = s.pixelHeight || 0, px = 0;
                if (!(w > 0 && h > 0)) return 0;
                for (var l = 0, n = Math.max(1, s.mipLevelCount || 1); l < n; l++) px += Math.max(1, w >> l) * Math.max(1, h >> l);
                return px * Math.max(1, s.arrayLayerCount || 1) * 4;
            };
            var rt = function (t: unknown): number {
                return t && typeof t === 'object' && 'source' in t ? src(t.source as LmPixiSource | null) : 0;
            };
            var est: LmTexMemEstimate = { labelAtlas: 0, labels: 0, skins: 0, slots: 0, fx: 0, virusShadows: 0, renderTargets: 0, bridges: 0, total: 0 };
            /* the label atlas pages (render-pixi-label-atlas.js), its staging texture, and the labels
             * with a texture of their own (no atlas slot) */
            var a = this._lmTextAtlas;
            if (a) {
                for (var b = 0; b < a.banks.length; b++) { var bk = a.banks[b]; if (bk) est.labelAtlas += a.w * a.h * bk.n * 4; }
                if (a.stage && a.stage.tex) est.labelAtlas += a.stage.canvas.width * a.stage.canvas.height * 4;
            }
            var own = function (e: LmTextEntry) {
                if (e.slot) return;
                est.labels += e.pxSrc ? src(e.pxSrc) : e.tex ? e.w * e.h * 4 : 0;
            };
            if (this.glTextCache) this.glTextCache.forEach(own);
            if (this._lmMassTex) this._lmMassTex.forEach(own);
            /* the skin texture arrays (render-pixi-skin-gpu.js), the second one when it was made */
            var ss = this._lmSkinSrc;
            if (ss) { est.skins += src(ss[0]); if (ss[1] && ss[1] !== ss[0]) est.skins += src(ss[1]); }
            /* the ordered raster slots and the virus shadow pictures (render-pixi-cells.js) */
            if (C.slots) for (var i = 0; i < C.slots.length; i++) { var sl = C.slots[i]; if (sl) est.slots += src(sl.src); }
            if (C.vshPics) C.vshPics.forEach(function (pic) { est.virusShadows += src(pic.src); });
            /* the effect picture textures (bigTex; removedTex only counts some of them again) */
            if (P.bigTex) P.bigTex.forEach(function (e) { if (typeof e !== 'number' && e) est.fx += src(e.src); });
            /* the render textures: the grid's and the ghost mask's */
            est.renderTargets += rt(W.gridRT);
            var gm = P.ghostMask;
            if (gm) est.renderTargets += rt(gm.maskRT) + rt(gm.hRT);
            /* #253 A4-R04: the canvas bridges the renderer owns (_lmPixiBridge: #canvas's, the other 2D
             * canvases shown in the stage, the overlay, its fade and the teams pie), each source once
             * (a source two of them share is not counted twice); a freed bridge holds none */
            var seen: LmPixiSource[] = [];
            var bridge = function (B: LmPixiBridgeState | null | undefined) {
                var s = B && B.src;
                if (!s || seen.indexOf(s) !== -1) return;
                seen.push(s);
                est.bridges += src(s);
            };
            bridge(P.bridge);
            if (P.extras) P.extras.forEach(bridge);
            bridge(P.overlay);
            bridge(P.ovFade);
            bridge(P.pie);
            est.total = est.labelAtlas + est.labels + est.skins + est.slots + est.fx + est.virusShadows + est.renderTargets + est.bridges;
            return est;
        },
        /* PixiJS cannot run on this backend: it is let go and the Canvas2D painters draw on #canvas,
         * one console note. Then the failure chain (_lmPixiFailStep): the same backend is made once
         * more on a fresh canvas (its skins and label atlas uploaded again: the caches dropped with
         * it), then the next backend of _lmPixiChain, each _lmPixiRetryMs of frames later
         * (_lmPixiTick). The chain ends with the canvas backend; after it (or when the library itself
         * does not load) the Canvas2D painters draw for the rest of the page. A change of backend is
         * told once per page (_lmPixiNotice). */
        _lmPixiFail(e: unknown, reason?: 'canvas-detached') {
            var P = this._lmPixi as LmPixiInitState | null | undefined || this._lmPixiWait as LmPixiInitState | null | undefined;
            this._lmPixiOff = true;
            if (!P) return;
            P.err = String((e && (e as {message?: unknown}).message) || e).slice(0, 200);
            /* Capture the actual failed stage and rebuild state before teardown/chain advance. */
            var rCause = !P.libOk ? 'library' : P.timedOut ? 'timeout' : P.unsupported ? 'unsupported' :
                P.lost || P.gpuLost ? 'context-lost' : P.state === 'ready' ? 'frame-error' : 'init';
            var hadRebuild = !!this._lmPixiRebuilt;
            var step = this._lmPixiFailStep(P), next = this._lmPixiKind(), visNow = typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible';
            this._lmPixiRetryAt = step ? -1 : 0;
            console.warn('[LM PixiJS] not available, Canvas2D draws:', P.err +
                (step === 'rebuild' ? ' (made again once)' : step === 'next' ? ' (next: ' + next + ')' : ''));
            if (this._lmPixiWait !== P) this._lmPixiDrop();
            else this._lmPixiWaitEnd(P);
            P.state = 'failed';
            /* #254 / #264 DCE-02 / DCE-14: capture failed backend, failure cause, next target and rebuild step before reset */
            if ((step !== 'rebuild' || reason) && typeof window.lmDiagCode === 'function') {
                var rFrom = P.kind === 'webgl' || P.kind === 'webgpu' || P.kind === 'canvas' ? P.kind : 'pixi';
                var rTo = step === 'next' ? (next === 'webgl' || next === 'webgpu' || next === 'canvas' ? next : 'canvas2d') : 'canvas2d';
                try {
                    var _rEp = window.lmDiag && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
                    if (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.decision === 'function') {
                        window.lmDiag.decision('render-pixi', 'pixiFail', 'failed', rCause === 'context-lost' || rCause === 'frame-error' ? 'unknown' : rCause, undefined, undefined, _rEp || undefined);
                    }
                    window.lmDiagCode('render.fallback', (P.kind || 'pixi') + '-' + (reason || rCause),
                        { next: step === 'next' ? String(next) : 'canvas2d' },
                        { from: rFrom, to: rTo, cause: rCause, rebuilt: hadRebuild ? 'yes' : 'no', step: Math.max(0, Math.min(10, this._lmPixiStep || 0)), vis: visNow }, _rEp || undefined);
                } catch (eD) { }
            }
            if (step !== 'rebuild') this._lmPixiNotice(step === 'next' ? 'pixi-' + next : 'canvas');
        },
        /* the failure chain after P failed: 'rebuild' (its backend once more), 'next' (_lmPixiStep
         * moved to the next backend) or '' (none left: the library did not load, or the chain is used
         * up). A load or init not done within 15 s (P.timedOut, #74 B3) is not made again: the next
         * backend is tried (after a GPU backend that stalled, its init may never settle: the canvas
         * backend asks no GPU, _lmPixiFlightBlocks). */
        _lmPixiFailStep(P: LmPixiInitState): 'rebuild' | 'next' | '' {
            var C = this._lmPixiChain(), at = this._lmPixiStep || 0;
            if (!P.libOk) {
                this._lmPixiStep = C.length;
                return '';
            }
            if (!this._lmPixiRebuilt && at < C.length && !P.unsupported && !P.timedOut) {
                this._lmPixiRebuilt = true;
                return 'rebuild';
            }
            var next = at + 1;
            /* A timed-out native GPU promise can remain pending indefinitely.
             * Do not select another GPU backend that its own lock cannot start. */
            if (P.timedOut && this._lmPixiInitFlight === P) {
                while (next < C.length && C[next] !== 'canvas') next++;
            }
            this._lmPixiStep = next;
            this._lmPixiRebuilt = false;
            return next < C.length ? 'next' : '';
        },
        /* frames between a failure and the next PixiJS candidate (the GPU process settles; the
         * Canvas2D painters draw meanwhile) */
        _lmPixiRetryMs: 2000,
        /* what draws the game: 'pixi-webgl', 'pixi-webgpu', 'pixi-canvas' or 'canvas' (the Canvas2D
         * painters without PixiJS); kind: that one, else the one drawing now */
        _lmPixiBackendLabel(kind?: string): string {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            var k = kind || (P && this._lmPixiActive() ? 'pixi-' + this._lmPixiBackendOf(P) : 'canvas');
            var key = k === 'pixi-webgpu' ? 'pkg.pixibackend.pixiWebgpu' : k === 'pixi-canvas' ? 'pkg.pixibackend.pixiCanvas' : k === 'pixi-webgl' ? 'pkg.pixibackend.pixiWebgl' : 'pkg.pixibackend.canvas';
            return typeof lmT === 'function' ? lmT(key) : k;
        },
        /* the game is drawn by another backend from now on: one toast per page naming it (kind: as
         * _lmPixiBackendLabel) */
        _lmPixiNotice(kind: string) {
            if (this._lmPixiNoticed) return;
            this._lmPixiNoticed = true;
            try {
                if (typeof toastr === 'undefined' || !toastr || typeof toastr.warning !== 'function' || typeof lmT !== 'function') return;
                toastr.warning(lmT('pkg.pixibackend.changed', { name: this._lmPixiBackendLabel(kind) }));
            } catch (e) { }
        },
        /* the stage: layers in today's z order, the #canvas bridge, the meshes of the ported parts */
        _lmPixiBuild(P) {
            var X = window.PIXI as LmPixiApi;
            P.stage = new X.Container();
            P.layers = {} as Record<LmPixiInitLayer, LmPixiInitContainer>;
            (['bg', 'grid', 'map', 'rings', 'help', 'food', 'debris', 'under', 'bridge', 'bands', 'cells', 'text', 'over', 'top'] as const).forEach(function (k) {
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
            P['liveJellyRasterProbe'] = P['liveJellyNativeProbe'] = true;
            if (typeof this._lmPixiTextBuild === 'function') this._lmPixiTextBuild(P as unknown as LmPixiTextState);
            if (typeof this._lmPixiFxBuild === 'function') this._lmPixiFxBuild(P);
            /* the grid layers through one render texture under the map layer (render-pixi-world.js) */
            if (P.land && typeof this._lmPixiGridGroup === 'function') this._lmPixiGridGroup(P as unknown as LmPixiWorldState);
            /* the stage's programs linked before the first world frames draw them (#225) */
            this._lmPixiWarmStart(P);
            this._lmPixiLossWatch(P);
        },
        /* PixiJS restores its own objects (runners.contextChange); frames are Canvas2D meanwhile (not
         * restored within 5 s of frames: _lmPixiTick, the failure chain). Skin jobs of the lost
         * context are dropped (_lmGlGen); a PixiJS let go: nothing. Restored: the label
         * atlas and text textures of the lost context are gone, and the atlas may be made again (a
         * bank out of memory in the lost context turned it off) */
        _lmPixiMarkLost(P: LmPixiInitState) {
            if (this._lmPixi !== P) return false;
            if (!P.lost) {
                /* #254 / #264 DCE-14: capture pre-purge backend & visibility on GPU/GL context loss */
                if (typeof window.lmDiagCode === 'function') {
                    var lostKind = this._lmPixiBackendOf(P);
                    window.lmDiagCode('render.context-lost', undefined, undefined, {
                        from: lostKind === 'webgl' || lostKind === 'webgpu' || lostKind === 'canvas' ? lostKind : 'webgl',
                        to: 'canvas2d',
                        cause: 'context-lost',
                        vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible'
                    });
                }
                P.lost = true;
                P.lostAt = 0;
                P.textOwnPreparing = false;
                if (P.ghostMask) P.ghostMask.readyFrame = -1;
                if (typeof this._lmPixiOwnRetire === 'function') this._lmPixiOwnRetire(P);
                this._lmGlLost = true;
                this._lmGlGen = (this._lmGlGen || 0) + 1;
                if (typeof this._lmSkinRetireJobs === 'function') this._lmSkinRetireJobs();
            }
            return true;
        },
        _lmPixiPollLost(P: LmPixiInitState) {
            if (P.lost) return true;
            if (this._lmRawGlLost(P.gl)) return this._lmPixiMarkLost(P);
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
                if (self._lmRawGlLost(P.gl)) return;
                self._lmGlGen = (self._lmGlGen || 0) + 1;
                if (typeof self._lmSkinRetireJobs === 'function') self._lmSkinRetireJobs();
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
                    /* (PixiJS builds its programs again in the restored context: linked ahead again, #225) */
                    self._lmPixiWarmStart(P);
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
            var gl = P.gl, self = this;
            if (!gl || gl._lmPxLink || typeof gl.linkProgram !== 'function') return;
            var link = gl.linkProgram;
            gl._lmPxLink = true;
            /** @param {WebGLProgram} prog */
            var wrapped = function (prog: WebGLProgram) {
                var r = link.call(gl, prog);
                try {
                    var why = P.unwatchLink === unwatch && !P.linkFail ? self._lmRawGlLinkFail(gl!, prog) : null;
                    if (why !== null) P.linkFail = 'shader link failed: ' + why;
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
        /* #225: the programs of the stage are linked before the first world frames draw them. PixiJS
         * builds a program the first time it is drawn, and waits for its link then: about 10 programs
         * in the first world frames, 310-409 ms with a new browser profile (134 ms with Chrome's
         * program cache). Here, when the stage is built, the link of each program the build made
         * (_lmPixiWarmProgs) is started without waiting (_lmRawGlLinkStart; with
         * KHR_parallel_shader_compile the driver links them off the main thread), and
         * _lmPixiWarmStep hands each one to PixiJS once it is linked (_lmRawGlAdoptProgram), so its
         * first draw finds it built. Nothing waits for it: a program drawn before it is handed over is
         * built by PixiJS as before (its own link, through _lmPixiLinkWatch) and its job is let go; a
         * link that fails is let go too, and PixiJS's own link of it then reports the failure as
         * before. Legend 3D's variants start linking here too when the setting is on (_lm3dMake). */
        _lmPixiWarmStart(P) {
            var gl = P.gl, sys = this._lmPixiWarmSys(P);
            if (!gl || !sys || this._lmRawGlLost(gl)) return;
            if (P.warm) this._lmPixiWarmEnd(P);
            var progs: LmPixiWorldProgram[] = [];
            try { progs = this._lmPixiWarmProgs(P); } catch (e) { }
            P.warm = { gen: this._lmGlGen || 0, par: false, todo: progs, jobs: [], age: 0,
                started: 0, adopted: 0, built: 0, failed: 0 };
            this._lmPixiWarmFill(P, gl);
            /* (the 3D variants link with their own owner; its failure is kept there, the classic programs stay) */
            if (defaultmapsettings.graphics3d && typeof this._lm3dMake === 'function') {
                if (!this._lm3dN) this._lm3dN = { on: 0, classic: 0, ordered: 0, made: 0 };
                try { this._lm3dMake(P as unknown as LmPixiCellState); } catch (e) { }
            }
        },
        /* PixiJS's program build of P's context (GlShaderSystem: _getProgramData builds and keeps a
         * program's data by its key), or null: not the WebGL backend */
        _lmPixiWarmSys(P) {
            var sys = P.renderer ? (P.renderer as unknown as { shader?: LmPixiProgramBuild | null }).shader : null;
            return sys && typeof sys._getProgramData === 'function' ? sys : null;
        },
        /* the PixiJS programs the build made, each once, in the order the first world frames draw them
         * first: PixiJS's batch program (sprites, the #canvas bridge; its batchers share one for the
         * page: DefaultBatcher), the meshes of the stage (P.parts: grid, food, bodies, jelly, bands),
         * the food, ring and label programs, the stand-in contexts' programs (P.fxProg) and the
         * Expanding Land map. PixiJS names every GlProgram apart (SHADER_NAME), so each object is its
         * own program: the warm-up takes the very objects the meshes and runs draw with */
        _lmPixiWarmProgs(P) {
            var X = window.PIXI as LmPixiApi, out: LmPixiWorldProgram[] = [], seen = new Set<number>();
            /* DLM-R11: the optional programs have one link owner of their own (_lmVariantLink /
             * _lmVariantReady): never collected here, also when a restored context finds their meshes in
             * P.parts */
            this._lmPixiWarmOptional(P).forEach(function (p) { seen.add(p._key); });
            function add(p: unknown) {
                if (!p || typeof p !== 'object' || !X.GlProgram || !(p instanceof X.GlProgram) || seen.has(p._key)) return;
                seen.add(p._key);
                out.push(p);
            }
            var lim = P.renderer ? (P.renderer as unknown as { limits?: { maxBatchableTextures?: number } }).limits : null;
            if (X.DefaultBatcher && lim && lim.maxBatchableTextures) {
                /* (made only for its shader, PixiJS's own once one exists; its buffers are let go, the shader stays) */
                var b = new X.DefaultBatcher({ maxTextures: lim.maxBatchableTextures });
                add(b.shader && b.shader.glProgram);
                try { b.destroy(); } catch (e) { }
            }
            for (var i = 0; i < P.parts.length; i++) {
                var sh = P.parts[i]!.shader as { glProgram?: unknown } | null | undefined;
                if (sh) add(sh.glProgram);
            }
            add(P['foodProg']);
            var rp = P['ringProg'];
            if (Array.isArray(rp)) rp.forEach(add);
            add(P.textProg); add(P.textOwnProg);
            if (P.fxProg) Object.keys(P.fxProg).forEach(function (k) { add((P.fxProg as Record<string, unknown>)[k]); });
            add(P['landProg']);
            return out;
        },
        /* the next links started: with KHR_parallel_shader_compile (known from the first job) all of
         * them; without it one at a time (its link then runs in the GPU process, and asking for it
         * waits: _lmPixiWarmStep asks only once it is old enough) */
        _lmPixiWarmFill(P, gl) {
            var W = P.warm!;
            while (W.todo.length && (W.par || !W.jobs.length)) {
                var gp = W.todo.shift()!, job = this._lmRawGlLinkStart(gl, gp.vertex || '', gp.fragment || '');
                /* (null: the context is lost; nothing is left behind) */
                if (!job) { this._lmPixiWarmEnd(P); return; }
                W.jobs.push({ gp: gp, job: job });
                W.par = job.par;
                W.age = 0;
                W.started++;
            }
        },
        /* once per frame (_lmPixiFrameStart) while links are pending: at most 4 asked and handed over
         * per frame; without KHR_parallel_shader_compile the one pending link is asked only after 8
         * frames (by then the GPU process has linked it: the question does not wait). A program
         * PixiJS built itself meanwhile is not handed over (its job is let go); a lost or restored
         * context ends the warm-up (the restore starts it again) */
        _lmPixiWarmStep(P) {
            var W = P.warm, gl = P.gl, sys = this._lmPixiWarmSys(P);
            if (!W) return;
            if (!gl || !sys || P.lost || W.gen !== (this._lmGlGen || 0) || this._lmRawGlLost(gl)) { this._lmPixiWarmEnd(P); return; }
            W.age++;
            if (!W.par && W.age < 8) return;
            var hash = sys._programDataHash || null;
            for (var n = 0; n < 4 && W.jobs.length; n++) {
                var L = W.jobs[0]!, gp = L.gp;
                if (hash && hash[gp._key]) {
                    /* (drawn before it was handed over: PixiJS has its own) */
                    W.jobs.shift();
                    this._lmRawGlLinkFree(gl, L.job);
                    W.built++;
                    continue;
                }
                var done = this._lmRawGlLinkPoll(gl, L.job, true);
                if (!done) {
                    /* (still linking; without the extension only a second link of a program whose
                     * attributes it binds in name order: asked again 8 frames on) */
                    if (!W.par) W.age = 0;
                    break;
                }
                W.jobs.shift();
                if (done < 0) { W.failed++; continue; }
                var ok = false;
                P.rawGl = true;
                try {
                    ok = this._lmRawGlAdoptProgram(gl, L.job.prog, function () { sys!._getProgramData(gp); });
                } catch (e) {
                    /* (PixiJS kept no data for it: the program goes, its first draw builds it) */
                    if (!(hash && hash[gp._key])) this._lmRawGlLinkFree(gl, L.job);
                }
                if (ok) W.adopted++;
                else W.failed++;
            }
            this._lmPixiWarmFill(P, gl);
            if (P.warm && !W.jobs.length && !W.todo.length) {
                P.warmDone = { started: W.started, adopted: W.adopted, built: W.built, failed: W.failed };
                P.warm = null;
            }
        },
        /* the warm-up let go: the links not handed over are deleted (not on a lost context) */
        _lmPixiWarmEnd(P) {
            var W = P.warm, gl = P.gl;
            P.warm = null;
            if (!W || !gl || this._lmRawGlLost(gl)) return;
            for (var i = 0; i < W.jobs.length; i++) this._lmRawGlLinkFree(gl, W.jobs[i]!.job);
        },
        /* DLM-R11: the programs whose links the optional owners keep (the cell shadow pass, Legend 3D's
         * variants): the warm-up leaves them to those owners */
        _lmPixiWarmOptional(P) {
            var C = P as unknown as LmPixiCellState, out: LmPixiWorldProgram[] = [];
            var S = C.shPass, T = C.lm3d;
            if (S) { if (S.prog) out.push(S.prog); if (S.vProg) out.push(S.vProg); }
            if (T) {
                if (T.cell) out.push(T.cell.glProgram);
                if (T.jelly) out.push(T.jelly.glProgram);
                if (T.text) out.push(T.text.glProgram);
                if (T.food) out.push(T.food);
                if (T.picture) out.push(T.picture);
            }
            return out;
        },
        /* DLM-R11: progs leave the warm-up (an optional pass retired): not started any more, a link already
         * started for one let go, never handed to PixiJS */
        _lmPixiWarmDrop(P, progs) {
            var W = P.warm, gl = P.gl;
            if (!W || !progs.length) return;
            W.todo = W.todo.filter(function (gp) { return progs.indexOf(gp) < 0; });
            for (var i = W.jobs.length - 1; i >= 0; i--) {
                var L = W.jobs[i]!;
                if (progs.indexOf(L.gp) < 0) continue;
                W.jobs.splice(i, 1);
                if (gl && !this._lmRawGlLost(gl)) this._lmRawGlLinkFree(gl, L.job);
            }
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
            var X = window.PIXI as LmPixiApi, own = !buf;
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
                    try { smaller = new Float32Array(target); A.buf.data = smaller; } catch (e) { }
                    // A Pixi change listener may throw after assigning data: the buffer holds the
                    // smaller array either way, so both owners follow it and the GPU side is unloaded.
                    // Pixi's GL uploader retains a larger allocation on bufferSubData: unload the
                    // private GPU allocation so the next bind/upload allocates exactly the new size.
                    // The GL geometry system caches VAOs by geometry and shader, not by buffer
                    // resource ID: invalidate those bindings before retiring the private GL buffer.
                    if (smaller && A.buf.data === smaller) {
                        A.data = smaller;
                        try { this._lmPxUnloadPrivateBuffers(A.geom, A.buf); } catch (e) { }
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
            var self = this, X = window.PIXI as LmPixiApi;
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
            var st = A.stride * 4;
            r.buffer.bind(A.buf);
            /* the instance attributes from this run's first instance on (render-pixi-gl.js) */
            this._lmRawGlInstPointers(r.gl, prog, A.inst, st, D.base * st);
            /* #222: a stream of another buffer the program reads (the 3D bodies' orientations) from the same instance */
            var E = A.ext;
            if (E) {
                var ed = (prog as LmPixiWorldProgram & { _attributeData: Record<string, { location: number }> })._attributeData[E.name];
                if (ed && ed.location >= 0) {
                    r.buffer.bind(E.buf);
                    r.gl.vertexAttribPointer(ed.location, E.size, r.gl.FLOAT, false, E.stride, D.base * E.stride);
                }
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
            var X = window.PIXI as LmPixiApi, src: LmPixiSlotSource | null = null, tex: LmPixiSlotTexture | null = null;
            try {
                src = new X.CanvasSource({ resource: canvas, width: w, height: h, resolution: 1, autoGarbageCollect: false });
                tex = new X.Texture({ source: src });
                return { src: src, tex: tex };
            } catch (err) {
                this._lmPixiTexFree(tex, src);
                throw err;
            }
        },
        /* The release of a texture and the source it shows (#253 RES-12, #267): the texture with its
         * source (destroy(true)), or the source alone when there is no live texture; a source the
         * texture's destroy left alive (it threw) is destroyed on its own. Each at most once, never
         * throws. The one owner of this release for the canvas textures (_lmPixiCanvasTexture), the
         * bridges, the ordered slots, the effect pictures and the virus shadow pictures. */
        _lmPixiTexFree(tex, src) {
            try {
                if (tex && !tex.destroyed && tex.destroy) tex.destroy(true);
                else if (src && !src.destroyed && src.destroy) src.destroy();
            } catch (e) {
                try { if (src && !src.destroyed && src.destroy) src.destroy(); } catch (cleanup) { }
            }
        },
        _lmPixiBridgeFree(B) {
            if (!B) return;
            var sp = B.sprite, tx = B.tex, src = B.src;
            B.sprite = B.tex = B.src = null;
            try { if (sp && sp.parent) sp.parent.removeChild(sp); } catch (e) { }
            this._lmPixiTexFree(tx, src);
            try { if (sp && !sp.destroyed) sp.destroy(); } catch (e) { }
            B.canvas = null;
        },
        /* a 2D canvas shown in the stage: a sprite of a CanvasSource at the canvas's pixel size
         * (resolution 1, so the source never resizes the canvas), drawn at CSS size */
        _lmPixiBridge(canvas) {
            var X = window.PIXI as LmPixiApi, w = canvas.width, h = canvas.height;
            var C = this._lmPixiCanvasTexture(canvas, w, h);
            try {
                return { canvas: canvas, src: C.src, tex: C.tex, sprite: new X.Sprite(C.tex), w: w, h: h };
            } catch (err) {
                try { C.tex.destroy(true); } catch (cleanup) { }
                throw err;
            }
        },
        /* The 2D draw calls on #canvas are counted (P.ink: this frame, P.inkN: all): renderFrame
         * clears it at the start of every frame (_lmPixiInkClear: unless it provably holds no pixel),
         * so in a frame without one it is empty and the bridge is neither uploaded nor drawn. While
         * P.inkClip is set (renderFrame: a cell whose centre is off screen) a drawImage wholly
         * outside the canvas is not counted (P.inkOff), nor made: it would change no pixel (_lmPixiInkSkip: only a source that cannot throw).
         * The calls that change the transform (and save / restore) count its changes
         * (ctx._lmPxTv), so _lmPixiInkOut reads it (getTransform: a new DOMMatrix, ~1 us) once per
         * change, not for every drawImage: about one read a frame for ~240 tests. */
        _lmPixiInk(P) {
            var ctx = this.canvas && this.canvas.getContext('2d') as LmPixiInkContext | null, self = this;
            if (!ctx || ctx!._lmPxInk) return;
            ctx!._lmPxInk = true;
            ctx!._lmPxInkOwner = P;
            P.inkCtx = ctx;
            /* what was drawn before is not known: the next clear is made (_lmPixiInkClear) */
            P.inkClear = null;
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
                    var v = -1;
                    /* a restore with no save of ours: it may give back a clip of before the frame (_lmPixiInkClear) */
                    if (ts.length) v = ts.pop()!;
                    else ctx!._lmPxRu = (ctx!._lmPxRu || 0) + 1;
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
            /* no longer counted: every clear is made again (_lmPixiInkClear) */
            if (P) P.inkClear = null;
            if (P && P.inkCtx === ctx) P.inkCtx = null;
            if (!ctx || !ctx._lmPxInk || (P && ctx._lmPxInkOwner && ctx._lmPxInkOwner !== P)) return;
            var orig = ctx._lmPxInkOrig || {}, proto: { [method: string]: unknown } | null = Object.getPrototypeOf(ctx);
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
        /* renderFrame's clear of #canvas (115 G04): clearRect(0, 0, w, h), left out only while #canvas
         * provably holds no pixel. All of these hold then:
         * - PixiJS draws the frame on a backend whose bridge shows #canvas only in a frame with ink
         *   (WebGL2, WebGPU; the canvas backend and the Canvas2D frames always clear);
         * - the counters of _lmPixiInk are on this.ctx and are P's, and every method it wrapped (the
         *   draws and restore among them) is still its own (_lmPixiInkHeld: a method a page script
         *   put over one, or a new context after setCanvas, clears again);
         * - the last clear covered the whole canvas: an axis-aligned transform, and no save of ours
         *   open then (ctx._lmPxTs empty: renderFrame clears before its own save and restores it in
         *   a finally; _lmPixiFrameStart empties the list), so a clip left over from before is given
         *   back only by a restore with no save of ours, which ctx._lmPxRu counts;
         * - since then neither the canvas nor the clear changed size (a resize, a DPR change), no
         *   such restore was made and no draw was counted: P.inkN + P.ink counts every draw, also
         *   one between two frames (_lmPixiFrameStart moves P.ink to P.inkN); a drawImage that
         *   P.inkOff counts instead covers no pixel (_lmPixiInkOut).
         * Otherwise it clears exactly as before. A clear of an empty canvas still made the canvas
         * new for the compositor on every frame. P.inkClearSkip: the clears left out. */
        _lmPixiInkClear(w, h) {
            var ctx = this.ctx!, P = this._lmPixi as LmPixiInitState | null | undefined;
            var ic = P ? P.inkCtx : null, cv = ctx.canvas, W = cv ? cv.width : -1, H = cv ? cv.height : -1;
            var on = !!(P && ic && ic === ctx && ic._lmPxInk && ic._lmPxInkOwner === P && ic._lmPxTs && this._lmPixiActive() &&
                this._lmPixiBackendOf(P) !== 'canvas');
            var n = on ? (P!.inkN || 0) + (P!.ink || 0) : -1, ru = on ? ic!._lmPxRu || 0 : -1, E = on ? P!.inkClear : null;
            if (E && E.n === n && E.ru === ru && E.W === W && E.H === H && E.w === w && E.h === h && this._lmPixiInkHeld(ic!)) {
                P!.inkClearSkip = (P!.inkClearSkip || 0) + 1;
                return;
            }
            ctx.clearRect(0, 0, w, h);
            if (!P) return;
            P.inkClear = null;
            if (!on || ic!._lmPxTs!.length !== 0 || typeof ctx.getTransform !== 'function') return;
            var t = ctx.getTransform(), x0 = t.e, x1 = t.e + t.a * w, y0 = t.f, y1 = t.f + t.d * h;
            if (t.b === 0 && t.c === 0 && Math.min(x0, x1) <= 0 && Math.max(x0, x1) >= W && Math.min(y0, y1) <= 0 && Math.max(y0, y1) >= H)
                P.inkClear = { n: n, ru: ru, W: W, H: H, w: w, h: h };
        },
        /* every method _lmPixiInk wrapped on ctx (the draws, the transform calls, save and restore) is
         * still its own wrapper */
        _lmPixiInkHeld(ctx) {
            var orig = ctx._lmPxInkOrig;
            if (!orig) return false;
            for (var k in orig) {
                var m = ctx[k] as LmPixiInkMethod | undefined;
                if (typeof m !== 'function' || !m._lmPxInkW) return false;
            }
            return true;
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
            return !!(P && P.state === 'ready' && !P.lost);
        },
        /* the PixiJS canvas backend draws this frame (#74 B6): the Canvas2D painters draw the whole
         * frame on #canvas, so no GPU part (mesh, GL pass) is asked for */
        _lmPixiCanvasActive(): boolean {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            return !!P && this._lmPixiActive() && this._lmPixiBackendOf(P) === 'canvas';
        },
        /* canUseWebGLScene with PixiJS chosen: 0 when its cell scene may be tried, else the reason */
        _lmPixiCan() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P || P.state === 'idle' || P.state === 'loading') return this.GLW.PIXI_LOADING;
            if (P.lost) return this.GLW.LOST;
            /* the canvas backend has no GPU scene: the Canvas2D painters draw every frame (OFF), PixiJS
             * shows it through the bridge (#74 B6) */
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
            /* the stage's programs still linking ahead of their first draw (#225; bounded per frame) */
            if (P.warm) this._lmPixiWarmStep(P);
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
            /* the skin arrays: made again after a PixiJS was let go (_lmGlSkinRelease), or at the
             * size a changed Graphics quality gives them (_lmSkinPlanStale) */
            if (P.skins && this.glSkinArray && this._lmPixiActive() && this._lmSkinPlanStale()) this._lmGlSkinRelease();
            if (P.skins && !this.glSkinArray && this._lmPixiActive()) this._lmPixiSkinsMake();
            P.ringN = 0;
            /* the food lists of the frame other than LM.food take meshes 1, 2, ... (drawPixiFood) */
            P.foodK = 0;
            /* big pictures not drawn for a while (render-pixi-fx.js) */
            if (P.bigTex) this._lmPixiBigTexSweep(P);
            P.ringPx = 0;
        },
        /* after renderFrame (render()): the stage drawn once; #canvas is seen through the bridge; a failure
         * other than a loss goes to _lmPixiFail at once, a loss keeps _lmPixiTick's 5 s restore wait */
        _lmPixiPresent() {
            var P = this._lmPixi as LmPixiInitState | null | undefined;
            if (!P) return true;
            var preparedGPU = !!this._lmFrameGL;
            var wasLost = !!P.lost, lost = !!this._lmPixiPollLost(P);
            var on = !lost && this._lmPixiActive(), failed = lost && (!wasLost || preparedGPU), failure: unknown = null;
            /* A mounted game canvas and detached Pixi canvas cannot display the stage.
             * Do not count this as a submission or hide the surviving Canvas2D surface. */
            var detached = !!(on && this.canvas && this.canvas.parentNode && P.canvas.parentNode !== this.canvas.parentNode);
            if (detached) {
                on = false;
                failed = true;
                failure = 'Pixi canvas detached from game canvas parent';
            }
            if (on) {
                try {
                    var _fzPr = window.clientProfiler && window.clientProfiler.freeze;
                    var _fzPrepTok = 0, _fzPrepFail = false;
                    try { if (_fzPr && (_fzPr.diagnosticOnly || _fzPr.on) && _fzPr.enterScope) _fzPrepTok = _fzPr.enterScope(36, 0); } catch (eScP) { }
                    try {
                        if (P.linkFail) throw new Error(P.linkFail);
                        /* the stand-in contexts' last batches (render-pixi-fx.js, may trigger _lmTextStageFlush) */
                        if (P.fx) this._lmPixiFxClose();
                        /* the canvases of the ordered mode's cells (render-pixi-cells.js) */
                        if (P.slots) this._lmPixiSlotsSync(P as unknown as LmPixiCellState);
                        if (P.linkFail) throw new Error(P.linkFail);
                        /* all raw GL calls (label atlas, _lmTextGl, FX/slot flushes) must reset before Pixi renders */
                        if (P.rawGl) this._lmPixiRawReset(P);
                        /* the frame's children and parts as it drew them (before the first render) */
                        this._lmPxSettle(P);
                    } catch (ePr) { _fzPrepFail = true; throw ePr; }
                    finally { try { if (_fzPr && _fzPr.leaveScope) _fzPr.leaveScope(_fzPrepTok, _fzPrepFail); } catch (eScPe) { } }
                    var _fzBrTok = 0, _fzBrFail = false;
                    try { if (_fzPr && (_fzPr.diagnosticOnly || _fzPr.on) && _fzPr.enterScope) _fzBrTok = _fzPr.enterScope(37, 0); } catch (eScB) { }
                    try {
                        var _fzGdTok = 0;
                        try { if (_fzBrTok && _fzPr && _fzPr.enterScope) _fzGdTok = _fzPr.enterScope(43, 0); } catch (eScGd) { }
                        try {
                            if (P.gridGroup) this._lmPixiGridDraw(P as unknown as LmPixiWorldState);
                            if (P.ghostMask && typeof this._lmPixiGhostMaskPresent === 'function') this._lmPixiGhostMaskPresent(P);
                        } finally { try { if (_fzGdTok && _fzPr && _fzPr.leaveScope) _fzPr.leaveScope(_fzGdTok); } catch (eScGde) { } }
                        /* #canvas: only a frame that drew on it (the canvas backend: every frame) */
                        var inked = !!P.ink || this._lmPixiBackendOf(P) === 'canvas';
                        P.bridge!.sprite.visible = inked;
                        if (inked) {
                            var _fzBsTok = 0;
                            try { if (_fzBrTok && _fzPr && _fzPr.enterScope) _fzBsTok = _fzPr.enterScope(44, 0); } catch (eScBs) { }
                            try { this._lmPixiBridgeSync(P.bridge!); }
                            finally { try { if (_fzBsTok && _fzPr && _fzPr.leaveScope) _fzPr.leaveScope(_fzBsTok); } catch (eScBse) { } }
                        }
                        else P.bridgeSkip = (P.bridgeSkip || 0) + 1;
                        /* the overlays modules put at #canvas's place (Practice, Replay Studio); the overlay on top */
                        var _fzOvTok = 0;
                        try { if (_fzBrTok && _fzPr && _fzPr.enterScope) _fzOvTok = _fzPr.enterScope(45, 0); } catch (eScOv) { }
                        try {
                            this._lmPixiExtras(P, true);
                            if (typeof this._lmPixiOverlay === 'function') this._lmPixiOverlay(P);
                        } finally { try { if (_fzOvTok && _fzPr && _fzPr.leaveScope) _fzPr.leaveScope(_fzOvTok); } catch (eScOve) { } }
                    } catch (eBr) { _fzBrFail = true; throw eBr; }
                    finally { try { if (_fzPr && _fzPr.leaveScope) _fzPr.leaveScope(_fzBrTok, _fzBrFail); } catch (eScBe) { } }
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
                    /* Synchronous Pixi/feature callbacks can retire this owner during preparation.
                     * Never submit or change the visibility of its replacement. */
                    if (this._lmPixi !== P) return false;
                    /* the main stage's GPU scope while clientProfiler.gpu captures (render-pixi-gl.js; off: one read) */
                    var cpg = window.clientProfiler, gq = cpg && (cpg.gpuOn || P.timerQ) ? this._lmTimerBegin(P, 'stage') : -1;
                    var _fzStTok = 0, _fzStFail = false;
                    try { if (_fzPr && (_fzPr.diagnosticOnly || _fzPr.on) && _fzPr.enterScope) _fzStTok = _fzPr.enterScope(38, 0); } catch (eScS) { }
                    try {
                        P.renderer!.render({ container: P.stage!, clear: true });
                    } catch (eSt) { _fzStFail = true; throw eSt; }
                    finally { try { if (_fzPr && _fzPr.leaveScope) _fzPr.leaveScope(_fzStTok, _fzStFail); } catch (eScSe) { } }
                    if (this._lmPixi !== P) return false;
                    if (gq >= 0) this._lmTimerEnd(P, gq);
                    if (this._lmPixiPollLost(P)) throw new Error('Pixi context lost during presentation');
                    if (P.linkFail) throw new Error(P.linkFail);
                    P.frames = (P.frames || 0) + 1;
                    P.presentErr = 0;
                    /* #252 L3D-R21: the frame whose stage was presented (_lm3dDrop keeps its 3D bodies counted) */
                    this._lm3dShownF = this._jellyFrameId || 0;
                    /* unused virus shadow pictures go after a presented frame, also with the ordered pass off (its own try: the frame stays presented) */
                    try { if (cp.vshPics && cp.vshPics.size) this._lmPixiVirusShadowSweep(cp, false); } catch (es) { }
                } catch (e) {
                    if (this._lmPixi !== P) return false;
                    /* #canvas is shown for this frame; non-loss submission failure hands over immediately to
                     * the failure chain from the next frame on (_lmPixiFail) */
                    on = false;
                    failed = true;
                    failure = e;
                    P.presentErr = (P.presentErr || 0) + 1;
                    /* This catch owns the original submission exception. The RAF
                     * caller only sees false, and a successful rebuild otherwise
                     * leaves no report. A context loss has its own existing code. */
                    if (!P.gpuLost && !this._lmPixiPollLost(P) && typeof window.lmDiagCode === 'function') {
                        try {
                            window.lmDiagCode('caught.render', 'present', undefined, {
                                from: this._lmPixiBackendOf(P), to: 'none', cause: 'frame-error',
                                vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible',
                                frameErr: Math.min(999, P.presentErr)
                            }, undefined, undefined, { error: e });
                        } catch (eDiag) { }
                    }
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
            if (this._lmPixi !== P) return false;
            P.textOwnPreparing = false;
            if (typeof this._lmPixiOwnRetire === 'function') this._lmPixiOwnRetire(P);
            if (this._lmPixi !== P) return false;
            var f = on ? 'opacity(0)' : '';
            if (this.canvas && this.canvas.style.filter !== f) this.canvas.style.filter = f;
            if (P.canvas && P.canvas.style) {
                var pd = on ? '' : 'none';
                if (P.canvas.style.display !== pd) P.canvas.style.display = pd;
            }
            /* Discard unpublished GPU and cell ownership on presentation failure or loss so the next
             * scheduled frame owns recovery, while preserving Canvas frames prepared while lost. */
            var discarded = !on && preparedGPU;
            /* #252 L3D-R20: nothing of the stage was shown: no food of this frame was drawn by the 3D food program */
            if (!on && typeof this._lm3dFoodUnshown === 'function') this._lm3dFoodUnshown();
            if (discarded) {
                if (typeof this._lmPixiAbortCellScene === 'function') this._lmPixiAbortCellScene(P);
                this._lmFrameGL = false;
                this._gpuSceneActive = false;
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
            if (typeof this._lmPixiOverlayMissed === 'function') this._lmPixiOverlayMissed(on);
            if (failed && this._lmPixi === P && !this._lmPixiPollLost(P)) this._lmPixiFail(failure, detached ? 'canvas-detached' : undefined);
            return !failed && !discarded;
        },
        /* A canvas a module puts right after #canvas at #canvas's z-index (the Practice overlay, the
         * Replay Studio cursor and split overlay: insertAdjacentElement('afterend')) lies above
         * #canvas (grid, food, sectors) and under glCanvas (cells). PixiJS draws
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
                    if (c === P.canvas || c === this.backgroundCanvas) continue;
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
        _lmPxStride: { line: 8, gline: 8, ring: 9, disc: 7, sphere: 7, spherePic: 11, sdisc: 13, tri: 6, bub: 9, ann: 14, danger: 11, bglow: 4, bstrip: 10 },
        /* one mesh of a kind (depth: tested LEQUAL without writes, as the WebGL ring pass) */
        _lmPixiFxMesh(P, kind, depth) {
            var X = window.PIXI as LmPixiApi, st = this._lmPxStride[kind], data = new Float32Array(st * 64);
            var buf = new X.Buffer({ data: data, usage: X.BufferUsage.VERTEX | X.BufferUsage.COPY_DST });
            var at = function (offset: number, format: LmPixiWorldFormat) { return { buffer: buf, format: format, stride: st * 4, offset: offset, instance: kind !== 'tri' }; };
            var q: LmPixiWorldAttribute = { buffer: P.fxQuad, format: 'float32x2' }, attrs: Record<string, LmPixiWorldAttribute>, res: LmPixiCellShader['resources'] = { lmView: P.fxView }, u: LmPixiWorldUniformGroup<LmPixiFxLineUniforms> | null = null, ib: LmPixiWorldBuffer<Uint32Array> | null = null, shadowU: LmPixiWorldUniformGroup<Record<string, Float32Array>> | null = null;
            if (kind === 'line' || kind === 'gline') {
                attrs = { a_unitPos: q, a_startPos: at(0, 'float32x2'), a_endPos: at(8, 'float32x2'), a_color: at(16, 'float32x4') };
                u = new X.UniformGroup({ u_halfLineWidth: { value: 1, type: 'f32' }, u_dashed: { value: 0, type: 'i32' }, u_dashLength: { value: 1, type: 'f32' }, u_gapLength: { value: 0, type: 'f32' },
                    u_lmHw: { value: 1, type: 'f32' } });
                res['lmLine'] = u;
            } else if (kind === 'ring') {
                attrs = { a_unitPos: q, a_center: at(0, 'float32x2'), a_radius: at(8, 'float32'), a_inner: at(12, 'float32'), a_color: at(16, 'float32x4'), a_z: at(32, 'float32') };
            } else if (kind === 'disc' || kind === 'sphere') {
                attrs = { a_unitPosition: q, i_center: at(0, 'float32x2'), i_radius: at(8, 'float32'), i_color: at(12, 'float32x4') };
                res = { lmDisc: P.fxDisc };
            } else if (kind === 'spherePic') {
                attrs = { a_unitPosition: q, i_center: at(0, 'float32x2'), i_radius: at(8, 'float32'), i_alpha: at(12, 'float32'), i_turn: at(16, 'float32x4'), i_aspect: at(32, 'float32x2'), i_clipRim: at(40, 'float32') };
                shadowU = new X.UniformGroup({
                    u_tintR: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' },
                    u_tintG: { value: new Float32Array([0, 1, 0, 0]), type: 'vec4<f32>' },
                    u_tintB: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' }
                });
                res = { lmDisc: P.fxDisc, lmPicTint: shadowU, u_pic: X.Texture.EMPTY.source };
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
            // The sphere batch shares the food variant program and its existing lifecycle.
            var program = kind === 'spherePic' ? this._lm3dPictureProg(P as unknown as LmPixiWorldState) :
                kind === 'sphere' ? this._lm3dFoodProg(P as unknown as LmPixiWorldState) || P.fxProg.disc : P.fxProg[kind];
            if (!program) throw new Error('sphere picture program unavailable');
            var m = new X.Mesh({ geometry: geom, shader: new X.Shader({ glProgram: program, resources: res }) });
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
            var P = this._lmPixi as LmPixiState & LmPixiFxBatchState, res = b.mesh.shader.resources, fl = !!b.into, key = res['lmDisc'] ? 'lmDisc' : 'lmView';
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
