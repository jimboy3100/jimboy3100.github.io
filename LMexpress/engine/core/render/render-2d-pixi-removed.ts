// @ts-check
/* render-2d-pixi-removed.js: the removed-cell planner of the PixiJS backend (_lmPixiRemovedCtx), its
 * shadow spec, cost and paint radius bound, the body and opponent paint colours and the replay
 * filter.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        /* PX-15B F3: geometry/feature admission first, resource reservation second.
         * All visible members must be supported. No native ink is emitted during preflight.
         * The painter consumes exactly the prepared skin lookup and reserved sprite. */
        _lmPixiRemovedCtx(list: ArrayLike<LmCell | null | undefined> | null | undefined): LmPixiCtx2D | null {
            var ms = defaultmapsettings, ds = defaultSettings, lm = window.legendmod;
            if (!list || !list.length || !lm) return null;
            /* O3 (PX-15B): replays and Expanding Land as elsewhere. Expanding Land's jelly deformation
             * translates the context around Cell.draw: every removed draw places its ink through the
             * transform (_lmRemovedK). A replay colour filter (Cell.paint sets _lmReplayFilterCss on
             * the context) is drawn per draw as Canvas2D draws it (_lmRemovedTintRgba, the pictures
             * through _lmPixiRemovedMatrix), except on the label atlas (a virus mass, the Dying Light
             * virus picture), which has no filter of its own: those lists keep Canvas2D. */
            var tintCss = lm._isReplay && typeof this._lmReplayFilterCss === 'function' ? this._lmReplayFilterCss() : '';
            var tintM = tintCss && typeof this._lmPixiReplayMatrix === 'function' ? this._lmPixiReplayMatrix() : null;
            if (tintCss && !tintM) return null;
            var c = this._lmPixiIdentityCtx(3);
            if (!c) return null;
            var P = this._lmPixi;
            if (!P) return null;
            var cw = this.canvasWidth, pw = P.canvas && P.canvas.width || cw;
            var px = this.scale * pw / cw;
            if (!(px > 0 && Number.isFinite(px)) || c.shadowBlur || c.shadowOffsetX || c.shadowOffsetY) return null;
            var skins = typeof lmSkinsShown === 'function' && lmSkinsShown();
            if (c._lmRemovedDone) c._lmRemovedDone();
            var req = c._removedRequests || (c._removedRequests = []);
            var n = 0, shadow: LmRemovedShadowSpec | null = null, needShadow = false, marker: HTMLImageElement | null = null, polygonPixels = 0, virusLabels = 0;
            var specialBudget: LmFxEffectBudget | null = null, shadowPixels = 0, polySlots = 0, polyPixels = 0;
            var virusCount = 0, virusPixels = 0;
            /* O3: the Dying Light virus picture (lmDlVirusDraw: clipped to the virus circle) */
            var dlVirus: (LmSkinPic & LmMarkSource) | null = null, dlVirusN = 0;
            function request(slot: number): LmRemovedRequest {
                var r = req[slot] || (req[slot] = {
                    index: 0, virus: false, polyFill: false, polyStroke: false, glow: null,
                    physical: 0, color: "", skin: false, special: false, pictureGlow: null, radius: 0, mark: false,
                    polygonFillShadow: null, polygonStrokeShadow: null, volumetric: false
                });
                r.polygonFillShadow = null;
                r.polygonStrokeShadow = null;
                r.volumetric = false;
                return r;
            }
            /* the cells of no part on the screen are not drawn (_lmFrameRemoved asks the same
             * _lmRemovedOffScreen): no request, reservation or budget for them */
            var cullSt = typeof this._lmCellCullFrame === 'function' ? this._lmCellCullFrame() : null;
            /* No images or colour rasters allocated in this loop. */
            for (var i = 0; i < list.length; i++) {
                var a = list[i];
                if (!a || a.invisible === true) continue;
                if (cullSt && cullSt.on) {
                    var off = false;
                    try { off = this._lmRemovedOffScreen(a, cullSt); } catch (eOff) { off = false; }
                    if (off) continue;
                }
                if (!a.removed || a._lmOwnProxy ||
                    (a._eatPulseTime && !Number.isFinite(a._eatPulseTime)) || !Number.isFinite(a.size) || a.size < 0 ||
                    !Number.isFinite(a.x) || !Number.isFinite(a.y) ||
                    (a.targetX != null && !Number.isFinite(a.targetX)) || (a.targetY != null && !Number.isFinite(a.targetY)) ||
                    (a.startX != null && !Number.isFinite(a.startX)) || (a.startY != null && !Number.isFinite(a.startY))) return null;
                var maxR = a.size, minR = a.size;
                if (a.startSize != null) {
                    if (!Number.isFinite(a.startSize) || a.startSize < 0) return null;
                    maxR = Math.max(maxR, a.startSize); minR = Math.min(minR, a.startSize);
                }
                if (a.targetSize != null) {
                    if (!Number.isFinite(a.targetSize) || a.targetSize < 0) return null;
                    maxR = Math.max(maxR, a.targetSize); minR = Math.min(minR, a.targetSize);
                }
                /* Virus admission is separate from ordinary bodies: Cell.paint does
                 * not draw skins or teammate badges on its virus return path. */
                if (a.isVirus) {
                    if (a.isFood || a.isEjected || a.isPlayerCell || a.isPlayerCellMulti) return null;
                    var width = +ds.virusStrokeSize;
                    /* Dynamic colours are resolved by the original painter at the moved
                     * radius, against the currently controlled player. Validate the
                     * theme alternatives, not a second player/mass lookup. */
                    var dynamic = !!ms.virColors && (lm.play || lm._lmUnitPlaying);
                    var va = window.application;
                    if (dynamic && (!va || typeof va.setVirusColor !== 'function' ||
                        typeof va.setVirusStrokeColor !== 'function')) return null;
                    var fill = this._lmPixiRgba(dynamic ? ds.virusColor : a.virusColor || ds.virusColor || '#33ff33');
                    var stroke = this._lmPixiRgba(dynamic ? ds.virusStrokeColor : a.virusStroke || ds.virusStrokeColor || '#2ca52c');
                    var jellyVirus = !!(ms.jellyPhisycs || ms.cellPhysicsMode === 'liquid');
                    var outer = (maxR + 3 + width * 0.5) * px;
                    if (!fill || !stroke || !(width > 0 && width <= 40) ||
                        !Number.isFinite(outer) || outer > 512 || width * px < 1) return null;
                    /* O3: an opponent-colour virus: its band (a disc of radius + 10 behind the body,
                     * _lmRemovedBand, with the cell shadow) */
                    var vBand = ms.oppColors ? this._lmPaintOppColor(a) : null;
                    if (vBand) {
                        var bandOuter = (maxR + 10) * px;
                        if (!this._lmPixiRgba(vBand) || !Number.isFinite(bandOuter) || bandOuter > 512) return null;
                        if (ms.showCellShadows) {
                            if (!shadow) shadow = this._lmPixiRemovedShadowSpec(px);
                            if (!shadow) return null;
                            shadowPixels += this._lmRemovedShadowCost(shadow, (minR + 10) * px, bandOuter, 1);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                            needShadow = true;
                        }
                    }
                    /* O3: the Dying Light picture is clipped to the body path: a circle without jelly
                     * (spikes are the stroke), else the jelly perimeter or the static 120-point body (a
                     * polygon clip, _lmPixiPolyImg); no picture yet: none drawn, as Canvas2D */
                    if (typeof _lmDlVirus !== 'undefined' && _lmDlVirus) {
                        if (!dlVirusN++) {
                            var dlApp = window.application;
                            var dlNode: (LmSkinPic & LmMarkSource) | null | undefined = dlApp && dlApp.customSkinsCache ? dlApp.getCachedSkin(dlApp.customSkinsCache, _lmDlVirus) : null;
                            if (dlNode) {
                                var dlW = dlNode.naturalWidth || dlNode.width || 0, dlH = dlNode.naturalHeight || dlNode.height || 0;
                                if (tintCss || dlNode._failed || dlNode.readyState !== undefined || !(dlW > 0 && dlH > 0) ||
                                    !this._lmMkClean(dlNode)) return null;
                                dlVirus = dlNode;
                            }
                        }
                    }
                    if (ms.showCellShadows) {
                        if (!shadow) shadow = this._lmPixiRemovedShadowSpec(px);
                        if (!shadow) return null;
                    }
                    /* Mass is still produced by Cell.setDrawing/Scale/setMass/drawMass
                     * at its original point in paint. A local existing label canvas
                     * may use the established native mark atlas. New label canvases,
                     * huge fonts and shadowed labels keep their existing route. */
                    if (ms.showMass && maxR > 40) {
                        var og = window.ogario || (typeof ogario !== 'undefined' ? ogario : null);
                        var mc = a.massCanvas, labelScale = og && og.viewScale;
                        var fontPx = a.virMassSize * Number(labelScale) * ds.virMassScale * (window.LM_DPR || 1);
                        if (tintCss || ms.virusGlow || ms.showCellShadows || maxR > 256 ||
                            !mc || !mc.txtCanvas || !(mc.txtCanvas.width > 0 && mc.txtCanvas.height > 0) ||
                            typeof a.drawMass !== 'function' ||
                            !(fontPx > 0 && fontPx <= 256) || mc.txtCanvas.width > 1024 || mc.txtCanvas.height > 1024 ||
                            !this._lmMkClean(mc.txtCanvas) ||
                            ++virusLabels > 32) return null;
                    }
                    if (ms.virusSpikes && (typeof a.lmVirusSpikePath !== 'function' ||
                        !(ds.virusSpikesRatio >= 0.03 && ds.virusSpikesRatio <= 0.8) ||
                        !(ds.virusSpikesSize >= 1 && ds.virusSpikesSize <= 60))) return null;
                    var glow: LmRemovedShadowSpec | null = null;
                    var gb = 0;
                    if (ms.virusGlow) {
                        gb = +ds.virusGlowSize;
                        var gc = this._lmPixiRgba(ds.virusGlowColor);
                        if (!gc || !(gb >= 0 && gb <= 40) || outer > 512) return null;
                        glow = { color: gc, blur: gb, ox: ms.showCellShadows && shadow ? shadow.ox : 0, oy: ms.showCellShadows && shadow ? shadow.oy : 0, px: px };
                    }
                    var canVolumetric = false;
                    if (ms.graphics3d && !jellyVirus && !!ms.virusSpikes && !tintCss &&
                        !(typeof _lmDlVirus !== 'undefined' && _lmDlVirus) &&
                        typeof this._lmPixiRemovedVirusCan === 'function') {
                        var vGlowPad = ms.virusGlow
                            ? gb * px + (ms.showCellShadows && shadow ? Math.hypot(shadow.ox, shadow.oy) : 0)
                            : (ms.showCellShadows && shadow ? 1.5 * shadow.blur + Math.hypot(shadow.ox, shadow.oy) : 0);
                        var vSpan = Math.ceil(2 * (outer + vGlowPad) + 4);
                        // Conservative two-pass submitted fragment-area budget (fillMesh + strokeMesh).
                        var vCost = vSpan * vSpan * 2;
                        if (this._lmPixiRemovedVirusCan(P as LmPixiCellState, virusCount, virusPixels, vCost)) {
                            canVolumetric = true;
                            virusCount++;
                            virusPixels += vCost;
                        }
                    }
                    var poly = jellyVirus || (!!ms.virusSpikes && !canVolumetric);
                    if (poly && maxR > 256) return null;
                    /* Very small or inverted star paths may self-intersect. Do not send
                     * them through a polygon tessellator whose fill rule may differ. */
                    if (poly && Math.min(a.size, a.startSize == null ? a.size : a.startSize,
                        a.targetSize == null ? a.size : a.targetSize) < Math.max(12, ms.virusSpikes ? ds.virusSpikesSize + 4 : 12)) return null;
                    if (ms.showCellShadows) {
                        if (!poly && !canVolumetric) {
                            shadowPixels += this._lmRemovedShadowCost(shadow!, minR * px, outer, ms.virusGlow ? 1 : 2);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                            needShadow = true;
                        } else if (!jellyVirus) {
                            /* Circular fill retains independent analytic shadow policy even when spikes use polygon stroke shadow. */
                            shadowPixels += this._lmRemovedShadowCost(shadow!, minR * px, maxR * px, 1);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                            needShadow = true;
                        }
                    }
                    if (poly) {
                        /* The stroke filter may need a miter-limit margin. Bound total
                         * physical pixels of all additional polygon intermediates. */
                        var span = 2 * (maxR + 3 + width * 5) * px + 4 * pw / cw;
                        polygonPixels += Math.min(pw, span) * Math.min(P.canvas.height || cw, span);
                        if (!Number.isFinite(polygonPixels) || polygonPixels > 4 * 1024 * 1024) return null;
                    }
                    if (ms.virusGlow && !poly && !canVolumetric) {
                        shadowPixels += this._lmRemovedShadowCost(glow!, minR * px, outer, 1);
                        if (shadowPixels > 4 * 1024 * 1024) return null;
                    }
                    var polyPair: LmPolygonShadowPairPlan | null = null;
                    if (poly) {
                        var ch = this.canvasHeight || cw;
                        var ph = P.canvas && P.canvas.height || ch;
                        var bodySpec = ms.showCellShadows ? shadow : null;
                        var strokeSpec = ms.virusGlow ? glow : bodySpec;
                        polyPair = this._lmPixiRemovedVirusShadowPair(bodySpec, strokeSpec, jellyVirus, !!ms.virusSpikes,
                            minR, maxR, width, px, pw / cw, ph / ch, 10, polySlots, polyPixels, polygonPixels + shadowPixels);
                        if (!polyPair) return null;
                        polySlots += polyPair.count;
                        polyPixels += polyPair.pixels;
                        shadowPixels += polyPair.pixels;
                    }
                    if (n >= 64) return null;
                    var v = request(n);
                    v.index = i; v.virus = true; v.polyFill = jellyVirus; v.polyStroke = poly;
                    v.glow = glow;
                    v.polygonFillShadow = polyPair ? polyPair.fill : null;
                    v.polygonStrokeShadow = polyPair ? polyPair.stroke : null;
                    v.volumetric = canVolumetric;
                    n++;
                    continue;
                }
                var tiny = maxR <= 38 && !a.targetNick && a.nick === '' && !a.isPlayerCell;
                /* The own-player glow is applied after the body. Preserve the authoritative
                 * ownership check (removed unit copies are not live owners). */
                var mbGlow: number[] | null = null;
                if (!tiny && ms.multiBoxShadow) {
                    if (typeof lmMbShadowColor !== 'function') return null;
                    var glowColor = lmMbShadowColor(a);
                    if (glowColor) {
                        mbGlow = this._lmPixiRgba(glowColor);
                        if (!mbGlow) return null;
                        if (!mbGlow[3]) mbGlow = null;
                    }
                }
                var mark = false;
                if (!tiny && ms.teammatesInd && !a.isPlayerCell && a.targetNick && window.teammatenicks &&
                    (window._lmTeammateNickSet ? window._lmTeammateNickSet.has(a.targetNick) :
                        window.teammatenicks.includes(a.targetNick))) {
                    if (typeof this._lmTeammatesIndImage !== 'function') return null;
                    marker = this._lmTeammatesIndImage();
                    /* No indicator yet: the existing painter does nothing. An incomplete
                     * selected image must keep its normal fallback until it is ready. */
                    if (!marker && this.indicator &&
                        (ds.indicators === 'normal' || ds.indicators === 'heart' || ds.indicators === 'smile')) return null;
                    mark = !!marker;
                }
                var band = this._lmPaintOppColor(a);
                if (band && !this._lmPixiRgba(band)) return null;
                var foodExtra = a.isFood ? ds.foodSize : 0;
                if (!Number.isFinite(foodExtra) || foodExtra < 0) return null;
                var paintRadius = this._lmRemovedPaintRadiusBound(a, maxR, foodExtra);
                var physical = paintRadius * px;
                var outerPhysical = physical + ((ms.cellContours || band) ? 10 * px : 0);
                if (!Number.isFinite(outerPhysical) || outerPhysical > 8192) return null;
                /* At a subpixel stroke width or a very small radius the analytical
                 * annulus is not the same raster as Canvas2D. Keep the legacy route. */
                if (ms.cellContours && (20 * px < 1 || outerPhysical > 512)) return null;
                var withShadow = !!ms.showCellShadows && !a.isFood && !a.isEjected;
                if (withShadow) {
                    if (!shadow) {
                        shadow = this._lmPixiRemovedShadowSpec(px);
                        if (!shadow) return null;
                    }
                    shadowPixels += this._lmRemovedShadowCost(shadow, minR * px, outerPhysical, band ? 2 : 1);
                    if (shadowPixels > 4 * 1024 * 1024) return null;
                    needShadow = true;
                }
                var ov = typeof lmBodyColorOverride === 'function' ? lmBodyColorOverride(a) : '';
                var col = ov || this._lmPaintBodyColor(a);
                if (typeof lmCellBodyTint === 'function') col = lmCellBodyTint(a, col);
                var rgba = typeof col === 'string' && this._lmPixiRgba(col);
                if (!rgba || !(rgba[3] > 0) || (!ov && typeof lmColorInt === 'function' && lmColorInt(col) < 0)) return null;
                var wantsSkin = skins && !tiny && !a.isEjected;
                var special = skins && !tiny && ms.customSkins && typeof SpecialEffectPlayers !== 'undefined' &&
                    typeof SpecialEffectPlayers[a.targetNick] === 'string' && !!SpecialEffectPlayers[a.targetNick];
                if (special && (typeof a.drawSpecialSkin !== 'function' || physical > 512)) return null;
                if (wantsSkin && (lm.gameMode === ':teams' || typeof a.lmPaintNormalSkinKey !== 'function')) return null;
                /* #142: the body itself is the analytical disc at every admitted radius (up to
                 * 8192 physical pixels, above): one instance, its edge one physical pixel wide as
                 * the live cell body's, no Canvas2D disc bitmap, texture or request for it. Only
                 * the pictures drawn over it are prepared here. */
                if (wantsSkin || special || mark) {
                    /* Bound additional sprite/texture preparation per frame. A dense mass-eat
                     * frame remains on the existing path rather than allocating unbounded resources. */
                    if (n >= 64) return null;
                    var r = request(n);
                    r.index = i; r.virus = false; r.physical = physical; r.color = ov ? col : col.trim(); r.skin = wantsSkin; r.special = special; r.pictureGlow = mbGlow; r.radius = paintRadius; r.mark = mark; n++;
                }
            }
            var tint: LmRemovedTint | null = tintCss && tintM ? { css: tintCss, m: tintM, filters: null } : null;
            if (!n) {
                c._removedShadow = needShadow ? shadow : null;
                c._removedTint = tint;
                if (typeof this._lmPixiPublishRemovedEffectBudget === 'function') {
                    this._lmPixiPublishRemovedEffectBudget(specialBudget, polygonPixels, polySlots, polyPixels);
                }
                return c;
            }
            var Ly = c.L, app = window.application;
            var spherePixels = 0, sphereBefore = P.removedSphere?.used || 0;
            var virusBefore = (P as LmPixiState).removedVirus?.used || 0;
            if (!Ly || typeof this._lmPixiFxSprite !== 'function') return null;
            /* the disc of the Dying Light picture the clipped drawImage takes (_lmPixiDiscImg, cached) */
            if (dlVirus && !this._lmPixiDiscImg(dlVirus)) return null;
            if (virusLabels) {
                try { if (!this._lmPixiTextBeginOnce || !this._lmPixiTextBeginOnce()) return null; }
                catch (labelErr) { return null; }
            }
            var looks = c._removedLooks || (c._removedLooks = new Map<LmCell, LmRemovedLook>()), before = Ly.spriteN, beforeGraphic = Ly.virusGraphicN || 0, beforePoly = this._lmPixiPolygonShadowMark(P), ok = false;
            try {
                /* O3: the pictures under the replay colour filter: one clamped colour matrix filter */
                if (tint && !(tint.filters = this._lmPixiRemovedMatrix(true, 'replay ' + tintCss, tintM!))) return null;
                for (var j = 0; j < n; j++) {
                    var q = req[j], cell = list[q.index];
                    if (!cell) return null;
                    var look: LmRemovedLook = { key: null, node: null, fallback: false, skinSprite: null, skinPrepared: q.skin, badge: null, badgeSprite: null, mark: null, markSprite: null };
                    if (q.virus) {
                        look.virus = true; look.skinPrepared = false; look.glow = q.glow;
                        if (q.volumetric) {
                            look.virusVolumetric = this._lmPixiRemovedVirusReserve(P as LmPixiCellState);
                            if (!look.virusVolumetric) return null;
                        }
                        if (q.polyFill) {
                            look.virusFill = this._lmPixiRemovedGraphic(Ly);
                            if (!look.virusFill) return null;
                            if (q.polygonFillShadow) {
                                look.polygonFillShadow = this._lmPixiPolygonShadowReserve(Ly, q.polygonFillShadow);
                                if (!look.polygonFillShadow) return null;
                            }
                        }
                        if (q.polyStroke) {
                            look.virusStroke = this._lmPixiRemovedGraphic(Ly, true);
                            if (!look.virusStroke) return null;
                            if (q.polygonStrokeShadow) {
                                look.polygonShadow = this._lmPixiPolygonShadowReserve(Ly, q.polygonStrokeShadow);
                                if (!look.polygonShadow) return null;
                            }
                        }
                        looks.set(cell, look);
                        continue;
                    }
                    var pictureGlow = q.pictureGlow;
                    if (pictureGlow && !specialBudget) specialBudget = { n: 0, pixels: polygonPixels };
                    if (q.skin) {
                        if (!app || typeof lmWorldSkinKey !== 'function') return null;
                        var normal = cell.lmPaintNormalSkinKey();
                        look.key = lmWorldSkinKey(cell, normal);
                        look.fallback = look.key !== normal;
                        look.node = look.key ? app.getCachedSkin(app.customSkinsCache, look.key) : null;
                        if (!look.node && look.key && ms.videoSkins && /\.(mp4|webm|ogv)(?:[?#]|$)/i.test(look.key)) {
                            var video: LmFxVideo | undefined = window.videoSkinPlayer && window.videoSkinPlayer[look.key];
                            if (!video) return null;
                            var frame = this._lmPixiRemovedVideoFrame(look.key, video);
                            if (!frame || q.physical > 512 || video.videoWidth > 1024 || video.videoHeight > 1024) return null;
                            look.video = video;
                            look.videoSprite = this._lmPixiRemovedReserve(Ly, video, frame);
                            if (!look.videoSprite) return null;
                            look.videoMask = this._lmPixiRemovedGraphic(Ly, false);
                            if (!look.videoMask) return null;
                            if (pictureGlow) {
                                var aspect = video.videoWidth / video.videoHeight;
                                var sx = ms.videoDestorted ? Math.max(1, aspect) : 1;
                                var sy = ms.videoDestorted ? Math.max(1, 1 / aspect) : 1;
                                if (!specialBudget) return null;
                                look.videoGlow = this._lmPixiRemovedGlowReserve(Ly, video, q.radius * 2 * sx, q.radius * 2 * sy,
                                    pictureGlow, specialBudget, px, frame);
                                if (!look.videoGlow) return null;
                            }
                        }
                        if (look.node) {
                            /* Cached circular images keep their existing sprite. Raw sources
                             * use a reserved stencil mask; live video has its own lifecycle. */
                            var img: LmSkinPic & LmMarkSource = look.node, iw = img.naturalWidth || img.width || 0,
                                ih = img.naturalHeight || img.height || 0;
                            if (img._failed || img.readyState !== undefined ||
                                !(iw > 0 && ih > 0 && iw <= 1024 && ih <= 1024) ||
                                (img._lmCircle && (!(img.width > 0) || img.width !== img.height)) ||
                                !this._lmMkClean(img)) return null;
                            if (!img._lmCircle && q.physical > 512) return null;
                            var revision = img._lmCircle ? undefined : this._lmPixiRemovedRawRevision(img);
                            look.skinSprite = this._lmPixiRemovedReserve(Ly, img, revision);
                            if (!look.skinSprite) return null;
                            if (pictureGlow) {
                                if (!specialBudget) return null;
                                look.skinGlow = this._lmPixiRemovedGlowReserve(Ly, img, q.radius * 2, q.radius * 2, pictureGlow, specialBudget, px, revision);
                                if (!look.skinGlow) return null;
                            }
                            if (!img._lmCircle) {
                                look.skinMask = this._lmPixiRemovedGraphic(Ly, false);
                                if (!look.skinMask) return null;
                            }
                            /* Same badge lookup as Cell.paint, which runs only with a
                             * visible skin. Retain the result even when a load is pending. */
                            if (ms.FBTracking) {
                                if (typeof cell.lmFbBadge !== 'function') return null;
                                look.badge = cell.lmFbBadge();
                                if (look.badge) {
                                    if (!this._lmMkClean(look.badge)) return null;
                                    look.badgeSprite = this._lmPixiRemovedReserve(Ly, look.badge);
                                    if (!look.badgeSprite) return null;
                                    if (pictureGlow) {
                                        if (!specialBudget) return null;
                                        look.badgeGlow = this._lmPixiRemovedGlowReserve(Ly, look.badge, q.radius, q.radius, pictureGlow, specialBudget, px);
                                        if (!look.badgeGlow) return null;
                                    }
                                }
                            }
                        }
                    }
                    if (q.special) {
                        if (!specialBudget) specialBudget = { n: 0, pixels: polygonPixels };
                        look.special = this._lmPixiRemovedSpecial(Ly, cell, q.radius, px, specialBudget, pictureGlow, tint);
                        if (!look.special) return null;
                    }
                    if (q.mark) {
                        look.mark = marker;
                        if (!marker || !this._lmMkClean(marker)) return null;
                        look.markSprite = this._lmPixiRemovedReserve(Ly, marker);
                        if (!look.markSprite) return null;
                        if (pictureGlow) {
                            if (!specialBudget) return null;
                            look.markGlow = this._lmPixiRemovedGlowReserve(Ly, marker, marker.naturalWidth || marker.width,
                                marker.naturalHeight || marker.height, pictureGlow, specialBudget, px);
                            if (!look.markGlow) return null;
                        }
                    }
                    /* O3: each picture under the replay filter is one filter pass over its area
                     * (the effect pictures are counted by _lmPixiRemovedSpecial; the body disc takes
                     * the filtered colour, _lmRemovedTintRgba, and no pass) */
                    if (tint) {
                        if (!specialBudget) specialBudget = { n: 0, pixels: polygonPixels };
                        var d2 = Math.ceil(2 * q.physical) + 2, d1 = Math.ceil(q.physical) + 2;
                        var mk = look.markSprite && marker ? (Math.ceil((marker.naturalWidth || marker.width) * px) + 2) * (Math.ceil((marker.naturalHeight || marker.height) * px) + 2) : 0;
                        specialBudget.pixels += (look.skinSprite || look.videoSprite ? 1 : 0) * d2 * d2 + (look.badgeSprite ? d1 * d1 : 0) + mk;
                        if (!(specialBudget.pixels <= 4 * 1024 * 1024)) return null;
                    }
                    // The shared picture owner already validates, versions and budgets both
                    // raw images and decoded video. Borrow exactly that source. The raw/video
                    // stencil stays reserved for fallback. No new texture or playback operation.
                    // Cover/stretch is applied by the painter in material coordinates.
                    var sphereSp = look.skinSprite || look.videoSprite;
                    // Cell.paint deliberately uses circular geometry for removed ordinary
                    // cells in ALL physics modes. Never read an expired Jelly/Liquid perimeter.
                    if (ms.graphics3d && !tint &&
                        !ms.cellContours && !q.special && !q.pictureGlow && sphereSp &&
                        q.physical <= 512 && spherePixels + 4 * q.physical * q.physical <= 4 * 1024 * 1024 &&
                        typeof this._lm3dRemovedTurn === 'function') {
                        var sphere = this._lmPixiRemovedSphereReserve(P as LmPixiCellState, cell, sphereSp);
                        if (sphere) { look.sphereSkin = sphere; spherePixels += 4 * q.physical * q.physical; }
                    }
                    looks.set(cell, look);
                }
                c._removedShadow = needShadow ? shadow : null;
                c._removedTint = tint;
                if (typeof this._lmPixiPublishRemovedEffectBudget === 'function') {
                    this._lmPixiPublishRemovedEffectBudget(specialBudget, polygonPixels, polySlots, polyPixels);
                }
                ok = true;
                return c;
            } catch (e) {
                return null;
            } finally {
                if (!ok) {
                    looks.clear();
                    // A later cell may veto the entire preflight. Release the optional
                    // reservations too, without destroying the shared picture textures.
                    var owner = P.removedSphere;
                    if (owner && owner.used > sphereBefore) {
                        var X = window.PIXI as LmPixiApi;
                        for (var si = sphereBefore; si < owner.used; si++) {
                            var ss = owner.slots[si];
                            if (!ss || ss.mesh.destroyed) continue;
                            ss.mesh.visible = false;
                            ss.mesh.shader.resources['u_pic'] = X.Texture.EMPTY.source;
                        }
                        owner.used = sphereBefore;
                    }
                    var vOwner = (P as LmPixiState).removedVirus;
                    if (vOwner && vOwner.used > virusBefore) {
                        for (var vi = virusBefore; vi < vOwner.used; vi++) {
                            var vs = vOwner.slots[vi];
                            if (!vs) continue;
                            if (vs.fillMesh && !vs.fillMesh.destroyed) vs.fillMesh.visible = false;
                            if (vs.strokeMesh && !vs.strokeMesh.destroyed) vs.strokeMesh.visible = false;
                        }
                        vOwner.used = virusBefore;
                    }
                    Ly.spriteN = before;
                    Ly.virusGraphicN = beforeGraphic;
                    this._lmPixiPolygonShadowRollback(P, beforePoly);
                    c._removedShadow = null;
                    c._removedTint = null;
                }
            }
        },

        /* Independent optional shader. Live variants and Classic remain available
         * while it links or if this GPU rejects it. No synchronous first-draw link. */
        _lmPixiRemovedSphereReady(P: LmPixiCellState): LmRemovedSphereOwner | null {
            var gen = this._lmGlGen || 0, gl = P.gl, X = window.PIXI as LmPixiApi | undefined;
            if (!defaultmapsettings.graphics3d || !X || !gl || P.lost || P.state !== 'ready' ||
                !P.fxQuad || !P.fxDisc || P.removedSphereBad === gen) return null;
            var S = P.removedSphere;
            if (!S) {
                try {
                    var pair = this._lmGlslRemovedSphere();
                    S = P.removedSphere = {
                        prog: new X.GlProgram({ vertex: pair.vs, fragment: pair.fs, name: 'lm-removed-sphere' }),
                        gen: -1, links: null, fail: false, slots: [], used: 0, polled: -1
                    };
                } catch (e) { P.removedSphereBad = gen; return null; }
            }
            if (S.gen !== gen) {
                if (S.links) { try { this._lmVariantUnlink(S, gl); } catch (eu) { S.links = null; } }
                S.fail = false;
                if (!this._lmVariantLink(gl, S, [S.prog])) {
                    if (!this._lmRawGlLost(gl)) { S.fail = true; P.removedSphereBad = gen; }
                    return null;
                }
            }
            return this._lmPixiPollRemovedShader(P, S, function () { P.removedSphereBad = gen; });
        },
        _lmPixiRemovedSphereReserve(P: LmPixiCellState, cell: LmCell, sp: LmFxSprite): LmRemovedSphereSlot | null {
            var live = P.lm3d, gen = this._lmGlGen || 0;
            if (!live || live.fail || live.links || live.gen !== gen) return null;
            var st = this._lm3dRemovedTurn(cell), S = st && this._lmPixiRemovedSphereReady(P), X = window.PIXI as LmPixiApi;
            var src = sp.texture && sp.texture.source;
            if (!st || !S || !src || src.destroyed || S.used >= 16) return null;
            var slot = S.slots[S.used];
            if (!slot) {
                var geom: LmPixiWorldGeometry | null = null, sh: LmPixiWorldShader | null = null, mesh: LmPixiWorldMesh | null = null;
                try {
                    var u = new X.UniformGroup({
                        u_center: { value: new Float32Array(2), type: 'vec2<f32>' },
                        u_q: { value: new Float32Array(3), type: 'vec3<f32>' },
                        u_uvScale: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
                        u_radius: { value: 1, type: 'f32' },
                        u_alpha: { value: 1, type: 'f32' }
                    });
                    geom = new X.Geometry({ attributes: { a_unitPos: { buffer: P.fxQuad, format: 'float32x2' } }, topology: 'triangle-strip' });
                    sh = new X.Shader({ glProgram: S.prog, resources: { lmDisc: P.fxDisc, lmRemoved: u, u_pic: src } });
                    mesh = new X.Mesh({ geometry: geom, shader: sh });
                    mesh.blendMode = 'normal'; mesh.state = X.State.for2d(); mesh.visible = false;
                    mesh.label = 'lm-removed-sphere';
                    slot = S.slots[S.used] = { mesh: mesh, u: u };
                } catch (e) {
                    try { if (mesh) mesh.destroy(false); } catch (em) { }
                    try { if (sh) sh.destroy(false); } catch (es) { }
                    try { if (geom) geom.destroy(false); } catch (eg) { }
                    return null;
                }
            }
            try {
                slot.mesh.shader.resources['u_pic'] = src;
                var q = slot.u.uniforms.u_q;
                q[0] = st.px; q[1] = st.py; q[2] = st.pz;
                S.used++;
                return slot;
            } catch (e4) { return null; }
        },
        _lmPixiPollRemovedShader<T extends LmGlLinkSet & { polled: number }>(
            P: LmPixiCellState, S: T, onFail: () => void
        ): T | null {
            var gen = this._lmGlGen || 0, gl = P.gl;
            if (!gl || S.fail || S.gen !== gen) return null;
            if (!S.links) return S;
            var f = this._jellyFrameId || 0;
            if (S.polled === f) return null;
            S.polled = f;
            var ready = -1;
            try { ready = this._lmVariantReady(P, S); } catch (e2) { ready = -1; }
            if (ready > 0) return S;
            if (ready < 0) {
                S.fail = true;
                onFail();
                try { this._lmVariantUnlink(S, gl); } catch (e3) { }
            }
            return null;
        },
        _lmPixiRemovedVirusReady(P: LmPixiCellState): LmRemovedVirusOwner | null {
            var gen = this._lmGlGen || 0, gl = P.gl, X = window.PIXI as LmPixiApi | undefined;
            if (!defaultmapsettings.graphics3d || !X || !gl || P.lost || P.state !== 'ready' ||
                !P.fxQuad || !P.fxDisc || P.removedVirusBad === gen) return null;
            var S = P.removedVirus;
            if (!S) {
                var prog: LmPixiWorldProgram | null = null, pass0: LmPixiWorldUniformGroup<{ u_pass: number }> | null = null,
                    pass1: LmPixiWorldUniformGroup<{ u_pass: number }> | null = null;
                try {
                    var pair = this._lmGlslRemovedVirus();
                    prog = new X.GlProgram({ vertex: pair.vs, fragment: pair.fs, name: 'lm-removed-virus' });
                    pass0 = new X.UniformGroup({ u_pass: { value: 0, type: 'f32' } });
                    pass1 = new X.UniformGroup({ u_pass: { value: 1, type: 'f32' } });
                    S = P.removedVirus = {
                        prog: prog, pass0: pass0, pass1: pass1,
                        gen: -1, links: null, fail: false, slots: [], used: 0, polled: -1
                    };
                } catch (e) {
                    try { if (prog) prog.destroy(); } catch (ep) { }
                    try { if (pass0 && pass0.buffer) pass0.buffer.destroy(); } catch (ep0) { }
                    try { if (pass1 && pass1.buffer) pass1.buffer.destroy(); } catch (ep1) { }
                    P.removedVirus = null;
                    P.removedVirusBad = gen;
                    return null;
                }
            }
            if (S.gen !== gen) {
                if (S.links) { try { this._lmVariantUnlink(S, gl); } catch (eu) { S.links = null; } }
                S.fail = false;
                if (!this._lmVariantLink(gl, S, [S.prog])) {
                    if (!this._lmRawGlLost(gl)) { S.fail = true; P.removedVirusBad = gen; }
                    return null;
                }
            }
            return this._lmPixiPollRemovedShader(P, S, function () { P.removedVirusBad = gen; });
        },
        _lmPixiRemovedVirusEligible(P: LmPixiCellState | null | undefined): boolean {
            var ms = defaultmapsettings, gen = this._lmGlGen || 0, live = P && P.lm3d;
            var RV = P && P.removedVirus;
            return !!(ms.graphics3d && ms.virusSpikes && !ms.jellyPhisycs && ms.cellPhysicsMode !== 'liquid' &&
                !(typeof _lmDlVirus !== 'undefined' && _lmDlVirus) &&
                P && P.gl && !P.lost && P.state === 'ready' && !P['linkFail'] &&
                live && !live.fail && !live.links && live.gen === gen && P.lm3dBad !== gen && this._lm3dWhy === '' &&
                RV && !RV.fail && !RV.links && RV.gen === gen && P.removedVirusBad !== gen);
        },
        _lmPixiRemovedVirusCan(P: LmPixiCellState, pendingCount: number, pixels: number, cost: number): boolean {
            this._lmPixiRemovedVirusReady(P);
            if (!this._lmPixiRemovedVirusEligible(P)) return false;
            var S = P.removedVirus;
            if (!S || S.used + pendingCount >= 16) return false;
            return Number.isFinite(cost) && cost > 0 && pixels + cost <= 4 * 1024 * 1024;
        },
        _lmPixiRemovedVirusReserve(P: LmPixiCellState): LmRemovedVirusSlot | null {
            this._lmPixiRemovedVirusReady(P);
            if (!this._lmPixiRemovedVirusEligible(P)) return null;
            var S = P.removedVirus, X = window.PIXI as LmPixiApi;
            if (!S || S.used >= 16) return null;
            function disposeSlotParts(
                fm: LmPixiWorldMesh | null | undefined,
                sm: LmPixiWorldMesh | null | undefined,
                fs: LmPixiWorldShader | null | undefined,
                ss: LmPixiWorldShader | null | undefined,
                gm: LmPixiWorldGeometry | null | undefined,
                ug: LmPixiWorldUniformGroup<LmRemovedVirusUniforms> | null | undefined
            ): void {
                // Capture attached shader/geometry before Mesh.destroy() clears them.
                var fillShader = fs || (fm && fm.shader) || null;
                var strokeShader = ss || (sm && sm.shader) || null;
                var slotGeom = gm || (fm && fm.geometry) || (sm && sm.geometry) || null;
                if (fm && !fm.destroyed) { try { fm.destroy(false); } catch (emf) { } }
                if (sm && sm !== fm && !sm.destroyed) { try { sm.destroy(false); } catch (ems) { } }
                var destroyShader = function (sh: LmPixiWorldShader | null): void {
                    if (!sh) return;
                    var sAny = sh as LmPixiWorldShader & { destroyed?: boolean; _destroyed?: boolean };
                    if (sAny.destroyed || sAny._destroyed) return;
                    try { sh.destroy(false); } catch (esh) { }
                };
                destroyShader(fillShader);
                if (strokeShader !== fillShader) destroyShader(strokeShader);
                if (slotGeom) {
                    var gAny = slotGeom as LmPixiWorldGeometry & { destroyed?: boolean; _destroyed?: boolean; buffers?: unknown[] | null };
                    if (!gAny.destroyed && !gAny._destroyed && (!('buffers' in gAny) || gAny.buffers !== null)) {
                        try { slotGeom.destroy(false); } catch (eg) { }
                    }
                }
                if (ug && ug.buffer && !ug.buffer.destroyed) { try { ug.buffer.destroy(); } catch (eu) { } }
            }
            var slot: LmRemovedVirusSlot | undefined = S.slots[S.used];
            if (slot && (slot.fillMesh.destroyed || slot.strokeMesh.destroyed)) {
                disposeSlotParts(slot.fillMesh, slot.strokeMesh, slot.fillSh, slot.strokeSh, slot.geom, slot.u);
                delete slot.fillSh; delete slot.strokeSh; delete slot.geom;
                S.slots[S.used] = undefined;
                slot = undefined;
            }
            if (!slot) {
                var geom: LmPixiWorldGeometry | null = null;
                var fillSh: LmPixiWorldShader | null = null, strokeSh: LmPixiWorldShader | null = null;
                var fillMesh: LmPixiWorldMesh | null = null, strokeMesh: LmPixiWorldMesh | null = null;
                var u: LmPixiWorldUniformGroup<LmRemovedVirusUniforms> | null = null;
                try {
                    const ug = new X.UniformGroup({
                        u_center: { value: new Float32Array(2), type: 'vec2<f32>' },
                        u_radius: { value: 1, type: 'f32' },
                        u_fill: { value: new Float32Array(4), type: 'vec4<f32>' },
                        u_stroke: { value: new Float32Array(4), type: 'vec4<f32>' },
                        u_glow: { value: new Float32Array(4), type: 'vec4<f32>' },
                        u_virusStrokeWidth: { value: 0, type: 'f32' },
                        u_virusSpikesEnabled: { value: 0, type: 'f32' },
                        u_virusSpikesRatio: { value: 0.46, type: 'f32' },
                        u_virusPhase: { value: 0, type: 'f32' },
                        u_virusSpikesSize: { value: 0, type: 'f32' },
                        u_virusGlowEnabled: { value: 0, type: 'f32' },
                        u_virusGlowSize: { value: 0, type: 'f32' },
                        u_glowShift: { value: new Float32Array(2), type: 'vec2<f32>' }
                    });
                    u = ug;
                    geom = new X.Geometry({ attributes: { a_unitPos: { buffer: P.fxQuad, format: 'float32x2' } }, topology: 'triangle-strip' });
                    fillSh = new X.Shader({ glProgram: S.prog, resources: { lmDisc: P.fxDisc, lmRemovedVirus: ug, lmPass: S.pass0 } });
                    strokeSh = new X.Shader({ glProgram: S.prog, resources: { lmDisc: P.fxDisc, lmRemovedVirus: ug, lmPass: S.pass1 } });
                    fillMesh = new X.Mesh({ geometry: geom, shader: fillSh });
                    fillMesh.blendMode = 'normal-npm'; fillMesh.state = X.State.for2d(); fillMesh.visible = false;
                    fillMesh.label = 'lm-removed-virus-fill';
                    strokeMesh = new X.Mesh({ geometry: geom, shader: strokeSh });
                    strokeMesh.blendMode = 'normal-npm'; strokeMesh.state = X.State.for2d(); strokeMesh.visible = false;
                    strokeMesh.label = 'lm-removed-virus-stroke';
                    slot = S.slots[S.used] = { fillMesh: fillMesh, strokeMesh: strokeMesh, u: ug, geom: geom, fillSh: fillSh, strokeSh: strokeSh };
                } catch (e) {
                    disposeSlotParts(fillMesh, strokeMesh, fillSh, strokeSh, geom, u);
                    return null;
                }
            }
            S.used++;
            return slot;
        },
        /* Read-only resource admission; the actual painter still owns interpolation,
         * pulse expiry, opacity and shadow state. Imported settings may be strings. */
        _lmPixiRemovedShadowSpec(px: number): LmRemovedShadowSpec | null {
            const ds = defaultSettings;
            const raw: unknown = ds.cellShadowBlur;
            const n = raw === '' || raw == null ? NaN : Number(raw);
            const blur = n >= 0 && n < Infinity ? n : 20;
            const ox = Number(ds.cellShadowOffsetX || 0), oy = Number(ds.cellShadowOffsetY || 0);
            const color = this._lmPixiRgba(ds.cellShadowColor || 'rgba(0,0,0,0.35)');
            if (!color || blur > 100 || !Number.isFinite(px) || px <= 0 ||
                !Number.isFinite(ox) || !Number.isFinite(oy) ||
                Math.abs(ox) > 32 || Math.abs(oy) > 32) return null;
            return { color, blur, ox, oy, px };
        },
        /* Only the newly expanded range incurs this work budget. Keep the existing
         * validated small-shadow path unchanged. Bound the full quad area even when
         * the viewport clips most of it; no resource allocation or cell mutation. */
        _lmRemovedShadowCost(spec: LmRemovedShadowSpec, minRadiusPx: number, outerPx: number, draws: number): number {
            if (!(Number.isFinite(minRadiusPx) && Number.isFinite(outerPx) &&
                minRadiusPx >= 0 && outerPx >= minRadiusPx && outerPx <= 512 &&
                draws > 0 && Number.isFinite(draws))) return Infinity;
            if (spec.blur <= 20 && outerPx <= 128) return 0;
            // Small low-alpha discs lose quantized coverage at very wide blurs.
            // Radius may shrink during the pass, so use the minimum endpoint.
            if (spec.blur > 20 && minRadiusPx < 30) return Infinity;
            const span = 2 * outerPx + 3 * spec.blur + 4;
            return span * span * draws;
        },
        _lmRemovedPaintRadiusBound(cell: LmCell, maxRadius: number, foodExtra: number): number {
            // Do not call _lmEatPulseK: it can clear an expired pulse. The actual
            // painter calls it once. Bound even an expired pulse conservatively.
            const k = !cell.isVirus && cell._eatPulseTime ? 1 + _EAT_PULSE_MAGNITUDE : 1;
            return (maxRadius + foodExtra) * k;
        },
        /* Shared authoritative paint rules: both Cell.paint and removed-list admission
         * read them from the renderer owner; no additional global names or network writes. */
        _lmPaintBodyColor(cell) {
            var color = cell._lmFadeLook ? cell._lmFadeLook.bodyColor || cell.color : cell.color;
            if (!cell._lmFadeLook && lmOwnColorPlaying() && (cell.isPlayerCell || cell.isPlayerCellMulti || cell._lmOwnProxy))
                color = lmOwnBodyColor(cell) || color;
            return color;
        },
        _lmPaintOppColor(cell) {
            var lm = window.legendmod, ms = defaultmapsettings;
            return !cell._lmFadeLook && lmOwnColorPlaying() && !cell.isPlayerCell && !cell.isPlayerCellMulti &&
                !cell._lmOwnProxy && (lm.play || lm._lmUnitPlaying) && ms.oppColors && !ms.oppRings &&
                !cell.isFood && !ms.cellContours && lm.gameMode !== ':teams' ? cell.oppColor || null : null;
        },
        /* the replay colour filter Cell.paint sets on its context in a replay (the Replay Studio
         * effect: window.replayGreyScale, replaySepia, replayHueRotate; _lmPixiReplayMatrix is its
         * colour matrix), '' without one */
        _lmReplayFilterCss() {
            var lm = window.legendmod;
            if (!lm || !lm._isReplay) return '';
            return window.replayGreyScale ? 'grayscale(100%)' : window.replaySepia ? 'sepia(100%)' : window.replayHueRotate ? 'hue-rotate(90deg)' : '';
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
            var total = P.removedTexBytes ?? 0;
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
            /* the same size precedence as _lmPixiFxSprite */
            var w = img.naturalWidth || img.videoWidth || img.width || 0, h = img.naturalHeight || img.videoHeight || img.height || 0;
            if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w <= 0 || h <= 0) return null;
            var size = w * h * 4;
            if (!(size > 0 && size <= 4 * 1024 * 1024)) return null;
            var total = P.removedTexBytes ?? 0;
            if (!Number.isSafeInteger(total) || total < prev) return null;
            var cached = B?.get(img);
            /* free only when _lmPixiFxSprite reuses the cached entry without allocating (a version change is an update) */
            var live = cached !== undefined && typeof cached !== "number" ? cached : undefined;
            var reuse = !!live && !!live.tex && !live.tex.destroyed && !!live.src && !live.src.destroyed &&
                live.tex.source === live.src && live.w === w && live.h === h &&
                live.u === (img.currentSrc || img.src || '') && live.tile === false;
            var charge = prev > 0 || !reuse;
            if (charge && ((!prev && own.size >= 64) || total - prev + size > 32 * 1024 * 1024)) return null;
            var sp = this._lmPixiFxSprite(Ly, img, false, frameVersion);
            // The cache owns a successfully constructed texture even if the
            // subsequent sprite constructor fails. Charge it until the shared
            // sweep retires it. A failed replacement retains the previous charge.
            const retained = P.bigTex?.get(img);
            if (charge && (sp || (retained && typeof retained !== 'number' && retained !== cached))) {
                own.set(img, size);
                P.removedTexBytes = total - prev + size;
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
            var cam = window.LmCameraSkins;
            if (cam && cam.isKey(url) && cam.element(url, true) !== (video as unknown as HTMLVideoElement)) return null;
            if (!video || video.tagName !== 'VIDEO' || !(video.readyState >= 2) || video.seeking ||
                !(video.videoWidth > 0 && video.videoHeight > 0) || !this._lmMkClean(video)) return null;
            var clock: LmFxVideoClock | null = typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins &&
                typeof _lmVideoSkins.frameClock === 'function' ? _lmVideoSkins.frameClock(url, video) : null;
            var decoded = clock && clock.presented;
            var stamp = clock && decoded ? clock.serial : video.currentTime;
            if (!Number.isFinite(stamp)) return null;
            /* the net playback count too, as the live video layer (_lmPixiVideoLayer): a picture that moved on
             * under the same decoded serial was kept here and refreshed there (#146 LM-COMBO-VIDEO-FRESHNESS) */
            var quality = typeof this._lmPixiVideoQuality === 'function' ? this._lmPixiVideoQuality(video as unknown as HTMLVideoElement) : null;
            return { clock: clock, kind: decoded ? 'decoded' : 'time', stamp: stamp, epoch: clock ? clock.epoch : 0, quality: quality };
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
            return this._lmPixiRemovedMatrix(false, value, [.213 + .787 * c - .213 * t, .715 - .715 * c - .715 * t, .072 - .072 * c + .928 * t,
            .213 - .213 * c + .143 * t, .715 + .285 * c + .140 * t, .072 - .072 * c - .283 * t,
            .213 - .213 * c - .787 * t, .715 - .715 * c + .715 * t, .072 + .928 * c + .072 * t]);
        },
        /* The clamped colour matrix (3x3 on straight RGB, row by row) of a role: false the hue of an
         * effect picture (_lmPixiRemovedHue), true the replay colour filter of removed fades (O3,
         * _lmPixiRemovedCtx). One filter per role, its matrix fixed for the frame once given out:
         * another key in the same frame is refused. */
        _lmPixiRemovedMatrix(replay: boolean, key: string, mx: ArrayLike<number>): LmFxFilter[] | null {
            var P = this._lmPixi, X: LmPixiApi | undefined = window.PIXI;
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
                        uHueR: { value: new Float32Array([1, 0, 0]), type: 'vec3<f32>' },
                        uHueG: { value: new Float32Array([0, 1, 0]), type: 'vec3<f32>' },
                        uHueB: { value: new Float32Array([0, 0, 1]), type: 'vec3<f32>' }
                    });
                    filter = new X.Filter({ glProgram: prog, resources: { lmHue: u }, antialias: 'inherit', resolution: 'inherit' });
                    h = { program: prog, filter: filter, uniforms: u, filters: [filter], frame: -1, key: '' };
                    if (replay) P.removedReplay = h;
                    else P.removedHue = h;
                } catch (e) {
                    try { if (filter) filter.destroy(false); } catch (ef) { }
                    try { if (prog) prog.destroy(); } catch (ep) { }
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
            const api: LmPixiApi | undefined = window.PIXI;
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
            const P = this._lmPixi, X: LmPixiApi | undefined = window.PIXI;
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
                try { if (h && h.filter) h.filter.destroy(false); } catch (eh) { }
                try { if (prog) prog.destroy(); } catch (ep) { }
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
            const X: LmPixiApi | undefined = window.PIXI;
            if (n >= 64 || !X || typeof X.Graphics !== "function") return null;
            var g = pool[n];
            try { if (!g || g.destroyed) g = pool[n] = new X.Graphics(); } catch (e) { return null; }
            if (stroke && (!g._lmVirusAlpha || !g._lmVirusFilters || !g.filterArea)) {
                if (typeof X.AlphaFilter !== 'function') return null;
                var af: LmFxAlphaFilter | null = g._lmVirusAlpha || null;
                try {
                    if (!af) af = new X.AlphaFilter({ alpha: 1, antialias: 'on', resolution: 'inherit' });
                    if (!g.filterArea) g.filterArea = new X.Rectangle(0, 0, 1, 1);
                    g._lmVirusFilters = [af];
                    g._lmVirusAlpha = af;
                } catch (filterErr) {
                    try { if (af && af !== g._lmVirusAlpha) af.destroy(); } catch (cleanupErr) { }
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
                try { if (resource) resource.destroy(keepProgram); } catch (e) { }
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
    });
    window._lmCore_render_2d_pixi_removed = true;
})();
