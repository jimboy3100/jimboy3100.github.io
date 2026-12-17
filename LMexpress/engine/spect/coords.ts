// @ts-check
/* coords.js — the coordinate contract of every Spect connection (LM_WORLD_SIZE, lmRawToWorld,
 * lmWorldToRaw, the main connection's centre and scale, the Rotate Map flip and the snapshot
 * transforms lmXfFwd / lmXfInv; since #253 RC-06 also the camera projection and the map circle, all in
 * class LmCoordSpaces, instance lmCoords), moved from LMexpress/engine/spect.js (#80). play.html
 * loads it right before spect.js. The main client (window.legendmod) is read only when a
 * function is called, never while this file loads.
 */

/*
 * ═══ Coordinates: one transform per connection ═══
 *
 * Every agar.io connection has its own raw frame: its own offset, per axis possibly a
 * mirror of the main connection's, and per axis its own scale (live captures: full
 * borders 14073..14211 wide and 14072..14199 high; the same pellet sits at the same
 * fraction of each connection's border to ~1 unit; sizes are not scaled). All of them
 * share one world frame (map centre = 0, the main connection's orientation, the full map
 * LM_WORLD_SIZE wide and high, edge to edge):
 *
 *     world = s * k * (raw - C) + d          raw = C + s * (world - d) / k
 *
 * C = exact centre of the connection's full-map border (opcode 64; spect.mapOffsetX = -C),
 * k = LM_WORLD_SIZE / that border's width (height for y; spect._lmKX/_lmKY; 1 on private
 * servers and Expanding Land), s = +1 / -1 per axis (spect.fixX/fixY), d = residual
 * verified on shared food (spect.fix3x/fix3y; with C and k exact it stays 0 and the food
 * check only verifies it). Only the full border counts: agar.io sends it twice at the
 * handshake, then view-rect borders (~4250 x 2560) to playing connections, which never
 * set C or k. The main client keeps its cells in its own raw frame (main frame =
 * C_main + world / k_main, LM._lmBorderCX/CY/KX/KY) and Rotate Map is a separate display
 * flip on top (LM.translateX/Y),
 * so raw and world values are never flipped, rounded or snapped. Every incoming
 * coordinate (cells, food, top players, view) goes through rawToWorld and every outgoing
 * one (mouse, multibox movement, spectator targets) through worldToRaw, rounded to the
 * integer the server reads only when it is sent.
 */
var LM_WORLD_SIZE = 14142.135623730952;
/** raw -> world on one axis (the contract above)
 * @param {number} raw @param {number} c @param {number} s @param {number} d @param {number} k @returns {number} */
function lmRawToWorld(raw: number, c: number, s: number, d: number, k: number): number { return s * k * (raw - c) + d; }
/** world -> raw on one axis
 * @param {number} world @param {number} c @param {number} s @param {number} d @param {number} k @returns {number} */
function lmWorldToRaw(world: number, c: number, s: number, d: number, k: number): number { return c + s * (world - d) / k; }
/*
 * ═══ The coordinate spaces and their converter (#253 RC-06) ═══
 *
 * One object, lmCoords (class LmCoordSpaces), converts between the spaces of coords.d.ts:
 * RawCoord (a connection's server frame), WorldCoord (the shared map-centred world above), DisplayCoord
 * (what the main client draws in: its raw frame with the Rotate Map flip on top: cell.x, LM.viewX, the
 * cursor), ScreenPx (CSS px of the page) and MinimapPx. Every connection's fast path (Spect getX / getY)
 * and its snapshot (lmXfFwd / lmXfInv) take the main frame from it (one derivation), the camera's projection both ways (lmWorldToScreen, the cursor of
 * getCursorPosition), the map circle of World Spectate's pan (render-frame.js setView, the minimap click)
 * and Rotate Map's reflection go through it. The spaces are compile-time brands only: plain numbers at
 * run time, no wrapper object and no allocation per call. The functions below the class are the old
 * globals, kept as thin wrappers for every caller and script that names them. A var (not a class
 * declaration): this file may run again over a page that has it (a second copy of the script).
 */
