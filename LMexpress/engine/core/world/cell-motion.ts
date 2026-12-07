// @ts-check
/* cell-motion.js — Motion of a cell: update, the removal and its animation (removeCell), the
 * interpolation (moveCell), the removed fade end and the view tests (update .. isInV on the prototype).
 * One of the cell files split unchanged out of world/cell-model.js (#80 A7), loaded in this order:
 * cell-index.js, cell-pool.js, cell-entity.js, cell-jelly.js, cell-motion.js, cell-labels.js and
 * cell-model.js last (the drawing, the window aliases, window.legendmod1 and window.lmCellIdx). The
 * prototype methods are added to ogarbasicassembly.prototype in their old order, one block per file.
 */
/* LM_MOTION_HELPERS_BEGIN */
/* The one CPU motion evaluator (#115 P11): moveCell, the packet capture and the multibox hand-over
 * sample the same segment (start -> target from updateTime || time over the animation time; the
 * 600 ms death cinematic; "Suck animation" as a closed form of the old per-frame recurrence). A
 * packet starts its segment from the previous segment sampled at the packet time (not from the
 * last drawn frame), so a packet between two frames or several in one ms do not pull the cell back.
 * Sampling allocates nothing and reads no clock; LmMotionPose is the caller's output (pure samplers
 * pass a scratch pose, never the cell). Top-level globals: mb-twins, mb-feed-match and the packet
 * parsers call them. Known open points (not solved here): "Suck animation" switched mid-segment;
 * the history-dependent fallback of a segment without a captured start (the incremental branch);
 * the direct draw / preview callers (cell-model tick, render-el-map's draw-time target override);
 * a live switch of the mode. Their types: LmMotionPose, LmMotionDurationView (core.d.ts). */
/* the segment's length: Animation (0 still means 120) or the 600 ms death cinematic */
function lmMotionDuration(c: LmMotionDurationView, base = defaultmapsettings.animation || 120): number {
    return c._deathSlowMo ? _DEATH_SLOWMO_ANIM : base;
}
/* the removal fade's length (today the segment's) */
function lmMotionFadeDuration(c: LmMotionDurationView, base = defaultmapsettings.animation || 120): number {
    return c._deathSlowMo ? _DEATH_SLOWMO_ANIM : base;
}
/* the multibox size-lag evidence: the radius drawn when the last packet came (the stamp of
 * lmMotionCaptureAt), else startSize; never geometry, never enough for identity */
function lmMotionMatchStartSize(c: LmCell): number {
    return Number(c._lmMatchStartSize !== undefined && c._lmMatchStartAt === c.updateTime ? c._lmMatchStartSize : c.startSize);
}
/* the segment's pose at `at` into out (out may be the cell: moveCell) */
function lmMotionEvaluate(c: LmCell, at: number, out: LmMotionPose): void {
    var anim = lmMotionDuration(c);
    var time = at - (c.updateTime || c.time);
    var delay = Math.min(1, Math.max(0, time / anim));
    if (c.startX != null && c.targetX != null) {
        out.x = c.startX + (c.targetX - c.startX) * delay;
        out.y = Number(c.startY) + (c.targetY - Number(c.startY)) * delay;
    } else {
        out.x = c.x + (c.targetX - c.x) * delay;
        out.y = c.y + (c.targetY - c.y) * delay;
    }
    if (c._deathSlowMo || !defaultmapsettings.suckAnimation) {
        out.size = c.startSize != null && c.targetSize != null
            ? c.startSize + (c.targetSize - c.startSize) * delay
            : c.size + (c.targetSize - c.size) * delay;
        if (c._deathSlowMo && out.size < 0) out.size = 0;
    } else if (c.startSize != null && c.targetSize != null) {
        /* "Suck animation": the old recurrence size += (target - size) * t / 800 per frame, as one
         * curve of the time since the packet (u >= 1: the target, no log1p(-1)) */
        var u = Math.min(1, Math.max(0, time / 800));
        if (u >= 1 || c.startSize === c.targetSize) out.size = Math.max(0, c.targetSize);
        else if (u <= 0) out.size = Math.max(0, c.startSize);
        else {
            var l = Math.log1p(-u);
            var remaining = Math.exp(-48 * (u + (1 - u) * l) + 0.5 * l);
            out.size = Math.max(0, c.targetSize + (c.startSize - c.targetSize) * remaining);
        }
    } else {
        out.size = Math.max(0, c.size + (c.targetSize - c.size) * Math.min(1, Math.max(0, time / 800)));
    }
    /* removal PROGRESS, not opacity (draw: globalAlpha *= 1 - alpha) */
    out.alpha = c.removed ? Math.min(1, Math.max(0, time / lmMotionFadeDuration(c))) : delay;
}
/* the segment alone at `at`: false without a complete finite segment, before its start or with a
 * clock that is not finite */
