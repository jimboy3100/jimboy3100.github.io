// @ts-check
/* Team frames: puts AgarTool (modules/agartool.js) and Agarbot.ovh (modules/ovh.js) teammates where
 * they really are on our map, and sends our own place in the frame they read it in.
 *
 * Agar.io gives every connection its own map: centred on its border and possibly mirrored on x and/or
 * y. Legend Mod teammates on the relay agree on one orientation (the team orientation, vnr: our world
 * is mirrored to it, app-ppv7.js updatevnr), but AgarTool and Agarbot.ovh players send positions in
 * their own connection's frame. Every such player gets a vote per axis (vx, vy, -5..5) on whether its
 * frame is our raw one (before the team orientation) or mirrored; two votes the same way verify the
 * axis, each from a new packet of what we see and at most one per calibration. The evidence:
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
    /* the mass error (0..0.5) by which the best orientation of a player's named cells must beat every one with the
     * other sign on an axis before that axis gets a vote (calibrate, R247-01) */
    var AMBIG = 0.25;
    var GHOST_FRESH_MS = 2500;
    var CAL_GAP_MS = 300;
    var NAME_CUT_MIN = 7;
    var REF_MAX = 16;
    /* the oldest sender's ghost list (its referenceAge, the sender's own clock) alignByReference takes (R247-08) */
    var REF_FRESH_MS = GHOST_FRESH_MS;

    /* a teammate as AgarTool / Agarbot.ovh sent it: x, y in world units of its frame (centred) */
    type Voter = LmTeamFrameVoter;
    /* gen: the game connection (_lmOriGen) the frame was chosen in; a frame of another one is none (R247-09) */
    type Frame = { cur: [number, number], want: [number, number] | null, at: number, gen: number };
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
    /* PR #247 review 7696502941 R247-03: the votes are against our raw frame, which agar.io may change with each
     * game connection: they belong to the connection they were counted in (legendmod._lmOriGen, counted up by
     * ws-client's _lmConnResetOrientation on every new one, not by a respawn or Rotate Map, which only mirrors
     * what we show). Votes of an older connection count as none and the next vote starts again from 0. The
     * player's side: a new Agarbot.ovh connection is a new member (a new id); an AgarTool player joining the room
     * again starts its votes again (agartool.js applyPlayer) */
    /** @returns {number} the game connection the votes are counted in */
    function gen(): number { var g = lm(); return g ? (Number(g._lmOriGen) || 0) : 0; }
    /** @param {Voter} p @param {number} axis */
    function vote(p: Voter, axis: number): number {
        if ((p.calGen || 0) !== gen()) return 0;
        var v = axis ? p.vy : p.vx;
        return typeof v === 'number' && Number.isFinite(v) ? v : 0;
    }
    /** @param {Voter} p the votes counted for this game connection, from 0 when they were of another */
    function own(p: Voter) {
        var gn = gen();
        if ((p.calGen || 0) === gn) return;
        p.vx = 0; p.vy = 0; p.calK = 0; p.calG = 0; p.calGen = gn;
    }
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
        own(p);
        var v = Math.max(-VOTE_MAX, Math.min(VOTE_MAX, vote(p, axis) + by));
        if (axis) p.vy = v; else p.vx = v;
    }
    /* mine: where our raw frame has the player; theirs: where it says it is (both our units, centred).
     * Only when the two orientations are far enough apart to tell. */
    /** @param {number} mine @param {number} theirs @param {number} tol @returns {number} the vote on the axis: 1 same, -1 mirrored, 0 none */
    function axisVote(mine: number, theirs: number, tol: number): number {
        if (Math.abs(mine) < 250) return 0;
        var same = Math.abs(mine - theirs), flipped = Math.abs(mine + theirs), best = Math.min(same, flipped);
        if (best > tol || Math.max(same, flipped) - best < 400) return 0;
        return same <= flipped ? 1 : -1;
    }
    /* PR #247 review 7701355352 R247-06: the player's cells and its ghost in one calibration are one player seen
     * twice (a nick and a mass are no proof that they are independent): together they give at most one vote per
     * axis, and none on an axis where they disagree (no side is picked) */
    /** @param {Voter} p @param {number} axis @param {number} a @param {number} b the two sources' votes (1, -1, 0 none) */
    function epochVote(p: Voter, axis: number, a: number, b: number) {
        if (a && b && a !== b) return;
        if (a || b) addVote(p, axis, a || b);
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
    /* t: the time of the last world update record of the cell (cell.updateTime, the packet's clock; 0 none) */
    type Seen = { key: string, x: number, y: number, r: number, mass: number, id: string, t: number };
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
            /* id: one cell seen twice (overlapping Full Map views) counts once (calibrate) */
            var cid = typeof c.id === 'number' ? 'i' + c.id : c.x + ',' + c.y + ',' + c.size;
            /* R247-04: updateTime is written only by a world update record (agar-world-updates.js and the other
             * protocols' update paths), never by the drawing's glide between packets */
            var ut = c.updateTime;
            out.push({ key: nameKey(c.nick), x: fx * (c.x + ox), y: fy * (c.y + oy), r: c.size, mass: c.size * c.size / 100, id: cid, t: typeof ut === 'number' && Number.isFinite(ut) ? ut : 0 });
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
    /* Each alive player with a position, at most every CAL_GAP_MS (one calibration): the cells with its name and
     * its ghost. Returns true when a player's verified state or orientation changed. */
    /** @param {Iterable<Voter>} list @param {number} now Date.now() */
    function calibrate(list: Iterable<Voter>, now: number): boolean {
        var g = lm();
        if (!g) return false;
        var kx = scale(0), ky = scale(1), cells: Seen[] | null = null, gh: Ghost[] | null | undefined, self: LmPlayerPoint | null | undefined, changed = false;
        for (var p of list) {
            if (!p || !p.alive || !p.hasPos || !(now - (p.calT || 0) >= CAL_GAP_MS)) continue;
            p.calT = now;
            own(p);
            var before = verified(p) + ':' + sign(p, 0) + ':' + sign(p, 1);
            var X = p.x / kx, Y = p.y / ky;
            /* PR #247 reviews 7696502941 R247-02 and 7701355352 R247-04 / R247-05: a vote needs a new local
             * observation of the player, a server packet not counted for it yet: for its cells the newest world update
             * record of the cells matched (cell.updateTime, above calK), for its ghost the leaderboard ghost list
             * (ghostCellsTime, above calG). The player's sample as sent only says where to look: a new sample against
             * the same cells or the same ghost list, the timer running again, a cell gliding between packets or one
             * no packet updated any more (stalled) count nothing. A player that stands still still gets a vote from
             * each new packet of its cells and each new ghost list (AgarTool sends changes only). nv / gv: the votes
             * of the cells and of the ghost, given together (epochVote, R247-06) */
            var nvx = 0, nvy = 0, gvx = 0, gvy = 0;
            if (p.nick && p.mass > 0) {
                if (!cells) cells = namedCells();
                var key = nameKey(p.nick), lim = Math.max(700, 2 * Math.sqrt(p.mass * 100));
                var named: Seen[] = [], ids: Record<string, true> = Object.create(null);
                for (var i = 0; i < cells.length; i++) {
                    var nc = cells[i]!;
                    if (!sameName(nc.key, key) || ids[nc.id]) continue;
                    ids[nc.id] = true;
                    named.push(nc);
                }
                /* the four orientations' mass errors (2 + sy: 1 or 3, 1 - sx: 0 or 2) and the newest packet of the
                 * cells each matched */
                var errs = [Infinity, Infinity, Infinity, Infinity], tms = [0, 0, 0, 0], bi = -1;
                for (var sx = 1; sx >= -1 && named.length; sx -= 2) for (var sy = 1; sy >= -1; sy -= 2) {
                    var cx = sx * X, cy = sy * Y, m = 0, n = 0, tm = 0, oi = (1 - sx) + (1 - sy) / 2;
                    for (var ci = 0; ci < named.length; ci++) {
                        var c = named[ci]!;
                        if (Math.hypot(c.x - cx, c.y - cy) > lim + c.r) continue;
                        m += c.mass; n++; if (c.t > tm) tm = c.t;
                    }
                    if (!n) continue;
                    var err = Math.abs(m - p.mass) / Math.max(p.mass, 50);
                    if (err > 0.5) continue;
                    errs[oi] = err;
                    tms[oi] = tm;
                    if (bi < 0 || err < errs[bi]!) bi = oi;
                }
                if (bi >= 0 && tms[bi]! > (p.calK || 0)) {
                    p.calK = tms[bi]!;
                    var bsx = bi < 2 ? 1 : -1, bsy = bi % 2 ? -1 : 1;
                    /* R247-01: an axis is voted only when the best orientation is clearly better than every one
                     * with the other sign on that axis: same-name cells (a duplicate or cut name, the same mass)
                     * at both mirrored places leave the axis unknown (shown as before). A name and a mass are
                     * only a hint of who a cell is, never proof */
                    var altX = Math.min(errs[bi ^ 2]!, errs[bi ^ 3]!), altY = Math.min(errs[bi ^ 1]!, errs[bi ^ 3]!);
                    if (Math.abs(X) >= 250 && 2 * Math.abs(X) > lim && altX - errs[bi]! >= AMBIG) nvx = bsx;
                    if (Math.abs(Y) >= 250 && 2 * Math.abs(Y) > lim && altY - errs[bi]! >= AMBIG) nvy = bsy;
                }
            }
            var gt = g.ghostCellsTime || 0;
            if (p.mass >= 200 && gt > (p.calG || 0)) {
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
                    /* one ghost list, one use for the player (R247-05) */
                    if (hits === 1 && hit) { p.calG = gt; gvx = axisVote(hit.x, X, 1500); gvy = axisVote(hit.y, Y, 1500); }
                }
            }
            epochVote(p, 0, nvx, gvx);
            epochVote(p, 1, nvy, gvy);
            if (before !== verified(p) + ':' + sign(p, 0) + ':' + sign(p, 1)) changed = true;
        }
        return changed;
    }

    /* The sender's own ghost list (Agarbot.ovh ffa.reference: [x, y, mass] over its border's size, in
     * the frame of its position): the orientation that puts at least 3 of them onto 3 different ghosts of
     * ours, 2 more than any other, is its frame. Returns true when it changed the player's votes. */
    var refUsed: boolean[] = [];
    /** @param {Voter} p @param {unknown} ref @param {unknown} [ffa] the sender's ffa block (its stamp and referenceAge)
     *  @returns {boolean} */
    function alignByReference(p: Voter, ref: unknown, ffa?: unknown): boolean {
        if (!p || !p.alive || !p.hasPos || !Array.isArray(ref)) return false;
        /* PR #247 review 7701355352 R247-08: a list the sender made more than REF_FRESH_MS before it sent it
         * (referenceAge: its own clock, no clock of ours compared) is old; one without referenceAge is taken as
         * sent (a sender that does not send it) */
        var fo = ffa && typeof ffa === 'object' ? ffa as Record<string, unknown> : null;
        var age: unknown = fo ? fo['referenceAge'] : undefined, stamp: unknown = fo ? fo['stamp'] : undefined;
        if (age !== undefined && !(typeof age === 'number' && age >= 0 && age <= REF_FRESH_MS)) return false;
        var theirs: Ghost[] = [], key = typeof stamp === 'number' || typeof stamp === 'string' ? String(stamp).slice(0, 24) : '';
        for (var i = 0; i < ref.length && i < 32; i++) {
            var r: unknown = ref[i];
            if (!Array.isArray(r) || r.length < 3) continue;
            var x = Number(r[0]), y = Number(r[1]), m = Number(r[2]);
            if (Number.isFinite(x) && Number.isFinite(y) && m > 0 && Math.abs(x) <= 1 && Math.abs(y) <= 1) { theirs.push({ x: x, y: y, mass: m }); key += '|' + x + ',' + y + ',' + m; }
        }
        if (theirs.length < 3) return false;
        /* R247-08: each list of the sender (its stamp and its ghosts) is used once: the same list given back again
         * (a repeated roster, an old cached position) adds nothing, also once our game connection (_lmOriGen) is
         * a new one and the votes started again (refKey is kept across connections) */
        if (key === p.refKey) return false;
        p.refKey = key;
        var gh = ghosts(), w = span(0), h = span(1);
        if (!gh || !w || !h) return false;
        var scores: Array<{ sx: number, sy: number, n: number }> = [];
        for (var sx = 1; sx >= -1; sx -= 2) for (var sy = 1; sy >= -1; sy -= 2) {
            /* R247-07: one of ours for one of theirs. A ghost of theirs counts only when exactly one ghost of ours
             * fits it (two close ones of similar mass tell nothing) and that one did not count already (duplicate
             * or overlapping ghosts of theirs onto one of ours count once) */
            var n = 0;
            for (var u = 0; u < gh.length; u++) refUsed[u] = false;
            for (var k = 0; k < theirs.length; k++) {
                var t = theirs[k]!, tol = Math.max(20, t.mass * 0.03), only = -1;
                for (var j = 0; j < gh.length; j++) {
                    var o = gh[j]!;
                    if (!(Math.abs(o.mass - t.mass) <= tol && Math.abs(o.x / w - sx * t.x) < 0.025 && Math.abs(o.y / h - sy * t.y) < 0.025)) continue;
                    if (only >= 0) { only = -2; break; }
                    only = j;
                }
                if (only < 0 || refUsed[only]) continue;
                refUsed[only] = true;
                n++;
            }
            scores.push({ sx: sx, sy: sy, n: n });
        }
        scores.sort(function (a, b) { return b.n - a.n; });
        var top = scores[0]!, next = scores[1]!;
        if (top.n < 3 || top.n - next.n < 2) return false;
        own(p);
        var before = vote(p, 0) + ':' + vote(p, 1);
        p.vx = top.sx * VOTE_MAX;
        p.vy = top.sy * VOTE_MAX;
        return before !== vote(p, 0) + ':' + vote(p, 1);
    }

    /* ---------- our own echo ---------- */
    /* Owner report 2026-12-14 (Rotate Map on): our own player was on the team list three times, its copies
     * at the mirrored place. A network that gives our own place back under an id that is not the one it
     * gave us (AgarTool's 0x9b, Agarbot.ovh's sid) made us a teammate of ourselves, and the copy, sent in
     * the raw frame and never lined up (our own cells and ghost are left out of the votes), was drawn
     * mirrored. The places we sent last per network (at most OWN_MAX, OWN_MS old) with our nick: a player
     * given back with our nick at exactly one of them is us. Pure arithmetic, bounded */
    var OWN_MAX = 32, OWN_MS = 5000;
    type OwnSent = { key: string, t: number[], x: number[], y: number[] };
    var ownSent: Record<string, OwnSent> = Object.create(null);
    /** @param {string} net @param {string} nick @param {number} x @param {number} y as sent @param {number} now */
    function noteOwn(net: string, nick: string, x: number, y: number, now: number) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        var key = nameKey(nick), o = ownSent[net];
        if (!o || o.key !== key) o = ownSent[net] = { key: key, t: [], x: [], y: [] };
        var last = o.t.length - 1;
        /* the same place again (standing still): its time only */
        if (last >= 0 && o.x[last] === x && o.y[last] === y) { o.t[last] = now; return; }
        o.t.push(now); o.x.push(x); o.y.push(y);
        if (o.t.length > OWN_MAX) { o.t.shift(); o.x.shift(); o.y.shift(); }
    }
    /** @param {string} net @param {string} nick @param {number} x @param {number} y as given back @param {number} now
     *  @returns {boolean} our own place: our nick at a place we sent in the last OWN_MS */
    function isOwn(net: string, nick: string, x: number, y: number, now: number): boolean {
        var o = ownSent[net];
        if (!o || !o.t.length || nameKey(nick) !== o.key) return false;
        for (var i = o.t.length - 1; i >= 0; i--) {
            /* #255 R32: a place noted "after" now (the clock was set back) is no recent evidence */
            if (now < o.t[i]!) continue;
            if (now - o.t[i]! > OWN_MS) break;
            if (o.x[i] === x && o.y[i] === y) return true;
        }
        return false;
    }

    /* ---------- one row per player ---------- */
    /* Owner report 2026-12-14 (Rotate Map on): relay teammates were on the team list two and three times, the
     * copies at the mirrored sector or with a slightly other mass. A Legend Mod teammate heard over AgarTool or
     * Agarbot.ovh too comes there under another id, in the frame it was sent in, and its ogIds miss the relay id
     * the list has while the list is fed by the alternative socket (Agile). The row of the list that is the same
     * player (a row of another network, not one of the skip prefixes): its name, and, when both places are
     * known, a place within TWIN_TOL in one of the four orientations (direct or mirrored on either axis: the
     * player's frame is not known yet). Once matched, the match holds TWIN_FAR_MS while the places part (a
     * respawn, the two networks' delays). Pure arithmetic, bounded by the list's length.
     * #255 R04 (review 7707671366): a name and a place are no identity, so only close evidence counts and an
     * unclear case stays two rows. A name with no place to compare (either side) is no match: a player without a
     * place is no live row of the list anyway, and another player of that name kept his own row. TWIN_TOL is 600
     * (1500 took a player of that name 700 away). A row of the list is the copy of one player of a network only
     * (claims: a second player of that name there, another id, keeps his own row; a claim its player renews on each
     * sync lapses CLAIM_MS after the last one: the network ticks once a second).
     * #255 R09 (reviews 7711121540, 7715915028): even so the row found is a guess, not the player's identity (that is
     * only an id: AgarTool's ogIds, agartool.js ogOnList). The callers show that player from the row found, once (the
     * owner's order in #255: one row per teammate), and ask again on every sync: nothing is remembered by name and
     * place, so he gets his own row as soon as the match ends */
    var TWIN_TOL = 600, TWIN_FAR_MS = 3000, CLAIM_MAX = 600, CLAIM_MS = 1500;
    var claims: Record<string, { p: Voter, t: number }> = Object.create(null), claimN = 0;
    /** @param {Voter} p @param {string} key network prefix and row id @param {number} now */
    function claim(p: Voter, key: string, now: number) {
        if (p.twinKey && p.twinKey !== key) unclaim(p);
        if (!claims[key]) {
            if (++claimN > CLAIM_MAX) {
                for (var k in claims) if (now - claims[k]!.t >= CLAIM_MS || now < claims[k]!.t) { delete claims[k]; claimN--; }
                if (claimN > CLAIM_MAX) { claims = Object.create(null); claimN = 1; }
            }
        }
        claims[key] = { p: p, t: now };
        p.twinKey = key;
    }
    /** @param {Voter} p */
    function unclaim(p: Voter) {
        var key = p.twinKey;
        if (key && claims[key] && claims[key]!.p === p) { delete claims[key]; claimN--; }
        p.twinKey = null;
    }
    /** @param {LmTeamMate} r @returns {boolean} alive with an observed, finite place */
    function placedRow(r: LmTeamMate): boolean {
        return !!r.alive && r.positionInitialized !== false && Number.isFinite(r.x) && Number.isFinite(r.y);
    }
    /** @param {Voter} p @param {ArrayLike<LmTeamMate>} list the team list @param {string[]} skip id prefixes of rows that are no other network's
     *  @param {number} now Date.now() @returns {LmTeamMate | null} the row that already shows this player */
    function twinOf(p: Voter, list: ArrayLike<LmTeamMate>, skip: string[], now: number): LmTeamMate | null {
        var key = nameKey(p.nick);
        var X = p.x / scale(0), Y = p.y / scale(1);
        var placed = !!p.alive && !!p.hasPos && Number.isFinite(X) && Number.isFinite(Y);
        if (!key || !list || !placed) { unclaim(p); p.twinId = null; p.twinFar = 0; return null; }
        var net = skip[0] || '', prev: LmTeamMate | null = null, prevKey = '';
        for (var i = 0; i < list.length && i < 300; i++) {
            var r = list[i], rid: unknown = r ? r.id : null;
            if (!r || rid == null) continue;
            if (typeof rid === 'string' && skip.some(function (s) { return (rid as string).indexOf(s) === 0; })) continue;
            if (!sameName(nameKey(r.nick), key) || !placedRow(r)) continue;
            /* the copy of another player of this network already (its claim fresh) */
            var ck = net + '|' + String(rid), c = claims[ck];
            if (c && c.p !== p && now - c.t < CLAIM_MS && now >= c.t) continue;
            for (var sx = 1; sx >= -1; sx -= 2) for (var sy = 1; sy >= -1; sy -= 2) {
                if (Math.hypot(r.x - sx * X, r.y - sy * Y) <= TWIN_TOL) { claim(p, ck, now); p.twinId = rid as string | number; p.twinFar = 0; return r; }
            }
            if (rid === p.twinId) { prev = r; prevKey = ck; }
        }
        if (prev) {
            if (!p.twinFar) p.twinFar = now;
            if (now - p.twinFar < TWIN_FAR_MS) { claim(p, prevKey, now); return prev; }
        }
        unclaim(p);
        p.twinId = null; p.twinFar = 0;
        return null;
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
        /* PR #247 review 7701355352 R247-09: a frame chosen in an older game connection is none (its votes count
         * as none there too), also before the next updateFrame */
        if (f && f.gen !== gen()) f = null;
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
        var f = frames[net], gn = gen();
        if (!ref) { if (f) delete frames[net]; return; }
        var want: [number, number] = [sign(ref, 0), sign(ref, 1)];
        if (!f || f.gen !== gn) { frames[net] = { cur: want, want: null, at: 0, gen: gn }; return; }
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
        noteOwn: noteOwn,
        isOwn: isOwn,
        twinOf: twinOf,
        /* a new room of a network (or every network): the frame we send it in starts again */
        reset: function (net?: string) {
            if (net) { delete frames[net]; delete ownSent[net]; } else { frames = Object.create(null); ownSent = Object.create(null); }
            /* #255 R31: and that network's claims of list rows (twinOf: its key is the network's prefix, '|', the row id), so
             * a player of the new room is not refused a row an old one claimed; every claim for a reset of every network */
            if (!net) { claims = Object.create(null); claimN = 0; return; }
            for (var ck in claims) {
                var cnet = ck.slice(0, Math.max(0, ck.indexOf('|')));
                if (cnet === net || cnet === net + ':') {
                    var cp = claims[ck]!.p;
                    if (cp && cp.twinKey === ck) cp.twinKey = null;
                    delete claims[ck]; claimN--;
                }
            }
        },
        /* a player's votes start again (AgarTool: it joined the room again, perhaps from a new game connection) */
        forget: function (p: Voter) { p.vx = 0; p.vy = 0; p.calK = 0; p.calG = 0; p.calGen = gen(); },
        _test: { nameKey: nameKey, sameName: sameName, sign: sign, known: known, frames: function () { return frames; } }
    };
})(typeof window !== 'undefined' ? window : /** @type {Window} */ ((/** @type {unknown} */ (((this)) as unknown)) as Window)); /* this: the global object outside a page (tests), standing in for window */