var LmCoordSpaces = class LmCoordSpaces {
    /* the frame camera lmViewCamera fills, kept between calls (the projection runs per frame: no allocation) */
    private readonly cam: LmViewCamera;
    /* the clamped point of the pan methods (per frame: no allocation) */
    private readonly panPt: { x: number, y: number };
    /* the border mapCircleClamp reads (mapBounds), kept between calls */
    private readonly bnd: LmMapBounds;
    constructor() {
        this.cam = { x: 0 as DisplayCoord, y: 0 as DisplayCoord, scale: 1, w: 0 as ScreenPx, h: 0 as ScreenPx };
        this.panPt = { x: 0, y: 0 };
        this.bnd = { minX: 0 as DisplayCoord, maxX: 0 as DisplayCoord, minY: 0 as DisplayCoord, maxY: 0 as DisplayCoord };
    }
    /** #266 FX-MB-19: the one border rule of every connection (the main client's _lmBorderValid, a unit's or
     * tile's _lmAcceptBorder and setMapOffset): four finite numbers with max at least 1 above min on both
     * axes, a finite span (-1e308 .. 1e308 is four finite numbers whose span is Infinity: a frame of scale 0)
     * and a finite centre (-1e308 .. -9.7e307: min + max is -Infinity, the offset, the camera and every cell
     * at Infinity). A reversed border (min > max) is no border either.
     * @param {number} l @param {number} t @param {number} r @param {number} b @returns {boolean} */
    borderValid(l: number, t: number, r: number, b: number): boolean {
        return Number.isFinite(l) && Number.isFinite(t) && Number.isFinite(r) && Number.isFinite(b) &&
            r - l >= 1 && b - t >= 1 && r - l < Infinity && b - t < Infinity &&
            Number.isFinite(l + r) && Number.isFinite(t + b);
    }
    /** #305: the existing physical-border snapshot, only when it belongs to this connection
     * and still describes the rectangle being rendered. A fixed flag alone is insufficient. */
    confirmedPhysicalBorder(LM: LmConnection): LmMapBorder | null {
        if (!LM.mapOffsetFixed || typeof LM._lmFullBorderNow !== 'function') return null;
        var b = LM._lmFullBorderNow();
        if (!b || b.minX !== LM.mapMinX || b.minY !== LM.mapMinY ||
            b.maxX !== LM.mapMaxX || b.maxY !== LM.mapMaxY ||
            !this.borderValid(b.minX, b.minY, b.maxX, b.maxY)) return null;
        return b;
    }
    /** the main connection's border centre on an axis (its raw frame); an older core: its mapOffsetX
     * @param {number} axis 0: x, 1: y @returns {RawCoord} */
    mainCentre(axis: number): RawCoord {
        var lm = window.legendmod;
        if (lm.isLegendWorld || lm.serverType === 'expandingland') {
            var lo = axis ? lm.mapMinY : lm.mapMinX, hi = axis ? lm.mapMaxY : lm.mapMaxX;
            if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) return ((lo + hi) / 2) as RawCoord;
        }
        var c = axis ? lm._lmBorderCY : lm._lmBorderCX;
        return (typeof c === 'number' && Number.isFinite(c) ? c : -(axis ? lm.mapOffsetY : lm.mapOffsetX)) as RawCoord;
    }
    /** the main connection's scale k (world units per raw unit); 1 when unknown (older core, private,
     * Expanding Land) @param {number} axis @returns {number} */
    mainScale(axis: number): number {
        var lm = window.legendmod;
        if (lm.isLegendWorld || lm.serverType === 'expandingland') return 1;
        var k = axis ? lm._lmBorderKY : lm._lmBorderKX;
        return typeof k === 'number' && Number.isFinite(k) && k > 0 ? k : 1;
    }
    /** Rotate Map (ROOT-A09-07): the reflection of an absolute position on an axis while the map is turned
     * on it (self-inverse: the main frame <-> what is drawn). A vector (a velocity, an offset) only changes
     * its sign: flipVector. @param {number} v @param {number} axis @returns {number} */
    displayFlip(v: number, axis: number): number {
        var lm = window.legendmod;
        var vec = lm && lm.vector && lm.vector[lm.vnr];
        if (!vec || !vec[axis]) return v;
        return this.reflect(v, axis);
    }
    /** the reflection across the map on an axis whatever the turn now (LM.translateX / translateY): what a
     * turn of Rotate Map does to every absolute position stored in the drawn frame
     * @param {number} v @param {number} axis @returns {number} */
    reflect(v: number, axis: number): number {
        var lm = window.legendmod;
        return axis ? lm.mapMaxY - (v - lm.mapMinY) : lm.mapMaxX - (v - lm.mapMinX);
    }
    /** ROOT-A09-07: Rotate Map turned the map on x (fx) and / or y (fy): a drawn cell's stored positions (now,
     * target, old, the interpolation's start) reflected on that axis and its extrapolation velocity's sign
     * turned (a vector, not a position). The one reflection of a live and a removed cell (app-ppv7.js
     * _retranslateAllOnFlip). @param {LmCell} c @param {boolean} fx @param {boolean} fy */
    reflectCell(c: LmCell, fx: boolean, fy: boolean): void {
        if (fx) {
            if (c.x != null) c.x = this.reflect(c.x, 0);
            if (c.targetX != null) c.targetX = this.reflect(c.targetX, 0);
            if (c.oldX != null) c.oldX = this.reflect(c.oldX, 0);
            if (c._lmVX) c._lmVX = this.flipVector(c._lmVX, true);
            if (c.startX != null) c.startX = this.reflect(c.startX, 0);
        }
        if (fy) {
            if (c.y != null) c.y = this.reflect(c.y, 1);
            if (c.targetY != null) c.targetY = this.reflect(c.targetY, 1);
            if (c.oldY != null) c.oldY = this.reflect(c.oldY, 1);
            if (c._lmVY) c._lmVY = this.flipVector(c._lmVY, true);
            if (c.startY != null) c.startY = this.reflect(c.startY, 1);
        }
    }
    /** ROOT-A09-07: the same turn for a point of the drawn frame (a ghost cell, a predicted one, a jelly point)
     * @param {{ x?: number | null, y?: number | null }} p @param {boolean} fx @param {boolean} fy */
    reflectPoint(p: { x?: number | null, y?: number | null }, fx: boolean, fy: boolean): void {
        if (fx && p.x != null) p.x = this.reflect(p.x, 0);
        if (fy && p.y != null) p.y = this.reflect(p.y, 1);
    }
    /** a vector on an axis the reflection turned (flipped: that axis changed): its sign, nothing else
     * @param {number} v @param {boolean} flipped @returns {number} */
    flipVector(v: number, flipped: boolean): number {
        return flipped && v ? -v : v;
    }
    /** ROOT-A09-01: the camera of the frame on screen: the centre it was drawn around (drawRender.camX/Y; the
     * view centre LM.viewX/Y before the first frame; else 0), its scale (LM.viewScale; 1 when not a usable
     * number) and the logical viewport (LM.canvasWidth / Height, the window before the canvas is sized). DPR
     * and the quality scale change the backing pixels only, never this. The one camera both projections use.
     * @param {LmConnection} LM @returns {LmViewCamera} the converter's own record, filled again on each call */
    view(LM: LmConnection): LmViewCamera {
        var dr = window.drawRender, c = this.cam;
        c.scale = Number.isFinite(LM.viewScale) && Math.abs(LM.viewScale) > 0.000001 ? LM.viewScale : 1;
        c.x = (dr && Number.isFinite(dr.camX) ? dr.camX : Number.isFinite(LM.viewX) ? LM.viewX : 0) as DisplayCoord;
        c.y = (dr && Number.isFinite(dr.camY) ? dr.camY : Number.isFinite(LM.viewY) ? LM.viewY : 0) as DisplayCoord;
        c.w = (Number.isFinite(LM.canvasWidth) ? LM.canvasWidth : window.innerWidth) as ScreenPx;
        c.h = (Number.isFinite(LM.canvasHeight) ? LM.canvasHeight : window.innerHeight) as ScreenPx;
        return c;
    }
    /** ROOT-A09-01: a drawn point (DisplayCoord) -> page px, in place; a point that is not a number goes to the
     * screen centre (no place yet). The inverse of screenToDisplay.
     * @template {{ x?: number, y?: number }} T @param {LmConnection} LM @param {T} pt @returns {T} */
    displayToScreen<T extends { x?: number, y?: number }>(LM: LmConnection, pt: T): T {
        var c = this.view(LM);
        pt.x = Number.isFinite(pt.x) ? (/** @type {number} */ ((pt.x) as number) - c.x) * c.scale + c.w * 0.5 : c.w * 0.5;
        pt.y = Number.isFinite(pt.y) ? (/** @type {number} */ ((pt.y) as number) - c.y) * c.scale + c.h * 0.5 : c.h * 0.5;
        return pt;
    }
    /** ROOT-A09-01: page px (a mouse or touch point; none: the screen centre) -> the drawn point under it, into
     * out (x, y), with its offset from the screen centre in px (dx, dy: the scan trick's direction). The
     * inverse of displayToScreen. @param {LmConnection} LM @param {ScreenPx} sx @param {ScreenPx} sy
     * @param {LmScreenPick} out @returns {LmScreenPick} out */
    screenToDisplay(LM: LmConnection, sx: ScreenPx, sy: ScreenPx, out: LmScreenPick): LmScreenPick {
        var c = this.view(LM), hw = c.w * 0.5, hh = c.h * 0.5;
        out.dx = (Number.isFinite(sx) ? sx : hw) - hw;
        out.dy = (Number.isFinite(sy) ? sy : hh) - hh;
        out.x = (out.dx / c.scale + c.x) as DisplayCoord;
        out.y = (out.dy / c.scale + c.y) as DisplayCoord;
        return out;
    }
    /** ROOT-A09-04: a drawn point kept on the circular map (Expanding Land: its border's inscribed circle) for
     * World Spectate's pan: a point outside goes to the circle on its line from the centre, into out; false:
     * it is inside, or no border is known (out untouched). The one clamp of the pan (setView) and the
     * minimap click. @param {LmConnection} LM @param {number} x @param {number} y
     * @param {{ x: number, y: number }} out @returns {boolean} */
    mapCircleClamp(LM: LmConnection, x: number, y: number, out: { x: number, y: number }): boolean {
        var b = this.bnd;
        if (!this.mapBounds(LM, b)) return false;
        var mnX = b.minX, mxX = b.maxX, mnY = b.minY, mxY = b.maxY;
        var cx = (mnX + mxX) / 2, cy = (mnY + mxY) / 2, rad = Math.min(mxX - mnX, mxY - mnY) / 2;
        var dx = x - cx, dy = y - cy, dist = Math.sqrt(dx * dx + dy * dy);
        if (!(dist > rad && dist > 0)) return false;
        out.x = cx + dx * rad / dist;
        out.y = cy + dy * rad / dist;
        return true;
    }
    /*
     * A1-07: World Spectate's pan (LM._worldSpecPanX / Y: the camera's offset from the centre it pans around, in
     * the drawn frame). Its value is set here only: setView's mouse pan (panBy), the director's camera and the
     * minimap click (panTo), Rotate Map's turn (panFlip). A mode change (Spectate, Free Spectate, a spawn, a new
     * session or server: ws-actions, world-session, ws-client) sets it back to 0 together with the mode.
     */
    /** the mouse pan of one frame: the pan moved by (dx, dy), then kept on the map circle around (cx, cy), the
     * centre it pans around @param {LmConnection} LM @param {number} dx @param {number} dy @param {number} cx
     * @param {number} cy */
    panBy(LM: LmConnection, dx: number, dy: number, cx: number, cy: number): void {
        LM._worldSpecPanX += dx;
        LM._worldSpecPanY += dy;
        if (this.mapCircleClamp(LM, cx + LM._worldSpecPanX, cy + LM._worldSpecPanY, this.panPt)) {
            LM._worldSpecPanX = this.panPt.x - cx;
            LM._worldSpecPanY = this.panPt.y - cy;
        }
    }
    /** the camera to the drawn point (x, y): the pan from (cx, cy) to it; clamp: the point is kept on the map
     * circle first (the minimap click; the director's camera is taken as it is) @param {LmConnection} LM
     * @param {number} x @param {number} y @param {number} cx @param {number} cy @param {boolean} clamp */
    panTo(LM: LmConnection, x: number, y: number, cx: number, cy: number, clamp: boolean): void {
        LM._worldSpecPanX = x - cx;
        LM._worldSpecPanY = y - cy;
        if (clamp && this.mapCircleClamp(LM, x, y, this.panPt)) {
            LM._worldSpecPanX = this.panPt.x - cx;
            LM._worldSpecPanY = this.panPt.y - cy;
        }
    }
    /** Rotate Map turned the map on x (fx) and / or y (fy): the pan is a vector, so only its sign turns there
     * (translate(view + pan) = translate(view) - pan: the camera stays on the same place) @param {LmConnection} LM
     * @param {boolean} fx @param {boolean} fy */
    panFlip(LM: LmConnection, fx: boolean, fy: boolean): void {
        if (fx && Number.isFinite(LM._worldSpecPanX)) LM._worldSpecPanX = -LM._worldSpecPanX;
        if (fy && Number.isFinite(LM._worldSpecPanY)) LM._worldSpecPanY = -LM._worldSpecPanY;
    }
    /** #267: the main connection's map border in the drawn frame (LM.mapMinX .. mapMaxY), into out, when it is
     * known: four finite numbers, max above min on both axes. false: no border yet (out untouched). The one
     * test of the World Spectate clamp (mapCircleClamp) and the Replay Cinematic camera's bounds.
     * @param {LmConnection} LM @param {LmMapBounds} out @returns {boolean} */
    mapBounds(LM: LmConnection, out: LmMapBounds): boolean {
        var mnX = Number(LM.mapMinX), mxX = Number(LM.mapMaxX), mnY = Number(LM.mapMinY), mxY = Number(LM.mapMaxY);
        if (!(Number.isFinite(mnX) && Number.isFinite(mxX) && mxX > mnX && Number.isFinite(mnY) && Number.isFinite(mxY) && mxY > mnY)) return false;
        out.minX = mnX as DisplayCoord; out.maxX = mxX as DisplayCoord; out.minY = mnY as DisplayCoord; out.maxY = mxY as DisplayCoord;
        return true;
    }
    /** #267: the minimap's projection of the main connection (drawMiniMap and everything it draws, the team
     * drawings, the World Spectate minimap click): a drawn point x lands at (x + r) * n MinimapPx from the map
     * corner of the minimap (and y at (y + l) * n). r / l: the connection's offsets (ogario.mapOffsetX/Y, plus
     * LM.mapOffset off Expanding Land), n: side / LM.mapSize (0 without a map size). Into out; true when the
     * projection is usable (the offset fixed, a positive finite scale, finite offsets).
     * @param {LmConnection} LM @param {LmConnection} og the connection holding the offsets (ogario: the same object on the page)
     * @param {number} side the map's side in MinimapPx @param {LmMinimapFrame} out @returns {boolean} */
    minimapFrame(LM: LmConnection, og: LmConnection, side: number, out: LmMinimapFrame): boolean {
        var off = LM.isLegendWorld ? 0 : (LM.mapOffset || 0);
        out.n = LM.mapSize > 0 ? side / LM.mapSize : 0;
        out.r = og.mapOffsetX + off;
        out.l = og.mapOffsetY + off;
        return !!og.mapOffsetFixed && LM.mapSize > 0 && out.n > 0 && Number.isFinite(out.n) && Number.isFinite(out.r) && Number.isFinite(out.l);
    }
    /** #267: a minimap point (MinimapPx from the map corner) back to the drawn point under it, into out; the
     * inverse of minimapFrame's projection. @param {LmMinimapFrame} f @param {number} px @param {number} py
     * @param {{ x: number, y: number }} out @returns {{ x: number, y: number }} out */
    minimapToDisplay(f: LmMinimapFrame, px: number, py: number, out: { x: number, y: number }): { x: number, y: number } {
        out.x = px / f.n - f.r;
        out.y = py / f.n - f.l;
        return out;
    }
    /** #267: the camera the Replay recording sees (render-frame.js keeps it beside a Cinematic camera:
     * drawRender._lmRecCamX / _lmRecCamY / _lmRecScale while a replay plays), else the camera on screen
     * (drawRender.camX / camY / scale), else the view centre (LM.viewX / viewY), else 0 and zoom 1. Into out;
     * true when the recording's own centre is known. The one reading of the Cinematic camera's fallback, its
     * new keys and its restore. @param {LmRecCamera} out @returns {boolean} */
    recordedCamera(out: LmRecCamera): boolean {
        var dr = window.drawRender, lm = window.legendmod;
        var rec = !!dr && Number.isFinite(dr._lmRecCamX) && Number.isFinite(dr._lmRecCamY);
        out.x = (rec ? dr!._lmRecCamX as number : dr && Number.isFinite(dr.camX) ? dr.camX : lm && Number.isFinite(lm.viewX) ? lm.viewX : 0) as DisplayCoord;
        out.y = (rec ? dr!._lmRecCamY as number : dr && Number.isFinite(dr.camY) ? dr.camY : lm && Number.isFinite(lm.viewY) ? lm.viewY : 0) as DisplayCoord;
        out.zoom = dr && dr._lmRecScale && dr._lmRecScale > 0 ? dr._lmRecScale : dr && Number.isFinite(dr.scale) && dr.scale > 0 ? dr.scale : 1;
        return rec;
    }
};
var lmCoords = new LmCoordSpaces();
/** @param {number} axis 0: x, 1: y @returns {number} */
/* the main connection's border centre (its raw frame): lmCoords.mainCentre */
function lmMainCentre(axis: number): number { return lmCoords.mainCentre(axis); }
/** @param {number} axis 0: x, 1: y @returns {number} */
/* the main connection's scale k (world units per raw unit): lmCoords.mainScale */
function lmMainScale(axis: number): number { return lmCoords.mainScale(axis); }
/** @param {number} v @param {number} axis 0: x, 1: y @returns {number} */
/* Rotate Map display flip (self-inverse): lmCoords.displayFlip */
function lmDisplayFlip(v: number, axis: number): number { return lmCoords.displayFlip(v, axis); }
/** @param {number} v @param {number} axis @param {LmSpectXf} T @returns {number} */
/* raw -> drawn (main frame + Rotate Map) with a transform snapshot T (Spect._lmXf) */
function lmXfFwd(v: number, axis: number, T: LmSpectXf): number {
    if (!T.ok) return v;
    var res = T.same ? v : lmRawToWorld(v, axis ? T.cy : T.cx, axis ? T.sy : T.sx, axis ? T.dy : T.dx, axis ? T.ky : T.kx) / (axis ? T.mky : T.mkx) + (axis ? T.my : T.mx);
    return lmDisplayFlip(res, axis);
}
/** @param {number} v @param {number} axis @param {LmSpectXf} T @returns {number} */
/* drawn -> raw (exact, not rounded) with the same snapshot */
function lmXfInv(v: number, axis: number, T: LmSpectXf): number {
    if (!T.ok) return v;
    var res = lmDisplayFlip(v, axis);
    return T.same ? res : lmWorldToRaw((res - (axis ? T.my : T.mx)) * (axis ? T.mky : T.mkx), axis ? T.cy : T.cx, axis ? T.sy : T.sx, axis ? T.dy : T.dx, axis ? T.ky : T.kx);
}
