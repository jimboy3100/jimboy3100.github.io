// @ts-check
/* Team frames: puts AgarTool (modules/agartool.js) and Agarbot.ovh (modules/ovh.js) teammates where
 * they really are on our map, and sends our own place in the frame they read it in.
 *
 * Agar.io gives every connection its own map: centred on its border and possibly mirrored on x and/or
 * y. Legend Mod teammates on the relay agree on one orientation (the team orientation, vnr: our world
 * is mirrored to it, app-ppv7.js updatevnr), but AgarTool and Agarbot.ovh players send positions in
 * their own connection's frame. Every such player gets a vote per axis (vx, vy, -5..5) on whether its
 * frame is our raw one (before the team orientation) or mirrored; two votes the same way verify the
 * axis. The evidence:
 *  - the cells in view with the player's name, whose mass fits the player's, at the place its position
 *    gives in one of the four orientations;
 *  - the one leaderboard ghost (opcode 69: every big player's place, also out of view) whose mass fits
 *    the player's;
 *  - (Agarbot.ovh) the sender's own ghost list (ffa.reference): the orientation that puts most of its
 *    ghosts onto ours decides at once.
 * An axis not verified yet is shown as before this file (as if the player shared our current frame).
 * What we send to AgarTool follows the frame of its biggest verified player (after a random 1-4 s, so
 * two clients do not turn at the same time); Agarbot.ovh gets our raw frame with our ghost list, so
 * its players can line us up the same way.
 *
 * Pure arithmetic on the cells and ghosts LM already holds, called by those two modules once a second
 * (each player at most every 300 ms): no socket, timer or listener here. */
