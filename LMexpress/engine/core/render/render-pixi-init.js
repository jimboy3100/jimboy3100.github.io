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
         * Expanding Land land, helper rings, food, land debris: one render texture with gridGl's
         * straight-alpha look, render-pixi-world.js), sectors, borders and virus ranges (map,
         * render-pixi-fx.js), the opponent bubbles (help), ghosts and viewports (under), the bridge (a sprite of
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
            /* the layers of gridGl through its straight-alpha look (render-pixi-world.js) */
            if (P.land && typeof this._lmPixiStraightGroup === 'function') this._lmPixiStraightGroup(P);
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
         * bridge is neither uploaded nor drawn. */
        _lmPixiInk(P) {
            var ctx = this.canvas && this.canvas.getContext('2d');
            if (!ctx || ctx._lmPxInk) return;
            ctx._lmPxInk = true;
            ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage', 'putImageData'].forEach(function (k) {
                var f = ctx[k];
                if (typeof f !== 'function') return;
                ctx[k] = function () {
                    P.ink = (P.ink || 0) + 1;
                    return f.apply(ctx, arguments);
                };
            });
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
            /* the skin arrays: made again after WebGL was off for a while (_lmGlSkinRelease) */
            if (P.skins && !this.glSkinArray && this._lmPixiActive()) this._lmPixiSkinsMake();
            P.ringN = 0;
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
                    /* #canvas: only a frame that drew on it */
                    P.bridge.sprite.visible = !!P.ink;
                    if (P.ink) this._lmPixiBridgeSync(P.bridge);
                    else P.bridgeSkip = (P.bridgeSkip || 0) + 1;
                    if (P.gridGroup) this._lmPixiStraightDraw(P);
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
