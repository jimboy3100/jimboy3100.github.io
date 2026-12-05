// @ts-check
/* coords.js — the coordinate contract of every Spect connection (LM_WORLD_SIZE, lmRawToWorld,
 * lmWorldToRaw, the main connection's centre and scale, the Rotate Map flip and the snapshot
 * transforms lmXfFwd / lmXfInv), moved unchanged from LMexpress/engine/spect.js (#80). play.html and
 * LMexpress.html load it right before spect.js. The main client (window.legendmod) is read only when a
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
/** @param {number} axis 0: x, 1: y @returns {number} */
/* the main connection's border centre (its raw frame); an older core: its mapOffsetX */
function lmMainCentre(axis: number): number {
    var lm = window.legendmod;
    if (lm.isLegendWorld || lm.serverType === 'expandingland') {
        var lo = axis ? lm.mapMinY : lm.mapMinX, hi = axis ? lm.mapMaxY : lm.mapMaxX;
        if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) return (lo + hi) / 2;
    }
    var c = axis ? lm._lmBorderCY : lm._lmBorderCX;
    return typeof c === 'number' && Number.isFinite(c) ? c : -(axis ? lm.mapOffsetY : lm.mapOffsetX);
}
/** @param {number} axis 0: x, 1: y @returns {number} */
/* the main connection's scale k (world units per raw unit); 1 when unknown (older core, private) */
function lmMainScale(axis: number): number {
    var lm = window.legendmod;
    if (lm.isLegendWorld || lm.serverType === 'expandingland') return 1;
    var k = axis ? lm._lmBorderKY : lm._lmBorderKX;
    return typeof k === 'number' && Number.isFinite(k) && k > 0 ? k : 1;
}
/** @param {number} v @param {number} axis 0: x, 1: y @returns {number} */
/* Rotate Map display flip (self-inverse), as the main client does for its own cells */
function lmDisplayFlip(v: number, axis: number): number {
    var lm = window.legendmod;
    var vec = lm && lm.vector && lm.vector[lm.vnr];
    if (!vec || !vec[axis]) return v;
    return axis ? lm.mapMaxY - (v - lm.mapMinY) : lm.mapMaxX - (v - lm.mapMinX);
}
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