function lmMotionSampleBaseAt(c: LmCell, at: number, out: LmMotionPose): boolean {
    var t = c.updateTime || c.time;
    var anim = lmMotionDuration(c);
    if (!Number.isFinite(at) || !Number.isFinite(t) || !(t > 0) || at < t ||
        !Number.isFinite(anim) || !(anim > 0) ||
        !Number.isFinite(c.startX) || !Number.isFinite(c.startY) ||
        !Number.isFinite(c.startSize) || !Number.isFinite(c.targetX) ||
        !Number.isFinite(c.targetY) || !Number.isFinite(c.targetSize) ||
        Number(c.startSize) < 0 || c.targetSize < 0) return false;
    lmMotionEvaluate(c, at, out);
    return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.size);
}
/* the segment plus its live hand-over displacement (_lmMbEase, the record of this packet revision) */
function lmMotionSampleAt(c: LmCell, at: number, out: LmMotionPose): boolean {
    if (!lmMotionSampleBaseAt(c, at, out)) return false;
    if (c.removed || c._deathSlowMo || c._lmMbEaseRev === undefined ||
        typeof _lmMbEase === 'undefined' || !_lmMbEase.n) return true;
    var E = _lmMbEase;
    for (var i = 0; i < E.n; i++) {
        var e = E.at[i];
        if (e.c !== c || e.u !== c.updateTime || e.rev !== c._lmMbEaseRev) continue;
        var k = Math.min(1, Math.max(0, 1 - (at - e.t) / e.w));
        if (!(k > 0)) break;
        out.x += e.x * k;
        out.y += e.y * k;
        if (e.s) out.size = Math.max(0, out.size + e.s * k);
        break;
    }
    return Number.isFinite(out.x) && Number.isFinite(out.y) && Number.isFinite(out.size);
}
var _lmMotionPacketPose: LmMotionPose = { x: 0, y: 0, size: 0, alpha: 0 };
/* a new segment's start: the old segment sampled at `at` (food, a removed cell, the cinematic or an
 * incomplete segment: where it is drawn); first the match stamp, the radius drawn now */
function lmMotionCaptureAt(c: LmCell, at: number): boolean {
    c._lmMatchStartSize = c.size;
    c._lmMatchStartAt = at;
    var p = _lmMotionPacketPose;
    var sampled = !c.isFood && !c.removed && !c._deathSlowMo && lmMotionSampleAt(c, at, p);
    c.startX = sampled ? p.x : c.x;
    c.startY = sampled ? p.y : c.y;
    c.startSize = sampled ? p.size : c.size;
    return sampled;
}
/* the hand-over displacement of the old segment ends (its revision moves on) */
function lmMotionRetireHandoff(c: LmCell): void {
    if (c._lmMbEaseRev !== undefined) c._lmMbEaseRev++;
}
/* a packet's new place and size at `at`: capture, speed (or retire the hand-over), targets and
 * updateTime; the drawn x / y / size / alpha are never written */
function lmMotionRetargetAt(c: LmCell, x: number, y: number, size: number, at: number, trackVelocity: boolean): void {
    lmMotionCaptureAt(c, at);
    if (trackVelocity && typeof lmObsVelocity === 'function') lmObsVelocity(c, x, y, at);
    else lmMotionRetireHandoff(c);
    c.targetX = x;
    c.targetY = y;
    c.targetSize = size;
    c.updateTime = at;
}
/* an eat: the victim's start from its segment at `at`, before any target, time or cinematic write */
function lmMotionCaptureEatAt(c: LmCell, at: number): void {
    lmMotionCaptureAt(c, at);
    lmMotionRetireHandoff(c);
}
/* RP-SNAP: a recovery snap (the background-tab return: frame-step and the visibilitychange
 * handler) settles the segment at its target, start included, so the next moveCell does not undo
 * it; the hand-over displacement retires with it. updateTime, the speed, the raw observation, the
 * size-lag stamp and alpha are left as they are (they feed velocity, fade, identity and matching). */
