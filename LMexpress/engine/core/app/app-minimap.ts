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
            var n = (defaultSettings.miniMapWidth - 18) / LM.mapSize;
            /* in the minimap's CSS px (drawMiniMap's units), not its backing store's (at the pixel ratio) */
            var px = (e.clientX - rect.left) * defaultSettings.miniMapWidth / rect.width;
            var py = (e.clientY - rect.top) * (defaultSettings.miniMapWidth + defaultSettings.miniMapTop) / rect.height;
            var wx = (px - 9.5) / n - ogario.mapOffsetX;
            var wy = (py - defaultSettings.miniMapTop - 9.5) / n - ogario.mapOffsetY;
            if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(LM.viewX) || !Number.isFinite(LM.viewY)) return;
            LM._worldSpecPanX = wx - LM.viewX;
            LM._worldSpecPanY = wy - LM.viewY;
            /* the same circular clamp as the World Spectate camera */
            var mnX = Number(LM.mapMinX), mxX = Number(LM.mapMaxX), mnY = Number(LM.mapMinY), mxY = Number(LM.mapMaxY);
            if (Number.isFinite(mnX) && Number.isFinite(mxX) && mxX > mnX && Number.isFinite(mnY) && Number.isFinite(mxY) && mxY > mnY) {
                var cx = (mnX + mxX) / 2, cy = (mnY + mxY) / 2, rad = Math.min(mxX - mnX, mxY - mnY) / 2;
                var dx = wx - cx, dy = wy - cy, dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > rad && dist > 0) {
                    LM._worldSpecPanX = cx + dx * rad / dist - LM.viewX;
                    LM._worldSpecPanY = cy + dy * rad / dist - LM.viewY;
                }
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
                    _lmMmHud.style.setProperty('border-radius', _isCircle ? '50%' : '0', _isCircle ? 'important' : '');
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
                const t = defaultSettings.miniMapWidth;
                const e = defaultSettings.miniMapTop;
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
                this.miniMapCtx.font = defaultSettings.miniMapFontWeight + ' ' + (e - 6) + 'px ' + defaultSettings.miniMapFontFamily;
                this.miniMapCtx.fillStyle = defaultSettings.miniMapMyCellColor;
                this.miniMapCtx.globalAlpha = 1;
                this.miniMapCtx.fillStyle = defaultSettings.miniMapSectorColor;
                this.miniMapCtx.fillText(this.currentSector, defaultSettings.miniMapWidth - 32, e);
                var _lmSx = defaultSettings.sectorsX, _lmSy = defaultSettings.sectorsY;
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
                    if (window.LM && window.LM.safeAreaRing && window.LM.safeAreaRing.radius > 0) {
                        var sr = window.LM.safeAreaRing;
                        var srx = Math.round((sr.x + r) * n);
                        var sry = Math.round((sr.y + l) * n);
                        var srr = Math.round(sr.radius * n);
                        this.miniMapCtx.save();
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.arc(srx, sry, srr, 0, this.pi2, false);
                        this.miniMapCtx.strokeStyle = '#ff2244';
                        this.miniMapCtx.lineWidth = 2;
                        this.miniMapCtx.fillStyle = 'rgba(255, 34, 68, 0.15)';
                        this.miniMapCtx.fill();
                        this.miniMapCtx.stroke();
                        this.miniMapCtx.restore();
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
                        var mapRangeX = legendmod.mapMaxX - legendmod.mapMinX;
                        var mapRangeY = legendmod.mapMaxY - legendmod.mapMinY;
                        var miniax = (mapRangeX && legendmod.viewScale) ? legendmod.canvasWidth / mapRangeX / legendmod.viewScale : 0; //CORRECT — guarded
                        var miniay = (mapRangeY && legendmod.viewScale) ? legendmod.canvasHeight / mapRangeY / legendmod.viewScale : 0; //CORRECT — guarded
                        /* o: the sectors canvas's width in CSS px (its backing store is at the pixel ratio) */
                        var minidaxx = o * miniax;
                        var minidayy = o * miniay;

                        var fixminidaxx = u - (minidaxx / 2);
                        var fixminidayy = d - (minidayy / 2);

                        this.miniMapCtx.rect(fixminidaxx, fixminidayy, minidaxx, minidayy);
                        this.miniMapCtx.stroke();

                    }
                    //
                    if (LM.arrowFB && LM.arrowFB[0]) {
                        /* Per frame: a sticky flag hid the friend for the rest of the session
                         * once the nick had been in the teamboard. */
                        var fbIncluded = false;
                        if (application.top5) {
                            for (var temp = 0; temp < application.top5.length; temp++) {
                                if (application.top5[temp] && application.top5[temp].nick === LM.arrowFB[0].nick) {
                                    fbIncluded = true;
                                    break;
                                }
                            }
                        }
                        LM.arrowFB[0].isIncluded = fbIncluded;

                        /* AP-17: an arrow of an older connection (opcode 160 stores its _connectSeq) is not drawn */
                        if (LM.arrowFB[0].visible && LM.arrowFB[0].seq === (LM._connectSeq || 0) && !fbIncluded) { //Yahnych
                            /* opcode 160 already stores the position in the local (mirrored) frame,
                             * so draw it as is (translating again mirrored it back). */
                            var fbX = Number(LM.arrowFB[0].x);
                            var fbY = Number(LM.arrowFB[0].y);
                            this.miniMapCtx.save();
                            try {
                                this.miniMapCtx.beginPath();
                                this.miniMapCtx.arc((fbX + r) * n, (fbY + l) * n, defaultSettings.miniMapMyCellSize, 0, this.pi2, false);
                                this.miniMapCtx.closePath();
                                this.miniMapCtx.lineWidth = defaultSettings.miniMapMyCellStrokeSize;
                                this.miniMapCtx.strokeStyle = 'white';
                                this.miniMapCtx.stroke();
                                this.miniMapCtx.fillStyle = 'blue';
                                this.miniMapCtx.fill();
                                this.miniMapCtx.font = `${defaultSettings.miniMapNickFontWeight} ${defaultSettings.miniMapNickSize}px ${defaultSettings.miniMapNickFontFamily}`;
                                this.miniMapCtx.textAlign = 'center';
                                this.miniMapCtx.textBaseline = "bottom";
                                if (defaultSettings.miniMapNickStrokeSize > 0) {
                                    this.miniMapCtx.lineWidth = defaultSettings.miniMapNickStrokeSize;
                                    this.miniMapCtx.strokeStyle = defaultSettings.miniMapNickStrokeColor;
                                    this.miniMapCtx.strokeText('🔹' + LM.arrowFB[0].nick + '🔹', (fbX + r) * n, (fbY + l) * n - (defaultSettings.miniMapTeammatesSize * 2 + 2.5));
                                }
                                this.miniMapCtx.fillStyle = defaultSettings.miniMapNickColor;
                                this.miniMapCtx.fillText('🔹' + LM.arrowFB[0].nick + '🔹', (fbX + r) * n, (fbY + l) * n - (defaultSettings.miniMapTeammatesSize * 2 + 2.5));
                            } catch (eArrowFB) { } finally {
                                this.miniMapCtx.restore();
                            }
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
                            var _lmTrNow = Date.now(), _lmTrTick = _lmTrNow - (this._lmTrailT || 0) >= LM_MINIMAP_TRAIL_MS;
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
                            /* Expanding Land: Legend Mod teammates send getPlayerX() (playerX + mapOffsetX),
                             * which is already in the own dot's frame, so they need no margin (adding
                             * mapOffsetX again put them a whole half-map down-right). A teammate that ever
                             * reports a negative coordinate sends raw centred coordinates (another client):
                             * keep adding mapOffsetX for that one. Other servers unchanged. */
                            var _tmMargin = LM.mapOffset;
                            if (LM.isLegendWorld) {
                                var _tm = _lmTeam[c];
                                if (_tm.x < 0 || _tm.y < 0) _tm._elRawCoords = true;
                                _tmMargin = _tm._elRawCoords ? ogario.mapOffsetX : 0;
                            }
                            /* a null colour (none received yet) leaves fillStyle as it was */
                            _lmTeam[c].drawPosition(this.miniMapCtx, _tmMargin, n, this.privateMiniMap, this.targetID, /** @type {string} */ ((_lmTeam[c].color) as string));
                        }
                    }
                    if (LM._lmPings && LM._lmPings.length) this.drawLmPingsMiniMap(this.miniMapCtx, r, l, n);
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
        drawSelectedCell(ctx) {
            if (ogario.play && ogario.playerSplitCells > 1 && (defaultmapsettings.splitRange || defaultmapsettings.oppColors || defaultmapsettings.oppRings || defaultmapsettings.showStatsSTE)) {
                ctx.fillStyle = '#FFFFFF';
                ctx.globalAlpha = this.selectBiggestCell ? 0.6 : 0.3;
                ctx.beginPath();
                ctx.arc(48, 15, 6, 0, this.pi2, false);
                ctx.closePath();
                ctx.fill();
                ctx.globalAlpha = this.selectBiggestCell ? 0.3 : 0.6;
                ctx.beginPath();
                ctx.arc(60, 15, 4, 0, this.pi2, false);
                ctx.closePath();
                ctx.fill();
            }
        },
        dTok(ctx, _size) {
            ctx.font = defaultSettings.miniMapFontWeight + ' ' + (defaultSettings.miniMapTop - 6) + 'px ' + defaultSettings.miniMapFontFamily;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            //ctx.fillText(minimapText, size, 7);
        },
    });
    window._lmCore_app_minimap = true;
})();
