// @ts-check
/* render-2d-map.js: the Canvas2D map layers: custom backgrounds, Dying Light fog, the middle
 * picture, viewports (with their food boxes), waves, pings and FB tracking.
 * Split unchanged out of render-2d-overlays.js (ARCH-OVERLAYS-SPLIT): merged into drawRender in the
 * original order, loaded just before render-2d-overlays.js in the order of the render-2d-* files.
 */
(function () {
    var LM = window.legendmod;
    var drawRender = window.drawRender;
    window._lmMergeDescriptors(drawRender, {
        drawCustomBackgrounds(ctx) {
            /*
             * Custom image backgrounds belong on backgroundCanvas.
             *
             * Never draw them on this.ctx anymore, because this.ctx is now a
             * WORLD layer physically ABOVE the WebGL grid.
             */

            ctx =
                ctx ||
                this.backgroundCtx;

            if (!ctx) {
                return;
            }

            /* The background drawn: Dying Light's scene while it is on (lmDlBackground: an
             * image it loaded, or its URL), else the Theme's customBackground, which is never
             * changed by it. */
            var dlBg = _lmDl ? lmDlBackground() : null;
            var themeBg = defaultSettings.customBackground;
            var src = dlBg ? (dlBg.img || dlBg.url) : (defaultmapsettings.showCustomMapBg !== false ? themeBg : '');
            var logoUrl = defaultSettings.customMapLogo ? String(defaultSettings.customMapLogo).trim() : '';

            if ((!src || src === '') && !logoUrl) {
                return;
            }

            if (src && src !== '') {

            var bgs = this._lmMapBg;
            var cur = bgs.cur, /** @type {LmBgPic | null | undefined} */ next: LmBgPic | null | undefined = null, fadeT = 1, now = 0;
            /* Compare the configured string (_src), not img.src: the browser normalizes
             * src (encoding, case, trailing slash), which created a new Image every frame. */
            if (
                !cur ||
                (cur !== src && cur._src !== src)
            ) {
                if (!dlBg && !bgs.dl) {
                    /* the Theme's background changed: replaced at once, as always */
                    cur = bgs.cur =
                        new Image();

                    /* no scene: src is the Theme's background */
                    cur._src = themeBg;
                    cur.src = themeBg;
                    bgs.next = bgs.theme = null;
                }
                else {
                    /* to or from a Dying Light scene: the shown one stays until the next one has
                     * loaded, then they cross-fade (only these two kept); a next one that fails is
                     * skipped and the shown one stays */
                    next = bgs.next;
                    if (!next || (next !== src && next._src !== src)) {
                        /* a scene again during the fade back: the Theme image stays kept */
                        if (dlBg && next) bgs.keepTheme(next);
                        /* back to the Theme: its image shown before the scene (kept loaded while
                         * the scene was on) comes back at once; a scene there now is dropped */
                        var kept = dlBg ? null : bgs.theme;
                        if (!dlBg) bgs.theme = null;
                        if (kept && kept._src === src && lmBgReady(kept)) {
                            next = kept;
                        }
                        else if (typeof src === 'string') {
                            next = new Image();
                            next._src = src;
                            next.onerror = function () { this._failed = true; };
                            next.src = src;
                        }
                        else {
                            next = src;
                        }
                        bgs.next = next;
                        bgs.fadeAt = 0;
                        bgs.askAt = performance.now();
                        bgs.nextDl = !!dlBg;
                    }
                    /* the Theme's image coming back failed, or has not come within
                     * LM_BG_BACK_WAIT_MS: the plain background, as without Dying Light (no scene
                     * left over; the image is drawn when it comes) */
                    /* next: set above (the kept image, a new one or the scene's) */
                    var nextGone = !bgs.nextDl && !lmBgReady(next) &&
                        (/** @type {LmBgPic} */ ((next) as LmBgPic)._failed || !(performance.now() - bgs.askAt <= LM_BG_BACK_WAIT_MS));
                    if (lmBgReady(next) || nextGone) {
                        now = performance.now();
                        if (!bgs.fadeAt) bgs.fadeAt = now;
                        fadeT = lmBgReady(cur) && !nextGone ? (now - bgs.fadeAt) / (bgs.nextDl ? LM_BG_FADE_MS : LM_BG_BACK_FADE_MS) : 1;
                        if (!(fadeT < 1)) {
                            /* the Theme image the scene replaces is kept for the way back */
                            if (bgs.nextDl && !bgs.dl) bgs.theme = lmBgReady(cur) && cur._src ? cur : null;
                            cur = bgs.cur = next;
                            bgs.dl = bgs.nextDl;
                            bgs.next = next = null;
                            fadeT = 1;
                        }
                    }
                    else {
                        next = null;
                    }
                }
            }
            else if (bgs.next) {
                /* back to the shown one before the next one came: it is let go (the Theme image
                 * on its way back from a scene stays kept for the next way back) */
                bgs.keepTheme(bgs.next);
                bgs.next = null;
            }

            var alpha =
                lmBgAlpha(
                    defaultSettings.backgroundAlpha
                );

            /* a Dying Light scene has its own alpha (kept for its fade after it is turned off) */
            if (dlBg) bgs.dlAlpha = dlBg.alpha != null ? lmBgAlpha(dlBg.alpha) : alpha;
            var dlAlpha = bgs.dlAlpha != null ? bgs.dlAlpha : alpha;
            var curAlpha = bgs.dl ? dlAlpha : alpha;
            var nextAlpha = bgs.nextDl ? dlAlpha : alpha;

            var previousAlpha =
                ctx.globalAlpha;

            /* alpha, composite and transform come back even if a draw throws */
            ctx.save();
            try {
                /*
                 * Normal custom map background (or the Dying Light scene).
                 */
                if (next) {
                    if (lmBgReady(cur)) this._lmDrawMidPic(ctx, cur, curAlpha * (1 - fadeT));
                    this._lmDrawMidPic(ctx, next, nextAlpha * fadeT);
                }
                else if (lmBgReady(cur)) {
                    this._lmDrawMidPic(ctx, cur, curAlpha);
                }
                /* the light of the hour over a Dying Light scene (its grade colour at gradeA): on
                 * this background canvas only, under the grid, the cells, the viruses and every
                 * label; kept for the scene's fade after the turn-off, with the scene's share */
                if (dlBg) {
                    bgs.grade = typeof dlBg.grade === 'string' ? dlBg.grade : null;
                    bgs.gradeA = bgs.grade ? lmBgAlpha(dlBg.gradeA) : 0;
                    /* and its moving fog (the director's small texture at fogA), kept the same way */
                    /* fogA: given with fog (the director's look) */
                    var fogTex = dlBg.fog && /** @type {number} */ ((dlBg.fogA) as number) > 0 ? dlBg.fog : null;
                    if (fogTex !== bgs.fog) bgs.fogPat = null;
                    bgs.fog = fogTex;
                    bgs.fogA = fogTex ? lmBgAlpha(dlBg.fogA) : 0;
                    bgs.fogStill = !!dlBg.fogStill;
                }
                if ((bgs.gradeA > 0 && bgs.grade) || bgs.fog) {
                    var gradeW = next ? (bgs.dl && lmBgReady(cur) ? 1 - fadeT : 0) + (bgs.nextDl ? fadeT : 0) :
                        (bgs.dl && lmBgReady(cur) ? 1 : 0);
                    if (gradeW > 0 && bgs.gradeA > 0 && bgs.grade) {
                        ctx.globalAlpha = gradeW * bgs.gradeA;
                        ctx.fillStyle = bgs.grade;
                        ctx.fillRect(legendmod.mapMinX, legendmod.mapMinY, legendmod.mapMaxX - legendmod.mapMinX, legendmod.mapMaxY - legendmod.mapMinY);
                    }
                    if (bgs.fog) {
                        if (gradeW > 0) this._lmDrawDlFog(ctx, gradeW * bgs.fogA);
                        /* the scene has faded out after the turn-off: the fog texture is let go */
                        else if (!dlBg) bgs.fog = bgs.fogPat = bgs.fogCtx = null;
                    }
                }
            }
            finally {
                ctx.restore();
                ctx.globalAlpha =
                    previousAlpha;
            }
            }
            /* no picture, only the logo: a scene that was shown is let go as without the logo
             * (render-frame-layers.js), so it is never drawn again later (#276 A2-GFX-03) */
            else this._lmMapBg.letGoScene();
            if (logoUrl) {
                var logo = this._lmMapLogoPic || null;
                if (!logo || logo._src !== logoUrl) {
                    var nextLogo: LmBgPic = new Image();
                    nextLogo._src = logoUrl;
                    nextLogo._failed = false;
                    nextLogo.onerror = function () { nextLogo._failed = true; };
                    nextLogo.src = logoUrl;
                    logo = this._lmMapLogoPic = nextLogo;
                }
                if (logo && !logo._failed && logo.complete && logo.naturalWidth > 0) {
                    var mw = Math.abs(legendmod.mapMaxX - legendmod.mapMinX) || 14142;
                    var mh = Math.abs(legendmod.mapMaxY - legendmod.mapMinY) || 14142;
                    var maxSpan = Math.min(mw, mh) * 0.35;
                    var iw = logo.naturalWidth, ih = logo.naturalHeight;
                    var scale = Math.min(maxSpan / Math.max(1, iw), maxSpan / Math.max(1, ih));
                    var dw = iw * scale, dh = ih * scale;
                    var cx = (legendmod.mapMinX + legendmod.mapMaxX) * 0.5;
                    var cy = (legendmod.mapMinY + legendmod.mapMaxY) * 0.5;
                    ctx.save();
                    try {
                        ctx.globalAlpha = 0.2;
                        ctx.drawImage(logo, cx - dw * 0.5, cy - dh * 0.5, dw, dh);
                    } finally {
                        ctx.restore();
                    }
                }
            }
        },
        /* Dying Light's fog over its scene at alpha a: its small texture as a repeating pattern
         * (made once per texture and context), two layers of different size drifting apart with
         * the clock (still with Reduced motion); each under save / restore, nothing allocated per
         * frame. A texture that cannot be a pattern is dropped. */
        _lmDrawDlFog(ctx, a) {
            var lm = legendmod, bgs = this._lmMapBg, fog = bgs.fog, pat = bgs.fogPat;
            if (!pat || bgs.fogCtx !== ctx) {
                try { pat = fog && typeof ctx.createPattern === 'function' ? ctx.createPattern(fog, 'repeat') : null; } catch (e) { pat = null; }
                if (!pat) { bgs.fog = bgs.fogPat = bgs.fogCtx = null; return; }
                bgs.fogPat = pat;
                bgs.fogCtx = ctx;
            }
            var x0 = lm.mapMinX, y0 = lm.mapMinY, w = lm.mapMaxX - x0, h = lm.mapMaxY - y0;
            var t = bgs.fogStill ? 0 : performance.now() / 1000, px = (fog ? +fog.width : 0) || 256;
            for (var i = 0; i < 2; i++) {
                /* layer 0: 9x the texture, drifting right and down; layer 1: 14x, left, slower */
                var k = i ? 14 : 9, span = px * k, ox = ((i ? -11 : 17) * t) % span, oy = ((i ? 4 : 7) * t) % span;
                ctx.save();
                try {
                    ctx.globalAlpha = a * (i ? 0.6 : 1);
                    ctx.fillStyle = pat;
                    ctx.translate(x0 + ox, y0 + oy);
                    ctx.scale(k, k);
                    ctx.fillRect(-ox / k, -oy / k, w / k, h / k);
                }
                finally {
                    ctx.restore();
                }
            }
        },
        /* One background image over the map, at that alpha. */
        _lmDrawMidPic(ctx, pic, alpha) {
            ctx.globalAlpha =
                alpha;
            try {
                ctx.drawImage(
                    pic,

                    legendmod.mapMinX,
                    legendmod.mapMinY,

                    legendmod.mapMaxX -
                        legendmod.mapMinX,

                    legendmod.mapMaxY -
                        legendmod.mapMinY
                );
            }
            catch (error) {
                pic._failed =
                    true;
            }
        },
        /* Food box of each connection in `list` (units and spectators) from LM.foodMulti, one pass:
         * the area its server sends, i.e. its observed coverage. Debug boxes only (drawViewPorts
         * runs only with Show viewports on). Packet positions (targetX/Y), not the drawn ones;
         * padded by the food radius on BOTH sides (the max side was shifted down by it). A unit's
         * box starts at its own centre like calMinMax starts at the main view; n = 0: no food. */
        _lmConnFoodBoxes(list) {
            var boxes = this._lmConnBoxes || (this._lmConnBoxes = {});
            for (var k in boxes) boxes[k].n = 0;
            for (var i = 0; i < list.length; i++) {
                var sp = list[i];
                if (!sp || sp.number == null) continue;
                var b = boxes[sp.number] || (boxes[sp.number] = { minX: 0, minY: 0, maxX: 0, maxY: 0, n: 0 });
                var seed = sp.player && Number.isFinite(sp.playerX) && Number.isFinite(sp.playerY);
                b.minX = seed ? sp.playerX : Infinity; b.maxX = seed ? sp.playerX : -Infinity;
                b.minY = seed ? sp.playerY : Infinity; b.maxY = seed ? sp.playerY : -Infinity;
            }
            var food = LM.foodMulti;
            if (!food || !food.length) return boxes;
            var pad = 10 + (defaultSettings.foodSize || 0);
            for (var j = 0; j < food.length; j++) {
                var f = food[j];
                if (!f || f.removed) continue;
                var fb = typeof f.spectator === 'number' ? boxes[f.spectator] : null;
                if (!fb) continue;
                var x = Number.isFinite(f.targetX) ? f.targetX : f.x, y = Number.isFinite(f.targetY) ? f.targetY : f.y;
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                if (x - pad < fb.minX) fb.minX = x - pad; if (x + pad > fb.maxX) fb.maxX = x + pad;
                if (y - pad < fb.minY) fb.minY = y - pad; if (y + pad > fb.maxY) fb.maxY = y + pad;
                fb.n++;
            }
            return boxes;
        },
        /*
         * "Show viewports" (debug). Kept apart, never blended or smoothed:
         *   map                 the map border (opcode 64)
         *   P1                  the main connection's observed coverage (its food box, calMinMax)
         *   P2 ... P6           a multibox unit's observed coverage, by its slot (lmMbSlotOf), not
         *                       its connection number (16 and more with Full Map tiles open)
         *   Pn est.             a unit without food yet: its estimated server view (from its size)
         *                       P1 and the units are drawn in their slot's colour while multibox
         *                       runs (lmMbSlotColor, as their ring, minimap dot and
         *                       roster chip; the player you control is shown apart, not here)
         *   Viewport# n         a spectator connection's server view: its server camera (opcode 17)
         *                       and the measured view for its scale (spect.js lmServerViewSize; live,
         *                       every pellet it gets is inside it, up to 1-2 units from its edge);
         *                       where two of them overlap (the Full Map seams) each is drawn up to
         *                       the middle of the overlap (_lmViewTrim), so their borders meet
         *   Viewport# n moving  the same while a Full Map spectator glides to its tile (10-35 s
         *                       after it connects, from the map centre where agar.io puts it)
         *   Viewport# n stale   its socket is closed or its camera / world stopped coming (spect.js
         *                       _lmFresh): where the view was, not what is there now
         *   ... unverified      its orientation is not verified (or in conflict): placed with the
         *                       guess, so maybe mirrored, and its cells are not drawn
         *   Viewport# n food    a spectator without a camera yet: the box of the food it got
         * Only real, current views: a spectator still connecting, reconnecting or given up draws
         * no box (its tile is a hole on the overlay, as on the map); the planned tile ("Tile n")
         * is not drawn, it is no view. Moving and unverified boxes are drawn whole, over the rest.
         * All in the main display frame (the frame its cells are drawn in, with Rotate Map) and
         * converted through the same transform as its cells (world -> main frame), so the views
         * of neighbouring Full Map tiles overlap exactly where they really do (live: seams
         * 310-356 / 107-141 units). It drew each spectator's food box (always smaller than the
         * view: the outermost pellets are not at its edge) next to a 5069 x 2970 tile box, two
         * near-parallel lines per edge, and both boxes around the map centre for every spectator
         * still on its way. None depends on the main camera, zoom or window size, and switching
         * the controlled unit changes none. Units and spectators are told apart by their role
         * (player) and found by their number, not by their slot in spects. The screen viewport is
         * the screen itself and is not drawn.
         */
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {CanvasRenderingContext2D} ctx (replaced by this.ctx) */
        drawViewPorts(this: DrawRender2D, ctx: CanvasRenderingContext2D) {
            ctx = this.ctx;
            if (this._lmPixiFeature?.(ctx, (c) => {
                const k0 = this.ctx;
                this.ctx = c;
                try {
                    this.drawViewPorts(c);
                } finally {
                    this.ctx = k0;
                }
            })) return;
            var hasMap = Number.isFinite(LM.mapMinX) && Number.isFinite(LM.mapMaxX) && Number.isFinite(LM.mapMinY) && Number.isFinite(LM.mapMaxY) &&
                LM.mapMaxX > LM.mapMinX && LM.mapMaxY > LM.mapMinY;
            if (hasMap) {
                this.drawViewport(ctx, 'map', LM.mapMinX, LM.mapMinY, LM.mapMaxX, LM.mapMaxY, '#808080', 15);
            }
            var clipToMap = hasMap && !!LM.mapOffsetFixed;
            /* settled, verified spectator views (kind 1): drawn after the others, trimmed where they
             * overlap (_lmViewTrim; reused entries) */
            var grid = this._lmViewGrid || (this._lmViewGrid = []), gn = 0, self = this;
            this._lmEachView(function (name, minX, minY, maxX, maxY, color, kind) {
                if (clipToMap) {
                    minX = Math.max(LM.mapMinX, minX); minY = Math.max(LM.mapMinY, minY);
                    maxX = Math.min(LM.mapMaxX, maxX); maxY = Math.min(LM.mapMaxY, maxY);
                    if (!(maxX > minX && maxY > minY)) return;
                }
                if (kind !== 1) { self.drawViewport(ctx, name, minX, minY, maxX, maxY, color, 15); return; }
                var gb = grid[gn] || (grid[gn] = { name: '', r: [0, 0, 0, 0], d: [0, 0, 0, 0] });
                gb.name = name;
                gb.r[0] = gb.d[0] = minX; gb.r[1] = gb.d[1] = minY; gb.r[2] = gb.d[2] = maxX; gb.r[3] = gb.d[3] = maxY;
                gn++;
            });
            var seenColor = defaultSettings.bordersColor || '#ffffff';
            this._lmViewTrim(grid, gn);
            for (var j = 0; j < gn; j++) {
                var d = grid[j].d;
                /* (never empty for real views; if it were, the whole view rather than nothing) */
                if (!(d[2] > d[0] && d[3] > d[1])) d = grid[j].r;
                this.drawViewport(ctx, grid[j].name, d[0], d[1], d[2], d[3], seenColor, 15);
            }
        },
        /* The server view of each connection, the boxes of Show viewports (drawViewPorts) and of the
         * minimap's "what each connection sees" (application._lmMmViews): emit(name, minX, minY, maxX,
         * maxY, colour, kind) for P1 (its food box, calMinMax), each multibox unit (its food box, else
         * its estimated view) and each spectator connection, in the main display frame. kind 0: a
         * current view; 1: a settled, verified spectator view (Show viewports trims where they
         * overlap); 2: not current or maybe mirrored (stale, unverified). It reads every pellet of the
         * units and spectators (_lmConnFoodBoxes): the minimap gathers it at most every 250 ms. */
        /** @this {DrawRender2D} @param {LmViewEmit} emit */
        _lmEachView(this: DrawRender2D, emit: LmViewEmit) {
            var seenColor = defaultSettings.bordersColor || '#ffffff', estColor = '#ffb000';
            var mbOn = !!legendmod.multiBoxPlayerExists;
            /* MB-R21: skip drawing the main viewport rectangle when the main player is dead
             * and multibox is active (its world updates are suppressed, so the rectangle
             * would show a stale position and clutter the viewport display) */
            if (Number.isFinite(LM.srvViewMinX) && (!mbOn || LM.play)) emit('P1', LM.srvViewMinX, LM.srvViewMinY, LM.srvViewMaxX, LM.srvViewMaxY, mbOn ? lmMbSlotColor(1) : seenColor, 0);
            var list = window.spects || (typeof spects !== "undefined" ? spects : null);
            if (!list || !list.length) return;
            var sizeOf = typeof window.lmServerViewSize === 'function' ? window.lmServerViewSize : null;
            /* world units -> the main frame (its own scale k) */
            var mkx = LM._lmBorderKX != null && LM._lmBorderKX > 0 ? LM._lmBorderKX : 1, mky = LM._lmBorderKY != null && LM._lmBorderKY > 0 ? LM._lmBorderKY : 1;
            var boxes = this._lmConnFoodBoxes(list);
            var rs = this._lmViewRect || (this._lmViewRect = [0, 0, 0, 0]), now = Date.now();
            for (var i = 0; i < list.length; i++) {
                var sp = list[i];
                if (!sp || sp.number == null) continue;
                /** @type {LmViewBox | null | undefined} */
                var seen: LmViewBox | null | undefined = boxes[sp.number];
                if (seen && !seen.n) seen = null;
                var v;
                if (sp.player) {
                    /* 0 is a valid coordinate (the map centre): only a missing centre skips the unit */
                    if (!legendmod.multiBoxPlayerExists || sp.active !== true || !sp.playerCellIDs || !sp.playerCellIDs.length ||
                        !Number.isFinite(sp.playerX) || !Number.isFinite(sp.playerY)) continue;
                    var slot = lmMbSlotOf(sp), label = 'P' + slot, slotColor = lmMbSlotColor(slot) || seenColor;
                    if (seen) {
                        emit(label, seen.minX, seen.minY, seen.maxX, seen.maxY, slotColor, 0);
                    } else if (sizeOf) {
                        v = sizeOf(typeof window.lmPlayerViewScale === 'function' ? window.lmPlayerViewScale(sp.playerSize) : 1);
                        var hw = v[0] / mkx / 2, hh = v[1] / mky / 2;
                        emit(label + ' est.', sp.playerX - hw, sp.playerY - hh, sp.playerX + hw, sp.playerY + hh, slotColor, 0);
                    }
                    continue;
                }
                var name = 'Viewport# ' + sp.number;
                var tiled = sp.staticX != null && sp.staticY != null;
                /* the tile's tests on their own clock (performance.now(), #125 NET-10) */
                var arrived = !tiled || (typeof sp._lmTileArrived === 'function' && sp._lmTileArrived(null));
                /* orientation not verified yet (or in conflict): its box is placed with the guess,
                 * so it may be the mirror of where its camera really is, and its cells are not drawn */
                var unv = typeof sp._lmFeedOk === 'function' && !sp._lmFeedOk() ? ' unverified' : '';
                /* socket closed, camera or world not fresh (spect.js _lmFresh): the box is where the
                 * view was, drawn as "stale" (an old camera was drawn as a settled view) */
                var stale = typeof sp._lmFresh === 'function' && !sp._lmFresh();
                var covered = typeof sp._lmCoverageOk === 'function' ? sp._lmCoverageOk() : !unv;
                var r = typeof sp._lmServerViewDisplay === 'function' ? sp._lmServerViewDisplay(rs, true) : null;
                if (r && arrived && covered && !stale && !unv) {
                    /* the settled view covers its place (_lmCoverageOk), but the frame may still
                     * leave its cells out (lmSrcContributes: world updates late against the main
                     * socket or older than 1 s): "not drawn", not the same as contributing */
                    emit(typeof lmSrcContributes === 'function' && !lmSrcContributes(sp, now) ? name + ' not drawn' : name, r[0], r[1], r[2], r[3], seenColor, 1);
                } else if (r) {
                    emit(name + (stale ? ' stale' : arrived ? '' : ' moving') + unv, r[0], r[1], r[2], r[3], estColor, stale || unv ? 2 : 0);
                } else if (seen) {
                    emit(name + ' food' + unv, seen.minX, seen.minY, seen.maxX, seen.maxY, estColor, unv ? 2 : 0);
                }
            }
        },
        /* Show viewports: settled views that overlap (the Full Map seams, 528 / 175 units, drawn
         * as two parallel lines that read as a band) are each drawn up to the middle of the
         * overlap, so neighbouring borders meet in one line and the grid has no crossing borders.
         * Drawing only: g[i].r is the real view and stays, g[i].d the box drawn. Pass 1 cuts only
         * edge neighbours (each within the other's span on the other axis, up to the camera
         * offset two settled tiles can have: 2 x LM_TILE_SETTLED + 2), across their overlap
         * between their centres: the strip one gives up lies inside the other's real view, but
         * for at most that offset at its ends. Diagonal neighbours (sharing a corner only) are not
         * cut: that took a whole edge strip off one view, which only the edge neighbour between
         * them covered, so a missing tile left a drawn hole where the map was seen. Pass 2
         * resolves what is still drawn over each other by at most 2 units. */
        _lmViewTrim(g, n) {
            var TOL = 2, i, j, a, b, ox, oy, k, o, m, aLow, lo, hi;
            /* tiles count as arrived within LM_TILE_SETTLED of their target (spect.js): with a
             * fixed 2, two tiles off by more were not cut and their seam was drawn twice */
            var EDGE = 2 * (typeof LM_TILE_SETTLED === 'number' && LM_TILE_SETTLED > 0 ? LM_TILE_SETTLED : 16) + 2;
            /* 1: edge neighbours only (each lies within the other on the other axis): the strip
             * one gives up is inside the other real view (up to EDGE at its ends) */
            for (i = 0; i < n; i++) {
                a = g[i].r;
                for (j = i + 1; j < n; j++) {
                    b = g[j].r;
                    ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]); oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
                    if (!(ox > 0 && oy > 0)) continue;
                    k = ox <= oy ? 0 : 1; o = 1 - k;
                    if (!(a[o] >= b[o] - EDGE && a[o + 2] <= b[o + 2] + EDGE && b[o] >= a[o] - EDGE && b[o + 2] <= a[o + 2] + EDGE)) continue;
                    m = (Math.max(a[k], b[k]) + Math.min(a[k + 2], b[k + 2])) / 2;
                    aLow = a[k] + a[k + 2] <= b[k] + b[k + 2];
                    lo = aLow ? g[i].d : g[j].d; hi = aLow ? g[j].d : g[i].d;
                    if (lo[k + 2] > m) lo[k + 2] = m;
                    if (hi[k] < m) hi[k] = m;
                }
            }
            /* 2: what is left drawn over each other by at most TOL (cameras settle within 0.5) */
            for (i = 0; i < n; i++) {
                a = g[i].d;
                for (j = i + 1; j < n; j++) {
                    b = g[j].d;
                    ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]); oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
                    if (!(ox > 0 && oy > 0) || Math.min(ox, oy) > TOL) continue;
                    k = ox <= oy ? 0 : 1;
                    m = (Math.max(a[k], b[k]) + Math.min(a[k + 2], b[k + 2])) / 2;
                    aLow = a[k] + a[k + 2] <= b[k] + b[k + 2];
                    lo = aLow ? a : b; hi = aLow ? b : a;
                    if (lo[k + 2] > m) lo[k + 2] = m;
                    if (hi[k] < m) hi[k] = m;
                }
            }
        },
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) */
        drawWaves(this: DrawRender2D) {
            var waves = LM.Waves;
            if (!waves || !waves.length) return;

            var _dnow = Date.now();
            var px = typeof this._lmPixiWaveCtx === 'function' ? this._lmPixiWaveCtx(waves, _dnow) : null;
            var c = px || this.ctx;
            var _ww = 0; /* compact-in-place write cursor */
            c.globalAlpha = defaultSettings.darkTheme ? 0.75 : 0.35;
            try {
                for (var _wi = 0; _wi < waves.length; _wi++) {
                    var wave = waves[_wi];
                    if (!wave || !wave.time) continue; /* skip invalid — don't keep */
                    var r = Math.max(1, (_dnow - wave.time) / 2);
                    /* expired — don't keep; one started after now (the wall clock set back since)
                     * too, as the pings: it stayed a 1-unit ring until the clock caught up */
                    if (r > (wave.wavelength || 1000) || !(_dnow >= wave.time)) {
                        if (wave._lmTeam && window.application && window.application._lmWaveStats) window.application._lmWaveStats.expired++;
                        continue;
                    }
                    /* a received team wave: counted the first frame it is drawn */
                    if (wave._lmTeam === 1) {
                        wave._lmTeam = 2;
                        if (window.application && window.application._lmWaveStats) window.application._lmWaveStats.rendered++;
                    }

                    var innerR = Math.max(0.1, r - r / 4);
                    var cr = Math.max(0.1, r - r / 8);
                    var lw = Math.max(1, r / 4);
                    var split = defaultSettings.splitRangeColor || "#00e6ff";
                    var color = (wave.moreAnimation && r > 1160 && r > (wave.wavelength + 760) / 2) ? split : (wave.color || "#00e6ff");
                    var transparent = (typeof color === "string" && color.charAt(0) === "#" && color.length === 7) ? (color + "00") : "rgba(0,0,0,0)";

                    /* EXPANDING LAND — deform wave center (terrain-level) */
                    var _waveDefPt = this.deformWorldPoint(wave.x, wave.y, this._elMapScratch);
                    var _waveDX = _waveDefPt.x;
                    var _waveDY = _waveDefPt.y;

                    if (px && typeof px._lmWaveStroke === 'function') {
                        var c0 = /** @type {number[]} */ ((this._lmPixiRgba(transparent)) as number[]);
                        var c1 = /** @type {number[]} */ ((this._lmPixiRgba(color)) as number[]);
                        var sc = /** @type {number[]} */ ((this._lmPixiRgba(split)) as number[]);
                        px._lmWaveStroke(_waveDX, _waveDY, cr, lw, innerR, r, c0, c1);
                        px._lmWaveStroke(_waveDX, _waveDY, r, 5, 0, 1, sc, sc);
                    } else {
                        var gradient = c.createRadialGradient(_waveDX, _waveDY, innerR, _waveDX, _waveDY, r);
                        gradient.addColorStop(0, transparent);
                        gradient.addColorStop(1, color);
                        c.strokeStyle = gradient;
                        c.lineWidth = lw;
                        c.beginPath();
                        c.arc(_waveDX, _waveDY, cr, 0, this.pi2, false);
                        c.closePath();
                        c.stroke();
                        c.strokeStyle = split;
                        c.lineWidth = 5;
                        c.beginPath();
                        c.arc(_waveDX, _waveDY, r, 0, this.pi2, false);
                        c.closePath();
                        c.stroke();
                    }
                    /* Keep this wave */
                    if (_ww !== _wi) waves[_ww] = wave;
                    _ww++;
                }
                if (_ww < waves.length) waves.length = _ww;
            } finally {
                c.globalAlpha = 1;
            }
            /*
            var wave = {
              x: LM.cursorX,//window.user.mouseX,
              y: LM.cursorY,//window.user.mouseY,
              color: ogario.playerColor
            }
            wave.time = Date.now();
            LM.Waves.push(wave)		  		*/
        },
        /* typed team pings: label at the ping position, fades after ~4 s */
        /** @this {DrawRender2D} (renderFrame, after its 2D context test) @param {CanvasRenderingContext2D} fxCtx */
        drawLmPings(this: DrawRender2D, fxCtx: CanvasRenderingContext2D) {
            var list = LM._lmPings;
            if (!list || !list.length) return;
            var now = Date.now(), k = 0, i, p, age;
            /* expire once, before any paint can throw (PX-63): a failed paint neither
             * duplicates pings nor leaves the list at its old length */
            for (i = 0; i < list.length; i++) {
                p = list[i];
                if (!p) continue;
                age = now - p.time;
                if (age > 4000 || age < 0) continue;
                list[k++] = p;
            }
            list.length = k;
            if (!k) return;
            var pings = list;
            /* the paint alone (O1): a PixiJS stand-in may draw it once more, on Canvas2D */
            var paint = (ctx: CanvasRenderingContext2D): void => {
                var sc = this.scale > 0 ? this.scale : 1;
                var fs = 18 / sc;
                ctx.save();
                try {
                    ctx.font = 'bold ' + fs + 'px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.lineWidth = 4 / sc;
                    ctx.strokeStyle = '#000000';
                    for (i = 0; i < k; i++) {
                        p = pings[i];
                        age = now - p.time;
                        var pt = this.deformWorldPoint(p.x, p.y, this._elMapScratch);
                        ctx.globalAlpha = age < 3000 ? 1 : (4000 - age) / 1000;
                        ctx.fillStyle = p.color;
                        ctx.beginPath();
                        ctx.arc(pt.x, pt.y, 6 / sc, 0, this.pi2, false);
                        ctx.fill();
                        ctx.strokeText(p.label, pt.x, pt.y - 10 / sc);
                        ctx.fillText(p.label, pt.x, pt.y - 10 / sc);
                    }
                } finally {
                    ctx.restore();
                }
            };
            var ctx = fxCtx || this.ctx;
            if (!this._lmPixiFeature?.(ctx, paint)) paint(ctx);
        },
        drawFBTracking(ctx, players, x, y) { //Yahnych
            var fbColor = defaultSettings.splitRangeColor;
            /* a string that is no colour: no arrow (addColorStop would throw and end the frame) */
            var fbClear = this._lmClearStop(fbColor);
            if (!fbClear) return;
            /* no place for the friend: no arrow (a NaN angle drew it nowhere or pointed it north) */
            if (!isFinite(x) || !isFinite(y)) return;
            if (this._lmPixiFeature?.(ctx, (c) => this.drawFBTracking(c, players, x, y))) return;
            for (let length = 0; length < players.length; length++) {
                let t = players[length];
                if (!t || !isFinite(t.x) || !isFinite(t.y) || !(t.size > 0)) continue;
                let r = t.size / 3;
                var dx = x - t.x, dy = y - t.y;
                /* the friend on the cell: no direction */
                if (dx * dx + dy * dy < 0.000001) continue;
                /* #257 FB-R01: the arrow is drawn pointing up (0, -1) and the canvas turned by rad,
                 * which moves up to (sin rad, -cos rad): rad = atan2(dx, -dy) for every direction.
                 * The old acos branches turned it east for a friend due west. The world frame
                 * (the camera's Rotate Map turn applies to it as to the cells). */
                var rad = Math.atan2(dx, -dy);
                // Store the current context state (i.e. rotation, translation etc..)
                ctx.save()
                try {

                    /* EXPANDING LAND — deform cell center for rendering (jelly ON = no-op) */
                    var _fbPt = this.getLegendWorldAttachedRenderPoint(t.x, t.y, this._elMapPointA);

                    //Set the origin to the center of the image
                    ctx.translate(_fbPt.x, _fbPt.y);

                    //Rotate the canvas around the origin
                    ctx.rotate(rad);

                    let grad = ctx.createLinearGradient(0, -t.size, 0, r * 2 - t.size); //Yahnych
                    grad.addColorStop(0, fbColor);
                    grad.addColorStop(1, fbClear);

                    ctx.fillStyle = grad;
                    ctx.globalAlpha = defaultSettings.darkTheme ? 0.75 : 0.35;
                    ctx.beginPath();
                    ctx.arc(0, 0 - (t.size - r), r, 0, Math.PI * 2, false)
                    ctx.fill();
                    ctx.globalAlpha = 1;
                } finally {
                    // Restore canvas state as saved from above
                    ctx.restore();
                }
            }
        },
        drawViewport: function (ctx, text, minX, maxY, maxX, minY, stroke, width) {

            ctx.strokeStyle = stroke;
            ctx.lineWidth = Math.max(width || 15, 2.5 / Math.max(this.scale || 1, 0.001));

            ctx.fillStyle = "white";
            ctx.font = "100px sans-serif";
            ctx.textAlign = "end";
            ctx.textBaseline = "hanging"
            ctx.fillText(text, maxX, maxY);

            ctx.beginPath();
            ctx.moveTo(minX, maxY);
            ctx.lineTo(maxX, maxY);
            ctx.lineTo(maxX, minY);
            ctx.lineTo(minX, minY);
            ctx.closePath();
            ctx.stroke();

        },
        pointInCircle: function (x, y, cx, cy, radius) {
            var distancesquared = (x - cx) * (x - cx) + (y - cy) * (y - cy);
            return distancesquared <= radius * radius;
        },
    });
    /* The map background pictures (#253 A1-08 / ROOT-A01-06): render state, kept by the renderer, not by
     * the connection (legendmod) it lived on before. cur: the picture shown; next: the one loading or
     * fading in (to or from a Dying Light scene); theme: the Theme picture kept loaded for the way back
     * from a scene; dl / nextDl: cur / next is a scene's; fadeAt / askAt: the cross-fade clock and when
     * next was asked for; dlAlpha, grade, gradeA: the scene's alpha and light (kept for its fade after
     * the turn-off); fog, fogA, fogStill, fogPat, fogCtx: its fog texture and the pattern made from it
     * for one context. drawCustomBackgrounds and _lmDrawDlFog are its writers; letGoScene is the
     * background layer's clear (render-frame-layers.js). One instance: drawRender._lmMapBg. */
    class LmMapBackground implements LmMapBackgroundState {
        cur: LmBgPic | null = null;
        next: LmBgPic | null = null;
        theme: LmBgPic | null = null;
        dl = false;
        nextDl = false;
        fadeAt = 0;
        askAt = 0;
        dlAlpha: number | null = null;
        grade: string | null = null;
        gradeA = 0;
        fog: HTMLCanvasElement | HTMLImageElement | null = null;
        fogA = 0;
        fogStill = false;
        fogPat: CanvasPattern | null = null;
        fogCtx: CanvasRenderingContext2D | null = null;
        /* The Theme picture that was fading back in over a Dying Light scene, given up because the
         * scene is wanted again: kept loaded for the next way back (else it would be asked for anew). */
        keepTheme(pic: LmBgPic | null | undefined): void {
            if (this.dl && !this.nextDl && pic && pic._src && lmBgReady(pic)) this.theme = pic;
        }
        /* nothing is drawn on the background layer any more: a scene that was shown is let go */
        letGoScene(): void {
            if (!(this.dl || this.next || this.theme || this.fog)) return;
            this.cur = this.next = this.theme = null;
            this.dl = false;
            this.fog = this.fogPat = this.fogCtx = null;
        }
    }
    drawRender._lmMapBg = drawRender._lmMapBg || new LmMapBackground();
    window._lmCore_render_2d_map = true;
})();
