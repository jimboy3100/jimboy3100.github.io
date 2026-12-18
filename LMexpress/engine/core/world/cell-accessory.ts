// @ts-check
/* cell-accessory.js — The accessory physics (#208): the spring tilt of the Shop accessories
 * (lmAccessory*, LM_ACCESSORY_*, the cell._lmAcc state). Split unchanged out of world/cell-model.js and
 * loaded just before it, after cell-labels.js; drawImageSpecialSkin there calls lmAccessoryAngle and
 * lmAccessoryPaint.
 */

/* Accessory physics (#208, setting accessoryPhysics, on by default since 2026-12-13): with any cell physics
 * (Classic, Jelly or Liquid: it reads none of their state) a Shop accessory swings a little as its cell speeds up, brakes and turns, then settles in the place
 * drawSpecialSkin has always given it. Visual only: it reads the cell's drawn centre (cell.x, cell.y,
 * already moved by moveCell for this frame) and the cells' frame time, in world units, so the camera,
 * zoom, map rotation and spectating cause no swing, and it writes nothing but its own state. The cell,
 * its jelly or liquid body, the input and the server are untouched. The frame (drawRender._jellyFrameId,
 * counted at every renderFrame start) and the frame time (LM._lmMoveT, set by every frame step) run with
 * any cell physics.
 * One spring per accessory, a turn about its attachment point: a change of the cell's velocity kicks
 * it across the lever from that point to the accessory's weight (a hat tilts back as the cell speeds
 * up, a hanging medal swings back), the damped spring brings it back exactly (the same motion at 30,
 * 60 or 144 frames per second), limited to its largest tilt, and at rest it is exactly 0: the
 * placement and the drawing of before. A steady pace settles too: the small speed steps of the glide
 * between unevenly arriving packets stay inside a band (LM_ACCESSORY_BAND) and swing nothing. Only the five accessories of the first phase move; every
 * other effect, badge and arrow keeps its place.
 * State: one object per cell object (_lmAcc), made when it first draws a moving accessory, kept in
 * its two accessory slots (a cell shows at most two effects); updated once per frame by whichever
 * asks first (the WebGL scene gate or the draw); started again at rest for a new or recycled cell
 * (also under the same id: Cell.reset lets the state go), a cell not drawn in the previous frame, a
 * stall over 250 ms, time going back (a replay seek), a jump, or a new world orientation (LM.vnr: the
 * team's map alignment mirrors every place, which is no motion); a slot not drawn in the previous
 * frame is let go. A removed (fading) cell, a preview and a
 * context that cannot turn a picture (the PixiJS text pass and stand-in) draw the rest pose. */
interface LmAccessorySpec {
    /* attachment point: a fraction of the rectangle drawSpecialSkin draws the picture in */
    readonly px: number;
    readonly py: number;
    /* unit lever from that point to the accessory's weight (world axes, y down) */
    readonly lx: number;
    readonly ly: number;
    /* largest tilt (radians); spring: natural angular frequency (1/s) and damping ratio */
    readonly max: number;
    readonly w: number;
    readonly z: number;
    /* angular velocity kick (radians/s) per world unit/s of velocity change across the lever */
    readonly k: number;
}
interface LmAccessorySlot {
    /* the picture's name ('' free), its tilt (radians), angular velocity and the frame it was drawn in */
    n: string;
    a: number;
    w: number;
    f: number;
}
interface LmAccessoryState {
    /* the cell id it belongs to, the frame and time (ms) of its last sample, the drawn centre then,
     * the smoothed velocity (world units/s), the velocity the springs last followed (ux, uy) and how
     * many samples it has (0, 1: a place, 2: a velocity); r: the world orientation (LM.vnr) of the
     * samples; g, k: the Replay Studio playback generation (its seek / session epoch, -1 outside a replay)
     * and rate (speed times direction, 0 paused, 1 outside a replay) of the samples */
    id: CellId | -1;
    r: number;
    g: number;
    k: number;
    f: number;
    t: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    ux: number;
    uy: number;
    n: number;
    /* some slot is turned this frame (the scene gate sends such a cell's effects to a 2D canvas) */
    tilt: boolean;
    s0: LmAccessorySlot;
    s1: LmAccessorySlot;
}
/* The five accessories of the first phase, by picture name: attachment point (fraction of the drawn
 * rectangle, from the pictures: the hat's brim, the crown's band, the sword's grip, the medal's ribbon,
 * the glasses turn about the cell's centre), lever, largest tilt (degrees), settling time (ms) and
 * damping ratio. A sudden velocity change of LM_ACCESSORY_V_FULL world units/s would tilt one to its limit. */
