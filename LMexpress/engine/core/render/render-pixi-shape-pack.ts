// @ts-check
/* render-pixi-shape-pack.js — WebGL borders, helper/multibox rings, dashed/line/rect batches.
 */
(function () {
    window.legendmod =  ((window.legendmod || {}) as LmConnection);
    var drawRender = window.drawRender;
    window._lmMergeDescriptors(drawRender, {
        /* GLSL of the helper ring programs (one instanced quad per ring; solid and dashed): the
         * PixiJS ring meshes (render-pixi-world.js) */
        _lmGlslHelperRings() {
        var vertexSource = [
            '#version 300 es',
            'precision highp float;',
            '',
            'in vec2 a_unitPos;',
            'in vec2 a_cellPos;',
            'in float a_radius;',
            'in vec4 a_color;',
            'in float a_thickness;',
            '',
            'uniform vec2 u_viewCenter;',
            'uniform vec2 u_viewScale;',
            '',
            'out vec4 v_color;',
            'out vec2 v_unitPos;',
            'out float v_thickness;',
            'out float v_radius;',
            '',
            'void main() {',
            '    v_color = a_color;',
            '    v_unitPos = a_unitPos;',
            '    v_thickness = a_thickness;',
            '    v_radius = a_radius;',
            '    vec2 worldPos = a_cellPos + a_unitPos * a_radius;',
            '    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;',
            '    gl_Position = vec4(clipPos.x, -clipPos.y, 0.0, 1.0);',
            '}'
        ].join('\n');
        var solidFragmentSource = [
            '#version 300 es',
            'precision highp float;',
            '',
            'in vec4 v_color;',
            'in vec2 v_unitPos;',
            'in float v_thickness;',
            'in float v_radius;',
            '',
            'out vec4 fragColor;',
            '',
            'void main() {',
            '    float dist = length(v_unitPos);',
            '    float aa = max(fwidth(dist), 0.0005);',
            '    float inner = max(0.0, 1.0 - v_thickness);',
            '    float outerAlpha = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, dist);',
            '    float innerAlpha = smoothstep(inner - aa, inner + aa, dist);',
            '    float ringAlpha = outerAlpha * innerAlpha;',
            '    if (ringAlpha < 0.001) discard;',
            '    fragColor = vec4(v_color.rgb, v_color.a * ringAlpha);',
            '}'
        ].join('\n');
        var dashedFragmentSource = [
            '#version 300 es',
            'precision highp float;',
            '',
            'in vec4 v_color;',
            'in vec2 v_unitPos;',
            'in float v_thickness;',
            'in float v_radius;',
            '',
            'out vec4 fragColor;',
            '',
            'const float TAU = 6.28318530717958647692;',
            '',
            'void main() {',
            '    float dist = length(v_unitPos);',
            '    float aa = max(fwidth(dist), 0.0005);',
            '    float inner = max(0.0, 1.0 - v_thickness);',
            '    float outerAlpha = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, dist);',
            '    float innerAlpha = smoothstep(inner - aa, inner + aa, dist);',
            '    float ringAlpha = outerAlpha * innerAlpha;',
            '    if (ringAlpha < 0.001) discard;',
            '    float angle = atan(v_unitPos.y, v_unitPos.x);',
            '    if (angle < 0.0) angle += TAU;',
            '    float centerRadius = max(v_radius * (1.0 - 0.5 * v_thickness), 0.0001);',
            '    float arcLength = angle * centerRadius;',
            '    if (mod(arcLength, 50.0) >= 20.0) discard;',
            '    fragColor = vec4(v_color.rgb, v_color.a * ringAlpha);',
            '}'
        ].join('\n');
            return { vs: vertexSource, solid: solidFragmentSource, dashed: dashedFragmentSource };
        },
        /*
         * Canvas2D for the ring batches when the PixiJS ring meshes do not draw (the canvas
         * backend, no stage), so opponent rings and split ranges are not silently lost.
         * Same geometry: stroke centred on size * mult + offset.
         */
        _drawCanvasRingsFallback(
            players,
            scaleOffset,
            colorHex,
            alphaVal,
            sizeMultiplier,
            canvasLineWidth,
            dashed,
            urgent
        ) {
            var ctx = this.ctx;
            if (!ctx || !players || !players.length) return false;
            /* on the canvas layer: the food stays on it too (drawFood). Not on a PixiJS stand-in
             * context (drawHelpers through _lmPixiWith): that layer lies under the food layer */
            var Cx = this._lmPxCtxC;
            if (!Cx || !(ctx instanceof Cx)) this._lmFoodUnder = true;
            var mult = this._lmOverlayPositive(sizeMultiplier, 1.0);
            var lw = this._lmOverlayPositive(canvasLineWidth, 4.0);
            var alpha = alphaVal == null ? 0.75 : Number(alphaVal);
            if (!Number.isFinite(alpha)) alpha = 0.75;
            var offset = Number(scaleOffset) || 0;
            var base = Math.max(0, Math.min(1, alpha)), hot = 0;
            ctx.save();
            try {
                ctx.globalAlpha = base;
                ctx.strokeStyle = colorHex || '#ffffff';
                ctx.lineWidth = lw;
                if (dashed) ctx.setLineDash([15, 15]);
                /* urgent (the opponent rings): the ring of an approaching player in its own stronger
                 * alpha (_lmThreatAlpha, as the GL batch), stroked one by one after the others; so is a
                 * point of its own width or alpha (Music FX, #243: lmW, lmA as in _lmRingsPack) */
                for (var pass = 0; pass < 2 && (!pass || hot); pass++) {
                    if (!pass) ctx.beginPath();
                    for (var i = 0; i < players.length; i++) {
                        var pl = players[i];
                        if (!pl) continue;
                        var px = Number(pl.x), py = Number(pl.y), ps = Number(pl.size);
                        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(ps) || ps <= 0) continue;
                        var r = ps * mult + offset;
                        if (!Number.isFinite(r) || r <= 0) continue;
                        var own = pl as LmRingPoint & { lmW?: number; lmA?: number };
                        var ownW = typeof own.lmW === 'number' && own.lmW > 0 && own.lmW < Infinity ? own.lmW : 0;
                        var ownA = typeof own.lmA === 'number' ? (own.lmA > 0 ? (own.lmA < 1 ? own.lmA : 1) : 0) : -1;
                        var ua = urgent ? this._lmThreatAlpha(pl, base) : base;
                        if (ownA >= 0) ua = base * ownA;
                        var single = ua !== base || ownW > 0;
                        if (single !== (pass === 1)) { if (!pass) hot++; continue; }
                        if (ownA === 0) continue;
                        var rp = this.getLegendWorldAttachedRenderPoint(px, py, this._elMapPointA);
                        if (pass) { ctx.globalAlpha = ua; ctx.lineWidth = ownW > 0 ? ownW : lw; ctx.beginPath(); }
                        ctx.moveTo(rp.x + r, rp.y);
                        ctx.arc(rp.x, rp.y, r, 0, Math.PI * 2, false);
                        if (pass) ctx.stroke();
                    }
                    if (!pass) ctx.stroke();
                }
            } finally {
                ctx.restore();
            }
            return true;
        },
        /*
         * Multibox ring on Canvas2D (see lmMultiboxRing): a band ring.width wide
         * just inside the edge of a circle of this radius, in the current alpha.
         */
        strokeMultiboxRing(ctx, x, y, radius, ring) {
            if (!ctx || !ring || !(radius > 0) || !(ring.width > 0)) return;
            ctx.save();
            try {
                ctx.beginPath();
                ctx.arc(x, y, Math.max(0, radius - ring.width / 2), 0, 2 * Math.PI, false);
                ctx.lineWidth = ring.width;
                ctx.strokeStyle = ring.color;
                ctx.stroke();
            } finally {
                ctx.restore();
            }
        },
        /* GLSL of the multibox ring program: the PixiJS ring meshes (render-pixi-fx.js) */
        _lmGlslMbRing() {
            return {
                vs: `#version 300 es
                in vec2 a_unitPos;
                in vec2 a_center;
                in float a_radius;
                in float a_inner;
                in vec4 a_color;
                in float a_z;
                uniform vec2 u_viewCenter;
                uniform vec2 u_viewScale;
                out vec2 v_local;
                out float v_inner;
                out vec4 v_color;
                void main() {
                    v_local = a_unitPos;
                    v_inner = a_inner;
                    v_color = a_color;
                    vec2 worldPos = a_center + a_unitPos * a_radius;
                    vec2 clipPos = (worldPos - u_viewCenter) * u_viewScale;
                    gl_Position = vec4(clipPos.x, -clipPos.y, a_z, 1.0);
                }`,
                fs: `#version 300 es
                precision highp float;
                in vec2 v_local;
                in float v_inner;
                in vec4 v_color;
                out vec4 fragColor;
                void main() {
                    float d = length(v_local);
                    float aa = max(fwidth(d), 0.0005);
                    float outerA = 1.0 - smoothstep(1.0 - aa, 1.0, d);
                    float innerA = smoothstep(v_inner - aa, v_inner, d);
                    float a = outerA * innerA;
                    if (a < 0.001) discard;
                    fragColor = vec4(v_color.rgb, v_color.a * a);
                }`
            };
        },
        /*
         * Fill data with the multibox ring instances of the own cells drawn on the GPU this frame
         * (_webglRendered, _webglZ) for the PixiJS ring meshes. Returns the instance count.
         * Separate from the draw so it can be checked without a GL context.
         */
        buildWebGLMultiboxRingData(lists, data, max) {
            var count = 0;
            var scale = this.scale || 1;
            for (var l = 0; l < lists.length; l++) {
                var list = lists[l];
                if (!list) continue;
                for (var i = 0; i < list.length && count < max; i++) {
                    var cell = list[i];
                    if (!cell || !cell._webglRendered || cell.invisible === true) continue;
                    /* cell.draw strokes it on the overlay this frame, over its badge / effect */
                    if (this._lmLabelsOnFg(cell)) continue;
                    /* the text pass draws it over the cell's badge / effect (_lmGlRingOne) */
                    if (this._glSkinFrame > 0 && cell._lmFgOk === this._glSkinFrame) continue;
                    if (this._lmMbRingPut(cell, data, count * 9, scale)) count++;
                }
            }
            return count;
        },
        /* One ring instance (9 floats at o: x, y, radius, inner radius / radius, r, g, b, a, depth z)
         * of this GPU cell; false when it has no ring */
        _lmMbRingPut(cell, data, o, scale) {
            /* around the body as the cell batch draws it: eat pulse on the circles, not on
             * the jelly perimeters (Jelly physics on) */
            var radius = !cell._eatPulseTime || (defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid') ? cell.size : cell.size * this._lmEatPulseK(cell, Date.now());
            var ring = lmMultiboxRing(cell, radius, scale || this.scale || 1);
            if (!ring) return false;
            /* Expanding Land map deformation moves the body; same point as drawPixiRingsBatch */
            var point = this.getLegendWorldAttachedRenderPoint(cell.x, cell.y, this._elMapPointA);
            /* parsed once per ring colour, not per cell per frame */
            var cache = this._lmMbRingRgba || (this._lmMbRingRgba = {});
            var rgba = cache[ring.color];
            if (!rgba) {
                if (Object.keys(cache).length > 16) cache = this._lmMbRingRgba = {};
                rgba = cache[ring.color] = this.parseWebGLOverlayColor(ring.color, LM_MB_RING_DEFAULT_COLORS[ring.player]);
            }
            data[o] = point.x;
            data[o + 1] = point.y;
            data[o + 2] = radius;
            data[o + 3] = Math.max(0, 1 - ring.width / radius);
            data[o + 4] = rgba[0];
            data[o + 5] = rgba[1];
            data[o + 6] = rgba[2];
            data[o + 7] = rgba[3];
            data[o + 8] = cell._webglZ || 0.5;
            return true;
        },
        /*
         * Helper rings (opponent rings, split ranges): solid and dashed share validation,
         * culling and the instance fill; the PixiJS ring meshes draw them, else Canvas2D
         * (_lmGridRingsBatch).
         * urgent (the opponent rings only): each ring's alpha from its record (_lmThreatAlpha).
         */
        drawPixiRingsBatch(
            players,
            scaleOffset,
            colorHex,
            alphaVal,
            sizeMultiplier,
            canvasLineWidth,
            urgent
        ) {
            return this._lmGridRingsBatch(false, players, scaleOffset, colorHex, alphaVal, sizeMultiplier, canvasLineWidth, urgent);
        },
        /*
         * The alpha of an opponent ring (GPU rings, their Canvas2D fallback and the Canvas2D
         * bubbles alike): a player that its observed speed brings into split reach of an own piece
         * within the horizon (LM.compareCells' record: threatLevel 2, motionConfidence > 0) up to
         * full alpha by that trust; any other one (unknown speed, standing, moving away) the
         * base alpha as before, never less. Same ring, same place: only its strength.
         */
        _lmThreatAlpha(rec, alpha) {
            var c = rec.motionConfidence || 0;
            return (rec.threatLevel || 0) >= 2 && c > 0 ? alpha + (1 - alpha) * Math.min(1, c) : alpha;
        },
        drawPixiDashedRingsBatch(
            players,
            scaleOffset,
            colorHex,
            alphaVal,
            sizeMultiplier,
            canvasLineWidth
        ) {
            return this._lmGridRingsBatch(true, players, scaleOffset, colorHex, alphaVal, sizeMultiplier, canvasLineWidth);
        },
        _lmGridRingsBatch(
            dashed,
            players,
            scaleOffset,
            colorHex,
            alphaVal,
            sizeMultiplier,
            canvasLineWidth,
            urgent
        ) {
            /* the PixiJS ring meshes (render-pixi-world.js) */
            if (this._lmPixi && this._lmPixi['rings'] && this._lmPixiActive()) {
                return this.drawPixiRings(dashed, players, scaleOffset, colorHex, alphaVal, sizeMultiplier, canvasLineWidth, urgent);
            }
            /* the canvas backend, a PixiJS stage without ring meshes, or the Canvas2D painters */
            return this._drawCanvasRingsFallback(
                players, scaleOffset, colorHex, alphaVal,
                sizeMultiplier, canvasLineWidth, dashed, urgent
            );
        },
        /* The line/ring overlay alpha policy (not a generic colour or skin alpha): null, missing
         * or not finite gives 0.75, otherwise the number clamped to 0..1. */
        _lmOverlayAlpha(value) {
            var n = value == null ? 0.75 : Number(value);
            if (!Number.isFinite(n)) n = 0.75;
            return Math.max(0, Math.min(1, n));
        },
        /* The positive overlay geometry parameter policy (ring size multiplier, line width): the
         * number when finite and above 0, else the caller's own strictly positive default. */
        _lmOverlayPositive(value, fallback) {
            var n = value == null ? fallback : Number(value);
            return Number.isFinite(n) && n > 0 ? n : fallback;
        },
        /* The instance writer of the helper ring batch (8 floats per ring: centre, outer radius,
         * colour and alpha, thickness / outer radius) into data, at most max: the count, -1 without a
         * usable view. Used by drawPixiRings (the PixiJS ring meshes). */
        _lmRingsPack(data, max, players, scaleOffset, colorHex, alphaVal, sizeMultiplier, canvasLineWidth, urgent, dashed) {
            var count =
                0;
            var sizeMultiplierValue = this._lmOverlayPositive(sizeMultiplier, 1.0);
            /*
             * Old draw2Circles (dashed) used lineWidth = 2 * width;
             * width was normally 4, therefore 8.
             */
            var defaultLineWidth =
                dashed ? 8.0 : 4.0;
            var lineWidth = this._lmOverlayPositive(canvasLineWidth, defaultLineWidth);
            var alpha = this._lmOverlayAlpha(alphaVal);
            var color =
                this.parseWebGLOverlayColor(
                    colorHex,
                    '#ffffff'
                );
            /* the colour's own alpha (#RGBA, #RRGGBBAA, rgba()), once, times the batch alpha, as the
             * Canvas fallback's strokeStyle draws it (_lmPixiRgba; parseWebGLOverlayColor is RGB only,
             * #276 A2-GFX-06b); a colour it cannot read is opaque, as its RGB fallback */
            var cssRgba = this._lmPixiRgba(colorHex);
            var colorA = cssRgba ? cssRgba[3]! : 1;
            var viewScale = Number(this.scale), width = Number(this.canvasWidth), height = Number(this.canvasHeight);
            if (!this._lmGridGlView(viewScale, width, height)) {
                return -1;
            }
            var halfW =
                width /
                viewScale /
                2 +
                500;
            var halfH =
                height /
                viewScale /
                2 +
                500;
            var minX =
                this.camX -
                halfW;
            var maxX =
                this.camX +
                halfW;
            var minY =
                this.camY -
                halfH;
            var maxY =
                this.camY +
                halfH;
            for (
                var i = 0;
                i < players.length;
                i++
            ) {
                var player =
                    players[i];
                if (!player) {
                    continue;
                }
                var x =
                    Number(
                        player.x
                    );
                var y =
                    Number(
                        player.y
                    );
                var cellRadius =
                    Number(
                        player.size
                    );
                if (
                    !Number.isFinite(x) ||
                    !Number.isFinite(y) ||
                    !Number.isFinite(cellRadius) ||
                    cellRadius <= 0
                ) {
                    continue;
                }
                /* EXPANDING LAND — deform render center (jelly ON = no-op) */
                var ringRenderPoint =
                    this.getLegendWorldAttachedRenderPoint(
                        x, y, this._elMapPointA
                    );
                x = ringRenderPoint.x;
                y = ringRenderPoint.y;
                var pathRadius =
                    cellRadius *
                    sizeMultiplierValue +
                    (
                        Number(
                            scaleOffset
                        ) ||
                        0
                    );
                if (
                    !Number.isFinite(
                        pathRadius
                    ) ||
                    pathRadius <= 0
                ) {
                    continue;
                }
                /* a point of its own width and alpha (Music FX, #243: lmW world units, lmA 0..1 times the batch alpha) */
                var own = player as LmRingPoint & { lmW?: number; lmA?: number };
                var pointWidth = typeof own.lmW === 'number' && own.lmW > 0 && own.lmW < Infinity ? own.lmW : lineWidth;
                var pointAlpha = typeof own.lmA === 'number' ? (own.lmA > 0 ? (own.lmA < 1 ? own.lmA : 1) : 0) : 1;
                /*
                 * Canvas strokes were centered on pathRadius.
                 */
                var outerRadius =
                    pathRadius +
                    pointWidth *
                    0.5;
                if (
                    x + outerRadius < minX ||
                    x - outerRadius > maxX ||
                    y + outerRadius < minY ||
                    y - outerRadius > maxY
                ) {
                    continue;
                }
                if (
                    count >= max
                ) {
                    break; /* the cap: the first 5000 rings are drawn, not none */
                }
                var index =
                    count *
                    8;
                data[index] =
                    x;
                data[index + 1] =
                    y;
                data[index + 2] =
                    outerRadius;
                data[index + 3] =
                    color[0];
                data[index + 4] =
                    color[1];
                data[index + 5] =
                    color[2];
                data[index + 6] =
                    colorA *
                    (urgent ? this._lmThreatAlpha(player, alpha) : alpha) * pointAlpha;
                data[index + 7] =
                    Math.max(
                        0.0001,
                        Math.min(
                            0.95,
                            pointWidth /
                            outerRadius
                        )
                    );
                count++;
            }
            return count;
        },
        /* The bubble instances of the PixiJS bubble mesh (drawPixiBubbleBatchCursor; 9 floats:
         * centre, radius, gradient direction, colour) into data, at most max: the count. */
        _lmBubblePack(players, cursorX, cursorY, colorHex, alphaVal, data, max) {
            var count = 0;
            var viewScale = this.scale || 1;
            var halfW = (this.canvasWidth / viewScale / 2) + 500;
            var halfH = (this.canvasHeight / viewScale / 2) + 500;
            var minX = this.camX - halfW, maxX = this.camX + halfW;
            var minY = this.camY - halfH, maxY = this.camY + halfH;
            /* a black setting stays black (parseInt || white drew it white), also rgb() and names */
            var cInt = this._lmGlColorInt(colorHex || '#ffffff');
            if (cInt < 0) cInt = 0xffffff;
            var rR = ((cInt >> 16) & 255) / 255;
            var rG = ((cInt >> 8) & 255) / 255;
            var rB = (cInt & 255) / 255;
            var rA = alphaVal || 0.75;
            for (var i = 0; i < players.length && count < max; i++) {
                var t = players[i];
                if (!t) continue;
                var bubbleR = t.size / 3;
                var offset = t.size - bubbleR;
                // drawBCursorTracking uses atan2(dy, dx) + PI/2
                var dx = cursorX - t.x;
                var dy = cursorY - t.y;
                var rad = Math.atan2(dy, dx) + 1.5707963267948966;
                var sinR = Math.sin(rad), cosR = Math.cos(rad);
                // Bubble center: translate(t.x,t.y) then rotate(rad) then offset (0, -(size-r))
                // In world space: bx = t.x + sin(rad)*offset, by = t.y - cos(rad)*offset
                var bx = t.x + sinR * offset;
                var by = t.y - cosR * offset;
                if (bx + bubbleR < minX || bx - bubbleR > maxX || by + bubbleR < minY || by - bubbleR > maxY) continue;
                /* EXPANDING LAND — deform cursor-bubble center (jelly ON = no-op) */
                var bubblePtB = this.getLegendWorldAttachedRenderPoint(bx, by, this._elMapPointA);
                bx = bubblePtB.x;
                by = bubblePtB.y;
                var idx = count * 9;
                data[idx] = bx;
                data[idx + 1] = by;
                data[idx + 2] = bubbleR;
                data[idx + 3] = sinR;
                data[idx + 4] = -cosR;
                data[idx + 5] = rR;
                data[idx + 6] = rG;
                data[idx + 7] = rB;
                data[idx + 8] = rA;
                count++;
            }
            return count;
        },
        /* The gradient bubbles of cursor tracking (direction toward the cursor, not the stored
         * targetX/Y) as the PixiJS bubble mesh (render-pixi-fx.js). false: Canvas2D draws them */
        drawPixiBubbleBatchCursor(players, cursorX, cursorY, colorHex, alphaVal) {
            if (!this._lmPixi) return false;
            return !!(players && players.length) && this.drawPixiBubbles(players, cursorX, cursorY, colorHex, alphaVal);
        },
        /* The line instances of the PixiJS line mesh (drawPixiLineBatch; 8 floats: start, end,
         * colour) into data, at most max: the count, -1 when there are more lines than that (the
         * batch is not drawn). */
        _lmLinePack(players, cursorX, cursorY, colorHex, alphaVal, data, max) {
            var count = 0;
            var color =
                this.parseWebGLOverlayColor(
                    colorHex,
                    "#ffffff"
                );
            var alpha = this._lmOverlayAlpha(alphaVal);
            for (
                var i = 0;
                i < players.length;
                i++
            ) {
                var player =
                    players[i];
                if (!player) {
                    continue;
                }
                if (count >= max) {
                    return -1;
                }
                /* EXPANDING LAND — deform both endpoints (jelly ON = no-op) */
                var lineStartPt =
                    this.getLegendWorldAttachedRenderPoint(
                        player.x, player.y, this._elMapPointA
                    );
                var lineEndPt =
                    this.getLegendWorldAttachedRenderPoint(
                        cursorX, cursorY, this._elMapPointB
                    );
                var index =
                    count * 8;
                data[index] =
                    lineStartPt.x;
                data[index + 1] =
                    lineStartPt.y;
                data[index + 2] =
                    lineEndPt.x;
                data[index + 3] =
                    lineEndPt.y;
                data[index + 4] =
                    color[0];
                data[index + 5] =
                    color[1];
                data[index + 6] =
                    color[2];
                data[index + 7] =
                    color[3] *
                    alpha;
                count++;
            }
            return count;
        },
        drawPixiLineBatch(
            players,
            cursorX,
            cursorY,
            colorHex,
            alphaVal,
            lineWidth
        ) {
            /* the PixiJS line mesh (render-pixi-fx.js); false: Canvas2D draws the lines */
            if (!this._lmPixi) return false;
            return !!(players && players.length) && this.drawPixiLines(players, cursorX, cursorY, colorHex, alphaVal, lineWidth);
        },
        /* ===== Label rasters of the PixiJS label meshes =====
         * Nick / mass / chat text is drawn on an offscreen Canvas2D and kept in the label atlas
         * (render-pixi-label-atlas.js) or in a PixiJS texture of its own (_lmPixiTextOwnPut); the PixiJS
         * label layer draws it at the cell's depth (render-pixi-text.js). */
        getOrCreateTextTexture(text, font, fillStyle, strokeStyle, strokeWidth, memo) {
            if (!this._lmTextOk()) return null;
            /* memo (an object kept by the caller, e.g. per cell) holds the last key: the key is
             * built only when one of its parts changed, not on every frame */
            var cacheKey, rev = window._lmFontRev || 0;
            if (memo && memo.text === text && memo.font === font && memo.fill === fillStyle && memo.stroke === strokeStyle && memo.sw === strokeWidth && memo.rev === rev) {
                cacheKey = memo.key;
            } else {
                cacheKey = this._lmTextKey(text, font, fillStyle, strokeStyle, strokeWidth, rev);
                if (memo) {
                    memo.text = text;
                    memo.font = font;
                    memo.fill = fillStyle;
                    memo.stroke = strokeStyle;
                    memo.sw = strokeWidth;
                    memo.rev = rev;
                    memo.key = cacheKey;
                }
            }
            return this._lmTextCached(cacheKey, null, text, font, fillStyle, strokeStyle, strokeWidth);
        },
        /* The glTextCache key of a text raster. A raster of an older font revision (a fallback
         * font, runtime-globals.js) is not taken for a newer one: the revision leads the key once
         * fonts have loaded. */
        _lmTextKey(text: string, font: string, fillStyle: string, strokeStyle: string | null, strokeWidth: number, rev: number): string {
            return (rev ? rev + '\u0000' : '') + text + '|' + font + '|' + fillStyle + '|' + (strokeStyle || '') + '|' + (strokeWidth || 0);
        },
        /* A nick label's raster (getOrCreateTextTexture with the cell's memo), px its raster font
         * size (font is _lmNickFont(weight, px, family)), kept in memo.px with the key. A zoom past
         * a size step (power-of-1.125 buckets) or a font revision makes a new raster for every nick on the screen in one frame: those rasters
         * share a per-frame budget of 2 ms (_lmNickSpent, reset with the mass budget in
         * _lmTextFrameBegin). Past it, a nick whose text and colours are unchanged and whose last
         * raster is still in the cache keeps that raster for this frame (drawn at the same world
         * height, by its own raster size, memo.px; counted in _lmNickDeferred, as _lmMassDeferred);
         * the memo keeps the old key, so a later frame makes the new one. Only a raster of the same
         * weight and family at another size: a nick without one (new, renamed, recoloured, another
         * font chosen, a newer font revision, another stroke) is always made at once (never missing).
         * swK: the stroke factor strokeWidth came from (strokeWidth = ~~(px * 0.1 * swK), 0: no
         * stroke); without it only a raster of the same stroke width is kept. */
        _lmNickTexture(text: string, font: string, fillStyle: string, strokeStyle: string | null, strokeWidth: number, memo: LmTextMemo, px: number, weight: number | string, family: string, swK?: number): LmTextEntry | null {
            var rev = window._lmFontRev || 0;
            if (memo.text === text && memo.font === font && memo.fill === fillStyle && memo.stroke === strokeStyle && memo.sw === strokeWidth && memo.rev === rev) {
                return this.getOrCreateTextTexture(text, font, fillStyle, strokeStyle, strokeWidth, memo);
            }
            var cache = this.glTextCache;
            var key = this._lmTextKey(text, font, fillStyle, strokeStyle, strokeWidth, rev);
            var e = cache ? cache.get(key) : undefined;
            var miss = !e || (!e.tex && (!e.slot || e.slot.freed));
            var mpx = memo.px || 0;
            /* #256: while the zoom glides (_lmZoomMoving, setScale) a raster one size step away
             * (ratio under 1.2: the neighbouring power-of-1.125 bucket, never two) is kept too, so a
             * wheel zoom or its reversal rasterises every nick on screen about half as often; the size
             * it settles at is made as soon as the glide ends (within the same 2 ms budget) */
            var over = (this._lmNickSpent || 0) >= 2;
            var hold = over || (!!this._lmZoomMoving && mpx > 0 && px < mpx * 1.2 && mpx < px * 1.2);
            /* #256 PERF256-R01: only a raster of the current font revision and of the stroke the
             * current policy gives its own size (swK: the caller's stroke factor, 0 with the stroke
             * off; the width drawTxt takes, ~~(size * 0.1 * swK)) is kept, over budget too: a font
             * that loaded since or a stroke turned off or rescaled is made at once */
            var swHeld = swK === undefined ? strokeWidth : swK ? ~~(mpx * 0.1 * swK) : 0;
            if (miss && cache && memo.key && mpx > 0 && memo.text === text && memo.fill === fillStyle && memo.stroke === strokeStyle &&
                memo.rev === rev && memo.sw === swHeld &&
                hold && memo.font === this._lmNickFont(weight, mpx, family)) {
                var prev = cache.get(memo.key);
                if (prev && (prev.tex || (prev.slot && !prev.slot.freed))) {
                    if (over) this._lmNickDeferred = (this._lmNickDeferred || 0) + 1;
                    else this._lmNickHeld = (this._lmNickHeld || 0) + 1;
                    /* a hit: its frame and LRU place are kept, as any drawn label's */
                    return this._lmTextCached(memo.key, null, text, memo.font || font, fillStyle, strokeStyle, memo.sw);
                }
            }
            var nickId = (rev ? rev + '\u0000' : '') + text + '|' + weight + '|' + family + '|' + fillStyle + '|' + (strokeStyle || '') + '|' + (swK === undefined ? 'w' + strokeWidth : swK);
            var latestMap = this._lmNickLatest;
            if (miss && (this._lmNickSpent || 0) >= 4 && cache && latestMap) {
                var shared = latestMap.get(nickId);
                if (shared && px < shared.px * 1.5 && shared.px < px * 1.5) {
                    var sharedEntry = cache.get(shared.key);
                    if (sharedEntry && (sharedEntry.tex || (sharedEntry.slot && !sharedEntry.slot.freed))) {
                        this._lmNickDeferred = (this._lmNickDeferred || 0) + 1;
                        memo.text = text;
                        memo.font = shared.font;
                        memo.fill = fillStyle;
                        memo.stroke = strokeStyle;
                        memo.sw = shared.sw;
                        memo.rev = rev;
                        memo.key = shared.key;
                        memo.px = shared.px;
                        return this._lmTextCached(shared.key, null, text, shared.font, fillStyle, strokeStyle, shared.sw);
                    }
                    latestMap.delete(nickId);
                }
            }
            var t0 = miss ? lmClockMs() : 0;
            var out = this.getOrCreateTextTexture(text, font, fillStyle, strokeStyle, strokeWidth, memo);
            if (memo.key === key) {
                memo.px = px;
                if (out) {
                    if (!latestMap) latestMap = this._lmNickLatest = new Map();
                    latestMap.delete(nickId);
                    latestMap.set(nickId, { key: key, font: font, sw: memo.sw, px: px });
                    var maxLatest = (this.glTextCacheMaxSize || 512) * 2;
                    while (latestMap.size > maxLatest) {
                        var oldest = latestMap.keys().next();
                        if (oldest.done) break;
                        latestMap.delete(oldest.value);
                    }
                }
            }
            if (miss) this._lmNickSpent = (this._lmNickSpent || 0) + (lmClockMs() - t0);
            return out;
        },
        /* nick font strings by pixel size, made once per size while weight and family stay
         * (the family with the fallbacks of the Canvas2D label, lmLabelFamily) */
        _lmNickFont(weight, px, family) {
            var m = this._lmNickFonts;
            if (!m || this._lmNickFontW !== weight || this._lmNickFontF !== family) {
                m = this._lmNickFonts = new Map();
                this._lmNickFontW = weight;
                this._lmNickFontF = family;
            }
            var f = m.get(px);
            if (f === undefined) {
                f = weight + ' ' + px + 'px ' + lmLabelFamily(family);
                m.set(px, f);
            }
            return f;
        },
        /* The text cache entry of cacheKey; on a miss made from src (an image or canvas of a
         * mark, _lmRasterImage) or else from the text (_lmRasterText). premul: a text raster kept
         * with premultiplied texels as a mark's (PixiJS: the stand-in context's text,
         * filtered as Canvas2D filters it) */
        _lmTextCached(cacheKey, src, text, font, fillStyle, strokeStyle, strokeWidth, premul) {
            var cached = this.glTextCache.get(cacheKey);
            if (cached && !cached.tex && (!cached.slot || cached.slot.freed)) {
                this._lmTextRelease(cached);
                this.glTextCache.delete(cacheKey);
                this._lmTextBytes = Math.max(0, (this._lmTextBytes || 0) - (cached.bytes || 0));
                cached = undefined;
            }
            var now = Date.now();
            var frame = this._lmTextFrame || 0;
            if (cached) {
                cached.lastUsed = now;
                /* textures drawn per frame: below the cache size, some can be trimmed */
                if (cached.frame !== frame) this._lmTextTouched = (this._lmTextTouched || 0) + 1;
                cached.frame = frame;
                /* Map keeps insertion order: re-insert on hit so the first
                 * key is always the least recently used (O(1) eviction). */
                this.glTextCache.delete(cacheKey);
                this.glTextCache.set(cacheKey, cached);
                if (cached.tex) this._lmTextAdopt(cached);
                return cached;
            }
            /* without src the caller passes the text form: text, font and fillStyle are given */
            /* text in the text pass: on the atlas's staging canvas (_lmTextStageAt); premul FX text
             * bypasses the straight-alpha stage so representation is never mixed */
            var size = src ? this._lmRasterImage(src) : this._lmRasterText(((text) as string), ((font) as string), ((fillStyle) as string), strokeStyle, strokeWidth,
                this._lmTextBatchOn && !premul ? this._lmTextAtlasGet() : null);
            if (!size) return null;
            var w = size[0], h = size[1];
            /* in the label atlas, or its own texture (_lmTextStore); an image of a mark with
             * premultiplied texels (filtered as Canvas2D draws it scaled) */
            var entry = { tex: null, slot: null, w: 0, h: 0, lastUsed: now, bytes: w * h * 4, frame: frame, premul: !!(src || premul) };
            this._lmUpPremul = entry.premul;
            var stored = false;
            try {
                stored = this._lmTextStore(entry, w, h, size);
            } finally {
                this._lmUpPremul = false;
            }
            if (!stored || (!entry.slot && !entry.tex)) {
                if (this._lmPixi) this._lmPixiTextMiss = true;
                return null;
            }
            entry.w = w;
            entry.h = h;
            this._lmTextTouched = (this._lmTextTouched || 0) + 1;
            this.glTextCache.set(cacheKey, entry);
            this._lmTextBytes = (this._lmTextBytes || 0) + entry.bytes;
            /* Evict the least recently used entries until the cache is back within its count
             * and byte limits (lmTextCacheEvict), keeping those drawn in this or the last frame */
            var budget = this._lmTextBudget || (this._lmTextBudget = lmTextTexBudget(window.navigator && Number(window.navigator.deviceMemory)));
            var drop = lmTextCacheEvict(this.glTextCache, this._lmTextBytes, this.glTextCacheMaxSize, budget, this._lmTextFrame ? frame - 1 : Infinity);
            for (var i = 0; i < drop.length; i++) {
                var old = this.glTextCache.get(drop[i]);
                if (!old || drop[i] === cacheKey) continue;
                this._lmTextRelease(old);
                this._lmTextBytes -= old.bytes || 0;
                this.glTextCache.delete(drop[i]);
            }
            return entry;
        },
        /*
         * ===== Label atlas (nick and mass textures in one texture array) =====
         * Pages of 2048 x 1024 (every text raster fits: _lmRasterText clamps to 2048 x 512), at most
         * twice the text + mass byte budgets in pages; a label that finds no room keeps its own
         * texture and is drawn on its own, in its place in the order (drawPixiTextQuad).
         */
    });
    window._lmCore_render_pixi_shape_pack = true;
})();
