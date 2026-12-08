// @ts-check
/* viewport-plan.js — the server view of a connection (lmServerViewSize, lmPlayerViewScale) and the
 * Full Map viewport planner (lmFullMapAxis, lmFullMapPlan), moved unchanged from
 * LMexpress/engine/spect.js (#80). play.html and LMexpress.html load it right before spect.js.
 * Pure functions of their arguments and the constants here: no Spect, no state. The plan cache
 * (lmFullMapTilePlan, window.lmFullMapLastPlan), the Spect scratch arrays (_lmSvSize, _lmSvWorld),
 * the population thresholds and the tile and spawn timers stay in spect.js.
 */

/*
 * Server view of one connection, in world units (lmRawToWorld), around its camera (opcode 17:
 * camera and scale). Measured live (agar.io FFA, 15 free spectators at scale 0.4 settled for 2
 * minutes, every pellet centre relative to the camera): at most 2535.8 x 1485.9 from it on
 * every connection, the same in world units on connections whose own scale k differs by up to
 * 0.5% (so the view is applied in world units, not raw ones): 5071.7 x 2971.9, BASE = 2028.7 x
 * 1188.8. That box is where the centre of a pellet (radius 10) is seen: agar.io sends a cell
 * while its circle reaches into the view, not only its centre (recorded captures: the farthest
 * centre grows with the radius, centre distance minus radius stays within 2525.8 x 1475.1), so a
 * cell of radius r is sent while its centre is within half + (r - 10) of the camera
 * (the model in developers/tests/debugviewports.js). The Full Map plan and the drawn box use the pellet box (larger cells
 * are seen farther out, so coverage is never less).
 * scale is pow(min(64 / total size, 1), 0.4) for a player (an estimate: its boxes say "est.")
 * and 0.4 for a free spectator.
 */
var LM_VIEW_BASE_W = 2028.7, LM_VIEW_BASE_H = 1188.8, LM_SPECT_FREE_SCALE = 0.4;
/** @param {number} scale @param {number[]} [out] @returns {number[]} [width, height] */
/* out: an array to fill instead of a new one (callers that run every frame) */
function lmServerViewSize(scale: number, out?: number[]): number[] {
    if (!(scale > 0.01 && scale <= 4)) scale = LM_SPECT_FREE_SCALE;
    var o = out || [0, 0];
    o[0] = LM_VIEW_BASE_W / scale; o[1] = LM_VIEW_BASE_H / scale;
    return o;
}
/** @param {number} totalSize @returns {number} */
function lmPlayerViewScale(totalSize: number): number {
    return Math.pow(Math.min(64 / (totalSize > 0 ? totalSize : 1), 1), 0.4);
}
window.lmServerViewSize = lmServerViewSize;
window.lmPlayerViewScale = lmPlayerViewScale;

/*
 * Full Map tiles. Per axis, the fewest views that cover the map with LM_FULLMAP_EDGE past both
 * edges and overlap their neighbours by at least LM_FULLMAP_MIN_SEAM; the outer views reach just
 * past the map edge (no view is spent outside the map) and the spare length goes into equal
 * seams. Over the budget, the cover with seams >= 0 is tried, then null. Tile centres are
 * canonical world coordinates (0, 0 = the map centre), converted to each spectator's own raw
 * frame (scale, mirror, offset) when sent. On agar.io (14142 map, measured 5071.7 x 2971.9 view):
 * 3 x 5 = 15 connections, never more (LM_FULLMAP_MAX), seams 528 / 175 units. Live, every
 * spectator camera settled within 0.5 units of its target, so a seam loses at most 1 unit
 * (the earlier centred 3 x 5 cut gave seams 357 / 143 and spent 178 / 72 past each map edge).
 */
var LM_FULLMAP_EDGE = 8, LM_FULLMAP_MIN_SEAM = 64, LM_FULLMAP_MAX = 15;
/** @param {number} map @param {number} view @param {number} seam @returns {number} */
/* tiles on one axis: the fewest views of length view covering map + 2 * edge with seams >= seam */
function lmFullMapAxis(map: number, view: number, seam: number): number {
    var span = map + 2 * LM_FULLMAP_EDGE;
    if (view >= span) return 1;
    if (!(view > seam)) return Infinity;
    return Math.ceil((span - seam) / (view - seam) - 1e-9);
}
/** @param {number} mapW @param {number} mapH @param {number} viewW @param {number} viewH
 * @param {number} [budget] @returns {LmFullMapPlan | null} */