var LM_ACCESSORY_V_FULL = 500;
/* A tilt below this (0.34 degrees, under a pixel at a hat's size) is drawn as the rest pose: the
 * cell stays on its usual route while the spring dies out or barely stirs. */
var LM_ACCESSORY_REST = 0.006;
/* The springs follow the smoothed velocity only once it is more than this (world units/s) from the
 * velocity they follow: the uneven arrival of packets makes a cell's glide speed up and slow down a
 * little at a steady pace, which must not swing anything; a real change of pace does. */
var LM_ACCESSORY_BAND = 60;
function lmAccessorySpecTable(): Readonly<Record<string, LmAccessorySpec>> {
    var rows: Array<[string, number, number, number, number, number, number, number]> = [
        ['iconSpecialSkinEffectsChristmasHat', 0.38, 0.42, 0, -1, 25, 500, 0.3],
        ['iconSpecialSkinEffectsCrown', 0.5, 0.72, 0, -1, 8, 250, 0.55],
        ['iconSpecialSkinEffectsSword', 0.2, 0.2, Math.SQRT1_2, Math.SQRT1_2, 35, 450, 0.35],
        ['iconSpecialSkinEffectsMetalOfHonor', 0.5, 0, 0, 1, 40, 700, 0.2],
        ['iconSpecialSkinEffectsSunGlasses', 0.5, 1.1 / 1.4, 0, -1, 2, 100, 0.7]
    ];
    var t: Record<string, LmAccessorySpec> = Object.create(null);
    for (var i = 0; i < rows.length; i++) {
        var r = rows[i], max = r[5] * Math.PI / 180, z = r[7], w = 4 / (z * r[6] / 1000);
        /* the first swing of a kick k0 from rest reaches k0 / w * e^(-z w t*), t* its time */
        var b = w * Math.sqrt(1 - z * z), peak = Math.exp(-z * w * Math.atan2(b, z * w) / b);
        t[r[0]] = Object.freeze({ px: r[1], py: r[2], lx: r[3], ly: r[4], max: max, w: w, z: z, k: max * w / (peak * LM_ACCESSORY_V_FULL) });
    }
    return Object.freeze(t);
}
var LM_ACCESSORY_SPECS = lmAccessorySpecTable();
/* One slot over dt seconds after its cell's velocity changed by (dvx, dvy) world units/s: the kick
 * across the lever, then the damped spring's exact motion, limited to the largest tilt, 0 at rest. */
function lmAccessoryStep(s: LmAccessorySpec, slot: LmAccessorySlot, dvx: number, dvy: number, dt: number): void {
    var a = slot.a, v = slot.w + s.k * (s.ly * dvx - s.lx * dvy);
    if (a === 0 && v === 0) return;
    var al = s.z * s.w, be = s.w * Math.sqrt(1 - s.z * s.z), e = Math.exp(-al * dt), c = Math.cos(be * dt), sn = Math.sin(be * dt);
    var a1 = e * (a * c + (v + al * a) / be * sn);
    var v1 = e * (v * c - (s.w * s.w * a + al * v) / be * sn);
    if (a1 > s.max) { a1 = s.max; if (v1 > 0) v1 = 0; }
    else if (a1 < -s.max) { a1 = -s.max; if (v1 < 0) v1 = 0; }
    if (!(Math.abs(a1) >= 0.0015 || Math.abs(v1) >= 0.02)) a1 = v1 = 0;
    slot.a = a1;
    slot.w = v1;
}
function lmAccessorySlotFree(slot: LmAccessorySlot): void {
    slot.n = '';
    slot.a = slot.w = 0;
    slot.f = -1;
}
/* This frame's state of a cell's accessories (sampled and stepped once per frame), null while the
 * setting or the cell's life says no motion */