function lmMotionSettleAt(c: LmCell, now: number): void {
    c.x = c.startX = c.targetX;
    c.y = c.startY = c.targetY;
    c.size = c.startSize = c.targetSize;
    c.time = now;
    lmMotionRetireHandoff(c);
}
/* LM_MOTION_HELPERS_END */
(function () {
    var LM = window.legendmod;
    (/** @this {LmCell} */ function (this: LmCell) {

        /** @this {LmCell} @param {number} x @param {number} y @param {number} mass @param {boolean} isVirus
         * @param {boolean} isPlayer @param {string} nick */
        this.update = function (this: LmCell, x: number, y: number, mass: number, isVirus: boolean, isPlayer: boolean, nick: string): void {
            this.x = x;
            this.y = y;
            this.isVirus = isVirus;
            this.isPlayerCell = isPlayer;
            this.setMass(mass);
            this.setNick(nick);
        };
        /* eaten: an eat record (the cell itself is gone), not a removal record (it left this
         * connection's view) */
        /** @this {LmCell} @param {boolean} [eaten] */
        this.removeCell = function (this: LmCell, eaten?: boolean): void {
            this.removed = true;
            /* off its player's look's list (mb-food-dedup.js: a list kept its gone pieces) */
            if (this._lmMbLookE && typeof lmMbLookLeave === 'function') lmMbLookLeave(this);
            this._lmEaten = !!eaten;
            /* when it was eaten (its twins stay hidden for LM_MB_EAT_HOLD_MS after that) */
            if (eaten) this._lmEatenT = LM.time;
            /* Multibox: a copy hidden because it sat on this cell (lmMultiboxPositionTwin) is
             * shown right now; the next frame's search hides it again behind another copy
             * of its cell, if one is still there (no frame without the cell). Not after an
             * eat: the other copies show a cell that is gone until their own eat comes, so
             * they stay hidden behind this one while its eat animation runs. */
            /* a hidden copy that goes: one copy fewer behind the drawn one this frame. When the
             * drawn copy left earlier in this frame, the count went to the copy shown in its place
             * (_lmMbHandTo). When that takes a drawn copy that left (not eaten) to none, this is
             * the last copy of the cell: it plays the removal fade (else every copy left in one
             * task and none faded). */
            var _mbTw = this._lmMbTwin;
            if (_mbTw && _mbTw.removed && _mbTw._lmMbHandF === _lmMbFrame && _mbTw._lmMbHandTo) _mbTw = _mbTw._lmMbHandTo;
            var _mbLast = false;
            if (this._lmMbPosDup && _mbTw && _mbTw._lmMbHidF === _lmMbFrame && _mbTw._lmMbHidN! > 0) {
                _mbTw._lmMbHidN!--;
                if (_mbTw._lmMbHides === this) _mbTw._lmMbHides = null;
                if (_mbTw.removed && !_mbTw._lmEaten && _mbTw._lmMbHidN === 0 && _mbTw.redrawed) {
                    _mbLast = true;
                    this.invisible = false;
                }
            }
            var _mbPosHidden = this._lmMbHides;
            /* A live copy goes on drawing the cell: this one plays no removal fade. Counted (every
             * copy hidden behind this one this frame, less those gone since), so it does not
             * depend on which copy was hidden last; not after an eat (the cell is gone). */
            var _mbTakes = !eaten && this._lmMbHidF === _lmMbFrame && this._lmMbHidN! > 0;
            if (!eaten && _mbPosHidden && !_mbPosHidden.removed && _mbPosHidden._lmMbPosDup && _mbPosHidden._lmMbTwin === this) {
                /* the hide step's evidence, read before the bookkeeping below changes it (an older
                 * cached mb-food-dedup.js without the helper grants no identity) */
                var _mbIdSafe = typeof _lmMbHandSafe === 'function' && _lmMbHandSafe(this, _mbPosHidden);
                _mbPosHidden._lmMbPosDup = false;
                _mbPosHidden._lmMbTwin = null;
                _mbPosHidden.invisible = false;
                _mbTakes = true;
                /* the copy shown takes over: the other copies still hidden behind this one count
                 * behind it this frame, and it counts as drawn (so when it leaves in the same task
                 * it plays no fade while another copy still shows the cell, and the last copy
                 * does) */
                if (this._lmMbHidF === _lmMbFrame && this._lmMbHidN! > 1) {
                    _mbPosHidden._lmMbHidF = _lmMbFrame;
                    _mbPosHidden._lmMbHidN = this._lmMbHidN! - 1;
                    _mbPosHidden._lmMbHides = null;
                }
                if (this.redrawed > (_mbPosHidden.redrawed || 0)) _mbPosHidden.redrawed = this.redrawed;
                /* Preserve visual fade routing independently of proof that both observations are one physical cell. */
                this._lmMbHandTo = _mbPosHidden;
                this._lmMbHandF = _lmMbFrame;
                this._lmMbHandProven = _mbIdSafe;
                if (_mbIdSafe) {
                    /* the physical cell's key goes on with the copy that draws it now (lmCellIdentity) */
                    if (this._lmCanonId) _mbPosHidden._lmCanonId = this._lmCanonId;
                    /* drawn on from where this copy was drawn, not where its own packets put it; a
                     * hand-over it cannot smooth is counted as an unavoidable jump (#112 C04-A) */
                    if (typeof lmMbHandoff === 'function' && lmMbHandoff(this, _mbPosHidden) === false && window.lmCounters) window.lmCounters.inc('mbHandoffGaps');
                } else if (window.lmCounters) window.lmCounters.inc('mbTransferRefused');
            }
            this._lmMbHides = null;
            /* a copy the hide step hid is not drawn (unless it is the last copy, above): a packet
             * since that frame set invisible = false on it (spect.js keeps a unit's cells
             * visible), so its removal fade was drawn over the live copy */
            var _mbHid = !!this._lmMbPosDup && !_mbLast;
            if (_mbHid) this.invisible = true;


            /*
             * Leave every indexed list in O(1): each list stores the cell's slot and -1
             * means "not in it", so food, viruses and other players' cells skip the
             * lists they were never in (no scan of LM.cells, the virus list or either
             * player list).
             */
            /* a cell that can be a player gone: the ghosts held near it are judged again (mb-ghosts.js) */
            if (lmIdxRemove(LM.cells, this, '_cellsIdx') && typeof _lmGhostHold !== 'undefined') _lmGhostHold.mark(this);
            lmIdxRemove(LM.viruses, this, '_virusIdx');
            lmIdxRemove(LM.food, this, '_foodIdx');
            lmIdxRemove(LM.foodMulti, this, '_foodMultiIdx');
            lmIdxRemove(LM.playerCellsMulti, this, '_playerMultiIdx');
            /* a multibox unit's own cell leaves that unit's own index and ids (spect.js
             * _lmOwnDrop; nothing when spect.js took it out already) */
            if (this._lmOwner && typeof this._lmOwner._lmOwnDrop === 'function') this._lmOwner._lmOwnDrop(this);
            /* the reconciled food list (another connection's copy is drawn from now on; not
             * after an eat: the pellet is gone, its other copies leave the list with it) and
             * the per-connection index of spect.js cells */
            if (this._lmFoodEnt && typeof lmFoodRemove === 'function') lmFoodRemove(this, eaten);
            if (this._lmObsSet) lmObsUntrack(this);

            /* Main player's cells. */
            if (lmIdxRemove(LM.playerCells, this, '_playerIdx')) {
                LM.removePlayerCell = true;
                /* the last own cell gone: the time alive stops here (not at the later death handling) */
                if (!LM.playerCells.length) lmTimeAlive(LM, 0);
                var cells = LM.playerCellIDs.indexOf(this.id);
                if (cells !== -1) {
                    quickSwapDelete(LM.playerCellIDs, cells);
                    if (LM._playerCellIDSet) LM._playerCellIDSet.delete(this.id);
                }
            }


            /*
             * ========================================================
             * REMOVED-CELL VISUAL LIFETIME
             * ========================================================
             *
             * Normal cells preserve the existing redrawed requirement.
             *
             * Cinematic player deaths MUST survive regardless of redrawed,
             * because their entire 600 ms animation happens AFTER the
             * authoritative cell has been removed.
             *
             * A copy whose live twin from another connection is shown in its
             * place this frame plays no fade (it faded on top of the live cell):
             * only the last copy of a cell does.
             */
            if (
                (this.redrawed && !_mbTakes && !_mbHid) || _mbLast ||
                this._deathSlowMo
            ) {
                /* it left this connection's view (not eaten) while other connections are open: the
                 * next hide step drops its fade when another connection has the cell (it came
                 * into that view between two frames, with no copy hidden behind this one) */
                if (!eaten && !this._deathSlowMo && !this.isFood && !(typeof this.spectator === 'number' && this.spectator > 0 ? this.isPlayerCellMulti : this.isPlayerCell) &&
                    window.spects && window.spects.length) {
                    this._lmMbGoneT = _lmMbGoneT = LM.time || 1;
                }
                /* _lmOwnProxy is a frame-scoped live relation. A removed body can
                 * fade for several frames, outside the live proxy-reset pass. Keep
                 * only the previously valid appearance; do not retain its owner,
                 * change protocol identity, or make it a player cell. */
                var fadeProxy = this._lmOwnProxy;
                if (fadeProxy && typeof _lmMbOwnLive === 'function' && _lmMbOwnLive(fadeProxy) &&
                    LM.indexedCells[fadeProxy.id] === fadeProxy) {
                    this._lmFadeLook = { skin: fadeProxy.skin, targetNick: fadeProxy.targetNick,
                        color: fadeProxy.color, _lmProfileSkin: fadeProxy._lmProfileSkin,
                        isPlayerCell: true, isPlayerCellMulti: true,
                        bodyColor: lmOwnBodyColor(this) || fadeProxy.color };
                }
                if (
                    this._removedIdx == null ||
                    this._removedIdx < 0 ||
                    this._removedIdx >= LM.removedCells.length ||
                    LM.removedCells[this._removedIdx] !== this
                ) {
                    this._removedIdx =
                        LM.removedCells.length;
                    LM.removedCells.push(
                        this
                    );
                }
            }

            if (this._lmOwnProxy) this._lmOwnProxy = null;


            /*
             * The authoritative lookup can still be removed immediately.
             *
             * removedCells owns the visual reference until moveCell()
             * finishes the fade/shrink animation.
             */
            /* only its own entry: a newer cell stored under the same id keeps its lookup */
            if (LM.indexedCells[this.id] === this) delete LM.indexedCells[
                this.id
            ];
        };
        /** @this {LmCell} */
        this.moveCell = function (this: LmCell): void {
            /* Every copy moves from its own connection's packets (never snapped onto another
             * connection's cell with the same raw id). The pose is the shared segment's at LM.time
             * (lmMotionEvaluate). REMOVED-CELL FADE PROGRESS: alpha is the removal progress, not the
             * opacity (draw: globalAlpha *= 1 - alpha; 0 shown, 1 gone), the death cinematic too: it
             * moves to the eater, shrinks to 0 and fades over _DEATH_SLOWMO_ANIM (never alpha = 1 at
             * its start: invisible at once). A removed cell leaves removedCells when its fade is over. */
            lmMotionEvaluate(this, LM.time, this);
            if (this.removed && this.alpha >= 1) this._lmDropRemoved();
        };
        /* Leave removedCells in O(1) (swap with the last entry). */
        /** @this {LmCell} */
        this._lmDropRemoved = function (this: LmCell): void {
            lmIdxRemove(LM.removedCells, this, '_removedIdx');
        };
        /* The removal fade is over: the same test as alpha >= 1 in moveCell(). */
        /** @this {LmCell} */
        this._lmFadeDone = function (this: LmCell): boolean {
            return LM.time - (this.updateTime || this.time) >= lmMotionFadeDuration(this);
        };
        /** @this {LmCell} */
        this.isInView = function (this: LmCell): boolean {
            /* the screen, with Full Map too (every cell of the map counted as in view, so jelly
             * ran for the whole map's cells every frame) */
            /* Use precomputed viewport bounds (LM.camMinX/Y/MaxX/Y) instead of 4 divisions per call */
            return this.id > 0 &&
                this.x + this.size + 40 > LM.camMinX &&
                this.y + this.size + 40 > LM.camMinY &&
                this.x - this.size - 40 < LM.camMaxX &&
                this.y - this.size - 40 < LM.camMaxY;
        };
        /** @this {LmCell} */
        this.isInV = function (this: LmCell): boolean {
            if (this.x + this.size < LM.camMinX || this.y + this.size < LM.camMinY || this.x - this.size > LM.camMaxX || this.y - this.size > LM.camMaxY) {
                return false;
            }
            return true;
        };
    }).call(ogarbasicassembly.prototype);
})();

window._lmCore_cell_motion = true;