function lmFullMapPlan(mapW: number, mapH: number, viewW: number, viewH: number, budget?: number): LmFullMapPlan | null {
    budget = budget || LM_FULLMAP_MAX;
    if (!(mapW >= 1 && mapH >= 1 && viewW > 1 && viewH > 1)) return null;
    var cols = lmFullMapAxis(mapW, viewW, LM_FULLMAP_MIN_SEAM), rows = lmFullMapAxis(mapH, viewH, LM_FULLMAP_MIN_SEAM);
    if (!(cols * rows <= budget)) { cols = lmFullMapAxis(mapW, viewW, 0); rows = lmFullMapAxis(mapH, viewH, 0); }
    if (!(cols * rows <= budget)) return null;
    var e = LM_FULLMAP_EDGE;
    var stepX = cols > 1 ? (mapW + 2 * e - viewW) / (cols - 1) : 0, stepY = rows > 1 ? (mapH + 2 * e - viewH) / (rows - 1) : 0;
    var x0 = cols > 1 ? -mapW / 2 - e + viewW / 2 : 0, y0 = rows > 1 ? -mapH / 2 - e + viewH / 2 : 0;
    var tiles = [];
    for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
            tiles.push({ index: tiles.length, col: c, row: r, x: x0 + c * stepX, y: y0 + r * stepY });
        }
    }
    return { cols: cols, rows: rows, viewW: viewW, viewH: viewH, stepX: stepX, stepY: stepY,
        seamX: cols > 1 ? viewW - stepX : 0, seamY: rows > 1 ? viewH - stepY : 0,
        /* how far the outer views reach past the map edge */
        marginX: cols > 1 ? e : (viewW - mapW) / 2, marginY: rows > 1 ? e : (viewH - mapH) / 2,
        tiles: tiles };
}
window.lmFullMapPlan = lmFullMapPlan;

/*
 * Follow views (#137 gap 2; their owner is LM._lmFollowSync, spectator/spect-controller.js): where
 * Full Map is refused (Teams / Battle Royale, a crowded server) each own living player may have 1 or
 * a 2 x 2 group of free spectators centred on it. The group is cols x rows free-spectator views
 * (viewW x viewH, lmServerViewSize) overlapping their neighbours by LM_FULLMAP_MIN_SEAM, centred on
 * the player and moved inside the map (map wide and high, + LM_FULLMAP_EDGE past each edge, as the
 * Full Map plan) so no view is spent outside it; a group wider than the map is centred on it.
 * LM_FOLLOW_MAX: the connection budget of all follow views together (the crowd check exists so a
 * crowded server gets no 15 extra connections: about half of that). The views' centres go into out
 * as x0, y0, x1, y1, ... (canonical world coordinates, map centre 0); per: 1 or 4 views.
 */
var LM_FOLLOW_MAX = 8;
/** @param {number} cx @param {number} cy @param {number} per @param {number} viewW @param {number} viewH
 * @param {number} map @param {number[]} out @returns {number[]} */
function lmFollowPlan(cx: number, cy: number, per: number, viewW: number, viewH: number, map: number, out: number[]): number[] {
    var side = per >= 4 ? 2 : 1, seam = LM_FULLMAP_MIN_SEAM;
    var stepX = viewW - seam, stepY = viewH - seam, half = map / 2 + LM_FULLMAP_EDGE;
    var hw = (viewW + (side - 1) * stepX) / 2, hh = (viewH + (side - 1) * stepY) / 2;
    cx = hw >= half ? 0 : Math.max(hw - half, Math.min(half - hw, cx));
    cy = hh >= half ? 0 : Math.max(hh - half, Math.min(half - hh, cy));
    var n = 0;
    for (var r = 0; r < side; r++) {
        for (var c = 0; c < side; c++) {
            out[n++] = cx + (c - (side - 1) / 2) * stepX;
            out[n++] = cy + (r - (side - 1) / 2) * stepY;
        }
    }
    out.length = n;
    return out;
}