function lmAccessoryFrame(cell: LmCell): LmAccessoryState | null {
    if (!defaultmapsettings.accessoryPhysics || cell.removed) return null;
    var dr = window.drawRender, f = dr ? dr._jellyFrameId || 0 : 0;
    var st = cell._lmAcc;
    if (!st) {
        st = cell._lmAcc = {
            id: -1, r: 0, g: -1, k: 1, f: -1, t: 0, x: 0, y: 0, vx: 0, vy: 0, ux: 0, uy: 0, n: 0, tilt: false,
            s0: { n: '', a: 0, w: 0, f: -1 }, s1: { n: '', a: 0, w: 0, f: -1 }
        };
    }
    var LM = window.legendmod, r = LM ? +LM.vnr || 0 : 0;
    /* #208 review ACC-R01: while Replay Studio plays the main client's replay, the springs run on the
     * replay's time, not the wall clock's: its seek / session generation (a seek, a step back, a restart)
     * starts them at rest, a pause (or a seek being rebuilt) holds the swing where it is, a new speed or
     * direction measures the velocity again from the place (no kick from the jump in pace) and the time
     * between frames counts at the playback speed. Outside a replay: generation -1, rate 1, as before.
     * Reverse playback rebuilds the world from an earlier point at each step back (replaystudio.js
     * seekTo(back, true, true): a new generation), so it draws the rest pose, not a swing played backwards.
     * A pause holds the swing only while frames are drawn: a pause with no frame drawn (a hidden tab) starts at
     * rest, as any frame not drawn does */
    var g = -1, rk = 1, rs = window.LMReplayStudio, rc = rs ? rs.core : undefined;
    if (rs && rc && rc.P.driving && typeof rs.isDriving === 'function' && rs.isDriving()) {
        g = rc.epoch;
        rk = window._lmReplayPaused || !rc.P.playing ? 0 : rc.P.speed * rc.P.dir;
    }
    /* #208 review 7650843101 ACC-R02: this frame's state is reused only for the same life, the same world
     * orientation and (ACC-R07) the same replay generation (a change between two draws of one frame starts at
     * rest below, as one between frames); a new pace within the frame counts from the next frame */
    if (st.f === f && st.id === cell.id && st.r === r && st.g === g) return st;
    var now = LM && typeof LM._lmMoveT === 'number' ? LM._lmMoveT : Date.now();
    var x = cell.x, y = cell.y, dt = (now - st.t) / 1000, dvx = 0, dvy = 0;
    if (st.n && st.id === cell.id && st.r === r && st.g === g && st.k === rk && st.f === f - 1 && dt === 0) {
        /* (the same time again: nothing moved) */
        st.f = f;
        return st;
    }
    /* (paused, a long wait between frames keeps the swing: the replay's time does not run) */
    var hold = false, gapOk = rk === 0 ? dt >= 0 : rk !== st.k ? dt >= 0 && dt <= 0.25 : dt > 0 && dt <= 0.25;
    if (st.id !== cell.id || st.r !== r || st.g !== g || st.f !== f - 1 || !gapOk || !(Number.isFinite(x) && Number.isFinite(y))) {
        st.id = cell.id;
        st.r = r;
        st.g = g;
        st.k = rk;
        st.n = 0;
        lmAccessorySlotFree(st.s0);
        lmAccessorySlotFree(st.s1);
    } else if (rk === 0 || rk !== st.k) {
        /* paused, or a new pace: the slots hold this frame, the velocity is measured again from here */
        hold = true;
        st.k = rk;
        st.n = 1;
    } else {
        /* the replay's time between the two frames (rk 1 outside a replay) */
        if (rk !== 1) dt *= Math.abs(rk);
        var rx = (x - st.x) / dt, ry = (y - st.y) / dt;
        if (rx * rx + ry * ry > 1e8) {
            /* a jump (over 10000 units/s, faster than a split flies: a teleport, a replay seek forward,
             * a recycled object): from its new place, no swing */
            st.n = 0;
            lmAccessorySlotFree(st.s0);
            lmAccessorySlotFree(st.s1);
        } else if (st.n < 2) {
            st.vx = st.ux = rx;
            st.vy = st.uy = ry;
            st.n = 2;
        } else {
            /* velocity smoothed over 100 ms (the same at any frame rate): the small steps of the
             * glide between packets (their uneven arrival) do not swing anything */
            var q = 1 - Math.exp(-dt / 0.1);
            st.vx += (rx - st.vx) * q;
            st.vy += (ry - st.vy) * q;
            /* the springs' drive: how far the smoothed velocity left the band around the followed one */
            var ex = st.vx - st.ux, ey = st.vy - st.uy, el = Math.sqrt(ex * ex + ey * ey);
            if (el > LM_ACCESSORY_BAND) {
                var m = (el - LM_ACCESSORY_BAND) / el;
                dvx = ex * m;
                dvy = ey * m;
            }
            /* and the band slides back over the pace held (over half a second, without a swing), so a
             * steady pace sits in its middle, not at the edge where every small step would push */
            var q2 = 1 - Math.exp(-dt / 0.5);
            st.ux += dvx + (st.vx - st.ux - dvx) * q2;
            st.uy += dvy + (st.vy - st.uy - dvy) * q2;
        }
    }
    if (st.n === 0) st.n = 1;
    st.f = f;
    st.t = now;
    st.x = x;
    st.y = y;
    var s0 = st.s0, s1 = st.s1, sp;
    if (s0.n && s0.f !== f - 1) lmAccessorySlotFree(s0);
    if (s1.n && s1.f !== f - 1) lmAccessorySlotFree(s1);
    if (!hold && s0.n && (sp = LM_ACCESSORY_SPECS[s0.n])) lmAccessoryStep(sp, s0, dvx, dvy, dt);
    if (!hold && s1.n && (sp = LM_ACCESSORY_SPECS[s1.n])) lmAccessoryStep(sp, s1, dvx, dvy, dt);
    st.tilt = Math.abs(s0.a) >= LM_ACCESSORY_REST || Math.abs(s1.a) >= LM_ACCESSORY_REST;
    return st;
}
/* The tilt (radians) to draw this accessory picture of the cell with on this context: 0 for a picture
 * that does not move, without motion (lmAccessoryFrame) and on a context that cannot turn a picture
 * (the slot is still kept for the frames after) */
