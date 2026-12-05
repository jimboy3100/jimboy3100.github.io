// @ts-check
/* render-2d-pixi-removed.js: the removed-cell planner of the PixiJS backend (_lmPixiRemovedCtx), its
 * shadow spec, cost and paint radius bound, the body and opponent paint colours and the replay
 * filter.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var ogario = window.ogario;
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
            /* O3: the Dying Light virus picture (lmDlVirusDraw: clipped to the virus circle) */
            var dlVirus: (LmSkinPic & LmMarkSource) | null = null, dlVirusN = 0;
            function request(slot: number): LmRemovedRequest {
                var r = req[slot] || (req[slot] = { index: 0, virus: false, polyFill: false, polyStroke: false, glow: null,
                    physical: 0, color: "", skin: false, special: false, pictureGlow: null, radius: 0, mark: false, large: false,
                    polygonFillShadow: null, polygonStrokeShadow: null });
                r.polygonFillShadow = null;
                r.polygonStrokeShadow = null;
                return r;
            }
            /* No images or colour rasters allocated in this loop. */
            for (var i = 0; i < list.length; i++) {
                var a = list[i];
                if (!a || a.invisible === true) continue;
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
                    var poly = !!ms.jellyPhisycs || !!ms.virusSpikes;
                    var outer = (maxR + 3 + width * 0.5) * px;
                    if (!fill || !stroke || !(width > 0 && width <= 40) ||
                        !Number.isFinite(outer) || outer > 512 || width * px < 1) return null;
                    if (poly && maxR > 256) return null;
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
                        if (!poly) {
                            shadowPixels += this._lmRemovedShadowCost(shadow, minR * px, outer, ms.virusGlow ? 1 : 2);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                            needShadow = true;
                        } else if (!ms.jellyPhisycs) {
                            /* Circular fill retains independent analytic shadow policy even when spikes use polygon stroke shadow. */
                            shadowPixels += this._lmRemovedShadowCost(shadow, minR * px, maxR * px, 1);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                            needShadow = true;
                        }
                    }
                    /* Mass is still produced by Cell.setDrawing/Scale/setMass/drawMass
                     * at its original point in paint. A local existing label canvas
                     * may use the established native mark atlas. New label canvases,
                     * huge fonts and shadowed labels keep their existing route. */
                    if (ms.showMass && maxR > 40) {
                        var mc = a.massCanvas, labelScale = typeof ogario !== 'undefined' && ogario.viewScale;
                        var fontPx = a.virMassSize * labelScale * ds.virMassScale * (window.LM_DPR || 1);
                        if (tintCss || ms.virusGlow || ms.showCellShadows || maxR > 256 ||
                            !mc || !mc.txtCanvas || !(mc.txtCanvas.width > 0 && mc.txtCanvas.height > 0) ||
                            typeof a.drawMass !== 'function' ||
                            !(fontPx > 0 && fontPx <= 256) || mc.txtCanvas.width > 1024 || mc.txtCanvas.height > 1024 ||
                            !this._lmMkClean(mc.txtCanvas) ||
                            ++virusLabels > 32) return null;
                    }
                    if (ms.virusSpikes && (typeof a.lmVirusSpikePath !== 'function' ||
                        !(ds.virusSpikesRatio >= 0.03 && ds.virusSpikesRatio <= 0.8) ||
                        !(ds.virusSpikesSize >= 1 && ds.virusSpikesSize <= 60) || maxR > 256)) return null;
                    /* Very small or inverted star paths may self-intersect. Do not send
                     * them through a polygon tessellator whose fill rule may differ. */
                    if (poly && Math.min(a.size, a.startSize == null ? a.size : a.startSize,
                        a.targetSize == null ? a.size : a.targetSize) < Math.max(12, ms.virusSpikes ? ds.virusSpikesSize + 4 : 12)) return null;
                    if (poly) {
                        /* The stroke filter may need a miter-limit margin. Bound total
                         * physical pixels of all additional polygon intermediates. */
                        var span = 2 * (maxR + 3 + width * 5) * px + 4 * pw / cw;
                        polygonPixels += Math.min(pw, span) * Math.min(P.canvas.height || cw, span);
                        if (!Number.isFinite(polygonPixels) || polygonPixels > 4 * 1024 * 1024) return null;
                    }
                    var glow: LmRemovedShadowSpec | null = null;
                    if (ms.virusGlow) {
                        var gb = +ds.virusGlowSize, gc = this._lmPixiRgba(ds.virusGlowColor);
                        if (!gc || !(gb >= 0 && gb <= 40) || outer > 512) return null;
                        glow = { color: gc, blur: gb, ox: ms.showCellShadows && shadow ? shadow.ox : 0, oy: ms.showCellShadows && shadow ? shadow.oy : 0, px: px };
                        if (!poly) {
                            shadowPixels += this._lmRemovedShadowCost(glow, minR * px, outer, 1);
                            if (shadowPixels > 4 * 1024 * 1024) return null;
                        }
                    }
                    var polyPair: LmPolygonShadowPairPlan | null = null;
                    if (poly) {
                        var ch = this.canvasHeight || cw;
                        var ph = P.canvas && P.canvas.height || ch;
                        var bodySpec = ms.showCellShadows ? shadow : null;
                        var strokeSpec = ms.virusGlow ? glow : bodySpec;
                        polyPair = this._lmPixiRemovedVirusShadowPair(bodySpec, strokeSpec, !!ms.jellyPhisycs, !!ms.virusSpikes,
                            minR, maxR, width, px, pw / cw, ph / ch, 10, polySlots, polyPixels, polygonPixels + shadowPixels);
                        if (!polyPair) return null;
                        polySlots += polyPair.count;
                        polyPixels += polyPair.pixels;
                        shadowPixels += polyPair.pixels;
                    }
                    if (n >= 64) return null;
                    var v = request(n);
                    v.index = i; v.virus = true; v.polyFill = !!ms.jellyPhisycs; v.polyStroke = poly;
                    v.glow = glow;
                    v.polygonFillShadow = polyPair ? polyPair.fill : null;
                    v.polygonStrokeShadow = polyPair ? polyPair.stroke : null;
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
                var rgba = typeof col === 'string' && this._lmPixiRgba(col);
                if (!rgba || !(rgba[3] > 0) || (!ov && typeof lmColorInt === 'function' && lmColorInt(col) < 0)) return null;
                var wantsSkin = skins && !tiny && !a.isEjected;
                var special = skins && !tiny && ms.customSkins && typeof SpecialEffectPlayers !== 'undefined' &&
                    typeof SpecialEffectPlayers[a.targetNick] === 'string' && !!SpecialEffectPlayers[a.targetNick];
                if (special && (typeof a.drawSpecialSkin !== 'function' || physical > 512)) return null;
                if (wantsSkin && (lm.gameMode === ':teams' || typeof a.lmPaintNormalSkinKey !== 'function')) return null;
                if (wantsSkin || special || mark || (!ms.cellContours && physical > 128)) {
                    /* Bound additional sprite/texture preparation per frame. A dense mass-eat
                     * frame remains on the existing path rather than allocating unbounded resources. */
                    if (n >= 64) return null;
                    var r = request(n);
                    r.index = i; r.virus = false; r.physical = physical; r.color = ov ? col : col.trim(); r.skin = wantsSkin; r.special = special; r.pictureGlow = mbGlow; r.radius = paintRadius; r.mark = mark; r.large = !ms.cellContours && physical > 128; n++;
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
                    var look: LmRemovedLook = { key: null, node: null, fallback: false, bodySprite: null, skinSprite: null, skinPrepared: q.skin, badge: null, badgeSprite: null, mark: null, markSprite: null };
                    if (q.virus) {
                        look.virus = true; look.skinPrepared = false; look.glow = q.glow;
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
                    if (q.large) {
                        /* Reuse the actual 256px Canvas2D disc for magnification, including its
                         * rasterised edge, rather than approximating it with a hard GPU circle. */
                        if (!this.cellsColored[q.color]) this.preDrawCellsColors(q.color);
                        var body = this.cellsColored[q.color];
                        if (!body || !this._lmMkClean(body)) return null;
                        look.bodySprite = this._lmPixiRemovedReserve(Ly, body);
                        if (!look.bodySprite) return null;
                    }
                    /* O3: each picture under the replay filter is one filter pass over its area
                     * (the effect pictures are counted by _lmPixiRemovedSpecial) */
                    if (tint) {
                        if (!specialBudget) specialBudget = { n: 0, pixels: polygonPixels };
                        var d2 = Math.ceil(2 * q.physical) + 2, d1 = Math.ceil(q.physical) + 2;
                        var mk = look.markSprite && marker ? (Math.ceil((marker.naturalWidth || marker.width) * px) + 2) * (Math.ceil((marker.naturalHeight || marker.height) * px) + 2) : 0;
                        specialBudget.pixels += ((look.skinSprite || look.videoSprite ? 1 : 0) + (look.bodySprite ? 1 : 0)) * d2 * d2 + (look.badgeSprite ? d1 * d1 : 0) + mk;
                        if (!(specialBudget.pixels <= 4 * 1024 * 1024)) return null;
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
                    Ly.spriteN = before;
                    Ly.virusGraphicN = beforeGraphic;
                    this._lmPixiPolygonShadowRollback(P, beforePoly);
                    c._removedShadow = null;
                    c._removedTint = null;
                }
            }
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
    });
    window._lmCore_render_2d_pixi_removed = true;
})();
