// @ts-check
/* app-minimap.js — The minimap: sectors, death locations, the spectator clicks and drawMiniMap
 * (calculateMapSector .. dTok).
 * Moved unchanged out of LMexpress/engine/core/app/app-skins.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-skin-lookup.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var drawRender = window.drawRender;
    var ogario = window.ogario;
    /* the effective minimap geometry (settings-theme.js lmMiniMapW / lmMiniMapTop: the big minimap or the chosen width) */
    var Settings = window.Settings;

    window._lmMergeDescriptors(application, {
        /* ─── §4.10 Minimap & HUD ─── */
        calculateMapSector(t, xgh2, closeExpr = false) {
            var mapFixed = (typeof ogario !== 'undefined' && ogario.mapOffsetFixed) || this.mapOffsetFixed || (typeof LM !== 'undefined' && LM.mapOffsetFixed) || (typeof LM !== 'undefined' && LM.isLegendWorld);
            var currentMapSize = (typeof LM !== 'undefined' && LM.mapSize) || this.mapSize || 14142;
            if (!mapFixed && !currentMapSize) {
                return "";
            }
            const _effOffset = (typeof LM !== 'undefined' && LM.isLegendWorld) ? 0 : ((typeof LM !== 'undefined' && LM.mapOffset) || this.mapOffset || 0);
            const mapOffsetXVal = this.mapOffsetX != null ? this.mapOffsetX : ((typeof LM !== 'undefined' && LM.mapOffsetX) || 0);
            const mapOffsetYVal = this.mapOffsetY != null ? this.mapOffsetY : ((typeof LM !== 'undefined' && LM.mapOffsetY) || 0);
            const GearType = closeExpr ? mapOffsetXVal + _effOffset : _effOffset;
            const closingExpr = closeExpr ? mapOffsetYVal + _effOffset : _effOffset;
            var sectorsY = (defaultSettings && defaultSettings.sectorsY) ? defaultSettings.sectorsY : 5;
            var sectorsX = (defaultSettings && defaultSettings.sectorsX) ? defaultSettings.sectorsX : 5;
            let n = Math.floor((xgh2 + closingExpr) / (currentMapSize / sectorsY));
            let r = Math.floor((t + GearType) / (currentMapSize / sectorsX));
            if (!Number.isFinite(n) || !Number.isFinite(r)) return "";
            n = n < 0 ? 0 : n >= sectorsY ? sectorsY - 1 : n;
            r = r < 0 ? 0 : r >= sectorsX ? sectorsX - 1 : r;
            return String.fromCharCode(n + 65) + (r + 1);
        },
        shortMassFormat(value) {
            /* the team list, leaderboard mass, target and the other HUD mass texts follow Settings >
             * Mass > Mass format like the cells: Exact and Auto were shown as 12.3k there */
            var mf = defaultmapsettings.massFormat;
            if ((mf === 1 || mf === 3) && window.LMHudHelpers && LMHudHelpers.formatMass) return LMHudHelpers.formatMass(value, mf, false);
            return value < 1000 ? value : Math.round(value / 100) / 10 + 'k';
        },
        updateDeathLocations(t, e) {
            if (ogario.mapOffsetFixed) {
                this.deathLocations.push({
                    "x": t + (LM.isLegendWorld ? 0 : ogario.mapOffsetX),
                    "y": e + (LM.isLegendWorld ? 0 : ogario.mapOffsetY)
                });
                if (6 == this.deathLocations.length) {
                    this.deathLocations.shift();
                }
                this.lastDeath = this.deathLocations.length - 1;
            }
        },
        /* always on: in Expanding Land World Spectate a minimap click moves the camera there. The
         * minimap takes the mouse only while that applies; on phones the touch stylesheet owns its
         * pointer-events (tap to expand) and it is left alone. */
        _lmMmSpecPE() {
            var on = !!(LM && LM._isWorldSpectating && LM.isLegendWorld && !LM.play);
            var mm = typeof document !== 'undefined' ? document.getElementById('minimap-hud') : null;
            var important = !!(mm && mm.style && typeof mm.style.getPropertyPriority === 'function' && mm.style.getPropertyPriority('pointer-events') === 'important');
            var eligible = !!(on && mm && !important);
            var prev = this._lmMmSpecEl;
            if (!eligible) {
                if (!this._lmMmSpecOn && !prev) return;
                LM._lmMmHover = false;
                if (prev && prev.style) {
                    var prevImp = typeof prev.style.getPropertyPriority === 'function' && prev.style.getPropertyPriority('pointer-events') === 'important';
                    if (!prevImp) {
                        prev.style.pointerEvents = '';
                        prev.style.cursor = '';
                    }
                }
                this._lmMmSpecOn = false;
                delete this._lmMmSpecEl;
                return;
            }
            if (this._lmMmSpecOn && prev === mm) return;
            if (prev && prev !== mm) {
                LM._lmMmHover = false;
                if (prev.style) {
                    var oldImp = typeof prev.style.getPropertyPriority === 'function' && prev.style.getPropertyPriority('pointer-events') === 'important';
                    if (!oldImp) {
                        prev.style.pointerEvents = '';
                        prev.style.cursor = '';
                    }
                }
            }
            this._lmMmSpecOn = true;
            var hud = /** @type {HTMLElement} */ ((mm) as HTMLElement);
            this._lmMmSpecEl = hud;
            hud.style.pointerEvents = 'auto';
            hud.style.cursor = 'crosshair';
            /* once per node: a node that comes back (A, B, A) is not given its listeners twice */
            var bound = this._lmMmSpecBound || (this._lmMmSpecBound = new WeakSet());
            if (!bound.has(hud)) {
                bound.add(hud);
                var app = this;
                var nodeOk = function () {
                    var cur = typeof document !== 'undefined' ? document.getElementById('minimap-hud') : null;
                    return !!(app._lmMmSpecOn && app._lmMmSpecEl === hud && cur === hud &&
                        LM && LM._isWorldSpectating && LM.isLegendWorld && !LM.play &&
                        !(hud.style && typeof hud.style.getPropertyPriority === 'function' && hud.style.getPropertyPriority('pointer-events') === 'important'));
                };
                hud.addEventListener('click', function (e) { if (nodeOk()) app._lmMmSpecClick(e); });
                hud.addEventListener('mouseenter', function () { if (nodeOk()) LM._lmMmHover = true; });
                hud.addEventListener('mouseleave', function () { if (nodeOk()) LM._lmMmHover = false; });
            }
        },
        _lmMmSpecClick(e) {
            if (!this._lmMmSpecOn || !this._lmMmSpecEl || !(LM && LM._isWorldSpectating && LM.isLegendWorld && !LM.play)) return;
            var curMm = typeof document !== 'undefined' ? document.getElementById('minimap-hud') : null;
            if (!curMm || curMm !== this._lmMmSpecEl) return;
            if (e && e.currentTarget && e.currentTarget !== curMm) return;
            if (curMm.style && typeof curMm.style.getPropertyPriority === 'function' && curMm.style.getPropertyPriority('pointer-events') === 'important') return;
            if (!this.miniMap || !ogario.mapOffsetFixed || !(LM.mapSize > 0)) return;
            var rect = this.miniMap.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            /* only a click on the map: the shortcut rows above it (children of the minimap box) and any
             * button over it keep their own click, no pan (#146 LM-SOFT-MAP-01) */
            if (!(e.clientX >= rect.left && e.clientX <= rect.left + rect.width && e.clientY >= rect.top && e.clientY <= rect.top + rect.height)) return;
            var tg = e.target;
            if (tg && typeof (tg as Element).closest === 'function' && (tg as Element).closest('button, a, input, select, textarea')) return;
            /* inverse of drawMiniMap's projection: px = 9.5 + (x + r) * n, py = miniMapTop + 9.5 + (y + l) * n
             * (r/l = mapOffsetX/Y on Expanding Land) */
            var mW = Settings.lmMiniMapW(), mT = Settings.lmMiniMapTop();
            var n = (mW - 18) / LM.mapSize;
            /* in the minimap's CSS px (drawMiniMap's units), not its backing store's (at the pixel ratio) */
            var px = (e.clientX - rect.left) * mW / rect.width;
            var py = (e.clientY - rect.top) * (mW + mT) / rect.height;
            var wx = (px - 9.5) / n - ogario.mapOffsetX;
            var wy = (py - mT - 9.5) / n - ogario.mapOffsetY;
            if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(LM.viewX) || !Number.isFinite(LM.viewY)) return;
            LM._worldSpecPanX = wx - LM.viewX;
            LM._worldSpecPanY = wy - LM.viewY;
            /* the World Spectate camera's circular clamp (lmCoords.mapCircleClamp, #253 ROOT-A09-04) */
            var on = { x: 0, y: 0 };
            if (lmCoords.mapCircleClamp(LM, wx, wy, on)) {
                LM._worldSpecPanX = on.x - LM.viewX;
                LM._worldSpecPanY = on.y - LM.viewY;
            }
        },
        drawMiniMap() {
            this._lmMmSpecPE();
            /* Expanding Land: circular minimap clipping (reverts on server switch) */
            var _isCircle = !!(LM && LM.isLegendWorld);
            if (this._miniMapCircle !== _isCircle) {
                this._miniMapCircle = _isCircle;
                /* the circle as an important inline value: the HUD corners stylesheet (setHudCorners,
                 * always there since Rounded corners is a theme option) gives #minimap-hud its corners
                 * with !important, which made the circle square again */
                var _lmMmHud = document.getElementById('minimap-hud');
                if (_lmMmHud) {
                    /* #253 ROOT-A13-10: back to a square box the inline value goes (the theme's corners, setHudCorners,
                     * are the box's one writer again); it wrote an inline 0 over them */
                    if (_isCircle) _lmMmHud.style.setProperty('border-radius', '50%', 'important');
                    else _lmMmHud.style.removeProperty('border-radius');
                    /* the toolbar on the sector label's line takes a background of its own outside the circle (#199) */
                    _lmMmHud.classList.toggle('lm-mm-circle', _isCircle);
                    /* the circle clips the two minimap canvases, not the box: the button rows above the
                     * minimap (shortcuts, images...) are its children placed above its top
                     * edge, and overflow:hidden on the box cut them all away. The sectors canvas sits
                     * 9 px in on each side, so its ellipse is 9 px wider than itself (the box's ellipse). */
                    _lmMmHud.style.overflow = 'visible';
                    var _lmMmC = document.getElementById('minimap'), _lmMmS = document.getElementById('minimap-sectors');
                    if (_lmMmC) _lmMmC.style.borderRadius = _isCircle ? '50%' : '';
                    if (_lmMmS) _lmMmS.style.clipPath = _isCircle ? 'ellipse(calc(50% + 9px) 50% at 50% 50%)' : '';
                }
            }
            if (ogario.mapOffsetFixed) {
                const t = Settings.lmMiniMapW();
                const e = Settings.lmMiniMapTop();
                const s = t + e;
                const o = t - 18;
                const a = e + 9.5;
                if (!this.miniMap) {
                    /* the HUD's minimap canvas (made at boot) and a 2d context of it */
                    this.miniMap = /** @type {HTMLCanvasElement} */ ((document.getElementById("minimap")) as HTMLCanvasElement);
                    this.miniMapCtx = /** @type {LmOgarioCtx} */ ((this.miniMap.getContext("2d")) as LmOgarioCtx);
                    this.miniMapCtx.ogarioCtx = true;
                    this._lmMmCtxWatch(this.miniMap);
                }
                /* t x s CSS px, its backing store at the screen's pixel ratio (#141 item 4): everything
                 * below draws in CSS px through the context's scale */
                var _lmMmK = this._lmMmDpr();
                var _lmMmSet = this._lmMmFit(this.miniMap, this.miniMapCtx, t, s, _lmMmK);
                if (_lmMmSet || this._lmMmK !== _lmMmK) {
                    /* the sector canvas depends on both dimensions and on the pixel ratio (a browser
                     * zoom, another screen) */
                    this._lmMmK = _lmMmK;
                    this.resetMiniMapSectors();
                }
                /* Resize clears the canvas already */
                if (!_lmMmSet) this.miniMapCtx.clearRect(0, 0, t, s);
                //var n = o / ogario.mapSize;
                const n = (LM.mapSize > 0) ? (o / LM.mapSize) : 0;
                /*
                 * setMapOffset() already derives normal private-server
                 * translation from the actual border packet.
                 *
                 * Only Expanding Land omits LM.mapOffset. Never infer the
                 * coordinate system from the player’s current position,
                 * because that can change the minimap projection when the
                 * player crosses the map midpoint.
                 */
                const r =
                    ogario.mapOffsetX +
                    (
                        LM.isLegendWorld
                            ? 0
                            : LM.mapOffset
                    );
                const l =
                    ogario.mapOffsetY +
                    (
                        LM.isLegendWorld
                            ? 0
                            : LM.mapOffset
                    );
                this.drawSelectedCell(this.miniMapCtx);
                this.w = ogario.playerX;
                this.u = ogario.playerY;
                /* the sector (team chat %currentSector%, quadrant replies) is the player you control,
                 * not the camera: with "View on middle of the players" it is between the players */
                var _lmSecP = (typeof lmPlayerPoint === 'function' && lmPlayerPoint(false, false, this._lmSecPt || (this._lmSecPt = {}))) || { x: this.w, y: this.u };
                this.currentSector = this.calculateMapSector(_lmSecP.x, _lmSecP.y, true);
                var _lmLb = this._lmMmLbl || (this._lmMmLbl = { txt: '', font: '', w: 0, gridKey: '', max: 0, vars: '', fonts: false,
                    lf: '', lfW: '', lfE: NaN, lfF: '', gx: '', gy: '', ve: NaN, vl: NaN, pl: { x: 0, lbl: 0 } });
                /* the label font, the grid key and the CSS variables below are strings made again only
                 * when their inputs change (they were new strings in every frame) */
                var _lmFw = defaultSettings.miniMapFontWeight, _lmFf = defaultSettings.miniMapFontFamily;
                if (_lmLb.lfW !== _lmFw || _lmLb.lfE !== e || _lmLb.lfF !== _lmFf || !_lmLb.lf) {
                    _lmLb.lfW = _lmFw; _lmLb.lfE = e; _lmLb.lfF = _lmFf;
                    _lmLb.lf = _lmFw + ' ' + (e - 6) + 'px ' + _lmFf;
                }
                var _lmLblFont = _lmLb.lf;
                this.miniMapCtx.font = _lmLblFont;
                this.miniMapCtx.globalAlpha = 1;
                this.miniMapCtx.fillStyle = defaultSettings.miniMapSectorColor;
                var _lmSx = defaultSettings.sectorsX, _lmSy = defaultSettings.sectorsY;
                /* #199: the sector label in the top band, whole: right-aligned in the square (it started at
                 * width - 32, so a big minimap cut it), centred on the circle's top (the corner is outside
                 * the circle). The toolbar (#shortcuts-hud, #lm-pip-btn) sits on its line to its left: the
                 * band's height and the room the widest label of this grid takes are CSS variables of
                 * #minimap-hud, written when they change (measured when the text, font or grid changes) */
                /* MM-R06: a web font that finishes loading changes the glyphs' widths under the same font name, so
                 * a loaded font (document.fonts loadingdone, and its ready once) measures the label again on the
                 * next draw: no per-frame measuring */
                if (!_lmLb.fonts) {
                    _lmLb.fonts = true;
                    var _lmFs = typeof document !== 'undefined' ? document.fonts : undefined;
                    if (_lmFs && typeof _lmFs.addEventListener === 'function') {
                        var _lmLbAgain = function (): void { _lmLb.txt = ''; _lmLb.gridKey = ''; };
                        _lmFs.addEventListener('loadingdone', _lmLbAgain);
                        if (_lmFs.ready && typeof _lmFs.ready.then === 'function') _lmFs.ready.then(_lmLbAgain, function (): void { });
                    }
                }
                var _lmLbNew = _lmLb.txt !== this.currentSector || _lmLb.font !== _lmLblFont;
                var _lmGridNew = !_lmLb.gridKey || _lmLb.font !== _lmLblFont || _lmLb.gx !== _lmSx || _lmLb.gy !== _lmSy;
                var _lmLbCtx = this.miniMapCtx, _lmLbFs = e - 6;
                /* (made only in a frame that measures) */
                var _lmLbW = _lmLbNew || _lmGridNew ? function (str: string): number {
                    var m = _lmLbCtx.measureText(str);
                    return m && m.width > 0 ? m.width : str.length * _lmLbFs * 0.65;
                } : null;
                if (_lmLbNew) {
                    _lmLb.txt = this.currentSector; _lmLb.font = _lmLblFont; _lmLb.w = _lmLbW!(this.currentSector);
                }
                var _lmGridKey = _lmGridNew ? _lmLblFont + '|' + _lmSx + '|' + _lmSy : _lmLb.gridKey;
                _lmLb.gx = _lmSx; _lmLb.gy = _lmSy;
                if (_lmLb.gridKey !== _lmGridKey) {
                    _lmLb.gridKey = _lmGridKey; _lmLb.max = 0;
                    var _lmRows = Math.max(1, Math.min(26, Number(_lmSy) || 5)), _lmNum = String(Math.max(1, Number(_lmSx) || 5));
                    for (var _lmR = 0; _lmR < _lmRows; _lmR++) _lmLb.max = Math.max(_lmLb.max, _lmLbW!(String.fromCharCode(65 + _lmR) + _lmNum));
                }
                var _lmPl = this._lmMmSectorLabel(t, _lmLb.w, Math.max(_lmLb.w, _lmLb.max), _isCircle, _lmLb.pl);
                this.miniMapCtx.textAlign = 'left';
                this.miniMapCtx.textBaseline = 'alphabetic';
                this.miniMapCtx.fillText(this.currentSector, _lmPl.x, e);
                var _lmVars = _lmLb.ve !== e || _lmLb.vl !== _lmPl.lbl ? e + '|' + _lmPl.lbl : _lmLb.vars;
                if (_lmLb.vars !== _lmVars) {
                    var _lmTbHud = document.getElementById('minimap-hud');
                    if (_lmTbHud) {
                        _lmLb.vars = _lmVars; _lmLb.ve = e; _lmLb.vl = _lmPl.lbl;
                        _lmTbHud.style.setProperty('--lm-mm-band', e + 'px');
                        _lmTbHud.style.setProperty('--lm-mm-lbl', _lmPl.lbl + 'px');
                        /* the toolbar's room on its line changed (#199 MM-R02): placed again, once, after this frame */
                        var _lmTbUi = window.LM && window.LM.ui;
                        if (_lmTbUi && typeof _lmTbUi.fitToolbarSoon === 'function') _lmTbUi.fitToolbarSoon();
                    }
                }
                if (!this._lmMmSectorsCurrent(_lmSx, _lmSy, o, s, a)) this.drawMiniMapSectors(_lmSx, _lmSy, o, s, a);
                this.miniMapCtx.save();
                try {
                    this.miniMapCtx.translate(9.5, a);
                    if (":battleroyale" === this.gameMode && drawRender) {
                        drawRender.drawBattleAreaOnMinimap(this.miniMapCtx, o, o, n, r, l);
                    }
                    /* ── Expanding Land: Draw zone on minimap (all phases) ── */
                    if (LM.isLegendWorld && LM.mapEvent && LM.mapEvent.active && (LM.mapEvent.phase >= 1 && LM.mapEvent.phase <= 4)) {
                        var me = LM.mapEvent;
                        /* Circular zone: r = size / sqrt(pi) to match server equal-area */
                        var targetRadius = me.targetSize / Math.sqrt(Math.PI);
                        var tcx = Math.round(((me.centerX || 0) + r) * n);
                        var tcy = Math.round(((me.centerY || 0) + l) * n);
                        var tr = Math.round(targetRadius * n);
                        var mmCtx = this.miniMapCtx;
                        mmCtx.save();
                        if (me.phase === 1) {
                            mmCtx.strokeStyle = 'rgba(34, 170, 255, 0.6)';
                        } else if (me.phase === 2) {
                            mmCtx.strokeStyle = 'rgba(100, 255, 100, 0.6)';
                        } else {
                            mmCtx.strokeStyle = 'rgba(255, 50, 50, 0.8)';
                        }
                        mmCtx.lineWidth = 1;
                        mmCtx.beginPath();
                        mmCtx.arc(tcx, tcy, tr, 0, this.pi2, false);
                        mmCtx.stroke();
                        mmCtx.restore();
                    }
                    /* optional: what each connection sees, under the ghost cells and dots */
                    if (defaultmapsettings.showMiniMapViews) this._lmMmViews(this.miniMapCtx, r, l, n, o);
                    /* the same list age as the game canvas: a list that stopped coming is not drawn
                     * here either (it was kept on the minimap for as long as the socket stayed open) */
                    if (defaultmapsettings.showMiniMapGhostCells && !lmGhostListExpired(ogario, Date.now())) {
                        var h = ogario.ghostCells;
                        this.miniMapCtx.beginPath();
                        var c = 0;
                        for (; c < h.length; c++) {
                            if (!h[c].inView) {
                                var u = ~~((h[c].x + r) * n);
                                var d = ~~((h[c].y + l) * n);
                                if (u >= 0 && u <= o && d >= 0 && d <= o) {
                                    this.miniMapCtx.moveTo(u, d);
                                    this.miniMapCtx.arc(u, d, ~~(Number(h[c].size) * n), 0, this.pi2, false);
                                }
                            }
                        }
                        this.miniMapCtx.fillStyle = defaultSettings.miniMapGhostCellsColor;
                        this.miniMapCtx.globalAlpha = defaultSettings.miniMapGhostCellsAlpha;
                        this.miniMapCtx.shadowColor = defaultSettings.miniMapGhostCellsColor;
                        this.miniMapCtx.shadowBlur = 10;
                        this.miniMapCtx.shadowOffsetX = 0;
                        this.miniMapCtx.shadowOffsetY = 0;
                        this.miniMapCtx.fill();
                        this.miniMapCtx.globalAlpha = 1;
                        this.miniMapCtx.shadowBlur = 0;
                    }
                    if (defaultmapsettings.showMiniMapGuides) {
                        u = Math.round((ogario.playerX + r) * n);
                        d = Math.round((ogario.playerY + l) * n);
                        this.miniMapCtx.lineWidth = 1;
                        this.miniMapCtx.strokeStyle = defaultSettings.miniMapGuidesColor;
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.moveTo(u, 0);
                        this.miniMapCtx.lineTo(u, o - 1);
                        this.miniMapCtx.moveTo(0, d);
                        this.miniMapCtx.lineTo(o - 1, d);
                        this.miniMapCtx.stroke();
                    }
                    var guideCanvas = application.miniMapSectors;
                    if (defaultmapsettings.showExtraMiniMapGuides && guideCanvas) {
                        u = Math.round((ogario.playerX + r) * n);
                        d = Math.round((ogario.playerY + l) * n);

                        //draw the yellow on minimap
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.lineWidth = 1;
                        this.miniMapCtx.strokeStyle = defaultSettings.miniMapSectorColor;
                        /* the camera's view in world units at the dots' scale n (o / mapSize on both
                         * axes): o / each axis's border range drew the shorter axis of a non-square
                         * border too large (twice as high on a 2:1 map) */
                        var _lmVs = legendmod.viewScale;
                        var minidaxx = (_lmVs > 0) ? legendmod.canvasWidth / _lmVs * n : 0;
                        var minidayy = (_lmVs > 0) ? legendmod.canvasHeight / _lmVs * n : 0;

                        var fixminidaxx = u - (minidaxx / 2);
                        var fixminidayy = d - (minidayy / 2);

                        this.miniMapCtx.rect(fixminidaxx, fixminidayy, minidaxx, minidayy);
                        this.miniMapCtx.stroke();

                    }
                    //
                    /* #257 FB-R03/R04: the main view's rule (LM._lmFbArrowLive): the Facebook tracking
                     * setting, this connection (AP-17) and at most 30 s old. FB-R05: no longer hidden
                     * when a teamboard row has the same nick: a nick is no identity (two players, or
                     * two unnamed ones, share it) and no verified link ties a Facebook friend to a
                     * team relay row. A friend who is also on the team shows twice, each in its own
                     * look (this blue dot with 🔹nick🔹, the team dot in his colour): both are right. */
                    var _fbLive = typeof LM._lmFbArrowLive === 'function' ? LM._lmFbArrowLive() : null;
                    if (_fbLive) { //Yahnych
                        /* opcode 160 already stores the position in the local (mirrored) frame,
                         * so draw it as is (translating again mirrored it back). */
                        var fbX = Number(_fbLive.x);
                        var fbY = Number(_fbLive.y);
                        this.miniMapCtx.save();
                        try {
                            this.miniMapCtx.beginPath();
                            this.miniMapCtx.arc((fbX + r) * n, (fbY + l) * n, defaultSettings.miniMapMyCellSize, 0, this.pi2, false);
                            this.miniMapCtx.closePath();
                            /* TH-R04: stroke size 0 draws no outline (Canvas2D ignores lineWidth 0 and kept 1 px), as the own dot */
                            if (defaultSettings.miniMapMyCellStrokeSize > 0) {
                                this.miniMapCtx.lineWidth = defaultSettings.miniMapMyCellStrokeSize;
                                this.miniMapCtx.strokeStyle = 'white';
                                this.miniMapCtx.stroke();
                            }
                            this.miniMapCtx.fillStyle = 'blue';
                            this.miniMapCtx.fill();
                            this.miniMapCtx.font = `${defaultSettings.miniMapNickFontWeight} ${defaultSettings.miniMapNickSize}px ${defaultSettings.miniMapNickFontFamily}`;
                            this.miniMapCtx.textAlign = 'center';
                            this.miniMapCtx.textBaseline = "bottom";
                            if (defaultSettings.miniMapNickStrokeSize > 0) {
                                this.miniMapCtx.lineWidth = defaultSettings.miniMapNickStrokeSize;
                                this.miniMapCtx.strokeStyle = defaultSettings.miniMapNickStrokeColor;
                                this.miniMapCtx.strokeText('🔹' + _fbLive.nick + '🔹', (fbX + r) * n, (fbY + l) * n - (defaultSettings.miniMapTeammatesSize * 2 + 2.5));
                            }
                            this.miniMapCtx.fillStyle = defaultSettings.miniMapNickColor;
                            this.miniMapCtx.fillText('🔹' + _fbLive.nick + '🔹', (fbX + r) * n, (fbY + l) * n - (defaultSettings.miniMapTeammatesSize * 2 + 2.5));
                        } catch (eArrowFB) { } finally {
                            this.miniMapCtx.restore();
                        }
                    }
                    //				
                    /* optional own trail: a point every 500 ms, last 120 (~60 s); cleared when not
                     * playing, on a map size change and on a jump (respawn, multibox swap). While
                     * multibox units play it is P1's own path in P1's colour (the camera may be on a
                     * unit or between the players); each unit's own trail, in its slot colour, comes
                     * with its dot (lmMbMiniMapMarkers). One rule for all: lmMiniMapTrail */
                    if (defaultmapsettings.showMiniMapTrail) {
                        var _lmTr = this._lmTrail || (this._lmTrail = []);
                        var _lmTrX = ogario.playerX, _lmTrY = ogario.playerY, _lmTrMb = !!LM.multiBoxPlayerExists;
                        if (_lmTrMb && ogario.playerCells && ogario.playerCells.length && Number.isFinite(ogario.viewXTrue) && Number.isFinite(ogario.viewYTrue)) {
                            _lmTrX = ogario.viewXTrue;
                            _lmTrY = ogario.viewYTrue;
                        }
                        if (!ogario.play || this._lmTrailMap !== LM.mapSize) {
                            _lmTr.length = 0;
                            this._lmTrailMap = LM.mapSize;
                        } else {
                            /* (or the clock set back: no point for as long as it went back) */
                            var _lmTrNow = Date.now(), _lmTrLast = this._lmTrailT || 0, _lmTrTick = _lmTrNow - _lmTrLast >= LM_MINIMAP_TRAIL_MS || _lmTrNow < _lmTrLast;
                            /* #270 MM-02: no point for a while (a hidden tab, the minimap off): the trail starts again, it does not
                             * join the places before and after the gap (another life may have played in between) */
                            if (_lmTrLast && _lmTrNow - _lmTrLast > 4 * LM_MINIMAP_TRAIL_MS) _lmTr.length = 0;
                            if (_lmTrTick) this._lmTrailT = _lmTrNow;
                            lmMiniMapTrail(this.miniMapCtx, _lmTr, _lmTrX, _lmTrY, _lmTrTick, LM.mapSize, r, l, n,
                                _lmTrMb ? lmMbSlotColor(1) : defaultSettings.miniMapMyCellColor);
                        }
                    }
                    /* multibox: a dot for each of our players in its slot colour, with the setting each
                     * unit's trail too (lmMbMiniMapMarkers); else (or none placed) the own dot on the
                     * camera centre as before */
                    if (!lmMbMiniMapMarkers(this.miniMapCtx, r, l, n, defaultSettings, defaultmapsettings.showMiniMapTrail)) {
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.arc((ogario.playerX + r) * n, (ogario.playerY + l) * n,
                            defaultSettings.miniMapMyCellSize, 0, this.pi2, false);
                        this.miniMapCtx.closePath();
                        if (defaultSettings.miniMapMyCellStrokeSize > 0) {
                            this.miniMapCtx.lineWidth = defaultSettings.miniMapMyCellStrokeSize;
                            this.miniMapCtx.strokeStyle = defaultSettings.miniMapMyCellStrokeColor;
                            this.miniMapCtx.stroke();
                        }
                        this.miniMapCtx.fillStyle = defaultSettings.miniMapMyCellColor;
                        this.miniMapCtx.fill();
                    }
                    /* the relay teammates, then their other multibox players (#141 item 12,
                     * application._lmTeamUnits), drawn the same way */
                    for (var _lmTl = 0, _lmTeam = this.teamPlayers; _lmTl < 2; _lmTl++, _lmTeam = this._lmTeamUnits || []) {
                        if (!_lmTeam.length) continue;
                        c = 0;
                        /* Expanding Land: teammate positions (opcode 30 / PPv7) are getPlayerX(),
                         * which already adds ogario.mapOffsetX; adding it again drew them half a
                         * map to the bottom-right of where they are. */
                        for (; c < _lmTeam.length; c++) {
                            /* an AgarTool / Agarbot.ovh player whose frame is not known yet: no dot at a guessed,
                             * perhaps mirrored place (owner report 2026-12-14); its team list row stays */
                            if ((_lmTeam[c] as LmTeamMate)._lmNoDot) continue;
                            /* Expanding Land: Legend Mod teammates send getPlayerX() (playerX + mapOffsetX),
                             * which is already in the own dot's frame, so they need no margin (adding
                             * mapOffsetX again put them a whole half-map down-right). A teammate that ever
                             * reports a negative coordinate sends raw centred coordinates (another client):
                             * keep adding mapOffsetX for that one. Other servers unchanged. */
                            var _tmMargin = LM.mapOffset;
                            /* #257 TT-R13: which teammate sends raw coordinates is decided where his positions are taken
                             * (minimapCell.setPosition: _elRawCoords), not by this drawing */
                            if (LM.isLegendWorld) _tmMargin = _lmTeam[c]._elRawCoords ? ogario.mapOffsetX : 0;
                            /* a null colour (none received yet) leaves fillStyle as it was */
                            /* #228 Show selected teammate only: the selected teammate's other players (units) stay too */
                            var _tmShowId: unknown = this.targetID;
                            /* #270 HUD-01: the filter belongs to Targeting: with Targeting off (its HUD and this switch's button
                             * gone) every teammate shows; the choice and the selection are kept for when it is on again */
                            var _tmPriv = this.privateMiniMap && !!defaultmapsettings.showTargeting;
                            if (_lmTl === 1 && _tmPriv && this.targetID && (_lmTeam[c] as LmTeamUnit)._lmTeamOwner === this.targetID) _tmShowId = _lmTeam[c].id;
                            var _tmDrawn = _lmTeam[c].drawPosition(this.miniMapCtx, _tmMargin, n, _tmPriv, _tmShowId, /** @type {string} */ ((_lmTeam[c].color) as string));
                            /* #257 TT-R02: the selected teammate's dot gets its ring (his own record only, not his other players);
                             * TT-R16: only around a dot that was drawn (not one culled off the minimap) */
                            if (_tmDrawn && _lmTl === 0 && this.targetID && _lmTeam[c].id === this.targetID) this._lmTargetMiniRing(this.miniMapCtx, _lmTeam[c] as LmTeamMate, _tmMargin, n);
                        }
                    }
                    if (LM._lmPings && LM._lmPings.length) this.drawLmPingsMiniMap(this.miniMapCtx, r, l, n);
                    /* the team minimap drawings (only while there are some, or draw mode is on) */
                    if (this._lmMd) this.lmMdDraw(this.miniMapCtx, r, l, n);
                    if (this.deathLocations.length > 0) {
                        /* Expanding Land stores the raw position (updateDeathLocations): draw it
                         * with the own dot's offsets r/l, or it landed toward the top-left. */
                        var _effDeathOffX = (LM.isLegendWorld ? r : LM.mapOffset);
                        var _effDeathOffY = (LM.isLegendWorld ? l : LM.mapOffset);
                        u = Math.round((this.deathLocations[this.lastDeath].x + _effDeathOffX) * n);
                        d = Math.round((this.deathLocations[this.lastDeath].y + _effDeathOffY) * n);
                        var f = Math.max(defaultSettings.miniMapMyCellSize - 2, 4);
                        this.miniMapCtx.lineWidth = 1;
                        this.miniMapCtx.strokeStyle = this.deathLocations.length - 1 === this.lastDeath ? defaultSettings.miniMapDeathLocationColor : "#FFFFFF";
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.moveTo(u - f, d);
                        this.miniMapCtx.lineTo(u + f, d);
                        this.miniMapCtx.moveTo(u, d - f);
                        this.miniMapCtx.lineTo(u, d + f);
                        this.miniMapCtx.stroke();
                    }
                } catch (eMiniMap) {
                    console.error('[OGARIO MINIMAP DRAW EXCEPTION]', eMiniMap);
                } finally {
                    this.miniMapCtx.restore();
                }
            }
        },
        /* Minimap > "Show what each connection sees": the server view of each connection (P1, the
         * multibox units, the spectators and Full Map tiles: the boxes of Show viewports,
         * drawRender._lmEachView) filled faintly in one path, so overlaps are not darker. The boxes
         * are gathered at most every 250 ms (that reads the pellets of every unit and
         * spectator) and on a connection change, at most 32 of them, into a reused
         * list in main frame coordinates; each draw only places and fills them. Stale and
         * unverified (maybe mirrored) views are left out. Drawing only: nothing waits for it. */
        _lmMmViews(ctx, r, l, n, o) {
            var v = this._lmMmView || (this._lmMmView = { at: 0, seq: -1, n: 0, b: [], emit: null }), now = Date.now();
            var seq = (LM && LM._connectSeq) || 0;
            if (now - v.at >= 250 || now < v.at || v.seq !== seq) {
                v.at = now; v.seq = seq; v.n = 0;
                var emit = v.emit || (v.emit = function (_name, minX, minY, maxX, maxY, _color, kind) {
                    /* (4 numbers a box: 32 boxes) */
                    if (kind === 2 || v.n >= 128 || !(maxX > minX && maxY > minY)) return;
                    v.b[v.n++] = minX; v.b[v.n++] = minY; v.b[v.n++] = maxX; v.b[v.n++] = maxY;
                });
                try {
                    if (drawRender && typeof drawRender._lmEachView === 'function') drawRender._lmEachView(emit);
                } catch (eViews) { v.n = 0; }
            }
            if (!v.n || !(n > 0)) return;
            var b = v.b, any = false;
            ctx.beginPath();
            for (var i = 0; i < v.n; i += 4) {
                /* the map's area of the minimap only (0..o): a view past the border is cut there */
                var x0 = Math.max(0, Math.min(o, (b[i] + r) * n)), y0 = Math.max(0, Math.min(o, (b[i + 1] + l) * n));
                var x1 = Math.max(0, Math.min(o, (b[i + 2] + r) * n)), y1 = Math.max(0, Math.min(o, (b[i + 3] + l) * n));
                if (x1 - x0 < 0.5 || y1 - y0 < 0.5) continue;
                ctx.rect(x0, y0, x1 - x0, y1 - y0);
                any = true;
            }
            if (!any) return;
            ctx.fillStyle = defaultSettings.miniMapSectorsColor || '#ffffff';
            ctx.globalAlpha = 0.12;
            ctx.fill();
            ctx.globalAlpha = 1;
        },
        /* the sectors canvas is current: painted for these inputs (grid, map mode, colour and font
         * included), on this canvas, still in the page, its backing size untouched and no web font
         * loaded since (window._lmFontRev), at the minimap's pixel ratio. Explicit resets
         * (resetMiniMapSectors) stay the contract; a same-size external clear cannot be seen here, a
         * lost context resets it (_lmMmCtxWatch). */
        _lmMmSectorsCurrent(x, y, size, height, scale) {
            var m = this._lmMmSectorsMemo, c = this.miniMapSectors;
            return !!(m && c && m.canvas === c && c.isConnected && c.width === m.pixelW && c.height === m.pixelH && m.k === (this._lmMmK || 1) &&
                m.rev === (window._lmFontRev || 0) && m.x === x && m.y === y && m.size === size && m.height === height &&
                m.scale === scale && m.grid === !!defaultmapsettings.showMiniMapGrid && m.fixed === !!ogario.mapOffsetFixed &&
                m.color === defaultSettings.miniMapSectorsColor && m.fontWeight === defaultSettings.miniMapFontWeight &&
                m.fontFamily === defaultSettings.miniMapFontFamily);
        },
        drawMiniMapSectors(x, y, size, height, scale) {
            /* published only after a complete paint: a missing canvas or 2d context, or a paint that
             * throws, leaves both null and the next tick tries again. A throw is logged once (until a
             * paint completes) and the rest of the minimap is still drawn. */
            this.miniMapSectors = null;
            this._lmMmSectorsMemo = null;
            const cv = /** @type {HTMLCanvasElement | null} */ ((document.getElementById('minimap-sectors')) as HTMLCanvasElement | null); /* the sectors canvas */
            if (!cv) return;
            const ctx = /** @type {LmOgarioCtx | null} */ ((cv.getContext('2d')) as LmOgarioCtx | null); /* a 2d canvas */
            if (!ctx) return;
            this._lmMmCtxWatch(cv);
            var color = defaultSettings.miniMapSectorsColor, rev = window._lmFontRev || 0, k = this._lmMmK || 1;
            /* its family counts for the font revision (runtime-globals.js) */
            lmFontFamiliesUse(defaultSettings.miniMapFontFamily);
            try {
                ctx.ogarioCtx = true;
                /* size x height CSS px at the minimap's pixel ratio; set every paint (clears it and
                 * resets the context, as the plain size assignment did) */
                this._lmMmFit(cv, ctx, size, height, k, true);
                ctx.fillStyle = '#FFFFFF';
                this.dTok(ctx, size - 1);
                drawRender.drawSectors(ctx, ogario.mapOffsetFixed, x, y, 0.5, scale, size - 0.5, height - 9.5, color, color, 1, false);
            } catch (eSectors) {
                if (!this._lmMmSectorsErr) console.error('[OGARIO MINIMAP SECTORS EXCEPTION]', eSectors);
                this._lmMmSectorsErr = true;
                return;
            }
            this._lmMmSectorsErr = false;
            this.miniMapSectors = cv;
            this._lmMmSectorsMemo = {
                canvas: cv, rev: rev, pixelW: cv.width, pixelH: cv.height, k: k, x: x, y: y, size: size, height: height, scale: scale,
                grid: !!defaultmapsettings.showMiniMapGrid, fixed: !!ogario.mapOffsetFixed, color: color,
                fontWeight: defaultSettings.miniMapFontWeight, fontFamily: defaultSettings.miniMapFontFamily
            };
        },
        /* where the sector label of width w goes in a minimap t px wide (#199): x of its left edge, and
         * lbl, the room from the box's right edge that the widest label of the grid (max) takes with a
         * 4 px gap, so the toolbar ending at right: lbl never covers it. Square: right-aligned 6 px in;
         * circle: centred (the top band's corners are outside the circle). */
        _lmMmSectorLabel(t, w, max, circle, out) {
            var PAD = 6, GAP = 4;
            /* out: an object to fill and return (drawMiniMap's, reused every frame); else a new one */
            var p = out || { x: 0, lbl: 0 };
            if (circle) { p.x = Math.round(t / 2 - w / 2); p.lbl = Math.ceil(t / 2 + max / 2 + GAP); }
            else { p.x = Math.round(t - PAD - w); p.lbl = Math.ceil(PAD + max + GAP); }
            return p;
        },
        resetMiniMapSectors() {
            this.miniMapSectors = null;
            this._lmMmSectorsMemo = null;
        },
        /* the minimap's pixel ratio (#141 item 4), the game canvas's rule (drawRender.resizeCanvas):
         * the screen's ratio, at most 2, with Graphics > High DPI on or on a phone; else 1 (CSS px) */
        _lmMmDpr() {
            return (defaultmapsettings.highDPI || window.LM_IS_MOBILE) ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        },
        /* a minimap canvas (#minimap, #minimap-sectors) of w x h CSS px with its backing store at the
         * pixel ratio k: the CSS size is set inline (the attribute size gave it before), so the box
         * keeps its size, and the context draws in CSS px (a scale, set again at every call: a
         * resize resets it). The backing store is set only when it differs, or always with force
         * (that clears it). true: it was set. */
        _lmMmFit(cv, ctx, w, h, k, force) {
            var pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k)), set = !!force;
            if (force || cv.width !== pw) { cv.width = pw; set = true; }
            if (force || cv.height !== ph) { cv.height = ph; set = true; }
            var sw = w + 'px', sh = h + 'px';
            if (cv.style.width !== sw) cv.style.width = sw;
            if (cv.style.height !== sh) cv.style.height = sh;
            ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
            return set;
        },
        /* a lost 2D context (#141 item 6: a GPU reset, memory pressure) empties the canvas without a
         * size change, so the sectors memo still said "current" and the grid stayed blank: its
         * contextlost and contextrestored events reset the sectors (the next minimap tick paints
         * them again; the minimap itself is drawn every tick). Listened once per canvas, no polling. */
        _lmMmCtxWatch(cv) {
            var c = /** @type {HTMLCanvasElement & { _lmMmLostWatch?: boolean }} */ ((cv) as HTMLCanvasElement & { _lmMmLostWatch?: boolean });
            if (!c || c._lmMmLostWatch || typeof c.addEventListener !== 'function') return;
            c._lmMmLostWatch = true;
            var app = this, reset = function () { app.resetMiniMapSectors(); };
            c.addEventListener('contextlost', reset);
            c.addEventListener('contextrestored', reset);
        },
        /* ─── Team minimap drawings: Agile opcode 47 command 15 ───
         * In draw mode (Hotkeys > hk-minimapDraw, the phone drawer's pencil) a drag on the minimap
         * sends a short line, arrow or ring that the teammates of the same relay room see on their
         * minimaps for 4 s. Agile only: sendAgileCommand goes on the Agile socket, never on Delta's,
         * and without Agile drawing says it is not available. The payload is ASCII (base64url digits):
         * the kind (1 freehand line, 2 arrow, 3 circle), the sender's team colour in 4 digits (24 bits),
         * then x and y of each point in world units (the frame of opcode 30 and the waves: lmWaveOffset,
         * lmTeamScale), 3 digits each (value + 131072, |value| <= 100000). A line has 2 to 24 points, an
         * arrow its start and end, a circle its centre and a point on its rim. Bounded: 12 strokes kept
         * (the oldest goes), a sender at most one a second and 5 in 10 s (receivers allow 6 in 10 s, a
         * half second apart, for network jitter), a draft of at most 64 points. Drawn only: nothing
         * on the game's path waits for it. */
        _lmMdState() {
            return this._lmMd || (this._lmMd = { strokes: [], scope: '', ws: null, sent: [], recv: [], mode: false, cur: null, warnAt: -1e9, el: null, menu: false });
        },
        lmMdEncode(kind, rgb, pts) {
            var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
            if (!(kind === 1 || kind === 2 || kind === 3) || !Array.isArray(pts) || (pts.length & 1)) return null;
            var np = pts.length >> 1;
            if (np < 2 || np > 24 || (kind !== 1 && np !== 2)) return null;
            if (typeof rgb !== 'number' || (rgb >>> 0) !== rgb || rgb > 0xFFFFFF) return null;
            var s = A.charAt(kind);
            for (var c = 18; c >= 0; c -= 6) s += A.charAt((rgb >> c) & 63);
            for (var i = 0; i < pts.length; i++) {
                var v = pts[i];
                if (typeof v !== 'number' || (v | 0) !== v || v < -100000 || v > 100000) return null;
                var u = v + 131072;
                s += A.charAt((u >> 12) & 63) + A.charAt((u >> 6) & 63) + A.charAt(u & 63);
            }
            if (kind === 3 && pts[0] === pts[2] && pts[1] === pts[3]) return null;
            return s;
        },
        /* null for anything malformed: a wrong length, a digit outside the alphabet, an unknown kind,
         * too many points or a coordinate out of range */
        lmMdDecode(payload) {
            var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
            if (typeof payload !== 'string' || payload.length < 17 || payload.length > 5 + 24 * 6 || (payload.length - 5) % 6) return null;
            var dg = function (i: number): number { return A.indexOf(payload.charAt(i)); };
            var kind = dg(0);
            if (kind < 1 || kind > 3) return null;
            var rgb = 0;
            for (var c = 1; c < 5; c++) {
                var q = dg(c);
                if (q < 0) return null;
                rgb = rgb * 64 + q;
            }
            var pts: number[] = [];
            for (var j = 5; j < payload.length; j += 3) {
                var a = dg(j), b = dg(j + 1), e = dg(j + 2);
                if (a < 0 || b < 0 || e < 0) return null;
                var v = ((a << 12) | (b << 6) | e) - 131072;
                if (v < -100000 || v > 100000) return null;
                pts.push(v);
            }
            if (kind !== 1 && pts.length !== 4) return null;
            if (kind === 3 && pts[0] === pts[2] && pts[1] === pts[3]) return null;
            return { kind: kind, rgb: rgb, pts: pts };
        },
        /* a sliding window of send / receive times (at most max of them): true and the time kept when
         * now is at least gap ms after the last one and fewer than max were in the last 10 s */
        _lmMdRate(list, now, gap, max) {
            while (list.length && (now - list[0]! >= 10000 || now < list[0]!)) list.shift();
            if (list.length >= max || (list.length && now - list[list.length - 1]! < gap)) return false;
            list.push(now);
            return true;
        },
        /* the strokes belong to one game connection, relay wrapper, route and relay room: any change
         * (a server change, a reconnect, another clan tag or party) clears them */
        _lmMdScope(st) {
            var ws = window.ogarioWS || null;
            var rs = ws && typeof ws.getRelayState === 'function' ? ws.getRelayState() : null;
            var key = ((LM && LM._connectSeq) || 0) + ':' + (rs ? rs.mode + ':' + rs.roomRev : '-');
            if (st.ws === ws && st.scope === key) return;
            st.strokes.length = 0;
            st.ws = ws;
            st.scope = key;
        },
        _lmMdAdd(st, stroke) {
            this._lmMdScope(st);
            st.strokes.push(stroke);
            if (st.strokes.length > 12) st.strokes.splice(0, st.strokes.length - 12);
        },
        _lmMdOff() {
            var sess = typeof lmSessionType === 'function' ? lmSessionType() : '';
            return sess === 'practice' || sess === 'replay' || !!(window.LMPractice && window.LMPractice.on);
        },
        _lmMdWarn(key) {
            var st = this._lmMdState(), now = Date.now();
            if (now - st.warnAt < 3000 && now >= st.warnAt) return;
            st.warnAt = now;
            if (typeof toastr !== 'undefined' && toastr && typeof _lmG1tag === 'function') toastr.warning(_lmG1tag('game1.tag.chat', key));
        },
        /* a teammate's drawing (readAgileCommand, command 15): dropped in Practice and Replay, with
         * Settings > Minimap "Show teammates' minimap drawings" off, from a muted chat user, when
         * malformed or over the limits. senderPid (the relay's id) keys the per-sender rate; chatPid is the
         * sender's id in the chat's id space for the mutes (readAgileCommand: while Delta carries the chat,
         * the verified Delta alias or 0 for none); without chatPid both are senderPid (full Agile) */
        lmMdReceive(nick, payload, senderPid, chatPid) {
            if (this._lmMdOff() || !defaultmapsettings.showMiniMapDrawings) return false;
            var pid = typeof senderPid === 'number' && senderPid > 0 ? senderPid >>> 0 : 0;
            var mutePid = chatPid === undefined ? pid : (typeof chatPid === 'number' && chatPid > 0 ? chatPid >>> 0 : 0);
            if (mutePid && typeof this.isChatUserMuted === 'function' && this.isChatUserMuted(mutePid)) return false;
            if (typeof this.isChatNickMuted === 'function' && this.isChatNickMuted(mutePid || null, String(nick || ''))) return false;
            var d = this.lmMdDecode(payload);
            if (!d) return false;
            var st = this._lmMdState(), now = Date.now(), rec: { pid: number; t: number[] } | null = null;
            for (var i = 0; i < st.recv.length; i++) if (st.recv[i]!.pid === pid) rec = st.recv[i]!;
            if (!rec) {
                if (st.recv.length >= 16) st.recv.shift();
                rec = { pid: pid, t: [] };
                st.recv.push(rec);
            }
            if (!this._lmMdRate(rec.t, now, 500, 6)) return false;
            this._lmMdAdd(st, { kind: d.kind, color: '#' + ('00000' + d.rgb.toString(16)).slice(-6), pts: d.pts, t: now, own: false });
            return true;
        },
        /* sends a stroke (pts: world units, lmMdToWorld) as command 15 and shows it here too */
        lmMdSend(kind, pts) {
            if (this._lmMdOff()) { this._lmMdWarn('game1.mmDraw.unavailable'); return false; }
            var col = typeof ogarcopythelb !== 'undefined' && ogarcopythelb ? ogarcopythelb.color : '';
            var rgb = typeof col === 'string' && /^#[0-9a-fA-F]{6}$/.test(col) ? parseInt(col.slice(1), 16) : 0x00e6ff;
            var payload = this.lmMdEncode(kind, rgb, pts);
            if (!payload) return false;
            var st = this._lmMdState(), now = Date.now();
            if (!this._lmMdRate(st.sent, now, 1000, 5)) { this._lmMdWarn('game1.chat.slowDown'); return false; }
            var ok = typeof this.sendAgileCommand === 'function' && this.sendAgileCommand(15, payload);
            if (!ok) {
                st.sent.pop();
                this._lmMdWarn('game1.mmDraw.unavailable');
                return false;
            }
            this._lmMdAdd(st, { kind: kind, color: '#' + ('00000' + rgb.toString(16)).slice(-6), pts: pts.slice(), t: now, own: true });
            return true;
        },
        /* the minimap projection of drawMiniMap: [r, l, n] (offsets and scale), null without a map */
        _lmMdFrame() {
            var n = (Settings.lmMiniMapW() - 18) / LM.mapSize;
            if (!ogario.mapOffsetFixed || !(LM.mapSize > 0) || !(n > 0) || !Number.isFinite(n)) return null;
            var off = LM.isLegendWorld ? 0 : (LM.mapOffset || 0);
            var r = ogario.mapOffsetX + off, l = ogario.mapOffsetY + off;
            return Number.isFinite(r) && Number.isFinite(l) ? [r, l, n] : null;
        },
        /* a minimap point (CSS px from the map's corner, drawMiniMap's translated frame) in world units
         * (integers, as lmTeamWorldXY sends a position), and back */
        lmMdToWorld(px, py, f, out) {
            out[0] = Math.round((px / f[2] - f[0] + this.lmWaveOffsetX()) * this.lmTeamScale(0));
            out[1] = Math.round((py / f[2] - f[1] + this.lmWaveOffsetY()) * this.lmTeamScale(1));
            return out;
        },
        lmMdToMap(wx, wy, f, out) {
            out[0] = (wx / this.lmTeamScale(0) - this.lmWaveOffsetX() + f[0]) * f[2];
            out[1] = (wy / this.lmTeamScale(1) - this.lmWaveOffsetY() + f[1]) * f[2];
            return out;
        },
        /* draw mode on / off (no argument: toggled). Only with the Agile relay, outside Practice and Replay. */
        lmMdToggle(on) {
            var st = this._lmMdState();
            var want = typeof on === 'boolean' ? on : !st.mode;
            if (want) {
                var ws = window.ogarioWS;
                if (this._lmMdOff() || !ws || this.socket !== ws || typeof ws.sendAltCmdNow !== 'function') {
                    this._lmMdWarn('game1.mmDraw.unavailable');
                    want = false;
                }
            }
            if (want === st.mode) return want;
            st.mode = want;
            st.cur = null;
            this._lmMdBind();
            if (typeof toastr !== 'undefined' && toastr && typeof _lmG1tag === 'function') toastr.info(_lmG1tag('game1.tag.chat', want ? 'game1.mmDraw.on' : 'game1.mmDraw.off'));
            return want;
        },
        /* in draw mode the minimap canvas takes the pointer (auto, no touch panning); its listeners are
         * added once per canvas and do nothing outside draw mode. Not while the main menu is up (st.menu,
         * read again on each menuVisibility hook): on a phone the minimap lies over the menu, whose taps
         * the touch stylesheet takes from it there (LMmobile.js hudTaps), and the canvas' own
         * pointer-events:auto!important took them back: the skin slots and buttons under it got no tap
         * and a drag there drew and sent a stroke. */
        _lmMdBind() {
            var st = this._lmMdState(), app = this;
            var cv = typeof document !== 'undefined' ? document.getElementById('minimap') as HTMLCanvasElement | null : null;
            var prev = st.el;
            st.menu = st.mode && typeof this._lmMenuVisibleNow === 'function' ? !!this._lmMenuVisibleNow() : false;
            if (prev && (prev !== cv || !st.mode || st.menu)) {
                prev.style.removeProperty('pointer-events');
                prev.style.removeProperty('touch-action');
                prev.style.removeProperty('cursor');
                if (prev !== cv || !st.mode) st.el = null;
            }
            if (st.mode && !this._lmMdMenuHook && window._lmHooks) {
                this._lmMdMenuHook = true;
                window._lmHooks.on('menuVisibility', function () { var s = app._lmMd; if (s && s.mode) app._lmMdBind(); });
            }
            if (!st.mode || !cv || typeof cv.addEventListener !== 'function') return;
            st.el = cv;
            if (st.menu) { st.cur = null; return; }
            cv.style.setProperty('pointer-events', 'auto', 'important');
            cv.style.setProperty('touch-action', 'none', 'important');
            cv.style.setProperty('cursor', 'crosshair');
            var bound = this._lmMdBound || (this._lmMdBound = new WeakSet());
            if (bound.has(cv)) return;
            bound.add(cv);
            var ptr = function (ev: Event): void { app._lmMdPointer(ev as PointerEvent); };
            cv.addEventListener('pointerdown', ptr);
            cv.addEventListener('pointermove', ptr);
            cv.addEventListener('pointerup', ptr);
            cv.addEventListener('pointercancel', ptr);
            cv.addEventListener('lostpointercapture', ptr);
            /* the minimap's touches and presses are the drawing's: not the phone minimap's tap to
             * enlarge, the joystick or a mouse-button command (window.onmousedown) */
            var own = function (ev: Event): void {
                var s = app._lmMd;
                if (!s || !s.mode || s.menu || s.el !== cv) return;
                ev.stopPropagation();
                if (ev.type !== 'mousedown' && ev.cancelable) ev.preventDefault();
            };
            cv.addEventListener('touchstart', own, { passive: false });
            cv.addEventListener('touchmove', own, { passive: false });
            cv.addEventListener('mousedown', own);
        },
        _lmMdPointer(ev) {
            var st = this._lmMd;
            if (!st || !st.mode || st.menu || !st.el || ev.currentTarget !== st.el) return;
            var cv = st.el, now = Date.now();
            /* only the drawing pointer's cancel (or its lost capture) drops the draft (#265 CRIT-MMD-POINTER) */
            if (ev.type === 'pointercancel' || ev.type === 'lostpointercapture') { if (st.cur && st.cur.id === ev.pointerId) st.cur = null; return; }
            var rect = cv.getBoundingClientRect(), W = Settings.lmMiniMapW(), T = Settings.lmMiniMapTop();
            if (!(rect.width > 0) || !(rect.height > 0) || !(W > 18)) return;
            /* the map's corner is drawMiniMap's translate(9.5, top + 9.5); a point is kept on the map */
            var o = W - 18;
            var x = Math.max(0, Math.min(o, (ev.clientX - rect.left) * W / rect.width - 9.5));
            var y = Math.max(0, Math.min(o, (ev.clientY - rect.top) * (W + T) / rect.height - T - 9.5));
            if (!Number.isFinite(x) || !Number.isFinite(y)) return;
            var c = st.cur;
            /* #270 MM-03: the projection the draft's points were taken in (map frame, minimap size and top, connection) */
            var fr = this._lmMdFrame(), lmc = window.legendmod;
            var basis = fr ? fr.join() + '|' + W + '|' + T + '|' + ((lmc && lmc._connectSeq) || 0) : '';
            if (ev.type === 'pointerdown') {
                /* #270 MM-04: one drawing pointer: another one (a second finger) is left alone while it still draws */
                if (c && c.id !== ev.pointerId && (typeof cv.hasPointerCapture !== 'function' || cv.hasPointerCapture(c.id))) return;
                if (ev.button > 0 || !fr) return;
                ev.stopPropagation();
                if (ev.cancelable) ev.preventDefault();
                try { cv.setPointerCapture(ev.pointerId); } catch (eCap) { }
                st.cur = { pts: [x, y], minD: 2, t0: now, moved: false, held: false, id: ev.pointerId, basis: basis };
                return;
            }
            if (!c || c.id !== ev.pointerId) return;
            ev.stopPropagation();
            /* #270 MM-03: the minimap resized or turned, another map or connection mid-stroke: the draft goes (its points
             * would mix two projections) */
            if (c.basis !== undefined && c.basis !== basis) {
                st.cur = null;
                if (ev.type === 'pointerup') { try { cv.releasePointerCapture(ev.pointerId); } catch (eRel0) { } }
                return;
            }
            var p = c.pts, dx = x - p[0]!, dy = y - p[1]!;
            /* a press held still for 450 ms then moved or let go is a circle; moved sooner, a stroke */
            if (!c.moved && !c.held && dx * dx + dy * dy > 16) {
                if (now - c.t0 >= 450) c.held = true;
                else c.moved = true;
            }
            if (c.held) {
                p.length = 2;
                p.push(x, y);
            } else {
                var lx = p[p.length - 2]!, ly = p[p.length - 1]!;
                if ((x - lx) * (x - lx) + (y - ly) * (y - ly) >= c.minD * c.minD || ev.type === 'pointerup') {
                    p.push(x, y);
                    /* at most 64 points: every other one goes and the spacing doubles */
                    if (p.length >= 128) {
                        for (var k = 2, w = 2; k < p.length; k += 4) { p[w++] = p[k]!; p[w++] = p[k + 1]!; }
                        var keepX = x, keepY = y;
                        p.length = w;
                        if (p[w - 2] !== keepX || p[w - 1] !== keepY) p.push(keepX, keepY);
                        c.minD *= 2;
                    }
                }
            }
            if (ev.type === 'pointerup') {
                if (!c.moved && now - c.t0 >= 450) c.held = true;
                /* finished first: the capture's release (lostpointercapture) then finds no draft of it */
                this._lmMdFinish();
                try { cv.releasePointerCapture(ev.pointerId); } catch (eRel) { }
            }
        },
        /* the draft (minimap px) as a stroke: held still first, a circle (radius at least 6 px);
         * nearly straight, an arrow from start to end; else a line of at most 24 points; a tap, nothing */
        _lmMdFinish() {
            var st = this._lmMdState(), c = st.cur;
            st.cur = null;
            var f = this._lmMdFrame();
            if (!c || !f || c.pts.length < 2) return false;
            var p = c.pts, x0 = p[0]!, y0 = p[1]!, x1 = p[p.length - 2]!, y1 = p[p.length - 1]!;
            var kind: number, pick: number[];
            if (c.held) {
                kind = 3;
                pick = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)) >= 6 ? [x0, y0, x1, y1] : [x0, y0, x0 + 6, y0];
            } else {
                var len = 0;
                for (var i = 2; i < p.length; i += 2) len += Math.sqrt((p[i]! - p[i - 2]!) * (p[i]! - p[i - 2]!) + (p[i + 1]! - p[i - 1]!) * (p[i + 1]! - p[i - 1]!));
                if (len < 6) return false;
                if (Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)) >= 0.9 * len) {
                    kind = 2;
                    pick = [x0, y0, x1, y1];
                } else {
                    kind = 1;
                    var np = p.length >> 1, want = Math.min(24, np);
                    pick = [];
                    for (var j = 0; j < want; j++) {
                        var at = Math.round(j * (np - 1) / (want - 1)) * 2;
                        pick.push(p[at]!, p[at + 1]!);
                    }
                }
            }
            var xy: [number, number] = [0, 0], world: number[] = [];
            for (var q = 0; q < pick.length; q += 2) {
                this.lmMdToWorld(pick[q]!, pick[q + 1]!, f, xy);
                world.push(xy[0], xy[1]);
            }
            return this.lmMdSend(kind, world);
        },
        /* the strokes on the minimap (ctx translated to the map's corner; r, l, n: drawMiniMap's
         * offsets and scale) with the draft being drawn; expired ones (4 s) go */
        lmMdDraw(ctx, r, l, n) {
            var st = this._lmMd;
            if (!st) return;
            if (st.mode && st.el !== this.miniMap) this._lmMdBind();
            if (!st.strokes.length && !st.cur && !st.mode) return;
            /* draw mode ends in Practice and Replay also with nothing drawn (it kept the minimap's
             * pointer there until a stroke was drawn) */
            if (this._lmMdOff()) {
                st.strokes.length = 0;
                st.cur = null;
                if (st.mode) { st.mode = false; this._lmMdBind(); }
                return;
            }
            if (!st.strokes.length && !st.cur) return;
            var now = Date.now(), show = !!defaultmapsettings.showMiniMapDrawings;
            if (st.strokes.length) {
                this._lmMdScope(st);
                for (var i = 0, k = 0; i < st.strokes.length; i++) {
                    var age = now - st.strokes[i]!.t;
                    if (age >= 4000 || age < -1000) continue;
                    st.strokes[k++] = st.strokes[i]!;
                }
                st.strokes.length = k;
            }
            var f: [number, number, number] = [r, l, n], xy: [number, number] = [0, 0];
            var buf = this._lmMdXY || (this._lmMdXY = []);
            ctx.save();
            try {
                ctx.lineWidth = 2;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                for (var s = 0; s < st.strokes.length; s++) {
                    var sk = st.strokes[s]!;
                    if (!sk.own && !show) continue;
                    var a = now - sk.t;
                    ctx.globalAlpha = a < 3000 ? 0.9 : Math.max(0, 0.9 * (4000 - a) / 1000);
                    ctx.strokeStyle = sk.color;
                    buf.length = 0;
                    for (var j = 0; j < sk.pts.length; j += 2) {
                        this.lmMdToMap(sk.pts[j]!, sk.pts[j + 1]!, f, xy);
                        buf.push(xy[0], xy[1]);
                    }
                    this._lmMdPath(ctx, sk.kind, buf);
                }
                var c = st.cur;
                if (c && c.pts.length >= 4) {
                    var col = typeof ogarcopythelb !== 'undefined' && ogarcopythelb ? ogarcopythelb.color : '';
                    ctx.globalAlpha = 0.6;
                    ctx.strokeStyle = typeof col === 'string' && /^#[0-9a-fA-F]{6}$/.test(col) ? col : '#00e6ff';
                    this._lmMdPath(ctx, c.held ? 3 : 1, c.pts);
                }
            } finally {
                ctx.restore();
            }
        },
        _lmMdPath(ctx, kind, p) {
            var len = p.length;
            if (len < 4) return;
            ctx.beginPath();
            if (kind === 3) {
                ctx.arc(p[0]!, p[1]!, Math.max(1, Math.sqrt((p[2]! - p[0]!) * (p[2]! - p[0]!) + (p[3]! - p[1]!) * (p[3]! - p[1]!))), 0, 2 * Math.PI, false);
                ctx.stroke();
                return;
            }
            ctx.moveTo(p[0]!, p[1]!);
            for (var i = 2; i < len; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
            if (kind === 2) {
                var ex = p[len - 2]!, ey = p[len - 1]!, ang = Math.atan2(ey - p[len - 3]!, ex - p[len - 4]!);
                ctx.moveTo(ex, ey);
                ctx.lineTo(ex - 7 * Math.cos(ang - 0.5), ey - 7 * Math.sin(ang - 0.5));
                ctx.moveTo(ex, ey);
                ctx.lineTo(ex - 7 * Math.cos(ang + 0.5), ey - 7 * Math.sin(ang + 0.5));
            }
            ctx.stroke();
        },
        /* the selected cell's two dots (biggest / smallest) in the 9.5 px strip between the top band and
         * the map: the band is the toolbar's line now (#199), which covered them at y 15 */
        drawSelectedCell(ctx) {
            if (ogario.play && ogario.playerSplitCells > 1 && (defaultmapsettings.splitRange || defaultmapsettings.oppColors || defaultmapsettings.oppRings || defaultmapsettings.showStatsSTE)) {
                var dotY = Settings.lmMiniMapTop() + 4.75;
                ctx.fillStyle = '#FFFFFF';
                ctx.globalAlpha = this.selectBiggestCell ? 0.6 : 0.3;
                ctx.beginPath();
                ctx.arc(48, dotY, 4.5, 0, this.pi2, false);
                ctx.closePath();
                ctx.fill();
                ctx.globalAlpha = this.selectBiggestCell ? 0.3 : 0.6;
                ctx.beginPath();
                ctx.arc(59, dotY, 3, 0, this.pi2, false);
                ctx.closePath();
                ctx.fill();
            }
        },
        dTok(ctx, _size) {
            ctx.font = defaultSettings.miniMapFontWeight + ' ' + (Settings.lmMiniMapTop() - 6) + 'px ' + defaultSettings.miniMapFontFamily;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            //ctx.fillText(minimapText, size, 7);
        },
    });
    window._lmCore_app_minimap = true;
})();