function lmAccessoryAngle(cell: LmCell, name: string, style: unknown): number {
    /* off: one read, nothing else */
    if (!defaultmapsettings.accessoryPhysics || !LM_ACCESSORY_SPECS[name]) return 0;
    var st = lmAccessoryFrame(cell);
    if (!st) return 0;
    var slot = st.s0.n === name ? st.s0 : st.s1.n === name ? st.s1 : !st.s0.n ? st.s0 : !st.s1.n ? st.s1 : null;
    /* (a third accessory in one frame: at rest) */
    if (!slot) return 0;
    if (slot.n !== name) {
        slot.n = name;
        slot.a = slot.w = 0;
    }
    slot.f = st.f;
    return Math.abs(slot.a) >= LM_ACCESSORY_REST && typeof CanvasRenderingContext2D === 'function' && style instanceof CanvasRenderingContext2D ? slot.a : 0;
}
/* The scene gate (render-scene-gate.js _lmCellFg): whether a cell's accessories are turned this frame */
function lmAccessoryTilted(cell: LmCell): boolean {
    var st = lmAccessoryFrame(cell);
    return !!st && st.tilt;
}
/* drawImage of a turned accessory: the picture in its rectangle, turned by a about its attachment point */
function lmAccessoryPaint(style: CanvasRenderingContext2D, img: CanvasImageSource, name: string, a: number, x: number, y: number, w: number, h: number): void {
    var s = LM_ACCESSORY_SPECS[name], ox = x + (s ? s.px : 0.5) * w, oy = y + (s ? s.py : 0.5) * h;
    style.save();
    try {
        style.translate(ox, oy);
        style.rotate(a);
        style.drawImage(img, x - ox, y - oy, w, h);
    } finally {
        style.restore();
    }
}

window._lmCore_cell_accessory = true;
