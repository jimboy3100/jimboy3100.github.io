// @ts-check
/* mb-motion-conf.js — Motion-aware threat: the horizon and age limits (LM_THR_HORIZON,
 * LM_THR_AGE_MS), lmClosestApproach, the speed trust lmObsMotionConf and the cached own-piece trust
 * lmThrOwnConf.
 * One of the multibox reconciliation family, moved unchanged out of multibox/mb-food-dedup.js (#80 D2)
 * and loaded in its order: mb-feed-match.js, mb-looks.js, mb-twins.js, mb-observations.js,
 * mb-motion-conf.js, mb-food-store.js, mb-food-frame.js, mb-food-dedup.js (last: its
 * _lmCore_mb_food_dedup flag marks the whole family loaded). Classic script: its top-level
 * names are the page globals they always were, shared with the other files of the family.
 */
/* Motion-aware threat (lmDlThreatLevel, judged in compareCells): how far ahead (ms) the observed
 * speed of an opponent is followed. The packets of one cell come up to about 120 ms late (live
 * capture: 99 % of packet ages within 119 ms, LM_MB_SIZE_LAG_MS) and the server sends every
 * 40 ms: 120 ms is three of its ticks, never a long extrapolation (research range 0-250 ms). */
var LM_THR_HORIZON = 120;
/* the oldest packet and speed sample (ms) the threat follows (lmObsMotionConf: trust 0 from it on),
 * so a position is never moved on by more than this plus the horizon */
var LM_THR_AGE_MS = 250;
/* the motion trust of the last lmDlThreatLevel call (0: static), read right after it */
var _lmThrConf = 0;
/* The squared closest distance of a relative position (rx, ry) moving at the relative speed
 * (vx, vy) within the next horizon ms (the caller checks the numbers: finite, horizon >= 0). Never
 * more than rx * rx + ry * ry (time 0 counts), so moving away never makes anything safer. */
/** @param {number} rx
 * @param {number} ry
 * @param {number} vx
 * @param {number} vy
 * @param {number} horizon
 * @returns {number} */
function lmClosestApproach(rx: number, ry: number, vx: number, vy: number, horizon: number): number {
    var vv = vx * vx + vy * vy;
    var t = 0;
    if (vv > 0.000001) {
        t = -(rx * vx + ry * vy) / vv;
        t = Math.max(0, Math.min(horizon, t));
    }
    var dx = rx + vx * t, dy = ry + vy * t;
    return dx * dx + dy * dy;
}
/* How far a cell's observed speed (lmObsVelocity) can be trusted at time now: 1 just measured, down
 * to 0 at LM_THR_AGE_MS (250 ms) old, by the older of the speed sample (_lmVelocityAt) and the last
 * position (updateTime, which a packet under 8 ms moves on without a new speed); 0 = not known, not
 * finite, no position, stale (a tile that stopped, a paused replay), from a size jump since the
 * speed's first packet (a split, a virus, an eat: the last packet's targetSize 10 % off the one the
 * speed starts from, _lmVelSize; not the drawn startSize, which lags behind) or faster than a cell
 * of its size moves (3 x 2.2 * radius^-0.44 units per ms: a split's launch, a teleport).
 * One clock: the stamps are Date.now() when the packet is handled (main and spectator connections;
 * the Full Map tile queue handles a message at most 80 ms after it came and stamps it then) and now
 * is the frame's Date.now() taken after them (LM.time), so an age is never negative: a sample from
 * the future means the wall clock went back, and it gets no trust (no tolerance needed).
 * A cell of another connection or socket generation is another cell object, without a speed until
 * its second packet; Rotate Map and the reprojection turn the speed with the positions. 0 keeps the
 * static classification. */
/** @param {LmCell} c
 * @param {number} now
 * @returns {number} */
function lmObsMotionConf(c: LmCell, now: number): number {
    var vx = c._lmVX, vy = c._lmVY, s = c.targetSize, at = c._lmVelocityAt;
    if (typeof vx !== 'number' || typeof vy !== 'number' || !isFinite(vx) || !isFinite(vy)) return 0;
    var age = now - at, pa = now - Number(c.updateTime);
    if (!(age >= 0 && pa >= 0 && age < LM_THR_AGE_MS && pa < LM_THR_AGE_MS) || !(s > 0) || !(Math.abs(s - c._lmVelSize) <= 0.1 * s) ||
        !isFinite(c.targetX) || !isFinite(c.targetY)) return 0;
    /* (no power needed under 0.23 u/ms: the limit of a radius of 2000) */
    var v2 = vx * vx + vy * vy, vmax;
    if ((v2 > 0.054 || s > 2000) && v2 > (vmax = 6.6 * Math.pow(s, -0.44)) * vmax) return 0;
    return 1 - (pa > age ? pa : age) / LM_THR_AGE_MS;
}
/* The trust of each own piece's speed (lmObsMotionConf, slot i for own[i]) for lmDlThreatLevel:
 * worked out once per list, pieces and time (one frame), not again for every opponent; one array
 * kept (grown only past its length). The pieces are compared too: a reused list (the selected
 * unit's, LM._lmActCells) refilled with another unit's pieces in the same millisecond is not the
 * same list. */
/** @type {(own: ArrayLike<LmCell | null | undefined>, now: number) => Float64Array} */
var lmThrOwnConf: (own: ArrayLike<LmCell | null | undefined>, now: number) => Float64Array = (function () {
    var of = /** @type {ArrayLike<LmCell | null | undefined> | null} */ ((null) as ArrayLike<LmCell | null | undefined> | null), at = NaN, n = -1, conf = new Float64Array(16), seen = /** @type {(LmCell | null | undefined)[]} */ (([]) as (LmCell | null | undefined)[]);
    return function (own, now) {
        var i = 0;
        if (own === of && now === at && own.length === n) {
            while (i < n && own[i] === seen[i]) i++;
            if (i === n) return conf;
        }
        if (own.length > conf.length) conf = new Float64Array(own.length * 2);
        for (i = 0; i < own.length; i++) {
            var c = seen[i] = own[i];
            conf[i] = c && !c.removed && c.size > 0 ? lmObsMotionConf(c, now) : 0;
        }
        seen.length = own.length;
        of = own; at = now; n = own.length;
        return conf;
    };
})();

window._lmCore_mb_motion_conf = true;