(/** @param {Window} root */ function (root: Window) {
    'use strict';
    if (root.LMTeamFrames) return;

    var VOTE_MAX = 5, VOTE_OK = 2;
    var GHOST_FRESH_MS = 2500;
    var CAL_GAP_MS = 300;
    var NAME_CUT_MIN = 7;
    var REF_MAX = 16;

    /* a teammate as AgarTool / Agarbot.ovh sent it: x, y in world units of its frame (centred) */
    type Voter = LmTeamFrameVoter;
    type Frame = { cur: [number, number], want: [number, number] | null, at: number };
    var frames: Record<string, Frame> = Object.create(null);

    /* ---------- our frame ---------- */
    function lm(): LmConnection | null { return root.legendmod || null; }
    /** @param {number} axis 0: x, 1: y @returns {number} -1 when the team orientation (vnr) mirrors our world on the axis */
    function flip(axis: number): number {
        var g = lm();
        var v = g ? Number(g.vnr) : 0;
        /* vnr 0 normal, 1 mirror X, 2 mirror X + Y, 3 mirror Y (app-ppv7.js _getRotationMatrix) */
        if (axis) return v === 2 || v === 3 ? -1 : 1;
        return v === 1 || v === 2 ? -1 : 1;
    }
    /** @param {number} axis */
    function offset(axis: number): number {
        var g = root.ogario || lm();
        var o = g ? (axis ? g.mapOffsetY : g.mapOffsetX) : 0;
        return Number.isFinite(o) ? o : 0;
    }
    /** @param {number} axis world units per unit of our centred coordinates (app-ppv7.js lmTeamScale) */
    function scale(axis: number): number {
        var a = root.application;
        var k = a && typeof a.lmTeamScale === 'function' ? a.lmTeamScale(axis) : 1;
        return Number.isFinite(k) && k > 0 ? k : 1;
    }
    /** @param {number} axis @returns {number} the border's size on the axis in our units, 0 when not known */
    function span(axis: number): number {
        var g = lm();
        if (!g) return 0;
        var d = axis ? g.mapMaxY - g.mapMinY : g.mapMaxX - g.mapMinX;
        return Number.isFinite(d) && d > 1000 ? d : 0;
    }

    /* ---------- votes ---------- */
    /** @param {Voter} p @param {number} axis */
    function vote(p: Voter, axis: number): number { var v = axis ? p.vy : p.vx; return typeof v === 'number' && Number.isFinite(v) ? v : 0; }
    /** @param {Voter} p @param {number} axis @returns {boolean} the axis is verified */
    function known(p: Voter, axis: number): boolean { return Math.abs(vote(p, axis)) >= VOTE_OK; }
    /** @param {Voter} p */
    function verified(p: Voter): boolean { return known(p, 0) && known(p, 1); }
    /** @param {Voter} p @param {number} axis @returns {number} the player's frame against our raw one: -1 mirrored; our current frame when not verified */
    function sign(p: Voter, axis: number): number {
        if (!known(p, axis)) return flip(axis);
        return vote(p, axis) < 0 ? -1 : 1;
    }
    /** @param {Voter} p @param {number} axis @param {number} by */
    function addVote(p: Voter, axis: number, by: number) {
        var v = Math.max(-VOTE_MAX, Math.min(VOTE_MAX, vote(p, axis) + by));
        if (axis) p.vy = v; else p.vx = v;
    }
    /* mine: where our raw frame has the player; theirs: where it says it is (both our units, centred).
     * Counts only when the two orientations are far enough apart to tell. */
    /** @param {Voter} p @param {number} axis @param {number} mine @param {number} theirs @param {number} tol */
    function voteAxis(p: Voter, axis: number, mine: number, theirs: number, tol: number) {
        if (Math.abs(mine) < 250) return;
        var same = Math.abs(mine - theirs), flipped = Math.abs(mine + theirs), best = Math.min(same, flipped);
        if (best > tol || Math.max(same, flipped) - best < 400) return;
        addVote(p, axis, same <= flipped ? 1 : -1);
    }

    /* ---------- names ---------- */
    var INVISIBLE = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/g;
    /** @param {unknown} n */
    function nameKey(n: unknown): string {
        var s = String(n == null ? '' : n).replace(INVISIBLE, '');
        try { s = s.normalize('NFKC'); } catch (e) { }
        return s.replace(/: /g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    }
    /** @param {string} a @param {string} b */
    function sameName(a: string, b: string): boolean {
        return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= NAME_CUT_MIN && (a.indexOf(b) === 0 || b.indexOf(a) === 0)));
    }

    /* ---------- what we see, in our raw frame (centred, our units) ---------- */
    type Seen = { key: string, x: number, y: number, r: number, mass: number };
    type Ghost = { x: number, y: number, mass: number };
    /** @returns {Ghost[] | null} the leaderboard ghosts when their list is fresh */
    function ghosts(): Ghost[] | null {
        var g = lm();
        if (!g || !Array.isArray(g.ghostCells) || !g.ghostCells.length || !(Date.now() - (g.ghostCellsTime || 0) < GHOST_FRESH_MS)) return null;
        var ox = offset(0), oy = offset(1), fx = flip(0), fy = flip(1), out: Ghost[] = [];
        for (var i = 0; i < g.ghostCells.length && i < 64; i++) {
            var c = g.ghostCells[i];
            if (!c || !(c.mass > 0)) continue;
            /* rawX / rawY: the server's place before the team orientation (packet-dispatcher.js opcode 69) */
            var x = typeof c.rawX === 'number' ? c.rawX + ox : fx * (c.x + ox);
            var y = typeof c.rawY === 'number' ? c.rawY + oy : fy * (c.y + oy);
            if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x: x, y: y, mass: c.mass });
        }
        return out.length ? out : null;
    }
    /** @returns {Seen[]} the named player cells in view that are not ours */
    function namedCells(): Seen[] {
        var g = lm(), out: Seen[] = [];
        if (!g || !Array.isArray(g.cells)) return out;
        var ox = offset(0), oy = offset(1), fx = flip(0), fy = flip(1);
        for (var i = 0; i < g.cells.length && out.length < 600; i++) {
            var c = g.cells[i];
            if (!c || c.isFood || c.isVirus || c.isEjected || c.isPlayerCell || c.isPlayerCellMulti || !c.nick || !(c.size > 0)) continue;
            out.push({ key: nameKey(c.nick), x: fx * (c.x + ox), y: fy * (c.y + oy), r: c.size, mass: c.size * c.size / 100 });
        }
        return out;
    }
    /** @returns {LmPlayerPoint | null} our place in the raw frame (centred, our units) and mass */
    function me(): LmPlayerPoint | null {
        var p = typeof root.lmMyPosition === 'function' ? root.lmMyPosition() : null;
        if (!p || !(p.mass > 0) || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
        return { x: flip(0) * (p.x + offset(0)), y: flip(1) * (p.y + offset(1)), mass: p.mass };
    }

    /* ---------- the votes of a list of players ---------- */
    /* Each alive player with a position, at most every CAL_GAP_MS: the cells with its name, then its ghost.
     * Returns true when a player's verified state or orientation changed. */
    /** @param {Iterable<Voter>} list @param {number} now Date.now() */
    function calibrate(list: Iterable<Voter>, now: number): boolean {
        var g = lm();
        if (!g) return false;
        var kx = scale(0), ky = scale(1), cells: Seen[] | null = null, gh: Ghost[] | null | undefined, self: LmPlayerPoint | null | undefined, changed = false;
        for (var p of list) {
            if (!p || !p.alive || !p.hasPos || !(now - (p.calT || 0) >= CAL_GAP_MS)) continue;
            p.calT = now;
            var before = verified(p) + ':' + sign(p, 0) + ':' + sign(p, 1);
            var X = p.x / kx, Y = p.y / ky;
            if (p.nick && p.mass > 0) {
                if (!cells) cells = namedCells();
                var key = nameKey(p.nick), lim = Math.max(700, 2 * Math.sqrt(p.mass * 100));
                var best: { sx: number, sy: number, err: number } | null = null, named: Seen[] = [];
                for (var i = 0; i < cells.length; i++) if (sameName(cells[i]!.key, key)) named.push(cells[i]!);
                for (var sx = 1; sx >= -1 && named.length; sx -= 2) for (var sy = 1; sy >= -1; sy -= 2) {
                    var cx = sx * X, cy = sy * Y, m = 0, n = 0;
                    for (var ci = 0; ci < named.length; ci++) {
                        var c = named[ci]!;
                        if (Math.hypot(c.x - cx, c.y - cy) > lim + c.r) continue;
                        m += c.mass; n++;
                    }
                    if (!n) continue;
                    var err = Math.abs(m - p.mass) / Math.max(p.mass, 50);
                    if (err <= 0.5 && (!best || err < best.err)) best = { sx: sx, sy: sy, err: err };
                }
                if (best) {
                    if (Math.abs(X) >= 250 && 2 * Math.abs(X) > lim) addVote(p, 0, best.sx);
                    if (Math.abs(Y) >= 250 && 2 * Math.abs(Y) > lim) addVote(p, 1, best.sy);
                }
            }
            if (p.mass >= 200) {
                if (gh === undefined) gh = ghosts();
                if (self === undefined) self = me();
                if (gh) {
                    var tol = Math.max(15, p.mass * 0.04), hit: Ghost | null = null, hits = 0;
                    for (var j = 0; j < gh.length; j++) {
                        var o = gh[j]!;
                        if (Math.abs(o.mass - p.mass) > tol) continue;
                        if (self && Math.hypot(o.x - self.x, o.y - self.y) < 400 && Math.abs(o.mass - self.mass) <= Math.max(15, self.mass * 0.1)) continue;
                        hit = o; hits++;
                    }
                    if (hits === 1 && hit) { voteAxis(p, 0, hit.x, X, 1500); voteAxis(p, 1, hit.y, Y, 1500); }
                }
            }
            if (before !== verified(p) + ':' + sign(p, 0) + ':' + sign(p, 1)) changed = true;
        }
        return changed;
    }

    /* The sender's own ghost list (Agarbot.ovh ffa.reference: [x, y, mass] over its border's size, in
     * the frame of its position): the orientation that puts at least 3 of them onto our ghosts, 2 more
     * than any other, is its frame. Returns true when it changed the player's votes. */
    /** @param {Voter} p @param {unknown} ref */
    function alignByReference(p: Voter, ref: unknown): boolean {
        if (!Array.isArray(ref)) return false;
        var gh = ghosts(), w = span(0), h = span(1);
        if (!gh || !w || !h) return false;
        var theirs: Ghost[] = [];
        for (var i = 0; i < ref.length && i < 32; i++) {
            var r: unknown = ref[i];
            if (!Array.isArray(r) || r.length < 3) continue;
            var x = Number(r[0]), y = Number(r[1]), m = Number(r[2]);
            if (Number.isFinite(x) && Number.isFinite(y) && m > 0 && Math.abs(x) <= 1 && Math.abs(y) <= 1) theirs.push({ x: x, y: y, mass: m });
        }
        if (theirs.length < 3) return false;
        var scores: Array<{ sx: number, sy: number, n: number }> = [];
        for (var sx = 1; sx >= -1; sx -= 2) for (var sy = 1; sy >= -1; sy -= 2) {
            var n = 0;
            for (var k = 0; k < theirs.length; k++) {
                var t = theirs[k]!, tol = Math.max(20, t.mass * 0.03);
                for (var j = 0; j < gh.length; j++) {
                    var o = gh[j]!;
                    if (Math.abs(o.mass - t.mass) <= tol && Math.abs(o.x / w - sx * t.x) < 0.025 && Math.abs(o.y / h - sy * t.y) < 0.025) { n++; break; }
                }
            }
            scores.push({ sx: sx, sy: sy, n: n });
        }
        scores.sort(function (a, b) { return b.n - a.n; });
        var top = scores[0]!, next = scores[1]!;
        if (top.n < 3 || top.n - next.n < 2) return false;
        var before = vote(p, 0) + ':' + vote(p, 1);
        p.vx = top.sx * VOTE_MAX;
        p.vy = top.sy * VOTE_MAX;
        return before !== vote(p, 0) + ':' + vote(p, 1);
    }

    /* ---------- in and out ---------- */
    /* A teammate's position (world units, its frame) in our current frame, centred, our units: what
     * minimapCell.setPosition takes */
    /** @param {Voter} p @param {number} x @param {number} y @param {number[]} out */
    function toLocal(p: Voter, x: number, y: number, out: number[]): number[] {
        out[0] = flip(0) * sign(p, 0) * x / scale(0);
        out[1] = flip(1) * sign(p, 1) * y / scale(1);
        return out;
    }
    /* Our place (centred, our current frame, our units) in world units of a network's frame: AgarTool
     * the frame of its biggest verified player (updateFrame), else ours as it is; 'raw' our raw frame. */
    /** @param {string} net @param {number} x @param {number} y @param {number[]} out */
    function fromLocal(net: string, x: number, y: number, out: number[]): number[] {
        var f = net === 'raw' ? null : frames[net];
        var sx = f ? f.cur[0] : net === 'raw' ? 1 : flip(0), sy = f ? f.cur[1] : net === 'raw' ? 1 : flip(1);
        out[0] = sx * flip(0) * x * scale(0);
        out[1] = sy * flip(1) * y * scale(1);
        return out;
    }
    /* The frame we send a network in follows its biggest verified player; with none, our own frame.
     * A change waits 1-4 s (and is dropped if the evidence goes back). */
    /** @param {string} net @param {Iterable<Voter>} list @param {number} now Date.now() */
    function updateFrame(net: string, list: Iterable<Voter>, now: number) {
        var ref: Voter | null = null;
        for (var p of list) if (p && p.alive && p.hasPos && verified(p) && (!ref || p.mass > ref.mass)) ref = p;
        var f = frames[net];
        if (!ref) { if (f) delete frames[net]; return; }
        var want: [number, number] = [sign(ref, 0), sign(ref, 1)];
        if (!f) { frames[net] = { cur: want, want: null, at: 0 }; return; }
        if (want[0] === f.cur[0] && want[1] === f.cur[1]) { f.want = null; return; }
        if (!f.want || f.want[0] !== want[0] || f.want[1] !== want[1]) { f.want = want; f.at = now + 1000 + Math.random() * 3000; return; }
        if (now >= f.at) { f.cur = want; f.want = null; }
    }
    /* Agarbot.ovh's ffa block: our place over the border's size (raw frame) and, when the ghost list is
     * newer than lastStamp, up to 16 ghosts [x, y, mass] the same way (the biggest first) */
    /** @param {number} x @param {number} y our place, centred, our current frame @param {number} lastStamp */
    function reference(x: number, y: number, lastStamp: number): LmTeamFrameRef | null {
        var w = span(0), h = span(1);
        if (!w || !h) return null;
        var r4 = function (v: number) { return Math.round(v * 10000) / 10000; };
        var out: LmTeamFrameRef = { x: r4(flip(0) * x / w), y: r4(flip(1) * y / h) };
        var g = lm(), gh = ghosts();
        if (g && gh) {
            var stamp = g.ghostCellsTime || 0;
            out.stamp = stamp;
            if (stamp !== lastStamp) {
                gh.sort(function (a, b) { return b.mass - a.mass; });
                out.reference = gh.slice(0, REF_MAX).map(function (o) { return [r4(o.x / w), r4(o.y / h), Math.round(o.mass)]; });
                out.referenceAge = Math.max(0, Date.now() - stamp);
            }
        }
        return out;
    }

    root.LMTeamFrames = {
        calibrate: calibrate,
        alignByReference: alignByReference,
        updateFrame: updateFrame,
        toLocal: toLocal,
        fromLocal: fromLocal,
        reference: reference,
        verified: verified,
        /* a new room of a network (or every network): the frame we send it in starts again */
        reset: function (net?: string) { if (net) delete frames[net]; else frames = Object.create(null); },
        _test: { nameKey: nameKey, sameName: sameName, sign: sign, known: known, frames: function () { return frames; } }
    };
})(typeof window !== 'undefined' ? window : /** @type {Window} */ ((/** @type {unknown} */ (((this)) as unknown)) as Window)); /* this: the global object outside a page (tests), standing in for window */
