// @ts-check
/* render-frame.js — Camera viewport update and main renderFrame loop.
 * Extracted from LMexpress/engine/ogario.v4.js drawRender (setView..renderFrame).
 */
(function () {
    var LM = window.legendmod =  ((window.legendmod || {}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender = window.legendmod2 =  ((window.drawRender || {}) as DrawRender);
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;
    window._lmMergeDescriptors(drawRender, {
        /* A Canvas2D fallback of a layer under the cells (the grid, the Expanding Land debris, a map
         * border whose glow the map layer cannot draw) while PixiJS draws the frame: painted with
         * #canvas's transform on a canvas of #canvas's size and shown as one picture in the stand-in
         * layer k where Canvas2D draws it (0 bg: the grid; 1 map: the border; 3 under: the debris),
         * not on the bridge of #canvas, which lies over the map, help, food and under layers. Only
         * while #canvas holds no ink yet this frame (its instrumented context, _lmPixiInk): what is
         * drawn there lies over that layer, and what Canvas2D draws after it must too. false: nothing
         * drawn (no PixiJS frame, ink on #canvas, no 2D context or texture): the caller paints on
         * this.ctx as before. Also a feature of a stand-in layer that has to be drawn whole by
         * Canvas2D (O1, _lmPixiFeatureOut: sc that layer's context, used as it is; in the layer over
         * the cells, 4, whatever #canvas holds, as that layer lies over the bridge). Up to 3
         * pictures of a layer in a frame, each a canvas of its own. */
        _lmPxRasterIn(k, paint, sc) {
            var R = this, P = R._lmPixi, main = R.ctx, cv0 = R.canvas;
            if (!P || !main || !cv0 || typeof main.getTransform !== 'function') return false;
            var ink = P.inkCtx as { _lmPxInk?: boolean; _lmPxInkOwner?: unknown } | null | undefined;
            if (!ink || ink !== main || !ink._lmPxInk || ink._lmPxInkOwner !== P || (k < 4 && P.ink !== 0)) return false;
            var W = cv0.width, H = cv0.height, cw = R.canvasWidth, ch = R.canvasHeight, s = R.scale, cx = R.camX, cy = R.camY;
            if (!(W > 0 && H > 0 && cw > 0 && ch > 0 && s > 0 && Number.isFinite(cx) && Number.isFinite(cy))) return false;
            var c = sc || R._lmPixiCtxFor(k) as unknown as LmFxAdapterContext | null;
            if (!c || !c.L) return false;
            var f = P.frameN || 0, used = (P.layerRasterN || (P.layerRasterN = [])) as number[];
            if (P.layerRasterF !== f) {
                P.layerRasterF = f;
                used.length = 0;
            }
            var n = used[k] || 0;
            if (n >= 3) return false;
            used[k] = n + 1;
            var store = (P.layerRaster || (P.layerRaster = [])) as { cv: LmMarkSource; x: CanvasRenderingContext2D }[][];
            var list = store[k] || (store[k] = []);
            var e = list[n];
            if (!e) {
                var cv = document.createElement('canvas') as LmMarkSource & HTMLCanvasElement, x0 = cv.getContext('2d');
                if (!x0) return false;
                e = list[n] = { cv: cv, x: x0 };
            }
            var pic = e.cv as LmMarkSource & HTMLCanvasElement, x = e.x;
            if (pic.width !== W || pic.height !== H) {
                pic.width = W;
                pic.height = H;
            }
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.clearRect(0, 0, W, H);
            x.save();
            try {
                x.setTransform(main.getTransform());
                paint(x);
            } finally {
                x.restore();
            }
            /* a new picture: its texture is uploaded again (_lmPixiFxSprite) */
            pic._lmDrawn = (pic._lmDrawn || 0) + 1;
            /* the batches of the layer so far go first, as their ink came first */
            c._close();
            var sp = R._lmPixiFxSprite(c.L, pic, false);
            if (!sp) return false;
            /* the whole screen, as the bridge shows #canvas */
            c._placeSprite(sp, cx - cw / (2 * s), cy - ch / (2 * s), cw / s, ch / s, 1);
            return true;
        },
        setView() {
            /* Frame-time factor (1.0 at 60 fps): camera, zoom and World Spectate pan now
             * move at the same speed on every refresh rate (144 Hz zoomed 2.4x faster).
             * Capped at 100 ms so a return from a hidden tab does not jump. */
            var _lmViewNow = performance.now();
            var _lmViewDt = this._lmViewT ? Math.min(100, Math.max(0, _lmViewNow - this._lmViewT)) : 16.667;
            this._lmViewT = _lmViewNow;
            this._lmFrameF = _lmViewDt / 16.667;
            /* setScale moved below: it is called once at line ~73794 with the
             * multibox frame data so the zoom is not double-smoothed. */
            /* LMEvents 'gameModeChange': the game mode is set in many places, so it is compared
             * once per frame, and only while a script listens (the first frame only notes it) */
            if (window.LMEvents._has('gameModeChange')) {
                var _lmEvGm = String(LM.gameMode || '').replace(/^:/, '');
                if (LM._lmEvGm != null && _lmEvGm !== LM._lmEvGm) window.LMEvents.emit('gameModeChange', { mode: _lmEvGm, previous: LM._lmEvGm });
                LM._lmEvGm = _lmEvGm;
            } else if (LM._lmEvGm != null) LM._lmEvGm = null;
            if (LM.playerCells && LM.playerCells.length) {
                LM.calculatePlayerMassAndPosition(); /* includes the units */
            } else {
                /* no cells: the next spawn must not count as a split (non16Sound) */
                LM._lmPrevCells = 0;
                LM.updateMultiboxUnitPositions();
            }
            var targetCamX = LM.viewX;
            var targetCamY = LM.viewY;
            /* optional: follow the mass-weighted centre (viewX itself is unchanged: the minimap,
             * sectors and multibox read it); a multibox frame below still takes over. The sent
             * cursor needs nothing: getCursorPosition aims from the drawn camera (camX/Y). */
            if (defaultmapsettings.centerWeightCamera && LM.play && LM.playerCells && LM.playerCells.length &&
                Number.isFinite(LM._lmWeightX) && Number.isFinite(LM._lmWeightY)) {
                targetCamX = LM._lmWeightX;
                targetCamY = LM._lmWeightY;
            }
            /* ═══ World Spectate: mouse-driven panning with center dead zone ═══
             * When in World Spectate on an Expanding Land server, the mouse
             * position drives camera panning.  The center 20 % of the screen
             * is a dead zone where the camera holds its current position.
             * Outside that zone the camera pans at a speed matching free
             * spectate, proportional to how far the mouse is from center. */
            if (LM._isWorldSpectating && LM.isLegendWorld && !LM.play) {
                var _wsCW = this.canvasWidth  || window.innerWidth  || 1;
                var _wsCH = this.canvasHeight || window.innerHeight || 1;
                var _wsMX = Number.isFinite(LM.clientX) ? LM.clientX : _wsCW * 0.5;
                var _wsMY = Number.isFinite(LM.clientY) ? LM.clientY : _wsCH * 0.5;
                // Normalized mouse offset from center: [-1, 1]
                var _wsNX = (_wsMX - _wsCW * 0.5) / (_wsCW * 0.5);
                var _wsNY = (_wsMY - _wsCH * 0.5) / (_wsCH * 0.5);
                // Dead zone: center 20 % → ±0.2 normalized
                var _wsDZ = 0.2;
                var _wsPanDX = 0, _wsPanDY = 0;
                if (Math.abs(_wsNX) > _wsDZ) {
                    _wsPanDX = (_wsNX > 0 ? _wsNX - _wsDZ : _wsNX + _wsDZ) / (1 - _wsDZ);
                }
                if (Math.abs(_wsNY) > _wsDZ) {
                    _wsPanDY = (_wsNY > 0 ? _wsNY - _wsDZ : _wsNY + _wsDZ) / (1 - _wsDZ);
                }
                /* minimap click: no mouse pan while the pointer is on the minimap */
                if (LM._lmMmHover) { _wsPanDX = 0; _wsPanDY = 0; }
                // Pan speed: ~50 game units per 60 fps frame at full displacement (frame-rate independent)
                var _wsPanSpeed = 50 * (this._lmFrameF || 1);
                LM._worldSpecPanX += _wsPanDX * _wsPanSpeed;
                LM._worldSpecPanY += _wsPanDY * _wsPanSpeed;
                /* Keep the camera on the (circular) map: the pan grew without
                 * limit, so holding the mouse at an edge drifted into the void
                 * and took as long to come back. */
                var _wsMinX = Number(LM.mapMinX), _wsMaxX = Number(LM.mapMaxX);
                var _wsMinY = Number(LM.mapMinY), _wsMaxY = Number(LM.mapMaxY);
                if (Number.isFinite(_wsMinX) && Number.isFinite(_wsMaxX) && _wsMaxX > _wsMinX &&
                    Number.isFinite(_wsMinY) && Number.isFinite(_wsMaxY) && _wsMaxY > _wsMinY) {
                    var _wsCX = (_wsMinX + _wsMaxX) / 2, _wsCY = (_wsMinY + _wsMaxY) / 2;
                    var _wsRad = Math.min(_wsMaxX - _wsMinX, _wsMaxY - _wsMinY) / 2;
                    var _wsDX = targetCamX + LM._worldSpecPanX - _wsCX;
                    var _wsDY = targetCamY + LM._worldSpecPanY - _wsCY;
                    var _wsDist = Math.sqrt(_wsDX * _wsDX + _wsDY * _wsDY);
                    if (_wsDist > _wsRad && _wsDist > 0) {
                        LM._worldSpecPanX = _wsCX + _wsDX * _wsRad / _wsDist - targetCamX;
                        LM._worldSpecPanY = _wsCY + _wsDY * _wsRad / _wsDist - targetCamY;
                    }
                }
                targetCamX += LM._worldSpecPanX;
                targetCamY += LM._worldSpecPanY;
            }
            /* Spectator director (LMexpress/modules/director.js) in World Spectate: its camera replaces the
             * mouse pan; the pan follows it, so handing the camera back does not jump */
            var _lmDirWS = null;
            if (LM._isWorldSpectating && LM.isLegendWorld && !LM.play && window.LMDirector && window.LMDirector.enabled &&
                Number.isFinite(LM.viewX) && Number.isFinite(LM.viewY)) {
                _lmDirWS = window.LMDirector.camPoint(LM);
                if (_lmDirWS) {
                    LM._worldSpecPanX = _lmDirWS.x - LM.viewX;
                    LM._worldSpecPanY = _lmDirWS.y - LM.viewY;
                    targetCamX = _lmDirWS.x;
                    targetCamY = _lmDirWS.y;
                }
            }
            /*
             * Multibox camera: one rule whichever player you control (see
             * getMultiboxFrame). It used to centre on the focused unit while the
             * mouse aim was worked out from the middle of both players, and the
             * "close" test flipped on and off: the unit steered off course and
             * the other player could sit just off screen.
             */
            var _mbZoomSize = LM.playerSize;
            var _mbPlaying = false;
            var _mbFrame = this.getMultiboxFrame(LM.playerSize);
            if (_mbFrame) {
                targetCamX = _mbFrame.x;
                targetCamY = _mbFrame.y;
                /* the cursor (getCursorPosition) and anything else reading the view
                 * centre see the same point as the camera */
                LM.viewX = targetCamX;
                LM.viewY = targetCamY;
                _mbZoomSize = _mbFrame.size;
                _mbPlaying = true;
            }
            /* read by the main socket's opcode 17: the server's view centre moves the camera
             * whenever the multibox frame does not */
            LM._lmMbFramed = !!_mbFrame;
            this.setScale(_mbZoomSize, _mbFrame ? _mbFrame.zoom : 1, _mbPlaying);
            var _activeSpect = window.multiboxPlayerEnabled && spects ? getActiveSpect(window.multiboxPlayerEnabled) : null;
            var activeHasCells = LM.playerCells.length || (_activeSpect && _activeSpect.playerCellIDs && _activeSpect.playerCellIDs.length) || !!_mbFrame;
            /* "Smooth multibox camera lerp" off: the camera jumps to the newly focused
             * multibox unit instead of gliding there (the setting had no reader) */
            var _lmCamUnit = window.multiboxPlayerEnabled || 0;
            var _lmCamSwitched = this._lmCamUnit !== undefined && this._lmCamUnit !== _lmCamUnit;
            this._lmCamUnit = _lmCamUnit;
            if (activeHasCells) {
                if ((this.camX == null && this.camY == null) || Math.hypot(targetCamX - this.camX, targetCamY - this.camY) > 1500 || (_lmCamSwitched && !defaultmapsettings.cameraSmoothLerp)) {
                    this.camX = targetCamX;
                    this.camY = targetCamY;
                } else {
                    /* was (camX + 2*target)/3 per frame: same at 60 fps */
                    var _lmKCam = 1 - Math.pow(1 / 3, this._lmFrameF || 1);
                    this.camX += (targetCamX - this.camX) * _lmKCam;
                    this.camY += (targetCamY - this.camY) * _lmKCam;
                }
            } else if (_lmDirWS) {
                /* the director eases its own moves (transition time / easing in its panel) */
                this.camX = targetCamX;
                this.camY = targetCamY;
            } else {
                /* was (29*camX + target)/30 per frame: same at 60 fps */
                var _lmKSpec = 1 - Math.pow(29 / 30, this._lmFrameF || 1);
                this.camX += (targetCamX - this.camX) * _lmKSpec;
                this.camY += (targetCamY - this.camY) * _lmKSpec;
            }
            LM.playerX = this.camX;
            LM.playerY = this.camY;
        },
        /*
         * The zoom the camera eases towards. size = the followed player's size;
         * unitPlaying: that player is a living multibox unit (Auto zoom used the
         * spectate zoom whenever the main player was dead).
         */
        getTargetScale(size, unitPlaying) {
            if (!LM.autoZoom) {
                return this.getZoom();
            }
            /* delt.io sends the camera and zoom in every opcode 17 (Delta's setViewport uses it
             * while playing too); the own-size formula zoomed far in there (huge cells). */
            if ((LM.play || unitPlaying) && LM.serverType !== 'deltio') {
                return Math.pow(Math.min(64 / size, 1), 0.4) * this.getZoom();
            }
            return LM.scale * this.getZoom();
        },
        /* fit (0..1): zoom out to keep both multibox players on screen (getMultiboxFrame).
         * Frame-rate-independent: was (9*old + new)/10 per frame → converges as 0.9^n,
         * which made 144 Hz zoom 2.4× faster than 60 Hz.  Now uses the same pow()
         * approach as the camera lerp so the zoom speed is the same at every refresh rate. */
        setScale(size, fit, unitPlaying) {
            if (!(fit > 0 && fit < 1)) fit = 1;
            var target = this.getTargetScale(size, unitPlaying) * fit;
            /* the original glide: (9*scale + target)/10 per frame at 60 fps. Zooming out to a
             * multibox frame that fits more than one player (fit < 1) goes as fast as the camera
             * centre (2/3 a frame, setView): at 10 % a frame a far unit taking the focus with "View
             * on middle of both (when close)" stayed off screen while the centre was already there */
            var k = 1 - Math.pow(fit < 1 && target < this.scale ? 1 / 3 : 0.9, this._lmFrameF || 1);
            this.scale += (target - this.scale) * k;
            LM.viewScale = this.scale;
        },
        /*
         * ═══════════════════════════════════════════════════════════════════
         * MULTIBOX CAMERA
         * ═══════════════════════════════════════════════════════════════════
         *
         * null while no multibox unit is alive and placed on the map: the
         * normal camera. Otherwise { x, y, zoom, both, size } (one reused
         * object: read it before the next call). Every player of ours placed
         * on the map takes part (P1 and P2..P6 in slot order, lmMbEachPlayer;
         * never a Full Map or in-game spectator):
         *
         *  - the camera starts on the player you control (the main player
         *    while the focused unit has no place on the map; the first placed
         *    unit that is not stalled when the main player is dead and the
         *    focused one is not placed);
         *  - "View on middle of the players (when close)": each other player
         *    has its weight with the player you control alone, smoothstep of
         *    the fit of the box around both between FAR and NEAR. The camera
         *    moves from the controlled player by the largest weight to the
         *    middle of the box around the controlled player and every other
         *    one, each pulled in from the controlled player's box by its weight
         *    against the largest, and zooms out by that weight to fit that box
         *    (as far as 80 % of the normal zoom). It never jumps when players
         *    drift apart or together, gives the same frame whichever slots
         *    the same places are in, and with two players it is the two-player
         *    rule as it was, bit for bit;
         *  - "View on middle of all players (always, also when far apart)":
         *    every placed player at weight 1: the middle of the box around all
         *    of them, zoomed out at most to 80 % (players further apart stay
         *    off screen: it centres, it does not fit; legacy middleMultiView
         *    centred without any zoom);
         *  - neither: only the player you control.
         *
         * A stalled unit (lmMbCameraCollect: no world update for
         * LM_MB_STALL_MS) is never one of the others: its last seen place does
         * not pull the camera. both = the largest weight used (0 = only the
         * controlled player). size: the controlled player's size, for Auto zoom.
         */
        getMultiboxFrame(mainSize) {
            if (!LM.multiBoxPlayerExists || typeof spects === 'undefined' || !spects || !spects.length) return null;
            var f = this._lmMbCam || (this._lmMbCam = { boxes: [], who: [], n: 0, units: 0, mainSize: 0, now: 0, out: { x: 0, y: 0, zoom: 1, both: 0, size: 0 } });
            f.n = f.units = 0;
            f.mainSize = mainSize;
            f.now = Date.now();
            lmMbEachPlayer(lmMbCameraCollect, f);
            for (var i = f.n; i < f.who.length; i++) f.who[i] = null;
            if (!f.units) return null;
            var focus = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : null, a = -1;
            for (i = 0; focus && i < f.n; i++) if (f.who[i] === focus) a = i;
            for (i = 0; a < 0 && i < f.n; i++) if (!f.boxes[i].stall) a = i;
            if (a < 0) a = 0;
            var act = f.boxes[a], out = f.out;
            var x = act.x, y = act.y, zoom = 1, both = 0;
            /* one choice in two switches: "middle of both" always (middleMultiView, also its hotkey)
             * wins over "middle of both when close" (middleMultiViewWhenClose), so the hotkey turns the
             * always-view on and off over the when-close one */
            var mode = defaultmapsettings.middleMultiView ? 2 : defaultmapsettings.middleMultiViewWhenClose ? 1 : 0;
            if (mode && f.n > 1) {
                var baseScale = this.getTargetScale(act.size, true);
                var cw = (this.canvasWidth || 1) * 0.9, ch = (this.canvasHeight || 1) * 0.9, bs = baseScale > 0 ? baseScale : 1;
                var b, x0, x1, y0, y1, fit, w;
                /* each other player's weight with the controlled one alone: no slot order */
                for (i = 0; i < f.n; i++) {
                    b = f.boxes[i];
                    b.w = 0;
                    if (i === a || b.stall) continue;
                    x0 = Math.min(act.minX, b.minX); x1 = Math.max(act.maxX, b.maxX);
                    y0 = Math.min(act.minY, b.minY); y1 = Math.max(act.maxY, b.maxY);
                    /* zoom factor that fits the box (with a 5 % margin each side); >= 1: it already fits */
                    fit = Math.min(cw / Math.max(1, x1 - x0), ch / Math.max(1, y1 - y0)) / bs;
                    w = mode === 2 ? 1 : lmSmoothstep(LM_MB_CAMERA_FAR, LM_MB_CAMERA_NEAR, fit);
                    if (!(w > 0)) continue;
                    b.w = w;
                    if (w > both) both = w;
                }
                if (both > 0) {
                    /* the box: the controlled player's, widened towards each other player by its
                     * weight against the largest (all of it at the largest) */
                    var minX = act.minX, maxX = act.maxX, minY = act.minY, maxY = act.maxY, r;
                    for (i = 0; i < f.n; i++) {
                        b = f.boxes[i];
                        if (!(b.w > 0)) continue;
                        x0 = Math.min(act.minX, b.minX); x1 = Math.max(act.maxX, b.maxX);
                        y0 = Math.min(act.minY, b.minY); y1 = Math.max(act.maxY, b.maxY);
                        r = b.w / both;
                        if (r < 1) {
                            x0 = act.minX + (x0 - act.minX) * r; x1 = act.maxX + (x1 - act.maxX) * r;
                            y0 = act.minY + (y0 - act.minY) * r; y1 = act.maxY + (y1 - act.maxY) * r;
                        }
                        if (x0 < minX) minX = x0;
                        if (x1 > maxX) maxX = x1;
                        if (y0 < minY) minY = y0;
                        if (y1 > maxY) maxY = y1;
                    }
                    fit = Math.min(cw / Math.max(1, maxX - minX), ch / Math.max(1, maxY - minY)) / bs;
                    x += ((minX + maxX) / 2 - x) * both;
                    y += ((minY + maxY) / 2 - y) * both;
                    zoom += (Math.min(1, Math.max(LM_MB_CAMERA_NEAR, fit)) - zoom) * both;
                }
            }
            out.x = x;
            out.y = y;
            out.zoom = zoom;
            out.both = both;
            out.size = act.size;
            return out;
        },
        getZoom() {
            return Math.max(this.canvasWidth / 1080, this.canvasHeight / 1920) * LM.zoomValue;
        },
        /* The screen cull of a cell: the Canvas2D cell pass of renderFrame and the WebGL jelly
         * batch (drawWebGLCellBatch) leave out a cell of which nothing reaches the screen.
         * This is the part of the frame (_lmCellOffScreen reads it): the screen is the camera
         * box of this frame before calMinMax grew it by the server views (LM.camMin/Max). The
         * cells the server sends off screen keep their jelly simulation, opponent colours and
         * rings by that grown box, but with the view of the server larger than the screen
         * (zoomed in, phones) every one of them was painted, body, skin and labels, each frame:
         * 790 cells in the bench scene of 1000 cells without jelly at zoom 1, render p50
         * 12.6 -> 3.4 ms. 1000 more units with the Expanding Land map deformation
         * (_lmDeformCullPad). on: false when the camera is not known (nothing is culled). */
        _lmCellCullFrame() {
            var st = this._lmCcSt || (this._lmCcSt = {
                on: false, names: false, auto: false, ns: 1, scale: 1, noNick: 0, pad: 0,
                minX: 0, maxX: 0, minY: 0, maxY: 0, vid: null, wide: false
            });
            /* the nick the text pass draws is targetNick (cell.nick is only set where a nick is
             * laid out: a cell never drawn yet has none), unless names are hidden for it */
            st.names = !defaultmapsettings.noNames;
            st.auto = !!defaultmapsettings.autoHideNames;
            st.ns = defaultSettings.namesScale;
            var scale = st.scale = this.scale || 1;
            st.noNick = 600 / scale;
            var pad = st.pad = this._lmDeformCullPad();
            var hw = this.canvasWidth * 0.5 / scale, hh = this.canvasHeight * 0.5 / scale;
            st.minX = this.camX - hw - pad; st.maxX = this.camX + hw + pad;
            st.minY = this.camY - hh - pad; st.maxY = this.camY + hh + pad;
            st.on = Number.isFinite(st.minX) && Number.isFinite(st.maxX) && Number.isFinite(st.minY) && Number.isFinite(st.maxY);
            /* Video skin music: a teammate's video plays while his cell is drawn (paused 3 s
             * after the last draw) and is heard while his cell is in the world
             * (lmVideoSkinRegistry, top 5 and "in view"): his cells keep the grown box, so
             * his music goes on while he is off screen, as before. Nicks as the registry's
             * normNick. */
            st.vid = null;
            var t5 = application.top5;
            if (st.on && defaultmapsettings.videoSkins && defaultmapsettings.videoSkinsMusic2 && t5 && t5.length) {
                var vid = st.vid = this._lmDcVid || (this._lmDcVid = new Set());
                vid.clear();
                for (var ti = 0; ti < t5.length; ti++) if (t5[ti] && t5[ti].nick) vid.add(String(t5[ti].nick).replace(/\s{2,}/g, ' '));
            }
            st.wide = Number.isFinite(LM.camMinX) && Number.isFinite(LM.camMaxX) && Number.isFinite(LM.camMinY) && Number.isFinite(LM.camMaxY);
            return st;
        },
        /* Whether nothing of the cell reaches the screen of st (_lmCellCullFrame, st.on): body,
         * skin, rings, hats, teammate indicator and labels. Its margin: 4 radii (hats, rings),
         * its radius + 160 (the teammate indicator above it), its special effect (12 radii for
         * a White Arrow while its intro can still run, the waves of a Panic At Disco dancer),
         * half its nick width as last laid out (grown with the cell, the zoom out and the names
         * scale since), for a nick not laid out yet the reach of its labels (_lmCullNickReach).
         * A blanket 600 screen pixels for every cell kept ~120 off-screen cells of the map in
         * the Canvas2D pass each frame. A cell with a chat bubble is never left out (the bubble
         * can be wide), nor a top-5 teammate with video skin music while he is in the grown box. */
        _lmCellOffScreen(cell, st) {
            var s = cell.size, r = s + 160, nw = cell._lmNickW, nk = cell.targetNick;
            if (4 * s > r) r = 4 * s;
            /* special effects (cell.drawSpecialSkin, with the eat pulse): the images lie within
             * 2.5 radii, inside the 4; the White Arrow grows to 11.5 radii in the first 5 s after
             * its first draw (_lmSpFxReach: 12 until window.testAnimatCells); a Panic At Disco
             * dancer moves and restarts the waves (drawWaves, out to its split reach) where it is
             * drawn, so it stays drawn while they can reach the screen */
            if (nk && typeof SpecialEffectPlayers !== 'undefined' && SpecialEffectPlayers) {
                var fx = SpecialEffectPlayers[nk];
                if (typeof fx === 'string' && fx) {
                    var fr = this._lmSpFxReach(fx) * s * (1 + _EAT_PULSE_MAGNITUDE);
                    if (fx.indexOf('PanicAtDisco') !== -1 && lmPhysicsRules.quickDoubleSplitReach(s) > fr) fr = lmPhysicsRules.quickDoubleSplitReach(s);
                    if (fr > r) r = fr;
                }
            }
            if (nk && st.names && !(st.auto && !cell.isPlayerCell && application.setAutoHideCellInfo(s))) {
                if (nw !== undefined && nw > 0 && cell._lmNickT === nk) {
                    var nr = cell._lmNickR, ns = cell._lmNickS, nq = cell._lmNickQ;
                    nw *= 0.5;
                    if (nr !== undefined && s > nr) nw *= s / nr;
                    if (ns !== undefined && st.scale < ns) nw *= ns / st.scale;
                    /* names scale raised since */
                    if (nq !== undefined && st.ns > nq) nw *= st.ns / nq;
                    if (nw > r) r = nw;
                } else if (cell.x + r < st.minX || cell.x - r > st.maxX || cell.y + r < st.minY || cell.y - r > st.maxY) {
                    /* (measured only for a cell whose body and rings are off screen) */
                    nw = this._lmCullNickReach(cell);
                    if (nw < 0) r += st.noNick;
                    else if (nw > r) r = nw;
                }
            }
            if (!(cell.x + r < st.minX || cell.x - r > st.maxX || cell.y + r < st.minY || cell.y - r > st.maxY)) return false;
            if (cell.lmChatLine()) return false;
            var pad = st.pad;
            return !(st.vid && nk && st.vid.has(String(nk).replace(/\s{2,}/g, ' ')) && (!st.wide ||
                !(cell.x + r < LM.camMinX - pad || cell.x - r > LM.camMaxX + pad ||
                    cell.y + r < LM.camMinY - pad || cell.y - r > LM.camMaxY + pad)));
        },
        /* The reach (world units from the cell centre) of the labels of a cell whose nick was
         * never laid out: the WebGL cells (and the jelly bodies) lay it out only for a chat
         * bubble or merge timer, so most of them never have one. The larger of the extents
         * the WebGL label (_lmLabelExt) and the Canvas2D raster (_lmLabelExt2D) can take, both
         * from the nick measured once with the label font (_lmNickEm) and room for the raster
         * rounding and stroke. -1 without the text canvas of the WebGL renderer (nothing
         * measured: the cull keeps its 600 screen pixels). */
        _lmCullNickReach(cell) {
            if (!this._textCtx || typeof this._lmLabelExt !== 'function') return -1;
            this._lmLabelExt(cell);
            var w = this._lmExtW > this._lmExtH ? this._lmExtW : this._lmExtH;
            this._lmLabelExt2D(cell);
            if (this._lmExtW > w) w = this._lmExtW;
            if (this._lmExtH > w) w = this._lmExtH;
            return w;
        },
        /* Finalize frame CPU duration once per rendered frame (after outer RAF overlay + Pixi present when wrapped). */
        _lmFinishRenderTiming(startedAt?: number) {
            var t0 = startedAt !== undefined ? startedAt : this.renderStarted;
            if (!(t0 >= 0)) return;
            this.renderingDelay += (this.lastRenderingDelay = performance.now() - t0); /* one clock read for the frame's time */
            if (window.clientProfiler) window.clientProfiler.recordFrame(this.lastRenderingDelay);
            drawRender.renderTime += this.lastRenderingDelay;
            drawRender.counterTime++;
            if ((drawRender.fps > 0 && drawRender.counterTime >= drawRender.fps) || drawRender.counterTime >= 500) {
                if (drawRender.counterTime > 8) {
                    this.averageRenderTime = (drawRender.renderTime / drawRender.counterTime).toFixed(2);
                }
                /* Start a new window, otherwise the average froze after 500 frames. */
                drawRender.renderTime = 0;
                drawRender.counterTime = 0;
            }
        },
        renderFrame() {
            /* Frame id: lets cell.draw() tell whether jelly points were updated this frame. */
            this._jellyFrameId = (this._jellyFrameId || 0) + 1;
            //await this.sleep(4); //Sonia5
            //this.ctx.start2D();
            this.renderStarted = performance.now()
            var _now = Date.now();
            /* the GL canvas (base + 3): cleared to transparent with the frame blend, or hidden while
             * WebGL acceleration is off (_lmGlFrameStart) */
            this._lmGlFrameStart(_now);
            /* skin LRU stamps use the frame time (cleared again after the frame in render()) */
            if (typeof application !== 'undefined' && application) application._lmTouchNow = _now;
            /* Per-frame caches — avoids per-cell string scans and Date allocations */
            LM._isReplay = !!(LM.ws && LM.ws.includes("replay"));
            this._frameSeconds = ~~(_now / 1000) % 60; /* Date.getSeconds() equivalent */
            this._lmFrameHours(_now); /* only once per frame, not per cell */
            /* Background-tab recovery: if >1s since last render, the tab was hidden.
             * Snap all cells to their target positions instantly to avoid stale ghosts. */
            if (LM.time && (_now - LM.time) > 1000) {
                for (i = 0; i < LM.cells.length; i++) {
                    var _c = LM.cells[i];
                    if (!_c) continue; // a sparse list must not abort recovery after a stall
                    _c.x = _c.targetX;
                    _c.y = _c.targetY;
                    _c.size = _c.targetSize;
                    _c.time = _now;
                }
                /* Also snap camera to current view to avoid drifting from old position */
                this.camX = LM.viewX;
                this.camY = LM.viewY;
            }
            /* No duplicate-id pass over LM.cells here: each id is listed once by
             * construction. A cell is listed only when it is created for an id that
             * indexedCells does not have (main and unit packet handlers), and every removal
             * or reset takes a cell out of both. The pass went over the whole world (a Map entry per
             * cell) after every packet once it held 2500 cells, and found nothing.
             * Test developers/tests/worldloops.js. */
            LM.time = _now;
            for (i = 0; i < LM.cells.length; i++) {
                if (!LM.cells[i]) continue;
                LM.cells[i].moveCell();
            }
            this.setView();
            /* Precompute viewport bounds once per frame (#7), right after the camera moved:
             * compareCells below culls by them (it ran before them and judged the cells
             * against the last frame's view, so after a camera jump the cells at the new
             * place had no opponent colour or split ring for a frame) */
            var _invScale = 1.0 / (this.scale || 1);
            LM.camMinX = this.camX - this.canvasWidth * 0.5 * _invScale;
            LM.camMinY = this.camY - this.canvasHeight * 0.5 * _invScale;
            LM.camMaxX = this.camX + this.canvasWidth * 0.5 * _invScale;
            LM.camMaxY = this.camY + this.canvasHeight * 0.5 * _invScale;
            LM.getCursorPosition();
            LM.sortCells();
            /* which copy of a cell seen by several connections is drawn, before the opponent
             * colours, rings and ranges look at the cells (they skip the hidden ones) */
            lmMbFrameHide();
            /* Dying Light on or off for this frame's skins and background (one check per cell) */
            lmDlSync();
            LM.compareCells();
            /* Build chat/command lookup map once per frame — with message filters */
            var _chatMap = this._chatLookup || (this._chatLookup = new Map());
            _chatMap.clear();
            /* LM.time: the number _now above */
            var _now: number = LM.time;
            /* the nick field's value read each frame (one id lookup, no jQuery): it is also set
             * without input/change events (profile arrows, auto-join, chat links), and a cached
             * copy then showed your own bubble with "show my own chat" off */
            var _nickEl =  ((document.getElementById('nick')) as HTMLInputElement | null);
            var _myNick = (_nickEl && _nickEl.value) || null;
            var _lastSentNick = application.lastSentNick;
            var _showOwn = defaultmapsettings.showChatMyOwn;
            /* the bubbles (cell.lmChatLine, canUseWebGLScene) are its only readers and both
             * need showChat: no scan without it. The histories are in arrival order (Date.now
             * stamps), so the newest-first scans stop at the first line past the 15 s. */
            var _chOn = defaultmapsettings.showChat;
            var _ch = application.chatHistory;
            for (var _ci = _chOn ? _ch.length - 1 : -1; _ci >= 0; _ci--) {
                var _ce = _ch[_ci];
                if (!(_now - _ce.time < 15000)) break;
                if (_ce.nick && !_ce.noBubble && !_chatMap.has(_ce.nick)) {
                    var _msg = _ce.message;
                    if (_msg && !_msg.includes('emoticon') && !_msg.includes('<img src') &&
                        !_msg.includes('DosAttack') && !_msg.includes('DosFight') &&
                        !_msg.includes('DosRun') && !_msg.includes('https://agar.io/sip=151.80.91.73:1511')) {
                        var _isSelf = (_ce.nick === _myNick || _ce.nick === _lastSentNick);
                        if (!_isSelf || _showOwn) {
                            _chatMap.set(_ce.nick, _ce);
                        }
                    }
                }
            }
            var _cmd = application.commandHistory;
            for (var _ci2 = _chOn ? _cmd.length - 1 : -1; _ci2 >= 0; _ci2--) {
                var _ce2 = _cmd[_ci2];
                if (!(_now - _ce2.time < 15000)) break;
                if (_ce2.nick) {
                    var _isSelf2 = (_ce2.nick === _myNick || _ce2.nick === _lastSentNick);
                    if (!_isSelf2 || _showOwn) {
                        var _existing = _chatMap.get(_ce2.nick);
                        if (!_existing || _ce2.time > _existing.time) {
                            _chatMap.set(_ce2.nick, _ce2);
                        }
                    }
                }
            }
            /* Precompute per-frame constants for cell draw (#2, #3) */
            this._skinHalf = (_now % 60000) >= 30000; /* animated skin frame toggle: 30 seconds per frame (vanilla Agar.io) */
            /* Reuse the same object instead of allocating a new one every frame */
            var _ds = this._drawSettings || (this._drawSettings = {});
            _ds.optimizedNames = defaultmapsettings.optimizedNames;
            _ds.shortMass = defaultmapsettings.shortMass;
            _ds.virMassShots = defaultmapsettings.virMassShots;
            _ds.namesStroke = defaultmapsettings.namesStroke;
            _ds.massStroke = defaultmapsettings.massStroke;
            /* no 2D context (setCanvas found no canvas): nothing below can be drawn; it threw here
             * before (render() caught and logged it) */
            if (!this.ctx) return;
            this.ctx.clearRect(0, 0, this.canvasWidth * (this.dpr || 1), this.canvasHeight * (this.dpr || 1));
            this.ctx.save();
            this.ctx.scale(this.dpr || 1, this.dpr || 1);
            this.ctx.save();
            this.ctx.translate((this.canvasWidth / 2) -
                    (this.camX * this.scale), (this.canvasHeight / 2) -
                    (this.camY * this.scale)
            );
            this.ctx.scale(
                this.scale,
                this.scale
            );
            /*
             * ============================================================
             * EXPANDING LAND — COMPLETE RENDER-STACK SCREEN SHAKE
             * ============================================================
             *
             * Do NOT shake only this.ctx.
             *
             * Legend Mod now has independent rendering surfaces:
             *
             *      backgroundCanvas
             *      gridCanvas
             *      canvas
             *      glCanvas
             *      overlayCanvas
             *
             * A Canvas2D translate therefore cannot move GPU-rendered cells.
             *
             * Shake all surfaces at DOM-compositor level instead.
             *
             * Values below are SCREEN pixels, so they must NOT be divided
             * by camera zoom.
             */
            var _shakeScreenX =
                0;
            var _shakeScreenY =
                0;
            if (
                _screenShakeStart &&
                !defaultmapsettings.reducedMotion
            ) {
                var _shakeElapsed =
                    Date.now() -
                    _screenShakeStart;
                if (
                    _shakeElapsed >= 0 &&
                    _shakeElapsed <
                        _SCREEN_SHAKE_DURATION
                ) {
                    /*
                     * Linear time remaining:
                     *
                     *      1.0 at impact
                     *      0.0 at 300 ms
                     */
                    var _shakeDecay =
                        1 -
                        (
                            _shakeElapsed /
                            _SCREEN_SHAKE_DURATION
                        );
                    /*
                     * Quadratic decay makes the first impact strong but
                     * rapidly settles instead of continuously vibrating.
                     */
                    _shakeDecay *=
                        _shakeDecay;
                    var _shakeAmplitude =
                        _SCREEN_SHAKE_AMPLITUDE *
                        _shakeDecay;
                    _shakeScreenX =
                        (
                            Math.random() *
                            2 -
                            1
                        ) *
                        _shakeAmplitude;
                    _shakeScreenY =
                        (
                            Math.random() *
                            2 -
                            1
                        ) *
                        _shakeAmplitude;
                }
                else {
                    _screenShakeStart =
                        0;
                }
            }
            /*
             * Empty transform after the shake ends restores every layer to
             * its exact normal location.
             */
            var _shakeCssTransform =
                (
                    _shakeScreenX !== 0 ||
                    _shakeScreenY !== 0
                )
                    ? (
                        'translate3d(' +
                        _shakeScreenX.toFixed(2) +
                        'px,' +
                        _shakeScreenY.toFixed(2) +
                        'px,0)'
                    )
                    : '';
            /*
             * ============================================================
             * EXPANDING LAND — ORIGINAL WORKING SERVER-JOIN ENTRANCE
             * ============================================================
             *
             * The working morning OLDogario.v4.js used:
             *
             *      LM._elWorldEntrance
             *
             * armed directly by the LW beacon.
             *
             * It then ran a 3500 ms:
             *
             *      scale spring
             *      rotation unwind
             *      alpha fade-in
             *
             * around the MAP CENTER.
             *
             *
             * THAT is the joining effect that disappeared.
             *
             *
             * The renderer has changed since that version:
             *
             *      backgroundCanvas
             *      gridCanvas
             *      canvas
             *      glCanvas
             *
             * are now independent rendering surfaces.
             *
             * Therefore copying the old:
             *
             *      this.ctx.scale(...)
             *
             * literally would affect Canvas2D only and would leave the
             * current WebGL world behind.
             *
             * Use the EXACT old timing/math, but apply the final visual
             * transform to ALL WORLD SURFACES together.
             *
             *
             * This changes VISUAL PRESENTATION ONLY.
             *
             * It does NOT modify:
             *
             *      LM.mapMinX / mapMaxX
             *      cell coordinates
             *      server coordinates
             *      movement
             *      collision
             *      mouse coordinates
             *      jelly points
             *
             * Opcode 200 is NOT involved.
             * ============================================================
             */
            /*
             * Defaults when no entrance is active.
             */
            this._elEntranceScale =
                1.0;
            this._elEntranceRotation =
                0.0;
            this._elEntranceAlpha =
                1.0;
            var _elEntranceRunning =
                false;
            if (
                LM._elWorldEntrance &&
                LM._elWorldEntrance.active
            ) {
                var _elFx =
                    LM._elWorldEntrance;
                var _elElapsed =
                    Date.now() -
                    _elFx.startTime;
                /*
                 * EXACT duration from OLDogario.v4.js.
                 */
                var _EL_DURATION =
                    3500;
                if (
                    _elElapsed >=
                        _EL_DURATION ||
                    defaultmapsettings.reducedMotion
                ) {
                    _elFx.active =
                        false;
                }
                else {
                    _elEntranceRunning =
                        true;
                    var _elT =
                        _elElapsed /
                        _EL_DURATION;
                    /*
                     * ====================================================
                     * EXACT OLD DAMPED SCALE SPRING
                     * ====================================================
                     *
                     * x(t) =
                     *
                     *      1 - exp(-ζt) * cos(ωt)
                     *
                     * Original values:
                     *
                     *      damping   = 5.5
                     *      frequency = 4π
                     *      time ×3
                     */
                    var _spring_zeta =
                        5.5;
                    var _spring_omega =
                        4.0 *
                        Math.PI;
                    var _spring_t =
                        _elT *
                        3.0;
                    var _elScale =
                        1.0 -
                        Math.exp(
                            -_spring_zeta *
                            _spring_t
                        ) *
                        Math.cos(
                            _spring_omega *
                            _spring_t
                        );
                    /*
                     * Original implementation never allowed a literal zero
                     * transform.
                     */
                    _elScale =
                        Math.max(
                            0.001,
                            _elScale
                        );
                    this._elEntranceScale =
                        _elScale;
                    /*
                     * ====================================================
                     * EXACT OLD ROTATION UNWIND
                     * ====================================================
                     *
                     * Starts around 12 degrees and springs back to zero.
                     */
                    var _rotAmplitude =
                        0.21;
                    var _rot_omega =
                        3.0 *
                        Math.PI;
                    this._elEntranceRotation =
                        _rotAmplitude *
                        Math.exp(
                            -_spring_zeta *
                            _spring_t
                        ) *
                        Math.sin(
                            _rot_omega *
                            _spring_t
                        );
                    /*
                     * ====================================================
                     * EXACT OLD ALPHA FADE
                     * ====================================================
                     *
                     * 0 -> 1 during first 15% of the entrance.
                     */
                    var _alphaT =
                        Math.min(
                            1.0,
                            _elT /
                            0.15
                        );
                    this._elEntranceAlpha =
                        _alphaT *
                        _alphaT;
                }
            }
            /* With no shake and no entrance the layers keep the reset styles written once when the
             * last effect ended: no strings, closure or style reads every frame for nothing. */
            var _elLayersIdle = !_shakeCssTransform && !_elEntranceRunning && this._elEntranceAlpha === 1;
            if (!_elLayersIdle || !this._elLayersReset) {
            /*
             * ============================================================
             * CALCULATE THE MAP CENTER IN SCREEN COORDINATES
             * ============================================================
             *
             * OLD code performed:
             *
             *      translate(mapCenter)
             *      rotate()
             *      scale()
             *      translate(-mapCenter)
             *
             * CSS transform-origin gives the current multi-canvas renderer
             * the same map-center pivot.
             */
            var _elMapCX =
                (
                    Number(
                        LM.mapMinX
                    ) +
                    Number(
                        LM.mapMaxX
                    )
                ) *
                0.5;
            var _elMapCY =
                (
                    Number(
                        LM.mapMinY
                    ) +
                    Number(
                        LM.mapMaxY
                    )
                ) *
                0.5;
            /*
             * Defensive fallback.
             */
            if (
                !Number.isFinite(
                    _elMapCX
                )
            ) {
                _elMapCX =
                    this.camX ||
                    0;
            }
            if (
                !Number.isFinite(
                    _elMapCY
                )
            ) {
                _elMapCY =
                    this.camY ||
                    0;
            }
            /*
             * Convert world map centre -> viewport CSS pixels.
             */
            var _elOriginX =
                this.canvasWidth *
                    0.5 +
                (
                    _elMapCX -
                    (
                        this.camX ||
                        0
                    )
                ) *
                this.scale;
            var _elOriginY =
                this.canvasHeight *
                    0.5 +
                (
                    _elMapCY -
                    (
                        this.camY ||
                        0
                    )
                ) *
                this.scale;
            var _elTransformOrigin =
                _elOriginX.toFixed(
                    2
                ) +
                'px ' +
                _elOriginY.toFixed(
                    2
                ) +
                'px';
            /*
             * Preserve the existing death screen shake.
             *
             * During entrance:
             *
             *      shake
             *        +
             *      old rotation
             *        +
             *      old spring scale
             */
            var _worldCssTransform =
                _shakeCssTransform;
            if (
                _elEntranceRunning
            ) {
                var _entranceTransform =
                    'rotate(' +
                    this
                        ._elEntranceRotation
                        .toFixed(
                            6
                        ) +
                    'rad) scale(' +
                    this
                        ._elEntranceScale
                        .toFixed(
                            6
                        ) +
                    ')';
                if (
                    _worldCssTransform
                ) {
                    _worldCssTransform +=
                        ' ' +
                        _entranceTransform;
                }
                else {
                    _worldCssTransform =
                        _entranceTransform;
                }
            }
            var _worldOpacity =
                String(
                    this
                        ._elEntranceAlpha
                );
            /*
             * ============================================================
             * ONE APPLICATION FUNCTION FOR THE COMPLETE WORLD STACK
             * ============================================================
             */
            var _applyEntranceToWorldLayer =
                function (
                    layer: HTMLElement | null | undefined
                ) {
                    if (
                        !layer
                    ) {
                        return;
                    }
                    if (
                        layer
                            .style
                            .transform !==
                            _worldCssTransform
                    ) {
                        layer
                            .style
                            .transform =
                            _worldCssTransform;
                    }
                    /*
                     * The origin only matters while a transform is set; it
                     * follows the camera, so writing it with no transform
                     * restyled four full-screen layers every frame for nothing.
                     */
                    if (
                        _worldCssTransform &&
                        layer
                            .style
                            .transformOrigin !==
                            _elTransformOrigin
                    ) {
                        layer
                            .style
                            .transformOrigin =
                            _elTransformOrigin;
                    }
                    if (
                        layer
                            .style
                            .opacity !==
                            _worldOpacity
                    ) {
                        layer
                            .style
                            .opacity =
                            _worldOpacity;
                    }
                };
            /*
             * Lowest custom-background layer.
             */
            _applyEntranceToWorldLayer(
                this.backgroundCanvas
            );
            /*
             * WebGL grid / map-material / food / map debris layer.
             */
            _applyEntranceToWorldLayer(
                this.gridCanvas
            );
            /*
             * Canvas world fallback / labels / helpers.
             */
            _applyEntranceToWorldLayer(
                this.canvas
            );
            /*
             * Main WebGL cell / virus / skin world.
             */
            _applyEntranceToWorldLayer(
                this.glCanvas
            );
            /*
             * ============================================================
             * FOREGROUND OVERLAY AND THE WORLD ENTRANCE
             * ============================================================
             *
             * While the death cinematic is on it, the overlay keeps only its
             * existing shake. Otherwise during the join entrance it turns and
             * fades with the world layers: it holds world marks and cells of
             * a WebGL frame (_lmFgHeld), which Canvas2D draws on this.canvas.
             */
            var _elOverlayWorld =
                _elEntranceRunning &&
                !(_elDeathVisual && _elDeathVisual.active);
            var _elOverlayTransform =
                _elOverlayWorld ? _worldCssTransform : _shakeCssTransform;
            var _elOverlayOpacity =
                _elOverlayWorld ? _worldOpacity : '1';
            if (
                this.overlayCanvas &&
                this.overlayCanvas
                    .style
                    .transform !==
                    _elOverlayTransform
            ) {
                this.overlayCanvas
                    .style
                    .transform =
                    _elOverlayTransform;
            }
            if (
                this.overlayCanvas &&
                _elOverlayWorld &&
                this.overlayCanvas
                    .style
                    .transformOrigin !==
                    _elTransformOrigin
            ) {
                this.overlayCanvas
                    .style
                    .transformOrigin =
                    _elTransformOrigin;
            }
            if (
                this.overlayCanvas &&
                this.overlayCanvas
                    .style
                    .opacity !==
                    _elOverlayOpacity
            ) {
                this.overlayCanvas
                    .style
                    .opacity =
                    _elOverlayOpacity;
            }
            } /* end of the layer styles (_elLayersIdle) */
            this._elLayersReset = _elLayersIdle;
            /*
             * ── Expanding Land: per-frame map deformation physics ──
             * Measures actual border velocity and drives the damped strain spring.
             * Does NOT apply any Canvas transform — deformWorldPoint() is used
             * individually by border, grid, food, and debris drawing code.
             */
            if (
                this.isLegendWorldMapDeformationServer &&
                this.isLegendWorldMapDeformationServer()
            ) {
                this.updateLegendWorldMapDeformation(
                    performance.now()
                );
            }
            try {
                var _tGrid = performance.now();
                /* part timers of the dense-world bench (developers/tests/lib/bench-scene.js; null in play) */
                var _lmScGrid = window._lmScope ? window._lmScope.b('grid') : -1;
                /* the grid context polled once per frame before its first pass: lost and its event
                 * not seen yet, its members are dropped now and Canvas draws these layers (_lmGridMarkLost) */
                if (!this._lmPixi && this.gridGl && this.gridGl.isContextLost()) this._lmGridMarkLost(this.gridCanvas);
                /*
                 * ============================================================
                 * EXPANDING LAND — ACTUAL WEBGL MAP MATERIAL
                 * ============================================================
                 *
                 * Normal servers:
                 *
                 *      existing procedural WebGL grid
                 *      existing Canvas sectors
                 *      existing Canvas map border
                 *
                 *
                 * Expanding Land while the material field is active:
                 *
                 *      deformed grid       -> gridGl
                 *      deformed sectors    -> gridGl
                 *      deformed border     -> gridGl
                 *
                 *
                 * gridGl is physically BELOW both possible cell backends,
                 * so these objects cannot cover player cells.
                 */
                var _elMapMaterialActive =
                    !!(
                        this.isLegendWorldMapDeformationVisible &&
                        this.isLegendWorldMapDeformationVisible()
                    );
                var _elMapMaterialHandled =
                    false;
                if (
                    _elMapMaterialActive
                ) {
                    /*
                     * One clean lower-layer frame.
                     *
                     * drawLegendWorldMapMaterialWebGL() then repopulates it
                     * with the deformed grid / sectors / border.
                     */
                    this.clearWebGLGrid();
                    try {
                        _elMapMaterialHandled =
                            this
                                .drawLegendWorldMapMaterialWebGL();
                    }
                    catch (
                        elMapMaterialError
                    ) {
                        console.error(
                            '[Expanding Land WebGL Map Material] Draw failed; using Canvas fallback:',
                            elMapMaterialError
                        );
                        _elMapMaterialHandled =
                            false;
                    }
                    /*
                     * Functionality-preserving emergency fallback.
                     *
                     * This is NOT the normal active path.
                     */
                    if (
                        !_elMapMaterialHandled &&
                        defaultmapsettings.showGrid &&
                        /* PixiJS: in the bg layer, where Canvas2D draws it (_lmPxRasterIn) */
                        !(this._lmPixi && this._lmPxRasterIn(0, (gc) => this.drawGrid(gc)))
                    ) {
                        this.drawGrid(
                            this.ctx
                        );
                    }
                }
                else {
                    /*
                     * Every non-Expanding-Land server keeps the existing
                     * renderer unchanged.
                     */
                    if (
                        defaultmapsettings.showGrid
                    ) {
                        /* no WebGL2 grid layer (unsupported or context lost): Canvas grid. PixiJS:
                         * in the bg layer, where Canvas2D draws it (_lmPxRasterIn), and the food
                         * layer is this frame's (clearWebGLGrid) */
                        if (!this.drawWebGLGridShader()) {
                            if (this._lmPixi && this._lmPxRasterIn(0, (gc) => this.drawGrid(gc))) this.clearWebGLGrid();
                            else this.drawGrid(
                                this.ctx
                            );
                        }
                    }
                    else {
                        this.clearWebGLGrid();
                    }
                }
                /*
                 * ============================================================
                 * DEDICATED BACKGROUND IMAGE CANVAS
                 * ============================================================
                 *
                 * Keep custom bitmap backgrounds untouched.
                 *
                 * They are the lowest background layer and are NOT the
                 * deformation geometry itself.
                 */
                /* (PixiJS too: the picture stays on backgroundCanvas, under what modules put above
                 * it, as Dying Light's side figures, and under the overlays at #canvas's place) */
                if (
                    this.backgroundCtx &&
                    /* the same background drawCustomBackgrounds draws (Dying Light's scene) */
                    (defaultSettings.customBackground || (_lmDl && lmDlBackground()))
                ) {
                    var bg = this.backgroundCtx;
                    this._lmBgDirty = true;
                    bg.setTransform(1, 0, 0, 1, 0, 0);
                    bg.clearRect(0, 0, bg.canvas.width, bg.canvas.height);
                    bg.save();
                    try {
                        var d = this.dpr || 1;
                        bg.scale(d, d);
                        bg.translate((this.canvasWidth / 2) - (this.camX * this.scale), (this.canvasHeight / 2) - (this.camY * this.scale)
                        );
                        bg.scale(this.scale, this.scale);
                        this.drawCustomBackgrounds(bg);
                    } finally {
                        bg.restore();
                    }
                }
                else if (
                    this.backgroundCtx &&
                    /* nothing else draws here: clear once after the last background, then skip */
                    this._lmBgDirty !== false
                ) {
                    /* a Dying Light scene that was shown is let go with it */
                    if (legendmod._lmMidDl || legendmod._lmMidPicNext || legendmod._lmMidPicTheme || legendmod._lmDlFog) {
                        legendmod.customMidPic = legendmod._lmMidPicNext = legendmod._lmMidPicTheme = null;
                        legendmod._lmMidDl = false;
                        legendmod._lmDlFog = legendmod._lmDlFogPat = legendmod._lmDlFogCtx = null;
                    }
                    var bgClr = this.backgroundCtx;
                    bgClr.setTransform(1, 0, 0, 1, 0, 0);
                    bgClr.clearRect(0, 0, bgClr.canvas.width, bgClr.canvas.height);
                    this._lmBgDirty = false;
                }
                /*
                 * ============================================================
                 * SECTORS
                 * ============================================================
                 *
                 * Expanding Land GPU material:
                 *
                 *      lines  -> already rendered by gridGl
                 *      labels -> draw only the text at deformed positions
                 *
                 * All other cases retain existing drawSectors().
                 */
                /* PixiJS: what is drawn on #canvas under the cells goes to the PixiJS
                 * layer under the cells (a stand-in 2D context, render-pixi-fx.js); null: #canvas */
                var _pxU = this._lmPixi ? this._lmPixiCtxFor(1) : null;
                if (
                    _elMapMaterialHandled
                ) {
                    if (
                        defaultmapsettings.showBgSectors
                    ) {
                        this.drawLegendWorldSectorLabelsOnly(
                            _pxU || this.ctx
                        );
                    }
                }
                else if (
                    defaultmapsettings.showBgSectors
                ) {
                    this.drawSectors(
                        _pxU || this.ctx,
                        LM.mapOffsetFixed,
                        defaultSettings.sectorsX,
                        defaultSettings.sectorsY,
                        LM.mapMinX,
                        LM.mapMinY,
                        LM.mapMaxX,
                        LM.mapMaxY,
                        defaultSettings.gridColor,
                        defaultSettings.sectorsColor,
                        defaultSettings.sectorsWidth,
                        true
                    );
                }
                /*
                 * Battle Royale remains completely unrelated.
                 */
                if (
                    LM.gameMode ===
                    ':battleroyale'
                ) {
                    var _pxBr = typeof this._lmPixiBattleCtx === 'function' ? this._lmPixiBattleCtx() : null;
                    this.drawBattleArea(
                        _pxBr || this.ctx
                    );
                }
                /*
                 * ============================================================
                 * MAP BORDER
                 * ============================================================
                 *
                 * When the Expanding Land material renderer succeeded,
                 * the border has ALREADY been rendered as deformable WebGL
                 * geometry on gridCanvas.
                 *
                 * Do not paint a second rigid Canvas rectangle over it.
                 */
                if (
                    !_elMapMaterialHandled &&
                    defaultmapsettings.showMapBorders
                ) {
                    var tempborderwidthradius =
                        (
                            defaultSettings.bordersWidth ||
                            20
                        ) /
                        2;
                    var _bMinX =
                        LM.mapMinX -
                        tempborderwidthradius;
                    var _bMinY =
                        LM.mapMinY -
                        tempborderwidthradius;
                    var _bMaxX =
                        LM.mapMaxX +
                        tempborderwidthradius;
                    var _bMaxY =
                        LM.mapMaxY +
                        tempborderwidthradius;
                    var _bBorderColor = _lmBorderColorNow();
                    var _bBorderCtx = defaultmapsettings.borderGlow
                        ? (typeof this._lmPixiBorderCtx === 'function' ? this._lmPixiBorderCtx(_bMinX, _bMinY, _bMaxX, _bMaxY, _bBorderColor, defaultSettings.bordersWidth) : null)
                        : (this._lmPixi && this._lmPixiCtxFor(1));
                    var _bDraw = (bc: CanvasRenderingContext2D) => this.drawMapBorders(
                        bc,
                        LM.mapOffsetFixed,
                        _bMinX,
                        _bMinY,
                        _bMaxX,
                        _bMaxY,
                        _bBorderColor,
                        defaultSettings.bordersWidth
                    );
                    /* PixiJS: a glow its map layer cannot draw (imported blur above 40, a deformed
                     * border) in that layer all the same (_lmPxRasterIn), not over the virus
                     * ranges, helpers and ghosts drawn after it */
                    if (_bBorderCtx) _bDraw(_bBorderCtx);
                    else if (!(this._lmPixi && this._lmPxRasterIn(1, _bDraw))) _bDraw(this.ctx);
                }
                if (window.clientProfiler) window.clientProfiler.recordGrid(performance.now() - _tGrid);
                if (_lmScGrid >= 0 && window._lmScope) window._lmScope.e(_lmScGrid);
                /* ── Expanding Land: Draw warning/danger zone overlay ── */
                /* Zone overlay disabled — too distracting
                if (
                    LM.isLegendWorld &&
                    LM.mapEvent &&
                    LM.mapEvent.active &&
                    (
                        LM.mapEvent.phase >= 1 &&
                        LM.mapEvent.phase <= 4
                    ) &&
                    this.gridGl &&
                    this.gridGlZoneProgram &&
                    this.gridGlZoneVAO
                ) {
                    this.drawWebGLZone();
                }
                */
                //this.drawCommander(this.ctx);  // disabled — spawn effects unwanted
                //this.drawCommander2(this.ctx); // disabled — spawn effects unwanted
                if (defaultmapsettings.virusesRange) {
                    /* LM.viruses is only filled when a virus is created while
                     * the option is on: when it is switched on, add the
                     * viruses already known so they get a range too. */
                    if (!this._virusesRangeWasOn && LM.cells && LM.viruses) {
                        for (var _vri = 0; _vri < LM.cells.length; _vri++) {
                            var _vrc = LM.cells[_vri];
                            if (_vrc && _vrc.isVirus && lmIdxOf(LM.viruses, _vrc, '_virusIdx') === -1) {
                                indexedPush(LM.viruses, _vrc, '_virusIdx');
                            }
                        }
                    }
                    this._virusesRangeWasOn = true;
                    this.drawVirusesRange(_pxU || this.ctx, LM.viruses);
                } else {
                    this._virusesRangeWasOn = false;
                }
                if (LM.Waves && LM.Waves.length > 0) {
                    this.drawWaves();
                }
                this.calMinMax();
                /* (its Canvas2D parts: the opponent bubbles and the fallbacks) */
                if (!(_pxU && this._lmPixiWith(2, 'drawHelpers'))) this.drawHelpers();
                this.drawFood();
                /*
                 * ============================================================
                 * EXPANDING LAND — GPU WORLD-MATERIAL DEBRIS
                 * ============================================================
                 *
                 * Drawn after food but before cells.
                 *
                 * Because both food and debris live on the lower gridGl
                 * layer, player cells always occlude them.
                 *
                 * Expansion:
                 *
                 *      velocity points outward
                 *      -> streak points outward
                 *
                 * Contraction:
                 *
                 *      velocity points inward
                 *      -> streak points inward
                 */
                if (
                    this.isLegendWorldMapDeformationVisible &&
                    this.isLegendWorldMapDeformationVisible() &&
                    this._elMapDebris &&
                    this._elMapDebris.length >
                        0
                ) {
                    var _elDebrisWebGLHandled =
                        false;
                    try {
                        _elDebrisWebGLHandled =
                            !!this
                                .drawLegendWorldMapDebrisWebGL();
                    }
                    catch (
                        elDebrisWebGLError
                    ) {
                        console.error(
                            '[Expanding Land WebGL Debris] Falling back to Canvas:',
                            elDebrisWebGLError
                        );
                        _elDebrisWebGLHandled =
                            false;
                    }
                    /*
                     * Only a WebGL failure uses the old Canvas implementation.
                     */
                    if (
                        !_elDebrisWebGLHandled &&
                        /* PixiJS: in the under layer, after the food, where Canvas2D draws it (_lmPxRasterIn) */
                        !(this._lmPixi && this._lmPxRasterIn(3, (dc) => this.drawLegendWorldMapDebris(dc)))
                    ) {
                        this.drawLegendWorldMapDebris(
                            this.ctx
                        );
                    }
                }
                if (!(_pxU && this._lmPixiGhosts())) this.drawGhostCells();
                var _removedCtx = (typeof this._lmPixiRemovedCtx === 'function' && this._lmPixiRemovedCtx(LM.removedCells)) || this.ctx;
                for (var i = LM.removedCells.length - 1; i >= 0; i--) {
                    var rCell = LM.removedCells[i];
                    if (!rCell) continue;
                    var priorNoText = rCell._lmDrawNoText;
                    try {
                        /* Drawn here by Canvas2D only: the GL ownership the last GL frame left
                         * on it (reset below only for LM.cells) made cell.draw skip its body in
                         * the first, most opaque, frame of its fade. */
                        rCell._webglRendered = false;
                        if (rCell._webglCellIdx !== undefined) rCell._webglCellIdx = undefined;
                        if (rCell._webglZ !== undefined) rCell._webglZ = undefined;
                        /* Move before the deform wrapper (as live cells do):
                         * moving inside it mixed the raw start with the
                         * deformed target and the result was then discarded.
                         * Same skip condition as cell.draw(). */
                        if (!((LM.hideSmallBots && rCell.size <= 36) || rCell.invisible === true)) {
                            rCell.moveCell();
                        }
                        /* EXPANDING LAND — deform removed-cell render (jelly ON = no-op).
                         * cellMoved used to be true here, which also hid the nick/mass of
                         * eaten cells; the move now happens above, so hide the text with
                         * its own flag, only for this draw. */
                        rCell._lmDrawNoText = true;
                        this.drawLegendWorldDeformedCanvasCell(rCell, _removedCtx, false);
                    } catch (eRCell) {
                    } finally {
                        rCell._lmDrawNoText = priorNoText;
                        /* A cell not moved above (hidden) never reached the end of its fade
                         * in moveCell() and stayed in this list for good: drop it once its fade time is over,
                         * which is when moveCell() drops the others. */
                        try {
                            if (rCell.removed && rCell._removedIdx === i && LM.removedCells[i] === rCell && rCell._lmFadeDone()) {
                                rCell._lmDropRemoved();
                            }
                        } catch (eCleanup) { }
                    }
                }
                if (_removedCtx !== this.ctx) {
                    var _pxRemovedDone = (_removedCtx as LmPixiCtx2D)._lmRemovedDone;
                    if (_pxRemovedDone) _pxRemovedDone.call(_removedCtx);
                }
                /*
                 * ═══════════════════════════════════════════════════════════
                 * ACTIVE CELL COMPACTION
                 * ═══════════════════════════════════════════════════════════
                 *
                 * First build the authoritative active render list.
                 *
                 * IMPORTANT:
                 *
                 * DO NOT run movePoints() while compacting.
                 *
                 * Jelly physics needs EVERY cell's point array prepared before
                 * the current-frame collision quadtree can be constructed.
                 */
                var _cW = 0;
                /* The multibox / Full Map hide step (which copy of a cell seen by several connections
                 * is drawn, lmMbFrameHide) ran at the start of the frame, before compareCells. */
                for (
                    i = 0;
                    i < LM.cells.length;
                    i++
                ) {
                    var cell =
                        LM.cells[i];
                    if (
                        !cell ||
                        cell.removed
                    ) {
                        /* dropped from LM.cells here */
                        if (cell) cell._cellsIdx = -1;
                        continue;
                    }
                    /* another connection's pellet is drawn by the food pass (lmFoodDrawList) */
                    if (cell._lmFoodEnt && cell.spectator > 0) {
                        cell._cellsIdx = -1;
                        continue;
                    }
                    /* every frame begins undecided (RESET PREVIOUS FRAME OWNERSHIP below): the
                     * last frame's GL ownership is reset in this pass over the kept cells, not in
                     * a second pass over the whole list (nothing before the GL scene reads it) */
                    cell._webglRendered = false;
                    if (cell._webglCellIdx !== undefined) cell._webglCellIdx = undefined;
                    if (cell._webglZ !== undefined) cell._webglZ = undefined;
                    if (
                        _cW !== i
                    ) {
                        LM.cells[
                            _cW
                        ] =
                            cell;
                        /* moved cells get their new slot here, no second pass */
                        cell._cellsIdx = _cW;
                    }
                    _cW++;
                }
                if (
                    _cW <
                    LM.cells.length
                ) {
                    LM.cells.length =
                        _cW;
                }
                /*
                 * ═══════════════════════════════════════════════════════════
                 * JELLY PHYSICS
                 * CURRENT-FRAME PREPARATION
                 * ═══════════════════════════════════════════════════════════
                 *
                 * Correct Delta-style order:
                 *
                 *      1. updateNumPoints() for ALL visible active cells
                 *
                 *      2. build quadtree from those CURRENT point arrays
                 *
                 *      3. movePoints() for ALL jelly cells
                 *
                 *      4. draw()
                 *
                 *
                 * NEVER:
                 *
                 *      update -> move -> draw one cell
                 *      update -> move -> draw next cell
                 *
                 * because the earlier cells then see a different physical
                 * world than later cells.
                 *
                 *
                 * This is GLOBAL jelly physics.
                 *
                 * There is intentionally NO:
                 *
                 *      expandingLand
                 *      serverType
                 *      gameMode
                 *
                 * condition here.
                 */
                var _jellyCells =
                    this._jellyCellsScratch ||
                    (
                        this._jellyCellsScratch =
                            []
                    );
                _jellyCells.length =
                    0;
                if (
                    defaultmapsettings
                        .jellyPhisycs
                ) {
                    /*
                     * Timed as one part (bench part "jelly physics" and the
                     * client profiler): preparing the points and building the
                     * collision index are part of the jelly cost too.
                     */
                    var _tPhys =
                        performance.now();
                    var _lmScPhys = window._lmScope ? window._lmScope.b('jelly physics') : -1;
                    /*
                     * ───────────────────────────────────────────────────
                     * PASS 1
                     * Build/resize every drawn jelly perimeter.
                     * ───────────────────────────────────────────────────
                     *
                     * 60 jelly steps a second (LM.jellyStepDue); a frame
                     * between two steps only lays the last step's
                     * perimeters out around the current cell centres.
                     */
                    var _jellyStep =
                        LM.jellyStepDue(
                            this._lmRafTs > 0
                                ? this._lmRafTs
                                : performance.now()
                        );
                    LM.prepareJellyCells(
                        LM.cells,
                        _jellyCells,
                        !_jellyStep,
                        this._lmDeformCullPad()
                    );
                    if (!_jellyStep) {
                        LM.holdJellyCells(_jellyCells);
                    }
                    else {
                        /*
                         * ───────────────────────────────────────────────────
                         * PASS 2
                         * Build CURRENT-FRAME collision geometry.
                         * ───────────────────────────────────────────────────
                         *
                         * This MUST happen after updateNumPoints() and before
                         * the first movePoints().
                         */
                        try {
                            if (
                                _jellyCells.length >
                                0
                            ) {
                                LM.updateQuadtree(
                                    _jellyCells
                                );
                            }
                            else {
                                LM.clearJellyIndex();
                            }
                        }
                        catch (
                            jellyQuadtreeError
                        ) {
                            LM.clearJellyIndex();
                            console.error(
                                "[JELLY PHYSICS] quadtree rebuild failed:",
                                jellyQuadtreeError
                            );
                        }
                        /*
                         * ───────────────────────────────────────────────────
                         * PASS 3
                         * Simulate each perimeter exactly once.
                         * ───────────────────────────────────────────────────
                         */
                        /* timed on its own (bench part "jelly move"; prepare and index are their methods) */
                        var _lmScMove = window._lmScope ? window._lmScope.b('jelly move') : -1;
                        for (
                            var jellyMoveIndex = 0;
                            jellyMoveIndex <
                                _jellyCells.length;
                            jellyMoveIndex++
                        ) {
                            var jellyMoveCell =
                                _jellyCells[
                                    jellyMoveIndex
                                ];
                            if (
                                !jellyMoveCell ||
                                jellyMoveCell.removed ||
                                typeof jellyMoveCell
                                    .movePoints !==
                                    "function"
                            ) {
                                continue;
                            }
                            try {
                                jellyMoveCell
                                    .movePoints();
                            }
                            catch (
                                jellyMoveError
                            ) {
                                console.error(
                                    "[JELLY PHYSICS] movePoints failed:",
                                    jellyMoveCell.id,
                                    jellyMoveError
                                );
                            }
                        }
                    }
                    if (_lmScMove >= 0 && window._lmScope) window._lmScope.e(_lmScMove);
                    if (
                        window
                            .clientProfiler
                    ) {
                        window
                            .clientProfiler
                            .recordPhysics(
                                performance.now() -
                                _tPhys
                            );
                    }
                    if (_lmScPhys >= 0 && window._lmScope) window._lmScope.e(_lmScPhys);
                }
                else {
                    /*
                     * Jelly was switched off.
                     *
                     * Never retain a collision field belonging to a previous
                     * jelly frame.
                     */
                    LM.clearJellyIndex();
                }
                /*
                 * ============================================================
                 * ONE AUTHORITATIVE WEBGL WORLD CELL PASS
                 * ============================================================
                 *
                 * THIS IS THE ONLY ACTIVE WORLD-CELL WEBGL CALL.
                 *
                 *
                 * SERVER / DOMAIN DOES NOT CHOOSE THE IMPLEMENTATION
                 * -------------------------------------------------
                 *
                 * There is intentionally NO:
                 *
                 *      expandingLand
                 *      isLegendWorld
                 *      serverType
                 *      server URL
                 *      connectionIntegrity
                 *
                 * condition here.
                 *
                 *
                 * ALL SERVERS:
                 *
                 *      Agar.io
                 *      Expanding Land
                 *      Agar2
                 *      ImSolo
                 *      Sigmally
                 *      etc.
                 *
                 * use:
                 *
                 *      drawWebGLCellBatch(LM.cells)
                 *
                 *
                 * ============================================================
                 * JELLY OFF
                 * ============================================================
                 *
                 *      drawWebGLCellBatch()
                 *
                 *              ↓
                 *
                 *      existing fixed circle/SDF GPU geometry
                 *
                 *
                 * ============================================================
                 * JELLY ON
                 * ============================================================
                 *
                 *      updateNumPoints()
                 *
                 *              ↓
                 *
                 *      LM.updateQuadtree()
                 *
                 *              ↓
                 *
                 *      movePoints()
                 *
                 *              ↓
                 *
                 *      CURRENT cell.points[]
                 *
                 *              ↓
                 *
                 *      drawWebGLCellBatch()
                 *
                 *              ↓
                 *
                 *      dynamic Float32 VBO
                 *
                 *              ↓
                 *
                 *      gl.bufferSubData()
                 *
                 *              ↓
                 *
                 *      gl.TRIANGLE_FAN
                 *
                 *
                 * ============================================================
                 * IMPORTANT
                 * ============================================================
                 *
                 * drawWebGLJellyBatch() DOES NOT EXIST ANYMORE.
                 *
                 * Jelly is a geometry branch INSIDE drawWebGLCellBatch().
                 */
                var unifiedWebGLWorldOK =
                    false;
                /*
                 * ============================================================
                 * RESET PREVIOUS FRAME OWNERSHIP
                 * ============================================================
                 *
                 * Every frame begins undecided:
                 *
                 *      GPU success  -> _webglRendered = true
                 *      GPU failure  -> _webglRendered = false
                 *
                 * Never let previous-frame ownership leak into this frame.
                 * Done in the ACTIVE CELL COMPACTION pass above (_webglRendered,
                 * _webglCellIdx and _webglZ of every cell kept in LM.cells).
                 */
                /*
                 * ============================================================
                 * COMPLETE-WORLD ELIGIBILITY
                 * ============================================================
                 *
                 * canUseWebGLScene() is only a capability/safety gate.
                 *
                 * It does NOT choose another renderer.
                 */
                /* the reason when canUseWebGLScene is not reached (it sets its own) */
                this._lmGlWhy = this.gl ? this.GLW.NOT_READY :
                    this._lmGlOff() ? this.GLW.OFF :
                        this._lmGlLost ? this.GLW.LOST :
                            /* no WebGL renderer while PixiJS loads (booted for it, #74 B3) */
                            this._lmPixiWait && !this._lmPixi ? this.GLW.PIXI_LOADING : this.GLW.NO_GL;
                if (this.gl) this._lmGlLost = false;
                /* set by the GL scene when it drew the selected-cell ring (drawRings is then left out) */
                this._lmRingGlDone = false;
                /* PixiJS chosen: its cell scene instead of the WebGL batch
                 * (drawPixiCellScene, render-pixi-cells.js; canUseWebGLScene asks _lmPixiCan) */
                var _pixiScene = !!this._lmPixi;
                var unifiedWebGLAllowed =
                    !!((this.gl || _pixiScene) &&
                        typeof this
                            .drawWebGLCellBatch ===
                            'function' &&
                        typeof this
                            .canUseWebGLScene ===
                            'function' &&
                        (_pixiScene ? this._lmPixiCanScene(LM.cells) :
                        this
                            .canUseWebGLScene(
                                LM.cells
                            ))
                    );
                if (
                    unifiedWebGLAllowed
                ) {
                    /* cacheSkin() uploads new skins eagerly only while this is recent (also into the
                     * PixiJS skin arrays) */
                    this._lmGlSceneAt = Date.now();
                    /* unifiedWebGLAllowed: this.gl is set, or PixiJS draws (null) */
                    var worldGl = this.gl;
                    /*
                     * (blend and depth state: every GL pass sets its own, _lmGlPass)
                     *
                     * ========================================================
                     * THE ONE AND ONLY WORLD CELL RENDERER CALL
                     * ========================================================
                     */
                    try {
                        unifiedWebGLWorldOK = _pixiScene ? this.drawPixiCellScene(LM.cells) :
                            this
                                .drawWebGLCellBatch(
                                    LM.cells
                                );
                    }
                    catch (
                        unifiedWebGLWorldError
                    ) {
                        console.error(
                            '[WEBGL WORLD] Unified drawWebGLCellBatch failed; complete Canvas fallback:',
                            unifiedWebGLWorldError
                        );
                        unifiedWebGLWorldOK =
                            false;
                    }
                    /*
                     * ========================================================
                     * ATOMIC FAILURE
                     * ========================================================
                     *
                     * NEVER leave:
                     *
                     *      cell A -> WebGL
                     *      cell B -> Canvas
                     *
                     * because these live on different DOM layers.
                     *
                     * If ONE required body cannot be rendered correctly, clear
                     * the GPU body frame and let existing Cell.draw() own the
                     * complete world.
                     */
                    if (
                        !unifiedWebGLWorldOK
                    ) {
                        if (_pixiScene && typeof this._lmPixiAbortCellScene === 'function' && this._lmPixi) {
                            this._lmPixiAbortCellScene(this._lmPixi);
                        }
                        if (worldGl) {
                        worldGl.clearColor(
                            0,
                            0,
                            0,
                            0
                        );
                        worldGl.clear(
                            worldGl.COLOR_BUFFER_BIT |
                            worldGl.DEPTH_BUFFER_BIT
                        );
                        }
                        for (
                            var unifiedWebGLResetIndex = 0;
                            unifiedWebGLResetIndex <
                                LM.cells.length;
                            unifiedWebGLResetIndex++
                        ) {
                            var unifiedWebGLResetCell =
                                LM.cells[
                                    unifiedWebGLResetIndex
                                ];
                            if (
                                !unifiedWebGLResetCell
                            ) {
                                continue;
                            }
                            unifiedWebGLResetCell
                                ._webglRendered =
                                false;
                            if (
                                unifiedWebGLResetCell
                                    ._webglCellIdx !==
                                undefined
                            ) {
                                unifiedWebGLResetCell
                                    ._webglCellIdx = undefined;
                            }
                            if (
                                unifiedWebGLResetCell
                                    ._webglZ !==
                                undefined
                            ) {
                                unifiedWebGLResetCell
                                    ._webglZ = undefined;
                            }
                        }
                    }
                    /*
                     * ========================================================
                     * GPU BODY SUCCESS -> SHARED WEBGL TEXT PASS
                     * ========================================================
                     *
                     * Same text renderer for:
                     *
                     *      normal fixed cells
                     *      dynamic jelly cells
                     *      viruses
                     *
                     * There is NOT a jelly-specific text implementation.
                     *
                     * (PixiJS: no ring or text pass yet; canUseWebGLScene let no frame
                     * through that needs one)
                     */
                    else if (!_pixiScene) {
                        /*
                         * Multibox rings first: over the GPU bodies and skins,
                         * under the text. A ring failure leaves the cells alone.
                         */
                        try {
                            this.drawWebGLMultiboxRings();
                        }
                        catch (
                            multiboxRingsError
                        ) {
                            if (!this._mbRingsErrorLogged) {
                                this._mbRingsErrorLogged = true;
                                console.error('[WEBGL WORLD] Multibox rings failed:', multiboxRingsError);
                            }
                        }
                        if (
                            this.glTextProgram &&
                            this.glTextVAO
                        ) {
                            var unifiedWebGLTextStarted =
                                performance.now();
                            var _lmScText = window._lmScope ? window._lmScope.b('text pass') : -1;
                            /*
                             * Use the SAME authoritative cell array/order.
                             *
                             * Only cells actually rendered by the GPU receive
                             * GPU nickname/mass (drawWebGLTextPass).
                             */
                            this.drawWebGLTextPass(((worldGl) as WebGL2RenderingContext),
                                LM.cells
                            );
                            if (
                                window
                                    .clientProfiler
                            ) {
                                window
                                    .clientProfiler
                                    .recordText(
                                        performance.now() -
                                        unifiedWebGLTextStarted
                                    );
                            }
                            if (_lmScText >= 0 && window._lmScope) window._lmScope.e(_lmScText);
                        }
                        /* the selected-cell ring, over everything above, when the overlay is taken */
                        if (this._lmRingGl) {
                            try {
                                this._lmRingGlDone = this.drawWebGLSelectedRing();
                            } catch (selRingError) {
                                this._lmRingGlDone = false;
                            }
                        }
                    }
                }
                /*
                 * ============================================================
                 * WEBGL NOT ELIGIBLE
                 * ============================================================
                 *
                 * renderFrame() clears the raw GPU buffer at frame start.
                 *
                 * All _webglRendered flags are already false above, therefore
                 * the normal Cell.draw() loop directly below becomes the
                 * COMPLETE atomic Canvas fallback.
                 */
                else {
                    unifiedWebGLWorldOK =
                        false;
                }
                /* frames by renderer and Canvas2D reason (developers/tests/overlayfx.js) */
                /* (PixiJS: PIXI, and PIXI_TODO when its scene met a cell it cannot draw yet) */
                this._lmGlCount(unifiedWebGLWorldOK ? (this._lmPixi ? this.GLW.PIXI : this.GLW.WEBGL) :
                    unifiedWebGLAllowed ? (this._lmPixi && this._lmGlWhy === this.GLW.PIXI_TODO ? this.GLW.PIXI_TODO : this.GLW.BATCH) : this._lmGlWhy);
                /* whether this frame was drawn by WebGL (the pie overlay below, the benches) */
                this._lmFrameGL = unifiedWebGLWorldOK;
                this._gpuSceneActive = unifiedWebGLWorldOK;
                /*
                 * Overlay canvas (above the GL canvas) for what goes above GL cells: the
                 * per-cell marks of the cell pass below (canUseWebGLScene counted them) and
                 * the later effects (cursor lines, spawn burst, death particles, pings, HUD,
                 * FB arrow). Prepared HERE, before the cell pass draws on it: sized, cleared
                 * once, DPR + world transform. Nothing clears it again this frame. Frames
                 * without any of it keep this.ctx and the overlay hidden: no clear, no
                 * compositing. While the join entrance holds the overlay (_lmFgHeld) they stay
                 * on this.ctx as before; the death cinematic is drawn over them later.
                 */
                var _lmFxCtx = this.ctx;
                /* PixiJS: what goes over the cells is drawn in the PixiJS layer over them
                 * (a stand-in 2D context, render-pixi-fx.js): the overlay only for the rest (the
                 * marks Cell.draw puts there, the spawn burst) */
                var _pxO = unifiedWebGLWorldOK && this._lmPixi ? this._lmPixiCtxFor(4) : null;
                var _lmFgOn = !!(unifiedWebGLWorldOK && this.overlayCanvas && this.overlayCtx &&
                    typeof this.ctx.getTransform === 'function' && !this._lmFgHeld() &&
                    (this._lmFgFxN > 0 || this._lmRingFg || (this._glFbArrowActive && !_pxO) ||
                        (!_pxO && (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)) && defaultmapsettings.cursorTracking && !defaultmapsettings.bubbleCursorTracker) ||
                        /* the merge rings of split own cells (drawPostCellOverlays: the same setting rule;
                         * a multibox unit counts its own cells, _lmUnitSplit) */
                        (!_pxO && (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)) && defaultmapsettings.mergeRings !== false &&
                            !(window.ExternalScripts && defaultmapsettings.mergeTimer === true) &&
                            ((LM.playerCells && LM.playerCells.length > 1) || (LM.playerCellsMulti && LM.playerCellsMulti.length > 1 && this._lmUnitSplit()))) ||
                        /* the Canvas2D fallbacks of the cursor bubbles and the line split guide (no GL program) */
                        (!_pxO && (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)) && defaultmapsettings.cursorTracking && defaultmapsettings.bubbleCursorTracker && !this.glBubbleProgram) ||
                        (!_pxO && LM.lineSplitActive && !this.glLineProgram) ||
                        (!_pxO && this._spawnEffect && this._spawnEffect.active) || (!_pxO && (_deathParticles.length > 0 || (LM._lmPings && LM._lmPings.length))) ||
                        (!_pxO && window.LMHudHelpers && window.LMHudHelpers.worldActive && window.LMHudHelpers.worldActive(LM))));
                if (_lmFgOn) {
                    this._lmFitOverlay();
                    /* _lmFgOn: overlayCanvas and overlayCtx are set */
                    _lmFxCtx =  ((this.overlayCtx) as CanvasRenderingContext2D);
                    _lmFxCtx.setTransform(1, 0, 0, 1, 0, 0);
                    /* only when something is on it (a resize leaves it empty) */
                    if (this._lmOverlayDirty !== false) _lmFxCtx.clearRect(0, 0, ((this.overlayCanvas) as HTMLCanvasElement).width, ((this.overlayCanvas) as HTMLCanvasElement).height);
                    this._lmOverlayDirty = true;
                    _lmFxCtx.setTransform(this.ctx.getTransform());
                    this._lmOverlayFxFrame = true;
                    if (((this.overlayCanvas) as HTMLCanvasElement).style.display !== 'block')  ((this.overlayCanvas) as HTMLCanvasElement).style.display = 'block';
                    this._lmOverlayFxShown = true;
                } else if (this._lmOverlayFxShown && this.overlayCanvas &&
                    /* (the death cinematic is drawn on it at the end of the frame) */
                    !(_elDeathVisual && _elDeathVisual.active)) {
                    this.overlayCanvas.style.display = 'none';
                    this._lmOverlayFxShown = false;
                }
                /* cell.draw() draws the marks of WebGL cells here (null: on this.ctx) */
                this._foregroundCtx = _lmFgOn ? _lmFxCtx : null;
                /*
                 * ═══════════════════════════════════════════════════════════
                 * CELL DRAW PASS
                 * ═══════════════════════════════════════════════════════════
                 *
                 * JELLY WEBGL SUCCESS:
                 *
                 *      _webglRendered == true
                 *
                 *      Cell.draw()
                 *          -> skips Canvas body
                 *          -> skips Canvas skin
                 *          -> skips Canvas nickname
                 *          -> skips Canvas mass
                 *          -> keeps attached Canvas effects
                 *
                 *
                 * JELLY WEBGL FAILURE:
                 *
                 *      _webglRendered == false
                 *
                 *      Cell.draw()
                 *          -> existing complete Canvas jelly path
                 *
                 *
                 * Therefore Canvas is now FALLBACK ONLY.
                 */
                /* A cell of which nothing reaches the screen (body, nick, mass, effects and rings) is
                 * not drawn (_lmCellOffScreen): with Full Map the world holds the cells of the whole
                 * map, and with the view of the server larger than the screen (zoomed in, phones)
                 * every cell it sends off screen was drawn in Canvas2D every frame, hundreds of arcs,
                 * skins and texts nobody sees. The GL batch culls by the screen too (the jelly bodies
                 * by this same test). */
                /* PixiJS ordered mode: the cells with a canvas of their own (_lmPixiSlotOf) */
                var _pxSlots = !!(unifiedWebGLWorldOK && this._lmPixi && this._lmPxSlots), _pxFg0 = this._foregroundCtx;
                var _dcSt = this._lmCellCullFrame(), _dcCull = _dcSt.on;
                /* PixiJS: a cell the cull above keeps with its centre off the screen (_dcSt's
                 * box) is drawn because its margins (rings, hats, nick, teammate indicator) may reach the
                 * screen. Each drawImage of it that covers no pixel of #canvas is not counted as ink
                 * (P.inkClip, _lmPixiInkOut: transform, shadow, composite; P.inkOff instead), so a frame
                 * whose only #canvas draws land outside it does not upload the bridge (_lmPixiPresent). Only
                 * these cells are tested: the test reads the 2D transform, ~1 us a call. */
                var _pxInk = _dcCull && this._lmPixi && this._lmPixi.bridge ? this._lmPixi : null;
                /* the slot context and inkClip are put back however the loop ends: a cell paint
                 * that throws leaves neither set for what follows (PX-FRAME-STATE-BOUNDARY) */
                try {
                    for (
                        var cellDrawIndex = 0;
                        cellDrawIndex <
                            LM.cells.length;
                        cellDrawIndex++
                    ) {
                        var drawCell =
                            LM.cells[
                                cellDrawIndex
                            ];
                        if (
                            !drawCell ||
                            drawCell.removed
                        ) {
                            continue;
                        }
                        if (_dcCull && !drawCell._webglRendered && this._lmCellOffScreen(drawCell, _dcSt)) {
                            /* counted as drawn when draw() would have counted it (its removal still fades) */
                            if (drawCell.invisible !== true && !(LM.hideSmallBots && drawCell.size <= 36)) drawCell.redrawed++;
                            continue;
                        }
                        /* EXPANDING LAND — deform Canvas2D cell position (jelly ON = no-op) */
                        /* PixiJS ordered mode: what this cell draws over the cells goes on
                         * the canvas of its place in the PixiJS cell order (_lmPixiSlotOf; null: none) */
                        var _pxSl = _pxSlots ? this._lmPixiSlotOf(drawCell) : null;
                        if (_pxSlots) this._foregroundCtx = _pxSl;
                        if (_pxInk) _pxInk.inkClip = !drawCell._webglRendered &&
                            (drawCell.x < _dcSt.minX || drawCell.x > _dcSt.maxX || drawCell.y < _dcSt.minY || drawCell.y > _dcSt.maxY);
                        this.drawLegendWorldDeformedCanvasCell(
                            drawCell,
                            _pxSl && !drawCell._webglRendered ? _pxSl :
                            /* A cell whose body the GL batch left out (outside the view) but whose FB
                             * badge, effect, teammate indicator or chat bubble canUseWebGLScene
                             * checked: what reaches the screen of it (marks, labels) lies above the GL
                             * cells drawn before it, as in Canvas2D, so it goes on the overlay (on
                             * this.ctx it was under them). */
                            _lmFgOn && !drawCell._webglRendered && this._lmLabelsOnFg(drawCell) ? _lmFxCtx : this.ctx
                        );
                        if (_pxInk) _pxInk.inkClip = false;
                        if (
                            drawRender.LMB &&
                            this.pointInCircle(
                                LM.cursorX,
                                LM.cursorY,
                                drawCell.x,
                                drawCell.y,
                                drawCell.size
                            )
                        ) {
                            LM.selected =
                                drawCell.id;
                        }
                    }
                } finally {
                    if (_pxInk) _pxInk.inkClip = false;
                    if (_pxSlots) this._foregroundCtx = _pxFg0;
                }
                /* PixiJS: from here on what goes over the cells is drawn in the PixiJS
                 * layer over them (_pxO), the spawn burst too (its flash: a radial gradient of the soft disc) */
                var _lmFxReal = _lmFxCtx;
                if (_pxO) _lmFxCtx = _pxO;
                /*
                 * Cursor and merge overlays remain above cells.
                 *
                 * Opponent rings and opponent bubbles were already rendered
                 * underneath cells and viruses by drawHelpers().
                 */
                /* The main canvas is below the WebGL canvas: in WebGL frames the above-cell
                 * effects go on the overlay prepared before the cell pass (_lmFxCtx). */
                this.drawPostCellOverlays(_lmFxCtx);
                /* HUD helpers (LMexpress/modules/hudhelpers.js): the movement arrow on the same
                 * context, the merge sound and the edge arrows; returns at once while all are off */
                if (window.LMHudHelpers) window.LMHudHelpers.frame(this, _lmFxCtx, LM);
                /* Expanding Land: spawn burst effect (drawn above cells) */
                if (this._spawnEffect && this._spawnEffect.active) {
                    this.drawSpawnEffect(_pxO || _lmFxReal);
                }
                /* ── Death particle burst rendering ──
                 * Dead ones are pruned first, in one stable pass, so a draw that throws neither
                 * duplicates particles nor leaves the list at its old length (PX-64); then the
                 * live ones are drawn, each in its own save/restore. */
                if (_deathParticles.length > 0) {
                    var _dpNow = Date.now();
                    var _dpAlive = 0;
                    var _dpCtx = _lmFxCtx;
                    var _pi = 0;
                    for (_pi = 0; _pi < _deathParticles.length; _pi++) {
                        var _p = _deathParticles[_pi];
                        /* born: set on every particle of _deathParticles (_spawnDeathBurst) */
                        if (_dpNow - ((_p.born) as number) >= _p.duration) continue;
                        _deathParticles[_dpAlive++] = _p;
                    }
                    _deathParticles.length = _dpAlive;
                    for (_pi = 0; _pi < _dpAlive; _pi++) {
                        var _dp = _deathParticles[_pi];
                        var _dpAge = _dpNow - ((_dp.born) as number);
                        /* Normalised progress 0→1 */
                        var _dpT = _dpAge / _dp.duration;
                        /* Quadratic ease-out position: fast start, slow end */
                        var _dpPosT = 1 - (1 - _dpT) * (1 - _dpT);
                        /* World position = start + velocity * posT * (duration/1000) */
                        var _dpX = _dp.x + _dp.vx * _dpPosT * (_dp.duration / 1000);
                        var _dpY = _dp.y + _dp.vy * _dpPosT * (_dp.duration / 1000);
                        /* Fade out: full alpha for first 30%, then linear fade */
                        var _dpAlpha = _dpT < 0.3 ? 1.0 : 1.0 - (_dpT - 0.3) / 0.7;
                        /* Shrink near end */
                        var _dpScale = 1.0 - _dpT * 0.4;
                        var _dpR = _dp.r * _dpScale;
                        _dpCtx.save();
                        try {
                            _dpCtx.globalAlpha *= _dpAlpha;
                            var _blob = _getParticleBlob(_dp.color);
                            _dpCtx.drawImage(_blob, _dpX - _dpR, _dpY - _dpR, _dpR * 2, _dpR * 2);
                        } finally {
                            _dpCtx.restore();
                        }
                    }
                }
                var _tMini =
                    performance.now();
                var _lmScRings = window._lmScope ? window._lmScope.b('rings/HUD pass') : -1;
                /* (PixiJS: its FB arrow and bubble fallbacks in the layer over the cells) */
                if (_pxO) {
                    var _pxFg = this._foregroundCtx;
                    this._foregroundCtx = _pxO;
                    try { this.drawMiscRings(); } finally { this._foregroundCtx = _pxFg; }
                }
                else this.drawMiscRings();
                /*
                 * IMPORTANT:
                 *
                 * DO NOT rebuild LM.quadtree here.
                 *
                 * Jelly physics is already completely resolved BEFORE the
                 * cell draw pass:
                 *
                 *      updateNumPoints()
                 *          ↓
                 *      LM.updateQuadtree()
                 *          ↓
                 *      movePoints()
                 *          ↓
                 *      cell.draw()
                 *
                 *
                 * The old rebuild at this position generated geometry that
                 * could only be consumed on the NEXT animation frame.
                 *
                 * That made jelly collision one frame stale and meant the
                 * individual cells were not reacting to the same perimeter
                 * state.
                 */
                /* over every cell: on the overlay in a WebGL frame (or drawn by the GL scene) */
                if (!this._lmRingGlDone) this.drawRings(_lmFxCtx);
                this.drawRMB();
                if (LM._lmPings && LM._lmPings.length) this.drawLmPings(_lmFxCtx);
                if (_lmScRings >= 0 && window._lmScope) window._lmScope.e(_lmScRings);
                if (
                    window
                        .clientProfiler
                ) {
                    window
                        .clientProfiler
                        .recordMinimap(
                            performance.now() -
                            _tMini
                        );
                }
                /* debug: no setting of the schema, the top bar debug button (app-chat-upload.js) sets it.
                 * Over the cells, last, as Canvas2D draws them on #canvas: PixiJS's layer over the
                 * cells (4), after what the frame put there */
                if (((defaultmapsettings) as LmSettingsValues & { debug?: boolean }).debug) {
                    if (!(this._lmPixi && unifiedWebGLWorldOK && this._lmPixiWith(4, 'drawViewPorts', null))) this.drawViewPorts(this.ctx);
                }
            } catch (eRenderScene) {
                console.error('[OGARIO RENDER SCENE EXCEPTION] Failed rendering scene frame:', eRenderScene);
            } finally {
                this.ctx.restore();
                this.ctx.restore(); // restore DPR scale
            }
            /* WebGL frame: the cells sit above this canvas, so the pie is drawn on the overlay canvas further down */
            var _lmPieOnOverlay = false;
            if (LM.gameMode === ':teams') {
                // Agar2: redraw pie if canvas wasn't ready when op50 first arrived
                if (LM.serverType === 'agar2' && LM.pieChart && LM.pieChart.length && this.canvasWidth > 0) {
                    try {
                        this.drawPieChart();
                    } catch (ePieChart) { }
                }
                _lmPieOnOverlay = !!(this._lmFrameGL && this.overlayCanvas);
                /* naturalWidth: none on a canvas (undefined > 0 is false) */
                if (!_lmPieOnOverlay && this.pieChart && !this.pieChart._failed && (this.pieChart.width > 0 ||  ((this.pieChart.naturalWidth) as number) > 0)) {
                    /* The DPR scale is already restored here: re-apply it so
                     * the CSS-pixel position/size is right on HiDPI. */
                    this.ctx.save();
                    try {
                        var _pieDpr = this.dpr || 1;
                        this.ctx.setTransform(_pieDpr, 0, 0, _pieDpr, 0, 0);
                        this.ctx.drawImage(this.pieChart, _lmPieX(this.canvasWidth - this.pieChart.width - 10, this.pieChart.width), 10);
                    } catch (ePieDraw) {
                        this.pieChart._failed = true;
                    } finally {
                        this.ctx.restore();
                    }
                }
            }
            /* Top overlay pass below runs before finalizing timing on outer RAF boundary (or directly for standalone callers) */
            /*
             * ============================================================
             * EXPANDING LAND — TOP OVERLAY DEATH CINEMATIC PASS
             * ============================================================
             *
             * overlayCanvas sits on top of WebGL + main Canvas2D.
             *
             * Rendering the death effect HERE guarantees:
             *
             *   1. The cinematic is visible over WebGL cells, Canvas cells, and
             *      background maps.
             *   2. It survives even if LM.cells, LM.indexedCells, or
             *      LM.removedCells are completely emptied by the server.
             */
            if (this.overlayCanvas) {
                var oCtx = this.overlayCanvas.getContext('2d');
                if (oCtx) {
                    var oW = this.canvasWidth || window.innerWidth;
                    var oH = this.canvasHeight || window.innerHeight;
                    if (this._lmOverlayFxFrame) {
                        /* sized and cleared before the cell pass and holding this frame's
                         * marks: keep them (no resize, no clear) */
                        this._lmOverlayFxFrame = false;
                    } else {
                        /* resizeCanvas sizes the backing store in physical pixels
                         * (CSS size * dpr): keep that size and draw in CSS pixels
                         * through a DPR transform, instead of shrinking it to 1x. */
                        this._lmFitOverlay();
                        if (this._lmOverlayDirty !== false) {
                            oCtx.setTransform(1, 0, 0, 1, 0, 0);
                            oCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
                            this._lmOverlayDirty = false;
                        }
                    }
                    /* screen space (CSS pixels) for the pie and the death cinematic */
                    oCtx.setTransform(this.overlayCanvas.width / oW, 0, 0, this.overlayCanvas.height / oH, 0, 0);
                    /* naturalWidth: none on a canvas (undefined > 0 is false) */
                    if (_lmPieOnOverlay && this.pieChart && !this.pieChart._failed && (this.pieChart.width > 0 ||  ((this.pieChart.naturalWidth) as number) > 0)) {
                        this._lmOverlayDirty = true;
                        try {
                            oCtx.drawImage(this.pieChart, _lmPieX(oW - this.pieChart.width - 10, this.pieChart.width), 10);
                        } catch (ePieDraw) {
                            this.pieChart._failed = true;
                        }
                        if (this.overlayCanvas.style.display !== 'block') this.overlayCanvas.style.display = 'block';
                        this._lmPieOverlayShown = true;
                    } else if (this._lmPieOverlayShown) {
                        this._lmPieOverlayShown = false;
                        if (!this._lmOverlayFxShown) this.overlayCanvas.style.display = 'none';
                    }
                    if (_elDeathVisual && _elDeathVisual.active) {
                        this._lmOverlayDirty = true;
                        var dNow = Date.now();
                        var dElapsed = dNow - _elDeathVisual.startTime;
                        if (dElapsed >= _elDeathVisual.duration + 100) {
                            _elDeathVisual.active = false;
                            _elDeathVisual = null;
                        } else {
                            /* the overlay starts hidden and frames without overlay marks hide
                             * it: shown while the cinematic plays, hidden after it like marks */
                            if (this.overlayCanvas.style.display !== 'block') this.overlayCanvas.style.display = 'block';
                            this._lmOverlayFxShown = true;
                            var dProgress = Math.max(0, Math.min(1, dElapsed / _elDeathVisual.duration));
                            var easeProgress = 1 - Math.pow(1 - dProgress, 3);
                            var pieceScale = Math.max(0, 1 - easeProgress * 0.95);
                            var alpha = Math.max(0, 1 - easeProgress * 1.05);
                            for (var pIdx = 0; pIdx < _elDeathVisual.pieces.length; pIdx++) {
                                var pCell = _elDeathVisual.pieces[pIdx];
                                var curX = pCell.screenX + (_elDeathVisual.targetX - pCell.screenX) * easeProgress;
                                var curY = pCell.screenY + (_elDeathVisual.targetY - pCell.screenY) * easeProgress;
                                var curR = pCell.screenR * pieceScale;
                                _drawExpandingLandDeathSnapshotCell(oCtx, pCell, curX, curY, curR, alpha);
                            }
                            if (_elDeathVisual.particles && _elDeathVisual.particles.length > 0) {
                                var pAlive = 0;
                                for (var pI = 0; pI < _elDeathVisual.particles.length; pI++) {
                                    var pt = _elDeathVisual.particles[pI];
                                    var ptAge = dNow - _elDeathVisual.startTime;
                                    if (ptAge >= pt.duration) continue;
                                    var ptT = ptAge / pt.duration;
                                    var ptPosT = 1 - (1 - ptT) * (1 - ptT);
                                    var ptX = pt.x + pt.vx * ptPosT * (pt.duration / 1000);
                                    var ptY = pt.y + pt.vy * ptPosT * (pt.duration / 1000);
                                    var ptAlpha = ptT < 0.3 ? 1.0 : 1.0 - (ptT - 0.3) / 0.7;
                                    var ptR = pt.r * (1.0 - ptT * 0.35);
                                    oCtx.save();
                                    oCtx.globalAlpha = Math.max(0, Math.min(1, ptAlpha * alpha));
                                    var blob = _getParticleBlob(pt.color);
                                    oCtx.drawImage(blob, ptX - ptR, ptY - ptR, ptR * 2, ptR * 2);
                                    oCtx.restore();
                                    if (pAlive !== pI) _elDeathVisual.particles[pAlive] = pt;
                                    pAlive++;
                                }
                                _elDeathVisual.particles.length = pAlive;
                            }
                        }
                    }
                }
            }
            if (!this._lmOuterTiming) this._lmFinishRenderTiming(this.renderStarted);
        }
    });
    window._lmCore_render_frame = true;
})();
