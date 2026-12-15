// @ts-check
/*
 * HUD helpers (Legend Mod).
 *
 * Each helper has its own option in the settings, all off by default:
 *   hudMoveDir         arrow from your cells' centre toward where they really move
 *                      (from their position over the last frames, not the mouse); also multibox units
 *   hudMergeSound      short sound when two of your cells can merge again (agar.io, an estimate,
 *                      and Expanding Land / LegendWorld, whose server uses the same rule:
 *                      server.c merge_seconds = 29 + 8/300 * mass)
 *   hudRelativeMass    other players' mass as a ratio to your biggest cell (1.75x, 0.40x, "=")
 *   hudEdgeTeammates   arrows at the screen edges toward teammates (positions the minimap gets)
 *   mbOffscreenArrows  (Settings > Multibox, on by default) with multibox, an arrow toward each of
 *                      your other players (P1..P6) off the screen, in its slot colour with its
 *                      label; mbOffscreenDistance adds its distance
 *   hudEdgeThreats     arrows toward big cells that just left the screen (last position received,
 *                      fading after a few seconds)
 *   massFormat         1 exact, 2 12.3k, 3 auto (Settings > Mass: "Mass format"; 0 of older
 *                      versions was "as Short mass"); the core draws 1 and 2 itself
 * Hotkey (no default key): hold for precision zoom.
 *
 * ogario.v4.js calls frame() once per rendered frame after the cell overlays; it returns at once
 * while every option is off. Drawing reuses objects and cached strings: no garbage per frame.
 */
