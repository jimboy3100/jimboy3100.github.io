// @ts-check
/* orientation.js — the orientation evidence of a Spect connection against the main one (LM_ORI, the
 * top-player vote lmGhostOrientationCounts, its LM_GHOST_* tolerances and lmDecideOrientation), moved
 * unchanged from LMexpress/engine/spect.js (#80). play.html and LMexpress.html load it right before
 * spect.js. Pure functions of their arguments and the constants here.
 */

/* orientation candidates [sx, sy] against the main connection */
var LM_ORI = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
/** @param {LmOriPoint[]} ref @param {LmOriPoint[]} obs @param {number} tol @param {number} massTol
 * @param {boolean} distinct @returns {number[]} per candidate of LM_ORI */
/*
 * Top players (opcode 69) of the main connection (ref, world) and of this one (obs,
 * raw - C): per candidate, how many pair up one-to-one with the same mass (massTol) and
 * the same place (tol). A player near a centre line fits both signs of that axis, so it
 * adds to both candidates and decides nothing. distinct: a player with two candidates of
 * its mass within tol is ambiguous and not counted.
 */
function lmGhostOrientationCounts(ref: LmOriPoint[], obs: LmOriPoint[], tol: number, massTol: number, distinct: boolean): number[] {
    var counts = [0, 0, 0, 0], tol2 = tol * tol;
    var order = ref.slice().sort(function (a, b) { return b.mass - a.mass; });
    for (var c = 0; c < 4; c++) {
        var sx = LM_ORI[c][0], sy = LM_ORI[c][1], used = [];
        for (var i = 0; i < order.length; i++) {
            var m = order[i], best = -1, bestD = tol2, n = 0;
            for (var j = 0; j < obs.length; j++) {
                var g = obs[j];
                if (Math.abs(g.mass - m.mass) > massTol * Math.max(g.mass, m.mass)) continue;
                var dx = sx * g.x - m.x, dy = sy * g.y - m.y, dd = dx * dx + dy * dy;
                if (dd > tol2) continue;
                n++;
                if (!used[j] && dd <= bestD) { bestD = dd; best = j; }
            }
            if (best < 0 || (distinct && n !== 1)) continue;
            used[best] = true;
            counts[c]++;
        }
    }
    return counts;
}
/*
 * Top-player lists compared for the orientation: at most LM_GHOST_MAX_DT apart; a player
 * may have moved LM_GHOST_TOL0 + LM_GHOST_SPEED * dt between them (live agar.io FFA,
 * consecutive lists of one connection: p50 132-140, p95 252-297, p99 434 units/s; the
 * tolerance was 150 + 1 per ms, up to 3150 units for lists 3 s apart) and has the same
 * mass within LM_GHOST_MASS (p99 of the change in ~1 s: 2.5%; it was 15%). Two votes are
 * independent evidence only LM_GHOST_VOTE_GAP apart (the next list of the same players a
 * second later is not a second confirmation).
 */
var LM_GHOST_MAX_DT = 1000, LM_GHOST_TOL0 = 60, LM_GHOST_SPEED = 0.5, LM_GHOST_MASS = 0.03, LM_GHOST_VOTE_GAP = 1500;
/** @param {number[]} counts @param {number} minBest @param {number} minMargin @param {number} ratio
 * @returns {number} the candidate of LM_ORI, -1: none */
/* the candidate that clearly wins (at least minBest, minMargin more than any other and the
 * runner-up at most ratio of it), else -1 (ambiguous: wait for more) */
function lmDecideOrientation(counts: number[], minBest: number, minMargin: number, ratio: number): number {
    var best = 0, second = 0, c;
    for (c = 1; c < 4; c++) if (counts[c] > counts[best]) best = c;
    for (c = 0; c < 4; c++) if (c !== best && counts[c] > second) second = counts[c];
    var n = counts[best];
    return n >= minBest && n - second >= minMargin && second <= n * ratio ? best : -1;
}