(function () {
    'use strict';
    if (window._lmHudHelpersLoaded) return;
    window._lmHudHelpersLoaded = true;

    /** @typedef {{ has: boolean, x: number, y: number, t: number, n: number, vx: number, vy: number }} HhDir  smoothed movement */
    /** @typedef {LmCell} HhCell  a cell-model.js cell (not typed yet, as LmActiveUnit.cells) */
    /** @typedef {{ num: number, cells: HhCell[], dir: HhDir, prevCount: number, beep: boolean, seq: number, beepSeq: number, beepReady: boolean,
     *   maxSize: number, sx: number, sy: number, sw: number, n: number }} HhOwner  one owner's cells (main player or a unit) */
    /** @typedef {DrawRender} HhRender  the ogario.v4.js renderer (untyped engine object: scale, camX / camY, canvas, dpr...) */

    /* ───────────────────────── pure parts (developers/tests/hudhelpers.js) ───────────────────────── */

    /*
     * Smoothed movement of a group of cells. st keeps the last centre and the velocity
     * (world units per second). A change in the number of cells (split, merge, eaten) moves the
     * centre without the group moving: re-anchor then instead of reading it as a jump. A long gap
     * (hidden tab) or a teleport (respawn, multibox swap) starts over.
     */
    /** @param {HhDir} st @param {number} x @param {number} y @param {number} count @param {number} t @param {number} tau */
    type HhDir = { has: boolean, x: number, y: number, t: number, n: number, vx: number, vy: number };
    type HhCell = LmCell;
    type HhOwner = { num: number, cells: HhCell[], dir: HhDir, prevCount: number, beep: boolean, seq: number, beepSeq: number, beepReady: boolean, maxSize: number, sx: number, sy: number, sw: number, n: number };
    type HhRender = DrawRender;
    function updateDirection(st: HhDir, x: number, y: number, count: number, t: number, tau: number) {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(t)) return st;
        var dt = st.has ? t - st.t : 0;
        var dx = x - st.x, dy = y - st.y;
        if (st.has && dt >= 0 && dt <= 500 && count !== st.n) {
            st.x = x; st.y = y; st.t = t; st.n = count;
            return st;
        }
        if (!st.has || dt > 500 || dt < 0 || dx * dx + dy * dy > 4000000) {
            st.x = x; st.y = y; st.t = t; st.n = count;
            st.vx = 0; st.vy = 0; st.has = true;
            return st;
        }
        if (dt < 1) return st;
        var k = 1 - Math.exp(-dt / (tau > 0 ? tau : 150));
        st.vx += (dx * 1000 / dt - st.vx) * k;
        st.vy += (dy * 1000 / dt - st.vy) * k;
        st.x = x; st.y = y; st.t = t;
        return st;
    }

    /*
     * Merge readiness (for the merge sound) of one owner's cells (main player or one multibox unit),
     * read from the merge timing state (LMexpress/engine/mergetimer.js: MergeTimerController, its one
     * writer; the seconds timer and the merge rings read the same deadlines). Returns the number of
     * pieces that can merge (remaining 0); pieces without a seen split (unknown, null) never count.
     * A newly armed split (a higher armSeq than the owner saw) sets owner.beep once; beepReady
     * tells when a piece of that split can merge, so an older split's ready pieces do not beep.
     * The first look at an owner (seq < 0) only takes its splits as seen.
     */
    /** @param {HhOwner} owner @param {HhCell[]} cells @param {number} count */
    function trackMerge(owner: HhOwner, cells: HhCell[], count: number) {
        var MT = window.MergeTimerController;
        if (!MT || typeof MT.remaining !== 'function' || typeof MT.armSeq !== 'function') return 0;
        var ready = 0, newest = owner.seq < 0 ? 0 : owner.seq, i, c, r, q;
        owner.beepReady = false;
        for (i = 0; i < count; i++) {
            c = cells[i];
            if (!c) continue;
            q = MT.armSeq(c);
            if (q > newest) newest = q;
        }
        if (owner.seq >= 0 && newest > owner.seq) {
            owner.beep = true;
            owner.beepSeq = newest;
        }
        owner.seq = newest;
        for (i = 0; i < count; i++) {
            c = cells[i];
            if (!c) continue;
            r = MT.remaining(c);
            if (r === 0 && count > 1) {
                ready++;
                if (owner.beepSeq && MT.armSeq(c) === owner.beepSeq) owner.beepReady = true;
            }
        }
        if (count <= 1) owner.beep = false;
        owner.prevCount = count;
        return ready;
    }

    /** @type {Map<number, string>} */
    var _ratioTxt: Map<number, string> = new Map();
    /* other / own mass: "=" within 5 %, two decimals below 10x, whole numbers above */
    /** @param {number} r @returns {string} */
    function ratioText(r: number): string {
        if (!(r > 0) || !Number.isFinite(r)) return '';
        var key = r < 9.995 ? Math.round(r * 100) : 1000 + Math.round(r);
        var t = _ratioTxt.get(key);
        if (t !== undefined) return t;
        if (key >= 95 && key <= 104) t = '=';
        else if (key < 1000) t = (key / 100).toFixed(2) + 'x';
        else t = (key - 1000) + 'x';
        if (_ratioTxt.size > 4000) _ratioTxt.clear();
        _ratioTxt.set(key, t);
        return t;
    }

    /** @type {Map<number, string>[]} */
    var _massTxt: Map<number, string>[] = [new Map(), new Map(), new Map(), new Map()];
    /*
     * Mass as text. mode 0: as before (shortMass: 1000 and more as 1.2k), 1: exact,
     * 2: 12.3k from 1000, 3: auto (exact below 10000, 12.3k below 100k, 123k, then 1.2M).
     */
    /** @param {number} mass @param {number} mode @param {boolean} [shortMass] @returns {string} */
    function formatMass(mass: number, mode: number, shortMass?: boolean): string {
        var m = mass > 0 ? Math.floor(mass) : 0;
        mode = mode === 1 || mode === 2 || mode === 3 ? mode : (shortMass ? 2 : 1);
        var cache = _massTxt[mode];
        var t = cache.get(m);
        if (t !== undefined) return t;
        if (mode === 1 || m < 1000 || (mode === 3 && m < 10000)) t = String(m);
        else if (mode === 2 || m < 100000) t = (Math.round(m / 100) / 10) + 'k';
        else if (m < 1000000) t = Math.round(m / 1000) + 'k';
        else t = (Math.round(m / 100000) / 10) + 'M';
        if (cache.size > 4000) cache.clear();
        cache.set(m, t);
        return t;
    }

    /*
     * Where an off-screen point (tx, ty) shows on the screen edge: the line from the screen centre
     * toward it, cut at a margin inside the edges. out.x/out.y on screen, out.a the angle.
     */
    /** @param {number} cx @param {number} cy @param {number} tx @param {number} ty @param {number} w @param {number} h
     *  @param {number} margin @param {{ x: number, y: number, a: number }} out */
    function edgePoint(cx: number, cy: number, tx: number, ty: number, w: number, h: number, margin: number, out: { x: number, y: number, a: number }) {
        var dx = tx - cx, dy = ty - cy;
        out.a = Math.atan2(dy, dx);
        var hw = w / 2 - margin, hh = h / 2 - margin;
        if (hw < 1) hw = 1;
        if (hh < 1) hh = 1;
        var ax = Math.abs(dx), ay = Math.abs(dy);
        var k = (ax * hh > ay * hw) ? hw / (ax || 1) : hh / (ay || 1);
        if (k > 1) k = 1;
        out.x = cx + dx * k;
        out.y = cy + dy * k;
        return out;
    }

    /* ───────────────────────── state ───────────────────────── */

    var MAX_OWNERS = 9; /* main player + up to 8 multibox units */
    /** @type {HhOwner[]} */
    var owners: HhOwner[] = [];
    for (var _oi = 0; _oi < MAX_OWNERS; _oi++) {
        owners.push({
            /* num: whose cells (0 the main player, else the unit number), -1 a free entry */
            num: _oi ? -1 : 0, cells: [], dir: { has: false, x: 0, y: 0, t: 0, n: 0, vx: 0, vy: 0 },
            prevCount: 0, beep: false, seq: -1, beepSeq: 0, beepReady: false, maxSize: 0, sx: 0, sy: 0, sw: 0, n: 0
        });
    }
    var refMass = 0;            /* mass of the reference unit's biggest cell (0 when not playing) */
    var refOwner = 0;           /* that unit: 0 the main player, else the multibox unit number */
    var _pA = { x: 0, y: 0 }, _edge = { x: 0, y: 0, a: 0 };
    var _lastBeep = 0;

    /** @returns {Partial<LmSettingsValues>} window.legendmod5 is defaultmapsettings ({} before it loads) */
    function S(): Partial<LmSettingsValues> { return window.legendmod5 || {}; }
    /** @param {HhCell} c */
    function isOwn(c: HhCell) { return !!(c && (c.isPlayerCell || c.isPlayerCellMulti)); }

    /* The entry of a multibox unit: units are numbered by connection (with Full Map spectators a
     * unit can be 18), so the number is no index; the entry it has, else a free one (its movement
     * and merge state start again). 0: none free (more than 8 units). */
    /** @param {number} num */
    function ownerOf(num: number) {
        var i, free = 0, o;
        for (i = 1; i < MAX_OWNERS; i++) {
            if (owners[i].num === num) return i;
            if (!free && owners[i].num < 0) free = i;
        }
        if (free) {
            o = owners[free];
            o.num = num; o.dir.has = false; o.prevCount = 0; o.beep = false; o.seq = -1; o.beepSeq = 0;
        }
        return free;
    }

    /* Own cells of every owner into owners[k].cells (arrays reused), with their centre and size. */
    /** @param {LmConnection} LM */
    function gatherOwners(LM: LmConnection) {
        var i, o, c, w;
        for (i = 0; i < MAX_OWNERS; i++) owners[i].cells.length = 0;
        var pc = LM.playerCells;
        if (pc && pc.length) for (i = 0; i < pc.length; i++) if (pc[i] && !pc[i].removed) owners[0].cells.push(pc[i]);
        var mc = LM.playerCellsMulti;
        if (mc && mc.length) {
            for (i = 0; i < mc.length; i++) {
                c = mc[i];
                if (!c || c.removed) continue;
                var k = (c.spectator as number) | 0;
                if (k > 0 && (k = ownerOf(k))) owners[k].cells.push(c);
            }
        }
        for (i = 0; i < MAX_OWNERS; i++) {
            o = owners[i];
            var sx = 0, sy = 0, sw = 0, ms = 0;
            for (var j = 0; j < o.cells.length; j++) {
                c = o.cells[j];
                w = c.size * c.size;
                sx += c.x * w; sy += c.y * w; sw += w;
                if (c.size > ms) ms = c.size;
            }
            o.n = o.cells.length;
            o.sw = sw;
            o.maxSize = ms;
            if (sw > 0) { o.sx = sx / sw; o.sy = sy / sw; }
            /* a unit without cells gives its entry back */
            if (i && !o.n) o.num = -1;
        }
        /* reference for the relative mass and the threat arrows: the unit you
         * control, as the opponent colours (compareCells) use it: the focused multibox unit, else
         * the main player; when that one has no cells, the main player or the biggest unit */
        var act = /** @type {number} */ ((window.multiboxPlayerEnabled) as number) | 0, ro = 0; /* null | 0: 0 */
        for (i = 1; act > 0 && i < MAX_OWNERS; i++) if (owners[i].num === act && owners[i].n) { ro = i; break; }
        if (!ro && !owners[0].n) for (i = 1; i < MAX_OWNERS; i++) if (owners[i].maxSize > owners[ro].maxSize) ro = i;
        var ref = owners[ro].maxSize;
        refOwner = ref > 0 ? owners[ro].num : 0;
        refMass = ref > 0 ? ref * ref / 100 : 0;
    }

    /* ───────────────────────── 1. movement direction (hudMoveDir) ───────────────────────── */

    /** @param {CanvasRenderingContext2D} ctx @param {HhRender} render @param {number} now */
    function drawMoveDir(ctx: CanvasRenderingContext2D, render: HhRender, now: number) {
        var scale = render.scale || 1;
        ctx.save();
        try {
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            for (var i = 0; i < MAX_OWNERS; i++) {
                var o = owners[i];
                if (!o.n) { o.dir.has = false; continue; }
                updateDirection(o.dir, o.sx, o.sy, o.n, now, 160);
                var vx = o.dir.vx, vy = o.dir.vy;
                var speed = Math.sqrt(vx * vx + vy * vy);
                if (speed < 25) continue;
                var ux = vx / speed, uy = vy / speed;
                /* from the centre to past the biggest cell, longer the faster it moves */
                var len = o.maxSize + 30 / scale + Math.min(speed * 0.35, 500);
                var p0 = render.getLegendWorldAttachedRenderPoint ? render.getLegendWorldAttachedRenderPoint(o.sx, o.sy, _pA) : (_pA.x = o.sx, _pA.y = o.sy, _pA);
                var ex = p0.x + ux * len, ey = p0.y + uy * len;
                var head = Math.max(10 / scale, Math.min(o.maxSize * 0.35, 60 / scale));
                ctx.globalAlpha = Math.min(0.85, 0.35 + speed / 1200);
                ctx.strokeStyle = 'rgba(255, 214, 64, 1)';
                ctx.fillStyle = 'rgba(255, 214, 64, 1)';
                ctx.lineWidth = Math.max(2, 3 / scale);
                ctx.beginPath();
                ctx.moveTo(p0.x, p0.y);
                ctx.lineTo(ex - ux * head * 0.8, ey - uy * head * 0.8);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(ex, ey);
                ctx.lineTo(ex - ux * head - uy * head * 0.6, ey - uy * head + ux * head * 0.6);
                ctx.lineTo(ex - ux * head + uy * head * 0.6, ey - uy * head - ux * head * 0.6);
                ctx.closePath();
                ctx.fill();
            }
        } finally {
            ctx.restore();
        }
    }

    /* ───────────────────────── 2. merge sound ───────────────────────── */

    /** @param {LmConnection} LM @param {number} now */
    function mergeFrame(LM: LmConnection, now: number) {
        /* agar.io (integrity: its official hosts) and Expanding Land / LegendWorld: the merge time
         * of both is MergeTimerController.duration; other servers have their own rules */
        var known = !!(LM.integrity || LM.isLegendWorld);
        var beepNow = false;
        for (var i = 0; i < MAX_OWNERS; i++) {
            var o = owners[i];
            var ready = trackMerge(o, o.cells, o.n);
            if (!known) continue;
            if (o.beep && ready >= 2 && o.beepReady) { o.beep = false; o.beepSeq = 0; beepNow = true; }
        }
        if (beepNow && now - _lastBeep > 1500) {
            _lastBeep = now;
            var app = window.application;
            /* a notification for any of the owners (main player or a unit): not positional, as
             * before #144 (at the main player's position it panned a unit's beep away from it) */
            if (app && app._lmOptSound && app.playSound) app.playSound(app._lmOptSound('mergeReady'));
        }
    }

    /* ───────────────────────── 3. mass text (called by both renderers) ───────────────────────── */

    /* Text for a cell's mass with massFormat / hudRelativeMass; mass already as the game shows it. */
    /** @param {number} mass @param {HhCell} cell */
    function massText(mass: number, cell: HhCell) {
        var s = S();
        if (s.hudRelativeMass && refMass > 0 && cell && !isOwn(cell) && !cell.isVirus && !cell.isFood && !cell.isEjected) {
            var r = ratioText(mass / refMass);
            if (r) return r;
        }
        return formatMass(mass, +/** @type {number} */ ((s.massFormat) as number) || 0, !!s.shortMass); /* undefined: NaN, then 0 */
    }

    /* ───────────────────────── 4. edge indicators (hudEdgeTeammates, hudEdgeThreats) ───────────────────────── */

    var edgeCv = /** @type {HTMLCanvasElement | null} */ ((null) as HTMLCanvasElement | null), edgeCtx = /** @type {CanvasRenderingContext2D | null} */ ((null) as CanvasRenderingContext2D | null), edgeShown = false;
    var THREAT_SLOTS = 8, THREAT_FADE = 4000;
    /** @type {{ id: number, x: number, y: number, mass: number, seen: number }[]} */
    var threats: { id: number, x: number, y: number, mass: number, seen: number }[] = [];
    for (var _ti = 0; _ti < THREAT_SLOTS; _ti++) threats.push({ id: -1, x: 0, y: 0, mass: 0, seen: 0 });
    var _threatScanAt = 0;
    var FONT_SMALL = '600 10px Ubuntu, Arial, sans-serif', FONT_NORMAL = '600 12px Ubuntu, Arial, sans-serif';
    /* the Team Target label (#257): one step larger than the other arrows' (FONT_NORMAL on a small screen), times
     * the HUD scale: targetFont */

    /** @param {HhRender} render */
    function ensureEdgeCanvas(render: HhRender) {
        var parent = (render && render.canvas && render.canvas.parentNode) || document.body;
        if (!parent) return null;
        if (edgeCv) {
            if (edgeCv.isConnected === false || edgeCv.parentNode !== parent) parent.appendChild(edgeCv);
            if (!edgeCtx) edgeCtx = edgeCv.getContext('2d');
            return edgeCtx ? edgeCv : null;
        }
        edgeCv = document.createElement('canvas');
        edgeCv.id = 'lm-hh-edge';
        var z = (render && Number.isFinite(render._renderLayerZ) ? render._renderLayerZ as number : 1) + 5;
        /* next to the game canvases and above them (the overlay canvas is +4), below the HUD boxes
         * (z-index 100); never takes taps or clicks */
        edgeCv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;background:transparent;z-index:' + z + ';display:none';
        parent.appendChild(edgeCv);
        edgeCtx = edgeCv.getContext('2d');
        return edgeCtx ? edgeCv : null;
    }

    function hideEdges() {
        if (edgeCv && edgeShown) {
            if (edgeCtx) {
                edgeCtx.setTransform(1, 0, 0, 1, 0, 0);
                edgeCtx.clearRect(0, 0, edgeCv.width, edgeCv.height);
            }
            /* P1 fix #65: release the VRAM backing buffer when edges are off.
             * A hidden full-screen canvas still holds width × height × 4 bytes
             * of GPU memory. Setting dimensions to 0 releases it. */
            edgeCv.width = 0; edgeCv.height = 0;
            edgeCv.style.display = 'none';
        }
        edgeShown = false;
    }

    /* another connection's copy of one of your own cells: your nick, distinct connection source,
     * matching cell location and comparable size (#146 LM-B74 / RA-09-02). A distinct entity on
     * the same authoritative source or a mismatched-mass enemy sharing your nick is never suppressed. */
    /** @param {HhCell} c */
    function ownCopy(c: HhCell) {
        var cSrc = c._lmSrc != null ? c._lmSrc : 0;
        var cSize = c.targetSize || c.size || 0;
        for (var i = 0; i < MAX_OWNERS; i++) {
            var o = owners[i];
            if (!o.n) continue;
            for (var j = 0; j < o.n; j++) {
                var oc = o.cells[j];
                if (!oc || oc.nick !== c.nick) continue;
                var ocSrc = oc._lmSrc != null ? oc._lmSrc : (o.num || 0);
                if (cSrc === ocSrc && c.id !== oc.id) continue;
                var ocSize = oc.size || 0;
                var maxS = Math.max(cSize, ocSize), minS = Math.min(cSize, ocSize);
                if (maxS > minS * 1.25 + 2) continue;
                var r = ocSize + 1;
                if ((oc.x - c.x) * (oc.x - c.x) + (oc.y - c.y) * (oc.y - c.y) <= r * r) return true;
            }
        }
        return false;
    }
    /* the threats belong to one connection (its socket and number) and display coordinate basis:
     * another server's, previous socket's, or rotated Rotate Map frames are reprojected or cleared
     * (#146 LM-B73 / RA-09-01) */
    var _threatConn: LmConnection | null = null, _threatSeq: unknown = null, _threatSock: unknown = null;
    var _threatCoordRev: unknown = undefined, _threatFlip = 0;
    function threatBasis(LM: LmConnection): number {
        var v = LM.vector && LM.vector[LM.vnr];
        return v ? (v[0] ? 1 : 0) | (v[1] ? 2 : 0) : ((LM.vnr | 0) & 3);
    }
    /** @param {LmConnection} LM */
    function threatOwner(LM: LmConnection) {
        var flip = threatBasis(LM);
        var rev = LM._lmCoordRev;
        if (_threatConn !== LM || _threatSeq !== LM._connectSeq || _threatSock !== LM.socket) {
            _threatConn = LM; _threatSeq = LM._connectSeq; _threatSock = LM.socket;
            _threatFlip = flip; _threatCoordRev = rev;
            for (var i = 0; i < THREAT_SLOTS; i++) threats[i].id = -1;
            _threatScanAt = 0;
            return;
        }
        if (_threatFlip !== flip || _threatCoordRev !== rev) {
            var diff = _threatFlip ^ flip;
            var canX = !(diff & 1) || typeof LM.translateX === 'function';
            var canY = !(diff & 2) || typeof LM.translateY === 'function';
            var canReproject = (diff !== 0) && canX && canY;
            for (var k = 0; k < THREAT_SLOTS; k++) {
                var t = threats[k];
                if (t.id === -1) continue;
                if (canReproject) {
                    if (diff & 1) t.x = LM.translateX(t.x);
                    if (diff & 2) t.y = LM.translateY(t.y);
                } else {
                    t.id = -1;
                }
            }
            _threatFlip = flip; _threatCoordRev = rev;
            _threatScanAt = 0;
        }
    }

    /** @param {LmConnection} LM @param {number} now */
    function scanThreats(LM: LmConnection, now: number) {
        var cells = LM.cells;
        if (!cells || !(refMass > 0)) return;
        var min = refMass * 1.3, i, j, c, s, m, slot;
        for (i = 0; i < cells.length; i++) {
            c = cells[i];
            if (!c || c.removed || c.isFood || c.isVirus || c.isEjected || isOwn(c)) continue;
            /* another connection's copy of your own multibox cells is not a threat */
            if (c.nick && ownCopy(c)) continue;
            s = c.targetSize || c.size;
            m = s * s / 100;
            if (m < min) continue;
            slot = null;
            for (j = 0; j < THREAT_SLOTS; j++) if (threats[j].id === c.id) { slot = threats[j]; break; }
            if (!slot) {
                /* a free (or the oldest) slot */
                slot = threats[0];
                for (j = 0; j < THREAT_SLOTS; j++) {
                    if (threats[j].id === -1) { slot = threats[j]; break; }
                    if (threats[j].seen < slot.seen) slot = threats[j];
                }
                slot.id = c.id;
            }
            slot.x = c.x; slot.y = c.y; slot.mass = m; slot.seen = now;
        }
    }

    /** @param {CanvasRenderingContext2D} ctx @param {number} x @param {number} y @param {number} a @param {number} size
     *  @param {string} color @param {number} alpha */
    function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, size: number, color: string, alpha: number) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(size, 0);
        ctx.lineTo(-size * 0.7, size * 0.75);
        ctx.lineTo(-size * 0.35, 0);
        ctx.lineTo(-size * 0.7, -size * 0.75);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.stroke();
        ctx.restore();
    }

    /** @param {{ nick?: unknown, _lmHHNickSrc?: string, _lmHHNick?: string }} tm a team player (application.teamPlayers) */
    function nickOf(tm: { nick?: unknown, _lmHHNickSrc?: string, _lmHHNick?: string }) {
        var n = typeof tm.nick === 'string' ? tm.nick : '';
        if (tm._lmHHNickSrc !== n) {
            tm._lmHHNickSrc = n;
            tm._lmHHNick = n.length > 12 ? n.slice(0, 11) + '…' : n;
        }
        return tm._lmHHNick;
    }

    /* Our other players (multibox, Settings > Multibox mbOffscreenArrows, on by default; its own
     * switch, not hudEdgeTeammates): an arrow toward each one whose centre is off the screen, in its
     * slot colour (its ring and minimap dot) with its label (P2, with mbOffscreenDistance "P2 3.4k").
     * Which players and where on the screen is the core's (window.lmMbOffscreen, mb-camera-hud.js:
     * alive by lmMbPlayers.unitState, never the player you control, a Full Map tile or the in-game
     * spectator, through the frame's own world-to-screen step); read from window at each call (this
     * module may load after the core). Nothing is drawn, and the edge canvas stays hidden, while
     * none is off the screen.
     * A teammate who is one of our players (a unit's nick seen by the team server) gets no
     * teammate arrow: one player never gets two. The team list has no id of our units, so the
     * match is the nick each one spawned with (_mbNicks). */
    /** @typedef {{ n: number, list: { x: number, y: number, color: string, label: string }[] }} HhOffscreen  lmMbOffscreen's result */
    type HhOffscreen = { n: number, list: { x: number, y: number, color: string, label: string }[] };
    var _mbUnits = /** @type {LmMbUnit[]} */ (([]) as LmMbUnit[]), _mbNicks = /** @type {string[]} */ (([]) as string[]);

    /* The nick a unit spawned with: the one it sent (spect.js handleSendNick: this.nick), else
     * its slot's profile nick (the lookup handleSendNick uses: lmUnitProfileIdx) */
    /** @param {LmMbUnit} p */
    function unitNick(p: LmMbUnit) {
        if (typeof p.nick === 'string' && p.nick) return p.nick;
        var idx = window.lmUnitProfileIdx, pr = window.profiles;
        var prof = typeof idx === 'function' && pr ? pr[idx(p)] : null;
        return prof && typeof prof.nick === 'string' ? prof.nick : '';
    }

    /* Our multibox units into _mbUnits (window.lmMbUnits) and the nicks of all our players into
     * _mbNicks (0: P1's, LM.playerNick, the nick it spawned with). Both lists are rewritten in
     * place: an entry changes only when a unit or a nick does; nothing allocated per frame. */
    /** @param {LmConnection} LM */
    function gatherOwnPlayers(LM: LmConnection) {
        var units = typeof window.lmMbUnits === 'function' ? window.lmMbUnits(_mbUnits) : null;
        if (!units || units !== _mbUnits) { _mbUnits.length = 0; _mbNicks.length = 0; return 0; }
        var nk = typeof LM.playerNick === 'string' ? LM.playerNick : '';
        if (_mbNicks.length !== units.length + 1) _mbNicks.length = units.length + 1;
        if (_mbNicks[0] !== nk) _mbNicks[0] = nk;
        for (var i = 0; i < units.length; i++) {
            nk = units[i] ? unitNick(units[i]) : '';
            if (_mbNicks[i + 1] !== nk) _mbNicks[i + 1] = nk;
        }
        return units.length;
    }

    /** @param {unknown} nick */
    function isOwnPlayerNick(nick: unknown) {
        if (typeof nick !== 'string' || !nick) return false;
        for (var i = 0; i < _mbNicks.length; i++) if (_mbNicks[i] === nick) return true;
        return false;
    }

    /* this frame's off-screen players of ours (lmMbOffscreen), null when none is off the screen or
     * the switch is off */
    /** @param {HhRender} render @param {LmConnection} LM @param {Partial<LmSettingsValues>} s @returns {HhOffscreen | null} */
    function ownOffscreen(render: HhRender, LM: LmConnection, s: Partial<LmSettingsValues>): HhOffscreen | null {
        var f = window.lmMbOffscreen;
        if (!s.mbOffscreenArrows || !LM.multiBoxPlayerExists || typeof f !== 'function') return null;
        /** @type {HhOffscreen | null} */
        var off: HhOffscreen | null = f(render.canvasWidth || window.innerWidth, render.canvasHeight || window.innerHeight, !!s.mbOffscreenDistance);
        return off && off.n > 0 ? off : null;
    }

    /** @param {CanvasRenderingContext2D} ctx @param {HhOffscreen} off @param {number} cx @param {number} cy @param {number} W @param {number} H
     *  @param {number} size @param {number} margin */
    function drawOwnEdges(ctx: CanvasRenderingContext2D, off: HhOffscreen, cx: number, cy: number, W: number, H: number, size: number, margin: number) {
        for (var i = 0; i < off.n; i++) {
            var m = off.list[i];
            edgePoint(cx, cy, m.x, m.y, W, H, margin, _edge);
            drawArrow(ctx, _edge.x, _edge.y, _edge.a, size, m.color, 0.9);
            seenEdge(_edge.x, _edge.y);
            var lx = _edge.x - Math.cos(_edge.a) * (size + 14), ly = _edge.y - Math.sin(_edge.a) * (size + 10);
            ctx.globalAlpha = 0.85;
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(0,0,0,0.7)';
            ctx.strokeText(m.label, lx, ly);
            ctx.fillStyle = m.color;
            ctx.fillText(m.label, lx, ly);
        }
    }

    /* #257 Team Target: one arrow toward the selected teammate while he is off the screen (on it, TT-R01: a reticle on
     * his reported point instead, drawTargetView). When it shows is the
     * target owner's (application._lmTargetArrowPt, app-targeting.js: Show targeting, targeting on, available, a
     * position still fresh, the player playing); where it goes is the Multibox markers' geometry (lmWorldToScreen,
     * mb-camera-hud.js: the frame's own world-to-screen step, so zoom, the Multibox camera and Rotate Map's drawn
     * frame are the cells'; off the w x h screen as lmMbOffscreen tests it; edgePoint). Its look is its own: an open
     * chevron and a target reticle, outlined, in the HUD colour, labelled with the teammate's nick (as the target box
     * shows it, Unicode kept, at most 12 characters), inside the other arrows' line so it never sits on one, also at
     * HUD scale 2 (targetInset). The selected teammate keeps it whatever his nick (#257 TT-R03: no nick match), and
     * the teammate arrows (hudEdgeTeammates) skip the selected teammate while it shows.
     * Nothing allocated per frame: the point and the label are reused; the label and its width are made again only
     * when the nick changes.
     * Owner answers 2026-12-14: no switch of its own; under the nick the distance as the target box shows it
     * ("Distance: 4791 [B2]", application._lmTargetDistLabel, the box's one formatter, made again only when the
     * distance changed, so it is measured again only then); the arrow and its label follow the HUD scale (the
     * interface scale window.lmUiScale, 1 at the default hudScale, as the HUD boxes; read at most twice a second). */
    var _tgt = { x: 0, y: 0 }, _tgtNickSrc = '', _tgtLabel = '', _tgtLabelW = 0, _tgtLabelFont = '';
    var _tgtDist = '', _tgtDistW = 0, _tgtDistFont = '';
    var TGT_LABEL_MAX = 12;
    /* the HUD scale (clamped to 0.5 - 2 so the label stays readable), read every TGT_SCALE_MS; the label font made
     * again only when the scale or the screen size class changed */
    var TGT_SCALE_MS = 500, _tgtScale = 1, _tgtScaleAt = -Infinity, _tgtFont = '', _tgtFontK = 0, _tgtFontSmall = false;
    /** @param {number} now */
    function targetScale(now: number): number {
        if (now - _tgtScaleAt >= TGT_SCALE_MS || now < _tgtScaleAt) {
            _tgtScaleAt = now;
            var f = window.lmUiScale, k = typeof f === 'function' ? Number(f()) : 1;
            _tgtScale = Number.isFinite(k) && k > 0 ? Math.min(2, Math.max(0.5, k)) : 1;
            /* #257 TT-R25: Settings' HUD text size (a11yHudTextScale, accessibility.js: its list names this canvas) for the
             * label's text only; the arrow and the reticle keep the HUD scale alone */
            var A = window.LMAccessibility, ms = S();
            var t = A && A._core && typeof A._core.cleanScale === 'function' ? Number(A._core.cleanScale(ms.a11yHudTextScale)) : 1;
            _tgtText = Number.isFinite(t) && t > 0 ? t : 1;
        }
        return _tgtScale;
    }
    var _tgtText = 1, _tgtFontT = 1;
    /** the label font at the scale: FONT_TARGET (FONT_NORMAL on a small screen) times k and the HUD text size
     * @param {boolean} small @param {number} k */
    function targetFont(small: boolean, k: number): string {
        if (k !== _tgtFontK || small !== _tgtFontSmall || _tgtText !== _tgtFontT || !_tgtFont) {
            _tgtFontK = k; _tgtFontSmall = small; _tgtFontT = _tgtText;
            _tgtFont = (small ? '600 ' : '700 ') + Math.round((small ? 12 : 13) * k * _tgtText * 10) / 10 + 'px Ubuntu, Arial, sans-serif';
        }
        return _tgtFont;
    }
    /* #257 TT-R01: the cue of the last frame (TGT_NONE, TGT_EDGE: the edge arrow, TGT_VIEW: the reticle on the reported
     * point) and the teammate it was for. Off the screen is the arrow; back on it, the reticle only once the point is
     * TGT_IN px inside, so a point on the screen's edge does not switch between the two from frame to frame. */
    var TGT_NONE = 0, TGT_EDGE = 1, TGT_VIEW = 2, TGT_IN = 24;
    var _tgtMode = TGT_NONE, _tgtModeId: unknown = 0;
    /** the selected teammate's cue this frame: TGT_EDGE or TGT_VIEW with its screen point in _tgt, else TGT_NONE
     * @param {HhRender} render @param {LmConnection} LM */
    function targetArrow(render: HhRender, LM: LmConnection): number {
        var app = window.application;
        /* the cheap gates first: nothing more runs while no target is live */
        if (!app || !app.targetID || !app.targeting || typeof app._lmTargetArrowPt !== 'function' || !app._lmTargetArrowPt(_tgt)) return (_tgtMode = TGT_NONE);
        /* #257 TT-R03: no nick match here. The teammate was selected by his relay id, and the relay never lists our own
         * id (app-ppv7.js); no verified link ties a relay id to one of our Multibox units, and a nick is no identity (a
         * different teammate may use our nick). So the selected teammate always keeps his arrow; when it shares a ray
         * with a P<n> marker it is drawn clear of it (targetInset). */
        if (typeof lmWorldToScreen !== 'function') return (_tgtMode = TGT_NONE);
        lmWorldToScreen(LM, _tgt);
        var W = render.canvasWidth || window.innerWidth, H = render.canvasHeight || window.innerHeight;
        var x = _tgt.x, y = _tgt.y;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return (_tgtMode = TGT_NONE);
        if (_tgtModeId !== app.targetID) { _tgtModeId = app.targetID; _tgtMode = TGT_NONE; }
        if (!(x >= 0 && x <= W && y >= 0 && y <= H)) return (_tgtMode = TGT_EDGE);
        /* #257 TT-R01: on the screen. The reticle, except while the arrow showed and the point is not yet TGT_IN inside */
        if (_tgtMode === TGT_EDGE && !(x >= TGT_IN && x <= W - TGT_IN && y >= TGT_IN && y <= H - TGT_IN)) return TGT_EDGE;
        return (_tgtMode = TGT_VIEW);
    }
    /** the label: the nick cut to TGT_LABEL_MAX characters (whole code points: no broken emoji)
     * @param {unknown} nick */
    function targetLabel(nick: unknown): string {
        var n = typeof nick === 'string' ? nick : '';
        if (n !== _tgtNickSrc) {
            _tgtNickSrc = n;
            var cps = Array.from(n.trim());
            _tgtLabel = cps.length > TGT_LABEL_MAX ? cps.slice(0, TGT_LABEL_MAX - 1).join('') + '…' : cps.join('');
            _tgtLabelFont = '';
        }
        return _tgtLabel;
    }
    /* #257 TT-R08: the edge points of the other arrows drawn this frame (teammates, our players, threats; drawEdges
     * clears them), so the Team Target arrow keeps clear of one on its ray. Fixed storage, nothing allocated per
     * frame; past EDGE_SEEN arrows every ray counts as shared. */
    var EDGE_SEEN = 32, _seenX = new Float64Array(EDGE_SEEN), _seenY = new Float64Array(EDGE_SEEN), _seenN = 0;
    /** @param {number} x @param {number} y */
    function seenEdge(x: number, y: number) {
        if (_seenN < EDGE_SEEN) { _seenX[_seenN] = x; _seenY[_seenN] = y; }
        _seenN++;
    }
    var TGT_GAP = 4;
    /** #257 TT-R08: the Team Target arrow's inset from the screen edge (edgePoint's margin) at the HUD scale. Its tip
     * (ts, the arrow's scaled size, and its 2.5k halo) stays TGT_GAP inside the inner end of the other arrows: their
     * centre is margin in, their back 0.7 of their size behind it (a threat's 1.25 times larger) with a 0.75 px
     * outline. A fixed step did not do that: at HUD scale 2 both tips met (W - 14 on a desktop, W - 9 on a small
     * screen). When another arrow's edge point is close to where this ray crosses their line, the arrow moves in past
     * that arrow's label too (its centre size + 16 further in, at most labelHalf wide: a 12-character nick).
     * @param {number} cx @param {number} cy @param {number} W @param {number} H @param {number} size @param {number} margin
     * @param {number} ts @param {number} k @param {boolean} small */
    function targetInset(cx: number, cy: number, W: number, H: number, size: number, margin: number, ts: number, k: number, small: boolean): number {
        var tip = ts + 2.5 * k;
        var inset = margin + size * 1.25 * 0.7 + 0.75 + TGT_GAP + tip;
        if (_seenN === 0) return inset;
        var labelHalf = (small ? 10 : 12) * 3.75;
        var shared = _seenN > EDGE_SEEN;
        if (!shared) {
            edgePoint(cx, cy, _tgt.x, _tgt.y, W, H, margin, _edge);
            /* close: within the two symbols' and a label's reach of each other (the rays meet further in) */
            var near = 2 * (0.8 * ts + 2.5 * k + labelHalf);
            for (var i = 0; i < _seenN && !shared; i++) {
                var dx = /** @type {number} */ ((_seenX[i]) as number) - _edge.x, dy = /** @type {number} */ ((_seenY[i]) as number) - _edge.y;
                if (dx * dx + dy * dy < near * near) shared = true;
            }
        }
        return shared ? Math.max(inset, margin + size + 16 + labelHalf + TGT_GAP + tip) : inset;
    }
    /* #257 TT-R33: the phone's touch controls (LMmobile's menuAvoid: each control's drawn box; the HUD boxes beside them,
     * marked soft, are not avoided). The arrow and its label lay under the 4x / 16x buttons at the right edge of a
     * landscape phone. Read at most every TGT_AVOID_MS while the arrow shows (a rotation, a control turned on or off),
     * never per frame; none without the phone controls. */
    var TGT_AVOID_MS = 1000, _tgtAvoid: LmMenuFitRect[] = [], _tgtAvoidAt = -Infinity;
    /** @param {number} now */
    function targetAvoid(now: number): LmMenuFitRect[] {
        if (now - _tgtAvoidAt < TGT_AVOID_MS && now >= _tgtAvoidAt) return _tgtAvoid;
        _tgtAvoidAt = now;
        _tgtAvoid.length = 0;
        var host = window._lmMobileHost;
        if (host && typeof host.menuAvoid === 'function') {
            var all = host.menuAvoid();
            for (var i = 0; i < all.length; i++) if (!all[i]!.soft) _tgtAvoid.push(all[i]!);
        }
        return _tgtAvoid;
    }
    /** #257 TT-R33: the arrow's point moved in along its ray (the direction kept) until a box (ex, ey half its size) at
     * (ox, oy) from it is just outside every control's box: the ray's entry into that box grown by the half sizes. No
     * move for a box the screen centre's own box is in. True when it moved.
     * @param {number} cx @param {number} cy @param {{ x: number, y: number }} out @param {LmMenuFitRect[]} rects
     * @param {number} ox @param {number} oy @param {number} ex @param {number} ey */
    function targetClear(cx: number, cy: number, out: { x: number, y: number }, rects: LmMenuFitRect[], ox: number, oy: number, ex: number, ey: number): boolean {
        var moved = false, bx = cx + ox, by = cy + oy;
        for (var i = 0; i < rects.length; i++) {
            var q = rects[i]!, l = q.left - ex, t = q.top - ey, r = q.right + ex, b = q.bottom + ey;
            var px = out.x + ox, py = out.y + oy;
            if (!(px > l && px < r && py > t && py < b) || (bx > l && bx < r && by > t && by < b)) continue;
            var dx = out.x - cx, dy = out.y - cy, len = Math.sqrt(dx * dx + dy * dy);
            /* the ray's entry into the box: the later of the two sides it crosses first, a px before it */
            var tx = dx > 0 ? (l - bx) / dx : dx < 0 ? (r - bx) / dx : -Infinity;
            var ty = dy > 0 ? (t - by) / dy : dy < 0 ? (b - by) / dy : -Infinity;
            var te = Math.max(tx, ty) - 1 / (len || 1);
            if (!(te > 0 && te < 1)) continue;
            out.x = cx + dx * te; out.y = cy + dy * te; moved = true;
        }
        return moved;
    }
    var _tgtFontH = 0;
    /** @param {CanvasRenderingContext2D} ctx @param {number} cx @param {number} cy @param {number} W @param {number} H
     *  @param {number} size @param {number} margin @param {string} color @param {string} font @param {number} k the HUD scale (size is scaled already)
     *  @param {LmMenuFitRect[]} avoid the touch controls' boxes (targetAvoid) */
    function drawTargetEdge(ctx: CanvasRenderingContext2D, cx: number, cy: number, W: number, H: number, size: number, margin: number, color: string, font: string, k: number, avoid: LmMenuFitRect[]) {
        edgePoint(cx, cy, _tgt.x, _tgt.y, W, H, margin, _edge);
        var a = _edge.a, r = size * 0.5;
        var app = window.application, label = targetLabel(app ? app.targetNick : '');
        /* the distance line: the same string while the distance is unchanged (application._lmTargetDistLabel) */
        var dist = app && typeof app._lmTargetDistLabel === 'function' ? app._lmTargetDistLabel() : '';
        /* the widths once per text and font (measureText makes an object), the label kept on the screen */
        var lineH = 0, maxW = 1, half = 0;
        if (label || dist) {
            ctx.font = font;
            if (_tgtLabelFont !== font) { _tgtLabelFont = font; _tgtLabelW = label ? ctx.measureText(label).width : 0; var fm = /([\d.]+)px/.exec(font); _tgtFontH = fm ? +fm[1]! : 13; }
            if (dist !== _tgtDist || _tgtDistFont !== font) { _tgtDist = dist; _tgtDistFont = font; _tgtDistW = dist ? ctx.measureText(dist).width : 0; }
            /* the nick over the distance: a line apart, the pair centred where the nick alone was */
            lineH = (label && dist) ? 14 * k : 0;
            /* #257 TT-R08: no line wider than the screen less a pad each side (a long distance line at HUD scale 2 on a
             * narrow phone): fillText's maxWidth narrows that line, so the pair always fits and stays centred on it */
            maxW = Math.max(1, W - 8 * k);
            /* inward past the reticle, by half its width more along the direction: never over the arrow at a side edge */
            half = Math.min(Math.max(_tgtLabelW, _tgtDistW), maxW) / 2 + 4 * k;
        }
        var lox = -Math.cos(a) * (size + r * 2.2 + 8 * k + half), loy = -Math.sin(a) * (size + r * 2.2 + 12 * k + lineH / 2);
        /* #257 TT-R33: the arrow (its reach: the chevron's tip, the reticle's back at 1.05 size, the halo, a gap) and its
         * label off the touch controls, both moved in along the ray; bounded passes (each one only moves inward) */
        if (avoid.length) {
            var reach = 1.05 * size + 2.5 * k + TGT_GAP;
            for (var pass = 0; pass <= 2 * avoid.length; pass++) {
                var m1 = targetClear(cx, cy, _edge, avoid, 0, 0, reach, reach);
                var m2 = half > 0 && targetClear(cx, cy, _edge, avoid, lox, loy, half, lineH / 2 + _tgtFontH / 2 + 2);
                if (!m1 && !m2) break;
            }
        }
        var x = _edge.x, y = _edge.y;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        ctx.globalAlpha = 0.95;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        /* the reticle (a ring with a dot) behind an open chevron whose tip points at the teammate */
        ctx.beginPath();
        ctx.arc(-r * 1.1, 0, r, 0, Math.PI * 2);
        ctx.moveTo(size * 0.1, -size * 0.8);
        ctx.lineTo(size, 0);
        ctx.lineTo(size * 0.1, size * 0.8);
        ctx.lineWidth = 5 * k;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.stroke();
        ctx.lineWidth = 2.25 * k;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-r * 1.1, 0, r * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.restore();
        if (!label && !dist) return;
        var lx = x + lox, ly = y + loy;
        var edgeY = 10 * k + lineH / 2;
        if (2 * half >= W) lx = W / 2; else if (lx < half) lx = half; else if (lx > W - half) lx = W - half;
        if (ly < edgeY) ly = edgeY; else if (ly > H - edgeY) ly = H - edgeY;
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 3 * k;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.fillStyle = color;
        if (label) {
            ctx.strokeText(label, lx, ly - lineH / 2, maxW);
            ctx.fillText(label, lx, ly - lineH / 2, maxW);
        }
        if (dist) {
            ctx.strokeText(dist, lx, ly + lineH / 2, maxW);
            ctx.fillText(dist, lx, ly + lineH / 2, maxW);
        }
    }
    /* #257 TT-R01: the selected teammate on the screen. His reported point (the same fresh, verified position as the
     * arrow: application._lmTargetArrowPt) gets a small reticle, a dashed ring with four ticks in the HUD colour, on the
     * edge canvas above the cells. It marks that reported place, not one of the cells: no verified link ties his relay
     * id to a cell, so no cell is marked by his nick, a place nearby or a mass. No label (his cells carry his nick).
     * Nothing allocated: the dash pattern is kept.
     * @param {CanvasRenderingContext2D} ctx @param {number} size the HUD-scaled arrow size @param {string} color @param {number} k */
    var _tgtDash = [0, 0], _tgtNoDash: number[] = [];
    function drawTargetView(ctx: CanvasRenderingContext2D, size: number, color: string, k: number) {
        var x = _tgt.x, y = _tgt.y, r = size * 0.9, t0 = r + 2 * k, t1 = r + 7 * k;
        _tgtDash[0] = 5 * k; _tgtDash[1] = 4 * k;
        ctx.globalAlpha = 0.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x + t0, y); ctx.lineTo(x + t1, y);
        ctx.moveTo(x - t0, y); ctx.lineTo(x - t1, y);
        ctx.moveTo(x, y + t0); ctx.lineTo(x, y + t1);
        ctx.moveTo(x, y - t0); ctx.lineTo(x, y - t1);
        ctx.lineWidth = 4.5 * k;
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.stroke();
        ctx.lineWidth = 2 * k;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.setLineDash(_tgtDash);
        ctx.lineWidth = 4 * k;
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.stroke();
        ctx.lineWidth = 1.75 * k;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.setLineDash(_tgtNoDash);
    }
    /** the HUD colour as shown (the team list's bar colour, app-hud.js), white without one */
    var _tgtColSrc: unknown = null, _tgtCol = '#ffffff';
    function targetColor(): string {
        var th = typeof lmThemeEffective === 'function' ? lmThemeEffective() : null;
        var c: unknown = th ? th.hudMainColor : '';
        if (c !== _tgtColSrc) {
            _tgtColSrc = c;
            _tgtCol = typeof c === 'string' && typeof LM_THEME_COLOR !== 'undefined' && LM_THEME_COLOR.test(c) ? c : '#ffffff';
        }
        return _tgtCol;
    }

    /** @param {HhRender} render @param {LmConnection} LM @param {number} now @param {Partial<LmSettingsValues>} s
     *  @param {HhOffscreen | null} own ownOffscreen's @param {number} tgt targetArrow's (TGT_NONE, TGT_EDGE or TGT_VIEW) */
    function drawEdges(render: HhRender, LM: LmConnection, now: number, s: Partial<LmSettingsValues>, own: HhOffscreen | null, tgt: number) {
        var cv = ensureEdgeCanvas(render);
        if (!cv || !edgeCtx) return;
        var W = render.canvasWidth || window.innerWidth, H = render.canvasHeight || window.innerHeight;
        var dpr = render.dpr || window.devicePixelRatio || 1;
        var pw = Math.round(W * dpr), ph = Math.round(H * dpr);
        if (cv.width !== pw || cv.height !== ph) {
            cv.width = pw; cv.height = ph;
            cv.style.width = W + 'px'; cv.style.height = H + 'px';
        }
        var ctx = /** @type {CanvasRenderingContext2D} */ ((edgeCtx) as CanvasRenderingContext2D); /* made with cv */
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, pw, ph);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (!edgeShown) { cv.style.display = 'block'; edgeShown = true; }
        var camX = render.camX, camY = render.camY, scale = render.scale || 1;
        if (!Number.isFinite(camX) || !Number.isFinite(camY)) return;
        var cx = W / 2, cy = H / 2, small = H < 500, size = small ? 9 : 12, margin = small ? 18 : 26;
        var i, sx, sy;
        _seenN = 0;
        ctx.font = small ? FONT_SMALL : FONT_NORMAL;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        if (s.hudEdgeTeammates) {
            var app = window.application, tp = app && app.teamPlayers;
            var mb = LM.multiBoxPlayerExists ? gatherOwnPlayers(LM) > 0 : false;
            if (tp && tp.length) {
                for (i = 0; i < tp.length; i++) {
                    var tm = tp[i];
                    if (!tm || !tm.alive || !Number.isFinite(tm.x) || !Number.isFinite(tm.y)) continue;
                    /* #257 TT-R15: the minimap's and Team Target's rule: no arrow to a place never observed (the constructor's
                     * 0,0) or whose frame is not verified (AgarTool / Agarbot.ovh _lmNoDot: perhaps mirrored) */
                    if (tm.positionInitialized === false || tm._lmNoDot) continue;
                    /* one of our own players: its P<n> arrow stands for it */
                    if (mb && isOwnPlayerNick(tm.nick)) continue;
                    /* the selected teammate: its Team Target arrow stands for it (#257) */
                    if (tgt && app && tm.id === app.targetID) continue;
                    /* teammates are sent in the minimap's frame: same offsets as the minimap uses */
                    var raw = LM.isLegendWorld && (tm._elRawCoords || tm.x < 0 || tm.y < 0);
                    var off = raw ? 0 : (+LM.mapOffsetX || 0), offY = raw ? 0 : (+LM.mapOffsetY || 0);
                    sx = cx + (tm.x - off - camX) * scale;
                    sy = cy + (tm.y - offY - camY) * scale;
                    if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) continue;
                    edgePoint(cx, cy, sx, sy, W, H, margin, _edge);
                    var col = (typeof tm.color === 'string' && tm.color.charAt(0) === '#') ? tm.color : '#4dd2ff';
                    drawArrow(ctx, _edge.x, _edge.y, _edge.a, size, col, 0.9);
                    seenEdge(_edge.x, _edge.y);
                    var nk = nickOf(tm);
                    if (nk) {
                        var lx = _edge.x - Math.cos(_edge.a) * (size + 14), ly = _edge.y - Math.sin(_edge.a) * (size + 10);
                        ctx.globalAlpha = 0.85;
                        ctx.lineWidth = 3;
                        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
                        ctx.strokeText(nk, lx, ly);
                        ctx.fillStyle = '#ffffff';
                        ctx.fillText(nk, lx, ly);
                    }
                }
            }
        }
        if (own) drawOwnEdges(ctx, own, cx, cy, W, H, size, margin);

        if (s.hudEdgeThreats) {
            var playing = refMass > 0;
            if (!playing) {
                for (i = 0; i < THREAT_SLOTS; i++) threats[i].id = -1;
            } else {
                threatOwner(LM);
                if (now - _threatScanAt >= 150) { _threatScanAt = now; scanThreats(LM, now); }
                for (i = 0; i < THREAT_SLOTS; i++) {
                    var t = threats[i];
                    if (t.id === -1) continue;
                    var age = now - t.seen;
                    if (age > THREAT_FADE) { t.id = -1; continue; }
                    sx = cx + (t.x - camX) * scale;
                    sy = cy + (t.y - camY) * scale;
                    if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) continue;
                    edgePoint(cx, cy, sx, sy, W, H, margin, _edge);
                    /* solid while still received, then fades out */
                    var al = age < 300 ? 0.9 : 0.9 * (1 - (age - 300) / (THREAT_FADE - 300));
                    if (al <= 0.02) continue;
                    drawArrow(ctx, _edge.x, _edge.y, _edge.a, size * 1.25, '#ff3b3b', al);
                    seenEdge(_edge.x, _edge.y);
                    var rt = ratioText(t.mass / refMass);
                    if (rt && rt !== '=') {
                        ctx.globalAlpha = al;
                        ctx.lineWidth = 3;
                        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
                        var rx = _edge.x - Math.cos(_edge.a) * (size + 16), ry = _edge.y - Math.sin(_edge.a) * (size + 12);
                        ctx.strokeText(rt, rx, ry);
                        ctx.fillStyle = '#ffb0b0';
                        ctx.fillText(rt, rx, ry);
                    }
                }
            }
        } else {
            for (i = 0; i < THREAT_SLOTS; i++) threats[i].id = -1;
        }
        /* the Team Target arrow last (above the others), its tip inside their line at every HUD scale and past the
         * label of one on its ray (targetInset, #257 TT-R08); its size, strokes and label at the HUD scale. On the
         * screen the reticle instead (#257 TT-R01): one cue, never both */
        if (tgt === TGT_EDGE) {
            var tk = targetScale(now), ts = (size + 3) * tk;
            drawTargetEdge(ctx, cx, cy, W, H, ts, targetInset(cx, cy, W, H, size, margin, ts, tk, small), targetColor(), targetFont(small, tk), tk, targetAvoid(now));
        } else if (tgt === TGT_VIEW) {
            var vk = targetScale(now);
            drawTargetView(ctx, (size + 3) * vk, targetColor(), vk);
        }
        ctx.globalAlpha = 1;
    }

    /* ───────────────────────── frame ───────────────────────── */

    /** @param {Partial<LmSettingsValues>} s */
    function anyOn(s: Partial<LmSettingsValues>) {
        return !!(s.hudMoveDir || s.hudMergeSound || s.hudRelativeMass || s.hudEdgeTeammates || s.hudEdgeThreats);
    }

    /* true when frame() will draw on the world context this frame (ogario.v4.js then uses the
     * overlay canvas above the WebGL cells, like for the cursor lines) */
    /** @param {LmConnection | null | undefined} LM */
    function worldActive(LM: LmConnection | null | undefined) {
        var s = S();
        return !!(s.hudMoveDir && LM &&
            (LM.play || (LM.playerCellsMulti && LM.playerCellsMulti.length)));
    }

    var _wasOn = false;
    /** @param {HhRender | null | undefined} render @param {CanvasRenderingContext2D | null | undefined} ctx @param {LmConnection | null | undefined} LM */
    function frame(render: HhRender | null | undefined, ctx: CanvasRenderingContext2D | null | undefined, LM: LmConnection | null | undefined) {
        if (_precisionOn) precisionCheck();
        var s = S();
        if (!anyOn(s)) {
            if (_wasOn) {
                _wasOn = false;
                refMass = 0; refOwner = 0;
                hideEdges();
                for (var i = 0; i < MAX_OWNERS; i++) { owners[i].dir.has = false; owners[i].prevCount = 0; owners[i].seq = -1; owners[i].beep = false; owners[i].cells.length = 0; }
            }
            /* the multibox off-screen arrows have their own switch (Settings > Multibox) */
            var off0 = render && LM ? ownOffscreen(render, LM, s) : null;
            /* and the Team Target arrow (#257) its own: Show targeting and targeting on */
            var tg0 = render && LM ? targetArrow(render, LM) : TGT_NONE;
            if (off0 || tg0) drawEdges(/** @type {HhRender} off0 or tg0: set */ ((render) as HhRender), /** @type {LmConnection} off0 or tg0: set */ ((LM) as LmConnection), performance.now(), s, off0, tg0);
            else hideEdges();
            return;
        }
        _wasOn = true;
        if (!LM || !render) return;
        var now = performance.now();
        gatherOwners(LM);
        if (ctx && s.hudMoveDir) drawMoveDir(ctx, render, now);
        if (s.hudMergeSound) mergeFrame(LM, now);
        /* sound off: the splits armed meanwhile are not new when it is turned on again */
        else for (var _so = 0; _so < MAX_OWNERS; _so++) { owners[_so].seq = -1; owners[_so].beep = false; }
        var off = ownOffscreen(render, LM, s), tg = targetArrow(render, LM);
        if (s.hudEdgeTeammates || s.hudEdgeThreats || off || tg) drawEdges(render, LM, now, s, off, tg);
        else hideEdges();
    }

    /* ───────────────────────── 5. zoom hotkeys ───────────────────────── */

    /* Precision zoom: while the key is held the camera zooms in 2.5 times (at most to the zoom limit 40), as a
     * transient multiplier the camera applies (LM._lmZoomMul, drawRender.getZoom; #266 FX-UI-32). The player's
     * zoom (LM.zoomValue) is never changed by it: the wheel, Reset zoom or a Director bookmark while held keep
     * their value on release. It multiplied the zoom and divided it back on release ("P1 fix #64": a wheel zoom
     * kept), and a Reset zoom while held came back divided (0.4).
     * Held for one connection and unit: a reconnect, server switch or unit switch releases it. */
    var _precisionOn = false;
    var _precisionSock = /** @type {WebSocket | null} */ ((null) as WebSocket | null), _precisionUnit = 0;
    /** @param {number} z */
    function clampZoom(z: number) { return Math.min(40, Math.max(0.01, z > 0 && Number.isFinite(z) ? z : 1)); }
    /** @param {unknown} down */
    function precisionZoom(down: unknown) {
        var LM = window.legendmod;
        if (!LM) return;
        if (down) {
            if (_precisionOn || !(LM.zoomValue > 0)) return;
            var z = clampZoom(LM.zoomValue);
            _precisionOn = true;
            LM._lmZoomMul = Math.min(z * 2.5, 40) / z;
            _precisionSock = LM.socket || null;
            _precisionUnit = /** @type {number} */ ((window.multiboxPlayerEnabled) as number) | 0;
        } else if (_precisionOn) {
            _precisionOn = false;
            LM._lmZoomMul = 1;
            _precisionSock = null;
        }
    }
    /* every frame while held */
    function precisionCheck() {
        var LM = window.legendmod;
        if (!LM || (LM.socket || null) !== _precisionSock || (/** @type {number} */ ((window.multiboxPlayerEnabled) as number) | 0) !== _precisionUnit) {
            if (LM) precisionZoom(false);
            else { _precisionOn = false; _precisionSock = null; }
        }
    }

    /* ───────────────────────── 6. Top-1 / PB HUD aura & PiP popout ───────────────────────── */

    type PipDoc = Document & { pictureInPictureEnabled?: boolean, pictureInPictureElement?: Element | null, exitPictureInPicture?: () => Promise<void> };
    type PipCanvas = HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream };
    type PipVideo = HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> };

    /** @param {string} ev @param {number} [pos] */
    function auraAction(ev: string, pos?: number): { top1: boolean | null, pbPulse: boolean } {
        if (ev === 'leaderboard') return { top1: pos === 1, pbPulse: false };
        if (ev === 'personalBest') return { top1: null, pbPulse: true };
        if (ev === 'death' || ev === 'disconnect') return { top1: false, pbPulse: false };
        return { top1: null, pbPulse: false };
    }
    /** @param {unknown} doc @param {unknown} canvas */
    function pipSupported(doc: unknown, canvas: unknown): boolean {
        var d = /** @type {PipDoc | null} */ ((doc) as PipDoc | null);
        var c = /** @type {PipCanvas | null} */ ((canvas) as PipCanvas | null);
        var hasVideoReq = typeof HTMLVideoElement !== 'function' || typeof (HTMLVideoElement.prototype as PipVideo).requestPictureInPicture === 'function';
        return !!(d && d.pictureInPictureEnabled && c && typeof c.captureStream === 'function' && hasVideoReq);
    }

    var _pbTimer = 0;
    var _pbGen = 0;
    var _pipState: { video: PipVideo | null, stream: MediaStream, released?: boolean } | null = null;
    var _fxBound = false;

    /* The canvas the game is shown on: PixiJS's own canvas (drawRender.pixiCanvas) while it is on the
     * page and shown, else #canvas (the Canvas2D page). PiP streamed #canvas only: with PixiJS (the
     * default renderer) that canvas is not drawn, its stream had no frame, play() never settled and
     * the button did nothing (owner report 2026-12-12). */
    function pipCanvas(): PipCanvas | null {
        if (typeof document === 'undefined') return null;
        var dr = window.drawRender, px = dr ? dr.pixiCanvas : null;
        if (px && px.isConnected && px.style.display !== 'none' && px.getClientRects().length) return /** @type {PipCanvas} */ ((px) as PipCanvas);
        return /** @type {PipCanvas | null} */ ((document.getElementById('canvas')) as PipCanvas | null);
    }
    function syncPipBtn(active: boolean) {
        if (typeof document === 'undefined') return;
        var btn = document.getElementById('lm-pip-btn');
        if (!btn) return;
        btn.classList.toggle('lm-pip-on', active);
        if (typeof btn.setAttribute === 'function') btn.setAttribute('aria-pressed', String(active));
    }
    function releasePipState(cur: { video: PipVideo | null, stream: MediaStream, released?: boolean } | null) {
        if (!cur || cur.released) return;
        cur.released = true;
        if (cur.video) {
            try { cur.video.pause(); } catch (e) { }
            try { cur.video.srcObject = null; } catch (e) { }
        }
        cur.stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (e) { } });
    }
    function stopPipStream() {
        var cur = _pipState;
        _pipState = null;
        releasePipState(cur);
        syncPipBtn(false);
    }
    function stopPipIf(video: PipVideo) {
        if (_pipState && _pipState.video === video) stopPipStream();
    }
    function togglePiP() {
        if (typeof document === 'undefined') return;
        var doc = /** @type {PipDoc} */ ((document) as PipDoc);
        if (doc.pictureInPictureElement && typeof doc.exitPictureInPicture === 'function') {
            /* the exit settles for the stream it closed: a newer PiP opened meanwhile keeps its own
             * stream and button state (#146 B65), and a rejected exit keeps the active PiP alive
             * while it still owns document.pictureInPictureElement (#146 RA-15-04) */
            var exiting = _pipState;
            var onExitOk = function () { if (_pipState === exiting) stopPipStream(); };
            var onExitFail = function () {
                if (_pipState !== exiting) return;
                if (!doc.pictureInPictureElement || !exiting || doc.pictureInPictureElement !== exiting.video) {
                    stopPipStream();
                } else {
                    syncPipBtn(true);
                }
            };
            try {
                Promise.resolve(doc.exitPictureInPicture()).then(onExitOk, onExitFail);
            } catch (eExit) {
                onExitFail();
            }
            return;
        }
        var cv = pipCanvas();
        if (!pipSupported(doc, cv) || !cv || typeof cv.captureStream !== 'function') {
            var ui = window.LM && window.LM.ui;
            if (ui && typeof ui.toast === 'function') ui.toast('warning', typeof window.lmT === 'function' ? window.lmT('modules.hudhelpers.pipNoSup') : 'PiP unsupported');
            return;
        }
        stopPipStream();
        var stream: MediaStream;
        try { stream = cv.captureStream(30); } catch (e) { return; }
        var state: { video: PipVideo | null, stream: MediaStream, released?: boolean } = { video: null, stream: stream };
        _pipState = state;
        var fail = function () {
            if (_pipState === state) stopPipStream();
            else releasePipState(state);
        };
        try {
            var video = /** @type {PipVideo} */ ((document.createElement('video')) as PipVideo);
            state.video = video;
            video.muted = true;
            video.playsInline = true;
            video.srcObject = stream;
            if (typeof video.requestPictureInPicture !== 'function') { fail(); return; }
            video.addEventListener('leavepictureinpicture', function () { stopPipIf(video); }, { once: true });
            var entered = false;
            Promise.resolve(video.play()).then(function () {
                if (_pipState !== state) return undefined;
                if (typeof video.requestPictureInPicture !== 'function') { fail(); return undefined; }
                entered = true;
                return video.requestPictureInPicture();
            }).then(function () {
                if (_pipState === state && entered) syncPipBtn(true);
                else releasePipState(state);
            }, fail);
        } catch (eSetup) {
            fail();
        }
    }
    function mountPipBtn() {
        if (typeof document === 'undefined') return;
        var mm = document.getElementById('minimap-hud');
        var cv = pipCanvas();
        if (!mm || !pipSupported(document, cv) || document.getElementById('lm-pip-btn')) return;
        var b = document.createElement('button');
        b.type = 'button';
        b.id = 'lm-pip-btn';
        /* a direct toggle of the minimap toolbar (#199): its Font Awesome look and size, on the sector
         * label's line just left of the label; the shortcut bar moves left of it (lm-mm-pip) */
        b.setAttribute('aria-pressed', 'false');
        var ic = document.createElement('i');
        ic.className = 'fa fa-television';
        ic.setAttribute('aria-hidden', 'true');
        b.appendChild(ic);
        b.title = typeof window.lmT === 'function' ? window.lmT('modules.hudhelpers.pipToggle') : 'modules.hudhelpers.pipToggle';
        b.setAttribute('aria-label', b.title);
        var stopOnly = function (e: Event) { e.stopPropagation(); };
        b.addEventListener('mousedown', stopOnly);
        b.addEventListener('pointerdown', stopOnly);
        b.addEventListener('touchstart', stopOnly, { passive: true });
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); togglePiP(); });
        mm.appendChild(b);
        mm.classList.add('lm-mm-pip');
        /* the bar moved left by one button: placed again (#199 MM-R02) */
        var ui = window.LM && window.LM.ui;
        if (ui && typeof ui.fitToolbarSoon === 'function') ui.fitToolbarSoon();
    }
    function applyAura(act: { top1: boolean | null, pbPulse: boolean }) {
        if (typeof document === 'undefined') return;
        var lb = document.getElementById('leaderboard-hud');
        if (lb && act.top1 !== null) lb.classList.toggle('lm-top1-aura', act.top1);
        if (act.pbPulse) {
            var stats = document.getElementById('stats-hud');
            if (lb) lb.classList.add('lm-pb-aura');
            if (stats) stats.classList.add('lm-pb-aura');
            if (_pbTimer) clearTimeout(_pbTimer);
            var pbGen = ++_pbGen;
            var scheduled = window.setTimeout(function () {
                if (_pbTimer !== scheduled || pbGen !== _pbGen) return;
                _pbTimer = 0;
                var l2 = document.getElementById('leaderboard-hud');
                var s2 = document.getElementById('stats-hud');
                if (l2) l2.classList.remove('lm-pb-aura');
                if (s2) s2.classList.remove('lm-pb-aura');
            }, 2600);
            _pbTimer = scheduled;
        }
    }
    function bindHudEvents() {
        var ev = window.LMEvents;
        if (_fxBound || !ev || typeof ev.on !== 'function') return false;
        _fxBound = true;
        ev.on('leaderboard', function (d: { position?: number } | null | undefined) {
            applyAura(auraAction('leaderboard', d && typeof d.position === 'number' ? d.position : 0));
        });
        ev.on('personalBest', function () { applyAura(auraAction('personalBest')); });
        ev.on('death', function () { applyAura(auraAction('death')); });
        ev.on('disconnect', function () { applyAura(auraAction('disconnect')); });
        ev.on('connectionReady', mountPipBtn);
        return true;
    }
    function initHudEffects() {
        if (typeof document === 'undefined') return;
        if (!document.getElementById('lm-hh-fx-style') && document.head) {
            var st = document.createElement('style');
            st.id = 'lm-hh-fx-style';
            st.textContent =
                '#leaderboard-hud.lm-top1-aura{box-shadow:0 0 18px rgba(255,215,0,.5),inset 0 0 8px rgba(255,215,0,.18);border:1px solid rgba(255,215,0,.75);}' +
                '#leaderboard-hud.lm-pb-aura,#stats-hud.lm-pb-aura{box-shadow:0 0 22px rgba(1,217,204,.75);border:1px solid rgba(1,217,204,.9);transition:box-shadow .25s ease;}' +
                /* #199: on the sector label's line, just left of the label (the toolbar's variables of
                 * #minimap-hud: --lm-mm-band, --lm-mm-lbl from app-minimap.js, --lm-tb from ogario.v3.css);
                 * it sat over the label in the top right corner before */
                // i18n-ok: CSS
                '#lm-pip-btn{position:absolute;top:calc(var(--lm-mm-band,22px) - var(--lm-tb,22px) + min(5px, var(--lm-tb,22px) * .2));right:var(--lm-mm-lbl,calc(var(--lm-mm-band,22px) * 2 + 4px));' +
                // i18n-ok: CSS
                'z-index:3;pointer-events:auto;width:var(--lm-tb-w,26px);height:var(--lm-tb,22px);padding:0;border:0;border-radius:var(--lm-radius-s,4px);' +
                // i18n-ok: CSS
                'display:inline-flex;align-items:center;justify-content:center;background:transparent;color:inherit;font-size:calc(var(--lm-tb,22px) * .6);line-height:1;cursor:pointer;opacity:.7;touch-action:manipulation;transition:opacity .12s,background-color .12s;}' +
                '#minimap-hud.lm-mm-circle>#lm-pip-btn{background:var(--lm-hud-bg,rgba(0,0,0,.4));}' +
                '#lm-pip-btn:hover,#lm-pip-btn:focus-visible,#lm-pip-btn.lm-pip-on{opacity:1;outline:none;}' +
                '#lm-pip-btn:hover{background-color:rgba(255,255,255,.12);}' +
                '#lm-pip-btn.lm-pip-on{box-shadow:inset 0 -2px 0 var(--lm-hud-mc,#01d9cc);}' +
                '#lm-pip-btn>i{pointer-events:none;}';
            document.head.appendChild(st);
        }
        mountPipBtn();
        if (!bindHudEvents()) {
            var retry = function () { mountPipBtn(); bindHudEvents(); };
            document.addEventListener('DOMContentLoaded', retry, { once: true });
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('load', retry, { once: true });
        }
    }
    initHudEffects();

    window.LMHudHelpers = {
        frame: frame,
        worldActive: worldActive,
        massText: massText,
        /* mass as text in a Mass format mode (the HUD texts of ogario.v4.js shortMassFormat) */
        formatMass: formatMass,
        /* the unit the relative mass and the threat arrows compare with (0 = main player) */
        refUnit: function () { return refOwner; },
        precisionZoom: precisionZoom,
        togglePiP: togglePiP,
        /* pure parts, for the tests */
        _pure: {
            updateDirection: updateDirection,
            trackMerge: trackMerge,
            ratioText: ratioText,
            formatMass: formatMass,
            edgePoint: edgePoint,
            auraAction: auraAction,
            pipSupported: pipSupported
        }
    };
})();
